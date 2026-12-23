# ADR-0021: Liquid Mist Wave 3B — Mobile Floating Liquid Glass Navigation Capsule & Anti-Slop Customer UX

**Status:** Superseded in full by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md) _(Originally Accepted 2026-12-07)_  
**Date:** 2026-12-07  
**Amends:** Mobile Wave 3B deferral clause (§2) of [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md)  
**Extends:** [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md), [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md), [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md), [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [ADR-0020](./ADR-0020-apple-hig-advisory-design-review.md)

> [!NOTE]
> **Status Update (`ADR-0023`, 2026-12-22):** This ADR is **superseded in full** by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md). `apps/mobile` is decoupled from Liquid Mist / Liquid Glass (`AppGlassSurface`, `AppGlassAppBar`, and `AppFloatingNavCapsule` are retired in favor of a clean native Material 3 baseline — `AppBar`, `NavigationBar`, `NavigationRail`, and standard opaque bottom sheets) under its own standalone `apps/mobile/DESIGN.md`. The original historical decision text is preserved below.

## Context

In [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md) §2, Flutter mobile (`apps/mobile`) staged the **Scoped Two-Layer Material Contract** into two waves:

- **Wave 3A** introduced `AppGlassSurface` (`floating` and `overlay` tiers) and `AppBottomSheetScaffold` for modal bottom sheets while keeping shell navigation and top app bars 100% opaque.
- **Wave 3B** deferred translucent shell navigation and top chrome pending bounded-blur GPU budget discipline, scroll-under legibility, and alpha-composited `textContrastGuideline` validation.

Subsequently, [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md) scoped `apps/mobile` (`iOS` and `Android` native only; zero Flutter Web) exclusively to the **Customer App** (`PortalShellScreen`, `Overview`, `Invoices`, `Receipts`, `Loyalty`, `PreferencesSheet`, `DiagnosticsSheet`), and [ADR-0020](./ADR-0020-apple-hig-advisory-design-review.md) established the Apple Human Interface Guidelines (HIG) advisory design review workflow while keeping **Liquid Mist v3.3.0** canonical.

An Apple HIG advisory audit of `apps/mobile` (referencing section headings `tab-bars.md › Phone (iOS)`, `materials.md › Liquid Glass`, `toolbars.md › Titles`, `layout.md › Visual hierarchy`, and `lists-and-tables.md › Mobile (iOS, iPadOS, visionOS)`) combined with an explicit Project Owner directive identified two sets of improvements:

1. **Wave 3B Functional Navigation & Header Layer**: On `< 1024 dp` phones and portrait tablets, the edge-to-edge flat bottom `NavigationBar` and static opaque `AppBar` compressed vertical ledger space without establishing clear spatial separation between persistent navigation controls and scrolling content. Additionally, `PortalShellScreen` repeated the shop name as the primary toolbar title on every tab and placed a 1-tap Sign Out `IconButton` directly adjacent to `PreferencesAppBarButton`, creating accidental logout risk.
2. **Residual AI-Slop Ornament & Ledger Friction**: While `apps/web` adopted flat hairline surfaces and restrained accents under [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md) and [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), `apps/mobile` retained default multi-layer `AppCard` drop shadows, decorative `3.5 dp` clipped vertical `accentStripeColor` bars, 4-stop glossy `LinearGradient` button sheens (`sculptedSheen`), duplicated shop-name headers inside tab scroll bodies, interactive drill-down rows without trailing disclosure chevrons, and multi-row `Wrap` filter chips without instant search on Invoices and Receipts.

## Decision

Activate **Liquid Mist Wave 3B** and enforce **Anti-Slop Flat Ledger Craft** across `apps/mobile` without changing backend APIs, database schemas, tenant security boundaries, or `@retail-erp/design-tokens` token values:

### 1. Wave 3B Shell Functional Layer (`<= 2` Active Blur Regions, `sigma <= 14`)

```mermaid
flowchart TD
  Viewport["Customer Mobile Viewport (apps/mobile)"]
  RouteCheck{"ModalRoute.isCurrentOf(context) && !AccessibilityOpaqueFallback?"}
  LayerBActive["Layer B Active Glass (sigma <= 12, <= 2 BackdropFilters)"]
  LayerBSuppressed["Layer B Degrades to 100% Solid Opaque Surface"]
  ModalOverlay["Modal Bottom Sheet Open: 1 Active Blur (overlay sigma = 12)"]
  LayerAContent["Layer A Content (AppCard, KPIs, Inputs, Banners): ALWAYS 100% Solid Opaque (0 Blurs)"]

  Viewport --> RouteCheck
  Viewport --> LayerAContent
  RouteCheck -- "Yes (Topmost Route)" --> LayerBActive
  RouteCheck -- "No (Covered by Sheet or A11y Fallback)" --> LayerBSuppressed
  LayerBSuppressed --> ModalOverlay
```

