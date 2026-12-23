# ADR-0023: Web-Only Liquid Mist (`v3.5.0`) and Independent Flutter Mobile Design System

**Status:** Accepted  
**Date:** 2026-12-22  
**Supersedes:**

- [ADR-0021](./ADR-0021-liquid-mist-wave-3b-mobile-floating-glass-navigation-and-anti-slop-ux.md) **in full** (Mobile Wave 3B floating Liquid Glass navigation capsule, `AppGlassAppBar`, and mobile Liquid Mist coupling)
- Cross-platform Flutter Dart codegen (`app_tokens.g.dart`) and Web ↔ Flutter token coupling clauses of [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md)
- Flutter Mobile Layer B Liquid Mist material/blur clauses of [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md)
- Flutter theme parity clause (§6) of [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md)
- Cross-platform mobile Liquid Mist linkage in [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md)
- Web ↔ Flutter Liquid Mist authority/consistency clauses of [ADR-0020](./ADR-0020-apple-hig-advisory-design-review.md)

**Extends:** [ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md), [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md), [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md), [ADR-0018](./ADR-0018-high-precision-unit-conversions-and-quantity-scales.md)

## Context

Under [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md), [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md), [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md), [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [ADR-0020](./ADR-0020-apple-hig-advisory-design-review.md), and [ADR-0021](./ADR-0021-liquid-mist-wave-3b-mobile-floating-glass-navigation-and-anti-slop-ux.md), the repository operated a single cross-platform **Liquid Mist / Liquid Glass** design system backed by `packages/design-tokens` generating both Web CSS (`packages/design-tokens/generated/tokens.css`) and Flutter Dart (`apps/mobile/lib/core/theme/app_tokens.g.dart`).

As the two client surfaces matured under [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md) and [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), their users, workflows, and rendering architectures diverged fundamentally:

1. **Staff Admin ERP Web Portal (`apps/web`, Next.js 16 + Tailwind CSS 4)**:
   - Serves owners, managers, cashiers, stock keepers, and accountants across desktop, laptop, tablet POS, and mobile browsers.
   - Leverages modern browser capabilities — CSS custom properties (`light-dark()`, `@supports (backdrop-filter)`, `@starting-style`, CSS Anchor Positioning) and a zero-dependency WebGL2 optical glass lens engine (`apps/web/src/components/liquid-glass/`) — to deliver **Liquid Mist `v3.5.0`** floating chrome, quick-tempo glass popups, `14px` gradient scroll-edge feathers, and diamond-rim buttons over 100% opaque high-density ERP ledgers.
2. **Customer-Only Flutter Mobile App (`apps/mobile`, native iOS & Android)**:
   - Serves retail customers exclusively (`Overview`, `Invoices`, `Receipts`, `Loyalty`, `PreferencesSheet`, `DiagnosticsSheet`), runs independently of `pnpm`/Turborepo ([ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md)), and renders natively on iOS and Android via Flutter Material 3 / Impeller.
   - Forcing Flutter to mirror Web Liquid Glass optics through generated `app_tokens.g.dart` constants (`AppLiquidGlass`), composed `BackdropFilter` saturation filters (`AppGlassSurface`), custom Fresnel rim painters, and floating glass navigation capsules (`AppGlassAppBar`, `AppFloatingNavCapsule`) introduced unnecessary cross-platform token coupling, scroll-under inset fragility, GPU/golden maintenance overhead, and friction against building an idiomatic native mobile design system.

At the same time, brand recognition (**Duwun Star Royal Indigo `#2D43D6`**) and non-negotiable engineering/accessibility guardrails (WCAG 2.1 AA contrast, Myanmar Unicode legibility, tabular financial precision, mobile touch floors, and server-owned business logic) must remain consistent across both platforms without forcing shared visual tokens or material layers.

## Decision

Decouple **Web-Only Liquid Mist `v3.5.0`** from an **independent Flutter Mobile Design System** across code, token generation, documentation, and agent review governance:

```mermaid
flowchart TB
    Shared["Shared Product Core (ADR-0023)\n• Duwun Star Royal Indigo (#2D43D6)\n• WCAG 2.1 AA (>=4.5:1 text, >=3.0:1 UI)\n• Myanmar Unicode (Noto Sans Myanmar, >=1.55-1.6 lh, 0 tracking)\n• Tabular Numerals & Exact Decimal Math\n• >=48dp Mobile Touch Floor & Server-Owned Logic"]

    subgraph Web["Staff Admin ERP Web Portal (apps/web)"]
        Tokens["packages/design-tokens\n(Web-Only Liquid Mist v3.5.0)"] -->|"pnpm generate"| Css["packages/design-tokens/generated/tokens.css"]
        Css --> WebApp["apps/web\n(Liquid Mist v3.5.0 + /admin/design-system)"]
        WebDocs["docs/design-system/*\napps/web/DESIGN.md"] -.->|"Governs"| WebApp
    end

    subgraph Mobile["Customer-Only Flutter App (apps/mobile)"]
        MobileTheme["apps/mobile/lib/core/theme/\n(Native Material 3 Baseline — Zero packages/design-tokens)"] --> MobileApp["apps/mobile (iOS & Android)\nAppBar, NavigationBar, NavigationRail, Opaque Sheets"]
        MobileDocs["apps/mobile/DESIGN.md"] -.->|"Governs"| MobileApp
    end

    Shared -.-> Web
    Shared -.-> Mobile
```

### 1. Liquid Mist `v3.5.0` Is Strictly Web-Only (`apps/web`)

- `packages/design-tokens` (`@retail-erp/design-tokens`, `DESIGN_SYSTEM_VERSION = "3.5.0"`) is scoped exclusively to **Web (`apps/web`)**.
- `pnpm --filter @retail-erp/design-tokens generate` emits **only** `packages/design-tokens/generated/tokens.css` (and `check:sync` verifies only `tokens.css`). Flutter Dart codegen (`app_tokens.g.dart`) is removed from `packages/design-tokens`.
- `docs/design-system/{DESIGN_SYSTEM,TOKENS,COMPONENTS,MOTION}.md`, `apps/web/DESIGN.md`, and `/admin/design-system` govern `apps/web` exclusively as a Web-only design system and explorer.
- All Web Liquid Mist `v3.5.0` contracts remain canonical for `apps/web`:
  - 100% opaque Layer A operational data surfaces (`Card`, `.responsive-table`, POS tiles/totals, inputs, receipts, `ModalDialog` body) and bounded Layer B Liquid Mist chrome (`<= 2` active blur regions/viewport, `<= 16px` blur cap, automatic reduced-transparency / high-contrast / `forced-colors` / print opaque fallbacks per [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md)).
  - Single-source Web `--lg-*` optical tokens, `14px` pure-gradient scroll-edge feather beneath `.erp-mist-bar` (zero extra blur), unified CSS diamond-rim specular surface across `<Button>` and `<Button asChild>` (reserving WebGL2 `<GlassSurface>` for floating/optical controls), opaque `ModalDialog` with matching `1px` top specular rim, frosted header user popover, transient `Switch` touch-lens gleam, and `prefers-reduced-motion: reduce` WebGL2 pointer-catchlight freeze.

### 2. Independent Flutter Mobile Design System (`apps/mobile/DESIGN.md`)

- `apps/mobile` owns an independent mobile design system documented in `apps/mobile/DESIGN.md` and implemented solely inside `apps/mobile/lib/core/theme/` and `apps/mobile/lib/core/widgets/`.
- `apps/mobile` is completely decoupled from `packages/design-tokens` (`apps/mobile/lib/core/theme/app_tokens.g.dart` removed) and from Liquid Mist / Liquid Glass materials.
- As a clean, maintainable starting baseline for the upcoming dedicated Flutter mobile design system, `apps/mobile` retires `AppGlassSurface`, `AppGlassAppBar`, and `AppFloatingNavCapsule` and standardizes on clean native **Material 3** primitives:
  - Standard `AppBar`
  - Standard `NavigationBar` (`< 1024dp`) and `NavigationRail` (`>= 1024dp`)
  - Standard opaque modal bottom sheets (`PreferencesSheet`, `DiagnosticsSheet`)
- `apps/mobile` remains native iOS and Android only (**no Flutter Web**), independent of `pnpm` / Turborepo ([ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md)), and strictly the **Customer App** ([ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md)).

### 3. Shared Product Core Across Web & Flutter

While visual tokens, surfaces, materials, motion, components, and documentation evolve independently per platform, both `apps/web` and `apps/mobile` share the following non-negotiable core:

1. **Primary Brand Color**: **Duwun Star Royal Indigo (`#2D43D6`)**.
2. **Accessibility Contrast**: WCAG 2.1 AA (`>= 4.5:1` text, `>= 3.0:1` UI boundaries and controls) across Light, Dark, and High-Contrast modes, plus non-color-only status cues (icon + text).
3. **Myanmar Unicode Script Safety**: `Noto Sans Myanmar` font pairing, relaxed line heights (`>= 1.55`–`1.6`; `1.45` Web headings / `1.6` body and Flutter floor), zero letter-spacing, and zero uppercase transforms on Myanmar text so stacked Burmese consonants and diacritics never clip.
4. **Financial & Quantity Precision**: Tabular numerals (`tabular-nums` on Web, `FontFeature.tabularFigures()` on Flutter) driven strictly by server-authoritative `Decimal` / `decimal.js` values ([ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md), [ADR-0018](./ADR-0018-high-precision-unit-conversions-and-quantity-scales.md)).
5. **Touch Ergonomics**: `>= 48dp` interactive touch target floor on mobile (`apps/mobile`) and coarse-pointer floors (`44px` primary / `36px` compact shared controls) on Web.
6. **Server-Owned Business Logic & Preferences**: NestJS (`apps/api`) owns 100% of business rules, tenant isolation, and server-persisted Light/Dark/System theme and EN/MY locale preferences ([ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md), [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md)).

### 4. Platform-Scoped Design Review Governance

- **Web (`apps/web`)**: Reviewed via `.agents/skills/liquid-mist-design-review/SKILL.md` (keeping Web Liquid Mist `v3.5.0` canonical and `.agents/skills/apple-design/` read-only & advisory for foundations/principles only) alongside `.agents/skills/human-centered-ui-ux/SKILL.md`.
- **Mobile (`apps/mobile`)**: Reviewed against `apps/mobile/DESIGN.md` and `.agents/skills/human-centered-ui-ux/SKILL.md`, consulting the read-only `.agents/skills/apple-design/SKILL.md` directly as an **advisory** iOS/iPadOS platform ergonomics reference (never overriding `apps/mobile/DESIGN.md` or Material 3 Android ergonomics without evidence).

## Superseded & Amended ADR Matrix

| ADR                                                                                             | Superseded / Amended Clauses                                                                                                                                                      | What Remains Active                                                                                                                                                                                          |
| :---------------------------------------------------------------------------------------------- | :-------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| [ADR-0010](./ADR-0010-unified-cross-platform-design-system-and-tokens.md)                       | Flutter Dart code generation (`app_tokens.g.dart`), Web ↔ Flutter token parity checks, and cross-platform single-token coupling                                                   | Web `@retail-erp/design-tokens` (`tokens.ts` -> `tokens.css`), WCAG AA contrast gates, Royal Indigo brand DNA, and `/admin/design-system` Web Explorer                                                       |
| [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md)                                              | Flutter Mobile Layer B Liquid Mist clauses (Wave 3A/3B `AppGlassSurface`, `flutterMaxBlurSigma <= 14`, Flutter `BackdropFilter` fallbacks, mobile radius coupling to `tokens.ts`) | Web Scoped Two-Layer Material Contract (`<= 2` active blurs, `<= 16px`, 100% opaque operational data, accessibility & print fallbacks) for `apps/web`                                                        |
| [ADR-0016](./ADR-0016-liquid-mist-v3-1-visual-refinement.md)                                    | §6 Flutter Theme Parity (`apps/mobile/lib/core/theme/app_theme.dart`) and mobile `sigma <= 14` reference                                                                          | Web quiet hairline containers, fill-first surfaces, and restrained Royal Indigo hierarchy in `apps/web`                                                                                                      |
| [ADR-0019](./ADR-0019-liquid-mist-v3-2-product-ux-refinement.md)                                | Any cross-platform Liquid Mist linkage to `apps/mobile`                                                                                                                           | All `apps/web` UX architecture, self-hosted `Noto_Sans_Myanmar`, zero-literal `i18n:check`, `MetricStrip`, and tablet-first POS decisions                                                                    |
| [ADR-0020](./ADR-0020-apple-hig-advisory-design-review.md)                                      | Web ↔ Flutter Liquid Mist authority/consistency clauses and mobile Liquid Mist conflict rows (`C2`/`C8` in `liquid-mist-design-review`)                                           | Read-only vendored `.agents/skills/apple-design/` and advisory-only HIG review model (scoped via `liquid-mist-design-review` for Web, and directly alongside `apps/mobile/DESIGN.md` for Flutter iOS/iPadOS) |
| [ADR-0021](./ADR-0021-liquid-mist-wave-3b-mobile-floating-glass-navigation-and-anti-slop-ux.md) | **Superseded in full** — Mobile Wave 3B floating glass navigation capsule (`AppFloatingNavCapsule`), `AppGlassAppBar`, `AppGlassSurface`, and mobile Liquid Mist bindings retired | Non-glass customer UX principles (Sign Out inside `PreferencesSheet`, instant Myanmar-safe search, flat opaque ledgers, trailing disclosure chevrons) continue natively under `apps/mobile/DESIGN.md`        |

## Consequences

- **Positive**:
  - **Zero cross-platform build/token friction**: Web Liquid Mist `v3.5.0` can evolve CSS and WebGL2 optical ergonomics rapidly without breaking Flutter builds or regenerating `.g.dart` files; Flutter builds stay 100% self-contained in Dart ([ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md)).
  - **Clean native Flutter foundation**: Replacing custom `BackdropFilter` chrome (`AppGlassSurface`, `AppGlassAppBar`, `AppFloatingNavCapsule`) with native Material 3 `AppBar`, `NavigationBar`, `NavigationRail`, and opaque modal bottom sheets removes scroll-under inset complexity, eliminates custom mobile blur GPU cost, and establishes an uncluttered baseline for the dedicated Flutter mobile design system.
  - **Clearer documentation & agent governance**: Frontend engineers consult Web-only `docs/design-system/*`, `apps/web/DESIGN.md`, and `liquid-mist-design-review`; Mobile engineers consult `apps/mobile/DESIGN.md` without conflicting Web glass rules.
  - **Shared brand & safety intact**: Duwun Star Royal Indigo (`#2D43D6`), WCAG 2.1 AA, Myanmar Unicode readability, tabular financial numerals, and server-authoritative rules stay enforced on both surfaces.
- **Negative / Trade-offs**:
  - Visual tokens beyond the shared core (surface grays, elevation shadows, motion curves, corner radii) are no longer mechanically synchronized between Web and Flutter; intentional visual alignment relies on the shared core and independent platform design reviews rather than codegen.
  - Existing mobile widget/golden tests that asserted `BackdropFilter` / `AppFloatingNavCapsule` / `GeneratedDesignTokens` must be updated to verify the clean Material 3 baseline and standalone `apps/mobile/lib/core/theme/` tokens.

## Alternatives Considered

1. **Retain cross-platform `tokens.ts` -> `app_tokens.g.dart` and Wave 3B Flutter Liquid Glass**: Rejected — WebGL2/CSS optical glass and native Flutter Material 3 / Impeller have incompatible rendering primitives and UX ergonomics; maintaining artificial parity slowed both Web optical polish and idiomatic mobile evolution.
2. **Keep a shared minimal color-only codegen pipeline for Dart (`#2D43D6` + neutrals)**: Rejected — maintaining a Node-to-Dart generator, CI sync job, and committed `.g.dart` file solely for a handful of static brand/semantic hex values adds disproportionate build coupling for negligible benefit; documenting the shared brand hex (`#2D43D6`) and testing WCAG AA directly inside Flutter unit tests is simpler and fully decoupled.
3. **Adopt Cupertino-only iOS UI forked from Material Android inside `apps/mobile`**: Rejected — doubles Flutter widget and test maintenance across iOS and Android before the dedicated Flutter mobile design system is designed; starting from a clean, native Material 3 baseline keeps `apps/mobile` unified while allowing Apple HIG advisory improvements on iOS/iPadOS.
