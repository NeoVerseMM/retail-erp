# Retail ERP Mobile — Unified Design System (`DESIGN.md`)

> Mobile platform specification for `apps/mobile` Flutter (iOS and Android), implementing the **Unified Cross-Platform Design System (`v3.0.0` · Liquid Mist Wave 3A)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../../docs/adr/ADR-0011-liquid-mist-v3-materials.md)). Canonical color, material, spacing, radius, motion, and typography tokens are generated from [`packages/design-tokens`](../../packages/design-tokens/package.json) into committed [`lib/core/theme/app_tokens.g.dart`](./lib/core/theme/app_tokens.g.dart) (keeping Flutter independent of Node/`pnpm` per `ADR-0001`).

This specification defines the mandatory visual language, Material 3 design tokens, typography, layout rhythm, accessibility rules, and shared UI component catalog for the entire `apps/mobile` Flutter application (iOS and Android). Every screen in both **Milestone 6B (Customer Portal)** and **Milestone 6A (Staff Mobile POS, Stock, Invoices & Receipts)** must be composed using this design system to ensure a cohesive, trustworthy, fast-scanning experience across the entire app.

---

## 1. Visual Identity & Principles

- **Design Concept**: **Cool Mist & Royal Indigo Ledger + Bounded Liquid Mist (Wave 3A)** — crisp daylight readability at an electronics shop counter, high-contrast `#0D1B31` / `#283347` ledger clarity for invoices and balances, and scoped translucent materials (`ADR-0011`).
- **Scoped Material Contract (`ADR-0011`)**: All scrollable `AppCard` ledger/product rows, form inputs, financial totals, banners, and shell chrome (`NavigationBar` + `AppBar`, deferred from Wave 3B pending hardware benchmarks) remain **100% opaque**. Lightweight `BackdropFilter` blur (`sigma <= 14`, never animated, `<= 2` active blur layers) is strictly scoped in **Wave 3A** to `AppGlassSurface` (`floating` POS cart bar) and `AppBottomSheetScaffold` (modal bottom sheets), degrading automatically to opaque high-contrast surfaces when `MediaQuery.highContrastOf(context)`, `MediaQuery.disableAnimationsOf(context)`, or `AppTheme.highContrast*` is active.
- **Zero Financial Ambiguity**: Monetary totals, unit prices, discounts, quantities, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) and exact backend-provided decimal scale (e.g., `MMK` 0 decimals, `USD` 2 decimals).
- **Accessible by Construction**: Minimum `48 x 48 dp` interactive touch targets, WCAG AA text contrast (`>= 4.5:1` solid and alpha-composited, verified by `textContrastGuideline`), `highContrastTheme` / `highContrastDarkTheme`, explicit semantic labels for screen readers, non-color-only status indicators (icon + text), and layout resilience up to `2.0x` system text scaling.
- **Flat Surface Hierarchy**: `1 dp` `#DADDE8` / `#283347` hairline borders over subtle canvas shifts instead of heavy drop shadows, mirroring the clean architectural discipline of the Staff Admin Web ERP.

### Human-Centered Quality Gate

Every screen serves an identifiable retail task, not a visual trend. A user must be able to identify where they are, what needs attention, and the next safe action at a glance. Use platform-native navigation, task-relevant hierarchy, and shared semantic components; keep operational cards and scrolling lists 100% opaque and never apply unscoped glass, decorative charts, or unverified blurs. Gallery references can inform visual tone only—they never replace usability, accessibility, Myanmar typography, or operational state design.

---

## 2. Color Tokens (Light & Dark Material 3)

> Source of truth: `packages/design-tokens/src/tokens.ts` -> generated into `lib/core/theme/app_tokens.g.dart` (`GeneratedDesignTokens`) and exposed through `AppPalette` & `AppSemanticColors`.

