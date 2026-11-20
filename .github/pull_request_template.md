## Summary

<!-- Describe the change, business requirement, or milestone item addressed. -->

## Related Issues / ADRs

- Issue: #
- ADR / Docs updated:

## Architecture & Multi-Tenant Checklist

- [ ] Clean Architecture layer boundaries respected (no Prisma calls in controllers/domain)
- [ ] No business logic duplicated in `apps/web` or `apps/mobile`
- [ ] All tenant-owned tables include `tenant_id` with leading `tenant_id` indexes and composite FKs
- [ ] Tenant context resolved strictly from server-side identity (never from client headers/body)
- [ ] PostgreSQL `FORCE ROW LEVEL SECURITY` verified for new/modified tenant-owned tables
- [ ] Financial and inventory quantities use exact decimal arithmetic (no floating-point math)
- [ ] OpenAPI contract (`packages/api-contracts`) and `@retail-erp/api-client` synchronized (if API changed)
- [ ] Security Reviewer sign-off obtained (required for auth, RBAC, RLS, migrations, and financial ledgers)

## Tests Executed & Results

<!-- List exact commands run and observed results. Never claim unexecuted tests passed. -->

- [ ] `pnpm run typecheck`
- [ ] `pnpm run lint`
- [ ] `pnpm run format:check`
- [ ] `pnpm run test`
- [ ] `pnpm run build`
- [ ] `pnpm --filter @retail-erp/api exec prisma validate`
- [ ] Cross-tenant isolation tests (where applicable)
