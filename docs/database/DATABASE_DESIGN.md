# Database Design — Retail ERP SaaS

**Status:** Stage 5 Remediated Baseline  
**Database Engine:** PostgreSQL 15+ / 16 (Prisma 7.10.1 with `@prisma/adapter-pg`, `prisma.config.ts`, `dotenv/config`)  
**Related Docs:** [Multi-Tenant Design](../architecture/MULTI_TENANT_DESIGN.md) · [ERD](./ERD.md) · [ADR-0003](../adr/ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md) · [ADR-0004](../adr/ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md)

---

## 1. Schema Organization & Environment Isolation

Each environment runs **one isolated PostgreSQL database** (`retail_erp_dev`, `retail_erp_staging`, `retail_erp_prod`, plus `retail_erp_shadow` for local `prisma migrate dev`) partitioned into two logical schemas:

1. **`platform` schema (7 tables)**: SaaS control-plane tables (`tenants`, `users`, `tenant_memberships`, `subscription_plans`, `subscriptions`, `platform_audit_logs`, `auth_refresh_tokens`). **Does not carry tenant RLS.**
2. **`business` schema (43 tables)**: All tenant-owned operational tables (37 core entities plus `membership_role_assignments`, `sale_items`, `idempotency_records`, `import_batches`, `customer_refresh_tokens`, `customer_credits`, `loyalty_point_lots`). **Every table in `business` MUST carry `tenant_id UUID NOT NULL`**, leading `tenant_id` indexes, `UNIQUE (tenant_id, id)`, composite foreign keys `(tenant_id, ref_id)`, and `FORCE ROW LEVEL SECURITY`.

---

## 2. Precision, Keying & Constraint Standards

| Convention                          | Rule                                                                                                                                                                                                                                                                                                                    |
| :---------------------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Primary Keys**                    | `id UUID PRIMARY KEY` generated as **UUIDv7** (application-generated; SQL `uuidv7()` helper provided for seed scripts).                                                                                                                                                                                                 |
| **Monetary, Qty & Factor Columns**  | `NUMERIC(18, 4)` — never `FLOAT`, `REAL`, or `DOUBLE PRECISION`.                                                                                                                                                                                                                                                        |
| **Percentage Columns**              | `NUMERIC(5, 2)` strictly for percentage thresholds/rates (`max_discount_percent`, `tax_rate`, `max_redeem_percent`) with `CHECK (val >= 0 AND val <= 100)`.                                                                                                                                                             |
| **Timestamps & Archiving**          | `TIMESTAMPTZ` UTC (`created_at`, `updated_at`, optional `archived_at` on masters, plus domain dates such as `issued_at`).                                                                                                                                                                                               |
| **Composite FKs & Nullable Safety** | Child tables enforce `FOREIGN KEY (tenant_id, parent_id) REFERENCES business.parent (tenant_id, id) ON DELETE RESTRICT`. Nullable composite FKs use PostgreSQL 15+ `ON DELETE SET NULL (ref_id)` or `ON DELETE RESTRICT`. Where parent ownership includes `customer_id` or `branch_id`, include it in the composite FK. |
| **Nullable Uniques**                | Nullable unique keys (`number_sequences.branch_id`, `membership_role_assignments.branch_id`) enforce `UNIQUE NULLS NOT DISTINCT`.                                                                                                                                                                                       |
| **Normalized Emails**               | Store emails lowercase via `CHECK (email = LOWER(email))` without requiring superuser `citext` extension.                                                                                                                                                                                                               |
| **Actor Columns (`*_by_id`)**       | Staff actor columns (`created_by_id`, `approved_by_id`, etc.) store `platform.users.id` (verified active member of `tenant_id` via application service; polymorphic `audit_logs` stores `actor_type` + `actor_id`).                                                                                                     |
| **Index Leading Column**            | Every B-tree and unique index on a `business` table leads with `tenant_id` (plus `pg_trgm` GIN indexes for fast product/customer search).                                                                                                                                                                               |

---

## 3. Platform Schema Tables (`platform.*` — 7 Tables)

