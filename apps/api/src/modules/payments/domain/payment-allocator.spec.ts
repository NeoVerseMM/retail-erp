import { describe, expect, it } from "vitest";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  type AllocationInvoiceSnapshot,
  planAutoAllocationsOldestFirst,
  planCreditNoteConsumption,
  planExistingPaymentAllocation,
  validatePaymentAllocationPlan,
} from "./payment-allocator.js";

const CUST_ID = "01930000-0000-7000-8000-000000000010";
const INV_1 = "01930000-0000-7000-8000-000000000101";
const INV_2 = "01930000-0000-7000-8000-000000000102";

function makeInvoices(): ReadonlyMap<string, AllocationInvoiceSnapshot> {
  return new Map([
    [
      INV_1,
      {
        id: INV_1,
        customerId: CUST_ID,
        status: "FINALIZED",
        grandTotal: "5000.00",
        paidTotal: "0.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: "5000.00",
      },
    ],
    [
      INV_2,
      {
        id: INV_2,
        customerId: CUST_ID,
        status: "FINALIZED",
        grandTotal: "3000.00",
        paidTotal: "1000.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: "2000.00",
      },
    ],
  ]);
}

describe("payment-allocator domain rules", () => {
  it("plans multi-invoice allocation with overpayment remainder for named customers", () => {
    const plan = validatePaymentAllocationPlan({
      paymentMethod: "BANK_TRANSFER",
      amount: "8000",
      customerId: CUST_ID,
      customerIsWalkIn: false,
      allocations: [
        { invoiceId: INV_2, amount: "2000" },
        { invoiceId: INV_1, amount: "5000" },
      ],
      invoiceById: makeInvoices(),
    });

    expect(plan.normalizedAmount).toBe("8000.00");
    expect(plan.totalAllocated).toBe("7000.00");
    expect(plan.unallocatedAmount).toBe("1000.00");
    expect(plan.resolvedAllocations).toEqual([
      {
        invoiceId: INV_1,
        allocatedAmount: "5000.00",
        nextPaidTotal: "5000.00",
        nextOutstandingAmount: "0.00",
      },
      {
        invoiceId: INV_2,
        allocatedAmount: "2000.00",
        nextPaidTotal: "3000.00",
        nextOutstandingAmount: "0.00",
      },
    ]);
  });

  it("blocks walk-in overpayments, credit-note overpayments, and invalid LOYALTY redemptions", () => {
    expect(() =>
      validatePaymentAllocationPlan({
        paymentMethod: "CASH",
        amount: "5500",
        customerId: CUST_ID,
        customerIsWalkIn: true,
        allocations: [{ invoiceId: INV_1, amount: "5000" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      validatePaymentAllocationPlan({
        paymentMethod: "CREDIT_NOTE",
        amount: "5500",
        customerId: CUST_ID,
        customerIsWalkIn: false,
        allocations: [{ invoiceId: INV_1, amount: "5000" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);

    // LOYALTY blocked for walk-in customer
    expect(() =>
      validatePaymentAllocationPlan({
        paymentMethod: "LOYALTY",
        amount: "1000",
        customerId: CUST_ID,
        customerIsWalkIn: true,
        allocations: [{ invoiceId: INV_1, amount: "1000" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);

    // LOYALTY blocked when unallocated remainder exists
    expect(() =>
      validatePaymentAllocationPlan({
        paymentMethod: "LOYALTY",
        amount: "1500",
        customerId: CUST_ID,
        customerIsWalkIn: false,
        allocations: [{ invoiceId: INV_1, amount: "1000" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);

    // Reject payment amounts exceeding 2 decimal places
    expect(() =>
      validatePaymentAllocationPlan({
        paymentMethod: "CASH",
        amount: "1000.123",
        customerId: CUST_ID,
        customerIsWalkIn: false,
        allocations: [{ invoiceId: INV_1, amount: "1000" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);

    // Valid full-allocated LOYALTY tender plan succeeds
    const loyaltyPlan = validatePaymentAllocationPlan({
      paymentMethod: "LOYALTY",
      amount: "1000",
      customerId: CUST_ID,
      customerIsWalkIn: false,
      allocations: [{ invoiceId: INV_1, amount: "1000" }],
      invoiceById: makeInvoices(),
    });
    expect(loyaltyPlan.unallocatedAmount).toBe("0.00");
  });

  it("allocates customer credits FIFO and rejects insufficient credit balances", () => {
    const usages = planCreditNoteConsumption(
      [
        {
          id: "c1",
          sourceType: "SALES_RETURN",
          sourceId: "r1",
          remainingAmount: "1500.00",
        },
        {
          id: "c2",
          sourceType: "OVERPAYMENT",
          sourceId: "p1",
          remainingAmount: "2000.00",
        },
      ],
      "2500",
    );

    expect(usages).toEqual([
      {
        creditId: "c1",
        sourceType: "SALES_RETURN",
        sourceId: "r1",
        amountUsed: "1500.00",
        nextRemainingAmount: "0.00",
      },
      {
        creditId: "c2",
        sourceType: "OVERPAYMENT",
        sourceId: "p1",
        amountUsed: "1000.00",
        nextRemainingAmount: "1000.00",
      },
    ]);

    expect(() =>
      planCreditNoteConsumption(
        [{ id: "c1", sourceType: "SALES_RETURN", sourceId: "r1", remainingAmount: "100.00" }],
        "200",
      ),
    ).toThrow(ValidationDomainError);
  });

  it("blocks existing payment allocation if linked overpayment credit was already spent", () => {
    expect(() =>
      planExistingPaymentAllocation({
        paymentStatus: "POSTED",
        availableUnallocatedAmount: "1000.00",
        linkedOverpaymentCreditRemaining: "400.00",
        customerId: CUST_ID,
        allocations: [{ invoiceId: INV_1, amount: "500.00" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ConflictDomainError);
    expect(() =>
      planExistingPaymentAllocation({
        paymentStatus: "POSTED",
        availableUnallocatedAmount: "0.00",
        linkedOverpaymentCreditRemaining: "0.00",
        customerId: CUST_ID,
        allocations: [{ invoiceId: INV_1, amount: "100.00" }],
        invoiceById: makeInvoices(),
      }),
    ).toThrow(ValidationDomainError);
  });

  it("auto-allocates oldest-due invoices first and leaves overpayment remainder when exceeding total open AR", () => {
    const planned = planAutoAllocationsOldestFirst(
      [
        {
          id: INV_2,
          customerId: CUST_ID,
          status: "FINALIZED",
          grandTotal: "40000.00",
          paidTotal: "0.00",
          creditedTotal: "0.00",
          returnedTotal: "0.00",
          outstandingAmount: "40000.00",
          issuedAt: new Date("2026-11-05T00:00:00Z"),
          dueAt: new Date("2026-11-20T00:00:00Z"),
        },
        {
          id: INV_1,
          customerId: CUST_ID,
          status: "FINALIZED",
          grandTotal: "60000.00",
          paidTotal: "0.00",
          creditedTotal: "0.00",
          returnedTotal: "0.00",
          outstandingAmount: "60000.00",
          issuedAt: new Date("2026-11-01T00:00:00Z"),
          dueAt: new Date("2026-11-16T00:00:00Z"),
        },
      ],
      "90000.00",
    );

    expect(planned).toEqual([
      { invoiceId: INV_1, amount: "60000.00" },
      { invoiceId: INV_2, amount: "30000.00" },
    ]);
  });
});
