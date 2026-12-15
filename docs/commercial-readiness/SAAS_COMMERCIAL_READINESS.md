# Duwun Star Retail ERP — SaaS Commercial Readiness Evaluation

**Audit Date:** 2026-12-15  
**Scoring Rubric (`0`–`5`):**
- **`0` — Absent:** Not implemented in schema, backend, UI, or scripts.
- **`1` — Nascent / Broken:** Minimal schema or stub exists, but operationally unusable or non-functional in production.
- **`2` — Foundational / Manual-Heavy:** Core database/API primitives exist, but major commercial workflows, UIs, or automations are missing or contain high-severity gaps.
- **`3` — Operational for Assisted Pilot:** End-to-end backend capability works via CLI/API for operator-assisted onboarding of initial paying shops, with known manual steps or limitations.
- **`4` — Production-Strong (Minor Gaps):** Hardened, tested, and commercially operable at moderate SaaS scale, with well-bounded optimization or automation follow-ups.
- **`5` — Commercial SaaS Grade:** Fully automated, self-service/operator-complete, durable, observable, and battle-tested for multi-hundred-tenant scale.

---

## Executive Scorecard

| # | SaaS Readiness Area | Score (`0–5`) | Readiness Verdict |
| :- | :--- | :---: | :--- |
| 1 | **Tenant Onboarding** | **2.5 / 5** | Atomic API provisioning works cleanly, **but** zero self-service/admin UI, broken Excel import UI column guides (`P0`), MMK `currencyScale = 2` default, and dead email invitations. |
| 2 | **Subscription Lifecycle** | **1.5 / 5** | Schema + manual assignment API exist, **but** `TRIAL` has `endsAt = null`, zero automated expiry, no annual plans, and a **critical disconnect** between `Subscription.status` and `Tenant.status`. |
| 3 | **Billing** | **0.0 / 5** | **0% implemented** (deferred per `SRS.md` `OBD-09`): zero SaaS subscription invoices, payment records, manual MMK transfer confirmation, or renewal reminders. |
| 4 | **Feature Entitlements** | **2.0 / 5** | `maxBranches` enforced with advisory lock (uncommitted); `maxUsers` has **2 bypasses** (invitations & member reactivation) + **`null` = unlimited bug** on cancelled subscriptions; zero module/SKU/storage caps. |
| 5 | **Platform Admin** | **2.0 / 5** | 11 MFA-guarded `PlatformController` API endpoints + append-only `platform_audit_logs`, **but 0% Platform Admin Web UI** (`apps/web` blocks `retail-erp:platform` principals). |
| 6 | **Database Provisioning** | **3.5 / 5** | Strong `ADR-0012` + `ADR-0022` hybrid pooled-shard (`pool_01`) + repeatable `promote-tenant-db.sh` CLI and `seed-config.ts` guards, **but** `cd-production.yml` only migrates a single Business DB. |
| 7 | **Tenant Isolation** | **4.5 / 5** | **Standout strength:** `68/68` Business tables enforce `FORCE ROW LEVEL SECURITY` + composite FKs + `NOBYPASSRLS` + audience-pinned JWTs + tenant-prefixed cache/S3 keys (minor multi-pod TTL & Web query-key gaps). |
| 8 | **Monitoring** | **2.5 / 5** | Structured request/slow-query JSON logs, `/health/ready`, and per-tenant `MetricsRegistryService`, **but** `/health/ready` is unthrottled (`P1`), metrics are volatile per-process, Prometheus requires interactive MFA, and no Sentry/OTLP/alert rules exist. |
| 9 | **Support Operations** | **1.5 / 5** | Good `requestId` correlation, Mobile `DiagnosticsSheet`, and staff-managed Customer Passcode reset, **but zero Staff/Owner password reset or Super-Admin MFA recovery** (requires direct SQL). |
| 10 | **Backup and Recovery** | **1.5 / 5** | Staged Vercel `--skip-domain` deploys and documented RPO/RTO targets, **but 0 automated backup scripts, 0 off-provider encrypted archives, 0 restore-drill scripts, and 0 per-tenant shard restore tools**. |
| | **Overall SaaS Control-Plane Average** | **2.15 / 5.0** | **Ready for 1–5 operator-managed pilot shops after closing `P0`/`P1` blockers; NOT yet ready for unassisted commercial multi-tenant SaaS launch.** |

