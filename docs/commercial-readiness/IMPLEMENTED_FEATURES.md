# Duwun Star Retail ERP — Implemented Features & End-to-End Verification

**Audit Date:** 2026-12-15  
**Audited Baseline:** Working tree (`HEAD` + 41 uncommitted modified files + 7 untracked paths, including `apps/api/src/modules/jobs/`, `docs/adr/ADR-0022-hybrid-pooled-shards-and-tenant-promotion.md`, and `infrastructure/database/scripts/promote-tenant-db.sh`)  
**Verification Standard:** Every module was traced end-to-end across Prisma schemas (`10` Platform models, `68` Business models), SQL migrations (`0001`–`0005` Platform; `0001`–`0015` Business), NestJS Clean Architecture layers (`28` modules), OpenAPI contracts, Next.js Staff Web routes (`apps/web`), Flutter Customer Mobile screens (`apps/mobile`), and automated tests.

---

## Status Classification Legend

| Status | Definition Applied in This Audit |
| :--- | :--- |
| **Implemented** | End-to-end functionality exists across persistence, backend domain/application logic, frontend UI integration, RBAC/RLS authorization, input/precision validation, and automated tests. |
| **Implemented with Risk** | End-to-end or core functionality exists, **but** carries verified security, correctness, reliability, operational, or scalability defects that require remediation before commercial SaaS scale. |
| **Partially Implemented** | Working persistence and backend/frontend slices exist, **but** key workflow steps, UI wiring, or operational capabilities are incomplete. |
| **Designed** | ADRs, SRS specifications, Prisma enums, or database tables exist, **but** working application logic, APIs, and UI are absent. |
| **Missing** | No meaningful schema, backend service, API endpoint, or UI exists. |

---

## Summary Matrix

| # | Domain / Module | Status | Persistence | API | Staff Web | Customer Mobile |
| :- | :--- | :--- | :---: | :---: | :---: | :---: |
| 1 | Product Management & Multi-UOM Conversions | **Implemented** | Yes | Yes | Yes | N/A |
| 2 | Categories & Brands | **Partially Implemented** | Yes | Yes | Create/Read Only | N/A |
| 3 | Product Variants (Size / Color Matrix) | **Missing** | No | No | No | No |
| 4 | Barcode Lookup & POS Scanning | **Partially Implemented** | Single col | Lookup only | Scanner only | No |
| 5 | Branch Inventory & Immutable Stock Ledger | **Implemented** | Yes | Yes | Yes | N/A |
| 6 | Stock Adjustments & Approval Workflow | **Implemented** | Yes | Yes | Yes | N/A |
| 7 | Inter-Branch Stock Transfers | **Designed** | Enum only | Filter only | Badge/Filter only | N/A |
| 8 | Physical Stock Counting & Blind Recounts | **Implemented with Risk** | Yes | Yes | Yes | N/A |
| 9 | Counter POS, Terminal PIN Lock & Checkout | **Implemented with Risk** | Yes | Yes | Yes | Prohibited (`ADR-0013`) |
| 10 | Sales & Backoffice / Historical Invoices | **Implemented** | Yes | Yes | Yes | Read-only |
| 11 | Sales Returns (`CASH_REFUND` / `CREDIT_NOTE`) | **Implemented** | Yes | Yes | Yes | N/A |
| 12 | Customer Payments, Allocations & Receipts | **Implemented** | Yes | Yes | Yes | Read-only |
| 13 | Cash Drawers, Cashier Sessions & Daily Closing | **Implemented with Risk** | Yes | Yes | Yes | N/A |
| 14 | Customer Management, AR Credit & Portal Access | **Implemented** | Yes | Yes | Yes | Read-only |
| 15 | Loyalty Program, FIFO Point Lots & Ledger | **Implemented** | Yes | Yes | Yes | Read-only |
| 16 | Supplier Management & M:N Supplier Catalog | **Implemented** | Yes | Yes | Yes | N/A |
| 17 | Purchase Orders & Approval Gate | **Implemented** | Yes | Yes | Yes | N/A |
| 18 | Goods Receiving (GRN), Supplier Bills & AP Payments | **Implemented** | Yes | Yes | Yes | N/A |
| 19 | Purchase Returns | **Partially Implemented** | Yes | Yes | Yes | N/A |
| 20 | Expense Categories & Expense Posting | **Implemented with Risk** | Yes | Yes | Yes | N/A |
| 21 | Operational & P&L Reports (13 Endpoints) | **Partially Implemented** | Read-only | 13 routes | 10 tabs + Dashboard | N/A |
| 22 | Staff Management, Invitations & Auth Recovery | **Implemented with Risk** | Yes | Partial | Partial | N/A |
| 23 | Roles, Granular Permissions (42) & RBAC Sync | **Implemented with Risk** | Yes | Yes | Yes | N/A |
| 24 | Branch Management & Plan Quota Enforcement | **Implemented** | Yes | Yes | Yes | N/A |
| 25 | Tenant & Platform Audit Logs | **Implemented** | Yes | Yes | Tenant UI only | N/A |
| 26 | Excel/CSV Migration & Report CSV Exports | **Partially Implemented** | `ImportBatch` | Yes | Column Mismatch Bug | N/A |
| 27 | Customer Mobile App (`apps/mobile`) | **Implemented with Risk** | Business DB | `/portal/*` | Admin Provisioning | Yes (iOS/Android) |
| 28 | Multi-Tenant Dual-DB & PostgreSQL `FORCE RLS` | **Implemented** | 10 + 68 tables | Routing API | N/A | Build-bound |
| 29 | SaaS Platform Control Plane & Subscriptions | **Partially Implemented** | 4 tables | 11 routes | **None (0%)** | N/A |
| 30 | Tenant Background Jobs (`JobsModule`, untracked) | **Partially Implemented** | **None (RAM)** | 4 routes | **None (0%)** | N/A |
| 31 | Bilingual EN/MY UX, Typography & Thermal Print | **Implemented with Risk** | Bilingual cols | Partial | Yes | Yes |

---

## 1. Core Retail ERP Modules

### 1.1 Product Management & Multi-UOM Conversions
- **Module:** `products`, `units`, `attachments`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.products` (`Product`), `business.units` (`Unit`), `business.product_unit_conversions` (`ProductUnitConversion`), `business.file_attachments` (`FileAttachment`)
- **Backend File Paths:**
  - `apps/api/src/modules/products/presentation/{products.controller.ts,products.dto.ts}`
  - `apps/api/src/modules/products/application/{products.service.ts,products.facade.ts}`
  - `apps/api/src/modules/products/domain/product.repository.ts`
  - `apps/api/src/modules/products/infrastructure/prisma-product.repository.ts`
  - `apps/api/src/modules/units/{presentation/units.controller.ts,application/units.service.ts,infrastructure/prisma-unit.repository.ts}`
  - `apps/api/src/modules/attachments/{presentation/attachments.controller.ts,application/attachments.service.ts,application/attachments.facade.ts}`
- **API Endpoints:**
  - `GET /api/v1/products`, `GET /api/v1/products/lookup`, `GET /api/v1/products/:id`, `POST /api/v1/products`, `PATCH /api/v1/products/:id`, `PUT /api/v1/products/:id/unit-conversions`
  - `GET /api/v1/units`, `POST /api/v1/units`, `PATCH /api/v1/units/:id`
  - `POST /api/v1/attachments/presign`, `PUT /api/v1/attachments/:id/upload`, `POST /api/v1/attachments/:id/confirm`, `GET /api/v1/attachments/:id/download`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/catalog/{page.tsx,new/page.tsx,[id]/page.tsx,[id]/edit/page.tsx}`
  - `apps/web/src/features/catalog/{product-form-page.tsx,product-detail-page.tsx,product-helpers.ts}`
  - `apps/web/src/lib/presigned-upload.ts`
- **Test File Paths:**
  - `apps/api/src/modules/products/application/products.facade.spec.ts` (executed, passing)
  - `apps/api/src/modules/attachments/{application/attachments.service.spec.ts,domain/attachment-validator.spec.ts,infrastructure/s3-storage.adapter.spec.ts,infrastructure/local-storage.adapter.spec.ts}` (executed, passing)
  - `apps/web/src/features/catalog/product-helpers.spec.ts` (executed, passing)
  - `apps/api/test/{milestone2-catalog-inventory-procurement.rls.spec.ts,phase4-procurement-attachments.rls.spec.ts,shop-ops-phase5-precision.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{milestone2-erp.spec.ts,phase4-procurement-attachments.spec.ts}` (CI/source verified)
