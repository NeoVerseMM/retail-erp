#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Isolated PostgreSQL 18 Compatibility Validator
# ==============================================================================
# Spins up an ephemeral `postgres:18-alpine` container on 127.0.0.1:55432
# (completely isolated from local port 5432 DEV/UAT and Neon Production),
# validates Prisma 7 schemas, applies all Platform & Business migrations,
# verifies FORCE RLS + NOBYPASSRLS invariants, seeds baseline data, runs the
# complete 16-file RLS integration suite, and tears the container down.
# ==============================================================================

REPO_ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/../../.." && pwd)"
COMPOSE_FILE="${REPO_ROOT}/infrastructure/docker/docker-compose.pg18-test.yml"
PG18_PORT="${PG18_TEST_PORT:-55432}"

if ! command -v docker >/dev/null 2>&1; then
  echo "ERROR: Docker CLI not found in PATH. Install/start Docker Desktop, OrbStack, or Colima (or run GitHub Actions workflow 'Verify — PostgreSQL 18 Compatibility')." >&2
  exit 1
fi

if ! docker info >/dev/null 2>&1; then
  echo "ERROR: Docker daemon is not running. Start Docker and re-run this script." >&2
  exit 1
fi

if ! docker compose version >/dev/null 2>&1; then
  echo "ERROR: 'docker compose' plugin is required." >&2
  exit 1
fi

cleanup() {
  local exit_code=$?
  echo "[pg18-validate] Tearing down ephemeral PostgreSQL 18 container..."
  PG18_TEST_PORT="$PG18_PORT" docker compose -f "$COMPOSE_FILE" down -v --remove-orphans >/dev/null 2>&1 || true
  exit "$exit_code"
}
trap cleanup EXIT

echo "[pg18-validate] Starting isolated postgres:18-alpine on 127.0.0.1:${PG18_PORT}..."
PG18_TEST_PORT="$PG18_PORT" docker compose -f "$COMPOSE_FILE" up -d --wait

SERVER_VERSION="$(docker exec retail-erp-postgres18-compat-test psql -U postgres -d postgres -t -A -c "SHOW server_version;")"
SERVER_VERSION_NUM="$(docker exec retail-erp-postgres18-compat-test psql -U postgres -d postgres -t -A -c "SHOW server_version_num;")"
echo "[pg18-validate] Verified isolated container PostgreSQL version: ${SERVER_VERSION} (${SERVER_VERSION_NUM})"

if [[ "${SERVER_VERSION_NUM}" -lt 180000 ]]; then
  echo "ERROR: Expected PostgreSQL 18+, got ${SERVER_VERSION}." >&2
  exit 1
fi

PLATFORM_DIRECT_URL="postgresql://retail_erp_migrator:migrator_dev_only@127.0.0.1:${PG18_PORT}/duwunstar_platform_test"
BUSINESS_DIRECT_URL="postgresql://retail_erp_migrator:migrator_dev_only@127.0.0.1:${PG18_PORT}/duwunstar_test"
PLATFORM_APP_URL="postgresql://retail_erp_app:app_dev_only@127.0.0.1:${PG18_PORT}/duwunstar_platform_test"
BUSINESS_APP_URL="postgresql://retail_erp_app:app_dev_only@127.0.0.1:${PG18_PORT}/duwunstar_test"

cd "$REPO_ROOT"

echo "[pg18-validate] Step 1/5: Prisma schema validation & client generation..."
NODE_ENV=test \
PLATFORM_DIRECT_DATABASE_URL="$PLATFORM_DIRECT_URL" \
BUSINESS_DIRECT_DATABASE_URL="$BUSINESS_DIRECT_URL" \
  pnpm --filter @retail-erp/api run prisma:validate

NODE_ENV=test \
PLATFORM_DIRECT_DATABASE_URL="$PLATFORM_DIRECT_URL" \
BUSINESS_DIRECT_DATABASE_URL="$BUSINESS_DIRECT_URL" \
  pnpm --filter @retail-erp/api run prisma:generate

