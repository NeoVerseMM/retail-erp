# Milestone 7 Implementation Plan — Duwun Star ERP UX, Dashboard, Server Preferences, Workspaces & EN/MY Localization

**Status:** Completed & Verified (2026-11-22)  
**Target Pilot Shop:** **`Duwun Star`** (`ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်`)  
**Architecture Decision Record:** [ADR-0009](../adr/ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md)  
**Prerequisites:**

1. Milestones 1–6 implemented and verified (`HEAD` + local PostgreSQL `retail_erp_dev`).
2. Project Owner review and explicit start approval for Milestone 7 (`A4`).

---

## Locked Business & UX Decisions (`OBD-11..17` & Owner Clarifications `A1..A4`)

| ID              | Decision Summary                                                                                                                                                                                                                                                                                                                                                                                              | Scope                                                             |
| :-------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | :---------------------------------------------------------------- |
| `OBD-11` (`A2`) | **Web Admin ERP (`apps/web`)** implements three user-selectable industry-standard navigation layouts — **Drawer (`DRAWER`)**, **Top Menu (`TOP_MENU`)**, and **Tiles / Launchpad (`TILES`)** — plus table density (`COMFORTABLE` / `COMPACT`) and `Cmd/Ctrl + K` command palette. **Flutter Mobile (`apps/mobile`)** preserves its unified Material 3 `NavigationBar` (`DESIGN.md`).                          | `apps/web`, `apps/api` (`users`), `prisma`                        |
| `OBD-12`        | **100% Server-Persisted Preferences**: UI layout, theme (`LIGHT`/`DARK`/`SYSTEM`), language (`EN`/`MY`), table density, collapsed rail state, and default workspace mode are persisted in PostgreSQL (`platform.user_preferences` for Staff; `business.customer_user_preferences` for Customer Portal), never browser-only `localStorage`.                                                                    | `prisma`, `users`, `auth`, `customers`, `apps/web`, `apps/mobile` |
| `OBD-13`        | **Executive & Operational ERP Dashboard**: Replace `/admin` placeholder with a real-time executive dashboard powered by `GET /api/v1/reports/dashboard` (KPIs, 7/30-day revenue vs expense trend, payment mix, top Burmese/English products, low-stock alerts, recent finalized invoices) with graceful operational fallback when a staff role lacks `reports.read`.                                          | `reports`, `apps/web` (`/admin`)                                  |
| `OBD-14` (`A1`) | **Isolated Environment Workspaces (`LIVE`, `UAT`, `DEMO`)**: `duwun-star` (`LIVE`), `duwun-star-uat` (`UAT`), and `duwun-star-demo` (`DEMO`) run as isolated PostgreSQL RLS tenants under `organization_group_slug = 'duwun-star'`. Settings & the global top header provide 1-click workspace switching (`switch-tenant`) plus an **Immutable Workspace Rotation** Demo/UAT Reset (`403` blocked on `LIVE`). | `prisma`, `auth`, `settings`, `platform`, `apps/web`              |
| `OBD-15`        | **ERP Standard Naming Conventions**: All menus, page headers, table columns, settings groups, KPIs, and document statuses follow Tier-1 ERP terminology (`Goods Receipt`, `Accounts Receivable`, `Accounts Payable`, `Weighted Average Cost`, `Audit Trail`, etc.) across both `EN` and `MY`.                                                                                                                 | `apps/web`, `apps/mobile`, `docs/`                                |
| `OBD-16`        | **Dark, Light & System Theme Modes**: Full accessible Dark/Light/System theming on Web Admin (Tailwind CSS 4 `@custom-variant dark` + WCAG AA contrast) and Flutter Mobile (`DESIGN.md` tokens), synced with PostgreSQL preferences.                                                                                                                                                                          | `apps/web`, `apps/mobile`, `users`, `customers`                   |
| `OBD-17` (`A3`) | **English (`EN`) & Myanmar (`MY`) Localization + Bilingual Burmese Catalog**: Complete `EN`/`MY` UI translation dictionaries, Myanmar Unicode script typography (`Noto Sans Myanmar` / `Pyidaungsu`, `line-height >= 1.55`), and optional `nameSecondary` bilingual fields across master data (`Product`, `Category`, `Brand`, `Unit`, `Customer`, `Supplier`, `Branch`, `ExpenseCategory`, `Tenant`).        | `prisma`, `apps/api`, `apps/web`, `apps/mobile`, `imports`        |

---

## 1. Milestone Scope (`M7.1` – `M7.8`)

