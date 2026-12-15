#!/usr/bin/env bash
set -euo pipefail

# ==============================================================================
# Duwun Star Retail ERP — Repeatable Tenant Business DB Promotion CLI
# ==============================================================================
# Safely promotes an existing tenant from a shared pooled Business DB shard
# (e.g., `pool_01`) to a dedicated Business DB (e.g., `shop_acme`) with zero
# data loss, strict PostgreSQL RLS enforcement, and full row-count parity
# verification before flipping `platform.tenant_databases`.
#
# Safety & Architectural Trade-Off (FK-Safe Topological COPY vs replica mode):
#   This script discovers all `business.*` tables with `tenant_id`, sorts them
#   in deterministic FK-safe topological order (Kahn's algorithm over pg_constraint),
#   exports self-referential FK hierarchies (e.g., `categories.parent_id`,
#   `cashier_sessions.handover_from_session_id`) parent-before-child via recursive
#   CTEs, and scopes `ALTER TABLE ... DISABLE/ENABLE TRIGGER USER` strictly inside
#   the single target load transaction ONLY for tables carrying `BEFORE INSERT`
#   user triggers (`invoice_items`, `invoice_discounts`).
#
#   Why NOT `SET session_replication_role = 'replica'`?
#     1. On Neon PostgreSQL (see `bootstrap-neon-roles.sh`), `retail_erp_migrator`
#        is `NOSUPERUSER` and cannot set `session_replication_role = 'replica'`.
#     2. `session_replication_role = 'replica'` suppresses PostgreSQL's internal
#        FK constraint triggers, risking silent import of orphaned rows.
#     3. Topological FK ordering + scoped `TRIGGER USER` toggle (allowed for the
#        table owner `retail_erp_migrator`) keeps 100% of PostgreSQL FK constraint
#        triggers AND `FORCE ROW LEVEL SECURITY` policies active during `COPY`.
#
# Prerequisites:
#   1. Target Business DB exists, roles bootstrapped (`bootstrap-neon-roles.sh`),
#      and all Prisma business migrations deployed (`pnpm --filter @retail-erp/api prisma:migrate:business`).
#   2. API pods configured with `BUSINESS_DB_URL_<UPPER_SNAKE_TARGET_DB_KEY>`
#      (pointing to the `retail_erp_app` NOBYPASSRLS runtime user on target DB).
#   3. Backup SOURCE Business DB before running `--execute`.
#   4. Export direct (non-`-pooler.`) migrator URLs:
#        PLATFORM_DIRECT_DATABASE_URL
#        SOURCE_BUSINESS_DIRECT_URL
#        TARGET_BUSINESS_DIRECT_URL
#
# Usage (defaults to --dry-run; requires explicit --execute to mutate):
#   bash infrastructure/database/scripts/promote-tenant-db.sh \
#     --tenant-id 01950000-0000-7000-8000-000000000101 \
#     --target-db-key shop_acme
#
#   bash infrastructure/database/scripts/promote-tenant-db.sh \
#     --tenant-id 01950000-0000-7000-8000-000000000101 \
#     --target-db-key shop_acme \
#     --target-db-name duwunstar_shop_acme \
#     --execute
# ==============================================================================

usage() {
  cat <<'EOF'
Usage: promote-tenant-db.sh [OPTIONS]

Required arguments (or matching environment variables):
  --tenant-id <uuid>        Tenant UUID to promote (env: TENANT_ID)
  --target-db-key <key>     Target Business DB alias matching ^[a-z][a-z0-9_]{1,63}$
                            (env: TARGET_DB_KEY)

Optional arguments:
  --target-db-name <name>   Target database name metadata (env: TARGET_DB_NAME;
                            defaults to current_database() on TARGET_BUSINESS_DIRECT_URL)
  --drain-seconds <n>       Seconds to wait after setting READ_ONLY so API pods' 30s
                            TenantConnectionManager route caches expire (default: 35)
  --dry-run                 Read-only validation & promotion plan only (DEFAULT)
  --execute                 Perform live cutover (mutates Platform & Target DBs)
  -h, --help                Show this help message

Required environment variables (direct non-pooler URLs; never logged):
  PLATFORM_DIRECT_DATABASE_URL
  SOURCE_BUSINESS_DIRECT_URL
  TARGET_BUSINESS_DIRECT_URL
EOF
}

TENANT_ID="${TENANT_ID:-}"
TARGET_DB_KEY="${TARGET_DB_KEY:-}"
TARGET_DB_NAME="${TARGET_DB_NAME:-}"
DRAIN_SECONDS="${DRAIN_SECONDS:-35}"
MODE="dry-run"
SAW_DRY_RUN=0
SAW_EXECUTE=0

