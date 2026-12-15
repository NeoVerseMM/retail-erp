# Duwun Star Retail ERP — Architecture, Security, Database, Performance & Operational Risks

**Audit Date:** 2026-12-15  
**Scope:** Full working-tree audit across `apps/api`, `apps/web`, `apps/mobile`, `packages/*`, `infrastructure/*`, `.github/workflows/*`, and `docs/*` (zero secrets or credentials exposed).

---

## Severity Classification & Risk Summary

| Severity | Definition | Total Findings | Breakdown by Category |
| :--- | :--- | :---: | :--- |
| **`P0: Critical`** | Immediate functional failure, accounting/financial corruption, or severe onboarding/data-integrity blocker in primary commercial flows. | **2** | 1 Operational/Data Migration · 1 Database/SaaS Control-Plane |
| **`P1: High`** | Release-blocking security privilege escalation, production lockout/outage vector, serverless data loss, or multi-tenant deployment failure. | **11** | 4 Security · 2 Scalability · 1 Database · 2 Performance · 2 Operational |
| **`P2: Medium`** | Degraded multi-pod consistency, secondary branch-scope or lockout gaps, scale bottlenecks (>1k–50k rows), or CI/observability blind spots. | **14** | 3 Architecture · 5 Security · 1 Scalability · 1 Database · 2 Performance · 2 Operational |
| **`P3: Low`** | Documentation drift, defense-in-depth hardening, dead schema cleanup, or minor runtime hygiene. | **7** | 2 Architecture · 3 Security · 1 Database · 1 Performance |

---

## 1. Architecture Inconsistencies

### `ARCH-P1-01` · `P1: High` · Stateful In-Process Memory Assumptions (`JobsModule`, `MetricsRegistryService`) Deployed onto Stateless Vercel Serverless (`vercel.ts`)
- **Affected Files:**
  - `apps/api/src/modules/jobs/infrastructure/fair-tenant-job-queue.service.ts:81-91, 281-291`
  - `apps/api/src/common/infrastructure/observability/metrics-registry.service.ts:182-203`
  - `apps/api/src/vercel.ts:11-35`
  - `apps/api/vercel.json:8-13`
- **Problem:** The primary CD pipeline (`.github/workflows/cd-production.yml`) deploys `apps/api` to **Vercel Serverless Functions** (`api/index.mjs`), yet the uncommitted `FairTenantJobQueueService` stores all `QUEUED`, `RUNNING`, and `COMPLETED` background jobs inside in-memory `Map`s and schedules execution via `setImmediate()` *after* returning `HTTP 202 Accepted` (without Vercel `waitUntil()`). On Vercel Serverless:
  1. Isolates freeze/terminate CPU immediately after sending `202 Accepted`, aborting `IMPORT_COMMIT`, `REPORT_EXPORT`, and `LOYALTY_EXPIRY_SWEEP` mid-transaction.
  2. Subsequent `GET /api/v1/jobs/:id` or `POST /api/v1/jobs/:id/cancel` polls routed to a sibling isolate (or sibling container pod) return **`404 JOB_NOT_FOUND`**.
  3. `MetricsRegistryService` ring buffers reset on every cold start and reflect only one isolate per scrape.
- **Recommended Solution:** Persist background jobs in a tenant-RLS PostgreSQL table (`business.background_jobs`) with S3/`StoragePort` result artifacts (using `SELECT ... FOR UPDATE SKIP LOCKED` workers on containers or `@vercel/functions` `waitUntil()` + durable state on Vercel), and export metrics via OTLP / structured log sinks on serverless deployments.

### `ARCH-P2-01` · `P2: Medium` · Compile-Time Single-`TENANT_CODE` Mobile Binary Conflicts With Multi-Tenant SaaS Distribution
- **Affected Files:**
  - `apps/mobile/lib/core/config/app_config.dart:44-87`
  - `apps/mobile/lib/core/config/server_url_controller.dart:46-58`
  - `docs/adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md`
- **Problem:** `kReleaseMode` Flutter builds hard-require compile-time `--dart-define=TENANT_CODE=...`, binding each signed iOS/Android binary to a single shop. While appropriate for a single white-label shop (`DUWUNSTAR`), shipping separate compiled binaries for 20–200 SaaS tenants multiplies App Store / Play Store signing pipelines and risks **Apple App Store Guideline 4.2.6 / 4.3 (Spam / Template App)** rejection.
- **Recommended Solution:** Keep white-label compile-time `TENANT_CODE` optional for enterprise tier tenants, while allowing the standard commercial Duwun Star Customer App to bind dynamically to one or more shops via a **Shop QR / Shop Code** onboarding step validated server-side against `platform.tenants`.

### `ARCH-P2-02` · `P2: Medium` · Unwired Server Capabilities vs Divergent Frontend Implementations
- **Affected Files:**
  - `apps/api/src/modules/sales/presentation/sales.controller.ts` vs `apps/web/src/features/pos/pos-held-carts.ts:39-65`
  - `apps/api/src/modules/categories/presentation/categories.controller.ts` & `brands.controller.ts` vs `apps/web/src/app/(admin)/admin/catalog/page.tsx`
  - `apps/api/src/modules/jobs/presentation/jobs.controller.ts` vs `packages/api-client/src/index.ts` & `apps/web/src/**`
