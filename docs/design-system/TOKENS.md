# Design Tokens Reference — Liquid Mist v3.1.0

Canonical source: [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts)

Generated outputs (never edit directly):

- Web CSS custom properties: [`packages/design-tokens/generated/tokens.css`](../../packages/design-tokens/generated/tokens.css)
- Flutter generated Dart constants: [`apps/mobile/lib/core/theme/app_tokens.g.dart`](../../apps/mobile/lib/core/theme/app_tokens.g.dart) (exposed through `AppSpacing`, `AppRadius`, `AppColors`, `AppMistTokens` in `app_tokens.dart`)

Sync command and CI verification:

```bash
pnpm --filter @retail-erp/design-tokens generate
pnpm --filter @retail-erp/design-tokens check:sync
```

---

## 1. Global Rounded Geometry Radius Scale (`radii` / `radiusTokenCatalog`)

All UI surfaces and controls must use these canonical tokens. Sharp `0px` square-corner visual components and arbitrary hardcoded `border-radius` / `BorderRadius.circular(<literal>)` values are prohibited.

| Token    | Value    | Web CSS Variable  | Flutter `AppRadius` / `GeneratedDesignTokens` | Primary Usage                                                                                                               |
| -------- | -------- | ----------------- | --------------------------------------------- | --------------------------------------------------------------------------------------------------------------------------- |
| `xs`     | `6px`    | `--radius-xs`     | `AppRadius.xs` / `radiusXs`                   | Checkboxes (`--radius-checkbox`), compact linear bars                                                                       |
| `sm`     | `10px`   | `--radius-sm`     | `AppRadius.sm` / `radiusSm`                   | Web desktop inputs & selects (`--radius-control-web`), tooltips, metric icon containers                                     |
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

Minimum mobile touch target floor: `48dp` (`GeneratedDesignTokens.touchTargetMinSize`).

---

## 3. Color System & Theme Switching

- **Royal Indigo Brand**: `--accent-primary: #2d43d6` (`lightPrimary` / `darkPrimary`), `--accent-primary-hover: #2235b5`.
- **Light Surface Scale**: `--bg-canvas: #f8f9fc`, `--bg-surface: #ffffff`, `--bg-surface-muted: #f2f4f9`, `--text-primary: #0d1b31`, `--text-secondary: #283347`, `--text-muted: #58637a`, `--border-subtle: #dadde8`, `--border-default: #6c768d`.
- **3-Tier Deep Slate Dark Surface Scale**: `--bg-canvas: #0e131f`, `--bg-surface: #151c2c`, `--bg-surface-elevated: #192133`, `--bg-surface-muted: #1e273b`, `--text-primary: #f4f6fb`, `--text-secondary: #dadde8`, `--text-muted: #95a0b8`, `--accent-interactive: #6898f9`.
- **Status Palette**: Success (`--status-success-fg` / `lightSuccess`), Warning/Loyalty (`--status-warning-fg` / `lightLoyalty`), Danger (`--status-danger-fg` / `lightDanger`), Info (`--status-info-fg` / `lightAccent`), Neutral (`--status-neutral-fg`).
- **Scoped Theme Previews**: Side-by-side preview stages use `[data-theme-preview="light"]` and `[data-theme-preview="dark"]` emitted directly in `tokens.css` so preview components respond to CSS variables without Tailwind `dark:` utilities.

---

## 4. Liquid Mist v3.0 Material & Motion Tokens

Scoped Material Contract (`ADR-0011`): operational cards, financial tables, POS product cards, and inputs stay 100% opaque. Only approved floating navigation, chrome bars, and overlays use bounded blur with solid fallbacks.

- **Web Blur Tiers**: `--mist-blur-scrim: 4px`, `--mist-blur-floating: 10px`, `--mist-blur-chrome: 12px`, `--mist-blur-overlay: 16px` (hard cap `<= 16px`).
- **Flutter Blur Sigmas**: `mistBlurFloatingSigma = 10`, `mistBlurChromeSigma = 10`, `mistBlurOverlaySigma = 12` (cap `<= 14`).
- **Active Blur Cap**: Maximum `2` simultaneous active blur regions per viewport. Never animate `backdrop-filter`.
- **Motion**: `--motion-fast: 120ms`, `--motion-normal: 160ms`, `--motion-slow: 220ms`, `--ease-standard: cubic-bezier(0.2, 0, 0, 1)`.
- **Typography & Myanmar Script**: `--line-height-myanmar: 1.6`, `tabular-nums` / `FontFeature.tabularFigures()` for financial amounts and quantities. Canonical `tokens.ts` remains unchanged in `v3.2.0`; `apps/web` self-hosts `Noto_Sans_Myanmar` via `next/font/google` (`--font-noto-sans-myanmar` chained before `--font-myanmar` in `--font-myanmar-ui`) so Myanmar glyphs render consistently across macOS, Windows, and Linux without changing generated `tokens.css` or `app_tokens.g.dart`.

---

## 5. v3.1 Token Changes

Token refinements introduced in `DESIGN_SYSTEM_VERSION = "3.1.0"` (`ADR-0016`):

| Token                                                                | `v3.0.0`                                                                | `v3.1.0`                                         |
| -------------------------------------------------------------------- | ----------------------------------------------------------------------- | ------------------------------------------------ |
| `materials.light.elevation.card` (`--elevation-card` light)          | `0 1px 3px 0 rgb(13 27 49 / 0.05), 0 1px 2px -1px rgb(13 27 49 / 0.04)` | `0 1px 2px 0 rgb(13 27 49 / 0.04)`               |
| `--table-row-hover` (Light / Dark)                                   | `#eef1ff` / `#1c263d`                                                   | `#f1f4fa` / `#1c2538`                            |
| `--bg-segment-selected` (`AppPalette.{light,dark}SegmentSelectedBg`) | _Not present_                                                           | `#ffffff` (Light) / `#222e46` (Dark)             |
| `typography.styles.pageTitle`                                        | `18px` / `23px`, weight `700`, tracking `-0.25px`                       | `20px` / `26px`, weight `600`, tracking `-0.3px` |

> [!IMPORTANT]
> Workspace TypeScript consumers (`apps/web`) import compiled JS from `@retail-erp/design-tokens/dist`. Run both `pnpm --filter @retail-erp/design-tokens generate` and `pnpm --filter @retail-erp/design-tokens build` after editing `tokens.ts`.