while [[ $# -gt 0 ]]; do
  case "$1" in
    --tenant-id)
      [[ $# -ge 2 ]] || { echo "ERROR: --tenant-id requires a value." >&2; exit 1; }
      TENANT_ID="$2"
      shift 2
      ;;
    --target-db-key)
      [[ $# -ge 2 ]] || { echo "ERROR: --target-db-key requires a value." >&2; exit 1; }
      TARGET_DB_KEY="$2"
      shift 2
      ;;
    --target-db-name)
      [[ $# -ge 2 ]] || { echo "ERROR: --target-db-name requires a value." >&2; exit 1; }
      TARGET_DB_NAME="$2"
      shift 2
      ;;
    --drain-seconds)
      [[ $# -ge 2 ]] || { echo "ERROR: --drain-seconds requires a value." >&2; exit 1; }
      DRAIN_SECONDS="$2"
      shift 2
      ;;
    --dry-run)
      SAW_DRY_RUN=1
      MODE="dry-run"
      shift
      ;;
    --execute)
      SAW_EXECUTE=1
      MODE="execute"
      shift
      ;;
    -h|--help)
      usage
      exit 0
      ;;
    *)
      echo "ERROR: Unknown argument: $1" >&2
      usage >&2
      exit 1
      ;;
  esac
done

if [[ "$SAW_DRY_RUN" -eq 1 && "$SAW_EXECUTE" -eq 1 ]]; then
  echo "ERROR: --dry-run and --execute are mutually exclusive." >&2
  exit 1
fi

for cmd in psql awk mktemp sort diff tr; do
  if ! command -v "$cmd" >/dev/null 2>&1; then
    echo "ERROR: Required command '${cmd}' not found in PATH." >&2
    exit 1
  fi
done

# ------------------------------------------------------------------------------
# Strict Input & Environment Validation (NEVER print connection URLs/passwords)
# ------------------------------------------------------------------------------
TENANT_ID="$(printf '%s' "$TENANT_ID" | tr '[:upper:]' '[:lower:]')"
if [[ ! "$TENANT_ID" =~ ^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$ ]]; then
  echo "ERROR: TENANT_ID must be a valid UUID (got: '${TENANT_ID:-<empty>}')." >&2
  exit 1
fi

if [[ ! "$TARGET_DB_KEY" =~ ^[a-z][a-z0-9_]{1,63}$ ]]; then
  echo "ERROR: TARGET_DB_KEY must match ^[a-z][a-z0-9_]{1,63}$ (got: '${TARGET_DB_KEY:-<empty>}')." >&2
  exit 1
fi

if [[ -n "$TARGET_DB_NAME" && ! "$TARGET_DB_NAME" =~ ^[A-Za-z0-9_-]{1,128}$ ]]; then
  echo "ERROR: TARGET_DB_NAME must match ^[A-Za-z0-9_-]{1,128}$." >&2
  exit 1
fi

if [[ ! "$DRAIN_SECONDS" =~ ^[0-9]+$ ]]; then
  echo "ERROR: --drain-seconds must be a non-negative integer (got: '${DRAIN_SECONDS}')." >&2
  exit 1
fi

for env_var in PLATFORM_DIRECT_DATABASE_URL SOURCE_BUSINESS_DIRECT_URL TARGET_BUSINESS_DIRECT_URL; do
  val="${!env_var:-}"
  if [[ -z "$val" ]]; then
    echo "ERROR: Required environment variable ${env_var} is not set." >&2
    exit 1
  fi
  if [[ "$val" == *"-pooler."* ]]; then
    echo "ERROR: ${env_var} must be a direct PostgreSQL endpoint (not a -pooler PgBouncer URL)." >&2
    exit 1
  fi
done

if [[ "$SOURCE_BUSINESS_DIRECT_URL" == "$TARGET_BUSINESS_DIRECT_URL" ]]; then
  echo "ERROR: SOURCE_BUSINESS_DIRECT_URL and TARGET_BUSINESS_DIRECT_URL must target different databases." >&2
  exit 1
fi

WORK_DIR="$(mktemp -d)"
chmod 700 "$WORK_DIR"
mkdir -p "${WORK_DIR}/data"
chmod 700 "${WORK_DIR}/data"

TENANT_FROZEN=0
PREVIOUS_DB_STATUS=""

cleanup() {
  local exit_code=$?
  rm -rf "$WORK_DIR"
  if [[ "$exit_code" -ne 0 && "$TENANT_FROZEN" -eq 1 ]]; then
    cat >&2 <<EOF

================================================================================
CUTOVER ABORTED AFTER FREEZING TENANT TO READ_ONLY
================================================================================
Target DB load either did not start or rolled back cleanly; Source DB is intact.
Tenant ${TENANT_ID} remains in platform.tenant_databases.status = 'READ_ONLY'.

To safely roll back to the original shard (after confirming no partial cutover):
  psql "\$PLATFORM_DIRECT_DATABASE_URL" -v ON_ERROR_STOP=1 -c \\
    "UPDATE platform.tenant_databases SET status = '${PREVIOUS_DB_STATUS}', updated_at = now() WHERE tenant_id = '${TENANT_ID}'::uuid;"
Or via Platform Super-Admin API:
  PATCH /api/v1/platform/tenants/${TENANT_ID}/database  {"status":"${PREVIOUS_DB_STATUS}","reason":"Rollback aborted promotion"}
================================================================================
EOF
  fi
  exit "$exit_code"
}
trap cleanup EXIT

psql_exec() {
  local conn_url="$1"
  shift
  psql -X -q -v ON_ERROR_STOP=1 "$conn_url" "$@"
}

psql_tuples() {
  local conn_url="$1"
  shift
  psql -X -q -t -A -F $'\t' -v ON_ERROR_STOP=1 "$conn_url" "$@"
}

validate_pg_ident() {
  local ident="$1"
  local label="$2"
  if [[ ! "$ident" =~ ^[a-zA-Z_][a-zA-Z0-9_]*$ ]]; then
    echo "ERROR: Unsafe PostgreSQL identifier discovered for ${label}: '${ident}'." >&2
    exit 1
  fi
}

echo "=============================================================================="
echo "Duwun Star Retail ERP — Tenant Business DB Promotion (${MODE})"
echo "  Tenant ID:      ${TENANT_ID}"
echo "  Target DB Key:  ${TARGET_DB_KEY}"
echo "  Drain Seconds:  ${DRAIN_SECONDS}"
echo "=============================================================================="

# ==============================================================================
# Step 1: Pre-Flight Verification, Schema Parity & Topological Discovery
# ==============================================================================
echo "[1/5] Verifying database connectivity, tenant routing metadata, RLS, and schema parity..."

PLATFORM_META="$(psql_tuples "$PLATFORM_DIRECT_DATABASE_URL" -c "SELECT current_database(), current_user;")"
SOURCE_META="$(psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" -c "SELECT current_database(), current_user;")"
TARGET_META="$(psql_tuples "$TARGET_BUSINESS_DIRECT_URL" -c "SELECT current_database(), current_user;")"

IFS=$'\t' read -r PLATFORM_DB_ACTUAL PLATFORM_USER_ACTUAL <<< "$PLATFORM_META"
IFS=$'\t' read -r SOURCE_DB_ACTUAL SOURCE_USER_ACTUAL <<< "$SOURCE_META"
IFS=$'\t' read -r TARGET_DB_ACTUAL TARGET_USER_ACTUAL <<< "$TARGET_META"

if [[ -z "$TARGET_DB_NAME" ]]; then
  TARGET_DB_NAME="$TARGET_DB_ACTUAL"
fi
if [[ ! "$TARGET_DB_NAME" =~ ^[A-Za-z0-9_-]{1,128}$ ]]; then
  echo "ERROR: Resolved TARGET_DB_NAME '${TARGET_DB_NAME}' failed validation." >&2
  exit 1
fi

echo "  Platform DB: ${PLATFORM_DB_ACTUAL} (role: ${PLATFORM_USER_ACTUAL})"
echo "  Source DB:   ${SOURCE_DB_ACTUAL} (role: ${SOURCE_USER_ACTUAL})"
echo "  Target DB:   ${TARGET_DB_ACTUAL} (role: ${TARGET_USER_ACTUAL}, metadata name: ${TARGET_DB_NAME})"

TENANT_ROW="$(psql_tuples "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=tenant_id="$TENANT_ID" <<-'EOSQL'
SELECT
  t.slug,
  t.domain_code,
  t.status::text,
  td.db_key,
  td.database_name,
  td.status::text
FROM platform.tenants t
JOIN platform.tenant_databases td ON td.tenant_id = t.id
WHERE t.id = :'tenant_id'::uuid;
EOSQL
)"

