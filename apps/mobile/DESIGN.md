# Retail ERP Mobile — Unified Design System (`DESIGN.md`)

> Mobile platform specification for `apps/mobile` Flutter (iOS and Android only — strictly no Flutter Web), implementing the **Unified Cross-Platform Design System (`v3.3.0` · Liquid Mist Wave 3A)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../../docs/adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0013`](../../docs/adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md)). Canonical color, material, spacing, radius, motion, breakpoint, and 15-role typography tokens are generated from [`packages/design-tokens`](../../packages/design-tokens/package.json) into committed [`lib/core/theme/app_tokens.g.dart`](./lib/core/theme/app_tokens.g.dart) (keeping Flutter independent of Node/`pnpm` per `ADR-0001`).

This specification defines the mandatory visual language, Material 3 design tokens, dual-script typography (`Inter` + `NotoSansMyanmar`), 5-tier adaptive layout rhythm, accessibility rules, and shared UI component catalog for the **`apps/mobile` Customer Portal Flutter application** (`SplashScreen`, `LoginScreen`, `PortalShellScreen`, `PortalOverviewScreen`, `PortalInvoicesScreen`, `PortalInvoiceDetailScreen`, `PortalReceiptsScreen`, `PortalReceiptDetailScreen`, `PortalLoyaltyScreen`, `PreferencesSheet`, `DiagnosticsSheet`). Per `ADR-0013`, staff POS/inventory workflows belong exclusively in `apps/web`.

---

## 1. Visual Identity & Principles

- **Design Concept**: **Cool Mist & Royal Indigo Ledger + Bounded Liquid Mist (Wave 3A)** — crisp daylight readability, high-contrast `#0D1B31` / `#283347` ledger clarity for customer invoices, receipts, and loyalty balances, and scoped translucent sheets (`ADR-0011`).
- **Scoped Material Contract (`ADR-0011` Wave 3A)**: All scrollable `AppCard` ledger rows, form inputs, financial totals, banners, and shell navigation (`AppBar`, `NavigationBar`, `NavigationRail`) remain **100% opaque**. Lightweight `BackdropFilter` blur (`sigma <= 14`, never animated, `<= 2` active blur layers) is strictly scoped in **Wave 3A** to `AppGlassSurface` (`floating` sigma `10`, `overlay` sigma `12`) and `AppBottomSheetScaffold` (modal bottom sheets), degrading automatically to opaque high-contrast surfaces when `MediaQuery.highContrastOf(context)`, `MediaQuery.disableAnimationsOf(context)`, or `AppTheme.highContrast*` is active.
- **Zero Financial Ambiguity**: Monetary totals, invoice balances, payment allocations, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) via `AppTypography.financialAmount` / `AppMoneyText` and exact backend-provided decimal scale (`Decimal` via `MoneyFormatter` — e.g., `MMK` 0 decimals, `USD` 2 decimals).
- **Accessible by Construction**: Minimum `48 x 48 dp` interactive touch targets (`AppTouchTarget.minSize`), WCAG AA text contrast (`>= 4.5:1` solid and alpha-composited, verified across Light, Dark, High-Contrast Light, and High-Contrast Dark), explicit semantic labels (`MergeSemantics` on multi-part rows), non-color-only status indicators (icon + text), and layout resilience up to `2.0x` system text scaling across `320dp` phones through `1024dp+` tablets.
- **Flat Surface Hierarchy & Neutral-First Color Discipline**: `1 dp` `#DADDE8` / `#303036` hairline borders over subtle canvas shifts instead of heavy drop shadows, mirroring the clean architectural discipline of the Staff Admin Web ERP. Hero cards (`PortalOverviewScreen` Outstanding Balance, `PortalLoyaltyScreen` Available Loyalty Balance), `AppMetricTile` icons (`surfaceSubtle` + `textSecondary`), receipt list icons, non-interactive subtitles, and static detail totals (`colors.textPrimary`) stay neutral by default—reserving Royal Indigo (`primary`) for primary CTAs, Periwinkle Sky (`accent`) for interactive actions/active navigation/selected chips, and semantic status colors strictly for `AppStatusBadge`, credit utilization indicators, and real earned/overdue ledger cues.

