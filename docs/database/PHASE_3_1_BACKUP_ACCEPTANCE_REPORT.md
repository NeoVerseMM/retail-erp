# Duwun Star Retail ERP — Phase 3.1 Automated Database Backup Acceptance Report

- **Date:** 2026-12-16
- **Workstream:** Phase 3.1 — Automated Database Backup
- **Overall Workstream Status:** **`COMPLETED` & `VERIFIED` (Local Engine, Tests, Live Test-DB Backup, Workflows & Docs)** · **Remote S3/R2 & Neon Snapshot Execution `BLOCKED` / `REQUIRES OWNER APPROVAL`**
- **Production Safety Confirmation:** **Zero connections, writes, migrations, branch operations, credential changes, or workflow modifications touched Neon Production, `.env.neon.local`, Vercel `production`, or `.github/workflows/cd-production.yml`.**

---

## 1. Acceptance Criteria Verification Matrix (14/14 Met Locally)

|   #    | Acceptance Criterion                             |   Status   | Actual Executed Evidence                                                                                                                                                                                                                                                                                                                  |
| :----: | :----------------------------------------------- | :--------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1**  | Platform DB backup succeeds locally              | `VERIFIED` | Live CLI run on local `duwunstar_platform_test` (`127.0.0.1:5432`, PG `15.17`): `846,833` plaintext bytes → `846,878` encrypted bytes, `79` TOC entries, `207ms`, `COMPLETED` / `VERIFIED`.                                                                                                                                               |
| **2**  | Every registered Business DB is discovered       | `VERIFIED` | Live `PgPlatformRegistryDiscovery` queried `platform.tenant_databases` in `BEGIN TRANSACTION READ ONLY` and dynamically discovered `duwunstar` → `duwunstar_test` (`10,320,104` plaintext bytes → `10,320,149` encrypted bytes, `893` TOC entries, `1005ms`, `68/68 FORCE RLS`).                                                          |
| **3**  | Multiple Business DB backups are supported       | `VERIFIED` | Unit test (`database-backup.service.spec.ts`) dynamically discovered `platform` + `duwunstar` + `pool_01` (`ACTIVE`) while transparently reporting `archived_db` (`SUSPENDED`) in `skippedNonActiveKeys`; backed up all `3` independently.                                                                                                |
| **4**  | Encrypted artifacts can be decrypted correctly   | `VERIFIED` | Both live encrypted test DB artifacts decrypted byte-for-byte via `decryptBackupFile()` using AES-256-GCM (`v1-drill` AAD header) matching `plaintextSha256` and `plaintextSizeBytes`.                                                                                                                                                    |
| **5**  | SHA-256 verification succeeds                    | `VERIFIED` | Both `LocalBackupStorageAdapter.verifyStoredBackup()` and `decryptBackupFile()` verified streaming SHA-256 checksums on live `.dump.enc` artifacts and unit fixtures.                                                                                                                                                                     |
| **6**  | `pg_restore --list` validation succeeds          | `VERIFIED` | `pg_restore --list` passed on both plaintext dumps during backup AND again on both decrypted `.dump` artifacts (`79` Platform TOC entries; `893` Business TOC entries — 100% exact parity).                                                                                                                                               |
| **7**  | Corrupted artifacts are rejected                 | `VERIFIED` | Both live 1-bit tamper test and unit tests rejected corrupted artifacts with `BACKUP_CHECKSUM_MISMATCH` and GCM auth-tag failure (`BACKUP_DECRYPTION_FAILED`), cleaning up partial plaintext output.                                                                                                                                      |
| **8**  | Failed backups produce non-zero exit status      | `VERIFIED` | Missing DB URL (`BACKUP_MISSING_DB_URL`), TOC error (`BACKUP_TOC_VERIFICATION_FAILED`), S3 upload failure (`BACKUP_STORAGE_FAILED`), Production target (`BACKUP_PRODUCTION_FORBIDDEN`), and `retail_erp_app` (`BACKUP_FORBIDDEN_ROLE`) all set `overallStatus: "FAILED"` and exited with code `1` while still reporting other DB results. |
| **9**  | Retention tests protect the last verified backup | `VERIFIED` | Live retention dry-run CLI (`dryRun=true, retained=2, candidates=0, deleted=0`) + unit tests confirmed: dry-run default, last verified backup protected even at year `2035`, corrupted/missing-manifest/cross-environment artifacts protected from deletion.                                                                              |
| **10** | Temporary plaintext files are cleaned up         | `VERIFIED` | Plaintext `.dump` deleted immediately after encryption and private `0700` temp workspace removed in `finally` across both success and failure tests (`readdir(workBaseDir) === []`).                                                                                                                                                      |
| **11** | Production target guards pass                    | `VERIFIED` | Live negative CLI test (`--target-env production`) and unit tests rejected Production env, prod-named DBs, pooled `-pooler.` endpoints, `retail_erp_app`, `retail_erp_migrator` on Business DBs, and remote/Neon hosts in `test` env.                                                                                                     |
| **12** | Typecheck, lint, and relevant tests pass         | `VERIFIED` | `prisma:validate` PASSED · `typecheck` `0` errors · `eslint` `0` errors/warnings · `nest build` PASSED · **`72/72` test files, `366/366` tests PASSED** (`20/20` new Phase 3.1 tests, `0` skipped) · **`11/11` GitHub workflows YAML + `102` bash blocks valid**.                                                                         |
| **13** | Documentation is complete                        | `VERIFIED` | Created [NEON_BACKUP_CONFIGURATION.md](./NEON_BACKUP_CONFIGURATION.md) and updated [DATABASE_BACKUP_RESTORE_STRATEGY.md](./DATABASE_BACKUP_RESTORE_STRATEGY.md).                                                                                                                                                                          |
| **14** | Acceptance report records actual evidence        | `VERIFIED` | This report records actual executed commands, byte sizes, TOC counts, and explicit remote blockers/approval gates.                                                                                                                                                                                                                        |

