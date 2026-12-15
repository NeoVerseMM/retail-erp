#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Local DEV Stale Integration-Test Tenant Cleanup CLI
# ==============================================================================
# Identifies (default: --dry-run) or removes (--execute with verified backups
# and explicit confirmation token) stale integration-test and POS benchmark
# tenants that accumulated inside local DEV databases:
#   - Platform DB: duwunstar_platform_dev
#   - Business DB: duwunstardev
#
# Strict Safety Invariants:
#   1. ONLY accepts localhost / 127.0.0.1 connections (NEVER .neon.tech or remote).
#   2. ONLY accepts database names `duwunstar_platform_dev` and `duwunstardev`.
#   3. ALWAYS preserves protected baseline tenants (`duwun-star`, `pilot-electronics`)
#      and `superadmin@retail-erp.local`.
#   4. Defaults to `--dry-run` (strictly READ ONLY).
#   5. `--execute` requires BOTH a verified `--backup-dir` containing non-empty
#      `duwunstar_platform_dev.dump` + `duwunstardev.dump` files AND explicit
#      `--confirm DELETE_LOCAL_DEV_TEST_TENANTS`.
# ==============================================================================

usage() {
  cat <<'EOF'
Usage: cleanup-local-dev-test-tenants.sh [OPTIONS]

Options:
  --dry-run                         Read-only audit of stale DEV test tenants (DEFAULT)
  --execute                         Delete matched stale test tenants from local DEV
  --backup-dir <path>               Required with --execute: directory containing non-empty
                                    duwunstar_platform_dev.dump and duwunstardev.dump
  --confirm <token>                 Required with --execute: must be exactly
                                    DELETE_LOCAL_DEV_TEST_TENANTS
  -h, --help                        Show this help message

Required environment variables (local migrator URLs; never logged):
  PLATFORM_DIRECT_DATABASE_URL      Must target localhost/127.0.0.1 -> duwunstar_platform_dev
  BUSINESS_DIRECT_DATABASE_URL      Must target localhost/127.0.0.1 -> duwunstardev
EOF
}

MODE="dry-run"
BACKUP_DIR=""
CONFIRM_TOKEN=""

