# Retail ERP SaaS — Unified Cross-Platform Design System (`v3.1.0` · Liquid Mist)

> **"Crisp Cool Mist operational ledgers paired with bounded Liquid Mist floating chrome across Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist, and Deep Slate—uniting daylight-legible retail workflows across Web ERP and Flutter Mobile."**

This document is the canonical specification for **Retail ERP SaaS** across **Staff Admin Web Portal (`apps/web`)** and **Customer Portal & Staff Mobile (`apps/mobile`)**, backed programmatically by [`packages/design-tokens`](../../packages/design-tokens/package.json), [`TOKENS.md`](./TOKENS.md), [`COMPONENTS.md`](./COMPONENTS.md), and governed by [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md) and [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md).

---

## 1. Core Principles (Why Every Decision Exists)

1. **Crisp Mist, Royal Indigo & Scoped Liquid Mist**: Shop counters operate in bright daylight and long shifts. All operational data surfaces (`Card`, tables, POS tiles, totals, inputs, receipts) stay **100% solid opaque** (`#F8F9FC` / `#FFFFFF` Light, `#0E131F` < `#151C2C` < `#1E273B` 3-tier Dark Slate) with `#DADDE8` / `#283347` hairline borders and Royal Indigo (`#2D43D6`) primary actions. Lightweight **Liquid Mist** translucency (`<= 2` active blur layers/viewport, capped at `<= 16px` Web / `sigma <= 14` Flutter) is scoped strictly to floating chrome and overlays (`ADR-0011`) with automatic opaque fallbacks.
2. **Consistency Creates Trust**: Shop owners, cashiers, and contractors handle real MMK money, stock counts, and customer credit. Predictable status badges, clear `Primary` / `Secondary` / `Tertiary` button emphasis, and tabular numerals prevent operator errors.
3. **Foundations First (Not Ad-Hoc Components)**: Every visual change begins at the 5 approved foundation swatches, semantic tokens, and material layers in [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) before entering Web or Mobile primitives.
4. **Accessible by Construction**: WCAG 2.1 AA contrast (`>= 4.5:1` solid AND alpha-composited over worst-case underlays, `>= 3.0:1` UI boundaries), visible focus rings (`--focus-ring`), reduced-transparency & high-contrast opaque fallbacks, non-color status icons, screen-reader labels, and `>= 48 dp` mobile hit targets are verified in CI.
5. **Cross-Platform Alignment, Not Identical Clones**: Web desktop uses solid hairline ledgers, keyboard command palettes (`Cmd/Ctrl + K`), and native `<dialog>` top layers; Mobile uses Material 3 touch sheets, thumb-zone navigation, and offline-tolerant POS queues—under one shared token vocabulary.
6. **Operational Precision & Myanmar Script Clarity**: All financial and quantity numbers apply tabular numerals (`tabular-nums` / `FontFeature.tabularFigures()`) driven strictly by server decimals; Myanmar (`MY`) views and bilingual cells enforce `line-height: 1.6` so stacked Burmese consonants and diacritics never clip.

---

## 2. Token Architecture & Cross-Platform Generation

To uphold `ADR-0001` (Flutter builds independently of `pnpm` / Turborepo) without duplicating design values or drifting between platforms:

```mermaid
flowchart LR
    Src["packages/design-tokens/src/tokens.ts\n(Canonical v3.0.0 Source)"] -->|"pnpm generate\n(--check in CI)"| Css["packages/design-tokens/generated/tokens.css\n(Imported by apps/web/src/app/globals.css)"]
    Src -->|"pnpm generate\n(--check in CI)"| Dart["apps/mobile/lib/core/theme/app_tokens.g.dart\n(Committed part of app_tokens.dart)"]
    Src -->|"Runtime TS import"| Explorer["/admin/design-system\n(Living Web Explorer + WCAG Audit)"]
```

