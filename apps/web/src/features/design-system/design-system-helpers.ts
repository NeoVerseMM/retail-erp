import {
  componentSpecs,
  contrastRatio,
  designPrinciples,
  semanticColors,
  spacing,
  touchTargets,
  typography,
  type ComponentSpec,
  type SemanticColorScheme,
} from "@retail-erp/design-tokens";

export type PaletteSchemeMode = "light" | "dark";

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
      bgName: "danger",
      fg: scheme.onDanger,
      bg: scheme.danger,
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

export interface ComponentSpecIntegrityReport {
  readonly componentCount: number;
  readonly principleCount: number;
  readonly allSpecsComplete: boolean;
  readonly incompleteIds: readonly string[];
  readonly spacingGridValid: boolean;
  readonly mobileTouchFloorDp: number;
  readonly myanmarLineHeight: number;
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
        !spec.mobileSymbol.trim() ||
        spec.a11yRequirements.length === 0 ||
        spec.variants.length === 0,
    )
    .map((spec) => spec.id);

  const spacingGridValid = Object.values(spacing).every((px) => px > 0 && px % 4 === 0);

  return {
    componentCount: specs.length,
    principleCount: designPrinciples.length,
    allSpecsComplete: incompleteIds.length === 0,
    incompleteIds,
    spacingGridValid,
    mobileTouchFloorDp: touchTargets.mobileMinDp,
    myanmarLineHeight: typography.myanmarLineHeight,
  };
}
