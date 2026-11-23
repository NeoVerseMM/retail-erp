# Retail ERP Web — Enterprise Design System (`DESIGN.md`)

This specification defines the visual language, semantic color & typography tokens, responsive layout rules, navigation shell blueprints, and shared component registry for the `apps/web` **Staff Admin ERP Web Portal** (`Next.js 16` + `Tailwind CSS 4`).

> **Scope Note (`ADR-0008`)**: `apps/web` serves **Staff Admin ERP** routes exclusively (`(auth)` + `(admin)`). Customer Portal workflows live in `apps/mobile`.

---

## 1. Visual Identity & Core Principles

- **Design Concept**: **Precision Enterprise Retail Command Center** — inspired by SAP S/4HANA Fiori Launchpad, Odoo Enterprise, and Microsoft Dynamics 365 Business Central. High-density data legibility, calm hairline surface hierarchy (`1px` borders over elevated fills), and zero-clutter top chrome.
- **Zero Financial Ambiguity**: Monetary totals, unit prices, discounts, stock quantities, and KPI figures render strictly with `.tabular-nums` (`font-variant-numeric: tabular-nums`), comma-grouped integer formatting via pure string formatting (preserving exact 18-digit decimal precision without `Number`/`parseFloat`), and server-resolved decimal scale (e.g., `MMK` `0` decimals, `USD` `2` decimals).
- **Accessible by Construction (WCAG 2.1 AA)**:
  - Text contrast `>= 4.5:1` (`>= 3.0:1` for large headings, icons, and interactive UI boundaries).
  - Adaptive touch targets (`24px` fine pointer default; `44px` on `pointer: coarse` touch devices) without fixed clipping heights.
  - Non-color-only state semantics (every status badge and workspace indicator pairs color with text + icon/dot).
  - Strictly **one** `<nav aria-label="Primary ERP Navigation">` landmark exposed in the accessibility tree at any viewport or shell mode.
- **100% Server-Persisted Preferences (`ADR-0009`)**: Theme (`LIGHT`/`DARK`/`SYSTEM`), Navigation Shell (`DRAWER`/`TOP_MENU`/`TILES`), Locale (`EN`/`MY`), Table Density (`COMFORTABLE`/`COMPACT`), Default Workspace Mode (`LIVE`/`UAT`/`DEMO`), and `sidebarCollapsed` persist in PostgreSQL via `/api/v1/users/me/preferences` (zero `localStorage`/`sessionStorage` truth).

### Human-Centered Quality Gate

Every route must make a staff member's location, attention-required condition, and next safe action understandable without a tour. Hierarchy comes from task order, typography, spacing, and semantic surfaces—not decorative gradients, generic hero metrics, arbitrary badges, or duplicate card shells. Dribbble/Figma references may inform visual tone or composition only; they never override this system, operational workflow, or accessibility requirements.

---

## 2. Color & Surface Hierarchy (`Light` / `Dark` / `Forced Colors`)

Tokens are declared on `:root` with `color-scheme: light dark`, `light-dark()` + `@media (prefers-color-scheme: dark)` fallbacks, `<meta name="color-scheme">` synchronization, and Tailwind v4 `@custom-variant dark (&:where(.dark, .dark *));`.

| Token              | Role                                        | Light Mode | Dark Mode |
| :----------------- | :------------------------------------------ | :--------- | :-------- |
| `--bg-canvas`      | App background canvas                       | `#F8FAFC`  | `#090D16` |
| `--bg-surface`     | Cards, drawers, dialogs, tables             | `#FFFFFF`  | `#111827` |
| `--bg-subtle`      | Table headers, summary bands, toolbars      | `#F1F5F9`  | `#1E293B` |
| `--bg-muted`       | Hover fills, divider tracks                 | `#E2E8F0`  | `#334155` |
| `--text-primary`   | Headings, KPI figures, table primary text   | `#0F172A`  | `#F8FAFC` |
| `--text-secondary` | Labels, subtitles, table headers            | `#475569`  | `#CBD5E1` |
| `--text-muted`     | Captions, empty hints, secondary metadata   | `#64748B`  | `#94A3B8` |
| `--border-default` | Input, select, and button control borders   | `#CBD5E1`  | `#475569` |
| `--border-subtle`  | Hairline card and table cell dividers       | `#E2E8F0`  | `#334155` |
| `--accent-color`   | Active focus rings, primary accent controls | `#0F172A`  | `#38BDF8` |

