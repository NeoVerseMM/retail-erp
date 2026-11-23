/** Semantic version of the Retail ERP unified design system contract. */
export const DESIGN_SYSTEM_VERSION = "2.1.0" as const;

export interface FoundationSwatch {
  readonly id: string;
  readonly name: string;
  readonly hex: string;
  readonly role: string;
}

/** Exact 5-color foundation palette sampled from the approved Retail ERP design reference. */
export const foundationSwatches: readonly FoundationSwatch[] = [
  {
    id: "royal-indigo",
    name: "Royal Indigo",
    hex: "#2D43D6",
    role: "Primary brand CTA, active navigation, and interactive links",
  },
  {
    id: "periwinkle-sky",
    name: "Periwinkle Sky",
    hex: "#6898F9",
    role: "Dark-mode interactive accent, focus ring, and soft highlights",
  },
  {
    id: "ocean-teal",
    name: "Ocean Teal",
    hex: "#2A97A6",
    role: "Secondary data series, payment mix bars, and supporting accents",
  },
  {
    id: "cool-mist",
    name: "Cool Mist",
    hex: "#DADDE8",
    role: "Crisp hairline borders, dividers, and dark-mode secondary ink",
  },
  {
    id: "deep-slate",
    name: "Deep Slate",
    hex: "#283347",
    role: "Secondary typography, neutral controls, and dark-mode borders",
  },
] as const;

/** Named base color primitives shared across light and dark semantic themes. */
export const colorPrimitives = {
  indigo: {
    900: "#2235B5",
    700: "#2D43D6",
    600: "#3B52E6",
    200: "#C5D0FA",
    100: "#EEF1FF",
    darkSoft: "#1A2547",
    darkSoftBorder: "#2E437A",
  },
  periwinkle: {
    400: "#6898F9",
  },
  teal: {
    600: "#2A97A6",
    400: "#3CC2CC",
  },
  mist: {
    50: "#F8F9FC",
    75: "#FAFBFD",
    100: "#F4F6FB",
    150: "#F2F4F9",
    200: "#DADDE8",
    500: "#6C768D",
    600: "#58637A",
    white: "#FFFFFF",
  },
  slateInk: {
    950: "#0D1B31",
    900: "#0E131F",
    850: "#151C2C",
    800: "#192133",
    750: "#1E273B",
    700: "#283347",
    600: "#3D4B66",
    500: "#6F7C96",
    400: "#95A0B8",
    200: "#DADDE8",
    50: "#F4F6FB",
  },
  emerald: {
    50: "#ECFDF5",
    200: "#86EFAC",
    400: "#34D399",
    700: "#0F766E",
    900: "#145344",
    950: "#092E26",
  },
  amber: {
    50: "#FEF3C7",
    200: "#FCD34D",
    400: "#FBBF24",
    800: "#8F420A",
    900: "#78350F",
    950: "#312008",
  },
  crimson: {
    50: "#FEF2F2",
    200: "#FCA5A5",
    400: "#F87171",
    700: "#B91C1C",
    800: "#991B1B",
    900: "#7F1D1D",
    950: "#351319",
  },
} as const;

export interface SemanticColorScheme {
  readonly canvas: string;
  readonly surface: string;
  readonly surfaceSubtle: string;
  readonly surfaceElevated: string;
  readonly border: string;
  readonly controlBorder: string;
  readonly primary: string;
  readonly primaryHover: string;
  readonly onPrimary: string;
  readonly accent: string;
  readonly accentSoft: string;
  readonly accentSoftBorder: string;
  readonly success: string;
  readonly successSoft: string;
  readonly successBorder: string;
  readonly warning: string;
  readonly warningSoft: string;
  readonly warningBorder: string;
  readonly danger: string;
  readonly dangerHover: string;
  readonly onDanger: string;
  readonly dangerSoft: string;
  readonly dangerBorder: string;
  readonly neutral: string;
  readonly neutralSoft: string;
  readonly neutralBorder: string;
  readonly textPrimary: string;
  readonly textSecondary: string;
  readonly textMuted: string;
  readonly focusRing: string;
}