### Human-Centered Quality Gate

Every screen serves an identifiable customer task, not a visual trend. A customer must immediately understand account status, unpaid balances, issued receipts, and loyalty activity. Use platform-native navigation, task-relevant hierarchy, and shared semantic components; keep operational cards and scrolling lists 100% opaque and never apply unscoped glass, decorative charts, or unverified blurs.

---

## 2. Color Tokens (Light & Dark Material 3)

> Source of truth: `packages/design-tokens/src/tokens.ts` -> generated into `lib/core/theme/app_tokens.g.dart` (`GeneratedDesignTokens`) and exposed through `AppPalette` & `AppSemanticColors`.

| Token Name | Role | Light Mode (`Cool Mist` — unchanged) | True Dark Mode (`Neutral Charcoal`) |
| :-- | :-- | :-- | :-- |
| `canvas` | Tier 0 Root `Scaffold` background | `#F8F9FC` | `#09090B` |
| `surface` | Tier 1 Elevated card, nav & sheet background | `#FFFFFF` | `#18181B` |
| `surfaceSubtle` | Tier 2 Summary band, search bar, metric strip | `#F2F4F9` | `#202024` |
| `surfaceElevated` | Tier 3 Modal sheets, dialogs & elevated overlays | `#FFFFFF` | `#252529` |
| `border` | `1 dp` hairline card & divider border | `#DADDE8` | `#303036` |
| `controlBorder` | Interactive input, chip, dropdown & button border | `#6C768D` | `#6B6B75` |
| `primary` | Royal Indigo primary CTA | `#2D43D6` | `#2D43D6` |
| `onPrimary` | Text/icon on `primary` fill | `#FFFFFF` | `#FFFFFF` |
| `accent` | Interactive links, active nav, selected chips, tertiary CTA | `#2D43D6` | `#8AB4FF` (`Periwinkle Sky`) |
| `accentSoft` | Subtle highlight tint for selected chips, nav pill, tertiary button | `#EEF1FF` | `#161D31` |
| `accentSoftBorder` | Hairline border for `accentSoft` selected chips & tertiary buttons | `#C5D0FA` | `#2D3D66` |
| `loyalty` / `warning` | Loyalty points, warnings | `#8F420A` | `#FBBF24` |
| `loyaltySoft` | Warning / Loyalty badge fill | `#FEF3C7` | `#2A1C07` |
| `success` | Paid / Finalized / Active status | `#0F766E` | `#34D399` |
| `successSoft` | Success badge fill | `#ECFDF5` | `#0B241E` |
| `danger` | Overdue, Voided, Destructive CTA, validation error | `#B91C1C` | `#FCA5A5` |
| `onDanger` | Text/icon on `danger` destructive CTA fill | `#FFFFFF` | `#09090B` |
| `dangerSoft` | Error banner & destructive badge fill | `#FEF2F2` | `#2C1216` |
| `textPrimary` | Headings, primary values, ledger numbers | `#0D1B31` | `#FAFAFA` |
| `textSecondary` | Subtitles, field labels, metadata | `#283347` | `#C4C4CC` |
| `textMuted` | Captions, timestamps, empty-state hints | `#58637A` | `#9A9AA4` |

> **Selected `ChoiceChip` / `FilterChip` WCAG AA Pairing (`AppTheme.chipTheme`)**: Selected chips use `colors.accentSoft` fill paired with `colors.accent` label/checkmark and `colors.accentSoftBorder` (`6.47:1` Light `#2D43D6` on `#EEF1FF`, `8.02:1` Dark `#8AB4FF` on `#161D31`), verified across `light`, `dark`, `highContrastLight`, and `highContrastDark`. Other verified True Dark contrasts: `#FFFFFF` on `#2D43D6` (`7.28:1` AA), `#8AB4FF` on `#18181B` (`8.48:1` AAA), `#FAFAFA` on `#18181B` (`16.97:1` AAA), `#C4C4CC` on `#18181B` (`10.22:1` AAA), `#9A9AA4` on `#202024` (`5.82:1` AA), `#FBBF24` on `#2A1C07` (`9.92:1` AAA), `#34D399` on `#0B241E` (`8.50:1` AAA).

