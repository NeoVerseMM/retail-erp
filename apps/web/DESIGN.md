# Retail ERP Web — Enterprise Design System (`DESIGN.md`)

> Web platform specification for the Staff Admin ERP Web Portal (`apps/web`), implementing the **Unified Cross-Platform Design System (`v3.3.0` · Liquid Mist)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../../docs/adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0016`](../../docs/adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md), [`ADR-0019`](../../docs/adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md)) backed by canonical tokens in [`packages/design-tokens`](../../packages/design-tokens/package.json) (`generated/tokens.css`), using the approved 5-swatch **Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist & Deep Slate** palette paired with bounded **Liquid Mist** chrome (`ADR-0011`, server-persisted preferences per `ADR-0009`, WCAG 2.1 AA contrast, dual-script `Inter` + `Noto Sans Myanmar` typography, 5-tier responsiveness, and Domain-Code auth per `ADR-0013`).
>
> Live Interactive Explorer: **`/admin/design-system`** (`v3.3.0 · WCAG AA`, requires `settings.read`).

---

## 1. Visual Identity & Core Principles

- **Crisp Opaque Ledgers + Bounded Liquid Mist Chrome (`ADR-0011`)**: Operational data surfaces (`#FFFFFF` cards, `#F8F9FC` Light canvas, neutral 4-tier True Dark charcoal surfaces `#09090B` < `#18181B` < `#202024` < `#252529`, `.responsive-table` ledgers, POS tiles/totals, forms, receipts) remain **100% solid opaque** separated by `1px` architectural hairlines (`#DADDE8` / `#303036`) and clean physical elevation (`--elevation-card`). Lightweight translucent **Liquid Mist** materials (`.erp-mist-bar::before`, `.erp-mist-overlay`, `.erp-mist-floating`, capped at `<= 16px` blur across `<= 2` active blur regions/viewport and never animated) are reserved strictly for floating chrome and overlays.
- **High Content Density Without Visual Noise**: Tightened vertical cadence (`space-y-2.5` / `space-y-3`), a unified `40px` sticky header (`AdminUtilityBar` + portaled `PageHeader` actions), compact control heights (`min-h-8` / `h-8` default inputs and buttons, `min-h-7` compact triggers), `max-w-[1600px]` workspace width, and dense `.responsive-table` rows let operators scan SKUs, ledger entries, and KPIs smoothly across phones, tablets, laptops, and wide desktops.
- **Neutral-First, Indigo-Led Color Hierarchy**: Neutral surfaces and typography establish visual hierarchy (~85% guideline); Royal Indigo (`#2D43D6`) leads Primary CTAs and compact selected counters (`×N`), Periwinkle Sky (`#8AB4FF` True Dark / `#2D43D6` Light) marks interactive links (e.g., Invoice `#`), active navigation, focus rings, and selected True Dark `.erp-chip`s (`#161D31` / `#8AB4FF` / `#2D3D66`), Ocean Teal (`#2A97A6` / `--accent-teal`) renders secondary analytical series (Collected Receipts, Quantity bars), and semantic status colors appear strictly where real operational state requires them.
- **Accessible by Construction**: Native `<dialog>.showModal()` focus trapping, native `[popover]` anchoring, `FieldAccessibility` (`helperText` / `errorText` / `invalid`), `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and crisp `@media print` paper styling.

### Human-Centered Quality Gate

- Interactive controls maintain accessible hit targets (`var(--target-size)`: `24px` fine desktop, `36px` coarse global shared controls via `min-h-[max(...,var(--target-size))]`, `44px` `.erp-touch-primary` POS CTAs).
- Text contrast remains `>= 4.5:1` (`>= 3.0:1` for UI boundaries/icons) across Light and Dark surfaces.
- Zero horizontal page overflow (`scrollWidth <= innerWidth + 1`) across all 24 Web routes and all 5 breakpoint tiers (`390×844`..`1920×1080`).

---

## 2. Color & Surface Hierarchy (`Light` / `Dark` / `Forced Colors`)

Core design tokens compile from `packages/design-tokens/src/tokens.ts` into `packages/design-tokens/generated/tokens.css` and are imported by `apps/web/src/app/globals.css`:

| Token / Utility                                   | Light Mode Role (`Cool Mist & Royal Indigo` — unchanged)                                             | Dark Mode Role (`Liquid Mist True Dark & Periwinkle Sky`)            |
| ------------------------------------------------- | ---------------------------------------------------------------------------------------------------- | -------------------------------------------------------------------- |
| `--bg-canvas`                                     | `#f8f9fc` crisp neutral mist application canvas                                                      | `#09090b` near-black application canvas                              |
| `--bg-surface` / `.erp-surface-card`              | Solid `#ffffff` primary card/table surface with clean elevation                                      | Solid `#18181b` neutral charcoal card/table surface with hairline    |
| `--bg-surface-muted` / `.erp-surface-subtle`      | Recessed `#f2f4f9` summary panels, KPI strips & subtle pills                                         | `#202024` Tier 2 subtle panels, pills & interactive hover surface    |
| `--bg-surface-solid`                              | `#ffffff` opaque surface alias (`forced-colors: Canvas`)                                             | `#18181b` neutral charcoal opaque surface alias                      |
| `--bg-surface-elevated` / `.erp-surface-elevated` | `#ffffff` top-layer popovers, command palette, modals, drawers                                       | `#252529` Tier 3 elevated charcoal surface for dialogs & overlays    |
| `--bg-sidebar` / `.erp-surface-sidebar`           | `#fafbfd` quiet light navigation rail (`w-48 xl:w-52` / `w-13`)                                      | `#111114` integrated near-black navigation rail                      |
| `--bg-topbar` / `.erp-surface-bar`                | `#ffffff` solid sticky utility bar                                                                   | `#18181b` solid charcoal sticky utility bar                          |
| `--bg-input`                                      | `#ffffff` field fill with `>= 3:1` `--border-default`                                                | `#121215` recessed neutral charcoal input fill with `--focus-ring`   |
| `--accent-primary` / `--accent-interactive`       | `#2d43d6` Royal Indigo CTA & active link/tab ink                                                     | `#2d43d6` primary CTA + `#8ab4ff` Periwinkle Sky interactive ink     |
| `--accent-teal`                                   | `#2a97a6` Ocean Teal secondary data series & progress bars                                           | `#3cc2cc` dark-calibrated Ocean Teal secondary accent                |
| `--table-header-bg` / `--table-row-hover`         | `#f4f6fb` mist header strip + `#f1f4fa` neutral cool-mist row hover                                  | `#1c1c20` neutral charcoal header strip + `#202024` row hover        |
| `--bg-segment-selected`                           | `#ffffff` active segment elevation                                                                   | `#2a2a30` elevated charcoal active segment                           |
| `--scrollbar-thumb`                               | `#6c768d` slate thumb (`>= 3:1` against canvas)                                                      | `#6b6b75` neutral grey thumb (`>= 3:1` against canvas & surface)     |
| `.erp-nav-active`                                 | `#f2f4f9` fill + `#0d1b31` label + `#2d43d6` icon (unchanged)                                        | `#161d31` restrained dark-indigo fill + `#8ab4ff` Periwinkle text/ic |
| `.erp-mist-bar` (`::before`)                      | `#ffffff` @ `0.86` + `12px` blur on sticky `AdminUtilityBar` (`1px` `#ffffff@0.92` rim)              | `#141417` @ `0.90` + `12px` blur (`1px` `#fafafa@0.08` rim)          |
| `.erp-mist-overlay`                               | `#ffffff` @ `0.92` + `16px` blur on `[popover]`, `CommandPalette`, `Toast`, `MobileNavDrawer`        | `#1f1f24` @ `0.94` + `16px` blur (`1px` `#fafafa@0.10` rim)          |
| `.erp-mist-floating`                              | `#ffffff` @ `0.88` + `10px` blur on floating bars / POS mobile checkout pill                         | `#18181b` @ `0.92` + `10px` blur (`1px` `#fafafa@0.10` rim)          |
| `.erp-mist-canvas`                                | Subtle `in oklab` atmospheric radial wash on `/login*` & `/` only (opaque auth card stays `#ffffff`) | Clean near-black `#09090b` with radial glows disabled (`none`)       |

