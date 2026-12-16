# Duwun Star Retail ERP — Disaster Recovery Runbook

- **Date:** 2026-12-16
- **Phase Scope:** Phase 3.2 — Restore & Disaster Recovery
- **Tooling Implemented & Verified Locally:** `apps/api/scripts/db-restore.ts` (`pnpm --filter @retail-erp/api run db:restore`), `DatabaseRestoreService`, `PgRestoreInvariantVerifier`, and automated 7-scenario DR drill suite (`pnpm --filter @retail-erp/api run test:dr`).
- **Safety Mandate:** **Never restore directly over Production or over a live source database.** Always restore into a brand-new, empty, isolated database (or ephemeral Neon PITR branch), verify all post-restore invariants, and execute controlled cutover only after explicit owner sign-off.

---

## 1. Recovery Architecture

Duwun Star Retail ERP uses two coordinated recovery tiers:

| Recovery Tier                                       | Mechanism                                                                                  | Scope                                                                            | Best Used For                                                                                                                                     |
| :-------------------------------------------------- | :----------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Tier 1 — Neon Provider PITR**                     | Neon branch point-in-time recovery (copy-on-write WAL LSN)                                 | Atomic Platform + Business DBs on the same Neon branch                           | Fast DEV/UAT/Production rollback within Neon history retention window (**currently `6h` Free plan; upgrade to `>= 7d` before Production launch**) |
| **Tier 2 — Off-Provider Encrypted Logical Restore** | AES-256-GCM encrypted `pg_dump -Fc` + SHA-256 manifest in private S3/R2 → `db:restore` CLI | Individual Platform DB, individual Business DB, or complete multi-DB environment | Beyond Neon PITR retention, accidental Neon branch deletion, provider outage, or isolated DR rehearsal                                            |

### Mandatory 13-Step Restore Pipeline (`DatabaseRestoreService`)

1. Load and strictly validate the backup `.manifest.json` (`schemaVersion: 1`, no embedded URLs/secrets, `backupStatus === "COMPLETED"`, `verificationStatus === "VERIFIED"`).
2. Validate backup encryption key (`BACKUP_ENCRYPTION_KEY`) and version (`encryptionKeyVersion`).
3. Validate restore destination target URL **fail-closed** (`restore-target-guard.ts`): blocks Production manifests/DBs, original source DB overwrite, pooled `-pooler.` endpoints, non-allowlisted names, and `retail_erp_app`.
4. Download encrypted `.dump.enc` into a private `0700` temporary workspace.
5. Verify encrypted artifact SHA-256 checksum against the manifest.
6. Decrypt via AES-256-GCM (`backup-crypto.ts`), authenticating the versioned AAD header (`DSRBKP01`) and 16-byte GCM tag; reject wrong keys or tampered bytes immediately.
7. Verify plaintext SHA-256 and byte length match manifest metadata.
8. Validate archive readability, TOC entry count (`> 0`), and archive PostgreSQL major version via `pg_restore --list`.
9. Inspect live destination DB (`current_database()`, `server_version`, `existingTableCount === 0`, PG major-version compatibility).
10. Restore via `pg_restore --no-owner --no-privileges --exit-on-error` (passing credentials via `PG*` env vars only, never CLI argv) and atomically re-apply canonical ownership (`retail_erp_migrator`) and least-privilege grants (`retail_erp_app`, including append-only `REVOKE UPDATE, DELETE` on `platform.platform_audit_logs`, `business.audit_logs`, `business.inventory_movements`, `business.loyalty_transactions`).
11. Immediately unlink the temporary plaintext `.dump` file.
12. Run full post-restore invariant verification (`PgRestoreInvariantVerifier`): extensions, table counts (`10` Platform / `68` Business), migration history (`5` / `15`, `0` failed), indexes, constraints, `129/129` composite tenant FKs, `68/68` `ENABLE` + `FORCE ROW LEVEL SECURITY`, `68/68` policy coverage, role separation (`NOBYPASSRLS`), live `retail_erp_app` fail-closed RLS check (`unscoped=0`, `foreign=0`), and tenant routing verification.
13. Remove temporary `0700` workspace in `finally` across every success and failure path.

---

## 2. Prerequisites & Backup Selection

Before initiating any restore:

1. **Identify the incident timestamp (UTC)** and select the newest **`VERIFIED`** backup manifest created **before** the incident (check `backupStatus === "COMPLETED"`, `verificationStatus === "VERIFIED"`, `schemaMigrationState.failedCount === 0`).
2. **Retrieve the matching `BACKUP_ENCRYPTION_KEY`** for `manifest.encryptionKeyVersion` from your offline password manager (never paste keys into shell history, chat, or Git).
3. **Confirm PostgreSQL client/server version compatibility:**
   - Destination PostgreSQL major version **must be `>=` source archive major version** (e.g., Neon PG `18.7` archives require a PostgreSQL `18` server and `postgresql-client-18`).
   - Local macOS PG `15.17` restores PG `15` lab/local backups.
