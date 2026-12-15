# Duwun Star Retail ERP — Executive Summary & Commercial Readiness Audit

**Audit Date:** 2026-12-15  
**Product:** Duwun Star Retail (`ဓူ၀ံကြယ်`) — Multi-Tenant Retail ERP SaaS  
**Launch Market:** Myanmar (`MMK`, Bilingual English & Myanmar `မြန်မာ`, `Asia/Yangon`)  
**Audited Working Tree:** `HEAD` plus 41 modified files and 7 untracked paths (`apps/api/src/modules/jobs/`, `docs/adr/ADR-0022-hybrid-pooled-shards-and-tenant-promotion.md`, `infrastructure/database/scripts/promote-tenant-db.sh`)

---

## 1. Overall Implementation Status

Duwun Star Retail ERP exhibits a **sharp architectural bifurcation**:

1. **The Core Retail ERP, Multi-Tenant Database Isolation, Bilingual UX, and Single-Shop Customer Mobile App are deeply engineered (`~85%` complete).** Unlike prototype SaaS codebases that stop at CRUD screens, this repository implements real financial invariants: physical Platform (`10` models) and Business (`68` models) PostgreSQL separation (`ADR-0012`) extended with hybrid pooled shards (`ADR-0022`), **100% (`68/68`) `FORCE ROW LEVEL SECURITY`** under a `NOBYPASSRLS` runtime role, exact fixed-point `Decimal` arithmetic (`ADR-0018`), PostgreSQL immutability triggers on finalized invoices/payments/stock ledgers, 3-way procurement (`PO -> GRN -> Supplier Invoice -> Multi-Invoice AP Payment`), cashier shift reconciliation with `DailyClosing` period locks, counter PIN terminal locking, 42-permission RBAC, and complete 1:1 English/Myanmar localization (`3,150` Web keys + native Flutter Mobile Portal).
2. **The Commercial SaaS Control Plane, Monetization Layer, and Production Operations Tooling are early-stage (`~35%` complete) and carry specific `P0`/`P1` launch blockers.** There is **0% Platform Super-Admin Web UI** (control plane is API-only), **0% SaaS subscription billing or manual MMK payment confirmation**, **0% self-service onboarding**, **0% transactional email/SMS delivery** (staff email invitations silently no-op in production), **0% staff/owner password reset or MFA backup recovery**, **0% automated database backup/restore scripts**, and a **critical Web UI vs Backend column mismatch on `/admin/imports`** that causes 100% row rejection on `OPENING_STOCK` and `HISTORICAL_INVOICES` spreadsheets.

### Module Status Distribution (31 Audited Capability Areas)
- **Implemented (`14`):** Products & Multi-UOM, Branch Inventory, Stock Adjustments, Invoices & Print Logs, Sales Returns, Payments & Receipts, Customer Management & AR Credit, Loyalty Program & Point Lots, Suppliers & M:N Catalog, Purchase Orders, GRNs & Supplier Invoices/Payments, Branch Management (`maxBranches` enforced), Audit Logs, Dual-DB & PostgreSQL `FORCE RLS`.
- **Implemented with Risk (`8`):** Physical Stock Counting (`5N` approval queries), Counter POS & Checkout (online-only, 100-customer preload cap), Cash Drawers & Daily Closing (`SEC-P1-01` read scope), Expenses (`SEC-P1-01` read scope), Staff Management (broken email invites, zero password reset, `maxUsers` bypasses), Roles & Permissions (4 controllers bypass route branch narrowing), Customer Mobile App (single-`TENANT_CODE` compile-time binary lock), Myanmar Localization & MMK (`currencyScale = 2` default instead of `0`).
- **Partially Implemented (`6`):** Categories & Brands (no edit/tree UI), Barcode Management (single barcode, no label print), Purchase Returns (unsettled `refundDueAmount`), Reports (13 reports built; Tax Filing & Balance Sheet missing), Excel/CSV Imports & Exports (`P0` UI column mismatch; report-only CSV exports), SaaS Platform Control Plane & `JobsModule` (API-only control plane; volatile RAM job queue).
- **Designed Only (`1`):** Inter-Branch Stock Transfers (`TRANSFER_OUT`/`TRANSFER_IN` enum & badges only; zero tables/APIs/UI) *(plus unused `cash_denominations` tables and `reserved_quantity` column)*.
- **Missing (`2+` Core/SaaS + Industry Verticals):** SaaS Subscription Billing (`0%`), Product Variants (Size/Color matrix), Electronics Serial/IMEI & Warranty, Grocery Batch/Lot & Expiry (FEFO), Wholesale Customer Price Lists & Quantity Tiers.

