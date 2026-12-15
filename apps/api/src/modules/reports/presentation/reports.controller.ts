import { Controller, Get, Query } from "@nestjs/common";
import {
  ApiBearerAuth,
  ApiForbiddenResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
  ApiUnauthorizedResponse,
  ApiUnprocessableEntityResponse,
} from "@nestjs/swagger";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import {
  CurrentPrincipal,
  RequireAudience,
  RequirePermissions,
} from "../../../common/presentation/decorators/auth.decorators.js";
import { ApiErrorResponseDto } from "../../../common/presentation/dto/common.dto.js";
import { Throttle } from "../../../common/presentation/guards/throttle.decorator.js";
import { ReportsService } from "../application/reports.service.js";
import {
  ApAgingQueryDto,
  ApAgingReportResponseDto,
  ArAgingQueryDto,
  ArAgingReportResponseDto,
  CashFlowReportResponseDto,
  DashboardQueryDto,
  DashboardSummaryResponseDto,
  DateRangeBranchReportQueryDto,
  DateRangeOnlyReportQueryDto,
  ExpensesReportQueryDto,
  ExpensesReportResponseDto,
  InventoryValuationQueryDto,
  InventoryValuationReportResponseDto,
  LoyaltyReportResponseDto,
  OwnerDashboardQueryDto,
  OwnerDashboardResponseDto,
  ProfitLossReportResponseDto,
  PurchasesSummaryReportResponseDto,
  SalesSummaryReportResponseDto,
  StockMovementsReportQueryDto,
  StockMovementsReportResponseDto,
  SupplierDuesQueryDto,
  SupplierDuesReportResponseDto,
} from "./reports.dto.js";

@ApiTags("Business Reports")
@ApiBearerAuth()
@RequireAudience("STAFF")
@RequirePermissions("reports.read")
@Throttle({ default: { limit: 20, ttl: 60_000 } })
@Controller("reports")
export class ReportsController {
  constructor(private readonly reportsService: ReportsService) {}

  @Get("owner-dashboard")
  @ApiOperation({
    summary:
      "Owner remote-management snapshot: today Cash/MMQR/KPay/Credit sales, cash variances, closing status, stock alerts & dues",
  })
  @ApiOkResponse({ type: OwnerDashboardResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getOwnerDashboard(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: OwnerDashboardQueryDto,
  ): Promise<OwnerDashboardResponseDto> {
    return this.reportsService.getOwnerDashboard(principal, query);
  }

  @Get("dashboard")
  @ApiOperation({
    summary: "Executive and operational dashboard KPIs, trends, top products, and alerts",
  })
  @ApiOkResponse({ type: DashboardSummaryResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getDashboard(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DashboardQueryDto,
  ): Promise<DashboardSummaryResponseDto> {
    return this.reportsService.getDashboard(principal, query);
  }

  @Get("sales-summary")
  @ApiOperation({ summary: "Sales summary, payment mix, daily trend, and WAC gross margin report" })
  @ApiOkResponse({ type: SalesSummaryReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getSalesSummary(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DateRangeBranchReportQueryDto,
  ): Promise<SalesSummaryReportResponseDto> {
    return this.reportsService.getSalesSummary(principal, query);
  }

  @Get("inventory-valuation")
  @ApiOperation({ summary: "Inventory WAC valuation and low-stock alert report" })
  @ApiOkResponse({ type: InventoryValuationReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getInventoryValuation(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: InventoryValuationQueryDto,
  ): Promise<InventoryValuationReportResponseDto> {
    return this.reportsService.getInventoryValuation(principal, query);
  }

  @Get("ar-aging")
  @ApiOperation({ summary: "Accounts receivable aging report grouped by customer" })
  @ApiOkResponse({ type: ArAgingReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getArAging(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ArAgingQueryDto,
  ): Promise<ArAgingReportResponseDto> {
    return this.reportsService.getArAging(principal, query);
  }

  @Get("ap-aging")
  @ApiOperation({ summary: "Accounts payable aging report grouped by supplier" })
  @ApiOkResponse({ type: ApAgingReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getApAging(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ApAgingQueryDto,
  ): Promise<ApAgingReportResponseDto> {
    return this.reportsService.getApAging(principal, query);
  }

  @Get("supplier-dues")
  @ApiOperation({ summary: "Upcoming and overdue supplier invoice & AP obligations" })
  @ApiOkResponse({ type: SupplierDuesReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  async getSupplierDues(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: SupplierDuesQueryDto,
  ): Promise<SupplierDuesReportResponseDto> {
    return this.reportsService.getSupplierDues(principal, query);
  }

  @Get("expenses")
  @ApiOperation({ summary: "Operating expenses breakdown by category, branch, and month" })
  @ApiOkResponse({ type: ExpensesReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getExpensesReport(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: ExpensesReportQueryDto,
  ): Promise<ExpensesReportResponseDto> {
    return this.reportsService.getExpensesReport(principal, query);
  }

  @Get("loyalty")
  @ApiOperation({
    summary: "Loyalty program point liability, period activity, and expiring lots report",
  })
  @ApiOkResponse({ type: LoyaltyReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getLoyaltyReport(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DateRangeOnlyReportQueryDto,
  ): Promise<LoyaltyReportResponseDto> {
    return this.reportsService.getLoyaltyReport(principal, query);
  }

  @Get("profit-loss")
  @ApiOperation({
    summary:
      "Profit & Loss (Income Statement) report: net revenue ex-tax, net COGS, gross profit, operating expenses, net profit & monthly trend",
  })
  @ApiOkResponse({ type: ProfitLossReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getProfitLoss(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DateRangeBranchReportQueryDto,
  ): Promise<ProfitLossReportResponseDto> {
    return this.reportsService.getProfitLoss(principal, query);
  }

  @Get("purchases-summary")
  @ApiOperation({
    summary:
      "Purchases summary, supplier breakdown, top purchased products, payment methods & upcoming supplier dues",
  })
  @ApiOkResponse({ type: PurchasesSummaryReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getPurchasesSummary(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DateRangeBranchReportQueryDto,
  ): Promise<PurchasesSummaryReportResponseDto> {
    return this.reportsService.getPurchasesSummary(principal, query);
  }

  @Get("cash-flow")
  @ApiOperation({
    summary:
      "Cash flow & shift summary: inflows, outflows, drawer movements, cashier sessions & daily closings",
  })
  @ApiOkResponse({ type: CashFlowReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getCashFlow(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: DateRangeBranchReportQueryDto,
  ): Promise<CashFlowReportResponseDto> {
    return this.reportsService.getCashFlow(principal, query);
  }

  @Get("stock-movements")
  @ApiOperation({
    summary:
      "Inventory movement summary by type, top moved products, and dead/slow stock valuation report",
  })
  @ApiOkResponse({ type: StockMovementsReportResponseDto })
  @ApiUnauthorizedResponse({ type: ApiErrorResponseDto })
  @ApiForbiddenResponse({ type: ApiErrorResponseDto })
  @ApiUnprocessableEntityResponse({ type: ApiErrorResponseDto })
  async getStockMovements(
    @CurrentPrincipal() principal: StaffTenantContext,
    @Query() query: StockMovementsReportQueryDto,
  ): Promise<StockMovementsReportResponseDto> {
    return this.reportsService.getStockMovements(principal, query);
  }
}
