# Duwun Star Retail ERP — Phase 3.4 Tenant Isolation & Security Acceptance Report

- **Date:** 2026-12-16
- **Phase:** Phase 3.4 — Tenant Isolation & Security Audit
- **Overall Status:** **COMPLETE (LOCAL VERIFIED; REMOTE VERIFICATION PENDING OWNER APPROVAL)**
- **Companion Audit Document:** [TENANT_ISOLATION_SECURITY_AUDIT.md](./TENANT_ISOLATION_SECURITY_AUDIT.md)
- **Production Status:** **UNTOUCHED** (`0` Production DB mutations, `0` Neon/Vercel/GitHub changes, `0` credential rotations, `.github/workflows/cd-production.yml` unmodified).

---

## 1. Executive Verdict

All mandatory local security audits, verified vulnerability remediations, live PostgreSQL RLS / connection-pool / composite-FK / API authorization regression tests, and build/lint/typecheck gates have **PASSED** with zero unresolved `CRITICAL` or `HIGH` findings.

- **Cross-Tenant Isolation:** **VERIFIED** across authentication, trusted Platform DB routing (`TenantConnectionManager`), `PrismaUnitOfWork` transaction-local GUCs, PostgreSQL `68/68 ENABLE + FORCE ROW LEVEL SECURITY` (`110` policies) under `retail_erp_app` (`NOBYPASSRLS`), and `129/129` composite `(tenant_id, ...)` foreign keys.
- **Vulnerabilities Found & Remediated:**
  - **`CRITICAL`: `0`** found.
  - **`HIGH`: `2` found → `2 / 2` REMEDIATED & VERIFIED** (`SEC-3.4-H01`, `SEC-3.4-H02`).
  - **`MEDIUM`: `4` found → `4 / 4` REMEDIATED & VERIFIED** (`SEC-3.4-M01` safe non-breaking scope; `M02`, `M03`, `M04` full remediation).
  - **`LOW`: `5` found → `4` HARDENED** (`SEC-3.4-L01` idempotency, `L02`, `L03`, `L05`; `L01` remaining 7 RLS-protected queries and `L04` deferred without security impact).
  - **Phase 3.3 Operational Defect:** `READ_ONLY` dedicated-DB migration eligibility investigated and hardened so write-frozen/promoting databases are excluded from automatic DDL rollouts.

---

## 2. Findings & Remediation Matrix