- **Problem:** Multiple backend modules are fully built and tested in `apps/api` but bypassed or unwired in `apps/web`: (1) POS stores held carts strictly in browser `localStorage` instead of calling `POST/PATCH /api/v1/sales` parked-draft APIs; (2) `/admin/catalog` Taxonomy tab never calls `PATCH /categories/:id`, `PATCH /brands/:id`, or `PATCH /units/:id`; (3) `/api/v1/jobs` has zero client methods in `@retail-erp/api-client` and zero UI consumers.
- **Recommended Solution:** Enforce end-to-end vertical slice completion gates (`DB -> API -> api-contracts -> api-client -> Web UI -> E2E`) before merging new backend controllers.

### `ARCH-P2-03` · `P2: Medium` · Residual `WorkspaceMode` (`LIVE`/`UAT`/`DEMO`) Schema Artifacts Post-`ADR-0013`
- **Affected Files:**
  - `apps/api/prisma/platform/schema.prisma:75-81, 124-126, 194`
  - `docs/development/ROADMAP.md:18-19`
- **Problem:** `ADR-0013` removed in-app workspace switching and demo rotation in favor of isolated `DEV`/`UAT`/`PROD` databases (`ADR-0012`), yet `workspace_mode`, `organization_group_slug`, and `default_workspace_mode` remain in `platform/schema.prisma` and `ROADMAP.md` still lists Flutter Staff POS (`M6A`) and Demo Workspace Rotation (`M7`).
- **Recommended Solution:** Deprecate unused `WorkspaceMode` columns in a non-breaking cleanup ADR/migration and align `ROADMAP.md` with `ADR-0012`, `ADR-0013`, and `ADR-0022`.

### `ARCH-P3-01` & `ARCH-P3-02` · `P3: Low` · Documentation vs Schema vs API Specification Drift
- **Affected Files:**
  - `apps/api/prisma/business/schema.prisma:385` (states `49 tables`; actual: **`68` models**)
  - `docs/architecture/MULTI_TENANT_DESIGN.md:14, 17, 129` & `docs/database/DATABASE_DESIGN.md:5, 14, 24, 61, 76-93` (states `52 tables`, `NUMERIC(18,1)`, dedicated-DB-only per shop, broken `ADR-0012` filename link, and cron-based `SYSTEM` jobs)
  - `docs/requirements/SRS.md:26, 100, 131` (pre-`ADR-0012` single-DB claim & `NUMERIC(18,4)` quantities)
  - `docs/api/API_SPECIFICATION.md:105, 110` (lists non-existent `PATCH /platform/plans` and `POST /auth/password/forgot|reset|change`; omits `PATCH /platform/tenants/:id/database`, `/platform/metrics*`, and `/jobs*`)
  - `AGENTS.md:6` & `.agents/rules/database.md:5` (not yet updated for `ADR-0022` pooled shards `pool_01`)
- **Recommended Solution:** Run a documentation synchronization pass updating table counts (`68`), `ADR-0018` quantity precisions (`22,4` / `24,6` / `28,10`), `ADR-0022` hybrid pooled-shard architecture, and `API_SPECIFICATION.md` against `packages/api-contracts/openapi/openapi.v1.yaml`.

---

## 2. Security Risks

### `SEC-P1-01` · `P1: High` · Multi-Role Cross-Branch Horizontal Privilege Escalation on Routes Omitting `@RequirePermissions`
- **Affected Files:**
  - `apps/api/src/modules/imports/presentation/imports.controller.ts:60-123` & `apps/api/src/modules/imports/application/imports.service.ts:149-160, 224, 320-412`
  - `apps/api/src/modules/expenses/presentation/expenses.controller.ts:55-94` & `apps/api/src/modules/expenses/application/expenses.service.ts:129-139, 320, 358-365`
  - `apps/api/src/modules/cash-management/presentation/daily-closings.controller.ts:170-208` & `daily-closings.service.ts:80-92, 275-398`
  - `apps/api/src/modules/cash-management/presentation/cashier-sessions.controller.ts:203-208, 235-248` & `cash-management.service.ts:537-539, 825-830`
  - `apps/api/src/common/presentation/guards/permission.guard.ts:27-29` & `apps/api/src/common/domain/branch-scope.ts:102-135, 162-183`
- **Risk:** Because these controller actions omit `@RequirePermissions(...)`, `PermissionGuard` skips `narrowPrincipalForRoutePermissions()`. Services check flat `principal.permissions.includes(...)` and call `assertBranchAccess(principal, branchId)` without passing `requiredPermission`. A staff member holding `Manager@BranchA` + `Cashier@BranchB` can:
  1. **Mutate `Branch B`'s inventory, WAC, and AR ledger** via `POST /api/v1/imports/excel/commit` (`OPENING_STOCK` / `HISTORICAL_INVOICES`).
  2. **Read `Branch B`'s confidential expenses, daily closings, and cashier session summaries**.
