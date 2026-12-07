# Design Tokens Reference — Liquid Mist v3.3.0

Canonical source: [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) (`DESIGN_SYSTEM_VERSION = "3.3.0"`).

Generated outputs (never edit directly):

- Web CSS custom properties: [`packages/design-tokens/generated/tokens.css`](../../packages/design-tokens/generated/tokens.css)
- Flutter generated Dart constants: [`apps/mobile/lib/core/theme/app_tokens.g.dart`](../../apps/mobile/lib/core/theme/app_tokens.g.dart) (exposed through `AppSpacing`, `AppRadius`, `AppBreakpoints`, `AppPalette`, `AppSemanticColors`, `AppMaterialTokens`, and `AppTypography` in `app_tokens.dart`)

Sync, compile, and CI verification:

```bash
pnpm --filter @retail-erp/design-tokens generate
pnpm --filter @retail-erp/design-tokens build
pnpm --filter @retail-erp/design-tokens check:sync
```

> [!IMPORTANT]
> Workspace TypeScript consumers (`apps/web`) import compiled JS from `@retail-erp/design-tokens/dist`. Always run both `generate` and `build` alongside `check:sync` after editing `tokens.ts`.

---

## 1. Global Rounded Geometry Radius Scale (`radii` / `radiusTokenCatalog`)

All UI surfaces and controls must use these canonical tokens. Sharp `0px` square-corner visual components and arbitrary hardcoded `border-radius` / `BorderRadius.circular(<literal>)` values are prohibited.

| Token    | Value    | Web CSS Variable  | Flutter `AppRadius` / `GeneratedDesignTokens` | Primary Usage                                                                                                               |
| -------- | -------- | ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `xs`     | `6px`    | `--radius-xs`     | `AppRadius.xs` / `radiusXs`                   | Checkboxes (`--radius-checkbox`), shortcut keycaps, compact linear bars, `QuantityDisplay`                                  |
| `sm`     | `10px`   | `--radius-sm`     | `AppRadius.sm` / `radiusSm`                   | Web desktop inputs & selects (`--radius-control-web`), tooltips, metric icon containers, scanner reticle                    |
| `md`     | `14px`   | `--radius-md`     | `AppRadius.md` / `radiusMd`                   | Textareas, mobile `AppTextField`, stacked mobile table rows, nested summary tiles                                           |
| `lg`     | `18px`   | `--radius-lg`     | `AppRadius.lg` / `radiusLg`                   | Cards (`--radius-card`), table outer frame, dropdown menus, popup menus, snackbars/toasts                                   |
| `xl`     | `24px`   | `--radius-xl`     | `AppRadius.xl` / `radiusXl`                   | Modal dialogs (`--radius-dialog`), exposed edge of slide-over & navigation drawers                                          |
| `2xl`    | `28px`   | `--radius-2xl`    | `AppRadius.xxl` / `radiusXxl`                 | Bottom sheet generous top corners (`--radius-sheet`), large feature panels                                                  |
| `pill`   | `9999px` | `--radius-pill`   | `AppRadius.pill` (`StadiumBorder`)            | Buttons (`--radius-button`), search bars (`--radius-search`), filter chips, segmented controls, tabs, badges, floating bars |
| `circle` | `50%`    | `--radius-circle` | `AppRadius.circleShape` (`CircleBorder`)      | Icon buttons, circular FABs, radio controls, switch thumb, circular avatars                                                 |

### Semantic Radius Aliases

| Semantic Token            | Resolves To       | Web Variable           | Dart Constant                                                 |
| ------------------------- | ----------------- | ---------------------- | ------------------------------------------------------------- |
| Checkbox                  | `xs` (`6px`)      | `--radius-checkbox`    | `GeneratedDesignTokens.radiusCheckbox` (`AppRadius.checkbox`) |
| Web Control               | `sm` (`10px`)     | `--radius-control-web` | `GeneratedDesignTokens.radiusMetricIcon` (`10`)               |
| Mobile / Textarea Control | `md` (`14px`)     | `--radius-control`     | `GeneratedDesignTokens.radiusControl` (`AppRadius.control`)   |
| Button                    | `pill` (`9999px`) | `--radius-button`      | `GeneratedDesignTokens.radiusButton` (`AppRadius.pillShape`)  |
| Search Field              | `pill` (`9999px`) | `--radius-search`      | `GeneratedDesignTokens.radiusSearch` (`AppRadius.search`)     |
| Card & Table Frame        | `lg` (`18px`)     | `--radius-card`        | `GeneratedDesignTokens.radiusCard` (`AppRadius.card`)         |
| Dialog & Drawer Edge      | `xl` (`24px`)     | `--radius-dialog`      | `GeneratedDesignTokens.radiusDialog` (`AppRadius.dialog`)     |
| Bottom Sheet Top          | `2xl` (`28px`)    | `--radius-sheet`       | `GeneratedDesignTokens.radiusSheet` (`AppRadius.sheet`)       |
| Badge / Tag               | `pill` (`9999px`) | `--radius-badge`       | `GeneratedDesignTokens.radiusBadge` (`AppRadius.badge`)       |

