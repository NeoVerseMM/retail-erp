# Duwun Star Retail ERP — Neon Full-Clone Branching Strategy (DEV & UAT)

- **Updated:** 2026-12-15
- **Phase Scope:** Phase 2 — Database Environment Architecture
- **Supersedes:** Earlier schema-only branching draft.
- **Owner Business Decision (Explicitly Approved):** Duwun Star Retail ERP is currently in the **Development Stage**. The existing Neon `production` branch contains a **development baseline only** (no real customer or live business data). The Project Owner explicitly approves using the existing `production` branch as the source for **full database clones** into Neon `dev` and Neon `uat`.
- **Execution Status:** Strategy, role-bootstrap verification, read-only post-clone verification script, AND **live Neon `dev` (`br-flat-butterfly-bio0oivr`) and `uat` (`br-damp-river-biqpo6z8`) full-clone provisioning + all 9 post-clone verification checks are `COMPLETED` & `VERIFIED`**. Remaining `PENDING` items are sensitive Vercel Preview / GitHub Environment secret entry and dry-run CI triggers (see [PHASE_2_REMOTE_READINESS_REPORT.md](./PHASE_2_REMOTE_READINESS_REPORT.md)).

---

## 1. Target Full-Clone Architecture

```text
Neon Project (steep-rice-***, AWS ap-southeast-1, PostgreSQL 18.7)
├── production  [SOURCE BASELINE — UNTOUCHED, PROTECTED]
│   ├── duwunstar_platform      (10 platform tables, 5 migrations, baseline data)
│   └── duwunstar               (68 business tables, 15 migrations, 68/68 FORCE RLS, baseline data)
│
├── dev         [FULL CLONE FROM production -> RENAMED DBs + DEV-ONLY CREDENTIALS]
│   ├── duwunstar_platform_dev  (10 platform tables, 5 migrations, baseline data, db mapping -> duwunstardev)
│   └── duwunstardev            (68 business tables, 15 migrations, 68/68 FORCE RLS, baseline data)
│
└── uat         [FULL CLONE FROM production -> RENAMED DBs + UAT-ONLY CREDENTIALS]
    ├── duwunstar_platform_uat  (10 platform tables, 5 migrations, baseline data, db mapping -> duwunstaruat)
    └── duwunstaruat            (68 business tables, 15 migrations, 68/68 FORCE RLS, baseline data)
```

_(Dedicated tenant databases and `duwunstar_pool_01` remain out of scope for Phase 2.)_

---

## 2. Mandatory Discovery First (Prevent Duplicate Branches)

**NEVER create a branch before inspecting all existing Neon branches.**

### 2.1 Live Discovery Results (`VERIFIED` via Authenticated `neonctl`)

| Check                                  | Status         | Details                                                                                                                                                                      |
| :------------------------------------- | :------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Authenticated `npx neonctl@latest`     | **`VERIFIED`** | Authenticated on `2026-12-15` against Neon project **Duwun Star** (`steep-rice-***`, `aws-ap-southeast-1`, PG `18.7`, Free plan `history_retention_seconds=21600` = `6h`).   |
| Source `production` branch             | **`VERIFIED`** | `br-soft-glitter-bi3hlfka` (`default: true`, `protected: false` [paid plans only], `61.1 MB`, endpoint `ep-quiet-mountain-biryqc4w`); untouched throughout Phase 2.          |
| Pre-clone `dev` / `uat` branches       | **`VERIFIED`** | Confirmed **`0` pre-existing `dev` or `uat` branches** before cloning (zero duplicates, zero resets/deletions).                                                              |
| Post-clone `dev` branch (`FULL CLONE`) | **`VERIFIED`** | `br-flat-butterfly-bio0oivr` (parent `br-soft-glitter-bi3hlfka`, endpoint `ep-square-pine-bikgjt1n`, DBs `duwunstar_platform_dev` & `duwunstardev`, isolated DEV passwords). |
| Post-clone `uat` branch (`FULL CLONE`) | **`VERIFIED`** | `br-damp-river-biqpo6z8` (parent `br-soft-glitter-bi3hlfka`, endpoint `ep-withered-sun-bilf0dd7`, DBs `duwunstar_platform_uat` & `duwunstaruat`, isolated UAT passwords).    |

### 2.2 Exact Discovery Checklist (Run First in Neon Console or `neonctl`)

