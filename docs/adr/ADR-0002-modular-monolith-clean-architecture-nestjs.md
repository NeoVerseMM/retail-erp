# ADR-0002: NestJS Modular Monolith with Clean Architecture & Repository Pattern

**Status:** Accepted  
**Date:** 2026-11-19

## Context

The retail ERP spans 24 interconnected domains (POS, inventory unit conversions, procurement, invoicing, payment allocations, loyalty, expenses, reporting, RBAC, audit logs) serving an initial single-shop pilot and future SMB SaaS tenants. Prematurely splitting domains into microservices creates distributed transaction hazards around inventory locking, invoice finalization, payment allocation, and loyalty reversals.

## Decision

1. Build `apps/api` as a **NestJS 12 Modular Monolith** structured into 24 bounded modules with zero circular dependencies.
2. Enforce **Clean Architecture** (`Presentation -> Application -> Domain <- Infrastructure`) and the **Repository Pattern** inside each module: domain logic must never import Prisma or NestJS HTTP primitives, and controllers must never call Prisma directly.
3. Cross-module synchronous coordination occurs inside a shared `UnitOfWork` transaction via exported application facades/ports.

## Consequences

- **Positive**: ACID transactions across inventory + invoice + payment + loyalty updates; straightforward local debugging and single-service deployment; clean seams for future extraction only if justified by measurable scale data.
- **Negative**: Requires strict architectural discipline and code review to prevent cross-module repository shortcuts or `forwardRef()` cycles.

## Alternatives Considered

- **Microservices**: Explicitly rejected — distributed two-phase commits across POS, stock, and loyalty would add huge latency, failure modes, and DevOps complexity with zero justification at SMB scale.
- **Unlayered NestJS CRUD services**: Rejected — coupling Prisma queries directly to controllers makes domain invariants and unit testing fragile.
