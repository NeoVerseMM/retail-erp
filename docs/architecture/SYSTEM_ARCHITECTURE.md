# System Architecture — Retail ERP SaaS

**Status:** Phase 5 Synchronized Baseline (`ADR-0012` through `ADR-0015` Implemented)  
**Related ADRs:** [ADR-0001](../adr/ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md) · [ADR-0002](../adr/ADR-0002-modular-monolith-clean-architecture-nestjs.md) · [ADR-0006](../adr/ADR-0006-api-first-openapi-and-typed-clients.md) · [ADR-0008](../adr/ADR-0008-web-admin-only-and-mobile-customer-portal.md) · [ADR-0012](../adr/ADR-0012-separate-platform-and-per-shop-business-databases.md) · [ADR-0013](../adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md) · [ADR-0014](../adr/ADR-0014-standardized-money-quantity-and-wac-precision.md) · [ADR-0015](../adr/ADR-0015-product-attachments-supplier-products-and-normalized-grn-supplier-invoices.md)

---

## 1. High-Level Architecture

Retail ERP SaaS follows an **API-First Modular Monolith** architecture where a single NestJS backend owns all domain rules, transactional boundaries, and authorization policies, serving the Next.js **Staff Admin ERP Web Portal** (`apps/web`) and the native **Customer-Only Flutter Mobile Application** (`apps/mobile`).

```mermaid
flowchart TD
    WebAdmin["Web Browser — Staff Admin ERP Portal (Next.js App Router /admin)"] --> ApiGateway["NestJS 12 Modular Monolith API (/api/v1)"]
    MobilePortal["Mobile App — Customer Portal Phone+Passcode & TENANT_CODE (Flutter iOS/Android)"] --> ApiGateway

    subgraph Backend["apps/api — NestJS Modular Monolith"]
        ApiGateway --> AuthGuard["Auth, Audience & RBAC Guards"]
        AuthGuard --> UseCases["Application Use Cases & UnitOfWork"]
        UseCases --> Domain["Domain Entities, Rules & Repository Ports"]
        UseCases --> Infra["Infrastructure: Dual Prisma 7 + Repositories"]
    end

    Infra --> PlatformPG["Platform DB (platform schema: tenants, users, tenant_databases)"]
    Infra --> BusinessPG["Business DB (business schema + FORCE RLS, routed by db_key)"]
    Infra -. "Deferred until async load warrants" .-> Redis["Redis & BullMQ (Background Jobs)"]
    Infra --> S3["Local / S3-Compatible Storage (Attachments & Imports)"]
```

---

## 2. Backend Architecture: NestJS Modular Monolith

### 2.1 Bounded Modules (26 Core Modules + Health)

| Tier                               | Modules                                                                                              | Primary Ownership & Sub-Capabilities                                                                                                                                                                                                                                                        |
| :--------------------------------- | :--------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ |
| **Platform & Identity**            | `auth`, `platform`, `tenants`, `users`, `roles`, `permissions`, `branches`, `settings`, `audit-logs` | Authentication (`STAFF`/`CUSTOMER`/`PLATFORM`), Domain Code + `TENANT_CODE` validation, JWT/refresh rotation, platform tenant/database registry, tenant memberships, RBAC (`membership_role_assignments`), branches, tenant settings (`number_sequences`), and in-transaction `audit_logs`. |
| **Catalog & Stock**                | `products`, `categories`, `brands`, `units`, `inventory`                                             | Product master + optional `attachment_id`, unit definitions & `1dp` product-specific conversions, branch inventory (`reserved_quantity`), immutable `inventory_movements` (`PURCHASE_IN`, `PURCHASE_RETURN`, etc.), and `stock_adjustments`.                                                |
| **Procurement & Suppliers**        | `suppliers`, `purchases`                                                                             | Supplier directory, M:N `supplier_products`, purchase orders, normalized `goods_receipts`/`goods_receipt_items` (GRN) + WAC updates, `supplier_invoices`, `purchase_payments`, and `purchase_returns`.                                                                                      |
| **Customers & Commercial**         | `customers`, `sales`, `invoices`, `payments`, `receipts`                                             | Customer master, `customer_users`, Customer Portal read facades (`/api/v1/portal/*`), POS parked carts (`sale_items`), `sales_returns`, finalized/historical `invoices`, `payments`, `payment_allocations`, `customer_credits`, and `receipts`.                                             |
| **Retention, Storage & Analytics** | `loyalty`, `attachments`, `imports`, `expenses`, `reports`                                           | `loyalty_programs`, `loyalty_rules`, `loyalty_point_lots`, immutable `loyalty_transactions`, `file_attachments` (`IMPORT                                                                                                                                                                    | EXPENSE | RECEIPT | PRODUCT`), `import_batches`, `expense_categories`&`expenses`, and read-optimized reporting queries. |

### 2.2 Clean Architecture Layering Inside Every Module

```text
apps/api/src/modules/<module>/
├── presentation/      # REST controllers, Swagger decorators, class-validator DTOs, route guards
├── application/       # Use cases (commands/queries), application services, exported module facade/ports
├── domain/            # Entities, value objects, domain invariants, repository interface tokens
└── infrastructure/    # Prisma repository implementations, domain-to-DB mappers, external adapters
```

**Dependency Direction Rule:**
`Presentation -> Application -> Domain <- Infrastructure`

