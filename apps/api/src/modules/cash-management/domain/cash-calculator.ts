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

export type ReviewDecisionValue = "APPROVED" | "REJECTED";
export type CashierSessionReviewDecisionValue = ReviewDecisionValue;

export interface SessionCashBreakdown {
  readonly openingFloat: string;
  readonly cashSales: string;
  readonly customerCashCollections: string;
  readonly otherCashIn: string;
  readonly cashRefunds: string;
  readonly cashExpenses: string;
  readonly supplierCashPayments: string;
  readonly cashDrops: string;
  readonly cashPaymentReversals: string;
  readonly totalCashIn: string;
  readonly totalCashOut: string;
  readonly expectedClosingCash: string;
}

export type OpeningFloatSuggestionSource = "PREVIOUS_DESIGNATED_FLOAT" | "DRAWER_DEFAULT" | "NONE";

export interface OpeningFloatSuggestion {
  readonly source: OpeningFloatSuggestionSource;
  readonly suggestedOpeningFloat: string;
  readonly previousSessionId: string | null;
  readonly previousSessionNumber: string | null;
  readonly drawerDefaultOpeningFloat: string;
  readonly requiresOverrideApproval: boolean;
}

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

export function normalizeSimpleCashAmount(
  raw: string,
  currencyScale: number,
  fieldName = "amount",
): string {
  const trimmed = raw.trim();
  if (!trimmed) {
    throw new ValidationDomainError(`${fieldName} is required.`, "INVALID_CASH_AMOUNT");
  }
  let dec;
  try {
    dec = toDecimal(trimmed);
  } catch {
    throw new ValidationDomainError(
      `${fieldName} "${raw}" must be a valid non-negative amount.`,
      "INVALID_CASH_AMOUNT",
    );
  }
  const rounded = roundMoney(dec, currencyScale);
  if (!dec.isFinite() || dec.isNegative() || !dec.equals(toDecimal(rounded))) {
    throw new ValidationDomainError(
      `${fieldName} "${raw}" must be a non-negative amount with at most ${currencyScale} decimal places.`,
      "INVALID_CASH_AMOUNT",
    );
  }
  return rounded;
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

export function summarizeSessionCashMovements(
  openingFloat: string,
  movements: ReadonlyArray<{
    readonly movementType: CashMovementTypeValue;
    readonly amount: string;
  }>,
  currencyScale = 2,
): SessionCashBreakdown {
  const zero = roundMoney("0", currencyScale);
  const opening = roundMoney(openingFloat, currencyScale);
  let cashSales = zero;
  let customerCashCollections = zero;
  let otherCashIn = zero;
  let cashRefunds = zero;
  let cashExpenses = zero;
  let supplierCashPayments = zero;
  let cashDrops = zero;
  let cashPaymentReversals = zero;

  for (const movement of movements) {
    switch (movement.movementType) {
      case "CASH_SALE":
        cashSales = addMoney(cashSales, movement.amount, currencyScale);
        break;
      case "CUSTOMER_COLLECTION":
        customerCashCollections = addMoney(customerCashCollections, movement.amount, currencyScale);
        break;
      case "OTHER_CASH_IN":
        otherCashIn = addMoney(otherCashIn, movement.amount, currencyScale);
        break;
      case "CASH_REFUND":
        cashRefunds = addMoney(cashRefunds, movement.amount, currencyScale);
        break;
      case "CASH_EXPENSE":
        cashExpenses = addMoney(cashExpenses, movement.amount, currencyScale);
        break;
      case "SUPPLIER_PAYMENT":
        supplierCashPayments = addMoney(supplierCashPayments, movement.amount, currencyScale);
        break;
      case "CASH_DROP":
        cashDrops = addMoney(cashDrops, movement.amount, currencyScale);
        break;
      case "CASH_PAYMENT_REVERSAL":
        cashPaymentReversals = addMoney(cashPaymentReversals, movement.amount, currencyScale);
        break;
    }
  }

  const totalCashIn = addMoney(
    addMoney(cashSales, customerCashCollections, currencyScale),
    otherCashIn,
    currencyScale,
  );
  const totalCashOut = addMoney(
    addMoney(
      addMoney(cashRefunds, cashExpenses, currencyScale),
      addMoney(supplierCashPayments, cashDrops, currencyScale),
      currencyScale,
    ),
    cashPaymentReversals,
    currencyScale,
  );
  const expectedClosingCash = subtractMoney(
    addMoney(opening, totalCashIn, currencyScale),
    totalCashOut,
    currencyScale,
  );

  return {
    openingFloat: opening,
    cashSales,
    customerCashCollections,
    otherCashIn,
    cashRefunds,
    cashExpenses,
    supplierCashPayments,
    cashDrops,
    cashPaymentReversals,
    totalCashIn,
    totalCashOut,
    expectedClosingCash,
  };
}

export function resolveOpeningFloatSuggestion(input: {
  readonly drawerDefaultOpeningFloat: string;
  readonly previousDesignatedSession: {
    readonly id: string;
    readonly sessionNumber: string;
    readonly designatedNextFloat: string;
  } | null;
  readonly currencyScale?: number;
}): OpeningFloatSuggestion {
  const scale = input.currencyScale ?? 2;
  const drawerDefault = roundMoney(input.drawerDefaultOpeningFloat, scale);

  if (input.previousDesignatedSession) {
    return {
      source: "PREVIOUS_DESIGNATED_FLOAT",
      suggestedOpeningFloat: roundMoney(input.previousDesignatedSession.designatedNextFloat, scale),
      previousSessionId: input.previousDesignatedSession.id,
      previousSessionNumber: input.previousDesignatedSession.sessionNumber,
      drawerDefaultOpeningFloat: drawerDefault,
      requiresOverrideApproval: true,
    };
  }

  if (compareDecimal(drawerDefault, "0") > 0) {
    return {
      source: "DRAWER_DEFAULT",
      suggestedOpeningFloat: drawerDefault,
      previousSessionId: null,
      previousSessionNumber: null,
      drawerDefaultOpeningFloat: drawerDefault,
      requiresOverrideApproval: true,
    };
  }

  return {
    source: "NONE",
    suggestedOpeningFloat: drawerDefault,
    previousSessionId: null,
    previousSessionNumber: null,
    drawerDefaultOpeningFloat: drawerDefault,
    requiresOverrideApproval: false,
  };
}