**Liquid Mist WebKit Ordering & Stacked Blur Suppression (`globals.css`)**:

- Every `@supports (backdrop-filter: blur(1px))` rule declares `-webkit-backdrop-filter` before unprefixed `backdrop-filter`, placed ahead of `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and `@media print` opaque fallbacks.
- When any `dialog:modal[open]`, `[data-erp-popover][popover="auto"]:popover-open`, or `.erp-toast-card` is active, CSS `:has(...)` rules suppress outer chrome, floating pills, sibling toasts, inner drawer bars, and underlying stacked modal `::backdrop` blurs so active blur regions stay `<= 2`. `ErpShell` also blocks `Cmd/Ctrl+K` from opening `CommandPalette` while another modal dialog is open.

### Semantic Status & Workspace Cues

- **Primary / Active / Info**: Royal Indigo (`#2D43D6`) leads primary CTAs and brand indicators; Periwinkle Sky (`#8AB4FF` in True Dark / `#2D43D6` in Light) marks active navigation (`DRAWER`, `TOP_MENU`, and `MobileNavDrawer`), interactive links (e.g., Invoice `#` cells), keyboard focus rings, and selected True Dark `.erp-chip` controls.
- **Exception-Only Highlighting & Chart Color Discipline**: Executive KPI cards (`MetricStrip`) stay neutral by default without decorative `tone: "accent"` or decorative status colors on ordinary totals; `DashboardTrendChart` maps Net Sales to `--accent-interactive`, Collected Receipts to Ocean Teal (`--accent-teal`), and Expenses to neutral dashed `--text-muted`; semantic danger (`--status-danger-*`), warning (`--status-warning-*`), and success (`--status-success-*`) tokens drive status badges, genuine stock/AR/variance exceptions, and `BarcodeScannerModal` reticles—zero hardcoded `emerald-*`, `amber-*`, `rose-*`, `blue-*`, or `slate-*` utility leaks.
- **Print & Forced Colors**: `@media (forced-colors: active)` enforces system colors (`Canvas`, `CanvasText`, `Highlight`, `ButtonBorder`); `@media print`, `InvoicePrintDialog`, and `ReceiptPrintDialog` guarantee crisp ink-on-white thermal/A4 output.

