"use client";

import type { components } from "@retail-erp/api-client";
import { useQuery } from "@tanstack/react-query";
import { ClipboardCheck, EyeOff, Plus, Sparkles } from "lucide-react";
import { useState } from "react";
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
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn, TranslationKey } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { CreateStockCountDialog } from "./create-stock-count-dialog";
import { StockCountDetailDrawer } from "./stock-count-detail-drawer";
import { computeSessionProgressPercent, type PriorityReason } from "./stock-count-helpers";

type BranchRow = components["schemas"]["BranchItemDto"];

const PRIORITY_REASON_KEYS: Record<PriorityReason, TranslationKey> = {
  HIGH_VALUE: "inventory.priorityReasons.HIGH_VALUE",
  FAST_MOVING: "inventory.priorityReasons.FAST_MOVING",
  FREQUENT_MISMATCH: "inventory.priorityReasons.FREQUENT_MISMATCH",
  OVERDUE_COUNT: "inventory.priorityReasons.OVERDUE_COUNT",
};

function localizePriorityReason(reason: string, t: TranslateFn): string {
  if (Object.prototype.hasOwnProperty.call(PRIORITY_REASON_KEYS, reason)) {
    return t(PRIORITY_REASON_KEYS[reason as PriorityReason]);
  }
  return reason;
}

export interface StockCountsTabProps {
  readonly branchFilter: string;
  readonly activeBranches: readonly BranchRow[];
  readonly defaultBranchId: string;
  readonly canCount: boolean;
  readonly canManage: boolean;
  readonly canApprove: boolean;
  readonly quantityScale: number;
  readonly currencyScale: number;
  readonly currency: string;
}

