import { addMoney, compareDecimal, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
import type {
  GlAccountTypeValue,
  GlCashFlowCategoryValue,
  GlNormalBalanceValue,
} from "./chart-of-accounts.js";

export interface GlAccountMeta {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly accountType: GlAccountTypeValue;
  readonly normalBalance: GlNormalBalanceValue;
  readonly cashFlowCategory: GlCashFlowCategoryValue;
  readonly isSystem: boolean;
  readonly isActive: boolean;
}

export interface AccountDebitCreditTotals {
  readonly accountId: string;
  readonly debitTotal: string;
  readonly creditTotal: string;
}

export interface TrialBalanceRow {
  readonly accountId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly accountType: GlAccountTypeValue;
  readonly normalBalance: GlNormalBalanceValue;
  readonly openingDebit: string;
  readonly openingCredit: string;
  readonly periodDebit: string;
  readonly periodCredit: string;
  readonly endingDebit: string;
  readonly endingCredit: string;
}

export interface TrialBalanceReport {
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string | null;
  readonly asOfDate: string;
  readonly branchId: string | null;
  readonly totalOpeningDebit: string;
  readonly totalOpeningCredit: string;
  readonly totalPeriodDebit: string;
  readonly totalPeriodCredit: string;
  readonly totalEndingDebit: string;
  readonly totalEndingCredit: string;
  readonly isBalanced: boolean;
  readonly rows: readonly TrialBalanceRow[];
}

export interface BalanceSheetLine {
  readonly accountId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly normalBalance: GlNormalBalanceValue;
  readonly balance: string;
}

export interface BalanceSheetReport {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDate: string;
  readonly branchId: string | null;
  readonly assets: readonly BalanceSheetLine[];
  readonly liabilities: readonly BalanceSheetLine[];
  readonly equity: readonly BalanceSheetLine[];
  readonly currentPeriodNetIncome: string;
  readonly totalAssets: string;
  readonly totalLiabilities: string;
  readonly totalEquity: string;
  readonly totalLiabilitiesAndEquity: string;
  readonly isBalanced: boolean;
}

export interface CashFlowJournalEntryInput {
  readonly journalEntryId: string;
  readonly lines: ReadonlyArray<{
    readonly accountId: string;
    readonly accountCode: string;
    readonly accountName: string;
    readonly accountNameSecondary: string | null;
    readonly cashFlowCategory: GlCashFlowCategoryValue;
    readonly debit: string;
    readonly credit: string;
  }>;
}

export interface CashFlowActivityItem {
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly accountNameSecondary: string | null;
  readonly netCashFlow: string;
}

export interface CashFlowStatementReport {
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string;
  readonly toDate: string;
  readonly branchId: string | null;
  readonly openingCashBalance: string;
  readonly operatingActivities: readonly CashFlowActivityItem[];
  readonly investingActivities: readonly CashFlowActivityItem[];
  readonly financingActivities: readonly CashFlowActivityItem[];
  readonly netOperatingCashFlow: string;
  readonly netInvestingCashFlow: string;
  readonly netFinancingCashFlow: string;
  readonly netCashChange: string;
  readonly closingCashBalance: string;
  readonly actualEndingCashBalance: string;
  readonly isReconciled: boolean;
}

function splitNetDebitCredit(
  debitTotal: string,
  creditTotal: string,
): {
  readonly debit: string;
  readonly credit: string;
} {
  const diff = toDecimal(debitTotal).minus(toDecimal(creditTotal));
  if (diff.gt(0)) {
    return { debit: diff.toFixed(2), credit: "0.00" };
  }
  if (diff.lt(0)) {
    return { debit: "0.00", credit: diff.abs().toFixed(2) };
  }
  return { debit: "0.00", credit: "0.00" };
}

export function computeNormalSignedBalance(
  normalBalance: GlNormalBalanceValue,
  debitTotal: string,
  creditTotal: string,
): string {
  const debit = toDecimal(debitTotal);
  const credit = toDecimal(creditTotal);
  const net = normalBalance === "DEBIT" ? debit.minus(credit) : credit.minus(debit);
  return net.toFixed(2);
}

export function computeTrialBalance(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string | null;
  readonly asOfDate: string;
  readonly branchId: string | null;
  readonly includeZero: boolean;
  readonly accounts: readonly GlAccountMeta[];
  readonly openingAggs: readonly AccountDebitCreditTotals[];
  readonly periodAggs: readonly AccountDebitCreditTotals[];
}): TrialBalanceReport {
  const openingMap = new Map(input.openingAggs.map((a) => [a.accountId, a]));
  const periodMap = new Map(input.periodAggs.map((a) => [a.accountId, a]));

  const sortedAccounts = [...input.accounts].sort((a, b) => a.code.localeCompare(b.code));
  const rows: TrialBalanceRow[] = [];

  let totalOpeningDebit = "0.00";
  let totalOpeningCredit = "0.00";
  let totalPeriodDebit = "0.00";
  let totalPeriodCredit = "0.00";
  let totalEndingDebit = "0.00";
  let totalEndingCredit = "0.00";

  for (const acc of sortedAccounts) {
    const open = openingMap.get(acc.id);
    const period = periodMap.get(acc.id);
    const openD = open?.debitTotal ?? "0.00";
    const openC = open?.creditTotal ?? "0.00";
    const periodD = period?.debitTotal ?? "0.00";
    const periodC = period?.creditTotal ?? "0.00";

    const openingNet = splitNetDebitCredit(openD, openC);
    const endingNet = splitNetDebitCredit(addMoney(openD, periodD, 2), addMoney(openC, periodC, 2));

    const hasActivity =
      compareDecimal(openingNet.debit, "0") !== 0 ||
      compareDecimal(openingNet.credit, "0") !== 0 ||
      compareDecimal(periodD, "0") !== 0 ||
      compareDecimal(periodC, "0") !== 0 ||
      compareDecimal(endingNet.debit, "0") !== 0 ||
      compareDecimal(endingNet.credit, "0") !== 0;

    if (!hasActivity && !input.includeZero) {
      continue;
    }

    totalOpeningDebit = addMoney(totalOpeningDebit, openingNet.debit, 2);
    totalOpeningCredit = addMoney(totalOpeningCredit, openingNet.credit, 2);
    totalPeriodDebit = addMoney(totalPeriodDebit, periodD, 2);
    totalPeriodCredit = addMoney(totalPeriodCredit, periodC, 2);
    totalEndingDebit = addMoney(totalEndingDebit, endingNet.debit, 2);
    totalEndingCredit = addMoney(totalEndingCredit, endingNet.credit, 2);

    rows.push({
      accountId: acc.id,
      code: acc.code,
      name: acc.name,
      nameSecondary: acc.nameSecondary,
      accountType: acc.accountType,
      normalBalance: acc.normalBalance,
      openingDebit: openingNet.debit,
      openingCredit: openingNet.credit,
      periodDebit: toDecimal(periodD).toFixed(2),
      periodCredit: toDecimal(periodC).toFixed(2),
      endingDebit: endingNet.debit,
      endingCredit: endingNet.credit,
    });
  }

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    fromDate: input.fromDate,
    asOfDate: input.asOfDate,
    branchId: input.branchId,
    totalOpeningDebit,
    totalOpeningCredit,
    totalPeriodDebit,
    totalPeriodCredit,
    totalEndingDebit,
    totalEndingCredit,
    isBalanced:
      compareDecimal(totalEndingDebit, totalEndingCredit) === 0 &&
      compareDecimal(totalPeriodDebit, totalPeriodCredit) === 0,
    rows,
  };
}

