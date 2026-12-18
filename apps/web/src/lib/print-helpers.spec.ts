import { describe, expect, it } from "vitest";
import { extractPrimaryPrintItemName, resolvePrintableSecondaryShopName } from "./print-helpers";

describe("extractPrimaryPrintItemName", () => {
  it("strips the secondary name suffix joined by ' / '", () => {
    expect(extractPrimaryPrintItemName("မိုးကြိုးလွှဲ အတိုင် / Lightning Arrester Rod")).toBe("မိုးကြိုးလွှဲ အတိုင်");
    expect(extractPrimaryPrintItemName("LED Bulb 12W / ၁၂ ဝပ် မီးသီး")).toBe("LED Bulb 12W");
  });

  it("preserves compact slashes inside product specifications", () => {
    expect(extractPrimaryPrintItemName('1/2" PVC Pipe')).toBe('1/2" PVC Pipe');
    expect(extractPrimaryPrintItemName('1/2" PVC Pipe / PVC ပိုက်')).toBe('1/2" PVC Pipe');
    expect(extractPrimaryPrintItemName("Breaker 10A/250V")).toBe("Breaker 10A/250V");
  });

  it("handles plain primary names and empty strings safely", () => {
    expect(extractPrimaryPrintItemName("Orange 10-to-13 Breaker Box")).toBe(
      "Orange 10-to-13 Breaker Box",
    );
    expect(extractPrimaryPrintItemName("   ")).toBe("");
  });
});

describe("resolvePrintableSecondaryShopName", () => {
  it("returns the trimmed secondary name when it differs from the primary", () => {
    expect(resolvePrintableSecondaryShopName("Duwun Star", "  ဓူဝံကြယ် လျှပ်စစ်  ")).toBe("ဓူဝံကြယ် လျှပ်စစ်");
  });

  it("returns null for blank, missing, or equivalent names so nothing prints twice", () => {
    expect(resolvePrintableSecondaryShopName("Duwun Star", null)).toBeNull();
    expect(resolvePrintableSecondaryShopName("Duwun Star", undefined)).toBeNull();
    expect(resolvePrintableSecondaryShopName("Duwun Star", "   ")).toBeNull();
    expect(resolvePrintableSecondaryShopName("Duwun Star", "  Duwun   Star ")).toBeNull();
  });
});
