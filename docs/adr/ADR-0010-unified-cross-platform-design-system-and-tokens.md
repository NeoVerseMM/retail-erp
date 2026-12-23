# ADR-0010: Unified Cross-Platform Design System & Token Pipeline

**Status:** Accepted — Web-only (Material clause superseded by [ADR-0011](./ADR-0011-liquid-mist-v3-materials.md); Flutter codegen `app_tokens.g.dart` & cross-platform coupling superseded by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md))  
**Date:** 2026-11-24  
**Amends / Extends:** [ADR-0001](./ADR-0001-monorepo-pnpm-turborepo-independent-flutter.md), [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0009](./ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md)

> [!NOTE]
> **Status Update (`ADR-0023`, 2026-12-22):** Cross-platform Flutter Dart generation (`app_tokens.g.dart`) and Web ↔ Flutter token coupling in this record are superseded by [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md). `@retail-erp/design-tokens` now emits `packages/design-tokens/generated/tokens.css` exclusively for Web (`apps/web`), while `apps/mobile` maintains an independent native mobile design system (`apps/mobile/DESIGN.md`). The original historical decision text is preserved below.

## Context

Prior to this decision, Web (`apps/web/src/app/globals.css`, `apps/web/DESIGN.md`, Tailwind utility classes across `components/ui/`) and Mobile (`apps/mobile/lib/core/theme/app_tokens.dart`, `apps/mobile/DESIGN.md`) maintained independent copies of color values, spatial scales, corner radii, transition timings, and component usage guidelines. Furthermore, early Web styling leaned on ambient mesh gradients (`--bg-mesh`), translucent `backdrop-filter: blur(...)` chrome, neon glows, decorative rainbow KPI stripes, and hardcoded `blue-*` / `slate-*` utility drift.

Following human-centered structural cleanup and stakeholder review of the approved 5-swatch Foundation Color spec (`#2D43D6`, `#6898F9`, `#2A97A6`, `#DADDE8`, `#283347`), the cross-platform design system standardizes on **Cool Mist & Royal Indigo + Ocean Teal** over solid hairline surfaces, while keeping `apps/mobile` independent of Node/`pnpm` (`ADR-0001`).

## Decision

1. **Canonical Token Package (`@retail-erp/design-tokens` `v2.1.0`)**:
   - Establish `packages/design-tokens` inside the `pnpm`/Turborepo workspace as the **single source of truth** for the 5 foundation swatches (`foundationSwatches`), Light (`#F8F9FC` canvas / `#FFFFFF` solid surface / `#DADDE8` Cool Mist border / `#2D43D6` Royal Indigo primary / `#0D1B31` & `#283347` Deep Slate typography) and 3-tier Dark (`#0E131F` < `#151C2C` < `#1E273B` / `#2D43D6` CTA + `#6898F9` Periwinkle Sky accent) semantic schemes, Ocean Teal (`#2A97A6` light / `#3CC2CC` dark `--accent-teal`) data accent, solid surface presets (`surfacePresets`), typography scale, Myanmar `1.6` safe line height, 4 px spacing grid, tight architectural radii (`6px`–`16px`), calm motion durations (`120ms`–`220ms`), accessible touch floors (`>= 24px` fine / `>= 44px` coarse / `>= 48dp` mobile), core principles, and component decision contracts (`componentSpecs`).
2. **Checked-In Cross-Platform Code Generation**:
   - Provide `generate` (`--write`) and `check:sync` (`--check`) CLIs in `@retail-erp/design-tokens` emitting:
     - `packages/design-tokens/generated/tokens.css` (imported directly by `apps/web/src/app/globals.css` with Light, Dark, System `light-dark()`, `--accent-teal`, semantic `--status-*`, `--space-*`, `--radius-*`, `--motion-*`, and `--font-*` CSS custom properties).
     - `apps/mobile/lib/core/theme/app_tokens.g.dart` (committed `part of 'app_tokens.dart'` defining `GeneratedDesignTokens` consumed directly by `AppSpacing`, `AppRadius`, `AppTouchTarget`, `AppMotion`, `AppPalette`, and `AppTypography.myanmarLineHeight`).
   - Because `app_tokens.g.dart` is committed and `dart format`-clean, Flutter developers and CI run `flutter test` / `flutter build` with zero Node/pnpm dependency (`ADR-0001` preserved).
3. **Human-Centered & Anti-Slop Surface Discipline**:
   - Prohibit frosted glass `backdrop-filter: blur(...)`, radial mesh backgrounds, neon dark-mode shadows, bouncy `active:scale` button animations, `Sparkles` chrome icons, uppercase bright page eyebrows, and decorative rainbow KPI card top borders across both Web ERP and Flutter Mobile.
   - Reserve vivid semantic hues (`danger`, `warning`) for actual operational exceptions (overdue invoices, low stock, validation errors) paired with non-color icon + text cues, keeping all App Web routes free of hardcoded `blue-*` and `slate-*` utility drift.
4. **Automated Accessibility & Sync Gates**:
   - Enforce WCAG 2.1 AA contrast (`>= 4.5:1` text including hover CTA states, `>= 3.0:1` UI control boundaries, Ocean Teal chart bars, and focus rings), dark 3-tier luminance depth (`canvas < surface < surfaceSubtle`), and zero-drift file synchronization inside `@retail-erp/design-tokens` Vitest tests (`tokens.spec.ts`), `apps/web` Vitest tests (`design-system-explorer.spec.ts`), and `apps/mobile/test/{unit/design_tokens_test,widget/mobile_theme_density_test}.dart`.
5. **Living Web Explorer & Governance Documentation**:
   - Expose an RBAC-guarded (`settings.read`) interactive Design System Explorer at `/admin/design-system` displaying the 5-swatch Foundation Colors strip, live WCAG contrast ratios, real Web UI primitives (`Primary`, `Secondary`, `Tertiary` buttons), Web ↔ Mobile parity matrices, and Do/Don't guidelines directly from `@retail-erp/design-tokens`.
   - Maintain [DESIGN_SYSTEM.md](../design-system/DESIGN_SYSTEM.md) alongside updated [apps/web/DESIGN.md](../../apps/web/DESIGN.md) and [apps/mobile/DESIGN.md](../../apps/mobile/DESIGN.md).

## Consequences

- **Positive**:
  - Clean, high-contrast Cool Mist & Royal Indigo + Ocean Teal aesthetic unified across Staff Web and Customer/Staff Mobile.
  - Zero token drift between Web CSS custom properties and Flutter Material 3 `AppSemanticColors` / `AppTheme`.
  - Automated WCAG AA regression protection for every Light and Dark color change.
  - Self-documenting `/admin/design-system` workbench allows engineers and owners to inspect foundation swatches, contrasts, typography (EN + Myanmar), and approved primitives in real time.
- **Negative / Trade-offs**:
  - Contributors editing `packages/design-tokens/src/tokens.ts` must run `pnpm --filter @retail-erp/design-tokens generate` and commit updated generated artifacts (enforced by `check:sync` and unit tests).

## Alternatives Considered

1. **Retaining Frosted Blue Glassmorphism With Radial Mesh Gradients**: Rejected because translucent blurs, radial gradients, and hardcoded `blue-600` / `slate-*` utility sprawl harm daylight operational scanning and create CSS drift.
2. **Runtime JSON Loading in Flutter**: Rejected because loading asset JSON asynchronously delays first-frame theme construction and weakens static `const` compile-time safety across `AppTheme`.
3. **Publishing a Private npm + pub.dev Package**: Premature overhead for a single monorepo; local workspace package + checked-in `.g.dart` gives the same guarantee with zero registry latency.
