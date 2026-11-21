# ADR-0009: Duwun Star Enterprise ERP UX Shells, Server-Persisted Preferences, Isolated Workspaces & EN/MY Localization

**Status:** Accepted  
**Date:** 2026-11-21  
**Amends / Extends:** [ADR-0002](./ADR-0002-modular-monolith-clean-architecture-nestjs.md), [ADR-0003](./ADR-0003-shared-database-multi-tenancy-and-postgresql-rls.md), [ADR-0004](./ADR-0004-decimal-monetary-precision-and-immutable-ledgers.md), [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md)

## Context

With Milestones 1 through 6 verified across PostgreSQL, NestJS (`apps/api`), Next.js (`apps/web`), and native Flutter (`apps/mobile`), the Project Owner formally designated the pilot family electronics & electrical supplies business as **`Duwun Star`** (`ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`) and defined seven Milestone 7 requirements (`OBD-11..17`):

1. **Industry-Leading ERP UI/UX & Pluggable Navigation Styles (`OBD-11`)**: Adopt Tier-1 ERP interaction patterns (modeled after SAP S/4HANA Fiori Launchpad, Microsoft Dynamics 365 Business Central, and Odoo Enterprise) with user-selectable Web Admin layouts — **Drawer (`DRAWER`)**, **Top Menu (`TOP_MENU`)**, and **Tiles / Launchpad (`TILES`)** — alongside configurable data-grid density (`COMFORTABLE` / `COMPACT`) and keyboard command navigation (`Cmd/Ctrl + K`).
2. **Server-Persisted User Preferences (`OBD-12`)**: Persist every user's UI/UX, theme, workspace, and language preferences inside PostgreSQL rather than browser-only `localStorage`, ensuring seamless portability across browsers, workstations, and mobile devices.
3. **Executive & Operational ERP Dashboard (`OBD-13`)**: Replace the static `/admin` placeholder with a real-time executive and operational ERP command center backed by RBAC-enforced server aggregations.
4. **Demo Data / UAT / Production Environment Switching & Safe Reset (`OBD-14`)**: Enable administrators to switch cleanly between Live Production (`LIVE`), UAT Sandbox (`UAT`), and Demo Data (`DEMO`) workspaces from Settings or the global header, plus reset Demo/UAT data safely without ever risking Live Production records.
5. **ERP Standard Naming Conventions (`OBD-15`)**: Standardize all menu labels, routes, settings headers, financial statuses, and operational actions using disciplined Tier-1 ERP terminology.
6. **Dark, Light & System Theme Modes (`OBD-16`)**: Support accessible Light, Dark, and System theme modes stored in server preferences and synchronized across Web and Mobile.
7. **English (`EN`) & Myanmar (`MY`) Localization + Bilingual Burmese Catalog (`OBD-17`)**: Localize UI labels, ERP settings, and statuses in English and Myanmar Unicode (`မြန်မာ`), and support bilingual product/master-data naming (`name` + `nameSecondary`) since Duwun Star sells products primarily using Burmese names.

## Decision

### 1. Pluggable Web Admin ERP Shells (`apps/web`) & Unified Mobile Sync (`apps/mobile`)

- Preserving `ADR-0008`, `apps/web` remains exclusively the **Staff Admin ERP Web Portal** (`(auth)` + `(admin)`), while `apps/mobile` serves iOS & Android Customer Portal and Staff Mobile POS/Inventory workflows.
- `apps/web` `(admin)` renders dynamically through three interchangeable layout shells selected by the user's server-persisted `navigationLayout`:
  1. **`DRAWER` (Default Enterprise Sidebar)**: Collapsible left domain-grouped navigation rail (`260 px` expanded / `64 px` icon rail collapsed, state stored via `sidebarCollapsed`) paired with a sticky top enterprise bar displaying tenant name, workspace badge, global command search (`Cmd/Ctrl + K`), quick language/theme/layout controls, and active staff identity.
  2. **`TOP_MENU` (Full-Width Horizontal Mega-Menu)**: Horizontal grouped domain ribbon + concise breadcrumb bar that eliminates side chrome to maximize horizontal viewport width for wide Point of Sale carts, multi-column financial ledgers, and inventory movement tables.
  3. **`TILES` (SAP Fiori / Odoo Module Launchpad)**: Categorized card/tile grid on `/admin` showing the Executive KPI strip at the top followed by live operational tiles across functional domains, paired with a compact header bar offering a 1-click **All Modules** switcher inside inner pages.
