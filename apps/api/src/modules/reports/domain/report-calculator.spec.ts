import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  classifyAgingBucket,
  computeApAgingReport,
  computeArAgingReport,
  computeExpensesReport,
  computeInventoryValuationSummary,
  computeLoyaltyReport,
  computeSalesSummaryReport,
  resolveReportDateRange,
} from "./report-calculator.js";

describe("report-calculator", () => {
  it("validates report date bounds and rejects inverted or >366 day spans", () => {
    const fixedNow = new Date("2026-11-20T12:00:00.000Z");
    const defaultRange = resolveReportDateRange(undefined, undefined, fixedNow);
    expect(defaultRange.fromDateStr).toBe("2026-10-22");
    expect(defaultRange.toDateStr).toBe("2026-11-20");

    expect(() => resolveReportDateRange("2026-11-21", "2026-11-20")).toThrow(ValidationDomainError);
    expect(() => resolveReportDateRange("2025-01-01", "2026-12-31")).toThrow(ValidationDomainError);
    expect(() => resolveReportDateRange("2026-02-30", "2026-03-01")).toThrow(ValidationDomainError);
  });

  it("computes sales summary, WAC gross margin, and inventory valuation accurately", () => {
    const report = computeSalesSummaryReport(
      {
        currency: "MMK",
        currencyScale: 0,
        liveInvoices: {
          invoiceCount: 2,
          subtotal: "55000.0000",
          discountTotal: "5000.0000",
          taxTotal: "0.0000",
          grandTotal: "50000.0000",
        },
        historicalMigrated: {
          invoiceCount: 1,
          grandTotal: "12000.0000",
          outstandingAmount: "2000.0000",
        },
        returnsSummary: {
          returnCount: 1,
          totalRefundAmount: "10000.0000",
          taxRefundAmount: "0.0000",
        },
        grossCogs: "30000.0000",
        returnedCogs: "6000.0000",
        paymentsByMethod: [{ paymentMethod: "CASH", count: 2, totalAmount: "40000.0000" }],
        dailySalesRows: [{ day: "2026-11-20", salesTotal: "50000.0000", invoiceCount: 2 }],
        dailyReturnRows: [{ day: "2026-11-20", returnsTotal: "10000.0000" }],
        productSalesRows: [],
      },
      "2026-11-01",
      "2026-11-20",
    );

    expect(report.summary.netRevenueExTax).toBe("40000.0000");
    expect(report.summary.netCogs).toBe("24000.0000");
    expect(report.summary.grossProfit).toBe("16000.0000");
    expect(report.summary.grossMarginPercent).toBe("40.00");

    const inv = computeInventoryValuationSummary([
      {
        branchId: "b1",
        branchCode: "MAIN",
        branchName: "Main",
        productId: "p1",
        sku: "LED-12W",
        productName: "LED 12W",
        categoryName: null,
        baseUnitCode: "PCS",
        quantityOnHand: "10.0000",
        reservedQuantity: "2.0000",
        averageCost: "3200.0000",
        reorderLevel: "12.0000",
      },
    ]);
    expect(inv.totalInventoryValue).toBe("32000.0000");
    expect(inv.lowStockCount).toBe(1);
  });

  it("classifies AR and AP aging buckets and calculates expense shares and loyalty liability", () => {
    const asOf = new Date("2026-11-20T23:59:59.999Z");
    expect(classifyAgingBucket(new Date("2026-11-25T00:00:00Z"), asOf, asOf)).toBe("current");
    expect(classifyAgingBucket(new Date("2026-11-10T00:00:00Z"), asOf, asOf)).toBe("days1To30");
    expect(classifyAgingBucket(new Date("2026-10-10T00:00:00Z"), asOf, asOf)).toBe("days31To60");
    expect(classifyAgingBucket(new Date("2026-09-01T00:00:00Z"), asOf, asOf)).toBe("days61To90");
    expect(classifyAgingBucket(new Date("2026-08-01T00:00:00Z"), asOf, asOf)).toBe("days90Plus");

    const ar = computeArAgingReport({
      currency: "MMK",
      currencyScale: 0,
      asOfDateStr: "2026-11-20",
      asOf,
      rows: [
        {
          customerId: "c1",
          customerCode: "C-1",
          customerName: "Kyaw",
          customerPhone: null,
          creditLimit: null,
          issuedAt: new Date("2026-10-01T00:00:00Z"),
          dueAt: new Date("2026-10-15T00:00:00Z"),
          outstandingAmount: "50000.0000",
        },
      ],
    });
    expect(ar.summary.days31To60).toBe("50000.0000");
    expect(ar.summary.totalOutstanding).toBe("50000.0000");

    const ap = computeApAgingReport({
      currency: "MMK",
      currencyScale: 0,
      asOfDateStr: "2026-11-20",
      asOf,
      rows: [
        {
          supplierId: "s1",
          supplierCode: "S-1",
          supplierName: "Wholesale",
          paymentTermsDays: 14,
          purchasedAt: new Date("2026-11-01T00:00:00Z"),
          dueAt: null,
          outstandingAmount: "80000.0000",
        },
      ],
    });
    expect(ap.summary.days1To30).toBe("80000.0000");

    const exp = computeExpensesReport(
      {
        currency: "MMK",
        currencyScale: 0,
        postedCount: 2,
        totalAmount: "200000.0000",
        voidedCount: 1,
        voidedTotal: "50000.0000",
        byCategory: [
          { categoryId: "cat1", categoryName: "Rent", expenseCount: 1, totalAmount: "150000.0000" },
          { categoryId: "cat2", categoryName: "Power", expenseCount: 1, totalAmount: "50000.0000" },
        ],
        byBranch: [],
        byMonth: [],
      },
      "2026-11-01",
      "2026-11-20",
    );
    expect(exp.byCategory[0]?.sharePercent).toBe("75.00");
    expect(exp.byCategory[1]?.sharePercent).toBe("25.00");

    const loy = computeLoyaltyReport(
      {
        currency: "MMK",
        currencyScale: 0,
        activeProgram: {
          id: "prog1",
          name: "Pilot Loyalty",
          pointsCurrencyRatio: "10.0000",
          expiryDays: 365,
          allowNegativeClawback: false,
        },
        totalAccounts: 2,
        totalPositivePoints: "120.0000",
        totalNegativePoints: "-10.0000",
        totalLifetimeEarned: "200.0000",
        totalLifetimeRedeemed: "80.0000",
        periodByType: [
          { txType: "EARN", pointsDeltaSum: "200.0000" },
          { txType: "REDEEM", pointsDeltaSum: "-80.0000" },
        ],
        expiringSoonLotCount: 1,
        expiringSoonPoints: "20.0000",
        topAccounts: [],
      },
      "2026-11-01",
      "2026-11-20",
    );
    expect(loy.summary.estimatedNetLiabilityAmount).toBe("1200.0000");
    expect(loy.summary.redeemedInPeriod).toBe("80.0000");
  });
});
