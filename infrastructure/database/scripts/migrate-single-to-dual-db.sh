#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Single-DB to Dual-DB Migration Helper
# ==============================================================================
# Splits an existing single-database deployment (`retail_erp_dev`) containing both
# `platform` and `business` schemas into physically separated databases:
#   - Platform DB (default: duwunstar_platform_dev)
#   - Business DB (default: duwunstardev)
#
# Preserves existing rows, intra-business composite FKs, indexes, constraints,
# triggers, and FORCE ROW LEVEL SECURITY policies while removing cross-DB FKs.
#
# Prerequisites:
#   1. Target DBs initialized via `infrastructure/database/init/01-init-roles-and-schemas.sh`
#   2. Stop running API servers before running to guarantee a consistent snapshot.
#   3. Backup SOURCE_DB before executing (`pg_dump -Fc ...`).
# ==============================================================================

PGUSER_ADMIN="${POSTGRES_USER:-${PGUSER:-postgres}}"
SOURCE_DB="${SOURCE_DB:-retail_erp_dev}"
PLATFORM_DB="${PLATFORM_POSTGRES_DB:-duwunstar_platform_dev}"
BUSINESS_DB="${BUSINESS_POSTGRES_DB:-duwunstardev}"
DEFAULT_DB_KEY="${DEFAULT_BUSINESS_DB_KEY:-duwunstar}"

WORK_DIR="$(mktemp -d)"
trap 'rm -rf "$WORK_DIR"' EXIT

echo "[1/5] Verifying source (${SOURCE_DB}) and target (${PLATFORM_DB}, ${BUSINESS_DB}) databases..."
psql -v ON_ERROR_STOP=1 --username "$PGUSER_ADMIN" --dbname "$SOURCE_DB" -c "SELECT 1;" >/dev/null
psql -v ON_ERROR_STOP=1 --username "$PGUSER_ADMIN" --dbname "$PLATFORM_DB" -c "SELECT 1;" >/dev/null
psql -v ON_ERROR_STOP=1 --username "$PGUSER_ADMIN" --dbname "$BUSINESS_DB" -c "SELECT 1;" >/dev/null

echo "[2/5] Exporting platform and business schemas from ${SOURCE_DB}..."
pg_dump --username "$PGUSER_ADMIN" --dbname "$SOURCE_DB" \
  --schema=platform --no-owner --no-privileges \
  --file="${WORK_DIR}/platform_dump.sql"

pg_dump --username "$PGUSER_ADMIN" --dbname "$SOURCE_DB" \
  --schema=business --no-owner --no-privileges \
  --file="${WORK_DIR}/business_dump.sql"

echo "[3/5] Transforming business dump (moving shared UI enums to business & stripping cross-DB FKs)..."
node - "${WORK_DIR}/business_dump.sql" "${WORK_DIR}/business_clean.sql" <<'NODE'
const fs = require("node:fs");
const [inputPath, outputPath] = process.argv.slice(2);
let sql = fs.readFileSync(inputPath, "utf8");

// Ensure business-scoped copies of ThemePreference and AppLocale enums exist before tables
const enumHeader = `
DO $$ BEGIN
  CREATE TYPE business."ThemePreference" AS ENUM ('LIGHT', 'DARK', 'SYSTEM');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
DO $$ BEGIN
  CREATE TYPE business."AppLocale" AS ENUM ('EN', 'MY');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;
`;

sql = sql
  .replaceAll('platform."ThemePreference"', 'business."ThemePreference"')
  .replaceAll('"platform"."ThemePreference"', '"business"."ThemePreference"')
  .replaceAll('platform."AppLocale"', 'business."AppLocale"')
  .replaceAll('"platform"."AppLocale"', '"business"."AppLocale"');

// Strip ALTER TABLE ... ADD CONSTRAINT ... FOREIGN KEY ... REFERENCES platform.*
sql = sql.replace(
  /ALTER TABLE ONLY\s+business\.[^\n]+\s+ADD CONSTRAINT\s+[^\n]+\s+FOREIGN KEY\s*\([^\)]+\)\s+REFERENCES\s+platform\.[^\;]+;/gms,
  "-- [stripped cross-DB FK to platform]",
);

fs.writeFileSync(outputPath, enumHeader + "\n" + sql, "utf8");
NODE

