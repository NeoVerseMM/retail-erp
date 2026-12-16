# Duwun Star Retail ERP — Phase 3.5 Monitoring & Observability Design

- **Date:** 2026-12-16
- **Phase:** Phase 3.5 — Monitoring & Operational Readiness
- **Scope:** NestJS API (`apps/api`), Platform & Business PostgreSQL pools (`@prisma/adapter-pg` + `pg.Pool`), optional Redis transport (`RedisRateLimitStore`), and Backup / Restore / Multi-DB Migration operational jobs.
- **Database Topology Preserved:** Separate Platform DB (`duwunstar_platform_*`) + Business DB (`duwunstardev` / `duwunstaruat` / `duwunstar`) routed via `platform.tenant_databases.db_key`. No Pool 01 introduced; zero RLS weakening; zero new external paid APM dependencies.

---

## 1. Observability Architecture

The monitoring stack builds strictly on top of existing zero-dependency runtime infrastructure exported globally from `DatabaseModule` (`apps/api/src/common/infrastructure/database/database.module.ts`):

```mermaid
flowchart LR
    HTTP["HTTP Request / Express<br/>(app.setup.ts + RequestIdMiddleware)"] --> ALS["AsyncLocalStorage<br/>requestId · tenantId · dbKey · errorCode"]
    HTTP --> Metrics["MetricsRegistryService<br/>(Rolling Float64Array Buffers + Safe Counters)"]
    HTTP --> Logs["structured-logger.ts<br/>(Redacted JSON Logs + Route Templates)"]
    ErrFilter["HttpExceptionFilter"] --> Logs
    ErrFilter --> Metrics

    PlatformDB["PlatformPrismaService<br/>pg.Pool + @prisma/adapter-pg"] --> PoolHook["instrumentPgPoolForSlowQueries<br/>duration · slow query · pool error · timeout"]
    BizDB["TenantConnectionManager<br/>Bounded Business pg.Pools"] --> PoolHook
    UoW["PrismaUnitOfWork"] --> Metrics
    PoolHook --> Metrics
    PoolHook --> Logs

    Redis["RedisRateLimitStore<br/>(Optional RESP Socket)"] --> Metrics

    Jobs["Backup / Restore / Multi-DB Migration<br/>Services"] --> JobMon["OperationalJobMonitor"]
    JobMon --> Metrics
    JobMon --> Logs

    Health["HealthController<br/>/health · /health/live · /health/ready · /health/dependencies"] --> PlatformDB
    Health --> BizDB
    Health --> Redis
    Health --> Metrics

    Metrics --> Alerts["AlertEvaluatorService<br/>(StructuredLogAlertProvider + Optional Webhook)"]
    Metrics --> Prom["GET /api/v1/platform/metrics<br/>GET /api/v1/platform/metrics/prometheus"]
    Alerts --> AlertApi["GET /api/v1/platform/observability/alerts"]
```

### Failure Isolation Principle

All telemetry hooks (`MetricsRegistryService`, `OperationalJobMonitor`, `AlertEvaluatorService`, `pg-pool.config.ts`, `HttpExceptionFilter`, `HealthController`, and `app.setup.ts`) execute inside defensive `try/catch` guards. Monitoring or alert provider failures **never** interrupt or crash application requests, database queries, or operational jobs. No synchronous external monitoring HTTP calls occur on critical request paths.

---

## 2. Health Check Endpoints (`HealthController`)

All public health routes live under `@Public() @Controller("health")` (`/api/v1/health/*`) and enforce bounded timeouts (`DEFAULT_READINESS_TIMEOUT_MS = 2_000ms`, Redis `PING <= 1_500ms`). Public responses **never** expose connection strings, hostnames, database names, pool counts, credentials, or raw error stacks.

