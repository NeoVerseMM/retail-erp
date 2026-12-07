import {
  addMoney,
  compareDecimal,
  formatBaseQuantity,
  multiplyMoney,
  roundMoney,
  roundQuantity,
  subtractMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Decimal } from "decimal.js";
import {
  addCalendarDays,
  businessDateBounds,
  parseBusinessDateToUtcDate,
  toBusinessDate,
} from "../../../common/domain/business-date.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type {
  CashFlowQueryData,
  DashboardQueryData,
  ExpensesReportQueryData,
  InventoryValuationRow,
  LoyaltyReportQueryData,
  OpenApPurchaseRow,
  OpenArInvoiceRow,
  OpenSupplierDueRow,
  OwnerDashboardQueryData,
  ProfitLossMonthlyRow,
  PurchasesSummaryQueryData,
  SalesSummaryQueryData,
  StockMovementsQueryData,
} from "./report.repository.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPORT_SPAN_DAYS = 366;

export type AgingBucketKey = "current" | "days1To30" | "days31To60" | "days61To90" | "days90Plus";

export interface AgingBuckets {
  readonly current: string;
  readonly days1To30: string;
  readonly days31To60: string;
  readonly days61To90: string;
  readonly days90Plus: string;
  readonly totalOutstanding: string;
}

export function resolveReportDateRange(
  fromDate?: string,
  toDate?: string,
  now: Date = new Date(),
  timeZone = "UTC",
): {
  readonly fromDateStr: string;
  readonly toDateStr: string;
  readonly from: Date;
  readonly to: Date;
} {
  const defaultToStr = toBusinessDate(now, timeZone);
  const defaultFromStr = addCalendarDays(defaultToStr, -29);

  const effectiveToStr = toDate ?? defaultToStr;
  const effectiveFromStr = fromDate ?? defaultFromStr;

  const { startUtc: from } = businessDateBounds(effectiveFromStr, timeZone);
  const { endUtc: to } = businessDateBounds(effectiveToStr, timeZone);

  if (from.getTime() > to.getTime()) {
    throw new ValidationDomainError(
      "fromDate cannot be later than toDate.",
      "INVALID_REPORT_DATE_RANGE",
    );
  }

  const fromUtcMidnight = parseBusinessDateToUtcDate(effectiveFromStr).getTime();
  const toUtcMidnight = parseBusinessDateToUtcDate(effectiveToStr).getTime();
  const spanDays = Math.floor((toUtcMidnight - fromUtcMidnight) / DAY_MS) + 1;
  if (spanDays > MAX_REPORT_SPAN_DAYS) {
    throw new ValidationDomainError(
      `Report date range cannot exceed ${MAX_REPORT_SPAN_DAYS} days.`,
      "INVALID_REPORT_DATE_RANGE",
    );
  }

  return { fromDateStr: effectiveFromStr, toDateStr: effectiveToStr, from, to };
}

export function parseReportAsOfDate(
  asOfDate?: string,
  now: Date = new Date(),
  timeZone = "UTC",
): {
  readonly asOfDateStr: string;
  readonly asOf: Date;
} {
  const effectiveStr = asOfDate ?? toBusinessDate(now, timeZone);
  const { endUtc: asOf } = businessDateBounds(effectiveStr, timeZone);
  return { asOfDateStr: effectiveStr, asOf };
}

export function classifyAgingBucket(
  dueAt: Date | null,
  fallbackOriginAt: Date,
  asOfDate: Date,
  timeZone = "UTC",
): AgingBucketKey {
  const baseline = dueAt ?? fallbackOriginAt;
  const baselineUtcDay = parseBusinessDateToUtcDate(toBusinessDate(baseline, timeZone)).getTime();
  const asOfUtcDay = parseBusinessDateToUtcDate(toBusinessDate(asOfDate, timeZone)).getTime();
  const daysOverdue = Math.floor((asOfUtcDay - baselineUtcDay) / DAY_MS);

  if (daysOverdue <= 0) {
    return "current";
  }
  if (daysOverdue <= 30) {
    return "days1To30";
  }
  if (daysOverdue <= 60) {
    return "days31To60";
  }
  if (daysOverdue <= 90) {
    return "days61To90";
  }
  return "days90Plus";
}

function emptyBuckets(): Record<AgingBucketKey, string> {
  return {
    current: "0.00",
    days1To30: "0.00",
    days31To60: "0.00",
    days61To90: "0.00",
    days90Plus: "0.00",
  };
}

function finalizeBuckets(raw: Record<AgingBucketKey, string>): AgingBuckets {
  const total = addMoney(
    addMoney(raw.current, raw.days1To30, 2),
    addMoney(raw.days31To60, addMoney(raw.days61To90, raw.days90Plus, 2), 2),
    2,
  );
  return {
    current: raw.current,
    days1To30: raw.days1To30,
    days31To60: raw.days31To60,
    days61To90: raw.days61To90,
    days90Plus: raw.days90Plus,
    totalOutstanding: total,
  };
}

export function computeSalesSummaryReport(
  data: SalesSummaryQueryData,
  fromDate: string,
  toDate: string,
) {
  const preTaxSales = subtractMoney(data.liveInvoices.subtotal, data.liveInvoices.discountTotal, 2);
  const preTaxReturns = subtractMoney(
    data.returnsSummary.totalRefundAmount,
    data.returnsSummary.taxRefundAmount,
    2,
  );
  const netRevenueExTax = subtractMoney(preTaxSales, preTaxReturns, 2);
  const netSalesTotal = subtractMoney(
    data.liveInvoices.grandTotal,
    data.returnsSummary.totalRefundAmount,
    2,
  );
  const netCogs = roundMoney(
    Decimal.max(new Decimal("0"), toDecimal(data.grossCogs).minus(toDecimal(data.returnedCogs))),
    2,
  );
  const grossProfit = subtractMoney(netRevenueExTax, netCogs, 2);
  const grossMarginPercent = toDecimal(netRevenueExTax).gt(0)
    ? roundMoney(toDecimal(grossProfit).times(100).div(toDecimal(netRevenueExTax)), 2)
    : "0.00";

  const dayMap = new Map<
    string,
    { salesTotal: string; returnsTotal: string; invoiceCount: number }
  >();
  for (const s of data.dailySalesRows) {
    dayMap.set(s.day, {
      salesTotal: s.salesTotal,
      returnsTotal: "0.00",
      invoiceCount: s.invoiceCount,
    });
  }
  for (const r of data.dailyReturnRows) {
    const prev = dayMap.get(r.day) ?? {
      salesTotal: "0.00",
      returnsTotal: "0.00",
      invoiceCount: 0,
    };
    dayMap.set(r.day, {
      ...prev,
      returnsTotal: addMoney(prev.returnsTotal, r.returnsTotal, 2),
    });
  }

  const dailySeries = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date,
      invoiceCount: vals.invoiceCount,
      salesTotal: roundMoney(vals.salesTotal, 2),
      returnsTotal: roundMoney(vals.returnsTotal, 2),
      netSalesTotal: subtractMoney(vals.salesTotal, vals.returnsTotal, 2),
    }));

  const topProducts = data.productSalesRows
    .map((row) => ({
      productId: row.productId,
      sku: row.sku,
      productName: row.productName,
      netBaseQuantity: formatBaseQuantity(
        toDecimal(row.baseQuantitySold).minus(toDecimal(row.baseQuantityReturned)),
      ),
      netSalesAmount: subtractMoney(row.grossAmount, row.returnedAmount, 2),
    }))
    .sort((a, b) => toDecimal(b.netSalesAmount).comparedTo(toDecimal(a.netSalesAmount)))
    .slice(0, 10);

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    summary: {
      invoiceCount: data.liveInvoices.invoiceCount,
      returnCount: data.returnsSummary.returnCount,
      grossSubtotal: data.liveInvoices.subtotal,
      discountTotal: data.liveInvoices.discountTotal,
      taxTotal: data.liveInvoices.taxTotal,
      grossSalesTotal: data.liveInvoices.grandTotal,
      returnsTotal: data.returnsSummary.totalRefundAmount,
      netRevenueExTax,
      netSalesTotal,
      grossCogs: data.grossCogs,
      returnedCogs: data.returnedCogs,
      netCogs,
      grossProfit,
      grossMarginPercent,
    },
    historicalMigrated: data.historicalMigrated,
    paymentsByMethod: [...data.paymentsByMethod],
    dailySeries,
    topProducts,
  };
}

