# Duwun Star Retail ERP — Phase 2 Remote Readiness Report (Full-Clone DEV & UAT)

- **Date:** 2026-12-15
- **Approved Strategy:** **Full database cloning** from the existing Neon `production` development baseline (`duwunstar_platform` + `duwunstar`, PG `18.7`, containing zero real customer/live business data) into isolated Neon `dev` (`duwunstar_platform_dev` + `duwunstardev`) and Neon `uat` (`duwunstar_platform_uat` + `duwunstaruat`) branches.
- **Execution Status:** **Neon `dev` and `uat` Full Clones `COMPLETED` & `VERIFIED` (9/9 Post-Clone Checks Passed Live)** · **Vercel Preview Non-Secret Guardrails `COMPLETED` & `VERIFIED`** · **Production 100% Untouched**.
- **Explicit Scope Boundaries Honored:** Zero Production branch/schema/data/role/credential modifications; zero Production migrations; zero Pool 01 (`duwunstar_pool_01`) creation; zero destructive branch resets/deletions; zero printed or committed credentials.

---

## 1. Live Discovered & Provisioned Neon Branch Inventory (`VERIFIED`)

Project: **Duwun Star** (`steep-rice-***`, region `aws-ap-southeast-1`, PostgreSQL `18.7 (1a43115)`).

| Branch           | Branch ID                    | Parent Branch              | Endpoint ID (`read_write`)   | Databases                                          | Roles                                                                          |                Protected                | Status                                                       |
| :--------------- | :--------------------------- | :------------------------- | :--------------------------- | :------------------------------------------------- | :----------------------------------------------------------------------------- | :-------------------------------------: | :----------------------------------------------------------- |
| **`production`** | `br-soft-glitter-bi3hlfka`   | _(root, default)_          | `ep-quiet-mountain-biryqc4w` | `duwunstar_platform`, `duwunstar`, `neondb`        | `neondb_owner`, `retail_erp_app`, `retail_erp_migrator`                        | `false` _(Free plan — paid plans only)_ | **`VERIFIED` / UNTOUCHED** (`61.1 MB`, created `2026-12-02`) |
| **`dev`**        | `br-flat-butterfly-bio0oivr` | `br-soft-glitter-bi3hlfka` | `ep-square-pine-bikgjt1n`    | `duwunstar_platform_dev`, `duwunstardev`, `neondb` | `neondb_owner`, `retail_erp_app`, `retail_erp_migrator` _(DEV-only passwords)_ |                 `false`                 | **`COMPLETED` & `VERIFIED`** (full clone `2026-12-15`)       |
| **`uat`**        | `br-damp-river-biqpo6z8`     | `br-soft-glitter-bi3hlfka` | `ep-withered-sun-bilf0dd7`   | `duwunstar_platform_uat`, `duwunstaruat`, `neondb` | `neondb_owner`, `retail_erp_app`, `retail_erp_migrator` _(UAT-only passwords)_ |                 `false`                 | **`COMPLETED` & `VERIFIED`** (full clone `2026-12-15`)       |

- **Discovery First Confirmation:** Pre-clone Neon API inspection confirmed **only `1` branch (`production`)** existed (`0` pre-existing `dev` or `uat` branches), so zero duplicates were created and zero existing branches were reset or deleted.
- **Neon Plan Limit Observed (`VERIFIED`):** Current project is on the Neon Free plan (`history_retention_seconds = 21600` = **`6 hours` PITR**, and `--protected` branch protection is restricted to paid plans). Upgrading to a paid Neon plan before Production launch is required for `7d+` PITR and Protected `production` branch lock.

---

## 2. Live 9-Point Post-Clone Verification Evidence (`VERIFIED`)

All 9 verification checks were executed live against **both** Neon `dev` and Neon `uat` using strictly read-only verification (`infrastructure/database/scripts/verify-neon-clone.sh`), `prisma:migrate:check --status`, live NestJS API `/api/v1/health/ready` boots, and negative cross-environment / cross-branch probes:

|   #   | Check                                            | Neon `dev` (`br-flat-butterfly-bio0oivr`)                                                                                                                                                                           | Neon `uat` (`br-damp-river-biqpo6z8`)                                                                                                                                                                                                |     Status     |
| :---: | :----------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------: |
| **1** | **DB names & PG version**                        | `duwunstar_platform_dev`, `duwunstardev` — PostgreSQL `18.7 (1a43115)`                                                                                                                                              | `duwunstar_platform_uat`, `duwunstaruat` — PostgreSQL `18.7 (1a43115)`                                                                                                                                                               | **`VERIFIED`** |
| **2** | **Table counts**                                 | `10` Platform tables, `68` Business tables                                                                                                                                                                          | `10` Platform tables, `68` Business tables                                                                                                                                                                                           | **`VERIFIED`** |
| **3** | **Migration histories**                          | `5` Platform + `15` Business applied (`0` failed); `prisma:migrate:check --target-env development --status` = **`Database schema is up to date!`**                                                                  | `5` Platform + `15` Business applied (`0` failed); `prisma:migrate:check --target-env uat --status` = **`Database schema is up to date!`**                                                                                           | **`VERIFIED`** |
| **4** | **RLS policies & `FORCE RLS`**                   | `68/68` Business tables have `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_id`, and `pg_policies`                                                                                                                  | `68/68` Business tables have `ENABLE` + `FORCE ROW LEVEL SECURITY`, `tenant_id`, and `pg_policies`                                                                                                                                   | **`VERIFIED`** |
| **5** | **Runtime role `NOBYPASSRLS` & separation**      | `retail_erp_app` `NOSUPERUSER` `NOBYPASSRLS` (`UTC`, `30s` idle-in-tx), NOT in `retail_erp_migrator`/`neondb_owner`/`neon_superuser`; `retail_erp_migrator` isolated from `neon_superuser`                          | `retail_erp_app` `NOSUPERUSER` `NOBYPASSRLS` (`UTC`, `30s` idle-in-tx), NOT in `retail_erp_migrator`/`neondb_owner`/`neon_superuser`; `retail_erp_migrator` isolated from `neon_superuser`                                           | **`VERIFIED`** |
| **6** | **Live fail-closed tenant isolation**            | As `retail_erp_app`: `unscoped=0`, `foreign=0`, `duwun-star=1` branch                                                                                                                                               | As `retail_erp_app`: `unscoped=0`, `foreign=0`, `duwun-star=1` branch                                                                                                                                                                | **`VERIFIED`** |
| **7** | **Platform-to-Business tenant mapping**          | `duwun-star` (`01a2113f-7ef8-755e-8dcf-5ebeb80f89da`) → `db_key=duwunstar` → `database_name=duwunstardev` (`ACTIVE`)                                                                                                | `duwun-star` (`01a2113f-7ef8-755e-8dcf-5ebeb80f89da`) → `db_key=duwunstar` → `database_name=duwunstaruat` (`ACTIVE`)                                                                                                                 | **`VERIFIED`** |
| **8** | **Live API connectivity**                        | Booted `apps/api/dist/main.js` (`NODE_ENV=development`, `DATABASE_ENV=development`, `-pooler.` `retail_erp_app` URLs only) → `GET /api/v1/health/ready` **`200 OK`** (`{"status":"ok","service":"retail-erp-api"}`) | Booted `apps/api/dist/main.js` (`NODE_ENV=production`, `DATABASE_ENV=uat`, `VERCEL_ENV=preview`, `-pooler.` `retail_erp_app` URLs only) → `GET /api/v1/health/ready` **`200 OK`** (`{"status":"ok","service":"retail-erp-api"}`)     | **`VERIFIED`** |
| **9** | **DEV & UAT environment + credential isolation** | API fails fast (`DATABASE_ENV_TARGET_MISMATCH`) on `DATABASE_ENV=development` + UAT DB; UAT `retail_erp_app` password rejected on DEV (`password authentication failed`)                                            | API fails fast (`DATABASE_ENV_TARGET_MISMATCH`) on `DATABASE_ENV=uat` + DEV DB & `VERCEL_ENV=preview` + synthetic Prod DB; DEV `retail_erp_app` & `retail_erp_migrator` passwords rejected on UAT (`password authentication failed`) | **`VERIFIED`** |

