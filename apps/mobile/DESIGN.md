# Retail ERP Mobile — Indigo Ledger Design System (`DESIGN.md`)

> Mobile platform specification for `apps/mobile` Flutter (iOS and Android only — strictly no Flutter Web), implementing the **Indigo Ledger Mobile Design System (`ADR-0023`)** built on 100% opaque native Material 3 tonal surfaces and completely decoupled from Web Liquid Mist (`apps/web`) and `packages/design-tokens`. See also [`ADR-0008`](../../docs/adr/ADR-0008-web-admin-only-and-mobile-customer-portal.md), [`ADR-0009`](../../docs/adr/ADR-0009-duwun-star-erp-ux-server-preferences-workspaces-and-i18n.md), [`ADR-0013`](../../docs/adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [`ADR-0014`](../../docs/adr/ADR-0014-standardized-money-quantity-and-wac-precision.md), and [`ADR-0018`](../../docs/adr/ADR-0018-high-precision-unit-conversions-and-quantity-scales.md).

This specification defines the standalone **Indigo Ledger** mobile visual language, Material 3 tokens ([`lib/core/theme/app_tokens.dart`](./lib/core/theme/app_tokens.dart)), mobile-native dual-script typography (`Inter` + `NotoSansMyanmar`), 5-tier adaptive layout rhythm, accessibility guardrails, and shared UI component catalog for the **`apps/mobile` Customer Portal Flutter application** (`SplashScreen`, `LoginScreen`, `PortalShellScreen`, `PortalOverviewScreen`, `PortalInvoicesScreen`, `PortalInvoiceDetailScreen`, `PortalReceiptsScreen`, `PortalReceiptDetailScreen`, `PortalLoyaltyScreen`, `PreferencesSheet`, `DiagnosticsSheet`). Per `ADR-0013`, staff POS/inventory workflows belong exclusively in `apps/web`.

---

## 1. Visual Identity, Decoupling & Non-Negotiable Guardrails (`ADR-0023`)

- **Standalone Mobile Ownership**: `apps/mobile` owns 100% of its visual tokens, theme configuration, and shared UI components inside `apps/mobile/lib/core/theme/` and `apps/mobile/lib/core/widgets/`. There is **no** generated `app_tokens.g.dart` dependency on `packages/design-tokens` and **no** shared glassmorphism or Web Liquid Mist styling with `apps/web`.
- **Indigo Ledger Visual Thesis (Modern & Clean Native Mobile)**:
  - **One Unmistakable Signature Element**: Duwun Star **Royal Indigo (`#2D43D6` → `#1E2FA3`)** is spent boldly in one place — the **Customer Account Balance Card** on `PortalOverviewScreen` (integrating customer code, phone, active status, `30 sp` tabular balance, credit utilization progress bar, and direct CTA) — while every surrounding surface stays calm and neutral.
  - **Borderless Tonal Surface Layering**: Replaces repeating desktop ERP `1 dp` card outlines with a calm cool-mist canvas (`#F3F5F9` Light / `#0B0D12` Dark) beneath borderless pure grouped surfaces (`#FFFFFF` Light / `#151821` Dark, `20 dp` radius) and crisp inset horizontal dividers between grouped rows (`AppCardGroupPosition`: `standalone`, `first`, `middle`, `last`). High-contrast schemes (`highContrastLight`, `highContrastDark`) automatically restore explicit `1 dp` `controlBorder` outlines.
  - **Seamless Canvas-Blended Chrome**: Top `AppBar` blends cleanly into `colors.canvas` with zero rigid bottom rule at rest, comfortable mobile margins (`16–20 dp`), floating translucent concentric `VelaBottomNavBar` (`< 768 dp`, zero `BackdropFilter`), and `NavigationRail` (`>= 768 dp`, matching Vela POS 1:1).
  - **100% Opaque Native Material 3 (`0` `BackdropFilter`s)**: Top bars, bottom navigation, tablet rail, modal bottom sheets (`showAppModalBottomSheet` / `AppBottomSheetScaffold`), grouped ledger cards, forms, and feedback banners are **100% solid opaque** with zero `BackdropFilter` blur layers.
- **Shared Core Brand Identity & Engineering Guardrails**:
  - **Duwun Star Royal Indigo (`#2D43D6`)** primary brand color across Light, Dark, High-Contrast Light, and High-Contrast Dark schemes.
  - **Zero Financial Ambiguity**: Monetary totals, invoice balances, payment allocations, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) via `AppTypography.financialAmount` / `AppMoneyText` and exact backend-provided decimal scale (`Decimal` via `MoneyFormatter`).
  - **Myanmar Unicode Script Safety**: Bundled `Inter` + `NotoSansMyanmar` fonts, `>= 1.6` line height, and `0` letter-spacing whenever Myanmar Unicode is rendered or `locale == MY`.
  - **Accessible by Construction**: Minimum `48 × 48 dp` interactive touch targets (`AppTouchTarget.minSize`), WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI borders) verified across all 4 color schemes, explicit semantic labels (`MergeSemantics` on multi-part rows), non-color-only status indicators (icon + text), OS Reduce Motion parity, and zero overflow or clipping up to `2.0x` system text scaling from `320 × 568` phones through `1024 × 768+` tablets.

