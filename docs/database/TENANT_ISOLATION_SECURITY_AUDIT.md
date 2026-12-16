# Duwun Star Retail ERP — Tenant Isolation & Security Audit (Phase 3.4)

- **Date:** 2026-12-16
- **Phase:** Phase 3.4 — Tenant Isolation & Security Audit (Post-Remediation Final)
- **Audit Scope:** Full API codebase (`apps/api/src/` — 44 controllers, auth/session/RBAC/cache/database core, 197 raw SQL / `pg` sites across 34 files), Prisma 7 Platform & Business schemas, Phase 3.3 migration eligibility (`READ_ONLY` investigation), and live verification against local PostgreSQL `15.17` (`duwunstar_platform_test`, `duwunstar_test`, and isolated temporary `duwunstar_*_sec_*_test` databases) using `retail_erp_app` (`NOBYPASSRLS`).
- **Remediation Status:** **ALL `CRITICAL` (`0`) & `HIGH` (`2/2`) FINDINGS REMEDIATED & VERIFIED**, plus **`4/4` `MEDIUM`** (safe non-breaking scope) and **`4/5` `LOW`** findings hardened, plus the Phase 3.3 `READ_ONLY` operational migration defect fixed.
- **Production Resources Touched:** **NONE** (Production DBs, Neon branches, credentials, and `.github/workflows/cd-production.yml` untouched).

---

## 1. Executive Summary & Risk Verdict

| Severity          | Count |  Cross-Tenant Breach?  | Summary                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                                     |
| :---------------- | :---: | :--------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **CRITICAL**      | **0** |           No           | Zero cross-tenant data leaks, zero RLS bypasses, zero SQL injection, zero `UnitOfWork` bypasses, zero client-controlled DB routing.                                                                                                                                                                                                                                                                                                                                                                                                                                                                                         |
| **HIGH**          | **2** | Partial / Intra-Tenant | **`SEC-3.4-H01`**: Incomplete cache invalidation on tenant/DB suspension or DB re-routing (`PlatformService.updateTenantStatus` omits `tenantConnectionManager.invalidateTenant`; `updateTenantDatabase` omits `sessionVerifier.invalidateTenant`, `TenantCacheService`, `TenantCalendarService`, & refresh revocation) plus non-distributed in-memory session (`15s`) / route (`30s`) caches.<br>**`SEC-3.4-H02`**: Systemic intra-tenant cross-branch RBAC privilege escalation across 12 service call sites using tenant-wide `principal.permissions.includes(...)` instead of branch-scoped `hasBranchPermission(...)`. |
| **MEDIUM**        | **4** |           No           | **`SEC-3.4-M01`**: Pre-auth tenant UUID / status oracle on `@Public()` auth endpoints + missing route-specific `@Throttle` on `/auth/logout`.<br>**`SEC-3.4-M02`**: Missing `@RequirePermissions` on `GET /cash/drawers` & `GET /cashier-sessions/current`.<br>**`SEC-3.4-M03`**: POS PIN rotation does not revoke active `POS_PIN` refresh tokens/sessions.<br>**`SEC-3.4-M04`**: Fail-open empty `allowedBranchIds: []` clause in `prisma-payment.repository.ts:291-294`.                                                                                                                                                 |
| **LOW**           | **5** |           No           | **`SEC-3.4-L01`**: 9 Business raw SQL queries rely solely on active RLS without explicit `WHERE tenant_id` defense-in-depth.<br>**`SEC-3.4-L02`**: 3 internal `Prisma.raw(colSql)` helpers lack compile-time literal-union constraints + 2 CLI-only dynamic SQL hardening points.<br>**`SEC-3.4-L03`**: `acceptInvitation` permits `POS_PIN` sessions & omits `isArchivedWorkspace` pre-check.<br>**`SEC-3.4-L04`**: Fail-open conditional `if (claims.ph && ...)` on Customer Portal tokens.<br>**`SEC-3.4-L05`**: Unbounded `TenantCalendarService.cache` map (5m TTL, no LRU cap).                                       |
| **INFORMATIONAL** | **2** |           No           | **`SEC-3.4-I01`**: Broad authenticated-staff read surface on `GET /settings/shop-profile` & `ApprovalsController`.<br>**`SEC-3.4-I02`**: Multi-instance L1 metadata staleness (`60s` `TenantCacheService`, `5m` `TenantCalendarService`).                                                                                                                                                                                                                                                                                                                                                                                   |

**Multi-Tenant Isolation Verdict (Post-Remediation):** Duwun Star enforces **strong, multi-layered cross-tenant isolation** across authentication, trusted server-side DB routing, `PrismaUnitOfWork` transaction-local RLS GUCs, `68/68 ENABLE + FORCE ROW LEVEL SECURITY` under `retail_erp_app` (`NOBYPASSRLS`), and `129/129` tenant-aware composite foreign keys. **Zero cross-tenant data leak paths were found.** Both `HIGH` findings (**`SEC-3.4-H01`** and **`SEC-3.4-H02`**), all four `MEDIUM` findings (safe non-breaking scope for `M01`; full fix for `M02`, `M03`, `M04`), four `LOW` hardening items (`L01` idempotency, `L02`, `L03`, `L05`), and the Phase 3.3 `READ_ONLY` migration eligibility operational issue have been **remediated and verified with live PostgreSQL regression tests**. See [PHASE_3_4_SECURITY_ACCEPTANCE_REPORT.md](./PHASE_3_4_SECURITY_ACCEPTANCE_REPORT.md) for complete verification evidence.

---

## 2. Architecture & Trust-Boundary Diagram

