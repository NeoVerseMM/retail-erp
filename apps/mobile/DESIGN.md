# Retail ERP Mobile — Unified Design System (`DESIGN.md`)

> Mobile platform specification for `apps/mobile` Flutter (iOS and Android only — strictly no Flutter Web), implementing the **Unified Cross-Platform Design System (`v3.3.0` · Liquid Mist Wave 3B)** ([`docs/design-system/DESIGN_SYSTEM.md`](../../docs/design-system/DESIGN_SYSTEM.md), [`ADR-0010`](../../docs/adr/ADR-0010-unified-cross-platform-design-system-and-tokens.md), [`ADR-0011`](../../docs/adr/ADR-0011-liquid-mist-v3-materials.md), [`ADR-0013`](../../docs/adr/ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [`ADR-0020`](../../docs/adr/ADR-0020-apple-hig-advisory-design-review.md), `ADR-0021`). Canonical color, material, spacing, radius, motion, breakpoint, and 15-role typography tokens are generated from [`packages/design-tokens`](../../packages/design-tokens/package.json) into committed [`lib/core/theme/app_tokens.g.dart`](./lib/core/theme/app_tokens.g.dart) (keeping Flutter independent of Node/`pnpm` per `ADR-0001`).

This specification defines the mandatory visual language, Material 3 design tokens, dual-script typography (`Inter` + `NotoSansMyanmar`), 5-tier adaptive layout rhythm, accessibility rules, and shared UI component catalog for the **`apps/mobile` Customer Portal Flutter application** (`SplashScreen`, `LoginScreen`, `PortalShellScreen`, `PortalOverviewScreen`, `PortalInvoicesScreen`, `PortalInvoiceDetailScreen`, `PortalReceiptsScreen`, `PortalReceiptDetailScreen`, `PortalLoyaltyScreen`, `PreferencesSheet`, `DiagnosticsSheet`). Per `ADR-0013`, staff POS/inventory workflows belong exclusively in `apps/web`.

---

## 1. Visual Identity & Principles

- **Design Concept**: **Cool Mist & Royal Indigo Ledger + Bounded Liquid Glass Chrome (Wave 3B)** — crisp daylight readability, high-contrast `#0D1B31` / `#283347` ledger clarity for customer invoices, receipts, and loyalty balances scrolling beneath a floating Liquid Glass navigation capsule and translucent top bar (`ADR-0011`, `ADR-0021`).
- **Scoped Material Contract (`ADR-0011` + `ADR-0021` Wave 3B)**:
  - **Layer A — Opaque Operational Content**: All scrollable `AppCard` ledger rows, recessed financial breakdown boxes, form inputs, financial totals, banners (`AppOfflineBanner`, `AppErrorBanner`), pre-auth screens (`SplashScreen`, `LoginScreen`), and `>= 1024 dp` `NavigationRail` remain **100% opaque**.
  - **Layer B — Bounded Functional Liquid Glass (`<= 2` Active Blurs, `sigma <= 14`)**: Lightweight `BackdropFilter` blur (never animated) is strictly scoped to `AppGlassSurface`:
    - `AppGlassTier.chrome` (`sigma: 10`, crisp `1 dp` bottom hairline, zero shadow, `showTopSpecular: false`) -> `AppGlassAppBar`.
    - `AppGlassTier.floating` (`sigma: 10`, `StadiumBorder` capsule pill, top specular highlight) -> `AppFloatingNavCapsule` (`< 1024 dp`).
    - `AppGlassTier.overlay` (`sigma: 12`, `28 dp` top corners, top specular highlight) -> `AppBottomSheetScaffold` (`PreferencesSheet`, `DiagnosticsSheet`).
  - **Stacked-Modal Blur Suppression**: `showAppGlassModalBottomSheet` mounts modal bottom sheets on the root navigator (`useRootNavigator: true`), and `AppGlassSurface` (`suppressWhenCovered: true`) inspects `ModalRoute.isCurrentOf(context)` so opening `PreferencesSheet` (or `DiagnosticsSheet` over `PreferencesSheet`) automatically collapses covered route blurs to solid opaque surfaces—keeping total active `BackdropFilter`s at `1` during modal presentation and `<= 2` at all times.
  - **Accessibility & Motion Fallbacks**: `AppGlassSurface` degrades automatically to 100% opaque high-contrast surfaces when `MediaQuery.highContrastOf(context)`, `MediaQuery.disableAnimationsOf(context)`, or `AppTheme.highContrast*` (`reduceTransparency`) is active.
- **Zero Financial Ambiguity**: Monetary totals, invoice balances, payment allocations, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) via `AppTypography.financialAmount` / `AppMoneyText` and exact backend-provided decimal scale (`Decimal` via `MoneyFormatter` — e.g., `MMK` 0 decimals, `USD` 2 decimals).
- **Accessible by Construction**: Minimum `48 x 48 dp` interactive touch targets (`AppTouchTarget.minSize`), WCAG AA text contrast (`>= 4.5:1` solid and alpha-composited, verified across Light, Dark, High-Contrast Light, and High-Contrast Dark), explicit semantic labels (`MergeSemantics` on multi-part rows), non-color-only status indicators (icon + text), and layout resilience up to `2.0x` system text scaling across `320dp` phones through `1024dp+` tablets.
- **Flat Surface Hierarchy & Anti-Slop Color Discipline**:
  - `AppCard` uses a crisp flat `1 dp` `#DADDE8` / `#303036` hairline border on `100% opaque` `colors.surface` with **zero default drop shadows** and **zero clipped vertical corner stripes** on feature screens.
  - `AppButton` uses flat tactile `StadiumBorder` fills (`elevation: 0`) with **zero skeuomorphic glossy gradients** and **zero colored drop shadows**.
  - Hero cards (`PortalOverviewScreen` Outstanding Balance, `PortalLoyaltyScreen` Available Loyalty Balance), `AppMetricTile` icons (`surfaceSubtle` + `textSecondary`), receipt method icon wells, loyalty ledger icon wells, and static detail totals (`colors.textPrimary`) stay neutral by default—reserving Royal Indigo (`primary`) for primary CTAs when action is required (e.g. unpaid balance due), Periwinkle Sky (`accent`) for active navigation, selected chips, and tertiary CTAs, and semantic status colors strictly for `AppStatusBadge`, credit utilization bars, and signed due/points deltas.

