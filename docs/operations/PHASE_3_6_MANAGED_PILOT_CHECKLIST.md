# Duwun Star Retail ERP — Phase 3.6 Managed Pilot & Remote Readiness Checklist (DEV / UAT)

- **Date:** 2026-12-16
- **Managed Pilot Verdict:** **`READY WITH CONDITIONS`** _(Internal DEV/UAT testing approved; Items 2 & 3 owner-deferred for internal testing and remain mandatory before onboarding real paying pilot shops)_
- **Target Scope:** Remote DEV (`duwunstardev`) and UAT (`duwunstaruat`) verification prior to onboarding 1–3 controlled pilot retail shops.
- **Status Legend:**
  - `LOCALLY VERIFIED` — Proven via executed local tests on PostgreSQL `15.17`.
  - `REMOTELY VERIFIED` — Proven live against remote Vercel / Neon PostgreSQL `18.7`.
  - `OWNER-DEFERRED (Internal DEV/UAT)` — Intentionally deferred by Owner for internal DEV/UAT testing without real shop data; **remains mandatory before real pilot shop onboarding / Production**.
  - `OWNER ACTION REQUIRED` — Requires explicit owner approval, provisioning, credentials, or manual execution.
  - `NOT APPLICABLE` — Out of scope for the controlled Managed Pilot stage.

> [!IMPORTANT]
> Do **not** execute any of these DEV/UAT rehearsal steps against Neon Production (`duwunstar_platform` / `duwunstar`) or modify `.github/workflows/cd-production.yml`.

---

## 1. Remote Infrastructure & Neon PG `18.7` Readiness (DEV & UAT)

|  #  | Gate Item                                                                                                                                                                           |           Status            | Verification / Action Required                                                                                                                                                                                                   |
| :-: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 1.1 | Neon `dev` (`duwunstar_platform_dev`, `duwunstardev`) and `uat` (`duwunstar_platform_uat`, `duwunstaruat`) branches provisioned on PG `18.7` with `68/68 FORCE RLS` & `NOBYPASSRLS` |   **`REMOTELY VERIFIED`**   | Confirmed in Phase 2 (`PHASE_2_REMOTE_READINESS_REPORT.md`) and `verify-pg18-compat.yml`.                                                                                                                                        |
| 1.2 | Commit and push Phase 3.0–3.5 changes to `dev` and `uat` branches (after owner review)                                                                                              |   **`REMOTELY VERIFIED`**   | Pushed to `dev` & `uat` at commit `64b7132` (`main` untouched at `8ec6253`).                                                                                                                                                     |
| 1.3 | Verify Vercel `retail-erp-backend` & `retail-erp-frontend` deployments on DEV and UAT boot cleanly with `validateEnv()`                                                             |   **`REMOTELY VERIFIED`**   | DEV (`dpl_Fsbt6PMYAVAa7xhd52Dngaivs1PC` / `dpl_3i2kz3CrhTGC9LJHY3n2Mm1GuUAb`) & UAT (`dpl_9db71oAdCzhaanvNaLrVFYMnQkZJ` / `dpl_5CS2ZhbpKAUA7tCiEx8oYLthzLmA`) deployed `READY` with zero startup errors (`validateEnv()` clean). |
| 1.4 | Run read-only multi-DB migration status check on Neon DEV & UAT (`db-migrate-dev.yml` / `db-migrate-uat.yml` with `dry_run: true`)                                                  |   **`REMOTELY VERIFIED`**   | Owner executed **DB — Neon DEV Migrations** & **DB — Neon UAT Migrations** on GitHub Actions (`dry_run: true`) against Neon PG `18.7`.                                                                                           |
| 1.5 | Explicitly approve remote multi-DB migration apply (`ENABLE_MULTI_DB_MIGRATION_APPLY=true`) in GitHub Environments `development` and `uat`                                          | **`OWNER ACTION REQUIRED`** | Required before future schema changes deploy through Phase 3.3 orchestrator; keep `uat` protected with required reviewer approval.                                                                                               |
| 1.6 | Local DB cleanup (`218` stale test tenants in local DEV DB per `LOCAL_DATABASE_CLEANUP_PLAN.md`)                                                                                    |    **`NOT APPLICABLE`**     | Local workstation hygiene only; does not affect remote Neon DEV/UAT.                                                                                                                                                             |

---

## 2. Encrypted Remote Backup & Isolated Restore Rehearsal

