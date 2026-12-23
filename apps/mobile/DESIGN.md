# Retail ERP Mobile — Standalone Design System Baseline (`DESIGN.md`)

> Mobile platform specification for `apps/mobile` Flutter (iOS and Android only — strictly no Flutter Web), implementing the **Standalone Mobile Design System Baseline (`ADR-0023`)** built on clean native Material 3 and completely decoupled from Web Liquid Mist (`apps/web`) and `packages/design-tokens`. See also [`ADR-0008`](../../docs/adr/ADR-0008-flutter-customer-app-and-web-staff-admin-portal.md), [`ADR-0009`](../../docs/adr/ADR-0009-server-persisted-user-preferences-and-myanmar-i18n.md), [`ADR-0013`](../../docs/adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [`ADR-0014`](../../docs/adr/ADR-0014-standardized-money-quantity-and-wac-precision.md), and [`ADR-0018`](../../docs/adr/ADR-0018-high-precision-unit-conversions-and-quantity-scales.md).

This specification defines the standalone mobile visual baseline, Material 3 tokens ([`lib/core/theme/app_tokens.dart`](./lib/core/theme/app_tokens.dart)), dual-script typography (`Inter` + `NotoSansMyanmar`), 5-tier adaptive layout rhythm, accessibility guardrails, and shared UI component catalog for the **`apps/mobile` Customer Portal Flutter application** (`SplashScreen`, `LoginScreen`, `PortalShellScreen`, `PortalOverviewScreen`, `PortalInvoicesScreen`, `PortalInvoiceDetailScreen`, `PortalReceiptsScreen`, `PortalReceiptDetailScreen`, `PortalLoyaltyScreen`, `PreferencesSheet`, `DiagnosticsSheet`). Per `ADR-0013`, staff POS/inventory workflows belong exclusively in `apps/web`.

---

## 1. Visual Identity, Decoupling & Non-Negotiable Guardrails (`ADR-0023`)

- **Standalone Mobile Ownership**: `apps/mobile` owns 100% of its visual tokens, theme configuration, and shared UI components inside `apps/mobile/lib/core/theme/` and `apps/mobile/lib/core/widgets/`. There is **no** generated `app_tokens.g.dart` dependency on `packages/design-tokens` and **no** shared glassmorphism or Liquid Mist styling with `apps/web`. This clean native Material 3 baseline is designed to evolve into a bespoke mobile design system independently of the web ERP portal.
- **Shared Core Brand Identity & Engineering Guardrails Only**:
  - **Duwun Star Royal Indigo (`#2D43D6`)** primary brand color across Light, Dark, High-Contrast Light, and High-Contrast Dark schemes.
  - **100% Opaque Native Material 3 Chrome & Content (`0` `BackdropFilter`s)**: Top bars (`AppBar`), bottom navigation (`NavigationBar` on `< 1024 dp`), desktop/tablet navigation (`NavigationRail` on `>= 1024 dp`), modal bottom sheets (`showAppModalBottomSheet` / `AppBottomSheetScaffold`), `AppCard` ledger rows, forms, and feedback banners are **100% solid opaque** with zero `BackdropFilter` blur layers.
  - **Zero Financial Ambiguity**: Monetary totals, invoice balances, payment allocations, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) via `AppTypography.financialAmount` / `AppMoneyText` and exact backend-provided decimal scale (`Decimal` via `MoneyFormatter` — e.g., `MMK` 0 decimals, `USD` 2 decimals).
  - **Myanmar Unicode Script Safety**: Bundled `Inter` + `NotoSansMyanmar` fonts, `>= 1.6` line height, and `0` letter-spacing whenever Myanmar Unicode is rendered or `locale == MY`.
  - **Accessible by Construction**: Minimum `48 × 48 dp` interactive touch targets (`AppTouchTarget.minSize`), WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI borders) across all 4 color schemes (`light`, `dark`, `highContrastLight`, `highContrastDark`), explicit semantic labels (`MergeSemantics` on multi-part rows), non-color-only status indicators (icon + text), OS Reduce Motion parity (`MediaQuery.maybeDisableAnimationsOf(context)`), and zero overflow or clipping up to `2.0x` system text scaling from `320 × 568` phones through `1024 × 768+` tablets.
