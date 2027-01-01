import { addMoney, compareDecimal } from "@retail-erp/shared-utils";
import { describe, expect, it } from "vitest";
import {
  buildReversingJournalLines,
  planCashMovementJournalLines,
  planCashVarianceJournalLines,
  planCustomerPaymentJournalLines,
  planExpenseJournalLines,
  planGoodsReceiptJournalLines,
  planInvoiceJournalLines,
  planPurchaseReturnJournalLines,
  planSalesReturnJournalLines,
  planStockAdjustmentJournalLines,
  planSupplierPaymentJournalLines,
  type SystemJournalLineSpec,
  validateAndBalanceJournalLines,
} from "./journal-engine.js";

function assertBalancedSpecs(specs: readonly SystemJournalLineSpec[]): {
  readonly totalDebit: string;
  readonly totalCredit: string;
} {
  const totalDebit = specs.reduce((acc, s) => addMoney(acc, s.debit, 2), "0.00");
  const totalCredit = specs.reduce((acc, s) => addMoney(acc, s.credit, 2), "0.00");
  expect(compareDecimal(totalDebit, totalCredit)).toBe(0);
  expect(compareDecimal(totalDebit, "0")).toBeGreaterThan(0);
  return { totalDebit, totalCredit };
}

describe("journal-engine", () => {
  it("validates balanced manual lines and rejects unbalanced, one-line, or two-sided lines", () => {
    const valid = validateAndBalanceJournalLines([
      { accountId: "acc-cash", debit: "150000", credit: "0.00" },
      { accountId: "acc-equity", debit: "0", credit: "150000.00" },
    ]);
    expect(valid.totalDebit).toBe("150000.00");
    expect(valid.totalCredit).toBe("150000.00");
    expect(valid.lines).toHaveLength(2);

    expect(() => validateAndBalanceJournalLines([{ accountId: "acc-cash", debit: "100" }])).toThrow(
      /at least two/,
    );

    expect(() =>
      validateAndBalanceJournalLines([
        { accountId: "acc-cash", debit: "100", credit: "50" },
        { accountId: "acc-equity", credit: "50" },
      ]),
    ).toThrow(/strictly either/);

    expect(() =>
      validateAndBalanceJournalLines([
        { accountId: "acc-cash", debit: "100.00" },
        { accountId: "acc-equity", credit: "99.99" },
      ]),
    ).toThrow(/unbalanced/);
  });

  it("swaps debits and credits symmetrically when building reversing lines", () => {
    const rev = buildReversingJournalLines([
      { accountId: "a1", branchId: "b1", debit: "500.00", credit: "0.00", description: "Sale" },
      { accountId: "a2", branchId: "b1", debit: "0.00", credit: "500.00", description: "Rev" },
    ]);
    expect(rev.totalDebit).toBe("500.00");
    expect(rev.lines[0]).toMatchObject({ accountId: "a1", debit: "0.00", credit: "500.00" });
    expect(rev.lines[1]).toMatchObject({ accountId: "a2", debit: "500.00", credit: "0.00" });
  });

  it("plans balanced double-entry postings for invoices (with tax, discount, COGS), payments, and returns", () => {
    const invLines = planInvoiceJournalLines({
      invoiceNumber: "INV-2026-00001",
      grandTotal: "99750.00", // 100,000 subtotal - 5,000 discount + 4,750 tax
      discountTotal: "5000.00",
      taxTotal: "4750.00",
      totalCogs: "60000.00",
    });
    const invTotals = assertBalancedSpecs(invLines);
    expect(invTotals.totalDebit).toBe("164750.00");
    expect(invLines).toContainEqual(
      expect.objectContaining({ role: "SALES_REVENUE", credit: "100000.00" }),
    );
    expect(invLines).toContainEqual(expect.objectContaining({ role: "COGS", debit: "60000.00" }));

    const payLines = planCustomerPaymentJournalLines({
      paymentNumber: "PAY-2026-00001",
      paymentMethod: "KPAY",
      amount: "110000.00",
      unallocatedAmount: "10250.00",
    });
    assertBalancedSpecs(payLines);
    expect(payLines).toContainEqual(
      expect.objectContaining({ role: "BANK_AND_WALLET", debit: "110000.00" }),
    );
    expect(payLines).toContainEqual(
      expect.objectContaining({ role: "ACCOUNTS_RECEIVABLE", credit: "99750.00" }),
    );
    expect(payLines).toContainEqual(
      expect.objectContaining({ role: "CUSTOMER_CREDITS_LIABILITY", credit: "10250.00" }),
    );

    const retLines = planSalesReturnJournalLines({
      returnNumber: "SR-2026-00001",
      totalRefundAmount: "10500.00",
      taxRefundAmount: "500.00",
      arCreditApplied: "4000.00",
      netSettlementAmount: "6500.00",
      loyaltyRefundDeduction: "500.00",
      settlementType: "CASH_REFUND",
      refundPaymentMethod: "CASH",
      restockCost: "6000.00",
    });
    assertBalancedSpecs(retLines);
    expect(retLines).toContainEqual(
      expect.objectContaining({ role: "CASH_ON_HAND", credit: "6000.00" }),
    );
    expect(retLines).toContainEqual(
      expect.objectContaining({ role: "INVENTORY_ASSET", debit: "6000.00" }),
    );
  });

  it("plans balanced postings for GRN, purchase returns, supplier payments, expenses, and stock adjustments", () => {
    assertBalancedSpecs(
      planGoodsReceiptJournalLines({ receiptNumber: "GRN-1", receivedValue: "200000.00" }),
    );
    assertBalancedSpecs(
      planPurchaseReturnJournalLines({ returnNumber: "PRET-1", totalReturnAmount: "25000.00" }),
    );
    assertBalancedSpecs(
      planSupplierPaymentJournalLines({
        paymentRef: "SPAY-1",
        paymentMethod: "BANK_TRANSFER",
        amount: "175000.00",
      }),
    );
    assertBalancedSpecs(
      planExpenseJournalLines({
        expenseNumber: "EXP-1",
        categoryName: "Rent",
        paymentMethod: "CASH",
        amount: "80000.00",
      }),
    );

    const openingAdj = planStockAdjustmentJournalLines({
      adjustmentNumber: "ADJ-1",
      reasonCode: "OPENING",
      quantityDelta: "10.0000",
      unitCost: "5000.0000",
    });
    assertBalancedSpecs(openingAdj);
    expect(openingAdj).toContainEqual(
      expect.objectContaining({ role: "OWNER_EQUITY", credit: "50000.00" }),
    );

    const damageAdj = planStockAdjustmentJournalLines({
      adjustmentNumber: "ADJ-2",
      reasonCode: "DAMAGE",
      quantityDelta: "-2.0000",
      unitCost: "5000.0000",
    });
    assertBalancedSpecs(damageAdj);
    expect(damageAdj).toContainEqual(
      expect.objectContaining({ role: "INVENTORY_SHRINKAGE", debit: "10000.00" }),
    );
  });

  it("plans balanced GL entries for cash drops, other cash-in, and drawer variances", () => {
    const drop = planCashMovementJournalLines({
      sessionNumber: "CSH-1",
      movementType: "CASH_DROP",
      amount: "200000.00",
      reason: "Midday bank deposit",
    });
    assertBalancedSpecs(drop);
    expect(drop).toContainEqual(
      expect.objectContaining({ role: "BANK_AND_WALLET", debit: "200000.00" }),
    );
    expect(drop).toContainEqual(
      expect.objectContaining({ role: "CASH_ON_HAND", credit: "200000.00" }),
    );

    const topUp = planCashMovementJournalLines({
      sessionNumber: "CSH-1",
      movementType: "OTHER_CASH_IN",
      amount: "50000.00",
      reason: "Small bills change float",
    });
    assertBalancedSpecs(topUp);
    expect(topUp).toContainEqual(
      expect.objectContaining({ role: "CASH_ON_HAND", debit: "50000.00" }),
    );
    expect(topUp).toContainEqual(
      expect.objectContaining({ role: "BANK_AND_WALLET", credit: "50000.00" }),
    );

    const shortage = planCashVarianceJournalLines({
      sessionNumber: "CSH-1",
      cashVariance: "-5000.00",
      reason: "Short change",
    });
    assertBalancedSpecs(shortage);
    expect(shortage).toContainEqual(
      expect.objectContaining({ role: "CASH_OVER_SHORT", debit: "5000.00" }),
    );
    expect(shortage).toContainEqual(
      expect.objectContaining({ role: "CASH_ON_HAND", credit: "5000.00" }),
    );

    const overage = planCashVarianceJournalLines({
      sessionNumber: "CSH-2",
      cashVariance: "3000.00",
      reason: "Extra cash in till",
    });
    assertBalancedSpecs(overage);
    expect(overage).toContainEqual(
      expect.objectContaining({ role: "CASH_ON_HAND", debit: "3000.00" }),
    );
    expect(overage).toContainEqual(
      expect.objectContaining({ role: "CASH_OVER_SHORT", credit: "3000.00" }),
    );

    expect(planCashVarianceJournalLines({ sessionNumber: "CSH-3", cashVariance: "0.00" })).toEqual(
      [],
    );
  });
});
