"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  isInteractiveRowTarget,
  QuantityDisplay,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";

type AdjustmentRow = components["schemas"]["StockAdjustmentItemDto"];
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
  const { pushToast } = useToast();

  const [statusFilter, setStatusFilter] = useState<StatusFilter>("");
  const [page, setPage] = useState(1);
  const [selectedAdjustmentId, setSelectedAdjustmentId] = useState<string | null>(null);
  const [rejectTarget, setRejectTarget] = useState<AdjustmentRow | null>(null);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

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
        throw new Error(extractApiErrorMessage(error, t("inventory.adjustmentsTab.loadError")));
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
          header: {
            "Idempotency-Key": idempotency.getKey("approve-adjustment", { adjustmentId }),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.adjustmentsTab.approveError")));
      }
      return data;
    },
    onSuccess: (approved) => {
      idempotency.clear("approve-adjustment");
      setActionError(null);
      pushToast({
        title: t("inventory.adjustmentsTab.approvedToast", {
          number: approved.adjustmentNumber,
          sku: approved.sku,
        }),
        variant: "success",
      });
      invalidateAdjustmentQueries();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : t("errors.approvalFailed"));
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
        throw new Error(extractApiErrorMessage(error, t("inventory.adjustmentsTab.rejectError")));
      }
      return data;
    },
    onSuccess: (rejected) => {
      setActionError(null);
      setRejectTarget(null);
      setRejectReason("");
      pushToast({
        title: t("inventory.adjustmentsTab.rejectedToast", { number: rejected.adjustmentNumber }),
        variant: "info",
      });
      invalidateAdjustmentQueries();
    },
    onError: (err) => {
      setRejectError(
        err instanceof Error ? err.message : t("inventory.adjustmentsTab.rejectionFailedFallback"),
      );
    },
  });

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!rejectTarget) {
      return;
    }
    if (!rejectReason.trim()) {
      setRejectError(t("inventory.adjustmentsTab.rejectReasonRequired"));
      return;
    }
    setRejectError(null);
    rejectMutation.mutate({ id: rejectTarget.id, reason: rejectReason.trim() });
  }

  const rows = adjustmentsQuery.data?.data ?? [];
  const meta = adjustmentsQuery.data?.meta;
  const statusFilters = getStatusFilters(t);
  const inspectedAdjustment = selectedAdjustmentId
    ? (rows.find((row) => row.id === selectedAdjustmentId) ?? null)
    : null;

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

      {actionError ? (
        <div className="px-4 pt-3">
          <Alert variant="destructive">
            <AlertTitle>{t("inventory.adjustmentsTab.actionFailedTitle")}</AlertTitle>
            <AlertDescription>{actionError}</AlertDescription>
          </Alert>
        </div>
      ) : null}

      {adjustmentsQuery.isLoading ? (
        <div className="p-4">
          <TableSkeleton rows={5} columns={8} label={t("actions.loading")} />
        </div>
      ) : adjustmentsQuery.isError ? (
        <div className="p-4">
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("inventory.adjustmentsTab.loadErrorTitle")}</AlertTitle>
            <AlertDescription>{adjustmentsQuery.error.message}</AlertDescription>
          </Alert>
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

                  return (
                    <tr
                      key={adj.id}
                      className="erp-row-clickable"
                      data-selected={selectedAdjustmentId === adj.id ? "true" : undefined}
                      onClick={(event) => {
                        if (!isInteractiveRowTarget(event.target)) {
                          setSelectedAdjustmentId(adj.id);
                        }
                      }}
                    >
                      <td
                        data-label={t("inventory.adjustmentsTab.numberHeader")}
                        className="whitespace-nowrap"
                      >
                        <div className="min-w-0">
                          <div className="erp-type-table-cell font-mono font-semibold text-[var(--text-primary)]">
                            {adj.adjustmentNumber}
                          </div>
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
                          <p className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                            <span className="erp-type-table-cell font-mono">{adj.sku}</span> —{" "}
                            {bilingual.primary}
                          </p>
                          {bilingual.secondary ? (
                            <p className="erp-type-caption erp-cell-clamp font-myanmar text-[var(--text-muted)]">
                              {bilingual.secondary}
                            </p>
                          ) : null}
                        </div>
                      </td>
                      <td data-label={t("table.reason")}>
                        <StatusBadge
                          status={adj.reasonCode}
                          label={localizeStatus(adj.reasonCode)}
                        />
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
                        <StatusBadge status={adj.status} label={localizeStatus(adj.status)} />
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
                        label={`${t("actions.viewDetails")}: ${adj.adjustmentNumber}`}
                        onOpen={() => setSelectedAdjustmentId(adj.id)}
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

      <SlideOverDrawer
        open={Boolean(inspectedAdjustment)}
        onClose={() => setSelectedAdjustmentId(null)}
        title={
          inspectedAdjustment ? inspectedAdjustment.adjustmentNumber : t("common.recordDetails")
        }
        description={
          inspectedAdjustment
            ? formatDisplayDateTime(inspectedAdjustment.createdAt, locale)
            : undefined
        }
        testId="stock-adjustment-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedAdjustmentId(null)}
            >
              {t("common.close")}
            </Button>
          </div>
        }
      >
        {inspectedAdjustment ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField
                label={t("inventory.adjustmentsTab.numberHeader")}
                value={inspectedAdjustment.adjustmentNumber}
                mono
              />
              <DetailField label={t("table.branch")} value={inspectedAdjustment.branchCode} mono />
              <DetailField
                label={t("table.name")}
                fullWidth
                value={
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--text-primary)]">
                      <span className="erp-type-table-cell font-mono">
                        {inspectedAdjustment.sku}
                      </span>{" "}
                      —{" "}
                      {
                        formatBilingualName(
                          inspectedAdjustment.productName,
                          inspectedAdjustment.productNameSecondary,
                        ).primary
                      }
                    </p>
                    {formatBilingualName(
                      inspectedAdjustment.productName,
                      inspectedAdjustment.productNameSecondary,
                    ).secondary ? (
                      <p className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                        {
                          formatBilingualName(
                            inspectedAdjustment.productName,
                            inspectedAdjustment.productNameSecondary,
                          ).secondary
                        }
                      </p>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.reason")}
                value={
                  <StatusBadge
                    status={inspectedAdjustment.reasonCode}
                    label={localizeStatus(inspectedAdjustment.reasonCode)}
                  />
                }
              />
              <DetailField
                label={t("table.status")}
                value={
                  <StatusBadge
                    status={inspectedAdjustment.status}
                    label={localizeStatus(inspectedAdjustment.status)}
                  />
                }
              />
              <DetailField
                label={t("table.delta")}
                value={
                  <div>
                    <QuantityDisplay
                      value={inspectedAdjustment.quantityDelta}
                      scale={quantityScale}
                      showPositiveSign
                    />
                    {inspectedAdjustment.enteredQuantity && inspectedAdjustment.unitCode ? (
                      <div className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                        ({inspectedAdjustment.enteredQuantity} {inspectedAdjustment.unitCode})
                      </div>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.unitCost")}
                value={
                  inspectedAdjustment.unitCost
                    ? formatMoneyDisplay(inspectedAdjustment.unitCost, currencyScale, currency)
                    : "—"
                }
              />
              <DetailField
                label={t("inventory.adjustmentsTab.submittedByHeader")}
                fullWidth
                value={
                  <div className="space-y-0.5">
                    <div>
                      {t("inventory.adjustmentsTab.byStaff", {
                        name:
                          inspectedAdjustment.createdByName ?? t("inventory.common.staffFallback"),
                      })}
                    </div>
                    {inspectedAdjustment.approvedByName ? (
                      <div className="erp-type-caption text-[var(--status-success-fg)]">
                        {t("inventory.adjustmentsTab.approvedBy", {
                          name: inspectedAdjustment.approvedByName,
                        })}
                      </div>
                    ) : null}
                    {inspectedAdjustment.rejectedByName ? (
                      <div className="erp-type-caption text-[var(--status-danger-fg)]">
                        {t("inventory.adjustmentsTab.rejectedBy", {
                          name: inspectedAdjustment.rejectedByName,
                        })}
                      </div>
                    ) : null}
                  </div>
                }
              />
              {inspectedAdjustment.notes ? (
                <DetailField
                  label={t("common.notesOptional")}
                  fullWidth
                  value={inspectedAdjustment.notes}
                />
              ) : null}
              {inspectedAdjustment.rejectionReason ? (
                <DetailField
                  label={t("inventory.adjustmentsTab.rejectReasonLabel")}
                  fullWidth
                  value={
                    <span className="text-[var(--status-danger-fg)]">
                      {inspectedAdjustment.rejectionReason}
                    </span>
                  }
                />
              ) : null}
            </DetailSummaryGrid>

            {canApprove && inspectedAdjustment.status === "PENDING_APPROVAL" ? (
              <DetailActionSection title={t("table.actions")}>
                <Button
                  type="button"
                  size="sm"
                  data-testid={`approve-adj-${inspectedAdjustment.adjustmentNumber}`}
                  disabled={approveMutation.isPending}
                  onClick={() => approveMutation.mutate(inspectedAdjustment.id)}
                  className="gap-1"
                >
                  <Check className="size-3.5" aria-hidden="true" />
                  <span>{t("inventoryOps.adjustApprove")}</span>
                </Button>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid={`reject-adj-${inspectedAdjustment.adjustmentNumber}`}
                  disabled={rejectMutation.isPending}
                  onClick={() => {
                    setActionError(null);
                    setRejectTarget(inspectedAdjustment);
                    setRejectReason("");
                  }}
                  className="gap-1"
                >
                  <X className="size-3.5" aria-hidden="true" />
                  <span>{t("inventoryOps.adjustReject")}</span>
                </Button>
              </DetailActionSection>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      <ModalDialog
        open={Boolean(rejectTarget)}
        onClose={() => {
          setRejectTarget(null);
          setRejectError(null);
        }}
        title={t("inventory.adjustmentsTab.rejectDialogTitle", {
          number: rejectTarget?.adjustmentNumber ?? t("common.adjustment"),
        })}
        description={t("inventory.adjustmentsTab.rejectDialogDesc")}
        testId="reject-adjustment-dialog"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-3">
          {rejectError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("inventory.adjustmentsTab.rejectErrorTitle")}</AlertTitle>
              <AlertDescription>{rejectError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="reject-adj-reason">
              {t("inventory.adjustmentsTab.rejectReasonLabel")}
            </Label>
            <Input
              id="reject-adj-reason"
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder={t("inventory.adjustmentsTab.rejectReasonPlaceholder")}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRejectTarget(null)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={rejectMutation.isPending}>
              {rejectMutation.isPending
                ? t("inventory.adjustmentsTab.rejectingButton")
                : t("inventoryOps.adjustReject")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