| Endpoint                          | Purpose                         | Downstream I/O                                                             |                  HTTP Status                   | Public Response Shape                                                                                                         |
| :-------------------------------- | :------------------------------ | :------------------------------------------------------------------------- | :--------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health`              | Default liveness probe          | **None**                                                                   |                     `200`                      | `{ status: "ok", service, version, timestamp }`                                                                               |
| `GET /api/v1/health/live`         | Explicit process liveness probe | **None**                                                                   |                     `200`                      | `{ status: "ok", service, version, timestamp }`                                                                               |
| `GET /api/v1/health/ready`        | Traffic readiness gate          | Platform `SELECT 1`, bounded Business DB `SELECT 1`, optional Redis `PING` |                 `200` or `503`                 | `200`: `{ status: "ok", ... }`; `503`: standard `ApiErrorEnvelope`                                                            |
| `GET /api/v1/health/dependencies` | Sanitized dependency breakdown  | Same bounded parallel probes                                               | `200` (`ok`) or `503` (`degraded`/`unhealthy`) | `{ status: "ok" \| "degraded" \| "unhealthy", service, version, timestamp, dependencies: { platformDb, businessDb, redis } }` |

### Bounded Multi-Tenant Readiness Design

`TenantConnectionManager.checkReadiness()` **never** queries or enumerates all rows of `platform.tenant_databases` on health probes. It checks only the configured `DEFAULT_BUSINESS_DB_KEY` plus at most `4` most-recently-used already-warm pools (`MAX_READINESS_BUSINESS_POOLS = 5`) in parallel inside the 2-second ceiling so health checks cannot trigger connection storms on Neon.

---

## 3. Database & Pool Observability (`@prisma/adapter-pg` + `pg.Pool`)

Prisma 7 does **not** expose internal pool metrics directly; however, Duwun Star instantiates `pg.Pool` explicitly and passes it to `PrismaPg`.

| Signal                            | Source                                                                | Exact Measurement                                                                          |
| :-------------------------------- | :-------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- |
| Pool total / idle / waiting / max | `pg.Pool.totalCount`, `.idleCount`, `.waitingCount`, `poolConfig.max` | Direct driver counters per pool (`platform`, `business:<dbKey>`)                           |
| Active connections                | Derived: `Math.max(0, totalCount - idleCount)`                        | Exposed in JSON (`activeCount`) & Prometheus (`state="active"`)                            |
| Pool utilization ratio            | Derived: `max > 0 ? active / max : 0`                                 | Exposed in JSON (`utilizationRatio`) & Prometheus (`retail_erp_db_pool_utilization_ratio`) |
| Query duration quantiles          | `instrumentPgPoolForSlowQueries` wrapping `PoolClient.query`          | Rolling 2,000-sample `Float64Array` (`p50`, `p95`, `p99`, `max`, `avg`, `count`)           |
| Slow queries                      | Queries `>= DB_SLOW_QUERY_THRESHOLD_MS` (default `100ms`)             | Counter + redacted `SLOW_DB_QUERY` JSON log (SQL verb only — zero parameters/table PII)    |
| Pool acquisition timeouts         | `pg.Pool.connect` rejection matching connect/timeout errors           | Counter `retail_erp_db_pool_acquisition_timeouts_total`                                    |
| DB connection errors              | `pg.Pool.on("error")`, connect failures, readiness failures           | Counter `retail_erp_db_connection_errors_total` + redacted `DB_POOL_ERROR` log             |
| DB transaction failures           | `PrismaUnitOfWork` catch block (excludes expected 4xx domain errors)  | Counter `retail_erp_db_transaction_failures_total`                                         |

### Verified Limitations (Honest Boundary)

1. **Per-Instance View Only:** In Vercel Fluid Compute / multi-instance deployments, `pg.Pool` counters reflect only the current Node.js instance — not Neon's server-side PgBouncer aggregate across all warm serverless instances. Use Neon Console / Neon Metrics for global server-side connection counts.
2. **Prisma Internal Transaction Queue:** Prisma does not expose internal interactive-transaction wait queue metrics beyond `pg.Pool.waitingCount` and `P2024`/`P2028` timeout errors.

---

## 4. Structured Logging & Redaction (`structured-logger.ts`)

Every HTTP access log (`app.setup.ts`), exception log (`HttpExceptionFilter`), slow-query / pool-error log (`pg-pool.config.ts`), readiness failure log, operational job event (`OperationalJobMonitor`), and alert event (`StructuredLogAlertProvider`) uses one consistent JSON envelope:

```json
{
  "timestamp": "2026-12-16T16:00:00.000Z",
  "severity": "INFO",
  "environment": "development",
  "service": "retail-erp-api",
  "event": "HTTP_REQUEST",
  "requestId": "req-corr-99",
  "tenantId": "01930000-0000-7000-8000-00000000000a",
  "dbKey": "duwunstardev",
  "method": "GET",
  "path": "/api/v1/invoices/01930000-0000-7000-8000-000000000099",
  "routeTemplate": "/api/v1/invoices/:id",
  "statusCode": 200,
  "durationMs": 14.2,
  "errorClassification": "NONE",
  "errorCode": null,
  "actorType": "STAFF"
}
```

### Mandatory Redaction Rules

- **Sensitive Keys Redacted Recursively:** `password`, `passcode`, `pin`, `posPin`, `token`, `accessToken`, `refreshToken`, `deviceToken`, `approvalToken`, `csrfToken`, `authorization`, `cookie`, `secret`, `apiKey`, `encryptionKey`, `databaseUrl`, `connectionString`, `privateKey`, `s3_secret_key`.
- **Sensitive Inline Patterns Redacted:** `postgresql://...`, `rediss?://...`, `Bearer <token>`, `Basic <creds>`, JWTs (`eyJ...`), opaque refresh tokens (`pt_...`, `rt_...`), AWS keys (`AKIA...`), and inline `password=` / `pin=` / `secret=` / `token=` assignments.
- **Correlation:** `RequestIdMiddleware` validates incoming `x-request-id` (or generates a UUIDv4), sets it on the response header, and binds it to `requestCorrelationStorage` (`AsyncLocalStorage`) so HTTP logs, exception logs, and slow DB query logs correlate cleanly.

