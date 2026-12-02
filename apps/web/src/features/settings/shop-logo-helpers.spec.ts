import { describe, expect, it } from "vitest";
import {
  ALLOWED_LOGO_MIME_TYPES,
  computeScaledDimensions,
  isValidShopLogoDataUrl,
  MAX_LOGO_DATA_URL_LENGTH,
  MAX_LOGO_DIMENSION,
  MAX_LOGO_FILE_BYTES,
  validateLogoFile,
} from "./shop-logo-helpers";

const VALID_1X1_PNG =
  "data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNkYAAAAAYAAjCB0C8AAAAASUVORK5CYII=";

describe("shop-logo-helpers", () => {
  it("validates allowed data URLs and rejects SVG, HTTP, javascript, and oversized payloads", () => {
    expect(isValidShopLogoDataUrl(VALID_1X1_PNG)).toBe(true);
    expect(isValidShopLogoDataUrl("data:image/jpeg;base64,/9j/4AAQSkZJRgABAQEASABIAAD/")).toBe(
      true,
    );
    expect(isValidShopLogoDataUrl("data:image/webp;base64,UklGRh4AAABXRUJQVlA4")).toBe(true);

    expect(isValidShopLogoDataUrl("")).toBe(false);
    expect(isValidShopLogoDataUrl(null)).toBe(false);
    expect(isValidShopLogoDataUrl(undefined)).toBe(false);
    expect(isValidShopLogoDataUrl("data:image/svg+xml;base64,PHN2Zz48L3N2Zz4=")).toBe(false);
    expect(isValidShopLogoDataUrl("https://example.com/logo.png")).toBe(false);
    expect(isValidShopLogoDataUrl("javascript:alert(1)")).toBe(false);
    expect(isValidShopLogoDataUrl("data:image/png;base64,not valid!")).toBe(false);

    const oversized = `data:image/png;base64,${"A".repeat(MAX_LOGO_DATA_URL_LENGTH)}`;
    expect(oversized.length).toBeGreaterThan(MAX_LOGO_DATA_URL_LENGTH);
    expect(isValidShopLogoDataUrl(oversized)).toBe(false);
  });

  it("validates file MIME type and byte size limits", () => {
    expect(ALLOWED_LOGO_MIME_TYPES).toEqual(["image/png", "image/jpeg", "image/webp"]);
    expect(validateLogoFile({ type: "image/png", size: 1024 })).toBeNull();
    expect(validateLogoFile({ type: "image/jpeg", size: MAX_LOGO_FILE_BYTES })).toBeNull();
    expect(validateLogoFile({ type: "image/webp", size: 2048 })).toBeNull();

    expect(validateLogoFile({ type: "image/svg+xml", size: 512 })).toBe("invalid-type");
    expect(validateLogoFile({ type: "application/pdf", size: 512 })).toBe("invalid-type");
    expect(validateLogoFile({ type: "image/png", size: 0 })).toBe("invalid-type");
    expect(validateLogoFile({ type: "image/png", size: MAX_LOGO_FILE_BYTES + 1 })).toBe(
      "too-large",
    );
  });

  it("scales oversized image dimensions cleanly while preserving aspect ratio", () => {
    expect(computeScaledDimensions(128, 64)).toEqual({ width: 128, height: 64 });
    expect(computeScaledDimensions(512, 256)).toEqual({
      width: MAX_LOGO_DIMENSION,
      height: 128,
    });
    expect(computeScaledDimensions(400, 800)).toEqual({
      width: 128,
      height: MAX_LOGO_DIMENSION,
    });
  });
});