```bash
# [UNTESTED — requires authenticated neonctl]
neonctl branches list --project-id "<NEON_PROJECT_ID>"
neonctl databases list --project-id "<NEON_PROJECT_ID>" --branch production
neonctl roles list --project-id "<NEON_PROJECT_ID>" --branch production
```

For **every** existing branch returned, inspect and record:

1. Branch ID, name, parent branch, PostgreSQL version (`18.7`), and **Protected** status.
2. Databases inside each branch (checking for `duwunstar_platform*` / `duwunstar*`).
3. Roles and memberships inside each branch (`retail_erp_app`, `retail_erp_migrator`, `neondb_owner`).

### 2.3 Reuse-or-Create Decision Rule

- **If `production` is NOT marked Protected yet:** Enable **Protected branch** on `production` in Neon Console before anything else.
- **If `dev` or `uat` ALREADY exists:**
  - **STOP — Do NOT create a duplicate branch and do NOT reset/delete it automatically.**
  - Inspect its databases, table counts (`10` / `68`), migration history (`5` / `15`), and roles.
  - If it already matches the target baseline safely, **reuse** it (rename DBs if still prod-named, update `platform.tenant_databases.database_name`, rotate branch-local passwords via `bootstrap-neon-roles.sh`, and verify with `verify-neon-clone.sh`).
  - If it is stale or corrupted and would require reset/deletion, **stop and obtain a separate explicit owner decision** before deleting or resetting any existing branch.

---

## 3. Full Database Clone Execution Plan (DEV & UAT)

### Why Full Clone + `ALTER DATABASE ... RENAME TO ...` Preserves 100% Fidelity

Neon copy-on-write branching copies the entire PostgreSQL storage state at the exact LSN of `production`:

- **Preserves identically:** All `10` Platform tables, `68` Business tables, indexes, composite foreign keys, triggers, extensions (`plpgsql`), `68/68` `ENABLE` + `FORCE ROW LEVEL SECURITY` policies, fine-grained table/sequence grants (including append-only `REVOKE UPDATE, DELETE` on `audit_logs`, `inventory_movements`, `loyalty_transactions`), `_prisma_migrations` (`5` Platform + `15` Business), and baseline rows.
- **Zero migrations needed during cloning:** Because `_prisma_migrations` and schemas are cloned intact, **do NOT run `prisma migrate deploy` during the initial clone operation**.
- **Why `ALTER DATABASE ... RENAME TO ...` is required inside each child branch:** Neon clones inherit the exact parent database names (`duwunstar_platform`, `duwunstar`). Renaming them inside the child branch (`duwunstar_platform_dev`/`duwunstardev` on `dev`, `duwunstar_platform_uat`/`duwunstaruat` on `uat`) preserves 100% of data, RLS, grants, and migration history while making every URL visually unambiguous and compatible with all Phase 1/2 environment guards (`env.validation.ts`, `database-target-guard.ts`, `db-migrate-dev.yml`, `db-migrate-uat.yml`, `seed-config.ts`).

### Step A — Clone & Configure Neon `dev` Branch (`COMPLETED` & `VERIFIED` on `2026-12-15`)

1. **Create full clone branch `dev` from `production`** _(only if Discovery confirmed no `dev` branch exists)_:
   - Neon Console → **Branches → Create branch**: Name = `dev`, Parent = `production`, Include = **All data (Full clone)** _(NOT schema-only)_.
   - Or CLI (`[UNTESTED]`):
     ```bash
     neonctl branches create \
       --project-id "<NEON_PROJECT_ID>" \
       --parent production \
       --name dev
     ```
2. **Capture the NEW `dev` branch's direct hostname (`<DEV_DIRECT_HOST>`) and pooler hostname (`<DEV_POOLER_HOST>`).** Confirm `<DEV_DIRECT_HOST>` is strictly DIFFERENT from the `production` endpoint hostname!
3. **Rename the cloned databases on `dev` ONLY** (connect as `neondb_owner` to `<DEV_DIRECT_HOST>/postgres`, with zero app traffic on `dev`):
   ```sql
   -- [UNTESTED REMOTELY — execute ONLY on <DEV_DIRECT_HOST>/postgres, NEVER on production!]
   ALTER DATABASE duwunstar_platform RENAME TO duwunstar_platform_dev;
   ALTER DATABASE duwunstar RENAME TO duwunstardev;
   ```
