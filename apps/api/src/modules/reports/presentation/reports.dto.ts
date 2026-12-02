import { ApiProperty, ApiPropertyOptional } from "@nestjs/swagger";
import { Transform, Type } from "class-transformer";
import {
  IsBoolean,
  IsInt,
  IsOptional,
  IsString,
  IsUUID,
  Matches,
  Max,
  MaxLength,
  Min,
} from "class-validator";
import {
  PaginationMetaDto,
  PaginationQueryDto,
} from "../../../common/presentation/dto/common.dto.js";
import { TrimString } from "../../../common/presentation/dto/trim.decorator.js";

function parseOptionalBoolean(value: unknown): boolean | undefined {
  if (typeof value === "boolean") {
    return value;
  }
  if (value === "true") {
    return true;
  }
  if (value === "false") {
    return false;
  }
  return undefined;
}

export class DateRangeBranchReportQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;
}

export class DashboardQueryDto extends DateRangeBranchReportQueryDto {}

export class ExpensesReportQueryDto extends DateRangeBranchReportQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;
}

export class StockMovementsReportQueryDto extends DateRangeBranchReportQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;
}

export class DateRangeOnlyReportQueryDto {
  @ApiPropertyOptional({ example: "2026-11-01" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly fromDate?: string;

  @ApiPropertyOptional({ example: "2026-11-30" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly toDate?: string;
}

export class InventoryValuationQueryDto extends PaginationQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly categoryId?: string;

  @ApiPropertyOptional({ default: false })
  @IsOptional()
  @Transform(({ value }) => parseOptionalBoolean(value))
  @IsBoolean()
  readonly lowStockOnly?: boolean;

  @ApiPropertyOptional({ maxLength: 100 })
  @IsOptional()
  @TrimString()
  @IsString()
  @MaxLength(100)
  readonly search?: string;
}

export class ArAgingQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-20" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly asOfDate?: string;

  @ApiPropertyOptional({ default: true })
  @IsOptional()
  @Transform(({ value }) => parseOptionalBoolean(value))
  @IsBoolean()
  readonly includeHistorical?: boolean;
}

export class ApAgingQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-20" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly asOfDate?: string;
}

// --- Sales Summary Response DTOs ---

export class SalesSummaryMetricsDto {
  @ApiProperty() readonly invoiceCount!: number;
  @ApiProperty() readonly returnCount!: number;
  @ApiProperty() readonly grossSubtotal!: string;
  @ApiProperty() readonly discountTotal!: string;
  @ApiProperty() readonly taxTotal!: string;
  @ApiProperty() readonly grossSalesTotal!: string;
  @ApiProperty() readonly returnsTotal!: string;
  @ApiProperty() readonly netRevenueExTax!: string;
  @ApiProperty() readonly netSalesTotal!: string;
  @ApiProperty() readonly grossCogs!: string;
  @ApiProperty() readonly returnedCogs!: string;
  @ApiProperty() readonly netCogs!: string;
  @ApiProperty() readonly grossProfit!: string;
  @ApiProperty({ example: "32.50" }) readonly grossMarginPercent!: string;
}

export class HistoricalMigratedSummaryDto {
  @ApiProperty() readonly invoiceCount!: number;
  @ApiProperty() readonly grandTotal!: string;
  @ApiProperty() readonly outstandingAmount!: string;
}

export class PaymentMethodBreakdownDto {
  @ApiProperty() readonly paymentMethod!: string;
  @ApiProperty() readonly count!: number;
  @ApiProperty() readonly totalAmount!: string;
}

export class DailySalesSeriesItemDto {
  @ApiProperty({ example: "2026-11-20" }) readonly date!: string;
  @ApiProperty() readonly invoiceCount!: number;
  @ApiProperty() readonly salesTotal!: string;
  @ApiProperty() readonly returnsTotal!: string;
  @ApiProperty() readonly netSalesTotal!: string;
}

export class TopProductSalesItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly productName!: string;
  @ApiProperty() readonly netBaseQuantity!: string;
  @ApiProperty() readonly netSalesAmount!: string;
}

