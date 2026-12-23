# ADR-0011: Liquid Mist v3.0 — Scoped Material Contract & Accessibility Fallbacks

**Status:** Accepted — Web-only (Flutter mobile material & Wave 3A/3B clauses superseded by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md))  
**Date:** 2026-11-24  
**Supersedes:** Blanket glassmorphism/blur prohibition clause of [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md) _(ADR-0010 remains preserved as historical architectural record)_  
**Extends:** [ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md), [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md), [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md)

> [!NOTE]
> **Status Update (`ADR-0023`, 2026-12-22):** All Flutter mobile (`apps/mobile`) Layer B Liquid Mist, `BackdropFilter`, and `sigma <= 14` clauses in this record are superseded by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md). The Scoped Two-Layer Material Contract (`<= 2` active blur regions, `<= 16px` blur cap, 100% opaque operational data, and automatic opaque accessibility/print fallbacks) remains canonical exclusively for Web (`apps/web`). The original historical decision text is preserved below.

## Context

`ADR-0010` established the canonical `@retail-erp/design-tokens` pipeline, the approved 5-swatch **Royal Indigo (`#2D43D6`), Periwinkle Sky (`#6898F9`), Ocean Teal (`#2A97A6`), Cool Mist (`#DADDE8`), and Deep Slate (`#283347`)** foundation palette, and strict surface discipline by banning unscoped frosted glass and ambient blurs that degraded daylight retail counter scanning.

While crisp opaque surfaces remain essential for monetary ledgers, SKU tables, POS tiles, and form inputs, modern desktop Web ERP chrome and mobile floating sheets benefit from lightweight spatial separation between persistent workspace navigation/overlays and scrolling transaction content underneath. Unregulated "glass everywhere" fails retail legibility and mobile GPU budgets; therefore, `v3.0.0` replaces the blanket ban with a formal **Scoped Material Contract** that preserves Royal Indigo, Cool Mist, Myanmar readability, and exact operational clarity.

## Decision

### 1. Preserve Canonical Foundation & Token Pipeline

- Maintain `@retail-erp/design-tokens` (`packages/design-tokens/src/tokens.ts`) as the single canonical source generating `packages/design-tokens/generated/tokens.css` and `apps/mobile/lib/core/theme/app_tokens.g.dart` (`ADR-0001`, with `check:sync` enforced explicitly in `.github/workflows/ci-web.yml`).
- Preserve all 5 approved foundation swatches, 3-tier dark slate depth (`#0E131F` < `#151C2C` < `#1E273B`), 4 px grid, tabular numerals (`tabular-nums` / `FontFeature.tabularFigures()`), `1.6` Myanmar safe line-height, and `>= 48 dp` mobile touch targets.

### 2. Scoped Two-Layer Material Contract

Every surface in `apps/web` and `apps/mobile` belongs strictly to one of two layers:

- **Layer A — Opaque Operational Data (ALWAYS 100% Solid)**:
  - POS catalog cards, quick-pick tiles, and active cart/totals/tender inspector panes.
  - All financial, invoice, receipt, stock, customer, and audit tables (`.responsive-table`, `AppCard` ledger rows).
  - All `Card` (`surface`, `metric`, `worklist`, `form`, `inspector`, `warning`), text/select/checkbox inputs, `Alert` / `AppErrorBanner` / `AppOfflineSyncBanner`, `EnvironmentBanner` (`UAT`/`DEMO`), and `ReceiptPrintDialog` (including `@media print`).
  - Zero `backdrop-filter` / `BackdropFilter` is permitted inside scrolling product or ledger lists.
- **Layer B — Liquid Mist Floating Chrome & Overlays (`<= 2` Simultaneous Active Blur Regions per Viewport)**:
  - **Web (`apps/web`)**: Permitted strictly on sticky `AdminUtilityBar` (`.erp-mist-bar::before`), `[popover="auto"]` menus (`View & Display`, `TopMenuBar` dropdowns), `CommandPalette`, `SlideOverDrawer` sticky header/footer, `MobileNavDrawer` panel, `ToastProvider` cards (`.erp-mist-overlay`), subtle `dialog::backdrop` scrims, and an optional subtle `in oklab` atmospheric canvas wash on `/login*` and `/` (`.erp-mist-canvas`, behind an opaque card). Note: `.erp-mist-bar` applies `backdrop-filter` on `::before` so `<header>` does not trap fixed fallback popovers inside a new containing block.
  - **Flutter Mobile (`apps/mobile`)**: Staged into two waves:
    - **Wave 3A (Immediate)**: Reusable `AppGlassSurface` and `AppBottomSheetScaffold` applied exclusively to the floating POS cart bar (`StaffPosScreen`) and the 5 modal bottom sheets (`PreferencesSheet`, `DiagnosticsSheet`, `_PosContextPickerSheet`, `PosCheckoutSheet`, `_StockAdjustSheet`), with inner cards, inputs, and totals kept opaque.
    - **Wave 3B (Deferred)**: `StaffShellScreen` and `PortalShellScreen` `NavigationBar` (`62`/`72 dp`) and `AppBar` remain **100% opaque** until Wave 3B scroll-under performance and `textContrastGuideline` frame benchmarks are validated on target Android hardware.