### Semantic Status & Workspace Cues

- **Emerald (`FINALIZED`, `PAID`, `RECEIVED`, `POSTED`, `ACTIVE`, `LIVE`)**: Check/dot cue + crisp emerald pill.
- **Amber (`PARTIAL`, `PARTIALLY_RECEIVED`, `LOW STOCK`, `DEMO`)**: Alert/dot cue + warm amber contrast pill.
- **Indigo / Sky (`ORDERED`, `PREVIEWED`, `UAT`)**: Flask/dot cue + indigo/sky contrast pill.
- **Red (`VOID`, `VOIDED`, `REVERSED`, `OVERDUE`, `CANCELLED`)**: X/warning cue + high-contrast red pill.
- **Slate (`DRAFT`, `MIGRATED`, `ARCHIVED`)**: Neutral dot/tag cue.

---

## 3. Typography, Myanmar Script & Responsive Breakpoints

- **Font Stack (CSP-Safe)**: No external CDN font requests (`font-src 'self' data:` preserved). Standard sans falls back cleanly across system fonts (`Segoe UI`, `Roboto`, `.SF Pro`) + `"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN"`.
- **Myanmar Unicode (`[data-locale="MY"]` & `.font-myanmar`)**: Enforces `line-height: 1.6` across headings, table cells, form labels, buttons, and bilingual `nameSecondary` subtitles so stacked Burmese consonants/medials/diacritics never clip vertically.
- **Text Wrapping (`improve-text-layout-and-legibility`)**:
  - `h1, h2, h3 { text-wrap: balance; }`
  - `p, li { text-wrap: pretty; }`
  - `body { overflow-wrap: break-word; }` and `:where(a, code) { overflow-wrap: anywhere; }` (never `overflow-x: hidden` or `clip` on `html`/`body`).
- **Focus Safety**: `html { scroll-padding-top: 6rem; }` prevents keyboard-focused inputs from hiding beneath the sticky top chrome.
- **Verified Breakpoints**:
  - `390px` (Mobile Phone): Off-canvas top-layer `<dialog>` navigation drawer, stacked form/POS panes, single-row compact top bar with `View & Display` popover.
  - `768px` (Tablet): Multi-column KPI grids, compact header controls, slide-over drawers (`min(94vw, 36rem)`).
  - `1280px` (Standard Laptop): Full desktop `DRAWER` rail (`248px`/`68px`) or `TOP_MENU` 44px bar, 2-pane POS terminal (`7/5` split), full utility controls.
  - `1440px` (`max-w-[1600px]` Wide Desktop): Wide financial ledgers and side-by-side dashboard visualizations with zero horizontal page overflow.

---

## 4. Top Chrome Budget & 3 Selectable Navigation Shells

### Top Chrome Height Budget

- **`LIVE` Production**: Zero extra banner strip above the App Bar; workspace status renders as a discreet inline `LiveWorkspaceBadge` inside the single-row **`56px` (`min-h-14`)** sticky App Bar.
- **`DEMO` / `UAT` Sandboxes**: One slim, non-wrapping **`32px` (`min-h-8`)** environment strip above the `56px` App Bar displaying sandbox warning + Owner-only `Reset Demo Data` / `Reset UAT Data` CTA. Workspace switching always lives inside the App Bar switcher (or Mobile Nav Drawer on `< md`).

### Navigation Shell Blueprints

1. **`DRAWER` (Default Enterprise Sidebar)**:
   - Desktop (`>= lg`): Collapsible `248px` expanded / `68px` icon-rail left sidebar (`<aside className="hidden lg:flex">`) containing the single desktop `<nav aria-label="Primary ERP Navigation">` grouped by 6 ERP domains (`Executive`, `Sales & POS`, `Supply Chain`, `CRM & Loyalty`, `Finance & BI`, `System Administration`).
   - Mobile/Tablet (`< lg`): Hamburger button opens `MobileNavDrawer` (`<dialog className="nav-drawer-dialog">` with horizontal CSS scroll-snap, `IntersectionObserver` state tracking, and scroll-driven backdrop opacity fade).