---

## Detailed Area Evaluations & Code Evidence

### 1. Tenant Onboarding — Score: `2.5 / 5`

**Verified Strengths:**
- **Atomic Cross-DB Bootstrap (`apps/api/src/modules/platform/infrastructure/prisma-platform.repository.ts:175-525`):** `POST /api/v1/platform/tenants` executes a 3-phase bootstrap with compensating Platform DB rollback on Business DB failure. It automatically creates:
  - `platform.tenants`, `platform.tenant_databases` (`dbKey` resolved from `DEFAULT_BUSINESS_DB_KEY`), `platform.users` (`argon2id`), `platform.tenant_memberships` (`isOwner: true`), and `platform.subscriptions`.
  - `business.branches` (`MAIN`), `business.cash_drawers` (`MAIN-DRAWER`), all **42 permissions** and **5 system roles** (`Owner`, `Manager`, `Cashier`, `Sales Staff`, `System Administrator`), 4 baseline settings, 15 `YEARLY` `number_sequences`, 6 base `units`, and the protected `WALK-IN` customer.
- **Historical Data Migration Engine (`apps/api/src/modules/imports/**`):** Supports `.xlsx` and `.csv` dry-run preview and atomic commit for `PRODUCTS`, `OPENING_STOCK`, `CUSTOMERS`, and `HISTORICAL_INVOICES`, plus manual historical AR entry (`POST /api/v1/invoices/historical`).

**Gaps Lowering Score:**
1. **Zero Self-Service Registration or Guided Onboarding Wizard:** Provisioning requires an MFA-authenticated `SUPER_ADMIN` API call (`curl`/Postman); no public trial sign-up or first-login Shop Setup Wizard exists.
2. **`P0` Broken Excel Import UI Column Guide (`apps/web/src/app/(admin)/admin/imports/page.tsx:73-86`):** The Web UI instructs onboarding shops to use `quantity_on_hand` for `OPENING_STOCK` (backend requires `quantity` at `imports.service.ts:687`) and `grand_total` for `HISTORICAL_INVOICES` (backend requires `unit_code`, `quantity`, `unit_price` at `imports.service.ts:912-969`), causing 100% row rejection, with zero downloadable sample templates.
3. **`P1` Wrong MMK Default `currencyScale = 2` (`platform.dto.ts:79`, `platform/schema.prisma:128`):** Newly provisioned MMK tenants default to 2 decimal places instead of `0`, and `DEFAULT_UNIT_TEMPLATES` (`rbac-catalog.ts:357-364`) seeds English-only unit names (`nameSecondary: null`).
4. **Single-Owner Email Constraint (`prisma-platform.repository.ts:221-229`):** Rejects `POST /platform/tenants` with `409 USER_EMAIL_CONFLICT` if the owner's email already owns another shop on the platform, and staff email invitations (`InMemoryInvitationDeliveryAdapter`) do not send emails in production.

---

### 2. Subscription Lifecycle — Score: `1.5 / 5`

**Verified Strengths:**
- `platform.subscription_plans` and `platform.subscriptions` exist in `apps/api/prisma/platform/schema.prisma:224-257` with a partial unique index `subscriptions_one_active_per_tenant_idx` guaranteeing at most one `TRIAL | ACTIVE | PAST_DUE` subscription per tenant (`0001_platform_init/migration.sql:309-311`).
- `PUT /api/v1/platform/tenants/:id/subscription` (`prisma-platform.repository.ts:749-810`) atomically cancels the previous active row, creates the new subscription, and appends `PLATFORM_SUBSCRIPTION_ASSIGNED` to `platform_audit_logs`.
- `PAST_DUE` is consistently permitted across `AuthService`, `AuthSessionVerifierAdapter`, and `TenantConnectionManager` (`ALLOWED_TENANT_STATUSES = new Set(["ACTIVE", "TRIAL", "PAST_DUE"])`).