- `apps/mobile` retains its Material 3 bottom `NavigationBar` (`DESIGN.md`) and synchronizes `themeMode` (`LIGHT | DARK | SYSTEM`), `locale` (`EN | MY`), and bilingual Burmese/English product and ledger descriptions from backend preference endpoints.

### 2. Symmetrical Server-Persisted Preferences Preserving Credential RLS

- **Staff & Platform Users (`platform.user_preferences`)**:
  - One-to-one with `platform.users` (`user_id UUID PRIMARY KEY REFERENCES platform.users(id) ON DELETE RESTRICT`).
  - Stores `navigation_layout` (`NavigationLayout`), `theme_mode` (`ThemePreference`), `locale` (`AppLocale`), `table_density` (`TableDensity`), `default_workspace_mode` (`WorkspaceMode`), `sidebar_collapsed` (`BOOLEAN`), `created_at`, and `updated_at`.
  - Granted `SELECT, INSERT, UPDATE` to `retail_erp_app` (matching `platform.users`), served via `GET /api/v1/users/me/preferences` and `PATCH /api/v1/users/me/preferences` (`@RequireAudience("STAFF", "PRE_TENANT_STAFF")`), and hydrated into `AuthSessionResponseDto` and `GET /api/v1/auth/me`.
- **Customer Portal Users (`business.customer_user_preferences`)**:
  - Dedicated tenant-owned table (`id`, `tenant_id`, `customer_id`, `customer_user_id`, `theme_mode`, `locale`, `created_at`, `updated_at`) with composite foreign keys `(tenant_id, customer_id) -> business.customers(tenant_id, id)` and `(tenant_id, customer_user_id) -> business.customer_users(tenant_id, id)`, plus `UNIQUE (tenant_id, customer_user_id)`.
  - Enforces `FORCE ROW LEVEL SECURITY` where `CUSTOMER` sessions (`app.actor_type = 'CUSTOMER'`) have `SELECT, INSERT, UPDATE` strictly scoped to `tenant_id = NULLIF(current_setting('app.current_tenant_id', true), '')::uuid AND customer_id = NULLIF(current_setting('app.current_customer_id', true), '')::uuid`, while `DELETE` remains restricted to `STAFF | SYSTEM`.
  - Exposed via `PATCH /api/v1/portal/me/preferences` and embedded in `GET /api/v1/portal/me` (`PortalProfileResponseDto`) and `GET /api/v1/auth/me` (`AuthMeResponseDto`).
  - **Security Rationale**: Storing customer preferences in `business.customer_user_preferences` rather than adding writable preference columns to `business.customer_users` keeps the credential table (`passcode_hash`, `locked_until`, `failed_login_attempts`) 100% read-only for `CUSTOMER` RLS sessions.
- **Browser Cookie Mirror Rule**: No server preference relies on browser `localStorage` as truth. A lightweight, non-authoritative browser cookie mirror (`retail_erp_theme_hint`) may optionally prevent dark-mode FOUC during SSR hydration, but PostgreSQL always wins immediately once `/auth/me` or `/users/me/preferences` resolves.

### 3. Isolated Tenant Workspaces (`LIVE`, `UAT`, `DEMO`) & Immutable Workspace Rotation