- **Recommended Solution:** Pass explicit `requiredPermission` (or an `anyOfPermissions` array helper in `branch-scope.ts`) into every `assertBranchAccess`, `resolveScopedBranchFilter`, and `hasBranchPermission` call across `ImportsService`, `ExpensesService`, `DailyClosingsService`, and `CashManagementService`, and require unrestricted tenant-wide scope for tenant-wide `PRODUCTS`/`CUSTOMERS` imports.

### `SEC-P1-02` · `P1: High` · Zero Password / MFA Recovery Paths & `@RequireAudience("STAFF")` Deadlock on Net-New Staff Invitations
- **Affected Files:**
  - `apps/api/src/modules/auth/presentation/auth.controller.ts:73-261`
  - `apps/api/src/modules/users/presentation/users.controller.ts:95-212`
  - `apps/api/src/modules/users/presentation/staff-invitations-auth.controller.ts:24-45`
  - `apps/api/src/modules/users/application/users.service.ts:982-987`
- **Risk:**
  1. **Permanent MFA Lockout Risk:** `SUPER_ADMIN` and MFA-enrolled Owners have **zero TOTP backup recovery codes** and no recovery endpoint; losing an authenticator device permanently locks out control-plane/owner accounts unless an engineer edits `platform.users` via direct SQL.
  2. **Zero Staff Password Recovery:** Neither self-service forgot-password nor Owner/Super-Admin password reset / lockout-unlock endpoints exist.
  3. **Invitation Acceptance Deadlock:** `POST /api/v1/auth/staff/accept-invitation` requires `@RequireAudience("STAFF")`, which requires an active `STAFF` JWT in an existing shop — making it impossible for a brand-new employee with zero prior memberships to accept an invitation.
- **Recommended Solution:** Generate single-use hashed MFA backup codes during `confirmMyMfa`; implement rate-limited, single-use hashed password-reset tokens (`15m` TTL, bumping `token_version`) plus an Owner/Super-Admin reset flow; and convert `POST /auth/staff/accept-invitation` into a `@Public()` token-authenticated endpoint accepting `fullName` + `password` for net-new users.

### `SEC-P1-03` · `P1: High` · Unthrottled Public `GET /api/v1/health/ready` Multi-Pool DB & Redis Amplification DoS
- **Affected Files:**
  - `apps/api/src/common/presentation/guards/identity-throttler.guard.ts:371-379, 457-459`
  - `apps/api/src/modules/health/health.controller.ts:32, 59-110`
  - `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts:161-181`
- **Risk:** `/api/v1/health/ready` is `@Public()` and completely exempted from `IdentityThrottlerGuard`, yet every call runs uncached `SELECT 1` against `PlatformPrismaService`, sequential `SELECT 1` across `defaultDbKey` **plus every instantiated Business DB pool** (up to 32 pools), and Redis `PING`. Flooding `/api/v1/health/ready` exhausts DB connection pools across all shards and prevents Neon serverless computes from sleeping.
- **Recommended Solution:** Coalesce and cache `/api/v1/health/ready` probe results in memory for `3,000–5,000ms` (single-flight promise) and apply a per-IP rate limit (e.g., `60/min`) on unauthenticated external requests while keeping zero-I/O `/api/v1/health` unthrottled.

### `SEC-P1-04` · `P1: High` · `REDIS_URL` Fail-Open Optional in Production (`env.validation.ts`), Fragmenting Brute-Force Rate Limits Across Serverless Isolates
- **Affected Files:**
  - `apps/api/src/common/infrastructure/config/env.validation.ts:97-105`
  - `.env.production.example:1-46`, `.env.vercel.example:49-50`
- **Risk:** `validateEnv()` only logs a warning when `REDIS_URL` is unset in `production`, and production env templates omit `REDIS_URL`. On Vercel Serverless (`vercel.ts`) or multi-pod deployments without Redis, rate-limit buckets fall back to per-isolate memory, multiplying brute-force budgets on 6-digit Customer Passcodes, POS PINs, and MFA codes by the number of isolates (`15 × N` attempts/min).
- **Recommended Solution:** Fail closed at startup in `production` (and `uat` on Vercel) when `REDIS_URL` is unset unless `ALLOW_IN_MEMORY_RATE_LIMIT=true` is explicitly configured, and include `REDIS_URL` in `.env.production.example` and `.env.vercel.example`.

