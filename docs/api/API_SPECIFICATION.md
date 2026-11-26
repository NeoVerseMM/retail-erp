# API Specification — Retail ERP SaaS (`/api/v1`)

**Status:** Phase 4 Baseline (`ADR-0015`)  
**Contract Source of Truth:** [packages/api-contracts/openapi/openapi.v1.yaml](../../packages/api-contracts/openapi/openapi.v1.yaml)

---

## 1. Core API Conventions

- **Protocol & Base Prefix**: REST over HTTPS JSON under `/api/v1`.
- **OpenAPI 3.1**: Auto-generated from NestJS `@nestjs/swagger` DTO decorators (`DocumentBuilder.setOpenAPIVersion("3.1.0")`); exported via `openapi:export` to `packages/api-contracts/openapi/openapi.v1.yaml` and compiled into `@retail-erp/api-contracts` (`openapi-typescript`) and `@retail-erp/api-client` (`openapi-fetch`).
- **Decimals as Strings (`ADR-0014`)**: All monetary amounts, prices, unit costs, stock quantities, unit conversion factors, and loyalty values are serialized in JSON as fixed-point decimal strings (never IEEE-754 floats):
  - **Money & Prices (`NUMERIC(18, 2)`)**: 2 decimal places (`"1250.50"`, default tenant `currency_scale = 2`).
  - **Quantities & UOM Conversion Factors (`NUMERIC(18, 1)`)**: 1 decimal place (`"2.5"`, default `quantity_scale = 1`).
  - **Internal WAC / Cost & Loyalty Points/Ratios (`NUMERIC(18, 4)`)**: 4 decimal places (`"650.0000"`).
  - **Percentages (`NUMERIC(5, 2)`)**: 2 decimal places (`"5.00"`).
  - **Strict Input Validation**: Request payloads exceeding the field's maximum decimal scale (`>2dp` for money/prices/percentages, `>1dp` for quantities/UOM conversion factors, `>4dp` for WAC/loyalty) are rejected with `400 Bad Request` rather than silently rounded.
- **No Client Tenant Spoofing**: Endpoints never accept an authoritative `X-Tenant-Id` header (ignored if present) or `tenantId` body override (`ValidationPipe` `forbidNonWhitelisted: true` rejects unexpected `tenantId` body fields with `400`).

---

## 2. Standard Request Headers, Auth & Envelopes

### 2.1 Headers & Cookie Transport

- `Authorization: Bearer <access_token>` (Mobile / API callers) or `HttpOnly; Secure; SameSite=Lax` Web cookies + `x-csrf-token` on mutating requests.
- `x-request-id`: Correlation UUID propagated into logs, responses, and `audit_logs`.
- `Idempotency-Key`: **Required** on all critical financial/inventory mutations backed by `business.idempotency_records` (returning replayed response on identical payload hash, or `409 Conflict` on altered payload):
  - `POST /api/v1/sales/checkout`
  - `POST /api/v1/invoices/:id/finalize`
  - `POST /api/v1/invoices/historical`
  - `POST /api/v1/invoices/:id/void`
  - `POST /api/v1/payments`
  - `POST /api/v1/payments/:id/allocate`
  - `POST /api/v1/sales-returns`
  - `POST /api/v1/stock-adjustments`
  - `POST /api/v1/purchases/:id/receive`
  - `POST /api/v1/purchases/:id/invoices`
  - `POST /api/v1/purchases/:id/payments`
  - `POST /api/v1/purchases/:id/returns`
  - `POST /api/v1/loyalty/adjustments`
  - `POST /api/v1/imports/excel/commit`

### 2.2 Paginated Collection Response

```json
{
  "data": [],
  "meta": {
    "page": 1,
    "limit": 20,
    "totalItems": 142,
    "totalPages": 8,
    "hasNextPage": true,
    "hasPreviousPage": false
  }
}
```

Query convention: `?page=1&limit=20&search=...&sortBy=createdAt&sortOrder=desc` (`limit` capped at `100`; `sortBy` strictly allowlisted per resource).

### 2.3 Uniform Error Envelope (`ApiErrorEnvelope`)

```json
{
  "statusCode": 422,
  "code": "INSUFFICIENT_STOCK",
  "message": "Available stock (15.0000 meter) is less than requested (20.0000 meter).",
  "requestId": "5d29c640-...",
  "timestamp": "2026-11-19T16:00:00.000Z",
  "path": "/api/v1/sales/checkout",
  "details": [{ "field": "items[0].quantity", "message": "Exceeds on-hand quantity" }]
}
```

### 2.4 HTTP Status Code Policy

