# Vela POS (`apps/mobile_pos`)

Native iOS & Android **Staff & Offline POS** companion app for the Duwun Star Retail ERP SaaS platform (`ADR-0026`).

- **Android `applicationId` / iOS Bundle ID:** `com.duwunstar.velapos`
- **Target Platforms:** iOS & Android only (Flutter Web is prohibited)
- **Workspace:** Managed under the Dart Pub Workspace at `apps/pubspec.yaml` (`vela_mobile_core`, `retail_erp_mobile`, `vela_pos`)

## Capabilities

1. **Multi-Tenant Staff Authentication (`Domain Code + Email + Password + optional TOTP MFA`)**
   - Uses `X-Client-Platform: mobile` with `POST /api/v1/auth/staff/login` and `POST /api/v1/auth/refresh` so native `STAFF` sessions store refresh tokens in iOS Keychain / Android Keystore (`flutter_secure_storage`).
   - Rejects `PLATFORM` Super-Admin accounts on mobile (Web Admin Portal only).
2. **Online & Offline POS Register**
   - Exact fixed-point `Decimal` math (`ADR-0014` / `ADR-0018`) for multi-UOM conversions, fixed/percentage discounts, role discount cap checks, tax, and cash change due.
   - Syncs branch catalog, live stock, and Walk-in customer locally for instant counter search (`EN` + Myanmar Unicode `၀`/`ဝ` & `င့်`/`င့်` equivalence).
   - Online-first checkout with automatic durable **Offline Outbox** fallback (`OFF-POS-YYYYMMDD-NNNN` + UUIDv4 `Idempotency-Key`) and optimistic local stock deduction.
   - Replays queued sales idempotently via `POST /api/v1/sales/checkout`.
3. **Instant Stock & Price Checker**
   - Offline-ready SKU, barcode, and Myanmar product name lookup displaying available branch stock and multi-UOM selling prices.
4. **Direct ESC/POS Thermal Receipt Printing (`80mm` / `58mm`)**
   - Pure-Dart ESC/POS encoder in `vela_mobile_core` with built-in zero-dependency **LAN TCP (`:9100`)** socket transport, cash-drawer kick (`ESC p`), paper cut (`GS V`), and a clean `ThermalPrinterTransport` seam for Bluetooth / Sunmi SDK bridges.

## Local Development Commands

```bash
# Resolve Dart Pub Workspace (Flutter 3.50.1 / Dart 3.14+)
cd apps && flutter pub get

# Run Vela POS against local API
cd apps/mobile_pos
flutter run --dart-define=API_BASE_URL=http://localhost:4000

# Verify formatting, static analysis, and unit/widget tests
dart format --output=none --set-exit-if-changed .
flutter analyze --no-pub
flutter test --no-pub
```

## Release Build Override (When Ready for Store Testing)

You can override the app identifier anytime before creating your first public store listing:

```bash
flutter build appbundle --release \
  -PAPP_ID=com.duwunstar.velapos \
  --dart-define=API_BASE_URL=https://api.example.com
```