| Table                 | Key Columns                                                                                                                                                                                           | Purpose & Constraints                                                                             |
| :-------------------- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------ |
| `tenants`             | `id`, `slug` (UNIQUE), `name`, `status` (`TRIAL\|ACTIVE\|PAST_DUE\|SUSPENDED`), `default_currency` (default `'MMK'`), `currency_scale SMALLINT` (default `0`), `timezone`, `created_at`, `updated_at` | Master SaaS tenant directory.                                                                     |
| `users`               | `id`, `email` (UNIQUE lowercase), `password_hash` (`argon2id`), `full_name`, `phone`, `platform_role` (`NONE\|SUPER_ADMIN`), `mfa_secret_enc` (nullable), `is_active`, `created_at`, `updated_at`     | Global staff/platform identity. Tenant admins cannot mutate shared user credentials cross-tenant. |
| `tenant_memberships`  | `id`, `tenant_id` (FK -> `tenants`), `user_id` (FK -> `users`), `is_owner`, `status` (`INVITED\|ACTIVE\|SUSPENDED`), `created_at`, `updated_at`                                                       | `UNIQUE (tenant_id, id)` and `UNIQUE (tenant_id, user_id)`.                                       |
| `subscription_plans`  | `id`, `code` (UNIQUE), `name`, `monthly_price NUMERIC(18,4)`, `max_branches`, `max_users`, `is_active`, `created_at`, `updated_at`                                                                    | Configurable SaaS pricing tiers.                                                                  |
| `subscriptions`       | `id`, `tenant_id`, `plan_id`, `status` (`TRIAL\|ACTIVE\|PAST_DUE\|SUSPENDED\|CANCELLED`), `starts_at`, `ends_at`, `created_at`, `updated_at`                                                          | Partial unique index ensuring at most one active/trial/past-due subscription per tenant.          |
| `platform_audit_logs` | `id`, `actor_user_id`, `target_tenant_id`, `action`, `metadata JSONB`, `request_id`, `created_at`                                                                                                     | Append-only audit trail (`INSERT`-only for `retail_erp_app`; `UPDATE`/`DELETE` revoked).          |
| `auth_refresh_tokens` | `id`, `user_id`, `tenant_id` (nullable pre-switch), `actor_audience` (`STAFF\|PLATFORM`), `token_family_id`, `token_hash` (UNIQUE), `expires_at`, `revoked_at`, `replaced_by_id`, `created_at`        | Staff/Platform rotating refresh tokens with reuse family revocation.                              |

---

## 4. Business Schema Tables (`business.*` — 43 Tables)

### 4.1 Organization & Tenant RBAC (5 Tables)

- **`branches`**: `id`, `tenant_id`, `code`, `name`, `address`, `phone`, `is_default`, `is_active`, `archived_at`, `created_at`, `updated_at`. Partial unique `(tenant_id) WHERE is_default = true`; `UNIQUE (tenant_id, code)`.
- **`roles`**: `id`, `tenant_id`, `name`, `description`, `max_discount_percent NUMERIC(5,2)`, `is_system`, `created_at`, `updated_at`. `CHECK (max_discount_percent BETWEEN 0 AND 100)`.
- **`permissions`**: `id`, `tenant_id`, `code`, `module`, `description`, `created_at`. `UNIQUE (tenant_id, code)`. Seeded per tenant & backfilled on module releases.
- **`role_permissions`**: `id`, `tenant_id`, `role_id`, `permission_id`, `created_at`. Composite FKs to `roles` & `permissions`.
- **`membership_role_assignments`**: `id`, `tenant_id`, `membership_id`, `role_id`, `branch_id` (nullable), `created_at`. `UNIQUE NULLS NOT DISTINCT (tenant_id, membership_id, role_id, branch_id)`.

### 4.2 Catalog, Units & Inventory (8 Tables)

