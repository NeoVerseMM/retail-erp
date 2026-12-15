# Duwun Star Retail ERP — Revised 6-Month Commercial SaaS Roadmap

**Audit Baseline Date:** 2026-12-15  
**Guiding Principle:** This roadmap schedules **only unimplemented, partial, or risk-remediation work** verified in the current repository audit. Already-completed core capabilities are excluded from re-scheduling.

---

## Baseline: Already Implemented & Excluded from Re-Scheduling

The following modules are **already built end-to-end** (`68` `FORCE RLS` Business models, `10` Platform models, `28` NestJS modules, `68` API unit specs, `16` PG RLS suites, `44` Web unit specs, `24` Playwright specs, `21` Flutter test suites) and will **not** be rebuilt:
- Dual Platform/Business PostgreSQL architecture (`ADR-0012`) + pooled shard & promotion CLI (`ADR-0022`) + `retail_erp_app` `NOBYPASSRLS`
- Core Product Catalog, Multi-UOM conversions (`DECIMAL(24,6)`), Branch Inventory (`DECIMAL(28,10)`), WAC (`DECIMAL(18,4)`), Stock Adjustments & Maker-Checker Approvals, and Blind Physical Stock Counts
- Counter Terminal PIN Lock (`/counter`), Tablet/Desktop POS (`/admin/pos`), Split Tenders, Single-Use Manager PIN Overrides, and 80mm/58mm/A4 Print Dialogs + Reprint Audit Logs
- Cashier Drawer Sessions (open, drop, handover, close, review, post-close correction) and `Asia/Yangon` `DailyClosing` Period Locks
- Customer AR (`creditLimit`, `creditDays`, N:M & `autoAllocate` payments, `CustomerCredit`, reversals, sales returns, printable AR statements) and Staff-Managed Customer Mobile Portal (`apps/mobile`)
- 3-Way Procurement (`Supplier`, `SupplierProduct`, `Purchase`, `GoodsReceipt`, `SupplierInvoice`, `SupplierPayment`, `PurchaseReturn`, printable AP statements)
- Expenses with Receipt Attachments, Loyalty Point Lots & Ledger, 42-Permission RBAC & Custom Roles, Audit Logs, Owner Overview Dashboard, 10 Operational/P&L Report Tabs, and 100% Bilingual EN/MY UI Dictionaries

---

## 6-Month Milestone Overview

```mermaid
flowchart LR
  M1["Month 1: P0/P1 Remediation, Security & Backup Gate"] --> Gate1(("Pilot Go-Live (1-5 Shops)"))
  Gate1 --> M2["Month 2: SaaS Admin Console, Billing & Notifications"]
  M2 --> Gate2(("Commercial SaaS Launch"))
  Gate2 --> M3["Month 3: Stock Transfers, QR POS, Exports & Barcodes"]
  M3 --> M4["Month 4: Electronics (Serial/Warranty) & Wholesale Pricing"]
  M4 --> M5["Month 5: Grocery (Batch/Expiry) & Resilient Low-Bandwidth POS"]
  M5 --> M6["Month 6: Self-Service SaaS, Multi-Shop Mobile & Variants"]
```

---

## Month 1 — P0/P1 Defect Remediation, Security Hardening & Pilot Go-Live Gate

### Objectives
Close every verified `P0` and release-blocking `P1` defect in onboarding imports, MMK currency defaults, multi-role branch RBAC, subscription quota enforcement, password/MFA recovery, serverless job durability, multi-shard CD migrations, and automated encrypted backups — unlocking **Managed Commercial Pilot Launch (1–5 paying Myanmar shops)**.