1. **`M7.1` — Database Schema, RLS & Duwun Star Multi-Workspace Seed (`0009`)**:
   - Add enums `WorkspaceMode`, `NavigationLayout`, `ThemePreference`, `AppLocale`, `TableDensity`.
   - Create `platform.user_preferences` (Staff/Platform preferences) and `business.customer_user_preferences` (Customer Portal preferences with strict `tenant_id + customer_id` `FORCE ROW LEVEL SECURITY`).
   - Extend `platform.tenants` (`name_secondary`, `workspace_mode`, `organization_group_slug`, `is_archived_workspace`) and 8 master-data tables with `name_secondary` + supporting search indexes.
   - Extend `prisma/seed.ts` (preserving `pilot-electronics` for existing M1–M6 regression stability) to provision **`Duwun Star`** (`duwun-star` `LIVE`, `duwun-star-uat` `UAT`, `duwun-star-demo` `DEMO`), realistic Burmese electrical product catalog, unit conversions (`ခွေ -> မီတာ`, `ဘူး -> လုံး`), and seeded owner/manager/cashier + customer accounts.
2. **`M7.2` — Server Preferences & Session Hydration (`apps/api`)**:
   - Add `UserPreferencesController` (`GET /api/v1/users/me/preferences`, `PATCH /api/v1/users/me/preferences`) inside the existing `users` module supporting `"STAFF"` and `"PRE_TENANT_STAFF"`.
   - Extend `PortalCustomersController` with `PATCH /api/v1/portal/me/preferences` and include `preferences` in `GET /api/v1/portal/me`.
   - Hydrate `preferences`, `tenant.workspaceMode`, `tenant.nameSecondary`, and `tenant.organizationGroupSlug` into `AuthSessionResponseDto` (`/auth/staff/login`, `/auth/staff/switch-tenant`, `/auth/refresh`, `/auth/portal/login`) and `AuthMeResponseDto` (`/auth/me`), filtering retired archived workspaces out of active memberships.
   - Update `staffLogin` multi-tenant auto-resolution: if `tenantSlug` is omitted and all active memberships belong to one shared `organizationGroupSlug`, select the membership matching `user_preferences.defaultWorkspaceMode` (falling back to `LIVE`).
3. **`M7.3` — Executive & Operational Dashboard API (`reports` module)**:
   - Implement `GET /api/v1/reports/dashboard` (`fromDate`, `toDate`, `branchId?`) inside `UnitOfWork` RLS returning:
     - Financial KPIs (Net Sales Revenue, Collected Cash/Bank, Outstanding AR, Outstanding AP, Operating Expenses, Estimated WAC Gross Margin),
     - Operational Alerts (Low-Stock SKU count & top alerts, Pending Draft/Unreceived Purchases, Overdue Invoices count),
     - Daily Sales vs. Expenses series (time-bucketed strings preserving exact `MMK` decimal formatting),
     - Payment Method Mix, Top Selling Bilingual Products, and Recent Finalized Invoices.
4. **`M7.4` — Workspace Switcher & Immutable Demo Reset (`settings` + `platform`)**:
   - Implement `POST /api/v1/settings/demo-workspace/reset` guarded by `@RequireAudience("STAFF")`, `@RequirePermissions("settings.write")`, explicit `TenantMembership.isOwner === true`, and hard domain rejection (`403 LIVE_WORKSPACE_RESET_FORBIDDEN`) on any `LIVE` tenant.
   - Execute **Immutable Workspace Rotation** (`ADR-0009`): archive old `DEMO`/`UAT` workspace (`isArchivedWorkspace = true`, `status = 'SUSPENDED'`, suffix retired slug), create a clean new `Tenant` UUID owning the canonical slug, clone org memberships/roles, re-seed Duwun Star demo catalog/transactions (`FULL_DEMO_DATA` or `CLEAN_MASTER_ONLY`), log `DEMO_WORKSPACE_RESET` in `platform.platform_audit_logs`, and return rotated `AuthSessionResponseDto`.
5. **`M7.5` — Bilingual Master Data, Search, Snapshots & Excel Imports (`apps/api`)**:
   - Add optional normalized `nameSecondary` (`string | null`) across DTOs/services/repositories for `products`, `categories`, `brands`, `units`, `customers`, `suppliers`, `branches`, and `expenses` (categories).
   - Update repository search filters to match across `name`, `nameSecondary`, and `sku`/`code`/`phone`, treating common Burmese keyboard variants (`၀` `U+1040` <-> `ဝ` `U+101D` and `င့်` <-> `င့်` diacritic order) equivalently during search while preserving exact user-entered display spelling.
   - Update `invoices` / `sales` snapshot formatter so `InvoiceItem.descriptionSnapshot` preserves `"${name} / ${nameSecondary}"` (when `nameSecondary` is present, capped cleanly to 255 characters).
   - Extend `imports` CSV/XLSX parser headers to accept bilingual columns (`name_secondary`, `burmese_name`, `secondary_name`) while keeping formula-injection sanitization.
