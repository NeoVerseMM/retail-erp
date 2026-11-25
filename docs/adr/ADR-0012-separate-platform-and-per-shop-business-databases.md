# ADR-0012: Separate Platform Database & Per-Shop Business Databases

**Status:** Accepted  
**Date:** 2026-11-25  
**Supersedes:** Single-database-only clause of [ADR-0003](./ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md) _(ADR-0003 remains preserved as historical architectural record; all `tenant_id`, composite FK, and `FORCE ROW LEVEL SECURITY` guarantees inside `business` remain active)_

## Context

The initial baseline ([ADR-0003](./ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md)) co-located `platform` and `business` schemas inside a single PostgreSQL database per environment (`retail_erp_dev`, `retail_erp_staging`, `retail_erp_prod`). Under the **Duwun Star Retail ERP Master Architecture**, each environment and future SaaS shop requires physical database separation between the control-plane Platform Database and tenant Business Databases.

Specifically, Duwun Star requires six strictly isolated PostgreSQL databases across environments:

| Environment | Platform Database        | Business Database |
| :---------- | :----------------------- | :---------------- |
| Development | `duwunstar_platform_dev` | `duwunstardev`    |
| UAT         | `duwunstar_platform_uat` | `duwunstaruat`    |
| Production  | `duwunstar_platform`     | `duwunstar`       |

And when future SaaS shops onboard, each shop receives its own Business Database routed dynamically by the backend without trusting client-supplied connection strings or database names.

## Decision

1. **Physical Database Separation**:
   - Split the single Prisma schema into two independent Prisma 7 schemas, configs, migration histories, and generated clients:
     - `apps/api/prisma/platform/schema.prisma` (`platform` schema -> `duwunstar_platform_dev` / `duwunstar_platform_uat` / `duwunstar_platform`).
     - `apps/api/prisma/business/schema.prisma` (`business` schema -> `duwunstardev` / `duwunstaruat` / `duwunstar`, and future per-shop business DBs).
   - Remove cross-database foreign keys (`business.* -> platform.tenants` and `business.membership_role_assignments -> platform.tenant_memberships`) because PostgreSQL does not support cross-database foreign keys.
   - Move business-required enums (`ThemePreference`, `AppLocale`) locally into the `business` schema so Business Databases migrate and run independently of Platform DB.

2. **Backend-Controlled Tenant Database Registry (Option A — Alias Routing)**:
   - Add `platform.tenant_databases` (`id`, `tenant_id` UNIQUE, `db_key` e.g. `duwunstar`, `database_name` metadata, `status` `ACTIVE | PROVISIONING | READ_ONLY | SUSPENDED`, `created_at`, `updated_at`) and `platform.tenants.domain_code` (`UNIQUE`, uppercase e.g. `DUWUNSTAR`).
   - Store **zero database credentials or raw connection strings** inside `platform.tenant_databases`.
   - `TenantConnectionManager` validates `db_key` strictly against `/^[a-z][a-z0-9_]{1,63}$/` and resolves connection URLs exclusively via server-side environment/secrets configuration (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`, e.g., `BUSINESS_DB_URL_DUWUNSTAR`).
   - Requests with missing, inactive, or suspended `tenants` or `tenant_databases` records fail closed before opening any business transaction.

3. **Preserved `tenant_id` & `FORCE ROW LEVEL SECURITY` Defense-in-Depth**:
   - Retain `tenant_id UUID NOT NULL`, leading `tenant_id` indexes, intra-business composite foreign keys `(tenant_id, ref_id)`, `ENABLE ROW LEVEL SECURITY`, `FORCE ROW LEVEL SECURITY`, and the restricted `retail_erp_app` (`NOBYPASSRLS`) role on every `business` table.
   - `PrismaUnitOfWork` manages separate `AsyncLocalStorage` transaction contexts for `PlatformUnitOfWork` (Platform DB) and `BusinessUnitOfWork` (tenant-routed Business DB with transaction-local `set_config(..., true)`).

4. **Two-Phase Cross-Database Orchestration**:
   - Any operation touching both Platform DB and Business DB (login, staff user/invitation management, tenant provisioning, settings currency scale lookup) executes explicit repository calls against their respective DB contexts rather than a single cross-schema SQL transaction.

## Consequences

- **Positive**:
  - Physical data isolation per environment (`DEV` / `UAT` / `PROD`) and per future SaaS tenant, enabling independent shop backups, restores, and scaling.
  - Zero DB passwords or connection strings persisted in PostgreSQL tables.
  - Preserves complete `FORCE ROW LEVEL SECURITY` and composite `(tenant_id, ref_id)` protection inside every Business Database even if multiple tenants ever share a cluster or DB temporarily.
- **Negative / Trade-offs**:
  - Cross-database joins and cross-database SQL foreign keys are no longer possible; NestJS application/repository layers perform two-phase Platform-then-Business lookups and in-memory joins where needed (e.g., merging `platform.tenant_memberships` with `business.membership_role_assignments`).
  - Both Prisma migration histories must be deployed in lockstep during releases.
