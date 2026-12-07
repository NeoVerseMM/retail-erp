export interface SalesSummaryQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly liveInvoices: {
    readonly invoiceCount: number;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
  };
  readonly historicalMigrated: {
    readonly invoiceCount: number;
    readonly grandTotal: string;
    readonly outstandingAmount: string;
  };
  readonly returnsSummary: {
    readonly returnCount: number;
    readonly totalRefundAmount: string;
    readonly taxRefundAmount: string;
  };
  readonly grossCogs: string;
  readonly returnedCogs: string;
  readonly paymentsByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly dailySalesRows: ReadonlyArray<{
    readonly day: string;
    readonly salesTotal: string;
    readonly invoiceCount: number;
  }>;
  readonly dailyReturnRows: ReadonlyArray<{
    readonly day: string;
    readonly returnsTotal: string;
  }>;
  readonly productSalesRows: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly baseQuantitySold: string;
    readonly grossAmount: string;
    readonly baseQuantityReturned: string;
    readonly returnedAmount: string;
  }>;
}

export interface InventoryValuationRow {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly categoryName: string | null;
  readonly baseUnitCode: string;
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly averageCost: string;
  readonly reorderLevel: string;
}

export interface OpenArInvoiceRow {
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly customerPhone: string | null;
  readonly creditLimit: string | null;
  readonly issuedAt: Date;
  readonly dueAt: Date | null;
  readonly outstandingAmount: string;
}

export interface OpenApPurchaseRow {
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentTermsDays: number;
  readonly purchasedAt: Date;
  readonly dueAt: Date | null;
  readonly outstandingAmount: string;
}

export interface OpenSupplierDueRow {
  readonly documentType: "SUPPLIER_INVOICE" | "PURCHASE_ORDER";
  readonly documentId: string;
  readonly documentNumber: string;
  readonly supplierReferenceNo: string | null;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentTermsDays: number;
  readonly creditTermDays: number | null;
  readonly documentDate: Date;
  readonly dueDate: Date | null;
  readonly totalAmount: string;
  readonly outstandingAmount: string;
}

export interface ExpensesReportQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly postedCount: number;
  readonly totalAmount: string;
  readonly voidedCount: number;
  readonly voidedTotal: string;
  readonly byCategory: ReadonlyArray<{
    readonly categoryId: string;
    readonly categoryName: string;
    readonly expenseCount: number;
    readonly totalAmount: string;
  }>;
  readonly byBranch: ReadonlyArray<{
    readonly branchId: string;
    readonly branchCode: string;
    readonly branchName: string;
    readonly expenseCount: number;
    readonly totalAmount: string;
  }>;
  readonly byMonth: ReadonlyArray<{
    readonly month: string;
    readonly expenseCount: number;
    readonly totalAmount: string;
  }>;
}

export interface LoyaltyReportQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly activeProgram: {
    readonly id: string;
    readonly name: string;
    readonly pointsCurrencyRatio: string;
    readonly expiryDays: number | null;
    readonly allowNegativeClawback: boolean;
  } | null;
  readonly totalAccounts: number;
  readonly totalPositivePoints: string;
  readonly totalNegativePoints: string;
  readonly totalLifetimeEarned: string;
  readonly totalLifetimeRedeemed: string;
  readonly periodByType: ReadonlyArray<{
    readonly txType: string;
    readonly pointsDeltaSum: string;
  }>;
  readonly expiringSoonLotCount: number;
  readonly expiringSoonPoints: string;
  readonly topAccounts: ReadonlyArray<{
    readonly customerId: string;
    readonly customerCode: string;
    readonly customerName: string;
    readonly currentBalance: string;
    readonly lifetimeEarned: string;
    readonly lifetimeRedeemed: string;
  }>;
}

