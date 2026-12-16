# Duwun Star Retail ERP — Multi-Database Migration Runbook

- **Date:** 2026-12-16
- **Phase Scope:** Phase 3.3 — Multi-Database Migration Reliability
- **Related Documents:**
  - [DATABASE_MIGRATION_STRATEGY.md](./DATABASE_MIGRATION_STRATEGY.md)
  - [DISASTER_RECOVERY_RUNBOOK.md](./DISASTER_RECOVERY_RUNBOOK.md)
  - [PHASE_3_3_MIGRATION_ACCEPTANCE_REPORT.md](./PHASE_3_3_MIGRATION_ACCEPTANCE_REPORT.md)

---

## 1. Architecture Overview

Duwun Star Retail ERP operates a **separated Platform Database + per-shop / pooled Business Databases** architecture (`ADR-0012`). As additional Business DB shards are registered in `platform.tenant_databases`, every eligible Business DB must receive committed Prisma 7 migrations reliably, sequentially, and without risking cross-environment contamination or partial failure masking.

The Phase 3.3 multi-database migration orchestrator lives in `apps/api/src/modules/database-migration/` (exposed via `apps/api/scripts/db-migrate-multi.ts`) and reuses Prisma 7's canonical `prisma/platform.config.ts` and `prisma/business.config.ts` directly — **no duplicate migration engine** is introduced.

```text
Platform DB (PLATFORM_DIRECT_DATABASE_URL, retail_erp_migrator)
  │
  ├── 1. Environment + Direct URL + Role Preflight Guard (fail closed)
  ├── 2. Platform DB Migration (advisory lock -> prisma migrate deploy -> verify)
  ├── 3. Registry Discovery (READ ONLY: platform.tenant_databases JOIN platform.tenants)
  │        ├── Reject invalid db_key / database_name
  │        ├── Reject 1 db_key -> N database_names (conflicting mapping)
  │        ├── Reject N db_keys -> 1 database_name (duplicate registration)
  │        └── Exclude SUSPENDED / PROVISIONING / archived registrations
  └── 4. Sequential Business DB Rollout (sorted by db_key ASC)
           ├── Resolve BUSINESS_DIRECT_DB_URL_<UPPER_SNAKE_DB_KEY>
           │   (or BUSINESS_DIRECT_DATABASE_URL only for DEFAULT_BUSINESS_DB_KEY)
           ├── Verify direct endpoint, retail_erp_migrator role, env parity, DB name match
           ├── Acquire PG advisory lock pg_try_advisory_lock(0x44534D47, sha256_int32)
           ├── Inspect PG major version (>= 15) and public._prisma_migrations
           ├── Run `prisma migrate deploy --config prisma/business.config.ts` via child env
           ├── Verify 0 failed migrations, >= 68 business tables, 100% FORCE RLS, NOBYPASSRLS
           └── Release advisory lock unconditionally (try/finally)
```

---

## 2. Registry Discovery & Eligibility Rules

Eligible Business DB targets are discovered strictly from `platform.tenant_databases JOIN platform.tenants` inside a `BEGIN TRANSACTION READ ONLY` block (`PgMigrationRegistryReader` + `evaluateRegistryBusinessDatabases()`):

| Condition                                                                                                                 |    Result    | Action                                                                                                                                                                                  |
| :------------------------------------------------------------------------------------------------------------------------ | :----------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `td.status = 'ACTIVE'` AND `t.is_archived_workspace = false` AND `t.status IN ('ACTIVE', 'TRIAL', 'PAST_DUE')`            | **ELIGIBLE** | Included in deterministic `db_key ASC` migration sequence (shared DBs with any `ACTIVE` tenant remain eligible even if a sibling tenant is `READ_ONLY`)                                 |
| `td.status IN ('READ_ONLY', 'SUSPENDED', 'PROVISIONING')` OR `t.is_archived_workspace = true` OR `t.status = 'SUSPENDED'` | **EXCLUDED** | Recorded transparently in `excludedRegistrations` (`READ_ONLY`-only DBs are excluded from automatic DDL to prevent mid-promotion/DR-copy schema drift; backups still cover `READ_ONLY`) |
| Invalid `db_key` (fails `/^[a-z][a-z0-9_]{1,63}$/`) or invalid `database_name`                                            | **REJECTED** | Fails closed before any Business DB migration runs                                                                                                                                      |
| Conflicting mapping (`1 db_key -> >1 database_name`)                                                                      | **REJECTED** | Fails closed (`MIGRATION_REGISTRY_CONFLICT`)                                                                                                                                            |
| Duplicate physical registration (`>1 db_key -> 1 database_name`)                                                          | **REJECTED** | Fails closed (`MIGRATION_REGISTRY_CONFLICT`)                                                                                                                                            |
| Registered eligible `db_key` missing its direct URL env var                                                               |  **FAILED**  | Recorded as `FAILED` (`MIGRATION_MISSING_DB_URL`), never silently skipped                                                                                                               |
| URL database name disagrees with `platform.tenant_databases.database_name`                                                |  **FAILED**  | Recorded as `FAILED` (`MIGRATION_REGISTRY_CONFLICT`)                                                                                                                                    |