---

## 2. Files Created & Modified

### Files Created

- `apps/api/src/modules/database-backup/domain/backup.types.ts` — Operational manifest schema, strict validator (blocks embedded secrets/URLs & path traversal), error codes, and secret redactor.
- `apps/api/src/modules/database-backup/domain/backup-crypto.ts` — Streaming `node:crypto` AES-256-GCM envelope encryption/decryption (`DSRBKP01`, versioned AAD header, 12-byte random IV, 16-byte GCM tag, `0600` file permissions) + SHA-256 hashing.
- `apps/api/src/modules/database-backup/domain/backup-target-guard.ts` — Fail-closed Production, role (`retail_erp_app` / `retail_erp_migrator`), direct-endpoint, `db_key`, and environment parity guards.
- `apps/api/src/modules/database-backup/domain/retention-planner.ts` — Configurable GFS retention planner (`14d` daily / `8w` weekly / `12m` monthly, dry-run default, last verified backup & invalid/cross-env artifact protection).
- `apps/api/src/modules/database-backup/domain/neon-snapshot-guard.ts` — Ephemeral Neon snapshot branch planner & deletion guardrails (remote execution disabled until explicit owner approval).
- `apps/api/src/modules/database-backup/infrastructure/backup-storage.port.ts` — Pluggable storage interface + manifest key derivation.
- `apps/api/src/modules/database-backup/infrastructure/local-backup-storage.adapter.ts` — Atomic local storage (`0700`/`0600`, path traversal protection, read-back SHA-256 & manifest verification).
- `apps/api/src/modules/database-backup/infrastructure/s3-backup-storage.adapter.ts` — Private S3-compatible adapter (`@aws-sdk/client-s3`, zero public ACLs, optional `AES256`/`aws:kms` SSE, `HeadObject` + optional stream checksum verification, credential redaction).
- `apps/api/src/modules/database-backup/infrastructure/pg-dump.runner.ts` — Read-only metadata inspection, PG major-version compatibility guard, `pg_dump -Fc` via `PG*` env vars (never exposing passwords in argv), and `pg_restore --list` TOC gate.
- `apps/api/src/modules/database-backup/infrastructure/platform-registry-discovery.ts` — Dynamic `BEGIN TRANSACTION READ ONLY` Business DB discovery from `platform.tenant_databases`.
- `apps/api/src/modules/database-backup/application/database-backup.service.ts` — 11-step backup orchestrator with per-DB failure isolation, guaranteed `finally` plaintext cleanup, and dry-run retention runner.
- `apps/api/scripts/db-backup.ts` — CLI entrypoint (`db:backup` / `db:backup:retention`).
- `apps/api/src/modules/database-backup/domain/database-backup.domain.spec.ts` (`11` tests)
- `apps/api/src/modules/database-backup/infrastructure/backup-storage.adapters.spec.ts` (`5` tests)
- `apps/api/src/modules/database-backup/application/database-backup.service.spec.ts` (`4` tests)
- `.github/workflows/db-backup-dev.yml` — Gated manual DEV backup workflow (`postgresql-client-18`, disabled until explicit owner approval variables are set).
- `.github/workflows/db-backup-uat.yml` — Gated manual UAT backup workflow (`postgresql-client-18`, disabled until explicit owner approval variables are set).
- `docs/database/NEON_BACKUP_CONFIGURATION.md`
- `docs/database/PHASE_3_1_BACKUP_ACCEPTANCE_REPORT.md`