6. **`M7.6` — Next.js 16 Enterprise ERP Shells, Dark Mode, EN/MY I18n & Dashboard UI (`apps/web`)**:
   - Before writing Web UI code, consult the `modern-web-guidance` skill guides for dark mode, dialogs/modals, command menus, and responsive dense tables.
   - Configure `apps/web/next.config.ts` (`agentRules: false`) and remove Next.js auto-generated `apps/web/AGENTS.md`.
   - Load `Noto Sans Myanmar` font fallback + configure Tailwind CSS 4 `@custom-variant dark` + semantic CSS custom properties for accessible Light & Dark surfaces (`color-scheme: light dark`), Myanmar typography (`line-height: 1.6`), and `tabular-nums`.
   - Build `PreferencesProvider` (persisting optimistically + rolling back cleanly on API failure) and `I18nProvider` (`en.ts` & `my.ts` dictionaries + formatted date/currency helpers).
   - Implement the 3 selectable `(admin)` shells (`DrawerShell`, `TopMenuShell`, `TilesShell`), persistent Workspace Environment Bar (`LIVE` badge, `UAT` indigo bar, `DEMO` amber bar + reset trigger), `Cmd/Ctrl + K` Quick Command Palette, `/admin` Executive Dashboard (and role-safe quick launcher when `reports.read` is absent), Settings UI Controls (Appearance, Navigation Shell, Language, Workspace Switcher & Demo Reset confirmation dialog), and standardized ERP labels/bilingual displays across all 16 `(admin)` modules.
7. **`M7.7` — Flutter 3.50 Mobile Sync & Burmese Typography (`apps/mobile`)**:
   - Update `apps/mobile/DESIGN.md` with Myanmar script typography rules (`line-height >= 1.55`, `Noto Sans Myanmar` / `Myanmar Sangam MN` fallback) and Server Preferences sync contract.
   - Add `PreferencesController` syncing `themeMode` (`LIGHT`/`DARK`/`SYSTEM`) and `locale` (`EN`/`MY`) with `PATCH /api/v1/portal/me/preferences` (Customer Portal) or `PATCH /api/v1/users/me/preferences` (Staff Mobile Mode), plus instant language/theme toggles in Customer Overview & Staff drawers/settings.
   - Supply complete `en` and `my` localization strings across Customer Portal and Staff Mobile POS/Inventory/Invoices/Receipts, rendering bilingual `name` + `nameSecondary` cleanly in product pickers, carts, invoices, and receipts.
8. **`M7.8` — Automated Security, RLS, E2E & Accessibility Verification Gate**:
   - Integration tests (`retail_erp_app`): cross-tenant + cross-customer RLS isolation on `business.customer_user_preferences`, `CUSTOMER` cannot mutate `customer_users` credentials, `PRE_TENANT_STAFF` & `STAFF` preference scoping, `403` denial when non-owner or `LIVE` tenant calls `demo-workspace/reset`, post-rotation session continuity and zero stale access to retired `DEMO` tokens, Burmese Unicode NFC search, and `GET /api/v1/reports/dashboard` aggregation accuracy.
   - Playwright E2E: switching between `DRAWER`, `TOP_MENU`, and `TILES`; Light/Dark toggle; `EN`/`MY` toggle persisting across full page reload/fresh session; switching `LIVE` <-> `DEMO` workspace banner; Demo Reset (`DEMO` succeeds, `LIVE` blocked); and bilingual Burmese product creation -> POS checkout -> invoice snapshot.
   - Flutter `3.50.1` widget & accessibility tests: Light + Dark contrast and `2.0x` textScale layout safety using realistic Burmese electrical product strings (`ကြေးကြိုး ၂.၅ မီလီ`) with zero overflow or clipped diacritics.
   - Formal sign-offs from `security-reviewer` and `flutter_a11y_agent`.

---

## 2. Prisma Schema & Migration `0009` Specification

### 2.1 New Enums (`platform` schema)

```prisma
enum WorkspaceMode {
  LIVE
  UAT
  DEMO

  @@schema("platform")
}

enum NavigationLayout {
  DRAWER
  TOP_MENU
  TILES

  @@schema("platform")
}

enum ThemePreference {
  LIGHT
  DARK
  SYSTEM

  @@schema("platform")
}

enum AppLocale {
  EN
  MY

  @@schema("platform")
}

enum TableDensity {
  COMFORTABLE
  COMPACT

  @@schema("platform")
}
```

### 2.2 New & Updated Tables

