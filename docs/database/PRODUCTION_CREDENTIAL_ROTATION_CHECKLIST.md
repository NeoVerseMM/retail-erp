# Duwun Star Retail ERP — Production Credential Inventory, Migration & Rotation Checklist

- **Phase Scope:** Phase 0 — Production Safety
- **Date:** 2026-12-15
- **Strict Policy:** Zero credentials, passwords, tokens, or raw connection URLs are printed in this document. **No Production credentials were deleted or rotated during Phase 0** — execute this checklist only after explicit Project Owner approval and verification of every downstream consumer.

---

## 1. Verified Inventory of Production Credentials & Consumers

All Production database credentials target the Neon Cloud `production` branch (`duwunstar_platform` and `duwunstar`, AWS `ap-southeast-1`).

| Credential / Secret Variable                                        | PostgreSQL Role & Endpoint Type                | Privilege Level                                       | Verified / Expected Consumers                                                                                                                                                                                                                  | Local Exposure Risk                                                 |
| :------------------------------------------------------------------ | :--------------------------------------------- | :---------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------ |
| `NEON_PLATFORM_ADMIN_URL`                                           | `neondb_owner` (direct, non-`-pooler.`)        | **Super-admin (`BYPASSRLS`, DB owner)**               | Break-glass operator role/schema bootstrap only (`infrastructure/database/scripts/bootstrap-neon-roles.sh`)                                                                                                                                    | **HIGH — Currently present in local `.env.neon.local`**             |
| `NEON_BUSINESS_ADMIN_URL`                                           | `neondb_owner` (direct, non-`-pooler.`)        | **Super-admin (`BYPASSRLS`, DB owner)**               | Break-glass operator role/schema bootstrap only (`bootstrap-neon-roles.sh`)                                                                                                                                                                    | **HIGH — Currently present in local `.env.neon.local`**             |
| `RETAIL_ERP_MIGRATOR_PASSWORD`                                      | `retail_erp_migrator`                          | **DDL / Schema owner (`platform`, `business`)**       | Used to assemble direct migrator URLs and `bootstrap-neon-roles.sh`                                                                                                                                                                            | **HIGH — Currently present in local `.env.neon.local`**             |
| `RETAIL_ERP_APP_PASSWORD`                                           | `retail_erp_app`                               | **Runtime DML (`NOSUPERUSER`, `NOBYPASSRLS`)**        | Used to assemble pooled runtime URLs and `bootstrap-neon-roles.sh`                                                                                                                                                                             | **HIGH — Currently present in local `.env.neon.local`**             |
| `PLATFORM_DIRECT_DATABASE_URL`                                      | `retail_erp_migrator` (direct, non-`-pooler.`) | **DDL / Migrations (`duwunstar_platform`)**           | 1. GitHub Actions `production` Environment (`.github/workflows/cd-production.yml:83`)<br>2. Operator-only `promote-tenant-db.sh` (`L72`)<br>3. Operator-only `prisma:seed` (`NODE_ENV=production SEED_PROFILE=prod`)                           | **HIGH — Currently present in local `.env.neon.local`**             |
| `BUSINESS_DIRECT_DATABASE_URL`                                      | `retail_erp_migrator` (direct, non-`-pooler.`) | **DDL / Migrations (`duwunstar`)**                    | 1. GitHub Actions `production` Environment (`.github/workflows/cd-production.yml:84`)<br>2. Operator-only `promote-tenant-db.sh` (as `SOURCE_BUSINESS_DIRECT_URL`)<br>3. Operator-only `prisma:seed` (`NODE_ENV=production SEED_PROFILE=prod`) | **HIGH — Currently present in local `.env.neon.local`**             |
| `PLATFORM_DATABASE_URL`                                             | `retail_erp_app` (`-pooler.` PgBouncer)        | **Runtime App (`NOBYPASSRLS`, `duwunstar_platform`)** | 1. Vercel API Project (`apps/api`, Production env) [Verify in Vercel UI]<br>2. Operator-only `sync-rbac-catalog.ts` (`rbac:sync`)                                                                                                              | **HIGH — Currently present in local `.env.neon.local`**             |
| `BUSINESS_DB_URL_DUWUNSTAR`                                         | `retail_erp_app` (`-pooler.` PgBouncer)        | **Runtime App (`NOBYPASSRLS`, `duwunstar`)**          | 1. Vercel API Project (`apps/api`, Production env) [Verify in Vercel UI]<br>2. Operator-only `sync-rbac-catalog.ts` (`rbac:sync`)                                                                                                              | **HIGH — Currently present in local `.env.neon.local`**             |
| `JWT_ACCESS_SECRET` / `MFA_ENCRYPTION_KEY` / `S3_*` / `REDIS_URL`   | Application / Infra secrets                    | App auth, TOTP encryption, storage, cache             | Vercel API Project (`apps/api`, Production env) [Verify in Vercel UI]                                                                                                                                                                          | Not stored in `.env.neon.local` (local `.env` uses dev-only values) |
| `VERCEL_TOKEN`                                                      | Vercel Deploy API Token                        | Production deployment authority                       | GitHub Actions `production` Environment (`.github/workflows/cd-production.yml:142`); fallback in `cd-preview.yml:60` if `VERCEL_PREVIEW_TOKEN` is unset                                                                                        | Not stored on local disk                                            |
| `VERCEL_ORG_ID` / `VERCEL_API_PROJECT_ID` / `VERCEL_WEB_PROJECT_ID` | Non-secret project identifiers                 | Vercel CLI targeting                                  | GitHub Actions secrets/vars + root `.env` (`L35–L37`)                                                                                                                                                                                          | Non-secret IDs, but remove from root `.env` if unused locally       |

