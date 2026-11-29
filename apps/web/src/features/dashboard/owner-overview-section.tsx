"use client";

import Link from "next/link";
import { useState } from "react";
import { useQuery } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  ArrowRight,
  Banknote,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Clock,
  Package,
  Receipt,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { EmptyState, MetricStrip, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { formatMoneyDisplay, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate } from "@/lib/date-format";

interface OwnerOverviewSectionProps {
  readonly branchId: string;
}

interface AttentionRowItem {
  readonly id: string;
  readonly icon: typeof AlertTriangle;
  readonly toneClass: string;
  readonly message: string;
  readonly href: string;
  readonly actionLabel: string;
}

export function OwnerOverviewSection({ branchId }: OwnerOverviewSectionProps) {
  const { locale, t, localizeStatus } = useI18n();
  const d = t.modules.dashboard;
  const [businessDate, setBusinessDate] = useState("");

  const ownerDashboardQuery = useQuery({
    queryKey: ["owner-dashboard", { branchId, businessDate }],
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
        throw new Error(extractApiErrorMessage(error, d.loadOwnerOverviewError));
      }
      return data;
    },
  });

  const data = ownerDashboardQuery.data;
  const hasCashVariance = data
    ? compareDecimal(data.cashControl.totalCashVariance, "0") !== 0
    : false;
  const openSessions = data ? data.sessions.filter((sess) => sess.status === "OPEN") : [];

  const attentionRows: readonly AttentionRowItem[] = data
    ? [
        ...(hasCashVariance
          ? [
              {
                id: "cash-variance",
                icon: ShieldAlert,
                toneClass: "text-[var(--status-danger-fg)]",
                message: formatMessage(d.attentionCashVariance, {
                  amount: formatMoneyDisplay(
                    data.cashControl.totalCashVariance,
                    data.currencyScale,
                    data.currency,
                  ),
                  count: data.sessions.length,
                }),
                href: "/admin/cash",
                actionLabel: d.attentionCashVarianceAction,
              },
            ]
          : []),
        ...(data.cashControl.unreviewedSessionCount > 0 ||
        data.cashControl.closingStatus === "REOPENED"
          ? [
              {
                id: "daily-closing",
                icon: ClipboardCheck,
                toneClass: "text-[var(--status-warning-fg)]",
                message:
                  data.cashControl.closingStatus === "REOPENED"
                    ? d.attentionDailyClosingReopened
                    : formatMessage(d.attentionUnreviewedSessions, {
                        count: data.cashControl.unreviewedSessionCount,
                      }),
                href: "/admin/cash",
                actionLabel: d.attentionClosingAction,
              },
            ]
          : []),
        ...(data.credit.pendingPurchaseApprovalsCount > 0 ||
        data.inventory.pendingAdjustmentCount > 0 ||
        data.inventory.openStockCountCount > 0
          ? [
              {
                id: "pending-approvals",
                icon: Clock,
                toneClass: "text-[var(--status-warning-fg)]",
                message: formatMessage(d.attentionPendingApprovals, {
                  poCount: data.credit.pendingPurchaseApprovalsCount,
                  adjustmentCount: data.inventory.pendingAdjustmentCount,
                  stockCountCount: data.inventory.openStockCountCount,
                }),
                href:
                  data.credit.pendingPurchaseApprovalsCount > 0
                    ? "/admin/purchases"
                    : "/admin/inventory",
                actionLabel: d.attentionApprovalsAction,
              },
            ]
          : []),
        ...(data.inventory.outOfStockCount > 0 || data.inventory.lowStockCount > 0
          ? [
              {
                id: "inventory-stock",
                icon: Package,
                toneClass:
                  data.inventory.outOfStockCount > 0
                    ? "text-[var(--status-danger-fg)]"
                    : "text-[var(--status-warning-fg)]",
                message: formatMessage(d.attentionInventoryStock, {
                  outCount: data.inventory.outOfStockCount,
                  lowCount: data.inventory.lowStockCount,
                }),
                href: "/admin/inventory",
                actionLabel: d.attentionInventoryAction,
              },
            ]
          : []),
        ...(data.credit.overdueInvoiceCount > 0
          ? [
              {
                id: "overdue-ar",
                icon: AlertTriangle,
                toneClass: "text-[var(--status-danger-fg)]",
                message: formatMessage(d.attentionOverdueAr, {
                  count: data.credit.overdueInvoiceCount,
                  amount: formatMoneyDisplay(
                    data.credit.overdueArTotal,
                    data.currencyScale,
                    data.currency,
                  ),
                }),
                href: "/admin/payments",
                actionLabel: d.attentionOverdueArAction,
              },
            ]
          : []),
        ...(data.credit.overdueSupplierCount > 0 ||
        compareDecimal(data.credit.dueIn7DaysApTotal, "0") > 0
          ? [
              {
                id: "supplier-ap",
                icon: Wallet,
                toneClass:
                  data.credit.overdueSupplierCount > 0
                    ? "text-[var(--status-danger-fg)]"
                    : "text-[var(--status-warning-fg)]",
                message: formatMessage(d.attentionSupplierAp, {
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
                actionLabel: d.attentionSupplierApAction,
              },
            ]
          : []),
        ...(openSessions.length > 0
          ? [
              {
                id: "open-drawers",
                icon: Banknote,
                toneClass: "text-[var(--accent-interactive)]",
                message: formatMessage(d.attentionOpenDrawers, {
                  count: openSessions.length,
                  drawers: openSessions
                    .map((sess) => `${sess.drawerCode} · ${sess.cashierName}`)
                    .join(", "),
                }),
                href: "/admin/cash?tab=sessions",
                actionLabel: d.attentionOpenDrawersAction,
              },
            ]
          : []),
      ]
    : [];

  return (
    <section
      aria-label={d.todaysCashSectionAria}
      data-testid="owner-overview-section"
      className="space-y-3.5"
    >
      {data ? (
        <Card variant="worklist" data-testid="owner-overview-alerts">
          <CardHeader className="flex flex-row items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle className="flex items-center gap-2 text-sm sm:text-base">
              <AlertTriangle
                className={`size-4 shrink-0 ${
                  attentionRows.length > 0
                    ? "text-[var(--status-warning-fg)]"
                    : "text-[var(--status-success-fg)]"
                }`}
                aria-hidden="true"
              />
              <span>{d.needsAttentionTitle}</span>
            </CardTitle>
            {attentionRows.length > 0 ? (
              <span className="erp-surface-subtle rounded-[var(--radius-pill)] px-2 py-0.5 text-[11px] font-semibold text-[var(--text-secondary)] tabular-nums">
                {attentionRows.length}
              </span>
            ) : null}
          </CardHeader>
          <CardContent className="p-0">
            {attentionRows.length === 0 ? (
              <div className="flex items-center gap-2 px-4 py-3 text-xs text-[var(--text-secondary)]">
                <CheckCircle2
                  className="size-4 shrink-0 text-[var(--status-success-fg)]"
                  aria-hidden="true"
                />
                <span>
                  {formatMessage(d.needsAttentionAllClear, {
                    date: formatDisplayDate(data.businessDate, locale, data.timezone),
                  })}
                </span>
              </div>
            ) : (
              <ul className="divide-y divide-[var(--border-subtle)]">
                {attentionRows.map((row) => {
                  const RowIcon = row.icon;
                  return (
                    <li
                      key={row.id}
                      className="flex flex-wrap items-center justify-between gap-2.5 px-4 py-2.5 sm:flex-nowrap"
                    >
                      <div className="flex min-w-0 items-start gap-2.5 sm:items-center">
                        <RowIcon
                          className={`mt-0.5 size-4 shrink-0 sm:mt-0 ${row.toneClass}`}
                          aria-hidden="true"
                        />
                        <span className="text-xs leading-snug text-[var(--text-primary)]">
                          {row.message}
                        </span>
                      </div>
                      <Button
                        asChild
                        variant="outline"
                        size="sm"
                        className="shrink-0 hover:bg-[var(--bg-surface-muted)]"
                      >
                        <Link href={row.href}>
                          <span>{row.actionLabel}</span>
                          <ArrowRight className="size-3.5" aria-hidden="true" />
                        </Link>
                      </Button>
                    </li>
                  );
                })}
              </ul>
            )}
          </CardContent>
        </Card>
      ) : null}

      <Card variant="worklist">
        <CardHeader className="flex flex-col gap-2 border-b border-[var(--border-subtle)] py-3 sm:flex-row sm:items-center sm:justify-between">
          <div className="min-w-0 space-y-0.5 text-left">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm sm:text-base">
              <ClipboardCheck
                className="size-4 shrink-0 text-[var(--accent-interactive)]"
                aria-hidden="true"
              />
              <span>{d.todaysCashTitle}</span>
              {data ? (
                <StatusBadge
                  status={data.cashControl.closingStatus}
                  label={formatMessage(d.closingStatusBadge, {
                    status: localizeStatus(data.cashControl.closingStatus),
                  })}
                />
              ) : null}
            </CardTitle>
            <CardDescription>
              {data
                ? formatMessage(d.todaysCashDescWithDate, {
                    date: formatDisplayDate(data.businessDate, locale, data.timezone),
                    timezone: data.timezone,
                  })
                : d.todaysCashDescFallback}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2 sm:shrink-0">
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Calendar className="size-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="sr-only">{d.businessDateLabel}</span>
              <Input
                type="date"
                aria-label={d.businessDateLabel}
                value={businessDate || data?.businessDate || ""}
                onChange={(event) => setBusinessDate(event.target.value)}
                className="h-8 w-36 font-mono text-xs"
              />
            </label>
            {businessDate ? (
              <Button
                type="button"
                size="sm"
                variant="ghost"
                onClick={() => setBusinessDate("")}
                className="h-8 px-2 text-xs"
              >
                {d.todayButton}
              </Button>
            ) : null}
            <Button
              asChild
              variant="outline"
              size="sm"
              className="hover:bg-[var(--bg-surface-muted)]"
            >
              <Link href="/admin/cash?tab=daily-closing">{t.cash.tabDailyClosing}</Link>
            </Button>
          </div>
        </CardHeader>

        <CardContent className="p-0">
          {ownerDashboardQuery.error ? (
            <div className="p-4">
              <Alert variant="destructive">
                <AlertTitle>{d.ownerOverviewUnavailable}</AlertTitle>
                <AlertDescription>{ownerDashboardQuery.error.message}</AlertDescription>
              </Alert>
            </div>
          ) : ownerDashboardQuery.isLoading && !data ? (
            <div className="p-4">
              <TableSkeleton rows={3} columns={4} label={d.loadingDailyOperations} />
            </div>
          ) : data ? (
            <>
              <MetricStrip
                bare
                ariaLabel={d.todaysCashTitle}
                columnsClassName="grid-cols-2 lg:grid-cols-4"
                items={[
                  {
                    id: "owner-sales-tender",
                    label: formatMessage(d.salesTenderLabel, { count: data.sales.invoiceCount }),
                    value: formatMoneyDisplay(
                      data.sales.netSales,
                      data.currencyScale,
                      data.currency,
                    ),
                    tone: "neutral",
                    icon: <Receipt className="size-3.5" />,
                    detail: (
                      <span className="mt-1 flex flex-col gap-0.5 whitespace-normal tabular-nums">
                        <span className="flex justify-between gap-2">
                          <span>{d.cashSalesShort}</span>
                          <span className="font-mono">
                            {formatMoneyDisplay(
                              data.sales.cashSales,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.mmqrKpayShort}</span>
                          <span className="font-mono">
                            {formatMoneyDisplay(data.sales.mmqrSales, data.currencyScale, "")} /{" "}
                            {formatMoneyDisplay(
                              data.sales.kpaySales,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.creditSalesShort}</span>
                          <span className="font-mono">
                            {formatMoneyDisplay(
                              data.sales.creditSales,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.collectionsShort}</span>
                          <span className="font-mono">
                            {formatMoneyDisplay(
                              data.sales.customerCollections,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                      </span>
                    ),
                  },
                  {
                    id: "owner-cash-control",
                    label: d.cashControlLabel,
                    value: formatMoneyDisplay(
                      data.cashControl.totalCashVariance,
                      data.currencyScale,
                      data.currency,
                    ),
                    tone: hasCashVariance ? "danger" : "success",
                    icon: <Banknote className="size-3.5" />,
                    detail: (
                      <span className="mt-1 flex flex-col gap-0.5 whitespace-normal tabular-nums">
                        <span className="flex justify-between gap-2">
                          <span>{d.openSessionsLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.cashControl.openSessionsCount}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.closedSessionsLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.cashControl.closedSessionsCount}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.awaitingReviewLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.cashControl.unreviewedSessionCount}
                          </span>
                        </span>
                      </span>
                    ),
                  },
                  {
                    id: "owner-inventory-counts",
                    label: formatMessage(d.inventoryCountsLabel, {
                      count: data.inventory.totalSkus,
                    }),
                    value: formatMoneyDisplay(
                      data.inventory.totalWacValue,
                      data.currencyScale,
                      data.currency,
                    ),
                    tone:
                      data.inventory.outOfStockCount > 0
                        ? "danger"
                        : data.inventory.lowStockCount > 0
                          ? "warning"
                          : "neutral",
                    icon: <Package className="size-3.5" />,
                    detail: (
                      <span className="mt-1 flex flex-col gap-0.5 whitespace-normal tabular-nums">
                        <span className="flex justify-between gap-2">
                          <span>{d.lowOutStockLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.inventory.lowStockCount} / {data.inventory.outOfStockCount}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.pendingAdjustmentsLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.inventory.pendingAdjustmentCount}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.openStockCountsLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.inventory.openStockCountCount}
                          </span>
                        </span>
                      </span>
                    ),
                  },
                  {
                    id: "owner-ar-ap",
                    label: d.arApLabel,
                    value: formatMoneyDisplay(
                      data.credit.totalOpenAr,
                      data.currencyScale,
                      data.currency,
                    ),
                    tone:
                      data.credit.overdueInvoiceCount > 0 ||
                      compareDecimal(data.credit.overdueApTotal, "0") > 0
                        ? "warning"
                        : "neutral",
                    icon: <Wallet className="size-3.5" />,
                    detail: (
                      <span className="mt-1 flex flex-col gap-0.5 whitespace-normal tabular-nums">
                        <span className="flex justify-between gap-2">
                          <span>
                            {formatMessage(d.overdueArLabel, {
                              count: data.credit.overdueInvoiceCount,
                            })}
                          </span>
                          <span className="font-mono">
                            {formatMoneyDisplay(
                              data.credit.overdueArTotal,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.openOverdueApLabel}</span>
                          <span className="font-mono">
                            {formatMoneyDisplay(data.credit.totalOpenAp, data.currencyScale, "")} /{" "}
                            {formatMoneyDisplay(
                              data.credit.overdueApTotal,
                              data.currencyScale,
                              data.currency,
                            )}
                          </span>
                        </span>
                        <span className="flex justify-between gap-2">
                          <span>{d.posPendingApprovalLabel}</span>
                          <span className="font-mono font-semibold">
                            {data.credit.pendingPurchaseApprovalsCount}
                          </span>
                        </span>
                      </span>
                    ),
                  },
                ]}
              />

              <div className="border-t border-[var(--border-subtle)]">
                <div className="flex flex-wrap items-center justify-between gap-2 px-4 py-2.5">
                  <h3
                    id="owner-sessions-heading"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {formatMessage(d.cashierSessionsHeading, { count: data.sessions.length })}
                  </h3>
                  <Link
                    href="/admin/cash?tab=sessions"
                    className="text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                  >
                    {d.manageCashSessionsLink}
                  </Link>
                </div>

                {data.sessions.length === 0 ? (
                  <div className="px-4 pb-3.5">
                    <EmptyState title={d.noSessionsTitle} description={d.noSessionsDesc} />
                  </div>
                ) : (
                  <ResponsiveTableWrapper headingId="owner-sessions-heading" mode="scroll" flush>
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th scope="col">{d.sessionNumberColumn}</th>
                          <th scope="col">{d.cashierColumn}</th>
                          <th scope="col">{d.drawerColumn}</th>
                          <th scope="col">{t.table.status}</th>
                          <th scope="col" className="text-end">
                            {t.cash.openingFloatLabel}
                          </th>
                          <th scope="col" className="text-end">
                            {d.expectedColumn}
                          </th>
                          <th scope="col" className="text-end">
                            {d.actualColumn}
                          </th>
                          <th scope="col" className="text-end">
                            {d.varianceColumn}
                          </th>
                          <th scope="col">{d.reasonColumn}</th>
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
                                data-label={d.sessionNumberColumn}
                                className="font-mono text-xs font-semibold"
                              >
                                {sess.sessionNumber}
                              </td>
                              <td data-label={d.cashierColumn} className="text-xs">
                                {sess.cashierName}
                              </td>
                              <td data-label={d.drawerColumn} className="text-xs">
                                {sess.drawerCode} — {sess.drawerName}
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge
                                  status={sess.status}
                                  label={localizeStatus(sess.status)}
                                />
                              </td>
                              <td
                                data-label={t.cash.openingFloatLabel}
                                className="text-end font-mono text-xs tabular-nums"
                              >
                                {formatMoneyDisplay(
                                  sess.openingFloat,
                                  data.currencyScale,
                                  data.currency,
                                )}
                              </td>
                              <td
                                data-label={d.expectedColumn}
                                className="text-end font-mono text-xs tabular-nums"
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
                                data-label={d.actualColumn}
                                className="text-end font-mono text-xs tabular-nums"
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
                                data-label={d.varianceColumn}
                                className={`text-end font-mono text-xs font-semibold tabular-nums ${
                                  sessHasVariance
                                    ? "text-[var(--status-danger-fg)]"
                                    : "text-[var(--text-secondary)]"
                                }`}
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
                                data-label={d.reasonColumn}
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