### `SEC-P2-01` .. `SEC-P2-05` · `P2: Medium` · Secondary Auth, RBAC, Proxy & Idempotency Risks
1. **`SEC-P2-01` (`@RequirePermissionOrApproval` Multi-Role Narrowing Bug):** `apps/api/src/common/presentation/guards/permission.guard.ts:53-68` narrows `principal.allowedBranchIds` by `permissionOrApproval`, causing `Manager@BranchA` + `Cashier@BranchB` acting at `Branch B` without `x-approval-token` to receive `403 BRANCH_ACCESS_DENIED` instead of `403 MANAGER_APPROVAL_REQUIRED` (breaking the manager PIN modal on `invoices.void`, `sales-returns`, and `payments.reverse`). *Fix:* Only narrow `principal` by `requiredPermissions`, letting `ApprovalsFacade` check per-branch permission vs approval token.
2. **`SEC-P2-02` (Secondary Branch-Scope Leaks):** `GET /api/v1/audit-logs` (`audit-logs.facade.ts:63-75`), `GET /api/v1/imports/excel*` (`imports.service.ts:470-503`), `GET /api/v1/users` (`users.service.ts:156-173`), and `GET /api/v1/reports/loyalty` return tenant-wide records to branch-restricted staff, while `GET /api/v1/cash/drawers` (`cash-drawers.controller.ts:48-55`) has no permission decorator. *Fix:* Enforce branch/requester scoping and add `@RequirePermissions` / role checks on `GET /cash/drawers`.
3. **`SEC-P2-03` (`423 ACCOUNT_LOCKED` Enumeration Oracle & Global `platform.users` Lockout):** `auth.service.ts:226-248, 338-360, 627-657` returns `HTTP 423` after 5 wrong guesses only for valid accounts (revealing valid `SUPER_ADMIN` emails, `(domainCode, email)` memberships, and `(tenantCode, phone)` portal users), and staff failed logins lock `platform.users` globally across all tenants. *Fix:* Return uniform `401 INVALID_CREDENTIALS` externally while auditing lockouts internally, and track staff lockouts on `platform.tenant_memberships`.
4. **`SEC-P2-04` (Customer Portal Refresh Reuse Lacks `token_version` Bump):** `prisma-auth.repository.ts:798-808` revokes `customer_refresh_tokens` on token reuse, **but** `business.customer_users` lacks a `token_version` column, leaving stolen `15m` `CUSTOMER` JWTs valid across peer API pods until expiry. *Fix:* Add `token_version` to `business.customer_users` and validate `claims.tv` in `AuthSessionVerifierAdapter`.
5. **`SEC-P2-05` (`JobsController` Throttle Bypass, `TRUST_PROXY_HOPS=1` Web IP Collapse & `.dockerignore` `.storage` Leak):**
   - `POST /api/v1/jobs` (`jobs.controller.ts:47`) allows `300/min` tenant requests vs `10/min` on `ImportsController` and `30/min` on `ReportsController`.
   - Static `TRUST_PROXY_HOPS=1` (`app.setup.ts:24`) resolves Next.js-proxied Web traffic (`Browser -> Next.js -> API`) to the Next.js server's egress IP, bucketing unrelated Web users together.
   - `.dockerignore:25` lists root `.storage` instead of `**/.storage`, causing `api.Dockerfile:9` (`COPY . .`) to bake local tenant uploads under `apps/api/.storage/` into Docker image layers; `expenses/[id]/page.tsx:93` generates a fresh `Idempotency-Key` per void attempt; `closing-corrections` and `POST /purchases` omit `Idempotency-Key`.

### `SEC-P3-01` .. `SEC-P3-03` · `P3: Low` · Defense-in-Depth Hardening
1. **`SEC-P3-01` (CLI `psql` URL Arg & Neon Role Check):** `promote-tenant-db.sh:218,305-315` and `bootstrap-neon-roles.sh:51` pass connection URLs on the `psql` CLI (visible in `ps aux` on shared hosts — use env vars/`PGPASSWORD`) and `promote-tenant-db.sh` omits `pg_has_role('retail_erp_app', 'neon_superuser', 'MEMBER')`.
2. **`SEC-P3-02` (TOTP AES-GCM AAD & `POS_PIN` Preferences):** `totp-mfa.service.ts:135-168` omits `userId` as AES-256-GCM AAD; `PATCH /users/me/preferences` lacks `assertPasswordSession`; `POST /auth/staff/terminal-unbind` lacks `@RequireCsrfWhenCookie()`.
3. **`SEC-P3-03` (CSV Leading-Whitespace Formula & Log URL Redaction):** `report-export-formatter.ts:4` checks `/^[=+\-@\t\r]/` instead of `/^\s*[=+\-@\t\r]/` (missing `" =HYPERLINK(...)"`); `http-exception.filter.ts` should redact `postgresql://` / `rediss://` substrings before logging raw driver error messages.

---

## 3. Scalability Risks

### `SCAL-P1-01` · `P1: High` · `maxUsers` Entitlement Bypasses (`inviteUser`, Member Reactivation & Unserialized `addUser`)
- **Affected Files:**
  - `apps/api/src/modules/users/application/users.service.ts:261-268, 305-416, 473-645`
  - `apps/api/src/modules/users/infrastructure/prisma-users.repository.ts:360-368`
- **Risk:** Tenants can exceed `SubscriptionPlan.maxUsers` indefinitely by suspending an existing member, creating a new member via `POST /api/v1/users`, and patching the suspended member back to `{ status: "ACTIVE" }` via `PATCH /api/v1/users/:membershipId` (which never checks `maxUsers`). Additionally, `POST /api/v1/users/invitations` ignores `maxUsers`, and `addUser` checks `maxUsers` outside `runInPlatformTransaction` without an advisory lock.
- **Recommended Solution:** Enforce `maxUsers` inside `runInPlatformTransaction` guarded by `pg_advisory_xact_lock(hashtext('user_quota'), hashtext(tenantId))` across `addUser`, `inviteUser` (counting unexpired pending `staff_invitations`), `acceptInvitation`, and `updateUser` reactivation.

