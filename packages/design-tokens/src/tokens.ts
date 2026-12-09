/** Semantic version of the Retail ERP unified design system contract (Liquid Glass v3.4). */
export const DESIGN_SYSTEM_VERSION = "3.4.0" as const;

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
    hex: "#8AB4FF",
    role: "True Dark interactive accent, focus ring, and active navigation ink",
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
    role: "Light-mode crisp hairline borders and operational table dividers",
  },
  {
    id: "deep-slate",
    name: "Deep Slate",
    hex: "#283347",
    role: "Light-mode secondary typography and neutral interactive controls",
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
    darkSoft: "#161D31",
    darkSoftBorder: "#2D3D66",
  },
  periwinkle: {
    400: "#8AB4FF",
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
  trueDark: {
    950: "#09090B",
    925: "#111114",
    900: "#121215",
    850: "#18181B",
    825: "#1C1C20",
    800: "#202024",
    750: "#252529",
    725: "#2A2A30",
    700: "#303036",
    650: "#3A3A42",
    500: "#6B6B75",
    400: "#9A9AA4",
    250: "#C4C4CC",
    200: "#D4D4DC",
    50: "#FAFAFA",
  },
  appleSystem: {
    greenLight: "#34C759",
    greenDark: "#30D158",
    greenHcLight: "#16793A",
    greenHcDark: "#30DB5B",
    greenSoftLight: "#EAF9EE",
    greenBorderLight: "#A3E6B4",
    greenSoftDark: "#0F2615",
    greenBorderDark: "#1D5E32",
    orangeLight: "#FF9500",
    orangeDark: "#FF9F0A",
    orangeHcLight: "#C93400",
    orangeHcDark: "#FFB340",
    orangeSoftLight: "#FFF4E5",
    orangeBorderLight: "#FFCC80",
    orangeSoftDark: "#291A06",
    orangeBorderDark: "#78490A",
    redLight: "#FF3B30",
    redDark: "#FF453A",
    redAccessibleSolid: "#D70015",
    redSolidHoverLight: "#B80012",
    redSolidHoverDark: "#E0201A",
    redHcDark: "#FF6961",
    redSoftLight: "#FFECEB",
    redBorderLight: "#FFB3AE",
    redSoftDark: "#291110",
    redBorderDark: "#7A2024",
    blueLight: "#007AFF",
    blueDark: "#0A84FF",
    blueHcLight: "#0040DD",
    blueHcDark: "#409CFF",
  },
} as const;

export interface IconSignalScheme {
  readonly success: string;
  readonly warning: string;
  readonly danger: string;
  readonly info: string;
  readonly teal: string;
  readonly purple: string;
  readonly loyaltyText: string;
  readonly loyaltySoft: string;
  readonly loyaltyBorder: string;
  readonly pillDangerBg: string;
  readonly pillDangerHover: string;
}

/**
 * Disciplined 4-Color Apple System Signal Palette (Green, Orange, Red, Blue):
 * Consolidates all semantic status icons, tinted squircle wells, and floating utility pills
 * onto Apple's core system colors (`#34C759`/`#30D158`, `#FF9500`/`#FF9F0A`,
 * `#FF3B30`/`#FF453A`, `#007AFF`/`#0A84FF`) without extra purple/mint hue sprawl.
 * Legacy `teal` / `purple` / `loyalty*` slots alias cleanly onto Apple Blue and Apple Orange.
 */