---

## 3. Dual-Script Typography (`Inter` + `Noto Sans Myanmar`) & 5-Tier Breakpoints

- **Font Loading & Mixed-Script Chains**: `apps/web/src/app/layout.tsx` self-hosts `Inter` (`--font-inter`, `subsets: ["latin"]`, `display: "swap"`) and `Noto_Sans_Myanmar` (`--font-noto-sans-myanmar`, `subsets: ["myanmar"]`, `display: "swap"`, `adjustFontFallback: false`) via `next/font/google` (compatible with `apps/web/src/proxy.ts` nonce CSP `font-src 'self' data:`). `globals.css` chains `--font-sans-ui: var(--font-inter), var(--font-noto-sans-myanmar), var(--font-sans), var(--font-myanmar)` and `--font-myanmar-ui: var(--font-noto-sans-myanmar), var(--font-inter), var(--font-myanmar), var(--font-sans)` so bilingual product/customer names render in `Noto Sans Myanmar` even when `EN` locale is active.
- **15 Semantic Typography Classes (`.erp-type-*`)**: All UI copy, headings, labels, metrics, buttons, and table cells bind to `.erp-type-display-hero`, `.erp-type-page-title` (`20/26px w600 -0.3px`), `.erp-type-section-title`, `.erp-type-subsection-title`, `.erp-type-body-large`, `.erp-type-body`, `.erp-type-body-strong`, `.erp-type-label`, `.erp-type-caption`, `.erp-type-helper-text`, `.erp-type-financial-amount`, `.erp-type-table-header`, `.erp-type-table-cell`, `.erp-type-navigation-label`, and `.erp-type-button-label` inside `@layer components`, with zero arbitrary `text-[...px]` classes in source.
- **Tabular Financial Numerals**: Monetary totals, quantities, percentages, and ledger variances use `Inter` + `tabular-nums` (`financialAmount`, `displayHero`, `bodyStrong`, `tableCell`, `caption`, `.erp-metric-value`) with server-returned decimal precision. `font-mono` is reserved strictly for SKUs, barcodes, codes, doc/phone numbers, `<kbd>`, PINs, recovery codes, and `@media print` thermal sheets.
- **Myanmar Script Safety (`html[data-locale="MY"]`, `.font-myanmar`, `[lang="my"]`)**: Layered `.font-myanmar` and `:is([data-locale="MY"], [lang="my"])` rules enforce `line-height: 1.6` (`1.45` on `h1–h3` and heading `.erp-type-*` roles), disable `.uppercase` transforms, add `padding-block: 0.25rem` on truncated Myanmar headings (`:is(h1, h2, h3):is(.truncate, [class*="truncate"])`), and format dates via `my-MM-u-nu-latn` in `Asia/Yangon`.
- **Viewport, Scroll Anchoring & Touch Targets**: `viewport.colorScheme = "light dark"`, `scroll-padding-top: calc(3.25rem + env(safe-area-inset-top, 0px))`, coarse `--target-size: 36px` (`min-h-[max(...,var(--target-size))]` on shared `Button`, `Input`, `SearchInput`, `Select`, `AdminUtilityBar`, `DashboardDonutChart`, and `data-erp-control` `<Link>` triggers so desktop heights stay unchanged), `--chip-target-size: 30px`, `.erp-compact-hit` pseudo hit areas on dense POS steppers, and `.erp-touch-primary` (`44px`) on primary POS checkout CTAs.

