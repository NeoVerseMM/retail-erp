import {
  BASE_QUANTITY_SCALE,
  CONVERSION_FACTOR_SCALE,
  type DecimalInput,
  MONEY_SCALE,
  QUANTITY_SCALE,
  convertToExactBaseQuantity,
  divideMoney,
  formatBaseQuantity,
  roundBaseQuantity,
  roundConversionFactor,
  roundMoney,
  roundMoneyForCurrency,
  roundQuantity,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";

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

function parsePositiveQuantityForUnit(
  raw: DecimalInput,
  allowsDecimal: boolean,
  fieldName: string,
): ExactDecimal {
  const dec = parseFiniteDecimal(raw, fieldName);
  const rounded = toDecimal(roundQuantity(dec, QUANTITY_SCALE));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than ${QUANTITY_SCALE} fractional digits.`,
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

export interface DraftPurchaseLineInput {
  readonly productId: string;
  readonly unitId: string;
  readonly unitAllowsDecimal: boolean;
  readonly orderedQuantity: string;
  readonly conversionFactor: string;
  readonly unitCost: string;
  readonly taxAmount?: string;
}

export interface ComputedPurchaseLine {
  readonly productId: string;
  readonly unitId: string;
  readonly orderedQuantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitCost: string;
  readonly taxAmount: string;
  readonly lineSubtotal: string;
  readonly lineTotal: string;
}

export interface ComputedPurchaseDraft {
  readonly lines: readonly ComputedPurchaseLine[];
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly outstandingAmount: string;
}

export function calculatePurchaseDraft(
  items: readonly DraftPurchaseLineInput[],
  discountAmountInput?: string,
  currencyScale = MONEY_SCALE,
): ComputedPurchaseDraft {
  if (items.length === 0) {
    throw new ValidationDomainError(
      "A purchase order must contain at least one line item.",
      "EMPTY_PURCHASE_ITEMS",
    );
  }

  const lines: ComputedPurchaseLine[] = items.map((item, idx) => {
    const orderedQty = parsePositiveQuantityForUnit(
      item.orderedQuantity,
      item.unitAllowsDecimal,
      `items[${idx}].orderedQuantity`,
    );

    const rawFactor = parseFiniteDecimal(item.conversionFactor, `items[${idx}].conversionFactor`);
    const factor = toDecimal(roundConversionFactor(rawFactor, CONVERSION_FACTOR_SCALE));
    if (factor.lte(0) || !rawFactor.equals(factor)) {
      throw new ValidationDomainError(
        `items[${idx}].conversionFactor must be strictly positive with up to ${CONVERSION_FACTOR_SCALE} fractional digits.`,
        "INVALID_CONVERSION_FACTOR",
      );
    }

    const baseQuantity = convertToExactBaseQuantity(orderedQty, factor);
    if (baseQuantity.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}] converted base quantity must be positive.`,
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const rawUnitCost = parseFiniteDecimal(item.unitCost, `items[${idx}].unitCost`);
    const unitCost = toDecimal(roundMoney(rawUnitCost, 2));
    if (unitCost.isNegative() || !rawUnitCost.equals(unitCost)) {
      throw new ValidationDomainError(
        `items[${idx}].unitCost must be a non-negative decimal with up to 2 fractional digits.`,
        "INVALID_UNIT_COST",
      );
    }

    const rawTax =
      item.taxAmount !== undefined
        ? parseFiniteDecimal(item.taxAmount, `items[${idx}].taxAmount`)
        : toDecimal("0");
    const taxAmount = toDecimal(roundMoney(rawTax, 2));
    if (taxAmount.isNegative() || !rawTax.equals(taxAmount)) {
      throw new ValidationDomainError(
        `items[${idx}].taxAmount must be a non-negative decimal with up to 2 fractional digits.`,
        "INVALID_TAX_AMOUNT",
      );
    }

    const lineSubtotal = toDecimal(
      roundMoneyForCurrency(orderedQty.times(unitCost), currencyScale),
    );
    const lineTotal = toDecimal(roundMoneyForCurrency(lineSubtotal.plus(taxAmount), currencyScale));

    return {
      productId: item.productId,
      unitId: item.unitId,
      orderedQuantity: orderedQty.toFixed(QUANTITY_SCALE),
      conversionFactor: factor.toFixed(CONVERSION_FACTOR_SCALE),
      baseQuantity: formatBaseQuantity(baseQuantity),
      unitCost: unitCost.toFixed(2),
      taxAmount: taxAmount.toFixed(2),
      lineSubtotal: lineSubtotal.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
    };
  });

  const subtotal = toDecimal(
    roundMoneyForCurrency(
      sumMoney(
        lines.map((l) => l.lineSubtotal),
        4,
      ),
      currencyScale,
    ),
  );
  const rawDiscount =
    discountAmountInput !== undefined
      ? parseFiniteDecimal(discountAmountInput, "discountAmount")
      : toDecimal("0");
  const discountAmount = toDecimal(roundMoneyForCurrency(rawDiscount, currencyScale));

  if (discountAmount.isNegative() || !rawDiscount.equals(toDecimal(roundMoney(rawDiscount, 2)))) {
    throw new ValidationDomainError(
      "discountAmount must be a non-negative decimal with up to 2 fractional digits.",
      "INVALID_PURCHASE_DISCOUNT",
    );
  }
  if (discountAmount.gt(subtotal)) {
    throw new ValidationDomainError(
      "Purchase discountAmount cannot exceed subtotal.",
      "INVALID_PURCHASE_DISCOUNT",
    );
  }

  const taxTotal = toDecimal(
    roundMoneyForCurrency(
      sumMoney(
        lines.map((l) => l.taxAmount),
        4,
      ),
      currencyScale,
    ),
  );
  const totalAmount = toDecimal(
    roundMoneyForCurrency(subtotal.minus(discountAmount).plus(taxTotal), currencyScale),
  );

  return {
    lines,
    subtotal: subtotal.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    totalAmount: totalAmount.toFixed(2),
    outstandingAmount: totalAmount.toFixed(2),
  };
}

