# Local Services & Testing Guide — Retail ERP SaaS

Use this guide to provision local infrastructure, migrate and seed the development database (`retail_erp_dev`), run the **NestJS Backend API**, **Next.js Staff Admin Web Portal**, and **Flutter Mobile App**, and verify all test suites locally.

> [!IMPORTANT]
> Never point local development or staging processes at `retail_erp_prod`, and never commit `.env` files to Git.

---

## 1. Prerequisites & Verified Versions

| Layer              | Requirement         | Notes                                                                                                                                     |
| :----------------- | :------------------ | :---------------------------------------------------------------------------------------------------------------------------------------- |
| **Node.js**        | `>= 22.12.0`        | Required for native ESM & NestJS 12                                                                                                       |
| **pnpm**           | `10.34.9`           | Run via `corepack pnpm ...` or `npx -y pnpm@10.34.9 ...` (if `pnpm` is not directly on `PATH`)                                            |
| **PostgreSQL**     | `15+` or `16`       | Dedicated `retail_erp_dev` database + `retail_erp_app` (`NOBYPASSRLS`) and `retail_erp_migrator` roles                                    |
| **Docker**         | Optional            | Recommended via [docker-compose.dev.yml](../../infrastructure/docker/docker-compose.dev.yml); Homebrew PostgreSQL works directly on macOS |
| **Flutter / Dart** | `3.50.1` / `3.14.0` | Needed only for `apps/mobile` (iOS & Android; **no Flutter Web**)                                                                         |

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

Update at least the secret placeholders in `.env` with strong random values:

```bash
# Generate 32-byte hex values for JWT_ACCESS_SECRET and MFA_ENCRYPTION_KEY
openssl rand -hex 32
openssl rand -hex 32
```

Ensure `.env` includes local connection URLs matching your database setup:

- `DATABASE_URL=postgresql://retail_erp_app:app_dev_only@localhost:5432/retail_erp_dev`
- `DIRECT_DATABASE_URL=postgresql://retail_erp_migrator:migrator_dev_only@localhost:5432/retail_erp_dev`
- `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000`
- `CORS_ORIGIN=http://localhost:3000`

### 2.2 Provision PostgreSQL (`retail_erp_dev`, Roles & Schemas)

#### Option A — Docker Compose (Recommended)

```bash
docker compose -f infrastructure/docker/docker-compose.dev.yml up -d postgres
```

Docker Compose automatically executes [01-init-roles-and-schemas.sh](../../infrastructure/database/init/01-init-roles-and-schemas.sh) on first volume initialization.

#### Option B — Local PostgreSQL on macOS (Homebrew `postgresql@15` / `16`)

```bash
# Ensure PostgreSQL service is running and accepting connections
pg_isready

# Create the development database and bootstrap roles/schemas (`platform`, `business`)
createdb retail_erp_dev
PGHOST=localhost PGUSER=postgres PGDATABASE=retail_erp_dev \
  bash infrastructure/database/init/01-init-roles-and-schemas.sh
```

> [!NOTE]
> Replace `PGUSER=postgres` with your local macOS PostgreSQL superuser role if different (commonly `$USER` on Homebrew installations).

### 2.3 Generate Prisma Client, Deploy Migrations & Seed Dev Data

```bash
# Generate Prisma client, apply all versioned migrations (including RLS policies), and seed baseline data
corepack pnpm --filter @retail-erp/api prisma:generate
corepack pnpm --filter @retail-erp/api prisma:migrate:deploy
corepack pnpm --filter @retail-erp/api prisma:seed
```

---

## 3. Running Backend & Web Frontend Services

### Run Each Service Separately (Two Terminals)

```bash
# Terminal 1 — NestJS Backend API on http://localhost:4000 (Swagger at /api/docs)
corepack pnpm --filter @retail-erp/api dev

# Terminal 2 — Next.js Staff Admin Web Portal on http://localhost:3000
corepack pnpm --filter @retail-erp/web dev
```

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
# Connects to http://localhost:4000 by default in debug mode
flutter devices
flutter run -d "<ios-simulator-id>"
```

### Android Emulator

```bash
# Connects to http://10.0.2.2:4000 by default in debug mode (host loopback alias)
flutter run -d "<android-emulator-id>"
```

### Physical Android or iOS Device (Wireless / USB)

- **Physical Android via `adb` reverse** _(easiest when USB or wireless `adb` is connected)_:

  ```bash
  adb -s "<android-device-id>" reverse tcp:4000 tcp:4000
  flutter run -d "<android-device-id>" --dart-define=API_BASE_URL=http://localhost:4000
  ```

- **Physical iPhone / Android over local Wi-Fi LAN**:

  ```bash
  flutter run -d "<device-id>" --dart-define=API_BASE_URL=http://<YOUR_MAC_LAN_IP>:4000
  ```

> [!NOTE]
> Release builds (`kReleaseMode`) require `--dart-define=API_BASE_URL=https://...` and enforce HTTPS in [app_config.dart](../../apps/mobile/lib/core/config/app_config.dart).

---

## 5. Seeded Development Accounts & Catalog

Running `prisma:seed` ([apps/api/prisma/seed.ts](../../apps/api/prisma/seed.ts)) provisions both the **Duwun Star** (`ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`) multi-workspace pilot shop and the baseline `pilot-electronics` regression tenant (`MMK`, scale `0`):

### Duwun Star Workspaces (`organizationGroupSlug: "duwun-star"`)