### Features
1. **Excel Migration Fix & Sample Templates (`OPS-P0-01`, `PERF-P1-01`):** Align Web `/admin/imports` column specs with `ImportsService`, ship downloadable `.xlsx`/`.csv` sample templates, and batch `commitImport` SQL operations.
2. **MMK Currency Default & Bilingual Onboarding Polish (`DB-P1-01`):** Default `MMK` tenants to `currencyScale = 0`, seed bilingual Myanmar `DEFAULT_UNIT_TEMPLATES`, and render `tenantNameSecondary` on printed receipts.
3. **Subscription-Tenant Sync & Fail-Closed Quotas (`DB-P0-01`, `SCAL-P1-01`):** Sync `Subscription.status` with `Tenant.status`, fix `null` = unlimited quota bug on suspended/cancelled subscriptions, and enforce advisory-locked `maxUsers` across invites and reactivations.
4. **Branch RBAC & Production Rate-Limit Hardening (`SEC-P1-01`, `SEC-P1-03`, `SEC-P1-04`, `SEC-P2-01`):** Close multi-role cross-branch escalation on `imports`, `expenses`, `daily-closings`, and `cashier-sessions`; fix `@RequirePermissionOrApproval` narrowing; require `REDIS_URL` in production; and cache `/api/v1/health/ready` probes (`3s` TTL).
5. **Owner/Super-Admin Password Reset & TOTP Backup Codes (`SEC-P1-02`):** Admin-assisted password reset + lockout unlock (`token_version` bump) and 10 single-use hashed MFA recovery codes.
6. **Durable PostgreSQL Background Jobs (`ARCH-P1-01`, `PERF-P1-02`):** Persist `business.background_jobs` (`FORCE RLS`) with S3 export artifacts and multi-page Inventory Valuation export.
7. **Multi-Shard CD Pipeline & Automated Encrypted Backups (`OPS-P1-01`, `OPS-P1-02`, `OPS-P2-01`):** Multi-DB `prisma:migrate:business` loop in `cd-production.yml`, daily KMS-encrypted off-provider `pg_dump` backups + weekly automated restore verification, Prettier CI fix, and `.dockerignore` `**/.storage` fix.

### Dependencies
- Production Redis (`REDIS_URL` — Upstash/managed Redis) and S3 backup bucket provisioned.
- OpenAPI regeneration (`packages/api-contracts` -> `packages/api-client`) after password-reset, MFA-backup, and job-persistence DTO updates.

### Implementation Tasks
- **Database:** Add migration `0016_background_jobs_and_audit_triggers` (`business.background_jobs` with `FORCE RLS`, `prevent_immutable_mutation()` on `audit_logs`, `idempotency_records(tenant_id, expires_at)` index) and Platform migration `0006_mfa_backup_codes_and_mmk_scale0`.
- **Backend:** Refactor `branch-scope.ts` (`anyOfPermissions` helper) across 4 controllers/services; fix `PrismaPlatformRepository.assignSubscription` & quota repositories; batch `ImportsService.commitImport` (`createMany` + preloaded settings) & raise `main.ts` `requestTimeout` to `65s`; replace RAM `Map` in `FairTenantJobQueueService` with Prisma repository + `@vercel/functions` `waitUntil()`; add single-flight `3s` cache to `HealthController.ready()`.
- **Frontend:** Fix `/admin/imports/page.tsx` column definitions + static sample generator; wire `/admin/catalog?tab=taxonomy` edit/archive/parent-category modals; replace POS `limit: 100` customer preload with debounced server search; fix `expenses/[id]/page.tsx` `PayloadIdempotencyTracker`.
- **DevOps:** Update `cd-production.yml` to iterate all active `db_key` targets from `platform.tenant_databases` and assert green CI check-runs; add `backup-all-dbs.sh`, `verify-restore-drill.sh`, and scheduled `.github/workflows/db-backup-drill.yml`; harden `promote-tenant-db.sh` (`CYCLE` CTE, `70s` drain, `numeric_precision` diff, `neon_superuser` check).

### Testing Requirements
- Adversarial multi-role cross-branch integration tests (`Manager@BranchA + Cashier@BranchB` denied `OPENING_STOCK` import and `expenses`/`daily-closings` reads on `Branch B`).
- Subscription quota negative tests proving `CANCELLED`/`SUSPENDED` subscriptions reject branch/user creation (`403`/`422`) and member reactivation respects `maxUsers`.
- 5,000-row `PRODUCTS` & `OPENING_STOCK` import benchmark completing in `< 10s` against PostgreSQL (`retail_erp_app`).
- Automated restore-drill test restoring Platform + Business dumps into ephemeral Postgres and verifying row counts, `NOBYPASSRLS`, and `/health/ready`.

