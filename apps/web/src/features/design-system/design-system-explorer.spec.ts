import {
  DESIGN_SYSTEM_VERSION,
  breakpoints,
  breakpointTiers,
  iconography,
  layoutGrid,
  liquidGlass,
  microSpacing,
  motion,
  motionDistanceCatalog,
  motionDurationCatalog,
  motionEasingCatalog,
  radii,
  radiusTokenCatalog,
  semanticColors,
  typography,
} from "@retail-erp/design-tokens";
import { describe, expect, it } from "vitest";
import {
  BILINGUAL_VALIDATION_STRINGS,
  TYPOGRAPHY_ROLE_CLASS_MAP,
  TYPOGRAPHY_ROLE_ORDER,
  V351_BUTTON_ALIGNMENT_TIERS,
  V351_SEMANTIC_SPACING_TOKENS,
  V351_SPACING_SCALE,
  buildContrastAudit,
  buildMaterialContrastAudit,
  createInitialStageSchemeState,
  evaluateDesignSystemIntegrity,
  reconcileStageSchemeWithGlobal,
  resolveEffectiveStageSchemeMode,
  selectStageSchemeOverride,
} from "./design-system-helpers";

describe("design system explorer helpers", () => {
  it("verifies every audited Light and Dark semantic color pair passes its threshold", () => {
    expect(semanticColors.light.canvas).toBe("#F8F9FC");
    expect(semanticColors.light.surface).toBe("#FFFFFF");
    expect(semanticColors.light.accent).toBe("#2D43D6");
    expect(semanticColors.dark.canvas).toBe("#09090B");
    expect(semanticColors.dark.surface).toBe("#18181B");
    expect(semanticColors.dark.surfaceSubtle).toBe("#202024");
    expect(semanticColors.dark.surfaceElevated).toBe("#252529");
    expect(semanticColors.dark.border).toBe("#303036");
    expect(semanticColors.dark.controlBorder).toBe("#6B6B75");
    expect(semanticColors.dark.textPrimary).toBe("#FAFAFA");
    expect(semanticColors.dark.textSecondary).toBe("#C4C4CC");
    expect(semanticColors.dark.textMuted).toBe("#9A9AA4");
    expect(semanticColors.dark.accent).toBe("#8AB4FF");
    expect(semanticColors.dark.primary).toBe("#2D43D6");

    for (const mode of ["light", "dark"] as const) {
      const results = buildContrastAudit(mode);
      expect(results.length).toBeGreaterThanOrEqual(12);
      for (const entry of results) {
        expect(entry.passes, `${mode} ${entry.label} (${entry.ratioFormatted})`).toBe(true);
      }
    }
  });

  it("verifies every alpha-composited Liquid Mist v3.5.0 material pair passes WCAG AA", () => {
    for (const mode of ["light", "dark"] as const) {
      const materialResults = buildMaterialContrastAudit(mode);
      expect(materialResults.length).toBeGreaterThanOrEqual(9);
      for (const entry of materialResults) {
        expect(entry.webBlurPx).toBeGreaterThan(0);
        expect(entry.webBlurPx).toBeLessThanOrEqual(16);
        expect(entry.ratio).toBeGreaterThanOrEqual(4.5);
        expect(entry.passes, `${mode} ${entry.tier} ${entry.label} (${entry.ratioFormatted})`).toBe(
          true,
        );
      }
    }
  });

  it("verifies complete Web component governance specs, 4px grid, and Myanmar typography floor", () => {
    const integrity = evaluateDesignSystemIntegrity();
    expect(DESIGN_SYSTEM_VERSION).toBe("3.5.0");
    expect(integrity.allSpecsComplete).toBe(true);
    expect(integrity.incompleteIds).toEqual([]);
    expect(integrity.componentCount).toBeGreaterThanOrEqual(10);
    expect(integrity.principleCount).toBeGreaterThanOrEqual(6);
    expect(integrity.spacingGridValid).toBe(true);
    expect(integrity.microSpacingValid).toBe(true);
    expect(integrity.iconographyValid).toBe(true);
    expect(integrity.layoutGridColumns).toBe(24);
    expect(integrity.webFineTouchPx).toBe(24);
    expect(integrity.webCoarseTouchPx).toBeGreaterThanOrEqual(44);
    expect(integrity.myanmarLineHeight).toBeGreaterThanOrEqual(1.6);
    expect(integrity.typographyRoleCount).toBe(15);
    expect(integrity.breakpointTierCount).toBe(5);
  });

  it("verifies all 15 v3.3.0 semantic typography roles, Noto Sans + Myanmar line-height contract, and CSS mappings", () => {
    expect(TYPOGRAPHY_ROLE_ORDER).toHaveLength(15);
    expect(Object.keys(typography.scale)).toHaveLength(15);
    expect(typography.latinFontStack).toBe('"Noto Sans", sans-serif');
    expect(typography.myanmarFontStack).toBe('"Noto Sans Myanmar", sans-serif');

    for (const roleKey of TYPOGRAPHY_ROLE_ORDER) {
      const role = typography.scale[roleKey];
      expect(role).toBeDefined();
      expect(role.myanmarLineHeight).toBeGreaterThanOrEqual(1.45);
      expect(TYPOGRAPHY_ROLE_CLASS_MAP[roleKey]).toMatch(/^erp-type-/);
    }
  });

  it("verifies the 5-tier responsive breakpoint contract including wide 1440px+", () => {
    expect(breakpoints.wide).toBe(1440);
    expect(breakpointTiers).toHaveLength(5);
    expect(breakpointTiers.map((tier) => tier.label)).toEqual([
      "<640px",
      "640-767px",
      "768-1023px",
      "1024-1439px",
      "1440px+",
    ]);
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

  it("verifies the canonical Web-only Liquid Glass v3.5.0 optical token contract", () => {
    expect(DESIGN_SYSTEM_VERSION).toBe("3.5.0");
    expect(Object.keys(liquidGlass.saturationBoost)).toEqual([
      "webChrome",
      "webFloating",
      "webOverlay",
    ]);
    expect(liquidGlass.saturationBoost.webChrome).toBe(1.4);
    expect(liquidGlass.saturationBoost.webFloating).toBe(1.45);
    expect(liquidGlass.saturationBoost.webOverlay).toBe(1.45);

    expect(liquidGlass.scrollEdgeHeightPx).toBe(14);

    expect(liquidGlass.timing.segmentedGlideMs).toBe(420);
    expect(liquidGlass.timing.popupOpenMs).toBe(230);
    expect(liquidGlass.timing.popupCloseMs).toBe(185);
    expect(liquidGlass.timing.popupCloseMs).toBeLessThan(liquidGlass.timing.popupOpenMs);
    expect(liquidGlass.timing.segmentedEase.css).toBe("cubic-bezier(0.22, 1, 0.36, 1)");
    expect(liquidGlass.timing.popupOpenEase.css).toBe("cubic-bezier(0.22, 1.12, 0.36, 1)");
    expect(liquidGlass.timing.popupCloseEase.css).toBe("cubic-bezier(0.22, 1, 0.36, 1)");

    expect(liquidGlass.rim.light.topAlpha).toBe(0.92);
    expect(liquidGlass.rim.light.edgeAlpha).toBe(0.34);
    expect(liquidGlass.rim.dark.topAlpha).toBe(0.24);
    expect(liquidGlass.rim.dark.edgeAlpha).toBe(0.14);
    expect(liquidGlass.rim.light.topAlpha).toBeGreaterThan(liquidGlass.rim.dark.topAlpha);
  });

  it("verifies the canonical Liquid Mist Motion duration, easing, distance, and scale catalogs", () => {
    expect(motionDurationCatalog).toHaveLength(7);
    expect(motionDurationCatalog.map((token) => token.id)).toEqual([
      "instant",
      "micro",
      "fast",
      "feedback",
      "normal",
      "moderate",
      "page",
    ]);
    expect(motion.instantMs).toBe(0);
    expect(motion.microMs).toBe(120);
    expect(motion.fastMs).toBe(160);
    expect(motion.feedbackMs).toBe(180);
    expect(motion.normalMs).toBe(200);
    expect(motion.moderateMs).toBe(240);
    expect(motion.pageMs).toBe(260);
    expect(motionEasingCatalog).toHaveLength(4);
    expect(new Set(motionEasingCatalog.map((spec) => spec.cssValue)).size).toBe(4);
    expect(motionDistanceCatalog).toHaveLength(3);
    expect(motionDistanceCatalog.map((spec) => spec.px)).toEqual([2, 4, 8]);
  });

  it("verifies v3.5.0 microSpacing, iconography, and 24-column layoutGrid tokens", () => {
    expect(microSpacing).toEqual({ px2: 2, px6: 6, px10: 10 });
    expect(iconography.size).toEqual({ xs: 12, sm: 14, md: 16, lg: 18, xl: 20 });
    expect(iconography.gap).toEqual({ tight: 4, compact: 6, default: 8, relaxed: 12 });
    expect(iconography.well).toEqual({ sm: 24, md: 32, lg: 36 });
    expect(iconography.stroke).toEqual({ default: 1.75, emphasis: 2.25 });
    expect(layoutGrid.columns).toBe(24);
    expect(layoutGrid.guttersPx).toEqual({ compact: 12, standard: 16, wide: 24 });
    expect(layoutGrid.maxWidthPx).toEqual({ workspace: 1600, console: 1440 });
  });

  it("clears prior manual schemeOverride on global theme round-trip (LIGHT -> ds-scheme-dark -> global DARK -> global LIGHT)", () => {
    // 1. Initial global LIGHT -> stage preview tracks "light"
    let state = createInitialStageSchemeState("light");
    expect(resolveEffectiveStageSchemeMode(state, "light")).toBe("light");

    // 2. Manual toggle to ds-scheme-dark while global is LIGHT
    state = selectStageSchemeOverride("light", "dark");
    expect(state.schemeOverride).toBe("dark");
    expect(resolveEffectiveStageSchemeMode(state, "light")).toBe("dark");

    // 3. Global switches to DARK -> clears manual override and tracks "dark"
    state = reconcileStageSchemeWithGlobal(state, "dark");
    expect(state.schemeOverride).toBeNull();
    expect(state.prevGlobalSchemeMode).toBe("dark");
    expect(resolveEffectiveStageSchemeMode(state, "dark")).toBe("dark");

    // 4. Global returns to LIGHT -> must NOT re-activate stale override; returns "light"
    state = reconcileStageSchemeWithGlobal(state, "light");
    expect(state.schemeOverride).toBeNull();
    expect(resolveEffectiveStageSchemeMode(state, "light")).toBe("light");
  });

  it("clears prior manual schemeOverride on symmetric global theme round-trip (DARK -> ds-scheme-light -> global LIGHT -> global DARK)", () => {
    // 1. Initial global DARK -> stage preview tracks "dark"
    let state = createInitialStageSchemeState("dark");
    expect(resolveEffectiveStageSchemeMode(state, "dark")).toBe("dark");

    // 2. Manual toggle to ds-scheme-light while global is DARK
    state = selectStageSchemeOverride("dark", "light");
    expect(state.schemeOverride).toBe("light");
    expect(resolveEffectiveStageSchemeMode(state, "dark")).toBe("light");

    // 3. Global switches to LIGHT -> clears manual override and tracks "light"
    state = reconcileStageSchemeWithGlobal(state, "light");
    expect(state.schemeOverride).toBeNull();
    expect(state.prevGlobalSchemeMode).toBe("light");
    expect(resolveEffectiveStageSchemeMode(state, "light")).toBe("light");

    // 4. Global returns to DARK -> must NOT re-activate stale override; returns "dark"
    state = reconcileStageSchemeWithGlobal(state, "dark");
    expect(state.schemeOverride).toBeNull();
    expect(resolveEffectiveStageSchemeMode(state, "dark")).toBe("dark");
  });

  it("clears override when manual selection returns to current global scheme mode", () => {
    let state = createInitialStageSchemeState("light");
    state = selectStageSchemeOverride("light", "dark");
    expect(state.schemeOverride).toBe("dark");

    state = selectStageSchemeOverride("light", "light");
    expect(state.schemeOverride).toBeNull();
    expect(resolveEffectiveStageSchemeMode(state, "light")).toBe("light");
  });

  it("verifies Liquid Mist v3.5.1 canonical 4px spacing scale (0px-64px), button alignment tiers, and bilingual validation strings", () => {
    expect(V351_SPACING_SCALE[0]).toEqual({ token: "space-0", cssVar: "--space-0", px: 0 });
    expect(V351_SPACING_SCALE[V351_SPACING_SCALE.length - 1]).toEqual({
      token: "space-16",
      cssVar: "--space-16",
      px: 64,
    });
    for (let i = 0; i < V351_SPACING_SCALE.length; i += 1) {
      const step = V351_SPACING_SCALE[i]!;
      expect(step.px % 4).toBe(0);
      expect(step.cssVar).toBe(`--${step.token}`);
      if (i > 0) {
        expect(step.px).toBeGreaterThan(V351_SPACING_SCALE[i - 1]!.px);
      }
    }
    expect(V351_SEMANTIC_SPACING_TOKENS.length).toBeGreaterThanOrEqual(6);

    expect(
      V351_BUTTON_ALIGNMENT_TIERS.map((tier) => ({
        size: tier.size,
        minHeightPx: tier.minHeightPx,
      })),
    ).toEqual([
      { size: "xs", minHeightPx: 28 },
      { size: "sm", minHeightPx: 32 },
      { size: "md", minHeightPx: 40 },
      { size: "lg", minHeightPx: 44 },
    ]);

    expect(BILINGUAL_VALIDATION_STRINGS.english).toEqual([
      "Complete & Print",
      "Cash In/Out",
      "Inventory Management",
      "Customer Information",
      "Update Product",
      "Payment Method",
    ]);
    expect(BILINGUAL_VALIDATION_STRINGS.myanmar).toHaveLength(6);
    for (const label of BILINGUAL_VALIDATION_STRINGS.myanmar) {
      expect(label).toMatch(/[\u1000-\u109F]/);
    }
    expect(BILINGUAL_VALIDATION_STRINGS.mixed).toEqual([
      "POS ကောင်တာ",
      "15,000.00 MMK / PCS",
      "Invoice INV-2026-00056",
      "SKU 033957",
      "၂၃,၅၀၀ MMK",
    ]);
    expect(BILINGUAL_VALIDATION_STRINGS.wrappingMyanmarButton).toBe(
      "ကုန်ပစ္စည်းနှင့် ဈေးနှုန်း ပြင်ဆင်ပြီး သိမ်းဆည်းမည်",
    );
  });
});