- **`categories`**: `id`, `tenant_id`, `parent_id` (nullable self-FK `ON DELETE RESTRICT`), `name`, `is_active`, `archived_at`, `created_at`, `updated_at`.
- **`brands`**: `id`, `tenant_id`, `name`, `is_active`, `archived_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, name)`.
- **`units`**: `id`, `tenant_id`, `code`, `name`, `allows_decimal BOOLEAN`, `created_at`, `updated_at`. `UNIQUE (tenant_id, code)`.
- **`products`**: `id`, `tenant_id`, `sku`, `barcode`, `name`, `category_id`, `brand_id`, `base_unit_id`, `default_selling_price NUMERIC(18,4)`, `average_cost NUMERIC(18,4)`, `tax_rate NUMERIC(5,2)`, `is_tax_exempt BOOLEAN`, `reorder_level NUMERIC(18,4)`, `is_active`, `archived_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, sku)`, partial `UNIQUE (tenant_id, barcode) WHERE barcode IS NOT NULL`, `CHECK (default_selling_price >= 0 AND average_cost >= 0)`.
- **`product_unit_conversions`**: `id`, `tenant_id`, `product_id`, `unit_id`, `factor_to_base NUMERIC(18,4)`, `default_unit_price NUMERIC(18,4)`, `is_default_sale_unit`, `is_default_purchase_unit`, `created_at`, `updated_at`. `CHECK (factor_to_base > 0)`.
- **`inventory`**: `id`, `tenant_id`, `branch_id`, `product_id`, `quantity_on_hand NUMERIC(18,4)`, `reserved_quantity NUMERIC(18,4)`, `updated_at`. `UNIQUE (tenant_id, branch_id, product_id)`, `CHECK (reserved_quantity >= 0)`. Locked via `SELECT ... FOR UPDATE`.
- **`inventory_movements`**: `id`, `tenant_id`, `branch_id`, `product_id`, `movement_type` (`PURCHASE_IN|SALE_OUT|RETURN_IN|ADJUSTMENT|OPENING_BALANCE|TRANSFER_OUT|TRANSFER_IN`), `quantity_delta NUMERIC(18,4)`, `balance_after NUMERIC(18,4)`, `unit_cost NUMERIC(18,4)`, `reference_type`, `reference_id`, `actor_id`, `created_at`. **Append-only (`UPDATE`/`DELETE` revoked).**
- **`stock_adjustments`**: `id`, `tenant_id`, `branch_id`, `product_id`, `adjustment_number`, `reason_code` (`DAMAGE|SHRINKAGE|COUNT_CORRECTION|OPENING`), `quantity_delta NUMERIC(18,4)`, `unit_cost NUMERIC(18,4)` (nullable; required when `quantity_delta > 0`), `notes`, `approved_by_id`, `created_by_id`, `created_at`. `CHECK (quantity_delta <> 0)`. Trigger-immutable after creation.

### 4.3 Procurement & Suppliers (4 Tables)

- **`suppliers`**: `id`, `tenant_id`, `code`, `name`, `phone`, `email`, `address`, `payment_terms_days INT`, `is_active`, `archived_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, code)`.
- **`purchases`**: `id`, `tenant_id`, `branch_id`, `supplier_id`, `purchase_number`, `status` (`DRAFT|PARTIALLY_RECEIVED|RECEIVED|CANCELLED`), `purchased_at`, `due_at`, `received_at`, `received_by_id`, `subtotal NUMERIC(18,4)`, `discount_amount NUMERIC(18,4)`, `tax_total NUMERIC(18,4)`, `total_amount NUMERIC(18,4)`, `paid_amount NUMERIC(18,4)`, `outstanding_amount NUMERIC(18,4)`, `created_by_id`, `created_at`, `updated_at`. `CHECK (total_amount >= 0 AND paid_amount >= 0 AND outstanding_amount >= 0 AND paid_amount <= total_amount)`.
- **`purchase_items`**: `id`, `tenant_id`, `purchase_id`, `product_id`, `unit_id`, `ordered_quantity NUMERIC(18,4)`, `received_quantity NUMERIC(18,4)`, `conversion_factor NUMERIC(18,4)`, `base_quantity NUMERIC(18,4)`, `unit_cost NUMERIC(18,4)`, `tax_amount NUMERIC(18,4)`, `line_total NUMERIC(18,4)`. `CHECK (ordered_quantity > 0 AND received_quantity >= 0 AND unit_cost >= 0)`.
- **`purchase_payments`**: `id`, `tenant_id`, `purchase_id`, `supplier_id`, `payment_method`, `amount NUMERIC(18,4)`, `paid_at`, `reference_no`, `idempotency_key`, `created_by_id`, `created_at`. `CHECK (amount > 0)`.

### 4.4 Customers, Portal Auth, Sales, Invoices, Payments, Receipts & Returns (14 Tables)

