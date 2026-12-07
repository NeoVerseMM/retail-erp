"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState } from "react";
import {
  EmptyState,
  isInteractiveRowTarget,
  QuantityDisplay,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
import { apiClient, toApiClientError } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { appendReturnTo } from "@/lib/navigation-context";

type StatusFilter = "" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

function getStatusFilters(
  t: TranslateFn,
): readonly { readonly value: StatusFilter; readonly label: string }[] {
  return [
    { value: "", label: t("inventory.adjustmentsTab.filters.allStatuses") },
    { value: "PENDING_APPROVAL", label: t("status.PENDING_APPROVAL") },
    { value: "APPROVED", label: t("status.APPROVED") },
    { value: "REJECTED", label: t("status.REJECTED") },
  ];
}

export interface StockAdjustmentsTabProps {
  readonly branchFilter: string;
  readonly returnTo: string;
  readonly quantityScale: number;
}

export function StockAdjustmentsTab({
  branchFilter,
  returnTo,
  quantityScale,
}: StockAdjustmentsTabProps) {
  const router = useRouter();
  const { locale, t, formatBilingualName } = useI18n();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);

  const adjustmentsQuery = useQuery({
    queryKey: ["stock-adjustments", branchFilter, statusFilter, page],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-adjustments", {
        params: {
          query: {
            page,
            limit: 25,
            sortOrder: "desc",
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("inventory.adjustmentsTab.loadError"));
      }
      return data;
    },
  });

  const rows = adjustmentsQuery.data?.data ?? [];
  const meta = adjustmentsQuery.data?.meta;
  const statusFilters = getStatusFilters(t);

  return (
    <div>
      <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
        <div className="flex flex-wrap items-center gap-1.5">
          {statusFilters.map((opt) => (
            <button
              key={opt.value || "all"}
              type="button"
              aria-pressed={statusFilter === opt.value}
              onClick={() => {
                setStatusFilter(opt.value);
                setPage(1);
              }}
              className="erp-chip"
            >
              {opt.label}
            </button>
          ))}
        </div>
        <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
          {t("inventory.adjustmentsTab.recordsCount", { count: meta?.totalItems ?? rows.length })}
        </p>
      </div>

      {adjustmentsQuery.isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={5} columns={8} label={t("actions.loading")} />
        </div>
      ) : adjustmentsQuery.isError ? (
        <div className="p-4">
          <QueryErrorState
            error={adjustmentsQuery.error}
            title={t("inventory.adjustmentsTab.loadErrorTitle")}
            fallbackMessage={t("inventory.adjustmentsTab.loadError")}
            isRetrying={adjustmentsQuery.isFetching}
            onRetry={() => adjustmentsQuery.refetch()}
            testId="stock-adjustments-error"
          />
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={t("emptyStates.noRecords")}
            description={t("emptyStates.tryDifferentFilter")}
          />
        </div>
      ) : (
        <>
          <h2 id="stock-adjustments-heading" className="sr-only">
            {t("inventoryOps.tabAdjustments")}
          </h2>
          <ResponsiveTableWrapper
            headingId="stock-adjustments-heading"
            mode="stack"
            flush
            stickyHeader
          >
            <table className="responsive-table">
              <thead>
                <tr>
                  <th className="min-w-[125px]">{t("inventory.adjustmentsTab.numberHeader")}</th>
                  <th className="min-w-[72px]">{t("table.branch")}</th>
                  <th className="min-w-[180px]">{t("table.name")}</th>
                  <th className="min-w-[110px]">{t("table.reason")}</th>
                  <th className="min-w-[115px] text-end">{t("table.delta")}</th>
                  <th className="min-w-[110px]">{t("table.status")}</th>
                  <th className="min-w-[130px]">
                    {t("inventory.adjustmentsTab.submittedByHeader")}
                  </th>
                  <th className="w-8" aria-label={t("actions.viewDetails")} />
                </tr>
              </thead>
              <tbody>
                {rows.map((adj) => {
                  const bilingual = formatBilingualName(adj.productName, adj.productNameSecondary);
                  const deltaSign = (() => {
                    try {
                      return compareDecimal(adj.quantityDelta, "0");
                    } catch {
                      return 0;
                    }
                  })();
                  const detailHref = appendReturnTo(
                    `/admin/inventory/adjustments/${encodeURIComponent(adj.id)}?branchId=${encodeURIComponent(adj.branchId)}&productId=${encodeURIComponent(adj.productId)}&status=${encodeURIComponent(adj.status)}`,
                    returnTo,
                  );

                  return (
                    <tr
                      key={adj.id}
                      className="erp-row-clickable"
                      onClick={(event) => {
                        if (!isInteractiveRowTarget(event.target)) {
                          router.push(detailHref);
                        }
                      }}
                    >
                      <td
                        data-label={t("inventory.adjustmentsTab.numberHeader")}
                        className="whitespace-nowrap"
                      >
                        <div className="min-w-0">
                          <Link
                            href={detailHref}
                            className="erp-type-table-cell font-mono font-semibold text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline"
                          >
                            {adj.adjustmentNumber}
                          </Link>
                          <div className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                            {formatDisplayDateTime(adj.createdAt, locale)}
                          </div>
                        </div>
                      </td>
                      <td
                        data-label={t("table.branch")}
                        className="erp-type-table-cell font-mono whitespace-nowrap"
                      >
                        {adj.branchCode}
                      </td>
                      <td
                        data-label={t("table.name")}
                        data-stack-primary
                        className="min-w-[170px] max-w-[260px]"
                      >
                        <div className="min-w-0">
                          <Link
                            href={detailHref}
                            className="erp-cell-clamp block font-medium text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline"
                          >
                            <span className="erp-type-table-cell font-mono">{adj.sku}</span> —{" "}
                            {bilingual.primary}
                          </Link>
                          {bilingual.secondary ? (
                            <p className="erp-type-caption erp-cell-clamp font-myanmar text-[var(--text-muted)]">
                              {bilingual.secondary}
                            </p>
                          ) : null}
                        </div>
                      </td>
                      <td data-label={t("table.reason")}>
                        <StatusBadge status={adj.reasonCode} />
                      </td>
                      <td
                        data-label={t("table.delta")}
                        className={
                          deltaSign > 0
                            ? "erp-type-table-cell text-end font-sans font-semibold whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                            : deltaSign < 0
                              ? "erp-type-table-cell text-end font-sans font-semibold whitespace-nowrap text-[var(--status-danger-fg)] tabular-nums"
                              : "erp-type-table-cell text-end font-sans whitespace-nowrap tabular-nums"
                        }
                      >
                        <QuantityDisplay
                          value={adj.quantityDelta}
                          scale={quantityScale}
                          showPositiveSign
                        />
                      </td>
                      <td data-label={t("table.status")}>
                        <StatusBadge status={adj.status} />
                      </td>
                      <td
                        data-label={t("inventory.adjustmentsTab.submittedByHeader")}
                        className="erp-type-table-cell text-[var(--text-secondary)]"
                      >
                        <span className="erp-cell-clamp">
                          {adj.createdByName ?? t("inventory.common.staffFallback")}
                        </span>
                      </td>
                      <RowChevronCell
                        href={detailHref}
                        testId={`open-stock-adjustment-${adj.adjustmentNumber}`}
                        label={`${t("actions.viewDetails")}: ${adj.adjustmentNumber}`}
                        dataLabel={t("actions.viewDetails")}
                      />
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {meta && meta.totalPages > 1 ? (
            <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {t("inventory.pagination.adjustmentsPageSummary", {
                  page: meta.page,
                  totalPages: meta.totalPages,
                  totalItems: meta.totalItems,
                })}
              </span>
              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!meta.hasPreviousPage}
                  onClick={() => setPage((p) => Math.max(1, p - 1))}
                >
                  {t("pagination.previous")}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!meta.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {t("pagination.next")}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}
    </div>
  );
}
