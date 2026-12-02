import { normalizeBilingualText } from "@retail-erp/shared-utils";
import { isEmail } from "class-validator";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const SHOP_PROFILE_KEYS = [
  "tagline",
  "phone",
  "email",
  "address",
  "taxId",
  "facebookPage",
  "kbzPayPhone",
  "kbzPayName",
  "wavePayPhone",
  "wavePayName",
  "receiptHeaderNote",
  "logoUrl",
] as const;

export type ShopProfileKey = (typeof SHOP_PROFILE_KEYS)[number];

export const SHOP_PROFILE_MAX_LENGTHS: Readonly<Record<ShopProfileKey, number>> = {
  tagline: 160,
  phone: 40,
  email: 255,
  address: 300,
  taxId: 64,
  facebookPage: 200,
  kbzPayPhone: 40,
  kbzPayName: 120,
  wavePayPhone: 40,
  wavePayName: 120,
  receiptHeaderNote: 500,
  logoUrl: 150_000,
};

export interface ShopProfileFields {
  readonly tagline: string;
  readonly phone: string;
  readonly email: string;
  readonly address: string;
  readonly taxId: string;
  readonly facebookPage: string;
  readonly kbzPayPhone: string;
  readonly kbzPayName: string;
  readonly wavePayPhone: string;
  readonly wavePayName: string;
  readonly receiptHeaderNote: string;
  readonly logoUrl: string;
}

export const EMPTY_SHOP_PROFILE_FIELDS: ShopProfileFields = {
  tagline: "",
  phone: "",
  email: "",
  address: "",
  taxId: "",
  facebookPage: "",
  kbzPayPhone: "",
  kbzPayName: "",
  wavePayPhone: "",
  wavePayName: "",
  receiptHeaderNote: "",
  logoUrl: "",
};

export const DUWUN_STAR_DEFAULT_SHOP_PROFILE: ShopProfileFields = {
  tagline: "Electrical & Electronics Retail & Wholesale • Yangon",
  phone: "09250001000",
  email: "sales@duwun-star.local",
  address: "No. 42, Electrical Market Road, Yangon",
  taxId: "",
  facebookPage: "facebook.com/DuwunStarElectrical",
  kbzPayPhone: "09250001000",
  kbzPayName: "Duwun Star Electrical",
  wavePayPhone: "09250001000",
  wavePayName: "Duwun Star Electrical",
  receiptHeaderNote: "အာမခံပါဝင်သော လျှပ်စစ်ပစ္စည်းများ • Genuine Electrical Supplies",
  logoUrl: "",
};

export const DUWUN_STAR_DEFAULT_RECEIPT_FOOTER_NOTE =
  "ဝယ်ယူအားပေးမှုအတွက် ကျေးဇူးတင်ပါသည် • Thank you for shopping with Duwun Star!";

const SHOP_PROFILE_KEY_SET = new Set<string>(SHOP_PROFILE_KEYS);
const LOGO_DATA_URL_PATTERN = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/]+=*)$/;
const MAX_LOGO_DECODED_BYTES = 100 * 1024;
const PNG_MAGIC = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a] as const;

function matchesImageMagicBytes(mimeSubtype: "png" | "jpeg" | "webp", bytes: Buffer): boolean {
  if (mimeSubtype === "png") {
    return bytes.length >= PNG_MAGIC.length && PNG_MAGIC.every((b, idx) => bytes[idx] === b);
  }
  if (mimeSubtype === "jpeg") {
    return bytes.length >= 3 && bytes[0] === 0xff && bytes[1] === 0xd8 && bytes[2] === 0xff;
  }
  return (
    bytes.length >= 12 &&
    bytes.subarray(0, 4).toString("ascii") === "RIFF" &&
    bytes.subarray(8, 12).toString("ascii") === "WEBP"
  );
}