export function computeInventoryValuationItems(rows: readonly InventoryValuationRow[]) {
  return rows.map((row) => {
    const availableQuantity = formatBaseQuantity(
      toDecimal(row.quantityOnHand).minus(toDecimal(row.reservedQuantity)),
    );
    const stockValue = multiplyMoney(row.quantityOnHand, row.averageCost, 2);
    const qtyDec = toDecimal(row.quantityOnHand);
    const reorderDec = toDecimal(row.reorderLevel);
    const isLowStock = reorderDec.gt(0) ? qtyDec.lte(reorderDec) : qtyDec.lte(0);
    return {
      ...row,
      availableQuantity,
      stockValue,
      isLowStock,
    };
  });
}

export function computeInventoryValuationSummary(rows: readonly InventoryValuationRow[]) {
  let totalQuantityDec = new Decimal("0");
  let totalInventoryValue = "0.00";
  let lowStockCount = 0;

  for (const item of computeInventoryValuationItems(rows)) {
    totalQuantityDec = totalQuantityDec.plus(toDecimal(item.quantityOnHand));
    totalInventoryValue = addMoney(totalInventoryValue, item.stockValue, 2);
    if (item.isLowStock) {
      lowStockCount += 1;
    }
  }

  return {
    totalSkus: rows.length,
    totalQuantityOnHand: formatBaseQuantity(totalQuantityDec),
    totalInventoryValue,
    lowStockCount,
  };
}

export function computeArAgingReport(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDateStr: string;
  readonly asOf: Date;
  readonly timeZone?: string;
  readonly rows: readonly OpenArInvoiceRow[];
}) {
  const tz = input.timeZone ?? "UTC";
  const summaryBuckets = emptyBuckets();
  const byCustomer = new Map<
    string,
    {
      customerId: string;
      customerCode: string;
      customerName: string;
      phone: string | null;
      creditLimit: string | null;
      openInvoiceCount: number;
      buckets: Record<AgingBucketKey, string>;
    }
  >();

  for (const row of input.rows) {
    const bucket = classifyAgingBucket(row.dueAt, row.issuedAt, input.asOf, tz);
    summaryBuckets[bucket] = addMoney(summaryBuckets[bucket], row.outstandingAmount, 2);

    let entry = byCustomer.get(row.customerId);
    if (!entry) {
      entry = {
        customerId: row.customerId,
        customerCode: row.customerCode,
        customerName: row.customerName,
        phone: row.customerPhone,
        creditLimit: row.creditLimit,
        openInvoiceCount: 0,
        buckets: emptyBuckets(),
      };
      byCustomer.set(row.customerId, entry);
    }
    entry.openInvoiceCount += 1;
    entry.buckets[bucket] = addMoney(entry.buckets[bucket], row.outstandingAmount, 2);
  }

  const customers = [...byCustomer.values()]
    .map((c) => ({
      customerId: c.customerId,
      customerCode: c.customerCode,
      customerName: c.customerName,
      phone: c.phone,
      creditLimit: c.creditLimit,
      openInvoiceCount: c.openInvoiceCount,
      ...finalizeBuckets(c.buckets),
    }))
    .sort((a, b) => toDecimal(b.totalOutstanding).comparedTo(toDecimal(a.totalOutstanding)));

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    asOfDate: input.asOfDateStr,
    summary: finalizeBuckets(summaryBuckets),
    customers,
  };
}

export function computeApAgingReport(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDateStr: string;
  readonly asOf: Date;
  readonly timeZone?: string;
  readonly rows: readonly OpenApPurchaseRow[];
}) {
  const tz = input.timeZone ?? "UTC";
  const summaryBuckets = emptyBuckets();
  const bySupplier = new Map<
    string,
    {
      supplierId: string;
      supplierCode: string;
      supplierName: string;
      paymentTermsDays: number;
      openPurchaseCount: number;
      buckets: Record<AgingBucketKey, string>;
    }
  >();

  for (const row of input.rows) {
    const effectiveDue =
      row.dueAt ?? new Date(row.purchasedAt.getTime() + Math.max(0, row.paymentTermsDays) * DAY_MS);
    const bucket = classifyAgingBucket(effectiveDue, row.purchasedAt, input.asOf, tz);
    summaryBuckets[bucket] = addMoney(summaryBuckets[bucket], row.outstandingAmount, 2);

    let entry = bySupplier.get(row.supplierId);
    if (!entry) {
      entry = {
        supplierId: row.supplierId,
        supplierCode: row.supplierCode,
        supplierName: row.supplierName,
        paymentTermsDays: row.paymentTermsDays,
        openPurchaseCount: 0,
        buckets: emptyBuckets(),
      };
      bySupplier.set(row.supplierId, entry);
    }
    entry.openPurchaseCount += 1;
    entry.buckets[bucket] = addMoney(entry.buckets[bucket], row.outstandingAmount, 2);
  }

  const suppliers = [...bySupplier.values()]
    .map((s) => ({
      supplierId: s.supplierId,
      supplierCode: s.supplierCode,
      supplierName: s.supplierName,
      paymentTermsDays: s.paymentTermsDays,
      openPurchaseCount: s.openPurchaseCount,
      ...finalizeBuckets(s.buckets),
    }))
    .sort((a, b) => toDecimal(b.totalOutstanding).comparedTo(toDecimal(a.totalOutstanding)));

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    asOfDate: input.asOfDateStr,
    summary: finalizeBuckets(summaryBuckets),
    suppliers,
  };
}

