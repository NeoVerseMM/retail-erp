# Duwun Star Shop Operations Enhancement — Implementation Assessment

**Repository:** `retail-erp` (branch `feature/shop-operations` branched from `main` @ `b7b4cc3`)  
**Assessment Date:** 2026-11-26  
**Scope:** Gap analysis and incremental implementation plan to support real-world daily shop operations for Duwun Star Electrical & Household Accessories (~2,000 SKUs, MMK ~1,000,000/day, single shop, tablet counter POS + remote owner oversight).

---

## 1. Existing Functionality (Verified in Current Codebase)

The existing monorepo (`apps/api`, `apps/web`, `apps/mobile`, `packages/*`) already implements a solid modular monolith and multi-tenant PostgreSQL RLS foundation:

1. **Multi-Tenant Architecture & Database Isolation (`ADR-0012`, `ADR-0013`)**
   - Separated Platform DB (`duwunstar_platform_*`) and per-shop Business DB (`duwunstar*`), routed via `TenantConnectionManager`.
   - `platform.tenants` already stores `default_currency` (`MMK`), `currency_scale`, and `timezone` (`Asia/Yangon` default).
   - 52+ tenant-owned `business.*` tables with `FORCE ROW LEVEL SECURITY` (`retail_erp_app` with `NOBYPASSRLS`), composite foreign keys `(tenant_id, id)`, and transaction-local `set_config` via `PrismaUnitOfWork`.

2. **Tablet POS & Checkout (`apps/api/src/modules/sales`, `invoices`, `apps/web/src/app/(admin)/admin/pos/page.tsx`)**
   - `/admin/pos` supports two-pane tablet/desktop layout and `PosCartSheet` bottom-sheet mobile flow.
   - Supports product search (SKU, bilingual name, category), park/resume `DRAFT` sales, server-side totals preview (`POST /api/v1/sales/calculate`), line price negotiation, invoice discounts, and split tenders (`POST /api/v1/sales/checkout`).
   - Checkout executes atomically in a single `UnitOfWork` transaction with `Idempotency-Key` protection and deterministic row locks: `Sale` (`COMPLETED`) → `Invoice` (`FINALIZED`) → `SALE_OUT` inventory movements → `Payment` + `Receipt` per tender → audit logs (`SALE_CHECKOUT_COMPLETED`, `INVOICE_FINALIZED`, `CUSTOMER_PAYMENT_RECORDED`).

3. **Customer Credit, Payments & AR Reporting (`payments`, `customers`, `receipts`, `reports`)**
   - Credit sales supported for non-walk-in customers (`outstandingAmount > 0`), with `Customer.creditLimit` enforcement using `SELECT ... FOR UPDATE` + open AR sum. Walk-in (`WALK-IN`, `is_walk_in = true`) enforces exact full payment.
   - `POST /api/v1/payments` records debt collections with manual multi-invoice `PaymentAllocation`, auto-generates a `Receipt`, creates `CustomerCredit` (`OVERPAYMENT`) on unallocated amounts, and supports `POST /api/v1/payments/:id/reverse` and `POST /api/v1/payments/:id/allocate`.
   - `GET /api/v1/reports/ar-aging` computes customer aging buckets (`current`, `1-30`, `31-60`, `61-90`, `90+`).

4. **Inventory Ledger & Costing (`inventory`, `products`, `units`)**
   - Single stock mutation path via `InventoryFacade.applyStockMovementInCurrentTx()` with `SELECT ... FOR UPDATE` on `inventory` and `products`, immutable `inventory_movements` (`prevent_immutable_mutation()` + `REVOKE UPDATE/DELETE`), negative stock guard (`inventory.allow_negative_stock`), and weighted-average cost (`products.average_cost` at `NUMERIC(18,4)`).
   - `Unit` (`allowsDecimal`) and `ProductUnitConversion` support per-product conversion factors.
   - No endpoints or services directly mutate `inventory.quantity_on_hand` outside `InventoryFacade`.

