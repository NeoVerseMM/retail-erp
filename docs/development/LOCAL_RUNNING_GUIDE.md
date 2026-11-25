# Local Services & Testing Guide — Retail ERP SaaS

Use this guide to provision local infrastructure, migrate and seed the **six isolated environment databases** (`duwunstar_platform_dev` + `duwunstardev`, `duwunstar_platform_uat` + `duwunstaruat`, `duwunstar_platform` + `duwunstar` per `ADR-0012`), run the **NestJS Backend API**, **Next.js Staff Admin Web Portal**, and **Flutter Customer Mobile App**, and verify all test suites locally.

> [!IMPORTANT]
> Never point local development or UAT processes at `duwunstar_platform` / `duwunstar` (`PROD`), and never commit `.env` files to Git.

---

## 1. Prerequisites & Verified Versions

| Layer              | Requirement         | Notes                                                                                                                                                |
| :----------------- | :------------------ | :--------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**        | `>= 22.12.0`        | Required for native ESM & NestJS 12                                                                                                                  |
| **pnpm**           | `10.34.9`           | Run via `corepack pnpm ...` or `npx -y pnpm@10.34.9 ...` (if `pnpm` is not directly on `PATH`)                                                       |
| **PostgreSQL**     | `15+` or `16`       | Dedicated Platform + Business DBs per env (`duwunstar_platform_dev`/`duwunstardev`, etc.) + `retail_erp_app` (`NOBYPASSRLS`) & `retail_erp_migrator` |
| **Docker**         | Optional            | Recommended via [docker-compose.dev.yml](../../infrastructure/docker/docker-compose.dev.yml); Homebrew PostgreSQL works directly on macOS            |
| **Flutter / Dart** | `3.50.1` / `3.14.0` | Needed only for `apps/mobile` Customer Portal (iOS & Android; **no Flutter Web**)                                                                    |

---

## 2. First-Time Local Setup

### 2.1 Install Monorepo Dependencies & Environment Variables

```bash
cd /path/to/retail-erp

# Install JS/TS workspace dependencies
corepack pnpm install

# Create local .env from template (never commit .env)
cp .env.example .env
```

Environment templates exist for all 3 environments (never commit filled files):

- `.env.example` (Development: `duwunstar_platform_dev` + `duwunstardev`)
- `.env.uat.example` (UAT: `duwunstar_platform_uat` + `duwunstaruat`)
- `.env.production.example` (Production: `duwunstar_platform` + `duwunstar`)

Generate strong local secrets for `JWT_ACCESS_SECRET` and `MFA_ENCRYPTION_KEY`:

```bash
openssl rand -hex 32
openssl rand -hex 32
```

Ensure `.env` includes matching local dual-DB URLs:

- `PLATFORM_DATABASE_URL=postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstar_platform_dev`
- `PLATFORM_DIRECT_DATABASE_URL=postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_platform_dev`
- `PLATFORM_SHADOW_DATABASE_URL=postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstar_platform_dev_shadow`
- `DEFAULT_BUSINESS_DB_KEY=duwunstar`
- `BUSINESS_DB_URL_DUWUNSTAR=postgresql://retail_erp_app:app_dev_only@localhost:5432/duwunstardev`
- `BUSINESS_DIRECT_DATABASE_URL=postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstardev`
- `BUSINESS_SHADOW_DATABASE_URL=postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/duwunstardev_shadow`
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`
- `CORS_ORIGIN=http://localhost:3000`

### 2.2 Provision PostgreSQL (Dual DBs, Shadow DBs, Roles & Schemas)

#### Option A — Docker Compose (Recommended for DEV)

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres
```

Docker Compose automatically executes [01-init-roles-and-schemas.sh](../../infrastructure/database/init/01-init-roles-and-schemas.sh) on first volume initialization.

#### Option B — Local PostgreSQL on macOS (Homebrew `postgresql@15` / `16`)

```bash
# Ensure PostgreSQL service is running and accepting connections
pg_isready

