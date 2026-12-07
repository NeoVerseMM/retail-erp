"use client";

import dynamic from "next/dynamic";
import Link from "next/link";
import { useMemo, useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { toDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  ArrowUpRight,
  Banknote,
  ChevronRight,
  ShoppingCart,
  UserCircle,
  Users,
} from "lucide-react";
import { getVisibleModules } from "@/components/erp-shell/erp-navigation";
import {
  buildPaymentMixSlices,
  computeInventoryHealth,
  ContextRail,
  EmptyState,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
  type DonutSliceItem,
  type TopProductMetric,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { Select } from "@/components/ui/select";
import { resolveCounterDrawerOccupancy } from "@/features/cash/cash-helpers";
import {
  DashboardMoneyFigure,
  NeedsAttentionCard,
  TodaysOperationsCard,
  useOwnerDashboardQuery,
} from "@/features/dashboard/owner-overview-section";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { filterActiveBranches, hasMultipleBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { queryKeys } from "@/lib/query-keys";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";

const DashboardTrendChart = dynamic(
  () => import("@/components/erp-ui/dashboard-trend-chart").then((mod) => mod.DashboardTrendChart),
  {
    ssr: false,
    loading: () => (
      <div className="erp-skeleton-pulse h-56 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
    ),
  },
);
const DashboardTopProductsChart = dynamic(
  () =>
    import("@/components/erp-ui/dashboard-top-products-chart").then(
      (mod) => mod.DashboardTopProductsChart,
    ),
  {
    ssr: false,
    loading: () => (
      <div className="p-4">
        <div className="erp-skeleton-pulse h-44 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
      </div>
    ),
  },
);
const DashboardDonutChart = dynamic(
  () => import("@/components/erp-ui/dashboard-donut-chart").then((mod) => mod.DashboardDonutChart),
  {
    ssr: false,
    loading: () => (
      <div className="erp-skeleton-pulse h-36 rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
    ),
  },
);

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
  const { locale, t, localizeStatus, formatBilingualName } = useI18n();

  const canReadReports = hasPermission("reports.read");
  const canReadBranches = hasPermission("branches.read");
  const quantityScale = useTenantQuantityScale();
  const { getPosChipLabel, isMethodEnabled } = useTenantPaymentMethods();

  const [datePreset, setDatePreset] = useState<DatePreset>("30D");
  const [branchId, setBranchId] = useState<string>("");
  const [businessDate, setBusinessDate] = useState<string>("");
  const [topProductsMetric, setTopProductsMetric] = useState<TopProductMetric>("revenue");

  const { fromDate, toDate } = useMemo(() => resolveDateRange(datePreset), [datePreset]);

  const ownerDashboardQuery = useOwnerDashboardQuery({
    branchId,
    businessDate,
    enabled: Boolean(session) && canReadReports,
  });

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: Boolean(session) && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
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
      const { data, error, response } = await apiClient.GET("/api/v1/reports/dashboard", {
        params: {
          query: {
            fromDate,
            toDate,
            ...(branchId ? { branchId } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("dashboard.loadDashboardError"), response.status);
      }
      return data;
    },
  });

  const inventoryHealthQuery = useQuery({
    queryKey: ["dashboard-inventory-health", { branchId }],
    enabled: Boolean(session) && canReadReports,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/reports/inventory-valuation", {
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
        throw toApiClientError(error, t("dashboard.loadInventoryHealthError"), response.status);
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
        throw new Error(extractApiErrorMessage(error, t("dashboard.loadLowStockError")));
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
  const visibleModules = getVisibleModules(hasPermission, {
    sessionKind: session.sessionKind,
  });

  const dailyTrend = dashboardQuery.data?.dailyTrend ?? [];
  const paymentMix = dashboardQuery.data?.paymentMix ?? [];
  const paymentMixBreakdown = buildPaymentMixSlices(
    paymentMix,
    (method) => getPosChipLabel(method),
    isMethodEnabled,
  );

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
          label: t("dashboard.sections.normalStockLabel"),
          valueDisplay: `${inventoryHealth.normalCount} ${t("dashboard.sections.skusSuffix")}`,
          percent: inventoryHealth.normalPercent,
          numericWeight: inventoryHealth.normalCount,
          colorVar: "var(--status-success-fg)",
          href: `/admin/inventory?stock=normal${inventoryBranchParam}`,
        },
        {
          id: "low",
          label: t("status.LOW_STOCK"),
          valueDisplay: `${inventoryHealth.lowStockCount} ${t("dashboard.sections.skusSuffix")}`,
          percent: inventoryHealth.lowStockPercent,
          numericWeight: inventoryHealth.lowStockCount,
          colorVar: "var(--status-warning-fg)",
          href: `/admin/inventory?stock=low${inventoryBranchParam}`,
        },
        {
          id: "out",
          label: t("status.OUT_OF_STOCK"),
          valueDisplay: `${inventoryHealth.outOfStockCount} ${t("dashboard.sections.skusSuffix")}`,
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

  const primaryQuickAction = hasPermission("sales.create")
    ? { href: "/admin/pos", label: t("actions.openPosCounter"), icon: ShoppingCart }
    : null;

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        headerBreakpoint="lg"
        title={t("pages.dashboard.title")}
        subtitle={
          <span
            className={
              tenant.nameSecondary && /[\u1000-\u109F]/.test(tenant.nameSecondary)
                ? "font-myanmar"
                : undefined
            }
          >
            {tenant.name}
            {tenant.nameSecondary ? ` · ${tenant.nameSecondary}` : ""}
          </span>
        }
        badge={
          <span className="erp-surface-subtle erp-type-label inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] px-2 py-0.5">
            <span className="font-mono font-semibold text-[var(--text-primary)]">
              {tenant.defaultCurrency}
            </span>
            <span>{t("dashboard.currencyDecimalsMeta", { scale: tenant.currencyScale })}</span>
            <span className="hidden font-normal text-[var(--text-muted)] xl:inline">
              · {tenant.timezone}
            </span>
          </span>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {canReadReports ? (
              <>
                <SegmentedControl<DatePreset>
                  ariaLabel={t("dashboard.dateRangeAriaLabel")}
                  size="sm"
                  value={datePreset}
                  onChange={setDatePreset}
                  options={(["7D", "30D", "90D", "MTD"] as const).map((preset) => ({
                    value: preset,
                    label:
                      preset === "7D"
                        ? t("common.range7d")
                        : preset === "30D"
                          ? t("common.range30d")
                          : preset === "90D"
                            ? t("common.range90d")
                            : t("common.rangeMtd"),
                    testId: `dashboard-range-${preset}`,
                  }))}
                />

                {canReadBranches && hasMultipleBranches(branchesQuery.data) ? (
                  <label className="erp-type-label flex min-w-0 items-center gap-1.5">
                    <span className="sr-only">{t("dashboard.branchFilter")}</span>
                    <Select
                      aria-label={t("dashboard.branchFilter")}
                      value={branchId}
                      onChange={(event) => setBranchId(event.target.value)}
                      className="w-36 sm:w-40"
                    >
                      <option value="">{t("common.allBranches")}</option>
                      {(branchesQuery.data ?? []).map((b) => (
                        <option key={b.id} value={b.id}>
                          {formatBilingualName(b.name, b.nameSecondary).primary} ({b.code})
                        </option>
                      ))}
                    </Select>
                  </label>
                ) : null}
              </>
            ) : null}

            {primaryQuickAction ? (
              <Button asChild size="sm" className="gap-1.5">
                <Link href={primaryQuickAction.href}>
                  <primaryQuickAction.icon className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{primaryQuickAction.label}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {canReadReports ? (
        <section className="space-y-3.5" aria-label={t("pages.dashboard.title")}>
          {dashboardQuery.error ? (
            <QueryErrorState
              error={dashboardQuery.error}
              title={t("pages.dashboard.title")}
              fallbackMessage={t("dashboard.loadDashboardError")}
              isRetrying={dashboardQuery.isFetching}
              onRetry={() => dashboardQuery.refetch()}
              testId="dashboard-query-error"
            />
          ) : null}

          {dashboardQuery.isLoading ? (
            <div className="space-y-3">
              <Card variant="metric" className="overflow-hidden p-0">
                <div className="grid grid-cols-2 gap-px bg-[var(--border-subtle)] lg:grid-cols-4">
                  {Array.from({ length: 4 }, (_, idx) => (
                    <div
                      key={`kpi-skeleton-${idx}`}
                      className="space-y-2 bg-[var(--bg-surface)] px-3.5 py-3"
                    >
                      <div className="erp-skeleton-pulse h-3 w-20 rounded-[var(--radius-xs)] bg-[var(--border-subtle)]" />
                      <div className="erp-skeleton-pulse h-5 w-28 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)]" />
                      <div className="erp-skeleton-pulse h-3 w-16 rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)]" />
                    </div>
                  ))}
                </div>
              </Card>
              <TableSkeleton rows={5} columns={5} label={t("actions.loading")} />
            </div>
          ) : null}

          {dashboard ? (
            <>
              <MetricStrip
                ariaLabel={t("pages.dashboard.title")}
                columnsClassName="grid-cols-2 lg:grid-cols-4"
                items={[
                  {
                    id: "net-sales",
                    testId: "kpi-card-net-sales",
                    href: "/admin/invoices",
                    label: t("dashboard.kpis.netSales"),
                    value: (
                      <DashboardMoneyFigure
                        amount={dashboard.kpis.netSales}
                        scale={currencyScale}
                        currency={currency}
                      />
                    ),
                    detail: t("common.invoicesCount", {
                      count: dashboard.kpis.invoiceCount,
                    }),
                    tone: "neutral",
                  },
                  {
                    id: "collected-payments",
                    testId: "kpi-card-collected-payments",
                    href: "/admin/payments",
                    label: t("dashboard.kpis.collectedPayments"),
                    value: (
                      <DashboardMoneyFigure
                        amount={dashboard.kpis.collectedPayments}
                        scale={currencyScale}
                        currency={currency}
                      />
                    ),
                    detail: (
                      <div className="flex min-w-0 items-center gap-2">
                        <span className="line-clamp-2 break-words font-sans tabular-nums">
                          {t("dashboard.collectionRateDetail", {
                            percent: collectionRatePercent,
                          })}
                        </span>
                        <span
                          aria-hidden="true"
                          className="hidden h-1 w-12 shrink-0 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] @[200px]/metric:block @[240px]/metric:w-14"
                        >
                          <span
                            style={{ width: `${collectionRatePercent}%` }}
                            className="block h-full rounded-[var(--radius-pill)] bg-[var(--accent-interactive)]"
                          />
                        </span>
                      </div>
                    ),
                    tone: "neutral",
                  },
                  {
                    id: "outstanding-ar",
                    testId: "kpi-card-outstanding-ar",
                    href: "/admin/invoices",
                    label: t("dashboard.kpis.outstandingAr"),
                    value: (
                      <DashboardMoneyFigure
                        amount={dashboard.kpis.outstandingAr}
                        scale={currencyScale}
                        currency={currency}
                      />
                    ),
                    detail:
                      dashboard.kpis.overdueInvoiceCount > 0 ? (
                        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 font-medium text-[var(--status-danger-fg)]">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-[var(--status-danger-fg)]"
                          />
                          <span className="line-clamp-2 break-words">
                            {t("dashboard.overdueInvoicesDetail", {
                              count: dashboard.kpis.overdueInvoiceCount,
                            })}
                          </span>
                        </span>
                      ) : (
                        t("dashboard.overdueInvoicesDetail", {
                          count: dashboard.kpis.overdueInvoiceCount,
                        })
                      ),
                    tone: "neutral",
                  },
                  {
                    id: "inventory-wac",
                    testId: "kpi-card-inventory-wac",
                    href: "/admin/inventory",
                    label: t("dashboard.kpis.inventoryWacValue"),
                    value: (
                      <DashboardMoneyFigure
                        amount={dashboard.kpis.inventoryWacValue}
                        scale={currencyScale}
                        currency={currency}
                      />
                    ),
                    detail:
                      dashboard.kpis.lowStockCount > 0 ? (
                        <span className="inline-flex max-w-full min-w-0 items-center gap-1.5 font-medium text-[var(--status-warning-fg)]">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-[var(--status-warning-fg)]"
                          />
                          <span className="line-clamp-2 break-words">
                            {t("dashboard.inventoryAlertsDetail", {
                              lowStock: dashboard.kpis.lowStockCount,
                              pendingPo: dashboard.kpis.pendingPurchaseCount,
                            })}
                          </span>
                        </span>
                      ) : (
                        t("dashboard.inventoryAlertsDetail", {
                          lowStock: dashboard.kpis.lowStockCount,
                          pendingPo: dashboard.kpis.pendingPurchaseCount,
                        })
                      ),
                    tone: "neutral",
                  },
                ]}
              />

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                <Card variant="worklist" className="lg:col-span-7">
                  <CardHeader className="border-b border-[var(--border-subtle)] px-4 py-2.5">
                    <CardTitle>{t("dashboard.sections.dailyTrendTitle")}</CardTitle>
                    <CardDescription>{t("dashboard.sections.dailyTrendDesc")}</CardDescription>
                  </CardHeader>
                  <CardContent className="p-4">
                    <DashboardTrendChart
                      data={dailyTrend}
                      currency={currency}
                      scale={currencyScale}
                      title={t("dashboard.sections.dailyTrendTitle")}
                      emptyLabel={t("common.noData")}
                      salesLabel={t("table.netSales")}
                      collectionsLabel={t("dashboard.kpis.collectedPayments")}
                      expensesLabel={t("table.expenses")}
                      dailyLabel={t("dashboard.granularityDaily")}
                      weeklyLabel={t("dashboard.granularityWeekly")}
                      monthlyLabel={t("dashboard.granularityMonthly")}
                      granularityAriaLabel={t("dashboard.trendGranularityAriaLabel")}
                      maxLabelTemplate={t("dashboard.trendMaxLabel")}
                      halfLabelTemplate={t("dashboard.trendHalfLabel")}
                      periodColumnLabel={t("table.period")}
                    />
                  </CardContent>
                </Card>

                <div className="lg:col-span-5">
                  <NeedsAttentionCard
                    data={ownerDashboardQuery.data}
                    isLoading={ownerDashboardQuery.isLoading}
                    error={ownerDashboardQuery.error}
                  />
                </div>
              </div>

              <ContextRail
                ariaLabel={t("dashboard.kpis.grossMargin")}
                items={[
                  {
                    id: "gross-margin",
                    testId: "kpi-card-gross-margin",
                    label: t("dashboard.kpis.grossMargin"),
                    value: (
                      <Link
                        href="/admin/reports"
                        className="hover:text-[var(--accent-interactive)] hover:underline"
                      >
                        {`${dashboard.kpis.grossMarginPercent}%`}
                      </Link>
                    ),
                    hint: formatMoneyDisplay(
                      dashboard.kpis.estimatedGrossProfit,
                      currencyScale,
                      currency,
                    ),
                  },
                  {
                    id: "operating-expenses",
                    testId: "kpi-card-operating-expenses",
                    label: t("table.operatingExpenses"),
                    value: (
                      <Link
                        href="/admin/expenses"
                        className="hover:text-[var(--accent-interactive)] hover:underline"
                      >
                        <DashboardMoneyFigure
                          amount={dashboard.kpis.operatingExpenses}
                          scale={currencyScale}
                          currency={currency}
                        />
                      </Link>
                    ),
                    hint: t("dashboard.outstandingApDetail", {
                      amount: formatMoneyDisplay(
                        dashboard.kpis.outstandingAp,
                        currencyScale,
                        currency,
                      ),
                    }),
                  },
                ]}
              />

              <TodaysOperationsCard
                data={ownerDashboardQuery.data}
                isLoading={ownerDashboardQuery.isLoading}
                error={ownerDashboardQuery.error}
                businessDate={businessDate}
                onBusinessDateChange={setBusinessDate}
              />

              <div className="grid grid-cols-1 gap-3.5 lg:grid-cols-12">
                <Card variant="worklist" className="lg:col-span-7">
                  <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                    <CardTitle id="dash-top-products-heading">
                      {t("dashboard.sections.topProductsTitle")}
                    </CardTitle>
                    <SegmentedControl<TopProductMetric>
                      ariaLabel={t("dashboard.metricColumnLabel")}
                      size="sm"
                      value={topProductsMetric}
                      onChange={setTopProductsMetric}
                      options={[
                        {
                          value: "revenue",
                          label: t("dashboard.metricRevenue"),
                          testId: "top-products-metric-revenue",
                        },
                        {
                          value: "quantity",
                          label: t("dashboard.metricQuantity"),
                          testId: "top-products-metric-quantity",
                        },
                      ]}
                    />
                  </CardHeader>
                  <CardContent className="p-0">
                    <DashboardTopProductsChart
                      products={dashboard.topProducts}
                      currency={currency}
                      currencyScale={currencyScale}
                      quantityScale={quantityScale}
                      formatBilingualName={formatBilingualName}
                      headingId="dash-top-products-heading"
                      productLabel={t("table.name")}
                      metricColumnLabel={t("dashboard.metricColumnLabel")}
                      revenueLabel={t("dashboard.metricRevenue")}
                      quantityLabel={t("dashboard.metricQuantity")}
                      emptyLabel={t("common.noData")}
                      metric={topProductsMetric}
                      onMetricChange={setTopProductsMetric}
                    />
                  </CardContent>
                </Card>

                <Card variant="worklist" className="lg:col-span-5">
                  <CardHeader className="border-b border-[var(--border-subtle)] px-4 py-2.5">
                    <CardTitle>{t("dashboard.sections.paymentMixTitle")}</CardTitle>
                    <CardDescription>{t("dashboard.sections.paymentMixDesc")}</CardDescription>
                  </CardHeader>
                  <CardContent className="p-4">
                    <DashboardDonutChart
                      testId="dashboard-payment-mix-chart"
                      ariaLabel={t("dashboard.sections.paymentMixTitle")}
                      slices={paymentMixDonutSlices}
                      centerLabel={t("dashboard.sections.totalCollectedLabel")}
                      centerValue={formatMoneyDisplay(
                        paymentMixBreakdown.totalAmount,
                        currencyScale,
                        "",
                      )}
                      centerUnit={currency}
                      emptyLabel={t("common.noData")}
                      categoryColumnLabel={t("table.category")}
                      valueColumnLabel={t("dashboard.donutValueColumn")}
                      shareColumnLabel={t("table.share")}
                    />
                  </CardContent>
                </Card>
              </div>

              <Card variant="worklist">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                  <div>
                    <CardTitle id="dash-low-stock-heading">
                      {t("dashboard.sections.inventoryHealthTitle")}
                    </CardTitle>
                    <CardDescription>{t("dashboard.sections.inventoryHealthDesc")}</CardDescription>
                  </div>
                  <Link
                    href="/admin/inventory"
                    className="erp-type-navigation-label inline-flex shrink-0 items-center gap-0.5 text-[var(--accent-interactive)] hover:underline"
                  >
                    <span>{t("dashboard.sections.viewInventory")}</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] lg:grid-cols-12 lg:divide-x lg:divide-y-0">
                    <div className="p-4 lg:col-span-5">
                      {inventoryHealthQuery.error ? (
                        <QueryErrorState
                          error={inventoryHealthQuery.error}
                          title={t("dashboard.sections.inventoryHealthTitle")}
                          fallbackMessage={t("dashboard.loadInventoryHealthError")}
                          isRetrying={inventoryHealthQuery.isFetching}
                          onRetry={() => inventoryHealthQuery.refetch()}
                          testId="dashboard-inventory-health-error"
                        />
                      ) : inventoryHealthQuery.isLoading ? (
                        <div className="erp-skeleton-pulse h-36 rounded-[var(--radius-control)] bg-[var(--bg-surface-muted)]" />
                      ) : inventoryHealth ? (
                        <div className="space-y-2.5">
                          <DashboardDonutChart
                            testId="dashboard-inventory-health-chart"
                            ariaLabel={t("dashboard.sections.inventoryHealthTitle")}
                            slices={inventoryHealthDonutSlices}
                            centerLabel={t("dashboard.sections.totalSkusLabel")}
                            centerValue={String(inventoryHealth.totalSkus)}
                            emptyLabel={t("common.noData")}
                            categoryColumnLabel={t("table.category")}
                            valueColumnLabel={t("dashboard.donutValueColumn")}
                            shareColumnLabel={t("table.share")}
                          />
                          <p className="erp-type-helper-text">
                            {t("dashboard.sections.clickToFilterHint")}
                          </p>
                        </div>
                      ) : (
                        <EmptyState title={t("common.noData")} />
                      )}
                    </div>

                    <div className="min-w-0 lg:col-span-7">
                      <div className="flex items-center justify-between border-b border-[var(--border-subtle)] px-4 py-2">
                        <span className="erp-type-subsection-title inline-flex items-center gap-1.5">
                          <span
                            aria-hidden="true"
                            className="size-1.5 shrink-0 rounded-full bg-[var(--status-warning-fg)]"
                          />
                          <span>{t("dashboard.sections.lowStockTitle")}</span>
                        </span>
                        <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 tabular-nums">
                          {dashboard.lowStockItems.length}
                        </span>
                      </div>

                      {dashboard.lowStockItems.length === 0 ? (
                        <div className="p-4">
                          <EmptyState title={t("common.noData")} />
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
                                <th scope="col">{t("table.branch")}</th>
                                <th scope="col" className="min-w-[140px]">
                                  {t("table.name")}
                                </th>
                                <th scope="col" className="text-end">
                                  {t("table.stock")}
                                </th>
                                <th scope="col" className="text-end">
                                  {t("table.reorder")}
                                </th>
                              </tr>
                            </thead>
                            <tbody>
                              {dashboard.lowStockItems.map((item) => {
                                const label = formatBilingualName(item.name, item.nameSecondary);
                                return (
                                  <tr key={`${item.branchId}-${item.productId}`}>
                                    <td
                                      data-label={t("table.branch")}
                                      className="whitespace-nowrap text-[var(--text-secondary)]"
                                    >
                                      {item.branchName}
                                    </td>
                                    <td data-label={t("table.name")} className="min-w-[140px]">
                                      <div
                                        className={`font-medium text-[var(--text-primary)] ${
                                          myanmarScriptClassName(label.primary) ?? ""
                                        }`.trim()}
                                      >
                                        {label.primary}
                                      </div>
                                      <div className="erp-type-caption font-mono whitespace-nowrap">
                                        {item.sku}
                                      </div>
                                    </td>
                                    <td
                                      data-label={t("table.stock")}
                                      className="text-end font-sans font-semibold whitespace-nowrap text-[var(--status-warning-fg)] tabular-nums"
                                    >
                                      <QuantityDisplay
                                        value={item.quantityOnHand}
                                        scale={quantityScale}
                                      />
                                    </td>
                                    <td
                                      data-label={t("table.reorder")}
                                      className="text-end font-sans whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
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
                  </div>
                </CardContent>
              </Card>

              <Card variant="worklist">
                <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-4 py-2.5">
                  <CardTitle id="dash-recent-invoices-heading">
                    {t("dashboard.sections.recentInvoicesTitle")}
                  </CardTitle>
                  <Link
                    href="/admin/invoices"
                    className="erp-type-navigation-label inline-flex items-center gap-0.5 text-[var(--accent-interactive)] hover:underline"
                  >
                    <span>{t("dashboard.sections.viewAllInvoices")}</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </CardHeader>
                <CardContent className="p-0">
                  {dashboard.recentInvoices.length === 0 ? (
                    <div className="p-4">
                      <EmptyState title={t("common.noData")} />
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
                            <th scope="col">{t("table.invoiceNumber")}</th>
                            <th scope="col" className="min-w-[160px]">
                              {t("table.customer")}
                            </th>
                            <th scope="col">{t("table.date")}</th>
                            <th scope="col">{t("table.status")}</th>
                            <th scope="col" className="text-end">
                              {t("table.total")}
                            </th>
                            <th scope="col" className="text-end">
                              {t("table.balance")}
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
                                  data-label={t("table.invoiceNumber")}
                                  className="font-mono font-medium whitespace-nowrap"
                                >
                                  <Link
                                    href="/admin/invoices"
                                    className="text-[var(--accent-interactive)] hover:underline"
                                  >
                                    {inv.invoiceNumber}
                                  </Link>
                                </td>
                                <td data-label={t("table.customer")} className="min-w-[160px]">
                                  <div
                                    className={`font-medium text-[var(--text-primary)] ${
                                      myanmarScriptClassName(customerLabel.primary) ?? ""
                                    }`.trim()}
                                  >
                                    {customerLabel.primary}
                                  </div>
                                  {customerLabel.secondary ? (
                                    <div className="erp-type-caption font-myanmar">
                                      {customerLabel.secondary}
                                    </div>
                                  ) : null}
                                </td>
                                <td
                                  data-label={t("table.date")}
                                  className="whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                                >
                                  {formatDisplayDate(inv.issuedAt, locale, tenant.timezone)}
                                </td>
                                <td data-label={t("table.status")}>
                                  <StatusBadge
                                    status={inv.status}
                                    label={localizeStatus(inv.status)}
                                  />
                                </td>
                                <td
                                  data-label={t("table.total")}
                                  className="text-end font-sans font-medium whitespace-nowrap tabular-nums"
                                >
                                  {formatMoneyDisplay(inv.grandTotal, currencyScale, currency)}
                                </td>
                                <td
                                  data-label={t("table.balance")}
                                  className={`text-end font-sans whitespace-nowrap tabular-nums ${
                                    hasBalance
                                      ? "font-semibold text-[var(--status-danger-fg)]"
                                      : "font-normal text-[var(--text-muted)]"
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
              <CardTitle id="counter-launchpad-heading" className="flex items-center gap-2">
                <ShoppingCart className="size-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>{t("dashboard.sections.quickLaunchpadTitle")}</span>
              </CardTitle>
              <CardDescription>{t("dashboard.sections.roleSafeNotice")}</CardDescription>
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
                      return (
                        <div
                          role="status"
                          aria-busy="true"
                          aria-label={t("actions.loading")}
                          data-testid="staff-dashboard-cash-loading"
                          className="flex min-h-[3.25rem] items-center justify-between gap-3 rounded-[var(--radius-card)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5"
                        >
                          <div className="space-y-1.5">
                            <div className="erp-skeleton-pulse h-3.5 w-44 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] motion-reduce:animate-none" />
                            <div className="erp-skeleton-pulse h-2.5 w-60 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] motion-reduce:animate-none" />
                          </div>
                          <div className="erp-skeleton-pulse h-7 w-24 shrink-0 rounded-[var(--radius-xs)] bg-[var(--bg-surface)] motion-reduce:animate-none" />
                          <span className="sr-only">{t("actions.loading")}</span>
                        </div>
                      );
                    }

                    if (ownSession) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="erp-type-table-cell flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3.5 py-2.5 text-[var(--status-success-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <Banknote className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {t("dashboard.ownSessionOpenNotice", {
                                  sessionNumber: ownSession.sessionNumber,
                                })}
                              </span>
                            </p>
                            <p className="opacity-90">
                              {t("dashboard.ownSessionMeta", {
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
                              data-erp-control
                              href="/admin/cash?tab=my-session"
                              className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--status-success-border)] bg-[var(--bg-surface)] px-2.5 py-1.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {t("cash.closeHandoverButton")}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    if (occupancy.state === "OCCUPIED_NO_FREE_DRAWER" && primaryOther) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="erp-type-table-cell flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3.5 py-2.5 text-[var(--status-danger-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <AlertTriangle className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {t("dashboard.drawerOccupiedNotice", {
                                  drawerCode: primaryOther.cashDrawerCode,
                                  drawerName: primaryOther.cashDrawerName,
                                  cashierName: primaryOther.cashierName,
                                  sessionNumber: primaryOther.sessionNumber,
                                })}
                              </span>
                            </p>
                            <p className="opacity-90">{t("cash.drawerOpenByOtherDesc")}</p>
                          </div>
                          {canInspectSessions || canOperateDrawer ? (
                            <Link
                              data-erp-control
                              href={canInspectSessions ? "/admin/cash?tab=sessions" : "/admin/cash"}
                              className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--status-danger-border)] bg-[var(--bg-surface)] px-2.5 py-1.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {canInspectSessions
                                ? t("cash.manageOpenSessionsButton")
                                : t("cash.viewCashDrawerButton")}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    if (occupancy.state === "PARTIALLY_OCCUPIED_HAS_FREE_DRAWER" && primaryOther) {
                      return (
                        <div
                          data-testid="staff-dashboard-cash-status"
                          className="erp-type-table-cell flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-info-border)] bg-[var(--status-info-bg)] px-3.5 py-2.5 text-[var(--status-info-fg)]"
                        >
                          <div className="space-y-0.5">
                            <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                              <Banknote className="size-4 shrink-0" aria-hidden="true" />
                              <span>
                                {t("dashboard.drawerPartiallyOccupiedNotice", {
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
                              data-erp-control
                              href="/admin/cash"
                              className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--status-info-border)] bg-[var(--bg-surface)] px-2.5 py-1.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                            >
                              {t("cash.openSessionButton")}
                            </Link>
                          ) : null}
                        </div>
                      );
                    }

                    return (
                      <div
                        data-testid="staff-dashboard-cash-status"
                        className="erp-type-table-cell flex flex-wrap items-center justify-between gap-2.5 rounded-[var(--radius-card)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3.5 py-2.5 text-[var(--status-warning-fg)]"
                      >
                        <div className="space-y-0.5">
                          <p className="flex flex-wrap items-center gap-1.5 font-semibold">
                            <Banknote className="size-4 shrink-0" aria-hidden="true" />
                            <span>
                              {pendingHandover
                                ? t("dashboard.pendingHandoverNotice", {
                                    title: t("cash.pendingHandoverTitle"),
                                    drawerCode: pendingHandover.cashDrawerCode,
                                    sessionNumber: pendingHandover.sessionNumber,
                                    cashierName: pendingHandover.cashierName,
                                  })
                                : t("cash.drawerClosedBanner")}
                            </span>
                          </p>
                        </div>
                        {canOperateDrawer ? (
                          <Link
                            data-erp-control
                            href="/admin/cash"
                            className="erp-type-button-label inline-flex min-h-[max(2rem,var(--target-size))] items-center rounded-[var(--radius-control-web)] border border-[var(--status-warning-border)] bg-[var(--bg-surface)] px-2.5 py-1.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]"
                          >
                            {t("cash.openSessionButton")}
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
                        <h3 className="erp-type-subsection-title">{t("actions.openPosCounter")}</h3>
                        <p className="erp-type-helper-text text-[var(--text-secondary)]">
                          {t("pages.pos.subtitle")}
                        </p>
                      </div>
                    </div>
                    <div className="erp-type-navigation-label mt-3 flex items-center justify-between pt-2 font-semibold text-[var(--accent-interactive)]">
                      <span>{t("nav.pos")}</span>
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
                          <h3 className="erp-type-subsection-title">
                            {t("dashboard.sections.openCustomersAction")}
                          </h3>
                          <p className="erp-type-helper-text mt-0.5 line-clamp-2 text-[var(--text-secondary)]">
                            {t("pages.customers.subtitle")}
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
                        <h3 className="erp-type-subsection-title">{t("nav.profile")}</h3>
                        <p className="erp-type-helper-text mt-0.5 line-clamp-2 text-[var(--text-secondary)]">
                          {t("pages.profile.subtitle")}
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
                            className="mt-0.5 size-4 shrink-0 text-[var(--text-secondary)] transition-colors motion-reduce:transition-none group-hover:text-[var(--accent-interactive)]"
                            aria-hidden="true"
                          />
                          <div className="min-w-0">
                            <p className="erp-type-body-strong">{t(`nav.${mod.key}`)}</p>
                            <p className="erp-type-helper-text mt-0.5 line-clamp-2 text-[var(--text-secondary)]">
                              {t(`pages.${mod.key}.subtitle`)}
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
    </div>
  );
}
