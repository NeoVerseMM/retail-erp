"use client";

import type { components } from "@retail-erp/api-client";
import { toDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { MetricStrip, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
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
import { Select } from "@/components/ui/select";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatQuantityDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type AgingBucketsDto = components["schemas"]["AgingBucketsDto"];
type ReportTabId = "sales" | "inventory" | "ar" | "ap" | "expenses" | "loyalty";
type ReportRangePreset = "7D" | "MTD" | "30D";

const REPORT_TABS: ReadonlyArray<{ readonly id: ReportTabId; readonly label: string }> = [
  { id: "sales", label: "Sales & Margin" },
  { id: "inventory", label: "Inventory Valuation" },
  { id: "ar", label: "AR Aging" },
  { id: "ap", label: "AP Aging" },
  { id: "expenses", label: "Expenses" },
  { id: "loyalty", label: "Loyalty" },
];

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
}: {
  readonly summary: AgingBucketsDto;
  readonly currency: string;
  readonly scale: number;
}) {
  return (
    <MetricStrip
      ariaLabel="Aging buckets summary"
      columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-6"
      items={[
        {
          id: "aging-total",
          label: "Total Outstanding",
          value: formatMoneyDisplay(summary.totalOutstanding, scale, currency),
          tone: "accent",
        },
        {
          id: "aging-current",
          label: "Current",
          value: formatMoneyDisplay(summary.current, scale, currency),
        },
        {
          id: "aging-1-30",
          label: "1–30 Days",
          value: formatMoneyDisplay(summary.days1To30, scale, currency),
        },
        {
          id: "aging-31-60",
          label: "31–60 Days",
          value: formatMoneyDisplay(summary.days31To60, scale, currency),
        },
        {
          id: "aging-61-90",
          label: "61–90 Days",
          value: formatMoneyDisplay(summary.days61To90, scale, currency),
          tone: "warning",
        },
        {
          id: "aging-90-plus",
          label: "90+ Days",
          value: formatMoneyDisplay(summary.days90Plus, scale, currency),
          tone: "danger",
        },
      ]}
    />
  );
}