5. **Procurement & Suppliers (`purchases`, `suppliers`)**
   - Full `ADR-0015` procurement flow: `Purchase` (`DRAFT` → `PARTIALLY_RECEIVED` / `RECEIVED` / `CANCELLED`, with `dueAt` derived from `Supplier.paymentTermsDays`) → `GoodsReceipt` (`PURCHASE_IN` stock increase + WAC update only on receiving) → `SupplierInvoice` → `PurchasePayment` (per PO, optional single supplier invoice) → `PurchaseReturn` (`PURCHASE_RETURN` stock deduction + AP credit).
   - `GET /api/v1/reports/ap-aging` and supplier balance summaries exist (currently PO-based).

6. **Expenses, RBAC, Audit & Infrastructure**
   - `expenses` and `expense_categories` with attachments, `POSTED`/`VOIDED` statuses, immutability triggers, and `REVOKE DELETE`.
   - RBAC catalog (28 permissions, `Owner`/`Manager`/`Cashier` templates) resolved live on every request via `AuthSessionVerifierAdapter` and `JwtAuthGuard`.
   - Discount override approval (`DiscountOverrideFacade`) using single-use sha256-hashed tokens bound to `cartPayloadHash` and verified via `argon2id` email/password.
   - Append-only `audit_logs`, `NumberSequenceService`, `IdempotencyService`, and `PasswordHasherService` (`argon2id`).
   - Web dashboard (`/admin`) and reports (`/admin/reports`) covering sales summary, inventory valuation (including low stock), AR aging, AP aging, expenses, and loyalty.

---

## 2. Missing Functionality & Verified Gaps

1. **Cashier Sessions, Cash Float, Denominations & Handover**
   - No `cash_drawers`, `cash_denominations`, `cashier_sessions`, `cash_counts`, `cash_count_lines`, or `cash_movements` tables or module exist.
   - No opening/closing denomination counts, cash drop, other cash-in, handover variance tracking, or manager review/correction workflow.

2. **POS Terminal Binding, Staff PIN Login & Generic Manager Approvals**
   - No staff PIN credentials, PIN login, or counter terminal registration exist.
   - `pos.require_manager_pin_for_override` exists as a setting key, but `DiscountOverrideFacade` still requires approver email + password.
   - No generic PIN-based manager approval flow exists for voids, returns, payment reversals, credit-limit overrides, receipt reprints, or cash drops.
   - `POS_PIN` permission scoping (restricting shared counter tablet tokens from admin/owner operations even when the owner logs in via PIN) does not exist.

3. **Daily Closing & Period Lock**
   - No `daily_closings` or `daily_closing_snapshots` exist.
   - No cashier-wise reconciliation summary, end-of-day variance verification, confirmation lock blocking edits/voids/backdated postings on closed dates, or controlled reopening workflow.

4. **Payment Methods, Cash Refunds & Expense Payment Methods**
   - `CustomerPaymentMethod` and `SupplierPaymentMethod` lack explicit `MMQR` and `KPAY` enum values (currently `BANK_TRANSFER` is overloaded in web labels for KBZPay/WavePay).
   - `SalesReturn` (`CASH_REFUND`) records `netSettlementAmount` without a refund payment method or cash payout ledger record.
   - `Expense` has no `payment_method` column, so cash expenses cannot be separated from bank/wallet expenses in drawer reconciliation.

5. **Unit Conversion & Quantity Precision (`NUMERIC(18,1)` Limitation)**
   - All 26 quantity/conversion columns in `business/schema.prisma` are `NUMERIC(18,1)`.
   - `packages/shared-utils/src/money.ts` hardcodes `QUANTITY_SCALE = 1` and `QUANTITY_INPUT_PATTERN = /^\d+(\.\d{1})?$/`.
   - `purchase-calculator.ts` and `sales-calculator.ts` silently round `conversionFactor` and `baseQuantity` to 1 decimal place (`roundQuantity(..., 1)`), making `1 Yard = 0.9144 Meter` impossible to store or calculate without truncation.
   - Web `apps/web/src/lib/money.ts` defines `isValidQuantityInput`, but POS and ERP forms do not enforce client-side scale validation; POS/inventory/purchase screens format conversion factors with the tenant display scale (rounding `0.9144` visually to `0.9` at scale 1).