### Files Modified

- `apps/api/package.json` — Added `db:backup` and `db:backup:retention` npm scripts.
- `docs/database/DATABASE_BACKUP_RESTORE_STRATEGY.md` — Synced with Phase 3.1 implementation status and retention policy.

---

## 3. Security & Isolation Verification

- **Zero RLS Weakening:** `68/68` Business tables retain `ENABLE` + `FORCE ROW LEVEL SECURITY`. Neither `retail_erp_app` nor `retail_erp_migrator` was modified or granted `BYPASSRLS`.
- **Zero Credential Leakage:** `PGPASSWORD` is never passed on CLI argv; manifests reject embedded URLs/passwords/tokens; `redactSensitiveBackupText()` strips URLs, `npg_*`, `AKIA*`, and key assignments from errors/logs; repo secret scan returned `SECRET_SCAN_CLEAN`.
- **Zero Remote Infrastructure Mutations:** Zero remote Neon branches, Neon roles, S3 buckets, GitHub secrets, or Production resources were created or modified (`CD_PRODUCTION_UNTOUCHED`).

---

## 4. Remaining Owner Approval Gates & Blockers (For Remote Live Execution)

1. **Private Off-Provider S3/R2 Bucket (`BLOCKED` until owner provisions):** Create a private bucket (Block Public Access ON), create scoped IAM credentials, and save `BACKUP_S3_*` + `BACKUP_ENCRYPTION_KEY` in GitHub Environments (`development`, `uat`).
2. **Neon Dedicated Backup Role & Snapshot Approval (`REQUIRES OWNER APPROVAL`):** Review [NEON_BACKUP_CONFIGURATION.md](./NEON_BACKUP_CONFIGURATION.md) §2 and explicitly approve creating `retail_erp_backup` scoped to ephemeral snapshot branches before setting `ENABLE_REMOTE_NEON_BACKUPS=true` and `NEON_SNAPSHOT_BACKUP_APPROVED=true` on DEV/UAT.
3. **Production Backups & Paid Neon Plan (`REQUIRES OWNER APPROVAL`):** Remains out of scope until separate Production approval and Neon paid plan upgrade (`7d+` PITR + Protected `production` branch).

---

## 5. Next Workstream Readiness

**Phase 3.2 — Restore and Disaster Recovery (`DISASTER_RECOVERY_RUNBOOK.md` + Isolated Restore CLI + 7 DR Scenario Tests):** **SAFE TO BEGIN.** Local encrypted backup artifacts (`duwunstar_platform_test` & `duwunstar_test`) are proven end-to-end and ready to drive isolated restore verification and measured RPO/RTO drills without touching DEV, UAT, or Production.
