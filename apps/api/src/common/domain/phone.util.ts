import { normalizeMyanmarDigits } from "@retail-erp/shared-utils";

/**
 * Normalizes a customer or staff phone number: converts Myanmar digits (၀-၉) to ASCII and
 * strips whitespace, hyphens, and parentheses, so lookups and uniqueness checks stay consistent
 * no matter which keyboard the number was typed on.
 */
export function normalizePhone(rawPhone: string): string {
  return normalizeMyanmarDigits(rawPhone)
    .trim()
    .replace(/[\s()-]/g, "");
}
