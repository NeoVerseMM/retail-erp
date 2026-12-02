"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import { CheckCircle2, ChevronRight } from "lucide-react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { formatMoneyDisplay, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";
import { cn } from "@/lib/utils";

export function DashboardMoneyFigure({
  amount,
  scale,
  currency,
  className,
}: {
  readonly amount: string;
  readonly scale: number;
  readonly currency: string;
  readonly className?: string;
}) {
  return (
    <span
      className={cn(
        "inline-flex flex-wrap items-baseline gap-x-1 font-sans tabular-nums",
        className,
      )}
    >
      <span>{formatMoneyDisplay(amount, scale, "")}</span>
      <span className="text-[clamp(0.625rem,0.68em,0.6875rem)] font-medium tracking-normal text-[var(--text-muted)]">
        {currency}
      </span>
    </span>
  );
}

export function useOwnerDashboardQuery({
  branchId,
  businessDate,
  enabled = true,
}: {
  readonly branchId: string;
  readonly businessDate: string;
  readonly enabled?: boolean;
}) {
  const { t } = useI18n();

  return useQuery({
    queryKey: ["owner-dashboard", { branchId, businessDate }],
    enabled,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/reports/owner-dashboard", {
        params: {
          query: {
            ...(branchId ? { branchId } : {}),
            ...(businessDate ? { businessDate } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("dashboard.loadOwnerOverviewError")));
      }
      return data;
    },
  });
}

type OwnerDashboardData = NonNullable<ReturnType<typeof useOwnerDashboardQuery>["data"]>;

interface AttentionRowItem {
  readonly id: string;
  readonly dotClass: string;
  readonly message: string;
  readonly href: string;
  readonly actionLabel: string;
}

function SummaryStatRow({
  label,
  value,
  emphasis = false,
  toneClass,
}: {
  readonly label: string;
  readonly value: string;
  readonly emphasis?: boolean;
  readonly toneClass?: string;
}) {
  return (
    <div className="flex items-baseline justify-between gap-3 text-xs leading-[1.45]">
      <span className="min-w-0 truncate text-[var(--text-secondary)]">{label}</span>
      <span
        className={cn(
          "shrink-0 font-sans whitespace-nowrap tabular-nums",
          emphasis
            ? "font-semibold text-[var(--text-primary)]"
            : "font-medium text-[var(--text-primary)]",
          toneClass,
        )}
      >
        {value}
      </span>
    </div>
  );
}

