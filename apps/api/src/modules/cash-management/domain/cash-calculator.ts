import {
  addMoney,
  compareDecimal,
  multiplyMoney,
  roundMoney,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const DEFAULT_MMK_DENOMINATIONS: readonly number[] = [
  50, 100, 200, 500, 1000, 5000, 10000, 20000,
];

export const MAX_DENOMINATION_QUANTITY = 100_000;

export type CashCountType = "OPENING" | "CLOSING" | "CLOSING_CORRECTION";

export type CashMovementTypeValue =
  | "CASH_SALE"
  | "CUSTOMER_COLLECTION"
  | "OTHER_CASH_IN"
  | "CASH_REFUND"
  | "CASH_EXPENSE"
  | "SUPPLIER_PAYMENT"
  | "CASH_DROP"
  | "CASH_PAYMENT_REVERSAL";

export type CashDirectionValue = "IN" | "OUT";

export const MOVEMENT_DIRECTION: Readonly<Record<CashMovementTypeValue, CashDirectionValue>> = {
  CASH_SALE: "IN",
  CUSTOMER_COLLECTION: "IN",
  OTHER_CASH_IN: "IN",
  CASH_REFUND: "OUT",
  CASH_EXPENSE: "OUT",
  SUPPLIER_PAYMENT: "OUT",
  CASH_DROP: "OUT",
  CASH_PAYMENT_REVERSAL: "OUT",
};

export interface CountDenominationInput {
  readonly value: string;
  readonly quantity: number;
}

export interface ComputedCountLine {
  readonly denominationValue: string;
  readonly quantity: number;
  readonly lineTotal: string;
}

export interface ComputedCountResult {
  readonly lines: readonly ComputedCountLine[];
  readonly totalAmount: string;
}

export function calculateCountTotal(
  lines: ReadonlyArray<CountDenominationInput>,
  activeDenominations: ReadonlyArray<{ readonly value: string }>,
  currencyScale: number,
): ComputedCountResult {
  const activeByKey = new Map<string, string>();
  for (const denom of activeDenominations) {
    const normalizedKey = toDecimal(denom.value).toFixed(2);
    activeByKey.set(normalizedKey, normalizedKey);
  }

  const seenKeys = new Set<string>();
  const computedLines: ComputedCountLine[] = [];
  let runningTotal = roundMoney("0", currencyScale);

  for (let i = 0; i < lines.length; i += 1) {
    const line = lines[i]!;
    let normalizedValue: string;
    try {
      const dec = toDecimal(line.value);
      if (!dec.isFinite() || dec.lte(0)) {
        throw new Error("Non-positive denomination");
      }
      normalizedValue = dec.toFixed(2);
    } catch {
      throw new ValidationDomainError(
        `denominations[${i}].value "${line.value}" is not a valid positive denomination.`,
        "UNKNOWN_DENOMINATION",
      );
    }

    if (!activeByKey.has(normalizedValue)) {
      throw new ValidationDomainError(
        `Denomination "${line.value}" is not active for this shop currency.`,
        "UNKNOWN_DENOMINATION",
      );
    }

    if (seenKeys.has(normalizedValue)) {
      throw new ValidationDomainError(
        `Duplicate denomination "${line.value}" in cash count.`,
        "DUPLICATE_DENOMINATION",
      );
    }
    seenKeys.add(normalizedValue);

    if (
      typeof line.quantity !== "number" ||
      !Number.isInteger(line.quantity) ||
      line.quantity < 0 ||
      line.quantity > MAX_DENOMINATION_QUANTITY
    ) {
      throw new ValidationDomainError(
        `Quantity for denomination "${line.value}" must be an integer between 0 and ${MAX_DENOMINATION_QUANTITY}.`,
        "INVALID_DENOMINATION_QUANTITY",
      );
    }

    const lineTotal = multiplyMoney(normalizedValue, String(line.quantity), currencyScale);
    runningTotal = addMoney(runningTotal, lineTotal, currencyScale);
    computedLines.push({
      denominationValue: normalizedValue,
      quantity: line.quantity,
      lineTotal,
    });
  }

  return {
    lines: computedLines,
    totalAmount: runningTotal,
  };
}

export function calculateExpectedCash(
  openingFloat: string,
  movements: ReadonlyArray<{
    readonly movementType: CashMovementTypeValue;
    readonly amount: string;
  }>,
  currencyScale = 2,
): string {
  let expected = roundMoney(openingFloat, currencyScale);
  for (const movement of movements) {
    const direction = MOVEMENT_DIRECTION[movement.movementType];
    if (direction === "IN") {
      expected = addMoney(expected, movement.amount, currencyScale);
    } else {
      expected = subtractMoney(expected, movement.amount, currencyScale);
    }
  }
  return expected;
}

export function calculateVariance(
  actualClosingCash: string,
  expectedClosingCash: string,
  currencyScale = 2,
): string {
  return subtractMoney(actualClosingCash, expectedClosingCash, currencyScale);
}

export function assertVarianceExplained(variance: string, reason?: string | null): string | null {
  const trimmed = reason?.trim() ?? "";
  if (compareDecimal(variance, "0") !== 0 && trimmed.length < 3) {
    throw new ValidationDomainError(
      "A variance explanation (at least 3 characters) is required when actual closing cash differs from expected cash.",
      "VARIANCE_REASON_REQUIRED",
    );
  }
  return trimmed.length > 0 ? trimmed : null;
}
