#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Read-Only Post-Clone Neon DEV / UAT Verifier
# ==============================================================================
# Executes strictly READ ONLY verification checks against a cloned Neon DEV or
# Neon UAT branch (NEVER mutates schema or data, NEVER logs credentials):
#   1. Database names & PostgreSQL versions
#   2. Platform (10) & Business (68) table counts
#   3. Migration histories (5 Platform, 15 Business, 0 failed/rolled-back)
#   4. 68/68 ENABLE & FORCE ROW LEVEL SECURITY + tenant_id + RLS policies
#   5. Runtime role NOBYPASSRLS & separation from migrator/owner/neon_superuser
#   6. Live fail-closed tenant isolation check as retail_erp_app (0 rows w/o GUC)
#   7. Platform-to-Business tenant_databases mapping (db_key + database_name)
#   8. Environment target isolation (rejects Production DB names!)
#
# Required environment variables (never printed):
#   PLATFORM_DIRECT_DATABASE_URL   (retail_erp_migrator, direct non-pooler)
#   BUSINESS_DIRECT_DATABASE_URL   (retail_erp_migrator, direct non-pooler)
#   PLATFORM_DATABASE_URL          (retail_erp_app, NOBYPASSRLS)
#   BUSINESS_DB_URL_DUWUNSTAR      (retail_erp_app, NOBYPASSRLS)
#
# Usage:
#   bash infrastructure/database/scripts/verify-neon-clone.sh --target-env development
#   bash infrastructure/database/scripts/verify-neon-clone.sh --target-env uat
# ==============================================================================