export const iconSignals = {
  light: {
    success: "#34C759",
    warning: "#FF9500",
    danger: "#FF3B30",
    info: "#007AFF",
    teal: "#007AFF",
    purple: "#FF9500",
    loyaltyText: "#C93400",
    loyaltySoft: "#FFF4E5",
    loyaltyBorder: "#FFCC80",
    pillDangerBg: "#FF3B30",
    pillDangerHover: "#E0201A",
  },
  dark: {
    success: "#30D158",
    warning: "#FF9F0A",
    danger: "#FF453A",
    info: "#0A84FF",
    teal: "#0A84FF",
    purple: "#FF9F0A",
    loyaltyText: "#FF9F0A",
    loyaltySoft: "#291A06",
    loyaltyBorder: "#78490A",
    pillDangerBg: "#FF453A",
    pillDangerHover: "#FF6961",
  },
  highContrastLight: {
    success: "#16793A",
    warning: "#C93400",
    danger: "#D70015",
    info: "#0040DD",
    teal: "#0040DD",
    purple: "#C93400",
    loyaltyText: "#C93400",
    loyaltySoft: "#FFF4E5",
    loyaltyBorder: "#C93400",
    pillDangerBg: "#D70015",
    pillDangerHover: "#B80012",
  },
  highContrastDark: {
    success: "#30DB5B",
    warning: "#FFB340",
    danger: "#FF6961",
    info: "#409CFF",
    teal: "#409CFF",
    purple: "#FFB340",
    loyaltyText: "#FFB340",
    loyaltySoft: "#291A06",
    loyaltyBorder: "#FFB340",
    pillDangerBg: "#D70015",
    pillDangerHover: "#E0201A",
  },
} as const satisfies {
  readonly light: IconSignalScheme;
  readonly dark: IconSignalScheme;
  readonly highContrastLight: IconSignalScheme;
  readonly highContrastDark: IconSignalScheme;
};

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
  readonly dangerSolid: string;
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
    success: "#16793A",
    successSoft: "#EAF9EE",
    successBorder: "#A3E6B4",
    warning: "#C93400",
    warningSoft: "#FFF4E5",
    warningBorder: "#FFCC80",
    danger: "#D70015",
    dangerSolid: "#D70015",
    dangerHover: "#B80012",
    onDanger: "#FFFFFF",
    dangerSoft: "#FFECEB",
    dangerBorder: "#FFB3AE",
    neutral: "#283347",
    neutralSoft: "#F2F4F9",
    neutralBorder: "#DADDE8",
    textPrimary: "#0D1B31",
    textSecondary: "#283347",
    textMuted: "#58637A",
    focusRing: "#2D43D6",
  },
  dark: {
    canvas: "#09090B",
    surface: "#18181B",
    surfaceSubtle: "#202024",
    surfaceElevated: "#252529",
    border: "#303036",
    controlBorder: "#6B6B75",
    primary: "#2D43D6",
    primaryHover: "#3B52E6",
    onPrimary: "#FFFFFF",
    accent: "#8AB4FF",
    accentSoft: "#161D31",
    accentSoftBorder: "#2D3D66",
    success: "#30D158",
    successSoft: "#0F2615",
    successBorder: "#1D5E32",
    warning: "#FF9F0A",
    warningSoft: "#291A06",
    warningBorder: "#78490A",
    danger: "#FF453A",
    dangerSolid: "#D70015",
    dangerHover: "#E0201A",
    onDanger: "#FFFFFF",
    dangerSoft: "#291110",
    dangerBorder: "#7A2024",
    neutral: "#D4D4DC",
    neutralSoft: "#202024",
    neutralBorder: "#3A3A42",
    textPrimary: "#FAFAFA",
    textSecondary: "#C4C4CC",
    textMuted: "#9A9AA4",
    focusRing: "#8AB4FF",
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
    tableRowHover: "#f1f4fa",
    segmentSelectedBg: "#ffffff",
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
    bgSidebar: "#111114",
    bgTopbar: semanticColors.dark.surface.toLowerCase(),
    bgInput: "#121215",
    borderSubtle: semanticColors.dark.border.toLowerCase(),
    accentSoftBg: semanticColors.dark.accentSoft.toLowerCase(),
    accentSoftBorder: semanticColors.dark.accentSoftBorder.toLowerCase(),
    accentTeal: "#3cc2cc",
    tableHeaderBg: "#1c1c20",
    tableRowHover: "#202024",
    segmentSelectedBg: "#2a2a30",
    scrollbarThumb: semanticColors.dark.controlBorder.toLowerCase(),
    statusSuccessBg: semanticColors.dark.successSoft.toLowerCase(),
    statusWarningBg: semanticColors.dark.warningSoft.toLowerCase(),
    statusDangerBg: semanticColors.dark.dangerSoft.toLowerCase(),
    statusInfoBg: semanticColors.dark.accentSoft.toLowerCase(),
    statusNeutralBg: semanticColors.dark.neutralSoft.toLowerCase(),
  },
} as const;

export interface LiquidMistMaterialLayer {
  readonly baseHex: string;
  readonly alpha: number;
  readonly webBlurPx: number;
  readonly flutterBlurSigma: number;
  readonly borderHex: string;
  readonly borderAlpha: number;
  readonly specularHex: string;
  readonly specularAlpha: number;
  readonly fallbackHex: string;
}

export interface LiquidMistScrimToken {
  readonly baseHex: string;
  readonly alpha: number;
  readonly webBlurPx: number;
}

export interface LiquidMistElevationTokens {
  readonly card: string;
  readonly floating: string;
  readonly overlay: string;
}

export interface LiquidMistScheme {
  readonly chrome: LiquidMistMaterialLayer;
  readonly floating: LiquidMistMaterialLayer;
  readonly overlay: LiquidMistMaterialLayer;
  readonly scrim: LiquidMistScrimToken;
  readonly elevation: LiquidMistElevationTokens;
}

/**
 * Bounded Liquid Mist v3.0 translucent material layers (`ADR-0011`) paired with
 * verified WCAG 2.1 AA composited contrast and opaque accessibility fallbacks.
 * Strictly reserved for floating chrome/overlays (`<= 2` active blur regions/viewport).
 */