| Token Name | Role | Light Mode (`Cool Mist`) | Dark Mode (`Deep Slate`) |
| :-- | :-- | :-- | :-- |
| `canvas` | Tier 0 Root `Scaffold` background | `#F8F9FC` | `#0E131F` |
| `surface` | Tier 1 Elevated card, nav & sheet background | `#FFFFFF` | `#151C2C` |
| `surfaceSubtle` | Tier 2 Summary band, search bar, metric strip | `#F2F4F9` | `#1E273B` |
| `border` | `1 dp` hairline card & divider border | `#DADDE8` | `#283347` |
| `controlBorder` | Interactive input, chip, dropdown & button border | `#6C768D` | `#6F7C96` |
| `primary` | Royal Indigo primary CTA | `#2D43D6` | `#2D43D6` |
| `onPrimary` | Text/icon on `primary` fill | `#FFFFFF` | `#FFFFFF` |
| `accent` | Interactive links, active nav, selected chips | `#2D43D6` | `#6898F9` (`Periwinkle Sky`) |
| `accentSoft` | Subtle highlight tint for selected states | `#EEF1FF` | `#1A2547` |
| `loyalty` / `warning` | Loyalty points, low-stock warnings, offline banner | `#8F420A` | `#FBBF24` |
| `loyaltySoft` | Warning / Loyalty badge fill | `#FEF3C7` | `#312008` |
| `success` | Paid / Finalized / Restored status | `#0F766E` | `#34D399` |
| `successSoft` | Success badge fill | `#ECFDF5` | `#092E26` |
| `danger` | Overdue, Voided, Destructive CTA, validation error | `#B91C1C` | `#FCA5A5` |
| `onDanger` | Text/icon on `danger` destructive CTA fill | `#FFFFFF` | `#0D1B31` |
| `dangerSoft` | Error banner & destructive badge fill | `#FEF2F2` | `#351319` |
| `textPrimary` | Headings, primary values, ledger numbers | `#0D1B31` | `#F4F6FB` |
| `textSecondary` | Subtitles, field labels, metadata | `#283347` | `#DADDE8` |
| `textMuted` | Captions, timestamps, empty-state hints | `#58637A` | `#95A0B8` |

> Contrast verification: `#FFFFFF` on `#2D43D6` (`7.28:1` AA), `#2D43D6` on `#FFFFFF` (`7.28:1` AA), `#2D43D6` on `#EEF1FF` (`6.47:1` AA), `#6898F9` on `#151C2C` (`6.03:1` AA), `#6898F9` on `#1A2547` (`5.32:1` AA), `#283347` on `#FFFFFF` (`12.69:1` AA), `#DADDE8` on `#151C2C` (`12.55:1` AA), `#95A0B8` on `#1E273B` (`5.68:1` AA), `#8F420A` on `#FEF3C7` (`6.39:1` AA), `#FBBF24` on `#312008` (`9.38:1` AA).

---

## 3. Typography & Numeric Discipline

- **Font Family**: Native platform sans (`Roboto` on Android, `.SF Pro` on iOS) cleanly mapped via Material 3 `TextTheme`, paired with Myanmar Unicode font fallbacks (`Pyidaungsu`, `Noto Sans Myanmar`, `Myanmar Sangam MN`).
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `fontFeatures: [FontFeature.tabularFigures()]` across both English (`EN`) and Myanmar (`MY`) locales.
- **Myanmar Unicode Typography & Bilingual Master Data (`Milestone 7`)**:
  - When active locale is `MY` or rendering bilingual master-data strings (`name` / `nameSecondary`), labels, titles, and body text apply relaxed line height (`height >= 1.55`, standardized at `1.6`) so stacked Burmese consonants, medials, and upper/lower diacritics (`်`, `့`, `ြ`, `ွ`, `ှ`) never clip vertically.
  - Bilingual master data (`Tenant`, `Product`, `Category`, `Unit`, `Customer`, `Branch`) renders primary `name` followed by an optional muted `nameSecondary` line (omitted if empty or identical to `name`), wrapping cleanly up to `2.0x` system text scaling.

