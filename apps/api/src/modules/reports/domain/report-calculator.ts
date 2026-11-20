import {
  addMoney,
  multiplyMoney,
  roundMoney,
  roundQuantity,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Decimal } from "decimal.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type {
  ExpensesReportQueryData,
  InventoryValuationRow,
  LoyaltyReportQueryData,
  OpenApPurchaseRow,
  OpenArInvoiceRow,
  SalesSummaryQueryData,
} from "./report.repository.js";

const DAY_MS = 24 * 60 * 60 * 1000;
const MAX_REPORT_SPAN_DAYS = 366;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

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
): {
  readonly fromDateStr: string;
  readonly toDateStr: string;
  readonly from: Date;
  readonly to: Date;
} {
  const defaultToStr = now.toISOString().slice(0, 10);
  const defaultFromDate = new Date(
    Date.UTC(now.getUTCFullYear(), now.getUTCMonth(), now.getUTCDate() - 29),
  );
  const defaultFromStr = defaultFromDate.toISOString().slice(0, 10);

  const effectiveToStr = toDate ?? defaultToStr;
  const effectiveFromStr = fromDate ?? defaultFromStr;

  if (!ISO_DATE_PATTERN.test(effectiveFromStr) || !ISO_DATE_PATTERN.test(effectiveToStr)) {
    throw new ValidationDomainError(
      "Report date bounds must use YYYY-MM-DD format.",
      "INVALID_REPORT_DATE_RANGE",
    );
  }

  const from = new Date(`${effectiveFromStr}T00:00:00.000Z`);
  const to = new Date(`${effectiveToStr}T23:59:59.999Z`);
  if (
    Number.isNaN(from.getTime()) ||
    Number.isNaN(to.getTime()) ||
    from.toISOString().slice(0, 10) !== effectiveFromStr ||
    to.toISOString().slice(0, 10) !== effectiveToStr
  ) {
    throw new ValidationDomainError(
      "Invalid calendar date in report range.",
      "INVALID_REPORT_DATE_RANGE",
    );
  }

  if (from.getTime() > to.getTime()) {
    throw new ValidationDomainError(
      "fromDate cannot be later than toDate.",
      "INVALID_REPORT_DATE_RANGE",
    );
  }

  const spanDays = Math.floor((to.getTime() - from.getTime()) / DAY_MS) + 1;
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
): {
  readonly asOfDateStr: string;
  readonly asOf: Date;
} {
  const effectiveStr = asOfDate ?? now.toISOString().slice(0, 10);
  if (!ISO_DATE_PATTERN.test(effectiveStr)) {
    throw new ValidationDomainError("asOfDate must use YYYY-MM-DD format.", "INVALID_DATE");
  }
  const asOf = new Date(`${effectiveStr}T23:59:59.999Z`);
  if (Number.isNaN(asOf.getTime()) || asOf.toISOString().slice(0, 10) !== effectiveStr) {
    throw new ValidationDomainError("Invalid asOfDate calendar value.", "INVALID_DATE");
  }
  return { asOfDateStr: effectiveStr, asOf };
}

export function classifyAgingBucket(
  dueAt: Date | null,
  fallbackOriginAt: Date,
  asOfDate: Date,
): AgingBucketKey {
  const baseline = dueAt ?? fallbackOriginAt;
  const baselineUtcDay = Date.UTC(
    baseline.getUTCFullYear(),
    baseline.getUTCMonth(),
    baseline.getUTCDate(),
  );
  const asOfUtcDay = Date.UTC(
    asOfDate.getUTCFullYear(),
    asOfDate.getUTCMonth(),
    asOfDate.getUTCDate(),
  );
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
    current: "0.0000",
    days1To30: "0.0000",
    days31To60: "0.0000",
    days61To90: "0.0000",
    days90Plus: "0.0000",
  };
}

