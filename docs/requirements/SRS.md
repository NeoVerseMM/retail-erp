# Software Requirements Specification (SRS) — Retail ERP SaaS

**Version:** 1.1 (Updated post–Stage 5 Design Review)  
**Status:** Ready for Project Owner Sign-Off  
**Project:** Retail ERP SaaS (`retail-erp`)

---

## 1. Product Vision & Target Market

**Retail ERP SaaS** is a multi-tenant retail Enterprise Resource Planning (ERP) and Point-of-Sale (POS) platform engineered for small and medium retail businesses (SMBs).

### 1.1 Initial Pilot Business Profile

The first tenant onboarded onto the platform will be a **family-owned physical electronics and electrical supplies shop** selling:

- Electrical wires and cables (often sold by meter, roll, or custom length)
- LEDs, bulbs, drivers, and lighting fixtures
- Cable clips, connectors, terminals, and electrical hardware
- Small electrical accessories and general retail items

The pilot shop currently operates from **one physical branch**, maintains historical paper invoices that must be migrated into the digital system, and extends credit/partial-payment terms to repeat customers and contractors.

### 1.2 Multi-Tenant SaaS Evolution

All tenant-specific catalog structures, unit conversions, numbering formats, discount authorization thresholds, loyalty policies, and role permissions must be **data-driven and configurable per tenant** without per-customer source-code forks or dedicated customer databases.

---

## 2. Scope & Explicit Exclusions

### 2.1 In-Scope Functional Modules (28 Core Requirements)