---

## 2. Standalone Color Tokens (`lib/core/theme/app_tokens.dart`)

> Source of truth: standalone Dart constants in [`lib/core/theme/app_tokens.dart`](./lib/core/theme/app_tokens.dart) exposed via `AppPalette` and `AppSemanticColors` (`ThemeExtension<AppSemanticColors>`), wired into `AppTheme` (`light`, `dark`, `highContrastLight`, `highContrastDark`).

| Token Name | Role | Light Mode | True Dark Mode |
| :-- | :-- | :-- | :-- |
| `canvas` | Tier 0 Root `Scaffold` & seamless `AppBar` backdrop | `#F3F5F9` | `#0B0D12` |
| `surface` | Tier 1 Borderless grouped cards, inputs on canvas, `NavigationBar`, `NavigationRail` | `#FFFFFF` | `#151821` |
| `surfaceSubtle` | Tier 2 Recessed search pills, tonal option tracks, quiet icon wells | `#EBEEF5` | `#1E2230` |
| `surfaceElevated` | Tier 3 Opaque modal bottom sheets, snackbars & dialogs | `#FFFFFF` | `#222736` |
| `border` | Inset row hairlines & subtle bar divider | `#E2E6F0` | `#252A38` |
| `controlBorder` | High-contrast outlines (`>= 3.0:1` UI contrast) | `#646E85` | `#7B8499` |
| `primary` | Duwun Star Royal Indigo primary CTA & Balance Hero start | `#2D43D6` | `#2D43D6` |
| `primaryDeep` | Signature Indigo Balance Hero gradient end (`10.18:1` white contrast) | `#1E2FA3` | `#1A2575` |
| `onPrimary` | Text/icon on `primary` / `primaryDeep` fill (`>= 7.28:1`) | `#FFFFFF` | `#FFFFFF` |
| `heroMuted` | Secondary label & metadata on Indigo Balance Hero (`>= 5.71:1`) | `#DCE3FF` | `#D6E0FF` |
| `heroSettledStart` / `heroSettledEnd` | Settled (`0 MMK`) Balance Hero gradient (`>= 9.0:1` white contrast) | `#1B3B82` → `#135D4A` | `#1D3575` → `#114D3D` |
| `accent` | Interactive links, active nav indicator icon/label, selected controls | `#2D43D6` | `#8EA8FF` |
| `accentSoft` | Highlight pill tint for `NavigationBar` / `NavigationRail` indicator, avatars, tertiary CTA | `#EAEFFF` | `#1B2340` |
| `accentSoftBorder` | Hairline border for high-contrast / tertiary pills | `#C5D0FA` | `#2D3D66` |
| `loyalty` / `warning` | Loyalty & warning ink (`>= 5.54:1` on `warningSoft`) | `#A84300` | `#FFB347` |
| `loyaltySoft` / `warningSoft` | Warning/loyalty soft pill & circular icon badge fill | `#FFF3E6` | `#2B1D0B` |
| `success` | Paid / Finalized / Active / positive points delta (`>= 5.78:1` on `successSoft`) | `#126E38` | `#4ADE80` |
| `successSoft` | Success soft pill & verified receipt badge fill | `#E9F8EF` | `#102819` |
| `danger` / `dangerSolid` | Overdue, Voided, Destructive CTA (`#C41E22` solid), negative points delta | `#C41E22` | `#FF6B6B` (`#C41E22` solid) |
| `onDanger` | Text/icon on `dangerSolid` destructive CTA fill | `#FFFFFF` | `#FFFFFF` |
| `dangerSoft` | Destructive/overdue soft pill & Sign Out button fill | `#FDECEC` | `#2D1416` |
| `textPrimary` | Headings, primary values, ledger numbers (`>= 16.5:1`) | `#111625` | `#F5F7FB` |
| `textSecondary` | Subtitles, field labels, secondary metadata (`>= 7.3:1`) | `#475166` | `#B2BACB` |
| `textMuted` | Captions, timestamps, unselected nav icons, chevrons (`>= 5.12:1`) | `#5E687E` | `#8B95AA` |