if [[ -z "$TENANT_ROW" ]]; then
  echo "ERROR: Tenant ${TENANT_ID} not found in platform.tenants / platform.tenant_databases." >&2
  exit 1
fi

IFS=$'\t' read -r TENANT_SLUG TENANT_DOMAIN_CODE TENANT_STATUS CURRENT_DB_KEY CURRENT_DB_NAME PREVIOUS_DB_STATUS <<< "$TENANT_ROW"
echo "  Tenant:      slug=${TENANT_SLUG}, domainCode=${TENANT_DOMAIN_CODE}, tenantStatus=${TENANT_STATUS}"
echo "  Current DB:  dbKey=${CURRENT_DB_KEY}, databaseName=${CURRENT_DB_NAME}, dbStatus=${PREVIOUS_DB_STATUS}"

if [[ "$CURRENT_DB_KEY" == "$TARGET_DB_KEY" ]]; then
  echo "ERROR: Tenant ${TENANT_ID} is already routed to db_key '${TARGET_DB_KEY}'." >&2
  exit 1
fi

# Verify target Business DB security invariants (NOBYPASSRLS + FORCE RLS on all business tables)
psql_exec "$TARGET_BUSINESS_DIRECT_URL" <<-'EOSQL'
DO $$
DECLARE
  v_super boolean;
  v_bypass boolean;
  v_unprotected text;
BEGIN
  SELECT rolsuper, rolbypassrls
  INTO v_super, v_bypass
  FROM pg_roles
  WHERE rolname = 'retail_erp_app';

  IF NOT FOUND THEN
    RAISE EXCEPTION 'Target DB invariant failed: role retail_erp_app does not exist.';
  END IF;
  IF v_super IS DISTINCT FROM false OR v_bypass IS DISTINCT FROM false THEN
    RAISE EXCEPTION 'Target DB invariant failed: retail_erp_app has rolsuper=% rolbypassrls=%', v_super, v_bypass;
  END IF;

  SELECT string_agg(c.relname, ', ' ORDER BY c.relname)
  INTO v_unprotected
  FROM pg_class c
  JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'business'
    AND c.relkind = 'r'
    AND (NOT c.relrowsecurity OR NOT c.relforcerowsecurity);

  IF v_unprotected IS NOT NULL THEN
    RAISE EXCEPTION 'Target DB invariant failed: business tables missing FORCE ROW LEVEL SECURITY: %', v_unprotected;
  END IF;
END
$$;
EOSQL

# Verify zero business tables lack tenant_id on source
UNSCOPED_TABLES="$(psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL'
SELECT t.table_name
FROM information_schema.tables t
WHERE t.table_schema = 'business'
  AND t.table_type = 'BASE TABLE'
  AND NOT EXISTS (
    SELECT 1
    FROM information_schema.columns c
    WHERE c.table_schema = t.table_schema
      AND c.table_name = t.table_name
      AND c.column_name = 'tenant_id'
  )
ORDER BY t.table_name;
EOSQL
)"

