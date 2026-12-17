# Duwun Star Retail ERP — Phase 4 Multi-Pool Readiness & Master Admin Console Report

**Date:** 2026-12-17  
**Branch Scope:** `dev` and `uat` only (`main` untouched at `8ec6253`; Production resources and `.github/workflows/cd-production.yml` completely untouched)  
**Status:** **COMPLETE (Local & DEV/UAT Verified)**

---

## 1. Executive Summary

This milestone delivers two core SaaS operator capabilities built directly on top of the verified Phase 3.0–3.6 foundation without breaking existing tenant routing, RLS invariants, or Production isolation:

1. **Phase 4 — Multi-Pool Business Database Readiness:**
   - Added `--business-db-only` / `--no-rotate-passwords` support to `infrastructure/database/scripts/bootstrap-neon-roles.sh` so future pooled Business DB shards (e.g., `duwunstar_pool_01_dev`, `duwunstar_pool_01_uat`) can be bootstrapped on an existing Neon branch **without rotating cluster-wide `retail_erp_migrator` or `retail_erp_app` passwords** and while preserving `NOBYPASSRLS` and zero `neon_superuser` inheritance.
   - Added `TenantConnectionManager.listConfiguredBusinessDbKeys()` and public `getDefaultDbKey()` to surface configured `BUSINESS_DB_URL_*` shards safely to the Platform Control Plane (zero URLs or credentials exposed).
   - Extended `POST /api/v1/platform/tenants` with an optional validated `dbKey` selector that **fails closed (`503 SERVICE_UNAVAILABLE`) before touching the Platform DB** if `BUSINESS_DB_URL_<KEY>` is not configured on the API host.

2. **Master Admin Role Dashboard (Platform Control Plane Web Console):**
   - **Backend (`@RequireAudience("PLATFORM")` / `SUPER_ADMIN`):**
     - `GET /api/v1/platform/overview`: Fleet KPIs (`totalTenants`, `active/trial/pastDue/suspended/archived`, `totalActiveStaffUsers`, `totalSubscriptionsActive`), exact decimal `estimatedMrr`, configured `BUSINESS_DB_URL_*` shards, shard shop counts, plan subscriber breakdown, and latest 10 platform audit entries.
     - `GET /api/v1/platform/tenants/:id/usage`: Live read-only usage telemetry combining Platform seat/plan limits with an isolated read-only Business DB transaction (`SET TRANSACTION READ ONLY`, `set_config('app.current_tenant_id', tenantId, true)`, `set_config('app.actor_type', 'SYSTEM', true)`, `statement_timeout = '5000ms'`) for branches, active products, active customers, total/30-day finalized invoices, 30-day gross sales, open cashier sessions, and graceful `businessDbReachable: false` degradation.
     - `PATCH /api/v1/platform/plans/:id`: Inline SaaS plan editing (`name`, `monthlyPrice`, `maxBranches`, `maxUsers`, `isActive`) with immutable `PLATFORM_PLAN_UPDATED` audit logging.
     - Enriched `GET /api/v1/platform/tenants` and `GET /api/v1/platform/tenants/:id` with assigned `database` (`dbKey`, `databaseName`, `status`), `activeUsersCount`, primary `owner` contact metadata, and subscription limits.
   - **Frontend (`apps/web`, Liquid Mist v3.3.0, full EN/MY i18n parity):**
     - `/login/platform` — Dedicated Master Admin TOTP MFA login page (`surface: "platform"`), linked subtly from `/login`.
     - `/platform` — Fleet Overview dashboard (KPIs, Est. MRR, DB Shards, Plan Adoption, Recent Activity).
     - `/platform/tenants` — Customer Shops directory with search, status filtering, pagination, and direct management links.
     - `/platform/tenants/new` — Customer Shop Registration & Onboarding workflow (smart `MMK -> 0dp` scale default, Phase 4 Business DB Shard picker, 14-char strong temporary password generator, and copyable Onboarding Handoff summary card).
     - `/platform/tenants/[id]` — Live Shop Usage Telemetry, Subscription & Plan assignment, Lifecycle Status control, DB Shard Routing update, Shop Owner Password Recovery, and Shop Audit Trail.
     - `/platform/plans` — SaaS Subscription Plan catalog with create + inline edit modal/panel.
     - `/platform/audit-logs` — Operational Alert status banner, live PostgreSQL pool utilization cards, and searchable Platform Control-Plane Audit Log explorer.
   - **Strict Audience Isolation:**
     - `STAFF` actors attempting to visit `/platform/*` are immediately redirected to `/admin`.
     - `PLATFORM` actors attempting to visit `/admin/*` are immediately redirected to `/platform`.
     - Backend enforces `@RequireAudience("PLATFORM")` on all `/api/v1/platform/*` endpoints (non-platform tokens receive `403`).