export const materials = {
  maxActiveBlurRegions: 2,
  webMaxBlurPx: 16,
  flutterMaxBlurSigma: 14,
  light: {
    chrome: {
      baseHex: "#FFFFFF",
      alpha: 0.86,
      webBlurPx: 12,
      flutterBlurSigma: 10,
      borderHex: "#DADDE8",
      borderAlpha: 0.9,
      specularHex: "#FFFFFF",
      specularAlpha: 0.92,
      fallbackHex: "#FFFFFF",
    },
    floating: {
      baseHex: "#FFFFFF",
      alpha: 0.88,
      webBlurPx: 10,
      flutterBlurSigma: 10,
      borderHex: "#C5D0FA",
      borderAlpha: 0.9,
      specularHex: "#FFFFFF",
      specularAlpha: 0.95,
      fallbackHex: "#FFFFFF",
    },
    overlay: {
      baseHex: "#FFFFFF",
      alpha: 0.92,
      webBlurPx: 16,
      flutterBlurSigma: 12,
      borderHex: "#DADDE8",
      borderAlpha: 0.95,
      specularHex: "#FFFFFF",
      specularAlpha: 0.95,
      fallbackHex: "#FFFFFF",
    },
    scrim: {
      baseHex: "#0D1B31",
      alpha: 0.45,
      webBlurPx: 4,
    },
    elevation: {
      card: "0 1px 2px 0 rgb(13 27 49 / 0.03)",
      floating: "0 3px 10px -3px rgb(13 27 49 / 0.07), 0 1px 3px 0 rgb(13 27 49 / 0.04)",
      overlay: "0 8px 20px -6px rgb(13 27 49 / 0.10), 0 2px 6px -1px rgb(13 27 49 / 0.05)",
    },
  },
  dark: {
    chrome: {
      baseHex: "#141417",
      alpha: 0.9,
      webBlurPx: 12,
      flutterBlurSigma: 10,
      borderHex: "#2E2E34",
      borderAlpha: 0.95,
      specularHex: "#FAFAFA",
      specularAlpha: 0.12,
      fallbackHex: "#18181B",
    },
    floating: {
      baseHex: "#18181B",
      alpha: 0.92,
      webBlurPx: 10,
      flutterBlurSigma: 10,
      borderHex: "#36363D",
      borderAlpha: 0.92,
      specularHex: "#FAFAFA",
      specularAlpha: 0.14,
      fallbackHex: "#18181B",
    },
    overlay: {
      baseHex: "#1F1F24",
      alpha: 0.94,
      webBlurPx: 16,
      flutterBlurSigma: 12,
      borderHex: "#3A3A42",
      borderAlpha: 0.95,
      specularHex: "#FAFAFA",
      specularAlpha: 0.14,
      fallbackHex: "#252529",
    },
    scrim: {
      baseHex: "#09090B",
      alpha: 0.68,
      webBlurPx: 4,
    },
    elevation: {
      card: "none",
      floating: "0 4px 12px -4px rgb(0 0 0 / 0.24), 0 1px 3px 0 rgb(0 0 0 / 0.18)",
      overlay: "0 10px 24px -6px rgb(0 0 0 / 0.34), 0 2px 6px -1px rgb(0 0 0 / 0.22)",
    },
  },
} as const satisfies {
  readonly maxActiveBlurRegions: number;
  readonly webMaxBlurPx: number;
  readonly flutterMaxBlurSigma: number;
  readonly light: LiquidMistScheme;
  readonly dark: LiquidMistScheme;
};

export type TypographyFontRole = "latin" | "myanmar";
export type TypographyColorRole = "textPrimary" | "textSecondary" | "textMuted";
export type TypographyRoleKey =
  | "displayHero"
  | "pageTitle"
  | "sectionTitle"
  | "subsectionTitle"
  | "bodyLarge"
  | "body"
  | "bodyStrong"
  | "label"
  | "caption"
  | "helperText"
  | "financialAmount"
  | "tableHeader"
  | "tableCell"
  | "navigationLabel"
  | "buttonLabel";

export interface TypographyRoleToken {
  readonly displayName: string;
  readonly fontFamily: TypographyFontRole;
  readonly fontSizePx: number;
  readonly lineHeightPx: number;
  readonly myanmarLineHeight: number;
  readonly fontWeight: 400 | 500 | 600 | 700;
  readonly letterSpacingPx: number;
  readonly colorRole: TypographyColorRole;
  readonly tabularNums: boolean;
  readonly usage: string;
}