| Req ID | Capability                         | Owning API Module(s)                     | Summary & Core Acceptance Rules                                                                                                                                                                                       |
| :----- | :--------------------------------- | :--------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| FR-01  | Product Management                 | `products`                               | SKU/barcode catalog, active/archived status (`archived_at` blocks new sales/purchases while preserving historical reports), base tracking unit, `default_selling_price`, `average_cost`, `tax_rate`, `reorder_level`. |
| FR-02  | Categories & Brands                | `categories`, `brands`                   | Hierarchical categories and brand directory scoped per tenant.                                                                                                                                                        |
| FR-03  | Measurement Units                  | `units`                                  | Configurable units (`piece`, `meter`, `roll`, `box`, `packet`) with `allows_decimal` enforcement (`false` rejects fractional quantities on `piece` unless overridden).                                                |
| FR-04  | Unit Conversion                    | `units`, `products`                      | Product-specific `factor_to_base` conversions (`1 roll = 90.0000 meter`) converting sales/purchases into base inventory unit.                                                                                         |
| FR-05  | Inventory Management               | `inventory`                              | Branch-level stock balances (`quantity_on_hand`, `reserved_quantity`) in base unit, immutable `inventory_movements`, row-locked non-negative available stock check by default.                                        |
| FR-06  | Stock Adjustments                  | `inventory`                              | Reason-coded manual increments/decrements (`DAMAGE`, `SHRINKAGE`, `COUNT_CORRECTION`, `OPENING`) with `unit_cost` capture on positive additions and approval permissions.                                             |
| FR-07  | Supplier Management                | `suppliers`                              | Supplier directory, contact metadata, `payment_terms_days`, and supplier AP balances.                                                                                                                                 |
| FR-08  | Purchase Management                | `purchases`                              | Purchase orders (`DRAFT`, `PARTIALLY_RECEIVED`, `RECEIVED`, `CANCELLED`), receiving stock in purchase units with conversion + Weighted Average Cost (WAC) update, supplier payments, AP aging (`due_at`).             |
| FR-09  | Customer Management                | `customers`                              | Walk-in (`is_walk_in`) and named contractor/B2B customers, credit limit policy, contact & portal credentials (`customer_users`).                                                                                      |
| FR-10  | Sales & POS                        | `sales`                                  | Fast counter POS checkout, draft/parked carts (`sale_items`), server-side preview calculation (`POST /sales/calculate`), branch context, atomic stock deduction on completion.                                        |
| FR-11  | Flexible Selling Prices            | `sales`, `invoices`                      | Preserve `catalog_unit_price` alongside per-line `actual_unit_price`. Downward reductions count toward cumulative effective discount ceiling checks.                                                                  |
| FR-12  | Manual Invoice Discounts           | `sales`, `invoices`                      | Fixed-amount and percentage invoice-level discounts gated against `roles.max_discount_percent` and single-use manager override approval.                                                                              |
| FR-13  | Invoice Generation                 | `invoices`                               | Sequential `invoice_number` issued strictly on finalization (`SELECT ... FOR UPDATE`), immutable commercial values/lines once `FINALIZED`/`MIGRATED`, auditable `sales_returns` / controlled `VOID` workflows.        |
| FR-14  | Payment Management                 | `payments`                               | Record `CASH`, `BANK_TRANSFER`, `CARD`, `OTHER` (plus optional `CREDIT_NOTE` / `LOYALTY` settlement per policy), partial payments, overpayments/credits, N:M `payment_allocations`.                                   |
| FR-15  | Receipt Generation                 | `receipts`                               | Payment-confirmed receipts (`1:1` per payment or multi-payment checkout receipt group) referencing allocated invoice(s).                                                                                              |
| FR-16  | Customer Outstanding Balances      | `customers`, `invoices`, `payments`      | Real-time open AR balance derived from finalized/migrated invoice totals minus allocated payments and credit notes.                                                                                                   |
| FR-17  | Supplier Outstanding Balances      | `suppliers`, `purchases`                 | Real-time open AP balance derived from received purchases minus supplier payments.                                                                                                                                    |
| FR-18  | Customer Loyalty Points            | `loyalty`                                | Tenant-configurable loyalty rules, point lots, immutable `loyalty_transactions` ledger (`EARN`, `REDEEM`, `EXPIRE`, `REVERSE`, `ADJUST`), idempotent earning on eligible paid amounts, automatic return reversals.    |
| FR-19  | Customer Portal                    | `customers` (portal controllers), `auth` | Mobile-only Customer Portal (Phone + Passcode login) via `/api/v1/portal/*` scoped strictly by `tenant_id + customer_id` (`SELECT` only). Website excludes customer portal per `ADR-0008`.                            |
| FR-20  | Invoice History                    | `invoices`                               | Searchable, filterable staff and customer invoice archive including migrated paper invoices.                                                                                                                          |
| FR-21  | Receipt History                    | `receipts`                               | Searchable, printable/downloadable payment receipt archive linked to underlying payment allocations.                                                                                                                  |
| FR-22  | Historical Paper Invoice Migration | `invoices`                               | Manual entry preserving `original_invoice_number`, historical `issued_at`, and historical pre-go-live `paid_total` **without** deducting live stock or awarding loyalty points.                                       |
| FR-23  | Excel Import                       | `settings` (`imports`, `attachments`)    | Validated `.xlsx` and UTF-8 `.csv` ingestion (`import_batches` dry-run preview + transactional commit), tracking import batch, `file_attachments`, and operator.                                                      |
| FR-24  | Expenses                           | `expenses`                               | Categorized operating expenses per branch with S3 attachment references and reporting integration.                                                                                                                    |
| FR-25  | Business Reports                   | `reports`                                | Sales summary, gross margin (WAC), stock valuation & low-stock alerts, AR/AP aging, expense summary, loyalty activity.                                                                                                |
| FR-26  | User Management                    | `users`, `tenants`                       | Platform user identities mapped via `tenant_memberships`, invite-only onboarding, optional `branch_id` scope, suspension.                                                                                             |
| FR-27  | Role & Permission Management       | `roles`, `permissions`                   | Tenant-scoped customizable RBAC roles, `max_discount_percent`, branch assignments (`membership_role_assignments`).                                                                                                    |
| FR-28  | Audit Logs                         | `audit-logs`, `platform`                 | Immutable in-transaction `audit_logs` (tenant-scoped) and `platform_audit_logs` capturing actor, timestamp, entity, redacted old/new diff, and `x-request-id`.                                                        |

### 2.2 Explicit Out-of-Scope / Prohibited Items

