"use client";

import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpRight,
  Boxes,
  DollarSign,
  Receipt,
  TrendingUp,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import { getVisibleDomainGroups, getVisibleModules } from "@/components/erp-shell/erp-navigation";
import {
  formatMoneyDisplay,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";

type DatePreset = "7D" | "30D" | "MTD";

function formatLocalIsoDate(date: Date): string {
  const y = date.getFullYear();
  const m = String(date.getMonth() + 1).padStart(2, "0");
  const d = String(date.getDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

function resolveDateRange(preset: DatePreset): {
  readonly fromDate: string;
  readonly toDate: string;
} {
  const now = new Date();
  const toDate = formatLocalIsoDate(now);
  if (preset === "7D") {
    const start = new Date(now);
    start.setDate(now.getDate() - 6);
    return { fromDate: formatLocalIsoDate(start), toDate };
  }
  if (preset === "MTD") {
    const start = new Date(now.getFullYear(), now.getMonth(), 1);
    return { fromDate: formatLocalIsoDate(start), toDate };
  }
  const start = new Date(now);
  start.setDate(now.getDate() - 29);
  return { fromDate: formatLocalIsoDate(start), toDate };
}

function toChartHeight(rawAmount: string, maxVal: number): number {
  if (maxVal <= 0) {
    return 0;
  }
  const parsed = Number.parseFloat(rawAmount);
  if (!Number.isFinite(parsed) || parsed <= 0) {
    return 0;
  }
  return Math.max(4, Math.min(100, (parsed / maxVal) * 100));
}

export default function AdminDashboardPage() {
  const { session, hasPermission } = useAuth();
  const { preferences } = usePreferences();
  const { t, localizeStatus, formatBilingualName } = useI18n();

  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");

  const [datePreset, setDatePreset] = useState<DatePreset>("30D");
  const [branchId, setBranchId] = useState("");

  const { fromDate, toDate } = useMemo(() => resolveDateRange(datePreset), [datePreset]);

  const branchesQuery = useQuery({
    queryKey: ["dashboard-branches"],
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

  const dashboardQuery = useQuery({
    queryKey: ["executive-dashboard", { fromDate, toDate, branchId }],
    enabled: canReadReports,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/dashboard", {
        params: {
          query: {
            fromDate,
            toDate,
            ...(branchId ? { branchId } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load dashboard summary."));
      }
      return data;
    },
  });

  if (!session?.tenant) {
    return null;
  }

  const tenant = session.tenant;
  const currency = dashboardQuery.data?.currency ?? tenant.defaultCurrency;
  const currencyScale = dashboardQuery.data?.currencyScale ?? tenant.currencyScale;
  const visibleDomainGroups = getVisibleDomainGroups(hasPermission);
  const visibleModules = getVisibleModules(hasPermission).filter((m) => m.href !== "/admin");

  const dailyTrend = dashboardQuery.data?.dailyTrend ?? [];
  const maxTrendValue = dailyTrend.reduce((acc, pt) => {
    const s = Number.parseFloat(pt.netSales);
    const e = Number.parseFloat(pt.expenses);
    return Math.max(acc, Number.isFinite(s) ? s : 0, Number.isFinite(e) ? e : 0);
  }, 0);

  const paymentMix = dashboardQuery.data?.paymentMix ?? [];
  const totalMixAmount = paymentMix.reduce((acc, item) => {
    const val = Number.parseFloat(item.amount);
    return acc + (Number.isFinite(val) ? val : 0);
  }, 0);

  const dashboard = dashboardQuery.data;

  const kpiCards = dashboard
    ? [
        {
          id: "net-sales",
          label: t.dashboard.kpis.netSales,
          value: formatMoneyDisplay(dashboard.kpis.netSales, currencyScale, currency),
          hint: `${dashboard.kpis.invoiceCount} ${t.dashboard.kpis.invoicesCountSuffix}`,
          icon: TrendingUp,
          accentClass: "text-emerald-700 dark:text-emerald-300",
        },
        {
          id: "collected-payments",
          label: t.dashboard.kpis.collectedPayments,
          value: formatMoneyDisplay(dashboard.kpis.collectedPayments, currencyScale, currency),
          hint: `${fromDate} — ${toDate}`,
          icon: DollarSign,
          accentClass: "text-sky-700 dark:text-sky-300",
        },
        {
          id: "outstanding-ar",
          label: t.dashboard.kpis.outstandingAr,
          value: formatMoneyDisplay(dashboard.kpis.outstandingAr, currencyScale, currency),
          hint: `${dashboard.kpis.overdueInvoiceCount} ${t.dashboard.kpis.overdueInvoices}`,
          icon: Receipt,
          accentClass: "text-amber-700 dark:text-amber-300",
        },
        {
          id: "operating-expenses",
          label: t.dashboard.kpis.operatingExpenses,
          value: formatMoneyDisplay(dashboard.kpis.operatingExpenses, currencyScale, currency),
          hint: `${t.dashboard.kpis.outstandingAp}: ${formatMoneyDisplay(dashboard.kpis.outstandingAp, currencyScale, currency)}`,
          icon: Wallet,
          accentClass: "text-rose-700 dark:text-rose-300",
        },
        {
          id: "inventory-wac",
          label: t.dashboard.kpis.inventoryWacValue,
          value: formatMoneyDisplay(dashboard.kpis.inventoryWacValue, currencyScale, currency),
          hint: `${dashboard.kpis.lowStockCount} ${t.dashboard.kpis.lowStockAlerts} · ${dashboard.kpis.pendingPurchaseCount} ${t.dashboard.kpis.pendingPurchases}`,
          icon: Boxes,
          accentClass: "text-indigo-700 dark:text-indigo-300",
        },
        {
          id: "gross-margin",
          label: t.dashboard.kpis.grossMargin,
          value: `${dashboard.kpis.grossMarginPercent}%`,
          hint: formatMoneyDisplay(dashboard.kpis.estimatedGrossProfit, currencyScale, currency),
          icon: AlertTriangle,
          accentClass: "text-slate-700 dark:text-slate-200",
        },
      ]
    : [];

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.dashboard.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.pages.dashboard.subtitle}{" "}
            <span className="font-mono text-xs font-medium text-slate-800 dark:text-slate-200">
              ({tenant.slug})
            </span>
          </p>
        </div>

        {canReadReports ? (
          <div className="flex flex-wrap items-end gap-3">
            <div
              role="group"
              aria-label="Date range"
              className="inline-flex rounded-md border border-slate-200 bg-white p-0.5 dark:border-slate-700 dark:bg-slate-900"
            >
              {(["7D", "30D", "MTD"] as const).map((preset) => {
                const label =
                  preset === "7D"
                    ? t.dashboard.range7d
                    : preset === "30D"
                      ? t.dashboard.range30d
                      : t.dashboard.rangeMtd;
                const active = datePreset === preset;
                return (
                  <Button
                    key={preset}
                    type="button"
                    size="sm"
                    variant={active ? "default" : "ghost"}
                    data-testid={`dashboard-range-${preset}`}
                    onClick={() => setDatePreset(preset)}
                    className="h-8 px-3 text-xs"
                  >
                    {label}
                  </Button>
                );
              })}
            </div>

            {canReadBranches ? (
              <div className="w-52 space-y-1">
                <Label htmlFor="dashboard-branch-filter" className="sr-only">
                  {t.dashboard.branchFilter}
                </Label>
                <select
                  id="dashboard-branch-filter"
                  aria-label={t.dashboard.branchFilter}
                  className={SELECT_FIELD_CLASSNAME}
                  value={branchId}
                  onChange={(e) => setBranchId(e.target.value)}
                >
                  <option value="">{t.common.allBranches}</option>
                  {(branchesQuery.data ?? []).map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.code} — {b.name}
                    </option>
                  ))}
                </select>
              </div>
            ) : null}
          </div>
        ) : null}
      </div>

      {canReadReports ? (
        <>
          {dashboardQuery.isError ? (
            <Alert variant="destructive">
              <AlertTitle>Dashboard unavailable</AlertTitle>
              <AlertDescription>{dashboardQuery.error.message}</AlertDescription>
            </Alert>
          ) : null}

          {dashboardQuery.isLoading ? (
            <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
              {Array.from({ length: 6 }).map((_, idx) => (
                <div
                  key={idx}
                  className="h-28 animate-pulse rounded-lg border border-slate-200 bg-white dark:border-slate-800 dark:bg-slate-900"
                />
              ))}
            </div>
          ) : dashboard ? (
            <>
              <section
                aria-label="Executive KPIs"
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3"
              >
                {kpiCards.map((kpi) => {
                  const Icon = kpi.icon;
                  return (
                    <Card key={kpi.id} data-testid={`kpi-card-${kpi.id}`}>
                      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-2">
                        <CardTitle className="text-xs font-semibold uppercase tracking-wide text-slate-600 dark:text-slate-300">
                          {kpi.label}
                        </CardTitle>
                        <Icon className={`h-4 w-4 ${kpi.accentClass}`} aria-hidden="true" />
                      </CardHeader>
                      <CardContent>
                        <p className="tabular-nums text-2xl font-bold text-slate-950 dark:text-slate-50">
                          {kpi.value}
                        </p>
                        <p className="tabular-nums mt-1 text-xs text-slate-600 dark:text-slate-300">
                          {kpi.hint}
                        </p>
                      </CardContent>
                    </Card>
                  );
                })}
              </section>

              <div className="grid gap-6 lg:grid-cols-3">
                <Card className="lg:col-span-2">
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t.dashboard.sections.dailyTrendTitle}
                    </CardTitle>
                    <CardDescription>{t.dashboard.sections.dailyTrendDesc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-4">
                    {dailyTrend.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t.common.noData}
                      </p>
                    ) : (
                      <>
                        <div className="flex items-center gap-4 text-xs text-slate-600 dark:text-slate-300">
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs bg-sky-600 dark:bg-sky-400"
                              aria-hidden="true"
                            />
                            {t.dashboard.sections.salesLegend}
                          </span>
                          <span className="inline-flex items-center gap-1.5">
                            <span
                              className="inline-block h-2.5 w-2.5 rounded-xs bg-rose-500 dark:bg-rose-400"
                              aria-hidden="true"
                            />
                            {t.dashboard.sections.expensesLegend}
                          </span>
                        </div>
                        <div
                          className="flex h-44 items-end gap-1.5 overflow-x-auto rounded-md border border-slate-200 bg-slate-50/70 p-3 dark:border-slate-800 dark:bg-slate-950/60"
                          role="img"
                          aria-label={t.dashboard.sections.dailyTrendTitle}
                        >
                          {dailyTrend.slice(-18).map((point) => {
                            const salesPct = toChartHeight(point.netSales, maxTrendValue);
                            const expPct = toChartHeight(point.expenses, maxTrendValue);
                            return (
                              <div
                                key={point.date}
                                className="flex min-w-7 flex-1 flex-col items-center justify-end gap-1"
                                title={`${point.date}: ${t.dashboard.sections.salesLegend} ${formatMoneyDisplay(point.netSales, currencyScale, currency)} / ${t.dashboard.sections.expensesLegend} ${formatMoneyDisplay(point.expenses, currencyScale, currency)}`}
                              >
                                <div className="flex h-32 w-full items-end justify-center gap-0.5">
                                  <div
                                    className="w-2.5 rounded-t-xs bg-sky-600 dark:bg-sky-400"
                                    style={{ height: `${salesPct}%` }}
                                  />
                                  <div
                                    className="w-2.5 rounded-t-xs bg-rose-500 dark:bg-rose-400"
                                    style={{ height: `${expPct}%` }}
                                  />
                                </div>
                                <span className="tabular-nums text-[10px] text-slate-500 dark:text-slate-400">
                                  {point.date.slice(5)}
                                </span>
                              </div>
                            );
                          })}
                        </div>
                      </>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="text-base">
                      {t.dashboard.sections.paymentMixTitle}
                    </CardTitle>
                    <CardDescription>{t.dashboard.sections.paymentMixDesc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {paymentMix.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t.common.noData}
                      </p>
                    ) : (
                      paymentMix.map((item) => {
                        const amountVal = Number.parseFloat(item.amount);
                        const sharePct =
                          totalMixAmount > 0 && Number.isFinite(amountVal)
                            ? Math.max(4, Math.min(100, (amountVal / totalMixAmount) * 100))
                            : 0;
                        return (
                          <div key={item.method} className="space-y-1">
                            <div className="flex items-center justify-between text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {localizeStatus(item.method)} ({item.count})
                              </span>
                              <span className="tabular-nums font-mono font-semibold text-slate-900 dark:text-slate-100">
                                {formatMoneyDisplay(item.amount, currencyScale, currency)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-100 dark:bg-slate-800">
                              <div
                                className="h-full rounded-full bg-emerald-600 dark:bg-emerald-400"
                                style={{ width: `${sharePct}%` }}
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid gap-6 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle id="dash-top-products-heading" className="text-base">
                      {t.dashboard.sections.topProductsTitle}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {dashboard.topProducts.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t.common.noData}
                      </p>
                    ) : (
                      <ResponsiveTableWrapper headingId="dash-top-products-heading">
                        <table className="responsive-table">
                          <thead>
                            <tr>
                              <th scope="col">SKU</th>
                              <th scope="col">Product</th>
                              <th scope="col">Qty</th>
                              <th scope="col">Net Revenue</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboard.topProducts.map((prod) => {
                              const label = formatBilingualName(prod.name, prod.nameSecondary);
                              return (
                                <tr key={prod.productId}>
                                  <td data-label="SKU" className="font-mono text-xs font-semibold">
                                    {prod.sku}
                                  </td>
                                  <td data-label="Product">
                                    <div className="font-medium">{label.primary}</div>
                                    {label.secondary ? (
                                      <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                                        {label.secondary}
                                      </div>
                                    ) : null}
                                  </td>
                                  <td data-label="Qty" className="tabular-nums font-mono text-xs">
                                    {prod.quantitySold} {prod.baseUnitName}
                                  </td>
                                  <td
                                    data-label="Net Revenue"
                                    className="tabular-nums font-mono text-xs font-semibold"
                                  >
                                    {formatMoneyDisplay(prod.netRevenue, currencyScale, currency)}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </ResponsiveTableWrapper>
                    )}
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader className="flex flex-row items-center justify-between gap-2">
                    <CardTitle id="dash-low-stock-heading" className="text-base">
                      {t.dashboard.sections.lowStockTitle}
                    </CardTitle>
                    {hasPermission("inventory.read") ? (
                      <Link
                        href="/admin/inventory"
                        className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                      >
                        {t.dashboard.sections.viewInventory}
                      </Link>
                    ) : null}
                  </CardHeader>
                  <CardContent>
                    {dashboard.lowStockItems.length === 0 ? (
                      <p className="text-sm text-slate-500 dark:text-slate-400">
                        {t.common.noData}
                      </p>
                    ) : (
                      <ResponsiveTableWrapper headingId="dash-low-stock-heading">
                        <table className="responsive-table">
                          <thead>
                            <tr>
                              <th scope="col">Branch</th>
                              <th scope="col">Product</th>
                              <th scope="col">On Hand</th>
                              <th scope="col">Reorder</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboard.lowStockItems.map((item) => {
                              const label = formatBilingualName(item.name, item.nameSecondary);
                              return (
                                <tr key={`${item.branchId}-${item.productId}`}>
                                  <td data-label="Branch" className="text-xs">
                                    {item.branchName}
                                  </td>
                                  <td data-label="Product">
                                    <div className="font-medium">{label.primary}</div>
                                    <div className="font-mono text-xs text-slate-500 dark:text-slate-400">
                                      {item.sku}
                                      {label.secondary ? ` · ${label.secondary}` : ""}
                                    </div>
                                  </td>
                                  <td
                                    data-label="On Hand"
                                    className="tabular-nums font-mono text-xs font-semibold text-amber-700 dark:text-amber-300"
                                  >
                                    {item.quantityOnHand}
                                  </td>
                                  <td
                                    data-label="Reorder"
                                    className="tabular-nums font-mono text-xs"
                                  >
                                    {item.reorderLevel}
                                  </td>
                                </tr>
                              );
                            })}
                          </tbody>
                        </table>
                      </ResponsiveTableWrapper>
                    )}
                  </CardContent>
                </Card>
              </div>

              <Card>
                <CardHeader className="flex flex-row items-center justify-between gap-2">
                  <CardTitle id="dash-recent-invoices-heading" className="text-base">
                    {t.dashboard.sections.recentInvoicesTitle}
                  </CardTitle>
                  {hasPermission("invoices.read") ? (
                    <Link
                      href="/admin/invoices"
                      className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                    >
                      {t.dashboard.sections.viewAllInvoices}
                    </Link>
                  ) : null}
                </CardHeader>
                <CardContent>
                  {dashboard.recentInvoices.length === 0 ? (
                    <p className="text-sm text-slate-500 dark:text-slate-400">{t.common.noData}</p>
                  ) : (
                    <ResponsiveTableWrapper headingId="dash-recent-invoices-heading">
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th scope="col">Invoice #</th>
                            <th scope="col">Customer</th>
                            <th scope="col">Issued</th>
                            <th scope="col">Status</th>
                            <th scope="col">Grand Total</th>
                            <th scope="col">Outstanding</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.recentInvoices.map((inv) => {
                            const cust = formatBilingualName(
                              inv.customerName,
                              inv.customerNameSecondary,
                            );
                            return (
                              <tr key={inv.id}>
                                <td
                                  data-label="Invoice #"
                                  className="font-mono text-xs font-semibold"
                                >
                                  {inv.invoiceNumber}
                                </td>
                                <td data-label="Customer">
                                  <div className="font-medium">{cust.primary}</div>
                                  {cust.secondary ? (
                                    <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                                      {cust.secondary}
                                    </div>
                                  ) : null}
                                </td>
                                <td
                                  data-label="Issued"
                                  className="text-xs text-slate-600 dark:text-slate-300"
                                >
                                  {new Date(inv.issuedAt).toLocaleDateString()}
                                </td>
                                <td data-label="Status">
                                  <span className="inline-block rounded bg-slate-100 px-2 py-0.5 text-xs font-medium text-slate-800 dark:bg-slate-800 dark:text-slate-200">
                                    {localizeStatus(inv.status)}
                                  </span>
                                </td>
                                <td
                                  data-label="Grand Total"
                                  className="tabular-nums font-mono text-xs"
                                >
                                  {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                                </td>
                                <td
                                  data-label="Outstanding"
                                  className="tabular-nums font-mono text-xs font-semibold"
                                >
                                  {formatMoneyDisplay(
                                    inv.outstandingAmount,
                                    currencyScale,
                                    currency,
                                  )}
                                </td>
                              </tr>
                            );
                          })}
                        </tbody>
                      </table>
                    </ResponsiveTableWrapper>
                  )}
                </CardContent>
              </Card>
            </>
          ) : null}
        </>
      ) : (
        <div data-testid="role-safe-launchpad" className="space-y-6">
          <Alert>
            <AlertTitle>{t.dashboard.sections.quickLaunchpadTitle}</AlertTitle>
            <AlertDescription>{t.dashboard.sections.roleSafeNotice}</AlertDescription>
          </Alert>

          <div className="grid gap-4 md:grid-cols-3">
            <Card>
              <CardHeader>
                <CardTitle className="text-base">{tenant.name}</CardTitle>
                <CardDescription>
                  {tenant.nameSecondary ?? tenant.slug} · {localizeStatus(tenant.workspaceMode)}
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-1 text-sm text-slate-700 dark:text-slate-300">
                <p>
                  Currency:{" "}
                  <span className="font-mono font-semibold">{tenant.defaultCurrency}</span> (
                  {tenant.currencyScale} decimals)
                </p>
                <p>Timezone: {tenant.timezone}</p>
              </CardContent>
            </Card>

            <Card className="md:col-span-2">
              <CardHeader>
                <CardTitle className="text-base">
                  {t.dashboard.sections.quickLaunchpadTitle}
                </CardTitle>
                <CardDescription>{t.dashboard.sections.quickLaunchpadDesc}</CardDescription>
              </CardHeader>
              <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
                {visibleModules.map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <Link
                      key={mod.key}
                      href={mod.href}
                      className="flex items-center justify-between rounded-md border border-slate-200 bg-slate-50/60 p-3 text-sm font-medium text-slate-900 transition-colors hover:border-slate-400 hover:bg-slate-100 dark:border-slate-700 dark:bg-slate-800/60 dark:text-slate-100 dark:hover:border-sky-500"
                    >
                      <span className="flex items-center gap-2.5">
                        <Icon
                          className="h-4 w-4 text-slate-600 dark:text-sky-400"
                          aria-hidden="true"
                        />
                        <span>{t.nav[mod.key]}</span>
                      </span>
                      <ArrowUpRight className="h-4 w-4 text-slate-400" aria-hidden="true" />
                    </Link>
                  );
                })}
              </CardContent>
            </Card>
          </div>
        </div>
      )}

      {preferences.navigationLayout === "TILES" ? (
        <section
          data-testid="tiles-module-launchpad"
          aria-labelledby="tiles-launchpad-heading"
          className="space-y-4 pt-2"
        >
          <div>
            <h2
              id="tiles-launchpad-heading"
              className="text-lg font-semibold text-slate-900 dark:text-slate-100"
            >
              {t.dashboard.sections.moduleTilesTitle}
            </h2>
            <p className="text-sm text-slate-600 dark:text-slate-300">
              {t.dashboard.sections.moduleTilesDesc}
            </p>
          </div>

          <div className="space-y-5">
            {visibleDomainGroups.map((group) => (
              <div key={group.domain} className="space-y-2.5">
                <h3 className="text-xs font-semibold uppercase tracking-wider text-slate-500 dark:text-slate-400">
                  {t.domains[group.domain]}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4">
                  {group.modules.map((mod) => {
                    const Icon = mod.icon;
                    return (
                      <Link
                        key={mod.key}
                        href={mod.href}
                        data-testid={`module-tile-${mod.key}`}
                        className="group flex flex-col justify-between rounded-lg border border-slate-200 bg-white p-4 shadow-2xs transition-colors hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-500 dark:hover:bg-slate-800/80"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="rounded-md bg-slate-100 p-2 text-slate-700 dark:bg-slate-800 dark:text-sky-300">
                            <Icon className="h-5 w-5" aria-hidden="true" />
                          </span>
                          <ArrowUpRight
                            className="h-4 w-4 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5"
                            aria-hidden="true"
                          />
                        </div>
                        <div className="mt-4">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {t.nav[mod.key]}
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-400">
                            {t.pages[mod.key].subtitle}
                          </p>
                        </div>
                      </Link>
                    );
                  })}
                </div>
              </div>
            ))}
          </div>
        </section>
      ) : null}
    </div>
  );
}
