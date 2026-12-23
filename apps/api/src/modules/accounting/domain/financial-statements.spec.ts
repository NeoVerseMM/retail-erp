import { describe, expect, it } from "vitest";
import { DEFAULT_CHART_OF_ACCOUNTS } from "./chart-of-accounts.js";
import {
  computeBalanceSheet,
  computeCashFlowStatement,
  computeTrialBalance,
  type GlAccountMeta,
} from "./financial-statements.js";

const accounts: readonly GlAccountMeta[] = DEFAULT_CHART_OF_ACCOUNTS.map((tpl) => ({
  id: `acc-${tpl.code}`,
  code: tpl.code,
  name: tpl.name,
  nameSecondary: tpl.nameSecondary,
  accountType: tpl.accountType,
  normalBalance: tpl.normalBalance,
  cashFlowCategory: tpl.cashFlowCategory,
  isSystem: true,
  isActive: true,
}));

describe("financial-statements", () => {
  it("computes balanced Trial Balance and Balance Sheet with dynamic Current Period Net Income", () => {
    // Scenario:
    // 1. Owner invests 1,000,000 Cash (Dr 1010 1,000,000 / Cr 3000 1,000,000)
    // 2. Receive Inventory 400,000 on AP (Dr 1200 400,000 / Cr 2000 400,000)
    // 3. Pay Supplier 150,000 Cash (Dr 2000 150,000 / Cr 1010 150,000)
    // 4. Sell Goods 300,000 (COGS 180,000) collected immediately in Cash:
    //    Dr 1100 300,000 / Cr 4000 300,000; Dr 5000 180,000 / Cr 1200 180,000
    //    Dr 1010 300,000 / Cr 1100 300,000
    // 5. Pay Rent Expense 50,000 Cash (Dr 6000 50,000 / Cr 1010 50,000)
    // Expected:
    //   Cash (1010) = 1,000,000 - 150,000 + 300,000 - 50,000 = 1,100,000
    //   Inventory (1200) = 400,000 - 180,000 = 220,000
    //   Total Assets = 1,320,000
    //   AP (2000) = 400,000 - 150,000 = 250,000
    //   Equity (3000) = 1,000,000 + Net Income (300,000 - 180,000 - 50,000 = 70,000) = 1,070,000
    //   Liabilities + Equity = 250,000 + 1,070,000 = 1,320,000 === Total Assets!
    const periodAggs = [
      { accountId: "acc-1010", debitTotal: "1300000.00", creditTotal: "200000.00" },
      { accountId: "acc-1100", debitTotal: "300000.00", creditTotal: "300000.00" },
      { accountId: "acc-1200", debitTotal: "400000.00", creditTotal: "180000.00" },
      { accountId: "acc-2000", debitTotal: "150000.00", creditTotal: "400000.00" },
      { accountId: "acc-3000", debitTotal: "0.00", creditTotal: "1000000.00" },
      { accountId: "acc-4000", debitTotal: "0.00", creditTotal: "300000.00" },
      { accountId: "acc-5000", debitTotal: "180000.00", creditTotal: "0.00" },
      { accountId: "acc-6000", debitTotal: "50000.00", creditTotal: "0.00" },
    ];

    const tb = computeTrialBalance({
      currency: "MMK",
      currencyScale: 0,
      fromDate: "2026-12-01",
      asOfDate: "2026-12-23",
      branchId: null,
      includeZero: false,
      accounts,
      openingAggs: [],
      periodAggs,
    });
    expect(tb.isBalanced).toBe(true);
    expect(tb.totalEndingDebit).toBe("1550000.00");
    expect(tb.totalEndingCredit).toBe("1550000.00");

    const bs = computeBalanceSheet({
      currency: "MMK",
      currencyScale: 0,
      asOfDate: "2026-12-23",
      branchId: null,
      accounts,
      cumulativeAggs: periodAggs,
    });
    expect(bs.isBalanced).toBe(true);
    expect(bs.totalAssets).toBe("1320000.00");
    expect(bs.totalLiabilities).toBe("250000.00");
    expect(bs.currentPeriodNetIncome).toBe("70000.00");
    expect(bs.totalEquity).toBe("1070000.00");
    expect(bs.totalLiabilitiesAndEquity).toBe("1320000.00");
  });

  it("reconciles direct-method Cash Flow Statement and excludes internal Cash-to-Bank transfers", () => {
    const cf = computeCashFlowStatement({
      currency: "MMK",
      currencyScale: 0,
      fromDate: "2026-12-01",
      toDate: "2026-12-23",
      branchId: null,
      openingCashAggs: [{ accountId: "acc-1010", debitTotal: "100000.00", creditTotal: "0.00" }],
      endingCashAggs: [
        { accountId: "acc-1010", debitTotal: "600000.00", creditTotal: "250000.00" }, // 350,000
        { accountId: "acc-1020", debitTotal: "50000.00", creditTotal: "0.00" }, // 50,000 -> total 400,000
      ],
      cashEntries: [
        // Financing: Owner injects 500,000 into Cash
        {
          journalEntryId: "je-1",
          lines: [
            {
              accountId: "acc-1010",
              accountCode: "1010",
              accountName: "Cash on Hand",
              accountNameSecondary: null,
              cashFlowCategory: "CASH_EQUIVALENT",
              debit: "500000.00",
              credit: "0.00",
            },
            {
              accountId: "acc-3000",
              accountCode: "3000",
              accountName: "Owner's Capital",
              accountNameSecondary: null,
              cashFlowCategory: "FINANCING",
              debit: "0.00",
              credit: "500000.00",
            },
          ],
        },
        // Internal cash-to-bank deposit of 50,000 (nets to 0!)
        {
          journalEntryId: "je-2",
          lines: [
            {
              accountId: "acc-1020",
              accountCode: "1020",
              accountName: "Bank & Mobile Wallets",
              accountNameSecondary: null,
              cashFlowCategory: "CASH_EQUIVALENT",
              debit: "50000.00",
              credit: "0.00",
            },
            {
              accountId: "acc-1010",
              accountCode: "1010",
              accountName: "Cash on Hand",
              accountNameSecondary: null,
              cashFlowCategory: "CASH_EQUIVALENT",
              debit: "0.00",
              credit: "50000.00",
            },
          ],
        },
        // Operating: Pay 200,000 supplier AP
        {
          journalEntryId: "je-3",
          lines: [
            {
              accountId: "acc-2000",
              accountCode: "2000",
              accountName: "Accounts Payable",
              accountNameSecondary: null,
              cashFlowCategory: "OPERATING",
              debit: "200000.00",
              credit: "0.00",
            },
            {
              accountId: "acc-1010",
              accountCode: "1010",
              accountName: "Cash on Hand",
              accountNameSecondary: null,
              cashFlowCategory: "CASH_EQUIVALENT",
              debit: "0.00",
              credit: "200000.00",
            },
          ],
        },
      ],
    });

    expect(cf.openingCashBalance).toBe("100000.00");
    expect(cf.netOperatingCashFlow).toBe("-200000.00");
    expect(cf.netInvestingCashFlow).toBe("0.00");
    expect(cf.netFinancingCashFlow).toBe("500000.00");
    expect(cf.netCashChange).toBe("300000.00");
    expect(cf.closingCashBalance).toBe("400000.00");
    expect(cf.actualEndingCashBalance).toBe("400000.00");
    expect(cf.isReconciled).toBe(true);
  });
});
