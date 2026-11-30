# Retail ERP Web — Enterprise Design System (`DESIGN.md`)

> Web platform specification for the Staff Admin ERP Web Portal (`apps/web`), implementing the **Unified Cross-Platform Design System (`v3.0.0` · Liquid Mist)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../../docs/adr/ADR-0011-liquid-mist-v3-materials.md)) backed by canonical tokens in [`packages/design-tokens`](../../packages/design-tokens/package.json) (`generated/tokens.css`), using the approved 5-swatch **Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist & Deep Slate** palette paired with bounded **Liquid Mist** chrome (`ADR-0011`, server-persisted preferences per `ADR-0009`, WCAG 2.1 AA contrast, and Myanmar Unicode readability).
>
> Live Interactive Explorer: **`/admin/design-system`** (requires `settings.read`).

---

## 1. Visual Identity & Core Principles

- **Crisp Opaque Ledgers + Bounded Liquid Mist Chrome (`ADR-0011`)**: Operational data surfaces (`#FFFFFF` cards, `#F8F9FC` Light canvas, 3-tier Deep Slate Dark surfaces `#0E131F` < `#151C2C` < `#1E273B`, `.responsive-table` ledgers, POS tiles/totals, forms, receipts) remain **100% solid opaque** separated by `1px` architectural hairlines (`#DADDE8` / `#283347`) and clean physical elevation (`--elevation-card`). Lightweight translucent **Liquid Mist** materials (`.erp-mist-bar`, `.erp-mist-overlay`, `.erp-mist-floating`, capped at `<= 16px` blur across `<= 2` active blur regions/viewport and never animated) are reserved strictly for floating chrome and overlays.
- **High Content Density Without Visual Noise**: Tightened vertical cadence (`space-y-2.5`), a single unified `40px` sticky header (`AdminUtilityBar` + portaled `PageHeader` actions), compact control heights (`min-h-8` / `h-8` default inputs and buttons, `min-h-7` compact triggers), `max-w-[1600px]` workspace width, and dense `.responsive-table` rows let operators see more SKUs, ledger entries, and KPIs without scrolling on laptops, tablets, and phones.
- **Royal Indigo, Periwinkle & Ocean Teal Hierarchy**: Grounded Royal Indigo (`#2D43D6`) leads Primary CTAs (`Primary`), active navigation pills, and `Tertiary` text controls, paired with Periwinkle Sky (`#6898F9`) in Dark Mode and Ocean Teal (`#2A97A6` / `--accent-teal`) on secondary analytical bars.
- **Accessible by Construction**: Native `<dialog>.showModal()` focus trapping, native `[popover]` anchoring, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and crisp `@media print` paper styling.

### Human-Centered Quality Gate

- Interactive controls maintain accessible hit targets (`var(--target-size)` and ergonomic `min-h-8` / `min-h-7` controls via `min-block-size` rather than rigid fixed heights on wrapped text).
- Text contrast remains `>= 4.5:1` (`>= 3.0:1` for UI boundaries/icons) across Light and Dark surfaces.
- Zero horizontal page overflow (`scrollWidth <= innerWidth + 1`) across desktop (`1536x864`, `1440x900`, `1280x800`), tablet (`768x1024`), and mobile (`390x844`).

---

## 2. Color & Surface Hierarchy (`Light` / `Dark` / `Forced Colors`)

Core design tokens compile from `packages/design-tokens/src/tokens.ts` into `packages/design-tokens/generated/tokens.css` and are imported by `apps/web/src/app/globals.css`:

| Token / Utility                                   | Light Mode Role (`Cool Mist & Royal Indigo`)                                                          | Dark Mode Role (`Deep Slate & Periwinkle Sky`)                   |
| ------------------------------------------------- | ----------------------------------------------------------------------------------------------------- | ---------------------------------------------------------------- |
| `--bg-canvas`                                     | `#f8f9fc` crisp neutral mist application canvas                                                       | `#0e131f` deep slate dark canvas                                 |
| `--bg-surface` / `.erp-surface-card`              | Solid `#ffffff` primary card/table surface with clean elevation                                       | Solid `#151c2c` primary card/table surface with hairline border  |
| `--bg-surface-muted` / `.erp-surface-subtle`      | Recessed `#f2f4f9` summary panels, KPI strips & subtle pills                                          | Elevated `#1e273b` Tier 2 recessed panels & subtle pills         |
| `--bg-surface-solid`                              | `#ffffff` opaque surface alias (`forced-colors: Canvas`)                                              | `#151c2c` dark slate opaque surface alias                        |
| `--bg-surface-elevated` / `.erp-surface-elevated` | `#ffffff` top-layer popovers, command palette, modals, drawers                                        | `#192133` elevated slate surface with crisp overlay shadow       |
| `--bg-sidebar` / `.erp-surface-sidebar`           | `#fafbfd` quiet light navigation rail (`w-52` / `w-13`)                                               | `#111726` quiet dark navigation rail                             |
| `--bg-topbar` / `.erp-surface-bar`                | `#ffffff` solid sticky utility bar (`2.5rem` height)                                                  | `#151c2c` solid dark sticky utility bar                          |
| `--bg-input`                                      | `#ffffff` field fill with `>= 3:1` `--border-default`                                                 | `#101624` recessed dark input fill with `--focus-ring` focus     |
| `--accent-primary` / `--accent-interactive`       | `#2d43d6` Royal Indigo CTA & active link/tab ink                                                      | `#2d43d6` primary CTA + `#6898f9` Periwinkle Sky interactive ink |
| `--accent-teal`                                   | `#2a97a6` Ocean Teal secondary data series & progress bars                                            | `#3cc2cc` dark-calibrated Ocean Teal secondary accent            |
| `--table-header-bg` / `--table-row-hover`         | `#f4f6fb` mist header strip + `#eef1ff` indigo row hover                                              | `#192133` dark slate header strip + `#1c263d` row hover          |
| `--scrollbar-thumb`                               | `#6c768d` slate thumb (`>= 3:1` against canvas)                                                       | `#6f7c96` slate thumb (`>= 3:1` against dark canvas)             |
| `.erp-mist-bar` (`::before`)                      | `#ffffff` @ `0.86` + `12px` blur on sticky `AdminUtilityBar` & drawer bars (`1px` `#ffffff@0.92` rim) | `#151c2c` @ `0.90` + `12px` blur (`1px` `#f4f6fb@0.10` rim)      |
| `.erp-mist-overlay`                               | `#ffffff` @ `0.92` + `16px` blur on `[popover]`, `CommandPalette`, `Toast`, `MobileNavDrawer`         | `#192133` @ `0.92` + `16px` blur + specular rim                  |
| `.erp-mist-floating`                              | `#ffffff` @ `0.88` + `10px` blur on floating bars / preview samples                                   | `#151c2c` @ `0.90` + `10px` blur                                 |
| `.erp-mist-canvas`                                | Subtle `in oklab` atmospheric radial wash on `/login*` & `/` only (opaque auth card stays `#ffffff`)  | Subtle deep slate mist wash on `/login*` & `/`                   |

_(`v3.0.0` removes unused `.erp-glass-*` aliases. Every `.erp-mist-*` surface automatically degrades to solid opaque `var(--bg-surface-solid)` / `var(--bg-surface-elevated)` under `@supports not (backdrop-filter: blur(1px))`, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and `@media print`.)_

### Semantic Status & Workspace Cues

- **Primary / Active / Info**: Royal Indigo (`#2D43D6`) in Light Mode and Periwinkle Sky (`#6898F9`) in Dark Mode across active navigation indicators, active `UAT` badges, links, and primary sales chart bars.
- **Exception-Only Dashboard Highlighting**: Executive KPI cards render calmly by default; semantic danger (`--status-danger-solid`) and warning (`--status-warning-fg`) left border stripes appear strictly when real balances are overdue or stock is low.
- **Print & Forced Colors**: `@media (forced-colors: active)` enforces system colors (`Canvas`, `CanvasText`, `Highlight`); `@media print` and `ReceiptPrintDialog` guarantee crisp ink-on-white thermal/A4 receipts.

---

## 3. Typography, Myanmar Script & Responsive Breakpoints