if [[ -n "$UNSCOPED_TABLES" ]]; then
  echo "ERROR: Source business schema contains tables without tenant_id: ${UNSCOPED_TABLES}" >&2
  exit 1
fi

# Discover tenant-scoped business.* tables and verify exact schema/column parity between source and target
psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/source_tables.txt"
SELECT c.table_name
FROM information_schema.columns c
JOIN information_schema.tables t
  ON t.table_schema = c.table_schema
 AND t.table_name = c.table_name
WHERE c.table_schema = 'business'
  AND t.table_type = 'BASE TABLE'
  AND c.column_name = 'tenant_id'
ORDER BY c.table_name;
EOSQL

psql_tuples "$TARGET_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/target_tables.txt"
SELECT c.table_name
FROM information_schema.columns c
JOIN information_schema.tables t
  ON t.table_schema = c.table_schema
 AND t.table_name = c.table_name
WHERE c.table_schema = 'business'
  AND t.table_type = 'BASE TABLE'
  AND c.column_name = 'tenant_id'
ORDER BY c.table_name;
EOSQL

if ! diff -u "${WORK_DIR}/source_tables.txt" "${WORK_DIR}/target_tables.txt" > "${WORK_DIR}/table_diff.txt"; then
  echo "ERROR: Source and Target business.* table lists do not match. Deploy business Prisma migrations to target first:" >&2
  cat "${WORK_DIR}/table_diff.txt" >&2
  exit 1
fi

TABLE_COUNT="$(wc -l < "${WORK_DIR}/source_tables.txt" | tr -d ' ')"
if [[ "$TABLE_COUNT" -eq 0 ]]; then
  echo "ERROR: No tenant-scoped business.* tables found on Source DB." >&2
  exit 1
fi

# Verify column & data-type parity for binary COPY safety
psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/source_columns.tsv"
SELECT c.table_name, c.column_name, c.udt_name
FROM information_schema.columns c
JOIN information_schema.tables t
  ON t.table_schema = c.table_schema
 AND t.table_name = c.table_name
WHERE c.table_schema = 'business'
  AND t.table_type = 'BASE TABLE'
ORDER BY c.table_name, c.column_name;
EOSQL

psql_tuples "$TARGET_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/target_columns.tsv"
SELECT c.table_name, c.column_name, c.udt_name
FROM information_schema.columns c
JOIN information_schema.tables t
  ON t.table_schema = c.table_schema
 AND t.table_name = c.table_name
WHERE c.table_schema = 'business'
  AND t.table_type = 'BASE TABLE'
ORDER BY c.table_name, c.column_name;
EOSQL

if ! diff -u "${WORK_DIR}/source_columns.tsv" "${WORK_DIR}/target_columns.tsv" > "${WORK_DIR}/col_diff.txt"; then
  echo "ERROR: Source and Target business.* column definitions differ; binary COPY requires matching migrations:" >&2
  cat "${WORK_DIR}/col_diff.txt" >&2
  exit 1
fi

# Discover inter-table FK edges (child -> parent) within business schema
psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/fk_edges.tsv"
SELECT DISTINCT
  child_rel.relname AS child_table,
  parent_rel.relname AS parent_table
FROM pg_constraint con
JOIN pg_class child_rel ON child_rel.oid = con.conrelid
JOIN pg_namespace child_ns ON child_ns.oid = child_rel.relnamespace
JOIN pg_class parent_rel ON parent_rel.oid = con.confrelid
JOIN pg_namespace parent_ns ON parent_ns.oid = parent_rel.relnamespace
WHERE con.contype = 'f'
  AND child_ns.nspname = 'business'
  AND parent_ns.nspname = 'business'
  AND child_rel.oid <> parent_rel.oid
ORDER BY child_rel.relname, parent_rel.relname;
EOSQL

# Discover self-referential FK columns (excluding tenant_id) for depth-ordered export
psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/self_fks.tsv"
SELECT DISTINCT
  rel.relname AS table_name,
  fk_att.attname AS fk_col,
  ref_att.attname AS ref_col
FROM pg_constraint con
JOIN pg_class rel ON rel.oid = con.conrelid
JOIN pg_namespace ns ON ns.oid = rel.relnamespace
JOIN LATERAL unnest(con.conkey, con.confkey) WITH ORDINALITY AS cols(fk_attnum, ref_attnum, ord) ON true
JOIN pg_attribute fk_att ON fk_att.attrelid = con.conrelid AND fk_att.attnum = cols.fk_attnum
JOIN pg_attribute ref_att ON ref_att.attrelid = con.confrelid AND ref_att.attnum = cols.ref_attnum
WHERE con.contype = 'f'
  AND ns.nspname = 'business'
  AND con.conrelid = con.confrelid
  AND fk_att.attname <> 'tenant_id'
ORDER BY rel.relname, fk_att.attname;
EOSQL

# Discover tables with enabled BEFORE INSERT user triggers (e.g., invoice_items, invoice_discounts)
psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/insert_trigger_tables.txt"
SELECT DISTINCT c.relname
FROM pg_trigger tg
JOIN pg_class c ON c.oid = tg.tgrelid
JOIN pg_namespace n ON n.oid = c.relnamespace
WHERE n.nspname = 'business'
  AND NOT tg.tgisinternal
  AND tg.tgenabled <> 'D'
  AND (tg.tgtype & 2) <> 0   -- BEFORE trigger
  AND (tg.tgtype & 4) <> 0   -- INSERT event
ORDER BY c.relname;
EOSQL

