import {
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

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
      requiresOverrideApproval: false,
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
