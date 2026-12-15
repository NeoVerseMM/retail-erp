# ADR-0022: Hybrid Pooled-Shard & Dedicated Business Database Tiering with Repeatable Tenant Promotion

**Status:** Accepted  
**Date:** 2026-12-14  
**Extends:** [ADR-0003](./ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md), [ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md)

## Context

[ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md) established physical separation between the control-plane **Platform Database** (`platform.*`) and tenant **Business Databases** (`business.*`), routed dynamically through backend-controlled `platform.tenant_databases.db_key` aliases (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`) while retaining `tenant_id`, composite foreign keys `(tenant_id, ref_id)`, and `FORCE ROW LEVEL SECURITY` on every `business` table.

As SaaS adoption scales from a flagship shop (`duwunstar`) to hundreds of SMB and enterprise retail shops, a purely one-DB-per-tenant model introduces significant operational and cost overhead for small/trial shops:

1. **Connection Pool & Compute Proliferation**: Each API pod bounds active Business DB pools (`MAX_ACTIVE_TENANT_POOLS = 32` by default in `TenantConnectionManager`). Provisioning a dedicated database for every trial or single-branch shop fragments PostgreSQL connections, increases cold-pool churn, and multiplies Neon/RDS compute and Prisma migration targets linearly with tenant count.
2. **Noisy-Neighbor & SLA Tiering Needs**: Conversely, placing high-volume multi-branch enterprise shops on the same database forever creates shared I/O, autovacuum, lock-contention, and backup/PITR blast radius risk — and on shared API pods without Redis L2, a single noisy tenant writing many reference-data namespaces can evict sibling tenants from the bounded in-process L1 cache (`MAX_L1_ENTRIES = 500`).
3. **Controlled Cutover Mechanics**: Promoting a growing shop from a shared shard to a dedicated database requires:
   - Server-verified Platform Super-Admin routing control (`PATCH /api/v1/platform/tenants/:id/database`) with immediate route-cache invalidation and append-only auditing.
   - A repeatable, fail-closed CLI workflow (`infrastructure/database/scripts/promote-tenant-db.sh`) that respects Neon `NOSUPERUSER` constraints, `FORCE ROW LEVEL SECURITY`, self-referential foreign keys, and financial immutability triggers without losing or duplicating a single row.

## Decision

### 1. Hybrid Pooled-Shard + Dedicated Business Database Tiering

Adopt a **two-tier Business Database placement model** backed transparently by the existing `platform.tenant_databases.db_key` alias architecture (zero tenant-facing URL changes, zero client-supplied DB identifiers, zero credentials stored in PostgreSQL):

| Tier                               | Alias Convention           | Env Configuration                                          | Target Workload                                                                                                                                                      | Isolation Model                                                                                                                                    |
| :--------------------------------- | :------------------------- | :--------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tier 1: Pooled Business Shards** | `pool_01`, `pool_02`, ...  | `BUSINESS_DB_URL_POOL_01`, `BUSINESS_DB_URL_POOL_02`       | Trial, Starter, and SMB tenants (target ~50–100 active tenants per shard; scale horizontally by adding `pool_02`, `pool_03` and advancing `DEFAULT_BUSINESS_DB_KEY`) | Logical isolation via mandatory `tenant_id`, composite FKs `(tenant_id, ref_id)`, `FORCE ROW LEVEL SECURITY`, and `retail_erp_app` (`NOBYPASSRLS`) |
| **Tier 2: Dedicated Business DB**  | `duwunstar`, `shop_<slug>` | `BUSINESS_DB_URL_DUWUNSTAR`, `BUSINESS_DB_URL_SHOP_<SLUG>` | Flagship shops, high-volume multi-branch tenants, custom PITR/backup/compliance SLAs, or promoted noisy neighbors                                                    | Physical DB isolation **plus** identical `tenant_id`, composite FKs, and `FORCE ROW LEVEL SECURITY` defense-in-depth                               |

```mermaid
flowchart LR
  Client["Staff Web / Customer Mobile (JWT verified)"] --> Api["NestJS API Pod"]
  Api --> TCM["TenantConnectionManager (30s LRU route cache, MAX_ACTIVE_TENANT_POOLS=32)"]
  TCM -- "Lookup db_key & status" --> PlatformDB[("Platform DB: platform.tenant_databases")]
  TCM -- "BUSINESS_DB_URL_POOL_01" --> Pool01[("Pooled Shard: pool_01 (FORCE RLS)")]
  TCM -- "BUSINESS_DB_URL_POOL_02" --> Pool02[("Pooled Shard: pool_02 (FORCE RLS)")]
  TCM -- "BUSINESS_DB_URL_DUWUNSTAR" --> DuwunDB[("Dedicated DB: duwunstar (FORCE RLS)")]
  TCM -- "BUSINESS_DB_URL_SHOP_ACME" --> AcmeDB[("Dedicated DB: shop_acme (FORCE RLS)")]
```

### 2. Defense-in-Depth Isolation & Per-Tenant L1 Cache Fairness

1. **Unchanged Database Security Invariants**:
   - Every table in `business` (both pooled shards and dedicated DBs) MUST retain `tenant_id UUID NOT NULL`, leading `(tenant_id, ...)` indexes, intra-business composite FKs `(tenant_id, ref_id)`, `ENABLE ROW LEVEL SECURITY`, and `FORCE ROW LEVEL SECURITY`.
   - Runtime connections MUST use `retail_erp_app` (`NOSUPERUSER`, `NOBYPASSRLS`) with transaction-local `set_config('app.current_tenant_id', ..., true)` and `set_config('app.actor_type', ..., true)` executed first inside `BusinessUnitOfWork`.
   - `db_key` values are strictly validated against `/^[a-z][a-z0-9_]{1,63}$/` at DTO, service, repository, connection manager, and PostgreSQL `CHECK` constraint layers; connection URLs resolve exclusively from server-side environment secrets (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`).
