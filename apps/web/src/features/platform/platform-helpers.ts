const ZERO_DECIMAL_CURRENCIES = new Set(["MMK", "JPY", "KRW", "VND"]);

export function slugifyShopName(shopName: string): string {
  const cleaned = shopName
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, "-")
    .replace(/^-+|-+$/g, "");
  return cleaned.slice(0, 64);
}

export function deriveDomainCodeFromSlug(slug: string): string {
  const cleaned = slug
    .trim()
    .toUpperCase()
    .replace(/[^A-Z0-9_-]+/g, "_")
    .replace(/^[_-]+|[_-]+$/g, "");
  return cleaned.slice(0, 64);
}

export function resolveRecommendedCurrencyScale(currencyCode: string): number {
  return ZERO_DECIMAL_CURRENCIES.has(currencyCode.trim().toUpperCase()) ? 0 : 2;
}

export function computeQuotaPercent(used: number, limit: number | null): number | null {
  if (limit === null || limit <= 0) {
    return null;
  }
  return Math.min(100, Math.round((used / limit) * 100));
}

function randomIndex(max: number): number {
  const bytes = new Uint32Array(1);
  if (typeof globalThis.crypto?.getRandomValues === "function") {
    globalThis.crypto.getRandomValues(bytes);
    return (bytes[0] ?? 0) % max;
  }
  return Math.floor(Math.random() * max);
}

/**
 * Generates a 14-character temporary password meeting backend staff strength policy
 * (uppercase, lowercase, digit, symbol) without ambiguous lookalike characters.
 */
export function generateTemporaryOwnerPassword(): string {
  const upper = "ABCDEFGHJKLMNPQRSTUVWXYZ";
  const lower = "abcdefghijkmnpqrstuvwxyz";
  const digits = "23456789";
  const symbols = "!@#$%&*";
  const all = upper + lower + digits + symbols;

  const chars = [
    upper[randomIndex(upper.length)] ?? "A",
    lower[randomIndex(lower.length)] ?? "a",
    digits[randomIndex(digits.length)] ?? "7",
    symbols[randomIndex(symbols.length)] ?? "#",
  ];

  while (chars.length < 14) {
    chars.push(all[randomIndex(all.length)] ?? "k");
  }

  for (let i = chars.length - 1; i > 0; i -= 1) {
    const j = randomIndex(i + 1);
    const tmp = chars[i]!;
    chars[i] = chars[j]!;
    chars[j] = tmp;
  }

  return chars.join("");
}

export function buildCustomerHandoffSummary(input: {
  readonly shopName: string;
  readonly loginUrl: string;
  readonly domainCode: string;
  readonly ownerEmail: string;
  readonly planName: string;
}): string {
  return [
    `Shop: ${input.shopName}`,
    `Portal URL: ${input.loginUrl}`,
    `Domain Code: ${input.domainCode}`,
    `Owner Email: ${input.ownerEmail}`,
    `Plan: ${input.planName}`,
    "Note: Share the temporary password separately over an encrypted channel and ask the shop owner to change it on first sign-in.",
  ].join("\n");
}