### 5-Tier Responsive Layout Rules (`apps/web`)

Tailwind v4 declares `@theme { --breakpoint-wide: 90rem; }` (`1440px`) in `globals.css`, replacing legacy `2xl:` (`1536px`) rules:

| Tier             | Viewport Width              | Shell & Navigation                                                                          | Grid / Table & POS Behavior                                                                                                                  |
| :--------------- | :-------------------------- | :------------------------------------------------------------------------------------------ | :------------------------------------------------------------------------------------------------------------------------------------------- |
| **Phone**        | `< 640px` (`360px`–`430px`) | Compact `AdminUtilityBar` + `MobileNavDrawer` + `PageHeader` subbar (inline badge/actions)  | Single-column forms/charts; container-stacked (`< 560px`) `.responsive-table` cards & wrapping `.erp-tablist--wrap`; POS floating cart pill  |
| **Large Phone**  | `640px`–`767px`             | `AdminUtilityBar` + `MobileNavDrawer` + `PageHeader` subbar (inline badge/actions)          | 2-column hairline `MetricStrip` (`grid-cols-2`); wrapping `PageHeader` `filters` toolbar; POS floating cart pill + `PosCartSheet`            |
| **Tablet**       | `768px`–`1023px`            | `MobileNavDrawer` + `AdminUtilityBar` (`actions` portaled inline; `badge` inline in subbar) | Fluid tabular `.responsive-table` or `stackBelow="lg"` wide-table stacking; 3-col KPI grid (`md:grid-cols-3`); POS two-pane (`>= 768×600`)   |
| **Desktop**      | `1024px`–`1439px`           | Collapsible `w-48 xl:w-52` / `w-13` sidebar (`DRAWER`) or `TOP_MENU`; `xl` inline badge     | Zero-scroll 6–8 column tables via fluid natural sizing; 3×2 Dashboard KPI grid; `xl:grid-cols-12` (`xl:col-span-8` / `xl:col-span-4` charts) |
| **Wide Desktop** | `>= 1440px` (`wide:`)       | Stable `max-w-[1600px]` workspace container; expanded `Quick Search ⌘K` (`wide:inline`)     | 6-column KPI band at `wide:grid-cols-6`; inline header badges (`xl+`); expanded POS catalog (3–5 cols via container queries)                 |

---

## 4. Top Chrome Budget & 2 Selectable Navigation Shells

### Top Chrome Height Budget

- `AdminUtilityBar` (`<header>`) keeps a height budget **`<= 72px`** (`min-h-10` / `40px` desktop target via `--erp-topbar-height: 2.5rem`) across all supported viewports while allowing Myanmar titles (`py-1 break-words sm:truncate`) to wrap cleanly on `390px` phones without vertical diacritic clipping.
- Left cluster (`header-left-cluster`: menu/collapse toggle, `<h1>` active page title, POS PIN cue, and `xl+` portaled `badge` slot) and right cluster (`header-right-cluster`: portaled `PageHeader` actions separated by a CSS `:not(:empty)` hairline divider, `command-palette-trigger` stripping duplicate `(⌘K)` before `<kbd>⌘K</kbd>`, and circular `header-user-menu-trigger` avatar button) never overlap; `header-user-menu-popover` always renders within viewport bounds.

### Navigation Shell Blueprints

1. **`DRAWER` (Default Desktop Rail)**: Sticky `.erp-surface-sidebar` (`w-48 xl:w-52` expanded, `w-13` collapsed, aligned `min-h-10` brand bar) + Liquid Mist `AdminUtilityBar` + mobile `MobileNavDrawer`.
2. **`TOP_MENU`**: Horizontal solid `.erp-surface-bar` top menu strip anchored cleanly below `AdminUtilityBar` with Liquid Mist `[popover="auto"]` dropdowns.

- Both shells render **strictly 1** `<nav aria-label="Primary ERP Navigation">` landmark at a time, persisted via user preferences (`ADR-0009`).

