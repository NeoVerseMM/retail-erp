import { describe, expect, it } from "vitest";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculateSalesReturn,
  computeSalesReturnItemsHash,
  type ReturnableInvoiceSnapshot,
} from "./sales-return-calculator.js";

function makeInvoice(overrides?: Partial<ReturnableInvoiceSnapshot>): ReturnableInvoiceSnapshot {
  return {
    id: "01930000-0000-7000-8000-000000000101",
    branchId: "01930000-0000-7000-8000-000000000001",
    customerId: "01930000-0000-7000-8000-000000000002",
    customerIsWalkIn: false,
    status: "FINALIZED",
    grandTotal: "4500.00",
    paidTotal: "2000.00",
    creditedTotal: "0.00",
    returnedTotal: "0.00",
    outstandingAmount: "2500.00",
    items: [
      {
        id: "item-1",
        productId: "prod-1",
        unitId: "unit-pcs",
        unitAllowsDecimal: false,
        quantity: "3.0",
        conversionFactor: "1.0",
        baseQuantity: "3.0",
        actualUnitPrice: "1500.00",
        discountAmount: "200.00",
        taxAmount: "200.00",
        lineTotal: "4500.00",
        alreadyReturnedQuantity: "0.0",
        alreadyReturnedBaseQuantity: "0.0",
        alreadyReturnedDiscount: "0.00",
        alreadyReturnedTax: "0.00",
        alreadyReturnedLineTotal: "0.00",
      },
    ],
    ...overrides,
  };
}

describe("sales-return-calculator domain rules", () => {
  it("prorates partial returns and closes exact remainder on final return without drift", () => {
    const step1 = calculateSalesReturn({
      invoice: makeInvoice(),
      requestedItems: [{ invoiceItemId: "item-1", quantity: "1" }],
      settlementType: "CREDIT_NOTE",
    });
    expect(step1.totalRefundAmount).toBe("1500.00");
    expect(step1.arCreditApplied).toBe("1500.00");
    expect(step1.netSettlementAmount).toBe("0.00");
    expect(step1.nextOutstandingAmount).toBe("1000.00");

    const invoiceAfterStep1 = makeInvoice({
      returnedTotal: step1.nextReturnedTotal,
      creditedTotal: step1.nextCreditedTotal,
      outstandingAmount: step1.nextOutstandingAmount,
      items: [
        {
          id: "item-1",
          productId: "prod-1",
          unitId: "unit-pcs",
          unitAllowsDecimal: false,
          quantity: "3.0",
          conversionFactor: "1.0",
          baseQuantity: "3.0",
          actualUnitPrice: "1500.00",
          discountAmount: "200.00",
          taxAmount: "200.00",
          lineTotal: "4500.00",
          alreadyReturnedQuantity: "1.0",
          alreadyReturnedBaseQuantity: step1.lines[0]!.baseQuantity,
          alreadyReturnedDiscount: step1.lines[0]!.discountRefundAmount,
          alreadyReturnedTax: step1.lines[0]!.taxRefundAmount,
          alreadyReturnedLineTotal: step1.lines[0]!.lineTotal,
        },
      ],
    });

    const step2 = calculateSalesReturn({
      invoice: invoiceAfterStep1,
      requestedItems: [{ invoiceItemId: "item-1", quantity: "2" }],
      settlementType: "CREDIT_NOTE",
    });

    expect(step2.totalRefundAmount).toBe("3000.00");
    expect(step2.arCreditApplied).toBe("1000.00");
    expect(step2.netSettlementAmount).toBe("2000.00");
    expect(step2.nextReturnedTotal).toBe("4500.00");
    expect(step2.nextCreditedTotal).toBe("2500.00");
    expect(step2.nextOutstandingAmount).toBe("0.00");
  });

  it("blocks returns on non-finalized invoices and CREDIT_NOTE net refund on walk-in customers", () => {
    expect(() =>
      calculateSalesReturn({
        invoice: makeInvoice({ status: "VOIDED" }),
        requestedItems: [{ invoiceItemId: "item-1", quantity: "1" }],
        settlementType: "CASH_REFUND",
      }),
    ).toThrow(ConflictDomainError);

    expect(() =>
      calculateSalesReturn({
        invoice: makeInvoice({
          customerIsWalkIn: true,
          paidTotal: "4500.00",
          outstandingAmount: "0.00",
        }),
        requestedItems: [{ invoiceItemId: "item-1", quantity: "1" }],
        settlementType: "CREDIT_NOTE",
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      calculateSalesReturn({
        invoice: makeInvoice(),
        requestedItems: [{ invoiceItemId: "item-1", quantity: "1.25" }],
        settlementType: "CASH_REFUND",
      }),
    ).toThrow(ValidationDomainError);

    expect(computeSalesReturnItemsHash([{ invoiceItemId: "item-1", quantity: "3.25" }])).toBe(
      computeSalesReturnItemsHash([{ invoiceItemId: "item-1", quantity: "3.2500" }]),
    );
  });

  it("formats over-return validation errors up to 2 decimal places with the item descriptionSnapshot", () => {
    expect(() =>
      calculateSalesReturn({
        invoice: makeInvoice({
          items: [
            {
              ...makeInvoice().items[0]!,
              descriptionSnapshot: "12mm Phclip / 12mm Phclip Cable Clip",
              unitAllowsDecimal: true,
              quantity: "1.2500",
              alreadyReturnedQuantity: "0.0000",
            },
          ],
        }),
        requestedItems: [{ invoiceItemId: "item-1", quantity: "5" }],
        settlementType: "CREDIT_NOTE",
      }),
    ).toThrow(
      'Return quantity (5) exceeds remaining returnable quantity (1.25) for item "12mm Phclip / 12mm Phclip Cable Clip".',
    );
  });
});
