import {
  breakpointTiers,
  componentSpecs,
  compositeOver,
  compositedContrastRatio,
  contrastRatio,
  designPrinciples,
  iconography,
  layoutGrid,
  materials,
  microSpacing,
  semanticColors,
  spacing,
  surfacePresets,
  touchTargets,
  typography,
  type ComponentSpec,
  type LiquidMistMaterialLayer,
  type SemanticColorScheme,
  type TypographyRoleKey,
} from "@retail-erp/design-tokens";

export type PaletteSchemeMode = "light" | "dark";
export type MistLayerTier = "chrome" | "floating" | "overlay";

export interface StageSchemeState {
  readonly prevGlobalSchemeMode: PaletteSchemeMode;
  readonly schemeOverride: PaletteSchemeMode | null;
}

export function createInitialStageSchemeState(
  globalSchemeMode: PaletteSchemeMode,
): StageSchemeState {
  return {
    prevGlobalSchemeMode: globalSchemeMode,
    schemeOverride: null,
  };
}

export function reconcileStageSchemeWithGlobal(
  state: StageSchemeState,
  globalSchemeMode: PaletteSchemeMode,
): StageSchemeState {
  if (state.prevGlobalSchemeMode === globalSchemeMode) {
    return state;
  }
  return {
    prevGlobalSchemeMode: globalSchemeMode,
    schemeOverride: null,
  };
}

export function selectStageSchemeOverride(
  globalSchemeMode: PaletteSchemeMode,
  nextMode: PaletteSchemeMode,
): StageSchemeState {
  return {
    prevGlobalSchemeMode: globalSchemeMode,
    schemeOverride: nextMode === globalSchemeMode ? null : nextMode,
  };
}

export function resolveEffectiveStageSchemeMode(
  state: StageSchemeState,
  globalSchemeMode: PaletteSchemeMode,
): PaletteSchemeMode {
  return reconcileStageSchemeWithGlobal(state, globalSchemeMode).schemeOverride ?? globalSchemeMode;
}

export const TYPOGRAPHY_ROLE_ORDER: readonly TypographyRoleKey[] = [
  "displayHero",
  "pageTitle",
  "sectionTitle",
  "subsectionTitle",
  "bodyLarge",
  "body",
  "bodyStrong",
  "label",
  "caption",
  "helperText",
  "financialAmount",
  "tableHeader",
  "tableCell",
  "navigationLabel",
  "buttonLabel",
] as const;

export const TYPOGRAPHY_ROLE_CLASS_MAP: Record<TypographyRoleKey, string> = {
  displayHero: "erp-type-display-hero",
  pageTitle: "erp-type-page-title",
  sectionTitle: "erp-type-section-title",
  subsectionTitle: "erp-type-subsection-title",
  bodyLarge: "erp-type-body-large",
  body: "erp-type-body",
  bodyStrong: "erp-type-body-strong",
  label: "erp-type-label",
  caption: "erp-type-caption",
  helperText: "erp-type-helper-text",
  financialAmount: "erp-type-financial-amount",
  tableHeader: "erp-type-table-header",
  tableCell: "erp-type-table-cell",
  navigationLabel: "erp-type-navigation-label",
  buttonLabel: "erp-type-button-label",
};

export interface ContrastAuditEntry {
  readonly id: string;
  readonly label: string;
  readonly foregroundName: string;
  readonly backgroundName: string;
  readonly foregroundHex: string;
  readonly backgroundHex: string;
  readonly ratio: number;
  readonly ratioFormatted: string;
  readonly minimumRequired: number;
  readonly levelLabel: "AA" | "UI 3:1" | "FAIL";
  readonly passes: boolean;
}

export interface MaterialContrastAuditEntry {
  readonly id: string;
  readonly tier: MistLayerTier;
  readonly tierLabel: string;
  readonly label: string;
  readonly foregroundName: string;
  readonly underlayName: string;
  readonly foregroundHex: string;
  readonly underlayHex: string;
  readonly baseHex: string;
  readonly alpha: number;
  readonly compositedHex: string;
  readonly webBlurPx: number;
  readonly ratio: number;
  readonly ratioFormatted: string;
  readonly minimumRequired: number;
  readonly levelLabel: "AA" | "UI 3:1" | "FAIL";
  readonly passes: boolean;
}

export function formatContrastBadge(
  ratio: number,
  minimumRequired = 4.5,
): {
  readonly ratioFormatted: string;
  readonly levelLabel: "AA" | "UI 3:1" | "FAIL";
  readonly passes: boolean;
} {
  const ratioFormatted = `${ratio.toFixed(2)}:1`;
  if (ratio < minimumRequired) {
    return { ratioFormatted, levelLabel: "FAIL", passes: false };
  }
  return {
    ratioFormatted,
    levelLabel: minimumRequired <= 3.0 ? "UI 3:1" : "AA",
    passes: true,
  };
}

