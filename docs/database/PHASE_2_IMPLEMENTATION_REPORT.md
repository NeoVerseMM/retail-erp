# Duwun Star Retail ERP — Phase 2 Implementation Report

- **Date:** 2026-12-15
- **Phase Scope:** Phase 2 — Database Environment Architecture (DEV/UAT Separation, Neon Branching Strategy, Fail-Fast Environment Validation, Controlled Migration Workflows, and Backup/Restore Strategy).
- **Status Legend Used Strictly Below:** `COMPLETED` · `VERIFIED` · `PENDING` · `BLOCKED` · `NOT IMPLEMENTED`
- **Stop-Gate Compliance:** Remote Neon `dev` and `uat` full-clone creation executed only after explicit owner approval (`2026-12-15`). Zero Production branches, databases, schemas, roles, credentials, or Production deployment workflows were touched.

---

## 1. Architecture Before & After Phase 2

### Before Phase 2

- **Runtime Env Validation (`env.validation.ts`):** Verified only that `PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_<DEFAULT>` were non-empty strings. Did not reject `VERCEL_ENV=preview` pointing to Production DBs, cross-environment DB mismatches (`dev`→`prod`, `uat`→`prod`, `prod`→`uat`), or privileged/migrator roles (`neondb_owner`, `retail_erp_migrator`) at API boot.
- **Preview Deployments (`cd-preview.yml`):** Checked Vercel `rootDirectory` only; did not fail closed if `.vercel/.env.preview.local` inherited Production DB URLs or privileged roles, and emitted no target-environment step summary.
- **Remote DEV / UAT Migrations:** Only `ci-api.yml` (ephemeral TEST) and `cd-production.yml` (Production) existed; there was no controlled DEV migration workflow, no approval-gated UAT migration workflow, and no unified migration file + target preflight / status CLI.
- **Neon Role Bootstrap (`bootstrap-neon-roles.sh`):** Set `timezone = 'UTC'` only (omitting role-level `idle_in_transaction_session_timeout = '30s'` needed for Neon `-pooler.` sessions) and had no `--target-env` DB-name mismatch guard.
- **Backup & Branching Documentation:** No dedicated Neon DEV/UAT full-clone branching plan, no consolidated environment config matrix, and no solo-developer backup/restore strategy addressing `FORCE ROW LEVEL SECURITY` on `pg_dump`.

### After Phase 2 (`COMPLETED` & `VERIFIED` — Repo, Live Neon `dev`/`uat` Full Clones, & Vercel Preview Non-Secret Guardrails)

- **Fail-Fast Runtime & Migration Environment Validation (`COMPLETED` / `VERIFIED`):**
  - Extended `database-target-guard.ts` and `env.validation.ts` with `DATABASE_ENV` / `VERCEL_ENV` / `NODE_ENV` matching (`assertSafeRuntimeDatabaseEnvironment` + `assertSafeMigrationTargetEnvironment`).
  - Vercel Preview (`VERCEL_ENV=preview`) now fails fast at **both** CD build time (`cd-preview.yml`) AND API startup (`validateEnv`) if pointed at Production DBs (`duwunstar_platform`, `duwunstar`), `DATABASE_ENV=production`, or privileged roles.
  - Runtime connections enforce least-privilege separation (`retail_erp_app` `NOBYPASSRLS`) and Platform-vs-Business schema parity.
- **Controlled DEV & UAT Migration Lifecycle (`COMPLETED` / `VERIFIED` in Repo; Remote Apply `PENDING`):**
  - Created `apps/api/scripts/db-migration-check.ts` (`prisma:migrate:check`, `prisma:status`, `prisma:status:platform`, `prisma:status:business`).
  - Created `.github/workflows/db-migrate-dev.yml` (`development` environment, concurrency-locked, `dry_run` default `true`, fail-closed DEV target check, post-deploy `68/68 FORCE RLS` check, `$GITHUB_STEP_SUMMARY`).
  - Created `.github/workflows/db-migrate-uat.yml` (`uat` environment manual approval gate, concurrency-locked, `dry_run` default `true`, fail-closed UAT target check, post-deploy `68/68 FORCE RLS` check, `$GITHUB_STEP_SUMMARY`).
  - Hardened `bootstrap-neon-roles.sh` with `--target-env <dev|uat|production>` validation and `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout TO '30s';`.
  - Kept `.github/workflows/cd-production.yml` **100% unchanged**.

---

## 2. Actual Neon Branches Discovered & Provisioned (`VERIFIED`)

