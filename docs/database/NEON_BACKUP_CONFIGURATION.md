# Duwun Star Retail ERP — Neon & Off-Provider Backup Configuration

- **Date:** 2026-12-16
- **Phase Scope:** Phase 3.1 — Automated Database Backup
- **Implemented & Verified Locally:** Registry-driven backup engine (`apps/api/src/modules/database-backup/`), CLI (`apps/api/scripts/db-backup.ts`), AES-256-GCM encryption + SHA-256 manifests, Local & S3-compatible storage adapters, GFS retention planner, Neon snapshot safety guards, and DEV/UAT GitHub Actions workflows.
- **Owner-Dependent Remote Execution (`PENDING APPROVAL`):** Private off-provider S3/R2 bucket provisioning, dedicated Neon backup role approval (`BYPASSRLS` / ephemeral snapshot strategy), and enabling `ENABLE_REMOTE_NEON_BACKUPS=true` + `NEON_SNAPSHOT_BACKUP_APPROVED=true` on DEV/UAT. **Production backups and `.github/workflows/cd-production.yml` remain untouched.**

---

## 1. Backup Architecture Overview

Duwun Star Retail ERP uses a **hybrid backup architecture** that protects both the Platform DB and every active Business DB registered in `platform.tenant_databases`:

1. **Layer A — Neon Provider WAL PITR (Fast Branch-Level Recovery):**
   - Keeps Platform DB and Business DBs on the same Neon branch at one consistent WAL LSN.
   - **Verified Current Limit (Free Plan):** `history_retention_seconds = 21600` (**`6 hours`** PITR) and `protected = false`. Upgrading to a paid Neon plan (`Launch` / `Scale`) is required before Production launch for `7–30 day` PITR and Protected `production` branch lock.
2. **Layer B — Off-Provider Encrypted Logical Backups (`pg_dump -Fc` + AES-256-GCM + Private S3/R2):**
   - **Dynamic Discovery:** Connects read-only (`BEGIN TRANSACTION READ ONLY`) to Platform DB and queries `platform.tenant_databases` for all distinct `ACTIVE` / `READ_ONLY` `db_key` entries. Never hardcodes a single Business DB list.
   - **Strict Guardrails:** Validates `db_key` (`^[a-z][a-z0-9_]{1,63}$`) before env lookup (`BUSINESS_BACKUP_DB_URL_<UPPER_SNAKE_DB_KEY>`), rejects pooled `-pooler.` hosts, rejects `retail_erp_app` everywhere, rejects `retail_erp_migrator` for Business DBs, and rejects Production targets unless explicitly approved.
   - **11-Step Pipeline per Database:**
     1. Discover targets from `platform.tenant_databases`.
     2. Validate target environment, role, direct host, DB name parity, and AES-256 key.
     3. Generate unique `backupId` (`bkp_<env>_<domain>_<dbKey>_<utc>_<hex>`).
     4. Execute `pg_dump --format=custom --no-owner --no-acl` using PG* env vars (`PGOPTIONS="-c default_transaction_read_only=on -c timezone=UTC"`, never passing passwords in CLI argv) inside a `0700` private temporary directory.
     5. Verify archive readability and non-zero TOC entry count via `pg_restore --list`.
     6. Encrypt plaintext dump via streaming Node `node:crypto` **AES-256-GCM** with 12-byte random IV, versioned envelope header (`DSRBKP01` + `keyVersion` + IV) bound as AAD, and 16-byte authentication tag.
     7. Compute streaming SHA-256 checksums for both plaintext dump and encrypted `.dump.enc` artifact, then immediately delete the temporary plaintext dump.
     8. Build and validate an operational `BackupManifest` JSON (`schemaVersion: 1`, strictly rejecting any embedded URLs, passwords, or key tokens).
     9. Upload/write encrypted `.dump.enc` and `.manifest.json` atomically (`0600` locally, or private S3/R2 without any public ACL + optional `AES256`/`aws:kms` SSE).
     10. Verify stored artifact integrity (`LocalBackupStorageAdapter` SHA-256 read-back; `S3BackupStorageAdapter` `HeadObject` size + `sha256` metadata + optional download checksum).
     11. Return structured per-DB results + overall status; any single DB failure results in `overallStatus: "FAILED"` and non-zero exit code `1`. Plaintext temporary directories are removed in `finally` across both success and failure paths.

---

## 2. Neon Role Model & Security Approval Requirements (`VERIFIED` on Neon DEV PG 18.7)