| Schema     | Table / Model                                                                                                         | Columns / Changes                                                                                                                                                                                                                                                  | Indexes, Constraints & Security Policies                                                                                                                                                                                                                                                                                                                                                     |
| :--------- | :-------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `platform` | `tenants` (`Tenant`)                                                                                                  | Add `name_secondary VARCHAR(160)`, `workspace_mode WorkspaceMode DEFAULT 'LIVE'`, `organization_group_slug VARCHAR(64)`, `is_archived_workspace BOOLEAN DEFAULT false`                                                                                             | Index `(organization_group_slug, workspace_mode)` and `(is_archived_workspace, status)`.                                                                                                                                                                                                                                                                                                     |
| `platform` | `user_preferences` (`UserPreference`)                                                                                 | `user_id UUID PK` (FK -> `platform.users.id`), `navigation_layout` (`DRAWER`), `theme_mode` (`SYSTEM`), `locale` (`EN`), `table_density` (`COMFORTABLE`), `default_workspace_mode` (`LIVE`), `sidebar_collapsed BOOLEAN DEFAULT false`, `created_at`, `updated_at` | `GRANT SELECT, INSERT, UPDATE ON TABLE "platform"."user_preferences" TO retail_erp_app;`                                                                                                                                                                                                                                                                                                     |
| `business` | `customer_user_preferences` (`CustomerUserPreference`)                                                                | `id UUID PK`, `tenant_id UUID`, `customer_id UUID`, `customer_user_id UUID`, `theme_mode ThemePreference DEFAULT 'SYSTEM'`, `locale AppLocale DEFAULT 'EN'`, `created_at`, `updated_at`                                                                            | `UNIQUE (tenant_id, customer_user_id)`. Composite FKs `(tenant_id, customer_id) -> customers(tenant_id, id)` and `(tenant_id, customer_user_id) -> customer_users(tenant_id, id)`. **`FORCE ROW LEVEL SECURITY`**: `CUSTOMER` allowed `SELECT/INSERT/UPDATE` strictly matching `tenant_id` AND `customer_id`; `STAFF \| SYSTEM` full tenant scope; `DELETE` restricted to `STAFF \| SYSTEM`. |
| `business` | Master Data (`branches`, `categories`, `brands`, `units`, `products`, `customers`, `suppliers`, `expense_categories`) | Add nullable `name_secondary VARCHAR(80..200)` (`Branch` `160`, `Category` `120`, `Brand` `120`, `Unit` `80`, `Product` `200`, `Customer` `160`, `Supplier` `160`, `ExpenseCategory` `120`)                                                                        | Add B-tree indexes `(tenant_id, name_secondary)` on `products` and `customers`; preserve existing `(tenant_id, name)` and unique constraints.                                                                                                                                                                                                                                                |

### 2.3 Seeded Duwun Star Multi-Workspace & Burmese Catalog (`prisma/seed.ts`)

Retain existing `pilot-electronics` seed records so Milestone 1–6 automated test suites continue passing unchanged, and add **Duwun Star** (`organizationGroupSlug: "duwun-star"`, currency `MMK`, `currencyScale: 0`, `timezone: "Asia/Yangon"`):

- **Workspaces**:
  - `duwun-star` (`WorkspaceMode.LIVE`): `Duwun Star` / `ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်` — clean master units/roles, zero demo invoices.
  - `duwun-star-uat` (`WorkspaceMode.UAT`): `Duwun Star — UAT Sandbox` / `ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင် (UAT စမ်းသပ်ခန်း)` — catalog + sample UAT testing orders.
  - `duwun-star-demo` (`WorkspaceMode.DEMO`): `Duwun Star — Demo Workspace` / `ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင် (Demo နမူနာဒေတာ)` — full electrical retail showcase dataset.
- **Staff & Customer Accounts**:
  - `owner@duwun-star.local` (Owner across `duwun-star`, `duwun-star-uat`, `duwun-star-demo`, default `EN`/`LIGHT`/`DRAWER`)
  - `manager@duwun-star.local` (Shop Manager across all 3 workspaces)
  - `cashier@duwun-star.local` (Counter Cashier across all 3 workspaces)
  - Customer Portal demo contractor (`09400000001` / `ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)` on `duwun-star-demo`, passcode `246810`)
- **Sample Bilingual Electrical Catalog (`DEMO` & `UAT`)**:

| SKU          | Primary Name (`name` — Burmese) | Secondary Name (`nameSecondary` — English) | Base Unit (`name` / `nameSecondary`) | Pack Conversion                |
| :----------- | :------------------------------ | :----------------------------------------- | :----------------------------------- | :----------------------------- |
| `DW-CBL-25`  | `ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)`       | `2.5mm Pure Copper Cable (90m Roll)`       | `မီတာ` / `Meter`                      | `1 ခွေ (Roll) = 90 မီတာ (Meter)` |
| `DW-LED-12W` | `LED မီးသီး 12W (အဖြူရောင်)`        | `12W Daylight LED Bulb`                    | `လုံး` / `Piece`                       | `1 ဖာ (Box) = 12 လုံး (Piece)`   |
| `DW-MCB-32A` | `မိန်းခလုတ် 32A 2-Pole MCB`         | `32A 2-Pole Circuit Breaker`               | `လုံး` / `Piece`                       | —                              |
| `DW-CLP-06M` | `ဝါယာကလစ် 6mm (၁၀၀ ပါဘူး)`        | `6mm Nail Cable Clips (Box of 100)`        | `ဘူး` / `Box`                         | —                              |
| `DW-EXT-05M` | `၃ ပေါက် မီးပလပ်ခုံ (5m ကြိုးပါ)`      | `3-Gang Extension Socket (5m Cord)`        | `ခု` / `Unit`                         | —                              |
| `DW-PVC-075` | `PVC မီးပိုက် 3/4 လက်မ (10 ပေ)`      | `3/4" PVC Electrical Conduit (10ft)`       | `ချောင်း` / `Length`                  | `1 စည်း (Bundle) = 25 ချောင်း`   |

