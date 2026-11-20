# Retail ERP Mobile (`apps/mobile`)

Native **iOS & Android** Flutter application sharing the NestJS REST API (`/api/v1`). Per `OBD-05` / `ADR-0008`, `apps/mobile` is the dedicated **Customer Portal** client (Phone + Passcode login consuming `/api/v1/auth/portal/login` and `/api/v1/portal/*`), with optional staff mobile workflows in Milestone 6.

> **Scope Restriction**: **Flutter Web is explicitly excluded.** Target platforms are `--platforms=ios,android` only. The Staff Admin ERP Web Portal lives exclusively in `apps/web` (Next.js).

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

## Bootstrap Command (Deferred to Mobile Milestone)

When mobile implementation begins:

```bash
cd apps/mobile
flutter create --platforms=ios,android --org com.duwunstar.app --project-name duwunstar_mobile .
```

## Verification Commands (Once Bootstrapped)

```bash
cd apps/mobile
flutter pub get
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
```