During Phase 3.0 read-only inspection on Neon PG `18.7`, the live role model was verified as:

- **`retail_erp_app` (`rolsuper=false`, `rolbypassrls=false`):** Application runtime role. **MUST NEVER** be used for backups or granted `BYPASSRLS`.
- **`retail_erp_migrator` (`rolsuper=false`, `rolbypassrls=false`):** Schema/table owner for Prisma DDL. Cannot export `FORCE ROW LEVEL SECURITY` Business tables (PostgreSQL intentionally aborts `pg_dump`). **MUST NEVER** be granted `BYPASSRLS`.
- **`neondb_owner` (`rolsuper=false`, `rolbypassrls=true`, member of `neon_superuser`):** Because `neondb_owner` is `NOSUPERUSER`, SQL `CREATE ROLE ... BYPASSRLS` is prohibited on Neon. Only Neon's control plane (Console / Neon API) creates `BYPASSRLS` roles—and attaches `neon_superuser` (which inherits `pg_read_all_data` **and** `pg_write_all_data`).

### Critical Security Trade-Off & Mandatory Mitigations

- **Do NOT assume a read-only endpoint alone strips inherited PostgreSQL privileges from a Neon-created role.** On Neon, any role created via the Neon API inherits `neon_superuser` (which includes `pg_write_all_data`).
- **Required Mitigations Before Remote Neon Backups Are Enabled:**
  1. **Explicit Owner Approval (`REQUIRES OWNER APPROVAL`):** Never create `retail_erp_backup` remotely or create snapshot branches without owner sign-off.
  2. **Ephemeral Snapshot Branch Isolation (`neon-snapshot-guard.ts`):** Create a short-lived copy-on-write snapshot branch (`<env>-backup-snap-<utc>-<hex>`) with a `read_only` compute endpoint + `PGOPTIONS="-c default_transaction_read_only=on"`, dump Platform + Business DBs at one consistent LSN, and delete **only** the ephemeral snapshot branch in cleanup (`assertDeletableNeonSnapshotBranch` refuses `production`, `dev`, `uat`, `main`).
  3. **Client Version Match:** Remote Neon dumps MUST run with **`postgresql-client-18`** (configured in `.github/workflows/db-backup-dev.yml` and `.github/workflows/db-backup-uat.yml`); local Homebrew PG `15.17` cannot dump Neon PG `18.7`.
  4. **Separate Per-Environment Credentials & Rotation:** Keep DEV, UAT, and Production backup credentials and encryption keys strictly isolated in separate GitHub Environments (`development`, `uat`, future `production`). Rotate `BACKUP_ENCRYPTION_KEY` by incrementing `BACKUP_ENCRYPTION_KEY_VERSION` (e.g., `v1` → `v2`) while retaining archived prior keys in your offline password manager to decrypt older archives.

---

## 3. Environment Configuration & Required Secrets

### Database & Encryption Variables

| Variable                          | Scope                                                  | Secret? | Purpose                                                                           |
| :-------------------------------- | :----------------------------------------------------- | :-----: | :-------------------------------------------------------------------------------- |
| `DATABASE_ENV`                    | `test` / `development` / `uat` / `production`          |   No    | Target environment enforced by backup target guard                                |
| `PLATFORM_BACKUP_DATABASE_URL`    | Direct non-pooler URL                                  | **Yes** | Platform DB backup connection (`duwunstar_platform_*`)                            |
| `BUSINESS_BACKUP_DB_URL_<DB_KEY>` | Direct non-pooler URL per registered `db_key`          | **Yes** | e.g., `BUSINESS_BACKUP_DB_URL_DUWUNSTAR`, future `BUSINESS_BACKUP_DB_URL_POOL_01` |
| `BACKUP_ENCRYPTION_KEY`           | 64-char hex or 32-byte base64 (`openssl rand -hex 32`) | **Yes** | Client-side AES-256-GCM key (store copy in offline password manager!)             |
| `BACKUP_ENCRYPTION_KEY_VERSION`   | Plain label (default `v1`)                             |   No    | Recorded in envelope AAD header & manifest for key rotation                       |
| `NEON_BRANCH_ID`                  | Optional metadata (`br-...`)                           |   No    | Recorded in manifest for lineage                                                  |

### Private S3-Compatible Storage Variables (AWS S3 / Cloudflare R2)

