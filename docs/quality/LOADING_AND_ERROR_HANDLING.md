# Loading States, Error Handling & Submission Resilience

- **Applies To**: `apps/api` (NestJS 11 + Prisma 7), `packages/api-client`, `apps/web` (Next.js 16 Staff Admin & Counter Portal), and `apps/mobile` (Flutter Customer Portal)
- **Design System**: Liquid Mist v3.3.0 (`ADR-0010`, `ADR-0011`, `ADR-0019`, `ADR-0020`)
- **Related Documents**: [SYSTEM_QUALITY_AUDIT.md](./SYSTEM_QUALITY_AUDIT.md) · [PERFORMANCE_OPTIMIZATION.md](./PERFORMANCE_OPTIMIZATION.md) · [OBSERVABILITY.md](./OBSERVABILITY.md) · [SECURITY_HARDENING.md](../security/SECURITY_HARDENING.md)

---

## 1. Architecture Overview

Duwun Star ERP enforces a uniform, fail-safe request lifecycle across backend, web, and mobile without introducing duplicate network clients or secondary exception frameworks:

1. **Deterministic Timeouts at Every Boundary**: Every HTTP server socket, outbound S3 call, Prisma interactive transaction, PostgreSQL lock/statement check, Web `fetch`, XHR upload, and Mobile `Dio` call has an explicit upper bound so stalled downstream resources never hang worker threads or UI spinners indefinitely.
2. **Single Canonical Error Contract (`ApiErrorEnvelope`)**: All backend validation, domain, rate-limit, Prisma, PostgreSQL, Express parser, and unexpected 5xx failures normalize into `ApiErrorEnvelope` (`statusCode`, `code`, `message`, `requestId`, `timestamp`, `path`, `details`) with strict 5xx message sanitization.
3. **Bilingual (`EN` / `MY`) Client Error Recovery**: Both `apps/web` and `apps/mobile` translate canonical `ApiErrorEnvelope.code` values and transport error categories into user-friendly English and Myanmar (`NotoSansMyanmar`) messages, expose `requestId` support references, and provide one-click `Retry` recovery without retrying deterministic `4xx` responses or financial mutations.
4. **Idempotent & Synchronous Duplicate-Submit Protection**: Mutating forms combine synchronous closure locks (`useSubmitLock` on Web, `isLoading ? null : onPressed` on Mobile) with payload-bound `Idempotency-Key` reuse (`PayloadIdempotencyTracker`).

---

## 2. Backend Request Lifecycle, Timeouts & Error Translation (`apps/api`)

### 2.1 Multi-Layer Timeout Configuration

| Boundary                                                                  | Default Timeout                                                              | Implementation                                                                                       | Purpose                                                                                                                                                 |
| ------------------------------------------------------------------------- | ---------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node HTTP `keepAliveTimeout` / `headersTimeout`**                       | `65,000 ms` / `66,000 ms`                                                    | [main.ts](../../apps/api/src/main.ts)                                                                | Exceeds 60s reverse-proxy / ALB idle keep-alive to prevent upstream `502` race conditions                                                               |
| **Node HTTP `requestTimeout`**                                            | `35,000 ms`                                                                  | [main.ts](../../apps/api/src/main.ts)                                                                | Bounds slow-loris / stalled request bodies; `app.enableShutdownHooks()` drains DB pools on `SIGTERM`                                                    |
| **Vercel Serverless Function Duration**                                   | `60 s`                                                                       | [vercel.json](../../apps/api/vercel.json)                                                            | Aligned with 60s batch import (`commitImport`) and stock-count approval (`approveStockCount`) budgets                                                   |
| **PostgreSQL Pool Connect & Idle Timeouts**                               | `5,000 ms` (serverless) / `8,000 ms` (container) connect; `10s` / `30s` idle | [pg-pool.config.ts](../../apps/api/src/common/infrastructure/database/pg-pool.config.ts)             | Prevents infinite TCP connect hangs when a DB host is unreachable (`DB_POOL_CONNECTION_TIMEOUT_MS`)                                                     |
| **PostgreSQL Session Idle-in-Transaction**                                | `30,000 ms`                                                                  | [pg-pool.config.ts](../../apps/api/src/common/infrastructure/database/pg-pool.config.ts)             | Direct PG connections set `-c timezone=UTC -c idle_in_transaction_session_timeout=30000` (omitted automatically on `-pooler` / PgBouncer URLs)          |
| **Prisma Interactive Transaction (`statement_timeout` & `lock_timeout`)** | `20,000 ms` statement (`60,000 ms` batch) · `5,000 ms` lock                  | [unit-of-work.service.ts](../../apps/api/src/common/infrastructure/database/unit-of-work.service.ts) | Applied via transaction-local `set_config('lock_timeout', ...)` & `set_config('statement_timeout', ...)` inside the single initial RLS `$queryRaw` call |
| **S3 / Object Storage Commands**                                          | `15,000 ms`                                                                  | [s3-storage.adapter.ts](../../apps/api/src/modules/attachments/infrastructure/s3-storage.adapter.ts) | `AbortSignal.timeout` on `HeadObject`, `GetObject`, `PutObject`, `CopyObject`, and `DeleteObject`                                                       |