- **Web (`apps/web`)**: `tokens.css` emits CSS custom properties for Light, Dark, and `light-dark()` System themes (`--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--accent-teal`, `--status-*`, `--mist-*`, `--elevation-*`, `--space-*`, `--radius-*`, `--motion-*`, `--font-*`). `apps/web/src/app/globals.css` separates opaque ledger primitives (`.erp-surface-*`) from bounded Liquid Mist chrome (`.erp-mist-bar`, `.erp-mist-overlay`, `.erp-mist-floating`, `.erp-mist-canvas`) with automatic fallbacks for `@supports not (backdrop-filter: blur(1px))`, `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and `@media print`.
- **Mobile (`apps/mobile`)**: `app_tokens.dart` delegates `AppSpacing`, `AppRadius`, `AppTouchTarget`, `AppMotion`, `AppPalette`, `AppSemanticColors`, `AppMaterialTokens`, and `AppTypography.myanmarLineHeight` to generated constants in `app_tokens.g.dart`, mapped into Material 3 via `AppTheme` (including `highContrastLight` / `highContrastDark`). Wave 3A applies `AppGlassSurface` & `AppBottomSheetScaffold` strictly to the floating POS cart bar and modal bottom sheets while keeping `NavigationBar`, `AppBar`, and list `AppCard`s opaque (`ADR-0011`).

---

## 3. Foundation Swatches & Scales

### 3.1 Five Approved Foundation Swatches (`foundationSwatches`)

| Swatch | Name               | Hex       | Role Across Web & Mobile                                                                        |
| :----- | :----------------- | :-------- | :---------------------------------------------------------------------------------------------- |
| 1      | **Royal Indigo**   | `#2D43D6` | Primary CTA buttons, active navigation indicator, Tertiary action ink, Light links & focus ring |
| 2      | **Periwinkle Sky** | `#6898F9` | Dark-mode interactive accent, links, active icons, and focus ring                               |
| 3      | **Ocean Teal**     | `#2A97A6` | Secondary data series, Payment Method Mix progress bars, and supporting brand accents           |
| 4      | **Cool Mist**      | `#DADDE8` | Crisp Light hairline borders (`border`), table dividers, and Dark secondary ink                 |
| 5      | **Deep Slate**     | `#283347` | Light secondary typography, neutral controls, and Dark hairline borders (`border`)              |

### 3.2 Semantic Color Tokens (`Light` & `Dark`)

| Semantic Token    | Light Hex             | Dark Hex              | Intended Usage                                                |
| :---------------- | :-------------------- | :-------------------- | :------------------------------------------------------------ |
| `canvas`          | `#F8F9FC`             | `#0E131F`             | Tier 0 application shell background                           |
| `surface`         | `#FFFFFF`             | `#151C2C`             | Tier 1 cards, sheets, tables, navigation chrome               |
| `surfaceSubtle`   | `#F2F4F9`             | `#1E273B`             | Tier 2 recessed inspector panels, search inputs, subtle pills |
| `surfaceElevated` | `#FFFFFF`             | `#192133`             | Top-layer modals, popovers, drawers, notifications            |
| `border`          | `#DADDE8`             | `#283347`             | `1px` hairline borders & table dividers                       |
| `controlBorder`   | `#6C768D`             | `#6F7C96`             | Interactive input & outline control boundaries (`>= 3:1` UI)  |
| `primary`         | `#2D43D6`             | `#2D43D6`             | Royal Indigo Primary CTA (`onPrimary: #FFFFFF`, `7.28:1` AA)  |
| `accent`          | `#2D43D6`             | `#6898F9`             | Active links, selected nav items, interactive icons           |
| `success` / Soft  | `#0F766E` / `#ECFDF5` | `#34D399` / `#092E26` | Posted, Finalized, Paid, Active, Live status                  |
| `warning` / Soft  | `#8F420A` / `#FEF3C7` | `#FBBF24` / `#312008` | Low Stock, Pending, Partial, Demo, Loyalty                    |
| `danger` / Soft   | `#B91C1C` / `#FEF2F2` | `#FCA5A5` / `#351319` | Overdue, Voided, Destructive CTA, Blocking errors             |
| `textPrimary`     | `#0D1B31`             | `#F4F6FB`             | Headings, ledger totals, primary body copy                    |
| `textSecondary`   | `#283347`             | `#DADDE8`             | Subtitles, table headers, field labels                        |
| `textMuted`       | `#58637A`             | `#95A0B8`             | Timestamps, secondary metadata, placeholder hints             |

### 3.3 Liquid Mist Material Layers (`ADR-0011`, `v3.0.0`)

Operational data surfaces (`Card`, `.responsive-table`, POS tiles/totals, inputs, receipts, banners, `AppCard` list items) are **ALWAYS 100% opaque**. Translucent Liquid Mist materials are limited to **at most 2 active blur regions per viewport** with **zero animation on `backdrop-filter`** and opaque fallbacks:

| Material Layer | Light Base / Alpha | Dark Base / Alpha  | Web Blur (`<= 16px`) | Flutter Sigma (`<= 14`) | Specular Rim (L / D)            | Worst-Case Composited AA                |
| :------------- | :----------------- | :----------------- | :------------------- | :---------------------- | :------------------------------ | :-------------------------------------- |
| `chrome`       | `#FFFFFF` @ `0.86` | `#151C2C` @ `0.90` | `12px`               | `10`                    | `#FFFFFF@0.92` / `#F4F6FB@0.10` | `>= 4.52:1` (Light), `>= 4.55:1` (Dark) |
| `floating`     | `#FFFFFF` @ `0.88` | `#151C2C` @ `0.90` | `10px`               | `10`                    | `#FFFFFF@0.95` / `#F4F6FB@0.12` | `>= 4.73:1` (Light), `>= 4.55:1` (Dark) |
| `overlay`      | `#FFFFFF` @ `0.92` | `#192133` @ `0.92` | `16px`               | `12`                    | `#FFFFFF@0.95` / `#F4F6FB@0.12` | `>= 5.15:1` (Light), `>= 4.54:1` (Dark) |
| `scrim`        | `#0D1B31` @ `0.45` | `#0E131F` @ `0.62` | `4px`                | N/A (barrier tint)      | —                               | Modal backdrop scrim                    |

### 3.4 Spatial, Radius, Motion & Typography Rules