---

## 2. Spatial Scale (4 px Base Grid)

| Token  | Value  | Web CSS Variable | Dart Constant                     |
| ------ | ------ | ---------------- | --------------------------------- |
| `xs`   | `4px`  | `--space-xs`     | `GeneratedDesignTokens.spaceXs`   |
| `sm`   | `8px`  | `--space-sm`     | `GeneratedDesignTokens.spaceSm`   |
| `md`   | `12px` | `--space-md`     | `GeneratedDesignTokens.spaceMd`   |
| `lg`   | `16px` | `--space-lg`     | `GeneratedDesignTokens.spaceLg`   |
| `xl`   | `20px` | `--space-xl`     | `GeneratedDesignTokens.spaceXl`   |
| `xxl`  | `24px` | `--space-xxl`    | `GeneratedDesignTokens.spaceXxl`  |
| `xxxl` | `32px` | `--space-xxxl`   | `GeneratedDesignTokens.spaceXxxl` |

Pointer & touch target floors (`touchTargets`): Web fine `24px` (`webFinePx`), Web coarse `44px` (`webCoarsePx`; shared compact Web controls expand via `--target-size: 36px` and primary POS actions use `.erp-touch-primary: 44px`), Mobile `48dp` (`GeneratedDesignTokens.touchTargetMinSize`).

---

## 3. Color System & Theme Switching

- **Royal Indigo Brand**: `--accent-primary: #2d43d6` (`lightPrimary` / `darkPrimary`), `--accent-primary-hover: #2235b5` (Light) / `#3b52e6` (Dark).
- **Light Surface Scale (`Cool Mist` — unchanged)**: `--bg-canvas: #f8f9fc`, `--bg-surface: #ffffff`, `--bg-surface-muted: #f2f4f9`, `--table-header-bg: #f4f6fb`, `--table-row-hover: #f1f4fa`, `--bg-segment-selected: #ffffff`, `--text-primary: #0d1b31`, `--text-secondary: #283347`, `--text-muted: #58637a`, `--border-subtle: #dadde8`, `--border-default: #6c768d`.
- **Neutral 4-Tier True Dark Surface Scale (`Liquid Mist True Dark`)**: `--bg-canvas: #09090b`, `--bg-sidebar: #111114`, `--bg-input: #121215`, `--bg-surface: #18181b`, `--table-header-bg: #1c1c20`, `--bg-surface-muted: #202024`, `--table-row-hover: #202024`, `--bg-surface-elevated: #252529`, `--bg-segment-selected: #2a2a30`, `--border-subtle: #303036`, `--border-default: #6b6b75`, `--text-primary: #fafafa`, `--text-secondary: #c4c4cc`, `--text-muted: #9a9aa4`, `--accent-interactive: #8ab4ff`, `--accent-soft-bg: #161d31`, `--accent-soft-border: #2d3d66`.
- **Disciplined 4-Color Apple System Icon Signals (`iconSignals`)**:
  - All semantic micro-glyphs (`StatusBadge` / `AppStatusBadge`), `Alert`/`Toast` squircle icon wells, KPI exception wells, and floating utility pills (`Button` variants `floating`, `floatingGlass`, `floatingDanger` in POS Counter, Barcode Scanner Overlay HUD, and Invoice/Receipt Print Preview toolbars) consolidate strictly onto **Apple's 4 core system colors** without extra purple/mint hue sprawl: Apple Green (`--icon-signal-success` `#34c759` Light / `#30d158` Dark), Apple Orange (`--icon-signal-warning` `#ff9500` / `#ff9f0a`, also used for Loyalty star/reward signals), Apple Red (`--icon-signal-danger` `#ff3b30` / `#ff453a`), and Apple Blue (`--icon-signal-info` `#007aff` / `#0a84ff`), stepping up automatically to `>= 4.5:1`–`7.56:1` under `prefers-contrast: more` / `MediaQuery.highContrast`.