---

## 2. Commercial Readiness Score

Because readiness differs substantially between launching **1–5 operator-managed pilot shops** vs scaling an **open commercial multi-tenant SaaS business**, both scores are reported transparently:

| Readiness Dimension | Score | Rating | Interpretation |
| :--- | :---: | :---: | :--- |
| **Core Single-Shop / Managed-Pilot ERP Readiness** | **78 / 100** (`3.9 / 5.0`) | **Near-Ready (2–4 Weeks to Pilot)** | Core POS, Inventory, Multi-UOM, AR/AP, Cash Closing, RLS, and EN/MY UX are strong; requires fixing `P0`/`P1` import, `MMK` scale-0, password-reset, RBAC, and backup blockers first. |
| **SaaS Platform & Control-Plane Readiness** | **43 / 100** (`2.15 / 5.0`) | **Foundational / API-Only** | Average across the 10 SaaS dimensions in [SAAS_COMMERCIAL_READINESS.md](./SAAS_COMMERCIAL_READINESS.md): strong Tenant Isolation (`4.5/5`) & DB Routing (`3.5/5`), offset by Billing (`0/5`), Subscription Lifecycle (`1.5/5`), Support Ops (`1.5/5`), and Backups (`1.5/5`). |
| **Overall Commercial SaaS Launch Readiness** | **62 / 100** (`3.1 / 5.0`) | **Conditional — Not Ready for Open Launch Today** | **Ready for assisted commercial pilot after Month 1 remediation; ready for broad Myanmar SaaS launch after Month 2 Control Plane & Billing delivery.** |

---

## 3. Strongest Existing Capabilities

1. **Defense-in-Depth Multi-Tenant Isolation (`4.5 / 5`):** All `68` Business tables enforce `tenant_id`, intra-business composite foreign keys `(tenant_id, ref_id)`, `ENABLE` + `FORCE ROW LEVEL SECURITY`, and `NOBYPASSRLS` runtime connections (`retail_erp_app`) inside `PrismaUnitOfWork` interactive transactions, with zero `$queryRawUnsafe` calls, audience-separated HS256 JWTs (`staff`, `portal`, `platform`), `__Host-` CSRF-protected cookies, and tenant-prefixed L1/L2 cache & S3 keys.
2. **Hybrid Shard + Dedicated DB Architecture (`ADR-0012` + `ADR-0022`):** Newly added `PATCH /api/v1/platform/tenants/:id/database`, per-tenant L1 cache fairness (`50` keys/tenant), and `promote-tenant-db.sh` provide an economical pooled-shard starting point (`pool_01`) with a Neon-compatible, FK-safe path to promote high-volume shops to dedicated databases.
3. **Real Myanmar Shop Operations Depth:** Multi-tier unit conversions (`DECIMAL(24,6)`, e.g., cable rolls to meters/yards), counter PIN lock screen (`/counter`) clamping shared tablets to 13 frontline permissions, single-use manager PIN overrides bound to cart/shortfall SHA-256 hashes, cashier shift handovers, `Asia/Yangon` `DailyClosing` period locks, and B2B contractor credit statements + native Flutter Customer Portal.
4. **First-Class Bilingual (`EN`/`MY`) & Design System Quality:** Self-hosted `Noto Sans Myanmar` fonts (immune to runtime CDN blocks), diacritic-safe line heights, `3,150` 1:1 localized Web strings enforced by CI (`0` hardcoded English literals), and synchronized cross-platform Liquid Mist tokens.

---

## 4. Biggest Remaining Gaps

