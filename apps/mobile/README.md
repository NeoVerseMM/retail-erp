# Retail ERP Mobile (`apps/mobile`)

Native **iOS & Android** Flutter application sharing the NestJS REST API (`/api/v1`). Per `ADR-0008` / `ADR-0013`, `apps/mobile` is **strictly the Customer App** (Phone Number + Passcode login consuming `/api/v1/auth/portal/login` and `/api/v1/portal/*`). All staff POS, inventory, and shop administration workflows live exclusively in the Next.js Staff Admin ERP Web Portal (`apps/web`).

> **Scope Restriction**: **Flutter Web is explicitly excluded.** Target platforms are `--platforms=ios,android` only. Staff POS/inventory screens are prohibited in `apps/mobile`.

## Environment Configuration (`--dart-define`)

Customers do **not** enter a shop or domain code at login; the app binds to the configured shop tenant via `--dart-define`:

- `API_BASE_URL`: Backend API origin (`http://localhost:4000` on iOS/macOS or `http://10.0.2.2:4000` on Android emulator in debug/dev; `https://...` **required** in release builds).
- `TENANT_CODE`: Configured shop domain code sent to `POST /api/v1/auth/portal/login` (defaults to `DUWUNSTAR` in non-release dev builds; **required** in release builds).

```bash
flutter run \
  --dart-define=API_BASE_URL=http://localhost:4000 \
  --dart-define=TENANT_CODE=DUWUNSTAR
```

## Independence from Node / pnpm

- `apps/mobile` is intentionally **excluded** from `pnpm-workspace.yaml` and `turbo.json`.
- Manage dependencies solely with Flutter / Dart (`flutter pub get`) and commit `pubspec.lock` once initialized.

## Verified Toolchain & Recommended Packages

- **Flutter SDK**: `3.50.1` (channel stable)
- **Dart SDK**: `3.14.0`
- **State Management**: `flutter_riverpod: ^3.5.0`
- **Routing**: `go_router: ^18.1.4`
- **HTTP Client**: `dio: ^5.11.1`
- **Immutable Models & Serialization**: `freezed: ^4.0.1`, `freezed_annotation: ^3.1.0`, `json_serializable`
- **Exact Decimals**: `decimal` package (avoid `double` for prices, quantities, and balances)
- **Secure Token Storage**: `flutter_secure_storage` (Keychain on iOS, EncryptedSharedPreferences/Keystore on Android)

## Design Tokens Sync (`ADR-0010` / `ADR-0011`)

- Color, material, spacing, radius, motion, touch-target, and Myanmar typography constants are generated from [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) into committed [`lib/core/theme/app_tokens.g.dart`](./lib/core/theme/app_tokens.g.dart).
- Flutter contributors never need Node/`pnpm` to run builds or tests; whenever `packages/design-tokens` changes, run `pnpm --filter @retail-erp/design-tokens generate` at the repo root and commit the regenerated `.g.dart` file.

## Verification Commands

```bash
cd apps/mobile
flutter pub get
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
```