/** Cross-platform typographic scale, font stacks, and Myanmar Unicode line-height contract. */
export const typography = {
  myanmarLineHeight: 1.6,
  latinFontStack:
    '"Inter", ui-sans-serif, system-ui, -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, "Noto Sans", sans-serif',
  myanmarFontStack:
    '"Noto Sans Myanmar", "Pyidaungsu", "Myanmar Sangam MN", "Myanmar Text", ui-sans-serif, system-ui, sans-serif',
  scale: {
    displayHero: {
      displayName: "Display/Hero",
      fontFamily: "latin",
      fontSizePx: 24,
      lineHeightPx: 30,
      myanmarLineHeight: 1.45,
      fontWeight: 700,
      letterSpacingPx: -0.5,
      colorRole: "textPrimary",
      tabularNums: true,
      usage: "KPI hero balance and primary revenue metrics",
    },
    pageTitle: {
      displayName: "Page Title",
      fontFamily: "latin",
      fontSizePx: 20,
      lineHeightPx: 26,
      myanmarLineHeight: 1.45,
      fontWeight: 600,
      letterSpacingPx: -0.3,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Web page headings and Mobile app bar titles",
    },
    sectionTitle: {
      displayName: "Section Title",
      fontFamily: "latin",
      fontSizePx: 15,
      lineHeightPx: 20,
      myanmarLineHeight: 1.45,
      fontWeight: 600,
      letterSpacingPx: -0.1,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Card titles, drawer headers, and AppSectionHeader",
    },
    subsectionTitle: {
      displayName: "Subsection Title",
      fontFamily: "latin",
      fontSizePx: 14,
      lineHeightPx: 20,
      myanmarLineHeight: 1.45,
      fontWeight: 600,
      letterSpacingPx: -0.05,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Subgroup headers, filter panel titles, and secondary detail blocks",
    },
    bodyLarge: {
      displayName: "Body Large",
      fontFamily: "latin",
      fontSizePx: 15,
      lineHeightPx: 22,
      myanmarLineHeight: 1.6,
      fontWeight: 400,
      letterSpacingPx: 0,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Lead descriptions, modal introductions, and primary customer summaries",
    },
    body: {
      displayName: "Body",
      fontFamily: "latin",
      fontSizePx: 13.5,
      lineHeightPx: 18,
      myanmarLineHeight: 1.6,
      fontWeight: 400,
      letterSpacingPx: 0,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Standard operational copy, form values, and descriptions",
    },
    bodyStrong: {
      displayName: "Body Strong",
      fontFamily: "latin",
      fontSizePx: 13.5,
      lineHeightPx: 18,
      myanmarLineHeight: 1.6,
      fontWeight: 600,
      letterSpacingPx: 0,
      colorRole: "textPrimary",
      tabularNums: true,
      usage: "Table row identifiers, SKUs, invoice numbers, and primary labels",
    },
    label: {
      displayName: "Label",
      fontFamily: "latin",
      fontSizePx: 12,
      lineHeightPx: 16,
      myanmarLineHeight: 1.6,
      fontWeight: 600,
      letterSpacingPx: 0.15,
      colorRole: "textSecondary",
      tabularNums: false,
      usage: "Form field labels, badges, tabs, and filter chips",
    },
    caption: {
      displayName: "Caption",
      fontFamily: "latin",
      fontSizePx: 12,
      lineHeightPx: 16,
      myanmarLineHeight: 1.6,
      fontWeight: 400,
      letterSpacingPx: 0.05,
      colorRole: "textMuted",
      tabularNums: true,
      usage: "Timestamps, branch codes, metadata counts, and secondary names",
    },
    helperText: {
      displayName: "Helper Text",
      fontFamily: "latin",
      fontSizePx: 12,
      lineHeightPx: 17,
      myanmarLineHeight: 1.6,
      fontWeight: 400,
      letterSpacingPx: 0.05,
      colorRole: "textMuted",
      tabularNums: false,
      usage: "Form guidance, field validation messages, and recovery hints",
    },
    financialAmount: {
      displayName: "Financial Amount",
      fontFamily: "latin",
      fontSizePx: 16,
      lineHeightPx: 22,
      myanmarLineHeight: 1.6,
      fontWeight: 700,
      letterSpacingPx: -0.2,
      colorRole: "textPrimary",
      tabularNums: true,
      usage: "Grand totals, payment balances, and server-authoritative MMK amounts",
    },
    tableHeader: {
      displayName: "Table Header",
      fontFamily: "latin",
      fontSizePx: 12,
      lineHeightPx: 16,
      myanmarLineHeight: 1.6,
      fontWeight: 600,
      letterSpacingPx: 0.2,
      colorRole: "textSecondary",
      tabularNums: false,
      usage: "Data table column headers and sticky register headings",
    },
    tableCell: {
      displayName: "Table Cell",
      fontFamily: "latin",
      fontSizePx: 13,
      lineHeightPx: 18,
      myanmarLineHeight: 1.6,
      fontWeight: 400,
      letterSpacingPx: 0,
      colorRole: "textPrimary",
      tabularNums: true,
      usage: "Operational ledger cells, stock quantities, and line-item amounts",
    },
    navigationLabel: {
      displayName: "Navigation Label",
      fontFamily: "latin",
      fontSizePx: 13,
      lineHeightPx: 17,
      myanmarLineHeight: 1.6,
      fontWeight: 500,
      letterSpacingPx: 0.05,
      colorRole: "textSecondary",
      tabularNums: false,
      usage: "Top navigation menus, mobile bottom navigation bar labels, and breadcrumbs",
    },
    buttonLabel: {
      displayName: "Button Label",
      fontFamily: "latin",
      fontSizePx: 13,
      lineHeightPx: 18,
      myanmarLineHeight: 1.6,
      fontWeight: 600,
      letterSpacingPx: 0.05,
      colorRole: "textPrimary",
      tabularNums: false,
      usage: "Primary, secondary, ghost, and destructive action button labels",
    },
  },
} as const satisfies {
  readonly myanmarLineHeight: number;
  readonly latinFontStack: string;
  readonly myanmarFontStack: string;
  readonly scale: Record<TypographyRoleKey, TypographyRoleToken>;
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

export interface BreakpointTierSpec {
  readonly id: "phone" | "large-phone" | "tablet" | "desktop" | "wide";
  readonly key: "xs" | "sm" | "md" | "lg" | "wide";
  readonly label: string;
  readonly minWidthPx: number;
  readonly maxWidthPx: number | null;
  readonly usage: string;
}

/** Canonical 5-tier responsive breakpoints shared across Web and Flutter (`v3.3.0`). */
export const breakpoints = {
  sm: 640,
  md: 768,
  lg: 1024,
  xl: 1280,
  wide: 1440,
} as const;

/** Ordered 5-tier responsive layout contract (`<640`, `640-767`, `768-1023`, `1024-1439`, `1440+`). */
export const breakpointTiers: readonly BreakpointTierSpec[] = [
  {
    id: "phone",
    key: "xs",
    label: "<640px",
    minWidthPx: 0,
    maxWidthPx: 639,
    usage: "Single-column phone layouts, bottom sheets, and stacked worklist cards",
  },
  {
    id: "large-phone",
    key: "sm",
    label: "640-767px",
    minWidthPx: breakpoints.sm,
    maxWidthPx: 767,
    usage: "Two-column compact cards, inline toolbar filters, and landscape phone views",
  },
  {
    id: "tablet",
    key: "md",
    label: "768-1023px",
    minWidthPx: breakpoints.md,
    maxWidthPx: 1023,
    usage: "Tablet POS portrait split views and compact multi-column operational grids",
  },
  {
    id: "desktop",
    key: "lg",
    label: "1024-1439px",
    minWidthPx: breakpoints.lg,
    maxWidthPx: 1439,
    usage: "Standard laptop/desktop ERP tables, side-by-side POS cart, and drawers",
  },
  {
    id: "wide",
    key: "wide",
    label: "1440px+",
    minWidthPx: breakpoints.wide,
    maxWidthPx: null,
    usage: "Wide desktop multi-pane analytics, full-density registers, and utility chrome",
  },
] as const;

export interface RadiusTokenSpec {
  readonly id: "xs" | "sm" | "md" | "lg" | "xl" | "2xl" | "pill" | "circle";
  readonly name: string;
  readonly cssVar: string;
  readonly dartConst: string;
  readonly valueDisplay: string;
  readonly numericPx: number;
  readonly usage: string;
}

/**
 * Shared Global Rounded Geometry scale (`Liquid Mist v3.0`) across Web and Flutter:
 * zero sharp square corners, with semantic aliases mapping to `xs`–`circle`.
 */
export const radii = {
  xs: 6,
  sm: 10,
  md: 14,
  lg: 18,
  xl: 24,
  "2xl": 28,
  pill: 9999,
  circle: "50%",
  checkbox: 6,
  controlWeb: 10,
  control: 14,
  metricIcon: 10,
  button: 9999,
  search: 9999,
  card: 18,
  dialog: 24,
  sheet: 28,
  badge: 9999,
} as const;

/** Ordered catalog of the 8 canonical corner-radius primitives for documentation & Explorer UI. */
export const radiusTokenCatalog: readonly RadiusTokenSpec[] = [
  {
    id: "xs",
    name: "Extra Small",
    cssVar: "--radius-xs",
    dartConst: "AppRadius.xs",
    valueDisplay: "6px",
    numericPx: 6,
    usage: "Checkboxes, shortcut keycaps, and micro-indicators",
  },
  {
    id: "sm",
    name: "Small",
    cssVar: "--radius-sm",
    dartConst: "AppRadius.sm",
    valueDisplay: "10px",
    numericPx: 10,
    usage: "Compact desktop inputs, select fields, nav items, menu rows, metric icons, tooltips",
  },
  {
    id: "md",
    name: "Medium",
    cssVar: "--radius-md",
    dartConst: "AppRadius.md",
    valueDisplay: "14px",
    numericPx: 14,
    usage: "Mobile inputs, textareas, inline alerts, sub-panels, stacked mobile table cards",
  },
  {
    id: "lg",
    name: "Large",
    cssVar: "--radius-lg",
    dartConst: "AppRadius.lg",
    valueDisplay: "18px",
    numericPx: 18,
    usage: "Operational cards, table outer containers, popovers/menus, toasts, empty states",
  },
  {
    id: "xl",
    name: "Extra Large",
    cssVar: "--radius-xl",
    dartConst: "AppRadius.xl",
    valueDisplay: "24px",
    numericPx: 24,
    usage: "Modal dialogs and exposed slide-over drawer edges",
  },
  {
    id: "2xl",
    name: "2X Large",
    cssVar: "--radius-2xl",
    dartConst: "AppRadius.xxl",
    valueDisplay: "28px",
    numericPx: 28,
    usage: "Bottom sheet generous top corners and login spotlight containers",
  },
  {
    id: "pill",
    name: "Capsule Pill",
    cssVar: "--radius-pill",
    dartConst: "AppRadius.pill",
    valueDisplay: "9999px",
    numericPx: 9999,
    usage:
      "Primary/secondary/ghost buttons, search bars, segmented controls, filter chips, switches, status badges, capsule tabs, floating action bars",
  },
  {
    id: "circle",
    name: "Full Circle",
    cssVar: "--radius-circle",
    dartConst: "AppRadius.circle",
    valueDisplay: "50%",
    numericPx: 9999,
    usage: "Circular icon buttons, circular FABs, radio controls, switch thumbs, avatars",
  },
] as const;

export interface MotionDurationTokenSpec {
  readonly id: "instant" | "micro" | "fast" | "feedback" | "normal" | "moderate" | "page";
  readonly name: string;
  readonly ms: number;
  readonly cssVar: string;
  readonly dartConst: string;
  readonly intendedUse: string;
}

export interface MotionEasingTokenSpec {
  readonly id: "standard" | "enter" | "exit" | "linear";
  readonly name: string;
  readonly cssValue: string;
  readonly cssVar: string;
  readonly dartConst: string;
  readonly cubicBezier: readonly [number, number, number, number] | null;
  readonly intendedUse: string;
}

export interface MotionDistanceTokenSpec {
  readonly id: "micro" | "sm" | "md";
  readonly name: string;
  readonly px: number;
  readonly cssVar: string;
  readonly dartConst: string;
  readonly intendedUse: string;
}

/**
 * Shared Liquid Mist calm motion scale across Web CSS and Flutter Dart.
 * Consolidated to 7 durations, 4 non-redundant easing curves (Emphasized
 * folds into Standard to avoid duplicate identical curves), 3 micro-to-medium
 * travel distances, and subtle press/entrance scales.
 */
export const motion = {
  instantMs: 0,
  microMs: 120,
  fastMs: 160,
  feedbackMs: 180,
  normalMs: 200,
  moderateMs: 240,
  pageMs: 260,
  /** Compatibility alias for `moderateMs` (`240ms`). */
  slowMs: 240,
  easingStandard: "cubic-bezier(0.2, 0, 0, 1)",
  easingEnter: "cubic-bezier(0, 0, 0.2, 1)",
  easingExit: "cubic-bezier(0.4, 0, 1, 1)",
  easingLinear: "linear",
  durations: {
    instant: 0,
    micro: 120,
    fast: 160,
    feedback: 180,
    normal: 200,
    moderate: 240,
    page: 260,
  },
  easings: {
    standard: {
      css: "cubic-bezier(0.2, 0, 0, 1)",
      cubic: [0.2, 0, 0, 1] as const,
    },
    enter: {
      css: "cubic-bezier(0, 0, 0.2, 1)",
      cubic: [0, 0, 0.2, 1] as const,
    },
    exit: {
      css: "cubic-bezier(0.4, 0, 1, 1)",
      cubic: [0.4, 0, 1, 1] as const,
    },
    linear: {
      css: "linear",
      cubic: null,
    },
  },
  distances: {
    microPx: 2,
    smPx: 4,
    mdPx: 8,
  },
  scales: {
    press: 0.985,
    subtleEnter: 0.98,
  },
} as const;

/** Ordered catalog of canonical Liquid Mist motion duration tokens for docs & Explorer UI. */
export const motionDurationCatalog: readonly MotionDurationTokenSpec[] = [
  {
    id: "instant",
    name: "Instant",
    ms: motion.instantMs,
    cssVar: "--motion-instant",
    dartConst: "AppMotion.instant",
    intendedUse: "Reduced motion and immediate state updates",
  },
  {
    id: "micro",
    name: "Micro",
    ms: motion.microMs,
    cssVar: "--motion-micro",
    dartConst: "AppMotion.micro",
    intendedUse: "Press and focus micro-feedback on buttons, tiles, and compact triggers",
  },
  {
    id: "fast",
    name: "Fast",
    ms: motion.fastMs,
    cssVar: "--motion-fast",
    dartConst: "AppMotion.fast",
    intendedUse: "Hover states, control toggles, switches, tabs, chips, and fast exits",
  },
  {
    id: "feedback",
    name: "Feedback",
    ms: motion.feedbackMs,
    cssVar: "--motion-feedback",
    dartConst: "AppMotion.feedback",
    intendedUse: "StatusBadge tone changes, toasts, and concise success/error feedback",
  },
  {
    id: "normal",
    name: "Normal",
    ms: motion.normalMs,
    cssVar: "--motion-normal",
    dartConst: "AppMotion.normal",
    intendedUse: "Standard component transitions, ModalDialog entrances, and backdrop fades",
  },
  {
    id: "moderate",
    name: "Moderate",
    ms: motion.moderateMs,
    cssVar: "--motion-moderate",
    dartConst: "AppMotion.moderate",
    intendedUse: "Popovers, dropdown menus, bottom sheets, and content panel transitions",
  },
  {
    id: "page",
    name: "Page",
    ms: motion.pageMs,
    cssVar: "--motion-page",
    dartConst: "AppMotion.page",
    intendedUse: "Subtle route crossfade and directional page orientation transitions",
  },
] as const;

/** Ordered catalog of consolidated Liquid Mist easing curves for docs & Explorer UI. */
export const motionEasingCatalog: readonly MotionEasingTokenSpec[] = [
  {
    id: "standard",
    name: "Standard",
    cssValue: motion.easingStandard,
    cssVar: "--ease-standard",
    dartConst: "AppMotion.curveStandard",
    cubicBezier: motion.easings.standard.cubic,
    intendedUse:
      "Primary curve for in-place state changes, controls, switches, tabs, and emphasized settles",
  },
  {
    id: "enter",
    name: "Enter (Standard Out)",
    cssValue: motion.easingEnter,
    cssVar: "--ease-enter",
    dartConst: "AppMotion.curveEnter",
    cubicBezier: motion.easings.enter.cubic,
    intendedUse:
      "Deceleration curve so entering dialogs, popovers, toasts, and pages settle calmly",
  },
  {
    id: "exit",
    name: "Exit (Standard In)",
    cssValue: motion.easingExit,
    cssVar: "--ease-exit",
    dartConst: "AppMotion.curveExit",
    cubicBezier: motion.easings.exit.cubic,
    intendedUse: "Acceleration curve so dismissing overlays and menus leave cleanly without linger",
  },
  {
    id: "linear",
    name: "Linear",
    cssValue: motion.easingLinear,
    cssVar: "--ease-linear",
    dartConst: "AppMotion.curveLinear",
    cubicBezier: null,
    intendedUse: "Continuous determinate progress indicators and opacity-only sweeps",
  },
] as const;

/** Ordered catalog of canonical Liquid Mist motion travel distances for docs & Explorer UI. */
export const motionDistanceCatalog: readonly MotionDistanceTokenSpec[] = [
  {
    id: "micro",
    name: "Micro Travel",
    px: motion.distances.microPx,
    cssVar: "--motion-distance-micro",
    dartConst: "AppMotion.distanceMicro",
    intendedUse: "Directional chevron cues and micro indicator nudges (1–2px)",
  },
  {
    id: "sm",
    name: "Small Travel",
    px: motion.distances.smPx,
    cssVar: "--motion-distance-sm",
    dartConst: "AppMotion.distanceSm",
    intendedUse: "Dropdown popovers, menus, and subtle page entry orientation (4px)",
  },
  {
    id: "md",
    name: "Medium Travel",
    px: motion.distances.mdPx,
    cssVar: "--motion-distance-md",
    dartConst: "AppMotion.distanceMd",
    intendedUse: "Dialogs, toast notifications, and bottom sheet settle distance (8px)",
  },
] as const;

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
    title: "Opaque Ledgers & Scoped Liquid Mist",
    summary:
      "Shop counters run in bright daylight and long shifts; operational ledgers, POS tiles, totals, and inputs stay 100% opaque on crisp Cool Mist (#F8F9FC / #FFFFFF) and neutral True Dark (#09090B / #18181B / #202024 / #252529) surfaces, while Royal Indigo (#2D43D6) leads actions and bounded Liquid Mist chrome separates floating bars and overlays.",
    enforcement:
      "Enforce ADR-0011 Scoped Material Contract: keep all data cards/tables opaque, limit blur to <= 2 floating chrome/overlay regions (Web <= 16px, Flutter sigma <= 14), never animate backdrop-filter, and provide reduced-transparency/high-contrast opaque fallbacks.",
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
    id: "rounded-geometry",
    title: "Global Rounded Geometry",
    summary:
      "Inspired by iOS Liquid Glass, every surface and control uses soft, intentional curvature across an 8-step radius scale (6px to pill/circle) with zero sharp square corners, restrained pill usage on dense tables, and consistent Web/Flutter geometry.",
    enforcement:
      "All components bind exclusively to canonical radius tokens (--radius-xs through --radius-circle / AppRadius.*); hardcoded arbitrary border-radius values and square-corner interactive controls are prohibited.",
  },
  {
    id: "operational-myanmar-clarity",
    title: "Operational Precision & Myanmar Clarity",
    summary:
      "Tabular numerals prevent digit jitter in MMK totals, while relaxed 1.6 line-height protects stacked Burmese diacritics from clipping.",
    enforcement:
      "Exact server decimals remain authoritative; bilingual views and Myanmar-safe line heights apply globally.",
  },
  {
    id: "quiet-containers-restrained-accent",
    title: "Quiet Containers & Restrained Brand Accent",
    summary:
      "Surfaces separate via clean tonal steps and crisp hairlines rather than heavy 3:1 control borders, reserving solid Royal Indigo exclusively for primary CTAs.",
    enforcement:
      "Structural containers bind to --border-subtle or fill-first surfaces; active tabs, segmented switches, and filter chips use neutral elevation and restrained tint instead of solid primary indigo.",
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
      "Triggers primary transactions, secondary bordered capsule actions, tertiary/ghost capsule actions, circular icon actions, or destructive voids with unified pill/circle geometry.",
    whenToUse:
      "Use primary capsule once per decision group for checkout, save, or submit; use outline/secondary/ghost capsules for complementary actions; use circular icon buttons (50%) and pill/circle FABs for compact tools; reserve destructive exclusively for voiding invoices or deleting records.",
    whenToAvoid:
      "Avoid putting multiple high-emphasis primary buttons side-by-side, using square corners on buttons, or turning clickable div blocks into fake buttons.",
    a11yRequirements: [
      "Visible focus indicator using --focus-ring on Web",
      "Minimum hit target >= 24px fine / >= 44px coarse on Web and >= 48dp on Mobile",
      "Capsule (--radius-pill / StadiumBorder) or circular (--radius-circle / CircleBorder) geometry with descriptive aria-label on icon buttons",
    ],
    variants: [
      "default / primary (pill)",
      "outline / secondary (pill)",
      "tertiary (pill)",
      "secondary (pill)",
      "ghost (pill)",
      "destructive (pill)",
      "icon (circle)",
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
    name: "Input, Textarea & Label",
    webSymbol:
      "Input + Textarea + Label (apps/web/src/components/ui/input.tsx, textarea.tsx, label.tsx)",
    mobileSymbol: "AppTextField (apps/mobile/lib/core/widgets/app_text_field.dart)",
    purpose:
      "Captures validated single-line or multi-line user input (SKUs, quantities, MMK amounts, notes, auth credentials) with explicit accessible naming and rounded form geometry.",
    whenToUse:
      "Pair every Web Input/Textarea with a Label htmlFor or aria-label (--radius-control-web 10px for compact inputs, --radius-md 14px for Textarea & Mobile inputs); set explicit label on AppTextField.",
    whenToAvoid:
      "Avoid placeholder-only inputs without semantic labels, nested card wrappers around individual fields, or unstyled sharp-cornered inputs.",
    a11yRequirements: [
      "Explicit label-for association on Web and Semantics(textField: true) on Mobile",
      "Visible error states and keyboard focus rings via --focus-ring",
    ],
    variants: ["default (10px/14dp)", "textarea (14px/14dp)", "disabled", "error"],
  },
  {
    id: "search-input",
    name: "SearchInput",
    webSymbol: "SearchInput (apps/web/src/components/ui/search-input.tsx)",
    mobileSymbol: "AppSearchField (apps/mobile/lib/core/widgets/app_search_field.dart)",
    purpose:
      "Provides unified pill-shaped search entry for catalogs, worklists, stock lookups, and the command palette with aligned icon and clear affordance.",
    whenToUse:
      "Use for every catalog, filter-toolbar, palette, or screen search input with full --radius-pill / StadiumBorder geometry, comfortable padding, and circular clear button.",
    whenToAvoid:
      "Avoid sharp rectangular search inputs or misaligned search icons lacking clear-query feedback.",
    a11yRequirements: [
      "Explicit accessible search landmark or label association",
      "Aligned leading search icon and accessible circular clear action",
    ],
    variants: ["toolbar pill (9999px)", "palette pill (9999px)", "mobile search pill"],
  },
  {
    id: "modal-sheet",
    name: "ModalDialog, Drawer & BottomSheet",
    webSymbol:
      "ModalDialog / SlideOverDrawer (apps/web/src/components/ui/modal-dialog.tsx, slide-over-drawer.tsx)",
    mobileSymbol:
      "AppSheetDragHandle + AppBottomSheetScaffold (apps/mobile/lib/core/widgets/app_bottom_sheet_scaffold.dart)",
    purpose:
      "Isolates focused transactional confirmations, receipt previews, preferences, and create/edit forms inside generous curved containers (--radius-xl 24px dialogs/exposed drawer edges, --radius-2xl 28px bottom sheets).",
    whenToUse:
      "Use ModalDialog (24px) for discrete confirmations/receipts, SlideOverDrawer (24px exposed start edge) for desktop inspector panels, and AppBottomSheetScaffold (28dp top corners) for mobile thumb sheets.",
    whenToAvoid:
      "Avoid square-cornered dialog/drawer containers, stacking multiple modals, or losing background scroll lock (overscroll-behavior: contain).",
    a11yRequirements: [
      "Focus trapping via native dialog top-layer showModal() and Escape key dismissal",
      "Explicit Close button label and ExcludeSemantics on decorative mobile drag handle",
    ],
    variants: ["centered dialog (24px)", "slide-over drawer (24px)", "modal bottom sheet (28dp)"],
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
  {
    id: "select-checkbox",
    name: "Select & Checkbox",
    webSymbol: "Select / Checkbox (apps/web/src/components/ui/select.tsx, checkbox.tsx)",
    mobileSymbol: "DropdownButtonFormField / Checkbox / FilterChip (material_ui + AppTheme)",
    purpose:
      "Standardizes branch/customer/status selectors and boolean multi-select toggles with --radius-sm (10px) selects, --radius-xs (6px) checkboxes, uniform borders, and keyboard focus indicators.",
    whenToUse:
      "Use Select and Checkbox in filter toolbars, POS cart lines, invoice builders, and drawers rather than unstyled native controls.",
    whenToAvoid:
      "Avoid duplicating raw <select> class strings or leaving checkboxes with sharp unstyled corners.",
    a11yRequirements: [
      "Explicit Label htmlFor or aria-label paired with >= 3:1 --border-default boundaries",
      "Visible :focus-visible outline via --focus-ring on Web and >= 48dp touch height on Mobile",
    ],
    variants: ["default select (10px/14dp)", "disabled select", "rounded checkbox (6px)"],
  },
  {
    id: "switch-radio",
    name: "Switch & Radio",
    webSymbol: "Switch / Radio (apps/web/src/components/ui/switch.tsx, radio.tsx)",
    mobileSymbol: "Switch / RadioListTile (material_ui + AppTheme.switchTheme)",
    purpose:
      "Provides accessible capsule boolean switches (--radius-pill track + --radius-circle thumb) and circular mutually exclusive radio controls (--radius-circle).",
    whenToUse:
      "Use Switch for instant binary toggles (with role='switch' and aria-checked) and Radio for mutually exclusive single-choice selections.",
    whenToAvoid:
      "Avoid using Switch for multi-step form submissions without clear immediate effect or square-cornered toggles.",
    a11yRequirements: [
      "role='switch' with aria-checked and visible label on Web",
      "forced-colors: active preserves native OS contrast for Switch and Radio",
    ],
    variants: ["capsule switch (pill)", "circular radio (50%)"],
  },
  {
    id: "glass-material",
    name: "Liquid Mist Chrome & Overlays",
    webSymbol:
      ".erp-mist-bar / .erp-mist-overlay / .erp-mist-floating (apps/web/src/app/globals.css)",
    mobileSymbol:
      "AppGlassSurface / AppBottomSheetScaffold (apps/mobile/lib/core/widgets/app_glass_surface.dart, app_bottom_sheet_scaffold.dart)",
    purpose:
      "Provides restrained translucent depth exclusively for sticky top chrome, floating POS cart bars, popovers, command palettes, drawers, toasts, and modal bottom sheets per ADR-0011.",
    whenToUse:
      "Apply strictly to approved Layer B floating chrome/overlays (<= 2 simultaneous blur layers per viewport) where scrolling content sits beneath persistent controls.",
    whenToAvoid:
      "NEVER apply blur/translucency inside scrolling POS product grids, ledger tables, Cards, inputs, Alert banners, NavigationBar (Wave 3B deferred), or printable receipts.",
    a11yRequirements: [
      "Alpha-composited WCAG 2.1 AA contrast (>= 4.5:1) over worst-case underlying colors",
      "Mandatory opaque fallback under prefers-reduced-transparency, prefers-contrast, forced-colors, print, and Flutter highContrast/disableAnimations",
    ],
    variants: [
      "chrome (12px / sigma 10)",
      "floating (10px / sigma 10)",
      "overlay (16px / sigma 12)",
    ],
  },
  {
    id: "segmented-control",
    name: "Segmented Control",
    webSymbol: "SegmentedControl (apps/web/src/components/ui/segmented-control.tsx)",
    mobileSymbol: "SegmentedButtonThemeData (apps/mobile/lib/core/theme/app_theme.dart)",
    purpose:
      "Switches mutually exclusive view scopes (date ranges, chart granularity, metric toggles) inside a quiet pill track without competing with primary action buttons.",
    whenToUse:
      "Use for 2-4 compact option toggles embedded inside page headers, toolbars, or chart cards.",
    whenToAvoid:
      "Never use for primary page navigation links or form multi-select tags (use Navigation Tabs or Filter Chips).",
    a11yRequirements: [
      "role='group' with explicit aria-label and aria-pressed per segment",
      "High-contrast text contrast >= 4.5:1 on --bg-segment-selected",
      "Visible focus-visible outline on keyboard navigation",
    ],
    variants: ["sm (24px compact chart toggle)", "md (28px header/toolbar toggle)"],
  },
] as const;