- **WCAG 2.1 AA Semantic Status Foreground & Filled Destructive CTA Palette (`>= 4.5:1`)**:
  - Standalone colored status text and figures use Apple-derived AA foreground tokens: Success (`--status-success-fg` `#16793a` / `#30d158` on `#eaf9ee` / `#0f2615`), Warning & Loyalty (`--status-warning-fg` `#c93400` / `#ff9f0a` on `#fff4e5` / `#291a06`), Danger text (`--status-danger-fg` `#d70015` / `#ff453a` on `#ffeceb` / `#291110`), Info (`--status-info-fg` `#2d43d6` / `#8ab4ff`), and Neutral (`--status-neutral-fg`).
  - Filled Destructive CTAs (`--status-danger-solid` / `dangerSolid`) use Apple Accessible System Red (`#d70015`, hover `#b80012` Light / `#e0201a` Dark) paired with **crisp pure White (`#ffffff`) text (`--status-danger-on-solid` / `onDanger`, `5.38:1` WCAG 2.1 AA)** in **both Light Mode and Dark Mode**.
- **Scoped Theme Previews**: Side-by-side preview stages use `[data-theme-preview="light"]` and `[data-theme-preview="dark"]` emitted directly in `tokens.css` so preview components respond to CSS variables without Tailwind `dark:` utilities.

---

## 4. Liquid Mist Material & Motion Tokens (`ADR-0011`)

Operational cards, financial tables, POS product cards, inputs, and `SlideOverDrawer` footers stay **100% opaque**. Only approved floating navigation, chrome bars, and overlays use bounded blur with solid fallbacks.