---

## 5. Standard ERP Page Patterns & Component Kit

### Page Architecture Patterns

- **Main Content Container**: `<main>` wraps pages in `max-w-[1600px]` with compact padding (`px-2.5 py-2 sm:px-3.5 lg:px-4`) and `space-y-2.5` section cadence.
- **Unified Headers (`PageHeader` + `PageHeaderSlotProvider`)**: `AdminUtilityBar` owns the single visible `<h1>` page title (`header-page-title`). `PageHeader` honors `title`, `subtitle`, `eyebrow`, `badge`, `actions`, `filters`, `titleId`, `compact`, and `headerBreakpoint` (`"md" | "lg" | "xl" | "wide" | "none"`):
  - `actions` portal into `AdminUtilityBar` at/above `headerBreakpoint`, and `badge` portals into `header-badge-slot` **only at `"xl"` (`>= 1280px`)**—below `1280px`, `badge` always renders visibly inside `[data-testid="page-header-subbar"]`.
  - Metadata-only `<PageHeader title="..." subtitle="..." eyebrow="..." />` invocations render cleanly inside `page-header-subbar` (never returning `null` when metadata is present), and standalone routes without `ErpShell` render `<h1>` cleanly.
- **MetricStrip (`MetricStrip`)**: Hairline-divided operational KPI band (`gap-px bg-[var(--border-subtle)]` over opaque cells) with `@container/metric`, geometric tabular-sans `.erp-metric-value` (`clamp(0.8125rem, 6.2cqi, 1.0625rem)`), progressive collection progress track (`@[200px]/metric:block`), single-signal semantic highlighting, and `line-clamp-2 break-words` labels so Myanmar KPI titles never truncate at `390px`.
- **POS Two-Pane & Compact Cart (`v3.1.2` Preserved + `v3.3.0` Polish)**: At `(min-width: 768px) and (min-height: 600px)`, POS merges cash-session status, session actions, and `PosCustomerPicker` into one opaque toolbar and splits the Quick-Pick catalog vs. 2-step register (`pos-workspace`, `#pos-checkout-dock`, `pos-cart-scroll-body`, `pos-cart-step-footer`, `pos-checkout-region`, `pos-complete-footer`). Narrow/short viewports use `pos-floating-bar` + `pos-mobile-checkout-pill` + `PosCartSheet` (restoring focus to `pos-mobile-checkout-pill` on close). Myanmar category/tender chips wrap cleanly, all register typography uses `.erp-type-*` + `tabular-nums`, and `#override-approver-pin` preserves `minLength={6}`.
- **i18n Governance**: UI copy lives in `src/i18n/en.json` and `src/i18n/my.json` via `useI18n().t(...)`, verified by `pnpm --filter @retail-erp/web i18n:check` (`0` hardcoded English UI literals).
- **Buttons (`Button`)**: Capsule geometry (`--radius-button` = `9999px`) and circular icon buttons (`size="icon"`, `--radius-circle` = `50%`) across `default`, `outline`, `secondary`, `tertiary`, `ghost`, and `destructive`, bound to `.erp-type-button-label` / `.erp-type-label` with `min-h-[max(...,var(--target-size))]` coarse scaling.
- **Cards (`Card` variants) & Disclosures**: `surface`, `metric`, `worklist`, `form`, `inspector`, and `warning` (`--radius-card` = `18px`); `.erp-disclosure` progressive disclosure blocks bound to `--type-label-*`. Never wrap individual form fields in nested cards.
- **Standardized Tabs, Segmented Controls & Chips**: `.erp-tablist` (with `.erp-tablist--wrap` on multi-tab pages such as `design-system`, `inventory`, `catalog`, `imports`, `reports`, `payments`, `expenses`, `users`), `.erp-segmented`, and `.erp-chip` filter pills bound to `--type-label-*` / `--type-navigation-label-*`.
- **Search, Form Controls & Overlays**: `SearchInput` (`--radius-search` = `9999px`), `Input` / `Select` (`10px`), `Textarea` (`14px`), `Checkbox` (`6px`), `Radio` (`50%`, `data-invalid`), `Switch` (`pill`) with `resolveFieldAccessibility` (`helperText`, `errorText`, `invalid`). `ModalDialog` (`24px`) and `SlideOverDrawer` (`24px` exposed edge, `.erp-mist-bar` sticky header with `py-1` Myanmar `h2` clearance, and **opaque** `.erp-surface-bar` sticky footer).
- **Executive Dashboard & Analytics (`/admin`)**: Restrained quick-action strip → 6-KPI `MetricStrip` (`grid-cols-2 md:grid-cols-3 wide:grid-cols-6`) → `xl:grid-cols-12` pairing of `DashboardTrendChart` (`xl:col-span-8`) and `NeedsAttentionCard` (`xl:col-span-4`, `order-first xl:order-none` below `1280px` so urgent issues surface immediately on phone/tablet) → 3-column `TodaysOperationsCard` → `Top Selling Products` + `Payment Mix` (`lg:col-span-7` / `lg:col-span-5`) → `Inventory Health` + `Low-Stock Reorder Alerts` → `Recent Finalized Invoices`.