4. **Update Platform-to-Business metadata mapping inside `duwunstar_platform_dev`** (connect to `<DEV_DIRECT_HOST>/duwunstar_platform_dev`):
   ```sql
   -- [UNTESTED REMOTELY — execute ONLY on <DEV_DIRECT_HOST>/duwunstar_platform_dev]
   BEGIN;
   UPDATE platform.tenant_databases
   SET database_name = 'duwunstardev', updated_at = now()
   WHERE db_key = 'duwunstar' AND database_name = 'duwunstar';
   SELECT t.slug, td.db_key, td.database_name, td.status
   FROM platform.tenants t JOIN platform.tenant_databases td ON td.tenant_id = t.id;
   COMMIT;
   ```
5. **Isolate DEV Credentials via `bootstrap-neon-roles.sh`** (Section 4 below — rotates `retail_erp_migrator` & `retail_erp_app` passwords strictly inside `dev` branch and verifies `NOBYPASSRLS` + role separation).
6. **Run Read-Only Post-Clone Verification** (Section 6 below — `verify-neon-clone.sh --target-env development`).

### Step B — Clone & Configure Neon `uat` Branch (`COMPLETED` & `VERIFIED` on `2026-12-15`)

1. **Create full clone branch `uat` from `production`** _(only if Discovery confirmed no `uat` branch exists)_:
   - Neon Console → **Branches → Create branch**: Name = `uat`, Parent = `production`, Include = **All data (Full clone)**.
   - Or CLI (`[UNTESTED]`):
     ```bash
     neonctl branches create \
       --project-id "<NEON_PROJECT_ID>" \
       --parent production \
       --name uat
     ```
2. **Capture the NEW `uat` branch's direct hostname (`<UAT_DIRECT_HOST>`) and pooler hostname (`<UAT_POOLER_HOST>`).** Confirm `<UAT_DIRECT_HOST>` is strictly DIFFERENT from both `production` and `dev`!
3. **Rename the cloned databases on `uat` ONLY** (connect as `neondb_owner` to `<UAT_DIRECT_HOST>/postgres`):
   ```sql
   -- [UNTESTED REMOTELY — execute ONLY on <UAT_DIRECT_HOST>/postgres, NEVER on production!]
   ALTER DATABASE duwunstar_platform RENAME TO duwunstar_platform_uat;
   ALTER DATABASE duwunstar RENAME TO duwunstaruat;
   ```
4. **Update Platform-to-Business metadata mapping inside `duwunstar_platform_uat`**:
   ```sql
   -- [UNTESTED REMOTELY — execute ONLY on <UAT_DIRECT_HOST>/duwunstar_platform_uat]
   BEGIN;
   UPDATE platform.tenant_databases
   SET database_name = 'duwunstaruat', updated_at = now()
   WHERE db_key = 'duwunstar' AND database_name = 'duwunstar';
   SELECT t.slug, td.db_key, td.database_name, td.status
   FROM platform.tenants t JOIN platform.tenant_databases td ON td.tenant_id = t.id;
   COMMIT;
   ```
5. **Isolate UAT Credentials via `bootstrap-neon-roles.sh`** (distinct UAT-only passwords, different from both Production and DEV).
6. **Run Read-Only Post-Clone Verification** (`verify-neon-clone.sh --target-env uat`).

---

## 4. Post-Clone Credential & Role Isolation (Verified `bootstrap-neon-roles.sh` Behavior)

Because Neon branches inherit the parent branch's `pg_authid` role password hashes, **DEV and UAT initially share the Production passwords for `retail_erp_app`, `retail_erp_migrator`, and `neondb_owner`** until rotated inside each child branch.

### Verified Behavior of `infrastructure/database/scripts/bootstrap-neon-roles.sh` on Cloned Databases

Code inspection & bash/guard verification confirm `bootstrap-neon-roles.sh` is **safe and idempotent on full cloned databases**:

1. **Fail-Closed Target Guard (`--target-env development` / `--target-env uat`):** Rejects non-matching DB names (e.g., refuses `--target-env development` if pointed at `duwunstar_platform` or `duwunstar`) and rejects `-pooler.` URLs.
2. **Branch-Local Password Rotation:** Executes `ALTER ROLE retail_erp_migrator WITH LOGIN PASSWORD ...` and `ALTER ROLE retail_erp_app WITH LOGIN PASSWORD ... NOBYPASSRLS` inside the child branch's isolated catalog — **zero effect on `production`**.
3. **Preserves Cloned Schema, Data, & Fine-Grained Grants:** Uses `CREATE SCHEMA IF NOT EXISTS` and `ALTER DEFAULT PRIVILEGES` (which apply only to _future_ tables) — **never drops or alters existing cloned tables, rows, ownership, `FORCE RLS` policies, or append-only `REVOKE UPDATE, DELETE` grants on `audit_logs`, `inventory_movements`, `loyalty_transactions`**.
4. **Sets Pooled-Safe Role Parameters:** Applies `timezone = 'UTC'` on both roles and `idle_in_transaction_session_timeout = '30s'` on `retail_erp_app`.
5. **Enforces Strict Role Separation Invariants:** Fails if `retail_erp_app` has `rolsuper = true`, `rolbypassrls = true`, or belongs to `neon_superuser`, `retail_erp_migrator`, or `neondb_owner`, and fails if `retail_erp_migrator` has `rolsuper = true`, `rolbypassrls = true`, or belongs to `neon_superuser`.

### Exact Role-Isolation Commands (`[UNTESTED REMOTELY]` — Generate Distinct Random Passwords Per Branch)

```bash
# --- On DEV branch ONLY (distinct DEV passwords; never print or commit) ---
export NEON_PLATFORM_ADMIN_URL="postgresql://neondb_owner:<DEV_OWNER_PW>@<DEV_DIRECT_HOST>/duwunstar_platform_dev?sslmode=verify-full"
export NEON_BUSINESS_ADMIN_URL="postgresql://neondb_owner:<DEV_OWNER_PW>@<DEV_DIRECT_HOST>/duwunstardev?sslmode=verify-full"
export RETAIL_ERP_MIGRATOR_PASSWORD="<UNIQUE_DEV_MIGRATOR_PW>"
export RETAIL_ERP_APP_PASSWORD="<UNIQUE_DEV_APP_PW>"

bash infrastructure/database/scripts/bootstrap-neon-roles.sh --target-env development
unset NEON_PLATFORM_ADMIN_URL NEON_BUSINESS_ADMIN_URL RETAIL_ERP_MIGRATOR_PASSWORD RETAIL_ERP_APP_PASSWORD

# --- On UAT branch ONLY (distinct UAT passwords; different from both Prod and DEV) ---
export NEON_PLATFORM_ADMIN_URL="postgresql://neondb_owner:<UAT_OWNER_PW>@<UAT_DIRECT_HOST>/duwunstar_platform_uat?sslmode=verify-full"
export NEON_BUSINESS_ADMIN_URL="postgresql://neondb_owner:<UAT_OWNER_PW>@<UAT_DIRECT_HOST>/duwunstaruat?sslmode=verify-full"
export RETAIL_ERP_MIGRATOR_PASSWORD="<UNIQUE_UAT_MIGRATOR_PW>"
export RETAIL_ERP_APP_PASSWORD="<UNIQUE_UAT_APP_PW>"

bash infrastructure/database/scripts/bootstrap-neon-roles.sh --target-env uat
unset NEON_PLATFORM_ADMIN_URL NEON_BUSINESS_ADMIN_URL RETAIL_ERP_MIGRATOR_PASSWORD RETAIL_ERP_APP_PASSWORD
```

- **Also Recommended in Neon Console:** Reset the branch-local `neondb_owner` password inside the `dev` branch and inside the `uat` branch (Neon Console → Branch → Roles → `neondb_owner` → Reset password) so even admin role passwords never overlap with `production`.

---

## 5. Canonical Environment Configuration Mapping

| Environment                  | `DATABASE_ENV` | Platform Runtime URL (`-pooler.`, `retail_erp_app`)    | Business Runtime URL (`-pooler.`, `retail_erp_app`) | Migration URLs (Direct, `retail_erp_migrator`)                               |
| :--------------------------- | :------------- | :----------------------------------------------------- | :-------------------------------------------------- | :--------------------------------------------------------------------------- |
| **DEV**                      | `development`  | `PLATFORM_DATABASE_URL` → `.../duwunstar_platform_dev` | `BUSINESS_DB_URL_DUWUNSTAR` → `.../duwunstardev`    | GitHub `development` env secrets (`duwunstar_platform_dev` / `duwunstardev`) |
| **UAT / Preview**            | `uat`          | `PLATFORM_DATABASE_URL` → `.../duwunstar_platform_uat` | `BUSINESS_DB_URL_DUWUNSTAR` → `.../duwunstaruat`    | GitHub `uat` env secrets (Required Reviewers)                                |
| **Production** _(Untouched)_ | `production`   | Existing Production `PLATFORM_DATABASE_URL`            | Existing Production `BUSINESS_DB_URL_DUWUNSTAR`     | Existing GitHub `production` env secrets                                     |

