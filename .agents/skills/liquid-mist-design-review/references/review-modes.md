# Review Modes A–F

Companion to [`../SKILL.md`](../SKILL.md). For every mode: establish context (protocol step 1),
load the always-load HIG set from [`../../apple-design/SKILL.md`](../../apple-design/SKILL.md),
add the mode's files below, and report with the What → Why → Liquid Mist → Fix shape.

HIG file names refer to `.agents/skills/apple-design/references/hig/`. Liquid Mist sources refer to
`docs/design-system/` unless stated.

## A. Visual Design Review

- **Scope**: typography, spacing, colors, visual hierarchy, layout, iconography, craftsmanship.
- **HIG files**: `typography.md`, `color.md`, `layout.md`, `icons.md`, `branding.md`, `dark-mode.md`, plus component pages on screen.
- **Liquid Mist sources**: `DESIGN_SYSTEM.md` §1, §3, §6; `TOKENS.md` §1–§6; `COMPONENTS.md` §2.
- **Checks**:
  - One primary action per section; hierarchy from the 15 type roles, not ad-hoc weights.
  - Status color appears only for real exception states, always with icon + text.
  - Spacing on the 4px grid (`--space-*` / `AppSpacing`); radius from `--radius-*` / `AppRadius`.
  - One icon family per surface, weight-matched to adjacent text; icon-only controls labelled.
  - Light and Dark both reviewed; Royal Indigo used with restraint (`ADR-0016`).
  - Craft: what is the screen's single job, and is boldness spent in one place (financial total,
    attention list) rather than decoration? Hairline ledgers are intentional (conflict C12).

## B. Accessibility Review

- **Scope**: contrast, keyboard interaction, touch targets, text scaling, screen readers, language
  support, reduced motion, reduced transparency.
- **HIG files**: `accessibility.md`, `voiceover.md`, `typography.md`, `color.md`, `motion.md`, `materials.md`, `keyboards.md`, `focus-and-selection.md`.
- **Liquid Mist sources**: `DESIGN_SYSTEM.md` §1.4 and §6; `COMPONENTS.md` §3 (focus, error, high-contrast states).
- **Checks** (failures are Critical):
  - Contrast computed from token hex values: `>= 4.5:1` text, `>= 3:1` UI boundaries, including
    alpha-composited Liquid Mist layers over worst-case underlays.
  - Keyboard: full POS and form flows without a pointer, visible `--focus-ring`, logical order,
    Escape/focus trap/focus restore on `ModalDialog`, `PosCartSheet`, `CommandPalette`.
  - Targets: Web coarse `44px` (compact `36px`, POS primary `44px`), Mobile `48dp`.
  - Text scaling: Web zoom 200% and Flutter `2.0x` without overflow; Myanmar line heights
    (`1.45`/`1.6` Web, `1.6` floor Flutter) without clipped diacritics; truncation minimized
    (`typography.md › Supporting Dynamic Type`).
  - Screen readers: semantic labels, `aria-live`/`Semantics(liveRegion)` for blocking errors,
    `MergeSemantics` for key–value rows, localized EN/MY labels (no raw enum leaks).
  - Reduced motion (`prefers-reduced-motion`, `MediaQuery.disableAnimationsOf`), reduced
    transparency / high contrast / `forced-colors` opaque fallbacks (`ADR-0011`).
- **Evidence**: `apps/web/e2e/v33-materials-and-a11y.spec.ts`, Flutter `meetsGuideline` tests and
  goldens under `apps/mobile/test/`.

## C. Interaction Review

- **Scope**: navigation, forms, feedback, dialogs, empty states, loading states, error prevention, recovery.
- **HIG files**: `feedback.md`, `loading.md`, `modality.md`, `alerts.md`, `undo-and-redo.md`, `entering-data.md`, `text-fields.md`, `searching.md`, `writing.md`, plus `sidebars.md` / `tab-bars.md` for navigation.
- **Liquid Mist sources**: `COMPONENTS.md` §1 (Dialogs & Full-Page Nav), §2.6; `human-centered-ui-ux` state matrix.
- **Checks**:
  - Full-page routes for ERP records; `ModalDialog` only for brief confirmations / 2-field actions.
  - Every screen covers Loading, Empty, Partial, Permission Denied, Error/Retry, Success.
  - Money/stock mutations show in-progress, duplicate-submit protection, retryable, and blocked
    states; blocking errors are inline `Alert`s, never auto-dismissing toasts.
  - Irreversible financial actions confirm with specific verbs (conflict C10).
  - Forms: explicit labels, `helperText`/`errorText`, choices over typing, sensible tab order,
    barcode-scanner (keyboard wedge) input never steals or loses focus unexpectedly.
  - Location always visible: `PageHeader` breadcrumbs/Back, safe `?returnTo=` round-trips.

