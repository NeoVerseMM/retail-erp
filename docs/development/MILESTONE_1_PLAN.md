# Milestone 1 Implementation Plan — Multi-Tenant & Auth Foundation

**Status:** Decisions Locked — Ready for Final Start Approval  
**Prerequisites:**

1. Project Owner sign-off on Phase 0 deliverables & Milestone 1 start.

## Locked Business Decisions (Confirmed 2026-11-19)

| ID                       | Decision Summary                                                                                                                                                                                         | Milestone Scope                                                      |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------- |
| `OBD-01`                 | Default currency **`MMK`** with **`0` display decimals** (`NUMERIC(18, 4)` internal DB precision)                                                                                                        | M1 (`tenants` / `settings` seed)                                     |
| `OBD-05`                 | **Website (`apps/web`)**: **Admin ERP Portal ONLY** (email + password). **Customer Portal**: **Mobile App ONLY (`apps/mobile`)** using **Phone + Passcode** login                                        | M1 (`apps/web` Admin-only & `auth` endpoints), M4/M6 (Mobile Portal) |
| `OBD-09`                 | Manual Platform Super-Admin plan assignment; `SUSPENDED` immediately blocks active JWTs (`403`)                                                                                                          | M1 (`platform`, `tenants`, `auth`)                                   |
| `OBD-02..04, 06..08, 10` | `0%` default tax, unit `allows_decimal` enforcement, WAC costing, paid credit notes vs unpaid void, bound manager discount overrides, configurable loyalty expiry/clawback, configurable sequence resets | M2–M4 domain implementation                                          |

---

## 1. Milestone Scope (10 Core Deliverables)

1. **Monorepo Configuration Finalization**: Verify `pnpm-lock.yaml`, Turborepo pipelines (`prisma:generate`, `build`, `typecheck`, `lint`, `test`, `test:integration`), and shared configs.
2. **NestJS Foundation (`apps/api`)**: Wire `RequestIdMiddleware`, `trust proxy` configuration, global `HttpExceptionFilter` + `ValidationPipe({ exceptionFactory })` emitting `ApiErrorEnvelope`, `@nestjs/throttler`, `openapi:export` script generating `openapi.v1.yaml` -> `@retail-erp/api-contracts`, and `GET /api/v1/health/ready` DB readiness probe.
3. **Next.js Admin ERP Foundation (`apps/web`)**: Add shadcn/ui base primitives (`Button`, `Input`, `Card`, `Form`), wire `(auth)/login` (Staff email + password) and `(admin)` navigation shell & RBAC middleware guards, TanStack Query 5 + `@retail-erp/api-client` (`credentials: "include"` + CSRF). _(No web `(portal)` routes per `ADR-0008`.)_
4. **PostgreSQL Development Environment**: Provision `retail_erp_dev` and `retail_erp_shadow` (Docker Compose or Homebrew PostgreSQL) via `infrastructure/database/init/01-init-roles-and-schemas.sh`, confirming `retail_erp_app` (`NOBYPASSRLS`) and `retail_erp_migrator` roles.
5. **Prisma 7 Setup**: Configure `PrismaService` (`@prisma/adapter-pg` + `pg.Pool` connected as `retail_erp_app`), `PrismaUnitOfWork` (interactive tx setting `app.current_tenant_id`, `app.actor_type`, `app.current_customer_id` via `set_config(..., true)`), and `PlatformUnitOfWork`.
6. **Platform & Core Tenant Schema Migration (`0001_init`)**: Implement `platform` schema (`tenants` defaulting to `'MMK'` / scale `0`, `users`, `tenant_memberships`, `subscription_plans`, `subscriptions`, `platform_audit_logs`, `auth_refresh_tokens`) and core `business` tables (`branches`, `roles`, `permissions`, `role_permissions`, `membership_role_assignments`, `settings`, `number_sequences`, `file_attachments`, `idempotency_records`, `audit_logs`), plus pilot tenant seed script.
7. **Tenant Authentication & Context Resolution**: Implement `auth`, `platform`, `tenants`, `users`, `roles`, `permissions`, `branches`, `settings`, `audit-logs` modules covering:
   - `argon2id` password & passcode hashing + progressive lockout protection
   - Triple JWT audience isolation (`retail-erp:staff`, `retail-erp:portal`, `retail-erp:platform`)
   - Staff email + password login + rotating `__Host-staff_rt` cookie/CSRF (web) & Bearer (mobile); multi-shop `/auth/staff/memberships` + `/auth/staff/switch-tenant`
   - Customer Mobile Phone + Passcode login contract (`/api/v1/auth/portal/login` with `tenantSlug`, normalized `phone`, minimum 6-digit `passcode`, rate limiting & lockout) ready for M4/M6
   - RBAC `PermissionGuard` + `branch_id` scope enforcement + in-transaction `audit_logs`
