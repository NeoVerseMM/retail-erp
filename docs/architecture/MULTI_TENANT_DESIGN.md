# Multi-Tenant Design — Separate Platform DB, Shop DB Routing & PostgreSQL RLS

**Status:** Phase 5 Synchronized Baseline (`ADR-0003` + `ADR-0012` + `ADR-0015`)  
**Mandatory ADRs:** [ADR-0003](../adr/ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md) · [ADR-0012](../adr/ADR-0012-separate-platform-and-per-shop-business-databases.md)

---

## 1. Strategic Multi-Tenancy Model (`ADR-0012`)

Retail ERP SaaS isolates control-plane and shop operational data across **physically separated Platform and Business PostgreSQL databases per environment**:

- **Development**: `duwunstar_platform_dev` + `duwunstardev` (plus `_shadow` DBs for Prisma Migrate)
- **UAT**: `duwunstar_platform_uat` + `duwunstaruat`
- **Production**: `duwunstar_platform` + `duwunstar` (with dedicated Business DBs for future SaaS shops routed via backend-controlled `platform.tenant_databases.db_key` aliases resolving `BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`)
- Inside each database pair:
  - `platform` (**10 tables**, Platform DB, no tenant RLS): `tenants`, `tenant_databases`, `users`, `user_preferences`, `tenant_memberships`, `subscription_plans`, `subscriptions`, `platform_audit_logs`, `auth_refresh_tokens`, `staff_invitations`.
  - `business` (**52 tables**, Business DB, strict `tenant_id` + `FORCE ROW LEVEL SECURITY`): all shop operational tables including `supplier_products`, `goods_receipts`, `goods_receipt_items`, `supplier_invoices`, `purchase_returns`, `purchase_return_items`, `customer_user_preferences`, `customer_refresh_tokens`, `sale_items`, `idempotency_records`, and `import_batches`.

---

## 2. Defense-in-Depth Isolation Layers

1. **Layer 1 — Server-Side Identity Resolution**:
   - The backend **never trusts** any client-supplied `tenant_id`, `X-Tenant-Id`, or `customer_id` payload/header.
   - `AuthGuard` verifies the JWT signature and audience (`retail-erp:staff`, `retail-erp:portal`, or `retail-erp:platform`), queries `platform.tenants` / `platform.tenant_memberships` (via `PlatformUnitOfWorkPort`) or `business.customer_users` (via `UnitOfWork` using `actorType: 'AUTH_LOOKUP'` after resolving `tenant_id` from JWT/slug), confirms `ACTIVE`/`TRIAL` status, and builds a discriminated `TenantContext`.
2. **Layer 2 — Request-Scoped `AsyncLocalStorage` + `UnitOfWork`**:
   - Request execution binds `TenantContext` via Node `AsyncLocalStorage`.
   - Every `business` repository operation executes inside `UnitOfWork.runInTenantTransaction(ctx, work)` which opens a single PostgreSQL interactive transaction, sets transaction-local RLS GUCs, and passes an opaque `TenantTransactionToken` to repositories.
3. **Layer 3 — PostgreSQL `FORCE ROW LEVEL SECURITY` + `actor_type` Split + `NOBYPASSRLS`**:
   - Runtime application connections authenticate exclusively as `retail_erp_app` (`NOSUPERUSER NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS`).
   - Every table in `business` enforces `ENABLE ROW LEVEL SECURITY` and `FORCE ROW LEVEL SECURITY` with separate `PERMISSIVE` and `AS RESTRICTIVE` policies for `SELECT` vs `INSERT/UPDATE/DELETE` (see Section 5).
   - Queries run without `app.current_tenant_id` or `app.actor_type` fail **closed** (0 rows visible, writes rejected).
4. **Layer 4 — Composite Relational Keys**:
   - Parent tables in `business` expose `UNIQUE (tenant_id, id)` (and `UNIQUE (tenant_id, id, customer_id)` where child rows carry `customer_id`).
   - Child tables define composite foreign keys `FOREIGN KEY (tenant_id, parent_id) REFERENCES business.parent (tenant_id, id)` with `ON DELETE RESTRICT` (or PostgreSQL 15+ column-targeted `ON DELETE SET NULL (ref_id)` for nullable references), making cross-tenant or same-tenant cross-customer relational links physically impossible.

---

## 3. Request & Pre-Auth Execution Flow

```mermaid
sequenceDiagram
    participant Client as Web / Mobile Client
    participant Guard as NestJS Auth & Tenant Guard
    participant PlatUoW as PlatformUnitOfWorkPort
    participant ALS as AsyncLocalStorage Context
    participant UoW as Prisma UnitOfWork
    participant PG as PostgreSQL (retail_erp_app / NOBYPASSRLS)

    Client->>Guard: HTTP Request + Bearer JWT (or Portal Login Slug)
    Guard->>PlatUoW: Verify platform tenant status / staff membership
    PlatUoW->>PG: Read platform.tenants & tenant_memberships
    alt Portal Login or Portal Token Check
        Guard->>UoW: runInTenantTransaction({ actorType: 'AUTH_LOOKUP', tenantId })
        UoW->>PG: BEGIN + set_config(tenant_id, 'AUTH_LOOKUP', true)
        PG-->>Guard: Verified business.customer_users row (COMMIT)
    end
    Guard->>ALS: Store immutable discriminated TenantContext
    Guard->>UoW: runInTenantTransaction(ctx, work)
    UoW->>PG: BEGIN
    UoW->>PG: SELECT set_config('app.current_tenant_id', tenantId, true), set_config('app.actor_type', actorType, true), set_config('app.current_customer_id', customerId_or_empty, true)
    UoW->>PG: Repository queries + audit_logs insert on same tx/conn
    PG-->>UoW: Results strictly scoped by tenantId + actorType + customerId
    UoW->>PG: COMMIT (all is_local settings cleared automatically)
    UoW-->>Client: Serialized response
```

