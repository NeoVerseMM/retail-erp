"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, generateSafeUuid } from "@retail-erp/shared-utils";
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
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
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

  const detailQuery = useQuery({
    queryKey: ["stock-count-detail", stockCountId],
    enabled: open && Boolean(stockCountId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts/{id}", {
        params: { path: { id: stockCountId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load stock count session."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load count lines."));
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
        throw new Error(extractApiErrorMessage(error, `Failed to record count for ${line.sku}.`));
      }
      return data;
    },
    onSuccess: (updated) => {
      setActionError(null);
      pushToast({
        title: `Saved count for ${updated.sku}: ${updated.enteredQuantity} ${updated.countedUnitCode ?? updated.baseUnitCode}`,
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Could not save count.");
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (skipUncounted: boolean) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/submit", {
        params: { path: { id: stockCountId! } },
        body: { skipUncounted },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to submit stock count."));
      }
      return data;
    },
    onSuccess: (submitted) => {
      setActionError(null);
      pushToast({ title: `Submitted ${submitted.countNumber} for review`, variant: "success" });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Submit failed.");
    },
  });

  const recountMutation = useMutation({
    mutationFn: async () => {
      const ids = [...selectedLineIds];
      if (ids.length === 0) {
        throw new Error("Select at least one line to send for recount.");
      }
      if (!recountReason.trim()) {
        throw new Error("Enter a recount reason.");
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/recount", {
        params: { path: { id: stockCountId! } },
        body: { lineIds: ids, reason: recountReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to request recount."));
      }
      return data;
    },
    onSuccess: () => {
      setActionError(null);
      setRecountOpen(false);
      setRecountReason("");
      setSelectedLineIds(new Set());
      pushToast({ title: "Recount requested — returned session to In Progress", variant: "info" });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Recount request failed.");
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/approve", {
        params: {
          path: { id: stockCountId! },
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          ...(approveNotes.trim() ? { notes: approveNotes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to approve stock count."));
      }
      return data;
    },
    onSuccess: (approved) => {
      setActionError(null);
      setApproveOpen(false);
      setApproveNotes("");
      pushToast({
        title: `Approved ${approved.countNumber} (${approved.adjustedLines} adjustment(s) posted)`,
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Approval failed.");
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!cancelReason.trim()) {
        throw new Error("Enter a cancellation reason.");
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/cancel", {
        params: { path: { id: stockCountId! } },
        body: { reason: cancelReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to cancel stock count."));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setActionError(null);
      setCancelOpen(false);
      setCancelReason("");
      pushToast({ title: `Cancelled ${cancelled.countNumber}`, variant: "info" });
      refreshSession();
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : "Cancel failed.");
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
        onClose={onClose}
        title={
          summary
            ? `${summary.countNumber}${summary.title ? ` — ${summary.title}` : ""}`
            : "Stock Count Session"
        }
        description={
          summary
            ? `${summary.branchCode} • ${localizeStatus(summary.countType)} • ${summary.totalLines} item(s)`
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
                        Skip Remaining & Submit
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
                        {submitMutation.isPending ? "Submitting..." : t.inventoryOps.submitCount}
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
              </div>
            </div>
          ) : undefined
        }
      >
        {detailQuery.isLoading ? (
          <TableSkeleton rows={5} columns={5} label={t.actions.loading} />
        ) : !summary ? (
          <EmptyState
            title="Session not found"
            description="Unable to load this stock count session."
          />
        ) : (
          <div className="space-y-3.5">
            {actionError ? (
              <Alert variant="destructive">
                <AlertTitle>Action failed</AlertTitle>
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
                Progress: {progressPct}% ({summary.countedLines + summary.adjustedLines}/
                {summary.totalLines} counted
                {summary.recountLines > 0 ? `, ${summary.recountLines} recount` : ""}
                {!summary.blindMasked && summary.varianceLines !== null
                  ? `, ${summary.varianceLines} variance(s)`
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
                <AlertTitle>Recount Required ({summary.recountLines})</AlertTitle>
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
              searchLabel="Search line SKU or product"
              searchPlaceholder="Search SKU, name, or barcode..."
              summaryText={`${linesMeta?.totalItems ?? lines.length} line(s)`}
              filters={
                <div className="flex flex-wrap items-center gap-2">
                  <Select
                    aria-label="Filter line status"
                    value={lineStatusFilter}
                    onChange={(event) => {
                      setLineStatusFilter(event.target.value as LineStatusFilter);
                      setLinesPage(1);
                    }}
                    className="w-44"
                  >
                    <option value="">All line statuses</option>
                    <option value="PENDING">Pending</option>
                    <option value="COUNTED">Counted</option>
                    <option value="RECOUNT_REQUIRED">Recount Required</option>
                    <option value="ADJUSTED">Adjusted</option>
                    <option value="SKIPPED">Skipped</option>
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
                      Variance only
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
                  Stock Count Lines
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
                          <th className="min-w-[110px] text-end">System</th>
                        ) : null}
                        <th className="min-w-[270px]">Shelf Count Entry</th>
                        {!summary.blindMasked ? (
                          <th className="min-w-[125px] text-end">Variance</th>
                        ) : null}
                        <th className="min-w-[85px] text-end">Attempts</th>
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
                              <td className="align-top pt-3">
                                <input
                                  type="checkbox"
                                  aria-label={`Select ${line.sku}`}
                                  checked={selectedLineIds.has(line.id)}
                                  onChange={() => toggleLineSelected(line.id)}
                                  className="h-4 w-4 rounded border-[var(--border-subtle)] accent-[var(--accent-interactive)]"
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
                                    Recount note: {line.recountReason}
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
                                data-label="System"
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
                                        Live:{" "}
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
                            <td data-label="Shelf Count Entry">
                              {isEditable ? (
                                <form
                                  onSubmit={(e) => handleSaveLineForm(e, line)}
                                  className="flex flex-wrap items-center gap-1.5"
                                >
                                  <Select
                                    aria-label={`Unit for ${line.sku}`}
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
                                    aria-label={`Counted quantity for ${line.sku}`}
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
                                    Save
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
                                  Not counted
                                </span>
                              )}
                            </td>
                            {!summary.blindMasked ? (
                              <td
                                data-label="Variance"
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
                            <td data-label="Attempts" className="text-end">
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
                                    <div className="mt-1 space-y-1 rounded bg-[var(--bg-subtle)] p-2 text-start text-[11px]">
                                      {line.entries.map((entry) => (
                                        <div key={entry.id} className="font-mono">
                                          #{entry.attemptNumber}: {entry.enteredQuantity}{" "}
                                          {entry.unitCode} ({entry.countedByName ?? "Staff"})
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
                  Page {linesMeta.page} of {linesMeta.totalPages} ({linesMeta.totalItems} SKUs)
                </span>
                <div className="flex items-center gap-1.5">
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!linesMeta.hasPreviousPage}
                    onClick={() => setLinesPage((p) => Math.max(1, p - 1))}
                  >
                    Previous
                  </Button>
                  <Button
                    type="button"
                    size="sm"
                    variant="outline"
                    disabled={!linesMeta.hasNextPage}
                    onClick={() => setLinesPage((p) => p + 1)}
                  >
                    Next
                  </Button>
                </div>
              </div>
            ) : null}
          </div>
        )}
      </SlideOverDrawer>

      <ModalDialog
        open={recountOpen}
        onClose={() => setRecountOpen(false)}
        title={t.inventoryOps.requestRecount}
        description={`Flag ${selectedLineIds.size} selected item(s) for mandatory recounting and reopen session.`}
        testId="request-recount-dialog"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="recount-reason">Recount Reason</Label>
            <Input
              id="recount-reason"
              value={recountReason}
              onChange={(e) => setRecountReason(e.target.value)}
              placeholder="e.g., High variance on cable rolls; check back storeroom"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRecountOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              disabled={recountMutation.isPending}
              onClick={() => recountMutation.mutate()}
            >
              {recountMutation.isPending ? "Sending..." : t.inventoryOps.requestRecount}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={approveOpen}
        onClose={() => setApproveOpen(false)}
        title={t.inventoryOps.approveCount}
        description="Posts immutable stock ledger adjustments for every counted line with non-zero variance without distorting product WAC."
        testId="approve-stock-count-dialog"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="approve-count-notes">Manager Approval Notes (optional)</Label>
            <Input
              id="approve-count-notes"
              value={approveNotes}
              onChange={(e) => setApproveNotes(e.target.value)}
              placeholder="e.g., Reviewed with senior staff after shelf recount"
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setApproveOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              data-testid="confirm-approve-stock-count"
              disabled={approveMutation.isPending}
              onClick={() => approveMutation.mutate()}
            >
              {approveMutation.isPending ? "Posting..." : t.inventoryOps.approveCount}
            </Button>
          </div>
        </div>
      </ModalDialog>

      <ModalDialog
        open={cancelOpen}
        onClose={() => setCancelOpen(false)}
        title={t.inventoryOps.cancelCount}
        description="Cancelling closes this count session permanently with zero stock ledger changes."
        testId="cancel-stock-count-dialog"
      >
        <div className="space-y-3">
          <div className="space-y-1.5">
            <Label htmlFor="cancel-count-reason">Cancellation Reason</Label>
            <Input
              id="cancel-count-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder="e.g., Opened duplicate cycle count session"
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCancelOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="button"
              variant="destructive"
              disabled={cancelMutation.isPending}
              onClick={() => cancelMutation.mutate()}
            >
              {cancelMutation.isPending ? "Cancelling..." : t.inventoryOps.cancelCount}
            </Button>
          </div>
        </div>
      </ModalDialog>
    </>
  );
}