- **`duwun-star` (`LIVE`)**: Clean production-ready shop workspace (Demo/UAT reset strictly blocked with `403`).
- **`duwun-star-uat` (`UAT`)**: UAT Sandbox with bilingual electrical catalog & test orders.
- **`duwun-star-demo` (`DEMO`)**: Rich demonstration dataset with Burmese electrical products, unit conversions (`ခွေ -> မီတာ`, `ဖာ -> လုံး`), POS checkouts, partial receipts, expenses, and customer loyalty accounts.
- **Staff Admin Accounts (password `DevAdmin#2026!`, or `SEED_ADMIN_PASSWORD`)**:
  - `owner@duwun-star.local` (Workspace Owner across `LIVE`, `UAT`, `DEMO`)
  - `manager@duwun-star.local` (Shop Manager across `LIVE`, `UAT`, `DEMO`)
  - `cashier@duwun-star.local` (Counter Cashier across `LIVE`, `UAT`, `DEMO`)
- **Mobile Customer Portal Account (`duwun-star-demo`)**:
  - **Shop Code**: `duwun-star-demo`
  - **Phone**: `09400000001`
  - **Passcode**: `246810` _(or `SEED_CUSTOMER_PASSCODE`)_

### Milestone 7 Web Admin ERP UX Highlights

- **Three Selectable ERP Shells**: Switch seamlessly between **Drawer (`DRAWER`)**, **Top Menu (`TOP_MENU`)**, and **Module Launchpad Tiles (`TILES`)** from the header bar or **System Settings**, plus **`Cmd/Ctrl + K`** quick command navigation.
- **Server-Persisted Preferences**: Layout, Light/Dark/System theme mode, English/Myanmar (`EN`/`MY`) interface language, table density (`COMFORTABLE`/`COMPACT`), and default workspace mode persist directly in PostgreSQL (`PATCH /api/v1/users/me/preferences`).
- **Workspace Switcher & Immutable Demo Reset**: Switch across `LIVE`, `UAT`, and `DEMO` tenants from the global top bar or Settings; workspace Owners can reset `DEMO`/`UAT` sandboxes via Immutable Workspace Rotation (`RESET DEMO` / `RESET UAT`) while `LIVE` production resets stay locked.

### Baseline Regression Shop (`pilot-electronics`)

> [!TIP]
> For a complete credential directory (Owner, Manager, Cashier, Customer Portal across `LIVE` / `UAT` / `DEMO`), physical-phone Wi-Fi diagnostics setup, and **visual Mermaid testing flow diagrams**, see [LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md](./LOCAL_TESTING_ACCOUNTS_AND_FLOWS.md).

- **Staff Admin Web (`http://localhost:3000`) & Mobile Staff Mode**:
  - **Email**: `owner@pilot-electronics.local`
  - **Password**: `DevAdmin#2026!` _(or `SEED_ADMIN_PASSWORD` if customized in `.env`)_
  - **Shop Code (`tenantSlug`, optional)**: `pilot-electronics`
- **Mobile Customer Portal (Default Mobile Tab)**:
  - **Shop Code**: `pilot-electronics`
  - **Phone**: `09250000001` _(customer `U Kyaw Contractor`, `CUST-0001`)_
  - **Passcode**: `246810` _(or `SEED_CUSTOMER_PASSCODE` if customized in `.env`)_
- **Seeded Master Data**:
  - **Products**: `WIRE-2.5MM` (`MTR`, decimal allowed, `ROLL = 90 MTR`), `LED-12W` (`PCS`), `CLIP-6MM` (`PCS`, `PKT = 100 PCS`)
  - **Supplier**: `SUP-0001` (_Yangon Electrical Wholesale_)
  - **Initial Stock Note**: Seeded `pilot-electronics` products start with **`0` inventory**. Record a **Purchase** (against `SUP-0001`) or an **Inventory → Stock Adjustment** in the Web Admin Portal or Staff Mobile before running POS checkouts.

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

| Symptom                                                | Cause                                                                                 | Fix                                                                                                                             |
| :----------------------------------------------------- | :------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------ |
| `zsh: command not found: pnpm`                         | `pnpm` shim not loaded in shell                                                       | Run commands with `corepack pnpm ...` or `npx -y pnpm@10.34.9 ...`                                                              |
| Prisma / API DB auth error or empty query result       | `retail_erp_app` / `retail_erp_migrator` roles missing or `.env` pointing to wrong DB | Re-run `01-init-roles-and-schemas.sh` against `retail_erp_dev` and verify `DATABASE_URL` / `DIRECT_DATABASE_URL` in `.env`      |
| Web cookies / auth rejected on `http://localhost:3000` | `CORS_ORIGIN` mismatch or mismatched API URL                                          | Verify `CORS_ORIGIN=http://localhost:3000` and `NEXT_PUBLIC_API_BASE_URL=http://localhost:4000` in `.env`, then restart servers |
| Physical mobile device fails to reach `:4000`          | `localhost` / `10.0.2.2` only resolves on simulator/emulator                          | Use `adb reverse tcp:4000 tcp:4000` on Android or pass `--dart-define=API_BASE_URL=http://<LAN_IP>:4000`                        |
| Wrong Flutter version invoked                          | Older global Flutter SDK appears first on `PATH`                                      | Prepend `/Users/aungheinhtet/Development/flutter_sdks/flutter_3.50.1/bin` to `PATH`                                             |