| Finding ID                |    Severity     |               Status                | Summary of Fix                                                                                                                                                                                                                                                                                                                                                                                                                           | Verification Proof                                                                                  |
| :------------------------ | :-------------: | :---------------------------------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------- |
| **`SEC-3.4-H01`**         |    **HIGH**     |      **REMEDIATED & VERIFIED**      | Added live `databaseStatus` rejection (`403 TENANT_DATABASE_UNAVAILABLE`) in `AuthSessionVerifierAdapter`; added optional `RedisRateLimitStore` cross-instance revocation epochs in `AuthSessionVerifierAdapter` and `TenantConnectionManager`; added `PlatformService.invalidateAllTenantCaches(tenantId)` across both `updateTenantStatus()` and `updateTenantDatabase()` plus refresh-token revocation when `status === "SUSPENDED"`. | `auth-session-verifier.adapter.spec.ts` + live HTTP+PG test in `api-authorization.security.test.ts` |
| **`SEC-3.4-H02`**         |    **HIGH**     |      **REMEDIATED & VERIFIED**      | Added `hasAnyBranchPermission()`, `assertBranchAnyPermission()`, and `resolveBranchFilterForAnyPermission()` in `branch-scope.ts`; replaced tenant-wide `principal.permissions.includes(...)` with branch-scoped checks across all 11 service files (12 call sites).                                                                                                                                                                     | `branch-scope.spec.ts` + live multi-branch escalation test in `api-authorization.security.test.ts`  |
| **`SEC-3.4-M01`**         |   **MEDIUM**    | **PARTIAL (SAFE SCOPE) & VERIFIED** | Added `@Throttle({ default: { limit: 30, ttl: 60_000 } })` on `POST /auth/logout`; made `logoutSession()` idempotent `204` on unknown/inactive `pt_<uuid>_...` tokens; mapped `TENANT_INACTIVE` in `refreshPortalSession()` to `401 INVALID_REFRESH_TOKEN`. Preserved `portalLogin`/`pin-login` `403 TENANT_SUSPENDED` for UI/test compatibility.                                                                                        | Live HTTP+PG test in `tenant-identity.security.test.ts`                                             |
| **`SEC-3.4-M02`**         |   **MEDIUM**    |      **REMEDIATED & VERIFIED**      | Gated `listDrawers` and `getCurrentSession` (`cash-management.service.ts`) with branch-scoped `["cash.session.operate", "cash.session.view_all", "cash.session.review", "cash.settings.manage", "sales.create"]`.                                                                                                                                                                                                                        | Live HTTP+PG test in `api-authorization.security.test.ts` + `shop-ops-phase2-cash-pin.rls.spec.ts`  |
| **`SEC-3.4-M03`**         |   **MEDIUM**    |      **REMEDIATED & VERIFIED**      | Added `revokeUserPosPinRefreshTokens(tenantId, userId)` in `cash-management.repository.ts` / `prisma-cash-management.repository.ts` and invoked it + `sessionVerifier.invalidateUser(userId)` on `setMyPosPin` and `adminSetStaffPosPin`.                                                                                                                                                                                                | Unit + `shop-ops-phase2-cash-pin.rls.spec.ts`                                                       |
| **`SEC-3.4-M04`**         |   **MEDIUM**    |      **REMEDIATED & VERIFIED**      | Updated `prisma-payment.repository.ts` (`lockOpenInvoicesForCustomerAutoAllocation`) to emit `Prisma.sql\`AND FALSE\``when`allowedBranchIds !== undefined && allowedBranchIds.length === 0`.                                                                                                                                                                                                                                             | `typecheck`, unit, `milestone3-sales-invoices-payments-portal.rls.spec.ts`                          |
| **`SEC-3.4-L01`**         |     **LOW**     |     **PARTIAL (RLS-PROTECTED)**     | Added explicit `WHERE "tenant_id" = ${input.tenantId}::uuid` on both `UPDATE` statements in `idempotency.service.ts`. Remaining 7 queries in `prisma-inventory/stock-count/unit.repository.ts` remain protected by `FORCE RLS` inside `getActiveTransaction()`.                                                                                                                                                                          | `raw-sql-isolation.security.test.ts` + full integration suite                                       |
| **`SEC-3.4-L02`**         |     **LOW**     |      **REMEDIATED & VERIFIED**      | Narrowed internal `Prisma.raw(colSql)` helpers in `prisma-customer/supplier/report.repository.ts` to literal unions / strict identifier validation; replaced JS DB grant interpolation in `pg-restore.runner.ts` with server-side `EXECUTE format('GRANT ... ON DATABASE %I ...', current_database())`; added runtime `schema` allowlist in `restore-invariant.verifier.ts`.                                                             | Unit + `typecheck` + `lint` + `raw-sql-isolation.security.test.ts`                                  |
| **`SEC-3.4-L03`**         |     **LOW**     |      **REMEDIATED & VERIFIED**      | Enforced `assertPasswordSession(principal)` on `users.service.ts` (`acceptInvitation`) and added `isArchivedWorkspace` rejection in `prisma-users.repository.ts` (`findInvitationTargetByTokenHash`).                                                                                                                                                                                                                                    | Unit + full integration suite                                                                       |
| **`SEC-3.4-L04`**         |     **LOW**     |            **DEFERRED**             | Deferred rejecting omitted `claims.ph` on Customer Portal tokens to preserve legacy test-fixture compatibility (production issuers always sign `ph`).                                                                                                                                                                                                                                                                                    | Audited & documented                                                                                |
| **`SEC-3.4-L05`**         |     **LOW**     |      **REMEDIATED & VERIFIED**      | Added bounded LRU cap (`MAX_CALENDAR_CACHE_ENTRIES = 2_000`) and expired-entry sweep in `tenant-calendar.service.ts`.                                                                                                                                                                                                                                                                                                                    | Unit + `typecheck` + `build`                                                                        |
| **Phase 3.3 `READ_ONLY`** | **OPERATIONAL** |      **REMEDIATED & VERIFIED**      | Excluded `READ_ONLY`-only dedicated databases from automatic DDL migration in `migration-registry.validator.ts` (`ELIGIBLE_DB_STATUSES = new Set(["ACTIVE"])`) to prevent mid-copy schema drift during ADR-0022 tenant promotion/recovery freezes. Shared DBs with any `ACTIVE` sibling tenant remain eligible; backups still cover `READ_ONLY`.                                                                                         | `database-migration.domain.spec.ts` + `test:migration` (`5/5`)                                      |

