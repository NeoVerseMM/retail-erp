# Duwun Star Retail ERP — Local Database Hygiene & Stale Tenant Cleanup Plan

- **Phase Scope:** Phase 1D — Local Database Hygiene
- **Date:** 2026-12-15
- **Execution Status:** **Inspection & Planning ONLY — ZERO databases or tenant rows were deleted.**
- **Isolation Goal:** Keep local `DEV`, `TEST`, and `UAT` PostgreSQL databases strictly separated so integration tests and POS benchmarks never pollute `duwunstar_platform_dev` / `duwunstardev` again.

---

## 1. Verified Local PostgreSQL Database Inventory (`localhost:5432`)

All counts below were verified via strictly read-only SQL queries against local Homebrew PostgreSQL `15.17`:

| Environment          | Platform DB                         | Business DB                | Shadow DBs                                             | Current State & Purpose                                                                                                                                                     |
| :------------------- | :---------------------------------- | :------------------------- | :----------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local DEV**        | `duwunstar_platform_dev` (`12 MB`)  | `duwunstardev` (`49 MB`)   | `duwunstar_platform_dev_shadow`, `duwunstardev_shadow` | Active local development targets in root `.env`. **Contains `220` tenants (`2` baseline + `218` stale test/benchmark tenants).**                                            |
| **Local TEST**       | `duwunstar_platform_test` (`12 MB`) | `duwunstar_test` (`83 MB`) | None                                                   | Dedicated integration-test & benchmark target now enforced by Phase 1 guardrails (`5/5` Platform & `15/15` Business migrations up to date; `68/68` `FORCE RLS`).            |
| **Local UAT**        | `duwunstar_platform_uat` (`8.5 MB`) | `duwunstaruat` (`12 MB`)   | None                                                   | Local UAT rehearsal databases (isolated from DEV & TEST).                                                                                                                   |
| **Local Prod-Named** | `duwunstar_platform` (`8.5 MB`)     | `duwunstar` (`12 MB`)      | None                                                   | **Naming hazard:** shares exact database names with Neon Production (`duwunstar_platform`, `duwunstar`). Recommended for removal after backup & owner approval (Section 5). |

---

## 2. Verified Inventory of Stale Tenants in Local DEV (`duwunstar_platform_dev`)

Read-only audit via `infrastructure/database/scripts/cleanup-local-dev-test-tenants.sh --dry-run` verified **`220` total tenants** (all `220` routed to `db_key = 'duwunstar'`, `database_name = 'duwunstardev'`):

### 2.1 Protected Baseline Tenants (DO NOT DELETE)

| Slug                | Domain Code | Status   | Workspace Mode | Created Date | Reason to Keep                                                                |
| :------------------ | :---------- | :------- | :------------- | :----------- | :---------------------------------------------------------------------------- |
| `duwun-star`        | `DUWUNSTAR` | `ACTIVE` | `LIVE`         | `2026-11-25` | Primary flagship Duwun Star local development shop (seeded + product catalog) |
| `pilot-electronics` | `PILOT`     | `ACTIVE` | `LIVE`         | `2026-11-25` | Baseline seeded pilot multi-tenant shop from `apps/api/prisma/seed.ts`        |

_(Also protected: Platform super-admin account `superadmin@retail-erp.local`.)_

### 2.2 Stale Integration-Test & Benchmark Tenants Identified (`218` Total)

All `218` non-baseline tenants match the exact regex `^(m[0-9]+|p[0-9]+[a-z]?|sp|it|rp|ddb|bench)-` (`0` unmatched tenants):