export class SalesSummaryReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: SalesSummaryMetricsDto }) readonly summary!: SalesSummaryMetricsDto;
  @ApiProperty({ type: HistoricalMigratedSummaryDto })
  readonly historicalMigrated!: HistoricalMigratedSummaryDto;
  @ApiProperty({ type: [PaymentMethodBreakdownDto] })
  readonly paymentsByMethod!: PaymentMethodBreakdownDto[];
  @ApiProperty({ type: [DailySalesSeriesItemDto] })
  readonly dailySeries!: DailySalesSeriesItemDto[];
  @ApiProperty({ type: [TopProductSalesItemDto] })
  readonly topProducts!: TopProductSalesItemDto[];
}

// --- Inventory Valuation Response DTOs ---

export class InventoryValuationSummaryDto {
  @ApiProperty() readonly totalSkus!: number;
  @ApiProperty() readonly totalQuantityOnHand!: string;
  @ApiProperty() readonly totalInventoryValue!: string;
  @ApiProperty() readonly lowStockCount!: number;
}

export class InventoryValuationItemDto {
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchCode!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly productName!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly categoryName!: string | null;
  @ApiProperty() readonly baseUnitCode!: string;
  @ApiProperty() readonly quantityOnHand!: string;
  @ApiProperty() readonly reservedQuantity!: string;
  @ApiProperty() readonly availableQuantity!: string;
  @ApiProperty() readonly averageCost!: string;
  @ApiProperty() readonly stockValue!: string;
  @ApiProperty() readonly reorderLevel!: string;
  @ApiProperty() readonly isLowStock!: boolean;
}

export class InventoryValuationReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty({ type: InventoryValuationSummaryDto })
  readonly summary!: InventoryValuationSummaryDto;
  @ApiProperty({ type: [InventoryValuationItemDto] })
  readonly data!: InventoryValuationItemDto[];
  @ApiProperty({ type: PaginationMetaDto }) readonly meta!: PaginationMetaDto;
}

// --- AR & AP Aging Response DTOs ---

export class AgingBucketsDto {
  @ApiProperty() readonly current!: string;
  @ApiProperty() readonly days1To30!: string;
  @ApiProperty() readonly days31To60!: string;
  @ApiProperty() readonly days61To90!: string;
  @ApiProperty() readonly days90Plus!: string;
  @ApiProperty() readonly totalOutstanding!: string;
}

export class CustomerArAgingRowDto extends AgingBucketsDto {
  @ApiProperty({ format: "uuid" }) readonly customerId!: string;
  @ApiProperty() readonly customerCode!: string;
  @ApiProperty() readonly customerName!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly phone!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly creditLimit!: string | null;
  @ApiProperty() readonly openInvoiceCount!: number;
}

export class ArAgingReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly asOfDate!: string;
  @ApiProperty({ type: AgingBucketsDto }) readonly summary!: AgingBucketsDto;
  @ApiProperty({ type: [CustomerArAgingRowDto] }) readonly customers!: CustomerArAgingRowDto[];
}

export class SupplierApAgingRowDto extends AgingBucketsDto {
  @ApiProperty({ format: "uuid" }) readonly supplierId!: string;
  @ApiProperty() readonly supplierCode!: string;
  @ApiProperty() readonly supplierName!: string;
  @ApiProperty() readonly paymentTermsDays!: number;
  @ApiProperty() readonly openPurchaseCount!: number;
}

export class ApAgingReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly asOfDate!: string;
  @ApiProperty({ type: AgingBucketsDto }) readonly summary!: AgingBucketsDto;
  @ApiProperty({ type: [SupplierApAgingRowDto] }) readonly suppliers!: SupplierApAgingRowDto[];
}

// --- Expenses Report Response DTOs ---

export class ExpensesReportSummaryDto {
  @ApiProperty() readonly postedCount!: number;
  @ApiProperty() readonly totalAmount!: string;
  @ApiProperty() readonly voidedCount!: number;
  @ApiProperty() readonly voidedTotal!: string;
}

export class ExpenseCategoryBreakdownDto {
  @ApiProperty({ format: "uuid" }) readonly categoryId!: string;
  @ApiProperty() readonly categoryName!: string;
  @ApiProperty() readonly expenseCount!: number;
  @ApiProperty() readonly totalAmount!: string;
  @ApiProperty({ example: "45.00" }) readonly sharePercent!: string;
}

export class ExpenseBranchBreakdownDto {
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchCode!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly expenseCount!: number;
  @ApiProperty() readonly totalAmount!: string;
}

