import { createHash } from "node:crypto";
import {
  type DecimalInput,
  addMoney,
  compareDecimal,
  roundMoney,
  roundQuantity,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";

export type ReturnSettlementTypeValue = "CASH_REFUND" | "CREDIT_NOTE";

export function computeSalesReturnItemsHash(
  items: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>,
): string {
  const canonical = [...items]
    .map((item) => ({
      invoiceItemId: item.invoiceItemId,
      quantity: toDecimal(item.quantity).toFixed(1),
    }))
    .sort((a, b) => a.invoiceItemId.localeCompare(b.invoiceItemId));
  return createHash("sha256").update(JSON.stringify(canonical), "utf8").digest("hex");
}

type ExactDecimal = ReturnType<typeof toDecimal>;

function parseFiniteDecimal(raw: DecimalInput, fieldName: string): ExactDecimal {
  try {
    const dec = toDecimal(raw);
    if (!dec.isFinite()) {
      throw new Error("non-finite");
    }
    return dec;
  } catch {
    throw new ValidationDomainError(
      `${fieldName} must be a valid decimal number.`,
      "INVALID_DECIMAL_VALUE",
    );
  }
}

function parsePositiveReturnQuantity(
  raw: DecimalInput,
  allowsDecimal: boolean,
  fieldName: string,
): ExactDecimal {
  const dec = parseFiniteDecimal(raw, fieldName);
  const rounded = toDecimal(roundQuantity(dec, 1));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than 1 fractional digit.`,
      "INVALID_QUANTITY_PRECISION",
    );
  }
  if (rounded.lte(0)) {
    throw new ValidationDomainError(
      `${fieldName} must be greater than zero.`,
      "POSITIVE_QUANTITY_REQUIRED",
    );
  }
  if (!allowsDecimal && !rounded.isInteger()) {
    throw new ValidationDomainError(
      "This measurement unit does not allow fractional quantities.",
      "DECIMAL_QUANTITY_NOT_ALLOWED",
    );
  }
  return rounded;
}

function minMoney(left: string, right: string): string {
  return compareDecimal(left, right) <= 0 ? left : right;
}

export interface ReturnableInvoiceItemSnapshot {
  readonly id: string;
  readonly productId: string | null;
  readonly unitId: string;
  readonly unitAllowsDecimal: boolean;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly actualUnitPrice: string;
  readonly discountAmount: string;
  readonly taxAmount: string;
  readonly lineTotal: string;
  readonly alreadyReturnedQuantity: string;
  readonly alreadyReturnedBaseQuantity: string;
  readonly alreadyReturnedDiscount: string;
  readonly alreadyReturnedTax: string;
  readonly alreadyReturnedLineTotal: string;
}

export interface ReturnableInvoiceSnapshot {
  readonly id: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly customerIsWalkIn: boolean;
  readonly sourceType?: "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
  readonly status: "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
  readonly items: readonly ReturnableInvoiceItemSnapshot[];
}

export interface ComputedReturnLine {
  readonly invoiceItemId: string;
  readonly productId: string | null;
  readonly unitId: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitPrice: string;
  readonly discountRefundAmount: string;
  readonly taxRefundAmount: string;
  readonly lineTotal: string;
}

export interface ComputedSalesReturnPlan {
  readonly lines: readonly ComputedReturnLine[];
  readonly restockInstructions: ReadonlyArray<{
    readonly productId: string;
    readonly baseQuantity: string;
  }>;
  readonly totalRefundAmount: string;
  readonly arCreditApplied: string;
  readonly netSettlementAmount: string;
  readonly nextReturnedTotal: string;
  readonly nextCreditedTotal: string;
  readonly nextOutstandingAmount: string;
}

export function calculateSalesReturn(input: {
  readonly invoice: ReturnableInvoiceSnapshot;
  readonly requestedItems: ReadonlyArray<{
    readonly invoiceItemId: string;
    readonly quantity: string;
  }>;
  readonly settlementType: ReturnSettlementTypeValue;
}): ComputedSalesReturnPlan {
  const { invoice } = input;
  if (invoice.status !== "FINALIZED") {
    throw new ConflictDomainError(
      `Cannot process sales return for an invoice with status "${invoice.status}".`,
      "INVOICE_NOT_RETURNABLE",
    );
  }
  if (input.requestedItems.length === 0) {
    throw new ValidationDomainError(
      "A sales return must specify at least one invoice line item.",
      "EMPTY_RETURN_ITEMS",
    );
  }

  const itemById = new Map(invoice.items.map((item) => [item.id, item]));
  const seenItemIds = new Set<string>();
  const lines: ComputedReturnLine[] = [];

  for (let idx = 0; idx < input.requestedItems.length; idx += 1) {
    const req = input.requestedItems[idx];
    if (!req) continue;

    if (seenItemIds.has(req.invoiceItemId)) {
      throw new ValidationDomainError(
        `Duplicate invoiceItemId "${req.invoiceItemId}" in sales return request.`,
        "DUPLICATE_RETURN_ITEM",
      );
    }
    seenItemIds.add(req.invoiceItemId);

    const item = itemById.get(req.invoiceItemId);
    if (!item) {
      throw new ValidationDomainError(
        `Invoice item "${req.invoiceItemId}" does not belong to invoice "${invoice.id}".`,
        "INVOICE_ITEM_NOT_FOUND",
      );
    }

    const reqQty = parsePositiveReturnQuantity(
      req.quantity,
      item.unitAllowsDecimal,
      `items[${idx}].quantity`,
    );
    const remainingQtyStr = subtractMoney(item.quantity, item.alreadyReturnedQuantity, 1);
    if (compareDecimal(reqQty, remainingQtyStr) > 0) {
      throw new ValidationDomainError(
        `Return quantity (${reqQty.toFixed(1)}) exceeds remaining returnable quantity (${remainingQtyStr}) for item "${item.id}".`,
        "RETURN_QUANTITY_EXCEEDS_SOLD",
      );
    }

    const remainingBaseQty = subtractMoney(item.baseQuantity, item.alreadyReturnedBaseQuantity, 1);
    const remainingDiscount = subtractMoney(item.discountAmount, item.alreadyReturnedDiscount, 2);
    const remainingTax = subtractMoney(item.taxAmount, item.alreadyReturnedTax, 2);
    const remainingLineTotal = subtractMoney(item.lineTotal, item.alreadyReturnedLineTotal, 2);

    let baseQuantity: string;
    let discountRefundAmount: string;
    let taxRefundAmount: string;
    let lineTotal: string;

    if (reqQty.equals(toDecimal(remainingQtyStr))) {
      // Exact remainder completion guarantees cumulative 100% return equals original line total with zero rounding drift.
      baseQuantity = remainingBaseQty;
      discountRefundAmount = remainingDiscount;
      taxRefundAmount = remainingTax;
      lineTotal = remainingLineTotal;
    } else {
      baseQuantity = roundQuantity(reqQty.times(toDecimal(item.conversionFactor)), 1);
      const ratio = reqQty.div(toDecimal(item.quantity));
      discountRefundAmount = minMoney(
        roundMoney(toDecimal(item.discountAmount).times(ratio), 2),
        remainingDiscount,
      );
      taxRefundAmount = minMoney(
        roundMoney(toDecimal(item.taxAmount).times(ratio), 2),
        remainingTax,
      );
      const grossLine = roundMoney(reqQty.times(toDecimal(item.actualUnitPrice)), 2);
      const computedLine = addMoney(
        subtractMoney(grossLine, discountRefundAmount, 2),
        taxRefundAmount,
        2,
      );
      lineTotal = minMoney(computedLine, remainingLineTotal);
    }

    lines.push({
      invoiceItemId: item.id,
      productId: item.productId,
      unitId: item.unitId,
      quantity: reqQty.toFixed(1),
      conversionFactor: item.conversionFactor,
      baseQuantity,
      unitPrice: item.actualUnitPrice,
      discountRefundAmount,
      taxRefundAmount,
      lineTotal,
    });
  }

  const totalRefundAmount = sumMoney(
    lines.map((l) => l.lineTotal),
    2,
  );
  if (compareDecimal(totalRefundAmount, "0") <= 0) {
    throw new ValidationDomainError(
      "Total refund amount must be strictly positive.",
      "INVALID_REFUND_TOTAL",
    );
  }

  const maxRemainingReturnable = subtractMoney(invoice.grandTotal, invoice.returnedTotal, 2);
  if (compareDecimal(totalRefundAmount, maxRemainingReturnable) > 0) {
    throw new ValidationDomainError(
      `Total refund amount (${totalRefundAmount}) exceeds remaining invoice value (${maxRemainingReturnable}).`,
      "REFUND_EXCEEDS_INVOICE_TOTAL",
    );
  }

  const arCreditApplied =
    compareDecimal(totalRefundAmount, invoice.outstandingAmount) >= 0
      ? invoice.outstandingAmount
      : totalRefundAmount;
  const netSettlementAmount = subtractMoney(totalRefundAmount, arCreditApplied, 2);

  if (
    invoice.customerIsWalkIn &&
    input.settlementType === "CREDIT_NOTE" &&
    compareDecimal(netSettlementAmount, "0") > 0
  ) {
    throw new ValidationDomainError(
      "Walk-in customers must receive CASH_REFUND rather than store CREDIT_NOTE.",
      "WALK_IN_CREDIT_NOTE_NOT_ALLOWED",
    );
  }

  const restockByProduct = new Map<string, string>();
  for (const line of lines) {
    if (line.productId && compareDecimal(line.baseQuantity, "0") > 0) {
      const prev = restockByProduct.get(line.productId) ?? "0.0";
      restockByProduct.set(line.productId, addMoney(prev, line.baseQuantity, 1));
    }
  }
  const restockInstructions = [...restockByProduct.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([productId, baseQuantity]) => ({ productId, baseQuantity }));

  return {
    lines,
    restockInstructions,
    totalRefundAmount,
    arCreditApplied,
    netSettlementAmount,
    nextReturnedTotal: addMoney(invoice.returnedTotal, totalRefundAmount, 2),
    nextCreditedTotal: addMoney(invoice.creditedTotal, arCreditApplied, 2),
    nextOutstandingAmount: subtractMoney(invoice.outstandingAmount, arCreditApplied, 2),
  };
}
