# Liquid Mist Motion System (`v3.3.0`)

Canonical motion specification for **Duwun Star Retail ERP** across the **Staff Admin ERP Web Portal (`apps/web`)** and the **Customer-Only Flutter App (`apps/mobile`, iOS & Android)**, backed by [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) and governed by [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md), [`TOKENS.md`](./TOKENS.md), [`COMPONENTS.md`](./COMPONENTS.md), [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md), and [`ADR-0020`](../adr/ADR-0020-apple-hig-advisory-design-review.md).

Live interactive demonstrations & Reduced Motion preview: **`/admin/design-system` → Motion**.

---

## 1. Motion Philosophy & Five Mandatory Purposes

Duwun Star motion is **calm, precise, natural, subtle, consistent, responsive, and performance-first**. Retail cashiers, warehouse staff, managers, and customers operate these interfaces for hours at a time; motion must clarify state and spatial continuity without adding visual noise or slowing checkout.

Every animation must satisfy **at least one** of five operational purposes:

1. **Feedback**: Confirm that a press, toggle, search clear, save, or validation response occurred without delaying the next action.
2. **Orientation**: Help users understand where a popover, dialog, bottom sheet, or detail route entered from while keeping navigation chrome anchored.
3. **Continuity**: Preserve context during in-place state updates (e.g., `StatusBadge` tone transitions, tab/segment switches, theme cross-fade).
4. **Hierarchy**: Gently focus attention on top-layer confirmations (`ModalDialog`, `Toast`) while keeping dense operational tables visually quiet.
5. **Status**: Communicate meaningful progress or lifecycle changes cleanly in both standard and reduced-motion modes.

If an animation does not serve one of these purposes, **do not implement it**.

### Global Rules

- Never delay business operations (checkout, barcode scanning, invoice posting, keyboard navigation) to wait for an animation.
- Never block pointer or keyboard interaction while a transition is running.
- Never use elastic, bouncy, spring-overshoot, or playful consumer animations in ERP workflows.
- Never animate large collections or table rows simultaneously, and avoid decorative stagger delays.
- Never animate layout-thrashing properties (`width`, `height`, `top`, `left`, `margin`, `padding`, `box-shadow`) or `backdrop-filter` / `BackdropFilter` blur sigma (`ADR-0011`).
- Keep the interface visually stable during initial paint, loading, filtering, and route changes (target `CLS = 0`).

---

## 2. Duration Tokens (`motionDurationCatalog`)

All reusable Web and Flutter components must reference canonical motion duration tokens generated from `packages/design-tokens/src/tokens.ts`. Never hardcode arbitrary durations like `duration-150`, `duration-300`, or `Duration(milliseconds: 250)`.

| Token      | Duration | Web CSS Variable    | Flutter Constant     | Intended Use                                                                  |
| :--------- | -------: | :------------------ | :------------------- | :---------------------------------------------------------------------------- |
| `instant`  |    `0ms` | `--motion-instant`  | `AppMotion.instant`  | Reduced motion collapse and immediate state updates                           |
| `micro`    |  `120ms` | `--motion-micro`    | `AppMotion.micro`    | Button/tile press feedback, focus outlines, search clear button swap          |
| `fast`     |  `160ms` | `--motion-fast`     | `AppMotion.fast`     | Hover transitions, switches, checkboxes, tabs, chips, overlay/sheet exits     |
| `feedback` |  `180ms` | `--motion-feedback` | `AppMotion.feedback` | `StatusBadge` / `AppStatusBadge` tone shifts, toasts, inline alerts           |
| `normal`   |  `200ms` | `--motion-normal`   | `AppMotion.normal`   | `ModalDialog` enter, segmented controls, Flutter `MaterialApp` theme fade     |
| `moderate` |  `240ms` | `--motion-moderate` | `AppMotion.moderate` | Popovers, dropdown menus, mobile nav drawer, Flutter modal bottom sheet enter |
| `page`     |  `260ms` | `--motion-page`     | `AppMotion.page`     | Subtle SPA route content settle and Flutter push route transition             |

> **Compatibility alias**: `--motion-slow` (`motion.slowMs`, `AppMotion.slow`) remains `240ms` as a compatibility alias for `moderate` so existing consumers stay valid without breaking changes.

---

## 3. Easing Tokens (`motionEasingCatalog`)

Liquid Mist consolidates easing curves into **four non-redundant semantic tokens**:

| Token      | Cubic-Bezier / Curve         | Web CSS Variable  | Flutter Constant          | Intended Use                                                                                    |
| :--------- | :--------------------------- | :---------------- | :------------------------ | :---------------------------------------------------------------------------------------------- |
| `standard` | `cubic-bezier(0.2, 0, 0, 1)` | `--ease-standard` | `AppMotion.curveStandard` | Primary curve for in-place state changes, controls, switches, tabs, badges, and emphasized sets |
| `enter`    | `cubic-bezier(0, 0, 0.2, 1)` | `--ease-enter`    | `AppMotion.curveEnter`    | Deceleration curve so entering dialogs, popovers, toasts, sheets, and routes settle naturally   |
| `exit`     | `cubic-bezier(0.4, 0, 1, 1)` | `--ease-exit`     | `AppMotion.curveExit`     | Acceleration curve so dismissing overlays and sheets leave quickly without lingering            |
| `linear`   | `linear`                     | `--ease-linear`   | `AppMotion.curveLinear`   | Constant-rate indicators (subtle skeleton pulse, progress rotation, reduced-motion fallback)    |

### Consolidation & Naming Notes

- **Emphasized consolidated into Standard**: Both Standard and Emphasized evaluate to `cubic-bezier(0.2, 0, 0, 1)`. Keeping a duplicate alias with an identical value creates confusion without visual benefit, so Liquid Mist exposes one canonical `standard` curve.
- **Collision-safe CSS variable names**: Web uses `--ease-enter` (Standard Out) and `--ease-exit` (Standard In) instead of `--ease-out` / `--ease-in` to avoid colliding with Tailwind CSS v4's built-in `@theme` utility variables.

---

## 4. Distance & Subtle Scale Tokens (`motionDistanceCatalog`)

Movement is intentionally restrained so dense retail screens never feel jumpy:

| Token         |   Value | Web CSS Variable          | Flutter Constant          | Intended Use                                                       |
| :------------ | ------: | :------------------------ | :------------------------ | :----------------------------------------------------------------- |
| `micro`       |   `2px` | `--motion-distance-micro` | `AppMotion.distanceMicro` | Subtle clickable table row chevron nudge (`.erp-row-chevron`)      |
| `sm`          |   `4px` | `--motion-distance-sm`    | `AppMotion.distanceSm`    | Popover vertical settle (`-4px`) and SPA route settle (`4px`)      |
| `md`          |   `8px` | `--motion-distance-md`    | `AppMotion.distanceMd`    | Dialog entrance settle (`8px`), toast slide (`8px`), push distance |
| `press`       | `0.985` | `--motion-scale-press`    | `AppMotion.scalePress`    | Tactile button/POS quick-pick press feedback (`0ms` / `1` reduced) |
| `subtleEnter` |  `0.98` | `--motion-scale-enter`    | `AppMotion.scaleEnter`    | Subtle `ModalDialog` entrance scale (`0.98 -> 1.0`, no bounce)     |

---

## 5. Component Animation Patterns (Web & Flutter)

| Component / Surface      | Web Implementation (`apps/web`)                                                                                                              | Flutter Implementation (`apps/mobile`)                                                                                           |
| :----------------------- | :------------------------------------------------------------------------------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------------------------- |
| **Buttons & POS Tiles**  | `Button` (`--motion-micro` press `scale(var(--motion-scale-press))`, `--motion-fast` hover colors); POS tiles drop `box-shadow` transitions  | `AppButton` (`animationDuration: AppMotion.duration(context, AppMotion.micro)`, `AnimatedSwitcher` for loading spinner/icon)     |
| **Inputs & Search**      | `Input`, `Textarea`, `Select`, `SearchInput` (`--motion-micro` border/ring & clear-button transitions)                                       | `AppTextField`, `AppSearchField` (`AnimatedSwitcher` `AppMotion.micro` for clear button without horizontal shift)                |
| **Switches & Toggles**   | `Switch`, `Checkbox`, `Radio`, `SegmentedControl`, `.erp-tab`, `.erp-chip` (`--motion-fast` `--ease-standard`)                               | Material 3 `Switch`, `Checkbox`, `ChoiceChip` / `FilterChip` via `AppTheme`                                                      |
| **Cards & Table Rows**   | `Card interactive` (`.erp-card-interactive`, `--motion-fast` border/surface tint); static `Card variant="metric"`; `.erp-row-chevron` `2px`  | `AppCard` Material InkWell feedback; opaque list rows stay horizontally static                                                   |
| **Popovers & Dropdowns** | `[data-erp-popover][popover="auto"]` using `@starting-style` + `allow-discrete` (`240ms` enter / `160ms` exit, `-4px`, constant blur)        | Material 3 `PopupMenuThemeData` & tooltips                                                                                       |
| **Dialogs**              | `ModalDialog` (`dialog:not(.nav-drawer-dialog)` `@starting-style`: `200ms` enter / `160ms` exit, `8px` + `0.98`, `ModalStackManager` intact) | Material 3 `DialogThemeData` with calm fade/scale                                                                                |
| **Bottom Sheets**        | `PosCartSheet` (`ModalDialog`-backed native top-layer sheet)                                                                                 | `AppBottomSheetScaffold` + `showAppGlassModalBottomSheet` passing `sheetAnimationStyle: AppMotion.sheetAnimationStyle(context)`  |
| **StatusBadge**          | `.erp-status-badge` (`--motion-feedback` `180ms` color/bg/border cross-fade only; fixed height, zero bounce)                                 | `AppStatusBadge` (`AnimatedContainer` `AppMotion.feedback` `curveStandard` color/border transition; `Duration.zero` reduced)     |
| **Loading & Feedback**   | `TableSkeleton` (`.erp-skeleton-pulse` `1.6s` linear opacity, static when reduced); `.erp-toast-card` (`180ms` `8px`); opaque inline `Alert` | `AppLoadingState` & `AppButton` loading collapse `CircularProgressIndicator` to a static ring (`value: 0.72`) when reduced       |
| **Sidebar / App Shell**  | Sidebar toggles cleanly without `transition-[width]` layout thrash; `MobileNavDrawer` uses `motion.moderateMs` (`0ms` under reduced motion)  | `PortalShellScreen` opaque `NavigationBar` (`animationDuration: AppMotion.duration(context, AppMotion.fast)`) & `NavigationRail` |

