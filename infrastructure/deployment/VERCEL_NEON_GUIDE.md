# Hosting Duwun Star Retail ERP on Vercel + Neon PostgreSQL

This guide covers deploying the **Staff Admin ERP Web Portal (`apps/web`)** and **NestJS REST API (`apps/api`)** as two Vercel projects within this monorepo, backed by **Neon PostgreSQL** while preserving **ADR-0012 (Dual Platform + Business Databases)** and **PostgreSQL Row Level Security (`NOBYPASSRLS`)**.

---

## Architecture Topology

- **Vercel Project 1 — `apps/web` (Next.js 16)**:
  - Serves the Staff Admin ERP Web Portal UI.
  - Uses Next.js `/api/:path*` rewrites (`apps/web/next.config.ts`) forwarding requests server-side to `INTERNAL_API_BASE_URL` (Vercel Project 2).
  - Setting `NEXT_PUBLIC_API_BASE_URL=/` (Vercel Dashboard does not accept an empty string `""`) marks same-origin mode explicitly in `apps/web/next.config.ts` (keeping `http://localhost:4000` out of CSP `connect-src`) and normalizes to `""` in `apps/web/src/lib/api.ts`, so `__Host-staff_rt` and `__Host-csrf_token` cookies are issued directly on the Web domain.
- **Vercel Project 2 — `apps/api` (NestJS 12 on Vercel Node.js / Fluid Compute)**:
  - Built via `apps/api/vercel.json` (`framework: null`, `pnpm turbo run build --filter=@retail-erp/api...`, `outputDirectory: "public"` containing only a generated `robots.txt` so `dist/**` is never exposed as static files) and routed via `apps/api/api/index.mjs` -> `apps/api/dist/vercel.js`.
  - Connects to Neon PgBouncer (`-pooler`) endpoints using `retail_erp_app` (`NOBYPASSRLS`), with serverless-capped pool sizes (`max: 5`, `idleTimeoutMillis: 10_000`, `allowExitOnIdle: true`).
- **Neon PostgreSQL (Dual Databases per Environment)**:
  - Create two databases (for example `duwunstar_platform` and `duwunstar` in Production, or `duwunstar_platform_uat` / `duwunstaruat` for UAT).
  - Run `infrastructure/database/scripts/bootstrap-neon-roles.sh` once per environment using direct Neon admin URLs before running Prisma migrations.
- **Object Storage (Optional S3 / Cloudflare R2)**:
  - Vercel Functions have an ephemeral, read-only deployment filesystem. Object storage is **optional** at startup: when `STORAGE_DRIVER` and all `S3_*` variables are omitted in `staging`/`production`, the API defaults to `STORAGE_DRIVER=disabled` (file/image attachment endpoints return a clean disabled error without blocking API boot).
  - When enabling attachments later, configure `STORAGE_DRIVER=s3` with `S3_BUCKET`, `S3_REGION`, `S3_ACCESS_KEY`, `S3_SECRET_KEY` (and optional `S3_ENDPOINT` for Cloudflare R2) on the API project, plus `NEXT_PUBLIC_STORAGE_ORIGIN` on the Web project.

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

3. Build the two **direct** migrator URLs (`retail_erp_migrator`, no `-pooler`) and deploy Prisma migrations from GitHub Actions (`cd-production.yml`) or your operator shell:

   ```bash
   export PLATFORM_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar_platform?sslmode=require"
   export BUSINESS_DIRECT_DATABASE_URL="postgresql://retail_erp_migrator:...@ep-xxxx.ap-southeast-1.aws.neon.tech/duwunstar?sslmode=require"

   pnpm --filter @retail-erp/api run prisma:migrate:platform
   pnpm --filter @retail-erp/api run prisma:migrate:business
   ```

4. Register the `duwunstar` database routing key (`db_key = 'duwunstar'`) and initial owner account via controlled seeding (`NODE_ENV=production`, `SEED_PROFILE=prod`) using explicit `SEED_ADMIN_PASSWORD`, `SEED_SUPERADMIN_TOTP_SECRET`, and `MFA_ENCRYPTION_KEY`, or run the existing tenant verification suite against Neon using `retail_erp_app`.

---

## Step 2 — Create the Vercel API Project (`apps/api`)