while [[ $# -gt 0 ]]; do
  case "$1" in
    --dry-run)
      MODE="dry-run"
      shift
      ;;
    --execute)
      MODE="execute"
      shift
      ;;
    --backup-dir)
      [[ $# -ge 2 ]] || { echo "ERROR: --backup-dir requires a path." >&2; exit 1; }
      BACKUP_DIR="$2"
      shift 2
      ;;
    --confirm)
      [[ $# -ge 2 ]] || { echo "ERROR: --confirm requires a token." >&2; exit 1; }
      CONFIRM_TOKEN="$2"
      shift 2
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown option: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

for cmd in psql node; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command '${cmd}' not found in PATH." >&2
    exit 1
  fi
done

if [[ -z "${PLATFORM_DIRECT_DATABASE_URL:-}" || -z "${BUSINESS_DIRECT_DATABASE_URL:-}" ]]; then
  echo "ERROR: PLATFORM_DIRECT_DATABASE_URL and BUSINESS_DIRECT_DATABASE_URL must be exported." >&2
  exit 1
fi

# Strictly validate URLs without ever echoing credentials.
node -e '
  const checks = [
    { key: "PLATFORM_DIRECT_DATABASE_URL", expectedDb: "duwunstar_platform_dev" },
    { key: "BUSINESS_DIRECT_DATABASE_URL", expectedDb: "duwunstardev" },
  ];
  for (const { key, expectedDb } of checks) {
    const raw = (process.env[key] || "").trim();
    const parsed = new URL(raw);
    const host = parsed.hostname.toLowerCase();
    const db = decodeURIComponent(parsed.pathname.replace(/^\/+/, "")).trim();
    if (host === "neon.tech" || host.endsWith(".neon.tech")) {
      throw new Error(`BLOCKED: ${key} targets a Neon endpoint (${host}/${db}).`);
    }
    if (host !== "localhost" && host !== "127.0.0.1") {
      throw new Error(`BLOCKED: ${key} targets non-local host (${host}/${db}).`);
    }
    if (db !== expectedDb) {
      throw new Error(`BLOCKED: ${key} targets "${db}", expected "${expectedDb}".`);
    }
  }
  console.log("Verified local DEV targets: localhost/duwunstar_platform_dev and localhost/duwunstardev");
'

ACTUAL_PLAT_DB="$(psql -X -q -t -A -v ON_ERROR_STOP=1 "$PLATFORM_DIRECT_DATABASE_URL" -c "SELECT current_database();")"
ACTUAL_BIZ_DB="$(psql -X -q -t -A -v ON_ERROR_STOP=1 "$BUSINESS_DIRECT_DATABASE_URL" -c "SELECT current_database();")"

if [[ "$ACTUAL_PLAT_DB" != "duwunstar_platform_dev" || "$ACTUAL_BIZ_DB" != "duwunstardev" ]]; then
  echo "ERROR: Connected DB mismatch (platform=${ACTUAL_PLAT_DB}, business=${ACTUAL_BIZ_DB}). Aborting." >&2
  exit 1
fi

STALE_SLUG_REGEX='^(m[0-9]+|p[0-9]+[a-z]?|sp|it|rp|ddb|bench)-'

echo "=============================================================================="
echo "Duwun Star Local DEV Stale Test Tenant Audit (mode=${MODE})"
echo "=============================================================================="

psql -X -v ON_ERROR_STOP=1 "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=stale_regex="$STALE_SLUG_REGEX" <<-'EOSQL'
BEGIN TRANSACTION READ ONLY;

SELECT
  count(*)::int AS total_tenants,
  count(*) FILTER (WHERE slug IN ('duwun-star', 'pilot-electronics'))::int AS protected_baseline_tenants,
  count(*) FILTER (
    WHERE slug NOT IN ('duwun-star', 'pilot-electronics')
      AND slug ~ :'stale_regex'
  )::int AS matched_stale_test_tenants,
  count(*) FILTER (
    WHERE slug NOT IN ('duwun-star', 'pilot-electronics')
      AND slug !~ :'stale_regex'
  )::int AS unmatched_other_tenants
FROM platform.tenants;

SELECT
  split_part(slug, '-', 1) || '-' || split_part(slug, '-', 2) AS prefix,
  count(*)::int AS stale_tenant_count,
  min(created_at)::date AS earliest_date,
  max(created_at)::date AS latest_date
FROM platform.tenants
WHERE slug NOT IN ('duwun-star', 'pilot-electronics')
  AND slug ~ :'stale_regex'
GROUP BY 1
ORDER BY stale_tenant_count DESC, prefix ASC;

COMMIT;
EOSQL

if [[ "$MODE" == "dry-run" ]]; then
  echo ""
  echo "Dry-run complete. Zero rows modified."
  echo "See docs/database/LOCAL_DATABASE_CLEANUP_PLAN.md for backup + execution steps."
  exit 0
fi

if [[ "$CONFIRM_TOKEN" != "DELETE_LOCAL_DEV_TEST_TENANTS" ]]; then
  echo "ERROR: --execute requires --confirm DELETE_LOCAL_DEV_TEST_TENANTS" >&2
  exit 1
fi

if [[ -z "$BACKUP_DIR" ]]; then
  echo "ERROR: --execute requires --backup-dir <path> containing verified pg_dump backups." >&2
  exit 1
fi

for dump_file in "duwunstar_platform_dev.dump" "duwunstardev.dump"; do
  full_path="${BACKUP_DIR}/${dump_file}"
  if [[ ! -s "$full_path" ]]; then
    echo "ERROR: Missing or empty backup artifact: ${full_path}" >&2
    exit 1
  fi
done

STALE_IDS="$(psql -X -q -t -A -v ON_ERROR_STOP=1 "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=stale_regex="$STALE_SLUG_REGEX" <<-'EOSQL'
SELECT string_agg(id::text, ',')
FROM platform.tenants
WHERE slug NOT IN ('duwun-star', 'pilot-electronics')
  AND slug ~ :'stale_regex';
EOSQL
)"

if [[ -z "$STALE_IDS" ]]; then
  echo "No stale test tenants matched. Nothing to delete."
  exit 0
fi

echo "Cleaning Business DB (duwunstardev) rows for matched stale test tenants in one transaction..."
psql -X -v ON_ERROR_STOP=1 "$BUSINESS_DIRECT_DATABASE_URL" \
  --set=stale_ids="$STALE_IDS" <<-'EOSQL'
BEGIN;

SELECT set_config('retail_erp.stale_ids', :'stale_ids', true);

DO $$
DECLARE
  v_ids uuid[] := string_to_array(current_setting('retail_erp.stale_ids'), ',')::uuid[];
  v_tid uuid;
  v_tbl record;
  v_ordered_tables text[];
  v_table_name text;
  v_deleted bigint;
  v_total_deleted bigint := 0;
BEGIN
  -- Keep FORCE ROW LEVEL SECURITY active and bind strictly to SYSTEM actor per tenant_id
  PERFORM set_config('app.actor_type', 'SYSTEM', true);
  PERFORM set_config('app.current_customer_id', '', true);

  -- Disable user immutability triggers strictly inside this local DEV cleanup transaction
  FOR v_tbl IN
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'business' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  LOOP
    EXECUTE format('ALTER TABLE business.%I DISABLE TRIGGER USER', v_tbl.table_name);
  END LOOP;

  -- Compute reverse FK topological order (children before parents) once
  WITH RECURSIVE
  tables AS (
    SELECT c.oid, c.relname
    FROM pg_class c
    JOIN pg_namespace n ON n.oid = c.relnamespace
    WHERE n.nspname = 'business' AND c.relkind = 'r'
  ),
  deps AS (
    SELECT DISTINCT con.conrelid AS child_oid, con.confrelid AS parent_oid
    FROM pg_constraint con
    JOIN tables child ON child.oid = con.conrelid
    JOIN tables parent ON parent.oid = con.confrelid
    WHERE con.contype = 'f' AND con.conrelid <> con.confrelid
  ),
  depth AS (
    SELECT t.oid, t.relname, 0 AS lvl
    FROM tables t
    WHERE NOT EXISTS (SELECT 1 FROM deps d WHERE d.child_oid = t.oid)
    UNION ALL
    SELECT d.child_oid, t.relname, dp.lvl + 1
    FROM deps d
    JOIN depth dp ON dp.oid = d.parent_oid
    JOIN tables t ON t.oid = d.child_oid
    WHERE dp.lvl < 32
  ),
  ordered AS (
    SELECT relname, max(lvl) AS max_lvl
    FROM depth
    GROUP BY relname
  )
  SELECT array_agg(relname ORDER BY max_lvl DESC, relname ASC)
  INTO v_ordered_tables
  FROM ordered;

  -- Delete one matched stale tenant at a time under strict FORCE RLS scoping
  FOREACH v_tid IN ARRAY v_ids LOOP
    PERFORM set_config('app.current_tenant_id', v_tid::text, true);

    FOREACH v_table_name IN ARRAY v_ordered_tables LOOP
      IF v_table_name = 'categories' THEN
        UPDATE business.categories SET parent_id = NULL WHERE tenant_id = v_tid;
      ELSIF v_table_name = 'cashier_sessions' THEN
        UPDATE business.cashier_sessions SET handover_from_session_id = NULL WHERE tenant_id = v_tid;
      END IF;
      EXECUTE format('DELETE FROM business.%I WHERE tenant_id = $1', v_table_name) USING v_tid;
      GET DIAGNOSTICS v_deleted = ROW_COUNT;
      v_total_deleted := v_total_deleted + v_deleted;
    END LOOP;
  END LOOP;

  RAISE NOTICE 'Deleted % total business rows across % stale test tenants under FORCE RLS.', v_total_deleted, array_length(v_ids, 1);

  FOR v_tbl IN
    SELECT table_name
    FROM information_schema.tables
    WHERE table_schema = 'business' AND table_type = 'BASE TABLE'
    ORDER BY table_name
  LOOP
    EXECUTE format('ALTER TABLE business.%I ENABLE TRIGGER USER', v_tbl.table_name);
  END LOOP;
END
$$;

COMMIT;
EOSQL

echo "Cleaning Platform DB (duwunstar_platform_dev) rows for matched stale test tenants in one transaction..."
psql -X -v ON_ERROR_STOP=1 "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=stale_ids="$STALE_IDS" <<-'EOSQL'
BEGIN;

SELECT set_config('retail_erp.stale_ids', :'stale_ids', true);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.platform_audit_logs
WHERE target_tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.pos_pin_sessions WHERE tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.sessions WHERE tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.subscriptions WHERE tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.tenant_memberships WHERE tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.tenant_databases WHERE tenant_id IN (SELECT id FROM stale);

WITH stale AS (
  SELECT unnest(string_to_array(current_setting('retail_erp.stale_ids'), ','))::uuid AS id
)
DELETE FROM platform.tenants WHERE id IN (SELECT id FROM stale);

DELETE FROM platform.users u
WHERE u.email <> 'superadmin@retail-erp.local'
  AND u.platform_role = 'NONE'
  AND u.email LIKE '%@example.local'
  AND NOT EXISTS (SELECT 1 FROM platform.tenant_memberships tm WHERE tm.user_id = u.id)
  AND NOT EXISTS (SELECT 1 FROM platform.platform_audit_logs pal WHERE pal.actor_user_id = u.id);

COMMIT;
EOSQL

echo "Local DEV stale test tenant cleanup complete."