### Acceptance Criteria
- `0` `P0` and `0` `P1` security/data-integrity risks open.
- `ci-api`, `ci-web` (expanded Playwright suite), `ci-mobile`, `security`, and `format:check` pass 100%.
- Pilot shop catalog (`>= 2,000` SKUs), opening stock, and open AR paper invoices import cleanly from UI-downloaded Excel templates with `MMK` `currencyScale = 0`.

---

## Month 2 — SaaS Control Plane Console, Manual MMK Billing & Transactional Notifications

### Objectives
Eliminate CLI-only SaaS operations by shipping the **Platform Super-Admin Web Console**, **Manual MMK Subscription Billing & Renewal Lifecycle**, **Transactional Email/SMS Delivery**, and **Myanmar Payment QR / Input Polish** — enabling **Public Assisted-SaaS Commercial Launch**.

### Features
1. **Platform Super-Admin Web Console (`(platform)` Route Group):** Dedicated MFA-gated Super-Admin login (`surface: "platform"`) and management UI for Tenants (create, status, shard `dbKey` view/switch), Subscription Plans (`GET/POST/PATCH /platform/plans`), Tenant Usage Metrics, `platform_audit_logs` search, and system pool/latency health.
2. **Manual MMK SaaS Subscription Billing & Grace-Period Automation:** `platform.subscription_invoices` and `platform.subscription_payments` (supporting KBZPay, WavePay, MMQR, and bank transfer reference/slip upload, Super-Admin payment confirmation, printable SaaS tax receipts), deterministic `trialDays` (`endsAt`), automated daily expiration worker (`TRIAL/ACTIVE -> PAST_DUE -> READ_ONLY/SUSPENDED`), and Tenant `/admin/settings` **Plan, Usage & Billing** tab with renewal banner.
3. **Production Email & Myanmar SMS Delivery + Self-Service Auth Flows:** Production `InvitationDeliveryPort` & notification adapters (Resend/SES for email + Myanmar SMS gateway such as SMSPoh), `@Public()` `/accept-invitation` onboarding page for net-new staff, and self-service email/SMS forgot-password flow.
4. **Myanmar POS Payment QR Display, `WAVEPAY` Enum & Zawgyi/Numeral Normalization:** Upload & display scannable shop MMQR / KBZPay / WavePay static QR images during POS checkout, add dedicated `WAVEPAY` payment method enum for Daily Closing reconciliation, normalize Myanmar digits (`၀-၉`) + `+959`/`09` phone formats, and auto-convert Zawgyi search/import text to Unicode NFC.

### Dependencies
- Month 1 durable job runner & subscription-status sync complete.
- Resend/SES domain DKIM verification and Myanmar SMS sender ID registration.

### Implementation Tasks
- **Database:** Platform migration `0007_saas_billing_and_plan_lifecycle` (`subscription_invoices`, `subscription_payments`, `subscription_plans.trial_days`, `annual_price`, `updated_at`); Business migration `0017_wavepay_enum_and_customer_token_version` (`WAVEPAY` enum values, `customer_users.token_version`).
- **Backend:** Expose `TenantDatabase` metadata on `GET /platform/tenants*`, `PATCH /api/v1/platform/plans/:id`, SaaS billing CRUD/confirmation endpoints, tenant read-only `/api/v1/settings/subscription` & `/billing` endpoints, daily subscription-lifecycle & token/idempotency TTL cleanup cron endpoints, and Redis tenant-epoch cross-pod cache invalidation (`SCAL-P1-02`).
- **Frontend:** Build `(platform)/platform/{tenants,plans,billing,audit-logs,telemetry}` screens in `apps/web`; add `/accept-invitation` & `/forgot-password` pages; add `/admin/settings` Billing & Plan Usage tab + `PAST_DUE` warning banner; add QR image modal to `pos-confirm-sale-modal.tsx`.
- **Shared Utils / Mobile:** Add lightweight Zawgyi detector/converter + Myanmar numeral normalizer in `@retail-erp/shared-utils` and Dart `myanmar_search.dart`.