---

## 4. Transaction-Local Context & Connection Pooling Safety

- **Single Transaction per Unit of Work**: `UnitOfWork` opens one interactive `prisma.$transaction(async (tx) => { ... })`, sets `set_config(..., true)` on that connection, executes all reads, `SELECT ... FOR UPDATE` locks, domain writes, `idempotency_records`, and `audit_logs` within `tx`, and discards all transaction-local settings automatically upon `COMMIT` or `ROLLBACK`.
- **PgBouncer Transaction Pooling Safe**: Session-level `SET` without `LOCAL` / `set_config(..., true)` is forbidden.
- **No Unchecked Concurrent Queries on One Transaction**: Never run parallel `Promise.all` mutations on the same Prisma interactive transaction handle; execute repository steps sequentially inside the transaction.

---

## 5. Exact RLS Policy Architecture (`business.*`)

Every table in `business.*` enables and forces RLS using one of three explicit patterns:

### Pattern A — Internal Staff / System Tables (Default for ~32 Tables)

Applies to `branches`, `roles`, `permissions`, `role_permissions`, `membership_role_assignments`, `categories`, `brands`, `units`, `products`, `product_unit_conversions`, `inventory`, `inventory_movements`, `stock_adjustments`, `suppliers`, `purchases`, `purchase_items`, `purchase_payments`, `sales`, `sale_items`, `sales_returns`, `sales_return_items`, `expenses`, `expense_categories`, `loyalty_programs`, `loyalty_rules`, `audit_logs`, `settings`, `number_sequences`, `file_attachments`, `idempotency_records`, `import_batches`, `customer_credits`:

```sql
CREATE POLICY staff_tenant_isolation ON business.<table>
  FOR ALL
  USING (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  )
  WITH CHECK (
    tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid
    AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')
  );
```

`CUSTOMER` and `AUTH_LOOKUP` actors receive **zero rows** and cannot write to any internal table.

### Pattern B — Portal Credential & Refresh Tables (`customer_users`, `customer_refresh_tokens`)

- `FOR SELECT`: allows `tenant_id = ...` when `app.actor_type IN ('STAFF', 'SYSTEM', 'AUTH_LOOKUP')` (or `CUSTOMER` matching own `id`/`customer_user_id` for session refresh checks).
- `FOR INSERT, UPDATE, DELETE`: requires `STAFF` or `SYSTEM` (plus `AUTH_LOOKUP` on `customer_users` failed-login counter/lockout updates and `CUSTOMER` refresh token rotation via scoped auth service).

### Pattern C — Portal-Readable Customer Commercial Tables (`SELECT` Only for `CUSTOMER`)

Applies to `customers`, `invoices`, `invoice_items`, `invoice_discounts`, `payments`, `payment_allocations`, `receipts`, `loyalty_accounts`, `loyalty_transactions`:

1. **Permissive base tenant isolation** (required so restrictive policies have a base grant to intersect):
   ```sql
   CREATE POLICY base_tenant_select ON business.<table_name>
     FOR SELECT
     USING (tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid);

   CREATE POLICY staff_write_isolation ON business.<table_name>
     FOR INSERT, UPDATE, DELETE -- split per command in migration SQL
   ```
   _(Written as separate `FOR INSERT`, `FOR UPDATE`, `FOR DELETE` policies requiring `tenant_id = ... AND app.actor_type IN ('STAFF', 'SYSTEM')`.)_
2. **Restrictive customer ownership policy (`FOR SELECT`)**:
   - On `business.customers`: checks `id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid` when `app.actor_type = 'CUSTOMER'`.
   - On `business.invoices`, `payments`, `payment_allocations`, `receipts`, `loyalty_accounts`, `loyalty_transactions`: checks `customer_id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid` when `app.actor_type = 'CUSTOMER'`.
   - On `business.invoice_items` and `business.invoice_discounts`: checks `EXISTS (SELECT 1 FROM business.invoices i WHERE i.tenant_id = tenant_id AND i.id = invoice_id AND i.customer_id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid)` when `app.actor_type = 'CUSTOMER'`.

---

## 6. Background Jobs & Platform Admin Access

- **Background Workers**: Scheduled jobs read `ACTIVE` tenant IDs from `platform.tenants` via `PlatformUnitOfWorkPort`, then process each tenant inside an isolated `UnitOfWork.runInTenantTransaction({ tenantId, actorType: 'SYSTEM', ... })`.
- **Platform Admin Support**: Platform Super-Admins manage `platform.*` via `retail-erp:platform` JWTs. Every cross-tenant administrative action is logged in `platform.platform_audit_logs`, and `retail_erp_app` never disables RLS.