- **`customers`**: `id`, `tenant_id`, `code`, `name`, `phone`, `email`, `address`, `credit_limit NUMERIC(18,4)`, `is_walk_in`, `is_active`, `archived_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, code)`, partial `UNIQUE (tenant_id) WHERE is_walk_in = true`.
- **`customer_users`**: `id`, `tenant_id`, `customer_id`, `phone` (normalized NOT NULL), `email` (lowercase optional), `passcode_hash` (`argon2id`), `is_active`, `failed_login_attempts INT`, `locked_until`, `last_login_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, phone)` & partial `UNIQUE (tenant_id, email) WHERE email IS NOT NULL`. Composite FK `(tenant_id, customer_id)` -> `customers`. Supports Mobile Phone + Passcode login (`OBD-05`).
- **`customer_refresh_tokens`**: `id`, `tenant_id`, `customer_user_id`, `token_family_id`, `token_hash` (UNIQUE), `expires_at`, `revoked_at`, `replaced_by_id`, `created_at`. Composite FK `(tenant_id, customer_user_id)` -> `customer_users`.
- **`sales`**: `id`, `tenant_id`, `branch_id`, `customer_id`, `sale_number`, `channel` (`POS|BACKOFFICE`), `status` (`DRAFT|COMPLETED|VOIDED`), `sold_at`, `cashier_id`, `idempotency_key`, `created_at`, `updated_at`.
- **`sale_items`**: `id`, `tenant_id`, `sale_id`, `product_id`, `unit_id`, `quantity NUMERIC(18,4)`, `conversion_factor NUMERIC(18,4)`, `catalog_unit_price NUMERIC(18,4)`, `actual_unit_price NUMERIC(18,4)`, `line_total NUMERIC(18,4)`, `created_at`, `updated_at`. Supports parked/draft POS carts prior to invoice finalization.
- **`invoices`**: `id`, `tenant_id`, `branch_id`, `customer_id`, `sale_id` (nullable), `invoice_number` (nullable while `DRAFT`, assigned on `FINALIZED`), `original_invoice_number` (nullable), `source_type` (`LIVE_SALE|HISTORICAL_MANUAL|HISTORICAL_IMPORT`), `status` (`DRAFT|FINALIZED|MIGRATED|VOIDED`), `issued_at`, `due_at`, `subtotal NUMERIC(18,4)`, `discount_total NUMERIC(18,4)`, `tax_total NUMERIC(18,4)`, `grand_total NUMERIC(18,4)`, `paid_total NUMERIC(18,4)`, `outstanding_amount NUMERIC(18,4)`, `import_batch_id`, `import_source`, `imported_by_id`, `attachment_id`, `version INT`, `created_at`, `updated_at`. Partial `UNIQUE (tenant_id, invoice_number) WHERE invoice_number IS NOT NULL`, partial `UNIQUE (tenant_id, sale_id) WHERE sale_id IS NOT NULL`, partial `UNIQUE (tenant_id, original_invoice_number) WHERE original_invoice_number IS NOT NULL`, `UNIQUE (tenant_id, id, customer_id)`, `CHECK (grand_total >= 0 AND paid_total >= 0 AND outstanding_amount >= 0 AND paid_total <= grand_total)`. Trigger-frozen once `FINALIZED`/`MIGRATED` (except `paid_total`, `outstanding_amount`, `VOIDED`).
- **`invoice_items`**: `id`, `tenant_id`, `invoice_id`, `product_id` (nullable for legacy unmapped historical items), `description_snapshot`, `unit_id`, `quantity NUMERIC(18,4)`, `conversion_factor NUMERIC(18,4)`, `base_quantity NUMERIC(18,4)`, `catalog_unit_price NUMERIC(18,4)`, `actual_unit_price NUMERIC(18,4)`, `tax_rate NUMERIC(5,2)`, `tax_amount NUMERIC(18,4)`, `line_total NUMERIC(18,4)`, `price_override_approved_by_id` (nullable). `CHECK (quantity > 0 AND catalog_unit_price >= 0 AND actual_unit_price >= 0)`.
- **`invoice_discounts`**: `id`, `tenant_id`, `invoice_id`, `discount_type` (`FIXED|PERCENTAGE`), `discount_value NUMERIC(18,4)`, `computed_amount NUMERIC(18,4)`, `reason`, `applied_by_id`, `approved_by_id`, `created_at`. `CHECK (discount_value >= 0 AND computed_amount >= 0)`.
- **`payments`**: `id`, `tenant_id`, `branch_id`, `customer_id`, `payment_number`, `payment_method` (`CASH|BANK_TRANSFER|CARD|CREDIT_NOTE|LOYALTY|OTHER`), `amount NUMERIC(18,4)`, `unallocated_amount NUMERIC(18,4)`, `paid_at`, `reference_no`, `idempotency_key`, `created_by_id`, `created_at`, `updated_at`. `UNIQUE (tenant_id, id, customer_id)`, `CHECK (amount > 0 AND unallocated_amount >= 0 AND unallocated_amount <= amount)`.
- **`payment_allocations`**: `id`, `tenant_id`, `payment_id`, `invoice_id`, `customer_id`, `allocated_amount NUMERIC(18,4)`, `created_at`. Composite FKs `(tenant_id, payment_id, customer_id)` -> `payments` AND `(tenant_id, invoice_id, customer_id)` -> `invoices`, guaranteeing same-tenant AND same-customer allocation integrity. `CHECK (allocated_amount > 0)`.
- **`receipts`**: `id`, `tenant_id`, `payment_id`, `customer_id`, `receipt_number`, `issued_at`, `amount NUMERIC(18,4)`, `notes`, `issued_by_id`, `created_at`. Composite FK `(tenant_id, payment_id, customer_id)` -> `payments`. Trigger-immutable.
- **`sales_returns`**: `id`, `tenant_id`, `branch_id`, `invoice_id`, `customer_id`, `return_number`, `reason`, `total_refund_amount NUMERIC(18,4)`, `settlement_type` (`CASH_REFUND|CREDIT_NOTE`), `idempotency_key`, `created_by_id`, `created_at`. Composite FK `(tenant_id, invoice_id, customer_id)` -> `invoices`. Trigger-immutable.
- **`sales_return_items`**: `id`, `tenant_id`, `sales_return_id`, `invoice_item_id`, `product_id`, `unit_id`, `quantity NUMERIC(18,4)`, `conversion_factor NUMERIC(18,4)`, `base_quantity NUMERIC(18,4)`, `unit_price NUMERIC(18,4)`, `tax_refund_amount NUMERIC(18,4)`, `line_total NUMERIC(18,4)`.
- **`customer_credits`**: `id`, `tenant_id`, `customer_id`, `source_type` (`SALES_RETURN|OVERPAYMENT`), `source_id`, `original_amount NUMERIC(18,4)`, `remaining_amount NUMERIC(18,4)`, `created_at`, `updated_at`. Tracks reusable store-credit / credit-note balances.