export interface LockedPurchaseState {
  readonly id: string;
  readonly status: "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  readonly approvedAt?: Date | null;
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly returnedAmount?: string;
  readonly creditedAmount?: string;
  readonly outstandingAmount: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly productId: string;
    readonly unitId: string;
    readonly unitAllowsDecimal: boolean;
    readonly orderedQuantity: string;
    readonly receivedQuantity: string;
    readonly returnedQuantity?: string;
    readonly conversionFactor: string;
    readonly baseQuantity: string;
    readonly unitCost: string;
    readonly taxAmount?: string;
    readonly lineTotal?: string;
  }>;
}

export interface ReceiveLineInstruction {
  readonly purchaseItemId: string;
  readonly productId: string;
  readonly unitId: string;
  readonly receivedQuantity: string;
  readonly conversionFactor: string;
  readonly nextReceivedQuantity: string;
  readonly incomingBaseQuantity: string;
  readonly unitCost: string;
  readonly incomingBaseUnitCost: string;
  readonly lineTotal: string;
}

export interface ComputedReceivePlan {
  readonly instructions: readonly ReceiveLineInstruction[];
  readonly nextStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
}

export function calculateReceivePlan(
  purchase: LockedPurchaseState,
  requestedLines?: ReadonlyArray<{
    readonly purchaseItemId: string;
    readonly quantityToReceive: string;
  }>,
  currencyScale = MONEY_SCALE,
): ComputedReceivePlan {
  if (purchase.status === "CANCELLED") {
    throw new ConflictDomainError(
      "Cannot receive goods for a cancelled purchase order.",
      "PURCHASE_CANCELLED",
    );
  }
  if (purchase.status === "RECEIVED") {
    throw new ConflictDomainError(
      "Purchase order has already been fully received.",
      "PURCHASE_ALREADY_RECEIVED",
    );
  }

  const itemById = new Map(purchase.items.map((item) => [item.id, item]));
  const receiveTargets: ReadonlyArray<{
    readonly purchaseItemId: string;
    readonly quantityToReceive: ExactDecimal;
  }> = (() => {
    if (requestedLines === undefined) {
      const defaults = purchase.items
        .map((item) => {
          const remaining = toDecimal(
            roundQuantity(
              toDecimal(item.orderedQuantity).minus(toDecimal(item.receivedQuantity)),
              QUANTITY_SCALE,
            ),
          );
          return { purchaseItemId: item.id, quantityToReceive: remaining };
        })
        .filter((entry) => entry.quantityToReceive.gt(0));

      if (defaults.length === 0) {
        throw new ConflictDomainError(
          "No remaining unreceived quantities on this purchase order.",
          "NO_REMAINING_RECEIVE_QUANTITY",
        );
      }
      return defaults;
    }

    if (requestedLines.length === 0) {
      throw new ValidationDomainError(
        "At least one receive line item must be specified.",
        "EMPTY_RECEIVE_LINES",
      );
    }

    const seenIds = new Set<string>();
    return requestedLines.map((line, idx) => {
      if (seenIds.has(line.purchaseItemId)) {
        throw new ValidationDomainError(
          `Duplicate purchaseItemId "${line.purchaseItemId}" in receive payload.`,
          "DUPLICATE_RECEIVE_ITEM",
        );
      }
      seenIds.add(line.purchaseItemId);

      const poItem = itemById.get(line.purchaseItemId);
      if (!poItem) {
        throw new ValidationDomainError(
          `Purchase item "${line.purchaseItemId}" does not belong to this purchase order.`,
          "PURCHASE_ITEM_NOT_FOUND",
        );
      }

      const qty = parsePositiveQuantityForUnit(
        line.quantityToReceive,
        poItem.unitAllowsDecimal,
        `items[${idx}].quantityToReceive`,
      );
      return { purchaseItemId: poItem.id, quantityToReceive: qty };
    });
  })();

  const subtotal = toDecimal(purchase.subtotal);
  const discountAmount = toDecimal(purchase.discountAmount);
  const netMultiplier =
    discountAmount.gt(0) && subtotal.gt(0)
      ? toDecimal("1").minus(discountAmount.div(subtotal))
      : toDecimal("1");

  const nextReceivedByItemId = new Map<string, ExactDecimal>(
    purchase.items.map((item) => [item.id, toDecimal(item.receivedQuantity)]),
  );

  const instructions: ReceiveLineInstruction[] = receiveTargets.map((target) => {
    const poItem = itemById.get(target.purchaseItemId);
    if (!poItem) {
      throw new Error("Resolved purchase item missing.");
    }

    const orderedQty = toDecimal(poItem.orderedQuantity);
    const alreadyReceived = toDecimal(poItem.receivedQuantity);
    const nextReceived = toDecimal(
      roundQuantity(alreadyReceived.plus(target.quantityToReceive), QUANTITY_SCALE),
    );
    if (nextReceived.gt(orderedQty)) {
      throw new ValidationDomainError(
        `Receive quantity for item "${poItem.id}" exceeds remaining ordered quantity.`,
        "RECEIVE_QUANTITY_EXCEEDS_ORDERED",
      );
    }

    const factor = toDecimal(poItem.conversionFactor);
    const priorBaseQty = convertToExactBaseQuantity(alreadyReceived, factor);
    const targetBaseQty = nextReceived.equals(orderedQty)
      ? toDecimal(poItem.baseQuantity)
      : convertToExactBaseQuantity(nextReceived, factor);
    const incomingBaseQty = toDecimal(
      roundBaseQuantity(targetBaseQty.minus(priorBaseQty), BASE_QUANTITY_SCALE),
    );
    if (incomingBaseQty.lte(0)) {
      throw new ValidationDomainError(
        "Incoming base quantity must be positive.",
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const effectivePurchaseUnitCost = toDecimal(poItem.unitCost).times(netMultiplier);
    const incomingBaseUnitCost = divideMoney(effectivePurchaseUnitCost, factor, 4);
    const lineTotal = roundMoneyForCurrency(
      target.quantityToReceive.times(toDecimal(poItem.unitCost)),
      currencyScale,
    );

    nextReceivedByItemId.set(poItem.id, nextReceived);

    return {
      purchaseItemId: poItem.id,
      productId: poItem.productId,
      unitId: poItem.unitId,
      receivedQuantity: target.quantityToReceive.toFixed(QUANTITY_SCALE),
      conversionFactor: factor.toFixed(CONVERSION_FACTOR_SCALE),
      nextReceivedQuantity: nextReceived.toFixed(QUANTITY_SCALE),
      incomingBaseQuantity: formatBaseQuantity(incomingBaseQty),
      unitCost: toDecimal(poItem.unitCost).toFixed(2),
      incomingBaseUnitCost,
      lineTotal,
    };
  });

  // Sort deterministically by productId to keep inventory/product row lock ordering consistent
  instructions.sort((a, b) => a.productId.localeCompare(b.productId));

  const allFullyReceived = purchase.items.every((item) => {
    const nextQty = nextReceivedByItemId.get(item.id) ?? toDecimal(item.receivedQuantity);
    return nextQty.equals(toDecimal(item.orderedQuantity));
  });

  return {
    instructions,
    nextStatus: allFullyReceived ? "RECEIVED" : "PARTIALLY_RECEIVED",
  };
}

export function calculatePaymentUpdate(
  purchase: Pick<
    LockedPurchaseState,
    "status" | "totalAmount" | "paidAmount" | "creditedAmount" | "outstandingAmount"
  >,
  rawPaymentAmount: string,
  currencyScale = MONEY_SCALE,
): {
  readonly normalizedAmount: string;
  readonly nextPaidAmount: string;
  readonly nextOutstandingAmount: string;
} {
  if (purchase.status === "CANCELLED") {
    throw new ConflictDomainError(
      "Cannot record payment for a cancelled purchase order.",
      "PURCHASE_CANCELLED",
    );
  }

  const parsed = parseFiniteDecimal(rawPaymentAmount, "amount");
  const normalized = toDecimal(roundMoney(parsed, currencyScale));
  if (normalized.lte(0) || !parsed.equals(normalized)) {
    throw new ValidationDomainError(
      `Payment amount must be a positive decimal with up to ${currencyScale} fractional digits.`,
      "INVALID_PAYMENT_AMOUNT",
    );
  }

  const outstanding = toDecimal(purchase.outstandingAmount);
  if (normalized.gt(outstanding)) {
    throw new ValidationDomainError(
      "Payment amount exceeds purchase outstanding balance.",
      "PAYMENT_EXCEEDS_OUTSTANDING",
    );
  }

  const credited = toDecimal(purchase.creditedAmount ?? "0.00");
  const nextPaid = toDecimal(roundMoney(toDecimal(purchase.paidAmount).plus(normalized), 2));
  const nextOutstanding = toDecimal(
    roundMoney(toDecimal(purchase.totalAmount).minus(nextPaid).minus(credited), 2),
  );

  return {
    normalizedAmount: normalized.toFixed(2),
    nextPaidAmount: nextPaid.toFixed(2),
    nextOutstandingAmount: nextOutstanding.toFixed(2),
  };
}

export interface ComputedSupplierInvoiceDraft {
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly outstandingAmount: string;
}

export function calculateSupplierInvoiceDraft(
  purchase: Pick<LockedPurchaseState, "status" | "totalAmount"> & {
    readonly existingNonVoidedInvoicedTotal: string;
  },
  input: {
    readonly subtotal: string;
    readonly discountAmount?: string;
    readonly taxTotal?: string;
  },
): ComputedSupplierInvoiceDraft {
  if (purchase.status === "CANCELLED") {
    throw new ConflictDomainError(
      "Cannot record a supplier invoice for a cancelled purchase order.",
      "PURCHASE_CANCELLED",
    );
  }

  const rawSubtotal = parseFiniteDecimal(input.subtotal, "subtotal");
  const subtotal = toDecimal(roundMoney(rawSubtotal, 2));
  if (subtotal.isNegative() || !rawSubtotal.equals(subtotal)) {
    throw new ValidationDomainError(
      "subtotal must be a non-negative decimal with up to 2 fractional digits.",
      "INVALID_INVOICE_SUBTOTAL",
    );
  }

  const rawDiscount =
    input.discountAmount !== undefined
      ? parseFiniteDecimal(input.discountAmount, "discountAmount")
      : toDecimal("0");
  const discountAmount = toDecimal(roundMoney(rawDiscount, 2));
  if (discountAmount.isNegative() || !rawDiscount.equals(discountAmount)) {
    throw new ValidationDomainError(
      "discountAmount must be a non-negative decimal with up to 2 fractional digits.",
      "INVALID_INVOICE_DISCOUNT",
    );
  }
  if (discountAmount.gt(subtotal)) {
    throw new ValidationDomainError(
      "Supplier invoice discountAmount cannot exceed subtotal.",
      "INVALID_INVOICE_DISCOUNT",
    );
  }

  const rawTax =
    input.taxTotal !== undefined ? parseFiniteDecimal(input.taxTotal, "taxTotal") : toDecimal("0");
  const taxTotal = toDecimal(roundMoney(rawTax, 2));
  if (taxTotal.isNegative() || !rawTax.equals(taxTotal)) {
    throw new ValidationDomainError(
      "taxTotal must be a non-negative decimal with up to 2 fractional digits.",
      "INVALID_INVOICE_TAX",
    );
  }

  const totalAmount = toDecimal(roundMoney(subtotal.minus(discountAmount).plus(taxTotal), 2));
  if (totalAmount.lte(0)) {
    throw new ValidationDomainError(
      "Supplier invoice totalAmount must be greater than zero.",
      "INVALID_INVOICE_TOTAL",
    );
  }

  const nextInvoicedTotal = toDecimal(
    roundMoney(toDecimal(purchase.existingNonVoidedInvoicedTotal).plus(totalAmount), 2),
  );
  if (nextInvoicedTotal.gt(toDecimal(purchase.totalAmount))) {
    throw new ValidationDomainError(
      "Total invoiced amount across supplier bills cannot exceed purchase order total.",
      "INVOICE_EXCEEDS_PURCHASE_TOTAL",
    );
  }

  return {
    subtotal: subtotal.toFixed(2),
    discountAmount: discountAmount.toFixed(2),
    taxTotal: taxTotal.toFixed(2),
    totalAmount: totalAmount.toFixed(2),
    outstandingAmount: totalAmount.toFixed(2),
  };
}

export interface LockedSupplierInvoiceState {
  readonly id: string;
  readonly status: "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOIDED";
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
}

export function calculateSupplierInvoicePaymentUpdate(
  invoice: LockedSupplierInvoiceState,
  rawPaymentAmount: string,
  currencyScale = MONEY_SCALE,
): {
  readonly normalizedAmount: string;
  readonly nextPaidAmount: string;
  readonly nextOutstandingAmount: string;
  readonly nextStatus: "PARTIALLY_PAID" | "PAID";
} {
  if (invoice.status === "VOIDED") {
    throw new ConflictDomainError(
      "Cannot record payment against a voided supplier invoice.",
      "SUPPLIER_INVOICE_VOIDED",
    );
  }
  if (invoice.status === "PAID") {
    throw new ConflictDomainError(
      "Supplier invoice has already been paid in full.",
      "SUPPLIER_INVOICE_ALREADY_PAID",
    );
  }

  const parsed = parseFiniteDecimal(rawPaymentAmount, "amount");
  const normalized = toDecimal(roundMoney(parsed, currencyScale));
  if (normalized.lte(0) || !parsed.equals(normalized)) {
    throw new ValidationDomainError(
      `Payment amount must be a positive decimal with up to ${currencyScale} fractional digits.`,
      "INVALID_PAYMENT_AMOUNT",
    );
  }

  const outstanding = toDecimal(invoice.outstandingAmount);
  if (normalized.gt(outstanding)) {
    throw new ValidationDomainError(
      "Payment amount exceeds supplier invoice outstanding balance.",
      "PAYMENT_EXCEEDS_INVOICE_OUTSTANDING",
    );
  }

  const nextPaid = toDecimal(roundMoney(toDecimal(invoice.paidAmount).plus(normalized), 2));
  const nextOutstanding = toDecimal(
    roundMoney(
      toDecimal(invoice.totalAmount).minus(nextPaid).minus(toDecimal(invoice.creditedAmount)),
      2,
    ),
  );

  return {
    normalizedAmount: normalized.toFixed(2),
    nextPaidAmount: nextPaid.toFixed(2),
    nextOutstandingAmount: nextOutstanding.toFixed(2),
    nextStatus: nextOutstanding.isZero() ? "PAID" : "PARTIALLY_PAID",
  };
}

export interface PurchaseReturnLinePlan {
  readonly purchaseItemId: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly nextReturnedQuantity: string;
  readonly unitCost: string;
  readonly baseUnitCost: string;
  readonly taxRefundAmount: string;
  readonly lineTotal: string;
}

export interface ComputedPurchaseReturnPlan {
  readonly lines: readonly PurchaseReturnLinePlan[];
  readonly totalReturnAmount: string;
  readonly apCreditApplied: string;
  readonly refundDueAmount: string;
  readonly nextPurchaseReturnedAmount: string;
  readonly nextPurchaseCreditedAmount: string;
  readonly nextPurchaseOutstandingAmount: string;
  readonly invoiceCreditUpdate: {
    readonly supplierInvoiceId: string;
    readonly nextCreditedAmount: string;
    readonly nextOutstandingAmount: string;
    readonly nextStatus: "OPEN" | "PARTIALLY_PAID" | "PAID";
  } | null;
}

export function calculatePurchaseReturnPlan(
  purchase: LockedPurchaseState,
  requestedLines: ReadonlyArray<{
    readonly purchaseItemId: string;
    readonly quantityToReturn: string;
  }>,
  reason: string,
  linkedInvoice?: LockedSupplierInvoiceState | null,
  currencyScale = MONEY_SCALE,
): ComputedPurchaseReturnPlan {
  if (!reason.trim()) {
    throw new ValidationDomainError(
      "A purchase return reason is required.",
      "INVALID_RETURN_REASON",
    );
  }

  if (purchase.status !== "PARTIALLY_RECEIVED" && purchase.status !== "RECEIVED") {
    throw new ConflictDomainError(
      `Cannot return goods for purchase order in status "${purchase.status}".`,
      "PURCHASE_CANNOT_BE_RETURNED",
    );
  }

  if (linkedInvoice && linkedInvoice.status === "VOIDED") {
    throw new ConflictDomainError(
      "Cannot link a purchase return to a voided supplier invoice.",
      "SUPPLIER_INVOICE_VOIDED",
    );
  }

  if (requestedLines.length === 0) {
    throw new ValidationDomainError(
      "A purchase return must contain at least one item.",
      "EMPTY_RETURN_LINES",
    );
  }

  const itemById = new Map(purchase.items.map((item) => [item.id, item]));
  const seenIds = new Set<string>();

  const subtotal = toDecimal(purchase.subtotal);
  const discountAmount = toDecimal(purchase.discountAmount);
  const netMultiplier =
    discountAmount.gt(0) && subtotal.gt(0)
      ? toDecimal("1").minus(discountAmount.div(subtotal))
      : toDecimal("1");

  const lines: PurchaseReturnLinePlan[] = requestedLines.map((line, idx) => {
    if (seenIds.has(line.purchaseItemId)) {
      throw new ValidationDomainError(
        `Duplicate purchaseItemId "${line.purchaseItemId}" in return payload.`,
        "DUPLICATE_RETURN_ITEM",
      );
    }
    seenIds.add(line.purchaseItemId);

    const poItem = itemById.get(line.purchaseItemId);
    if (!poItem) {
      throw new ValidationDomainError(
        `Purchase item "${line.purchaseItemId}" does not belong to this purchase order.`,
        "PURCHASE_ITEM_NOT_FOUND",
      );
    }

    const qtyToReturn = parsePositiveQuantityForUnit(
      line.quantityToReturn,
      poItem.unitAllowsDecimal,
      `items[${idx}].quantityToReturn`,
    );

    const receivedQty = toDecimal(poItem.receivedQuantity);
    const alreadyReturned = toDecimal(poItem.returnedQuantity ?? "0.0000");
    const nextReturned = toDecimal(
      roundQuantity(alreadyReturned.plus(qtyToReturn), QUANTITY_SCALE),
    );
    if (nextReturned.gt(receivedQty)) {
      throw new ValidationDomainError(
        `Return quantity for item "${poItem.id}" exceeds received quantity.`,
        "RETURN_QUANTITY_EXCEEDS_RECEIVED",
      );
    }

    const factor = toDecimal(poItem.conversionFactor);
    const priorReturnedBase = convertToExactBaseQuantity(alreadyReturned, factor);
    const totalReceivedBase = convertToExactBaseQuantity(receivedQty, factor);
    const targetReturnedBase = nextReturned.equals(receivedQty)
      ? totalReceivedBase
      : convertToExactBaseQuantity(nextReturned, factor);
    const returnBaseQty = toDecimal(
      roundBaseQuantity(targetReturnedBase.minus(priorReturnedBase), BASE_QUANTITY_SCALE),
    );
    if (returnBaseQty.lte(0)) {
      throw new ValidationDomainError(
        "Return base quantity must be positive.",
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const effectivePurchaseUnitCost = toDecimal(poItem.unitCost).times(netMultiplier);
    const baseUnitCost = divideMoney(effectivePurchaseUnitCost, factor, 4);

    const itemTax = toDecimal(poItem.taxAmount ?? "0.00");
    const orderedQty = toDecimal(poItem.orderedQuantity);
    const taxRefund =
      itemTax.gt(0) && orderedQty.gt(0)
        ? toDecimal(
            roundMoneyForCurrency(itemTax.times(qtyToReturn).div(orderedQty), currencyScale),
          )
        : toDecimal("0.00");

    const lineSubtotal = toDecimal(
      roundMoneyForCurrency(qtyToReturn.times(effectivePurchaseUnitCost), currencyScale),
    );
    const lineTotal = toDecimal(roundMoneyForCurrency(lineSubtotal.plus(taxRefund), currencyScale));

    return {
      purchaseItemId: poItem.id,
      productId: poItem.productId,
      unitId: poItem.unitId,
      quantity: qtyToReturn.toFixed(QUANTITY_SCALE),
      conversionFactor: factor.toFixed(CONVERSION_FACTOR_SCALE),
      baseQuantity: formatBaseQuantity(returnBaseQty),
      nextReturnedQuantity: nextReturned.toFixed(QUANTITY_SCALE),
      unitCost: toDecimal(poItem.unitCost).toFixed(2),
      baseUnitCost,
      taxRefundAmount: taxRefund.toFixed(2),
      lineTotal: lineTotal.toFixed(2),
    };
  });

  // Sort deterministically by productId to prevent inventory/product lock deadlocks
  lines.sort((a, b) => a.productId.localeCompare(b.productId));

  const rawTotalReturn = toDecimal(
    sumMoney(
      lines.map((l) => l.lineTotal),
      2,
    ),
  );
  const priorReturnedAmount = toDecimal(purchase.returnedAmount ?? "0.00");
  const priorCreditedAmount = toDecimal(purchase.creditedAmount ?? "0.00");
  const maxRemainingReturnable = toDecimal(
    roundMoney(toDecimal(purchase.totalAmount).minus(priorReturnedAmount), 2),
  );
  const totalReturnAmount = rawTotalReturn.gt(maxRemainingReturnable)
    ? maxRemainingReturnable
    : rawTotalReturn;

  if (totalReturnAmount.lte(0)) {
    throw new ValidationDomainError(
      "Calculated purchase return amount must be greater than zero.",
      "INVALID_RETURN_AMOUNT",
    );
  }

  const outstanding = toDecimal(purchase.outstandingAmount);
  const apCreditApplied = totalReturnAmount.gt(outstanding) ? outstanding : totalReturnAmount;
  const refundDueAmount = toDecimal(roundMoney(totalReturnAmount.minus(apCreditApplied), 2));

  const nextPurchaseReturnedAmount = toDecimal(
    roundMoney(priorReturnedAmount.plus(totalReturnAmount), 2),
  );
  const nextPurchaseCreditedAmount = toDecimal(
    roundMoney(priorCreditedAmount.plus(apCreditApplied), 2),
  );
  const nextPurchaseOutstandingAmount = toDecimal(
    roundMoney(
      toDecimal(purchase.totalAmount)
        .minus(toDecimal(purchase.paidAmount))
        .minus(nextPurchaseCreditedAmount),
      2,
    ),
  );

  let invoiceCreditUpdate: ComputedPurchaseReturnPlan["invoiceCreditUpdate"] = null;
  if (linkedInvoice && apCreditApplied.gt(0)) {
    const invOutstanding = toDecimal(linkedInvoice.outstandingAmount);
    const creditForInvoice = apCreditApplied.gt(invOutstanding) ? invOutstanding : apCreditApplied;
    if (creditForInvoice.gt(0)) {
      const nextInvCredited = toDecimal(
        roundMoney(toDecimal(linkedInvoice.creditedAmount).plus(creditForInvoice), 2),
      );
      const nextInvOutstanding = toDecimal(
        roundMoney(
          toDecimal(linkedInvoice.totalAmount)
            .minus(toDecimal(linkedInvoice.paidAmount))
            .minus(nextInvCredited),
          2,
        ),
      );
      const nextStatus: "OPEN" | "PARTIALLY_PAID" | "PAID" = nextInvOutstanding.isZero()
        ? "PAID"
        : toDecimal(linkedInvoice.paidAmount).plus(nextInvCredited).gt(0)
          ? "PARTIALLY_PAID"
          : "OPEN";
      invoiceCreditUpdate = {
        supplierInvoiceId: linkedInvoice.id,
        nextCreditedAmount: nextInvCredited.toFixed(2),
        nextOutstandingAmount: nextInvOutstanding.toFixed(2),
        nextStatus,
      };
    }
  }

  return {
    lines,
    totalReturnAmount: totalReturnAmount.toFixed(2),
    apCreditApplied: apCreditApplied.toFixed(2),
    refundDueAmount: refundDueAmount.toFixed(2),
    nextPurchaseReturnedAmount: nextPurchaseReturnedAmount.toFixed(2),
    nextPurchaseCreditedAmount: nextPurchaseCreditedAmount.toFixed(2),
    nextPurchaseOutstandingAmount: nextPurchaseOutstandingAmount.toFixed(2),
    invoiceCreditUpdate,
  };
}
