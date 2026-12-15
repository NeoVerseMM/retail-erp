# Duwun Star Retail ERP — Commercial MVP Scope (Myanmar Launch)

**Audit Date:** 2026-12-15  
**Launch Market:** Myanmar (`MMK`, Bilingual English & Myanmar `မြန်မာ`, `Asia/Yangon`)  
**Initial Target Customer Segments (Wave 1 Commercial MVP):**
1. **Electrical, Hardware & Appliance Supply Shops** (e.g., Duwun Star flagship profile: cables/wires sold by Roll/Meter/Yard, LEDs, breakers, switches, accessories, B2C counter + B2B contractor credit).
2. **General Retail & Specialty Shops** (household goods, stationery, auto parts, hardware, cosmetics/non-expiry dry goods, single or 2–5 branches).
3. **Wholesale & Distribution Hybrids** (pack/box/carton vs piece UOM pricing, supplier PO/GRN/AP aging, customer credit limits, credit days, partial debt collections, printable AR/AP statements).
4. **Dry-Goods Mini-Markets** (USB barcode-wedge & tablet checkout, cash drawer shifts, daily closing lock, loyalty points — *excluding perishable FEFO lot/expiry enforcement until Wave 2*).

> **Positioning Note on Specialized Sub-Verticals:** High-value phone/laptop shops requiring **per-unit IMEI/serial warranty tracking**, pharmacies/fresh grocers requiring **batch/expiry FEFO**, and apparel boutiques requiring **Size × Color variant matrices** should be targeted in **Post-Launch Waves (Months 4–6)** rather than blocking initial commercial launch.

---

## 1. Required for Launch (Commercial Go-Live Gate)

Everything in Section 1A is **already built and verified** and forms the core commercial product. Everything in Section 1B is **not yet complete or has a verified P0/P1 defect** and **MUST be completed before onboarding paying SaaS tenants**.

### 1A. Already Implemented Core Capabilities (Retain & Protect)
- **Multi-Tenant Security & Financial Core:** Physical Platform/Business DB split (`ADR-0012`) + pooled shard tiering (`ADR-0022`), `68/68` `FORCE ROW LEVEL SECURITY` tables (`retail_erp_app` `NOBYPASSRLS`), exact fixed-point `Decimal` math (`ADR-0018`), and SQL immutability triggers on finalized financial/stock ledgers.
- **Catalog & Multi-UOM Inventory:** Bilingual products (`name` + `nameSecondary`), categories, brands, `ProductUnitConversion` (`roll -> meter -> piece`, `box -> piece`), single-SKU barcode lookup, branch inventory balances, WAC costing, maker-checker stock adjustments, and blind physical stock counts.
- **Counter POS & Cash Control:** Registered counter terminals (`/counter` PIN pad with 13 clamped frontline permissions), tablet/desktop `/admin/pos`, USB HID barcode-wedge + camera scanning, split tenders (`CASH`, `MMQR`, `KPAY`, `BANK_TRANSFER`, `CARD`, `CREDIT_NOTE`, `LOYALTY`), manager PIN overrides (discount & credit limit), 80mm/58mm/A4 receipt printing with reprint audit logs, cashier shift open/drop/handover/close, and `DailyClosing` period locks.
- **B2B Credit (AR), Procurement (AP), Expenses & Reports:** Walk-in vs credit customers (`creditLimit`, `creditDays`, printable AR statements, N:M & `autoAllocate` collections, `CustomerCredit`, sales returns), 3-way procurement (`Purchase -> GoodsReceipt -> SupplierInvoice -> SupplierPayment`, purchase returns, printable AP statements), expenses with receipt attachments, loyalty point lots, Owner Overview dashboard, and 10 operational/P&L report tabs with UTF-8 BOM CSV export.
- **Staff RBAC & Flagship Customer Mobile Portal:** 42 permissions across 5 system role templates + custom roles, direct staff account creation (`POST /api/v1/users`), and native iOS/Android Customer Portal (`apps/mobile`) for checking unpaid AR balances, invoices, receipts, and loyalty points in English and Myanmar.

### 1B. Mandatory Pre-Launch Fixes & Additions (Must Complete Before Commercial Launch)