### Connection Resolution Convention

- **Platform DB:** `PLATFORM_DIRECT_DATABASE_URL`
- **Business DBs:** `BUSINESS_DIRECT_DB_URL_<UPPER_SNAKE_DB_KEY>` (for example, `BUSINESS_DIRECT_DB_URL_DUWUNSTAR`, `BUSINESS_DIRECT_DB_URL_SHARD_A`).
- **Backward-Compatible Fallback:** `BUSINESS_DIRECT_DATABASE_URL` is accepted **only** when `db_key === DEFAULT_BUSINESS_DB_KEY` (default `duwunstar`). All non-default shards require an explicit `BUSINESS_DIRECT_DB_URL_<KEY>` variable.
- **No Arbitrary CLI URLs:** `db-migrate-multi.ts` rejects unknown flags (such as `--url`) and never accepts raw connection strings from CLI arguments or client requests.

---

## 3. PostgreSQL Advisory Lock Strategy

To guarantee single-writer migration execution per database without interfering with application transactions or Prisma's own lock:

- **Lock Function:** Session-scoped non-blocking `SELECT pg_try_advisory_lock($1::int, $2::int)`.
- **Class ID (Namespace):** `0x44534D47` (`1146310023`, ASCII `"DSMG"`). Guaranteed distinct from Prisma Migrate's internal advisory lock `72707369` (`pg_advisory_lock`).
- **Object ID:** Signed 32-bit big-endian integer from the first 4 bytes of `SHA-256("duwunstar:migration:<domain>:<db_key>:<database_name>")`.
- **Contention Behavior:** Fails fast immediately with status `LOCK_CONTENTION` and error code `MIGRATION_LOCK_CONTENTION` rather than hanging indefinitely behind another session.
- **Guaranteed Release:** Every held lock executes `pg_advisory_unlock(classId, objectId)` and closes its dedicated lightweight session in both success and `catch`/`finally` exception paths. If the orchestrator process is killed (`SIGKILL`), PostgreSQL automatically releases the session-level advisory lock when the TCP session closes.
- **Status Mode (`--status`):** Read-only status inspection does **not** acquire write locks so operators can inspect migration state even while monitoring an active rollout.

---

## 4. Sequential Execution Flow & Safety Invariants

The default — and only — rollout mode is **strictly sequential** (`executionOrder: "sequential"`):

1. **Preflight Guard (`assertMigrationEnvironmentAllowed` + `assertSafeMigrationConnectionUrl`):**
   - Requires explicit target environment (`test`, `dev`/`development`, `uat`, `production`).
   - Blocks `production` unless **all three** conditions hold simultaneously:
     1. `--allow-production` CLI flag is passed,
     2. `ALLOW_PRODUCTION_MIGRATION=true` is set in the environment, AND
     3. `NODE_ENV=production`.
   - Rejects pooled PgBouncer / Neon `-pooler.` / `pgbouncer=true` endpoints (`MIGRATION_POOLED_ENDPOINT_FORBIDDEN`).
   - Requires PostgreSQL role `retail_erp_migrator` exclusively; rejects `retail_erp_app`, `neondb_owner`, `postgres`, and all other roles (`MIGRATION_FORBIDDEN_ROLE`).
   - Enforces strict environment ↔ database name isolation (`dev` ↔ `uat` ↔ `test` ↔ `production`, blocking Neon in `test` and Production-named DBs in non-production environments).
   - Enforces Platform ↔ Business schema parity (`MIGRATION_SCHEMA_DATABASE_MISMATCH`).
