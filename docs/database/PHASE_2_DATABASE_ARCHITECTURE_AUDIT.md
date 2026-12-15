# Duwun Star Retail ERP — Phase 2 Database Architecture Audit

- **Audit Date:** 2026-12-15
- **Audit Scope:** Read-only repository, Prisma, NestJS, CI/CD, and local database inspection performed prior to Phase 2 implementation.
- **Database Mutations During Audit:** None (`0` remote or local database modifications).
- **Related Documents:** [DATABASE_ENVIRONMENT_SAFETY_AUDIT.md](./DATABASE_ENVIRONMENT_SAFETY_AUDIT.md) · [PHASE_0_1_FINAL_READINESS_REPORT.md](./PHASE_0_1_FINAL_READINESS_REPORT.md)

---

## 1. Current Architecture (Verified Against Codebase)

Duwun Star Retail ERP operates a **separated Platform DB + per-shop/pooled Business DB** PostgreSQL architecture (`ADR-0012`, `ADR-0022`) owned exclusively by NestJS (`apps/api`). Neither Next.js (`apps/web`) nor Flutter (`apps/mobile`) holds database drivers or direct PostgreSQL connectivity (`ZERO_DB_URLS_IN_WEB_AND_MOBILE` verified).

### 1.1 Prisma Schemas & Datasource Configurations

| Schema                    | File                                     | Tables |                              Migrations                              | Generated Client                         | Config Entrypoint                    |
| :------------------------ | :--------------------------------------- | :----: | :------------------------------------------------------------------: | :--------------------------------------- | :----------------------------------- |
| **Platform (`platform`)** | `apps/api/prisma/platform/schema.prisma` |  `10`  |    `5` (`0001_platform_init` → `0005_refresh_token_expiry_index`)    | `apps/api/src/generated/prisma-platform` | `apps/api/prisma/platform.config.ts` |
| **Business (`business`)** | `apps/api/prisma/business/schema.prisma` |  `68`  | `15` (`0001_business_init` → `0015_customer_sequence_and_sr_prefix`) | `apps/api/src/generated/prisma-business` | `apps/api/prisma/business.config.ts` |

- Both `migration_lock.toml` files pin `provider = "postgresql"`.
- Both schemas use built-in `plpgsql` only (`0` third-party PostgreSQL extensions).
- All `68/68` tables in `business` enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` and carry `tenant_id` with intra-business composite foreign keys `(tenant_id, id)` / `(tenant_id, ref_id)`.
- Prisma 7 config files load `../../../.env` then `../.env` without overriding exported shell variables, use `PLATFORM_DIRECT_DATABASE_URL` / `BUSINESS_DIRECT_DATABASE_URL` (`retail_erp_migrator`), and invoke `assertSafePrismaCliTarget()` (Phase 1C).

### 1.2 Database Connection Factories & Runtime Routing

| Component                     | File                                                                               | Role & Pool Behavior                                                                                                                                                                                                                                                                                                                                             |
| :---------------------------- | :--------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`PlatformPrismaService`**   | `apps/api/src/common/infrastructure/database/platform-prisma.service.ts`           | Binds strictly to `PLATFORM_DATABASE_URL` (`retail_erp_app`). Never falls back to `PLATFORM_DIRECT_DATABASE_URL`. Uses `buildPgPoolConfig()` (`defaultMax: 15`, capped to `5` when `VERCEL=1`).                                                                                                                                                                  |
| **`TenantConnectionManager`** | `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts` | Resolves `tenantId → db_key` via `platform.tenant_databases` (`30s` LRU cache, max `2,000` entries), validates `^[a-z][a-z0-9_]{1,63}$`, maps exclusively to `BUSINESS_DB_URL_<UPPER_DB_KEY>`, and maintains lazy `pg.Pool` instances (max `32` active pools, `10m` idle eviction).                                                                              |
| **`PrismaUnitOfWork`**        | `apps/api/src/common/infrastructure/database/unit-of-work.service.ts`              | Wraps every Business repository operation in `$transaction(...)` setting transaction-local (`is_local = true`) `app.current_tenant_id`, `app.actor_type`, `app.current_customer_id`, `lock_timeout` (`5000ms`), and `statement_timeout` (`20000ms`), compatible with Neon PgBouncer (`-pooler`) transaction pooling. Fails closed outside an active transaction. |
| **`pg-pool.config.ts`**       | `apps/api/src/common/infrastructure/database/pg-pool.config.ts`                    | Detects `-pooler.` / `pgbouncer=true` and omits startup `-c` options (relying on role-level `ALTER ROLE ... SET ...`). Sets `allowExitOnIdle: true` and `max <= 5` on serverless (`VERCEL=1`). Instruments slow queries (`>100ms`) without logging SQL parameters.                                                                                               |
| **`DatabaseModule`**          | `apps/api/src/common/infrastructure/database/database.module.ts`                   | Global NestJS DI module exporting `PlatformPrismaService`, `TenantConnectionManager`, `PrismaUnitOfWork`, `NumberSequenceService`, `IdempotencyService`, `TenantCacheService`, `MetricsRegistryService`, and `RedisRateLimitStore`.                                                                                                                              |

### 1.3 Environment Variable Loading & Validation

- **`AppModule` (`apps/api/src/app.module.ts:42-47`):** Loads `["../../.env", ".env"]` with `ignoreEnvFile: process.env["NODE_ENV"] === "test"`, validating startup config via `validateEnv()` (`apps/api/src/common/infrastructure/config/env.validation.ts`).
- **Existing Naming Convention (Do Not Duplicate):**
  - Runtime (`retail_erp_app`, `NOBYPASSRLS`): `PLATFORM_DATABASE_URL`, `DEFAULT_BUSINESS_DB_KEY`, `BUSINESS_DB_URL_<UPPER_DB_KEY>` (e.g., `BUSINESS_DB_URL_DUWUNSTAR`).
  - Migration / Seed (`retail_erp_migrator`, direct non-`-pooler.`): `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, plus local-only `PLATFORM_SHADOW_DATABASE_URL` / `BUSINESS_SHADOW_DATABASE_URL`.