| Variable               | Secret? | Notes                                                                                                                                                      |
| :--------------------- | :-----: | :--------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `BACKUP_S3_BUCKET`     |   Yes   | Private bucket name (Block Public Access enabled; bucket versioning recommended)                                                                           |
| `BACKUP_S3_REGION`     |   No    | `auto` for Cloudflare R2, or AWS region (e.g., `ap-southeast-1`)                                                                                           |
| `BACKUP_S3_ENDPOINT`   |   Yes   | Required for Cloudflare R2 / Backblaze B2 / MinIO; omit for standard AWS S3                                                                                |
| `BACKUP_S3_ACCESS_KEY` | **Yes** | Scoped IAM key limited to `s3:PutObject`, `s3:GetObject`, `s3:HeadObject`, `s3:ListBucket` (add `s3:DeleteObject` only when retention pruning is approved) |
| `BACKUP_S3_SECRET_KEY` | **Yes** | Scoped IAM secret key                                                                                                                                      |
| `BACKUP_S3_PREFIX`     |   No    | Optional object key prefix (default `duwunstar-erp`)                                                                                                       |
| `BACKUP_S3_SSE`        |   No    | Optional server-side encryption (`AES256` or `aws:kms`; optional `BACKUP_S3_KMS_KEY_ID`)                                                                   |

### Retention & Workflow Approval Variables

| Variable                          | Default              | Purpose                                                                                                 |
| :-------------------------------- | :------------------- | :------------------------------------------------------------------------------------------------------ |
| `BACKUP_RETENTION_DAILY_DAYS`     | `14`                 | Daily UTC recovery-point window                                                                         |
| `BACKUP_RETENTION_WEEKLY_WEEKS`   | `8`                  | Weekly ISO-week recovery-point window                                                                   |
| `BACKUP_RETENTION_MONTHLY_MONTHS` | `12`                 | Monthly UTC recovery-point window                                                                       |
| `ENABLE_REMOTE_NEON_BACKUPS`      | _(unset = disabled)_ | Must be explicitly set to `"true"` in GitHub Environment to unlock DEV/UAT backup workflows             |
| `NEON_SNAPSHOT_BACKUP_APPROVED`   | _(unset = disabled)_ | Must be explicitly set to `"true"` after owner approves the Neon backup role & snapshot isolation model |

---

## 4. Local Testing Instructions (Isolated Test Databases Only)

Run live local backups **exclusively** against local `duwunstar_platform_test` / `duwunstar_test` into a private temporary directory:

```bash
TMP_STORE="$(mktemp -d)"
LOCAL_SU="$(whoami)"
EPHEMERAL_KEY="$(openssl rand -hex 32)"

BACKUP_ENCRYPTION_KEY="$EPHEMERAL_KEY" \
BACKUP_ENCRYPTION_KEY_VERSION="v1-local" \
PLATFORM_BACKUP_DATABASE_URL="postgresql://${LOCAL_SU}@127.0.0.1:5432/duwunstar_platform_test" \
BUSINESS_BACKUP_DB_URL_DUWUNSTAR="postgresql://${LOCAL_SU}@127.0.0.1:5432/duwunstar_test" \
pnpm --filter @retail-erp/api run db:backup -- \
  --target-env test \
  --storage local \
  --output-dir "$TMP_STORE" \
  --json

# Dry-run retention preview (never deletes by default)
pnpm --filter @retail-erp/api run db:backup -- \
  --retention-plan \
  --target-env test \
  --storage local \
  --output-dir "$TMP_STORE"

rm -rf "$TMP_STORE"
```

---

## 5. Known Limitations & Owner Approval Checklist

- **Remote S3/R2 Execution (`BLOCKED` until provisioned):** Owner must create a private S3/R2 bucket and populate `BACKUP_S3_*` + `BACKUP_ENCRYPTION_KEY` in GitHub Environments (`development`, `uat`).
- **Neon Backup Role (`REQUIRES OWNER APPROVAL`):** Owner must approve creating `retail_erp_backup` (inheriting `neon_superuser`) scoped strictly to ephemeral read-only snapshot branches before enabling `db-backup-dev.yml` / `db-backup-uat.yml`.
- **Restore Execution & DR Drills:** Isolated restore CLI and 7-scenario DR verification are implemented next in **Phase 3.2** (`DISASTER_RECOVERY_RUNBOOK.md`).
- **Production Backups:** Out of scope for Phase 3.1; requires separate owner approval and Neon paid plan upgrade (`7d+` PITR + Protected `production` branch).