1. **Zero SaaS Monetization & Subscription Automation (`0/5` Billing, `1.5/5` Lifecycle):** No SaaS subscription invoices, no manual MMK payment recording/confirmation (KBZPay/WavePay/Bank transfer), `TRIAL` subscriptions created with `endsAt: null`, and zero automated trial/renewal expiration or in-app `PAST_DUE` billing UI.
2. **Zero Platform Super-Admin Web UI (`2.0/5` Platform Admin):** Operators cannot log into `apps/web` as `SUPER_ADMIN` to provision shops, inspect shard routing (`GET /platform/tenants` omits `dbKey`), manage plans, or inspect `platform_audit_logs`.
3. **Missing Auth Recovery & Broken Email Invitations (`1.5/5` Support Ops):** Zero self-service forgot-password, zero Owner/Super-Admin staff password reset, zero TOTP MFA backup recovery codes, and `InMemoryInvitationDeliveryAdapter` + `@RequireAudience("STAFF")` make email staff invitations unusable in production.
4. **Zero Automated Database Backups & Single-DB CD Migration Pipeline (`1.5/5` Backups):** No scheduled encrypted off-provider backups, no automated restore drills, no single-tenant logical restore script for shared shards, and `cd-production.yml` migrates only one `BUSINESS_DIRECT_DATABASE_URL`.
5. **Industry Vertical & Multi-Branch Feature Gaps:** No inter-branch **Stock Transfers** (`TRANSFER_OUT`/`TRANSFER_IN` is enum-only), no **Serial/IMEI & Warranty** tracking (electronics/phones), no **Batch/Lot & Expiry FEFO** (grocery/mini-markets), no **Size/Color Variants** (clothing), no **Customer Price Lists / Quantity Tiers** (wholesale), and single-`TENANT_CODE` mobile builds limit multi-shop App Store scaling.

---

## 5. Critical & High-Priority Risks Requiring Immediate Attention

Full technical details and file/line citations are cataloged in [ARCHITECTURE_RISKS.md](./ARCHITECTURE_RISKS.md):

- **`OPS-P0-01` (`P0` — Broken Excel Import UI Specs):** `/admin/imports/page.tsx:73-86` specifies `quantity_on_hand` (backend requires `quantity`) for `OPENING_STOCK` and `grand_total` (backend requires `unit_code`, `quantity`, `unit_price`) for `HISTORICAL_INVOICES`, causing **100% row rejection** during shop onboarding.
- **`DB-P0-01` (`P0` — Subscription Disconnect & `null` = Unlimited Quota Bug):** Setting `Subscription.status` to `SUSPENDED` or `CANCELLED` leaves `Tenant.status = ACTIVE` and causes `getSubscriptionMaxBranches`/`getSubscriptionMaxUsers` to return `null`, which `BranchesService` and `UsersService` treat as **unlimited** quotas (compounded by `SCAL-P1-01` member-reactivation `maxUsers` bypass).
- **`DB-P1-01` (`P1` — MMK `currencyScale = 2` Default):** `platform/schema.prisma`, `CreatePlatformTenantDto`, and `seed.ts` default `MMK` tenants to `2` decimal places instead of `0`, generating non-existent fractional pyas on percentage discounts/taxes before currency settings lock.
- **`SEC-P1-01` (`P1` — Multi-Role Cross-Branch Privilege Escalation):** Four controllers omitting `@RequirePermissions` (`imports`, `expenses`, `daily-closings`, `cashier-sessions`) allow multi-role staff (`Manager@BranchA + Cashier@BranchB`) to mutate `Branch B` stock/AR via Excel import and read `Branch B` closings/expenses.
- **`SEC-P1-02` (`P1` — Permanent MFA/Password Lockout Risk):** Zero password reset endpoints and zero Super-Admin/Owner TOTP MFA backup codes require direct Production SQL intervention on credential loss.
- **`SEC-P1-03` & `SEC-P1-04` (`P1` — Unthrottled `/health/ready` Amplification & Optional Prod `REDIS_URL`):** Unauthenticated `/api/v1/health/ready` runs uncached `SELECT 1` across Platform + all active Business DB pools, and missing `REDIS_URL` in production fragments brute-force rate limits across serverless isolates.
- **`ARCH-P1-01` & `PERF-P1-02` (`P1` — Volatile In-Memory `JobsModule` on Vercel Serverless + 100-Row Export Truncation):** `FairTenantJobQueueService` loses jobs when Vercel freezes isolates after `202 Accepted` and returns `404` across pods, while `JobsService` truncates Inventory Valuation exports to 100 rows.
- **`PERF-P1-01` (`P1` — `commitImport` Sequential Query Storm vs `35s` HTTP Timeout):** `5,000`-row imports execute `5,000–25,000` sequential SQL queries (`40–75s`), colliding with `main.ts`'s `35s` socket timeout.
- **`OPS-P1-01` & `OPS-P1-02` (`P1` — Single-DB `cd-production.yml` & Zero Automated Backups):** Production CD only migrates one Business DB (breaking `ADR-0022` multi-shard deployments) and lacks automated off-provider backups.

