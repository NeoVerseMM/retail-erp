import { describe, expect, it } from "vitest";
import {
  buildCustomerHandoffSummary,
  computeQuotaPercent,
  deriveDomainCodeFromSlug,
  generateTemporaryOwnerPassword,
  resolveRecommendedCurrencyScale,
  slugifyShopName,
} from "./platform-helpers";

describe("platform-helpers", () => {
  it("slugifies shop names and derives canonical domain codes", () => {
    expect(slugifyShopName("Yangon LED & Wire Depot!")).toBe("yangon-led-wire-depot");
    expect(deriveDomainCodeFromSlug("yangon-led-wire-depot")).toBe("YANGON-LED-WIRE-DEPOT");
    expect(deriveDomainCodeFromSlug("  golden star  ")).toBe("GOLDEN_STAR");
  });

  it("recommends 0 decimal places for MMK/JPY/KRW/VND and 2 otherwise", () => {
    expect(resolveRecommendedCurrencyScale("MMK")).toBe(0);
    expect(resolveRecommendedCurrencyScale("mmk")).toBe(0);
    expect(resolveRecommendedCurrencyScale("USD")).toBe(2);
    expect(resolveRecommendedCurrencyScale("THB")).toBe(2);
  });

  it("computes bounded quota percentages safely", () => {
    expect(computeQuotaPercent(3, 15)).toBe(20);
    expect(computeQuotaPercent(20, 15)).toBe(100);
    expect(computeQuotaPercent(1, null)).toBeNull();
    expect(computeQuotaPercent(1, 0)).toBeNull();
  });

  it("generates strong temporary owner passwords meeting staff complexity rules", () => {
    for (let i = 0; i < 10; i += 1) {
      const pw = generateTemporaryOwnerPassword();
      expect(pw.length).toBe(14);
      expect(/[A-Z]/.test(pw)).toBe(true);
      expect(/[a-z]/.test(pw)).toBe(true);
      expect(/\d/.test(pw)).toBe(true);
      expect(/[^A-Za-z0-9]/.test(pw)).toBe(true);
    }
  });

  it("formats customer onboarding handoff text without embedding secrets", () => {
    const summary = buildCustomerHandoffSummary({
      shopName: "Shwe Myanmar Electrical",
      loginUrl: "https://erp.example.com/login?domain=SHWE_MYANMAR",
      domainCode: "SHWE_MYANMAR",
      ownerEmail: "owner@shwe-myanmar.local",
      planName: "Starter Retail Plan",
    });
    expect(summary).toContain("Domain Code: SHWE_MYANMAR");
    expect(summary).toContain("Owner Email: owner@shwe-myanmar.local");
    expect(summary).toContain("Share the temporary password separately");
  });
});
