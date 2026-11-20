# Retail ERP Mobile — Unified Design System (`DESIGN.md`)

This specification defines the mandatory visual language, Material 3 design tokens, typography, layout rhythm, accessibility rules, and shared UI component catalog for the entire `apps/mobile` Flutter application (iOS and Android). Every screen in both **Milestone 6B (Customer Portal)** and **Milestone 6A (Staff Mobile POS, Stock, Invoices & Receipts)** must be composed using this design system to ensure a cohesive, trustworthy, fast-scanning experience across the entire app.

---

## 1. Visual Identity & Principles

- **Design Concept**: **Precision Retail Industrial Ledger** — crisp daylight readability at an electronics shop counter, high-contrast ledger clarity for invoices and balances, and calm zero-clutter surfaces.
- **Zero Financial Ambiguity**: Monetary totals, unit prices, discounts, quantities, and loyalty points always render with **tabular numerals** (`FontFeature.tabularFigures()`) and exact backend-provided decimal scale (e.g., `MMK` 0 decimals, `USD` 2 decimals).
- **Accessible by Construction**: Minimum `48 x 48 dp` interactive touch targets, WCAG AA text contrast (`>= 4.5:1`), explicit semantic labels for screen readers, non-color-only status indicators (icon + text), and layout resilience up to `2.0x` system text scaling.
- **Flat Surface Hierarchy**: `1 dp` hairline borders over subtle canvas shifts instead of heavy drop shadows, mirroring the clean architectural discipline of the Staff Admin Web ERP.

---

## 2. Color Tokens (Light & Dark Material 3)

| Token Name           | Role                                          | Light Mode | Dark Mode |
| :------------------- | :-------------------------------------------- | :--------- | :-------- |
| `canvas`             | Root `Scaffold` background                    | `#F8FAFC`  | `#0B1120` |
| `surface`            | Elevated card & sheet background              | `#FFFFFF`  | `#111827` |
| `surfaceSubtle`      | Summary band / filter bar / secondary fill    | `#F1F5F9`  | `#1E293B` |
| `border`             | `1 dp` hairline card & divider border         | `#E2E8F0`  | `#1F2937` |
| `controlBorder`      | Interactive input, chip, dropdown & button border | `#768496` | `#64748B` |
| `primary`            | Brand Slate-Navy headers, active nav, primary CTA | `#0F172A` | `#F8FAFC` |
| `onPrimary`          | Text/icon on `primary` fill                   | `#FFFFFF`  | `#0F172A` |
| `accent`             | Interactive links, active segments, secondary CTA | `#1D4ED8` | `#60A5FA` |
| `accentSoft`         | Subtle highlight tint for selected states     | `#EFF6FF`  | `#172554` |
| `loyalty` / `warning`| Loyalty points, low-stock warnings, offline banner | `#92400E` | `#F59E0B` |
| `loyaltySoft`        | Warning / Loyalty badge fill                  | `#FEF3C7`  | `#451A03` |
| `success`            | Paid / Finalized / Restored status            | `#047857`  | `#34D399` |
| `successSoft`        | Success badge fill                            | `#ECFDF5`  | `#064E3B` |
| `danger`             | Overdue, Voided, Destructive CTA, validation error | `#B91C1C` | `#F87171` |
| `onDanger`           | Text/icon on `danger` destructive CTA fill    | `#FFFFFF`  | `#0F172A` |
| `dangerSoft`         | Error banner & destructive badge fill         | `#FEF2F2`  | `#450A0A` |
| `textPrimary`        | Headings, primary values, ledger numbers      | `#0F172A`  | `#F8FAFC` |
| `textSecondary`      | Subtitles, field labels, metadata             | `#475569`  | `#CBD5E1` |
| `textMuted`          | Captions, timestamps, empty-state hints       | `#526071`  | `#94A3B8` |

