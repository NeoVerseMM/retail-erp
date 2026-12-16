# Duwun Star Retail ERP — Database Migration Strategy

- **Date:** 2026-12-16
- **Phase Scope:** Phase 2 — Task 4 (Predictable DEV → UAT Migration Lifecycle) + Phase 3.3 Multi-Database Sequential Orchestration
- **Multi-DB Runbook:** See [MULTI_DATABASE_MIGRATION_RUNBOOK.md](./MULTI_DATABASE_MIGRATION_RUNBOOK.md) for registry-driven discovery (`platform.tenant_databases`), PostgreSQL advisory locking (`0x44534D47`), failure isolation policies (`stop-on-first-failure` / `continue-on-failure`), and `db:migrate:multi` operational procedures.
- **Production Workflow Status:** `.github/workflows/cd-production.yml` remains **completely unchanged**.

---

## 1. Independent Migration Histories

Platform and Business databases maintain **strictly independent** Prisma 7 schemas, migration folders, and `_prisma_migrations` tables:

| Schema                    | Config                               | Migration Directory                    |   Committed Count    | Lock Provider |
| :------------------------ | :----------------------------------- | :------------------------------------- | :------------------: | :------------ |
| **Platform (`platform`)** | `apps/api/prisma/platform.config.ts` | `apps/api/prisma/platform/migrations/` | `5` (`0001`–`0005`)  | `postgresql`  |
| **Business (`business`)** | `apps/api/prisma/business.config.ts` | `apps/api/prisma/business/migrations/` | `15` (`0001`–`0015`) | `postgresql`  |

### Non-Negotiable Migration Rules

1. **Prisma Migrations Are the Sole Source of Schema Truth:** Every schema, index, trigger, and RLS change must live in a committed `migration.sql` file under Git.
2. **Never Use `prisma db push` Remotely or for Production/UAT/DEV Deployments:** Blocked automatically on Neon, remote hosts, production-named DBs, and `NODE_ENV=production` by `assertSafePrismaCliTarget()`.
3. **Never Use `prisma migrate reset` Against Remote Environments:** Blocked automatically on Neon, remote hosts, production-named DBs, and `NODE_ENV=production`.
4. **Always Use Direct Unpooled `retail_erp_migrator` Endpoints:** Pooled PgBouncer (`-pooler.`) endpoints and non-migrator roles (`neondb_owner`, `retail_erp_app`, `postgres`) are blocked by both `assertSafePrismaCliTarget()` and `assertSafeMigrationTargetEnvironment()`.
5. **Expand-and-Contract Backward Compatibility:** Never drop or rename columns/tables still referenced by a live API deployment in the same release. Add nullable/default columns first, deploy code, backfill if needed, and drop obsolete columns in a subsequent release.
6. **Every New `business` Table Must Ship With `tenant_id`, Composite FK, Leading `tenant_id` Index, and `FORCE ROW LEVEL SECURITY`:** Verified automatically by the post-migration RLS assertion in `db-migrate-dev.yml`, `db-migrate-uat.yml`, and `ci-api.yml`.

---

## 2. End-to-End Migration Lifecycle

```text
Stage 1: Developer Local DEV (localhost:5432 — duwunstar_platform_dev / duwunstardev)
  • Edit `schema.prisma`, generate migration with `prisma migrate dev` (uses local `_shadow` DBs)
  • Add custom SQL (RLS policies, FORCE ROW LEVEL SECURITY, triggers, grants) to `migration.sql`
  • Commit migration directory to Git
        │
        ▼
Stage 2: Local TEST & GitHub CI (`ci-api.yml` — ephemeral duwunstar_platform_test / duwunstar_test)
  • `pnpm --filter @retail-erp/api run prisma:migrate:check -- --files-only`
  • `pnpm --filter @retail-erp/api run prisma:validate`
  • `prisma:migrate:deploy` + `prisma:seed` + unit/guard tests + all 16 `NOBYPASSRLS` RLS specs
        │
        ▼
Stage 3: Neon DEV (`.github/workflows/db-migrate-dev.yml` — GitHub `development` environment)
  • Manual `workflow_dispatch` (concurrency group `db-migrate-dev`, `cancel-in-progress: false`)
  • Run `dry_run: true` first to verify target URLs + read-only `prisma migrate status`
  • Re-run with `dry_run: false` to apply `prisma:migrate:deploy` + verify `68/68 FORCE RLS` & `NOBYPASSRLS`
        │
        ▼
Stage 4: Neon UAT (`.github/workflows/db-migrate-uat.yml` — GitHub `uat` environment, APPROVAL GATED)
  • Manual `workflow_dispatch` requiring explicit Project Owner approval on GitHub `uat` Environment
  • Concurrency group `db-migrate-uat` (`cancel-in-progress: false`) prevents concurrent runs
  • Run `dry_run: true` first -> approve -> run `dry_run: false` -> verify `FORCE RLS` + UAT acceptance
        │
        ▼
Stage 5: Neon Production (FUTURE — `.github/workflows/cd-production.yml`, OUT OF SCOPE FOR PHASE 2)
  • Manual `workflow_dispatch` on `main`, GitHub `production` approval, pre-migration snapshot, deploy
```

