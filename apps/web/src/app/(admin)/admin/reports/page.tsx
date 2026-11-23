"use client";

import type { components } from "@retail-erp/api-client";
import { useQuery } from "@tanstack/react-query";
import { useState } from "react";
import { PageHeader } from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatQuantityDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type AgingBucketsDto = components["schemas"]["AgingBucketsDto"];
type ReportTabId = "sales" | "inventory" | "ar" | "ap" | "expenses" | "loyalty";

const REPORT_TABS: ReadonlyArray<{ readonly id: ReportTabId; readonly label: string }> = [
  { id: "sales", label: "Sales & Margin" },
  { id: "inventory", label: "Inventory Valuation" },
  { id: "ar", label: "AR Aging" },
  { id: "ap", label: "AP Aging" },
  { id: "expenses", label: "Expenses" },
  { id: "loyalty", label: "Loyalty" },
];

function defaultMonthRange(): { readonly from: string; readonly to: string } {
  const now = new Date();
  const y = now.getFullYear();
  const m = String(now.getMonth() + 1).padStart(2, "0");
  const d = String(now.getDate()).padStart(2, "0");
  return { from: `${y}-${m}-01`, to: `${y}-${m}-${d}` };
}

function KpiTile({
  label,
  value,
  hint,
}: {
  readonly label: string;
  readonly value: string;
  readonly hint?: string;
}) {
  return (
    <div className="rounded-md border border-slate-200 bg-slate-50 p-3 dark:border-slate-700 dark:bg-slate-800/60">
      <p className="text-xs uppercase text-slate-500 dark:text-slate-400">{label}</p>
      <p className="tabular-nums mt-1 text-lg font-semibold text-slate-900 dark:text-slate-50">
        {value}
      </p>
      {hint ? (
        <p className="tabular-nums mt-0.5 text-xs text-slate-500 dark:text-slate-400">{hint}</p>
      ) : null}
    </div>
  );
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
  const items: ReadonlyArray<{ readonly label: string; readonly value: string }> = [
    {
      label: "Total Outstanding",
      value: formatMoneyDisplay(summary.totalOutstanding, scale, currency),
    },
    { label: "Current", value: formatMoneyDisplay(summary.current, scale, currency) },
    { label: "1–30 Days", value: formatMoneyDisplay(summary.days1To30, scale, currency) },
    { label: "31–60 Days", value: formatMoneyDisplay(summary.days31To60, scale, currency) },
    { label: "61–90 Days", value: formatMoneyDisplay(summary.days61To90, scale, currency) },
    { label: "90+ Days", value: formatMoneyDisplay(summary.days90Plus, scale, currency) },
  ];

  return (
    <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
      {items.map((item) => (
        <KpiTile key={item.label} label={item.label} value={item.value} />
      ))}
    </div>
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
  const [branchId, setBranchId] = useState("");
  const [fromDate, setFromDate] = useState(defaultRange.from);
  const [toDate, setToDate] = useState(defaultRange.to);
  const [asOfDate, setAsOfDate] = useState(defaultRange.to);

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
      <div className="space-y-4">
        <h1 className="text-2xl font-semibold tracking-tight text-slate-900 dark:text-slate-50">
          {t.pages.reports.title}
        </h1>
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

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.finance}
        title={t.pages.reports.title}
        subtitle={t.pages.reports.subtitle}
      />

      <div
        role="tablist"
        aria-label="Business report views"
        className="flex flex-wrap gap-4 border-b border-slate-200 dark:border-slate-700"
      >
        {REPORT_TABS.map((tab, idx) => (
          <button
            key={tab.id}
            type="button"
            role="tab"
            id={`tab-report-${tab.id}`}
            aria-selected={activeTab === tab.id}
            className={`relative pb-2.5 text-sm font-medium ${
              activeTab === tab.id
                ? "border-b-2 border-slate-900 text-slate-900 dark:border-sky-400 dark:text-sky-300"
                : "text-slate-600 hover:text-slate-900 dark:text-slate-400 dark:hover:text-slate-100"
            }`}
            onClick={() => setActiveTab(tab.id)}
            onKeyDown={(e) => handleTabKeyDown(idx, e.key)}
          >
            {tab.label}
          </button>
        ))}
      </div>

      {/* SALES & MARGIN TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-sales"
        hidden={activeTab !== "sales"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Sales &amp; Margin Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="rep-sales-branch">Branch</Label>
              <select
                id="rep-sales-branch"
                className={SELECT_FIELD_CLASSNAME}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-sales-from">From date</Label>
              <Input
                id="rep-sales-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-sales-to">To date</Label>
              <Input
                id="rep-sales-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {salesQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Sales report error</AlertTitle>
            <AlertDescription>{salesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {salesQuery.data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiTile
                label="Net Sales Total"
                value={formatMoneyDisplay(
                  salesQuery.data.summary.netSalesTotal,
                  salesQuery.data.currencyScale,
                  salesQuery.data.currency,
                )}
                hint={`${salesQuery.data.summary.invoiceCount} finalized, ${salesQuery.data.summary.returnCount} returns`}
              />
              <KpiTile
                label="Net Revenue (Ex-Tax)"
                value={formatMoneyDisplay(
                  salesQuery.data.summary.netRevenueExTax,
                  salesQuery.data.currencyScale,
                  salesQuery.data.currency,
                )}
                hint={`Discounts: ${formatMoneyDisplay(salesQuery.data.summary.discountTotal, salesQuery.data.currencyScale, salesQuery.data.currency)}`}
              />
              <KpiTile
                label="Net COGS (WAC)"
                value={formatMoneyDisplay(
                  salesQuery.data.summary.netCogs,
                  salesQuery.data.currencyScale,
                  salesQuery.data.currency,
                )}
                hint={`Returned COGS: ${formatMoneyDisplay(salesQuery.data.summary.returnedCogs, salesQuery.data.currencyScale, salesQuery.data.currency)}`}
              />
              <KpiTile
                label="Gross Profit"
                value={formatMoneyDisplay(
                  salesQuery.data.summary.grossProfit,
                  salesQuery.data.currencyScale,
                  salesQuery.data.currency,
                )}
                hint={`Margin: ${salesQuery.data.summary.grossMarginPercent}%`}
              />
            </div>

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

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle id="sales-payments-heading">Payments by Method</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveTableWrapper headingId="sales-payments-heading">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          <th className="px-3 py-2">Method</th>
                          <th className="px-3 py-2">Count</th>
                          <th className="px-3 py-2">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.paymentsByMethod.length === 0 ? (
                          <tr>
                            <td
                              colSpan={3}
                              className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                            >
                              No customer payments in selected period.
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.paymentsByMethod.map((pm) => (
                            <tr
                              key={pm.paymentMethod}
                              className="border-b border-slate-100 dark:border-slate-800"
                            >
                              <td className="px-3 py-2 font-medium whitespace-nowrap">
                                {pm.paymentMethod}
                              </td>
                              <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                                {pm.count}
                              </td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                                {formatMoneyDisplay(
                                  pm.totalAmount,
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

              <Card>
                <CardHeader>
                  <CardTitle id="sales-top-products-heading">Top Products</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveTableWrapper headingId="sales-top-products-heading">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          <th className="px-3 py-2">SKU</th>
                          <th className="px-3 py-2">Product</th>
                          <th className="px-3 py-2">Net Qty</th>
                          <th className="px-3 py-2">Net Sales</th>
                        </tr>
                      </thead>
                      <tbody>
                        {salesQuery.data.topProducts.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                            >
                              No product sales in selected period.
                            </td>
                          </tr>
                        ) : (
                          salesQuery.data.topProducts.map((tp) => (
                            <tr
                              key={tp.productId}
                              className="border-b border-slate-100 dark:border-slate-800"
                            >
                              <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                                {tp.sku}
                              </td>
                              <td className="px-3 py-2">{tp.productName}</td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                                {formatQuantityDisplay(tp.netBaseQuantity, quantityScale)}
                              </td>
                              <td className="px-3 py-2 font-mono font-medium whitespace-nowrap tabular-nums">
                                {formatMoneyDisplay(
                                  tp.netSalesAmount,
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
            </div>

            <Card>
              <CardHeader>
                <CardTitle id="sales-daily-heading">Daily Sales Trend</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveTableWrapper headingId="sales-daily-heading">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="px-3 py-2">Date</th>
                        <th className="px-3 py-2">Invoices</th>
                        <th className="px-3 py-2">Gross Sales</th>
                        <th className="px-3 py-2">Returns</th>
                        <th className="px-3 py-2">Net Sales</th>
                      </tr>
                    </thead>
                    <tbody>
                      {salesQuery.data.dailySeries.length === 0 ? (
                        <tr>
                          <td
                            colSpan={5}
                            className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            No daily activity in selected date range.
                          </td>
                        </tr>
                      ) : (
                        salesQuery.data.dailySeries.map((day) => (
                          <tr
                            key={day.date}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-medium whitespace-nowrap">{day.date}</td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {day.invoiceCount}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.salesTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                day.returnsTotal,
                                salesQuery.data.currencyScale,
                                salesQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono font-medium whitespace-nowrap tabular-nums">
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
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading sales summary...</p>
        ) : null}
      </div>

      {/* INVENTORY VALUATION TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-inventory"
        hidden={activeTab !== "inventory"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Inventory Valuation Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="rep-inv-branch">Branch</Label>
              <select
                id="rep-inv-branch"
                className={SELECT_FIELD_CLASSNAME}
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
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-inv-category">Product Category</Label>
              <select
                id="rep-inv-category"
                className={SELECT_FIELD_CLASSNAME}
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
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-inv-search">Search SKU / Name</Label>
              <Input
                id="rep-inv-search"
                placeholder="SKU or item"
                value={invSearch}
                onChange={(e) => {
                  setInvSearch(e.target.value);
                  setInvPage(1);
                }}
              />
            </div>
            <div className="flex items-end pb-2">
              <label htmlFor="rep-inv-low" className="flex items-center gap-2 text-sm">
                <input
                  id="rep-inv-low"
                  type="checkbox"
                  checked={invLowStockOnly}
                  onChange={(e) => {
                    setInvLowStockOnly(e.target.checked);
                    setInvPage(1);
                  }}
                />
                Low stock only
              </label>
            </div>
          </CardContent>
        </Card>

        {inventoryQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Inventory report error</AlertTitle>
            <AlertDescription>{inventoryQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {inventoryQuery.data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiTile
                label="Total Stock Rows"
                value={String(inventoryQuery.data.summary.totalSkus)}
              />
              <KpiTile
                label="Total On-Hand Qty"
                value={formatQuantityDisplay(
                  inventoryQuery.data.summary.totalQuantityOnHand,
                  quantityScale,
                )}
              />
              <KpiTile
                label="Total WAC Stock Value"
                value={formatMoneyDisplay(
                  inventoryQuery.data.summary.totalInventoryValue,
                  inventoryQuery.data.currencyScale,
                  inventoryQuery.data.currency,
                )}
              />
              <KpiTile
                label="Low-Stock Alerts"
                value={String(inventoryQuery.data.summary.lowStockCount)}
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle id="rep-inv-table-heading">Stock Valuation Breakdown</CardTitle>
              </CardHeader>
              <CardContent className="space-y-4">
                <ResponsiveTableWrapper headingId="rep-inv-table-heading">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="px-3 py-2">Branch</th>
                        <th className="px-3 py-2">SKU</th>
                        <th className="px-3 py-2">Product</th>
                        <th className="px-3 py-2">On Hand</th>
                        <th className="px-3 py-2">Available</th>
                        <th className="px-3 py-2">WAC</th>
                        <th className="px-3 py-2">Stock Value</th>
                        <th className="px-3 py-2">Reorder</th>
                      </tr>
                    </thead>
                    <tbody>
                      {inventoryQuery.data.data.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            No inventory items match the selected filter.
                          </td>
                        </tr>
                      ) : (
                        inventoryQuery.data.data.map((row) => (
                          <tr
                            key={`${row.branchId}-${row.productId}`}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                              {row.branchCode}
                            </td>
                            <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                              {row.sku}
                            </td>
                            <td className="px-3 py-2">
                              <div>{row.productName}</div>
                              {row.categoryName ? (
                                <p className="text-xs text-slate-500 dark:text-slate-400">
                                  {row.categoryName}
                                </p>
                              ) : null}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatQuantityDisplay(
                                row.quantityOnHand,
                                quantityScale,
                                row.baseUnitCode,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatQuantityDisplay(row.availableQuantity, quantityScale)}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.averageCost,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono font-medium whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                row.stockValue,
                                inventoryQuery.data.currencyScale,
                                inventoryQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              <span
                                className={
                                  row.isLowStock
                                    ? "rounded bg-amber-100 px-2 py-0.5 text-xs font-medium text-amber-800 dark:bg-amber-950/60 dark:text-amber-200"
                                    : "text-xs text-slate-600 dark:text-slate-300"
                                }
                              >
                                {row.isLowStock
                                  ? `LOW (<= ${formatQuantityDisplay(row.reorderLevel, quantityScale)})`
                                  : formatQuantityDisplay(row.reorderLevel, quantityScale)}
                              </span>
                            </td>
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {inventoryQuery.data.meta.totalPages > 1 ? (
                  <div className="flex items-center justify-between text-xs text-slate-600 dark:text-slate-300">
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
          <p className="text-sm text-slate-500 dark:text-slate-400">
            Loading inventory valuation...
          </p>
        ) : null}
      </div>

      {/* AR AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ar"
        hidden={activeTab !== "ar"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Accounts Receivable Aging Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-3">
            <div className="space-y-1.5">
              <Label htmlFor="rep-ar-branch">Branch</Label>
              <select
                id="rep-ar-branch"
                className={SELECT_FIELD_CLASSNAME}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-ar-asof">As-of date</Label>
              <Input
                id="rep-ar-asof"
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </div>
            <div className="flex items-end pb-2">
              <label htmlFor="rep-ar-hist" className="flex items-center gap-2 text-sm">
                <input
                  id="rep-ar-hist"
                  type="checkbox"
                  checked={includeHistoricalAr}
                  onChange={(e) => setIncludeHistoricalAr(e.target.checked)}
                />
                Include migrated historical invoices
              </label>
            </div>
          </CardContent>
        </Card>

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
            <Card>
              <CardHeader>
                <CardTitle id="rep-ar-table-heading">Customer Receivable Aging</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveTableWrapper headingId="rep-ar-table-heading">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="px-3 py-2">Customer</th>
                        <th className="px-3 py-2">Open Inv</th>
                        <th className="px-3 py-2">Current</th>
                        <th className="px-3 py-2">1–30d</th>
                        <th className="px-3 py-2">31–60d</th>
                        <th className="px-3 py-2">61–90d</th>
                        <th className="px-3 py-2">90+d</th>
                        <th className="px-3 py-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {arQuery.data.customers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={8}
                            className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            No open customer receivables as of {arQuery.data.asOfDate}.
                          </td>
                        </tr>
                      ) : (
                        arQuery.data.customers.map((c) => (
                          <tr
                            key={c.customerId}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-medium">
                              {c.customerCode} — {c.customerName}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {c.openInvoiceCount}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.current,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days1To30,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days31To60,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days61To90,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                c.days90Plus,
                                arQuery.data.currencyScale,
                                arQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap tabular-nums">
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
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading AR aging...</p>
        ) : null}
      </div>

      {/* AP AGING TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-ap"
        hidden={activeTab !== "ap"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Accounts Payable Aging Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rep-ap-branch">Branch</Label>
              <select
                id="rep-ap-branch"
                className={SELECT_FIELD_CLASSNAME}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-ap-asof">As-of date</Label>
              <Input
                id="rep-ap-asof"
                type="date"
                value={asOfDate}
                onChange={(e) => setAsOfDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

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
            <Card>
              <CardHeader>
                <CardTitle id="rep-ap-table-heading">Supplier Payable Aging</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveTableWrapper headingId="rep-ap-table-heading">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="px-3 py-2">Supplier</th>
                        <th className="px-3 py-2">Terms</th>
                        <th className="px-3 py-2">Open POs</th>
                        <th className="px-3 py-2">Current</th>
                        <th className="px-3 py-2">1–30d</th>
                        <th className="px-3 py-2">31–60d</th>
                        <th className="px-3 py-2">61–90d</th>
                        <th className="px-3 py-2">90+d</th>
                        <th className="px-3 py-2">Total</th>
                      </tr>
                    </thead>
                    <tbody>
                      {apQuery.data.suppliers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={9}
                            className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            No open supplier payables as of {apQuery.data.asOfDate}.
                          </td>
                        </tr>
                      ) : (
                        apQuery.data.suppliers.map((s) => (
                          <tr
                            key={s.supplierId}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-medium">
                              {s.supplierCode} — {s.supplierName}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {s.paymentTermsDays}d
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {s.openPurchaseCount}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.current,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days1To30,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days31To60,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days61To90,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                s.days90Plus,
                                apQuery.data.currencyScale,
                                apQuery.data.currency,
                              )}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap tabular-nums">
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
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading AP aging...</p>
        ) : null}
      </div>

      {/* EXPENSES REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-expenses"
        hidden={activeTab !== "expenses"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Expenses Report Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-4">
            <div className="space-y-1.5">
              <Label htmlFor="rep-exp-branch">Branch</Label>
              <select
                id="rep-exp-branch"
                className={SELECT_FIELD_CLASSNAME}
                value={branchId}
                onChange={(e) => setBranchId(e.target.value)}
              >
                <option value="">All branches</option>
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-exp-cat">Category</Label>
              <select
                id="rep-exp-cat"
                className={SELECT_FIELD_CLASSNAME}
                value={expCategoryId}
                onChange={(e) => setExpCategoryId(e.target.value)}
              >
                <option value="">All categories</option>
                {(expenseCategoriesQuery.data ?? []).map((c) => (
                  <option key={c.id} value={c.id}>
                    {c.name}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-exp-from">From date</Label>
              <Input
                id="rep-exp-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-exp-to">To date</Label>
              <Input
                id="rep-exp-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {expensesQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Expenses report error</AlertTitle>
            <AlertDescription>{expensesQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {expensesQuery.data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiTile
                label="Posted Expenses"
                value={String(expensesQuery.data.summary.postedCount)}
              />
              <KpiTile
                label="Total Operating Spend"
                value={formatMoneyDisplay(
                  expensesQuery.data.summary.totalAmount,
                  expensesQuery.data.currencyScale,
                  expensesQuery.data.currency,
                )}
              />
              <KpiTile
                label="Voided Entries"
                value={String(expensesQuery.data.summary.voidedCount)}
              />
              <KpiTile
                label="Voided Amount (Excluded)"
                value={formatMoneyDisplay(
                  expensesQuery.data.summary.voidedTotal,
                  expensesQuery.data.currencyScale,
                  expensesQuery.data.currency,
                )}
              />
            </div>

            <div className="grid gap-6 lg:grid-cols-2">
              <Card>
                <CardHeader>
                  <CardTitle id="rep-exp-cat-heading">By Category</CardTitle>
                </CardHeader>
                <CardContent>
                  <ResponsiveTableWrapper headingId="rep-exp-cat-heading">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          <th className="px-3 py-2">Category</th>
                          <th className="px-3 py-2">Count</th>
                          <th className="px-3 py-2">Total</th>
                          <th className="px-3 py-2">Share</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expensesQuery.data.byCategory.length === 0 ? (
                          <tr>
                            <td
                              colSpan={4}
                              className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                            >
                              No posted expenses in period.
                            </td>
                          </tr>
                        ) : (
                          expensesQuery.data.byCategory.map((c) => (
                            <tr
                              key={c.categoryId}
                              className="border-b border-slate-100 dark:border-slate-800"
                            >
                              <td className="px-3 py-2 font-medium">{c.categoryName}</td>
                              <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                                {c.expenseCount}
                              </td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                                {formatMoneyDisplay(
                                  c.totalAmount,
                                  expensesQuery.data.currencyScale,
                                  expensesQuery.data.currency,
                                )}
                              </td>
                              <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                                {c.sharePercent}%
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card>
                <CardHeader>
                  <CardTitle id="rep-exp-branch-heading">By Branch &amp; Month</CardTitle>
                </CardHeader>
                <CardContent className="space-y-4">
                  <ResponsiveTableWrapper headingId="rep-exp-branch-heading">
                    <table className="w-full border-collapse text-left text-sm">
                      <thead>
                        <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                          <th className="px-3 py-2">Branch / Month</th>
                          <th className="px-3 py-2">Count</th>
                          <th className="px-3 py-2">Total</th>
                        </tr>
                      </thead>
                      <tbody>
                        {expensesQuery.data.byBranch.map((b) => (
                          <tr
                            key={b.branchId}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-medium">
                              {b.branchCode} — {b.branchName}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {b.expenseCount}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                b.totalAmount,
                                expensesQuery.data.currencyScale,
                                expensesQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))}
                        {expensesQuery.data.byMonth.map((m) => (
                          <tr
                            key={m.month}
                            className="border-b border-slate-100 bg-slate-50/70 dark:border-slate-800 dark:bg-slate-800/40"
                          >
                            <td className="px-3 py-2 font-mono text-xs whitespace-nowrap">
                              {m.month}
                            </td>
                            <td className="px-3 py-2 whitespace-nowrap tabular-nums">
                              {m.expenseCount}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {formatMoneyDisplay(
                                m.totalAmount,
                                expensesQuery.data.currencyScale,
                                expensesQuery.data.currency,
                              )}
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            </div>
          </>
        ) : expensesQuery.isLoading ? (
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading expenses report...</p>
        ) : null}
      </div>

      {/* LOYALTY REPORT TAB */}
      <div
        role="tabpanel"
        aria-labelledby="tab-report-loyalty"
        hidden={activeTab !== "loyalty"}
        className="space-y-6"
      >
        <Card>
          <CardHeader>
            <CardTitle>Loyalty Liability Filters</CardTitle>
          </CardHeader>
          <CardContent className="grid gap-4 md:grid-cols-2">
            <div className="space-y-1.5">
              <Label htmlFor="rep-loy-from">From date</Label>
              <Input
                id="rep-loy-from"
                type="date"
                value={fromDate}
                onChange={(e) => setFromDate(e.target.value)}
              />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="rep-loy-to">To date</Label>
              <Input
                id="rep-loy-to"
                type="date"
                value={toDate}
                onChange={(e) => setToDate(e.target.value)}
              />
            </div>
          </CardContent>
        </Card>

        {loyaltyQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Loyalty report error</AlertTitle>
            <AlertDescription>{loyaltyQuery.error.message}</AlertDescription>
          </Alert>
        ) : null}

        {loyaltyQuery.data ? (
          <>
            <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
              <KpiTile
                label="Loyalty Accounts"
                value={String(loyaltyQuery.data.summary.totalAccounts)}
                hint={
                  loyaltyQuery.data.activeProgram
                    ? `Program: ${loyaltyQuery.data.activeProgram.name}`
                    : "No active loyalty program"
                }
              />
              <KpiTile
                label="Outstanding Positive Pts"
                value={loyaltyQuery.data.summary.totalPositivePoints}
                hint={`Negative debt pts: ${loyaltyQuery.data.summary.totalNegativePoints}`}
              />
              <KpiTile
                label="Estimated Point Liability"
                value={formatMoneyDisplay(
                  loyaltyQuery.data.summary.estimatedNetLiabilityAmount,
                  loyaltyQuery.data.currencyScale,
                  loyaltyQuery.data.currency,
                )}
              />
              <KpiTile
                label="Expiring Soon Lots"
                value={`${loyaltyQuery.data.summary.expiringSoonLotCount} (${loyaltyQuery.data.summary.expiringSoonPoints} pts)`}
                hint={`Period earned: ${loyaltyQuery.data.summary.earnedInPeriod} / redeemed: ${loyaltyQuery.data.summary.redeemedInPeriod}`}
              />
            </div>

            <Card>
              <CardHeader>
                <CardTitle id="rep-loy-top-heading">Top Loyalty Balances</CardTitle>
              </CardHeader>
              <CardContent>
                <ResponsiveTableWrapper headingId="rep-loy-top-heading">
                  <table className="w-full border-collapse text-left text-sm">
                    <thead>
                      <tr className="border-b border-slate-200 text-xs uppercase text-slate-500 dark:border-slate-700 dark:text-slate-400">
                        <th className="px-3 py-2">Customer</th>
                        <th className="px-3 py-2">Current Balance</th>
                        <th className="px-3 py-2">Lifetime Earned</th>
                        <th className="px-3 py-2">Lifetime Redeemed</th>
                      </tr>
                    </thead>
                    <tbody>
                      {loyaltyQuery.data.topAccounts.length === 0 ? (
                        <tr>
                          <td
                            colSpan={4}
                            className="px-3 py-4 text-center text-slate-500 dark:text-slate-400"
                          >
                            No customer loyalty accounts found.
                          </td>
                        </tr>
                      ) : (
                        loyaltyQuery.data.topAccounts.map((acc) => (
                          <tr
                            key={acc.customerId}
                            className="border-b border-slate-100 dark:border-slate-800"
                          >
                            <td className="px-3 py-2 font-medium">
                              {acc.customerCode} — {acc.customerName}
                            </td>
                            <td className="px-3 py-2 font-mono font-semibold whitespace-nowrap tabular-nums">
                              {acc.currentBalance} pts
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
                              {acc.lifetimeEarned}
                            </td>
                            <td className="px-3 py-2 font-mono whitespace-nowrap tabular-nums">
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
          <p className="text-sm text-slate-500 dark:text-slate-400">Loading loyalty report...</p>
        ) : null}
      </div>
    </div>
  );
}