2. **PostgreSQL Major Version Check:** Verifies server major version `>= 15` (compatible with local PG `15.17`, CI PG `16`/`18`, and Neon PG `18.7`).
3. **Unresolved Failed Migration Guard:** Inspects `public._prisma_migrations` for any row where `finished_at IS NULL AND rolled_back_at IS NULL`. Never blindly retries a failed DDL migration.
4. **Prisma Execution Without Credential Exposure:** Spawns `pnpm exec prisma migrate deploy --config prisma/<platform|business>.config.ts` with a minimal isolated `childEnv` passing the direct URL strictly via environment variable — never on CLI arguments or stdout/stderr.
5. **Post-Migration Invariant Verification (`verifyPostMigrationInvariants`):**
   - `failedMigrationCount === 0`
   - `appliedMigrationCount >= committedMigrations.length`
   - `retail_erp_app` exists with `NOSUPERUSER`, `NOBYPASSRLS`, and is NOT a member of `retail_erp_migrator`
   - `retail_erp_migrator` exists with `NOSUPERUSER`, `NOBYPASSRLS`
   - For Business DBs: `business` table count `>= 68` and `forceRlsTableCount === businessTableCount` (100% `ENABLE` + `FORCE ROW LEVEL SECURITY`)

---

## 5. Failure Isolation & Policies

A failure on one Business DB **never** rolls back previously migrated databases and **never** silently marks the overall run successful (`overallStatus` is `"FAILED"` and CLI exits with code `1` whenever `totalFailed > 0`):

| Policy Flag                                            | Behavior on First Failure or `LOCK_CONTENTION`                                                                                       | Use Case                                                                                                                                |
| :----------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- |
| `--failure-policy stop-on-first-failure` **(Default)** | Marks all remaining databases `SKIPPED` immediately; preserves completed DBs; exits `1`.                                             | Standard DEV, UAT, and Production rollouts where halting blast radius is preferred.                                                     |
| `--failure-policy continue-on-failure`                 | Continues migrating remaining independent Business DBs sequentially; records each failed DB and its sanitized error code; exits `1`. | Controlled maintenance windows when one isolated tenant shard is known to need manual intervention while healthy shards should proceed. |

---

## 6. Recovery Procedures

### Scenario A — `MIGRATION_LOCK_CONTENTION`

1. Check GitHub Actions (`db-migrate-dev` / `db-migrate-uat`) or local terminal sessions to confirm whether another legitimate migration is currently executing.
2. Wait for the active migration to finish, or verify active sessions on the target DB (`SELECT pid, usename, state, query_start FROM pg_stat_activity WHERE datname = '<db>';` using read-only diagnostics).
3. Re-run in `--status` mode first to confirm state, then re-run `--deploy`.

### Scenario B — Unresolved Failed Migration (`MIGRATION_VERIFICATION_FAILED`)

