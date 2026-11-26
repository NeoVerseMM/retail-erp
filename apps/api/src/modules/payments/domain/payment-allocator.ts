import {
  type DecimalInput,
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";

export type CustomerPaymentMethodValue =
  "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";

export type PaymentStatusValue = "POSTED" | "REVERSED";

export interface AllocationInvoiceSnapshot {
  readonly id: string;
  readonly customerId: string;
  readonly invoiceNumber?: string | null;
  readonly sourceType?: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
  readonly status: "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
}

export interface RequestedAllocationInput {
  readonly invoiceId: string;
  readonly amount: string;
}

export interface PlannedInvoiceAllocation {
  readonly invoiceId: string;
  readonly allocatedAmount: string;
  readonly nextPaidTotal: string;
  readonly nextOutstandingAmount: string;
}

export interface ComputedPaymentPlan {
  readonly normalizedAmount: string;
  readonly totalAllocated: string;
  readonly unallocatedAmount: string;
  readonly resolvedAllocations: readonly PlannedInvoiceAllocation[];
}

export interface AvailableCreditSnapshot {
  readonly id: string;
  readonly sourceType: "SALES_RETURN" | "OVERPAYMENT";
  readonly sourceId: string;
  readonly remainingAmount: string;
}

export interface PlannedCreditUsage {
  readonly creditId: string;
  readonly sourceType: "SALES_RETURN" | "OVERPAYMENT";
  readonly sourceId: string;
  readonly amountUsed: string;
  readonly nextRemainingAmount: string;
}

export function parsePositiveMoney(raw: DecimalInput, fieldName: string): string {
  let parsed: ReturnType<typeof toDecimal>;
  try {
    parsed = toDecimal(raw);
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal string.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
  const rounded = toDecimal(roundMoney(parsed, 2));
  if (rounded.lte(0) || !parsed.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} must be a positive decimal with up to 2 fractional digits.`,
      "INVALID_MONETARY_AMOUNT",
    );
  }
  return rounded.toFixed(2);
}

export function validatePaymentMethodSupported(
  paymentMethod: CustomerPaymentMethodValue,
  customerIsWalkIn?: boolean,
): void {
  if (paymentMethod === "LOYALTY" && customerIsWalkIn) {
    throw new ValidationDomainError(
      "Walk-in customers cannot pay using LOYALTY points.",
      "WALK_IN_LOYALTY_FORBIDDEN",
    );
  }
}

export function validatePaymentAllocationPlan(input: {
  readonly paymentMethod: CustomerPaymentMethodValue;
  readonly amount: string;
  readonly customerId: string;
  readonly customerIsWalkIn: boolean;
  readonly allocations: readonly RequestedAllocationInput[];
  readonly invoiceById: ReadonlyMap<string, AllocationInvoiceSnapshot>;
}): ComputedPaymentPlan {
  validatePaymentMethodSupported(input.paymentMethod, input.customerIsWalkIn);
  const normalizedAmount = parsePositiveMoney(input.amount, "amount");

  const seenInvoiceIds = new Set<string>();
  const resolvedAllocations: PlannedInvoiceAllocation[] = [];

  for (let idx = 0; idx < input.allocations.length; idx += 1) {
    const req = input.allocations[idx];
    if (!req) continue;

    if (seenInvoiceIds.has(req.invoiceId)) {
      throw new ValidationDomainError(
        `Duplicate invoiceId "${req.invoiceId}" in payment allocations.`,
        "DUPLICATE_ALLOCATION_INVOICE",
      );
    }
    seenInvoiceIds.add(req.invoiceId);

    const allocAmount = parsePositiveMoney(req.amount, `allocations[${idx}].amount`);
    const invoice = input.invoiceById.get(req.invoiceId);
    if (!invoice) {
      throw new ValidationDomainError(
        `Target invoice "${req.invoiceId}" not found.`,
        "INVOICE_NOT_FOUND",
      );
    }
    if (invoice.customerId !== input.customerId) {
      throw new ValidationDomainError(
        `Invoice "${invoice.id}" does not belong to customer "${input.customerId}".`,
        "ALLOCATION_CUSTOMER_MISMATCH",
      );
    }
    if (invoice.status !== "FINALIZED" && invoice.status !== "MIGRATED") {
      throw new ConflictDomainError(
        `Invoice "${invoice.id}" with status "${invoice.status}" cannot receive payments.`,
        "INVOICE_NOT_PAYABLE",
      );
    }
    if (compareDecimal(allocAmount, invoice.outstandingAmount) > 0) {
      throw new ValidationDomainError(
        `Allocation amount (${allocAmount}) exceeds outstanding balance (${invoice.outstandingAmount}) on invoice "${invoice.id}".`,
        "ALLOCATION_EXCEEDS_OUTSTANDING",
      );
    }

    const nextPaidTotal = addMoney(invoice.paidTotal, allocAmount, 2);
    const nextOutstandingAmount = subtractMoney(invoice.outstandingAmount, allocAmount, 2);
    resolvedAllocations.push({
      invoiceId: invoice.id,
      allocatedAmount: allocAmount,
      nextPaidTotal,
      nextOutstandingAmount,
    });
  }

  resolvedAllocations.sort((a, b) => a.invoiceId.localeCompare(b.invoiceId));

  const totalAllocated = sumMoney(
    resolvedAllocations.map((entry) => entry.allocatedAmount),
    2,
  );
  if (compareDecimal(totalAllocated, normalizedAmount) > 0) {
    throw new ValidationDomainError(
      `Sum of invoice allocations (${totalAllocated}) exceeds payment amount (${normalizedAmount}).`,
      "ALLOCATIONS_EXCEED_PAYMENT",
    );
  }

  const unallocatedAmount = subtractMoney(normalizedAmount, totalAllocated, 2);
  if (input.customerIsWalkIn && compareDecimal(unallocatedAmount, "0") > 0) {
    throw new ValidationDomainError(
      "Walk-in customers cannot carry unallocated payment overpayments or store credits.",
      "WALK_IN_OVERPAYMENT_NOT_ALLOWED",
    );
  }
  if (input.paymentMethod === "CREDIT_NOTE" && compareDecimal(unallocatedAmount, "0") > 0) {
    throw new ValidationDomainError(
      "CREDIT_NOTE payments must be fully allocated to open invoices and cannot leave unallocated credit.",
      "CREDIT_NOTE_OVERPAYMENT_NOT_ALLOWED",
    );
  }
  if (
    input.paymentMethod === "LOYALTY" &&
    (resolvedAllocations.length === 0 || compareDecimal(unallocatedAmount, "0") > 0)
  ) {
    throw new ValidationDomainError(
      "LOYALTY point redemptions must be fully allocated to specific open invoices.",
      "LOYALTY_REQUIRES_FULL_ALLOCATION",
    );
  }

  return {
    normalizedAmount,
    totalAllocated,
    unallocatedAmount,
    resolvedAllocations,
  };
}

export function planExistingPaymentAllocation(input: {
  readonly paymentStatus: PaymentStatusValue;
  readonly availableUnallocatedAmount: string;
  readonly linkedOverpaymentCreditRemaining?: string | null;
  readonly customerId: string;
  readonly allocations: readonly RequestedAllocationInput[];
  readonly invoiceById: ReadonlyMap<string, AllocationInvoiceSnapshot>;
}): {
  readonly totalAllocated: string;
  readonly nextUnallocatedAmount: string;
  readonly resolvedAllocations: readonly PlannedInvoiceAllocation[];
} {
  if (input.paymentStatus !== "POSTED") {
    throw new ConflictDomainError(
      "Cannot allocate funds from a reversed payment.",
      "PAYMENT_REVERSED",
    );
  }
  if (input.allocations.length === 0) {
    throw new ValidationDomainError(
      "At least one invoice allocation must be provided.",
      "EMPTY_ALLOCATIONS",
    );
  }
  if (compareDecimal(input.availableUnallocatedAmount, "0") <= 0) {
    throw new ValidationDomainError(
      "Payment has no remaining unallocated balance to allocate.",
      "PAYMENT_NO_UNALLOCATED_FUNDS",
    );
  }

  const plan = validatePaymentAllocationPlan({
    paymentMethod: "OTHER",
    amount: input.availableUnallocatedAmount,
    customerId: input.customerId,
    customerIsWalkIn: false,
    allocations: input.allocations,
    invoiceById: input.invoiceById,
  });

  if (
    input.linkedOverpaymentCreditRemaining !== undefined &&
    input.linkedOverpaymentCreditRemaining !== null &&
    compareDecimal(plan.totalAllocated, input.linkedOverpaymentCreditRemaining) > 0
  ) {
    throw new ConflictDomainError(
      "Available overpayment credit balance is insufficient because part of it was already applied as a credit note.",
      "OVERPAYMENT_CREDIT_ALREADY_SPENT",
    );
  }

  return {
    totalAllocated: plan.totalAllocated,
    nextUnallocatedAmount: plan.unallocatedAmount,
    resolvedAllocations: plan.resolvedAllocations,
  };
}

export function planCreditNoteConsumption(
  availableCredits: readonly AvailableCreditSnapshot[],
  requiredAmount: string,
): readonly PlannedCreditUsage[] {
  let remainingToCover = toDecimal(parsePositiveMoney(requiredAmount, "amount"));
  const usages: PlannedCreditUsage[] = [];

  for (const credit of availableCredits) {
    if (remainingToCover.lte(0)) {
      break;
    }
    const available = toDecimal(credit.remainingAmount);
    if (available.lte(0)) {
      continue;
    }
    const used = available.gte(remainingToCover) ? remainingToCover : available;
    const usedStr = roundMoney(used, 2);
    const nextRemainingAmount = subtractMoney(available, usedStr, 2);

    usages.push({
      creditId: credit.id,
      sourceType: credit.sourceType,
      sourceId: credit.sourceId,
      amountUsed: usedStr,
      nextRemainingAmount,
    });
    remainingToCover = toDecimal(subtractMoney(remainingToCover, usedStr, 2));
  }

  if (remainingToCover.gt(0)) {
    throw new ValidationDomainError(
      "Customer available credit balance is insufficient to cover this CREDIT_NOTE payment.",
      "INSUFFICIENT_CUSTOMER_CREDIT",
    );
  }

  return usages;
}
