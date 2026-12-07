# Monitoring, Observability & Readiness Architecture

- **Applies To**: `apps/api` (NestJS 11 + PostgreSQL + Redis), `apps/web` (Next.js 16), and `apps/mobile` (Flutter)
- **Related Documents**: [SYSTEM_QUALITY_AUDIT.md](./SYSTEM_QUALITY_AUDIT.md) · [LOADING_AND_ERROR_HANDLING.md](./LOADING_AND_ERROR_HANDLING.md) · [PERFORMANCE_OPTIMIZATION.md](./PERFORMANCE_OPTIMIZATION.md) · [SECURITY_HARDENING.md](../security/SECURITY_HARDENING.md)

---

## 1. End-to-End Request Correlation (`x-request-id`)

Every API transaction is traceable across browser/mobile UI, structured backend logs, audit records, and error envelopes without exposing sensitive payloads:

1. **Client Generation & Propagation**:
   - `@retail-erp/api-client` ([index.ts](../../packages/api-client/src/index.ts)), `postAuthenticatedFormData` ([api.ts](../../apps/web/src/lib/api.ts)), and Mobile `ApiClient` ([api_client.dart](../../apps/mobile/lib/core/network/api_client.dart)) attach a unique `x-request-id` header to every outbound HTTP request.
2. **Backend Validation & Async Context**:
   - `RequestIdMiddleware` validates incoming `x-request-id` (`/^[A-Za-z0-9._:-]{1,64}$/`) or generates a fresh UUID, echoes `x-request-id` on the HTTP response header, and stores `{ requestId, ipAddress, userAgent }` inside `requestCorrelationStorage` (`AsyncLocalStorage`) for access logs, `AuditLogsFacade`, slow-query logs, and `HttpExceptionFilter`.
3. **Support Surface Visibility**:
   - Web `<QueryErrorState />` & error boundaries and Mobile `AppErrorBanner` & release `DiagnosticsSheet` display `requestId` so shop staff or customers can share an exact correlation ID with operators.

---

## 2. Backend Metrics, Slow-Query Telemetry & Health Probes (`apps/api`)

### 2.1 Bounded In-Memory Metrics & Prometheus Exposition

[metrics-registry.service.ts](../../apps/api/src/common/infrastructure/observability/metrics-registry.service.ts) uses pre-allocated `O(1)` `Float64Array` circular ring buffers (`2,000` overall request samples, `1,000` POS checkout samples — zero unbounded memory growth or `Array.shift()` overhead) exposed to Platform Super-Admins at:

- **JSON Snapshot**: `GET /api/v1/platform/metrics`
- **Prometheus Text Exposition (`0.0.4`)**: `GET /api/v1/platform/metrics/prometheus`

| Metric Group                         | Tracked Signals                                                                                                                                                                                                |
| ------------------------------------ | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **HTTP Traffic & Error Classes**     | `totalRequests`, `statusClasses` (`2xx`, `4xx`, `5xx`), `slowRequestsOver250Ms`                                                                                                                                |
| **Latency Percentiles**              | Overall `{ count, p50Ms, p95Ms, p99Ms, maxMs }` and `posCheckout` `{ count, p50Ms, p95Ms, p99Ms, maxMs }`                                                                                                      |
| **Database Pools & Health**          | Aggregate `dbPool` + per-pool breakdown (`platform` & each active `dbKey`: `{ totalCount, idleCount, waitingCount, max }`), `slowQueriesOver100Ms`, `dbTimeoutsAndConflicts` (`P2028`/`57014`/`55P03`/`40P01`) |
| **Multi-Tenant & Rate-Limit Health** | `tenantRoutingFailures`, `rateLimitRejections` (`429`), `redisRateLimitFallbacks`                                                                                                                              |
| **Security & Auth Signals**          | `authFailures`, `accountLockouts` (`423`), `refreshTokenReuses` (`SECURITY_REFRESH_TOKEN_REUSE`)                                                                                                               |

### 2.2 Redacted Slow-Query Detection

- `instrumentPgPoolForSlowQueries` in [pg-pool.config.ts](../../apps/api/src/common/infrastructure/database/pg-pool.config.ts) wraps `pool.query` and checked-out `client.query` across both `PlatformPrismaService` and `TenantConnectionManager`.
- Queries taking `>= 100 ms` increment `slowQueriesOver100Ms` and emit a structured `Logger.warn` (`SLOW_DB_QUERY`) containing `{ poolKey, sqlVerb, durationMs, requestId }` — **never** logging SQL parameter values, connection URLs, or customer PII.

### 2.3 Liveness (`/api/v1/health`) vs Bounded Readiness (`/api/v1/health/ready`)