2. **Per-Tenant L1 Cache Fairness (`TenantCacheService`)**:
   - Retain the global in-process L1 bound `MAX_L1_ENTRIES = 500`, and enforce a per-tenant L1 LRU cap (`MAX_L1_ENTRIES_PER_TENANT = 50`, configurable via `MAX_L1_ENTRIES_PER_TENANT` environment variable, clamped to `[1, 500]`).
   - When a single tenant floods reference namespaces without Redis L2 configured, per-tenant eviction runs before global eviction so only that tenant's oldest L1 keys are evicted while sibling tenants' warm L1 entries remain intact.

### 3. Platform Control-Plane Routing API (`PATCH /api/v1/platform/tenants/:id/database`)

Expose a strictly guarded Platform Super-Admin endpoint in `PlatformController`:

- **Authentication & Authorization**: Enforces `@RequireAudience("PLATFORM")` (`retail-erp:platform` JWT audience backed by MFA-gated `SUPER_ADMIN` login and live `AuthSessionVerifierAdapter` validation).
- **Pre-Commit Validation**:
  - Rejects empty payloads (`422 EMPTY_DATABASE_UPDATE`) and malformed `databaseName` values (`422 INVALID_DATABASE_NAME`).
  - Validates `dbKey` strictly against `/^[a-z][a-z0-9_]{1,63}$/` (DTO `400` + service `422 INVALID_TENANT_DB_KEY`).
  - Confirms `TenantConnectionManager.resolveBusinessDbUrl(dbKey)` succeeds **before** opening/committing any database update (fails closed with `503 TENANT_DATABASE_UNAVAILABLE` if `BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>` is missing, without leaking the alias in client responses).
  - Supports controlled status transitions across `ACTIVE | PROVISIONING | READ_ONLY | SUSPENDED`.