1. **No IMEI / Serial-Number Inventory**: Inventory is strictly quantity-based with unit conversions. Per-unit serial/IMEI tracking is excluded from initial scope.
2. **No Per-Customer Code Forks (`ADR-0012` Database Separation)**: Separate Platform DB + per-shop Business DBs routed via backend-controlled `platform.tenant_databases.db_key` aliases while preserving `tenant_id`, composite FKs, and `FORCE ROW LEVEL SECURITY` defense-in-depth inside `business`.
3. **No Flutter Web**: Mobile (`apps/mobile`) targets iOS and Android only.
4. **No Microservices**: Backend remains a NestJS modular monolith unless justified via a future ADR.
5. **No Business Logic in Clients**: Next.js and Flutter act strictly as presentation/client consumers of the NestJS REST API.

---

## 3. User Personas & Access Surfaces

| Persona                        | Surface(s)                                 | Core Workflows                                                                                                               |
| :----------------------------- | :----------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------- |
| **Platform Super-Admin**       | Platform Admin API (`retail-erp:platform`) | Tenant provisioning/bootstrap, subscription plan assignment, tenant suspension, platform audit inspection (MFA required).    |
| **Shop Owner / Tenant Admin**  | Web Admin `(admin)`                        | Catalog, pricing, role/discount policies, purchases, reports, expenses, historical migration, user management.               |
| **Cashier / Sales Clerk**      | Web Admin `(admin)` POS                    | POS checkout, parked carts, unit selection, customer lookup, payment collection, receipt printing, discounts within ceiling. |
| **Inventory / Purchase Clerk** | Web Admin `(admin)`                        | Purchase receiving, stock adjustments, low-stock checks, Excel/CSV imports.                                                  |
| **Accountant / Bookkeeper**    | Web Admin `(admin)`                        | Payment allocations, AR/AP reconciliation, expense tracking, financial reports, historical invoice entry.                    |
| **Customer (Portal User)**     | Flutter Mobile App (`apps/mobile`)         | Phone + Passcode login (`TENANT_CODE`) to view own invoices, receipts, outstanding balance, and loyalty ledger.              |

---

## 4. Mandatory Business Rules

### 4.1 Sales, Pricing, Discounts, Finalization & Returns

- **Price Preservation**: Every line stores `catalog_unit_price` and `actual_unit_price`. Updating a product's catalog price never mutates finalized invoices.
- **Effective Cumulative Discount Check**: `roles.max_discount_percent` is evaluated against the **effective cumulative discount** across both downward `actual_unit_price` line reductions (vs `catalog_unit_price`) and invoice-level `FIXED`/`PERCENTAGE` `invoice_discounts`: `(catalog_subtotal - post_discount_pre_tax_total) / catalog_subtotal`. Exceeding the role cap rejects checkout (`403`) unless a valid single-use manager override approval bound to `(tenantId, draftId/payloadHash)` is provided.
- **Calculation & Rounding Precedence**: Line totals (`quantity * actual_unit_price`) -> invoice discount allocation -> tax calculation (per `OBD-02`) -> `grand_total`, computed solely on the server (`POST /sales/calculate` and checkout) with `decimal.js` half-up rounding.
- **Immutability & Numbering**: `DRAFT` sales/invoices do not consume final `INV-*` numbers; sequential `invoice_number` is allocated only upon `FINALIZED` transition. Finalized/migrated commercial totals, numbers, dates, and lines are frozen via DB immutability triggers.
- **Auditable Reversals & Return Proration**: Partial `sales_returns` prorate line-level share of invoice discounts and taxes using largest-remainder exact allocation (`allocateProportionally`), restore stock in base units, and issue either `CASH_REFUND` or reusable `CREDIT_NOTE` balance (`customer_credits`).

### 4.2 Inventory, Unit Conversions & Costing

- **Base Unit Normalization & Decimal Guards**: Balances (`inventory.quantity_on_hand`, `reserved_quantity`) and `inventory_movements` store base units (`NUMERIC(18, 4)`). Units with `allows_decimal = false` reject fractional input quantities.
- **Product-Specific Conversions**: `product_unit_conversions` defines `factor_to_base` per `(product_id, unit_id)` (`1 roll = 90.0000 meter` for wire vs `5.0000 meter` for LED strip).
- **Transactional Stock & Non-Negative Default**: Finalizing a live sale or stock decrement locks `inventory` (`SELECT ... FOR UPDATE`), checks `quantity_on_hand - reserved_quantity >= required_base_qty` (unless tenant policy allows negative stock), updates balance, and appends `inventory_movements` in the same transaction.
- **WAC Fallback**: When `quantity_on_hand <= 0` prior to a positive receipt/adjustment, new `average_cost` resets directly to the incoming `unit_cost` rather than dividing by zero or negative quantity.
- **Walk-In Customer Restrictions**: Built-in walk-in customers (`customers.is_walk_in = true`) cannot carry unpaid credit (`outstanding_amount > 0`), portal login credentials, or loyalty enrollment.

