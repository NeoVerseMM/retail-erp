---
trigger: always_on
description: Mandatory backend modular monolith, Clean Architecture, Repository Pattern, and client isolation rules.
---

# Architecture Rules

1. **Modular Monolith First**: `apps/api` is a NestJS modular monolith across bounded modules. Do not split out microservices without a documented ADR and measurable justification.
2. **Clean Architecture Layers**: Organize every module into `presentation/`, `application/`, `domain/`, and `infrastructure/`. Domain entities and business rules must never depend on Prisma, NestJS HTTP transport, or external SDKs.
3. **Repository Pattern & DI**: Define repository interfaces in `domain/` (or `application/` ports) and implement them in `infrastructure/`. Controllers and services must never query Prisma directly. Avoid over-abstracting trivial pure helpers.
4. **Acyclic Module Boundaries**: Modules interact only via exported application facades/ports or in-process domain events — never by importing another module's infrastructure repository or creating circular dependencies.
5. **API-First Ownership**: NestJS owns 100% of business logic. Do not duplicate pricing, stock, discount, tax, or loyalty logic in `apps/web` or `apps/mobile`.
6. **Platform Scope (`ADR-0008` / `ADR-0013`)**: `apps/web` (Next.js App Router) hosts the **Staff Admin ERP Web Portal** exclusively (`(auth)` Domain Code + email/password login and `(admin)`). Flutter (`apps/mobile`) targets iOS and Android only (never Flutter Web) and serves **strictly as the Customer App** (`Phone + Passcode` with build-configured `TENANT_CODE` validated server-side; no staff POS/inventory screens).
