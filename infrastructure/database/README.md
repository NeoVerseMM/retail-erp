# Database Infrastructure (`infrastructure/database`)

## Environment & Database Separation (`ADR-0012`)

Duwun Star Retail ERP physically isolates **Platform** and **Business** databases across all environments:

| Environment     | Platform Database        | Business Database | Isolation & Credentials Boundary                                                 |
| :-------------- | :----------------------- | :---------------- | :------------------------------------------------------------------------------- |
| **Development** | `duwunstar_platform_dev` | `duwunstardev`    | Local Docker Compose or Homebrew PostgreSQL; synthetic dev data only             |
| **UAT**         | `duwunstar_platform_uat` | `duwunstaruat`    | Isolated UAT instance; anonymized/test data; pre-prod migration validation       |
| **Production**  | `duwunstar_platform`     | `duwunstar`       | Isolated Production instance; PITR backups; strict owner approval for migrations |

Future SaaS shops receive dedicated Business Databases routed dynamically via backend-controlled `platform.tenant_databases.db_key` aliases (`BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY>`).

## Local Development Setup

### Option A — Docker Compose (Recommended)

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres
```

The Compose entrypoint executes `infrastructure/database/init/01-init-roles-and-schemas.sh`, creating:

- Roles `retail_erp_migrator` and `retail_erp_app` (`NOSUPERUSER`, `NOBYPASSRLS`)
- `duwunstar_platform_dev` + `duwunstar_platform_dev_shadow` (schema `platform`)
- `duwunstardev` + `duwunstardev_shadow` (schema `business`)

### Option B — Native Homebrew PostgreSQL (Local Workstation)

```bash
brew services start postgresql@15
PGUSER=$(whoami) bash infrastructure/database/init/01-init-roles-and-schemas.sh
```

### Migrating Existing Single-DB Data (`retail_erp_dev` -> Dual DB)

If you have existing data in `retail_erp_dev`:

```bash
PGUSER=$(whoami) bash infrastructure/database/init/01-init-roles-and-schemas.sh
PGUSER=$(whoami) bash infrastructure/database/scripts/migrate-single-to-dual-db.sh
```

## Backup & Recovery Strategy

- **Production**: Coordinated daily encrypted snapshots + continuous WAL archiving (targeting RPO `<= 5 minutes`, RTO `<= 30 minutes`) across **both** `duwunstar_platform` and `duwunstar` (and each future shop Business DB).
- **Restore Drills**: Rehearse coordinated restore of `duwunstar_platform` + `duwunstar` into an isolated verification instance before Production cutover and on a recurring schedule thereafter (never directly into `duwunstar*` dev/UAT/prod instances). Record verified evidence when executed.
- **Pre-Migration Gate**: Always take coordinated snapshots of Platform and Business DBs at a compatible recovery point before running production migrations.

See [infrastructure/deployment/README.md](../deployment/README.md) for the full ordered recovery sequence and release readiness checklist.
