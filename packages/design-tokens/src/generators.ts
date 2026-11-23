import {
  motion,
  radii,
  semanticColors,
  spacing,
  surfacePresets,
  touchTargets,
  typography,
  type SemanticColorScheme,
} from "./tokens.js";

function emitSchemeVars(
  scheme: SemanticColorScheme,
  surface: typeof surfacePresets.light | typeof surfacePresets.dark,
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
    `--status-danger-solid: ${scheme.danger.toLowerCase()};`,
    `--status-danger-solid-hover: ${scheme.dangerHover.toLowerCase()};`,
    `--status-danger-on-solid: ${scheme.onDanger.toLowerCase()};`,
    `--status-info-fg: ${scheme.accent.toLowerCase()};`,
    `--status-info-bg: ${surface.statusInfoBg};`,
    `--status-info-border: ${scheme.accentSoftBorder.toLowerCase()};`,
    `--status-neutral-fg: ${scheme.neutral.toLowerCase()};`,
    `--status-neutral-bg: ${surface.statusNeutralBg};`,
    `--status-neutral-border: ${scheme.neutralBorder.toLowerCase()};`,
  ];
}

function emitLightDarkPairs(): readonly string[] {
  const l = semanticColors.light;
  const d = semanticColors.dark;
  const sl = surfacePresets.light;
  const sd = surfacePresets.dark;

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
    pair("--status-danger-solid", l.danger.toLowerCase(), d.danger.toLowerCase()),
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

/**
 * Generates Web CSS custom properties (`packages/design-tokens/generated/tokens.css`)
 * in a Prettier-consistent format ready for direct `@import` inside `apps/web`.
 */
export function generateWebTokensCss(): string {
  const foundationVars = [
    `--space-xs: ${spacing.xs}px;`,
    `--space-sm: ${spacing.sm}px;`,
    `--space-md: ${spacing.md}px;`,
    `--space-lg: ${spacing.lg}px;`,
    `--space-xl: ${spacing.xl}px;`,
    `--space-xxl: ${spacing.xxl}px;`,
    `--space-xxxl: ${spacing.xxxl}px;`,
    `--radius-control-web: ${radii.controlWeb}px;`,
    `--radius-control: ${radii.control}px;`,
    `--radius-card: ${radii.card}px;`,
    `--radius-sheet: ${radii.sheet}px;`,
    `--radius-badge: ${radii.badge}px;`,
    `--motion-fast: ${motion.fastMs}ms;`,
    `--motion-normal: ${motion.normalMs}ms;`,
    `--motion-slow: ${motion.slowMs}ms;`,
    `--ease-standard: ${motion.easingStandard};`,
    `--font-sans: ${typography.latinFontStack};`,
    `--font-myanmar: ${typography.myanmarFontStack};`,
    `--line-height-myanmar: ${typography.myanmarLineHeight};`,
  ];

  const lightVars = emitSchemeVars(semanticColors.light, surfacePresets.light);
  const darkVars = emitSchemeVars(semanticColors.dark, surfacePresets.dark);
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
    "html.dark {",
    "  color-scheme: dark;",
    indent(darkVars, "  "),
    "}",
    "",
    'html[data-theme="LIGHT"]:not(.dark) {',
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

  return [
    "// GENERATED CODE — DO NOT MODIFY BY HAND.",
    "// Source: packages/design-tokens/src/tokens.ts",
    "// Run `pnpm --filter @retail-erp/design-tokens generate` to update.",
    "",
    "part of 'app_tokens.dart';",
    "",
    "abstract final class GeneratedDesignTokens {",
    `  static const double spaceXs = ${spacing.xs};`,
    `  static const double spaceSm = ${spacing.sm};`,
    `  static const double spaceMd = ${spacing.md};`,
    `  static const double spaceLg = ${spacing.lg};`,
    `  static const double spaceXl = ${spacing.xl};`,
    `  static const double spaceXxl = ${spacing.xxl};`,
    `  static const double spaceXxxl = ${spacing.xxxl};`,
    "",
    `  static const double radiusBadge = ${radii.badge};`,
    `  static const double radiusMetricIcon = ${radii.metricIcon};`,
    `  static const double radiusControl = ${radii.control};`,
    `  static const double radiusCard = ${radii.card};`,
    `  static const double radiusSheet = ${radii.sheet};`,
    "",
    `  static const double touchTargetMinSize = ${touchTargets.mobileMinDp};`,
    `  static const double myanmarLineHeight = ${typography.myanmarLineHeight};`,
    "",
    `  static const Duration motionFast = Duration(milliseconds: ${motion.fastMs});`,
    `  static const Duration motionNormal = Duration(milliseconds: ${motion.normalMs});`,
    `  static const Duration motionSlow = Duration(milliseconds: ${motion.slowMs});`,
    "",
    `  static const Color lightCanvas = ${dartHex(l.canvas)};`,
    `  static const Color lightSurface = ${dartHex(l.surface)};`,
    `  static const Color lightSurfaceSubtle = ${dartHex(l.surfaceSubtle)};`,
    `  static const Color lightBorder = ${dartHex(l.border)};`,
    `  static const Color lightControlBorder = ${dartHex(l.controlBorder)};`,
    `  static const Color lightPrimary = ${dartHex(l.primary)};`,
    `  static const Color lightOnPrimary = ${dartHex(l.onPrimary)};`,
    `  static const Color lightAccent = ${dartHex(l.accent)};`,
    `  static const Color lightAccentSoft = ${dartHex(l.accentSoft)};`,
    `  static const Color lightLoyalty = ${dartHex(l.warning)};`,
    `  static const Color lightLoyaltySoft = ${dartHex(l.warningSoft)};`,
    `  static const Color lightSuccess = ${dartHex(l.success)};`,
    `  static const Color lightSuccessSoft = ${dartHex(l.successSoft)};`,
    `  static const Color lightDanger = ${dartHex(l.danger)};`,
    `  static const Color lightOnDanger = ${dartHex(l.onDanger)};`,
    `  static const Color lightDangerSoft = ${dartHex(l.dangerSoft)};`,
    `  static const Color lightTextPrimary = ${dartHex(l.textPrimary)};`,
    `  static const Color lightTextSecondary = ${dartHex(l.textSecondary)};`,
    `  static const Color lightTextMuted = ${dartHex(l.textMuted)};`,
    "",
    `  static const Color darkCanvas = ${dartHex(d.canvas)};`,
    `  static const Color darkSurface = ${dartHex(d.surface)};`,
    `  static const Color darkSurfaceSubtle = ${dartHex(d.surfaceSubtle)};`,
    `  static const Color darkBorder = ${dartHex(d.border)};`,
    `  static const Color darkControlBorder = ${dartHex(d.controlBorder)};`,
    `  static const Color darkPrimary = ${dartHex(d.primary)};`,
    `  static const Color darkOnPrimary = ${dartHex(d.onPrimary)};`,
    `  static const Color darkAccent = ${dartHex(d.accent)};`,
    `  static const Color darkAccentSoft = ${dartHex(d.accentSoft)};`,
    `  static const Color darkLoyalty = ${dartHex(d.warning)};`,
    `  static const Color darkLoyaltySoft = ${dartHex(d.warningSoft)};`,
    `  static const Color darkSuccess = ${dartHex(d.success)};`,
    `  static const Color darkSuccessSoft = ${dartHex(d.successSoft)};`,
    `  static const Color darkDanger = ${dartHex(d.danger)};`,
    `  static const Color darkOnDanger = ${dartHex(d.onDanger)};`,
    `  static const Color darkDangerSoft = ${dartHex(d.dangerSoft)};`,
    `  static const Color darkTextPrimary = ${dartHex(d.textPrimary)};`,
    `  static const Color darkTextSecondary = ${dartHex(d.textSecondary)};`,
    `  static const Color darkTextMuted = ${dartHex(d.textMuted)};`,
    "}",
    "",
  ].join("\n");
}