- **Local Isolated Env Files Created (`chmod 600`, Gitignored, Zero Secrets Printed):**
  - `.env.neon.dev.local` — Isolated Neon `dev` keys (`DATABASE_ENV=development`, `DEFAULT_BUSINESS_DB_KEY`, `PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_DUWUNSTAR`, `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`).
  - `.env.neon.uat.local` — Isolated Neon `uat` keys (`DATABASE_ENV=uat`, `DEFAULT_BUSINESS_DB_KEY`, `PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_DUWUNSTAR`, `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`).
  - Both files are covered by `.gitignore` (`.env*.local`) and confirmed untracked (`TRACKED_SECRETS_CLEAN`).

---

## 3. Status Breakdown (`COMPLETED` · `VERIFIED` · `PENDING` · `BLOCKED`)

### `COMPLETED`

- **Neon `dev` & `uat` Full-Clone Provisioning:** Created `dev` (`br-flat-butterfly-bio0oivr`) and `uat` (`br-damp-river-biqpo6z8`) as full clones of `production` (`br-soft-glitter-bi3hlfka`), renamed DBs inside each child branch (`duwunstar_platform_dev`/`duwunstardev` and `duwunstar_platform_uat`/`duwunstaruat`), synced `platform.tenant_databases.database_name`, rotated branch-local `neondb_owner`, `retail_erp_migrator`, and `retail_erp_app` passwords via `bootstrap-neon-roles.sh`, and saved gitignored `0600` local env files (`.env.neon.dev.local`, `.env.neon.uat.local`). Zero migrations were run during cloning.
- **Vercel Preview Non-Secret Guardrails (`retail-erp-backend`, `prj_00FoLq8aYoNSvKfiqNaCbGwivDU9`):** Created `4` non-secret `target: ["preview"]` env vars (`DATABASE_ENV=uat`, `DEFAULT_BUSINESS_DB_KEY=duwunstar`, `TRUST_PROXY_HOPS=1`, `COOKIE_SECURE=true`) via Vercel MCP without modifying any `target: ["production"]` variable and without exposing any secrets.
- **Repository Guardrails, Workflows & Documentation:** Full-clone branching strategy (`NEON_BRANCHING_STRATEGY.md`), canonical environment docs (`DATABASE_ENVIRONMENT_CONFIGURATION.md`), `bootstrap-neon-roles.sh`, `verify-neon-clone.sh`, `db-migration-check.ts`, `cd-preview.yml`, `db-migrate-dev.yml`, and `db-migrate-uat.yml`.

### `VERIFIED`

- **All 9 Post-Clone Checks on Both Neon `dev` and Neon `uat`** (Section 2 above — PG `18.7`, `10`/`68` tables, `5`/`15` migrations up to date, `68/68 FORCE RLS`, `NOBYPASSRLS` + role separation, live fail-closed tenant isolation, `platform.tenant_databases` mapping, live API `/api/v1/health/ready` `200 OK`, and negative cross-env + cross-branch credential isolation).
- **Live Vercel Production vs. Preview Separation (`filter_project_envs`, `decrypt: false`):**
  - Team `Neo Verse` (`team_6dAADpQoiPE56T8AmXAOP7lm`), Node.js `22.x` pinned on both projects, `0` custom environments.
  - **`retail-erp-backend` (`prj_00FoLq8aYoNSvKfiqNaCbGwivDU9`):** All `10` Production env vars remain strictly `target: ["production"]` ONLY (original timestamps unchanged, `100%` untouched); the `4` new Preview env vars (`DATABASE_ENV=uat`, `DEFAULT_BUSINESS_DB_KEY=duwunstar`, `TRUST_PROXY_HOPS=1`, `COOKIE_SECURE=true`) are strictly `target: ["preview"]` ONLY. **Preview cannot inherit Production database URLs.**
  - **`retail-erp-frontend` (`prj_hkx0fQt2b5kU0rNN7YfsVqRtTudi`):** Only `NEXT_PUBLIC_API_BASE_URL` and `INTERNAL_API_BASE_URL` (`target: ["production"]` ONLY).
- **Full Local Repository Validation Suite:** `prisma:validate`, `typecheck` (`0` errors), `eslint` (`0` errors), `69/69` API unit/guard/env test files (`346/346` tests), `16/16` RLS integration specs (`72/72` tests against local `*_test` DBs, local DEV untouched at `220 → 220` tenants), `9/9` workflow YAML + bash checks, Prettier, and secret scan.

