# ADR-0028: Vela POS Delta Sync, Batch Offline Sale Reconciliation, Receipt Archive & Hardware HID Scanner

**Status:** Accepted  
**Date:** 2027-01-01  
**Extends:** [ADR-0002](./ADR-0002-modular-monolith-clean-architecture-nestjs.md), [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md), [ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md), [ADR-0018](./ADR-0018-high-precision-unit-conversions-and-quantity-scales.md), [ADR-0024](./ADR-0024-double-entry-general-ledger.md), [ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md), [ADR-0027](./ADR-0027-vela-unified-mobile-design-system-and-clean-architecture.md)

---

## Context

[ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md) established the `apps/pubspec.yaml` Dart Pub Workspace (`apps/mobile_core`, `apps/mobile`, `apps/mobile_pos`) and Phase 1 offline-first checkout in **Vela POS** (`apps/mobile_pos`), backed by SQLite v1 (`SqlitePosLocalStore`) and single-sale replay against live `POST /api/v1/sales/checkout`.

Operating Vela POS continuously across multi-thousand-SKU shops on intermittent 4G networks exposed four Stage 2 architectural gaps that live checkout replay and full catalog reloads cannot solve safely:

1. **Full Catalog & Inventory Reload Overhead:** Re-downloading the entire product catalog, branch stock table, and customer list on every reconnect wastes mobile bandwidth, slows counter startup, and leaves archived or deactivated products/customers lingering unless the whole cache is replaced.
2. **Offline Sale Replay Friction (Oversold Stock & Closed Shifts / Prior Business Dates):** Replaying queued counter sales directly against `POST /api/v1/sales/checkout` fails permanently in two common retail scenarios:
   - Another counter or backoffice transaction sold the remaining stock while the terminal was offline, causing live checkout (`allowNegativeStock: false`) to reject a sale whose goods have already left the shop.
   - An offline sale captured yesterday (or during an earlier closed cashier shift) reconnects after the prior day's `business.daily_closings` row is `CONFIRMED`, tripping `409 BUSINESS_DATE_CLOSED` or `409 CASHIER_SESSION_STALE_DATE`.
3. **Offline Receipt Reprints & Cache Hygiene:** Once outbox items sync and are pruned, cashiers lose offline access to prior ESC/POS receipts for customer reprints, and a manual cache reset must never endanger unsynced financial records or stored receipts.
4. **Physical Counter Barcode Scanners:** Retail counters frequently connect USB-OTG or Bluetooth HID barcode guns that emit rapid keyboard bursts; camera-only scanning slows high-volume checkout, while naive global keystroke listeners hijack active form inputs and modal dialogs.

---

## Decision

### 1. Incremental Delta Sync for Catalog, Inventory & Customers

1. **Optional `updatedSince` Query Parameter & Server-Authoritative Clock:**
   - Add an optional `updatedSince` (ISO-8601 UTC timestamp) query parameter to:
     - `GET /api/v1/products` (`products.read`)
     - `GET /api/v1/inventory` (`inventory.read`)
     - `GET /api/v1/customers` (`customers.read`)
   - Every paginated response from these endpoints returns a server-authoritative `meta.serverTime` (ISO-8601 UTC timestamp captured on the server at the start of the tenant read transaction, prior to row fetch) inside the standard pagination `meta` envelope so Vela POS never relies on device wall-clock time and never drops concurrent writes committed mid-page.
   - Delta queries filter inclusively (`updated_at >= updatedSince`) with client-side idempotent upsert by primary key so concurrent updates sharing the same millisecond are never skipped.
2. **Tombstone Inclusion on Delta Requests:**
   - When `updatedSince` is provided on `GET /api/v1/products` or `GET /api/v1/customers`, the server includes archived and deactivated records (`is_active = false` or `archived_at IS NOT NULL`) whose `updated_at >= updatedSince` even when default active-only listing would hide them.
   - Vela POS deletes or deactivates those tombstoned records from active local lookup tables (`catalog_items`, `customers`) so cashiers cannot ring up archived SKUs or inactive customers, while retaining immutable historical receipt snapshots in `receipt_archive` and queued payloads in `outbox_sales`.