```mermaid
flowchart TD
    subgraph Untrusted["Untrusted Client Surface (Web Portal / Flutter Customer App)"]
        Req["HTTP Request (Bearer JWT / Cookies / DTO Body / Query / Headers)"]
    end

    subgraph HTTPBoundary["Trust Boundary 1: NestJS HTTP & Validation Layer (app.setup.ts + app.module.ts)"]
        Val["ValidationPipe (whitelist: true, forbidNonWhitelisted: true)"]
        Throttle["1. IdentityThrottlerGuard (HS256 verify before tenant bucket)"]
        Jwt["2. JwtAuthGuard (HS256, issuer, strict actorType <-> aud, default STAFF)"]
        Csrf["3. CsrfOriginGuard (Origin/Referer + Double-Submit CSRF on cookie auth)"]
        Perm["4. PermissionGuard (RBAC + narrowPrincipalForRoutePermissions)"]
    end

    subgraph IdentityBoundary["Trust Boundary 2: Live Principal & Platform Registry"]
        Verifier["AuthSessionVerifierAdapter (15s in-mem LRU cache; live Platform DB checks: tv, isActive, membership, suspended/archived, customer ph)"]
        PlatformDB[("Platform DB (duwunstar_platform_*)<br/>10 tables · retail_erp_app (NOBYPASSRLS)<br/>platform.tenants + platform.tenant_databases")]
    end

    subgraph RoutingBoundary["Trust Boundary 3: Trusted Server-Side DB Routing & Transaction Isolation"]
        ConnMgr["TenantConnectionManager (30s in-mem LRU cache)<br/>db_key regex -> env BUSINESS_DB_URL_<UPPER_KEY>"]
        UoW["PrismaUnitOfWork.runInTenantTransaction()<br/>1. businessClient.$transaction()<br/>2. set_config('app.current_tenant_id', tenantId, true)<br/>3. set_config('app.actor_type', actorType, true)<br/>4. set_config('app.current_customer_id', customerId, true)<br/>5. AsyncLocalStorage businessTxStorage.run(tx)"]
    end

    subgraph DataBoundary["Trust Boundary 4: PostgreSQL Physical Enforcement"]
        BizDB[("Business DB (duwunstar_*)<br/>68 tables · retail_erp_app (NOBYPASSRLS)<br/>68/68 ENABLE + FORCE RLS · 110 policies<br/>129/129 Composite FKs (tenant_id, ref_id)")]
    end

    Req --> Val --> Throttle --> Jwt --> Csrf --> Perm
    Jwt --> Verifier --> PlatformDB
    Perm --> UoW --> ConnMgr --> PlatformDB
    ConnMgr --> BizDB
    UoW --> BizDB
```

### Mandatory 7 Control-Point Inventory

|   #   | Control Point                                      | Verified Implementation Locations                                                                                                                                                                                                                                                                                                                                                                                                                                                                                |                        Audit Verdict                         |
| :---: | :------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------: |
| **1** | **Where client input can supply tenant identity**  | `@Public()` auth routes accept `domainCode` / `tenantCode` (`auth.controller.ts` → Platform DB lookup) or opaque `refreshToken` (`pt_<tenantUuid>_...` parsed in `auth.service.ts:750,767`); Platform Super-Admin endpoints (`@RequireAudience("PLATFORM")`) accept `:id` / `targetTenantId` (`platform.controller.ts`). **Zero** Staff or Customer Portal DTOs accept `tenantId`, `dbKey`, `databaseName`, `customerId`, or `X-Tenant-Id` (unknown body fields rejected `400` by `forbidNonWhitelisted: true`). | **SAFE** _(see `SEC-3.4-M01` for pre-auth oracle hardening)_ |
| **2** | **Where `db_key` is resolved**                     | Exclusively in `TenantConnectionManager.getBusinessClientForTenant()` (`tenant-connection-manager.service.ts:79-150`) via `platform.tenant_databases.db_key` → `resolveBusinessDbUrl()` (`^[a-z][a-z0-9_]{1,63}$` → `BUSINESS_DB_URL_<UPPER_SNAKE_KEY>`). Never constructed from client input.                                                                                                                                                                                                                   |                           **SAFE**                           |
| **3** | **Where a Business DB connection is acquired**     | Exclusively via `TenantConnectionManager.getOrCreatePoolForDbKey()` (`tenant-connection-manager.service.ts:266-320`, called only by `PrismaUnitOfWork.runInTenantTransaction()` and readiness probe `checkReadiness()`).                                                                                                                                                                                                                                                                                         |                           **SAFE**                           |
| **4** | **Where tenant context is initialized**            | Exclusively inside `PrismaUnitOfWork.runInTenantTransaction()` (`unit-of-work.service.ts:58-75`) as the first SQL statement of the interactive transaction via transaction-local `set_config(..., true)` for `app.current_tenant_id`, `app.actor_type`, `app.current_customer_id`, `lock_timeout`, and `statement_timeout`.                                                                                                                                                                                      |                           **SAFE**                           |
| **5** | **Where tenant context is cleared / reset**        | Automatically by PostgreSQL at transaction `COMMIT` or `ROLLBACK` because `set_config(..., true)` sets `is_local = true`, AND `AsyncLocalStorage` (`businessTxStorage.run(tx, ...)`) automatically exits scope on callback completion or throw.                                                                                                                                                                                                                                                                  |                           **SAFE**                           |
| **6** | **Where transactions begin and end**               | Business DB: `PrismaUnitOfWork.runInTenantTransaction()` (`businessClient.$transaction`, 20s timeout / 10s maxWait / 5s lock_timeout). Platform DB: `PrismaUnitOfWork.runInPlatformTransaction()` (`platformPrisma.$transaction`). `getActiveTransaction()` throws fail-closed outside an active `runInTenantTransaction`.                                                                                                                                                                                       |                           **SAFE**                           |
| **7** | **Can any query bypass the tenant-aware service?** | **NO** in HTTP/business modules: `0` direct calls to `getBusinessClientForTenant()`/`getBusinessClientByDbKey()`, `0` direct `BusinessPrismaClient` instantiations, `0` `$queryRawUnsafe`/`$executeRawUnsafe`. Direct `pg.Client` exists solely in CLI-only operational modules (`database-backup/`, `database-migration/`) not wired to HTTP controllers.                                                                                                                                                       |                           **SAFE**                           |

