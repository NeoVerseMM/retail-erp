# Database Infrastructure (`infrastructure/database`)

## Environment Isolation (Shared-Database Multi-Tenancy)

| Environment | Database Name        | Network / Credential Isolation                                              |
| :---------- | :------------------- | :-------------------------------------------------------------------------- |
| Development | `retail_erp_dev`     | Local Docker Compose or Homebrew PostgreSQL; synthetic test data only       |
| Staging     | `retail_erp_staging` | Isolated cloud PostgreSQL instance; separate secrets & IAM boundary         |
| Production  | `retail_erp_prod`    | Isolated cloud PostgreSQL instance; strict human-approved migrations & PITR |

Dedicated customer databases and database-per-tenant setups are **prohibited**.

## Local Development Options

### Option A — Docker Compose (Recommended)

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres
```

The Compose entrypoint automatically executes `infrastructure/database/init/01-init-roles-and-schemas.sh`, creating `retail_erp_migrator`, `retail_erp_app` (`NOBYPASSRLS`), `platform` & `business` schemas, and `retail_erp_shadow` (for `prisma migrate dev`).

### Option B — Native Homebrew PostgreSQL (Local Workstation Fallback)

If Docker is unavailable locally (e.g., Homebrew PostgreSQL 15+ installed):

```bash
brew services start postgresql@15
createdb retail_erp_dev
PGDATABASE=retail_erp_dev bash infrastructure/database/init/01-init-roles-and-schemas.sh
```

## Backup & Recovery Strategy

- **Production**: Automated daily snapshots + continuous WAL archiving (Point-in-Time Recovery with RPO <= 5 minutes, RTO <= 30 minutes).
- **Restore Drills**: Quarterly automated restore verification into an ephemeral isolated verification database (never into `retail_erp_dev` or `retail_erp_staging` directly).
- **Pre-Migration Gate**: Always take an on-demand snapshot before running production schema migrations.
