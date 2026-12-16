# Duwun Star Retail ERP — Operational Runbooks (Phase 3.5)

- **Date:** 2026-12-16
- **Scope:** DEV (`duwunstardev`), UAT (`duwunstaruat`), and Production (`duwunstar`) incident triage and safe first response.
- **Safety Mandate:** Never weaken `ENABLE`/`FORCE ROW LEVEL SECURITY`, never grant `BYPASSRLS`, never print credentials or connection strings, and never run destructive SQL (`DROP`, `TRUNCATE`, `prisma migrate reset`, `prisma db push`) against remote environments without explicit owner approval and verified backups.

---

## Runbook 1 — API Unavailable

- **Detection Signal:** External uptime check fails on `GET /api/v1/health` or `GET /api/v1/health/live` (`5xx`, timeout, or connection refused); Vercel Deployment status shows Error/Crash.
- **Initial Checks:**
  1. Probe liveness and readiness separately to distinguish process crash vs. downstream DB outage.
  2. Check Vercel Dashboard → `retail-erp-backend` → Deployments & Runtime Logs for startup/env validation failures (`EnvValidation`, `CORS_ORIGIN`, `DATABASE_ENV` mismatch).
- **Likely Causes:** Bad deployment/env-var mismatch failing `validateEnv()` at cold start, unhandled startup exception, Vercel platform outage, or exhausted serverless memory/timeout.
- **Safe Diagnostic Commands:**
  ```bash
  curl -i -m 5 https://<api-host>/api/v1/health/live
  curl -i -m 5 https://<api-host>/api/v1/health/dependencies
  ```
- **Recovery Steps:**
  1. If triggered immediately after a deploy, roll back to the previous healthy Vercel deployment via Vercel Dashboard → Deployments → Instant Rollback.
  2. If `validateEnv()` failed, verify required env vars (`PLATFORM_DATABASE_URL`, `BUSINESS_DB_URL_<KEY>`, `JWT_ACCESS_SECRET`, `MFA_ENCRYPTION_KEY`, `CORS_ORIGIN`) without echoing secret values.
  3. Confirm `GET /api/v1/health/ready` returns `200`.
- **Escalation Conditions:** API remains unreachable for > 5 minutes after rollback, or Vercel region incident is active.
- **Actions That MUST NOT Be Performed:**
  - Do NOT bypass `validateEnv()` or disable `assertSafeRuntimeDatabaseEnvironment()`.
  - Do NOT point Preview/DEV/UAT deployments at Production environment variables to "test if it boots".

---

## Runbook 2 — Platform DB Unavailable

- **Detection Signal:** Alert `PLATFORM_DB_UNAVAILABLE` (`CRITICAL`); `GET /api/v1/health/dependencies` returns `503` with `dependencies.platformDb.status = "down"`; `PLATFORM_DB_READINESS_FAILED` in logs; staff logins and tenant routing fail with `503 DATABASE_UNAVAILABLE`.
- **Initial Checks:**
  1. Check `GET /api/v1/health/dependencies` — verify whether `businessDb` is still `"up"` or both databases are unreachable.
  2. Check Neon Console status page and the target branch (`dev` / `uat` / `production`) compute state.
- **Likely Causes:** Neon compute suspended/restarting, Neon regional outage, `PLATFORM_DATABASE_URL` pooler exhaustion, rotated/expired `retail_erp_app` password, or network/TLS error.
- **Safe Diagnostic Commands:**
  ```bash
  curl -sS -m 5 https://<api-host>/api/v1/health/dependencies
  # Read-only Neon branch inspection (authenticated Neon CLI):
  neonctl branches list
  ```
- **Recovery Steps:**
  1. If Neon compute is auto-suspended or stuck, wake/restart the compute endpoint in Neon Console (do NOT reset the branch).
  2. Verify `PLATFORM_DATABASE_URL` uses the expected Neon `-pooler` host and `retail_erp_app` role.
  3. If Platform DB is corrupted beyond Neon PITR recovery, follow [DISASTER_RECOVERY_RUNBOOK.md](../database/DISASTER_RECOVERY_RUNBOOK.md) using an isolated recovery target first.