3. **Indexing & SQLite `v2` Cursor Persistence:**
   - PostgreSQL `business.inventory` already maintains `(tenant_id, branch_id, updated_at DESC)`; add leading-`tenant_id` indexes `(tenant_id, updated_at)` on `business.products` and `business.customers` for index-backed delta scans under RLS.
   - Vela POS persists sync watermarks per `(tenant_id, branch_id, resource)` (`products`, `inventory`, `customers`) in the SQLite v2 `sync_cursors` table, advancing a resource cursor to `meta.serverTime` only after all pages commit atomically.
   - **Automatic Full-Sync Fallback:** Vela POS automatically performs a full sync whenever a resource cursor is absent, older than **30 days**, or manually cleared.

### 2. Batch Offline Sale Reconciliation (`POST /api/v1/sales/offline-sync`)

Supersedes the provisional Phase 2 endpoint path noted in [ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md) by placing batch reconciliation directly inside the existing `SalesModule` (`apps/api/src/modules/sales/`) as `POST /api/v1/sales/offline-sync`:

1. **Batch Envelope, Chronological Ordering & Per-Sale Transaction Isolation:**
   - Protected by `@RequireAudience("STAFF")`, RBAC `sales.create` (plus `payments.write` when tenders are present), server-derived `StaffTenantContext`, branch-access enforcement (`assertBranchAccess`), and PostgreSQL `FORCE ROW LEVEL SECURITY` via `BusinessUnitOfWork` (`retail_erp_app`, `NOBYPASSRLS`).
   - Accepts **1 to 50** queued offline POS sales per request.
   - Before processing, the server sorts batch items chronologically by `offlineSoldAt` ascending so sequential stock deductions and oversold conflict attribution reflect actual counter chronology.
   - Each sale executes in its **own isolated idempotent `BusinessUnitOfWork` transaction** keyed by that sale's client-generated `idempotencyKey` (`business.idempotency_records`, endpoint `"POST /api/v1/sales/offline-sync"`). A rejected sale never rolls back valid sibling sales in the same batch, and flaky-network retries replay stored results without duplicating sales, invoices, stock movements, payments, or GL entries.
