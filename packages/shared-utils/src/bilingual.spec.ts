import { describe, expect, it } from "vitest";
import {
  buildMyanmarSearchVariants,
  formatInvoiceDescriptionSnapshot,
  normalizeBilingualText,
  normalizeOptionalBilingualText,
} from "./bilingual.js";

describe("Myanmar Unicode and bilingual text helpers", () => {
  it("normalizes outer whitespace and applies NFC while preserving exact ၀ vs ဝ display spelling", () => {
    const nonNfc = "  လျှပ်စစ်နှ\u1004\u103a\u1037 အီလက်ထရောနစ်  ";
    const normalized = normalizeBilingualText(nonNfc);
    expect(normalized).toBe("လျှပ်စစ်နှ\u1004\u1037\u103a အီလက်ထရောနစ်");

    // Preserves digit zero ၀ vs consonant wa ဝ literally
    expect(normalizeBilingualText(" ဓူ\u1040\u1036ကြယ် ")).toBe("ဓူ\u1040\u1036ကြယ်");
    expect(normalizeBilingualText(" ဓူ\u101d\u1036ကြယ် ")).toBe("ဓူ\u101d\u1036ကြယ်");
  });

  it("normalizes optional bilingual text across undefined, null, blank, and valid values", () => {
    expect(normalizeOptionalBilingualText(undefined)).toBeUndefined();
    expect(normalizeOptionalBilingualText(null)).toBeNull();
    expect(normalizeOptionalBilingualText("   ")).toBeNull();
    expect(normalizeOptionalBilingualText("  2.5mm Copper Cable  ")).toBe("2.5mm Copper Cable");
    expect(normalizeOptionalBilingualText("  ကြေးကြိုး\u1004\u103a\u1037  ")).toBe(
      "ကြေးကြိုး\u1004\u1037\u103a",
    );
  });

  it("builds unique Myanmar search variants covering ၀<->ဝ and င့်<->င့် equivalence", () => {
    expect(buildMyanmarSearchVariants("   ")).toEqual([]);

    const duwunVariants = buildMyanmarSearchVariants("ဓူဝံကြယ်");
    expect(duwunVariants).toContain("ဓူဝံကြယ်");
    expect(duwunVariants).toContain("ဓူ၀ံကြယ်");
    expect(new Set(duwunVariants).size).toBe(duwunVariants.length);

    const diacriticVariants = buildMyanmarSearchVariants("နှင်\u103a\u1037");
    expect(diacriticVariants).toContain("နှင်\u1037\u103a");
    expect(diacriticVariants).toContain("နှင်\u103a\u1037");

    // Combined phrase with both ဝ/၀ and င့်/င့်
    const combinedVariants = buildMyanmarSearchVariants("ဓူ၀ံကြယ် နှင်\u103a\u1037");
    expect(combinedVariants).toContain("ဓူ၀ံကြယ် နှင်\u1037\u103a");
    expect(combinedVariants).toContain("ဓူဝံကြယ် နှင်\u1037\u103a");
    expect(combinedVariants).toContain("ဓူ၀ံကြယ် နှင်\u103a\u1037");
    expect(combinedVariants).toContain("ဓူဝံကြယ် နှင်\u103a\u1037");

    // Handles mixed ဝ and ၀ in a single query without exponential blowup
    const mixedVariants = buildMyanmarSearchVariants("ဝါယာ ၁၀");
    expect(mixedVariants).toContain("ဝါယာ ၁၀");
    expect(mixedVariants).toContain("ဝါယာ ၁ဝ");
    expect(mixedVariants).toContain("၀ါယာ ၁၀");
  });

  it("formats bilingual invoice description snapshots cleanly and caps at 255 code points", () => {
    expect(
      formatInvoiceDescriptionSnapshot(
        "ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)",
        "2.5mm Pure Copper Cable (90m Roll)",
      ),
    ).toBe("ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ) / 2.5mm Pure Copper Cable (90m Roll)");

    expect(formatInvoiceDescriptionSnapshot("LED Bulb 12W", null)).toBe("LED Bulb 12W");
    expect(formatInvoiceDescriptionSnapshot("LED Bulb 12W", "   ")).toBe("LED Bulb 12W");
    expect(formatInvoiceDescriptionSnapshot("LED Bulb 12W", "LED Bulb 12W")).toBe("LED Bulb 12W");

    const longPrimary = "A".repeat(200);
    const longSecondary = "ခ".repeat(100);
    const snapshot = formatInvoiceDescriptionSnapshot(longPrimary, longSecondary);
    expect(Array.from(snapshot).length).toBe(255);
    expect(snapshot.startsWith(longPrimary)).toBe(true);

    // Surrogate-pair safe truncation (emoji/supplementary plane chars)
    const emojiSecondary = "🔌".repeat(80);
    const emojiSnapshot = formatInvoiceDescriptionSnapshot("Cable", emojiSecondary);
    expect(Array.from(emojiSnapshot).length).toBeLessThanOrEqual(255);
  });
});