- **Escalation Conditions:** Platform DB unavailable > 5 minutes or data corruption suspected.
- **Actions That MUST NOT Be Performed:**
  - Do NOT substitute `PLATFORM_DIRECT_DATABASE_URL` (`retail_erp_migrator`) as runtime `PLATFORM_DATABASE_URL`.
  - Do NOT reset, delete, or overwrite the Neon `production` branch.

---

## Runbook 3 — Business DB Unavailable

- **Detection Signal:** Alert `BUSINESS_DB_UNAVAILABLE` (`CRITICAL`, scoped to `business:<db_key>`); `GET /api/v1/health/dependencies` reports `businessDb.status = "down"`; `BUSINESS_DB_READINESS_FAILED` or `TENANT_DATABASE_UNAVAILABLE` in logs.
- **Initial Checks:**
  1. Identify the affected `dbKey` from `BUSINESS_DB_READINESS_FAILED` structured logs or `GET /api/v1/platform/observability/alerts`.
  2. Check Neon compute status for the target branch and verify `BUSINESS_DB_URL_<UPPER_DB_KEY>` is configured in Vercel.
- **Likely Causes:** Neon compute restart/limit, missing or mistyped `BUSINESS_DB_URL_<KEY>`, tenant DB intentionally set to `SUSPENDED`/`READ_ONLY` in `platform.tenant_databases`, or connection pool exhaustion on that shard.
- **Safe Diagnostic Commands:**
  ```bash
  curl -sS -m 5 https://<api-host>/api/v1/health/dependencies
  # Super-Admin read-only metrics check:
  curl -sS -H "Authorization: Bearer <PLATFORM_ADMIN_JWT>" https://<api-host>/api/v1/platform/observability/alerts
  ```
- **Recovery Steps:**
  1. Verify whether the tenant DB status in `platform.tenant_databases` was intentionally changed (`SUSPENDED`/`READ_ONLY` during promotion/maintenance).
  2. If Neon compute is degraded, inspect Neon Console metrics for CPU/RAM/connections and allow compute recovery.
  3. If recovery from backup is required, follow [DISASTER_RECOVERY_RUNBOOK.md](../database/DISASTER_RECOVERY_RUNBOOK.md) Scenario 4.
- **Escalation Conditions:** Business DB down > 5 minutes or affecting active retail POS checkout hours.
- **Actions That MUST NOT Be Performed:**
  - Do NOT grant `BYPASSRLS` or disable `FORCE ROW LEVEL SECURITY` to troubleshoot queries.
  - Do NOT point one tenant's `db_key` to another environment's database.

---

## Runbook 4 — Connection Pool Saturation

- **Detection Signal:** Alert `DB_POOL_SATURATION` (`WARNING` >= 80% / `waiting > 0`; `CRITICAL` >= 95% / `waiting >= 5`) or `DB_CONNECTION_ERRORS`; rising `retail_erp_db_pool_acquisition_timeouts_total` and `503 DATABASE_UNAVAILABLE` / `504 DATABASE_OPERATION_TIMEOUT`.
- **Initial Checks:**
  1. Inspect `GET /api/v1/platform/metrics` (`pools[]`: `activeCount`, `idleCount`, `waitingCount`, `max`, `utilizationRatio`) and `dbTimeoutsAndConflicts`.
  2. Correlate with `SLOW_DB_QUERY` and `SLOW_REQUEST` structured logs to find blocking endpoints or heavy reporting queries.
- **Likely Causes:** Slow unindexed query holding connections open, lock contention on hot inventory/invoice rows (`55P03`), burst traffic exceeding `PLATFORM_DB_POOL_MAX` / `BUSINESS_DB_POOL_MAX` (default serverless cap: `5`), or Neon PgBouncer saturation across many concurrent serverless instances.
- **Safe Diagnostic Commands (Read-Only):**
  ```bash
  curl -sS -H "Authorization: Bearer <PLATFORM_ADMIN_JWT>" https://<api-host>/api/v1/platform/metrics
  ```
  ```sql
  -- Read-only inspection via Neon SQL Editor (never run as retail_erp_app in prod traffic):
  SELECT state, wait_event_type, wait_event, count(*)
  FROM pg_stat_activity
  WHERE datname = current_database()
  GROUP BY 1, 2, 3
  ORDER BY 4 DESC;
  ```
