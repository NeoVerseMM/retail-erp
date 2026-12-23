import { describe, expect, it } from "vitest";
import {
  computeReceivedValueForGoodsReceipt,
  computeReceivedValueForPurchase,
  evaluateCandidateSupplierInvoiceMatch,
  evaluatePurchaseThreeWayMatch,
} from "./three-way-match.js";

const BASE_PURCHASE = {
  subtotal: "100000.00",
  discountAmount: "10000.00",
  taxTotal: "5000.00",
  totalAmount: "95000.00",
  items: [
    {
      id: "item-1",
      orderedQuantity: "10.0000",
      receivedQuantity: "5.0000",
      unitCost: "10000.00",
      taxAmount: "5000.00",
    },
  ],
};

describe("three-way-match", () => {
  it("computes exact proportional received value with discount and tax", () => {
    // 50% received -> 50% of (100000 - 10000 + 5000) = 47500.00
    expect(computeReceivedValueForPurchase(BASE_PURCHASE, 2)).toBe("47500.00");

    // 100% received -> exact PO total
    const fullyReceived = {
      ...BASE_PURCHASE,
      items: [{ ...BASE_PURCHASE.items[0]!, receivedQuantity: "10.0000" }],
    };
    expect(computeReceivedValueForPurchase(fullyReceived, 2)).toBe("95000.00");

    // GRN-level calculation
    expect(
      computeReceivedValueForGoodsReceipt(
        BASE_PURCHASE,
        [{ purchaseItemId: "item-1", receivedQuantity: "5.0000", unitCost: "10000.00" }],
        2,
      ),
    ).toBe("47500.00");
  });

  it("classifies NO_GRN, MATCHED, UNDER_BILLED, VARIANCE_WITHIN_TOLERANCE, and VARIANCE_EXCEEDED", () => {
    const policy = {
      requireGrnBeforeBill: true,
      tolerancePercent: "2.00",
      toleranceAmount: "500.00",
    };

    const noGrnPo = {
      ...BASE_PURCHASE,
      items: [{ ...BASE_PURCHASE.items[0]!, receivedQuantity: "0.0000" }],
    };
    expect(
      evaluatePurchaseThreeWayMatch({ purchase: noGrnPo, invoicedTotal: "0.00", policy }).status,
    ).toBe("NO_GRN");

    expect(
      evaluatePurchaseThreeWayMatch({ purchase: BASE_PURCHASE, invoicedTotal: "47500.00", policy }),
    ).toMatchObject({
      status: "MATCHED",
      varianceAmount: "0.00",
      variancePercent: "0.00",
      unbilledReceivedValue: "0.00",
      withinTolerance: true,
    });

    expect(
      evaluatePurchaseThreeWayMatch({ purchase: BASE_PURCHASE, invoicedTotal: "40000.00", policy }),
    ).toMatchObject({
      status: "UNDER_BILLED",
      varianceAmount: "-7500.00",
      unbilledReceivedValue: "7500.00",
      withinTolerance: true,
    });

    // +800 MMK = 1.68% <= 2.00% tolerancePercent -> VARIANCE_WITHIN_TOLERANCE
    expect(
      evaluatePurchaseThreeWayMatch({ purchase: BASE_PURCHASE, invoicedTotal: "48300.00", policy }),
    ).toMatchObject({
      status: "VARIANCE_WITHIN_TOLERANCE",
      varianceAmount: "800.00",
      variancePercent: "1.68",
      withinTolerance: true,
    });

    // +2000 MMK = 4.21% > 2.00% and > 500.00 -> VARIANCE_EXCEEDED
    expect(
      evaluatePurchaseThreeWayMatch({ purchase: BASE_PURCHASE, invoicedTotal: "49500.00", policy }),
    ).toMatchObject({
      status: "VARIANCE_EXCEEDED",
      varianceAmount: "2000.00",
      variancePercent: "4.21",
      withinTolerance: false,
    });
  });

  it("blocks billing before GRN and requires override on over-billing when requireGrnBeforeBill is true", () => {
    const strictPolicy = {
      requireGrnBeforeBill: true,
      tolerancePercent: "1.00",
      toleranceAmount: "200.00",
    };

    const unreceivedPo = {
      ...BASE_PURCHASE,
      items: [{ ...BASE_PURCHASE.items[0]!, receivedQuantity: "0.0000" }],
    };

    const beforeGrn = evaluateCandidateSupplierInvoiceMatch({
      purchase: unreceivedPo,
      existingPurchaseInvoicedTotal: "0.00",
      candidateInvoiceTotal: "10000.00",
      policy: strictPolicy,
    });
    expect(beforeGrn.requiresGrnFirst).toBe(true);
    expect(beforeGrn.withinTolerance).toBe(false);

    const overBilledGrn = evaluateCandidateSupplierInvoiceMatch({
      purchase: BASE_PURCHASE,
      existingPurchaseInvoicedTotal: "0.00",
      candidateInvoiceTotal: "50000.00",
      linkedGrn: {
        receivedValue: "47500.00",
        existingInvoicedTotal: "0.00",
      },
      policy: strictPolicy,
    });
    expect(overBilledGrn.scope).toBe("GOODS_RECEIPT");
    expect(overBilledGrn.requiresOverride).toBe(true);
    expect(overBilledGrn.varianceAmount).toBe("2500.00");

    // When policy is disabled (default), over-billing still flags VARIANCE_EXCEEDED without blocking
    const advisoryPolicy = {
      requireGrnBeforeBill: false,
      tolerancePercent: "0.00",
      toleranceAmount: "0.00",
    };
    const advisoryResult = evaluateCandidateSupplierInvoiceMatch({
      purchase: BASE_PURCHASE,
      existingPurchaseInvoicedTotal: "0.00",
      candidateInvoiceTotal: "50000.00",
      policy: advisoryPolicy,
    });
    expect(advisoryResult.status).toBe("VARIANCE_EXCEEDED");
    expect(advisoryResult.requiresOverride).toBe(false);
  });
});