- **`.neon` Configuration [Verified]:** Gitignored file at repository root currently pinned to `"branch": "dev"` (`orgId` and `projectId` preserved redacted).
- **`.env.neon.local` [Verified]:** Gitignored local file holding Production credentials; intentionally untouched until Production Launch Preparation.

---

## 2. Current Environment & Branch/Database Mapping

| Environment                                 | Provider / Host                                              | Platform DB                            | Business DB                  | Verification Status                                                                           |
| :------------------------------------------ | :----------------------------------------------------------- | :------------------------------------- | :--------------------------- | :-------------------------------------------------------------------------------------------- |
| **Local DEV**                               | Homebrew PG `15.17` (`localhost:5432`)                       | `duwunstar_platform_dev` (+ `_shadow`) | `duwunstardev` (+ `_shadow`) | **VERIFIED** (root `.env`)                                                                    |
| **Local TEST**                              | Homebrew PG `15.17` (`localhost:5432`)                       | `duwunstar_platform_test`              | `duwunstar_test`             | **VERIFIED** (`test:integration` `16/16` pass)                                                |
| **Local UAT**                               | Homebrew PG `15.17` (`localhost:5432`)                       | `duwunstar_platform_uat`               | `duwunstaruat`               | **VERIFIED** (isolated local DBs)                                                             |
| **Local Prod-Named**                        | Homebrew PG `15.17` (`localhost:5432`)                       | `duwunstar_platform`                   | `duwunstar`                  | **VERIFIED** (unused local mirror; blocked by guards)                                         |
| **CI TEST (`ci-api.yml`)**                  | Ephemeral Docker `postgres:16-alpine`                        | `duwunstar_platform_test`              | `duwunstar_test`             | **VERIFIED** in workflow                                                                      |
| **PG 18 Compat (`verify-pg18-compat.yml`)** | Ephemeral Docker `postgres:18-alpine`                        | `duwunstar_platform_test`              | `duwunstar_test`             | **CONFIGURED** (workflow & compose created)                                                   |
| **Neon PRODUCTION**                         | Neon Cloud PG `18.7` (`ap-southeast-1`, `production` branch) | `duwunstar_platform`                   | `duwunstar`                  | **VERIFIED** (from prior read-only audit; untouched)                                          |
| **Neon DEV**                                | Neon Cloud (`dev` branch — target)                           | `duwunstar_platform_dev` _(target)_    | `duwunstardev` _(target)_    | **UNVERIFIED REMOTELY** (`neonctl` not installed locally; check Neon Console before creating) |
| **Neon UAT**                                | Neon Cloud (`uat` branch — target)                           | `duwunstar_platform_uat` _(target)_    | `duwunstaruat` _(target)_    | **UNVERIFIED REMOTELY** (`neonctl` not installed locally; check Neon Console before creating) |

---

## 3. Existing Migration & CI/CD Strategy

