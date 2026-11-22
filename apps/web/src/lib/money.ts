import { roundMoney } from "@retail-erp/shared-utils";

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