export function computeBalanceSheet(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDate: string;
  readonly branchId: string | null;
  readonly accounts: readonly GlAccountMeta[];
  readonly cumulativeAggs: readonly AccountDebitCreditTotals[];
}): BalanceSheetReport {
  const aggMap = new Map(input.cumulativeAggs.map((a) => [a.accountId, a]));
  const sortedAccounts = [...input.accounts].sort((a, b) => a.code.localeCompare(b.code));

  const assets: BalanceSheetLine[] = [];
  const liabilities: BalanceSheetLine[] = [];
  const equity: BalanceSheetLine[] = [];

  let totalAssets = "0.00";
  let totalLiabilities = "0.00";
  let explicitEquity = "0.00";
  // Revenue net (credit - debit) minus Expense net (debit - credit) = current unclosed Net Income
  let currentPeriodNetIncome = "0.00";

  for (const acc of sortedAccounts) {
    const agg = aggMap.get(acc.id);
    if (!agg) {
      continue;
    }
    const d = toDecimal(agg.debitTotal);
    const c = toDecimal(agg.creditTotal);

    if (acc.accountType === "ASSET") {
      const bal = d.minus(c).toFixed(2);
      if (compareDecimal(bal, "0") !== 0) {
        assets.push({
          accountId: acc.id,
          code: acc.code,
          name: acc.name,
          nameSecondary: acc.nameSecondary,
          normalBalance: acc.normalBalance,
          balance: bal,
        });
        totalAssets = addMoney(totalAssets, bal, 2);
      }
    } else if (acc.accountType === "LIABILITY") {
      const bal = c.minus(d).toFixed(2);
      if (compareDecimal(bal, "0") !== 0) {
        liabilities.push({
          accountId: acc.id,
          code: acc.code,
          name: acc.name,
          nameSecondary: acc.nameSecondary,
          normalBalance: acc.normalBalance,
          balance: bal,
        });
        totalLiabilities = addMoney(totalLiabilities, bal, 2);
      }
    } else if (acc.accountType === "EQUITY") {
      const bal = c.minus(d).toFixed(2);
      if (compareDecimal(bal, "0") !== 0) {
        equity.push({
          accountId: acc.id,
          code: acc.code,
          name: acc.name,
          nameSecondary: acc.nameSecondary,
          normalBalance: acc.normalBalance,
          balance: bal,
        });
        explicitEquity = addMoney(explicitEquity, bal, 2);
      }
    } else if (acc.accountType === "REVENUE" || acc.accountType === "EXPENSE") {
      // Credit increases net income, debit reduces net income (handles contra-revenue cleanly too!)
      const contribution = c.minus(d).toFixed(2);
      currentPeriodNetIncome = addMoney(currentPeriodNetIncome, contribution, 2);
    }
  }

  const totalEquity = addMoney(explicitEquity, currentPeriodNetIncome, 2);
  const totalLiabilitiesAndEquity = addMoney(totalLiabilities, totalEquity, 2);

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    asOfDate: input.asOfDate,
    branchId: input.branchId,
    assets,
    liabilities,
    equity,
    currentPeriodNetIncome,
    totalAssets,
    totalLiabilities,
    totalEquity,
    totalLiabilitiesAndEquity,
    isBalanced: compareDecimal(totalAssets, totalLiabilitiesAndEquity) === 0,
  };
}

