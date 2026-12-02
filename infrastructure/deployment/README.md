# Deployment & Production Hardening (`infrastructure/deployment`)

## Independent Deployment Topology (`ADR-0008` / `ADR-0012` / `ADR-0013`)

- **API (`@retail-erp/api`)**: Containerized NestJS 12 service (`infrastructure/docker/api.Dockerfile`) or Vercel Fluid Compute deployment (`apps/api/vercel.json`) deployed independently behind TLS load balancing. Connects as `retail_erp_app` (`NOBYPASSRLS`) via `PLATFORM_DATABASE_URL` and `TenantConnectionManager`-resolved `BUSINESS_DB_URL_<KEY>` aliases (`ADR-0012`).
- **Web (`@retail-erp/web`)**: Containerized Next.js 16 App Router server (`infrastructure/docker/web.Dockerfile`) or Vercel Next.js deployment (`apps/web/vercel.json`) deployed independently; serves the **Staff Admin ERP Web Portal ONLY** (`(auth)` + `(admin)` route groups per `ADR-0008` / `ADR-0013`).
- **Mobile (`apps/mobile`)**: Native Flutter iOS/Android distribution serving **strictly as the Customer Portal** (`POST /api/v1/auth/portal/login` + `/api/v1/portal/*`, build-configured `--dart-define=TENANT_CODE=DUWUNSTAR`, zero staff POS screens per `ADR-0013`, no Flutter Web).
- **Vercel + Neon Hosting Runbook**: See [VERCEL_NEON_GUIDE.md](./VERCEL_NEON_GUIDE.md) and [.env.vercel.example](../../.env.vercel.example) for step-by-step Vercel + Neon PostgreSQL provisioning (`NOBYPASSRLS` SQL bootstrap, `-pooler` configuration, and environment setup).

## Environment & Database Separation (`ADR-0012`)

| Environment | Platform Database        | Business Database(s)                                           | Hard Isolation Rule                                                             |
| :---------- | :----------------------- | :------------------------------------------------------------- | :------------------------------------------------------------------------------ |
| **DEV**     | `duwunstar_platform_dev` | `duwunstardev` (plus `_shadow` DBs locally)                    | Local dev & automated dev testing only; never connects to UAT or Production     |
| **UAT**     | `duwunstar_platform_uat` | `duwunstaruat`                                                 | Isolated UAT environment; never connects to Development or Production DBs       |
| **PROD**    | `duwunstar_platform`     | `duwunstar` (plus future per-shop Business DBs for SaaS shops) | Isolated Production environment; strict manual owner approval before deployment |

- **Future SaaS Tenants**: When additional shops onboard, each shop receives its own dedicated Business DB registered via the backend-controlled `platform.tenant_databases` registry (`db_key` + `database_name` metadata; zero DB passwords stored in SQL) and resolved via `BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`.
- **Zero-Trust Environment Boundaries**: No local development process, seed command (`SEED_PROFILE=dev`), or UAT process may connect to Production (`duwunstar_platform` / `duwunstar`).

## Migration & Seeding Gates

1. Migrations execute in a dedicated pre-deploy job (for example `.github/workflows/cd-production.yml`, gated by GitHub `environment: production` approval) using `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` (`retail_erp_migrator`) — never inside horizontal web/API auto-scaling startup probes or Vercel `buildCommand`.
2. **UAT (`duwunstar_platform_uat` + `duwunstaruat`)**: Automated deploy allowed after CI passes. `SEED_PROFILE=uat` requires explicit non-default `SEED_ADMIN_PASSWORD`, `SEED_SUPERADMIN_TOTP_SECRET`, and `MFA_ENCRYPTION_KEY`.
3. **Production (`duwunstar_platform` + `duwunstar`)**: Requires explicit Project Owner approval (enforced via GitHub `environment: production` Required Reviewers in `cd-production.yml`), verified coordinated snapshots across `duwunstar_platform` and `duwunstar` (plus every active tenant Business DB), zero pending Critical/High security findings, and post-deploy verification.
4. **Production Seeding Guard (`seed-config.ts`)**: Production bootstrap (`SEED_PROFILE=prod`) requires `NODE_ENV=production`, rejects non-production (`dev`/`uat`/`test`/`shadow`) DB names, refuses all hardcoded dev defaults (`DevAdmin#2026!`, `246810`, `JBSWY3DPEHPK3PXP`, `dev-only-mfa-fallback-key-32-chars!!`, `CHANGE_ME*`), and never prints secrets or DB URLs.
   - **Operator Action Required on Prior Credential Reuse**: If any development credential or fallback key (`DevAdmin#2026!`, `246810`, `JBSWY3DPEHPK3PXP`, local `.env` secrets) was ever placed into UAT or Production environments, rotate those credentials, TOTP seeds, JWT signing keys, MFA encryption keys, and DB passwords manually in the target secrets manager and DB roles before go-live.

## S3 Object Storage & CDN Response Headers (`STORAGE_DRIVER=s3` / Optional `disabled`)