### `PENDING` (Short Owner-Side Secret Entry & One-Click Workflow Triggers)

Because local `gh` CLI and `vercel` CLI are not installed on this workstation (and secrets are strictly prohibited from entering agent tool arguments or chat logs), finish these quick dashboard/CLI secret entries directly from your local gitignored `.env.neon.dev.local` and `.env.neon.uat.local` files:

1. **Vercel Dashboard → `retail-erp-backend` → Settings → Environment Variables (`Preview` ONLY — `sensitive`):**
   - `PLATFORM_DATABASE_URL` ← copy from local `.env.neon.uat.local` (Neon `uat` `-pooler.` `retail_erp_app` URL)
   - `BUSINESS_DB_URL_DUWUNSTAR` ← copy from local `.env.neon.uat.local` (Neon `uat` `-pooler.` `retail_erp_app` URL)
   - `JWT_ACCESS_SECRET` ← generate a fresh 64-char random Preview-only secret (`openssl rand -hex 32`)
   - `MFA_ENCRYPTION_KEY` ← generate a fresh 64-char random Preview-only secret (`openssl rand -hex 32`)
   - `CORS_ORIGIN` ← set to your chosen Preview/UAT frontend origin (no `*` wildcard)
   - _(Do NOT add `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DIRECT_DATABASE_URL`, or any `NEON_*_ADMIN_URL` to Vercel.)_
2. **GitHub Repository Settings → Environments:**
   - **`development`** environment secrets: add `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` from local `.env.neon.dev.local` (`retail_erp_migrator`, direct non-pooler host `ep-square-pine-bikgjt1n...`).
   - **`uat`** environment (enable **Required reviewers** = owner): add `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` from local `.env.neon.uat.local` (`retail_erp_migrator`, direct non-pooler host `ep-withered-sun-bilf0dd7...`).
3. **Trigger 3 Verification Workflows in GitHub Actions:**
   - Run **Database Migrate — DEV (Neon)** (`db-migrate-dev.yml`, `dry_run: true`) → confirm `Database schema is up to date!`.
   - Run **Database Migrate — UAT (Neon)** (`db-migrate-uat.yml`, `dry_run: true`) → approve manual gate → confirm `Database schema is up to date!`.
   - Run **Verify — PostgreSQL 18 Compatibility (Isolated Test Container)** (`verify-pg18-compat.yml`).
4. **Pre-Launch Upgrades (Deferred Until Production Launch Preparation):**
   - Upgrade Neon plan from Free (`6h` PITR, `protected: false`) to Launch/Scale (`7d+` PITR + enable **Protected branch** on `production`).
   - Production credential rotation per [PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md](./PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md).
   - Optional local DEV stale tenant cleanup (`218` tenants) per [LOCAL_DATABASE_CLEANUP_PLAN.md](./LOCAL_DATABASE_CLEANUP_PLAN.md).

### `BLOCKED` (On Local Workstation Only)

- **Local PostgreSQL 18 Docker Container Run:** No local Docker daemon installed; unblocked via GitHub Actions `.github/workflows/verify-pg18-compat.yml`.
- **Automated `gh` / `vercel` Secret Piping from Shell:** `gh` CLI and `vercel` CLI are not installed locally; sensitive values are kept out of LLM context and entered directly in GitHub/Vercel UI (or via `vercel`/`gh` CLI after installation).

---

## 4. Explicit Safety & Production-Untouched Confirmation

- **Neon `production` branch (`br-soft-glitter-bi3hlfka`), databases (`duwunstar_platform`, `duwunstar`), schema, data, roles, and credentials:** **100% UNTOUCHED.**
- **Local `.env.neon.local`, `.env`, local DEV (`duwunstar_platform_dev`/`duwunstardev`), and local UAT (`duwunstar_platform_uat`/`duwunstaruat`):** **100% UNTOUCHED.**
- **Vercel `target: ["production"]` env vars (`10` on backend, `2` on frontend) and `.github/workflows/cd-production.yml`:** **100% UNTOUCHED.**
- **Pool 01 (`duwunstar_pool_01`):** **NOT CREATED** (deferred to Phase 4 after Phase 3 multi-DB migrations & automated backups).