### 2.2 Global Error Translation & 5xx Sanitization

[http-exception.filter.ts](../../apps/api/src/common/presentation/filters/http-exception.filter.ts) delegates database and driver errors to [prisma-error-translator.ts](../../apps/api/src/common/infrastructure/database/prisma-error-translator.ts) (duck-typed across both `@prisma/platform-client`, `@prisma/business-client`, and `@prisma/adapter-pg` driver causes):

| Source Exception / SQLSTATE                                               | HTTP Status   | Canonical `code`                                     | Client Message Guarantee                                                                                         |
| ------------------------------------------------------------------------- | ------------- | ---------------------------------------------------- | ---------------------------------------------------------------------------------------------------------------- |
| `ValidationPipe` DTO error                                                | `400`         | `VALIDATION_ERROR`                                   | Structured `details[]` field errors                                                                              |
| Malformed JSON body (`SyntaxError`)                                       | `400`         | `INVALID_JSON_PAYLOAD`                               | Safe static JSON syntax message                                                                                  |
| Body exceeds `256kb` (`entity.too.large`)                                 | `413`         | `PAYLOAD_TOO_LARGE`                                  | Safe static payload size message                                                                                 |
| Prisma `P2025` / missing storage object (`NoSuchKey`, `ENOENT`)           | `404`         | `RESOURCE_NOT_FOUND` / `ATTACHMENT_OBJECT_NOT_FOUND` | Zero file-path or bucket key leakage                                                                             |
| Prisma `P2002` / PG `23505` unique constraint                             | `409`         | `RESOURCE_ALREADY_EXISTS`                            | Zero SQL index or column name leakage                                                                            |
| Prisma `P2003` / PG `23503` composite FK violation                        | `409`         | `RELATED_RESOURCE_CONFLICT`                          | Zero schema/constraint leakage                                                                                   |
| Prisma `P2034` / PG `40001`, `40P01`, `55P03` lock/serialization conflict | `409`         | `CONCURRENT_MODIFICATION_CONFLICT`                   | Safe retryable conflict message                                                                                  |
| PG `42501` immutability trigger vs RLS policy denial                      | `409` / `403` | `IMMUTABLE_RECORD` / `FORBIDDEN`                     | Distinguishes append-only financial ledger triggers from access denials                                          |
| `RateLimitExceededException`                                              | `429`         | `RATE_LIMIT_EXCEEDED`                                | Includes `Retry-After` header                                                                                    |
| `PrismaClientInitializationError` / PG `08*` / `53300` / S3 `503`         | `503`         | `DATABASE_UNAVAILABLE` / `SERVICE_UNAVAILABLE`       | `dbKey` aliases and connection strings strictly redacted                                                         |
| Prisma `P2028` / PG `57014` (`statement_timeout`)                         | `504`         | `DATABASE_OPERATION_TIMEOUT`                         | Safe timeout message with `requestId`                                                                            |
| Any other `HttpException` (`>= 500`) or unknown `Error`                   | `500`–`504`   | Static allowlist only                                | **Never** echoes arbitrary `exception.message` or stack traces; full context logged server-side with `requestId` |

### 2.3 Cross-Database Compensation Safety (`ADR-0012`)

Because Platform DB and Business DB are physically separated without two-phase commit (`2PC`):

- **Settings & Membership Updates** ([prisma-setting.repository.ts](../../apps/api/src/modules/settings/infrastructure/prisma-setting.repository.ts), [prisma-users.repository.ts](../../apps/api/src/modules/users/infrastructure/prisma-users.repository.ts)): Lock and snapshot the previous Platform record before updating Platform DB, and execute explicit compensating rollback (`compensatePlatformTenant` / membership restoration) if the subsequent Business DB transaction fails.
- **Self-Service Security Actions** ([users.service.ts](../../apps/api/src/modules/users/application/users.service.ts)): Once an irreversible Platform credential/MFA/session-revocation commit succeeds, secondary Business DB `audit_logs` writes execute via `recordBestEffortStaffSelfAudit` (`try/catch` logging structured `CROSS_DB_AUDIT_WRITE_FAILED` on transient Business DB failure) rather than returning a false `500` to the user.

