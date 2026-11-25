# Deployment & Production Hardening (`infrastructure/deployment`)

## Independent Deployment Topology (`ADR-0008`)

- **API (`@retail-erp/api`)**: Containerized NestJS 12 service (`infrastructure/docker/api.Dockerfile`) deployed independently behind TLS load balancing. Connects as `retail_erp_app` (`NOBYPASSRLS`) via `PLATFORM_DATABASE_URL` and `TenantConnectionManager`-resolved `BUSINESS_DB_URL_<KEY>` aliases (`ADR-0012`).
- **Web (`@retail-erp/web`)**: Containerized Next.js 16 App Router server (`infrastructure/docker/web.Dockerfile`) deployed independently; serves the **Staff Admin ERP Web Portal ONLY** (`(auth)` + `(admin)` route groups per `ADR-0008` / `ADR-0013`).
- **Mobile (`apps/mobile`)**: Native Flutter iOS/Android distribution serving **strictly as the Customer Portal** (`POST /api/v1/auth/portal/login` + `/api/v1/portal/*`, build-configured `--dart-define=TENANT_CODE=DUWUNSTAR`, zero staff POS screens per `ADR-0013`, no Flutter Web).

## Migration Deployment Gate

1. Migrations execute in a dedicated pre-deploy job using `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` (`retail_erp_migrator`) — never inside horizontal web/API auto-scaling startup probes.
2. **UAT**: Automated deploy allowed after CI passes (`duwunstar_platform_uat` + `duwunstaruat`).
3. **Production**: Requires GitHub Environment **manual approval gate**, verified coordinated snapshots + PITR baseline across `duwunstar_platform` and `duwunstar` (plus any per-shop Business DBs), zero pending Critical/High security findings, and post-deploy `/api/v1/health/ready` verification.

## S3 Object Storage & CDN Response Headers (`STORAGE_DRIVER=s3`)

- Set `STORAGE_DRIVER=s3` in staging and production (enforced at boot by `env.validation.ts`).
- Configure bucket lifecycle & public-access block (private bucket; presigned POST uploads + presigned GET downloads only).
- Ensure CDN/reverse proxy or S3 bucket policy attaches **`X-Content-Type-Options: nosniff`** and **`Cache-Control: private, no-store`** on presigned download responses (`Content-Disposition: attachment` is enforced per signed URL in `S3StorageAdapter`).

## Observability, Latency SLA & Optional Redis/BullMQ

- **Structured HTTP Access Logs**: API emits JSON request telemetry (`requestId`, `method`, `path`, `statusCode`, `durationMs`, `tenantId`, `actorType`) without tokens, cookies, or request bodies, flagging `SLOW_REQUEST` at `durationMs >= 250ms`.
- **Metrics Control Plane**: Platform Super-Admins (`retail-erp:platform` + MFA) inspect live uptime, RSS memory, `pg.Pool` connection stats, and overall/POS checkout `p95` latency via `GET /api/v1/platform/metrics`.
- **Optional Redis / BullMQ Activation**: Single-instance deployments run in-process throttling cleanly without Redis. Configure `REDIS_URL` (`redis://` or `rediss://`) only when scaling horizontally across multiple API pods (`@nestjs/throttler` distributed storage) or offloading asynchronous batch export/sweep workers (`BullMQ`).

## Backup, PITR & Rollback Rehearsal Checklist

1. Enable PostgreSQL WAL archiving + daily encrypted base backups (`retail_erp_staging` / `retail_erp_prod`) targeting RPO `<= 5 min` and RTO `<= 30 min`.
2. Rehearse restore into an isolated scratch DB before production cutover (`pg_restore` + `prisma migrate status` verifying all migrations clean).
3. Verify `/api/v1/health` (`200`), `/api/v1/health/ready` (`200`), RLS sanity query as `retail_erp_app`, and smoke login before shifting load balancer traffic.
4. Keep previous container image digest ready for instant application rollback; schema changes follow forward-fix SQL migrations.