# Compute deterministic FK-safe topological order via Kahn's algorithm (POSIX awk)
awk -F $'\t' '
NR == FNR {
  t = $1
  if (t != "") {
    tables[++n] = t
    exists[t] = 1
    indeg[t] = 0
  }
  next
}
{
  child = $1
  parent = $2
  if (exists[child] && exists[parent] && child != parent && !seen[parent SUBSEP child]) {
    seen[parent SUBSEP child] = 1
    indeg[child]++
    out_cnt[parent]++
    out[parent, out_cnt[parent]] = child
  }
}
END {
  emitted_total = 0
  for (step = 1; step <= n; step++) {
    picked = ""
    for (i = 1; i <= n; i++) {
      cand = tables[i]
      if (!emitted[cand] && indeg[cand] == 0) {
        picked = cand
        break
      }
    }
    if (picked == "") {
      printf "ERROR: Foreign-key cycle detected among business.* tables:" > "/dev/stderr"
      for (i = 1; i <= n; i++) {
        if (!emitted[tables[i]]) {
          printf " %s", tables[i] > "/dev/stderr"
        }
      }
      printf "\n" > "/dev/stderr"
      exit 1
    }
    emitted[picked] = 1
    emitted_total++
    print picked
    for (k = 1; k <= out_cnt[picked]; k++) {
      indeg[out[picked, k]]--
    }
  }
}
' "${WORK_DIR}/source_tables.txt" "${WORK_DIR}/fk_edges.tsv" > "${WORK_DIR}/topo_tables.txt"

# Validate every table name & fetch explicit non-generated column lists per table
while IFS= read -r tbl; do
  validate_pg_ident "$tbl" "table"
done < "${WORK_DIR}/topo_tables.txt"

psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" <<-'EOSQL' > "${WORK_DIR}/table_columns_ordered.tsv"
SELECT
  c.relname AS table_name,
  string_agg(quote_ident(a.attname), ', ' ORDER BY a.attnum) AS col_list
FROM pg_class c
JOIN pg_namespace n ON n.oid = c.relnamespace
JOIN pg_attribute a ON a.attrelid = c.oid
WHERE n.nspname = 'business'
  AND c.relkind = 'r'
  AND a.attnum > 0
  AND NOT a.attisdropped
  AND a.attgenerated = ''
GROUP BY c.relname
ORDER BY c.relname;
EOSQL

# Helper to count rows across all business.* tables under strict FORCE RLS context
count_tenant_rows() {
  local conn_url="$1"
  local out_file="$2"
  local sql_file="${WORK_DIR}/count_query.sql"

  {
    echo "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;"
    echo "\\o /dev/null"
    echo "SELECT set_config('app.current_tenant_id', '${TENANT_ID}', true);"
    echo "SELECT set_config('app.actor_type', 'SYSTEM', true);"
    echo "\\o"
    local first=1
    while IFS= read -r tbl; do
      if [[ "$first" -eq 0 ]]; then
        echo "UNION ALL"
      fi
      echo "SELECT '${tbl}' AS table_name, count(*)::bigint AS row_count FROM \"business\".\"${tbl}\" WHERE \"tenant_id\" = '${TENANT_ID}'::uuid"
      first=0
    done < "${WORK_DIR}/topo_tables.txt"
    echo "ORDER BY 1;"
    echo "COMMIT;"
  } > "$sql_file"

  psql_tuples "$conn_url" -f "$sql_file" | awk -F $'\t' 'NF == 2 && $2 ~ /^[0-9]+$/ { print $1 "\t" $2 }' > "$out_file"

  local actual_lines
  actual_lines="$(wc -l < "$out_file" | tr -d ' ')"
  if [[ "$actual_lines" -ne "$TABLE_COUNT" ]]; then
    echo "ERROR: Row-count verification returned ${actual_lines} tables, expected ${TABLE_COUNT}." >&2
    exit 1
  fi
}

count_tenant_rows "$SOURCE_BUSINESS_DIRECT_URL" "${WORK_DIR}/preflight_source_counts.tsv"
count_tenant_rows "$TARGET_BUSINESS_DIRECT_URL" "${WORK_DIR}/preflight_target_counts.tsv"

SOURCE_TOTAL_ROWS="$(awk -F $'\t' '{ s += $2 } END { print s + 0 }' "${WORK_DIR}/preflight_source_counts.tsv")"
TARGET_TOTAL_ROWS="$(awk -F $'\t' '{ s += $2 } END { print s + 0 }' "${WORK_DIR}/preflight_target_counts.tsv")"
NON_EMPTY_TABLES="$(awk -F $'\t' '$2 > 0 { c++ } END { print c + 0 }' "${WORK_DIR}/preflight_source_counts.tsv")"

echo "  Discovered ${TABLE_COUNT} business.* tables in FK-safe topological order."
echo "  Source rows for tenant ${TENANT_ID}: ${SOURCE_TOTAL_ROWS} (across ${NON_EMPTY_TABLES} non-empty tables)"
echo "  Target rows for tenant ${TENANT_ID}: ${TARGET_TOTAL_ROWS}"

if [[ "$SOURCE_TOTAL_ROWS" -eq 0 ]]; then
  echo "ERROR: Tenant ${TENANT_ID} has 0 rows on Source DB (${SOURCE_DB_ACTUAL}). Aborting to prevent migrating from wrong shard." >&2
  exit 1
fi

