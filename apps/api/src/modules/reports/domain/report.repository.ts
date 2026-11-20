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

export interface BranchScopeFilter {
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
}

export interface ReportRepositoryPort {
  getTenantCurrencyInfo(
    tenantId: string,
  ): Promise<{ readonly defaultCurrency: string; readonly currencyScale: number }>;

  getSalesSummaryData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly branchFilter: BranchScopeFilter;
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

  getExpensesReportData(input: {
    readonly tenantId: string;
    readonly branchFilter: BranchScopeFilter;
    readonly categoryId?: string;
    readonly from: Date;
    readonly to: Date;
  }): Promise<ExpensesReportQueryData>;

  getLoyaltyReportData(input: {
    readonly tenantId: string;
    readonly from: Date;
    readonly to: Date;
    readonly asOf: Date;
  }): Promise<LoyaltyReportQueryData>;
}

export const REPORT_REPOSITORY_PORT = Symbol("REPORT_REPOSITORY_PORT");
