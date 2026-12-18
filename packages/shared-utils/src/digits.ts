const MYANMAR_DIGIT_ZERO = 0x1040; // ၀
const MYANMAR_DIGIT_NINE = 0x1049; // ၉

/**
 * Converts Myanmar Unicode digits (၀-၉) to ASCII digits (0-9), one character for one character.
 *
 * Only use this on numeric-only inputs (phone numbers, quantities, money, PINs). Never apply it
 * to free text such as names: `၀` (digit zero) and `ဝ` (letter wa) look alike and are
 * intentionally left to `normalizeBilingualText` / search variants there.
 */
export function normalizeMyanmarDigits(value: string): string {
  let result = "";
  for (const char of value) {
    const code = char.codePointAt(0) ?? 0;
    result +=
      code >= MYANMAR_DIGIT_ZERO && code <= MYANMAR_DIGIT_NINE
        ? String.fromCharCode(0x30 + (code - MYANMAR_DIGIT_ZERO))
        : char;
  }
  return result;
}