---

## 3. Baseline Re-Verification (Actual Repo & Live Local PostgreSQL)

All prior Phase 3.2/3.3 baseline numbers were re-verified directly against `schema.prisma` files and live local PostgreSQL `15.17` (`duwunstar_platform_test` & `duwunstar_test`):

| Metric                                             |                     Expected Baseline                      |                                                       Re-Verified Live Value                                                        |    Status    |
| :------------------------------------------------- | :--------------------------------------------------------: | :---------------------------------------------------------------------------------------------------------------------------------: | :----------: |
| Platform Prisma models / live `platform` tables    |                        `10` / `10`                         |                                                           **`10` / `10`**                                                           | **VERIFIED** |
| Platform committed / applied migrations            |                         `5` / `5`                          |                                                            **`5` / `5`**                                                            | **VERIFIED** |
| Business Prisma models / live `business` tables    |                        `68` / `68`                         |                                                           **`68` / `68`**                                                           | **VERIFIED** |
| Business committed / applied migrations            |                        `15` / `15`                         |                                                           **`15` / `15`**                                                           | **VERIFIED** |
| Business tables with `tenant_id` column            |                         `68 / 68`                          |                                                     **`68 / 68`** (`0` missing)                                                     | **VERIFIED** |
| Business tables with leading `tenant_id` index     |                         `68 / 68`                          |                                                     **`68 / 68`** (`0` missing)                                                     | **VERIFIED** |
| Business tables with `ENABLE ROW LEVEL SECURITY`   |                         `68 / 68`                          |                                                     **`68 / 68`** (`0` missing)                                                     | **VERIFIED** |
| Business tables with `FORCE ROW LEVEL SECURITY`    |                         `68 / 68`                          |                                                     **`68 / 68`** (`0` missing)                                                     | **VERIFIED** |
| Business tables with active RLS policies           |                         `68 / 68`                          |                                                **`68 / 68`** (`110` total policies)                                                 | **VERIFIED** |
| Business composite tenant FKs (`(tenant_id, ...)`) |                        `129 / 129`                         |                    **`129 / 129`** (`0` non-composite FKs; `129` `@relation(fields: [tenantId, ...])` in Prisma)                    | **VERIFIED** |
| Non-`RESTRICT` `ON DELETE` FKs                     |                   `1` safe column-scoped                   | **`1`** (`business.products` → `file_attachments`: `ON DELETE SET NULL (attachment_id)` — PG 15+ column list preserves `tenant_id`) | **VERIFIED** |
| `retail_erp_app` role flags                        | `NOSUPERUSER`, `NOBYPASSRLS`, `NOINHERIT`, `0` memberships |                   **`rolsuper=f, rolbypassrls=f, rolcreaterole=f, rolcreatedb=f, rolinherit=f`, `0` memberships**                   | **VERIFIED** |
| `retail_erp_migrator` role flags                   | `NOSUPERUSER`, `NOBYPASSRLS`, `NOINHERIT`, `0` memberships |                   **`rolsuper=f, rolbypassrls=f, rolcreaterole=f, rolcreatedb=f, rolinherit=f`, `0` memberships**                   | **VERIFIED** |
| Append-only ledger grants for `retail_erp_app`     |                   `SELECT, INSERT` only                    |       **`audit_logs`, `inventory_movements`, `loyalty_transactions` = `INSERT, SELECT` ONLY** (zero `UPDATE`/`DELETE` grants)       | **VERIFIED** |

---

## 4. PostgreSQL RLS Policy & Live Runtime Verification

### 4.1 Complete 68-Table Policy Matrix (`110` Policies Total)

1. **56 Standard Internal ERP Tables (`56` policies — `1` `ALL` `PERMISSIVE` policy each):**
   - `USING` & `WITH CHECK`: `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND NULLIF(current_setting('app.actor_type', true), '') = ANY (ARRAY['STAFF', 'SYSTEM'])`.
   - Denies `CUSTOMER` and `AUTH_LOOKUP` completely on all 56 internal operational tables (suppliers, purchases, inventory, expenses, cash drawers, settings, audit logs, etc.).
2. **12 Granular Portal/Auth-Facing Tables (`54` policies):**
   - `customer_refresh_tokens` (`1` `ALL` policy): `tenant_id` match + `actor_type IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')`.
   - `customer_user_preferences` (`4` policies — `SELECT`/`INSERT`/`UPDATE`/`DELETE`): `STAFF`/`SYSTEM` full tenant access; `CUSTOMER` allowed `SELECT`/`INSERT`/`UPDATE` strictly where `customer_id = current_setting('app.current_customer_id', true)::uuid`, denied `DELETE`.
   - `customer_users` (`4` policies): `STAFF`/`SYSTEM` full tenant access; `AUTH_LOOKUP` allowed `SELECT`/`UPDATE` (lockout counter) within tenant; `CUSTOMER` allowed `SELECT` strictly on own `customer_id`, denied `INSERT`/`UPDATE`/`DELETE`.
   - `customers` (`5` policies including **`RESTRICTIVE` `customers_customer_restrictive_select`**): `base_tenant_select` (`tenant_id` match) AND-ed with `RESTRICTIVE` check requiring `STAFF`/`SYSTEM`/`AUTH_LOOKUP` OR (`CUSTOMER` AND `id = current_customer_id`); writes restricted to `STAFF`/`SYSTEM`.
   - `invoices`, `invoice_items`, `invoice_discounts`, `payments`, `payment_allocations`, `receipts`, `loyalty_accounts`, `loyalty_transactions` (`8` tables × `5` policies = `40` policies): `base_tenant_select` (`tenant_id` match) AND-ed with **`RESTRICTIVE` `customer_restrictive_select`** (`STAFF`/`SYSTEM` OR (`CUSTOMER` AND own `customer_id`, or `EXISTS` join to own `invoices` row for `invoice_items`/`invoice_discounts`)); `INSERT`/`UPDATE`/`DELETE` restricted strictly to `STAFF`/`SYSTEM`.