### Testing Requirements
- Platform RLS & audience boundary tests proving `STAFF` tokens cannot access `/api/v1/platform/*` and `PLATFORM` tokens cannot read tenant `business.*` rows without explicit system workflows.
- Subscription state-machine integration tests (`TRIAL -> PAST_DUE -> SUSPENDED -> payment confirmed -> ACTIVE` with immediate cross-pod cache epoch invalidation).
- Playwright E2E covering Super-Admin tenant provisioning -> email invite -> staff acceptance -> owner billing slip upload -> Super-Admin confirmation.
- Unit tests for Zawgyi-to-Unicode conversion and `၀-၉` numeral normalization.

### Acceptance Criteria
- Non-technical SaaS operations staff can provision a new Myanmar shop, manage its plan, confirm its monthly/annual KBZPay SaaS fee, and audit all control-plane actions entirely through the Web UI.
- Expired trials and unpaid `PAST_DUE` subscriptions transition automatically on schedule without manual DB edits.

---

## Month 3 — Multi-Branch Stock Transfers, Catalog Exports, Multi-Barcodes & Procurement Completion

### Objectives
Unlock multi-branch retail chains and high-SKU hardware/general-retail operations by completing inter-branch stock transfers, comprehensive Excel/CSV exports & secondary importers, multi-UOM barcodes with thermal label printing, and procurement return/AP edge cases.

### Features
1. **Inter-Branch Stock Transfers (`TRANSFER_OUT` / `TRANSFER_IN`):** Full transfer order lifecycle (`DRAFT -> DISPATCHED / IN_TRANSIT -> RECEIVED / CANCELLED`), partial/discrepancy receipt handling, WAC cost carry-over, and branch-scoped sender vs receiver RBAC.
2. **Master-Data & Transactional Exports + Supplier/UOM Importers:** Async CSV/XLSX exports (via durable `JobsModule` + Web job status drawer) for Products, Customers, Suppliers, Invoices, POs, and Inventory Movements; new bulk Excel importers for `SUPPLIERS`, `CATEGORIES_BRANDS`, and `PRODUCT_UNIT_CONVERSIONS`.
3. **Multi-Barcode per UOM & Thermal Barcode Label Printing:** `business.product_barcodes` supporting distinct barcodes per `ProductUnitConversion` (e.g., single item vs box/roll), auto-generated internal Code128 SKUs for unbarcoded goods, and browser thermal label sheet/roll printing (`40x30mm`, `50x25mm`, A4 sticker grid).
4. **Procurement & Cash Refinements:** Supplier refund / debit-note settlement for `PurchaseReturn.refundDueAmount > 0`, auditable `SupplierPayment` / `PurchasePayment` reversal, `DRAFT` PO & `DRAFT` Invoice editing + walk-in backoffice finalize tender dialog, and optional MMK banknote denomination counting (`10,000`..`50` Ks) wired to `business.cash_denominations`.

### Dependencies
- Month 1 durable `business.background_jobs` + S3 artifact download pipeline.

### Implementation Tasks
- **Database:** Business migration `0018_stock_transfers_multi_barcodes_ap_credits` (`stock_transfers`, `stock_transfer_items`, `product_barcodes`, `supplier_credits`, `pg_trgm` GIN search indexes on `products`, `customers`, `invoices` — all with composite FKs and `FORCE RLS`).
- **Backend:** Implement `StockTransfersService` calling `InventoryFacade.applyStockMovementInCurrentTx` (`TRANSFER_OUT` on dispatch, `TRANSFER_IN` on receipt); extend `ProductsService.lookupProductByCode` to resolve UOM-specific barcodes and return matched `unitId`; extend `ImportsService` & `JobsService`; add AP payment reversal & supplier credit application in `PurchasesService`; wire denomination endpoints in `CashManagementService`.
- **Frontend:** Add `/admin/inventory` **Transfers** tab + create/dispatch/receive pages; add async **Export** button & background job progress drawer across Catalog, Customers, Purchases, and Invoices; add Barcode Label Print dialog on Product detail/worklist; wire denomination counter toggle in `CashSessionOpenDialog` / `CashSessionCloseDialog`.