- `200 OK` / `201 Created` / `204 No Content`
- `400 Bad Request` (DTO / unknown property validation error)
- `401 Unauthorized` (missing, expired, or invalid token)
- `403 Forbidden` (wrong token audience, missing RBAC permission, branch mismatch, discount override required, suspended tenant)
- `404 Not Found` (also returned for cross-tenant / cross-customer ID lookups)
- `409 Conflict` (idempotency payload mismatch, duplicate SKU, concurrent lock conflict, editing finalized invoice)
- `422 Unprocessable Entity` (insufficient stock, allocation sum mismatch, decimal disallowed on `piece`)
- `429 Too Many Requests` (rate-limit exceeded)
- `503 Service Unavailable` (DB readiness check failed)

---

## 3. Endpoint Catalog

### 3.1 System & Authentication

| Method & Path                                            | Surface                   | Description                                                                                                                                                                                                                                                                                                                                                                                                              |
| :------------------------------------------------------- | :------------------------ | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/health`                                     | Public                    | Liveness probe.                                                                                                                                                                                                                                                                                                                                                                                                          |
| `GET /api/v1/health/ready`                               | Public                    | Readiness probe verifying PostgreSQL connectivity (`SELECT 1`).                                                                                                                                                                                                                                                                                                                                                          |
| `POST /api/v1/auth/staff/login`                          | Staff / Platform          | Domain Code (`domainCode`, required for Staff/Admin ERP surfaces) + email + password login. Validates active tenant in Platform DB (rejecting unknown or non-member `domainCode` with uniform `401 INVALID_CREDENTIALS`, and valid members of suspended/archived tenants with `403 TENANT_SUSPENDED` / `403 TENANT_ARCHIVED`), scopes `memberships` to the authenticated tenant, and resolves `tenant_databases.db_key`. |
| `GET /api/v1/auth/staff/memberships`                     | Staff                     | Returns the active tenant membership scoped to the authenticated staff session's tenant (including `tenantDomainCode` and `tenantNameSecondary`).                                                                                                                                                                                                                                                                        |
| `POST /api/v1/auth/portal/login`                         | Mobile Portal             | Build-configured Tenant Code (`tenantCode`) + normalized `phone` + `passcode` login; validates active tenant via `platform.tenants.domain_code` and issues `retail-erp:portal` Bearer token + `customer_refresh_tokens` + `portalPreferences`.                                                                                                                                                                           |
| `GET /api/v1/auth/me`                                    | Staff / Portal / Platform | Current authenticated principal, tenant metadata (`domainCode`, `nameSecondary`), scoped membership (`ADR-0013`), permissions, and hydrated `preferences` / `portalPreferences`.                                                                                                                                                                                                                                         |
| `POST /api/v1/auth/refresh`                              | Staff / Portal            | Rotates refresh token family; revokes family on reuse detection and re-hydrates workspace metadata + preferences.                                                                                                                                                                                                                                                                                                        |
| `POST /api/v1/auth/logout`                               | Staff / Portal            | Revokes active refresh token family (and clears auth cookies).                                                                                                                                                                                                                                                                                                                                                           |
| `GET/PATCH /api/v1/users/me/preferences`                 | Staff / Platform          | Reads or updates authenticated staff personal UX preferences (`navigationLayout`, `themeMode`, `locale`, `tableDensity`, `sidebarCollapsed`) stored in `platform.user_preferences`.                                                                                                                                                                                                                                      |
| `POST /api/v1/auth/password/forgot`, `/reset`, `/change` | Staff / Portal            | Authenticated password change and token-verified password reset flows.                                                                                                                                                                                                                                                                                                                                                   |

### 3.2 Platform Admin (`/api/v1/platform/*`, `retail-erp:platform` + MFA)

- `GET/POST /api/v1/platform/tenants`, `GET /api/v1/platform/tenants/:id`, `PATCH /api/v1/platform/tenants/:id/status`
- `GET/POST/PATCH /api/v1/platform/plans`, `PUT /api/v1/platform/tenants/:id/subscription`
- `GET /api/v1/platform/audit-logs`

### 3.3 Staff ERP Core (`/api/v1/*`, `retail-erp:staff` + RBAC)

- **Identity & Settings**: `/branches` (`GET/POST /branches`, `GET/PATCH/DELETE /branches/:id`), `/users` (invite/membership status), `/users/me/preferences`, `/roles`, `/permissions`, `/settings`, `/number-sequences`, `/audit-logs`
- **Catalog & Units (Bilingual `nameSecondary` + Myanmar Unicode Search)**: `/categories`, `/brands`, `/units`, `/products` (supports optional `attachmentId` with `AttachmentPurpose.PRODUCT`), `/products/:id/unit-conversions`, `GET /products/:id/suppliers`
- **Inventory**: `/inventory`, `/inventory/movements` (includes `PURCHASE_RETURN`), `/stock-adjustments`
- **Procurement**: `/suppliers` (bilingual `nameSecondary`), `GET/POST /suppliers/:id/products`, `PATCH/DELETE /suppliers/:id/products/:productId`, `/purchases`, `POST /purchases/:id/receive` (partial/full GRN creation), `GET /purchases/:id/goods-receipts`, `/goods-receipts`, `POST /purchases/:id/invoices`, `/supplier-invoices`, `POST /supplier-invoices/:id/void`, `POST /purchases/:id/cancel`, `POST /purchases/:id/payments` (optional `supplierInvoiceId`), `GET/POST /purchases/:id/returns`
- **Customers & Sales/POS**:
  - `/customers` (bilingual `nameSecondary`), `POST/PATCH/DELETE /customers/:id/portal-access`
  - `/sales`, `PATCH /sales/:id`, `POST /sales/calculate` (authoritative server preview with `"Name / Secondary"` snapshots), `POST /sales/checkout`, `POST /sales/:id/void`, `POST /sales/discount-overrides`
- **Invoices, Payments, Receipts & Returns**:
  - `GET /invoices`, `GET /invoices/:id`, `POST /invoices/:id/finalize`, `POST /invoices/:id/void`, `POST /invoices/historical`
  - `GET/POST /payments`, `POST /payments/:id/allocate`, `POST /payments/:id/reverse`, `GET /customers/:id/credits`
  - `GET /receipts`, `GET /receipts/:id`, `GET/POST /sales-returns`, `GET /sales-returns/:id`
- **Cash Drawers, Cashier Sessions & Daily Closing (Simple Cash Count Only)**:
  - `GET/POST /cash/drawers`, `PATCH /cash/drawers/:id` (with `defaultOpeningFloat`); legacy `/cash/denominations` endpoints removed from active workflow
  - `GET /cashier-sessions/current` (returns active session, blind pending handover metadata, and carry-forward `openingFloatSuggestion` from `PREVIOUS_DESIGNATED_FLOAT` or `DRAWER_DEFAULT`), `GET /cashier-sessions`, `GET /cashier-sessions/:id/summary` (includes full `cashBreakdown`)
  - `POST /cashier-sessions/open` (`openingFloatAmount`, optional `openingNote`, `floatOverrideReason` + optional `overrideApprovalToken` for non-managers, and `handoverFromSessionId`/`handoverNote`), `POST /cashier-sessions/:id/cash-movements`, `POST /cashier-sessions/:id/close` (`actualClosingCash`, `closeReason`, optional `varianceReason`, `closingNote`, and `END_OF_DAY` `designatedNextFloat`), `POST /cashier-sessions/:id/review` (`decision: APPROVED | REJECTED`, `notes`), `POST /cashier-sessions/:id/closing-corrections` (`actualClosingCash`, `reason`)
  - `GET /daily-closings/preview` (includes `rejectedSessionCount` & `managerReviewStatus`), `GET/POST /daily-closings/confirm`, `GET /daily-closings`, `GET /daily-closings/:id`, `POST /daily-closings/:id/reopen`
- **Loyalty & Expenses**: `/loyalty/program`, `/loyalty/rules`, `/loyalty/accounts/:customerId`, `POST /loyalty/adjustments`, `/expense-categories` (bilingual `nameSecondary`), `/expenses`
- **Attachments, Imports & Reports**:
  - `POST /attachments/presign`, `POST /attachments/confirm`, `GET /attachments/:id/download`
  - `POST /imports/excel/preview`, `POST /imports/excel/commit`, `GET /imports/excel/:batchId` (accepts optional `name_secondary` / `burmese_name` / `secondary_name` columns on `PRODUCTS` & `CUSTOMERS`)
  - `GET /reports/dashboard` (executive & operational KPIs, daily trend series, payment mix, top products, low-stock alerts, recent invoices), `GET /reports/sales-summary`, `GET /reports/inventory-valuation`, `GET /reports/ar-aging`, `GET /reports/ap-aging`, `GET /reports/expenses`, `GET /reports/loyalty`

### 3.4 Customer Portal (`/api/v1/portal/*`, `retail-erp:portal` + dual RLS)

| Method & Path                         | Description                                                                                                                 |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/portal/me`               | Authenticated customer profile (`nameSecondary`), tenant metadata (`tenantNameSecondary`), open AR balance & `preferences`. |
| `PATCH /api/v1/portal/me/preferences` | Updates authenticated customer portal `themeMode` (`LIGHT`/`DARK`/`SYSTEM`) and `locale` (`EN`/`MY`) inside customer RLS.   |
| `GET /api/v1/portal/invoices`         | Paginated invoice history (including historical migrated invoices) for authenticated customer only.                         |
| `GET /api/v1/portal/invoices/:id`     | Invoice details, items & discounts for authenticated customer only.                                                         |
| `GET /api/v1/portal/receipts`         | Payment receipts list for authenticated customer only.                                                                      |
| `GET /api/v1/portal/receipts/:id`     | Receipt details & allocated invoice breakdown.                                                                              |
| `GET /api/v1/portal/loyalty`          | Current loyalty balance & immutable ledger history.                                                                         |
