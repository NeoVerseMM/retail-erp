import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { contrastRatio, relativeLuminance } from "./contrast.js";
import { generateFlutterTokensDart, generateWebTokensCss } from "./generators.js";
import {
  componentSpecs,
  designPrinciples,
  foundationSwatches,
  radii,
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

  it("enforces 4-based spatial scale, accessible touch floors, and Myanmar safe line height", () => {
    for (const [key, value] of Object.entries(spacing)) {
      expect(value % 4, `spacing.${key} should be multiple of 4`).toBe(0);
    }
    expect(radii.badge).toBe(999);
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
    expect(foundationSwatches.map((swatch) => swatch.hex)).toEqual([
      "#2D43D6",
      "#6898F9",
      "#2A97A6",
      "#DADDE8",
      "#283347",
    ]);
    expect(contrastRatio("#2A97A6", semanticColors.light.surface)).toBeGreaterThanOrEqual(3.0);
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
