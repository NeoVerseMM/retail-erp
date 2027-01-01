# ADR-0027: Vela Unified Mobile Design System (`vela_mobile_core`) & Mobile Clean Architecture

**Status:** Accepted  
**Date:** 2026-12-29  
**Extends:** [ADR-0008](./ADR-0008-web-admin-only-and-mobile-customer-portal.md), [ADR-0013](./ADR-0013-domain-code-web-auth-no-switching-and-customer-only-mobile.md), [ADR-0014](./ADR-0014-standardized-money-quantity-and-wac-precision.md), [ADR-0018](./ADR-0018-high-precision-unit-conversions-and-quantity-scales.md), [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md), [ADR-0025](./ADR-0025-vela-multi-shop-customer-wallet-and-store-readiness.md), [ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md)

---

## Context

Following [ADR-0023](./ADR-0023-web-only-liquid-mist-and-independent-flutter-design-system.md) (decoupling Flutter from Web Liquid Mist) and [ADR-0026](./ADR-0026-mobile-core-workspace-and-vela-pos-offline-architecture.md) (introducing the `apps/pubspec.yaml` Dart Pub Workspace with `apps/mobile_core`, `apps/mobile`, and `apps/mobile_pos`), both native Flutter applications — **Vela** (`apps/mobile`, Customer App) and **Vela POS** (`apps/mobile_pos`, Offline Staff POS) — need a single, authoritative native Material 3 UI kit inside `vela_mobile_core`.

Field testing across compact Myanmar Android phones (`320–360 dp`), mainstream phones (`390–430 dp`), and POS counter tablets (`600–1200 dp`) surfaced five concrete requirements that must be standardized once in `apps/mobile_core`:

1. **Proportionate Responsive Scaling:** Fixed widget, icon, and font dimensions looked oversized on compact Android handsets and cramped or sparse on tablets.
2. **QR-First Member Pass:** Scanning 1D Code-128B barcodes from glossy customer phone screens on mobile POS cameras had lower hit rates than 2D QR codes. Both apps must standardize on `vela://member/<CUST-CODE>` QR codes rendered on a guaranteed pure-white quiet zone.
3. **Dropdown Filters Over Cramped Filter Chips:** Multi-status Invoice, Receipt, and Sales History lists wrapped or scrolled awkwardly with horizontal chip strips, especially with longer Myanmar labels.
4. **Clear Navigation & Modal Discipline:** Heavy multi-section settings, profile, and operational screens were accumulating inside nested modal bottom sheets instead of pushed full pages with predictable back navigation.
5. **Reusable Shared Primitives Without Duplication:** Both apps duplicated buttons, cards, status badges, dialogs, snackbars, shimmer skeletons, empty/error states, settings rows, and `go_router` page transitions.

---

## Decision

### 1. Unified `vela_mobile_core` Design System (`ADR-0023` Compliant)

All shared mobile UI tokens, responsive scaling helpers, motion primitives, dialogs, and reusable widgets live in `apps/mobile_core/lib/` and are consumed by both `apps/mobile` and `apps/mobile_pos`:

- **100% Opaque Native Material 3:** Built strictly on `material_ui` tonal surfaces with **zero** `BackdropFilter` blur layers and **zero** coupling to Web `packages/design-tokens` (`ADR-0023`).
- **Brand & Accessibility Invariants:**
  - Duwun Star Royal Indigo (`#2D43D6`) primary identity across Light, Dark, High-Contrast Light, and High-Contrast Dark schemes.
  - WCAG 2.1 AA contrast (`>= 4.5:1` text, `>= 3.0:1` UI boundaries) and automatic `controlBorder` outlines under `context.isHighContrast`.
  - Myanmar Unicode script safety (`NotoSansMyanmar` fallback, `>= 1.6` line height, `0` letter spacing) whenever `locale == MY` or `VelaConstants.containsMyanmar(text)` matches.
  - `>= 48 dp` accessible interactive touch target floor on every button size (`compact`, `standard`, `large`), dropdown trigger, popup item, dialog action, settings tile, and copy pill.
  - Full OS Reduce Motion parity (`AppMotion.shouldReduceMotion(context)` -> `Duration.zero`, static `0.72` progress indicators, static tonal shimmer blocks, zero slide/scale motion).
  - Exact `Decimal` arithmetic (`package:decimal`) for money and quantities — never `double`.

### 2. Responsive Scaling Contract (`VelaResponsiveData` & `VelaResponsiveContainer`)

`VelaResponsiveData.of(context)` (and `context.velaResponsive`, `context.velaFont(...)`, `context.velaIcon(...)`) computes deterministic scaling from `MediaQuery.sizeOf(context)` while leaving Flutter's `MediaQuery.textScalerOf(context)` intact so OS accessibility font scaling is never suppressed:

| `VelaScreenClass` | Viewport Width | `scale` | `pagePadding` | `cardPadding` | `sectionGap` | `gridColumns` | `qrSize()` |
| :-- | :-- | :-- | :-- | :-- | :-- | :-- | :-- |
| `compactPhone` | `< 360 dp` | `0.86` | `10 dp` | `10 dp` | `10 dp` | `2` | `168 dp` |
| `phone` | `360–419 dp` | `0.90` | `12 dp` | `12 dp` | `12 dp` | `2` | `196 dp` |
| `largePhone` | `420–599 dp` | `0.93` | `14 dp` | `12 dp` | `12 dp` | `2` | `196 dp` |
| `tablet` | `600–899 dp` | `0.94` | `16 dp` | `14 dp` | `14 dp` | `3` | `224 dp` |
| `desktop` | `>= 900 dp` | `0.96` | `18 dp` | `14 dp` | `14 dp` | `4` | `224 dp` |

- **Clamped Scaling:** `fontSize(base, min: 11, max: 36)` and `iconSize(base, min: 14, max: 40)` prevent typography or icons from looking oversized on `360 dp` Android phones or undersized on counter tablets.
- **Centered Wide Layouts:** `VelaResponsiveContainer` constrains content to canonical max widths (`VelaConstants.maxFormWidth = 560`, `maxDetailWidth = 760`, `maxShellContentWidth = 840`) with adaptive `screenPadding`.

### 3. Sheet vs. Pushed Page vs. Dialog Navigation Policy

To eliminate nested bottom-sheet clutter and keep mobile navigation predictable across Android and iOS:

| Presentation Surface | When to Use | Canonical Primitive |
| :-- | :-- | :-- |
| **Pushed Full Page** | Multi-section views, settings hubs, detail ledgers (Invoice/Receipt detail, Profile & Preferences page, Diagnostics, Printer Setup, Shift Summary, Stock Count Detail, Owner Console), forms with multiple inputs, or any destination benefiting from deep links & OS back gesture. | `buildVelaTransitionPage` (`VelaTransitionType.slideFade`, `sharedAxisY`, `fadeScale`, or `platform`) |
| **Opaque Modal Bottom Sheet** | Single-purpose contextual preview or lightweight 1-step picker with minimal or zero keyboard input (e.g., Member Pass QR quick-show, UOM picker, Held Carts quick list, quick branch/shop switch). Never nest a sheet inside another sheet. | Standard opaque Material 3 `showModalBottomSheet` (zero `BackdropFilter`, `AppMotion.sheetAnimationStyle`) |
| **Opaque Material 3 Dialog** | Blocking binary confirmation (`showVelaConfirmDialog`), concise alert (`showVelaAlertDialog`), single-field validated prompt (`showVelaPromptDialog`), or non-interactive operation lock (`showVelaLoadingDialog`). | `apps/mobile_core/lib/dialogs/vela_dialogs.dart` (`AppRadius.dialog = 24 dp`, `>= 48 dp` actions) |
| **Floating Feedback Toast** | Non-blocking confirmation or recoverable error feedback (`Copied`, `Saved`, `Sync failed`). | `VelaSnackBar.show` (`VelaStatusTone`) |

### 4. Member Pass QR Code Contract (`VelaQrCodeCard`)

- Customer Member Pass surfaces replace legacy 1D barcodes with `VelaQrCodeCard` powered by `qr_flutter` (`QrErrorCorrectLevel.M`, `gapless: true`).
- **Canonical Payload:** `VelaQrCodeCard.buildMemberQrPayload(customerCode)` normalizes Myanmar digits (`၀`–`၉` -> `0`–`9`), trims whitespace, uppercases, and emits `vela://member/<CUST-CODE>` (for example, `vela://member/CUST-DW-001`), matching `Vela POS`'s `ScanResultParser` 1:1.
- **Optical Scanner Contrast Guarantee:** QR modules render in solid `#0F172A` inside a guaranteed-opaque `#FFFFFF` quiet-zone pad (`14 dp` padding) in **all** color schemes including Dark Mode and High Contrast Mode.
- **Ergonomics:** Responsive QR size (`168` / `196` / `224 dp`), selectable tabular human-readable code underneath, accessible `Semantics`, and an optional 1-tap `Copy Code` `VelaButton`.

### 5. Dropdown Filter Standard (`VelaDropdownFilter<T>`)

- Filterable ledger views (Customer Invoices, Receipts, Loyalty history, POS Sales History, Stock Counts) standardize on `VelaDropdownFilter<T>` rather than horizontally overflowing chip strips.
- **Contract:** `>= 48 dp` tactile rounded trigger (`AppRadius.control`), leading filter icon, active label + optional tabular count badge, automatic active Royal Indigo highlight (`accentSoft` / `accent` border), and an opaque Material 3 popup menu (`>= 48 dp` item height) with checkmarks and counts.