6. **Physical Stock Counts & Stock Adjustment Approval**
   - `StockAdjustment` sets `approvedById = principal.actorId` immediately on creation (`POST /api/v1/stock-adjustments`), with no `PENDING_APPROVAL` / `APPROVED` / `REJECTED` workflow.
   - No stock count sessions, blind counting, recount history, cycle-count prioritization across ~2,000 SKUs, or count-to-adjustment approval exist.

7. **Supplier Credit, Customer Credit & Statements**
   - `SupplierInvoice.dueDate` is not auto-derived from `Supplier.paymentTermsDays` when omitted.
   - `PurchasePayment` is strictly scoped to a single `Purchase` (`purchase_id NOT NULL`); there is no supplier-level payment allocated across multiple supplier invoices (`supplier_payments`), no supplier statement, and no upcoming supplier dues report.
   - `Purchase` has no approval workflow (`purchases.approve`).
   - `Customer` has no `creditDays` field; `POST /api/v1/payments` has no `autoAllocate` oldest-first option; there is no customer statement endpoint; credit-limit override cannot be authorized at POS via manager approval token.

8. **Tablet POS UX, Receipts & Hardware Readiness**
   - **Idempotency bug:** `apps/web/src/app/(admin)/admin/pos/page.tsx` generates a fresh `Idempotency-Key` on every checkout button click rather than per cart, breaking retry safety on network timeouts.
   - **Customer picker:** Non-searchable `<Select>` limited to the first 100 customers.
   - **Barcodes:** No `GET /products/lookup?code=` endpoint, no barcode field focus/keyboard-wedge scanner listener, and no multi-match disambiguation.
   - **Receipts:** `ReceiptPrintDialog` only prints payment-level receipts (no sale line items; pure credit sales have no receipt to print; split tenders only auto-open `payments[0]`). No 80mm/58mm `@page` thermal print CSS, no `receivedByName`, no signature line, and no reprint tracking/authorization.
   - **Reports & Dashboard:** `resolveReportDateRange` uses UTC day boundaries instead of tenant timezone (`Asia/Yangon`). No owner remote-management dashboard endpoint combining today's cash/MMQR/KPAY sales, cash variances, stock value/low stock, AR/AP dues, cashier performance, and daily closing status.
   - **RBAC Catalog Sync:** Existing tenants never receive newly added catalog permissions or system role templates unless seeded manually.
   - **Roadmap Conflict:** `docs/development/ROADMAP.md` (`M6A`) still references Flutter mobile Staff POS, which conflicts with `ADR-0013` and `AGENTS.md` (mobile is customer-only).

---

## 3. Required Changes by Layer

### 3.1 Database Changes (Platform & Business Schemas)

- **Platform (`0003_pos_pin_sessions`):** Add `session_kind` (`PASSWORD` / `POS_PIN`) and `pos_terminal_id` to `platform.auth_refresh_tokens`.
- **Business (`0004_pos_terminals_pins_cash_sessions`):**
  - New enums: `CashierSessionStatus`, `CashierCloseReason`, `CashCountType`, `CashMovementType`, `CashDirection`, `PaymentSource`, `ExpensePaymentMethod`; extend `CustomerPaymentMethod` & `SupplierPaymentMethod` (`MMQR`, `KPAY`); extend `SequenceEntityType` (`CASHIER_SESSION`, `DAILY_CLOSING`, `STOCK_COUNT`, `SUPPLIER_PAYMENT`).
  - New tables (all with `tenant_id`, composite FKs, `FORCE ROW LEVEL SECURITY`, explicit `retail_erp_app` grants, and immutability/guard triggers): `cash_denominations`, `cash_drawers`, `pos_terminals`, `staff_pos_credentials`, `cashier_sessions` (plus partial unique indexes for one OPEN session per drawer and per cashier per branch), `cash_counts`, `cash_count_lines`, `cash_movements`, `manager_approvals`.
  - Nullable `cashier_session_id` on `sales`, `invoices`, `payments`, `sales_returns`, `expenses`, `purchase_payments`; `payments.source`; `sales_returns.refund_payment_method`; `expenses.payment_method`.