- **Domain** has zero imports from `@nestjs/*`, `@prisma/client`, Express, or HTTP DTOs.
- **Application** depends on Domain entities, Domain repository interfaces (injected via DI tokens), and `UnitOfWorkPort` / `PlatformUnitOfWorkPort`.
- **Infrastructure** implements Domain repository interfaces using Prisma 7 (`@prisma/adapter-pg`) inside the active `UnitOfWork` transaction handle.
- **Presentation** parses/validates HTTP DTOs via `ValidationPipe` and delegates strictly to Application use cases. Controllers never inject Prisma or repositories directly.

### 2.3 Acyclic Inter-Module & Transaction Rules

1. **No Circular Imports**: NestJS `forwardRef()` is strictly prohibited. Modules obey a directed acyclic dependency graph (`Platform/Settings -> Catalog/Branches -> Inventory/Suppliers/Customers -> Purchases/Sales/Invoices -> Payments/Receipts/Loyalty -> Reports`).
2. **Exported Facade / Port Pattern**: Cross-module reads or synchronous orchestration call an exported Application Facade (e.g., `InventoryFacade` exposes `reserveAndDeductStock` to `sales`; `LoyaltyFacade` exposes `earnOnPaidAllocations` to `payments`).
3. **Synchronous In-Transaction Audit & Idempotency**: Compliance `audit_logs` writes and `idempotency_records` persistence **must execute inside the same `UnitOfWork` database transaction** as the business mutation so no financial/RBAC change can commit without an audit record.
4. **Post-Commit In-Process Events**: Reserved strictly for non-critical asynchronous side effects (such as webhook notifications or cache invalidation) after transaction commit.

---

## 3. Web Frontend Architecture (`apps/web`)

Per [ADR-0008](../adr/ADR-0008-web-admin-only-and-mobile-customer-portal.md) (`OBD-05`), the Next.js 16 App Router application serves **strictly the Staff Admin ERP Web Portal** (email + password authentication):

```text
apps/web/src/
├── app/
│   ├── (auth)/          # Staff Domain Code + email/password login, password reset
│   └── (admin)/         # Staff ERP layout, sidebar, RBAC route guards (/admin/*)
├── features/
│   ├── auth/            # Staff Domain Code login & session flows
│   └── admin/           # POS, inventory, purchases, customers, invoices, payments, reports
├── components/ui/       # Reusable shadcn/ui + Tailwind CSS 4 primitives
├── lib/                 # Formatting helpers (2dp money / 1dp quantity display per ADR-0014), session cookies, API client setup
└── providers/           # TanStack Query 5 client provider
```

**Guarantees:**

- Route groups `(auth)` and `(admin)` enforce staff RBAC navigation and session verification (`retail-erp:staff` audience).
- Next.js never hosts customer self-service routes (`(portal)` removed per `OBD-05`) and never performs authoritative tax, discount, stock, or loyalty calculations; client validation with Zod 4 + React Hook Form mirrors DTO constraints strictly for UX.

---

## 4. Mobile Frontend Architecture (`apps/mobile`)

- Built with **Flutter 3.50 / Dart 3.14** targeting **iOS and Android only** (Flutter Web explicitly prohibited).
- Independently managed outside `pnpm` / Turborepo (`apps/mobile/pubspec.yaml`).
- Serves **strictly as the Customer Portal client** (`ADR-0008` / `ADR-0013`): Phone + Passcode login with build-configured `TENANT_CODE` validated server-side via `/api/v1/auth/portal/login`, consuming `/api/v1/portal/*` only (all Staff POS/inventory screens removed from `apps/mobile`).
- Uses Clean Architecture (`core/` + `features/<feature>/{domain,data,presentation}`), Repository Pattern, **Riverpod 3** state management, **GoRouter** navigation, **Dio 5** REST client, `flutter_secure_storage`, and `Decimal` math.

---

## 5. Shared Workspace Packages (`packages/`)

| Package                     | Purpose                                                                                       | Consumers                                     |
| :-------------------------- | :-------------------------------------------------------------------------------------------- | :-------------------------------------------- |
| `@retail-erp/design-tokens` | Canonical Liquid Mist v3.0 tokens compiled to Web CSS & Flutter Dart (`app_tokens.g.dart`)    | `apps/web`, `apps/mobile`                     |
| `@retail-erp/shared-config` | Strict TSConfig presets (`base`, `library`, `nestjs`, `nextjs`) and ESLint 9 flat config      | `apps/api`, `apps/web`, `packages/*`          |
| `@retail-erp/shared-utils`  | Exact `decimal.js` arithmetic helpers (`2dp`/`1dp`/`4dp`), `ApiErrorEnvelope`, pagination     | `apps/api`, `apps/web`, `packages/api-client` |
| `@retail-erp/api-contracts` | Exported OpenAPI 3.1 spec + `openapi-typescript` generated schema types                       | `packages/api-client`, CI checks              |
| `@retail-erp/api-client`    | `openapi-fetch` typed client attaching bearer/CSRF headers, `credentials`, and `x-request-id` | `apps/web`                                    |

---

## 6. Deferred & Milestone-Gated Infrastructure

- **S3-Compatible Object Storage (`StoragePort`)**: Activated in **Milestone 4** to back `file_attachments` for Excel historical imports and receipts/expense documents, generating short-lived presigned POST/GET URLs strictly prefixed under `tenants/<tenantId>/<purpose>/<uuid>.<ext>`.
- **Redis & BullMQ**: Activated when distributed rate limiting across multiple API replicas, shared caches, or background jobs (large Excel imports > 500 rows, scheduled loyalty expiration sweeps, heavy exports) warrant the operational footprint.