> **High Contrast Detection (`context.isHighContrast`)**: `AppSemanticColors` exposes `isHighContrast` (`true` on `highContrastLight` and `highContrastDark`), and `BuildContext.isHighContrast` combines `appColors.isHighContrast || MediaQuery.highContrastOf(this)` so borderless tonal cards, badges, inputs, and sheets automatically gain crisp `1 dp` `controlBorder` outlines and flat solid hero fills.

---

## 3. Mobile-Native Dual-Script Typography (`Inter` + `NotoSansMyanmar`), 15 Roles & Numeric Discipline

- **Bundled OFL Fonts (`pubspec.yaml` & `assets/fonts/`)**: `apps/mobile` bundles 8 official SIL OFL-1.1 static `.ttf` files (`Inter` + `NotoSansMyanmar`). `AppTypography` binds `latinFontFamily = 'Inter'` and `myanmarFontFallback = ['NotoSansMyanmar', 'Noto Sans Myanmar', 'Pyidaungsu', 'Myanmar Sangam MN']`.
- **Mobile-Native Proportions**: Upgraded from desktop ERP proportions (`13.5 sp` body / `24 sp` hero) to comfortable phone reading proportions (`14.5 sp` body / `16 sp` section titles / `22 sp` page titles / `28 sp` tabular balance heroes).
- **Tabular Figures & Myanmar Script Safety**: All financial figures, quantities, and loyalty points apply `FontFeature.tabularFigures()`. Whenever `locale == MY` or text contains Myanmar Unicode (`U+1000..U+109F`, `U+AA60..U+AA7F`, `U+A9E0..U+A9FF`), `AppTypography` enforces `NotoSansMyanmar` fallback, `letterSpacing: 0`, and `height >= 1.6`.

### All 15 Semantic `AppTypography` Roles