### Human-Centered Quality Gate

Every screen serves an identifiable customer task, not a visual trend. A customer must immediately understand account status, unpaid balances, issued receipts, and loyalty activity, and be able to search invoices or receipts instantly in English or Myanmar. Keep operational cards and scrolling lists 100% opaque and never apply unscoped glass, glossy gradients, decorative charts, or unverified blurs.

---

## 2. Color Tokens (Light & Dark Material 3)

> Source of truth: `packages/design-tokens/src/tokens.ts` -> generated into `lib/core/theme/app_tokens.g.dart` (`GeneratedDesignTokens`) and exposed through `AppPalette`, `AppSemanticColors`, & `AppMaterialTokens`.

| Token Name | Role | Light Mode (`Cool Mist`) | True Dark Mode (`Neutral Charcoal`) |
| :-- | :-- | :-- | :-- |
| `canvas` | Tier 0 Root `Scaffold` background | `#F8F9FC` | `#09090B` |
| `surface` | Tier 1 Opaque card, rail & fallback bar background | `#FFFFFF` | `#18181B` |
| `surfaceSubtle` | Tier 2 Recessed breakdown box, search bar, quiet strip | `#F2F4F9` | `#202024` |
| `surfaceElevated` | Tier 3 Opaque fallback modal sheets & popups | `#FFFFFF` | `#252529` |
| `border` | `1 dp` hairline card & divider border | `#DADDE8` | `#303036` |
| `controlBorder` | High-contrast input, chip, dropdown & button border | `#6C768D` | `#6B6B75` |
| `primary` | Royal Indigo primary CTA | `#2D43D6` | `#2D43D6` |
| `onPrimary` | Text/icon on `primary` fill | `#FFFFFF` | `#FFFFFF` |
| `accent` | Interactive links, active nav pill, selected chips, tertiary CTA | `#2D43D6` | `#8AB4FF` (`Periwinkle Sky`) |
| `accentSoft` | Subtle highlight tint for selected chips, active nav pill, tertiary CTA | `#EEF1FF` | `#161D31` |
| `accentSoftBorder` | Hairline border for `accentSoft` selected chips, active nav pill, tertiary CTA | `#C5D0FA` | `#2D3D66` |
| `loyalty` / `warning` | Loyalty warnings & offline strip icon | `#8F420A` | `#FBBF24` |
| `loyaltySoft` | Warning / offline strip fill | `#FEF3C7` | `#2A1C07` |
| `success` | Paid / Finalized / Active status & positive points delta | `#0F766E` | `#34D399` |
| `successSoft` | Success badge fill | `#ECFDF5` | `#0B241E` |
| `danger` | Overdue, Voided, Destructive CTA, negative points delta | `#B91C1C` | `#FCA5A5` |
| `onDanger` | Text/icon on `danger` destructive CTA fill | `#FFFFFF` | `#09090B` |
| `dangerSoft` | Error banner & destructive badge fill | `#FEF2F2` | `#2C1216` |
| `textPrimary` | Headings, primary values, ledger numbers | `#0D1B31` | `#FAFAFA` |
| `textSecondary` | Subtitles, field labels, unselected nav items, metadata | `#283347` | `#C4C4CC` |
| `textMuted` | Captions, timestamps, disclosure chevrons, empty-state hints | `#58637A` | `#9A9AA4` |