### `SCAL-P1-02` · `P1: High` · Missing Cross-Pod Cache & Route Invalidation Broadcast
- **Affected Files:**
  - `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts:28, 157-159` (`30s` route cache)
  - `apps/api/src/modules/auth/infrastructure/auth-session-verifier.adapter.ts:22, 47-77` (`15s` principal cache)
  - `apps/api/src/common/infrastructure/cache/tenant-cache.service.ts:5, 143-168` (`60s` reference L1 cache)
  - `apps/api/src/common/infrastructure/database/tenant-calendar.service.ts:17, 58-60` (`5m` currency/timezone cache)
- **Risk:** Across multi-pod containers or warm Vercel Serverless isolates, suspending a tenant, revoking a staff member's permissions, changing `currencyScale`, or promoting a tenant shard on Pod A leaves Peer Pod B serving stale auth principals (`15s`), stale `dbKey` shard routes (`30s`), stale categories/brands/units (`60s`), and stale currency scale (`5m`).
- **Recommended Solution:** Maintain a lightweight per-tenant invalidation epoch key in Redis (`erp:v1:<env>:t:<tenantId>:epoch`) checked on L1 hits when Redis is active (or broadcast via a dedicated Redis `SUBSCRIBE` connection in container deployments), and reduce `TenantCalendarService` L1 TTL to `30s` backed by Redis L2.

### `SCAL-P2-01` · `P2: Medium` · Per-Pod PostgreSQL Connection Multiplication (`655` Conns/Pod) & Idle Pool Eviction Race
- **Affected Files:**
  - `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts:24, 148-150, 235-264`
  - `apps/api/src/common/infrastructure/database/pg-pool.config.ts:53-96`
  - `infrastructure/database/scripts/bootstrap-neon-roles.sh:98-99`
- **Risk:** Non-serverless API pods allow `32` tenant pools × `defaultMax = 20` + `15` platform = **655 PG connections per pod** (`~1,965` across 3 pods). Furthermore, `getBusinessClientForTenant()` returns `pooled.client` before `PrismaUnitOfWork` opens `$transaction()`, creating a brief window where `totalCount === idleCount` and a 33rd tenant check-out can evict and `pool.end()` the pool mid-checkout. Finally, `bootstrap-neon-roles.sh` omits `ALTER ROLE retail_erp_app SET idle_in_transaction_session_timeout TO '30s'` for `-pooler` PgBouncer connections.
- **Recommended Solution:** Add an explicit `activeLeases` reference count around `runInTenantTransaction`, tune dedicated-tenant pool `max` (`5–10` vs `20` on shared shards), warn on non-`-pooler` URLs when `VERCEL=1`, and add `idle_in_transaction_session_timeout = '30s'` to `bootstrap-neon-roles.sh`.

---

## 4. Database Risks

### `DB-P0-01` · `P0: Critical` · `Subscription.status` vs `Tenant.status` Disconnect & `null` = Unlimited Quota Bug
- **Affected Files:**
  - `apps/api/src/modules/platform/infrastructure/prisma-platform.repository.ts:749-810`
  - `apps/api/src/modules/branches/infrastructure/prisma-branch.repository.ts:62-70` & `branches.service.ts:110-124`
  - `apps/api/src/modules/users/infrastructure/prisma-users.repository.ts:360-368, 776-790` & `users.service.ts:261-268`
- **Problem:**
  1. `PUT /api/v1/platform/tenants/:id/subscription` updates `platform.subscriptions.status` without updating `platform.tenants.status` or invalidating session/route caches, while `AuthService` and `TenantConnectionManager` check `platform.tenants.status` only.
  2. When a tenant's subscription is set to `SUSPENDED` or `CANCELLED` (leaving zero rows in `TRIAL | ACTIVE | PAST_DUE`), `getSubscriptionMaxBranches()` and `getSubscriptionMaxUsers()` return `null`. Both `BranchesService` (`if (maxBranches === null) return;`) and `UsersService` (`if (maxUsers !== null && ...)`) interpret `null` as **UNLIMITED** rather than `0` / blocked — granting cancelled/suspended subscriptions infinite branches and staff accounts!
- **Recommended Solution:** Fail closed (`0` / `403 SUBSCRIPTION_INACTIVE`) whenever `getSubscriptionMaxBranches` or `getSubscriptionMaxUsers` finds no active/trial/past-due subscription, synchronize `Tenant.status` transitions when `assignSubscription` sets `SUSPENDED`/`CANCELLED`/`ACTIVE`/`TRIAL`/`PAST_DUE`, and add a scheduled worker expiring `Subscription.endsAt <= now()`.

### `DB-P1-01` · `P1: High` · MMK `currencyScale` Defaults to `2` Across Schema, Provisioning DTO & `seed.ts`
- **Affected Files:**
  - `apps/api/prisma/platform/schema.prisma:127-128` (`defaultCurrency @default("MMK")`, `currencyScale @default(2)`)
  - `apps/api/src/modules/platform/presentation/platform.dto.ts:67-79` (`default: 2`)
  - `apps/api/prisma/seed.ts:299-300, 313-314, 1959-1960, 1969-1970`