### 4.2 Live Read-Only `retail_erp_app` Verification (`duwunstar_test`, `BEGIN READ ONLY ... ROLLBACK`)

| Probe Executed as `retail_erp_app`                                                      | Observed PostgreSQL Result                                                |       Verdict        |
| :-------------------------------------------------------------------------------------- | :------------------------------------------------------------------------ | :------------------: |
| Unscoped `SELECT count(*)` on `branches`, `customers`, `invoices` (no GUC set)          | `0`, `0`, `0` rows                                                        | **FAIL-CLOSED PASS** |
| Empty string `app.current_tenant_id = ''`, `actor_type = 'STAFF'`                       | `0` rows                                                                  | **FAIL-CLOSED PASS** |
| Unknown UUID `00000000-0000-7000-8000-000000000099`, `actor_type = 'STAFF'`             | `0` rows                                                                  | **FAIL-CLOSED PASS** |
| Malformed `app.current_tenant_id = 'not-a-valid-uuid'`, `actor_type = 'STAFF'`          | `ERROR: invalid input syntax for type uuid: "not-a-valid-uuid"` (`22P02`) | **FAIL-CLOSED PASS** |
| Valid UUID with empty `app.actor_type = ''`                                             | `0` rows                                                                  | **FAIL-CLOSED PASS** |
| `CUSTOMER` actor querying internal tables (`business.suppliers`, `business.audit_logs`) | `0`, `0` rows                                                             | **FAIL-CLOSED PASS** |

_(Full read/write positive + negative `SELECT`/`INSERT`/`UPDATE`/`DELETE`, single-connection `pg_backend_pid()` pool reuse across COMMIT/ROLLBACK/statement_timeout/concurrency/nested transactions, and 129/129 composite-FK live drills are automated and verified in `apps/api/test/security/tenant-isolation/` via `pnpm --filter @retail-erp/api run test:security`.)_

---

## 5. API Authorization & Controller Audit Summary (`44 / 44` Controllers)

- **Global Guards (`app.module.ts:93-98`):** `IdentityThrottlerGuard` → `JwtAuthGuard` → `CsrfOriginGuard` → `PermissionGuard` in exact fail-closed order.
- **Global Input Validation (`app.setup.ts:158-165`):** `ValidationPipe({ whitelist: true, forbidNonWhitelisted: true, transform: true })`.
- **Audience Isolation (`44 / 44` controllers audited):**
  - `PlatformController`: `@RequireAudience("PLATFORM")` (verifies `platformRole === "SUPER_ADMIN"` live).
  - `PortalCustomersController`: `@RequireAudience("CUSTOMER")` (strictly dual-scoped to `principal.tenantId` + `principal.customerId`, excludes `DRAFT` invoices, zero `customerId` input params).
  - `UserProfileController`, `UserPreferencesController`, `AuthController`: exact multi-audience declarations (`STAFF`/`PLATFORM`/`CUSTOMER` as appropriate).
  - All 37 Admin ERP controllers: `@RequireAudience("STAFF")` (or fail-closed default `["STAFF"]`).
  - All 11 `@Public()` routes (`HealthController` ×2, `AuthController` ×7, `AttachmentsController` local-only HMAC endpoints ×2): zero tenant data leaks; `LocalStorageAdapter` refuses startup in `production`/`staging`/`uat`.
- **RBAC Gaps Identified:** `SEC-3.4-H02` (12 cross-branch `principal.permissions.includes(...)` sites), `SEC-3.4-M02` (`GET /cash/drawers`, `GET /cashier-sessions/current`), `SEC-3.4-M03` (POS PIN rotation revocation), `SEC-3.4-L03` (`acceptInvitation`).

---

## 6. Raw SQL & Direct `pg` Audit Summary (`197` Call Sites / `34` Files)

Complete codebase sweep of `apps/api/src/` (excluding `src/generated/` and `*.spec.ts`):

| Category                                                                                                                                                                                                                   |  Count  |          Classification          | Details                                                                                                                                                               |
| :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-----: | :------------------------------: | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `$queryRawUnsafe` / `$executeRawUnsafe`                                                                                                                                                                                    |  **0**  |             **Safe**             | Zero occurrences anywhere in the repository.                                                                                                                          |
| Parameterized `$queryRaw` / `$executeRaw` inside `UnitOfWork` with explicit `tenant_id` (or Platform/advisory lock)                                                                                                        | **155** |             **Safe**             | Strictly parameterized Prisma tagged templates (`Prisma.sql`, `Prisma.join`) inside `getActiveTransaction()` or `runInPlatformTransaction()`.                         |
| `pg.Pool` (`PlatformPrismaService`, `TenantConnectionManager`) & CLI-only static `pg.Client` (`database-backup/`, `database-migration/`)                                                                                   | **25**  |             **Safe**             | Pools bound strictly to validated server env vars (`retail_erp_app`); CLI `pg.Client` modules are never exposed over HTTP.                                            |
| Type-only `import type { Pool, PoolClient, PoolConfig } from "pg"` (`pg-pool.config.ts:2`)                                                                                                                                 |  **1**  |        **False positive**        | No SQL executed; slow-query hook logs only the SQL verb.                                                                                                              |
| Business DB raw queries relying on active RLS without explicit `WHERE tenant_id` (`idempotency.service.ts` ×2, `prisma-inventory.repository.ts` ×3, `prisma-stock-count.repository.ts` ×3, `prisma-unit.repository.ts` ×1) |  **9**  | **Needs review** (`SEC-3.4-L01`) | Protected by active RLS via `getActiveTransaction()`, not exploitable today; add explicit `tenant_id = ${tenantId}::uuid` for defense-in-depth.                       |
| Internal `Prisma.raw(colSql)` helpers (`prisma-customer.repository.ts:548`, `prisma-supplier.repository.ts:396`, `prisma-report.repository.ts:34`)                                                                         |  **3**  | **Needs review** (`SEC-3.4-L02`) | Safe today (all callers pass hardcoded column literals, never user input); restrict parameter type to a literal union or runtime identifier allowlist.                |
| Empty `allowedBranchIds: []` branch clause (`prisma-payment.repository.ts:291-294`)                                                                                                                                        |  **1**  | **Needs review** (`SEC-3.4-M04`) | Tenant isolation & SQLi safe, but `allowedBranchIds: []` yields `Prisma.empty` instead of `AND FALSE`.                                                                |
| Operational CLI dynamic SQL (`pg-restore.runner.ts:97,106-107`, `restore-invariant.verifier.ts:626-627,643-647`)                                                                                                           |  **3**  | **Needs review** (`SEC-3.4-L02`) | CLI-only, already quoted/regex-allowlisted; replace JS DB interpolation with server-side `format('%I', current_database())` and add runtime `schema` allowlist guard. |
| **Vulnerable (SQLi or cross-tenant leak)**                                                                                                                                                                                 |  **0**  |                —                 | **None found.**                                                                                                                                                       |

