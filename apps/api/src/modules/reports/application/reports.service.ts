import { Inject, Injectable } from "@nestjs/common";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { businessDateBounds, toBusinessDate } from "../../../common/domain/business-date.js";
import { resolveScopedBranchFilter } from "../../../common/domain/branch-scope.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { REPORT_REPOSITORY_PORT, type ReportRepositoryPort } from "../domain/report.repository.js";
import {
  computeApAgingReport,
  computeArAgingReport,
  computeCashFlowReport,
  computeDashboardSummary,
  computeExpensesReport,
  computeInventoryValuationItems,
  computeLoyaltyReport,
  computeOwnerDashboard,
  computeProfitLossReport,
  computePurchasesSummaryReport,
  computeSalesSummaryReport,
  computeStockMovementsReport,
  computeSupplierDuesReport,
  parseReportAsOfDate,
  resolveReportDateRange,
} from "../domain/report-calculator.js";

@Injectable()
export class ReportsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(REPORT_REPOSITORY_PORT) private readonly reportRepo: ReportRepositoryPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
  ) {}

  async getDashboard(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const asOf = new Date();
    const range = resolveReportDateRange(input.fromDate, input.toDate, asOf, timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getDashboardData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        asOf,
        timezone,
        branchFilter,
      });
      return computeDashboardSummary(
        data,
        range.fromDateStr,
        range.toDateStr,
        branchFilter.branchId,
      );
    });
  }

  async getSalesSummary(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const range = resolveReportDateRange(input.fromDate, input.toDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const raw = await this.reportRepo.getSalesSummaryData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        timezone,
        branchFilter,
      });
      return computeSalesSummaryReport(raw, range.fromDateStr, range.toDateStr);
    });
  }

  async getInventoryValuation(
    principal: StaffTenantContext,
    input: {
      readonly branchId?: string;
      readonly categoryId?: string;
      readonly lowStockOnly?: boolean;
      readonly search?: string;
      readonly page: number;
      readonly limit: number;
    },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getInventoryValuationData({
        tenantId: principal.tenantId,
        branchFilter,
        categoryId: input.categoryId,
        lowStockOnly: input.lowStockOnly ?? false,
        search: input.search,
        page: input.page,
        limit: input.limit,
      });
      return {
        currency: data.currency,
        currencyScale: data.currencyScale,
        summary: data.summary,
        data: computeInventoryValuationItems(data.rows),
        meta: buildPaginationMeta(input.page, input.limit, data.totalItems),
      };
    });
  }

  async getArAging(
    principal: StaffTenantContext,
    input: {
      readonly branchId?: string;
      readonly asOfDate?: string;
      readonly includeHistorical?: boolean;
    },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const currencyInfo = await this.reportRepo.getTenantCurrencyInfo(principal.tenantId);
      const rows = await this.reportRepo.getOpenArInvoices({
        tenantId: principal.tenantId,
        branchFilter,
        includeHistorical: input.includeHistorical ?? true,
      });
      return computeArAgingReport({
        currency: currencyInfo.defaultCurrency,
        currencyScale: currencyInfo.currencyScale,
        asOfDateStr,
        asOf,
        timeZone: timezone,
        rows,
      });
    });
  }

  async getApAging(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly asOfDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const currencyInfo = await this.reportRepo.getTenantCurrencyInfo(principal.tenantId);
      const rows = await this.reportRepo.getOpenApPurchases({
        tenantId: principal.tenantId,
        branchFilter,
      });
      return computeApAgingReport({
        currency: currencyInfo.defaultCurrency,
        currencyScale: currencyInfo.currencyScale,
        asOfDateStr,
        asOf,
        timeZone: timezone,
        rows,
      });
    });
  }

  async getSupplierDues(
    principal: StaffTenantContext,
    input: {
      readonly branchId?: string;
      readonly asOfDate?: string;
      readonly horizonDays?: number;
    },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate, new Date(), timezone);
    const horizonDays = input.horizonDays ?? 30;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const currencyInfo = await this.reportRepo.getTenantCurrencyInfo(principal.tenantId);
      const rows = await this.reportRepo.getOpenSupplierDues({
        tenantId: principal.tenantId,
        branchFilter,
      });
      return computeSupplierDuesReport({
        currency: currencyInfo.defaultCurrency,
        currencyScale: currencyInfo.currencyScale,
        asOfDateStr,
        asOf,
        timeZone: timezone,
        horizonDays,
        rows,
      });
    });
  }

  async getExpensesReport(
    principal: StaffTenantContext,
    input: {
      readonly branchId?: string;
      readonly categoryId?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
    },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const range = resolveReportDateRange(input.fromDate, input.toDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getExpensesReportData({
        tenantId: principal.tenantId,
        branchFilter,
        categoryId: input.categoryId,
        from: range.from,
        to: range.to,
        timezone,
      });
      return computeExpensesReport(data, range.fromDateStr, range.toDateStr);
    });
  }

  async getLoyaltyReport(
    principal: StaffTenantContext,
    input: { readonly fromDate?: string; readonly toDate?: string },
  ) {
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const asOf = new Date();
    const range = resolveReportDateRange(input.fromDate, input.toDate, asOf, timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getLoyaltyReportData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        asOf,
      });
      return computeLoyaltyReport(data, range.fromDateStr, range.toDateStr);
    });
  }

  async getOwnerDashboard(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly businessDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
      const now = new Date();
      const effectiveBusinessDate = input.businessDate ?? toBusinessDate(now, timezone);
      const bounds = businessDateBounds(effectiveBusinessDate, timezone);
      const { asOfDateStr, asOf } = parseReportAsOfDate(effectiveBusinessDate, now, timezone);

      const queryData = await this.reportRepo.getOwnerDashboardData({
        tenantId: principal.tenantId,
        branchFilter,
        businessDate: effectiveBusinessDate,
        startUtc: bounds.startUtc,
        endUtc: bounds.endUtc,
      });
      const supplierDueRows = await this.reportRepo.getOpenSupplierDues({
        tenantId: principal.tenantId,
        branchFilter,
      });

      const supplierDues = computeSupplierDuesReport({
        currency: queryData.currency,
        currencyScale: queryData.currencyScale,
        asOfDateStr,
        asOf,
        timeZone: timezone,
        horizonDays: 30,
        rows: supplierDueRows,
      });

      return computeOwnerDashboard({
        queryData: { ...queryData, timezone },
        supplierDues,
        branchId: branchFilter.branchId,
      });
    });
  }

  async getProfitLoss(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const range = resolveReportDateRange(input.fromDate, input.toDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const salesData = await this.reportRepo.getSalesSummaryData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        timezone,
        branchFilter,
        includeBreakdowns: false,
      });
      const expensesData = await this.reportRepo.getExpensesReportData({
        tenantId: principal.tenantId,
        branchFilter,
        from: range.from,
        to: range.to,
        timezone,
      });
      const monthlyRows = await this.reportRepo.getProfitLossMonthlyRows({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        timezone,
        branchFilter,
      });

      return computeProfitLossReport({
        salesData,
        expensesData,
        monthlyRows,
        fromDate: range.fromDateStr,
        toDate: range.toDateStr,
      });
    });
  }

  async getPurchasesSummary(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const now = new Date();
    const range = resolveReportDateRange(input.fromDate, input.toDate, now, timezone);
    const { asOfDateStr, asOf } = parseReportAsOfDate(range.toDateStr, now, timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getPurchasesSummaryData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        branchFilter,
      });
      const openDueRows = await this.reportRepo.getOpenSupplierDues({
        tenantId: principal.tenantId,
        branchFilter,
      });

      const supplierDues = computeSupplierDuesReport({
        currency: data.currency,
        currencyScale: data.currencyScale,
        asOfDateStr,
        asOf,
        horizonDays: 30,
        rows: openDueRows,
      });

      return computePurchasesSummaryReport({
        data,
        supplierDues,
        fromDate: range.fromDateStr,
        toDate: range.toDateStr,
      });
    });
  }

  async getCashFlow(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const range = resolveReportDateRange(input.fromDate, input.toDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getCashFlowData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        fromDateStr: range.fromDateStr,
        toDateStr: range.toDateStr,
        branchFilter,
      });

      return computeCashFlowReport({
        data,
        fromDate: range.fromDateStr,
        toDate: range.toDateStr,
      });
    });
  }

  async getStockMovements(
    principal: StaffTenantContext,
    input: {
      readonly branchId?: string;
      readonly categoryId?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
    },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const range = resolveReportDateRange(input.fromDate, input.toDate, new Date(), timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getStockMovementsData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        branchFilter,
        categoryId: input.categoryId,
      });

      return computeStockMovementsReport({
        data,
        fromDate: range.fromDateStr,
        toDate: range.toDateStr,
      });
    });
  }
}
