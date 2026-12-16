# Duwun Star Retail ERP — Phase 3.6 Production Launch Gate

- **Date:** 2026-12-16
- **Current Production Readiness Decision:** **`NOT READY`**
- **Scope:** Mandatory security, infrastructure, backup/DR, monitoring, operational, and governance gates that MUST be verified and explicitly signed off by the Owner before serving live paying commercial tenants on Production (`duwunstar_platform` / `duwunstar`).

> [!CAUTION]
> **Do NOT mark Production READY based on local test passes.** No Production database mutations, credential rotations, Neon branch changes, or `.github/workflows/cd-production.yml` edits were performed during Phase 3. Every gate below requires explicit Owner approval and live verification evidence.

---

## 1. Production Backup, PITR & Restore Readiness (`BLOCKING`)

- [ ] **Upgrade Neon Plan for Production:** Move off Neon Free plan (`6h` WAL PITR, `protected = false`) to a paid tier providing **`>= 7–30 days` continuous PITR** and enable **Protected Branch** on Neon `production` (`br-soft-glitter-bi3hlfka`).
- [ ] **Provision Isolated Production Backup Storage:** Create a dedicated Production-only private S3/R2 bucket (separate from DEV/UAT) with Block Public Access ON, bucket versioning/Object Lock (recommended), lifecycle retention rules aligned with GFS (`14d` daily / `8w` weekly / `12m` monthly), and least-privilege IAM credentials.
- [ ] **Generate Production-Only `BACKUP_ENCRYPTION_KEY`:** Unique 256-bit key stored in GitHub `production` Environment secret AND an offline/separate owner secret vault (losing this key renders backups unrecoverable).
- [ ] **Approve & Configure Ephemeral-Snapshot Production Backup Role:** Follow [NEON_BACKUP_CONFIGURATION.md](../database/NEON_BACKUP_CONFIGURATION.md) — never grant `BYPASSRLS` to `retail_erp_app` or `retail_erp_migrator`, and never weaken `68/68 FORCE ROW LEVEL SECURITY`.
- [ ] **Execute & Verify Automated Production Backups:** Run at least 3 consecutive scheduled encrypted backups (Platform + every registered Production Business DB) on PG `18.7` client tooling with `verificationStatus = VERIFIED`.
- [ ] **Complete Isolated Production Restore Rehearsal:** Restore an actual Production encrypted backup into an **isolated temporary PG `18.7` target** (never over live Production), verify `10/10` Platform + `68/68` Business tables, `68/68 FORCE RLS`, `129/129` composite FKs, `NOBYPASSRLS`, record real Production RTO/RPO, and destroy the temporary restore target immediately.

---

## 2. Credential, Secret & Environment Hygiene (`BLOCKING`)

- [ ] **Execute Deferred Production Credential Rotation:** Complete every step of [PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md](../database/PRODUCTION_CREDENTIAL_ROTATION_CHECKLIST.md):
  - Rotate `neondb_owner`, `retail_erp_migrator`, and `retail_erp_app` passwords on Neon `production`.
  - Rotate Production `JWT_ACCESS_SECRET`, `MFA_ENCRYPTION_KEY`, and Super-Admin password + TOTP MFA seed.
  - Remove or secure local `.env.neon.local` so Production credentials never sit on a daily-driver development machine.
- [ ] **Verify Strict Environment Separation:** Confirm Vercel `Production` environment variables contain exclusively Production secrets (`DATABASE_ENV=production`, strict `CORS_ORIGIN` with zero `*`, `COOKIE_SECURE=true`), and Vercel `Preview` / `Development` cannot read any Production secret.
- [ ] **Audit GitHub Environment Protections:** Confirm GitHub `production` Environment enforces required manual reviewer approval, branch restriction (`main` only), and zero shared secrets with `development`/`uat`.

---

## 3. Production CI/CD & Migration Safety (`BLOCKING`)

- [ ] **Owner-Approved `.github/workflows/cd-production.yml` Upgrade:** Under explicit Owner approval, upgrade Production migration execution in `cd-production.yml` from single-DB `prisma migrate deploy` to Phase 3.3 `db:migrate:multi --target-env production --deploy --failure-policy stop-on-first-failure` with:
  - Mandatory pre-migration verified backup check.
  - Explicit `ALLOW_PRODUCTION_MIGRATION=true` + GitHub `production` Environment manual reviewer approval.
  - Concurrency lock (`cancel-in-progress: false`) and PostgreSQL advisory lock enforcement.
  - Post-migration automated invariant gate (`68/68 FORCE RLS`, `NOBYPASSRLS`).
- [ ] **Verify Zero-Downtime / Rollback Readiness:** Document and rehearse Vercel Instant Rollback + forward-fix migration policy (never `prisma migrate reset`, never `prisma db push`).

