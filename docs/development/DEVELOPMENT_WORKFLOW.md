# Development Workflow — Retail ERP SaaS

## 1. Prerequisites

| Tool           | Required Version                                                 | Notes                                              |
| :------------- | :--------------------------------------------------------------- | :------------------------------------------------- |
| Node.js        | `>= 22.12.0` (`22.20.0` verified)                                | Native ESM + NestJS 12 support                     |
| pnpm           | `10.34.9`                                                        | Run via `npx -y pnpm@10.34.9` or `corepack enable` |
| PostgreSQL     | `15+` or `16` (`postgres:16-alpine` or Homebrew `postgresql@15`) | Separate `retail_erp_dev` database                 |
| Docker         | Optional (recommended for Compose parity)                        | Use local PostgreSQL fallback if Docker is absent  |
| Flutter / Dart | `3.50.1` / `3.14.0` (for `apps/mobile` only)                     | Independent from `pnpm` and Turborepo              |

---

## 2. Local Environment Setup

For full local startup instructions (backend, web, mobile, and seeded test accounts), see [LOCAL_RUNNING_GUIDE.md](./LOCAL_RUNNING_GUIDE.md).

```bash
# 1. Install JS/TS workspace dependencies
npx -y pnpm@10.34.9 install

# 2. Create local environment file (never commit .env)
cp .env.example .env

# 3. Provision local PostgreSQL (`retail_erp_dev` + roles + schemas)
# Option A (Docker):
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres
# Option B (Homebrew PostgreSQL on macOS):
# createdb retail_erp_dev
# PGHOST=localhost PGUSER=postgres PGDATABASE=retail_erp_dev bash infrastructure/database/init/01-init-roles-and-schemas.sh
```

---

## 3. Daily Verification Commands

```bash
# Workspace-wide checks orchestrated by Turborepo
npx -y pnpm@10.34.9 run typecheck
npx -y pnpm@10.34.9 run lint
npx -y pnpm@10.34.9 run test
npx -y pnpm@10.34.9 run build
npx -y pnpm@10.34.9 run format:check

# Prisma 7 validation (apps/api)
npx -y pnpm@10.34.9 --filter @retail-erp/api exec prisma validate

# Mobile checks (once apps/mobile is initialized)
cd apps/mobile && flutter analyze && flutter test
```

---

## 4. Database & OpenAPI Contract Workflows

### Prisma 7 Migration Workflow

1. Inspect `apps/api/prisma/schema.prisma` and `docs/database/DATABASE_DESIGN.md`.
2. Run `prisma migrate dev --create-only --name <change>` using `DIRECT_DATABASE_URL` (`retail_erp_migrator`).
3. Add composite foreign keys, `CHECK` constraints, and `FORCE ROW LEVEL SECURITY` SQL statements into the generated `migration.sql`.
4. Apply against `retail_erp_dev` only, update `docs/database/*`, and run cross-tenant RLS tests via `retail_erp_app`.

### OpenAPI Synchronization

1. Decorate NestJS controllers and DTOs with `@nestjs/swagger`.
2. Export `packages/api-contracts/openapi/openapi.v1.yaml`.
3. Regenerate TS contracts (`pnpm --filter @retail-erp/api-contracts generate:types`) and verify `@retail-erp/api-client` and `apps/web` build cleanly.

---

## 5. Git Branching, Commits & Multi-Agent Protocol

- **Branches**: `feat/<scope>`, `fix/<scope>`, `docs/<scope>`, `chore/<scope>` off `main`.
- **Commits**: Conventional Commits (`feat(invoices): add historical migration endpoint`).
- **PR Gate**: Every PR completes `.github/pull_request_template.md`, passes `ci-api.yml`, `ci-web.yml`, `security.yml` (and `ci-mobile.yml` if mobile changed), and receives Main Agent + Security/QA review where required.
- **Multi-Agent Coordination**: Read `AGENTS.md` and `.agents/README.md` before delegating or editing; never touch another active agent's owned files without worktree isolation.
