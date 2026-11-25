# Security Design — Retail ERP SaaS

**Status:** Phase 5 Synchronized Baseline (`ADR-0012` through `ADR-0015`)

---

## 1. Security Objectives & Threat Model

Retail ERP SaaS handles multi-tenant financial records, inventory balances, supplier/customer PII, and Customer Portal access across physically separated Platform and per-shop Business PostgreSQL databases (`ADR-0012`) with tenant-scoped PostgreSQL RLS defense-in-depth. Key threat vectors mitigated by design:

| Threat                                             | Primary Controls                                                                                                                                                                                                                                                                         |
| :------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| Cross-tenant & same-tenant cross-customer exposure | Discriminated `TenantContext`, composite FKs `(tenant_id, ref_id)` & `(tenant_id, id, customer_id)`, `FORCE ROW LEVEL SECURITY` with `actor_type` split (`STAFF`/`SYSTEM`/`AUTH_LOOKUP`/`CUSTOMER`), `NOBYPASSRLS` role, mandatory isolation tests.                                      |
| Cross-audience token escalation                    | Separate JWT audiences (`retail-erp:staff`, `retail-erp:portal`, `retail-erp:platform`), separate refresh stores (`platform.auth_refresh_tokens` vs `business.customer_refresh_tokens`), MFA for Platform Super-Admins.                                                                  |
| Unauthorized financial edits / discount abuse      | DB immutability triggers on finalized `invoices`/lines/discounts, cumulative effective discount cap checking `actual_unit_price` + `invoice_discounts`, single-use payload-bound manager override tokens, RBAC & branch guards.                                                          |
| Credential compromise / session hijacking          | `argon2id` password hashing, short-lived `15m` JWT access tokens, rotating hashed refresh tokens with reuse family revocation, distinct `__Host-` cookies + CSRF checks on Web, `flutter_secure_storage` on Mobile.                                                                      |
| Malicious Excel imports / Stored XSS uploads       | Presigned `POST` with `content-length-range`, `.xlsx`/`.csv` MIME & magic-byte validation, streamed ZIP-bomb/inflated-XML caps, rejection of `.xlsm`/`.xlsb`/XML formulas (`<f>`), formula neutralization (`=`, `+`, `-`, `@`, `\t`, `\r`), `Content-Disposition: attachment` downloads. |
| Secrets leakage / DB privilege escalation          | Least-privilege `platform` & append-only ledger grants on `retail_erp_app`, zero secrets in Git (`security.yml`), proxy-aware rate limiting, audit log field redaction.                                                                                                                  |

---

## 2. Authentication, Audiences & Session Transport

### 2.1 Triple Audience Isolation (`STAFF` vs `CUSTOMER` vs `PLATFORM`)

| Audience (`aud`)      | Identity Source                                                        | Surface                                                                    |
| :-------------------- | :--------------------------------------------------------------------- | :------------------------------------------------------------------------- |
| `retail-erp:staff`    | `platform.users` (email + password) + `platform.tenant_memberships`    | Admin ERP Web Portal (`/api/v1/*` excluding `/platform/*` and `/portal/*`) |
| `retail-erp:portal`   | `business.customer_users` (phone + passcode, non-walk-in customers)    | Mobile Customer Portal (`/api/v1/portal/*`)                                |
| `retail-erp:platform` | `platform.users` (`platform_role = 'SUPER_ADMIN'`) + **mandatory MFA** | Platform Admin (`/api/v1/platform/*`)                                      |