export type SupplierDueUrgency =
  "OVERDUE" | "DUE_7" | "DUE_30" | "DUE_60" | "FUTURE" | "NO_DUE_DATE";

export function computeSupplierDuesReport(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDateStr: string;
  readonly asOf: Date;
  readonly timeZone?: string;
  readonly horizonDays: number;
  readonly rows: readonly OpenSupplierDueRow[];
}) {
  const tz = input.timeZone ?? "UTC";
  const asOfUtcDay = parseBusinessDateToUtcDate(input.asOfDateStr).getTime();

  let overdueTotal = "0.00";
  let dueIn7DaysTotal = "0.00";
  let dueIn30DaysTotal = "0.00";
  let dueIn60DaysTotal = "0.00";
  let dueLaterTotal = "0.00";
  let totalOutstanding = "0.00";
  let overdueCount = 0;
  let upcomingWithinHorizonCount = 0;

  const items = input.rows.map((row) => {
    totalOutstanding = addMoney(totalOutstanding, row.outstandingAmount, 2);

    const derivedDueDate =
      row.dueDate ??
      (row.creditTermDays && row.creditTermDays > 0
        ? new Date(row.documentDate.getTime() + row.creditTermDays * DAY_MS)
        : row.paymentTermsDays > 0
          ? new Date(row.documentDate.getTime() + row.paymentTermsDays * DAY_MS)
          : null);

    let daysUntilDue: number | null = null;
    let urgency: SupplierDueUrgency = "NO_DUE_DATE";
    let withinHorizon = false;

    if (derivedDueDate) {
      const dueUtcDay = parseBusinessDateToUtcDate(toBusinessDate(derivedDueDate, tz)).getTime();
      daysUntilDue = Math.round((dueUtcDay - asOfUtcDay) / DAY_MS);

      if (daysUntilDue < 0) {
        urgency = "OVERDUE";
        overdueTotal = addMoney(overdueTotal, row.outstandingAmount, 2);
        overdueCount += 1;
        withinHorizon = true;
      } else if (daysUntilDue <= 7) {
        urgency = "DUE_7";
        dueIn7DaysTotal = addMoney(dueIn7DaysTotal, row.outstandingAmount, 2);
      } else if (daysUntilDue <= 30) {
        urgency = "DUE_30";
        dueIn30DaysTotal = addMoney(dueIn30DaysTotal, row.outstandingAmount, 2);
      } else if (daysUntilDue <= 60) {
        urgency = "DUE_60";
        dueIn60DaysTotal = addMoney(dueIn60DaysTotal, row.outstandingAmount, 2);
      } else {
        urgency = "FUTURE";
        dueLaterTotal = addMoney(dueLaterTotal, row.outstandingAmount, 2);
      }

      if (daysUntilDue >= 0 && daysUntilDue <= input.horizonDays) {
        upcomingWithinHorizonCount += 1;
        withinHorizon = true;
      }
    } else {
      dueLaterTotal = addMoney(dueLaterTotal, row.outstandingAmount, 2);
    }

    return {
      documentType: row.documentType,
      documentId: row.documentId,
      documentNumber: row.documentNumber,
      supplierReferenceNo: row.supplierReferenceNo,
      purchaseId: row.purchaseId,
      purchaseNumber: row.purchaseNumber,
      branchId: row.branchId,
      branchCode: row.branchCode,
      branchName: row.branchName,
      supplierId: row.supplierId,
      supplierCode: row.supplierCode,
      supplierName: row.supplierName,
      documentDate: row.documentDate.toISOString(),
      dueDate: derivedDueDate?.toISOString() ?? null,
      daysUntilDue,
      urgency,
      withinHorizon,
      totalAmount: row.totalAmount,
      outstandingAmount: row.outstandingAmount,
    };
  });

  items.sort((a, b) => {
    if (a.daysUntilDue !== null && b.daysUntilDue !== null) {
      if (a.daysUntilDue !== b.daysUntilDue) {
        return a.daysUntilDue - b.daysUntilDue;
      }
    } else if (a.daysUntilDue !== null) {
      return -1;
    } else if (b.daysUntilDue !== null) {
      return 1;
    }
    return a.documentDate.localeCompare(b.documentDate);
  });

  return {
    currency: input.currency,
    currencyScale: input.currencyScale,
    asOfDate: input.asOfDateStr,
    horizonDays: input.horizonDays,
    summary: {
      overdueTotal,
      dueIn7DaysTotal,
      dueIn30DaysTotal,
      dueIn60DaysTotal,
      dueLaterTotal,
      totalOutstanding,
      overdueCount,
      upcomingWithinHorizonCount,
    },
    items,
  };
}

export function computeExpensesReport(
  data: ExpensesReportQueryData,
  fromDate: string,
  toDate: string,
) {
  const totalDec = toDecimal(data.totalAmount);
  const byCategory = data.byCategory.map((cat) => ({
    ...cat,
    sharePercent: totalDec.gt(0)
      ? roundMoney(toDecimal(cat.totalAmount).times(100).div(totalDec), 2)
      : "0.00",
  }));

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    summary: {
      postedCount: data.postedCount,
      totalAmount: data.totalAmount,
      voidedCount: data.voidedCount,
      voidedTotal: data.voidedTotal,
    },
    byCategory,
    byBranch: [...data.byBranch],
    byMonth: [...data.byMonth],
  };
}

export function computeLoyaltyReport(
  data: LoyaltyReportQueryData,
  fromDate: string,
  toDate: string,
) {
  const ratio = data.activeProgram?.pointsCurrencyRatio ?? "0.0000";
  const estimatedNetLiabilityAmount = multiplyMoney(data.totalPositivePoints, ratio, 2);

  let earnedPoints = "0.0000";
  let redeemedPoints = "0.0000";
  let expiredPoints = "0.0000";
  let reversedPoints = "0.0000";
  let adjustedNetPoints = "0.0000";

  for (const row of data.periodByType) {
    switch (row.txType) {
      case "EARN":
        earnedPoints = row.pointsDeltaSum;
        break;
      case "REDEEM":
        redeemedPoints = roundQuantity(toDecimal(row.pointsDeltaSum).abs(), 4);
        break;
      case "EXPIRE":
        expiredPoints = roundQuantity(toDecimal(row.pointsDeltaSum).abs(), 4);
        break;
      case "REVERSE":
        reversedPoints = row.pointsDeltaSum;
        break;
      case "ADJUST":
        adjustedNetPoints = row.pointsDeltaSum;
        break;
      default:
        break;
    }
  }

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    activeProgram: data.activeProgram,
    summary: {
      totalAccounts: data.totalAccounts,
      totalPositivePoints: data.totalPositivePoints,
      totalNegativePoints: data.totalNegativePoints,
      estimatedNetLiabilityAmount,
      totalLifetimeEarned: data.totalLifetimeEarned,
      totalLifetimeRedeemed: data.totalLifetimeRedeemed,
      expiringSoonLotCount: data.expiringSoonLotCount,
      expiringSoonPoints: data.expiringSoonPoints,
      earnedInPeriod: earnedPoints,
      redeemedInPeriod: redeemedPoints,
      expiredInPeriod: expiredPoints,
      reversedNetInPeriod: reversedPoints,
      adjustedNetInPeriod: adjustedNetPoints,
    },
    topAccounts: [...data.topAccounts],
  };
}