> **Selected `ChoiceChip` / `FilterChip` & `AppFloatingNavCapsule` WCAG AA+ Pairing**: Selected chips and active capsule tabs use `colors.accentSoft` fill paired with `colors.accent` label/icon and `colors.accentSoftBorder` (`7.44:1` Light `#2D43D6` on `#EEF1FF`, `8.03:1` Dark `#8AB4FF` on `#161D31`). Unselected `AppFloatingNavCapsule` items use `colors.textSecondary` over `floatingBg` (`> 12.5:1` Light, `> 8.5:1` Dark), verified across `light`, `dark`, `highContrastLight`, and `highContrastDark`.

---

## 3. Dual-Script Typography (`Inter` + `NotoSansMyanmar`), 15 Roles & Numeric Discipline

- **Bundled OFL Fonts (`pubspec.yaml` & `assets/fonts/`)**: `apps/mobile` bundles 8 official SIL OFL-1.1 static `.ttf` files under `assets/fonts/inter/` (`Inter` Regular/Medium/SemiBold/Bold) and `assets/fonts/noto_sans_myanmar/` (`NotoSansMyanmar` Regular/Medium/SemiBold/Bold). `AppTypography` binds `latinFontFamily = GeneratedDesignTokens.latinFontFamily` (`'Inter'`) and `myanmarFontFallback = [GeneratedDesignTokens.myanmarFontFamily, 'Noto Sans Myanmar', 'Pyidaungsu', 'Myanmar Sangam MN']`.
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `FontFeature.tabularFigures()` via `AppTypography` (`displayHero`, `bodyStrong`, `caption`, `financialAmount`, `tableCell`) across both English (`EN`) and Myanmar (`MY`) locales.
- **Myanmar Unicode Typography & Bilingual Master Data**:
  - When active locale is `MY` or a string contains Myanmar Unicode (`_myanmarScriptPattern`: `U+1000..U+109F`, `U+AA60..U+AA7F`, `U+A9E0..U+A9FF`), `AppTypography` methods (`myanmar: true`) and `AppTypography.withMyanmarSafety(...)` enforce `NotoSansMyanmar` fallback, `letterSpacing: 0`, and relaxed line height (`>= 1.6`) so stacked Burmese consonants, medials, pre-base vowels, and upper/lower diacritics never clip.
  - **Flutter Heading Myanmar Line-Height Floor**: While canonical `tokens.ts` defines `myanmarLineHeight: 1.45` on the 4 heading roles (`displayHero`, `pageTitle`, `sectionTitle`, `subsectionTitle`), `AppTypography._role` in `apps/mobile/lib/core/theme/app_tokens.dart` clamps `roleMyLineHeight` up to `myanmarLineHeight` (`1.6`) whenever `myanmar == true` so all Flutter Myanmar text styles satisfy `>= 1.55`.
  - Bilingual master data (`Tenant`, `Customer`, `Product`) renders primary `name` followed by an optional muted `nameSecondary` line (`AppBilingualName`), wrapping cleanly up to `2.0x` system text scaling.

### All 15 Semantic `AppTypography` Roles (`GeneratedDesignTokens`)