- **Flat Surface Hierarchy & Semantic Signals**:
  - `AppCard` uses a crisp flat `1 dp` `#DADDE8` / `#303036` hairline border on 100% opaque `colors.surface` with **zero default drop shadows**.
  - `AppButton` uses flat tactile `StadiumBorder` fills (`elevation: 0`) with **zero glossy gradients** and **zero colored drop shadows**.
  - `AppStatusBadge` pairs neutral `surfaceSubtle` capsule pills (`1 dp` hairline border, `textPrimary` label) with high-clarity semantic icons (`iconSuccess`, `iconWarning`, `iconDanger`, `iconInfo`, `iconPurple` + high-contrast variants).
  - `AppErrorBanner` and `AppOfflineBanner` remain **100% opaque** high-contrast banners with clear recovery actions (`Retry`, `Dismiss`, `Reconnect`) and localized `requestId` reference captions when present.

---

## 2. Standalone Color Tokens (`lib/core/theme/app_tokens.dart`)

> Source of truth: standalone Dart constants in [`lib/core/theme/app_tokens.dart`](./lib/core/theme/app_tokens.dart) exposed via `AppPalette` and `AppSemanticColors` (`ThemeExtension<AppSemanticColors>`), wired into `AppTheme` (`light`, `dark`, `highContrastLight`, `highContrastDark`).

| Token Name | Role | Light Mode | True Dark Mode |
| :-- | :-- | :-- | :-- |
| `canvas` | Tier 0 Root `Scaffold` background | `#F8F9FC` | `#09090B` |
| `surface` | Tier 1 Opaque cards, `AppBar`, `NavigationBar`, `NavigationRail` | `#FFFFFF` | `#18181B` |
| `surfaceSubtle` | Tier 2 Recessed breakdown boxes, search bar, quiet strips | `#F2F4F9` | `#202024` |
| `surfaceElevated` | Tier 3 Opaque modal bottom sheets, snackbars & popups | `#FFFFFF` | `#252529` |
| `border` | `1 dp` hairline card, bar & divider border | `#DADDE8` | `#303036` |
| `controlBorder` | High-contrast border (`>= 3.0:1` UI contrast) | `#6C768D` | `#6B6B75` |
| `primary` | Duwun Star Royal Indigo primary CTA | `#2D43D6` | `#2D43D6` |
| `onPrimary` | Text/icon on `primary` fill | `#FFFFFF` | `#FFFFFF` |
| `accent` | Interactive links, active nav indicator icon/label, selected chips, tertiary CTA | `#2D43D6` | `#8AB4FF` |
| `accentSoft` | Subtle highlight tint for `NavigationBar` / `NavigationRail` indicator, selected chips, tertiary CTA | `#EEF1FF` | `#161D31` |
| `accentSoftBorder` | Hairline border for `accentSoft` chips and tertiary CTA | `#C5D0FA` | `#2D3D66` |
| `loyalty` / `warning` | Loyalty & warning text contrast | `#C93400` | `#FF9F0A` |
| `loyaltySoft` / `warningSoft` | Warning/loyalty soft surface fill | `#FFF4E5` | `#291A06` |
| `success` | Paid / Finalized / Active text & positive points delta | `#16793A` | `#30D158` |
| `successSoft` | Success soft surface fill | `#EAF9EE` | `#0F2615` |
| `danger` / `dangerSolid` | Overdue, Voided, Destructive CTA (`#D70015` solid), negative points delta | `#D70015` | `#FF453A` (`#D70015` solid) |
| `onDanger` | Text/icon on `dangerSolid` destructive CTA fill | `#FFFFFF` | `#FFFFFF` |
| `dangerSoft` | Destructive soft surface fill | `#FFECEB` | `#291110` |
| `iconSuccess` | Semantic success icon signal | `#34C759` (HC `#16793A`) | `#30D158` (HC `#30DB5B`) |
| `iconWarning` / `iconPurple` | Semantic warning/loyalty icon signal | `#FF9500` (HC `#C93400`) | `#FF9F0A` (HC `#FFB340`) |
| `iconDanger` | Semantic danger icon signal | `#FF3B30` (HC `#D70015`) | `#FF453A` (HC `#FF6961`) |
| `iconInfo` / `iconTeal` | Semantic info icon signal | `#007AFF` (HC `#0040DD`) | `#0A84FF` (HC `#409CFF`) |
| `textPrimary` | Headings, primary values, ledger numbers | `#0D1B31` | `#FAFAFA` |
| `textSecondary` | Subtitles, field labels, unselected nav items, metadata | `#283347` | `#C4C4CC` |
| `textMuted` | Captions, timestamps, disclosure chevrons, empty-state hints | `#58637A` | `#9A9AA4` |

