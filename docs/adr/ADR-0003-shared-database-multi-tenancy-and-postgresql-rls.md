# ADR-0003: Shared-Database Multi-Tenancy with PostgreSQL FORCE ROW LEVEL SECURITY

**Status:** Accepted  
**Date:** 2026-11-19

## Context

The platform must onboard multiple SMB retail tenants while keeping operations cost-effective, schema upgrades uniform, and isolation guarantees provably airtight across Staff Admin ERP, Customer Portal, and background worker traffic.

## Decision

1. Enforce **Shared-Database Multi-Tenancy** across isolated environments (`retail_erp_dev`, `retail_erp_staging`, `retail_erp_prod`) with two PostgreSQL schemas: `platform` (tenants, users, memberships, plans, subscriptions, staff refresh tokens, platform audit) and `business` (all tenant-owned ERP tables).
2. Require `tenant_id UUID NOT NULL`, leading `tenant_id` indexes, `UNIQUE (tenant_id, id)`, and composite foreign keys `(tenant_id, ref_id)` on all `business` tables.
3. Enforce PostgreSQL `ENABLE ROW LEVEL SECURITY` + `FORCE ROW LEVEL SECURITY` on all `business` tables using fail-closed `NULLIF(current_setting('app.current_tenant_id', true), '')::uuid` and explicit `app.actor_type` (`STAFF | SYSTEM | AUTH_LOOKUP | CUSTOMER`) separation:
   - Internal ERP tables restrict `FOR ALL` (`USING` + `WITH CHECK`) to `STAFF | SYSTEM`.
   - Portal-readable tables restrict `FOR INSERT/UPDATE/DELETE` to `STAFF | SYSTEM`, and scope `CUSTOMER` `FOR SELECT` strictly to `customers.id`, `customer_id`, or `EXISTS` parent invoice ownership.
4. Execute business logic inside a single `UnitOfWork` interactive transaction setting transaction-local parameters via `set_config(..., true)` on a restricted `retail_erp_app` database role (`NOBYPASSRLS`). Never trust client-supplied `tenant_id`.

## Consequences

- **Positive**: Constant O(1) schema migration cost regardless of tenant count, connection-pooler (`PgBouncer` transaction mode) compatibility, relational + database-engine defense-in-depth across both multi-tenant and same-tenant customer-portal boundaries.
- **Negative**: Every `business` table migration requires explicit `PERMISSIVE` + `RESTRICTIVE` RLS policy DDL and composite FKs, and all tests must authenticate via the non-privileged `retail_erp_app` role.

## Alternatives Considered

- **Database-per-tenant / schema-per-tenant**: Explicitly rejected — prohibited by SaaS database architecture mandate; connection pooling and migration sprawl do not scale cleanly for SMB SaaS.
- **Application-only `WHERE tenant_id = ?` filtering**: Rejected — single missed filter causes catastrophic cross-tenant leakage; PostgreSQL RLS provides mandatory defense in depth.