**Gaps Lowering Score:**
1. **Critical Disconnect Between `Subscription.status` and `Tenant.status`:**
   - `PUT /api/v1/platform/tenants/:id/subscription` updates `platform.subscriptions.status` **only** (never updating `platform.tenants.status` and never invalidating auth/routing caches).
   - Conversely, `AuthService`, `AuthSessionVerifierAdapter`, and `TenantConnectionManager` check `platform.tenants.status` **only** and never inspect `platform.subscriptions`! Setting a tenant's subscription to `CANCELLED` or `SUSPENDED` does **not** restrict tenant access unless the operator separately calls `PATCH /platform/tenants/:id/status`.
2. **Infinite Trials & Zero Automated Expiration:** Provisioning a `TRIAL` tenant sets `endsAt: null` (`prisma-platform.repository.ts:276-286`), and **zero** scheduled jobs or runtime guards check `Subscription.endsAt <= now()`.
3. **Missing Lifecycle Capabilities:** No annual billing cycle (`monthlyPrice` only), no `PATCH /api/v1/platform/plans/:id` to update/retire plans, no automated `PAST_DUE -> SUSPENDED` grace-period enforcement, no downgrade usage validation, and zero tenant-facing subscription status/banner UI in `apps/web`.

---

### 3. Billing — Score: `0.0 / 5`

**Evidence Behind `0.0`:**
- Intentionally deferred under `docs/requirements/SRS.md:148` (`OBD-09`).
- Verified across `apps/api/prisma/platform/schema.prisma` and `apps/api/src/modules/platform/**`: **zero** tables, services, endpoints, webhooks, or UI screens exist for:
  - SaaS subscription invoices or pro-forma renewal notices (`business.invoices` is strictly shop-to-retail-customer).
  - SaaS subscription payment records or manual MMK bank/KBZPay/WavePay transfer confirmation.
  - Payment reconciliation, receipt issuance to shop owners, renewal reminders (email/SMS/in-app), or tenant billing history.

---

### 4. Feature Entitlements — Score: `2.0 / 5`

**Verified Strengths:**
- **Branch Quota (`SubscriptionPlan.maxBranches`):** Newly implemented in uncommitted `apps/api/src/modules/branches/application/branches.service.ts:110-124, 153-157, 220-252` and `prisma-branch.repository.ts:62-88`, enforcing `422 PLAN_BRANCH_LIMIT_REACHED` on both `createBranch` and branch reactivation, serialized against concurrency via `pg_advisory_xact_lock(hashtext('branch_quota'), hashtext(tenantId))`.
- **Direct Staff Creation Quota (`SubscriptionPlan.maxUsers`):** Checked in `UsersService.addUser` (`users.service.ts:261-268`) and `PrismaUsersRepository.acceptInvitation` (`prisma-users.repository.ts:776-790`).

**Gaps Lowering Score:**
1. **`null` Subscription = Unlimited Quota Bug:** When a tenant's subscription is set to `SUSPENDED` or `CANCELLED` (or expired), `getSubscriptionMaxBranches` (`prisma-branch.repository.ts:63-70`) and `getSubscriptionMaxUsers` (`prisma-users.repository.ts:360-368`) find no `TRIAL|ACTIVE|PAST_DUE` row and return `null`, which both `BranchesService` (`line 114`) and `UsersService` (`line 263`) treat as **UNLIMITED** instead of `0`!
2. **Two `maxUsers` Bypasses + Concurrency Race:**
   - `UsersService.inviteUser` (`POST /api/v1/users/invitations`, `users.service.ts:305-416`) never checks `maxUsers`, and `countActiveOrInvitedMembers` ignores `platform.staff_invitations`.
   - `UsersService.updateUser` (`PATCH /api/v1/users/:membershipId`, `users.service.ts:473-645`) never checks `maxUsers` when reactivating a `SUSPENDED` member back to `ACTIVE` (allowing trivial suspend -> add new user -> reactivate quota bypass).
   - `UsersService.addUser` checks `maxUsers` outside `runInPlatformTransaction` without an advisory/row lock.
