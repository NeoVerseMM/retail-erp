# ADR-0016: Liquid Mist v3.1 — Visual Refinement, Quiet Containers & Restrained Accent Hierarchy

**Status:** Accepted (`Liquid Mist v3.1.0`)  
**Date:** 2026-11-25  
**Extends:** [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md), [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md)

## Context

`ADR-0010` and `ADR-0011` established the unified cross-platform design-token pipeline (`@retail-erp/design-tokens`), Global Rounded Geometry (`xs` through `pill`/`circle`), Royal Indigo brand foundations, and the two-layer Liquid Mist Scoped Material Contract.

Visual auditing of the live Staff Admin Web Portal (`v3.0.0`) exposed three systemic visual-noise patterns across high-frequency screens (Dashboard, POS Counter, Catalog):

1. **Border Fatigue**: Heavy 3:1 form-control borders (`--border-default`) were applied to structural containers (elevated surfaces, dialogs, drawers, bottom sheets, popovers, and table headers), while muted surfaces (`.erp-surface-subtle`, `.erp-disclosure`), search fields, status badges, segmented tracks, and product tiles added redundant outlines.
2. **Royal Indigo Overuse**: Solid or strongly tinted Royal Indigo (`#2D43D6`) appeared on non-CTA selection chrome (range toggles, chart granularity/metric switches, POS categories, quick-pay tender chips, active sidebar bars, and secondary card borders), diluting primary checkout and submission actions.
3. **Nested Card Noise**: Dashboard split top KPIs across two separate bordered cards of uneven height, and POS quick-pick tiles layered bordered SKU chips inside bordered tiles inside a bordered catalog panel.

## Decision

Adopt **Liquid Mist v3.1.0** (`quiet-containers-restrained-accent`) across canonical tokens, Web shared primitives, high-traffic Admin/POS views, and Flutter theme parity while keeping all business logic, APIs, database schemas, and `ADR-0011` blur guardrails unchanged:

1. **Canonical Token Refinements (`packages/design-tokens/src/tokens.ts` -> `3.1.0`)**:
   - Simplify Light mode `materials.light.elevation.card` to a single subtle shadow (`0 1px 2px 0 rgb(13 27 49 / 0.04)`).
   - Shift `--table-row-hover` from indigo tint to neutral ink mist (`#f1f4fa` light, `#1c2538` dark).
   - Add `segmentSelectedBg` (`--bg-segment-selected`: `#ffffff` light, `#222e46` dark; `AppPalette.lightSegmentSelectedBg` / `darkSegmentSelectedBg` in Dart).
   - Refine `typography.styles.pageTitle` to `20px` / `26px` line-height, weight `600`, letter-spacing `-0.3px`.
   - Note: `@retail-erp/design-tokens` consumers import compiled JS from `dist/`; always run `pnpm --filter @retail-erp/design-tokens build` alongside `generate` so `apps/web` reflects token changes.
2. **Quiet Containers & Hairline Boundaries (`apps/web/src/app/globals.css`)**:
   - Demote structural containers (`.erp-surface-elevated`, `.erp-mist-floating`, `.erp-mist-overlay`, `dialog:not(.nav-drawer-dialog)`, `dialog.drawer-dialog:modal`, `dialog.pos-cart-sheet-dialog:modal`, `.nav-drawer-panel`, `[data-erp-popover][popover="auto"]`, and `.responsive-table th`) from `--border-default` to hairline `--border-subtle`.
   - Convert `.erp-surface-subtle`, `.erp-disclosure` (fixing the undefined `--bg-surface-subtle` reference to `var(--bg-surface-muted)`), `SearchInput`, `StatusBadge`, `Alert`, `EmptyState`, and unselected `.erp-chip` items to fill-first surfaces with `border-transparent`.
3. **Restrained Accent & Shared `SegmentedControl`**:
   - Introduce `SegmentedControl` (`apps/web/src/components/ui/segmented-control.tsx`) using a borderless `--bg-surface-muted` track and raised neutral `--bg-segment-selected` thumb (`aria-pressed="true"`).
   - Style selected `.erp-chip[aria-pressed="true"]` with inverted neutral high-contrast fill (`--text-primary` background / `--bg-surface` ink) instead of Royal Indigo.
   - Remove `.erp-tablist` bottom rule and style active `.erp-tab[aria-selected="true"]` with neutral `--bg-surface-muted` fill and `border-transparent`.
   - Remove the thick indigo active sidebar stripe in `ErpShell`, retaining only neutral `--bg-surface-muted` fill and a restrained `--accent-interactive` icon.
   - Reserve solid Royal Indigo strictly for primary `Button` (`variant="default"`) CTAs (such as `Complete Sale & Print`, now `min-h-11` with `loading` state and tactile `active:scale-[0.98]`) and meaningful data visualizations (charts, progress indicators, active in-cart item highlights).
4. **Unified Dashboard KPI Band & Fill-First POS Hierarchy**:
   - Merge Dashboard Hero Net Sales and `MetricStrip` (`bare` mode) into a single hairline-divided `<Card variant="metric">` without left indigo accent borders.
   - Convert POS Branch/Customer strip and catalog product tiles to `--bg-surface-muted` fill-first surfaces and elevate Grand Total (`text-xl sm:text-2xl font-bold text-[var(--text-primary)]`).
5. **Myanmar Heading Legibility**:
   - Apply `line-height: 1.45` to `h1, h2, h3` under `[data-locale="MY"]` / `[lang="my"]` while keeping body/button `--line-height-myanmar: 1.6`.
6. **Flutter Theme Parity (`apps/mobile/lib/core/theme/app_theme.dart`)**:
   - Align `AppTheme.chipTheme` and `AppTheme.segmentedButtonTheme` with `BorderSide.none`, neutral surface/ink fills, and `AppPalette.{light,dark}SegmentSelectedBg`.

## Accessibility Guardrails (Non-Negotiable)

- **WCAG 1.4.11 (`>= 3:1` UI Boundary Contrast)**: Standard form inputs (`Input`, `Select`, `Textarea`, `.erp-checkbox`, `.erp-radio`, `Switch`) retain `--border-default` (`#6C768D` light / `#6F7C96` dark) in all modes.
- **High-Contrast & Forced-Colors Fallbacks**: `@media (prefers-contrast: more)` and `[data-mist-fallback="high-contrast"]` remap `--border-subtle` to `--border-default` and explicitly restore `--border-default` on `.erp-chip`, `.erp-segmented`, and `.erp-search-input`. `@media (forced-colors: active)` continues restoring `ButtonBorder`.
- **`ADR-0011` Blur Budget Unchanged**: Maximum `2` simultaneous `backdrop-filter` regions per viewport, capped at `<= 16px` Web / `sigma <= 14` Flutter, never inside operational cards, tables, or POS grids.

## Consequences

- High-traffic retail screens achieve cleaner visual hierarchy and lower border noise without adding custom colors or breaking dark mode, Myanmar typography, or keyboard/screen-reader semantics (`role="group"`, `aria-pressed`, `aria-selected`, `aria-busy`).
- 11 secondary admin pages not yet refactored for layout still carry legacy local border utilities, though they immediately benefit from updated global tokens and shared primitives.

## Relationship to Existing ADRs

- **Extends** [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md) and [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md); supersedes neither.