---

## 5. Metrics & Cardinality Governance

Protected behind `@RequireAudience("PLATFORM")` (Super-Admin JWT required):

- `GET /api/v1/platform/metrics` — JSON snapshot
- `GET /api/v1/platform/metrics/prometheus` — Prometheus text format `0.0.4`
- `GET /api/v1/platform/observability/alerts` — Read-only evaluation of active operational alerts

### Cardinality Controls

- **Zero unbounded labels:** No Phase 3.5 metric uses `tenant_id`, `user_id`, `request_id`, or raw SQL as Prometheus labels.
- **Controlled `db_key` label:** Validated against `^[a-z][a-z0-9_]{1,63}$` and hard-capped at `MAX_TRACKED_DB_KEYS = 32` (overflow bucket `"other"`).
- **Pre-existing noisy-neighbor series:** `retail_erp_top_tenant_noisy_events` remains capped at `<= 10` heavy tenants (`MAX_TRACKED_TENANTS = 500` in-memory LRU).

### Core Exported Metrics

| Metric                                                      | Type    | Labels                                                                                     |
| :---------------------------------------------------------- | :------ | :----------------------------------------------------------------------------------------- |
| `retail_erp_http_requests_total`                            | Counter | `status_class` (`2xx`, `4xx`, `5xx`)                                                       |
| `retail_erp_http_5xx_error_rate_ratio`                      | Gauge   | —                                                                                          |
| `retail_erp_http_request_duration_ms`                       | Gauge   | `scope` (`overall`, `pos_checkout`), `quantile` (`0.5`, `0.95`, `0.99`)                    |
| `retail_erp_dependency_up`                                  | Gauge   | `dependency` (`platform_db`, `redis`)                                                      |
| `retail_erp_business_db_up`                                 | Gauge   | `db_key` (controlled, `<= 32`)                                                             |
| `retail_erp_db_pool_connections`                            | Gauge   | `pool`, `state` (`total`, `active`, `idle`, `waiting`, `max`)                              |
| `retail_erp_db_pool_utilization_ratio`                      | Gauge   | `pool`                                                                                     |
| `retail_erp_db_query_duration_ms`                           | Gauge   | `quantile` (`0.5`, `0.95`, `0.99`)                                                         |
| `retail_erp_slow_db_queries_total`                          | Counter | —                                                                                          |
| `retail_erp_db_connection_errors_total`                     | Counter | —                                                                                          |
| `retail_erp_db_pool_acquisition_timeouts_total`             | Counter | —                                                                                          |
| `retail_erp_db_transaction_failures_total`                  | Counter | —                                                                                          |
| `retail_erp_db_timeouts_conflicts_total`                    | Counter | —                                                                                          |
| `retail_erp_redis_fallbacks_total`                          | Counter | —                                                                                          |
| `retail_erp_operational_job_runs_total`                     | Counter | `job_type` (`backup`, `restore`, `migration`), `status` (`started`, `succeeded`, `failed`) |
| `retail_erp_operational_job_last_success_timestamp_seconds` | Gauge   | `job_type` (`backup`, `restore`, `migration`)                                              |

