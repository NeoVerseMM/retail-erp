import { describe, expect, it } from "vitest";
import {
  classifyReceiveInputs,
  computeGrnItemsTotal,
  computeRemainingLineQuantity,
  derivePurchaseWorkflowState,
} from "./purchase-workflow-helpers";

describe("purchase-workflow-helpers", () => {
  it("computes remaining line quantity and GRN total with exact decimal precision", () => {
    expect(computeRemainingLineQuantity("10.0", "4.5")).toBe("5.5000");
    expect(computeRemainingLineQuantity("10.0", "10.0")).toBe("0");
    expect(computeGrnItemsTotal([{ lineTotal: "125000.00" }, { lineTotal: "42500.50" }], 2)).toBe(
      "167500.50",
    );
  });

  it("classifies empty inputs as Full Receive, partial inputs as Partial Receive, and excess as Invalid", () => {
    const items = [
      { id: "line-1", orderedQuantity: "10", receivedQuantity: "0" },
      { id: "line-2", orderedQuantity: "5", receivedQuantity: "2" },
    ];

    // Blank inputs -> backend receives all remaining across both lines
    expect(classifyReceiveInputs(items, {})).toEqual({
      mode: "FULL",
      linesReceivingCount: 2,
      remainingLinesCount: 2,
    });

    // Partial qty on one line -> Partial Receive
    expect(classifyReceiveInputs(items, { "line-1": "4" })).toEqual({
      mode: "PARTIAL",
      linesReceivingCount: 1,
      remainingLinesCount: 2,
    });

    // Exact remaining on every open line -> Full Receive
    expect(classifyReceiveInputs(items, { "line-1": "10", "line-2": "3" })).toEqual({
      mode: "FULL",
      linesReceivingCount: 2,
      remainingLinesCount: 2,
    });

    // Over-receiving -> Invalid
    expect(classifyReceiveInputs(items, { "line-2": "4" }).mode).toBe("INVALID");
  });

  it("derives next recommended workflow action across PO -> GRN -> Bill -> Payment lifecycle", () => {
    // 1. Unapproved Draft PO
    const unapproved = derivePurchaseWorkflowState(
      {
        status: "DRAFT",
        approvedAt: null,
        totalAmount: "500000.00",
        paidAmount: "0.00",
        outstandingAmount: "500000.00",
        goodsReceiptsCount: 0,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "0" }],
        supplierInvoices: [],
      },
      2,
    );
    expect(unapproved.nextAction).toBe("APPROVE_PO");
    expect(unapproved.poStep).toBe("current");

    // 2. Approved Draft PO awaiting first GRN
    const approvedDraft = derivePurchaseWorkflowState(
      {
        status: "DRAFT",
        approvedAt: "2026-11-30T10:00:00.000Z",
        totalAmount: "500000.00",
        paidAmount: "0.00",
        outstandingAmount: "500000.00",
        goodsReceiptsCount: 0,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "0" }],
        supplierInvoices: [],
      },
      2,
    );
    expect(approvedDraft.nextAction).toBe("RECEIVE_GOODS");
    expect(approvedDraft.poStep).toBe("done");
    expect(approvedDraft.grnStep).toBe("current");

    // 3. Partially received PO
    const partial = derivePurchaseWorkflowState(
      {
        status: "PARTIALLY_RECEIVED",
        approvedAt: "2026-11-30T10:00:00.000Z",
        totalAmount: "500000.00",
        paidAmount: "0.00",
        outstandingAmount: "500000.00",
        goodsReceiptsCount: 1,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "4" }],
        supplierInvoices: [],
      },
      2,
    );
    expect(partial.nextAction).toBe("RECEIVE_REMAINING");

    // 3b. Unapproved partially received legacy/seeded PO surfaces APPROVE_PO so it is never trapped
    const unapprovedPartial = derivePurchaseWorkflowState(
      {
        status: "PARTIALLY_RECEIVED",
        approvedAt: null,
        totalAmount: "500000.00",
        paidAmount: "0.00",
        outstandingAmount: "500000.00",
        goodsReceiptsCount: 1,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "4" }],
        supplierInvoices: [],
      },
      2,
    );
    expect(unapprovedPartial.nextAction).toBe("APPROVE_PO");

    // 4. Fully received, no supplier bill recorded yet, unpaid
    const receivedUnbilled = derivePurchaseWorkflowState(
      {
        status: "RECEIVED",
        approvedAt: "2026-11-30T10:00:00.000Z",
        totalAmount: "500000.00",
        paidAmount: "0.00",
        outstandingAmount: "500000.00",
        goodsReceiptsCount: 1,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "10" }],
        supplierInvoices: [],
      },
      2,
    );
    expect(receivedUnbilled.nextAction).toBe("RECORD_BILL_OR_PAY");
    expect(receivedUnbilled.unbilledAmount).toBe("500000.00");

    // 5. Fully received + billed, waiting payment
    const receivedBilled = derivePurchaseWorkflowState(
      {
        status: "RECEIVED",
        approvedAt: "2026-11-30T10:00:00.000Z",
        totalAmount: "500000.00",
        paidAmount: "200000.00",
        outstandingAmount: "300000.00",
        goodsReceiptsCount: 1,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "10" }],
        supplierInvoices: [
          { status: "PARTIALLY_PAID", totalAmount: "500000.00", outstandingAmount: "300000.00" },
        ],
      },
      2,
    );
    expect(receivedBilled.nextAction).toBe("PAY_SUPPLIER");
    expect(receivedBilled.unbilledAmount).toBe("0.00");
    expect(receivedBilled.billStep).toBe("done");
    expect(receivedBilled.payStep).toBe("current");

    // 6. Settled
    const settled = derivePurchaseWorkflowState(
      {
        status: "RECEIVED",
        approvedAt: "2026-11-30T10:00:00.000Z",
        totalAmount: "500000.00",
        paidAmount: "500000.00",
        outstandingAmount: "0.00",
        goodsReceiptsCount: 1,
        items: [{ id: "1", orderedQuantity: "10", receivedQuantity: "10" }],
        supplierInvoices: [{ status: "PAID", totalAmount: "500000.00", outstandingAmount: "0.00" }],
      },
      2,
    );
    expect(settled.nextAction).toBe("COMPLETED");
    expect(settled.payStep).toBe("done");
  });
});