4. **Create a brand-new, empty isolated destination database** (e.g., `CREATE DATABASE duwunstar_dr_drill_01 TEMPLATE template0 ENCODING 'UTF8';`). Never point `db:restore` at an active or non-empty database.

---

## 3. Exact Restore Commands

### 3.1 Individual Platform or Business DB Restore — **[TESTED Locally on PG 15.17]**

```bash
# 1. Create an empty isolated destination database
createdb -h 127.0.0.1 -p 5432 -U "$(whoami)" -T template0 -E UTF8 duwunstar_dr_drill_biz_01

# 2. Restore encrypted Business backup & verify all 68 FORCE RLS + role + live RLS invariants
BACKUP_ENCRYPTION_KEY="<64-hex-key-for-manifest-keyVersion>" \
BUSINESS_RESTORE_TARGET_URL_DUWUNSTAR="postgresql://$(whoami)@127.0.0.1:5432/duwunstar_dr_drill_biz_01" \
RESTORE_RUNTIME_APP_URL="postgresql://retail_erp_app:<APP_PW>@127.0.0.1:5432/duwunstar_dr_drill_biz_01" \
pnpm --filter @retail-erp/api run db:restore -- \
  --manifest "/path/to/backup-store/.../bkp_....manifest.json" \
  --storage local \
  --backup-dir "/path/to/backup-store" \
  --allowlist-db duwunstar_dr_drill_biz_01 \
  --json
```

For a **Platform DB** restore, create an empty `*_platform_dr_drill_*` database and export `PLATFORM_RESTORE_TARGET_URL` instead of `BUSINESS_RESTORE_TARGET_URL_<DB_KEY>`.

For **S3/R2 off-provider backups**, pass `--storage s3` with `BACKUP_S3_BUCKET`, `BACKUP_S3_REGION`, `BACKUP_S3_ENDPOINT` (if R2/B2), `BACKUP_S3_ACCESS_KEY`, and `BACKUP_S3_SECRET_KEY` exported (**[UNTESTED remotely — pending owner S3/R2 bucket provisioning]**).

### 3.2 Automated 7-Scenario Local DR Rehearsal — **[TESTED Locally on PG 15.17]**

```bash
pnpm --filter @retail-erp/api run test:dr
```

Exercises all 7 scenarios against temporary `*_dr_drill_*` databases on `127.0.0.1:5432`, verifies real NestJS `PlatformPrismaService` + `TenantConnectionManager` readiness and RLS isolation, logs measured lab RPO/RTO metrics, and automatically drops all temporary drill databases afterward.

---

## 4. Scenario-Specific Recovery Procedures

### 4.1 Accidental Table Deletion or Business DB Corruption (Scenarios 1 & 2)

