# Team Local Reset & Dual-DB Upgrade Prompt

Share or paste the prompt below directly into your AI coding agent (Antigravity, Cursor, Claude Code, etc.) after pulling the latest `main` branch to remove legacy single-DB artifacts and initialize the new **Separate Platform DB + Business DB** local environment.

---

## Copy-Paste Agent Prompt

```markdown
# Local Reset & Upgrade Prompt — Duwun Star Retail ERP (Dual-DB Architecture)

We just pulled the latest `main` branch of **Duwun Star Retail ERP**, which upgrades the project from the old single-database setup (`retail_erp_dev`) to the **Separate Platform DB + Business DB architecture (`ADR-0012`–`ADR-0015`)**.

Please reset and initialize my local development environment end-to-end by following these exact steps safely (local machine only — never connect to remote UAT or Production servers):

## 1. Inspect Local Running Processes & PostgreSQL Mode

1. Stop any running local NestJS (`:4000`) or Next.js (`:3000`) dev servers for this repo.
2. Detect whether my machine is running PostgreSQL via **Docker Compose** (`retail-erp-postgres-dev` / `infrastructure/docker/docker-compose.dev.yml`) or **local native PostgreSQL** (Homebrew / system `psql` on `localhost:5432`).

## 2. Clean Stale Env Files, Generated Clients & Build Caches

1. If an old `.env` exists at the repository root, back it up to `.env.bak` (do not commit `.env*`), then copy `.env.example` to `.env`.
2. Generate two fresh random 32-byte hex values (`openssl rand -hex 32`) and set `JWT_ACCESS_SECRET` and `MFA_ENCRYPTION_KEY` in `.env` (do not print secret values in chat). Verify `.env` points to:
   - `PLATFORM_DATABASE_URL` / `PLATFORM_DIRECT_DATABASE_URL` -> `duwunstar_platform_dev`
   - `PLATFORM_SHADOW_DATABASE_URL` -> `duwunstar_platform_dev_shadow`
   - `DEFAULT_BUSINESS_DB_KEY=duwunstar`
   - `BUSINESS_DB_URL_DUWUNSTAR` / `BUSINESS_DIRECT_DATABASE_URL` -> `duwunstardev`
   - `BUSINESS_SHADOW_DATABASE_URL` -> `duwunstardev_shadow`
3. Remove any stale legacy files from the old single-DB architecture if present:
   - Old single-client directory `apps/api/src/generated/prisma` (the new setup generates `prisma-platform` and `prisma-business`)
   - Stale `.next` cache (`apps/web/.next`) and `dist` / `*.tsbuildinfo` build caches (`corepack pnpm -r clean`).

## 3. Delete Old Local Databases & Provision Fresh Dual Databases

- **If using Docker Compose**:
  1. Run `docker compose -f infrastructure/docker/docker-compose.dev.yml down -v` to delete the old `retail_erp_dev` / `retail_erp_shadow` volume cleanly.
  2. Run `docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres` and wait until `pg_isready` is healthy (this automatically runs `infrastructure/database/init/01-init-roles-and-schemas.sh`).
- **If using local native / Homebrew PostgreSQL**:
  1. Terminate active local connections and drop legacy local databases (`DROP DATABASE IF EXISTS` for `retail_erp_dev`, `retail_erp_shadow`, `retail_erp_test`, plus existing local `duwunstar_platform_dev`, `duwunstar_platform_dev_shadow`, `duwunstardev`, `duwunstardev_shadow` if present so we start 100% clean).
  2. Run the bootstrap script to create `retail_erp_migrator`, `retail_erp_app` (`NOBYPASSRLS`), schemas, and fresh DEV + shadow databases:
     PGUSER=$(whoami) PLATFORM_POSTGRES_DB=duwunstar_platform_dev BUSINESS_POSTGRES_DB=duwunstardev CREATE_SHADOW_DB=true \
     bash infrastructure/database/init/01-init-roles-and-schemas.sh
     _(Use `PGUSER=postgres` if local PostgreSQL uses the `postgres` superuser role.)_

## 4. Install Dependencies, Generate Prisma Clients, Migrate & Seed DEV Data

Run these commands in order from the repository root (use `corepack pnpm` if `pnpm` is not directly on `PATH`):

- `corepack pnpm install`
- `corepack pnpm --filter @retail-erp/api prisma:generate`
- `corepack pnpm --filter @retail-erp/api prisma:migrate:deploy`
- `SEED_PROFILE=dev corepack pnpm --filter @retail-erp/api prisma:seed`
- `corepack pnpm -r build`

_(If Flutter is installed on this machine, also run `flutter pub get` inside `apps/mobile` and confirm `apps/mobile/lib/features/staff` does not exist.)_

## 5. Verify & Start Local Dev Servers

1. Run `corepack pnpm --filter @retail-erp/api prisma:validate` and `corepack pnpm -r typecheck` to confirm zero type or contract mismatches.
2. Start the backend API (`:4000`) and Next.js Staff Web Portal (`:3000`), then verify:
   - `GET http://localhost:4000/api/v1/health/ready` returns `200` (`status: "ok"`)
   - `GET http://localhost:3000/login` returns `200`
3. Give me a short summary confirming:
   - Which old databases/files were removed
   - That `duwunstar_platform_dev` and `duwunstardev` are migrated and seeded with demo data
   - Local login details ready for testing:
     - **Web Staff ERP (`http://localhost:3000/login`)**: Domain Code `DUWUNSTAR`, Email `admin@duwunstar.com` (or `owner@duwun-star.local`), Password `DevAdmin#2026!`
     - **Flutter Customer Mobile (`apps/mobile`, `--dart-define=TENANT_CODE=DUWUNSTAR`)**: Phone `09400000001`, Passcode `246810`
```

---

## Companion Guides

- Full Duwun Star catalog, multi-UOM & realistic dev demo data setup: [DUWUNSTAR_DEV_DATA_SETUP.md](./DUWUNSTAR_DEV_DATA_SETUP.md)
- Manual step-by-step setup & troubleshooting: [LOCAL_RUNNING_GUIDE.md](./LOCAL_RUNNING_GUIDE.md)
- Seeded local DEV accounts & login flows: [LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md](./LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md)
- Database bootstrap script: [01-init-roles-and-schemas.sh](../../infrastructure/database/init/01-init-roles-and-schemas.sh)