### Non-Consumers Verified

- **`apps/web` (Next.js Staff Admin Web Portal):** Connects strictly via HTTP (`INTERNAL_API_BASE_URL` / `NEXT_PUBLIC_API_BASE_URL`). Zero database drivers or DB credentials.
- **`apps/mobile` (Flutter Customer Mobile App):** Connects strictly via HTTPS REST API with build-configured `TENANT_CODE`. Zero database credentials.
- **`.github/workflows/ci-api.yml`:** Uses ephemeral `postgres:16-alpine` container (`duwunstar_platform_test` / `duwunstar_test`). Zero Neon or Production credentials.
- **`.github/workflows/cd-preview.yml`:** Runs `vercel pull --environment=preview` — **must be manually verified in Vercel Dashboard** to confirm Vercel Preview does NOT inherit or reuse Production `PLATFORM_DATABASE_URL` / `BUSINESS_DB_URL_DUWUNSTAR` (and that `VERCEL_PREVIEW_TOKEN` is distinct from Production `VERCEL_TOKEN`).

---

## 2. Pre-Rotation Approval & Control-Plane Verification Gate

Complete and check off every box **before** rotating any password or deleting `.env.neon.local`:

- [ ] **Owner Approval Recorded:** Project Owner approves maintenance window (recommended low-traffic off-hours window; expected API reconnect window `< 30 seconds` for `retail_erp_app` rotation).
- [ ] **Encrypted Password Manager Vault Ready:** Dedicated vault item created (e.g., 1Password / Bitwarden / Apple Passwords) with MFA protection to store all Neon Production credentials (`neondb_owner`, `retail_erp_migrator`, `retail_erp_app`).
- [ ] **Current `.env.neon.local` Archived Safely:** Existing values copied into the encrypted password manager as `"Neon Production — Pre-Rotation Backup (YYYY-MM-DD)"` **before** any change.
- [ ] **Neon Protected Branch Enabled:** In Neon Console → Project → Branches → `production` → enable **Protected branch** (blocks accidental delete/reset).
- [ ] **Neon PITR History Window Verified:** Confirm PITR retention window on `production` branch (`>= 7 days` recommended for live retail accounting).
- [ ] **GitHub `production` Environment Protection Verified:** In GitHub → Settings → Environments → `production`:
  - [ ] **Required reviewers** enabled (at least the Project Owner).
  - [ ] **Deployment branches and tags** restricted strictly to `main`.
  - [ ] Confirm `cd-preview.yml` uses a dedicated `VERCEL_PREVIEW_TOKEN` (not Production `VERCEL_TOKEN`).
- [ ] **Vercel Production vs. Preview Separation Verified:** In Vercel Dashboard for both `apps/api` and `apps/web` projects:
  - [ ] Confirm `Preview` environment variables do **NOT** contain the Neon `production` endpoint hostname.
  - [ ] Confirm `Production` environment variables use `-pooler.` hostnames with `retail_erp_app` (`NOBYPASSRLS`), NEVER `neondb_owner` or `retail_erp_migrator`.

---

## 3. Safe Credential Rotation Order (Minimal Downtime, Rollback-Safe)

Rotate credentials in **strict dependency order** (lowest live-traffic impact first):

### Step 1 — Rotate `retail_erp_migrator` (Zero Production Traffic Impact)

1. Generate a new 32+ character URL-safe random password (avoid `@`, `:`, `/`, `?`, `#`, `%` to prevent URL-encoding mistakes):
   - e.g., `openssl rand -base64 36 | tr -dc 'A-Za-z0-9_-' | head -c 36`
2. Store the new `retail_erp_migrator` password in the password manager first.
3. Connect to Neon `production` (`duwunstar_platform` direct admin URL as `neondb_owner` in an ephemeral shell with shell history disabled: `set +o history` in bash or `setopt HIST_IGNORE_SPACE` in zsh):
   ```sql
   ALTER ROLE retail_erp_migrator WITH LOGIN PASSWORD '<NEW_MIGRATOR_PASSWORD>' NOCREATEDB NOCREATEROLE NOINHERIT;
   ```
   _(PostgreSQL roles are cluster/branch-wide on Neon, so this updates `retail_erp_migrator` across both `duwunstar_platform` and `duwunstar` atomically.)_
