# Retail ERP Mobile — Unified Design System (`DESIGN.md`)

This specification defines the mandatory visual language, Material 3 design tokens, typography, layout rhythm, accessibility rules, and shared UI component catalog for the entire `apps/mobile` Flutter application (iOS and Android). Every screen in both **Milestone 6B (Customer Portal)** and **Milestone 6A (Staff Mobile POS, Stock, Invoices & Receipts)** must be composed using this design system to ensure a cohesive, trustworthy, fast-scanning experience across the entire app.

---

## 1. Visual Identity & Principles

- **Design Concept**: **Precision Retail Industrial Ledger** — crisp daylight readability at an electronics shop counter, high-contrast ledger clarity for invoices and balances, and calm zero-clutter surfaces.
- **Zero Financial Ambiguity**: Monetary totals, unit prices, discounts, quantities, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) and exact backend-provided decimal scale (e.g., `MMK` 0 decimals, `USD` 2 decimals).
- **Accessible by Construction**: Minimum `48 x 48 dp` interactive touch targets, WCAG AA text contrast (`>= 4.5:1`), explicit semantic labels for screen readers, non-color-only status indicators (icon + text), and layout resilience up to `2.0x` system text scaling.
- **Flat Surface Hierarchy**: `1 dp` hairline borders over subtle canvas shifts instead of heavy drop shadows, mirroring the clean architectural discipline of the Staff Admin Web ERP.

### Human-Centered Quality Gate

Every screen serves an identifiable retail task, not a visual trend. A user must be able to identify where they are, what needs attention, and the next safe action at a glance. Use platform-native navigation, task-relevant hierarchy, and shared semantic components; do not add gradients, glass effects, decorative charts, generic metric cards, or extra rounded containers unless they improve a documented task. Gallery references can inform visual tone only—they never replace usability, accessibility, Myanmar typography, or operational state design.

---

## 2. Color Tokens (Light & Dark Material 3)

| Token Name           | Role                                          | Light Mode | Dark Mode |
| :------------------- | :-------------------------------------------- | :--------- | :-------- |
| `canvas`             | Tier 0 Root `Scaffold` background             | `#F3F6FB`  | `#070B14` |
| `surface`            | Tier 1 Elevated card, nav & sheet background  | `#FFFFFF`  | `#101829` |
| `surfaceSubtle`      | Tier 2 Summary band, search bar, metric strip | `#EBF1F8`  | `#19243B` |
| `border`             | `1 dp` hairline card & divider border         | `#E2E8F2`  | `#24324D` |
| `controlBorder`      | Interactive input, chip, dropdown & button border | `#6E7D91` | `#4B6082` |
| `primary`            | Modern Electric Blue primary CTA & brand badge | `#2563EB` | `#2563EB` |
| `onPrimary`          | Text/icon on `primary` fill                   | `#FFFFFF`  | `#FFFFFF` |
| `accent`             | Interactive links, active nav, selected chips, totals | `#1D4ED8` | `#60A5FA` |
| `accentSoft`         | Subtle highlight tint for selected states     | `#E8F0FE`  | `#162A4F` |
| `loyalty` / `warning`| Loyalty points, low-stock warnings, offline banner | `#92400E` | `#FBBF24` |
| `loyaltySoft`        | Warning / Loyalty badge fill                  | `#FEF3C7`  | `#362106` |
| `success`            | Paid / Finalized / Restored status            | `#047857`  | `#34D399` |
| `successSoft`        | Success badge fill                            | `#ECFDF5`  | `#083529` |
| `danger`             | Overdue, Voided, Destructive CTA, validation error | `#C81E1E` | `#F87171` |
| `onDanger`           | Text/icon on `danger` destructive CTA fill    | `#FFFFFF`  | `#0B1220` |
| `dangerSoft`         | Error banner & destructive badge fill         | `#FEF2F2`  | `#3D1218` |
| `textPrimary`        | Headings, primary values, ledger numbers      | `#0B1220`  | `#F1F5F9` |
| `textSecondary`      | Subtitles, field labels, metadata             | `#475569`  | `#CBD5E1` |
| `textMuted`          | Captions, timestamps, empty-state hints       | `#526071`  | `#94A3B8` |