echo "[pg18-validate] Step 2/5: Applying all Platform & Business migrations from scratch on PG 18..."
NODE_ENV=test \
PLATFORM_DIRECT_DATABASE_URL="$PLATFORM_DIRECT_URL" \
BUSINESS_DIRECT_DATABASE_URL="$BUSINESS_DIRECT_URL" \
  pnpm --filter @retail-erp/api run prisma:migrate:deploy

echo "[pg18-validate] Step 3/5: Verifying NOBYPASSRLS, FORCE RLS (68/68), and schema invariants..."
docker exec -i retail-erp-postgres18-compat-test psql -v ON_ERROR_STOP=1 -U postgres -d duwunstar_test <<-'EOSQL'
DO $$
DECLARE
  v_super boolean;
  v_bypass boolean;
  v_table_count int;
  v_force_rls_count int;
  v_unscoped_count int;
BEGIN
  SELECT rolsuper, rolbypassrls INTO v_super, v_bypass FROM pg_roles WHERE rolname = 'retail_erp_app';
  IF v_super IS DISTINCT FROM false OR v_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Invariant failed: retail_erp_app has rolsuper=% rolbypassrls=%', v_super, v_bypass;
  END IF;

  SELECT
    count(*)::int,
    count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)::int
  INTO v_table_count, v_force_rls_count
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'business' AND c.relkind = 'r';

  IF v_table_count < 68 OR v_force_rls_count <> v_table_count THEN
    RAISE EXCEPTION 'Invariant failed: business tables=% force_rls=%', v_table_count, v_force_rls_count;
  END IF;

  SELECT count(*)::int INTO v_unscoped_count
  FROM information_schema.tables t
  WHERE t.table_schema = 'business'
    AND t.table_type = 'BASE TABLE'
    AND NOT EXISTS (
      SELECT 1 FROM information_schema.columns col
      WHERE col.table_schema = t.table_schema
        AND col.table_name = t.table_name
        AND col.column_name = 'tenant_id'
    );
  IF v_unscoped_count <> 0 THEN
    RAISE EXCEPTION 'Invariant failed: % business tables lack tenant_id', v_unscoped_count;
  END IF;

  RAISE NOTICE 'Verified PG 18 invariants: retail_erp_app NOBYPASSRLS, %/% business tables FORCE RLS, 0 unscoped tables.', v_force_rls_count, v_table_count;
END
$$;
EOSQL

echo "[pg18-validate] Step 4/5: Seeding baseline data on isolated PG 18 test databases..."
NODE_ENV=test \
SEED_PROFILE=dev \
PLATFORM_DIRECT_DATABASE_URL="$PLATFORM_DIRECT_URL" \
BUSINESS_DIRECT_DATABASE_URL="$BUSINESS_DIRECT_URL" \
DEFAULT_BUSINESS_DB_KEY=duwunstar \
MFA_ENCRYPTION_KEY="ci-test-mfa-encryption-key-min-32-chars!!" \
SEED_SUPERADMIN_TOTP_SECRET="JBSWY3DPEHPK3PXP" \
SEED_ADMIN_PASSWORD="DevAdmin#2026!" \
SEED_CUSTOMER_PASSCODE="246810" \
  pnpm --filter @retail-erp/api run prisma:seed

echo "[pg18-validate] Step 5/5: Running complete 16-file RLS integration suite on isolated PG 18..."
NODE_ENV=test \
PLATFORM_DATABASE_URL="$PLATFORM_APP_URL" \
DEFAULT_BUSINESS_DB_KEY=duwunstar \
BUSINESS_DB_URL_DUWUNSTAR="$BUSINESS_APP_URL" \
JWT_ACCESS_SECRET="ci-test-jwt-access-secret-min-32-chars!!" \
MFA_ENCRYPTION_KEY="ci-test-mfa-encryption-key-min-32-chars!!" \
SEED_SUPERADMIN_TOTP_SECRET="JBSWY3DPEHPK3PXP" \
SEED_ADMIN_PASSWORD="DevAdmin#2026!" \
  pnpm --filter @retail-erp/api run test:integration

echo "[pg18-validate] SUCCESS: Full PostgreSQL 18 (${SERVER_VERSION}) compatibility validated."
