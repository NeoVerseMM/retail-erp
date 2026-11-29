import { describe, expect, it } from "vitest";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  type LockedSupplierInvoiceForPayment,
  planMultiInvoiceSupplierPayment,
} from "./supplier-payment-planner.js";

function makeInvoice(
  overrides: Partial<LockedSupplierInvoiceForPayment>,
): LockedSupplierInvoiceForPayment {
  return {
    id: "inv-1",
    tenantId: "tenant-1",
    branchId: "branch-1",
    supplierId: "sup-1",
    purchaseId: "po-1",
    purchaseNumber: "PO-2026-00001",
    invoiceNumber: "SINV-2026-00001",
    supplierReferenceNo: "BILL-1",
    status: "OPEN",
    invoiceDate: new Date("2026-10-01T00:00:00Z"),
    dueDate: new Date("2026-10-31T00:00:00Z"),
    totalAmount: "50000.00",
    paidAmount: "0.00",
    creditedAmount: "0.00",
    outstandingAmount: "50000.00",
    ...overrides,
  };
}

describe("planMultiInvoiceSupplierPayment", () => {
  it("auto-allocates oldest due invoice first and aggregates same-PO balances cleanly", () => {
    const invLater = makeInvoice({
      id: "inv-b",
      invoiceNumber: "SINV-2026-00002",
      purchaseId: "po-1",
      dueDate: new Date("2026-11-15T00:00:00Z"),
      totalAmount: "60000.00",
      outstandingAmount: "60000.00",
    });
    const invEarlier = makeInvoice({
      id: "inv-a",
      invoiceNumber: "SINV-2026-00001",
      purchaseId: "po-1",
      dueDate: new Date("2026-10-20T00:00:00Z"),
      totalAmount: "40000.00",
      outstandingAmount: "40000.00",
    });

    const plan = planMultiInvoiceSupplierPayment({
      amount: "70000.00",
      supplierId: "sup-1",
      autoAllocate: true,
      allocations: [],
      lockedInvoicesById: new Map(),
      candidateOpenInvoicesSorted: [invLater, invEarlier],
      lockedPurchasesById: new Map([
        [
          "po-1",
          {
            id: "po-1",
            status: "RECEIVED",
            totalAmount: "100000.00",
            paidAmount: "0.00",
            creditedAmount: "0.00",
            outstandingAmount: "100000.00",
          },
        ],
      ]),
    });

    expect(plan.normalizedTotalAmount).toBe("70000.00");
    expect(plan.invoiceUpdates).toEqual([
      {
        supplierInvoiceId: "inv-a",
        purchaseId: "po-1",
        allocatedAmount: "40000.00",
        nextPaidAmount: "40000.00",
        nextOutstandingAmount: "0.00",
        nextStatus: "PAID",
      },
      {
        supplierInvoiceId: "inv-b",
        purchaseId: "po-1",
        allocatedAmount: "30000.00",
        nextPaidAmount: "30000.00",
        nextOutstandingAmount: "30000.00",
        nextStatus: "PARTIALLY_PAID",
      },
    ]);
    expect(plan.purchaseUpdates).toEqual([
      {
        purchaseId: "po-1",
        totalAllocatedAmount: "70000.00",
        nextPaidAmount: "70000.00",
        nextOutstandingAmount: "30000.00",
      },
    ]);
  });

  it("allocates explicit split payments across two distinct purchase orders", () => {
    const inv1 = makeInvoice({
      id: "inv-1",
      purchaseId: "po-1",
      totalAmount: "50000.00",
      outstandingAmount: "50000.00",
    });
    const inv2 = makeInvoice({
      id: "inv-2",
      purchaseId: "po-2",
      invoiceNumber: "SINV-2026-00002",
      totalAmount: "80000.00",
      paidAmount: "20000.00",
      outstandingAmount: "60000.00",
    });

    const plan = planMultiInvoiceSupplierPayment({
      amount: "75000.00",
      supplierId: "sup-1",
      autoAllocate: false,
      allocations: [
        { supplierInvoiceId: "inv-1", amount: "50000.00" },
        { supplierInvoiceId: "inv-2", amount: "25000.00" },
      ],
      lockedInvoicesById: new Map([
        ["inv-1", inv1],
        ["inv-2", inv2],
      ]),
      candidateOpenInvoicesSorted: [],
      lockedPurchasesById: new Map([
        [
          "po-1",
          {
            id: "po-1",
            status: "RECEIVED",
            totalAmount: "50000.00",
            paidAmount: "0.00",
            creditedAmount: "0.00",
            outstandingAmount: "50000.00",
          },
        ],
        [
          "po-2",
          {
            id: "po-2",
            status: "RECEIVED",
            totalAmount: "80000.00",
            paidAmount: "20000.00",
            creditedAmount: "0.00",
            outstandingAmount: "60000.00",
          },
        ],
      ]),
    });

    expect(plan.purchaseUpdates).toEqual([
      {
        purchaseId: "po-1",
        totalAllocatedAmount: "50000.00",
        nextPaidAmount: "50000.00",
        nextOutstandingAmount: "0.00",
      },
      {
        purchaseId: "po-2",
        totalAllocatedAmount: "25000.00",
        nextPaidAmount: "45000.00",
        nextOutstandingAmount: "35000.00",
      },
    ]);
  });

  it("rejects mismatched explicit sum, auto overpayment, and voided invoice", () => {
    const inv1 = makeInvoice({ id: "inv-1", outstandingAmount: "40000.00" });
    const voidedInv = makeInvoice({ id: "inv-void", status: "VOIDED", outstandingAmount: "0.00" });

    expect(() =>
      planMultiInvoiceSupplierPayment({
        amount: "50000.00",
        supplierId: "sup-1",
        autoAllocate: false,
        allocations: [{ supplierInvoiceId: "inv-1", amount: "40000.00" }],
        lockedInvoicesById: new Map([["inv-1", inv1]]),
        candidateOpenInvoicesSorted: [],
        lockedPurchasesById: new Map(),
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      planMultiInvoiceSupplierPayment({
        amount: "50000.00",
        supplierId: "sup-1",
        autoAllocate: true,
        allocations: [],
        lockedInvoicesById: new Map(),
        candidateOpenInvoicesSorted: [inv1],
        lockedPurchasesById: new Map(),
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      planMultiInvoiceSupplierPayment({
        amount: "1000.50",
        supplierId: "sup-1",
        autoAllocate: true,
        allocations: [],
        lockedInvoicesById: new Map(),
        candidateOpenInvoicesSorted: [inv1],
        lockedPurchasesById: new Map(),
        currencyScale: 0,
      }),
    ).toThrow(ValidationDomainError);

    expect(() =>
      planMultiInvoiceSupplierPayment({
        amount: "10000.00",
        supplierId: "sup-1",
        autoAllocate: false,
        allocations: [{ supplierInvoiceId: "inv-void", amount: "10000.00" }],
        lockedInvoicesById: new Map([["inv-void", voidedInv]]),
        candidateOpenInvoicesSorted: [],
        lockedPurchasesById: new Map(),
      }),
    ).toThrow(ConflictDomainError);
  });
});