function buildUtcDateSeries(fromDateStr: string, toDateStr: string): string[] {
  const days: string[] = [];
  let cursor = new Date(`${fromDateStr}T00:00:00.000Z`);
  const end = new Date(`${toDateStr}T00:00:00.000Z`);
  while (cursor.getTime() <= end.getTime()) {
    days.push(cursor.toISOString().slice(0, 10));
    cursor = new Date(cursor.getTime() + DAY_MS);
  }
  return days;
}

export function computeDashboardSummary(
  data: DashboardQueryData,
  fromDate: string,
  toDate: string,
  branchId?: string,
) {
  const netSales = subtractMoney(
    data.liveInvoices.grandTotal,
    data.returnsSummary.totalRefundAmount,
    2,
  );
  const preTaxSales = subtractMoney(data.liveInvoices.subtotal, data.liveInvoices.discountTotal, 2);
  const preTaxReturns = subtractMoney(
    data.returnsSummary.totalRefundAmount,
    data.returnsSummary.taxRefundAmount,
    2,
  );
  const netRevenueExTax = subtractMoney(preTaxSales, preTaxReturns, 2);
  const netCogs = roundMoney(
    Decimal.max(new Decimal("0"), toDecimal(data.grossCogs).minus(toDecimal(data.returnedCogs))),
    2,
  );
  const estimatedGrossProfit = subtractMoney(netRevenueExTax, netCogs, 2);
  const grossMarginPercent = toDecimal(netRevenueExTax).gt(0)
    ? roundMoney(toDecimal(estimatedGrossProfit).times(100).div(toDecimal(netRevenueExTax)), 2)
    : "0.00";

  const salesByDay = new Map<string, string>();
  for (const row of data.dailySalesRows) {
    salesByDay.set(row.day, addMoney(salesByDay.get(row.day) ?? "0", row.salesTotal, 2));
  }
  const returnsByDay = new Map<string, string>();
  for (const row of data.dailyReturnRows) {
    returnsByDay.set(row.day, addMoney(returnsByDay.get(row.day) ?? "0", row.returnsTotal, 2));
  }
  const paymentsByDay = new Map<string, string>();
  for (const row of data.dailyPaymentRows) {
    paymentsByDay.set(row.day, addMoney(paymentsByDay.get(row.day) ?? "0", row.amountTotal, 2));
  }
  const expensesByDay = new Map<string, string>();
  for (const row of data.dailyExpenseRows) {
    expensesByDay.set(row.day, addMoney(expensesByDay.get(row.day) ?? "0", row.amountTotal, 2));
  }

  const dailyTrend = buildUtcDateSeries(fromDate, toDate).map((date) => ({
    date,
    netSales: subtractMoney(salesByDay.get(date) ?? "0", returnsByDay.get(date) ?? "0", 2),
    collectedPayments: roundMoney(paymentsByDay.get(date) ?? "0", 2),
    expenses: roundMoney(expensesByDay.get(date) ?? "0", 2),
  }));

  const topProducts = data.topProductSalesRows
    .map((row) => ({
      productId: row.productId,
      sku: row.sku,
      name: row.name,
      nameSecondary: row.nameSecondary,
      baseUnitName: row.baseUnitName,
      quantitySold: formatBaseQuantity(
        Decimal.max(
          new Decimal("0"),
          toDecimal(row.quantitySold).minus(toDecimal(row.quantityReturned)),
        ),
      ),
      netRevenue: subtractMoney(row.grossRevenue, row.returnedRevenue, 2),
    }))
    .filter((row) => toDecimal(row.netRevenue).gt(0) || toDecimal(row.quantitySold).gt(0))
    .sort((a, b) => {
      const revCmp = toDecimal(b.netRevenue).comparedTo(toDecimal(a.netRevenue));
      if (revCmp !== 0) {
        return revCmp;
      }
      const qtyCmp = toDecimal(b.quantitySold).comparedTo(toDecimal(a.quantitySold));
      if (qtyCmp !== 0) {
        return qtyCmp;
      }
      return a.name.localeCompare(b.name);
    })
    .slice(0, 10);

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    ...(branchId ? { branchId } : {}),
    kpis: {
      netSales,
      invoiceCount: data.liveInvoices.invoiceCount,
      collectedPayments: roundMoney(data.collectedPaymentsTotal, 2),
      outstandingAr: roundMoney(data.outstandingAr, 2),
      overdueInvoiceCount: data.overdueInvoiceCount,
      outstandingAp: roundMoney(data.outstandingAp, 2),
      operatingExpenses: roundMoney(data.operatingExpensesTotal, 2),
      estimatedGrossProfit,
      grossMarginPercent,
      inventoryWacValue: roundMoney(data.inventoryWacValue, 2),
      lowStockCount: data.lowStockCount,
      pendingPurchaseCount: data.pendingPurchaseCount,
    },
    dailyTrend,
    paymentMix: data.paymentMix.map((p) => ({
      method: p.method,
      amount: roundMoney(p.amount, 2),
      count: p.count,
    })),
    topProducts,
    lowStockItems: data.lowStockItems.map((item) => ({
      productId: item.productId,
      branchId: item.branchId,
      branchName: item.branchName,
      sku: item.sku,
      name: item.name,
      nameSecondary: item.nameSecondary,
      quantityOnHand: formatBaseQuantity(item.quantityOnHand),
      reorderLevel: formatBaseQuantity(item.reorderLevel),
    })),
    recentInvoices: data.recentInvoices.map((inv) => ({
      id: inv.id,
      invoiceNumber: inv.invoiceNumber,
      customerName: inv.customerName,
      customerNameSecondary: inv.customerNameSecondary,
      issuedAt: inv.issuedAt.toISOString(),
      grandTotal: roundMoney(inv.grandTotal, 2),
      outstandingAmount: roundMoney(inv.outstandingAmount, 2),
      status: inv.status,
    })),
  };
}

