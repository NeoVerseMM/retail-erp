import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { compositedContrastRatio, contrastRatio, relativeLuminance } from "./contrast.js";
import { generateFlutterTokensDart, generateWebTokensCss } from "./generators.js";
import {
  breakpoints,
  breakpointTiers,
  componentSpecs,
  DESIGN_SYSTEM_VERSION,
  designPrinciples,
  foundationSwatches,
  materials,
  motion,
  motionDistanceCatalog,
  motionDurationCatalog,
  motionEasingCatalog,
  radii,
  radiusTokenCatalog,
  semanticColors,
  spacing,
  touchTargets,
  typography,
} from "./tokens.js";

const REPO_ROOT = resolve(dirname(fileURLToPath(import.meta.url)), "../../..");

describe("@retail-erp/design-tokens", () => {
  it("enforces WCAG 2.1 AA text contrast (>= 4.5:1) across Light and Dark schemes", () => {
    for (const [modeName, scheme] of [
      ["light", semanticColors.light],
      ["dark", semanticColors.dark],
    ] as const) {
      const surfacePairs: ReadonlyArray<readonly [string, string, string]> = [
        ["textPrimary on surface", scheme.textPrimary, scheme.surface],
        ["textPrimary on canvas", scheme.textPrimary, scheme.canvas],
        ["textPrimary on surfaceSubtle", scheme.textPrimary, scheme.surfaceSubtle],
        ["textSecondary on surface", scheme.textSecondary, scheme.surface],
        ["textSecondary on surfaceSubtle", scheme.textSecondary, scheme.surfaceSubtle],
        ["textMuted on surface", scheme.textMuted, scheme.surface],
        ["textMuted on surfaceSubtle", scheme.textMuted, scheme.surfaceSubtle],
        ["accent on surface", scheme.accent, scheme.surface],
        ["accent on accentSoft", scheme.accent, scheme.accentSoft],
        ["onPrimary on primary", scheme.onPrimary, scheme.primary],
        ["onPrimary on primaryHover", scheme.onPrimary, scheme.primaryHover],
        ["onDanger on danger", scheme.onDanger, scheme.danger],
        ["onDanger on dangerHover", scheme.onDanger, scheme.dangerHover],
        ["success on successSoft", scheme.success, scheme.successSoft],
        ["warning on warningSoft", scheme.warning, scheme.warningSoft],
        ["danger on dangerSoft", scheme.danger, scheme.dangerSoft],
        ["neutral on neutralSoft", scheme.neutral, scheme.neutralSoft],
      ];

      for (const [label, fg, bg] of surfacePairs) {
        const ratio = contrastRatio(fg, bg);
        expect(ratio, `${modeName} ${label} (${fg} on ${bg})`).toBeGreaterThanOrEqual(4.5);
      }

      const borderRatio = contrastRatio(scheme.controlBorder, scheme.canvas);
      expect(borderRatio, `${modeName} controlBorder on canvas`).toBeGreaterThanOrEqual(3.0);

      const borderSurfaceRatio = contrastRatio(scheme.controlBorder, scheme.surface);
      expect(borderSurfaceRatio, `${modeName} controlBorder on surface`).toBeGreaterThanOrEqual(
        3.0,
      );

      const focusRingRatio = contrastRatio(scheme.focusRing, scheme.surface);
      expect(focusRingRatio, `${modeName} focusRing on surface`).toBeGreaterThanOrEqual(3.0);
    }
  });

  it("maintains strict 3-tier dark luminance depth (canvas < surface < surfaceSubtle)", () => {
    const dark = semanticColors.dark;
    expect(relativeLuminance(dark.canvas)).toBeLessThan(relativeLuminance(dark.surface));
    expect(relativeLuminance(dark.surface)).toBeLessThan(relativeLuminance(dark.surfaceSubtle));
  });

  it("enforces 4-based spatial scale, 8-step rounded geometry radii, accessible touch floors, and Myanmar safe line height", () => {
    for (const [key, value] of Object.entries(spacing)) {
      expect(value % 4, `spacing.${key} should be multiple of 4`).toBe(0);
    }
    expect(radii.xs).toBe(6);
    expect(radii.sm).toBe(10);
    expect(radii.md).toBe(14);
    expect(radii.lg).toBe(18);
    expect(radii.xl).toBe(24);
    expect(radii["2xl"]).toBe(28);
    expect(radii.pill).toBe(9999);
    expect(radii.circle).toBe("50%");
    expect(radii.xs).toBeLessThan(radii.sm);
    expect(radii.sm).toBeLessThan(radii.md);
    expect(radii.md).toBeLessThan(radii.lg);
    expect(radii.lg).toBeLessThan(radii.xl);
    expect(radii.xl).toBeLessThan(radii["2xl"]);
    expect(radii["2xl"]).toBeLessThan(radii.pill);
    expect(radii.checkbox).toBe(radii.xs);
    expect(radii.controlWeb).toBe(radii.sm);
    expect(radii.control).toBe(radii.md);
    expect(radii.button).toBe(radii.pill);
    expect(radii.search).toBe(radii.pill);
    expect(radii.card).toBe(radii.lg);
    expect(radii.dialog).toBe(radii.xl);
    expect(radii.sheet).toBe(radii["2xl"]);
    expect(radii.badge).toBe(radii.pill);
    expect(radiusTokenCatalog).toHaveLength(8);
    expect(touchTargets.webCoarsePx).toBeGreaterThanOrEqual(44);
    expect(touchTargets.mobileMinDp).toBeGreaterThanOrEqual(48);
    expect(typography.myanmarLineHeight).toBeGreaterThanOrEqual(1.55);
  });

  it("includes complete principles and cross-platform component governance specs", () => {
    expect(designPrinciples.length).toBeGreaterThanOrEqual(5);
    expect(componentSpecs.length).toBeGreaterThanOrEqual(8);
    for (const spec of componentSpecs) {
      expect(spec.purpose.trim().length).toBeGreaterThan(10);
      expect(spec.whenToUse.trim().length).toBeGreaterThan(10);
      expect(spec.whenToAvoid.trim().length).toBeGreaterThan(10);
      expect(spec.webSymbol.trim().length).toBeGreaterThan(0);
      expect(spec.mobileSymbol.trim().length).toBeGreaterThan(0);
      expect(spec.a11yRequirements.length).toBeGreaterThan(0);
    }
  });

  it("exposes the 5 approved foundation swatches with >= 3:1 Ocean Teal chart contrast", () => {
    expect(DESIGN_SYSTEM_VERSION).toBe("3.3.0");
    expect(foundationSwatches.map((swatch) => swatch.hex)).toEqual([
      "#2D43D6",
      "#6898F9",
      "#2A97A6",
      "#DADDE8",
      "#283347",
    ]);
    expect(contrastRatio("#2A97A6", semanticColors.light.surface)).toBeGreaterThanOrEqual(3.0);
  });

  it("defines Inter + Noto Sans Myanmar stacks, all 15 semantic typography roles, and 5-tier breakpoints", () => {
    expect(typography.latinFontStack.startsWith('"Inter"')).toBe(true);
    expect(typography.myanmarFontStack.startsWith('"Noto Sans Myanmar"')).toBe(true);

    const expectedRoles = [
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

    expect(Object.keys(typography.scale)).toEqual([...expectedRoles]);
    expect(typography.scale.pageTitle.fontSizePx).toBe(20);
    expect(typography.scale.pageTitle.lineHeightPx).toBe(26);
    expect(typography.scale.pageTitle.fontWeight).toBe(600);

    const headingRoles = new Set(["displayHero", "pageTitle", "sectionTitle", "subsectionTitle"]);
    const tabularRoles = new Set([
      "displayHero",
      "bodyStrong",
      "caption",
      "financialAmount",
      "tableCell",
    ]);

    for (const roleKey of expectedRoles) {
      const token = typography.scale[roleKey];
      expect(token.displayName.length).toBeGreaterThan(2);
      expect(token.fontFamily).toBe("latin");
      expect(token.fontSizePx).toBeGreaterThan(0);
      expect(token.lineHeightPx).toBeGreaterThanOrEqual(token.fontSizePx);
      expect([400, 500, 600, 700]).toContain(token.fontWeight);
      expect(["textPrimary", "textSecondary", "textMuted"]).toContain(token.colorRole);
      expect(token.myanmarLineHeight).toBe(headingRoles.has(roleKey) ? 1.45 : 1.6);
      expect(token.tabularNums).toBe(tabularRoles.has(roleKey));
    }

    expect(breakpoints).toEqual({
      sm: 640,
      md: 768,
      lg: 1024,
      xl: 1280,
      wide: 1440,
    });
    expect(breakpoints.sm).toBeLessThan(breakpoints.md);
    expect(breakpoints.md).toBeLessThan(breakpoints.lg);
    expect(breakpoints.lg).toBeLessThan(breakpoints.xl);
    expect(breakpoints.xl).toBeLessThan(breakpoints.wide);
    expect(breakpointTiers).toHaveLength(5);
  });

  it("emits Prettier-safe CSS variables and dart-format-safe Dart constants for all 15 roles and 5 breakpoints", () => {
    const css = generateWebTokensCss();
    expect(css).toContain("--bp-sm: 640px;");
    expect(css).toContain("--bp-md: 768px;");
    expect(css).toContain("--bp-lg: 1024px;");
    expect(css).toContain("--bp-xl: 1280px;");
    expect(css).toContain("--bp-wide: 1440px;");
    expect(css).toContain("--type-display-hero-size: 24px;");
    expect(css).toContain("--type-page-title-size: 20px;");
    expect(css).toContain("--type-financial-amount-size: 16px;");
    expect(css).toContain("--type-button-label-weight: 600;");
    for (const line of css.split("\n")) {
      expect(line.length, `CSS line exceeds 100 chars: ${line}`).toBeLessThanOrEqual(100);
    }

    const dart = generateFlutterTokensDart();
    expect(dart).toContain("static const String latinFontFamily = 'Inter';");
    expect(dart).toContain("static const String myanmarFontFamily = 'NotoSansMyanmar';");
    expect(dart).toContain("static const double breakpointSm = 640;");
    expect(dart).toContain("static const double breakpointWide = 1440;");
    expect(dart).toContain("static const double typePageTitleSize = 20;");
    expect(dart).toContain("static const FontWeight typeNavigationLabelWeight = FontWeight.w500;");
    expect(dart).toContain("static const bool typeFinancialAmountTabular = true;");
    expect(css).toContain("--motion-instant: 0ms;");
    expect(css).toContain("--motion-micro: 120ms;");
    expect(css).toContain("--motion-fast: 160ms;");
    expect(css).toContain("--motion-feedback: 180ms;");
    expect(css).toContain("--motion-normal: 200ms;");
    expect(css).toContain("--motion-moderate: 240ms;");
    expect(css).toContain("--motion-page: 260ms;");
    expect(css).toContain("--ease-standard: cubic-bezier(0.2, 0, 0, 1);");
    expect(css).toContain("--ease-enter: cubic-bezier(0, 0, 0.2, 1);");
    expect(css).toContain("--ease-exit: cubic-bezier(0.4, 0, 1, 1);");
    expect(css).toContain("--ease-linear: linear;");
    expect(css).toContain("--motion-distance-micro: 2px;");
    expect(css).toContain("--motion-distance-sm: 4px;");
    expect(css).toContain("--motion-distance-md: 8px;");
    expect(css).toContain("--motion-scale-press: 0.985;");
    expect(dart).toContain("static const Duration motionInstant = Duration.zero;");
    expect(dart).toContain("static const Duration motionMicro = Duration(milliseconds: 120);");
    expect(dart).toContain("static const Duration motionFast = Duration(milliseconds: 160);");
    expect(dart).toContain("static const Duration motionFeedback = Duration(milliseconds: 180);");
    expect(dart).toContain("static const Duration motionNormal = Duration(milliseconds: 200);");
    expect(dart).toContain("static const Duration motionModerate = Duration(milliseconds: 240);");
    expect(dart).toContain("static const Duration motionPage = Duration(milliseconds: 260);");
    expect(dart).toContain("static const Curve easeStandard = Cubic(0.2, 0, 0, 1);");
    expect(dart).toContain("static const Curve easeEnter = Cubic(0, 0, 0.2, 1);");
    expect(dart).toContain("static const Curve easeExit = Cubic(0.4, 0, 1, 1);");
    expect(dart).toContain("static const double motionDistanceSm = 4;");
    for (const line of dart.split("\n")) {
      expect(line.length, `Dart line exceeds 80 chars: ${line}`).toBeLessThanOrEqual(80);
    }
  });

  it("enforces bounded blur caps and >= 4.5:1 alpha-composited WCAG AA contrast for Liquid Mist materials", () => {
    expect(materials.maxActiveBlurRegions).toBeLessThanOrEqual(2);
    expect(materials.webMaxBlurPx).toBeLessThanOrEqual(16);
    expect(materials.flutterMaxBlurSigma).toBeLessThanOrEqual(14);

    for (const [modeName, scheme] of [
      ["light", semanticColors.light],
      ["dark", semanticColors.dark],
    ] as const) {
      const materialScheme = materials[modeName];
      const underlays: ReadonlyArray<readonly [string, string]> = [
        ["canvas", scheme.canvas],
        ["surface", scheme.surface],
        ["surfaceSubtle", scheme.surfaceSubtle],
        ["primary", scheme.primary],
        ["danger", scheme.danger],
        ["textPrimary", scheme.textPrimary],
      ];
      const textTokens: ReadonlyArray<readonly [string, string]> = [
        ["textPrimary", scheme.textPrimary],
        ["textSecondary", scheme.textSecondary],
        ["textMuted", scheme.textMuted],
        ["accent", scheme.accent],
      ];

      for (const layerName of ["chrome", "floating", "overlay"] as const) {
        const layer = materialScheme[layerName];
        expect(layer.webBlurPx, `${modeName}.${layerName}.webBlurPx`).toBeLessThanOrEqual(
          materials.webMaxBlurPx,
        );
        expect(
          layer.flutterBlurSigma,
          `${modeName}.${layerName}.flutterBlurSigma`,
        ).toBeLessThanOrEqual(materials.flutterMaxBlurSigma);

        for (const [underlayName, underlayHex] of underlays) {
          for (const [textName, textHex] of textTokens) {
            const ratio = compositedContrastRatio(textHex, layer.baseHex, layer.alpha, underlayHex);
            expect(
              ratio,
              `${modeName}.${layerName} ${textName} over ${underlayName}`,
            ).toBeGreaterThanOrEqual(4.5);
          }
        }
      }
    }
  });

  it("defines the canonical Liquid Mist motion durations, consolidated non-redundant easings, distances, and subtle scales", () => {
    expect(motion.instantMs).toBe(0);
    expect(motion.microMs).toBe(120);
    expect(motion.fastMs).toBe(160);
    expect(motion.feedbackMs).toBe(180);
    expect(motion.normalMs).toBe(200);
    expect(motion.moderateMs).toBe(240);
    expect(motion.pageMs).toBe(260);
    expect(motion.slowMs).toBe(motion.moderateMs);

    expect(motion.instantMs).toBeLessThan(motion.microMs);
    expect(motion.microMs).toBeLessThan(motion.fastMs);
    expect(motion.fastMs).toBeLessThan(motion.feedbackMs);
    expect(motion.feedbackMs).toBeLessThan(motion.normalMs);
    expect(motion.normalMs).toBeLessThan(motion.moderateMs);
    expect(motion.moderateMs).toBeLessThan(motion.pageMs);
    expect(motion.pageMs).toBeLessThanOrEqual(300);

    const uniqueEasingCss = new Set(motionEasingCatalog.map((item) => item.cssValue));
    expect(motionEasingCatalog).toHaveLength(4);
    expect(uniqueEasingCss.size).toBe(motionEasingCatalog.length);

    expect(motionDurationCatalog).toHaveLength(7);
    expect(motionDistanceCatalog).toHaveLength(3);
    expect(motion.distances).toEqual({ microPx: 2, smPx: 4, mdPx: 8 });
    expect(motion.scales.press).toBeGreaterThanOrEqual(0.97);
    expect(motion.scales.press).toBeLessThan(1);
    expect(motion.scales.subtleEnter).toBeGreaterThanOrEqual(0.96);
    expect(motion.scales.subtleEnter).toBeLessThan(1);
  });

  it("keeps generated Web CSS and Flutter Dart token artifacts synchronized with zero drift", () => {
    const cssOnDisk = readFileSync(
      resolve(REPO_ROOT, "packages/design-tokens/generated/tokens.css"),
      "utf8",
    );
    const dartOnDisk = readFileSync(
      resolve(REPO_ROOT, "apps/mobile/lib/core/theme/app_tokens.g.dart"),
      "utf8",
    );

    expect(cssOnDisk).toBe(generateWebTokensCss());
    expect(dartOnDisk).toBe(generateFlutterTokensDart());
  });
});
