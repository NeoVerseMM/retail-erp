"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import { EmptyState, QuantityDisplay, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { InventoryMessages } from "@/i18n/modules/inventory";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";

type AdjustmentRow = components["schemas"]["StockAdjustmentItemDto"];
type StatusFilter = "" | "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

function getStatusFilters(
  filters: InventoryMessages["adjustmentsTab"]["filters"],
): readonly { readonly value: StatusFilter; readonly label: string }[] {
  return [
    { value: "", label: filters.allStatuses },
    { value: "PENDING_APPROVAL", label: filters.pendingApproval },
    { value: "APPROVED", label: filters.approved },
    { value: "REJECTED", label: filters.rejected },
  ];
}

export interface StockAdjustmentsTabProps {
  readonly branchFilter: string;
  readonly canApprove: boolean;
  readonly quantityScale: number;
  readonly currencyScale: number;
  readonly currency: string;
}

export function StockAdjustmentsTab({
  branchFilter,
  canApprove,
  quantityScale,
  currencyScale,
  currency,
}: StockAdjustmentsTabProps) {
  const queryClient = useQueryClient();
  const { locale, t, localizeStatus, formatBilingualName } = useI18n();
  const inv = t.modules.inventory;
  const tab = inv.adjustmentsTab;
  const { pushToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [rejectTarget, setRejectTarget] = useState<AdjustmentRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);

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
        throw new Error(extractApiErrorMessage(error, tab.loadError));
      }
      return data;
    },
  });

  function invalidateAdjustmentQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["stock-adjustments"] });
    void queryClient.invalidateQueries({ queryKey: ["stock-adjustments-pending-count"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  const approveMutation = useMutation({
    mutationFn: async (adjustmentId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments/{id}/approve", {
        params: {
          path: { id: adjustmentId },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, tab.approveError));
      }
      return data;
    },
    onSuccess: (approved) => {
      setActionError(null);
      pushToast({
        title: formatMessage(tab.approvedToast, {
          number: approved.adjustmentNumber,
          sku: approved.sku,
        }),
        variant: "success",
      });
      invalidateAdjustmentQueries();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : tab.approvalFailedFallback);
    },
  });

  const [rejectError, setRejectError] = useState<string | null>(null);
  const rejectMutation = useMutation({
    mutationFn: async (input: { readonly id: string; readonly reason: string }) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments/{id}/reject", {
        params: { path: { id: input.id } },
        body: { reason: input.reason },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, tab.rejectError));
      }
      return data;
    },
    onSuccess: (rejected) => {
      setActionError(null);
      setRejectTarget(null);
      setRejectReason("");
      pushToast({
        title: formatMessage(tab.rejectedToast, { number: rejected.adjustmentNumber }),
        variant: "info",
      });
      invalidateAdjustmentQueries();
    },
    onError: (err) => {
      setRejectError(err instanceof Error ? err.message : tab.rejectionFailedFallback);
    },
  });

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!rejectTarget) {
      return;
    }
    if (!rejectReason.trim()) {
      setRejectError(tab.rejectReasonRequired);
      return;
    }
    setRejectError(null);
    rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() });
  }

  const rows = adjustmentsQuery.data?.data ?? [];
  const meta = adjustmentsQuery.data?.meta;
  const statusFilters = getStatusFilters(tab.filters);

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
        <p className="text-xs text-[var(--text-secondary)] tabular-nums">
          {formatMessage(tab.recordsCount, { count: meta?.totalItems ?? rows.length })}
        </p>
      </div>

      {actionError ? (
        <div className="px-4 pt-3">
          <Alert variant="destructive">
            <AlertTitle>{tab.actionFailedTitle}</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        </div>
      ) : null}

      {adjustmentsQuery.isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={5} columns={8} label={t.actions.loading} />
        </div>
      ) : adjustmentsQuery.isError ? (
        <div className="p-4">
          <Alert variant="destructive" role="alert">
            <AlertTitle>{tab.loadErrorTitle}</AlertTitle>
            <AlertDescription>{adjustmentsQuery.error.message}</AlertDescription>
          </Alert>
        </div>
      ) : rows.length === 0 ? (
        <div className="p-4">
          <EmptyState
            title={t.emptyStates.noRecords}
            description={t.emptyStates.tryDifferentFilter}
          />
        </div>
      ) : (
        <>
          <h2 id="stock-adjustments-heading" className="sr-only">
            {t.inventoryOps.tabAdjustments}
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
                  <th className="min-w-[125px]">{tab.numberHeader}</th>
                  <th className="min-w-[85px]">{t.table.branch}</th>
                  <th className="min-w-[200px]">{t.table.name}</th>
                  <th className="min-w-[120px]">{tab.reasonHeader}</th>
                  <th className="min-w-[140px] text-end">{tab.deltaHeader}</th>
                  <th className="min-w-[100px] text-end">{tab.unitCostHeader}</th>
                  <th className="min-w-[130px]">{t.table.status}</th>
                  <th className="min-w-[155px]">{tab.submittedByHeader}</th>
                  <th className="min-w-[155px] text-end">{t.table.actions}</th>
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

                  return (
                    <tr key={adj.id}>
                      <td
                        data-label={tab.numberHeader}
                        className="font-mono text-xs whitespace-nowrap"
                      >
                        <div>{adj.adjustmentNumber}</div>
                        <div className="text-[11px] text-[var(--text-muted)]">
                          {formatDisplayDateTime(adj.createdAt, locale)}
                        </div>
                      </td>
                      <td
                        data-label={t.table.branch}
                        className="font-mono text-xs whitespace-nowrap"
                      >
                        {adj.branchCode}
                      </td>
                      <td
                        data-label={t.table.name}
                        data-stack-primary
                        className="min-w-[180px] [overflow-wrap:break-word]"
                      >
                        <p className="font-medium text-[var(--text-primary)]">
                          <span className="font-mono text-xs">{adj.sku}</span> — {bilingual.primary}
                        </p>
                        {bilingual.secondary ? (
                          <p className="truncate font-myanmar text-xs text-[var(--text-muted)]">
                            {bilingual.secondary}
                          </p>
                        ) : null}
                        {adj.notes ? (
                          <p className="mt-0.5 text-[11px] text-[var(--text-secondary)]">
                            {adj.notes}
                          </p>
                        ) : null}
                      </td>
                      <td data-label={tab.reasonHeader}>
                        <StatusBadge
                          status={adj.reasonCode}
                          label={localizeStatus(adj.reasonCode)}
                        />
                      </td>
                      <td
                        data-label={tab.deltaHeader}
                        className={
                          deltaSign > 0
                            ? "font-mono text-xs font-semibold whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                            : deltaSign < 0
                              ? "font-mono text-xs font-semibold whitespace-nowrap text-[var(--status-danger-fg)] tabular-nums"
                              : "font-mono text-xs whitespace-nowrap tabular-nums"
                        }
                      >
                        <div>
                          <QuantityDisplay
                            value={adj.quantityDelta}
                            scale={quantityScale}
                            showPositiveSign
                          />
                        </div>
                        {adj.enteredQuantity && adj.unitCode ? (
                          <div className="text-[11px] font-normal text-[var(--text-muted)]">
                            ({adj.enteredQuantity} {adj.unitCode})
                          </div>
                        ) : null}
                      </td>
                      <td
                        data-label={tab.unitCostHeader}
                        className="font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {adj.unitCost
                          ? formatMoneyDisplay(adj.unitCost, currencyScale, currency)
                          : "—"}
                      </td>
                      <td data-label={t.table.status}>
                        <StatusBadge status={adj.status} label={localizeStatus(adj.status)} />
                        {adj.rejectionReason ? (
                          <p className="mt-0.5 text-[11px] text-[var(--status-danger-fg)]">
                            {adj.rejectionReason}
                          </p>
                        ) : null}
                      </td>
                      <td
                        data-label={tab.submittedByHeader}
                        className="text-xs text-[var(--text-secondary)]"
                      >
                        <div>
                          {formatMessage(tab.byStaff, {
                            name: adj.createdByName ?? inv.common.staffFallback,
                          })}
                        </div>
                        {adj.approvedByName ? (
                          <div className="text-[11px] text-[var(--status-success-fg)]">
                            {formatMessage(tab.approvedBy, { name: adj.approvedByName })}
                          </div>
                        ) : null}
                        {adj.rejectedByName ? (
                          <div className="text-[11px] text-[var(--status-danger-fg)]">
                            {formatMessage(tab.rejectedBy, { name: adj.rejectedByName })}
                          </div>
                        ) : null}
                      </td>
                      <td data-label={t.table.actions} className="text-end whitespace-nowrap">
                        {canApprove && adj.status === "PENDING_APPROVAL" ? (
                          <div className="inline-flex items-center gap-1.5">
                            <Button
                              type="button"
                              size="sm"
                              data-testid={`approve-adj-${adj.adjustmentNumber}`}
                              disabled={approveMutation.isPending}
                              onClick={() => approveMutation.mutate(adj.id)}
                              className="gap-1"
                            >
                              <Check className="size-3.5" aria-hidden="true" />
                              <span>{t.inventoryOps.adjustApprove}</span>
                            </Button>
                            <Button
                              type="button"
                              size="sm"
                              variant="outline"
                              data-testid={`reject-adj-${adj.adjustmentNumber}`}
                              disabled={rejectMutation.isPending}
                              onClick={() => {
                                setActionError(null);
                                setRejectTarget(adj);
                                setRejectReason("");
                              }}
                              className="gap-1"
                            >
                              <X className="size-3.5" aria-hidden="true" />
                              <span>{t.inventoryOps.adjustReject}</span>
                            </Button>
                          </div>
                        ) : (
                          <span className="text-xs text-[var(--text-muted)]">—</span>
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {meta && meta.totalPages > 1 ? (
            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
              <span className="tabular-nums">
                {formatMessage(inv.pagination.adjustmentsPageSummary, {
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
                  {inv.pagination.previous}
                </Button>
                <Button
                  type="button"
                  variant="outline"
                  size="sm"
                  disabled={!meta.hasNextPage}
                  onClick={() => setPage((p) => p + 1)}
                >
                  {inv.pagination.next}
                </Button>
              </div>
            </div>
          ) : null}
        </>
      )}

      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectError(null);
        }}
        title={formatMessage(tab.rejectDialogTitle, {
          number: rejectTarget?.adjustmentNumber ?? tab.adjustmentFallback,
        })}
        description={tab.rejectDialogDesc}
        testId="reject-adjustment-dialog"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-3">
          {rejectError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{tab.rejectErrorTitle}</AlertTitle>
              <AlertDescription>{rejectError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="reject-adj-reason">{tab.rejectReasonLabel}</Label>
            <Input
              id="reject-adj-reason"
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder={tab.rejectReasonPlaceholder}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRejectTarget(null)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={rejectMutation.isPending}>
              {rejectMutation.isPending ? tab.rejectingButton : t.inventoryOps.adjustReject}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
