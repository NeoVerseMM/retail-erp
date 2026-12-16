# Duwun Star Retail ERP — Database Backup & Restore Strategy

- **Date:** 2026-12-16
- **Target Operator:** Solo developer running Duwun Star Retail ERP across Local TEST/DEV, Neon DEV, Neon UAT, and Neon Production.
- **Implementation Status (Phase 3.1):**
  - **Implemented & Verified Locally (Phases 3.1 & 3.2):**
    - Registry-driven encrypted backup engine (`apps/api/src/modules/database-backup/`, `apps/api/scripts/db-backup.ts`), AES-256-GCM encryption + SHA-256 operational manifests, `LocalBackupStorageAdapter`, `S3BackupStorageAdapter` (`@aws-sdk/client-s3`), GFS retention planner (`14d` daily / `8w` weekly / `12m` monthly, dry-run default, last verified backup protection), Neon snapshot safety guardrails, and gated DEV/UAT GitHub Actions workflows (`.github/workflows/db-backup-dev.yml`, `.github/workflows/db-backup-uat.yml`).
    - Isolated encrypted restore CLI (`apps/api/scripts/db-restore.ts`), `DatabaseRestoreService`, `PgRestoreInvariantVerifier`, and automated **7-scenario DR drill suite** (`pnpm --filter @retail-erp/api run test:dr`) — **7/7 scenarios verified live on isolated temporary local PG `15.17` databases with measured lab RPO/RTO and zero leftover drill DBs**. See [DISASTER_RECOVERY_RUNBOOK.md](./DISASTER_RECOVERY_RUNBOOK.md), [NEON_BACKUP_CONFIGURATION.md](./NEON_BACKUP_CONFIGURATION.md), and [PHASE_3_2_DR_ACCEPTANCE_REPORT.md](./PHASE_3_2_DR_ACCEPTANCE_REPORT.md).
  - **Pending Owner Approval / Provisioning:** Private cloud S3/R2 bucket + `BACKUP_S3_*` credentials, Neon dedicated backup role approval (`BYPASSRLS` / ephemeral snapshot branch), remote PG `18.7` restore rehearsal, and Neon paid plan upgrade (`7d+` PITR).
  - **Safety Notice:** **Zero restores were executed against Production, DEV, UAT, or shared TEST databases.** All Phase 3.2 restores ran exclusively against isolated temporary `*_dr_drill_*` databases that were dropped immediately after verification. Every command below is tagged **[TESTED]** or **[UNTESTED]**.

---

## 1. Critical `FORCE ROW LEVEL SECURITY` Backup Rule (Verified by Test)

During Phase 0/1 verification, running `pg_dump -U retail_erp_migrator duwunstardev` **failed intentionally**:

```text
pg_dump: error: query failed: ERROR: query would be affected by row-level security policy for table "audit_logs"
```

**Why This Happens (Good Security Behavior):**

- Every `business.*` table enforces `ENABLE` + `FORCE ROW LEVEL SECURITY` (applying even to table owner `retail_erp_migrator`), and both `retail_erp_app` and `retail_erp_migrator` are `NOBYPASSRLS`.
- `pg_dump` disables row security (`SET row_security = off`) by default so backups never silently drop rows hidden by RLS. PostgreSQL refuses that command for any `NOBYPASSRLS` role!

**Mandatory Backup Permission Rules:**

1. **NEVER use `retail_erp_app` or `retail_erp_migrator` for logical Business DB backups** — and **NEVER** pass `--enable-row-security` to `pg_dump` (it would silently produce an empty `0`-row backup!).
2. **Local PostgreSQL (`localhost:5432`):** Run `pg_dump` as the local superuser (`$(whoami)` on Homebrew PostgreSQL, or `postgres` in Docker).
3. **Neon Cloud (DEV / UAT / Production):**
   - Primary recovery relies on **Neon Branch PITR (WAL continuous history)**, which snapshots physical PostgreSQL storage blocks independent of RLS and keeps `duwunstar_platform*` + `duwunstar*` consistent at the exact same LSN/timestamp!
   - Off-provider logical `pg_dump -Fc` backups MUST connect to a **short-lived ephemeral Neon snapshot branch** using a **`BYPASSRLS` read-only backup role** (or `neondb_owner` scoped strictly to that ephemeral read-only snapshot branch), using **`postgresql-client-18`** (`pg_dump` major version must match Neon PostgreSQL `18.7` — PG 15/16 `pg_dump` refuses to dump PG 18!).
4. **Never store backup credentials in Git, `.env`, or Vercel runtime.** Store backup credentials exclusively in an encrypted password manager or dedicated CI backup secret scope (Phase 3).

---

## 2. Backup Matrix by Environment

