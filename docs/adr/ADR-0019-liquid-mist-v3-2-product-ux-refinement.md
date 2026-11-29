# ADR-0019: Liquid Mist v3.2 — Product-Wide UX Architecture, Myanmar Typography & Tablet-First POS

**Status:** Accepted (`Liquid Mist v3.2.0`)  
**Date:** 2026-11-27  
**Extends:** [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md), [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md), [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md)

## Context

Following `ADR-0016` (`Liquid Mist v3.1.0`), a full-product UX, responsive, and localization audit of the Duwun Star Staff Admin Web Portal (`apps/web`) revealed systemic usability and visual-clarity gaps:

1. **Unloaded Myanmar UI Font & Incomplete Localization**: `--font-myanmar` listed `"Noto Sans Myanmar"` without loading any webfont, causing OS-dependent fallback (`Myanmar Sangam MN` / `Myanmar Text`), while 683 hardcoded English UI literals, raw `toLocale*` dates, and `uppercase` labels produced mixed-language screens.
2. **Oversized Touch Targets & Truncated KPI Figures**: `@media (pointer: coarse)` set `--target-size: 44px` globally on every inline input/button, `MetricStrip` rendered decorative 3px vertical stripes while ellipsizing wide MMK values (`3,937,784.00 ...`), and 6-column KPI strips crowded `1280px` desktop screens.
3. **Tablet POS & Cart Line Density**: `POS_TWO_PANE_QUERY` required `1024px`, forcing `768×1024` tablets into modal sheets; each cart item occupied ~110px across 3 stacked boxes; cash-session and customer controls occupied two separate bordered cards; and category/quick-pay chips still used solid Royal Indigo (`ADR-0016` drift).
4. **Dashboard Hierarchy**: Duplicate `Shop Overview › Dashboard` breadcrumbs, header alert pills, centered "Owner Operations Control" layout with 4 nested boxes, and donut center text overflow obscured operational priorities.

## Decision

Adopt **Liquid Mist v3.2.0** across `apps/web` without altering `@retail-erp/design-tokens` token values, business logic, API contracts, database schemas, or `ADR-0011` blur guardrails:

1. **Self-Hosted Myanmar Typography (`next/font/google`)**:
   - Load variable `Noto_Sans_Myanmar` (`subsets: ["myanmar"]`, `display: "swap"`, `adjustFontFallback: false`) in `apps/web/src/app/layout.tsx` via `--font-noto-sans-myanmar`, bound to `--font-myanmar-ui` in `apps/web/src/app/globals.css`.
   - Disable `text-transform: uppercase` and extra letter spacing on `.uppercase` under `[data-locale="MY"]` / `[lang="my"]`.
   - Scope `h1..h3 { text-wrap: balance }` and `p, li { text-wrap: pretty }` inside `@layer base` so Tailwind `@layer utilities` (`.truncate`) overrides `text-wrap-mode` cleanly.

2. **Responsive Sizing, Touch Targets & Shell Consistency**:
   - Lower global coarse `--target-size` from `44px` to `40px` and provide `.erp-touch-primary` (`min-block-size: 44px` on `pointer: coarse`) for primary POS checkout CTAs and quantity steppers.
   - Do **not** add bottom tab navigation for the 19-module Staff Admin ERP Web Portal (`ADR-0008`); mobile continues to use `MobileNavDrawer` (`< lg`) plus the POS floating checkout pill (`< 768px` or height `< 600px`).
   - Hide redundant `ErpShell` breadcrumbs on `dashboard`, allow 2-line nav labels (`line-clamp-2 leading-snug`), and expose a compact header language toggle (`header-language-toggle`) in `AdminUtilityBar`.
   - Extend `PageHeader` with an optional full-width `filters?: ReactNode` row (`text-lg sm:text-xl` heading, `[text-wrap:pretty]` subtitle) and make `.erp-segmented` `max-w-full overflow-x-auto` so long Myanmar tab labels never cause horizontal overflow at `360px`–`390px`.

3. **Non-Ellipsized `MetricStrip` & `2xl` 6-Column Dashboard KPI Rule**:
   - Remove the decorative `3px` vertical indicator bar from `MetricStrip`; pair `warning`/`danger` tones with `AlertTriangle`/`AlertCircle` icons plus colored value text so color is never the sole indicator.
   - Configure `.erp-metric-value` with `white-space: normal; overflow-wrap: anywhere; text-wrap: balance; font-size: clamp(0.875rem, 6cqi, 1.125rem); line-height: 1.25;` inside `container-type: inline-size` cells so MMK totals wrap cleanly before the currency code instead of truncating with ellipsis.
   - Use `grid-cols-2 md:grid-cols-3 2xl:grid-cols-6` for the Dashboard 6-KPI band (`1280px` renders a balanced 3×2 grid; `>= 1536px` renders 6 columns).

4. **Dashboard Information Hierarchy**:
   - Order the Dashboard as: `PageHeader` (period `SegmentedControl` + branch select + `filters` quick actions) → unified 6-KPI `MetricStrip` → hairline-divided **"Needs Attention Today"** actionable list (replacing 4 alert boxes and header pills) → left-aligned **"Today's Cash & Sessions"** card with `<MetricStrip bare>` + sessions table → Sales/Receipts/Expenses trend (`lg:col-span-8`) + Payment Method Mix donut (`lg:col-span-4`, 2-line center amount + `MMK`) → Top Selling Products & Inventory Health → Recent Finalized Invoices.

5. **Tablet-First POS & Compact Active Cart**:
   - Shift `POS_TWO_PANE_QUERY` to `(min-width: 768px) and (min-height: 600px)` (`md:grid-cols-[minmax(0,1fr)_minmax(300px,340px)]`, `lg:grid-cols-[minmax(0,1.5fr)_minmax(320px,1fr)]`, `xl:grid-cols-[minmax(0,1.68fr)_minmax(360px,1fr)]`).
   - Merge cash-session status, customer picker, and session actions into one opaque compact context bar.
   - Convert category and tender chips (including `PosChangePad` quick cash bills) to neutral `.erp-chip` styling without nested padded boxes.
   - Render Active Cart items as a hairline `divide-y` list (`px-2.5 py-1.5`) with single-line truncated `SKU · secondaryName` caption and `@[300px]/cart-body` wrap threshold, achieving `78–79px` line height across `768px`–`1440px` while capping `pos-checkout-region` at `max-h-[45%]` above `pos-complete-footer`.

6. **Module-Scoped i18n, Date Formatting & Literal Gate**:
   - Organize new module translations in `apps/web/src/i18n/modules/*.ts` wired under `ErpDictionary.modules` with `formatMessage` placeholder interpolation and automated EN/MY parity + placeholder validation (`modules.spec.ts`).
   - Standardize display date/time formatting in `apps/web/src/lib/date-format.ts` using `en-GB` (`EN`) and `my-MM-u-nu-latn` (`MY` — Myanmar month names with Latin numerals consistent with MMK/quantity figures) in `Asia/Yangon`.
   - Enforce zero hardcoded English JSX/attribute literals via `apps/web/scripts/check-i18n-literals.mjs` (`pnpm --filter @retail-erp/web i18n:check`).

## Consequences

- `apps/web` achieves zero hardcoded English UI literals (`683 -> 0`), verified `Noto Sans Myanmar` font rendering, zero horizontal overflow across `360px`–`1920px`, and tablet-ready side-by-side POS operation at `768×1024` without changing any design token or Flutter theme code.
- All historical ADRs (`ADR-0010`, `ADR-0011`, `ADR-0016`) remain intact.