export class ExpenseMonthBreakdownDto {
  @ApiProperty({ example: "2026-11" }) readonly month!: string;
  @ApiProperty() readonly expenseCount!: number;
  @ApiProperty() readonly totalAmount!: string;
}

export class ExpensesReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: ExpensesReportSummaryDto }) readonly summary!: ExpensesReportSummaryDto;
  @ApiProperty({ type: [ExpenseCategoryBreakdownDto] })
  readonly byCategory!: ExpenseCategoryBreakdownDto[];
  @ApiProperty({ type: [ExpenseBranchBreakdownDto] })
  readonly byBranch!: ExpenseBranchBreakdownDto[];
  @ApiProperty({ type: [ExpenseMonthBreakdownDto] })
  readonly byMonth!: ExpenseMonthBreakdownDto[];
}

// --- Loyalty Report Response DTOs ---

export class LoyaltyProgramOverviewDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty() readonly name!: string;
  @ApiProperty() readonly pointsCurrencyRatio!: string;
  @ApiPropertyOptional({ type: Number, nullable: true }) readonly expiryDays!: number | null;
  @ApiProperty() readonly allowNegativeClawback!: boolean;
}

export class LoyaltyReportSummaryDto {
  @ApiProperty() readonly totalAccounts!: number;
  @ApiProperty() readonly totalPositivePoints!: string;
  @ApiProperty() readonly totalNegativePoints!: string;
  @ApiProperty() readonly estimatedNetLiabilityAmount!: string;
  @ApiProperty() readonly totalLifetimeEarned!: string;
  @ApiProperty() readonly totalLifetimeRedeemed!: string;
  @ApiProperty() readonly expiringSoonLotCount!: number;
  @ApiProperty() readonly expiringSoonPoints!: string;
  @ApiProperty() readonly earnedInPeriod!: string;
  @ApiProperty() readonly redeemedInPeriod!: string;
  @ApiProperty() readonly expiredInPeriod!: string;
  @ApiProperty() readonly reversedNetInPeriod!: string;
  @ApiProperty() readonly adjustedNetInPeriod!: string;
}

export class LoyaltyTopAccountDto {
  @ApiProperty({ format: "uuid" }) readonly customerId!: string;
  @ApiProperty() readonly customerCode!: string;
  @ApiProperty() readonly customerName!: string;
  @ApiProperty() readonly currentBalance!: string;
  @ApiProperty() readonly lifetimeEarned!: string;
  @ApiProperty() readonly lifetimeRedeemed!: string;
}

export class LoyaltyReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiPropertyOptional({ type: LoyaltyProgramOverviewDto, nullable: true })
  readonly activeProgram!: LoyaltyProgramOverviewDto | null;
  @ApiProperty({ type: LoyaltyReportSummaryDto }) readonly summary!: LoyaltyReportSummaryDto;
  @ApiProperty({ type: [LoyaltyTopAccountDto] }) readonly topAccounts!: LoyaltyTopAccountDto[];
}

// --- Executive Dashboard Response DTOs ---

export class DashboardKpisDto {
  @ApiProperty() readonly netSales!: string;
  @ApiProperty() readonly invoiceCount!: number;
  @ApiProperty() readonly collectedPayments!: string;
  @ApiProperty() readonly outstandingAr!: string;
  @ApiProperty() readonly overdueInvoiceCount!: number;
  @ApiProperty() readonly outstandingAp!: string;
  @ApiProperty() readonly operatingExpenses!: string;
  @ApiProperty() readonly estimatedGrossProfit!: string;
  @ApiProperty({ example: "32.50" }) readonly grossMarginPercent!: string;
  @ApiProperty() readonly inventoryWacValue!: string;
  @ApiProperty() readonly lowStockCount!: number;
  @ApiProperty() readonly pendingPurchaseCount!: number;
}

export class DashboardDailyTrendPointDto {
  @ApiProperty({ example: "2026-11-20" }) readonly date!: string;
  @ApiProperty() readonly netSales!: string;
  @ApiProperty() readonly collectedPayments!: string;
  @ApiProperty() readonly expenses!: string;
}

export class DashboardPaymentMixItemDto {
  @ApiProperty({ example: "CASH" }) readonly method!: string;
  @ApiProperty() readonly amount!: string;
  @ApiProperty() readonly count!: number;
}

