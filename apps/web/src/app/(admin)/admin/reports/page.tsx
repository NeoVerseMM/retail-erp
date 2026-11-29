"use client";

import type { components } from "@retail-erp/api-client";
import { toDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import {
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SearchInput } from "@/components/ui/search-input";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { ReportsMessages } from "@/i18n/modules/reports";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { formatQuantityDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";

type AgingBucketsDto = components["schemas"]["AgingBucketsDto"];
type ReportTabId = "sales" | "inventory" | "ar" | "ap" | "expenses" | "loyalty";
type ReportRangePreset = "7D" | "MTD" | "30D";

function formatDateYmd(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function defaultMonthRange(): { readonly from: string; readonly to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  return { from: `${y}-${m}-01`, to: formatDateYmd(now) };
}

function resolveRangePreset(preset: ReportRangePreset): {
  readonly from: string;
  readonly to: string;
} {
  const now = new Date();
  const to = formatDateYmd(now);
  if (preset === "MTD") {
    return defaultMonthRange();
  }
  const days = preset === "7D" ? 6 : 29;
  const start = new Date(now);
  start.setDate(now.getDate() - days);
  return { from: formatDateYmd(start), to };
}

function computeBarPercent(value: string, maxValue: ReturnType<typeof toDecimal>): number {
  try {
    if (!maxValue.gt(0)) {
      return 0;
    }
    const dec = toDecimal(value);
    if (!dec.gt(0)) {
      return 0;
    }
    const pct = dec.div(maxValue).mul(100);
    if (pct.gte(100)) {
      return 100;
    }
    return Math.max(4, pct.toDecimalPlaces(1).toNumber());
  } catch {
    return 0;
  }
}

function findMaxDecimal(values: readonly string[]): ReturnType<typeof toDecimal> {
  let max = toDecimal("0");
  for (const val of values) {
    try {
      const dec = toDecimal(val);
      if (dec.gt(max)) {
        max = dec;
      }
    } catch {
      // Ignore malformed decimal strings.
    }
  }
  return max;
}

function AgingSummaryCards({
  summary,
  currency,
  scale,
  rp,
}: {
  readonly summary: AgingBucketsDto;
  readonly currency: string;
  readonly scale: number;
  readonly rp: ReportsMessages;
}) {
  return (
    <MetricStrip
      ariaLabel={rp.agingSummaryAria}
      columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
      items={[
        {
          id: "aging-total",
          label: rp.agingTotalOutstanding,
          value: formatMoneyDisplay(summary.totalOutstanding, scale, currency),
          tone: "accent",
        },
        {
          id: "aging-current",
          label: rp.agingCurrent,
          value: formatMoneyDisplay(summary.current, scale, currency),
        },
        {
          id: "aging-1-30",
          label: rp.aging1To30,
          value: formatMoneyDisplay(summary.days1To30, scale, currency),
        },
        {
          id: "aging-31-60",
          label: rp.aging31To60,
          value: formatMoneyDisplay(summary.days31To60, scale, currency),
        },
        {
          id: "aging-61-90",
          label: rp.aging61To90,
          value: formatMoneyDisplay(summary.days61To90, scale, currency),
          tone: "warning",
        },
        {
          id: "aging-90-plus",
          label: rp.aging90Plus,
          value: formatMoneyDisplay(summary.days90Plus, scale, currency),
          tone: "danger",
        },
      ]}
    />
  );
}

export default function AdminReportsPage() {
  const { hasPermission } = useAuth();
  const { locale, t, localizeStatus } = useI18n();
  const rp = t.modules.reports;
  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const quantityScale = useTenantQuantityScale();

  const reportTabs: ReadonlyArray<{ readonly id: ReportTabId; readonly label: string }> = [
    { id: "sales", label: rp.tabSales },
    { id: "inventory", label: rp.tabInventory },
    { id: "ar", label: rp.tabAr },
    { id: "ap", label: rp.tabAp },
    { id: "expenses", label: rp.tabExpenses },
    { id: "loyalty", label: rp.tabLoyalty },
  ];

  const defaultRange = defaultMonthRange();

  const [activeTab, setActiveTab] = useState<ReportTabId>("sales");

  // Shared filters
  const [rangePreset, setRangePreset] = useState<ReportRangePreset | "CUSTOM">("MTD");
  const [branchId, setBranchId] = useState("");
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);
  const [asOfDate, setAsOfDate] = useState(defaultRange.to);

  function applyQuickRange(preset: ReportRangePreset): void {
    const resolved = resolveRangePreset(preset);
    setRangePreset(preset);
    setFromDate(resolved.from);
    setToDate(resolved.to);
  }

  // Inventory valuation filters
  const [invCategoryId, setInvCategoryId] = useState("");
  const [invLowStockOnly, setInvLowStockOnly] = useState(false);
  const [invSearch, setInvSearch] = useState("");
  const [invPage, setInvPage] = useState(1);

  // AR aging & Expenses specific filters
  const [includeHistoricalAr, setIncludeHistoricalAr] = useState(true);
  const [expCategoryId, setExpCategoryId] = useState("");

  const branchesQuery = useQuery({
    queryKey: ["reports-branches"],
    enabled: canReadReports && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadBranchesError));
      }
      return data.data;
    },
  });

  const productCategoriesQuery = useQuery({
    queryKey: ["reports-product-categories"],
    enabled: canReadReports && canReadProducts && activeTab === "inventory",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories", {
        params: { query: { includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadProductCategoriesError));
      }
      return data;
    },
  });

  const expenseCategoriesQuery = useQuery({
    queryKey: ["reports-expense-categories"],
    enabled: canReadReports && activeTab === "expenses",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/expense-categories", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: true } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadExpenseCategoriesError));
      }
      return data.data;
    },
  });

  const salesQuery = useQuery({
    queryKey: ["report-sales-summary", { branchId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "sales",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/sales-summary", {
        params: {
          query: {
            branchId: branchId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadSalesError));
      }
      return data;
    },
  });

  const inventoryQuery = useQuery({
    queryKey: [
      "report-inventory-valuation",
      { branchId, invCategoryId, invLowStockOnly, invSearch, invPage },
    ],
    enabled: canReadReports && activeTab === "inventory",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/inventory-valuation", {
        params: {
          query: {
            page: invPage,
            limit: 20,
            sortOrder: "asc",
            branchId: branchId || undefined,
            categoryId: invCategoryId || undefined,
            lowStockOnly: invLowStockOnly,
            search: invSearch.trim() || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadInventoryError));
      }
      return data;
    },
  });

  const arQuery = useQuery({
    queryKey: ["report-ar-aging", { branchId, asOfDate, includeHistoricalAr }],
    enabled: canReadReports && activeTab === "ar",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/ar-aging", {
        params: {
          query: {
            branchId: branchId || undefined,
            asOfDate: asOfDate || undefined,
            includeHistorical: includeHistoricalAr,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadArError));
      }
      return data;
    },
  });

  const apQuery = useQuery({
    queryKey: ["report-ap-aging", { branchId, asOfDate }],
    enabled: canReadReports && activeTab === "ap",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/ap-aging", {
        params: {
          query: {
            branchId: branchId || undefined,
            asOfDate: asOfDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadApError));
      }
      return data;
    },
  });

  const expensesQuery = useQuery({
    queryKey: ["report-expenses", { branchId, expCategoryId, fromDate, toDate }],
    enabled: canReadReports && activeTab === "expenses",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/expenses", {
        params: {
          query: {
            branchId: branchId || undefined,
            categoryId: expCategoryId || undefined,
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadExpensesError));
      }
      return data;
    },
  });

  const loyaltyQuery = useQuery({
    queryKey: ["report-loyalty", { fromDate, toDate }],
    enabled: canReadReports && activeTab === "loyalty",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/loyalty", {
        params: {
          query: {
            fromDate: fromDate || undefined,
            toDate: toDate || undefined,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, rp.loadLoyaltyError));
      }
      return data;
    },
  });

  if (!canReadReports) {
    return (
      <div className="space-y-3">
        <PageHeader compact title={t.pages.reports.title} />
        <PermissionDeniedAlert permission="reports.read" />
      </div>
    );
  }

  const branches = filterActiveBranches(branchesQuery.data);

  function handleTabKeyDown(index: number, key: string): void {
    if (key === "ArrowRight") {
      const next = reportTabs[(index + 1) % reportTabs.length];
      if (next) setActiveTab(next.id);
    } else if (key === "ArrowLeft") {
      const prev = reportTabs[(index - 1 + reportTabs.length) % reportTabs.length];
      if (prev) setActiveTab(prev.id);
    }
  }

  const showDateRange =
    activeTab === "sales" || activeTab === "expenses" || activeTab === "loyalty";
  const showAsOfDate = activeTab === "ar" || activeTab === "ap";
  const showBranch = activeTab !== "loyalty" && branches.length > 1;

  const paymentMethodMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.paymentsByMethod.map((pm) => pm.totalAmount))
    : toDecimal("0");
  const topProductMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.topProducts.map((tp) => tp.netSalesAmount))
    : toDecimal("0");

  return (
    <div className="space-y-2.5">
      <PageHeader compact title={t.pages.reports.title} subtitle={t.pages.reports.subtitle} />

      {/* Unified Tab + Filter Workspace Control Bar */}
      <section aria-label={rp.controlsAria} className="space-y-2.5">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div role="tablist" aria-label={rp.tabsAria} className="erp-tablist">
            {reportTabs.map((tab, idx) => (
              <button
                key={tab.id}
                type="button"
                role="tab"
                id={`tab-report-${tab.id}`}
                aria-selected={activeTab === tab.id}
                className="erp-tab"
                onClick={() => setActiveTab(tab.id)}
                onKeyDown={(e) => handleTabKeyDown(idx, e.key)}
              >
                {tab.label}
              </button>
            ))}
          </div>

          {showDateRange ? (
            <SegmentedControl<ReportRangePreset | "CUSTOM">
              ariaLabel={rp.quickRangeAria}
              size="sm"
              value={rangePreset}
              onChange={(preset) => {
                if (preset !== "CUSTOM") {
                  applyQuickRange(preset);
                }
              }}
              options={[
                { value: "7D", label: rp.range7d },
                { value: "MTD", label: rp.rangeMtd },
                { value: "30D", label: rp.range30d },
              ]}
            />
          ) : null}
        </div>

        <div className="erp-surface-subtle flex flex-wrap items-end gap-3 rounded-[var(--radius-card)] p-3">
          {showBranch ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-shared-branch" className="text-[11px]">
                {t.table.branch}
              </Label>
              <Select
                id="rep-shared-branch"
                className="w-52"
                value={branchId}
                onChange={(e) => {
                  setBranchId(e.target.value);
                  setInvPage(1);
                }}
              >
                <option value="">{rp.allBranchesOption}</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          {showDateRange ? (
            <>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-shared-from" className="text-[11px]">
                  {rp.fromDateLabel}
                </Label>
                <Input
                  id="rep-shared-from"
                  type="date"
                  className="w-36"
                  value={fromDate}
                  onChange={(e) => {
                    setRangePreset("CUSTOM");
                    setFromDate(e.target.value);
                  }}
                />
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-shared-to" className="text-[11px]">
                  {rp.toDateLabel}
                </Label>
                <Input
                  id="rep-shared-to"
                  type="date"
                  className="w-36"
                  value={toDate}
                  onChange={(e) => {
                    setRangePreset("CUSTOM");
                    setToDate(e.target.value);
                  }}
                />
              </div>
            </>
          ) : null}

          {showAsOfDate ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-shared-asof" className="text-[11px]">
                {rp.asOfDateLabel}
              </Label>
              <Input
                id="rep-shared-asof"
                type="date"
                className="w-36"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </div>
          ) : null}

          {activeTab === "inventory" ? (
            <>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-inv-category" className="text-[11px]">
                  {rp.productCategoryLabel}
                </Label>
                <Select
                  id="rep-inv-category"
                  className="w-48"
                  value={invCategoryId}
                  onChange={(e) => {
                    setInvCategoryId(e.target.value);
                    setInvPage(1);
                  }}
                >
                  <option value="">{rp.allCategoriesOption}</option>
                  {(productCategoriesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-inv-search" className="text-[11px]">
                  {rp.searchSkuNameLabel}
                </Label>
                <SearchInput
                  id="rep-inv-search"
                  placeholder={rp.searchSkuPlaceholder}
                  value={invSearch}
                  onChange={(e) => {
                    setInvSearch(e.target.value);
                    setInvPage(1);
                  }}
                  onClear={() => {
                    setInvSearch("");
                    setInvPage(1);
                  }}
                  clearLabel={rp.clearInventorySearchAria}
                />
              </div>
              <label
                htmlFor="rep-inv-low"
                className="flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)]"
              >
                <Checkbox
                  id="rep-inv-low"
                  checked={invLowStockOnly}
                  onChange={(e) => {
                    setInvLowStockOnly(e.target.checked);
                    setInvPage(1);
                  }}
                />
                <span>{rp.lowStockOnlyLabel}</span>
              </label>
            </>
          ) : null}

          {activeTab === "ar" ? (
            <label
              htmlFor="rep-ar-hist"
              className="flex h-9 cursor-pointer items-center gap-2 rounded-[var(--radius-pill)] border border-[var(--border-subtle)] px-3 text-xs font-medium text-[var(--text-secondary)]"
            >
              <Checkbox
                id="rep-ar-hist"
                checked={includeHistoricalAr}
                onChange={(e) => setIncludeHistoricalAr(e.target.checked)}
              />
              <span>{rp.includeMigratedLabel}</span>
            </label>
          ) : null}

          {activeTab === "expenses" ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-exp-cat" className="text-[11px]">
                {t.table.category}
              </Label>
              <Select
                id="rep-exp-cat"
                className="w-48"
                value={expCategoryId}
                onChange={(e) => setExpCategoryId(e.target.value)}
              >
                <option value="">{rp.allCategoriesOption}</option>
                {(expenseCategoriesQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>
      </section>

      {/* SALES & MARGIN TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-sales"
        hidden={activeTab !== "sales"}
        className="space-y-4"
      >
        {salesQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.salesErrorTitle}</AlertTitle>
            <AlertDescription>{salesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {salesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={rp.salesSummaryAria}
              items={[
                {
                  id: "rep-net-sales",
                  label: rp.netSalesTotal,
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netSalesTotal,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: formatMessage(rp.netSalesDetail, {
                    invoices: salesQuery.data.summary.invoiceCount,
                    returns: salesQuery.data.summary.returnCount,
                  }),
                  tone: "accent",
                },
                {
                  id: "rep-net-revenue",
                  label: rp.netRevenueExTax,
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netRevenueExTax,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: formatMessage(rp.discountsDetail, {
                    amount: formatMoneyDisplay(
                      salesQuery.data.summary.discountTotal,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  }),
                },
                {
                  id: "rep-net-cogs",
                  label: rp.netCogsWac,
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netCogs,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: formatMessage(rp.returnedCogsDetail, {
                    amount: formatMoneyDisplay(
                      salesQuery.data.summary.returnedCogs,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  }),
                },
                {
                  id: "rep-gross-profit",
                  label: rp.grossProfit,
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.grossProfit,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: formatMessage(rp.marginDetail, {
                    percent: salesQuery.data.summary.grossMarginPercent,
                  }),
                  tone: "success",
                },
              ]}
            />

            {salesQuery.data.historicalMigrated.invoiceCount > 0 ? (
              <Alert>
                <AlertTitle>{rp.historicalAlertTitle}</AlertTitle>
                <AlertDescription>
                  {formatMessage(rp.historicalAlertDesc, {
                    count: salesQuery.data.historicalMigrated.invoiceCount,
                    grandTotal: formatMoneyDisplay(
                      salesQuery.data.historicalMigrated.grandTotal,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                    outstanding: formatMoneyDisplay(
                      salesQuery.data.historicalMigrated.outstandingAmount,
                      salesQuery.data.currencyScale,
                      salesQuery.data.currency,
                    ),
                  })}
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <Card variant="worklist">
                <CardHeader className="py-2.5">
                  <CardTitle id="sales-payments-heading" className="text-sm sm:text-base">
                    {rp.paymentsByMethodTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-payments-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t.table.method}</th>
                          <th className="text-end">{rp.colCount}</th>
                          <th className="text-end">{t.table.total}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.paymentsByMethod.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {rp.noPaymentsInPeriod}
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.paymentsByMethod.map((pm) => {
                            const widthPct = computeBarPercent(pm.totalAmount, paymentMethodMax);
                            return (
                              <tr key={pm.paymentMethod}>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {localizeStatus(pm.paymentMethod)}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[10rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-teal)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {pm.count}
                                </td>
                                <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    pm.totalAmount,
                                    salesQuery.data.currencyScale,
                                    salesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card variant="worklist">
                <CardHeader className="py-2.5">
                  <CardTitle id="sales-top-products-heading" className="text-sm sm:text-base">
                    {rp.topProductsTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-top-products-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t.table.sku}</th>
                          <th>{rp.colProduct}</th>
                          <th className="text-end">{rp.colNetQty}</th>
                          <th className="text-end">{rp.colNetSales}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.topProducts.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {rp.noProductSalesInPeriod}
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.topProducts.map((tp) => {
                            const widthPct = computeBarPercent(tp.netSalesAmount, topProductMax);
                            return (
                              <tr key={tp.productId}>
                                <td className="font-mono text-xs font-semibold whitespace-nowrap">
                                  {tp.sku}
                                </td>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {tp.productName}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[11rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end font-mono whitespace-nowrap tabular-nums">
                                  <QuantityDisplay
                                    value={tp.netBaseQuantity}
                                    scale={quantityScale}
                                  />
                                </td>
                                <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    tp.netSalesAmount,
                                    salesQuery.data.currencyScale,
                                    salesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            </div>

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="sales-daily-heading" className="text-sm sm:text-base">
                  {rp.dailySalesTrendTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="sales-daily-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t.table.date}</th>
                        <th className="text-end">{rp.colInvoices}</th>
                        <th className="text-end">{rp.colGrossSales}</th>
                        <th className="text-end">{rp.colReturns}</th>
                        <th className="text-end">{rp.colNetSales}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesQuery.data.dailySeries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {rp.noDailyActivity}
                          </td>
                        </tr>
                      ) : (
                        salesQuery.data.dailySeries.map((day) => (
                          <tr key={day.date}>
                            <td className="font-mono text-xs font-medium whitespace-nowrap">
                              {formatDisplayDate(day.date, locale)}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {day.invoiceCount}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.salesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                              {formatMoneyDisplay(
                                day.returnsTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.netSalesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : salesQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>

      {/* INVENTORY VALUATION TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-inventory"
        hidden={activeTab !== "inventory"}
        className="space-y-4"
      >
        {inventoryQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.inventoryErrorTitle}</AlertTitle>
            <AlertDescription>{inventoryQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {inventoryQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={rp.inventorySummaryAria}
              items={[
                {
                  id: "rep-inv-skus",
                  label: rp.totalStockRows,
                  value: String(inventoryQuery.data.summary.totalSkus),
                },
                {
                  id: "rep-inv-qty",
                  label: rp.totalOnHandQty,
                  value: formatQuantityDisplay(
                    inventoryQuery.data.summary.totalQuantityOnHand,
                    quantityScale,
                  ),
                },
                {
                  id: "rep-inv-val",
                  label: rp.totalWacValue,
                  value: formatMoneyDisplay(
                    inventoryQuery.data.summary.totalInventoryValue,
                    inventoryQuery.data.currencyScale,
                    inventoryQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-inv-low",
                  label: rp.lowStockAlerts,
                  value: String(inventoryQuery.data.summary.lowStockCount),
                  tone: inventoryQuery.data.summary.lowStockCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-inv-table-heading" className="text-sm sm:text-base">
                  {rp.stockValuationTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-inv-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t.table.branch}</th>
                        <th>{t.table.sku}</th>
                        <th>{rp.colProduct}</th>
                        <th className="text-end">{rp.colOnHand}</th>
                        <th className="text-end">{rp.colAvailable}</th>
                        <th className="text-end">{rp.colWac}</th>
                        <th className="text-end">{rp.colStockValue}</th>
                        <th className="text-end">{rp.colReorder}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryQuery.data.data.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {rp.noInventoryMatch}
                          </td>
                        </tr>
                      ) : (
                        inventoryQuery.data.data.map((row) => (
                          <tr key={`${row.branchId}-${row.productId}`}>
                            <td className="font-mono text-xs whitespace-nowrap">
                              {row.branchCode}
                            </td>
                            <td className="font-mono text-xs font-semibold whitespace-nowrap">
                              {row.sku}
                            </td>
                            <td>
                              <div className="font-medium text-[var(--text-primary)]">
                                {row.productName}
                              </div>
                              {row.categoryName ? (
                                <p className="text-xs text-[var(--text-muted)]">
                                  {row.categoryName}
                                </p>
                              ) : null}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              <QuantityDisplay
                                value={row.quantityOnHand}
                                scale={quantityScale}
                                unitCode={row.baseUnitCode}
                              />
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              <QuantityDisplay
                                value={row.availableQuantity}
                                scale={quantityScale}
                              />
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.averageCost,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.stockValue,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {row.isLowStock ? (
                                <StatusBadge
                                  status="LOW_STOCK"
                                  label={formatMessage(rp.lowReorderBadge, {
                                    level: formatQuantityDisplay(row.reorderLevel, quantityScale),
                                  })}
                                  tone="warning"
                                />
                              ) : (
                                <span className="text-xs text-[var(--text-secondary)]">
                                  <QuantityDisplay value={row.reorderLevel} scale={quantityScale} />
                                </span>
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {inventoryQuery.data.meta.totalPages > 1 ? (
                  <div className="flex items-center justify-between border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                    <span>
                      {formatMessage(rp.pageOfTotal, {
                        page: inventoryQuery.data.meta.page,
                        totalPages: inventoryQuery.data.meta.totalPages,
                      })}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage <= 1}
                        onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      >
                        {rp.previousPage}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage >= inventoryQuery.data.meta.totalPages}
                        onClick={() => setInvPage((p) => p + 1)}
                      >
                        {rp.nextPage}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </CardContent>
            </Card>
          </>
        ) : inventoryQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={8} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>

      {/* AR AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ar"
        hidden={activeTab !== "ar"}
        className="space-y-4"
      >
        {arQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.arErrorTitle}</AlertTitle>
            <AlertDescription>{arQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {arQuery.data ? (
          <>
            <AgingSummaryCards
              summary={arQuery.data.summary}
              currency={arQuery.data.currency}
              scale={arQuery.data.currencyScale}
              rp={rp}
            />
            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-ar-table-heading" className="text-sm sm:text-base">
                  {rp.arTableTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ar-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t.table.customer}</th>
                        <th className="text-end">{rp.colOpenInv}</th>
                        <th className="text-end">{rp.agingCurrent}</th>
                        <th className="text-end">{rp.colDays1To30}</th>
                        <th className="text-end">{rp.colDays31To60}</th>
                        <th className="text-end">{rp.colDays61To90}</th>
                        <th className="text-end">{rp.colDays90Plus}</th>
                        <th className="text-end">{t.table.total}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arQuery.data.customers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {formatMessage(rp.noOpenAr, {
                              date: formatDisplayDate(arQuery.data.asOfDate, locale),
                            })}
                          </td>
                        </tr>
                      ) : (
                        arQuery.data.customers.map((c) => (
                          <tr key={c.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{c.customerCode}</span> —{" "}
                              {c.customerName}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {c.openInvoiceCount}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.current,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days1To30,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days31To60,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days61To90,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days90Plus,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.totalOutstanding,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : arQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={8} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>

      {/* AP AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ap"
        hidden={activeTab !== "ap"}
        className="space-y-4"
      >
        {apQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.apErrorTitle}</AlertTitle>
            <AlertDescription>{apQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {apQuery.data ? (
          <>
            <AgingSummaryCards
              summary={apQuery.data.summary}
              currency={apQuery.data.currency}
              scale={apQuery.data.currencyScale}
              rp={rp}
            />
            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-ap-table-heading" className="text-sm sm:text-base">
                  {rp.apTableTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ap-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t.table.supplier}</th>
                        <th className="text-end">{rp.colTerms}</th>
                        <th className="text-end">{rp.colOpenPos}</th>
                        <th className="text-end">{rp.agingCurrent}</th>
                        <th className="text-end">{rp.colDays1To30}</th>
                        <th className="text-end">{rp.colDays31To60}</th>
                        <th className="text-end">{rp.colDays61To90}</th>
                        <th className="text-end">{rp.colDays90Plus}</th>
                        <th className="text-end">{t.table.total}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apQuery.data.suppliers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {formatMessage(rp.noOpenAp, {
                              date: formatDisplayDate(apQuery.data.asOfDate, locale),
                            })}
                          </td>
                        </tr>
                      ) : (
                        apQuery.data.suppliers.map((s) => (
                          <tr key={s.supplierId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{s.supplierCode}</span> —{" "}
                              {s.supplierName}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {formatMessage(rp.daysSuffix, { days: s.paymentTermsDays })}
                            </td>
                            <td className="text-end whitespace-nowrap tabular-nums">
                              {s.openPurchaseCount}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.current,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days1To30,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days31To60,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days61To90,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days90Plus,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.totalOutstanding,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : apQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={9} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>

      {/* EXPENSES REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-expenses"
        hidden={activeTab !== "expenses"}
        className="space-y-4"
      >
        {expensesQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.expensesErrorTitle}</AlertTitle>
            <AlertDescription>{expensesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {expensesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={rp.expensesSummaryAria}
              items={[
                {
                  id: "rep-exp-posted",
                  label: rp.postedExpensesLabel,
                  value: String(expensesQuery.data.summary.postedCount),
                  tone: "success",
                },
                {
                  id: "rep-exp-total",
                  label: rp.totalOperatingSpend,
                  value: formatMoneyDisplay(
                    expensesQuery.data.summary.totalAmount,
                    expensesQuery.data.currencyScale,
                    expensesQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-exp-voided-count",
                  label: rp.voidedEntriesLabel,
                  value: String(expensesQuery.data.summary.voidedCount),
                },
                {
                  id: "rep-exp-voided-total",
                  label: rp.voidedAmountLabel,
                  value: formatMoneyDisplay(
                    expensesQuery.data.summary.voidedTotal,
                    expensesQuery.data.currencyScale,
                    expensesQuery.data.currency,
                  ),
                },
              ]}
            />

            <div className="grid gap-4 lg:grid-cols-12">
              <Card variant="worklist" className="lg:col-span-6">
                <CardHeader className="py-2.5">
                  <CardTitle id="rep-exp-cat-heading" className="text-sm sm:text-base">
                    {rp.byCategoryTitle}
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="rep-exp-cat-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>{t.table.category}</th>
                          <th className="text-end">{rp.colCount}</th>
                          <th className="text-end">{t.table.total}</th>
                          <th className="text-end">{rp.colShare}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expensesQuery.data.byCategory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              {rp.noPostedExpenses}
                            </td>
                          </tr>
                        ) : (
                          expensesQuery.data.byCategory.map((c) => {
                            const widthPct = computeBarPercent(c.sharePercent, toDecimal("100"));
                            return (
                              <tr key={c.categoryId}>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {c.categoryName}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[10rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {c.expenseCount}
                                </td>
                                <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    c.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                                <td className="text-end font-mono whitespace-nowrap tabular-nums">
                                  {c.sharePercent}%
                                </td>
                              </tr>
                            );
                          })
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <div className="grid gap-4 lg:col-span-6">
                <Card variant="worklist">
                  <CardHeader className="py-2.5">
                    <CardTitle id="rep-exp-branch-heading" className="text-sm sm:text-base">
                      {rp.byBranchTitle}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-branch-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>{t.table.branch}</th>
                            <th className="text-end">{rp.colCount}</th>
                            <th className="text-end">{t.table.total}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byBranch.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                {rp.noBranchExpenses}
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byBranch.map((b) => (
                              <tr key={b.branchId}>
                                <td className="font-medium text-[var(--text-primary)]">
                                  <span className="font-mono text-xs">{b.branchCode}</span> —{" "}
                                  {b.branchName}
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {b.expenseCount}
                                </td>
                                <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    b.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  </CardContent>
                </Card>

                <Card variant="worklist">
                  <CardHeader className="py-2.5">
                    <CardTitle id="rep-exp-month-heading" className="text-sm sm:text-base">
                      {rp.monthlySpendTitle}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-month-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>{rp.colMonth}</th>
                            <th className="text-end">{rp.colCount}</th>
                            <th className="text-end">{t.table.total}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byMonth.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                {rp.noMonthlySpend}
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byMonth.map((m) => (
                              <tr key={m.month}>
                                <td className="font-mono text-xs font-medium whitespace-nowrap">
                                  {m.month}
                                </td>
                                <td className="text-end whitespace-nowrap tabular-nums">
                                  {m.expenseCount}
                                </td>
                                <td className="text-end font-mono font-medium whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    m.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                              </tr>
                            ))
                          )}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  </CardContent>
                </Card>
              </div>
            </div>
          </>
        ) : expensesQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={4} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>

      {/* LOYALTY REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-loyalty"
        hidden={activeTab !== "loyalty"}
        className="space-y-4"
      >
        {loyaltyQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>{rp.loyaltyErrorTitle}</AlertTitle>
            <AlertDescription>{loyaltyQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {loyaltyQuery.data ? (
          <>
            <MetricStrip
              ariaLabel={rp.loyaltySummaryAria}
              items={[
                {
                  id: "rep-loy-accounts",
                  label: rp.loyaltyAccountsLabel,
                  value: String(loyaltyQuery.data.summary.totalAccounts),
                  detail: loyaltyQuery.data.activeProgram
                    ? formatMessage(rp.programDetail, {
                        name: loyaltyQuery.data.activeProgram.name,
                      })
                    : rp.noActiveProgram,
                },
                {
                  id: "rep-loy-pos-pts",
                  label: rp.positivePtsLabel,
                  value: loyaltyQuery.data.summary.totalPositivePoints,
                  detail: formatMessage(rp.negativePtsDetail, {
                    points: loyaltyQuery.data.summary.totalNegativePoints,
                  }),
                },
                {
                  id: "rep-loy-liability",
                  label: rp.estimatedLiabilityLabel,
                  value: formatMoneyDisplay(
                    loyaltyQuery.data.summary.estimatedNetLiabilityAmount,
                    loyaltyQuery.data.currencyScale,
                    loyaltyQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-loy-expiring",
                  label: rp.expiringSoonLabel,
                  value: formatMessage(rp.expiringSoonValue, {
                    count: loyaltyQuery.data.summary.expiringSoonLotCount,
                    points: loyaltyQuery.data.summary.expiringSoonPoints,
                  }),
                  detail: formatMessage(rp.earnedRedeemedDetail, {
                    earned: loyaltyQuery.data.summary.earnedInPeriod,
                    redeemed: loyaltyQuery.data.summary.redeemedInPeriod,
                  }),
                  tone: loyaltyQuery.data.summary.expiringSoonLotCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="py-2.5">
                <CardTitle id="rep-loy-top-heading" className="text-sm sm:text-base">
                  {rp.topLoyaltyTitle}
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-loy-top-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>{t.table.customer}</th>
                        <th className="text-end">{rp.colCurrentBalance}</th>
                        <th className="text-end">{rp.colLifetimeEarned}</th>
                        <th className="text-end">{rp.colLifetimeRedeemed}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loyaltyQuery.data.topAccounts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            {rp.noLoyaltyAccounts}
                          </td>
                        </tr>
                      ) : (
                        loyaltyQuery.data.topAccounts.map((acc) => (
                          <tr key={acc.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{acc.customerCode}</span> —{" "}
                              {acc.customerName}
                            </td>
                            <td className="text-end font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMessage(rp.pointsSuffix, { points: acc.currentBalance })}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {acc.lifetimeEarned}
                            </td>
                            <td className="text-end font-mono whitespace-nowrap tabular-nums">
                              {acc.lifetimeRedeemed}
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          </>
        ) : loyaltyQuery.isLoading ? (
          <Card variant="worklist" className="p-4">
            <TableSkeleton rows={5} columns={4} label={t.actions.loading} />
          </Card>
        ) : null}
      </div>
    </div>
  );
}
