import { toCssRgbAlpha, toDartColorWithAlphaLiteral } from "./contrast.js";
import {
  breakpoints,
  iconSignals,
  materials,
  motion,
  radii,
  semanticColors,
  spacing,
  surfacePresets,
  touchTargets,
  typography,
  type IconSignalScheme,
  type LiquidMistScheme,
  type SemanticColorScheme,
} from "./tokens.js";

function emitSchemeVars(
  scheme: SemanticColorScheme,
  surface: typeof surfacePresets.light | typeof surfacePresets.dark,
  mist: LiquidMistScheme,
  signals: IconSignalScheme,
): readonly string[] {
  return [
    `--bg-canvas: ${scheme.canvas.toLowerCase()};`,
    `--bg-surface: ${surface.bgSurface};`,
    `--bg-surface-solid: ${scheme.surface.toLowerCase()};`,
    `--bg-surface-muted: ${surface.bgSurfaceMuted};`,
    `--bg-surface-elevated: ${surface.bgSurfaceElevated};`,
    `--bg-sidebar: ${surface.bgSidebar};`,
    `--bg-topbar: ${surface.bgTopbar};`,
    `--bg-input: ${surface.bgInput};`,
    `--text-primary: ${scheme.textPrimary.toLowerCase()};`,
    `--text-secondary: ${scheme.textSecondary.toLowerCase()};`,
    `--text-muted: ${scheme.textMuted.toLowerCase()};`,
    `--border-default: ${scheme.controlBorder.toLowerCase()};`,
    `--border-subtle: ${surface.borderSubtle};`,
    `--accent-primary: ${scheme.primary.toLowerCase()};`,
    `--accent-primary-hover: ${scheme.primaryHover.toLowerCase()};`,
    `--accent-primary-ink: ${scheme.onPrimary.toLowerCase()};`,
    `--accent-interactive: ${scheme.accent.toLowerCase()};`,
    `--focus-ring: ${scheme.focusRing.toLowerCase()};`,
    `--accent-soft-bg: ${surface.accentSoftBg};`,
    `--accent-soft-border: ${surface.accentSoftBorder};`,
    `--accent-teal: ${surface.accentTeal};`,
    `--table-header-bg: ${surface.tableHeaderBg};`,
    `--table-row-hover: ${surface.tableRowHover};`,
    `--bg-segment-selected: ${surface.segmentSelectedBg};`,
    `--scrollbar-thumb: ${surface.scrollbarThumb};`,
    `--status-success-fg: ${scheme.success.toLowerCase()};`,
    `--status-success-bg: ${surface.statusSuccessBg};`,
    `--status-success-border: ${scheme.successBorder.toLowerCase()};`,
    `--status-warning-fg: ${scheme.warning.toLowerCase()};`,
    `--status-warning-bg: ${surface.statusWarningBg};`,
    `--status-warning-border: ${scheme.warningBorder.toLowerCase()};`,
    `--status-danger-fg: ${scheme.danger.toLowerCase()};`,
    `--status-danger-bg: ${surface.statusDangerBg};`,
    `--status-danger-border: ${scheme.dangerBorder.toLowerCase()};`,
    `--status-danger-solid: ${scheme.dangerSolid.toLowerCase()};`,
    `--status-danger-solid-hover: ${scheme.dangerHover.toLowerCase()};`,
    `--status-danger-on-solid: ${scheme.onDanger.toLowerCase()};`,
    `--status-info-fg: ${scheme.accent.toLowerCase()};`,
    `--status-info-bg: ${surface.statusInfoBg};`,
    `--status-info-border: ${scheme.accentSoftBorder.toLowerCase()};`,
    `--status-neutral-fg: ${scheme.neutral.toLowerCase()};`,
    `--status-neutral-bg: ${surface.statusNeutralBg};`,
    `--status-neutral-border: ${scheme.neutralBorder.toLowerCase()};`,
    `--status-loyalty-fg: ${signals.loyaltyText.toLowerCase()};`,
    `--status-loyalty-bg: ${signals.loyaltySoft.toLowerCase()};`,
    `--status-loyalty-border: ${signals.loyaltyBorder.toLowerCase()};`,
    `--icon-signal-success: ${signals.success.toLowerCase()};`,
    `--icon-signal-warning: ${signals.warning.toLowerCase()};`,
    `--icon-signal-danger: ${signals.danger.toLowerCase()};`,
    `--icon-signal-info: ${signals.info.toLowerCase()};`,
    `--icon-signal-teal: ${signals.teal.toLowerCase()};`,
    `--icon-signal-purple: ${signals.purple.toLowerCase()};`,
    `--pill-danger-bg: ${signals.pillDangerBg.toLowerCase()};`,
    `--pill-danger-hover: ${signals.pillDangerHover.toLowerCase()};`,
    `--mist-chrome-bg: ${toCssRgbAlpha(mist.chrome.baseHex, mist.chrome.alpha)};`,
    `--mist-chrome-border: ${toCssRgbAlpha(mist.chrome.borderHex, mist.chrome.borderAlpha)};`,
    `--mist-chrome-specular: ${toCssRgbAlpha(mist.chrome.specularHex, mist.chrome.specularAlpha)};`,
    `--mist-floating-bg: ${toCssRgbAlpha(mist.floating.baseHex, mist.floating.alpha)};`,
    `--mist-floating-border: ${toCssRgbAlpha(mist.floating.borderHex, mist.floating.borderAlpha)};`,
    `--mist-floating-specular: ${toCssRgbAlpha(mist.floating.specularHex, mist.floating.specularAlpha)};`,
    `--mist-overlay-bg: ${toCssRgbAlpha(mist.overlay.baseHex, mist.overlay.alpha)};`,
    `--mist-overlay-border: ${toCssRgbAlpha(mist.overlay.borderHex, mist.overlay.borderAlpha)};`,
    `--mist-overlay-specular: ${toCssRgbAlpha(mist.overlay.specularHex, mist.overlay.specularAlpha)};`,
    `--mist-scrim-bg: ${toCssRgbAlpha(mist.scrim.baseHex, mist.scrim.alpha)};`,
    `--elevation-card: ${mist.elevation.card};`,
    `--elevation-floating: ${mist.elevation.floating};`,
    `--elevation-overlay: ${mist.elevation.overlay};`,
  ];
}

