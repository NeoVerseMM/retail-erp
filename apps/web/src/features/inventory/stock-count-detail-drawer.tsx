"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, EyeOff, History, RotateCcw, Send, XCircle } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { formatMoneyDisplay } from "@/lib/money";
import { useToast } from "@/providers/toast-provider";
import { computeSessionProgressPercent, validateCountedQuantityInput } from "./stock-count-helpers";

type StockCountLineDto = components["schemas"]["StockCountLineItemDto"];
type LineStatusFilter = "" | "PENDING" | "COUNTED" | "RECOUNT_REQUIRED" | "SKIPPED" | "ADJUSTED";

export interface StockCountDetailDrawerProps {
  readonly stockCountId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
  readonly canCount: boolean;
  readonly canManage: boolean;
  readonly canApprove: boolean;
  readonly quantityScale: number;
  readonly currencyScale: number;
  readonly currency: string;
}

interface LineDraft {
  readonly unitId: string;
  readonly enteredQuantity: string;
  readonly notes: string;
}

export function StockCountDetailDrawer({
  stockCountId,
  open,
  onClose,
  canCount,
  canManage,
  canApprove,
  quantityScale,
  currencyScale,
  currency,
}: StockCountDetailDrawerProps) {
  const queryClient = useQueryClient();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const inv = t.modules.inventory;
  const drawer = inv.countDrawer;
  const { pushToast } = useToast();

  const [lineSearch, setLineSearch] = useState("");
  const [lineStatusFilter, setLineStatusFilter] = useState<LineStatusFilter>("");
  const [onlyVariance, setOnlyVariance] = useState(false);
  const [linesPage, setLinesPage] = useState(1);

  const [drafts, setDrafts] = useState<Record<string, LineDraft>>({});
  const [expandedHistoryIds, setExpandedHistoryIds] = useState<ReadonlySet<string>>(new Set());
  const [selectedLineIds, setSelectedLineIds] = useState<ReadonlySet<string>>(new Set());

  const [recountOpen, setRecountOpen] = useState(false);
  const [recountReason, setRecountReason] = useState("");
  const [approveOpen, setApproveOpen] = useState(false);
  const [approveNotes, setApproveNotes] = useState("");
  const [cancelOpen, setCancelOpen] = useState(false);
  const [cancelReason, setCancelReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [modalError, setModalError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  function handleCloseDrawer(): void {
    setDrafts({});
    setSelectedLineIds(new Set());
    setActionError(null);
    setModalError(null);
    setRecountOpen(false);
    setApproveOpen(false);
    setCancelOpen(false);
    onClose();
  }

  const detailQuery = useQuery({
    queryKey: ["stock-count-detail", stockCountId],
    enabled: open && Boolean(stockCountId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts/{id}", {
        params: { path: { id: stockCountId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, inv.countsTab.loadSessionsError));
      }
      return data;
    },
  });

  const linesQuery = useQuery({
    queryKey: [
      "stock-count-lines",
      stockCountId,
      lineSearch,
      lineStatusFilter,
      onlyVariance,
      linesPage,
    ],
    enabled: open && Boolean(stockCountId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts/{id}/lines", {
        params: {
          path: { id: stockCountId! },
          query: {
            page: linesPage,
            limit: 50,
            sortOrder: "asc",
            onlyWithVariance: onlyVariance,
            ...(lineSearch.trim() ? { search: lineSearch.trim() } : {}),
            ...(lineStatusFilter ? { status: lineStatusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, drawer.loadLinesError));
      }
      return data;
    },
  });

  function refreshSession(): void {
    void queryClient.invalidateQueries({ queryKey: ["stock-count-detail", stockCountId] });
    void queryClient.invalidateQueries({ queryKey: ["stock-count-lines", stockCountId] });
    void queryClient.invalidateQueries({ queryKey: ["stock-counts"] });
    void queryClient.invalidateQueries({ queryKey: ["stock-adjustments"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  function getLineDraft(line: StockCountLineDto): LineDraft {
    const existing = drafts[line.id];
    if (existing) {
      return existing;
    }
    return {
      unitId: line.countedUnitId ?? line.baseUnitId,
      enteredQuantity: line.enteredQuantity ?? "",
      notes: line.notes ?? "",
    };
  }

  function updateDraft(line: StockCountLineDto, patch: Partial<LineDraft>): void {
    const current = getLineDraft(line);
    setDrafts((prev) => ({
      ...prev,
      [line.id]: { ...current, ...patch },
    }));
  }

  const recordCountMutation = useMutation({
    mutationFn: async (line: StockCountLineDto) => {
      const draft = getLineDraft(line);
      const selectedUnit =
        line.availableUnits.find((u) => u.unitId === draft.unitId) ?? line.availableUnits[0];
      const check = validateCountedQuantityInput(
        draft.enteredQuantity,
        selectedUnit?.allowsDecimal ?? line.baseUnitAllowsDecimal,
        drawer.validation,
      );
      if (!check.valid) {
        throw new Error(`${line.sku}: ${check.message}`);
      }

      const { data, error } = await apiClient.POST(
        "/api/v1/stock-counts/{id}/lines/{lineId}/count",
        {
          params: { path: { id: stockCountId!, lineId: line.id } },
          body: {
            unitId: selectedUnit?.unitId ?? line.baseUnitId,
            enteredQuantity: check.normalized,
            ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, formatMessage(drawer.recordLineError, { sku: line.sku })),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setActionError(null);
      pushToast({
        title: formatMessage(drawer.savedLineToast, {
          sku: updated.sku,
          qty: updated.enteredQuantity ?? "0",
          unit: updated.countedUnitCode ?? updated.baseUnitCode,
        }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : drawer.saveLineErrorFallback);
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (skipUncounted: boolean) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/submit", {
        params: { path: { id: stockCountId! } },
        body: { skipUncounted },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, drawer.submitError));
      }
      return data;
    },
    onSuccess: (submitted) => {
      setActionError(null);
      pushToast({
        title: formatMessage(drawer.submittedToast, { countNumber: submitted.countNumber }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : drawer.submitErrorFallback);
    },
  });

  const recountMutation = useMutation({
    mutationFn: async () => {
      const ids = [...selectedLineIds];
      if (ids.length === 0) {
        throw new Error(drawer.recountSelectLineError);
      }
      if (!recountReason.trim()) {
        throw new Error(drawer.recountReasonRequired);
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/recount", {
        params: { path: { id: stockCountId! } },
        body: { lineIds: ids, reason: recountReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, drawer.recountError));
      }
      return data;
    },
    onSuccess: () => {
      setActionError(null);
      setModalError(null);
      setRecountOpen(false);
      setRecountReason("");
      setSelectedLineIds(new Set());
      pushToast({ title: drawer.recountRequestedToast, variant: "info" });
      refreshSession();
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : drawer.recountErrorFallback);
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        ...(approveNotes.trim() ? { notes: approveNotes.trim() } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/approve", {
        params: {
          path: { id: stockCountId! },
          header: {
            "Idempotency-Key": idempotency.getKey("approve-count", { id: stockCountId, ...body }),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, drawer.approveError));
      }
      return data;
    },
    onSuccess: (approved) => {
      idempotency.clear("approve-count");
      setActionError(null);
      setModalError(null);
      setApproveOpen(false);
      setApproveNotes("");
      pushToast({
        title: formatMessage(drawer.approvedToast, {
          countNumber: approved.countNumber,
          count: approved.adjustedLines,
        }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : drawer.approveErrorFallback);
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!cancelReason.trim()) {
        throw new Error(drawer.cancelReasonRequired);
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/cancel", {
        params: { path: { id: stockCountId! } },
        body: { reason: cancelReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, drawer.cancelError));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setActionError(null);
      setModalError(null);
      setCancelOpen(false);
      setCancelReason("");
      pushToast({
        title: formatMessage(drawer.cancelledToast, { countNumber: cancelled.countNumber }),
        variant: "info",
      });
      refreshSession();
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : drawer.cancelErrorFallback);
    },
  });

  const summary = detailQuery.data;
  const lines = linesQuery.data?.data ?? [];
  const linesMeta = linesQuery.data?.meta;
  const progressPct = summary ? computeSessionProgressPercent(summary) : 0;

  function toggleLineSelected(lineId: string): void {
    setSelectedLineIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) {
        next.delete(lineId);
      } else {
        next.add(lineId);
      }
      return next;
    });
  }

  function toggleHistory(lineId: string): void {
    setExpandedHistoryIds((prev) => {
      const next = new Set(prev);
      if (next.has(lineId)) {
        next.delete(lineId);
      } else {
        next.add(lineId);
      }
      return next;
    });
  }

  function handleSaveLineForm(event: FormEvent<HTMLFormElement>, line: StockCountLineDto): void {
    event.preventDefault();
    recordCountMutation.mutate(line);
  }

  return (
    <>
      <SlideOverDrawer
        open={open}
        onClose={handleCloseDrawer}
        title={
          summary
            ? `${summary.countNumber}${summary.title ? ` — ${summary.title}` : ""}`
            : drawer.defaultTitle
        }
        description={
          summary
            ? formatMessage(drawer.description, {
                branchCode: summary.branchCode,
                countType: localizeStatus(summary.countType),
                totalLines: summary.totalLines,
              })
            : undefined
        }
        size="lg"
        testId="stock-count-detail-drawer"
        footer={
          summary ? (
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                {canManage &&
                (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    onClick={() => setCancelOpen(true)}
                    className="gap-1.5"
                  >
                    <XCircle className="size-3.5" aria-hidden="true" />
                    <span>{t.inventoryOps.cancelCount}</span>
                  </Button>
                ) : null}

                {canManage &&
                (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") &&
                selectedLineIds.size > 0 ? (
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    data-testid="request-recount-button"
                    onClick={() => setRecountOpen(true)}
                    className="gap-1.5"
                  >
                    <RotateCcw className="size-3.5" aria-hidden="true" />
                    <span>
                      {t.inventoryOps.requestRecount} ({selectedLineIds.size})
                    </span>
                  </Button>
                ) : null}
              </div>

              <div className="flex flex-wrap items-center gap-2">
                {summary.status === "IN_PROGRESS" && canCount ? (
                  <>
                    {canManage && summary.pendingLines > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        disabled={submitMutation.isPending}
                        onClick={() => submitMutation.mutate(true)}
                      >
                        {drawer.skipRemainingButton}
                      </Button>
                    ) : null}
                    <Button
                      type="button"
                      size="sm"
                      data-testid="submit-stock-count-button"
                      disabled={submitMutation.isPending}
                      onClick={() => submitMutation.mutate(false)}
                      className="gap-1.5"
                    >
                      <Send className="size-3.5" aria-hidden="true" />
                      <span>
                        {submitMutation.isPending
                          ? drawer.submittingButton
                          : t.inventoryOps.submitCount}
                      </span>
                    </Button>
                  </>
                ) : null}

                {summary.status === "SUBMITTED" && canApprove ? (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="approve-stock-count-button"
                    disabled={approveMutation.isPending}
                    onClick={() => setApproveOpen(true)}
                    className="gap-1.5"
                  >
                    <Check className="size-3.5" aria-hidden="true" />
                    <span>{t.inventoryOps.approveCount}</span>
                  </Button>
                ) : null}
                <Button type="button" size="sm" variant="ghost" onClick={handleCloseDrawer}>
                  {t.common.close}
                </Button>
              </div>
            </div>
          ) : undefined
        }
      >
        {detailQuery.isLoading ? (
          <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
        ) : detailQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{drawer.loadErrorTitle}</AlertTitle>
            <AlertDescription>{detailQuery.error.message}</AlertDescription>
          </Alert>
        ) : !summary ? (
          <EmptyState title={drawer.notFoundTitle} description={drawer.notFoundDesc} />
        ) : (
          <div className="space-y-3.5">
            {actionError ? (
              <Alert variant="destructive">
                <AlertTitle>{drawer.actionFailedTitle}</AlertTitle>
                <AlertDescription>{actionError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="flex flex-wrap items-center gap-2">
              <StatusBadge status={summary.status} label={localizeStatus(summary.status)} />
              <StatusBadge status={summary.countType} label={localizeStatus(summary.countType)} />
              {summary.isBlind ? (
                <span className="inline-flex items-center gap-1 rounded-full bg-[var(--bg-subtle)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)]">
                  <EyeOff className="size-3" aria-hidden="true" />
                  {t.inventoryOps.blindCountBadge}
                </span>
              ) : null}
              <span className="text-xs text-[var(--text-secondary)] tabular-nums">
                {formatMessage(drawer.progressBase, {
                  pct: progressPct,
                  counted: summary.countedLines + summary.adjustedLines,
                  total: summary.totalLines,
                })}
                {summary.recountLines > 0
                  ? formatMessage(drawer.progressRecountSuffix, { count: summary.recountLines })
                  : ""}
                {!summary.blindMasked && typeof summary.varianceLines === "number"
                  ? formatMessage(drawer.progressVarianceSuffix, { count: summary.varianceLines })
                  : ""}
                )
              </span>
            </div>

            {summary.blindMasked ? (
              <Alert>
                <EyeOff className="size-4" aria-hidden="true" />
                <AlertTitle>{t.inventoryOps.blindCountBadge}</AlertTitle>
                <AlertDescription>{t.inventoryOps.blindMaskedBanner}</AlertDescription>
              </Alert>
            ) : null}

            {summary.recountLines > 0 ? (
              <Alert variant="destructive">
                <AlertTriangle className="size-4" aria-hidden="true" />
                <AlertTitle>
                  {formatMessage(drawer.recountRequiredBannerTitle, {
                    count: summary.recountLines,
                  })}
                </AlertTitle>
                <AlertDescription>{t.inventoryOps.recountRequestedBanner}</AlertDescription>
              </Alert>
            ) : null}

            <FilterToolbar
              searchValue={lineSearch}
              onSearchChange={(val) => {
                setLineSearch(val);
                setLinesPage(1);
              }}
              searchInputId="stock-count-line-search"
              searchLabel={drawer.searchLabel}
              searchPlaceholder={drawer.searchPlaceholder}
              summaryText={formatMessage(drawer.linesCount, {
                count: linesMeta?.totalItems ?? lines.length,
              })}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    aria-label={drawer.filterLineStatusAria}
                    value={lineStatusFilter}
                    onChange={(event) => {
                      setLineStatusFilter(event.target.value as LineStatusFilter);
                      setLinesPage(1);
                    }}
                    className="w-44"
                  >
                    <option value="">{drawer.lineStatuses.all}</option>
                    <option value="PENDING">{drawer.lineStatuses.pending}</option>
                    <option value="COUNTED">{drawer.lineStatuses.counted}</option>
                    <option value="RECOUNT_REQUIRED">{drawer.lineStatuses.recountRequired}</option>
                    <option value="ADJUSTED">{drawer.lineStatuses.adjusted}</option>
                    <option value="SKIPPED">{drawer.lineStatuses.skipped}</option>
                  </Select>
                  {!summary.blindMasked ? (
                    <button
                      type="button"
                      aria-pressed={onlyVariance}
                      onClick={() => {
                        setOnlyVariance((prev) => !prev);
                        setLinesPage(1);
                      }}
                      className="erp-chip"
                    >
                      {drawer.varianceOnlyChip}
                    </button>
                  ) : null}
                </div>
              }
            />

            {linesQuery.isLoading ? (
              <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
            ) : lines.length === 0 ? (
              <EmptyState
                title={t.emptyStates.noRecords}
                description={t.emptyStates.tryDifferentFilter}
              />
            ) : (
              <>
                <h3 id="stock-count-lines-heading" className="sr-only">
                  {drawer.linesHeading}
                </h3>
                <ResponsiveTableWrapper
                  headingId="stock-count-lines-heading"
                  mode="stack"
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        {canManage &&
                        (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") ? (
                          <th className="w-8" />
                        ) : null}
                        <th className="min-w-[180px]">{t.table.name}</th>
                        <th className="min-w-[115px]">{t.table.status}</th>
                        {!summary.blindMasked ? (
                          <th className="min-w-[110px] text-end">{drawer.systemHeader}</th>
                        ) : null}
                        <th className="min-w-[270px]">{drawer.shelfCountHeader}</th>
                        {!summary.blindMasked ? (
                          <th className="min-w-[125px] text-end">{drawer.varianceHeader}</th>
                        ) : null}
                        <th className="min-w-[85px] text-end">{drawer.attemptsHeader}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {lines.map((line) => {
                        const bilingual = formatBilingualName(
                          line.productName,
                          line.productNameSecondary,
                        );
                        const draft = getLineDraft(line);
                        const isEditable =
                          canCount &&
                          summary.status === "IN_PROGRESS" &&
                          line.status !== "SKIPPED" &&
                          line.status !== "ADJUSTED";
                        const varianceSign = (() => {
                          if (!line.varianceBaseQuantity) return 0;
                          try {
                            return compareDecimal(line.varianceBaseQuantity, "0");
                          } catch {
                            return 0;
                          }
                        })();

                        return (
                          <tr key={line.id}>
                            {canManage &&
                            (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") ? (
                              <td
                                data-label={inv.countsTab.selectHeader}
                                className="align-top pt-3"
                              >
                                <Checkbox
                                  aria-label={formatMessage(drawer.selectLineAria, {
                                    sku: line.sku,
                                  })}
                                  checked={selectedLineIds.has(line.id)}
                                  onChange={() => toggleLineSelected(line.id)}
                                />
                              </td>
                            ) : null}
                            <td data-label={t.table.name} data-stack-primary>
                              <div className="min-w-0">
                                <p className="font-medium text-[var(--text-primary)]">
                                  <span className="font-mono text-xs">{line.sku}</span> —{" "}
                                  {bilingual.primary}
                                </p>
                                {bilingual.secondary ? (
                                  <p className="truncate font-myanmar text-xs text-[var(--text-muted)]">
                                    {bilingual.secondary}
                                  </p>
                                ) : null}
                                {line.recountReason ? (
                                  <p className="mt-0.5 text-[11px] font-medium text-[var(--status-danger-fg)]">
                                    {formatMessage(drawer.recountNotePrefix, {
                                      reason: line.recountReason,
                                    })}
                                  </p>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={t.table.status}>
                              <StatusBadge
                                status={line.status}
                                label={localizeStatus(line.status)}
                              />
                            </td>
                            {!summary.blindMasked ? (
                              <td
                                data-label={drawer.systemHeader}
                                className="text-end font-mono text-xs tabular-nums"
                              >
                                {line.systemQuantitySnapshot ? (
                                  <div>
                                    <QuantityDisplay
                                      value={line.systemQuantitySnapshot}
                                      scale={quantityScale}
                                      unitCode={line.baseUnitCode}
                                    />
                                    {line.hasStockChangedSinceCount && line.liveQuantityOnHand ? (
                                      <div className="mt-0.5 text-[11px] text-[var(--status-warning-fg)]">
                                        {drawer.livePrefix}{" "}
                                        <QuantityDisplay
                                          value={line.liveQuantityOnHand}
                                          scale={quantityScale}
                                          unitCode={line.baseUnitCode}
                                        />
                                      </div>
                                    ) : null}
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </td>
                            ) : null}
                            <td data-label={drawer.shelfCountHeader}>
                              {isEditable ? (
                                <form
                                  onSubmit={(e) => handleSaveLineForm(e, line)}
                                  className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:justify-start"
                                >
                                  <Select
                                    aria-label={formatMessage(drawer.unitForSkuAria, {
                                      sku: line.sku,
                                    })}
                                    value={draft.unitId}
                                    onChange={(e) => updateDraft(line, { unitId: e.target.value })}
                                    className="min-h-[40px] w-24 text-xs"
                                  >
                                    {line.availableUnits.map((u) => (
                                      <option key={u.unitId} value={u.unitId}>
                                        {u.unitCode}
                                      </option>
                                    ))}
                                  </Select>
                                  <Input
                                    aria-label={formatMessage(drawer.qtyForSkuAria, {
                                      sku: line.sku,
                                    })}
                                    data-testid={`count-qty-${line.sku}`}
                                    inputMode="decimal"
                                    value={draft.enteredQuantity}
                                    onChange={(e) =>
                                      updateDraft(line, { enteredQuantity: e.target.value })
                                    }
                                    placeholder="0"
                                    className="min-h-[40px] w-24 font-mono text-xs tabular-nums"
                                  />
                                  <Button
                                    type="submit"
                                    size="sm"
                                    data-testid={`save-count-${line.sku}`}
                                    disabled={recordCountMutation.isPending}
                                    className="min-h-[40px]"
                                  >
                                    {t.actions.save}
                                  </Button>
                                </form>
                              ) : line.countedBaseQuantity ? (
                                <div className="font-mono text-xs tabular-nums">
                                  <QuantityDisplay
                                    value={line.countedBaseQuantity}
                                    scale={quantityScale}
                                    unitCode={line.baseUnitCode}
                                  />
                                  {line.enteredQuantity && line.countedUnitCode ? (
                                    <span className="ml-1 text-[11px] text-[var(--text-muted)]">
                                      ({line.enteredQuantity} {line.countedUnitCode})
                                    </span>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">
                                  {drawer.notCounted}
                                </span>
                              )}
                            </td>
                            {!summary.blindMasked ? (
                              <td
                                data-label={drawer.varianceHeader}
                                className={
                                  varianceSign > 0
                                    ? "text-end font-mono text-xs font-semibold text-[var(--status-success-fg)] tabular-nums"
                                    : varianceSign < 0
                                      ? "text-end font-mono text-xs font-semibold text-[var(--status-danger-fg)] tabular-nums"
                                      : "text-end font-mono text-xs text-[var(--text-secondary)] tabular-nums"
                                }
                              >
                                {line.varianceBaseQuantity ? (
                                  <div>
                                    <QuantityDisplay
                                      value={line.varianceBaseQuantity}
                                      scale={quantityScale}
                                      unitCode={line.baseUnitCode}
                                      showPositiveSign
                                    />
                                    {line.varianceValue ? (
                                      <div className="text-[11px] font-normal text-[var(--text-muted)]">
                                        {formatMoneyDisplay(
                                          line.varianceValue,
                                          currencyScale,
                                          currency,
                                        )}
                                      </div>
                                    ) : null}
                                  </div>
                                ) : (
                                  "—"
                                )}
                              </td>
                            ) : null}
                            <td data-label={drawer.attemptsHeader} className="text-end">
                              {line.entries.length > 0 ? (
                                <div className="space-y-1 text-end">
                                  <button
                                    type="button"
                                    onClick={() => toggleHistory(line.id)}
                                    className="inline-flex items-center gap-1 text-xs font-medium text-[var(--accent-interactive)] hover:underline"
                                  >
                                    <History className="size-3" aria-hidden="true" />
                                    <span>{line.entries.length}x</span>
                                  </button>
                                  {expandedHistoryIds.has(line.id) ? (
                                    <div className="mt-1 space-y-1 rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] p-2 text-start text-[11px]">
                                      {line.entries.map((entry) => (
                                        <div key={entry.id} className="font-mono">
                                          {formatMessage(drawer.attemptEntry, {
                                            attempt: entry.attemptNumber,
                                            qty: entry.enteredQuantity,
                                            unit: entry.unitCode,
                                            staff: entry.countedByName ?? inv.common.staffFallback,
                                          })}
                                        </div>
                                      ))}
                                    </div>
                                  ) : null}
                                </div>
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">0</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </>
            )}

            {linesMeta && linesMeta.totalPages > 1 ? (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--text-secondary)]">
                <span>
                  {formatMessage(inv.pagination.skusPageSummary, {
                    page: linesMeta.page,
                    totalPages: linesMeta.totalPages,
                    totalItems: linesMeta.totalItems,
                  })}
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!linesMeta.hasPreviousPage}
                    onClick={() => setLinesPage((p) => Math.max(1, p - 1))}
                  >
                    {inv.pagination.previous}
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!linesMeta.hasNextPage}
                    onClick={() => setLinesPage((p) => p + 1)}
                  >
                    {inv.pagination.next}
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </SlideOverDrawer>

      <ModalDialog
        open={recountOpen}
        onClose={() => {
          setRecountOpen(false);
          setModalError(null);
        }}
        title={t.inventoryOps.requestRecount}
        description={formatMessage(drawer.recountDialogDesc, { count: selectedLineIds.size })}
        testId="request-recount-dialog"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setModalError(null);
            recountMutation.mutate();
          }}
        >
          {modalError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{drawer.recountErrorTitle}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="recount-reason">{drawer.recountReasonLabel}</Label>
            <Input
              id="recount-reason"
              value={recountReason}
              onChange={(e) => setRecountReason(e.target.value)}
              placeholder={drawer.recountReasonPlaceholder}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setRecountOpen(false);
                setModalError(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={recountMutation.isPending}>
              {recountMutation.isPending ? drawer.sendingButton : t.inventoryOps.requestRecount}
            </Button>
          </div>
        </form>
      </ModalDialog>

      <ModalDialog
        open={approveOpen}
        onClose={() => {
          setApproveOpen(false);
          setModalError(null);
        }}
        title={t.inventoryOps.approveCount}
        description={drawer.approveDialogDesc}
        testId="approve-stock-count-dialog"
      >
        <div className="space-y-3">
          {modalError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{drawer.approveErrorTitle}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="approve-count-notes">{drawer.approveNotesLabel}</Label>
            <Input
              id="approve-count-notes"
              value={approveNotes}
              onChange={(e) => setApproveNotes(e.target.value)}
              placeholder={drawer.approveNotesPlaceholder}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setApproveOpen(false);
                setModalError(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              data-testid="confirm-approve-stock-count"
              disabled={approveMutation.isPending}
              onClick={() => {
                setModalError(null);
                approveMutation.mutate();
              }}
            >
              {approveMutation.isPending
                ? inv.adjustDrawer.postingButton
                : t.inventoryOps.approveCount}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={cancelOpen}
        onClose={() => {
          setCancelOpen(false);
          setModalError(null);
        }}
        title={t.inventoryOps.cancelCount}
        description={drawer.cancelDialogDesc}
        testId="cancel-stock-count-dialog"
      >
        <form
          className="space-y-3"
          onSubmit={(event) => {
            event.preventDefault();
            setModalError(null);
            cancelMutation.mutate();
          }}
        >
          {modalError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{drawer.cancelErrorTitle}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="cancel-count-reason">{drawer.cancelReasonLabel}</Label>
            <Input
              id="cancel-count-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={drawer.cancelReasonPlaceholder}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => {
                setCancelOpen(false);
                setModalError(null);
              }}
            >
              {t.common.cancel}
            </Button>
            <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? drawer.cancellingButton : t.inventoryOps.cancelCount}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </>
  );
}
