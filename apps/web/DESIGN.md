# Retail ERP Web — Enterprise Design System (`DESIGN.md`)

> Single source of truth for the Staff Admin ERP Web Portal (`apps/web`) — **Frosted Cobalt Blue Glassmorphism & High-Density Enterprise Workspace** (preserving server-persisted preferences per `ADR-0009`, WCAG 2.1 AA contrast, and Myanmar Unicode readability).

---

## 1. Visual Identity & Core Principles

- **Data-Dense Frosted Glass Hierarchy**: Layered translucent cards, bars, and drawers suspended above a restrained ambient blue mesh gradient (`--bg-mesh`), delivering modern visual depth without harming numeric legibility or scanning speed.
- **High Content Density**: Tightened vertical cadence (`space-y-3` / `space-y-3.5`), compact control heights (`min-h-8` / `h-8` default inputs and buttons, `min-h-7` compact triggers), `max-w-[1600px]` workspace width, and scannable `.responsive-table` rows let operators see more SKUs, ledger entries, and KPIs without scrolling.
- **Modern Cobalt Blue Primary Palette**: Anchored on Cobalt Blue (`#2563eb` / `blue-600`) for primary CTAs, active tabs/nav states, chart bars, and focus rings (`#60a5fa` / `blue-400` interactive highlights in Dark Mode).
- **Accessible by Construction**: Every frosted glass surface pairs `backdrop-filter: blur(...)` with specular inset highlights (`--glass-highlight`), crisp borders, explicit fallbacks for `@supports not (backdrop-filter: blur(1px))`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and crisp `@media print` paper styling.

### Human-Centered Quality Gate

- Interactive controls maintain accessible hit targets (`var(--target-size)` and compact `min-h-8` / `min-h-7` ergonomic controls with `min-block-size` rather than rigid fixed heights on wrapped text).
- Text contrast remains `>= 4.5:1` (`>= 3:1` for UI boundaries/icons) in both Light and Dark glass layers.
- Zero horizontal page overflow (`scrollWidth <= innerWidth + 1`) across desktop (`1536x864`, `1440x900`, `1280x800`), tablet (`768x1024`), and mobile (`390x844`).

---

## 2. Color & Surface Hierarchy (`Light` / `Dark` / `Forced Colors`)

Core design tokens are defined in `apps/web/src/app/globals.css`:

| Token / Utility                                 | Light Mode Role                                                                        | Dark Mode Role (`html.dark` / `prefers-color-scheme: dark`)                                          |
| ----------------------------------------------- | -------------------------------------------------------------------------------------- | ---------------------------------------------------------------------------------------------------- |
| `--bg-canvas` + `--bg-mesh`                     | Cool ice-blue canvas + soft sky/cobalt radial ambient mesh                             | Deep midnight-sapphire canvas + restrained cobalt/indigo glow                                        |
| `--bg-surface` / `.erp-glass-card`              | Translucent frosted white glass card with top specular edge (`--glass-highlight`)      | Frosted midnight navy glass card with crisp translucent border & elevation shadow (`--glass-shadow`) |
| `.erp-glass-subtle`                             | Compact nested KPI tiles, permission chips, invoice/cart summary boxes                 | Dark translucent recessed panels & nested pills                                                      |
| `--bg-surface-solid`                            | Opaque fallback when `backdrop-filter` is unsupported or `prefers-contrast: more`      | Deep slate opaque fallback (`forced-colors: Canvas`)                                                 |
| `--bg-surface-elevated` / `.erp-glass-elevated` | Popovers, command palette, modals, drawers, and toast notifications                    | High-clarity elevated dark sapphire glass                                                            |
| `--bg-sidebar` / `.erp-glass-sidebar`           | Translucent frosted navigation rail (`w-56` expanded / `w-14` collapsed)               | Deep midnight frosted navigation rail                                                                |
| `--bg-topbar` / `.erp-glass-bar`                | Compact frosted sticky utility bar (`--erp-topbar-height: 3rem`)                       | Dark translucent sticky utility bar                                                                  |
| `--bg-input`                                    | Frosted field fill for inputs & selects (`focus-visible` blue ring via `--focus-ring`) | Dark translucent input fill with bright Cobalt interactive focus ring                                |
| `--accent-primary`                              | `#2563eb` (Cobalt Blue primary actions, active nav, tabs)                              | `#2563eb` primary buttons + `--accent-interactive` (`#60a5fa` links, icons, indicators)              |
| `--table-header-bg` / `--table-row-hover`       | Soft icy slate header strip + subtle cobalt row tint on hover                          | Deep midnight table header + subtle blue row hover tint                                              |
| `--in-oklab` / `--scrollbar-thumb`              | `@supports` `in oklab` gradient interpolation + themed scrollbar thumb                 | Same smooth `oklab` gradient blends & dark scrollbar thumb                                           |

### Semantic Status & Workspace Cues