export default function AdminReportsPage() {
  const { hasPermission } = useAuth();
  const { t } = useI18n();
  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const quantityScale = useTenantQuantityScale();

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
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load product categories."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load expense categories."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load sales summary report."));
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
        throw new Error(
          extractApiErrorMessage(error, "Failed to load inventory valuation report."),
        );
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
        throw new Error(extractApiErrorMessage(error, "Failed to load AR aging report."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load AP aging report."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load expenses report."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load loyalty report."));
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

  const branches = branchesQuery.data ?? [];

  function handleTabKeyDown(index: number, key: string): void {
    if (key === "ArrowRight") {
      const next = REPORT_TABS[(index + 1) % REPORT_TABS.length];
      if (next) setActiveTab(next.id);
    } else if (key === "ArrowLeft") {
      const prev = REPORT_TABS[(index - 1 + REPORT_TABS.length) % REPORT_TABS.length];
      if (prev) setActiveTab(prev.id);
    }
  }

  const showDateRange =
    activeTab === "sales" || activeTab === "expenses" || activeTab === "loyalty";
  const showAsOfDate = activeTab === "ar" || activeTab === "ap";
  const showBranch = activeTab !== "loyalty";

  const paymentMethodMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.paymentsByMethod.map((pm) => pm.totalAmount))
    : toDecimal("0");
  const topProductMax = salesQuery.data
    ? findMaxDecimal(salesQuery.data.topProducts.map((tp) => tp.netSalesAmount))
    : toDecimal("0");

  return (
    <div className="space-y-4">
      <PageHeader compact title={t.pages.reports.title} subtitle={t.pages.reports.subtitle} />

      {/* Unified Tab + Filter Workspace Control Bar */}
      <Card variant="surface">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div role="tablist" aria-label="Business report views" className="erp-tablist">
            {REPORT_TABS.map((tab, idx) => (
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
            <div role="group" aria-label="Quick report range" className="flex items-center gap-1.5">
              {(["7D", "MTD", "30D"] as const).map((preset) => (
                <button
                  key={preset}
                  type="button"
                  aria-pressed={rangePreset === preset}
                  onClick={() => applyQuickRange(preset)}
                  className="erp-chip"
                >
                  {preset}
                </button>
              ))}
            </div>
          ) : null}
        </div>

        <CardContent className="flex flex-wrap items-end gap-3 pt-3">
          {showBranch ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-shared-branch" className="text-[11px]">
                Branch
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
                <option value="">All branches</option>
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
                  From date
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
                  To date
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
                As-of date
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
                  Product Category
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
                  <option value="">All categories</option>
                  {(productCategoriesQuery.data ?? []).map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="flex min-w-0 flex-col gap-1">
                <Label htmlFor="rep-inv-search" className="text-[11px]">
                  Search SKU / Name
                </Label>
                <SearchInput
                  id="rep-inv-search"
                  placeholder="SKU or item"
                  value={invSearch}
                  onChange={(e) => {
                    setInvSearch(e.target.value);
                    setInvPage(1);
                  }}
                  onClear={() => {
                    setInvSearch("");
                    setInvPage(1);
                  }}
                  clearLabel="Clear inventory report search"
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
                <span>Low stock only</span>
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
              <span>Include migrated historical invoices</span>
            </label>
          ) : null}

          {activeTab === "expenses" ? (
            <div className="flex min-w-0 flex-col gap-1">
              <Label htmlFor="rep-exp-cat" className="text-[11px]">
                Category
              </Label>
              <Select
                id="rep-exp-cat"
                className="w-48"
                value={expCategoryId}
                onChange={(e) => setExpCategoryId(e.target.value)}
              >
                <option value="">All categories</option>
                {(expenseCategoriesQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* SALES & MARGIN TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-sales"
        hidden={activeTab !== "sales"}
        className="space-y-4"
      >
        {salesQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Sales report error</AlertTitle>
            <AlertDescription>{salesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {salesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel="Sales and margin summary"
              items={[
                {
                  id: "rep-net-sales",
                  label: "Net Sales Total",
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netSalesTotal,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: `${salesQuery.data.summary.invoiceCount} finalized, ${salesQuery.data.summary.returnCount} returns`,
                  tone: "accent",
                },
                {
                  id: "rep-net-revenue",
                  label: "Net Revenue (Ex-Tax)",
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netRevenueExTax,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: `Discounts: ${formatMoneyDisplay(salesQuery.data.summary.discountTotal, salesQuery.data.currencyScale, salesQuery.data.currency)}`,
                },
                {
                  id: "rep-net-cogs",
                  label: "Net COGS (WAC)",
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.netCogs,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: `Returned COGS: ${formatMoneyDisplay(salesQuery.data.summary.returnedCogs, salesQuery.data.currencyScale, salesQuery.data.currency)}`,
                },
                {
                  id: "rep-gross-profit",
                  label: "Gross Profit",
                  value: formatMoneyDisplay(
                    salesQuery.data.summary.grossProfit,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  ),
                  detail: `Margin: ${salesQuery.data.summary.grossMarginPercent}%`,
                  tone: "success",
                },
              ]}
            />

            {salesQuery.data.historicalMigrated.invoiceCount > 0 ? (
              <Alert>
                <AlertTitle>Historical Migrated Invoices Included Separately</AlertTitle>
                <AlertDescription>
                  {salesQuery.data.historicalMigrated.invoiceCount} migrated historical paper
                  invoice(s) totaling{" "}
                  {formatMoneyDisplay(
                    salesQuery.data.historicalMigrated.grandTotal,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  )}{" "}
                  (outstanding:{" "}
                  {formatMoneyDisplay(
                    salesQuery.data.historicalMigrated.outstandingAmount,
                    salesQuery.data.currencyScale,
                    salesQuery.data.currency,
                  )}
                  ) are excluded from live margin metrics.
                </AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-4 lg:grid-cols-2">
              <Card variant="worklist">
                <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                  <CardTitle id="sales-payments-heading" className="text-sm sm:text-base">
                    Payments by Method
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-payments-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>Method</th>
                          <th className="text-right">Count</th>
                          <th className="text-right">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.paymentsByMethod.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              No customer payments in selected period.
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.paymentsByMethod.map((pm) => {
                            const widthPct = computeBarPercent(pm.totalAmount, paymentMethodMax);
                            return (
                              <tr key={pm.paymentMethod}>
                                <td>
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {pm.paymentMethod}
                                  </div>
                                  <div className="mt-1 h-1 w-full max-w-[10rem] overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                                    <div
                                      style={{ width: `${widthPct}%` }}
                                      className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-teal)]"
                                    />
                                  </div>
                                </td>
                                <td className="text-right whitespace-nowrap tabular-nums">
                                  {pm.count}
                                </td>
                                <td className="text-right font-mono font-medium whitespace-nowrap tabular-nums">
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
                <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                  <CardTitle id="sales-top-products-heading" className="text-sm sm:text-base">
                    Top Products
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="sales-top-products-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>SKU</th>
                          <th>Product</th>
                          <th className="text-right">Net Qty</th>
                          <th className="text-right">Net Sales</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.topProducts.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              No product sales in selected period.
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
                                <td className="text-right font-mono whitespace-nowrap tabular-nums">
                                  {formatQuantityDisplay(tp.netBaseQuantity, quantityScale)}
                                </td>
                                <td className="text-right font-mono font-medium whitespace-nowrap tabular-nums">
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
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle id="sales-daily-heading" className="text-sm sm:text-base">
                  Daily Sales Trend
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="sales-daily-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>Date</th>
                        <th className="text-right">Invoices</th>
                        <th className="text-right">Gross Sales</th>
                        <th className="text-right">Returns</th>
                        <th className="text-right">Net Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesQuery.data.dailySeries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            No daily activity in selected date range.
                          </td>
                        </tr>
                      ) : (
                        salesQuery.data.dailySeries.map((day) => (
                          <tr key={day.date}>
                            <td className="font-mono text-xs font-medium whitespace-nowrap">
                              {day.date}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {day.invoiceCount}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.salesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap text-[var(--text-secondary)] tabular-nums">
                              {formatMoneyDisplay(
                                day.returnsTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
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
            <AlertTitle>Inventory report error</AlertTitle>
            <AlertDescription>{inventoryQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {inventoryQuery.data ? (
          <>
            <MetricStrip
              ariaLabel="Inventory valuation summary"
              items={[
                {
                  id: "rep-inv-skus",
                  label: "Total Stock Rows",
                  value: String(inventoryQuery.data.summary.totalSkus),
                },
                {
                  id: "rep-inv-qty",
                  label: "Total On-Hand Qty",
                  value: formatQuantityDisplay(
                    inventoryQuery.data.summary.totalQuantityOnHand,
                    quantityScale,
                  ),
                },
                {
                  id: "rep-inv-val",
                  label: "Total WAC Stock Value",
                  value: formatMoneyDisplay(
                    inventoryQuery.data.summary.totalInventoryValue,
                    inventoryQuery.data.currencyScale,
                    inventoryQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-inv-low",
                  label: "Low-Stock Alerts",
                  value: String(inventoryQuery.data.summary.lowStockCount),
                  tone: inventoryQuery.data.summary.lowStockCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle id="rep-inv-table-heading" className="text-sm sm:text-base">
                  Stock Valuation Breakdown
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-inv-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>Branch</th>
                        <th>SKU</th>
                        <th>Product</th>
                        <th className="text-right">On Hand</th>
                        <th className="text-right">Available</th>
                        <th className="text-right">WAC</th>
                        <th className="text-right">Stock Value</th>
                        <th className="text-right">Reorder</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryQuery.data.data.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            No inventory items match the selected filter.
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
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatQuantityDisplay(
                                row.quantityOnHand,
                                quantityScale,
                                row.baseUnitCode,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatQuantityDisplay(row.availableQuantity, quantityScale)}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.averageCost,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.stockValue,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {row.isLowStock ? (
                                <StatusBadge
                                  status="LOW_STOCK"
                                  label={`LOW (<= ${formatQuantityDisplay(row.reorderLevel, quantityScale)})`}
                                  tone="warning"
                                />
                              ) : (
                                <span className="text-xs text-[var(--text-secondary)]">
                                  {formatQuantityDisplay(row.reorderLevel, quantityScale)}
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
                      Page {inventoryQuery.data.meta.page} of {inventoryQuery.data.meta.totalPages}
                    </span>
                    <div className="flex gap-2">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage <= 1}
                        onClick={() => setInvPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={invPage >= inventoryQuery.data.meta.totalPages}
                        onClick={() => setInvPage((p) => p + 1)}
                      >
                        Next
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
            <AlertTitle>AR aging error</AlertTitle>
            <AlertDescription>{arQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {arQuery.data ? (
          <>
            <AgingSummaryCards
              summary={arQuery.data.summary}
              currency={arQuery.data.currency}
              scale={arQuery.data.currencyScale}
            />
            <Card variant="worklist">
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle id="rep-ar-table-heading" className="text-sm sm:text-base">
                  Customer Receivable Aging
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ar-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th className="text-right">Open Inv</th>
                        <th className="text-right">Current</th>
                        <th className="text-right">1–30d</th>
                        <th className="text-right">31–60d</th>
                        <th className="text-right">61–90d</th>
                        <th className="text-right">90+d</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arQuery.data.customers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            No open customer receivables as of {arQuery.data.asOfDate}.
                          </td>
                        </tr>
                      ) : (
                        arQuery.data.customers.map((c) => (
                          <tr key={c.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{c.customerCode}</span> —{" "}
                              {c.customerName}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {c.openInvoiceCount}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.current,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days1To30,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days31To60,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days61To90,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days90Plus,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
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
            <AlertTitle>AP aging error</AlertTitle>
            <AlertDescription>{apQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {apQuery.data ? (
          <>
            <AgingSummaryCards
              summary={apQuery.data.summary}
              currency={apQuery.data.currency}
              scale={apQuery.data.currencyScale}
            />
            <Card variant="worklist">
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle id="rep-ap-table-heading" className="text-sm sm:text-base">
                  Supplier Payable Aging
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-ap-table-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>Supplier</th>
                        <th className="text-right">Terms</th>
                        <th className="text-right">Open POs</th>
                        <th className="text-right">Current</th>
                        <th className="text-right">1–30d</th>
                        <th className="text-right">31–60d</th>
                        <th className="text-right">61–90d</th>
                        <th className="text-right">90+d</th>
                        <th className="text-right">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apQuery.data.suppliers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            No open supplier payables as of {apQuery.data.asOfDate}.
                          </td>
                        </tr>
                      ) : (
                        apQuery.data.suppliers.map((s) => (
                          <tr key={s.supplierId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{s.supplierCode}</span> —{" "}
                              {s.supplierName}
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {s.paymentTermsDays}d
                            </td>
                            <td className="text-right whitespace-nowrap tabular-nums">
                              {s.openPurchaseCount}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.current,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days1To30,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days31To60,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days61To90,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days90Plus,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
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
            <AlertTitle>Expenses report error</AlertTitle>
            <AlertDescription>{expensesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {expensesQuery.data ? (
          <>
            <MetricStrip
              ariaLabel="Expenses report summary"
              items={[
                {
                  id: "rep-exp-posted",
                  label: "Posted Expenses",
                  value: String(expensesQuery.data.summary.postedCount),
                  tone: "success",
                },
                {
                  id: "rep-exp-total",
                  label: "Total Operating Spend",
                  value: formatMoneyDisplay(
                    expensesQuery.data.summary.totalAmount,
                    expensesQuery.data.currencyScale,
                    expensesQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-exp-voided-count",
                  label: "Voided Entries",
                  value: String(expensesQuery.data.summary.voidedCount),
                },
                {
                  id: "rep-exp-voided-total",
                  label: "Voided Amount (Excluded)",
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
                <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                  <CardTitle id="rep-exp-cat-heading" className="text-sm sm:text-base">
                    By Category
                  </CardTitle>
                </CardHeader>
                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId="rep-exp-cat-heading" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th>Category</th>
                          <th className="text-right">Count</th>
                          <th className="text-right">Total</th>
                          <th className="text-right">Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expensesQuery.data.byCategory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-[var(--text-muted)]"
                            >
                              No posted expenses in period.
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
                                <td className="text-right whitespace-nowrap tabular-nums">
                                  {c.expenseCount}
                                </td>
                                <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
                                  {formatMoneyDisplay(
                                    c.totalAmount,
                                    expensesQuery.data.currencyScale,
                                    expensesQuery.data.currency,
                                  )}
                                </td>
                                <td className="text-right font-mono whitespace-nowrap tabular-nums">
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
                  <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                    <CardTitle id="rep-exp-branch-heading" className="text-sm sm:text-base">
                      By Branch
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-branch-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>Branch</th>
                            <th className="text-right">Count</th>
                            <th className="text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byBranch.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                No branch expenses in period.
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byBranch.map((b) => (
                              <tr key={b.branchId}>
                                <td className="font-medium text-[var(--text-primary)]">
                                  <span className="font-mono text-xs">{b.branchCode}</span> —{" "}
                                  {b.branchName}
                                </td>
                                <td className="text-right whitespace-nowrap tabular-nums">
                                  {b.expenseCount}
                                </td>
                                <td className="text-right font-mono font-medium whitespace-nowrap tabular-nums">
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
                  <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                    <CardTitle id="rep-exp-month-heading" className="text-sm sm:text-base">
                      Monthly Spend
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <ResponsiveTableWrapper headingId="rep-exp-month-heading" flush>
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th>Month</th>
                            <th className="text-right">Count</th>
                            <th className="text-right">Total</th>
                          </tr>
                        </thead>
                        <tbody>
                          {expensesQuery.data.byMonth.length === 0 ? (
                            <tr>
                              <td
                                colSpan={3}
                                className="px-3 py-4 text-center text-[var(--text-muted)]"
                              >
                                No monthly spend breakdown.
                              </td>
                            </tr>
                          ) : (
                            expensesQuery.data.byMonth.map((m) => (
                              <tr key={m.month}>
                                <td className="font-mono text-xs font-medium whitespace-nowrap">
                                  {m.month}
                                </td>
                                <td className="text-right whitespace-nowrap tabular-nums">
                                  {m.expenseCount}
                                </td>
                                <td className="text-right font-mono font-medium whitespace-nowrap tabular-nums">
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
            <AlertTitle>Loyalty report error</AlertTitle>
            <AlertDescription>{loyaltyQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {loyaltyQuery.data ? (
          <>
            <MetricStrip
              ariaLabel="Loyalty liability summary"
              items={[
                {
                  id: "rep-loy-accounts",
                  label: "Loyalty Accounts",
                  value: String(loyaltyQuery.data.summary.totalAccounts),
                  detail: loyaltyQuery.data.activeProgram
                    ? `Program: ${loyaltyQuery.data.activeProgram.name}`
                    : "No active loyalty program",
                },
                {
                  id: "rep-loy-pos-pts",
                  label: "Outstanding Positive Pts",
                  value: loyaltyQuery.data.summary.totalPositivePoints,
                  detail: `Negative debt pts: ${loyaltyQuery.data.summary.totalNegativePoints}`,
                },
                {
                  id: "rep-loy-liability",
                  label: "Estimated Point Liability",
                  value: formatMoneyDisplay(
                    loyaltyQuery.data.summary.estimatedNetLiabilityAmount,
                    loyaltyQuery.data.currencyScale,
                    loyaltyQuery.data.currency,
                  ),
                  tone: "accent",
                },
                {
                  id: "rep-loy-expiring",
                  label: "Expiring Soon Lots",
                  value: `${loyaltyQuery.data.summary.expiringSoonLotCount} (${loyaltyQuery.data.summary.expiringSoonPoints} pts)`,
                  detail: `Earned: ${loyaltyQuery.data.summary.earnedInPeriod} / Redeemed: ${loyaltyQuery.data.summary.redeemedInPeriod}`,
                  tone: loyaltyQuery.data.summary.expiringSoonLotCount > 0 ? "warning" : "neutral",
                },
              ]}
            />

            <Card variant="worklist">
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle id="rep-loy-top-heading" className="text-sm sm:text-base">
                  Top Loyalty Balances
                </CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="rep-loy-top-heading" flush stickyHeader>
                  <table className="responsive-table dashboard-compact-table">
                    <thead>
                      <tr>
                        <th>Customer</th>
                        <th className="text-right">Current Balance</th>
                        <th className="text-right">Lifetime Earned</th>
                        <th className="text-right">Lifetime Redeemed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loyaltyQuery.data.topAccounts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-[var(--text-muted)]"
                          >
                            No customer loyalty accounts found.
                          </td>
                        </tr>
                      ) : (
                        loyaltyQuery.data.topAccounts.map((acc) => (
                          <tr key={acc.customerId}>
                            <td className="font-medium text-[var(--text-primary)]">
                              <span className="font-mono text-xs">{acc.customerCode}</span> —{" "}
                              {acc.customerName}
                            </td>
                            <td className="text-right font-mono font-semibold whitespace-nowrap tabular-nums">
                              {acc.currentBalance} pts
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
                              {acc.lifetimeEarned}
                            </td>
                            <td className="text-right font-mono whitespace-nowrap tabular-nums">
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