---

## 3. Backend REST API & OpenAPI 3.1 Contracts

All endpoints obey existing DTO validation (`whitelist: true, forbidNonWhitelisted: true`), `UnitOfWork` RLS transactions, and `@retail-erp/api-contracts` OpenAPI regeneration:

| Method & Path                                | Audience / Guard                                                                           | Request / Query DTO                                                                                                                      | Response DTO & Behavior                                                                                                                                                                                                        |
| :------------------------------------------- | :----------------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /api/v1/users/me/preferences`           | `STAFF`, `PRE_TENANT_STAFF` (`UserPreferencesController`)                                  | —                                                                                                                                        | `UserPreferencesDto` (creates/returns defaults cleanly if no row exists yet).                                                                                                                                                  |
| `PATCH /api/v1/users/me/preferences`         | `STAFF`, `PRE_TENANT_STAFF` (`UserPreferencesController`)                                  | `UpdateUserPreferencesDto` (`navigationLayout?`, `themeMode?`, `locale?`, `tableDensity?`, `defaultWorkspaceMode?`, `sidebarCollapsed?`) | `UserPreferencesDto` persisted to `platform.user_preferences`.                                                                                                                                                                 |
| `GET /api/v1/portal/me`                      | `CUSTOMER`                                                                                 | —                                                                                                                                        | `PortalProfileResponseDto` expanded with `preferences: PortalPreferencesDto` + `tenant.nameSecondary`.                                                                                                                         |
| `PATCH /api/v1/portal/me/preferences`        | `CUSTOMER`                                                                                 | `UpdatePortalPreferencesDto` (`themeMode?`, `locale?`)                                                                                   | `PortalPreferencesDto` persisted inside customer RLS `UnitOfWork` to `business.customer_user_preferences`.                                                                                                                     |
| `GET /api/v1/auth/me` & Auth Session DTOs    | Existing guards                                                                            | Existing login / switch-tenant / refresh DTOs                                                                                            | `AuthSessionResponseDto` & `AuthMeResponseDto` include `preferences` + `tenant.workspaceMode`, `tenant.nameSecondary`, `tenant.organizationGroupSlug`. Memberships filter out `isArchivedWorkspace = true`.                    |
| `GET /api/v1/reports/dashboard`              | `STAFF` + `@RequirePermissions("reports.read")`                                            | `DashboardQueryDto` (`fromDate`, `toDate`, `branchId?`)                                                                                  | `DashboardSummaryResponseDto` (financial KPIs, alerts, sales vs expenses series, payment mix, top bilingual products, recent invoices).                                                                                        |
| `POST /api/v1/settings/demo-workspace/reset` | `STAFF` + `@RequirePermissions("settings.write")` + `isOwner` + `workspaceMode !== "LIVE"` | `ResetDemoWorkspaceDto` (`preset: "FULL_DEMO_DATA" \| "CLEAN_MASTER_ONLY"`, `confirmationText: string`)                                  | Rotates retired `DEMO`/`UAT` workspace immutably, re-seeds fresh tenant with canonical slug, rotates refresh token/cookie, returns `AuthSessionResponseDto`. Returns `403 LIVE_WORKSPACE_RESET_FORBIDDEN` if called on `LIVE`. |
| Master-Data Create / Update Endpoints        | Existing RBAC permissions                                                                  | Optional `nameSecondary?: string \| null` across Product, Category, Brand, Unit, Customer, Supplier, Branch, ExpenseCategory DTOs        | Normalized to Unicode NFC (`nameSecondary`); search matches `name` OR `nameSecondary` OR code/SKU/phone.                                                                                                                       |

---

## 4. ERP Standard Naming Convention & `EN` / `MY` Terminology Matrix

Every menu item, route header, KPI card, setting, and status badge in `apps/web` and `apps/mobile` aligns to Tier-1 ERP naming (English + natural Unicode Myanmar):

### 4.1 Functional Domains & All 16 Web Admin Modules

| ERP Functional Domain | Route               | Standard ERP Label (`EN`)               | Standard ERP Label (`MY`)      | Required Permission(s)                                                      |
| :-------------------- | :------------------ | :-------------------------------------- | :----------------------------- | :-------------------------------------------------------------------------- |
| **Executive**         | `/admin`            | Executive Dashboard                     | အမှုဆောင် ဒက်ရှ်ဘုတ်                   | All authenticated staff (KPI visibility RBAC-aware)                         |
| **Sales & POS**       | `/admin/pos`        | Point of Sale (POS)                     | အရောင်းကောင်တာ (POS)             | `sales.create`                                                              |
| **Sales & POS**       | `/admin/invoices`   | Sales Invoices & Returns                | အရောင်းဘောင်ချာနှင့် ကုန်ပြန်သွင်းမှု      | `invoices.read`                                                             |
| **Sales & POS**       | `/admin/payments`   | Customer Receipts & Payments            | ဖောက်သည် ငွေလက်ခံဖြတ်ပိုင်းများ         | `receipts.read`                                                             |
| **Supply Chain**      | `/admin/catalog`    | Product Master & Units                  | ကုန်ပစ္စည်း စာရင်းနှင့် ယူနစ်များ        | `products.read`                                                             |
| **Supply Chain**      | `/admin/inventory`  | Inventory Control & Stock Ledger        | ကုန်လက်ကျန် ထိန်းချုပ်မှုနှင့် စတော့စာရင်း    | `inventory.read`                                                            |
| **Supply Chain**      | `/admin/purchases`  | Procurement, Goods Receipts & Suppliers | ဝယ်ယူမှု၊ ကုန်လက်ခံမှုနှင့် ပေးသွင်းသူများ     | `purchases.read`                                                            |
| **CRM & Loyalty**     | `/admin/customers`  | Customer Directory & Credit             | ဖောက်သည် စာရင်းနှင့် အကြွေးကန့်သတ်ချက်    | `customers.read`                                                            |
| **CRM & Loyalty**     | `/admin/loyalty`    | Loyalty Programs & Point Ledger         | သစ္စာရှိ အမှတ်စနစ်နှင့် အမှတ်စာရင်း        | `customers.read`                                                            |
| **Finance & BI**      | `/admin/expenses`   | Operating Expenses                      | လုပ်ငန်းသုံး ကုန်ကျစရိတ်များ            | `expenses.write` \|\| `reports.read`                                        |
| **Finance & BI**      | `/admin/reports`    | Financial & Operational Reports         | ဘဏ္ဍာရေးနှင့် လုပ်ငန်းအစီရင်ခံစာများ     | `reports.read`                                                              |
| **Administration**    | `/admin/branches`   | Branches & Warehouses                   | ဆိုင်ခွဲများနှင့် ဂိုဒေါင်များ            | `branches.read`                                                             |
| **Administration**    | `/admin/users`      | Users, Roles & Access Control           | ဝန်ထမ်းများနှင့် လုပ်ပိုင်ခွင့် စီမံခန့်ခွဲမှု      | `users.read`                                                                |
| **Administration**    | `/admin/imports`    | Data Migration & Bulk Imports           | ဒေတာ ပြောင်းရွှေ့မှုနှင့် Excel သွင်းခြင်း | `settings.read` \|\| `invoices.finalize`                                    |
| **Administration**    | `/admin/settings`   | System Configuration & Workspaces       | စနစ် ဆက်တင်နှင့် လုပ်ငန်းခွင်များ         | `settings.read` \|\| `roles.read` \|\| All (`Personal Preferences` section) |
| **Administration**    | `/admin/audit-logs` | Security Audit Trail                    | လုံခြုံရေး စစ်ဆေးမှု မှတ်တမ်း            | `audit_logs.read`                                                           |

> **Note on Personal Preferences Accessibility**: Every authenticated staff member (including Cashiers lacking `settings.read`) can open the **My Preferences & Workspace** drawer/section from the top utility bar or `/admin/settings` personal tab (`GET/PATCH /api/v1/users/me/preferences`), while tenant fiscal settings, sequences, and Demo Reset remain gated behind `settings.read` / `settings.write` / `isOwner`.

### 4.2 Core ERP Domain Terms & Document Statuses

| Concept Key                       | Standard ERP English                                | Standard Myanmar (`MY`)                                                |
| :-------------------------------- | :-------------------------------------------------- | :--------------------------------------------------------------------- |
| Accounts Receivable               | Accounts Receivable (AR)                            | ရရန်ရှိ ကြွေးမြီ (AR)                                                       |
| Accounts Payable                  | Accounts Payable (AP)                               | ပေးရန်ရှိ ကြွေးမြီ (AP)                                                     |
| Weighted Average Cost             | Weighted Average Cost (WAC)                         | ပျမ်းမျှအလေးချိန် ကုန်ကျစရိတ် (WAC)                                            |
| Goods Receipt                     | Goods Receipt / Receiving                           | ကုန်ပစ္စည်း လက်ခံခြင်း                                                        |
| Stock Adjustment                  | Stock Adjustment                                    | ကုန်လက်ကျန် ပြင်ဆင်ချက်                                                       |
| Credit Note                       | Customer Credit Note                                | ဖောက်သည် ခရက်ဒစ်မှတ်စု                                                        |
| `LIVE` / `UAT` / `DEMO`           | Production (Live) / UAT Sandbox / Demo Data         | ပင်မလုပ်ငန်းခွင် (Live) / UAT စမ်းသပ်ခန်း / နမူနာဒေတာ (Demo)                     |
| `DRAWER` / `TOP_MENU` / `TILES`   | Sidebar Drawer / Top Navigation Menu / Module Tiles | ဘေးဘား မီနူး (Drawer) / ထိပ်တန်း မီနူး (Top Menu) / မော်ဂျူး ကတ်ပြားများ (Tiles) |
| `LIGHT` / `DARK` / `SYSTEM`       | Light Mode / Dark Mode / System Default             | အလင်းမုဒ် (Light) / အမှောင်မုဒ် (Dark) / စနစ်အတိုင်း (System)                     |
| `DRAFT`                           | Draft                                               | မူကြမ်း                                                                  |
| `FINALIZED`                       | Finalized / Posted                                  | အတည်ပြုပြီး                                                               |
| `MIGRATED`                        | Historical Migrated                                 | ယခင်စာရင်းဟောင်း                                                          |
| `VOIDED`                          | Voided                                              | ပယ်ဖျက်ပြီး                                                               |
| `POSTED` / `REVERSED`             | Posted / Reversed                                   | စာရင်းသွင်းပြီး / ပြန်လည်ပယ်ဖျက်ပြီး                                            |
| `PARTIALLY_RECEIVED` / `RECEIVED` | Partially Received / Received                       | တစ်စိတ်တစ်ပိုင်း လက်ခံပြီး / အပြည့်လက်ခံပြီး                                          |

---

## 5. Web & Mobile UX Architecture

### 5.1 End-to-End Preference, Workspace & Localization Flow

```mermaid
flowchart TD
    DB[("PostgreSQL<br/>platform.user_preferences<br/>business.customer_user_preferences<br/>platform.tenants (workspace_mode)")] --> API["NestJS API<br/>/auth/me, /users/me/preferences,<br/>/portal/me/preferences, /reports/dashboard,<br/>/settings/demo-workspace/reset"]
    API --> WebPrefs["Next.js PreferencesProvider & I18nProvider<br/>(Optimistic state + rollback on error)"]
    API --> MobPrefs["Flutter PreferencesController<br/>(Riverpod ThemeMode + Locale + Bilingual UI)"]

    WebPrefs --> Theme["Tailwind CSS v4 Theme Engine<br/>LIGHT / DARK / SYSTEM"]
    WebPrefs --> Locale["EN / MY Dictionary &<br/>Noto Sans Myanmar Typography"]
    WebPrefs --> EnvBar["Persistent Environment Banner<br/>LIVE (Emerald) / UAT (Indigo) / DEMO (Amber + Reset)"]
    WebPrefs --> Shell{"Web Navigation Shell"}
    Shell -->|DRAWER| Drawer["Collapsible 6-Domain Left Rail<br/>+ Sticky Utility Bar"]
    Shell -->|TOP_MENU| TopMenu["Grouped Mega-Menu Ribbon<br/>+ Full-Width Data Grids"]
    Shell -->|TILES| Tiles["SAP Fiori / Odoo Launchpad<br/>Live KPI Tiles + Quick Switcher"]