if [[ "$TARGET_TOTAL_ROWS" -ne 0 ]]; then
  echo "ERROR: Target DB (${TARGET_DB_ACTUAL}) already contains ${TARGET_TOTAL_ROWS} rows for tenant ${TENANT_ID}. Refusing to overwrite." >&2
  awk -F $'\t' '$2 > 0 { printf "  existing on target: business.%s = %s rows\n", $1, $2 }' "${WORK_DIR}/preflight_target_counts.tsv" >&2
  exit 1
fi

echo "  Self-referential FK tables (depth-ordered export):"
if [[ -s "${WORK_DIR}/self_fks.tsv" ]]; then
  awk -F $'\t' '{ printf "    - business.%s (%s -> %s)\n", $1, $2, $3 }' "${WORK_DIR}/self_fks.tsv"
else
  echo "    - (none)"
fi

echo "  Tables with BEFORE INSERT user triggers (transaction-scoped TRIGGER USER toggle):"
if [[ -s "${WORK_DIR}/insert_trigger_tables.txt" ]]; then
  awk '{ printf "    - business.%s\n", $1 }' "${WORK_DIR}/insert_trigger_tables.txt"
else
  echo "    - (none)"
fi

if [[ "$MODE" == "dry-run" ]]; then
  echo ""
  echo "  Planned FK-safe copy breakdown (non-empty tables in copy order):"
  awk -F $'\t' '
    NR == FNR { cnt[$1] = $2; next }
    cnt[$1] > 0 { printf "    %3d. business.%-32s %s rows\n", ++idx, $1, cnt[$1] }
  ' "${WORK_DIR}/preflight_source_counts.tsv" "${WORK_DIR}/topo_tables.txt"
  echo ""
  echo "DRY-RUN COMPLETE: All pre-flight checks passed. Zero mutations were performed."
  echo "To execute live cutover, re-run with --execute:"
  echo "  bash infrastructure/database/scripts/promote-tenant-db.sh \\"
  echo "    --tenant-id ${TENANT_ID} \\"
  echo "    --target-db-key ${TARGET_DB_KEY} \\"
  echo "    --target-db-name ${TARGET_DB_NAME} \\"
  echo "    --drain-seconds ${DRAIN_SECONDS} \\"
  echo "    --execute"
  exit 0
fi

# ==============================================================================
# Step 2: Freeze Tenant Routing to READ_ONLY & Drain Route Cache TTL
# ==============================================================================
echo "[2/5] Setting platform.tenant_databases.status = 'READ_ONLY' for tenant ${TENANT_ID}..."

psql_exec "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=tenant_id="$TENANT_ID" <<-'EOSQL'
UPDATE platform.tenant_databases
SET status = 'READ_ONLY'::platform."TenantDatabaseStatus",
    updated_at = now()
WHERE tenant_id = :'tenant_id'::uuid;
EOSQL
TENANT_FROZEN=1

if [[ "$DRAIN_SECONDS" -gt 0 ]]; then
  echo "  Waiting ${DRAIN_SECONDS}s for in-flight writes and API pods' 30s TenantConnectionManager route caches to drain..."
  sleep "$DRAIN_SECONDS"
fi

# ==============================================================================
# Step 3: Consistent MVCC Snapshot Export & Atomic FK-Safe Binary COPY Import
# ==============================================================================
echo "[3/5] Exporting consistent snapshot from Source DB and importing atomically into Target DB..."

EXPORT_SQL="${WORK_DIR}/export_source.sql"
IMPORT_SQL="${WORK_DIR}/import_target.sql"
SNAPSHOT_COUNTS_RAW="${WORK_DIR}/source_snapshot_counts_raw.tsv"
SNAPSHOT_COUNTS="${WORK_DIR}/source_snapshot_counts.tsv"

# Build single REPEATABLE READ READ ONLY export script (snapshot counts + binary COPY files)
{
  echo "BEGIN TRANSACTION ISOLATION LEVEL REPEATABLE READ READ ONLY;"
  echo "SELECT set_config('app.current_tenant_id', '${TENANT_ID}', true);"
  echo "SELECT set_config('app.actor_type', 'SYSTEM', true);"
  echo "\\o ${SNAPSHOT_COUNTS_RAW}"

  while IFS= read -r tbl; do
    col_list="$(awk -F $'\t' -v t="$tbl" '$1 == t { print $2; exit }' "${WORK_DIR}/table_columns_ordered.tsv")"
    if [[ -z "$col_list" ]]; then
      echo "ERROR: Could not resolve column list for business.${tbl}." >&2
      exit 1
    fi

    # Snapshot row count in the exact same REPEATABLE READ transaction
    echo "SELECT '${tbl}' || E'\\t' || count(*)::bigint FROM \"business\".\"${tbl}\" WHERE \"tenant_id\" = '${TENANT_ID}'::uuid;"

    self_fk_line="$(awk -F $'\t' -v t="$tbl" '$1 == t { print $2 "\t" $3; exit }' "${WORK_DIR}/self_fks.tsv")"
    if [[ -n "$self_fk_line" ]]; then
      IFS=$'\t' read -r fk_col ref_col <<< "$self_fk_line"
      validate_pg_ident "$fk_col" "self_fk_col"
      validate_pg_ident "$ref_col" "self_ref_col"
      # Depth-ordered recursive CTE guarantees parent rows appear before child rows on COPY FROM
      echo "\\copy (WITH RECURSIVE ordered_rows AS (SELECT t.*, 0 AS __promo_depth FROM \"business\".\"${tbl}\" t WHERE t.\"tenant_id\" = '${TENANT_ID}'::uuid AND (t.\"${fk_col}\" IS NULL OR t.\"${fk_col}\" = t.\"${ref_col}\") UNION ALL SELECT c.*, p.__promo_depth + 1 FROM \"business\".\"${tbl}\" c JOIN ordered_rows p ON c.\"tenant_id\" = p.\"tenant_id\" AND c.\"${fk_col}\" = p.\"${ref_col}\" WHERE c.\"tenant_id\" = '${TENANT_ID}'::uuid AND c.\"${fk_col}\" IS DISTINCT FROM c.\"${ref_col}\" AND p.__promo_depth < 1000) SELECT ${col_list} FROM ordered_rows ORDER BY __promo_depth ASC, \"${ref_col}\" ASC) TO '${WORK_DIR}/data/${tbl}.bin' WITH (FORMAT binary)"
    else
      echo "\\copy (SELECT ${col_list} FROM \"business\".\"${tbl}\" WHERE \"tenant_id\" = '${TENANT_ID}'::uuid) TO '${WORK_DIR}/data/${tbl}.bin' WITH (FORMAT binary)"
    fi
  done < "${WORK_DIR}/topo_tables.txt"

  echo "\\o"
  echo "COMMIT;"
} > "$EXPORT_SQL"