- **Floating Liquid Glass Navigation Capsule (`AppFloatingNavCapsule`)**:
  - On `< 1024 dp` viewports (`!AppBreakpoints.isDesktopOrWider`), replace the flat edge-to-edge bottom `NavigationBar` in `PortalShellScreen` with a floating `StadiumBorder` (`AppRadius.pillShape`) pill capsule built on `AppGlassSurface` (`floating` tier, `mistBlurFloatingSigma = 10`, `1 dp` `floatingBorder`, top `1 dp` `floatingSpecular` rim; informed by `tab-bars.md › Phone (iOS)` and `materials.md › Liquid Glass`).
  - Enforce `>= 48x48 dp` (`AppTouchTarget.minSize`) interactive hit regions across all 4 destinations (`Overview`, `Invoices`, `Receipts`, `Loyalty`), center and constrain the capsule to `maxWidth: 500` on `640..1023 dp` portrait tablets, apply compact outer horizontal margins on `< 360 dp` narrow phones so Myanmar labels never clip, and enable `Scaffold(extendBody: true)` with bottom safe-area + capsule scroll clearance so opaque ledger cards scroll cleanly beneath the capsule.
  - On `>= 1024 dp` (`AppBreakpoints.isDesktopOrWider`), preserve the **100% opaque** `NavigationRail` (`<= 220 dp` width, `1 dp` `VerticalDivider`).
- **Liquid Glass Chrome Header (`AppGlassAppBar`)**:
  - Extend `AppGlassSurface` (`AppGlassTier.chrome`) and adopt `AppGlassAppBar` (`chrome` tier, `mistBlurChromeSigma = 10`, `1 dp` bottom hairline `chromeBorder`, `extendBodyBehindAppBar: true`) across `PortalShellScreen`, `PortalInvoiceDetailScreen`, and `PortalReceiptDetailScreen`.
  - Render contextual toolbar titles (`toolbars.md › Titles`): `Overview` displays Shop Name + Customer subtitle; `Invoices`, `Receipts`, and `Loyalty` display the localized Section Title as the primary heading with Shop Name as the subtitle; detail screens display their localized document title with standard back navigation.
  - Move Sign Out out of the top `AppBar` and into `PreferencesSheet` to eliminate accidental 1-tap logouts next to the Preferences trigger.
- **Stacked Overlay Blur Suppression**:
  - Whenever a modal route (`PreferencesSheet`, `DiagnosticsSheet`) covers an underlying route (`!ModalRoute.isCurrentOf(context)`), underlying `chrome` and `floating` glass surfaces automatically suppress `BackdropFilter` and render solid opaque fallback fills.
  - Simultaneous active `BackdropFilter` regions per viewport never exceed `2`:
    - `LoginScreen` / `SplashScreen`: `0` active blurs.
    - `PortalShellScreen` (`< 1024 dp`, current route): `2` active blurs (`AppGlassAppBar` `chrome` + `AppFloatingNavCapsule` `floating`).
    - `PortalShellScreen` (`>= 1024 dp`) or Detail screens (`PortalInvoiceDetailScreen`, `PortalReceiptDetailScreen`): `1` active blur (`AppGlassAppBar` `chrome`).
    - Modal bottom sheet presented (`PreferencesSheet`, `DiagnosticsSheet`): `1` active blur (`AppBottomSheetScaffold` `overlay`, `sigma = 12`), with underlying shell blurs suppressed to `0`.

### 2. Layer A Opaque Content & Anti-Slop Ledger Discipline

- **100% Opaque Operational Content (`ADR-0011` Layer A, `materials.md › Liquid Glass`)**:
  - All content-layer surfaces — `AppCard`, `AppMetricTile`, `AppTextField`, `AppSearchField`, `AppErrorBanner`, `AppOfflineBanner`, `AppStatusBadge`, `AppReceiptShopHeader`, and `AppReceiptWalletCard` — remain **100% solid opaque** with zero `BackdropFilter` inside scrolling lists, forms, or financial summaries.
- **Anti-Slop Visual Craft & Scannable Hierarchy (`layout.md › Visual hierarchy`, `lists-and-tables.md › Mobile (iOS, iPadOS, visionOS)`)**:
  - **Flat Hairline Cards**: Remove default multi-layer drop shadows from `AppCard` in favor of crisp `1 dp` `colors.border` hairline borders over subtle canvas contrast (`#F8F9FC` -> `#FFFFFF` Light; `#09090B` -> `#18181B` True Dark).
  - **Zero Decorative Accent Stripes**: Remove `3.5 dp` clipped vertical `accentStripeColor` bars from feature screens; semantic state is communicated strictly via `AppStatusBadge` (icon + text) and typographic hierarchy.
  - **Clean Solid Buttons**: Remove 4-stop glossy `LinearGradient` sheens (`sculptedSheen`) and decorative shadows from `AppButton`, preserving flat semantic token fills in `StadiumBorder` pill geometry.
  - **No Redundant In-Body Shop Headers**: Remove duplicated shop-name headers inside `Invoices`, `Receipts`, and `Loyalty` scroll bodies because `AppGlassAppBar` persistently provides shop context.
  - **Trailing Disclosure Indicators**: Add trailing chevron disclosure indicators (`Icons.chevron_right_rounded`) on interactive drill-down rows and navigable summary tiles (`MergeSemantics`, `>= 48 dp` height) while leaving non-interactive cards free of false affordances.
  - **Instant Myanmar-Safe Search & Single-Row Filter Pills**: Wire `AppSearchField` for instant client-side search (matching invoice/receipt numbers, bilingual notes, payment methods, and formatted totals with Myanmar script safety) paired with a single-row horizontally scrollable filter pill strip on `PortalInvoicesScreen` and `PortalReceiptsScreen`.