/** Semantic light & dark color tokens aligned across Web ERP and Flutter Mobile. */
export const semanticColors = {
  light: {
    canvas: "#F8F9FC",
    surface: "#FFFFFF",
    surfaceSubtle: "#F2F4F9",
    surfaceElevated: "#FFFFFF",
    border: "#DADDE8",
    controlBorder: "#6C768D",
    primary: "#2D43D6",
    primaryHover: "#2235B5",
    onPrimary: "#FFFFFF",
    accent: "#2D43D6",
    accentSoft: "#EEF1FF",
    accentSoftBorder: "#C5D0FA",
    success: "#0F766E",
    successSoft: "#ECFDF5",
    successBorder: "#86EFAC",
    warning: "#8F420A",
    warningSoft: "#FEF3C7",
    warningBorder: "#FCD34D",
    danger: "#B91C1C",
    dangerHover: "#991B1B",
    onDanger: "#FFFFFF",
    dangerSoft: "#FEF2F2",
    dangerBorder: "#FCA5A5",
    neutral: "#283347",
    neutralSoft: "#F2F4F9",
    neutralBorder: "#DADDE8",
    textPrimary: "#0D1B31",
    textSecondary: "#283347",
    textMuted: "#58637A",
    focusRing: "#2D43D6",
  },
  dark: {
    canvas: "#0E131F",
    surface: "#151C2C",
    surfaceSubtle: "#1E273B",
    surfaceElevated: "#192133",
    border: "#283347",
    controlBorder: "#6F7C96",
    primary: "#2D43D6",
    primaryHover: "#3B52E6",
    onPrimary: "#FFFFFF",
    accent: "#6898F9",
    accentSoft: "#1A2547",
    accentSoftBorder: "#2E437A",
    success: "#34D399",
    successSoft: "#092E26",
    successBorder: "#145344",
    warning: "#FBBF24",
    warningSoft: "#312008",
    warningBorder: "#78350F",
    danger: "#FCA5A5",
    dangerHover: "#F87171",
    onDanger: "#0D1B31",
    dangerSoft: "#351319",
    dangerBorder: "#7F1D1D",
    neutral: "#DADDE8",
    neutralSoft: "#1E273B",
    neutralBorder: "#3D4B66",
    textPrimary: "#F4F6FB",
    textSecondary: "#DADDE8",
    textMuted: "#95A0B8",
    focusRing: "#6898F9",
  },
} as const satisfies { readonly light: SemanticColorScheme; readonly dark: SemanticColorScheme };

/**
 * Solid, daylight-legible Web surface CSS presets derived directly from
 * `semanticColors` and `foundationSwatches` with zero frosted blurs or translucent washes.
 */
export const surfacePresets = {
  light: {
    bgSurface: semanticColors.light.surface.toLowerCase(),
    bgSurfaceMuted: semanticColors.light.surfaceSubtle.toLowerCase(),
    bgSurfaceElevated: semanticColors.light.surfaceElevated.toLowerCase(),
    bgSidebar: "#fafbfd",
    bgTopbar: semanticColors.light.surface.toLowerCase(),
    bgInput: semanticColors.light.surface.toLowerCase(),
    borderSubtle: semanticColors.light.border.toLowerCase(),
    accentSoftBg: semanticColors.light.accentSoft.toLowerCase(),
    accentSoftBorder: semanticColors.light.accentSoftBorder.toLowerCase(),
    accentTeal: "#2a97a6",
    tableHeaderBg: "#f4f6fb",
    tableRowHover: "#eef1ff",
    scrollbarThumb: semanticColors.light.controlBorder.toLowerCase(),
    statusSuccessBg: semanticColors.light.successSoft.toLowerCase(),
    statusWarningBg: semanticColors.light.warningSoft.toLowerCase(),
    statusDangerBg: semanticColors.light.dangerSoft.toLowerCase(),
    statusInfoBg: semanticColors.light.accentSoft.toLowerCase(),
    statusNeutralBg: semanticColors.light.neutralSoft.toLowerCase(),
  },
  dark: {
    bgSurface: semanticColors.dark.surface.toLowerCase(),
    bgSurfaceMuted: semanticColors.dark.surfaceSubtle.toLowerCase(),
    bgSurfaceElevated: semanticColors.dark.surfaceElevated.toLowerCase(),
    bgSidebar: "#111726",
    bgTopbar: semanticColors.dark.surface.toLowerCase(),
    bgInput: "#101624",
    borderSubtle: semanticColors.dark.border.toLowerCase(),
    accentSoftBg: semanticColors.dark.accentSoft.toLowerCase(),
    accentSoftBorder: semanticColors.dark.accentSoftBorder.toLowerCase(),
    accentTeal: "#3cc2cc",
    tableHeaderBg: "#192133",
    tableRowHover: "#1c263d",
    scrollbarThumb: semanticColors.dark.controlBorder.toLowerCase(),
    statusSuccessBg: semanticColors.dark.successSoft.toLowerCase(),
    statusWarningBg: semanticColors.dark.warningSoft.toLowerCase(),
    statusDangerBg: semanticColors.dark.dangerSoft.toLowerCase(),
    statusInfoBg: semanticColors.dark.accentSoft.toLowerCase(),
    statusNeutralBg: semanticColors.dark.neutralSoft.toLowerCase(),
  },
} as const;

