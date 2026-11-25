import {
  compareDecimal,
  COST_INPUT_PATTERN,
  MONEY_INPUT_PATTERN,
  MONEY_SCALE,
  QUANTITY_INPUT_PATTERN,
  QUANTITY_SCALE,
  roundMoney,
  roundQuantity,
  subtractMoney,
  sumMoney,
  toDecimal,
  WAC_COST_SCALE,
} from "@retail-erp/shared-utils";

export const DEFAULT_MONEY_DISPLAY_SCALE = MONEY_SCALE;
export const DEFAULT_QUANTITY_DISPLAY_SCALE = QUANTITY_SCALE;
export const WAC_COST_DISPLAY_SCALE = WAC_COST_SCALE;

export function isValidMoneyInput(value: string): boolean {
  return MONEY_INPUT_PATTERN.test(value.trim());
}

export function isValidQuantityInput(value: string): boolean {
  return QUANTITY_INPUT_PATTERN.test(value.trim());
}

export function isValidCostInput(value: string): boolean {
  return COST_INPUT_PATTERN.test(value.trim());
}

/**
 * Formats decimal stock quantities with exact half-up rounding to the tenant's
 * configured quantity scale (0–4 decimals, default 1) across all units.
 */
export function formatQuantityDisplay(
  quantity: string,
  scale: number = DEFAULT_QUANTITY_DISPLAY_SCALE,
  unitCode?: string,
): string {
  const normalizedScale =
    Number.isInteger(scale) && scale >= 0 && scale <= 4 ? scale : DEFAULT_QUANTITY_DISPLAY_SCALE;
  try {
    const rounded = roundQuantity(quantity, normalizedScale).trim();
    return unitCode ? `${rounded} ${unitCode}` : rounded;
  } catch {
    return unitCode ? `${quantity} ${unitCode}` : quantity;
  }
}

/**
 * Formats decimal monetary strings using pure string integer grouping after
 * exact `roundMoney` scaling so 18-digit ledger amounts never lose precision.
 */
export function formatMoneyDisplay(amount: string, scale: number, currency: string): string {
  try {
    const rounded = roundMoney(amount, scale).trim();
    const isNegative = rounded.startsWith("-");
    const unsigned = isNegative ? rounded.slice(1) : rounded;
    const dotIndex = unsigned.indexOf(".");
    const integerPart = dotIndex >= 0 ? unsigned.slice(0, dotIndex) : unsigned;
    const decimalPart = dotIndex >= 0 ? unsigned.slice(dotIndex) : "";
    const groupedInteger = integerPart.replace(/\B(?=(\d{3})+(?!\d))/g, ",");
    const sign = isNegative ? "-" : "";
    return currency
      ? `${sign}${groupedInteger}${decimalPart} ${currency}`
      : `${sign}${groupedInteger}${decimalPart}`;
  } catch {
    return currency ? `${amount} ${currency}` : amount;
  }
}

export interface TenderSettlementSummary {
  readonly paidTotal: string;
  readonly changeDue: string | null;
  readonly balanceDue: string | null;
  readonly isSettledExact: boolean;
}

/**
 * Computes exact decimal Paid Total, Change Due, or Balance Due across split POS tenders.
 */
export function computeTenderSettlement(
  rawTenderAmounts: readonly string[],
  grandTotal: string | null | undefined,
  scale: number,
): TenderSettlementSummary {
  const validAmounts: string[] = [];
  for (const raw of rawTenderAmounts) {
    const trimmed = raw.trim();
    if (!trimmed) {
      continue;
    }
    try {
      const dec = toDecimal(trimmed);
      if (dec.gt(0)) {
        validAmounts.push(dec.toString());
      }
    } catch {
      // Ignore partial or non-numeric user input while editing.
    }
  }

  const paidTotal =
    validAmounts.length > 0 ? sumMoney(validAmounts, scale) : roundMoney("0", scale);

  if (!grandTotal) {
    return {
      paidTotal,
      changeDue: null,
      balanceDue: null,
      isSettledExact: false,
    };
  }

  const cmp = compareDecimal(paidTotal, grandTotal);
  if (cmp > 0) {
    return {
      paidTotal,
      changeDue: subtractMoney(paidTotal, grandTotal, scale),
      balanceDue: null,
      isSettledExact: false,
    };
  }
  if (cmp < 0) {
    return {
      paidTotal,
      changeDue: null,
      balanceDue: subtractMoney(grandTotal, paidTotal, scale),
      isSettledExact: false,
    };
  }
  return {
    paidTotal,
    changeDue: null,
    balanceDue: null,
    isSettledExact: true,
  };
}
