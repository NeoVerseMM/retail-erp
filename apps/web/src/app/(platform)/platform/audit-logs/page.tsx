"use client";

import { useQuery } from "@tanstack/react-query";
import { Activity, AlertTriangle, CheckCircle2, Database, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  EmptyState,
  PageHeader,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";

export default function PlatformAuditLogsAndHealthPage() {
  const { t, locale } = useI18n();
  const [page, setPage] = useState(1);

  const metricsQuery = useQuery({
    queryKey: ["platform", "metrics"],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/metrics");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadMetricsError")));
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

  const auditLogsQuery = useQuery({
    queryKey: ["platform", "audit-logs", "all", page],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/platform/audit-logs", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("platform.loadAuditLogsError")));
      }
      return data;
    },
  });

  const metrics = metricsQuery.data;
  const alerts = alertsQuery.data;
  const logs = auditLogsQuery.data?.data ?? [];
  const meta = auditLogsQuery.data?.meta;

  return (
    <div className="space-y-4" data-testid="platform-audit-health-page">
      <PageHeader
        compact
        eyebrow={t("platform.consoleTitle")}
        title={t("platform.auditHealthTitle")}
        subtitle={t("platform.auditHealthSubtitle")}
        actions={
          <Button
            type="button"
            variant="outline"
            size="sm"
            onClick={() => {
              void metricsQuery.refetch();
              void alertsQuery.refetch();
              void auditLogsQuery.refetch();
            }}
          >
            <RefreshCw className="size-3.5" aria-hidden="true" />
            <span>{t("actions.refresh")}</span>
          </Button>
        }
      />

      {/* Active Operational Alerts */}
      {alerts ? (
        alerts.activeAlerts.length > 0 ? (
          <Alert variant="destructive" role="alert">
            <AlertTriangle className="size-4" aria-hidden="true" />
            <AlertTitle>
              {t("platform.alertsActiveCount", { count: alerts.activeAlerts.length })}
            </AlertTitle>
            <AlertDescription className="space-y-1">
              {alerts.activeAlerts.map((alert) => (
                <p key={alert.alertId}>
                  <strong>[{alert.severity}]</strong> {alert.title} — {alert.whatFailed}
                </p>
              ))}
            </AlertDescription>
          </Alert>
        ) : (
          <Alert variant="success" role="status">
            <CheckCircle2 className="size-4" aria-hidden="true" />
            <AlertTitle>{t("platform.systemHealthyLabel")}</AlertTitle>
            <AlertDescription>
              {t("platform.noActiveAlertsDesc", { env: alerts.environment })}
            </AlertDescription>
          </Alert>
        )
      ) : null}

      {/* Live DB Pool Telemetry */}
      {metrics ? (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center gap-2">
              <Database className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
              <span>{t("platform.dbPoolTelemetryTitle")}</span>
            </CardTitle>
            <CardDescription>{t("platform.dbPoolTelemetryDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3">
            {metrics.pools.map((pool) => (
              <div
                key={pool.key}
                className="rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3"
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="erp-type-label font-mono">{pool.key}</span>
                  <StatusBadge
                    status={pool.utilizationRatio >= 0.8 ? "SUSPENDED" : "ACTIVE"}
                    label={`${Math.round(pool.utilizationRatio * 100)}%`}
                  />
                </div>
                <p className="erp-type-caption mt-1.5 text-[var(--text-secondary)] tabular-nums">
                  {t("platform.poolStatsSummary", {
                    active: pool.activeCount,
                    idle: pool.idleCount,
                    waiting: pool.waitingCount,
                    max: pool.max,
                  })}
                </p>
              </div>
            ))}
          </CardContent>
        </Card>
      ) : null}

      {/* Immutable Platform Audit Log Table */}
      <Card variant="worklist">
        <CardHeader>
          <CardTitle className="flex items-center gap-2">
            <Activity className="size-4 text-[var(--accent-interactive)]" aria-hidden="true" />
            <span>{t("platform.immutableAuditLogsTitle")}</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          {auditLogsQuery.isLoading ? (
            <TableSkeleton rows={8} columns={4} label={t("actions.loading")} />
          ) : auditLogsQuery.isError ? (
            <QueryErrorState
              title={t("errors.operationFailed")}
              error={auditLogsQuery.error}
              fallbackMessage={t("platform.loadAuditLogsError")}
              onRetry={() => void auditLogsQuery.refetch()}
            />
          ) : logs.length === 0 ? (
            <EmptyState
              title={t("platform.noAuditLogsTitle")}
              description={t("platform.noAuditLogsDesc")}
            />
          ) : (
            <>
              <ResponsiveTableWrapper headingId="platform-audit-table-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("platform.colTimestamp")}</th>
                      <th>{t("platform.colAction")}</th>
                      <th>{t("platform.colTargetShop")}</th>
                      <th>{t("platform.colMetadata")}</th>
                      <th>{t("platform.colRequestId")}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((entry) => (
                      <tr key={entry.id}>
                        <td
                          data-label={t("platform.colTimestamp")}
                          data-stack-primary
                          className="tabular-nums"
                        >
                          {formatDisplayDateTime(entry.createdAt, locale)}
                        </td>
                        <td data-label={t("platform.colAction")} className="font-mono text-xs">
                          {entry.action}
                        </td>
                        <td data-label={t("platform.colTargetShop")}>
                          {entry.targetTenantId ? (
                            <Link
                              href={`/platform/tenants/${entry.targetTenantId}`}
                              className="font-mono text-xs text-[var(--accent-interactive)] hover:underline"
                            >
                              {entry.targetTenantId.slice(0, 8)}...
                            </Link>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </td>
                        <td
                          data-label={t("platform.colMetadata")}
                          className="max-w-[340px] truncate font-mono text-xs text-[var(--text-secondary)]"
                        >
                          {JSON.stringify(entry.metadata)}
                        </td>
                        <td
                          data-label={t("platform.colRequestId")}
                          className="font-mono text-xs text-[var(--text-muted)]"
                        >
                          {entry.requestId}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {meta && meta.totalPages > 1 ? (
                <div className="mt-3 flex items-center justify-between border-t border-[var(--border-subtle)] pt-3">
                  <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                    {t("platform.paginationSummary", {
                      page: meta.page,
                      totalPages: meta.totalPages,
                      totalItems: meta.totalItems,
                    })}
                  </p>
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page <= 1}
                      onClick={() => setPage((p) => Math.max(1, p - 1))}
                    >
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      variant="outline"
                      size="sm"
                      disabled={page >= meta.totalPages}
                      onClick={() => setPage((p) => p + 1)}
                    >
                      {t("pagination.next")}
                    </Button>
                  </div>
                </div>
              ) : null}
            </>
          )}
        </CardContent>
      </Card>
    </div>
  );
}