---

## 2. Phase 4 Multi-Pool Provisioning Runbook (When Adding `duwunstar_pool_01`)

When ready to add a second pooled Business DB (`duwunstar_pool_01_dev` on Neon `dev` or `duwunstar_pool_01_uat` on Neon `uat`):

1. Create the database on the target Neon branch via Neon Console or `neonctl`:
   - DEV: `duwunstar_pool_01_dev` on branch `dev`
   - UAT: `duwunstar_pool_01_uat` on branch `uat`
2. Bootstrap schema and role privileges **without rotating existing cluster passwords**:
   ```bash
   BUSINESS_ADMIN_URL="postgresql://..." \
   ./infrastructure/database/scripts/bootstrap-neon-roles.sh --business-db-only
   ```
3. Run Business Prisma migrations against the new pooled database using `retail_erp_migrator` (direct endpoint):
   ```bash
   BUSINESS_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@.../duwunstar_pool_01_dev?sslmode=require" \
   pnpm --filter @retail-erp/api run prisma:migrate:business
   ```
4. Add `BUSINESS_DB_URL_DUWUNSTAR_POOL_01` (pooler URL with `retail_erp_app`) to the target environment's Vercel backend variables (Preview/DEV or Preview/UAT only) and GitHub environment secrets (for `db:migrate:multi`).
5. Redeploy the backend. The Master Admin Console `/platform/tenants/new` and `/platform` shard table automatically detect `duwunstar_pool_01` via `TenantConnectionManager.listConfiguredBusinessDbKeys()` — no code change required!

---

## 3. Verification Matrix (Actual Executed Evidence)

| Check                                                               | Scope             | Result                                                                                                                                                                                                                                                     |
| :------------------------------------------------------------------ | :---------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `bash -n infrastructure/database/scripts/bootstrap-neon-roles.sh`   | Shell syntax      | **PASSED** (`exit 0`)                                                                                                                                                                                                                                      |
| `pnpm --filter @retail-erp/api run prisma:validate`                 | Prisma 7 schemas  | **PASSED** (`platform` + `business`)                                                                                                                                                                                                                       |
| `pnpm --filter @retail-erp/api run typecheck && lint && build`      | NestJS API        | **PASSED** (`0` errors)                                                                                                                                                                                                                                    |
| `pnpm --filter @retail-erp/api test`                                | API unit tests    | **PASSED** (`78 / 78` files, `425 / 425` tests)                                                                                                                                                                                                            |
| `pnpm --filter @retail-erp/api run test:integration`                | Local PG RLS      | **PASSED** (`19 / 19` files, `80 / 80` tests, incl. Phase 4 spec)                                                                                                                                                                                          |
| `pnpm --filter @retail-erp/api run test:security`                   | Tenant Isolation  | **PASSED** (`6 / 6` files, `23 / 23` tests, `68/68 FORCE RLS`)                                                                                                                                                                                             |
| `pnpm --filter @retail-erp/contracts` + `api-client` builds         | OpenAPI sync      | **PASSED** (`openapi.v1.yaml` + typed client regenerated & built)                                                                                                                                                                                          |
| `pnpm --filter @retail-erp/web run i18n:check`                      | Web i18n literals | **PASSED** (`0` hardcoded English UI literals)                                                                                                                                                                                                             |
| `pnpm --filter @retail-erp/web run typecheck && lint && build`      | Next.js 16 Web    | **PASSED** (`0` errors; all 7 `/login/platform` & `/platform/*` routes)                                                                                                                                                                                    |
| `pnpm --filter @retail-erp/web test`                                | Web unit & i18n   | **PASSED** (`46 / 46` files, `242 / 242` tests; strict EN/MY parity)                                                                                                                                                                                       |
| Local Full-Stack Browser QA (`http://localhost:3000` + `:4000`)     | E2E Browser       | **PASSED** (6/6 steps: MFA login -> `/platform` -> register `Golden Star Mart QA` `QA-SHOP-2307` -> live telemetry -> plans/audit -> sign out -> new owner login -> `/admin/imports` -> `/admin/users` -> `/platform` guard redirects `STAFF` -> `/admin`) |
| Production Safety Boundary (`main`, `cd-production.yml`, Prod Neon) | Governance        | **VERIFIED UNTOUCHED** (`main` stays at `8ec6253`, `0` diff on `cd-production.yml`)                                                                                                                                                                        |