function validateLogoUrl(raw: string): string {
  const trimmed = raw.trim();
  if (trimmed.length === 0) {
    return "";
  }
  const maxLength = SHOP_PROFILE_MAX_LENGTHS.logoUrl;
  if (trimmed.length > maxLength) {
    throw new ValidationDomainError(
      `shop.profile.logoUrl must be at most ${maxLength} characters.`,
      "INVALID_SETTING_VALUE",
    );
  }
  const match = LOGO_DATA_URL_PATTERN.exec(trimmed);
  if (!match) {
    throw new ValidationDomainError(
      "shop.profile.logoUrl must be a base64 PNG, JPEG, or WebP data URL.",
      "INVALID_SETTING_VALUE",
    );
  }
  const mimeSubtype = match[1] as "png" | "jpeg" | "webp";
  const base64Part = match[2]!;
  const bytes = Buffer.from(base64Part, "base64");
  if (bytes.length === 0 || bytes.length > MAX_LOGO_DECODED_BYTES) {
    throw new ValidationDomainError(
      `shop.profile.logoUrl decoded image must be between 1 and ${MAX_LOGO_DECODED_BYTES} bytes.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (!matchesImageMagicBytes(mimeSubtype, bytes)) {
    throw new ValidationDomainError(
      `shop.profile.logoUrl binary signature does not match declared image/${mimeSubtype}.`,
      "INVALID_SETTING_VALUE",
    );
  }
  return trimmed;
}

function validateAndNormalizeField(key: ShopProfileKey, raw: unknown): string {
  if (typeof raw !== "string") {
    throw new ValidationDomainError(
      `shop.profile.${key} must be a string.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (key === "logoUrl") {
    return validateLogoUrl(raw);
  }
  const normalized = normalizeBilingualText(raw);
  if (normalized.length === 0) {
    return "";
  }
  const maxLength = SHOP_PROFILE_MAX_LENGTHS[key];
  if (normalized.length > maxLength) {
    throw new ValidationDomainError(
      `shop.profile.${key} must be at most ${maxLength} characters.`,
      "INVALID_SETTING_VALUE",
    );
  }
  if (key === "email" && !isEmail(normalized)) {
    throw new ValidationDomainError(
      "shop.profile.email must be a valid email address.",
      "INVALID_SETTING_VALUE",
    );
  }
  return normalized;
}

/**
 * Strictly validates and normalizes a `"shop.profile"` JSON setting payload.
 * Rejects unknown keys, non-string fields, over-length fields, or malformed emails.
 */
export function normalizeShopProfileValue(raw: unknown): Record<ShopProfileKey, string> {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    throw new ValidationDomainError("shop.profile must be a JSON object.", "INVALID_SETTING_VALUE");
  }

  const input = raw as Record<string, unknown>;
  for (const key of Object.keys(input)) {
    if (!SHOP_PROFILE_KEY_SET.has(key)) {
      throw new ValidationDomainError(
        `Unknown field "${key}" in shop.profile setting.`,
        "INVALID_SETTING_VALUE",
      );
    }
  }

  return {
    tagline:
      input["tagline"] !== undefined ? validateAndNormalizeField("tagline", input["tagline"]) : "",
    phone: input["phone"] !== undefined ? validateAndNormalizeField("phone", input["phone"]) : "",
    email: input["email"] !== undefined ? validateAndNormalizeField("email", input["email"]) : "",
    address:
      input["address"] !== undefined ? validateAndNormalizeField("address", input["address"]) : "",
    taxId: input["taxId"] !== undefined ? validateAndNormalizeField("taxId", input["taxId"]) : "",
    facebookPage:
      input["facebookPage"] !== undefined
        ? validateAndNormalizeField("facebookPage", input["facebookPage"])
        : "",
    kbzPayPhone:
      input["kbzPayPhone"] !== undefined
        ? validateAndNormalizeField("kbzPayPhone", input["kbzPayPhone"])
        : "",
    kbzPayName:
      input["kbzPayName"] !== undefined
        ? validateAndNormalizeField("kbzPayName", input["kbzPayName"])
        : "",
    wavePayPhone:
      input["wavePayPhone"] !== undefined
        ? validateAndNormalizeField("wavePayPhone", input["wavePayPhone"])
        : "",
    wavePayName:
      input["wavePayName"] !== undefined
        ? validateAndNormalizeField("wavePayName", input["wavePayName"])
        : "",
    receiptHeaderNote:
      input["receiptHeaderNote"] !== undefined
        ? validateAndNormalizeField("receiptHeaderNote", input["receiptHeaderNote"])
        : "",
    logoUrl:
      input["logoUrl"] !== undefined ? validateAndNormalizeField("logoUrl", input["logoUrl"]) : "",
  };
}

/**
 * Safely reads persisted `"shop.profile"` JSON from DB without throwing on legacy/missing entries.
 */
export function parseShopProfileRecord(raw: unknown): ShopProfileFields {
  if (typeof raw !== "object" || raw === null || Array.isArray(raw)) {
    return { ...EMPTY_SHOP_PROFILE_FIELDS };
  }
  const obj = raw as Record<string, unknown>;
  const readStr = (key: ShopProfileKey): string => {
    const val = obj[key];
    if (typeof val !== "string") {
      return "";
    }
    return key === "logoUrl" ? val.trim() : normalizeBilingualText(val);
  };
  return {
    tagline: readStr("tagline"),
    phone: readStr("phone"),
    email: readStr("email"),
    address: readStr("address"),
    taxId: readStr("taxId"),
    facebookPage: readStr("facebookPage"),
    kbzPayPhone: readStr("kbzPayPhone"),
    kbzPayName: readStr("kbzPayName"),
    wavePayPhone: readStr("wavePayPhone"),
    wavePayName: readStr("wavePayName"),
    receiptHeaderNote: readStr("receiptHeaderNote"),
    logoUrl: readStr("logoUrl"),
  };
}

/**
 * Validates partial updates to shop profile fields and merges them over an existing stored profile.
 */
export function mergeAndValidateShopProfile(
  existing: ShopProfileFields,
  patch: Partial<Record<ShopProfileKey, unknown>>,
): ShopProfileFields {
  const resolveField = (key: ShopProfileKey): string =>
    patch[key] !== undefined ? validateAndNormalizeField(key, patch[key]) : existing[key];

  return {
    tagline: resolveField("tagline"),
    phone: resolveField("phone"),
    email: resolveField("email"),
    address: resolveField("address"),
    taxId: resolveField("taxId"),
    facebookPage: resolveField("facebookPage"),
    kbzPayPhone: resolveField("kbzPayPhone"),
    kbzPayName: resolveField("kbzPayName"),
    wavePayPhone: resolveField("wavePayPhone"),
    wavePayName: resolveField("wavePayName"),
    receiptHeaderNote: resolveField("receiptHeaderNote"),
    logoUrl: resolveField("logoUrl"),
  };
}

/**
 * Validates that a string represents an IANA timezone identifier (rejecting raw numeric offsets).
 */
export function isValidIanaTimeZone(value: string): boolean {
  const trimmed = value.trim();
  if (trimmed.length === 0 || trimmed.length > 64 || /^[+-]/.test(trimmed)) {
    return false;
  }
  try {
    Intl.DateTimeFormat("en-US", { timeZone: trimmed });
    return true;
  } catch {
    return false;
  }
}