function emitLightDarkPairs(): readonly string[] {
  const l = semanticColors.light;
  const d = semanticColors.dark;
  const sl = surfacePresets.light;
  const sd = surfacePresets.dark;
  const ml = materials.light;
  const md = materials.dark;
  const il = iconSignals.light;
  const id = iconSignals.dark;

  const pair = (name: string, lightVal: string, darkVal: string): string =>
    `${name}: light-dark(${lightVal}, ${darkVal});`;

  return [
    pair("--bg-canvas", l.canvas.toLowerCase(), d.canvas.toLowerCase()),
    pair("--bg-surface", sl.bgSurface, sd.bgSurface),
    pair("--bg-surface-solid", l.surface.toLowerCase(), d.surface.toLowerCase()),
    pair("--bg-surface-muted", sl.bgSurfaceMuted, sd.bgSurfaceMuted),
    pair("--bg-surface-elevated", sl.bgSurfaceElevated, sd.bgSurfaceElevated),
    pair("--bg-sidebar", sl.bgSidebar, sd.bgSidebar),
    pair("--bg-topbar", sl.bgTopbar, sd.bgTopbar),
    pair("--bg-input", sl.bgInput, sd.bgInput),
    pair("--text-primary", l.textPrimary.toLowerCase(), d.textPrimary.toLowerCase()),
    pair("--text-secondary", l.textSecondary.toLowerCase(), d.textSecondary.toLowerCase()),
    pair("--text-muted", l.textMuted.toLowerCase(), d.textMuted.toLowerCase()),
    pair("--border-default", l.controlBorder.toLowerCase(), d.controlBorder.toLowerCase()),
    pair("--border-subtle", sl.borderSubtle, sd.borderSubtle),
    pair("--accent-primary", l.primary.toLowerCase(), d.primary.toLowerCase()),
    pair("--accent-primary-hover", l.primaryHover.toLowerCase(), d.primaryHover.toLowerCase()),
    pair("--accent-primary-ink", l.onPrimary.toLowerCase(), d.onPrimary.toLowerCase()),
    pair("--accent-interactive", l.accent.toLowerCase(), d.accent.toLowerCase()),
    pair("--focus-ring", l.focusRing.toLowerCase(), d.focusRing.toLowerCase()),
    pair("--accent-soft-bg", sl.accentSoftBg, sd.accentSoftBg),
    pair("--accent-soft-border", sl.accentSoftBorder, sd.accentSoftBorder),
    pair("--accent-teal", sl.accentTeal, sd.accentTeal),
    pair("--table-header-bg", sl.tableHeaderBg, sd.tableHeaderBg),
    pair("--table-row-hover", sl.tableRowHover, sd.tableRowHover),
    pair("--bg-segment-selected", sl.segmentSelectedBg, sd.segmentSelectedBg),
    pair("--scrollbar-thumb", sl.scrollbarThumb, sd.scrollbarThumb),
    pair("--status-success-fg", l.success.toLowerCase(), d.success.toLowerCase()),
    pair("--status-success-bg", sl.statusSuccessBg, sd.statusSuccessBg),
    pair("--status-success-border", l.successBorder.toLowerCase(), d.successBorder.toLowerCase()),
    pair("--status-warning-fg", l.warning.toLowerCase(), d.warning.toLowerCase()),
    pair("--status-warning-bg", sl.statusWarningBg, sd.statusWarningBg),
    pair("--status-warning-border", l.warningBorder.toLowerCase(), d.warningBorder.toLowerCase()),
    pair("--status-danger-fg", l.danger.toLowerCase(), d.danger.toLowerCase()),
    pair("--status-danger-bg", sl.statusDangerBg, sd.statusDangerBg),
    pair("--status-danger-border", l.dangerBorder.toLowerCase(), d.dangerBorder.toLowerCase()),
    pair("--status-danger-solid", l.dangerSolid.toLowerCase(), d.dangerSolid.toLowerCase()),
    pair("--status-danger-solid-hover", l.dangerHover.toLowerCase(), d.dangerHover.toLowerCase()),
    pair("--status-danger-on-solid", l.onDanger.toLowerCase(), d.onDanger.toLowerCase()),
    pair("--status-info-fg", l.accent.toLowerCase(), d.accent.toLowerCase()),
    pair("--status-info-bg", sl.statusInfoBg, sd.statusInfoBg),
    pair(
      "--status-info-border",
      l.accentSoftBorder.toLowerCase(),
      d.accentSoftBorder.toLowerCase(),
    ),
    pair("--status-neutral-fg", l.neutral.toLowerCase(), d.neutral.toLowerCase()),
    pair("--status-neutral-bg", sl.statusNeutralBg, sd.statusNeutralBg),
    pair("--status-neutral-border", l.neutralBorder.toLowerCase(), d.neutralBorder.toLowerCase()),
    pair("--status-loyalty-fg", il.loyaltyText.toLowerCase(), id.loyaltyText.toLowerCase()),
    pair("--status-loyalty-bg", il.loyaltySoft.toLowerCase(), id.loyaltySoft.toLowerCase()),
    pair("--status-loyalty-border", il.loyaltyBorder.toLowerCase(), id.loyaltyBorder.toLowerCase()),
    pair("--icon-signal-success", il.success.toLowerCase(), id.success.toLowerCase()),
    pair("--icon-signal-warning", il.warning.toLowerCase(), id.warning.toLowerCase()),
    pair("--icon-signal-danger", il.danger.toLowerCase(), id.danger.toLowerCase()),
    pair("--icon-signal-info", il.info.toLowerCase(), id.info.toLowerCase()),
    pair("--icon-signal-teal", il.teal.toLowerCase(), id.teal.toLowerCase()),
    pair("--icon-signal-purple", il.purple.toLowerCase(), id.purple.toLowerCase()),
    pair("--pill-danger-bg", il.pillDangerBg.toLowerCase(), id.pillDangerBg.toLowerCase()),
    pair("--pill-danger-hover", il.pillDangerHover.toLowerCase(), id.pillDangerHover.toLowerCase()),
    pair(
      "--mist-chrome-bg",
      toCssRgbAlpha(ml.chrome.baseHex, ml.chrome.alpha),
      toCssRgbAlpha(md.chrome.baseHex, md.chrome.alpha),
    ),
    pair(
      "--mist-chrome-border",
      toCssRgbAlpha(ml.chrome.borderHex, ml.chrome.borderAlpha),
      toCssRgbAlpha(md.chrome.borderHex, md.chrome.borderAlpha),
    ),
    pair(
      "--mist-chrome-specular",
      toCssRgbAlpha(ml.chrome.specularHex, ml.chrome.specularAlpha),
      toCssRgbAlpha(md.chrome.specularHex, md.chrome.specularAlpha),
    ),
    pair(
      "--mist-floating-bg",
      toCssRgbAlpha(ml.floating.baseHex, ml.floating.alpha),
      toCssRgbAlpha(md.floating.baseHex, md.floating.alpha),
    ),
    pair(
      "--mist-floating-border",
      toCssRgbAlpha(ml.floating.borderHex, ml.floating.borderAlpha),
      toCssRgbAlpha(md.floating.borderHex, md.floating.borderAlpha),
    ),
    pair(
      "--mist-floating-specular",
      toCssRgbAlpha(ml.floating.specularHex, ml.floating.specularAlpha),
      toCssRgbAlpha(md.floating.specularHex, md.floating.specularAlpha),
    ),
    pair(
      "--mist-overlay-bg",
      toCssRgbAlpha(ml.overlay.baseHex, ml.overlay.alpha),
      toCssRgbAlpha(md.overlay.baseHex, md.overlay.alpha),
    ),
    pair(
      "--mist-overlay-border",
      toCssRgbAlpha(ml.overlay.borderHex, ml.overlay.borderAlpha),
      toCssRgbAlpha(md.overlay.borderHex, md.overlay.borderAlpha),
    ),
    pair(
      "--mist-overlay-specular",
      toCssRgbAlpha(ml.overlay.specularHex, ml.overlay.specularAlpha),
      toCssRgbAlpha(md.overlay.specularHex, md.overlay.specularAlpha),
    ),
    pair(
      "--mist-scrim-bg",
      toCssRgbAlpha(ml.scrim.baseHex, ml.scrim.alpha),
      toCssRgbAlpha(md.scrim.baseHex, md.scrim.alpha),
    ),
  ];
}

