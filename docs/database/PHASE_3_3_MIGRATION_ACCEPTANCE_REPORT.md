# Duwun Star Retail ERP — Phase 3.3 Multi-Database Migration Acceptance Report

- **Date:** 2026-12-16
- **Phase:** Phase 3.3 — Multi-Database Migration Reliability
- **Overall Local Acceptance Status:** **ACCEPTED (LOCAL COMPLETE — REMOTE APPLY GATED PENDING OWNER APPROVAL)**
- **Production Impact:** **NONE** (Production DBs, credentials, branches, and `.github/workflows/cd-production.yml` completely untouched)

---

## 1. Pre-Implementation Audit Summary

Before writing any code, the existing Phase 2, Phase 3.0, Phase 3.1, and Phase 3.2 artifacts and codebase were audited:

- **Prisma 7 Multi-Schema Layout:** Confirmed `apps/api/prisma/platform.config.ts` (`5` committed migrations, `10` tables) and `apps/api/prisma/business.config.ts` (`15` committed migrations, `68` tables with `68/68 ENABLE + FORCE ROW LEVEL SECURITY`) read `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` via environment variables with existing `assertSafePrismaCliTarget()` protection.
- **Registry Schema (`platform.tenant_databases`):** Confirmed `db_key`, `database_name`, `status` (`ACTIVE`, `PROVISIONING`, `READ_ONLY`, `SUSPENDED`), and `tenant_id` FK to `platform.tenants` (`status`, `is_archived_workspace`).
- **Identified Phase 2 Gap:** `prisma:migrate:deploy` and `.github/workflows/db-migrate-{dev,uat}.yml` targeted only a single static `BUSINESS_DIRECT_DATABASE_URL` without registry discovery, per-DB advisory locking outside Prisma, multi-DB failure isolation (`stop-on-first-failure` / `continue-on-failure`), or structured per-database execution summaries.
- **Conflict Check:** No architectural conflicts found. Existing Prisma 7 configs, `database-target-guard.ts`, and `backup.types.ts` redaction utilities were reused directly without creating a parallel migration engine or altering tenant routing.

---

## 2. Implemented & Modified Files

### Created Files

| File                                                                                     | Purpose                                                                                                                |
| :--------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------- |
| `apps/api/src/modules/database-migration/domain/migration.types.ts`                      | Credential-free execution records, run summaries, error codes, and environment normalization                           |
| `apps/api/src/modules/database-migration/domain/advisory-lock.key.ts`                    | Deterministic PostgreSQL two-int32 advisory lock key derivation (`classId = 0x44534D47 !== 72707369`)                  |
| `apps/api/src/modules/database-migration/domain/migration-registry.validator.ts`         | Registry eligibility evaluation, disabled/archived exclusion, conflicting & duplicate DB detection                     |
| `apps/api/src/modules/database-migration/domain/migration-target-guard.ts`               | Fail-closed direct URL, role (`retail_erp_migrator` only), pooler, env, schema parity, and Production approval guards  |
| `apps/api/src/modules/database-migration/infrastructure/migration-registry.reader.ts`    | `READ ONLY` transactional discovery of `platform.tenant_databases JOIN platform.tenants`                               |
| `apps/api/src/modules/database-migration/infrastructure/pg-advisory-lock.manager.ts`     | Session-scoped `pg_try_advisory_lock(int4, int4)` / `pg_advisory_unlock` manager                                       |
| `apps/api/src/modules/database-migration/infrastructure/prisma-migration.executor.ts`    | Prisma 7 subprocess runner (env-only URL injection), PG version check, and post-migration RLS/role verifier            |
| `apps/api/src/modules/database-migration/application/multi-db-migration.service.ts`      | Strictly sequential orchestrator with advisory locking, failure isolation policies, and structured logging             |
| `apps/api/scripts/db-migrate-multi.ts`                                                   | CLI entry point (`--target-env`, `--status` default, `--deploy`, `--failure-policy`, `--json`)                         |
| `apps/api/src/modules/database-migration/domain/database-migration.domain.spec.ts`       | 15 unit tests for advisory lock keys, registry validation, target/role/Prod guards, redaction, and CLI parsing         |
| `apps/api/src/modules/database-migration/application/multi-db-migration.service.spec.ts` | 6 unit tests for sequential ordering, lock release, `LOCK_CONTENTION`, failure isolation, RLS failure, and status mode |
| `apps/api/vitest.migration.config.ts`                                                    | Isolated Vitest config for live local multi-DB integration tests (`*.mig.test.ts`)                                     |
| `apps/api/test/migration/phase3-3-multi-db-migration.mig.test.ts`                        | 5 live local PostgreSQL multi-DB integration tests using auto-dropped temporary `*_mig_*_test` databases               |
| `docs/database/MULTI_DATABASE_MIGRATION_RUNBOOK.md`                                      | Complete operational runbook for multi-DB migrations                                                                   |
| `docs/database/PHASE_3_3_MIGRATION_ACCEPTANCE_REPORT.md`                                 | This acceptance report                                                                                                 |