---

## 4. Access Control, Tenant Isolation & Multi-Instance Security (`BLOCKING`)

- [ ] **Live Neon PG `18.7` Production Read-Only Security Audit:** Verify live on Production (read-only catalog check only):
  - `68/68` `ENABLE` + `FORCE ROW LEVEL SECURITY` and `110` policies intact.
  - `129/129` composite `(tenant_id, ...)` FKs intact.
  - `retail_erp_app` & `retail_erp_migrator` both `NOSUPERUSER`, `NOBYPASSRLS`, `NOINHERIT`, `0` memberships.
  - Append-only grants on `audit_logs`, `inventory_movements`, `loyalty_transactions` intact.
- [ ] **Provision Production Managed Redis (`REDIS_URL`):** Required for multi-instance Serverless rate limiting and immediate cross-instance revocation epochs (`SEC-3.4-H01`) on tenant/DB suspension. Verify TLS (`rediss://`) and fail-open behavior.
- [ ] **Confirm Zero Unresolved `CRITICAL` / `HIGH` Security Findings:** Re-run `test:security` and `security.yml` on the release commit.

---

## 5. Monitoring, Alerting & Incident Response (`BLOCKING`)

- [ ] **External Uptime Monitoring:** Configure automated 1-minute probes on Production `GET /api/v1/health/live` and `GET /api/v1/health/ready` with paging on consecutive failures.
- [ ] **Structured Log Drain & Retention:** Configure Vercel Log Drain (or equivalent log sink) ingesting structured JSON logs (`>= 30 days` retention) and verify zero secret/PII leakage in sample Production logs.
- [ ] **Live Alert Delivery Drill:** Configure Production `ALERT_WEBHOOK_URL` (`https://...`) and verify end-to-end delivery for critical alerts (`PLATFORM_DB_UNAVAILABLE`, `BUSINESS_DB_UNAVAILABLE`, `BACKUP_JOB_FAILED`, `HIGH_HTTP_5XX_RATE`, `DB_POOL_SATURATION`).
- [ ] **Baseline Threshold Calibration Plan:** Schedule a 14-day post-launch review to calibrate initial alert thresholds (`500ms`/`1500ms` p95, `5%`/`15%` 5xx, `80%`/`95%` pool utilization) using real Production traffic.
- [ ] **Incident Escalation & Runbook Ownership:** Confirm primary on-call owner contact, Neon support tier, Vercel support path, and direct access to [PHASE_3_5_OPERATIONAL_RUNBOOKS.md](./PHASE_3_5_OPERATIONAL_RUNBOOKS.md) & [DISASTER_RECOVERY_RUNBOOK.md](../database/DISASTER_RECOVERY_RUNBOOK.md).

---

## 6. Pre-Commercial Product & Operational Blockers (`BLOCKING FOR GENERAL LAUNCH`)

From verified repository inspection (`docs/commercial-readiness/MISSING_FEATURES.md`):

- [ ] **Staff Password Recovery & MFA Backup Codes:** Implement owner/super-admin password reset, forgot-password flow, and MFA recovery codes (eliminating manual DB intervention).
- [ ] **Production Email / SMS Notification Adapter:** Replace `InMemoryInvitationDeliveryAdapter` with verified transactional SMTP/Resend/SES (+ optional Myanmar SMS) delivery.
- [ ] **Subscription-to-Tenant Status Synchronization:** Enforce fail-closed quota/status sync when subscriptions are suspended or cancelled.
- [ ] **Durable Background Job Queue:** Replace in-memory `FairTenantJobQueueService` with persistent PostgreSQL/Redis storage for Serverless multi-instance safety.
- [ ] **MMK `currencyScale = 0` Default & Excel Import UI Alignment:** Fix default MMK scale and `/admin/imports` template guidance.

---

## 7. Explicit Owner Sign-Off Record

Production launch remains **`NOT READY`** until all blocking checkboxes above are completed with dated verification evidence and signed below:

| Sign-Off Gate                                              | Owner Approval | Date (UTC) | Evidence Link / Run ID |
| :--------------------------------------------------------- | :------------: | :--------: | :--------------------- |
| Neon Paid Plan + Protected `production` Branch             | `[ ] Pending`  |     —      | —                      |
| Production Credential Rotation Complete                    | `[ ] Pending`  |     —      | —                      |
| Production Encrypted Backup + Isolated Restore Rehearsal   | `[ ] Pending`  |     —      | —                      |
| `cd-production.yml` Multi-DB Migration Upgrade Approved    | `[ ] Pending`  |     —      | —                      |
| Production Monitoring, Log Drain & Alert Delivery Verified | `[ ] Pending`  |     —      | —                      |
| Final Production Go-Live Authorization                     | `[ ] Pending`  |     —      | —                      |