- Extend `platform.tenants` with:
  - `name_secondary` (`VARCHAR(160)` nullable — e.g., `ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`)
  - `workspace_mode` (`WorkspaceMode` enum: `LIVE | UAT | DEMO`, default `LIVE`)
  - `organization_group_slug` (`VARCHAR(64)` nullable — e.g., `'duwun-star'`)
  - `is_archived_workspace` (`BOOLEAN`, default `false`)
- Seed three PostgreSQL-RLS-isolated tenant workspaces under `organization_group_slug = 'duwun-star'`:
  - `duwun-star` (`LIVE`): Clean production-ready shop workspace for Duwun Star with base units, roles, and chart structure (never resettable via demo reset APIs).
  - `duwun-star-uat` (`UAT`): User Acceptance Testing sandbox mirroring realistic electrical catalog & test transactions.
  - `duwun-star-demo` (`DEMO`): Rich demonstration dataset showcasing Duwun Star Burmese electrical products, multi-unit conversions, POS sales, partial payments, credit notes, expenses, and customer loyalty accounts.
- Workspace switching reuses `POST /api/v1/auth/staff/switch-tenant` so the server re-issues audience/tenant-bound JWTs and cookies against the selected tenant UUID under full PostgreSQL `FORCE ROW LEVEL SECURITY` isolation.
- When `POST /api/v1/auth/staff/login` omits `tenantSlug`, if a staff user holds multiple active memberships sharing one single non-null `organization_group_slug`, the backend automatically activates the membership matching `user_preferences.defaultWorkspaceMode` (falling back to `LIVE`), while preserving `requiresTenantSelection: true` (`PRE_TENANT_STAFF`) whenever a user spans unrelated shops (`organization_group_slug` null or distinct).
- **Immutable Workspace Rotation (`POST /api/v1/settings/demo-workspace/reset`)**:
  - Per `ADR-0004`, finalized invoices, invoice items, payments, receipts, expenses, inventory movements, loyalty transactions, and audit logs are protected by PostgreSQL immutability triggers (`enforce_invoice_immutability`, `enforce_payment_immutability`, `protect_expense_immutability`) and `REVOKE UPDATE, DELETE` grants on `retail_erp_app`.
  - Therefore, resetting a `DEMO` or `UAT` workspace **MUST NEVER run `DELETE`/`TRUNCATE` against immutable ledgers or alter/disable immutability triggers**. Instead, the backend (`settings` + `platform` + `auth`) performs an **Immutable Workspace Rotation** inside a privileged platform rotation service guarded by:
    1. `@RequireAudience("STAFF")` and `@RequirePermissions("settings.write")`,
    2. Explicit verification that the caller's `TenantMembership.isOwner === true`, and
    3. Hard domain rejection (`403 LIVE_WORKSPACE_RESET_FORBIDDEN`) if `tenant.workspaceMode === 'LIVE'`.
  - The rotation executes atomically:
    1. Validates confirmation phrase and preset (`FULL_DEMO_DATA` or `CLEAN_MASTER_ONLY`).
    2. Archives the retiring workspace (`slug = '<slug>-retired-<shortUuid>'`, `status = 'SUSPENDED'`, `is_archived_workspace = true`), suspends its `TenantMembership` rows, and revokes its `auth_refresh_tokens`.
    3. Creates a fresh `Tenant` UUID holding the canonical slug (`duwun-star-demo` or `duwun-star-uat`) and `workspace_mode`, provisions memberships for active organization owners/staff (preserving existing role codes and branch scoping), seeds the requested preset cleanly inside `UnitOfWork`, writes an append-only `PlatformAuditLog` (`action = 'DEMO_WORKSPACE_RESET'`), and returns a newly minted `AuthSessionResponseDto` (plus rotated cookies on Web) for the new tenant UUID.

### 4. Bilingual Burmese + English Master Data & Typography Standards

