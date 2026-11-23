"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  ArrowUpRight,
  BarChart3,
  Clock,
  Receipt,
  ShoppingCart,
  TrendingUp,
  UserCircle,
  Users,
} from "lucide-react";
import { getVisibleDomainGroups, getVisibleModules } from "@/components/erp-shell/erp-navigation";
import {
  DashboardTrendChart,
  EmptyState,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper, SELECT_FIELD_CLASSNAME } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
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

function computeBarPercent(amountStr: string, maxDec: ReturnType<typeof toDecimal>): string {
  try {
    if (!maxDec.gt(0)) {
      return "0";
    }
    const val = toDecimal(amountStr);
    if (val.lte(0)) {
      return "0";
    }
    const pct = val.div(maxDec).mul(100).toDecimalPlaces(1);
    if (pct.gte(100)) {
      return "100";
    }
    return pct.gt(2) ? pct.toFixed(1) : "2";
  } catch {
    return "0";
  }
}

export default function AdminDashboardPage() {
  const { session, hasPermission } = useAuth();
  const { preferences } = usePreferences();
  const { t, localizeStatus, formatBilingualName } = useI18n();

  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");

  const [datePreset, setDatePreset] = useState<DatePreset>("30D");
  const [branchId, setBranchId] = useState<string>("");

  const { fromDate, toDate } = useMemo(() => resolveDateRange(datePreset), [datePreset]);

  const branchesQuery = useQuery({
    queryKey: ["dashboard-branches"],
    enabled: Boolean(session) && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 50, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
      }
      return data.data;
    },
  });

  const dashboardQuery = useQuery({
    queryKey: ["executive-dashboard", { fromDate, toDate, branchId }],
    enabled: Boolean(session) && canReadReports,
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
  const domainGroups = getVisibleDomainGroups(hasPermission);
  const visibleModules = getVisibleModules(hasPermission);

  const dailyTrend = dashboardQuery.data?.dailyTrend ?? [];
  const paymentMix = dashboardQuery.data?.paymentMix ?? [];

  let paymentMixMax = toDecimal("0");
  for (const item of paymentMix) {
    try {
      const dec = toDecimal(item.amount);
      if (dec.gt(paymentMixMax)) {
        paymentMixMax = dec;
      }
    } catch {
      // Ignore invalid numeric payload.
    }
  }

  const dashboard = dashboardQuery.data;

  const kpiCards: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly value: string;
    readonly hint: string;
    readonly href: string;
  }> = dashboard
    ? [
        {
          id: "net-sales",
          label: t.dashboard.kpis.netSales,
          value: formatMoneyDisplay(dashboard.kpis.netSales, currencyScale, currency),
          hint: `${dashboard.kpis.invoiceCount} ${t.dashboard.kpis.invoicesCountSuffix}`,
          href: "/admin/invoices",
        },
        {
          id: "collected-payments",
          label: t.dashboard.kpis.collectedPayments,
          value: formatMoneyDisplay(dashboard.kpis.collectedPayments, currencyScale, currency),
          hint: `${fromDate} → ${toDate}`,
          href: "/admin/payments",
        },
        {
          id: "outstanding-ar",
          label: t.dashboard.kpis.outstandingAr,
          value: formatMoneyDisplay(dashboard.kpis.outstandingAr, currencyScale, currency),
          hint: `${dashboard.kpis.overdueInvoiceCount} ${t.dashboard.kpis.overdueInvoices}`,
          href: "/admin/invoices",
        },
        {
          id: "operating-expenses",
          label: t.dashboard.kpis.operatingExpenses,
          value: formatMoneyDisplay(dashboard.kpis.operatingExpenses, currencyScale, currency),
          hint: `${t.dashboard.kpis.outstandingAp}: ${formatMoneyDisplay(dashboard.kpis.outstandingAp, currencyScale, currency)}`,
          href: "/admin/expenses",
        },
        {
          id: "inventory-wac",
          label: t.dashboard.kpis.inventoryWacValue,
          value: formatMoneyDisplay(dashboard.kpis.inventoryWacValue, currencyScale, currency),
          hint: `${dashboard.kpis.lowStockCount} ${t.dashboard.kpis.lowStockAlerts} · ${dashboard.kpis.pendingPurchaseCount} ${t.dashboard.kpis.pendingPurchases}`,
          href: "/admin/inventory",
        },
        {
          id: "gross-margin",
          label: t.dashboard.kpis.grossMargin,
          value: `${dashboard.kpis.grossMarginPercent}%`,
          hint: formatMoneyDisplay(dashboard.kpis.estimatedGrossProfit, currencyScale, currency),
          href: "/admin/reports",
        },
      ]
    : [];

  const liveTileBadges: Partial<
    Record<ModuleKey, { readonly count: number; readonly label: string }>
  > = dashboard
    ? {
        inventory: {
          count: dashboard.kpis.lowStockCount,
          label: t.dashboard.kpis.lowStockAlerts,
        },
        purchases: {
          count: dashboard.kpis.pendingPurchaseCount,
          label: t.dashboard.kpis.pendingPurchases,
        },
        invoices: {
          count: dashboard.kpis.overdueInvoiceCount,
          label: t.dashboard.kpis.overdueInvoices,
        },
      }
    : {};

  return (
    <div className="space-y-6">
      <PageHeader
        eyebrow={t.domains.executive}
        title={t.pages.dashboard.title}
        subtitle={
          <span>
            {t.pages.dashboard.subtitle} · {tenant.name}
            {tenant.nameSecondary ? ` · ${tenant.nameSecondary}` : ""} ({tenant.slug})
          </span>
        }
        badge={
          <span className="inline-flex items-center gap-1.5 rounded-full border border-slate-300 bg-slate-100 px-2.5 py-0.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
            <span className="font-mono font-semibold">{tenant.defaultCurrency}</span>
            <span>({tenant.currencyScale} decimals)</span>
            <span className="hidden opacity-75 sm:inline">· {tenant.timezone}</span>
          </span>
        }
        actions={
          canReadReports ? (
            <div className="flex flex-wrap items-center gap-2">
              <div
                role="group"
                aria-label="Date range"
                className="flex items-center rounded-lg border border-slate-200 bg-white p-1 dark:border-slate-700 dark:bg-slate-900"
              >
                {(["7D", "30D", "MTD"] as const).map((preset) => {
                  const presetLabel =
                    preset === "7D"
                      ? t.dashboard.range7d
                      : preset === "30D"
                        ? t.dashboard.range30d
                        : t.dashboard.rangeMtd;
                  const active = datePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-testid={`dashboard-range-${preset}`}
                      aria-pressed={active}
                      onClick={() => setDatePreset(preset)}
                      className={`rounded-md px-2.5 py-1 text-xs font-medium transition-colors ${
                        active
                          ? "bg-slate-900 text-white dark:bg-sky-400 dark:text-slate-950"
                          : "text-slate-600 hover:bg-slate-100 hover:text-slate-900 dark:text-slate-300 dark:hover:bg-slate-800 dark:hover:text-white"
                      }`}
                    >
                      {presetLabel}
                    </button>
                  );
                })}
              </div>

              {canReadBranches ? (
                <label className="flex items-center gap-1.5 text-xs font-medium text-slate-600 dark:text-slate-300">
                  <span className="sr-only">{t.dashboard.branchFilter}</span>
                  <select
                    aria-label={t.dashboard.branchFilter}
                    value={branchId}
                    onChange={(event) => setBranchId(event.target.value)}
                    className={`${SELECT_FIELD_CLASSNAME} h-9 w-44`}
                  >
                    <option value="">{t.common.allBranches}</option>
                    {(branchesQuery.data ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                      </option>
                    ))}
                  </select>
                </label>
              ) : null}
            </div>
          ) : null
        }
      />

      {canReadReports ? (
        <section className="space-y-6" aria-label={t.pages.dashboard.title}>
          {dashboardQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>{t.pages.dashboard.title}</AlertTitle>
              <AlertDescription>{dashboardQuery.error.message}</AlertDescription>
            </Alert>
          ) : null}

          {dashboardQuery.isLoading ? (
            <div className="space-y-4">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
                {Array.from({ length: 6 }, (_, idx) => (
                  <Card key={`kpi-skel-${idx}`}>
                    <CardHeader className="pb-2">
                      <div className="h-3 w-24 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    </CardHeader>
                    <CardContent>
                      <div className="h-7 w-32 animate-pulse rounded bg-slate-200 dark:bg-slate-800" />
                    </CardContent>
                  </Card>
                ))}
              </div>
              <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
            </div>
          ) : null}

          {dashboard ? (
            <>
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
                {kpiCards.map((kpi) => (
                  <Link
                    key={kpi.id}
                    href={kpi.href}
                    data-testid={`kpi-card-${kpi.id}`}
                    className="group block rounded-xl focus-visible:outline-none"
                  >
                    <Card className="h-full transition-colors group-hover:border-sky-400 dark:group-hover:border-sky-500">
                      <CardHeader className="flex flex-row items-center justify-between space-y-0 pb-1.5">
                        <CardDescription className="text-xs font-medium">
                          {kpi.label}
                        </CardDescription>
                        <ArrowUpRight
                          className="size-3.5 text-slate-400 transition-transform group-hover:translate-x-0.5 group-hover:-translate-y-0.5 group-hover:text-sky-600 dark:text-slate-500 dark:group-hover:text-sky-400"
                          aria-hidden="true"
                        />
                      </CardHeader>
                      <CardContent className="space-y-1">
                        <p className="text-xl font-bold whitespace-nowrap text-slate-900 tabular-nums dark:text-slate-100">
                          {kpi.value}
                        </p>
                        <p className="text-xs text-slate-600 dark:text-slate-300">{kpi.hint}</p>
                      </CardContent>
                    </Card>
                  </Link>
                ))}
              </div>

              <div className="grid grid-cols-1 gap-5 xl:grid-cols-3">
                <Card className="xl:col-span-2">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <TrendingUp
                        className="size-4 text-sky-700 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      {t.dashboard.sections.dailyTrendTitle}
                    </CardTitle>
                    <CardDescription>{t.dashboard.sections.dailyTrendDesc}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <DashboardTrendChart
                      data={dailyTrend}
                      currency={currency}
                      scale={currencyScale}
                      title={t.dashboard.sections.dailyTrendTitle}
                      emptyLabel={t.common.noData}
                      salesLabel={t.dashboard.sections.salesLegend}
                      expensesLabel={t.dashboard.sections.expensesLegend}
                    />
                  </CardContent>
                </Card>

                <Card>
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-base">
                      <BarChart3
                        className="size-4 text-sky-700 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      {t.dashboard.sections.paymentMixTitle}
                    </CardTitle>
                    <CardDescription>{t.dashboard.sections.paymentMixDesc}</CardDescription>
                  </CardHeader>
                  <CardContent className="space-y-3">
                    {paymentMix.length === 0 ? (
                      <EmptyState title={t.common.noData} />
                    ) : (
                      paymentMix.map((item) => {
                        const widthPct = computeBarPercent(item.amount, paymentMixMax);
                        return (
                          <div key={item.method} className="space-y-1.5">
                            <div className="flex items-center justify-between gap-2 text-xs">
                              <span className="font-medium text-slate-800 dark:text-slate-200">
                                {localizeStatus(item.method)} ({item.count})
                              </span>
                              <span className="font-semibold text-slate-900 tabular-nums dark:text-slate-100">
                                {formatMoneyDisplay(item.amount, currencyScale, currency)}
                              </span>
                            </div>
                            <div className="h-2 w-full overflow-hidden rounded-full bg-slate-200 dark:bg-slate-800">
                              <div
                                style={{ width: `${widthPct}%` }}
                                className="h-full rounded-full bg-sky-600 dark:bg-sky-400"
                              />
                            </div>
                          </div>
                        );
                      })
                    )}
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-5 lg:grid-cols-2">
                <Card>
                  <CardHeader>
                    <CardTitle id="dash-top-products-heading" className="text-base">
                      {t.dashboard.sections.topProductsTitle}
                    </CardTitle>
                  </CardHeader>
                  <CardContent>
                    {dashboard.topProducts.length === 0 ? (
                      <EmptyState title={t.common.noData} />
                    ) : (
                      <ResponsiveTableWrapper headingId="dash-top-products-heading" mode="scroll">
                        <table className="responsive-table dashboard-compact-table">
                          <thead>
                            <tr>
                              <th>{t.table.name}</th>
                              <th className="text-right">{t.table.quantity}</th>
                              <th className="text-right">{t.table.total}</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboard.topProducts.map((prod) => {
                              const label = formatBilingualName(prod.name, prod.nameSecondary);
                              return (
                                <tr key={prod.productId}>
                                  <td data-label={t.table.name} className="min-w-[10rem]">
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {label.primary}
                                    </div>
                                    {label.secondary ? (
                                      <div className="text-xs text-slate-500 dark:text-slate-400">
                                        {label.secondary}
                                      </div>
                                    ) : null}
                                    <div className="mt-1 inline-block rounded bg-slate-100 px-1.5 py-0.5 font-mono text-xs font-medium whitespace-nowrap text-slate-700 dark:bg-slate-800 dark:text-slate-300">
                                      {prod.sku}
                                    </div>
                                  </td>
                                  <td
                                    data-label={t.table.quantity}
                                    className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                                  >
                                    {prod.quantitySold} {prod.baseUnitName}
                                  </td>
                                  <td
                                    data-label={t.table.total}
                                    className="text-right font-semibold whitespace-nowrap tabular-nums"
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
                    <CardTitle
                      id="dash-low-stock-heading"
                      className="flex items-center gap-2 text-base"
                    >
                      <AlertTriangle
                        className="size-4 text-amber-600 dark:text-amber-400"
                        aria-hidden="true"
                      />
                      {t.dashboard.sections.lowStockTitle}
                    </CardTitle>
                    <Link
                      href="/admin/inventory"
                      className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                    >
                      {t.dashboard.sections.viewInventory}
                    </Link>
                  </CardHeader>
                  <CardContent>
                    {dashboard.lowStockItems.length === 0 ? (
                      <EmptyState title={t.common.noData} />
                    ) : (
                      <ResponsiveTableWrapper headingId="dash-low-stock-heading" mode="scroll">
                        <table className="responsive-table dashboard-compact-table">
                          <thead>
                            <tr>
                              <th>{t.table.branch}</th>
                              <th>{t.table.name}</th>
                              <th className="text-right">{t.table.stock}</th>
                              <th className="text-right">Reorder</th>
                            </tr>
                          </thead>
                          <tbody>
                            {dashboard.lowStockItems.map((item) => {
                              const label = formatBilingualName(item.name, item.nameSecondary);
                              return (
                                <tr key={`${item.branchId}-${item.productId}`}>
                                  <td data-label={t.table.branch} className="text-xs">
                                    {item.branchName}
                                  </td>
                                  <td data-label={t.table.name}>
                                    <div className="font-medium text-slate-900 dark:text-slate-100">
                                      {label.primary}
                                    </div>
                                    <div className="font-mono text-xs whitespace-nowrap text-slate-500 dark:text-slate-400">
                                      {item.sku}
                                    </div>
                                  </td>
                                  <td
                                    data-label={t.table.stock}
                                    className="text-right font-mono text-xs font-semibold whitespace-nowrap text-amber-700 tabular-nums dark:text-amber-400"
                                  >
                                    {item.quantityOnHand}
                                  </td>
                                  <td
                                    data-label="Reorder"
                                    className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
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
                  <CardTitle
                    id="dash-recent-invoices-heading"
                    className="flex items-center gap-2 text-base"
                  >
                    <Receipt className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                    {t.dashboard.sections.recentInvoicesTitle}
                  </CardTitle>
                  <Link
                    href="/admin/invoices"
                    className="text-xs font-medium text-sky-700 hover:underline dark:text-sky-400"
                  >
                    {t.dashboard.sections.viewAllInvoices}
                  </Link>
                </CardHeader>
                <CardContent>
                  {dashboard.recentInvoices.length === 0 ? (
                    <EmptyState title={t.common.noData} />
                  ) : (
                    <ResponsiveTableWrapper headingId="dash-recent-invoices-heading" mode="scroll">
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>Invoice #</th>
                            <th>{t.table.customer}</th>
                            <th>{t.table.date}</th>
                            <th>{t.table.status}</th>
                            <th>{t.table.total}</th>
                            <th>{t.table.balance}</th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.recentInvoices.map((inv) => {
                            const customerLabel = formatBilingualName(
                              inv.customerName,
                              inv.customerNameSecondary,
                            );
                            return (
                              <tr key={inv.id}>
                                <td
                                  data-label="Invoice #"
                                  className="font-mono text-xs font-semibold whitespace-nowrap"
                                >
                                  <Link
                                    href="/admin/invoices"
                                    className="text-sky-700 hover:underline dark:text-sky-400"
                                  >
                                    {inv.invoiceNumber}
                                  </Link>
                                </td>
                                <td data-label={t.table.customer}>
                                  <div className="font-medium text-slate-900 dark:text-slate-100">
                                    {customerLabel.primary}
                                  </div>
                                  {customerLabel.secondary ? (
                                    <div className="text-xs text-slate-500 dark:text-slate-400">
                                      {customerLabel.secondary}
                                    </div>
                                  ) : null}
                                </td>
                                <td
                                  data-label={t.table.date}
                                  className="text-xs whitespace-nowrap text-slate-600 dark:text-slate-300"
                                >
                                  {new Date(inv.issuedAt).toLocaleDateString()}
                                </td>
                                <td data-label={t.table.status}>
                                  <StatusBadge
                                    status={inv.status}
                                    label={localizeStatus(inv.status)}
                                  />
                                </td>
                                <td
                                  data-label={t.table.total}
                                  className="font-medium whitespace-nowrap tabular-nums"
                                >
                                  {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t.table.balance}
                                  className="font-semibold whitespace-nowrap tabular-nums"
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
        </section>
      ) : (
        <div data-testid="role-safe-launchpad" className="space-y-6">
          <Alert>
            <AlertTitle>{t.dashboard.sections.quickLaunchpadTitle}</AlertTitle>
            <AlertDescription>{t.dashboard.sections.roleSafeNotice}</AlertDescription>
          </Alert>

          <div className="flex flex-wrap gap-3">
            {hasPermission("sales.create") ? (
              <Link
                href="/admin/pos"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg bg-slate-900 px-4 py-2 text-sm font-semibold text-white transition-colors hover:bg-slate-800 dark:bg-sky-400 dark:text-slate-950 dark:hover:bg-sky-300"
              >
                <ShoppingCart className="size-4" aria-hidden="true" />
                <span>{t.dashboard.sections.openPosAction}</span>
              </Link>
            ) : null}
            {hasPermission("customers.read") ? (
              <Link
                href="/admin/customers"
                className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
              >
                <Users className="size-4" aria-hidden="true" />
                <span>{t.dashboard.sections.openCustomersAction}</span>
              </Link>
            ) : null}
            <Link
              href="/admin/profile"
              className="inline-flex min-h-[44px] items-center gap-2 rounded-lg border border-slate-300 bg-white px-4 py-2 text-sm font-medium text-slate-800 transition-colors hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:text-slate-100 dark:hover:bg-slate-800"
            >
              <UserCircle className="size-4" aria-hidden="true" />
              <span>{t.dashboard.sections.openProfileAction}</span>
            </Link>
          </div>

          <Card>
            <CardHeader>
              <CardTitle className="flex items-center gap-2 text-base">
                <Clock className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
                {t.dashboard.sections.quickLaunchpadTitle}
              </CardTitle>
              <CardDescription>{t.dashboard.sections.quickLaunchpadDesc}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
              {visibleModules
                .filter((mod) => mod.key !== "dashboard")
                .map((mod) => {
                  const Icon = mod.icon;
                  return (
                    <Link
                      key={mod.key}
                      href={mod.href}
                      className="flex items-start gap-3 rounded-lg border border-slate-200 bg-white p-3.5 transition-colors hover:border-slate-400 hover:bg-slate-50 dark:border-slate-700 dark:bg-slate-900 dark:hover:border-slate-500 dark:hover:bg-slate-800"
                    >
                      <Icon
                        className="mt-0.5 size-5 shrink-0 text-sky-700 dark:text-sky-400"
                        aria-hidden="true"
                      />
                      <div>
                        <p className="text-sm font-semibold text-slate-900 dark:text-slate-100">
                          {t.nav[mod.key]}
                        </p>
                        <p className="mt-0.5 text-xs text-slate-600 dark:text-slate-300">
                          {t.pages[mod.key].subtitle}
                        </p>
                      </div>
                    </Link>
                  );
                })}
            </CardContent>
          </Card>
        </div>
      )}

      {preferences.navigationLayout === "TILES" ? (
        <section
          aria-labelledby="tiles-launchpad-heading"
          data-testid="tiles-module-launchpad"
          className="space-y-4 border-t border-slate-200 pt-6 dark:border-slate-800"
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
            {domainGroups.map((group) => (
              <div key={group.domain} className="space-y-2.5">
                <h3 className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                  {t.domains[group.domain]}
                </h3>
                <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {group.modules.map((mod) => {
                    const Icon = mod.icon;
                    const badgeInfo = liveTileBadges[mod.key];
                    return (
                      <Link
                        key={mod.key}
                        href={mod.href}
                        data-testid={`module-tile-${mod.key}`}
                        className="group flex flex-col justify-between rounded-xl border border-slate-200 bg-white p-4 shadow-xs transition-all hover:border-sky-500 hover:shadow-sm dark:border-slate-700 dark:bg-slate-900 dark:hover:border-sky-400"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex size-9 items-center justify-center rounded-lg bg-slate-100 text-slate-800 group-hover:bg-sky-100 group-hover:text-sky-800 dark:bg-slate-800 dark:text-slate-200 dark:group-hover:bg-sky-900/60 dark:group-hover:text-sky-300">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          {badgeInfo && badgeInfo.count > 0 ? (
                            <span className="rounded-full border border-amber-300 bg-amber-50 px-2 py-0.5 text-[11px] font-semibold text-amber-900 tabular-nums dark:border-amber-700 dark:bg-amber-950/60 dark:text-amber-200">
                              {badgeInfo.count}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-3">
                          <p className="font-semibold text-slate-900 dark:text-slate-100">
                            {t.nav[mod.key]}
                          </p>
                          <p className="mt-1 line-clamp-2 text-xs text-slate-600 dark:text-slate-300">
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
