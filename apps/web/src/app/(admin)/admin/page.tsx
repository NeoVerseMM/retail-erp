"use client";

import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  ArrowUpRight,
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
  StatusBadge,
  TableSkeleton,
  type DonutSliceItem,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import type { ModuleKey } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";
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
  const { t, localizeStatus, formatBilingualName } = useI18n();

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
        throw new Error(extractApiErrorMessage(error, "Failed to load inventory health."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load low-stock breakdown."));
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

  const kpiCards: ReadonlyArray<{
    readonly id: string;
    readonly label: string;
    readonly value: string;
    readonly hint: string;
    readonly href: string;
    readonly icon: typeof TrendingUp;
    readonly tone: "default" | "positive" | "warning" | "danger";
  }> = dashboard
    ? [
        {
          id: "net-sales",
          label: t.dashboard.kpis.netSales,
          value: formatMoneyDisplay(dashboard.kpis.netSales, currencyScale, currency),
          hint: `${dashboard.kpis.invoiceCount} ${t.dashboard.kpis.invoicesCountSuffix}`,
          href: "/admin/invoices",
          icon: TrendingUp,
          tone: "default",
        },
        {
          id: "collected-payments",
          label: t.dashboard.kpis.collectedPayments,
          value: formatMoneyDisplay(dashboard.kpis.collectedPayments, currencyScale, currency),
          hint: `${fromDate} → ${toDate}`,
          href: "/admin/payments",
          icon: CheckCircle2,
          tone: "positive",
        },
        {
          id: "outstanding-ar",
          label: t.dashboard.kpis.outstandingAr,
          value: formatMoneyDisplay(dashboard.kpis.outstandingAr, currencyScale, currency),
          hint: `${dashboard.kpis.overdueInvoiceCount} ${t.dashboard.kpis.overdueInvoices}`,
          href: "/admin/invoices",
          icon: AlertTriangle,
          tone:
            toDecimal(dashboard.kpis.outstandingAr).gt(0) || dashboard.kpis.overdueInvoiceCount > 0
              ? "danger"
              : "default",
        },
        {
          id: "operating-expenses",
          label: t.dashboard.kpis.operatingExpenses,
          value: formatMoneyDisplay(dashboard.kpis.operatingExpenses, currencyScale, currency),
          hint: `${t.dashboard.kpis.outstandingAp}: ${formatMoneyDisplay(dashboard.kpis.outstandingAp, currencyScale, currency)}`,
          href: "/admin/expenses",
          icon: Wallet,
          tone: "default",
        },
        {
          id: "inventory-wac",
          label: t.dashboard.kpis.inventoryWacValue,
          value: formatMoneyDisplay(dashboard.kpis.inventoryWacValue, currencyScale, currency),
          hint: `${dashboard.kpis.lowStockCount} ${t.dashboard.kpis.lowStockAlerts} · ${dashboard.kpis.pendingPurchaseCount} ${t.dashboard.kpis.pendingPurchases}`,
          href: "/admin/inventory",
          icon: Package,
          tone: dashboard.kpis.lowStockCount > 0 ? "warning" : "default",
        },
        {
          id: "gross-margin",
          label: t.dashboard.kpis.grossMargin,
          value: `${dashboard.kpis.grossMarginPercent}%`,
          hint: formatMoneyDisplay(dashboard.kpis.estimatedGrossProfit, currencyScale, currency),
          href: "/admin/reports",
          icon: Percent,
          tone: "positive",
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

  const heroSalesKpi = kpiCards.find((kpi) => kpi.id === "net-sales") ?? null;
  const supportingKpis = kpiCards.filter((kpi) => kpi.id !== "net-sales");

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

  const hasOperationalAlerts =
    Boolean(dashboard) &&
    (dashboard!.kpis.lowStockCount > 0 ||
      dashboard!.kpis.overdueInvoiceCount > 0 ||
      dashboard!.kpis.pendingPurchaseCount > 0);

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
            <span>({tenant.currencyScale} decimals)</span>
            <span className="hidden opacity-75 sm:inline">· {tenant.timezone}</span>
          </span>
        }
        actions={
          canReadReports ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <div role="group" aria-label="Date range" className="erp-segmented shrink-0">
                {(["7D", "30D", "90D", "MTD"] as const).map((preset) => {
                  const presetLabel =
                    preset === "7D"
                      ? t.dashboard.range7d
                      : preset === "30D"
                        ? t.dashboard.range30d
                        : preset === "90D"
                          ? t.dashboard.range90d
                          : t.dashboard.rangeMtd;
                  const active = datePreset === preset;
                  return (
                    <button
                      key={preset}
                      type="button"
                      data-testid={`dashboard-range-${preset}`}
                      aria-pressed={active}
                      onClick={() => setDatePreset(preset)}
                      className={`rounded-[var(--radius-pill)] px-3 py-1 text-xs font-semibold transition-colors ${
                        active
                          ? "bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                          : "text-[var(--text-secondary)] hover:bg-[var(--bg-surface)] hover:text-[var(--text-primary)]"
                      }`}
                    >
                      {presetLabel}
                    </button>
                  );
                })}
              </div>

              {canReadBranches ? (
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
      />

      {canReadReports ? (
        <section className="space-y-3.5" aria-label={t.pages.dashboard.title}>
          {ownerQuickActions.length > 0 ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-1.5">
                {ownerQuickActions.map((action) => {
                  const ActionIcon = action.icon;
                  return (
                    <Link
                      key={action.href}
                      href={action.href}
                      className="erp-surface-card inline-flex min-h-8 items-center gap-1.5 rounded-[var(--radius-pill)] px-3 py-1 text-xs font-medium text-[var(--text-primary)] transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-surface-muted)]"
                    >
                      <ActionIcon
                        className="size-3.5 text-[var(--accent-interactive)]"
                        aria-hidden="true"
                      />
                      <span>{action.label}</span>
                    </Link>
                  );
                })}
              </div>

              {hasOperationalAlerts && dashboard ? (
                <div className="flex flex-wrap items-center gap-1.5 text-xs">
                  {dashboard.kpis.overdueInvoiceCount > 0 ? (
                    <Link
                      href="/admin/invoices"
                      className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 font-medium text-[var(--status-danger-fg)]"
                    >
                      <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
                      <span>
                        {dashboard.kpis.overdueInvoiceCount} {t.dashboard.kpis.overdueInvoices}
                      </span>
                    </Link>
                  ) : null}
                  {dashboard.kpis.lowStockCount > 0 ? (
                    <Link
                      href="/admin/inventory"
                      className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2.5 py-0.5 font-medium text-[var(--status-warning-fg)]"
                    >
                      <Package className="size-3 shrink-0" aria-hidden="true" />
                      <span>
                        {dashboard.kpis.lowStockCount} {t.dashboard.kpis.lowStockAlerts}
                      </span>
                    </Link>
                  ) : null}
                  {dashboard.kpis.pendingPurchaseCount > 0 ? (
                    <Link
                      href="/admin/purchases"
                      className="inline-flex items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-2.5 py-0.5 font-medium text-[var(--status-info-fg)]"
                    >
                      <span>
                        {dashboard.kpis.pendingPurchaseCount} {t.dashboard.kpis.pendingPurchases}
                      </span>
                    </Link>
                  ) : null}
                </div>
              ) : null}
            </div>
          ) : null}

          {dashboardQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>{t.pages.dashboard.title}</AlertTitle>
              <AlertDescription>{dashboardQuery.error.message}</AlertDescription>
            </Alert>
          ) : null}

          {dashboardQuery.isLoading ? (
            <div className="space-y-3">
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <Card variant="metric" className="lg:col-span-5">
                  <CardContent className="space-y-2 p-4">
                    <div className="h-3.5 w-28 animate-pulse rounded-[var(--radius-xs)] bg-[var(--border-subtle)]" />
                    <div className="h-8 w-44 animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)]" />
                  </CardContent>
                </Card>
                <div className="h-24 animate-pulse rounded-[var(--radius-card)] bg-[var(--bg-surface-muted)] lg:col-span-7" />
              </div>
              <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
            </div>
          ) : null}

          {dashboard ? (
            <>
              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                {heroSalesKpi ? (
                  <Link
                    href={heroSalesKpi.href}
                    data-testid="kpi-card-net-sales"
                    className="group block min-w-0 rounded-[var(--radius-card)] focus-visible:outline-none lg:col-span-5"
                  >
                    <Card
                      variant="metric"
                      className="flex h-full flex-col justify-between border-s-[3px] border-s-[var(--accent-primary)] p-4 transition-[border-color] group-hover:border-[var(--border-default)] dark:border-s-[var(--accent-interactive)]"
                    >
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0 space-y-1">
                          <p className="text-xs font-medium text-[var(--text-secondary)]">
                            {heroSalesKpi.label}
                          </p>
                          <p className="text-xl font-bold tracking-tight whitespace-nowrap text-[var(--text-primary)] tabular-nums sm:text-[1.625rem]">
                            {heroSalesKpi.value}
                          </p>
                          <p className="text-xs text-[var(--text-muted)]">{heroSalesKpi.hint}</p>
                        </div>
                        <div className="flex shrink-0 items-center gap-1.5">
                          <span className="inline-flex items-center rounded-[var(--radius-pill)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-2.5 py-0.5 text-[11px] font-semibold text-[var(--accent-interactive)] tabular-nums">
                            {dashboard.kpis.grossMarginPercent}%
                          </span>
                          <ArrowUpRight
                            className="size-4 text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-interactive)]"
                            aria-hidden="true"
                          />
                        </div>
                      </div>

                      <div className="mt-3 space-y-1 border-t border-[var(--border-subtle)] pt-2.5">
                        <div className="flex items-center justify-between text-[11px] text-[var(--text-secondary)]">
                          <span>{t.dashboard.kpis.collectedPayments}</span>
                          <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                            {collectionRatePercent}% (
                            {formatMoneyDisplay(
                              dashboard.kpis.collectedPayments,
                              currencyScale,
                              currency,
                            )}
                            )
                          </span>
                        </div>
                        <div className="h-1.5 w-full overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]">
                          <div
                            style={{ width: `${collectionRatePercent}%` }}
                            className="h-full rounded-[var(--radius-pill)] bg-[var(--accent-primary)] dark:bg-[var(--accent-interactive)]"
                          />
                        </div>
                      </div>
                    </Card>
                  </Link>
                ) : null}

                <MetricStrip
                  ariaLabel={t.pages.dashboard.title}
                  className="lg:col-span-7"
                  columnsClassName="grid-cols-2 sm:grid-cols-3 lg:grid-cols-2 xl:grid-cols-3"
                  items={supportingKpis.map((kpi) => {
                    const KpiIcon = kpi.icon;
                    return {
                      id: kpi.id,
                      testId: `kpi-card-${kpi.id}`,
                      href: kpi.href,
                      label: kpi.label,
                      value: kpi.value,
                      detail: kpi.hint,
                      tone:
                        kpi.tone === "danger"
                          ? "danger"
                          : kpi.tone === "warning"
                            ? "warning"
                            : "neutral",
                      icon: <KpiIcon className="size-3.5" />,
                    };
                  })}
                />
              </div>

              <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
                <Card variant="worklist" className="lg:col-span-7 xl:col-span-8">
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
                    />
                  </CardContent>
                </Card>

                <Card variant="worklist" className="lg:col-span-5 xl:col-span-4">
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
                        currency,
                      )}
                      emptyLabel={t.common.noData}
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
                        <div className="h-36 animate-pulse rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]" />
                      ) : inventoryHealth ? (
                        <div className="space-y-2">
                          <DashboardDonutChart
                            testId="dashboard-inventory-health-chart"
                            ariaLabel={t.dashboard.sections.inventoryHealthTitle}
                            slices={inventoryHealthDonutSlices}
                            centerLabel={t.dashboard.sections.totalSkusLabel}
                            centerValue={String(inventoryHealth.totalSkus)}
                            emptyLabel={t.common.noData}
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
                                  Reorder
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
                                      {formatQuantityDisplay(item.quantityOnHand, quantityScale)}
                                    </td>
                                    <td
                                      data-label="Reorder"
                                      className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                                    >
                                      {formatQuantityDisplay(item.reorderLevel, quantityScale)}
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
                            <th scope="col">Invoice #</th>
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
                                  data-label="Invoice #"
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
              <div className="grid gap-3 md:grid-cols-12">
                {hasPermission("sales.create") ? (
                  <Link
                    href="/admin/pos"
                    className="erp-surface-subtle group flex flex-col justify-between rounded-[var(--radius-card)] border border-[var(--border-subtle)] border-s-[3px] border-s-[var(--accent-primary)] p-3.5 transition-colors hover:border-[var(--border-default)] hover:bg-[var(--accent-soft-bg)] md:col-span-6 dark:border-s-[var(--accent-interactive)]"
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
                    <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-2 text-xs font-semibold text-[var(--accent-interactive)]">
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
                      className="erp-surface-subtle group flex items-start justify-between gap-2.5 rounded-[var(--radius-card)] p-3 transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
                    >
                      <div className="flex min-w-0 items-start gap-2.5">
                        <span
                          className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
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
                        className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-interactive)]"
                        aria-hidden="true"
                      />
                    </Link>
                  ) : null}

                  <Link
                    href="/admin/profile"
                    className="erp-surface-subtle group flex items-start justify-between gap-2.5 rounded-[var(--radius-card)] p-3 transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
                  >
                    <div className="flex min-w-0 items-start gap-2.5">
                      <span
                        className="mt-0.5 inline-flex size-8 shrink-0 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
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
                      className="mt-0.5 size-4 shrink-0 text-[var(--text-muted)] transition-colors group-hover:text-[var(--accent-interactive)]"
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
                          className="erp-surface-subtle group flex items-start gap-2.5 rounded-[var(--radius-control-web)] p-2.5 transition-colors hover:border-[var(--border-default)] hover:bg-[var(--bg-surface)]"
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
                        className="erp-surface-card group flex flex-col justify-between rounded-[var(--radius-card)] p-3 transition-colors hover:border-[var(--border-default)]"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <span className="flex size-8 items-center justify-center rounded-[var(--radius-control-web)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)] transition-colors group-hover:bg-[var(--accent-soft-bg)] group-hover:text-[var(--accent-interactive)]">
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