---

## 6. Post-Clone 9-Point Verification Runbook

After cloning, renaming, updating `platform.tenant_databases`, and isolating credentials on `dev` and `uat`, run the strictly **read-only** verifier script (`infrastructure/database/scripts/verify-neon-clone.sh`, already verified locally against `duwunstar_platform_dev` / `duwunstardev`):

```bash
# Export the branch's 4 isolated URLs (never print), then verify read-only:
bash infrastructure/database/scripts/verify-neon-clone.sh --target-env development
# Repeat with UAT's 4 isolated URLs:
bash infrastructure/database/scripts/verify-neon-clone.sh --target-env uat
```

|  #  | Verification Item                                             | How Verified                                                                                                                                      |
| :-: | :------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------ |
|  1  | Database names & PostgreSQL versions                          | `verify-neon-clone.sh` (`current_database()`, `server_version` = `18.7`)                                                                          |
|  2  | Table counts (`10` Platform, `68` Business)                   | `verify-neon-clone.sh` SQL assertion                                                                                                              |
|  3  | Migration histories (`5` Platform, `15` Business, `0` failed) | `verify-neon-clone.sh` + `pnpm --filter @retail-erp/api run prisma:migrate:check -- --target-env development                                      | uat --status` |
|  4  | RLS policies & `68/68` `ENABLE`/`FORCE RLS`                   | `verify-neon-clone.sh` (`pg_class` + `pg_policies` + `tenant_id` check)                                                                           |
|  5  | Runtime role `NOBYPASSRLS` & role separation                  | `verify-neon-clone.sh` (`pg_roles` + `pg_has_role` assertions)                                                                                    |
|  6  | Live fail-closed tenant isolation as `retail_erp_app`         | `verify-neon-clone.sh` (unscoped=`0`, foreign UUID=`0`, `duwun-star`>=`1`)                                                                        |
|  7  | Platform-to-Business tenant mapping                           | `verify-neon-clone.sh` (`platform.tenant_databases.database_name` equals `duwunstardev` / `duwunstaruat`)                                         |
|  8  | API connectivity                                              | Boot API against DEV/UAT `-pooler.` URLs and confirm `GET /api/v1/health/ready` returns `200 OK`                                                  |
|  9  | DEV & UAT isolation                                           | Confirm DEV URLs fail with `DATABASE_ENV=uat`, UAT URLs fail with `DATABASE_ENV=development`, and `cd-preview.yml` passes Preview isolation check |

---

## 7. Schema Promotion Lifecycle & Explicit Safety Boundaries

### Schema Promotion Flow After Cloning

1. **Local DEV (`localhost:5432`):** Author Prisma migration via `prisma migrate dev` → commit to Git.
2. **Local TEST & GitHub CI (`ci-api.yml`):** Ephemeral `duwunstar_platform_test` / `duwunstar_test` verification.
3. **Neon `dev` (`.github/workflows/db-migrate-dev.yml`):** `dry_run: true` status check → `dry_run: false` deploy + RLS check.
4. **Neon `uat` (`.github/workflows/db-migrate-uat.yml`):** Manual approval gate (`environment: uat`) → `dry_run: true` → `dry_run: false` deploy + RLS check + Preview acceptance.
5. **Neon `production` (Future — `.github/workflows/cd-production.yml`):** Out of scope for Phase 2.

### Explicit Safety Boundaries (NOT Authorized in Phase 2)

This full-clone approval strictly **forbids**:

- Deleting, resetting, or renaming the source `production` branch.
- Resetting or deleting any pre-existing `dev`/`uat` branch without inspection and a separate owner decision.
- Modifying `production` schema or data.
- Rotating or deleting `production` credentials (remains deferred until Production Launch Preparation).
- Running Production migrations.
- Creating `duwunstar_pool_01` or dedicated tenant databases.
- Reusing Production data for DEV/UAT once real customer or shop financial data enters Production (at Production launch, switch to sanitized/synthetic data policy!).