# Provision DEV pair (plus _shadow DBs)
PGUSER=$(whoami) PLATFORM_POSTGRES_DB=duwunstar_platform_dev BUSINESS_POSTGRES_DB=duwunstardev CREATE_SHADOW_DB=true \
  bash infrastructure/database/init/01-init-roles-and-schemas.sh

# Optionally provision UAT and PROD DB pairs locally
PGUSER=$(whoami) PLATFORM_POSTGRES_DB=duwunstar_platform_uat BUSINESS_POSTGRES_DB=duwunstaruat CREATE_SHADOW_DB=false \
  bash infrastructure/database/init/01-init-roles-and-schemas.sh
PGUSER=$(whoami) PLATFORM_POSTGRES_DB=duwunstar_platform BUSINESS_POSTGRES_DB=duwunstar CREATE_SHADOW_DB=false \
  bash infrastructure/database/init/01-init-roles-and-schemas.sh
```

> [!NOTE]
> Replace `PGUSER=$(whoami)` with `PGUSER=postgres` if PostgreSQL runs under a dedicated `postgres` superuser role.

### 2.3 Generate Prisma Clients, Deploy Migrations & Seed Environments

```bash
# Generate both Platform and Business Prisma 7 clients
corepack pnpm --filter @retail-erp/api prisma:generate

# Deploy migrations to DEV (duwunstar_platform_dev + duwunstardev) and seed rich demo data
corepack pnpm --filter @retail-erp/api prisma:migrate:deploy
SEED_PROFILE=dev corepack pnpm --filter @retail-erp/api prisma:seed
```

To migrate and seed UAT (`SEED_PROFILE=uat`, requires `NODE_ENV=uat` or unset plus explicit non-default `SEED_ADMIN_PASSWORD`, `SEED_SUPERADMIN_TOTP_SECRET`, and `MFA_ENCRYPTION_KEY`) or PROD (`SEED_PROFILE=prod`, requires `NODE_ENV=production`, explicit non-default secrets, and verified `duwunstar_platform`/`duwunstar` URLs — zero dev fallbacks allowed), pass `PLATFORM_DIRECT_DATABASE_URL` and `BUSINESS_DIRECT_DATABASE_URL` for the target environment. Local tests run against local DB pairs are strictly distinct from deployed UAT acceptance and Production release verification.

---

## 3. Running Backend & Web Frontend Services

### Run Each Service Separately (Two Terminals)

```bash
# Terminal 1 — Builds upstream workspace packages + Prisma client, then starts NestJS API on :4000
corepack pnpm dev:api

# Terminal 2 — Builds upstream workspace packages, then starts Next.js Web Portal on :3000
corepack pnpm dev:web
```

> [!NOTE]
> Use `corepack pnpm dev:api` and `corepack pnpm dev:web` (rather than `pnpm --filter @retail-erp/web dev` directly) so Turborepo automatically rebuilds `@retail-erp/shared-utils`, `@retail-erp/api-contracts`, `@retail-erp/api-client`, and `@retail-erp/design-tokens` whenever workspace package sources change after `git pull`.

### Run Backend + Web Together via Turborepo

```bash
corepack pnpm dev
```

_(Because `apps/mobile` is intentionally excluded from `pnpm` and Turborepo per `ADR-0001`, `corepack pnpm dev` runs the JS/TS workspace apps without launching Flutter.)_

### Optional Backing Services (Redis / MinIO S3)

If testing BullMQ / Redis profiles or S3-compatible object storage (`STORAGE_DRIVER=s3`) instead of local disk storage (`STORAGE_DRIVER=local`):

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml --profile cache --profile storage up -d
```

- MinIO S3 endpoint: `http://localhost:9000`
- MinIO Web Console: `http://localhost:9001`

### Live Service Endpoints

- **Staff Admin Web Portal**: http://localhost:3000
- **Backend REST API (`/api/v1`)**: http://localhost:4000
- **OpenAPI / Swagger UI** _(non-production only)_: http://localhost:4000/api/docs

