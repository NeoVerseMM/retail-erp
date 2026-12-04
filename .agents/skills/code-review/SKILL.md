---
name: code-review
description: Structured engineering review checklist covering architecture, business logic, security, tenant isolation, error handling, database consistency, performance, tests, and maintainability.
---

# Code Review Workflow

Use this skill when reviewing pull requests, subagent deliverables, or architectural designs.

## Review Checklist

1. **Architecture & Boundaries**: Verify Clean Architecture layer direction (`Presentation -> Application -> Domain <- Infrastructure`), Repository Pattern usage, zero Prisma calls in controllers/domain, no circular module imports, and no business logic duplicated in Next.js/Flutter.
2. **Business Logic & Precision**: Verify exact `decimal.js` / `NUMERIC(18, 4)` math (zero floating-point types), unit conversions, stock immutability/movement ledger, invoice immutability after finalization, payment-to-invoice allocation integrity, and idempotent loyalty rules.
3. **Security**: Check authentication guards, Staff vs Customer audience checks, RBAC permissions, server-side discount-override limits, DTO `whitelist`/`forbidNonWhitelisted`, Excel formula sanitization, and absence of hardcoded secrets.
4. **Tenant Isolation**: Confirm server-side tenant resolution, `UnitOfWork` transaction-local `set_config(..., true)`, leading `tenant_id` indexes, composite tenant FKs, and `FORCE ROW LEVEL SECURITY` coverage.
5. **Error Handling**: Verify explicit domain-to-HTTP exception mapping, uniform `ApiErrorEnvelope`, and zero leaked stack traces or raw SQL errors.
6. **Database Consistency**: Check atomic transactions across stock + invoice + payment + receipt + loyalty mutations, row locking (`SELECT ... FOR UPDATE`) on sequence/inventory decrement paths, and migration safety.
7. **Performance**: Inspect N+1 queries, unbounded list endpoints (must enforce `limit <= 100`), missing `tenant_id`-prefixed indexes, and unnecessary React re-renders.
8. **Test Coverage**: Verify real execution of unit, integration, API, financial, E2E, and cross-tenant isolation tests.
9. **Maintainability**: Check TypeScript strictness (no unexplained `any`), small single-purpose functions, zero dead code or placeholder stubs, and synced documentation/OpenAPI contracts.
10. **UI & Design System**: For diffs touching `apps/web` or `apps/mobile` UI, run `liquid-mist-design-review` modes E (Liquid Mist Compliance) and F (Code Audit) against the changed component source, adding B (Accessibility) for new interactive surfaces.

## Output Format

Report findings ordered by severity (`Critical`, `High`, `Medium`, `Low`), citing exact file path, line numbers, risk explanation, and concrete remediation.