export type OwnerAlertSeverity = "CRITICAL" | "WARNING" | "INFO";
export type OwnerAlertCategory =
  | "CASH_VARIANCE"
  | "DAILY_CLOSING"
  | "PENDING_APPROVAL"
  | "LOW_STOCK"
  | "OVERDUE_AR"
  | "OVERDUE_AP";

export interface OwnerAlertItem {
  readonly id: string;
  readonly severity: OwnerAlertSeverity;
  readonly category: OwnerAlertCategory;
  readonly title: string;
  readonly detail: string;
  readonly route: string;
}

export function computeOwnerDashboard(input: {
  readonly queryData: OwnerDashboardQueryData;
  readonly supplierDues: ReturnType<typeof computeSupplierDuesReport>;
  readonly branchId?: string;
}) {
  const { queryData: data, supplierDues } = input;
  let totalCashVariance = "0.00";
  let unreviewedSessionCount = 0;

  for (const sess of data.sessions) {
    if (sess.cashVariance !== null) {
      totalCashVariance = addMoney(totalCashVariance, sess.cashVariance, 2);
    }
    if (sess.handoverDifference !== undefined && sess.handoverDifference !== null) {
      totalCashVariance = addMoney(totalCashVariance, sess.handoverDifference, 2);
    }
    if (sess.status === "CLOSED" || sess.status === "REJECTED") {
      unreviewedSessionCount += 1;
    }
  }

  const netSales = subtractMoney(data.salesSummary.totalSales, data.salesSummary.refundsTotal, 2);
  const digitalSales = addMoney(data.salesSummary.mmqrSales, data.salesSummary.kpaySales, 2);
  const openSessionsCount = data.sessions.filter((s) => s.status === "OPEN").length;

  const expectedBranchCount = Math.max(data.activeBranchCount ?? data.dailyClosings.length, 1);
  let closingStatus: "CONFIRMED" | "REOPENED" | "NOT_CLOSED" | "PARTIAL" = "NOT_CLOSED";
  if (data.dailyClosings.length > 0) {
    if (
      data.dailyClosings.every((c) => c.status === "CONFIRMED") &&
      data.dailyClosings.length >= expectedBranchCount
    ) {
      closingStatus = "CONFIRMED";
    } else if (data.dailyClosings.some((c) => c.status === "REOPENED")) {
      closingStatus = "REOPENED";
    } else {
      closingStatus = "PARTIAL";
    }
  }

  const alerts: OwnerAlertItem[] = [];

  if (compareDecimal(totalCashVariance, "0") !== 0) {
    alerts.push({
      id: "alert-cash-variance",
      severity: "CRITICAL",
      category: "CASH_VARIANCE",
      title: `Cash drawer variance: ${roundMoney(totalCashVariance, 2)} ${data.currency}`,
      detail: `${data.sessions.length} session(s) recorded on ${data.businessDate}; review variances in Cash Management.`,
      route: "/admin/cash",
    });
  }

  if (unreviewedSessionCount > 0 || closingStatus === "REOPENED") {
    alerts.push({
      id: "alert-daily-closing",
      severity: "WARNING",
      category: "DAILY_CLOSING",
      title:
        closingStatus === "REOPENED"
          ? "Daily shop closing was reopened"
          : `${unreviewedSessionCount} closed cashier session(s) await manager review`,
      detail: "Verify drawer counts and confirm daily closing.",
      route: "/admin/cash",
    });
  }

  if (
    data.inventory.pendingAdjustmentCount > 0 ||
    data.pendingPurchaseApprovalsCount > 0 ||
    data.inventory.openStockCountCount > 0
  ) {
    alerts.push({
      id: "alert-pending-approvals",
      severity: "WARNING",
      category: "PENDING_APPROVAL",
      title: "Pending operational approvals",
      detail: `${data.pendingPurchaseApprovalsCount} PO approval(s), ${data.inventory.pendingAdjustmentCount} stock adjustment(s), ${data.inventory.openStockCountCount} open stock count(s).`,
      route: data.pendingPurchaseApprovalsCount > 0 ? "/admin/purchases" : "/admin/inventory",
    });
  }

  if (data.inventory.outOfStockCount > 0 || data.inventory.lowStockCount > 0) {
    alerts.push({
      id: "alert-low-stock",
      severity: data.inventory.outOfStockCount > 0 ? "CRITICAL" : "WARNING",
      category: "LOW_STOCK",
      title: `${data.inventory.outOfStockCount} out-of-stock · ${data.inventory.lowStockCount} low-stock SKUs`,
      detail: "Replenish fast-moving wire and electrical accessories.",
      route: "/admin/inventory",
    });
  }

  if (data.receivables.overdueInvoiceCount > 0) {
    alerts.push({
      id: "alert-overdue-ar",
      severity: "WARNING",
      category: "OVERDUE_AR",
      title: `${data.receivables.overdueInvoiceCount} overdue customer invoice(s)`,
      detail: `Overdue AR balance: ${roundMoney(data.receivables.overdueArTotal, 2)} ${data.currency}.`,
      route: "/admin/payments",
    });
  }

  if (
    supplierDues.summary.overdueCount > 0 ||
    compareDecimal(supplierDues.summary.dueIn7DaysTotal, "0") > 0
  ) {
    alerts.push({
      id: "alert-overdue-ap",
      severity: supplierDues.summary.overdueCount > 0 ? "CRITICAL" : "INFO",
      category: "OVERDUE_AP",
      title: `Supplier AP: ${supplierDues.summary.overdueCount} overdue (${supplierDues.summary.overdueTotal} ${data.currency})`,
      detail: `Due within 7 days: ${supplierDues.summary.dueIn7DaysTotal} ${data.currency}.`,
      route: "/admin/purchases",
    });
  }

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    timezone: data.timezone,
    businessDate: data.businessDate,
    ...(input.branchId ? { branchId: input.branchId } : {}),
    sales: {
      invoiceCount: data.salesSummary.invoiceCount,
      grossSales: roundMoney(data.salesSummary.totalSales, 2),
      refundsTotal: roundMoney(data.salesSummary.refundsTotal, 2),
      netSales,
      cashSales: roundMoney(data.salesSummary.cashSales, 2),
      mmqrSales: roundMoney(data.salesSummary.mmqrSales, 2),
      kpaySales: roundMoney(data.salesSummary.kpaySales, 2),
      digitalSales,
      otherSales: roundMoney(data.salesSummary.otherSales, 2),
      creditSales: roundMoney(data.salesSummary.creditSales, 2),
      customerCollections: roundMoney(data.salesSummary.customerCollectionsTotal, 2),
      expensesTotal: roundMoney(data.salesSummary.expensesTotal, 2),
      cashExpensesTotal: roundMoney(data.salesSummary.cashExpensesTotal, 2),
    },
    cashControl: {
      openSessionsCount,
      closedSessionsCount: data.sessions.length - openSessionsCount,
      unreviewedSessionCount,
      totalCashVariance: roundMoney(totalCashVariance, 2),
      closingStatus,
      closings: data.dailyClosings.map((c) => ({
        id: c.id,
        branchId: c.branchId,
        branchName: c.branchName,
        closingNumber: c.closingNumber,
        status: c.status,
        cashVariance: roundMoney(c.cashVariance, 2),
      })),
    },
    inventory: {
      totalSkus: data.inventory.totalSkus,
      totalWacValue: roundMoney(data.inventory.totalWacValue, 2),
      lowStockCount: data.inventory.lowStockCount,
      outOfStockCount: data.inventory.outOfStockCount,
      pendingAdjustmentCount: data.inventory.pendingAdjustmentCount,
      openStockCountCount: data.inventory.openStockCountCount,
    },
    credit: {
      totalOpenAr: roundMoney(data.receivables.totalOpenAr, 2),
      overdueArTotal: roundMoney(data.receivables.overdueArTotal, 2),
      overdueInvoiceCount: data.receivables.overdueInvoiceCount,
      totalOpenAp: supplierDues.summary.totalOutstanding,
      overdueApTotal: supplierDues.summary.overdueTotal,
      dueIn7DaysApTotal: supplierDues.summary.dueIn7DaysTotal,
      overdueSupplierCount: supplierDues.summary.overdueCount,
      pendingPurchaseApprovalsCount: data.pendingPurchaseApprovalsCount,
    },
    sessions: data.sessions.map((s) => ({
      sessionId: s.sessionId,
      sessionNumber: s.sessionNumber,
      branchName: s.branchName,
      drawerCode: s.drawerCode,
      drawerName: s.drawerName,
      cashierName: s.cashierName ?? "Staff",
      status: s.status,
      openingFloat: roundMoney(s.openingFloat, 2),
      expectedClosingCash:
        s.expectedClosingCash !== null ? roundMoney(s.expectedClosingCash, 2) : null,
      actualClosingCash: s.actualClosingCash !== null ? roundMoney(s.actualClosingCash, 2) : null,
      cashVariance: s.cashVariance !== null ? roundMoney(s.cashVariance, 2) : null,
      varianceReason: s.varianceReason,
      openedAt: s.openedAt.toISOString(),
      closedAt: s.closedAt?.toISOString() ?? null,
    })),
    alerts,
  };
}