| Role Method (`AppTypography`) | Size / Line (EN) | Weight | Tracking (EN) | `tabularFigures` | Flutter `myanmar` Height | Usage |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `displayHero()` | `24 / 30 sp` | `w700` | `-0.5` | Yes | `1.6` (clamped from `1.45`) | KPI hero balance (`125,000 MMK`) |
| `pageTitle()` | `20 / 26 sp` | `w600` | `-0.3` | No | `1.6` (clamped from `1.45`) | Detail app bar, sheet & login screen titles |
| `sectionTitle()` | `15 / 20 sp` | `w600` | `-0.1` | No | `1.6` (clamped from `1.45`) | Shell `AppGlassAppBar` primary title, `AppSectionHeader` |
| `subsectionTitle()` | `14 / 20 sp` | `w600` | `-0.05` | No | `1.6` (clamped from `1.45`) | Subgroup headers, line item titles, `AppReceiptWalletCard` |
| `bodyLarge()` | `15 / 22 sp` | `w400` | `0` | No | `1.6` | Lead descriptions & primary customer summaries |
| `body()` | `13.5 / 18 sp` | `w400` | `0` | No | `1.6` | Standard operational copy & form/search input values |
| `bodyStrong()` | `13.5 / 18 sp` | `w600` | `0` | Yes | `1.6` | Row titles, invoice `#`, receipt `#`, banners |
| `label()` | `12 / 16 sp` | `w600` | `0.15` | No | `1.6` | Field labels, chips, status pills, due indicators |
| `caption()` | `12 / 16 sp` | `w400` | `0.05` | Yes | `1.6` | Shell `AppGlassAppBar` subtitle, timestamps, metadata |
| `helperText()` | `12 / 17 sp` | `w400` | `0.05` | No | `1.6` | Field guidance, validator `errorBuilder`, diagnostics notes |
| `financialAmount()` | `16 / 22 sp` | `w700` | `-0.2` | Yes | `1.6` | `AppMetricTile` values, invoice & receipt row totals |
| `tableHeader()` | `12 / 16 sp` | `w600` | `0.2` | No | `1.6` | Ledger column labels |
| `tableCell()` | `13 / 18 sp` | `w400` | `0` | Yes | `1.6` | Line-item prices, quantities, allocations |
| `navigationLabel()` | `13 / 17 sp` | `w500` | `0.05` | No | `1.6` | `AppFloatingNavCapsule` & `NavigationRail` labels |
| `buttonLabel()` | `13 / 18 sp` | `w600` | `0.05` | No | `1.6` | `AppButton` & `AppSectionHeader` action labels |

No screen or widget may declare raw `fontSize:` literals, arbitrary `FontWeight` overrides, or direct `Theme.of(context).textTheme.*` fallbacks where semantic `AppTypography` methods apply.

---

## 4. Spacing, Radii, 5-Tier `AppBreakpoints` & Wave 3B Adaptive Navigation Shell

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Global Rounded Geometry (`AppRadius`)**: Zero sharp square corners; canonical 8-step scale `xs = 6 dp`, `sm = 10 dp`, `md = 14 dp`, `lg = 18 dp`, `xl = 24 dp`, `xxl = 28 dp`, `pill = 9999 dp` (`StadiumBorder`), `circleShape` (`CircleBorder`):
  - Buttons (`AppButton`), Search bars (`AppSearchField`), Status Pills (`AppStatusBadge`), Filter Chips, & Floating Nav Capsule (`AppFloatingNavCapsule`): `StadiumBorder` capsule (`9999 dp`); `IconButton`s circular (`CircleBorder`)
  - Inputs (`AppTextField`) & Recessed Breakdown Containers: `14 dp` (`AppRadius.control`); Metric/Method Icon Wells: `10 dp` (`AppRadius.metricIcon`); Checkboxes: `6 dp` (`AppRadius.checkbox`)
  - Cards (`AppCard`), Snackbars & Popup menus: `18 dp` (`AppRadius.card`)
  - Dialogs & Exposed Drawer Edges: `24 dp` (`AppRadius.dialog`)
  - Bottom Sheets (`AppBottomSheetScaffold`): `28 dp` generous top corners (`AppRadius.sheet`)
- **5-Tier `AppBreakpoints` (`lib/core/theme/app_tokens.dart`)**:
  - `AppBreakpointTier.compact` (`< 640 dp`, `isCompact`), `sm` (`640–767 dp`), `md` (`768–1023 dp`, `isTabletOrWider`), `lg` (`1024–1439 dp`, `isDesktopOrWider`), `wide` (`>= 1440 dp`).
  - `LoginScreen` & `SplashScreen` recovery frame a centered `maxWidth: 440` card with responsive `AppSpacing.xxl` / `AppSpacing.md` horizontal padding.
  - `PortalShellScreen` and detail screens frame tablet/desktop content in centered `maxWidth: 840` (`>= 768 dp`).