### 3. Bounded Blur & Alpha-Composited Contrast Budgets

| Material Layer                               | Light Base / Alpha | Dark Base / Alpha  | Web Blur Cap (`<= 16px`) | Flutter Sigma Cap (`<= 14`) | Worst-Case Composited AA Floor                                     |
| :------------------------------------------- | :----------------- | :----------------- | :----------------------- | :-------------------------- | :----------------------------------------------------------------- |
| `chrome` (Utility bar, drawer bar)           | `#FFFFFF` @ `0.86` | `#151C2C` @ `0.90` | `12px`                   | `10`                        | `>= 4.5:1` (`textPrimary`, `textSecondary`, `textMuted`, `accent`) |
| `floating` (Floating POS cart bar)           | `#FFFFFF` @ `0.88` | `#151C2C` @ `0.90` | `10px`                   | `10`                        | `>= 4.5:1` across all worst-case underlays                         |
| `overlay` (Popovers, sheets, palette, toast) | `#FFFFFF` @ `0.92` | `#192133` @ `0.92` | `16px`                   | `12`                        | `>= 4.5:1` across all worst-case underlays                         |

- **No Animated Blurs**: Never animate `backdrop-filter` or blur radius/sigma on scroll, hover, or open/close transitions.
- **Automated Alpha-Composited WCAG Verification**: `packages/design-tokens` (`contrast.ts` + `tokens.spec.ts`), Web Explorer (`design-system-helpers.ts`), and Flutter unit tests (`design_tokens_test.dart`) compute alpha-blended luminance (`compositeOver`) against worst-case underlying colors (`canvas`, `surface`, `primary`, `danger`, `textPrimary`) and fail CI if any ratio drops below `4.5:1`.

### 4. Mandatory Accessibility, Reduced-Transparency & Print Fallbacks

- **Web (`apps/web`)**: Every `.erp-mist-*` class degrades automatically to solid opaque `var(--bg-surface-solid)` / `var(--bg-surface-elevated)` with `backdrop-filter: none` under:
  - `@supports not (backdrop-filter: blur(1px))`
  - `@media (prefers-reduced-transparency: reduce)`
  - `@media (prefers-contrast: more)` (paired with `var(--border-default)`)
  - `@media (forced-colors: active)` (`Canvas`, `CanvasText`, `ButtonBorder`)
  - `@media print` (`#ffffff`, zero shadows/blurs)
- **Flutter (`apps/mobile`)**: `AppGlassSurface` bypasses `BackdropFilter` and renders solid opaque high-contrast surfaces whenever `AppMaterialTokens.reduceTransparency == true`, `MediaQuery.highContrastOf(context) == true`, or `MediaQuery.disableAnimationsOf(context) == true`. `MaterialApp.router` wires `highContrastTheme` and `highContrastDarkTheme`.

## Consequences

### Global Rounded Geometry System (`v3.0.0`)

- All Web (`apps/web`) and Flutter (`apps/mobile`) components under Liquid Mist `v3.0.0` enforce the 8-step canonical radius scale (`xs = 6px`, `sm = 10px`, `md = 14px`, `lg = 18px`, `xl = 24px`, `2xl = 28px`, `pill = 9999px`, `circle = 50%`).
- Arbitrary hardcoded `border-radius` / `BorderRadius` literals and sharp `0px` square visual components are prohibited. See `docs/design-system/TOKENS.md` and `docs/design-system/COMPONENTS.md`.

- **Positive**:
  - Introduces refined depth and visual hierarchy to floating chrome and overlays while keeping financial ledgers, POS checkout, Myanmar script, and forms 100% opaque and razor-sharp.
  - Prevents mobile Android GPU jank by bounding blur sigmas (`<= 14`), limiting active blur regions (`<= 2`), and keeping scrolling lists blur-free.
  - Protects users who require high contrast or reduced transparency with automatic OS-level opaque fallbacks and automated composited contrast tests.
- **Negative / Trade-offs**:
  - Introduces material alpha/blur tokens into `tokens.ts`, `generators.ts`, `tokens.css`, and `app_tokens.g.dart` that require synchronized updates and composited contrast test maintenance.
  - Splits Flutter adoption into Wave 3A (immediate) and Wave 3B (gated on hardware validation) rather than forcing immediate full-shell translucency.