1. Freeze writes for affected tenant(s) if on a live non-Production branch (`PATCH /api/v1/platform/tenants/:id/database` → `READ_ONLY` and wait `>= 35s` for `TenantConnectionManager`'s 30s route cache to drain).
2. Restore the last pre-incident verified Business DB backup into a fresh isolated database (`db:restore`).
3. Confirm `businessInvariants.tableCount === 68`, `rlsEnabledCount === 68`, `rlsForcedCount === 68`, `tablesWithPoliciesCount === 68`, `liveRlsIsolationPassed === true`, and `roleSeparation.passed === true`.
4. Only after owner verification, cut over the environment's `BUSINESS_DB_URL_<DB_KEY>` (and `platform.tenant_databases.database_name`) to the verified database and confirm `GET /api/v1/health/ready` returns `200 OK`.

### 4.2 Platform DB Recovery (Scenario 3)

1. Restore the last pre-incident verified Platform backup into an empty isolated `*_platform_*` database.
2. Confirm `platformInvariants.tableCount === 10`, `appliedMigrationCount === 5`, `failedMigrationCount === 0`, `baselineSuperadminPresent === true`, `baselinePlanCount >= 1`, and `orphanTenantsWithoutDb === 0`.
3. Verify `platform.tenant_databases` entries match every active Business DB before switching `PLATFORM_DATABASE_URL`.

### 4.3 Full Environment Recovery (Scenario 5)

1. Restore the Platform DB and **every** active Business DB registered in `platform.tenant_databases` from backup manifests taken at the same snapshot instant (`restoreFullEnvironment`).
2. Confirm `tenantRouting.passed === true` (zero missing `db_key`s) and verify `PlatformPrismaService.checkReadiness()` + `TenantConnectionManager.checkReadiness()` return `true` as `retail_erp_app`.
3. Confirm `GET /api/v1/health/ready` returns `200 OK` before reopening traffic.

### 4.4 Incorrect Tenant Mapping Recovery (Scenario 6)

1. Symptom: `TenantConnectionManager` fails closed with `TENANT_DATABASE_UNAVAILABLE` (or `INVALID_TENANT_DB_KEY`), logged under `retail_erp_tenant_routing_failures_total`.
2. Inspect `platform.tenant_databases` in a read-only transaction to identify the incorrect `db_key` or `database_name`.
3. Correct the mapping via controlled Platform admin update (`PATCH /api/v1/platform/tenants/:id/database` or audited SQL transaction), wait `>= 35s` (or invalidate route cache), and verify tenant reads/writes succeed under RLS.

### 4.5 Failed Migration Recovery (Scenario 7)

1. **Never** run `prisma migrate reset` or manually drop tables on a live environment.
2. Inspect `public._prisma_migrations` (`WHERE finished_at IS NULL OR rolled_back_at IS NOT NULL`) to confirm the failed migration.
3. For Neon DEV/UAT within PITR window: create an ephemeral Neon PITR inspection branch at timestamp `T` immediately prior to migration, verify `0` failed migrations and `68/68 FORCE RLS`, then restore the child branch.
4. For logical backup recovery: restore the pre-migration verified backup into a fresh empty database, confirm `failedMigrationCount === 0` and full invariants, fix the migration SQL in Git, test locally first, then re-deploy.

---

## 5. Measured RPO & RTO (Local Lab Baseline vs. Production Reality)

> [!IMPORTANT]
> **Laboratory measurements below were measured on local PostgreSQL `15.17` (`duwunstar_platform_test` ~`847 KB`, `duwunstar_test` ~`10.3 MB`). They are NOT Production SLA guarantees.** Remote Neon PG `18.7` + S3/R2 download + larger data volumes will increase actual Production RTO; remote Production RPO/RTO cannot be claimed until measured against remote backups on a paid Neon plan + private S3/R2 bucket.

| Metric                                                               | Measured Local Lab Drill (`2026-12-16`, PG `15.17`) | Target Production Objective (Requires Paid Neon + Scheduled S3 Backups)                                                                                                            |
| :------------------------------------------------------------------- | :-------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Platform DB Restore (`10` tables, `5` migrations)**                | `158 ms` restore + `18 ms` verification             | `< 5 minutes` (Neon PITR) / `< 15 minutes` (S3 logical restore)                                                                                                                    |
| **Business DB Restore (`68` tables, `68/68 FORCE RLS`, ~`10.3 MB`)** | `1,757 ms` restore + `26 ms` verification           | `< 5 minutes` (Neon PITR) / `< 30 minutes` (S3 logical restore)                                                                                                                    |
| **Full Environment Recovery (Platform + Business + Routing)**        | `2,092 ms` total (`Scenario 5`)                     | `< 30 minutes` (measured after remote PG 18 + S3 drill)                                                                                                                            |
| **Measured Lab RPO (Backup Age at Drill Recovery)**                  | `13.8 s` (`13,755 ms` between backup & drill)       | Neon PITR: near-zero WAL seconds (currently **`6h` max history** on Free plan; target `>= 7–30 days` on paid plan); Off-provider S3 logical backup: `<= 24 hours` (daily schedule) |

---

## 6. Post-Restore Verification Checklist (Must All Pass Before Cutover)

- [ ] `roleSeparation.passed === true` (`retail_erp_app` & `retail_erp_migrator` are `NOSUPERUSER`, `NOBYPASSRLS`, isolated from each other and from `neondb_owner`/`neon_superuser`)
- [ ] Platform DB: `10` tables, `5` migrations (`0` failed), `superadmin@retail-erp.local` + baseline plans intact, `0` orphan tenants
- [ ] Business DB: `68` tables, `15` migrations (`0` failed), `68/68` `ENABLE` + `FORCE ROW LEVEL SECURITY`, `68/68` tables covered by `pg_policies`, `129/129` composite tenant FKs
- [ ] Append-only grants enforced (`retail_erp_app` has NO `UPDATE`/`DELETE` on `platform.platform_audit_logs`, `business.audit_logs`, `business.inventory_movements`, `business.loyalty_transactions`)
- [ ] Live fail-closed RLS check as `retail_erp_app`: unscoped = `0`, foreign UUID = `0`, valid tenant returns own rows
- [ ] Live NestJS `PlatformPrismaService.checkReadiness()` and `TenantConnectionManager.checkReadiness()` return `true`
- [ ] Zero leftover temporary plaintext files or drill databases

---

## 7. Failure Handling, Escalation & Owner-Dependent Remote Gaps

- **If checksum or GCM decryption fails:** Stop immediately; do not force-restore. Select the next-older verified manifest and investigate storage corruption or key-version mismatch.
- **If destination is non-empty or guard blocks target:** Stop; verify environment variables and provision a clean empty target database.
- **If any post-restore invariant fails:** Reject the restored database (`status: "FAILED"`), preserve logs (credential-free) for root-cause analysis, and do not switch traffic.
- **Owner-Dependent Remote Requirements (`PENDING`):**
  1. Provision private off-provider S3/R2 bucket and `BACKUP_S3_*` + `BACKUP_ENCRYPTION_KEY` secrets.
  2. Approve Neon dedicated backup role (`retail_erp_backup` on ephemeral read-only snapshot branches).
  3. Upgrade Neon plan from Free (`6h` PITR, `protected: false`) to a paid plan (`>= 7d` PITR + Protected `production`) before onboarding live Production customers.
  4. Re-measure Production-scale RPO/RTO on Neon PG `18.7` + S3/R2 before Production launch.
