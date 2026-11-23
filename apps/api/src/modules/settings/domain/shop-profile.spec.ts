import { describe, expect, it } from "vitest";
import {
  EMPTY_SHOP_PROFILE_FIELDS,
  isValidIanaTimeZone,
  mergeAndValidateShopProfile,
  normalizeShopProfileValue,
  parseShopProfileRecord,
} from "./shop-profile.js";

describe("shop-profile domain validator", () => {
  it("normalizes trimmed bilingual strings and defaults omitted fields to empty string", () => {
    const normalized = normalizeShopProfileValue({
      tagline: "  ဓူဝံကြယ်   ",
      phone: " 09250001000 ",
      email: "  sales@duwun-star.local ",
      kbzPayPhone: "",
    });

    expect(normalized).toEqual({
      ...EMPTY_SHOP_PROFILE_FIELDS,
      tagline: "ဓူဝံကြယ်",
      phone: "09250001000",
      email: "sales@duwun-star.local",
    });
  });

  it("rejects unknown keys, non-string fields, over-length fields, and invalid emails", () => {
    expect(() => normalizeShopProfileValue({ unknownField: "x" })).toThrowError(
      /Unknown field "unknownField"/,
    );
    expect(() => normalizeShopProfileValue({ phone: 9250001000 })).toThrowError(/must be a string/);
    expect(() => normalizeShopProfileValue({ tagline: "x".repeat(161) })).toThrowError(
      /at most 160 characters/,
    );
    expect(() => normalizeShopProfileValue({ email: "not-an-email" })).toThrowError(
      /valid email address/,
    );
  });

  it("merges partial updates while allowing fields to be cleared with empty strings", () => {
    const existing = parseShopProfileRecord({
      tagline: "Original Tagline",
      phone: "09111222333",
      email: "shop@example.com",
      kbzPayPhone: "09111222333",
    });

    const merged = mergeAndValidateShopProfile(existing, {
      tagline: "Updated Tagline",
      email: "   ",
      wavePayName: "Duwun Star Wave",
    });

    expect(merged).toEqual({
      ...EMPTY_SHOP_PROFILE_FIELDS,
      tagline: "Updated Tagline",
      phone: "09111222333",
      email: "",
      kbzPayPhone: "09111222333",
      wavePayName: "Duwun Star Wave",
    });
  });

  it("validates IANA timezones accurately", () => {
    expect(isValidIanaTimeZone("Asia/Yangon")).toBe(true);
    expect(isValidIanaTimeZone("Asia/Singapore")).toBe(true);
    expect(isValidIanaTimeZone("UTC")).toBe(true);
    expect(isValidIanaTimeZone("+06:30")).toBe(false);
    expect(isValidIanaTimeZone("Invalid/Zone")).toBe(false);
    expect(isValidIanaTimeZone("   ")).toBe(false);
  });
});