psql_tuples "$SOURCE_BUSINESS_DIRECT_URL" -f "$EXPORT_SQL" >/dev/null
awk -F $'\t' 'NF == 2 && $2 ~ /^[0-9]+$/ { print $1 "\t" $2 }' "$SNAPSHOT_COUNTS_RAW" | sort > "$SNAPSHOT_COUNTS"
SNAPSHOT_LINE_COUNT="$(wc -l < "$SNAPSHOT_COUNTS" | tr -d ' ')"
if [[ "$SNAPSHOT_LINE_COUNT" -ne "$TABLE_COUNT" ]]; then
  echo "ERROR: Snapshot export captured counts for ${SNAPSHOT_LINE_COUNT} tables, expected ${TABLE_COUNT}." >&2
  exit 1
fi

# Build single atomic target import transaction
{
  echo "BEGIN;"
  echo "SELECT set_config('app.current_tenant_id', '${TENANT_ID}', true);"
  echo "SELECT set_config('app.actor_type', 'SYSTEM', true);"

  if [[ -s "${WORK_DIR}/insert_trigger_tables.txt" ]]; then
    while IFS= read -r trg_tbl; do
      validate_pg_ident "$trg_tbl" "trigger_table"
      echo "ALTER TABLE \"business\".\"${trg_tbl}\" DISABLE TRIGGER USER;"
    done < "${WORK_DIR}/insert_trigger_tables.txt"
  fi

  while IFS= read -r tbl; do
    row_cnt="$(awk -F $'\t' -v t="$tbl" '$1 == t { print $2; exit }' "$SNAPSHOT_COUNTS")"
    if [[ "${row_cnt:-0}" -gt 0 ]]; then
      col_list="$(awk -F $'\t' -v t="$tbl" '$1 == t { print $2; exit }' "${WORK_DIR}/table_columns_ordered.tsv")"
      echo "\\copy \"business\".\"${tbl}\" (${col_list}) FROM '${WORK_DIR}/data/${tbl}.bin' WITH (FORMAT binary)"
    fi
  done < "${WORK_DIR}/topo_tables.txt"

  if [[ -s "${WORK_DIR}/insert_trigger_tables.txt" ]]; then
    while IFS= read -r trg_tbl; do
      echo "ALTER TABLE \"business\".\"${trg_tbl}\" ENABLE TRIGGER USER;"
    done < "${WORK_DIR}/insert_trigger_tables.txt"
  fi

  echo "COMMIT;"
} > "$IMPORT_SQL"

psql_exec "$TARGET_BUSINESS_DIRECT_URL" -f "$IMPORT_SQL"

# ==============================================================================
# Step 4: Verify Exact Row-Count Parity Across EVERY business.* Table
# ==============================================================================
echo "[4/5] Verifying exact row-count parity across all ${TABLE_COUNT} business.* tables..."

count_tenant_rows "$TARGET_BUSINESS_DIRECT_URL" "${WORK_DIR}/post_target_counts.tsv"
count_tenant_rows "$SOURCE_BUSINESS_DIRECT_URL" "${WORK_DIR}/post_source_counts.tsv"

sort "${WORK_DIR}/post_target_counts.tsv" > "${WORK_DIR}/post_target_sorted.tsv"
sort "${WORK_DIR}/post_source_counts.tsv" > "${WORK_DIR}/post_source_sorted.tsv"

if ! diff -u "$SNAPSHOT_COUNTS" "${WORK_DIR}/post_target_sorted.tsv" > "${WORK_DIR}/parity_snapshot_diff.txt"; then
  echo "ERROR: Row-count parity mismatch between Source snapshot and Target DB! Aborting BEFORE routing flip:" >&2
  cat "${WORK_DIR}/parity_snapshot_diff.txt" >&2
  exit 1
fi

if ! diff -u "${WORK_DIR}/post_source_sorted.tsv" "${WORK_DIR}/post_target_sorted.tsv" > "${WORK_DIR}/parity_live_diff.txt"; then
  echo "ERROR: Source DB changed during cutover (parity mismatch between live Source and Target)! Aborting BEFORE routing flip:" >&2
  cat "${WORK_DIR}/parity_live_diff.txt" >&2
  exit 1
fi