export interface DashboardQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly liveInvoices: {
    readonly invoiceCount: number;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
  };
  readonly returnsSummary: {
    readonly totalRefundAmount: string;
    readonly taxRefundAmount: string;
  };
  readonly grossCogs: string;
  readonly returnedCogs: string;
  readonly collectedPaymentsTotal: string;
  readonly outstandingAr: string;
  readonly overdueInvoiceCount: number;
  readonly outstandingAp: string;
  readonly operatingExpensesTotal: string;
  readonly inventoryWacValue: string;
  readonly lowStockCount: number;
  readonly pendingPurchaseCount: number;
  readonly dailySalesRows: ReadonlyArray<{
    readonly day: string;
    readonly salesTotal: string;
  }>;
  readonly dailyReturnRows: ReadonlyArray<{
    readonly day: string;
    readonly returnsTotal: string;
  }>;
  readonly dailyPaymentRows: ReadonlyArray<{
    readonly day: string;
    readonly amountTotal: string;
  }>;
  readonly dailyExpenseRows: ReadonlyArray<{
    readonly day: string;
    readonly amountTotal: string;
  }>;
  readonly paymentMix: ReadonlyArray<{
    readonly method: string;
    readonly amount: string;
    readonly count: number;
  }>;
  readonly topProductSalesRows: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly name: string;
    readonly nameSecondary: string | null;
    readonly baseUnitName: string;
    readonly quantitySold: string;
    readonly grossRevenue: string;
    readonly quantityReturned: string;
    readonly returnedRevenue: string;
  }>;
  readonly lowStockItems: ReadonlyArray<{
    readonly productId: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly sku: string;
    readonly name: string;
    readonly nameSecondary: string | null;
    readonly quantityOnHand: string;
    readonly reorderLevel: string;
  }>;
  readonly recentInvoices: ReadonlyArray<{
    readonly id: string;
    readonly invoiceNumber: string;
    readonly customerName: string;
    readonly customerNameSecondary: string | null;
    readonly issuedAt: Date;
    readonly grandTotal: string;
    readonly outstandingAmount: string;
    readonly status: string;
  }>;
}

export interface BranchScopeFilter {
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
}

export interface ReportRepositoryPort {
  getTenantCurrencyInfo(
    tenantId: string,
  ): Promise<{ readonly defaultCurrency: string; readonly currencyScale: number }>;

  getDashboardData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly asOf: Date;
    readonly timezone: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<DashboardQueryData>;

  getSalesSummaryData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly timezone: string;
    readonly branchFilter: BranchScopeFilter;
    readonly includeBreakdowns?: boolean;
  }): Promise<SalesSummaryQueryData>;

  getInventoryValuationData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
    readonly lowStockOnly: boolean;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{
    readonly currency: string;
    readonly currencyScale: number;
    readonly rows: readonly InventoryValuationRow[];
    readonly totalItems: number;
    readonly summary: {
      readonly totalSkus: number;
      readonly totalQuantityOnHand: string;
      readonly totalInventoryValue: string;
      readonly lowStockCount: number;
    };
  }>;

  getOpenArInvoices(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly includeHistorical: boolean;
  }): Promise<readonly OpenArInvoiceRow[]>;

  getOpenApPurchases(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<readonly OpenApPurchaseRow[]>;

  getOpenSupplierDues(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<readonly OpenSupplierDueRow[]>;

  getExpensesReportData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
    readonly from: Date;
    readonly to: Date;
    readonly timezone: string;
  }): Promise<ExpensesReportQueryData>;

  getLoyaltyReportData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly asOf: Date;
  }): Promise<LoyaltyReportQueryData>;

  getOwnerDashboardData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly businessDate: string;
    readonly startUtc: Date;
    readonly endUtc: Date;
  }): Promise<OwnerDashboardQueryData>;

  getProfitLossMonthlyRows(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly timezone: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<readonly ProfitLossMonthlyRow[]>;

  getPurchasesSummaryData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<PurchasesSummaryQueryData>;

  getCashFlowData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly fromDateStr: string;
    readonly toDateStr: string;
    readonly branchFilter: BranchScopeFilter;
  }): Promise<CashFlowQueryData>;

  getStockMovementsData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
  }): Promise<StockMovementsQueryData>;
}

export interface ProfitLossMonthlyRow {
  readonly month: string;
  readonly revenueExTax: string;
  readonly returnsExTax: string;
  readonly grossCogs: string;
  readonly returnedCogs: string;
}

export interface PurchasesSummaryQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly purchaseCount: number;
  readonly receivedGrnCount: number;
  readonly purchaseReturnCount: number;
  readonly grossPurchasesTotal: string;
  readonly receivedValueTotal: string;
  readonly purchaseReturnsTotal: string;
  readonly supplierPaymentsTotal: string;
  readonly currentOutstandingAp: string;
  readonly bySupplierRows: ReadonlyArray<{
    readonly supplierId: string;
    readonly supplierCode: string;
    readonly supplierName: string;
    readonly purchaseCount: number;
    readonly grnCount: number;
    readonly grossPurchasesTotal: string;
    readonly returnsTotal: string;
    readonly paidInPeriodTotal: string;
    readonly currentOutstandingAp: string;
  }>;
  readonly topProductRows: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly baseUnitCode: string;
    readonly quantityReceived: string;
    readonly totalSpend: string;
  }>;
  readonly paymentsByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
}