```

### 5.2 Frontend (`apps/web`) Implementation Standards

1. **`modern-web-guidance` Compliance**: Consult `modern-web-guidance` CLI guides before writing Dark Mode tokens, command dialogs, or responsive dense table CSS so web patterns align cleanly with Baseline Widely Available standards.
2. **No Auto-Generated `apps/web/AGENTS.md` Pollution**: Set `agentRules: false` in `apps/web/next.config.ts` and remove the untracked Next.js auto-generated `apps/web/AGENTS.md` cleanly.
3. **Typography & Dark Mode (`apps/web/src/app/globals.css` & `layout.tsx`)**:
   - Load `Noto Sans Myanmar` + `Inter` (via local/`next/font` CSS variables ensuring CSP `font-src 'self' data:` works cleanly — avoid external un-whitelisted font CDNs unless bundled).
   - Apply `@custom-variant dark (&:where(.dark, .dark *));`, semantic CSS variables (`--bg-canvas`, `--bg-surface`, `--bg-subtle`, `--text-primary`, `--text-secondary`, `--border-default`), and `[data-locale="MY"]` line-height `1.6` rules so stacked Myanmar consonants/diacritics render cleanly across headings, table cells, badges, and buttons.
   - Maintain `tabular-nums` on every monetary, quantity, KPI, and stock figure.
4. **Environment Workspace Guardrail UX**:
   - Top bar displays a clear workspace pill and banner:
     - `LIVE`: discreet emerald dot + **"Duwun Star • Production (Live)"** (never shows Demo Reset button).
     - `UAT`: persistent indigo strip **"UAT SANDBOX — Test data only; changes do not affect Live Production"**.
     - `DEMO`: persistent amber strip **"DEMO WORKSPACE — Sample Duwun Star dataset"** with a **Reset Demo Data** quick action (gated to Owners with `settings.write`) requiring explicit typed confirmation (`RESET DEMO`).
5. **Quick Command Palette (`Cmd/Ctrl + K`)**:
   - Allows instant keyboard navigation across all 16 ERP modules, 3 layout switches, Light/Dark toggle, English/Myanmar switch, and Workspace switch without leaving the active workflow.

### 5.3 Mobile (`apps/mobile`) Scope (`DESIGN.md` Aligned)

- Update [DESIGN.md](file:///Users/aungheinhtet/Development/retail-erp/apps/mobile/DESIGN.md) to add bilingual (`EN`/`MY`) Myanmar Unicode typography specs (`height: 1.5`+ for Burmese labels while keeping `FontFeature.tabularFigures()` for money/points) and Server Preferences sync behavior.
- Hydrate `PreferencesController` from `AuthSession` / `/api/v1/portal/me` / `/api/v1/users/me/preferences`.
- Persist toggles via `PATCH /api/v1/portal/me/preferences` (Customer Portal) and `PATCH /api/v1/users/me/preferences` (Staff Mobile Mode), falling back cleanly with an inline error banner if offline.
- Display bilingual product/category/customer strings cleanly (`name` primary, subtle `nameSecondary` caption when distinct and non-empty).

---

## 6. Subagent Task Partitioning & File Ownership

Parallel work on shared trees uses `workspace: "share"` strictly within owned paths:

| Task Slice                                                               | Owning Subagent     | Owned Paths                                                                               | Reviewer(s)                               |
| :----------------------------------------------------------------------- | :------------------ | :---------------------------------------------------------------------------------------- | :---------------------------------------- |
| `M7.1` — Prisma `0009` Schema, Customer Preference RLS & Seed            | `database-engineer` | `apps/api/prisma/**`, `docs/database/**`                                                  | `security-reviewer`, `architect-agent`    |
| `M7.2`–`M7.5` — Preferences, Dashboard, Workspace Reset & Bilingual APIs | `backend-engineer`  | `apps/api/src/**`, `packages/api-contracts/**`, `packages/shared-utils/**`, `docs/api/**` | `security-reviewer`, `architect-agent`    |
| `M7.6` — Next.js ERP Shells, Dashboard, Dark Mode, EN/MY & Settings      | `frontend-engineer` | `apps/web/src/**`, `apps/web/next.config.ts`, `packages/api-client/**`                    | `qa-engineer`, Main Agent                 |
| `M7.7` — Flutter Mobile Theme/EN/MY Sync & Burmese UI                    | `mobile-engineer`   | `apps/mobile/**`                                                                          | `flutter_a11y_agent`, `security-reviewer` |
| `M7.8` — RLS Integration Tests, Dashboard Financial & Playwright E2E     | `qa-engineer`       | `apps/api/test/**`, `apps/web/e2e/**`                                                     | `security-reviewer`, Main Agent           |

---

## 7. Acceptance & Verification Gate

Milestone 7 is complete only after **all** of the following checks execute after the final edit with observed passing output:

1. **Database & Contracts**:
   - `corepack pnpm --filter @retail-erp/api exec prisma validate`
   - `corepack pnpm --filter @retail-erp/api exec prisma migrate deploy`
   - `corepack pnpm --filter @retail-erp/api exec prisma generate`
   - `corepack pnpm --filter @retail-erp/api exec tsx prisma/seed.ts`
   - `corepack pnpm --filter @retail-erp/api run openapi:export` + generated `@retail-erp/api-contracts` & `@retail-erp/api-client` synchronized cleanly.
2. **Workspace Static & Build Gate**:
   - `corepack pnpm run typecheck && corepack pnpm run lint && corepack pnpm run format:check && corepack pnpm run build`
3. **Backend Unit & Real PostgreSQL RLS Integration Suite (`retail_erp_app`)**:
   - `corepack pnpm run test`
   - `corepack pnpm turbo run test:integration` — explicitly verifying:
     - `customer_user_preferences` dual `tenant_id + customer_id` RLS isolation & fail-closed on missing context,
     - `customer_users` still cannot be updated by `CUSTOMER`,
     - `demo-workspace/reset` rejects `LIVE` tenants (`403`) and non-owners (`403`), rotates `DEMO` immutably without altering triggers, and invalidates retired workspace tokens,
     - `GET /api/v1/reports/dashboard` matches `MMK` decimal sums and isolates branches/tenants strictly,
     - Burmese Unicode (`NFC`) search across products, customers, and invoice snapshots.
4. **Web Admin E2E (`apps/web`)**:
   - `corepack pnpm --filter @retail-erp/web test:e2e` — verifying `DRAWER` / `TOP_MENU` / `TILES` layout switching, `LIGHT` / `DARK` mode persistence across reload, `EN` / `MY` localization persistence, `LIVE` <-> `DEMO` workspace switch, `DEMO` workspace reset flow, and bilingual Burmese checkout flow.
5. **Flutter Mobile (`apps/mobile`, Flutter `3.50.1`, iOS/Android only)**:
   - `test ! -d apps/mobile/web`
   - `dart format --output=none --set-exit-if-changed .`
   - `flutter analyze` (0 issues)
   - `flutter test` (unit + Light/Dark + Myanmar `2.0x` textScale accessibility guidelines green)
6. **Independent Reviews**:
   - Formal **`APPROVED`** verdict from `security-reviewer` (zero open Critical/High findings)
   - Formal **`APPROVED`** verdict from `flutter_a11y_agent`
