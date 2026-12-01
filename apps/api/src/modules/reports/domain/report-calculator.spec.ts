import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  classifyAgingBucket,
  computeApAgingReport,
  computeArAgingReport,
  computeDashboardSummary,
  computeExpensesReport,
  computeInventoryValuationSummary,
  computeLoyaltyReport,
  computeOwnerDashboard,
  computeSalesSummaryReport,
  computeSupplierDuesReport,
  parseReportAsOfDate,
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

    expect(report.summary.netRevenueExTax).toBe("40000.00");
    expect(report.summary.netCogs).toBe("24000.00");
    expect(report.summary.grossProfit).toBe("16000.00");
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
        quantityOnHand: "10.0",
        reservedQuantity: "2.0",
        averageCost: "3200.0000",
        reorderLevel: "12.0",
      },
    ]);
    expect(inv.totalInventoryValue).toBe("32000.00");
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
          outstandingAmount: "50000.00",
        },
      ],
    });
    expect(ar.summary.days31To60).toBe("50000.00");
    expect(ar.summary.totalOutstanding).toBe("50000.00");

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
          outstandingAmount: "80000.00",
        },
      ],
    });
    expect(ap.summary.days1To30).toBe("80000.00");

    const exp = computeExpensesReport(
      {
        currency: "MMK",
        currencyScale: 0,
        postedCount: 2,
        totalAmount: "200000.00",
        voidedCount: 1,
        voidedTotal: "50000.00",
        byCategory: [
          { categoryId: "cat1", categoryName: "Rent", expenseCount: 1, totalAmount: "150000.00" },
          { categoryId: "cat2", categoryName: "Power", expenseCount: 1, totalAmount: "50000.00" },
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
    expect(loy.summary.estimatedNetLiabilityAmount).toBe("1200.00");
    expect(loy.summary.redeemedInPeriod).toBe("80.0000");
  });

  it("computes dashboard KPIs, continuous dailyTrend, and net topProducts via exact Decimal arithmetic", () => {
    const dashboard = computeDashboardSummary(
      {
        currency: "MMK",
        currencyScale: 0,
        liveInvoices: {
          invoiceCount: 4,
          subtotal: "120000.0000",
          discountTotal: "10000.0000",
          taxTotal: "0.0000",
          grandTotal: "110000.0000",
        },
        returnsSummary: {
          totalRefundAmount: "10000.0000",
          taxRefundAmount: "0.0000",
        },
        grossCogs: "70000.0000",
        returnedCogs: "10000.0000",
        collectedPaymentsTotal: "85000.0000",
        outstandingAr: "25000.0000",
        overdueInvoiceCount: 1,
        outstandingAp: "40000.0000",
        operatingExpensesTotal: "15000.0000",
        inventoryWacValue: "500000.0000",
        lowStockCount: 2,
        pendingPurchaseCount: 1,
        dailySalesRows: [
          { day: "2026-11-18", salesTotal: "50000.0000" },
          { day: "2026-11-20", salesTotal: "60000.0000" },
        ],
        dailyReturnRows: [{ day: "2026-11-20", returnsTotal: "10000.0000" }],
        dailyPaymentRows: [{ day: "2026-11-19", amountTotal: "85000.0000" }],
        dailyExpenseRows: [{ day: "2026-11-18", amountTotal: "15000.0000" }],
        paymentMix: [{ method: "CASH", amount: "85000.0000", count: 3 }],
        topProductSalesRows: [
          {
            productId: "p1",
            sku: "CBL-25MM",
            name: "2.5mm Copper Wire",
            nameSecondary: "၂.၅ မီလီ ကြေးနီကြိုး",
            baseUnitName: "Roll",
            quantitySold: "5.0000",
            grossRevenue: "80000.0000",
            quantityReturned: "1.0000",
            returnedRevenue: "10000.0000",
          },
          {
            productId: "p2",
            sku: "LED-12W",
            name: "12W LED Bulb",
            nameSecondary: "၁၂ ဝပ် မီးလုံး",
            baseUnitName: "Piece",
            quantitySold: "10.0000",
            grossRevenue: "40000.0000",
            quantityReturned: "0.0000",
            returnedRevenue: "0.0000",
          },
        ],
        lowStockItems: [
          {
            productId: "p2",
            branchId: "b1",
            branchName: "Main Branch",
            sku: "LED-12W",
            name: "12W LED Bulb",
            nameSecondary: "၁၂ ဝပ် မီးလုံး",
            quantityOnHand: "3.0000",
            reorderLevel: "10.0000",
          },
        ],
        recentInvoices: [
          {
            id: "inv-1",
            invoiceNumber: "INV-2026-00001",
            customerName: "Ko Min Contractor",
            customerNameSecondary: "ကိုမင်း ကန်ထရိုက်",
            issuedAt: new Date("2026-11-20T08:00:00.000Z"),
            grandTotal: "60000.0000",
            outstandingAmount: "25000.0000",
            status: "FINALIZED",
          },
        ],
      },
      "2026-11-18",
      "2026-11-20",
      "b1",
    );

    expect(dashboard.branchId).toBe("b1");
    expect(dashboard.kpis).toEqual({
      netSales: "100000.00",
      invoiceCount: 4,
      collectedPayments: "85000.00",
      outstandingAr: "25000.00",
      overdueInvoiceCount: 1,
      outstandingAp: "40000.00",
      operatingExpenses: "15000.00",
      estimatedGrossProfit: "40000.00",
      grossMarginPercent: "40.00",
      inventoryWacValue: "500000.00",
      lowStockCount: 2,
      pendingPurchaseCount: 1,
    });
    expect(dashboard.dailyTrend).toEqual([
      {
        date: "2026-11-18",
        netSales: "50000.00",
        collectedPayments: "0.00",
        expenses: "15000.00",
      },
      {
        date: "2026-11-19",
        netSales: "0.00",
        collectedPayments: "85000.00",
        expenses: "0.00",
      },
      {
        date: "2026-11-20",
        netSales: "50000.00",
        collectedPayments: "0.00",
        expenses: "0.00",
      },
    ]);
    expect(dashboard.topProducts[0]).toMatchObject({
      productId: "p1",
      quantitySold: "4.0000",
      netRevenue: "70000.00",
    });
    expect(dashboard.recentInvoices[0]?.issuedAt).toBe("2026-11-20T08:00:00.000Z");
  });

  it("classifies overdue and upcoming supplier dues within horizon days", () => {
    const report = computeSupplierDuesReport({
      currency: "MMK",
      currencyScale: 0,
      asOfDateStr: "2026-11-26",
      asOf: new Date("2026-11-26T23:59:59.999Z"),
      horizonDays: 30,
      rows: [
        {
          documentType: "SUPPLIER_INVOICE",
          documentId: "sinv-1",
          documentNumber: "SINV-2026-00001",
          supplierReferenceNo: "BILL-1",
          purchaseId: "po-1",
          purchaseNumber: "PO-2026-00001",
          branchId: "b1",
          branchCode: "MAIN",
          branchName: "Main Shop",
          supplierId: "s1",
          supplierCode: "SUP-1",
          supplierName: "Vendor A",
          paymentTermsDays: 30,
          creditTermDays: 30,
          documentDate: new Date("2026-10-20T00:00:00Z"),
          dueDate: new Date("2026-11-19T00:00:00Z"),
          totalAmount: "40000.00",
          outstandingAmount: "40000.00",
        },
        {
          documentType: "SUPPLIER_INVOICE",
          documentId: "sinv-2",
          documentNumber: "SINV-2026-00002",
          supplierReferenceNo: "BILL-2",
          purchaseId: "po-2",
          purchaseNumber: "PO-2026-00002",
          branchId: "b1",
          branchCode: "MAIN",
          branchName: "Main Shop",
          supplierId: "s1",
          supplierCode: "SUP-1",
          supplierName: "Vendor A",
          paymentTermsDays: 30,
          creditTermDays: 30,
          documentDate: new Date("2026-11-01T00:00:00Z"),
          dueDate: new Date("2026-12-01T00:00:00Z"),
          totalAmount: "60000.00",
          outstandingAmount: "60000.00",
        },
        {
          documentType: "PURCHASE_ORDER",
          documentId: "po-3",
          documentNumber: "PO-2026-00003",
          supplierReferenceNo: null,
          purchaseId: "po-3",
          purchaseNumber: "PO-2026-00003",
          branchId: "b1",
          branchCode: "MAIN",
          branchName: "Main Shop",
          supplierId: "s2",
          supplierCode: "SUP-2",
          supplierName: "Vendor B",
          paymentTermsDays: 45,
          creditTermDays: 45,
          documentDate: new Date("2026-11-26T00:00:00Z"),
          dueDate: null,
          totalAmount: "50000.00",
          outstandingAmount: "50000.00",
        },
      ],
    });

    expect(report.summary.overdueTotal).toBe("40000.00");
    expect(report.summary.dueIn7DaysTotal).toBe("60000.00");
    expect(report.summary.dueIn60DaysTotal).toBe("50000.00");
    expect(report.summary.totalOutstanding).toBe("150000.00");
    expect(report.summary.overdueCount).toBe(1);
    expect(report.summary.upcomingWithinHorizonCount).toBe(1);
    expect(report.items.map((item) => item.documentId)).toEqual(["sinv-1", "sinv-2", "po-3"]);
  });

  it("computes owner dashboard sales breakdown, variance alerts, and dues via Decimal arithmetic", () => {
    const ownerDash = computeOwnerDashboard({
      branchId: "b1",
      queryData: {
        currency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        businessDate: "2026-11-26",
        salesSummary: {
          invoiceCount: 5,
          totalSales: "250000.00",
          creditSales: "40000.00",
          cashSales: "120000.00",
          mmqrSales: "50000.00",
          kpaySales: "40000.00",
          otherSales: "0.00",
          refundsTotal: "10000.00",
          customerCollectionsTotal: "35000.00",
          expensesTotal: "15000.00",
          cashExpensesTotal: "10000.00",
        },
        sessions: [
          {
            sessionId: "sess-1",
            sessionNumber: "SESS-001",
            branchName: "Main Shop",
            drawerCode: "CTR-1",
            drawerName: "Counter 1",
            cashierUserId: "u1",
            cashierName: "Daw Mya",
            status: "CLOSED",
            openingFloat: "50000.00",
            expectedClosingCash: "160000.00",
            actualClosingCash: "158000.00",
            cashVariance: "-2000.00",
            varianceReason: "Change miscount",
            openedAt: new Date("2026-11-26T02:00:00Z"),
            closedAt: new Date("2026-11-26T11:30:00Z"),
          },
        ],
        dailyClosings: [],
        inventory: {
          totalSkus: 120,
          totalWacValue: "4500000.00",
          lowStockCount: 3,
          outOfStockCount: 1,
          pendingAdjustmentCount: 2,
          openStockCountCount: 1,
        },
        receivables: {
          totalOpenAr: "95000.00",
          overdueArTotal: "25000.00",
          overdueInvoiceCount: 2,
        },
        pendingPurchaseApprovalsCount: 1,
      },
      supplierDues: computeSupplierDuesReport({
        currency: "MMK",
        currencyScale: 0,
        asOfDateStr: "2026-11-26",
        asOf: new Date("2026-11-26T23:59:59.999Z"),
        horizonDays: 30,
        rows: [
          {
            documentType: "SUPPLIER_INVOICE",
            documentId: "sinv-overdue",
            documentNumber: "SINV-1",
            supplierReferenceNo: "REF-1",
            purchaseId: "po-1",
            purchaseNumber: "PO-1",
            branchId: "b1",
            branchCode: "MAIN",
            branchName: "Main Shop",
            supplierId: "sup-1",
            supplierCode: "SUP-1",
            supplierName: "Cable Supply",
            paymentTermsDays: 30,
            creditTermDays: 30,
            documentDate: new Date("2026-10-10T00:00:00Z"),
            dueDate: new Date("2026-11-09T00:00:00Z"),
            totalAmount: "60000.00",
            outstandingAmount: "60000.00",
          },
        ],
      }),
    });

    expect(ownerDash.sales.netSales).toBe("240000.00");
    expect(ownerDash.sales.digitalSales).toBe("90000.00");
    expect(ownerDash.cashControl.totalCashVariance).toBe("-2000.00");
    expect(ownerDash.cashControl.unreviewedSessionCount).toBe(1);
    expect(ownerDash.cashControl.closingStatus).toBe("NOT_CLOSED");
    expect(ownerDash.credit.totalOpenAp).toBe("60000.00");
    expect(ownerDash.alerts.map((a) => a.category)).toEqual([
      "CASH_VARIANCE",
      "DAILY_CLOSING",
      "PENDING_APPROVAL",
      "LOW_STOCK",
      "OVERDUE_AR",
      "OVERDUE_AP",
    ]);
  });

  it("reports PARTIAL closingStatus when only some active branches are confirmed and adds handoverDifference into totalCashVariance", () => {
    const ownerDash = computeOwnerDashboard({
      queryData: {
        currency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        businessDate: "2026-11-26",
        activeBranchCount: 2,
        salesSummary: {
          invoiceCount: 1,
          totalSales: "100000.00",
          creditSales: "0.00",
          cashSales: "100000.00",
          mmqrSales: "0.00",
          kpaySales: "0.00",
          otherSales: "0.00",
          refundsTotal: "0.00",
          customerCollectionsTotal: "0.00",
          expensesTotal: "0.00",
          cashExpensesTotal: "0.00",
        },
        sessions: [
          {
            sessionId: "sess-1",
            sessionNumber: "CS-1",
            branchName: "Main",
            drawerCode: "D1",
            drawerName: "Drawer 1",
            cashierUserId: "u1",
            cashierName: "Aung",
            status: "REVIEWED",
            openingFloat: "50000.00",
            expectedClosingCash: "100000.00",
            actualClosingCash: "99000.00",
            cashVariance: "-1000.00",
            handoverDifference: "-500.00",
            varianceReason: "Short",
            openedAt: new Date("2026-11-26T02:00:00Z"),
            closedAt: new Date("2026-11-26T10:00:00Z"),
          },
        ],
        dailyClosings: [
          {
            id: "dc-1",
            branchId: "b1",
            branchName: "Main",
            closingNumber: "DC-1",
            status: "CONFIRMED",
            cashVariance: "-1500.00",
          },
        ],
        inventory: {
          totalSkus: 10,
          totalWacValue: "100000.00",
          lowStockCount: 0,
          outOfStockCount: 0,
          pendingAdjustmentCount: 0,
          openStockCountCount: 0,
        },
        receivables: {
          totalOpenAr: "0.00",
          overdueArTotal: "0.00",
          overdueInvoiceCount: 0,
        },
        pendingPurchaseApprovalsCount: 0,
      },
      supplierDues: computeSupplierDuesReport({
        currency: "MMK",
        currencyScale: 0,
        asOfDateStr: "2026-11-26",
        asOf: new Date("2026-11-26T23:59:59.999Z"),
        horizonDays: 30,
        rows: [],
      }),
    });

    expect(ownerDash.cashControl.closingStatus).toBe("PARTIAL");
    expect(ownerDash.cashControl.totalCashVariance).toBe("-1500.00");
  });

  it("resolves report date ranges and asOfDate in tenant Asia/Yangon timezone", () => {
    // 2026-11-20T18:00:00.000Z is 2026-11-21 00:30 in Asia/Yangon (+06:30)
    const yangonMidnightCross = new Date("2026-11-20T18:00:00.000Z");
    const defaultRange = resolveReportDateRange(
      undefined,
      undefined,
      yangonMidnightCross,
      "Asia/Yangon",
    );
    expect(defaultRange.toDateStr).toBe("2026-11-21");
    expect(defaultRange.fromDateStr).toBe("2026-10-23");
    expect(defaultRange.from.toISOString()).toBe("2026-10-22T17:30:00.000Z");
    expect(defaultRange.to.toISOString()).toBe("2026-11-21T17:29:59.999Z");

    const explicitRange = resolveReportDateRange(
      "2026-11-20",
      "2026-11-20",
      yangonMidnightCross,
      "Asia/Yangon",
    );
    expect(explicitRange.from.toISOString()).toBe("2026-11-19T17:30:00.000Z");
    expect(explicitRange.to.toISOString()).toBe("2026-11-20T17:29:59.999Z");

    const defaultAsOf = parseReportAsOfDate(undefined, yangonMidnightCross, "Asia/Yangon");
    expect(defaultAsOf.asOfDateStr).toBe("2026-11-21");
    expect(defaultAsOf.asOf.toISOString()).toBe("2026-11-21T17:29:59.999Z");

    const explicitAsOf = parseReportAsOfDate("2026-11-20", yangonMidnightCross, "Asia/Yangon");
    expect(explicitAsOf.asOf.toISOString()).toBe("2026-11-20T17:29:59.999Z");
  });
});