> Contrast verification: `#475569` on `#FFFFFF` (`7.58:1`), `#526071` on `#F1F5F9` (`5.86:1`), `#92400E` on `#FEF3C7` (`6.37:1`), `#047857` on `#ECFDF5` (`5.21:1`), `#B91C1C` on `#FEF2F2` (`5.91:1`), `#768496` on `#FFFFFF` (`3.81:1` >= 3.0:1 non-text border).

---

## 3. Typography & Numeric Discipline

- **Font Family**: Native platform sans (`Roboto` on Android, `.SF Pro` on iOS) cleanly mapped via Material 3 `TextTheme`.
- **Tabular Figures Rule**: All currency figures, invoice totals, balance due KPIs, quantities, and loyalty point numbers apply `fontFeatures: [FontFeature.tabularFigures()]`.

| Token          | Size / Line Height | Weight      | Tracking | Usage                                   |
| :------------- | :----------------- | :---------- | :------- | :-------------------------------------- |
| `displayHero`  | `28 / 34 sp`       | `w700`      | `-0.5`   | KPI hero balance (`125,000 MMK`)        |
| `pageTitle`    | `20 / 26 sp`       | `w700`      | `-0.2`   | App bar & screen titles                 |
| `sectionTitle` | `16 / 22 sp`       | `w600`      | `0`      | Card titles & `AppSectionHeader`        |
| `bodyStrong`   | `14 / 20 sp`       | `w600`      | `0`      | Row titles, invoice `#`, SKUs           |
| `body`         | `14 / 20 sp`       | `w400`      | `0`      | Standard copy & descriptions            |
| `label`        | `12 / 16 sp`       | `w600`      | `0.2`    | Input labels, chips, status pills       |
| `caption`      | `12 / 16 sp`       | `w400`      | `0.1`    | Timestamps, branch codes, subtitles     |

---

## 4. Spacing, Radii & Layout Grid

- **Spacing Scale (`AppSpacing`)**: `xs = 4`, `sm = 8`, `md = 12`, `lg = 16`, `xl = 20`, `xxl = 24`, `xxxl = 32` (all multiples of `4 dp`).
- **Corner Radii (`AppRadius`)**:
  - Cards & Sheets: `12 dp` (bottom sheets top corners `20 dp`)
  - Buttons & Inputs: `10 dp`
  - Metric Icon Containers: `8 dp`
  - Status Pills / Filter Chips: `999 dp`
- **Screen Padding**: Standard `16 dp` horizontal scroll margin (`20 dp` on compact auth card interiors). Vertical section gap `16 dp`; item list gap `12 dp`.
- **Navigation Shell**: Both Customer Portal (`Overview`, `Invoices`, `Receipts`, `Loyalty`) and Staff Mobile (`POS`, `Stock`, `Invoices`, `Receipts`) share a Material 3 `NavigationBar` (`height: 80`, `selectedIndex`, crisp icons + short always-visible labels).

---

## 5. Mandatory Shared Component Registry (`lib/core/widgets/`)

No feature screen may invent bespoke card shells, custom buttons, unstyled text fields, or raw status badges. Every view must compose from these shared widgets:

| Component              | File                      | Contract & Behavior                                                                                       |
| :--------------------- | :------------------------ | :-------------------------------------------------------------------------------------------------------- |
| `AppCard`              | `app_card.dart`           | `surface` fill, `1 dp` `border` outline, `12 dp` radius, optional `onTap` InkWell (`>= 48dp` target).     |
| `AppButton`            | `app_button.dart`         | `primary`, `secondary`, `destructive`, `ghost` variants; `minHeight: 48 dp`; built-in `isLoading` spinner.|
| `AppTextField`         | `app_text_field.dart`     | Explicit top `Label` text + accessible `InputDecoration`, `10 dp` radius, prefix/suffix icon slots, error text. |
| `AppStatusBadge`       | `app_status_badge.dart`   | Always pairs a semantic `IconData` + text label (`FINALIZED`, `MIGRATED`, `VOIDED`, `POSTED`, `LOW STOCK`).|
| `AppMetricTile`        | `app_metric_tile.dart`    | Compact KPI card displaying label, tabular hero value (often via `AppMoneyText`), optional hint & accent bar.|
| `AppMoneyText`         | `app_money_text.dart`     | Formats raw decimal string cleanly with `FontFeature.tabularFigures()`, minus sign handling, and currency code.|
| `AppSectionHeader`     | `app_section_header.dart` | Left `sectionTitle` + optional right `TextButton` (`minHeight: 48 dp`) for "View All" / actions.          |
| `AppKeyValueRow`       | `app_key_value_row.dart`  | Two-column responsive ledger row (label left, tabular value right, safe wrapping at `2.0x` font scale).  |
| `AppEmptyState`        | `app_feedback.dart`       | Centered icon badge, clear headline, actionable guidance, optional `AppButton` retry/reset action.        |
| `AppErrorBanner`       | `app_feedback.dart`       | High-contrast `dangerSoft` card with error icon, message from `AppFailure`, and `Retry` action.           |
| `AppOfflineSyncBanner` | `app_feedback.dart`       | High-visibility `loyaltySoft` banner displaying queued offline POS checkout count + 1-tap `Sync Pending`. |
| `AppLoadingState`      | `app_feedback.dart`       | Clean centered spinner + screen-reader `Semantics(label: ...)` progress label.                            |

---

## 6. Screen Architecture & Consistency Checklist

1. **Authentication (`/login`, `/select-tenant`)**:
   - Unified clean card layout centered inside `SafeArea` + scrollable viewport.
   - `SegmentedButton` switching between **Customer Portal** (default per `ADR-0008`: Tenant Shop Code, Phone, Passcode) and **Staff Mode** (Work Email, Password).
   - Shared `AppTextField`, `AppButton`, `AppErrorBanner`.
2. **Customer Portal (`/portal/*` — Milestone 6B)**:
   - AppBar displays shop name + customer code/name + sign-out button (`>= 48x48dp` target with tooltip & semantic label).
   - **Overview**: Hero KPI `AppMetricTile` grid (Outstanding Balance, Loyalty Points, Credit Limit) + recent open invoices & quick actions.
   - **Invoices & Detail**: Horizontal filter chips (`All`, `Unpaid Only`, `Finalized`, `Migrated`), `AppCard` rows with `AppStatusBadge` + `AppMoneyText`, detail view with line items, discounts, and payment allocations (`AppKeyValueRow`).
   - **Receipts & Detail**: Receipt number, payment method pill, amount, issued timestamp, and allocated invoice breakdown.
   - **Loyalty**: Hero balance card, lifetime earned vs. redeemed `AppMetricTile`s, chronological transaction ledger (`EARN`, `REDEEM`, `CLAWBACK`, `EXPIRE`, `ADJUST`).
3. **Staff Mobile (`/staff/*` — Milestone 6A)**:
   - AppBar displays active branch badge + staff email + switch shop / sign-out menu.
   - **POS**: `AppOfflineSyncBanner` when queued offline checkouts exist (`Idempotency-Key` preserved across retries), branch & customer selectors, product search & quick add-to-cart, server `POST /api/v1/sales/calculate` summary card, tender picker (`CASH`, `CARD`, `BANK_TRANSFER`, `MOBILE_WALLET`), atomic checkout CTA.
   - **Stock**: Product search, `Low Stock Only` filter pill, per-branch on-hand / reserved / available tabular quantities, `AppStatusBadge` low-stock indicator, and modal bottom sheet stock adjustment (`Idempotency-Key`).
   - **Invoices & Receipts**: Live tenant invoice & receipt lookup lists + detail sheets reusing the exact same ledger components (`AppCard`, `AppStatusBadge`, `AppMoneyText`, `AppKeyValueRow`).