- **Latin / Numeric**: System geometric sans UI paired with `tabular-nums` on every price, ledger balance, quantity, percentage, and KPI value. Exact financial/quantity formatting strictly uses server-returned decimals via `@retail-erp/shared-utils` helpers.
- **Myanmar Script Support (`html[data-locale="MY"]`, `.font-myanmar`)**: Self-hosts variable `Noto_Sans_Myanmar` via `next/font/google` (`--font-noto-sans-myanmar` -> `--font-myanmar-ui`) with fallback `"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif` and **`line-height: 1.6`** (`1.45` on `h1–h3`). Under `[data-locale="MY"]`, `.uppercase` disables `text-transform` and extra tracking, and dates format via `formatDisplayDate` / `formatDisplayDateTime` (`my-MM-u-nu-latn` in `Asia/Yangon` for Myanmar months with Latin digits).
- **Viewport, Scroll Anchoring & Touch Targets**: `viewport.colorScheme = "light dark"`, `scroll-padding-top: calc(3.25rem + env(safe-area-inset-top, 0px))`, and `@layer base` `text-wrap` rules keep `.truncate` utilities effective. Coarse-pointer `--target-size` is `40px` globally, with `.erp-touch-primary` (`44px`) applied to primary POS checkout CTAs and quantity steppers.

### Responsive Layout Rules (`apps/web`)

| Tier              | Viewport Width                             | Shell & Navigation                                                                   | Grid / Table & POS Behavior                                                                                                              |
| :---------------- | :----------------------------------------- | :----------------------------------------------------------------------------------- | :--------------------------------------------------------------------------------------------------------------------------------------- |
| **Phone**         | `< 640px` (`360px`–`430px`)                | Compact `AdminUtilityBar` + `MobileNavDrawer` + compact `PageHeader` subbar          | Single-column forms/charts; container-stacked (`< 560px`) `.responsive-table` cards & scrolling `.erp-segmented`; POS floating cart pill |
| **Large Phone**   | `640px`–`767px`                            | `AdminUtilityBar` + `MobileNavDrawer` + compact `PageHeader` subbar                  | 2-column hairline `MetricStrip` (`grid-cols-2`); wrapping `PageHeader` `filters` toolbar; POS floating cart pill + `PosCartSheet`        |
| **Tablet**        | `768px`–`1023px`                           | `MobileNavDrawer` + unified `AdminUtilityBar` (`PageHeader` actions portaled inline) | Fluid tabular `.responsive-table` with sticky headers; 3-column KPI grid (`md:grid-cols-3`); POS side-by-side two-pane (`>= 768px`)      |
| **Desktop**       | `1024px`–`1439px` (`1024px`–`1280px`)      | Collapsible `w-52` / `w-13` sidebar (`DRAWER`) or `TOP_MENU` + unified header bar    | Zero-scroll 6–8 column tables via fluid natural sizing; 3×2 Dashboard KPI grid; Dashboard `lg:col-span-8` / `lg:col-span-4` charts       |
| **Large Desktop** | `>= 1440px` (`1440px`, `1536px`, `1920px`) | Stable `max-w-[1600px]` workspace container; expanded `Search ⌘K` button at `2xl`    | 6-column KPI band at `2xl:grid-cols-6`; inline header badges (`xl+`); expanded POS catalog (3–4 cols via container queries)              |

- **Legacy WebKit Scrollbars**: `@supports not (scrollbar-color: auto)` resets `scrollbar-width: auto` so custom `::-webkit-scrollbar` styles apply cleanly where `scrollbar-color` is absent.

---

## 4. Top Chrome Budget & 2 Selectable Navigation Shells

### Top Chrome Height Budget

- `AdminUtilityBar` (`<header>`) keeps a single-row height budget **<= 72px** (`min-h-10` / `40px` desktop target via `--erp-topbar-height: 2.5rem`) across all supported viewports.
- Left cluster (`header-left-cluster`: menu/collapse toggle, `<h1>` active page title, POS PIN cue, and `xl+` portaled `badge` slot) and right cluster (`header-right-cluster`: portaled `PageHeader` actions separated by a CSS `:not(:empty)` vertical hairline divider, `command-palette-trigger`, and the circular initials `header-user-menu-trigger` avatar button) never overlap; `header-user-menu-popover` always renders within viewport bounds.

### Navigation Shell Blueprints