### 4.5 Loyalty, Expenses, Operations, Imports, Idempotency & Audit (12 Tables)

- **`loyalty_programs`**: `id`, `tenant_id`, `name`, `is_active`, `points_currency_ratio NUMERIC(18,4)`, `expiry_days INT`, `created_at`, `updated_at`. Partial `UNIQUE (tenant_id) WHERE is_active = true`.
- **`loyalty_rules`**: `id`, `tenant_id`, `program_id`, `rule_type` (`EARN_ON_PAID|REDEEM_VALUE|BONUS`), `min_eligible_amount NUMERIC(18,4)`, `points_per_unit NUMERIC(18,4)`, `max_redeem_percent NUMERIC(5,2)`, `is_active`, `created_at`, `updated_at`.
- **`loyalty_accounts`**: `id`, `tenant_id`, `customer_id`, `program_id`, `current_balance NUMERIC(18,4)`, `lifetime_earned NUMERIC(18,4)`, `lifetime_redeemed NUMERIC(18,4)`, `updated_at`. `UNIQUE (tenant_id, customer_id)`, `UNIQUE (tenant_id, id, customer_id)`.
- **`loyalty_transactions`**: `id`, `tenant_id`, `account_id`, `customer_id`, `tx_type` (`EARN|REDEEM|EXPIRE|REVERSE|ADJUST`), `points_delta NUMERIC(18,4)`, `balance_after NUMERIC(18,4)`, `reference_type`, `reference_id`, `idempotency_key`, `created_at`. Composite FK `(tenant_id, account_id, customer_id)`. **Append-only (`UPDATE`/`DELETE` revoked).**
- **`loyalty_point_lots`**: `id`, `tenant_id`, `account_id`, `earn_transaction_id`, `earned_points NUMERIC(18,4)`, `remaining_points NUMERIC(18,4)`, `expires_at`, `created_at`. Enables FIFO redemption and idempotent expiry sweeps.
- **`expense_categories`**: `id`, `tenant_id`, `name`, `is_active`, `archived_at`, `created_at`, `updated_at`. `UNIQUE (tenant_id, name)`.
- **`expenses`**: `id`, `tenant_id`, `branch_id`, `category_id`, `expense_number`, `status` (`POSTED|VOIDED`), `amount NUMERIC(18,4)`, `incurred_at`, `description`, `attachment_id`, `idempotency_key`, `voided_at`, `voided_by_id`, `void_reason`, `created_by_id`, `created_at`, `updated_at`. Partial `UNIQUE (tenant_id, idempotency_key)`, `CHECK (amount > 0)`, trigger-frozen after posting (only `POSTED -> VOIDED` or initial `attachment_id` link allowed; `DELETE` revoked).
- **`settings`**: `id`, `tenant_id`, `key`, `value JSONB`, `updated_by_id`, `updated_at`. `UNIQUE (tenant_id, key)`.
- **`number_sequences`**: `id`, `tenant_id`, `branch_id` (nullable), `entity_type` (`INVOICE|RECEIPT|PAYMENT|SALE|PURCHASE|RETURN|ADJUSTMENT|EXPENSE`), `prefix`, `next_value BIGINT`, `reset_period` (`NONE|YEARLY`), `current_period_key`. `UNIQUE NULLS NOT DISTINCT (tenant_id, branch_id, entity_type, current_period_key)`.
- **`file_attachments`**: `id`, `tenant_id`, `bucket`, `object_key`, `original_filename`, `mime_type`, `byte_size BIGINT`, `purpose` (`IMPORT|EXPENSE|RECEIPT`), `status` (`PENDING|VERIFIED|FAILED`), `uploaded_by_id`, `created_at`. `CHECK (object_key LIKE 'tenants/' || tenant_id::text || '/%' AND byte_size > 0)`.
- **`import_batches`**: `id`, `tenant_id`, `import_type` (`PRODUCTS|OPENING_STOCK|CUSTOMERS|HISTORICAL_INVOICES`), `attachment_id`, `status` (`PREVIEWED|COMMITTED|FAILED`), `total_rows INT`, `valid_rows INT`, `error_summary JSONB`, `imported_by_id`, `created_at`, `committed_at`.
- **`idempotency_records`**: `id`, `tenant_id`, `endpoint`, `idempotency_key`, `request_hash`, `status` (`IN_PROGRESS|COMPLETED`), `response_status SMALLINT`, `response_body JSONB`, `expires_at`, `created_at`. `UNIQUE (tenant_id, endpoint, idempotency_key)`.
- **`audit_logs`**: `id`, `tenant_id`, `actor_id`, `actor_type`, `action`, `entity_type`, `entity_id`, `old_values JSONB`, `new_values JSONB`, `request_id`, `ip_address`, `created_at`. **Append-only (`UPDATE`/`DELETE` revoked).**

