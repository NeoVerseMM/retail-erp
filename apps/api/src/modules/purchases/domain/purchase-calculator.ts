import {
  type DecimalInput,
  divideMoney,
  roundMoney,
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
  const rounded = toDecimal(roundQuantity(dec, 4));
  if (!dec.equals(rounded)) {
    throw new ValidationDomainError(
      `${fieldName} cannot have more than 4 fractional digits.`,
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

    const factor = toDecimal(
      roundQuantity(parseFiniteDecimal(item.conversionFactor, `items[${idx}].conversionFactor`), 4),
    );
    if (factor.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}].conversionFactor must be strictly positive.`,
        "INVALID_CONVERSION_FACTOR",
      );
    }

    const baseQuantity = toDecimal(roundQuantity(orderedQty.times(factor), 4));
    if (baseQuantity.lte(0)) {
      throw new ValidationDomainError(
        `items[${idx}] converted base quantity must be positive.`,
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const rawUnitCost = parseFiniteDecimal(item.unitCost, `items[${idx}].unitCost`);
    const unitCost = toDecimal(roundMoney(rawUnitCost, 4));
    if (unitCost.isNegative() || !rawUnitCost.equals(unitCost)) {
      throw new ValidationDomainError(
        `items[${idx}].unitCost must be a non-negative decimal with up to 4 fractional digits.`,
        "INVALID_UNIT_COST",
      );
    }

    const rawTax =
      item.taxAmount !== undefined
        ? parseFiniteDecimal(item.taxAmount, `items[${idx}].taxAmount`)
        : toDecimal("0");
    const taxAmount = toDecimal(roundMoney(rawTax, 4));
    if (taxAmount.isNegative() || !rawTax.equals(taxAmount)) {
      throw new ValidationDomainError(
        `items[${idx}].taxAmount must be a non-negative decimal with up to 4 fractional digits.`,
        "INVALID_TAX_AMOUNT",
      );
    }

    const lineSubtotal = toDecimal(roundMoney(orderedQty.times(unitCost), 4));
    const lineTotal = toDecimal(roundMoney(lineSubtotal.plus(taxAmount), 4));

    return {
      productId: item.productId,
      unitId: item.unitId,
      orderedQuantity: orderedQty.toFixed(4),
      conversionFactor: factor.toFixed(4),
      baseQuantity: baseQuantity.toFixed(4),
      unitCost: unitCost.toFixed(4),
      taxAmount: taxAmount.toFixed(4),
      lineSubtotal: lineSubtotal.toFixed(4),
      lineTotal: lineTotal.toFixed(4),
    };
  });

  const subtotal = toDecimal(
    sumMoney(
      lines.map((l) => l.lineSubtotal),
      4,
    ),
  );
  const rawDiscount =
    discountAmountInput !== undefined
      ? parseFiniteDecimal(discountAmountInput, "discountAmount")
      : toDecimal("0");
  const discountAmount = toDecimal(roundMoney(rawDiscount, 4));

  if (discountAmount.isNegative() || !rawDiscount.equals(discountAmount)) {
    throw new ValidationDomainError(
      "discountAmount must be a non-negative decimal with up to 4 fractional digits.",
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
    sumMoney(
      lines.map((l) => l.taxAmount),
      4,
    ),
  );
  const totalAmount = toDecimal(roundMoney(subtotal.minus(discountAmount).plus(taxTotal), 4));

  return {
    lines,
    subtotal: subtotal.toFixed(4),
    discountAmount: discountAmount.toFixed(4),
    taxTotal: taxTotal.toFixed(4),
    totalAmount: totalAmount.toFixed(4),
    outstandingAmount: totalAmount.toFixed(4),
  };
}

export interface LockedPurchaseState {
  readonly id: string;
  readonly status: "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly outstandingAmount: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly productId: string;
    readonly unitId: string;
    readonly unitAllowsDecimal: boolean;
    readonly orderedQuantity: string;
    readonly receivedQuantity: string;
    readonly conversionFactor: string;
    readonly baseQuantity: string;
    readonly unitCost: string;
  }>;
}

export interface ReceiveLineInstruction {
  readonly purchaseItemId: string;
  readonly productId: string;
  readonly nextReceivedQuantity: string;
  readonly incomingBaseQuantity: string;
  readonly incomingBaseUnitCost: string;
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
              4,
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
      roundQuantity(alreadyReceived.plus(target.quantityToReceive), 4),
    );
    if (nextReceived.gt(orderedQty)) {
      throw new ValidationDomainError(
        `Receive quantity for item "${poItem.id}" exceeds remaining ordered quantity.`,
        "RECEIVE_QUANTITY_EXCEEDS_ORDERED",
      );
    }

    const factor = toDecimal(poItem.conversionFactor);
    const priorBaseQty = toDecimal(roundQuantity(alreadyReceived.times(factor), 4));
    const targetBaseQty = nextReceived.equals(orderedQty)
      ? toDecimal(poItem.baseQuantity)
      : toDecimal(roundQuantity(nextReceived.times(factor), 4));
    const incomingBaseQty = toDecimal(roundQuantity(targetBaseQty.minus(priorBaseQty), 4));
    if (incomingBaseQty.lte(0)) {
      throw new ValidationDomainError(
        "Incoming base quantity must be positive.",
        "POSITIVE_QUANTITY_REQUIRED",
      );
    }

    const effectivePurchaseUnitCost = toDecimal(poItem.unitCost).times(netMultiplier);
    const incomingBaseUnitCost = divideMoney(effectivePurchaseUnitCost, factor, 4);

    nextReceivedByItemId.set(poItem.id, nextReceived);

    return {
      purchaseItemId: poItem.id,
      productId: poItem.productId,
      nextReceivedQuantity: nextReceived.toFixed(4),
      incomingBaseQuantity: incomingBaseQty.toFixed(4),
      incomingBaseUnitCost,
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
    "status" | "totalAmount" | "paidAmount" | "outstandingAmount"
  >,
  rawPaymentAmount: string,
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
  const normalized = toDecimal(roundMoney(parsed, 4));
  if (normalized.lte(0) || !parsed.equals(normalized)) {
    throw new ValidationDomainError(
      "Payment amount must be a positive decimal with up to 4 fractional digits.",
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

  const nextPaid = toDecimal(roundMoney(toDecimal(purchase.paidAmount).plus(normalized), 4));
  const nextOutstanding = toDecimal(roundMoney(toDecimal(purchase.totalAmount).minus(nextPaid), 4));

  return {
    normalizedAmount: normalized.toFixed(4),
    nextPaidAmount: nextPaid.toFixed(4),
    nextOutstandingAmount: nextOutstanding.toFixed(4),
  };
}