| Neon Branch      | Discovery & Provisioning Status | Verified Details                                                                                                                                                                                                                                                                                           |
| :--------------- | :------------------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **`production`** | **`VERIFIED` / UNTOUCHED**      | `br-soft-glitter-bi3hlfka` (`default: true`, `protected: false` [paid plans only], `61.1 MB`, endpoint `ep-quiet-mountain-biryqc4w`, `aws-ap-southeast-1`, PG `18.7`). Contains `duwunstar_platform`, `duwunstar`, `neondb`. Untouched throughout Phase 2.                                                 |
| **`dev`**        | **`COMPLETED` & `VERIFIED`**    | `br-flat-butterfly-bio0oivr` (parent `br-soft-glitter-bi3hlfka`, endpoint `ep-square-pine-bikgjt1n`, PG `18.7`). Full clone renamed to `duwunstar_platform_dev` (`10` tables, `5` migrations) & `duwunstardev` (`68` tables, `68/68 FORCE RLS`, `15` migrations); isolated DEV passwords; 9/9 checks pass. |
| **`uat`**        | **`COMPLETED` & `VERIFIED`**    | `br-damp-river-biqpo6z8` (parent `br-soft-glitter-bi3hlfka`, endpoint `ep-withered-sun-bilf0dd7`, PG `18.7`). Full clone renamed to `duwunstar_platform_uat` (`10` tables, `5` migrations) & `duwunstaruat` (`68` tables, `68/68 FORCE RLS`, `15` migrations); isolated UAT passwords; 9/9 checks pass.    |

---

## 3. DEV / UAT Database Mapping

| Environment                                                  | Platform DB                            | Business DB                  | Runtime Role                                                    | Migration Role                                    | Status                                                                |
| :----------------------------------------------------------- | :------------------------------------- | :--------------------------- | :-------------------------------------------------------------- | :------------------------------------------------ | :-------------------------------------------------------------------- |
| **Local DEV** (`localhost:5432`, PG `15.17`)                 | `duwunstar_platform_dev` (+ `_shadow`) | `duwunstardev` (+ `_shadow`) | `retail_erp_app` (`NOBYPASSRLS`)                                | `retail_erp_migrator`                             | **`VERIFIED`** (`5` + `15` migrations up to date)                     |
| **Local TEST** (`localhost:5432`, PG `15.17`)                | `duwunstar_platform_test`              | `duwunstar_test`             | `retail_erp_app` (`NOBYPASSRLS`)                                | `retail_erp_migrator`                             | **`VERIFIED`** (`16/16` RLS specs pass)                               |
| **Local UAT** (`localhost:5432`, PG `15.17`)                 | `duwunstar_platform_uat`               | `duwunstaruat`               | `retail_erp_app` (`NOBYPASSRLS`)                                | `retail_erp_migrator`                             | **`VERIFIED`** (isolated; untouched)                                  |
| **Neon DEV** (`br-flat-butterfly-bio0oivr`, PG `18.7`)       | `duwunstar_platform_dev`               | `duwunstardev`               | `retail_erp_app` (`NOBYPASSRLS`, `-pooler.`, DEV-only password) | `retail_erp_migrator` (direct, DEV-only password) | **`VERIFIED`** (9/9 post-clone checks + API `/health/ready` `200 OK`) |
| **Neon UAT / Preview** (`br-damp-river-biqpo6z8`, PG `18.7`) | `duwunstar_platform_uat`               | `duwunstaruat`               | `retail_erp_app` (`NOBYPASSRLS`, `-pooler.`, UAT-only password) | `retail_erp_migrator` (direct, UAT-only password) | **`VERIFIED`** (9/9 post-clone checks + API `/health/ready` `200 OK`) |
| **Neon Production** _(Existing)_                             | `duwunstar_platform`                   | `duwunstar`                  | `retail_erp_app` (`NOBYPASSRLS`, `-pooler.`)                    | `retail_erp_migrator` (direct)                    | **`VERIFIED` / UNTOUCHED**                                            |

_(No dedicated tenant database or `duwunstar_pool_01` was created in Phase 2.)_

---

## 4. Files Created and Modified

### Code, Scripts & Workflows

