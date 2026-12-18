import { describe, expect, it } from "vitest";
import { normalizeMyanmarDigits } from "./digits.js";

describe("normalizeMyanmarDigits", () => {
  it("maps every Myanmar digit to its ASCII counterpart", () => {
    expect(normalizeMyanmarDigits("၀၁၂၃၄၅၆၇၈၉")).toBe("0123456789");
  });

  it("converts phone numbers and decimals while keeping punctuation and ASCII digits", () => {
    expect(normalizeMyanmarDigits("+၉၅၉ ၇၅၀-၀၀၁၂၃၄")).toBe("+959 750-001234");
    expect(normalizeMyanmarDigits("၁၂၅၀.၇၅")).toBe("1250.75");
    expect(normalizeMyanmarDigits("0925 ၀၀၁")).toBe("0925 001");
  });

  it("leaves Myanmar letters untouched, including the look-alike letter wa", () => {
    expect(normalizeMyanmarDigits("ဝါယာကြိုး")).toBe("ဝါယာကြိုး");
    expect(normalizeMyanmarDigits("")).toBe("");
  });
});