### 4.3 Invoices, Payments, Allocations & Receipts

- **Entity Separation**: `invoices` tracks commercial sale & AR balance; `payments` tracks actual money received (`CASH`, `BANK_TRANSFER`, `CARD`, `OTHER`, or applied `CREDIT_NOTE`/`LOYALTY` per policy); `receipts` confirms payment(s) received and maps to allocated invoices (`receipt_payments` or 1:1 `payment_id`).
- **Many-to-Many Allocation**: `payment_allocations` connects payments and invoices owned by the **same `(tenant_id, customer_id)`**. Overpayments remain as `unallocated_amount` customer credit until allocated or refunded.
- **Historical Dates & Numbers**: Migrated paper invoices preserve `original_invoice_number` and `issued_at` cleanly separated from `created_at` (ingestion timestamp). Historical pre-go-live `paid_total` initializes historical settled amounts without generating synthetic post-go-live cash collection entries.

### 4.4 Loyalty Points Ledger

- **Configurable Rules**: `loyalty_programs` and `loyalty_rules` define points per eligible currency unit, minimum spend, redemption rules, and `expiry_days`.
- **Immutable Ledger & Point Lots**: Points are tracked via append-only `loyalty_transactions` (`EARN`, `REDEEM`, `EXPIRE`, `REVERSE`, `ADJUST`) backed by `loyalty_point_lots` for FIFO expiry/reversal accounting.
- **Eligible Paid Amount Policy**: Points earn proportionally on eligible **paid cash/bank/card** allocations to `LIVE_SALE` invoices — **excluding** `HISTORICAL_*` migrated invoices and excluding invoice portions paid via `LOYALTY` point redemption or `CREDIT_NOTE`.
- **Idempotency & Clawback**: `UNIQUE (tenant_id, idempotency_key)` prevents double-earning on retries. Returns proportionally reverse earned points; if points were already redeemed, policy (`OBD-08`) determines negative point balance vs refund deduction.

### 4.5 Historical Paper Invoice Migration & Excel/CSV Import

- **Zero Stock / Loyalty Side-Effect**: Historical invoices (`HISTORICAL_MANUAL`, `HISTORICAL_IMPORT`) **never** deduct current inventory and **never** earn loyalty points (even when future payments settle historical AR!).
- **Provenance & Safe Ingestion**: `import_batches` tracks `file_attachments`, operator `imported_by_id`, dry-run preview validation errors, and duplicate SKU/invoice policy. Accepts `.xlsx` and UTF-8 `.csv` up to `10 MB` and `5,000` rows per batch, rejecting `.xlsm`/`.xlsb`/XML formulas (`<f>`) and neutralizing spreadsheet formula prefixes (`=`, `+`, `-`, `@`, `\t`, `\r`).

---

## 5. Non-Functional Requirements

| Category                   | Target Requirement                                                                                                                                                                                       |
| :------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Tenant Isolation**       | Zero cross-tenant or cross-customer read/write leakage across API, DB queries, exports, file attachments, or Customer Portal (`FORCE ROW LEVEL SECURITY` + `actor_type` split + composite FKs).          |
| **Financial Precision**    | `NUMERIC(18, 4)` in PostgreSQL (`NUMERIC(5, 2)` for `%` rates) and `decimal.js` / Dart `Decimal`; zero floating-point rounding drift.                                                                    |
| **Availability & Latency** | POS checkout / invoice lookup p95 API latency `< 250ms` at 20 concurrent POS requests/sec over 100k invoices/products per tenant; `pg_trgm` GIN indexes on product/customer search.                      |
| **Auditability**           | 100% of finalized sales, price/discount overrides, stock adjustments, voids/returns, historical imports, and RBAC edits recorded inside the **same `UnitOfWork` transaction** in immutable `audit_logs`. |
| **Backup & Recovery**      | Staging/Production automated daily snapshots + WAL PITR targeting RPO `<= 5 min` and RTO `<= 30 min`.                                                                                                    |