function indent(lines: readonly string[], prefix: string): string {
  return lines.map((line) => `${prefix}${line}`).join("\n");
}

function wrapCommaListValue(items: readonly string[], indentStr: string): string {
  const lines: string[] = [];
  let currentLine = `${indentStr}  `;
  for (let idx = 0; idx < items.length; idx += 1) {
    const token = `${items[idx]}${idx === items.length - 1 ? ";" : ","}`;
    const candidate =
      currentLine === `${indentStr}  ` ? `${currentLine}${token}` : `${currentLine} ${token}`;
    if (candidate.length <= 100 || currentLine === `${indentStr}  `) {
      currentLine = candidate;
    } else {
      lines.push(currentLine);
      currentLine = `${indentStr}  ${token}`;
    }
  }
  lines.push(currentLine);
  return lines.join("\n");
}

function formatCssDeclaration(decl: string, indentStr: string): string {
  // Wrap CSS custom property values exceeding Prettier's 100-column budget when needed.
  const full = `${indentStr}${decl}`;
  if (full.length <= 100) {
    return full;
  }
  const colonIdx = decl.indexOf(": ");
  if (colonIdx === -1) {
    return full;
  }
  const prop = decl.slice(0, colonIdx);
  const val = decl.slice(colonIdx + 2);
  if (prop === "--font-sans" || prop === "--font-myanmar") {
    const rawParts = val.slice(0, -1).split(", ");
    return `${indentStr}${prop}:\n${wrapCommaListValue(rawParts, indentStr)}`;
  }
  return full;
}