---

## 6. Verification Evidence & Audit Limitations

### 6.1 Executed Non-Destructive Checks (Verified Live in Working Tree)

| Check / Suite | Exact Command Scope | Observed Result |
| :--- | :--- | :--- |
| **Workspace Unit Tests (7 Packages)** | `pnpm run test --force` (`vitest run`) | **PASSED (`0` failures)** — `@retail-erp/api`: `68` files / `325` tests; `@retail-erp/web`: `44` `.spec.ts` files / `235` tests; `@retail-erp/shared-utils`: `3` files / `16` tests; `@retail-erp/design-tokens`: `1` file / `12` tests; `@retail-erp/api-client`: `1` file / `5` tests; `@retail-erp/api-contracts`: `1` file / `1` test (**`118` files / `594` TS unit tests passed**). |
| **TypeScript Typecheck** | `pnpm run typecheck --force` (`tsc --noEmit` + `next typegen`) | **PASSED** across all 7 workspace packages (`0` errors). |
| **ESLint Static Analysis** | `pnpm run lint --force` | **PASSED** across `packages/*`, `apps/api` (`src` + `test`), and `apps/web` (`src` + `e2e`). |
| **Prisma Dual-Schema Validation** | `pnpm --filter @retail-erp/api run prisma:validate` | **PASSED** (`prisma/platform/schema.prisma` & `prisma/business/schema.prisma` valid). |
| **Design Token & Web i18n Checks** | `design-tokens check:sync` & `web i18n:check` | **PASSED** (`0` token drift; `0` hardcoded English UI literals). |
| **Dependency Vulnerability Audit** | `pnpm audit --audit-level=high` | **PASSED** (`0` known vulnerabilities). |
| **Flutter Analyze, Format & Tests** | `dart format`, `flutter analyze`, `flutter test` (`apps/mobile`) | **PASSED** (`77` files formatted, `0` analyzer issues, **`21` test files / `139` unit, widget, a11y & golden tests passed**). |
| **Prettier Format Check** | `pnpm run format:check` | **FAILED (Exit Code `1`)** — formatting drift detected in `docs/design-system/COMPONENTS.md` and `packages/design-tokens/generated/tokens.css` (will fail `ci-api.yml` & `ci-web.yml` until formatted). |

### 6.2 Tests Verified via Source & CI Workflows (Not Executed Live) & Audit Limitations
1. **PostgreSQL RLS Integration Suites (`16` files in `apps/api/test/**/*.spec.ts`) & Playwright E2E Suites (`24` files in `apps/web/e2e/**/*.spec.ts`):** Not executed live against `localhost:5432` because their `beforeAll` hooks load `.env` and insert/mutate `platform.users`, tenants, and financial rows — skipped deliberately to obey non-destructive audit rules (`Rules 3–5`). Execution wiring was verified in `.github/workflows/ci-api.yml:147-157` (`retail_erp_app` `NOBYPASSRLS`) and `.github/workflows/ci-web.yml:122-285` (noting that `ci-web.yml` executes `5` of `24` Playwright files, skipping `19` specs, and `apps/web` has `0` `.spec.tsx` React DOM component unit tests).
2. **Environment & Cloud Infrastructure Boundary:** `.env`, `.env.neon.local`, `.neon`, and `.certs` were intentionally never read (`Rule 6`). Live cloud configurations on Vercel, Neon Console (PITR retention settings), S3 bucket policies, and physical Android tablet / ESC-POS thermal printer hardware were evaluated from repository IaC/configs and `docs/operations/POS_HARDWARE_READINESS.md` rather than live production credentials.