| Environment                                    | Platform DB              | Business DB                    | Primary Recovery Mechanism                                                                                                              | Secondary / Off-Provider Backup                                                                                                                                                  | Recommended Retention                                                                                                                               |
| :--------------------------------------------- | :----------------------- | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Local DEV**                                  | `duwunstar_platform_dev` | `duwunstardev`                 | Manual pre-change `pg_dump -Fc` to `$HOME/backups/`                                                                                     | Reproducible via `prisma:migrate:deploy` + `prisma:seed` + `dev:import:duwunstar`                                                                                                | Last `3–5` pre-cleanup/pre-refactor dumps (auto-prune older local dumps after 30 days)                                                              |
| **Neon DEV**                                   | `duwunstar_platform_dev` | `duwunstardev`                 | Neon branch PITR (or re-clone from development baseline + rename + re-isolate roles during dev stage)                                   | Not required for ephemeral DEV data (optional ad-hoc dump before big experiments)                                                                                                | Neon branch default PITR history (typically `6h` Free / `7d` Launch)                                                                                |
| **Neon UAT**                                   | `duwunstar_platform_uat` | `duwunstaruat`                 | Neon branch PITR (`--timestamp` pre-migration instant restore) + pre-migration logical dump if long-running UAT acceptance data matters | Pre-release `pg_dump -Fc` from ephemeral snapshot branch before major UAT releases                                                                                               | `7 days` PITR + last `2` pre-release UAT dumps                                                                                                      |
| **Neon Production** _(Separate Approval Gate)_ | `duwunstar_platform`     | `duwunstar` _(+ future pools)_ | Neon `production` branch PITR (**currently `6h` on Free plan — upgrade to `>= 7 days` before launch**)                                  | Phase 3.1 engine (`db:backup --storage s3`, AES-256-GCM + SHA-256 manifest) via ephemeral snapshot branch → private off-provider S3/R2 bucket (requires separate owner approval) | `7–30 days` continuous WAL PITR; GFS `14` daily + `8` weekly + `12` monthly encrypted off-provider archives (last verified backup always protected) |

### Cross-Database Consistency Rule (Platform + Business)

Because `platform.tenants` / `platform.tenant_databases` / `platform.users` live in the Platform DB while operational retail records live in the Business DB:

- **On Neon:** Keep Platform and Business databases inside the **same Neon branch** per environment so Neon branch-level PITR restores **both** databases to the exact same WAL LSN atomically!
- **For Logical `pg_dump` on Neon:** Always create an ephemeral point-in-time Neon branch first, dump **both** Platform and Business DBs from that frozen instant branch, then delete the ephemeral branch. That prevents cross-DB timestamp drift between dumps.

---

## 3. Tested Local DEV Backup & Verification Commands

### 3.1 Create & Verify Local DEV Backups — **[TESTED on Local PG 15.17, 2026-12-15]**

Verified actual output during Phase 0/1 finalization (`duwunstar_platform_dev.dump`: `700,808` bytes, `93` TOC entries; `duwunstardev.dump`: `4,379,961` bytes, `965` TOC entries):

```bash
BACKUP_DIR="$HOME/backups/duwunstar-local-dev-$(date +%Y%m%d-%H%M%S)"
mkdir -p "$BACKUP_DIR"

# Run as local superuser ($(whoami) on Homebrew PG; use `-U postgres` on Docker)
# so FORCE ROW LEVEL SECURITY Business tables dump completely.
pg_dump -h localhost -p 5432 -U "$(whoami)" -Fc -f "$BACKUP_DIR/duwunstar_platform_dev.dump" duwunstar_platform_dev
pg_dump -h localhost -p 5432 -U "$(whoami)" -Fc -f "$BACKUP_DIR/duwunstardev.dump" duwunstardev

# Verify archive readability & TOC entry counts (read-only)
pg_restore --list "$BACKUP_DIR/duwunstar_platform_dev.dump" | grep -v '^;' | wc -l
pg_restore --list "$BACKUP_DIR/duwunstardev.dump" | grep -v '^;' | wc -l
ls -lh "$BACKUP_DIR"
```

### 3.2 Automated Isolated Local Restore & 7-Scenario DR Drill — **[TESTED on Local PG 15.17, 2026-12-16]**

Never restore directly into active `duwunstar_platform_dev`, `duwunstardev`, UAT, shared TEST, or Production. Use the verified Phase 3.2 tooling (full runbook in [DISASTER_RECOVERY_RUNBOOK.md](./DISASTER_RECOVERY_RUNBOOK.md)):