> Contrast verification: `#FFFFFF` on `#2563EB` (`5.17:1` AA), `#1D4ED8` on `#FFFFFF` (`6.70:1` AA), `#60A5FA` on `#101829` (`6.77:1` AA), `#60A5FA` on `#162A4F` (`5.61:1` AA), `#475569` on `#FFFFFF` (`7.58:1` AA), `#CBD5E1` on `#101829` (`11.8:1` AA), `#94A3B8` on `#19243B` (`5.17:1` AA), `#92400E` on `#FEF3C7` (`6.37:1` AA), `#FBBF24` on `#362106` (`9.2:1` AA).

---

## 3. Typography & Numeric Discipline

- **Font Family**: Native platform sans (`Roboto` on Android, `.SF Pro` on iOS) cleanly mapped via Material 3 `TextTheme`, paired with Myanmar Unicode font fallbacks (`Pyidaungsu`, `Noto Sans Myanmar`, `Myanmar Sangam MN`).
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `fontFeatures: [FontFeature.tabularFigures()]` across both English (`EN`) and Myanmar (`MY`) locales.
- **Myanmar Unicode Typography & Bilingual Master Data (`Milestone 7`)**:
  - When active locale is `MY` or rendering bilingual master-data strings (`name` / `nameSecondary`), labels, titles, and body text apply relaxed line height (`height >= 1.55`, standardized at `1.6`) so stacked Burmese consonants, medials, and upper/lower diacritics (`်`, `့`, `ြ`, `ွ`, `ှ`) never clip vertically.
  - Bilingual master data (`Tenant`, `Product`, `Category`, `Unit`, `Customer`, `Branch`) renders primary `name` followed by an optional muted `nameSecondary` line (omitted if empty or identical to `name`), wrapping cleanly up to `2.0x` system text scaling.

| Token          | Size / Line Height | Weight      | Tracking | Usage                                   |
| :------------- | :----------------- | :---------- | :------- | :-------------------------------------- |
| `displayHero`  | `24 / 30 sp`       | `w700`      | `-0.5`   | KPI hero balance (`125,000 MMK`)        |
| `pageTitle`    | `18 / 23 sp`       | `w700`      | `-0.25`  | App bar & screen titles                 |
| `sectionTitle` | `15 / 20 sp`       | `w600`      | `-0.1`   | Card titles & `AppSectionHeader`        |
| `bodyStrong`   | `13.5 / 18 sp`     | `w600`      | `0`      | Row titles, invoice `#`, SKUs           |
| `body`         | `13.5 / 18 sp`     | `w400`      | `0`      | Standard copy & descriptions            |
| `label`        | `11.5 / 15 sp`     | `w600`      | `0.15`   | Input labels, chips, status pills       |
| `caption`      | `11.5 / 15 sp`     | `w400`      | `0.05`   | Timestamps, branch codes, subtitles     |

> In `MY` locale (`AppLocaleCode.my`) and bilingual master-data cells, line height scales cleanly to `1.6` (`>= 1.55`) while keeping `FontFeature.tabularFigures()` intact on numeric cells.

---

## 4. Spacing, Radii & Mobile-Native High-Density Layout Grid

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Corner Radii (`AppRadius`)**:
  - Cards & Sheets: `14 dp` (bottom sheets top corners `22 dp`)
  - Buttons & Inputs: `12 dp`
  - Metric Icon Containers: `10 dp`
  - Status Pills / Filter Chips: `999 dp`
- **Screen Padding & Density**: Standard `12 dp` horizontal mobile list margin (`14 dp` on auth form card interiors). Vertical section gap `8–10 dp`; high-density item list gap `6–8 dp`.
- **High-Density Mobile Patterns**:
  - **POS**: 1-line compact Branch/Customer strip + label-free search input (`Semantics`-labeled) + compact catalog rows with inline price/SKU and sticky floating cart bar.
  - **Stock**: Inline filter toolbar (search input + side-by-side branch dropdown & `Low Stock Only` chip at default scale) + compact 3-column metrics strip (`On Hand`, `Reorder`, `Avg Cost`) falling back to key-value rows at `> 1.35x` scale.
  - **Invoices & Receipts**: Compact 2-line fintech transaction rows with right-aligned bold tabular totals, status micro-badges, leading payment-method icon tile (receipts), and `accentStripeColor` cues for due/low-stock/in-cart items.
  - **Bottom Sheets**: `AppSheetDragHandle` top affordance with `10 dp` top sheet inset.