function toKebabCase(value: string): string {
  return value.replace(/[A-Z]/g, (match) => `-${match.toLowerCase()}`);
}

function toPascalCase(value: string): string {
  return value.slice(0, 1).toUpperCase() + value.slice(1);
}

function pxToRem(px: number): string {
  return `${Number((px / 16).toFixed(5))}rem`;
}

/**
 * Generates Web CSS custom properties (`packages/design-tokens/generated/tokens.css`)
 * in a Prettier-consistent format ready for direct `@import` inside `apps/web`.
 */
export function generateWebTokensCss(): string {
  const typographyVars = Object.entries(typography.scale).flatMap(([roleKey, token]) => {
    const kebab = toKebabCase(roleKey);
    return [
      `--type-${kebab}-size: ${pxToRem(token.fontSizePx)};`,
      `--type-${kebab}-line: ${pxToRem(token.lineHeightPx)};`,
      `--type-${kebab}-my-line: ${token.myanmarLineHeight};`,
      `--type-${kebab}-weight: ${token.fontWeight};`,
      `--type-${kebab}-tracking: ${token.letterSpacingPx}px;`,
    ];
  });

  const foundationVars = [
    `--bp-sm: ${breakpoints.sm}px;`,
    `--bp-md: ${breakpoints.md}px;`,
    `--bp-lg: ${breakpoints.lg}px;`,
    `--bp-xl: ${breakpoints.xl}px;`,
    `--bp-wide: ${breakpoints.wide}px;`,
    `--space-xs: ${spacing.xs}px;`,
    `--space-sm: ${spacing.sm}px;`,
    `--space-md: ${spacing.md}px;`,
    `--space-lg: ${spacing.lg}px;`,
    `--space-xl: ${spacing.xl}px;`,
    `--space-xxl: ${spacing.xxl}px;`,
    `--space-xxxl: ${spacing.xxxl}px;`,
    `--radius-xs: ${radii.xs}px;`,
    `--radius-sm: ${radii.sm}px;`,
    `--radius-md: ${radii.md}px;`,
    `--radius-lg: ${radii.lg}px;`,
    `--radius-xl: ${radii.xl}px;`,
    `--radius-2xl: ${radii["2xl"]}px;`,
    `--radius-pill: ${radii.pill}px;`,
    `--radius-circle: ${radii.circle};`,
    "--radius-checkbox: var(--radius-xs);",
    "--radius-control-web: var(--radius-sm);",
    "--radius-control: var(--radius-md);",
    "--radius-button: var(--radius-pill);",
    "--radius-search: var(--radius-pill);",
    "--radius-card: var(--radius-lg);",
    "--radius-dialog: var(--radius-xl);",
    "--radius-sheet: var(--radius-2xl);",
    "--radius-badge: var(--radius-pill);",
    `--motion-instant: ${motion.instantMs}ms;`,
    `--motion-micro: ${motion.microMs}ms;`,
    `--motion-fast: ${motion.fastMs}ms;`,
    `--motion-feedback: ${motion.feedbackMs}ms;`,
    `--motion-normal: ${motion.normalMs}ms;`,
    `--motion-moderate: ${motion.moderateMs}ms;`,
    `--motion-page: ${motion.pageMs}ms;`,
    `--motion-slow: ${motion.slowMs}ms;`,
    `--ease-standard: ${motion.easingStandard};`,
    `--ease-enter: ${motion.easingEnter};`,
    `--ease-exit: ${motion.easingExit};`,
    `--ease-linear: ${motion.easingLinear};`,
    `--motion-distance-micro: ${motion.distances.microPx}px;`,
    `--motion-distance-sm: ${motion.distances.smPx}px;`,
    `--motion-distance-md: ${motion.distances.mdPx}px;`,
    `--motion-scale-press: ${motion.scales.press};`,
    `--motion-scale-enter: ${motion.scales.subtleEnter};`,
    `--mist-blur-floating: ${materials.light.floating.webBlurPx}px;`,
    `--mist-blur-chrome: ${materials.light.chrome.webBlurPx}px;`,
    `--mist-blur-overlay: ${materials.light.overlay.webBlurPx}px;`,
    `--mist-blur-scrim: ${materials.light.scrim.webBlurPx}px;`,
    `--font-sans: ${typography.latinFontStack};`,
    `--font-myanmar: ${typography.myanmarFontStack};`,
    `--line-height-myanmar: ${typography.myanmarLineHeight};`,
    ...typographyVars,
  ];

  const lightVars = emitSchemeVars(
    semanticColors.light,
    surfacePresets.light,
    materials.light,
    iconSignals.light,
  );
  const darkVars = emitSchemeVars(
    semanticColors.dark,
    surfacePresets.dark,
    materials.dark,
    iconSignals.dark,
  );
  const lightDarkPairs = emitLightDarkPairs();

  const rootBody = [...foundationVars, ...lightVars]
    .map((line) => formatCssDeclaration(line, "  "))
    .join("\n");

  return [
    "/* AUTO-GENERATED by @retail-erp/design-tokens — DO NOT EDIT DIRECTLY.",
    " * Run `pnpm --filter @retail-erp/design-tokens generate` after updating src/tokens.ts.",
    " */",
    "",
    ":root {",
    rootBody,
    "}",
    "",
    "@supports (color: light-dark(#fff, #000)) {",
    "  :root {",
    indent(lightDarkPairs, "    "),
    "  }",
    "}",
    "",
    "@media (prefers-color-scheme: dark) {",
    '  :root:not([data-theme="LIGHT"]) {',
    indent(darkVars, "    "),
    "  }",
    "}",
    "",
    "html.dark,",
    '[data-theme-preview="dark"] {',
    "  color-scheme: dark;",
    indent(darkVars, "  "),
    "}",
    "",
    'html[data-theme="LIGHT"]:not(.dark),',
    '[data-theme-preview="light"] {',
    "  color-scheme: light;",
    indent(lightVars, "  "),
    "}",
    "",
  ].join("\n");
}