---

## 3. Migration Verification & Status Commands

All scripts live in `apps/api/package.json` and `apps/api/scripts/db-migration-check.ts`:

| Command                                                                               | Action                                                                                                                                                          | Mutates DB? | Tested Status                                            |
| :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------: | :------------------------------------------------------- |
| `pnpm --filter @retail-erp/api run prisma:migrate:check -- --files-only`              | Validates both `migration_lock.toml` files (`postgresql`), timestamp ordering, and non-empty `migration.sql` across all `5` Platform + `15` Business migrations |   **NO**    | **TESTED**                                               |
| `pnpm --filter @retail-erp/api run prisma:migrate:check -- --target-env dev --status` | Validates DEV direct `retail_erp_migrator` URLs (rejecting Prod/UAT/pooler) and runs read-only `prisma migrate status` on both schemas                          |   **NO**    | **TESTED** (local DEV)                                   |
| `pnpm --filter @retail-erp/api run prisma:migrate:check -- --target-env uat --status` | Validates UAT direct `retail_erp_migrator` URLs (rejecting Prod/DEV/pooler) and runs read-only `prisma migrate status`                                          |   **NO**    | **UNIT-TESTED** (guard); remote UAT pending branch setup |
| `pnpm --filter @retail-erp/api run prisma:status`                                     | Runs read-only `prisma migrate status` for Platform & Business schemas                                                                                          |   **NO**    | **TESTED** (local DEV & TEST)                            |
| `pnpm --filter @retail-erp/api run prisma:migrate:deploy`                             | Applies pending Platform & Business migrations in order (`platform` then `business`)                                                                            |   **YES**   | Controlled CI/CD only                                    |

### Concurrency Protection

- **Workflow Level:** Both `db-migrate-dev.yml` (`group: db-migrate-dev`) and `db-migrate-uat.yml` (`group: db-migrate-uat`) set `cancel-in-progress: false`, queueing overlapping dispatches instead of interrupting an in-flight DDL migration.
- **Database Level:** Prisma Migrate acquires PostgreSQL advisory lock `72707369` (`pg_advisory_lock`) per target database during `prisma migrate deploy`, preventing simultaneous migrator sessions from colliding.

---

## 4. Rollback & Recovery Procedures

Prisma Migrate is **forward-only** (it does not execute down-migrations automatically). Choose the safest recovery path by failure mode:

### Case A — Failed Migration Before Commit (DDL Rolled Back by PostgreSQL)

1. Inspect the workflow log and run `prisma:migrate:check -- --target-env <dev|uat> --status` to identify the failed migration entry in `_prisma_migrations`.
2. Verify no partial DDL artifacts remain.
3. Mark the failed attempt rolled back (`prisma migrate resolve --rolled-back "<migration_name>" --config prisma/<platform|business>.config.ts`), fix the SQL in Git, re-test on local `*_test`, and re-run the workflow.

### Case B — Applied Migration Caused Application Regression (Expand-Only Migration)

1. **Do NOT drop tables/columns or revert the DB** if the migration was backward-compatible (expand-only).
2. Roll back the Vercel Preview/UAT API deployment to the previous working build.
3. Ship a new forward-fix Prisma migration if schema correction is required.

### Case C — Destructive or Corrupting Schema Mistake on Neon DEV / UAT

1. **Stop application traffic** (pause/freeze affected non-production environment).
2. Use **Neon Point-in-Time Restore (PITR)** on that specific child branch (`dev` or `uat` ONLY — **NEVER `production`!**) to restore the branch to the timestamp immediately prior to the bad migration (see [DATABASE_BACKUP_RESTORE_STRATEGY.md](./DATABASE_BACKUP_RESTORE_STRATEGY.md)).
3. Verify `prisma:migrate:check -- --target-env <dev|uat> --status` and `68/68 FORCE RLS` before resuming DEV/UAT traffic.
