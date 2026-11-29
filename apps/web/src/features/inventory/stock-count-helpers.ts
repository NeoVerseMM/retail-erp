import { QUANTITY_INPUT_PATTERN, toDecimal } from "@retail-erp/shared-utils";

export type PriorityReason = "HIGH_VALUE" | "FAST_MOVING" | "FREQUENT_MISMATCH" | "OVERDUE_COUNT";

export interface CountQuantityValidationMessages {
  readonly invalidFormat: string;
  readonly negative: string;
  readonly wholeNumbersOnly: string;
}

const DEFAULT_VALIDATION_MESSAGES: CountQuantityValidationMessages = {
  invalidFormat: "Enter a non-negative number with up to 4 decimal places.",
  negative: "Counted quantity cannot be negative.",
  wholeNumbersOnly: "Selected unit only accepts whole numbers (no decimals).",
};

export function validateCountedQuantityInput(
  raw: string,
  allowsDecimal: boolean,
  messages: CountQuantityValidationMessages = DEFAULT_VALIDATION_MESSAGES,
):
  | { readonly valid: true; readonly normalized: string }
  | { readonly valid: false; readonly message: string } {
  const trimmed = raw.trim();
  if (!trimmed || !QUANTITY_INPUT_PATTERN.test(trimmed)) {
    return {
      valid: false,
      message: messages.invalidFormat,
    };
  }
  const dec = toDecimal(trimmed);
  if (!dec.isFinite() || dec.isNegative()) {
    return {
      valid: false,
      message: messages.negative,
    };
  }
  if (!allowsDecimal && !dec.isInteger()) {
    return {
      valid: false,
      message: messages.wholeNumbersOnly,
    };
  }
  return { valid: true, normalized: trimmed };
}

export function formatPriorityReasonLabel(reason: PriorityReason): string {
  switch (reason) {
    case "HIGH_VALUE":
      return "High Value";
    case "FAST_MOVING":
      return "Fast Moving";
    case "FREQUENT_MISMATCH":
      return "Frequent Mismatch";
    case "OVERDUE_COUNT":
      return "Overdue Count";
  }
}

export function computeSessionProgressPercent(summary: {
  readonly totalLines: number;
  readonly countedLines: number;
  readonly skippedLines: number;
  readonly adjustedLines: number;
}): number {
  if (summary.totalLines <= 0) {
    return 0;
  }
  const done = summary.countedLines + summary.skippedLines + summary.adjustedLines;
  return Math.min(100, Math.round((done / summary.totalLines) * 100));
}