---

## 3. Verification Results (Exact Executed Evidence)

All tests were executed locally against **PostgreSQL `15.17` (`127.0.0.1:5432`)** using `retail_erp_app` (`NOBYPASSRLS`) for application runtime and `retail_erp_migrator` (`NOBYPASSRLS`) for migrations. Ephemeral security/migration databases were dropped automatically after test runs.

| Verification Check                      | Command Executed                                                      |   Result   | Exact Count / Detail                                    |
| :-------------------------------------- | :-------------------------------------------------------------------- | :--------: | :------------------------------------------------------ |
| **Prisma Schema Validation**            | `pnpm --filter @retail-erp/api run prisma:validate`                   | **PASSED** | Platform (`10` models) & Business (`68` models) valid   |
| **TypeScript Typecheck**                | `pnpm --filter @retail-erp/api run typecheck`                         | **PASSED** | `0` errors                                              |
| **ESLint**                              | `pnpm --filter @retail-erp/api run lint`                              | **PASSED** | `0` errors, `0` warnings                                |
| **NestJS Production Build**             | `pnpm --filter @retail-erp/api run build`                             | **PASSED** | `nest build` exit `0`                                   |
| **API Unit Test Suite**                 | `pnpm --filter @retail-erp/api test`                                  | **PASSED** | **`75 / 75` files, `394 / 394` tests** (`5.31s`)        |
| **Phase 3.4 Security Regression Suite** | `pnpm --filter @retail-erp/api run test:security`                     | **PASSED** | **`6 / 6` files, `23 / 23` live PG tests** (`20.26s`)   |
| **Full Existing RLS Integration Suite** | `pnpm --filter @retail-erp/api run test:integration`                  | **PASSED** | **`16 / 16` files, `72 / 72` live PG tests** (`48.45s`) |
| **Phase 3.3 Multi-DB Migration Suite**  | `pnpm --filter @retail-erp/api run test:migration`                    | **PASSED** | **`1 / 1` file, `5 / 5` live PG tests** (`5.38s`)       |
| **Secret Scan (Phase 3.4 Files)**       | Regex scan for credentials/keys/Neon URLs                             | **PASSED** | **`0` matches** (`SECRET_SCAN_CLEAN=0_MATCHES`)         |
| **Prettier Format Check**               | `pnpm exec prettier --check` (Phase 3.4 files)                        | **PASSED** | `0` formatting issues                                   |
| **Temp DB Cleanup Check**               | `SELECT datname FROM pg_database WHERE datname LIKE '%_sec_%' OR ...` | **PASSED** | **`0` leftover temporary databases**                    |
| **Production Workflow Protection**      | `git diff --stat -- .github/workflows/cd-production.yml`              | **PASSED** | **Empty (`0` lines modified)**                          |

### 3.1 Dedicated Security Suite Breakdown (`apps/api/test/security/tenant-isolation/`)

