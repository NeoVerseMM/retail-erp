# Retail ERP SaaS — Unified Cross-Platform Design System (`v2.1.0`)

> **"Crisp Cool Mist surfaces paired with Royal Indigo, Periwinkle Sky, Ocean Teal, and Deep Slate—uniting daylight-legible retail ledgers across Web ERP and Flutter Mobile."**

This document is the canonical specification for **Retail ERP SaaS** across **Staff Admin Web Portal (`apps/web`)** and **Customer Portal & Staff Mobile (`apps/mobile`)**, backed programmatically by [`packages/design-tokens`](../../packages/design-tokens/package.json) and enforced by [`ADR-0010`](../adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md).

---

## 1. Core Principles (Why Every Decision Exists)

1. **Crisp Mist & Royal Indigo Hierarchy**: Shop counters operate in bright daylight and long shifts. Crisp light mist surfaces (`#F8F9FC` / `#FFFFFF`), 3-tier dark slate surfaces (`#0E131F` < `#151C2C` < `#1E273B`), hairline `#DADDE8` / `#283347` borders, Royal Indigo (`#2D43D6`) primary actions, and Deep Slate (`#283347`) typography keep attention on transactions—not decorative glass blurs, mesh gradients, neon glows, or rainbow KPI stripes.
2. **Consistency Creates Trust**: Shop owners, cashiers, and contractors handle real MMK money, stock counts, and customer credit. Predictable status badges, clear `Primary` / `Secondary` / `Tertiary` button emphasis, and tabular numerals prevent operator errors.
3. **Foundations First (Not Ad-Hoc Components)**: Every visual change begins at the 5 approved foundation swatches and semantic tokens in [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts) before entering Web or Mobile primitives.
4. **Accessible by Construction**: WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI boundaries), visible focus rings (`--focus-ring`), non-color status icons, screen-reader labels, and `>= 48 dp` mobile hit targets are verified in CI.
5. **Cross-Platform Alignment, Not Identical Clones**: Web desktop uses solid hairline ledgers, keyboard command palettes (`Cmd/Ctrl + K`), and native `<dialog>` top layers; Mobile uses Material 3 touch sheets, thumb-zone navigation, and offline-tolerant POS queues—under one shared token vocabulary.
6. **Operational Precision & Myanmar Script Clarity**: All financial and quantity numbers apply tabular numerals (`tabular-nums` / `FontFeature.tabularFigures()`) driven strictly by server decimals; Myanmar (`MY`) views and bilingual cells enforce `line-height: 1.6` so stacked Burmese consonants and diacritics never clip.

---

## 2. Token Architecture & Cross-Platform Generation

To uphold `ADR-0001` (Flutter builds independently of `pnpm` / Turborepo) without duplicating design values or drifting between platforms:

```mermaid
flowchart LR
    Src["packages/design-tokens/src/tokens.ts\n(Canonical v2.1.0 Source)"] -->|"pnpm generate\n(--check in CI)"| Css["packages/design-tokens/generated/tokens.css\n(Imported by apps/web/src/app/globals.css)"]
    Src -->|"pnpm generate\n(--check in CI)"| Dart["apps/mobile/lib/core/theme/app_tokens.g.dart\n(Committed part of app_tokens.dart)"]
    Src -->|"Runtime TS import"| Explorer["/admin/design-system\n(Living Web Explorer + WCAG Audit)"]
```

- **Web (`apps/web`)**: `tokens.css` emits CSS custom properties for Light, Dark, and `light-dark()` System themes (`--bg-*`, `--text-*`, `--border-*`, `--accent-*`, `--accent-teal`, `--status-*`, `--space-*`, `--radius-*`, `--motion-*`, `--font-*`). `apps/web/src/app/globals.css` layers crisp solid surfaces (`.erp-surface-*` and `.erp-glass-*` aliases with zero `backdrop-filter` blur), subtle physical elevation (`--elevation-card`, `--elevation-overlay`), print styling, `prefers-contrast: more`, and `forced-colors: active` cleanly over those tokens.
- **Mobile (`apps/mobile`)**: `app_tokens.dart` delegates `AppSpacing`, `AppRadius`, `AppTouchTarget`, `AppMotion`, `AppPalette`, and `AppTypography.myanmarLineHeight` to generated constants in `app_tokens.g.dart`, mapped into Material 3 via `AppSemanticColors` and `AppTheme`.

---

## 3. Foundation Swatches & Scales

### 3.1 Five Approved Foundation Swatches (`foundationSwatches`)