---

## 7. Recommended Next Development Milestone

**Immediate Next Milestone — Month 1: Commercial Pilot Readiness & Security Gate (4 Weeks)**

Do **not** start new retail modules or vertical features yet. Lock the current ERP feature surface and execute a focused 4-week stabilization milestone delivering the **9 Mandatory Pre-Launch Fixes** in [COMMERCIAL_MVP_SCOPE.md](./COMMERCIAL_MVP_SCOPE.md):
1. **Week 1:** Fix `/admin/imports` column specs + downloadable `.xlsx`/`.csv` templates (`OPS-P0-01`), fix `MMK` `currencyScale = 0` defaults + bilingual receipt/unit polish (`DB-P1-01`), fix Prettier formatting & `.dockerignore` (`OPS-P2-01`), and close `Subscription.status` sync + `null` quota + `maxUsers` bypasses (`DB-P0-01`, `SCAL-P1-01`).
2. **Week 2:** Close multi-role branch RBAC escalation (`SEC-P1-01`, `SEC-P2-01`), enforce `REDIS_URL` in production + `3s` cached `/health/ready` (`SEC-P1-03`, `SEC-P1-04`), and ship Owner/Super-Admin password reset + lockout unlock + TOTP MFA backup codes (`SEC-P1-02`).
3. **Week 3:** Batch `ImportsService.commitImport` (`< 10s` for 5,000 rows) + align `main.ts` HTTP timeouts (`PERF-P1-01`), and move `JobsModule` from volatile RAM to `business.background_jobs` (`ARCH-P1-01`, `PERF-P1-02`).
4. **Week 4:** Upgrade `cd-production.yml` for multi-shard `ADR-0022` migrations (`OPS-P1-01`), implement automated encrypted daily backups + automated restore verification drill (`OPS-P1-02`), and onboard **Duwun Star + 2–4 paid pilot shops** while Month 2 builds the Super-Admin Web Console and Manual MMK SaaS Billing Portal.

---

## Index of Generated Commercial Readiness Deliverables

1. [IMPLEMENTED_FEATURES.md](./IMPLEMENTED_FEATURES.md) — End-to-end persistence, backend, API, UI, test, and limitation audit across all 31 modules.
2. [MISSING_FEATURES.md](./MISSING_FEATURES.md) — Prioritized (`P0`–`P3`) and sized (`S`–`XL`) catalog of missing/partial ERP, SaaS, vertical, mobile, and Myanmar features.
3. [SAAS_COMMERCIAL_READINESS.md](./SAAS_COMMERCIAL_READINESS.md) — `0–5` evidence-backed scorecard across all 10 SaaS operational dimensions.
4. [ARCHITECTURE_RISKS.md](./ARCHITECTURE_RISKS.md) — `34` concrete `P0`–`P3` findings across architecture, security, scalability, database, performance, and operations with exact file/line citations and fixes.
5. [COMMERCIAL_MVP_SCOPE.md](./COMMERCIAL_MVP_SCOPE.md) — Myanmar launch scope separating Required for Launch, Recommended Before Launch, Post-Launch, and Not Necessary.
6. [REVISED_6_MONTH_ROADMAP.md](./REVISED_6_MONTH_ROADMAP.md) — Month-by-month execution plan (Months 1–6) covering strictly remaining work, dependencies, tasks, tests, and acceptance criteria.
7. [EXECUTIVE_SUMMARY.md](./EXECUTIVE_SUMMARY.md) — Executive readiness synthesis, dual readiness scores, executed test evidence, and recommended next milestone.