export class DashboardTopProductItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly name!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly nameSecondary!: string | null;
  @ApiProperty() readonly baseUnitName!: string;
  @ApiProperty() readonly quantitySold!: string;
  @ApiProperty() readonly netRevenue!: string;
}

export class DashboardLowStockItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly name!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly nameSecondary!: string | null;
  @ApiProperty() readonly quantityOnHand!: string;
  @ApiProperty() readonly reorderLevel!: string;
}

export class DashboardRecentInvoiceItemDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty() readonly invoiceNumber!: string;
  @ApiProperty() readonly customerName!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly customerNameSecondary!:
    string | null;
  @ApiProperty({ format: "date-time" }) readonly issuedAt!: string;
  @ApiProperty() readonly grandTotal!: string;
  @ApiProperty() readonly outstandingAmount!: string;
  @ApiProperty() readonly status!: string;
}

export class DashboardSummaryResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiPropertyOptional({ format: "uuid" }) readonly branchId?: string;
  @ApiProperty({ type: DashboardKpisDto }) readonly kpis!: DashboardKpisDto;
  @ApiProperty({ type: [DashboardDailyTrendPointDto] })
  readonly dailyTrend!: DashboardDailyTrendPointDto[];
  @ApiProperty({ type: [DashboardPaymentMixItemDto] })
  readonly paymentMix!: DashboardPaymentMixItemDto[];
  @ApiProperty({ type: [DashboardTopProductItemDto] })
  readonly topProducts!: DashboardTopProductItemDto[];
  @ApiProperty({ type: [DashboardLowStockItemDto] })
  readonly lowStockItems!: DashboardLowStockItemDto[];
  @ApiProperty({ type: [DashboardRecentInvoiceItemDto] })
  readonly recentInvoices!: DashboardRecentInvoiceItemDto[];
}

export class SupplierDuesQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-26" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly asOfDate?: string;

  @ApiPropertyOptional({ example: 30, default: 30, minimum: 1, maximum: 365 })
  @IsOptional()
  @Type(() => Number)
  @IsInt()
  @Min(1)
  @Max(365)
  readonly horizonDays?: number;
}

export class SupplierDueSummaryDto {
  @ApiProperty() readonly overdueTotal!: string;
  @ApiProperty() readonly dueIn7DaysTotal!: string;
  @ApiProperty() readonly dueIn30DaysTotal!: string;
  @ApiProperty() readonly dueIn60DaysTotal!: string;
  @ApiProperty() readonly dueLaterTotal!: string;
  @ApiProperty() readonly totalOutstanding!: string;
  @ApiProperty() readonly overdueCount!: number;
  @ApiProperty() readonly upcomingWithinHorizonCount!: number;
}

export class SupplierDueItemDto {
  @ApiProperty({ enum: ["SUPPLIER_INVOICE", "PURCHASE_ORDER"] })
  readonly documentType!: "SUPPLIER_INVOICE" | "PURCHASE_ORDER";
  @ApiProperty({ format: "uuid" }) readonly documentId!: string;
  @ApiProperty() readonly documentNumber!: string;
  @ApiPropertyOptional({ nullable: true }) readonly supplierReferenceNo!: string | null;
  @ApiProperty({ format: "uuid" }) readonly purchaseId!: string;
  @ApiProperty() readonly purchaseNumber!: string;
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchCode!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty({ format: "uuid" }) readonly supplierId!: string;
  @ApiProperty() readonly supplierCode!: string;
  @ApiProperty() readonly supplierName!: string;
  @ApiProperty({ format: "date-time" }) readonly documentDate!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly dueDate!: string | null;
  @ApiPropertyOptional({ nullable: true }) readonly daysUntilDue!: number | null;
  @ApiProperty({ enum: ["OVERDUE", "DUE_7", "DUE_30", "DUE_60", "FUTURE", "NO_DUE_DATE"] })
  readonly urgency!: "OVERDUE" | "DUE_7" | "DUE_30" | "DUE_60" | "FUTURE" | "NO_DUE_DATE";
  @ApiProperty() readonly withinHorizon!: boolean;
  @ApiProperty() readonly totalAmount!: string;
  @ApiProperty() readonly outstandingAmount!: string;
}

