# Duwun Star Retail ERP — Database Environment Configuration

- **Updated:** 2026-12-15
- **Phase Scope:** Phase 2 — Task 3 & Full-Clone DEV/UAT Alignment
- **Architectural Rule:** NestJS (`apps/api`) owns 100% of PostgreSQL connectivity. Next.js (`apps/web`) and Flutter (`apps/mobile`) **never** connect directly to PostgreSQL (`ZERO_DB_URLS_IN_WEB_AND_MOBILE` verified).

---

## 1. Canonical Environment Variables (Zero Duplication)

This repository uses backend-controlled alias routing (`ADR-0012`) rather than a single monolithic `BUSINESS_DATABASE_URL`. Do **not** introduce duplicate database URL variables.

| Variable                                                        | Purpose                                                                                                                                                                                                                                                                                          | Required Role                    | Endpoint Type                               | Where Configured                                                                                           |
| :-------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------- | :------------------------------------------ | :--------------------------------------------------------------------------------------------------------- |
| `NODE_ENV`                                                      | Runtime mode (`development` / `test` / `uat` / `production`)                                                                                                                                                                                                                                     | N/A                              | N/A                                         | `.env`, CI, Vercel                                                                                         |
| `DATABASE_ENV`                                                  | **Canonical database environment selector:**<br>- DEV: `DATABASE_ENV=development` _(shorthand `dev` also accepted)_<br>- TEST: `DATABASE_ENV=test`<br>- UAT: `DATABASE_ENV=uat`<br>- Production: `DATABASE_ENV=production`<br>_(Optional; inferred from `VERCEL_ENV` → `NODE_ENV` when omitted)_ | N/A                              | N/A                                         | `.env`, `.env.*.example`, Vercel API, Migration Workflows                                                  |
| `VERCEL_ENV`                                                    | Platform-injected Vercel environment (`development` / `preview` / `production`)                                                                                                                                                                                                                  | N/A                              | N/A                                         | Automatic on Vercel                                                                                        |
| `PLATFORM_DATABASE_URL`                                         | Runtime Platform DB connection (`platform` schema)                                                                                                                                                                                                                                               | `retail_erp_app` (`NOBYPASSRLS`) | Neon `-pooler.` (cloud) / direct (local)    | `.env`, CI test step, Vercel API                                                                           |
| `DEFAULT_BUSINESS_DB_KEY`                                       | Default backend routing key (`duwunstar`; regex `^[a-z][a-z0-9_]{1,63}$`)                                                                                                                                                                                                                        | N/A                              | N/A                                         | `.env`, CI, Vercel API                                                                                     |
| `BUSINESS_DB_URL_<UPPER_DB_KEY>`                                | Runtime Business DB connection per backend alias (e.g., `BUSINESS_DB_URL_DUWUNSTAR`)                                                                                                                                                                                                             | `retail_erp_app` (`NOBYPASSRLS`) | Neon `-pooler.` (cloud) / direct (local)    | `.env`, CI test step, Vercel API                                                                           |
| `PLATFORM_DIRECT_DATABASE_URL`                                  | Prisma Platform migrations, clone verification & controlled seeds                                                                                                                                                                                                                                | `retail_erp_migrator`            | **Direct unpooled ONLY** (never `-pooler.`) | Local `.env`, GitHub Environment secrets (`development` / `uat` / `production`) — **NEVER Vercel runtime** |
| `BUSINESS_DIRECT_DATABASE_URL`                                  | Prisma Business migrations, clone verification & controlled seeds                                                                                                                                                                                                                                | `retail_erp_migrator`            | **Direct unpooled ONLY** (never `-pooler.`) | Local `.env`, GitHub Environment secrets (`development` / `uat` / `production`) — **NEVER Vercel runtime** |
| `PLATFORM_SHADOW_DATABASE_URL` / `BUSINESS_SHADOW_DATABASE_URL` | Local Prisma `migrate dev` shadow databases                                                                                                                                                                                                                                                      | `retail_erp_migrator`            | Localhost ONLY                              | Local `.env` ONLY                                                                                          |

---

## 2. Per-Environment Canonical Mapping & Credential Isolation

Every environment (`DEV`, `UAT`, `Production`) uses **separate Neon branch endpoints, separate database names, and distinct branch-local passwords** for `retail_erp_app` and `retail_erp_migrator`.

