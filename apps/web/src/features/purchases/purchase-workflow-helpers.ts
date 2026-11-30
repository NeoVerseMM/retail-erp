import {
  compareDecimal,
  QUANTITY_SCALE,
  roundMoney,
  subtractMoney,
  sumMoney,
} from "@retail-erp/shared-utils";

export interface PurchaseLineProgressInput {
  readonly id: string;
  readonly orderedQuantity: string;
  readonly receivedQuantity: string;
}

export interface PurchaseWorkflowInvoiceInput {
  readonly status: string;
  readonly totalAmount: string;
  readonly outstandingAmount: string;
}

export interface PurchaseWorkflowInput {
  readonly status: "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  readonly approvedAt: string | null | undefined;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly outstandingAmount: string;
  readonly goodsReceiptsCount: number;
  readonly items: readonly PurchaseLineProgressInput[];
  readonly supplierInvoices: readonly PurchaseWorkflowInvoiceInput[];
}

export type WorkflowStepStatus = "done" | "current" | "upcoming" | "cancelled";

export type PurchaseNextActionKind =
  | "APPROVE_PO"
  | "RECEIVE_GOODS"
  | "RECEIVE_REMAINING"
  | "RECORD_BILL_OR_PAY"
  | "PAY_SUPPLIER"
  | "COMPLETED"
  | "CANCELLED";

export interface PurchaseWorkflowSummary {
  readonly poStep: WorkflowStepStatus;
  readonly grnStep: WorkflowStepStatus;
  readonly billStep: WorkflowStepStatus;
  readonly payStep: WorkflowStepStatus;
  readonly nextAction: PurchaseNextActionKind;
  readonly totalItemsCount: number;
  readonly fullyReceivedItemsCount: number;
  readonly nonVoidedBilledTotal: string;
  readonly unbilledAmount: string;
}

export function computeRemainingLineQuantity(
  orderedQuantity: string,
  receivedQuantity: string,
): string {
  try {
    if (compareDecimal(orderedQuantity, receivedQuantity) <= 0) {
      return "0";
    }
    return subtractMoney(orderedQuantity, receivedQuantity, QUANTITY_SCALE);
  } catch {
    return "0";
  }
}

export function computeGrnItemsTotal(
  items: ReadonlyArray<{ readonly lineTotal: string }>,
  currencyScale: number,
): string {
  if (items.length === 0) {
    return roundMoney("0", currencyScale);
  }
  return sumMoney(
    items.map((item) => item.lineTotal),
    currencyScale,
  );
}

