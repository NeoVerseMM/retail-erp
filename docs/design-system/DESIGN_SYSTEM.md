# Retail ERP SaaS — Unified Cross-Platform Design System (`v3.4.0` · Liquid Glass)

> **"Crisp Cool Mist operational ledgers paired with bounded Liquid Mist floating chrome across Royal Indigo, Periwinkle Sky, Ocean Teal, Cool Mist, and Deep Slate—uniting daylight-legible retail workflows across Staff Admin Web ERP and the Customer-Only Flutter App."**

This document is the canonical specification for **Retail ERP SaaS** across the **Staff Admin ERP Web Portal (`apps/web`)** and the **Customer-Only Flutter Mobile App (`apps/mobile`, iOS & Android)**, backed programmatically by [`packages/design-tokens`](../../packages/design-tokens/package.json), [`TOKENS.md`](./TOKENS.md), [`COMPONENTS.md`](./COMPONENTS.md), [`MOTION.md`](./MOTION.md), and governed by [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0013`](../adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [`ADR-0016`](../adr/ADR-0016-liquid-mist-v3-1-visual-refinement.md), [`ADR-0019`](../adr/ADR-0019-liquid-mist-v3-2-product-ux-refinement.md), [`ADR-0020`](../adr/ADR-0020-apple-hig-advisory-design-review.md), and [`ADR-0021`](../adr/ADR-0021-liquid-mist-wave-3b-mobile-floating-glass-navigation-and-anti-slop-ux.md).

---

## 1. Core Principles (Why Every Decision Exists)

1. **Crisp Mist, Royal Indigo & Scoped Liquid Mist**: Shop counters operate in bright daylight and long shifts. All operational data surfaces (`Card`, tables, POS tiles, totals, inputs, receipts, `AppCard` ledger rows) stay **100% solid opaque** (`#F8F9FC` / `#FFFFFF` Light, neutral True Dark `#09090B` < `#18181B` < `#202024` < `#252529`) with `#DADDE8` / `#303036` hairline borders and Royal Indigo (`#2D43D6`) primary actions. Lightweight **Liquid Mist** translucency (`<= 2` active blur regions/viewport, capped at `<= 16px` Web / `sigma <= 14` Flutter) is scoped strictly to floating chrome and overlays (`ADR-0011`) with automatic opaque fallbacks.
2. **Consistency Creates Trust**: Shop owners, cashiers, and contractors handle real MMK money, stock counts, and customer credit. Predictable status badges, clear `Primary` / `Secondary` / `Tertiary` button emphasis, and tabular numerals prevent operator errors.
3. **Foundations First (Not Ad-Hoc Components)**: Every visual change begins at the 5 approved foundation swatches, semantic colors, 15 semantic typography roles, 5-tier breakpoints, and material layers in [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) before entering Web or Mobile primitives.
4. **Accessible by Construction**: WCAG 2.1 AA contrast (`>= 4.5:1` solid and alpha-composited over worst-case underlays, `>= 3.0:1` UI boundaries), visible focus rings (`--focus-ring`), reduced-transparency & high-contrast opaque fallbacks, non-color status icons, screen-reader labels, `>= 44px` Web coarse-pointer targets (`>= 36px` compact shared controls), and `>= 48 dp` mobile hit targets are verified in CI.
5. **Cross-Platform Alignment, Not Identical Clones**: Web desktop (`apps/web`) serves Staff Admin and POS workflows with structured hairline ledgers, keyboard command palettes (`Cmd/Ctrl + K`), and native `<dialog>` top layers; Mobile (`apps/mobile`) serves Customers exclusively (`ADR-0013`) with Material 3 touch sheets, thumb-zone navigation, and adaptive tablet rails—under one shared token vocabulary.
6. **Dual-Script Typography (`Inter` + `Noto Sans Myanmar`) & Operational Precision**: Latin text renders in **`Inter`** and Myanmar script renders in **`Noto Sans Myanmar`** across both Web and Flutter with mixed-script fallback chains and zero layout shift (`display: "swap"` on Web, bundled OFL static `.ttf` fonts on Flutter). All 15 semantic typography styles align across platforms, all financial and quantity figures apply tabular numerals (`tabular-nums` / `FontFeature.tabularFigures()`) driven strictly by server decimals, and Myanmar headings/body apply relaxed line heights (`1.45` headings / `1.6` body on Web; `1.6` floor on Flutter) so stacked Burmese consonants and diacritics never clip.

---

## 2. Token Architecture & Cross-Platform Generation

To uphold `ADR-0001` (Flutter builds independently of `pnpm` / Turborepo) without duplicating design values or drifting between platforms:

```mermaid
flowchart LR
    Src["packages/design-tokens/src/tokens.ts\n(Canonical v3.4.0 Source)"] -->|"pnpm generate\n(--check in CI)"| Css["packages/design-tokens/generated/tokens.css\n(Imported by apps/web/src/app/globals.css)"]
    Src -->|"pnpm generate\n(--check in CI)"| Dart["apps/mobile/lib/core/theme/app_tokens.g.dart\n(Committed part of app_tokens.dart)"]
    Src -->|"Runtime TS import"| Explorer["/admin/design-system\n(Living Web Explorer v3.4.0 + WCAG Audit)"]
```

- **Web (`apps/web`)**: `tokens.css` emits CSS custom properties for Light, Dark, and `light-dark()` System themes (`--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--accent-teal`, `--status-*`, `--mist-*`, `--elevation-*`, `--space-*`, `--radius-*`, `--motion-*`, `--font-*`, `--type-<role>-*`, `--bp-*`). `apps/web/src/app/layout.tsx` self-hosts `Inter` (`--font-inter`) and `Noto_Sans_Myanmar` (`--font-noto-sans-myanmar`) via `next/font/google`, and `apps/web/src/app/globals.css` chains `--font-sans-ui` and `--font-myanmar-ui`, defines `@theme { --breakpoint-wide: 90rem; }`, maps all 15 `.erp-type-*` classes inside `@layer components`, and separates opaque ledger primitives (`.erp-surface-*`) from bounded Liquid Mist chrome (`.erp-mist-bar`, `.erp-mist-overlay`, `.erp-mist-floating`, `.erp-mist-canvas`) with automatic opaque fallbacks and stacked-modal/popover/toast `<= 2` blur suppression.
- **Mobile (`apps/mobile`)**: `pubspec.yaml` bundles SIL OFL-1.1 static `.ttf` font files for `Inter` and `NotoSansMyanmar` under `assets/fonts/`. `app_tokens.dart` delegates `AppSpacing`, `AppRadius`, `AppBreakpoints`, `AppTouchTarget`, `AppMotion`, `AppPalette`, `AppSemanticColors`, `AppMaterialTokens`, and all 15 `AppTypography` methods to generated constants in `app_tokens.g.dart`, mapped into Material 3 via `AppTheme` (including `highContrastLight` / `highContrastDark`). Wave 3B (`ADR-0021`) applies `AppGlassSurface` (`chrome`, `floating`, `overlay` tiers, `sigma <= 12`), `AppGlassAppBar`, `AppFloatingNavCapsule` (`< 1024dp` floating pill tab bar), and `AppBottomSheetScaffold` with automatic stacked-route blur suppression (`<= 2` active blur layers) while keeping `NavigationRail` (`>= 1024dp`) and all content-layer `AppCard`s 100% solid opaque (`ADR-0011`).

---

## 3. Foundation Swatches, Colors, Materials & Scales

### 3.1 Five Approved Foundation Swatches (`foundationSwatches`)

| Swatch | Name               | Hex       | Role Across Web & Mobile                                                                        |
| :----- | :----------------- | :-------- | :---------------------------------------------------------------------------------------------- |
| 1      | **Royal Indigo**   | `#2D43D6` | Primary CTA buttons, active navigation indicator, Tertiary action ink, Light links & focus ring |
| 2      | **Periwinkle Sky** | `#8AB4FF` | True Dark interactive accent, links, active icons, active navigation ink, and focus ring        |
| 3      | **Ocean Teal**     | `#2A97A6` | Secondary data series, Payment Method Mix progress bars, and supporting brand accents           |
| 4      | **Cool Mist**      | `#DADDE8` | Light-mode crisp hairline borders (`border`) and operational table dividers                     |
| 5      | **Deep Slate**     | `#283347` | Light-mode secondary typography and neutral interactive controls                                |

### 3.2 Semantic Color Tokens (`Light` & `True Dark`)

| Semantic Token    | Light Hex             | True Dark Hex         | Intended Usage                                                |
| :---------------- | :-------------------- | :-------------------- | :------------------------------------------------------------ |
| `canvas`          | `#F8F9FC`             | `#09090B`             | Tier 0 near-black / mist application shell background         |
| `surface`         | `#FFFFFF`             | `#18181B`             | Tier 1 cards, sheets, tables, navigation chrome               |
| `surfaceSubtle`   | `#F2F4F9`             | `#202024`             | Tier 2 recessed inspector panels, search inputs, subtle pills |
| `surfaceElevated` | `#FFFFFF`             | `#252529`             | Tier 3 top-layer modals, popovers, drawers, notifications     |
| `border`          | `#DADDE8`             | `#303036`             | `1px` neutral hairline borders & table dividers               |
| `controlBorder`   | `#6C768D`             | `#6B6B75`             | Interactive input & outline control boundaries (`>= 3:1` UI)  |
| `primary`         | `#2D43D6`             | `#2D43D6`             | Royal Indigo Primary CTA (`onPrimary: #FFFFFF`, `7.28:1` AA)  |
| `accent`          | `#2D43D6`             | `#8AB4FF`             | Active links, selected nav items, interactive icons           |
| `success` / Soft  | `#0F766E` / `#ECFDF5` | `#34D399` / `#0B241E` | Posted, Finalized, Paid, Active status                        |
| `warning` / Soft  | `#8F420A` / `#FEF3C7` | `#FBBF24` / `#2A1C07` | Low Stock, Pending, Partial, Loyalty                          |
| `danger` / Soft   | `#B91C1C` / `#FEF2F2` | `#FCA5A5` / `#2C1216` | Overdue, Voided, Destructive CTA, Blocking errors             |
| `textPrimary`     | `#0D1B31`             | `#FAFAFA`             | Headings, ledger totals, primary body copy                    |
| `textSecondary`   | `#283347`             | `#C4C4CC`             | Subtitles, table headers, field labels                        |
| `textMuted`       | `#58637A`             | `#9A9AA4`             | Timestamps, secondary metadata, placeholder hints             |

#### 3.2.1 Neutral-First, Indigo-Led Color Usage Governance

All five foundation swatches (`#2D43D6`, `#8AB4FF`, `#2A97A6`, `#DADDE8`, `#283347`) remain canonical brand DNA, but they are **not** mandatory decorative accents on every screen. UI components follow a **Neutral-First, Indigo-Led** priority order (using an approximate **~85% neutral / 10% brand interaction / 3% supporting data / 2% operational status** visual-area balance as a design guideline—never making screens monochrome):

1. **Neutral Surfaces & Typography (~85%)**: Default cards, POS product tiles, KPI figures, table cells, form inputs, unselected chips, inactive navigation, and static labels use neutral semantic tokens (`--bg-surface`, `--text-primary`, `--text-secondary`, `--border-subtle`). Establish hierarchy with typography and spacing first.
2. **Royal Indigo (`#2D43D6`)**: Reserved for primary CTAs, primary brand actions, compact selected counters (e.g., POS `×2` badge), and brand marks. Never apply permanent bright blue borders to unselected cards or tint every icon.
3. **Periwinkle Sky (`#8AB4FF` True Dark / `#2D43D6` Light)**: Reserved for interactive links (e.g., Invoice `#` links), keyboard focus rings (`--focus-ring`), active navigation icons/labels, and selected True Dark `.erp-chip` states (`#161D31` fill / `#8AB4FF` ink / `#2D3D66` border — avoiding blinding bright white pills in Dark Mode while keeping Light Mode unchanged). Never apply to non-interactive headings, subtitles, or static financial totals.
4. **Ocean Teal (`#2A97A6` / `--accent-teal`)**: Reserved for secondary meaningful chart series (e.g., Collected Receipts paired with Net Sales, Quantity vs. Revenue) and defined supporting metrics. Never use Teal as a second general-purpose CTA or duplicate the green semantic success palette.
5. **Cool Mist & Deep Slate**: Preserve their Light Mode roles (`border` / `textSecondary`); never introduce blue-grey Cool Mist or Deep Slate tints as arbitrary True Dark accents.
6. **Semantic Status Registry (`Success`, `Warning`, `Danger`, `Info`, `Neutral`)**: Preserved unchanged for genuine operational states (Low Stock, Out of Stock, Overdue AR, Balance Due, Voided, Finalized, Posted). `StatusBadge` / `AppStatusBadge` use **A2 Neutral-First Precision** (sleek neutral pill surface + `1px` hairline + crisp primary label + Apple-style solid filled semantic micro-glyph carrying `--status-*-fg`), and `Alert` / `AppErrorBanner` pair a whisper-tinted surface (`4.5%` Light / `7%` Dark) + quiet semantic hairline border + soft `28px` squircle icon well + filled micro-glyph + neutral primary/secondary prose—eliminating candy-pastel noise and clipped corner stripes while preserving `>= 15:1` AAA text contrast and unmistakable icon + color recognition.

### 3.3 Liquid Mist Material Layers (`ADR-0011`)

Operational data surfaces (`Card`, `.responsive-table`, POS tiles/totals, inputs, receipts, banners, `AppCard` list items, `SlideOverDrawer` sticky footers) are **ALWAYS 100% opaque**. Translucent Liquid Mist materials are limited to **at most 2 active blur regions per viewport** with **zero animation on `backdrop-filter`**, `-webkit-backdrop-filter` ordered before unprefixed `backdrop-filter`, and automatic opaque fallbacks:

| Material Layer | Light Base / Alpha | True Dark Base / Alpha | Web Blur (`<= 16px`) | Flutter Sigma (`<= 14`) | Specular Rim (L / D)            | Worst-Case Composited AA                |
| :------------- | :----------------- | :--------------------- | :------------------- | :---------------------- | :------------------------------ | :-------------------------------------- |
| `chrome`       | `#FFFFFF` @ `0.86` | `#141417` @ `0.90`     | `12px`               | `10`                    | `#FFFFFF@0.92` / `#FAFAFA@0.08` | `>= 4.52:1` (Light), `>= 5.06:1` (Dark) |
| `floating`     | `#FFFFFF` @ `0.88` | `#18181B` @ `0.92`     | `10px`               | `10`                    | `#FFFFFF@0.95` / `#FAFAFA@0.10` | `>= 4.73:1` (Light), `>= 5.13:1` (Dark) |
| `overlay`      | `#FFFFFF` @ `0.92` | `#1F1F24` @ `0.94`     | `16px`               | `12`                    | `#FFFFFF@0.95` / `#FAFAFA@0.10` | `>= 5.15:1` (Light), `>= 4.98:1` (Dark) |
| `scrim`        | `#0D1B31` @ `0.45` | `#09090B` @ `0.68`     | `4px`                | N/A (barrier tint)      | —                               | Modal backdrop scrim                    |

**Stacked Overlay Blur Budget Enforcement (`v3.3.0`)**: On Web, `globals.css` suppresses outer `.erp-mist-bar::before`, `.erp-mist-floating`, `[data-erp-popover][popover="auto"]`, and `.erp-toast-card` blurs whenever a `dialog:modal[open]` is active, suppresses toast blur behind open popovers and sibling toasts, and suppresses inner drawer/modal `.erp-mist-bar::before` + underlying `::backdrop` blur when two or more top-layer modals stack (`<= 2` active blur regions preserved across all flows). `ErpShell` also prevents `Cmd/Ctrl+K` from opening `CommandPalette` over an already-open modal dialog.

### 3.4 Spatial, Radius, Motion, Breakpoints & 15-Role Typography Scale

- **Spacing (4 px Grid)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32`.
- **Global Rounded Geometry Radii**: Zero sharp square corners; canonical 8-step scale `xs = 6px` (`--radius-xs`), `sm = 10px` (`--radius-sm` / Web controls), `md = 14px` (`--radius-md` / textarea & mobile inputs), `lg = 18px` (`--radius-lg` / cards, tables, menus, toasts), `xl = 24px` (`--radius-xl` / dialogs & exposed drawer edge), `2xl = 28px` (`--radius-2xl` / bottom sheet top corners), `pill = 9999px`, `circle = 50%`. See [`TOKENS.md`](./TOKENS.md) and [`COMPONENTS.md`](./COMPONENTS.md).
- **Calm & Quick Motion ([`MOTION.md`](./MOTION.md))**: 7 canonical duration tokens (`instant = 0ms`, `micro = 120ms`, `fast = 160ms`, `feedback = 180ms`, `normal = 200ms`, `moderate = 240ms`, `page = 260ms`; compatibility alias `slow = 240ms`), 4 consolidated easing curves (`--ease-standard`, `--ease-enter`, `--ease-exit`, `--ease-linear`), plus Liquid Glass v3.4 interaction timings: **Quick** popup tempo (`--lg-popup-open: 230ms`, `--lg-popup-close: 185ms`) for `GlassSelect`, `GlassDropdownMenu`, and `GlassMenu`, silky `420ms` segmented lens glide (`--lg-seg-duration`), and snappy `120ms` switches & button presses — all collapsing to `0ms` under `prefers-reduced-motion: reduce` with zero animated blur.
- **5-Tier Responsive Breakpoints (`breakpoints` / `breakpointTiers`)**:
  - **Phone (`xs`)**: `< 640px` (`0–639px`) — single-column forms, bottom sheets, stacked worklist cards.
  - **Large Phone (`sm`)**: `640–767px` (`breakpoints.sm = 640`) — 2-column compact cards, inline toolbar filters, landscape phone views.
  - **Tablet (`md`)**: `768–1023px` (`breakpoints.md = 768`) — tablet POS portrait two-pane split (`>= 768×600`), centered `maxWidth: 840` Customer Portal framing on Flutter, 3-column KPIs.
  - **Desktop (`lg` / `xl`)**: `1024–1439px` (`breakpoints.lg = 1024`, `breakpoints.xl = 1280`) — collapsible sidebar (`DRAWER`) or `TOP_MENU`, side-by-side POS cart, inline utility bar badges (`>= 1280px`), Flutter `NavigationRail` (`>= 1024dp`).
  - **Wide Desktop (`wide`)**: `1440px+` (`breakpoints.wide = 1440`, Tailwind `@theme --breakpoint-wide: 90rem`) — 6-column Dashboard KPI strip (`wide:grid-cols-6`), expanded `Quick Search ⌘K`, full-density multi-pane registers.
- **15 Semantic Typography Roles (`Inter` + `Noto Sans Myanmar`)**: `displayHero` (`24/30`, w700, `-0.5`, tabular), `pageTitle` (`20/26`, w600, `-0.3`), `sectionTitle` (`15/20`, w600, `-0.1`), `subsectionTitle` (`14/20`, w600, `-0.05`), `bodyLarge` (`15/22`, w400, `0`), `body` (`13.5/18`, w400, `0`), `bodyStrong` (`13.5/18`, w600, `0`, tabular), `label` (`12/16`, w600, `0.15`), `caption` (`12/16`, w400, `0.05`, tabular), `helperText` (`12/17`, w400, `0.05`), `financialAmount` (`16/22`, w700, `-0.2`, tabular), `tableHeader` (`12/16`, w600, `0.2`), `tableCell` (`13/18`, w400, `0`, tabular), `navigationLabel` (`13/17`, w500, `0.05`), and `buttonLabel` (`13/18`, w600, `0.05`) — emitted in `rem` on Web for `200%` root font-size scaling, with `letter-spacing` normalized to `0` (`normal`) on all Myanmar text across Web and Flutter, and a `16/22` (`1rem`) sticky `AdminUtilityBar` workspace `<h1>`. See [`TOKENS.md`](./TOKENS.md) for the complete cross-platform token specification and Flutter `myanmarLineHeight` floor note.

---

## 4. Shared Component Decision Matrix

Consult the interactive catalog at **`/admin/design-system`** (Staff Admin Web) or these canonical contracts before introducing any new UI element:

| Component           | Web Primitive (`apps/web`)                                                                | Mobile Primitive (`apps/mobile`)                                                           | Use When                                                                                                                             | Avoid When                                                                    |
| :------------------ | :---------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------- | :----------------------------------------------------------------------------------------------------------------------------------- | :---------------------------------------------------------------------------- |
| **Button**          | `Button` (`default`, `outline`, `tertiary`, `secondary`, `ghost`, `destructive`)          | `AppButton` (`primary`, `secondary`, `tertiary`, `destructive`, `ghost`)                   | Single primary action per section; secondary bordered & `accentSoft` tertiary capsule actions; destructive void/delete confirmations | Two primary buttons competing side by side or non-button `<div onClick>`      |
| **Card**            | `Card` (`surface`, `metric`, `worklist`, `form`, `inspector`, `warning`)                  | `AppCard`                                                                                  | Distinct operational sections matching semantic variant                                                                              | Identical generic card grids or decorative rainbow `border-t-2` stripes       |
| **StatusBadge**     | `StatusBadge`                                                                             | `AppStatusBadge`                                                                           | Discrete document/stock/workspace states paired with icons                                                                           | Interactive filter buttons or color-only badges                               |
| **Alert / Banner**  | `Alert` (`default`, `success`, `warning`, `destructive`)                                  | `AppErrorBanner`                                                                           | Inline recoverable validation, permission, or stock blocks                                                                           | Hiding critical financial/stock rejections inside auto-dismissing toasts      |
| **Search Input**    | `SearchInput` (`--radius-search` = `9999px`)                                              | `AppSearchField` (`StadiumBorder`, runtime `EN<->MY` + localized clear)                    | Capsule catalog/ledger search with aligned search icon and circular clear button                                                     | Ad-hoc text boxes without clear button or semantics                           |
| **Input & Label**   | `Input` (`10px`), `Textarea` (`14px`), `Select` (`10px`) + `Label` + `FieldAccessibility` | `AppTextField` (`14dp`, runtime `EN<->MY` + `errorBuilder`)                                | Accessible form capture paired with explicit labels, `helperText`, and `errorText`                                                   | Placeholder-only fields, raw inputs, or card-per-field wrapping               |
| **Modal / Sheet**   | `ModalDialog` (`24px`), `SlideOverDrawer` (`24px` + opaque footer + MY `py-1` title)      | `AppBottomSheetScaffold` (`28dp` top)                                                      | Focused confirmations, detail inspection, mobile thumb sheets                                                                        | Nested dialogs without blur suppression or missing Escape/focus trapping      |
| **Header / Chrome** | `PageHeader` (`<1280px` inline badge + metadata rendering) + `AdminUtilityBar` (`<h1>`)   | `AppGlassAppBar` + `AppFloatingNavCapsule` (`< 1024dp`) / `NavigationRail` (`>= 1024dp`)   | Establishing route context, visible currency/status badges at all widths, and top-level safe actions                                 | Uppercase bright eyebrows above headings or hiding `<1280px` badges           |
| **EmptyState**      | `EmptyState`                                                                              | `AppEmptyState`                                                                            | Filtered 0-row or unpopulated screens with recovery CTA                                                                              | Blank containers or terse `"No items"` text                                   |
| **Tabular Ledger**  | `ResponsiveTableWrapper` (`mode="scroll" \| "stack"`, `stackBelow="md" \| "lg"`)          | `AppKeyValueRow` + `AppMoneyText` + `AppMetricTile` (`financialAmount`)                    | Tabular MMK/quantity figures (`Inter` + `tabular-nums`) and responsive worklist stacking                                             | Proportional numerals, monetary `font-mono`, or floating-point rounding       |
| **Select & Checks** | `Select`, `Checkbox` (`6px`), `Radio` (`50%`, `data-invalid`), `Switch` (`pill`)          | `DropdownButtonFormField`, `Checkbox`, `ChoiceChip` / `FilterChip` (`accentSoft`/`accent`) | Brand-consistent dropdowns & boolean filter/permission toggles                                                                       | Raw unstyled `<select>`, low-contrast chips, or sharp square checkboxes       |
| **Liquid Mist**     | `.erp-mist-bar`, `.erp-mist-overlay`, `.erp-mist-floating`, `.erp-mist-canvas`            | `AppGlassSurface`, `AppGlassAppBar`, `AppFloatingNavCapsule`, `AppBottomSheetScaffold`     | Floating utility header, `[popover]`, Command Palette, SlideOverDrawer header, Toast, mobile floating nav capsule & modal sheets     | Data tables, POS product cards, totals panels, scrollable lists, print sheets |

---

## 5. Governance, Contribution & Outcome Metrics

### Changing or Adding a Token / Component

1. **Propose & Justify**: Confirm no existing semantic token or variant (`componentSpecs`) covers the user task. Never invent ad-hoc Tailwind palette overrides (`blue-*`, `slate-*`, `emerald-*`, `amber-*`, `rose-*`) or arbitrary `text-[...px]` font sizes inside pages or feature widgets.
2. **Edit Source**: Update [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts).
3. **Generate, Build & Sync**: Run:
   ```bash
   pnpm --filter @retail-erp/design-tokens generate
   pnpm --filter @retail-erp/design-tokens build
   pnpm --filter @retail-erp/design-tokens check:sync
   ```
4. **Verify Quality Gates**:
   - **Tokens**: `pnpm --filter @retail-erp/design-tokens typecheck lint test`
   - **Web**: `pnpm --filter @retail-erp/web i18n:check typecheck lint test`, `pnpm run format:check`, production build (`pnpm --filter @retail-erp/web exec next build --webpack` when Turbopack hits macOS sandbox PostCSS IPC limits, or `next build` in unrestricted CI), and Playwright (`NO_PROXY=localhost,127.0.0.1 pnpm --filter @retail-erp/web exec playwright test e2e/v33-*.spec.ts --workers=1`)
   - **Mobile**: `cd apps/mobile && dart format --output=none --set-exit-if-changed lib test && flutter analyze --no-pub && flutter test --no-pub`
   - **Visual Inspection**: Verify `/admin/design-system` and primary screens across Light/Dark × EN/MY and all 5 responsive tiers (`390×844`..`1920×1080`) plus Flutter goldens (`apps/mobile/test/golden/goldens/`).
5. **Measure Outcomes (Not Outputs)**: Track zero custom hex/palette leaks, zero arbitrary `text-[...px]` font sizes, zero contrast/a11y regressions, zero `check:sync` drift failures, zero horizontal overflow across all 24 Web routes, and consistent cross-platform UX across Staff Admin Web and Customer Mobile.

### Independent Apple HIG Review (`ADR-0020`)

Major UI work and UI reviews may cite Apple's Human Interface Guidelines through the vendored, read-only Apple Design Skill, using the protocol, review modes, and conflict register in [`.agents/skills/liquid-mist-design-review/`](../../.agents/skills/liquid-mist-design-review/SKILL.md). HIG findings are **advisory**: this document, `TOKENS.md`, `COMPONENTS.md`, and the Liquid Mist ADRs remain canonical. A HIG-derived change to any token or component enters through steps 1–5 above as an explicit proposal, only when backed by a demonstrated accessibility, usability, security, or platform-compliance issue.

---

## 6. Anti-Slop, Global Rounded Geometry & Scoped Material Review Gate

- **Mandatory Global Rounded Geometry**: Enforce `xs (6px)` through `2xl (28px)`, `pill (9999px)`, and `circle (50%)` via `--radius-*` and `AppRadius.*` — reject sharp `0px` square-cornered controls, card-per-field wrapping, and table-cell pill bloat.

Before merging any UI PR across Web or Mobile:

- [ ] All colors come from semantic tokens (`--*` on Web, `context.appColors` on Mobile)—zero hardcoded `blue-*`, `slate-*`, `rose-*`, `amber-*`, or `emerald-*` utilities.
- [ ] All typography uses the 15 semantic roles (`.erp-type-*` on Web, `AppTypography.*` on Flutter) with `Inter` + `Noto Sans Myanmar`, zero arbitrary `text-[...px]` literals, and zero `uppercase` transforms on eyebrows or Myanmar copy.
- [ ] Operational data surfaces (`Card`, tables, POS tiles/totals, inputs, receipts, banners, `SlideOverDrawer` footers) are **100% opaque**; Liquid Mist (`-webkit-backdrop-filter` + `backdrop-filter` / `BackdropFilter`) stays `<= 2` active blur regions/viewport (including stacked modals, popovers, and toasts), Web `<= 16px`, Flutter `sigma <= 14`, with zero animated blurs.
- [ ] Reduced-transparency, high-contrast, `forced-colors: active`, and `@media print` fallbacks degrade all translucent surfaces cleanly to opaque solids.
- [ ] All transitions use canonical Liquid Mist motion tokens (`--motion-*` / `--ease-*` on Web, `AppMotion.*` on Flutter), animate only compositor-safe properties (`transform`, `opacity`, lightweight color/border), never animate `backdrop-filter` or `width`/`box-shadow`, and collapse cleanly under Reduced Motion ([`MOTION.md`](./MOTION.md)).
- [ ] Status color appears only where real operational attention or exception state exists (e.g., overdue AR, low stock, voided/error state), paired with icon + text.
- [ ] Neutral-First Color Governance holds: no decorative blue outlines on unselected cards, no bright white selected chips in True Dark, no multicolor decorative KPI icons, interactive links (e.g., Invoice `#`) use `--accent-interactive`, and trend charts use Primary (`--accent-interactive`) + Secondary Ocean Teal (`--accent-teal`) + Supporting Neutral (`--text-muted`).
- [ ] Every changed screen handles Loading, Empty, Partial, Permission Denied, Error/Retry, and Success.
- [ ] Myanmar text renders at `1.45` (headings) / `1.6` (body/controls; `1.6` floor on Flutter) without clipped stacked diacritics; monetary/quantity figures use `tabular-nums` / `FontFeature.tabularFigures()` (never `font-mono` for MMK/quantities).
- [ ] Zero horizontal overflow across `390×844`..`1920×1080` on all 24 Web routes and `2.0x` mobile font scale across `320×568`..`1024×768` on Flutter.

---

## 7. Completed `v3.4.0` Liquid Glass & `v3.3.0` Migration Summary

- **Liquid Glass `v3.4.0` Optical Upgrade**: Introduces a zero-dependency shared single-context WebGL2 refractive lens engine (`apps/web/src/components/liquid-glass/`) across Layer B glass controls (`Button` `default`/`glass`/`destructive`/`floating*`, `GlassActionButton`, `SegmentedControl` silky `420ms` traveling lens, `ToastProvider`, `TopMenuBar` & `AdminUtilityBar` popovers, `CommandPalette`, and POS floating bottom checkout capsule), snappy `120ms` `Switch` transitions, pill-harmonized `FilterDropdown` & `SearchInput`, minimal contact shadows (`<= 12px`) with razor-thin `1.3px` diamond specular rims across Web & Flutter `AppGlassSurface` / `AppFloatingNavCapsule`, and automatic opaque fallbacks (`prefers-reduced-transparency`, `prefers-contrast: more`, `forced-colors`, print, and non-WebGL2)—while keeping all Layer A operational cards, ledgers, inputs, and receipts 100% solid opaque (`ADR-0011`).

- **Web (`apps/web`)**: All 24 Web routes (Landing `/`, Auth `/login*`, Counter `/counter`, and 19 `/admin/*` workspaces), shared primitives (`ui/*`, `erp-ui/*`, `erp-shell/*`), `BarcodeScannerModal` (semantic status tokens + shared `<Checkbox />`), print dialogs, and `/admin/design-system` Explorer are migrated to `v3.3.0`. Legacy hardcoded Tailwind color leaks (`emerald-*`, `amber-*`), raw drawer `<table>` markup (`audit-logs`), `<1280px` hidden `PageHeader` badges, and arbitrary font sizes (`498 -> 0`) are resolved.
- **Customer-Only Flutter App (`apps/mobile`)**: Per `ADR-0013` and `ADR-0021`, `apps/mobile` serves Customers exclusively (`SplashScreen`, `LoginScreen`, `PortalShellScreen`, `PortalOverviewScreen`, `PortalInvoicesScreen`/`Detail`, `PortalReceiptsScreen`/`Detail`, `PortalLoyaltyScreen`, `PreferencesSheet`, `DiagnosticsSheet`). All 9 screens/views + 2 sheets and all shared widgets use `Inter` + `NotoSansMyanmar`, the 15 `AppTypography` roles, `AppBreakpoints`, flat hairline `100% opaque` `AppCard` ledgers, and Wave 3B bounded Liquid Glass functional chrome (`AppGlassAppBar` + `AppFloatingNavCapsule`, `<= 2` active blur regions with stacked-modal suppression).
- **ADR Validity (`ADR-0010`, `ADR-0011`, `ADR-0013`)**: `v3.3.0` requires **no rewrites** to `ADR-0010`, `ADR-0011`, or `ADR-0013`:
  - `ADR-0010` defines the canonical `@retail-erp/design-tokens` single-source pipeline (`tokens.ts` -> `tokens.css` & `app_tokens.g.dart`), 5 foundation swatches, and WCAG/sync gates; `v3.3.0` expands `tokens.ts` within that exact pipeline.
  - `ADR-0011` defines the two-layer Liquid Mist material contract (`<= 2` blur regions, `<= 16px` / `sigma <= 14`, opaque operational surfaces, accessibility fallbacks, Wave 3A mobile scoping, and 8-step rounded geometry); `v3.3.0` strengthens compliance via `-webkit-backdrop-filter` ordering and stacked-modal/popover/toast blur suppression.
  - `ADR-0013` mandates customer-only Flutter mobile and Domain-Code Staff Web auth; `v3.3.0` strictly preserves those boundaries.

---

## 8. Evolution from `v3.1` & `v3.2` to `v3.3.0` (`ADR-0016`, `ADR-0019`)

- **`v3.1` (`ADR-0016`)**: Introduced quiet hairline containers (`--border-subtle`), fill-first subtle surfaces, restrained Royal Indigo (neutral `SegmentedControl`, inverted selected `.erp-chip`, borderless active `.erp-tab`), unified Dashboard KPI strip, and `pageTitle` (`20/26 w600 -0.3`).
- **`v3.2` (`ADR-0019`)**: Added self-hosted `Noto_Sans_Myanmar` on Web, zero-literal `i18n:check`, `my-MM-u-nu-latn` date formatting, `.erp-metric-value` wrapping, Dashboard decision hierarchy, and tablet-first two-pane POS (`>= 768×600`) with compact 2-step Active Cart.
- **`v3.3.0` (Premium Human Experience)**: Unifies both platforms around **`Inter` + `Noto Sans Myanmar`**, expands `tokens.ts` to all **15 semantic typography roles** and the **5-tier breakpoint scale (`<640`, `640–767`, `768–1023`, `1024–1439`, `1440+` `wide:`)**, resolves `PageHeader` `<1280px` badge visibility and `ChoiceChip` WCAG AA contrast, adds `ResponsiveTableWrapper` `stackBelow="lg"` and `FieldAccessibility`, enforces stacked-overlay `<= 2` blur caps + Myanmar heading clearance, and aligns every Web route and Flutter Customer Portal screen to one verified cross-platform standard.
