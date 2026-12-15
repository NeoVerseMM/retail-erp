---
trigger: always_on
description: Mandatory PostgreSQL multi-tenant schema, Prisma 7, RLS, decimal precision, and migration safety rules.
---

# Database Rules

1. **Separate Platform DB & Per-Shop Business DBs (`ADR-0012`)**: Each environment (`DEV`, `UAT`, `PROD`) runs physically separated Platform and Business databases (`duwunstar_platform_dev`/`duwunstardev`, `duwunstar_platform_uat`/`duwunstaruat`, `duwunstar_platform`/`duwunstar`), with future SaaS tenants receiving dedicated Business DBs routed via backend-controlled `platform.tenant_databases.db_key` aliases. Never construct DB names or connection strings from client input.
2. **Tenant Ownership & Relational Integrity**: Every tenant-owned table in `business` must include `tenant_id`, leading `tenant_id` indexes, and intra-business composite unique/foreign keys `(tenant_id, id)` / `(tenant_id, ref_id)` preventing cross-tenant links (no cross-database SQL foreign keys to `platform`).
3. **PostgreSQL Row Level Security**: Every tenant-owned table must enable `FORCE ROW LEVEL SECURITY` with policies checking `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid` and explicit `app.actor_type` boundaries. Runtime connections use `retail_erp_app` (`NOBYPASSRLS`).
4. **Transactional Context & Financial Atomicity**: Platform operations use `PlatformUnitOfWork` and business multi-step reads/writes execute inside `BusinessUnitOfWork` (`UnitOfWork`) interactive transactions calling `set_config(..., true)` first on that exact connection. Do not assume single-SQL-transaction atomicity across Platform and Business DBs.
5. **Exact Precision (`ADR-0014` / `ADR-0018`)**: Target `DECIMAL(18, 2)` for monetary amounts/prices, `DECIMAL(18, 4)` for internal WAC/cost calculations, `DECIMAL(22, 4)` for entered/transaction quantities, `DECIMAL(24, 6)` for UOM conversion factors, `DECIMAL(28, 10)` for normalized base quantities and stock ledger balances (`DECIMAL(5, 2)` strictly for percentage rate/cap fields), with tenant `inventory.quantity_scale` (`0..4`, default `2dp`) controlling UI display only. Never use `FLOAT`/`DOUBLE PRECISION`.
6. **Migration Safety**: All schema and RLS changes must go through version-controlled Prisma migrations (`prisma/platform/` and `prisma/business/`). Never access production DBs from dev, and never run destructive migrations without explicit review and backup verification.