export class SupplierDuesReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly asOfDate!: string;
  @ApiProperty() readonly horizonDays!: number;
  @ApiProperty({ type: SupplierDueSummaryDto }) readonly summary!: SupplierDueSummaryDto;
  @ApiProperty({ type: [SupplierDueItemDto] }) readonly items!: SupplierDueItemDto[];
}

export class OwnerDashboardQueryDto {
  @ApiPropertyOptional({ format: "uuid" })
  @IsOptional()
  @IsUUID()
  readonly branchId?: string;

  @ApiPropertyOptional({ example: "2026-11-26" })
  @IsOptional()
  @Matches(/^\d{4}-\d{2}-\d{2}$/)
  readonly businessDate?: string;
}

export class OwnerDashboardSalesDto {
  @ApiProperty() readonly invoiceCount!: number;
  @ApiProperty() readonly grossSales!: string;
  @ApiProperty() readonly refundsTotal!: string;
  @ApiProperty() readonly netSales!: string;
  @ApiProperty() readonly cashSales!: string;
  @ApiProperty() readonly mmqrSales!: string;
  @ApiProperty() readonly kpaySales!: string;
  @ApiProperty() readonly digitalSales!: string;
  @ApiProperty() readonly otherSales!: string;
  @ApiProperty() readonly creditSales!: string;
  @ApiProperty() readonly customerCollections!: string;
  @ApiProperty() readonly expensesTotal!: string;
  @ApiProperty() readonly cashExpensesTotal!: string;
}

export class OwnerDashboardClosingItemDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly closingNumber!: string;
  @ApiProperty() readonly status!: string;
  @ApiProperty() readonly cashVariance!: string;
}

export class OwnerDashboardCashControlDto {
  @ApiProperty() readonly openSessionsCount!: number;
  @ApiProperty() readonly closedSessionsCount!: number;
  @ApiProperty() readonly unreviewedSessionCount!: number;
  @ApiProperty() readonly totalCashVariance!: string;
  @ApiProperty({ enum: ["CONFIRMED", "REOPENED", "NOT_CLOSED", "PARTIAL"] })
  readonly closingStatus!: "CONFIRMED" | "REOPENED" | "NOT_CLOSED" | "PARTIAL";
  @ApiProperty({ type: [OwnerDashboardClosingItemDto] })
  readonly closings!: OwnerDashboardClosingItemDto[];
}

export class OwnerDashboardInventoryDto {
  @ApiProperty() readonly totalSkus!: number;
  @ApiProperty() readonly totalWacValue!: string;
  @ApiProperty() readonly lowStockCount!: number;
  @ApiProperty() readonly outOfStockCount!: number;
  @ApiProperty() readonly pendingAdjustmentCount!: number;
  @ApiProperty() readonly openStockCountCount!: number;
}

export class OwnerDashboardCreditDto {
  @ApiProperty() readonly totalOpenAr!: string;
  @ApiProperty() readonly overdueArTotal!: string;
  @ApiProperty() readonly overdueInvoiceCount!: number;
  @ApiProperty() readonly totalOpenAp!: string;
  @ApiProperty() readonly overdueApTotal!: string;
  @ApiProperty() readonly dueIn7DaysApTotal!: string;
  @ApiProperty() readonly overdueSupplierCount!: number;
  @ApiProperty() readonly pendingPurchaseApprovalsCount!: number;
}

export class OwnerDashboardSessionItemDto {
  @ApiProperty({ format: "uuid" }) readonly sessionId!: string;
  @ApiProperty() readonly sessionNumber!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly drawerCode!: string;
  @ApiProperty() readonly drawerName!: string;
  @ApiProperty() readonly cashierName!: string;
  @ApiProperty() readonly status!: string;
  @ApiProperty() readonly openingFloat!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly expectedClosingCash!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly cashVariance!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly varianceReason!: string | null;
  @ApiProperty({ format: "date-time" }) readonly openedAt!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly closedAt!: string | null;
}

