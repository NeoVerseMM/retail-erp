#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Neon PostgreSQL Roles & Schema Bootstrap
# ==============================================================================
# Creates the two separated application/migration roles on Neon PostgreSQL:
#   - retail_erp_migrator (owns platform/business schemas; runs Prisma migrations)
#   - retail_erp_app      (NOSUPERUSER, NOBYPASSRLS runtime role; NEVER neon_superuser)
#
# Why this script is required on Neon:
#   Roles created through the Neon Console belong to `neon_superuser` (which
#   carries BYPASSRLS and silently bypasses all business RLS isolation).
#   Creating `retail_erp_app` via SQL with `NOBYPASSRLS` enforces PostgreSQL RLS,
#   and `ALTER ROLE ... SET timezone TO 'UTC'` keeps PgBouncer (`-pooler`)
#   sessions in UTC without startup `options` flags.
#
# Usage:
#   export NEON_PLATFORM_ADMIN_URL="postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/duwunstar_platform_dev?sslmode=verify-full"
#   export NEON_BUSINESS_ADMIN_URL="postgresql://neondb_owner:...@ep-xxx.aws.neon.tech/duwunstardev?sslmode=verify-full"
#   export RETAIL_ERP_MIGRATOR_PASSWORD="<strong-migrator-password>"
#   export RETAIL_ERP_APP_PASSWORD="<strong-app-password>"
#   bash infrastructure/database/scripts/bootstrap-neon-roles.sh --target-env dev
# ==============================================================================

TARGET_ENV=""
BUSINESS_DB_ONLY="false"
while [[ $# -gt 0 ]]; do
  case "$1" in
    --target-env)
      [[ $# -ge 2 ]] || { echo "ERROR: --target-env requires one of: dev, uat, production." >&2; exit 1; }
      TARGET_ENV="$2"
      shift 2
      ;;
    --business-db-only|--no-rotate-passwords)
      BUSINESS_DB_ONLY="true"
      shift 1
      ;;
    -h|--help)
      echo "Usage: bootstrap-neon-roles.sh [--target-env dev|uat|production] [--business-db-only]"
      echo "  --business-db-only  Bootstrap schema & grants on a new Business DB shard (e.g. pool_01)"
      echo "                      without altering cluster-wide retail_erp_app/retail_erp_migrator passwords."
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      exit 1
      ;;
  esac
done

if [[ "$BUSINESS_DB_ONLY" != "true" && -z "${NEON_PLATFORM_ADMIN_URL:-}" ]]; then
  echo "ERROR: NEON_PLATFORM_ADMIN_URL (direct, non-pooler Neon admin URL) is required unless --business-db-only is set." >&2
  exit 1
fi

if [[ -z "${NEON_BUSINESS_ADMIN_URL:-}" ]]; then
  echo "ERROR: NEON_BUSINESS_ADMIN_URL (direct, non-pooler Neon admin URL) is required." >&2
  exit 1
fi

if [[ "$BUSINESS_DB_ONLY" != "true" ]] && [[ -z "${RETAIL_ERP_MIGRATOR_PASSWORD:-}" || -z "${RETAIL_ERP_APP_PASSWORD:-}" ]]; then
  echo "ERROR: RETAIL_ERP_MIGRATOR_PASSWORD and RETAIL_ERP_APP_PASSWORD are required unless --business-db-only is set." >&2
  exit 1
fi

if [[ "$BUSINESS_DB_ONLY" != "true" && "${NEON_PLATFORM_ADMIN_URL:-}" == *"-pooler."* ]] || [[ "${NEON_BUSINESS_ADMIN_URL}" == *"-pooler."* ]]; then
  echo "ERROR: Admin bootstrap URLs must be direct Neon endpoints (not -pooler)." >&2
  exit 1
fi

if [[ -n "$TARGET_ENV" ]]; then
  TARGET_ENV_CHECK="$TARGET_ENV" BUSINESS_DB_ONLY_CHECK="$BUSINESS_DB_ONLY" node -e '
    const rawEnv = (process.env.TARGET_ENV_CHECK || "").trim().toLowerCase();
    const businessOnly = process.env.BUSINESS_DB_ONLY_CHECK === "true";
    const env = rawEnv === "development" ? "dev" : rawEnv;
    if (!["dev", "uat", "production"].includes(env)) {
      throw new Error(`Invalid --target-env "${rawEnv}". Expected development (or dev), uat, or production.`);
    }
    const devRe = /(^|[_-])dev($|[_-])|dev$/i;
    const uatRe = /(^|[_-])uat($|[_-])|uat$/i;
    const nonProdRe = /(^|[_-])(dev|uat|test|shadow|staging|demo|local)($|[_-])|(dev|uat|test|shadow)$/i;
    const targets = businessOnly
      ? [["NEON_BUSINESS_ADMIN_URL", false]]
      : [["NEON_PLATFORM_ADMIN_URL", true], ["NEON_BUSINESS_ADMIN_URL", false]];
    for (const [key, expectPlatform] of targets) {
      const parsed = new URL(process.env[key]);
      const db = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).trim();
      if (expectPlatform && !db.toLowerCase().includes("platform")) {
        throw new Error(`${key} must target a Platform DB (got "${db}").`);
      }
      if (!expectPlatform && db.toLowerCase().includes("platform")) {
        throw new Error(`${key} must target a Business DB (got "${db}").`);
      }
      if (env === "dev" && (!devRe.test(db) || uatRe.test(db))) {
        throw new Error(`Refusing --target-env dev against non-DEV database "${db}".`);
      }
      if (env === "uat" && (!uatRe.test(db) || devRe.test(db))) {
        throw new Error(`Refusing --target-env uat against non-UAT database "${db}".`);
      }
      if (env === "production" && nonProdRe.test(db)) {
        throw new Error(`Refusing --target-env production against non-production database "${db}".`);
      }
    }
    console.log(`Verified Neon bootstrap targets match --target-env=${env} (businessOnly=${businessOnly}).`);
  '
