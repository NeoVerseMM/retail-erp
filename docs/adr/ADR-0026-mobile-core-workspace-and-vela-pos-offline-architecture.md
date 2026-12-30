# ADR-0026: Dart Pub Workspace (`apps/mobile_core`), Mobile Staff Auth & Vela POS Offline-First Architecture

**Status:** Accepted  
**Date:** 2026-12-28  
**Amends:** [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md) (adds a separate native Staff & Offline POS Flutter application `apps/mobile_pos` while keeping `apps/mobile` strictly Customer-only)  
**Extends:** [ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md), [ADR-0012](./ADR-0012-separate-platform-and-per-shop-business-databases.md), [ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md), [ADR-0018](./ADR-0018-high-precision-unit-conversions-and-quantity-scales.md), [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md), [ADR-0025](./ADR-0025-vela-multi-shop-customer-wallet-and-store-readiness.md)

---

## Context

Per [ADR-0025](./ADR-0025-vela-multi-shop-customer-wallet-and-store-readiness.md), the mobile product surface splits cleanly into two independent native Flutter applications sharing one design, localization, exact-`Decimal`, and networking foundation:

1. **`Vela` (`apps/mobile`, `com.duwunstar.vela`)**: Lightweight, `INTERNET`-only multi-shop Customer Rewards, Invoices & Receipts app.
2. **`Vela POS` (`apps/mobile_pos`, `com.duwunstar.velapos`)**: Multi-tenant Staff & Offline-First POS app for shop counters, tablets, phones, and Android POS hardware (e.g., Sunmi/iMin) supporting offline sales queueing and direct 80mm/58mm ESC/POS thermal receipt printing over LAN/Bluetooth.

Two engineering prerequisites must be established cleanly:
- **Shared Core without Dependency Bleed:** Placing both apps in one Flutter project with flavors would compile POS-only dependencies (offline storage, camera barcode scanning, Bluetooth/LAN thermal printing) and permissions into the consumer `Vela` binary. Instead, a **Dart 3.14 Pub Workspace** (`apps/pubspec.yaml`) connects a pure shared package (`apps/mobile_core`) with two independent Flutter apps (`apps/mobile` and `apps/mobile_pos`).
- **Mobile Staff Authentication:** Currently `POST /api/v1/auth/staff/login`, `POST /api/v1/auth/staff/pin-login`, and `POST /api/v1/auth/refresh` (for `STAFF`) issue refresh tokens strictly via browser HttpOnly cookies (`includeRefreshTokenBody = false`), which native Flutter apps cannot use.

---

## Decision

### 1. Dart Pub Workspace Structure (`apps/pubspec.yaml`)

Keep the monorepo root independent of Dart/Flutter (`ADR-0001`) by anchoring the Dart Pub Workspace inside `apps/pubspec.yaml`:

```text
apps/
├── pubspec.yaml         # Dart Pub Workspace root (members: mobile_core, mobile, mobile_pos)
├── mobile_core/         # Package `vela_mobile_core`: Decimal money, Myanmar search, DateFormatter,
│                        #   AppFailure, AppLogger, NetworkConnectivity, TokenStorage, Material 3
│                        #   AppTokens/AppTheme/AppMotion, VelaBrandMark (Customer & POS),
│                        #   and pure-Dart 80mm/58mm ESC/POS thermal printer encoder + LAN transport
├── mobile/              # App 1: Vela (`com.duwunstar.vela`) — strictly Customer Portal (`INTERNET` only)
└── mobile_pos/          # App 2: Vela POS (`com.duwunstar.velapos`) — Multi-Tenant Offline POS & Staff
```

### 2. Mobile Native Staff Auth Contract (`apps/api`)

- Preserve 100% existing browser security (`HttpOnly` refresh cookie + CSRF cookie) for Web Portal (`apps/web`) and keep **Platform Super-Admin (`retail-erp:platform`) strictly Web-only**.
- On `POST /api/v1/auth/staff/login`, `POST /api/v1/auth/staff/pin-login`, and `POST /api/v1/auth/refresh`:
  - Detect a native mobile staff client strictly when `x-client-platform === "mobile"` **and** no browser `Origin` header is present.
  - For verified native mobile `STAFF` sessions (`actorType === "STAFF"`), omit browser cookies and return the rotated `refreshToken` in the JSON `AuthSessionResponseDto` body so `Vela POS` stores tokens exclusively in OS Keychain / Keystore (`flutter_secure_storage`).
  - Browser requests (any request with an `Origin` header or without `x-client-platform: mobile`) continue using HttpOnly cookies and never receive `refreshToken` in JSON.

### 3. Vela POS Offline-First Checkout & Thermal Printing Architecture

1. **Exact-`Decimal` Local Cart Calculation:** `Vela POS` mirrors `ADR-0014` / `ADR-0018` fixed-point math in Dart (`Decimal` only; zero `double` math) for `quantity × actualUnitPrice`, unit conversion (`baseQuantity = quantity × factorToBase`), invoice fixed/percentage discounts, tax, and cash change due.
2. **Local Catalog Cache & Durable Outbox:** Online sessions sync branch products, UOM conversions, branch stock, and customers into local storage (`PosLocalStore`). When offline (or when checkout hits a transport timeout/offline failure), cash and manual static-QR sales are saved durably into the **Offline Outbox** with:
   - A client-generated **UUIDv4/v7 `Idempotency-Key`** (prevents duplicate postings across flaky 4G retries).
   - A terminal-scoped offline receipt code (`OFF-<BRANCH/TERM>-YYYYMMDD-NNNN`) printed immediately on the 80mm/58mm slip.
   - Optimistic local stock deduction and 1-tap / reconnect replay against `POST /api/v1/sales/checkout`.
3. **Offline Safety Guardrails:**
   - **Allowed offline:** Cash (`CASH`) & manual wallet confirmation (`KPAY`, `MMQR`, `BANK_TRANSFER`, `CARD`), discounts within the cashier's `maxDiscountPercent`, and local thermal printing.
   - **Online-required (Phase 1):** Credit limit overrides, loyalty point redemptions, manager PIN approvals, and voids/returns.
4. **ESC/POS Thermal Printing (`vela_mobile_core`):**
   - Pure-Dart `EscPosReceiptEncoder` supporting **80mm (48-column)** and **58mm (32-column)** receipts, shop header, itemized lines, totals, tender/change, `OFF-*` / `INV-*` reference, full/partial paper cut (`GS V`), and RJ11 cash-drawer kick (`ESC p`).
   - Direct **LAN TCP (`host:9100`)** socket transport built into `vela_mobile_core` plus a clean `ThermalPrinterTransport` port for Bluetooth Classic/BLE/Sunmi adapters.

---

## Consequences

- **Positive:**
  - Zero code duplication across `Vela` and `Vela POS` while preserving strict dependency, permission, and release isolation.
  - Native `Vela POS` operates cleanly through Myanmar power/internet drops and prints directly to LAN/Bluetooth 80mm/58mm thermal printers without browser print dialogs.
  - Existing Web Staff auth cookies, CSRF defenses, `PLATFORM` Super-Admin web-only boundary, and all `apps/mobile` Customer Portal isolation guarantees remain intact.
- **Negative / Trade-offs:**
  - Subsequent Phase 2 work is required for encrypted SQLite (`SQLCipher`), server-side `POST /api/v1/pos/offline-sync/sales` controlled oversold-stock reconciliation (`OVERSOLD_OFFLINE`), and native Bluetooth Classic plugin wiring on physical Android POS terminals.