- **Problem:** Myanmar Kyat (`MMK`) retail commerce operates at `0` decimal places (whole Kyats; pyas do not circulate). Because schema, DTO, and seed defaults set `currencyScale = 2` alongside `defaultCurrency = "MMK"`, every newly provisioned shop computes `2dp` percentage discounts and taxes (`62.50 MMK`) and renders `.00` across all screens/receipts — and once any stock movement or purchase is recorded, `SettingsService` locks `finance.currency` against modification!
- **Recommended Solution:** Default `currencyScale` dynamically from `defaultCurrency` (`MMK -> 0`, `USD/SGD/THB -> 2`) in `PlatformService.createTenant` / `CreatePlatformTenantDto`, update `platform/schema.prisma` default to `0` (matching `MMK` default), update `seed.ts` to `0`, and allow `currencyScale` adjustment (`2 -> 0`) when no fractional `.xx` transactions exist.

### `DB-P2-01` · `P2: Medium` · `promote-tenant-db.sh` Recursive CTE `1,000`-Shift Truncation & `35s` Drain Window Race
- **Affected Files:**
  - `infrastructure/database/scripts/promote-tenant-db.sh:392-418, 646-649, 678-685, 751-755`
- **Problem:**
  1. `cashier_sessions.handover_from_session_id` forms a chronological shift-to-shift linked list per drawer. Line `684` caps recursion at `p.__promo_depth < 1000`, silently omitting sessions `#1,001+` during export and aborting cutover at Step 4 parity check after freezing the shop!
  2. `--drain-seconds 35` (`line 81`) is shorter than the `30s` `TenantConnectionManager` route cache TTL **plus** a `20s`–`60s` in-flight transaction (`50s–90s` max window), and Step 4 checks `count(*)` parity only (missing late `UPDATE`-only commits).
  3. Column diffing (`lines 392-418`) compares `udt_name` (`numeric`) without `numeric_precision`/`numeric_scale` or `_prisma_migrations` parity.
- **Recommended Solution:** Remove or raise the recursive depth limit (`< 1000000` with `CYCLE` detection), default `--drain-seconds` to `70` (or poll `pg_stat_activity` until zero active source transactions remain), and diff `numeric_precision`, `numeric_scale`, and `_prisma_migrations` in Step 1.

### `DB-P3-01` · `P3: Low` · Dead Schema Artifacts (`reserved_quantity`, `cash_denominations`, `cash_count_lines`), Missing `audit_logs` Trigger & TTL Purge
- **Affected Files:**
  - `apps/api/prisma/business/schema.prisma:560-596, 852, 1957-1972, 2131-2145`
- **Problem:** `inventory.reserved_quantity`, `business.cash_denominations`, and `business.cash_count_lines` are unused in production workflows; `audit_logs` and `platform_audit_logs` rely on `REVOKE UPDATE, DELETE` without a `BEFORE UPDATE OR DELETE` immutability trigger against owner/migrator sessions; and expired `auth_refresh_tokens`, `customer_refresh_tokens`, `idempotency_records`, and abandoned `PENDING` `file_attachments` accumulate without a scheduled TTL cleanup job.
- **Recommended Solution:** Add `prevent_immutable_mutation()` triggers to both audit log tables, schedule a daily expired-token/idempotency/orphan-attachment cleanup job, and either wire or deprecate unused denomination/reservation schema objects.

---

## 5. Performance Risks

### `PERF-P1-01` · `P1: High` · `ImportsService.commitImport` Executes 5,000–25,000 Sequential SQL Queries & Collides With `main.ts` `35s` HTTP Timeout
- **Affected Files:**
  - `apps/api/src/modules/imports/application/imports.service.ts:372-436, 466`
  - `apps/api/src/modules/inventory/infrastructure/prisma-inventory.repository.ts:411`
  - `apps/api/src/main.ts:12, 29` (`HTTP_REQUEST_TIMEOUT_MS = 35_000`)
- **Problem:** Committing a `5,000`-row `OPENING_STOCK` or `PRODUCTS` batch executes per-row sequential SQL loops inside one `60_000ms` interactive transaction (including `5,000` redundant `tx.setting.findFirst` queries for `inventory.allow_negative_stock`). Over 2–3ms cloud DB RTT, a 5,000-row commit takes `40–75s` — causing `main.ts` (`requestTimeout = 35_000ms`) to sever the HTTP connection at `35s` and risking Vercel's `60s` `maxDuration` kill.
- **Recommended Solution:** Preload `allowNegativeStock` once per batch, replace row-by-row inserts with chunked bulk `createMany` / `INSERT ... ON CONFLICT` and bulk-locked inventory updates, and raise `main.ts` `HTTP_REQUEST_TIMEOUT_MS` to `>= 65_000ms` (`keepAliveTimeout = 70_000ms`, `headersTimeout = 71_000ms`).

### `PERF-P1-02` · `P1: High` · Silent 100-Row Truncation Regression in `JobsService` Inventory Valuation Export
- **Affected Files:**
  - `apps/api/src/modules/jobs/application/jobs.service.ts:716-725`
