# Mobile Application Architecture (`apps/mobile`)

## Architectural Pattern

- **Clean Architecture + Feature-First Structure**
- **Repository Pattern** abstracting REST API data sources from domain use cases and Riverpod providers
- **API-First**: All pricing, tax, discount authorization, inventory movements, invoice finalization, and loyalty rules execute on the NestJS backend (`/api/v1`)
- **Primary Customer Portal Surface (`ADR-0008`)**: Customers authenticate via **Phone + Passcode** (`POST /api/v1/auth/portal/login` with `tenantSlug`, `phone`, `passcode`), receiving `retail-erp:portal` Bearer access tokens + rotating refresh tokens persisted in `flutter_secure_storage`, and consume `/api/v1/portal/*`.

## Target Directory Layout

```text
apps/mobile/lib/
├── core/
│   ├── config/          # Environment flavor config & dev server URL controller
│   ├── di/              # Core Riverpod providers
│   ├── errors/          # Typed Failure hierarchy mapped from ApiErrorEnvelope
│   ├── format/          # Date formatter & Myanmar Unicode search normalization
│   ├── l10n/            # English (EN) & Myanmar (MY) string localizations
│   ├── logging/         # In-memory diagnostic & HTTP access logger
│   ├── money/           # Decimal parsing/formatting utilities (no double math; MMK 0-decimal display)
│   ├── network/         # Dio client, auth refresh interceptor, x-request-id, Idempotency-Key
│   ├── offline/         # Tenant-scoped offline POS checkout queue
│   ├── preferences/     # Server-persisted themeMode & locale controller (ADR-0009)
│   ├── router/          # GoRouter configuration + auth/audience route guards
│   ├── security/        # Secure token storage
│   ├── theme/           # Generated tokens (app_tokens.g.dart), Semantic & Liquid Mist ThemeExtensions
│   └── widgets/         # Mandatory shared component kit (AppCard, AppButton, AppGlassSurface, AppBottomSheetScaffold, etc.)
└── features/
    ├── auth/            # Phone+Passcode / Staff login, tenant switcher & refresh use cases
    ├── portal/          # Customer Portal (Overview, Invoices, Receipts, Loyalty -> /api/v1/portal/*)
    └── staff/           # Staff Mobile workspace (POS Counter, Stock Inventory, Invoices, Receipts)
```

## Mandatory Rules

1. Never use `double` for monetary calculations, unit conversion factors, or stock quantities; keep values as fixed-point decimal strings / `Decimal` objects.
2. Never send client-trusted `tenant_id` headers; tenant membership derives from the authenticated JWT.
3. Attach a deterministic UUIDv4 `Idempotency-Key` header on POS checkout, invoice finalization, payment creation, and stock adjustment mutations to make mobile retries safe on unstable retail networks.
4. Keep unit, widget, and accessibility (`meetsGuideline`) tests green in CI (`ci-mobile.yml`).