4. Update GitHub `production` Environment secrets:
   - `PLATFORM_DIRECT_DATABASE_URL` (direct non-`-pooler.`, `retail_erp_migrator`, `/duwunstar_platform`)
   - `BUSINESS_DIRECT_DATABASE_URL` (direct non-`-pooler.`, `retail_erp_migrator`, `/duwunstar`)
5. **Verify:** Run a read-only check (`SELECT current_user, current_database();`) from a temporary session using the new `retail_erp_migrator` URL (or dry-run `prisma migrate status`), then clear the shell variables (`unset ...`).
6. **Rollback (if needed):** Re-run `ALTER ROLE retail_erp_migrator WITH PASSWORD '<OLD_MIGRATOR_PASSWORD>';` using the archived vault backup.

### Step 2 — Rotate `retail_erp_app` (Brief Reconnect Window on Vercel API)

> **Why a brief window exists:** Because `retail_erp_app` is a single PostgreSQL role shared by running Vercel API instances, updating the role password before Vercel redeploys will cause new DB connections to fail until Vercel Production restarts with the new env vars. Perform this during a quiet off-hours maintenance window (or use dual-role zero-downtime rotation once volume justifies `retail_erp_app_a` / `retail_erp_app_b`).

1. Generate a new 32+ character URL-safe random password and save it in the password manager first.
2. Pre-stage the new `PLATFORM_DATABASE_URL` and `BUSINESS_DB_URL_DUWUNSTAR` values (keeping `-pooler.` hostname and `sslmode=verify-full` or `sslmode=require`) in a password manager note ready to paste.
3. In Neon `production` direct admin session (`neondb_owner`):
   ```sql
   ALTER ROLE retail_erp_app WITH LOGIN PASSWORD '<NEW_APP_PASSWORD>' NOCREATEDB NOCREATEROLE NOINHERIT NOBYPASSRLS;
   ```
4. Immediately update Vercel API Project (`apps/api`) **Production** environment variables:
   - `PLATFORM_DATABASE_URL`
   - `BUSINESS_DB_URL_DUWUNSTAR`
5. Immediately trigger a Vercel Production redeploy (via `cd-production.yml` with `deploy_target=api`, `run_migrations=false`, or Vercel Dashboard Redeploy).
6. **Verify Immediately After Redeploy:**
   - `GET https://<production-api>/api/v1/health/ready` returns `200 OK`.
   - Verify staff login and one read-only catalog/dashboard query succeed.
   - Verify `rolsuper = false` and `rolbypassrls = false` remain enforced on `retail_erp_app`.
7. **Rollback (if Vercel redeploy fails):** Immediately revert the role password in Neon to the archived `<OLD_APP_PASSWORD>` via `ALTER ROLE retail_erp_app WITH PASSWORD '<OLD_APP_PASSWORD>';` (restores existing running Vercel instances within seconds), diagnose the env var typo, then retry.

### Step 3 — Rotate `neondb_owner` (Zero Production Traffic Impact)

1. Confirm neither Vercel nor GitHub Actions uses `neondb_owner`.
2. In **Neon Console** → Project → Roles → `neondb_owner` → **Reset password**.
3. Save the newly generated `neondb_owner` password directly into the encrypted password manager (never paste into any `.env*` file in the git workspace).
4. Verify a read-only connection (`BEGIN TRANSACTION READ ONLY; SELECT current_user; COMMIT;`) succeeds and then close the session.

---

## 4. Safe Removal of `.env.neon.local` from Developer Workstation

Execute **ONLY AFTER** Steps 1–3 above are 100% verified:

- [ ] Confirm all rotated credentials are stored and retrievable in the encrypted password manager.
- [ ] Confirm Vercel Production `/api/v1/health/ready` is `200 OK` using the rotated `retail_erp_app` credentials.
- [ ] Confirm GitHub Actions `production` Environment secrets have been updated with the rotated `retail_erp_migrator` credentials.
- [ ] Delete `.env.neon.local` from the local workspace (`rm -f .env.neon.local`) and confirm shell history contains zero leaked connection strings.
- [ ] Confirm `.neon` still points to `"branch": "dev"` (never `"production"`).
- [ ] Confirm `.gitignore` still excludes `.env`, `.env.*`, `.env*.local`, and `.neon`.

---

## 5. Ongoing Solo-Developer Hygiene Rules

1. **Never keep Production credentials in `.env*` files on a daily development laptop.** Retrieve Production migrator/admin URLs from the password manager only for audited maintenance windows, and close that terminal immediately after.
2. **Never reuse passwords across `production`, `uat`, and `dev` Neon branches** (Phase 2). Remember that Neon branch creation copies parent role hashes — always rotate child-branch role passwords immediately after branching.
3. **Never connect to Neon Production from local `pnpm dev`, `test:integration`, `benchmark:pos`, or `prisma migrate dev/reset`.** Phase 1 guardrails now fail closed against all of these paths.
