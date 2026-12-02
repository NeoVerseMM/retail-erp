# Hosting Duwun Star Retail ERP on Vercel + Neon PostgreSQL

This guide covers deploying the **Staff Admin ERP Web Portal (`apps/web`)** and **NestJS REST API (`apps/api`)** as two Vercel projects within this monorepo, backed by **Neon PostgreSQL** while preserving **ADR-0012 (Dual Platform + Business Databases)** and **PostgreSQL Row Level Security (`NOBYPASSRLS`)**.

---

## Architecture Topology

- **Vercel Project 1 — `apps/web` (Next.js 16)**:
  - Serves the Staff Admin ERP Web Portal UI.
  - Uses Next.js `/api/:path*` rewrites (`apps/web/next.config.ts`) forwarding requests server-side to `INTERNAL_API_BASE_URL` (Vercel Project 2).
  - Keeping `NEXT_PUBLIC_API_BASE_URL` empty ensures the browser uses same-origin `/api/v1/*` URLs so `__Host-staff_rt` and `__Host-csrf_token` cookies are issued directly on the Web domain.
- **Vercel Project 2 — `apps/api` (NestJS 12 on Vercel Node.js / Fluid Compute)**:
  - Compiled via `apps/api/vercel.json` (`pnpm turbo run build --filter=@retail-erp/api`) and routed via `apps/api/api/index.mjs` -> `apps/api/dist/vercel.js`.
  - Connects to Neon PgBouncer (`-pooler`) endpoints using `retail_erp_app` (`NOBYPASSRLS`), with serverless-capped pool sizes (`max: 5`, `idleTimeoutMillis: 10_000`, `allowExitOnIdle: true`).
- **Neon PostgreSQL (Dual Databases per Environment)**:
  - Create two databases (for example `duwunstar_platform` and `duwunstar` in Production, or `duwunstar_platform_uat` / `duwunstaruat` for UAT).
  - Run `infrastructure/database/scripts/bootstrap-neon-roles.sh` once per environment using direct Neon admin URLs before running Prisma migrations.
- **Object Storage (S3 / Cloudflare R2)**:
  - Vercel Functions have an ephemeral, read-only deployment filesystem. Production requires `STORAGE_DRIVER=s3` with `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (and optional `S3_ENDPOINT` for Cloudflare R2).

---

## Step 1 — Provision Neon Databases & Roles

1. In Neon, create your project and create two databases inside it (or separate branches per environment):
   - Platform DB: `duwunstar_platform`
   - Business DB: `duwunstar`
2. Copy the **direct (non-pooler)** admin connection strings (`neondb_owner`, without `-pooler` in the hostname) and run the SQL bootstrap script:

   ```bash
   export NEON_PLATFORM_ADMIN_URL="postgresql://neondb_owner:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require"
   export NEON_BUSINESS_ADMIN_URL="postgresql://neondb_owner:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require"
   export RETAIL_ERP_MIGRATOR_PASSWORD="<strong-random-password>"
   export RETAIL_ERP_APP_PASSWORD="<strong-random-password>"

   bash infrastructure/database/scripts/bootstrap-neon-roles.sh
   ```

   **Why this script is mandatory on Neon:** Roles created through the Neon Console belong to `neon_superuser` (which inherits `BYPASSRLS` and silently bypasses every tenant isolation RLS policy). This script creates `retail_erp_app` with `NOBYPASSRLS` and sets `timezone = 'UTC'` on both roles so PgBouncer (`-pooler`) sessions run in UTC without startup `options`.

3. Build the two **direct** migrator URLs (`retail_erp_migrator`, no `-pooler`) and deploy Prisma migrations from CI or your operator shell:

   ```bash
   export PLATFORM_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require"
   export BUSINESS_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require"

   pnpm --filter @retail-erp/api run prisma:migrate:platform
   pnpm --filter @retail-erp/api run prisma:migrate:business
   ```

4. Register the `duwunstar` database routing key (`db_key = 'duwunstar'`) and initial owner account via controlled seeding (`NODE_ENV=production`, `SEED_PROFILE=prod`) using explicit `SEED_ADMIN_PASSWORD` and `SEED_SUPERADMIN_TOTP_SECRET`, or run the existing tenant verification suite against Neon using `retail_erp_app`.

---

## Step 2 — Create the Vercel API Project (`apps/api`)

1. In Vercel, import the `retail-erp` repository and set **Root Directory** to `apps/api`.
2. Vercel automatically reads `apps/api/vercel.json`:
   - Install command: `cd ../.. && pnpm install --frozen-lockfile`
   - Build command: `cd ../.. && pnpm turbo run build --filter=@retail-erp/api`
   - Serverless entrypoint: `api/index.mjs` (bundling `dist/**`)
3. Set **Node.js Version** to `22.x` in Project Settings and enable **Fluid Compute** (recommended for warm NestJS DI container reuse and low-latency PgBouncer connection pooling).
4. Configure Environment Variables from `.env.vercel.example` Section 1 (`PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_DUWUNSTAR` must use `retail_erp_app` with the `-pooler` Neon hostname). **Do not** add `PLATFORM_DIRECT_DATABASE_URL` or `BUSINESS_DIRECT_DATABASE_URL` to Vercel runtime environment variables.
5. Deploy and verify:
   - `GET https://<api-domain>/api/v1/health` returns `200 OK`.
   - `GET https://<api-domain>/api/v1/health/ready` verifies both Platform and Business Neon DB connectivity.

---

## Step 3 — Create the Vercel Web Project (`apps/web`)

1. Import the same `retail-erp` repository as a second Vercel project and set **Root Directory** to `apps/web`.
2. Vercel reads `apps/web/vercel.json` (`framework: "nextjs"`).
3. Configure Environment Variables from `.env.vercel.example` Section 2:
   - `NEXT_PUBLIC_API_BASE_URL` = empty string `""`
   - `INTERNAL_API_BASE_URL` = `https://<your-vercel-api-domain>`
   - `NEXT_PUBLIC_STORAGE_ORIGIN` = your S3/R2 public or presigned origin (for CSP `img-src`)
4. Make sure `CORS_ORIGIN` on the Vercel API Project exactly matches `https://<your-vercel-web-domain>`.
5. Deploy and verify Staff login (`Domain Code` + Email + Password), `/api/v1/*` cookie issuance (`__Host-staff_rt`, `__Host-csrf_token`), and file/image attachment presigning.

---

## Important Production Notes

- **Distributed Rate Limiting**: The in-process NestJS `ThrottlerModule` resets per serverless isolate. Configure `REDIS_URL` (e.g. Upstash Redis) when multi-instance distributed rate limiting is required.
- **Database Migrations**: Never run `prisma migrate deploy` from Vercel `buildCommand` with `retail_erp_app`; always run schema migrations in a dedicated CI job or operator step using `retail_erp_migrator` direct URLs before or during rollout.
- **Tenant Isolation Verification**: Never grant `neon_superuser` or `BYPASSRLS` to `retail_erp_app`. Verify `pg_roles` (`rolbypassrls = false`) after every Neon branch clone or role restore.