## D. Motion Review

- **Scope**: duration, easing, gesture feedback, navigation transitions, reduced-motion behavior, performance.
- **HIG files**: `motion.md`, `feedback.md`, `gestures.md`, `playing-haptics.md` (iOS only), `materials.md`.
- **Liquid Mist sources**: `TOKENS.md` §4 (`--motion-fast 120ms`, `--motion-normal 160ms`,
  `--motion-slow 220ms`, `--ease-standard cubic-bezier(0.2, 0, 0, 1)`), `AppMotion`, `DESIGN_SYSTEM.md` §3.4.
- **Checks**:
  - Durations/easing come from motion tokens; no literal `ms` values or ad-hoc curves in features.
  - No motion on high-frequency cashier interactions beyond token-level state transitions
    (`motion.md › Providing feedback`); nothing makes people wait to act (`Let people cancel motion`).
  - Motion never carries meaning alone; reduced motion removes transforms and spinners degrade.
  - `backdrop-filter` is never animated; animate `transform`/`opacity` only; no layout thrash on
    POS cart updates.

## E. Liquid Mist Compliance Review

- **Scope**: canonical tokens, shared components, semantic variants, design documentation, Web/Flutter consistency.
- **Sources**: the merge checklist in `DESIGN_SYSTEM.md` §6, `COMPONENTS.md` §1 parity matrix,
  `TOKENS.md`, `ADR-0010`, `ADR-0011`.
- **Checks**:
  - Tokens generated from `packages/design-tokens/src/tokens.ts`; `check:sync` clean.
  - Shared primitives reused (`Button`, `Card`, `StatusBadge`, `ResponsiveTableWrapper`,
    `AppButton`, `AppCard`, `AppStatusBadge`); no feature-local re-implementations.
  - Semantic variants used as documented (`Card` `metric|worklist|form|inspector|warning`).
  - Web and Flutter render the same status tone, label, and icon for the same domain state.
  - Documentation contradictions (spec vs code vs docs) reported as findings with a proposed
    doc update — the reviewer does not pick a side silently.
- **Evidence**: `pnpm --filter @retail-erp/design-tokens check:sync`,
  `apps/web/e2e/v33-typography-and-tokens.spec.ts`, `/admin/design-system` explorer.

## F. Code Audit

- **Scope**: hardcoded design values, duplicated components, inconsistent patterns, accessibility
  omissions, expensive rendering behavior. Also run the Apple skill's
  [`code-audit.md`](../../apple-design/references/code-audit.md) checks that apply (Apple Pay only if present).
- **Starting searches** (a match is a lead, not a finding — open the file and confirm):

```bash
# Web: palette leaks, arbitrary font sizes, raw hex, square corners, stray blur, literal motion
grep -rnE "\b(bg|text|border|ring|fill|stroke)-(blue|slate|emerald|amber|rose|gray|red|green)-[0-9]{2,3}\b" apps/web/src
grep -rnE "text-\[[0-9.]+px\]" apps/web/src
grep -rnE --include="*.tsx" "#[0-9a-fA-F]{6}\b" apps/web/src
grep -rnE "rounded-none|border-radius:[[:space:]]*0" apps/web/src
grep -rnE --exclude=globals.css "backdrop-filter|backdrop-blur" apps/web/src
grep -rnE "duration-[0-9]+|transition-all|\bease-(in|out|in-out|linear)\b" apps/web/src
# Web: accessibility leads
grep -rnE "<div[^>]*onClick" apps/web/src
grep -rnE "<img\b" apps/web/src   # then confirm each has meaningful alt text
# Flutter: raw styles outside the theme layer
grep -rnE "fontSize:|FontWeight\.|Color\(0x|Colors\.[a-z]" apps/mobile/lib/features
grep -rnE "BorderRadius\.circular\([0-9]" apps/mobile/lib
grep -rnE --exclude=app_glass_surface.dart "BackdropFilter|ImageFilter\.blur" apps/mobile/lib
grep -rnE "Duration\(milliseconds: [0-9]+\)" apps/mobile/lib/features
```

- **Expensive rendering**: blur on scrolling content, animated filters, unbounded lists without
  virtualization, re-render storms on POS cart/quantity edits, oversized images without sizing.
- **Report** with `path:line`, and mark anything inferred without running the app as unverified.