- Add nullable `name_secondary` (`VARCHAR`) across tenant/master-data entities: `tenants` (`160`), `branches` (`160`), `categories` (`120`), `brands` (`120`), `units` (`80`), `products` (`200`), `customers` (`160`), `suppliers` (`160`), and `expense_categories` (`120`).
- All create/update API services preserve exact user-entered Myanmar display spelling while also canonicalizing common keyboard/encoding variants (e.g., `၀` `U+1040` vs. `ဝ` `U+101D` and `င့်` vs. `င့်` diacritic order alongside Unicode NFC) so Zawgyi-free Unicode Burmese strings sort and match reliably across macOS, Windows, iOS, and Android.
- Search filters (`search` query param) match case-insensitively (`ILIKE`) across `name`, `name_secondary`, and `sku`/`code`/`phone`/`barcode`, handling `၀`/`ဝ` and `င့်`/`င့်` keyboard equivalence seamlessly.
- `InvoiceItem.descriptionSnapshot` captures bilingual text as `"${product.name} / ${product.nameSecondary}"` (truncated safely to 255 Unicode code points when `nameSecondary` is set) so historical finalized invoices remain human-readable regardless of later catalog renames or locale switches.
- UI stylesheets bundle/configure Myanmar Unicode font stacks (`Noto Sans Myanmar`, `Pyidaungsu`, `Myanmar Sangam MN`, sans-serif) with relaxed line-height (`1.55`–`1.65`) when active locale is `MY` or inside bilingual master-data cells, while preserving `tabular-nums` (`font-variant-numeric: tabular-nums` / `FontFeature.tabularFigures()`) on all money, quantity, and KPI cells.

### 5. Modular Monolith Boundary Preservation (`ADR-0002`)

- All Milestone 7 capabilities reside strictly within existing NestJS bounded modules (`users`, `auth`, `customers`, `reports`, `settings`, `branches`, `products`, `categories`, `brands`, `units`, `suppliers`, `expenses`, `imports`, `invoices`, `platform`, `audit-logs`). No new top-level module is introduced.

## Consequences

- **Positive**:
  - Enterprise ERP look-and-feel with zero sacrifice of multi-tenant security, decimal precision (`NUMERIC(18, 4)`), or immutable audit/financial ledgers.
  - True cross-device continuity: switching to Dark Mode, Myanmar (`MY`), or `TILES` layout persists immediately in PostgreSQL for every subsequent session on any browser or mobile device.
  - Zero risk of accidental data loss in Production (`LIVE`): environment workspaces are separated by distinct `tenant_id`s + `FORCE ROW LEVEL SECURITY`, and reset triggers fail closed (`403`) on `LIVE`.
  - Clean separation between authentication credentials (`customer_users`) and user UI preferences (`customer_user_preferences`).
- **Negative / Trade-offs**:
  - Retired `DEMO`/`UAT` workspace rows accumulate gently over repeated resets; a future scheduled retention/cleanup job in the DevOps plane can purge retired `DEMO` rows older than N days via privileged maintenance scripts when desired.
  - All future Web and Mobile features must supply both `en` and `my` translation keys and avoid hardcoded English status/navigation strings.

## Alternatives Considered

1. **Browser `localStorage` for Theme, Layout & Language**: Rejected because preferences reset across browsers/devices and were explicitly forbidden by Project Owner requirement `OBD-12`.
2. **Storing `is_demo` Row Flag Inside a Single Production Tenant**: Rejected because mixing demo and live sales/stock inside one `tenant_id` compromises inventory valuation (WAC), invoice sequence numbering, financial audit integrity, and risks human error.
3. **`DELETE` / `TRUNCATE` Inside Demo Reset Endpoint**: Rejected because `ADR-0004` forbids deleting or mutating finalized invoices, payments, receipts, expenses, inventory movements, and audit logs at both PostgreSQL trigger and privilege levels. Immutable Workspace Rotation preserves 100% ledger immutability.
4. **Adding `preferred_locale` / `preferred_theme_mode` Directly onto `business.customer_users`**: Rejected because `customer_users` holds `passcode_hash` and lockout counters and is intentionally locked down against `CUSTOMER` `UPDATE` statements under RLS.