---

## 7. Security Risk Register

### `SEC-3.4-H01` — Incomplete Cache Invalidation on Tenant/DB Suspension or Re-Routing & Non-Distributed Session/Route Caches

- **Severity:** **HIGH**
- **Affected Components:**
  - `apps/api/src/modules/platform/application/platform.service.ts:138-153` (`updateTenantStatus`) and `:155-209` (`updateTenantDatabase`)
  - `apps/api/src/modules/auth/infrastructure/auth-session-verifier.adapter.ts:22, 40, 138-157, 226-252`
  - `apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts:22, 49`
- **Description & Evidence:**
  1. `PlatformService.updateTenantStatus()` calls `sessionVerifier.invalidateTenant(tenantId)` (L151) but **omits `tenantConnectionManager.invalidateTenant(tenantId)`**, leaving `TenantConnectionManager`'s 30s route cache warm for background/SYSTEM/in-flight transactions.
  2. `PlatformService.updateTenantDatabase()` calls `tenantConnectionManager.invalidateTenant(tenantId)` (L207) but **omits `sessionVerifier.invalidateTenant(tenantId)`**, `TenantCacheService` invalidation, `TenantCalendarService.invalidateTenant(tenantId)`, and refresh-token revocation when `status === "SUSPENDED"`. Moreover, `AuthSessionVerifierAdapter` does not inspect `tenant.database.status`.
  3. Both `AuthSessionVerifierAdapter` (`15s` TTL) and `TenantConnectionManager` (`30s` TTL) store caches solely in process-local `Map` instances without cross-instance invalidation via Redis even when `REDIS_URL` is configured (relevant to Vercel serverless multi-instance execution in `apps/api/src/vercel.ts`).
- **Reproduction Scenario:** Authenticate Staff A (warming `AuthSessionVerifierAdapter`, `TenantConnectionManager`, and `TenantCacheService`). Super-Admin calls `PATCH /api/v1/platform/tenants/:id/database` with `{ status: "SUSPENDED" }` or `PATCH /api/v1/platform/tenants/:id/status` with `{ status: "SUSPENDED" }`. Within `15s`/`30s`, cached Platform-only/metadata requests or `SYSTEM`/cross-instance Business DB calls continue succeeding instead of immediately failing with `403`.
- **Security Impact:** Violates `SECURITY_DESIGN.md §2.1` (_immediate `403` rejection of in-flight JWTs on tenant/DB suspension_) and creates a `<= 30s` split-brain write window across pods during DB alias re-routing.
- **Recommended Smallest Safe Remediation:**
  1. Call `tenantConnectionManager.invalidateTenant(tenantId)` in `updateTenantStatus()` AND call `sessionVerifier?.invalidateTenant(tenantId)`, `tenantCache?.invalidateTenantRef(...)`, `tenantCalendar?.invalidateTenant(tenantId)` (plus refresh token revocation when `status === "SUSPENDED"`) in `updateTenantDatabase()`.
  2. Include `database.status` in `AuthSessionVerifierAdapter` live lookups and reject `database.status !== "ACTIVE"` with `403 TENANT_DATABASE_UNAVAILABLE`.
  3. Add optional Redis-backed revocation epoch checking when `RedisRateLimitStore.isConfigured()` is true (falling back gracefully to local invalidation when Redis is unconfigured).
- **Compatibility Implications:** **None for valid active tenants**; suspended tenants/DBs are rejected immediately as already specified in `SECURITY_DESIGN.md`.
- **Status:** **REMEDIATED & VERIFIED**
- **Implemented Fix:**
  1. Added `databaseStatus` to `TenantSummaryRecord` / `StaffMembershipSummary` (`auth.repository.ts`, `prisma-auth.repository.ts`) and updated `AuthSessionVerifierAdapter` to reject `databaseStatus !== "ACTIVE"` with `403 TENANT_DATABASE_UNAVAILABLE` for both `STAFF` and `CUSTOMER` sessions.
  2. Added optional `RedisRateLimitStore` cross-instance revocation epoch tracking in both `AuthSessionVerifierAdapter` (`erp:v1:<env>:sec-epoch:{t|u}:<id>`) and `TenantConnectionManager` (`erp:v1:<env>:route-epoch:t:<tenantId>`).
  3. Added `PlatformService.invalidateAllTenantCaches(tenantId)` invalidating `sessionVerifier`, `tenantConnectionManager`, `tenantCalendar`, and `tenantCache` in both `updateTenantStatus()` and `updateTenantDatabase()`, plus refresh-token revocation in `PrismaPlatformRepository.updateTenantDatabase()` when `status === "SUSPENDED"`.