### 3. Accessibility, Token & Governance Invariants

- **Canonical Token Reuse (Zero Drift)**: Consume existing `GeneratedDesignTokens` (`mistBlurChromeSigma = 10`, `mistBlurFloatingSigma = 10`, `mistBlurOverlaySigma = 12`, and Light/True Dark `MistChrome*`, `MistFloating*`, `MistOverlay*` colors in `apps/mobile/lib/core/theme/app_tokens.g.dart`) with zero divergence from `packages/design-tokens` and zero Node/`pnpm` requirement for Flutter builds (`ADR-0001`).
- **Unconditional Opaque Accessibility Fallbacks**: `AppGlassSurface`, `AppGlassAppBar`, and `AppFloatingNavCapsule` bypass `BackdropFilter` and render solid opaque surfaces whenever `MediaQuery.highContrastOf(context)`, `MediaQuery.disableAnimationsOf(context)`, `AppMaterialTokens.reduceTransparency`, or `AppTheme.highContrast*` is active, preserving `>= 4.5:1` alpha-composited and solid WCAG AA contrast, `1.6` Myanmar line-height safety, and `2.0x` text-scale resilience.
- **Advisory HIG Citation Hygiene (`ADR-0020`)**: Apple HIG guidance is referenced strictly by section heading (`file.md › Heading`); copyrighted HIG prose is never copied into repository documentation or UI strings. This ADR formally resolves the mobile shell deferral noted in `ADR-0020` Conflict Register `C2` while keeping `apps/web` material rules unchanged.
- **Zero Business Logic or Tenant Drift**: Instant search and filter pills operate exclusively as presentation projections over already-fetched, RLS-authorized `/api/v1/portal/*` responses; financial formatting continues to use exact `Decimal` (`MoneyFormatter`) with tabular numerals (`ADR-0014`).

## Consequences

- **Positive**:
  - Elevates mobile spatial hierarchy on phones and portrait tablets with a thumb-friendly floating navigation capsule and contextual top chrome while keeping every financial figure, Myanmar glyph, and ledger card 100% solid and razor-sharp.
  - Guarantees deterministic mobile GPU cost (`<= 2` active static blurs at `sigma <= 12`, dropping to `1` when modal sheets open and `0` under reduced-motion/high-contrast settings).
  - Eliminates decorative AI-slop shadows, glossy button gradients, clipped accent stripes, accidental 1-tap logouts, and multi-row chip clutter across the Customer App, aligning `apps/mobile` craft with `apps/web` (`ADR-0016`, `ADR-0019`).
- **Negative / Trade-offs**:
  - Scroll views under `extendBody: true` and `extendBodyBehindAppBar: true` must consistently respect safe-area top/bottom padding helper insets so the final ledger row and pull-to-refresh indicator never sit obstructed behind `AppGlassAppBar` or `AppFloatingNavCapsule`.
  - Client-side `AppSearchField` filters loaded paginated portal items instantaneously; if future customer accounts accumulate multi-hundred-document histories requiring cross-page query search, an additive server-side `search` query parameter on `/api/v1/portal/invoices` and `/api/v1/portal/receipts` will be introduced via `packages/api-contracts`.

## Alternatives Considered

1. **Retain Wave 3A edge-to-edge opaque `NavigationBar` and static `AppBar` indefinitely**: Rejected — leaves narrow mobile viewports visually boxed-in, fails to deliver the Project Owner-approved floating capsule navigation experience, and keeps accidental 1-tap Sign Out in the primary toolbar.
2. **Extend Liquid Glass translucency to `AppCard` ledger rows, `AppMetricTile`, or `>= 1024 dp` `NavigationRail`**: Rejected — violates `ADR-0011` Layer A financial legibility rules, conflicts with `materials.md › Liquid Glass` (content layer must not use glass), and risks exceeding the `<= 2` active `BackdropFilter` GPU ceiling.
3. **Fork iOS to `CupertinoTabBar` and Android to Material `NavigationBar`**: Rejected — breaks `ADR-0010` and `ADR-0020` (`C8`) shared cross-platform Liquid Mist identity and doubles widget/golden/accessibility maintenance.