| Role Method (`AppTypography`) | Size / Line (EN) | Weight | Tracking (EN) | `tabularFigures` | Flutter `myanmar` Height | Usage |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `displayHero()` | `28 / 34 sp` | `w700` | `-0.6` | Yes | `1.6` | Account Balance Card hero, Invoice/Receipt/Loyalty hero totals |
| `pageTitle()` | `22 / 28 sp` | `w700` | `-0.4` | No | `1.6` | Tab screen headers, Login welcome headline, sheet & detail titles |
| `sectionTitle()` | `16 / 22 sp` | `w600` | `-0.2` | No | `1.6` | `AppSectionHeader`, Overview shop header title, card headings |
| `subsectionTitle()` | `14.5 / 20 sp` | `w600` | `-0.1` | No | `1.6` | Line item descriptions, wallet section titles, subgroup headings |
| `bodyLarge()` | `15.5 / 22 sp` | `w400` | `0` | No | `1.6` | Login subtitles, form input values on canvas |
| `body()` | `14.5 / 20 sp` | `w400` | `0` | No | `1.6` | Standard copy, key-value labels, search values |
| `bodyStrong()` | `14.5 / 20 sp` | `w600` | `0` | Yes | `1.6` | Grouped row titles, invoice `#`, receipt `#`, banners |
| `label()` | `12.5 / 17 sp` | `w600` | `0.1` | No | `1.6` | Field labels, chips, status badges, due callouts |
| `caption()` | `12.5 / 17 sp` | `w400` | `0` | Yes | `1.6` | Dates, timestamps, subtitles, running balances |
| `helperText()` | `12 / 17 sp` | `w400` | `0` | No | `1.6` | Field guidance, validator `errorBuilder`, diagnostics notes |
| `financialAmount()` | `15.5 / 21 sp` | `w700` | `-0.2` | Yes | `1.6` | `AppMetricTile` values, invoice & receipt row amounts |
| `tableHeader()` | `12 / 16 sp` | `w600` | `0.15` | No | `1.6` | Ledger column labels |
| `tableCell()` | `13.5 / 19 sp` | `w400` | `0` | Yes | `1.6` | Line-item unit prices, quantities, allocations |
| `navigationLabel()` | `12.5 / 16 sp` | `w500` | `0` | No | `1.6` | `NavigationBar` & `NavigationRail` labels |
| `buttonLabel()` | `14 / 19 sp` | `w600` | `0` | No | `1.6` | `AppButton` & `AppSectionHeader` action labels |

---

## 4. Spacing, Radii, 5-Tier `AppBreakpoints` & Seamless Navigation Shell

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (4 dp grid). Phone screens use comfortable `16–20 dp` (`AppSpacing.lg` / `AppSpacing.xl`) horizontal margins.
- **Rounded Geometry (`AppRadius`)**: `xs = 6 dp`, `sm = 12 dp`, `md = 16 dp`, `lg = 20 dp`, `xl = 24 dp`, `xxl = 28 dp`, `pill = 9999 dp` (`StadiumBorder`), `circleShape` (`CircleBorder`):
  - Buttons (`AppButton`), Search bars (`AppSearchField`), Status Pills (`AppStatusBadge`), Filter Chips, & Nav Indicators: `StadiumBorder` capsule (`9999 dp`); leading row icon badges and `IconButton`s circular (`CircleBorder`).
  - Inputs (`AppTextField`) & Inner Tonal Wells: `16 dp` (`AppRadius.control`); Metric/Method Icon Badges: `12 dp` (`AppRadius.metricIcon`) or full circles; Checkboxes: `6 dp` (`AppRadius.checkbox`).
  - Grouped Cards (`AppCard`), Snackbars & Popups: `20 dp` (`AppRadius.card`).
  - Hero Cards (`Indigo Balance Card`, Detail Slips) & Dialogs: `24 dp` (`AppRadius.dialog`).
  - Modal Bottom Sheets (`AppBottomSheetScaffold`): `28 dp` top corners (`AppRadius.sheet`).
- **5-Tier `AppBreakpoints`**: `compact` (`< 640`), `sm` (`640–767`), `md` (`768–1023`), `lg` (`1024–1439`), `wide` (`>= 1440`). Tablet/desktop content centers cleanly inside `maxWidth: 840` (`maxWidth: 440` on Login/Splash).
- **Seamless Adaptive Navigation Shell (`PortalShellScreen`)**:
  - **Top Chrome (`AppBar`)**: Opaque canvas-matched `AppBar` (`colors.canvas`, `elevation: 0`, `scrolledUnderElevation: 0`, zero hard bottom border at rest; crisp `1 dp` border only under `highContrast`). Trailing slot shows an accessible `48 × 48 dp` circular avatar / preferences button (`PreferencesAppBarButton`).
  - **`< 768 dp` (`VelaBottomNavBar`)**: Floating subtly translucent concentric capsule dock (`Outer R = 28 dp` / `Inner R = 24 dp` + uniform `4 dp` inset in EN; `30 dp / 26 dp + 4 dp` in MY; `maxWidth: 560`; 100% opaque in High Contrast) with `Scaffold(extendBody: true)` scroll-through + `VelaBottomNavBar.scrollBottomClearance`, 5 permission-driven destinations (`Overview`, `Invoices`, `Receipts`, `Loyalty`, `Settings`), sculpted gradient + `1 px` top specular rim, gliding active pill (`280 ms`, collapsing to `Duration.zero` under Reduce Motion), solid filled `selectedIcon` vs outlined `icon`, `>= 48 × 48 dp` tap targets, and `maxScaleFactor: 1.25` (zero `BackdropFilter`).
  - **`>= 768 dp` (`NavigationRail`)**: Opaque `colors.surface` rail (`<= 220 dp` width, `maxScaleFactor: 1.35`, `1 dp` `VerticalDivider`), matching Vela POS tablet parity 1:1.

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

