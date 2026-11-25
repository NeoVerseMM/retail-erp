# Duwun Star Local Dev Data Setup Guide (`duwunstardev`)

This guide explains how teammates populate their local **`duwunstardev`** PostgreSQL database with the complete real-world **Duwun Star** product catalog (**466 priced products**, **932 multi-UOM conversions**) and realistic **DEV operational data** so every developer's local environment matches identically.

> [!CAUTION]
> **Strictly Local `DEV` Only (`duwunstardev`)**
> Never run `dev:import:duwunstar` or `dev:seed:duwunstar` against **UAT (`duwunstaruat`)** or **Production (`duwunstar`)**.
> Both scripts verify `tenant.database.databaseName === "duwunstardev"` and `SELECT current_database() = 'duwunstardev'` before mutating anything and will immediately abort if pointed at any other database.

---

## 1. Prerequisites

Before running the Duwun Star dev data scripts, confirm:

1. PostgreSQL is running locally (Docker Compose or Homebrew/native Postgres on `localhost:5432`) and initialized via [01-init-roles-and-schemas.sh](../../infrastructure/database/init/01-init-roles-and-schemas.sh).
2. Root `.env` exists (copied from `.env.example`) and points to your **local DEV** databases:
   - `PLATFORM_DATABASE_URL` & `PLATFORM_DIRECT_DATABASE_URL` -> `duwunstar_platform_dev`
   - `DEFAULT_BUSINESS_DB_KEY=duwunstar`
   - `BUSINESS_DB_URL_DUWUNSTAR` -> `duwunstardev` (using `retail_erp_app`, `NOBYPASSRLS`)
   - `BUSINESS_DIRECT_DATABASE_URL` -> `duwunstardev` (using `retail_erp_migrator`)
3. Migrations and baseline DEV tenant/branches/users are present (covered in Section 2).

_Use `corepack pnpm` if `pnpm` is not directly on your `PATH`._

---

## 2. Fresh Teammate Local Setup (From Scratch)

Run these commands from the repository root after pulling `main`:

```bash
# 1. Install workspace dependencies and generate Prisma clients
corepack pnpm install
corepack pnpm --filter @retail-erp/api prisma:generate

# 2. Deploy Platform + Business schema & RLS migrations
corepack pnpm --filter @retail-erp/api prisma:migrate:deploy

# 3. Seed baseline DEV tenants (DUWUNSTAR + PILOT), roles, branches, and accounts
SEED_PROFILE=dev corepack pnpm --filter @retail-erp/api prisma:seed

# 4. Purge baseline DW-* demo SKUs, import 466 real Duwun Star products + 11 units + 932 UOM conversions
corepack pnpm --filter @retail-erp/api dev:import:duwunstar -- --reset-dev-data

# 5. Populate realistic operational DEV data across all business tables
corepack pnpm --filter @retail-erp/api dev:seed:duwunstar
```

---

## 3. Updating an Existing Local `duwunstardev` Database

### Option A — Clean Reset Back to Team Baseline _(Recommended after pulling catalog/UOM updates)_

Resets `DUWUNSTAR` transactional data, deletes any legacy `DW-*` demo SKUs, imports all 466 products + 932 multi-UOM conversions, and re-seeds realistic operational demo records (`PILOT` tenant remains untouched):

```bash
corepack pnpm --filter @retail-erp/api dev:import:duwunstar -- --reset-dev-data
corepack pnpm --filter @retail-erp/api dev:seed:duwunstar
```

> [!WARNING]
> `--reset-dev-data` deletes all transactions, stock movements, expenses, audit logs, and any legacy `WH1` branch for `DUWUNSTAR` inside `duwunstardev` before re-seeding. Any manual POS invoices or test records you created locally will be cleared.

### Option B — Non-Destructive Catalog + Multi-UOM Sync

Wait — if a product already has stock movements, its `base_unit_id` cannot change without `--reset-dev-data`. When you only need to upsert new products/conversions on top of an already-migrated catalog:

```bash
corepack pnpm --filter @retail-erp/api dev:import:duwunstar
corepack pnpm --filter @retail-erp/api dev:seed:duwunstar
```

Both scripts are idempotent and safe to run multiple times in sequence.

---

## 4. What Gets Populated in `duwunstardev`