echo "[4/5] Restoring platform schema into ${PLATFORM_DB} and adding domain_code + tenant_databases..."
psql -v ON_ERROR_STOP=1 --username retail_erp_migrator --dbname "$PLATFORM_DB" \
  --file="${WORK_DIR}/platform_dump.sql"

psql -v ON_ERROR_STOP=1 \
  --username "$PGUSER_ADMIN" \
  --dbname "$PLATFORM_DB" \
  --set=business_db="$BUSINESS_DB" \
  --set=db_key="$DEFAULT_DB_KEY" <<-'EOSQL'
ALTER TABLE platform.tenants
  ADD COLUMN IF NOT EXISTS domain_code VARCHAR(64);

UPDATE platform.tenants
SET domain_code = CASE
  WHEN slug = 'duwun-star' THEN 'DUWUNSTAR'
  ELSE UPPER(REGEXP_REPLACE(slug, '[^a-zA-Z0-9]+', '_', 'g'))
END
WHERE domain_code IS NULL;

ALTER TABLE platform.tenants
  ALTER COLUMN domain_code SET NOT NULL;

DO $$ BEGIN
  ALTER TABLE platform.tenants ADD CONSTRAINT tenants_domain_code_key UNIQUE (domain_code);
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  ALTER TABLE platform.tenants ADD CONSTRAINT tenants_domain_code_upper_chk CHECK (domain_code = UPPER(domain_code));
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

DO $$ BEGIN
  CREATE TYPE platform."TenantDatabaseStatus" AS ENUM ('ACTIVE', 'PROVISIONING', 'READ_ONLY', 'SUSPENDED');
EXCEPTION WHEN duplicate_object THEN NULL;
END $$;

CREATE TABLE IF NOT EXISTS platform.tenant_databases (
  id UUID PRIMARY KEY,
  tenant_id UUID NOT NULL UNIQUE REFERENCES platform.tenants(id) ON DELETE RESTRICT,
  db_key VARCHAR(64) NOT NULL,
  database_name VARCHAR(128) NOT NULL,
  status platform."TenantDatabaseStatus" NOT NULL DEFAULT 'ACTIVE',
  created_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  updated_at TIMESTAMPTZ(6) NOT NULL DEFAULT now(),
  CONSTRAINT tenant_databases_db_key_chk CHECK (db_key ~ '^[a-z][a-z0-9_]{1,63}$')
);

ALTER TABLE platform.tenant_databases OWNER TO retail_erp_migrator;

INSERT INTO platform.tenant_databases (id, tenant_id, db_key, database_name, status)
SELECT t.id, t.id, :'db_key', :'business_db', 'ACTIVE'::platform."TenantDatabaseStatus"
FROM platform.tenants t
WHERE t.is_archived_workspace = false
ON CONFLICT (tenant_id) DO NOTHING;

GRANT SELECT, INSERT, UPDATE ON
  platform.tenants,
  platform.tenant_databases,
  platform.users,
  platform.user_preferences,
  platform.tenant_memberships,
  platform.subscriptions,
  platform.auth_refresh_tokens,
  platform.staff_invitations
TO retail_erp_app;
GRANT SELECT ON platform.subscription_plans TO retail_erp_app;
GRANT SELECT, INSERT ON platform.platform_audit_logs TO retail_erp_app;
EOSQL

echo "[5/5] Restoring business schema into ${BUSINESS_DB}..."
psql -v ON_ERROR_STOP=1 --username retail_erp_migrator --dbname "$BUSINESS_DB" \
  --file="${WORK_DIR}/business_clean.sql"

psql -v ON_ERROR_STOP=1 --username "$PGUSER_ADMIN" --dbname "$BUSINESS_DB" <<-'EOSQL'
GRANT SELECT, INSERT, UPDATE, DELETE ON ALL TABLES IN SCHEMA business TO retail_erp_app;
REVOKE UPDATE, DELETE ON business.inventory_movements, business.loyalty_transactions, business.audit_logs FROM retail_erp_app;
GRANT USAGE, SELECT ON ALL SEQUENCES IN SCHEMA business TO retail_erp_app;
EOSQL

echo "Dual-DB migration complete. Next: baseline Prisma migration history (`prisma migrate resolve --applied ...`) before running future migrations."