| Origin Suite / Script                                                                     | Slug Prefixes                                                                       | Stale Tenant Count | Date Range                  |
| :---------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------- | :----------------: | :-------------------------- |
| `phase4-procurement-attachments.rls.spec.ts` / `shop-ops-phase4-stock-counts.rls.spec.ts` | `p4-alpha` (`14`), `p4-beta` (`14`)                                                 |        `28`        | `2026-11-25` – `2026-12-07` |
| `milestone5-expenses-reports-hardening.rls.spec.ts`                                       | `m5-alpha` (`7`), `m5-beta` (`7`), `m5-gamma` (`7`)                                 |        `21`        | `2026-11-25` – `2026-12-07` |
| `tenant-isolation.rls.spec.ts`                                                            | `it-alpha` (`9`), `it-beta` (`9`)                                                   |        `18`        | `2026-11-25` – `2026-12-07` |
| `roles-permissions-customization.rls.spec.ts`                                             | `rp-alpha` (`9`), `rp-beta` (`9`)                                                   |        `18`        | `2026-11-25` – `2026-12-07` |
| `benchmark-pos-checkout.ts` (`benchmark:pos`)                                             | `bench-1` (`3`), `bench-2` (`3`), `bench-3` (`3`), `bench-4` (`3`), `bench-5` (`3`) |        `15`        | `2026-12-07`                |
| `milestone2-catalog-inventory-procurement.rls.spec.ts`                                    | `m2-alpha` (`7`), `m2-beta` (`7`)                                                   |        `14`        | `2026-11-25` – `2026-12-07` |
| `milestone7-preferences-workspaces-dashboard-bilingual.rls.spec.ts`                       | `m7-alpha` (`7`), `m7-beta` (`7`)                                                   |        `14`        | `2026-11-25` – `2026-12-07` |
| `milestone3-sales-invoices-payments-portal.rls.spec.ts`                                   | `m3-alpha` (`6`), `m3-beta` (`6`)                                                   |        `12`        | `2026-11-25` – `2026-12-07` |
| `milestone4-portal-loyalty-storage-imports.rls.spec.ts`                                   | `m4-alpha` (`6`), `m4-beta` (`6`)                                                   |        `12`        | `2026-11-25` – `2026-12-07` |
| `shop-ops-phase7-pos-prints-dashboard.rls.spec.ts`                                        | `p7-alpha` (`6`), `p7-beta` (`6`)                                                   |        `12`        | `2026-12-07` – `2026-12-14` |
| `shop-profile-user-profile.rls.spec.ts`                                                   | `sp-beta` (`12`)                                                                    |        `12`        | `2026-11-25` – `2026-12-07` |
| `shop-ops-phase2-cash-pin.rls.spec.ts`                                                    | `p2a-alpha` (`5`), `p2a-beta` (`5`)                                                 |        `10`        | `2026-12-06` – `2026-12-07` |
| `dual-database-routing.rls.spec.ts`                                                       | `ddb-susp` (`8`)                                                                    |        `8`         | `2026-11-25` – `2026-12-07` |
| `shop-ops-phase3-daily-closing.rls.spec.ts`                                               | `p3-alpha` (`4`), `p3-beta` (`4`)                                                   |        `8`         | `2026-12-07`                |
| `shop-ops-phase5-precision.rls.spec.ts`                                                   | `p5-alpha` (`4`), `p5-beta` (`4`)                                                   |        `8`         | `2026-12-07`                |
| `shop-ops-phase6-credit-statements.rls.spec.ts`                                           | `p6-alpha` (`4`), `p6-beta` (`4`)                                                   |        `8`         | `2026-12-07`                |
| **Total Stale Tenants**                                                                   | **34 prefixes**                                                                     |     **`218`**      | `2026-11-25` – `2026-12-14` |

> **Root Cause Fixed in Phase 1:** Previously, all `16` `*.rls.spec.ts` files and `benchmark-pos-checkout.ts` called `loadEnv(".env")`, which pointed to `duwunstar_platform_dev` / `duwunstardev`. Phase 1 now enforces local `*_test` databases (`duwunstar_platform_test` / `duwunstar_test`), preventing any new test/benchmark tenants from entering DEV.

---

## 3. Recommended Cleanup Procedure (Requires Owner Approval & Backup First)

Two safe options are available depending on whether you want to preserve custom local DEV records inside `duwun-star` / `pilot-electronics`:

### Option A — Targeted Surgical Cleanup Using Guarded CLI (Preserves Local `duwun-star` & `pilot-electronics` Data)

A dedicated, dry-run-default cleanup script has been prepared at [`infrastructure/database/scripts/cleanup-local-dev-test-tenants.sh`](../../infrastructure/database/scripts/cleanup-local-dev-test-tenants.sh).

**Built-in Script Guardrails:**

- Refuses any `.neon.tech` endpoint or any host other than `localhost` / `127.0.0.1`.
- Refuses any database name other than `duwunstar_platform_dev` and `duwunstardev`.
- Always protects `duwun-star`, `pilot-electronics`, and `superadmin@retail-erp.local`.
- Defaults to `--dry-run` (strictly `BEGIN TRANSACTION READ ONLY`).
- Refuses `--execute` unless BOTH `--backup-dir` (containing non-empty `duwunstar_platform_dev.dump` and `duwunstardev.dump`) AND `--confirm DELETE_LOCAL_DEV_TEST_TENANTS` are provided.
- Deletes `business.*` rows in reverse FK topological order inside one atomic transaction with transaction-scoped `DISABLE/ENABLE TRIGGER USER` (handling the `18` immutable financial ledger trigger tables safely without ever using `session_replication_role = 'replica'`).

**Execution Steps (Run ONLY after Owner Approval):**

