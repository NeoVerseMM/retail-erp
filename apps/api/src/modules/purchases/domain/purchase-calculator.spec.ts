import { describe, expect, it } from "vitest";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculatePaymentUpdate,
  calculatePurchaseDraft,
  calculateReceivePlan,
  type LockedPurchaseState,
} from "./purchase-calculator.js";

describe("purchase-calculator domain rules", () => {
  it("calculates draft totals and enforces integer rules for non-decimal units", () => {
    const draft = calculatePurchaseDraft(
      [
        {
          productId: "p1",
          unitId: "u-roll",
          unitAllowsDecimal: false,
          orderedQuantity: "2",
          conversionFactor: "90.0000",
          unitCost: "49500.0000",
          taxAmount: "0.0000",
        },
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: false,
          orderedQuantity: "10",
          conversionFactor: "1.0000",
          unitCost: "1500.0000",
        },
      ],
      "4000.0000",
    );

    expect(draft.subtotal).toBe("114000.0000");
    expect(draft.discountAmount).toBe("4000.0000");
    expect(draft.taxTotal).toBe("0.0000");
    expect(draft.totalAmount).toBe("110000.0000");
    expect(draft.outstandingAmount).toBe("110000.0000");
    expect(draft.lines[0]?.baseQuantity).toBe("180.0000");

    expect(() =>
      calculatePurchaseDraft([
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: false,
          orderedQuantity: "1.5",
          conversionFactor: "1.0000",
          unitCost: "1500.0000",
        },
      ]),
    ).toThrow(ValidationDomainError);
  });

  it("plans partial and full purchase receipts and rejects over-receiving", () => {
    const poState: LockedPurchaseState = {
      id: "po-1",
      status: "DRAFT",
      subtotal: "99000.0000",
      discountAmount: "0.0000",
      totalAmount: "99000.0000",
      paidAmount: "0.0000",
      outstandingAmount: "99000.0000",
      items: [
        {
          id: "item-1",
          productId: "p1",
          unitId: "u-roll",
          unitAllowsDecimal: false,
          orderedQuantity: "2.0000",
          receivedQuantity: "0.0000",
          conversionFactor: "90.0000",
          baseQuantity: "180.0000",
          unitCost: "49500.0000",
        },
      ],
    };

    const partial = calculateReceivePlan(poState, [
      { purchaseItemId: "item-1", quantityToReceive: "1" },
    ]);
    expect(partial.nextStatus).toBe("PARTIALLY_RECEIVED");
    expect(partial.instructions[0]).toMatchObject({
      nextReceivedQuantity: "1.0000",
      incomingBaseQuantity: "90.0000",
      incomingBaseUnitCost: "550.0000",
    });

    expect(() =>
      calculateReceivePlan(
        {
          ...poState,
          status: "PARTIALLY_RECEIVED",
          items: [{ ...poState.items[0]!, receivedQuantity: "1.0000" }],
        },
        [{ purchaseItemId: "item-1", quantityToReceive: "2" }],
      ),
    ).toThrow(ValidationDomainError);

    const remainingFull = calculateReceivePlan({
      ...poState,
      status: "PARTIALLY_RECEIVED",
      items: [{ ...poState.items[0]!, receivedQuantity: "1.0000" }],
    });
    expect(remainingFull.nextStatus).toBe("RECEIVED");
    expect(remainingFull.instructions[0]?.incomingBaseQuantity).toBe("90.0000");
  });

  it("validates supplier payments and prevents overpayments or payments on cancelled POs", () => {
    const update = calculatePaymentUpdate(
      {
        status: "PARTIALLY_RECEIVED",
        totalAmount: "99000.0000",
        paidAmount: "50000.0000",
        outstandingAmount: "49000.0000",
      },
      "49000.0000",
    );
    expect(update).toEqual({
      normalizedAmount: "49000.0000",
      nextPaidAmount: "99000.0000",
      nextOutstandingAmount: "0.0000",
    });

    expect(() =>
      calculatePaymentUpdate(
        {
          status: "DRAFT",
          totalAmount: "10000.0000",
          paidAmount: "0.0000",
          outstandingAmount: "10000.0000",
        },
        "10001.0000",
      ),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculatePaymentUpdate(
        {
          status: "CANCELLED",
          totalAmount: "10000.0000",
          paidAmount: "0.0000",
          outstandingAmount: "10000.0000",
        },
        "5000.0000",
      ),
    ).toThrow(ConflictDomainError);
  });
});
