import { Inject, Injectable } from "@nestjs/common";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { resolveScopedBranchFilter } from "../../../common/domain/branch-scope.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { REPORT_REPOSITORY_PORT, type ReportRepositoryPort } from "../domain/report.repository.js";
import {
  computeApAgingReport,
  computeArAgingReport,
  computeDashboardSummary,
  computeExpensesReport,
  computeInventoryValuationItems,
  computeLoyaltyReport,
  computeSalesSummaryReport,
  computeSupplierDuesReport,
  parseReportAsOfDate,
  resolveReportDateRange,
} from "../domain/report-calculator.js";

@Injectable()
export class ReportsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(REPORT_REPOSITORY_PORT) private readonly reportRepo: ReportRepositoryPort,
  ) {}

  async getDashboard(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const range = resolveReportDateRange(input.fromDate, input.toDate);
    const asOf = new Date();

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getDashboardData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        asOf,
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
    const range = resolveReportDateRange(input.fromDate, input.toDate);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const raw = await this.reportRepo.getSalesSummaryData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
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
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate);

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
        rows,
      });
    });
  }

  async getApAging(
    principal: StaffTenantContext,
    input: { readonly branchId?: string; readonly asOfDate?: string },
  ) {
    const branchFilter = resolveScopedBranchFilter(principal, input.branchId);
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate);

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
    const { asOfDateStr, asOf } = parseReportAsOfDate(input.asOfDate);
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
    const range = resolveReportDateRange(input.fromDate, input.toDate);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getExpensesReportData({
        tenantId: principal.tenantId,
        branchFilter,
        categoryId: input.categoryId,
        from: range.from,
        to: range.to,
      });
      return computeExpensesReport(data, range.fromDateStr, range.toDateStr);
    });
  }

  async getLoyaltyReport(
    principal: StaffTenantContext,
    input: { readonly fromDate?: string; readonly toDate?: string },
  ) {
    const range = resolveReportDateRange(input.fromDate, input.toDate);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.reportRepo.getLoyaltyReportData({
        tenantId: principal.tenantId,
        from: range.from,
        to: range.to,
        asOf: new Date(),
      });
      return computeLoyaltyReport(data, range.fromDateStr, range.toDateStr);
    });
  }
}