|  #  | Gate Item | Status | Verification / Action Required |
| :-: | :-------- | :----: | :----------------------------- |

> [!WARNING]
> **Owner Deferral Note (Items 2.2–2.6):** Deferred by Owner for internal DEV/UAT testing only. Note that private S3/R2 storage here holds **encrypted PostgreSQL database dumps (`.dump.enc` + `.manifest.json`)** — independent of product image uploads — and remains **mandatory** before onboarding real paying pilot shops or launching Production.

| 2.1 | Encrypted backup engine (`pg_dump -Fc`, AES-256-GCM, SHA-256, manifest validation, dry-run retention) & 7-scenario isolated DR drills | **`LOCALLY VERIFIED`** | Proven on local PG `15.17` (`test:dr` `7/7`, `db:backup` + `db:restore` CLI live runs). |
| 2.2 | Provision private off-provider S3 or Cloudflare R2 bucket (Block Public Access ON, encryption enabled, scoped least-privilege IAM key) | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred by Owner during internal DEV/UAT stage; required before real pilot shop data (`BACKUP_S3_BUCKET`, `BACKUP_S3_ENDPOINT`, `BACKUP_S3_REGION`, `BACKUP_S3_ACCESS_KEY`, `BACKUP_S3_SECRET_KEY`). |
| 2.3 | Generate & store 256-bit `BACKUP_ENCRYPTION_KEY` (separate per environment, stored in password manager + GitHub Environment secret) | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred alongside Item 2.2; generate via `openssl rand -hex 32` before enabling remote backups. |
| 2.4 | Review [NEON_BACKUP_CONFIGURATION.md](../database/NEON_BACKUP_CONFIGURATION.md) §2 and explicitly approve Neon backup role (`retail_erp_backup`) scoped to ephemeral snapshot branches | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred alongside Item 2.2; required to export `FORCE RLS` tables cleanly before real pilot shop data (`ENABLE_REMOTE_NEON_BACKUPS=true`, `NEON_SNAPSHOT_BACKUP_APPROVED=true`). |
| 2.5 | Execute live manual `db-backup-dev.yml` and `db-backup-uat.yml` runs on GitHub Actions (`postgresql-client-18`) | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred alongside Item 2.2; execute once S3/R2 bucket and Neon snapshot backup role are provisioned. |
| 2.6 | Execute one isolated remote PG `18.7` restore rehearsal (restore UAT backup into a disposable temporary Neon branch or PG 18 container, never over live UAT) | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred alongside Item 2.2; mandatory before onboarding real pilot shops (`10/10` Platform, `68/68` Business, `68/68 FORCE RLS`, `129/129` composite FKs, `NOBYPASSRLS`). |

---

## 3. Health, Monitoring, Redis & Alerting Verification

|  #  | Gate Item                                                                                                                                                     |                 Status                  | Verification / Action Required                                                                                                                                                                                                                  |
| :-: | :------------------------------------------------------------------------------------------------------------------------------------------------------------ | :-------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 3.1 | `/api/v1/health/live`, `/ready`, `/dependencies`, structured redacted JSON logging, `pg.Pool` metrics, and alert evaluation                                   |         **`LOCALLY VERIFIED`**          | Proven by `78/78` unit files (`413/413`), `17/17` integration files (`74/74`), and `6/6` security files (`23/23`).                                                                                                                              |
| 3.2 | Probe deployed DEV & UAT public health endpoints (`/api/v1/health/live`, `/api/v1/health/ready`, `/api/v1/health/dependencies`)                               |         **`REMOTELY VERIFIED`**         | Live probes on DEV & UAT returned `200 OK`, `platformDb: "up"` (`3ms`), `businessDb: "up"` (`3ms`), `redis: "not_configured"`, `x-request-id` echoed, zero secret/URL leakage; unauthenticated `/platform/observability/alerts` returned `401`. |
| 3.3 | Verify Super-Admin observability endpoints (`GET /api/v1/platform/metrics`, `/metrics/prometheus`, `/observability/alerts`) on UAT                            | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Auth fail-closed (`401`) verified live on DEV & UAT; authenticated Super-Admin MFA probe deferred alongside Item 3 monitoring setup.                                                                                                            |
| 3.4 | Configure `ALERT_WEBHOOK_URL` (`https://...`) on DEV/UAT and run one controlled non-production test alert delivery                                            | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred by Owner during internal DEV/UAT stage; configure Slack/Discord/PagerDuty webhook and run test alert before real pilot shop onboarding.                                                                                                |
| 3.5 | Configure external uptime monitor (e.g., UptimeRobot / Better Stack / Vercel Checks) polling UAT `/api/v1/health/live` & `/api/v1/health/ready` every 1–5 min | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred by Owner during internal DEV/UAT stage; required before onboarding real pilot shops.                                                                                                                                                   |
| 3.6 | Provision managed Redis (`REDIS_URL`) on UAT (recommended if multiple serverless instances run concurrently)                                                  | **`OWNER-DEFERRED (Internal DEV/UAT)`** | Deferred by Owner; optional for single-shop internal UAT, required before multi-instance Production (`SEC-3.4-H01`).                                                                                                                            |

