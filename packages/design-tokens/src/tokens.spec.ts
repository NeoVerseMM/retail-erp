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