| # | Mandatory Pre-Launch Item | Why It Blocks Commercial Launch in Myanmar | Effort |
| :- | :--- | :--- | :---: |
| 1 | **Fix Excel Import Web UI Column Specs & Ship Downloadable `.xlsx`/`.csv` Templates (`OPS-P0-01`)** | Every Myanmar shop migrating from paper/Excel will fail `100%` of `OPENING_STOCK` (`quantity_on_hand` vs `quantity`) and `HISTORICAL_INVOICES` (`grand_total` vs line columns) rows if they follow `/admin/imports`. | `S` |
| 2 | **Fix MMK Default `currencyScale = 0` Across Schema, Provisioning DTO & Seed (`DB-P1-01`)** | Myanmar Kyat has no fractional pyas in circulation; defaulting new MMK shops to `scale = 2` creates uncollectible `.50 MMK` tax/discount fractions and locks `finance.currency` after the first stock entry. | `S` |
| 3 | **Fix `Subscription.status <-> Tenant.status` Sync, `null` = Unlimited Quota Bug & `maxUsers` Bypasses (`DB-P0-01`, `SCAL-P1-01`)** | Suspending/cancelling a subscription currently leaves the shop active and grants **unlimited** branches and users, while suspending/reactivating staff bypasses `maxUsers`. | `S` |
| 4 | **Fix Multi-Role Cross-Branch RBAC Escalation (`SEC-P1-01`) & `@RequirePermissionOrApproval` Bug (`SEC-P2-01`)** | Multi-branch tenants cannot risk a `Manager@BranchA + Cashier@BranchB` user mutating Branch B stock via Excel import or reading Branch B daily closings/expenses, nor broken manager PIN modals. | `S` |
| 5 | **Staff/Owner Password Reset + Lockout Unlock + Super-Admin MFA Backup Codes (`SEC-P1-02`)** | Operating commercial SaaS without Owner/Super-Admin password reset and TOTP backup codes forces engineering to run manual SQL against Production DB on every forgotten password. | `M` |
| 6 | **Require `REDIS_URL` in Production & Cache `/api/v1/health/ready` Probes (`SEC-P1-03`, `SEC-P1-04`)** | Prevents brute-force rate-limit fragmentation across Vercel Serverless isolates and closes unauthenticated multi-pool DB saturation via `/health/ready`. | `S` |
| 7 | **Batch `ImportsService.commitImport` & Align HTTP Request Timeouts (`PERF-P1-01`)** | Onboarding a standard 2,000–5,000 SKU Myanmar electrical/hardware catalog must not time out at `35s` due to 20,000 sequential SQL queries. | `M` |
| 8 | **Multi-Shard Production Migration Loop (`cd-production.yml`) & Automated Encrypted Off-Provider DB Backups (`OPS-P1-01`, `OPS-P1-02`)** | Protects tenant financial books with daily automated encrypted backups + restore verification, and ensures all `ADR-0022` pooled shards & dedicated DBs migrate in lockstep. | `M` |
| 9 | **Fix Working-Tree Prettier CI Failure & `.dockerignore` `.storage` Exclusion (`OPS-P2-01`, `SEC-P2-05`)** | Restores green `pnpm run format:check` in CI and prevents local `apps/api/.storage/` files from leaking into Docker images. | `S` |

---

## 2. Recommended Before Launch (High-Leverage Commercial Polish)

These items are **not hard technical security blockers** for a 1–5 shop assisted pilot, **but** they dramatically reduce support friction and match day-to-day expectations of Myanmar shop owners and cashiers. Include in the pre-launch sprint if schedule permits (or ship in Month 2 before broad commercial sales):

1. **Platform Super-Admin Web Console (`(platform)` UI) + Manual MMK SaaS Billing Ledger:**
   - Web console for Super-Admins to provision tenants, view shard routing (`dbKey`), assign plans, record manual KBZPay/WavePay/Bank SaaS subscription payments, and track renewal dates (`endsAt`) without CLI calls, paired with a read-only **Plan & Usage** card in the tenant's `/admin/settings` and a `PAST_DUE` renewal banner.
2. **Static MMQR / KBZPay / WavePay QR Image Display at POS & Dedicated `WAVEPAY` Payment Method:**
   - Allow shops to upload their static MMQR / KBZPay / WavePay receiver QR images in Shop Profile so cashiers can pop up the scannable QR on the POS checkout modal, and add `WAVEPAY` as a distinct enum code so Daily Closing separates KPay vs WavePay totals cleanly.
3. **Production Transactional Email / SMS Adapter (or Hide Broken Email-Invite Tab):**
   - Wire Resend / SES + a Myanmar SMS gateway (e.g., SMSPoh) for staff invitations and password-reset OTPs — *or*, until wired, hide the non-functional "Invite by Email" UI tab so Owners exclusively use the working **Direct Staff Creation** (`POST /api/v1/users`) flow.
4. **Printed Bilingual Shop Secondary Name & Taxonomy Edit UI:**
   - Render `tenantNameSecondary` (`မြန်မာ` shop name) on 80mm/58mm/A4 printed receipts (`InvoicePrintDialog` & `ReceiptPrintDialog`), seed bilingual Myanmar unit names on new tenants (`DEFAULT_UNIT_TEMPLATES`), and wire `PATCH /categories/:id` (with parent tree selector), `PATCH /brands/:id`, and `PATCH /units/:id` on `/admin/catalog?tab=taxonomy`.