### Testing Requirements
- Cross-tenant and cross-branch RLS tests on `stock_transfers` (`Branch A` sender can dispatch; only `Branch B` receiver or unrestricted manager can receive; concurrent double-receive blocked via `FOR UPDATE`).
- WAC invariant tests verifying inter-branch transfers preserve exact `4dp` valuation without artificial profit/loss.
- Barcode lookup tests verifying scanning a carton barcode auto-selects the `BOX` unit and conversion factor at POS.

### Acceptance Criteria
- Multi-branch tenants can transfer stock between branches with full in-transit auditability and zero stock-ledger drift.
- Shops can export 10,000+ SKU catalogs and re-import suppliers and multi-UOM conversions cleanly.

---

## Month 4 — Electronics & Wholesale Distribution Vertical Pack + Commercial Tax Report

### Objectives
Expand addressable market in Myanmar to **Consumer Electronics / Mobile Phone / Computer / Appliance Shops** and **B2B Wholesale Distributors** via per-unit serial/IMEI & warranty tracking, quantity-break & customer-tier wholesale pricing, and Commercial Tax reporting.

### Features
1. **Serial Number / IMEI Tracking (Opt-In per Product):** `Product.tracksSerial` flag; capture serial/IMEI numbers on `GoodsReceipt` and `OPENING_STOCK` / `StockAdjustment`; select/scan exact available serial at POS & Backoffice Invoice finalization; validate serial ownership on `SalesReturn` and `PurchaseReturn`; full lifecycle lookup (`IN_STOCK`, `SOLD`, `RETURNED`, `TRANSFERRED`, `DEFECTIVE`).
2. **Warranty Management & Printed Warranty Cards:** `Product.warrantyMonths` & terms template; automatic warranty start/expiry computation on finalized `InvoiceItem`s; printable bilingual Warranty Certificate (A4/A5 & thermal slip); fast warranty lookup by serial/IMEI, phone, or invoice number.
3. **Wholesale Tiered Pricing & Customer Group Price Lists:** Quantity-break price tiers per product/UOM (e.g., `1–9 @ 5,000 Ks`, `10–49 @ 4,700 Ks`, `50+ @ 4,500 Ks`) and `CustomerGroup` / `PriceList` overrides (Retail vs Contractor vs Regional Dealer) resolved deterministically inside `SalesCalculator` while preserving cashier discount-ceiling rules.
4. **Standalone Myanmar Commercial Tax (5%) Filing Report:** Dedicated `/admin/reports?tab=tax` & `GET /api/v1/reports/tax-summary` detailing taxable vs tax-exempt sales, output tax collected, sales-return tax adjustments, supplier input tax paid, and CSV schedule export.

### Dependencies
- Month 3 `StockTransfers` (so serial-tracked products transfer specific serials between branches).

### Implementation Tasks
- **Database:** Business migration `0019_serials_warranties_and_wholesale_pricing` (`product_serials`, `product_serial_events`, `warranty_records`, `customer_groups`, `price_lists`, `price_list_items`, `product_quantity_tiers` — `FORCE RLS`).
- **Backend:** Enforce serial count == base quantity (`allowsDecimal = false` required when `tracksSerial = true`) inside `InventoryFacade`; extend `SalesCalculator` price-resolution hierarchy (`Customer PriceList -> Quantity Break -> UOM Default -> Product Default`); add `getTaxSummaryReport` in `ReportsService`.
- **Frontend:** Serial scan/entry modal in GRN, POS cart line, Stock Transfer, and Sales Return; Warranty lookup & print view on `/admin/invoices/[id]`; Price Tiers & Price Lists management under `/admin/catalog` and `/admin/customers`; Tax Report tab in `/admin/reports`.

### Testing Requirements
- Concurrency tests (`SELECT ... FOR UPDATE` on `product_serials`) proving two POS terminals cannot sell the same IMEI simultaneously.
- Pricing precedence & decimal precision unit/integration tests covering combined Customer Price List + Quantity Tier + Manager Discount Override + Tax calculations.

### Acceptance Criteria
- Electronics shops can trace any IMEI/serial from supplier GRN -> branch transfer -> customer invoice -> warranty expiry -> sales return with 100% ledger parity.
- Wholesale orders automatically apply dealer price lists and volume breaks on `POST /sales/calculate` and checkout.

---