function computeSafePercent(numerator: string, denominator: string): string {
  const denom = toDecimal(denominator);
  if (denom.lte(0)) {
    return "0.00";
  }
  return roundMoney(toDecimal(numerator).times(100).div(denom), 2);
}

export function computeProfitLossReport(input: {
  readonly salesData: SalesSummaryQueryData;
  readonly expensesData: ExpensesReportQueryData;
  readonly monthlyRows: readonly ProfitLossMonthlyRow[];
  readonly fromDate: string;
  readonly toDate: string;
}) {
  const { salesData, expensesData, monthlyRows, fromDate, toDate } = input;
  const preTaxSales = subtractMoney(
    salesData.liveInvoices.subtotal,
    salesData.liveInvoices.discountTotal,
    2,
  );
  const preTaxReturns = subtractMoney(
    salesData.returnsSummary.totalRefundAmount,
    salesData.returnsSummary.taxRefundAmount,
    2,
  );
  const netRevenueExTax = subtractMoney(preTaxSales, preTaxReturns, 2);
  const netTaxTotal = subtractMoney(
    salesData.liveInvoices.taxTotal,
    salesData.returnsSummary.taxRefundAmount,
    2,
  );
  const netSalesTotal = subtractMoney(
    salesData.liveInvoices.grandTotal,
    salesData.returnsSummary.totalRefundAmount,
    2,
  );
  const netCogs = roundMoney(
    Decimal.max(
      new Decimal("0"),
      toDecimal(salesData.grossCogs).minus(toDecimal(salesData.returnedCogs)),
    ),
    2,
  );
  const grossProfit = subtractMoney(netRevenueExTax, netCogs, 2);
  const operatingExpensesTotal = roundMoney(expensesData.totalAmount, 2);
  const netOperatingProfit = subtractMoney(grossProfit, operatingExpensesTotal, 2);

  const monthMap = new Map<
    string,
    {
      revenueExTax: string;
      returnsExTax: string;
      grossCogs: string;
      returnedCogs: string;
      operatingExpenses: string;
    }
  >();

  for (const row of monthlyRows) {
    const prev = monthMap.get(row.month) ?? {
      revenueExTax: "0.00",
      returnsExTax: "0.00",
      grossCogs: "0.00",
      returnedCogs: "0.00",
      operatingExpenses: "0.00",
    };
    monthMap.set(row.month, {
      revenueExTax: addMoney(prev.revenueExTax, row.revenueExTax, 2),
      returnsExTax: addMoney(prev.returnsExTax, row.returnsExTax, 2),
      grossCogs: addMoney(prev.grossCogs, row.grossCogs, 2),
      returnedCogs: addMoney(prev.returnedCogs, row.returnedCogs, 2),
      operatingExpenses: prev.operatingExpenses,
    });
  }

  for (const expRow of expensesData.byMonth) {
    const prev = monthMap.get(expRow.month) ?? {
      revenueExTax: "0.00",
      returnsExTax: "0.00",
      grossCogs: "0.00",
      returnedCogs: "0.00",
      operatingExpenses: "0.00",
    };
    monthMap.set(expRow.month, {
      ...prev,
      operatingExpenses: addMoney(prev.operatingExpenses, expRow.totalAmount, 2),
    });
  }

  const monthlySeries = [...monthMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([month, vals]) => {
      const mNetRevenueExTax = subtractMoney(vals.revenueExTax, vals.returnsExTax, 2);
      const mNetCogs = roundMoney(
        Decimal.max(
          new Decimal("0"),
          toDecimal(vals.grossCogs).minus(toDecimal(vals.returnedCogs)),
        ),
        2,
      );
      const mGrossProfit = subtractMoney(mNetRevenueExTax, mNetCogs, 2);
      const mOperatingExpenses = roundMoney(vals.operatingExpenses, 2);
      const mNetOperatingProfit = subtractMoney(mGrossProfit, mOperatingExpenses, 2);
      return {
        month,
        netRevenueExTax: mNetRevenueExTax,
        netCogs: mNetCogs,
        grossProfit: mGrossProfit,
        operatingExpenses: mOperatingExpenses,
        netOperatingProfit: mNetOperatingProfit,
        netMarginPercent: computeSafePercent(mNetOperatingProfit, mNetRevenueExTax),
      };
    });

  const expensesReport = computeExpensesReport(expensesData, fromDate, toDate);

  return {
    currency: salesData.currency,
    currencyScale: salesData.currencyScale,
    fromDate,
    toDate,
    summary: {
      grossSalesTotal: roundMoney(salesData.liveInvoices.grandTotal, 2),
      discountTotal: roundMoney(salesData.liveInvoices.discountTotal, 2),
      returnsTotal: roundMoney(salesData.returnsSummary.totalRefundAmount, 2),
      netTaxTotal,
      netSalesTotal,
      netRevenueExTax,
      netCogs,
      grossProfit,
      grossMarginPercent: computeSafePercent(grossProfit, netRevenueExTax),
      operatingExpensesTotal,
      netOperatingProfit,
      netMarginPercent: computeSafePercent(netOperatingProfit, netRevenueExTax),
      expenseRatioPercent: computeSafePercent(operatingExpensesTotal, netRevenueExTax),
    },
    monthlySeries,
    expenseByCategory: expensesReport.byCategory,
  };
}

