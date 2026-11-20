import { roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

/**
 * Validates and normalizes a positive expense amount respecting the tenant currency scale
 * while storing exact NUMERIC(18, 4) precision in PostgreSQL.
 */
export function normalizeExpenseAmount(rawAmount: string, currencyScale: number): string {
  try {
    const dec = toDecimal(rawAmount);
    if (dec.lte(0)) {
      throw new ValidationDomainError(
        "Expense amount must be strictly greater than zero.",
        "INVALID_EXPENSE_AMOUNT",
      );
    }
    if (dec.decimalPlaces() > currencyScale) {
      throw new ValidationDomainError(
        `Expense amount cannot exceed ${currencyScale} decimal place(s) for tenant currency.`,
        "INVALID_EXPENSE_AMOUNT_SCALE",
      );
    }
    return roundMoney(dec, 4);
  } catch (error) {
    if (error instanceof ValidationDomainError) {
      throw error;
    }
    throw new ValidationDomainError(
      "Expense amount must be a valid positive decimal string.",
      "INVALID_EXPENSE_AMOUNT",
    );
  }
}

export function validateExpenseIncurredAt(incurredAt: Date): Date {
  if (!(incurredAt instanceof Date) || Number.isNaN(incurredAt.getTime())) {
    throw new ValidationDomainError("Valid incurredAt timestamp is required.", "INVALID_DATE");
  }
  return incurredAt;
}

export function normalizeExpenseVoidReason(reason: string): string {
  const trimmed = reason.trim();
  if (trimmed.length < 3 || trimmed.length > 500) {
    throw new ValidationDomainError(
      "Expense void reason must be between 3 and 500 characters.",
      "INVALID_VOID_REASON",
    );
  }
  return trimmed;
}