## Month 5 — Mini-Market / Grocery Vertical Pack & Resilient Low-Bandwidth POS

### Objectives
Unlock **Supermarkets, Mini-Markets, Cosmetics, and FMCG Retail** via Batch/Lot & Expiry Date (FEFO) inventory control and weighing-scale barcode support, while hardening `/admin/pos` against Myanmar internet fluctuations and splitting the 4,096-LOC POS monolith.

### Features
1. **Batch / Lot & Expiry Date Tracking (FEFO):** Opt-in `Product.tracksBatchExpiry`; capture `batchNumber`, `manufacturedDate`, and `expiryDate` on GRNs and opening stock; automatic **First-Expired, First-Out (FEFO)** lot allocation (with cashier override) at POS checkout; configurable `blockExpiredSales` guard; and 30/60/90-day **Near-Expiry & Expired Stock** report/dashboard alerts with 1-click write-off adjustment creation.
2. **Weighing-Scale Barcode Parsing:** Configurable EAN-13 variable-weight / variable-price prefix rules (`20`–`29` prefixes encoding 5-digit item code + 5-digit weight in grams or MMK price + check digit) in `GET /products/lookup` and POS scanner hook.
3. **Low-Bandwidth & Outage-Resilient POS + POS Modular Refactor:**
   - Decompose `apps/web/src/app/(admin)/admin/pos/page.tsx` (`4,096` LOC) into modular, memoized, virtualized components supporting 10,000+ SKU catalogs smoothly on budget Android/Windows counter tablets.
   - Wire server-synced parked carts (`POST/PATCH /api/v1/sales`) so counter clerks can park a cart on Tablet 1 and cashier it on Cashier Terminal 2.
   - Add tenant-scoped IndexedDB catalog/barcode caching + deterministic shared client preview math (`@retail-erp/shared-utils`) + queued offline cash/static-QR sale outbox with idempotent background replay when internet reconnects.

### Dependencies
- Tenant-scoped TanStack Query keys (`PERF-P2-02`) migrated across all Web modules so offline/IndexedDB caches isolate cleanly per `tenantId`.

### Implementation Tasks
- **Database:** Business migration `0020_inventory_batches_expiry_and_scale_barcodes` (`inventory_batches`, `inventory_movement_batches` with `FORCE RLS`; `pos.scale_barcode_format` setting).
- **Backend:** Extend `InventoryFacade` for FEFO batch locking and deduction; add `GET /api/v1/reports/expiring-stock`; add batch-sync catalog delta endpoint (`GET /api/v1/products/pos-sync?updatedSince=...`) for fast low-bandwidth POS cache updates.
- **Frontend:** Refactor `pos/page.tsx` into `features/pos/*` sub-containers with virtualized product grid; add IndexedDB POS catalog store + offline outbox banner & conflict reconciliation drawer (using server `Idempotency-Key` on replay); add Batch/Expiry fields to GRN and Near-Expiry alert tab to `/admin/inventory`.

### Testing Requirements
- FEFO allocation, expired-lot blocking, and sales-return lot-restoration integration tests.
- Playwright network-offline / flaky-3G simulation tests: ring up 5 POS sales while offline -> restore network -> verify exact idempotent sync, sequential invoice numbers, stock deductions, and zero duplicate postings.

### Acceptance Criteria
- Mini-markets can track perishable batches, block expired sales at POS, and scan deli/produce scale barcodes in `< 100ms`.
- Counter POS remains responsive with 10,000+ SKUs and continues ringing up walk-in cash/QR sales during temporary 5–30 minute ISP outages.

---

## Month 6 — Self-Service SaaS Growth, Multi-Shop Customer Mobile App & Apparel Variants

### Objectives
Scale commercial acquisition and retention via **Public Self-Service Trial Onboarding**, **Plan Feature/SKU/Storage Entitlements**, a **Single App-Store Multi-Shop Customer Mobile App**, and **Size × Color Product Variants** for clothing/footwear retail.