### Table Responsiveness & Notifications

- **`.responsive-table` & Master-Detail Pattern**: Solid opaque `--bg-surface`, `--table-header-bg`, `18px` (`--radius-card`) outer frame, `.erp-type-table-header` / `.erp-type-table-cell` (`tabular-nums`), neutral `--table-row-hover` (`#f1f4fa` / `#1c2538`), `.erp-row-clickable` rows + `<RowChevronCell />` opening `SlideOverDrawer` detail views (`DetailSummaryGrid`, `DetailField`, `DetailActionSection`).
- **`ResponsiveTableWrapper`**: Supports `mode="scroll"` (sticky analytics tables), `mode="stack"` with `stackBelow="md"` (default container query `< 560px`) or `stackBelow="lg"` (`@media (max-width: 1023px)`, e.g., wide Inventory `Stock Balances` table), `data-label`, and `data-stack-primary`.
- **Toasts (`ToastProvider`) & Alerts (`Alert`)**: Top-layer `popover="manual"` notifications (`.erp-mist-overlay`, `18px` `--radius-card`) with stacked-overlay blur suppression and solid fallbacks; inline `Alert`s stay 100% opaque (`--radius-card`).

---

## 6. Motion System & Reduced Motion (`MOTION.md`)

Canonical Web motion tokens are generated into `packages/design-tokens/generated/tokens.css` (`--motion-{instant,micro,fast,feedback,normal,moderate,page}`, `--ease-{standard,enter,exit,linear}`, `--motion-distance-{micro,sm,md}`, `--motion-scale-{press,enter}`) and documented in [`docs/design-system/MOTION.md`](../../docs/design-system/MOTION.md) and `/admin/design-system` → **Motion**:

- **Controls & Interactive Surfaces**: `Button` and POS quick-pick tiles use `--motion-micro` (`120ms`) + `scale(var(--motion-scale-press))` (`0.985`, zero `box-shadow` animation); `Switch`, `Checkbox`, `Radio`, `SegmentedControl`, `.erp-tab`, `.erp-chip`, and `Card interactive` (`.erp-card-interactive`) use `--motion-fast` (`160ms`) + `--ease-standard`. `Card variant="metric"`, dense financial tables, and POS totals remain static; clickable rows highlight cleanly with a `2px` `.erp-row-chevron` nudge.
- **Popovers, Dialogs & Toasts**: Native `[data-erp-popover][popover="auto"]` (`240ms` enter / `160ms` exit, `-4px`) and `dialog:not(.nav-drawer-dialog)` (`200ms` enter / `160ms` exit, `8px` + `0.98` scale) use CSS `@starting-style` + `transition-behavior: allow-discrete` without animating `backdrop-filter`, preserving `ModalStackManager` Escape and focus restoration. `.erp-toast-card` enters in `180ms` (`8px`).
- **Subtle SPA Route Transitions**: `RouteTransitionShell` inside `ErpShell` `<main>` applies `.erp-route-enter` (`260ms`, `--ease-enter`, `4px` settle + opacity `0.4 -> 1`) strictly on subsequent client pathname changes, clears the class on `animationend`, and keeps the sidebar and `AdminUtilityBar` anchored (sidebar width changes snap without `transition-[width]`).
- **Reduced Motion (WCAG 2.2 AA + SC 2.3.3 AAA)**: `@media (prefers-reduced-motion: reduce)` and `:root[data-reduced-motion="true"]` collapse all `--motion-*` durations to `0ms`, distances to `0px`, and scales to `1`, and disable route/skeleton/spinner keyframes. Staff can also enable a client-local Reduce Motion preference (`retail_erp_motion_pref`: `"SYSTEM" | "REDUCE"`) in `/admin/settings` and `/admin/profile`, which never overrides an active OS `prefers-reduced-motion: reduce` setting.
