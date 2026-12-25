import { describe, expect, it } from "vitest";
import { getShopMonogram } from "./shop-monogram";

describe("getShopMonogram", () => {
  it("extracts uppercase initials from Latin shop names", () => {
    expect(getShopMonogram("Duwun Star")).toBe("DS");
    expect(getShopMonogram("Duwun Star Retail Mart")).toBe("DS");
    expect(getShopMonogram("Duwun")).toBe("DU");
    expect(getShopMonogram("  a  ")).toBe("A");
  });

  it("preserves Myanmar orthographic grapheme clusters without mid-grapheme splitting", () => {
    expect(getShopMonogram("ဒူဝံကြယ်")).toBe("ဒူ");
    expect(getShopMonogram("အောင်မြင်")).toBe("အော");
    expect(getShopMonogram("ဒေါ်လှ")).toBe("ဒေါ်");
    expect(getShopMonogram("ဦးအောင်ကျော်")).toBe("ဦး");
    expect(getShopMonogram("မင်း ထက်")).toBe("မထ");
    expect(getShopMonogram("ဒူဝံကြယ် ဆိုင်")).toBe("ဒူ");
  });

  it("handles mixed Latin and Myanmar names safely", () => {
    expect(getShopMonogram("duwun မြန်မာ")).toBe("Dမြ");
  });

  it("falls back to ER when the shop name is empty", () => {
    expect(getShopMonogram("")).toBe("ER");
    expect(getShopMonogram("   ")).toBe("ER");
  });
});