---

## 4. Pilot Shop Onboarding & Operational Guardrails

|  #  | Pilot Operational Check                                                                                                             |           Status            | Guidance for Pilot Shops (1–3 Shops)                                                                                                                                                                                                                                     |
| :-: | :---------------------------------------------------------------------------------------------------------------------------------- | :-------------------------: | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| 4.1 | Core POS, Inventory, Purchases, Customers, Cash Sessions, Daily Closings, Reports & Branch RBAC                                     |   **`LOCALLY VERIFIED`**    | End-to-end tested in `17/17` RLS integration specs & `6/6` security specs.                                                                                                                                                                                               |
| 4.2 | Pre-Pilot P0-1 & P0-2: MMK `currencyScale: 0` default, 14-table currency lock, Subscription→Tenant status sync & fail-closed quotas |   **`LOCALLY VERIFIED`**    | `POST /api/v1/platform/tenants` now defaults `currencyScale = 0` for `MMK`/`JPY`/`KRW`/`VND` (`2` otherwise); `PUT /platform/tenants/:id/subscription` syncs `Tenant.status` + revokes tokens + clears caches; branch/user quotas fail closed (`SUBSCRIPTION_INACTIVE`). |
| 4.3 | Pre-Pilot P0-3: Staff & Owner Password Recovery (Owner/Admin UI + API, Platform Super-Admin owner reset API)                        |   **`LOCALLY VERIFIED`**    | Staff password reset available in `/admin/users/[id]` (`PUT /api/v1/users/:membershipId/password`) and Owner recovery via `PUT /api/v1/platform/tenants/:id/owner-password` with full session revocation & lockout clear. Email/SMS self-service remains P1.             |
| 4.4 | Pre-Pilot P0-4: Bulk Excel/CSV import UI column alignment & downloadable sample UTF-8 BOM CSV templates                             |   **`LOCALLY VERIFIED`**    | `/admin/imports` column guide and one-click sample CSV downloads now match `ImportsService` 1:1 (`OPENING_STOCK`: `quantity`; `HISTORICAL_INVOICES`: `unit_code`, `quantity`, `unit_price`).                                                                             |
| 4.5 | Run pilot shop smoke drill on UAT before first real customer sale                                                                   | **`OWNER ACTION REQUIRED`** | Test: Owner login → branch & cash drawer setup → 3 products + opening stock (or sample CSV import) → cashier POS PIN login → open shift → cash + KPay/MMQR sale → receipt print → close shift → daily closing → staff password recovery check.                           |
| 4.6 | Multi-shard `duwunstar_pool_01` creation                                                                                            |    **`NOT APPLICABLE`**     | Deferred to Phase 4; pilot shops run cleanly on existing single Business DB per environment with `68/68 FORCE RLS`.                                                                                                                                                      |

---

## 5. Managed Pilot Go / No-Go Sign-Off

- **Internal DEV/UAT Testing (No Real Customer Data):** **CLEARED** — Items **1.1–1.4** and **3.2** are **`REMOTELY VERIFIED`** on Vercel + Neon PG `18.7`, and all 4 Pre-Pilot P0 product gaps (**4.2–4.4**) are implemented and locally verified (ready to deploy to `dev`/`uat`).
- **Controlled Managed Pilot (1–3 Real Pilot Shops):** May proceed **only after** deploying the Pre-Pilot P0 fixes to `uat`, completing the owner-deferred **Items 2.2–2.6** (encrypted off-provider DB backups + isolated PG `18.7` restore rehearsal) and **Items 3.4–3.5** (uptime + alert webhook), and executing **Item 4.5** (end-to-end UAT shop smoke drill).