- **Audit & Immediate Cache Invalidation**:
  - Persists an append-only `platform.platform_audit_logs` record (`action = 'TENANT_DATABASE_UPDATED'`) containing `previousDbKey`, `nextDbKey`, `previousDatabaseName`, `nextDatabaseName`, `previousStatus`, `nextStatus`, and `reason` (never connection strings or credentials).
  - Immediately invokes `TenantConnectionManager.invalidateTenant(tenantId)` so local cached routes flip cleanly. Because peer pods maintain a bounded `TENANT_ROUTE_CACHE_TTL_MS = 30_000` ms LRU route cache, live cutovers wait at least `35s` after entering `READ_ONLY` before snapshotting.

### 4. Repeatable Tenant Promotion Runbook (`infrastructure/database/scripts/promote-tenant-db.sh`)

#### Promotion Trigger Criteria

Promote a tenant from a pooled shard (`pool_01`) to a dedicated Business DB (`shop_<slug>`) when any of the following applies:

- Enterprise tier upgrade or contractual dedicated-DB / independent PITR / compliance SLA.
- Sustained shard resource share exceeds operational thresholds (e.g., > 25% of shard IOPS, storage, or slow-query budget, or repeated noisy-neighbor telemetry alerts).
- Large multi-branch onboarding (> 10 branches or high concurrent POS terminal load).

#### Controlled Cutover Procedure

1. **Provision & Migrate Target DB**:
   - Create the target PostgreSQL database (e.g., `duwunstar_shop_acme`), bootstrap `retail_erp_migrator` and `retail_erp_app` (`NOBYPASSRLS`) via `infrastructure/database/scripts/bootstrap-neon-roles.sh`, and deploy identical Business Prisma migrations (`pnpm --filter @retail-erp/api prisma:migrate:business`).
   - Add `BUSINESS_DB_URL_<TARGET_UPPER_KEY>` (using `retail_erp_app`) to API runtime secrets and roll API pods so every pod can resolve the new alias prior to cutover.
   - Take a fresh `pg_dump -Fc` backup of the source shard.
2. **Dry-Run Pre-Flight Validation (Default Mode)**:
   ```bash
   export PLATFORM_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@.../duwunstar_platform"
   export SOURCE_BUSINESS_DIRECT_URL="postgresql://retail_erp_migrator:...@.../duwunstar_pool_01"
   export TARGET_BUSINESS_DIRECT_URL="postgresql://retail_erp_migrator:...@.../duwunstar_shop_acme"

   bash infrastructure/database/scripts/promote-tenant-db.sh \
     --tenant-id <TENANT_UUID> \
     --target-db-key shop_acme
   ```
   `--dry-run` validates UUID/key syntax, rejects `-pooler.` URLs, verifies target `retail_erp_app` `NOBYPASSRLS` + `FORCE ROW LEVEL SECURITY`, verifies exact table and column-type parity across Source and Target, confirms Source has `> 0` rows and Target has `0` rows for `<TENANT_UUID>`, computes the deterministic FK-safe topological order, and mutates nothing.
3. **Execute Controlled Cutover (`--execute`)**:
   ```bash
   bash infrastructure/database/scripts/promote-tenant-db.sh \
     --tenant-id <TENANT_UUID> \
     --target-db-key shop_acme \
     --drain-seconds 35 \
     --execute
   ```
   The script executes five fail-closed steps:
   1. **Pre-Flight Re-Verification**: Confirms tenant metadata, RLS invariants, schema parity, non-empty source, empty target.
   2. **Freeze Writes**: Sets `platform.tenant_databases.status = 'READ_ONLY'` (causing `TenantConnectionManager` to fail closed on business transactions) and drains `--drain-seconds` (default `35s`, exceeding the 30s route-cache TTL across all API pods).
   3. **MVCC Snapshot Export & Atomic FK-Safe Binary `COPY` Import**:
      - Exports all tenant-owned `business.*` tables from Source inside a single `REPEATABLE READ READ ONLY` transaction with `set_config('app.current_tenant_id', <uuid>, true)` and `set_config('app.actor_type', 'SYSTEM', true)` (enforcing `FORCE RLS` even during export).
      - Exports self-referential FK tables (`business.categories.parent_id`, `business.cashier_sessions.handover_from_session_id`) parent-before-child via recursive depth-ordered CTEs.
      - Imports all non-empty tables into Target inside a **single atomic `BEGIN ... COMMIT` transaction** in Kahn topological FK order with `FORCE RLS` bound to `<TENANT_UUID>`, toggling `ALTER TABLE ... DISABLE/ENABLE TRIGGER USER` strictly on tables carrying `BEFORE INSERT` immutability triggers (`business.invoice_items`, `business.invoice_discounts`).
   4. **Strict Row-Count Parity Check**: Verifies exact row-count parity across **every** `business.*` table (both against the Source `REPEATABLE READ` snapshot and live Source) before touching Platform routing. Any discrepancy aborts while leaving the tenant in `READ_ONLY` for inspection.
   5. **Routing Flip & Audit**: Updates `platform.tenant_databases` to `db_key = TARGET_DB_KEY`, `database_name = TARGET_DB_NAME`, `status = 'ACTIVE'` and appends a `TENANT_DATABASE_PROMOTED` row to `platform.platform_audit_logs`.