- **Business (`0005_daily_closings`):** `DailyClosingStatus` enum; `daily_closings` and immutable `daily_closing_snapshots` tables.
- **Business (`0006_quantity_precision_v2` — executed in Phase 5 before Phase 4):** Widen all 26 `NUMERIC(18,1)` columns to `NUMERIC(22,4)` (entered quantities), `NUMERIC(24,6)` (conversion factors), and `NUMERIC(28,10)` (normalized base quantities, balances, movements, deltas, reorder levels), plus `unit_id`, `entered_quantity`, `conversion_factor` on `stock_adjustments`.
- **Business (`0007_stock_counts_adjustment_approval`):** `StockAdjustmentStatus`, `StockCountType`, `StockCountStatus`, `StockCountLineStatus` enums; approval/rejection columns & guard trigger on `stock_adjustments`; `stock_counts`, `stock_count_lines`, `stock_count_entries` tables.
- **Business (`0008_credit_terms_supplier_payments`):** `customers.credit_days`, `supplier_invoices.credit_term_days`, `purchases.approved_by_id`/`approved_at`, `supplier_payments` header table + `purchase_payments.supplier_payment_id`.
- **Business (`0009_print_logs`):** Immutable `document_print_logs` table.

### 3.2 Backend API Changes

- **Common & Security:** Add 15 permissions + `Sales Staff` and `System Administrator` role templates + `POS_PIN_ALLOWED_PERMISSIONS` + `RBAC_BACKFILL_RULES` in `rbac-catalog.ts`; add `RbacCatalogSyncService` + `rbac:sync` CLI script; add `validatePosPinFormat` in `PasswordHasherService`; extend `audit-sanitizer.ts` for `pin`/`pinhash`/`approverpin`/`devicetoken`; add `@RequirePermissionOrApproval`; add `business-date.ts` & `TenantCalendarPort`.
- **Auth & Users:** `POST /auth/staff/pin-roster`, `POST /auth/staff/pin-login`, PIN session refresh preservation & live terminal/permission intersection in `AuthSessionVerifierAdapter`, `PUT /users/me/pos-pin`, `PUT/DELETE /users/:membershipId/pos-pin`, `StaffDirectoryPort`.
- **New `cash-management` Module:** Terminals CRUD/revoke, denominations, drawers, cashier sessions (open/current/summary/cash-movements/close/review/closing-corrections/list), generic `POST /approvals` + `ApprovalsFacade`, `CashManagementFacade` (`resolveCashContextInCurrentTx`, `postCashMovementInCurrentTx`, `assertBusinessDateOpenInCurrentTx`), and `daily-closings` (preview/confirm/reopen/list/detail).
- **Existing Modules:**
  - `sales` / `invoices` / `payments` / `expenses` / `purchases`: link `cashier_session_id`, post cash movements on `CASH` flows, enforce period lock on closed business dates, support `MMQR`/`KPAY`, `refundPaymentMethod`, `ExpensePaymentMethod`, and PIN approval overrides.
  - `shared-utils` & precision sweep: 4-dp quantities, 6-dp factors, exact 10-dp base quantities, currency-scale line rounding (`MMK = 0`).
  - `inventory`: adjustment approval (`approve`/`reject`), stock count lifecycle & cycle-count suggestions (`GET /stock-counts/suggestions`).
  - `purchases` / `suppliers` / `customers`: PO approval, supplier-invoice term derivation, `POST /supplier-payments` multi-invoice allocation, `GET /suppliers/:id/statement`, `GET /reports/supplier-dues`, `customers.creditDays`, `autoAllocate` on `POST /payments`, `GET /customers/:id/statement`, `receivedByName` on receipts.
  - `products` / `receipts` / `reports`: `GET /products/lookup`, `POST /print-logs`, `GET /invoices/:id/print-data`, `GET /reports/owner-dashboard`.