5. **POS Customer Combobox Search (`>100` Customers) & Zawgyi / Myanmar Numeral Normalization:**
   - Replace POS's `limit: 100` customer preload with debounced server search so wholesale shops with 300+ credit customers can select any account at POS, and normalize Myanmar digits (`၀-၉` -> `0-9`) + Zawgyi search/import text.
6. **Durable PostgreSQL-Backed `JobsModule` (`business.background_jobs`):**
   - Replace `FairTenantJobQueueService`'s volatile RAM `Map` before exposing `/api/v1/jobs` to Web users (or disable `/api/v1/jobs` routes until persisted in PostgreSQL).

---

## 3. Post-Launch (Months 3–6 Commercial Expansion)

Defer these capabilities until initial paying Myanmar shops are live and generating real operational feedback:

- **Multi-Branch & Catalog Operations (Month 3):**
  - Inter-branch **Stock Transfers** (`TRANSFER_OUT` / `TRANSFER_IN` with in-transit status and receiving confirmation).
  - Master-data & transactional Excel/CSV exports (Products, Customers, Suppliers, Invoices, POs) and bulk importers for Suppliers and `ProductUnitConversion`s.
  - Multi-barcode per UOM (piece barcode vs box/carton barcode) and thermal barcode/price-tag sticker printing.
  - Purchase Return supplier refund/debit-note settlement and AP payment reversal.
  - Optional per-denomination (`10,000`..`50` MMK) cash shift counting using existing `cash_denominations` tables.
- **Electronics & Wholesale Vertical Pack (Month 4):**
  - **Serial Number / IMEI Tracking** (GRN -> Stock -> POS Sale -> Sales Return) and printed **Warranty Certificates** for mobile phone, computer, and home-appliance shops.
  - **Quantity-Break Wholesale Price Tiers** and **Customer Group Price Lists** (Contractor / Dealer / VIP pricing).
  - Standalone **Myanmar Commercial Tax (5%) Output/Input Report**.
- **Grocery / Mini-Market Pack & Resilient POS (Month 5):**
  - **Batch / Lot & Expiry Date (FEFO)** tracking with near-expiry dashboard alerts for mini-markets, cosmetics, and pharmacies.
  - Weighing-scale variable-weight/price EAN-13 (`20`–`29` prefix) barcode parsing.
  - **Low-Bandwidth / Offline-Resilient POS**: Server-synced parked carts across counter terminals, IndexedDB product catalog caching, and local preview calculation during brief ISP drops.
- **PLG Self-Service SaaS, Multi-Shop Mobile App & Apparel Matrix (Month 6):**
  - Public self-service trial sign-up + guided first-login Shop Setup Wizard + feature/SKU/storage plan entitlements + annual billing cycles.
  - **Multi-Shop Customer Mobile App** (dynamic Shop QR/Code binding so one App Store binary serves all SaaS tenants), offline read cache, Viber PDF receipt sharing, and scannable digital loyalty QR card.
  - **Size × Color Product Variants** & variant-level inventory for clothing, footwear, and fashion retail.

---

## 4. Not Necessary (Explicit Non-Goals for Commercial Launch & Year 1 MVP)

1. **Live Automated Consumer Payment Gateway Integration at POS (KBZPay/WavePay/MPU/2C2P APIs):**
   - Over 95% of Myanmar SMB retail counters settle KPay/WavePay/MMQR via customer-scanned static QR codes verified visually on the shop's merchant phone + recorded reference number. Building merchant-acquiring API/webhook integrations per shop adds massive KYC delays and zero MVP sales lift.
2. **Full Double-Entry General Ledger, Chart of Accounts & Balance Sheet:**
   - Operational P&L (`profit-loss`), Cash Flow, WAC Inventory Valuation, Expenses, and AR/AP Aging + CSV export fully satisfy Myanmar SMB shop owners; external CPAs import CSV summaries when annual statutory filings are needed.
3. **Microservices Decomposition or Custom Message Brokers (Kafka / RabbitMQ):**
   - The 28-module NestJS Clean Architecture monolith + hybrid pooled/dedicated PostgreSQL databases (`ADR-0022`) comfortably scales to hundreds of shops with far lower operational cost and latency.
4. **Flutter Web or Staff POS Screens Inside the Flutter Mobile App:**
   - Explicitly prohibited by `ADR-0008` and `ADR-0013`. Tablet/desktop responsive Next.js (`/counter` + `/admin/pos`) serves all staff workflows, while Flutter (`apps/mobile`) remains lean and purpose-built for retail customers.
5. **Electronics Repair Workshop / RMA Ticketing System:**
   - Specialized repair-shop workflow (`XL` complexity) is orthogonal to core retail/wholesale inventory & POS and should remain out of Year 1 core scope.