export function computeCashFlowStatement(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly fromDate: string;
  readonly toDate: string;
  readonly branchId: string | null;
  readonly openingCashAggs: readonly AccountDebitCreditTotals[];
  readonly endingCashAggs: readonly AccountDebitCreditTotals[];
  readonly cashEntries: readonly CashFlowJournalEntryInput[];
}): CashFlowStatementReport {
  const sumCashNet = (aggs: readonly AccountDebitCreditTotals[]): string =>
    aggs.reduce(
      (acc, row) => addMoney(acc, subtractMoney(row.debitTotal, row.creditTotal, 2), 2),
      "0.00",
    );

  const openingCashBalance = sumCashNet(input.openingCashAggs);
  const actualEndingCashBalance = sumCashNet(input.endingCashAggs);

  const bucketMaps: Record<
    "OPERATING" | "INVESTING" | "FINANCING",
    Map<
      string,
      {
        readonly accountId: string;
        readonly accountCode: string;
        readonly accountName: string;
        readonly accountNameSecondary: string | null;
        netCashFlow: string;
      }
    >
  > = {
    OPERATING: new Map(),
    INVESTING: new Map(),
    FINANCING: new Map(),
  };

  for (const entry of input.cashEntries) {
    let entryNetCash = toDecimal("0");
    const nonCashLines: Array<{
      readonly accountId: string;
      readonly accountCode: string;
      readonly accountName: string;
      readonly accountNameSecondary: string | null;
      readonly cashFlowCategory: GlCashFlowCategoryValue;
      // Credit on non-cash side corresponds to cash inflow (+); debit corresponds to cash outflow (-)
      readonly signedCashImpact: ReturnType<typeof toDecimal>;
    }> = [];

    for (const line of entry.lines) {
      const d = toDecimal(line.debit);
      const c = toDecimal(line.credit);
      if (line.cashFlowCategory === "CASH_EQUIVALENT") {
        entryNetCash = entryNetCash.plus(d).minus(c);
      } else {
        nonCashLines.push({
          accountId: line.accountId,
          accountCode: line.accountCode,
          accountName: line.accountName,
          accountNameSecondary: line.accountNameSecondary,
          cashFlowCategory: line.cashFlowCategory,
          signedCashImpact: c.minus(d),
        });
      }
    }

    // Internal transfers solely between cash/bank accounts have netCash === 0 -> skip
    if (entryNetCash.isZero() || nonCashLines.length === 0) {
      continue;
    }

    // Exact sum of non-cash signed impacts MUST equal entryNetCash because the entry is balanced!
    // In compound entries with mixed signs, attribute directly to counterparty accounts so total === entryNetCash.
    for (const counter of nonCashLines) {
      if (counter.signedCashImpact.isZero()) {
        continue;
      }
      const bucketKey: "OPERATING" | "INVESTING" | "FINANCING" =
        counter.cashFlowCategory === "INVESTING"
          ? "INVESTING"
          : counter.cashFlowCategory === "FINANCING"
            ? "FINANCING"
            : "OPERATING";
      const targetMap = bucketMaps[bucketKey];
      const existing = targetMap.get(counter.accountId);
      const impactStr = counter.signedCashImpact.toFixed(2);
      if (existing) {
        existing.netCashFlow = addMoney(existing.netCashFlow, impactStr, 2);
      } else {
        targetMap.set(counter.accountId, {
          accountId: counter.accountId,
          accountCode: counter.accountCode,
          accountName: counter.accountName,
          accountNameSecondary: counter.accountNameSecondary,
          netCashFlow: impactStr,
        });
      }
    }
  }

  const finalizeBucket = (
    map: Map<
      string,
      {
        readonly accountId: string;
        readonly accountCode: string;
        readonly accountName: string;
        readonly accountNameSecondary: string | null;
        netCashFlow: string;
      }
    >,
  ): { readonly items: readonly CashFlowActivityItem[]; readonly total: string } => {
    const items = [...map.values()]
      .filter((item) => compareDecimal(item.netCashFlow, "0") !== 0)
      .sort((a, b) => a.accountCode.localeCompare(b.accountCode));
    const total = items.reduce((acc, item) => addMoney(acc, item.netCashFlow, 2), "0.00");
    return { items, total };
  };

  const operating = finalizeBucket(bucketMaps.OPERATING);
  const investing = finalizeBucket(bucketMaps.INVESTING);
  const financing = finalizeBucket(bucketMaps.FINANCING);

  const netCashChange = addMoney(addMoney(operating.total, investing.total, 2), financing.total, 2);
  const closingCashBalance = addMoney(openingCashBalance, netCashChange, 2);

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    fromDate: input.fromDate,
    toDate: input.toDate,
    branchId: input.branchId,
    openingCashBalance,
    operatingActivities: operating.items,
    investingActivities: investing.items,
    financingActivities: financing.items,
    netOperatingCashFlow: operating.total,
    netInvestingCashFlow: investing.total,
    netFinancingCashFlow: financing.total,
    netCashChange,
    closingCashBalance,
    actualEndingCashBalance,
    isReconciled: compareDecimal(closingCashBalance, actualEndingCashBalance) === 0,
  };
}