export interface CashFlowQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly inflowsByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly otherCashInTotal: string;
  readonly cashDropsTotal: string;
  readonly expensesOutflowByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly supplierPaymentsOutflowByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly cashRefundsOutflowByMethod: ReadonlyArray<{
    readonly paymentMethod: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly drawerMovementsByType: ReadonlyArray<{
    readonly movementType: string;
    readonly direction: string;
    readonly count: number;
    readonly totalAmount: string;
  }>;
  readonly openSessionCount: number;
  readonly closedSessionCount: number;
  readonly totalCashVariance: string;
  readonly sessions: ReadonlyArray<{
    readonly sessionId: string;
    readonly sessionNumber: string;
    readonly businessDate: string;
    readonly branchName: string;
    readonly drawerCode: string;
    readonly drawerName: string;
    readonly cashierName: string;
    readonly status: string;
    readonly openingFloat: string;
    readonly expectedClosingCash: string | null;
    readonly actualClosingCash: string | null;
    readonly cashVariance: string | null;
    readonly openedAt: Date;
    readonly closedAt: Date | null;
  }>;
  readonly dailyClosings: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly closingNumber: string;
    readonly businessDate: string;
    readonly status: string;
    readonly totalSales: string;
    readonly expensesTotal: string;
    readonly supplierPaymentsTotal: string;
    readonly expectedClosingCash: string;
    readonly actualClosingCash: string;
    readonly cashVariance: string;
    readonly sessionCount: number;
  }>;
}

export interface StockMovementsQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly byMovementType: ReadonlyArray<{
    readonly movementType: string;
    readonly movementCount: number;
    readonly quantityIn: string;
    readonly quantityOut: string;
    readonly netQuantityDelta: string;
    readonly inCostValue: string;
    readonly outCostValue: string;
  }>;
  readonly topMovedProducts: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly baseUnitCode: string;
    readonly quantityIn: string;
    readonly quantityOut: string;
    readonly netQuantityDelta: string;
    readonly currentOnHand: string;
  }>;
  readonly deadStockSkuCount: number;
  readonly deadStockWacValue: string;
  readonly deadStockItems: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly categoryName: string | null;
    readonly baseUnitCode: string;
    readonly quantityOnHand: string;
    readonly averageCost: string;
    readonly wacValue: string;
    readonly lastSoldAt: Date | null;
  }>;
}

export interface OwnerDashboardQueryData {
  readonly currency: string;
  readonly currencyScale: number;
  readonly timezone: string;
  readonly businessDate: string;
  readonly activeBranchCount?: number;
  readonly salesSummary: {
    readonly invoiceCount: number;
    readonly totalSales: string;
    readonly creditSales: string;
    readonly cashSales: string;
    readonly mmqrSales: string;
    readonly kpaySales: string;
    readonly otherSales: string;
    readonly refundsTotal: string;
    readonly customerCollectionsTotal: string;
    readonly expensesTotal: string;
    readonly cashExpensesTotal: string;
  };
  readonly sessions: ReadonlyArray<{
    readonly sessionId: string;
    readonly sessionNumber: string;
    readonly branchName: string;
    readonly drawerCode: string;
    readonly drawerName: string;
    readonly cashierUserId: string;
    readonly cashierName: string | null;
    readonly status: string;
    readonly openingFloat: string;
    readonly expectedClosingCash: string | null;
    readonly actualClosingCash: string | null;
    readonly cashVariance: string | null;
    readonly handoverDifference?: string | null;
    readonly varianceReason: string | null;
    readonly openedAt: Date;
    readonly closedAt: Date | null;
  }>;
  readonly dailyClosings: ReadonlyArray<{
    readonly id: string;
    readonly branchId: string;
    readonly branchName: string;
    readonly closingNumber: string;
    readonly status: string;
    readonly cashVariance: string;
  }>;
  readonly inventory: {
    readonly totalSkus: number;
    readonly totalWacValue: string;
    readonly lowStockCount: number;
    readonly outOfStockCount: number;
    readonly pendingAdjustmentCount: number;
    readonly openStockCountCount: number;
  };
  readonly receivables: {
    readonly totalOpenAr: string;
    readonly overdueArTotal: string;
    readonly overdueInvoiceCount: number;
  };
  readonly pendingPurchaseApprovalsCount: number;
}

export const REPORT_REPOSITORY_PORT = Symbol("REPORT_REPOSITORY_PORT");
