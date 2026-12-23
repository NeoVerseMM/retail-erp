import {
  MONEY_SCALE,
  compareDecimal,
  roundMoney,
  roundMoneyForCurrency,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import type { ThreeWayMatchConfig } from "../../settings/domain/internal-controls-config.js";

export type ThreeWayMatchStatus =
  "NO_GRN" | "MATCHED" | "UNDER_BILLED" | "VARIANCE_WITHIN_TOLERANCE" | "VARIANCE_EXCEEDED";

export const THREE_WAY_MATCH_STATUSES: readonly ThreeWayMatchStatus[] = [
  "NO_GRN",
  "MATCHED",
  "UNDER_BILLED",
  "VARIANCE_WITHIN_TOLERANCE",
  "VARIANCE_EXCEEDED",
];

export interface ThreeWayMatchPurchaseInput {
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly orderedQuantity: string;
    readonly receivedQuantity: string;
    readonly unitCost: string;
    readonly taxAmount?: string;
  }>;
}

export interface ThreeWayMatchSummary {
  readonly status: ThreeWayMatchStatus;
  readonly orderedTotal: string;
  readonly receivedValue: string;
  readonly invoicedTotal: string;
  readonly unbilledReceivedValue: string;
  readonly varianceAmount: string;
  readonly variancePercent: string | null;
  readonly withinTolerance: boolean;
  readonly requireGrnBeforeBill: boolean;
  readonly tolerancePercent: string;
  readonly toleranceAmount: string;
}

export interface CandidateInvoiceMatchResult {
  readonly scope: "PURCHASE" | "GOODS_RECEIPT";
  readonly referenceReceivedValue: string;
  readonly projectedInvoicedTotal: string;
  readonly varianceAmount: string;
  readonly variancePercent: string | null;
  readonly status: ThreeWayMatchStatus;
  readonly withinTolerance: boolean;
  readonly requiresGrnFirst: boolean;
  readonly requiresOverride: boolean;
}

function computeNetDiscountMultiplier(subtotalStr: string, discountAmountStr: string) {
  const subtotal = toDecimal(subtotalStr);
  const discountAmount = toDecimal(discountAmountStr);
  if (discountAmount.gt(0) && subtotal.gt(0)) {
    return toDecimal("1").minus(discountAmount.div(subtotal));
  }
  return toDecimal("1");
}

export function computeReceivedValueForPurchase(
  purchase: ThreeWayMatchPurchaseInput,
  currencyScale = MONEY_SCALE,
): string {
  if (purchase.items.length === 0) {
    return toDecimal("0").toFixed(2);
  }

  const allFullyReceived = purchase.items.every(
    (item) => compareDecimal(item.receivedQuantity, item.orderedQuantity) === 0,
  );
  if (allFullyReceived) {
    return toDecimal(roundMoneyForCurrency(purchase.totalAmount, currencyScale)).toFixed(2);
  }

  const allZeroReceived = purchase.items.every(
    (item) => compareDecimal(item.receivedQuantity, "0") === 0,
  );
  if (allZeroReceived) {
    return "0.00";
  }

  const netMultiplier = computeNetDiscountMultiplier(purchase.subtotal, purchase.discountAmount);
  const lineValues = purchase.items.map((item) => {
    const receivedQty = toDecimal(item.receivedQuantity);
    if (receivedQty.lte(0)) {
      return "0.00";
    }
    const orderedQty = toDecimal(item.orderedQuantity);
    const unitCost = toDecimal(item.unitCost);
    const netSubtotal = receivedQty.times(unitCost).times(netMultiplier);
    const itemTax = toDecimal(item.taxAmount ?? "0.00");
    const proportionalTax =
      itemTax.gt(0) && orderedQty.gt(0)
        ? itemTax.times(receivedQty).div(orderedQty)
        : toDecimal("0");
    return roundMoneyForCurrency(netSubtotal.plus(proportionalTax), currencyScale);
  });

  const summed = toDecimal(roundMoneyForCurrency(sumMoney(lineValues, 4), currencyScale));
  const poTotal = toDecimal(purchase.totalAmount);
  return (summed.gt(poTotal) ? poTotal : summed).toFixed(2);
}