> **High Contrast Detection (`context.isHighContrast`)**: `AppSemanticColors` exposes `isHighContrast` (`true` on `highContrastLight` and `highContrastDark`), and `BuildContext.isHighContrast` combines `appColors.isHighContrast || MediaQuery.highContrastOf(this)` so all borders, chips, search fields, sheets, and feedback banners automatically upgrade to crisp high-contrast `controlBorder` styling.

---

## 3. Dual-Script Typography (`Inter` + `NotoSansMyanmar`), 15 Roles & Numeric Discipline

- **Bundled OFL Fonts (`pubspec.yaml` & `assets/fonts/`)**: `apps/mobile` bundles 8 official SIL OFL-1.1 static `.ttf` files under `assets/fonts/inter/` (`Inter` Regular/Medium/SemiBold/Bold) and `assets/fonts/noto_sans_myanmar/` (`NotoSansMyanmar` Regular/Medium/SemiBold/Bold). `AppTypography` binds `latinFontFamily = 'Inter'` and `myanmarFontFallback = ['NotoSansMyanmar', 'Noto Sans Myanmar', 'Pyidaungsu', 'Myanmar Sangam MN']`.
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `FontFeature.tabularFigures()` via `AppTypography` (`displayHero`, `bodyStrong`, `caption`, `financialAmount`, `tableCell`) across both English (`EN`) and Myanmar (`MY`) locales.
- **Myanmar Unicode Typography & Bilingual Master Data**:
  - When active locale is `MY` or a string contains Myanmar Unicode (`U+1000..U+109F`, `U+AA60..U+AA7F`, `U+A9E0..U+A9FF`), `AppTypography` methods (`myanmar: true`) and `AppTypography.withMyanmarSafety(...)` enforce `NotoSansMyanmar` fallback, `letterSpacing: 0`, and relaxed line height (`>= 1.6`) so stacked Burmese consonants, medials, pre-base vowels, and upper/lower diacritics never clip.
  - Bilingual master data (`Tenant`, `Customer`, `Product`) renders primary `name` followed by an optional muted `nameSecondary` line (`AppBilingualName`), wrapping cleanly up to `2.0x` system text scaling.

### All 15 Semantic `AppTypography` Roles

