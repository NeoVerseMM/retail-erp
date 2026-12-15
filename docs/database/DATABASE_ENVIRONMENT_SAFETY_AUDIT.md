# Duwun Star Retail ERP — Database Environment Safety & SaaS Pool Readiness Audit

- **Audit Date:** 2026-12-15
- **Audit Mode:** Strictly Read-Only Inspection (zero changes made to `.env`, `.env.neon.local`, `.neon`, Neon branches, PostgreSQL databases, roles, schemas, migrations, workflows, or application code)
- **Target Architecture:** Solo-developer multi-tenant Retail ERP SaaS combining a separated **Platform DB** (`platform` schema), default **shared pooled Business DBs** (`duwunstar_pool_01`, `pool_02`, …) for SMB retail shops, and **dedicated Business DBs** (`duwunstar`, `shop_<slug>`) for flagship or enterprise workloads (`ADR-0012`, `ADR-0022`).
- **Evidence Standard:** Every item below is explicitly tagged as **[Verified Fact]** (directly inspected via read-only SQL `BEGIN TRANSACTION READ ONLY` or repository files) or **[Unverified / Assumption]** (external control-plane state not accessible from this workstation). No credentials, passwords, connection strings, or tokens are printed anywhere in this document.

---

## Executive Summary & Findings Matrix

Duwun Star's **core multi-tenant database architecture is strong**: `68/68` tables in the `business` schema enforce `ENABLE` + `FORCE ROW LEVEL SECURITY` in both local PostgreSQL and Neon Production, runtime queries execute as `retail_erp_app` (`NOSUPERUSER`, `NOBYPASSRLS`), `PrismaUnitOfWork` binds transaction-local RLS GUCs (`set_config(..., true)`) with bounded `lock_timeout` and `statement_timeout`, `TenantConnectionManager` routes strictly by backend-controlled `platform.tenant_databases.db_key` aliases, and `promote-tenant-db.sh` provides a repeatable FK-topological tenant-to-dedicated-DB promotion CLI.

However, **operational environment safety and multi-pool production automation are NOT yet ready for active SaaS onboarding**:

1. The local developer workstation currently has **`.neon` pinned to `branch: 'production'`** and **`.env.neon.local` holding live Neon Production credentials**, including `neondb_owner` (`BYPASSRLS`) admin URLs and `retail_erp_migrator` direct URLs.
2. **Integration tests (`*.rls.spec.ts`), `benchmark:pos`, and Prisma CLI configs lack production-host/environment guards**, creating a high-impact accidental-mutation path if `.env.neon.local` is ever sourced into a shell or copied into `.env`.
3. **Production CD (`.github/workflows/cd-production.yml`) migrates only ONE Business DB (`BUSINESS_DIRECT_DATABASE_URL`)**, so adding `duwunstar_pool_01` without upgrading the migration pipeline will leave pooled tenants on stale schemas after deployments.
4. **No automated external backups, restore rehearsal logs, or pooled-DB single-tenant PITR restore runbook** exist in the repository yet.

### Summary Findings Register

| ID       | Severity        | Area                        | Finding Summary                                                                                                                                                                                                                                                                     |
| :------- | :-------------- | :-------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **F-01** | **P0 Critical** | Production Safety           | Workstation `.env.neon.local` stores live Neon Production `neondb_owner` (`BYPASSRLS`) + `retail_erp_migrator` + `retail_erp_app` credentials, and `.neon` binds the repo directory to `branch: 'production'`.                                                                      |
| **F-02** | **P0 Critical** | Production Safety           | Integration tests (`14` `*.rls.spec.ts` files), `benchmark-pos-checkout.ts`, and `prisma/{platform,business}.config.ts` have **no guard** blocking execution against Neon Production or non-test DBs; shell env vars silently override `.env`.                                      |
| **F-03** | **P0 Critical** | Migrations / Multi-Pool     | `.github/workflows/cd-production.yml` (`L79–L121`) migrates only a single `BUSINESS_DIRECT_DATABASE_URL`, failing to cover `duwunstar_pool_01` and any additional pooled or dedicated Business DBs.                                                                                 |
| **F-04** | **P1 High**     | Neon Branching / Guards     | Neon branches inherit identical DB names (`duwunstar_platform`, `duwunstar`), colliding with DB-name-only guards in `seed-config.ts`, `seed-duwunstar-dev-demo.ts`, `import-duwunstar-products.ts`, and human operators.                                                            |
| **F-05** | **P1 High**     | Backups & Restore           | Zero automated backup scripts/workflows, zero restore rehearsal logs (`docs/operations/` has only `POS_HARDWARE_READINESS.md`), and no single-tenant PITR restore procedure for shared pooled DBs.                                                                                  |
| **F-06** | **P1 High**     | Multi-Tenant Provisioning   | `CreatePlatformTenantDto` / `createTenantAtomic` (`prisma-platform.repository.ts:176`) hardcodes `DEFAULT_BUSINESS_DB_KEY ?? "duwunstar"` with no optional `dbKey` override; creating a new shop before flipping `DEFAULT_BUSINESS_DB_KEY` lands it in flagship `duwunstar`.        |
| **F-07** | **P1 High**     | Data Protection             | Creating Neon `dev`/`uat` branches directly from `production` copies live customer, staff, sales, and financial PII/data unless immediately sanitized or branched from an empty/clean baseline.                                                                                     |
| **F-08** | **P2 Medium**   | Role Bootstrap Safety       | `bootstrap-neon-roles.sh` (`L26–L96`) always requires both Platform + Business admin URLs and executes `ALTER ROLE ... PASSWORD` on cluster-wide roles, risking accidental password rotation for live DBs when adding `duwunstar_pool_01`.                                          |
| **F-09** | **P2 Medium**   | Health & Startup Validation | `env.validation.ts` (`L38–L55`) and `TenantConnectionManager.checkReadiness()` (`L161–L181`) only verify `DEFAULT_BUSINESS_DB_KEY` (and already-opened pools), not all active `db_key`s registered in `platform.tenant_databases`.                                                  |
| **F-10** | **P2 Medium**   | Pooling & Timeouts          | `pg-pool.config.ts` (`L84–L95`) omits startup `options` on `-pooler.` URLs (required for PgBouncer), expecting role-level `ALTER ROLE ... SET ...`, but `bootstrap-neon-roles.sh` (`L98–L99`) sets only `timezone = 'UTC'` and omits `idle_in_transaction_session_timeout = '30s'`. |
| **F-11** | **P2 Medium**   | Engine Version Skew         | PostgreSQL major versions diverge across environments: Local Homebrew **PG 15.17**, Docker Compose & CI **PG 16**, and Neon Cloud **PG 18.7**.                                                                                                                                      |
| **F-12** | **P2 Medium**   | Dev DB Hygiene              | Local `duwunstar_platform_dev` is polluted with `140+` stale integration-test tenants (`M2/M3/M4/M5/M7/P4/P5-*`) because local `test:integration` defaults to `.env` (DEV) rather than `*_test`.                                                                                    |
| **F-13** | **P3 Low**      | RBAC Sync Reliability       | `apps/api/scripts/sync-rbac-catalog.ts` (`L61–L68`) logs a warning and exits `0` when a tenant's `BUSINESS_DB_URL_<KEY>` is unset, which can silently skip `pool_01` during releases.                                                                                               |
| **F-14** | **P3 Low**      | TLS & Repo Hygiene          | `pg` warns that `sslmode=require` will weaken in `pg v9` (prefer `sslmode=verify-full` for Neon); unused default `neondb` exists on Neon; `@neon/config` + `@neon/env` in root `package.json` (`L47–L48`) have no documented usage guardrails.                                      |

---

## 1. Current Environment Inventory

### 1.1 Verified Live Database Inventory

All live database facts below were collected strictly via read-only queries (`BEGIN TRANSACTION READ ONLY` using least-privilege `retail_erp_app` where applicable).

#### A. Neon Cloud (Configured Endpoint in `.env.neon.local` / `.neon`)

- **Control Plane Metadata [Verified Fact from `.neon`]:** `orgId: org-bitter-pond-***`, `projectId: steep-rice-***`, configured default **`branch: 'production'`**
- **Endpoint Host [Verified Fact, partially redacted]:** `ep-quiet-mountain-***[.c-5|-pooler.c-5].ap-southeast-1.aws.neon.tech` (AWS Singapore `ap-southeast-1`, matching Vercel `apps/api/vercel.json` region `sin1`)
- **PostgreSQL Engine [Verified Fact]:** **PostgreSQL 18.7**
- **Verified Roles [Verified Fact]:**
  - `retail_erp_app`: `rolsuper = false`, `rolbypassrls = false` (least-privilege runtime role)
  - `retail_erp_migrator`: `rolsuper = false`, `rolbypassrls = false` (schema owner / migration role)
  - `neondb_owner`, `neon_superuser`, `neon_service`: `rolbypassrls = true` (admin/platform roles — never for app runtime)

| Database Name        | Verified Size | Schema & Table Count     | Actual Verified Purpose                                         | RLS / Tenant State                                                                                                                                           | Status                |
| :------------------- | :------------ | :----------------------- | :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------- |
| `duwunstar_platform` | `8,720 kB`    | `platform` (`10` tables) | **Neon PRODUCTION Platform DB**                                 | `1` tenant: `DUWUNSTAR` (`slug: duwun-star`, `workspace_mode: LIVE`, `status: ACTIVE`, `db_key: duwunstar`, `database_name: duwunstar`, `db_status: ACTIVE`) | **Active Production** |
| `duwunstar`          | `19 MB`       | `business` (`68` tables) | **Neon PRODUCTION Dedicated Business DB** (Duwun Star flagship) | `68/68` tables verified `relrowsecurity = true` AND `relforcerowsecurity = true`                                                                             | **Active Production** |
| `neondb`             | `7,608 kB`    | Default Neon DB          | Unused Neon default database                                    | No application schemas                                                                                                                                       | Unused                |
| `postgres`           | `7,984 kB`    | Maintenance DB           | PostgreSQL system maintenance database                          | System only                                                                                                                                                  | System                |