### Features
1. **Public Self-Service Trial Sign-Up & Guided First-Login Setup Wizard:** Rate-limited public sign-up flow (phone/email OTP verification -> automatic provisioning onto active pooled shard `DEFAULT_BUSINESS_DB_KEY = pool_0N` with 14-day `TRIAL` `endsAt`), followed by an interactive 5-step Web Setup Wizard (Shop Profile & Logo -> Currency & Tax -> KBZPay/WavePay/MMQR Methods -> Thermal Printer Test -> Sample Catalog or Excel Import).
2. **Tiered Plan Feature Entitlements, Annual Plans & Usage Metering:** Enforce plan-level module entitlements (`@RequireFeature("loyalty" | "customer_portal" | "multi_branch" | "serial_tracking" | "batch_expiry")`), SKU limits (`maxProducts`), and S3 storage quotas (`maxStorageBytes`), plus discounted annual billing cycles and upgrade/downgrade pre-flight checks.
3. **Multi-Shop Customer Mobile App (`apps/mobile` v2):**
   - Replace single-tenant compile-time `TENANT_CODE` lock with **Scan Shop QR / Enter Shop Code** onboarding (allowing one Apple App Store & Google Play binary to serve customers across any Duwun Star SaaS shop, while keeping build-pinned white-label mode optional for Enterprise tenants).
   - Add encrypted local read cache (offline balance/invoice/receipt viewing), server-side invoice/receipt search, **Share Official Receipt/Invoice PDF** (`pdf` + `share_plus` to Viber/Telegram), scannable **Customer Loyalty QR Card** for POS identification, in-app passcode change, and FCM/APNs push notifications (payment received & credit due reminders).
4. **Size & Color Product Variants (Apparel & Specialty Retail):** Optional parent product (`ProductGroup` / `parentProductId`) with up to 2 option axes (e.g., `Size` × `Color`), bulk variant SKU/barcode/price matrix generator, variant-level `Inventory` balances, and fast POS variant selector sheet.

### Dependencies
- Month 2 SMS/Email OTP adapters & SaaS billing tables; Month 3 multi-barcode & `JobsModule` infrastructure.

### Implementation Tasks
- **Database:** Platform migration `0008_self_service_trials_and_entitlements` (`signup_verifications`, `subscription_plans.features_json`, `max_products`, `max_storage_bytes`, `mobile_push_devices`); Business migration `0021_product_variants_matrix` (`product_variant_groups`, `product_variant_options`, `products.variant_group_id`, `products.variant_attributes_json` — preserving existing `(tenant_id, branch_id, product_id)` `Inventory` & RLS invariants by modeling each sellable variant as a child `Product` row!).
- **Backend:** Public `/api/v1/public/signup/*` controller with strict IP/phone rate limits; `@RequireFeature()` guard + SKU/storage quota checks; `/api/v1/portal/me/change-passcode` & push notification dispatch hooks; variant matrix bulk-create/update service in `ProductsModule`.
- **Web & Mobile:** Public signup + 5-step onboarding wizard in `apps/web`; Variant Matrix builder in `/admin/catalog/new` and POS variant picker modal; Flutter multi-shop switcher/QR binder, encrypted Drift/SQLite snapshot cache, Dart PDF receipt generator + `share_plus`, `qr_flutter` member card, and `firebase_messaging` integration + Fastlane iOS/Android release workflows in `.github/workflows/`.

### Testing Requirements
- Abuse/penetration tests on public trial sign-up (rate limiting, OTP replay/expiry, shard placement isolation).
- Plan entitlement enforcement tests across API guards (`403 PLAN_FEATURE_NOT_INCLUDED`, `422 PLAN_PRODUCT_LIMIT_REACHED`, `422 PLAN_STORAGE_LIMIT_REACHED`).
- Flutter widget, golden, offline-cache, and multi-shop isolation tests verifying switching or logging out wipes encrypted local snapshots cleanly.
- Variant matrix E2E test creating a `3 Sizes × 4 Colors = 12 Variant SKUs` apparel item, receiving stock per variant, and selling/returning via POS.

### Acceptance Criteria
- A new Myanmar retail shop can discover Duwun Star online, start a 14-day trial in `< 3 minutes`, import products, and print its first MMK thermal receipt without engineering intervention.
- One unified Duwun Star Customer App passes Apple App Store & Google Play review and serves customers across multiple SaaS shops securely.