| Role Method (`AppTypography`) | Size / Line (EN) | Weight | Tracking (EN) | `tabularFigures` | Flutter `myanmar` Height | Usage |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `displayHero()` | `24 / 30 sp` | `w700` | `-0.5` | Yes | `1.6` | KPI hero balance (`125,000 MMK`) |
| `pageTitle()` | `20 / 26 sp` | `w600` | `-0.3` | No | `1.6` | Detail `AppBar`, sheet & login screen titles |
| `sectionTitle()` | `15 / 20 sp` | `w600` | `-0.1` | No | `1.6` | Shell `AppBar` primary title, `AppSectionHeader` |
| `subsectionTitle()` | `14 / 20 sp` | `w600` | `-0.05` | No | `1.6` | Subgroup headers, line item titles, `AppReceiptWalletCard` |
| `bodyLarge()` | `15 / 22 sp` | `w400` | `0` | No | `1.6` | Lead descriptions & primary customer summaries |
| `body()` | `13.5 / 18 sp` | `w400` | `0` | No | `1.6` | Standard operational copy & form/search input values |
| `bodyStrong()` | `13.5 / 18 sp` | `w600` | `0` | Yes | `1.6` | Row titles, invoice `#`, receipt `#`, banners |
| `label()` | `12 / 16 sp` | `w600` | `0.15` | No | `1.6` | Field labels, chips, status pills, due indicators |
| `caption()` | `12 / 16 sp` | `w400` | `0.05` | Yes | `1.6` | Shell `AppBar` subtitle, timestamps, metadata |
| `helperText()` | `12 / 17 sp` | `w400` | `0.05` | No | `1.6` | Field guidance, validator `errorBuilder`, diagnostics notes |
| `financialAmount()` | `16 / 22 sp` | `w700` | `-0.2` | Yes | `1.6` | `AppMetricTile` values, invoice & receipt row totals |
| `tableHeader()` | `12 / 16 sp` | `w600` | `0.2` | No | `1.6` | Ledger column labels |
| `tableCell()` | `13 / 18 sp` | `w400` | `0` | Yes | `1.6` | Line-item prices, quantities, allocations |
| `navigationLabel()` | `13 / 17 sp` | `w500` | `0.05` | No | `1.6` | `NavigationBar` & `NavigationRail` labels |
| `buttonLabel()` | `13 / 18 sp` | `w600` | `0.05` | No | `1.6` | `AppButton` & `AppSectionHeader` action labels |

No screen or widget may declare raw `fontSize:` literals or arbitrary `FontWeight` overrides where semantic `AppTypography` methods apply.

---

## 4. Spacing, Radii, 5-Tier `AppBreakpoints` & Native Material 3 Navigation Shell

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Rounded Geometry (`AppRadius`)**: `xs = 6 dp`, `sm = 10 dp`, `md = 14 dp`, `lg = 18 dp`, `xl = 24 dp`, `xxl = 28 dp`, `pill = 9999 dp` (`StadiumBorder`), `circleShape` (`CircleBorder`):
  - Buttons (`AppButton`), Search bars (`AppSearchField`), Status Pills (`AppStatusBadge`), Filter Chips, & Nav Indicators: `StadiumBorder` capsule (`9999 dp`); `IconButton`s circular (`CircleBorder`).
  - Inputs (`AppTextField`) & Recessed Breakdown Containers: `14 dp` (`AppRadius.control`); Metric/Method Icon Wells: `10 dp` (`AppRadius.metricIcon`); Checkboxes: `6 dp` (`AppRadius.checkbox`).
  - Cards (`AppCard`), Snackbars & Popup menus: `18 dp` (`AppRadius.card`).
  - Dialogs & Drawer Edges: `24 dp` (`AppRadius.dialog`).
  - Modal Bottom Sheets (`AppBottomSheetScaffold`): `28 dp` top corners (`AppRadius.sheet`).
- **5-Tier `AppBreakpoints` (`lib/core/theme/app_tokens.dart`)**:
  - `AppBreakpointTier.compact` (`< 640 dp`, `isCompact`), `sm` (`640–767 dp`), `md` (`768–1023 dp`, `isTabletOrWider`), `lg` (`1024–1439 dp`, `isDesktopOrWider`), `wide` (`>= 1440 dp`).
  - `LoginScreen` & `SplashScreen` recovery frame a centered `maxWidth: 440` card with responsive `AppSpacing.xxl` / `AppSpacing.md` horizontal padding.
  - `PortalShellScreen` and detail screens frame tablet/desktop content in centered `maxWidth: 840` (`>= 768 dp`).
