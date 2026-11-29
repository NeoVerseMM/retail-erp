import { describe, expect, it } from "vitest";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculatePaymentUpdate,
  calculatePurchaseDraft,
  calculatePurchaseReturnPlan,
  calculateReceivePlan,
  calculateSupplierInvoiceDraft,
  calculateSupplierInvoicePaymentUpdate,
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
          conversionFactor: "90.0",
          unitCost: "49500.00",
          taxAmount: "0.00",
        },
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: false,
          orderedQuantity: "10",
          conversionFactor: "1.0",
          unitCost: "1500.00",
        },
      ],
      "4000.00",
    );

    expect(draft.subtotal).toBe("114000.00");
    expect(draft.discountAmount).toBe("4000.00");
    expect(draft.taxTotal).toBe("0.00");
    expect(draft.totalAmount).toBe("110000.00");
    expect(draft.outstandingAmount).toBe("110000.00");
    expect(draft.lines[0]?.baseQuantity).toBe("180.0000");

    expect(() =>
      calculatePurchaseDraft([
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: false,
          orderedQuantity: "1.5",
          conversionFactor: "1.0",
          unitCost: "1500.00",
        },
      ]),
    ).toThrow(ValidationDomainError);

    // Rejects >2dp unitCost and >4dp quantity
    expect(() =>
      calculatePurchaseDraft([
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: true,
          orderedQuantity: "1.12345",
          conversionFactor: "1.0",
          unitCost: "1500.00",
        },
      ]),
    ).toThrow(ValidationDomainError);

    const yardDraft = calculatePurchaseDraft(
      [
        {
          productId: "p1",
          unitId: "u-yard",
          unitAllowsDecimal: true,
          orderedQuantity: "3.25",
          conversionFactor: "0.9144",
          unitCost: "1350.00",
        },
      ],
      undefined,
      0,
    );
    expect(yardDraft.lines[0]?.baseQuantity).toBe("2.9718");
    expect(yardDraft.totalAmount).toBe("4388.00");

    expect(() =>
      calculatePurchaseDraft([
        {
          productId: "p2",
          unitId: "u-pcs",
          unitAllowsDecimal: false,
          orderedQuantity: "1",
          conversionFactor: "1.0",
          unitCost: "1500.123",
        },
      ]),
    ).toThrow(ValidationDomainError);
  });

  it("plans partial and full purchase receipts and rejects over-receiving", () => {
    const poState: LockedPurchaseState = {
      id: "po-1",
      status: "DRAFT",
      subtotal: "99000.00",
      discountAmount: "0.00",
      totalAmount: "99000.00",
      paidAmount: "0.00",
      outstandingAmount: "99000.00",
      items: [
        {
          id: "item-1",
          productId: "p1",
          unitId: "u-roll",
          unitAllowsDecimal: false,
          orderedQuantity: "2.0",
          receivedQuantity: "0.0",
          conversionFactor: "90.0",
          baseQuantity: "180.0",
          unitCost: "49500.00",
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
          items: [{ ...poState.items[0]!, receivedQuantity: "1.0" }],
        },
        [{ purchaseItemId: "item-1", quantityToReceive: "2" }],
      ),
    ).toThrow(ValidationDomainError);

    const remainingFull = calculateReceivePlan({
      ...poState,
      status: "PARTIALLY_RECEIVED",
      items: [{ ...poState.items[0]!, receivedQuantity: "1.0" }],
    });
    expect(remainingFull.nextStatus).toBe("RECEIVED");
    expect(remainingFull.instructions[0]?.incomingBaseQuantity).toBe("90.0000");
  });

  it("validates supplier payments and prevents overpayments or payments on cancelled POs", () => {
    const update = calculatePaymentUpdate(
      {
        status: "PARTIALLY_RECEIVED",
        totalAmount: "99000.00",
        paidAmount: "50000.00",
        outstandingAmount: "49000.00",
      },
      "49000.00",
    );
    expect(update).toEqual({
      normalizedAmount: "49000.00",
      nextPaidAmount: "99000.00",
      nextOutstandingAmount: "0.00",
    });

    expect(() =>
      calculatePaymentUpdate(
        {
          status: "DRAFT",
          totalAmount: "10000.00",
          paidAmount: "0.00",
          outstandingAmount: "10000.00",
        },
        "10001.00",
      ),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculatePaymentUpdate(
        {
          status: "PARTIALLY_RECEIVED",
          totalAmount: "10000.00",
          paidAmount: "0.00",
          outstandingAmount: "10000.00",
        },
        "1000.50",
        0,
      ),
    ).toThrow(ValidationDomainError);

    expect(
      calculatePaymentUpdate(
        {
          status: "PARTIALLY_RECEIVED",
          totalAmount: "10000.00",
          paidAmount: "0.00",
          outstandingAmount: "10000.00",
        },
        "1000.00",
        0,
      ).normalizedAmount,
    ).toBe("1000.00");

    expect(() =>
      calculatePaymentUpdate(
        {
          status: "CANCELLED",
          totalAmount: "10000.00",
          paidAmount: "0.00",
          outstandingAmount: "10000.00",
        },
        "5000.00",
      ),
    ).toThrow(ConflictDomainError);
  });

  it("validates supplier invoice totals, invoice payments, and purchase returns", () => {
    const invoiceDraft = calculateSupplierInvoiceDraft(
      {
        status: "PARTIALLY_RECEIVED",
        totalAmount: "99000.00",
        existingNonVoidedInvoicedTotal: "49500.00",
      },
      { subtotal: "49500.00", discountAmount: "0.00", taxTotal: "0.00" },
    );
    expect(invoiceDraft.totalAmount).toBe("49500.00");
    expect(invoiceDraft.outstandingAmount).toBe("49500.00");

    expect(() =>
      calculateSupplierInvoiceDraft(
        {
          status: "PARTIALLY_RECEIVED",
          totalAmount: "99000.00",
          existingNonVoidedInvoicedTotal: "60000.00",
        },
        { subtotal: "49500.00" },
      ),
    ).toThrow(ValidationDomainError);

    const invPayment = calculateSupplierInvoicePaymentUpdate(
      {
        id: "sinv-1",
        status: "OPEN",
        totalAmount: "49500.00",
        paidAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: "49500.00",
      },
      "49500.00",
    );
    expect(invPayment).toEqual({
      normalizedAmount: "49500.00",
      nextPaidAmount: "49500.00",
      nextOutstandingAmount: "0.00",
      nextStatus: "PAID",
    });

    const receivedPo: LockedPurchaseState = {
      id: "po-2",
      status: "RECEIVED",
      subtotal: "99000.00",
      discountAmount: "0.00",
      totalAmount: "99000.00",
      paidAmount: "50000.00",
      returnedAmount: "0.00",
      creditedAmount: "0.00",
      outstandingAmount: "49000.00",
      items: [
        {
          id: "item-1",
          productId: "p1",
          unitId: "u-roll",
          unitAllowsDecimal: false,
          orderedQuantity: "2.0",
          receivedQuantity: "2.0",
          returnedQuantity: "0.0",
          conversionFactor: "90.0",
          baseQuantity: "180.0",
          unitCost: "49500.00",
          taxAmount: "0.00",
          lineTotal: "99000.00",
        },
      ],
    };

    const returnPlan = calculatePurchaseReturnPlan(
      receivedPo,
      [{ purchaseItemId: "item-1", quantityToReturn: "1" }],
      "Damaged insulation on roll",
      {
        id: "sinv-open",
        status: "OPEN",
        totalAmount: "99000.00",
        paidAmount: "50000.00",
        creditedAmount: "0.00",
        outstandingAmount: "49000.00",
      },
    );
    expect(returnPlan.totalReturnAmount).toBe("49500.00");
    expect(returnPlan.apCreditApplied).toBe("49000.00");
    expect(returnPlan.refundDueAmount).toBe("500.00");
    expect(returnPlan.nextPurchaseReturnedAmount).toBe("49500.00");
    expect(returnPlan.nextPurchaseCreditedAmount).toBe("49000.00");
    expect(returnPlan.nextPurchaseOutstandingAmount).toBe("0.00");
    expect(returnPlan.lines[0]?.baseQuantity).toBe("90.0000");
    expect(returnPlan.lines[0]?.baseUnitCost).toBe("550.0000");
    expect(returnPlan.invoiceCreditUpdate).toEqual({
      supplierInvoiceId: "sinv-open",
      nextCreditedAmount: "49000.00",
      nextOutstandingAmount: "0.00",
      nextStatus: "PAID",
    });

    expect(() =>
      calculatePurchaseReturnPlan(
        receivedPo,
        [{ purchaseItemId: "item-1", quantityToReturn: "3" }],
        "Over return",
      ),
    ).toThrow(ValidationDomainError);
  });
});