---

## 6. Alert Rules & Initial Baseline Thresholds

> [!NOTE]
> The thresholds below are **sensible initial defaults** derived from local/pre-production baselines — they are **not** production-load calibrated yet. Recalibrate after collecting 14–30 days of live UAT/Production traffic baselines.

| Rule Code                 |        Severity        | Initial Threshold                                                 | Cooldown | Runbook   |
| :------------------------ | :--------------------: | :---------------------------------------------------------------- | :------: | :-------- |
| `PLATFORM_DB_UNAVAILABLE` |       `CRITICAL`       | `dependencies.platformDb === "down"`                              |  5 min   | Runbook 2 |
| `BUSINESS_DB_UNAVAILABLE` |       `CRITICAL`       | Any tracked `businessDbByKey[k] === "down"`                       |  5 min   | Runbook 3 |
| `DB_POOL_SATURATION`      | `WARNING` / `CRITICAL` | `>= 80%` or `waiting > 0` / `>= 95%` or `waiting >= 5`            |  5 min   | Runbook 4 |
| `DB_CONNECTION_ERRORS`    |  `HIGH` / `CRITICAL`   | `connErrors + poolTimeouts >= 3` / `>= 10`                        |  5 min   | Runbook 4 |
| `HIGH_HTTP_5XX_RATE`      |  `HIGH` / `CRITICAL`   | `>= 5%` / `>= 15%` (min `20` requests)                            |  5 min   | Runbook 8 |
| `HIGH_API_LATENCY`        |   `WARNING` / `HIGH`   | `p95 >= 500ms` / `>= 1500ms` (min `20` requests)                  |  5 min   | Runbook 9 |
| `SLOW_DB_QUERIES_SPIKE`   |       `WARNING`        | `slowQueriesOver100Ms >= 25`                                      |  5 min   | Runbook 9 |
| `REDIS_UNAVAILABLE`       |       `WARNING`        | Configured Redis `down` or `fallbacks >= 10`                      |  5 min   | Runbook 5 |
| `BACKUP_JOB_FAILED`       |       `CRITICAL`       | `backup.lastStatus === "failed"` or `consecutiveFailures >= 1`    |  5 min   | Runbook 6 |
| `MIGRATION_JOB_FAILED`    |         `HIGH`         | `migration.lastStatus === "failed"` or `consecutiveFailures >= 1` |  5 min   | Runbook 7 |

### Notification Providers (`AlertEvaluatorService`)

1. **`StructuredLogAlertProvider` (Default, Always Active):** Emits redacted structured JSON (`event: "OPERATIONAL_ALERT"`) to stderr/stdout for Vercel Log Drains or container log collectors. Zero credentials required.
2. **`WebhookAlertProvider` (Optional Opt-In):** Enabled only when `ALERT_WEBHOOK_URL` is configured (must use `https://` in `production`/`staging`/`uat`; automatically disabled in `NODE_ENV=test` / Vitest). Enforces a 3-second `AbortController` timeout and catches all network errors cleanly.

---

## 7. Environment & Deployment Configuration

| Variable                           | Required? | Default               | Purpose                                                                                  |
| :--------------------------------- | :-------: | :-------------------- | :--------------------------------------------------------------------------------------- |
| `HTTP_ACCESS_LOG`                  | Optional  | `true` outside `test` | Enables structured JSON HTTP access logs                                                 |
| `DB_SLOW_QUERY_THRESHOLD_MS`       | Optional  | `100`                 | Slow query threshold in milliseconds (`>= 1`)                                            |
| `ALERT_WEBHOOK_URL`                | Optional  | _(unset)_             | Optional Slack/Discord/PagerDuty-compatible webhook (`https://` required in strict envs) |
| `ALERT_API_P95_WARNING_MS`         | Optional  | `500`                 | Override warning p95 API latency alert threshold                                         |
| `ALERT_API_P95_HIGH_MS`            | Optional  | `1500`                | Override high p95 API latency alert threshold                                            |
| `ALERT_SLOW_QUERIES_WARNING_COUNT` | Optional  | `25`                  | Override slow query spike warning count                                                  |
| `REDIS_URL`                        | Optional  | _(unset)_             | Enables distributed Redis rate limiting, revocation epochs, and Redis health monitoring  |