- **Native Material 3 Adaptive Navigation Shell (`PortalShellScreen`)**:
  - **Top Chrome (`AppBar`)**: Standard opaque Material 3 `AppBar` (`colors.surface`, `elevation: 0`, `scrolledUnderElevation: 0`, `surfaceTintColor: Colors.transparent`, `1 dp` bottom divider, clamped `1.34x` title scaling via `MediaQuery.withClampedTextScaling`). Displays contextual titles:
    - Tab `0` (`Overview`): `shopName` (`sectionTitle`) + `customerName` (`caption`).
    - Tabs `1..3` (`Invoices`, `Receipts`, `Loyalty`): active section title (`sectionTitle`) + `shopName` (`caption`).
    - Trailing toolbar contains **only** `[PreferencesAppBarButton()]` to prevent accidental 1-tap logouts (Sign Out lives inside `PreferencesSheet`).
  - **`< 1024 dp` (`NavigationBar`)**: Standard opaque Material 3 `NavigationBar` (`colors.surface`, `elevation: 0`, `surfaceTintColor: Colors.transparent`, `1 dp` top hairline border, `indicatorColor: colors.accentSoft`, selected `colors.accent`, unselected `colors.textSecondary`, `height: 68` EN / `76` MY, `MediaQuery.withClampedTextScaling(maxScaleFactor: 1.25)`, `>= 48 × 48 dp` destination targets, and `HapticFeedback.selectionClick()`).
  - **`>= 1024 dp` (`NavigationRail`)**: Standard opaque Material 3 `NavigationRail` (`colors.surface`, `<= 220 dp` width, `maxScaleFactor: 1.35`, `_railDestinationLabel` `maxWidth: 156`, `1 dp` `VerticalDivider`).
  - **Clean Standard Content Padding**: Because `Scaffold` does not extend body behind bars (`extendBodyBehindAppBar: false`, `extendBody: false`), all portal list and detail views use standard `AppSpacing.lg` (`16 dp`) vertical content padding without artificial toolbar/floating-capsule scroll offsets.

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view composes from these shared widgets:

| Component | File | Contract & Behavior |
| :-- | :-- | :-- |
| `AppCard` | `app_card.dart` | **100% opaque** `surface` fill, flat `1 dp` `border` hairline (zero default drop shadows), `18 dp` (`AppRadius.card`) radius, `12 × 10 dp` default padding, optional opt-in `PositionedDirectional(start: 0)` stripe, wired `semanticLabel`, optional `onTap` InkWell (`>= 48 dp` target). |
| `AppBottomSheetScaffold` & `showAppModalBottomSheet` | `app_bottom_sheet_scaffold.dart` | Unified opaque Material 3 modal bottom sheet (`useRootNavigator: true`, `colors.surfaceElevated`, `28 dp` top corners `AppRadius.sheet`, crisp `1 dp` border, `AppSheetDragHandle`, `pageTitle` header, `48 dp` Close button, `scale > 1.35` scrollable footer, `AppMotion.sheetAnimationStyle`, zero `BackdropFilter`). |
| `AppButton` | `app_button.dart` | Flat tactile `StadiumBorder` capsule button (`primary`, `secondary`, `tertiary`, `destructive`, `ghost`; `elevation: 0`, zero glossy gradients, zero colored shadows); `AppTypography.buttonLabel` + Myanmar safety; `>= 48 dp` standard `minimumSize`; built-in `isLoading` (`CircularProgressIndicator` collapses to static `value: 0.72` under Reduce Motion) and `AppPressScale`. |
| `AppSearchField` | `app_search_field.dart` | Stateful `StadiumBorder` (`AppRadius.search`) pill search input with controller/uncontrolled runtime `EN <-> MY` script detection, localized circular `48 dp` clear button (`AppL10n.clearSearchTooltip`), and high-contrast border adaptation (`context.isHighContrast`). |
| `AppTextField` | `app_text_field.dart` | Stateful `AppTypography.label` + `AppTypography.body` input (`14 dp` `AppRadius.control`), runtime `EN <-> MY` script detection, `helperMaxLines: 3`, `errorMaxLines: 3`, `readOnly`, and `TextFormField.errorBuilder` (`1.6` Myanmar error line height). |
| `AppStatusBadge` | `app_status_badge.dart` | Compact neutral-surface capsule pill (`surfaceSubtle` + `1 dp` `border`) pairing semantic filled micro-icons (`iconSuccess`, `iconWarning`, `iconDanger`, `iconInfo`, `iconPurple`) with high-contrast `textPrimary` labels and Myanmar safety. |
| `AppBilingualName` | `app_bilingual_name.dart` | Renders primary `name` + optional muted `nameSecondary` with `1.6` Myanmar fallback & `2.0x` scale wrap safety. |
| `PreferencesSheet` | `preferences_sheet.dart` | Accessible opaque bottom sheet (`28 dp` top corners, `>= 48 dp` targets, `ChoiceChip` `accentSoft`/`accent` WCAG AA pairing) for server-persisted `LIGHT`/`DARK`/`SYSTEM` theme & `EN`/`MY` language, plus signed-in customer account summary and `Sign Out` action when authenticated. |
| `DiagnosticsSheet` | `diagnostics_sheet.dart` | Connection & `TENANT_CODE` diagnostics sheet bound to `AppTypography` and `AppBottomSheetScaffold` (strictly scoped to safe support summary in release builds). |
| `AppMetricTile` & `AppMoneyText` | `app_money_metric.dart` | `AppMetricTile` renders compact `12 dp` KPI card using `AppTypography.financialAmount` (`16 sp w700 tabularFigures`) and trailing `chevron_right_rounded` when `onTap != null`; `AppMoneyText` formats exact `Decimal` strings (`MoneyFormatter`) with `FontFeature.tabularFigures()` + Myanmar safety. |
| `AppReceiptShopHeader` & `AppReceiptWalletCard` | `app_receipt_sections.dart` | Receipt detail shop header and accepted wallet summary bound directly to `AppTypography.{body, caption, subsectionTitle}`. |
| `AppSectionHeader`, `AppSheetDragHandle`, `AppKeyValueRow` | `app_layout_primitives.dart` | `AppSectionHeader` (`sectionTitle` + `buttonLabel` action), `AppSheetDragHandle` (`36 × 4 dp`, `ExcludeSemantics`), and `AppKeyValueRow` (`2.0x` safe ledger key-value layout). |
| `AppEmptyState`, `AppErrorBanner`, `AppOfflineBanner`, `AppLoadingState` | `app_feedback.dart` | Semantic loading live region (`AppLoadingState` collapses spinner to static `value: 0.72` under Reduce Motion), centered empty state with recovery CTA, and **100% opaque** high-contrast banners (`AppErrorBanner` with `>= 48 dp` dismiss/retry targets + optional localized `requestId`; `AppOfflineBanner` non-blocking offline/reconnecting strip with `Reconnect` CTA). |