export class OwnerDashboardAlertItemDto {
  @ApiProperty() readonly id!: string;
  @ApiProperty({ enum: ["CRITICAL", "WARNING", "INFO"] })
  readonly severity!: "CRITICAL" | "WARNING" | "INFO";
  @ApiProperty({
    enum: [
      "CASH_VARIANCE",
      "DAILY_CLOSING",
      "PENDING_APPROVAL",
      "LOW_STOCK",
      "OVERDUE_AR",
      "OVERDUE_AP",
    ],
  })
  readonly category!:
    | "CASH_VARIANCE"
    | "DAILY_CLOSING"
    | "PENDING_APPROVAL"
    | "LOW_STOCK"
    | "OVERDUE_AR"
    | "OVERDUE_AP";
  @ApiProperty() readonly title!: string;
  @ApiProperty() readonly detail!: string;
  @ApiProperty() readonly route!: string;
}

export class OwnerDashboardResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly timezone!: string;
  @ApiProperty({ example: "2026-11-26" }) readonly businessDate!: string;
  @ApiPropertyOptional({ format: "uuid" }) readonly branchId?: string;
  @ApiProperty({ type: OwnerDashboardSalesDto }) readonly sales!: OwnerDashboardSalesDto;
  @ApiProperty({ type: OwnerDashboardCashControlDto })
  readonly cashControl!: OwnerDashboardCashControlDto;
  @ApiProperty({ type: OwnerDashboardInventoryDto })
  readonly inventory!: OwnerDashboardInventoryDto;
  @ApiProperty({ type: OwnerDashboardCreditDto }) readonly credit!: OwnerDashboardCreditDto;
  @ApiProperty({ type: [OwnerDashboardSessionItemDto] })
  readonly sessions!: OwnerDashboardSessionItemDto[];
  @ApiProperty({ type: [OwnerDashboardAlertItemDto] })
  readonly alerts!: OwnerDashboardAlertItemDto[];
}

// --- Profit & Loss Response DTOs ---

export class ProfitLossSummaryDto {
  @ApiProperty() readonly grossSalesTotal!: string;
  @ApiProperty() readonly discountTotal!: string;
  @ApiProperty() readonly returnsTotal!: string;
  @ApiProperty() readonly netTaxTotal!: string;
  @ApiProperty() readonly netSalesTotal!: string;
  @ApiProperty() readonly netRevenueExTax!: string;
  @ApiProperty() readonly netCogs!: string;
  @ApiProperty() readonly grossProfit!: string;
  @ApiProperty({ example: "32.50" }) readonly grossMarginPercent!: string;
  @ApiProperty() readonly operatingExpensesTotal!: string;
  @ApiProperty() readonly netOperatingProfit!: string;
  @ApiProperty({ example: "18.25" }) readonly netMarginPercent!: string;
  @ApiProperty({ example: "14.25" }) readonly expenseRatioPercent!: string;
}

export class ProfitLossMonthlyItemDto {
  @ApiProperty({ example: "2026-11" }) readonly month!: string;
  @ApiProperty() readonly netRevenueExTax!: string;
  @ApiProperty() readonly netCogs!: string;
  @ApiProperty() readonly grossProfit!: string;
  @ApiProperty() readonly operatingExpenses!: string;
  @ApiProperty() readonly netOperatingProfit!: string;
  @ApiProperty({ example: "18.25" }) readonly netMarginPercent!: string;
}

export class ProfitLossReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: ProfitLossSummaryDto }) readonly summary!: ProfitLossSummaryDto;
  @ApiProperty({ type: [ProfitLossMonthlyItemDto] })
  readonly monthlySeries!: ProfitLossMonthlyItemDto[];
  @ApiProperty({ type: [ExpenseCategoryBreakdownDto] })
  readonly expenseByCategory!: ExpenseCategoryBreakdownDto[];
}

// --- Purchases Summary Response DTOs ---

export class PurchasesSummaryMetricsDto {
  @ApiProperty() readonly purchaseCount!: number;
  @ApiProperty() readonly receivedGrnCount!: number;
  @ApiProperty() readonly purchaseReturnCount!: number;
  @ApiProperty() readonly grossPurchasesTotal!: string;
  @ApiProperty() readonly receivedValueTotal!: string;
  @ApiProperty() readonly purchaseReturnsTotal!: string;
  @ApiProperty() readonly netPurchasesTotal!: string;
  @ApiProperty() readonly supplierPaymentsTotal!: string;
  @ApiProperty() readonly currentOutstandingAp!: string;
}

