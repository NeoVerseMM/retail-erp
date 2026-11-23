import { DESIGN_SYSTEM_VERSION } from "@retail-erp/design-tokens";
import { describe, expect, it } from "vitest";
import { buildContrastAudit, evaluateDesignSystemIntegrity } from "./design-system-helpers";

describe("design system explorer helpers", () => {
  it("verifies every audited Light and Dark semantic color pair passes its threshold", () => {
    for (const mode of ["light", "dark"] as const) {
      const results = buildContrastAudit(mode);
      expect(results.length).toBeGreaterThanOrEqual(10);
      for (const entry of results) {
        expect(entry.passes, `${mode} ${entry.label} (${entry.ratioFormatted})`).toBe(true);
      }
    }
  });

  it("verifies complete component governance specs, 4px grid, and Myanmar typography floor", () => {
    const integrity = evaluateDesignSystemIntegrity();
    expect(DESIGN_SYSTEM_VERSION).toBe("2.1.0");
    expect(integrity.allSpecsComplete).toBe(true);
    expect(integrity.incompleteIds).toEqual([]);
    expect(integrity.componentCount).toBeGreaterThanOrEqual(8);
    expect(integrity.principleCount).toBeGreaterThanOrEqual(5);
    expect(integrity.spacingGridValid).toBe(true);
    expect(integrity.mobileTouchFloorDp).toBeGreaterThanOrEqual(48);
    expect(integrity.myanmarLineHeight).toBeGreaterThanOrEqual(1.6);
  });
});
