# ADR-0024: Double-Entry General Ledger, Chart of Accounts & Financial Statements

- **Status**: Accepted
- **Date**: 2026-12-23
- **Deciders**: Duwun Star Retail ERP Architecture Team
- **Related ADRs**: [ADR-0002](./ADR-0002-modular-monolith-clean-architecture-nestjs.md), [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md), [ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md), [ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md)

## Context

Duwun Star Retail ERP already manages sales invoices, customer payments, receipts, purchase orders, goods receipts, supplier invoices, supplier payments, operating expenses, and WAC-valued inventory movements inside transactional subledgers. However, operational reports alone cannot guarantee double-entry balance across the business or produce auditable statutory statements (**Trial Balance**, **Balance Sheet**, and **Direct-Method Cash Flow Statement**).

## Decision

1. **Dedicated `accounting` Bounded Module (`apps/api/src/modules/accounting/`)**:
   - Owns 100% of Chart of Accounts management, manual and automatic double-entry journal postings, immutable reversals, Account Ledger drill-downs, and Trial Balance / Balance Sheet / Cash Flow calculations.
   - Imports only `AuditLogsModule` and `SettingsModule`, exporting `AccountingFacade` so operational modules (`invoices`, `payments`, `purchases`, `expenses`, `inventory`) post atomically inside their existing `BusinessUnitOfWork` RLS transactions with zero circular dependencies.
2. **Database Tables (`business` Schema — Migration `0016`)**:
   - `business.gl_accounts`: Per-tenant Chart of Accounts with bilingual (`EN`/`MY`) names, `account_type`, `normal_balance`, `cash_flow_category`, optional `parent_id`, and partial-unique `system_role` keys so automatic posting survives custom renames.
   - `business.journal_entries`: Header table with `JE-YYYY-NNNNN` sequences (`SequenceEntityType.JOURNAL_ENTRY`), `DECIMAL(18, 2)` `total_debit` and `total_credit`, DB `CHECK (total_debit > 0 AND total_debit = total_credit)`, `POSTED -> REVERSED` one-time immutability trigger (`enforce_journal_entry_immutability`), and `FORCE ROW LEVEL SECURITY` (`STAFF`/`SYSTEM` actors only).
   - `business.journal_lines`: Strictly append-only (`prevent_immutable_mutation` trigger; `REVOKE UPDATE, DELETE` from `retail_erp_app`), DB `CHECK` enforcing one-sided positive debits or credits (`(debit > 0 AND credit = 0) OR (credit > 0 AND debit = 0)`), and denormalized `branch_id` for fast branch-scoped aggregations.
3. **Default Chart of Accounts & Lazy Idempotent Provisioning**:
   - A standard 15-account retail Chart of Accounts (`1010`–`6000`) is provisioned for new tenants and lazily ensured (`ON CONFLICT DO NOTHING`) inside the active transaction on first GL access or auto-posting for existing tenants.
4. **Automatic Perpetual-Inventory Double-Entry Postings**:
   - **Sales Invoice Finalized**: `Dr 1100 AR`, `Dr 4100 Sales Returns & Discounts` (if any), `Cr 4000 Sales Revenue`, `Cr 2100 Sales Tax Payable` (if any) + `Dr 5000 COGS` / `Cr 1200 Inventory` using exact WAC cost from `InventoryFacade`.
   - **Customer Payment Recorded**: `Dr 1010 Cash` / `1020 Bank & Wallets` / `2200 Customer Store Credits` / `2300 Loyalty Liability`, `Cr 1100 AR` (allocated) + `Cr 2200 Customer Store Credits` (unallocated overpayment).
   - **Sales Return**: `Dr 4100 Sales Returns & Discounts`, `Dr 2100 Sales Tax Payable` (if any), `Cr 1100 AR` / `2200 Store Credits` / `1010 Cash` / `1020 Bank` / `2300 Loyalty` + `Dr 1200 Inventory` / `Cr 5000 COGS` for restocked WAC value.
   - **Goods Receipt (Purchase Receive)**: `Dr 1200 Inventory`, `Cr 2000 Accounts Payable` (recognized once on physical receipt so optional `SupplierInvoice` records never double-count AP).
   - **Purchase Return**: `Dr 2000 Accounts Payable`, `Cr 1200 Inventory`.
   - **Purchase / Supplier Payment**: `Dr 2000 Accounts Payable`, `Cr 1010 Cash` / `1020 Bank & Wallets`.
   - **Operating Expense**: `Dr 6000 Operating Expenses`, `Cr 1010 Cash` / `1020 Bank & Wallets`.
   - **Stock Adjustments & Approved Stock Count Variances**: `OPENING` posts `Dr 1200 Inventory / Cr 3000 Owner's Capital`; non-opening gains/losses post between `1200 Inventory` and `5100 Inventory Adjustments & Shrinkage`.
   - **Voids & Reversals (`INVOICE_VOID`, `CUSTOMER_PAYMENT_REVERSAL`, `EXPENSE_VOID`)**: Automatically create an equal-and-opposite reversing journal entry linked to the original entry (`status = REVERSED`).
5. **Statutory Financial Statements**:
   - **Trial Balance**: Exact opening, period, and ending debit/credit totals with `isBalanced` check.
   - **Balance Sheet**: Assets, Liabilities, and Equity including dynamically computed current-period Net Income (`Revenue - Expense` through `asOfDate`) so `Assets = Liabilities + Equity` balances continuously.
   - **Direct-Method Cash Flow Statement**: Classifies all movements touching `CASH_EQUIVALENT` accounts into Operating, Investing, and Financing activities by counterparty account category, reconciling Opening Cash + Net Cash Change against ending GL cash balances (`isReconciled`).

## Consequences

- **Positive**: Every operational transaction automatically produces balanced, immutable, tenant-isolated double-entry ledger entries inside the same ACID transaction; statutory financial reports reconcile directly to the GL.
- **Trade-offs**: Historical transactions created prior to migration `0016` are not retroactively backfilled automatically; shops transitioning from pre-GL periods record an opening balance manual journal entry (`3000 Owner's Capital & Opening Balances`).