```bash
# [TESTED 2026-12-16] Runs all 7 isolated DR scenarios + NestJS readiness + RLS checks + automatic cleanup:
pnpm --filter @retail-erp/api run test:dr

# [TESTED 2026-12-16] Single encrypted artifact restore into an empty isolated *_dr_drill_* database:
createdb -h 127.0.0.1 -p 5432 -U "$(whoami)" -T template0 -E UTF8 duwunstar_dr_drill_verify_01
BACKUP_ENCRYPTION_KEY="<64-hex-key>" \
BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR="postgresql://$(whoami)@127.0.0.1:5432/duwunstar_dr_drill_verify_01" \
RESTORE_RUNTIME_APP_URL="postgresql://retail_erp_app:<APP_PW>@127.0.0.1:5432/duwunstar_dr_drill_verify_01" \
pnpm --filter @retail-erp/api run db:restore -- \
  --manifest "/path/to/manifest.json" --storage local --backup-dir "/path/to/store" \
  --allowlist-db duwunstar_dr_drill_verify_01 --json
dropdb -h 127.0.0.1 -p 5432 -U "$(whoami)" duwunstar_dr_drill_verify_01
```

---

## 4. Neon DEV & Neon UAT Recovery Procedures — **[UNTESTED REMOTELY]**

### 4.1 Fast Branch Recovery via Neon PITR (Recommended for DEV & UAT)

1. Identify the exact UTC timestamp `T` immediately before the bad migration or accidental data corruption on `dev` or `uat`.
2. **Verify Non-Destructively First:** In Neon Console (or via `neonctl`), create an ephemeral inspection branch at timestamp `T`:
   ```bash
   # [UNTESTED — requires neonctl auth]
   neonctl branches create \
     --project-id "<NEON_PROJECT_ID>" \
     --parent uat \
     --timestamp "2026-12-15T12:00:00Z" \
     --name uat-restore-verify
   ```
3. Connect read-only to `uat-restore-verify` and confirm:
   - `platform.tenants` & `platform.tenant_databases` integrity
   - `68/68` `FORCE ROW LEVEL SECURITY` on `duwunstaruat`
   - `retail_erp_app` has `rolsuper = false` and `rolbypassrls = false`
   - `prisma migrate status` matches expected schema state
4. **Restore Target Branch (`dev` or `uat` ONLY — NEVER `production` without Phase 3 runbook & owner sign-off):**
   - Use Neon Console **Branch → Restore** (restoring `uat` to timestamp `T`; Neon automatically preserves a backup branch of the pre-restore state).
5. Delete the temporary `uat-restore-verify` branch after verification.

### 4.2 Coordinated Logical Backup of Neon UAT / Production (PG 18 Client Required) — **[UNTESTED — Phase 3 Automation Blueprint]**

```bash
# [UNTESTED — requires postgresql-client-18 (pg_dump 18.x) and ephemeral Neon snapshot branch]
# 1. Create ephemeral snapshot branch at consistent instant (never dump primary compute directly during heavy writes)
neonctl branches create --project-id "<NEON_PROJECT_ID>" --parent uat --name uat-backup-snap

# 2. Dump BOTH databases from the snapshot branch using BYPASSRLS admin/backup role + PG 18 pg_dump
pg_dump --format=custom --no-acl "$NEON_SNAP_PLATFORM_BACKUP_URL" -f "duwunstar_platform_uat.dump"
pg_dump --format=custom --no-acl "$NEON_SNAP_BUSINESS_BACKUP_URL" -f "duwunstaruat.dump"

# 3. Verify archives locally with PG 18 pg_restore --list
pg_restore --list duwunstar_platform_uat.dump >/dev/null
pg_restore --list duwunstaruat.dump >/dev/null

# 4. Encrypt at rest (e.g., age or KMS) before uploading to private S3/R2 bucket, then delete ephemeral branch
neonctl branches delete uat-backup-snap --project-id "<NEON_PROJECT_ID>"
```

---

## 5. Restore Verification Cadence & Evidence Log

Do **not** consider a backup strategy operational until a restore rehearsal has been executed and recorded:

| Cadence                            | Scope                                                                | Required Verification Evidence                                                                                   |
| :--------------------------------- | :------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------- |
| **Before Local DEV Cleanup**       | Local `duwunstar_platform_dev` + `duwunstardev`                      | `pg_dump -Fc` bytes + `pg_restore --list` TOC counts (**VERIFIED `2026-12-15`**)                                 |
| **After Phase 2 Neon UAT Setup**   | Neon `uat` PITR branch creation & verification                       | Recorded timestamp, `prisma:migrate:check -- --target-env uat --status`, `68/68 FORCE RLS` & `NOBYPASSRLS` check |
| **Monthly / Pre-Launch (Phase 3)** | Production off-provider encrypted backup → isolated PG 18 restore DB | Full restore timing (RTO check), row-count parity, `prisma migrate status`, `NOBYPASSRLS` check                  |