fi

bootstrap_roles_and_verify() {
  local target_url="$1"
  local schema_name="$2"
  local default_table_grants="$3"

  psql -q -v ON_ERROR_STOP=1 "$target_url" \
    --set=schema_name="$schema_name" \
    --set=default_table_grants="$default_table_grants" \
    --set=business_only="$BUSINESS_DB_ONLY" \
    --set=migrator_pw="${RETAIL_ERP_MIGRATOR_PASSWORD:-}" \
    --set=app_pw="${RETAIL_ERP_APP_PASSWORD:-}" <<-'EOSQL'
\o /dev/null
SELECT set_config('retail_erp.business_only', :'business_only', false);
SELECT set_config('retail_erp.migrator_password', :'migrator_pw', false);
SELECT set_config('retail_erp.app_password', :'app_pw', false);
\o

DO $$
DECLARE
  is_business_only boolean := current_setting('retail_erp.business_only', true) = 'true';
  migrator_pw text := current_setting('retail_erp.migrator_password', true);
  app_pw      text := current_setting('retail_erp.app_password', true);
BEGIN
  IF is_business_only THEN
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator') THEN
      RAISE EXCEPTION 'Role retail_erp_migrator must already exist before running --business-db-only.';
    END IF;
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
      RAISE EXCEPTION 'Role retail_erp_app must already exist before running --business-db-only.';
    END IF;
  ELSE
    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator') THEN
      EXECUTE format(
        'CREATE ROLE retail_erp_migrator LOGIN PASSWORD %L NOCREATEDB NOCREATEROLE NOINHERIT',
        migrator_pw
      );
    ELSE
      EXECUTE format(
        'ALTER ROLE retail_erp_migrator WITH LOGIN PASSWORD %L NOCREATEDB NOCREATEROLE NOINHERIT',
        migrator_pw
      );
    END IF;

    IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
      EXECUTE format(
        'CREATE ROLE retail_erp_app LOGIN PASSWORD %L NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
        app_pw
      );
    ELSE
      EXECUTE format(
        'ALTER ROLE retail_erp_app WITH LOGIN PASSWORD %L NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS',
        app_pw
      );
    END IF;
  END IF;

  IF current_setting('server_version_num')::int >= 160000 THEN
    EXECUTE format('GRANT retail_erp_migrator TO %I WITH SET TRUE', current_user);
  ELSIF NOT pg_has_role(current_user, 'retail_erp_migrator', 'MEMBER') THEN
    EXECUTE format('GRANT retail_erp_migrator TO %I', current_user);
  END IF;
END
$$;

ALTER ROLE retail_erp_migrator SET timezone TO 'UTC';
ALTER ROLE retail_erp_app SET timezone TO 'UTC';
ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout TO '30s';

SELECT format('GRANT CONNECT, CREATE ON DATABASE %I TO retail_erp_migrator', current_database())\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO retail_erp_app', current_database())\gexec

SELECT format('CREATE SCHEMA IF NOT EXISTS %I AUTHORIZATION retail_erp_migrator', :'schema_name')\gexec
SELECT format('GRANT USAGE ON SCHEMA %I TO retail_erp_app', :'schema_name')\gexec

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator;

SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA %I GRANT %s ON TABLES TO retail_erp_app',
  :'schema_name',
  :'default_table_grants'
)\gexec
SELECT format(
  'ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA %I GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app',
  :'schema_name'
)\gexec