function finalizeBuckets(raw: Record<AgingBucketKey, string>): AgingBuckets {
  const total = addMoney(
    addMoney(raw.current, raw.days1To30, 4),
    addMoney(raw.days31To60, addMoney(raw.days61To90, raw.days90Plus, 4), 4),
    4,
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
  const preTaxSales = subtractMoney(data.liveInvoices.subtotal, data.liveInvoices.discountTotal, 4);
  const preTaxReturns = subtractMoney(
    data.returnsSummary.totalRefundAmount,
    data.returnsSummary.taxRefundAmount,
    4,
  );
  const netRevenueExTax = subtractMoney(preTaxSales, preTaxReturns, 4);
  const netSalesTotal = subtractMoney(
    data.liveInvoices.grandTotal,
    data.returnsSummary.totalRefundAmount,
    4,
  );
  const netCogs = roundMoney(
    Decimal.max(new Decimal("0"), toDecimal(data.grossCogs).minus(toDecimal(data.returnedCogs))),
    4,
  );
  const grossProfit = subtractMoney(netRevenueExTax, netCogs, 4);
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
      returnsTotal: "0.0000",
      invoiceCount: s.invoiceCount,
    });
  }
  for (const r of data.dailyReturnRows) {
    const prev = dayMap.get(r.day) ?? {
      salesTotal: "0.0000",
      returnsTotal: "0.0000",
      invoiceCount: 0,
    };
    dayMap.set(r.day, {
      ...prev,
      returnsTotal: addMoney(prev.returnsTotal, r.returnsTotal, 4),
    });
  }

  const dailySeries = [...dayMap.entries()]
    .sort(([a], [b]) => a.localeCompare(b))
    .map(([date, vals]) => ({
      date,
      invoiceCount: vals.invoiceCount,
      salesTotal: roundMoney(vals.salesTotal, 4),
      returnsTotal: roundMoney(vals.returnsTotal, 4),
      netSalesTotal: subtractMoney(vals.salesTotal, vals.returnsTotal, 4),
    }));

  const topProducts = data.productSalesRows
    .map((row) => ({
      productId: row.productId,
      sku: row.sku,
      productName: row.productName,
      netBaseQuantity: roundQuantity(
        toDecimal(row.baseQuantitySold).minus(toDecimal(row.baseQuantityReturned)),
        4,
      ),
      netSalesAmount: subtractMoney(row.grossAmount, row.returnedAmount, 4),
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
    const availableQuantity = subtractMoney(row.quantityOnHand, row.reservedQuantity, 4);
    const stockValue = multiplyMoney(row.quantityOnHand, row.averageCost, 4);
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
  let totalQuantityOnHand = "0.0000";
  let totalInventoryValue = "0.0000";
  let lowStockCount = 0;

  for (const item of computeInventoryValuationItems(rows)) {
    totalQuantityOnHand = addMoney(totalQuantityOnHand, item.quantityOnHand, 4);
    totalInventoryValue = addMoney(totalInventoryValue, item.stockValue, 4);
    if (item.isLowStock) {
      lowStockCount += 1;
    }
  }

  return {
    totalSkus: rows.length,
    totalQuantityOnHand,
    totalInventoryValue,
    lowStockCount,
  };
}

export function computeArAgingReport(input: {
  readonly currency: string;
  readonly currencyScale: number;
  readonly asOfDateStr: string;
  readonly asOf: Date;
  readonly rows: readonly OpenArInvoiceRow[];
}) {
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
    const bucket = classifyAgingBucket(row.dueAt, row.issuedAt, input.asOf);
    summaryBuckets[bucket] = addMoney(summaryBuckets[bucket], row.outstandingAmount, 4);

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
    entry.buckets[bucket] = addMoney(entry.buckets[bucket], row.outstandingAmount, 4);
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
  readonly rows: readonly OpenApPurchaseRow[];
}) {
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
    const bucket = classifyAgingBucket(effectiveDue, row.purchasedAt, input.asOf);
    summaryBuckets[bucket] = addMoney(summaryBuckets[bucket], row.outstandingAmount, 4);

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
    entry.buckets[bucket] = addMoney(entry.buckets[bucket], row.outstandingAmount, 4);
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
  const estimatedNetLiabilityAmount = multiplyMoney(data.totalPositivePoints, ratio, 4);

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