---

## 5. RLS Policy Templates & Immutability Enforcement

Exact policy separation across `business.*` (detailed in [MULTI_TENANT_DESIGN.md §5](../architecture/MULTI_TENANT_DESIGN.md#L5)):

1. **All `business` tables**: `ALTER TABLE ... ENABLE ROW LEVEL SECURITY; ALTER TABLE ... FORCE ROW LEVEL SECURITY;`
2. **Internal tables**: `FOR ALL` requires `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND NULLIF(current_setting('app.actor_type', true), '') IN ('STAFF', 'SYSTEM')`.
3. **Portal-readable tables**: Separate `FOR INSERT`/`UPDATE`/`DELETE` requiring `STAFF|SYSTEM`, plus permissive `FOR SELECT` on `tenant_id` paired with `AS RESTRICTIVE FOR SELECT` checking `customers.id`, `customer_id`, or `EXISTS` on `invoices` when `app.actor_type = 'CUSTOMER'`.
4. **Ledger & Document Immutability**:
   - `REVOKE UPDATE, DELETE` from `retail_erp_app` on `business.inventory_movements`, `business.loyalty_transactions`, `business.audit_logs`, and `platform.platform_audit_logs`.
   - `BEFORE UPDATE OR DELETE` trigger on `invoices`, `invoice_items`, `invoice_discounts`, `receipts`, `sales_returns`, and `stock_adjustments` blocking mutations to finalized commercial values.

---

## 6. Prisma 7 Configuration Notes

- `apps/api/prisma/schema.prisma` uses Prisma 7's native ESM generator (`provider = "prisma-client"`, `output = "../src/generated/prisma"`, `moduleFormat = "esm"`, `importFileExtension = "js"`) and `schemas = ["platform", "business"]` (no `url`).
- `apps/api/prisma.config.ts` imports `"dotenv/config"` and supplies `DIRECT_DATABASE_URL` + `SHADOW_DATABASE_URL` (`retail_erp_migrator`).
- Runtime application instances connect exclusively via `@prisma/adapter-pg` + `pg.Pool` as `retail_erp_app` (`DATABASE_URL`).