- Both probe endpoints on [health.controller.ts](../../apps/api/src/modules/health/health.controller.ts) are exempted from `IdentityThrottlerGuard` so container/Kubernetes/load-balancer probes never consume IP rate-limit budgets.
- **`GET /api/v1/health` (Liveness)**: Zero database or network I/O; returns process liveness immediately (`api.Dockerfile` `HEALTHCHECK` target).
- **`GET /api/v1/health/ready` (Readiness)**: Verifies `PlatformPrismaService`, all active `TenantConnectionManager` Business DB pools, and `RedisRateLimitStore.ping(1500)` (when `REDIS_URL` is configured), wrapped in a hard **`2,000 ms` `Promise.race` timeout** so hung downstream sockets return `503 SERVICE_UNAVAILABLE` within 2 seconds.

---

## 3. Client Error & Crash Telemetry (Redacted by Design)

1. **Next.js Web (`apps/web/src/lib/client-telemetry.ts`)**:
   - Maintains a bounded `100`-entry ring buffer capturing `RENDER_ERROR` (from `error.tsx` / `global-error.tsx`), `UNHANDLED_ERROR` (`window` `error` / `unhandledrejection`), and `API_FAILURE` (`5xx`, timeout, and network failures deduplicated by `requestId`).
   - Scrubs `Bearer` tokens, JWTs, query strings, emails, passwords/PINs/secrets, and stack traces before storage or forwarding to `registerClientTelemetryReporter(...)`.
2. **Flutter Mobile (`apps/mobile/lib/core/logging/app_logger.dart` & `main.dart`)**:
   - `FlutterError.onError` and `PlatformDispatcher.instance.onError` route uncaught framework and async isolate errors through `AppLogger.recordCrash(...)` (`200`-entry bounded ring buffer + optional `CrashReporterCallback onCrash`).
   - Scrubs 3-segment JWTs, PIN/passcode digits, cookies/secrets, and Myanmar/E.164 phone numbers while preserving `file.dart:line:col` stack frames. Verbose console `developer.log` output is disabled in `kReleaseMode`, and `AppLogger` is wiped on `logout()` and `handleSessionExpired()`.

---

## 4. Recommended Production Monitoring Architecture

Before enabling external SaaS telemetry agents in production, adopt the following vendor-clean architecture using the hooks already built into the repository:

```mermaid
flowchart LR
  Web["Next.js Web (client-telemetry.ts)"] -->|"x-request-id + Redacted Reporter"| Sentry["Error Sink (Sentry / OTel)"]
  Mobile["Flutter App (AppLogger.recordCrash)"] -->|"Redacted onCrash Hook"| Crash["Crashlytics / Sentry Flutter"]
  API["NestJS API (/platform/metrics/prometheus + JSON stdout)"] -->|"Scrape / OTLP Push"| Prom["Grafana Cloud / Prometheus"]
  API -->|"Log Drain (Zero PII)"| Logs["Loki / CloudWatch / Datadog Logs"]
  Prom --> Alerts["Alert Manager (Pager / Slack)"]
```

### Recommended Production Alert Thresholds

| Alert Signal                                              | Threshold                         | Severity            | Operator Action                                                                                            |
| --------------------------------------------------------- | --------------------------------- | ------------------- | ---------------------------------------------------------------------------------------------------------- |
| **API `5xx` Error Rate**                                  | `> 1.0%` over `5m`                | **Critical (`P0`)** | Inspect structured logs by `requestId`; check `/api/v1/health/ready` & Neon/Postgres status                |
| **Readiness Probe (`503`)**                               | `>= 2` consecutive failures       | **Critical (`P0`)** | Check `Platform` / `Business` DB connectivity and `REDIS_URL` reachability                                 |
| **Refresh-Token Reuse (`refreshTokenReuses`)**            | `> 0` in `5m`                     | **High (`P1`)**     | Review `SECURITY_REFRESH_TOKEN_REUSE` logs for stolen cookie/token replay; confirm user session revocation |
| **POS Checkout `P95` Latency**                            | `> 250 ms` over `10m`             | **High (`P1`)**     | Check `slowQueriesOver100Ms`, `dbTimeoutsAndConflicts`, and `dbPool.waitingCount`                          |
| **DB Pool Saturation (`waitingCount`)**                   | `waitingCount > 0` sustained `2m` | **High (`P1`)**     | Inspect per-`dbKey` pool saturation in `/api/v1/platform/metrics`; tune `DB_POOL_MAX` / Neon pooler        |
| **Redis Rate-Limit Fallback (`redisRateLimitFallbacks`)** | `> 0` in `5m`                     | **Medium (`P2`)**   | Verify managed Redis TLS endpoint / `maxclients` quota                                                     |