TARGET_ENV=""
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-env)
      [[ $# -ge 2 ]] || { echo "ERROR: --target-env requires development (or dev) or uat." >&2; exit 1; }
      TARGET_ENV="$2"
      shift 2
      ;;
    -h|--help)
      echo "Usage: verify-neon-clone.sh --target-env <development|dev|uat>"
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

NORMALIZED_ENV="$(printf '%s' "$TARGET_ENV" | tr '[:upper:]' '[:lower:]')"
if [[ "$NORMALIZED_ENV" == "development" ]]; then
  NORMALIZED_ENV="dev"
fi

if [[ "$NORMALIZED_ENV" != "dev" && "$NORMALIZED_ENV" != "uat" ]]; then
  echo "ERROR: --target-env must be 'development' (or 'dev') or 'uat' (never production)." >&2
  exit 1
fi

for cmd in psql node; do
  command -v "$cmd" >/dev/null 2>&1 || { echo "ERROR: '${cmd}' is required in PATH." >&2; exit 1; }
done

for var in PLATFORM_DIRECT_DATABASE_URL BUSINESS_DIRECT_DATABASE_URL PLATFORM_DATABASE_URL BUSINESS_DB_URL_DUWUNSTAR; do
  if [[ -z "${!var:-}" ]]; then
    echo "ERROR: Required environment variable ${var} is not set." >&2
    exit 1
  fi
done

if [[ "$NORMALIZED_ENV" == "dev" ]]; then
  EXPECTED_PLAT_DB="duwunstar_platform_dev"
  EXPECTED_BIZ_DB="duwunstardev"
else
  EXPECTED_PLAT_DB="duwunstar_platform_uat"
  EXPECTED_BIZ_DB="duwunstaruat"
fi

# Validate URLs strictly without echoing secrets
EXPECTED_PLAT_DB="$EXPECTED_PLAT_DB" EXPECTED_BIZ_DB="$EXPECTED_BIZ_DB" node -e '
  const checks = [
    { key: "PLATFORM_DIRECT_DATABASE_URL", expectedDb: process.env.EXPECTED_PLAT_DB, expectedRole: "retail_erp_migrator", requireDirect: true },
    { key: "BUSINESS_DIRECT_DATABASE_URL", expectedDb: process.env.EXPECTED_BIZ_DB, expectedRole: "retail_erp_migrator", requireDirect: true },
    { key: "PLATFORM_DATABASE_URL", expectedDb: process.env.EXPECTED_PLAT_DB, expectedRole: "retail_erp_app", requireDirect: false },
    { key: "BUSINESS_DB_URL_DUWUNSTAR", expectedDb: process.env.EXPECTED_BIZ_DB, expectedRole: "retail_erp_app", requireDirect: false },
  ];
  for (const c of checks) {
    const u = new URL(process.env[c.key].trim());
    const db = decodeURIComponent(u.pathname.replace(/^\/+/, "")).trim();
    const role = decodeURIComponent(u.username).trim().toLowerCase();
    if (db !== c.expectedDb) {
      throw new Error(`BLOCKED: ${c.key} targets "${db}", expected "${c.expectedDb}".`);
    }
    if (role !== c.expectedRole) {
      throw new Error(`BLOCKED: ${c.key} uses role "${role}", expected "${c.expectedRole}".`);
    }
    if (c.requireDirect && (u.hostname.includes("-pooler.") || u.searchParams.get("pgbouncer") === "true")) {
      throw new Error(`BLOCKED: ${c.key} must be a direct unpooled endpoint.`);
    }
  }
  console.log(`[verify-neon-clone] Verified target URLs for ${process.env.EXPECTED_PLAT_DB} & ${process.env.EXPECTED_BIZ_DB}.`);
'

echo "=== [1/4] Platform DB Inspection (${EXPECTED_PLAT_DB}, migrator read-only) ==="
psql -X -v ON_ERROR_STOP=1 "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=expected_plat_db="$EXPECTED_PLAT_DB" \
  --set=expected_biz_db="$EXPECTED_BIZ_DB" <<-'EOSQL'
BEGIN TRANSACTION READ ONLY;

SELECT
  set_config('retail_erp.expected_plat_db', :'expected_plat_db', true),
  set_config('retail_erp.expected_biz_db', :'expected_biz_db', true);

SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  current_setting('server_version') AS pg_version,
  (SELECT count(*)::int FROM information_schema.tables WHERE table_schema = 'platform' AND table_type = 'BASE TABLE') AS platform_tables,
  (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_migrations,
  (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL) AS failed_migrations;

DO $$
DECLARE
  v_db text := current_database();
  v_expected_plat text := current_setting('retail_erp.expected_plat_db');
  v_expected_biz text := current_setting('retail_erp.expected_biz_db');
  v_tables int;
  v_applied int;
  v_failed int;
  v_mapped_db text;
BEGIN
  IF v_db <> v_expected_plat THEN
    RAISE EXCEPTION 'Platform DB mismatch: got %, expected %', v_db, v_expected_plat;
  END IF;
  SELECT count(*)::int INTO v_tables FROM information_schema.tables WHERE table_schema = 'platform' AND table_type = 'BASE TABLE';
  IF v_tables < 10 THEN
    RAISE EXCEPTION 'Expected >= 10 platform tables, found %', v_tables;
  END IF;
  SELECT count(*)::int INTO v_applied FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
  SELECT count(*)::int INTO v_failed FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL;
  IF v_applied < 5 OR v_failed <> 0 THEN
    RAISE EXCEPTION 'Platform migration history invalid: applied=%, failed=%', v_applied, v_failed;
  END IF;
  SELECT td.database_name INTO v_mapped_db
  FROM platform.tenants t
  JOIN platform.tenant_databases td ON td.tenant_id = t.id
  WHERE t.slug = 'duwun-star' AND td.db_key = 'duwunstar';
  IF v_mapped_db IS DISTINCT FROM v_expected_biz THEN
    RAISE EXCEPTION 'Platform tenant_databases mapping mismatch for duwun-star: database_name=% (expected %). Update platform.tenant_databases.database_name after renaming the cloned Business DB.', v_mapped_db, v_expected_biz;
  END IF;
END
$$;

COMMIT;
EOSQL

echo "=== [2/4] Business DB Schema, Migrations, Roles & FORCE RLS (${EXPECTED_BIZ_DB}, migrator read-only) ==="
psql -X -v ON_ERROR_STOP=1 "$BUSINESS_DIRECT_DATABASE_URL" \
  --set=expected_biz_db="$EXPECTED_BIZ_DB" <<-'EOSQL'
BEGIN TRANSACTION READ ONLY;

SELECT set_config('retail_erp.expected_biz_db', :'expected_biz_db', true);

SELECT
  current_database() AS database_name,
  current_user AS connected_role,
  current_setting('server_version') AS pg_version,
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r') AS business_tables,
  (SELECT count(*)::int FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace WHERE n.nspname = 'business' AND c.relkind = 'r' AND c.relrowsecurity AND c.relforcerowsecurity) AS force_rls_tables,
  (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL) AS applied_migrations,
  (SELECT count(*)::int FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL) AS failed_migrations;

DO $$
DECLARE
  v_db text := current_database();
  v_expected_biz text := current_setting('retail_erp.expected_biz_db');
  v_tables int;
  v_rls int;
  v_unscoped int;
  v_no_policy int;
  v_applied int;
  v_failed int;
  v_super boolean;
  v_bypass boolean;
  v_mig_super boolean;
  v_mig_bypass boolean;
BEGIN
  IF v_db <> v_expected_biz THEN
    RAISE EXCEPTION 'Business DB mismatch: got %, expected %', v_db, v_expected_biz;
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)::int
  INTO v_tables, v_rls
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'business' AND c.relkind = 'r';

  IF v_tables < 68 OR v_rls <> v_tables THEN
    RAISE EXCEPTION 'FORCE RLS invariant failed: business tables=%, force_rls=%', v_tables, v_rls;
  END IF;

  SELECT count(*)::int INTO v_unscoped
  FROM information_schema.tables t
  WHERE t.table_schema = 'business' AND t.table_type = 'BASE TABLE'
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns col
      WHERE col.table_schema = t.table_schema AND col.table_name = t.table_name AND col.column_name = 'tenant_id'
    );
  IF v_unscoped <> 0 THEN
    RAISE EXCEPTION 'Found % business tables missing tenant_id', v_unscoped;
  END IF;

  SELECT count(*)::int INTO v_no_policy
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'business' AND c.relkind = 'r'
    AND NOT EXISTS (
      SELECT 1 FROM pg_policies p WHERE p.schemaname = 'business' AND p.tablename = c.relname
    );
  IF v_no_policy <> 0 THEN
    RAISE EXCEPTION 'Found % business tables with zero pg_policies entries', v_no_policy;
  END IF;

  SELECT count(*)::int INTO v_applied FROM public._prisma_migrations WHERE finished_at IS NOT NULL AND rolled_back_at IS NULL;
  SELECT count(*)::int INTO v_failed FROM public._prisma_migrations WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL;
  IF v_applied < 15 OR v_failed <> 0 THEN
    RAISE EXCEPTION 'Business migration history invalid: applied=%, failed=%', v_applied, v_failed;
  END IF;

  SELECT rolsuper, rolbypassrls INTO v_super, v_bypass FROM pg_roles WHERE rolname = 'retail_erp_app';
  IF v_super IS DISTINCT FROM false OR v_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'retail_erp_app must be NOSUPERUSER NOBYPASSRLS (got super=%, bypass=%)', v_super, v_bypass;
  END IF;

  SELECT rolsuper, rolbypassrls INTO v_mig_super, v_mig_bypass FROM pg_roles WHERE rolname = 'retail_erp_migrator';
  IF v_mig_super IS DISTINCT FROM false OR v_mig_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'retail_erp_migrator must be NOSUPERUSER NOBYPASSRLS';
  END IF;

  IF pg_has_role('retail_erp_app', 'retail_erp_migrator', 'MEMBER') THEN
    RAISE EXCEPTION 'retail_erp_app must NOT be a member of retail_erp_migrator';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser') THEN
    IF pg_has_role('retail_erp_app', 'neon_superuser', 'MEMBER') THEN
      RAISE EXCEPTION 'retail_erp_app must NOT belong to neon_superuser';
    END IF;
    IF pg_has_role('retail_erp_migrator', 'neon_superuser', 'MEMBER') THEN
      RAISE EXCEPTION 'retail_erp_migrator must NOT belong to neon_superuser';
    END IF;
  END IF;