- **Neon DEV Branch (`duwunstar_platform_dev` / `duwunstardev`) [Unverified / Assumption]:** `neonctl` is not installed on this workstation (`no ~/.config/neonctl`), so whether separate `dev` or `uat` branches already exist in Neon Console project `steep-rice-***` could **not** be verified from CLI. No Neon DEV or Neon UAT connection URLs exist in `.env`, `.env.neon.local`, or `.neon`.
- **Neon UAT Branch [Unverified / Assumption]:** Same as above — no configured endpoint on this workstation; requires direct verification in Neon Console.

#### B. Local Workstation PostgreSQL (`localhost:5432`)

- **PostgreSQL Engine [Verified Fact]:** Homebrew **PostgreSQL 15.17** (Note: `infrastructure/docker/docker-compose.dev.yml:3` defines `postgres:16-alpine`, not currently serving port `5432`).

| Environment Group    | Database Name                   | Verified Size | Actual Verified Purpose              | Observations                                                                                                                |
| :------------------- | :------------------------------ | :------------ | :----------------------------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| **Local DEV**        | `duwunstar_platform_dev`        | `12 MB`       | Local DEV Platform DB (`10` tables)  | **Polluted with `140+` stale integration-test tenants** (`M2/M3/M4/M5/M7/P4/P5-*`) alongside `DUWUNSTAR`.                   |
| **Local DEV**        | `duwunstardev`                  | `49 MB`       | Local DEV Business DB (`68` tables)  | `68/68` tables verified `FORCE RLS`. Actively targeted by root `.env`.                                                      |
| **Local DEV Shadow** | `duwunstar_platform_dev_shadow` | `7,425 kB`    | Prisma Platform shadow DB            | Configured via `PLATFORM_SHADOW_DATABASE_URL` in root `.env`.                                                               |
| **Local DEV Shadow** | `duwunstardev_shadow`           | `7,425 kB`    | Prisma Business shadow DB            | Configured via `BUSINESS_SHADOW_DATABASE_URL` in root `.env`.                                                               |
| **Local TEST**       | `duwunstar_platform_test`       | `12 MB`       | Local TEST Platform DB               | Intended for integration tests (`ci-api.yml` uses this name), but local `.env` points `test:integration` to `_dev` instead! |
| **Local TEST**       | `duwunstar_test`                | `83 MB`       | Local TEST Business DB               | Same as above — exists locally (`83 MB`), yet local `test:integration` hits `duwunstardev` unless overridden.               |
| **Local UAT**        | `duwunstar_platform_uat`        | `8,487 kB`    | Local UAT simulation Platform DB     | Matches `.env.uat.example` template.                                                                                        |
| **Local UAT**        | `duwunstaruat`                  | `12 MB`       | Local UAT simulation Business DB     | Matches `.env.uat.example` template.                                                                                        |
| **Local Prod-Named** | `duwunstar_platform`            | `8,487 kB`    | Local prod-named mirror/rehearsal DB | **Naming hazard:** shares exact DB name with Neon Production (`duwunstar_platform`).                                        |
| **Local Prod-Named** | `duwunstar`                     | `12 MB`       | Local prod-named mirror/rehearsal DB | **Naming hazard:** shares exact DB name with Neon Production (`duwunstar`).                                                 |
| **Maintenance**      | `postgres`                      | `7,583 kB`    | PostgreSQL maintenance DB            | Standard system database.                                                                                                   |

> **Important Note on Naming vs. Environment:** Having local databases literally named `duwunstar_platform` and `duwunstar` proves why **database name alone never guarantees environment identity**. Both localhost (PG 15.17) and Neon Production (PG 18.7) contain identically named `duwunstar_platform` and `duwunstar` databases.

### 1.2 Explicitly Unverified External Control-Plane Items

The following could **not** be verified from this workstation in read-only mode and must be checked directly in their respective dashboards:

1. **Neon Console (`steep-rice-***`):** Exact list of branches (whether `dev`/`uat` branches already exist), branch protection toggles (`Protected branch` flag on `production`), Neon plan tier & PITR history retention window (Free: 6h / Launch: 7d / Scale: up to 30d), autoscaling CU min/max, and IP allowlists.
2. **GitHub Repository Settings & Environments:** Exact values of secrets in the `production` GitHub Environment (`PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, `VERCEL_TOKEN`) and whether Required Reviewers / Deployment Branch Protection are enabled on the `production` environment.
3. **Vercel Dashboard (API & Web Projects):** Exact Production vs. Preview environment variables (`PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_*`, `DEFAULT_BUSINESS_DB_KEY`, `NODE_ENV`, `CORS_ORIGIN`), whether Preview deployments accidentally share Production Neon URLs, and whether Neon's Vercel Integration auto-branches PR databases.

---

## 2. Verified Connection Mapping

### 2.1 Environment File Loading Precedence [Verified Fact]

Every Node/NestJS/Prisma entrypoint in this repository uses `dotenv` **without `override: true`**:

```mermaid
flowchart LR
    Shell["1. Exported Shell Env (Highest Priority — Wins Always)"]
    RootEnv["2. Repo Root .env"]
    ApiEnv["3. apps/api/.env (Fallback Only)"]
    Fallback["4. Hardcoded Localhost Fallback (Prisma configs in non-strict NODE_ENV)"]

    Shell --> RootEnv --> ApiEnv --> Fallback
```

- **NestJS API (`apps/api/src/app.module.ts:44`):** `ConfigModule.forRoot({ envFilePath: ["../../.env", ".env"] })`. Exported shell variables win over root `.env`, which wins over `apps/api/.env`.
- **Prisma Configs (`apps/api/prisma/platform.config.ts:7-8`, `apps/api/prisma/business.config.ts:7-8`):** Loads `../../../.env` then `../.env` without `override`. If `NODE_ENV` is unset (defaults to `development`), missing `*_DIRECT_DATABASE_URL` falls back to `localhost:5432/duwunstar_platform_dev` and `localhost:5432/duwunstardev`.
- **Seed & RBAC Sync (`apps/api/src/common/infrastructure/config/seed-config.ts:61-71`, `apps/api/scripts/sync-rbac-catalog.ts:12-15`):** Disables `.env` auto-loading only when `SEED_PROFILE` or `NODE_ENV` is `production` or `uat`.
- **`.gitignore` Status [Verified Fact]:** Root `.env` (`L36`), `.env*.local` (`L35`), `.env.*` (`L73`), and `.neon` (`L86`) are gitignored; only `.env.example` and `.env.*.example` (`L74-L75`) are tracked.

### 2.2 Complete Application, Script, Schema, Test & Workflow Connection Matrix

| Component / Command                                             | File(s)                                                                                            | Env Vars Consumed                                                                                                     | DB Role Expected                                                                    | Current Target (Default Local / CI / Prod)                                                                                                               | Guard Against Prod Mutation?                                                                                                                                                                |
| :-------------------------------------------------------------- | :------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **NestJS API Runtime** (`pnpm dev:api`, Vercel `api/index.mjs`) | `apps/api/src/app.module.ts`, `platform-prisma.service.ts`, `tenant-connection-manager.service.ts` | `PLATFORM_DATABASE_URL`, `DEFAULT_BUSINESS_DB_KEY`, `BUSINESS_DB_URL_<UPPER_DB_KEY>`                                  | `retail_erp_app` (`NOBYPASSRLS`)                                                    | Local: `duwunstar_platform_dev` + `duwunstardev` (`.env`)<br>Prod (Vercel): Neon `-pooler.` `duwunstar_platform` + `duwunstar` [Unverified in Vercel UI] | Runtime role is `NOBYPASSRLS` (good), but no guard stops local `pnpm dev:api` from hitting Neon Prod if `.env.neon.local` is exported.                                                      |
| **Next.js Staff Web Portal** (`apps/web`)                       | `apps/web/**`                                                                                      | `NEXT_PUBLIC_API_BASE_URL` (HTTP only; no direct DB access)                                                           | N/A                                                                                 | Connects only to NestJS API                                                                                                                              | N/A (zero DB drivers)                                                                                                                                                                       |
| **Flutter Customer Mobile App** (`apps/mobile`)                 | `apps/mobile/**`                                                                                   | API Base URL + `TENANT_CODE` (HTTP only; no direct DB access)                                                         | N/A                                                                                 | Connects only to NestJS API                                                                                                                              | N/A (zero DB drivers)                                                                                                                                                                       |
| **Platform Prisma Schema & CLI** (`prisma:migrate:platform`)    | `apps/api/prisma/platform.config.ts`, `prisma/platform/schema.prisma` (`5` migrations)             | `PLATFORM_DIRECT_DATABASE_URL`, `PLATFORM_SHADOW_DATABASE_URL`                                                        | `retail_erp_migrator` (direct, non-`-pooler`)                                       | Local: `duwunstar_platform_dev` + `_shadow`<br>CI: `duwunstar_platform_test`<br>CD Prod: `${{ secrets.PLATFORM_DIRECT_DATABASE_URL }}`                   | **NONE in `platform.config.ts`** (only `cd-production.yml` validates role/direct host/name). Local `prisma migrate reset` or `migrate dev` would target Neon Prod if shell var is exported. |
| **Business Prisma Schema & CLI** (`prisma:migrate:business`)    | `apps/api/prisma/business.config.ts`, `prisma/business/schema.prisma` (`15` migrations)            | `BUSINESS_DIRECT_DATABASE_URL`, `BUSINESS_SHADOW_DATABASE_URL`                                                        | `retail_erp_migrator` (direct, non-`-pooler`)                                       | Local: `duwunstardev` + `_shadow`<br>CI: `duwunstar_test`<br>CD Prod: **Single** `${{ secrets.BUSINESS_DIRECT_DATABASE_URL }}`                           | **NONE in `business.config.ts`**. Also only migrates **one** Business DB per invocation.                                                                                                    |
| **Baseline Seed** (`pnpm --filter @retail-erp/api prisma:seed`) | `apps/api/prisma/seed.ts`, `seed-config.ts`                                                        | `SEED_PROFILE`, `NODE_ENV`, `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, `DEFAULT_BUSINESS_DB_KEY` | `retail_erp_migrator`                                                               | Profile-gated (`dev` / `uat` / `prod`)                                                                                                                   | **Partial (DB-name only):** `dev` requires `/(dev                                                                                                                                           | test)/`; `uat`requires`/uat/`; `prod` rejects non-prod tokens and requires non-placeholder credentials. **Does NOT inspect hostname.** |
| **Dev Demo Seed** (`dev:seed:duwunstar`)                        | `apps/api/scripts/seed-duwunstar-dev-demo.ts`                                                      | `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL` (loads root `.env`)                                    | `retail_erp_migrator`                                                               | Hard-pinned to `current_database() === "duwunstardev"`                                                                                                   | **DB-name only:** refuses any DB not named `duwunstardev`. Safe against Neon Prod `duwunstar`, incompatible with a Neon `dev` branch named `duwunstar`.                                     |
| **Catalog Import** (`dev:import:duwunstar`)                     | `apps/api/scripts/import-duwunstar-products.ts` (`L26`, `L218–L240`)                               | `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL` (loads root `.env`)                                    | `retail_erp_migrator`                                                               | Hard-pinned to `databaseName === "duwunstardev"` & `current_database() === "duwunstardev"`                                                               | **DB-name only:** refuses any DB not named `duwunstardev`. Includes `--reset-dev-data` mode touching immutable triggers.                                                                    |
| **RBAC Catalog Sync** (`rbac:sync`)                             | `apps/api/scripts/sync-rbac-catalog.ts` (`L22–L68`)                                                | `PLATFORM_DATABASE_URL` (fallback `PLATFORM_DIRECT_DATABASE_URL`), `BUSINESS_DB_URL_<KEY>`                            | `retail_erp_app`                                                                    | Queries all active tenants in Platform DB, connects to each `BUSINESS_DB_URL_<KEY>`                                                                      | Skips `.env` auto-load in `prod`/`uat`, **but has no dry-run or prod-confirmation gate**, and silently skips missing `BUSINESS_DB_URL_<KEY>` with exit `0`.                                 |
| **POS Load Benchmark** (`benchmark:pos`)                        | `apps/api/scripts/benchmark-pos-checkout.ts`                                                       | Loads root `.env` (`PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_*`)                                                      | `retail_erp_app`                                                                    | Whatever `.env` / shell points to                                                                                                                        | **NONE.** Mutates DB by creating load-test tenants/transactions with zero host or DB-name check.                                                                                            |
| **Integration & RLS Test Suite** (`test:integration`)           | `apps/api/vitest.integration.config.ts`, `14` files in `apps/api/test/**/*.rls.spec.ts`            | Loads `.env` (`PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_DUWUNSTAR`, `BUSINESS_DB_URL_SHOP_BETA` etc.)                 | `retail_erp_app`                                                                    | **Local:** hits `duwunstar_platform_dev` + `duwunstardev` (via root `.env`)!<br>**CI (`ci-api.yml:148-157`):** ephemeral `postgres:16-alpine` `*_test`   | **NONE.** No check ensuring `*_test` DB name or `localhost`/`127.0.0.1` host. Creates persistent test tenants on every run.                                                                 |
| **Neon Role Bootstrap**                                         | `infrastructure/database/scripts/bootstrap-neon-roles.sh`                                          | `NEON_PLATFORM_ADMIN_URL`, `NEON_BUSINESS_ADMIN_URL`, `RETAIL_ERP_MIGRATOR_PASSWORD`, `RETAIL_ERP_APP_PASSWORD`       | `neondb_owner` (`BYPASSRLS`, direct non-`-pooler`)                                  | Whatever admin URLs are exported                                                                                                                         | Rejects `-pooler.` URLs; verifies `NOBYPASSRLS` & non-`neon_superuser`; **unconditionally runs `ALTER ROLE ... PASSWORD`**.                                                                 |
| **Tenant DB Promotion CLI**                                     | `infrastructure/database/scripts/promote-tenant-db.sh`                                             | `PLATFORM_DIRECT_DATABASE_URL`, `SOURCE_BUSINESS_DIRECT_URL`, `TARGET_BUSINESS_DIRECT_URL`                            | `retail_erp_migrator` (direct non-`-pooler`)                                        | Explicit CLI targets                                                                                                                                     | **Strong:** defaults to `--dry-run`; requires `--execute`; rejects `-pooler.`; checks `NOBYPASSRLS`, `FORCE RLS`, schema parity, and row-count parity.                                      |
| **CI — API**                                                    | `.github/workflows/ci-api.yml`                                                                     | Hardcoded CI `postgres:16-alpine` service (`duwunstar_platform_test`, `duwunstar_test`)                               | `postgres` (init) → `retail_erp_migrator` (migrate/seed) → `retail_erp_app` (tests) | Ephemeral GitHub runner PostgreSQL 16                                                                                                                    | **Safe:** fully isolated ephemeral container; zero Neon secrets referenced.                                                                                                                 |
| **CD — Preview**                                                | `.github/workflows/cd-preview.yml`                                                                 | `VERCEL_PREVIEW_TOKEN` (fallback `VERCEL_TOKEN`), `VERCEL_ORG_ID`, `VERCEL_*_PROJECT_ID`                              | N/A (runs `vercel pull --environment=preview`)                                      | **Vercel Preview env vars [Unverified]**                                                                                                                 | Does NOT run DB migrations. **Risk if Vercel Preview env vars point to Neon Production [Unverified].**                                                                                      |
| **CD — Production**                                             | `.github/workflows/cd-production.yml` (`L33–L126`)                                                 | `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, `VERCEL_TOKEN` (`production` GitHub Env)              | `retail_erp_migrator` (direct non-`-pooler`)                                        | Neon Production (`duwunstar_platform` + **single** Business DB `duwunstar`)                                                                              | Enforces `refs/heads/main`, `environment: production`, non-`-pooler.`, `retail_erp_migrator` user, and non-prod DB-name regex — **but misses all additional Business DB pools!**            |
| **Neon CLI / SDK Config**                                       | `.neon`, root `package.json` (`@neon/config`, `@neon/env`)                                         | Reads `.neon` (`branch: 'production'`)                                                                                | Neon API / CLI auth                                                                 | **Neon `production` branch (`steep-rice-***`)**                                                                                                          | **NONE.** Defaulting `.neon` to `production` makes any future Neon CLI command target production by default.                                                                                |

---

## 3. Production Safety Risks

### 3.1 [P0 Critical] F-01 — Live Neon Production Admin & Migrator Credentials Stored on Local Dev Workstation + `.neon` Pinned to `production`

- **Verified Facts:**
  - `.env.neon.local` exists at the repository root and contains live Neon Production credentials for `ep-quiet-mountain-***` (`duwunstar_platform` and `duwunstar`), including **`NEON_PLATFORM_ADMIN_URL` and `NEON_BUSINESS_ADMIN_URL` (`neondb_owner`, `BYPASSRLS`)**, `retail_erp_migrator` direct URLs, and `retail_erp_app` `-pooler` URLs.
  - `.neon` exists at the repository root and sets `branch: 'production'` for project `steep-rice-***`.
  - Root `package.json` (`L47–L48`) installs `@neon/config` and `@neon/env`, which resolve project/branch context from `.neon`.
- **Failure Scenario (Accidental Production Mutation):**
  1. Developer runs `set -a; source .env.neon.local; set +a` (or temporarily copies `.env.neon.local` to `.env`) to inspect or debug something on Neon.
  2. In that same terminal (where shell env vars override `.env` per `dotenv` precedence), developer runs `pnpm --filter @retail-erp/api test:integration`, `pnpm dev:api`, `prisma migrate dev`, or `prisma migrate reset`.
  3. Because none of those tools reject `*.neon.tech` or `duwunstar`/`duwunstar_platform`, **the command immediately executes against live Neon Production** — either polluting production with `140+` test tenants or dropping/resetting production tables via `retail_erp_migrator`!
  4. Furthermore, keeping `neondb_owner` (`BYPASSRLS`) credentials on a daily development laptop violates least-privilege hygiene (`AGENTS.md` §1, `.agents/rules/database.md` #6).
- **Required Mitigation (Do Not Execute Yet):**
  - Immediately move `.env.neon.local` out of the repo workspace into an encrypted password manager (e.g., 1Password / macOS Keychain / Apple Passwords) and delete `.env.neon.local` from disk (or replace it strictly with Neon **`dev` branch** credentials only).
  - Switch `.neon` from `branch: 'production'` to `branch: 'dev'` (once the `dev` branch exists).
  - Never store `neondb_owner` credentials in any local `.env*` file; retrieve them interactively from a password manager only during audited role-bootstrap maintenance windows.

### 3.2 [P0 Critical] F-02 — Zero Production-Target Guard on Integration Tests, `benchmark:pos`, and Prisma CLI Configs

- **Verified Facts:**
  - `apps/api/vitest.integration.config.ts` and all `14` `apps/api/test/**/*.rls.spec.ts` files load `.env` directly without checking whether `PLATFORM_DATABASE_URL` or `BUSINESS_DB_URL_*` points to a local/test database.
  - Proof of impact is already visible locally: `duwunstar_platform_dev` currently contains **`140+` stale RLS test tenants** (`M2-*`, `M3-*`, `M5-*`, `P4-*`, etc.) because local `test:integration` ran against local DEV (`duwunstar_platform_dev` / `duwunstardev`) instead of `duwunstar_platform_test` / `duwunstar_test`.
  - `apps/api/scripts/benchmark-pos-checkout.ts` loads `.env` and runs write-heavy POS checkout loops without validating DB host or DB name.
  - `apps/api/prisma/platform.config.ts` (`L14–L37`) and `apps/api/prisma/business.config.ts` (`L14–L37`) accept any `PLATFORM_DIRECT_DATABASE_URL` / `BUSINESS_DIRECT_DATABASE_URL` when `NODE_ENV` is unset (`development`). Running `npx prisma migrate reset` or `prisma migrate dev` while Neon Production URLs are in the shell will mutate or wipe Neon Production.
- **Required Mitigation:**
  - Add a shared safety preflight helper (e.g., `assertTestDatabaseTarget()` in `apps/api/test/helpers/`) executed in Vitest `globalSetup` that **fails hard** unless:
    1. Host is `localhost` / `127.0.0.1` (or an explicit `ALLOW_REMOTE_TEST_DB=true` + non-prod Neon `dev` endpoint allowlist), AND
    2. Database names end with `_test` (e.g., `duwunstar_platform_test` and `duwunstar_test`), AND
    3. `NODE_ENV !== "production"`.
  - Add an identical guard to `benchmark-pos-checkout.ts`.
  - Add a guard in `apps/api/prisma/{platform,business}.config.ts`: if `process.argv` includes destructive/dev commands (`reset`, `dev`, `push`) and the URL host contains `.neon.tech` or DB name lacks `dev`/`test`/`uat` (or matches a configured `PROD_NEON_ENDPOINT_HOST` deny-pattern), abort immediately unless `NODE_ENV=production` is **not** using `reset`/`dev`/`push`.

### 3.3 [P0 Critical] F-03 — `cd-production.yml` Migrates Only One Business DB (Breaks Multi-Pool SaaS)

- **Verified Fact:** `.github/workflows/cd-production.yml` (`L79–L121`) validates and runs `pnpm --filter @retail-erp/api run prisma:migrate:deploy` using exactly one `BUSINESS_DIRECT_DATABASE_URL` secret.
- **Impact:** Once `duwunstar_pool_01` (and future `duwunstar_pool_02` or dedicated shop DBs) exist in Production, deploying a Prisma migration via `cd-production.yml` updates `duwunstar_platform` and `duwunstar` ONLY, leaving `duwunstar_pool_01` behind. Every tenant on `pool_01` will fail with `500` PostgreSQL missing-column/relation errors the moment Vercel deploys the updated API build.
- **Details & Remediation:** Covered thoroughly in Section 7.

### 3.4 [P1 High] F-04 — DB-Name-Only Safety Guards Collide with Neon Branching Semantics

- **Verified Facts:**
  - `apps/api/src/common/infrastructure/config/seed-config.ts` (`L41–L45`) guards `dev` (`/(dev|test)/i`), `uat` (`/uat/i`), and `prod` (rejects `dev|uat|test|shadow|staging|demo|local`) strictly by **PostgreSQL database name**.
  - `apps/api/scripts/seed-duwunstar-dev-demo.ts` and `apps/api/scripts/import-duwunstar-products.ts` (`L26`, `L219`, `L238`) hardcode `TARGET_DB_NAME = "duwunstardev"`.
  - `cd-production.yml` (`L91`, `L108`) validates Production DB safety strictly via DB name regex (`nonProdPattern`).
- **Why This Matters on Neon:** When you create a Neon branch `dev` or `uat` from `production`, PostgreSQL inside that branch inherits the exact database names `duwunstar_platform` and `duwunstar`. Only the Neon endpoint hostname (`ep-<branch-id>.ap-southeast-1.aws.neon.tech`) changes!
  - If you leave the Neon `dev` branch databases named `duwunstar_platform` / `duwunstar`, human operators cannot tell at a glance whether a URL ending in `/duwunstar` is `dev` or `production`, `SEED_PROFILE=dev` will refuse to run, and `cd-production.yml` would NOT reject a Neon `dev`/`uat` URL if accidentally pasted into the `production` secret!
  - Conversely, if you rename databases inside Neon `dev`/`uat` branches (`duwunstar_platform_dev`, `duwunstardev`, `duwunstar_pool_01_dev`), both human clarity and existing DB-name guards align cleanly (see Section 4).

### 3.5 [P1 High / Unverified] Vercel Preview Deployment Database Isolation

- **Unverified / Assumption:** `.github/workflows/cd-preview.yml` (`L97`) pulls `preview` environment variables from Vercel. If Vercel's Preview environment currently shares the same `PLATFORM_DATABASE_URL` / `BUSINESS_DB_URL_DUWUNSTAR` as Vercel Production (a common solo-developer setup when starting with one Neon branch), any PR Preview deployment can read/write live Neon Production data!
- **Action:** Verify in Vercel Dashboard immediately that **Preview** environment variables NEVER point to the Neon `production` endpoint; point Vercel Preview to Neon `uat` (or a dedicated Neon preview branch).

---

## 4. Recommended Neon Branch Strategy

### 4.1 How Neon Branch Data Inheritance Works

Neon uses **copy-on-write (CoW) storage branching**:

1. Creating a child branch from `production` instantaneously snapshots the exact PostgreSQL storage state at that LSN — including **all databases (`duwunstar_platform`, `duwunstar`, future `duwunstar_pool_01`), all roles, all schemas, all migrations, AND 100% of live production rows** (customer phone numbers, passcodes/hashes, staff emails, passwords, sales invoices, cash ledger, supplier prices, and PII).
2. Writes on a child branch diverge cleanly via copy-on-write and **cannot mutate parent (`production`) storage**.
3. **Critical Caveat:** A branch created from `production` **inherits real production PII/financial data** immediately and **retains the parent's database names** (`duwunstar_platform`, `duwunstar`). Resetting a branch from parent re-copies live production data again.
4. **Role & Password Inheritance:** Roles (`retail_erp_app`, `retail_erp_migrator`, `neondb_owner`) and their **password hashes** are copied verbatim into the child branch! If you don't rotate passwords on `dev`/`uat` branches, your `dev` credentials have identical passwords to `production` (differing only by hostname) — a major blast-radius risk.

### 4.2 Recommended 3-Branch Architecture (`production`, `uat`, `dev`)

```mermaid
flowchart TD
    Root["Clean Schema-Only Baseline Branch (or Neon 'production' marked PROTECTED)"]
    Prod["Branch: production [PROTECTED + IP/Role Locked]\nDBs: duwunstar_platform, duwunstar, duwunstar_pool_01\nUsed ONLY by: Vercel Production + cd-production.yml"]
    Uat["Branch: uat [Independent Credentials]\nDBs: duwunstar_platform_uat, duwunstaruat, duwunstar_pool_01_uat\nUsed ONLY by: Vercel Preview / Pre-Release QA"]
    Dev["Branch: dev [Independent Credentials, Local .neon Default]\nDBs: duwunstar_platform_dev, duwunstardev, duwunstar_pool_01_dev\nUsed ONLY by: Remote Dev Experiments (Primary dev stays on Local PG)"]
    Local["Local Workstation PostgreSQL (Docker PG 16/18)\nDEV: duwunstar_platform_dev, duwunstardev, duwunstar_pool_01_dev\nTEST: duwunstar_platform_test, duwunstar_test, duwunstar_pool_01_test"]

    Root -. "Initial schema parity (zero prod PII)" .-> Uat
    Root -. "Initial schema parity (zero prod PII)" .-> Dev
    Prod -. "Optional future anonymized snapshot pipeline ONLY" .-> Uat
    Local -. "Daily coding & Vitest RLS tests (offline, fast, zero prod risk)" .-> Dev
```

#### Branch Rules & Naming Standard

| Environment            | Neon Branch                 | Protected Branch?                                                    | Database Names Inside Branch                                       | Credentials                                                                                                             | Allowed Consumers                                                                                         |
| :--------------------- | :-------------------------- | :------------------------------------------------------------------- | :----------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------- |
| **Neon PRODUCTION**    | `production` (default/main) | **YES (Protected)** — blocks accidental delete/reset in Neon Console | `duwunstar_platform`, `duwunstar`, `duwunstar_pool_01`             | Prod-only rotated passwords stored **only** in GitHub `production` Env + Vercel Production + encrypted password manager | Vercel Production (`retail_erp_app` `-pooler`), `cd-production.yml` (`retail_erp_migrator` direct)        |
| **Neon UAT / Preview** | `uat`                       | Recommended (or manual reset only)                                   | `duwunstar_platform_uat`, `duwunstaruat`, `duwunstar_pool_01_uat`  | **Distinct UAT passwords** (never shared with Prod)                                                                     | Vercel Preview (`retail_erp_app` `-pooler`), pre-release migration dry-runs                               |
| **Neon DEV**           | `dev`                       | No (resettable)                                                      | `duwunstar_platform_dev`, `duwunstardev`, `duwunstar_pool_01_dev`  | **Distinct DEV passwords** (never shared with Prod or UAT)                                                              | `.neon` default branch; optional cloud dev testing (daily dev/RLS tests should stay on Local PostgreSQL!) |
| **Local DEV / TEST**   | Localhost (Docker)          | N/A                                                                  | DEV: `*_dev` / `duwunstardev`<br>TEST: `*_test` / `duwunstar_test` | Local-only dev passwords                                                                                                | `pnpm dev:api`, `prisma migrate dev`, `pnpm test:integration`                                             |

> **Why Rename DBs Inside `dev` and `uat` Branches?**
> Because Neon allows creating fresh empty databases (or renaming/recreating them) inside any branch, naming databases `duwunstar_platform_dev` / `duwunstardev` / `duwunstar_pool_01_dev` on the `dev` branch and `*_uat` on the `uat` branch gives **defense-in-depth**:
>
> 1. Every existing safety guard (`seed-config.ts`, `cd-production.yml`, `seed-duwunstar-dev-demo.ts`, `import-duwunstar-products.ts`) works out of the box with zero weakened regexes.
> 2. Every connection string visually broadcasts its environment both in the endpoint host AND in the database path.
> 3. **Never delete or mutate `duwunstar_platform` / `duwunstar` on `production`** — only recreate clean empty `*_dev` / `*_uat` databases on the `dev` and `uat` branches (and drop the inherited prod-named copies inside those child branches once `*_dev` / `*_uat` are bootstrapped and verified).

### 4.3 Safe Strategy for Anonymized / Synthetic Development & UAT Data

**Strict Policy:** Never keep unmasked production data inside `dev` or `uat` branches.

For a solo developer operating a Retail ERP, the safest and lowest-maintenance data strategy has **two tiers**:

1. **Tier 1 — Clean Synthetic Seed (Default for `dev` and `uat`, Recommended Now):**
   - Do **not** populate `dev` or `uat` with copied production customer/sales data.
   - Instead, inside the `dev` and `uat` branches:
     1. Create empty databases (`duwunstar_platform_dev`, `duwunstardev`, `duwunstar_pool_01_dev` on `dev`; `*_uat` on `uat`).
     2. Drop the inherited production-named databases (`duwunstar_platform`, `duwunstar`) **on the child branch only** (double-checking branch ID first!), or create a **schema-only Neon branch** (`neon branches create --schema-only` / Neon Console "Schema only" option — Neon natively supports schema-only branching that copies schema structure with **zero data rows**!).
     3. Immediately rotate `retail_erp_app` and `retail_erp_migrator` passwords on the child branch so they do NOT match production.
     4. Run `prisma:migrate:deploy` against all DBs in the branch.
     5. Seed clean synthetic data using `SEED_PROFILE=dev` + `dev:import:duwunstar` (public product catalog) + `dev:seed:duwunstar` (synthetic demo transactions) + 2–3 synthetic pooled test tenants on `duwunstar_pool_01_dev`.
   - **Bonus:** Neon's native **Schema-Only Branching** guarantees **zero production PII ever touches `dev` or `uat` storage**, even transiently!
2. **Tier 2 — Approved Anonymized Snapshot Pipeline (Only When Production-Scale Query Tuning Is Needed Later):**
   - If you later need realistic row volumes in `uat` for query-plan or scale debugging, **never** query live prod directly from dev tools. Instead:
     1. Spawn a short-lived ephemeral Neon branch from `production` (`anon-staging-<date>`).
     2. Run a deterministic, version-controlled SQL anonymization script inside that ephemeral branch **before** granting any developer/preview access:
        - Scrub `platform.users` (`email` → `user_<id>@example.invalid`, `full_name` → synthetic, `phone` → `NULL`, reset `password_hash`, clear `mfa_secret_encrypted`, truncate `sessions` / `refresh_tokens` / `pos_pin_sessions`).
        - Scrub `business.customers` (`name`, `phone`, `email`, `address`, `notes`), `business.customer_users` (passcodes, tokens), `business.suppliers` (contact phone/email/address), `business.audit_logs` (`ip_address`, `new_values`/`old_values` PII), `business.print_logs`, and `business.attachments` (storage keys/URLs).
        - Preserve non-PII row cardinality, product SKU distributions, index statistics, and numeric distributions.
     3. Verify zero real emails/phones remain via an automated assertion query.
     4. Promote/snapshot to `uat` and delete the ephemeral branch.

---

## 5. Current Multi-Tenant Architecture Assessment

### 5.1 Architectural Verification Against Core Invariants

| Component                                         | File(s) Verified                                                                                                                  | Assessment                     | Verified Details                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------- | :----------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Platform Tenant Registry**                      | `apps/api/prisma/platform/schema.prisma`, live Neon & local DBs                                                                   | **Strong**                     | `10` tables in `platform` schema (`tenants`, `tenant_databases`, `users`, `tenant_memberships`, `subscriptions`, `subscription_plans`, `sessions`, `pos_pin_sessions`, `platform_audit_logs`, etc.). Enforces unique `domain_code`, `slug`, and 1:1 `tenant_databases.tenant_id`.                                                                                                                 |
| **`db_key` Resolution & Security**                | `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts` (`L21`, `L59–L77`)                             | **Strong**                     | Strict regex `^[a-z][a-z0-9_]{1,63}$`. Maps `dbKey` exclusively to `process.env["BUSINESS_DB_URL_" + dbKey.toUpperCase()]`. Never constructs DB names or URLs from client input. Redacts credentials in readiness error logs (`L172`).                                                                                                                                                            |
| **Business DB Routing & Route Cache**             | `tenant-connection-manager.service.ts` (`L22–L26`, `L79–L159`, `L215–L260`)                                                       | **Strong**                     | Resolves `tenantId → dbKey` via Platform DB, checks `status ∈ {ACTIVE, TRIAL, PAST_DUE}`, `!isArchivedWorkspace`, and `database.status === "ACTIVE"` (rejects `READ_ONLY` / `MIGRATING` during promotion!). `30s` TTL LRU cache (`MAX_ROUTE_CACHE_ENTRIES = 2_000`); idle pool eviction (`10m` idle or `MAX_ACTIVE_TENANT_POOLS = 32`), pinned never to evict `defaultDbKey`.                     |
| **RLS & `FORCE ROW LEVEL SECURITY`**              | Live SQL on Neon Production (`duwunstar`) & Local (`duwunstardev`), `0012_rls_backfill_hardening`, `promote-tenant-db.sh:298-330` | **Strong**                     | **Verified `68/68` tables** in `business` have both `relrowsecurity = true` and `relforcerowsecurity = true`. Zero `business` tables lack `tenant_id`. Composite `(tenant_id, id)` FKs prevent cross-tenant joins.                                                                                                                                                                                |
| **Transaction-Scoped RLS Binding (`UnitOfWork`)** | `apps/api/src/common/infrastructure/database/unit-of-work.service.ts` (`L39–L90`, `L127–L135`)                                    | **Strong**                     | Every Business DB operation executes inside `businessClient.$transaction(...)`, sets transaction-local (`is_local = true`) `app.current_tenant_id`, `app.actor_type`, `app.current_customer_id`, `lock_timeout` (`5000ms`), and `statement_timeout` (`20000ms`), then runs inside `AsyncLocalStorage`. Fails closed (`L129–L133`) if called outside `runInTenantTransaction`.                     |
| **Runtime Database Roles**                        | Live SQL on Neon Production + `bootstrap-neon-roles.sh`                                                                           | **Strong (with 1 gap)**        | Verified `retail_erp_app` has `rolsuper = false`, `rolbypassrls = false`, and does not belong to `neon_superuser`. `REVOKE ALL ON SCHEMA public FROM PUBLIC` confirmed (app role cannot access `public._prisma_migrations`). **Gap (F-10):** `idle_in_transaction_session_timeout` is not set at the PostgreSQL role level for `-pooler` connections.                                             |
| **Prisma & `pg.Pool` Management**                 | `pg-pool.config.ts` (`L17–L98`), `tenant-connection-manager.service.ts` (`L183–L207`)                                             | **Good (with sizing caveats)** | Serverless auto-detection (`VERCEL=1`) caps default pool `max` at `5`, sets `idleTimeoutMillis = 10_000`, `connectionTimeoutMillis = 5_000`, and `allowExitOnIdle = true`. Strips startup `options` on `-pooler.` / `pgbouncer=true` URLs. Instruments slow queries (`>100ms`) safely without parameter logging.                                                                                  |
| **Tenant Promotion & Routing Mutation**           | `infrastructure/database/scripts/promote-tenant-db.sh` (`L1–L350+`), `ADR-0022`, `PATCH /api/v1/platform/tenants/:id/database`    | **Strong**                     | Repeatable CLI with `--dry-run` default, FK topological ordering (Kahn's algorithm + recursive CTEs for self-referential FKs), `READ_ONLY` drain (`35s > 30s` route cache TTL), zero `session_replication_role = 'replica'` (Neon `NOSUPERUSER`-compatible!), row-count parity verification, and atomic Platform DB cutover.                                                                      |
| **Cross-DB Provisioning Atomicity**               | `apps/api/src/modules/platform/infrastructure/prisma-platform.repository.ts` (`L175–L502`)                                        | **Good (with 1 P1 gap)**       | Implements explicit compensating rollback (`L466–L481`) deleting Platform rows if Business DB bootstrap fails. **Gap (F-06):** `dbKey` is hardcoded to `DEFAULT_BUSINESS_DB_KEY ?? "duwunstar"` instead of accepting an optional `dbKey` in `CreatePlatformTenantDto`. Minor edge case: if compensating rollback itself fails on network drop, manual cleanup of orphaned Platform row is needed. |

### 5.2 Target Multi-Tenant Capability Verification Matrix

| Target SaaS Scenario                                             | Supported Today?                                       | What Works Now                                                                                                                                                                     | Remaining Gaps / Blockers                                                                                                                                                                                                                                                                                                   |
| :--------------------------------------------------------------- | :----------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1. Existing Dedicated Tenant DB (`duwunstar`)**                | **YES — Verified in Prod**                             | Active in Neon Production (`db_key = 'duwunstar'`), `68/68` `FORCE RLS`, routed via `BUSINESS_DB_URL_DUWUNSTAR`.                                                                   | Keep `BUSINESS_DB_URL_DUWUNSTAR` configured permanently even after `DEFAULT_BUSINESS_DB_KEY` switches to `pool_01`.                                                                                                                                                                                                         |
| **2. New Pooled Business DB (`duwunstar_pool_01`)**              | **PARTIALLY (Blocked by F-03, F-06, F-08, F-09)**      | Runtime routing (`BUSINESS_DB_URL_POOL_01`), `68/68` `FORCE RLS`, per-tenant cache/rate-limiting, and `PlatformService` bootstrap all support multiple tenants in one DB natively. | **Blockers before go-live:** (a) `cd-production.yml` only migrates 1 Business DB (`F-03`); (b) `bootstrap-neon-roles.sh` risks overwriting live role passwords (`F-08`); (c) `checkReadiness()` / `env.validation.ts` only validate `DEFAULT_BUSINESS_DB_KEY` (`F-09`); (d) no single-tenant PITR restore runbook (`F-05`). |
| **3. Multiple Pooled Business DBs (`pool_01`, `pool_02`, …)**    | **PARTIALLY (Same blockers + F-06)**                   | `TenantConnectionManager` supports up to `MAX_ACTIVE_TENANT_POOLS` (`default 32`) concurrent `BUSINESS_DB_URL_<KEY>` pools with LRU eviction and per-pool metrics.                 | Needs: (a) multi-DB migration runner in CI/CD (`F-03`), (b) optional `dbKey` parameter on `POST /api/v1/platform/tenants` (`F-06`) so onboarding can target `pool_02` without switching global default or to place enterprise tenants directly on dedicated DBs, (c) `rbac:sync --strict` (`F-13`).                         |
| **4. Future Dedicated DB Promotion (`pool_01` → `shop_<slug>`)** | **YES (Tooling Built; Needs Multi-DB CD + Rehearsal)** | `promote-tenant-db.sh` + `PATCH /api/v1/platform/tenants/:id/database` + `ADR-0022` are implemented.                                                                               | Must run an end-to-end promotion dry-run + live rehearsal on `uat` branch before ever promoting a paying customer; new dedicated DB must also be registered in the multi-DB migration manifest (`F-03`).                                                                                                                    |

---

## 6. `duwunstar_pool_01` Readiness Checklist

> **Reminder:** Do **NOT** execute any item below until Phase 0 (Production Safety Lockdown) and Phase 2 (Multi-DB Migration Automation) are complete. Provision and test `duwunstar_pool_01_dev` (on `dev`) and `duwunstar_pool_01_uat` (on `uat`) **before** touching `production`.

### 6.1 Required Database & Role Configuration

- [ ] **Create Database on Target Branch:** Create `duwunstar_pool_01` (Prod) / `duwunstar_pool_01_uat` (UAT) / `duwunstar_pool_01_dev` (DEV) inside the respective Neon branch (owned by `neondb_owner`, UTF8 encoding).
- [ ] **Safe Business-DB-Only Role & Schema Grants (Fix F-08 first!):** Do **NOT** re-run the current `bootstrap-neon-roles.sh` blindly (it forces `ALTER ROLE ... PASSWORD` on cluster-wide roles). Instead, run a Business-DB-only bootstrap mode/script against the new DB's direct admin URL (`neondb_owner`) that:
  - Asserts `retail_erp_migrator` and `retail_erp_app` already exist and does **NOT** alter their passwords.
  - Runs `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout = '30s';` (fixes **F-10** cluster-wide for PgBouncer sessions) and verifies `timezone = 'UTC'`.
  - Grants `CONNECT, CREATE ON DATABASE duwunstar_pool_01 TO retail_erp_migrator`.
  - Grants `CONNECT ON DATABASE duwunstar_pool_01 TO retail_erp_app`.
  - Runs `CREATE SCHEMA IF NOT EXISTS business AUTHORIZATION retail_erp_migrator;`.
  - Grants `USAGE ON SCHEMA business TO retail_erp_app`.
  - Runs `REVOKE ALL ON SCHEMA public FROM PUBLIC; GRANT USAGE, CREATE ON SCHEMA public TO retail_erp_migrator;`.
  - Sets `ALTER DEFAULT PRIVILEGES FOR ROLE retail_erp_migrator IN SCHEMA business GRANT SELECT, INSERT, UPDATE, DELETE ON TABLES TO retail_erp_app;` and `GRANT USAGE, SELECT ON SEQUENCES TO retail_erp_app;`.
  - Verifies invariants: `retail_erp_app` has `rolsuper = false`, `rolbypassrls = false`, and is NOT a member of `neon_superuser`.

### 6.2 Required Schema Migrations

- [ ] **Apply All 15 Business Migrations:** Run `prisma migrate deploy --config prisma/business.config.ts` with `BUSINESS_DIRECT_DATABASE_URL` pointing to the **direct (non-`-pooler`)** `retail_erp_migrator` endpoint for `duwunstar_pool_01`.
- [ ] **Verify Migration Parity:** Confirm `_prisma_migrations` inside `duwunstar_pool_01` matches `duwunstar` (`15/15` applied, zero failed/rolled-back rows, identical checksums).
- [ ] **Register in Multi-DB Migration Manifest (F-03):** Add `pool_01` to the Production CD migration target list so every future PR migration automatically applies to `duwunstar` AND `duwunstar_pool_01`.

### 6.3 Required RLS Verification

- [ ] **Table-Level `FORCE RLS` Check:** Run read-only SQL against `duwunstar_pool_01` asserting:
  - `COUNT(*) = 68` tables in schema `business` (`relkind = 'r'`).
  - `0` tables where `NOT relrowsecurity OR NOT relforcerowsecurity`.
  - `0` tables missing a `tenant_id` column.
  - `0` tables missing at least one RLS policy in `pg_policies`.
- [ ] **Cross-Tenant Smoke Test (on `dev`/`uat` `pool_01`):** Seed two synthetic tenants (`TENANT_A`, `TENANT_B`) into `duwunstar_pool_01_uat` and verify as `retail_erp_app` that:
  - Querying without `app.current_tenant_id` returns `0` rows (fail-closed).
  - Querying with `TENANT_A`'s context returns zero rows from `TENANT_B`.
  - Cross-tenant composite FK insert `(tenant_a, tenant_b_branch_id)` is rejected by PostgreSQL.

### 6.4 Required Environment Variables

| Environment Variable                     | Where Configured                | Role & Endpoint Type                                                  | Notes                                                                                                        |
| :--------------------------------------- | :------------------------------ | :-------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------- |
| `PLATFORM_DATABASE_URL`                  | Vercel API (Prod/Preview)       | `retail_erp_app`, Neon `-pooler.` (`sslmode=verify-full` recommended) | Unchanged (`duwunstar_platform`)                                                                             |
| `BUSINESS_DB_URL_DUWUNSTAR`              | Vercel API (Prod/Preview)       | `retail_erp_app`, Neon `-pooler.`                                     | **MUST REMAIN SET** so flagship `DUWUNSTAR` continues routing to dedicated `duwunstar`.                      |
| `BUSINESS_DB_URL_POOL_01`                | Vercel API (Prod/Preview)       | `retail_erp_app`, Neon `-pooler.`                                     | **NEW** — points to `duwunstar_pool_01`.                                                                     |
| `DEFAULT_BUSINESS_DB_KEY`                | Vercel API (Prod/Preview)       | N/A                                                                   | Switch from `duwunstar` → `pool_01` **only after** `BUSINESS_DB_URL_POOL_01` is deployed & verified healthy! |
| `PLATFORM_DIRECT_DATABASE_URL`           | GitHub `production` Env Secrets | `retail_erp_migrator`, direct (non-`-pooler.`)                        | Unchanged (`duwunstar_platform`)                                                                             |
| `BUSINESS_DIRECT_DATABASE_URL_DUWUNSTAR` | GitHub `production` Env Secrets | `retail_erp_migrator`, direct (non-`-pooler.`)                        | Explicit per-DB migrator secret (replaces ambiguous single `BUSINESS_DIRECT_DATABASE_URL`)                   |
| `BUSINESS_DIRECT_DATABASE_URL_POOL_01`   | GitHub `production` Env Secrets | `retail_erp_migrator`, direct (non-`-pooler.`)                        | **NEW** — migrated automatically by updated `cd-production.yml`.                                             |

### 6.5 Connection Pooling Requirements (Vercel Serverless + Neon PgBouncer)

- **Runtime Endpoint Requirement:** All `BUSINESS_DB_URL_*` and `PLATFORM_DATABASE_URL` runtime variables MUST use Neon's **`-pooler.`** (PgBouncer transaction pooling) hostname.
- **Transaction-Mode Compatibility Verified:** `PrismaUnitOfWork` uses `set_config(..., true)` (transaction-local GUCs), which is **100% compatible with PgBouncer transaction pooling** (unlike session-level `SET`, which leaks across pooled tenants).
- **Per-Instance Pool Sizing Math:**
  - `pg-pool.config.ts` (`L17`, `L53–L61`) sets `max = 5` per pool when `VERCEL=1`.
  - With `1` Platform DB + `2` Business DBs (`duwunstar`, `pool_01`), each warm Vercel API instance can hold up to `3 × 5 = 15` client connections to Neon PgBouncer (`10,000` max client connections on Neon PgBouncer; server-side Postgres connections depend on Neon compute size — e.g., `0.25 CU ≈ 104`, `1 CU ≈ 419`, `2 CU ≈ 839`).
  - **Recommended Env Controls on Vercel API:** Explicitly set `DB_POOL_MAX=3` (or `5`), `PLATFORM_DB_POOL_MAX=3`, `MAX_ACTIVE_TENANT_POOLS=16` (raise only when pool count approaches 16), and verify Neon `production` autoscaling max CU ≥ `1–2 CU` before onboarding >20 concurrent shops.
- **Role-Level Timeout:** Ensure `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout = '30s';` is applied because `pg-pool.config.ts` cannot pass startup `-c` flags through `-pooler.`.

### 6.6 Tenant Bootstrap Process onto `duwunstar_pool_01`

1. Confirm `BUSINESS_DB_URL_POOL_01` is live in Vercel Production and `/api/v1/health/ready` checks **both** `duwunstar` and `pool_01` (after fixing **F-09**).
2. Confirm `DEFAULT_BUSINESS_DB_KEY=pool_01` (or pass explicit `dbKey: "pool_01"` once **F-06** is implemented) while keeping `BUSINESS_DB_URL_DUWUNSTAR` active.
3. Provision new SMB tenant via Platform Super-Admin endpoint `POST /api/v1/platform/tenants` (creates `platform.tenants`, `platform.tenant_databases` with `db_key = 'pool_01'` and `database_name = 'duwunstar_pool_01'`, owner `platform.users`, `tenant_memberships`, `subscriptions`, then bootstraps `MAIN` branch, `MAIN-DRAWER`, RBAC permissions/roles, default settings, yearly number sequences, default units, `WALK-IN` customer, and `TENANT_BOOTSTRAPPED` audit log inside `duwunstar_pool_01` under `SYSTEM` RLS transaction).
4. If Business DB bootstrap fails, `createTenantAtomic` (`prisma-platform.repository.ts:466-481`) automatically compensates by deleting the newly created Platform records and invalidating the tenant route cache.
5. Verify login with the new tenant's `domainCode` and confirm via `GET /api/v1/platform/tenants` that `DUWUNSTAR` still points to `db_key = 'duwunstar'` while the new tenant points to `db_key = 'pool_01'`.

### 6.7 Pool 01 Migration & Rollback Procedures

- **Forward Migration Procedure (Every Release):**
  1. Follow **expand-and-contract** backward-compatible migrations (never drop/rename columns used by the currently running API build in the same deploy).
  2. Snapshot / record pre-deploy Neon LSN / timestamp before `cd-production.yml` runs.
  3. Apply `prisma:migrate:platform` once to `duwunstar_platform`.
  4. Loop `prisma:migrate:business` across **every** active Business DB (`duwunstar`, `duwunstar_pool_01`, and any future `pool_*` / `shop_*`), failing the release immediately if any DB fails migration.
  5. Deploy Vercel API (`deploy-api-production`) and verify `/api/v1/health/ready`.
  6. Run `rbac:sync` (with `--strict` flag once implemented) covering all active `BUSINESS_DB_URL_*`.
- **Rollback Procedure:**
  - **Code-only rollback (Safe & Instant):** If migrations are expand-only, revert Vercel Production alias to the previous deployment — zero DB restore needed.
  - **Failed migration on 1 of N Business DBs (Partial Apply):** Do **NOT** deploy new API code; inspect `_prisma_migrations` on the failed DB, resolve the migration lock/error, re-run `prisma migrate deploy` (idempotent on already-migrated DBs), or restore the affected branch from pre-deploy Neon snapshot/PITR if a destructive statement ran.
  - **Pool 01 Onboarding Rollback (Zero Paying Tenants Yet):** If an issue appears during initial `pool_01` activation before real tenants are onboarded, flip `DEFAULT_BUSINESS_DB_KEY` back to `duwunstar` (or pause tenant onboarding), leaving `DUWUNSTAR` completely unaffected.

---

## 7. Migration & Backup Safety Audit

### 7.1 Multi-Pool & Dedicated DB Migration Coverage

| Check                                                                                                         | Status                 | Verified Evidence                                                                                                               |
| :------------------------------------------------------------------------------------------------------------ | :--------------------- | :------------------------------------------------------------------------------------------------------------------------------ |
| Does `cd-production.yml` migrate `duwunstar_platform`?                                                        | **YES**                | `.github/workflows/cd-production.yml:83,121`                                                                                    |
| Does `cd-production.yml` migrate flagship `duwunstar`?                                                        | **YES**                | `.github/workflows/cd-production.yml:84,121`                                                                                    |
| Does `cd-production.yml` migrate `duwunstar_pool_01` or additional pools/dedicated DBs?                       | **NO (P0 Gap — F-03)** | `cd-production.yml` reads only **one** `BUSINESS_DIRECT_DATABASE_URL` secret and runs `prisma:migrate:deploy` once.             |
| Does `cd-production.yml` verify `platform.tenant_databases` distinct active `db_key`s match migrated targets? | **NO (P1 Gap)**        | No pre-deploy parity check ensures every `ACTIVE` `db_key` in `platform.tenant_databases` is included in the CD migration list! |

**Recommended Multi-DB Migration Design for a Solo Developer:**

1. Create a lightweight script `infrastructure/database/scripts/migrate-all-business-dbs.mjs` (or `.sh`) invoked by `cd-production.yml`.
2. Step A: Validate & migrate `PLATFORM_DIRECT_DATABASE_URL` (`prisma:migrate:platform`).
3. Step B: Query `SELECT DISTINCT db_key, database_name FROM platform.tenant_databases WHERE status IN ('ACTIVE', 'READ_ONLY')` from `duwunstar_platform` **plus** any explicitly configured pre-warmed pool keys (`MIGRATION_REQUIRED_BUSINESS_DB_KEYS`, e.g., `duwunstar,pool_01`).
4. Step C: Assert that for **every** required `db_key`, a matching `BUSINESS_DIRECT_DATABASE_URL_<UPPER_DB_KEY>` secret exists, uses `retail_erp_migrator`, is non-`-pooler.`, and passes non-prod DB-name validation. **Fail fast before mutating anything** if even one active DB's secret is missing!
5. Step D: Run `prisma migrate deploy --config prisma/business.config.ts` sequentially (or bounded parallel) for each DB, logging migration status per `db_key`, and post-check `68/68` `FORCE RLS` + `NOBYPASSRLS` invariants on each DB.

### 7.2 Backup Automation, Encryption & Restore Testing

| Requirement                                          | Current State                                    | Verified Evidence / Gap                                                                                                                                                                                                                                                                                                                                                                                                                       |
| :--------------------------------------------------- | :----------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Neon Managed PITR (WAL History)**                  | **Partially Available [Unverified Plan Window]** | Neon provides built-in WAL-based branch PITR automatically, **but the actual retention window (6h Free vs. 7d Launch vs. 30d Scale) is unverified** in Neon Console. 6 hours (Free tier) is **unsafe for production ERP accounting data**.                                                                                                                                                                                                    |
| **Automated Off-Provider Encrypted Logical Backups** | **MISSING (P1 — F-05)**                          | `infrastructure/database/README.md` and `infrastructure/deployment/README.md` describe daily encrypted backups + off-region storage, **but zero backup scripts or scheduled GitHub Actions workflows exist** in `.github/workflows/` or `infrastructure/`.                                                                                                                                                                                    |
| **Backup Encryption at Rest & In Transit**           | **MISSING for external dumps**                   | Neon encrypts storage at rest and TLS in transit, but there is no automated `pg_dump -Fc` → KMS/age/SSE-S3 encrypted archive pipeline for disaster recovery independent of Neon account loss.                                                                                                                                                                                                                                                 |
| **Documented & Tested Restore Procedures**           | **MISSING (P1 — F-05)**                          | `docs/operations/` contains only `POS_HARDWARE_READINESS.md`. Zero restore runbooks and zero restore rehearsal logs exist in the repository.                                                                                                                                                                                                                                                                                                  |
| **Cross-DB Consistency (Platform + Business)**       | **Undocumented**                                 | Because `duwunstar_platform`, `duwunstar`, and `duwunstar_pool_01` are separate databases inside one Neon branch, Neon branch-level PITR restores **all databases on that branch to one consistent timestamp/LSN** — a major advantage of keeping them in the same Neon project/branch. External `pg_dump` backups should snapshot from an ephemeral Neon branch created at one instant so Platform + Business dumps are mutually consistent! |

### 7.3 Tenant-Level Restoration for Shared Pooled Databases (`duwunstar_pool_01`)

- **Current Capability:** **NOT SUPPORTED YET (P1 — F-05).**
- **Why Standard Restore Fails on Pooled DBs:** If Tenant #17 inside `duwunstar_pool_01` suffers accidental data deletion/corruption at `14:05` and you roll back `duwunstar_pool_01` to `14:00`, you **destroy 5 minutes of POS sales, stock movements, and cash receipts for all other 49 co-located shops**!
- **Recommended Solo-Developer Single-Tenant PITR Restore Design (Reusing Your Existing `promote-tenant-db.sh` Architecture):**
  1. **Freeze ONLY the affected tenant:** `PATCH /api/v1/platform/tenants/:id/database` → `status = 'READ_ONLY'` (wait `35s` for `TenantConnectionManager` route caches to expire; all sibling shops keep operating normally!).
  2. **Create Ephemeral Neon PITR Branch at `T-1`:** Use Neon Console or `neonctl branches create --parent production --timestamp <T-1> --name restore-tenant-<shortId>`. (Zero impact on live `production`.)
  3. **Verify Integrity on Ephemeral Branch:** Inspect the tenant's rows on the PITR branch using `retail_erp_app` with `app.current_tenant_id = '<tenant_id>'`.
  4. **Choice of Recovery Mode:**
     - **Option A — Surgical Recovery / Compensating Fix (Preferred for Immutable Financial Ledgers):** Export affected rows or diffs from the PITR branch and apply auditable compensating entries/reversals (preserving `AGENTS.md` §1 #7 immutability).
     - **Option B — Full Single-Tenant Rollback via Promotion to Fresh Dedicated/Quarantine DB or Scoped Replace:** Use `promote-tenant-db.sh`'s exact FK-topological RLS-scoped `COPY` mechanism to extract ONLY `WHERE tenant_id = '<tenant_id>'` from the PITR branch into a clean recovery DB (or replace inside `pool_01` inside a single transaction after controlled reverse-topological delete of only that `tenant_id` with audit sign-off), verify row-count parity, then unfreeze (`status = 'ACTIVE'`).
  5. **Delete Ephemeral PITR Branch** immediately after verification.
  - **Key Prerequisite:** Ensure your Neon plan's PITR history window is **at least 7 days** (Launch/Scale tier) so accidental mistakes noticed days later remain recoverable at the single-tenant level!

---

## 8. Prioritized Next Actions & Safest Solo-Developer Execution Sequence

### 8.1 Prioritized Findings & Action Register

#### P0 Critical (Immediate — Before Any Further Dev or SaaS Onboarding)

1. **F-01 — Remove Live Production Secrets from Dev Workstation & Unpin `.neon` from `production`:**
   - Save `.env.neon.local` values into an encrypted password manager; delete `.env.neon.local` from the repo directory (never store `neondb_owner` credentials locally).
   - Enable Neon **Protected Branch** on `production` in Neon Console.
   - Verify Vercel **Preview** env vars do NOT point to Neon `production`.
   - Once Neon `dev` branch exists, repoint `.neon` from `production` to `dev`.
2. **F-02 — Add Hard Production-Safety Guards to Tests, Benchmark & Prisma CLI:**
   - Add a Vitest integration `globalSetup` guard refusing to run unless DB host is local (`localhost`/`127.0.0.1`) and DB names end with `_test`.
   - Create a dedicated `.env.test` (or inject `*_test` URLs in `apps/api/package.json` `test:integration` script) so local integration tests NEVER touch `duwunstar_platform_dev` / `duwunstardev`.
   - Add the same non-prod guard to `benchmark-pos-checkout.ts` and block destructive Prisma commands (`reset`, `dev`, `push`) against `.neon.tech` production endpoints in `platform.config.ts` / `business.config.ts`.
3. **F-03 — Upgrade `cd-production.yml` for Multi-Pool / Multi-DB Automated Migrations:**
   - Replace single `BUSINESS_DIRECT_DATABASE_URL` migration step with a multi-DB migrator script that discovers all `ACTIVE`/`READ_ONLY` `db_key`s from `platform.tenant_databases` + required pool keys, validates every direct `retail_erp_migrator` secret up front, runs `prisma:migrate:business` across every DB, and verifies `FORCE RLS` + `NOBYPASSRLS` post-migration.

#### P1 High (Before Provisioning `duwunstar_pool_01` or Onboarding External SMB Tenants)

4. **F-04 & F-07 — Provision Neon `dev` and `uat` Branches via Schema-Only Branching + Distinct DB Names & Rotated Passwords:**
   - Create Neon `uat` and `dev` branches using **schema-only** branching (zero production PII copied).
   - Inside `uat`: create/rename DBs to `duwunstar_platform_uat`, `duwunstaruat`, `duwunstar_pool_01_uat` and rotate role passwords.
   - Inside `dev`: create/rename DBs to `duwunstar_platform_dev`, `duwunstardev`, `duwunstar_pool_01_dev` and rotate role passwords; point `.neon` to `dev`.
   - Point Vercel Preview to Neon `uat`.
5. **F-06 — Add Explicit Optional `dbKey` Selection to Tenant Provisioning (`POST /api/v1/platform/tenants`):**
   - Extend `CreatePlatformTenantDto` and `createTenantAtomic` (`prisma-platform.repository.ts:176`) to accept an optional validated `dbKey` (defaulting to `DEFAULT_BUSINESS_DB_KEY`), verify `BUSINESS_DB_URL_<KEY>` exists before starting Platform transaction, and plan the `DEFAULT_BUSINESS_DB_KEY` transition from `duwunstar` → `pool_01`.
6. **F-05 — Implement Automated Encrypted Backups, Restore Runbook & Single-Tenant PITR Restore Script:**
   - Verify Neon `production` PITR retention ≥ `7 days`.
   - Add a scheduled daily GitHub Actions backup job (creating an ephemeral consistent Neon snapshot branch → `pg_dump -Fc` for `duwunstar_platform`, `duwunstar`, and `duwunstar_pool_01` → encrypt with `age`/KMS → upload to off-provider S3/R2 bucket with retention lifecycle → delete ephemeral branch).
   - Document `docs/operations/DATABASE_BACKUP_AND_RESTORE_RUNBOOK.md` (including single-tenant PITR extraction procedure for pooled DBs) and run + log one full restore drill onto an isolated test DB.

#### P2 Medium (Harden Before Scaling Beyond Early Adopters)

7. **F-08 — Add Safe `--business-db-only` / `--no-rotate-passwords` Mode to `bootstrap-neon-roles.sh`:**
   - Prevent accidental cluster-wide `ALTER ROLE ... PASSWORD` mutations when provisioning `duwunstar_pool_01`, `pool_02`, or dedicated `shop_<slug>` DBs.
8. **F-10 — Set Role-Level `idle_in_transaction_session_timeout = '30s'` for `retail_erp_app`:**
   - Apply via `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout = '30s';` on all Neon branches and add it to `bootstrap-neon-roles.sh` so PgBouncer `-pooler` sessions match direct connection protections (`pg-pool.config.ts:84-95`).
9. **F-09 — Harden Multi-DB Startup & Readiness Checks:**
   - Update `TenantConnectionManager.checkReadiness()` (or add an admin/startup check) to verify connectivity for all distinct `ACTIVE` `db_key`s in `platform.tenant_databases` (cached with short TTL to avoid hot-path load), so misconfigured `BUSINESS_DB_URL_DUWUNSTAR` or `BUSINESS_DB_URL_POOL_01` fails `/health/ready` immediately on cold start.
10. **F-11 — Align PostgreSQL Major Versions Across Local, Docker, CI & Neon:**
    - Upgrade `infrastructure/docker/docker-compose.dev.yml` and `.github/workflows/ci-api.yml` from `postgres:16-alpine` toward `postgres:18-alpine` (matching Neon PG 18.7), and migrate local dev off Homebrew PG 15.17 onto Docker PG 18 so planner/SQL/Prisma behavior matches production.
11. **F-12 — Clean Up Local `duwunstar_platform_dev` & Rename/Remove Local Prod-Named DBs:**
    - Once local `test:integration` is pinned to `*_test`, clean the `140+` stale test tenants out of local `duwunstar_platform_dev` and drop unused local `duwunstar_platform` / `duwunstar` databases to eliminate mental confusion with Neon Production.

#### P3 Low (Polish & Long-Term Hygiene)

12. **F-13 — Add `--strict` Failure Mode to `sync-rbac-catalog.ts`:**
    - Fail with exit code `1` if any `ACTIVE` tenant's `BUSINESS_DB_URL_<KEY>` is missing during release RBAC sync (and wire into post-migration release checklist).
13. **F-14 — TLS `sslmode=verify-full` & Cleanup:**
    - Migrate Neon connection URLs from `sslmode=require` to `sslmode=verify-full` ahead of `pg v9`.
    - Document or remove unused `@neon/config` & `@neon/env` dependencies in root `package.json`, and drop unused `neondb` on Neon if unneeded.

---

### 8.2 Safest Recommended Execution Sequence for a Solo Developer

Execute strictly in this order — each phase eliminates the highest blast-radius risk before introducing new complexity:

| Phase                          | Focus                                                | Concrete Actions                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                  | Exit Gate (Verify Before Next Phase)                                                                                                                                                       |
| :----------------------------- | :--------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phase 0** _(Today — 30 min)_ | **Immediate Production Lockdown**                    | 1. Archive `.env.neon.local` into a password manager and delete it from the repo folder.<br>2. In Neon Console: mark `production` branch as **Protected** and check your plan's PITR retention window (`>= 7d` required for prod).<br>3. In Vercel Dashboard: verify Preview env vars do NOT point to Neon `production`.<br>4. Confirm GitHub `production` Environment requires manual approval.                                                                                                                                                                                                                                                                                                  | Zero production credentials exist on local disk; Neon `production` is marked Protected; Vercel Preview isolated.                                                                           |
| **Phase 1** _(Day 1–2)_        | **Local Test & CLI Guardrails**                      | 1. Add Vitest `globalSetup` guard requiring local `*_test` DBs (F-02).<br>2. Wire `test:integration` to use `duwunstar_platform_test` / `duwunstar_test` instead of `.env` DEV DBs.<br>3. Add prod-target guards to `prisma/{platform,business}.config.ts` and `benchmark-pos-checkout.ts`.<br>4. Align Docker/CI Postgres version closer to Neon PG 18 (F-11) and clean stale local test tenants (F-12).                                                                                                                                                                                                                                                                                         | Running `test:integration` locally passes 100% against `*_test` and refuses any non-test / remote Neon URL.                                                                                |
| **Phase 2** _(Day 2–3)_        | **Safe Neon `dev` & `uat` Branches (Zero Prod PII)** | 1. Create Neon `uat` and `dev` branches via **schema-only branching** (never copy raw prod PII).<br>2. Create `*_uat` DBs on `uat` and `*_dev` DBs on `dev`; drop inherited prod-named DBs on child branches; rotate `retail_erp_app`/`retail_erp_migrator` passwords per branch.<br>3. Update `.neon` to `branch: 'dev'`.<br>4. Update `bootstrap-neon-roles.sh` with `--business-db-only` (no password reset, F-08) + `idle_in_transaction_session_timeout = '30s'` (F-10).<br>5. Point Vercel Preview to Neon `uat` and seed clean synthetic data.                                                                                                                                             | Vercel Preview runs cleanly against Neon `uat`; `.neon` points to `dev`; `dev`, `uat`, and `production` have 3 distinct password sets.                                                     |
| **Phase 3** _(Day 3–5)_        | **Multi-DB Migration Pipeline & Backup Automation**  | 1. Build multi-DB migration script and upgrade `cd-production.yml` to migrate Platform + ALL active Business DBs + verify `FORCE RLS` (F-03).<br>2. Add optional `dbKey` to `POST /api/v1/platform/tenants` (F-06) and multi-DB readiness check (F-09) + `rbac:sync --strict` (F-13).<br>3. Implement scheduled encrypted daily off-provider backups + write `DATABASE_BACKUP_AND_RESTORE_RUNBOOK.md` (including single-tenant PITR restore on pooled DBs, F-05).<br>4. Rehearse a full restore AND a `pool_01` → dedicated promotion dry-run on Neon `uat`.                                                                                                                                      | Successful multi-DB migration test on `uat`, 1 verified encrypted backup & restore drill logged, 1 verified `promote-tenant-db.sh` rehearsal on `uat`.                                     |
| **Phase 4** _(Go-Live Day)_    | **Provision `duwunstar_pool_01` in Production**      | 1. Create `duwunstar_pool_01` on Neon `production` branch.<br>2. Run `--business-db-only` role/schema bootstrap (verify `NOBYPASSRLS`, `UTC`, `30s` idle-in-tx timeout; zero password rotation).<br>3. Add `BUSINESS_DIRECT_DATABASE_URL_POOL_01` to GitHub `production` secrets and run `cd-production.yml` to apply all `15` business migrations + verify `68/68` `FORCE RLS`.<br>4. Add `BUSINESS_DB_URL_POOL_01` (`-pooler.`, `retail_erp_app`) to Vercel Production while keeping `BUSINESS_DB_URL_DUWUNSTAR` intact; verify `/api/v1/health/ready` checks both.<br>5. Switch `DEFAULT_BUSINESS_DB_KEY=pool_01` in Vercel Production and onboard your first pilot SMB tenant onto `pool_01`. | `DUWUNSTAR` continues running untouched on dedicated `duwunstar`; new SMB tenants provision cleanly onto `duwunstar_pool_01` with verified RLS isolation and automated migrations/backups. |