---

## 6. Screen Architecture (`ADR-0013` + `ADR-0023`)

1. **Splash (`SplashScreen` in `app_router.dart`)**: Centered storefront squircle (`48 × 48`, `accentSoft` + `accentSoftBorder`) above `AppLoadingState` while restoring sessions; renders a balanced top utility bar (`EN`/`မြန်မာ` pill chips + `PreferencesAppBarButton`) and recovery `AppCard` (`AppErrorBanner`, primary `Retry`, secondary `Back to Sign In`) on transient cold-start failures without wiping stored tokens.
2. **Authentication (`/login`, `LoginScreen`)**:
   - Balanced top utility bar (`EN`/`မြန်မာ` pill `ChoiceChip`s + `PreferencesAppBarButton`), centered storefront brand hero (`52 × 52` squircle, `pageTitle`, `subsectionTitle`, `caption`), and clean `AppCard` form (`maxWidth: 440`, `AppSpacing.lg` padding).
   - **Customer-Only Login (`Phone Number + Passcode`)** bound to build-configured `TENANT_CODE` (validated server-side; zero Domain Code input and zero Staff mode toggle per `ADR-0013`).
3. **Customer Portal (`/portal/*` via `PortalShellScreen`)**:
   - **Overview (`PortalOverviewScreen`)**: Flat Outstanding Balance hero `AppCard` (`displayHero` total, credit utilization progress bar, `primary` CTA only when balance is due / `tertiary` when settled), 2-up `Loyalty Points` & `Credit Limit` `AppMetricTile`s, quiet `surfaceSubtle` customer account strip, and flat `Recent Invoices` rows.
   - **Invoices & Detail (`PortalInvoicesScreen`, `PortalInvoiceDetailScreen`)**: Instant Myanmar-safe `AppSearchField`, horizontal `FilterChip` strip (wrapping at `> 1.35x` scale), compact `< 110 dp` flat `AppCard` rows, and `PortalInvoiceDetailScreen` (native `AppBar`, recessed `surfaceSubtle` financial breakdown, line items, discounts, and payment allocations).
   - **Receipts & Detail (`PortalReceiptsScreen`, `PortalReceiptDetailScreen`)**: Instant Myanmar-safe `AppSearchField`, compact `< 110 dp` flat `AppCard` rows with neutral `36 × 36` method icon wells, and `PortalReceiptDetailScreen` (native `AppBar`, `AppReceiptShopHeader`, recessed `surfaceSubtle` payment metadata box, `AppReceiptWalletCard`, and `MergeSemantics` invoice allocation rows).
   - **Loyalty (`PortalLoyaltyScreen`)**: Flat hero wallet `AppCard` (`displayHero` points), 2-up neutral `Lifetime Earned` & `Lifetime Redeemed` `AppMetricTile`s, and chronological ledger rows.