export interface TypographyRoleToken {
  readonly fontSizePx: number;
  readonly lineHeightPx: number;
  readonly fontWeight: 400 | 600 | 700;
  readonly letterSpacingPx: number;
  readonly tabularNums: boolean;
  readonly usage: string;
}

/** Cross-platform typographic scale, font stacks, and Myanmar Unicode line-height contract. */
export const typography = {
  myanmarLineHeight: 1.6,
  latinFontStack:
    'ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif',
  myanmarFontStack:
    '"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif',
  scale: {
    displayHero: {
      fontSizePx: 24,
      lineHeightPx: 30,
      fontWeight: 700,
      letterSpacingPx: -0.5,
      tabularNums: true,
      usage: "KPI hero balance and primary revenue metrics",
    },
    pageTitle: {
      fontSizePx: 18,
      lineHeightPx: 23,
      fontWeight: 700,
      letterSpacingPx: -0.25,
      tabularNums: false,
      usage: "Web page headings and Mobile app bar titles",
    },
    sectionTitle: {
      fontSizePx: 15,
      lineHeightPx: 20,
      fontWeight: 600,
      letterSpacingPx: -0.1,
      tabularNums: false,
      usage: "Card titles, drawer headers, and AppSectionHeader",
    },
    bodyStrong: {
      fontSizePx: 13.5,
      lineHeightPx: 18,
      fontWeight: 600,
      letterSpacingPx: 0,
      tabularNums: true,
      usage: "Table row identifiers, SKUs, invoice numbers, and primary labels",
    },
    body: {
      fontSizePx: 13.5,
      lineHeightPx: 18,
      fontWeight: 400,
      letterSpacingPx: 0,
      tabularNums: false,
      usage: "Standard operational copy, form values, and descriptions",
    },
    label: {
      fontSizePx: 11.5,
      lineHeightPx: 15,
      fontWeight: 600,
      letterSpacingPx: 0.15,
      tabularNums: false,
      usage: "Form field labels, badges, tabs, and filter chips",
    },
    caption: {
      fontSizePx: 11.5,
      lineHeightPx: 15,
      fontWeight: 400,
      letterSpacingPx: 0.05,
      tabularNums: true,
      usage: "Timestamps, branch codes, helper text, and secondary names",
    },
  },
} as const satisfies {
  readonly myanmarLineHeight: number;
  readonly latinFontStack: string;
  readonly myanmarFontStack: string;
  readonly scale: Record<string, TypographyRoleToken>;
};

/** Strictly 4-based spatial scale shared across Web (px/rem) and Flutter (dp). */
export const spacing = {
  xs: 4,
  sm: 8,
  md: 12,
  lg: 16,
  xl: 20,
  xxl: 24,
  xxxl: 32,
} as const;

/** Shared architectural corner radii scale. */
export const radii = {
  controlWeb: 6,
  control: 8,
  metricIcon: 8,
  card: 10,
  sheet: 16,
  badge: 999,
} as const;