| Area                                  | Seeded Content                                                                                                                                                                                                                                                                                                                                            |
| :------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Branch (`1`)**                      | `MAIN` (`Duwun Star Main Showroom` / `ဓူ၀ံကြယ် ပင်မအရောင်းပြခန်း`)                                                                                                                                                                                                                                                                                              |
| **Units (`11`)**                      | `PCS` (လုံး), `UNIT` (ခု), `LEN` (ချောင်း), `ROLL` (ခွေ), `PKT` (ထုပ်), `BOX` (ဘူး), `BDL` (စည်း), `MTR` (မီတာ, allows decimal), `SET` (စုံ), `CTN` (ဖာ), `DOZ` (ဒါဇင်)                                                                                                                                                                                                |
| **Categories (`10`) & Brands (`30`)** | Wires & Cables, LED Lighting, Breakers & Switchgear, Sockets/Clips/Conduits, Solar Lighting, Wall Switches & Sockets, Conduits/Trunking/Junction Boxes, Fans, Kitchen Appliances, Breaker/Meter Boxes & Boards; `JFresh`, `Monstar`, `Mudra`, `G/M`, `Fusu`, `RR`, `AA`, `Sogo`, `KGL`, etc.                                                              |
| **Products (`466`)**                  | 100% real Duwun Star Burmese/English catalog, 0 zero-price rows, 30 demo EAN-13 barcodes, `reorder_level`, wholesale `average_cost` (`NUMERIC(18,4)`)                                                                                                                                                                                                     |
| **Multi-UOM Conversions (`932`)**     | Every product has **2 selectable secondary UOMs** (`products_without_conversions = 0`): Wires & Cables (`MTR` base ↔ `ROLL` 90m default sale/purchase ↔ `BDL` 450m), Flexible Conduits (`MTR` base ↔ `ROLL` 50m default sale/purchase ↔ `BDL` 250m), plus realistic `PKT`/`BOX`/`DOZ`/`BDL`/`CTN` packs with discounted bulk prices across every category |
| **Inventory**                         | Opening stock for all 466 products at `MAIN`, 2 operational adjustments, and realistic low-stock alerts                                                                                                                                                                                                                                                   |
| **Purchasing**                        | 5 local Myanmar suppliers (`SUP-DW-001`..`005`), 42 `supplier_products`, 4 POs (`RECEIVED`, `PARTIALLY_RECEIVED`, `DRAFT`), 3 GRNs, 3 Supplier Invoices, 2 Purchase Payments, 1 Purchase Return (`PRET-2026-00001`)                                                                                                                                       |
| **Customers & Loyalty**               | Walk-in + 8 named contractors (`CUST-DW-001`..`008`), 5 mobile portal accounts (passcode `246810`), Loyalty Program + 5 active loyalty accounts, point lots & `EARN`/`REDEEM` ledger history                                                                                                                                                              |
| **Sales, AR, Returns & Expenses**     | 13 sales, 14 invoices (`FINALIZED`, `DRAFT`, `VOIDED`, historical `MIGRATED`), 10 split payments & receipts (`CASH`, `BANK_TRANSFER`, `CARD`, `LOYALTY`), discount override approval, 2 sales returns (`CREDIT_NOTE` + `CASH_REFUND`), customer credit note, 5 realistic expenses at `MAIN`, audit logs, and synchronized `number_sequences`              |
| **Isolation Check**                   | `PILOT` test tenant rows remain untouched                                                                                                                                                                                                                                                                                                                 |

---

## 5. Verify Your Local Database State

Run this verification query (runs under `retail_erp_app` `NOBYPASSRLS` with `DUWUNSTAR` RLS session context):

```bash
set -a && source .env && set +a
psql "$BUSINESS_DB_URL_DUWUNSTAR" -c "
SET app.current_tenant_id = '01a2113f-7ef8-755e-8dcf-5ebeb80f89da';
SET app.actor_type = 'SYSTEM';
SELECT
  (SELECT count(*) FROM business.products WHERE archived_at IS NULL) AS active_products,
  (SELECT count(*) FROM business.products WHERE default_selling_price <= 0) AS zero_price_products,
  (SELECT count(*) FROM business.products p WHERE NOT EXISTS (
    SELECT 1 FROM business.product_unit_conversions c WHERE c.product_id = p.id
  )) AS products_without_conversions,
  (SELECT count(*) FROM business.product_unit_conversions) AS total_conversions,
  (SELECT count(*) FROM business.product_unit_conversions WHERE default_unit_price IS NULL OR default_unit_price <= 0) AS invalid_conv_prices,
  (SELECT count(*) FROM business.inventory WHERE quantity_on_hand < 0) AS negative_stock_count;
"
```

Expected result:

- `active_products`: `466`
- `zero_price_products`: `0`
- `products_without_conversions`: `0`
- `total_conversions`: `932`
- `invalid_conv_prices`: `0`
- `negative_stock_count`: `0`

---

## 6. Dev Login Accounts & Quick POS Multi-UOM Test Checklist

1. **Web Staff ERP (`http://localhost:3000/login`)**:
   - **Domain Code**: `DUWUNSTAR`
   - **Owner / Admin**: `admin@duwunstar.com` or `owner@duwun-star.local` / `DevAdmin#2026!`
   - **Manager**: `manager@duwun-star.local` / `DevAdmin#2026!`
   - **Cashier (POS)**: `cashier@duwun-star.local` / `DevAdmin#2026!`
2. **Customer Mobile App (`apps/mobile`, `--dart-define=TENANT_CODE=DUWUNSTAR`)**:
   - **Phone**: `09400000001` / **Passcode**: `246810`
3. **Quick POS Multi-UOM Test Cases (`/admin/pos`)**:
   - Pick **`GM-WIR-2P5MM`** (`G/M 2.5mm² ဝါယာကြိုး`) — starts in **`ROLL (90x)`** at **`332,000 MMK`**. Switch UOM to **`MTR (1x)`** -> price automatically changes to cut-meter price and lets you enter fractional length like `12.5`. Switch to **`BDL (450x)`** -> bulk 5-roll price updates automatically.
   - Pick **`JF-UFO-12W`** (`JFresh 12W UFO မီးသီး`) — starts in **`PCS (1x)`** at **`9,600 MMK`**. Switch to **`BOX (10x)`** or **`CTN (50x)`** and verify unit price, negotiated catalog reference, and server-calculated cart total update immediately.
   - Pick **`JF-DM-SW-1G-LG`** (`JFresh Diamond 1g ကြီး ခလုတ်`) — test switching **`UNIT (1x)` ↔ `BOX (10x)` ↔ `CTN (100x)`** and complete checkout (`CASH`, split tender, or credit AR for `CUST-DW-001`).

---

## Companion Guides

- [LOCAL_RUNNING_GUIDE.md](./LOCAL_RUNNING_GUIDE.md)
- [LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md](./LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md)
- [TEAM_LOCAL_RESET_PROMPT.md](./TEAM_LOCAL_RESET_PROMPT.md)