- **Problem:** While the Web client fixed `AUD-P0-07` by looping pages up to 10,000 rows, the new `JobsService.executeReportExport` calls `this.reportsService.getInventoryValuation(principal, { ..., page: payload.page ?? 1, limit: payload.limit ?? 100 })` once — silently truncating async `REPORT_EXPORT` CSV/JSON files to **100 rows** for any shop with >100 SKUs!
- **Recommended Solution:** Loop all pages inside `JobsService.executeReportExport` when `payload.page` is omitted (up to a documented safety ceiling such as `50,000` SKUs) and stream the resulting CSV to `StoragePort` rather than storing multi-MB strings in heap memory.

### `PERF-P2-01` · `P2: Medium` · `StockCountsService.approveStockCount` `5N` Sequential Queries, Unbounded Statements & Missing `pg_trgm` Indexes
- **Affected Files:**
  - `apps/api/src/modules/inventory/application/stock-counts.service.ts:803-883`
  - `apps/api/src/modules/customers/infrastructure/prisma-customer.repository.ts:532-660`
  - `apps/api/src/modules/suppliers/infrastructure/prisma-supplier.repository.ts:380-520`
- **Problem:** Approving a 500-line stock count with variances runs `~2,500` sequential SQL queries; `GET /customers/:id/statement` and `GET /suppliers/:id/statement` without date filters load multi-year ledger histories into one response; and leading-wildcard `ILIKE '%term%'` searches on `products`, `customers`, and `invoices` lack `pg_trgm` GIN indexes.
- **Recommended Solution:** Batch stock-count adjustments and reserve a block of `N` sequence numbers in one `UPDATE`, enforce a 366-day default/max window on statements, and add `pg_trgm` GIN indexes on hot catalog/customer/invoice search columns.

### `PERF-P2-02` · `P2: Medium` · Frontend: `394/424` Unscoped TanStack Query Keys, POS `100`-Customer Cap & `2,500`-Product Preload, and Mobile Page-1 Search
- **Affected Files:**
  - `apps/web/src/lib/query-keys.ts:15-116`
  - `apps/web/src/app/(admin)/admin/pos/page.tsx:386-439` (`4,096` LOC)
  - `apps/mobile/lib/features/portal/presentation/portal_invoices_screen.dart:116-122`
- **Problem:**
  1. `394` of `424` Web `useQuery` calls omit `tenantId` in `queryKey`, and `resetClientQueryCache` does not `await queryClient.cancelQueries()`, risking late in-flight resolution across same-tab session switches.
  2. `/admin/pos/page.tsx` hardcodes `limit: 100` on `customersQuery` (hiding customers `#101+` at POS!) and eagerly preloads up to `2,500` products into browser RAM.
  3. Mobile `PortalInvoicesScreen` and `PortalReceiptsScreen` filter only already-loaded memory pages (`25` items) without debouncing or querying the server.
- **Recommended Solution:** Migrate remaining query keys to tenant-scoped `queryKeys.*` builders + `await queryClient.cancelQueries()`, wire debounced server-side customer search and virtualized product browsing on POS, and pass debounced `search` params to `/api/v1/portal/invoices` and `/portal/receipts`.

### `PERF-P3-01` · `P3: Low` · Single-Socket Redis Timeout Cascade & Duplicate Express Body Parser
- **Affected Files:**
  - `apps/api/src/common/infrastructure/security/redis-rate-limit.store.ts:366-389`
  - `apps/api/src/main.ts:16`, `apps/api/src/vercel.ts:12`, `apps/api/src/app.setup.ts:100-101`
- **Problem:** A single `1,500ms` command timeout on `RedisRateLimitStore` tears down the shared socket for all queued pipelined commands; and `NestFactory.create(AppModule)` omits `{ bodyParser: false }` before registering `app.setup.ts`'s `256kb` JSON parser.
- **Recommended Solution:** Reject timed-out commands individually before tearing down only after consecutive socket timeouts, and pass `{ bodyParser: false }` to `NestFactory.create`.

---

## 6. Operational Risks

### `OPS-P0-01` · `P0: Critical` · Broken Web UI Excel Import Column Specifications (`100%` Row Rejection on `OPENING_STOCK` & `HISTORICAL_INVOICES`)
- **Affected Files:**
  - `apps/web/src/app/(admin)/admin/imports/page.tsx:73-86`
  - `apps/api/src/modules/imports/application/imports.service.ts:687-721, 912-969`
- **Problem:**
  - For **`OPENING_STOCK`**, `/admin/imports` instructs shops to prepare required columns `branch_code, sku, quantity_on_hand, unit_cost` (optional `reorder_level, notes`), whereas `ImportsService` reads `row.cells["quantity"]` — rejecting every row prepared from the UI specification!
  - For **`HISTORICAL_INVOICES`**, `/admin/imports` instructs shops to prepare `original_invoice_number, branch_code, customer_code, issued_at, grand_total`, whereas `ImportsService` requires line-item columns `unit_code, quantity, unit_price` and ignores `grand_total` — again rejecting 100% of rows!