- **Recovery Steps:**
  1. Identify the slow query verb/route from `SLOW_DB_QUERY` / `SLOW_REQUEST` logs (`requestId`, `dbKey`, `routeTemplate`).
  2. Confirm `idle_in_transaction_session_timeout` (`30s`) and transaction `lock_timeout` (`5s`) / `statement_timeout` (`20s`) are active.
  3. If traffic legitimately exceeds Neon compute capacity, scale Neon compute CU vertically rather than raising per-instance pool max blindly (to avoid exhausting Neon's max connections).
- **Escalation Conditions:** `waitingCount >= 5` sustained > 3 minutes or POS checkout p95 > 1,500ms.
- **Actions That MUST NOT Be Performed:**
  - Do NOT set `DB_POOL_MAX` to an unbounded value on serverless Vercel instances (causes server-side `53300 too_many_connections`).
  - Do NOT remove `statement_timeout`, `lock_timeout`, or `idle_in_transaction_session_timeout`.

---

## Runbook 5 — Redis Unavailable

- **Detection Signal:** Alert `REDIS_UNAVAILABLE` (`WARNING`); `GET /api/v1/health/dependencies` returns `degraded` (`redis.status = "down"`); `retail_erp_redis_fallbacks_total` rising; `Redis transport fallback activated` warnings in logs.
- **Initial Checks:**
  1. Confirm whether `REDIS_URL` is intentionally configured in the target environment.
  2. Check Redis provider dashboard (Upstash / managed Redis) for outages, quota limits, TLS certificate expiry, or AUTH failures.
- **Likely Causes:** Managed Redis endpoint outage, network/TLS timeout (`> 1.5s`), rotated `REDIS_URL` password, or daily command quota exceeded.
- **Safe Diagnostic Commands:**
  ```bash
  curl -sS -m 5 https://<api-host>/api/v1/health/dependencies
  curl -sS -H "Authorization: Bearer <PLATFORM_ADMIN_JWT>" https://<api-host>/api/v1/platform/metrics/prometheus | grep -E "redis|dependency_up"
  ```
- **Recovery Steps:**
  1. Note operational impact: API traffic continues running via fail-open per-instance in-memory rate limiting and L1 caches, **but** multi-instance revocation epochs (`SEC-3.4-H01`) fall back to local TTL (`15s`/`30s`) and `GET /api/v1/health/ready` returns `503` while configured Redis fails `PING`.
  2. Restore Redis connectivity or update `REDIS_URL` in Vercel environment variables and redeploy.
  3. Verify `dependencies.redis.status = "up"` and fallback counter stops increasing.
- **Escalation Conditions:** Redis remains unreachable > 15 minutes in multi-instance UAT/Production or blocks health checks.
- **Actions That MUST NOT Be Performed:**
  - Do NOT log or print `REDIS_URL` credentials in terminal output or issue trackers.
  - Do NOT disable rate limiting globally to work around Redis errors.

---

## Runbook 6 — Backup Failure

- **Detection Signal:** Alert `BACKUP_JOB_FAILED` (`CRITICAL`); GitHub Actions workflow `db-backup-dev.yml` or `db-backup-uat.yml` exits non-zero; `OPERATIONAL_JOB_BACKUP_FAILED` or `BACKUP_RUN_FAILED` in job logs.
- **Initial Checks:**
  1. Open the failed GitHub Actions run summary to inspect per-database results (`platform` vs. individual `business:<dbKey>`) and `failureClassification` (`DB_UNAVAILABLE`, `STORAGE_ERROR`, `ENCRYPTION_ERROR`, `CHECKSUM_MISMATCH`, `CONFIGURATION_ERROR`).
  2. Verify the last successful backup timestamp (`lastSucceededAtUtc`) and confirm Neon PITR remains healthy.
- **Likely Causes:** Missing or invalid `BACKUP_ENCRYPTION_KEY`, expired S3/R2 bucket credentials, `pg_dump` major-version mismatch vs. PostgreSQL `18.7`, temporary network blip, or unregistered/missing `BUSINESS_BACKUP_DB_URL_<KEY>`.
- **Safe Diagnostic Commands:**
  ```bash
  # Local dry-run retention/manifest inspection (never deletes):
  pnpm --filter @retail-erp/api run db:backup:retention
  ```
- **Recovery Steps:**
  1. Resolve the root cause shown by `failureClassification` (e.g., fix bucket permissions, rotate expired S3 credentials, verify PG 18 client tooling).
  2. Re-run the environment-specific backup workflow manually and verify `overallStatus = "COMPLETED"` and `verificationStatus = "VERIFIED"` for every discovered database.
  3. Refer to [NEON_BACKUP_CONFIGURATION.md](../database/NEON_BACKUP_CONFIGURATION.md) and [DATABASE_BACKUP_RESTORE_STRATEGY.md](../database/DATABASE_BACKUP_RESTORE_STRATEGY.md).
- **Escalation Conditions:** Two consecutive scheduled backups fail, or backup age exceeds target RPO (24 hours for daily logical backups).
- **Actions That MUST NOT Be Performed:**
  - Do NOT disable `FORCE ROW LEVEL SECURITY` or grant `BYPASSRLS` to `retail_erp_app` / `retail_erp_migrator` to make `pg_dump` succeed.
  - Do NOT run destructive retention deletion while backups are failing.
  - Do NOT store plaintext `.dump` files in Git or public buckets.

---

## Runbook 7 — Migration Failure

- **Detection Signal:** Alert `MIGRATION_JOB_FAILED` (`HIGH`); GitHub Actions `db-migrate-dev.yml` or `db-migrate-uat.yml` fails; `OPERATIONAL_JOB_MIGRATION_FAILED` or `MIGRATION_RUN_FAILED` in logs.
- **Initial Checks:**
  1. Inspect the workflow summary for per-database status (`UP_TO_DATE`, `MIGRATED`, `FAILED`, `LOCK_CONTENTION`, `SKIPPED`).
  2. Because migrations run strictly **sequentially** with `stop-on-first-failure`, identify the exact database (`dbKey`) and migration version that failed.
- **Likely Causes:** Concurrent migration holding the PostgreSQL advisory lock (`LOCK_CONTENTION`), SQL constraint/data mismatch on a specific shard, missing `BUSINESS_DIRECT_DB_URL_<KEY>`, or a `READ_ONLY` write-frozen database.
- **Safe Diagnostic Commands (Read-Only):**
  ```bash
  # Check migration status across Platform + all eligible Business DBs without mutating schemas:
  pnpm --filter @retail-erp/api run db:migrate:status:all
  ```
- **Recovery Steps:**
  1. If `LOCK_CONTENTION`, verify no other migration run is currently active, wait for it to finish, and re-run safely.
  2. If a migration failed mid-apply, follow [MULTI_DATABASE_MIGRATION_RUNBOOK.md](../database/MULTI_DATABASE_MIGRATION_RUNBOOK.md) — diagnose the failed `_prisma_migrations` row on an isolated clone first, fix via forward migration, and verify post-migration `68/68 FORCE RLS` & `NOBYPASSRLS` invariants.
  3. If schema rollback is required, restore from the pre-migration verified backup following [DISASTER_RECOVERY_RUNBOOK.md](../database/DISASTER_RECOVERY_RUNBOOK.md) Scenario 7.
- **Escalation Conditions:** Partial migration leaves a database in failed `_prisma_migrations` state or blocks deployment.
- **Actions That MUST NOT Be Performed:**
  - Do NOT run `prisma migrate reset` or `prisma db push` on DEV, UAT, or Production.
  - Do NOT switch to parallel execution to "push through" a failed migration.
  - Do NOT bypass `retail_erp_migrator` or weaken RLS constraints to force a migration through.

---

## Runbook 8 — High HTTP 5xx Rate

- **Detection Signal:** Alert `HIGH_HTTP_5XX_RATE` (`HIGH` >= 5%, `CRITICAL` >= 15% over >= 20 requests); `retail_erp_http_5xx_error_rate_ratio` spike; `HTTP_EXCEPTION_5XX`, `DATABASE_ERROR_5XX`, or `UNHANDLED_EXCEPTION` in structured logs.
- **Initial Checks:**
  1. Query `GET /api/v1/health/dependencies` to rule out Platform/Business DB outage first.
  2. Filter structured logs by `severity="ERROR"` and group by `routeTemplate`, `errorClassification`, `errorCode`, and `dbKey`.
  3. Correlate a sample `requestId` across `HTTP_REQUEST`, `HTTP_EXCEPTION_5XX` / `DATABASE_ERROR_5XX`, and `SLOW_DB_QUERY` events.
- **Likely Causes:** Regression in recent deployment, DB connectivity/timeout (`503`/`504`), schema mismatch after partial migration, or unhandled null/validation edge case.
- **Safe Diagnostic Commands:**
  ```bash
  curl -sS -m 5 https://<api-host>/api/v1/health/dependencies
  curl -sS -H "Authorization: Bearer <PLATFORM_ADMIN_JWT>" https://<api-host>/api/v1/platform/metrics
  ```
- **Recovery Steps:**
  1. If `errorClassification` is `DATABASE_UNAVAILABLE` or `DATABASE_TIMEOUT`, pivot immediately to Runbooks 2, 3, or 4.
  2. If `INTERNAL_ERROR` started after a code release, perform Vercel Instant Rollback and capture the correlated `requestId` + sanitized error event for a hotfix PR.
  3. Verify 5xx rate drops below 1% after mitigation.
- **Escalation Conditions:** 5xx rate >= 5% persists > 5 minutes or affects POS checkout (`POST /api/v1/sales/checkout`).
- **Actions That MUST NOT Be Performed:**
  - Do NOT disable `HttpExceptionFilter` 5xx message sanitization or expose raw SQL/stack traces to clients to debug production faster.
  - Do NOT paste customer tokens, passwords, or full request bodies into tickets.

---

## Runbook 9 — Slow Database Queries

- **Detection Signal:** Alert `SLOW_DB_QUERIES_SPIKE` (`WARNING` >= 25 queries >= `100ms`) or `HIGH_API_LATENCY` (`p95 >= 500ms` / `1500ms`); frequent `SLOW_DB_QUERY` and `SLOW_REQUEST` structured logs.
- **Initial Checks:**
  1. Inspect `GET /api/v1/platform/metrics` (`dbQueryDuration.p95Ms`, `posCheckout.p95Ms`, `slowQueriesOver100Ms`, `topTenants[]`).
  2. Inspect `SLOW_DB_QUERY` structured logs by `dbKey`, `verb`, `durationMs`, and correlated `requestId` → `routeTemplate`.
- **Likely Causes:** Missing or unused leading `(tenant_id, ...)` composite index, large unpaginated report/export query, Neon compute cold start or CPU throttling, or row lock waits (`FOR UPDATE`) during concurrent checkouts.
- **Safe Diagnostic Commands (Read-Only):**
  ```bash
  curl -sS -H "Authorization: Bearer <PLATFORM_ADMIN_JWT>" https://<api-host>/api/v1/platform/metrics
  ```
  ```sql
  -- Safe read-only check for long-running queries (> 1s) in Neon SQL Editor:
  SELECT pid, now() - query_start AS duration, state, wait_event_type, wait_event
  FROM pg_stat_activity
  WHERE state <> 'idle' AND now() - query_start > interval '1 second'
  ORDER BY duration DESC;
  ```
- **Recovery Steps:**
  1. Reproduce the slow `routeTemplate` locally or on UAT with `EXPLAIN (ANALYZE, BUFFERS)` (never with real customer PII in logs).
  2. Verify every new filter/sort column has a composite index starting with `tenant_id` (required by PostgreSQL RLS index usage).
  3. Confirm heavy report exports run asynchronously through `JobsModule` rather than blocking synchronous HTTP requests.
- **Escalation Conditions:** POS checkout p95 exceeds 1,000ms or DB statement timeouts (`57014`) begin impacting transactions.
- **Actions That MUST NOT Be Performed:**
  - Do NOT log raw SQL parameter values (`values`) or customer PII to investigate slow queries.
  - Do NOT add manual `CREATE INDEX` directly in Production without a version-controlled Prisma migration (or use `CONCURRENTLY` via an approved migration plan).
