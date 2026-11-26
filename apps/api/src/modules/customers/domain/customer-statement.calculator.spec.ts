import { describe, expect, it } from "vitest";
import { buildCustomerStatement } from "./customer-statement.calculator.js";

describe("buildCustomerStatement", () => {
  it("reconciles running balance with open AR minus store credit including overpayments and credit notes", () => {
    const report = buildCustomerStatement({
      customerId: "cust-1",
      customerCode: "CUST-001",
      customerName: "U Kyaw Contractor",
      phone: "09250000001",
      creditLimit: "500000.00",
      creditDays: 15,
      currentOutstandingAr: "0.00",
      currentAvailableCredit: "10000.00",
      currency: "MMK",
      currencyScale: 0,
      invoices: [
        {
          id: "inv-1",
          branchId: "b1",
          branchName: "Main Shop",
          invoiceNumber: "INV-2026-00001",
          originalInvoiceNumber: null,
          sourceType: "LIVE_SALE",
          issuedAt: new Date("2026-11-01T10:00:00Z"),
          dueAt: new Date("2026-11-16T10:00:00Z"),
          grandTotal: "60000.00",
          paidTotal: "60000.00",
          activeAllocatedTotal: "60000.00",
        },
        {
          id: "inv-2",
          branchId: "b1",
          branchName: "Main Shop",
          invoiceNumber: "INV-2026-00002",
          originalInvoiceNumber: null,
          sourceType: "LIVE_SALE",
          issuedAt: new Date("2026-11-05T10:00:00Z"),
          dueAt: new Date("2026-11-20T10:00:00Z"),
          grandTotal: "30000.00",
          paidTotal: "30000.00",
          activeAllocatedTotal: "30000.00",
        },
      ],
      payments: [
        {
          id: "pay-1",
          branchId: "b1",
          branchName: "Main Shop",
          paymentNumber: "PAY-2026-00001",
          paymentMethod: "CASH",
          amount: "100000.00", // 90k allocated + 10k overpayment store credit
          paidAt: new Date("2026-11-06T10:00:00Z"),
          referenceNo: null,
          notes: "Batch payment",
        },
      ],
      salesReturns: [],
    });

    expect(report.totalDebits).toBe("90000.00");
    expect(report.totalCredits).toBe("100000.00");
    expect(report.closingBalance).toBe("-10000.00");
  });
});
