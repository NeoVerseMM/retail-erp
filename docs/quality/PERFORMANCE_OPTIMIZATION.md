# Performance Optimization & Caching Architecture

- **Applies To**: `apps/api` (NestJS 11 + Prisma 7 + PostgreSQL 16 + Redis), `apps/web` (Next.js 16), and `apps/mobile` (Flutter)
- **Related Documents**: [SYSTEM_QUALITY_AUDIT.md](./SYSTEM_QUALITY_AUDIT.md) · [LOADING_AND_ERROR_HANDLING.md](./LOADING_AND_ERROR_HANDLING.md) · [OBSERVABILITY.md](./OBSERVABILITY.md) · [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md)

---

## 1. POS Checkout & Hot-Path Database Optimization (`apps/api`)

### 1.1 Measured POS Checkout Before / After Benchmark (`benchmark-pos-checkout.ts`)

Executed against local PostgreSQL using the restricted `retail_erp_app` (`NOBYPASSRLS`) runtime role across `5` isolated tenants with `FORCE ROW LEVEL SECURITY`, `ADR-0014` (`2dp` money / `1dp` quantity), and active POS cash drawer sessions ([benchmark-pos-checkout.ts](../../apps/api/scripts/benchmark-pos-checkout.ts)):

| Workload (`5` Tenants, `0` Errors)                            | Baseline (Before)                 | Post-Optimization                            | Improvement                                  |
| ------------------------------------------------------------- | --------------------------------- | -------------------------------------------- | -------------------------------------------- |
| **SQL Round-Trips / 1-Item Checkout**                         | `115` queries                     | **`76` queries**                             | **`-33.9%`**                                 |
| **SQL Round-Trips / 10-Item Checkout**                        | `223` queries                     | **`76` queries**                             | **`-65.9%` (`O(1)` constant wrt cart size)** |
| **Single-Terminal 10-Item Latency (`n=15`)**                  | P50 `108.03 ms` · P95 `114.83 ms` | P50 `49.09–68.46 ms` · P95 `55.14–79.93 ms`  | **`-36.6%` to `-54.6%` P50**                 |
| **5-Tenant Concurrent 1-Item Latency (`n=30` + mixed reads)** | P50 `76.68 ms` · P95 `143.03 ms`  | P50 `64.72–65.12 ms` · P95 `96.27–106.86 ms` | **`-25.3%` to `-32.7%` P95**                 |
| **5-Tenant Concurrent 10-Item Latency (`n=30`)**              | P50 `116.25 ms` · P95 `125.95 ms` | P50 `69.62–71.34 ms` · P95 `76.56–77.16 ms`  | **`-38.6%` to `-40.1%` P50/P95**             |

### 1.2 Key Checkout & Transaction Optimizations Implemented

1. **Constant-Query Batch Stock Locking & Movement Recording** ([prisma-inventory.repository.ts](../../apps/api/src/modules/inventory/infrastructure/prisma-inventory.repository.ts)):
   - `ensureAndLockBatchStockState` sorts unique `productId`s ascending (`product_id ASC`) to guarantee deadlock-free lock acquisition (`inventory -> products -> customers -> number_sequences`), performs a single `INSERT ... ON CONFLICT DO NOTHING`, acquires `SELECT ... FOR UPDATE` in batch, applies balance deltas via a single parameterized `UPDATE ... FROM (VALUES ...)`, and inserts movements via `tx.inventoryMovement.createMany`.
   - Pre-resolved `allowNegativeStock` is passed from cart context instead of re-querying `business.settings` per line item.
2. **Single-Query Atomic Document Number Allocation** ([number-sequence.service.ts](../../apps/api/src/common/infrastructure/database/number-sequence.service.ts)):
   - Collapsed the 3-query sequence lookup/increment (`branch` miss -> `null` fallback -> `UPDATE`) into a single CTE selecting `ORDER BY (branch_id IS NOT NULL) DESC LIMIT 1 FOR UPDATE` + `UPDATE ... RETURNING`, cutting sequence queries across `SALE`, `INVOICE`, `PAYMENT`, and `RECEIPT` from `12` to `4`.