export class PurchaseBySupplierItemDto {
  @ApiProperty({ format: "uuid" }) readonly supplierId!: string;
  @ApiProperty() readonly supplierCode!: string;
  @ApiProperty() readonly supplierName!: string;
  @ApiProperty() readonly purchaseCount!: number;
  @ApiProperty() readonly grnCount!: number;
  @ApiProperty() readonly grossPurchasesTotal!: string;
  @ApiProperty() readonly returnsTotal!: string;
  @ApiProperty() readonly netPurchasesTotal!: string;
  @ApiProperty() readonly paidInPeriodTotal!: string;
  @ApiProperty() readonly currentOutstandingAp!: string;
}

export class TopPurchasedProductItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly productName!: string;
  @ApiProperty() readonly baseUnitCode!: string;
  @ApiProperty() readonly quantityReceived!: string;
  @ApiProperty() readonly totalSpend!: string;
}

export class PurchasesUpcomingDuesDto {
  @ApiProperty({ type: SupplierDueSummaryDto }) readonly summary!: SupplierDueSummaryDto;
  @ApiProperty({ type: [SupplierDueItemDto] }) readonly items!: SupplierDueItemDto[];
}

export class PurchasesSummaryReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: PurchasesSummaryMetricsDto })
  readonly summary!: PurchasesSummaryMetricsDto;
  @ApiProperty({ type: [PurchaseBySupplierItemDto] })
  readonly bySupplier!: PurchaseBySupplierItemDto[];
  @ApiProperty({ type: [TopPurchasedProductItemDto] })
  readonly topProducts!: TopPurchasedProductItemDto[];
  @ApiProperty({ type: [PaymentMethodBreakdownDto] })
  readonly paymentsByMethod!: PaymentMethodBreakdownDto[];
  @ApiProperty({ type: PurchasesUpcomingDuesDto })
  readonly upcomingDues!: PurchasesUpcomingDuesDto;
}

// --- Cash Flow Response DTOs ---

export class CashFlowSummaryDto {
  @ApiProperty() readonly customerCollectionsTotal!: string;
  @ApiProperty() readonly otherCashInTotal!: string;
  @ApiProperty() readonly totalInflows!: string;
  @ApiProperty() readonly expensesOutflow!: string;
  @ApiProperty() readonly supplierPaymentsOutflow!: string;
  @ApiProperty() readonly cashRefundsOutflow!: string;
  @ApiProperty() readonly totalOutflows!: string;
  @ApiProperty() readonly netCashFlow!: string;
  @ApiProperty() readonly cashDropsTotal!: string;
  @ApiProperty() readonly openSessionCount!: number;
  @ApiProperty() readonly closedSessionCount!: number;
  @ApiProperty() readonly totalCashVariance!: string;
}

export class CashFlowOutflowCategoryItemDto {
  @ApiProperty({ enum: ["EXPENSES", "SUPPLIER_PAYMENTS", "CASH_REFUNDS"] })
  readonly category!: "EXPENSES" | "SUPPLIER_PAYMENTS" | "CASH_REFUNDS";
  @ApiProperty() readonly paymentMethod!: string;
  @ApiProperty() readonly count!: number;
  @ApiProperty() readonly totalAmount!: string;
}

export class CashFlowDrawerMovementItemDto {
  @ApiProperty() readonly movementType!: string;
  @ApiProperty() readonly direction!: string;
  @ApiProperty() readonly count!: number;
  @ApiProperty() readonly totalAmount!: string;
}

export class CashFlowSessionItemDto {
  @ApiProperty({ format: "uuid" }) readonly sessionId!: string;
  @ApiProperty() readonly sessionNumber!: string;
  @ApiProperty({ example: "2026-11-26" }) readonly businessDate!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly drawerCode!: string;
  @ApiProperty() readonly drawerName!: string;
  @ApiProperty() readonly cashierName!: string;
  @ApiProperty() readonly status!: string;
  @ApiProperty() readonly openingFloat!: string;
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly expectedClosingCash!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true })
  readonly actualClosingCash!: string | null;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly cashVariance!: string | null;
  @ApiProperty({ format: "date-time" }) readonly openedAt!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly closedAt!: string | null;
}