- **Regression Coverage:** Unit tests in `auth-session-verifier.adapter.spec.ts` (live `databaseStatus` rejection + multi-instance Redis epoch invalidation) and live HTTP+PG test in `apps/api/test/security/tenant-isolation/api-authorization.security.test.ts` (immediate `403` after both `PATCH /platform/tenants/:id/database` and `PATCH /platform/tenants/:id/status` suspension).

---

### `SEC-3.4-H02` — Intra-Tenant Cross-Branch RBAC Privilege Escalation via Tenant-Wide `principal.permissions.includes(...)`

- **Severity:** **HIGH**
- **Affected Components (12 service call sites):**
  1. `apps/api/src/modules/imports/application/imports.service.ts:149-160, 224, 320-333, 379, 412, 666, 850`
  2. `apps/api/src/modules/inventory/application/inventory.service.ts:230-232`
  3. `apps/api/src/modules/purchases/application/purchases.service.ts:434-435`
  4. `apps/api/src/modules/sales/application/sales.service.ts:496`
  5. `apps/api/src/modules/invoices/application/invoices.service.ts:584`
  6. `apps/api/src/modules/invoices/application/invoices.facade.ts:167`
  7. `apps/api/src/modules/cash-management/application/cash-management.service.ts:538, 733-734, 828, 1002`
  8. `apps/api/src/modules/receipts/application/print-logs.service.ts:101`
  9. `apps/api/src/modules/inventory/application/stock-counts.service.ts:148-150, 595`
  10. `apps/api/src/modules/cash-management/application/daily-closings.service.ts:80-92, 275-283, 366-367, 389-398`
  11. `apps/api/src/modules/expenses/application/expenses.service.ts:129-139, 320-321, 358-364`
- **Description & Evidence:** `principal.permissions` is the tenant-wide union of all permissions across all branch assignments. These 12 sites check `principal.permissions.includes(elevatedPerm)` without binding the permission check to the target `branchId` (`hasBranchPermission(principal, branchId, perm)`). Verified directly at `inventory.service.ts:230-232` (`canApproveImmediately = principal.permissions.includes("inventory.adjust.approve")`).
- **Reproduction Scenario:** Assign Staff U a Manager role on **Branch B** (`inventory.adjust.approve`, `purchases.approve`, `cash.session.review`, `expenses.read`, etc.) and a restricted Clerk role on **Branch A** (`inventory.adjust`, `cash.session.operate` only). Staff U submits `POST /api/v1/stock-adjustments` for **Branch A** → auto-approved immediately instead of `PENDING_APPROVAL`; or closes another cashier's shift on Branch A; or reads Branch A expenses/daily closings.
- **Security Impact:** Intra-tenant cross-branch privilege escalation (approval-gate bypasses, unauthorized inventory/financial mutations, branch financial disclosure). Does **not** cross tenant boundaries.
- **Recommended Smallest Safe Remediation:** Replace every branch-targeted `principal.permissions.includes(perm)` with `hasBranchPermission(principal, branchId, perm)`, and add branch-permission-aware helpers (`assertBranchAnyPermission` / `resolveBranchFilterForAnyPermission`) in `apps/api/src/common/domain/branch-scope.ts` for multi-permission read/import endpoints.
- **Compatibility Implications:** **Zero impact** for tenant-wide owners/admins or single-branch staff; strictly enforces already-documented branch-scoped role boundaries for multi-branch staff.
- **Status:** **REMEDIATED & VERIFIED**
- **Implemented Fix:** Added `hasAnyBranchPermission()`, `assertBranchAnyPermission()`, and `resolveBranchFilterForAnyPermission()` to `apps/api/src/common/domain/branch-scope.ts`, and replaced tenant-wide `principal.permissions.includes(...)` checks with branch-scoped checks across all 11 service files (12 call sites): `inventory.service.ts`, `purchases.service.ts`, `sales.service.ts`, `invoices.service.ts`, `invoices.facade.ts`, `print-logs.service.ts`, `stock-counts.service.ts`, `imports.service.ts`, `expenses.service.ts`, `daily-closings.service.ts`, and `cash-management.service.ts`.
- **Regression Coverage:** Unit tests in `apps/api/src/common/domain/branch-scope.spec.ts` and live multi-branch HTTP+PG escalation tests in `apps/api/test/security/tenant-isolation/api-authorization.security.test.ts`.

---

### `SEC-3.4-M01` — Pre-Authentication Tenant UUID & Lifecycle Status Oracle on `@Public()` Auth Endpoints + Missing `/auth/logout` Throttle

- **Severity:** **MEDIUM**
- **Affected Components:** `apps/api/src/modules/auth/application/auth.service.ts:560-579, 601-674, 743-786`; `apps/api/src/modules/auth/presentation/auth.controller.ts:230-250`.
- **Description & Evidence:**
  - `refreshSession`/`logoutSession` parse `pt_<tenantUuid>_...` and invoke `TenantConnectionManager.getBusinessClientForTenant(tenantId)` before verifying token existence, distinguishing unknown (`403 TENANT_INACTIVE`), archived (`403 TENANT_ARCHIVED`), suspended (`403 TENANT_SUSPENDED`), and active (`401 INVALID_REFRESH_TOKEN` / `204`) tenant UUIDs.
  - `POST /auth/logout` lacks a route-specific `@Throttle` (inherits global 120/min) and can return `403` instead of idempotent `204`.
  - `portalLogin` and `resolveActiveTenantForPosAuth` reveal `403 TENANT_SUSPENDED` / `TENANT_ARCHIVED` before verifying passcode / `deviceToken`.