COPIED_TOTAL_ROWS="$(awk -F $'\t' '{ s += $2 } END { print s + 0 }' "${WORK_DIR}/post_target_sorted.tsv")"
echo "  PASS: Exact row-count parity verified across all ${TABLE_COUNT} business.* tables (${COPIED_TOTAL_ROWS} rows)."

# ==============================================================================
# Step 5: Flip Platform Routing to Target DB & Write Append-Only Audit Log
# ==============================================================================
echo "[5/5] Flipping platform.tenant_databases to db_key='${TARGET_DB_KEY}', database_name='${TARGET_DB_NAME}', status='ACTIVE'..."

AUDIT_REQUEST_ID="cli-promote-$(date -u +%Y%m%dT%H%M%SZ)"

psql_exec "$PLATFORM_DIRECT_DATABASE_URL" \
  --set=tenant_id="$TENANT_ID" \
  --set=prev_db_key="$CURRENT_DB_KEY" \
  --set=prev_db_name="$CURRENT_DB_NAME" \
  --set=prev_status="$PREVIOUS_DB_STATUS" \
  --set=target_db_key="$TARGET_DB_KEY" \
  --set=target_db_name="$TARGET_DB_NAME" \
  --set=table_count="$TABLE_COUNT" \
  --set=total_rows="$COPIED_TOTAL_ROWS" \
  --set=req_id="$AUDIT_REQUEST_ID" <<-'EOSQL'
BEGIN;

UPDATE platform.tenant_databases
SET db_key = :'target_db_key',
    database_name = :'target_db_name',
    status = 'ACTIVE'::platform."TenantDatabaseStatus",
    updated_at = now()
WHERE tenant_id = :'tenant_id'::uuid;

INSERT INTO platform.platform_audit_logs (
  id,
  actor_user_id,
  target_tenant_id,
  action,
  metadata,
  request_id
)
VALUES (
  gen_random_uuid(),
  NULL,
  :'tenant_id'::uuid,
  'TENANT_DATABASE_PROMOTED',
  jsonb_build_object(
    'previousDbKey', :'prev_db_key',
    'nextDbKey', :'target_db_key',
    'previousDatabaseName', :'prev_db_name',
    'nextDatabaseName', :'target_db_name',
    'previousStatus', :'prev_status',
    'nextStatus', 'ACTIVE',
    'tablesCopied', (:'table_count')::int,
    'totalRowsCopied', (:'total_rows')::bigint
  ),
  :'req_id'
);

COMMIT;
EOSQL
TENANT_FROZEN=0

TARGET_ENV_VAR="BUSINESS_DB_URL_$(printf '%s' "$TARGET_DB_KEY" | tr '[:lower:]' '[:upper:]')"

cat <<EOF

================================================================================
PROMOTION COMPLETE — TENANT ROUTED TO DEDICATED BUSINESS DB
================================================================================
  Tenant:          ${TENANT_SLUG} (${TENANT_ID})
  Previous Shard:  db_key=${CURRENT_DB_KEY} (${CURRENT_DB_NAME})
  Active Target:   db_key=${TARGET_DB_KEY} (${TARGET_DB_NAME})
  Rows Migrated:   ${COPIED_TOTAL_ROWS} rows across ${TABLE_COUNT} business.* tables
  Audit RequestId: ${AUDIT_REQUEST_ID}

1. IMMEDIATE POST-CUTOVER VERIFICATION COMMANDS:
   - Confirm ${TARGET_ENV_VAR} is configured on every running API pod.
   - Wait <=30s (or trigger immediate cache invalidation via Platform Admin API):
       curl -X PATCH "\${API_BASE_URL}/api/v1/platform/tenants/${TENANT_ID}/database" \\
         -H "Authorization: Bearer \${PLATFORM_SUPERADMIN_TOKEN}" \\
         -H "Content-Type: application/json" \\
         -d '{"status":"ACTIVE","reason":"Post-promotion cache invalidation"}'
   - Verify platform readiness & tenant routing:
       curl -fsS "\${API_BASE_URL}/api/v1/health/ready"
       psql "\$PLATFORM_DIRECT_DATABASE_URL" -c \\
         "SELECT tenant_id, db_key, database_name, status, updated_at FROM platform.tenant_databases WHERE tenant_id = '${TENANT_ID}'::uuid;"
   - Smoke-test staff login & invoice/inventory reads for domainCode '${TENANT_DOMAIN_CODE}'.

2. POST-SOAK SOURCE SHARD CLEANUP (MANUAL — NEVER AUTO-DELETED):
   Keep Source DB rows intact for at least 24-72 hours as a cold rollback safety net.
   ONLY after verifying production writes land exclusively on '${TARGET_DB_NAME}' and
   taking a fresh pg_dump backup of '${SOURCE_DB_ACTUAL}', purge residual rows for
   '${TENANT_ID}' on '${SOURCE_DB_ACTUAL}' in reverse topological FK order inside a
   controlled retail_erp_migrator maintenance transaction (temporarily disabling
   immutability USER triggers only on '${SOURCE_DB_ACTUAL}' for that single tenant):

     -- Example verification before any manual source cleanup (must show zero new writes):
     psql "\$SOURCE_BUSINESS_DIRECT_URL" -c \\
       "BEGIN READ ONLY;
        SELECT set_config('app.current_tenant_id', '${TENANT_ID}', true);
        SELECT set_config('app.actor_type', 'SYSTEM', true);
        SELECT max(created_at) AS last_audit_on_source FROM business.audit_logs WHERE tenant_id = '${TENANT_ID}'::uuid;
        COMMIT;"
================================================================================
EOF