---

## 6. Navigation Animation Rules

### Web (`apps/web`)

- **Anchored Shell Chrome**: The sidebar (`DRAWER`), `TopMenuBar`, and sticky `AdminUtilityBar` never slide or remount during client navigation.
- **Subtle Content Settle (`RouteTransitionShell`)**: Mounted strictly inside `<main>` in `ErpShell`, applying `.erp-route-enter` (`--motion-page` `260ms`, `--ease-enter`, opacity `0.4 -> 1` + `translateY(4px -> 0)`) **only on subsequent client pathname changes** (never on first paint or full reload). The class is removed immediately on `animationend` so no persistent `transform` can interfere with nested `position: fixed` elements.
- **Dedicated Full-Page ERP Routes**: Per [`COMPONENTS.md`](./COMPONENTS.md), `SlideOverDrawer` has been retired in favor of dedicated App Router pages (`/new`, `/[id]`, `/[id]/edit`, `/[id]/statement`) with `PageHeader` breadcrumbs and `?returnTo=` round-trips. Full-page routes use the same subtle `RouteTransitionShell` settle rather than horizontal drawer slides.

### Flutter (`apps/mobile`)

- **Theme-Level Page Transitions (`AppMotion` / `LiquidMistPageTransitionsBuilder`)**: Wired in `AppTheme` for both `TargetPlatform.iOS` and `TargetPlatform.android`, and applied on `go_router` detail routes (`PortalInvoiceDetailScreen`, `PortalReceiptDetailScreen`) via `buildLiquidMistPage(...)`.
- **Subtle Continuity + Native Back Gesture**: Pushes gently combine a `260ms` (`AppMotion.page`) opacity fade (`0.4 -> 1`) and `4%` directional settle (`--ease-enter`), pop faster in `160ms` (`AppMotion.fast`, `--ease-exit`), preserve native iOS swipe-back (`route.popGestureInProgress`), and snap cleanly (`Duration.zero`) under `MediaQuery.disableAnimationsOf(context)`.
- **Theme Mode Switch**: `MaterialApp.router` uses `themeAnimationDuration: AppMotion.normal` (`200ms`) and `themeAnimationCurve: AppMotion.curveStandard`.

---

## 7. Reduced Motion & Accessibility Behavior

Duwun Star targets **WCAG 2.2 AA** and **WCAG 2.2 SC 2.3.3 (Animation from Interactions — AAA)**.

### Web (`apps/web`)