- **Evidence:** Supports bilingual `name` + `nameSecondary`, `DECIMAL(18,2)` selling prices, `DECIMAL(18,4)` weighted-average cost (WAC), `DECIMAL(24,6)` unit conversion factors (`roll -> meter -> piece`), `allowsDecimal` enforcement, magic-byte-verified S3/local product image attachments, and base-unit immutability once movement/PO history exists.
- **Remaining Limitations:**
  - Single image attachment (`attachmentId`) per product (no multi-image gallery).
  - `Product.averageCost` is computed tenant-wide rather than per branch.
  - `/admin/catalog` does not expose UI controls for `includeArchived` or `brandId` filtering despite backend query support, and `/admin/catalog?tab=taxonomy` has no unit edit form for `PATCH /api/v1/units/:id`.

---

### 1.2 Categories & Brands
- **Module:** `categories`, `brands`
- **Implementation Status:** **Partially Implemented**
- **Database Tables / Models:** `business.categories` (`Category` with self-referential composite FK `(tenant_id, parent_id)`), `business.brands` (`Brand`)
- **Backend File Paths:**
  - `apps/api/src/modules/categories/{presentation/categories.controller.ts,application/categories.service.ts,infrastructure/prisma-category.repository.ts}`
  - `apps/api/src/modules/brands/{presentation/brands.controller.ts,application/brands.service.ts,infrastructure/prisma-brand.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/categories`, `POST /api/v1/categories`, `PATCH /api/v1/categories/:id`
  - `GET /api/v1/brands`, `POST /api/v1/brands`, `PATCH /api/v1/brands/:id`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/catalog/page.tsx` (`Taxonomy` tab)
  - `apps/web/src/features/catalog/product-form-page.tsx`
- **Test File Paths:**
  - `apps/api/test/milestone2-catalog-inventory-procurement.rls.spec.ts` (CI/source verified)
  - `apps/web/e2e/milestone2-erp.spec.ts` (CI/source verified)
- **Evidence:** Backend implements full CRUD, ancestor-walk cycle detection (`CATEGORY_CYCLE_DETECTED`), soft archive, and L1/L2 `TenantCacheService` invalidation.
- **Remaining Limitations:**
  - In `apps/web/src/app/(admin)/admin/catalog/page.tsx`, the Taxonomy tab only calls `POST /categories` (flat — **no `parentId` parent selector**) and `POST /brands`. `PATCH /categories/:id` and `PATCH /brands/:id` are never called in `apps/web/src`; clicking an existing category or brand opens a read-only detail modal with no rename, reparent, or archive UI.

---

### 1.3 Barcode Management & POS Scanning
- **Module:** `products` (lookup) + `apps/web` POS scanner hooks
- **Implementation Status:** **Partially Implemented**
- **Database Tables / Models:** Nullable `barcode VARCHAR(128)` column on `business.products` with partial unique index `(tenant_id, barcode) WHERE barcode IS NOT NULL`.
- **Backend File Paths:**
  - `apps/api/src/modules/products/{presentation/products.controller.ts,application/products.service.ts,infrastructure/prisma-product.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/products/lookup?code=...&branchId=...&limit=...`
- **Frontend File Paths:**
  - `apps/web/src/features/pos/{use-barcode-scanner.ts,barcode-helpers.ts,pos-barcode-picker-modal.tsx}`
  - `apps/web/src/components/barcode-scanner-modal.tsx`
  - `apps/web/src/lib/barcode-decoder.ts`
- **Test File Paths:**
  - `apps/web/src/features/pos/barcode-helpers.spec.ts` (executed, passing)
  - `apps/web/src/lib/barcode-decoder.spec.ts` (executed, passing)
  - `apps/api/test/shop-ops-phase7-pos-prints-dashboard.rls.spec.ts` (CI/source verified)
- **Evidence:** USB/Bluetooth HID keyboard-wedge burst scanner (`<= 80ms` inter-key gap), browser `BarcodeDetector` + `@zxing/library` live camera scanner modal, exact barcode -> exact SKU -> Myanmar-normalized fallback lookup, and duplicate barcode prevention (`409 DUPLICATE_BARCODE`).
- **Remaining Limitations:**
  - Only **one** barcode per product (no barcode per `ProductUnitConversion` pack/box/roll, and no multiple manufacturer EANs per SKU).
  - No internal barcode generation or thermal barcode/shelf-tag label printing.
  - No variable-weight / price-embedded EAN-13 (`20`–`29` prefix) weighing-scale barcode parser.

---

### 1.4 Inventory Management & Immutable Stock Ledger
- **Module:** `inventory`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.inventory` (`Inventory`), `business.inventory_movements` (`InventoryMovement` with `inventory_movements_immutable_trg` and `REVOKE UPDATE, DELETE`)
- **Backend File Paths:**
  - `apps/api/src/modules/inventory/{presentation/inventory.controller.ts,application/inventory.service.ts,application/inventory.facade.ts,domain/inventory-math.ts,infrastructure/prisma-inventory.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/inventory`, `GET /api/v1/inventory/movements`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/inventory/page.tsx`
- **Test File Paths:**
  - `apps/api/src/modules/inventory/domain/inventory-math.spec.ts` (executed, passing)
  - `apps/api/test/{milestone2-catalog-inventory-procurement.rls.spec.ts,shop-ops-phase5-precision.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{milestone2-erp.spec.ts,pos-drawer-and-stock-guards.spec.ts}` (CI/source verified)
- **Evidence:** All stock mutations across POS, Invoices, Returns, GRNs, Adjustments, Counts, and Imports flow exclusively through `InventoryFacade.applyStockMovementInCurrentTx()` using `SELECT ... FOR UPDATE` locks, `DECIMAL(28,10)` base quantities, `inventory.allow_negative_stock` guards, and `DECIMAL(18,4)` WAC recalculation.
- **Remaining Limitations:**
  - **`Inventory.reservedQuantity` is unused dead state**: Every read/check path subtracts `reservedQuantity`, **but zero code in `apps/api` ever increments or writes `reservedQuantity`** (always `0`).
  - `reorderLevel` is tenant-wide on `Product` rather than configurable per branch.

---

### 1.5 Stock Adjustments & Maker-Checker Approval
- **Module:** `inventory`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.stock_adjustments` (`StockAdjustment` with `stock_adjustments_immutable_trg`)
- **Backend File Paths:**
  - `apps/api/src/modules/inventory/{presentation/inventory.controller.ts,application/inventory.service.ts,infrastructure/prisma-inventory.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/stock-adjustments`, `POST /api/v1/stock-adjustments` (`Idempotency-Key`), `POST /api/v1/stock-adjustments/:id/approve`, `POST /api/v1/stock-adjustments/:id/reject`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/inventory/adjustments/{new/page.tsx,[id]/page.tsx}`
  - `apps/web/src/features/inventory/{stock-adjustments-tab.tsx,stock-adjustment-form-page.tsx,stock-adjustment-detail-page.tsx}`
- **Test File Paths:**
  - `apps/api/test/{milestone2-catalog-inventory-procurement.rls.spec.ts,shop-ops-phase4-stock-counts.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/milestone2-erp.spec.ts` (CI/source verified)
- **Evidence:** Multi-UOM adjustment entry, automatic WAC update on positive inbound adjustments, and `PENDING_APPROVAL -> APPROVED | REJECTED` workflow gated by `inventory.adjust.approve`.
- **Remaining Limitations:**
  - No `GET /api/v1/stock-adjustments/:id` endpoint exists; `stock-adjustment-detail-page.tsx` scans up to 5 list pages (`500` items) client-side to find a record.

---

### 1.6 Physical Stock Counting
- **Module:** `inventory` (`stock-counts`)
- **Implementation Status:** **Implemented with Risk**
- **Database Tables / Models:** `business.stock_counts` (`StockCount`), `business.stock_count_lines` (`StockCountLine`), `business.stock_count_entries` (`StockCountEntry`)
- **Backend File Paths:**
  - `apps/api/src/modules/inventory/{presentation/stock-counts.controller.ts,application/stock-counts.service.ts,domain/stock-count-calculator.ts,infrastructure/prisma-stock-count.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/stock-counts/suggestions`, `GET /api/v1/stock-counts`, `POST /api/v1/stock-counts`, `GET /api/v1/stock-counts/:id`, `GET /api/v1/stock-counts/:id/lines`, `POST /api/v1/stock-counts/:id/lines/:lineId/count`, `POST /api/v1/stock-counts/:id/submit`, `POST /api/v1/stock-counts/:id/recount`, `POST /api/v1/stock-counts/:id/approve` (`Idempotency-Key`), `POST /api/v1/stock-counts/:id/cancel`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/inventory/counts/[id]/page.tsx`
  - `apps/web/src/features/inventory/{stock-counts-tab.tsx,create-stock-count-dialog.tsx,stock-count-detail-page.tsx,stock-count-helpers.ts}`
- **Test File Paths:**
  - `apps/api/src/modules/inventory/{application/stock-counts.service.spec.ts,domain/stock-count-calculator.spec.ts}` (executed, passing)
  - `apps/web/src/features/inventory/stock-count-helpers.spec.ts` (executed, passing)
  - `apps/api/test/shop-ops-phase4-stock-counts.rls.spec.ts` (CI/source verified)
- **Evidence:** Supports `FULL`, `CYCLE`, `CATEGORY`, and `SPOT` counts, cycle-count candidate ranking, server-enforced blind count redaction (`redactLineForBlindCounter`), multi-attempt recount history, and idempotent variance approval posting `COUNT_CORRECTION` adjustments.
- **Remaining Limitations:**
  - **Performance Risk (`PERF-P2-02`):** `approveStockCount` (`stock-counts.service.ts:803-883`) executes `~5N` sequential SQL queries for `N` variance lines (up to `~2,500` round-trips for 500 variances).
  - Session creation caps seeded lines at `5,000` active SKUs (`prisma-stock-count.repository.ts:211`), and `varianceBaseQuantity` is diffed at count-entry time rather than re-diffed at final approval if concurrent sales occurred while awaiting approval.

---

### 1.7 Counter POS, Terminal PIN Lock & Atomic Checkout
- **Module:** `sales`, `cash-management` (terminals & approvals), `auth` (PIN login)
- **Implementation Status:** **Implemented with Risk**
- **Database Tables / Models:** `business.pos_terminals` (`PosTerminal`), `business.staff_pos_credentials` (`StaffPosCredential`), `business.sales` (`Sale`), `business.sale_items` (`SaleItem`), `business.discount_override_approvals` (`DiscountOverrideApproval`), `business.manager_approvals` (`ManagerApproval`), `platform.auth_refresh_tokens` (`session_kind = 'POS_PIN'`)
- **Backend File Paths:**
  - `apps/api/src/modules/sales/{presentation/sales.controller.ts,application/sales.service.ts,domain/sales-calculator.ts,infrastructure/prisma-sale.repository.ts}`
  - `apps/api/src/modules/cash-management/{presentation/pos-terminals.controller.ts,presentation/approvals.controller.ts,application/pos-access.facade.ts,application/approvals.facade.ts}`
  - `apps/api/src/modules/auth/{presentation/auth.controller.ts,application/auth.service.ts}`
- **API Endpoints:**
  - `POST /api/v1/auth/staff/pin-roster`, `POST /api/v1/auth/staff/pin-login`, `POST /api/v1/auth/staff/terminal-unbind`
  - `GET /api/v1/pos/terminals`, `POST /api/v1/pos/terminals`, `POST /api/v1/pos/terminals/:id/revoke`
  - `GET /api/v1/approvals/approvers`, `POST /api/v1/approvals`
  - `POST /api/v1/sales/calculate`, `POST /api/v1/sales/discount-overrides`, `POST /api/v1/sales/checkout` (`Idempotency-Key`), `GET /api/v1/sales`, `GET /api/v1/sales/:id`, `POST /api/v1/sales`, `PATCH /api/v1/sales/:id`, `POST /api/v1/sales/:id/void`
- **Frontend File Paths:**
  - `apps/web/src/app/(counter)/counter/page.tsx`
  - `apps/web/src/app/(admin)/admin/pos/page.tsx` (`4,096` LOC)
  - `apps/web/src/features/pos/{pos-catalog-grid.tsx,pos-cart-line-item.tsx,pos-change-pad.tsx,pos-confirm-sale-modal.tsx,pos-customer-picker.tsx,pos-held-carts.ts,pos-helpers.ts,use-barcode-scanner.ts}`
  - `apps/web/src/features/counter/counter-pin-pad.tsx`
- **Test File Paths:**
  - `apps/api/src/modules/sales/domain/sales-calculator.spec.ts` (executed, passing)
  - `apps/api/src/modules/cash-management/{application/pos-access.facade.spec.ts,domain/approval-binding.spec.ts}` (executed, passing)
  - `apps/web/src/features/pos/{pos-held-carts.spec.ts,pos-helpers.spec.ts}` (executed, passing)
  - `apps/api/test/{milestone3-sales-invoices-payments-portal.rls.spec.ts,shop-ops-phase2-cash-pin.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{milestone3-sales-pos.spec.ts,pos-cart-layout.spec.ts,pos-drawer-and-stock-guards.spec.ts}` (CI/source verified)
- **Evidence:** Registered counter tablets restrict `POS_PIN` logins to `POS_PIN_ALLOWED_PERMISSIONS` (13 frontline permissions) and bind to a branch/cash drawer. Checkout runs atomically inside `UnitOfWork` (`Sale -> Invoice -> SALE_OUT Stock -> Payment + Receipt + CashMovement -> Loyalty Earn -> AuditLog`) with payload-bound `Idempotency-Key` and single-use SHA-256-bound manager PIN overrides for excess discounts and credit limits.
- **Remaining Limitations:**
  - **Zero offline checkout capability (`P1` Myanmar operational risk):** No Service Worker or IndexedDB offline queue; every cart edit requires a live `POST /sales/calculate` response before `Complete Sale` enables.
  - **Frontend scaling limits (`PERF-P2-05`):** `/admin/pos/page.tsx` preloads at most `2,500` products (`25 × 100`) and hardcodes `limit: 100` on `customersQuery` (hiding customers `#101+` in POS picker).
  - **Local-only held carts:** Web POS stores held carts (`HOLD-01..20`) in `localStorage` rather than calling the backend's `POST /api/v1/sales` parked-draft endpoints, so held carts cannot transfer across counter tablets.
  - **No QR image display at checkout:** Wallet payment selection shows plain text KBZPay/WavePay phone & name rather than a scannable static MMQR/KBZPay QR image.

---

### 1.8 Sales & Backoffice / Historical Invoices
- **Module:** `invoices`, `receipts` (`print-logs`)
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.invoices` (`Invoice`), `business.invoice_items` (`InvoiceItem`), `business.invoice_discounts` (`InvoiceDiscount`), `business.document_print_logs` (`DocumentPrintLog`) — all protected by PostgreSQL immutability triggers.
- **Backend File Paths:**
  - `apps/api/src/modules/invoices/{presentation/invoices.controller.ts,application/invoices.service.ts,application/invoices.facade.ts,infrastructure/prisma-invoice.repository.ts}`
  - `apps/api/src/modules/receipts/{presentation/print-logs.controller.ts,application/print-logs.service.ts,infrastructure/prisma-print-log.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/invoices`, `GET /api/v1/invoices/:id`, `GET /api/v1/invoices/:id/print-data`, `POST /api/v1/invoices`, `PATCH /api/v1/invoices/:id`, `DELETE /api/v1/invoices/:id`, `POST /api/v1/invoices/:id/finalize` (`Idempotency-Key`), `POST /api/v1/invoices/:id/void`, `POST /api/v1/invoices/historical` (`Idempotency-Key`)
  - `GET /api/v1/print-logs`, `POST /api/v1/print-logs`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/invoices/{page.tsx,new/page.tsx,[id]/page.tsx}`
  - `apps/web/src/features/invoices/{invoice-create-page.tsx,invoice-detail-page.tsx}`
  - `apps/web/src/app/(admin)/admin/imports/page.tsx` (`Historical` manual paper invoice entry tab)
  - `apps/web/src/components/invoice-print-dialog.tsx`
- **Test File Paths:**
  - `apps/api/src/modules/invoices/application/invoices.facade.spec.ts` (executed, passing)
  - `apps/web/src/lib/print-helpers.spec.ts` (executed, passing)
  - `apps/api/test/{milestone3-sales-invoices-payments-portal.rls.spec.ts,milestone4-portal-loyalty-storage-imports.rls.spec.ts,shop-ops-phase7-pos-prints-dashboard.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{milestone3-sales-pos.spec.ts,milestone4-loyalty-imports.spec.ts}` (CI/source verified)
- **Evidence:** Enforces PostgreSQL trigger immutability on finalized/migrated invoices, configurable void window (`invoices.void_window_hours`) with `DailyClosing` period-lock checks, zero-stock/zero-loyalty historical AR migration (`HISTORICAL_MANUAL`), 80mm/58mm/A4 print dialog, and manager-approved reprint tracking (`*** REPRINT #N ***`).
- **Remaining Limitations:**
  - `PATCH /api/v1/invoices/:id` (edit `DRAFT` invoice) has no Web UI screen.
  - `invoice-detail-page.tsx:150` calls `POST /invoices/:id/finalize` with `{}` (no payment tender inputs), so walk-in `DRAFT` invoices cannot be finalized from Backoffice (`WALK_IN_REQUIRES_FULL_PAYMENT`).
  - `InvoicePrintDialog` omits `tenantNameSecondary` from the printed receipt header and strips `/ ${nameSecondary}` from line descriptions (`print-helpers.ts:6-17`).

---

### 1.9 Sales Returns
- **Module:** `invoices` (`sales-returns`)
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.sales_returns` (`SalesReturn`), `business.sales_return_items` (`SalesReturnItem`), `business.customer_credits` (`CustomerCredit`)
- **Backend File Paths:**
  - `apps/api/src/modules/invoices/{presentation/sales-returns.controller.ts,application/invoices.service.ts,domain/sales-return-calculator.ts}`
- **API Endpoints:**
  - `GET /api/v1/sales-returns`, `GET /api/v1/sales-returns/:id`, `POST /api/v1/sales-returns` (`Idempotency-Key`, `@RequirePermissionOrApproval("invoices.void")`)
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/invoices/returns/[id]/page.tsx`
  - `apps/web/src/features/invoices/{invoice-detail-page.tsx,sales-return-detail-page.tsx}`
- **Test File Paths:**
  - `apps/api/src/modules/invoices/domain/sales-return-calculator.spec.ts` (executed, passing)
  - `apps/api/test/milestone3-sales-invoices-payments-portal.rls.spec.ts` (CI/source verified)
  - `apps/web/e2e/milestone3-sales-pos.spec.ts` (CI/source verified)
- **Evidence:** Partial/full line return quantity guards, proportional discount & tax refund math, automatic open-AR reduction before net refund settlement (`CASH_REFUND` posting `CashMovement` on `CASH` or digital methods vs `CREDIT_NOTE`), `RETURN_IN` stock restoration, and proportional loyalty point clawback.
- **Remaining Limitations:**
  - `invoice-detail-page.tsx:233` validates return quantities with `/^\d+(?:\.\d{1,2})?$/`, capping Web UI return quantities at `2dp` even when tenant `quantityScale` is `3` or `4`.
  - `@RequirePermissionOrApproval` has a multi-role branch narrowing bug (`SEC-P2-01`) when a staff user is `Manager@BranchA` + `Cashier@BranchB`.

---

### 1.10 Customer Payments, Multi-Invoice Allocations & Receipts
- **Module:** `payments`, `receipts`, `settings` (`payment-methods`)
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.payments` (`Payment`), `business.payment_allocations` (`PaymentAllocation`), `business.receipts` (`Receipt`), `business.customer_credits` (`CustomerCredit`), `business.settings` (`payments.methods`)
- **Backend File Paths:**
  - `apps/api/src/modules/payments/{presentation/payments.controller.ts,application/payments.service.ts,domain/payment-allocator.ts,infrastructure/prisma-payment.repository.ts}`
  - `apps/api/src/modules/receipts/{presentation/receipts.controller.ts,application/receipts.service.ts,infrastructure/prisma-receipt.repository.ts}`
  - `apps/api/src/modules/settings/domain/payment-methods-config.ts`
- **API Endpoints:**
  - `GET /api/v1/payments`, `GET /api/v1/payments/:id`, `POST /api/v1/payments` (`Idempotency-Key`), `POST /api/v1/payments/:id/allocate` (`Idempotency-Key`), `POST /api/v1/payments/:id/reverse` (`Idempotency-Key`, `@RequirePermissionOrApproval("payments.reverse")`)
  - `GET /api/v1/receipts`, `GET /api/v1/receipts/:id`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/payments/{page.tsx,[id]/page.tsx,receipts/[id]/page.tsx}`
  - `apps/web/src/features/payments/{payment-detail-page.tsx,receipt-detail-page.tsx}`
  - `apps/web/src/components/receipt-print-dialog.tsx`
- **Test File Paths:**
  - `apps/api/src/modules/payments/{application/payments.service.spec.ts,domain/payment-allocator.spec.ts}` (executed, passing)
  - `apps/api/src/modules/receipts/presentation/receipts.controller.spec.ts` (executed, passing)
  - `apps/api/src/modules/settings/domain/payment-methods-config.spec.ts` (executed, passing)
  - `apps/api/test/{milestone3-sales-invoices-payments-portal.rls.spec.ts,shop-ops-phase6-credit-statements.rls.spec.ts}` (CI/source verified)
- **Evidence:** Supports explicit multi-invoice N:M `allocations` or `autoAllocate: true` (oldest due first), `OVERPAYMENT` `CustomerCredit` minting, FIFO `CREDIT_NOTE` & `LOYALTY` tenders, immutable `Receipt` generation with `receivedByName`, and auditable `reversePayment` restoring invoice AR, credits, loyalty, and open drawer cash.
- **Remaining Limitations:**
  - No dedicated `WAVEPAY` enum value in `CustomerPaymentMethod` (WavePay collections must use `MMQR` or relabeled `OTHER`).
  - `/admin/payments/page.tsx` loads `limit: 50` without pagination controls for page 2+.

---

### 1.11 Cash Drawers, Cashier Sessions & Daily Closing
- **Module:** `cash-management`
- **Implementation Status:** **Implemented with Risk**
- **Database Tables / Models:** `business.cash_drawers` (`CashDrawer`), `business.cashier_sessions` (`CashierSession`), `business.cash_counts` (`CashCount`), `business.cash_movements` (`CashMovement`), `business.daily_closings` (`DailyClosing`), `business.daily_closing_snapshots` (`DailyClosingSnapshot`); *unused tables:* `business.cash_denominations`, `business.cash_count_lines`.
- **Backend File Paths:**
  - `apps/api/src/modules/cash-management/presentation/{cash-drawers.controller.ts,cashier-sessions.controller.ts,daily-closings.controller.ts}`
  - `apps/api/src/modules/cash-management/application/{cash-management.service.ts,cash-management.facade.ts,daily-closings.service.ts}`
  - `apps/api/src/modules/cash-management/domain/{cash-calculator.ts,daily-closing-calculator.ts}`
  - `apps/api/src/modules/cash-management/infrastructure/prisma-cash-management.repository.ts`
- **API Endpoints:**
  - `GET /api/v1/cash/drawers`, `POST /api/v1/cash/drawers`, `PATCH /api/v1/cash/drawers/:id`
  - `GET /api/v1/cashier-sessions/current`, `GET /api/v1/cashier-sessions`, `POST /api/v1/cashier-sessions/open`, `GET /api/v1/cashier-sessions/:id/summary`, `POST /api/v1/cashier-sessions/:id/cash-movements`, `POST /api/v1/cashier-sessions/:id/close`, `POST /api/v1/cashier-sessions/:id/review`, `POST /api/v1/cashier-sessions/:id/closing-corrections`
  - `GET /api/v1/daily-closings/preview`, `GET /api/v1/daily-closings`, `GET /api/v1/daily-closings/:id`, `POST /api/v1/daily-closings/confirm` (`Idempotency-Key`), `POST /api/v1/daily-closings/:id/reopen` (`Idempotency-Key`)
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/cash/{page.tsx,sessions/[id]/page.tsx,closings/[id]/page.tsx}`
  - `apps/web/src/features/cash/{cash-session-open-dialog.tsx,cash-session-close-dialog.tsx,cash-movement-dialog.tsx,daily-closing-tab.tsx,cash-setup-tab.tsx,manager-approval-modal.tsx}`
- **Test File Paths:**
  - `apps/api/src/modules/cash-management/{application/cash-management.facade.spec.ts,domain/cash-calculator.spec.ts,domain/daily-closing-calculator.spec.ts}` (executed, passing)
  - `apps/web/src/features/cash/cash-helpers.spec.ts` (executed, passing)
  - `apps/api/test/{shop-ops-phase2-cash-pin.rls.spec.ts,shop-ops-phase3-daily-closing.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/pos-drawer-and-stock-guards.spec.ts` (CI/source verified)
- **Evidence:** Partial unique indexes enforce 1 open session per drawer and per cashier/branch; supports `CASH_DROP`/`OTHER_CASH_IN`, shift `HANDOVER` vs `END_OF_DAY` close, manager variance review & post-close corrections, and `Asia/Yangon` `DailyClosing` confirmation locking historical business dates against backdated financial mutations.
- **Remaining Limitations:**
  - **Security Risk (`SEC-P1-01` & `SEC-P2-02`):** `GET /daily-closings*` and `GET /cashier-sessions*` omit `@RequirePermissions`, enabling multi-role cross-branch read leakage; `GET /cash/drawers` lacks a permission check; `POST /cashier-sessions/:id/closing-corrections` lacks `Idempotency-Key`.
  - **Denomination tables unimplemented:** Migration `0010_simple_cash_count` switched open/close to lump-sum cash totals; `CashDenomination` and `CashCountLine` have zero endpoints, seeded MMK notes, or UI.

---

### 1.12 Customer Management, AR Credit & Mobile Portal Provisioning
- **Module:** `customers`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.customers` (`Customer`), `business.customer_users` (`CustomerUser`), `business.customer_user_preferences` (`CustomerUserPreference`), `business.customer_refresh_tokens` (`CustomerRefreshToken`), `business.customer_credits` (`CustomerCredit`)
- **Backend File Paths:**
  - `apps/api/src/modules/customers/{presentation/customers.controller.ts,presentation/portal-customers.controller.ts,application/customers.service.ts,application/portal-customers.service.ts,domain/customer-statement.calculator.ts,infrastructure/prisma-customer.repository.ts,infrastructure/prisma-customer-portal.repository.ts}`
- **API Endpoints:**
  - Admin: `GET /api/v1/customers`, `GET /api/v1/customers/:id`, `POST /api/v1/customers`, `PATCH /api/v1/customers/:id`, `GET /api/v1/customers/:id/credits`, `GET /api/v1/customers/:id/statement`, `POST /api/v1/customers/:id/portal-access`, `PATCH /api/v1/customers/:id/portal-access`, `DELETE /api/v1/customers/:id/portal-access`
  - Portal: `GET /api/v1/portal/me`, `GET/PATCH /api/v1/portal/me/preferences`, `GET /api/v1/portal/invoices`, `GET /api/v1/portal/invoices/:id`, `GET /api/v1/portal/receipts`, `GET /api/v1/portal/receipts/:id`, `GET /api/v1/portal/loyalty`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/customers/{page.tsx,new/page.tsx,[id]/page.tsx,[id]/edit/page.tsx,[id]/statement/page.tsx}`
  - `apps/web/src/features/customers/{customer-form-page.tsx,customer-detail-page.tsx,customer-statement-page.tsx}`
- **Test File Paths:**
  - `apps/api/src/modules/customers/domain/customer-statement.calculator.spec.ts` (executed, passing)
  - `apps/api/test/{milestone3-sales-invoices-payments-portal.rls.spec.ts,milestone4-portal-loyalty-storage-imports.rls.spec.ts,shop-ops-phase6-credit-statements.rls.spec.ts}` (CI/source verified)
- **Evidence:** Auto-sequenced `CUST-` codes (`0015`), protected `WALK-IN` guard, `creditLimit` + `creditDays` enforcement with manager PIN override, printable chronological AR statements, and full staff UI modal (`customer-detail-page.tsx:666-745`) to provision `CustomerUser` phone + 6–12 digit passcodes, rotate forgotten passcodes, clear lockouts, and revoke sessions.
- **Remaining Limitations:**
  - `GET /customers/:id/statement` (without date range) and `GET /customers/:id/credits` are unpaginated (`PERF-P2-04`).
  - `DELETE /customers/:id/portal-access` is not wired in Web UI (staff toggle `isActive` via `PATCH`), and passcode delivery to customers is manual (no SMS gateway).

---

### 1.13 Loyalty Points & Point Lots
- **Module:** `loyalty`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `business.loyalty_programs` (`LoyaltyProgram`), `business.loyalty_rules` (`LoyaltyRule`), `business.loyalty_accounts` (`LoyaltyAccount`), `business.loyalty_transactions` (`LoyaltyTransaction`), `business.loyalty_point_lots` (`LoyaltyPointLot`)
- **Backend File Paths:**
  - `apps/api/src/modules/loyalty/{presentation/loyalty.controller.ts,application/loyalty.service.ts,application/loyalty.facade.ts,domain/loyalty-calculator.ts,infrastructure/prisma-loyalty.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/loyalty/program`, `PUT /api/v1/loyalty/program`, `GET /api/v1/loyalty/rules`, `POST /api/v1/loyalty/rules`, `PATCH /api/v1/loyalty/rules/:id`, `GET /api/v1/loyalty/accounts/:customerId`, `POST /api/v1/loyalty/adjustments` (`Idempotency-Key`), `POST /api/v1/loyalty/expire-sweep`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/loyalty/page.tsx`
  - `apps/mobile/lib/features/portal/presentation/portal_loyalty_screen.dart`
- **Test File Paths:**
  - `apps/api/src/modules/loyalty/domain/loyalty-calculator.spec.ts` (executed, passing)
  - `apps/api/test/milestone4-portal-loyalty-storage-imports.rls.spec.ts` (CI/source verified)
  - `apps/web/e2e/milestone4-loyalty-imports.spec.ts` (CI/source verified)
- **Evidence:** Points earned strictly on paid `LIVE_SALE` allocations, FEFO/FIFO point-lot redemption, `maxRedeemPercent` cap, proportional return clawback, and chunked manual expiry sweep (`2,000` accounts/run).
- **Remaining Limitations:**
  - **No automatic scheduled cron** runs `expire-sweep` (lots expire only when a staff member triggers `POST /loyalty/expire-sweep` or lazily when a customer's loyalty account is mutated on write).
  - `LoyaltyRuleType.BONUS` is supported in `loyalty-calculator.ts` but omitted from `/admin/loyalty/page.tsx` rule-type `<Select>`.

---

### 1.14 Supplier Management, Purchase Orders, GRNs, Supplier Bills & Purchase Returns
- **Module:** `suppliers`, `purchases`
- **Implementation Status:** Suppliers, POs, GRNs & Supplier Invoices/Payments: **Implemented** · Purchase Returns: **Partially Implemented**
- **Database Tables / Models:** `business.suppliers` (`Supplier`), `business.supplier_products` (`SupplierProduct`), `business.purchases` (`Purchase`), `business.purchase_items` (`PurchaseItem`), `business.goods_receipts` (`GoodsReceipt`), `business.goods_receipt_items` (`GoodsReceiptItem`), `business.supplier_invoices` (`SupplierInvoice`), `business.supplier_payments` (`SupplierPayment`), `business.purchase_payments` (`PurchasePayment`), `business.purchase_returns` (`PurchaseReturn`), `business.purchase_return_items` (`PurchaseReturnItem`)
- **Backend File Paths:**
  - `apps/api/src/modules/suppliers/{presentation/suppliers.controller.ts,application/suppliers.service.ts,domain/supplier-statement.calculator.ts,infrastructure/prisma-supplier.repository.ts}`
  - `apps/api/src/modules/purchases/presentation/{purchases.controller.ts,goods-receipts.controller.ts,supplier-invoices.controller.ts,supplier-payments.controller.ts}`
  - `apps/api/src/modules/purchases/{application/purchases.service.ts,domain/purchase-calculator.ts,domain/supplier-payment-planner.ts,infrastructure/prisma-purchase.repository.ts}`
- **API Endpoints:**
  - Suppliers: `GET /api/v1/suppliers`, `GET /api/v1/suppliers/:id`, `GET /api/v1/suppliers/:id/statement`, `POST /api/v1/suppliers`, `PATCH /api/v1/suppliers/:id`, `GET/POST /api/v1/suppliers/:id/products`, `PATCH/DELETE /api/v1/suppliers/:id/products/:productId`
  - Purchases & AP: `GET /api/v1/purchases`, `GET /api/v1/purchases/:id`, `POST /api/v1/purchases`, `POST /api/v1/purchases/:id/approve`, `POST /api/v1/purchases/:id/cancel`, `POST /api/v1/purchases/:id/receive` (`Idempotency-Key`), `GET /api/v1/purchases/:id/goods-receipts`, `GET /api/v1/goods-receipts`, `GET /api/v1/goods-receipts/:id`, `POST /api/v1/purchases/:id/invoices` (`Idempotency-Key`), `GET /api/v1/supplier-invoices`, `GET /api/v1/supplier-invoices/:id`, `POST /api/v1/supplier-invoices/:id/void`, `POST /api/v1/purchases/:id/payments` (`Idempotency-Key`), `GET /api/v1/supplier-payments`, `GET /api/v1/supplier-payments/:id`, `POST /api/v1/supplier-payments` (`Idempotency-Key`), `GET /api/v1/purchases/:id/returns`, `POST /api/v1/purchases/:id/returns` (`Idempotency-Key`)
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/purchases/{page.tsx,new/page.tsx,[id]/page.tsx,payments/new/page.tsx,payments/[id]/page.tsx}`
  - `apps/web/src/app/(admin)/admin/purchases/suppliers/{new/page.tsx,[id]/page.tsx,[id]/edit/page.tsx,[id]/statement/page.tsx}`
  - `apps/web/src/features/purchases/{purchase-create-page.tsx,purchase-detail-page.tsx,supplier-form-page.tsx,supplier-detail-page.tsx,supplier-statement-page.tsx,supplier-payment-form-page.tsx,supplier-payment-detail-page.tsx}`
- **Test File Paths:**
  - `apps/api/src/modules/suppliers/domain/supplier-statement.calculator.spec.ts` (executed, passing)
  - `apps/api/src/modules/purchases/{application/purchases.service.spec.ts,domain/purchase-calculator.spec.ts,domain/supplier-payment-planner.spec.ts}` (executed, passing)
  - `apps/web/src/features/purchases/{credit-helpers.spec.ts,purchase-workflow-helpers.spec.ts}` (executed, passing)
  - `apps/api/test/{milestone2-catalog-inventory-procurement.rls.spec.ts,phase4-procurement-attachments.rls.spec.ts,shop-ops-phase6-credit-statements.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{milestone2-erp.spec.ts,phase4-procurement-attachments.spec.ts}` (CI/source verified)
- **Evidence:** Full `ADR-0015` 3-way procurement architecture: PO creation & `purchases.approve` gate -> partial/full GRN (`PURCHASE_IN` stock + `4dp` WAC recalculation) -> `SupplierInvoice` with term derivation -> multi-invoice `SupplierPayment` (`autoAllocate` or manual) with optional cash-drawer `SUPPLIER_PAYMENT` deduction -> printable Supplier Statements and overdue AP banners.
- **Remaining Limitations:**
  - **Purchase Returns (`Partially Implemented`):** When returning goods on an already-paid PO (`totalReturnAmount > outstandingAmount`), `PurchaseReturn.refundDueAmount` records the excess, **but there is no supplier cash-refund receipt or supplier debit-note ledger** to collect or apply `refundDueAmount` to future POs.
  - **No AP payment reversal:** `PurchasePayment` and `SupplierPayment` have no reversal/void endpoint if recorded in error.
  - No `PATCH /api/v1/purchases/:id` draft-edit endpoint; `POST /api/v1/purchases` lacks `Idempotency-Key`; `PurchaseCreatePage` preloads only `limit: 100` products and does not auto-prefill `SupplierProduct.lastPurchasePrice`.

---

### 1.15 Expenses
- **Module:** `expenses`
- **Implementation Status:** **Implemented with Risk**
- **Database Tables / Models:** `business.expense_categories` (`ExpenseCategory`), `business.expenses` (`Expense` with `expenses_immutability_trg`), `business.file_attachments` (`purpose = EXPENSE`)
- **Backend File Paths:**
  - `apps/api/src/modules/expenses/{presentation/expense-categories.controller.ts,presentation/expenses.controller.ts,application/expenses.service.ts,domain/expense-validator.ts,infrastructure/prisma-expense.repository.ts}`
- **API Endpoints:**
  - `GET/POST /api/v1/expense-categories`, `PATCH /api/v1/expense-categories/:id`
  - `GET /api/v1/expenses`, `GET /api/v1/expenses/:id`, `POST /api/v1/expenses` (`Idempotency-Key`), `POST /api/v1/expenses/:id/void` (`Idempotency-Key`), `POST /api/v1/expenses/:id/attachment`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/expenses/{page.tsx,new/page.tsx,[id]/page.tsx}`
- **Test File Paths:**
  - `apps/api/src/modules/expenses/domain/expense-validator.spec.ts` (executed, passing)
  - `apps/api/test/milestone5-expenses-reports-hardening.rls.spec.ts` (CI/source verified)
  - `apps/web/e2e/milestone5-expenses-reports-settings.spec.ts` (CI/source verified)
- **Evidence:** Bilingual categories, payment method tracking (`CASH` integrates with open `CashierSession` `CASH_EXPENSE` and compensating `OTHER_CASH_IN` on void), verified receipt image/PDF attachments, and `DailyClosing` period-lock enforcement.
- **Remaining Limitations:**
  - **Security Risk (`SEC-P1-01`):** `GET /api/v1/expenses` and `GET /api/v1/expenses/:id` omit `@RequirePermissions`, permitting multi-role cross-branch expense read leakage.
  - **Idempotency Bug (`SEC-P2-06`):** `apps/web/src/app/(admin)/admin/expenses/[id]/page.tsx:93` generates a fresh UUID per void attempt inside `mutationFn`.

---

### 1.16 Financial & Operational Reports
- **Module:** `reports`
- **Implementation Status:** **Partially Implemented** (13 operational & P&L reports complete; Balance Sheet & standalone Tax Filing Report missing)
- **Database Tables / Models:** Read-only aggregations across 22 `business.*` transactional tables.
- **Backend File Paths:**
  - `apps/api/src/modules/reports/{presentation/reports.controller.ts,application/reports.service.ts,domain/report-calculator.ts,infrastructure/prisma-report.repository.ts}`
- **API Endpoints:**
  - `GET /api/v1/reports/owner-dashboard`, `GET /api/v1/reports/dashboard`, `GET /api/v1/reports/sales-summary`, `GET /api/v1/reports/profit-loss`, `GET /api/v1/reports/purchases-summary`, `GET /api/v1/reports/cash-flow`, `GET /api/v1/reports/inventory-valuation`, `GET /api/v1/reports/stock-movements`, `GET /api/v1/reports/ar-aging`, `GET /api/v1/reports/ap-aging`, `GET /api/v1/reports/supplier-dues`, `GET /api/v1/reports/expenses`, `GET /api/v1/reports/loyalty`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/page.tsx` & `apps/web/src/features/dashboard/owner-overview-section.tsx`
  - `apps/web/src/app/(admin)/admin/reports/page.tsx` (`2,452` LOC, 10 report tabs + CSV export + print)
  - `apps/web/src/features/reports/{report-tabs.tsx,report-export.ts}`
- **Test File Paths:**
  - `apps/api/src/modules/reports/{domain/report-calculator.spec.ts,presentation/reports.controller.spec.ts}` (executed, passing)
  - `apps/web/src/features/reports/report-export.spec.ts` (executed, passing)
  - `apps/api/test/{milestone5-expenses-reports-hardening.rls.spec.ts,shop-ops-phase7-pos-prints-dashboard.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/milestone5-expenses-reports-settings.spec.ts` (CI/source verified)
- **Evidence:** Tenant-timezone (`Asia/Yangon`) bounded queries (`<= 366` days), WAC-based COGS & gross/net operating profit (`profit-loss`), AR/AP 5-bucket aging, cash flow reconciliation, Owner remote-oversight dashboard, and UTF-8 BOM + formula-sanitized client CSV export (including multi-page fetch up to `10,000` rows for Inventory Valuation).
- **Remaining Limitations:**
  - No double-entry Chart of Accounts / General Ledger / **Balance Sheet**.
  - No standalone **Commercial Tax Filing Report** (output tax vs input tax / taxable vs exempt schedule).

---

### 1.17 Staff Management, Roles & Permissions, Branches & Audit Logs
- **Module:** `users`, `roles`, `permissions`, `branches`, `audit-logs`
- **Implementation Status:**
  - Staff Management: **Implemented with Risk**
  - Roles & Permissions (42 permissions, 5 system templates): **Implemented with Risk**
  - Branch Management (`maxBranches` quota enforced): **Implemented**
  - Audit Logs: **Implemented**
- **Database Tables / Models:**
  - Platform DB: `platform.users`, `platform.tenant_memberships`, `platform.staff_invitations`, `platform.user_preferences`, `platform.auth_refresh_tokens`, `platform.platform_audit_logs`
  - Business DB: `business.roles`, `business.permissions`, `business.role_permissions`, `business.membership_role_assignments`, `business.staff_pos_credentials`, `business.branches`, `business.audit_logs`
- **Backend File Paths:**
  - `apps/api/src/modules/users/**`, `apps/api/src/modules/roles/**`, `apps/api/src/modules/permissions/**`, `apps/api/src/modules/branches/**`, `apps/api/src/modules/audit-logs/**`
  - `apps/api/src/common/domain/{rbac-catalog.ts,branch-scope.ts}`, `apps/api/src/common/presentation/guards/permission.guard.ts`
- **API Endpoints:**
  - Staff: `GET/POST /api/v1/users`, `PATCH /api/v1/users/:membershipId`, `GET/POST /api/v1/users/invitations`, `POST /api/v1/auth/staff/accept-invitation`, `PUT/DELETE /api/v1/users/:membershipId/pos-pin`, `GET/PATCH /api/v1/users/me/profile`, `POST /api/v1/users/me/change-password`, `POST /api/v1/users/me/revoke-all-sessions`, `GET /api/v1/users/me/mfa`, `POST /api/v1/users/me/mfa/{enroll,confirm,disable}`, `PUT/DELETE /api/v1/users/me/pos-pin`, `GET/PATCH /api/v1/users/me/preferences`
  - RBAC: `GET /api/v1/permissions`, `GET/POST /api/v1/roles`, `PATCH/DELETE /api/v1/roles/:id`
  - Branches: `GET/POST /api/v1/branches`, `GET/PATCH/DELETE /api/v1/branches/:id`
  - Audit: `GET /api/v1/audit-logs`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/users/{page.tsx,new/page.tsx,[id]/page.tsx,roles/new/page.tsx,roles/[id]/page.tsx}`
  - `apps/web/src/app/(admin)/admin/profile/page.tsx`
  - `apps/web/src/app/(admin)/admin/branches/{page.tsx,new/page.tsx,[id]/page.tsx}`
  - `apps/web/src/app/(admin)/admin/audit-logs/page.tsx`
- **Test File Paths:**
  - `apps/api/src/modules/users/{application/users.service.spec.ts,infrastructure/prisma-users.repository.spec.ts}` (executed, passing)
  - `apps/api/src/modules/roles/application/{roles.service.spec.ts,rbac-catalog-sync.service.spec.ts}` (executed, passing)
  - `apps/api/src/modules/branches/application/branches.service.spec.ts` (executed, passing — 17 tests including uncommitted `maxBranches` quota specs)
  - `apps/api/src/common/{domain/branch-scope.spec.ts,presentation/guards/permission.guard.spec.ts,application/audit-sanitizer.spec.ts}` (executed, passing)
  - `apps/api/test/{tenant-isolation.rls.spec.ts,integration/roles-permissions-customization.rls.spec.ts,integration/shop-profile-user-profile.rls.spec.ts}` (CI/source verified)
  - `apps/web/e2e/{admin-auth.spec.ts,staff-permissions.spec.ts}` (CI/source verified)
- **Evidence:** Direct staff onboarding (`POST /users`), anti-escalation role editing, last-owner protection, TOTP MFA with replay counter protection, POS PIN hashing, advisory-locked `maxBranches` enforcement (`pg_advisory_xact_lock`), and field-level before/after audit diff inspection.
- **Remaining Limitations:**
  - **Broken Staff Invitations (`P1`):** `InMemoryInvitationDeliveryAdapter` sends zero emails in production and discards invite tokens; `POST /auth/staff/accept-invitation` requires `@RequireAudience("STAFF")` (blocking brand-new users with 0 prior memberships); and `apps/web` has no `/accept-invitation` page.
  - **Zero Password or MFA Recovery (`P1`):** No forgot-password flow, no Owner/Super-Admin password reset endpoint, and no TOTP MFA backup recovery codes.
  - **`maxUsers` Quota Bypasses (`P1`):** `inviteUser` and `updateUser` (reactivating a `SUSPENDED` member to `ACTIVE`) bypass `SubscriptionPlan.maxUsers`.
  - **Multi-Role Branch Scope Gap (`SEC-P1-01`):** Four controllers omitting `@RequirePermissions` skip route-permission branch narrowing.

---

### 1.18 Excel/CSV Import Pipeline & Async Background Jobs (`JobsModule`)
- **Module:** `imports`, `jobs` (untracked working-tree module)
- **Implementation Status:** **Partially Implemented** (with **P0 UI-vs-Backend column mismatch defect** and **P1 volatile in-memory job queue**)
- **Database Tables / Models:** `business.import_batches` (`ImportBatch`); `JobsModule` has **no database table** (100% volatile Node memory).
- **Backend File Paths:**
  - `apps/api/src/modules/imports/{presentation/imports.controller.ts,application/imports.service.ts,domain/spreadsheet-parser.ts,infrastructure/prisma-import-batch.repository.ts}`
  - `apps/api/src/modules/jobs/{presentation/jobs.controller.ts,application/jobs.service.ts,domain/report-export-formatter.ts,infrastructure/fair-tenant-job-queue.service.ts}`
- **API Endpoints:**
  - `POST /api/v1/imports/excel/preview`, `POST /api/v1/imports/excel/commit` (`Idempotency-Key`), `GET /api/v1/imports/excel`, `GET /api/v1/imports/excel/:batchId`
  - `POST /api/v1/jobs`, `GET /api/v1/jobs`, `GET /api/v1/jobs/:id`, `POST /api/v1/jobs/:id/cancel`
- **Frontend File Paths:**
  - `apps/web/src/app/(admin)/admin/imports/{page.tsx,[id]/page.tsx}` (zero UI wiring to `/api/v1/jobs`)
- **Test File Paths:**
  - `apps/api/src/modules/imports/{domain/spreadsheet-parser.spec.ts,presentation/imports.controller.spec.ts}` (executed, passing)
  - `apps/api/src/modules/jobs/{application/jobs.service.spec.ts,domain/report-export-formatter.spec.ts,infrastructure/fair-tenant-job-queue.service.spec.ts,presentation/jobs.controller.spec.ts}` (executed, passing)
  - `apps/api/test/milestone4-portal-loyalty-storage-imports.rls.spec.ts` (CI/source verified)
  - `apps/web/e2e/milestone4-loyalty-imports.spec.ts` (CI/source verified)
- **Evidence:** Custom zero-dependency `.xlsx`/`.csv` parser blocks ZIP bombs, XXE, `.xlsm` macros, and formula injection across `PRODUCTS`, `OPENING_STOCK`, `CUSTOMERS`, and `HISTORICAL_INVOICES` (up to `5,000` rows).
- **Remaining Limitations:**
  - **P0 Defect:** `/admin/imports/page.tsx:73-86` instructs users to upload `quantity_on_hand` for `OPENING_STOCK` (backend requires `quantity`) and `grand_total` for `HISTORICAL_INVOICES` (backend requires `unit_code`, `quantity`, `unit_price`), causing 100% row rejection if followed; zero downloadable sample `.xlsx`/`.csv` templates exist.
  - **P1 Performance/Timeout Defect (`PERF-P1-02`):** `commitImport` runs `5,000–25,000` sequential SQL queries in a `60s` DB transaction while `main.ts` aborts HTTP requests at `35s`.
  - **P1 Serverless/Multi-Pod Defect (`PERF-P1-01`):** `FairTenantJobQueueService` stores jobs in process RAM and dispatches via `setImmediate`, breaking on Vercel Serverless freeze, multi-pod polling (`404 JOB_NOT_FOUND`), and pod restarts, and `JobsService` truncates `inventory-valuation` exports to 100 rows.
  - Master-data exports (products, customers, suppliers, invoices) and imports for suppliers, categories, brands, units, and unit conversions are missing.

---

## 2. Customer Mobile Portal, Multi-Tenancy, SaaS Control Plane & Myanmar Localization

### 2.1 Customer Mobile Portal (`apps/mobile`)
- **Module:** `apps/mobile` (Flutter iOS & Android only — zero Staff POS screens per `ADR-0013`)
- **Implementation Status:** **Implemented with Risk** (feature-complete for single white-label shop; commercial multi-tenant distribution bottleneck)
- **Database Tables / Models:** `business.customers`, `business.customer_users`, `business.customer_user_preferences`, `business.customer_refresh_tokens`, `business.invoices`, `business.receipts`, `business.loyalty_accounts`, `business.loyalty_transactions`
- **Backend File Paths:** `apps/api/src/modules/customers/presentation/portal-customers.controller.ts`, `apps/api/src/modules/auth/presentation/auth.controller.ts`
- **API Endpoints:** `POST /api/v1/auth/portal/{login,refresh,logout}`, `GET /api/v1/portal/me`, `GET/PATCH /api/v1/portal/me/preferences`, `GET /api/v1/portal/invoices`, `GET /api/v1/portal/invoices/:id`, `GET /api/v1/portal/receipts`, `GET /api/v1/portal/receipts/:id`, `GET /api/v1/portal/loyalty`
- **Frontend File Paths:**
  - `apps/mobile/lib/{main.dart,app.dart}`
  - `apps/mobile/lib/core/{config/app_config.dart,network/api_client.dart,router/app_router.dart,l10n/app_l10n.dart,money/money_formatter.dart,security/token_storage.dart,theme/app_theme.dart,widgets/*}`
  - `apps/mobile/lib/features/auth/presentation/{auth_controller.dart,login_screen.dart}`
  - `apps/mobile/lib/features/portal/presentation/{portal_shell_screen.dart,portal_overview_screen.dart,portal_invoices_screen.dart,portal_receipts_screen.dart,portal_loyalty_screen.dart}`
- **Test File Paths:**
  - `apps/mobile/test/unit/*_test.dart` (9 files — executed, passing)
  - `apps/mobile/test/widget/*_test.dart` (10 files — executed, passing)
  - `apps/mobile/test/{v33_visual_qa_test.dart,golden/v33_screens_golden_test.dart}` (2 files — executed, passing; **139 total Flutter tests passed**)
- **Evidence:** Phone + Passcode login, single-flight token refresh, offline cold-start session preservation (`SplashOfflineRecovery`), 4-tab Liquid Mist Wave 3B floating glass navigation (`Overview`, `Invoices`, `Receipts`, `Loyalty`), `>25`-item pagination, `EN`/`MY` localization at `2.0x` text scale, Android `FLAG_SECURE` + iOS app-switcher privacy veil.
- **Remaining Limitations:**
  - **Multi-Tenant Distribution Risk:** Release binaries require compile-time `--dart-define=TENANT_CODE=...`, binding each app build to one shop (unscalable to 50+ SaaS shops on Apple App Store without dynamic shop code/QR binding).
  - No local SQLite/encrypted snapshot cache for offline invoice/loyalty viewing, no server-side search query on Invoices/Receipts, no PDF receipt sharing to Viber, no push notifications, and no in-app passcode change.

---

### 2.2 Multi-Tenant Dual-DB Routing, PostgreSQL `FORCE RLS`, Cache & Storage Isolation
- **Module:** `common/infrastructure/{database,cache,security}`, `attachments`, `infrastructure/database`
- **Implementation Status:** **Implemented**
- **Database Tables / Models:** `10` Platform DB tables (`platform.*`) + `68` Business DB tables (`business.*` — **68/68** verified with `tenant_id`, composite FKs `(tenant_id, ref_id)`, `ENABLE ROW LEVEL SECURITY`, and `FORCE ROW LEVEL SECURITY`).
- **Backend File Paths:**
  - `apps/api/src/common/infrastructure/database/{platform-prisma.service.ts,tenant-connection-manager.service.ts,unit-of-work.service.ts,pg-pool.config.ts,idempotency.service.ts,number-sequence.service.ts}`
  - `apps/api/src/common/infrastructure/cache/tenant-cache.service.ts`
  - `apps/api/src/common/infrastructure/security/redis-rate-limit.store.ts`
  - `apps/api/src/common/presentation/guards/{jwt-auth.guard.ts,csrf-origin.guard.ts,identity-throttler.guard.ts}`
  - `infrastructure/database/{init/01-init-roles-and-schemas.sh,scripts/bootstrap-neon-roles.sh,scripts/promote-tenant-db.sh}`
- **API Endpoints:** `PATCH /api/v1/platform/tenants/:id/database`, `GET /api/v1/health`, `GET /api/v1/health/ready`
- **Frontend File Paths:** `packages/api-client/src/index.ts`, `apps/web/src/lib/{api.ts,query-keys.ts}`
- **Test File Paths:**
  - `apps/api/src/common/infrastructure/{cache/tenant-cache.service.spec.ts,database/pg-pool.config.spec.ts,database/tenant-connection-manager.service.spec.ts,security/redis-rate-limit.store.spec.ts}` (executed, passing)
  - `apps/api/src/common/presentation/guards/{identity-throttler.guard.spec.ts,csrf-origin.guard.spec.ts}` (executed, passing)
  - `apps/api/test/{tenant-isolation.rls.spec.ts,dual-database-routing.rls.spec.ts}` (16 RLS integration files — CI/source verified)
- **Evidence:** Zero `$queryRawUnsafe`/`$executeRawUnsafe` calls across the codebase; `retail_erp_app` enforced as `NOSUPERUSER NOBYPASSRLS`; `PrismaUnitOfWork` sets transaction-local `app.current_tenant_id`, `app.actor_type`, `app.current_customer_id`, `lock_timeout` (`5s`), and `statement_timeout` (`20s`) first on every checked-out connection; `ADR-0022` supports pooled shards (`pool_01`) + repeatable FK-safe tenant DB promotion (`promote-tenant-db.sh`); `TenantCacheService` enforces `t:<tenantId>` prefixes and per-tenant L1 fairness (`50` entries/tenant); `S3StorageAdapter` enforces `tenants/<tenantId>/...` keys and magic-byte verification.
- **Remaining Limitations:**
  - No Redis pub/sub cross-pod cache invalidation (`15s` auth principal, `30s` DB route, `60s` ref L1, `5m` calendar TTL drift across pods); `394/424` Web TanStack Query call sites still omit `tenantId` in `queryKey`; `promote-tenant-db.sh` has a `1,000`-depth recursive CTE cap on `cashier_sessions` handovers and a `35s` drain window shorter than `60s` import transactions.

---

### 2.3 SaaS Platform Control Plane & Subscriptions
- **Module:** `platform`
- **Implementation Status:** **Partially Implemented** (API control plane exists; **0% Platform Admin Web UI**, **0% SaaS Billing**, and **subscription lifecycle/quota bugs**)
- **Database Tables / Models:** `platform.tenants`, `platform.tenant_databases`, `platform.subscription_plans`, `platform.subscriptions`, `platform.platform_audit_logs`
- **Backend File Paths:**
  - `apps/api/src/modules/platform/{presentation/platform.controller.ts,presentation/platform.dto.ts,application/platform.service.ts,domain/platform.repository.ts,infrastructure/prisma-platform.repository.ts}`
  - `apps/api/src/common/infrastructure/observability/metrics-registry.service.ts`
- **API Endpoints:**
  - `GET /api/v1/platform/tenants`, `POST /api/v1/platform/tenants`, `GET /api/v1/platform/tenants/:id`, `PATCH /api/v1/platform/tenants/:id/status`, `PATCH /api/v1/platform/tenants/:id/database`
  - `GET /api/v1/platform/plans`, `POST /api/v1/platform/plans`, `PUT /api/v1/platform/tenants/:id/subscription`
  - `GET /api/v1/platform/audit-logs`, `GET /api/v1/platform/metrics`, `GET /api/v1/platform/metrics/prometheus`
- **Frontend File Paths:** **None** (`0` routes in `apps/web` support `retail-erp:platform` login or Super-Admin management).
- **Test File Paths:**
  - `apps/api/src/modules/platform/{application/platform.service.spec.ts,infrastructure/prisma-platform.repository.spec.ts}` (executed, passing)
  - `apps/api/src/common/infrastructure/observability/metrics-registry.service.spec.ts` (executed, passing)
  - `apps/api/test/{tenant-isolation.rls.spec.ts,dual-database-routing.rls.spec.ts}` (CI/source verified)
- **Evidence:** `POST /api/v1/platform/tenants` atomically bootstraps Platform DB records + Business DB default branch, drawer, 42 RBAC permissions, 5 system roles, settings, 15 sequences, 6 units, and `WALK-IN` customer with cross-DB compensating rollback on failure.
- **Remaining Limitations:**
  - Zero self-service signup, zero Platform Admin UI, zero tenant-facing plan/usage UI, zero `PATCH /platform/plans/:id`, zero annual billing cycles, zero automated trial/`endsAt` expiry cron, zero SaaS billing/invoicing, and setting `Subscription.status` to `SUSPENDED`/`CANCELLED` neither blocks tenant login nor enforces quotas (causes `null` = **unlimited** `maxBranches`/`maxUsers` fallback!).

---

### 2.4 Myanmar Localization, MMK Currency & Thermal Printing
- **Module:** Cross-cutting (`packages/shared-utils`, `packages/design-tokens`, `apps/web/src/i18n`, `apps/mobile/lib/core/l10n`, `settings`)
- **Implementation Status:** **Implemented with Risk**
- **Database Tables / Models:** `platform.tenants` (`default_currency`, `currency_scale`, `timezone`, `name_secondary`), `business.settings` (`finance.currency`, `shop.profile`, `payments.methods`, `receipt.footer_note`), `name_secondary` across 9 master tables.
- **Backend & Shared File Paths:**
  - `packages/shared-utils/src/{money.ts,bilingual.ts}`, `packages/design-tokens/src/tokens.ts`
  - `apps/api/src/modules/settings/domain/{shop-profile.ts,payment-methods-config.ts}`
- **Frontend File Paths:**
  - `apps/web/src/i18n/{en.json,my.json,i18n-provider.tsx,helpers.ts}`, `apps/web/scripts/check-i18n-literals.mjs`
  - `apps/web/src/components/{invoice-print-dialog.tsx,receipt-print-dialog.tsx}`
  - `apps/mobile/lib/core/{l10n/app_l10n.dart,format/myanmar_search.dart,money/money_formatter.dart}`
- **Test File Paths:**
  - `packages/shared-utils/src/{money.spec.ts,bilingual.spec.ts}` (executed, passing)
  - `packages/design-tokens/src/tokens.spec.ts` (executed, passing)
  - `apps/web/src/i18n/i18n.spec.ts` + `pnpm --filter @retail-erp/web run i18n:check` (executed, passing — `3,150` keys in 1:1 parity, `0` hardcoded literals)
  - `apps/mobile/test/{unit/myanmar_search_test.dart,unit/money_formatter_test.dart,widget/myanmar_localization_a11y_test.dart}` (executed, passing)
- **Evidence:** Complete EN/MY UI parity across Web and Mobile, self-hosted `Noto Sans Myanmar` fonts (no runtime Google CDN dependency), tall Myanmar diacritic line-height safeguards (`1.6`–`1.95`), NFC + `၀`/`ဝ` & `င့်`/`င့်` search normalization, `MMQR`/`KPAY` tenders, and 80mm/58mm/A4 browser thermal print layouts.
- **Remaining Limitations:**
  - **P1 MMK Scale Defect:** `platform/schema.prisma:128`, `CreatePlatformTenantDto` (`platform.dto.ts:79`), and `seed.ts:299-300` all default `currencyScale = 2` instead of `0` for `MMK`, producing `.00` display noise and fractional pyas on percentage discounts/taxes unless manually changed before stock transactions lock currency settings.
  - No Zawgyi-to-Unicode converter, no Myanmar numeral (`၀-၉`) input normalization, and browser `window.print()` only (no direct USB/Bluetooth/LAN ESC/POS driver or RJ11 cash-drawer kick).
