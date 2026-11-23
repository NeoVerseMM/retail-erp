# Retail ERP Web — Enterprise Design System (`DESIGN.md`)

> Web platform specification for the Staff Admin ERP Web Portal (`apps/web`), implementing the **Unified Cross-Platform Design System (`v2.1.0`)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md)) backed by canonical tokens in [`packages/design-tokens`](../../packages/design-tokens/package.json) (`generated/tokens.css`), using the approved 5-swatch **Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist & Deep Slate** palette (server-persisted preferences per `ADR-0009`, WCAG 2.1 AA contrast, and Myanmar Unicode readability).
>
> Live Interactive Explorer: **`/admin/design-system`** (requires `settings.read`).

---

## 1. Visual Identity & Core Principles

- **Crisp Cool Mist & Deep Slate Ledger**: Solid `#FFFFFF` cards over crisp `#F8F9FC` Light canvas and neutral 3-tier Deep Slate Dark surfaces (`#0E131F` < `#151C2C` < `#1E273B`) separated by `1px` architectural hairlines (`#DADDE8` / `#283347`) and clean physical elevation (`--elevation-card`). Zero frosted glass blurs, radial mesh gradients, neon glows, or decorative rainbow KPI stripes.
- **High Content Density Without Visual Noise**: Tightened vertical cadence (`space-y-3` / `space-y-3.5`), compact control heights (`min-h-8` / `h-8` default inputs and buttons, `min-h-7` compact triggers), `max-w-[1600px]` workspace width, and scannable `.responsive-table` rows let operators see more SKUs, ledger entries, and KPIs without scrolling.
- **Royal Indigo, Periwinkle & Ocean Teal Hierarchy**: Grounded Royal Indigo (`#2D43D6`) leads Primary CTAs (`Primary`), active navigation pills, and `Tertiary` text controls, paired with Periwinkle Sky (`#6898F9`) in Dark Mode and Ocean Teal (`#2A97A6` / `--accent-teal`) on secondary analytical bars.
- **Accessible by Construction**: Native `<dialog>.showModal()` focus trapping, native `[popover]` anchoring, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and crisp `@media print` paper styling.

### Human-Centered Quality Gate

- Interactive controls maintain accessible hit targets (`var(--target-size)` and ergonomic `min-h-8` / `min-h-7` controls via `min-block-size` rather than rigid fixed heights on wrapped text).
- Text contrast remains `>= 4.5:1` (`>= 3.0:1` for UI boundaries/icons) across Light and Dark surfaces.
- Zero horizontal page overflow (`scrollWidth <= innerWidth + 1`) across desktop (`1536x864`, `1440x900`, `1280x800`), tablet (`768x1024`), and mobile (`390x844`).

---

## 2. Color & Surface Hierarchy (`Light` / `Dark` / `Forced Colors`)

Core design tokens compile from `packages/design-tokens/src/tokens.ts` into `packages/design-tokens/generated/tokens.css` and are imported by `apps/web/src/app/globals.css`:

| Token / Utility                                   | Light Mode Role (`Cool Mist & Royal Indigo`)                    | Dark Mode Role (`Deep Slate & Periwinkle Sky`)                   |
| ------------------------------------------------- | --------------------------------------------------------------- | ---------------------------------------------------------------- |
| `--bg-canvas`                                     | `#f8f9fc` crisp neutral mist application canvas                 | `#0e131f` deep slate dark canvas                                 |
| `--bg-surface` / `.erp-surface-card`              | Solid `#ffffff` primary card/table surface with clean elevation | Solid `#151c2c` primary card/table surface with hairline border  |
| `--bg-surface-muted` / `.erp-surface-subtle`      | Recessed `#f2f4f9` summary panels, KPI strips & subtle pills    | Elevated `#1e273b` Tier 2 recessed panels & subtle pills         |
| `--bg-surface-solid`                              | `#ffffff` opaque surface alias (`forced-colors: Canvas`)        | `#151c2c` dark slate opaque surface alias                        |
| `--bg-surface-elevated` / `.erp-surface-elevated` | `#ffffff` top-layer popovers, command palette, modals, drawers  | `#192133` elevated slate surface with crisp overlay shadow       |
| `--bg-sidebar` / `.erp-surface-sidebar`           | `#fafbfd` quiet light navigation rail (`w-56` / `w-14`)         | `#111726` quiet dark navigation rail                             |
| `--bg-topbar` / `.erp-surface-bar`                | `#ffffff` solid sticky utility bar (`3rem` height)              | `#151c2c` solid dark sticky utility bar                          |
| `--bg-input`                                      | `#ffffff` field fill with `>= 3:1` `--border-default`           | `#101624` recessed dark input fill with `--focus-ring` focus     |
| `--accent-primary` / `--accent-interactive`       | `#2d43d6` Royal Indigo CTA & active link/tab ink                | `#2d43d6` primary CTA + `#6898f9` Periwinkle Sky interactive ink |
| `--accent-teal`                                   | `#2a97a6` Ocean Teal secondary data series & progress bars      | `#3cc2cc` dark-calibrated Ocean Teal secondary accent            |
| `--table-header-bg` / `--table-row-hover`         | `#f4f6fb` mist header strip + `#eef1ff` indigo row hover        | `#192133` dark slate header strip + `#1c263d` row hover          |
| `--scrollbar-thumb`                               | `#6c768d` slate thumb (`>= 3:1` against canvas)                 | `#6f7c96` slate thumb (`>= 3:1` against dark canvas)             |

_(Legacy `.erp-glass-*` utility names remain mapped directly to solid `.erp-surface-*` rules in `globals.css` with zero `backdrop-filter` blur.)_