### 6. Clean Architecture Module Layout Across `apps/mobile_core`, `apps/mobile`, and `apps/mobile_pos`

```text
apps/
├── mobile_core/lib/                 # Shared Design System & Pure Mobile Foundation
│   ├── constants/vela_constants.dart      # Layout, pagination, timeouts, QR & Myanmar constants
│   ├── enums/vela_enums.dart              # Shared screen, tone, button, dialog, transition & permission enums
│   ├── responsive/vela_responsive.dart    # VelaResponsiveData, BuildContext ext, VelaResponsiveContainer
│   ├── animations/vela_animations.dart    # buildVelaTransitionPage, VelaScaleTap, VelaAnimatedSwitch, VelaFadeSlideIn
│   ├── dialogs/vela_dialogs.dart          # Confirm, Alert, Prompt (owned controller), Loading, VelaSnackBar
│   ├── widgets/                           # Modular M3 UI kit + VelaBrandMark
│   │   ├── vela_widgets.dart              # Barrel export for shared UI kit
│   │   ├── vela_api_logs_screen.dart      # User-friendly local SQLite API Activity Logs viewer
│   │   ├── vela_bottom_nav_bar.dart       # Compact concentric floating capsule dock (28/24+4dp EN, 30/26+4dp MY, filled active icons)
│   │   ├── vela_button.dart               # Sleek compact capsule button (34/38/44dp visual inside >=48dp touch floor)
│   │   ├── vela_card.dart                 # Opaque tonal card + VelaSectionHeader
│   │   ├── vela_dropdown_filter.dart      # Tactile M3 dropdown filter
│   │   ├── vela_qr_code_card.dart         # Scannable Member Pass QR card
│   │   ├── vela_loading.dart              # Spinner + Reduce-Motion-safe shimmer skeletons
│   │   ├── vela_feedback.dart             # Empty & Error states with copyable requestId
│   │   ├── vela_settings.dart             # Grouped settings container & >=48dp tiles
│   │   └── vela_status_badge.dart         # Semantic WCAG AA pill badges
│   ├── theme/                             # AppTokens, AppSemanticColors, AppTypography, AppTheme, AppMotion
│   ├── format/ & money/                   # DateFormatter, Myanmar search, Decimal MoneyFormatter
│   ├── logging/                           # AppLogger + SqliteVelaApiLogStore (local sanitized API log DB)
│   ├── network/, printing/, security/, preferences/
│
├── mobile/lib/                      # App 1: Vela (Customer App — INTERNET-only, strict customer scope)
│   ├── core/                              # Customer config, API client, l10n, router
│   └── features/<feature>/                # domain/ (models + repository ports), data/, presentation/
│
└── mobile_pos/lib/                  # App 2: Vela POS (Staff & Offline POS — camera/BT/LAN permissions)
    ├── core/                              # Staff config, API client, preferences
    └── features/<feature>/                # domain/ (Decimal cart + ports), data/ (SQLite + remote), presentation/
```

Dependency direction is strictly acyclic:
`presentation -> domain <- data`, and both apps depend only downward on `vela_mobile_core`. Neither `apps/mobile` nor `apps/mobile_pos` may import from each other, and `apps/api` remains the sole authority for all business rules, pricing, tax, discounts, stock, and tenant isolation (`ADR-0008`, `ADR-0013`).

---

## Consequences

- **Positive:**
  - Consistent native Material 3 craft, proportionate typography/iconography, and accessible touch targets across `Vela` and `Vela POS` from `320 dp` phones to `1200 dp` POS tablets.
  - Reliable counter scanning via standardized `vela://member/<CUST-CODE>` 2D QR codes in both Light and Dark themes.
  - Cleaner invoice and sales filtering via `VelaDropdownFilter<T>` without cramped Myanmar chip wrapping.
  - Reduced duplicated UI code and enforced controller lifecycle hygiene (e.g., `showVelaPromptDialog` owns and disposes its `TextEditingController`).
- **Negative / Trade-offs:**
  - Existing app-local widgets in `apps/mobile/lib/core/widgets/` (`AppButton`, `AppCard`, `MemberPassSheet`, etc.) will migrate incrementally to `vela_mobile_core` primitives rather than in a single risky big-bang rewrite.

## Alternatives Considered

1. **Keep Separate UI Kits in `apps/mobile` and `apps/mobile_pos`:** Rejected — led to visual drift, duplicated accessibility fixes, and inconsistent Myanmar line-height handling across the two apps.
2. **Use `LayoutBuilder` Per-Screen Breakpoints Without a Shared `VelaResponsiveData` Scale:** Rejected — left icon and font sizes uncoordinated across widgets and encouraged magic numbers in feature screens.
3. **Retain 1D Code-128B Barcode for Member Pass:** Rejected — 2D QR codes with `QrErrorCorrectLevel.M` and a pure-white quiet zone scan faster and at wider angles on phone-camera POS terminals.