### 3.3 Web Portal UI Changes (`apps/web`)

- Counter lock screen `(counter)/counter/page.tsx` with terminal roster + numeric PIN pad.
- New `/admin/cash` module (My Session + denomination counter, Sessions + review/corrections, Daily Closing + history/reopen, Setup for denominations/drawers/terminals).
- POS modularization (`features/pos/*`): session & cashier header + idle auto-lock, per-cart idempotency key fix, client-side 4-dp quantity & currency-scale validation, searchable customer picker, MMQR/KPAY chips + cash change calculator, barcode lookup + keyboard-wedge scanner hook, credit-limit & manager PIN approval dialogs, 80mm/58mm thermal invoice receipt & reprint flow.
- Inventory UI: pending adjustment approval queue + tablet-friendly stock count entry & variance review.
- Purchases & Customers UI: multi-invoice supplier payment allocation, auto-allocate, supplier dues widget, supplier/customer statements, credit days, PO approval action.
- Owner Overview section on `/admin` dashboard; EN/MY i18n keys across `types.ts`, `en.ts`, `my.ts`; minimal `MMK`/`KPAY` label polish in `apps/mobile`.

---

## 4. Risks and Migration Considerations

1. **RLS Blocking SQL Data Migrations (Critical Pitfall):** Because all `business.*` tables enable `FORCE ROW LEVEL SECURITY` and the migrator role does not hold `BYPASSRLS`, `SELECT`/`INSERT` statements inside SQL migrations see **zero rows** without `app.current_tenant_id` set. (Note: the precision pre-check loop in existing migration `0002_adr0014_precision_scales` was likely ineffective for this reason.) **Mitigation:** Never backfill tenant rows inside Prisma SQL migrations; perform RBAC catalog/role backfills via the application-level `RbacCatalogSyncService` (`pnpm --filter @retail-erp/api rbac:sync`) and lazy-initialize defaults like `cash_denominations`.
2. **PostgreSQL Enum Alterations & OpenAPI Regeneration:** PostgreSQL does not allow using newly added enum values inside the same transaction as `ALTER TYPE ... ADD VALUE`. **Mitigation:** Keep enum additions strictly in schema DDL migrations without referencing new values in the same file, and regenerate `openapi.v1.yaml`, `@retail-erp/api-contracts`, and `@retail-erp/api-client` after every API phase.
3. **Permission Changes on Existing Endpoints:** Changing permissions on `reversePayment` (`payments.reverse`), `recordPurchasePayment` (`suppliers.payments.write`), or adjustment approvals could break existing roles/tests. **Mitigation:** Apply one-time idempotent `RBAC_BACKFILL_RULES` tracked in `rbac.catalog_sync` so existing Manager/Cashier roles retain expected capabilities without re-granting intentionally revoked permissions later.
4. **Precision Widening Migration Safety:** Changing `NUMERIC(18,1)` → `NUMERIC(22,4)` / `(24,6)` / `(28,10)` preserves 18 integer digits (vs 17 previously), ensuring zero integer overflow or fractional truncation. **Mitigation:** Add an ADR (`ADR-0018`) amending `ADR-0014`, execute precision widening in Phase 5 before adding stock-count tables in Phase 4, and verify zero schema drift with `prisma migrate diff`.
5. **PIN Auth Surface & Shared Tablet Security (`ADR-0017`):** Shared counter tablets cannot keep Owner/Manager permissions unlocked. **Mitigation:** Require explicit device registration (`pos_terminals` opaque token hash), limit PIN session permissions to `POS_PIN_ALLOWED_PERMISSIONS` on every request, enforce `JWT_POS_REFRESH_TTL` (12h) + idle lock, require full password sessions for terminal/closing admin actions, and redact `pin`/`pinhash`/`approverpin`/`devicetoken` in `audit-sanitizer.ts`.
6. **Daily Closing Concurrency Race:** An already-started transaction could commit concurrently with `POST /daily-closings/confirm`. **Mitigation:** `assertBusinessDateOpenInCurrentTx` locks the `daily_closings` row `FOR SHARE` while `confirm` locks it `FOR UPDATE`; this best-effort lock pattern will be explicitly documented as a known limitation.
7. **Thermal Printer Compatibility:** Web `window.print()` with `@page { size: 80mm auto; }` depends on Android tablet print services / vendor plugins and has no direct ESC/POS socket/USB driver yet. **Mitigation:** Provide clean 80mm/58mm/A4 print CSS, `document_print_logs`, and `POS_HARDWARE_READINESS.md`, explicitly marking printer hardware compatibility unverified until tested on the physical shop tablet and printer.