---

## 3. Staff Admin Web Portal (`apps/web` & `packages/api-client`)

### 3.1 Loading States, Skeletons & Upload Progress

- **Session Bootstrap & Isolation**:
  - [layout.tsx](../../apps/web/src/app/%28admin%29/layout.tsx) renders an accessible Liquid Mist status card (`role="status"`, `aria-live="polite"`, `motion-reduce:animate-none`) during session bootstrap.
  - [auth-provider.tsx](../../apps/web/src/providers/auth-provider.tsx) cancels in-flight queries (`queryClient.cancelQueries()`) and clears cache on logout, expiry, session rotation, and cross-tab identity changes (`BroadcastChannel("retail-erp:auth-sync")`), preventing stale cross-tenant data flashes.
- **Route & Section Skeletons**:
  - App Router `loading.tsx` files live at [admin/loading.tsx](../../apps/web/src/app/%28admin%29/admin/loading.tsx) and [counter/loading.tsx](../../apps/web/src/app/%28counter%29/counter/loading.tsx).
  - Reusable Liquid Mist skeletons in [page-loading-skeleton.tsx](../../apps/web/src/components/erp-ui/page-loading-skeleton.tsx) (`DashboardPageSkeleton`, `WorkspacePageSkeleton`, `FormCardSkeleton`, `PosCatalogSkeleton`, `UploadProgressBar`) and [table-skeleton.tsx](../../apps/web/src/components/erp-ui/table-skeleton.tsx) ensure initial loads on POS, Imports, Catalog Taxonomy, Settings, Profile, and Dashboard never flash premature `"No records"` empty states or shift layout heights.
- **File Upload & CSV Export Progress**:
  - [presigned-upload.ts](../../apps/web/src/lib/presigned-upload.ts) (`uploadPresignedAttachment`) consolidates all S3 presigned uploads (`Product`, `Expense`, and `Historical Import` attachments) using `XMLHttpRequest` (`xhr.upload.onprogress`, `60s` timeout, `AbortSignal` cancellation) wired to `<UploadProgressBar />` (`0%–100%`).
  - [report-export.ts](../../apps/web/src/features/reports/report-export.ts) (`fetchAllInventoryValuationItems`) paginates all matching rows (`limit: 100` batches with `AbortSignal` and `isExportingCsv` button lock) so Inventory Valuation CSV exports never truncate to the 20-row table page.

### 3.2 Error Boundaries, Smart Query Retries & Localized Recovery

- **App Router Error Boundaries**:
  - [global-error.tsx](../../apps/web/src/app/global-error.tsx), [not-found.tsx](../../apps/web/src/app/not-found.tsx), [(admin)/error.tsx](../../apps/web/src/app/%28admin%29/error.tsx), and [(counter)/error.tsx](../../apps/web/src/app/%28counter%29/error.tsx) catch render and chunk errors without exposing stack traces, offering bilingual `EN`/`MY` recovery (`reset()` + safe `/admin` or `/counter` navigation) and `requestId`/`digest` display.
- **Client Timeout & Retry Policy**:
  - `@retail-erp/api-client` ([index.ts](../../packages/api-client/src/index.ts)) enforces a deterministic `25,000 ms` `defaultTimeoutMs` (`30,000 ms` on `postAuthenticatedFormData` in [api.ts](../../apps/web/src/lib/api.ts)).
  - `shouldRetryQuery` in [query-provider.tsx](../../apps/web/src/providers/query-provider.tsx) retries at most **1 time** strictly on transient network/timeout errors or HTTP `502`/`503`/`504`. Deterministic `4xx` (`400`, `401`, `403`, `404`, `409`, `422`, `429`), `500`, user aborts, and **all mutations** (`mutations.retry: false`) are never automatically retried.
- **Reusable `<QueryErrorState />` & `EN`/`MY` Error Dictionary**:
  - `formatLocalizedApiError` ([api.ts](../../apps/web/src/lib/api.ts)) maps 28+ `ApiErrorEnvelope.code` values, status codes, timeouts, and browser `Failed to fetch` errors into localized `EN` and `MY` copy (`apiErrors.*` in `en.json` / `my.json`).
  - [query-error-state.tsx](../../apps/web/src/components/erp-ui/query-error-state.tsx) renders ahead of `<EmptyState>` across all list, POS, dashboard, and report views with localized message, `requestId` badge, and a `Retry` button.
  - Mid-session refresh expiry sets `retail-erp:session-expired` in `sessionStorage` and renders a localized warning banner on [login-portal-view.tsx](../../apps/web/src/features/auth/login-portal-view.tsx).