- **Wave 3B Liquid Glass Navigation Shell (`PortalShellScreen`, `ADR-0021`)**:
  - **Top Chrome (`AppGlassAppBar`)**: `extendBodyBehindAppBar: true`; `AppGlassTier.chrome` (`sigma: 10`, `1 dp` bottom hairline, zero shadow). Displays contextual location titles:
    - Tab `0` (`Overview`): `shopName` (`sectionTitle`) + `customerName` (`caption`).
    - Tabs `1..3` (`Invoices`, `Receipts`, `Loyalty`): active section title (`sectionTitle`) + `shopName` (`caption`).
    - Trailing toolbar contains **only** `[PreferencesAppBarButton()]` to prevent accidental 1-tap logouts (Sign Out lives inside `PreferencesSheet`).
  - **`< 1024 dp` (`AppFloatingNavCapsule`)**: `extendBody: true`; floating `AppGlassTier.floating` (`sigma: 10`) pill capsule above bottom safe area, centered within `maxWidth: 480` on portrait tablets (`640–1023 dp`), `height: 56` EN / `64` MY, `MediaQuery.withClampedTextScaling(maxScaleFactor: 1.25)`, `>= 48x48dp` targets, `accentSoft` + `accentSoftBorder` active pill, and `HapticFeedback.selectionClick()` tab feedback.
  - **`>= 1024 dp` (`NavigationRail`)**: **100% opaque** `colors.surface` `NavigationRail` (`<= 220 dp` width, `maxScaleFactor: 1.35`, `_railDestinationLabel` `maxWidth: 156`, `1 dp` `VerticalDivider`) starting cleanly below `AppGlassAppBar` (`1` active `BackdropFilter` on desktop/landscape tablet).
  - **Scroll-Under Insets**: All tab `ListView`s and detail screens consume `MediaQuery.paddingOf(context)` (`top` + `bottom`) and set `RefreshIndicator(edgeOffset: mediaPadding.top)` so operational cards scroll smoothly underneath `AppGlassAppBar` and `AppFloatingNavCapsule` while resting completely unobstructed at scroll extremes. When non-blocking `AppOfflineBanner` or `AppErrorBanner` strips are active, `PortalShellScreen` offsets the banner strip below `AppGlassAppBar` and strips duplicate top padding from `navigationShell`.

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view must compose from these shared widgets:

| Component | File | Contract & Behavior |
| :-- | :-- | :-- |
| `AppCard` | `app_card.dart` | **100% opaque** `surface` fill, flat `1 dp` `border` hairline (zero default drop shadows), `18 dp` (`AppRadius.card`) radius, `12x10 dp` default padding, optional opt-in `PositionedDirectional(start: 0)` stripe, wired `semanticLabel`, optional `onTap` InkWell (`>= 48dp` target). |
| `AppGlassSurface` | `app_glass_surface.dart` | Wave 3B scoped `ClipRect` / `ClipRRect` + `BackdropFilter(sigma <= 14)` (`chrome` sigma `10`, `floating` sigma `10`, `overlay` sigma `12`) + tinted fill + optional top specular rim; suppresses automatically when covered by a modal route (`suppressWhenCovered: true`) and degrades cleanly to opaque surfaces under `highContrast`, `disableAnimations`, or `reduceTransparency`. |
| `AppGlassAppBar` | `app_glass_app_bar.dart` | `PreferredSizeWidget` wrapping Material `AppBar` with `AppGlassTier.chrome`, `1 dp` bottom hairline, opaque background hit-testing, and `>= 48dp` leading/action targets. |
| `AppFloatingNavCapsule` | `app_floating_nav_capsule.dart` | Floating `AppGlassTier.floating` `StadiumBorder` pill tab bar for `< 1024 dp` (`maxWidth: 480`, `56`/`64 dp` height, `maxScaleFactor: 1.25`, `>= 48dp` targets, `MergeSemantics` button/selected flags, `HapticFeedback.selectionClick()`). |
| `AppBottomSheetScaffold` | `app_bottom_sheet_scaffold.dart` | Unified modal bottom sheet shell (`28 dp` top corners `AppRadius.sheet`, `AppGlassTier.overlay` + `AppSheetDragHandle` + `pageTitle` header + `48dp` Close button + `scale > 1.35` scrollable footer + `showAppGlassModalBottomSheet(useRootNavigator: true)`). |
| `AppButton` | `app_button.dart` | Flat tactile `StadiumBorder` capsule button (`primary`, `secondary`, `tertiary`, `destructive`, `ghost`; `elevation: 0`, zero glossy gradients, zero colored shadows); `AppTypography.buttonLabel` + Myanmar safety; `>= 48dp` standard `minimumSize`; built-in `isLoading`. |
| `AppSearchField` | `app_search_field.dart` | Stateful `StadiumBorder` (`AppRadius.search`) pill search input with controller/uncontrolled runtime `EN <-> MY` script detection, localized circular `48dp` clear button (`AppL10n.clearSearchTooltip`), and explicit screen-reader `Semantics`. |
| `AppTextField` | `app_text_field.dart` | Stateful `AppTypography.label` + `AppTypography.body` input (`14 dp` `AppRadius.control`), runtime `EN <-> MY` script detection, `helperMaxLines: 3`, `errorMaxLines: 3`, `readOnly`, and `TextFormField.errorBuilder` (`1.6` Myanmar error line height). |
| `AppStatusBadge` | `app_status_badge.dart` | Compact neutral-surface capsule pill pairing semantic colored micro-icon + high-contrast text label (`FINALIZED`, `MIGRATED`, `VOIDED`, `POSTED`, `EARN`, `REDEEM`, etc.) with Myanmar safety. |
| `AppBilingualName` | `app_bilingual_name.dart` | Renders primary `name` + optional muted `nameSecondary` with `1.6` Myanmar fallback & `2.0x` scale wrap safety. |
| `PreferencesSheet` | `preferences_sheet.dart` | Accessible bottom sheet (`28 dp` top corners, `>= 48dp` targets, `ChoiceChip` `accentSoft`/`accent` WCAG AA pairing) for server-persisted `LIGHT`/`DARK`/`SYSTEM` theme & `EN`/`MY` language, plus signed-in customer account summary and `Sign Out` action when authenticated. |
| `DiagnosticsSheet` | `diagnostics_sheet.dart` | Connection & `TENANT_CODE` diagnostics sheet bound to `AppTypography` (`helperText` LAN guide, `AppBottomSheetScaffold`). |
| `AppMetricTile` & `AppMoneyText` | `app_money_metric.dart` | `AppMetricTile` renders compact `12 dp` KPI card using `AppTypography.financialAmount` (`16 sp w700 tabularFigures`) and trailing `chevron_right_rounded` when `onTap != null`; `AppMoneyText` formats exact `Decimal` strings (`MoneyFormatter`) with `FontFeature.tabularFigures()` + Myanmar safety. |
| `AppReceiptShopHeader` & `AppReceiptWalletCard` | `app_receipt_sections.dart` | Receipt detail shop header and accepted wallet summary bound directly to `AppTypography.{body, caption, subsectionTitle}`. |
| `AppSectionHeader`, `AppSheetDragHandle`, `AppKeyValueRow` | `app_layout_primitives.dart` | `AppSectionHeader` (`sectionTitle` + `buttonLabel` action), `AppSheetDragHandle` (`36x4 dp`, `ExcludeSemantics`), and `AppKeyValueRow` (`2.0x` safe ledger key-value layout). |
| `AppEmptyState`, `AppErrorBanner`, `AppOfflineBanner`, `AppLoadingState` | `app_feedback.dart` | Semantic loading live region, centered empty state with recovery CTA, high-contrast inline error banner (`>= 48dp` dismiss/retry targets + optional localized `requestId` caption), and non-blocking opaque `loyaltySoft` offline/reconnecting strip. |

---

## 6. Screen Architecture & Consistency Checklist (`ADR-0013` + `ADR-0021`)

