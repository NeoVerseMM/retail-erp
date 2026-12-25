# Web Design Tokens Reference — Liquid Mist / Liquid Glass (`v3.5.0` Package + `v3.5.1` Web Refinement)

> [!IMPORTANT]
> **Platform Boundary ([`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md))**: `packages/design-tokens` (`@retail-erp/design-tokens`, `DESIGN_SYSTEM_VERSION = "3.5.0"`) is **Web-only** (`apps/web`) and generates solely `packages/design-tokens/generated/tokens.css`. `apps/web` layers the **`v3.5.1` Web Typography, Spacing, Layout & Component Quality Refactor** tokens in `apps/web/src/lib/fonts.ts` and `apps/web/src/app/globals.css` (without bumping `DESIGN_SYSTEM_VERSION` past `"3.5.0"` per `ADR-0023`). Flutter mobile (`apps/mobile`) remains completely decoupled from `packages/design-tokens` and Liquid Mist, maintaining its independent native mobile design system in [`apps/mobile/DESIGN.md`](../../apps/mobile/DESIGN.md) while sharing **Duwun Star Royal Indigo (`#2D43D6`)**, WCAG AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI), Myanmar Unicode safety (`Noto Sans Myanmar`, `>= 1.55`–`1.6` line height, zero tracking), tabular financial numerals, `>= 48dp` mobile touch floor, and server-owned business logic.

Canonical sources:

- Package token contract (`v3.5.0`): [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) (`DESIGN_SYSTEM_VERSION = "3.5.0"`), governed by [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0016`](../adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md), [`ADR-0019`](../adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [`ADR-0020`](../adr/ADR-0020-apple-hig-advisory-design-review.md), and [`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md).
- Web `v3.5.1` refinement layer: [`apps/web/src/lib/fonts.ts`](../../apps/web/src/lib/fonts.ts) and [`apps/web/src/app/globals.css`](../../apps/web/src/app/globals.css) (unified `--font-family-base`, canonical 4px `--space-0`..`--space-16` & semantic spacing categories, `--button-*` / `--icon-size-*` alignment contract tokens, and unitless `.erp-type-*` line-heights).

Generated output (never edit directly):

- Web CSS custom properties: [`packages/design-tokens/generated/tokens.css`](../../packages/design-tokens/generated/tokens.css) (imported by `apps/web/src/app/globals.css`)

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

All Web UI surfaces and controls must use these canonical tokens. Sharp `0px` square-corner visual components and arbitrary hardcoded `border-radius` values are prohibited.

| Token    | Value    | Web CSS Variable  | Primary Usage                                                                                                               |
| :------- | :------- | :---------------- | :-------------------------------------------------------------------------------------------------------------------------- |
| `xs`     | `6px`    | `--radius-xs`     | Checkboxes (`--radius-checkbox`), shortcut keycaps, compact linear bars, `QuantityDisplay`                                  |
| `sm`     | `10px`   | `--radius-sm`     | Web desktop inputs & selects (`--radius-control-web`), tooltips, metric icon containers, scanner reticle                    |
| `md`     | `14px`   | `--radius-md`     | Textareas (`--radius-control`), stacked mobile table rows, nested summary tiles, card-embedded table frames                 |
| `lg`     | `18px`   | `--radius-lg`     | Cards (`--radius-card`), table outer frame, dropdown menus, popup menus, snackbars/toasts, frosted user popover             |
| `xl`     | `24px`   | `--radius-xl`     | Modal dialogs (`--radius-dialog`), exposed edge of `MobileNavDrawer`, `GlassCard`                                           |
| `2xl`    | `28px`   | `--radius-2xl`    | Bottom sheet generous top corners (`--radius-sheet` / `PosCartSheet`), large feature panels                                 |
| `pill`   | `9999px` | `--radius-pill`   | Buttons (`--radius-button`), search bars (`--radius-search`), filter chips, segmented controls, tabs, badges, floating bars |
| `circle` | `50%`    | `--radius-circle` | Icon buttons, circular FABs, radio controls, circular avatars, porcelain alert/toast icon discs                             |

### Semantic Radius Aliases

| Semantic Token         | Resolves To       | Web CSS Variable       |
| :--------------------- | :---------------- | :--------------------- |
| Checkbox               | `xs` (`6px`)      | `--radius-checkbox`    |
| Web Control            | `sm` (`10px`)     | `--radius-control-web` |
| Textarea / Stacked Row | `md` (`14px`)     | `--radius-control`     |
| Button                 | `pill` (`9999px`) | `--radius-button`      |
| Search Field           | `pill` (`9999px`) | `--radius-search`      |
| Card & Table Frame     | `lg` (`18px`)     | `--radius-card`        |
| Glass Card Spotlight   | `xl` (`24px`)     | `--radius-card-lg`     |
| Dialog & Drawer Edge   | `xl` (`24px`)     | `--radius-dialog`      |
| Bottom Sheet Top       | `2xl` (`28px`)    | `--radius-sheet`       |
| Badge / Tag            | `pill` (`9999px`) | `--radius-badge`       |

---

## 2. Spatial Scale, Semantic Spacing, Button Sizing & Iconography (`v3.5.0` + `v3.5.1`)

### 2.1 Core 4 px Grid (`spacing`), Optical Micro-Spacers (`microSpacing`) & Canonical Web Scale (`--space-0`..`--space-16`)

Core layout spacing uses a 4 px grid (`spacing`, Fluent 2) augmented with Carbon/Fluent 2 optical micro-spacers (`microSpacing`) from `packages/design-tokens/generated/tokens.css`, paired with the complete **`v3.5.1` numeric 4 px Web spacing scale (`--space-0` through `--space-16`, `0px`–`64px`)** in `apps/web/src/app/globals.css`:

| Package Export (`tokens.css`) | Package CSS Variable | Numeric `v3.5.1` Scale (`globals.css`) | Value  | Spatial Tier & Primary Usage                                                                                                                                      |
| :---------------------------- | :------------------- | :------------------------------------- | :----- | :---------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| —                             | —                    | `--space-0`                            | `0px`  | Zero flush reset                                                                                                                                                  |
| `microSpacing.px2`            | `--space-2xs`        | —                                      | `2px`  | **Small (`2–8px`)**: Carbon `2px` baseline — hairline optical offsets, tight cap-height alignment, micro gaps                                                     |
| `spacing.xs`                  | `--space-xs`         | `--space-1`                            | `4px`  | **Small (`2–8px`)**: Tight inline icon/label gaps (`--space-inline-xs`), badge/chip internal breathing room                                                       |
| `microSpacing.px6`            | `--space-1-5`        | —                                      | `6px`  | **Small (`2–8px`)**: Compact button/badge icon gaps (`--button-icon-gap-sm`, `--icon-gap-compact`), field label gap (`--space-label-gap`)                         |
| `spacing.sm`                  | `--space-sm`         | `--space-2`                            | `8px`  | **Small (`2–8px`)**: Standard icon-to-text gaps (`--space-inline-sm`, `--button-icon-gap`), table cell vertical padding (`--space-table-cell-y`)                  |
| `microSpacing.px10`           | `--space-2-5`        | —                                      | `10px` | **Medium (`12–24px` transition)**: Vertical padding on `CardHeader` (`py-2.5`) and `FilterToolbar` (`py-2.5`)                                                     |
| `spacing.md`                  | `--space-md`         | `--space-3`                            | `12px` | **Medium (`12–24px`)**: Compact grid gutters (`--grid-gutter-compact`), card gaps (`--space-card-gap`), inline clusters (`--space-inline-md`), table cell X pad   |
| `spacing.lg`                  | `--space-lg`         | `--space-4`                            | `16px` | **Medium (`12–24px`)**: Uniform `16px` edge padding (`--space-card-pad`, `CardHeader`, `CardContent`, `.erp-table-edge`, `FilterToolbar`), field & section rhythm |
| `spacing.xl`                  | `--space-xl`         | `--space-5`                            | `20px` | **Medium (`12–24px`)**: Spacious card/dialog padding (`--space-card-pad-lg`, `--space-dialog-pad`), intermediate detail splits                                    |
| `spacing.xxl`                 | `--space-xxl`        | `--space-6`                            | `24px` | **Large (`24–64px`)**: Wide grid gutters (`--grid-gutter-wide`), major workspace section breaks                                                                   |
| —                             | —                    | `--space-7`                            | `28px` | Micro-utility button floor (`--button-height-xs`), bottom sheet top corner parity                                                                                 |
| `spacing.xxxl`                | `--space-xxxl`       | `--space-8`                            | `32px` | Shell outer margins, compact desktop toolbar height (`SearchInput`, `Select`, `FilterDropdown`, `GlassSelect`, `GlassDatePicker`)                                 |
| —                             | —                    | `--space-9`                            | `36px` | Compact button & icon-button floor (`--button-height-sm`), standard `Input` minimum height, coarse `--target-size` & MY toolbar height                            |
| —                             | —                    | `--space-10`                           | `40px` | Sticky `AdminUtilityBar` desktop height (`--erp-topbar-height: 2.5rem`)                                                                                           |
| —                             | —                    | `--space-11`                           | `44px` | Canonical `Button default`/`md` & `GlassActionButton` height (`--button-height-md`), WCAG coarse touch floor & `.erp-touch-primary`                               |
| —                             | —                    | `--space-12`                           | `48px` | Prominent CTA `Button lg` height (`--button-height-lg`), desktop sidebar 2-line brand header (`min-h-12`)                                                         |
| —                             | —                    | `--space-14`                           | `56px` | Large section cadence & wide hero breathing room                                                                                                                  |
| —                             | —                    | `--space-16`                           | `64px` | Top-level landing/empty-state vertical rhythm                                                                                                                     |

### 2.2 Semantic Spacing Categories (`apps/web/src/app/globals.css` · `v3.5.1`)

| Semantic CSS Variable  | Resolves To      | Value  | Intended Usage                                                                      |
| :--------------------- | :--------------- | :----- | :---------------------------------------------------------------------------------- |
| `--space-inline-xs`    | `var(--space-1)` | `4px`  | Micro inline badge/breadcrumb gaps                                                  |
| `--space-inline-sm`    | `var(--space-2)` | `8px`  | Standard inline control and icon-to-text gaps                                       |
| `--space-inline-md`    | `var(--space-3)` | `12px` | Toolbar cluster and multi-button group gaps                                         |
| `--space-field-gap`    | `var(--space-4)` | `16px` | Vertical/grid spacing between form fields                                           |
| `--space-label-gap`    | `6px`            | `6px`  | Gap between a `<Label>` and its input/select control                                |
| `--space-card-pad`     | `var(--space-4)` | `16px` | Standard card content & card-embedded table outer edge padding (`.erp-table-edge`)  |
| `--space-card-pad-lg`  | `var(--space-5)` | `20px` | Expanded spotlight card and modal-panel breathing room                              |
| `--space-card-gap`     | `var(--space-3)` | `12px` | Default vertical/grid rhythm between cards (`.erp-page-stack` mobile)               |
| `--space-section-gap`  | `var(--space-4)` | `16px` | Primary vertical rhythm between page sections (`.erp-page-stack` `sm+`)             |
| `--space-dialog-pad`   | `var(--space-5)` | `20px` | Spacious dialog inset token (standard `ModalDialog` body uses uniform `16px` `p-4`) |
| `--space-table-cell-y` | `var(--space-2)` | `8px`  | Standard data table cell vertical padding                                           |
| `--space-table-cell-x` | `var(--space-3)` | `12px` | Standard data table cell horizontal padding (`16px` on outer edges in cards)        |

### 2.3 Canonical Button & Icon Alignment Contract Tokens (`apps/web/src/app/globals.css` · `v3.5.1`)

All `Button` sizes and `GlassActionButton` share one single inline-flex centering contract across EN and MY (`min-block-size`, symmetric `padding-block`, `whitespace-normal`, `text-center`, `shrink-0` icons, zero per-locale vertical offset hacks):

| Size (`data-btn-size`)                       | Min Height Token (`min-block-size`)                                    | Padding Block (`--button-padding-block-*`) | Padding Inline (`--button-padding-inline-*`) | Icon Gap (`--button-icon-gap*`) | Icon Size           | Typography Role          |
| :------------------------------------------- | :--------------------------------------------------------------------- | :----------------------------------------- | :------------------------------------------- | :------------------------------ | :------------------ | :----------------------- |
| `xs` (micro-utility)                         | `--button-height-xs` → `--control-height-xs`: `1.75rem` (**`28px`**)   | `0.25rem` (`4px`)                          | `0.625rem` (`10px`)                          | `--button-icon-gap-sm`: `6px`   | `14px` (`size-3.5`) | `.erp-type-label`        |
| `sm` (compact toolbar)                       | `--button-height-sm` → `--control-height-sm`: `2rem` (**`32px`**)      | `0.25rem` (`4px`)                          | `0.75rem` (`12px`)                           | `--button-icon-gap-sm`: `6px`   | `14px` (`size-3.5`) | `.erp-type-button-label` |
| `default` / `md` (CTA & `GlassActionButton`) | `--button-height-md` → `--control-height-lg`: `2.5rem` (**`40px`**)    | `0.5rem` (`8px`)                           | `1rem` (`16px`)                              | `--button-icon-gap`: `8px`      | `16px` (`size-4`)   | `.erp-type-button-label` |
| `lg` (prominent CTA)                         | `--button-height-lg` → `--control-height-xl`: `2.75rem` (**`44px`**)   | `0.625rem` (`10px`)                        | `1.25rem` (`20px`)                           | `--button-icon-gap`: `8px`      | `16px` (`size-4`)   | `.erp-type-button-label` |
| `icon` (circular)                            | `--button-height-icon` → `--control-height-md`: `2.25rem` (**`36px`**) | `0px` (`p-0`)                              | `0px` (`p-0`)                                | —                               | `16px` (`size-4`)   | `.erp-type-button-label` |

- **Button Line-Height Tokens**: `--button-line-height: 1.35` (EN) and `--button-line-height-my: 1.55` (MY), ensuring balanced vertical centering and Burmese diacritic clearance without EN-vs-MY button height jumps.
- **Control Minimum Heights (Content-Driven Expansion)**: Form fields (`Input`, `Select`, field `GlassSelect`, field `GlassDatePicker`) enforce `min-h-[max(var(--control-height-lg),var(--target-size))]` (`40px`); compact toolbar pickers (`SearchInput`, `FilterDropdown`, pill `GlassSelect`, pill `GlassDatePicker`) enforce `min-h-[max(var(--control-height-md),var(--target-size))]` (`36px`). Never lock wrappable text controls with rigid `height` + `overflow: hidden` + `whitespace-nowrap`.
- **Pointer & Touch Target Floors (`touchTargets` / WCAG 2.2 SC 2.5.8)**: Web fine `24px` (`webFinePx`), Web coarse `44px` (`webCoarsePx`; shared compact controls expand via `--target-size: 36px` under `@media (pointer: coarse)`, canonical `Button lg` and primary POS actions enforce `.erp-touch-primary: 44px`).

### 2.4 Iconography Tokens (`iconography` + `v3.5.1` `--icon-size-*`)

Icons remain **spacing-neutral** — parent containers (`Button`, `GlassActionButton`, `StatusBadge`, `Alert`, `Toast`, `EmptyState`) own all surrounding padding and gaps:

| Group  | Token / Role | Value  | Web CSS Variable (`tokens.css` / `globals.css`) | Paired Usage                                                                                                                               |
| :----- | :----------- | :----- | :---------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| Size   | `xs`         | `12px` | `--icon-xs` / `--icon-size-xs` (`0.75rem`)      | Breadcrumbs, micro metadata cues                                                                                                           |
| Size   | `sm`         | `14px` | `--icon-sm` / `--icon-size-sm` (`0.875rem`)     | `Button xs`/`sm`, `StatusBadge sm`, inputs, selects, search, filters                                                                       |
| Size   | `md`         | `16px` | `--icon-md` / `--icon-size-md` (`1rem`)         | `Button default`/`lg`/`icon`, `GlassActionButton`, desktop sidebar nav (Option B), menu items, `ExceptionBanner`, `EmptyState`, mobile nav |
| Size   | `lg`         | `18px` | `--icon-lg` (`1.125rem`)                        | `Alert` & `Toast` glyphs centered inside `32px` (`--icon-well-md`) porcelain discs                                                         |
| Size   | `xl`         | `20px` | `--icon-xl` / `--icon-size-lg` (`1.25rem`)      | Feature headers, empty-state emblems, prominent toolbar badges                                                                             |
| Gap    | `tight`      | `4px`  | `--icon-gap-tight`                              | Micro badges, breadcrumbs, dense table inline cues                                                                                         |
| Gap    | `compact`    | `6px`  | `--icon-gap-compact` / `--button-icon-gap-sm`   | `StatusBadge`, `Button xs`/`sm`, filter pills                                                                                              |
| Gap    | `default`    | `8px`  | `--icon-gap-default` / `--button-icon-gap`      | `Button default`/`lg`, `GlassActionButton`, menu rows, navigation items                                                                    |
| Gap    | `relaxed`    | `12px` | `--icon-gap-relaxed`                            | `Alert`, `Toast`, `ExceptionBanner`, `EmptyState` icon-to-copy spacing                                                                     |
| Well   | `sm`         | `24px` | `--icon-well-sm`                                | Compact indicator wells, dense list leading badges                                                                                         |
| Well   | `md`         | `32px` | `--icon-well-md`                                | `Alert` and `Toast` Crisp Porcelain White circular floating discs (`18px` `--icon-lg` glyph)                                               |
| Well   | `lg`         | `36px` | `--icon-well-lg`                                | `EmptyState` and KPI spotlight icon containers                                                                                             |
| Stroke | `default`    | `1.75` | — (SVG `strokeWidth`)                           | Default Lucide/outline iconography (`1.75`–`2.0` matched to `Noto Sans` stroke weight)                                                     |
| Stroke | `emphasis`   | `2.25` | — (SVG `strokeWidth`)                           | Checkmark and affirmative indicator emphasis                                                                                               |

- **Alignment Helpers (`globals.css`)**: Single-line controls (`Button`, `GlassActionButton`, `StatusBadge`, `Select`, single-line nav) and compact `32px` porcelain disc chambers (`Alert`, `Toast`) use `items-center` + `shrink-0` (`.erp-icon-text`); multi-line or wrapping inline icon rows (`ExceptionBanner`, `MetricStrip` `line-clamp-2`, wrapping nav) use `.erp-icon-text-start` (`items-start` + `0.1875rem` optical cap-height offset).

---

## 3. Color System & Theme Switching

- **Royal Indigo Brand (shared with Mobile)**: `--accent-primary: #2d43d6`, `--accent-primary-hover: #2235b5` (Light) / `#3b52e6` (Dark), `--accent-primary-ink: #ffffff` (`7.28:1` WCAG 2.1 AA).
- **Light Surface Scale (`Cool Mist`)**: `--bg-canvas: #f8f9fc`, `--bg-surface: #ffffff`, `--bg-surface-muted: #f2f4f9`, `--table-header-bg: #f4f6fb`, `--table-row-hover: #f1f4fa`, `--bg-segment-selected: #ffffff`, `--text-primary: #0d1b31`, `--text-secondary: #283347`, `--text-muted: #58637a`, `--border-subtle: #dadde8`, `--border-default: #6c768d`.
- **Neutral 4-Tier True Dark Surface Scale (`Liquid Mist True Dark`)**: `--bg-canvas: #09090b`, `--bg-sidebar: #111114`, `--bg-input: #121215`, `--bg-surface: #18181b`, `--table-header-bg: #1c1c20`, `--bg-surface-muted: #202024`, `--table-row-hover: #202024`, `--bg-surface-elevated: #252529`, `--bg-segment-selected: #2a2a30`, `--border-subtle: #303036`, `--border-default: #6b6b75`, `--text-primary: #fafafa`, `--text-secondary: #c4c4cc`, `--text-muted: #9a9aa4`, `--accent-interactive: #8ab4ff`, `--accent-soft-bg: #161d31`, `--accent-soft-border: #2d3d66`.
- **Disciplined 4-Color System Icon Signals (`iconSignals`)**:
  - Semantic micro-glyphs (`StatusBadge`), `Alert`/`Toast` floating porcelain discs, KPI exception wells, and floating utility pills (`Button` variants `floating`, `floatingGlass`, `floatingDanger` in POS Counter, Barcode Scanner Overlay HUD, and Invoice/Receipt Print Preview toolbars) consolidate onto 4 core signal colors: Green (`--icon-signal-success` `#34c759` Light / `#30d158` Dark), Orange (`--icon-signal-warning` `#ff9500` / `#ff9f0a`, also used for Loyalty signals), Red (`--icon-signal-danger` `#ff3b30` / `#ff453a`), and Blue (`--icon-signal-info` `#007aff` / `#0a84ff`), stepping up automatically to `>= 4.5:1`–`7.56:1` under `@media (prefers-contrast: more)`.
- **WCAG 2.1 AA Semantic Status Foreground & Filled Destructive CTA Palette (`>= 4.5:1`)**:
  - Standalone colored status text and figures use AA foreground tokens: Success (`--status-success-fg` `#16793a` / `#30d158` on `#eaf9ee` / `#0f2615`), Warning & Loyalty (`--status-warning-fg` `#c93400` / `#ff9f0a` on `#fff4e5` / `#291a06`), Danger text (`--status-danger-fg` `#d70015` / `#ff453a` on `#ffeceb` / `#291110`), Info (`--status-info-fg` `#2d43d6` / `#8ab4ff`), and Neutral (`--status-neutral-fg`).
  - Filled Destructive CTAs (`--status-danger-solid`: `#d70015`, hover `#b80012` Light / `#e0201a` Dark) pair with pure white text (`--status-danger-on-solid: #ffffff`, `5.38:1` WCAG 2.1 AA) in both Light Mode and Dark Mode.
- **Scoped Theme Previews**: Side-by-side preview stages inside `/admin/design-system` use `[data-theme-preview="light"]` and `[data-theme-preview="dark"]` emitted directly in `tokens.css` so preview components respond to CSS variables without Tailwind `dark:` utilities.

---

## 4. Web Liquid Mist Material, Optical & Motion Tokens (`ADR-0011`)

Operational cards, financial tables, POS product cards, inputs, `Alert` banners, and `ModalDialog` bodies stay **100% opaque**. Only approved floating navigation, chrome bars, and overlays use bounded blur with solid fallbacks.

- **Web Blur Tiers**: `--mist-blur-scrim: 4px`, `--mist-blur-floating: 10px`, `--mist-blur-chrome: 12px`, `--mist-blur-overlay: 16px` (hard cap `<= 16px`). Always declare `-webkit-backdrop-filter` before unprefixed `backdrop-filter` and place all `@media (prefers-reduced-transparency: reduce)`, `@media (prefers-contrast: more)`, `@media (forced-colors: active)`, and `@media print` opaque overrides after `@supports (backdrop-filter: blur(1px))`.
- **Active Blur Cap**: Maximum `2` simultaneous active blur regions per viewport (`materials.maxActiveBlurRegions = 2`), enforced even across stacked `dialog:modal[open]` + `[popover="auto"]` + `.erp-lg-popup[data-open="true"]` + `.erp-toast-card` layers. Never animate `backdrop-filter`; scroll-edge feathering renders via pure CSS gradients with zero extra blur regions.

### 4.1 Web Liquid Glass Optical Tokens (`liquidGlass` · v3.5.0)

Single-source Web optical parameters defined in `packages/design-tokens/src/tokens.ts` and emitted to `packages/design-tokens/generated/tokens.css` (`--lg-*`):

| Category            | TS Token (`liquidGlass.*`)                        | Web CSS Custom Property                             | Value                                                                    | Usage                                                                                                          |
| :------------------ | :------------------------------------------------ | :-------------------------------------------------- | :----------------------------------------------------------------------- | :------------------------------------------------------------------------------------------------------------- |
| Saturation          | `liquidGlass.saturationBoost.webChrome`           | `--lg-sat-chrome`                                   | `1.4`                                                                    | Sticky chrome bar (`backdrop-filter: blur(var(--mist-blur-chrome)) saturate(var(--lg-sat-chrome))`)            |
| Saturation          | `liquidGlass.saturationBoost.webFloating`         | `--lg-sat-floating`                                 | `1.45`                                                                   | Floating pills & capsules (`.erp-mist-floating`, `.erp-btn-floating-glass`)                                    |
| Saturation          | `liquidGlass.saturationBoost.webOverlay`          | `--lg-sat-overlay`                                  | `1.45`                                                                   | Frosted overlays, popovers & toasts (`.erp-mist-overlay`)                                                      |
| Scroll Edge         | `liquidGlass.scrollEdgeHeightPx`                  | `--lg-scroll-edge-height`                           | `14px`                                                                   | Pure-gradient scroll-edge feather beneath `.erp-mist-bar::after` (zero extra `backdrop-filter`)                |
| Timing              | `liquidGlass.timing.segmentedGlideMs`             | `--lg-seg-duration`                                 | `420ms` (`0ms` reduced)                                                  | `SegmentedControl` traveling optical lens                                                                      |
| Timing              | `liquidGlass.timing.segmentedEase`                | `--lg-seg-ease`                                     | `cubic-bezier(0.22, 1, 0.36, 1)`                                         | Decelerating ease-out glide for segmented lens & `Switch` thumb                                                |
| Timing              | `liquidGlass.timing.popupOpenMs`                  | `--lg-popup-open`                                   | `230ms` (`0ms` reduced)                                                  | Quick-tempo glass popup/listbox/menu & native popover entrance (`--lg-popup-ease-open`: `0.22, 1.12, 0.36, 1`) |
| Timing              | `liquidGlass.timing.popupCloseMs`                 | `--lg-popup-close`                                  | `185ms` (`0ms` reduced)                                                  | Quick-tempo glass popup/listbox/menu & native popover exit (`--lg-popup-ease-close`: `0.22, 1, 0.36, 1`)       |
| Fresnel Rim (Light) | `liquidGlass.rim.light` (`topAlpha`, `edgeAlpha`) | `--lg-rim-top-alpha`, `--lg-rim-edge-alpha` (Light) | `0.92` top / `0.34` edge (`#FFFFFF`)                                     | Top specular rim on `.erp-mist-overlay`, `.erp-modal-rim`, CSS `<Button>` diamond rim, & `Switch` touch-lens   |
| Fresnel Rim (Dark)  | `liquidGlass.rim.dark` (`topAlpha`, `edgeAlpha`)  | `--lg-rim-top-alpha`, `--lg-rim-edge-alpha` (Dark)  | `0.24` top / `0.14` edge (`#FAFAFA`)                                     | Top specular rim in True Dark across `.erp-mist-overlay`, `.erp-modal-rim`, `<Button>`, & `Switch`             |
| Shadow (Light)      | `materials.light.elevation.floating`              | `--elevation-floating` (Light)                      | `0 3px 10px -3px rgb(13 27 49 / 0.07), 0 1px 3px 0 rgb(13 27 49 / 0.04)` | Minimal floating contact shadow (`<= 12px`) for Light pills & capsules                                         |
| Shadow (Dark)       | `materials.dark.elevation.floating`               | `--elevation-floating` (Dark)                       | `0 4px 12px -4px rgb(0 0 0 / 0.24), 0 1px 3px 0 rgb(0 0 0 / 0.18)`       | Minimal floating contact shadow (`<= 12px`) for True Dark pills & capsules                                     |

> [!NOTE]
> Under `@media (prefers-reduced-motion: reduce)`, `tokens.css` collapses `--lg-seg-duration`, `--lg-popup-open`, and `--lg-popup-close` to `0ms`, `<GlassSurface>` freezes WebGL2 pointer-tracking catchlight redraws, and `Switch` transient touch-lens elongation is suppressed ([`MOTION.md`](./MOTION.md) §7).

### 4.2 Web Motion Tokens (`motion`, `motionDurationCatalog`, `motionEasingCatalog`, `motionDistanceCatalog`)

Full specification, optical timing choreography, and Reduce Motion guardrails live in [`MOTION.md`](./MOTION.md). Animations use compositor-only transforms and opacity.

| Category | Token         | Value                        | Web CSS Variable          |
| :------- | :------------ | :--------------------------- | :------------------------ |
| Duration | `instant`     | `0ms`                        | `--motion-instant`        |
| Duration | `micro`       | `120ms`                      | `--motion-micro`          |
| Duration | `fast`        | `160ms`                      | `--motion-fast`           |
| Duration | `feedback`    | `180ms`                      | `--motion-feedback`       |
| Duration | `normal`      | `200ms`                      | `--motion-normal`         |
| Duration | `moderate`    | `240ms` (`slow` alias)       | `--motion-moderate`       |
| Duration | `page`        | `260ms`                      | `--motion-page`           |
| Easing   | `standard`    | `cubic-bezier(0.2, 0, 0, 1)` | `--ease-standard`         |
| Easing   | `enter`       | `cubic-bezier(0, 0, 0.2, 1)` | `--ease-enter`            |
| Easing   | `exit`        | `cubic-bezier(0.4, 0, 1, 1)` | `--ease-exit`             |
| Easing   | `linear`      | `linear`                     | `--ease-linear`           |
| Distance | `micro`       | `2px`                        | `--motion-distance-micro` |
| Distance | `sm`          | `4px`                        | `--motion-distance-sm`    |
| Distance | `md`          | `8px`                        | `--motion-distance-md`    |
| Scale    | `press`       | `0.985`                      | `--motion-scale-press`    |
| Scale    | `subtleEnter` | `0.98`                       | `--motion-scale-enter`    |

---

## 5. Typography Tokens (`Noto Sans` + `Noto Sans Myanmar`, 15 Semantic Roles + Workspace Title · `v3.5.1`)

### 5.1 Single Unified Font Family (`--font-family-base`) & Unlayered Myanmar Cascade Protection

- **Canonical Package Font Stacks (`tokens.ts` · `v3.5.0`)**:
  - `typography.latinFontStack`: `'"Noto Sans", sans-serif'` (`--font-sans`)
  - `typography.myanmarFontStack`: `'"Noto Sans Myanmar", sans-serif'` (`--font-myanmar`)
  - `typography.myanmarLineHeight`: `1.6` (`--line-height-myanmar`)
- **Single Unified Web Font Family (`apps/web/src/lib/fonts.ts` & `apps/web/src/app/globals.css` · `v3.5.1`)**:
  - `apps/web/src/lib/fonts.ts` self-hosts `Noto_Sans` (variable `100..900`, `subsets: ["latin"]`, `style: ["normal", "italic"]`, `display: "swap"`, `--font-noto-sans`) and `Noto_Sans_Myanmar` (variable `100..900`, `subsets: ["myanmar"]`, `U+1000–109F` + Extended, `display: "swap"`, `adjustFontFallback: false`, `--font-noto-sans-myanmar`) via `next/font/google` (compatible with `proxy.ts` nonce CSP `font-src 'self' data:`) and binds `webFontVariablesClassName` on `<html>` in `apps/web/src/app/layout.tsx`.
  - `globals.css` composes one single unified stack:
    ```css
    --font-family-base:
      var(--font-noto-sans), var(--font-noto-sans-myanmar), "Noto Sans", "Noto Sans Myanmar",
      sans-serif;
    --font-sans-ui: var(--font-family-base);
    --font-myanmar-ui: var(--font-family-base);
    ```
  - Applied uniformly across `html, body, button, input, textarea, select { font-family: var(--font-family-base); }` with **zero language-based font-family switching** and **zero synthetic bold/italic distortion**. Latin-subset `Noto Sans` stays first so every line-box inherits a symmetric vertical strut across English, digits, and icons while every Myanmar codepoint resolves natively from `Noto Sans Myanmar`.
- **Zero Global `line-height: 1` & Unlayered Myanmar Stacked Diacritic Protection (`globals.css`)**:
  - Global `line-height: 1` / `leading-none` on text is prohibited. All semantic typography classes emit **unitless line-heights** (`1.25`–`1.55` EN, `1.45`–`1.6` MY; `1.55` on MY buttons/controls) so WCAG 1.4.12 text-spacing overrides (`1.5×` line-height, `2×` paragraph spacing, `0.12×` letter spacing, `0.16×` word spacing) and `200%`/`400%` text zoom scale proportionally without clipping.
  - Unlayered rules outside `@layer` in `globals.css` enforce `line-height: 1.45` (headings) / `1.55` (buttons, segmented controls, pickers, chips) / `1.6` (body), `letter-spacing: normal`, and `text-transform: none` for `[data-locale="MY"]`, `[lang="my"]`, and `.font-myanmar` runs — outranking Tailwind `@layer utilities` (`leading-*`, `tracking-*`, `uppercase`) without `!important`.
  - Truncated Myanmar text uses `overflow-x: clip; overflow-y: visible; line-height: max(1.75, var(--line-height-myanmar)); padding-block: 0.22rem` (`0.25rem` on truncated headings), `.line-clamp-*` uses `line-height: 1.84; padding-block: 0.125rem 0.25rem`, and `.erp-status-badge` labels use `line-height: 1.85` so stacked Burmese consonants and diacritics (`ု ူ ြ ွ ှ`, virama) never clip.

### 5.2 Complete 15 Semantic Typography Roles + `.erp-type-workspace-title` (`tokens.ts` + `globals.css` `v3.5.1`)

| Role Key (`tokens.ts`) | Display Name     | Web Class (`.erp-type-*`)    |   Web Size (EN / MY)    | EN Unitless `lh` (`globals.css`) |          MY Unitless `lh`          | Weight | Tracking (EN) | `tabularNums` | Primary Usage                                                     |
| :--------------------- | :--------------- | :--------------------------- | :---------------------: | :------------------------------: | :--------------------------------: | :----: | :-----------: | :-----------: | :---------------------------------------------------------------- |
| `displayHero`          | Display/Hero     | `.erp-type-display-hero`     |  `22→25px` / `20→23px`  |              `1.25`              |               `1.45`               | `700`  |   `-0.5px`    |    `true`     | KPI hero balance and primary revenue metrics                      |
| `pageTitle`            | Page Title       | `.erp-type-page-title`       |  `18→20px` / `17→19px`  |              `1.3`               |               `1.45`               | `600`  |   `-0.3px`    |    `false`    | Web page headings and full-page record titles                     |
| _(Web chrome `<h1>`)_  | Workspace Title  | `.erp-type-workspace-title`  |  `15→16px` / `14→15px`  |              `1.25`              |               `1.45`               | `600`  |  `-0.015em`   |    `false`    | Single visible `<h1>` inside sticky `AdminUtilityBar`             |
| `sectionTitle`         | Section Title    | `.erp-type-section-title`    |     `15px` / `14px`     |              `1.38`              |               `1.45`               | `600`  |   `-0.1px`    |    `false`    | Card titles, `ModalDialog` titles, section headings               |
| `subsectionTitle`      | Subsection Title | `.erp-type-subsection-title` |    `14px` / `13.5px`    |              `1.4`               |               `1.45`               | `600`  |   `-0.05px`   |    `false`    | Subgroup headers, filter panel titles, secondary detail blocks    |
| `bodyLarge`            | Body Large       | `.erp-type-body-large`       |  `15px` (`0.9375rem`)   |              `1.55`              |               `1.6`                | `400`  |     `0px`     |    `false`    | Lead descriptions, modal introductions, primary summaries         |
| `body`                 | Body             | `.erp-type-body`             | `13.5px` (`0.84375rem`) |              `1.5`               |               `1.6`                | `400`  |     `0px`     |    `false`    | Standard operational copy, form values, descriptions              |
| `bodyStrong`           | Body Strong      | `.erp-type-body-strong`      | `13.5px` (`0.84375rem`) |              `1.5`               |               `1.6`                | `600`  |     `0px`     |    `true`     | Table row identifiers, SKUs, invoice numbers, primary labels      |
| `label`                | Label            | `.erp-type-label`            |   `12px` (`0.75rem`)    |              `1.45`              |               `1.6`                | `600`  |   `0.15px`    |    `false`    | Form field labels, badges, tabs, filter chips, `Button xs`        |
| `caption`              | Caption          | `.erp-type-caption`          |   `12px` (`0.75rem`)    |              `1.45`              |               `1.6`                | `400`  |   `0.05px`    |    `true`     | Timestamps, branch codes, metadata counts, secondary names        |
| `helperText`           | Helper Text      | `.erp-type-helper-text`      |   `12px` (`0.75rem`)    |              `1.48`              |               `1.6`                | `400`  |   `0.05px`    |    `false`    | Form guidance, field validation messages, recovery hints          |
| `financialAmount`      | Financial Amount | `.erp-type-financial-amount` |        `16→18px`        |              `1.3`               |               `1.6`                | `700`  |   `-0.2px`    |    `true`     | Grand totals, payment balances, server-authoritative MMK amounts  |
| `tableHeader`          | Table Header     | `.erp-type-table-header`     |   `12px` (`0.75rem`)    |              `1.45`              |               `1.6`                | `600`  |    `0.2px`    |    `false`    | Data table column headers and sticky register headings            |
| `tableCell`            | Table Cell       | `.erp-type-table-cell`       |  `13px` (`0.8125rem`)   |              `1.48`              |               `1.6`                | `400`  |     `0px`     |    `true`     | Operational ledger cells, stock quantities, line-item amounts     |
| `navigationLabel`      | Navigation Label | `.erp-type-navigation-label` |  `13px` (`0.8125rem`)   |              `1.42`              |               `1.6`                | `500`  |   `0.05px`    |    `false`    | Sidebar/top navigation items, popover links, breadcrumbs          |
| `buttonLabel`          | Button Label     | `.erp-type-button-label`     |  `13px` (`0.8125rem`)   | `1.35` (`--button-line-height`)  | `1.55` (`--button-line-height-my`) | `600`  |   `0.05px`    |    `false`    | Primary, secondary, tertiary, ghost, destructive, & glass buttons |

Generated CSS custom properties per role follow `--type-<kebab-role>-{size,line,my-line,weight,tracking}` in `tokens.css` (with `size` emitted in proportional `rem` relative to a `16px` root so browser `200%`/`400%` zoom works cleanly, and `letter-spacing` normalized to `normal` on all Myanmar runs).

#### 5.2.1 Productive Responsive Clamps & Monotonic Hierarchy (`apps/web/src/app/globals.css`)

Following IBM Carbon productive typography and Apple HIG hierarchy discipline, heading and monetary display roles use fixed sizes or tightly bounded `clamp(...)` ranges with unitless proportional line-heights (`1.25`–`1.4`, never colliding `< 1.2`) and zero runaway desktop `vw` bloat:

| Web Class (`.erp-type-*`)    | Responsive Size Rule (`globals.css`, EN)      | Myanmar Size Step (`[data-locale="MY"]`)        | EN Unitless `lh` | MY Unitless `lh` |
| :--------------------------- | :-------------------------------------------- | :---------------------------------------------- | :--------------: | :--------------: |
| `.erp-type-display-hero`     | `clamp(1.375rem, 1.3rem + 0.22vw, 1.5625rem)` | `clamp(1.25rem, 1.18rem + 0.2vw, 1.4375rem)`    |      `1.25`      |      `1.45`      |
| `.erp-type-page-title`       | `clamp(1.125rem, 1.075rem + 0.18vw, 1.25rem)` | `clamp(1.0625rem, 1.01rem + 0.16vw, 1.1875rem)` |      `1.3`       |      `1.45`      |
| `.erp-type-workspace-title`  | `clamp(0.9375rem, 0.91rem + 0.1vw, 1rem)`     | `clamp(0.875rem, 0.85rem + 0.08vw, 0.9375rem)`  |      `1.25`      |      `1.45`      |
| `.erp-type-section-title`    | `var(--type-section-title-size)` (`15px`)     | `0.875rem` (`14px`)                             |      `1.38`      |      `1.45`      |
| `.erp-type-subsection-title` | `var(--type-subsection-title-size)` (`14px`)  | `0.84375rem` (`13.5px`)                         |      `1.4`       |      `1.45`      |
| `.erp-type-financial-amount` | `clamp(1rem, 0.97rem + 0.12vw, 1.125rem)`     | `clamp(1rem, 0.97rem + 0.12vw, 1.125rem)`       |      `1.3`       |      `1.6`       |

**Monotonic Hierarchy Invariant (All Viewports)**: `Page Title (18–20px)` > `Workspace Title (15–16px)` >= `Card/Section Title (15px)` > `Subsection Title (14px)` > `Body (13.5px)` > `Label/Caption (12px)` — never inverted at any viewport width.

### 5.3 Tabular Financial Numerals & Enterprise Alignment

Monetary amounts, quantities, percentages, and variance cells always use **`Noto Sans` + `tabular-nums`** via `financialAmount`, `displayHero`, `bodyStrong`, `tableCell`, `caption`, or `.erp-metric-value`, preserving server-returned decimal precision. Following Ant Design enterprise table standards, text and labels align left while tabular numeric columns align right. `font-mono` is reserved strictly for SKUs, barcodes, codes, doc/phone numbers, `<kbd>`, PINs, recovery codes, and `@media print` thermal receipt sheets.

---

## 6. Five-Tier Adaptive Breakpoints & 24-Column Responsive Grid (`breakpoints`, `breakpointTiers`, `layoutGrid`)

### 6.1 Five-Tier Adaptive Breakpoint Tokens (`breakpoints` & `breakpointTiers`)

Aligned with Google Material Design 3 adaptive layout tiers, with consistent list-detail / supporting-pane splits and geometry-matched loading skeletons:

| Tier Key (`tokens.ts`) | Adaptive Tier (`MD3` / ID)       |    Viewport Range     | `--bp-*` (`tokens.css`)              | Tailwind Prefix   | Primary Web Layout Behavior                                                                          |
| :--------------------- | :------------------------------- | :-------------------: | :----------------------------------- | :---------------- | :--------------------------------------------------------------------------------------------------- |
| `xs`                   | **Compact Phone** (`phone`)      | `< 640px` (`0–639px`) | `—` (base)                           | Default           | Single-column forms, `PosCartSheet`, stacked worklist cards (`mode="stack"`)                         |
| `sm`                   | **Large Phone** (`large-phone`)  |      `640–767px`      | `--bp-sm: 640px`                     | `sm:` (`640px`)   | 2-column compact cards, inline toolbar filters, landscape phone views                                |
| `md`                   | **Medium Tablet** (`tablet`)     |     `768–1023px`      | `--bp-md: 768px`                     | `md:` (`768px`)   | Tablet POS two-pane (`>= 768×600`), 3-col KPIs, `stackBelow="lg"` wide tables                        |
| `lg` (`xl` at `1280`)  | **Expanded Desktop** (`desktop`) |     `1024–1439px`     | `--bp-lg: 1024px`, `--bp-xl: 1280px` | `lg:` / `xl:`     | Collapsible sidebar (`DRAWER`) / `TOP_MENU`, side-by-side POS, `xl` inline utility header badge      |
| `wide`                 | **Wide Desktop** (`wide`)        |       `1440px+`       | `--bp-wide: 1440px`                  | `wide:` (`90rem`) | 6-column Dashboard KPI band (`wide:grid-cols-6`), expanded `Quick Search ⌘K`, full-density registers |

### 6.2 24-Column Responsive Grid & Max Container Widths (`layoutGrid`)

Following Ant Design's 24-column proportional grid (`packages/design-tokens/src/tokens.ts` `layoutGrid` -> `generated/tokens.css`, paired with `.erp-grid-24` in `globals.css`) to support clean `2` / `3` / `4` / `6` / `8` / `12` subdivisions:

| Category  | Web CSS Variable         | Value    | Usage                                                                                       |
| :-------- | :----------------------- | :------- | :------------------------------------------------------------------------------------------ |
| Columns   | `--grid-columns`         | `24`     | Base column count for `.erp-grid-24` proportional workspace and dashboard grids             |
| Gutter    | `--grid-gutter-compact`  | `12px`   | Compact phone/dense form grids and tight supporting-pane splits                             |
| Gutter    | `--grid-gutter-standard` | `16px`   | Default dashboard, card, and list-detail grid gutter matching `16px` container edge padding |
| Gutter    | `--grid-gutter-wide`     | `24px`   | Wide desktop analytical grids and major multi-pane section separations                      |
| Container | `--layout-max-workspace` | `1600px` | Standard Staff Admin ERP `<main>` workspace container ceiling                               |
| Container | `--layout-max-console`   | `1440px` | Focused console, form, and document detail container ceiling                                |

---

## 7. `v3.5.0` Package & `v3.5.1` Web Refinement Evolution Summary

Building atop `v3.1` (`ADR-0016`), `v3.2` (`ADR-0019`), `v3.3.0` (`Inter` + `Noto Sans Myanmar`, 15 semantic typography roles, 5-tier breakpoints), and `v3.4.0` (WebGL2 Liquid Glass optical lenses):

1. **`DESIGN_SYSTEM_VERSION = "3.5.0"` Retained (`tokens.ts`, `ADR-0023`)**: Shared package `@retail-erp/design-tokens` keeps `DESIGN_SYSTEM_VERSION = "3.5.0"` (verified by `tokens.spec.ts` and `design-system-explorer.spec.ts`) and emits exclusively `packages/design-tokens/generated/tokens.css` for `apps/web` while Flutter (`apps/mobile`) stays decoupled in `apps/mobile/DESIGN.md`.
2. **Single-Source Web `liquidGlass` Optical Group (`v3.5.0`)**: Centralizes saturation (`1.4` / `1.45`), scroll-edge feather height (`14px`), optical interaction timings (`420ms` / `230ms` / `185ms`), and Light/Dark Fresnel specular rim alphas (`--lg-rim-*`) in `packages/design-tokens/src/tokens.ts` -> `tokens.css`.
3. **Six-System Enterprise Foundation Exports (`v3.5.0`)**: Adds optical micro-spacers (`--space-2xs`, `--space-1-5`, `--space-2-5`), tiered iconography sizes/gaps/wells (`--icon-*`, `--icon-gap-*`, `--icon-well-*`) and strokes (`1.75` / `2.25`), and the 24-column responsive grid & container ceilings (`--grid-columns: 24`, `--grid-gutter-*`, `--layout-max-workspace: 1600px`, `--layout-max-console: 1440px`).
4. **Liquid Mist `v3.5.1` Web Typography, Spacing, Layout & Component Quality Refinement (`apps/web`)**:
   - **Single Unified Font Stack (`--font-family-base`)**: `apps/web/src/lib/fonts.ts` loads variable `Noto_Sans` (`100..900`, normal + italic) + variable `Noto_Sans_Myanmar` (`100..900`, `U+1000–109F` + Extended) applied uniformly across `html, body, button, input, textarea, select` with zero language-based font-family switching and zero synthetic bold/italic distortion.
   - **Unitless Typography & Zero `line-height: 1`**: All 15 `.erp-type-*` roles + `.erp-type-workspace-title` use unitless line-heights (`1.25`–`1.55` EN, `1.45`–`1.6` MY, `1.55` MY button) with unlayered Myanmar stacked-diacritic protection (`1.75` truncate, `1.84` line-clamp, `1.85` badge) and WCAG 1.4.12 text-spacing override resilience.
   - **Canonical 4px Numeric Scale & Semantic Spacing Categories**: Adds `--space-0`..`--space-16` (`0px`–`64px`), `--space-inline-*`, `--space-field-gap`, `--space-label-gap`, `--space-card-pad`, `--space-card-pad-lg`, `--space-card-gap`, `--space-section-gap`, `--space-dialog-pad`, and `--space-table-cell-*` in `apps/web/src/app/globals.css`.
   - **Canonical Button & Icon Contract Tokens**: Defines `--button-height-xs` (`28px`), `--button-height-sm` (`32px`), `--button-height-md` (`40px`), `--button-height-lg` (`44px`), `--button-height-icon` (`36px`), symmetric `--button-padding-block-*` / `--button-padding-inline-*`, `--button-icon-gap*`, `--button-line-height` (`1.35`) / `--button-line-height-my` (`1.55`), and `--icon-size-{xs:12px, sm:14px, md:16px, lg:20px}` for identical EN/MY inline-flex centering.
5. **Liquid Mist `v3.5.2` — Canonical Control-Height Scale (`apps/web/src/app/globals.css`, Web-only)**:

| Token                 | Value     | px     | Aliases & Mapped Components                                                                                                                                        |
| :-------------------- | :-------- | :----- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `--control-height-xs` | `1.75rem` | `28px` | `--button-height-xs`, inline chips, table row actions, `.erp-tab` EN                                                                                               |
| `--control-height-sm` | `2rem`    | `32px` | `--button-height-sm`, `SegmentedControl sm`, `.erp-chip` EN, quick-cash bills, `Exact`/`+Ref`, `.erp-tab` MY                                                       |
| `--control-height-md` | `2.25rem` | `36px` | `--button-height-icon`, `SearchInput`, `FilterDropdown`, toolbar `GlassSelect`/`GlassDatePicker`, `SegmentedControl md`, `.erp-chip` MY, POS pay pills, tender row |
| `--control-height-lg` | `2.5rem`  | `40px` | `--button-height-md` (default `Button`), form `Input` / `Select` / field `GlassSelect` / field `GlassDatePicker`                                                   |
| `--control-height-xl` | `2.75rem` | `44px` | `--button-height-lg` (`Button size="lg"`), primary page CTAs, POS `Complete & Print`                                                                               |

Zero Light Mode or True Dark Mode color, background, border-color, shadow, or gradient tokens changed in `v3.5.2`. `--target-size` / `--chip-target-size` coarse floors stay enforced via `max(var(--button-height-md), var(--target-size))` (and matching size tokens).