| Token | Size / Line Height | Weight | Tracking | Usage |
| :-- | :-- | :-- | :-- | :-- |
| `displayHero` | `24 / 30 sp` | `w700` | `-0.5` | KPI hero balance (`125,000 MMK`) |
| `pageTitle` | `18 / 23 sp` | `w700` | `-0.25` | App bar & screen titles |
| `sectionTitle` | `15 / 20 sp` | `w600` | `-0.1` | Card titles & `AppSectionHeader` |
| `bodyStrong` | `13.5 / 18 sp` | `w600` | `0` | Row titles, invoice `#`, SKUs |
| `body` | `13.5 / 18 sp` | `w400` | `0` | Standard copy & descriptions |
| `label` | `11.5 / 15 sp` | `w600` | `0.15` | Input labels, chips, status pills |
| `caption` | `11.5 / 15 sp` | `w400` | `0.05` | Timestamps, branch codes, subtitles |

> In `MY` locale (`AppLocaleCode.my`) and bilingual master-data cells, line height scales cleanly to `1.6` (`>= 1.55`) while keeping `FontFeature.tabularFigures()` intact on numeric cells.

---

## 4. Spacing, Radii & Mobile-Native High-Density Layout Grid

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Global Rounded Geometry (`AppRadius`)**: Zero sharp square corners; canonical 8-step scale `xs = 6 dp`, `sm = 10 dp`, `md = 14 dp`, `lg = 18 dp`, `xl = 24 dp`, `xxl = 28 dp`, `pill = 9999 dp` (`StadiumBorder`), `circleShape` (`CircleBorder`):
  - Buttons (`AppButton` & Material themes) & Search bars (`AppSearchField`): `StadiumBorder` capsule (`9999 dp`); `IconButton`s circular (`CircleBorder`); FABs `StadiumBorder`/`CircleBorder`
  - Inputs (`AppTextField`): `14 dp` (`AppRadius.control`); Checkboxes: `6 dp` (`AppRadius.checkbox`); Switches: capsule track
  - Cards (`AppCard`), Snackbars & Popup menus: `18 dp` (`AppRadius.card`)
  - Dialogs & Exposed Drawer Edges: `24 dp` (`AppRadius.dialog`)
  - Bottom Sheets (`AppBottomSheetScaffold`): `28 dp` generous top corners (`AppRadius.sheet`)
  - Status Pills / Filter Chips: `9999 dp` (`StadiumBorder`)
- **Screen Padding & Density**: Standard `12 dp` horizontal mobile list margin (`14 dp` on auth form card interiors). Vertical section gap `8–10 dp`; high-density item list gap `6–8 dp`.
- **High-Density Mobile Patterns**:
  - **POS**: 1-line compact Branch/Customer strip + `AppSearchField` pill search input + compact catalog rows with inline price/SKU and Wave 3A floating pill cart bar (`AppGlassSurface`, `AppRadius.pill`).
  - **Stock**: Inline filter toolbar (`AppSearchField` pill search + side-by-side branch dropdown & capsule `Low Stock Only` chip at default scale) + compact 3-column metrics strip (`On Hand`, `Reorder`, `Avg Cost`) falling back to key-value rows at `> 1.35x` scale.
  - **Invoices & Receipts**: Compact 2-line ledger rows with right-aligned bold tabular totals, status micro-badges, leading payment-method icon tile (receipts), and `accentStripeColor` cues for due/low-stock/in-cart items.
  - **Bottom Sheets**: `AppSheetDragHandle` top affordance with `10 dp` top sheet inset and `28 dp` top corner radius.
- **Navigation Shell**: Both Customer Portal (`Overview`, `Invoices`, `Receipts`, `Loyalty`) and Staff Mobile (`POS`, `Stock`, `Invoices`, `Receipts`) share a compact top-bordered 100% opaque Material 3 `NavigationBar` (`height: 62` EN / `72` MY, `indicatorShape: StadiumBorder` (`AppRadius.pillShape`), crisp `22 dp` icons + always-visible labels) and compact `56–58 dp` base opaque `AppBar` (Wave 3A keeps shell bars opaque).

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view must compose from these shared widgets:

