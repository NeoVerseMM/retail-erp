# Duwun Star Retail ERP — Database Backup & Restore Strategy

- **Date:** 2026-12-15
- **Target Operator:** Solo developer running Duwun Star Retail ERP across Local DEV, Neon DEV, Neon UAT, and Neon Production.
- **Safety Notice:** **Zero restores were executed against any existing database during Phase 2.** Every command below is explicitly tagged as **[TESTED]** (verified on local PostgreSQL `15.17`) or **[UNTESTED]** (requires Neon branch / PG 18 client or isolated restore DB).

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

| Environment                                      | Platform DB              | Business DB                    | Primary Recovery Mechanism                                                                                                              | Secondary / Off-Provider Backup                                                                                                                | Recommended Retention                                                                      |
| :----------------------------------------------- | :----------------------- | :----------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| **Local DEV**                                    | `duwunstar_platform_dev` | `duwunstardev`                 | Manual pre-change `pg_dump -Fc` to `$HOME/backups/`                                                                                     | Reproducible via `prisma:migrate:deploy` + `prisma:seed` + `dev:import:duwunstar`                                                              | Last `3–5` pre-cleanup/pre-refactor dumps (auto-prune older local dumps after 30 days)     |
| **Neon DEV**                                     | `duwunstar_platform_dev` | `duwunstardev`                 | Neon branch PITR (or re-clone from development baseline + rename + re-isolate roles during dev stage)                                   | Not required for ephemeral DEV data (optional ad-hoc dump before big experiments)                                                              | Neon branch default PITR history (typically `6h` Free / `7d` Launch)                       |
| **Neon UAT**                                     | `duwunstar_platform_uat` | `duwunstaruat`                 | Neon branch PITR (`--timestamp` pre-migration instant restore) + pre-migration logical dump if long-running UAT acceptance data matters | Pre-release `pg_dump -Fc` from ephemeral snapshot branch before major UAT releases                                                             | `7 days` PITR + last `2` pre-release UAT dumps                                             |
| **Neon Production** _(Phase 3 Automation Scope)_ | `duwunstar_platform`     | `duwunstar` _(+ future pools)_ | Neon `production` branch PITR (**verify plan window `>= 7 days`**, recommend `14–30 days` for retail accounting)                        | Phase 3 scheduled daily encrypted `pg_dump -Fc` (`age`/KMS) from ephemeral consistent Neon snapshot branch → private off-provider S3/R2 bucket | `7–30 days` continuous WAL PITR; `30` daily + `12` monthly encrypted off-provider archives |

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

### 3.2 Isolated Local Restore Verification Drill — **[UNTESTED — Run ONLY Into Fresh Throwaway Verification DBs]**

Never restore directly into active `duwunstar_platform_dev`, `duwunstardev`, UAT, or Production. Rehearse into dedicated throwaway databases (`*_restore_verify`):

```bash
# [UNTESTED — execute only into isolated throwaway verification DBs]
BACKUP_DIR="$HOME/backups/duwunstar-local-dev-<TIMESTAMP>"
LOCAL_SU="$(whoami)"

createdb -h localhost -p 5432 -U "$LOCAL_SU" -T template0 -E UTF8 duwunstar_platform_restore_verify
createdb -h localhost -p 5432 -U "$LOCAL_SU" -T template0 -E UTF8 duwunstar_business_restore_verify

pg_restore -h localhost -p 5432 -U "$LOCAL_SU" --no-owner --role=retail_erp_migrator \
  -d duwunstar_platform_restore_verify "$BACKUP_DIR/duwunstar_platform_dev.dump"
pg_restore -h localhost -p 5432 -U "$LOCAL_SU" --no-owner --role=retail_erp_migrator \
  -d duwunstar_business_restore_verify "$BACKUP_DIR/duwunstardev.dump"

# Verify table counts, FORCE RLS (68/68), and NOBYPASSRLS access
psql -h localhost -p 5432 -U "$LOCAL_SU" -d duwunstar_business_restore_verify -c "
  SELECT
    count(*)::int AS total_tables,
    count(*) FILTER (WHERE c.relrowsecurity AND c.relforcerowsecurity)::int AS force_rls_tables
  FROM pg_class c JOIN pg_namespace n ON n.oid = c.relnamespace
  WHERE n.nspname = 'business' AND c.relkind = 'r';
"

# Tear down throwaway verification DBs after recording rehearsal evidence
dropdb -h localhost -p 5432 -U "$LOCAL_SU" duwunstar_platform_restore_verify
dropdb -h localhost -p 5432 -U "$LOCAL_SU" duwunstar_business_restore_verify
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