END
$$;

COMMIT;
EOSQL

echo "=== [3/4] Runtime Platform Connectivity Check (retail_erp_app, read-only) ==="
DUWUN_TENANT_ID="$(psql -X -q -t -A -v ON_ERROR_STOP=1 "$PLATFORM_DATABASE_URL" -c \
  "BEGIN TRANSACTION READ ONLY; SELECT id::text FROM platform.tenants WHERE slug = 'duwun-star'; COMMIT;")"
if [[ -z "$DUWUN_TENANT_ID" ]]; then
  echo "ERROR: Baseline tenant 'duwun-star' not found via retail_erp_app on ${EXPECTED_PLAT_DB}." >&2
  exit 1
fi
echo "Verified retail_erp_app Platform read: found baseline tenant duwun-star (${DUWUN_TENANT_ID})."

echo "=== [4/4] Live Fail-Closed RLS Tenant Isolation Check (retail_erp_app, read-only) ==="
psql -X -v ON_ERROR_STOP=1 "$BUSINESS_DB_URL_DUWUNSTAR" \
  --set=duwun_tid="$DUWUN_TENANT_ID" <<-'EOSQL'
BEGIN TRANSACTION READ ONLY;

SELECT set_config('retail_erp.duwun_tid', :'duwun_tid', true);

