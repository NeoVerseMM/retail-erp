# Retail ERP Mobile (`apps/mobile`)

Native **iOS & Android** Flutter application sharing the NestJS REST API (`/api/v1`). Per `ADR-0008` / `ADR-0013`, `apps/mobile` is **strictly the Customer App** (Phone Number + Passcode login consuming `/api/v1/auth/portal/login` and `/api/v1/portal/*`). All staff POS, inventory, and shop administration workflows live exclusively in the Next.js Staff Admin ERP Web Portal (`apps/web`).

> **Scope Restriction**: **Flutter Web is explicitly excluded.** Target platforms are `--platforms=ios,android` only. Staff POS/inventory screens are prohibited in `apps/mobile`.

## Environment Configuration (`--dart-define`)

Customers do **not** enter a shop or domain code at login; the app binds to the configured shop tenant via `--dart-define` (enforced by [`lib/core/config/app_config.dart`](./lib/core/config/app_config.dart)):

- `API_BASE_URL`: Backend API origin (`http://localhost:4000` on iOS/macOS or `http://10.0.2.2:4000` on Android emulator in debug/dev; **`https://...` strictly required in release builds** — omitting it or passing non-HTTPS throws a startup `StateError` under `kReleaseMode`).
- `TENANT_CODE`: Configured shop domain code sent to `POST /api/v1/auth/portal/login` (normalized to uppercase; defaults to `DUWUNSTAR` in non-release dev builds; **required in release builds**).
- `APP_VERSION` *(optional)*: Overrides the diagnostic app version string (defaults to `0.1.0+1`).

```bash
# Local debug run
flutter run \
  --dart-define=API_BASE_URL=http://localhost:4000 \
  --dart-define=TENANT_CODE=DUWUNSTAR

# Release build example (both API_BASE_URL https:// and TENANT_CODE required)
flutter build appbundle --release \
  --dart-define=API_BASE_URL=https://api.example.com \
  --dart-define=TENANT_CODE=DUWUNSTAR
```

## Android Release Signing

Android release signing in [`android/app/build.gradle.kts`](./android/app/build.gradle.kts) reads credentials from either CI environment variables (highest priority) or a local gitignored `android/key.properties` file:

- **Local setup**: Copy [`android/key.properties.example`](./android/key.properties.example) to `apps/mobile/android/key.properties` (gitignored) and populate `storeFile`, `storePassword`, `keyAlias`, and `keyPassword`. Never commit `key.properties`, `*.jks`, or `*.keystore` files.
- **CI/CD environment variables**:
  - `ANDROID_KEYSTORE_PATH`
  - `ANDROID_KEYSTORE_PASSWORD`
  - `ANDROID_KEY_ALIAS`
  - `ANDROID_KEY_PASSWORD`
- **Fail-closed safety**: When `CI=true` or `-PrequireReleaseSigning=true` (or when credentials are partially configured / the keystore path does not exist), release tasks fail closed with a Gradle error. Local builds without signing credentials produce unsigned release artifacts unless `-PallowDebugReleaseSigning=true` is explicitly passed (never allowed when `requireReleaseSigning=true`). White-label builds may also override `applicationId` via `-PappApplicationId=<com.example.app>`.

## Independence from Node / pnpm

- `apps/mobile` is intentionally **excluded** from `pnpm-workspace.yaml` and `turbo.json`.
- Manage dependencies solely with Flutter / Dart (`flutter pub get`) and commit `pubspec.lock`.

## Verified Toolchain & Packages

- **Flutter SDK**: `3.50.1` (channel stable)
- **Dart SDK**: `^3.14.0` (`3.14.0`)
- **UI Kit**: `material_ui: ^1.1.0`
- **Exact Decimals**: `decimal: ^3.2.6` (avoid `double` for prices, quantities, and balances)
- **HTTP Client**: `dio: ^5.11.1`
- **State Management**: `flutter_riverpod: ^3.5.0`
- **Routing**: `go_router: ^18.1.4`
- **Secure Token Storage**: `flutter_secure_storage: ^11.2.0` (Keychain on iOS, Keystore/EncryptedSharedPreferences on Android)
- **Local Non-Sensitive Preferences**: `shared_preferences: ^2.5.6`
- **Localization & Formatting**: `intl: ^0.20.3`
- **Request Correlation IDs**: `uuid: ^4.6.0`
- **Immutable Domain Models**: Hand-written `@immutable` Dart value classes with explicit `fromJson` factories (no `freezed` / `json_serializable` codegen pipeline)
- **Testing & Linting (`dev_dependencies`)**: `flutter_lints: ^6.0.0`, `mocktail: ^1.0.5`

## Standalone Mobile Design System (`ADR-0023`)

- `apps/mobile` owns its standalone Material 3 design tokens and theme directly inside [`lib/core/theme/app_tokens.dart`](./lib/core/theme/app_tokens.dart), [`lib/core/theme/app_theme.dart`](./lib/core/theme/app_theme.dart), and [`lib/core/theme/app_motion.dart`](./lib/core/theme/app_motion.dart), completely decoupled from Web Liquid Mist and `packages/design-tokens`.
- See [`DESIGN.md`](./DESIGN.md) for the mobile color tokens (retaining Duwun Star Royal Indigo `#2D43D6`), dual-script typography (`Inter` + `NotoSansMyanmar`), tabular numerals, accessibility guardrails, and native Material 3 component catalog.

## Verification Commands

```bash
cd apps/mobile
flutter pub get
dart format --output=none --set-exit-if-changed lib test
flutter analyze --no-pub
flutter test --no-pub
```