- **Recommended Solution:** Immediately align `/admin/imports/page.tsx` column specifications (and accept `quantity_on_hand` as a backward-compatible alias for `quantity` in `ImportsService`), add downloadable `.xlsx`/`.csv` sample template files for all 4 import types, and add an E2E test generating spreadsheets directly from the UI template definitions.

### `OPS-P1-01` · `P1: High` · Production CD Pipeline (`cd-production.yml`) Migrates Only One Business DB & Skips Passing-CI Gate
- **Affected Files:**
  - `.github/workflows/cd-production.yml:66-122`
  - `.github/workflows/ci-web.yml:280-284`
- **Problem:**
  1. `cd-production.yml` runs `prisma:migrate:deploy` against a single `BUSINESS_DIRECT_DATABASE_URL`. Under `ADR-0012` / `ADR-0022`, as soon as a second pooled shard (`pool_02`) or promoted dedicated shop DB (`shop_<slug>`) exists, production deployments will leave secondary Business DBs unmigrated and break live tenants.
  2. `cd-production.yml` does not verify that `ci-api`, `ci-web`, and `security` workflows passed on `${GITHUB_SHA}` (and `ci-web.yml` runs only `5` of `24` Playwright E2E specs).
- **Recommended Solution:** Query `platform.tenant_databases` (`SELECT DISTINCT db_key`) in `cd-production.yml` and iterate `prisma:migrate:business` across every active `BUSINESS_DIRECT_DB_URL_<UPPER_KEY>` after taking pre-migration snapshots, assert green CI check-runs on `${GITHUB_SHA}`, and add a `cd-uat.yml` staging pipeline.

### `OPS-P1-02` · `P1: High` · Zero Automated Database Backups, Off-Provider Archival, or Single-Tenant Shard Restore Tooling
- **Affected Files:**
  - `infrastructure/deployment/README.md:42-57`
  - `infrastructure/database/scripts/`
- **Problem:** Commercial retail shops trust an ERP with their entire Accounts Receivable, Inventory, and Cash books, yet `infrastructure/` has **zero** automated backup scripts, **zero** off-provider encrypted S3 archival workflows, **zero** automated restore verification drills, and **zero** single-tenant logical export/restore tooling for `ADR-0022` shared shards (`pool_01`).
- **Recommended Solution:** Implement automated daily KMS-encrypted `pg_dump -Fc` backups to isolated object storage, weekly automated restore-verification CI jobs, S3 attachment bucket versioning, and a tenant-scoped logical backup/restore script complementing `promote-tenant-db.sh`.

### `OPS-P2-01` · `P2: Medium` · Working-Tree `pnpm run format:check` Failure & `web.Dockerfile` Hardcoded `localhost:4000` Rewrite
- **Affected Files:**
  - `docs/design-system/COMPONENTS.md`, `packages/design-tokens/generated/tokens.css`
  - `infrastructure/docker/web.Dockerfile:12-20` & `apps/web/next.config.ts:30-39, 90-97`
- **Problem:**
  1. Executed `pnpm run format:check` currently **exits with code `1`** on 2 files (`COMPONENTS.md` and `tokens.css`), which will fail both `ci-api.yml:137` and `ci-web.yml:117` on push.
  2. `web.Dockerfile` omits `ARG NEXT_PUBLIC_API_BASE_URL` and `ARG INTERNAL_API_BASE_URL` before `next build`, baking `http://localhost:4000/api/:path*` into `.next/routes-manifest.json` for any containerized Web deployment.
- **Recommended Solution:** Run `pnpm format` before committing, and declare `ARG NEXT_PUBLIC_API_BASE_URL=/` + `ARG INTERNAL_API_BASE_URL` before `pnpm --filter @retail-erp/web... build` in `web.Dockerfile`.

### `OPS-P2-02` · `P2: Medium` · Dead Production Staff Invitations, Strict Online POS Dependency & Prometheus MFA Scrape Friction
- **Affected Files:**
  - `apps/api/src/modules/users/infrastructure/in-memory-invitation-delivery.adapter.ts:13-34`
  - `apps/web/src/app/(admin)/admin/pos/page.tsx:877, 1088, 1879`
  - `apps/api/src/modules/platform/presentation/platform.controller.ts:85, 312-327`
- **Problem:**
  1. `InMemoryInvitationDeliveryAdapter` silently discards staff invitation tokens in production (hide or disable the "Invite by Email" button until a real SMTP/Resend adapter is wired, guiding Owners to `POST /users` direct creation).
  2. POS requires live internet for every `/sales/calculate` and `/sales/checkout` call — shops in Myanmar need clear hardware guidance (4G SIM router + tablet battery failover) until local catalog caching is added.
  3. `/api/v1/platform/metrics/prometheus` requires an interactive MFA-minted `15m` `SUPER_ADMIN` JWT rather than a dedicated read-only scrape bearer secret.
- **Recommended Solution:** Wire a production transactional email/SMS provider (or temporarily hide the Invite tab in favor of Direct Staff Creation), publish a Myanmar 4G/UPS counter deployment checklist alongside `POS_HARDWARE_READINESS.md`, and support a constant-time-verified `METRICS_SCRAPE_BEARER_TOKEN` on `/platform/metrics/prometheus`.