- **Navigation Shell**: Both Customer Portal (`Overview`, `Invoices`, `Receipts`, `Loyalty`) and Staff Mobile (`POS`, `Stock`, `Invoices`, `Receipts`) share a compact top-bordered Material 3 `NavigationBar` (`height: 62` EN / `72` MY, crisp `22 dp` icons + always-visible labels) and compact `56–58 dp` base AppBar.

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view must compose from these shared widgets:

| Component              | File                      | Contract & Behavior                                                                                       |
| :--------------------- | :------------------------ | :-------------------------------------------------------------------------------------------------------- |
| `AppCard`              | `app_card.dart`           | `surface` fill, `1 dp` `border` outline, `14 dp` radius, `12x10 dp` default padding, optional leading `accentStripeColor`, optional `onTap` InkWell (`>= 48dp` target). |
| `AppButton`            | `app_button.dart`         | `primary`, `secondary`, `destructive`, `ghost` variants; optional `compact` density; `MaterialTapTargetSize.padded` (`>= 48dp` tap target); `12 dp` corners; built-in `isLoading` spinner. |
| `AppTextField`         | `app_text_field.dart`     | Explicit semantic label + optional visible top label (`showVisibleLabel`), dense filled `surfaceSubtle` input, `12 dp` radius, prefix/suffix icon slots, error text. |
| `AppStatusBadge`       | `app_status_badge.dart`   | Compact pill pairing semantic `IconData` + text label (`FINALIZED`, `MIGRATED`, `VOIDED`, `POSTED`, `LOW STOCK`, `LIVE`, `UAT`, `DEMO`). |
| `AppBilingualName`     | `app_bilingual_name.dart` | Renders primary `name` + optional muted `nameSecondary` with `height >= 1.55` Myanmar fallback & `2.0x` scale wrap safety. |
| `PreferencesSheet`     | `preferences_sheet.dart`  | Accessible bottom sheet with drag handle (`>= 48dp` targets) for server-persisted `LIGHT`/`DARK`/`SYSTEM` theme & `EN`/`MY` language. |
| `AppMetricTile`        | `app_money_metric.dart`   | Compact KPI card (`10 dp` padding) displaying icon badge, label, tabular hero value, and optional hint. |
| `AppMoneyText`         | `app_money_metric.dart`   | Formats raw decimal string cleanly with `FontFeature.tabularFigures()`, minus sign handling, and currency code. |
| `AppSectionHeader`     | `app_layout_primitives.dart` | Left `sectionTitle` + optional right `TextButton` (`padded` tap target) for "View All" / actions. |
| `AppSheetDragHandle`   | `app_layout_primitives.dart` | Centered `36x4 dp` visual drag indicator for bottom sheets (`ExcludeSemantics`). |
| `AppKeyValueRow`       | `app_layout_primitives.dart` | Two-column responsive ledger row (`2 dp` vertical padding) with tabular numerals safe at `2.0x` font scale. |
| `AppEmptyState`        | `app_feedback.dart`       | Centered icon badge, clear headline, actionable guidance, optional `AppButton` retry/reset action. |
| `AppErrorBanner`       | `app_feedback.dart`       | High-contrast `dangerSoft` card with error icon, message from `AppFailure`, and `Retry` action. |
| `AppOfflineSyncBanner` | `app_feedback.dart`       | High-visibility `loyaltySoft` banner displaying queued offline POS checkout count + compact 1-tap `Sync Now`. |
| `AppLoadingState`      | `app_feedback.dart`       | Clean centered spinner + screen-reader `Semantics(label: ...)` progress label. |

---

## 6. Screen Architecture & Consistency Checklist

1. **Authentication (`/login`, `/select-tenant`)**:
   - Unified clean card layout centered inside `SafeArea` + scrollable viewport.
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