DO $$
DECLARE
  v_duwun_tid text := current_setting('retail_erp.duwun_tid');
  v_unscoped_branches int;
  v_foreign_branches int;
  v_own_branches int;
BEGIN
  -- 1. Without tenant GUC, FORCE RLS must fail closed with 0 rows
  SELECT count(*)::int INTO v_unscoped_branches FROM business.branches;
  IF v_unscoped_branches <> 0 THEN
    RAISE EXCEPTION 'RLS BREACH: retail_erp_app read % branches without app.current_tenant_id!', v_unscoped_branches;
  END IF;

  -- 2. With a foreign random tenant UUID, FORCE RLS must return 0 rows
  PERFORM set_config('app.actor_type', 'SYSTEM', true);
  PERFORM set_config('app.current_tenant_id', '00000000-0000-7000-8000-000000000000', true);
  SELECT count(*)::int INTO v_foreign_branches FROM business.branches;
  IF v_foreign_branches <> 0 THEN
    RAISE EXCEPTION 'RLS BREACH: retail_erp_app read % branches for foreign tenant UUID!', v_foreign_branches;
  END IF;

  -- 3. With valid duwun-star tenant_id + SYSTEM, baseline branches must be visible
  PERFORM set_config('app.current_tenant_id', v_duwun_tid, true);
  SELECT count(*)::int INTO v_own_branches FROM business.branches;
  IF v_own_branches < 1 THEN
    RAISE EXCEPTION 'Expected >= 1 branch for duwun-star under SYSTEM RLS context, found %', v_own_branches;
  END IF;

  RAISE NOTICE 'Verified fail-closed FORCE RLS as retail_erp_app: unscoped=0, foreign=0, duwun-star=% branches.', v_own_branches;
END
$$;

COMMIT;
EOSQL

echo "SUCCESS: All read-only post-clone invariants passed for ${NORMALIZED_ENV} (${EXPECTED_PLAT_DB} / ${EXPECTED_BIZ_DB})."
