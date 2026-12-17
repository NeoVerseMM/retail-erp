"use client";

import { useQuery } from "@tanstack/react-query";
import {
  Activity,
  AlertTriangle,
  Building2,
  CheckCircle2,
  CreditCard,
  Database,
  Plus,
  RefreshCw,
} from "lucide-react";
import Link from "next/link";
import {
  EmptyState,
  MetricStrip,
  PageHeader,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";

export default function PlatformOverviewPage() {
  const { t, locale } = useI18n();

  const overviewQuery = useQuery({
    queryKey: ["platform", "overview"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/overview");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadOverviewError")));
      }
      return data;
    },
  });

  const alertsQuery = useQuery({
    queryKey: ["platform", "alerts"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/observability/alerts");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadAlertsError")));
      }
      return data;
    },
  });

  const overview = overviewQuery.data;
  const alerts = alertsQuery.data;

  return (
    <div className="space-y-4" data-testid="platform-overview-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
        title={t("platform.overviewTitle")}
        subtitle={t("platform.overviewSubtitle")}
        actions={
          <>
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                void overviewQuery.refetch();
                void alertsQuery.refetch();
              }}
            >
              <RefreshCw className="size-3.5" aria-hidden="true" />
              <span>{t("actions.refresh")}</span>
            </Button>
            <Button asChild variant="outline" size="sm">
              <Link href="/platform/billing">
                <span>{t("platform.navBilling")}</span>
              </Link>
            </Button>
            <Button asChild size="sm" data-testid="overview-register-shop-button">
              <Link href="/platform/tenants/new">
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("platform.registerShopButton")}</span>
              </Link>
            </Button>
          </>
        }
      />

      {overviewQuery.isLoading ? (
        <TableSkeleton rows={6} columns={4} label={t("actions.loading")} />
      ) : overviewQuery.isError || !overview ? (
        <QueryErrorState
          title={t("errors.operationFailed")}
          error={overviewQuery.error}
          fallbackMessage={t("platform.loadOverviewError")}
          onRetry={() => void overviewQuery.refetch()}
        />
      ) : (
        <>
          <MetricStrip
            ariaLabel={t("platform.overviewTitle")}
            items={[
              {
                label: t("platform.metricTotalShops"),
                value: String(overview.totals.totalTenants),
                detail: t("platform.metricShopsBreakdown", {
                  active: overview.totals.activeTenants,
                  trial: overview.totals.trialTenants,
                  suspended: overview.totals.suspendedTenants,
                }),
                tone: overview.totals.suspendedTenants > 0 ? "warning" : "neutral",
              },
              {
                label: t("platform.metricEstimatedMrr"),
                value: formatMoneyDisplay(overview.estimatedMrr, 0, overview.currency),
                detail: t("platform.metricBillingSummary", {
                  collected: formatMoneyDisplay(
                    overview.collectedRevenueLast30Days,
                    0,
                    overview.currency,
                  ),
                  pending: overview.totals.pendingPaymentVerificationsCount,
                }),
                tone: overview.totals.pendingPaymentVerificationsCount > 0 ? "warning" : "success",
              },
              {
                label: t("platform.metricTotalStaffUsers"),
                value: String(overview.totals.totalActiveStaffUsers),
                detail: t("platform.metricConfiguredShards", {
                  count: overview.configuredDbKeys.length,
                }),
                tone: "accent",
              },
              {
                label: t("platform.metricSystemStatus"),
                value:
                  alerts && alerts.activeAlerts.length > 0
                    ? t("platform.alertsActiveCount", { count: alerts.activeAlerts.length })
                    : t("platform.systemHealthyLabel"),
                detail: alerts
                  ? t("platform.environmentLabel", { env: alerts.environment })
                  : t("actions.loading"),
                tone: alerts && alerts.activeAlerts.length > 0 ? "danger" : "success",
              },
            ]}
          />

          <div className="grid gap-4 lg:grid-cols-12">
            {/* Database Shard Distribution (Phase 4 Multi-Pool Visibility) */}
            <Card className="lg:col-span-7">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <Database
                      className="size-4 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>{t("platform.shardDistributionTitle")}</span>
                  </CardTitle>
                  <CardDescription>{t("platform.shardDistributionDesc")}</CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/platform/tenants">
                    <Building2 className="size-3.5" aria-hidden="true" />
                    <span>{t("platform.viewAllShopsButton")}</span>
                  </Link>
                </Button>
              </CardHeader>
              <CardContent>
                {overview.shards.length === 0 ? (
                  <EmptyState
                    title={t("platform.noShardsTitle")}
                    description={t("platform.noShardsDesc")}
                  />
                ) : (
                  <ResponsiveTableWrapper headingId="platform-shards-heading" mode="stack" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("platform.colDbKey")}</th>
                          <th>{t("platform.colDatabaseName")}</th>
                          <th>{t("platform.colRuntimeStatus")}</th>
                          <th className="text-right">{t("platform.colShopCount")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {overview.shards.map((shard) => (
                          <tr key={shard.dbKey}>
                            <td data-label={t("platform.colDbKey")} data-stack-primary>
                              <div className="flex flex-wrap items-center gap-1.5">
                                <span className="font-mono font-medium">{shard.dbKey}</span>
                                {shard.isDefault ? (
                                  <StatusBadge status="INFO" label={t("platform.defaultBadge")} />
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={t("platform.colDatabaseName")}
                              className="font-mono text-[var(--text-secondary)]"
                            >
                              {shard.databaseName}
                            </td>
                            <td data-label={t("platform.colRuntimeStatus")}>
                              <StatusBadge
                                status={shard.configuredInRuntime ? "ACTIVE" : "SUSPENDED"}
                                label={
                                  shard.configuredInRuntime
                                    ? t("platform.configuredBadge")
                                    : t("platform.unconfiguredBadge")
                                }
                              />
                            </td>
                            <td
                              data-label={t("platform.colShopCount")}
                              className="text-right tabular-nums"
                            >
                              <span className="font-semibold">{shard.tenantCount}</span>
                              <span className="erp-type-caption ml-1.5 text-[var(--text-muted)]">
                                ({shard.activeTenantCount} {t("platform.activeShort")})
                              </span>
                            </td>
                          </tr>
                        ))}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                )}
              </CardContent>
            </Card>

            {/* Subscription Plan Breakdown */}
            <Card className="lg:col-span-5">
              <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
                <div>
                  <CardTitle className="flex items-center gap-2">
                    <CreditCard
                      className="size-4 text-[var(--accent-interactive)]"
                      aria-hidden="true"
                    />
                    <span>{t("platform.planBreakdownTitle")}</span>
                  </CardTitle>
                  <CardDescription>{t("platform.planBreakdownDesc")}</CardDescription>
                </div>
                <Button asChild variant="outline" size="sm">
                  <Link href="/platform/plans">{t("platform.managePlansButton")}</Link>
                </Button>
              </CardHeader>
              <CardContent className="space-y-2.5">
                {overview.planBreakdown.map((plan) => (
                  <div
                    key={plan.planId}
                    className="flex items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3.5 py-2.5"
                  >
                    <div className="min-w-0">
                      <div className="flex flex-wrap items-center gap-2">
                        <p className="erp-type-label truncate text-[var(--text-primary)]">
                          {plan.planName}
                        </p>
                        <StatusBadge status={plan.isActive ? "ACTIVE" : "SUSPENDED"} />
                      </div>
                      <p className="erp-type-caption text-[var(--text-secondary)]">
                        {formatMoneyDisplay(plan.monthlyPrice, 0, overview.currency)} ·{" "}
                        {t("platform.planLimitsSummary", {
                          branches: plan.maxBranches,
                          users: plan.maxUsers,
                        })}
                      </p>
                    </div>
                    <div className="shrink-0 text-right tabular-nums">
                      <p className="erp-type-subsection-title text-[var(--text-primary)]">
                        {plan.activeSubscribers}
                      </p>
                      <p className="erp-type-caption text-[var(--text-muted)]">
                        {t("platform.subscribersLabel")}
                      </p>
                    </div>
                  </div>
                ))}
              </CardContent>
            </Card>
          </div>

          {/* Recent Platform Control-Plane Activity */}
          <Card>
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <div>
                <CardTitle className="flex items-center gap-2">
                  {alerts && alerts.activeAlerts.length > 0 ? (
                    <AlertTriangle
                      className="size-4 text-[var(--status-danger-fg)]"
                      aria-hidden="true"
                    />
                  ) : (
                    <CheckCircle2
                      className="size-4 text-[var(--status-success-fg)]"
                      aria-hidden="true"
                    />
                  )}
                  <span>{t("platform.recentActivityTitle")}</span>
                </CardTitle>
                <CardDescription>{t("platform.recentActivityDesc")}</CardDescription>
              </div>
              <Button asChild variant="outline" size="sm">
                <Link href="/platform/audit-logs">
                  <Activity className="size-3.5" aria-hidden="true" />
                  <span>{t("platform.viewAuditHealthButton")}</span>
                </Link>
              </Button>
            </CardHeader>
            <CardContent>
              {overview.recentAuditLogs.length === 0 ? (
                <EmptyState
                  title={t("platform.noAuditLogsTitle")}
                  description={t("platform.noAuditLogsDesc")}
                />
              ) : (
                <ResponsiveTableWrapper
                  headingId="platform-recent-audit-heading"
                  mode="stack"
                  flush
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("platform.colTimestamp")}</th>
                        <th>{t("platform.colAction")}</th>
                        <th>{t("platform.colTargetShop")}</th>
                        <th>{t("platform.colRequestId")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {overview.recentAuditLogs.map((log) => (
                        <tr key={log.id}>
                          <td
                            data-label={t("platform.colTimestamp")}
                            data-stack-primary
                            className="tabular-nums"
                          >
                            {formatDisplayDateTime(log.createdAt, locale)}
                          </td>
                          <td data-label={t("platform.colAction")} className="font-mono text-xs">
                            {log.action}
                          </td>
                          <td data-label={t("platform.colTargetShop")}>
                            {log.targetTenantId ? (
                              <Link
                                href={`/platform/tenants/${log.targetTenantId}`}
                                className="font-mono text-xs text-[var(--accent-interactive)] hover:underline"
                              >
                                {log.targetTenantId.slice(0, 8)}...
                              </Link>
                            ) : (
                              <span className="text-[var(--text-muted)]">—</span>
                            )}
                          </td>
                          <td
                            data-label={t("platform.colRequestId")}
                            className="font-mono text-xs text-[var(--text-muted)]"
                          >
                            {log.requestId}
                          </td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>
        </>
      )}
    </div>
  );
}