- Object storage is **optional** at boot: when `STORAGE_DRIVER` and all `S3_*` variables are omitted in `staging`/`production`, `env.validation.ts` defaults to `STORAGE_DRIVER=disabled` (file/image attachment endpoints return a clean disabled error without blocking API startup).
- To enable file/image attachments in staging/UAT or production, set `STORAGE_DRIVER=s3` along with `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, and `S3_SECRET_KEY` (and optional `S3_ENDPOINT` for Cloudflare R2).
- Configure bucket lifecycle & public-access block (private bucket; presigned POST uploads + presigned GET downloads only).
- Ensure CDN/reverse proxy or S3 bucket policy attaches **`X-Content-Type-Options: nosniff`** and **`Cache-Control: private, no-store`** on presigned download responses (`Content-Disposition: attachment` is enforced per signed URL in `S3StorageAdapter`).

## Observability, Latency SLA & Optional Redis/BullMQ

- **Structured HTTP Access Logs**: API emits JSON request telemetry (`requestId`, `method`, `path`, `statusCode`, `durationMs`, `tenantId`, `actorType`) without tokens, cookies, or request bodies, flagging `SLOW_REQUEST` at `durationMs >= 250ms`.
- **Metrics Control Plane**: Platform Super-Admins (`retail-erp:platform` + MFA) inspect live uptime, RSS memory, `pg.Pool` connection stats, and overall/POS checkout `p95` latency via `GET /api/v1/platform/metrics`.
- **Optional Redis / BullMQ Activation**: Single-instance deployments run in-process throttling cleanly without Redis. Configure `REDIS_URL` (`redis://` or `rediss://`) only when scaling horizontally across multiple API pods (`@nestjs/throttler` distributed storage) or offloading asynchronous batch export/sweep workers (`BullMQ`).

## Backup, Recovery & Restore Verification (`ADR-0012`)

1. **Coordinated Platform + Business DB Backups**:
   - Schedule coordinated daily base backups plus continuous WAL / transaction-log archiving (targeting RPO `<= 5 min` and RTO `<= 30 min`) across **`duwunstar_platform`** and **`duwunstar`** (and every registered tenant Business DB).
   - Take coordinated pre-migration snapshots across the Platform DB and all target Business DBs before running any production migration so `platform.tenant_databases`, `tenants`, and operational ledgers align to a compatible recovery point.
2. **Encryption, Access Control & Retention**:
   - Encrypt base backups and archived WAL segments at rest (KMS/provider-managed encryption keys) and enforce TLS in transit.
   - Restrict backup read/restore credentials strictly to infrastructure administrators (separate from `retail_erp_app` and developer workstations), with documented retention windows (e.g., daily base backups and continuous WAL retention covering rollback/audit windows).
3. **Compatible Snapshot Recovery Sequence**:
   - Place API traffic into maintenance / read-only mode so Platform and Business DBs stop accepting divergent writes.
   - Restore `duwunstar_platform` and `duwunstar` (plus every active tenant Business DB) to the **exact same consistent timestamp / coordinated snapshot window**.
   - Verify `platform.tenant_databases` entries resolve cleanly to each restored Business DB, confirm `prisma migrate status` reports clean for both `platform.config.ts` and `business.config.ts`, verify `retail_erp_app` (`NOBYPASSRLS`) grants/RLS sanity queries, and resume traffic only after health and smoke checks succeed.
4. **Isolated Restore Rehearsal Requirement**:
   - Rehearse `duwunstar_platform` + `duwunstar` restore into an **ephemeral isolated verification instance** (never into live `duwunstar`, `duwunstaruat`, or local DEV DBs) prior to Production cutover and on a recurring schedule thereafter.
   - Record rehearsal evidence (`restore timestamp`, `prisma migrate status` output, `NOBYPASSRLS` sanity check result). _Do not mark restore readiness complete until an actual restore rehearsal against target backup artifacts has been executed and verified._

## Environment Verification Levels & Release Readiness Checklist

Distinguish every verification report explicitly across these four stages — **never report local DB runs as cloud Production deployment verification**:

1. **Local Verification (`DEV` / Local `UAT` / Local `PROD`-named DB pairs)**: Validates code, migrations, seeds, unit/integration/RLS suites, and Playwright E2E on developer/CI machines. Does **not** prove cloud infrastructure, managed TLS, S3, or Production backup/restore readiness.
2. **UAT Acceptance (Deployed UAT Environment: `duwunstar_platform_uat` + `duwunstaruat`)**: Executed by stakeholders against the deployed UAT services (`STORAGE_DRIVER=s3`, HTTPS cookies, UAT secrets).
3. **Production Deployment Approval Gate (`duwunstar_platform` + `duwunstar`)**: Explicit Project Owner sign-off before running Production migrations or container rollout.
4. **Post-Deployment Production Smoke Tests**: Executed against live Production URLs immediately after rollout before declaring release completion.

### Pre-Release & Cutover Checklist

- [ ] **CI Test Results**: `ci-api.yml` (lint, typecheck, OpenAPI contract check, unit tests, `test:integration`), `ci-web.yml` (lint, typecheck, build, Playwright E2E), `ci-mobile.yml` (if mobile touched), and `security.yml` passed on the release commit.
- [ ] **Tenant Isolation & RLS Verification**: Cross-tenant & Customer Portal isolation tests executed and passing using `retail_erp_app` (`NOBYPASSRLS`).
- [ ] **UAT Acceptance**: Deployed UAT environment migrated cleanly, seeded/verified, and accepted by Project Owner/testers.
- [ ] **Production Migration Approval**: Pending SQL migrations (`prisma/platform/migrations/` + `prisma/business/migrations/`) reviewed for lock safety and explicitly approved by Project Owner.
- [ ] **Coordinated Backups & Restore Readiness**: Coordinated backup/snapshot taken across `duwunstar_platform` + `duwunstar` (and future SaaS Business DBs), encryption/access verified, and isolated restore rehearsal evidenced.
- [ ] **Post-Deployment Health & Readiness Checks**: `/api/v1/health` (`200`) and `/api/v1/health/ready` (`200`) confirmed on live Production pods, plus Web `/login` (`200`) and TLS/security headers verified.
- [ ] **Production Functional Smoke Tests**: Staff login (`Domain Code: DUWUNSTAR` + Email + Password) verified, plus essential read/sanity smoke checks across POS/sales, inventory, and purchasing without altering real shop balances (or verified via a controlled non-destructive smoke procedure approved by the Shop Owner).
