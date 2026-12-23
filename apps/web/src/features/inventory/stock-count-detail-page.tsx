"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, Check, EyeOff, History, RotateCcw, Send, XCircle } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { computeSessionProgressPercent, validateCountedQuantityInput } from "./stock-count-helpers";

type StockCountLineDto = components["schemas"]["StockCountLineItemDto"];
type LineStatusFilter = "" | "PENDING" | "COUNTED" | "RECOUNT_REQUIRED" | "SKIPPED" | "ADJUSTED";

class StockCountHttpError extends Error {
  readonly status: number | undefined;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "StockCountHttpError";
    this.status = status;
  }
}

interface LineDraft {
  readonly unitId: string;
  readonly enteredQuantity: string;
  readonly notes: string;
}

export interface StockCountDetailPageProps {
  readonly stockCountId: string;
}

export function StockCountDetailPage({ stockCountId }: StockCountDetailPageProps) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canCount = hasPermission("inventory.count");
  const canManage = hasPermission("inventory.count.manage");
  const canApprove = hasPermission("inventory.adjust.approve");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/inventory?tab=counts");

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

  const detailQuery = useQuery({
    queryKey: ["stock-count-detail", stockCountId],
    enabled: canRead && Boolean(stockCountId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/stock-counts/{id}", {
        params: { path: { id: stockCountId } },
      });
      if (error || !data) {
        throw new StockCountHttpError(
          extractApiErrorMessage(error, t("inventory.countsTab.loadSessionsError")),
          response.status,
        );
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
    enabled: canRead && Boolean(stockCountId) && Boolean(detailQuery.data),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts/{id}/lines", {
        params: {
          path: { id: stockCountId },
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
        throw new Error(extractApiErrorMessage(error, t("inventory.countDrawer.loadLinesError")));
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
        {
          invalidFormat: t("inventory.countDrawer.validation.invalidFormat"),
          negative: t("inventory.countDrawer.validation.negative"),
          wholeNumbersOnly: t("inventory.countDrawer.validation.wholeNumbersOnly"),
        },
      );
      if (!check.valid) {
        throw new Error(`${line.sku}: ${check.message}`);
      }

      const { data, error } = await apiClient.POST(
        "/api/v1/stock-counts/{id}/lines/{lineId}/count",
        {
          params: { path: { id: stockCountId, lineId: line.id } },
          body: {
            unitId: selectedUnit?.unitId ?? line.baseUnitId,
            enteredQuantity: check.normalized,
            ...(draft.notes.trim() ? { notes: draft.notes.trim() } : {}),
          },
        },
      );
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(
            error,
            t("inventory.countDrawer.recordLineError", { sku: line.sku }),
          ),
        );
      }
      return data;
    },
    onSuccess: (updated) => {
      setActionError(null);
      pushToast({
        title: t("inventory.countDrawer.savedLineToast", {
          sku: updated.sku,
          qty: updated.enteredQuantity ?? "0",
          unit: updated.countedUnitCode ?? updated.baseUnitCode,
        }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : t("inventory.countDrawer.saveLineErrorFallback"),
      );
    },
  });

  const submitMutation = useMutation({
    mutationFn: async (skipUncounted: boolean) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/submit", {
        params: { path: { id: stockCountId } },
        body: { skipUncounted },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.countDrawer.submitError")));
      }
      return data;
    },
    onSuccess: (submitted) => {
      setActionError(null);
      pushToast({
        title: t("inventory.countDrawer.submittedToast", { countNumber: submitted.countNumber }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setActionError(
        err instanceof Error ? err.message : t("inventory.countDrawer.submitErrorFallback"),
      );
    },
  });

  const recountMutation = useMutation({
    mutationFn: async () => {
      const ids = [...selectedLineIds];
      if (ids.length === 0) {
        throw new Error(t("inventory.countDrawer.recountSelectLineError"));
      }
      if (!recountReason.trim()) {
        throw new Error(t("inventory.countDrawer.recountReasonRequired"));
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/recount", {
        params: { path: { id: stockCountId } },
        body: { lineIds: ids, reason: recountReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.countDrawer.recountError")));
      }
      return data;
    },
    onSuccess: () => {
      setActionError(null);
      setModalError(null);
      setRecountOpen(false);
      setRecountReason("");
      setSelectedLineIds(new Set());
      pushToast({ title: t("inventory.countDrawer.recountRequestedToast"), variant: "info" });
      refreshSession();
    },
    onError: (err) => {
      setModalError(
        err instanceof Error ? err.message : t("inventory.countDrawer.recountErrorFallback"),
      );
    },
  });

  const approveMutation = useMutation({
    mutationFn: async () => {
      const body = {
        ...(approveNotes.trim() ? { notes: approveNotes.trim() } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/approve", {
        params: {
          path: { id: stockCountId },
          header: {
            "Idempotency-Key": idempotency.getKey("approve-count", { id: stockCountId, ...body }),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.countDrawer.approveError")));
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
        title: t("inventory.countDrawer.approvedToast", {
          countNumber: approved.countNumber,
          count: approved.adjustedLines,
        }),
        variant: "success",
      });
      refreshSession();
    },
    onError: (err) => {
      setModalError(err instanceof Error ? err.message : t("errors.approvalFailed"));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      if (!cancelReason.trim()) {
        throw new Error(t("inventory.countDrawer.cancelReasonRequired"));
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-counts/{id}/cancel", {
        params: { path: { id: stockCountId } },
        body: { reason: cancelReason.trim() },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.countDrawer.cancelError")));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      setActionError(null);
      setModalError(null);
      setCancelOpen(false);
      setCancelReason("");
      pushToast({
        title: t("inventory.countDrawer.cancelledToast", { countNumber: cancelled.countNumber }),
        variant: "info",
      });
      refreshSession();
    },
    onError: (err) => {
      setModalError(
        err instanceof Error ? err.message : t("inventory.countDrawer.cancelErrorFallback"),
      );
    },
  });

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

  const baseBreadcrumbs = [
    { label: t("nav.inventory"), href: "/admin/inventory" },
    { label: t("inventoryOps.tabStockCounts"), href: returnTo },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="stock-count-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.stockCountDetails") }]}
          title={t("detailNav.stockCountDetails")}
        />
        <PermissionDeniedAlert
          permission="inventory.read"
          title={t("detailNav.unauthorizedTitle")}
        />
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={returnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (detailQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="stock-count-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={6} columns={5} label={t("actions.loading")} />
      </div>
    );
  }

  if (detailQuery.isError) {
    const isNotFound =
      detailQuery.error instanceof StockCountHttpError && detailQuery.error.status === 404;
    return (
      <div className="space-y-3" data-testid="stock-count-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[
            ...baseBreadcrumbs,
            {
              label: isNotFound ? t("detailNav.notFoundTitle") : t("detailNav.stockCountDetails"),
            },
          ]}
          title={
            isNotFound ? t("detailNav.notFoundTitle") : t("inventory.countDrawer.loadErrorTitle")
          }
        />
        {isNotFound ? (
          <EmptyState
            title={t("inventory.countDrawer.notFoundTitle")}
            description={t("inventory.countDrawer.notFoundDesc")}
            secondaryAction={
              <Button asChild variant="outline" size="sm">
                <Link href={returnTo}>{t("detailNav.backToList")}</Link>
              </Button>
            }
          />
        ) : (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("inventory.countDrawer.loadErrorTitle")}</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>{detailQuery.error.message}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void detailQuery.refetch()}
                >
                  {t("actions.retry")}
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link href={returnTo}>{t("detailNav.backToList")}</Link>
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
      </div>
    );
  }

  const summary = detailQuery.data;
  if (!summary) {
    return (
      <div className="space-y-3" data-testid="stock-count-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.notFoundTitle") }]}
          title={t("inventory.countDrawer.notFoundTitle")}
        />
        <EmptyState
          title={t("inventory.countDrawer.notFoundTitle")}
          description={t("inventory.countDrawer.notFoundDesc")}
          secondaryAction={
            <Button asChild variant="outline" size="sm">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const lines = linesQuery.data?.data ?? [];
  const linesMeta = linesQuery.data?.meta;
  const progressPct = computeSessionProgressPercent(summary);

  return (
    <div className="space-y-3.5" data-testid="stock-count-detail-page">
      <PageHeader
        backHref={returnTo}
        breadcrumbs={[...baseBreadcrumbs, { label: summary.countNumber }]}
        title={`${summary.countNumber}${summary.title ? ` — ${summary.title}` : ""}`}
        subtitle={t("inventory.countDrawer.description", {
          branchCode: summary.branchCode,
          countType: localizeStatus(summary.countType),
          totalLines: summary.totalLines,
        })}
        badge={
          <>
            <StatusBadge status={summary.status} size="md" />
            <StatusBadge status={summary.countType} size="sm" />
            {summary.isBlind ? (
              <StatusBadge
                status="BLIND_COUNT"
                tone="neutral"
                icon={<EyeOff className="size-3.5" aria-hidden="true" />}
              />
            ) : null}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {canManage && (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setCancelOpen(true)}
                className="gap-1.5"
              >
                <XCircle className="size-3.5" aria-hidden="true" />
                <span>{t("inventoryOps.cancelCount")}</span>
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
                  {t("inventoryOps.requestRecount")} ({selectedLineIds.size})
                </span>
              </Button>
            ) : null}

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
                    {t("inventory.countDrawer.skipRemainingButton")}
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
                      ? t("inventory.countDrawer.submittingButton")
                      : t("inventoryOps.submitCount")}
                  </span>
                </Button>
              </>
            ) : null}

            {summary.status === "SUBMITTED" && canApprove ? (
              <Button
                type="button"
                size="sm"
                data-testid="approve-stock-count-button"
                disabled={approveMutation.isPending || summary.makerCheckerBlocked}
                onClick={() => setApproveOpen(true)}
                className="gap-1.5"
              >
                <Check className="size-3.5" aria-hidden="true" />
                <span>{t("inventoryOps.approveCount")}</span>
              </Button>
            ) : null}
          </div>
        }
      />

      {summary.makerCheckerBlocked && summary.status === "SUBMITTED" ? (
        <Alert data-testid="stock-count-maker-checker-notice">
          <AlertTitle>{t("controls.makerCheckerBlockedTitle")}</AlertTitle>
          <AlertDescription>{t("controls.makerCheckerSelfApproveStockCountHint")}</AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] px-3.5 py-2">
        <span className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
          {t("inventory.countDrawer.progressBase", {
            pct: progressPct,
            counted: summary.countedLines + summary.adjustedLines,
            total: summary.totalLines,
          })}
          {summary.recountLines > 0
            ? t("inventory.countDrawer.progressRecountSuffix", {
                count: summary.recountLines,
              })
            : ""}
          {!summary.blindMasked && typeof summary.varianceLines === "number"
            ? t("inventory.countDrawer.progressVarianceSuffix", {
                count: summary.varianceLines,
              })
            : ""}
          )
        </span>
      </div>

      {summary.blindMasked ? (
        <Alert>
          <EyeOff className="size-4" aria-hidden="true" />
          <AlertTitle>{t("inventoryOps.blindCountBadge")}</AlertTitle>
          <AlertDescription>{t("inventoryOps.blindMaskedBanner")}</AlertDescription>
        </Alert>
      ) : null}

      {summary.recountLines > 0 ? (
        <Alert variant="destructive">
          <AlertTriangle className="size-4" aria-hidden="true" />
          <AlertTitle>
            {t("inventory.countDrawer.recountRequiredBannerTitle", {
              count: summary.recountLines,
            })}
          </AlertTitle>
          <AlertDescription>{t("inventoryOps.recountRequestedBanner")}</AlertDescription>
        </Alert>
      ) : null}

      <Card variant="worklist">
        <FilterToolbar
          embedded
          searchValue={lineSearch}
          onSearchChange={(val) => {
            setLineSearch(val);
            setLinesPage(1);
          }}
          searchInputId="stock-count-line-search"
          searchLabel={t("inventory.countDrawer.searchLabel")}
          searchPlaceholder={t("inventory.countDrawer.searchPlaceholder")}
          summaryText={t("common.linesCount", {
            count: linesMeta?.totalItems ?? lines.length,
          })}
          filters={
            <div className="flex flex-wrap items-center gap-2">
              <FilterDropdown<LineStatusFilter>
                ariaLabel={t("inventory.countDrawer.filterLineStatusAria")}
                testId="stock-count-line-status-filter"
                value={lineStatusFilter}
                options={[
                  { value: "", label: t("inventory.countDrawer.lineStatuses.all") },
                  { value: "PENDING", label: t("inventory.countDrawer.lineStatuses.pending") },
                  { value: "COUNTED", label: t("status.COUNTED") },
                  { value: "RECOUNT_REQUIRED", label: t("status.RECOUNT_REQUIRED") },
                  { value: "ADJUSTED", label: t("status.ADJUSTED") },
                  { value: "SKIPPED", label: t("status.SKIPPED") },
                ]}
                onChange={(nextStatus) => {
                  setLineStatusFilter(nextStatus);
                  setLinesPage(1);
                }}
              />
              {!summary.blindMasked ? (
                <FilterDropdown<"" | "VARIANCE">
                  ariaLabel={t("inventory.countDrawer.varianceOnlyChip")}
                  testId="stock-count-variance-filter"
                  value={onlyVariance ? "VARIANCE" : ""}
                  options={[
                    { value: "", label: t("filters.all") },
                    { value: "VARIANCE", label: t("inventory.countDrawer.varianceOnlyChip") },
                  ]}
                  onChange={(nextVal) => {
                    setOnlyVariance(nextVal === "VARIANCE");
                    setLinesPage(1);
                  }}
                />
              ) : null}
            </div>
          }
        />

        <CardContent className="p-0">
          {linesQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={5} columns={5} label={t("actions.loading")} />
            </div>
          ) : lines.length === 0 ? (
            <div className="p-4">
              <EmptyState
                title={t("emptyStates.noRecords")}
                description={t("emptyStates.tryDifferentFilter")}
              />
            </div>
          ) : (
            <>
              <h3 id="stock-count-lines-heading" className="sr-only">
                {t("inventory.countDrawer.linesHeading")}
              </h3>
              <ResponsiveTableWrapper
                headingId="stock-count-lines-heading"
                mode="stack"
                flush
                stickyHeader
              >
                <table className="responsive-table">
                  <thead>
                    <tr>
                      {canManage &&
                      (summary.status === "IN_PROGRESS" || summary.status === "SUBMITTED") ? (
                        <th className="w-8" />
                      ) : null}
                      <th className="min-w-[180px]">{t("table.name")}</th>
                      <th className="min-w-[115px]">{t("table.status")}</th>
                      {!summary.blindMasked ? (
                        <th className="min-w-[110px] text-end">
                          {t("inventory.countDrawer.systemHeader")}
                        </th>
                      ) : null}
                      <th className="min-w-[270px]">
                        {t("inventory.countDrawer.shelfCountHeader")}
                      </th>
                      {!summary.blindMasked ? (
                        <th className="min-w-[125px] text-end">{t("table.variance")}</th>
                      ) : null}
                      <th className="min-w-[85px] text-end">
                        {t("inventory.countDrawer.attemptsHeader")}
                      </th>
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
                              data-label={t("inventory.countsTab.selectHeader")}
                              className="pt-3 align-top"
                            >
                              <Checkbox
                                aria-label={t("inventory.countDrawer.selectLineAria", {
                                  sku: line.sku,
                                })}
                                checked={selectedLineIds.has(line.id)}
                                onChange={() => toggleLineSelected(line.id)}
                              />
                            </td>
                          ) : null}
                          <td data-label={t("table.name")} data-stack-primary>
                            <div className="min-w-0">
                              <p className="font-medium text-[var(--text-primary)]">
                                <span className="erp-type-table-cell font-mono">{line.sku}</span> —{" "}
                                {bilingual.primary}
                              </p>
                              {bilingual.secondary ? (
                                <p className="erp-type-caption erp-cell-clamp font-myanmar text-[var(--text-muted)]">
                                  {bilingual.secondary}
                                </p>
                              ) : null}
                              {line.recountReason ? (
                                <p className="erp-type-helper-text mt-0.5 font-medium text-[var(--status-danger-fg)]">
                                  {t("inventory.countDrawer.recountNotePrefix", {
                                    reason: line.recountReason,
                                  })}
                                </p>
                              ) : null}
                            </div>
                          </td>
                          <td data-label={t("table.status")}>
                            <StatusBadge status={line.status} />
                          </td>
                          {!summary.blindMasked ? (
                            <td
                              data-label={t("inventory.countDrawer.systemHeader")}
                              className="erp-type-table-cell text-end font-sans tabular-nums"
                            >
                              {line.systemQuantitySnapshot ? (
                                <div>
                                  <QuantityDisplay
                                    value={line.systemQuantitySnapshot}
                                    scale={quantityScale}
                                    unitCode={line.baseUnitCode}
                                  />
                                  {line.hasStockChangedSinceCount && line.liveQuantityOnHand ? (
                                    <div className="erp-type-caption mt-0.5 text-[var(--status-warning-fg)]">
                                      {t("inventory.countDrawer.livePrefix")}{" "}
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
                          <td data-label={t("inventory.countDrawer.shelfCountHeader")}>
                            {isEditable ? (
                              <form
                                onSubmit={(e) => handleSaveLineForm(e, line)}
                                className="flex min-w-0 flex-wrap items-center justify-end gap-1.5 sm:justify-start"
                              >
                                <Select
                                  aria-label={t("inventory.countDrawer.unitForSkuAria", {
                                    sku: line.sku,
                                  })}
                                  value={draft.unitId}
                                  onChange={(e) => updateDraft(line, { unitId: e.target.value })}
                                  className="w-24"
                                >
                                  {line.availableUnits.map((u) => (
                                    <option key={u.unitId} value={u.unitId}>
                                      {u.unitCode}
                                    </option>
                                  ))}
                                </Select>
                                <Input
                                  aria-label={t("inventory.countDrawer.qtyForSkuAria", {
                                    sku: line.sku,
                                  })}
                                  data-testid={`count-qty-${line.sku}`}
                                  inputMode="decimal"
                                  value={draft.enteredQuantity}
                                  onChange={(e) =>
                                    updateDraft(line, { enteredQuantity: e.target.value })
                                  }
                                  placeholder="0"
                                  className="w-24 font-sans tabular-nums"
                                />
                                <Button
                                  type="submit"
                                  size="sm"
                                  data-testid={`save-count-${line.sku}`}
                                  disabled={recordCountMutation.isPending}
                                >
                                  {t("actions.save")}
                                </Button>
                              </form>
                            ) : line.countedBaseQuantity ? (
                              <div className="erp-type-table-cell font-sans tabular-nums">
                                <QuantityDisplay
                                  value={line.countedBaseQuantity}
                                  scale={quantityScale}
                                  unitCode={line.baseUnitCode}
                                />
                                {line.enteredQuantity && line.countedUnitCode ? (
                                  <span className="erp-type-caption ms-1 text-[var(--text-muted)]">
                                    ({line.enteredQuantity} {line.countedUnitCode})
                                  </span>
                                ) : null}
                              </div>
                            ) : (
                              <span className="erp-type-caption text-[var(--text-muted)]">
                                {t("inventory.countDrawer.notCounted")}
                              </span>
                            )}
                          </td>
                          {!summary.blindMasked ? (
                            <td
                              data-label={t("table.variance")}
                              className={
                                varianceSign > 0
                                  ? "erp-type-table-cell text-end font-sans font-semibold text-[var(--status-success-fg)] tabular-nums"
                                  : varianceSign < 0
                                    ? "erp-type-table-cell text-end font-sans font-semibold text-[var(--status-danger-fg)] tabular-nums"
                                    : "erp-type-table-cell text-end font-sans text-[var(--text-secondary)] tabular-nums"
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
                                    <div className="erp-type-caption font-normal text-[var(--text-muted)]">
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
                          <td
                            data-label={t("inventory.countDrawer.attemptsHeader")}
                            className="text-end"
                          >
                            {line.entries.length > 0 ? (
                              <div className="space-y-1 text-end">
                                <button
                                  type="button"
                                  onClick={() => toggleHistory(line.id)}
                                  className="erp-type-label inline-flex items-center gap-1 text-[var(--accent-interactive)] hover:underline"
                                >
                                  <History className="size-3" aria-hidden="true" />
                                  <span>{line.entries.length}x</span>
                                </button>
                                {expandedHistoryIds.has(line.id) ? (
                                  <div className="erp-type-caption mt-1 space-y-1 rounded-[var(--radius-sm)] bg-[var(--bg-surface-muted)] p-2 text-start text-[var(--text-secondary)]">
                                    {line.entries.map((entry) => (
                                      <div key={entry.id} className="font-sans tabular-nums">
                                        {t("inventory.countDrawer.attemptEntry", {
                                          attempt: entry.attemptNumber,
                                          qty: entry.enteredQuantity,
                                          unit: entry.unitCode,
                                          staff:
                                            entry.countedByName ??
                                            t("inventory.common.staffFallback"),
                                        })}
                                      </div>
                                    ))}
                                  </div>
                                ) : null}
                              </div>
                            ) : (
                              <span className="erp-type-table-cell text-[var(--text-muted)]">
                                0
                              </span>
                            )}
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {linesMeta && linesMeta.totalPages > 1 ? (
                <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                  <span>
                    {t("inventory.pagination.skusPageSummary", {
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
                      {t("pagination.previous")}
                    </Button>
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      disabled={!linesMeta.hasNextPage}
                      onClick={() => setLinesPage((p) => p + 1)}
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

      <ModalDialog
        open={recountOpen}
        onClose={() => {
          setRecountOpen(false);
          setModalError(null);
        }}
        title={t("inventoryOps.requestRecount")}
        description={t("inventory.countDrawer.recountDialogDesc", { count: selectedLineIds.size })}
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
              <AlertTitle>{t("inventory.countDrawer.recountErrorTitle")}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="recount-reason">{t("inventory.countDrawer.recountReasonLabel")}</Label>
            <Input
              id="recount-reason"
              value={recountReason}
              onChange={(e) => setRecountReason(e.target.value)}
              placeholder={t("inventory.countDrawer.recountReasonPlaceholder")}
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
              {t("common.cancel")}
            </Button>
            <Button type="submit" disabled={recountMutation.isPending}>
              {recountMutation.isPending ? t("actions.sending") : t("inventoryOps.requestRecount")}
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
        title={t("inventoryOps.approveCount")}
        description={t("inventory.countDrawer.approveDialogDesc")}
        testId="approve-stock-count-dialog"
      >
        <div className="space-y-3">
          {modalError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("inventory.countDrawer.approveErrorTitle")}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="approve-count-notes">
              {t("inventory.countDrawer.approveNotesLabel")}
            </Label>
            <Input
              id="approve-count-notes"
              value={approveNotes}
              onChange={(e) => setApproveNotes(e.target.value)}
              placeholder={t("inventory.countDrawer.approveNotesPlaceholder")}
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
              {t("common.cancel")}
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
                ? t("inventory.adjustDrawer.postingButton")
                : t("inventoryOps.approveCount")}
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
        title={t("inventoryOps.cancelCount")}
        description={t("inventory.countDrawer.cancelDialogDesc")}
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
              <AlertTitle>{t("inventory.countDrawer.cancelErrorTitle")}</AlertTitle>
              <AlertDescription>{modalError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="cancel-count-reason">
              {t("inventory.countDrawer.cancelReasonLabel")}
            </Label>
            <Input
              id="cancel-count-reason"
              value={cancelReason}
              onChange={(e) => setCancelReason(e.target.value)}
              placeholder={t("inventory.countDrawer.cancelReasonPlaceholder")}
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
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={cancelMutation.isPending}>
              {cancelMutation.isPending ? t("actions.cancelling") : t("inventoryOps.cancelCount")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