### Modified Files

| File                                           | Change                                                                                                                                                                                                                           |
| :--------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `apps/api/package.json`                        | Added `db:migrate:multi`, `db:migrate:status:all`, and `test:migration` scripts                                                                                                                                                  |
| `.github/workflows/db-migrate-dev.yml`         | Upgraded to registry-driven sequential `db:migrate:multi`, gated remote apply behind `vars.ENABLE_MULTI_DB_MIGRATION_APPLY == 'true'`, added JSON artifact & Markdown summary table                                              |
| `.github/workflows/db-migrate-uat.yml`         | Upgraded to approval-gated registry-driven sequential `db:migrate:multi`, gated remote apply behind `uat` Environment reviewers + `vars.ENABLE_MULTI_DB_MIGRATION_APPLY == 'true'`, added JSON artifact & Markdown summary table |
| `docs/database/DATABASE_MIGRATION_STRATEGY.md` | Added cross-reference to Phase 3.3 multi-DB orchestrator and runbook                                                                                                                                                             |

**Untouched Protected File Verified:** `git diff --stat -- .github/workflows/cd-production.yml` returned **empty (0 lines changed)**.

---

## 3. Architecture Decisions

1. **Reuse Canonical Prisma 7 Configs:** Each Business DB migration runs `prisma migrate deploy --config prisma/business.config.ts` in an isolated subprocess with `BUSINESS_DIRECT_DATABASE_URL` injected strictly via `childEnv` — preserving all existing `assertSafePrismaCliTarget()` rules and avoiding duplicate DDL runners.
2. **Platform-First Discovery Order:** When `includePlatform` is enabled, Platform DB executes first so any Platform migration affecting `platform.tenant_databases` is applied before Business DB discovery runs. If Platform fails under `stop-on-first-failure`, existing Business DB registrations are still enumerated as `SKIPPED` when readable.
3. **Distinct Advisory Lock Namespace (`0x44534D47`):** Two-int32 session advisory locks prevent multi-process overlap cleanly without colliding with Prisma's internal lock `72707369` or long-running app transactions, and fail fast (`LOCK_CONTENTION`) instead of hanging.
4. **Backward-Compatible Per-Key Resolution:** `BUSINESS_DIRECT_DB_URL_<UPPER_SNAKE_DB_KEY>` is preferred for every shard; `BUSINESS_DIRECT_DATABASE_URL` is accepted only for `DEFAULT_BUSINESS_DB_KEY` (`duwunstar`), ensuring existing single-DB environments work out of the box while multi-shard setups fail closed if a shard URL is missing.
5. **Sequential Default Only:** Parallel rollout is intentionally excluded; sequential rollout minimizes blast radius and ensures deterministic failure attribution.

---

## 4. Verification Evidence (Unit vs. Live Local vs. Remote)

> **Honesty Boundary:** Unit tests verify pure domain/orchestrator logic; live local integration tests verify real PostgreSQL `15.17`, Prisma 7 CLI, real advisory locks, real RLS/role checks, and real CLI execution against temporary local databases. **Remote Neon DEV/UAT multi-DB apply has NOT been executed** and remains gated pending explicit owner approval.