export function buildContrastAudit(mode: PaletteSchemeMode): readonly ContrastAuditEntry[] {
  const scheme: SemanticColorScheme = semanticColors[mode];
  const pairs: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly fgName: string;
    readonly bgName: string;
    readonly fg: string;
    readonly bg: string;
    readonly min: number;
  }> = [
    {
      id: "text-primary-surface",
      label: "Primary Text / Surface",
      fgName: "textPrimary",
      bgName: "surface",
      fg: scheme.textPrimary,
      bg: scheme.surface,
      min: 4.5,
    },
    {
      id: "text-secondary-surface",
      label: "Secondary Text / Surface",
      fgName: "textSecondary",
      bgName: "surface",
      fg: scheme.textSecondary,
      bg: scheme.surface,
      min: 4.5,
    },
    {
      id: "text-muted-surface",
      label: "Muted Text / Surface",
      fgName: "textMuted",
      bgName: "surface",
      fg: scheme.textMuted,
      bg: scheme.surface,
      min: 4.5,
    },
    {
      id: "accent-surface",
      label: "Interactive Link / Surface",
      fgName: "accent",
      bgName: "surface",
      fg: scheme.accent,
      bg: scheme.surface,
      min: 4.5,
    },
    {
      id: "primary-cta",
      label: "Primary CTA Text / Fill",
      fgName: "onPrimary",
      bgName: "primary",
      fg: scheme.onPrimary,
      bg: scheme.primary,
      min: 4.5,
    },
    {
      id: "danger-cta",
      label: "Destructive CTA Text / Fill",
      fgName: "onDanger",
      bgName: "dangerSolid",
      fg: scheme.onDanger,
      bg: scheme.dangerSolid,
      min: 4.5,
    },
    {
      id: "status-success",
      label: "Success Badge / Fill",
      fgName: "success",
      bgName: "successSoft",
      fg: scheme.success,
      bg: scheme.successSoft,
      min: 4.5,
    },
    {
      id: "status-warning",
      label: "Warning Badge / Fill",
      fgName: "warning",
      bgName: "warningSoft",
      fg: scheme.warning,
      bg: scheme.warningSoft,
      min: 4.5,
    },
    {
      id: "status-danger",
      label: "Danger Badge / Fill",
      fgName: "danger",
      bgName: "dangerSoft",
      fg: scheme.danger,
      bg: scheme.dangerSoft,
      min: 4.5,
    },
    {
      id: "status-info",
      label: "Info Badge / Fill",
      fgName: "accent",
      bgName: "accentSoft",
      fg: scheme.accent,
      bg: scheme.accentSoft,
      min: 4.5,
    },
    {
      id: "control-border",
      label: "Input Border / Canvas",
      fgName: "controlBorder",
      bgName: "canvas",
      fg: scheme.controlBorder,
      bg: scheme.canvas,
      min: 3.0,
    },
    {
      id: "focus-ring-surface",
      label: "Focus Ring / Surface",
      fgName: "focusRing",
      bgName: "surface",
      fg: scheme.focusRing,
      bg: scheme.surface,
      min: 3.0,
    },
    {
      id: "accent-teal-surface",
      label: "Ocean Teal Chart / Surface",
      fgName: "accentTeal",
      bgName: "surface",
      fg: surfacePresets[mode].accentTeal.toUpperCase(),
      bg: scheme.surface,
      min: 3.0,
    },
  ];

  return pairs.map((item) => {
    const ratio = contrastRatio(item.fg, item.bg);
    const badge = formatContrastBadge(ratio, item.min);
    return {
      id: item.id,
      label: item.label,
      foregroundName: item.fgName,
      backgroundName: item.bgName,
      foregroundHex: item.fg,
      backgroundHex: item.bg,
      ratio,
      ratioFormatted: badge.ratioFormatted,
      minimumRequired: item.min,
      levelLabel: badge.levelLabel,
      passes: badge.passes,
    };
  });
}

const MIST_TIERS: ReadonlyArray<{
  readonly tier: MistLayerTier;
  readonly tierLabel: string;
}> = [
  { tier: "chrome", tierLabel: "Chrome Bar" },
  { tier: "floating", tierLabel: "Floating Pill" },
  { tier: "overlay", tierLabel: "Overlay Sheet" },
];