| Environment                                  | `DATABASE_ENV` | Platform DB               | Business DB      | `platform.tenant_databases.database_name` (for `duwun-star`) | Credentials Boundary                                                                    |
| :------------------------------------------- | :------------- | :------------------------ | :--------------- | :----------------------------------------------------------- | :-------------------------------------------------------------------------------------- |
| **Local DEV**                                | `development`  | `duwunstar_platform_dev`  | `duwunstardev`   | `duwunstardev`                                               | Local-only dev passwords in root `.env`                                                 |
| **Local / CI TEST**                          | `test`         | `duwunstar_platform_test` | `duwunstar_test` | `duwunstar_test`                                             | Local/CI ephemeral test passwords (`localhost`/`127.0.0.1` ONLY)                        |
| **Neon DEV** _(Full Clone)_                  | `development`  | `duwunstar_platform_dev`  | `duwunstardev`   | `duwunstardev` _(updated post-rename)_                       | DEV-branch-only rotated passwords (`bootstrap-neon-roles.sh --target-env development`)  |
| **Neon UAT / Vercel Preview** _(Full Clone)_ | `uat`          | `duwunstar_platform_uat`  | `duwunstaruat`   | `duwunstaruat` _(updated post-rename)_                       | UAT-branch-only rotated passwords (`bootstrap-neon-roles.sh --target-env uat`)          |
| **Neon Production** _(Existing Baseline)_    | `production`   | `duwunstar_platform`      | `duwunstar`      | `duwunstar`                                                  | Existing Production credentials (rotation deferred until Production Launch Preparation) |

> **Full-Clone Metadata Requirement:** When cloning Neon `production` into `dev` or `uat` and renaming the Business DB (`ALTER DATABASE duwunstar RENAME TO duwunstardev` / `duwunstaruat`), update `platform.tenant_databases.database_name` inside the child branch's Platform DB (`duwunstardev` on `dev`, `duwunstaruat` on `uat`) while keeping `db_key = 'duwunstar'`. This is verified automatically by `infrastructure/database/scripts/verify-neon-clone.sh`.

---

## 3. Role Separation & Privilege Boundaries

| PostgreSQL Role                      |               `SUPERUSER`               |       `BYPASSRLS`       | Permitted Use                                                                                                           | Strictly Forbidden Use                                                                                                                     |
| :----------------------------------- | :-------------------------------------: | :---------------------: | :---------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| **`retail_erp_app`**                 |                 `false`                 | `false` (`NOBYPASSRLS`) | NestJS runtime (`PlatformPrismaService`, `TenantConnectionManager`), integration tests, RBAC sync, read-only RLS checks | Prisma migrations, DDL, membership in `retail_erp_migrator`/`neondb_owner`/`neon_superuser`, logical `pg_dump` of `FORCE RLS` Business DBs |
| **`retail_erp_migrator`**            |                 `false`                 | `false` (`NOBYPASSRLS`) | `prisma migrate deploy/dev/status`, `prisma:seed`, `promote-tenant-db.sh`                                               | NestJS runtime API (`validateEnv` rejects it at boot!), membership in `neon_superuser`, logical `pg_dump` of `FORCE RLS` Business DBs      |
| **`neondb_owner` / Local Superuser** | Local: `true`<br>Neon: `neon_superuser` |         `true`          | Branch DB rename, role/schema bootstrap (`bootstrap-neon-roles.sh`), full `pg_dump` backups across `FORCE RLS` tables   | **NEVER** NestJS runtime, **NEVER** Prisma migrations, **NEVER** Vercel runtime                                                            |

- **`bootstrap-neon-roles.sh` Verified Guarantees:** Sets `timezone = 'UTC'` on both roles, sets `idle_in_transaction_session_timeout = '30s'` on `retail_erp_app`, rotates passwords branch-locally, preserves existing cloned table ownership and fine-grained append-only `REVOKE` grants, and explicitly asserts `retail_erp_app` is NOT a member of `retail_erp_migrator`, `neondb_owner`, or `neon_superuser` (and `retail_erp_migrator` is NOT a member of `neon_superuser`).

---

## 4. Environment-to-Database Target Matrix (Fail-Fast Enforced)

