# Web Design Tokens Reference — Liquid Mist / Liquid Glass (`v3.5.0`)

> [!IMPORTANT]
> **Platform Boundary ([`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md))**: `packages/design-tokens` (`@retail-erp/design-tokens`, `v3.5.0`) is **Web-only** (`apps/web`) and generates solely `packages/design-tokens/generated/tokens.css`. Flutter mobile (`apps/mobile`) is completely decoupled from `packages/design-tokens` and maintains its own independent design system in [`apps/mobile/DESIGN.md`](../../apps/mobile/DESIGN.md) while sharing **Duwun Star Royal Indigo (`#2D43D6`)**, WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI), Myanmar Unicode safety (`Noto Sans Myanmar`, `>= 1.55`–`1.6` line height, zero tracking), tabular financial numerals, `>= 48dp` mobile touch floor, and server-owned business logic.

Canonical source: [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) (`DESIGN_SYSTEM_VERSION = "3.5.0"`), governed by [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0016`](../adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md), [`ADR-0019`](../adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [`ADR-0020`](../adr/ADR-0020-apple-hig-advisory-design-review.md), and [`ADR-0023`](../adr/ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md).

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
| Dialog & Drawer Edge   | `xl` (`24px`)     | `--radius-dialog`      |
| Bottom Sheet Top       | `2xl` (`28px`)    | `--radius-sheet`       |
| Badge / Tag            | `pill` (`9999px`) | `--radius-badge`       |

---

## 2. Spatial Scale, Micro-Spacing & Iconography (`spacing`, `microSpacing`, `iconography`)

### 2.1 Core 4 px Grid (`spacing`), Optical Micro-Spacers (`microSpacing`) & Spatial Tiers

Core layout spacing uses a 4 px grid (`spacing`, Fluent 2) augmented with Carbon/Fluent 2 optical micro-spacers (`microSpacing`) emitted to `tokens.css`:

| Export         | Token  | Value  | Web CSS Variable | Atlassian Spatial Tier & Primary Usage                                                                                                                                   |
| :------------- | :----- | :----- | :--------------- | :----------------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `microSpacing` | `2xs`  | `2px`  | `--space-2xs`    | **Small (`2–8px`)**: Carbon `2px` baseline — hairline optical offsets, tight cap-height alignment, micro gaps                                                            |
| `spacing`      | `xs`   | `4px`  | `--space-xs`     | **Small (`2–8px`)**: Tight inline icon/label gaps, badge/chip internal breathing room                                                                                    |
| `microSpacing` | `1-5`  | `6px`  | `--space-1-5`    | **Small (`2–8px`)**: Compact button/badge icon gaps (`--icon-gap-compact`), dense toolbar spacing                                                                        |
| `spacing`      | `sm`   | `8px`  | `--space-sm`     | **Small (`2–8px`)**: Standard icon-to-text gaps (`--icon-gap-default`), compact control groups                                                                           |
| `microSpacing` | `2-5`  | `10px` | `--space-2-5`    | **Medium (`12–24px` transition)**: Vertical padding on `CardHeader` (`py-2.5`) and `FilterToolbar` (`py-2.5`)                                                            |
| `spacing`      | `md`   | `12px` | `--space-md`     | **Medium (`12–24px`)**: Compact grid gutters (`--grid-gutter-compact`), relaxed icon gaps, form field rhythm                                                             |
| `spacing`      | `lg`   | `16px` | `--space-lg`     | **Medium (`12–24px`)**: Uniform `16px` horizontal edge alignment (`CardHeader`, `CardContent`, `.erp-table-edge`, `FilterToolbar`, `ModalDialog`) & standard grid gutter |
| `spacing`      | `xl`   | `20px` | `--space-xl`     | **Medium (`12–24px`)**: Spacious card/panel rhythm and intermediate detail splits                                                                                        |
| `spacing`      | `xxl`  | `24px` | `--space-xxl`    | **Large (`24–32px`)**: Wide grid gutters (`--grid-gutter-wide`), major workspace section breaks                                                                          |
| `spacing`      | `xxxl` | `32px` | `--space-xxxl`   | **Large (`24–32px`)**: Shell outer margins, high-level section separation, uniform desktop control height (`h-8`)                                                        |

- **Uniform Desktop Control Height**: Standard desktop toolbar and form controls share a **`32px` (`h-8`)** height (`Input`, `Select`, `SearchInput`, `FilterDropdown`, `GlassSelect`, `GlassDatePicker`, and `Button default`).
- **Pointer & Touch Target Floors (`touchTargets`)**: Web fine `24px` (`webFinePx`), Web coarse `44px` (`webCoarsePx`; shared compact controls expand via `--target-size: 36px` under `@media (pointer: coarse)` and primary POS actions enforce `.erp-touch-primary: 44px`).

### 2.2 Iconography Tokens (`iconography`)

Icons remain **spacing-neutral** — parent containers (`Button`, `StatusBadge`, `Alert`, `Toast`, `EmptyState`) own all surrounding padding and gaps:

| Group  | Token / Role | Value  | Web CSS Variable      | Paired Usage                                                                                                                               |
| :----- | :----------- | :----- | :-------------------- | :----------------------------------------------------------------------------------------------------------------------------------------- |
| Size   | `xs`         | `12px` | `--icon-xs`           | `Button xs`, breadcrumbs                                                                                                                   |
| Size   | `sm`         | `14px` | `--icon-sm`           | `Button sm`, `StatusBadge sm`, inputs, selects, filters                                                                                    |
| Size   | `md`         | `16px` | `--icon-md`           | `Button default`/`lg`/`icon`, `GlassActionButton`, desktop sidebar nav (Option B), menu items, `ExceptionBanner`, `EmptyState`, mobile nav |
| Size   | `lg`         | `18px` | `--icon-lg`           | `Alert` & `Toast` glyphs centered inside `32px` (`--icon-well-md`) porcelain discs                                                         |
| Size   | `xl`         | `20px` | `--icon-xl`           | Feature headers, empty-state emblems, prominent toolbar badges                                                                             |
| Gap    | `tight`      | `4px`  | `--icon-gap-tight`    | Micro badges, breadcrumbs, dense table inline cues                                                                                         |
| Gap    | `compact`    | `6px`  | `--icon-gap-compact`  | `StatusBadge`, compact `Button sm`, filter pills                                                                                           |
| Gap    | `default`    | `8px`  | `--icon-gap-default`  | `Button default`/`lg`, menu rows, navigation items                                                                                         |
| Gap    | `relaxed`    | `12px` | `--icon-gap-relaxed`  | `Alert`, `Toast`, `ExceptionBanner`, `EmptyState` icon-to-copy spacing                                                                     |
| Well   | `sm`         | `24px` | `--icon-well-sm`      | Compact indicator wells, dense list leading badges                                                                                         |
| Well   | `md`         | `32px` | `--icon-well-md`      | `Alert` and `Toast` Crisp Porcelain White circular floating discs (`18px` `--icon-lg` glyph)                                               |
| Well   | `lg`         | `36px` | `--icon-well-lg`      | `EmptyState` and KPI spotlight icon containers                                                                                             |
| Stroke | `default`    | `1.75` | — (SVG `strokeWidth`) | Default Lucide/outline iconography (`1.75`–`2.0` matched to `Inter` stroke weight)                                                         |
| Stroke | `emphasis`   | `2.25` | — (SVG `strokeWidth`) | Checkmark and affirmative indicator emphasis                                                                                               |

- **Alignment Helpers (`globals.css`)**: Single-line controls (`Button`, `StatusBadge`, `Select`, single-line nav) and compact `32px` porcelain disc chambers (`Alert`, `Toast`) use `items-center` + `shrink-0` (`.erp-icon-text`); multi-line or wrapping inline icon rows (`ExceptionBanner`, `MetricStrip` `line-clamp-2`, wrapping nav) use `.erp-icon-text-start` (`items-start` + optical cap-height offset).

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

## 5. Typography Tokens (`Inter` + `Noto Sans Myanmar`, 15 Semantic Roles)

### 5.1 Font Stacks, Loading Chains & Unlayered Myanmar Cascade Protection

- **Canonical Font Stacks (`tokens.ts`)**:
  - `typography.latinFontStack`: `'"Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif'`
  - `typography.myanmarFontStack`: `'"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif'`
  - `typography.myanmarLineHeight`: `1.6`
- **Web (`apps/web`)**: `layout.tsx` self-hosts `Inter` (`--font-inter`, `subsets: ["latin"]`, `display: "swap"`) and `Noto_Sans_Myanmar` (`--font-noto-sans-myanmar`, `subsets: ["myanmar"]`, `display: "swap"`, `adjustFontFallback: false`) via `next/font/google` (compatible with `proxy.ts` nonce CSP `font-src 'self' data:`). `globals.css` chains `--font-sans-ui: var(--font-inter), var(--font-noto-sans-myanmar), var(--font-sans), var(--font-myanmar)` and `--font-myanmar-ui: var(--font-noto-sans-myanmar), var(--font-inter), var(--font-myanmar), var(--font-sans)` so mixed English/Myanmar strings render cleanly in either locale without layout shift.
- **Unlayered Myanmar CSS Cascade Protection (`globals.css`)**: Unlayered rules in `globals.css` enforce `line-height: 1.45` (headings) / `1.6` (body & controls), `letter-spacing: normal`, and `text-transform: none` for `[data-locale="MY"]`, `[lang="my"]`, and `.font-myanmar` runs—winning over `@layer utilities` so Tailwind classes such as `leading-none` or `tracking-tight` can never clip stacked Burmese consonants or diacritics.

### 5.2 Complete 15 Semantic Typography Roles (`typography.scale`)

| Role Key (`tokens.ts`) | Display Name     | Web Class (`.erp-type-*`)    |  Size / Line  | Weight | Tracking  | `colorRole`     | `tabularNums` | `myanmarLineHeight` | Primary Usage                                                      |
| :--------------------- | :--------------- | :--------------------------- | :-----------: | :----: | :-------: | :-------------- | :-----------: | :-----------------: | :----------------------------------------------------------------- |
| `displayHero`          | Display/Hero     | `.erp-type-display-hero`     |  `24 / 30px`  | `700`  | `-0.5px`  | `textPrimary`   |    `true`     |       `1.45`        | KPI hero balance and primary revenue metrics                       |
| `pageTitle`            | Page Title       | `.erp-type-page-title`       |  `20 / 26px`  | `600`  | `-0.3px`  | `textPrimary`   |    `false`    |       `1.45`        | Web page headings and full-page record titles                      |
| `sectionTitle`         | Section Title    | `.erp-type-section-title`    |  `15 / 20px`  | `600`  | `-0.1px`  | `textPrimary`   |    `false`    |       `1.45`        | Card titles, `ModalDialog` titles, section headings                |
| `subsectionTitle`      | Subsection Title | `.erp-type-subsection-title` |  `14 / 20px`  | `600`  | `-0.05px` | `textPrimary`   |    `false`    |       `1.45`        | Subgroup headers, filter panel titles, secondary detail blocks     |
| `bodyLarge`            | Body Large       | `.erp-type-body-large`       |  `15 / 22px`  | `400`  |   `0px`   | `textPrimary`   |    `false`    |        `1.6`        | Lead descriptions, modal introductions, primary summaries          |
| `body`                 | Body             | `.erp-type-body`             | `13.5 / 18px` | `400`  |   `0px`   | `textPrimary`   |    `false`    |        `1.6`        | Standard operational copy, form values, descriptions               |
| `bodyStrong`           | Body Strong      | `.erp-type-body-strong`      | `13.5 / 18px` | `600`  |   `0px`   | `textPrimary`   |    `true`     |        `1.6`        | Table row identifiers, SKUs, invoice numbers, primary labels       |
| `label`                | Label            | `.erp-type-label`            |  `12 / 16px`  | `600`  | `0.15px`  | `textSecondary` |    `false`    |        `1.6`        | Form field labels, badges, tabs, filter chips                      |
| `caption`              | Caption          | `.erp-type-caption`          |  `12 / 16px`  | `400`  | `0.05px`  | `textMuted`     |    `true`     |        `1.6`        | Timestamps, branch codes, metadata counts, secondary names         |
| `helperText`           | Helper Text      | `.erp-type-helper-text`      |  `12 / 17px`  | `400`  | `0.05px`  | `textMuted`     |    `false`    |        `1.6`        | Form guidance, field validation messages, recovery hints           |
| `financialAmount`      | Financial Amount | `.erp-type-financial-amount` |  `16 / 22px`  | `700`  | `-0.2px`  | `textPrimary`   |    `true`     |        `1.6`        | Grand totals, payment balances, server-authoritative MMK amounts   |
| `tableHeader`          | Table Header     | `.erp-type-table-header`     |  `12 / 16px`  | `600`  |  `0.2px`  | `textSecondary` |    `false`    |        `1.6`        | Data table column headers and sticky register headings             |
| `tableCell`            | Table Cell       | `.erp-type-table-cell`       |  `13 / 18px`  | `400`  |   `0px`   | `textPrimary`   |    `true`     |        `1.6`        | Operational ledger cells, stock quantities, line-item amounts      |
| `navigationLabel`      | Navigation Label | `.erp-type-navigation-label` |  `13 / 17px`  | `500`  | `0.05px`  | `textSecondary` |    `false`    |        `1.6`        | Sidebar/top navigation items, popover links, breadcrumbs           |
| `buttonLabel`          | Button Label     | `.erp-type-button-label`     |  `13 / 18px`  | `600`  | `0.05px`  | `textPrimary`   |    `false`    |        `1.6`        | Primary, secondary, tertiary, ghost, and destructive button labels |

Generated CSS custom properties per role follow `--type-<kebab-role>-{size,line,my-line,weight,tracking}` in `tokens.css` (with `size` and `line` emitted in proportional `rem` relative to a `16px` root so browser `200%` text scaling works cleanly, and `letter-spacing` normalized to `normal` on all Myanmar runs).

#### 5.2.1 Productive Responsive Clamps & Monotonic Hierarchy (`apps/web/src/app/globals.css`)

Following IBM Carbon productive typography and Apple HIG hierarchy discipline, heading and monetary display roles use fixed sizes or tightly bounded `clamp(...)` ranges with unitless proportional line-heights (`1.25`–`1.4`, never colliding `< 1.2`) and zero runaway desktop `vw` bloat:

| Web Class (`.erp-type-*`)    | Responsive Size Rule (`globals.css`)          | Effective Range | Latin `line-height` | Myanmar `line-height` |
| :--------------------------- | :-------------------------------------------- | :-------------: | :-----------------: | :-------------------: |
| `.erp-type-display-hero`     | `clamp(1.375rem, 1.3rem + 0.22vw, 1.5625rem)` |  `22px → 25px`  |       `1.25`        |        `1.45`         |
| `.erp-type-page-title`       | `clamp(1.125rem, 1.075rem + 0.18vw, 1.25rem)` |  `18px → 20px`  |        `1.3`        |        `1.45`         |
| `.erp-type-workspace-title`  | `clamp(0.9375rem, 0.91rem + 0.1vw, 1rem)`     |  `15px → 16px`  |       `1.35`        |        `1.45`         |
| `.erp-type-section-title`    | `var(--type-section-title-size)` (fixed)      |  `15px` fixed   |       `1.35`        |        `1.45`         |
| `.erp-type-subsection-title` | `var(--type-subsection-title-size)` (fixed)   |  `14px` fixed   |        `1.4`        |        `1.45`         |
| `.erp-type-financial-amount` | `clamp(1rem, 0.97rem + 0.12vw, 1.125rem)`     |  `16px → 18px`  |        `1.3`        |         `1.6`         |

**Monotonic Hierarchy Invariant (All Viewports)**: `Page Title (18–20px)` > `Workspace Title (15–16px)` >= `Card/Section Title (15px)` > `Subsection Title (14px)` > `Body (13.5px)` > `Label/Caption (12px)` — never inverted at any viewport width.

### 5.3 Tabular Financial Numerals & Enterprise Alignment

Monetary amounts, quantities, percentages, and variance cells always use **`Inter` + `tabular-nums`** via `financialAmount`, `displayHero`, `bodyStrong`, `tableCell`, `caption`, or `.erp-metric-value`, preserving server-returned decimal precision. Following Ant Design enterprise table standards, text and labels align left while tabular numeric columns align right. `font-mono` is reserved strictly for SKUs, barcodes, codes, doc/phone numbers, `<kbd>`, PINs, recovery codes, and `@media print` thermal receipt sheets.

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

## 7. `v3.5.0` Web Token Evolution Summary

Building atop `v3.1` (`ADR-0016`), `v3.2` (`ADR-0019`), `v3.3.0` (`Inter` + `Noto Sans Myanmar`, 15 semantic typography roles, 5-tier breakpoints), and `v3.4.0` (WebGL2 Liquid Glass optical lenses):

1. **`DESIGN_SYSTEM_VERSION = "3.5.0"`** (`tokens.ts`, verified by `tokens.spec.ts` and `design-system-explorer.spec.ts`).
2. **Web-Only Token Emission (`ADR-0023`)**: `packages/design-tokens` emits exclusively `packages/design-tokens/generated/tokens.css` for `apps/web` (`app_tokens.g.dart` removed as Flutter adopts its independent native design system in `apps/mobile/DESIGN.md`).
3. **Single-Source Web `liquidGlass` Optical Group**: Centralizes saturation (`1.4` / `1.45`), scroll-edge feather height (`14px`), optical interaction timings (`420ms` / `230ms` / `185ms`), and Light/Dark Fresnel specular rim alphas (`--lg-rim-*`) in `packages/design-tokens/src/tokens.ts` -> `tokens.css`.
4. **Six-System Enterprise Foundation Exports (`microSpacing`, `iconography`, `layoutGrid`)**: Adds optical micro-spacers (`--space-2xs`, `--space-1-5`, `--space-2-5`), tiered iconography sizes/gaps/wells (`--icon-*`, `--icon-gap-*`, `--icon-well-*`) and strokes (`1.75` / `2.25`), and the 24-column responsive grid & container ceilings (`--grid-columns: 24`, `--grid-gutter-*`, `--layout-max-workspace: 1600px`, `--layout-max-console: 1440px`).
5. **15 Productive Typography Roles & 5-Tier Adaptive Breakpoints**: Tightens `.erp-type-*` clamps in `globals.css` to guarantee a strictly monotonic heading hierarchy with unitless proportional line-heights (`1.25`–`1.4`), unlayered Myanmar cascade protection (`1.45` headings / `1.6` body & controls, `letter-spacing: normal`, `text-transform: none`), and MD3-aligned 5-tier breakpoints (`sm: 640`, `md: 768`, `lg: 1024`, `xl: 1280`, `wide: 1440`).
