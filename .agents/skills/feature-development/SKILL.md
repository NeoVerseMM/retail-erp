---
name: feature-development
description: End-to-end workflow for designing, implementing, verifying, and documenting a Retail ERP SaaS business feature across backend, web/mobile, and database layers.
---

# Feature Development Workflow

Use this skill when building any new business requirement or functional enhancement in Retail ERP SaaS.

## Steps

1. **Understand the Business Requirement**: Inspect `docs/requirements/SRS.md` and related ADRs (`docs/adr/`) to confirm scope, invariants, and open assumptions.
2. **Inspect Existing Architecture**: Review `docs/architecture/SYSTEM_ARCHITECTURE.md`, `docs/architecture/MULTI_TENANT_DESIGN.md`, and `apps/api/src/modules/`.
3. **Identify Affected Modules & Dependencies**: List owning NestJS modules, Prisma tables, OpenAPI endpoints, Next.js route groups (`(admin)` / `(portal)`), and mobile features.
4. **Define Acceptance Criteria**: Document functional, financial precision (`decimal.js` / `NUMERIC(18, 4)`), RBAC permission, and tenant-isolation acceptance criteria before coding.
5. **Create an Implementation Plan**: Partition work cleanly across Database, Backend, Frontend, Mobile, and QA subagents avoiding overlapping file ownership.
6. **Implement Backend Changes**: Follow `.agents/skills/api-development/SKILL.md` and `.agents/skills/database-migration/SKILL.md`; preserve Clean Architecture layers and `UnitOfWork` RLS transactions.
7. **Implement Frontend / Mobile Integration**: Regenerate `@retail-erp/api-contracts`, update `@retail-erp/api-client`, and build UI slices without duplicating backend business rules.
8. **Write Tests**: Add unit, API, integration, E2E, and mandatory cross-tenant isolation tests (`.agents/skills/tenant-isolation-testing/SKILL.md`).
9. **Run Verification**: Execute `pnpm run typecheck`, `pnpm run lint`, `pnpm run test`, `pnpm run build` (plus Flutter checks if `apps/mobile` changed).
10. **Update Documentation**: Synchronize `docs/api/API_SPECIFICATION.md`, `docs/database/*`, and ADRs if architecture or schema contracts changed.
