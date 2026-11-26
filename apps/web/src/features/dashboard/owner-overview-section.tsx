"use client";

import Link from "next/link";
import { useQuery } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import {
  AlertTriangle,
  Banknote,
  Calendar,
  CheckCircle2,
  ClipboardCheck,
  Package,
  Receipt,
  ShieldAlert,
  Wallet,
} from "lucide-react";
import { useState } from "react";
import { EmptyState, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { formatMoneyDisplay, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";

interface OwnerOverviewSectionProps {
  readonly branchId: string;
}

export function OwnerOverviewSection({ branchId }: OwnerOverviewSectionProps) {
  const { localizeStatus } = useI18n();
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
        throw new Error(extractApiErrorMessage(error, "Failed to load owner operations overview."));
      }
      return data;
    },
  });

  const data = ownerDashboardQuery.data;

  return (
    <section
      aria-label="Daily Shop Operations Overview"
      data-testid="owner-overview-section"
      className="space-y-3"
    >
      <Card variant="worklist">
        <CardHeader className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] py-3">
          <div className="space-y-0.5">
            <CardTitle className="flex flex-wrap items-center gap-2 text-sm sm:text-base">
              <ClipboardCheck
                className="size-4 text-[var(--accent-interactive)]"
                aria-hidden="true"
              />
              <span>Owner Operations Control</span>
              {data ? (
                <StatusBadge
                  status={data.cashControl.closingStatus}
                  label={`Closing: ${localizeStatus(data.cashControl.closingStatus)}`}
                />
              ) : null}
            </CardTitle>
            <CardDescription>
              {data
                ? `Shop business date ${data.businessDate} (${data.timezone}) — cash drawer, tender mix, stock controls, and credit risks.`
                : "Daily cash drawer, tender mix, stock accuracy, and credit control snapshot."}
            </CardDescription>
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <label className="flex items-center gap-1.5 text-xs text-[var(--text-secondary)]">
              <Calendar className="size-3.5 text-[var(--text-muted)]" aria-hidden="true" />
              <span className="sr-only">Operations business date</span>
              <Input
                type="date"
                aria-label="Operations business date"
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
                Today
              </Button>
            ) : null}
            <Link
              href="/admin/daily-closings"
              className="inline-flex h-8 items-center rounded-[var(--radius-control-web)] border border-[var(--border-default)] px-2.5 text-xs font-medium text-[var(--text-primary)] hover:bg-[var(--bg-surface-muted)]"
            >
              Daily Closing
            </Link>
          </div>
        </CardHeader>

        <CardContent className="space-y-3 pt-3">
          {ownerDashboardQuery.error ? (
            <Alert variant="destructive">
              <AlertTitle>Owner overview unavailable</AlertTitle>
              <AlertDescription>{ownerDashboardQuery.error.message}</AlertDescription>
            </Alert>
          ) : ownerDashboardQuery.isLoading && !data ? (
            <TableSkeleton rows={3} columns={4} label="Loading daily operations..." />
          ) : data ? (
            <>
              {data.alerts.length > 0 ? (
                <div
                  data-testid="owner-overview-alerts"
                  className="grid grid-cols-1 gap-2 md:grid-cols-2"
                >
                  {data.alerts.map((alert) => (
                    <Link
                      key={alert.id}
                      href={alert.route}
                      className={`flex items-start gap-2 rounded-[var(--radius-md)] border px-3 py-2 text-xs transition-colors ${
                        alert.severity === "CRITICAL"
                          ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                          : alert.severity === "WARNING"
                            ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                            : "border-[var(--status-info-border)] bg-[var(--status-info-bg)] text-[var(--status-info-fg)]"
                      }`}
                    >
                      {alert.severity === "CRITICAL" ? (
                        <ShieldAlert className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      ) : (
                        <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden="true" />
                      )}
                      <div className="min-w-0">
                        <p className="font-semibold">{alert.title}</p>
                        <p className="opacity-90">{alert.detail}</p>
                      </div>
                    </Link>
                  ))}
                </div>
              ) : (
                <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-2 text-xs text-[var(--status-success-fg)]">
                  <CheckCircle2 className="size-4 shrink-0" aria-hidden="true" />
                  <span>
                    All daily cash controls, stock approvals, and overdue credit checks look healthy
                    for {data.businessDate}.
                  </span>
                </div>
              )}

              <div className="grid grid-cols-1 gap-3 sm:grid-cols-2 xl:grid-cols-4">
                <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Receipt
                      className="size-3.5 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>Sales &amp; Tender Split ({data.sales.invoiceCount})</span>
                  </p>
                  <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {formatMoneyDisplay(data.sales.netSales, data.currencyScale, data.currency)}
                  </p>
                  <div className="space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <div className="flex justify-between">
                      <span>Cash Sales</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.sales.cashSales,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>MMQR / KPay</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.sales.mmqrSales,
                          data.currencyScale,
                          data.currency,
                        )}{" "}
                        /{" "}
                        {formatMoneyDisplay(
                          data.sales.kpaySales,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Credit Sales</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.sales.creditSales,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Collections</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.sales.customerCollections,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Banknote
                      className="size-3.5 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>Cash Control</span>
                  </p>
                  <p
                    className={`font-mono text-lg font-bold tabular-nums ${
                      compareDecimal(data.cashControl.totalCashVariance, "0") !== 0
                        ? "text-[var(--status-danger-fg)]"
                        : "text-[var(--status-success-fg)]"
                    }`}
                  >
                    Variance:{" "}
                    {formatMoneyDisplay(
                      data.cashControl.totalCashVariance,
                      data.currencyScale,
                      data.currency,
                    )}
                  </p>
                  <div className="space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <div className="flex justify-between">
                      <span>Open Sessions</span>
                      <span className="font-mono font-semibold">
                        {data.cashControl.openSessionsCount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Closed Sessions</span>
                      <span className="font-mono font-semibold">
                        {data.cashControl.closedSessionsCount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Awaiting Review</span>
                      <span className="font-mono font-semibold">
                        {data.cashControl.unreviewedSessionCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Package
                      className="size-3.5 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>Inventory &amp; Counts ({data.inventory.totalSkus} SKUs)</span>
                  </p>
                  <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    {formatMoneyDisplay(
                      data.inventory.totalWacValue,
                      data.currencyScale,
                      data.currency,
                    )}
                  </p>
                  <div className="space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <div className="flex justify-between">
                      <span>Low / Out of Stock</span>
                      <span className="font-mono font-semibold">
                        {data.inventory.lowStockCount} / {data.inventory.outOfStockCount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Pending Adjustments</span>
                      <span className="font-mono font-semibold">
                        {data.inventory.pendingAdjustmentCount}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Open Stock Counts</span>
                      <span className="font-mono font-semibold">
                        {data.inventory.openStockCountCount}
                      </span>
                    </div>
                  </div>
                </div>

                <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] p-3">
                  <p className="flex items-center gap-1.5 text-xs font-semibold text-[var(--text-secondary)]">
                    <Wallet
                      className="size-3.5 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>Customer AR &amp; Supplier AP</span>
                  </p>
                  <p className="font-mono text-lg font-bold text-[var(--text-primary)] tabular-nums">
                    AR:{" "}
                    {formatMoneyDisplay(data.credit.totalOpenAr, data.currencyScale, data.currency)}
                  </p>
                  <div className="space-y-0.5 text-[11px] text-[var(--text-secondary)] tabular-nums">
                    <div className="flex justify-between">
                      <span>Overdue AR ({data.credit.overdueInvoiceCount})</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.credit.overdueArTotal,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>Open AP / Overdue</span>
                      <span className="font-mono">
                        {formatMoneyDisplay(
                          data.credit.totalOpenAp,
                          data.currencyScale,
                          data.currency,
                        )}{" "}
                        /{" "}
                        {formatMoneyDisplay(
                          data.credit.overdueApTotal,
                          data.currencyScale,
                          data.currency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>POs Pending Approval</span>
                      <span className="font-mono font-semibold">
                        {data.credit.pendingPurchaseApprovalsCount}
                      </span>
                    </div>
                  </div>
                </div>
              </div>

              <div className="space-y-1.5">
                <div className="flex items-center justify-between">
                  <h3
                    id="owner-sessions-heading"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    Cashier Sessions ({data.sessions.length})
                  </h3>
                  <Link
                    href="/admin/cash-sessions"
                    className="text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                  >
                    Manage Cash Sessions
                  </Link>
                </div>

                {data.sessions.length === 0 ? (
                  <EmptyState
                    title="No cashier sessions on this business date"
                    description="Sessions appear here as staff open and close the counter drawer."
                  />
                ) : (
                  <ResponsiveTableWrapper headingId="owner-sessions-heading" mode="scroll">
                    <table className="responsive-table dashboard-compact-table">
                      <thead>
                        <tr>
                          <th scope="col">Session #</th>
                          <th scope="col">Cashier</th>
                          <th scope="col">Drawer</th>
                          <th scope="col">Status</th>
                          <th scope="col" className="text-end">
                            Opening Float
                          </th>
                          <th scope="col" className="text-end">
                            Expected
                          </th>
                          <th scope="col" className="text-end">
                            Actual
                          </th>
                          <th scope="col" className="text-end">
                            Variance
                          </th>
                          <th scope="col">Reason</th>
                        </tr>
                      </thead>
                      <tbody>
                        {data.sessions.map((sess) => {
                          const hasVariance =
                            typeof sess.cashVariance === "string" &&
                            compareDecimal(sess.cashVariance, "0") !== 0;
                          return (
                            <tr key={sess.sessionId}>
                              <td
                                data-label="Session #"
                                className="font-mono text-xs font-semibold"
                              >
                                {sess.sessionNumber}
                              </td>
                              <td data-label="Cashier" className="text-xs">
                                {sess.cashierName}
                              </td>
                              <td data-label="Drawer" className="text-xs">
                                {sess.drawerCode} — {sess.drawerName}
                              </td>
                              <td data-label="Status">
                                <StatusBadge
                                  status={sess.status}
                                  label={localizeStatus(sess.status)}
                                />
                              </td>
                              <td
                                data-label="Opening Float"
                                className="text-end font-mono text-xs tabular-nums"
                              >
                                {formatMoneyDisplay(
                                  sess.openingFloat,
                                  data.currencyScale,
                                  data.currency,
                                )}
                              </td>
                              <td
                                data-label="Expected"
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
                                data-label="Actual"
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
                                data-label="Variance"
                                className={`text-end font-mono text-xs font-semibold tabular-nums ${
                                  hasVariance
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
                                data-label="Reason"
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