export function computeReceivedValueForGoodsReceipt(
  purchase: ThreeWayMatchPurchaseInput,
  grnItems: ReadonlyArray<{
    readonly purchaseItemId: string;
    readonly receivedQuantity: string;
    readonly unitCost: string;
  }>,
  currencyScale = MONEY_SCALE,
): string {
  if (grnItems.length === 0) {
    return "0.00";
  }
  const itemById = new Map(purchase.items.map((item) => [item.id, item]));
  const netMultiplier = computeNetDiscountMultiplier(purchase.subtotal, purchase.discountAmount);
  const lineValues = grnItems.map((grnItem) => {
    const qty = toDecimal(grnItem.receivedQuantity);
    if (qty.lte(0)) {
      return "0.00";
    }
    const poItem = itemById.get(grnItem.purchaseItemId);
    const unitCost = toDecimal(poItem?.unitCost ?? grnItem.unitCost);
    const netSubtotal = qty.times(unitCost).times(netMultiplier);
    const orderedQty = poItem ? toDecimal(poItem.orderedQuantity) : toDecimal("0");
    const itemTax = poItem ? toDecimal(poItem.taxAmount ?? "0.00") : toDecimal("0");
    const proportionalTax =
      itemTax.gt(0) && orderedQty.gt(0) ? itemTax.times(qty).div(orderedQty) : toDecimal("0");
    return roundMoneyForCurrency(netSubtotal.plus(proportionalTax), currencyScale);
  });
  return toDecimal(roundMoneyForCurrency(sumMoney(lineValues, 4), currencyScale)).toFixed(2);
}

function classifyVariance(input: {
  readonly receivedValue: string;
  readonly invoicedTotal: string;
  readonly policy: ThreeWayMatchConfig;
}): {
  readonly varianceAmount: string;
  readonly variancePercent: string | null;
  readonly withinTolerance: boolean;
  readonly status: ThreeWayMatchStatus;
} {
  const received = toDecimal(input.receivedValue);
  const invoiced = toDecimal(input.invoicedTotal);
  const variance = toDecimal(roundMoney(invoiced.minus(received), 2));
  const varianceAmount = variance.toFixed(2);

  if (received.isZero() && invoiced.isZero()) {
    return {
      varianceAmount: "0.00",
      variancePercent: "0.00",
      withinTolerance: true,
      status: "NO_GRN",
    };
  }

  if (received.isZero() && invoiced.gt(0)) {
    const withinAmount =
      !input.policy.requireGrnBeforeBill && variance.lte(toDecimal(input.policy.toleranceAmount));
    return {
      varianceAmount,
      variancePercent: null,
      withinTolerance: withinAmount,
      status: withinAmount ? "VARIANCE_WITHIN_TOLERANCE" : "VARIANCE_EXCEEDED",
    };
  }

  const variancePercent = toDecimal(
    roundMoney(variance.div(received).times(toDecimal("100")), 2),
  ).toFixed(2);

  if (variance.isZero()) {
    return {
      varianceAmount: "0.00",
      variancePercent: "0.00",
      withinTolerance: true,
      status: "MATCHED",
    };
  }

  if (variance.lt(0)) {
    return {
      varianceAmount,
      variancePercent,
      withinTolerance: true,
      status: "UNDER_BILLED",
    };
  }

  const withinAmountTolerance = variance.lte(toDecimal(input.policy.toleranceAmount));
  const withinPercentTolerance = toDecimal(variancePercent).lte(
    toDecimal(input.policy.tolerancePercent),
  );
  const withinTolerance = withinAmountTolerance || withinPercentTolerance;

  return {
    varianceAmount,
    variancePercent,
    withinTolerance,
    status: withinTolerance ? "VARIANCE_WITHIN_TOLERANCE" : "VARIANCE_EXCEEDED",
  };
}

