/**
 * Normalizes a customer or staff phone number by stripping whitespace, hyphens, and parentheses.
 */
export function normalizePhone(rawPhone: string): string {
  return rawPhone.trim().replace(/[\s()-]/g, "");
}