### Semantic Status & Workspace Cues

- **Primary / Active / Info**: Royal Indigo (`#2D43D6`) in Light Mode and Periwinkle Sky (`#6898F9`) in Dark Mode across active navigation indicators, active `UAT` badges, links, and primary sales chart bars.
- **Exception-Only Dashboard Highlighting**: Executive KPI cards render calmly by default; semantic danger (`--status-danger-solid`) and warning (`--status-warning-fg`) left border stripes appear strictly when real balances are overdue or stock is low.
- **Print & Forced Colors**: `@media (forced-colors: active)` enforces system colors (`Canvas`, `CanvasText`, `Highlight`); `@media print` and `ReceiptPrintDialog` guarantee crisp ink-on-white thermal/A4 receipts.

---

## 3. Typography, Myanmar Script & Responsive Breakpoints

- **Latin / Numeric**: System geometric sans UI paired with `tabular-nums` on every price, ledger balance, quantity, percentage, and KPI value. Exact financial/quantity formatting strictly uses server-returned decimals via `@retail-erp/shared-utils` helpers.
- **Myanmar Script Support (`html[data-locale="MY"]`, `.font-myanmar`)**: Uses `"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif` with **`line-height: 1.6`** to prevent clipped Myanmar diacritics, medials, and stacked subjoined consonants.
- **Viewport & Scroll Anchoring**: `viewport.colorScheme = "light dark"` and `scroll-padding-top: 4.5rem` prevent sticky-header overlap when jumping to anchors or validation errors.
- **Legacy WebKit Scrollbars**: `@supports not (scrollbar-color: auto)` resets `scrollbar-width: auto` so custom `::-webkit-scrollbar` styles apply cleanly where `scrollbar-color` is absent.

---

## 4. Top Chrome Budget & 3 Selectable Navigation Shells

### Top Chrome Height Budget

- `AdminUtilityBar` (`<header>`) keeps a single-row height budget **<= 72px** (`min-h-12` / `48px` target via `--erp-topbar-height: 3rem`) across all supported viewports.
- Left brand cluster, live workspace badge (`LiveWorkspaceBadge`), `command-palette-trigger`, and right controls cluster never overlap; `header-view-display-popover` always renders within viewport bounds.

### Navigation Shell Blueprints

1. **`DRAWER` (Default Desktop Rail)**: Sticky `.erp-surface-sidebar` (`w-56` expanded, `w-14` icon-collapsed) + compact `AdminUtilityBar` + mobile `MobileNavDrawer`.
2. **`TOP_MENU`**: Horizontal top menu strip anchored cleanly below the utility bar.
3. **`TILES`**: Command hub launcher & tile-first navigation.

- All 3 shells render **strictly 1** `<nav aria-label="Primary ERP Navigation">` landmark at a time, persisted via user preferences (`ADR-0009`).

---

## 5. Standard ERP Page Patterns & Component Kit

### Page Architecture Patterns

- **Main Content Container**: `<main>` wraps pages in `max-w-[1600px]` with compact padding (`px-3 py-3 sm:px-4 lg:px-5`).
- **Headers (`PageHeader`)**: Quiet muted context label (`text-xs font-medium text-[var(--text-muted)]`) + tight title (`text-lg sm:text-xl`), concise subtitle, and aligned action toolbar (`gap-2`).
- **Buttons (`Button`)**: Clear visual hierarchy matching the approved spec: **Primary** (`variant="default"`, Royal Indigo fill), **Secondary** (`variant="outline"`, crisp `#DADDE8` bordered surface), **Tertiary** (`variant="tertiary"`, clean indigo text link button), plus `secondary`, `ghost`, and `destructive`.
- **Cards (`Card` variants)**: `surface`, `metric`, `worklist`, `form`, `inspector`, and `warning` (`rounded-[var(--radius-card)]` = `10px`). Headers use compact `px-4 py-3` and content uses `px-4 pb-3.5 pt-0`.
- **Standardized Tabs (`.erp-tablist` / `.erp-tab`)**: Single unified horizontal scrollable tab strip with Royal Indigo active underline (`[aria-selected="true"]`), used across Operations (`imports`), Finance/Analytics (`reports`), Access (`users`), Settings, and `/admin/design-system`.
- **Filters (`FilterToolbar`) & Modals/Drawers (`ModalDialog`, `SlideOverDrawer`)**: Solid elevated containers (`.erp-surface-elevated`) with `6px` web control corners, compact `gap-2.5` / `space-y-3` form density, and accessible `--focus-ring` indicators.
- **Analytics (`DashboardTrendChart` & Payment Mix)**: Royal Indigo (`--accent-primary`) sales bars paired with Ocean Teal (`--accent-teal`) payment mix indicators and Amber expense comparison bars (`h-36` chart with accessible `sr-only` data table).

### Table Responsiveness & Notifications

- **`.responsive-table` & `.dashboard-compact-table`**: Mist/Slate table headers (`--table-header-bg`), compact cell density (`padding: 0.5rem 0.6875rem` default, `0.375rem 0.5625rem` compact, further tightened under `[data-density="COMPACT"]`), subtle hairline dividers (`tbody tr:not(:last-child) td`), and soft indigo row hover (`--table-row-hover`).
- **`ResponsiveTableWrapper`**: Preserves `mode="scroll"` (`display: table-header-group` on `<thead>` for desktop analytical tables such as dashboard Top Products / Low Stock and Business Reports) alongside responsive mobile card modes (`< 460px`).
- **Toasts (`ToastProvider`) & Alerts (`Alert`)**: Solid elevated notifications (`.erp-surface-elevated p-3`) using top-layer `popover="manual"` and semantic border/icon tones.