export function computePurchasesSummaryReport(input: {
  readonly data: PurchasesSummaryQueryData;
  readonly supplierDues: ReturnType<typeof computeSupplierDuesReport>;
  readonly fromDate: string;
  readonly toDate: string;
}) {
  const { data, supplierDues, fromDate, toDate } = input;
  const grossPurchasesTotal = roundMoney(data.grossPurchasesTotal, 2);
  const receivedValueTotal = roundMoney(data.receivedValueTotal, 2);
  const purchaseReturnsTotal = roundMoney(data.purchaseReturnsTotal, 2);
  const netPurchasesTotal = subtractMoney(grossPurchasesTotal, purchaseReturnsTotal, 2);
  const supplierPaymentsTotal = roundMoney(data.supplierPaymentsTotal, 2);
  const currentOutstandingAp = roundMoney(data.currentOutstandingAp, 2);

  const bySupplier = data.bySupplierRows
    .map((row) => {
      const gross = roundMoney(row.grossPurchasesTotal, 2);
      const returns = roundMoney(row.returnsTotal, 2);
      return {
        supplierId: row.supplierId,
        supplierCode: row.supplierCode,
        supplierName: row.supplierName,
        purchaseCount: row.purchaseCount,
        grnCount: row.grnCount,
        grossPurchasesTotal: gross,
        returnsTotal: returns,
        netPurchasesTotal: subtractMoney(gross, returns, 2),
        paidInPeriodTotal: roundMoney(row.paidInPeriodTotal, 2),
        currentOutstandingAp: roundMoney(row.currentOutstandingAp, 2),
      };
    })
    .sort((a, b) => {
      const netCmp = toDecimal(b.netPurchasesTotal).comparedTo(toDecimal(a.netPurchasesTotal));
      if (netCmp !== 0) {
        return netCmp;
      }
      const apCmp = toDecimal(b.currentOutstandingAp).comparedTo(toDecimal(a.currentOutstandingAp));
      if (apCmp !== 0) {
        return apCmp;
      }
      return a.supplierName.localeCompare(b.supplierName);
    });

  const topProducts = data.topProductRows
    .map((row) => ({
      productId: row.productId,
      sku: row.sku,
      productName: row.productName,
      baseUnitCode: row.baseUnitCode,
      quantityReceived: formatBaseQuantity(row.quantityReceived),
      totalSpend: roundMoney(row.totalSpend, 2),
    }))
    .sort((a, b) => {
      const spendCmp = toDecimal(b.totalSpend).comparedTo(toDecimal(a.totalSpend));
      if (spendCmp !== 0) {
        return spendCmp;
      }
      return toDecimal(b.quantityReceived).comparedTo(toDecimal(a.quantityReceived));
    })
    .slice(0, 15);

  const paymentsByMethod = data.paymentsByMethod
    .map((row) => ({
      paymentMethod: row.paymentMethod,
      count: row.count,
      totalAmount: roundMoney(row.totalAmount, 2),
    }))
    .sort((a, b) => toDecimal(b.totalAmount).comparedTo(toDecimal(a.totalAmount)));

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    summary: {
      purchaseCount: data.purchaseCount,
      receivedGrnCount: data.receivedGrnCount,
      purchaseReturnCount: data.purchaseReturnCount,
      grossPurchasesTotal,
      receivedValueTotal,
      purchaseReturnsTotal,
      netPurchasesTotal,
      supplierPaymentsTotal,
      currentOutstandingAp,
    },
    bySupplier,
    topProducts,
    paymentsByMethod,
    upcomingDues: {
      summary: supplierDues.summary,
      items: supplierDues.items.slice(0, 20),
    },
  };
}

