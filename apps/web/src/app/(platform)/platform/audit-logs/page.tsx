"use client";

import type { paths } from "@retail-erp/api-client";
import { useQuery } from "@tanstack/react-query";
import { ChevronRight, RefreshCw } from "lucide-react";
import Link from "next/link";
import { useMemo, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  isInteractiveRowTarget,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card } from "@/components/ui/card";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { humanizeAuditAction } from "@/features/platform/fleet-overview-helpers";
import {
  PlatformCardHeader,
  PlatformPageHeader,
  PlatformPaginationBar,
} from "@/features/platform/platform-ui";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";

type PlatformAuditLogEntry =
  paths["/api/v1/platform/audit-logs"]["get"]["responses"][200]["content"]["application/json"]["data"][number];

export default function PlatformAuditLogsAndHealthPage() {
  const { t, locale } = useI18n();
  const [activeTab, setActiveTab] = useState<"activity" | "health">("activity");
  const [page, setPage] = useState(1);
  const [selectedEntry, setSelectedEntry] = useState<PlatformAuditLogEntry | null>(null);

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

  const shopNamesQuery = useQuery({
    queryKey: ["platform", "tenants", "names"],
    queryFn: async () => {
      const { data: newest, error } = await apiClient.GET("/api/v1/platform/tenants", {
        params: { query: { page: 1, limit: 100, sortOrder: "desc" } },
      });
      if (error || !newest) {
        return [];
      }
      if (newest.meta.totalPages <= 1) {
        return newest.data;
      }
      const { data: oldest } = await apiClient.GET("/api/v1/platform/tenants", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      return [...newest.data, ...(oldest?.data ?? [])];
    },
  });

  const shopNameById = useMemo(
    () => new Map((shopNamesQuery.data ?? []).map((shop) => [shop.id, shop.name])),
    [shopNamesQuery.data],
  );

  const metrics = metricsQuery.data;
  const alerts = alertsQuery.data;
  const logs = auditLogsQuery.data?.data ?? [];
  const meta = auditLogsQuery.data?.meta;
  const isRefreshing =
    metricsQuery.isFetching || alertsQuery.isFetching || auditLogsQuery.isFetching;

  return (
    <div className="space-y-3 sm:space-y-4" data-testid="platform-audit-health-page">
      <PlatformPageHeader
        title={t("platform.auditHealthTitle")}
        subtitle={t("platform.auditHealthSubtitle")}
        actions={
          <Button
            type="button"
            variant="outline"
            size="icon"
            aria-label={t("actions.refresh")}
            title={t("actions.refresh")}
            disabled={isRefreshing}
            onClick={() => {
              void metricsQuery.refetch();
              void alertsQuery.refetch();
              void auditLogsQuery.refetch();
            }}
          >
            <RefreshCw
              className={isRefreshing ? "size-3.5 animate-spin" : "size-3.5"}
              aria-hidden="true"
            />
          </Button>
        }
      />

      {/* Active Operational Alerts — always visible when firing */}
      {alerts && alerts.activeAlerts.length > 0 ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>
            {t("platform.alertsActiveCount", { count: alerts.activeAlerts.length })}
          </AlertTitle>
          <AlertDescription className="space-y-1">
            {alerts.activeAlerts.map((alert) => (
              <p key={alert.alertId}>
                <strong>{alert.title}</strong> — {alert.whatFailed}
              </p>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      <div className="flex items-center justify-between gap-3">
        <SegmentedControl<"activity" | "health">
          size="sm"
          ariaLabel={t("platform.auditHealthTitle")}
          value={activeTab}
          onChange={setActiveTab}
          options={[
            {
              value: "activity",
              label: t("platform.immutableAuditLogsTitle"),
              testId: "audit-tab-activity",
            },
            {
              value: "health",
              label: t("platform.fleet.systemStatusTitle"),
              testId: "audit-tab-health",
            },
          ]}
        />
      </div>

      {activeTab === "health" ? (
        <>
          {alerts && alerts.activeAlerts.length === 0 ? (
            <Alert variant="success" role="status">
              <AlertTitle>{t("platform.systemHealthyLabel")}</AlertTitle>
              <AlertDescription>
                {t("platform.noActiveAlertsDesc", { env: alerts.environment })}
              </AlertDescription>
            </Alert>
          ) : null}

          {/* Live DB Pool Telemetry */}
          {metrics ? (
            <Card variant="worklist">
              <PlatformCardHeader
                ruled
                title={t("platform.dbPoolTelemetryTitle")}
                description={t("platform.dbPoolTelemetryDesc")}
              />
              <div
                className={`grid grid-cols-1 divide-y divide-[var(--border-subtle)] sm:grid-cols-2 sm:divide-x sm:divide-y-0 ${
                  metrics.pools.length > 2 ? "lg:grid-cols-3" : ""
                }`}
              >
                {metrics.pools.map((pool) => {
                  const pct = Math.min(100, Math.round(pool.utilizationRatio * 100));
                  const highLoad = pool.utilizationRatio >= 0.8;
                  return (
                    <div key={pool.key} className="grid gap-2 px-4 py-3.5">
                      <div className="flex items-center justify-between gap-2">
                        <span className="erp-type-body-strong font-mono text-[var(--text-primary)]">
                          {pool.key}
                        </span>
                        <StatusBadge status={highLoad ? "WARNING" : "ACTIVE"} label={`${pct}%`} />
                      </div>
                      <span
                        aria-hidden="true"
                        className="h-1 overflow-hidden rounded-[var(--radius-pill)] bg-[var(--bg-surface-muted)]"
                      >
                        <span
                          className={`block h-full rounded-[var(--radius-pill)] ${
                            highLoad
                              ? "bg-[var(--icon-signal-warning)]"
                              : "bg-[var(--accent-interactive)]"
                          }`}
                          style={{ width: `${pct}%` }}
                        />
                      </span>
                      <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                        {t("platform.poolStatsSummary", {
                          active: pool.activeCount,
                          idle: pool.idleCount,
                          waiting: pool.waitingCount,
                          max: pool.max,
                        })}
                      </p>
                    </div>
                  );
                })}
              </div>
            </Card>
          ) : null}
        </>
      ) : (
        /* Clean Human-Readable Activity Log Table (click any row for technical details) */
        <Card variant="worklist">
          <PlatformCardHeader
            titleId="platform-audit-table-heading"
            title={t("platform.immutableAuditLogsTitle")}
          />
          {auditLogsQuery.isLoading ? (
            <div className="px-4 pb-4">
              <TableSkeleton rows={8} columns={3} label={t("actions.loading")} />
            </div>
          ) : auditLogsQuery.isError ? (
            <div className="px-4 pb-4">
              <QueryErrorState
                title={t("errors.operationFailed")}
                error={auditLogsQuery.error}
                fallbackMessage={t("platform.loadAuditLogsError")}
                onRetry={() => void auditLogsQuery.refetch()}
              />
            </div>
          ) : logs.length === 0 ? (
            <div className="px-4 pb-4">
              <EmptyState
                title={t("platform.noAuditLogsTitle")}
                description={t("platform.noAuditLogsDesc")}
              />
            </div>
          ) : (
            <>
              <ResponsiveTableWrapper
                headingId="platform-audit-table-heading"
                mode="stack"
                flush
                className="erp-table-edge"
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th scope="col">{t("platform.colTimestamp")}</th>
                      <th scope="col">{t("platform.colAction")}</th>
                      <th scope="col">{t("platform.colTargetShop")}</th>
                      <th scope="col" className="w-10" />
                    </tr>
                  </thead>
                  <tbody>
                    {logs.map((entry) => {
                      const shopName = entry.targetTenantId
                        ? (shopNameById.get(entry.targetTenantId) ??
                          `${entry.targetTenantId.slice(0, 8)}…`)
                        : null;
                      return (
                        <tr
                          key={entry.id}
                          className="erp-row-clickable"
                          onClick={(event) => {
                            if (!isInteractiveRowTarget(event.target)) {
                              setSelectedEntry(entry);
                            }
                          }}
                        >
                          <td
                            data-label={t("platform.colTimestamp")}
                            className="whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                          >
                            {formatDisplayDateTime(entry.createdAt, locale)}
                          </td>
                          <td data-label={t("platform.colAction")} data-stack-primary>
                            <span className="font-medium text-[var(--text-primary)]">
                              {humanizeAuditAction(entry.action)}
                            </span>
                          </td>
                          <td data-label={t("platform.colTargetShop")}>
                            {entry.targetTenantId && shopName ? (
                              <Link
                                href={`/platform/tenants/${entry.targetTenantId}`}
                                className="font-medium text-[var(--accent-interactive)] hover:underline"
                              >
                                {shopName}
                              </Link>
                            ) : (
                              <span className="text-[var(--text-muted)]">
                                {t("platform.fleet.platformWide")}
                              </span>
                            )}
                          </td>
                          <td className="text-end max-md:hidden">
                            <button
                              type="button"
                              aria-label={humanizeAuditAction(entry.action)}
                              onClick={() => setSelectedEntry(entry)}
                              className="inline-flex size-7 items-center justify-center rounded-full text-[var(--text-muted)] hover:bg-[var(--bg-surface-muted)] hover:text-[var(--text-primary)]"
                            >
                              <ChevronRight className="size-4" aria-hidden="true" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {meta ? (
                <PlatformPaginationBar
                  page={meta.page}
                  totalPages={meta.totalPages}
                  totalItems={meta.totalItems}
                  onPrevious={() => setPage((p) => Math.max(1, p - 1))}
                  onNext={() => setPage((p) => p + 1)}
                />
              ) : null}
            </>
          )}
        </Card>
      )}

      {/* Technical Detail Inspector Modal (on row click) */}
      <ModalDialog
        open={Boolean(selectedEntry)}
        onClose={() => setSelectedEntry(null)}
        title={selectedEntry ? humanizeAuditAction(selectedEntry.action) : ""}
        description={
          selectedEntry ? formatDisplayDateTime(selectedEntry.createdAt, locale) : undefined
        }
        testId="platform-audit-detail-modal"
      >
        {selectedEntry ? (
          <div className="space-y-3">
            <DetailSummaryGrid>
              <DetailField label={t("platform.colAction")} value={selectedEntry.action} mono />
              <DetailField
                label={t("platform.colTargetShop")}
                value={
                  selectedEntry.targetTenantId
                    ? (shopNameById.get(selectedEntry.targetTenantId) ??
                      selectedEntry.targetTenantId)
                    : t("platform.fleet.platformWide")
                }
              />
              <DetailField
                label={t("platform.colRequestId")}
                value={selectedEntry.requestId}
                mono
              />
            </DetailSummaryGrid>

            <div className="space-y-1">
              <p className="erp-type-caption font-medium text-[var(--text-secondary)]">
                {t("platform.colMetadata")}
              </p>
              <pre className="erp-type-caption max-h-60 overflow-auto rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-3 font-mono text-[var(--text-primary)]">
                {JSON.stringify(selectedEntry.metadata, null, 2)}
              </pre>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
