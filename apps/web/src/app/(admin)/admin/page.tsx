"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  BarChart3,
  CheckCircle2,
  Package,
  Percent,
  Receipt,
  ShoppingCart,
  Sliders,
  TrendingUp,
  UserCircle,
  Users,
  Wallet,
} from "lucide-react";
import { getVisibleDomainGroups, getVisibleModules } from "@/components/erp-shell/erp-navigation";
import {
  buildPaymentMixSlices,
  computeInventoryHealth,
  DashboardDonutChart,
  DashboardTopProductsChart,
  DashboardTrendChart,
  EmptyState,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
  type DonutSliceItem,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { resolveCounterDrawerOccupancy } from "@/features/cash/cash-helpers";
import { OwnerOverviewSection } from "@/features/dashboard/owner-overview-section";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches, hasMultipleBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { usePreferences } from "@/providers/preferences-provider";

type DatePreset = "7D" | "30D" | "90D" | "MTD";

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
  if (preset === "90D") {
    const start = new Date(now);
    start.setDate(now.getDate() - 89);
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

export default function AdminDashboardPage() {
  const { session, hasPermission } = useAuth();
  const { preferences } = usePreferences();
  const { locale, t, localizeStatus, formatBilingualName } = useI18n();
  const d = t.modules.dashboard;

  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const quantityScale = useTenantQuantityScale();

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
        throw new Error(extractApiErrorMessage(error, d.loadBranchesError));
      }
      return data.data;
    },
  });

  const activeStaffBranches = filterActiveBranches(branchesQuery.data);
  const staffCounterBranchId =
    branchId ||
    session?.branchId ||
    activeStaffBranches.find((b) => b.isDefault)?.id ||
    activeStaffBranches[0]?.id ||
    "";
  const canCheckCounterDrawer =
    hasPermission("sales.create") ||
    hasPermission("cash.session.operate") ||
    hasPermission("cash.session.view_all");

  const staffCashSessionQuery = useQuery({
    queryKey: ["cashier-session-current", staffCounterBranchId, session?.cashDrawerId ?? null],
    enabled:
      Boolean(session) && !canReadReports && canCheckCounterDrawer && Boolean(staffCounterBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/cashier-sessions/current", {
        params: {
          query: {
            branchId: staffCounterBranchId,
            ...(session?.cashDrawerId ? { cashDrawerId: session.cashDrawerId } : {}),
          },
        },
      });
      if (error || !data) {
        return null;
      }
      return data;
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
        throw new Error(extractApiErrorMessage(error, d.loadDashboardError));
      }
      return data;
    },
  });

  const inventoryHealthQuery = useQuery({
    queryKey: ["dashboard-inventory-health", { branchId }],
    enabled: Boolean(session) && canReadReports,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/inventory-valuation", {
        params: {
          query: {
            page: 1,
            limit: 100,
            sortOrder: "asc",
            lowStockOnly: false,
            ...(branchId ? { branchId } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, d.loadInventoryHealthError));
      }
      return data;
    },
  });

  const needsLowStockPage =
    Boolean(inventoryHealthQuery.data) &&
    (inventoryHealthQuery.data?.summary.totalSkus ?? 0) > 100 &&
    (inventoryHealthQuery.data?.summary.lowStockCount ?? 0) > 0;

  const inventoryLowOnlyQuery = useQuery({
    queryKey: ["dashboard-inventory-health-low-only", { branchId }],
    enabled: Boolean(session) && canReadReports && needsLowStockPage,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/inventory-valuation", {
        params: {
          query: {
            page: 1,
            limit: 100,
            sortOrder: "asc",
            lowStockOnly: true,
            ...(branchId ? { branchId } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, d.loadLowStockError));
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
  const paymentMixBreakdown = buildPaymentMixSlices(paymentMix, (method) => {
    if (
      method === "CASH" ||
      method === "MMQR" ||
      method === "KPAY" ||
      method === "BANK_TRANSFER" ||
      method === "CARD" ||
      method === "CREDIT_NOTE"
    ) {
      return t.pos.quickPayChips[method];
    }
    return localizeStatus(method);
  });

  const paymentMixDonutSlices: readonly DonutSliceItem[] = paymentMixBreakdown.slices.map(
    (slice) => ({
      id: slice.method,
      label: slice.label,
      valueDisplay: formatMoneyDisplay(slice.amount, currencyScale, currency),
      percent: slice.percent,
      numericWeight: (() => {
        try {
          return toDecimal(slice.amount).toNumber();
        } catch {
          return 0;
        }
      })(),
      colorVar: slice.colorVar,
    }),
  );

  const inventoryValuation = inventoryHealthQuery.data;
  const inventoryHealthRows = needsLowStockPage
    ? (inventoryLowOnlyQuery.data?.data ?? inventoryValuation?.data ?? [])
    : (inventoryValuation?.data ?? []);
  const inventoryHealth = inventoryValuation
    ? computeInventoryHealth({
        totalSkus: inventoryValuation.summary.totalSkus,
        lowStockCount: inventoryValuation.summary.lowStockCount,
        rows: inventoryHealthRows,
      })
    : null;

  const inventoryBranchParam = branchId ? `&branchId=${encodeURIComponent(branchId)}` : "";
  const inventoryHealthDonutSlices: readonly DonutSliceItem[] = inventoryHealth
    ? [
        {
          id: "normal",
          label: t.dashboard.sections.normalStockLabel,
          valueDisplay: `${inventoryHealth.normalCount} ${t.dashboard.sections.skusSuffix}`,
          percent: inventoryHealth.normalPercent,
          numericWeight: inventoryHealth.normalCount,
          colorVar: "var(--status-success-fg)",
          href: `/admin/inventory?stock=normal${inventoryBranchParam}`,
        },
        {
          id: "low",
          label: t.dashboard.sections.lowStockLabel,
          valueDisplay: `${inventoryHealth.lowStockCount} ${t.dashboard.sections.skusSuffix}`,
          percent: inventoryHealth.lowStockPercent,
          numericWeight: inventoryHealth.lowStockCount,
          colorVar: "var(--status-warning-fg)",
          href: `/admin/inventory?stock=low${inventoryBranchParam}`,
        },
        {
          id: "out",
          label: t.dashboard.sections.outOfStockLabel,
          valueDisplay: `${inventoryHealth.outOfStockCount} ${t.dashboard.sections.skusSuffix}`,
          percent: inventoryHealth.outOfStockPercent,
          numericWeight: inventoryHealth.outOfStockCount,
          colorVar: "var(--status-danger-fg)",
          href: `/admin/inventory?stock=out${inventoryBranchParam}`,
        },
      ]
    : [];

  const dashboard = dashboardQuery.data;

  const collectionRatePercent = (() => {
    if (!dashboard) {
      return "0.0";
    }
    try {
      const salesDec = toDecimal(dashboard.kpis.netSales);
      const collectedDec = toDecimal(dashboard.kpis.collectedPayments);
      if (!salesDec.gt(0)) {
        return "0.0";
      }
      const pct = collectedDec.div(salesDec).mul(100);
      if (pct.gte(100)) {
        return "100.0";
      }
      return pct.lte(0) ? "0.0" : pct.toDecimalPlaces(1).toFixed(1);
    } catch {
      return "0.0";
    }
  })();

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

  const ownerQuickActions = [
    hasPermission("sales.create")
      ? { href: "/admin/pos", label: t.dashboard.sections.openPosAction, icon: ShoppingCart }
      : null,
    hasPermission("inventory.adjust")
      ? { href: "/admin/inventory", label: t.actions.adjustStock, icon: Sliders }
      : null,
    hasPermission("expenses.write")
      ? { href: "/admin/expenses", label: t.actions.recordExpense, icon: Wallet }
      : null,
    hasPermission("purchases.write")
      ? { href: "/admin/purchases", label: t.actions.createPo, icon: Package }
      : null,
  ].filter((item): item is { href: string; label: string; icon: typeof ShoppingCart } =>
    Boolean(item),
  );

  return (
    <div className="space-y-3.5">
      <PageHeader
        compact
        title={t.pages.dashboard.title}
        subtitle={
          <span>
            {tenant.name}
            {tenant.nameSecondary ? ` · ${tenant.nameSecondary}` : ""} ({tenant.slug})
          </span>
        }
        badge={
          <span className="erp-surface-subtle inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              {tenant.defaultCurrency}
            </span>
            <span>{formatMessage(d.currencyDecimalsMeta, { scale: tenant.currencyScale })}</span>
            <span className="hidden opacity-75 sm:inline">· {tenant.timezone}</span>
          </span>
        }
        actions={
          canReadReports ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <SegmentedControl<DatePreset>
                ariaLabel={d.dateRangeAriaLabel}
                size="md"
                value={datePreset}
                onChange={setDatePreset}
                options={(["7D", "30D", "90D", "MTD"] as const).map((preset) => ({
                  value: preset,
                  label:
                    preset === "7D"
                      ? t.dashboard.range7d
                      : preset === "30D"
                        ? t.dashboard.range30d
                        : preset === "90D"
                          ? t.dashboard.range90d
                          : t.dashboard.rangeMtd,
                  testId: `dashboard-range-${preset}`,
                }))}
              />

              {canReadBranches && hasMultipleBranches(branchesQuery.data) ? (
                <label className="flex min-w-0 items-center gap-1.5 text-xs font-medium text-[var(--text-secondary)]">
                  <span className="sr-only">{t.dashboard.branchFilter}</span>
                  <Select
                    aria-label={t.dashboard.branchFilter}
                    value={branchId}
                    onChange={(event) => setBranchId(event.target.value)}
                    className="w-48 sm:w-52"
                  >
                    <option value="">{t.common.allBranches}</option>
                    {(branchesQuery.data ?? []).map((b) => (
                      <option key={b.id} value={b.id}>
                        {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                      </option>
                    ))}
                  </Select>
                </label>
              ) : null}
            </div>
          ) : null
        }
        filters={
          canReadReports && ownerQuickActions.length > 0 ? (
            <div className="flex flex-wrap items-center gap-1.5">
              {ownerQuickActions.map((action) => {
                const ActionIcon = action.icon;
                return (
                  <Button
                    key={action.href}
                    asChild
                    variant="outline"
                    size="sm"
                    className="hover:bg-[var(--bg-surface-muted)]"
                  >
                    <Link href={action.href}>
                      <ActionIcon
                        className="size-3.5 text-[var(--text-secondary)]"
                        aria-hidden="true"
                      />
                      <span>{action.label}</span>
                    </Link>
                  </Button>
                );
              })}
            </div>
          ) : undefined
        }
      />

      {canReadReports ? (
        <section className="space-y-3.5" aria-label={t.pages.dashboard.title}>
          {dashboardQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>{t.pages.dashboard.title}</AlertTitle>
              <AlertDescription>{dashboardQuery.error.message}</AlertDescription>
            </Alert>
          ) : null}

          {dashboardQuery.isLoading ? (
            <div className="space-y-3">
              <Card variant="metric" className="overflow-hidden p-0">
                <div className="grid grid-cols-2 divide-y divide-[var(--border-subtle)] sm:divide-x sm:divide-y-0 md:grid-cols-3 2xl:grid-cols-6">
                  {Array.from({ length: 6 }, (_, idx) => (
                    <div key={`kpi-skeleton-${idx}`} className="space-y-2 px-3.5 py-3">
                      <div className="h-3 w-20 animate-pulse rounded-[var(--radius-xs)] bg-[var(--border-subtle)] motion-reduce:animate-none" />
                      <div className="h-5 w-28 animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
                      <div className="h-3 w-16 animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
                    </div>
                  ))}
                </div>
              </Card>
              <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
            </div>
          ) : null}

          {dashboard ? (
            <>
              <MetricStrip
                ariaLabel={t.pages.dashboard.title}
                columnsClassName="grid-cols-2 md:grid-cols-3 2xl:grid-cols-6"
                items={[
                  {
                    id: "net-sales",
                    testId: "kpi-card-net-sales",
                    href: "/admin/invoices",
                    label: t.dashboard.kpis.netSales,
                    value: formatMoneyDisplay(dashboard.kpis.netSales, currencyScale, currency),
                    detail: formatMessage(d.invoicesCountDetail, {
                      count: dashboard.kpis.invoiceCount,
                    }),
                    tone: "neutral",
                    icon: <TrendingUp className="size-3.5" />,
                  },
                  {
                    id: "collected-payments",
                    testId: "kpi-card-collected-payments",
                    href: "/admin/payments",
                    label: t.dashboard.kpis.collectedPayments,
                    value: formatMoneyDisplay(
                      dashboard.kpis.collectedPayments,
                      currencyScale,
                      currency,
                    ),
                    detail: (
                      <span className="mt-0.5 flex flex-col gap-1 whitespace-normal">
                        <span className="truncate">
                          {formatMessage(d.collectionRateDetail, {
                            percent: collectionRatePercent,
                          })}
                        </span>
                        <span
                          aria-hidden="true"
                          className="block h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]"
                        >
                          <span
                            style={{ width: `${collectionRatePercent}%` }}
                            className="block h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                          />
                        </span>
                      </span>
                    ),
                    tone: "neutral",
                    icon: <CheckCircle2 className="size-3.5" />,
                  },
                  {
                    id: "gross-margin",
                    testId: "kpi-card-gross-margin",
                    href: "/admin/reports",
                    label: t.dashboard.kpis.grossMargin,
                    value: `${dashboard.kpis.grossMarginPercent}%`,
                    detail: formatMoneyDisplay(
                      dashboard.kpis.estimatedGrossProfit,
                      currencyScale,
                      currency,
                    ),
                    tone: "neutral",
                    icon: <Percent className="size-3.5" />,
                  },
                  {
                    id: "operating-expenses",
                    testId: "kpi-card-operating-expenses",
                    href: "/admin/expenses",
                    label: t.dashboard.kpis.operatingExpenses,
                    value: formatMoneyDisplay(
                      dashboard.kpis.operatingExpenses,
                      currencyScale,
                      currency,
                    ),
                    detail: formatMessage(d.outstandingApDetail, {
                      amount: formatMoneyDisplay(
                        dashboard.kpis.outstandingAp,
                        currencyScale,
                        currency,
                      ),
                    }),
                    tone: "neutral",
                    icon: <Wallet className="size-3.5" />,
                  },
                  {
                    id: "outstanding-ar",
                    testId: "kpi-card-outstanding-ar",
                    href: "/admin/invoices",
                    label: t.dashboard.kpis.outstandingAr,
                    value: formatMoneyDisplay(
                      dashboard.kpis.outstandingAr,
                      currencyScale,
                      currency,
                    ),
                    detail: formatMessage(d.overdueInvoicesDetail, {
                      count: dashboard.kpis.overdueInvoiceCount,
                    }),
                    tone: dashboard.kpis.overdueInvoiceCount > 0 ? "danger" : "neutral",
                    icon: <AlertTriangle className="size-3.5" />,
                  },
                  {
                    id: "inventory-wac",
                    testId: "kpi-card-inventory-wac",
                    href: "/admin/inventory",
                    label: t.dashboard.kpis.inventoryWacValue,
                    value: formatMoneyDisplay(
                      dashboard.kpis.inventoryWacValue,
                      currencyScale,
                      currency,
                    ),
                    detail: formatMessage(d.inventoryAlertsDetail, {
                      lowStock: dashboard.kpis.lowStockCount,
                      pendingPo: dashboard.kpis.pendingPurchaseCount,
                    }),
                    tone: dashboard.kpis.lowStockCount > 0 ? "warning" : "neutral",
                    icon: <Package className="size-3.5" />,
                  },
                ]}
              />

              <OwnerOverviewSection branchId={branchId} />

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <Card variant="worklist" className="lg:col-span-8">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                      <TrendingUp className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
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
                      collectionsLabel={t.dashboard.kpis.collectedPayments}
                      expensesLabel={t.dashboard.sections.expensesLegend}
                      dailyLabel={t.dashboard.granularityDaily}
                      weeklyLabel={t.dashboard.granularityWeekly}
                      monthlyLabel={t.dashboard.granularityMonthly}
                      granularityAriaLabel={d.trendGranularityAriaLabel}
                      maxLabelTemplate={d.trendMaxLabel}
                      halfLabelTemplate={d.trendHalfLabel}
                      periodColumnLabel={d.trendPeriodColumn}
                    />
                  </CardContent>
                </Card>

                <Card variant="worklist" className="lg:col-span-4">
                  <CardHeader>
                    <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
                      <BarChart3 className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                      {t.dashboard.sections.paymentMixTitle}
                    </CardTitle>
                    <CardDescription>{t.dashboard.sections.paymentMixDesc}</CardDescription>
                  </CardHeader>
                  <CardContent>
                    <DashboardDonutChart
                      testId="dashboard-payment-mix-chart"
                      ariaLabel={t.dashboard.sections.paymentMixTitle}
                      slices={paymentMixDonutSlices}
                      centerLabel={t.dashboard.sections.totalCollectedLabel}
                      centerValue={formatMoneyDisplay(
                        paymentMixBreakdown.totalAmount,
                        currencyScale,
                        "",
                      )}
                      centerUnit={currency}
                      emptyLabel={t.common.noData}
                      categoryColumnLabel={d.donutCategoryColumn}
                      valueColumnLabel={d.donutValueColumn}
                      shareColumnLabel={d.donutShareColumn}
                    />
                  </CardContent>
                </Card>
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
                <Card variant="worklist">
                  <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                    <CardTitle id="dash-top-products-heading" className="text-base">
                      {t.dashboard.sections.topProductsTitle}
                    </CardTitle>
                  </CardHeader>
                  <CardContent className="p-0">
                    <DashboardTopProductsChart
                      products={dashboard.topProducts}
                      currency={currency}
                      currencyScale={currencyScale}
                      quantityScale={quantityScale}
                      formatBilingualName={formatBilingualName}
                      headingId="dash-top-products-heading"
                      productLabel={t.table.name}
                      metricColumnLabel={t.dashboard.metricColumnLabel}
                      revenueLabel={t.dashboard.metricRevenue}
                      quantityLabel={t.dashboard.metricQuantity}
                      emptyLabel={t.common.noData}
                    />
                  </CardContent>
                </Card>

                <Card variant="worklist">
                  <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2.5">
                    <div>
                      <CardTitle
                        id="dash-low-stock-heading"
                        className="flex items-center gap-2 text-base"
                      >
                        <Package
                          className="size-4 text-[var(--accent-interactive)]"
                          aria-hidden="true"
                        />
                        {t.dashboard.sections.inventoryHealthTitle}
                      </CardTitle>
                      <CardDescription>{t.dashboard.sections.inventoryHealthDesc}</CardDescription>
                    </div>
                    <Link
                      href="/admin/inventory"
                      className="shrink-0 text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                    >
                      {t.dashboard.sections.viewInventory}
                    </Link>
                  </CardHeader>
                  <CardContent className="space-y-3 p-0">
                    <div className="px-4 pt-3">
                      {inventoryHealthQuery.error ? (
                        <Alert variant="destructive">
                          <AlertTitle>{t.dashboard.sections.inventoryHealthTitle}</AlertTitle>
                          <AlertDescription>{inventoryHealthQuery.error.message}</AlertDescription>
                        </Alert>
                      ) : inventoryHealthQuery.isLoading ? (
                        <div className="h-36 animate-pulse rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
                      ) : inventoryHealth ? (
                        <div className="space-y-2">
                          <DashboardDonutChart
                            testId="dashboard-inventory-health-chart"
                            ariaLabel={t.dashboard.sections.inventoryHealthTitle}
                            slices={inventoryHealthDonutSlices}
                            centerLabel={t.dashboard.sections.totalSkusLabel}
                            centerValue={String(inventoryHealth.totalSkus)}
                            emptyLabel={t.common.noData}
                            categoryColumnLabel={d.donutCategoryColumn}
                            valueColumnLabel={d.donutValueColumn}
                            shareColumnLabel={d.donutShareColumn}
                          />
                          <p className="text-[11px] text-[var(--text-muted)]">
                            {t.dashboard.sections.clickToFilterHint}
                          </p>
                        </div>
                      ) : (
                        <EmptyState title={t.common.noData} />
                      )}
                    </div>

                    <div className="border-t border-[var(--border-subtle)]">
                      <div className="flex items-center justify-between px-4 py-2">
                        <span className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-primary)]">
                          <AlertTriangle
                            className="size-3.5 text-[var(--status-warning-fg)]"
                            aria-hidden="true"
                          />
                          {t.dashboard.sections.lowStockTitle}
                        </span>
                        <span className="text-[11px] text-[var(--text-muted)] tabular-nums">
                          {dashboard.lowStockItems.length}
                        </span>
                      </div>

                      {dashboard.lowStockItems.length === 0 ? (
                        <div className="px-4 pb-3">
                          <EmptyState title={t.common.noData} />
                        </div>
                      ) : (
                        <ResponsiveTableWrapper
                          headingId="dash-low-stock-heading"
                          mode="scroll"
                          flush
                        >
                          <table className="responsive-table dashboard-compact-table">
                            <thead>
                              <tr>
                                <th scope="col">{t.table.branch}</th>
                                <th scope="col" className="min-w-[140px]">
                                  {t.table.name}
                                </th>
                                <th scope="col" className="text-right">
                                  {t.table.stock}
                                </th>
                                <th scope="col" className="text-right">
                                  {d.reorderColumn}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {dashboard.lowStockItems.map((item) => {
                                const label = formatBilingualName(item.name, item.nameSecondary);
                                return (
                                  <tr key={`${item.branchId}-${item.productId}`}>
                                    <td
                                      data-label={t.table.branch}
                                      className="text-xs whitespace-nowrap"
                                    >
                                      {item.branchName}
                                    </td>
                                    <td data-label={t.table.name} className="min-w-[140px]">
                                      <div className="font-medium text-[var(--text-primary)]">
                                        {label.primary}
                                      </div>
                                      <div className="font-mono text-xs whitespace-nowrap text-[var(--text-muted)]">
                                        {item.sku}
                                      </div>
                                    </td>
                                    <td
                                      data-label={t.table.stock}
                                      className="text-right font-mono text-xs font-semibold whitespace-nowrap text-[var(--status-warning-fg)] tabular-nums"
                                    >
                                      <QuantityDisplay
                                        value={item.quantityOnHand}
                                        scale={quantityScale}
                                      />
                                    </td>
                                    <td
                                      data-label={d.reorderColumn}
                                      className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                                    >
                                      <QuantityDisplay
                                        value={item.reorderLevel}
                                        scale={quantityScale}
                                      />
                                    </td>
                                  </tr>
                                );
                              })}
                            </tbody>
                          </table>
                        </ResponsiveTableWrapper>
                      )}
                    </div>
                  </CardContent>
                </Card>
              </div>

              <Card variant="worklist">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2.5">
                  <CardTitle
                    id="dash-recent-invoices-heading"
                    className="flex items-center gap-2 text-sm sm:text-base"
                  >
                    <Receipt className="size-4 text-[var(--text-muted)]" aria-hidden="true" />
                    {t.dashboard.sections.recentInvoicesTitle}
                  </CardTitle>
                  <Link
                    href="/admin/invoices"
                    className="text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                  >
                    {t.dashboard.sections.viewAllInvoices}
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  {dashboard.recentInvoices.length === 0 ? (
                    <div className="p-4">
                      <EmptyState title={t.common.noData} />
                    </div>
                  ) : (
                    <ResponsiveTableWrapper
                      headingId="dash-recent-invoices-heading"
                      mode="scroll"
                      flush
                    >
                      <table className="responsive-table dashboard-compact-table">
                        <thead>
                          <tr>
                            <th scope="col">{d.invoiceNumberColumn}</th>
                            <th scope="col" className="min-w-[160px]">
                              {t.table.customer}
                            </th>
                            <th scope="col">{t.table.date}</th>
                            <th scope="col">{t.table.status}</th>
                            <th scope="col" className="text-right">
                              {t.table.total}
                            </th>
                            <th scope="col" className="text-right">
                              {t.table.balance}
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {dashboard.recentInvoices.map((inv) => {
                            const customerLabel = formatBilingualName(
                              inv.customerName,
                              inv.customerNameSecondary,
                            );
                            const hasBalance = toDecimal(inv.outstandingAmount).gt(0);
                            return (
                              <tr key={inv.id}>
                                <td
                                  data-label={d.invoiceNumberColumn}
                                  className="font-mono text-xs font-semibold whitespace-nowrap"
                                >
                                  <Link
                                    href="/admin/invoices"
                                    className="text-[var(--accent-interactive)] hover:underline"
                                  >
                                    {inv.invoiceNumber}
                                  </Link>
                                </td>
                                <td data-label={t.table.customer} className="min-w-[160px]">
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {customerLabel.primary}
                                  </div>
                                  {customerLabel.secondary ? (
                                    <div className="text-xs text-[var(--text-muted)]">
                                      {customerLabel.secondary}
                                    </div>
                                  ) : null}
                                </td>
                                <td
                                  data-label={t.table.date}
                                  className="text-xs whitespace-nowrap text-[var(--text-secondary)]"
                                >
                                  {formatDisplayDate(inv.issuedAt, locale, tenant.timezone)}
                                </td>
                                <td data-label={t.table.status}>
                                  <StatusBadge
                                    status={inv.status}
                                    label={localizeStatus(inv.status)}
                                  />
                                </td>
                                <td
                                  data-label={t.table.total}
                                  className="text-right font-medium whitespace-nowrap tabular-nums"
                                >
                                  {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t.table.balance}
                                  className={`text-right font-semibold whitespace-nowrap tabular-nums ${
                                    hasBalance
                                      ? "text-[var(--status-danger-fg)]"
                                      : "text-[var(--text-muted)]"
                                  }`}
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
        <section
          aria-labelledby="counter-launchpad-heading"
          data-testid="role-safe-launchpad"
          className="space-y-3.5"
        >
          <Card variant="worklist">
            <CardHeader className="border-b border-[var(--border-subtle)] pb-2.5">
              <CardTitle
                id="counter-launchpad-heading"
                className="flex items-center gap-2 text-base"
              >
                <ShoppingCart
                  className="size-4 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>{t.dashboard.sections.quickLaunchpadTitle}</span>
              </CardTitle>
              <CardDescription>{t.dashboard.sections.roleSafeNotice}</CardDescription>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              {canCheckCounterDrawer && staffCounterBranchId
                ? (() => {
                    const occupancy = resolveCounterDrawerOccupancy(
                      staffCashSessionQuery.data,
                      session?.cashDrawerId ?? null,
                    );
                    const ownSession = occupancy.ownSession;
                    const primaryOther = occupancy.primaryOtherSession;
                    const pendingHandover = occupancy.pendingHandover;
                    const canInspectSessions =
                      hasPermission("cash.session.review") ||
                      hasPermission("cash.session.view_all");
                    const canOperateDrawer = hasPermission("cash.session.operate");

                    if (staffCashSessionQuery.isLoading) {
                      return null;
                    }

                    if (ownSession) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-xs text-[var(--status-success-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <Banknote className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {formatMessage(d.ownSessionOpenNotice, {
                                  sessionNumber: ownSession.sessionNumber,
                                })}
                              </span>
                            </p>
                            <p className="opacity-90">
                              {formatMessage(d.ownSessionMeta, {
                                drawerCode: ownSession.cashDrawerCode,
                                drawerName: ownSession.cashDrawerName,
                                openedAt: formatDisplayDateTime(
                                  ownSession.openedAt,
                                  locale,
                                  tenant.timezone,
                                ),
                              })}
                            </p>
                          </div>
                          {canOperateDrawer ? (
                            <Link
                              href="/admin/cash?tab=my-session"
                              className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--status-success-border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {t.cash.closeHandoverButton}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    if (occupancy.state === "OCCUPIED_NO_FREE_DRAWER" && primaryOther) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-xs text-[var(--status-danger-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {formatMessage(d.drawerOccupiedNotice, {
                                  drawerCode: primaryOther.cashDrawerCode,
                                  drawerName: primaryOther.cashDrawerName,
                                  cashierName: primaryOther.cashierName,
                                  sessionNumber: primaryOther.sessionNumber,
                                })}
                              </span>
                            </p>
                            <p className="opacity-90">{t.cash.drawerOpenByOtherDesc}</p>
                          </div>
                          {canInspectSessions || canOperateDrawer ? (
                            <Link
                              href={canInspectSessions ? "/admin/cash?tab=sessions" : "/admin/cash"}
                              className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {canInspectSessions
                                ? t.cash.manageOpenSessionsButton
                                : t.cash.viewCashDrawerButton}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    if (occupancy.state === "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER" && primaryOther) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-xs text-[var(--status-info-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <Banknote className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {formatMessage(d.drawerPartiallyOccupiedNotice, {
                                  drawerCode: primaryOther.cashDrawerCode,
                                  cashierName: primaryOther.cashierName,
                                  sessionNumber: primaryOther.sessionNumber,
                                  freeCount: occupancy.freeDrawerCount,
                                })}
                              </span>
                            </p>
                          </div>
                          {canOperateDrawer ? (
                            <Link
                              href="/admin/cash"
                              className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--status-info-border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {t.cash.openSessionButton}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    return (
                      <div
                        data-testid="staff-dashboard-cash-status"
                        className="flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-xs text-[var(--status-warning-fg)]"
                      >
                        <div className="space-y-0.5">
                          <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                            <Banknote className="size-4 shrink-0" aria-hidden="true" />
                            <span>
                              {pendingHandover
                                ? formatMessage(d.pendingHandoverNotice, {
                                    title: t.cash.pendingHandoverTitle,
                                    drawerCode: pendingHandover.cashDrawerCode,
                                    sessionNumber: pendingHandover.sessionNumber,
                                    cashierName: pendingHandover.cashierName,
                                  })
                                : t.cash.drawerClosedBanner}
                            </span>
                          </p>
                        </div>
                        {canOperateDrawer ? (
                          <Link
                            href="/admin/cash"
                            className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--status-warning-border)] bg-[var(--bg-surface)] px-2.5 text-xs font-semibold text-[var(--text-primary)] transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                          >
                            {t.cash.openSessionButton}
                          </Link>
                        ) : null}
                      </div>
                    );
                  })()
                : null}

              <div className="grid gap-3 md:grid-cols-12">
                {hasPermission("sales.create") ? (
                  <Link
                    href="/admin/pos"
                    className="erp-surface-subtle group flex flex-col justify-between rounded-[var(--radius-card)] p-3.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-elevated)] md:col-span-6"
                  >
                    <div className="space-y-2">
                      <span
                        className="inline-flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                        aria-hidden="true"
                      >
                        <ShoppingCart className="size-4" />
                      </span>
                      <div className="space-y-0.5">
                        <h3 className="text-sm font-semibold text-[var(--text-primary)]">
                          {t.dashboard.sections.openPosAction}
                        </h3>
                        <p className="text-xs leading-relaxed text-[var(--text-secondary)]">
                          {t.pages.pos.subtitle}
                        </p>
                      </div>
                    </div>
                    <div className="mt-3 flex items-center justify-between pt-2 text-xs font-semibold text-[var(--accent-interactive)]">
                      <span>{t.nav.pos}</span>
                      <ArrowUpRight className="size-4" aria-hidden="true" />
                    </div>
                  </Link>
                ) : null}

                <div
                  className={`grid gap-2.5 ${
                    hasPermission("sales.create")
                      ? "md:col-span-6"
                      : "md:col-span-12 sm:grid-cols-2"
                  }`}
                >
                  {hasPermission("customers.read") ? (
                    <Link
                      href="/admin/customers"
                      className="erp-surface-subtle group flex items-start justify-between gap-2.5 rounded-[var(--radius-card)] p-3 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)]"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                          aria-hidden="true"
                        >
                          <Users className="size-4" />
                        </span>
                        <div className="min-w-0">
                          <h3 className="text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
                            {t.dashboard.sections.openCustomersAction}
                          </h3>
                          <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-[var(--text-secondary)]">
                            {t.pages.customers.subtitle}
                          </p>
                        </div>
                      </div>
                      <ArrowUpRight
                        className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)] transition-colors motion-reduce:transition-none group-hover:text-[var(--accent-interactive)]"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : null}

                  <Link
                    href="/admin/profile"
                    className="erp-surface-subtle group flex items-start justify-between gap-2.5 rounded-[var(--radius-card)] p-3 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface)]"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--bg-surface)] text-[var(--text-secondary)]"
                        aria-hidden="true"
                      >
                        <UserCircle className="size-4" />
                      </span>
                      <div className="min-w-0">
                        <h3 className="text-xs font-semibold text-[var(--text-primary)] sm:text-sm">
                          {t.dashboard.sections.openProfileAction}
                        </h3>
                        <p className="mt-0.5 line-clamp-2 text-xs leading-snug text-[var(--text-secondary)]">
                          {t.pages.profile.subtitle}
                        </p>
                      </div>
                    </div>
                    <ArrowUpRight
                      className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)] transition-colors motion-reduce:transition-none group-hover:text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                  </Link>
                </div>
              </div>

              {visibleModules.some(
                (mod) =>
                  mod.key !== "dashboard" &&
                  mod.key !== "pos" &&
                  mod.key !== "customers" &&
                  mod.key !== "profile",
              ) ? (
                <div className="grid gap-2.5 border-t border-[var(--border-subtle)] pt-3 sm:grid-cols-2 lg:grid-cols-3">
                  {visibleModules
                    .filter(
                      (mod) =>
                        mod.key !== "dashboard" &&
                        mod.key !== "pos" &&
                        mod.key !== "customers" &&
                        mod.key !== "profile",
                    )
                    .map((mod) => {
                      const Icon = mod.icon;
                      return (
                        <Link
                          key={mod.key}
                          href={mod.href}
                          className="erp-surface-subtle group flex items-start gap-2.5 rounded-[var(--radius-control-web)] p-2.5 transition-colors motion-reduce:transition-none hover:border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
                        >
                          <Icon
                            className="mt-0.5 size-4 shrink-0 text-[var(--accent-interactive)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="text-xs font-semibold text-[var(--text-primary)] sm:text-[13px]">
                              {t.nav[mod.key]}
                            </p>
                            <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
                              {t.pages[mod.key].subtitle}
                            </p>
                          </div>
                        </Link>
                      );
                    })}
                </div>
              ) : null}
            </CardContent>
          </Card>
        </section>
      )}

      {preferences.navigationLayout === "TILES" ? (
        <section
          aria-labelledby="tiles-launchpad-heading"
          data-testid="tiles-module-launchpad"
          className="space-y-3 border-t border-[var(--border-subtle)] pt-4"
        >
          <div>
            <h2
              id="tiles-launchpad-heading"
              className="text-base font-semibold text-[var(--text-primary)]"
            >
              {t.dashboard.sections.moduleTilesTitle}
            </h2>
            <p className="text-xs text-[var(--text-secondary)]">
              {t.dashboard.sections.moduleTilesDesc}
            </p>
          </div>

          <div className="space-y-3.5">
            {domainGroups.map((group) => (
              <div key={group.domain} className="space-y-1.5">
                <h3 className="text-xs font-medium text-[var(--text-muted)]">
                  {t.domains[group.domain]}
                </h3>
                <div className="grid gap-2.5 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-4">
                  {group.modules.map((mod) => {
                    const Icon = mod.icon;
                    const badgeInfo = liveTileBadges[mod.key];
                    return (
                      <Link
                        key={mod.key}
                        href={mod.href}
                        data-testid={`module-tile-${mod.key}`}
                        className="erp-surface-card group flex flex-col justify-between rounded-[var(--radius-card)] p-3 transition-colors motion-reduce:transition-none hover:border-[var(--border-default)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors motion-reduce:transition-none group-hover:bg-[var(--accent-soft-bg)] group-hover:text-[var(--accent-interactive)]">
                            <Icon className="size-4" aria-hidden="true" />
                          </span>
                          {badgeInfo && badgeInfo.count > 0 ? (
                            <span className="rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 text-[11px] font-semibold text-[var(--status-warning-fg)] tabular-nums">
                              {badgeInfo.count}
                            </span>
                          ) : null}
                        </div>
                        <div className="mt-2">
                          <p className="text-[13px] font-semibold text-[var(--text-primary)]">
                            {t.nav[mod.key]}
                          </p>
                          <p className="mt-0.5 line-clamp-2 text-[11px] text-[var(--text-secondary)]">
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