DO $$
DECLARE
  v_super boolean;
  v_bypass boolean;
  v_mig_super boolean;
  v_mig_bypass boolean;
  v_neon_member boolean := false;
  v_mig_neon_member boolean := false;
  v_app_in_mig boolean := false;
  v_app_in_owner boolean := false;
BEGIN
  SELECT rolsuper, rolbypassrls
  INTO v_super, v_bypass
  FROM pg_roles
  WHERE rolname = 'retail_erp_app';

  IF v_super IS DISTINCT FROM false OR v_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Security invariant failed: retail_erp_app has rolsuper=% rolbypassrls=%', v_super, v_bypass;
  END IF;

  SELECT rolsuper, rolbypassrls
  INTO v_mig_super, v_mig_bypass
  FROM pg_roles
  WHERE rolname = 'retail_erp_migrator';

  IF v_mig_super IS DISTINCT FROM false OR v_mig_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Security invariant failed: retail_erp_migrator has rolsuper=% rolbypassrls=%', v_mig_super, v_mig_bypass;
  END IF;

  SELECT pg_has_role('retail_erp_app', 'retail_erp_migrator', 'MEMBER') INTO v_app_in_mig;
  IF v_app_in_mig THEN
    RAISE EXCEPTION 'Security invariant failed: retail_erp_app must NOT belong to retail_erp_migrator';
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neondb_owner') THEN
    SELECT pg_has_role('retail_erp_app', 'neondb_owner', 'MEMBER') INTO v_app_in_owner;
    IF v_app_in_owner THEN
      RAISE EXCEPTION 'Security invariant failed: retail_erp_app must NOT belong to neondb_owner';
    END IF;
  END IF;

  IF EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'neon_superuser') THEN
    SELECT pg_has_role('retail_erp_app', 'neon_superuser', 'MEMBER') INTO v_neon_member;
    IF v_neon_member THEN
      RAISE EXCEPTION 'Security invariant failed: retail_erp_app must NOT belong to neon_superuser';
    END IF;
    SELECT pg_has_role('retail_erp_migrator', 'neon_superuser', 'MEMBER') INTO v_mig_neon_member;
    IF v_mig_neon_member THEN
      RAISE EXCEPTION 'Security invariant failed: retail_erp_migrator must NOT belong to neon_superuser';
    END IF;
  END IF;
END
$$;
EOSQL
}

if [[ "$BUSINESS_DB_ONLY" != "true" ]]; then
  echo "Bootstrapping Neon roles and platform schema..."
  bootstrap_roles_and_verify "$NEON_PLATFORM_ADMIN_URL" "platform" "SELECT"
else
  echo "Skipping platform DB & cluster-wide password rotation (--business-db-only mode)..."
fi

echo "Bootstrapping Neon business schema & grants..."
bootstrap_roles_and_verify "$NEON_BUSINESS_ADMIN_URL" "business" "SELECT, INSERT, UPDATE, DELETE"

echo "Verified: retail_erp_migrator and retail_erp_app (NOBYPASSRLS, UTC, 30s idle-in-tx timeout) are ready on Neon."
