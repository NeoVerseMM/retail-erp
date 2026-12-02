import { describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  classifyAgingBucket,
  computeApAgingReport,
  computeArAgingReport,
  computeCashFlowReport,
  computeDashboardSummary,
  computeExpensesReport,
  computeInventoryValuationSummary,
  computeLoyaltyReport,
  computeOwnerDashboard,
  computeProfitLossReport,
  computePurchasesSummaryReport,
  computeSalesSummaryReport,
  computeStockMovementsReport,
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

  it("computes profit & loss statement including negative net profit and zero revenue edge case", () => {
    const positivePnl = computeProfitLossReport({
      fromDate: "2026-10-01",
      toDate: "2026-11-30",
      salesData: {
        currency: "MMK",
        currencyScale: 0,
        liveInvoices: {
          invoiceCount: 3,
          subtotal: "110000.00",
          discountTotal: "5000.00",
          taxTotal: "5000.00",
          grandTotal: "110000.00",
        },
        historicalMigrated: { invoiceCount: 0, grandTotal: "0.00", outstandingAmount: "0.00" },
        returnsSummary: {
          returnCount: 1,
          totalRefundAmount: "10500.00",
          taxRefundAmount: "500.00",
        },
        grossCogs: "60000.00",
        returnedCogs: "5000.00",
        paymentsByMethod: [],
        dailySalesRows: [],
        dailyReturnRows: [],
        productSalesRows: [],
      },
      expensesData: {
        currency: "MMK",
        currencyScale: 0,
        postedCount: 2,
        totalAmount: "20000.00",
        voidedCount: 0,
        voidedTotal: "0.00",
        byCategory: [
          { categoryId: "c1", categoryName: "Rent", expenseCount: 1, totalAmount: "15000.00" },
          { categoryId: "c2", categoryName: "Power", expenseCount: 1, totalAmount: "5000.00" },
        ],
        byBranch: [],
        byMonth: [
          { month: "2026-10", expenseCount: 1, totalAmount: "5000.00" },
          { month: "2026-11", expenseCount: 1, totalAmount: "15000.00" },
        ],
      },
      monthlyRows: [
        {
          month: "2026-11",
          revenueExTax: "105000.00",
          returnsExTax: "10000.00",
          grossCogs: "60000.00",
          returnedCogs: "5000.00",
        },
      ],
    });

    expect(positivePnl.summary).toEqual({
      grossSalesTotal: "110000.00",
      discountTotal: "5000.00",
      returnsTotal: "10500.00",
      netTaxTotal: "4500.00",
      netSalesTotal: "99500.00",
      netRevenueExTax: "95000.00",
      netCogs: "55000.00",
      grossProfit: "40000.00",
      grossMarginPercent: "42.11",
      operatingExpensesTotal: "20000.00",
      netOperatingProfit: "20000.00",
      netMarginPercent: "21.05",
      expenseRatioPercent: "21.05",
    });
    expect(positivePnl.monthlySeries).toEqual([
      {
        month: "2026-10",
        netRevenueExTax: "0.00",
        netCogs: "0.00",
        grossProfit: "0.00",
        operatingExpenses: "5000.00",
        netOperatingProfit: "-5000.00",
        netMarginPercent: "0.00",
      },
      {
        month: "2026-11",
        netRevenueExTax: "95000.00",
        netCogs: "55000.00",
        grossProfit: "40000.00",
        operatingExpenses: "15000.00",
        netOperatingProfit: "25000.00",
        netMarginPercent: "26.32",
      },
    ]);
    expect(positivePnl.expenseByCategory[0]?.sharePercent).toBe("75.00");

    // Negative operating profit when expenses exceed gross profit
    const negativePnl = computeProfitLossReport({
      fromDate: "2026-11-01",
      toDate: "2026-11-30",
      salesData: {
        currency: "MMK",
        currencyScale: 0,
        liveInvoices: {
          invoiceCount: 1,
          subtotal: "10000.00",
          discountTotal: "0.00",
          taxTotal: "0.00",
          grandTotal: "10000.00",
        },
        historicalMigrated: { invoiceCount: 0, grandTotal: "0.00", outstandingAmount: "0.00" },
        returnsSummary: { returnCount: 0, totalRefundAmount: "0.00", taxRefundAmount: "0.00" },
        grossCogs: "6000.00",
        returnedCogs: "0.00",
        paymentsByMethod: [],
        dailySalesRows: [],
        dailyReturnRows: [],
        productSalesRows: [],
      },
      expensesData: {
        currency: "MMK",
        currencyScale: 0,
        postedCount: 1,
        totalAmount: "9000.00",
        voidedCount: 0,
        voidedTotal: "0.00",
        byCategory: [],
        byBranch: [],
        byMonth: [],
      },
      monthlyRows: [],
    });
    expect(negativePnl.summary.grossProfit).toBe("4000.00");
    expect(negativePnl.summary.netOperatingProfit).toBe("-5000.00");
    expect(negativePnl.summary.netMarginPercent).toBe("-50.00");
    expect(negativePnl.summary.expenseRatioPercent).toBe("90.00");

    // Zero / negative revenue edge case returns safe "0.00" ratios
    const zeroRevPnl = computeProfitLossReport({
      fromDate: "2026-11-01",
      toDate: "2026-11-30",
      salesData: {
        currency: "MMK",
        currencyScale: 0,
        liveInvoices: {
          invoiceCount: 0,
          subtotal: "0.00",
          discountTotal: "0.00",
          taxTotal: "0.00",
          grandTotal: "0.00",
        },
        historicalMigrated: { invoiceCount: 0, grandTotal: "0.00", outstandingAmount: "0.00" },
        returnsSummary: { returnCount: 1, totalRefundAmount: "2000.00", taxRefundAmount: "0.00" },
        grossCogs: "0.00",
        returnedCogs: "0.00",
        paymentsByMethod: [],
        dailySalesRows: [],
        dailyReturnRows: [],
        productSalesRows: [],
      },
      expensesData: {
        currency: "MMK",
        currencyScale: 0,
        postedCount: 1,
        totalAmount: "5000.00",
        voidedCount: 0,
        voidedTotal: "0.00",
        byCategory: [],
        byBranch: [],
        byMonth: [],
      },
      monthlyRows: [],
    });
    expect(zeroRevPnl.summary.netRevenueExTax).toBe("-2000.00");
    expect(zeroRevPnl.summary.grossMarginPercent).toBe("0.00");
    expect(zeroRevPnl.summary.netMarginPercent).toBe("0.00");
    expect(zeroRevPnl.summary.expenseRatioPercent).toBe("0.00");
  });

  it("computes purchases summary report, supplier net ranking, and top 20 upcoming dues", () => {
    const duesRows = Array.from({ length: 22 }, (_, i) => ({
      documentType: "SUPPLIER_INVOICE" as const,
      documentId: `sinv-${i}`,
      documentNumber: `SINV-${i}`,
      supplierReferenceNo: null,
      purchaseId: `po-${i}`,
      purchaseNumber: `PO-${i}`,
      branchId: "b1",
      branchCode: "MAIN",
      branchName: "Main",
      supplierId: "s1",
      supplierCode: "SUP-1",
      supplierName: "Alpha Supply",
      paymentTermsDays: 14,
      creditTermDays: 14,
      documentDate: new Date("2026-11-01T00:00:00Z"),
      dueDate: new Date(`2026-11-${String((i % 28) + 1).padStart(2, "0")}T00:00:00Z`),
      totalAmount: "1000.00",
      outstandingAmount: "1000.00",
    }));

    const supplierDues = computeSupplierDuesReport({
      currency: "MMK",
      currencyScale: 0,
      asOfDateStr: "2026-11-26",
      asOf: new Date("2026-11-26T23:59:59.999Z"),
      horizonDays: 30,
      rows: duesRows,
    });

    const report = computePurchasesSummaryReport({
      fromDate: "2026-11-01",
      toDate: "2026-11-26",
      supplierDues,
      data: {
        currency: "MMK",
        currencyScale: 0,
        purchaseCount: 4,
        receivedGrnCount: 3,
        purchaseReturnCount: 1,
        grossPurchasesTotal: "150000.00",
        receivedValueTotal: "120000.00",
        purchaseReturnsTotal: "10000.00",
        supplierPaymentsTotal: "60000.00",
        currentOutstandingAp: "80000.00",
        bySupplierRows: [
          {
            supplierId: "s2",
            supplierCode: "SUP-2",
            supplierName: "Beta Supply",
            purchaseCount: 1,
            grnCount: 1,
            grossPurchasesTotal: "30000.00",
            returnsTotal: "0.00",
            paidInPeriodTotal: "10000.00",
            currentOutstandingAp: "20000.00",
          },
          {
            supplierId: "s1",
            supplierCode: "SUP-1",
            supplierName: "Alpha Supply",
            purchaseCount: 3,
            grnCount: 2,
            grossPurchasesTotal: "120000.00",
            returnsTotal: "10000.00",
            paidInPeriodTotal: "50000.00",
            currentOutstandingAp: "60000.00",
          },
        ],
        topProductRows: [
          {
            productId: "p1",
            sku: "WIRE-1",
            productName: "Copper Wire",
            baseUnitCode: "ROLL",
            quantityReceived: "20.0000",
            totalSpend: "100000.00",
          },
        ],
        paymentsByMethod: [{ paymentMethod: "BANK_TRANSFER", count: 2, totalAmount: "60000.00" }],
      },
    });

    expect(report.summary.netPurchasesTotal).toBe("140000.00");
    expect(report.bySupplier.map((s) => s.supplierId)).toEqual(["s1", "s2"]);
    expect(report.bySupplier[0]?.netPurchasesTotal).toBe("110000.00");
    expect(report.upcomingDues.items).toHaveLength(20);
  });

  it("computes cash flow report keeping CASH_DROP out of totalOutflows and tracking variance", () => {
    const report = computeCashFlowReport({
      fromDate: "2026-11-01",
      toDate: "2026-11-26",
      data: {
        currency: "MMK",
        currencyScale: 0,
        // Note: repository already excludes CREDIT_NOTE & LOYALTY
        inflowsByMethod: [
          { paymentMethod: "CASH", count: 5, totalAmount: "100000.00" },
          { paymentMethod: "MMQR", count: 2, totalAmount: "50000.00" },
        ],
        otherCashInTotal: "10000.00",
        cashDropsTotal: "40000.00",
        expensesOutflowByMethod: [{ paymentMethod: "CASH", count: 1, totalAmount: "15000.00" }],
        supplierPaymentsOutflowByMethod: [
          { paymentMethod: "BANK_TRANSFER", count: 1, totalAmount: "30000.00" },
        ],
        cashRefundsOutflowByMethod: [{ paymentMethod: "CASH", count: 1, totalAmount: "5000.00" }],
        drawerMovementsByType: [
          { movementType: "CASH_SALE", direction: "IN", count: 5, totalAmount: "100000.00" },
          { movementType: "OTHER_CASH_IN", direction: "IN", count: 1, totalAmount: "10000.00" },
          { movementType: "CASH_DROP", direction: "OUT", count: 1, totalAmount: "40000.00" },
        ],
        openSessionCount: 1,
        closedSessionCount: 2,
        totalCashVariance: "-1500.00",
        sessions: [
          {
            sessionId: "sess-1",
            sessionNumber: "CS-001",
            businessDate: "2026-11-26",
            branchName: "Main",
            drawerCode: "CTR-1",
            drawerName: "Counter 1",
            cashierName: "Aung",
            status: "CLOSED",
            openingFloat: "50000.00",
            expectedClosingCash: "95000.00",
            actualClosingCash: "93500.00",
            cashVariance: "-1500.00",
            openedAt: new Date("2026-11-26T02:00:00Z"),
            closedAt: new Date("2026-11-26T11:00:00Z"),
          },
        ],
        dailyClosings: [],
      },
    });

    expect(report.summary).toEqual({
      customerCollectionsTotal: "150000.00",
      otherCashInTotal: "10000.00",
      totalInflows: "160000.00",
      expensesOutflow: "15000.00",
      supplierPaymentsOutflow: "30000.00",
      cashRefundsOutflow: "5000.00",
      totalOutflows: "50000.00",
      netCashFlow: "110000.00",
      cashDropsTotal: "40000.00",
      openSessionCount: 1,
      closedSessionCount: 2,
      totalCashVariance: "-1500.00",
    });
    expect(report.outflowsByCategory.map((o) => `${o.category}:${o.paymentMethod}`)).toEqual([
      "SUPPLIER_PAYMENTS:BANK_TRANSFER",
      "EXPENSES:CASH",
      "CASH_REFUNDS:CASH",
    ]);
  });

  it("computes stock movements summary, top moved products, and dead stock valuation", () => {
    const report = computeStockMovementsReport({
      fromDate: "2026-11-01",
      toDate: "2026-11-26",
      data: {
        currency: "MMK",
        currencyScale: 0,
        byMovementType: [
          {
            movementType: "PURCHASE_IN",
            movementCount: 2,
            quantityIn: "20.0000",
            quantityOut: "0.0000",
            netQuantityDelta: "20.0000",
            inCostValue: "20000.00",
            outCostValue: "0.00",
          },
          {
            movementType: "SALE_OUT",
            movementCount: 3,
            quantityIn: "0.0000",
            quantityOut: "7.5000",
            netQuantityDelta: "-7.5000",
            inCostValue: "0.00",
            outCostValue: "7500.00",
          },
        ],
        topMovedProducts: [
          {
            productId: "p-slow",
            sku: "SLOW-1",
            productName: "Slow Item",
            baseUnitCode: "PCS",
            quantityIn: "10.0000",
            quantityOut: "1.0000",
            netQuantityDelta: "9.0000",
            currentOnHand: "9.0000",
          },
          {
            productId: "p-fast",
            sku: "FAST-1",
            productName: "Fast Item",
            baseUnitCode: "PCS",
            quantityIn: "10.0000",
            quantityOut: "6.5000",
            netQuantityDelta: "3.5000",
            currentOnHand: "3.5000",
          },
        ],
        deadStockSkuCount: 2,
        deadStockWacValue: "15000.00",
        deadStockItems: [
          {
            productId: "p-dead-1",
            sku: "DEAD-1",
            productName: "Dead Cable",
            categoryName: "Wires",
            baseUnitCode: "ROLL",
            quantityOnHand: "5.0000",
            averageCost: "2000.0000",
            wacValue: "10000.00",
            lastSoldAt: null,
          },
          {
            productId: "p-dead-2",
            sku: "DEAD-2",
            productName: "Dead Switch",
            categoryName: null,
            baseUnitCode: "PCS",
            quantityOnHand: "10.0000",
            averageCost: "500.0000",
            wacValue: "5000.00",
            lastSoldAt: new Date("2026-09-15T10:00:00Z"),
          },
        ],
      },
    });

    expect(report.summary).toEqual({
      totalMovements: 5,
      totalUnitsIn: "20.0000",
      totalUnitsOut: "7.5000",
      netUnitsDelta: "12.5000",
      totalInCostValue: "20000.00",
      totalOutCostValue: "7500.00",
      deadStockSkuCount: 2,
      deadStockWacValue: "15000.00",
    });
    expect(report.topMovedProducts.map((p) => p.productId)).toEqual(["p-fast", "p-slow"]);
    expect(report.deadStockItems[0]?.lastSoldAt).toBeNull();
    expect(report.deadStockItems[1]?.lastSoldAt).toBe("2026-09-15T10:00:00.000Z");
  });
});