function dartHex(hex: string): string {
  return `Color(0xFF${hex.slice(1).toUpperCase()})`;
}

/**
 * Generates Dart static design token constants (`apps/mobile/lib/core/theme/app_tokens.g.dart`)
 * matching `dart format` so `apps/mobile` builds independently of Node/pnpm.
 */
export function generateFlutterTokensDart(): string {
  const l = semanticColors.light;
  const d = semanticColors.dark;
  const sl = surfacePresets.light;
  const sd = surfacePresets.dark;
  const ml = materials.light;
  const md = materials.dark;
  const il = iconSignals.light;
  const id = iconSignals.dark;
  const hcl = iconSignals.highContrastLight;
  const hcd = iconSignals.highContrastDark;

  const typographyDartLines = Object.entries(typography.scale).flatMap(([roleKey, token]) => {
    const pascal = toPascalCase(roleKey);
    return [
      `  static const double type${pascal}Size = ${token.fontSizePx};`,
      `  static const double type${pascal}LineHeight = ${token.lineHeightPx};`,
      `  static const double type${pascal}MyLineHeight = ${token.myanmarLineHeight};`,
      `  static const FontWeight type${pascal}Weight = FontWeight.w${token.fontWeight};`,
      `  static const double type${pascal}Tracking = ${token.letterSpacingPx};`,
      `  static const bool type${pascal}Tabular = ${token.tabularNums};`,
    ];
  });

  return [
    "// GENERATED CODE — DO NOT MODIFY BY HAND.",
    "// Source: packages/design-tokens/src/tokens.ts",
    "// Run `pnpm --filter @retail-erp/design-tokens generate` to update.",
    "",
    "part of 'app_tokens.dart';",
    "",
    "abstract final class GeneratedDesignTokens {",
    `  static const String latinFontFamily = 'Inter';`,
    `  static const String myanmarFontFamily = 'NotoSansMyanmar';`,
    "",
    `  static const double breakpointSm = ${breakpoints.sm};`,
    `  static const double breakpointMd = ${breakpoints.md};`,
    `  static const double breakpointLg = ${breakpoints.lg};`,
    `  static const double breakpointXl = ${breakpoints.xl};`,
    `  static const double breakpointWide = ${breakpoints.wide};`,
    "",
    `  static const double spaceXs = ${spacing.xs};`,
    `  static const double spaceSm = ${spacing.sm};`,
    `  static const double spaceMd = ${spacing.md};`,
    `  static const double spaceLg = ${spacing.lg};`,
    `  static const double spaceXl = ${spacing.xl};`,
    `  static const double spaceXxl = ${spacing.xxl};`,
    `  static const double spaceXxxl = ${spacing.xxxl};`,
    "",
    `  static const double radiusXs = ${radii.xs};`,
    `  static const double radiusSm = ${radii.sm};`,
    `  static const double radiusMd = ${radii.md};`,
    `  static const double radiusLg = ${radii.lg};`,
    `  static const double radiusXl = ${radii.xl};`,
    `  static const double radiusXxl = ${radii["2xl"]};`,
    `  static const double radiusPill = ${radii.pill};`,
    `  static const double radiusCircle = ${radii.pill};`,
    `  static const double radiusCheckbox = ${radii.checkbox};`,
    `  static const double radiusMetricIcon = ${radii.metricIcon};`,
    `  static const double radiusControl = ${radii.control};`,
    `  static const double radiusButton = ${radii.button};`,
    `  static const double radiusSearch = ${radii.search};`,
    `  static const double radiusCard = ${radii.card};`,
    `  static const double radiusDialog = ${radii.dialog};`,
    `  static const double radiusSheet = ${radii.sheet};`,
    `  static const double radiusBadge = ${radii.badge};`,
    "",
    `  static const double touchTargetMinSize = ${touchTargets.mobileMinDp};`,
    `  static const double myanmarLineHeight = ${typography.myanmarLineHeight};`,
    ...typographyDartLines,
    `  static const double mistBlurFloatingSigma = ${ml.floating.flutterBlurSigma};`,
    `  static const double mistBlurChromeSigma = ${ml.chrome.flutterBlurSigma};`,
    `  static const double mistBlurOverlaySigma = ${ml.overlay.flutterBlurSigma};`,
    "",
    `  static const Duration motionInstant = Duration.zero;`,
    `  static const Duration motionMicro = Duration(milliseconds: ${motion.microMs});`,
    `  static const Duration motionFast = Duration(milliseconds: ${motion.fastMs});`,
    `  static const Duration motionFeedback = Duration(milliseconds: ${motion.feedbackMs});`,
    `  static const Duration motionNormal = Duration(milliseconds: ${motion.normalMs});`,
    `  static const Duration motionModerate = Duration(milliseconds: ${motion.moderateMs});`,
    `  static const Duration motionPage = Duration(milliseconds: ${motion.pageMs});`,
    `  static const Duration motionSlow = Duration(milliseconds: ${motion.slowMs});`,
    `  static const Curve easeStandard = Cubic(${motion.easings.standard.cubic.join(", ")});`,
    `  static const Curve easeEnter = Cubic(${motion.easings.enter.cubic.join(", ")});`,
    `  static const Curve easeExit = Cubic(${motion.easings.exit.cubic.join(", ")});`,
    `  static const Curve easeLinear = Curves.linear;`,
    `  static const double motionDistanceMicro = ${motion.distances.microPx};`,
    `  static const double motionDistanceSm = ${motion.distances.smPx};`,
    `  static const double motionDistanceMd = ${motion.distances.mdPx};`,
    `  static const double motionScalePress = ${motion.scales.press};`,
    `  static const double motionScaleEnter = ${motion.scales.subtleEnter};`,
    "",
    `  static const Color lightCanvas = ${dartHex(l.canvas)};`,
    `  static const Color lightSurface = ${dartHex(l.surface)};`,
    `  static const Color lightSurfaceSubtle = ${dartHex(l.surfaceSubtle)};`,
    `  static const Color lightSurfaceElevated = ${dartHex(l.surfaceElevated)};`,
    `  static const Color lightSegmentSelectedBg = ${dartHex(sl.segmentSelectedBg)};`,
    `  static const Color lightBorder = ${dartHex(l.border)};`,
    `  static const Color lightControlBorder = ${dartHex(l.controlBorder)};`,
    `  static const Color lightPrimary = ${dartHex(l.primary)};`,
    `  static const Color lightOnPrimary = ${dartHex(l.onPrimary)};`,
    `  static const Color lightAccent = ${dartHex(l.accent)};`,
    `  static const Color lightAccentTeal = ${dartHex(sl.accentTeal)};`,
    `  static const Color lightAccentSoft = ${dartHex(l.accentSoft)};`,
    `  static const Color lightAccentSoftBorder = ${dartHex(l.accentSoftBorder)};`,
    `  static const Color lightLoyalty = ${dartHex(il.loyaltyText)};`,
    `  static const Color lightLoyaltySoft = ${dartHex(il.loyaltySoft)};`,
    `  static const Color lightLoyaltyBorder = ${dartHex(il.loyaltyBorder)};`,
    `  static const Color lightWarning = ${dartHex(l.warning)};`,
    `  static const Color lightWarningSoft = ${dartHex(l.warningSoft)};`,
    `  static const Color lightWarningBorder = ${dartHex(l.warningBorder)};`,
    `  static const Color lightSuccess = ${dartHex(l.success)};`,
    `  static const Color lightSuccessSoft = ${dartHex(l.successSoft)};`,
    `  static const Color lightSuccessBorder = ${dartHex(l.successBorder)};`,
    `  static const Color lightDanger = ${dartHex(l.danger)};`,
    `  static const Color lightDangerSolid = ${dartHex(l.dangerSolid)};`,
    `  static const Color lightOnDanger = ${dartHex(l.onDanger)};`,
    `  static const Color lightDangerSoft = ${dartHex(l.dangerSoft)};`,
    `  static const Color lightDangerBorder = ${dartHex(l.dangerBorder)};`,
    `  static const Color lightNeutralBorder = ${dartHex(l.neutralBorder)};`,
    `  static const Color lightTextPrimary = ${dartHex(l.textPrimary)};`,
    `  static const Color lightTextSecondary = ${dartHex(l.textSecondary)};`,
    `  static const Color lightTextMuted = ${dartHex(l.textMuted)};`,
    `  static const Color lightIconSuccess = ${dartHex(il.success)};`,
    `  static const Color lightIconWarning = ${dartHex(il.warning)};`,
    `  static const Color lightIconDanger = ${dartHex(il.danger)};`,
    `  static const Color lightIconInfo = ${dartHex(il.info)};`,
    `  static const Color lightIconTeal = ${dartHex(il.teal)};`,
    `  static const Color lightIconPurple = ${dartHex(il.purple)};`,
    `  static const Color hcLightIconSuccess = ${dartHex(hcl.success)};`,
    `  static const Color hcLightIconWarning = ${dartHex(hcl.warning)};`,
    `  static const Color hcLightIconDanger = ${dartHex(hcl.danger)};`,
    `  static const Color hcLightIconInfo = ${dartHex(hcl.info)};`,
    `  static const Color hcLightIconTeal = ${dartHex(hcl.teal)};`,
    `  static const Color hcLightIconPurple = ${dartHex(hcl.purple)};`,
    `  static const Color lightMistChromeBg = ${toDartColorWithAlphaLiteral(ml.chrome.baseHex, ml.chrome.alpha)};`,
    `  static const Color lightMistChromeBorder = ${toDartColorWithAlphaLiteral(ml.chrome.borderHex, ml.chrome.borderAlpha)};`,
    `  static const Color lightMistChromeSpecular = ${toDartColorWithAlphaLiteral(ml.chrome.specularHex, ml.chrome.specularAlpha)};`,
    `  static const Color lightMistFloatingBg = ${toDartColorWithAlphaLiteral(ml.floating.baseHex, ml.floating.alpha)};`,
    `  static const Color lightMistFloatingBorder = ${toDartColorWithAlphaLiteral(ml.floating.borderHex, ml.floating.borderAlpha)};`,
    `  static const Color lightMistFloatingSpecular = ${toDartColorWithAlphaLiteral(ml.floating.specularHex, ml.floating.specularAlpha)};`,
    `  static const Color lightMistOverlayBg = ${toDartColorWithAlphaLiteral(ml.overlay.baseHex, ml.overlay.alpha)};`,
    `  static const Color lightMistOverlayBorder = ${toDartColorWithAlphaLiteral(ml.overlay.borderHex, ml.overlay.borderAlpha)};`,
    `  static const Color lightMistOverlaySpecular = ${toDartColorWithAlphaLiteral(ml.overlay.specularHex, ml.overlay.specularAlpha)};`,
    `  static const Color lightMistScrimBg = ${toDartColorWithAlphaLiteral(ml.scrim.baseHex, ml.scrim.alpha)};`,
    "",
    `  static const Color darkCanvas = ${dartHex(d.canvas)};`,
    `  static const Color darkSurface = ${dartHex(d.surface)};`,
    `  static const Color darkSurfaceSubtle = ${dartHex(d.surfaceSubtle)};`,
    `  static const Color darkSurfaceElevated = ${dartHex(d.surfaceElevated)};`,
    `  static const Color darkSegmentSelectedBg = ${dartHex(sd.segmentSelectedBg)};`,
    `  static const Color darkBorder = ${dartHex(d.border)};`,
    `  static const Color darkControlBorder = ${dartHex(d.controlBorder)};`,
    `  static const Color darkPrimary = ${dartHex(d.primary)};`,
    `  static const Color darkOnPrimary = ${dartHex(d.onPrimary)};`,
    `  static const Color darkAccent = ${dartHex(d.accent)};`,
    `  static const Color darkAccentTeal = ${dartHex(sd.accentTeal)};`,
    `  static const Color darkAccentSoft = ${dartHex(d.accentSoft)};`,
    `  static const Color darkAccentSoftBorder = ${dartHex(d.accentSoftBorder)};`,
    `  static const Color darkLoyalty = ${dartHex(id.loyaltyText)};`,
    `  static const Color darkLoyaltySoft = ${dartHex(id.loyaltySoft)};`,
    `  static const Color darkLoyaltyBorder = ${dartHex(id.loyaltyBorder)};`,
    `  static const Color darkWarning = ${dartHex(d.warning)};`,
    `  static const Color darkWarningSoft = ${dartHex(d.warningSoft)};`,
    `  static const Color darkWarningBorder = ${dartHex(d.warningBorder)};`,
    `  static const Color darkSuccess = ${dartHex(d.success)};`,
    `  static const Color darkSuccessSoft = ${dartHex(d.successSoft)};`,
    `  static const Color darkSuccessBorder = ${dartHex(d.successBorder)};`,
    `  static const Color darkDanger = ${dartHex(d.danger)};`,
    `  static const Color darkDangerSolid = ${dartHex(d.dangerSolid)};`,
    `  static const Color darkOnDanger = ${dartHex(d.onDanger)};`,
    `  static const Color darkDangerSoft = ${dartHex(d.dangerSoft)};`,
    `  static const Color darkDangerBorder = ${dartHex(d.dangerBorder)};`,
    `  static const Color darkNeutralBorder = ${dartHex(d.neutralBorder)};`,
    `  static const Color darkTextPrimary = ${dartHex(d.textPrimary)};`,
    `  static const Color darkTextSecondary = ${dartHex(d.textSecondary)};`,
    `  static const Color darkTextMuted = ${dartHex(d.textMuted)};`,
    `  static const Color darkIconSuccess = ${dartHex(id.success)};`,
    `  static const Color darkIconWarning = ${dartHex(id.warning)};`,
    `  static const Color darkIconDanger = ${dartHex(id.danger)};`,
    `  static const Color darkIconInfo = ${dartHex(id.info)};`,
    `  static const Color darkIconTeal = ${dartHex(id.teal)};`,
    `  static const Color darkIconPurple = ${dartHex(id.purple)};`,
    `  static const Color hcDarkIconSuccess = ${dartHex(hcd.success)};`,
    `  static const Color hcDarkIconWarning = ${dartHex(hcd.warning)};`,
    `  static const Color hcDarkIconDanger = ${dartHex(hcd.danger)};`,
    `  static const Color hcDarkIconInfo = ${dartHex(hcd.info)};`,
    `  static const Color hcDarkIconTeal = ${dartHex(hcd.teal)};`,
    `  static const Color hcDarkIconPurple = ${dartHex(hcd.purple)};`,
    `  static const Color darkMistChromeBg = ${toDartColorWithAlphaLiteral(md.chrome.baseHex, md.chrome.alpha)};`,
    `  static const Color darkMistChromeBorder = ${toDartColorWithAlphaLiteral(md.chrome.borderHex, md.chrome.borderAlpha)};`,
    `  static const Color darkMistChromeSpecular = ${toDartColorWithAlphaLiteral(md.chrome.specularHex, md.chrome.specularAlpha)};`,
    `  static const Color darkMistFloatingBg = ${toDartColorWithAlphaLiteral(md.floating.baseHex, md.floating.alpha)};`,
    `  static const Color darkMistFloatingBorder = ${toDartColorWithAlphaLiteral(md.floating.borderHex, md.floating.borderAlpha)};`,
    `  static const Color darkMistFloatingSpecular = ${toDartColorWithAlphaLiteral(md.floating.specularHex, md.floating.specularAlpha)};`,
    `  static const Color darkMistOverlayBg = ${toDartColorWithAlphaLiteral(md.overlay.baseHex, md.overlay.alpha)};`,
    `  static const Color darkMistOverlayBorder = ${toDartColorWithAlphaLiteral(md.overlay.borderHex, md.overlay.borderAlpha)};`,
    `  static const Color darkMistOverlaySpecular = ${toDartColorWithAlphaLiteral(md.overlay.specularHex, md.overlay.specularAlpha)};`,
    `  static const Color darkMistScrimBg = ${toDartColorWithAlphaLiteral(md.scrim.baseHex, md.scrim.alpha)};`,
    "}",
    "",
  ].join("\n");
}
