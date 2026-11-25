---
name: tenant-isolation-testing
description: Mandatory multi-tenant isolation and PostgreSQL RLS verification workflow testing Tenant A vs Tenant B, Customer Portal scope, composite foreign keys, and NOBYPASSRLS enforcement.
---

# Tenant Isolation Testing Workflow

Use this skill for every milestone, migration, and new tenant-owned or customer-portal feature.

## Steps

1. **Provision Tenant A & Tenant B**: Create Tenant A and Tenant B with isolated branches, staff users (plus one multi-shop user belonging to both), products, customers (at least two inside Tenant A), invoices, payments, receipts, and attachments.
2. **Verify Restricted DB Role**: Confirm test execution connects solely via `PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_*` as `retail_erp_app` (`NOBYPASSRLS`) and never `retail_erp_migrator` or a superuser.
3. **Authenticate & Test Audience Isolation**: Obtain Tenant A Staff JWT, Tenant A Customer 1 Portal JWT, and Platform JWT. Verify Staff tokens are rejected (`403`) on `/api/v1/portal/*` and `/api/v1/platform/*`, and Portal tokens are rejected (`403`) on all Admin/Platform routes.
4. **Attempt Cross-Tenant Direct & Spoofed Access**: Query/mutate Tenant B IDs with Tenant A JWT (`404`/`403`). Send forged `X-Tenant-Id` header (must be ignored by server resolution) and unknown `tenantId` body field (must be rejected `400` by DTO validation). Verify cross-tenant `domainCode` login fails closed (`401`) and removed `/api/v1/auth/staff/switch-tenant` + `/api/v1/settings/demo-workspace/reset` return `404`.
5. **Test Nested Resources & Composite FKs**: Attempt to create a Tenant A sale, invoice item, payment allocation, or loyalty transaction referencing Tenant B IDs (and same-tenant Customer 2 invoice/payment cross-links); confirm both API and DB composite FK constraints reject them.
6. **Test List, Search, Exports & S3 Attachments**: Query list/search/report endpoints and presigned attachment/download URLs as Tenant A; confirm zero Tenant B records leak and client-forged `tenants/<tenantB>/...` object keys are rejected.
7. **Test Pre-Auth Portal Login Isolation**: Verify `/api/v1/auth/portal/login` (`tenantCode` + `phone` + `passcode`) scopes lookups strictly by active tenant Domain Code, enforces passcode lockout/rate limits, and reveals zero cross-tenant account existence differences.
8. **Test Customer Portal Dual Isolation**: Authenticate as Customer 1 of Tenant A on `/api/v1/portal/*`; verify Customer 2 (same tenant) and Tenant B records return `404`/`403`, and verify `CUSTOMER` actor cannot read or write internal `business` tables (`customer_users`, `audit_logs`, `suppliers`, `purchases`, `settings`).
9. **Test Raw PostgreSQL RLS, Pool Reset & Ledger Privileges**: Via `retail_erp_app`, test unset/empty `app.current_tenant_id` (fail closed), post-`ROLLBACK` pooled connection reuse, cross-tenant `idempotency_key` non-collision, and assert `UPDATE`/`DELETE` fail on append-only ledgers and finalized invoices.
10. **Report Isolation Findings**: Document every tested vector, observed status code / SQL error, and treat any isolation leak as a release-blocking `Critical` defect.
