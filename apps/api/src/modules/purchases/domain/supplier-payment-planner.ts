import {
  addMoney,
  compareDecimal,
  roundMoney,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { LockedPurchaseState } from "./purchase-calculator.js";

export interface LockedSupplierInvoiceForPayment {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly supplierId: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly invoiceNumber: string;
  readonly supplierReferenceNo: string | null;
  readonly status: "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOIDED";
  readonly invoiceDate: Date;
  readonly dueDate: Date | null;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
}

export interface RequestedSupplierInvoiceAllocation {
  readonly supplierInvoiceId: string;
  readonly amount: string;
}

export interface PlannedSupplierInvoiceUpdate {
  readonly supplierInvoiceId: string;
  readonly purchaseId: string;
  readonly allocatedAmount: string;
  readonly nextPaidAmount: string;
  readonly nextOutstandingAmount: string;
  readonly nextStatus: "PARTIALLY_PAID" | "PAID";
}

export interface PlannedPurchaseBalanceUpdate {
  readonly purchaseId: string;
  readonly totalAllocatedAmount: string;
  readonly nextPaidAmount: string;
  readonly nextOutstandingAmount: string;
}

export interface ComputedMultiInvoiceSupplierPaymentPlan {
  readonly normalizedTotalAmount: string;
  readonly invoiceUpdates: readonly PlannedSupplierInvoiceUpdate[];
  readonly purchaseUpdates: readonly PlannedPurchaseBalanceUpdate[];
}

function parsePositiveMoney(raw: string, fieldName: string, currencyScale = 2): string {
  let dec: ReturnType<typeof toDecimal>;
  try {
    dec = toDecimal(raw);
    if (!dec.isFinite()) {
      throw new Error("non-finite");
    }
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal string.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
  const scale = currencyScale === 0 ? 0 : 2;
  const rounded = toDecimal(roundMoney(dec, scale));
  if (rounded.lte(0) || !dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} must be a positive decimal with up to ${scale} fractional digits.`,
      "INVALID_PAYMENT_AMOUNT",
    );
  }
  return rounded.toFixed(2);
}

/**
 * Sorts open supplier invoices oldest-due-first (falling back to invoiceDate, then id)
 * so AP payments always clear earliest obligations first.
 */
export function sortSupplierInvoicesOldestFirst<
  T extends Pick<LockedSupplierInvoiceForPayment, "id" | "invoiceDate" | "dueDate">,
>(invoices: readonly T[]): T[] {
  return [...invoices].sort((a, b) => {
    const aDue = (a.dueDate ?? a.invoiceDate).getTime();
    const bDue = (b.dueDate ?? b.invoiceDate).getTime();
    if (aDue !== bDue) {
      return aDue - bDue;
    }
    const aInv = a.invoiceDate.getTime();
    const bInv = b.invoiceDate.getTime();
    if (aInv !== bInv) {
      return aInv - bInv;
    }
    return a.id.localeCompare(b.id);
  });
}

export function planMultiInvoiceSupplierPayment(input: {
  readonly amount: string;
  readonly supplierId: string;
  readonly autoAllocate: boolean;
  readonly allocations: readonly RequestedSupplierInvoiceAllocation[];
  readonly lockedInvoicesById: ReadonlyMap<string, LockedSupplierInvoiceForPayment>;
  readonly candidateOpenInvoicesSorted: readonly LockedSupplierInvoiceForPayment[];
  readonly lockedPurchasesById: ReadonlyMap<
    string,
    Pick<
      LockedPurchaseState,
      "id" | "status" | "totalAmount" | "paidAmount" | "creditedAmount" | "outstandingAmount"
    >
  >;
  readonly currencyScale?: number;
}): ComputedMultiInvoiceSupplierPaymentPlan {
  const currencyScale = input.currencyScale ?? 2;
  const normalizedTotalAmount = parsePositiveMoney(input.amount, "amount", currencyScale);

  if (input.autoAllocate && input.allocations.length > 0) {
    throw new ValidationDomainError(
      "Cannot provide both autoAllocate=true and explicit supplier invoice allocations.",
      "CONFLICTING_ALLOCATION_MODE",
    );
  }

  if (!input.autoAllocate && input.allocations.length === 0) {
    throw new ValidationDomainError(
      "Provide explicit supplier invoice allocations or set autoAllocate=true.",
      "EMPTY_ALLOCATIONS",
    );
  }

  const targetAllocations: Array<{
    readonly invoice: LockedSupplierInvoiceForPayment;
    readonly allocatedAmount: string;
  }> = [];

  if (input.autoAllocate) {
    let remaining = toDecimal(normalizedTotalAmount);
    for (const inv of sortSupplierInvoicesOldestFirst(input.candidateOpenInvoicesSorted)) {
      if (remaining.lte(0)) {
        break;
      }
      if (inv.supplierId !== input.supplierId) {
        continue;
      }
      if (inv.status !== "OPEN" && inv.status !== "PARTIALLY_PAID") {
        continue;
      }
      const invOutstanding = toDecimal(inv.outstandingAmount);
      if (invOutstanding.lte(0)) {
        continue;
      }
      const slice = remaining.gte(invOutstanding) ? invOutstanding : remaining;
      const sliceStr = slice.toFixed(2);
      targetAllocations.push({ invoice: inv, allocatedAmount: sliceStr });
      remaining = toDecimal(subtractMoney(remaining, sliceStr, 2));
    }

    if (remaining.gt(0) || targetAllocations.length === 0) {
      throw new ValidationDomainError(
        `Payment amount (${normalizedTotalAmount}) exceeds supplier open invoice balances in accessible branches.`,
        "PAYMENT_EXCEEDS_OPEN_INVOICES",
      );
    }
  } else {
    const seenIds = new Set<string>();
    for (let idx = 0; idx < input.allocations.length; idx += 1) {
      const req = input.allocations[idx];
      if (!req) continue;

      if (seenIds.has(req.supplierInvoiceId)) {
        throw new ValidationDomainError(
          `Duplicate supplierInvoiceId "${req.supplierInvoiceId}" in payment allocations.`,
          "DUPLICATE_ALLOCATION_INVOICE",
        );
      }
      seenIds.add(req.supplierInvoiceId);

      const inv = input.lockedInvoicesById.get(req.supplierInvoiceId);
      if (!inv) {
        throw new ValidationDomainError(
          `Supplier invoice "${req.supplierInvoiceId}" not found.`,
          "SUPPLIER_INVOICE_NOT_FOUND",
        );
      }
      if (inv.supplierId !== input.supplierId) {
        throw new ValidationDomainError(
          `Supplier invoice "${inv.id}" does not belong to supplier "${input.supplierId}".`,
          "SUPPLIER_INVOICE_MISMATCH",
        );
      }
      if (inv.status === "VOIDED") {
        throw new ConflictDomainError(
          `Supplier invoice "${inv.invoiceNumber}" is voided.`,
          "SUPPLIER_INVOICE_VOIDED",
        );
      }
      if (inv.status === "PAID") {
        throw new ConflictDomainError(
          `Supplier invoice "${inv.invoiceNumber}" has already been paid in full.`,
          "SUPPLIER_INVOICE_ALREADY_PAID",
        );
      }

      const sliceAmount = parsePositiveMoney(
        req.amount,
        `allocations[${idx}].amount`,
        currencyScale,
      );
      if (compareDecimal(sliceAmount, inv.outstandingAmount) > 0) {
        throw new ValidationDomainError(
          `Allocation amount (${sliceAmount}) exceeds outstanding balance (${inv.outstandingAmount}) on supplier invoice "${inv.invoiceNumber}".`,
          "PAYMENT_EXCEEDS_INVOICE_OUTSTANDING",
        );
      }

      targetAllocations.push({ invoice: inv, allocatedAmount: sliceAmount });
    }

    const totalAllocated = sumMoney(
      targetAllocations.map((entry) => entry.allocatedAmount),
      2,
    );
    if (compareDecimal(totalAllocated, normalizedTotalAmount) !== 0) {
      throw new ValidationDomainError(
        `Sum of supplier invoice allocations (${totalAllocated}) must equal totalAmount (${normalizedTotalAmount}).`,
        "ALLOCATIONS_TOTAL_MISMATCH",
      );
    }
  }

  const invoiceUpdates: PlannedSupplierInvoiceUpdate[] = targetAllocations
    .map(({ invoice, allocatedAmount }) => {
      const nextPaidAmount = addMoney(invoice.paidAmount, allocatedAmount, 2);
      const nextOutstandingAmount = subtractMoney(
        subtractMoney(invoice.totalAmount, nextPaidAmount, 2),
        invoice.creditedAmount,
        2,
      );
      if (compareDecimal(nextOutstandingAmount, "0") < 0) {
        throw new ValidationDomainError(
          `Allocation on invoice "${invoice.invoiceNumber}" produces negative outstanding balance.`,
          "PAYMENT_EXCEEDS_INVOICE_OUTSTANDING",
        );
      }
      return {
        supplierInvoiceId: invoice.id,
        purchaseId: invoice.purchaseId,
        allocatedAmount,
        nextPaidAmount,
        nextOutstandingAmount,
        nextStatus: (compareDecimal(nextOutstandingAmount, "0") === 0
          ? "PAID"
          : "PARTIALLY_PAID") as "PAID" | "PARTIALLY_PAID",
      };
    })
    .sort((a, b) => a.supplierInvoiceId.localeCompare(b.supplierInvoiceId));

  // Aggregate allocations per parent PO because multiple invoices can belong to one PO
  const allocatedByPurchaseId = new Map<string, string>();
  for (const update of invoiceUpdates) {
    const prev = allocatedByPurchaseId.get(update.purchaseId) ?? "0.00";
    allocatedByPurchaseId.set(update.purchaseId, addMoney(prev, update.allocatedAmount, 2));
  }

  const purchaseUpdates: PlannedPurchaseBalanceUpdate[] = [...allocatedByPurchaseId.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([purchaseId, totalAllocatedAmount]) => {
      const purchase = input.lockedPurchasesById.get(purchaseId);
      if (!purchase) {
        throw new ValidationDomainError(
          `Parent purchase order "${purchaseId}" not found.`,
          "PURCHASE_NOT_FOUND",
        );
      }
      if (purchase.status === "CANCELLED") {
        throw new ConflictDomainError(
          "Cannot record payment against a cancelled purchase order.",
          "PURCHASE_CANCELLED",
        );
      }
      if (compareDecimal(totalAllocatedAmount, purchase.outstandingAmount) > 0) {
        throw new ValidationDomainError(
          `Allocated amount (${totalAllocatedAmount}) exceeds purchase outstanding balance (${purchase.outstandingAmount}).`,
          "PAYMENT_EXCEEDS_OUTSTANDING",
        );
      }
      const nextPaidAmount = addMoney(purchase.paidAmount, totalAllocatedAmount, 2);
      const credited = purchase.creditedAmount ?? "0.00";
      const nextOutstandingAmount = subtractMoney(
        subtractMoney(purchase.totalAmount, nextPaidAmount, 2),
        credited,
        2,
      );
      return {
        purchaseId,
        totalAllocatedAmount,
        nextPaidAmount,
        nextOutstandingAmount,
      };
    });

  return {
    normalizedTotalAmount,
    invoiceUpdates,
    purchaseUpdates,
  };
}
