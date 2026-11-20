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
│   ├── config/          # Environment flavor config (API base URL, timeouts)
│   ├── network/         # Dio client, auth refresh interceptor, x-request-id, idempotency
│   ├── router/          # GoRouter 18 configuration + auth/role route guards
│   ├── security/        # flutter_secure_storage token manager
│   ├── money/           # Decimal parsing/formatting utilities (no IEEE-754 double math; MMK 0-decimal display)
│   └── errors/          # Typed Failure hierarchy mapped from ApiErrorEnvelope
└── features/
    ├── auth/
    │   ├── domain/      # Entities, repository interface, phone+passcode / staff login & refresh use cases
    │   ├── data/        # DTOs, remote data source, repository implementation
    │   └── presentation/# Riverpod providers/notifiers, phone+passcode screen, widgets
    ├── portal/          # Customer invoices, receipts, outstanding balance & loyalty ledger (/api/v1/portal/*)
    ├── pos/             # Optional staff mobile POS (Milestone 6A)
    ├── inventory/
    ├── customers/
    └── invoices_receipts/
```

## Mandatory Rules

1. Never use `double` for monetary calculations, unit conversion factors, or stock quantities; keep values as fixed-point decimal strings / `Decimal` objects.
2. Never send client-trusted `tenant_id` headers; tenant membership derives from the authenticated JWT.
3. Attach a deterministic UUIDv4 `Idempotency-Key` header on POS checkout, invoice finalization, payment creation, and stock adjustment mutations to make mobile retries safe on unstable retail networks.
4. Keep unit, widget, and accessibility (`meetsGuideline`) tests green in CI (`ci-mobile.yml`).
