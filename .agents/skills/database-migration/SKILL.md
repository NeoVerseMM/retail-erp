---
name: database-migration
description: Safe Prisma 7 and PostgreSQL multi-schema migration workflow covering tenant_id enforcement, composite foreign keys, indexes, and FORCE ROW LEVEL SECURITY policies.
---

# Database Migration Workflow

Use this skill whenever adding, altering, or indexing database tables, constraints, or PostgreSQL Row Level Security (RLS) policies.

> **Hard Rule**: Never modify staging or production databases directly from development workstations. All changes must flow through version-controlled Prisma migrations.

## Steps

1. **Inspect Current Prisma Schemas**: Read `apps/api/prisma/platform/schema.prisma`, `apps/api/prisma/business/schema.prisma`, `apps/api/prisma/platform.config.ts`, `apps/api/prisma/business.config.ts`, and existing SQL migrations under `apps/api/prisma/{platform,business}/migrations/`.
2. **Verify Schema & Relationships**: Confirm whether each model belongs in `platform` or `business` (no cross-database foreign keys per `ADR-0012`), and verify `ADR-0014` precision (`NUMERIC(18, 2)` money/prices, `NUMERIC(18, 1)` quantities/UOM conversion factors, `NUMERIC(18, 4)` internal WAC/cost & loyalty values).
3. **Verify Tenant Ownership**: Ensure every table in `business` includes `tenant_id UUID NOT NULL` and composite unique `(tenant_id, id)` where referenced by child tables.
4. **Design Migration**: Author Prisma schema changes plus custom SQL sections (`-- CreateRLS` / `CHECK` constraints / composite foreign keys `(tenant_id, ref_id)`).
5. **Validate Constraints & Indexes**: Ensure `tenant_id` is the leading column in all B-tree/unique indexes on tenant-owned tables and enforce immutability rules where applicable.
6. **Check RLS Policies**: Add `ALTER TABLE ... ENABLE ROW LEVEL SECURITY;`, `ALTER TABLE ... FORCE ROW LEVEL SECURITY;`, and fail-closed `USING`/`WITH CHECK` policies referencing `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid` (plus `customer_id` isolation for portal-exposed tables).
7. **Generate Migration**: Create the migration (`prisma migrate dev --config prisma/<platform|business>.config.ts --create-only`), inspect the generated SQL completely, and inject RLS/composite-constraint DDL before applying.
8. **Run Against Development Database**: Apply the migration exclusively against `duwunstar_platform_dev` / `duwunstardev` using `PLATFORM_DIRECT_DATABASE_URL` / `BUSINESS_DIRECT_DATABASE_URL` (`retail_erp_migrator`).
9. **Assess Rollback & Recovery**: Document forward-fix or safe rollback SQL and confirm zero destructive column/table drops without explicit Project Owner approval.
10. **Update Schema Docs & ERD**: Update `docs/database/DATABASE_DESIGN.md` and `docs/database/ERD.md`, and run `tenant-isolation-testing` using the `retail_erp_app` (`NOBYPASSRLS`) role.
