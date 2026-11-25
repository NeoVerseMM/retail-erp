import { roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

/**
 * Validates and normalizes a positive expense amount respecting the tenant currency scale
 * while storing exact NUMERIC(18, 2) precision in PostgreSQL.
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
    const effectiveScale = Math.min(currencyScale, 2);
    if (dec.decimalPlaces() > effectiveScale) {
      throw new ValidationDomainError(
        `Expense amount cannot exceed ${effectiveScale} decimal place(s) for tenant currency.`,
        "INVALID_EXPENSE_AMOUNT_SCALE",
      );
    }
    return roundMoney(dec, 2);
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

/**
 * Parses a strict YYYY-MM-DD calendar date into UTC day start/end boundaries,
 * rejecting calendar-overflow or invalid dates (e.g. 2026-02-30, 2026-99-99) with 422.
 */
export function parseStrictExpenseCalendarDate(
  raw: string,
  boundary: "start" | "end",
  fieldName: string,
): Date {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(raw)) {
    throw new ValidationDomainError(`${fieldName} must be in YYYY-MM-DD format.`, "INVALID_DATE");
  }
  const iso = boundary === "start" ? `${raw}T00:00:00.000Z` : `${raw}T23:59:59.999Z`;
  const parsed = new Date(iso);
  if (Number.isNaN(parsed.getTime()) || parsed.toISOString().slice(0, 10) !== raw) {
    throw new ValidationDomainError(`${fieldName} is not a valid calendar date.`, "INVALID_DATE");
  }
  return parsed;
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
