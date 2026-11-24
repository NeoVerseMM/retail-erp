import { DESIGN_SYSTEM_VERSION, radii, radiusTokenCatalog } from "@retail-erp/design-tokens";
import { describe, expect, it } from "vitest";
import {
  buildContrastAudit,
  buildMaterialContrastAudit,
  evaluateDesignSystemIntegrity,
} from "./design-system-helpers";

describe("design system explorer helpers", () => {
  it("verifies every audited Light and Dark semantic color pair passes its threshold", () => {
    for (const mode of ["light", "dark"] as const) {
      const results = buildContrastAudit(mode);
      expect(results.length).toBeGreaterThanOrEqual(12);
      for (const entry of results) {
        expect(entry.passes, `${mode} ${entry.label} (${entry.ratioFormatted})`).toBe(true);
      }
    }
  });

  it("verifies every alpha-composited Liquid Mist v3.0 material pair passes WCAG AA", () => {
    for (const mode of ["light", "dark"] as const) {
      const materialResults = buildMaterialContrastAudit(mode);
      expect(materialResults.length).toBeGreaterThanOrEqual(9);
      for (const entry of materialResults) {
        expect(entry.ratio).toBeGreaterThanOrEqual(4.5);
        expect(entry.passes, `${mode} ${entry.tier} ${entry.label} (${entry.ratioFormatted})`).toBe(
          true,
        );
      }
    }
  });

  it("verifies complete component governance specs, 4px grid, and Myanmar typography floor", () => {
    const integrity = evaluateDesignSystemIntegrity();
    expect(DESIGN_SYSTEM_VERSION).toBe("3.0.0");
    expect(integrity.allSpecsComplete).toBe(true);
    expect(integrity.incompleteIds).toEqual([]);
    expect(integrity.componentCount).toBeGreaterThanOrEqual(10);
    expect(integrity.principleCount).toBeGreaterThanOrEqual(6);
    expect(integrity.spacingGridValid).toBe(true);
    expect(integrity.mobileTouchFloorDp).toBeGreaterThanOrEqual(48);
    expect(integrity.myanmarLineHeight).toBeGreaterThanOrEqual(1.6);
  });

  it("verifies the canonical 8-step Global Rounded Geometry scale and semantic aliases", () => {
    expect(radiusTokenCatalog).toHaveLength(8);
    expect(radiusTokenCatalog.map((token) => token.id)).toEqual([
      "xs",
      "sm",
      "md",
      "lg",
      "xl",
      "2xl",
      "pill",
      "circle",
    ]);
    expect(radii.xs).toBe(6);
    expect(radii.sm).toBe(10);
    expect(radii.md).toBe(14);
    expect(radii.lg).toBe(18);
    expect(radii.xl).toBe(24);
    expect(radii["2xl"]).toBe(28);
    expect(radii.pill).toBe(9999);
    expect(radii.circle).toBe("50%");
    expect(radii.checkbox).toBe(radii.xs);
    expect(radii.controlWeb).toBe(radii.sm);
    expect(radii.control).toBe(radii.md);
    expect(radii.button).toBe(radii.pill);
    expect(radii.search).toBe(radii.pill);
    expect(radii.card).toBe(radii.lg);
    expect(radii.dialog).toBe(radii.xl);
    expect(radii.sheet).toBe(radii["2xl"]);
  });
});