1. Inspect the JSON summary artifact or `$GITHUB_STEP_SUMMARY` to identify the exact `dbKey`, `databaseName`, and failed migration name.
2. Follow [DATABASE_MIGRATION_STRATEGY.md §4](./DATABASE_MIGRATION_STRATEGY.md#4-rollback--recovery-procedures) to inspect partial DDL state on that specific database only (other healthy Business DBs remain intact).
3. If DDL rolled back cleanly, mark rolled back via `prisma migrate resolve --rolled-back "<migration_name>" --config prisma/business.config.ts` targeting ONLY that failed DB, ship a forward fix, and re-run `--deploy`.
4. If DDL corrupted schema or data, execute isolated recovery using [DISASTER_RECOVERY_RUNBOOK.md](./DISASTER_RECOVERY_RUNBOOK.md) (encrypted Phase 3.1/3.2 backup restore or Neon PITR on non-production child branches).

### Scenario C — Post-Migration RLS or Role Invariant Failure

1. Treat as a **P0 Security Blocker** — do **not** route application traffic to a Business DB with `< 100%` `FORCE ROW LEVEL SECURITY`.
2. Verify the new migration SQL includes `ALTER TABLE business.<table_name> ENABLE ROW LEVEL SECURITY;`, `ALTER TABLE business.<table_name> FORCE ROW LEVEL SECURITY;`, and tenant isolation `CREATE POLICY ...`.
3. Ship a forward-fix migration, test on local `*_test` via `pnpm --filter @retail-erp/api run test:migration`, and re-verify.

---

## 7. DEV & UAT Operational Steps (GitHub Actions)

Both workflows are manual `workflow_dispatch` only with concurrency protection (`cancel-in-progress: false`), zero Production secrets, credential-free JSON summary artifacts (`14`-day retention), and Markdown job summaries:

- **DEV Workflow:** `.github/workflows/db-migrate-dev.yml` (GitHub Environment: `development`)
- **UAT Workflow:** `.github/workflows/db-migrate-uat.yml` (GitHub Environment: `uat` with Required Reviewers)

### Standard Rollout Procedure

1. **Step 1 — Dry-Run Status Check (`dry_run: true`, default):**
   - Dispatch `DB — Neon DEV Migrations (Multi-DB Sequential)` on branch `dev` with `dry_run: true`.
   - Inspect `$GITHUB_STEP_SUMMARY` and the uploaded `dev-migration-summary-<run_id>` artifact to verify discovered DB count, excluded DBs, pending migration counts, and current RLS invariants.
2. **Step 2 — Explicit Owner Gate for Remote Apply (`dry_run: false`):**
   - Remote `--deploy` execution is **fail-closed disabled by default**.
   - Once the Project Owner approves enabling multi-DB apply on `development` (and separately on `uat`), set GitHub Environment Variable `ENABLE_MULTI_DB_MIGRATION_APPLY=true` in that environment.
   - Ensure every registered active Business DB has its corresponding direct `retail_erp_migrator` secret configured (`BUSINESS_DIRECT_DATABASE_URL` for `duwunstar`, plus `BUSINESS_DIRECT_DB_URL_<KEY>` for any future shard).
3. **Step 3 — Controlled Sequential Apply:**
   - Dispatch with `dry_run: false` and `failure_policy: stop-on-first-failure`.
   - For UAT, approve the GitHub Environment `uat` reviewer gate before the job executes.
   - Verify every row in `$GITHUB_STEP_SUMMARY` shows `MIGRATED` or `UP_TO_DATE`, `Lock: ok`, and `FORCE RLS: 68/68` (or updated table count).

---

## 8. Production Approval Process

- `.github/workflows/cd-production.yml` is **untouched in Phase 3.3**.
- Production multi-database orchestration requires a separate owner-approved change request, explicit Production backup verification (Phase 3.1/3.2), `NODE_ENV=production`, `ALLOW_PRODUCTION_MIGRATION=true`, `--allow-production`, and GitHub `production` Environment Required Reviewer approval.
- Never run `db:migrate:multi` locally against Neon Production.

---

## 9. Troubleshooting

| Error Code                               | Likely Cause                                                                                                                                      | Resolution                                                               |
| :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------- |
| `MIGRATION_PRODUCTION_APPROVAL_REQUIRED` | `--target-env production` invoked without full triple approval (`--allow-production` + `ALLOW_PRODUCTION_MIGRATION=true` + `NODE_ENV=production`) | Expected guardrail; never run Production migrations ad hoc.              |
| `MIGRATION_POOLED_ENDPOINT_FORBIDDEN`    | URL contains `-pooler.` or `pgbouncer=true`                                                                                                       | Replace with Neon direct (unpooled) host URL for `retail_erp_migrator`.  |
| `MIGRATION_FORBIDDEN_ROLE`               | URL connects as `retail_erp_app`, `neondb_owner`, or `postgres`                                                                                   | Use `retail_erp_migrator` direct connection URL only.                    |
| `MIGRATION_TARGET_ENV_MISMATCH`          | DEV/UAT/TEST DB name or host mismatches `--target-env`                                                                                            | Verify GitHub Environment secrets match the target environment.          |
| `MIGRATION_MISSING_DB_URL`               | Newly registered active `db_key` lacks `BUSINESS_DIRECT_DB_URL_<KEY>`                                                                             | Add the direct `retail_erp_migrator` secret for that `db_key`.           |
| `MIGRATION_REGISTRY_CONFLICT`            | Duplicate/conflicting `platform.tenant_databases` rows or URL DB name mismatch                                                                    | Reconcile `platform.tenant_databases` registry metadata before retrying. |
| `MIGRATION_LOCK_CONTENTION`              | Another migration process holds advisory lock `(0x44534D47, objectId)`                                                                            | Wait for the active run or inspect `pg_stat_activity`.                   |

---

## 10. Local CLI & Automated Test Commands

```bash
# 1. Read-only status check across Platform + all registered Business DBs (local TEST)
NODE_ENV=test DATABASE_ENV=test DEFAULT_BUSINESS_DB_KEY=duwunstar \
  PLATFORM_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:migrator_dev_only@127.0.0.1:5432/duwunstar_platform_test" \
  BUSINESS_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:migrator_dev_only@127.0.0.1:5432/duwunstar_test" \
  pnpm --filter @retail-erp/api --silent run db:migrate:multi -- --target-env test --status --json

# 2. Run Phase 3.3 unit & safety guard tests (21 tests)
pnpm --filter @retail-erp/api exec vitest run src/modules/database-migration/

# 3. Run Phase 3.3 live isolated local multi-DB integration tests (5 live PostgreSQL tests; auto-drops all temp DBs)
pnpm --filter @retail-erp/api run test:migration

# 4. Run full API unit test suite, Prisma validation, typecheck, lint, and build
pnpm --filter @retail-erp/api run prisma:validate
pnpm --filter @retail-erp/api run typecheck
pnpm --filter @retail-erp/api run lint
pnpm --filter @retail-erp/api test
pnpm --filter @retail-erp/api run build
```