export function derivePurchaseWorkflowState(
  input: PurchaseWorkflowInput,
  currencyScale: number,
): PurchaseWorkflowSummary {
  const activeInvoices = input.supplierInvoices.filter((inv) => inv.status !== "VOIDED");
  const nonVoidedBilledTotal = sumMoney(
    activeInvoices.map((inv) => inv.totalAmount),
    currencyScale,
  );
  const rawUnbilled = subtractMoney(input.totalAmount, nonVoidedBilledTotal, currencyScale);
  const unbilledAmount =
    compareDecimal(rawUnbilled, "0") > 0 ? rawUnbilled : roundMoney("0", currencyScale);

  const totalItemsCount = input.items.length;
  const fullyReceivedItemsCount = input.items.filter(
    (item) => compareDecimal(item.orderedQuantity, item.receivedQuantity) <= 0,
  ).length;

  const hasOutstandingAp = compareDecimal(input.outstandingAmount, "0") > 0;
  const isApproved = Boolean(input.approvedAt);

  if (input.status === "CANCELLED") {
    return {
      poStep: "cancelled",
      grnStep: "cancelled",
      billStep: "cancelled",
      payStep: "cancelled",
      nextAction: "CANCELLED",
      totalItemsCount,
      fullyReceivedItemsCount,
      nonVoidedBilledTotal,
      unbilledAmount,
    };
  }

  if ((input.status === "DRAFT" || input.status === "PARTIALLY_RECEIVED") && !isApproved) {
    return {
      poStep: "current",
      grnStep: "upcoming",
      billStep: "upcoming",
      payStep: "upcoming",
      nextAction: "APPROVE_PO",
      totalItemsCount,
      fullyReceivedItemsCount,
      nonVoidedBilledTotal,
      unbilledAmount,
    };
  }

  const poStep: WorkflowStepStatus = "done";
  const grnStep: WorkflowStepStatus = input.status === "RECEIVED" ? "done" : "current";
  const billStep: WorkflowStepStatus =
    activeInvoices.length > 0 && compareDecimal(unbilledAmount, "0") === 0
      ? "done"
      : input.status === "RECEIVED" && activeInvoices.length === 0 && hasOutstandingAp
        ? "current"
        : activeInvoices.length > 0
          ? "done"
          : "upcoming";
  const payStep: WorkflowStepStatus = !hasOutstandingAp
    ? "done"
    : input.status === "RECEIVED"
      ? "current"
      : "upcoming";

  let nextAction: PurchaseNextActionKind;
  if (input.status === "DRAFT") {
    nextAction = "RECEIVE_GOODS";
  } else if (input.status === "PARTIALLY_RECEIVED") {
    nextAction = "RECEIVE_REMAINING";
  } else if (!hasOutstandingAp) {
    nextAction = "COMPLETED";
  } else if (activeInvoices.length === 0) {
    nextAction = "RECORD_BILL_OR_PAY";
  } else {
    nextAction = "PAY_SUPPLIER";
  }

  return {
    poStep,
    grnStep,
    billStep,
    payStep,
    nextAction,
    totalItemsCount,
    fullyReceivedItemsCount,
    nonVoidedBilledTotal,
    unbilledAmount,
  };
}

export type ReceivePlanMode = "FULL" | "PARTIAL" | "INVALID" | "ALREADY_RECEIVED";

export interface ReceivePlanPreview {
  readonly mode: ReceivePlanMode;
  readonly linesReceivingCount: number;
  readonly remainingLinesCount: number;
}

/**
 * Predicts whether the current Stage 1 receive inputs will perform a Full Receive
 * (completing the PO) or a Partial Receive (keeping remaining qty open for later GRNs).
 */
export function classifyReceiveInputs(
  items: readonly PurchaseLineProgressInput[],
  receiveInputs: Readonly<Record<string, string>>,
): ReceivePlanPreview {
  const openItems = items.filter(
    (item) => compareDecimal(item.orderedQuantity, item.receivedQuantity) > 0,
  );
  if (openItems.length === 0) {
    return { mode: "ALREADY_RECEIVED", linesReceivingCount: 0, remainingLinesCount: 0 };
  }

  const explicitEntries = openItems
    .map((item) => ({
      item,
      raw: receiveInputs[item.id]?.trim() ?? "",
      remaining: computeRemainingLineQuantity(item.orderedQuantity, item.receivedQuantity),
    }))
    .filter((entry) => entry.raw.length > 0);

  // Leaving all receive inputs blank tells the backend to receive 100% of remaining stock.
  if (explicitEntries.length === 0) {
    return {
      mode: "FULL",
      linesReceivingCount: openItems.length,
      remainingLinesCount: openItems.length,
    };
  }

  for (const entry of explicitEntries) {
    try {
      if (compareDecimal(entry.raw, "0") <= 0 || compareDecimal(entry.raw, entry.remaining) > 0) {
        return {
          mode: "INVALID",
          linesReceivingCount: explicitEntries.length,
          remainingLinesCount: openItems.length,
        };
      }
    } catch {
      return {
        mode: "INVALID",
        linesReceivingCount: explicitEntries.length,
        remainingLinesCount: openItems.length,
      };
    }
  }

  const coversAllOpenLines = explicitEntries.length === openItems.length;
  const allEqualRemaining =
    coversAllOpenLines &&
    explicitEntries.every((entry) => compareDecimal(entry.raw, entry.remaining) === 0);

  return {
    mode: allEqualRemaining ? "FULL" : "PARTIAL",
    linesReceivingCount: explicitEntries.length,
    remainingLinesCount: openItems.length,
  };
}