---

## 6. Confirmed Business Decisions (Locked by Project Owner — 2026-11-19)

All 10 core business decisions (`OBD-01` through `OBD-10`) are **Confirmed & Locked** by the Project Owner prior to Milestone 1:

### 6.1 Milestone 1 Foundation Decisions

| ID         | Topic                                 | Confirmed Decision                                                                                                                                                                                                                                 | Impacted Modules                                          |
| :--------- | :------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :-------------------------------------------------------- |
| **OBD-01** | Primary Currency & Display Scale      | Default tenant currency is **`MMK` with `0` display decimals** (`default_currency = 'MMK'`, `currency_scale = 0`). Internal storage remains `NUMERIC(18, 4)` for fractional unit conversions and future configurable SaaS currencies.              | `tenants`, `settings`, `products`, `invoices`, `payments` |
| **OBD-05** | Surface Separation & Auth Method      | **Website (`apps/web`)**: **Admin ERP Portal ONLY** (Staff login via **email + password**). **Customer Portal**: **Mobile App ONLY (`apps/mobile`)** using **Phone + Passcode** login via `POST /api/v1/auth/portal/login` + `/api/v1/portal/*`.   | `auth`, `customers`, `apps/web`, `apps/mobile`            |
| **OBD-09** | SaaS Subscription & Suspension Gating | Platform manages `subscription_plans` and `subscriptions` (`TRIAL`, `ACTIVE`, `PAST_DUE`, `SUSPENDED`) manually via Platform Super-Admin initially. `SUSPENDED` immediately blocks active `15m` JWTs (`403`); `PAST_DUE` follows plan grace rules. | `platform`, `tenants`, `auth`                             |

### 6.2 Milestones 2–4 Domain Decisions

| ID         | Topic                                 | Confirmed Decision                                                                                                                                                                      | Impacted Modules                                            |
| :--------- | :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------- |
| **OBD-02** | Tax / VAT / Commercial Tax Model      | Default **`0%` tax** (`is_tax_exempt` / `tax_rate` configurable per tenant & product; tax calculated post-discount in M3).                                                              | `products`, `sales`, `invoices`, `purchases`                |
| **OBD-03** | Fractional Quantities                 | Decimal quantity rules enforced per unit (`allows_decimal = true` allows up to 4 decimals e.g. `meter`; integer-only enforced when `allows_decimal = false` e.g. `piece`).              | `units`, `inventory`, `sales`, `purchases`                  |
| **OBD-04** | Inventory Costing Method              | **Weighted Average Cost (WAC)** updated on purchase receipts & positive opening/adjustment additions (resetting directly to incoming cost if `qty <= 0`).                               | `inventory`, `purchases`, `reports`                         |
| **OBD-06** | Paid Invoice Void vs Credit Note      | Paid finalized invoices require `sales_returns` **credit notes**; unpaid finalized invoices may be **voided** only within configurable window with `invoices.void` permission.          | `invoices`, `sales`, `payments`, `loyalty`                  |
| **OBD-07** | Discount Override Authorization       | Effective cumulative discount (line `actual_unit_price` reductions + `invoice_discounts`) exceeding `roles.max_discount_percent` requires a single-use bound manager override approval. | `roles`, `sales`, `invoices`, `audit-logs`                  |
| **OBD-08** | Loyalty Redemption, Expiry & Clawback | Configurable loyalty redemption `%` cap, optional `expiry_days`, and clawback policy when points from a returned sale were already spent.                                               | `loyalty`, `payments`, `invoices`                           |
| **OBD-10** | Document Numbering Sequence Resets    | Per-tenant, optional per-branch sequence (`INV-YYYY-00001`, `RCP-YYYY-00001`, `PAY-YYYY-00001`, `PO-YYYY-00001`) with configurable yearly or none reset policy.                         | `settings`, `invoices`, `payments`, `receipts`, `purchases` |
