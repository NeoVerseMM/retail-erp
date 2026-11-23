# Architecture Decision Records (ADRs)

This directory captures durable architectural decisions for **Retail ERP SaaS**. New significant structural, database, security, or technology decisions must be documented as an immutable ADR before implementation.

| ADR                                                                                | Title                                                                                                       | Status                 |
| :--------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------- | :--------------------- |
| [ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md)              | Monorepo with pnpm Workspaces, Turborepo, and Independent Flutter                                           | Accepted               |
| [ADR-0002](./ADR-0002-modular-monolith-clean-architecture-nestjs.md)               | NestJS Modular Monolith with Clean Architecture & Repository Pattern                                        | Accepted               |
| [ADR-0003](./ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md)         | Shared-Database Multi-Tenancy with PostgreSQL FORCE ROW LEVEL SECURITY                                      | Accepted               |
| [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md)         | Fixed-Point Decimal Precision & Immutable Financial/Stock/Loyalty Ledgers                                   | Accepted               |
| [ADR-0005](./ADR-0005-single-nextjs-app-admin-and-customer-portal.md)              | Single Next.js App Router Application for Admin ERP & Customer Portal                                       | Superseded by ADR-0008 |
| [ADR-0006](./ADR-0006-api-first-openapi-and-typed-clients.md)                      | API-First Development with OpenAPI 3.1 & Generated Typed Clients                                            | Accepted               |
| [ADR-0007](./ADR-0007-verified-technology-versions-and-prisma-7.md)                | Verified Technology Versions, Native ESM, and Prisma 7 Driver Adapter                                       | Accepted               |
| [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md)                | Admin-Only Next.js Web Portal & Mobile-Only Customer Portal (`OBD-05`)                                      | Accepted               |
| [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md) | Duwun Star Enterprise ERP UX Shells, Server-Persisted Preferences, Isolated Workspaces & EN/MY Localization | Accepted               |
| [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md)          | Unified Cross-Platform Design System & Token Pipeline (`@retail-erp/design-tokens`)                         | Accepted               |