1. In Vercel, import the `retail-erp` repository and set **Root Directory** to `apps/api`.
2. Vercel automatically reads `apps/api/vercel.json`:
   - Framework override: `null`
   - Install command: `cd ../.. && pnpm install --frozen-lockfile`
   - Build command: `cd ../.. && pnpm turbo run build --filter=@retail-erp/api... && mkdir -p apps/api/public && printf 'User-agent: *\nDisallow: /\n' > apps/api/public/robots.txt`
   - Output directory: `public` (prevents `STATIC_BUILD_NO_OUT_DIR` while keeping `dist/**` private)
   - Serverless entrypoint: `api/index.mjs` (bundling `dist/**`, `maxDuration: 30`)
3. In **Project Settings -> Build and Deployment**:
   - Pin **Node.js Version** to **`22.x`** (new Vercel projects default to `26.x` because `package.json` specifies `engines.node >= 22.12.0`; pinning `22.x` keeps Vercel runtime aligned with CI, `@node-rs/argon2`, and Prisma 7).
   - Confirm **Fluid Compute** is enabled (default on new projects; enables warm NestJS DI container reuse and low-latency PgBouncer connection pooling).
   - Set **Functions Region** near your Neon database region (for example Singapore `sin1` if Neon runs in `ap-southeast-1`).
4. Configure Runtime Environment Variables from `.env.vercel.example` Section 1 (`NODE_ENV=production`, `PLATFORM_DATABASE_URL`, `DEFAULT_BUSINESS_DB_KEY`, `BUSINESS_DB_URL_DUWUNSTAR`, `CORS_ORIGIN`, `TRUST_PROXY_HOPS=1`, `COOKIE_SECURE=true`, `JWT_ACCESS_SECRET`, `MFA_ENCRYPTION_KEY`):
   - `PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_DUWUNSTAR` must use `retail_erp_app` with the `-pooler` Neon hostname and `?sslmode=require`.
   - **Never** add `PLATFORM_DIRECT_DATABASE_URL` or `BUSINESS_DIRECT_DATABASE_URL` to Vercel runtime environment variables.
   - Omit `STORAGE_DRIVER` and `S3_*` until S3/R2 storage is provisioned (defaults cleanly to `STORAGE_DRIVER=disabled`).
5. **Deployment Protection (`ssoProtection`) Note for APIs**:
   - Vercel enables Vercel Authentication (`all_except_custom_domains`) on `*.vercel.app` URLs by default.
   - Next.js server-to-server `/api/:path*` rewrites from `apps/web` and requests from the Flutter Customer Mobile App will receive HTTP `401`/`403` against a protected `*.vercel.app` backend domain unless you either attach a **custom domain** (recommended for Production) or disable Production Deployment Protection on the API project.
6. Deploy and verify:
   - `GET https://<api-domain>/api/v1/health` returns `200 OK` (`{"status":"ok",...}`).
   - `GET https://<api-domain>/api/v1/health/ready` returns `200 OK` (verifies both Platform and Business Neon DB connectivity).

---

## Step 3 — Create the Vercel Web Project (`apps/web`)

1. Import the same `retail-erp` repository as a second Vercel project and set **Root Directory** to `apps/web`.
2. Vercel reads `apps/web/vercel.json` (`framework: "nextjs"`, `buildCommand: "cd ../.. && pnpm turbo run build '--filter=@retail-erp/web^...' && pnpm --filter @retail-erp/web build"`). Building workspace dependencies via Turborepo and running `next build` directly ensures Turborepo strict environment mode never strips `INTERNAL_API_BASE_URL` before Next.js compiles `/api/:path*` rewrites.
3. In **Project Settings -> Build and Deployment**, pin **Node.js Version** to **`22.x`** to match CI and the API project.
4. Configure Environment Variables from `.env.vercel.example` Section 2 (never add backend DB or JWT secrets to the Web project):
   - `NEXT_PUBLIC_API_BASE_URL` = `/` (required instead of leaving unset or empty string `""` so `apps/web/next.config.ts` omits `http://localhost:4000` from CSP `connect-src`)
   - `INTERNAL_API_BASE_URL` = `https://<your-vercel-api-domain>` (no trailing slash)
   - `NEXT_PUBLIC_STORAGE_ORIGIN` = _(optional; set only when enabling `STORAGE_DRIVER=s3` so CSP `img-src` allows presigned S3/R2 URLs)_
5. Make sure `CORS_ORIGIN` on the Vercel API Project exactly matches `https://<your-vercel-web-domain>` (no trailing slash).
6. Deploy and verify Staff login (`Domain Code` + Email + Password), `/api/v1/*` cookie issuance (`__Host-staff_rt`, `__Host-csrf_token`), and `GET https://<web-domain>/api/v1/health` proxy routing.