1. **`DRAWER` (Default Desktop Rail)**: Sticky `.erp-surface-sidebar` (`w-52` = `208px` expanded, `w-13` = `52px` icon-collapsed, aligned `min-h-10` brand bar) + Liquid Mist `AdminUtilityBar` + mobile `MobileNavDrawer`.
2. **`TOP_MENU`**: Horizontal solid `.erp-surface-bar` top menu strip anchored cleanly below `AdminUtilityBar` with Liquid Mist `[popover="auto"]` dropdowns.

- Both shells render **strictly 1** `<nav aria-label="Primary ERP Navigation">` landmark at a time, persisted via user preferences (`ADR-0009`).

---

## 5. Standard ERP Page Patterns & Component Kit

### Page Architecture Patterns

- **Main Content Container**: `<main>` wraps pages in `max-w-[1600px]` with compact padding (`px-2.5 py-2 sm:px-3.5 lg:px-4`) and `space-y-2.5` section cadence.
- **Unified Headers (`PageHeader` + `PageHeaderSlotProvider`)**: `AdminUtilityBar` owns the single semantic `<h1>` page title. `PageHeader` portals page-level `actions` directly into `AdminUtilityBar` at/above its `headerBreakpoint` (default `"md"` = `768px`, `"lg"`/`"xl"` for multi-control toolbars) and `badge` at `"xl"`, occupying `0px` inside `<main>` when no `filters` strip is present. On narrow viewports below the threshold, `PageHeader` renders a compact single-strip subbar (`page-header-subbar`) directly above content without duplicating DOM nodes.
- **MetricStrip (`MetricStrip`)**: Hairline-divided operational KPI band (`gap-px bg-[var(--border-subtle)]` over opaque cells for crisp dividers on 2×2 mobile, 3-col tablet, and 4–6 col desktop grids) with `container-type: inline-size` cells, inline label-row icons so `.erp-metric-value` spans 100% of cell width on a single line, and semantic `AlertTriangle`/`AlertCircle` icons on warning/danger tones.
- **POS Two-Pane & Compact Cart (`ADR-0019`)**: At `(min-width: 768px) and (min-height: 600px)`, POS merges cash-session status, session actions, and compact pill `PosCustomerPicker` into one single-row opaque toolbar (`px-2.5 py-1`, `h-7` controls) and splits the Quick-Pick catalog vs. 2-step register side by side. Quick-Pick tiles (`min-h-[82px]`, responsive 2–5 col `.erp-pos-grid` over a soft tinted tray) display clean typographic hierarchy with Product Name + solid indigo in-cart pill on top, and a hairline-separated footer showing bold Price + muted `Currency/Unit` on the left and a semantic Stock Count pill (`emerald` dot / `amber` low / `rose` out) on the right (full SKU/bilingual details in hover tooltip). Active Cart lines render in a tight `divide-y` list (`px-2.5 py-1`) showing Product Name, Line Total, Unit, Price, and Qty stepper (`h-6` desktop controls expanding via `.erp-touch-primary` on coarse pointers) without SKU/secondary subtitle clutter. Step 2 (`Checkout`) auto-calculates live totals and pre-fills exact tender on entry, presenting a clean payment method chip row (`+ Split`), single-row tender input with inline `Exact` & `+Ref`, deduplicated single-row `PosChangePad` quick bills, crisp settlement status strip, and collapsible `Discount & Sale Notes` without manual Calculate/Hold Cart clutter.
- **i18n Module Governance**: Module UI copy lives in `src/i18n/modules/*.ts` (`ErpDictionary.modules`) with `formatMessage` placeholders, verified by `modules.spec.ts` and `pnpm --filter @retail-erp/web i18n:check` (zero hardcoded English UI literals).
- **Buttons (`Button`)**: Clear visual hierarchy matching the approved spec using capsule geometry (`--radius-button` = `9999px`) and circular icon buttons (`size="icon"`, `28px` / `--radius-circle` = `50%`): **Primary** (`variant="default"`, Royal Indigo fill), **Secondary** (`variant="outline"`, crisp `#DADDE8` bordered surface), **Tertiary** (`variant="tertiary"`, clean indigo text link button), plus `secondary`, `ghost`, and `destructive`. Sleek desktop-calibrated size scale (`xs` `min-h-6` / `24px`, `sm` `min-h-7` / `28px`, `default` `min-h-8` / `32px`, `lg` `min-h-9` / `36px`) scales automatically to touch targets via `@media (pointer: coarse)` (`--target-size` / `.erp-touch-primary`) without oversized pill buttons on laptops or desktops.
- **Cards (`Card` variants)**: `surface`, `metric`, `worklist`, `form`, `inspector`, and `warning` (`rounded-[var(--radius-card)]` = `18px` / `--radius-lg`). Headers use compact `px-3.5 py-2.5` and content uses `px-3.5 pb-3 pt-0`. Never wrap individual form fields in nested cards.
- **Standardized Tabs, Segmented Controls & Chips**: `.erp-tablist` / `.erp-tab` provides an understated capsule active tab (`[aria-selected="true"]`), paired with capsule `.erp-segmented` switchers and `.erp-chip` filter pills across Operations (`imports`), Finance/Analytics (`reports`), Access (`users`), Settings, and `/admin/design-system`.
- **Search, Form Controls & Overlays**: `SearchInput` enforces full pill (`--radius-search` = `9999px`) with clear button; `Input`/`Select` use `10px` (`--radius-control-web`), `Textarea` uses `14px` (`--radius-md`), `Checkbox` uses `6px` (`--radius-checkbox`), `Radio` uses `50%`, and `Switch` uses capsule geometry over `--bg-input` & `--border-default`. `ModalDialog` uses `.erp-surface-elevated` with `24px` (`--radius-dialog`) over `--mist-scrim-bg`, while `SlideOverDrawer` frames scrolling high-density opaque form bodies (`px-3.5 py-2.5 text-xs`, scoped `30px` desktop inputs/selects expanding to `--target-size` on coarse pointers, and compact `0.3125rem 0.5rem` embedded tables) with compact `.erp-mist-bar` sticky headers/footers (`px-3.5 py-2`, `text-sm` title, single bottom Close button) and `24px` exposed edge radius.
- **Analytics (`DashboardTrendChart` & Payment Mix)**: Royal Indigo (`--accent-primary`) sales bars paired with Ocean Teal (`--accent-teal`) payment mix indicators and Amber expense comparison bars (`h-36` chart with accessible `sr-only` data table and explicit `:focus-visible` indicator).