3. **Zero Module, Product, Transaction, or Storage Entitlements:** No plan columns or guards exist for feature/module gating (e.g., Loyalty, Mobile Portal, Multi-Branch), maximum SKUs, monthly invoice volume, or cumulative S3 attachment storage bytes.

---

### 5. Platform Admin — Score: `2.0 / 5`

**Verified Strengths:**
- `PlatformController` (`apps/api/src/modules/platform/presentation/platform.controller.ts:86-328`) exposes 11 endpoints strictly protected by `@RequireAudience("PLATFORM")` (`retail-erp:platform` JWT requiring `PlatformRole.SUPER_ADMIN` + mandatory TOTP MFA with atomic replay protection).
- Every control-plane mutation appends sanitized metadata to `platform.platform_audit_logs` (`REVOKE UPDATE, DELETE ... FROM retail_erp_app`).

**Gaps Lowering Score:**
1. **0% Platform Admin Web UI:** No Super-Admin UI exists anywhere in `apps/web`. `LoginPortalView` (`apps/web/src/features/auth/login-portal-view.tsx:65-90`) hardcodes `surface: "staff"` and requires `domainCode`, while `AdminLayout` (`apps/web/src/app/(admin)/layout.tsx:34, 46`) rejects principals where `actorType !== "STAFF"`.
2. **Control-Plane API Blind Spots:**
   - `GET /api/v1/platform/tenants` and `GET /api/v1/platform/tenants/:id` (`PlatformTenantDto` in `platform.dto.ts:285-318`) **omit `TenantDatabase` routing metadata (`dbKey`, `databaseName`, `status`)** — Super-Admins can mutate DB routing via `PATCH /platform/tenants/:id/database` but cannot read a tenant's current shard via GET API!
   - `GET /api/v1/platform/audit-logs` supports only `targetTenantId` filtering (no `action`, `actorUserId`, or date-range filters), and there is no tenant usage summary API (branch/staff/SKU/invoice/storage counts per tenant).

---

### 6. Database Provisioning — Score: `3.5 / 5`