### 4.1 Exact Commands Executed & Observed Results

| Check                                     |          Scope          | Exact Command                                                                                                                                                            | Observed Result                                                                                                       |
| :---------------------------------------- | :---------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------- |
| **Prisma Validation**                     |      Local Schema       | `pnpm --filter @retail-erp/api run prisma:validate`                                                                                                                      | **PASSED** (`platform/schema.prisma` & `business/schema.prisma` valid)                                                |
| **TypeScript Typecheck**                  |         Static          | `pnpm --filter @retail-erp/api run typecheck`                                                                                                                            | **PASSED** (`tsc -p tsconfig.json --noEmit`, 0 errors)                                                                |
| **ESLint**                                |         Static          | `pnpm --filter @retail-erp/api run lint && pnpm --filter @retail-erp/api exec eslint scripts/db-migrate-multi.ts test/migration/phase3-3-multi-db-migration.mig.test.ts` | **PASSED** (0 errors, 0 warnings)                                                                                     |
| **API Production Build**                  |          Build          | `pnpm --filter @retail-erp/api run build`                                                                                                                                | **PASSED** (`nest build`, 0 errors)                                                                                   |
| **Full API Unit Test Suite**              |     Unit (`Vitest`)     | `pnpm --filter @retail-erp/api test`                                                                                                                                     | **PASSED** (`75/75` test files, `392/392` tests in `5.67s`, including `21/21` new Phase 3.3 unit tests)               |
| **Live Local Multi-DB Integration Suite** | **Live Local PG 15.17** | `pnpm --filter @retail-erp/api run test:migration`                                                                                                                       | **PASSED** (`1/1` file, `5/5` live multi-DB tests in `5.91s`, 0 unhandled errors)                                     |
| **Live Read-Only CLI Smoke Test**         | **Live Local PG 15.17** | `db:migrate:multi -- --target-env test --status --json` (against `duwunstar_platform_test` & `duwunstar_test`)                                                           | **PASSED** (`overallStatus: "SUCCEEDED"`, `80ms`, `5/5` Platform, `15/15` Business, `68/68 FORCE RLS`, `NOBYPASSRLS`) |
| **Leftover Temp DB Check**                | **Live Local PG 15.17** | `psql ... "SELECT count(*) FROM pg_database WHERE datname LIKE '%_mig_%' OR datname LIKE '%_dr_drill_%';"`                                                               | **PASSED** (`0` leftover temporary databases)                                                                         |
| **Workflow YAML Validation**              |         Static          | `ruby -ryaml` parse of all `.github/workflows/*.yml`                                                                                                                     | **PASSED** (`11/11` workflow files valid YAML)                                                                        |
| **Protected Prod Workflow Diff**          |           Git           | `git diff --stat -- .github/workflows/cd-production.yml`                                                                                                                 | **PASSED** (`0` changes)                                                                                              |
| **Secret Hygiene Scan**                   |         Static          | Regex scan across all Phase 3.3 files                                                                                                                                    | **PASSED** (`0` real credentials/endpoints; only synthetic `ep-demo` test fixtures)                                   |
| **Remote Neon DEV/UAT Apply**             |       Remote Neon       | _Not executed (gated)_                                                                                                                                                   | **PENDING OWNER APPROVAL** (`ENABLE_MULTI_DB_MIGRATION_APPLY=true`)                                                   |

### 4.2 Live Per-Database Migration Results (`phase3-3-multi-db-migration.mig.test.ts`)

Executed against freshly created temporary local PostgreSQL `15.17` databases (`duwunstar_platform_mig_*_test`, `duwunstar_sharda_mig_*_test`, `duwunstar_shardb_mig_*_test`, all dropped in `afterAll`):