1. **OS Precedence**: `@media (prefers-reduced-motion: reduce)` unconditionally collapses `--motion-micro` through `--motion-page` (and `--motion-slow`) to `0ms`, `--motion-distance-*` to `0px`, `--motion-scale-*` to `1`, sets `scroll-behavior: auto`, and disables keyframe animations and chevron transforms.
2. **Client-Local App Preference**: Staff users can also enable **Reduce Motion** in `/admin/settings` and `/admin/profile` (stored locally in `localStorage` under `retail_erp_motion_pref` as `"SYSTEM" | "REDUCE"` so API/DB schemas remain untouched). `PreferencesProvider` computes `isReducedMotion = systemPrefersReducedMotion || motionPreference === "REDUCE"` and sets `document.documentElement.dataset.reducedMotion`.
   - **Non-Override Rule**: When the OS reports `prefers-reduced-motion: reduce`, the app preference **never** re-enables motion; the Settings/Profile control locks into Reduced Motion with an explicit explanation.
3. **Scoped Explorer Preview**: Toggling Reduced Motion inside `/admin/design-system → Motion` applies `data-reduced-motion="true"` strictly to the showcase container so reviewers can verify collapsed timings safely.

### Flutter (`apps/mobile`)

- All motion helpers read `MediaQuery.disableAnimationsOf(context)` via `AppMotion.shouldReduceMotion(context)`:
  - `AppMotion.duration(context, normal)` → `Duration.zero`
  - `AppMotion.curve(context, curve)` → `AppMotion.curveLinear`
  - `AppMotion.sheetAnimationStyle(context)` → `AnimationStyle.noAnimation`
- `AppGlassSurface` already falls back to opaque surfaces when `disableAnimations` is active.
- `AppLoadingState` and `AppButton` render a static accessible progress indicator (`value: 0.72`) rather than a continuously spinning ring when reduced motion is enabled.

---

## 8. Performance Requirements

- **Compositor-Only Properties**: Animate strictly `transform` and `opacity` for movement/entrances, and lightweight color/border properties for small controls (`Button`, `Input`, `StatusBadge`).
- **Forbidden Animated Properties**: Never transition `width`, `height`, `top`, `left`, `margin`, `padding`, `box-shadow`, or `backdrop-filter`.
- **Liquid Mist Blur Budget (`ADR-0011`)**: Popovers, dialogs, and bottom sheets keep constant blur radius (`<= 16px` Web / `sigma <= 14` Flutter) across `<= 2` active blur regions per viewport; blur is never interpolated frame-by-frame.
- **No Persistent `will-change`**: Do not leave blanket `will-change: transform` on large lists or cards; let native CSS `@starting-style` and short keyframe animations promote layers only while active.
- **Targets**: Maintain smooth `~60 FPS` interactions and `CLS = 0` on desktop, tablet POS, and mobile viewports.

---

## 9. Cross-Platform Alignment & Token Sync Rules

1. Edit motion tokens **only** in [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts).
2. Regenerate and verify:
   ```bash
   pnpm --filter @retail-erp/design-tokens generate
   pnpm --filter @retail-erp/design-tokens build
   pnpm --filter @retail-erp/design-tokens check:sync
   ```
3. Never manually edit `packages/design-tokens/generated/tokens.css` or `apps/mobile/lib/core/theme/app_tokens.g.dart`.
4. Verify token parity in `packages/design-tokens/src/tokens.spec.ts`, `apps/web/src/features/design-system/design-system-explorer.spec.ts`, `apps/mobile/test/unit/design_tokens_test.dart`, and `apps/mobile/test/widget/motion_system_test.dart`.

---

## 10. Acceptable vs. Unacceptable Motion (Static-Only Surfaces)

### Acceptable

- Subtle `120ms` press scale (`0.985`) on `Button` and POS quick-pick tiles (disabled under reduced motion).
- `160ms` border/surface hover transitions on `Card interactive`, controls, and clickable table row highlights with `2px` `.erp-row-chevron` nudge.
- `180ms` color-only `StatusBadge` / `AppStatusBadge` state transitions and `8px` toast arrival.
- `200ms–240ms` `@starting-style` dialog/popover entrances and `AppBottomSheetScaffold` sheet transitions with faster `160ms` exits.
- `260ms` `4px` SPA content settle inside `RouteTransitionShell` and Flutter `LiquidMistPageTransitionsBuilder` detail transitions.

### Unacceptable (Keep Static)

- **Financial totals, invoice line items, and KPI `MetricStrip` cards**: Zero hover lift, zero number-counting tickers, zero animated shadows.
- **Dense table cells & large product grids**: Never stagger-animate rows on render/filter, never slide rows horizontally on hover.
- **POS barcode input & checkout totals**: Zero animation delay when scanning SKUs or updating cart subtotals/change due.
- **Navigation chrome & print sheets**: Sidebar width toggles snap cleanly without layout animation; `@media print` renders statically.
- **Auto-playing promotional or decorative loops**: Nothing in `/admin/design-system` or ERP workspaces auto-plays decorative animations on load.