### Table Responsiveness & Notifications

- **`.responsive-table` & Master-Detail Pattern**: Solid opaque `--bg-surface`, Mist/Slate table headers (`--table-header-bg`), `18px` (`--radius-card`) outer table frame with clean corner clipping and hairline dividers (`tbody tr:not(:last-child) td`), high-density cell spacing (`padding: 0.375rem 0.5rem`, `0.78125rem` body, `0.6875rem` headers; `0.3125rem 0.5rem` compact; `0.25rem 0.4375rem` under `[data-density="COMPACT"]`), fluid natural column widths without rigid overflow `min-w` caps, single-line clamped secondary metadata with full `title` tooltips, adaptive sticky scroll height (`clamp(20rem, calc(100dvh - 14.5rem), 78dvh)`), and soft indigo row hover (`--table-row-hover`). Operational tables present clean summary columns with `.erp-row-clickable` rows and a right-edge accessible `<RowChevronCell />` (`<button aria-haspopup="dialog">`) instead of multi-button action columns; clicking any row opens a `SlideOverDrawer` detail view (`DetailSummaryGrid`, `DetailField`, `DetailActionSection`) displaying full record details and hosting all edit, update, delete/void, and workflow actions.
- **`ResponsiveTableWrapper`**: Supports `mode="stack"` (container query `@container erp-table (width < 560px)` transforming operational worklists into compact mobile cards with `data-label` headers and `data-stack-primary` card headers) alongside `mode="scroll"` (`display: table-header-group` on `<thead>` for analytical dashboard/report tables).
- **Toasts (`ToastProvider`) & Alerts (`Alert`)**: Top-layer `popover="manual"` notifications (`.erp-mist-overlay`, `18px` `--radius-card`) with reduced-transparency/high-contrast opaque fallbacks and semantic border/icon tones; inline `Alert`s stay 100% opaque (`--radius-card`).