1. **Create Timestamped Local Backups First:**
   _(Use your local PostgreSQL superuser — `$(whoami)` for Homebrew PG or `postgres` for Docker — because `business.*` enforces `FORCE ROW LEVEL SECURITY` and `retail_erp_migrator` is `NOBYPASSRLS`, so PostgreSQL rightly rejects `pg_dump` as `retail_erp_migrator` rather than dumping partial rows.)_

   ```bash
   BACKUP_DIR="$HOME/backups/duwunstar-local-dev-$(date +%Y%m%d-%H%M%S)"
   mkdir -p "$BACKUP_DIR"
   pg_dump -h localhost -p 5432 -U "$(whoami)" -Fc -f "$BACKUP_DIR/duwunstar_platform_dev.dump" duwunstar_platform_dev
   pg_dump -h localhost -p 5432 -U "$(whoami)" -Fc -f "$BACKUP_DIR/duwunstardev.dump" duwunstardev
   pg_restore --list "$BACKUP_DIR/duwunstar_platform_dev.dump" >/dev/null
   pg_restore --list "$BACKUP_DIR/duwunstardev.dump" >/dev/null
   ls -lh "$BACKUP_DIR"
   ```

2. **Run Read-Only Dry-Run Audit to Confirm Exact Count:**
   ```bash
   bash infrastructure/database/scripts/cleanup-local-dev-test-tenants.sh --dry-run
   ```
   _(Requires `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` targeting `localhost:5432/duwunstar_platform_dev` and `duwunstardev`.)_
3. **Execute Cleanup With Explicit Confirmation & Verified Backup Directory:**
   ```bash
   bash infrastructure/database/scripts/cleanup-local-dev-test-tenants.sh \
     --execute \
     --backup-dir "$BACKUP_DIR" \
     --confirm DELETE_LOCAL_DEV_TEST_TENANTS
   ```
4. **Verify Post-Cleanup State:**
   - Re-run `--dry-run` and confirm `total_tenants = 2`, `protected_baseline_tenants = 2`, `matched_stale_test_tenants = 0`.
   - Start `pnpm dev:api` and verify login to `DUWUNSTAR` and catalog listing work cleanly.
   - Optionally run `VACUUM ANALYZE;` on `duwunstar_platform_dev` and `duwunstardev` to reclaim disk bloat.

### Option B — Clean Local DEV Rebuild (Simpler If No Custom Local DEV Data Needs Preserving)

If you have no irreplaceable manual records in local `duwunstardev`, you can:

1. Take the same `pg_dump -Fc` backups as Option A Step 1.
2. Recreate clean `duwunstar_platform_dev` and `duwunstardev` via `infrastructure/database/init/01-init-roles-and-schemas.sh`.
3. Run `pnpm --filter @retail-erp/api run prisma:migrate:deploy`.
4. Run `pnpm --filter @retail-erp/api run prisma:seed`, `dev:import:duwunstar`, and `dev:seed:duwunstar`.

---

## 4. Keeping Local `DEV`, `TEST`, and `UAT` Permanently Isolated

| Local Environment | Platform DB               | Business DB      | Allowed Commands                                                                                                     | Enforced Guardrail                                                                                    |
| :---------------- | :------------------------ | :--------------- | :------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------- |
| **DEV**           | `duwunstar_platform_dev`  | `duwunstardev`   | `pnpm dev:api`, `prisma migrate dev/deploy`, `prisma:seed` (`dev`), `dev:import:duwunstar`, `dev:seed:duwunstar`     | Blocked by `test:integration` and `benchmark:pos`                                                     |
| **TEST**          | `duwunstar_platform_test` | `duwunstar_test` | `pnpm --filter @retail-erp/api run test:integration`, `benchmark:pos` (with explicit `*_test` URLs), CI `ci-api.yml` | Automatically wired by `run-integration-tests.ts`; enforced by Vitest `globalSetup` and `test-env.ts` |
| **UAT**           | `duwunstar_platform_uat`  | `duwunstaruat`   | Explicit `NODE_ENV=uat SEED_PROFILE=uat` rehearsals only                                                             | Blocked by `test:integration`, `benchmark:pos`, and `SEED_PROFILE=dev`                                |

### Periodically Resetting Local `*_test` Databases

Local `duwunstar_platform_test` currently holds `752` accumulated test tenants (`duwunstar_test` is `83 MB`). Whenever local `*_test` grows large, you can safely reset ONLY the local `*_test` databases (never DEV/UAT/Prod) by dropping/recreating `duwunstar_platform_test` + `duwunstar_test` via `01-init-roles-and-schemas.sh` (with `CREATE_SHADOW_DB=false`), running `prisma:migrate:deploy`, and running `prisma:seed` against `*_test`.

---

## 5. Optional Follow-Up: Removing Local Production-Named Mirror Databases

Local Homebrew PostgreSQL currently contains two unused databases literally named **`duwunstar_platform`** (`8.5 MB`) and **`duwunstar`** (`12 MB`). Because they share identical names with Neon Production, they create unnecessary operator confusion.

**Recommended Action (After Owner Approval — Do Not Execute Automatically):**

1. Inspect whether any local records inside local `duwunstar_platform` / `duwunstar` are needed; dump backups with `pg_dump -Fc` if unsure.
2. Drop local `duwunstar_platform` and `duwunstar` from `localhost:5432` so no local database ever carries a Production database name.
