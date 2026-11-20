#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Retail ERP SaaS — PostgreSQL Roles, Schemas & Shadow DB Bootstrap
# ==============================================================================
# Executed automatically by PostgreSQL Docker entrypoint OR manually via:
#   PGHOST=localhost PGUSER=postgres PGDATABASE=retail_erp_dev \
#   bash infrastructure/database/init/01-init-roles-and-schemas.sh
# ==============================================================================

POSTGRES_USER="${POSTGRES_USER:-${PGUSER:-postgres}}"
POSTGRES_DB="${POSTGRES_DB:-${PGDATABASE:-retail_erp_dev}}"
SHADOW_DB="${RETAIL_ERP_SHADOW_DB:-retail_erp_shadow}"
MIGRATOR_PW="${RETAIL_ERP_MIGRATOR_PASSWORD:-migrator_dev_only}"
APP_PW="${RETAIL_ERP_APP_PASSWORD:-app_dev_only}"

if [[ "${NODE_ENV:-development}" == "production" || "${NODE_ENV:-development}" == "staging" ]]; then
  if [[ "$MIGRATOR_PW" == "migrator_dev_only" || "$APP_PW" == "app_dev_only" ]]; then
    echo "ERROR: Default dev role passwords are forbidden in staging/production." >&2
    exit 1
  fi
fi

psql -v ON_ERROR_STOP=1 \
  --username "$POSTGRES_USER" \
  --dbname "$POSTGRES_DB" \
  --set=db_name="$POSTGRES_DB" \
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

SELECT format('GRANT CONNECT, CREATE ON DATABASE %I TO retail_erp_migrator', :'db_name')\gexec
SELECT format('GRANT CONNECT ON DATABASE %I TO retail_erp_app', :'db_name')\gexec

CREATE SCHEMA IF NOT EXISTS platform AUTHORIZATION retail_erp_migrator;
CREATE SCHEMA IF NOT EXISTS business AUTHORIZATION retail_erp_migrator;

REVOKE ALL ON SCHEMA public FROM PUBLIC;
GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator;

GRANT USAGE ON SCHEMA platform, business TO retail_erp_app;

-- Least-privilege platform defaults: grant SELECT only by default; explicit write
-- grants (e.g., auth_refresh_tokens, platform_audit_logs INSERT) are granted in migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform
  GRANT SELECT ON TABLES TO retail_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA platform
  GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app;

-- Business schema defaults: append-only ledger tables (inventory_movements,
-- loyalty_transactions, audit_logs) explicitly revoke UPDATE, DELETE in migrations.
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business
  GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO retail_erp_app;
ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business
  GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app;
EOSQL

# Create dedicated shadow database owned by retail_erp_migrator for Prisma 7 `migrate dev`
if [[ "${CREATE_SHADOW_DB:-true}" == "true" ]]; then
  psql -v ON_ERROR_STOP=1 --username "$POSTGRES_USER" --dbname "$POSTGRES_DB" --set=shadow_db="$SHADOW_DB" <<-'EOSQL'
  SELECT format('CREATE DATABASE %I OWNER retail_erp_migrator', :'shadow_db')
  WHERE NOT EXISTS (SELECT 1 FROM pg_database WHERE datname = :'shadow_db')\gexec
EOSQL
fi