- **Compatibility Implications (**AUTH BEHAVIOR CHANGE — REQUIRES OWNER DECISION**):**
  - Making `POST /auth/logout` idempotent (`204`) and adding `@Throttle({ default: { limit: 30, ttl: 60_000 } })`, and mapping unknown `TENANT_INACTIVE` on `refreshPortalSession` to `401 INVALID_REFRESH_TOKEN`, has **minimal compatibility impact** (clients already expect `204` on logout and `401` on invalid refresh token).
  - **CAUTION:** Changing `portalLogin` / `pin-login` to hide `TENANT_SUSPENDED` (`403`) behind `401 INVALID_CREDENTIALS` would change the error code shown to suspended shop customers/terminals in the Mobile/Web UI (and may require updating existing auth tests that assert `403 TENANT_SUSPENDED` on suspended portal login). **Do not change `portalLogin`/`pin-login` error codes unless explicitly approved.**
- **Status:** **PARTIALLY REMEDIATED & VERIFIED (Safe Non-Breaking Scope)** — Added `@Throttle({ default: { limit: 30, ttl: 60_000 } })` on `POST /auth/logout` (`auth.controller.ts`), made `logoutSession()` return idempotent `204` on unknown/suspended/archived `pt_<uuid>_...` tokens, and mapped `TENANT_INACTIVE` in `refreshPortalSession()` to `401 INVALID_REFRESH_TOKEN` (`auth.service.ts`). `portalLogin`/`pin-login` `403 TENANT_SUSPENDED` behavior is intentionally preserved for UI/test compatibility (deferred pending product decision). Verified in `tenant-identity.security.test.ts`.

---

### `SEC-3.4-M02` — Missing `@RequirePermissions` on `GET /api/v1/cash/drawers` & `GET /api/v1/cashier-sessions/current`

- **Severity:** **MEDIUM**
- **Affected Components:** `apps/api/src/modules/cash-management/presentation/cash-drawers.controller.ts:48-57`, `cashier-sessions.controller.ts:166-201`, `cash-management.service.ts:89-100, 392-523`.
- **Description & Evidence:** Any authenticated `STAFF` user on a branch (e.g., read-only `inventory.read` clerk) can read cash drawer defaults, open shift occupancy, cashier names, pending handovers, and `openingFloatSuggestion` (exact cash amount in drawer).
- **Recommended Smallest Safe Remediation:** Require at least one branch-scoped permission from `["cash.session.operate", "cash.session.view_all", "cash.session.review", "cash.settings.manage", "sales.create"]`.
- **Status:** **REMEDIATED & VERIFIED** — Gated `listDrawers` and `getCurrentSession` in `cash-management.service.ts` with branch-scoped `["cash.session.operate", "cash.session.view_all", "cash.session.review", "cash.settings.manage", "sales.create"]`. Verified in `api-authorization.security.test.ts` and existing `shop-ops-phase2-cash-pin.rls.spec.ts`.

---

### `SEC-3.4-M03` — POS PIN Rotation Does Not Revoke Active `POS_PIN` Sessions / Refresh Tokens

- **Severity:** **MEDIUM**
- **Affected Components:** `apps/api/src/modules/cash-management/application/pos-access.facade.ts:351-428, 448-503`; `apps/api/src/modules/auth/application/auth.service.ts:993-1034`.
- **Description & Evidence:** `setMyPosPin` and `adminSetStaffPosPin` update `pinHash` without revoking active `POS_PIN` rows in `platform.auth_refresh_tokens` or calling `sessionVerifier.invalidateUser(userId)` (unlike `adminDisableStaffPosPin`).
- **Recommended Smallest Safe Remediation:** Revoke active `POS_PIN` refresh tokens for `(tenantId, userId)` and call `sessionVerifier?.invalidateUser(userId)` on PIN rotation; optionally embed/verify `ph` fingerprint in `POS_PIN` JWTs.
- **Status:** **REMEDIATED & VERIFIED** — Added `revokeUserPosPinRefreshTokens(tenantId, userId)` in `cash-management.repository.ts` / `prisma-cash-management.repository.ts` and invoked it + `sessionVerifier.invalidateUser(userId)` in both `setMyPosPin` and `adminSetStaffPosPin` (`pos-access.facade.ts`).

---

### `SEC-3.4-M04` — Fail-Open Empty `allowedBranchIds: []` Branch Clause in `prisma-payment.repository.ts`

- **Severity:** **MEDIUM**
- **Affected Component:** `apps/api/src/modules/payments/infrastructure/prisma-payment.repository.ts:291-294` (`lockOpenInvoicesForCustomerAutoAllocation`).
- **Description & Evidence:** `allowedBranchIds && allowedBranchIds.length > 0 ? Prisma.sql\`AND branch_id IN (...)\` : Prisma.empty`treats`allowedBranchIds = []`identically to`undefined`(all branches), unlike`prisma-report.repository.ts:39-40`and`prisma-customer.repository.ts:550-551`which emit`AND FALSE`.
- **Recommended Smallest Safe Remediation:** When `allowedBranchIds !== undefined && allowedBranchIds.length === 0`, emit `Prisma.sql\`AND FALSE\``.
- **Status:** **REMEDIATED & VERIFIED** — Updated `prisma-payment.repository.ts` to emit `Prisma.sql\`AND FALSE\``whenever`allowedBranchIds !== undefined && allowedBranchIds.length === 0`.

---

### `SEC-3.4-L01` through `SEC-3.4-L05` (Low Severity Hardening)