| Workflow / Script                          | Scope & Target                                                    | Current State                                                                                                                                                                                                |
| :----------------------------------------- | :---------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci-api.yml`             | PR / push (`main`) → Ephemeral PG `16` TEST DBs                   | Validates schemas, generates clients, runs `prisma:migrate:deploy` + `prisma:seed` + unit + `NOBYPASSRLS` RLS integration tests.                                                                             |
| `.github/workflows/verify-pg18-compat.yml` | Manual (`workflow_dispatch`) → Ephemeral PG `18` TEST DBs         | Mirrors full Prisma + migration + `FORCE RLS` + integration suite on `postgres:18-alpine`.                                                                                                                   |
| `.github/workflows/cd-production.yml`      | Manual (`workflow_dispatch` on `main`, `environment: production`) | **UNTOUCHED in Phase 2.** Runs Neon Production `prisma:migrate:deploy` (`retail_erp_migrator`, direct) before staged Vercel API/Web deploys.                                                                 |
| `.github/workflows/cd-preview.yml`         | PR (when `ENABLE_GHA_VERCEL_PREVIEW=true`) or manual              | Pulls Vercel Preview env and deploys API/Web previews, **but currently lacks an automated check rejecting Production DB URLs in `.vercel/.env.preview.local`**.                                              |
| `.github/workflows/security.yml`           | Push, PR, weekly cron                                             | Blocks tracked `.env*` secret files, private keys, and `vercel --token`; runs `pnpm audit`.                                                                                                                  |
| DEV / UAT Remote Migration Workflows       | Neon DEV & Neon UAT                                               | **MISSING.** No controlled workflows or migration status verification script currently exist for Neon DEV or Neon UAT.                                                                                       |
| Backup & Restore Scripts                   | Local DEV / Neon DEV / Neon UAT                                   | Local DEV `pg_dump -Fc` + `pg_restore --list` verified manually (`LOCAL_DATABASE_CLEANUP_PLAN.md`), but no consolidated backup/restore strategy doc or reusable local backup verification script exists yet. |

---

## 4. Identified Risks & Gaps Addressed by Phase 2

1. **Gap A — Startup Runtime Env vs. Database Target Mismatch (`env.validation.ts`):**
   - `validateEnv()` checks URL presence only; it does **not** verify that `PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_*` match the runtime environment (`DATABASE_ENV` / `NODE_ENV` / `VERCEL_ENV`), does **not** reject `VERCEL_ENV=preview` pointing to Production DBs (`duwunstar_platform`, `duwunstar`), does **not** reject privileged/migrator roles (`neondb_owner`, `neon_superuser`, `retail_erp_migrator`, `postgres`) at API startup, and does **not** verify Platform vs. Business DB role parity.
2. **Gap B — Preview CD Can Inherit Production DB URLs (`cd-preview.yml`):**
   - After `vercel pull --yes --environment=preview`, `cd-preview.yml` does not inspect `.vercel/.env.preview.local` to fail closed if Production DB names or privileged roles are configured in Vercel Preview.
3. **Gap C — No Controlled Neon DEV / UAT Migration Workflows or Status Verification Script:**
   - Missing `db-migrate-dev.yml` (targeting Neon DEV only, concurrency-locked), missing `db-migrate-uat.yml` (targeting Neon UAT only, gated by GitHub `environment: uat` approval, concurrency-locked), and missing a unified migration preflight & status CLI (`prisma:status` / `prisma:migrate:check`).
4. **Gap D — `bootstrap-neon-roles.sh` Missing Role-Level `idle_in_transaction_session_timeout` & Target Environment Guard:**
   - `pg-pool.config.ts` omits `-c idle_in_transaction_session_timeout=30000` on Neon `-pooler.` URLs expecting role-level settings, but `bootstrap-neon-roles.sh` sets only `timezone = 'UTC'`. Adding `--target-env <dev|uat|production>` validation also prevents running DEV/UAT bootstrap against Production accidentally.
5. **Gap E — Backup Role vs. `FORCE ROW LEVEL SECURITY`:**
   - Verified in Phase 0/1: `pg_dump` as `retail_erp_migrator` (`NOBYPASSRLS`) fails on `FORCE RLS` Business tables (`audit_logs`). Logical backups require a dedicated `BYPASSRLS` backup/admin role (local superuser locally; read-only `BYPASSRLS` role or ephemeral PITR branch admin on Neon).
6. **Gap F — Remote Neon Branch Existence Unverified Locally:**
   - Cannot assume `dev` or `uat` branches exist (or don't exist) on Neon Cloud without running `neonctl branches list` or checking Neon Console; creating branches blindly risks duplicates or copying unmasked Production PII.

---

## 5. Existing Components Reused (No Redesign)

- **Reuse `database-target-guard.ts`** (`parseDatabaseTargetUrl`, `isProductionLikeDatabaseName`, `DatabaseTargetGuardError`, `assertSafeTestDatabaseEnvironment`, `assertSafePrismaCliTarget`) — extend it with runtime environment-vs-target matching (`assertSafeRuntimeDatabaseEnvironment`) and migration target validation (`assertSafeMigrationTargetEnvironment`) rather than duplicating URL/regex logic!
- **Reuse existing env variable names** (`PLATFORM_DATABASE_URL`, `DEFAULT_BUSINESS_DB_KEY`, `BUSINESS_DB_URL_<UPPER_DB_KEY>`, `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, `NODE_ENV`) — add only the single non-duplicate optional selector **`DATABASE_ENV`** (`dev | test | uat | production`) and respect Vercel's built-in `VERCEL_ENV` (`development | preview | production`).
- **Reuse `PlatformPrismaService`, `TenantConnectionManager`, `PrismaUnitOfWork`, `pg-pool.config.ts`, `seed-config.ts`, `run-integration-tests.ts`, and `cd-production.yml`** (keeping `cd-production.yml` completely untouched).