8. **PostgreSQL `FORCE ROW LEVEL SECURITY` Migration**: Enable and force RLS on all Milestone 1 `business` tables with Pattern A (`STAFF|SYSTEM` `FOR ALL`) policies, revoke `UPDATE`/`DELETE` on `audit_logs` and `platform_audit_logs` for `retail_erp_app`, and restrict `platform.*` grants cleanly.
9. **Automated Cross-Tenant Isolation Integration Tests (`apps/api/test/`)**: Execute real PostgreSQL tests exclusively via `DATABASE_URL` (`retail_erp_app`) verifying:
   - Fail-closed behavior when `app.current_tenant_id` or `app.actor_type` is unset or empty
   - Tenant A vs Tenant B isolation across direct IDs, lists, searches, and spoofed `X-Tenant-Id` / `tenantId` payloads
   - Cross-audience JWT rejection (`403`) & suspended-tenant immediate rejection (`403`)
   - Multi-shop `switch-tenant` denial for non-member tenants
   - Post-`ROLLBACK` pooled connection isolation reset
   - SQL privilege negative checks proving `retail_erp_app` cannot `UPDATE`/`DELETE` `audit_logs` or run DDL
10. **CI Pipeline Verification**: Confirm `ci-api.yml`, `ci-web.yml`, `ci-mobile.yml`, and `security.yml` pass end-to-end on PR/push, including Playwright smoke E2E proving `(auth)/login` and `(admin)` routing.

---

## 2. Subagent Task Partitioning & File Ownership

| Task Slice                                             | Owning Subagent     | Owned Paths                                                                               | Reviewer(s)                            |
| :----------------------------------------------------- | :------------------ | :---------------------------------------------------------------------------------------- | :------------------------------------- |
| M1.1 — DB Schema, `0001_init` SQL, RLS & Seed          | `database-engineer` | `apps/api/prisma/**`, `infrastructure/database/**`, `docs/database/**`                    | `security-reviewer`, `architect-agent` |
| M1.2 — NestJS Core, `UnitOfWork`, Auth & Core Modules  | `backend-engineer`  | `apps/api/src/**`, `packages/api-contracts/**`, `packages/shared-utils/**`, `docs/api/**` | `security-reviewer`, `architect-agent` |
| M1.3 — Web Admin Auth & `(admin)` Shell                | `frontend-engineer` | `apps/web/src/**`, `packages/api-client/**`                                               | `qa-engineer`, Main Agent              |
| M1.4 — RLS Integration, Auth & Playwright E2E Suites   | `qa-engineer`       | `apps/api/test/**`, `apps/web/e2e/**`                                                     | `security-reviewer`, Main Agent        |
| M1.5 — CI Postgres Migration, SHA Pinning & Env Checks | `devops-engineer`   | `.github/workflows/**`, `infrastructure/docker/**`                                        | `security-reviewer`                    |

---

## 3. Acceptance & Verification Gate

Milestone 1 is complete only after **all** of the following pass with observed real output:

- `pnpm --filter @retail-erp/api exec prisma validate` & `prisma migrate deploy` (against `retail_erp_dev` / CI test DB)
- `pnpm --filter @retail-erp/api exec prisma generate`
- `pnpm run typecheck && pnpm run lint && pnpm run format:check && pnpm run build`
- `pnpm run test` (all unit tests green)
- `pnpm turbo run test:integration` (all PostgreSQL RLS & auth adversarial tests green using `retail_erp_app`)
- `pnpm --filter @retail-erp/web test:e2e` (Playwright smoke tests green)
- Formal `security-reviewer` sign-off with zero open Critical/High issues