export class CashFlowDailyClosingItemDto {
  @ApiProperty({ format: "uuid" }) readonly id!: string;
  @ApiProperty({ format: "uuid" }) readonly branchId!: string;
  @ApiProperty() readonly branchName!: string;
  @ApiProperty() readonly closingNumber!: string;
  @ApiProperty({ example: "2026-11-26" }) readonly businessDate!: string;
  @ApiProperty() readonly status!: string;
  @ApiProperty() readonly totalSales!: string;
  @ApiProperty() readonly expensesTotal!: string;
  @ApiProperty() readonly supplierPaymentsTotal!: string;
  @ApiProperty() readonly expectedClosingCash!: string;
  @ApiProperty() readonly actualClosingCash!: string;
  @ApiProperty() readonly cashVariance!: string;
  @ApiProperty() readonly sessionCount!: number;
}

export class CashFlowReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: CashFlowSummaryDto }) readonly summary!: CashFlowSummaryDto;
  @ApiProperty({ type: [PaymentMethodBreakdownDto] })
  readonly inflowsByMethod!: PaymentMethodBreakdownDto[];
  @ApiProperty({ type: [CashFlowOutflowCategoryItemDto] })
  readonly outflowsByCategory!: CashFlowOutflowCategoryItemDto[];
  @ApiProperty({ type: [CashFlowDrawerMovementItemDto] })
  readonly drawerMovementsByType!: CashFlowDrawerMovementItemDto[];
  @ApiProperty({ type: [CashFlowSessionItemDto] }) readonly sessions!: CashFlowSessionItemDto[];
  @ApiProperty({ type: [CashFlowDailyClosingItemDto] })
  readonly dailyClosings!: CashFlowDailyClosingItemDto[];
}

// --- Stock Movements Response DTOs ---

export class StockMovementsSummaryDto {
  @ApiProperty() readonly totalMovements!: number;
  @ApiProperty() readonly totalUnitsIn!: string;
  @ApiProperty() readonly totalUnitsOut!: string;
  @ApiProperty() readonly netUnitsDelta!: string;
  @ApiProperty() readonly totalInCostValue!: string;
  @ApiProperty() readonly totalOutCostValue!: string;
  @ApiProperty() readonly deadStockSkuCount!: number;
  @ApiProperty() readonly deadStockWacValue!: string;
}

export class StockMovementTypeBreakdownDto {
  @ApiProperty() readonly movementType!: string;
  @ApiProperty() readonly movementCount!: number;
  @ApiProperty() readonly quantityIn!: string;
  @ApiProperty() readonly quantityOut!: string;
  @ApiProperty() readonly netQuantityDelta!: string;
  @ApiProperty() readonly inCostValue!: string;
  @ApiProperty() readonly outCostValue!: string;
}

export class TopMovedProductItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly productName!: string;
  @ApiProperty() readonly baseUnitCode!: string;
  @ApiProperty() readonly quantityIn!: string;
  @ApiProperty() readonly quantityOut!: string;
  @ApiProperty() readonly netQuantityDelta!: string;
  @ApiProperty() readonly currentOnHand!: string;
}

export class DeadStockItemDto {
  @ApiProperty({ format: "uuid" }) readonly productId!: string;
  @ApiProperty() readonly sku!: string;
  @ApiProperty() readonly productName!: string;
  @ApiPropertyOptional({ type: String, nullable: true }) readonly categoryName!: string | null;
  @ApiProperty() readonly baseUnitCode!: string;
  @ApiProperty() readonly quantityOnHand!: string;
  @ApiProperty() readonly averageCost!: string;
  @ApiProperty() readonly wacValue!: string;
  @ApiPropertyOptional({ format: "date-time", nullable: true }) readonly lastSoldAt!: string | null;
}

export class StockMovementsReportResponseDto {
  @ApiProperty() readonly currency!: string;
  @ApiProperty() readonly currencyScale!: number;
  @ApiProperty() readonly fromDate!: string;
  @ApiProperty() readonly toDate!: string;
  @ApiProperty({ type: StockMovementsSummaryDto }) readonly summary!: StockMovementsSummaryDto;
  @ApiProperty({ type: [StockMovementTypeBreakdownDto] })
  readonly byMovementType!: StockMovementTypeBreakdownDto[];
  @ApiProperty({ type: [TopMovedProductItemDto] })
  readonly topMovedProducts!: TopMovedProductItemDto[];
  @ApiProperty({ type: [DeadStockItemDto] })
  readonly deadStockItems!: DeadStockItemDto[];
}