| Component | File | Contract & Behavior |
| :-- | :-- | :-- |
| `AppCard` | `app_card.dart` | `surface` fill, `1 dp` `border` outline, `18 dp` (`AppRadius.card`) radius, `12x10 dp` default padding, optional leading `accentStripeColor`, wired `semanticLabel`, optional `onTap` InkWell (`>= 48dp` target). |
| `AppGlassSurface` | `app_glass_surface.dart` | Wave 3A scoped `ClipRRect` / shape + `BackdropFilter(sigma <= 14)` (`floating` sigma `10`, `overlay` sigma `12`) + tinted fill + specular rim; degrades cleanly to opaque surface under `highContrast`, `disableAnimations`, or `reduceTransparency`. |
| `AppBottomSheetScaffold` | `app_bottom_sheet_scaffold.dart` | Unified Wave 3A modal bottom sheet shell (`28 dp` top corners `AppRadius.sheet`, `AppGlassSurface` overlay tier + `AppSheetDragHandle` + header + `48dp` Close button + `viewInsets` scroll handling + `showAppGlassModalBottomSheet`). |
| `AppButton` | `app_button.dart` | `primary`, `secondary`, `destructive`, `ghost` variants; optional `compact` density; `MaterialTapTargetSize.padded` (`>= 48dp` tap target); `StadiumBorder` capsule shape; built-in `isLoading`. |
| `AppSearchField` | `app_search_field.dart` | Shared pill search input (`StadiumBorder` / `AppRadius.search`), leading search icon, comfortable internal padding, circular `48dp` clear button tooltip, explicit screen-reader `Semantics`. |
| `AppTextField` | `app_text_field.dart` | Explicit semantic label + optional visible top label (`showVisibleLabel`), dense filled `surfaceSubtle` input, `14 dp` (`AppRadius.control`) radius, prefix/suffix icon slots, error text. |
| `AppStatusBadge` | `app_status_badge.dart` | Compact capsule pill pairing semantic `IconData` + text label (`FINALIZED`, `MIGRATED`, `VOIDED`, `POSTED`, `LOW STOCK`, `LIVE`, `UAT`, `DEMO`). |
| `AppBilingualName` | `app_bilingual_name.dart` | Renders primary `name` + optional muted `nameSecondary` with `height >= 1.55` Myanmar fallback & `2.0x` scale wrap safety. |
| `PreferencesSheet` | `preferences_sheet.dart` | Accessible bottom sheet (`28 dp` top corners, `>= 48dp` targets) for server-persisted `LIGHT`/`DARK`/`SYSTEM` theme & `EN`/`MY` language. |
| `AppMetricTile` | `app_money_metric.dart` | Compact KPI card (`10 dp` padding) displaying icon badge, label, tabular hero value, and optional hint. |
| `AppMoneyText` | `app_money_metric.dart` | Formats raw decimal string cleanly with `FontFeature.tabularFigures()`, minus sign handling, and currency code. |
| `AppSectionHeader` | `app_layout_primitives.dart` | Left `sectionTitle` + optional right `TextButton` (`padded` tap target) for "View All" / actions. |
| `AppSheetDragHandle` | `app_layout_primitives.dart` | Centered `36x4 dp` visual drag indicator for bottom sheets (`ExcludeSemantics`). |
| `AppKeyValueRow` | `app_layout_primitives.dart` | Two-column responsive ledger row (`2 dp` vertical padding) with tabular numerals safe at `2.0x` font scale. |
| `AppEmptyState` | `app_feedback.dart` | Centered icon badge, clear headline, actionable guidance, optional `AppButton` retry/reset action. |
| `AppErrorBanner` | `app_feedback.dart` | High-contrast `dangerSoft` card with error icon, message from `AppFailure`, and `Retry` action. |
| `AppOfflineSyncBanner` | `app_feedback.dart` | High-visibility `loyaltySoft` banner displaying queued offline POS checkout count + compact 1-tap `Sync Now`. |
| `AppLoadingState` | `app_feedback.dart` | Clean centered spinner + screen-reader `Semantics(label: ...)` progress label. |

---

## 6. Screen Architecture & Consistency Checklist

1. **Authentication (`/login`, `/select-tenant`)**:
   - Unified clean card layout centered inside `SafeArea` + scrollable viewport, with a quiet tinted storefront badge (`accentSoft` fill + `border` outline).
   - `SegmentedButton` switching between **Customer Portal** (default per `ADR-0008`: Tenant Shop Code, Phone, Passcode) and **Staff Mode** (Work Email, Password), plus top-right Preferences button (`>= 48x48dp`) for pre-login language/theme preview.
   - Tenant Workspace selection displays `name` + `nameSecondary` and `LIVE`/`UAT`/`DEMO` workspace badges.
   - Shared `AppTextField`, `AppButton`, `AppErrorBanner`.