- Every route guard validates exact `aud` claim equality (`403 Forbidden` on mismatch).
- **Domain Code Auth & No In-App Switching (`ADR-0013`)**: Staff Web login requires `domainCode` (e.g., `DUWUNSTAR`), `email`, and `password`. There is no in-app workspace/tenant switching; staff accessing another tenant must sign out and authenticate explicitly against the other shop's Domain Code.
- **Customer-Only Mobile Auth (`ADR-0013`)**: Mobile login accepts normalized `phone` + `passcode` alongside build-configured `TENANT_CODE`, which the backend validates against `platform.tenants.domain_code` + `platform.tenant_databases` before routing. Staff tokens never authorize `/api/v1/portal/*`, and customer tokens fail closed (`403`) on all staff ERP endpoints.
- **Backend-Controlled DB Routing (`ADR-0012`)**: `TenantConnectionManager` validates `db_key` strictly against `/^[a-z][a-z0-9_]{1,63}$/` and resolves URLs exclusively from server environment/secret variables (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`), never client input.
- **Cross-Tenant `platform.users` Protection**: Tenant Admins **cannot** edit `email`, `password_hash`, or global `is_active` of an existing `platform.users` identity shared across tenants; staff onboarding adds users via signed email invitation acceptance and manages only that tenant's `tenant_memberships.status` (`ACTIVE`/`SUSPENDED`) and `membership_role_assignments`.
- **Tenant/Subscription Suspension**: `AuthGuard` verifies live tenant/membership/database status so `SUSPENDED` tenants or databases immediately reject in-flight `15m` JWTs (`403`).

### 2.2 Password, Passcode & Refresh Token Lifecycle

- Staff passwords, Customer Portal passcodes, and manager override PINs are hashed with **Argon2id**.
- **Customer Mobile Passcode Hardening (`OBD-05`)**: Customer passcodes must be at least 6 digits (no trivial sequential/repeated digits such as `000000` or `123456`), enforced with progressive account lockout (`5` consecutive failed attempts -> `15m` lock, escalating on repeated lockouts) plus strict per-IP and per-`(tenant_id, phone)` `@nestjs/throttler` rate limits.
- Access tokens expire in `15m` (`JWT_ACCESS_SECRET`).
- Refresh tokens (`7d`) are opaque high-entropy secrets stored as SHA-256 hashes (`platform.auth_refresh_tokens` for Staff/Platform; `business.customer_refresh_tokens` for Mobile Customer Portal) with **family rotation and reuse detection**.
- **Web vs Mobile Transport**:
  - **Web Admin ERP (`apps/web`)**: Uses `HttpOnly; Secure; SameSite=Lax` staff session cookie (`__Host-staff_rt`) plus explicit `x-csrf-token` double-submit header and `Origin` / `Sec-Fetch-Site` validation on state-changing cookie requests.
  - **Mobile (`apps/mobile` — Customer Portal only, `ADR-0013`)**: Uses `Authorization: Bearer` tokens + rotating refresh tokens stored in iOS Keychain / Android Keystore (`flutter_secure_storage`).

---

## 3. Authorization, Branch Scope & Discount Override Security

- **RBAC**: Permissions follow `<module>.<resource>.<action>`. `PermissionGuard` resolves tenant permissions from `membership_role_assignments` -> `role_permissions` -> `permissions`.
- **Branch Scope (`membership_role_assignments.branch_id`)**: When `branch_id` is non-null, staff access is restricted solely to records and POS/inventory mutations belonging to that branch (`403` otherwise); `null` grants access across all branches of the tenant.
- **Cumulative Discount Cap & Bound Manager Override**:
  - Server computes effective discount across both `actual_unit_price` reductions (`catalog_unit_price - actual_unit_price`) and `invoice_discounts`.
  - If effective discount exceeds `roles.max_discount_percent`, the cashier must supply an override approval issued by a manager possessing `sales.discount.override` inside the same tenant.
  - Approval tokens are **single-use** and cryptographically/DB-bound to `(tenantId, draftId, cartPayloadHash, approvedDiscountTotal, expiresAt)` so changing cart items/prices or replaying across invoices invalidates the override.

---

## 4. Database, API & Network Hardening

- **PostgreSQL Role Separation**:
  - `retail_erp_migrator`: Owns `platform` and `business` schemas; runs CI/CD Prisma migrations via `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` only.
  - `retail_erp_app`: `NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`; executes runtime queries via `PLATFORM_DATABASE_URL` and backend-resolved `BUSINESS_DB_URL_<KEY>`.
- **Least-Privilege `platform` & Append-Only Ledgers**:
  - `retail_erp_app` receives `SELECT` by default in `platform` plus targeted DML only on session/onboarding tables (`auth_refresh_tokens`, `platform_audit_logs` `INSERT` only).
  - `REVOKE UPDATE, DELETE` from `retail_erp_app` on `business.inventory_movements`, `business.loyalty_transactions`, `business.audit_logs`, and `platform.platform_audit_logs`.
  - PostgreSQL `BEFORE UPDATE OR DELETE` immutability triggers freeze finalized `invoices` commercial columns, `invoice_items`, `invoice_discounts`, `receipts`, `sales_returns`, `stock_adjustments`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices` (header/settled/void lock), `purchase_returns`, and `purchase_return_items`.
- **HTTP & Proxy Hardening**:
  - Configure `trust proxy` explicitly (`TRUST_PROXY_HOPS`) so `@nestjs/throttler` and `audit_logs.ip_address` cannot be spoofed via forged `X-Forwarded-For`.
  - Disable Swagger UI in production (`NODE_ENV !== "production"`), enforce explicit `CORS_ORIGIN` (rejecting wildcard `*` with `credentials: true`), enforce `helmet()`, and attach security headers (`X-Frame-Options: DENY`, `X-Content-Type-Options: nosniff`, `Referrer-Policy`) in `apps/web/next.config.ts`.
  - Strip sensitive fields (`password_hash`, `token_hash`, secrets) via a redaction allowlist before serializing `audit_logs.old_values`/`new_values`.

---

## 5. File Upload & Excel/CSV Import Security

- Presigned uploads use S3 **Presigned POST** policies locking `key` prefix (`tenants/<tenantId>/<purpose>/<uuid>.<ext>`), `Content-Type`, and `content-length-range` (`<= 10 MB`).
- `POST /api/v1/attachments/confirm` verifies object existence/size (`HeadObject`) and magic bytes, transitioning `file_attachments.status` from `PENDING` to `VERIFIED` and locking `purpose` (`IMPORT`, `EXPENSE`, `RECEIPT`, or `PRODUCT`).
- Downloads serve presigned GET URLs with forced `ResponseContentDisposition: attachment` and `X-Content-Type-Options: nosniff` (never inline SVG/HTML).
- Excel/CSV imports stream `.xlsx` / UTF-8 `.csv` up to `5,000` rows, abort on ZIP decompression ratios exceeding safe memory thresholds (XML bomb protection), reject macro-enabled `.xlsm`/`.xlsb` and XML formula cells (`<f>`), and neutralize leading formula characters (`=`, `+`, `-`, `@`, `\t`, `\r`) on import/export.

---

## 6. Verification & Compliance Gates

1. Automated CI `security.yml` blocks committed `.env*` files, private keys (`BEGIN .*PRIVATE KEY`), and `high`/`critical` npm vulnerabilities.
2. Integration tests execute against real PostgreSQL as `retail_erp_app` (`NOBYPASSRLS`) verifying fail-closed RLS, cross-tenant/cross-customer isolation, `CUSTOMER` write denial, immutability triggers, and `REVOKE UPDATE, DELETE` ledger protections.
3. `security-reviewer` signs off on all auth, RBAC, RLS, migration, upload, and financial ledger PRs.