| Database Target                                     | Role                  |    Status Before     |       Mode        |           Result Status            | Migrations Applied |    Advisory Lock    | FORCE RLS |    Role Separation     |
| :-------------------------------------------------- | :-------------------- | :------------------: | :---------------: | :--------------------------------: | :----------------: | :-----------------: | :-------: | :--------------------: |
| `platform` (`duwunstar_platform_mig_*_test`)        | `retail_erp_migrator` | `5` pending (empty)  |     `deploy`      |     `MIGRATED` → `UP_TO_DATE`      |      `5 / 5`       | Acquired & Released |    n/a    | `NOBYPASSRLS` Verified |
| `shard_a` (`duwunstar_sharda_mig_*_test`, `ACTIVE`) | `retail_erp_migrator` | `15` pending (empty) |     `deploy`      |     `MIGRATED` → `UP_TO_DATE`      |     `15 / 15`      | Acquired & Released | `68 / 68` | `NOBYPASSRLS` Verified |
| `shard_b` (`duwunstar_shardb_mig_*_test`, `ACTIVE`) | `retail_erp_migrator` | `15` pending (empty) |     `deploy`      |     `MIGRATED` → `UP_TO_DATE`      |     `15 / 15`      | Acquired & Released | `68 / 68` | `NOBYPASSRLS` Verified |
| `shard_disabled` (`SUSPENDED`)                      | —                     | Excluded by registry | `status`/`deploy` | `EXCLUDED` (`db_status=SUSPENDED`) |    Not touched     |        None         |     —     |           —            |

### 4.3 Live Advisory Lock Contention Results

- Held `pg_try_advisory_lock(0x44534D47, objectId)` on `shard_a` from an independent PostgreSQL session.
- Executed `MultiDbMigrationService.execute({ mode: "deploy", failurePolicy: "stop-on-first-failure" })`.
- Observed in `84ms`: `platform` → `UP_TO_DATE`, `shard_a` → `LOCK_CONTENTION` (`errorCode: "MIGRATION_LOCK_CONTENTION"`, `lock.acquired: false`, zero hang), `shard_b` → `SKIPPED`, `overallStatus: "FAILED"`.
- Released external session lock → re-run immediately succeeded (`overallStatus: "SUCCEEDED"`, `3/3 UP_TO_DATE`).

### 4.4 Live Failure Isolation Results

- Injected a synthetic unresolved failed row (`finished_at = NULL`) into temporary `shard_a`'s `public._prisma_migrations`.
- **`stop-on-first-failure`:** `platform` → `UP_TO_DATE`, `shard_a` → `FAILED` (`MIGRATION_VERIFICATION_FAILED`, advisory lock cleanly released `true`), `shard_b` → `SKIPPED`, `overallStatus: "FAILED"`.
- **`continue-on-failure`:** `platform` → `UP_TO_DATE`, `shard_a` → `FAILED`, `shard_b` → `UP_TO_DATE` (`68/68 FORCE RLS` verified untouched), `overallStatus: "FAILED"`.

### 4.5 Live Read-Only Local TEST Baseline Smoke Check

- Command: `db:migrate:multi -- --target-env test --status --json`
- Result (`80ms`): `duwunstar_platform_test` (`UP_TO_DATE`, `5/5`, latest `20261206230000_0005_refresh_token_expiry_index`) and `duwunstar_test` (`UP_TO_DATE`, `15/15`, latest `20261208223500_0015_customer_sequence_and_sr_prefix`, `68/68 FORCE RLS`, `appRoleNoBypassRls: true`, `migratorRoleNoBypassRls: true`).

---

## 5. Acceptance Criteria Checklist (`15 / 15` Locally Satisfied)