/** Shared calm UI transition timings and easing curve. */
export const motion = {
  fastMs: 120,
  normalMs: 160,
  slowMs: 220,
  easingStandard: "cubic-bezier(0.2, 0, 0, 1)",
} as const;

/** Accessible pointer/touch hit target floors for desktop, coarse web, and mobile. */
export const touchTargets = {
  webFinePx: 24,
  webCoarsePx: 44,
  mobileMinDp: 48,
} as const;

export interface DesignPrinciple {
  readonly id: string;
  readonly title: string;
  readonly summary: string;
  readonly enforcement: string;
}

/** Core human-centered design principles governing Web ERP and Mobile Portal. */
export const designPrinciples: readonly DesignPrinciple[] = [
  {
    id: "calm-daylight-clarity",
    title: "Crisp Mist & Royal Indigo Hierarchy",
    summary:
      "Shop counters run in bright daylight and long shifts; crisp mist surfaces (#F8F9FC / #FFFFFF), Royal Indigo (#2D43D6) primary actions, Ocean Teal (#2A97A6) accents, and Deep Slate (#283347) typography keep focus on transactions without visual clutter.",
    enforcement:
      "Reject decorative glass blurs, ambient gradients, rainbow KPI borders, and neon glows across all Web and Mobile views.",
  },
  {
    id: "consistency-creates-trust",
    title: "Consistency Creates Trust",
    summary:
      "Every financial workflow, badge tone, button hierarchy, and status indicator behaves predictably across POS, invoices, inventory, and settings.",
    enforcement:
      "All surfaces compose from shared component primitives bound to semantic tokens rather than ad-hoc color classes.",
  },
  {
    id: "foundations-first",
    title: "Foundations First",
    summary:
      "Design decisions start at semantic tokens—colors, typography, spacing, radii, and motion—before assembling components or screens.",
    enforcement:
      "packages/design-tokens compiles both Web CSS variables and Flutter Dart constants from one canonical source.",
  },
  {
    id: "accessible-by-construction",
    title: "Accessible by Construction",
    summary:
      "WCAG 2.1 AA contrast, visible focus rings, screen-reader labels, keyboard navigation, and non-color icons are baked into primitives.",
    enforcement:
      "Automated Vitest contrast gates verify >= 4.5:1 text contrast, >= 3:1 control borders, and >= 48 dp mobile touch targets.",
  },
  {
    id: "cross-platform-alignment",
    title: "Cross-Platform Alignment, Not Identical Clones",
    summary:
      "Web desktop embraces structured hairline ledgers and keyboard shortcuts, while Mobile respects Material 3 touch sheets and thumb zones under one token language.",
    enforcement:
      "Shared semantic tokens map to native Web HTML/Tailwind primitives and native Flutter Material 3 ThemeExtensions.",
  },
  {
    id: "operational-myanmar-clarity",
    title: "Operational Precision & Myanmar Clarity",
    summary:
      "Tabular numerals prevent digit jitter in MMK totals, while relaxed 1.6 line-height protects stacked Burmese diacritics from clipping.",
    enforcement:
      "Exact server decimals remain authoritative; bilingual views and Myanmar-safe line heights apply globally.",
  },
] as const;

export interface ComponentSpec {
  readonly id: string;
  readonly name: string;
  readonly webSymbol: string;
  readonly mobileSymbol: string;
  readonly purpose: string;
  readonly whenToUse: string;
  readonly whenToAvoid: string;
  readonly a11yRequirements: readonly string[];
  readonly variants: readonly string[];
}

