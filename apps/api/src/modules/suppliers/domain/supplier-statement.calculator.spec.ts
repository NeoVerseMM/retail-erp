import { describe, expect, it } from "vitest";
import { buildSupplierStatement } from "./supplier-statement.calculator.js";

describe("buildSupplierStatement", () => {
  it("calculates chronological opening, running, and closing AP balances without double-counting invoiced POs", () => {
    const statement = buildSupplierStatement(
      {
        supplierId: "sup-1",
        supplierCode: "SUP-001",
        supplierName: "Yangon Cable",
        paymentTermsDays: 30,
        currentApBalance: "35000.00",
        currency: "MMK",
        currencyScale: 0,
        purchases: [
          {
            id: "po-1",
            branchId: "b1",
            branchName: "Main Shop",
            purchaseNumber: "PO-2026-00001",
            purchasedAt: new Date("2026-10-01T00:00:00Z"),
            dueAt: new Date("2026-10-31T00:00:00Z"),
            totalAmount: "100000.00",
            supplierInvoices: [
              {
                id: "sinv-1",
                branchId: "b1",
                branchName: "Main Shop",
                invoiceNumber: "SINV-2026-00001",
                supplierReferenceNo: "BILL-101",
                invoiceDate: new Date("2026-10-02T00:00:00Z"),
                dueDate: new Date("2026-11-01T00:00:00Z"),
                totalAmount: "100000.00",
                status: "PARTIALLY_PAID",
              },
            ],
          },
          {
            id: "po-2",
            branchId: "b1",
            branchName: "Main Shop",
            purchaseNumber: "PO-2026-00002",
            purchasedAt: new Date("2026-11-05T00:00:00Z"),
            dueAt: new Date("2026-12-05T00:00:00Z"),
            totalAmount: "20000.00",
            supplierInvoices: [],
          },
        ],
        supplierPayments: [
          {
            id: "spay-1",
            branchId: "b1",
            branchName: "Main Shop",
            paymentNumber: "SPAY-2026-00001",
            paymentMethod: "CASH",
            totalAmount: "70000.00",
            paidAt: new Date("2026-11-10T00:00:00Z"),
            referenceNo: null,
            notes: "Partial batch payment",
          },
        ],
        standalonePurchasePayments: [
          {
            id: "pp-1",
            branchId: "b1",
            branchName: "Main Shop",
            purchaseNumber: "PO-2026-00001",
            paymentMethod: "BANK_TRANSFER",
            amount: "10000.00",
            paidAt: new Date("2026-10-15T00:00:00Z"),
            referenceNo: "TX-15",
            notes: null,
          },
        ],
        purchaseReturns: [
          {
            id: "pret-1",
            branchId: "b1",
            branchName: "Main Shop",
            returnNumber: "PRET-2026-00001",
            returnedAt: new Date("2026-11-12T00:00:00Z"),
            apCreditApplied: "5000.00",
            reason: "Damaged reel",
          },
        ],
      },
      "2026-11-01",
      "2026-11-30",
    );

    // Pre-Nov: +100000 (SINV-1) - 10000 (TX-15) = 90000.00 opening
    expect(statement.openingBalance).toBe("90000.00");
    expect(statement.totalDebits).toBe("20000.00");
    expect(statement.totalCredits).toBe("75000.00");
    expect(statement.closingBalance).toBe("35000.00");
    expect(statement.entries).toHaveLength(3);
  });
});
