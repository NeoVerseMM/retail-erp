# Cross-Platform Component Reference — Liquid Mist v3.0.0

Shared UI primitives across **Staff Admin Web Portal (`apps/web`)** and **Flutter Mobile (`apps/mobile`)**, enforcing WCAG 2.1 AA contrast, Global Rounded Geometry, Myanmar typography safety (`1.6` line height), and `ADR-0011` material separation.

Live interactive showcase: `/admin/design-system` (tabs: `Foundations & Tokens`, `Rounded Geometry`, `Live Components`, `Patterns & Cross-Platform`, `Guidelines & Governance`).

---

## 1. Component Parity & Corner Geometry Matrix

| Component                    | Web Primitive (`apps/web`)                                                                  | Flutter Primitive (`apps/mobile`)                                                           | Canonical Shape & Material                                                                                                                            |
| ---------------------------- | ------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------- | ----------------------------------------------------------------------------------------------------------------------------------------------------- |
| **Buttons**                  | `Button` (`src/components/ui/button.tsx`)                                                   | `AppButton` / `ThemeData` (`elevatedButtonTheme`, `outlinedButtonTheme`, `textButtonTheme`) | Capsule (`--radius-button` = `9999px` / `StadiumBorder`); icon buttons `50%` (`CircleBorder`); circular/pill FABs; 100% opaque                        |
| **Search Field**             | `SearchInput` (`src/components/ui/search-input.tsx`)                                        | `AppSearchField` (`lib/core/widgets/app_search_field.dart`)                                 | Full pill (`--radius-search` = `9999px`), leading search icon, comfortable padding, circular clear icon button, 100% opaque                           |
| **Text Input**               | `Input` (`src/components/ui/input.tsx`)                                                     | `AppTextField` (`lib/core/widgets/app_text_field.dart`)                                     | Web `10px` (`--radius-control-web`), Mobile `14px` (`AppRadius.control`), 100% opaque `--bg-input`                                                    |
| **Select & Textarea**        | `Select`, `Textarea` (`src/components/ui/select.tsx`, `textarea.tsx`)                       | `DropdownButtonFormField` / `AppTextField(maxLines)`                                        | Select `10px`, Textarea `14px` (`--radius-md`), 100% opaque                                                                                           |
| **Checkbox, Radio & Switch** | `Checkbox`, `Radio`, `Switch` (`src/components/ui/{checkbox,radio,switch}.tsx`)             | `Checkbox`, `Radio`, `Switch` (`app_theme.dart`)                                            | Checkbox `6px` (`--radius-checkbox`), Radio `50%` (`CircleBorder`), Switch capsule track (`pill`) + circle thumb                                      |
| **Navigation & Filters**     | `.erp-segmented`, `.erp-chip`, `.erp-tablist` / `.erp-tab` (`globals.css`), `FilterToolbar` | `SegmentedButton`, `Chip`, `NavigationBar` (`indicatorShape: StadiumBorder`)                | Capsule segmented track & filter chips (`pill`), understated capsule active tab/indicator (`pill`), `NavigationBar` 100% opaque in Wave 3A            |
| **Cards & Metrics**          | `Card` (`src/components/ui/card.tsx`), `MetricCard`, `ProductCard`                          | `AppCard`, `AppMoneyMetric` (`lib/core/widgets/`)                                           | `18px` (`--radius-card` / `AppRadius.card`), 100% opaque (`erp-surface-card`) — never nest cards around individual form fields                        |
| **Financial Tables**         | `ResponsiveTableWrapper` + `.responsive-table`                                              | High-density list rows inside `AppCard`                                                     | Outer container `18px` (`--radius-card`) with `overflow-x: auto` / `border-collapse: separate` corner clipping, crisp hairline row separators, opaque |
| **Dialogs & Drawers**        | `ModalDialog`, `SlideOverDrawer`                                                            | `Dialog` (`DialogThemeData`), `Drawer` (`BorderRadiusDirectional.horizontal(end: 24)`)      | Dialog `24px` (`--radius-dialog`), Drawer `24px` on exposed edge (flush `0` against screen edge / full-width below `32rem`)                           |
| **Bottom Sheets**            | `.erp-mist-overlay` specimen                                                                | `AppBottomSheetScaffold` + `bottomSheetTheme`                                               | Generous `28px` top corners (`--radius-sheet` / `AppRadius.sheet`), top chrome drag handle pill, opaque scrollable body                               |
| **Overlays & Toasts**        | `ToastProvider`, `.erp-mist-overlay` popovers, `CommandPalette`                             | `SnackBarThemeData`, `PopupMenuThemeData`, `TooltipThemeData`                               | Menus/Toasts/Snackbars `18px` (`--radius-lg`), Tooltips `10px` (`--radius-sm`); Web floating nav & overlays bounded by `<= 2` active blur regions     |

---

## 2. Geometry & Anti-Slop Checklist for New UI

1. Use `SearchInput` (`AppSearchField` on Flutter) for catalog/ledger searches — never build ad-hoc rounded text boxes with unaligned icons.
2. Keep form groups structured with spacing and typography inside one shared form surface; never wrap every `<Input>` / `<Select>` in its own bordered rounded card.
3. Preserve compact table density: apply `18px` rounding to the outer `.responsive-table` container and `StatusBadge` pills only on workflow state columns, never turning numeric/currency cells into pills.
4. Keep `<= 2` active `backdrop-filter` blur regions in any Web viewport (e.g., `AdminUtilityBar` + at most one floating nav/overlay/toast) and never place blur inside scrolling product or ledger lists.