---

## Step 4 — GitHub Actions CI/CD Setup (Neon Migrations + Vercel)

### Workflow Overview

| Workflow                              | Trigger                                                                  | Purpose                                                                                                                                                                                                                                                                                                                                             |
| :------------------------------------ | :----------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `.github/workflows/ci-api.yml`        | Push (`main`), PR, manual                                                | Prisma 7 dual-schema validation/generation, workspace + API build, Vercel config/entrypoint verification, Postgres 16 dual-DB migrations + seed, typecheck, lint, formatting, unit tests, and `NOBYPASSRLS` RLS integration tests                                                                                                                   |
| `.github/workflows/ci-web.yml`        | Push (`main`), PR, manual                                                | Design-token sync, Web i18n literal check, `apps/web/vercel.json` check, Next.js build (`NEXT_PUBLIC_API_BASE_URL=/`), typecheck, lint, formatting, and unit tests                                                                                                                                                                                  |
| `.github/workflows/ci-mobile.yml`     | Push (`main`), PR, manual                                                | Flutter Web prohibition check, `dart format`, `flutter analyze`, and `flutter test`                                                                                                                                                                                                                                                                 |
| `.github/workflows/security.yml`      | Push (`main`), PR, weekly cron, manual                                   | Tracked `.env` secret check (allows `.env.example` and `.env.*.example` templates), private key scan, Vercel CLI `--token` prohibition check, and `pnpm audit --audit-level=high`                                                                                                                                                                   |
| `.github/workflows/cd-production.yml` | Manual (`workflow_dispatch` on `main`)                                   | Gated by GitHub `environment: production` approval. Runs Neon `prisma:migrate:deploy` with `retail_erp_migrator` direct URLs first, stages `--prebuilt` API deploy (`--skip-domain`), verifies `/api/v1/health` & `/api/v1/health/ready`, promotes API, then stages `--prebuilt` Web deploy, verifies `/login` & `/api/v1/health`, and promotes Web |
| `.github/workflows/cd-preview.yml`    | Manual (`workflow_dispatch`) or PR when `ENABLE_GHA_VERCEL_PREVIEW=true` | Builds & deploys `--prebuilt` Vercel Preview deployments for API and Web without touching Production DB migrator secrets, upserting a single PR comment with both preview URLs                                                                                                                                                                      |

All CD workflows pin Vercel CLI to an exact version (`vercel@68.2.0`, supporting both Node `22.x` and `26.x` `--prebuilt` builds), pass `VERCEL_TOKEN` exclusively via `env:` (never `--token`), use `--yes` for non-interactive runs, and execute `vercel pull` / `vercel build` / `vercel deploy --prebuilt` from the monorepo root so Vercel respects each project's configured Root Directory (`apps/api` and `apps/web`).

### 1. Configure GitHub Environment Approval Gate (`production`)

Per `AGENTS.md` Rule 7, Production database migrations and rollouts require explicit Project Owner approval:

1. In GitHub, open **Settings -> Environments -> New environment** and name it **`production`**.
2. Enable **Required reviewers** and add the Project Owner.
3. Under **Deployment branches and tags**, select **Selected branches and tags** and restrict deployments to **`main`**.
4. Add the Neon migrator secrets strictly inside this **`production`** environment (never as repository-wide secrets, and never in Vercel):
   - `PLATFORM_DIRECT_DATABASE_URL`
   - `BUSINESS_DIRECT_DATABASE_URL`

Because `deploy-api-production` and `deploy-web-production` depend on `migrate-neon-production` (`environment: production`) without attaching `environment: production` themselves, the Project Owner approves **once** per release while Neon migrator secrets remain physically inaccessible to the Vercel build/deploy jobs and to all PR workflows.

### 2. Required GitHub Secrets & Variables

Retrieve `VERCEL_ORG_ID` (Team ID, `team_...`) and each `VERCEL_*_PROJECT_ID` (`prj_...`) from **Vercel Dashboard -> Project Settings -> General** (or `.vercel/project.json`). Create a scoped Vercel token in **Vercel Account Settings -> Tokens**.