| Swatch | Name               | Hex       | Role Across Web & Mobile                                                                        |
| :----- | :----------------- | :-------- | :---------------------------------------------------------------------------------------------- |
| 1      | **Royal Indigo**   | `#2D43D6` | Primary CTA buttons, active navigation indicator, Tertiary action ink, Light links & focus ring |
| 2      | **Periwinkle Sky** | `#6898F9` | Dark-mode interactive accent, links, active icons, and focus ring                               |
| 3      | **Ocean Teal**     | `#2A97A6` | Secondary data series, Payment Method Mix progress bars, and supporting brand accents           |
| 4      | **Cool Mist**      | `#DADDE8` | Crisp Light hairline borders (`border`), table dividers, and Dark secondary ink                 |
| 5      | **Deep Slate**     | `#283347` | Light secondary typography, neutral controls, and Dark hairline borders (`border`)              |

### 3.2 Semantic Color Tokens (`Light` & `Dark`)

| Semantic Token    | Light Hex             | Dark Hex              | Intended Usage                                                |
| :---------------- | :-------------------- | :-------------------- | :------------------------------------------------------------ |
| `canvas`          | `#F8F9FC`             | `#0E131F`             | Tier 0 application shell background                           |
| `surface`         | `#FFFFFF`             | `#151C2C`             | Tier 1 cards, sheets, tables, navigation chrome               |
| `surfaceSubtle`   | `#F2F4F9`             | `#1E273B`             | Tier 2 recessed inspector panels, search inputs, subtle pills |
| `surfaceElevated` | `#FFFFFF`             | `#192133`             | Top-layer modals, popovers, drawers, notifications            |
| `border`          | `#DADDE8`             | `#283347`             | `1px` hairline borders & table dividers                       |
| `controlBorder`   | `#6C768D`             | `#6F7C96`             | Interactive input & outline control boundaries (`>= 3:1` UI)  |
| `primary`         | `#2D43D6`             | `#2D43D6`             | Royal Indigo Primary CTA (`onPrimary: #FFFFFF`, `7.28:1` AA)  |
| `accent`          | `#2D43D6`             | `#6898F9`             | Active links, selected nav items, interactive icons           |
| `success` / Soft  | `#0F766E` / `#ECFDF5` | `#34D399` / `#092E26` | Posted, Finalized, Paid, Active, Live status                  |
| `warning` / Soft  | `#8F420A` / `#FEF3C7` | `#FBBF24` / `#312008` | Low Stock, Pending, Partial, Demo, Loyalty                    |
| `danger` / Soft   | `#B91C1C` / `#FEF2F2` | `#FCA5A5` / `#351319` | Overdue, Voided, Destructive CTA, Blocking errors             |
| `textPrimary`     | `#0D1B31`             | `#F4F6FB`             | Headings, ledger totals, primary body copy                    |
| `textSecondary`   | `#283347`             | `#DADDE8`             | Subtitles, table headers, field labels                        |
| `textMuted`       | `#58637A`             | `#95A0B8`             | Timestamps, secondary metadata, placeholder hints             |

### 3.3 Spatial, Radius, Motion & Typography Rules

