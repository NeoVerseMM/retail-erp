const MAX_INVOICE_DESCRIPTION_CHARS = 255;
const MYANMAR_ZERO = "\u1040"; // ၀ (digit zero)
const MYANMAR_WA = "\u101d"; // ဝ (consonant wa)
const DOT_THEN_ASAT = "\u1037\u103a"; // င့် (NFC canonical order)
const ASAT_THEN_DOT = "\u103a\u1037"; // င့် (non-NFC typing order)
const MAX_POSITIONAL_WA_VARIANTS = 3;

/**
 * Normalizes bilingual (English / Myanmar Unicode) display text by trimming outer
 * whitespace and applying Unicode NFC normalization while preserving the user's
 * exact character choices (e.g. `၀` vs `ဝ`).
 */
export function normalizeBilingualText(value: string): string {
  return value.trim().normalize("NFC");
}

/**
 * Normalizes an optional bilingual string field.
 * Preserves `undefined` for omitted PATCH fields and collapses empty/whitespace
 * strings to `null`.
 */
export function normalizeOptionalBilingualText(
  value: string | null | undefined,
): string | null | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (value === null) {
    return null;
  }
  const normalized = normalizeBilingualText(value);
  return normalized.length > 0 ? normalized : null;
}

function expandWaZeroVariants(text: string): string[] {
  const positions: number[] = [];
  for (let i = 0; i < text.length; i += 1) {
    const ch = text[i];
    if (ch === MYANMAR_ZERO || ch === MYANMAR_WA) {
      positions.push(i);
    }
  }

  if (positions.length === 0) {
    return [text];
  }

  const variants = new Set<string>([
    text,
    text.replaceAll(MYANMAR_ZERO, MYANMAR_WA),
    text.replaceAll(MYANMAR_WA, MYANMAR_ZERO),
  ]);

  if (positions.length <= MAX_POSITIONAL_WA_VARIANTS) {
    const chars = [...text];
    const totalCombinations = 1 << positions.length;
    for (let mask = 0; mask < totalCombinations; mask += 1) {
      for (let bit = 0; bit < positions.length; bit += 1) {
        const idx = positions[bit]!;
        chars[idx] = (mask & (1 << bit)) !== 0 ? MYANMAR_ZERO : MYANMAR_WA;
      }
      variants.add(chars.join(""));
    }
  }

  return [...variants];
}

function expandAukmyitAsatVariants(text: string): string[] {
  const hasDotAsat = text.includes(DOT_THEN_ASAT);
  const hasAsatDot = text.includes(ASAT_THEN_DOT);
  if (!hasDotAsat && !hasAsatDot) {
    return [text];
  }

  const variants = new Set<string>([
    text,
    text.replaceAll(ASAT_THEN_DOT, DOT_THEN_ASAT),
    text.replaceAll(DOT_THEN_ASAT, ASAT_THEN_DOT),
  ]);
  return [...variants];
}

/**
 * Generates unique normalized search strings for Myanmar Unicode queries so
 * `၀` (`\u1040`) <-> `ဝ` (`\u101d`) and `င့်` (`\u1004\u1037\u103a`) <-> `င့်` (`\u1004\u103a\u1037`)
 * keyboard/encoding differences match reliably across PostgreSQL `ILIKE` filters.
 */
export function buildMyanmarSearchVariants(query: string): readonly string[] {
  const trimmed = query.trim();
  if (trimmed.length === 0) {
    return [];
  }

  const nfc = normalizeBilingualText(trimmed);
  const result = new Set<string>([nfc, trimmed]);

  for (const base of [nfc, trimmed]) {
    for (const waVariant of expandWaZeroVariants(base)) {
      for (const orderVariant of expandAukmyitAsatVariants(waVariant)) {
        result.add(orderVariant);
      }
    }
  }

  return [...result];
}

/**
 * Formats an immutable bilingual invoice line description snapshot as
 * `"${name} / ${nameSecondary}"` when a distinct secondary name exists,
 * safely capped to 255 Unicode code points (`VARCHAR(255)`).
 */
export function formatInvoiceDescriptionSnapshot(
  name: string,
  nameSecondary?: string | null,
): string {
  const primary = normalizeBilingualText(name);
  const secondary = normalizeOptionalBilingualText(nameSecondary);

  const combined =
    secondary && secondary !== primary
      ? primary.length > 0
        ? `${primary} / ${secondary}`
        : secondary
      : primary;

  const codePoints = Array.from(combined);
  if (codePoints.length <= MAX_INVOICE_DESCRIPTION_CHARS) {
    return combined;
  }
  return codePoints.slice(0, MAX_INVOICE_DESCRIPTION_CHARS).join("");
}