2. **Customer Portal (`/portal/*` — Milestone 6B + 7)**:
   - AppBar displays shop name + customer code/name + Preferences button + sign-out button (`>= 48x48dp` targets with tooltips & semantic labels).
   - **Overview**: Bilingual shop & customer card, hero KPI `AppMetricTile` grid (Outstanding Balance, Loyalty Points, Credit Limit) + recent open invoices & quick actions.
   - **Invoices & Detail**: Localized filter chips (`All`, `Unpaid`, `Finalized`, `Migrated`, `Voided`), `AppCard` rows with localized `AppStatusBadge` + `AppMoneyText`, detail view with bilingual line-item snapshots, discounts, and payment allocations (`AppKeyValueRow`).
   - **Receipts & Detail**: Receipt number, payment method pill, amount, issued timestamp, bilingual tenant header, and allocated invoice breakdown.
   - **Loyalty**: Hero balance card, lifetime earned vs. redeemed `AppMetricTile`s, chronological transaction ledger (`EARN`, `REDEEM`, `CLAWBACK`, `EXPIRE`, `ADJUST`).
3. **Staff Mobile (`/staff/*` — Milestone 6A + 7)**:
   - AppBar displays shop name, active staff mode, Preferences button, Switch Shop button (when multi-workspace), and sign-out button (`>= 48x48dp`), paired with a persistent workspace indicator strip (`LIVE`, `UAT`, `DEMO` badge + tenant slug) distinguishing `duwun-star-demo` from `duwun-star`.
   - **POS**: `AppOfflineSyncBanner` when queued offline checkouts exist (`Idempotency-Key` preserved across retries), bilingual branch & customer selectors, product search (`၀`/`ဝ` & `င့်`/`င့်` Myanmar equivalence) & quick add-to-cart with `AppBilingualName`, server `POST /api/v1/sales/calculate` summary card, tender picker (`CASH`, `BANK_TRANSFER`, `CARD`, `OTHER`, `CREDIT_ACCOUNT`), atomic checkout CTA.
   - **Stock**: Product search (`၀`/`ဝ` & `င့်`/`င့်` Myanmar equivalence), `Low Stock Only` filter pill, bilingual product & branch names, per-branch on-hand / reorder / average cost tabular quantities, `AppStatusBadge` low-stock indicator, and modal bottom sheet stock adjustment (`Idempotency-Key`).
   - **Invoices & Receipts**: Live tenant invoice & receipt lookup lists + detail sheets reusing the exact same ledger components (`AppCard`, `AppStatusBadge`, `AppMoneyText`, `AppKeyValueRow`, `AppBilingualName`).

---

## 7. Server-Persisted Preferences Sync Contract (`ADR-0009`)

- **Source of Truth**: PostgreSQL (`platform.user_preferences` for Staff; `business.customer_user_preferences` for Customer Portal), never local-only storage.
- **Hydration**:
  - `AuthSession` (`/api/v1/auth/staff/login`, `/api/v1/auth/portal/login`, `/api/v1/auth/refresh`, `/api/v1/auth/staff/switch-tenant`, `/api/v1/auth/me`) hydrates `preferences` (Staff) and `portalPreferences` (Customer).
  - `GET /api/v1/portal/me` (`PortalProfile.preferences`) keeps Customer Portal preferences synchronized on refresh.
- **Optimistic Mutation & Rollback**:
  - `PreferencesController` applies theme (`LIGHT` | `DARK` | `SYSTEM`) and locale (`EN` | `MY`) optimistically and binds directly to `MaterialApp.router` (`themeMode`, `locale`, `AppTheme.light(locale:)`, `AppTheme.dark(locale:)`).
  - Customer updates call `PATCH /api/v1/portal/me/preferences`; Staff updates call `PATCH /api/v1/users/me/preferences`.
  - On network or API failure, `PreferencesController` rolls back cleanly to the last confirmed server state and exposes `errorMessage` via `AppErrorBanner`.