1. **Splash (`SplashScreen` in `app_router.dart`)**: Calm centered storefront squircle (`48x48`, `accentSoft` + `accentSoftBorder`) above `AppLoadingState` while restoring sessions; renders a balanced top utility bar (`EN`/`မြန်မာ` pill chips + `PreferencesAppBarButton`) and poised recovery `AppCard` (`AppErrorBanner`, primary `Retry`, secondary `Back to Sign In`) on transient cold-start network/server failures without wiping stored tokens (`0` `BackdropFilter`s).
2. **Authentication (`/login`, `LoginScreen`)**:
   - Balanced top utility bar (`EN`/`မြန်မာ` pill `ChoiceChip`s on leading edge, `PreferencesAppBarButton` on trailing edge), centered storefront brand hero (`52x52` squircle, `pageTitle`, `subsectionTitle`, `caption`), and clean `AppCard` form (`maxWidth: 440`, `AppSpacing.lg` padding, `0` `BackdropFilter`s).
   - **Customer-Only Login (`Phone Number + Passcode`)** bound to build-configured `TENANT_CODE` (validated server-side; zero Domain Code input and zero Staff mode toggle per `ADR-0013`).
3. **Customer Portal (`/portal/*` via `PortalShellScreen`)**:
   - **Overview (`PortalOverviewScreen`)**: Flat Outstanding Balance hero `AppCard` (`displayHero` total, credit utilization progress bar, `primary` CTA only when balance is due / `tertiary` when settled), 2-up `Loyalty Points` (interactive with chevron) & `Credit Limit` `AppMetricTile`s, quiet `surfaceSubtle` customer account strip, and flat `Recent Invoices` rows with disclosure chevrons.
   - **Invoices & Detail (`PortalInvoicesScreen`, `PortalInvoiceDetailScreen`)**: Instant Myanmar-safe `AppSearchField` (`buildMyanmarSearchMatch` with `Clear Search` empty-state recovery), single-row horizontal `FilterChip` strip (`showCheckmark: false`, wrapping at `> 1.35x` scale), compact `< 110 dp` flat `AppCard` rows with disclosure chevrons, and `PortalInvoiceDetailScreen` (`AppGlassAppBar`, recessed `surfaceSubtle` financial breakdown, line items, and payment allocations).
   - **Receipts & Detail (`PortalReceiptsScreen`, `PortalReceiptDetailScreen`)**: Instant Myanmar-safe `AppSearchField` (`buildMyanmarSearchMatch` with `Clear Search` empty-state recovery), compact `< 110 dp` flat `AppCard` rows with neutral `36x36` method icon wells and disclosure chevrons, and `PortalReceiptDetailScreen` (`AppGlassAppBar`, `AppReceiptShopHeader`, recessed `surfaceSubtle` payment metadata box, `AppReceiptWalletCard`, and `MergeSemantics` invoice allocation rows).
   - **Loyalty (`PortalLoyaltyScreen`)**: Flat hero wallet `AppCard` (`32x32` neutral `surfaceSubtle` star icon well + `displayHero` points), 2-up `Lifetime Earned` & `Lifetime Redeemed` `AppMetricTile`s, and chronological ledger rows (`36x36` neutral `surfaceSubtle` directional icon well + single semantic signed points delta).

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
- **Route & Sheet Choreography**: `AppTheme` wires `LiquidMistPageTransitionsBuilder` for iOS and Android, and `app_router.dart` uses `buildLiquidMistPage` on invoice and receipt detail routes (`260ms` enter / `160ms` exit, subtle `4dp` vertical settle + opacity fade, preserving native iOS swipe-back via `route.popGestureInProgress`). `showAppGlassModalBottomSheet` passes `sheetAnimationStyle: AppMotion.sheetAnimationStyle(context)` (`240ms` enter / `160ms` exit) without animating `BackdropFilter` sigma. `MaterialApp.router` uses `themeAnimationDuration: AppMotion.normal` (`200ms`).
- **Component Feedback & Reduced Motion**: `AppStatusBadge` animates tone colors calmly (`AppMotion.feedback`), `AppButton` uses `AppMotion.micro` + `AnimatedSwitcher`, `AppSearchField` smoothly swaps its clear affordance via `AnimatedSwitcher` (`AppMotion.micro`), and `AppFloatingNavCapsule` animates active tab selection (`AppMotion.fast`, `AppMotion.curveStandard`). When `MediaQuery.disableAnimationsOf(context)` is `true`, durations collapse to `Duration.zero`, sheets use `AnimationStyle.noAnimation`, `AppGlassSurface` falls back to opaque surfaces, and `AppLoadingState` / `AppButton` loading indicators render as static progress rings (`value: 0.72..0.75`).