### 3.3 Synchronous Duplicate-Submit & Idempotency Guards

- [use-submit-lock.ts](../../apps/web/src/lib/use-submit-lock.ts) (`useSubmitLock` / `triggerLockedMutation`) blocks rapid double-Enter / double-click submissions synchronously in the same event-loop tick before React re-renders `disabled={mutation.isPending}`.
- [idempotency.ts](../../apps/web/src/lib/idempotency.ts) (`PayloadIdempotencyTracker`) binds a deterministic UUID to the serialized payload across POS checkout, Payments, Stock Adjustments, Purchases, Imports, Loyalty adjustments, Expense creation, Catalog creation, and Staff invitations, rotating the key only after `onSuccess` or payload modification.

---

## 4. Customer Mobile Portal (`apps/mobile`)

### 4.1 Cold-Start Recovery, Pull-to-Refresh, Offline Strip & Pagination

- **Offline Cold-Start Session Preservation**:
  - [auth_controller.dart](../../apps/mobile/lib/features/auth/presentation/auth_controller.dart) clears stored tokens and redirects to `/login` **only** on `UnauthorizedFailure` / `ForbiddenFailure`. Transient `NetworkFailure` or `ServiceUnavailableFailure` / `ServerFailure` during cold-start session restore (including when a 15m access token is expired and `POST /auth/refresh` fails due to an offline/`502` outage) preserves tokens in `SecureTokenStorage` and keeps [app_router.dart](../../apps/mobile/lib/core/router/app_router.dart) on `SplashScreen`'s bilingual (`EN`/`MY`) recovery card (**Retry** + **Back to Sign In**).
- **Non-Blocking Offline Banner & Data-Preserving Refresh**:
  - [network_connectivity.dart](../../apps/mobile/lib/core/network/network_connectivity.dart) tracks live transport connectivity from `ApiClient` interceptors, surfacing `AppOfflineBanner` (`Semantics(liveRegion: true)`, `Reconnect` CTA) in [portal_shell_screen.dart](../../apps/mobile/lib/features/portal/presentation/portal_shell_screen.dart) without unmounting cached tabs (`ValueKey('portal-navigation-shell')`).
  - All 6 portal list and detail screens enable `AlwaysScrollableScrollPhysics()` inside `RefreshIndicator` and guard `refresh()` with `try/catch`, preserving already-loaded items on screen and displaying a localized `SnackBar` (`showSafeRefreshErrorSnackBar`) if an offline refresh fails.
- **Independent Overview & Lazy Pagination (`>25` Records)**:
  - `portalRecentInvoicesProvider` (`limit: 5`, unfiltered) decouples Overview from Invoices tab filter chips.
  - Invoices, Receipts, and Loyalty Ledger render lazily via `ListView.builder` and expose inline `AppButton(isLoading: ...)` `"Load More"` pagination backed by `PortalPageMeta`.

### 4.2 `AppFailure` Hierarchy & Bilingual `EN`/`MY` Error Mapping

- [api_client.dart](../../apps/mobile/lib/core/network/api_client.dart) configures `connectTimeout` (`10s`), `sendTimeout` (`15s`), and `receiveTimeout` (`20s`) while preserving single-flight `401` token refresh coalescing (`_refreshCompleter` + `_authEpoch`).
- [app_failure.dart](../../apps/mobile/lib/core/errors/app_failure.dart) models `NetworkFailure` (`NetworkErrorKind`: `timeout`, `offline`, `cleartextBlocked`, `badCertificate`, `cancelled`, `unknown`), `UnauthorizedFailure`, `ForbiddenFailure`, `NotFoundFailure`, `ValidationFailure`, `RateLimitFailure` (`429` + `Retry-After` seconds), `ServiceUnavailableFailure` (`502`/`503`/`504`), and `ServerFailure`, extracting `requestId` from JSON body -> response `x-request-id` header -> request `x-request-id` header.
- `AppFailure.localizedMessage(l10n)` ([app_l10n.dart](../../apps/mobile/lib/core/l10n/app_l10n.dart)) guarantees Myanmar (`MY`) users always receive curated Burmese error messages, and `AppErrorBanner` ([app_feedback.dart](../../apps/mobile/lib/core/widgets/app_feedback.dart)) displays optional `requestId` references with `>= 48dp` `Retry` actions at up to `2.0x` text scale.