| Component | File | Contract & Behavior |
| :-- | :-- | :-- |
| `AppCard` (`AppCardGroupPosition`) | `app_card.dart` | **100% opaque** borderless tonal `surface` container (`20 dp` `AppRadius.card`, zero heavy borders in normal Light/Dark; automatic `1 dp` `controlBorder` in High Contrast). Supports `groupPosition` (`standalone`, `first`, `middle`, `last`) + `showTopDivider` / `dividerIndent` so lazy `ListView.builder` screens render seamless iOS/M3 grouped inset sheets without losing virtualization. |
| `AppBottomSheetScaffold` & `showAppModalBottomSheet` | `app_bottom_sheet_scaffold.dart` | Opaque Material 3 modal sheet (`28 dp` top corners, `colors.surfaceElevated`, `AppSheetDragHandle`, `pageTitle` header, `48 dp` circular close button, zero `BackdropFilter`). |
| `AppButton` | `app_button.dart` | Flat tactile `StadiumBorder` button (`primary`, `secondary`, `tertiary`, `destructive`, `ghost`, `onHero`; `elevation: 0`, `>= 48 dp` standard tap target, `AppTypography.buttonLabel`, Reduce Motion static `0.72` loader, `AppPressScale`). |
| `AppSearchField` | `app_search_field.dart` | Borderless tonal pill search input (`surfaceSubtle` fill, `StadiumBorder`, crisp `accent` focus ring, automatic `controlBorder` in High Contrast, localized circular clear button, runtime EN/MY script detection). |
| `AppTextField` | `app_text_field.dart` | Comfortable `16 dp` rounded tonal form input (`>= 52 dp` height, crisp focus ring, runtime EN/MY script detection, `helperMaxLines: 3`, `errorMaxLines: 3`, Myanmar `1.6` error builder). |
| `AppStatusBadge` | `app_status_badge.dart` | Soft semantic-tinted borderless capsule pill (`successSoft`/`success`, `dangerSoft`/`danger`, `warningSoft`/`warning`, `accentSoft`/`accent`, `surfaceSubtle`/`textSecondary`; explicit `1 dp` border in High Contrast) pairing filled glyph + localized Title Case label. |
| `AppBilingualName` | `app_bilingual_name.dart` | Primary `name` + optional muted `nameSecondary` with `1.6` Myanmar safety & `2.0x` wrap safety. |
| `PreferencesSheet` | `preferences_sheet.dart` | Opaque modal sheet with circular monogram customer card, tonal Appearance (`LIGHT`/`DARK`/`SYSTEM`) & Language (`EN`/`MY`) `ChoiceChip` controls (`Icons.check_circle` on selected), Support action, and soft-danger `Sign Out` button when authenticated. |
| `DiagnosticsSheet` | `diagnostics_sheet.dart` | Dev server URL & sanitized logs sheet (scoped to safe customer support metadata + copyable `requestId` in release mode). |
| `AppMetricTile` & `AppMoneyText` | `app_money_metric.dart` | `AppMetricTile` renders a clean borderless tonal KPI tile with circular tinted icon badge, `financialAmount` tabular value, and optional disclosure chevron. |
| `AppReceiptShopHeader` & `AppReceiptWalletCard` | `app_receipt_sections.dart` | Clean shop identity header and interactive **tap-to-copy** KBZPay (`K`) / WavePay (`W`) wallet rows with localized clipboard feedback. |
| `AppSectionHeader`, `AppSheetDragHandle`, `AppKeyValueRow` | `app_layout_primitives.dart` | Clean mobile section titles, drag handle, and accessible tabular key-value rows. |
| `AppEmptyState`, `AppErrorBanner`, `AppOfflineBanner`, `AppLoadingState` | `app_feedback.dart` | 100% opaque high-contrast feedback and recovery surfaces with Reduce Motion parity. |