| Finding ID        |           Status            | Component                                                                                                  | Issue & Implemented Hardening                                                                                                                                                                                                                                                                                                                           |
| :---------------- | :-------------------------: | :--------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **`SEC-3.4-L01`** | **PARTIAL (RLS-PROTECTED)** | `idempotency.service.ts` (fixed); 7 remaining queries in `prisma-inventory/stock-count/unit.repository.ts` | Added explicit `WHERE "tenant_id" = ${input.tenantId}::uuid` on both `UPDATE` statements in `idempotency.service.ts`. The 7 remaining repository queries execute inside `getActiveTransaction()` with `FORCE RLS` active; adding explicit `tenantId` parameters is low-priority defense-in-depth cleanup.                                               |
| **`SEC-3.4-L02`** |  **REMEDIATED & VERIFIED**  | `prisma-customer/supplier/report.repository.ts`; `pg-restore.runner.ts`, `restore-invariant.verifier.ts`   | Narrowed internal `Prisma.raw(colSql)` helpers to compile-time literal unions / strict identifier validation; replaced JS DB grant interpolation in `pg-restore.runner.ts` with PostgreSQL server-side `EXECUTE format('GRANT ... ON DATABASE %I ...', current_database())`; added runtime `schema` allowlist check in `restore-invariant.verifier.ts`. |
| **`SEC-3.4-L03`** |  **REMEDIATED & VERIFIED**  | `users.service.ts`, `prisma-users.repository.ts`                                                           | Enforced `assertPasswordSession(principal)` in `acceptInvitation` (blocks kiosk `POS_PIN` sessions) and added `isArchivedWorkspace` rejection in `findInvitationTargetByTokenHash`.                                                                                                                                                                     |
| **`SEC-3.4-L04`** |     **DEFERRED (LOW)**      | `auth-session-verifier.adapter.ts:169`                                                                     | Production token issuers already embed `ph` in every Customer Portal JWT; changing `if (claims.ph && ...)` to reject omitted `ph` is deferred to avoid breaking legacy test fixtures that sign tokens without `ph`.                                                                                                                                     |
| **`SEC-3.4-L05`** |  **REMEDIATED & VERIFIED**  | `tenant-calendar.service.ts`                                                                               | Added bounded LRU cap (`MAX_CALENDAR_CACHE_ENTRIES = 2_000`) and expired-entry sweep on `TenantCalendarService.cache`.                                                                                                                                                                                                                                  |

### `SEC-3.4-I01` & `SEC-3.4-I02` (Informational)

- **`SEC-3.4-I01`:** `GET /settings/shop-profile` and `ApprovalsController` are readable/callable by any authenticated `STAFF` user (documented as intentional for POS/receipt flows; consider separating sensitive tax/payment phones if needed).
- **`SEC-3.4-I02`:** `TenantCacheService` (60s L1) and `TenantCalendarService` (5m L1) have bounded multi-instance staleness for reference metadata (`brands`, `categories`, `units`, `permissions`, timezone) with zero cross-tenant poisoning risk; optionally reject `:` in `tenantId` inside `buildTenantRefKey`.

---

## 8. Phase 3.3 `READ_ONLY` Migration Eligibility Investigation

Per the Phase 3.4 task instructions, the Phase 3.3 migration orchestrator's handling of `platform.tenant_databases.status = 'READ_ONLY'` was investigated across the codebase (`promote-tenant-db.sh`, `DISASTER_RECOVERY_RUNBOOK.md`, `TenantConnectionManager`, `database-backup.service.ts`, and `migration-registry.validator.ts`):

- **Finding:** `READ_ONLY` is **not** a cross-tenant security vulnerability, but it **is** a verified operational defect for automated DDL rollouts. In `promote-tenant-db.sh` (ADR-0022) and `DISASTER_RECOVERY_RUNBOOK.md`, `status = 'READ_ONLY'` is explicitly set to **write-freeze** a tenant during dedicated-DB row copy, promotion, or disaster recovery. Previously, `migration-registry.validator.ts` treated `READ_ONLY` identically to `ACTIVE` (`ELIGIBLE_DB_STATUSES = new Set(["ACTIVE", "READ_ONLY"])`), which would allow an unattended `prisma migrate deploy` to mutate schema DDL on a write-frozen dedicated database mid-copy.
- **Safe Fix Applied:** Updated `ELIGIBLE_DB_STATUSES` in `apps/api/src/modules/database-migration/domain/migration-registry.validator.ts` to `new Set(["ACTIVE"])`, updated unit test coverage in `database-migration.domain.spec.ts`, and synchronized `docs/database/MULTI_DATABASE_MIGRATION_RUNBOOK.md`.
- **Operational Impact:**
  - Dedicated `READ_ONLY` (frozen/promoting) databases are cleanly excluded from automatic DDL until promoted/restored back to `ACTIVE` (no mid-copy schema drift).
  - Shared databases that host at least one `ACTIVE` tenant alongside a `READ_ONLY` tenant remain eligible via their `ACTIVE` tenant registration.
  - Read-only backup discovery (`database-backup.service.ts`) intentionally continues backing up both `ACTIVE` and `READ_ONLY` registrations.

---

## 9. Remote Verification Limitations

- Live PostgreSQL catalog probes, `retail_erp_app` RLS tests, connection-pool single-PID reuse drills, composite-FK checks, and HTTP+PG security tests were executed against **local PostgreSQL `15.17`** (`duwunstar_platform_test`, `duwunstar_test`, and ephemeral `duwunstar_*_sec_*_test` databases that are cleanly dropped in `afterAll`).
- Remote Neon `dev`, `uat`, and `production` branches (`PG 18.7`) were **not** queried or mutated during Phase 3.4 (Neon `dev`/`uat` `68/68 FORCE RLS` and `NOBYPASSRLS` were verified in Phase 2, and `verify-pg18-compat.yml` passed on PG 18). Any live security testing against remote Neon requires explicit owner authorization and must never run destructively against Production.

---

## 10. Completion Reference

All remediation work, dedicated security regression tests (`apps/api/test/security/tenant-isolation/`), full API verification runs, and acceptance criteria are recorded in [PHASE_3_4_SECURITY_ACCEPTANCE_REPORT.md](./PHASE_3_4_SECURITY_ACCEPTANCE_REPORT.md).