- **Primary / Active / Info**: Cobalt Blue (`blue-600` light / `blue-400` dark) across `StatusBadge` (`info`), breadcrumbs, card KPI top accents (`variant="metric"`), chart bars, and active layout/theme/locale toggles.
- **Success / Posted / In Stock**: Emerald semantic badges & subtle translucent fills.
- **Warning / Pending / Low Stock**: Amber semantic badges & warning banners (`variant="warning"`).
- **Danger / Void / Out of Stock**: Rose/Red semantic fills with accessible foreground contrast.
- **Print & Forced Colors**: `@media (forced-colors: active)` strips glass shadows and enforces system borders/colors (`Canvas`, `CanvasText`, `Highlight`); `@media print` and `ReceiptPrintDialog` (`print:*` utilities) guarantee crisp ink-on-white thermal/A4 receipts.

---

## 3. Typography, Myanmar Script & Responsive Breakpoints

- **Latin / Numeric**: Clean geometric sans UI paired with `tabular-nums` on every price, ledger balance, quantity, percentage, and KPI value. Exact financial/quantity formatting strictly uses server-returned decimals via `@retail-erp/shared-utils` helpers.
- **Myanmar Script Support (`html[data-locale="MY"]`, `.font-myanmar`)**: Uses `"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif` with **`line-height: 1.6`** to prevent clipped Myanmar diacritics, medials, and stacked subjoined consonants.
- **Viewport & Scroll Anchoring**: `viewport.colorScheme = "light dark"` and `scroll-padding-top: 4.5rem` prevent sticky-header overlap when jumping to anchors or validation errors.
- **Legacy WebKit Scrollbars**: `@supports not (scrollbar-color: auto)` resets `scrollbar-width: auto` so custom `::-webkit-scrollbar` styles apply cleanly where `scrollbar-color` is absent.

---

## 4. Top Chrome Budget & 3 Selectable Navigation Shells

### Top Chrome Height Budget

- `AdminUtilityBar` (`<header>`) keeps a single-row height budget **<= 72px** (`min-h-12` / `48px` target via `--erp-topbar-height: 3rem`) across all supported viewports.
- Left brand cluster, live workspace badge (`LiveWorkspaceBadge`), `command-palette-trigger`, and right controls cluster never overlap; `header-view-display-popover` always renders within viewport bounds.

### Navigation Shell Blueprints

1. **`DRAWER` (Default Desktop Rail)**: Sticky translucent `erp-glass-sidebar` (`w-56` expanded, `w-14` icon-collapsed) + compact `AdminUtilityBar` + mobile `MobileNavDrawer`.
2. **`TOP_MENU`**: Horizontal top menu strip integrated seamlessly into the frosted header stack.
3. **`TILES`**: Command hub launcher & tile-first navigation.

- All 3 shells render **strictly 1** `<nav aria-label="Primary ERP Navigation">` landmark at a time, persisted via user preferences (`ADR-0009`).

---

## 5. Standard ERP Page Patterns & Component Kit

### Page Architecture Patterns

- **Main Content Container**: `<main>` wraps pages in `max-w-[1600px]` with compact padding (`px-3 py-3 sm:px-4 lg:px-5`).
- **Headers (`PageHeader`)**: Compact blue eyebrow + tight title (`text-lg sm:text-xl`), concise subtitle, and aligned action toolbar (`gap-2`).
- **Cards (`Card` variants)**: `surface`, `metric` (Cobalt Blue top accent border), `worklist`, `form`, `inspector`, and `warning`. Headers use compact `px-4 py-3` and content uses `px-4 pb-3.5 pt-0`.
- **Standardized Tabs (`.erp-tablist` / `.erp-tab`)**: Single unified frosted horizontal scrollable tab strip with Cobalt active underline (`[aria-selected="true"]`), used across Operations (`imports`), Finance/Analytics (`reports`), Access (`users`), and Settings.
- **Filters (`FilterToolbar`) & Modals/Drawers (`ModalDialog`, `SlideOverDrawer`)**: Frosted elevated containers (`erp-glass-elevated`) with compact `gap-2.5` / `space-y-3` form density and crisp blue focus rings.
- **Analytics (`DashboardTrendChart`)**: Compact `h-36` Cobalt Blue bar visualization inside frosted containers.

### Table Responsiveness & Notifications

- **`.responsive-table` & `.dashboard-compact-table`**: Frosted sticky/tinted table headers (`--table-header-bg`), compact cell density (`padding: 0.5rem 0.6875rem` default, `0.375rem 0.5625rem` compact, further tightened under `[data-density="COMPACT"]`), subtle dividers (`--border-subtle`), and Cobalt-tinted row hover (`--table-row-hover`).
- **`ResponsiveTableWrapper`**: Preserves `mode="scroll"` (`display: table-header-group` on `<thead>` for desktop analytical tables such as dashboard Top Products / Low Stock and Business Reports) alongside responsive mobile card modes.
- **Toasts (`ToastProvider`) & Alerts (`Alert`)**: Elevated frosted glass notifications (`erp-glass-elevated p-3`) with Cobalt Blue `info` cues and accessible contrast.