- **Web Blur Tiers**: `--mist-blur-scrim: 4px`, `--mist-blur-floating: 10px`, `--mist-blur-chrome: 12px`, `--mist-blur-overlay: 16px` (hard cap `<= 16px`). Always declare `-webkit-backdrop-filter` before unprefixed `backdrop-filter` and place all `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and `@media print` opaque overrides after `@supports (backdrop-filter: blur(1px))`.
- **Flutter Blur Sigmas**: `mistBlurFloatingSigma = 10`, `mistBlurChromeSigma = 10`, `mistBlurOverlaySigma = 12` (cap `<= 14`).
- **Active Blur Cap**: Maximum `2` simultaneous active blur regions per viewport (`materials.maxActiveBlurRegions = 2`), enforced even across stacked `dialog:modal[open]` + `[popover="auto"]` + `.erp-toast-card` layers. Never animate `backdrop-filter`.

### 4.1 Motion Tokens (`motion`, `motionDurationCatalog`, `motionEasingCatalog`, `motionDistanceCatalog`)

Full specification and usage guardrails live in [`MOTION.md`](./MOTION.md). All durations collapse to `0ms`, distances to `0px`, and scales to `1` under `prefers-reduced-motion: reduce`, Web `[data-reduced-motion="true"]`, and Flutter `MediaQuery.disableAnimationsOf(context)`.

| Category | Token         | Value                        | Web CSS Variable          | Flutter `AppMotion` / `GeneratedDesignTokens`       |
| :------- | :------------ | :--------------------------- | :------------------------ | :-------------------------------------------------- |
| Duration | `instant`     | `0ms`                        | `--motion-instant`        | `AppMotion.instant` / `motionInstantMs`             |
| Duration | `micro`       | `120ms`                      | `--motion-micro`          | `AppMotion.micro` / `motionMicroMs`                 |
| Duration | `fast`        | `160ms`                      | `--motion-fast`           | `AppMotion.fast` / `motionFastMs`                   |
| Duration | `feedback`    | `180ms`                      | `--motion-feedback`       | `AppMotion.feedback` / `motionFeedbackMs`           |
| Duration | `normal`      | `200ms`                      | `--motion-normal`         | `AppMotion.normal` / `motionNormalMs`               |
| Duration | `moderate`    | `240ms` (`slow` alias)       | `--motion-moderate`       | `AppMotion.moderate` / `motionModerateMs`           |
| Duration | `page`        | `260ms`                      | `--motion-page`           | `AppMotion.page` / `motionPageMs`                   |
| Easing   | `standard`    | `cubic-bezier(0.2, 0, 0, 1)` | `--ease-standard`         | `AppMotion.curveStandard` (`motionEasingStandard*`) |
| Easing   | `enter`       | `cubic-bezier(0, 0, 0.2, 1)` | `--ease-enter`            | `AppMotion.curveEnter` (`motionEasingEnter*`)       |
| Easing   | `exit`        | `cubic-bezier(0.4, 0, 1, 1)` | `--ease-exit`             | `AppMotion.curveExit` (`motionEasingExit*`)         |
| Easing   | `linear`      | `linear`                     | `--ease-linear`           | `AppMotion.curveLinear` (`Curves.linear`)           |
| Distance | `micro`       | `2px`                        | `--motion-distance-micro` | `AppMotion.distanceMicro` (`motionDistanceMicroPx`) |
| Distance | `sm`          | `4px`                        | `--motion-distance-sm`    | `AppMotion.distanceSm` (`motionDistanceSmPx`)       |
| Distance | `md`          | `8px`                        | `--motion-distance-md`    | `AppMotion.distanceMd` (`motionDistanceMdPx`)       |
| Scale    | `press`       | `0.985`                      | `--motion-scale-press`    | `AppMotion.scalePress` (`motionScalePress`)         |
| Scale    | `subtleEnter` | `0.98`                       | `--motion-scale-enter`    | `AppMotion.scaleEnter` (`motionScaleSubtleEnter`)   |

---

## 5. Typography Tokens (`Inter` + `Noto Sans Myanmar`, 15 Semantic Roles)

### 5.1 Font Stacks & Loading Chains

- **Canonical Font Stacks (`tokens.ts`)**:
  - `typography.latinFontStack`: `'"Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif'`
  - `typography.myanmarFontStack`: `'"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif'`
  - `typography.myanmarLineHeight`: `1.6`
- **Web (`apps/web`)**: `layout.tsx` loads `Inter` (`--font-inter`, `subsets: ["latin"]`, `display: "swap"`) and `Noto_Sans_Myanmar` (`--font-noto-sans-myanmar`, `subsets: ["myanmar"]`, `display: "swap"`, `adjustFontFallback: false`) via `next/font/google` (self-hosted and compatible with `proxy.ts` nonce CSP `font-src 'self' data:`). `globals.css` chains `--font-sans-ui: var(--font-inter), var(--font-noto-sans-myanmar), var(--font-sans), var(--font-myanmar)` and `--font-myanmar-ui: var(--font-noto-sans-myanmar), var(--font-inter), var(--font-myanmar), var(--font-sans)` so mixed English/Myanmar strings render cleanly in either locale without layout shift.
- **Flutter (`apps/mobile`)**: `pubspec.yaml` bundles 8 official SIL OFL-1.1 static `.ttf` files (`Inter` Regular/Medium/SemiBold/Bold and `NotoSansMyanmar` Regular/Medium/SemiBold/Bold under `assets/fonts/`). `AppTypography` binds `latinFontFamily = GeneratedDesignTokens.latinFontFamily` (`'Inter'`) and `myanmarFontFallback = [GeneratedDesignTokens.myanmarFontFamily, 'Noto Sans Myanmar', 'Pyidaungsu', 'Myanmar Sangam MN']`.

### 5.2 Complete 15 Semantic Typography Roles (`typography.scale`)

| Role Key (`tokens.ts`) | Display Name     | Web Class (`.erp-type-*`)    | Flutter (`AppTypography`) |  Size / Line  | Weight | Tracking  | `colorRole`     | `tabularNums` | `myanmarLineHeight` (Web / Flutter*) | Primary Usage                                                       |
| :--------------------- | :--------------- | :--------------------------- | :------------------------ | :-----------: | :----: | :-------: | :-------------- | :-----------: | :----------------------------------: | :------------------------------------------------------------------ |
| `displayHero`          | Display/Hero     | `.erp-type-display-hero`     | `displayHero()`           |  `24 / 30px`  | `700`  | `-0.5px`  | `textPrimary`   |    `true`     |           `1.45` / `1.6`*            | KPI hero balance and primary revenue metrics                        |
| `pageTitle`            | Page Title       | `.erp-type-page-title`       | `pageTitle()`             |  `20 / 26px`  | `600`  | `-0.3px`  | `textPrimary`   |    `false`    |           `1.45` / `1.6`*            | Web page headings and Mobile app bar titles                         |
| `sectionTitle`         | Section Title    | `.erp-type-section-title`    | `sectionTitle()`          |  `15 / 20px`  | `600`  | `-0.1px`  | `textPrimary`   |    `false`    |           `1.45` / `1.6`*            | Card titles, drawer headers, UtilityBar title, `AppSectionHeader`   |
| `subsectionTitle`      | Subsection Title | `.erp-type-subsection-title` | `subsectionTitle()`       |  `14 / 20px`  | `600`  | `-0.05px` | `textPrimary`   |    `false`    |           `1.45` / `1.6`*            | Subgroup headers, `SlideOverDrawer` titles, secondary detail blocks |
| `bodyLarge`            | Body Large       | `.erp-type-body-large`       | `bodyLarge()`             |  `15 / 22px`  | `400`  |   `0px`   | `textPrimary`   |    `false`    |                `1.6`                 | Lead descriptions, modal introductions, primary customer summaries  |
| `body`                 | Body             | `.erp-type-body`             | `body()`                  | `13.5 / 18px` | `400`  |   `0px`   | `textPrimary`   |    `false`    |                `1.6`                 | Standard operational copy, form values, descriptions                |
| `bodyStrong`           | Body Strong      | `.erp-type-body-strong`      | `bodyStrong()`            | `13.5 / 18px` | `600`  |   `0px`   | `textPrimary`   |    `true`     |                `1.6`                 | Table row identifiers, SKUs, invoice numbers, primary labels        |
| `label`                | Label            | `.erp-type-label`            | `label()`                 |  `12 / 16px`  | `600`  | `0.15px`  | `textSecondary` |    `false`    |                `1.6`                 | Form field labels, badges, tabs, filter chips                       |
| `caption`              | Caption          | `.erp-type-caption`          | `caption()`               |  `12 / 16px`  | `400`  | `0.05px`  | `textMuted`     |    `true`     |                `1.6`                 | Timestamps, branch codes, metadata counts, secondary names          |
| `helperText`           | Helper Text      | `.erp-type-helper-text`      | `helperText()`            |  `12 / 17px`  | `400`  | `0.05px`  | `textMuted`     |    `false`    |                `1.6`                 | Form guidance, field validation messages, recovery hints            |
| `financialAmount`      | Financial Amount | `.erp-type-financial-amount` | `financialAmount()`       |  `16 / 22px`  | `700`  | `-0.2px`  | `textPrimary`   |    `true`     |                `1.6`                 | Grand totals, payment balances, server-authoritative MMK amounts    |
| `tableHeader`          | Table Header     | `.erp-type-table-header`     | `tableHeader()`           |  `12 / 16px`  | `600`  |  `0.2px`  | `textSecondary` |    `false`    |                `1.6`                 | Data table column headers and sticky register headings              |
| `tableCell`            | Table Cell       | `.erp-type-table-cell`       | `tableCell()`             |  `13 / 18px`  | `400`  |   `0px`   | `textPrimary`   |    `true`     |                `1.6`                 | Operational ledger cells, stock quantities, line-item amounts       |
| `navigationLabel`      | Navigation Label | `.erp-type-navigation-label` | `navigationLabel()`       |  `13 / 17px`  | `500`  | `0.05px`  | `textSecondary` |    `false`    |                `1.6`                 | Top navigation menus, mobile bottom navigation labels, breadcrumbs  |
| `buttonLabel`          | Button Label     | `.erp-type-button-label`     | `buttonLabel()`           |  `13 / 18px`  | `600`  | `0.05px`  | `textPrimary`   |    `false`    |                `1.6`                 | Primary, secondary, tertiary, ghost, and destructive button labels  |

Generated CSS custom properties per role follow `--type-<kebab-role>-{size,line,my-line,weight,tracking}` in `tokens.css` (with `size` and `line` emitted in proportional `rem` relative to a `16px` root so browser `200%` text scaling works cleanly, and `letter-spacing` normalized to `0`/`normal` on all Myanmar runs), and generated Dart constants follow `type<PascalRole>{Size,LineHeight,MyLineHeight,Weight,Tracking,Tabular}` in `app_tokens.g.dart`.

> [!NOTE]
> **Flutter Myanmar Heading Line-Height Floor (`AppTypography._role` in `apps/mobile/lib/core/theme/app_tokens.dart`)**: While `tokens.ts` defines `myanmarLineHeight: 1.45` on the 4 heading roles (`displayHero`, `pageTitle`, `sectionTitle`, `subsectionTitle`)—used directly by Web `.erp-type-*` classes—Flutter's `AppTypography._role` clamps `roleMyLineHeight` up to `myanmarLineHeight` (`1.6`) when `myanmar == true`. This guarantees every Flutter Myanmar text style (including Material 3 `AppBar` and `TextTheme` heading slots) satisfies `height >= 1.55` in `myanmar_localization_a11y_test.dart` and prevents Burmese stacked diacritic clipping on iOS/Android.

### 5.3 Tabular Financial Numerals

Monetary amounts, quantities, percentages, and variance cells always use **`Inter` + `tabular-nums`** (`FontFeature.tabularFigures()` on Flutter) via `financialAmount`, `displayHero`, `bodyStrong`, `tableCell`, `caption`, or `.erp-metric-value`, preserving server-returned decimal precision. `font-mono` is reserved strictly for SKUs, barcodes, codes, doc/phone numbers, `<kbd>`, PINs, recovery codes, and `@media print` thermal receipt sheets.

---

## 6. Five-Tier Breakpoint Tokens (`breakpoints` & `breakpointTiers`)

| Tier Key (`tokens.ts`) | ID            |    Viewport Range     | `--bp-*` (`tokens.css`)              | Web Tailwind Prefix | Flutter (`GeneratedDesignTokens` / `AppBreakpoints`)                                      | Primary Layout Behavior                                                                                           |
| :--------------------- | :------------ | :-------------------: | :----------------------------------- | :------------------ | :---------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------------------------------------------- |
| `xs`                   | `phone`       | `< 640px` (`0–639px`) | `—` (base)                           | Default             | `AppBreakpointTier.compact` (`isCompact`)                                                 | Single-column forms, bottom sheets, stacked worklist cards (`mode="stack"`)                                       |
| `sm`                   | `large-phone` |      `640–767px`      | `--bp-sm: 640px`                     | `sm:` (`640px`)     | `AppBreakpointTier.sm` (`breakpointSm = 640`)                                             | 2-column compact cards, inline toolbar filters, landscape phone views                                             |
| `md`                   | `tablet`      |     `768–1023px`      | `--bp-md: 768px`                     | `md:` (`768px`)     | `AppBreakpointTier.md` (`breakpointMd = 768`, `isTabletOrWider`)                          | Tablet POS two-pane (`>= 768×600`), 3-col KPIs, Flutter `maxWidth: 840` framing                                   |
| `lg` (`xl` at `1280`)  | `desktop`     |     `1024–1439px`     | `--bp-lg: 1024px`, `--bp-xl: 1280px` | `lg:` / `xl:`       | `AppBreakpointTier.lg` (`breakpointLg = 1024`, `breakpointXl = 1280`, `isDesktopOrWider`) | Collapsible sidebar (`DRAWER`) / `TOP_MENU`, side-by-side POS, `xl` inline header badge, Flutter `NavigationRail` |
| `wide`                 | `wide`        |       `1440px+`       | `--bp-wide: 1440px`                  | `wide:` (`90rem`)   | `AppBreakpointTier.wide` (`breakpointWide = 1440`)                                        | 6-column Dashboard KPI band (`wide:grid-cols-6`), expanded `Quick Search ⌘K`, full-density registers              |

---

## 7. `v3.3.0` Token Evolution Summary

Building atop the `v3.1` visual refinements (`--elevation-card` light `0 1px 2px 0 rgb(13 27 49 / 0.04)`, neutral `--table-row-hover: #f1f4fa` Light / `#1c2538` Dark, `--bg-segment-selected: #ffffff` Light / `#222e46` Dark, and unified `pageTitle` `20/26px` weight `600` tracking `-0.3px`) and `v3.2` Myanmar Web font loading:

1. **`DESIGN_SYSTEM_VERSION = "3.3.0"`** (`tokens.ts`, verified by `tokens.spec.ts` and `design-system-explorer.spec.ts`).
2. **`Inter` Latin Font Stack**: Added `"Inter"` first in `typography.latinFontStack`, wired across Web (`next/font/google`) and Flutter (bundled OFL `.ttf`).
3. **15 Semantic Typography Roles**: Expanded `typography.scale` from 7 to 15 roles with `colorRole`, `tabularNums`, and `myanmarLineHeight`, emitted into `tokens.css` (`--type-*`) and `app_tokens.g.dart` (`type*`).
4. **5-Tier Breakpoints**: Added `breakpoints` (`sm: 640`, `md: 768`, `lg: 1024`, `xl: 1280`, `wide: 1440`) and `breakpointTiers`, emitted into `tokens.css` (`--bp-*`) and `app_tokens.g.dart` (`breakpoint*`), aligning Web (`@theme --breakpoint-wide: 90rem`) and Flutter (`AppBreakpoints`).