2. **Strict Online-Only Guardrails:**
   - Guardrails from [ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md) remain non-negotiable both in Vela POS and server-side on `POST /api/v1/sales/offline-sync`:
     - **Credit sales** (any unpaid balance leaving `outstandingAmount > 0`, partial payment below `grandTotal`, or credit-limit overrides) are strictly rejected.
     - **Parked draft conversions** (referencing an existing server `DRAFT` `saleId`) are strictly rejected.
     - **Unapproved over-cap discounts** (effective cumulative discount exceeding the authenticated cashier's `maxDiscountPercent` — offline discount override tokens are forbidden) are strictly rejected.
     - Loyalty redemptions, credit-note redemptions, and voids/returns remain online-only.
3. **Approved Oversold Offline Sales Policy:**
   - **Live Checkout Unchanged:** Live `POST /api/v1/sales/checkout` continues strictly blocking negative stock (`allowNegativeStock: false`).
   - **Controlled Offline Negative-Stock Finalization:** Strictly scoped to `POST /api/v1/sales/offline-sync`, already-completed offline counter sales encountering insufficient on-hand branch stock at sync time are **still finalized** by explicitly passing `allowNegativeStock: true` through `InvoicesFacade` -> `InventoryFacade.applyBatchSaleOutMovementsInCurrentTx`.
   - **Conflict Ledger & Audit Trail:**
     - `business.sales` gains `offline_sold_at` (`TIMESTAMPTZ`, nullable), `offline_receipt_number` (`VARCHAR(64)`, nullable), `is_late_offline_sync` (`BOOLEAN`, default `false`), and `reconciliation_status` (`NONE` | `OVERSOLD_OFFLINE` | `RESOLVED`, default `NONE`). Oversold offline sales are stamped `reconciliation_status = 'OVERSOLD_OFFLINE'`.
     - Inside the same `BusinessUnitOfWork` transaction, every SKU whose deduction produces or deepens a negative available balance writes a record into **`business.offline_sync_conflicts`** (`tenant_id`, `branch_id`, `sale_id`, `invoice_id`, `product_id`, `offline_receipt_number`, `conflict_type`, exact **`DECIMAL(28, 10)`** `available_before_base_qty`, `requested_base_qty`, `shortfall_base_qty`, `balance_after_base_qty`, `status`, resolution metadata) protected by intra-business composite foreign keys `(tenant_id, ref_id)` and `FORCE ROW LEVEL SECURITY` (`ADR-0012`, `ADR-0018`).
     - An immutable `business.audit_logs` record is appended inside the same transaction so managers can review oversold conflicts and reconcile physical inventory through standard **Stock Counts** / approved **Stock Adjustments** without mutating finalized invoices or append-only `inventory_movements` (`ADR-0004`).
4. **Approved Late-Synced Shift & Timestamp Policy:**
   - **Sales Chronology Preserved:** The true counter timestamp `offlineSoldAt` is preserved on `Sale.soldAt`, `Sale.offlineSoldAt`, and `Invoice.issuedAt` so daily sales reporting and customer receipt dates accurately reflect when goods were sold.
   - **Settlement & GL Attached to Active Open Shift on Today's Open Business Date:** Payment settlement (`Payment.paidAt`, `Invoice.finalizedAt`, `CashMovement.occurredAt`) and double-entry General Ledger posting (`JournalEntry.entryDate`, [ADR-0024](./ADR-0024-double-entry-general-ledger.md)) are posted at sync time against the cashier's **currently open cashier session (`cashierSessionId`) on today's open business date** (validated via `CashManagementFacade.assertBusinessDateOpenInCurrentTx(..., syncNow)` and `resolveCashContextInCurrentTx(..., { mustBeInDrawer: true, occurredAt: syncNow, requireCurrentBusinessDate: true })`).
   - **Prior-Day Closing Protection & `LATE_OFFLINE_SYNC` Audit Tag:** Confirmed prior-day `business.daily_closings` and closed `business.cashier_sessions` are never reopened, mutated, or tripped by late-synced offline sales. Whenever `offlineSoldAt` belongs to a prior tenant business date or predates the active open cashier session (closed shift), the server records a **`LATE_OFFLINE_SYNC`** audit tag in `business.audit_logs` (capturing `offlineSoldAt`, `syncedAt`, original business date, settlement business date, and active `cashierSessionId`).
5. **Acyclic Module Boundaries Preserved (`ADR-0002`):**
   - `InventoryFacade.applyBatchSaleOutMovementsInCurrentTx` returns per-SKU oversold shortfall metadata alongside `totalCost`, which `InvoicesFacade.createAndFinalizeFromCheckoutInCurrentTx` surfaces back to `SalesService`. `SalesModule` persists `business.offline_sync_conflicts` via its own repository port inside the active transaction, introducing zero new module dependencies or circular imports.

```mermaid
sequenceDiagram
    participant POS as Vela POS Outbox
    participant Sales as SalesService (offline-sync)
    participant UoW as BusinessUnitOfWork (RLS)
    participant Cash as CashManagementFacade
    participant Inv as InvoicesFacade & InventoryFacade
    participant GL as AccountingFacade & AuditLogsFacade

    POS->>Sales: POST /api/v1/sales/offline-sync (1..50 sales)
    Sales->>Sales: Sort batch by offlineSoldAt ASC
    loop For each sale (isolated per-sale transaction)
        Sales->>UoW: runInTenantTransaction(principal)
        UoW->>UoW: executeIdempotent(idempotencyKey)
        Sales->>Sales: Reject credit / draft / over-cap discount
        Sales->>Cash: Assert today open + resolve open cashierSessionId (syncNow)
        Sales->>Inv: Finalize Sale & Invoice (issuedAt=offlineSoldAt, finalizedAt=syncNow, allowNegativeStock=true)
        Inv->>Inv: Deduct stock & capture exact DECIMAL(28,10) shortfalls
        Inv->>GL: Post Payment (paidAt=syncNow) & GL (entryDate=syncNow)
        alt Stock shortfall detected
            Sales->>UoW: Stamp reconciliation_status='OVERSOLD_OFFLINE' + insert offline_sync_conflicts
        end
        alt offlineSoldAt in prior business date or closed shift
            Sales->>GL: Append audit log with LATE_OFFLINE_SYNC tag
        end
        UoW-->>Sales: Commit single sale outcome
    end
    Sales-->>POS: Per-sale results (SYNCED / OVERSOLD_OFFLINE / REJECTED)
```

### 3. SQLite `v2` Receipt Archive & Safe Cache Isolation (`apps/mobile_pos`)

1. **Non-Destructive Schema Upgrade (`schemaVersion: 1 -> 2`):**
   - `SqlitePosLocalStore` upgrades in place via `onUpgrade` without wiping existing `outbox_sales`, `catalog_items`, `customers`, `branches`, or `kv_meta`.
   - Adds **`sync_cursors`** keyed by `(tenant_id, branch_id, resource)` with `cursor_iso` and `updated_at_iso`.
   - Adds **`receipt_archive`** keyed by `(tenant_id, branch_id, receipt_key)` with indexes on `(tenant_id, branch_id, sold_at_iso DESC)` and normalized receipt/customer search columns, storing complete immutable ESC/POS line-item, tax/discount, and tender JSON snapshots for **100% offline receipt search and 80mm/58mm thermal reprints**.
   - **Rolling Retention Policy:** Automatically prunes `receipt_archive` per `(tenant_id, branch_id)` to a rolling cap of **500 receipts** and **30 days** (`sold_at_iso`), keeping on-device storage bounded.
2. **Safe Cache Reset & Logout / Tenant-Switch Isolation:**
   - **Clear Local Catalog Cache:** Clears **only** `catalog_items`, `customers`, and `sync_cursors` (forcing a clean full delta-baseline reload on next sync). It **never** touches `outbox_sales`, `receipt_archive`, or non-secret hardware `printer_config`.
   - **Logout / Tenant Switch:** Checks `pendingOutboxCount` before proceeding. When `pendingOutboxCount > 0`, Vela POS displays a prominent blocking warning dialog (`showVelaConfirmDialog`) alerting staff that unsynced offline sales remain on the device. Upon confirmed sign-out or tenant switch, **all** local operational tables (`catalog_items`, `customers`, `branches`, `sync_cursors`, `outbox_sales`, `receipt_archive`, and tenant-scoped `kv_meta`) are wiped completely alongside OS Keychain/Keystore auth tokens so zero data bleeds across shops. Zero secrets (JWTs, refresh tokens, PINs, passwords, device tokens) are ever written to SQLite.

### 4. Hardware USB / Bluetooth HID Barcode Gun Input (`apps/mobile_pos`)

- Introduce a toggleable **`PosHardwareScannerListener`** wrapper on the POS counter workspace that captures rapid HID keyboard bursts from USB-OTG and Bluetooth HID barcode scanners:
  - **Burst Detection Heuristics:** Buffers consecutive printable keystrokes arriving with **`< 50ms`** inter-key gap, requires a minimum payload length of **4 characters**, and dispatches cleanly on **`Enter`** or **`Tab`** termination. Slow manual typing or short stray keypresses are ignored without disrupting normal keyboard navigation.
  - **Non-Hijacking Focus Discipline:** Automatically stands down whenever an editable text input (`EditableText` / `TextField`) has focus or a modal dialog, bottom sheet, or overlay route sits above the POS checkout surface.
  - **Myanmar Digit Normalization & `< 5ms` Offline Lookup:** Normalizes Myanmar digits (`၀`–`၉` -> `0`–`9`), trims whitespace, recognizes `vela://member/<CUST-CODE>` member QR payloads ([ADR-0027](./ADR-0027-vela-unified-mobile-design-system-and-clean-architecture.md)), and resolves product barcodes/SKUs offline in **`< 5ms`** via `SqlitePosLocalStore.findCatalogByExactCode` (`idx_catalog_barcode` -> `idx_catalog_sku`).

---

## Consequences

- **Positive:**
  - **Fast, Bandwidth-Efficient Sync:** Reconnects fetch only rows changed since `meta.serverTime`, keeping counter tablets responsive over Myanmar 4G networks while cleanly removing archived products/customers via tombstones.
  - **Zero Stranded Offline Sales:** Completed counter sales finalize reliably even when stock raced to zero or when a sale syncs after a prior shift or daily closing was confirmed, while live POS retains strict `allowNegativeStock: false` protection and confirmed `daily_closings` remain immutable.
  - **Exact Financial & Inventory Auditability:** Every oversold shortfall is persisted in `DECIMAL(28, 10)` inside `business.offline_sync_conflicts` and `business.audit_logs`, every late-synced sale carries `LATE_OFFLINE_SYNC`, and GL/cash-drawer postings stay balanced and tied to an open shift.
  - **Counter Resilience & Speed:** Cashiers can search and reprint recent receipts 100% offline, safely refresh stale catalogs without risking outbox loss, and scan barcodes effortlessly with standard USB/Bluetooth HID counter guns.
- **Negative / Trade-offs:**
  - Sales reports queried by `Sale.soldAt` / `Invoice.issuedAt` vs. cash-drawer / GL reports queried by `Payment.paidAt` / `JournalEntry.entryDate` can differ by the exact total of `LATE_OFFLINE_SYNC` sales synced on a later business date; reporting and finance teams reconcile this timing difference directly via the `LATE_OFFLINE_SYNC` audit records.
  - Negative inventory balances created exclusively by `OVERSOLD_OFFLINE` sales require manager follow-up via Stock Counts / Stock Adjustments to bring physical and system stock back into parity.
  - Adding `meta.serverTime`, `updatedSince`, and `POST /api/v1/sales/offline-sync` requires OpenAPI regeneration (`packages/api-contracts` -> `packages/api-client`) and coordinated Prisma migration + RLS policy deployment across all Business DBs (`ADR-0012`).

---

## Alternatives Considered

1. **Block Oversold Offline Sales and Hold Them in a Manual Retry Queue:** Rejected — the goods have already left the shop counter and cash has been collected. Blocking finalization corrupts cash-drawer reconciliation, delays GL revenue recognition, and forces cashiers into error-prone manual re-entry. Controlled negative stock strictly scoped to `offline-sync` plus `business.offline_sync_conflicts` preserves both financial completeness and manager visibility.
2. **Backdate Payments, Cash Movements, and GL Entries to `offlineSoldAt` and Auto-Reopen Closed Shifts / Daily Closings:** Rejected — mutating a confirmed `daily_closings` snapshot or closed `cashier_session` breaks cash-drawer accountability, violates closed-period audit integrity, and complicates statutory GL reporting (`ADR-0024`). Separating `soldAt`/`issuedAt` from `paidAt`/`finalizedAt`/`entryDate` with `LATE_OFFLINE_SYNC` preserves both accurate sales chronology and immutable closed shifts.
3. **Single-Transaction Batch Commit for All 50 Offline Sales:** Rejected — one validation failure (e.g., an unapproved discount or tampered payload) would roll back 49 valid offline sales and stall outbox drainage. Per-sale isolated idempotent `BusinessUnitOfWork` transactions ensure forward progress and exact retry safety.
4. **Separate Soft-Delete Tombstone Tables Instead of `updatedSince` on Existing Catalog/Customer Tables:** Rejected — `business.products` and `business.customers` already maintain `is_active`, `archived_at`, and `updated_at` (`TIMESTAMPTZ`). Including inactive/archived rows updated since `updatedSince` avoids extra schema churn and guarantees atomic consistency with product/customer updates.
5. **Global Raw Keyboard Interceptor for HID Barcode Scanners Without Focus Gating:** Rejected — intercepts user typing inside search bars, discount/quantity inputs, and PIN dialogs. Gating on non-editable focus and top-route visibility keeps HID gun scanning fast and safe.

---

## Observable Acceptance Criteria

- **Delta Sync & Tombstones:** `GET /api/v1/products`, `GET /api/v1/inventory`, and `GET /api/v1/customers` accept valid ISO-8601 UTC `updatedSince`, reject malformed timestamps (`400`), always return `meta.serverTime`, return archived/inactive tombstones when `updatedSince` is set on products/customers, and pass real PostgreSQL `retail_erp_app` cross-tenant RLS isolation tests.
- **Batch Offline Reconciliation:** `POST /api/v1/sales/offline-sync` enforces `1..50` items, sorts by `offlineSoldAt` ascending, runs isolated per-sale idempotent `BusinessUnitOfWork` transactions, rejects credit sales / draft conversions / unapproved over-cap discounts, keeps live `POST /api/v1/sales/checkout` strictly `allowNegativeStock: false`, finalizes oversold offline sales with `reconciliation_status = 'OVERSOLD_OFFLINE'` + `business.offline_sync_conflicts` (`DECIMAL(28, 10)`, `FORCE ROW LEVEL SECURITY`) + audit logs, and posts late-synced settlements (`Payment.paidAt`, `Invoice.finalizedAt`, `JournalEntry.entryDate`) to the open session on today's open business date with `LATE_OFFLINE_SYNC` without tripping confirmed prior-day `daily_closings`.
- **SQLite `v2` & Cache Isolation:** In-place v1 -> v2 migration preserves existing outbox rows; `sync_cursors` falls back to full sync when missing, `> 30 days` old, or cleared; `receipt_archive` enforces rolling `500` receipts / `30 days` retention and supports offline search + reprint; "Clear Local Catalog Cache" never deletes `outbox_sales` or `receipt_archive`; logout/tenant switch warns when `pendingOutboxCount > 0` and wipes all local tables upon confirmed sign-out.
- **Hardware HID Scanner:** `PosHardwareScannerListener` is toggleable, captures `< 50ms` bursts (`>= 4` chars terminated by Enter/Tab), ignores input when a text field or modal is active, normalizes Myanmar digits (`၀-၉`), and resolves barcodes/SKUs in `< 5ms` via offline SQLite lookup.