---

## 7. Server-Persisted Preferences Sync Contract (`ADR-0009` + `ADR-0013`)

- **Source of Truth**: PostgreSQL (`business.customer_user_preferences` for Customer Portal), never local-only storage.
- **Hydration**: `AuthSession` (`/api/v1/auth/portal/login`, `/api/v1/auth/refresh`, `/api/v1/auth/me`) and `GET /api/v1/portal/me` hydrate `portalPreferences`.
- **Optimistic Mutation & Rollback**: `PreferencesController` applies theme (`LIGHT` | `DARK` | `SYSTEM`) and locale (`EN` | `MY`) optimistically via `PATCH /api/v1/portal/me/preferences` and rolls back cleanly on network or API failure.

---

## 8. Motion System & Reduce Motion Parity

Standalone mobile motion constants live in `AppMotion` (`lib/core/theme/app_tokens.dart`) and route/press helpers in `lib/core/theme/app_motion.dart`:

- **Tokens & Reduced-Motion Helpers**: `AppMotion` provides durations (`instant` `0ms`, `micro` `120ms`, `fast` `160ms`, `feedback` `180ms`, `normal` `200ms`, `moderate` `240ms`, `page` `260ms`), 4 curves (`curveStandard`, `curveEnter`, `curveExit`, `curveLinear`), distances (`2`/`4`/`8 dp`), subtle scales (`0.985`/`0.98`), and reduced-motion-aware helpers backed by `MediaQuery.maybeDisableAnimationsOf(context)` (`shouldReduceMotion`, `duration`, `curve`, `sheetAnimationStyle`).
- **Route & Sheet Choreography**: `AppTheme` wires `AppPageTransitionsBuilder` for iOS, Android, and macOS, and `app_router.dart` uses `buildAppPage` on invoice and receipt detail routes (`AppMotion.page` `260ms` enter / `AppMotion.fast` `160ms` exit, `4 dp` vertical settle + opacity fade, preserving native iOS swipe-back via `route.popGestureInProgress`). `showAppModalBottomSheet` passes `sheetAnimationStyle: AppMotion.sheetAnimationStyle(context)`. `MaterialApp.router` uses `themeAnimationDuration: AppMotion.normal` (`200ms`).
- **Component Feedback & Tactile Motion**: `AppStatusBadge` animates tone colors calmly (`AppMotion.feedback`), `AppButton` and tappable `AppCard` apply `AppPressScale` (`AppMotion.scalePress` over `AppMotion.micro`) plus `AnimatedSwitcher`, and `AppSearchField` smoothly swaps its clear affordance via `AnimatedSwitcher` (`AppMotion.micro`).
- **Reduce Motion Parity (`MediaQuery.disableAnimationsOf(context)` / `AppMotion.shouldReduceMotion`)**:
  - Collapses `AppMotion.duration` to `Duration.zero` (`AppMotion.instant`) and `AppMotion.curve` to `AppMotion.curveLinear`.
  - Collapses `AppMotion.sheetAnimationStyle` to `AnimationStyle.noAnimation`.
  - Returns `child` directly from `buildAppRouteTransition` and `AppPressScale`.
  - Collapses `CircularProgressIndicator` in `AppLoadingState` and `AppButton` (`isLoading: true`) and `LinearProgressIndicator` in `PortalInvoicesScreen` to a static `0.72` value (excluded from redundant percentage semantics).
