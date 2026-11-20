---
trigger: always_on
description: Mandatory PostgreSQL multi-tenant schema, Prisma 7, RLS, decimal precision, and migration safety rules.
---

# Database Rules

1. **Shared-Database Multi-Tenancy**: Single PostgreSQL database per environment (`retail_erp_dev`, `retail_erp_staging`, `retail_erp_prod`), logically separated into `platform` and `business` schemas. Dedicated per-customer databases are forbidden.
2. **Tenant Ownership & Relational Integrity**: Every tenant-owned table in `business` must include `tenant_id`, leading `tenant_id` indexes, and composite unique/foreign keys `(tenant_id, id)` / `(tenant_id, ref_id)` preventing cross-tenant links.
3. **PostgreSQL Row Level Security**: Every tenant-owned table must enable `FORCE ROW LEVEL SECURITY` with policies checking `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid` and explicit `app.actor_type` boundaries. Runtime connections use `retail_erp_app` (`NOBYPASSRLS`).
4. **Transactional Context & Financial Atomicity**: Multi-step reads/writes (POS checkout, invoices, stock adjustments, payments, loyalty) must execute inside one interactive `UnitOfWork` transaction that calls `set_config(..., true)` first on that exact connection.
5. **Exact Precision**: Use `NUMERIC(18, 4)` for monetary amounts, unit prices, costs, stock quantities, and conversion factors (`NUMERIC(5, 2)` permitted strictly for percentage rate/cap fields). Never use `FLOAT`/`DOUBLE PRECISION`.
6. **Migration Safety**: All schema and RLS changes must go through version-controlled Prisma migrations. Never access production DBs from dev, and never run destructive migrations without explicit review and backup verification.