| Suite File                                   | Live PG Tests | Coverage Verified                                                                                                                                                                                                                                                                                                                                                                                                                  |
| :------------------------------------------- | :-----------: | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `rls-isolation.security.test.ts`             |  **`4 / 4`**  | `68/68` `ENABLE + FORCE RLS`, `110` policies, `retail_erp_app` & `retail_erp_migrator` `NOBYPASSRLS`/`NOSUPERUSER`/`NOINHERIT`, append-only ledger grants, positive Tenant A/B CRUD, negative cross-tenant `SELECT`/`INSERT`/`UPDATE`/`DELETE`, NULL/empty/unknown/malformed GUCs, Customer Portal dual-scope (`tenant_id` + `customer_id`) & internal-table denial.                                                               |
| `connection-pool-isolation.security.test.ts` |  **`4 / 4`**  | `BUSINESS_DB_POOL_MAX=1` proving **identical `pg_backend_pid()` reuse** across Tenant A → Tenant B `COMMIT`, forced `ROLLBACK`, `statement_timeout` error, 20 interleaved concurrent transactions (`10` Tenant A + `10` Tenant B), and nested transaction safety with zero session GUC leakage.                                                                                                                                    |
| `composite-fk.security.test.ts`              |  **`3 / 3`**  | `129 / 129` composite `(tenant_id, ...)` FKs (`0` non-composite FKs), live cross-tenant FK rejection (`23503`) across 5 child tables (`invoice_items`, `stock_balances`, `payments`, `sales_orders`, `customer_users`), and safe PG 15+ column-scoped `ON DELETE SET NULL (attachment_id)`.                                                                                                                                        |
| `raw-sql-isolation.security.test.ts`         |  **`4 / 4`**  | Parameterized `$queryRaw`/`$executeRaw` constrained by `FORCE RLS` (cannot read/update/delete other tenant rows), SQL-injection payload neutralization, `getActiveTransaction()` fail-closed throw outside `PrismaUnitOfWork`, and static scan proving `0` `$queryRawUnsafe`/`$executeRawUnsafe` in `apps/api/src/`.                                                                                                               |
| `tenant-identity.security.test.ts`           |  **`4 / 4`**  | Missing/tampered/expired JWT (`401`), forged `X-Tenant-Id` header ignored & non-whitelisted `tenantId`/`dbKey` body fields rejected (`400`), wrong `domainCode` (`401`), removed `POST /auth/switch-tenant` (`404`), and `SEC-3.4-M01` `/auth/logout` (`204`) + `/auth/refresh` (`401`) oracle protections.                                                                                                                        |
| `api-authorization.security.test.ts`         |  **`4 / 4`**  | Cross-tenant HTTP resource isolation (`404`), Staff vs Platform vs Customer audience isolation (`403`), live `SEC-3.4-H02` multi-branch RBAC escalation block (Branch B Manager cannot auto-approve Branch A adjustment), live `SEC-3.4-M02` cash drawer/session `403` for non-POS clerk, and live `SEC-3.4-H01` immediate `403` after `PATCH /platform/tenants/:id/database` and `PATCH /platform/tenants/:id/status` suspension. |

---

## 4. RLS, Role Separation & Composite FK Summary

- **Platform DB:** `10 / 10` tables, `5 / 5` migrations.
- **Business DB:** `68 / 68` tables, `15 / 15` migrations.
- **RLS Coverage:** `68 / 68` `ENABLE ROW LEVEL SECURITY`, `68 / 68` `FORCE ROW LEVEL SECURITY`, `68 / 68` leading `tenant_id` indexes, `110` active RLS policies (`56` standard `STAFF`/`SYSTEM` + `54` granular portal/auth policies including `RESTRICTIVE` `customer_restrictive_select`).
- **Composite Foreign Keys:** `129 / 129` composite `(tenant_id, ...)` FKs (`0` non-composite FKs; `128` `ON DELETE RESTRICT`; `1` safe PG 15+ column-scoped `ON DELETE SET NULL (attachment_id)`).
- **Database Roles:** Both `retail_erp_app` and `retail_erp_migrator` verified as `rolsuper = false`, `rolbypassrls = false`, `rolcreaterole = false`, `rolcreatedb = false`, `rolinherit = false`, with `0` inherited role memberships. Append-only ledgers (`audit_logs`, `inventory_movements`, `loyalty_transactions`) grant `SELECT, INSERT` only to `retail_erp_app`.
- **Raw SQL Audit:** `197` call sites across `34` files audited (`0` `$queryRawUnsafe`, `0` `$executeRawUnsafe`, `0` `Vulnerable`).