---

## 3. Dual-Script Typography (`Inter` + `NotoSansMyanmar`), 15 Roles & Numeric Discipline

- **Bundled OFL Fonts (`pubspec.yaml` & `assets/fonts/`)**: `apps/mobile` bundles 8 official SIL OFL-1.1 static `.ttf` files under `assets/fonts/inter/` (`Inter` Regular/Medium/SemiBold/Bold) and `assets/fonts/noto_sans_myanmar/` (`NotoSansMyanmar` Regular/Medium/SemiBold/Bold). `AppTypography` binds `latinFontFamily = GeneratedDesignTokens.latinFontFamily` (`'Inter'`) and `myanmarFontFallback = [GeneratedDesignTokens.myanmarFontFamily, 'Noto Sans Myanmar', 'Pyidaungsu', 'Myanmar Sangam MN']`.
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `FontFeature.tabularFigures()` via `AppTypography` (`displayHero`, `bodyStrong`, `caption`, `financialAmount`, `tableCell`) across both English (`EN`) and Myanmar (`MY`) locales.
- **Myanmar Unicode Typography & Bilingual Master Data**:
  - When active locale is `MY` or a string contains Myanmar Unicode (`_myanmarScriptPattern`: `U+1000..U+109F`, `U+AA60..U+AA7F`, `U+A9E0..U+A9FF`), `AppTypography` methods (`myanmar: true`) and `AppTypography.withMyanmarSafety(...)` apply `NotoSansMyanmar` fallback and relaxed line height (`>= 1.6`) so stacked Burmese consonants, medials, and upper/lower diacritics never clip vertically.
  - **Flutter Heading Myanmar Line-Height Floor (M1 Caveat #2)**: While canonical `tokens.ts` defines `myanmarLineHeight: 1.45` on the 4 heading roles (`displayHero`, `pageTitle`, `sectionTitle`, `subsectionTitle`), `AppTypography._role` in `apps/mobile/lib/core/theme/app_tokens.dart` clamps `roleMyLineHeight` up to `myanmarLineHeight` (`1.6`) whenever `myanmar == true` so all Flutter Myanmar text styles satisfy `>= 1.55` (`myanmar_localization_a11y_test.dart`, `design_tokens_test.dart`) and prevent clipping in Material 3 `AppBar` and `TextTheme` heading slots.
  - Bilingual master data (`Tenant`, `Customer`, `Product`) renders primary `name` followed by an optional muted `nameSecondary` line (`AppBilingualName`), wrapping cleanly up to `2.0x` system text scaling.

### All 15 Semantic `AppTypography` Roles (`GeneratedDesignTokens`)

| Role Method (`AppTypography`) | Size / Line (EN) | Weight | Tracking | `tabularFigures` | Flutter `myanmar` Height | Usage |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `displayHero()` | `24 / 30 sp` | `w700` | `-0.5` | Yes | `1.6` (clamped from `1.45`) | KPI hero balance (`125,000 MMK`) |
| `pageTitle()` | `20 / 26 sp` | `w600` | `-0.3` | No | `1.6` (clamped from `1.45`) | App bar & login screen titles |
| `sectionTitle()` | `15 / 20 sp` | `w600` | `-0.1` | No | `1.6` (clamped from `1.45`) | Card titles, shell shop header, `AppSectionHeader` |
| `subsectionTitle()` | `14 / 20 sp` | `w600` | `-0.05` | No | `1.6` (clamped from `1.45`) | Subgroup headers & `AppReceiptWalletCard` header |
| `bodyLarge()` | `15 / 22 sp` | `w400` | `0` | No | `1.6` | Lead descriptions & primary customer summaries |
| `body()` | `13.5 / 18 sp` | `w400` | `0` | No | `1.6` | Standard operational copy & form input values |
| `bodyStrong()` | `13.5 / 18 sp` | `w600` | `0` | Yes | `1.6` | Row titles, invoice `#`, codes, banners |
| `label()` | `11.5 / 15 sp` | `w600` | `0.15` | No | `1.6` | Field labels, chips, status pills |
| `caption()` | `11.5 / 15 sp` | `w400` | `0.05` | Yes | `1.6` | Timestamps, secondary names, metadata subtitles |
| `helperText()` | `11.5 / 16 sp` | `w400` | `0.05` | No | `1.6` | Field guidance, validator `errorBuilder`, diagnostics notes |
| `financialAmount()` | `16 / 22 sp` | `w700` | `-0.2` | Yes | `1.6` | `AppMetricTile` values, invoice & receipt totals |
| `tableHeader()` | `11.5 / 15 sp` | `w600` | `0.2` | No | `1.6` | Ledger column labels |
| `tableCell()` | `12.5 / 18 sp` | `w400` | `0` | Yes | `1.6` | Line-item prices, quantities, allocations |
| `navigationLabel()` | `12.5 / 17 sp` | `w500` | `0.05` | No | `1.6` | `NavigationBar` & `NavigationRail` destination labels |
| `buttonLabel()` | `13 / 18 sp` | `w600` | `0.05` | No | `1.6` | `AppButton` & `AppSectionHeader` action labels |

No screen or widget may declare raw `fontSize:` literals, `FontWeight.w*` overrides, or direct `Theme.of(context).textTheme.*` fallbacks where semantic `AppTypography` methods apply.

---

## 4. Spacing, Radii, 5-Tier `AppBreakpoints` & Adaptive Navigation Shell

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Global Rounded Geometry (`AppRadius`)**: Zero sharp square corners; canonical 8-step scale `xs = 6 dp`, `sm = 10 dp`, `md = 14 dp`, `lg = 18 dp`, `xl = 24 dp`, `xxl = 28 dp`, `pill = 9999 dp` (`StadiumBorder`), `circleShape` (`CircleBorder`):
  - Buttons (`AppButton`, `primary`, `secondary`, `tertiary`, `destructive`, `ghost`) & Search bars (`AppSearchField`): `StadiumBorder` capsule (`9999 dp`); `IconButton`s circular (`CircleBorder`); FABs `StadiumBorder`
  - Inputs (`AppTextField`): `14 dp` (`AppRadius.control`); Checkboxes: `6 dp` (`AppRadius.checkbox`); Switches: capsule track
  - Cards (`AppCard`), Snackbars & Popup menus: `18 dp` (`AppRadius.card`)
  - Dialogs & Exposed Drawer Edges: `24 dp` (`AppRadius.dialog`)
  - Bottom Sheets (`AppBottomSheetScaffold`): `28 dp` generous top corners (`AppRadius.sheet`)
  - Status Pills / Filter Chips: `9999 dp` (`StadiumBorder`)
- **5-Tier `AppBreakpoints` (`lib/core/theme/app_tokens.dart`)**:
  - `AppBreakpointTier.compact` (`< 640 dp`, `isCompact`), `sm` (`640–767 dp`), `md` (`768–1023 dp`, `isTabletOrWider`), `lg` (`1024–1439 dp`, `isDesktopOrWider`), `wide` (`>= 1440 dp`).
  - `LoginScreen` adapts horizontal padding (`AppSpacing.xxl` on tablet vs `AppSpacing.md` on phone) around a centered `maxWidth: 440` card.
  - `PortalShellScreen` frames tablet/desktop Portal body content in centered `maxWidth: 840` (`>= 768 dp`).
- **Opaque Customer Navigation Shell (`PortalShellScreen`)**:
  - `< 1024 dp`: Top-bordered **100% opaque** Material 3 `NavigationBar` (`height: 62` EN / `72` MY, `indicatorShape: AppRadius.pillShape`, `MediaQuery.withClampedTextScaling(maxScaleFactor: 1.3)`, single-line `TextOverflow.ellipsis` labels with concise Myanmar label `'ဖြတ်ပိုင်းများ'` for Receipts).
  - `>= 1024 dp` (`AppBreakpoints.isDesktopOrWider`): **100% opaque** `NavigationRail` (`labelType: NavigationRailLabelType.all`, `MediaQuery.withClampedTextScaling(maxScaleFactor: 1.35)`, `_railDestinationLabel` `maxWidth: 156`, `maxLines: 2`, `TextOverflow.ellipsis`) separated by a `1 dp` `VerticalDivider`.
  - Top `AppBar` remains **100% opaque** (`Wave 3A`), displaying `AppTypography.sectionTitle` shop name + `AppTypography.caption` customer name (`withMyanmarSafety`).

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view must compose from these shared widgets:

| Component | File | Contract & Behavior |
| :-- | :-- | :-- |
| `AppCard` | `app_card.dart` | `surface` fill, `1 dp` `border` outline, `18 dp` (`AppRadius.card`) radius, `12x10 dp` default padding, optional leading `PositionedDirectional(start: 0)` accent stripe, wired `semanticLabel`, optional `onTap` InkWell (`>= 48dp` target). |
| `AppGlassSurface` | `app_glass_surface.dart` | Wave 3A scoped `ClipRRect` / shape + `BackdropFilter(sigma <= 14)` (`floating` sigma `10`, `overlay` sigma `12`) + tinted fill + specular rim; degrades cleanly to opaque surface under `highContrast`, `disableAnimations`, or `reduceTransparency`. |
| `AppBottomSheetScaffold` | `app_bottom_sheet_scaffold.dart` | Unified Wave 3A modal bottom sheet shell (`28 dp` top corners `AppRadius.sheet`, `AppGlassSurface` overlay tier + `AppSheetDragHandle` + `AppTypography.sectionTitle` header + `48dp` Close button + `scale > 1.35` scrollable footer + `showAppGlassModalBottomSheet`). |
| `AppButton` | `app_button.dart` | `primary`, `secondary`, `tertiary` (`accentSoft` + `accent` + `accentSoftBorder`), `destructive`, `ghost` variants; `AppTypography.buttonLabel` + `_myanmarScriptPattern` detection; `48dp` standard `minimumSize` & `MaterialTapTargetSize.padded`; `StadiumBorder` capsule shape; built-in `isLoading`. |
| `AppSearchField` | `app_search_field.dart` | Stateful `StadiumBorder` (`AppRadius.search`) pill search input with controller/uncontrolled runtime `EN <-> MY` script detection, localized circular `48dp` clear button (`AppL10n.clearSearchTooltip`), and explicit screen-reader `Semantics`. |
| `AppTextField` | `app_text_field.dart` | Stateful `AppTypography.label` + `AppTypography.body` input (`14 dp` `AppRadius.control`), runtime `EN <-> MY` script detection, `helperMaxLines: 3`, `errorMaxLines: 3`, `readOnly`, and `TextFormField.errorBuilder` (rendering Myanmar validator errors at `1.6` line height when `errorText == null`). |
| `AppStatusBadge` | `app_status_badge.dart` | Compact capsule pill pairing semantic `IconData` + text label (`FINALIZED`, `MIGRATED`, `VOIDED`, `POSTED`, `EARN`, `REDEEM`, etc.) with Myanmar safety. |
| `AppBilingualName` | `app_bilingual_name.dart` | Renders primary `name` + optional muted `nameSecondary` with `1.6` Myanmar fallback & `2.0x` scale wrap safety. |
| `PreferencesSheet` | `preferences_sheet.dart` | Accessible bottom sheet (`28 dp` top corners, `>= 48dp` targets, fixed `ChoiceChip` `accentSoft`/`accent` WCAG AA pairing) for server-persisted `LIGHT`/`DARK`/`SYSTEM` theme & `EN`/`MY` language. |
| `DiagnosticsSheet` | `diagnostics_sheet.dart` | Connection & `TENANT_CODE` diagnostics sheet bound to `AppTypography` (`helperText` LAN guide, `AppBottomSheetScaffold`). |
| `AppMetricTile` & `AppMoneyText` | `app_money_metric.dart` | `AppMetricTile` renders compact KPI card using `AppTypography.financialAmount` (`16 sp w700 tabularFigures`, optional `valueStyle`); `AppMoneyText` formats exact `Decimal` strings (`MoneyFormatter`) with `FontFeature.tabularFigures()` + Myanmar safety. |
| `AppReceiptShopHeader` & `AppReceiptWalletCard` | `app_receipt_sections.dart` | Receipt detail shop header and loyalty wallet summary bound directly to `AppTypography.{body, caption, subsectionTitle}` (zero `theme.textTheme` fallbacks). |
| `AppSectionHeader`, `AppSheetDragHandle`, `AppKeyValueRow` | `app_layout_primitives.dart` | `AppSectionHeader` (`sectionTitle` + `buttonLabel` action), `AppSheetDragHandle` (`36x4 dp`, `ExcludeSemantics`), and `AppKeyValueRow` (`2.0x` safe ledger key-value layout). |
| `AppEmptyState`, `AppErrorBanner`, `AppOfflineBanner`, `AppLoadingState` | `app_feedback.dart` | Semantic loading live region, centered empty state with recovery CTA, high-contrast `dangerSoft` inline error banner (`>= 48dp` dismiss/retry targets + optional localized `requestId` caption), and non-blocking Wave 3A `loyaltySoft` offline/reconnecting strip. |

---

## 6. Screen Architecture & Consistency Checklist (`ADR-0013`)

1. **Splash (`SplashScreen` in `app_router.dart`)**: Uses `AppLoadingState` (`Inter` + `NotoSansMyanmar`) while restoring sessions, and renders a scrollable Liquid Mist offline/server recovery layout (`AppErrorBanner`, primary `Retry`, secondary `Back to Sign In`, pre-auth `EN`/`မြန်မာ` chips, and `PreferencesAppBarButton`) when cold-start session verification fails transiently without wiping stored tokens.
2. **Authentication (`/login`, `LoginScreen`)**:
   - Unified clean card layout (`maxWidth: 440`) centered inside `SafeArea` + scrollable viewport, with a quiet tinted storefront badge (`accentSoft` fill + `border` outline), `AppTypography.pageTitle`, `AppTypography.subsectionTitle`, and `ChoiceChip` language selector (`accentSoft`/`accent` WCAG AA).
   - **Customer-Only Login (`Phone Number + Passcode`)** bound to build-configured `TENANT_CODE` (validated server-side; zero Domain Code input and zero Staff mode toggle per `ADR-0013`), plus top-right Preferences button (`>= 48x48dp`).
3. **Customer Portal (`/portal/*` via `PortalShellScreen`)**:
   - **Overview (`PortalOverviewScreen`)**: Bilingual shop & customer card, `AppMetricTile` KPI grid (Outstanding Balance, Loyalty Points, Credit Limit in `financialAmount`) + recent open invoices & quick actions.
   - **Invoices & Detail (`PortalInvoicesScreen`, `PortalInvoiceDetailScreen`)**: Multi-row `Wrap` filter chips (`All`, `Unpaid`, `Finalized`, `Migrated`, `Voided`), `AppCard` rows with wrapping `issuedAt • sourceType`, localized `AppStatusBadge` + `financialAmount` totals, detail view with bilingual line-item snapshots, discounts, and payment allocations (`AppKeyValueRow`).
   - **Receipts & Detail (`PortalReceiptsScreen`, `PortalReceiptDetailScreen`)**: Receipt number, payment method pill, `financialAmount` total, issued timestamp, `AppReceiptShopHeader`/`AppReceiptWalletCard`, and accessible `MergeSemantics` invoice allocation rows.
   - **Loyalty (`PortalLoyaltyScreen`)**: Hero balance card, lifetime earned vs. redeemed `AppMetricTile`s, chronological transaction ledger (`EARN`, `REDEEM`, `CLAWBACK`, `EXPIRE`, `ADJUST`).

---

## 7. Server-Persisted Preferences Sync Contract (`ADR-0009` + `ADR-0013`)

- **Source of Truth**: PostgreSQL (`business.customer_user_preferences` for Customer Portal), never local-only storage.
- **Hydration**:
  - `AuthSession` (`/api/v1/auth/portal/login`, `/api/v1/auth/refresh`, `/api/v1/auth/me`) hydrates `portalPreferences` (Customer).
  - `GET /api/v1/portal/me` (`PortalProfile.preferences`) keeps Customer Portal preferences synchronized on refresh.
- **Optimistic Mutation & Rollback**:
  - `PreferencesController` applies theme (`LIGHT` | `DARK` | `SYSTEM`) and locale (`EN` | `MY`) optimistically and binds directly to `MaterialApp.router` (`themeMode`, `locale`, `AppTheme.light(locale:)`, `AppTheme.dark(locale:)`).
  - Customer updates call `PATCH /api/v1/portal/me/preferences`.
  - On network or API failure, `PreferencesController` rolls back cleanly to the last confirmed server state and exposes `errorMessage` via `AppErrorBanner`.

---

## 8. Motion System & Reduced Motion (`MOTION.md`)

Canonical Flutter motion constants are generated into `lib/core/theme/app_tokens.g.dart` and surfaced through `AppMotion` (`lib/core/theme/app_tokens.dart`) and `lib/core/theme/app_motion.dart` ([`docs/design-system/MOTION.md`](../../docs/design-system/MOTION.md)):

- **Tokens & Helpers**: `AppMotion` provides durations (`instant` `0ms`, `micro` `120ms`, `fast` `160ms`, `feedback` `180ms`, `normal` `200ms`, `moderate` `240ms`, `page` `260ms`), 4 non-redundant curves (`curveStandard`, `curveEnter`, `curveExit`, `curveLinear`), distances (`2`/`4`/`8dp`), subtle scales (`0.985`/`0.98`), and reduced-motion-aware helpers (`shouldReduceMotion`, `duration`, `curve`, `sheetAnimationStyle`).
- **Route & Sheet Choreography**: `AppTheme` wires `LiquidMistPageTransitionsBuilder` for iOS and Android, and `app_router.dart` uses `buildLiquidMistPage` on invoice and receipt detail routes (`260ms` enter / `160ms` exit, subtle `4%` horizontal settle + opacity fade, preserving native iOS swipe-back via `route.popGestureInProgress`). `showAppGlassModalBottomSheet` passes `sheetAnimationStyle: AppMotion.sheetAnimationStyle(context)` (`240ms` enter / `160ms` exit) without animating `BackdropFilter` sigma. `MaterialApp.router` uses `themeAnimationDuration: AppMotion.normal` (`200ms`).
- **Component Feedback & Reduced Motion**: `AppStatusBadge` animates tone colors calmly (`AppMotion.feedback`), `AppButton` uses `AppMotion.micro` + `AnimatedSwitcher`, `AppSearchField` smoothly swaps its clear affordance via `AnimatedSwitcher` (`AppMotion.micro`), and `PortalShellScreen` binds `NavigationBar.animationDuration` (`AppMotion.fast`). When `MediaQuery.disableAnimationsOf(context)` is `true`, durations collapse to `Duration.zero`, sheets use `AnimationStyle.noAnimation`, `AppGlassSurface` falls back to opaque surfaces, and `AppLoadingState` / `AppButton` loading indicators render as static progress rings (`value: 0.72`).