|  #  | Criterion                                          |    Status    | Evidence                                                                                                         |
| :-: | :------------------------------------------------- | :----------: | :--------------------------------------------------------------------------------------------------------------- |
|  1  | Registry discovery works correctly                 | **VERIFIED** | Unit + Live PG test 1 (`totalDiscovered=4, totalEligible=3, totalExcluded=1`)                                    |
|  2  | All eligible databases identified accurately       | **VERIFIED** | Unit (`ACTIVE`/`READ_ONLY` included; `SUSPENDED`/`PROVISIONING`/archived excluded) + Live test 1                 |
|  3  | Advisory locking prevents concurrent execution     | **VERIFIED** | Unit + Live multi-session `pg_try_advisory_lock` contention test 3                                               |
|  4  | Sequential migration execution works               | **VERIFIED** | Unit invocation-order assertion + Live test 2 (`platform -> shard_a -> shard_b`)                                 |
|  5  | Failure isolation is verified                      | **VERIFIED** | Unit + Live test 4 (`shard_a` failure leaves `platform` & `shard_b` uncorrupted)                                 |
|  6  | Stop / continue policies work correctly            | **VERIFIED** | Unit + Live test 4 (`stop-on-first-failure` skips `shard_b`; `continue-on-failure` verifies `shard_b`)           |
|  7  | Migration state verified after execution           | **VERIFIED** | `verifyPostMigrationInvariants()` checks applied/failed counts, RLS, and roles                                   |
|  8  | Production safety guards pass negative tests       | **VERIFIED** | Unit + Live CLI test 5 (`MIGRATION_PRODUCTION_APPROVAL_REQUIRED` & `MIGRATION_PRODUCTION_FORBIDDEN`)             |
|  9  | Runtime & migration role separation intact         | **VERIFIED** | Unit + Live CLI test 5 (`retail_erp_app` blocked with `MIGRATION_FORBIDDEN_ROLE`) + post-migration PG role check |
| 10  | RLS remains enabled and forced                     | **VERIFIED** | Live tests 2 & 4 + CLI smoke test confirm `68/68` `ENABLE` + `FORCE ROW LEVEL SECURITY`                          |
| 11  | Full API test suite passes                         | **VERIFIED** | `75/75` files, `392/392` tests passed                                                                            |
| 12  | Typecheck, lint, Prisma validation, and build pass | **VERIFIED** | All 4 passed with 0 errors                                                                                       |
| 13  | No secrets appear in logs or command arguments     | **VERIFIED** | Env-only subprocess injection + `redactSensitiveBackupText` + unit/live assertions + regex scan                  |
| 14  | Production resources remain untouched              | **VERIFIED** | Zero Production connections/mutations; `cd-production.yml` diff empty                                            |
| 15  | Runbook and acceptance report completed            | **VERIFIED** | `MULTI_DATABASE_MIGRATION_RUNBOOK.md` & this report                                                              |

---

## 6. Remote Resources Changed & Pending Owner Approvals

- **Remote Resources Changed:** **None** (0 Neon branches, 0 remote databases, 0 Vercel settings, 0 GitHub Environments modified).
- **Pending Owner Actions (Optional when ready to enable remote DEV/UAT multi-DB apply):**
  1. Push committed Phase 3.3 changes to `dev` / `uat` / `main` after reviewing.
  2. Test read-only `dry_run: true` dispatch on `.github/workflows/db-migrate-dev.yml` and `.github/workflows/db-migrate-uat.yml`.
  3. Explicitly set GitHub Environment Variable `ENABLE_MULTI_DB_MIGRATION_APPLY=true` in `development` (and separately in `uat`) when approving remote sequential multi-DB apply.
  4. When future Business DB shards are added (beyond Phase 3), add their corresponding `BUSINESS_DIRECT_DB_URL_<UPPER_SNAKE_DB_KEY>` secrets to the target GitHub Environment.

---

## 7. Known Limitations

1. **Local vs. Neon PG Version:** Local live integration tests ran on PostgreSQL `15.17`, while Neon DEV/UAT/Production run PostgreSQL `18.7`. PostgreSQL advisory lock semantics (`pg_try_advisory_lock(int4, int4)`) and Prisma 7 migration history tables are identical across PG 15–18, and the existing PG 18 compatibility workflow (`verify-pg18-compat.yml`) remains green, but live multi-shard execution on Neon PG `18.7` has not yet been run remotely.
2. **Static Workflow Secret Mapping for Future Shards:** GitHub Actions cannot dynamically enumerate arbitrary secret names at runtime; when a second Business DB shard is eventually provisioned (post-Phase 3), its secret reference (`BUSINESS_DIRECT_DB_URL_<KEY>`) must be wired into the workflow `env:` block (or fetched from an approved secret manager).
3. **Production Multi-DB Rollout Out of Scope:** `.github/workflows/cd-production.yml` remains unchanged until explicit owner approval in a dedicated Production launch gate.
