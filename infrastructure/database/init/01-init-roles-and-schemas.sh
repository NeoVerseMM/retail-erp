#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — PostgreSQL Roles, Dual DBs & Shadow DB Bootstrap
# ==============================================================================
# Creates separated Platform and Business databases plus restricted roles:
#   - retail_erp_migrator (schema owner / Prisma migrations only)
#   - retail_erp_app      (NOSUPERUSER, NOBYPASSRLS runtime role)
#
# Defaults target Development:
#   Platform DB: duwunstar_platform_dev (+ duwunstar_platform_dev_shadow)
#   Business DB: duwunstardev           (+ duwunstardev_shadow)
#
# Docker Compose entrypoint OR manual execution:
#   PGUSER=$(whoami) bash infrastructure/database/init/01-init-roles-and-schemas.sh
# ==============================================================================

POSTGRES_USER="${POSTGRES_USER:-${PGUSER:-postgres}}"
MAINTENANCE_DB="${POSTGRES_MAINTENANCE_DB:-${POSTGRES_DB:-postgres}}"

PLATFORM_DB="${PLATFORM_POSTGRES_DB:-duwunstar_platform_dev}"
BUSINESS_DB="${BUSINESS_POSTGRES_DB:-duwunstardev}"
PLATFORM_SHADOW_DB="${PLATFORM_SHADOW_DB:-${PLATFORM_DB}_shadow}"
BUSINESS_SHADOW_DB="${BUSINESS_SHADOW_DB:-${BUSINESS_DB}_shadow}"

MIGRATOR_PW="${RETAIL_ERP_MIGRATOR_PASSWORD:-migrator_dev_only}"
APP_PW="${RETAIL_ERP_APP_PASSWORD:-app_dev_only}"

if [[ "${NODE_ENV:-development}" == "production" || "${NODE_ENV:-development}" == "staging" || "${NODE_ENV:-development}" == "uat" ]]; then
  if [[ "$MIGRATOR_PW" == "migrator_dev_only" || "$APP_PW" == "app_dev_only" ]]; then
    echo "ERROR: Default dev role passwords are forbidden in uat/staging/production." >&2
    exit 1
  fi
fi

# 1. Create/update roles and databases from maintenance DB
psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$MAINTENANCE_DB" \
  --set=platform_db="$PLATFORM_DB" \
  --set=business_db="$BUSINESS_DB" \
  --set=platform_shadow_db="$PLATFORM_SHADOW_DB" \
  --set=business_shadow_db="$BUSINESS_SHADOW_DB" \
  --set=create_shadow="${CREATE_SHADOW_DB:-true}" \
  --set=migrator_pw="$MIGRATOR_PW" \
  --set=app_pw="$APP_PW" <<-'EOSQL'
SELECT set_config('retail_erp.migrator_password', :'migrator_pw', false);
SELECT set_config('retail_erp.app_password', :'app_pw', false);

DO $$
DECLARE
  migrator_pw text := current_setting('retail_erp.migrator_password', true);
  app_pw      text := current_setting('retail_erp.app_password', true);
BEGIN
  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_migrator') THEN
    EXECUTE format('CREATE ROLE retail_erp_migrator LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT', migrator_pw);
  ELSE
    EXECUTE format('ALTER ROLE retail_erp_migrator WITH PASSWORD %L', migrator_pw);
  END IF;

  IF NOT EXISTS (SELECT 1 FROM pg_roles WHERE rolname = 'retail_erp_app') THEN
    EXECUTE format('CREATE ROLE retail_erp_app LOGIN PASSWORD %L NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS', app_pw);
  ELSE
    EXECUTE format('ALTER ROLE retail_erp_app WITH PASSWORD %L NOBYPASSRLS', app_pw);
  END IF;
END
$$;

SELECT format('CREATE DATABASE %I TEMPLATE template0 ENCODING ''UTF8''', :'platform_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'platform_db')\gexec

SELECT format('CREATE DATABASE %I TEMPLATE template0 ENCODING ''UTF8''', :'business_db')
WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'business_db')\gexec

SELECT format('CREATE DATABASE %I OWNER retail_erp_migrator TEMPLATE template0 ENCODING ''UTF8''', :'platform_shadow_db')
WHERE :'create_shadow' = 'true'
  AND NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'platform_shadow_db')\gexec

SELECT format('CREATE DATABASE %I OWNER retail_erp_migrator TEMPLATE template0 ENCODING ''UTF8''', :'business_shadow_db')
WHERE :'create_shadow' = 'true'
  AND NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'business_shadow_db')\gexec
EOSQL

# 2. Initialize Platform Database schema & least-privilege defaults
psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$PLATFORM_DB" \
  --set=db_name="$PLATFORM_DB" <<-'EOSQL'
SELECT format('GRANT CONNECT, CREATE ON DATABASE %I TO retail_erp_migrator', :'db_name')\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO retail_erp_app', :'db_name')\gexec

CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION retail_erp_migrator;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator;

GRANT USAGE ON SCHEMA platform TO retail_erp_app;

-- Least-privilege platform defaults: grant SELECT only by default; explicit write
-- grants are applied inside platform migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform
  GRANT SELECT ON TABLES TO retail_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform
  GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app;
EOSQL

# 3. Initialize Business Database schema & least-privilege defaults
psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$BUSINESS_DB" \
  --set=db_name="$BUSINESS_DB" <<-'EOSQL'
SELECT format('GRANT CONNECT, CREATE ON DATABASE %I TO retail_erp_migrator', :'db_name')\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO retail_erp_app', :'db_name')\gexec

CREATE SCHEMA IF NOT EXISTS business AUTHORIZATION retail_erp_migrator;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator;

GRANT USAGE ON SCHEMA business TO retail_erp_app;

-- Business schema defaults: append-only ledger tables (inventory_movements,
-- loyalty_transactions, audit_logs) explicitly revoke UPDATE, DELETE in migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO retail_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business
  GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app;
EOSQL