3. **Bulk Line-Item Persistence & Eliminated Duplicate Graph Reloads**:
   - Replaced per-line `tx.saleItem.create`, `tx.invoiceItem.create`, `tx.salesReturnItem.create`, `tx.purchaseItem.create`, `tx.goodsReceiptItem.create`, and `tx.purchaseReturnItem.create` loops with `createMany`.
   - Eliminated duplicate `Sale.findById`, intermediate `Invoice.findDetailById`, and duplicate `assertBusinessDateOpen` reloads during checkout, and populated per-branch `maxDiscountPercent` onto `StaffTenantContext` so `POST /api/v1/sales/calculate` executes zero RBAC queries.
4. **Decoupling `argon2id` & Platform Lookups from Business Row Locks**:
   - `AuthService.staffPinLogin`, `ApprovalsFacade.createApproval`, and `DiscountOverrideFacade.issueOverrideToken` verify `argon2id` hashes and Platform memberships **outside** row-locked Business DB transactions (with TOCTOU draft-sale re-verification on commit).
   - Wired cached `TenantCalendarService` across Business repositories (`invoices`, `reports`, `loyalty`, `expenses`, `customers`, `suppliers`) with explicit `invalidateTenant(tenantId)` on settings/shop-profile updates.

---

## 2. Report Consolidation, Batch N+1 Elimination & Indexes

1. **Zero `Promise.all` Over Single Interactive Transactions**:
   - Removed all `Promise.all` query arrays bound to a single Prisma interactive transaction `tx` across `PrismaReportRepository`, `PrismaCashManagementRepository`, `PrismaCustomerRepository`, and `PrismaSupplierRepository`, eliminating `pg` concurrent-query deprecation warnings and `25P02` cascading transaction aborts.
   - Consolidated duplicate table scans in `getDashboardData` (`18 -> 11` single-pass queries + SQL `LIMIT 10` top-products CTE), `getProfitLoss` (`includeBreakdowns: false` skips unused SKU queries), `getStockMovementsData` (single dead-stock CTE), and pushed opening-balance (`< from`) + date-window `[from, to]` filtering into SQL for Customer and Supplier statements.
2. **Batch Import, Stock-Count & Loyalty Sweep Scalability**:
   - [prisma-import-batch.repository.ts](../../apps/api/src/modules/imports/infrastructure/prisma-import-batch.repository.ts) projects `jsonb_path_query_array("preview_data", '$[0 to 9]')` on `GET /api/v1/imports` instead of reading 5,000-row JSONB blobs.
   - [imports.service.ts](../../apps/api/src/modules/imports/application/imports.service.ts) batch-preloads SKUs, customers, and migrated invoice numbers (`WHERE ... IN (...)`) and parses XLSX archives asynchronously via `parseSpreadsheetBufferAsync` (`promisify(inflateRaw)` in [spreadsheet-parser.ts](../../apps/api/src/modules/imports/domain/spreadsheet-parser.ts)).
   - [loyalty.service.ts](../../apps/api/src/modules/loyalty/application/loyalty.service.ts) chunks point-expiry sweeps (`200` accounts per transaction via keyset `afterAccountId`), and [prisma-stock-count.repository.ts](../../apps/api/src/modules/inventory/infrastructure/prisma-stock-count.repository.ts) pushes `LIMIT 500` into `listCycleCountCandidates`.
3. **Additive Composite & Partial Indexes (`0014` Business / `0005` Platform)**:
   - Deployed **26** tenant-leading Business composite/partial indexes and **1** Platform token-expiry index (full catalog in [DATABASE_DESIGN.md](../database/DATABASE_DESIGN.md)), including partial covering `Index Only Scan` indexes on open AR invoices (`invoices_tenant_branch_open_ar_due_idx`), open AP purchases (`purchases_tenant_branch_open_ap_due_idx`), and active expiring loyalty lots (`loyalty_point_lots_tenant_active_expiry_idx`).

---

## 3. Connection Pooling, Multiplexed Redis & `TenantCacheService`

### 3.1 Bounded Multi-Database Pool Lifecycle