export function StockCountsTab({
  branchFilter,
  activeBranches,
  defaultBranchId,
  canCount,
  canManage,
  canApprove,
  quantityScale,
  currencyScale,
  currency,
}: StockCountsTabProps) {
  const { t, localizeStatus } = useI18n();

  const [page, setPage] = useState(1);
  const [selectedSuggestionIds, setSelectedSuggestionIds] = useState<ReadonlySet<string>>(
    new Set(),
  );
  const [createDialogOpen, setCreateDialogOpen] = useState(false);
  const [dialogSeedProducts, setDialogSeedProducts] = useState<readonly string[]>([]);
  const [activeCountId, setActiveCountId] = useState<string | null>(null);
  const [selectedSuggestionId, setSelectedSuggestionId] = useState<string | null>(null);

  const effectiveSuggestionBranchId = branchFilter || defaultBranchId;

  const suggestionsQuery = useQuery({
    queryKey: ["stock-count-suggestions", effectiveSuggestionBranchId],
    enabled: canManage && Boolean(effectiveSuggestionBranchId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts/suggestions", {
        params: {
          query: { branchId: effectiveSuggestionBranchId, limit: 15 },
        },
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, t("inventory.countsTab.loadSuggestionsError")),
        );
      }
      return data;
    },
  });

  const countsQuery = useQuery({
    queryKey: ["stock-counts", branchFilter, page],
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-counts", {
        params: {
          query: {
            page,
            limit: 20,
            sortOrder: "desc",
            ...(branchFilter ? { branchId: branchFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.countsTab.loadSessionsError")));
      }
      return data;
    },
  });

  function toggleSuggestion(productId: string): void {
    setSelectedSuggestionIds((prev) => {
      const next = new Set(prev);
      if (next.has(productId)) {
        next.delete(productId);
      } else {
        next.add(productId);
      }
      return next;
    });
  }

  function openCreateDialog(seedIds: readonly string[] = []): void {
    setDialogSeedProducts(seedIds);
    setCreateDialogOpen(true);
  }

  const suggestions = suggestionsQuery.data ?? [];
  const sessions = countsQuery.data?.data ?? [];
  const meta = countsQuery.data?.meta;
  const inspectedSuggestion = selectedSuggestionId
    ? (suggestions.find((item) => item.productId === selectedSuggestionId) ?? null)
    : null;

  return (
    <div>
      {canManage ? (
        <section
          aria-labelledby="cycle-suggestions-title"
          className="border-b border-[var(--border-subtle)]"
        >
          <div className="flex flex-wrap items-center justify-between gap-2.5 bg-[var(--bg-surface)] px-4 py-3">
            <div className="min-w-0">
              <h3
                id="cycle-suggestions-title"
                className="erp-type-subsection-title flex items-center gap-1.5 text-[var(--text-primary)]"
              >
                <Sparkles
                  className="size-4 shrink-0 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>{t("inventoryOps.cycleSuggestionsTitle")}</span>
              </h3>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("inventoryOps.cycleSuggestionsDesc")}
              </p>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {selectedSuggestionIds.size > 0 ? (
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => openCreateDialog([...selectedSuggestionIds])}
                >
                  {t("inventory.countsTab.countSelected", { count: selectedSuggestionIds.size })}
                </Button>
              ) : null}
              <Button
                type="button"
                size="sm"
                data-testid="new-stock-count-button"
                onClick={() => openCreateDialog([])}
                className="gap-1.5"
              >
                <Plus className="size-4" aria-hidden="true" />
                <span>{t("inventoryOps.startStockCount")}</span>
              </Button>
            </div>
          </div>
          {suggestionsQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={3} columns={5} label={t("actions.loading")} />
            </div>
          ) : suggestions.length === 0 ? (
            <p className="erp-type-helper-text px-4 py-3 text-[var(--text-secondary)]">
              {t("inventory.countsTab.noSuggestions")}
            </p>
          ) : (
            <>
              <h4 id="cycle-suggestions-heading" className="sr-only">
                {t("inventoryOps.cycleSuggestionsTitle")}
              </h4>
              <ResponsiveTableWrapper headingId="cycle-suggestions-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th className="w-8" />
                      <th>{t("inventory.countsTab.skuItemHeader")}</th>
                      <th className="text-end">{t("table.onHand")}</th>
                      <th className="text-end">{t("table.stockValue")}</th>
                      <th>{t("inventory.countsTab.priorityDriversHeader")}</th>
                      <th className="text-end">{t("inventory.countsTab.scoreHeader")}</th>
                      <th className="w-8" aria-label={t("actions.viewDetails")} />
                    </tr>
                  </thead>
                  <tbody>
                    {suggestions.slice(0, 8).map((item) => (
                      <tr
                        key={item.productId}
                        className="erp-row-clickable"
                        data-selected={selectedSuggestionId === item.productId ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            setSelectedSuggestionId(item.productId);
                          }
                        }}
                      >
                        <td data-label={t("inventory.countsTab.selectHeader")}>
                          <Checkbox
                            aria-label={t("inventory.countsTab.selectPrioritySkuAria", {
                              sku: item.sku,
                            })}
                            checked={selectedSuggestionIds.has(item.productId)}
                            onChange={() => toggleSuggestion(item.productId)}
                          />
                        </td>
                        <td data-label={t("inventory.countsTab.skuItemHeader")} data-stack-primary>
                          <div className="min-w-0">
                            <span className="erp-type-table-cell font-mono">{item.sku}</span> —{" "}
                            <span className="font-medium">{item.name}</span>
                          </div>
                        </td>
                        <td
                          data-label={t("table.onHand")}
                          className="erp-type-table-cell text-end font-sans tabular-nums"
                        >
                          <QuantityDisplay
                            value={item.quantityOnHand}
                            scale={quantityScale}
                            unitCode={item.baseUnitCode}
                          />
                        </td>
                        <td
                          data-label={t("table.stockValue")}
                          className="erp-type-table-cell text-end font-sans tabular-nums"
                        >
                          {formatMoneyDisplay(item.stockValue, currencyScale, currency)}
                        </td>
                        <td data-label={t("inventory.countsTab.priorityDriversHeader")}>
                          <div className="flex flex-wrap justify-end gap-1 sm:justify-start">
                            {item.priorityReasons.map((reason) => (
                              <span
                                key={reason}
                                className="erp-type-label rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 text-[var(--text-secondary)]"
                              >
                                {localizePriorityReason(reason, t)}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td
                          data-label={t("inventory.countsTab.scoreHeader")}
                          className="erp-type-table-cell text-end font-sans font-semibold tabular-nums"
                        >
                          {item.priorityScore.toFixed(0)}
                        </td>
                        <RowChevronCell
                          label={`${t("actions.viewDetails")}: ${item.sku}`}
                          onOpen={() => setSelectedSuggestionId(item.productId)}
                          dataLabel={t("actions.viewDetails")}
                        />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            </>
          )}
        </section>
      ) : null}

      <section aria-labelledby="stock-count-sessions-title">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
          <div
            id="stock-count-sessions-title"
            className="erp-type-subsection-title flex items-center gap-2 text-[var(--text-primary)]"
          >
            <ClipboardCheck className="size-4" aria-hidden="true" />
            <span>{t("inventoryOps.tabStockCounts")}</span>
          </div>
          <span className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
            {t("inventory.countsTab.sessionsCount", { count: meta?.totalItems ?? sessions.length })}
          </span>
        </div>

        {countsQuery.isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={4} columns={7} label={t("actions.loading")} />
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={t("inventory.countsTab.emptyTitle")}
              description={t("inventory.countsTab.emptyDesc")}
              actionLabel={canManage ? t("inventoryOps.startStockCount") : undefined}
              onAction={canManage ? () => openCreateDialog([]) : undefined}
            />
          </div>
        ) : (
          <>
            <h3 id="stock-count-sessions-heading" className="sr-only">
              {t("inventoryOps.tabStockCounts")}
            </h3>
            <ResponsiveTableWrapper headingId="stock-count-sessions-heading" mode="stack" flush>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("inventory.countsTab.countNumberHeader")}</th>
                    <th>{t("table.branch")}</th>
                    <th>{t("table.method")}</th>
                    <th>{t("table.status")}</th>
                    <th>{t("inventory.countsTab.progressHeader")}</th>
                    <th>{t("inventory.countsTab.variancesHeader")}</th>
                    <th className="w-8" aria-label={t("actions.viewDetails")} />
                  </tr>
                </thead>
                <tbody>
                  {sessions.map((session) => {
                    const pct = computeSessionProgressPercent(session);
                    return (
                      <tr
                        key={session.id}
                        className="erp-row-clickable"
                        data-selected={activeCountId === session.id ? "true" : undefined}
                        onClick={(event) => {
                          if (!isInteractiveRowTarget(event.target)) {
                            setActiveCountId(session.id);
                          }
                        }}
                      >
                        <td
                          data-label={t("inventory.countsTab.countNumberHeader")}
                          data-stack-primary
                        >
                          <div className="min-w-0">
                            <div className="erp-type-table-cell font-mono font-semibold text-[var(--text-primary)]">
                              {session.countNumber}
                            </div>
                            {session.title ? (
                              <div className="erp-type-caption text-[var(--text-secondary)]">
                                {session.title}
                              </div>
                            ) : null}
                          </div>
                        </td>
                        <td
                          data-label={t("table.branch")}
                          className="erp-type-table-cell font-mono"
                        >
                          {session.branchCode}
                        </td>
                        <td data-label={t("table.method")}>
                          <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                            <StatusBadge
                              status={session.countType}
                              label={localizeStatus(session.countType)}
                            />
                            {session.isBlind ? (
                              <span className="erp-type-caption inline-flex items-center gap-0.5 text-[var(--text-muted)]">
                                <EyeOff className="size-3" aria-hidden="true" />
                                {t("inventory.countsTab.blindShort")}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t("table.status")}>
                          <StatusBadge
                            status={session.status}
                            label={localizeStatus(session.status)}
                          />
                        </td>
                        <td
                          data-label={t("inventory.countsTab.progressHeader")}
                          className="erp-type-table-cell font-sans tabular-nums"
                        >
                          <span className="min-w-0">
                            {session.countedLines + session.adjustedLines}/{session.totalLines} (
                            {pct}%)
                            {session.recountLines > 0 ? (
                              <span className="ms-1 text-[var(--status-danger-fg)]">
                                {t("inventory.countsTab.recountInline", {
                                  count: session.recountLines,
                                })}
                              </span>
                            ) : null}
                          </span>
                        </td>
                        <td
                          data-label={t("inventory.countsTab.variancesHeader")}
                          className="erp-type-table-cell font-sans tabular-nums"
                        >
                          {session.blindMasked || typeof session.varianceLines !== "number"
                            ? t("inventory.countsTab.hiddenBlind")
                            : t("common.linesCount", {
                                count: session.varianceLines,
                              })}
                        </td>
                        <RowChevronCell
                          testId={`open-stock-count-${session.countNumber}`}
                          label={`${t("actions.viewDetails")}: ${session.countNumber}`}
                          onOpen={() => setActiveCountId(session.id)}
                          dataLabel={t("actions.viewDetails")}
                        />
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </>
        )}

        {meta && meta.totalPages > 1 ? (
          <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
            <span>
              {t("pagination.pageOfTotal", {
                page: meta.page,
                totalPages: meta.totalPages,
              })}
            </span>
            <div className="flex items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!meta.hasPreviousPage}
                onClick={() => setPage((p) => Math.max(1, p - 1))}
              >
                {t("pagination.previous")}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!meta.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                {t("pagination.next")}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <SlideOverDrawer
        open={Boolean(inspectedSuggestion)}
        onClose={() => setSelectedSuggestionId(null)}
        title={inspectedSuggestion ? inspectedSuggestion.sku : t("common.recordDetails")}
        description={inspectedSuggestion ? inspectedSuggestion.name : undefined}
        testId="stock-count-suggestion-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedSuggestionId(null)}
            >
              {t("common.close")}
            </Button>
          </div>
        }
      >
        {inspectedSuggestion ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t("table.sku")} value={inspectedSuggestion.sku} mono />
              <DetailField
                label={t("inventory.countsTab.scoreHeader")}
                value={inspectedSuggestion.priorityScore.toFixed(0)}
              />
              <DetailField label={t("table.name")} value={inspectedSuggestion.name} fullWidth />
              <DetailField
                label={t("table.onHand")}
                value={
                  <QuantityDisplay
                    value={inspectedSuggestion.quantityOnHand}
                    scale={quantityScale}
                    unitCode={inspectedSuggestion.baseUnitCode}
                  />
                }
              />
              <DetailField
                label={t("table.stockValue")}
                value={formatMoneyDisplay(inspectedSuggestion.stockValue, currencyScale, currency)}
              />
              <DetailField
                label={t("inventory.countsTab.priorityDriversHeader")}
                fullWidth
                value={
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedSuggestion.priorityReasons.map((reason) => (
                      <span
                        key={reason}
                        className="erp-type-label rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]"
                      >
                        {localizePriorityReason(reason, t)}
                      </span>
                    ))}
                  </div>
                }
              />
            </DetailSummaryGrid>
            {canManage ? (
              <DetailActionSection title={t("table.actions")}>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const productId = inspectedSuggestion.productId;
                    setSelectedSuggestionId(null);
                    openCreateDialog([productId]);
                  }}
                >
                  {t("inventoryOps.startStockCount")}
                </Button>
              </DetailActionSection>
            ) : null}
          </div>
        ) : null}
      </SlideOverDrawer>

      <CreateStockCountDialog
        open={createDialogOpen}
        onClose={() => setCreateDialogOpen(false)}
        branches={activeBranches}
        defaultBranchId={defaultBranchId}
        preselectedProductIds={dialogSeedProducts}
        onCreated={(id) => setActiveCountId(id)}
      />

      <StockCountDetailDrawer
        stockCountId={activeCountId}
        open={Boolean(activeCountId)}
        onClose={() => setActiveCountId(null)}
        canCount={canCount}
        canManage={canManage}
        canApprove={canApprove}
        quantityScale={quantityScale}
        currencyScale={currencyScale}
        currency={currency}
      />
    </div>
  );
}