- **Spacing (4 px Grid)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32`.
- **Tight Architectural Radii**: `controlWeb = 6 px`, `metricIcon = 8`, `control = 8`, `card = 10`, `sheet = 16`, `badge = 999` (pill).
- **Calm Motion**: `fast = 120 ms`, `normal = 160 ms`, `slow = 220 ms` (`cubic-bezier(0.2, 0, 0, 1)`), respecting `prefers-reduced-motion: reduce`; no bouncy `active:scale` button toys.
- **Typography Scale**: `displayHero` (`24/30`, w700), `pageTitle` (`18/23`, w700), `sectionTitle` (`15/20`, w600), `bodyStrong` (`13.5/18`, w600), `body` (`13.5/18`, w400), `label` (`11.5/15`, w600), `caption` (`11.5/15`, w400), with **`1.6` Myanmar line height**.

---

## 4. Shared Component Decision Matrix

Consult the interactive catalog at **`/admin/design-system`** (Staff Admin Web) or these canonical contracts before introducing any new UI element:

| Component           | Web Primitive (`apps/web`)                                                       | Mobile Primitive (`apps/mobile`)         | Use When                                                                                                             | Avoid When                                                               |
| :------------------ | :------------------------------------------------------------------------------- | :--------------------------------------- | :------------------------------------------------------------------------------------------------------------------- | :----------------------------------------------------------------------- |
| **Button**          | `Button` (`default`, `outline`, `tertiary`, `secondary`, `ghost`, `destructive`) | `AppButton`                              | Single primary action per section; secondary bordered & tertiary link actions; destructive void/delete confirmations | Two primary buttons competing side by side or non-button `<div onClick>` |
| **Card**            | `Card` (`metric`, `worklist`, `form`, `inspector`, `warning`)                    | `AppCard`                                | Distinct operational sections matching semantic variant                                                              | Identical generic card grids or decorative rainbow `border-t-2` stripes  |
| **StatusBadge**     | `StatusBadge`                                                                    | `AppStatusBadge`                         | Discrete document/stock/workspace states paired with icons                                                           | Interactive filter buttons or color-only badges                          |
| **Alert / Banner**  | `Alert` (`default`, `success`, `warning`, `destructive`)                         | `AppErrorBanner`, `AppOfflineSyncBanner` | Inline recoverable validation, permission, or stock blocks                                                           | Hiding critical financial/stock rejections inside auto-dismissing toasts |
| **Input & Label**   | `Input` + `Label`                                                                | `AppTextField`                           | Accessible form capture paired with explicit labels                                                                  | Placeholder-only fields or unstyled raw inputs                           |
| **Modal / Sheet**   | `ModalDialog`, `SlideOverDrawer`                                                 | `AppSheetDragHandle` + bottom sheets     | Focused confirmations, detail inspection, mobile thumb sheets                                                        | Nested dialogs or missing Escape/focus trapping                          |
| **Header / Chrome** | `PageHeader`                                                                     | `AppBar`, `AppSectionHeader`             | Establishing route context and top actions (`<h1>`)                                                                  | Uppercase bright eyebrows above headings or filter forms inside headers  |
| **EmptyState**      | `EmptyState`                                                                     | `AppEmptyState`                          | Filtered 0-row or unpopulated screens with recovery CTA                                                              | Blank containers or terse `"No items"` text                              |
| **Tabular Ledger**  | `ResponsiveTableWrapper`                                                         | `AppKeyValueRow` + `AppMoneyText`        | Tabular MMK/quantity figures and responsive comparisons                                                              | Floating-point formatting or proportional numerals                       |

---

## 5. Governance, Contribution & Outcome Metrics

### Changing or Adding a Token / Component

1. **Propose & Justify**: Confirm no existing semantic token or variant (`componentSpecs`) covers the user task. Never invent ad-hoc Tailwind palette overrides (`blue-*`, `slate-*`) inside pages or feature widgets.
2. **Edit Source**: Update [`packages/design-tokens/src/tokens.ts`](../../packages/design-tokens/src/tokens.ts).
3. **Generate & Sync**: Run:
   ```bash
   pnpm --filter @retail-erp/design-tokens generate
   pnpm --filter @retail-erp/design-tokens check:sync
   ```
4. **Verify Quality Gates**:
   - Web & Contrast Tests: `pnpm turbo run build typecheck lint test`
   - Mobile & Dart Tests: `dart format --output=none --set-exit-if-changed ...`, `flutter analyze`, `flutter test`
   - Visual Inspection: Verify `/admin/design-system` and affected screens in Light, Dark, EN, and MY at laptop and `390px` mobile widths.
5. **Measure Outcomes (Not Outputs)**: Track zero custom hex/palette leaks, zero contrast/a11y regressions, zero `check:sync` drift failures, and consistent cross-platform UX across Staff Admin Web and Mobile portals.

---

## 6. Anti-Slop Review Gate

Before merging any UI PR across Web or Mobile:

- [ ] All colors come from semantic tokens (`--*` on Web, `context.appColors` on Mobile)—zero hardcoded `blue-*`, `slate-*`, `indigo-*`, or ad-hoc hex overrides.
- [ ] Zero glassmorphism (`backdrop-filter: blur`), radial mesh gradients (`--bg-mesh`), neon box-shadows, `Sparkles` icons, or rainbow KPI card borders.
- [ ] Status color appears only where real operational attention or exception state exists (e.g., overdue AR, low stock, voided/error state), paired with icon + text.
- [ ] Every changed screen handles Loading, Empty, Partial, Permission Denied, Error/Retry, and Success (plus Mobile Offline Sync where applicable).
- [ ] Myanmar text renders at `1.6` line height without clipped diacritics; numbers render with `tabular-nums` / `FontFeature.tabularFigures()`.
- [ ] Zero horizontal overflow across `390x844`..`1536x864` and `2.0x` mobile font scale.