- **Spacing (4 px Grid)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32`.
- **Global Rounded Geometry Radii (Liquid Mist v3.0.0)**: Zero sharp square corners; canonical 8-step scale `xs = 6px` (`--radius-xs`), `sm = 10px` (`--radius-sm` / desktop inputs), `md = 14px` (`--radius-md` / textarea & mobile inputs), `lg = 18px` (`--radius-lg` / cards, tables, menus, toasts), `xl = 24px` (`--radius-xl` / dialogs & exposed drawer edge), `2xl = 28px` (`--radius-2xl` / bottom sheet top corners), `pill = 9999px` (capsule buttons, search fields, chips, tabs, segmented controls, badges, floating bars), `circle = 50%` (icon buttons, circular FABs, radios, switch thumb). See [`TOKENS.md`](./TOKENS.md) and [`COMPONENTS.md`](./COMPONENTS.md).
- **Calm Motion**: `fast = 120 ms`, `normal = 160 ms`, `slow = 220 ms` (`cubic-bezier(0.2, 0, 0, 1)`), respecting `prefers-reduced-motion: reduce`; no bouncy `active:scale` button toys.
- **Typography Scale**: `displayHero` (`24/30`, w700), `pageTitle` (`18/23`, w700), `sectionTitle` (`15/20`, w600), `bodyStrong` (`13.5/18`, w600), `body` (`13.5/18`, w400), `label` (`11.5/15`, w600), `caption` (`11.5/15`, w400), with **`1.6` Myanmar line height**.

---

## 4. Shared Component Decision Matrix

Consult the interactive catalog at **`/admin/design-system`** (Staff Admin Web) or these canonical contracts before introducing any new UI element:

| Component           | Web Primitive (`apps/web`)                                                       | Mobile Primitive (`apps/mobile`)            | Use When                                                                                                                             | Avoid When                                                                    |
| :------------------ | :------------------------------------------------------------------------------- | :------------------------------------------ | :----------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| **Button**          | `Button` (`default`, `outline`, `tertiary`, `secondary`, `ghost`, `destructive`) | `AppButton`                                 | Single primary action per section; secondary bordered & tertiary link actions; destructive void/delete confirmations                 | Two primary buttons competing side by side or non-button `<div onClick>`      |
| **Card**            | `Card` (`metric`, `worklist`, `form`, `inspector`, `warning`)                    | `AppCard`                                   | Distinct operational sections matching semantic variant                                                                              | Identical generic card grids or decorative rainbow `border-t-2` stripes       |
| **StatusBadge**     | `StatusBadge`                                                                    | `AppStatusBadge`                            | Discrete document/stock/workspace states paired with icons                                                                           | Interactive filter buttons or color-only badges                               |
| **Alert / Banner**  | `Alert` (`default`, `success`, `warning`, `destructive`)                         | `AppErrorBanner`, `AppOfflineSyncBanner`    | Inline recoverable validation, permission, or stock blocks                                                                           | Hiding critical financial/stock rejections inside auto-dismissing toasts      |
| **Search Input**    | `SearchInput` (`--radius-search` = `9999px`)                                     | `AppSearchField` (`StadiumBorder`)          | Capsule catalog/ledger search with aligned search icon and circular clear button                                                     | Ad-hoc text boxes without clear button or semantics                           |
| **Input & Label**   | `Input` (`10px`), `Textarea` (`14px`) + `Label`                                  | `AppTextField` (`14dp`)                     | Accessible form capture paired with explicit labels                                                                                  | Placeholder-only fields, raw inputs, or card-per-field wrapping               |
| **Modal / Sheet**   | `ModalDialog` (`24px`), `SlideOverDrawer`                                        | `AppBottomSheetScaffold` (`28dp` top)       | Focused confirmations, detail inspection, mobile thumb sheets                                                                        | Nested dialogs or missing Escape/focus trapping                               |
| **Header / Chrome** | `PageHeader`                                                                     | `AppBar`, `AppSectionHeader`                | Establishing route context and top actions (`<h1>`)                                                                                  | Uppercase bright eyebrows above headings or filter forms inside headers       |
| **EmptyState**      | `EmptyState`                                                                     | `AppEmptyState`                             | Filtered 0-row or unpopulated screens with recovery CTA                                                                              | Blank containers or terse `"No items"` text                                   |
| **Tabular Ledger**  | `ResponsiveTableWrapper`                                                         | `AppKeyValueRow` + `AppMoneyText`           | Tabular MMK/quantity figures and responsive comparisons                                                                              | Floating-point formatting or proportional numerals                            |
| **Select & Checks** | `Select`, `Checkbox` (`6px`), `Radio` (`50%`), `Switch` (`pill`)                 | `DropdownButtonFormField`, `FilterChip`     | Brand-consistent dropdowns & boolean filter/permission toggles                                                                       | Raw unstyled `<select>` or sharp square checkboxes                            |
| **Liquid Mist**     | `.erp-mist-bar`, `.erp-mist-overlay`, `.erp-mist-floating`, `.erp-mist-canvas`   | `AppGlassSurface`, `AppBottomSheetScaffold` | Floating utility header, `[popover]`, Command Palette, SlideOverDrawer bars, Toast, POS floating cart bar, modal sheets (`ADR-0011`) | Data tables, POS product cards, totals panels, scrollable lists, print sheets |

---

## 5. Governance, Contribution & Outcome Metrics

### Changing or Adding a Token / Component

1. **Propose & Justify**: Confirm no existing semantic token or variant (`componentSpecs`) covers the user task. Never invent ad-hoc Tailwind palette overrides (`blue-*`, `slate-*`) inside pages or feature widgets.
2. **Edit Source**: Update [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts).
3. **Generate & Sync**: Run:
   ```bash
   pnpm --filter @retail-erp/design-tokens generate
   pnpm --filter @retail-erp/design-tokens check:sync
   ```
4. **Verify Quality Gates**:
   - Web & Contrast Tests: `pnpm turbo run build typecheck lint test`
   - Mobile & Dart Tests: `dart format --output=none --set-exit-if-changed ...`, `flutter analyze`, `flutter test`
   - Visual Inspection: Verify `/admin/design-system` and affected screens in Light, Dark, EN, and MY at laptop and `390px` mobile widths.
5. **Measure Outcomes (Not Outputs)**: Track zero custom hex/palette leaks, zero contrast/a11y regressions, zero `check:sync` drift failures, and consistent cross-platform UX across Staff Admin Web and Mobile portals.

---

## 6. Anti-Slop, Global Rounded Geometry & Scoped Material Review Gate

- **Mandatory Global Rounded Geometry**: Enforce `xs (6px)` through `2xl (28px)`, `pill (9999px)`, and `circle (50%)` via `--radius-*` and `AppRadius.*` — reject sharp `0px` square-cornered controls, card-per-field wrapping, and table-cell pill bloat.

Before merging any UI PR across Web or Mobile:

- [ ] All colors come from semantic tokens (`--*` on Web, `context.appColors` on Mobile)—new or refactored routes contain zero hardcoded `blue-*`, `slate-*`, `rose-*`, `amber-*`, or `emerald-*` utilities.
- [ ] Operational data surfaces (`Card`, tables, POS tiles/totals, inputs, receipts, banners) are **100% opaque**; Liquid Mist (`backdrop-filter` / `BackdropFilter`) is used strictly on approved floating chrome/overlays (`<= 2` active blur regions/viewport, Web `<= 16px`, Flutter `sigma <= 14`, zero animated blurs, zero blur inside scrollable lists).
- [ ] Reduced-transparency, high-contrast, `forced-colors: active`, and `@media print` fallbacks degrade all translucent surfaces cleanly to opaque solids.
- [ ] Status color appears only where real operational attention or exception state exists (e.g., overdue AR, low stock, voided/error state), paired with icon + text.
- [ ] Every changed screen handles Loading, Empty, Partial, Permission Denied, Error/Retry, and Success (plus Mobile Offline Sync where applicable).
- [ ] Myanmar text renders at `1.6` line height without clipped diacritics; numbers render with `tabular-nums` / `FontFeature.tabularFigures()`.
- [ ] Zero horizontal overflow across `390x844`..`1536x864` and `2.0x` mobile font scale.

---

## 7. Hardcoded Tailwind Color Cleanup Migration Plan (`apps/web` — 15 Affected Files)

To finish eliminating pre-existing hardcoded Tailwind color utilities (`rose-*`, `red-*`, `amber-*`, `emerald-*`) and raw native form controls without disturbing unrelated screens prematurely, cleanup is split into two explicit waves:

### Wave 1 — Shared Primitives & Core Operational Screens (Completed in `v3.0.0` Phase 2)

| File                                                | Legacy Patterns Replaced                                                                                                                   | Target Tokens / Primitives                                             |
| :-------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| `apps/web/src/app/(admin)/admin/pos/page.tsx`       | Hardcoded `rose-*` (`L1032, L1134, L1614`), `amber-*` (`L1034, L1447, L1708`), `emerald-*` (`L1449, L1700, L1716`), plus 6 raw `<select>`s | `--status-{danger,warning,success}-{fg,bg,border}` tokens + `<Select>` |
| `apps/web/src/app/(admin)/admin/invoices/page.tsx`  | Hardcoded `rose-600/400` (`L693`), 5 raw `<select>`s, raw `unpaidOnly` checkbox                                                            | `--status-danger-fg` + `<Select>` + `<Checkbox>`                       |
| `apps/web/src/app/(admin)/admin/inventory/page.tsx` | 5 raw `<select>`s + raw `lowStockOnly` checkbox                                                                                            | `<Select>` + `<Checkbox>`                                              |
| `apps/web/src/app/(admin)/admin/payments/page.tsx`  | 3 raw `<select>`s + custom segmented pill tablist (`L389–L422`)                                                                            | `<Select>` + standardized `.erp-tablist` / `.erp-tab`                  |

### Wave 2 — Remaining Admin Pages & Drawers (Deferred to Full Application Refactoring Phase)

| File                                                  | Audit Line(s) & Legacy Pattern                                                          | Planned Migration                                                      |
| :---------------------------------------------------- | :-------------------------------------------------------------------------------------- | :--------------------------------------------------------------------- |
| `apps/web/src/app/(admin)/admin/purchases/page.tsx`   | `L986` (`text-rose-600 dark:text-rose-400`), raw `<select>`s                            | `--status-danger-fg` + `<Select>`                                      |
| `apps/web/src/app/(admin)/admin/customers/page.tsx`   | `L642` (`text-rose-700 dark:text-rose-400`), raw `<select>` / `<input type="checkbox">` | `--status-danger-fg` + `<Select>` / `<Checkbox>`                       |
| `apps/web/src/app/(admin)/admin/expenses/page.tsx`    | `L1099` (`text-emerald-700 dark:text-emerald-400`), raw controls & custom pill tablist  | `--status-success-fg` + `.erp-tablist` / `<Select>` / `<Checkbox>`     |
| `apps/web/src/app/(admin)/admin/imports/page.tsx`     | `L476` (`text-rose-700`), `L745` (`text-emerald-700`), raw `<select>`s                  | `--status-{danger,success}-fg` + `<Select>`                            |
| `apps/web/src/app/(admin)/admin/settings/page.tsx`    | `L1102` (`text-emerald-700`), raw `<select>` / `<input type="checkbox">`                | `--status-success-fg` + `<Select>` / `<Checkbox>`                      |
| `apps/web/src/app/(admin)/admin/reports/page.tsx`     | `L828` (`bg-amber-100 text-amber-800`), raw `<select>` / `<input type="checkbox">`      | `--status-warning-{bg,fg}` / `StatusBadge` + `<Select>` / `<Checkbox>` |
| `apps/web/src/app/(admin)/admin/audit-logs/page.tsx`  | `L144` (`text-red-600`)                                                                 | `--status-danger-fg`                                                   |
| `apps/web/src/app/(admin)/admin/branches/page.tsx`    | `L481` (`text-red-700 hover:bg-red-50`), raw `<select>` / checkbox                      | `--status-danger-{fg,bg}` + `<Select>` / `<Checkbox>`                  |
| `apps/web/src/app/(admin)/admin/users/page.tsx`       | `L874` (`text-red-700`), raw `<select>`s                                                | `--status-danger-fg` + `<Select>`                                      |
| `apps/web/src/features/users/role-editor-drawer.tsx`  | `L256, L291, L324` (`text-red-700 dark:text-red-400`), raw checkboxes                   | `--status-danger-fg` + `<Checkbox>`                                    |
| `apps/web/src/features/users/staff-access-drawer.tsx` | `L293` (`text-red-700`), raw `<select>` / checkboxes                                    | `--status-danger-fg` + `<Select>` / `<Checkbox>`                       |

_(Also adopt `<Select>` / `<Checkbox>` in `catalog/page.tsx`, `loyalty/page.tsx`, `admin/page.tsx`, and `demo-reset-dialog.tsx` during Wave 2.)_

---

- **Myanmar parity & typography (`v3.2.0`)**: `apps/web` self-hosts variable `Noto_Sans_Myanmar` via `next/font/google` (`--font-myanmar-ui`), disables `.uppercase` transforms in `[data-locale="MY"]`, formats dates via `my-MM-u-nu-latn` (Latin digits + Myanmar months), and verifies zero hardcoded English literals via `i18n:check`.
- **Responsive layout strategy (`ADR-0019`)**: Mobile (`< 640px`) stacks cards/sheets with `MobileNavDrawer`; large phones (`640px`–`767px`) use 2-column KPIs and the POS 2-step `PosCartSheet`; tablets (`768px`–`1023px`) unlock side-by-side POS (`>= 768×600`) and 3-column KPIs; desktop (`1024px`–`1439px`) pairs the collapsible rail with 3×2 KPIs; large screens (`>= 1440px` / `2xl`) expand the Dashboard KPI band to 6 columns (`2xl:grid-cols-6`).

## 8. Liquid Mist v3.1 & v3.2 Refinements (`ADR-0016`, `ADR-0019`)

`v3.1.0` refines the established Liquid Mist `v3.0.0` architecture (`ADR-0011`) around **quiet containers and restrained brand accent** ([`ADR-0016`](../adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md)):

- **Hairline Containers & Fill-First Surfaces**: Demoted structural containers (elevated surfaces, drawers, dialogs, sheets, popovers, table headers) from `--border-default` to hairline `--border-subtle`, and moved subtle boxes, disclosures (`--bg-surface-muted`), search pills (`SearchInput`), status badges, alerts, and empty states to fill-first rendering without outlines.
- **Restrained Royal Indigo**: Introduced `SegmentedControl` (`--bg-segment-selected`), neutral ink-filled selected `.erp-chip` filters, borderless neutral active `.erp-tab` navigation, and hairline active sidebar highlighting so solid Royal Indigo anchors primary CTAs (`Complete Sale & Print`, form submits) and purposeful data cues.
- **Dashboard & POS Visual Hierarchy**: Merged Dashboard Hero Net Sales and KPI metrics into one hairline-divided `<Card variant="metric">`, adopted fill-first POS catalog tiles, elevated Grand Total typography, and added `Button` `loading` + tactile press feedback.
- **WCAG & Myanmar Parity**: Preserved `>= 3:1` `--border-default` on interactive form inputs/controls, high-contrast/reduced-transparency/forced-colors fallbacks, `<= 2` blur regions/viewport, `line-height: 1.45` on Myanmar `h1–h3`, and Flutter `AppTheme.chipTheme` / `segmentedButtonTheme` parity.