---

## 4. Running the Flutter Mobile App (`apps/mobile`)

See [apps/mobile/README.md](../../apps/mobile/README.md) and [apps/mobile/DESIGN.md](../../apps/mobile/DESIGN.md) for the full mobile architecture and design specification.

Ensure Flutter `3.50.1` is active on your `PATH`:

```bash
export PATH="/Users/aungheinhtet/Development/flutter_sdks/flutter_3.50.1/bin:$PATH"
cd apps/mobile
flutter pub get
```

### iOS Simulator

```bash
# Connects to http://localhost:4000 with build-configured TENANT_CODE=DUWUNSTAR
flutter devices
flutter run -d "<ios-simulator-id>" --dart-define=TENANT_CODE=DUWUNSTAR
```

### Android Emulator

```bash
# Connects to http://10.0.2.2:4000 with build-configured TENANT_CODE=DUWUNSTAR
flutter run -d "<android-emulator-id>" --dart-define=TENANT_CODE=DUWUNSTAR
```

### Physical Android or iOS Device (Wireless / USB)

- **Physical Android via `adb` reverse** _(easiest when USB or wireless `adb` is connected)_:

  ```bash
  adb -s "<android-device-id>" reverse tcp:4000 tcp:4000
  flutter run -d "<android-device-id>" --dart-define=API_BASE_URL=http://localhost:4000 --dart-define=TENANT_CODE=DUWUNSTAR
  ```

- **Physical iPhone / Android over local Wi-Fi LAN**:

  ```bash
  flutter run -d "<device-id>" --dart-define=API_BASE_URL=http://<YOUR_MAC_LAN_IP>:4000 --dart-define=TENANT_CODE=DUWUNSTAR
  ```

> [!NOTE]
> Release builds (`kReleaseMode`) require `--dart-define=API_BASE_URL=https://...` and enforce HTTPS in [app_config.dart](../../apps/mobile/lib/core/config/app_config.dart).

---

## 5. Seeded Development Accounts & Catalog

Running `SEED_PROFILE=dev corepack pnpm --filter @retail-erp/api prisma:seed` ([apps/api/prisma/seed.ts](../../apps/api/prisma/seed.ts)) provisions both **Duwun Star** (`DUWUNSTAR`) and the automated Playwright regression tenant **Pilot Electronics** (`PILOT`) with **`MMK` (`currencyScale: 2`, `quantityScale: 1`, `4dp` WAC)**:

### Duwun Star (`domainCode: "DUWUNSTAR"`, `dbKey: "duwunstar"`)

- **Staff Web Login (`http://localhost:3000/login`)** — enter `Domain Code: DUWUNSTAR`, `Email`, and `Password` (`DevAdmin#2026!`, or `SEED_ADMIN_PASSWORD`):
  - `admin@duwunstar.com` (Shop Admin / Owner)
  - `owner@duwun-star.local` (Workspace Owner)
  - `manager@duwun-star.local` (Shop Manager)
  - `cashier@duwun-star.local` (Counter Cashier)
- **Customer-Only Flutter Mobile Login (`TENANT_CODE=DUWUNSTAR`)**:
  - **Phone**: `09400000001` (`CUST-DW-001` — `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)`)
  - **Passcode**: `246810` _(or `SEED_CUSTOMER_PASSCODE`)_

### Web Admin ERP UX Highlights (`ADR-0009` + `ADR-0013` + `ADR-0015`)

- **Three Selectable ERP Shells**: Switch seamlessly between **Drawer (`DRAWER`)**, **Top Menu (`TOP_MENU`)**, and **Module Launchpad Tiles (`TILES`)** from the top-right user menu, plus **`Cmd/Ctrl + K`** quick command navigation.
- **Server-Persisted Preferences**: Layout, Light/Dark/System theme mode, English/Myanmar (`EN`/`MY`) interface language, and table density persist directly in PostgreSQL (`PATCH /api/v1/users/me/preferences`).
- **Domain-Code Auth & Normalized Procurement**: No in-app workspace switcher (`ADR-0013`); product attachments (`AttachmentPurpose.PRODUCT`), M:N supplier catalogs, normalized GRNs (`GRN-`), supplier invoices (`SINV-`), and purchase returns (`PRET-`) operate end-to-end.