- [tenant-connection-manager.service.ts](../../apps/api/src/common/infrastructure/database/tenant-connection-manager.service.ts) bounds `tenantRouteCache` (`2,000` LRU entries, `30s` TTL) and tracks `lastUsedAt` per `dbKey` pool in `clientPoolsByKey`, automatically evicting idle non-default pools (`> 10m` idle or `> 32` active pools when `waitingCount === 0 && totalCount === idleCount`).
- [auth-session-verifier.adapter.ts](../../apps/api/src/modules/auth/infrastructure/auth-session-verifier.adapter.ts) caches verified `STAFF`, `PLATFORM`, and **`CUSTOMER`** principals in a bounded `15s` LRU (`2,000` entries), reducing Mobile Customer Portal DB transactions per request from **`3 -> 1` (`-66%`)**, with explicit invalidation on role, status, portal-access, and passcode changes.

### 3.2 Persistent Multiplexed Redis & Tenant Reference Caching

- **Multiplexed Persistent RESP Socket** ([redis-rate-limit.store.ts](../../apps/api/src/common/infrastructure/security/redis-rate-limit.store.ts)): Performs TCP/TLS + `AUTH` + `SELECT` once per connection (instead of opening/destroying 1–2 sockets per HTTP request), pipelines `EVAL`, `GET`, `SET EX`, `DEL`, and `PING` over a FIFO queue, reconnects automatically on drop, and cleanly sends `QUIT` on `OnModuleDestroy`.
- **Fail-Open `TenantCacheService`** ([tenant-cache.service.ts](../../apps/api/src/common/infrastructure/cache/tenant-cache.service.ts)):
  - **Key Isolation**: Tenant reference keys strictly enforce `erp:v1:${env}:t:${tenantId}:ref:${namespace}` (rejecting empty `tenantId`); platform permission metadata uses `erp:v1:${env}:platform:permissions`.
  - **Tiered TTL & Invalidation**: Bounded L1 LRU (`500` entries, `60s` TTL) + L2 Redis (`300s` TTL when `REDIS_URL` is set) with `Date`-preserving serialization and immediate invalidation on `CategoriesService`, `BrandsService`, `UnitsService`, `PermissionsService`, and `RbacCatalogSyncService` mutations.
  - **Financial Safety**: Live stock balances, POS checkout calculations, invoices, payments, loyalty balances, and idempotency ledgers are **never** served from Redis cache. Any Redis failure degrades transparently to PostgreSQL RLS queries.

---

## 4. Next.js Web & Flutter Mobile Client Performance

### 4.1 Staff Admin Web Portal (`apps/web`)

- **250ms Search Debouncing**: [use-debounced-value.ts](../../apps/web/src/lib/use-debounced-value.ts) coalesces both `useQuery` execution and URL `router.replace` updates across all 10 list/report modules (`catalog`, `inventory`, `purchases`, `invoices`, `payments`, `customers`, `expenses`, `branches`, `users`, `reports`), while keeping POS barcode/Enter submission instantaneous.
- **Dynamic Code Splitting (`next/dynamic`) & Package Imports**:
  - Enabled `experimental.optimizePackageImports: ["lucide-react", "@/components/erp-ui"]` in [next.config.ts](../../apps/web/next.config.ts).
  - Deferred `BarcodeScannerModal` (`@zxing/library` — **`456.2 KB`** chunk), `CommandPalette`, `InvoicePrintDialog`, `ReceiptPrintDialog`, 6 secondary POS dialogs, 3 Dashboard chart components, and 4 secondary Report tabs out of initial route `entryJSFiles`.
- **POS Render Isolation & DOM Windowing**:
  - Extracted memoized [pos-catalog-grid.tsx](../../apps/web/src/features/pos/pos-catalog-grid.tsx) (`React.memo` `PosProductTile` + `.erp-pos-tile { content-visibility: auto }`) windowed in `120`-item batches (`Show more products`), preventing tender/note keystrokes from re-rendering up to 2,500 product tiles and capping empty cart `<Select>` `<option>` nodes (`150`).
- **Inactive-Tab Query Gating & Unified Branch Keys**: Gated inactive tab queries on `inventory`, `payments`, and `imports`, and consolidated 10 pages onto `queryKeys.branches.options(tenantId)`.

### 4.2 Customer Mobile Portal (`apps/mobile`)

- Replaced eager list comprehensions with lazy `ListView.builder` across `PortalInvoicesScreen`, `PortalReceiptsScreen`, `PortalLoyaltyScreen`, and `DiagnosticsSheet`, paired with `PortalPageMeta` `"Load More"` pagination (`>25` items) and decoupled `portalRecentInvoicesProvider` (`limit: 5`).
