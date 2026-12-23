import { compareDecimal, roundMoney, subtractMoney, toDecimal } from "@retail-erp/shared-utils";

export interface DerivedDueDateInput {
  readonly invoiceDateIso: string;
  readonly creditTermDays: number | null | undefined;
  readonly supplierDefaultDays: number;
}

export function computeDerivedDueDate(
  invoiceDateIso: string,
  creditTermDays: number | null | undefined,
  supplierDefaultDays: number,
): string | null {
  const effectiveDays = creditTermDays ?? supplierDefaultDays;
  if (!Number.isInteger(effectiveDays) || effectiveDays < 0) {
    return null;
  }

  const trimmed = invoiceDateIso.trim();
  if (!trimmed) {
    return null;
  }

  const normalizedIso = /^\d{4}-\d{2}-\d{2}$/.test(trimmed) ? `${trimmed}T00:00:00.000Z` : trimmed;
  const parsedMs = Date.parse(normalizedIso);
  if (!Number.isFinite(parsedMs)) {
    return null;
  }

  const dueDate = new Date(parsedMs + effectiveDays * 86_400_000);
  return dueDate.toISOString().slice(0, 10);
}

export interface OpenAllocationCandidate {
  readonly id: string;
  readonly invoiceNumber: string | null;
  readonly dueDate: string | null;
  readonly issuedAt?: string;
  readonly outstandingAmount: string;
}

export interface PlannedAllocationPreview {
  readonly id: string;
  readonly invoiceNumber: string | null;
  readonly amount: string;
}

export interface OldestFirstAllocationPreviewResult {
  readonly allocations: readonly PlannedAllocationPreview[];
  readonly unallocatedAmount: string;
}

export function previewOldestFirstAllocations(
  paymentAmount: string,
  openInvoices: readonly OpenAllocationCandidate[],
  scale = 2,
): OldestFirstAllocationPreviewResult {
  const zero = roundMoney("0", scale);
  const trimmedAmount = paymentAmount.trim();
  if (!trimmedAmount) {
    return { allocations: [], unallocatedAmount: zero };
  }

  try {
    if (compareDecimal(trimmedAmount, "0") <= 0) {
      return { allocations: [], unallocatedAmount: zero };
    }
  } catch {
    return { allocations: [], unallocatedAmount: zero };
  }

  let remaining = roundMoney(toDecimal(trimmedAmount), scale);
  const sorted = [...openInvoices].sort((a, b) => {
    const aHasDue = Boolean(a.dueDate);
    const bHasDue = Boolean(b.dueDate);
    if (aHasDue && bHasDue) {
      const dueCmp = a.dueDate!.localeCompare(b.dueDate!);
      if (dueCmp !== 0) {
        return dueCmp;
      }
    } else if (aHasDue !== bHasDue) {
      return aHasDue ? -1 : 1;
    }

    if (a.issuedAt && b.issuedAt) {
      const issuedCmp = a.issuedAt.localeCompare(b.issuedAt);
      if (issuedCmp !== 0) {
        return issuedCmp;
      }
    }

    return a.id.localeCompare(b.id);
  });

  const allocations: PlannedAllocationPreview[] = [];

  for (const inv of sorted) {
    if (compareDecimal(remaining, "0") <= 0) {
      break;
    }

    let openAmt: string;
    try {
      openAmt = roundMoney(toDecimal(inv.outstandingAmount), scale);
    } catch {
      continue;
    }
    if (compareDecimal(openAmt, "0") <= 0) {
      continue;
    }

    const allocated = compareDecimal(remaining, openAmt) <= 0 ? remaining : openAmt;
    if (compareDecimal(allocated, "0") > 0) {
      allocations.push({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        amount: allocated,
      });
      remaining = subtractMoney(remaining, allocated, scale);
    }
  }

  return {
    allocations,
    unallocatedAmount: compareDecimal(remaining, "0") > 0 ? remaining : zero,
  };
}

export interface CreditLimitExceededDetails {
  readonly projectedTotalAr: string;
  readonly creditLimit: string;
  readonly message: string;
}

export function extractCreditLimitExceededDetails(
  error: unknown,
): CreditLimitExceededDetails | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const candidate = error as {
    readonly code?: unknown;
    readonly message?: unknown;
    readonly details?: unknown;
  };

  if (candidate.code !== "CREDIT_LIMIT_EXCEEDED" || !Array.isArray(candidate.details)) {
    return null;
  }

  let projectedTotalAr: string | null = null;
  let creditLimit: string | null = null;

  for (const item of candidate.details) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const detail = item as { readonly field?: unknown; readonly message?: unknown };
    if (detail.field === "projectedTotalAr" && typeof detail.message === "string") {
      projectedTotalAr = detail.message;
    } else if (detail.field === "creditLimit" && typeof detail.message === "string") {
      creditLimit = detail.message;
    }
  }

  if (!projectedTotalAr || !creditLimit) {
    return null;
  }

  const message =
    typeof candidate.message === "string" && candidate.message.trim().length > 0
      ? candidate.message
      : `Projected AR (${projectedTotalAr}) exceeds credit limit (${creditLimit}).`;

  return {
    projectedTotalAr,
    creditLimit,
    message,
  };
}

export interface ThreeWayMatchOverrideDetails {
  readonly scope: string;
  readonly receivedValue: string;
  readonly projectedInvoicedTotal: string;
  readonly varianceAmount: string;
  readonly totalAmount: string;
  readonly message: string;
}

export function extractThreeWayMatchOverrideDetails(
  error: unknown,
): ThreeWayMatchOverrideDetails | null {
  if (typeof error !== "object" || error === null) {
    return null;
  }

  const candidate = error as {
    readonly code?: unknown;
    readonly message?: unknown;
    readonly details?: unknown;
  };

  if (candidate.code !== "THREE_WAY_MATCH_VARIANCE_EXCEEDED" || !Array.isArray(candidate.details)) {
    return null;
  }

  let scope = "PURCHASE";
  let receivedValue: string | null = null;
  let projectedInvoicedTotal: string | null = null;
  let varianceAmount: string | null = null;
  let totalAmount: string | null = null;

  for (const item of candidate.details) {
    if (typeof item !== "object" || item === null) {
      continue;
    }
    const detail = item as { readonly field?: unknown; readonly message?: unknown };
    if (typeof detail.message !== "string") {
      continue;
    }
    if (detail.field === "scope") {
      scope = detail.message;
    } else if (detail.field === "receivedValue") {
      receivedValue = detail.message;
    } else if (detail.field === "projectedInvoicedTotal") {
      projectedInvoicedTotal = detail.message;
    } else if (detail.field === "varianceAmount") {
      varianceAmount = detail.message;
    } else if (detail.field === "totalAmount") {
      totalAmount = detail.message;
    }
  }

  if (!receivedValue || !projectedInvoicedTotal || !varianceAmount || !totalAmount) {
    return null;
  }

  const message =
    typeof candidate.message === "string" && candidate.message.trim().length > 0
      ? candidate.message
      : `Supplier invoice variance (${varianceAmount}) exceeds Three-Way Match tolerance.`;

  return {
    scope,
    receivedValue,
    projectedInvoicedTotal,
    varianceAmount,
    totalAmount,
    message,
  };
}