### Baseline Regression Shop (`domainCode: "PILOT"`)

> [!TIP]
> For the full credential directory and visual login/routing flow diagrams, see [LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md](./LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md).

- **Staff Admin Web (`http://localhost:3000`)**:
  - **Domain Code**: `PILOT`
  - **Email**: `owner@pilot-electronics.local`
  - **Password**: `DevAdmin#2026!` _(or `SEED_ADMIN_PASSWORD` if customized in `.env`)_
- **Seeded Master Data**:
  - **Products**: `WIRE-2.5MM` (`MTR`, decimal allowed, `ROLL = 90.0 MTR`), `LED-12W` (`PCS`), `CLIP-6MM` (`PCS`, `PKT = 100.0 PCS`)
  - **Supplier**: `SUP-0001` (_Yangon Electrical Wholesale_)

---

## 6. Running Tests & Quality Gates Locally

```bash
# Root Turborepo checks (packages + api + web)
corepack pnpm typecheck
corepack pnpm lint
corepack pnpm test
corepack pnpm build
corepack pnpm format:check

# PostgreSQL RLS & Cross-Tenant Isolation Integration Tests
corepack pnpm --filter @retail-erp/api test:integration

# Playwright Web E2E Suite (with API & Web running or Playwright webServer config)
corepack pnpm --filter @retail-erp/web test:e2e

# Flutter Mobile CI Checks (apps/mobile)
export PATH="/Users/aungheinhtet/Development/flutter_sdks/flutter_3.50.1/bin:$PATH"
cd apps/mobile
test ! -d web
dart format --output=none --set-exit-if-changed .
flutter analyze
flutter test
```

---

## 7. Common Troubleshooting

| Symptom                                                | Cause                                                                                 | Fix                                                                                                                                                                                                                               |
| :----------------------------------------------------- | :------------------------------------------------------------------------------------ | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `zsh: command not found: pnpm`                         | `pnpm` shim not loaded in shell                                                       | Run commands with `corepack pnpm ...` or `npx -y pnpm@10.34.9 ...`                                                                                                                                                                |
| Prisma / API DB auth error or empty query result       | `retail_erp_app` / `retail_erp_migrator` roles missing or `.env` pointing to wrong DB | Re-run `01-init-roles-and-schemas.sh` for `duwunstar_platform_dev` / `duwunstardev` and verify `PLATFORM_DATABASE_URL`, `PLATFORM_DIRECT_DATABASE_URL`, `BUSINESS_DB_URL_DUWUNSTAR`, and `BUSINESS_DIRECT_DATABASE_URL` in `.env` |
| Web cookies / auth rejected on `http://localhost:3000` | `CORS_ORIGIN` mismatch or mismatched API URL                                          | Verify `CORS_ORIGIN=http://localhost:3000` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` in `.env`, then restart servers                                                                                                   |
| Physical mobile device fails to reach `:4000`          | `localhost` / `10.0.2.2` only resolves on simulator/emulator                          | Use `adb reverse tcp:4000 tcp:4000` on Android or pass `--dart-define=API_BASE_URL=http://<LAN_IP>:4000`                                                                                                                          |
| `Export <name> doesn't exist in target module` in Web  | Stale `packages/*/dist` build output after `git pull` when bypassing `turbo`          | Run `corepack pnpm build:packages` and restart Web via `corepack pnpm dev:web` (if `.next` cached old chunks, run `corepack pnpm --filter @retail-erp/web clean` first)                                                           |
| Wrong Flutter version invoked                          | Older global Flutter SDK appears first on `PATH`                                      | Prepend `/Users/aungheinhtet/Development/flutter_sdks/flutter_3.50.1/bin` to `PATH`                                                                                                                                               |
