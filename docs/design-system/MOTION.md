# Web Motion System — Liquid Mist / Liquid Glass (`v3.5.0`)

> [!IMPORTANT]
> **Platform Boundary ([`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md))**: This motion specification governs the **Staff Admin ERP Web Portal (`apps/web`)** exclusively via `packages/design-tokens/generated/tokens.css`. Flutter mobile (`apps/mobile`) owns an independent native motion implementation documented in [`apps/mobile/DESIGN.md`](../../apps/mobile/DESIGN.md). Both surfaces honor OS Reduce Motion preferences and avoid layout-thrashing animations.

Canonical Web motion specification for **Duwun Star Retail ERP (`apps/web`)**, backed by [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) and governed by [`DESIGN_SYSTEM.md`](./DESIGN_SYSTEM.md), [`TOKENS.md`](./TOKENS.md), [`COMPONENTS.md`](./COMPONENTS.md), [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0016`](../adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md), [`ADR-0019`](../adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [`ADR-0020`](../adr/ADR-0020-apple-hig-advisory-design-review.md), and [`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md).

Live Web-only demonstrations & Reduced Motion preview: **`/admin/design-system` → Motion**.

---

## 1. Motion Philosophy & Five Mandatory Purposes

Duwun Star Web motion is **calm, precise, natural, subtle, consistent, responsive, and performance-first**. Retail cashiers, warehouse staff, managers, and accountants operate these interfaces for hours at a time; motion must clarify state and spatial continuity without adding visual noise or slowing checkout.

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
- Never animate layout-thrashing properties (`width`, `height`, `top`, `left`, `margin`, `padding`, `box-shadow` on large surfaces) or `backdrop-filter` blur radius (`ADR-0011`).
- Keep the interface visually stable during initial paint, loading, filtering, and route changes (target `CLS = 0`).

---

## 2. Duration Tokens (`motionDurationCatalog`)

All reusable Web components must reference canonical motion duration tokens generated into `packages/design-tokens/generated/tokens.css`. Never hardcode arbitrary durations like `duration-150` or `duration-300`.

| Token      | Duration | Web CSS Variable    | Intended Use                                                               |
| :--------- | -------: | :------------------ | :------------------------------------------------------------------------- |
| `instant`  |    `0ms` | `--motion-instant`  | Reduced motion collapse and immediate state updates                        |
| `micro`    |  `120ms` | `--motion-micro`    | Button/tile press feedback, focus outlines, search clear button swap       |
| `fast`     |  `160ms` | `--motion-fast`     | Hover transitions, switches, checkboxes, tabs, chips, overlay/dialog exits |
| `feedback` |  `180ms` | `--motion-feedback` | `StatusBadge` tone shifts, toasts, inline alerts                           |
| `normal`   |  `200ms` | `--motion-normal`   | `ModalDialog` enter, segmented controls, standard state settles            |
| `moderate` |  `240ms` | `--motion-moderate` | `PosCartSheet` enter, `MobileNavDrawer` scroll-snap settle, check draw-on  |
| `page`     |  `260ms` | `--motion-page`     | Subtle SPA route content settle inside `RouteTransitionShell`              |

> **Compatibility alias**: `--motion-slow` (`motion.slowMs`) remains `240ms` as a compatibility alias for `moderate` so existing consumers stay valid without breaking changes.

### 2.1 Web Liquid Glass Interaction Timings (`liquidGlass.timing` · v3.5.0)

Optical Liquid Glass controls share a dedicated, single-source timing sub-group in `packages/design-tokens/src/tokens.ts` (`liquidGlass.timing`), emitted to `packages/design-tokens/generated/tokens.css` (`--lg-*`):

| TS Token (`liquidGlass.timing`) | Duration | Reduced Motion | Web CSS Variable                                                                | Intended Use                                                                                   |
| :------------------------------ | -------: | -------------: | :------------------------------------------------------------------------------ | :--------------------------------------------------------------------------------------------- |
| `segmentedGlideMs`              |  `420ms` |          `0ms` | `--lg-seg-duration` (`--lg-seg-ease`: `cubic-bezier(0.22, 1, 0.36, 1)`)         | `SegmentedControl` traveling optical lens                                                      |
| `popupOpenMs`                   |  `230ms` |          `0ms` | `--lg-popup-open` (`--lg-popup-ease-open`: `cubic-bezier(0.22, 1.12, 0.36, 1)`) | Quick-tempo `GlassSelect`, `GlassDropdownMenu`, `GlassMenu`, and `[data-erp-popover]` entrance |
| `popupCloseMs`                  |  `185ms` |          `0ms` | `--lg-popup-close` (`--lg-popup-ease-close`: `cubic-bezier(0.22, 1, 0.36, 1)`)  | Quick-tempo `GlassSelect`, `GlassDropdownMenu`, `GlassMenu`, and `[data-erp-popover]` exit     |

All three `liquidGlass.timing` tokens collapse to `0ms` under `@media (prefers-reduced-motion: reduce)`, paired with WebGL2 pointer-catchlight redraw freeze and `Switch` transient touch-lens suppression (§7).

---

## 3. Easing Tokens (`motionEasingCatalog`)

Liquid Mist consolidates easing curves into **four non-redundant semantic tokens**:

| Token      | Cubic-Bezier / Curve         | Web CSS Variable  | Intended Use                                                                                    |
| :--------- | :--------------------------- | :---------------- | :---------------------------------------------------------------------------------------------- |
| `standard` | `cubic-bezier(0.2, 0, 0, 1)` | `--ease-standard` | Primary curve for in-place state changes, controls, switches, tabs, badges, and emphasized sets |
| `enter`    | `cubic-bezier(0, 0, 0.2, 1)` | `--ease-enter`    | Deceleration curve so entering dialogs, popovers, toasts, sheets, and routes settle naturally   |
| `exit`     | `cubic-bezier(0.4, 0, 1, 1)` | `--ease-exit`     | Acceleration curve so dismissing overlays and sheets leave quickly without lingering            |
| `linear`   | `linear`                     | `--ease-linear`   | Constant-rate indicators (subtle skeleton pulse, progress rotation, reduced-motion fallback)    |

### Consolidation & Naming Notes

- **Emphasized consolidated into Standard**: Both Standard and Emphasized evaluate to `cubic-bezier(0.2, 0, 0, 1)`. Liquid Mist exposes one canonical `standard` curve.
- **Collision-safe CSS variable names**: Web uses `--ease-enter` (Standard Out) and `--ease-exit` (Standard In) instead of `--ease-out` / `--ease-in` to avoid colliding with Tailwind CSS v4's built-in `@theme` utility variables.

---

## 4. Distance & Subtle Scale Tokens (`motionDistanceCatalog`)

Movement is intentionally restrained so dense retail screens never feel jumpy:

| Token         |   Value | Web CSS Variable          | Intended Use                                                        |
| :------------ | ------: | :------------------------ | :------------------------------------------------------------------ |
| `micro`       |   `2px` | `--motion-distance-micro` | Subtle clickable table row chevron nudge (`.erp-row-chevron`)       |
| `sm`          |   `4px` | `--motion-distance-sm`    | Popover vertical settle (`-4px`) and SPA route settle (`4px`)       |
| `md`          |   `8px` | `--motion-distance-md`    | Dialog entrance settle (`8px`), toast slide (`8px`), sheet entrance |
| `press`       | `0.985` | `--motion-scale-press`    | Tactile button/POS quick-pick press feedback (`0ms` / `1` reduced)  |
| `subtleEnter` |  `0.98` | `--motion-scale-enter`    | Subtle `ModalDialog` entrance scale (`0.98 -> 1.0`, no bounce)      |

---

## 5. Web Component Animation Patterns (`apps/web`)

| Component / Surface      | Web Implementation (`apps/web`)                                                                                                                                                                                                                                                                                                                |
| :----------------------- | :--------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Buttons & POS Tiles**  | Standard inline `default`/`destructive` `Button` and `<Button asChild>` share one CSS diamond-rim specular surface (`--motion-micro` press `scale(var(--motion-scale-press))`, hover `-0.5px` lift); live WebGL2 `<GlassSurface>` reserved for `glass`, `floating*`, and `GlassActionButton` (pointer catchlights frozen under reduced motion) |
| **Inputs & Search**      | `Input`, `Textarea`, `Select`, `SearchInput` (`--motion-micro` border/ring & clear-button transitions)                                                                                                                                                                                                                                         |
| **Switches & Toggles**   | `Switch` (`--motion-micro` `120ms` + transient press/active touch-lens pill elongation `1rem -> 1.375rem` with `--lg-seg-ease`, collapsing to static under reduced motion); `SegmentedControl` (`--lg-seg-duration: 420ms`); `Checkbox`, `Radio`, `.erp-tab`, `.erp-chip` (`--motion-fast` `--ease-standard`)                                  |
| **Cards & Table Rows**   | `Card interactive` (`.erp-card-interactive`, `--motion-fast` border/surface tint); static `Card variant="metric"`; `.erp-row-chevron` `2px`                                                                                                                                                                                                    |
| **Popovers & Dropdowns** | `GlassSelect`, `GlassDropdownMenu`, `GlassMenu`, frosted `header-user-menu-popover`, and `[data-erp-popover][popover="auto"]` (`--lg-popup-open: 230ms` / `--lg-popup-close: 185ms`, `0ms` reduced, constant blur)                                                                                                                             |
| **Dialogs**              | `ModalDialog` (100% opaque body + `1px` `.erp-modal-rim` top specular rim, `@starting-style`: `200ms` enter / `160ms` exit, `8px` + `0.98`, `ModalStackManager` intact)                                                                                                                                                                        |
| **Bottom Sheets**        | `PosCartSheet` (`ModalDialog`-backed native top-layer sheet, `240ms` enter / `160ms` exit)                                                                                                                                                                                                                                                     |
| **StatusBadge**          | `.erp-status-badge` (`--motion-feedback` `180ms` color/bg/border cross-fade only; fixed height, zero bounce)                                                                                                                                                                                                                                   |
| **Loading & Feedback**   | `TableSkeleton` (`.erp-skeleton-pulse` `1.6s` linear opacity, static when reduced); `.erp-toast-card` (`180ms` `8px`); opaque inline `Alert`                                                                                                                                                                                                   |
| **Sidebar / App Shell**  | Sidebar toggles cleanly without `transition-[width]` layout thrash; `MobileNavDrawer` uses `motion.moderateMs` (`0ms` under reduced motion); `.erp-mist-bar::after` adds static `14px` gradient scroll-edge feather                                                                                                                            |

---

## 6. Web Navigation Animation Rules (`apps/web`)

- **Anchored Shell Chrome**: The sidebar (`DRAWER`), `TopMenuBar`, and sticky `AdminUtilityBar` never slide or remount during client navigation.
- **Subtle Content Settle (`RouteTransitionShell`)**: Mounted strictly inside `<main>` in `ErpShell`, applying `.erp-route-enter` (`--motion-page` `260ms`, `--ease-enter`, opacity `0.4 -> 1` + `translateY(4px -> 0)`) **only on subsequent client pathname changes** (never on first paint or full reload). The class is removed immediately on `animationend` so no persistent `transform` can interfere with nested `position: fixed` elements.
- **Dedicated Full-Page ERP Routes**: Per [`COMPONENTS.md`](./COMPONENTS.md), `SlideOverDrawer` has been retired in favor of dedicated App Router pages (`/new`, `/[id]`, `/[id]/edit`, `/[id]/statement`) with `PageHeader` breadcrumbs and `?returnTo=` round-trips. Full-page routes use the same subtle `RouteTransitionShell` settle rather than horizontal drawer slides.

---

## 7. Reduce Motion Discipline (`v3.5.0`)

`apps/web` honors `@media (prefers-reduced-motion: reduce)` consistently without sacrificing state clarity or functional legibility:

- **Zero-Duration Optical Timings (`tokens.css`)**: Collapses `--lg-seg-duration`, `--lg-popup-open`, and `--lg-popup-close` to `0ms`.
- **WebGL2 Catchlight Freeze (`glass-surface.tsx` / `liquid-glass-engine.ts`)**: `shouldEnableGlassPointerMotion()` disables pointer-tracking catchlight redraws inside `<GlassSurface>` so optical glass lenses stay statically lit without per-pointer-move repaints.
- **`Switch` Touch-Lens & Control Suppression (`globals.css`)**: Collapses `.erp-switch` / `.erp-switch-thumb` transition duration to `0ms`, disables active thumb elongation (`width: 1rem`), and suppresses press scales.
- **Opaque Visual Fallbacks (`ADR-0011`)**: High-contrast (`prefers-contrast: more`), reduced-transparency (`prefers-reduced-transparency: reduce`), `forced-colors: active`, and `@media print` degrade all translucent glass chrome cleanly to 100% solid opaque surfaces and hide `.erp-mist-bar::after`, `.erp-modal-rim`, `.erp-toast-glow`, and `.erp-lg-canvas`.

---

## 8. Performance Requirements

- **Compositor-Only Properties**: Animate strictly `transform` and `opacity` for movement/entrances, and lightweight color/border properties for small controls (`Button`, `Input`, `StatusBadge`).
- **Forbidden Animated Properties**: Never transition `width`, `height`, `top`, `left`, `margin`, `padding`, or `backdrop-filter`.
- **Liquid Mist Blur Budget (`ADR-0011`)**: Popovers, dialogs, and sheets keep constant blur radius (`<= 16px`) across `<= 2` active blur regions per viewport; blur is never interpolated frame-by-frame, and the `14px` gradient scroll-edge feather (`.erp-mist-bar::after`) adds **zero** extra blur regions.
- **WebGL2 Layer Discipline (`v3.5.0`)**: Standard inline `default`/`destructive` `<Button>` and `<Button asChild>` render with pure CSS diamond-rim specular surfaces rather than WebGL2 canvases to keep GPU overhead minimal, reserving live `<GlassSurface>` strictly for floating/optical controls.
- **No Persistent `will-change`**: Do not leave blanket `will-change: transform` on large lists or cards; let native CSS `@starting-style` and short keyframe animations promote layers only while active.
- **Targets**: Maintain smooth `~60 FPS` interactions and `CLS = 0` on desktop, tablet POS, and mobile web viewports.

---

## 9. Web Token Sync Rules (`ADR-0023`)

1. Edit motion tokens **only** in [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts).
2. Regenerate and verify:
   ```bash
   pnpm --filter @retail-erp/design-tokens generate
   pnpm --filter @retail-erp/design-tokens build
   pnpm --filter @retail-erp/design-tokens check:sync
   ```
3. Never manually edit `packages/design-tokens/generated/tokens.css`.
4. Verify token integrity in `packages/design-tokens/src/tokens.spec.ts` and `apps/web/src/features/design-system/design-system-explorer.spec.ts`.

---

## 10. Acceptable vs. Unacceptable Motion (Static-Only Surfaces)

### Acceptable

- Subtle `120ms` press scale (`0.985`) on `Button` and POS quick-pick tiles, and transient press/active `Switch` touch-lens gleam (all disabled/collapsed under reduced motion).
- `160ms` border/surface hover transitions on `Card interactive`, controls, and clickable table row highlights with `2px` `.erp-row-chevron` nudge.
- `180ms` color-only `StatusBadge` state transitions and `8px` toast arrival.
- `185ms` / `230ms` Quick-tempo glass popup exits/entrances (`--lg-popup-close` / `--lg-popup-open`) and `200ms–240ms` dialog / `PosCartSheet` transitions (`0ms` under reduced motion).
- `420ms` ease-out `SegmentedControl` lens glide (`--lg-seg-duration`, `0ms` under reduced motion).
- `260ms` `4px` SPA content settle inside `RouteTransitionShell`.

### Unacceptable (Keep Static)

- **Financial totals, invoice line items, and KPI `MetricStrip` cards**: Zero hover lift, zero number-counting tickers, zero animated shadows.
- **Dense table cells & large product grids**: Never stagger-animate rows on render/filter, never slide rows horizontally on hover.
- **POS barcode input & checkout totals**: Zero animation delay when scanning SKUs or updating cart subtotals/change due.
- **Reduced-motion WebGL2 catchlights**: Never run pointer-tracking catchlight redraws when `prefers-reduced-motion: reduce` is active.
- **Navigation chrome & print sheets**: Sidebar width toggles snap cleanly without layout animation; `@media print` renders statically.
- **Auto-playing promotional or decorative loops**: Nothing in `/admin/design-system` or ERP workspaces auto-plays decorative animations on load.