export function NeedsAttentionCard({
  data,
  isLoading,
  error,
  className,
}: {
  readonly data?: OwnerDashboardData;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly className?: string;
}) {
  const { locale, t } = useI18n();

  const hasCashVariance = data
    ? compareDecimal(data.cashControl.totalCashVariance, "0") !== 0
    : false;
  const openSessions = data ? data.sessions.filter((sess) => sess.status === "OPEN") : [];

  const pendingParts: string[] = [];
  if (data) {
    if (data.credit.pendingPurchaseApprovalsCount > 0) {
      pendingParts.push(
        t("dashboard.attentionPendingPoPart", {
          count: data.credit.pendingPurchaseApprovalsCount,
        }),
      );
    }
    if (data.inventory.pendingAdjustmentCount > 0) {
      pendingParts.push(
        t("dashboard.attentionPendingAdjPart", {
          count: data.inventory.pendingAdjustmentCount,
        }),
      );
    }
    if (data.inventory.openStockCountCount > 0) {
      pendingParts.push(
        t("dashboard.attentionPendingCountPart", {
          count: data.inventory.openStockCountCount,
        }),
      );
    }
  }

  const attentionRows: readonly AttentionRowItem[] = data
    ? [
        ...(hasCashVariance
          ? [
              {
                id: "cash-variance",
                dotClass: "bg-[var(--status-danger-fg)]",
                message: t("dashboard.attentionCashVariance", {
                  amount: formatMoneyDisplay(
                    data.cashControl.totalCashVariance,
                    data.currencyScale,
                    data.currency,
                  ),
                  count: data.sessions.length,
                }),
                href: "/admin/cash",
                actionLabel: t("dashboard.attentionCashVarianceAction"),
              },
            ]
          : []),
        ...(data.cashControl.unreviewedSessionCount > 0 ||
        data.cashControl.closingStatus === "REOPENED"
          ? [
              {
                id: "daily-closing",
                dotClass: "bg-[var(--status-warning-fg)]",
                message:
                  data.cashControl.closingStatus === "REOPENED"
                    ? t("dashboard.attentionDailyClosingReopened")
                    : t("dashboard.attentionUnreviewedSessions", {
                        count: data.cashControl.unreviewedSessionCount,
                      }),
                href: "/admin/cash",
                actionLabel: t("dashboard.attentionClosingAction"),
              },
            ]
          : []),
        ...(pendingParts.length > 0
          ? [
              {
                id: "pending-approvals",
                dotClass: "bg-[var(--status-warning-fg)]",
                message: t("dashboard.attentionPendingSuffix", {
                  items: pendingParts.join(", "),
                }),
                href:
                  data.credit.pendingPurchaseApprovalsCount > 0
                    ? "/admin/purchases"
                    : "/admin/inventory",
                actionLabel: t("dashboard.attentionApprovalsAction"),
              },
            ]
          : []),
        ...(data.inventory.outOfStockCount > 0 || data.inventory.lowStockCount > 0
          ? [
              {
                id: "inventory-stock",
                dotClass:
                  data.inventory.outOfStockCount > 0
                    ? "bg-[var(--status-danger-fg)]"
                    : "bg-[var(--status-warning-fg)]",
                message:
                  data.inventory.outOfStockCount > 0 && data.inventory.lowStockCount > 0
                    ? t("dashboard.attentionInventoryStock", {
                        outCount: data.inventory.outOfStockCount,
                        lowCount: data.inventory.lowStockCount,
                      })
                    : data.inventory.outOfStockCount > 0
                      ? t("dashboard.attentionInventoryOutOnly", {
                          outCount: data.inventory.outOfStockCount,
                        })
                      : t("dashboard.attentionInventoryLowOnly", {
                          lowCount: data.inventory.lowStockCount,
                        }),
                href: "/admin/inventory",
                actionLabel: t("dashboard.attentionInventoryAction"),
              },
            ]
          : []),
        ...(data.credit.overdueInvoiceCount > 0
          ? [
              {
                id: "overdue-ar",
                dotClass: "bg-[var(--status-danger-fg)]",
                message: t("dashboard.attentionOverdueAr", {
                  count: data.credit.overdueInvoiceCount,
                  amount: formatMoneyDisplay(
                    data.credit.overdueArTotal,
                    data.currencyScale,
                    data.currency,
                  ),
                }),
                href: "/admin/payments",
                actionLabel: t("dashboard.attentionOverdueArAction"),
              },
            ]
          : []),
        ...(data.credit.overdueSupplierCount > 0 ||
        compareDecimal(data.credit.dueIn7DaysApTotal, "0") > 0
          ? [
              {
                id: "supplier-ap",
                dotClass:
                  data.credit.overdueSupplierCount > 0
                    ? "bg-[var(--status-danger-fg)]"
                    : "bg-[var(--status-warning-fg)]",
                message: t("dashboard.attentionSupplierAp", {
                  due7d: formatMoneyDisplay(
                    data.credit.dueIn7DaysApTotal,
                    data.currencyScale,
                    data.currency,
                  ),
                  overdue: formatMoneyDisplay(
                    data.credit.overdueApTotal,
                    data.currencyScale,
                    data.currency,
                  ),
                  supplierCount: data.credit.overdueSupplierCount,
                }),
                href: "/admin/purchases",
                actionLabel: t("dashboard.attentionSupplierApAction"),
              },
            ]
          : []),
        ...(openSessions.length > 0
          ? [
              {
                id: "open-drawers",
                dotClass: "bg-[var(--accent-interactive)]",
                message:
                  openSessions.length === 1
                    ? t("dashboard.attentionOpenDrawerSingle", {
                        drawers: openSessions
                          .map((sess) => `${sess.drawerCode} · ${sess.cashierName}`)
                          .join(", "),
                      })
                    : t("dashboard.attentionOpenDrawers", {
                        count: openSessions.length,
                        drawers: openSessions
                          .map((sess) => `${sess.drawerCode} · ${sess.cashierName}`)
                          .join(", "),
                      }),
                href: "/admin/cash?tab=sessions",
                actionLabel: t("dashboard.attentionOpenDrawersAction"),
              },
            ]
          : []),
      ]
    : [];

  return (
    <Card
      variant="worklist"
      data-testid="owner-overview-alerts"
      className={cn("flex h-full flex-col", className)}
    >
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-2 sm:px-4 sm:py-2.5">
        <CardTitle className="text-sm font-semibold">
          {t("dashboard.needsAttentionTitle")}
        </CardTitle>
        {data && attentionRows.length > 0 ? (
          <span className="rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)] px-2 py-0.5 font-sans text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
            {attentionRows.length}
          </span>
        ) : null}
      </CardHeader>
      <CardContent className="flex-1 p-0">
        {error ? (
          <div className="p-4">
            <Alert variant="destructive">
              <AlertTitle>{t("dashboard.ownerOverviewUnavailable")}</AlertTitle>
              <AlertDescription>{error.message}</AlertDescription>
            </Alert>
          </div>
        ) : isLoading && !data ? (
          <div className="divide-y divide-[var(--border-subtle)]">
            {Array.from({ length: 3 }, (_, idx) => (
              <div key={`alert-skel-${idx}`} className="space-y-1.5 px-4 py-3">
                <div className="h-3.5 w-4/5 animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
                <div className="h-3 w-24 animate-pulse rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] motion-reduce:animate-none" />
              </div>
            ))}
          </div>
        ) : data && attentionRows.length === 0 ? (
          <div className="flex items-start gap-2.5 px-4 py-4 text-xs leading-[1.45] text-[var(--text-secondary)]">
            <CheckCircle2
              className="mt-0.5 size-4 shrink-0 text-[var(--status-success-fg)]"
              aria-hidden="true"
            />
            <span>
              {t("dashboard.needsAttentionAllClear", {
                date: formatDisplayDate(data.businessDate, locale, data.timezone),
              })}
            </span>
          </div>
        ) : (
          <ul className="divide-y divide-[var(--border-subtle)]">
            {attentionRows.map((row) => (
              <li key={row.id}>
                <Link
                  href={row.href}
                  className="group flex items-start gap-2.5 px-3 py-2.5 transition-colors motion-reduce:transition-none hover:bg-[var(--bg-surface-muted)]/60 sm:px-4 sm:py-3"
                >
                  <span
                    aria-hidden="true"
                    className={cn(
                      "mt-[5px] size-2 shrink-0 rounded-full [html[data-locale=MY]_&]:mt-[7px]",
                      row.dotClass,
                    )}
                  />
                  <div className="flex min-w-0 flex-1 flex-col gap-1 sm:flex-row sm:items-center sm:justify-between sm:gap-3 xl:flex-col xl:items-start xl:gap-1">
                    <span className="text-xs leading-[1.45] text-[var(--text-primary)]">
                      {row.message}
                    </span>
                    <span className="inline-flex shrink-0 items-center gap-0.5 text-[11px] font-medium text-[var(--accent-interactive)] group-hover:underline">
                      <span>{row.actionLabel}</span>
                      <ChevronRight
                        className="size-3.5 transition-transform group-hover:translate-x-0.5 motion-reduce:transition-none"
                        aria-hidden="true"
                      />
                    </span>
                  </div>
                </Link>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  );
}

export function TodaysOperationsCard({
  data,
  isLoading,
  error,
  businessDate,
  onBusinessDateChange,
}: {
  readonly data?: OwnerDashboardData;
  readonly isLoading: boolean;
  readonly error: Error | null;
  readonly businessDate: string;
  readonly onBusinessDateChange: (next: string) => void;
}) {
  const { locale, t, localizeStatus } = useI18n();

  const hasCashVariance = data
    ? compareDecimal(data.cashControl.totalCashVariance, "0") !== 0
    : false;
  const hasOverdueAr = data ? data.credit.overdueInvoiceCount > 0 : false;
  const hasOverdueAp = data ? compareDecimal(data.credit.overdueApTotal, "0") > 0 : false;

  return (
    <section aria-label={t("dashboard.todaysCashTitle")} data-testid="owner-overview-section">
      <Card variant="worklist">
        <CardHeader className="flex flex-col gap-2 border-b border-[var(--border-subtle)] px-3 py-2.5 sm:flex-row sm:items-center sm:justify-between sm:gap-2.5 sm:px-4 sm:py-3">
          <div className="min-w-0 space-y-0.5 text-left">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="text-sm font-semibold">
                {t("dashboard.todaysCashTitle")}
              </CardTitle>
              {data ? (
                <StatusBadge
                  status={data.cashControl.closingStatus}
                  label={t("dashboard.closingStatusBadge", {
                    status: localizeStatus(data.cashControl.closingStatus),
                  })}
                />
              ) : null}
            </div>
            <CardDescription className="text-xs text-[var(--text-muted)]">
              {data
                ? t("dashboard.todaysCashDateMeta", {
                    date: formatDisplayDate(data.businessDate, locale, data.timezone),
                    timezone: data.timezone,
                  })
                : t("dashboard.todaysCashDescFallback")}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-1.5 sm:shrink-0">
            <label className="flex items-center">
              <span className="sr-only">{t("dashboard.businessDateLabel")}</span>
              <Input
                type="date"
                aria-label={t("dashboard.businessDateLabel")}
                value={businessDate || data?.businessDate || ""}
                onChange={(event) => onBusinessDateChange(event.target.value)}
                className="h-8 w-36 font-sans text-xs tabular-nums"
              />
            </label>
            {businessDate ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => onBusinessDateChange("")}
                className="h-8 px-2 text-xs"
              >
                {t("common.today")}
              </Button>
            ) : null}
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hover:bg-[var(--bg-surface-muted)]"
            >
              <Link href="/admin/cash?tab=daily-closing">{t("cash.tabDailyClosing")}</Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {error ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>{t("dashboard.ownerOverviewUnavailable")}</AlertTitle>
                <AlertDescription>{error.message}</AlertDescription>
              </Alert>
            </div>
          ) : isLoading && !data ? (
            <div className="p-4">
              <TableSkeleton rows={3} columns={4} label={t("dashboard.loadingDailyOperations")} />
            </div>
          ) : data ? (
            <>
              <div className="grid grid-cols-1 divide-y divide-[var(--border-subtle)] md:grid-cols-3 md:divide-x md:divide-y-0">
                <div className="space-y-2.5 px-3 py-3 sm:px-4 sm:py-3.5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t("dashboard.todaysSalesLabel", { count: data.sales.invoiceCount })}
                    </p>
                    <p className="text-[clamp(0.95rem,2.2vw,1.125rem)] font-semibold tracking-tight text-[var(--text-primary)]">
                      <DashboardMoneyFigure
                        amount={data.sales.netSales}
                        scale={data.currencyScale}
                        currency={data.currency}
                      />
                    </p>
                  </div>
                  <div className="space-y-1 border-t border-[var(--border-subtle)]/70 pt-2">
                    <SummaryStatRow
                      label={t("status.CASH")}
                      value={formatMoneyDisplay(
                        data.sales.cashSales,
                        data.currencyScale,
                        data.currency,
                      )}
                    />
                    <SummaryStatRow
                      label={t("status.MMQR")}
                      value={formatMoneyDisplay(
                        data.sales.mmqrSales,
                        data.currencyScale,
                        data.currency,
                      )}
                    />
                    <SummaryStatRow
                      label={t("pos.quickPayChips.KPAY")}
                      value={formatMoneyDisplay(
                        data.sales.kpaySales,
                        data.currencyScale,
                        data.currency,
                      )}
                    />
                    <SummaryStatRow
                      label={t("dashboard.creditSalesShort")}
                      value={formatMoneyDisplay(
                        data.sales.creditSales,
                        data.currencyScale,
                        data.currency,
                      )}
                    />
                    <SummaryStatRow
                      label={t("dashboard.collectionsShort")}
                      value={formatMoneyDisplay(
                        data.sales.customerCollections,
                        data.currencyScale,
                        data.currency,
                      )}
                    />
                  </div>
                </div>

                <div className="space-y-2.5 px-3 py-3 sm:px-4 sm:py-3.5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t("dashboard.cashControlLabel")}
                    </p>
                    <p
                      className={cn(
                        "text-[clamp(0.95rem,2.2vw,1.125rem)] font-semibold tracking-tight",
                        hasCashVariance
                          ? "text-[var(--status-danger-fg)]"
                          : "text-[var(--status-success-fg)]",
                      )}
                    >
                      <DashboardMoneyFigure
                        amount={data.cashControl.totalCashVariance}
                        scale={data.currencyScale}
                        currency={data.currency}
                      />
                    </p>
                  </div>
                  <div className="space-y-1 border-t border-[var(--border-subtle)]/70 pt-2">
                    <SummaryStatRow
                      label={t("dashboard.openSessionsLabel")}
                      value={String(data.cashControl.openSessionsCount)}
                      emphasis
                    />
                    <SummaryStatRow
                      label={t("dashboard.closedSessionsLabel")}
                      value={String(data.cashControl.closedSessionsCount)}
                      emphasis
                    />
                    <SummaryStatRow
                      label={t("dashboard.awaitingReviewLabel")}
                      value={String(data.cashControl.unreviewedSessionCount)}
                      emphasis
                      toneClass={
                        data.cashControl.unreviewedSessionCount > 0
                          ? "text-[var(--status-warning-fg)]"
                          : undefined
                      }
                    />
                  </div>
                </div>

                <div className="space-y-2.5 px-3 py-3 sm:px-4 sm:py-3.5">
                  <div className="space-y-0.5">
                    <p className="text-[11px] font-medium text-[var(--text-muted)]">
                      {t("dashboard.dailyControlsLabel")}
                    </p>
                    <div className="flex flex-wrap items-baseline gap-x-2">
                      <p
                        className={cn(
                          "text-[clamp(0.95rem,2.2vw,1.125rem)] font-semibold tracking-tight",
                          hasOverdueAr
                            ? "text-[var(--status-danger-fg)]"
                            : "text-[var(--text-primary)]",
                        )}
                      >
                        <DashboardMoneyFigure
                          amount={data.credit.overdueArTotal}
                          scale={data.currencyScale}
                          currency={data.currency}
                        />
                      </p>
                      <span
                        className={cn(
                          "text-[11px] font-medium",
                          hasOverdueAr
                            ? "text-[var(--status-danger-fg)]"
                            : "text-[var(--text-muted)]",
                        )}
                      >
                        {hasOverdueAr
                          ? t("dashboard.overdueInvoicesDetail", {
                              count: data.credit.overdueInvoiceCount,
                            })
                          : t("dashboard.allCurrentLabel")}
                      </span>
                    </div>
                  </div>
                  <div className="space-y-1 border-t border-[var(--border-subtle)]/70 pt-2">
                    <SummaryStatRow
                      label={t("dashboard.openSupplierApLabel")}
                      value={formatMoneyDisplay(
                        data.credit.totalOpenAp,
                        data.currencyScale,
                        data.currency,
                      )}
                      toneClass={hasOverdueAp ? "text-[var(--status-danger-fg)]" : undefined}
                    />
                    {hasOverdueAp ? (
                      <SummaryStatRow
                        label={t("dashboard.openOverdueApLabel")}
                        value={t("dashboard.overdueSupplierApSuffix", {
                          amount: formatMoneyDisplay(
                            data.credit.overdueApTotal,
                            data.currencyScale,
                            data.currency,
                          ),
                        })}
                        toneClass="text-[var(--status-danger-fg)]"
                      />
                    ) : null}
                    <SummaryStatRow
                      label={t("dashboard.lowOutStockLabel")}
                      value={`${data.inventory.lowStockCount} / ${data.inventory.outOfStockCount}`}
                      emphasis
                      toneClass={
                        data.inventory.outOfStockCount > 0
                          ? "text-[var(--status-danger-fg)]"
                          : data.inventory.lowStockCount > 0
                            ? "text-[var(--status-warning-fg)]"
                            : undefined
                      }
                    />
                    <SummaryStatRow
                      label={t("dashboard.pendingAdjustmentsLabel")}
                      value={String(data.inventory.pendingAdjustmentCount)}
                      emphasis
                    />
                    <SummaryStatRow
                      label={t("dashboard.openStockCountsLabel")}
                      value={String(data.inventory.openStockCountCount)}
                      emphasis
                    />
                    <SummaryStatRow
                      label={t("dashboard.posPendingApprovalLabel")}
                      value={String(data.credit.pendingPurchaseApprovalsCount)}
                      emphasis
                    />
                  </div>
                </div>
              </div>

              <div className="border-t border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <h3
                    id="owner-sessions-heading"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {t("dashboard.cashierSessionsHeading", { count: data.sessions.length })}
                  </h3>
                  <Link
                    href="/admin/cash?tab=sessions"
                    className="inline-flex items-center gap-0.5 text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                  >
                    <span>{t("dashboard.manageCashSessionsLink")}</span>
                    <ChevronRight className="size-3.5" aria-hidden="true" />
                  </Link>
                </div>

                {data.sessions.length === 0 ? (
                  <div className="px-4 pb-3.5">
                    <EmptyState
                      title={t("dashboard.noSessionsTitle")}
                      description={t("dashboard.noSessionsDesc")}
                    />
                  </div>
                ) : (
                  <ResponsiveTableWrapper headingId="owner-sessions-heading" mode="scroll" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th scope="col">{t("table.sessionNumber")}</th>
                          <th scope="col">{t("table.cashier")}</th>
                          <th scope="col">{t("table.drawer")}</th>
                          <th scope="col">{t("table.status")}</th>
                          <th scope="col" className="text-end">
                            {t("table.openingFloat")}
                          </th>
                          <th scope="col" className="text-end">
                            {t("table.expected")}
                          </th>
                          <th scope="col" className="text-end">
                            {t("table.actual")}
                          </th>
                          <th scope="col" className="text-end">
                            {t("table.variance")}
                          </th>
                          <th scope="col">{t("table.reason")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.sessions.map((sess) => {
                          const sessHasVariance =
                            typeof sess.cashVariance === "string" &&
                            compareDecimal(sess.cashVariance, "0") !== 0;
                          return (
                            <tr key={sess.sessionId}>
                              <td
                                data-label={t("table.sessionNumber")}
                                className="font-mono text-xs font-medium whitespace-nowrap text-[var(--text-primary)]"
                              >
                                {sess.sessionNumber}
                              </td>
                              <td data-label={t("table.cashier")} className="text-xs">
                                {sess.cashierName}
                              </td>
                              <td data-label={t("table.drawer")} className="text-xs">
                                {sess.drawerCode} — {sess.drawerName}
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge
                                  status={sess.status}
                                  label={localizeStatus(sess.status)}
                                />
                              </td>
                              <td
                                data-label={t("table.openingFloat")}
                                className="text-end font-sans text-xs whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyDisplay(
                                  sess.openingFloat,
                                  data.currencyScale,
                                  data.currency,
                                )}
                              </td>
                              <td
                                data-label={t("table.expected")}
                                className="text-end font-sans text-xs whitespace-nowrap tabular-nums"
                              >
                                {typeof sess.expectedClosingCash === "string"
                                  ? formatMoneyDisplay(
                                      sess.expectedClosingCash,
                                      data.currencyScale,
                                      data.currency,
                                    )
                                  : "—"}
                              </td>
                              <td
                                data-label={t("table.actual")}
                                className="text-end font-sans text-xs whitespace-nowrap tabular-nums"
                              >
                                {typeof sess.actualClosingCash === "string"
                                  ? formatMoneyDisplay(
                                      sess.actualClosingCash,
                                      data.currencyScale,
                                      data.currency,
                                    )
                                  : "—"}
                              </td>
                              <td
                                data-label={t("table.variance")}
                                className={cn(
                                  "text-end font-sans text-xs font-semibold whitespace-nowrap tabular-nums",
                                  sessHasVariance
                                    ? "text-[var(--status-danger-fg)]"
                                    : "text-[var(--text-secondary)]",
                                )}
                              >
                                {typeof sess.cashVariance === "string"
                                  ? formatMoneyDisplay(
                                      sess.cashVariance,
                                      data.currencyScale,
                                      data.currency,
                                    )
                                  : "—"}
                              </td>
                              <td
                                data-label={t("table.reason")}
                                className="text-xs text-[var(--text-secondary)]"
                              >
                                {sess.varianceReason ?? "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </div>
            </>
          ) : null}
        </CardContent>
      </Card>
    </section>
  );
}

interface OwnerOverviewSectionProps {
  readonly branchId: string;
}

export function OwnerOverviewSection({ branchId }: OwnerOverviewSectionProps) {
  const [businessDate, setBusinessDate] = useState("");
  const ownerDashboardQuery = useOwnerDashboardQuery({ branchId, businessDate });

  return (
    <div className="space-y-3.5">
      <NeedsAttentionCard
        data={ownerDashboardQuery.data}
        isLoading={ownerDashboardQuery.isLoading}
        error={ownerDashboardQuery.error}
      />
      <TodaysOperationsCard
        data={ownerDashboardQuery.data}
        isLoading={ownerDashboardQuery.isLoading}
        error={ownerDashboardQuery.error}
        businessDate={businessDate}
        onBusinessDateChange={setBusinessDate}
      />
    </div>
  );
}