Enforced at NestJS startup by `validateEnv()` → `assertSafeRuntimeDatabaseEnvironment()` (`apps/api/src/common/infrastructure/config/env.validation.ts` & `database-target-guard.ts`):

| Effective Environment     | Trigger                                                                             | Allowed Platform DB                                                     | Allowed Business DB                                   | Blocked Targets (Fail-Fast at Boot)                                                                                     |
| :------------------------ | :---------------------------------------------------------------------------------- | :---------------------------------------------------------------------- | :---------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------------- |
| **`development` (`dev`)** | `DATABASE_ENV=development` (or `dev`) or `NODE_ENV=development`                     | `*dev*` with `platform` (`duwunstar_platform_dev`)                      | `*dev*` without `platform` (`duwunstardev`)           | Production (`duwunstar_platform`, `duwunstar`), UAT (`*_uat`), TEST (`*_test`), privileged roles                        |
| **`test`**                | `DATABASE_ENV=test` or `NODE_ENV=test`                                              | `localhost`/`127.0.0.1` + `*platform*_test` (`duwunstar_platform_test`) | `localhost`/`127.0.0.1` + `*_test` (`duwunstar_test`) | Any `.neon.tech` host, any non-local host, DEV, UAT, Production, privileged roles                                       |
| **`uat`**                 | `DATABASE_ENV=uat` or `NODE_ENV=uat` (or `VERCEL_ENV=preview` + `DATABASE_ENV=uat`) | `*uat*` with `platform` (`duwunstar_platform_uat`)                      | `*uat*` without `platform` (`duwunstaruat`)           | Production (`duwunstar_platform`, `duwunstar`), DEV, TEST, privileged roles                                             |
| **`preview`**             | `VERCEL_ENV=preview` (when `DATABASE_ENV` omitted)                                  | Non-Production (`*uat*`, `*dev*`, or `*preview*` with `platform`)       | Non-Production (`*uat*`, `*dev*`, or `*preview*`)     | **Production DBs (`duwunstar_platform`, `duwunstar`, `duwunstar_pool_*`)**, `DATABASE_ENV=production`, privileged roles |
| **`production`**          | `NODE_ENV=production` & `VERCEL_ENV != preview`                                     | Production-named with `platform` (`duwunstar_platform`)                 | Production-named without `platform` (`duwunstar`)     | Any `dev`, `uat`, `test`, `shadow`, `staging`, `demo`, `local` DB, privileged roles                                     |

### Dual-Layer Vercel Preview Protection

1. **Deploy-Time Gate (`.github/workflows/cd-preview.yml`):** Inspects `.vercel/.env.preview.local` immediately after `vercel pull --yes --environment=preview` and aborts deployment before `vercel build` if any Production DB name, `DATABASE_ENV=production`, `*_DIRECT_DATABASE_URL`, `NEON_*_ADMIN_URL`, or privileged role is present.
2. **Runtime Boot Gate (`apps/api/src/common/infrastructure/config/env.validation.ts`):** Even when deployed via Vercel's native Git integration, `VERCEL_ENV=preview` rejects `DATABASE_ENV=production` and any Production database name at cold start before opening any Prisma pool.

---

## 5. Secrets Hygiene & Storage Boundaries

- **Git Tracking Policy:** `.gitignore` ignores `.env`, `.env.*`, `.env*.local`, and `.neon`; only `.env.example` and `.env.*.example` templates are committed. Enforced automatically in `.github/workflows/security.yml`.
- **GitHub Environments (Strict Secret Isolation):**
  - `development` Environment → Neon DEV `PLATFORM_DIRECT_DATABASE_URL` & `BUSINESS_DIRECT_DATABASE_URL` ONLY.
  - `uat` Environment (Required Reviewers enabled) → Neon UAT `PLATFORM_DIRECT_DATABASE_URL` & `BUSINESS_DIRECT_DATABASE_URL` ONLY.
  - `production` Environment (Required Reviewers enabled, `main` only) → Existing Neon Production direct migrator URLs ONLY (untouched in Phase 2).
- **Local `.env.neon.local`:** Remains untracked and unchanged until Production Launch Preparation; blocked from local `test:integration`, `benchmark:pos`, `prisma migrate dev/reset/push`, and `NODE_ENV=development` API startup by Phase 1 + Phase 2 guards.