**Verified Strengths:**
- **Hybrid Tiered Placement (`ADR-0012` + `ADR-0022`):** Cleanly supports **Tier 1 Pooled Business Shards** (`pool_01`, `pool_02` for trial/SMB tenants without connection/migration proliferation) and **Tier 2 Dedicated Business DBs** (`duwunstar`, `shop_<slug>` for flagship/enterprise tenants) via backend-controlled `db_key` aliases (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`), storing zero credentials in SQL.
- **Repeatable Tenant Promotion Runbook (`infrastructure/database/scripts/promote-tenant-db.sh`):** 858-line fail-closed CLI (dry-run default, Neon `NOSUPERUSER` compatible, topological Kahn FK ordering, recursive CTE self-FK ordering, `REPEATABLE READ` snapshot under `FORCE RLS`, 68-table parity verification).
- **Role & Seed Hardening:** `bootstrap-neon-roles.sh` verifies `retail_erp_app` `NOBYPASSRLS` and non-membership in `neon_superuser`; `seed-config.ts` fails closed against running dev/demo seeds or default credentials on `uat`/`prod` databases.

**Gaps Lowering Score:**
1. **Single-DB Production Migration Pipeline (`.github/workflows/cd-production.yml:80-122`):** Only runs `prisma:migrate:deploy` against **one** `BUSINESS_DIRECT_DATABASE_URL`, lacking a multi-shard / multi-dedicated-DB migration loop required by `ADR-0022`.
2. **Manual Tier-2 DB Creation & API Pod Roll:** Provisioning a new physical shard/dedicated DB still requires manual Neon DB creation, running `bootstrap-neon-roles.sh`, adding `BUSINESS_DB_URL_<KEY>` to env secrets, and redeploying API pods.
3. **`promote-tenant-db.sh` Edge Cases:** `p.__promo_depth < 1000` truncates `cashier_sessions` handover chains exceeding 1,000 shifts; `--drain-seconds 35` is shorter than `30s` route cache + `20s`–`60s` active transactions; and `udt_name` column diffing omits `numeric_precision`/`numeric_scale`.

---

### 7. Tenant Isolation — Score: `4.5 / 5`

**Verified Strengths (Best-in-Class Foundation):**
- **100% PostgreSQL `FORCE ROW LEVEL SECURITY`:** Verified across all **68 / 68** `business.*` models (`0001`–`0015` migrations), paired with composite intra-business foreign keys `(tenant_id, ref_id)` preventing cross-tenant graph links, `NOBYPASSRLS` `retail_erp_app` runtime connections, and dual `tenant_id + app.current_customer_id` policies on Customer Portal tables.
- **Fail-Closed Transactional Context:** `PrismaUnitOfWork` (`unit-of-work.service.ts:39-90`) executes transaction-local `set_config(..., true)` first on the exact connection and scopes `tx` via `AsyncLocalStorage`; **zero** `$queryRawUnsafe` / `$executeRawUnsafe` calls exist in `apps/api/src`.
- **Server-Derived Identity & Audience Separation:** `JwtAuthGuard` pins `HS256`, `iss: "retail-erp-api"`, and distinct `retail-erp:staff`, `retail-erp:portal`, and `retail-erp:platform` audiences; client headers/params never determine `tenantId` or `dbKey`.
- **Cache, Rate-Limit, Storage & Job Isolation:** `TenantCacheService` enforces mandatory `t:<tenantId>` prefixes and per-tenant L1 LRU caps (`50`/tenant); `IdentityThrottlerGuard` cryptographically verifies HS256 JWTs before charging per-tenant rate buckets; `S3StorageAdapter` enforces `tenants/<tenantId>/...` keys backed by SQL `CHECK` constraints; `FairTenantJobQueueService` enforces per-tenant concurrency (`2`) and queue (`25`) limits.

**Minor Gaps Preventing `5.0`:**
- **Frontend Cache Keys (`PERF-P2-05`):** `394` of `424` Web TanStack Query call sites still use unscoped `queryKey` arrays without `tenantId`, and `resetClientQueryCache` does not `await queryClient.cancelQueries()` before `queryClient.clear()`.
- **Multi-Pod Invalidation Window (`PERF-P2-03`):** Without Redis pub/sub invalidation, peer pods retain cached `dbKey` routes for up to `30s` and auth principals for up to `15s` after suspension/promotion.
- **Intra-Tenant Branch Isolation (`SEC-P1-01`):** Within a single multi-branch tenant, 4 controllers omitting `@RequirePermissions` allow multi-role staff to cross branch boundaries.

---

### 8. Monitoring — Score: `2.5 / 5`

**Verified Strengths:**
- Structured JSON HTTP access logs & Prisma slow-query logs (`>= 100ms`) stamped with `requestId`, `tenantId`, and `dbKey` via `requestCorrelationStorage` (`apps/api/src/app.setup.ts:36-93`).
- `GET /api/v1/health` (liveness) and `GET /api/v1/health/ready` (2s bounded readiness probing Platform DB, Business DB pools, and Redis).
- `MetricsRegistryService` (`metrics-registry.service.ts:1-565`) tracks `Float64Array` ring-buffer latencies (`P50`/`P95`/`P99` overall & POS checkout), status classes, `pg.Pool` utilization per shard, slow queries, DB timeouts/conflicts, rate-limit rejections, Redis fallbacks, auth failures, lockouts, refresh-token reuses, and top noisy-neighbor tenants (`GET /platform/metrics` & `/platform/metrics/prometheus`).

**Gaps Lowering Score:**
1. **`P1` Unthrottled `/api/v1/health/ready` DoS Vector (`SEC-P1-03`):** Public and exempted from rate limiting with zero probe caching — every request executes `SELECT 1` across Platform DB + all active Business DB pools + Redis `PING`.
2. **Per-Process Ephemeral Metrics & MFA Scrape Blocker (`PERF-P2-07`):** Counters live in Node process RAM (resetting on Vercel Serverless cold starts and unaggregated across pods), and `/api/v1/platform/metrics/prometheus` requires a `15m` interactive TOTP MFA `SUPER_ADMIN` JWT that standard Prometheus scrapers cannot mint.
3. **No External Error/APM Sink or Alerting:** No Sentry/Crashlytics/OTLP exporter integration for backend 5xxs, Web `client-telemetry.ts`, or Mobile `AppLogger.onCrash`, and zero declarative alert rules or uptime monitors in `infrastructure/`.

---

### 9. Support Operations — Score: `1.5 / 5`

**Verified Strengths:**
- Every API error envelope surfaces `requestId`, displayed with 1-tap copy on Web error banners/boundaries and Mobile `DiagnosticsSheet` (`diagnostics_sheet.dart:33-682`).
- Shop staff with `customers.write` can provision Customer Mobile Portal accounts, rotate forgotten passcodes, clear lockouts, and revoke sessions directly from `/admin/customers/[id]`.
- Shop managers can reset/revoke staff POS counter PINs (`PUT/DELETE /api/v1/users/:membershipId/pos-pin`) and reopen closed business dates (`cash.closing.reopen`) with full audit trails.

**Gaps Lowering Score:**
1. **`P0/P1` Zero Staff/Owner Password Reset or Lockout Clear (`SEC-P1-02`):** Neither Shop Owners, Platform Super-Admins, nor self-service email flows can reset a forgotten `platform.users` password or clear `platform.users.locked_until` (`15m -> 60m -> 24h` lockout) — support engineers must run manual SQL against Production Platform DB!
2. **`P1` Zero Super-Admin / Owner MFA Recovery:** No TOTP backup recovery codes and no MFA reset path if an authenticator device is lost or damaged.
3. **Zero Support Tooling UI:** No Platform Admin console to inspect tenant health, failed `import_batches`, subscription status, or audit logs, and no audited read-only tenant diagnostic/impersonation workflow.

---

### 10. Backup and Recovery — Score: `1.5 / 5`

**Verified Strengths:**
- `cd-production.yml:197-265, 376-453` deploys prebuilt Vercel artifacts with `--skip-domain`, verifies `/api/v1/health`, `/api/v1/health/ready`, and `/login` before calling `vercel promote` (preventing broken releases from receiving live traffic).
- `promote-tenant-db.sh` defaults to `--dry-run`, preserves source shard rows post-cutover for 24–72h cold rollback, and prints exact rollback SQL/API commands if aborted during `READ_ONLY`.
- `infrastructure/deployment/README.md:42-57` defines clear `RPO <= 5m` / `RTO <= 30m` policy targets and coordinated Platform + Business DB PITR requirements.

**Gaps Lowering Score:**
1. **Zero Backup or Restore Automation (`PERF-P1-04`):** Not a single automated backup workflow, `pg_dump` archival script, Neon snapshot pre-migration hook, or restore-verification script exists in `.github/workflows/` or `infrastructure/`.
2. **Zero Off-Provider Encrypted Backup Vault:** Relying solely on Neon internal PITR leaves no independent encrypted backup in S3/R2 against cloud-account compromise or accidental project deletion, and S3 attachment bucket versioning/replication IaC is absent.
3. **Zero Per-Tenant Restore Tooling on Pooled Shards (`ADR-0022`):** On shared shard `pool_01`, database-level PITR cannot roll back Tenant A without rolling back Tenants B..Z; no tenant-scoped logical dump/restore script (handling `FORCE RLS`, composite FKs, and `BEFORE UPDATE/DELETE` immutability triggers) exists.