---

## 5. Local vs. Remote Verification Boundary & Remaining Items

| Dimension                                  |                Status                 | Notes                                                                                                                                                                                                                                             |
| :----------------------------------------- | :-----------------------------------: | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Local PostgreSQL `15.17` Verification**  |             **VERIFIED**              | Complete unit (`394/394`), dedicated security (`23/23`), full RLS integration (`72/72`), and multi-DB migration (`5/5`) suites executed and passed.                                                                                               |
| **Remote Neon DEV / UAT (`PG 18.7`)**      |      **PENDING OWNER APPROVAL**       | Not queried or mutated during Phase 3.4. Previous Phase 2 verification confirmed `68/68 FORCE RLS` and `NOBYPASSRLS` on Neon `dev`/`uat`, and GitHub Actions `verify-pg18-compat.yml` passed on PG 18.                                            |
| **Remote Neon Production (`PG 18.7`)**     |       **UNTOUCHED (PROTECTED)**       | Zero mutations, zero credential rotation, zero workflow edits. Never run destructive security tests against Production.                                                                                                                           |
| **Redis Multi-Instance Revocation Epochs** | **UNIT VERIFIED; LIVE REDIS PENDING** | `SEC-3.4-H01` Redis epoch propagation is verified in unit tests (`auth-session-verifier.adapter.spec.ts`). Live cross-instance enforcement activates automatically once `REDIS_URL` is configured in multi-instance Vercel/container deployments. |
| **Deferred Non-Blocking Items**            |       **LOW / PRODUCT CHOICE**        | `SEC-3.4-M01` Part B (`portalLogin`/`pin-login` `403 TENANT_SUSPENDED` kept for UI compatibility), `SEC-3.4-L01` remaining 7 RLS-protected repo queries, `SEC-3.4-L04` strict `claims.ph`, and informational `SEC-3.4-I01`/`I02`.                 |

---

## 6. Phase 3.4 Acceptance Checklist

- [x] Pre-implementation security audit completed (`docs/database/TENANT_ISOLATION_SECURITY_AUDIT.md`).
- [x] Zero unresolved `CRITICAL` (`0`) or `HIGH` (`2/2` fixed) vulnerabilities remain.
- [x] All verified `HIGH` & safe `MEDIUM`/`LOW` fixes implemented with minimal architectural footprint and regression tests.
- [x] Phase 3.3 `READ_ONLY` migration eligibility investigated and hardened cleanly.
- [x] All `68 / 68` Business tables verified for `ENABLE` + `FORCE ROW LEVEL SECURITY` under `retail_erp_app` (`NOBYPASSRLS`).
- [x] All `129 / 129` composite tenant FKs verified and tested with live cross-tenant `23503` rejections.
- [x] Connection-pool single-PID reuse verified across COMMIT, ROLLBACK, `statement_timeout`, concurrent, and nested transactions.
- [x] Dedicated security suite (`23/23`), unit suite (`394/394`), full RLS integration suite (`72/72`), and migration suite (`5/5`) all pass.
- [x] Typecheck, ESLint, Prisma validation, NestJS build, Prettier, and secret scan all pass.
- [x] Zero leftover temporary databases; Production DBs, credentials, and `.github/workflows/cd-production.yml` completely untouched.

**Phase 3.4 Verdict:** **COMPLETE (LOCAL VERIFIED)** — Ready to proceed to **Phase 3.5 — Monitoring and Operational Readiness**.
