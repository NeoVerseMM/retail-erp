# Retail ERP SaaS

A production-oriented, multi-tenant **Retail ERP SaaS Platform** built for small and medium retail businesses — starting with **Duwun Star** (`ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`, a family-owned electronics & electrical supplies shop selling wires, LEDs, cables, cable clips, breakers, and conduits in English & Myanmar) and configurable for multi-tenant SaaS adoption without per-customer forks.

## Architectural Pillars

- **Separate Platform DB + Per-Shop Business DBs (`ADR-0012` + Defense-in-Depth RLS)**: Physically isolated Platform DB (`duwunstar_platform_dev`, `duwunstar_platform_uat`, `duwunstar_platform`) and Business DB (`duwunstardev`, `duwunstaruat`, `duwunstar`) per environment, with future SaaS shops routed via backend-controlled `platform.tenant_databases.db_key` aliases. Inside `business`, every table retains `tenant_id`, composite tenant-scoped foreign keys, and `FORCE ROW LEVEL SECURITY` using a `NOBYPASSRLS` application role (`retail_erp_app`).
- **Modular Monolith + Clean Architecture (NestJS)**: 26 bounded modules (`+ Health`) organized into Presentation, Application, Domain, and Infrastructure layers with Repository Pattern and zero circular dependencies.
- **API-First Design**: NestJS owns all business logic and exposes versioned REST endpoints (`/api/v1`) documented in OpenAPI 3.1. Next.js and Flutter share the same REST API.
- **Exact Financial Precision (`ADR-0014`)**: PostgreSQL columns and `@retail-erp/shared-utils` (`decimal.js`) / Dart `Decimal` enforce fixed-point `NUMERIC(18, 2)` for money & prices (`2dp`), `NUMERIC(18, 1)` for quantities & UOM conversion factors (`1dp`), and `NUMERIC(18, 4)` for internal WAC/costs & loyalty values (`4dp`) — never IEEE-754 floating-point math.
- **Domain-Code Staff Web Portal + Customer-Only Mobile App (`ADR-0008` / `ADR-0009` / `ADR-0013`)**:
  - `apps/web`: Next.js App Router **Staff Admin ERP Web Portal** (`(auth)` Domain Code + email/password login and `(admin)` routes) featuring 3 selectable enterprise shells (**Drawer**, **Top Menu**, **Tiles**), Executive Dashboard, PostgreSQL-persisted Light/Dark/System & English/Myanmar (`EN`/`MY`) preferences, product attachments, M:N supplier catalogs, and normalized PO -> GRN -> Supplier Invoice -> Payment / Purchase Return workflows (`ADR-0015`).
  - `apps/mobile`: Native Flutter (iOS and Android only — **no Flutter Web**), serving **strictly as the Customer Portal** (Phone + Passcode authentication against a backend-validated `TENANT_CODE`), syncing Light/Dark themes, `EN`/`MY` localization, invoices, receipts, and loyalty history.

## Repository Structure

```text
retail-erp/
├── apps/
│   ├── api/                 # NestJS 12 modular monolith + Prisma 7 backend
│   ├── web/                 # Next.js 16 App Router (Staff Admin ERP Web Portal)
│   └── mobile/              # Flutter 3.50 mobile app (iOS & Android, independent of pnpm)
├── packages/
│   ├── api-client/          # Typed openapi-fetch REST client
│   ├── api-contracts/       # OpenAPI 3.1 contracts & generated TS schema types
│   ├── design-tokens/       # Canonical Liquid Mist v3.0 tokens -> Web CSS & Flutter Dart
│   ├── shared-config/       # Shared TypeScript & ESLint configs
│   └── shared-utils/        # Exact decimal money helpers & shared API envelopes
├── infrastructure/
│   ├── docker/              # Dev Compose & production Dockerfiles
│   ├── database/            # DB init SQL (schemas, roles) & environment docs
│   ├── ci/                  # CI runner & caching documentation
│   └── deployment/          # Staging & production rollout runbooks
├── docs/                    # SRS, Architecture, Multi-Tenant Design, DB/ERD, API, Security, ADRs, Roadmap
├── .agents/                 # Antigravity project rules, specialist subagents, reusable skills
├── .github/                 # Path-based GitHub Actions workflows & issue/PR templates
├── AGENTS.md                # Main Agent & Technical Lead governance manual
└── GEMINI.md                # Antigravity workspace entrypoint
```

## Verified Technology Stack

| Layer              | Technology                                                  | Version                                                                        |
| :----------------- | :---------------------------------------------------------- | :----------------------------------------------------------------------------- |
| Monorepo / Runtime | Node.js / pnpm / Turborepo                                  | Node `>=22.12` / pnpm `10.34.9` / Turbo `2.11.13`                              |
| Backend            | NestJS / TypeScript / Prisma ORM / PostgreSQL               | NestJS `12.5.1` / TS `5.9.3` / Prisma `7.10.1` / PG `15+`                      |
| Web Frontend       | Next.js / React / Tailwind CSS / TanStack Query / RHF / Zod | Next `16.4.6` / React `19.3.1` / Tailwind `4.3.5` / RHF `7.92.0` / Zod `4.6.7` |
| Mobile Frontend    | Flutter / Dart / Riverpod / GoRouter / Dio                  | Flutter `3.50.1` / Dart `3.14.0` (independent in `apps/mobile`)                |

## Quick Commands

See [docs/development/LOCAL_RUNNING_GUIDE.md](./docs/development/LOCAL_RUNNING_GUIDE.md) for step-by-step database setup, starting backend/web/mobile services locally, and seeded test credentials.

```bash
# Install JavaScript/TypeScript workspace dependencies
corepack pnpm install

# Copy environment template for local development (never commit .env)
cp .env.example .env

# Run backend API (port 4000) & web portal (port 3000)
corepack pnpm --filter @retail-erp/api dev
corepack pnpm --filter @retail-erp/web dev

# Run workspace checks via Turborepo
corepack pnpm run typecheck
corepack pnpm run lint
corepack pnpm run test
corepack pnpm run build
```

## Key Documentation

- **Local Running Guide**: [docs/development/LOCAL_RUNNING_GUIDE.md](./docs/development/LOCAL_RUNNING_GUIDE.md)
- **Agent Governance**: [AGENTS.md](./AGENTS.md) · [.agents/README.md](./.agents/README.md)
- **Requirements**: [docs/requirements/SRS.md](./docs/requirements/SRS.md)
- **Architecture & Multi-Tenancy**: [docs/architecture/SYSTEM_ARCHITECTURE.md](./docs/architecture/SYSTEM_ARCHITECTURE.md) · [docs/architecture/MULTI_TENANT_DESIGN.md](./docs/architecture/MULTI_TENANT_DESIGN.md)
- **Database & ERD**: [docs/database/DATABASE_DESIGN.md](./docs/database/DATABASE_DESIGN.md) · [docs/database/ERD.md](./docs/database/ERD.md)
- **API, Security & Design System**: [docs/api/API_SPECIFICATION.md](./docs/api/API_SPECIFICATION.md) · [docs/security/SECURITY_DESIGN.md](./docs/security/SECURITY_DESIGN.md) · [docs/design-system/DESIGN_SYSTEM.md](./docs/design-system/DESIGN_SYSTEM.md)
- **Workflow, Roadmap & ADRs**: [docs/development/DEVELOPMENT_WORKFLOW.md](./docs/development/DEVELOPMENT_WORKFLOW.md) · [docs/development/ROADMAP.md](./docs/development/ROADMAP.md) · [docs/adr/README.md](./docs/adr/README.md)
