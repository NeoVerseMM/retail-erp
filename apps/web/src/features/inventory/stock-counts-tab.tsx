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
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay } from "@/lib/money";
import { CreateStockCountDialog } from "./create-stock-count-dialog";
import { StockCountDetailDrawer } from "./stock-count-detail-drawer";
import { computeSessionProgressPercent, type PriorityReason } from "./stock-count-helpers";

type BranchRow = components["schemas"]["BranchItemDto"];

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
  const inv = t.modules.inventory;
  const tab = inv.countsTab;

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
        throw new Error(extractApiErrorMessage(error, tab.loadSuggestionsError));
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
        throw new Error(extractApiErrorMessage(error, tab.loadSessionsError));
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
                className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]"
              >
                <Sparkles
                  className="size-4 shrink-0 text-[var(--accent-interactive)]"
                  aria-hidden="true"
                />
                <span>{t.inventoryOps.cycleSuggestionsTitle}</span>
              </h3>
              <p className="text-xs text-[var(--text-secondary)]">
                {t.inventoryOps.cycleSuggestionsDesc}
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
                  {formatMessage(tab.countSelected, { count: selectedSuggestionIds.size })}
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
                <span>{t.inventoryOps.startStockCount}</span>
              </Button>
            </div>
          </div>
          {suggestionsQuery.isLoading ? (
            <div className="p-4">
              <TableSkeleton rows={3} columns={5} label={t.actions.loading} />
            </div>
          ) : suggestions.length === 0 ? (
            <p className="px-4 py-3 text-xs text-[var(--text-secondary)]">{tab.noSuggestions}</p>
          ) : (
            <>
              <h4 id="cycle-suggestions-heading" className="sr-only">
                {t.inventoryOps.cycleSuggestionsTitle}
              </h4>
              <ResponsiveTableWrapper headingId="cycle-suggestions-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th className="w-8" />
                      <th>{tab.skuItemHeader}</th>
                      <th className="text-end">{inv.balances.onHandHeader}</th>
                      <th className="text-end">{inv.balances.stockValueHeader}</th>
                      <th>{tab.priorityDriversHeader}</th>
                      <th className="text-end">{tab.scoreHeader}</th>
                      <th className="w-8" aria-label={t.actions.viewDetails} />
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
                        <td data-label={tab.selectHeader}>
                          <Checkbox
                            aria-label={formatMessage(tab.selectPrioritySkuAria, { sku: item.sku })}
                            checked={selectedSuggestionIds.has(item.productId)}
                            onChange={() => toggleSuggestion(item.productId)}
                          />
                        </td>
                        <td data-label={tab.skuItemHeader} data-stack-primary>
                          <span className="font-mono text-xs">{item.sku}</span> —{" "}
                          <span className="font-medium">{item.name}</span>
                        </td>
                        <td
                          data-label={inv.balances.onHandHeader}
                          className="text-end font-mono text-xs tabular-nums"
                        >
                          <QuantityDisplay
                            value={item.quantityOnHand}
                            scale={quantityScale}
                            unitCode={item.baseUnitCode}
                          />
                        </td>
                        <td
                          data-label={inv.balances.stockValueHeader}
                          className="text-end font-mono text-xs tabular-nums"
                        >
                          {formatMoneyDisplay(item.stockValue, currencyScale, currency)}
                        </td>
                        <td data-label={tab.priorityDriversHeader}>
                          <div className="flex flex-wrap justify-end gap-1 sm:justify-start">
                            {item.priorityReasons.map((reason) => (
                              <span
                                key={reason}
                                className="rounded-[var(--radius-sm)] bg-[var(--bg-subtle)] px-1.5 py-0.5 text-[11px] font-medium text-[var(--text-secondary)]"
                              >
                                {inv.priorityReasons[reason as PriorityReason] ?? reason}
                              </span>
                            ))}
                          </div>
                        </td>
                        <td
                          data-label={tab.scoreHeader}
                          className="text-end font-mono text-xs font-semibold tabular-nums"
                        >
                          {item.priorityScore.toFixed(0)}
                        </td>
                        <RowChevronCell
                          label={`${t.actions.viewDetails}: ${item.sku}`}
                          onOpen={() => setSelectedSuggestionId(item.productId)}
                          dataLabel={t.actions.viewDetails}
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
            className="flex items-center gap-2 text-sm font-semibold text-[var(--text-primary)]"
          >
            <ClipboardCheck className="size-4" aria-hidden="true" />
            <span>{t.inventoryOps.tabStockCounts}</span>
          </div>
          <span className="text-xs text-[var(--text-secondary)] tabular-nums">
            {formatMessage(tab.sessionsCount, { count: meta?.totalItems ?? sessions.length })}
          </span>
        </div>

        {countsQuery.isLoading ? (
          <div className="p-4">
            <TableSkeleton rows={4} columns={7} label={t.actions.loading} />
          </div>
        ) : sessions.length === 0 ? (
          <div className="p-4">
            <EmptyState
              title={tab.emptyTitle}
              description={tab.emptyDesc}
              actionLabel={canManage ? t.inventoryOps.startStockCount : undefined}
              onAction={canManage ? () => openCreateDialog([]) : undefined}
            />
          </div>
        ) : (
          <>
            <h3 id="stock-count-sessions-heading" className="sr-only">
              {t.inventoryOps.tabStockCounts}
            </h3>
            <ResponsiveTableWrapper headingId="stock-count-sessions-heading" mode="stack" flush>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{tab.countNumberHeader}</th>
                    <th>{t.table.branch}</th>
                    <th>{tab.methodHeader}</th>
                    <th>{t.table.status}</th>
                    <th>{tab.progressHeader}</th>
                    <th>{tab.variancesHeader}</th>
                    <th className="w-8" aria-label={t.actions.viewDetails} />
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
                          data-label={tab.countNumberHeader}
                          data-stack-primary
                          className="font-mono text-xs"
                        >
                          <div className="font-semibold text-[var(--text-primary)]">
                            {session.countNumber}
                          </div>
                          {session.title ? (
                            <div className="font-sans text-[11px] text-[var(--text-secondary)]">
                              {session.title}
                            </div>
                          ) : null}
                        </td>
                        <td data-label={t.table.branch} className="font-mono text-xs">
                          {session.branchCode}
                        </td>
                        <td data-label={tab.methodHeader}>
                          <div className="flex flex-wrap items-center justify-end gap-1 sm:justify-start">
                            <StatusBadge
                              status={session.countType}
                              label={localizeStatus(session.countType)}
                            />
                            {session.isBlind ? (
                              <span className="inline-flex items-center gap-0.5 text-[11px] text-[var(--text-muted)]">
                                <EyeOff className="size-3" aria-hidden="true" />
                                {tab.blindShort}
                              </span>
                            ) : null}
                          </div>
                        </td>
                        <td data-label={t.table.status}>
                          <StatusBadge
                            status={session.status}
                            label={localizeStatus(session.status)}
                          />
                        </td>
                        <td
                          data-label={tab.progressHeader}
                          className="font-mono text-xs tabular-nums"
                        >
                          {session.countedLines + session.adjustedLines}/{session.totalLines} ({pct}
                          %)
                          {session.recountLines > 0 ? (
                            <span className="ml-1 text-[var(--status-danger-fg)]">
                              {formatMessage(tab.recountInline, { count: session.recountLines })}
                            </span>
                          ) : null}
                        </td>
                        <td data-label={tab.variancesHeader} className="text-xs tabular-nums">
                          {session.blindMasked || typeof session.varianceLines !== "number"
                            ? tab.hiddenBlind
                            : formatMessage(tab.varianceLinesCount, {
                                count: session.varianceLines,
                              })}
                        </td>
                        <RowChevronCell
                          testId={`open-stock-count-${session.countNumber}`}
                          label={`${t.actions.viewDetails}: ${session.countNumber}`}
                          onOpen={() => setActiveCountId(session.id)}
                          dataLabel={t.actions.viewDetails}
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
          <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
            <span>
              {formatMessage(inv.pagination.simplePageSummary, {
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
                {inv.pagination.previous}
              </Button>
              <Button
                type="button"
                size="sm"
                variant="outline"
                disabled={!meta.hasNextPage}
                onClick={() => setPage((p) => p + 1)}
              >
                {inv.pagination.next}
              </Button>
            </div>
          </div>
        ) : null}
      </section>

      <SlideOverDrawer
        open={Boolean(inspectedSuggestion)}
        onClose={() => setSelectedSuggestionId(null)}
        title={inspectedSuggestion ? inspectedSuggestion.sku : t.common.recordDetails}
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
              {t.common.close}
            </Button>
          </div>
        }
      >
        {inspectedSuggestion ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t.table.sku} value={inspectedSuggestion.sku} mono />
              <DetailField
                label={tab.scoreHeader}
                value={inspectedSuggestion.priorityScore.toFixed(0)}
                mono
              />
              <DetailField label={t.table.name} value={inspectedSuggestion.name} fullWidth />
              <DetailField
                label={inv.balances.onHandHeader}
                mono
                value={
                  <QuantityDisplay
                    value={inspectedSuggestion.quantityOnHand}
                    scale={quantityScale}
                    unitCode={inspectedSuggestion.baseUnitCode}
                  />
                }
              />
              <DetailField
                label={inv.balances.stockValueHeader}
                mono
                value={formatMoneyDisplay(inspectedSuggestion.stockValue, currencyScale, currency)}
              />
              <DetailField
                label={tab.priorityDriversHeader}
                fullWidth
                value={
                  <div className="flex flex-wrap gap-1.5">
                    {inspectedSuggestion.priorityReasons.map((reason) => (
                      <span
                        key={reason}
                        className="rounded-[var(--radius-sm)] bg-[var(--bg-surface)] px-2 py-0.5 text-xs font-medium text-[var(--text-secondary)] ring-1 ring-[var(--border-subtle)]"
                      >
                        {inv.priorityReasons[reason as PriorityReason] ?? reason}
                      </span>
                    ))}
                  </div>
                }
              />
            </DetailSummaryGrid>
            {canManage ? (
              <DetailActionSection title={t.common.availableActions}>
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const productId = inspectedSuggestion.productId;
                    setSelectedSuggestionId(null);
                    openCreateDialog([productId]);
                  }}
                >
                  {t.inventoryOps.startStockCount}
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
