# Mobile Application Architecture (`apps/mobile`)

## Architectural Pattern

- **Clean Architecture + Feature-First Structure**
- **Repository Pattern** abstracting REST API data sources from domain use cases and Riverpod providers
- **API-First**: All pricing, tax, discount authorization, inventory movements, invoice finalization, and loyalty rules execute on the NestJS backend (`/api/v1`)
- **Customer-Only Portal Surface (`ADR-0008` / `ADR-0013`)**: Customers authenticate via **Phone + Passcode** (`POST /api/v1/auth/portal/login` with build-configured `tenantCode`, `phone`, `passcode`), receiving `retail-erp:portal` Bearer access tokens + rotating refresh tokens persisted in `flutter_secure_storage`, and consume `/api/v1/portal/*` exclusively (zero staff POS/inventory screens).

## Target Directory Layout

```text
apps/mobile/lib/
├── core/
│   ├── config/          # Build-time TENANT_CODE & API_BASE_URL config
│   ├── di/              # Core Riverpod providers
│   ├── errors/          # Typed Failure hierarchy mapped from ApiErrorEnvelope
│   ├── format/          # Date formatter & Myanmar Unicode search normalization
│   ├── l10n/            # English (EN) & Myanmar (MY) string localizations
│   ├── logging/         # In-memory diagnostic & HTTP access logger
│   ├── money/           # Decimal parsing/formatting utilities (no double math; 2dp money / 2dp default qty display per ADR-0014 / ADR-0018)
│   ├── network/         # Dio client, auth refresh interceptor, x-request-id
│   ├── preferences/     # Server-persisted themeMode & locale controller (ADR-0009)
│   ├── router/          # GoRouter configuration + Customer Portal route guards
│   ├── security/        # Secure token storage
│   ├── theme/           # Standalone mobile tokens (app_tokens.dart), AppMotion, AppTheme (Material 3 baseline per ADR-0023)
│   └── widgets/         # Mandatory shared component kit (AppCard, AppButton, AppBottomSheetScaffold, AppSearchField, etc.)
└── features/
    ├── auth/            # Phone + Passcode portal login & refresh use cases
    └── portal/          # Customer Portal (Overview, Invoices, Receipts, Loyalty -> /api/v1/portal/*)
```

## Mandatory Rules

1. Never use `double` for monetary calculations, unit conversion factors, or stock quantities; keep values as fixed-point decimal strings / `Decimal` objects.
2. Never send client-trusted `tenant_id` headers; tenant membership derives from the authenticated JWT.
3. Enforce Customer Portal session and retry safety (`ADR-0013`): attach a fresh UUIDv4 `x-request-id` and `x-client-platform: mobile` on every request, coalesce concurrent `401` token refreshes through `ApiClient`'s single-flight `Completer` with logout epoch invalidation (`invalidateAuth`) and at-most-once post-refresh retry (`isRetryAfterRefresh`), keep stored credentials intact on transient cold-start/offline network errors, roll back failed optimistic `PATCH /api/v1/portal/me/preferences` mutations to the last confirmed server state, and attach a deterministic UUIDv4 `Idempotency-Key` header if any non-idempotent portal write mutation is introduced.
4. Keep unit, widget, and accessibility (`meetsGuideline`) tests green in CI (`ci-mobile.yml`).