4. **Why FK-Safe Topological `COPY` + Scoped `TRIGGER USER` Toggle Instead of `session_replication_role = replica`**:
   - **Neon Compatibility**: `retail_erp_migrator` is created `NOSUPERUSER` (`bootstrap-neon-roles.sh`); PostgreSQL requires superuser privileges to set `session_replication_role = 'replica'`, so replica mode fails on managed Neon databases.
   - **Referential Integrity Proof**: `session_replication_role = 'replica'` disables PostgreSQL's internal FK constraint triggers, risking silent import of orphaned rows if a dependency edge were missed. Keeping internal constraint triggers enabled and using table-owner `DISABLE/ENABLE TRIGGER USER` strictly inside the atomic load transaction guarantees 100% FK and RLS enforcement during import.
5. **Rollback & Post-Soak Source Cleanup**:
   - **Rollback Before Step 5**: If any failure occurs during Steps 2–4, the Target load transaction rolls back cleanly and Source remains untouched; restore `platform.tenant_databases.status` to `ACTIVE` via `PATCH /api/v1/platform/tenants/:id/database`.
   - **Post-Soak Cleanup (Manual Only)**: `promote-tenant-db.sh` **never auto-deletes source rows**. Retain source-shard rows as a cold rollback safety net for 24–72 hours; only after confirming zero new writes on the source shard and capturing a backup, execute controlled reverse-topological cleanup on the source shard under `retail_erp_migrator`.

## Consequences

- **Positive**:
  - Economical horizontal scaling for hundreds of SMB tenants via pooled shards (`pool_01`, `pool_02`) without connection-pool or migration explosion.
  - Seamless, zero-app-code-change upgrade path to dedicated PostgreSQL databases for flagship/enterprise shops.
  - Preserves 100% of `ADR-0003` and `ADR-0012` security guarantees (`FORCE RLS`, `NOBYPASSRLS`, composite FKs, zero DB credentials in tables) plus adds per-tenant L1 cache fairness.
  - Safe, audited control-plane API (`PATCH /api/v1/platform/tenants/:id/database`) and Neon-compatible repeatable cutover CLI (`promote-tenant-db.sh`) with dry-run default and exact table-by-table row-count parity verification.
- **Negative / Trade-offs**:
  - Tenant promotion incurs a brief planned maintenance window (`~35s` route-cache drain + binary `COPY` duration, typically under 1–2 minutes for SMB/mid-market shops). Zero-downtime CDC logical replication may be evaluated in a future ADR if multi-gigabyte tenants require sub-second cutovers.
  - Release pipelines must deploy `prisma:migrate:business` across every active pooled shard and dedicated Business DB in lockstep.
  - Multi-pod API deployments converge route-cache invalidations within `<= 30s` (`TENANT_ROUTE_CACHE_TTL_MS`) unless paired with a future Redis pub/sub invalidation broadcast.