export function buildMaterialContrastAudit(
  mode: PaletteSchemeMode,
): readonly MaterialContrastAuditEntry[] {
  const scheme: SemanticColorScheme = semanticColors[mode];
  const materialScheme = materials[mode];

  const checks: ReadonlyArray<{
    readonly suffix: string;
    readonly label: string;
    readonly fgName: string;
    readonly fgHex: string;
    readonly underlayName: string;
    readonly underlayHex: string;
  }> = [
    {
      suffix: "text-primary",
      label: "Primary Text over high-contrast underlay",
      fgName: "textPrimary",
      fgHex: scheme.textPrimary,
      underlayName: "textPrimary",
      underlayHex: scheme.textPrimary,
    },
    {
      suffix: "text-muted",
      label: "Muted Text over high-contrast underlay",
      fgName: "textMuted",
      fgHex: scheme.textMuted,
      underlayName: "textPrimary",
      underlayHex: scheme.textPrimary,
    },
    {
      suffix: "accent-primary",
      label: "Interactive Accent over Royal Indigo underlay",
      fgName: "accent",
      fgHex: scheme.accent,
      underlayName: "primary",
      underlayHex: scheme.primary,
    },
  ];

  const entries: MaterialContrastAuditEntry[] = [];

  for (const { tier, tierLabel } of MIST_TIERS) {
    const layer: LiquidMistMaterialLayer = materialScheme[tier];
    for (const check of checks) {
      const compositedHex = compositeOver(layer.baseHex, layer.alpha, check.underlayHex);
      const ratio = compositedContrastRatio(
        check.fgHex,
        layer.baseHex,
        layer.alpha,
        check.underlayHex,
      );
      const badge = formatContrastBadge(ratio, 4.5);
      entries.push({
        id: `${tier}-${check.suffix}`,
        tier,
        tierLabel,
        label: check.label,
        foregroundName: check.fgName,
        underlayName: check.underlayName,
        foregroundHex: check.fgHex,
        underlayHex: check.underlayHex,
        baseHex: layer.baseHex,
        alpha: layer.alpha,
        compositedHex,
        webBlurPx: layer.webBlurPx,
        ratio,
        ratioFormatted: badge.ratioFormatted,
        minimumRequired: 4.5,
        levelLabel: badge.levelLabel,
        passes: badge.passes,
      });
    }
  }

  return entries;
}

export interface ComponentSpecIntegrityReport {
  readonly componentCount: number;
  readonly principleCount: number;
  readonly allSpecsComplete: boolean;
  readonly incompleteIds: readonly string[];
  readonly spacingGridValid: boolean;
  readonly microSpacingValid: boolean;
  readonly iconographyValid: boolean;
  readonly layoutGridColumns: number;
  readonly webFineTouchPx: number;
  readonly webCoarseTouchPx: number;
  readonly myanmarLineHeight: number;
  readonly typographyRoleCount: number;
  readonly breakpointTierCount: number;
}

export function evaluateDesignSystemIntegrity(
  specs: readonly ComponentSpec[] = componentSpecs,
): ComponentSpecIntegrityReport {
  const incompleteIds = specs
    .filter(
      (spec) =>
        !spec.purpose.trim() ||
        !spec.whenToUse.trim() ||
        !spec.whenToAvoid.trim() ||
        !spec.webSymbol.trim() ||
        spec.a11yRequirements.length === 0 ||
        spec.variants.length === 0,
    )
    .map((spec) => spec.id);

  const spacingGridValid = Object.values(spacing).every((px) => px > 0 && px % 4 === 0);
  const microSpacingValid =
    microSpacing.px2 === 2 && microSpacing.px6 === 6 && microSpacing.px10 === 10;
  const iconographyValid =
    iconography.size.xs < iconography.size.sm &&
    iconography.size.sm < iconography.size.md &&
    iconography.size.md < iconography.size.lg &&
    iconography.size.lg < iconography.size.xl &&
    iconography.gap.tight < iconography.gap.compact &&
    iconography.gap.compact < iconography.gap.default &&
    iconography.gap.default < iconography.gap.relaxed &&
    iconography.well.sm < iconography.well.md &&
    iconography.well.md < iconography.well.lg &&
    iconography.stroke.default > 0 &&
    iconography.stroke.default < iconography.stroke.emphasis;

  return {
    componentCount: specs.length,
    principleCount: designPrinciples.length,
    allSpecsComplete: incompleteIds.length === 0,
    incompleteIds,
    spacingGridValid,
    microSpacingValid,
    iconographyValid,
    layoutGridColumns: layoutGrid.columns,
    webFineTouchPx: touchTargets.webFinePx,
    webCoarseTouchPx: touchTargets.webCoarsePx,
    myanmarLineHeight: typography.myanmarLineHeight,
    typographyRoleCount: Object.keys(typography.scale).length,
    breakpointTierCount: breakpointTiers.length,
  };
}
