import { normalizeMyanmarDigits } from "@retail-erp/shared-utils";

const NUMERIC_INPUT_MODES: ReadonlySet<string> = new Set(["numeric", "decimal", "tel"]);

/** Inputs that only ever hold digits (phone, quantity, money, PIN, TOTP) accept Myanmar digits. */
export function isDigitOnlyInput(inputMode: string | undefined, type: string | undefined): boolean {
  return type === "tel" || (inputMode !== undefined && NUMERIC_INPUT_MODES.has(inputMode));
}

/**
 * Normalizes a digit-only input element in place (Myanmar digits ၀-၉ -> 0-9) while keeping the
 * caret where it was. The mapping is one character for one character, so offsets never shift.
 * Returns `true` when the value changed.
 */
export function normalizeDigitInputElement(element: HTMLInputElement): boolean {
  const current = element.value;
  const normalized = normalizeMyanmarDigits(current);
  if (normalized === current) {
    return false;
  }
  const caretStart = element.selectionStart;
  const caretEnd = element.selectionEnd;
  element.value = normalized;
  if (caretStart !== null && caretEnd !== null) {
    try {
      element.setSelectionRange(caretStart, caretEnd);
    } catch {
      // Some input types (e.g. number) do not support selection ranges.
    }
  }
  return true;
}