2. **`TOP_MENU` (Full-Width Horizontal Ribbon)**:
   - Desktop (`>= lg`): `44px` single-row domain bar (`<nav className="hidden lg:block">`) with `Dashboard` link + 5 native `popover="auto"` domain dropdowns (`button[popovertarget]` + adjacent `<ul popover="auto">`), positioned via `@supports (position-area: block-end)` CSS Anchor Positioning with `getBoundingClientRect()` fallback, hover-preview (`pointerType !== "touch"`), and `focusout` handling.
   - Mobile/Tablet (`< lg`): Hamburger button opens `MobileNavDrawer`.
3. **`TILES` (SAP Fiori / Odoo Launchpad)**:
   - App Bar contains `<nav aria-label="Primary ERP Navigation">` with `All Apps` native `popover="auto"` 16-module quick switcher + `Dashboard` home link + active module chip.
   - On `/admin`, categorized 6-domain Launchpad Tiles render cleanly at the top with live operational count badges (`Low Stock`, `Pending POs`, `Overdue AR`) above the Executive KPIs.

---

## 5. Standard ERP Page Patterns & Component Kit

### Page Architecture Patterns

1. **Executive Dashboard (`/admin`)**: Compact `PageHeader` with `7D` / `30D` / `MTD` presets + Branch selector -> (optional `TILES` Launchpad) -> 6-card KPI grid -> `DashboardTrendChart` SVG grouped bar visualization + Payment Method Mix -> Horizontal `mode="scroll"` Top Products, Low-Stock Reorder Alerts, and Recent Invoices tables with direct drill-down links.
2. **2-Pane Counter POS Terminal (`/admin/pos`)**:
   - Left (`lg:col-span-7`): Quick-Pick Product Grid (instant search + category filter pills + clickable SKU/bilingual cards) + Editable Cart Lines (`+ / -` qty steppers, unit switcher, flexible price override).
   - Right (`lg:col-span-5 lg:sticky lg:top-20`): Branch & Customer selector (AR/Credit/Loyalty pills) + debounced auto-calculated Server Totals (`250ms` + manual `Calculate Totals`) + Split-Tender Payments with 1-click **`Exact`** cash fill + `Complete Checkout` + `Parked Carts (N)` `SlideOverDrawer`.
3. **List-First + Slide-Over Drawer / Modal CRUD**:
   - Applied on `Catalog`, `Inventory`, `Customers`, `Purchases`, `Invoices`, `Expenses`, `Branches`, and `Users`.
   - Primary data table renders **immediately above the fold** (`PageHeader` + primary CTA -> `FilterToolbar` -> `ResponsiveTableWrapper`).
   - Create/Edit forms and Inspectors open in `SlideOverDrawer` (`min(94vw, 36rem)` native `<dialog>` anchored right) or `ModalDialog` (`closedby="any"` + bounding-rect fallback), keeping lists clean and fast.
4. **Tabbed Configuration & Operational Workspaces**:
   - Used on `Payments` (`Collect AR Payment` / `History`), `Loyalty` (`Ledger & Adjust` / `Program & Rules`), `Imports` (`Bulk CSV/XLSX` / `Historical Paper Invoices`), `Reports` (`6` horizontally scrollable tabs), and `Settings` (`Personal Preferences`, `Workspaces & Demo Reset`, `Fiscal Settings`, `Sequences`, `RBAC Roles` with section quick-jump pills).

### Table Responsiveness & Notifications

- **Table Mode (`ResponsiveTableWrapper`)**: Defaults to `mode="scroll"` (horizontal scroll container with `role="region"`, `tabIndex={0}`, `aria-labelledby`, and sticky `thead`) so 2-column dashboard cards and wide financial tables NEVER collapse unexpectedly on desktop. Narrow card stacking (`@container (width < 460px)`) is strictly opt-in via `mode="stack"`.
- **Toast vs Inline Alerts**: Transient action confirmations (`Created product...`, `Saved settings...`) trigger fixed top-right `popover="manual"` notifications via `ToastProvider` (which pauses auto-dismiss on focus and avoids layout shift), while form validation and blocking errors display accessible inline `<Alert>` banners inside their active card/drawer.