export function evaluatePurchaseThreeWayMatch(input: {
  readonly purchase: ThreeWayMatchPurchaseInput;
  readonly invoicedTotal: string;
  readonly policy: ThreeWayMatchConfig;
  readonly currencyScale?: number;
}): ThreeWayMatchSummary {
  const currencyScale = input.currencyScale ?? MONEY_SCALE;
  const orderedTotal = toDecimal(input.purchase.totalAmount).toFixed(2);
  const receivedValue = computeReceivedValueForPurchase(input.purchase, currencyScale);
  const invoicedTotal = toDecimal(input.invoicedTotal).toFixed(2);
  const rawUnbilled = toDecimal(receivedValue).minus(toDecimal(invoicedTotal));
  const unbilledReceivedValue = (rawUnbilled.gt(0) ? rawUnbilled : toDecimal("0")).toFixed(2);

  const classified = classifyVariance({
    receivedValue,
    invoicedTotal,
    policy: input.policy,
  });

  return {
    status: classified.status,
    orderedTotal,
    receivedValue,
    invoicedTotal,
    unbilledReceivedValue,
    varianceAmount: classified.varianceAmount,
    variancePercent: classified.variancePercent,
    withinTolerance: classified.withinTolerance,
    requireGrnBeforeBill: input.policy.requireGrnBeforeBill,
    tolerancePercent: input.policy.tolerancePercent,
    toleranceAmount: input.policy.toleranceAmount,
  };
}

export function evaluateCandidateSupplierInvoiceMatch(input: {
  readonly purchase: ThreeWayMatchPurchaseInput;
  readonly existingPurchaseInvoicedTotal: string;
  readonly candidateInvoiceTotal: string;
  readonly linkedGrn?: {
    readonly receivedValue: string;
    readonly existingInvoicedTotal: string;
  } | null;
  readonly policy: ThreeWayMatchConfig;
  readonly currencyScale?: number;
}): CandidateInvoiceMatchResult {
  const currencyScale = input.currencyScale ?? MONEY_SCALE;
  const poReceivedValue = computeReceivedValueForPurchase(input.purchase, currencyScale);
  const projectedPoInvoiced = toDecimal(
    roundMoney(
      toDecimal(input.existingPurchaseInvoicedTotal).plus(toDecimal(input.candidateInvoiceTotal)),
      2,
    ),
  ).toFixed(2);

  if (input.policy.requireGrnBeforeBill && toDecimal(poReceivedValue).lte(0)) {
    return {
      scope: "PURCHASE",
      referenceReceivedValue: poReceivedValue,
      projectedInvoicedTotal: projectedPoInvoiced,
      varianceAmount: projectedPoInvoiced,
      variancePercent: null,
      status: "NO_GRN",
      withinTolerance: false,
      requiresGrnFirst: true,
      requiresOverride: false,
    };
  }

  const poCheck = classifyVariance({
    receivedValue: poReceivedValue,
    invoicedTotal: projectedPoInvoiced,
    policy: input.policy,
  });

  if (input.linkedGrn) {
    const projectedGrnInvoiced = toDecimal(
      roundMoney(
        toDecimal(input.linkedGrn.existingInvoicedTotal).plus(
          toDecimal(input.candidateInvoiceTotal),
        ),
        2,
      ),
    ).toFixed(2);
    const grnCheck = classifyVariance({
      receivedValue: input.linkedGrn.receivedValue,
      invoicedTotal: projectedGrnInvoiced,
      policy: input.policy,
    });
    if (!grnCheck.withinTolerance) {
      return {
        scope: "GOODS_RECEIPT",
        referenceReceivedValue: input.linkedGrn.receivedValue,
        projectedInvoicedTotal: projectedGrnInvoiced,
        varianceAmount: grnCheck.varianceAmount,
        variancePercent: grnCheck.variancePercent,
        status: grnCheck.status,
        withinTolerance: false,
        requiresGrnFirst: false,
        requiresOverride: input.policy.requireGrnBeforeBill,
      };
    }
  }

  return {
    scope: "PURCHASE",
    referenceReceivedValue: poReceivedValue,
    projectedInvoicedTotal: projectedPoInvoiced,
    varianceAmount: poCheck.varianceAmount,
    variancePercent: poCheck.variancePercent,
    status: poCheck.status,
    withinTolerance: poCheck.withinTolerance,
    requiresGrnFirst: false,
    requiresOverride: input.policy.requireGrnBeforeBill && !poCheck.withinTolerance,
  };
}