---

## 5. Phased Implementation Plan

> **Phase Reordering Note:** **Phase 5 (Quantity & Unit-Conversion Precision)** will be executed **before Phase 4 (Stock Counts & Adjustment Approval)** so that new `stock_count_lines` and `stock_count_entries` tables and conversion logic immediately use the 4-dp quantity, 6-dp factor, and 10-dp base-quantity schema and helpers without an extra migration rewrite.

| Order | Phase       | Primary Deliverables                                                                                                                                                                                                                                                                                                                                                       |
| ----- | ----------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **1** | **Phase 1** | Repository audit, gap analysis, and implementation assessment (this document).                                                                                                                                                                                                                                                                                             |
| **2** | **Phase 2** | RBAC catalog sync, `pos_terminals`, `staff_pos_credentials`, PIN login & permission intersection, generic PIN `manager_approvals`, `cash-management` module (`cash_denominations`, `cash_drawers`, `cashier_sessions`, `cash_counts`, `cash_movements`, handover), `MMQR`/`KPAY`, `ExpensePaymentMethod`, `refund_payment_method`, counter lock screen & `/admin/cash` UI. |
| **3** | **Phase 3** | `daily_closings` & `daily_closing_snapshots`, Asia/Yangon business-date reconciliation, cashier-wise summary, `assertBusinessDateOpenInCurrentTx` period lock, confirm & reopen workflows, `/admin/cash` Daily Closing tab.                                                                                                                                                |
| **4** | **Phase 5** | `ADR-0018`, migration `0006_quantity_precision_v2`, `@retail-erp/shared-utils` exact 4/6/10-dp helpers, full API/Web/Mobile quantity & MMK currency-scale sweep, `QuantityDisplay` indicator.                                                                                                                                                                              |
| **5** | **Phase 4** | Migration `0007_stock_counts_adjustment_approval`, `StockAdjustment` approval/rejection, `stock_counts` (FULL/CYCLE/CATEGORY/SPOT, blind count, recount history, variance approval), cycle-count candidate ranking, Inventory UI tabs.                                                                                                                                     |
| **6** | **Phase 6** | Migration `0008_credit_terms_supplier_payments`, `SupplierInvoice` due-date derivation, multi-invoice `POST /supplier-payments`, supplier/customer statements, `GET /reports/supplier-dues`, PO approval, `Customer.creditDays`, `autoAllocate`, credit-limit PIN override, receipt `receivedByName`.                                                                      |
| **7** | **Phase 7** | Migration `0009_print_logs`, `document_print_logs` & reprint authorization, `GET /invoices/:id/print-data`, `GET /products/lookup`, `GET /reports/owner-dashboard`, POS modularization (idempotency fix, searchable customers, barcode scanner hook, 80mm thermal print CSS, cash change calculator), Owner Overview dashboard, `POS_HARDWARE_READINESS.md`.               |
| **8** | **Phase 8** | Full typecheck/lint/unit/integration/build verification, fresh-DB migration validation, independent `security-reviewer` & `qa-engineer` reviews, `ADR-0017`, updated SRS/DB/API/Security/Roadmap/Operations/Deployment docs, final delivery report.                                                                                                                        |
