import { describe, expect, it } from "vitest";
import {
  EMPTY_SHOP_PROFILE_FIELDS,
  isValidIanaTimeZone,
  mergeAndValidateShopProfile,
  normalizeShopProfileValue,
  parseShopProfileRecord,
  SHOP_PROFILE_MAX_LENGTHS,
} from "./shop-profile.js";

const VALID_1X1_PNG_DATA_URL =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNk+M9QDwADhgGAWjR9awAAAABJRU5ErkJggg==";
const VALID_JPEG_HEADER_DATA_URL = `data:image/jpeg;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0, 0x00, 0x10]).toString("base64")}`;
const VALID_WEBP_HEADER_DATA_URL = `data:image/webp;base64,${Buffer.from("RIFF\x10\x00\x00\x00WEBPVP8 ", "latin1").toString("base64")}`;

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

  it("accepts valid PNG/JPEG/WebP data URLs and clears logoUrl on empty string", () => {
    const withPng = normalizeShopProfileValue({ logoUrl: `  ${VALID_1X1_PNG_DATA_URL}  ` });
    expect(withPng.logoUrl).toBe(VALID_1X1_PNG_DATA_URL);

    const parsed = parseShopProfileRecord({ logoUrl: VALID_1X1_PNG_DATA_URL });
    expect(parsed.logoUrl).toBe(VALID_1X1_PNG_DATA_URL);

    const withJpeg = mergeAndValidateShopProfile(parsed, { logoUrl: VALID_JPEG_HEADER_DATA_URL });
    expect(withJpeg.logoUrl).toBe(VALID_JPEG_HEADER_DATA_URL);

    const withWebp = mergeAndValidateShopProfile(parsed, { logoUrl: VALID_WEBP_HEADER_DATA_URL });
    expect(withWebp.logoUrl).toBe(VALID_WEBP_HEADER_DATA_URL);

    const cleared = mergeAndValidateShopProfile(withPng, { logoUrl: "" });
    expect(cleared.logoUrl).toBe("");
  });

  it("rejects SVG, non-data URLs, spoofed magic bytes, and oversized logo payloads", () => {
    const svgDataUrl = `data:image/svg+xml;base64,${Buffer.from("<svg xmlns='http://www.w3.org/2000/svg'/>").toString("base64")}`;
    expect(() => normalizeShopProfileValue({ logoUrl: svgDataUrl })).toThrowError(
      /PNG, JPEG, or WebP/,
    );
    expect(() =>
      normalizeShopProfileValue({ logoUrl: "https://example.com/logo.png" }),
    ).toThrowError(/PNG, JPEG, or WebP/);
    expect(() => normalizeShopProfileValue({ logoUrl: "javascript:alert(1)" })).toThrowError(
      /PNG, JPEG, or WebP/,
    );

    const spoofedPng = `data:image/png;base64,${Buffer.from("not-a-real-png-binary").toString("base64")}`;
    expect(() => normalizeShopProfileValue({ logoUrl: spoofedPng })).toThrowError(
      /binary signature/,
    );

    const jpegClaimingPng = `data:image/png;base64,${Buffer.from([0xff, 0xd8, 0xff, 0xe0]).toString("base64")}`;
    expect(() => normalizeShopProfileValue({ logoUrl: jpegClaimingPng })).toThrowError(
      /binary signature/,
    );

    const tooManyDecodedBytes = Buffer.alloc(100 * 1024 + 1, 0);
    tooManyDecodedBytes.set([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a], 0);
    const oversizedDecoded = `data:image/png;base64,${tooManyDecodedBytes.toString("base64")}`;
    expect(() => normalizeShopProfileValue({ logoUrl: oversizedDecoded })).toThrowError(
      /between 1 and 102400 bytes/,
    );

    const overMaxChars = `data:image/png;base64,${"A".repeat(SHOP_PROFILE_MAX_LENGTHS.logoUrl)}`;
    expect(() => normalizeShopProfileValue({ logoUrl: overMaxChars })).toThrowError(
      /at most 150000 characters/,
    );
  });
});