---

## 6. Proposed Phase 2 Implementation Scope & File Plan

| Area                                  | Files Created / Modified                                                                                                                                                                                                                                                                                                             | Purpose                                                                                                                                                                                                                                                                             |
| :------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Runtime & Migration Target Guards** | `apps/api/src/common/infrastructure/config/database-target-guard.ts` _(Modify)_<br>`apps/api/src/common/infrastructure/config/env.validation.ts` _(Modify)_<br>`apps/api/src/common/infrastructure/config/env.validation.spec.ts` _(Modify)_<br>`apps/api/src/common/infrastructure/config/database-target-guard.spec.ts` _(Modify)_ | Add fail-fast runtime `DATABASE_ENV` / `VERCEL_ENV` / `NODE_ENV` vs. DB target validation, Preview-to-Production blocking, `NOBYPASSRLS` runtime role enforcement, Platform/Business schema-role verification, and migration target preflight validator + full negative unit tests. |
| **Migration Status & Preflight CLI**  | `apps/api/scripts/db-migration-check.ts` _(Create)_<br>`apps/api/package.json` _(Modify)_                                                                                                                                                                                                                                            | Add `prisma:migrate:check`, `prisma:status:platform`, `prisma:status:business`, and `prisma:status` commands validating migration directories, lockfiles, target env matching, and running read-only `prisma migrate status`.                                                       |
| **Role Bootstrap Hardening**          | `infrastructure/database/scripts/bootstrap-neon-roles.sh` _(Modify)_                                                                                                                                                                                                                                                                 | Add role-level `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout = '30s';` and optional `--target-env <dev                                                                                                                                                         | uat | production>` DB-name guardrail (backward-compatible). |
| **DEV / UAT CI/CD & Preview Guard**   | `.github/workflows/cd-preview.yml` _(Modify)_<br>`.github/workflows/db-migrate-dev.yml` _(Create)_<br>`.github/workflows/db-migrate-uat.yml` _(Create)_                                                                                                                                                                              | Block Production DBs & privileged roles in Preview deploys + add step summaries; create concurrency-locked, fail-closed DEV (`development` env) and UAT (`uat` env approval gate) migration workflows (`dry_run` default `true`, zero Production secrets).                          |
| **Env Templates**                     | `.env.example`, `.env.uat.example`, `.env.vercel.example`, `.env.production.example` _(Modify)_                                                                                                                                                                                                                                      | Document `DATABASE_ENV` clearly alongside existing `PLATFORM_DATABASE_URL` & `BUSINESS_DB_URL_*` without introducing duplicate DB URL keys.                                                                                                                                         |
| **Phase 2 Documentation**             | `docs/database/PHASE_2_DATABASE_ARCHITECTURE_AUDIT.md`<br>`docs/database/NEON_BRANCHING_STRATEGY.md`<br>`docs/database/DATABASE_ENVIRONMENT_CONFIGURATION.md`<br>`docs/database/DATABASE_MIGRATION_STRATEGY.md`<br>`docs/database/DATABASE_BACKUP_RESTORE_STRATEGY.md`<br>`docs/database/PHASE_2_IMPLEMENTATION_REPORT.md`           | Accurate documentation reflecting verified architecture, actual implemented code/workflows, tested vs. untested commands, and owner approval stop gates before remote Neon operations.                                                                                              |