export function computeCashFlowReport(input: {
  readonly data: CashFlowQueryData;
  readonly fromDate: string;
  readonly toDate: string;
}) {
  const { data, fromDate, toDate } = input;
  const customerCollectionsTotal = sumMoney(
    data.inflowsByMethod.map((row) => row.totalAmount),
    2,
  );
  const otherCashInTotal = roundMoney(data.otherCashInTotal, 2);
  const totalInflows = addMoney(customerCollectionsTotal, otherCashInTotal, 2);

  const expensesOutflow = sumMoney(
    data.expensesOutflowByMethod.map((row) => row.totalAmount),
    2,
  );
  const supplierPaymentsOutflow = sumMoney(
    data.supplierPaymentsOutflowByMethod.map((row) => row.totalAmount),
    2,
  );
  const cashRefundsOutflow = sumMoney(
    data.cashRefundsOutflowByMethod.map((row) => row.totalAmount),
    2,
  );
  const totalOutflows = addMoney(
    addMoney(expensesOutflow, supplierPaymentsOutflow, 2),
    cashRefundsOutflow,
    2,
  );
  const netCashFlow = subtractMoney(totalInflows, totalOutflows, 2);
  const cashDropsTotal = roundMoney(data.cashDropsTotal, 2);

  const inflowsByMethod = data.inflowsByMethod
    .map((row) => ({
      paymentMethod: row.paymentMethod,
      count: row.count,
      totalAmount: roundMoney(row.totalAmount, 2),
    }))
    .sort((a, b) => toDecimal(b.totalAmount).comparedTo(toDecimal(a.totalAmount)));

  const outflowsByCategory = [
    ...data.expensesOutflowByMethod.map((row) => ({
      category: "EXPENSES" as const,
      paymentMethod: row.paymentMethod,
      count: row.count,
      totalAmount: roundMoney(row.totalAmount, 2),
    })),
    ...data.supplierPaymentsOutflowByMethod.map((row) => ({
      category: "SUPPLIER_PAYMENTS" as const,
      paymentMethod: row.paymentMethod,
      count: row.count,
      totalAmount: roundMoney(row.totalAmount, 2),
    })),
    ...data.cashRefundsOutflowByMethod.map((row) => ({
      category: "CASH_REFUNDS" as const,
      paymentMethod: row.paymentMethod,
      count: row.count,
      totalAmount: roundMoney(row.totalAmount, 2),
    })),
  ].sort((a, b) => {
    const amtCmp = toDecimal(b.totalAmount).comparedTo(toDecimal(a.totalAmount));
    if (amtCmp !== 0) {
      return amtCmp;
    }
    const catCmp = a.category.localeCompare(b.category);
    if (catCmp !== 0) {
      return catCmp;
    }
    return a.paymentMethod.localeCompare(b.paymentMethod);
  });

  const drawerMovementsByType = data.drawerMovementsByType.map((row) => ({
    movementType: row.movementType,
    direction: row.direction,
    count: row.count,
    totalAmount: roundMoney(row.totalAmount, 2),
  }));

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    summary: {
      customerCollectionsTotal,
      otherCashInTotal,
      totalInflows,
      expensesOutflow,
      supplierPaymentsOutflow,
      cashRefundsOutflow,
      totalOutflows,
      netCashFlow,
      cashDropsTotal,
      openSessionCount: data.openSessionCount,
      closedSessionCount: data.closedSessionCount,
      totalCashVariance: roundMoney(data.totalCashVariance, 2),
    },
    inflowsByMethod,
    outflowsByCategory,
    drawerMovementsByType,
    sessions: data.sessions.map((s) => ({
      sessionId: s.sessionId,
      sessionNumber: s.sessionNumber,
      businessDate: s.businessDate,
      branchName: s.branchName,
      drawerCode: s.drawerCode,
      drawerName: s.drawerName,
      cashierName: s.cashierName,
      status: s.status,
      openingFloat: roundMoney(s.openingFloat, 2),
      expectedClosingCash:
        s.expectedClosingCash !== null ? roundMoney(s.expectedClosingCash, 2) : null,
      actualClosingCash: s.actualClosingCash !== null ? roundMoney(s.actualClosingCash, 2) : null,
      cashVariance: s.cashVariance !== null ? roundMoney(s.cashVariance, 2) : null,
      openedAt: s.openedAt.toISOString(),
      closedAt: s.closedAt?.toISOString() ?? null,
    })),
    dailyClosings: data.dailyClosings.map((c) => ({
      id: c.id,
      branchId: c.branchId,
      branchName: c.branchName,
      closingNumber: c.closingNumber,
      businessDate: c.businessDate,
      status: c.status,
      totalSales: roundMoney(c.totalSales, 2),
      expensesTotal: roundMoney(c.expensesTotal, 2),
      supplierPaymentsTotal: roundMoney(c.supplierPaymentsTotal, 2),
      expectedClosingCash: roundMoney(c.expectedClosingCash, 2),
      actualClosingCash: roundMoney(c.actualClosingCash, 2),
      cashVariance: roundMoney(c.cashVariance, 2),
      sessionCount: c.sessionCount,
    })),
  };
}

export function computeStockMovementsReport(input: {
  readonly data: StockMovementsQueryData;
  readonly fromDate: string;
  readonly toDate: string;
}) {
  const { data, fromDate, toDate } = input;
  let totalMovements = 0;
  let totalUnitsInDec = new Decimal("0");
  let totalUnitsOutDec = new Decimal("0");
  let netUnitsDeltaDec = new Decimal("0");

  const byMovementType = data.byMovementType.map((row) => {
    totalMovements += row.movementCount;
    totalUnitsInDec = totalUnitsInDec.plus(toDecimal(row.quantityIn));
    totalUnitsOutDec = totalUnitsOutDec.plus(toDecimal(row.quantityOut));
    netUnitsDeltaDec = netUnitsDeltaDec.plus(toDecimal(row.netQuantityDelta));
    return {
      movementType: row.movementType,
      movementCount: row.movementCount,
      quantityIn: formatBaseQuantity(row.quantityIn),
      quantityOut: formatBaseQuantity(row.quantityOut),
      netQuantityDelta: formatBaseQuantity(row.netQuantityDelta),
      inCostValue: roundMoney(row.inCostValue, 2),
      outCostValue: roundMoney(row.outCostValue, 2),
    };
  });

  const totalInCostValue = sumMoney(
    byMovementType.map((r) => r.inCostValue),
    2,
  );
  const totalOutCostValue = sumMoney(
    byMovementType.map((r) => r.outCostValue),
    2,
  );

  const topMovedProducts = data.topMovedProducts
    .map((row) => ({
      productId: row.productId,
      sku: row.sku,
      productName: row.productName,
      baseUnitCode: row.baseUnitCode,
      quantityIn: formatBaseQuantity(row.quantityIn),
      quantityOut: formatBaseQuantity(row.quantityOut),
      netQuantityDelta: formatBaseQuantity(row.netQuantityDelta),
      currentOnHand: formatBaseQuantity(row.currentOnHand),
    }))
    .sort((a, b) => {
      const outCmp = toDecimal(b.quantityOut).comparedTo(toDecimal(a.quantityOut));
      if (outCmp !== 0) {
        return outCmp;
      }
      const totalB = toDecimal(b.quantityIn).plus(toDecimal(b.quantityOut));
      const totalA = toDecimal(a.quantityIn).plus(toDecimal(a.quantityOut));
      const totalCmp = totalB.comparedTo(totalA);
      if (totalCmp !== 0) {
        return totalCmp;
      }
      return a.productName.localeCompare(b.productName);
    })
    .slice(0, 20);

  const deadStockItems = data.deadStockItems
    .map((item) => ({
      productId: item.productId,
      sku: item.sku,
      productName: item.productName,
      categoryName: item.categoryName,
      baseUnitCode: item.baseUnitCode,
      quantityOnHand: formatBaseQuantity(item.quantityOnHand),
      averageCost: roundMoney(item.averageCost, 4),
      wacValue: roundMoney(item.wacValue, 2),
      lastSoldAt: item.lastSoldAt?.toISOString() ?? null,
    }))
    .sort((a, b) => {
      const valCmp = toDecimal(b.wacValue).comparedTo(toDecimal(a.wacValue));
      if (valCmp !== 0) {
        return valCmp;
      }
      return a.productName.localeCompare(b.productName);
    })
    .slice(0, 25);

  return {
    currency: data.currency,
    currencyScale: data.currencyScale,
    fromDate,
    toDate,
    summary: {
      totalMovements,
      totalUnitsIn: formatBaseQuantity(totalUnitsInDec),
      totalUnitsOut: formatBaseQuantity(totalUnitsOutDec),
      netUnitsDelta: formatBaseQuantity(netUnitsDeltaDec),
      totalInCostValue,
      totalOutCostValue,
      deadStockSkuCount: data.deadStockSkuCount,
      deadStockWacValue: roundMoney(data.deadStockWacValue, 2),
    },
    byMovementType,
    topMovedProducts,
    deadStockItems,
  };
}