/** Cross-platform component governance catalog specifying usage contracts and parity. */
export const componentSpecs: readonly ComponentSpec[] = [
  {
    id: "button",
    name: "Button",
    webSymbol: "Button (apps/web/src/components/ui/button.tsx)",
    mobileSymbol: "AppButton (apps/mobile/lib/core/widgets/app_button.dart)",
    purpose:
      "Triggers primary transactions, secondary bordered actions, tertiary text actions, or destructive voids/deletes with consistent density and focus rings.",
    whenToUse:
      "Use primary once per decision group for checkout, save, or submit; use secondary/outline for complementary actions and tertiary/ghost for low-emphasis links; reserve destructive exclusively for voiding invoices or deleting records.",
    whenToAvoid:
      "Avoid putting multiple high-emphasis primary buttons side-by-side or turning clickable div blocks into fake buttons.",
    a11yRequirements: [
      "Visible focus indicator using --focus-ring on Web",
      "Minimum hit target >= 24px fine / >= 44px coarse on Web and >= 48dp on Mobile",
      "Descriptive aria-label / semanticLabel whenever button shows compact icon content",
    ],
    variants: [
      "default / primary",
      "outline / secondary",
      "tertiary",
      "secondary",
      "ghost",
      "destructive",
    ],
  },
  {
    id: "card",
    name: "Card",
    webSymbol: "Card (apps/web/src/components/ui/card.tsx)",
    mobileSymbol: "AppCard (apps/mobile/lib/core/widgets/app_card.dart)",
    purpose:
      "Groups related KPI metrics, worklists, forms, inspectors, or warning blocks under clear visual hierarchy.",
    whenToUse:
      "Choose semantic variants (metric, worklist, form, inspector, warning) so dashboards and forms visually distinguish editable inputs from summaries.",
    whenToAvoid:
      "Avoid nesting identical rounded boxes unnecessarily when a single bordered table or AppKeyValueRow ledger communicates faster.",
    a11yRequirements: [
      "Semantic heading hierarchy (h2 CardTitle on Web, AppSectionHeader on Mobile)",
      "Preserve >= 4.5:1 text contrast over solid Light Cool Mist and 3-tier Dark Slate surfaces",
    ],
    variants: ["surface", "metric", "worklist", "form", "inspector", "warning"],
  },
  {
    id: "status-badge",
    name: "StatusBadge",
    webSymbol: "StatusBadge (apps/web/src/components/erp-ui/status-badge.tsx)",
    mobileSymbol: "AppStatusBadge (apps/mobile/lib/core/widgets/app_status_badge.dart)",
    purpose:
      "Communicates invoice, purchase, stock, or workspace lifecycle states consistently with icon, text, and semantic tone.",
    whenToUse:
      "Use for discrete lifecycle states (FINALIZED, LOW_STOCK, VOIDED, DEMO, LIVE) in tables, headers, and list rows.",
    whenToAvoid:
      "Avoid relying on badge color alone without status text or using status pills as clickable filter buttons.",
    a11yRequirements: [
      "Non-color status pairing: every tone pairs a distinct icon with readable status text",
      "Minimum 4.5:1 foreground-to-badge-background contrast in both Light and Dark themes",
    ],
    variants: ["success", "warning", "danger", "info", "neutral"],
  },
  {
    id: "alert",
    name: "Alert",
    webSymbol: "Alert (apps/web/src/components/ui/alert.tsx)",
    mobileSymbol:
      "AppErrorBanner / AppOfflineSyncBanner (apps/mobile/lib/core/widgets/app_feedback.dart)",
    purpose:
      "Surfaces blocking validation errors, offline sync queues, permission notices, or operational confirmations inline without losing user context.",
    whenToUse:
      "Render above affected forms or worklists for server rejections, insufficient stock warnings, or password/role notices.",
    whenToAvoid:
      "Avoid hiding financial or stock errors inside transient toasts alone when the user must read details to recover.",
    a11yRequirements: [
      "role='alert' live region on Web and semantic banner container with Retry CTA on Mobile",
      "Readable at narrow mobile widths and 2.0x text scaling without clipping",
    ],
    variants: ["default (info)", "success", "warning", "destructive"],
  },
  {
    id: "input",
    name: "Input & Label",
    webSymbol: "Input + Label (apps/web/src/components/ui/input.tsx, label.tsx)",
    mobileSymbol: "AppTextField (apps/mobile/lib/core/widgets/app_text_field.dart)",
    purpose:
      "Captures validated user input (SKUs, quantities, MMK amounts, search queries, auth credentials) with explicit accessible naming.",
    whenToUse:
      "Pair every Web Input with a Label htmlFor or aria-label; set explicit label on AppTextField with validation hints.",
    whenToAvoid:
      "Avoid placeholder-only inputs without semantic labels or custom unstyled input tags that drift from token borders.",
    a11yRequirements: [
      "Explicit label-for association on Web and Semantics(textField: true) on Mobile",
      "Visible error states and keyboard focus rings via --focus-ring",
    ],
    variants: ["default", "search", "disabled", "error"],
  },
  {
    id: "modal-sheet",
    name: "ModalDialog & BottomSheet",
    webSymbol:
      "ModalDialog / SlideOverDrawer (apps/web/src/components/ui/modal-dialog.tsx, slide-over-drawer.tsx)",
    mobileSymbol:
      "AppSheetDragHandle + ModalBottomSheet (apps/mobile/lib/core/widgets/app_layout_primitives.dart)",
    purpose:
      "Isolates focused transactional confirmations, receipt previews, preferences, and create/edit forms.",
    whenToUse:
      "Use ModalDialog for discrete decisions/receipts, SlideOverDrawer for desktop inspector panels, and bottom sheets for mobile thumb-reachable actions.",
    whenToAvoid:
      "Avoid stacking multiple modals over one another or losing background scroll lock (overscroll-behavior: contain).",
    a11yRequirements: [
      "Focus trapping via native dialog top-layer showModal() and Escape key dismissal",
      "Explicit Close button label and ExcludeSemantics on decorative mobile drag handle",
    ],
    variants: ["centered dialog", "slide-over drawer", "modal bottom sheet"],
  },
  {
    id: "page-header",
    name: "PageHeader & AppBar",
    webSymbol: "PageHeader (apps/web/src/components/erp-ui/page-header.tsx)",
    mobileSymbol: "AppBar + AppSectionHeader (apps/mobile/lib/core/theme/app_theme.dart)",
    purpose:
      "Establishes current workspace location, module context, and top-level safe actions immediately on page load.",
    whenToUse:
      "Place at the top of every admin route with quiet context caption, clear title, subtitle, and aligned action buttons.",
    whenToAvoid:
      "Avoid loud all-caps decorative eyebrows or cramming multi-row filter controls inside PageHeader.",
    a11yRequirements: [
      "Single h1 heading per route on Web preserving chronological heading hierarchy",
      "Top chrome height budget <= 72px and touch targets >= 48dp on Mobile AppBar icons",
    ],
    variants: ["standard header", "header with status badge", "header with actions"],
  },
  {
    id: "empty-state",
    name: "EmptyState",
    webSymbol: "EmptyState (apps/web/src/components/erp-ui/empty-state.tsx)",
    mobileSymbol: "AppEmptyState (apps/mobile/lib/core/widgets/app_feedback.dart)",
    purpose:
      "Explains empty filter results or unpopulated lists calmly with a clear recovery or creation action.",
    whenToUse:
      "Display whenever a filtered query returns 0 rows or a shop module has no initial records.",
    whenToAvoid: "Avoid rendering a blank container or raw array text when data is empty.",
    a11yRequirements: [
      "Clear heading + recovery description + single actionable button (Clear Filters or Create)",
      "Decorative icon marked aria-hidden='true' on Web",
    ],
    variants: ["filtered empty", "initial zero-data", "retry recovery"],
  },
  {
    id: "data-display",
    name: "ResponsiveTable & LedgerRow",
    webSymbol: "ResponsiveTableWrapper (apps/web/src/components/responsive-table.tsx)",
    mobileSymbol:
      "AppKeyValueRow + AppMoneyText (apps/mobile/lib/core/widgets/app_layout_primitives.dart, app_money_metric.dart)",
    purpose:
      "Displays dense financial figures, inventory counts, and multi-column comparisons without horizontal page overflow or ambiguous decimals.",
    whenToUse:
      "Use .responsive-table with tabular numerals for Web financial reports (mode='scroll' on dense analytics), and AppKeyValueRow + AppMoneyText on Mobile.",
    whenToAvoid: "Avoid proportional numerals or floating-point rounding on MMK/USD ledger cells.",
    a11yRequirements: [
      "font-variant-numeric: tabular-nums / FontFeature.tabularFigures() on every quantity and price",
      "Zero page-level horizontal overflow across 390px mobile to 1536px desktop",
    ],
    variants: ["scroll analytics table", "stackable worklist table", "mobile ledger row"],
  },
] as const;