---

## 6. Screen Architecture (`ADR-0013` + `ADR-0023`)

1. **Splash (`SplashScreen` in `app_router.dart`)**: Royal Indigo brand squircle (`56 × 56`, `primary` fill with white storefront icon) above `AppLoadingState`; frameless recovery layout on cold-start failure preserving stored tokens.
2. **Authentication (`/login`, `LoginScreen`)**:
   - **Frameless Native Canvas**: No outer web form card. Top bar holds sleek `EN` / `မြန်မာ` pill chips and circular `PreferencesAppBarButton`; bold Royal Indigo brand mark + left-aligned welcome headline sit directly on `colors.canvas`; full-height `52 dp` white/elevated tonal `AppTextField`s (`Phone Number` + `Passcode` only per `ADR-0013`) and full-width `52 dp` Royal Indigo CTA button.
3. **Customer Portal (`/portal/*` via `PortalShellScreen`)**:
   - **Overview (`PortalOverviewScreen`)**:
     - **Signature Duwun Star Indigo Account Card** (`24 dp` radius, `#2D43D6` → `#1E2FA3` when due / `#1B3B82` → `#135D4A` when settled; flat solid in High Contrast): integrated customer code, phone, optional bilingual secondary name, active dot, status pill, `30 sp` tabular MMK balance, credit utilization bar, and high-contrast white CTA button (`Review Unpaid Invoices` / `View Invoices`).
     - Clean 2-column borderless `Loyalty Points` & `Credit Limit` `AppMetricTile`s.
     - Single grouped inset sheet (`AppCardGroupPosition`) for `Recent Invoices` with circular status-tinted leading icons, bold tabular amounts, due callouts, and disclosure chevrons.
   - **Invoices & Detail (`PortalInvoicesScreen`, `PortalInvoiceDetailScreen`)**:
     - Borderless pill `AppSearchField`, clean horizontal `FilterChip` pills, lazy-virtualized grouped inset rows (`AppCardGroupPosition`) with circular leading icons.
     - `PortalInvoiceDetailScreen`: centered digital invoice summary card (`displayHero` grand total, status badge, hairline breakdown rows without nested borders) + grouped line items, discounts, and payment history.
   - **Receipts & Detail (`PortalReceiptsScreen`, `PortalReceiptDetailScreen`)**:
     - Borderless pill `AppSearchField`, lazy-virtualized grouped inset rows with payment-method-tinted circular badges and tabular amounts.
     - `PortalReceiptDetailScreen`: **Digital Payment Slip** with circular verified check emblem, `displayHero` amount received, clean hairline payment metadata rows, `AppReceiptShopHeader`, tap-to-copy `AppReceiptWalletCard` (KBZPay/WavePay), and grouped tappable `Allocated Invoices` rows.
   - **Loyalty (`PortalLoyaltyScreen`)**:
     - Unified Loyalty Pass hero card (`displayHero` available points + integrated Lifetime Earned / Redeemed split) above lazy-virtualized grouped inset points ledger rows with semantic green/red circular activity badges.

---

## 7. Server-Persisted Preferences Sync & Motion Parity

- **Preferences (`ADR-0009`)**: Hydrated from PostgreSQL (`business.customer_user_preferences`), updated optimistically via `PATCH /api/v1/portal/me/preferences` with rollback on error.
- **Motion (`AppMotion`)**: Micro (`120 ms`), fast (`160 ms`), feedback (`180 ms`), normal (`200 ms`), moderate (`240 ms`), page (`260 ms`), standard/enter/exit curves, press scale (`0.985`), and full Reduce Motion parity (`Duration.zero`, `Curves.linear`, `AnimationStyle.noAnimation`, static `0.72` progress indicators).