| File                                                                                 | Action   | Status                                   | Summary                                                                                                                                                                                                                                                                      |
| :----------------------------------------------------------------------------------- | :------- | :--------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/common/infrastructure/config/database-target-guard.ts`                 | Modified | `COMPLETED` / `VERIFIED`                 | Added `resolveRuntimeDatabaseEnvironment()`, `assertSafeRuntimeDatabaseEnvironment()`, and `assertSafeMigrationTargetEnvironment()` with strict `DATABASE_ENV`/`VERCEL_ENV`/`NODE_ENV` matching, Preview-to-Production blocking, and `NOBYPASSRLS`/migrator role separation. |
| `apps/api/src/common/infrastructure/config/env.validation.ts`                        | Modified | `COMPLETED` / `VERIFIED`                 | Wired `assertSafeRuntimeDatabaseEnvironment(config)` into NestJS startup `validateEnv()`.                                                                                                                                                                                    |
| `apps/api/src/common/infrastructure/config/database-target-guard.spec.ts`            | Modified | `COMPLETED` / `VERIFIED`                 | Added runtime & migration target validation tests (`20/20` total tests passing).                                                                                                                                                                                             |
| `apps/api/src/common/infrastructure/config/env.validation.spec.ts`                   | Modified | `COMPLETED` / `VERIFIED`                 | Aligned UAT fixtures to UAT DB names and added negative fail-fast tests for Preview→Prod, UAT→Prod, Prod→UAT, DEV→Prod, and privileged runtime roles (`7/7` passing).                                                                                                        |
| `apps/api/scripts/db-migration-check.ts`                                             | Created  | `COMPLETED` / `VERIFIED`                 | Migration history file auditor (`migration_lock.toml`, timestamps, non-empty `migration.sql`) + fail-closed migration target validator + read-only `prisma migrate status` runner.                                                                                           |
| `apps/api/package.json`                                                              | Modified | `COMPLETED` / `VERIFIED`                 | Added `prisma:migrate:check`, `prisma:status:platform`, `prisma:status:business`, and `prisma:status`.                                                                                                                                                                       |
| `infrastructure/database/scripts/bootstrap-neon-roles.sh`                            | Modified | `COMPLETED` / `VERIFIED`                 | Added optional `--target-env` (`development`/`dev`, `uat`, `production`) DB-name guardrail, `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout TO '30s';`, and full role-membership separation assertions (`retail_erp_app` / `retail_erp_migrator`).        |
| `infrastructure/database/scripts/verify-neon-clone.sh`                               | Created  | `COMPLETED` / `VERIFIED`                 | Strictly read-only 9-point post-clone verifier checking DB names, PG versions, `10`/`68` tables, `5`/`15` migrations, `68/68 FORCE RLS`, `NOBYPASSRLS` + role separation, live fail-closed RLS isolation, and `platform.tenant_databases` mapping.                           |
| `.github/workflows/cd-preview.yml`                                                   | Modified | `COMPLETED` / `VERIFIED`                 | Added fail-closed Preview DB isolation gate inspecting `.vercel/.env.preview.local` (blocking Prod DBs, `DATABASE_ENV=production`, direct/admin URLs, and privileged roles) + `$GITHUB_STEP_SUMMARY`.                                                                        |
| `.github/workflows/db-migrate-dev.yml`                                               | Created  | `COMPLETED` / `VERIFIED` _(YAML + bash)_ | Manual `workflow_dispatch` Neon DEV migration workflow (`development` env, concurrency-locked, `dry_run` default `true`, RLS invariant post-check, step summary). Remote execution `PENDING`.                                                                                |
| `.github/workflows/db-migrate-uat.yml`                                               | Created  | `COMPLETED` / `VERIFIED` _(YAML + bash)_ | Manual `workflow_dispatch` Neon UAT migration workflow (`uat` approval-gated env, concurrency-locked, `dry_run` default `true`, RLS invariant post-check, step summary). Remote execution `PENDING`.                                                                         |
| `.env.example`, `.env.uat.example`, `.env.production.example`, `.env.vercel.example` | Modified | `COMPLETED` / `VERIFIED`                 | Documented `DATABASE_ENV` alongside existing canonical variables without introducing duplicate DB URL keys.                                                                                                                                                                  |

### Documentation Deliverables

| File                                                   | Status                   | Purpose                                                                                                                                                                |
| :----------------------------------------------------- | :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `docs/database/PHASE_2_DATABASE_ARCHITECTURE_AUDIT.md` | `COMPLETED` / `VERIFIED` | Pre-change codebase, Prisma, connection factory, workflow, and gap audit.                                                                                              |
| `docs/database/NEON_BRANCHING_STRATEGY.md`             | `COMPLETED`              | Owner-approved full-clone Neon `dev` & `uat` branching plan, DB rename + metadata sync, branch-local password rotation, and 9-point verification runbook.              |
| `docs/database/PHASE_2_REMOTE_READINESS_REPORT.md`     | `COMPLETED`              | Remote full-clone readiness status (`COMPLETED`, `VERIFIED`, `PENDING`, `BLOCKED`) and ordered owner execution runbook.                                                |
| `docs/database/DATABASE_ENVIRONMENT_CONFIGURATION.md`  | `COMPLETED` / `VERIFIED` | Canonical env var map, role privilege boundaries, startup/preview fail-fast matrix, and secret boundaries.                                                             |
| `docs/database/DATABASE_MIGRATION_STRATEGY.md`         | `COMPLETED` / `VERIFIED` | Local DEV → TEST → Neon DEV → Neon UAT → Production promotion flow, concurrency, status commands, and rollback runbook.                                                |
| `docs/database/DATABASE_BACKUP_RESTORE_STRATEGY.md`    | `COMPLETED`              | Solo-developer backup/restore strategy addressing `FORCE RLS` (`BYPASSRLS` backup role), PG 18 client requirement, tested vs. untested commands, and retention policy. |
| `docs/database/PHASE_2_IMPLEMENTATION_REPORT.md`       | `COMPLETED`              | This Phase 2 final report.                                                                                                                                             |

---

## 5. Migration Workflow Summary

- **Platform & Business Histories:** Strictly independent (`5` Platform + `15` Business migrations verified via `prisma:migrate:check -- --files-only`).
- **DEV Workflow (`.github/workflows/db-migrate-dev.yml`):** `workflow_dispatch` (`dry_run: true` default), `concurrency: db-migrate-dev` (`cancel-in-progress: false`), `environment: development`, fail-closed DEV target validation, post-deploy `68/68 FORCE RLS` & `NOBYPASSRLS` check.
- **UAT Workflow (`.github/workflows/db-migrate-uat.yml`):** `workflow_dispatch` (`dry_run: true` default), `concurrency: db-migrate-uat` (`cancel-in-progress: false`), `environment: uat` (manual approval gate), fail-closed UAT target validation, zero Production secrets, post-deploy `68/68 FORCE RLS` & `NOBYPASSRLS` check.
- **Production Workflow (`.github/workflows/cd-production.yml`):** Unchanged (`git diff --stat -- .github/workflows/cd-production.yml` empty).

---

## 6. Backup & Restore Design Summary

- **Local DEV Backups (`VERIFIED`):** Tested `pg_dump -Fc` (as local superuser `$(whoami)` to respect `FORCE RLS` without partial dumps) + `pg_restore --list` verified on `2026-12-15` (`700,808` bytes / `93` TOC entries for Platform; `4,379,961` bytes / `965` TOC entries for Business).
- **Neon DEV / UAT Recovery (`PENDING` remote verification):** Branch-level Neon PITR keeps Platform + Business DBs at a single consistent LSN; inspect via ephemeral PITR branch first before restoring child branch.
- **Logical Off-Provider Backups (`NOT IMPLEMENTED` automation — Phase 3 scope):** Documented in [DATABASE_BACKUP_RESTORE_STRATEGY.md](./DATABASE_BACKUP_RESTORE_STRATEGY.md) requiring ephemeral snapshot branch + `BYPASSRLS` backup role + `postgresql-client-18` + at-rest encryption.

---

## 7. CI/CD Changes Summary

- **Modified:** `.github/workflows/cd-preview.yml` — Added fail-closed Preview DB isolation guard + `$GITHUB_STEP_SUMMARY` (tested live against synthetic Production and UAT `.env.preview.local` fixtures!).
- **Created:** `.github/workflows/db-migrate-dev.yml` and `.github/workflows/db-migrate-uat.yml` — Environment-isolated, concurrency-locked, fail-closed migration workflows with clear step summaries and zero Production secrets.
- **Unchanged:** `.github/workflows/ci-api.yml` (ephemeral PG 16 TEST DBs), `.github/workflows/verify-pg18-compat.yml` (isolated PG 18 TEST container), `.github/workflows/cd-production.yml` (Production), `.github/workflows/security.yml`.

---

## 8. Validation & Test Results (Actual Executed Evidence)

| Check                                        | Exact Command / Scope                                                                                                                       | Status                                   | Observed Count / Notes                                                                                                                                                                                                          |
| :------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------ | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Prisma Validation**                        | `pnpm --filter @retail-erp/api run prisma:validate`                                                                                         | **`VERIFIED`**                           | Both `platform/schema.prisma` & `business/schema.prisma` valid                                                                                                                                                                  |
| **TypeScript Typecheck**                     | `pnpm --filter @retail-erp/api run typecheck`                                                                                               | **`VERIFIED`**                           | `0` errors                                                                                                                                                                                                                      |
| **ESLint**                                   | `pnpm --filter @retail-erp/api run lint` + `eslint` on modified scripts & Prisma configs                                                    | **`VERIFIED`**                           | `0` errors (`1` pre-existing `no-console` warning on `benchmark-pos-checkout.ts:671`)                                                                                                                                           |
| **API Unit + Guard + Env Validation Tests**  | `pnpm --filter @retail-erp/api test`                                                                                                        | **`VERIFIED`**                           | **`69/69` files, `346/346` tests PASSED** (`20/20` in `database-target-guard.spec.ts`, `7/7` in `env.validation.spec.ts`, `0` skipped)                                                                                          |
| **Integration Tests (Dedicated TEST DBs)**   | `pnpm --filter @retail-erp/api run test:integration`                                                                                        | **`VERIFIED`**                           | **`16/16` files, `72/72` tests PASSED** (`46.63s`, `0` skipped); local DEV `platform.tenants` confirmed **`220` before → `220` after**                                                                                          |
| **Migration File & Status Validation**       | `prisma:migrate:check -- --files-only`, `--target-env dev --status`, & negative `--target-env uat` on Prod dummy URL                        | **`VERIFIED`**                           | `platform=5` (`postgresql`), `business=15` (`postgresql`), local DEV up to date, negative Prod target **BLOCKED**                                                                                                               |
| **CI Workflow YAML & Bash Validation**       | `yaml.parse` across all `9` `.github/workflows/*.yml` + `bash -n` on inline scripts + live positive/negative test of `cd-preview.yml` guard | **`VERIFIED`**                           | `9/9` YAML valid; all inline bash valid; Preview guard blocked Prod DB and allowed UAT DB                                                                                                                                       |
| **Script Syntax & Negative Checks**          | `bash -n` on all `5` database shell scripts + negative `bootstrap-neon-roles.sh --target-env dev` on Prod dummy DB                          | **`VERIFIED`**                           | `5/5` bash syntax OK; negative Prod target **BLOCKED**                                                                                                                                                                          |
| **Secret Scanning & Formatting**             | `git ls-files` secret check + secret pattern grep + `prettier --check`                                                                      | **`VERIFIED`**                           | `TRACKED_SECRETS_CLEAN`, `SECRET_SCAN_CLEAN`, Prettier clean                                                                                                                                                                    |
| **Neon DEV & UAT Live 9-Point Verification** | `verify-neon-clone.sh`, `prisma:migrate:check --status`, live NestJS API `/api/v1/health/ready`, & cross-branch credential rejection        | **`VERIFIED`**                           | Both Neon `dev` & `uat` (`PG 18.7`): `10`/`68` tables, `5`/`15` migrations up to date, `68/68 FORCE RLS`, `NOBYPASSRLS`, `unscoped=0`/`foreign=0`/`duwun-star=1`, API `200 OK`, DEV↔UAT fail-fast & password rejection verified |
| **PostgreSQL 18 Live Container Run**         | `validate-pg18-compatibility.sh` / `verify-pg18-compat.yml`                                                                                 | **`BLOCKED` locally / `PENDING` in GHA** | Docker CLI not installed on this Mac; `.github/workflows/verify-pg18-compat.yml` ready for 1-click GitHub Actions execution (Neon PG `18.7` schema/RLS/API live connectivity already verified on `dev` & `uat`)                 |

---

## 9. Remaining Manual Actions

With Neon `dev` (`br-flat-butterfly-bio0oivr`) and Neon `uat` (`br-damp-river-biqpo6z8`) provisioned & verified and Vercel Preview non-secret env vars set, only these owner-side secret-entry & workflow-trigger steps remain:

1. **Vercel Preview Sensitive Env Vars (`PENDING` — `retail-erp-backend` Preview ONLY):**
   - Add `PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_DUWUNSTAR` (from gitignored `.env.neon.uat.local`), fresh Preview-only `JWT_ACCESS_SECRET` & `MFA_ENCRYPTION_KEY`, and your Preview `CORS_ORIGIN`. _(Non-secret `DATABASE_ENV=uat`, `DEFAULT_BUSINESS_DB_KEY=duwunstar`, `TRUST_PROXY_HOPS=1`, `COOKIE_SECURE=true` are already configured on Preview; Production env vars are 100% untouched.)_
2. **GitHub Environments (`PENDING`):**
   - Create/verify GitHub Environment **`development`** with Neon DEV direct migrator URLs from gitignored `.env.neon.dev.local`.
   - Create/verify GitHub Environment **`uat`** with **Required reviewers** enabled and Neon UAT direct migrator URLs from gitignored `.env.neon.uat.local`.
   - Trigger `db-migrate-dev.yml` (`dry_run: true`) and `db-migrate-uat.yml` (`dry_run: true`).
3. **PostgreSQL 18 Container Suite Evidence (`PENDING`):**
   - Run GitHub Actions workflow **`Verify — PostgreSQL 18 Compatibility (Isolated Test Container)`** (`workflow_dispatch`).
4. **Pre-Launch / Deferred Items (By Policy):**
   - Upgrade Neon plan from Free (`6h` PITR, `protected: false`) to a paid plan before launch to enable `7d+` PITR and **Protected branch** lock on `production`.
   - Production credential rotation remains **`PENDING` (Deferred until Production Launch Preparation)** per [PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md](./PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md).
   - Optional local DEV stale tenant cleanup (`218` tenants) remains **`PENDING`** owner execution per [LOCAL_DATABASE_CLEANUP_PLAN.md](./LOCAL_DATABASE_CLEANUP_PLAN.md).

---

## 10. Risks & Limitations

- **Neon Free Plan Retention & Branch Protection (`VERIFIED`):** Current project has `history_retention_seconds = 21600` (`6h` PITR) and `protected: false` (Protected branches require a paid Neon plan). Upgrade before onboarding real Production tenants.
- **No Local Docker Daemon (`BLOCKED` locally):** Live PostgreSQL 18 RLS test container could not be executed locally; mitigated by `.github/workflows/verify-pg18-compat.yml` on GitHub Actions (and live PG `18.7` schema/RLS/API checks already verified on Neon `dev` & `uat`).
- **Automated Off-Provider Encrypted Backups (`NOT IMPLEMENTED` — Phase 3 Scope):** Logical backups for Neon require a scheduled workflow using `postgresql-client-18` + ephemeral snapshot branch + `BYPASSRLS` backup role in Phase 3.
- **Multi-Pool Production Migrations (`NOT IMPLEMENTED` — Phase 3 Scope):** `cd-production.yml` intentionally remains untouched in Phase 2 and still targets a single Business DB until Phase 3 upgrades it ahead of `duwunstar_pool_01`.

---

## 11. Explicit Confirmation: Production Was Untouched

- **Zero SQL connections or write operations** were executed against Neon Production (`br-soft-glitter-bi3hlfka`, `duwunstar_platform` / `duwunstar`). Neon `dev` and `uat` were cloned via Neon's copy-on-write branching control plane only.
- **Zero Production roles, schemas, migrations, or records** were modified, rotated, or deleted.
- **`.env.neon.local`** was neither modified, rotated, deleted, nor printed.
- **Vercel `target: ["production"]` env vars (`10` backend + `2` frontend)** and **`.github/workflows/cd-production.yml`** have **zero changes** (`git diff --stat -- .github/workflows/cd-production.yml` returned empty).
- **Zero Production deployments or migrations** were triggered.

---

## 12. Phase 3 Readiness Recommendation

### Status: **GO FOR PHASE 3** _(After Adding the 4 Vercel Preview & GitHub Env Secrets)_

- **Phase 2 Repository, CI/CD, & Live Neon `dev` / `uat` Provisioning:** **`COMPLETED` & `VERIFIED`** (`346/346` unit/guard tests, `72/72` integration tests, `9/9` CI workflows validated, **live Neon `dev` and `uat` full clones verified on all 9 post-clone criteria including live API `/health/ready` `200 OK` and cross-branch credential isolation**).
- **Quick Owner Handoff (~5 minutes):** Paste the isolated non-Production URLs from your local gitignored `.env.neon.dev.local` / `.env.neon.uat.local` into GitHub Environments (`development`, `uat`) and Vercel Preview (`retail-erp-backend`), then run the dry-run workflows + `verify-pg18-compat.yml`.
- **Phase 3 Next Scope:** Multi-DB migration runner upgrading `cd-production.yml`, optional `dbKey` tenant provisioning, multi-DB `/health/ready`, automated encrypted off-provider PG 18 backups + restore drill, and `promote-tenant-db.sh` UAT rehearsal — paving the safe path to `duwunstar_pool_01` in Phase 4.