| Name                                  | GitHub Scope                      | Required             | Description                                                                                                                                                           |
| :------------------------------------ | :-------------------------------- | :------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `PLATFORM_DIRECT_DATABASE_URL`        | Environment Secret (`production`) | Yes (for migrations) | Direct unpooled Neon URL (`retail_erp_migrator`, **no `-pooler`**) targeting `duwunstar_platform`                                                                     |
| `BUSINESS_DIRECT_DATABASE_URL`        | Environment Secret (`production`) | Yes (for migrations) | Direct unpooled Neon URL (`retail_erp_migrator`, **no `-pooler`**) targeting `duwunstar`                                                                              |
| `VERCEL_TOKEN`                        | Repository Secret                 | Yes (for CD)         | Vercel API token read via `env:` only (never passed as `--token`)                                                                                                     |
| `VERCEL_ORG_ID`                       | Repository Secret                 | Yes (for CD)         | Vercel Team/Org ID (`team_...`)                                                                                                                                       |
| `VERCEL_API_PROJECT_ID`               | Repository Secret                 | Yes (for CD)         | Vercel Project ID (`prj_...`) for `apps/api`                                                                                                                          |
| `VERCEL_WEB_PROJECT_ID`               | Repository Secret                 | Yes (for CD)         | Vercel Project ID (`prj_...`) for `apps/web`                                                                                                                          |
| `VERCEL_API_AUTOMATION_BYPASS_SECRET` | Repository Secret                 | Optional             | Vercel **Protection Bypass for Automation** secret for the API project (required for `--skip-domain` `*.vercel.app` smoke checks if Deployment Protection is enabled) |
| `VERCEL_WEB_AUTOMATION_BYPASS_SECRET` | Repository Secret                 | Optional             | Vercel **Protection Bypass for Automation** secret for the Web project (required for `--skip-domain` `*.vercel.app` smoke checks if Deployment Protection is enabled) |
| `PRODUCTION_API_URL`                  | Repository Variable               | Optional             | Live Production API origin (e.g. `https://api.example.com`) verified post-promotion                                                                                   |
| `PRODUCTION_WEB_URL`                  | Repository Variable               | Optional             | Live Production Web origin (e.g. `https://erp.example.com`) verified post-promotion                                                                                   |
| `ENABLE_GHA_VERCEL_PREVIEW`           | Repository Variable               | Optional (`false`)   | Set to `true` **only** if switching PR Preview deploys from Vercel Git integration to `cd-preview.yml`                                                                |

### 3. Avoiding Duplicate Deployments (Vercel Git Integration vs GitHub Actions)

If Vercel's native GitHub integration and GitHub Actions both deploy on the same Git event, every commit deploys twice. Choose **one** of these non-overlapping modes:

- **Mode A — Hybrid (Recommended Default)**:
  1. Leave `ENABLE_GHA_VERCEL_PREVIEW` unset (`false`) so **Vercel Git integration** handles PR Previews automatically (`cd-preview.yml` stays dormant on PRs unless triggered manually via `workflow_dispatch`).
  2. Once GitHub Secrets and the `production` environment are configured, disable automatic Production deploys on `main` in Vercel so `cd-production.yml` is the single gated path to Production (guaranteeing owner approval + Neon migrations before API/Web rollout). Either:
     - Add `"git": { "deploymentEnabled": { "main": false } }` to both `apps/api/vercel.json` and `apps/web/vercel.json`, **or**
     - Configure **Vercel Project Settings -> Git -> Ignored Build Step** to skip `main` (`[ "$VERCEL_GIT_COMMIT_REF" = "main" ] && exit 0 || exit 1`).
- **Mode B — 100% GitHub Actions CLI (`--prebuilt`)**:
  1. Add `"git": { "deploymentEnabled": false }` to both `apps/api/vercel.json` and `apps/web/vercel.json` (disables all automatic Vercel Git deploys for PRs and `main`).
  2. Set GitHub Repository Variable `ENABLE_GHA_VERCEL_PREVIEW=true`.
  3. PRs deploy via `cd-preview.yml` (posting a single updated PR comment), and Production deploys via `cd-production.yml`.

---

## Important Production Notes

- **Distributed Rate Limiting**: The in-process NestJS `ThrottlerModule` resets per serverless isolate. Configure `REDIS_URL` (e.g. Upstash Redis) when multi-instance distributed rate limiting is required.
- **Database Migrations**: Never run `prisma migrate deploy` from Vercel `buildCommand` with `retail_erp_app`; always run schema migrations in the gated `migrate-neon-production` GitHub Actions job (or an approved operator shell) using `retail_erp_migrator` direct URLs before rollout.
- **Tenant Isolation Verification**: Never grant `neon_superuser` or `BYPASSRLS` to `retail_erp_app`. Verify `pg_roles` (`rolbypassrls = false`) after every Neon branch clone or role restore.
