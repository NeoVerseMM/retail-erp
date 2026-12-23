import { describe, expect, it } from "vitest";
import {
  prefersReducedMotion,
  resolveGlassOptics,
  resolveGlassTint,
  shouldBypassLiquidGlass,
  shouldEnableGlassPointerMotion,
} from "./liquid-glass-engine";

describe("Liquid Glass v3.5 Engine Helpers", () => {
  it("resolves vivid jewel-bright RGBA tints for primary, destructive, success, and card glass", () => {
    const darkPrimary = resolveGlassTint("primary", true);
    const lightPrimary = resolveGlassTint("primary", false);
    expect(darkPrimary[3]).toBeGreaterThanOrEqual(0.92);
    expect(lightPrimary[3]).toBeGreaterThanOrEqual(0.92);
    expect(darkPrimary[2]).toBeGreaterThan(0.9); // Vivid Royal Indigo blue channel

    const darkDanger = resolveGlassTint("destructive", true);
    expect(darkDanger[0]).toBeGreaterThan(0.95); // Pure Apple Red channel
    expect(darkDanger[3]).toBeGreaterThanOrEqual(0.92);

    const lightCard = resolveGlassTint("card", false);
    const darkCard = resolveGlassTint("card", true);
    expect(lightCard[3]).toBe(0.85);
    expect(darkCard[3]).toBe(0.62);

    const clear = resolveGlassTint("clear", true);
    expect(clear[3]).toBe(0);
  });

  it("softens tint opacity for disabled glass buttons", () => {
    const active = resolveGlassTint("primary", true, false);
    const disabled = resolveGlassTint("primary", true, true);
    expect(disabled[3]).toBeLessThan(active[3]);
    expect(disabled[3]).toBeLessThanOrEqual(0.55);
  });

  it("bounds bevel and frost parameters per material kind including GlassCard", () => {
    expect(resolveGlassOptics("clear")).toEqual({ bevel: 14, refract: 14, frost: 0 });
    expect(resolveGlassOptics("card")).toEqual({ bevel: 16, refract: 12, frost: 4.5 });
    expect(resolveGlassOptics("frosted").frost).toBeLessThanOrEqual(10);
    expect(resolveGlassOptics("primary").frost).toBe(0);
    expect(resolveGlassOptics("lens").bevel).toBe(14);
  });

  it("bypasses WebGL2 safely in non-browser SSR/Node environments", () => {
    if (typeof window === "undefined") {
      expect(shouldBypassLiquidGlass(null)).toBe(true);
    } else {
      expect(typeof shouldBypassLiquidGlass(null)).toBe("boolean");
    }
  });

  it("detects prefers-reduced-motion cleanly and disables pointer catchlight motion", () => {
    expect(prefersReducedMotion(null)).toBe(false);
    expect(
      prefersReducedMotion((query) => ({ matches: query === "(prefers-reduced-motion: reduce)" })),
    ).toBe(true);
    expect(prefersReducedMotion(() => ({ matches: false }))).toBe(false);

    // Interactive floating/clear glass enables pointer catchlight only when motion is not reduced
    expect(shouldEnableGlassPointerMotion("floating", undefined, false)).toBe(true);
    expect(shouldEnableGlassPointerMotion("clear", undefined, false)).toBe(true);
    expect(shouldEnableGlassPointerMotion("floating", undefined, true)).toBe(false);
    expect(shouldEnableGlassPointerMotion("clear", undefined, true)).toBe(false);

    // Static cards and explicitly non-interactive surfaces never attach pointer listeners
    expect(shouldEnableGlassPointerMotion("card", undefined, false)).toBe(false);
    expect(shouldEnableGlassPointerMotion("frosted", false, false)).toBe(false);

    // Reduced motion overrides even an explicit interactive={true} prop
    expect(shouldEnableGlassPointerMotion("card", true, false)).toBe(true);
    expect(shouldEnableGlassPointerMotion("card", true, true)).toBe(false);
  });
});
