"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { AlertTriangle, CheckCircle2, ExternalLink, PackagePlus } from "lucide-react";
import Link from "next/link";
import { useState } from "react";
import {
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  MetricStrip,
  QuantityDisplay,
  QueryErrorState,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";
import { appendReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type ReorderSupplierGroupDto = components["schemas"]["ReorderSupplierGroupDto"];
type ReorderSuggestionItemDto = components["schemas"]["ReorderSuggestionItemDto"];
type CreatedPurchaseDetailDto = components["schemas"]["PurchaseDetailDto"];

interface SupplierOption {
  readonly id: string;
  readonly code: string;
  readonly name: string;
}

interface ReorderQueueTabProps {
  readonly canWrite: boolean;
  readonly currentReturnTo: string;
  readonly suppliers: readonly SupplierOption[];
}

interface LineEditOverride {
  readonly orderedQuantity?: string;
  readonly unitCost?: string;
}

function lineKey(item: Pick<ReorderSuggestionItemDto, "branchId" | "productId">): string {
  return `${item.branchId}:${item.productId}`;
}

export function ReorderQueueTab({ canWrite, currentReturnTo, suppliers }: ReorderQueueTabProps) {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [branchId, setBranchId] = useState("");
  const [supplierId, setSupplierId] = useState("");
  const [searchInput, setSearchInput] = useState("");
  const [includeCovered, setIncludeCovered] = useState(false);
  const debouncedSearch = useDebouncedValue(searchInput, 250);

  const [excludedKeys, setExcludedKeys] = useState<ReadonlySet<string>>(() => new Set());
  const [lineOverrides, setLineOverrides] = useState<Record<string, LineEditOverride>>({});
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [recentCreatedPurchases, setRecentCreatedPurchases] = useState<
    readonly CreatedPurchaseDetailDto[]
  >([]);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canReadBranches,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadBranches"), response.status);
      }
      return data.data;
    },
  });

  const reorderQuery = useQuery({
    queryKey: ["reorder-suggestions", branchId, supplierId, debouncedSearch, includeCovered],
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET(
        "/api/v1/purchases/reorder-suggestions",
        {
          params: {
            query: {
              ...(branchId ? { branchId } : {}),
              ...(supplierId ? { supplierId } : {}),
              ...(debouncedSearch.trim() ? { search: debouncedSearch.trim() } : {}),
              includeCovered,
            },
          },
        },
      );
      if (error || !data) {
        throw toApiClientError(error, t("purchases.reorder.loadError"), response.status);
      }
      return data;
    },
  });

  function resolveQtyInput(item: ReorderSuggestionItemDto): string {
    const key = lineKey(item);
    return lineOverrides[key]?.orderedQuantity ?? item.suggestedOrderQuantity;
  }

  function resolveCostInput(item: ReorderSuggestionItemDto): string {
    const key = lineKey(item);
    return lineOverrides[key]?.unitCost ?? item.suggestedUnitCost;
  }

  function toggleItemSelection(key: string, selected: boolean): void {
    setExcludedKeys((prev) => {
      const next = new Set(prev);
      if (selected) {
        next.delete(key);
      } else {
        next.add(key);
      }
      return next;
    });
  }

  function buildDraftPayloads(groups: readonly ReorderSupplierGroupDto[]) {
    const drafts: Array<{
      readonly branchId: string;
      readonly supplierId: string;
      readonly items: Array<{
        readonly productId: string;
        readonly unitId: string;
        readonly orderedQuantity: string;
        readonly unitCost: string;
      }>;
    }> = [];

    for (const group of groups) {
      const selectedItems = group.items.filter((item) => !excludedKeys.has(lineKey(item)));
      if (selectedItems.length === 0) {
        continue;
      }

      const items = selectedItems.map((item) => {
        const qtyRaw = resolveQtyInput(item).trim();
        const costRaw = resolveCostInput(item).trim();
        let valid = false;
        try {
          valid =
            qtyRaw.length > 0 &&
            costRaw.length > 0 &&
            compareDecimal(qtyRaw, "0") > 0 &&
            compareDecimal(costRaw, "0") >= 0;
        } catch {
          valid = false;
        }
        if (!valid) {
          throw new Error(t("purchases.reorder.invalidLineInputError", { sku: item.sku }));
        }
        return {
          productId: item.productId,
          unitId: item.suggestedUnitId,
          orderedQuantity: qtyRaw,
          unitCost: costRaw,
        };
      });

      drafts.push({
        branchId: group.branchId,
        supplierId: group.supplierId,
        items,
      });
    }

    if (drafts.length === 0) {
      throw new Error(t("purchases.reorder.noItemsSelectedError"));
    }

    return drafts;
  }

  const createDraftsMutation = useMutation({
    mutationFn: async (groups: readonly ReorderSupplierGroupDto[]) => {
      const drafts = buildDraftPayloads(groups);
      const body = { drafts };
      const { data, error } = await apiClient.POST(
        "/api/v1/purchases/reorder-suggestions/create-drafts",
        {
          params: {
            header: {
              "Idempotency-Key": idempotency.getKey("create-reorder-drafts", body),
            },
          },
          body,
        },
      );
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.reorder.createDraftsError")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("create-reorder-drafts");
      setFeedbackError(null);
      setRecentCreatedPurchases(created.createdPurchases);
      setLineOverrides({});
      setExcludedKeys(new Set());
      pushToast({
        title: t("purchases.reorder.draftsCreatedToast", {
          count: created.createdCount,
          numbers: created.createdPurchases.map((po) => po.purchaseNumber).join(", "),
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["reorder-suggestions"] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.reorder.createDraftsError"),
      );
    },
  });

  const queue = reorderQuery.data;
  const groups = queue?.groups ?? [];
  const unassignedItems = queue?.unassignedItems ?? [];
  const coveredItems = queue?.coveredItems ?? [];
  const branches = branchesQuery.data ?? [];

  const selectableGroupCount = groups.filter((group) =>
    group.items.some((item) => !excludedKeys.has(lineKey(item))),
  ).length;

  return (
    <div className="space-y-3 p-3.5" data-testid="reorder-queue-tab">
      <div className="flex flex-wrap items-start justify-between gap-2">
        <div className="space-y-0.5">
          <h2 className="erp-type-section-title text-[var(--text-primary)]">
            {t("purchases.tabReorder")}
          </h2>
          <p className="erp-type-helper-text text-[var(--text-secondary)]">
            {t("purchases.reorder.subtitle")}
          </p>
        </div>

        {canWrite && selectableGroupCount > 0 ? (
          <Button
            type="button"
            size="sm"
            data-testid="reorder-create-all-drafts-button"
            disabled={createDraftsMutation.isPending}
            onClick={() => createDraftsMutation.mutate(groups)}
            className="gap-1.5"
          >
            <PackagePlus className="size-4" aria-hidden="true" />
            <span>
              {createDraftsMutation.isPending
                ? t("purchases.reorder.creatingDraftsButton")
                : t("purchases.reorder.createAllDraftsButton", { count: selectableGroupCount })}
            </span>
          </Button>
        ) : null}
      </div>

      {queue ? (
        <MetricStrip
          ariaLabel={t("purchases.tabReorder")}
          items={[
            {
              id: "reorder-low-stock",
              label: t("purchases.reorder.metricLowStock"),
              value: String(queue.summary.totalLowStockItems),
              tone: queue.summary.totalLowStockItems > 0 ? "warning" : "neutral",
            },
            {
              id: "reorder-ready",
              label: t("status.READY_TO_ORDER"),
              value: String(queue.summary.readyToOrderItems),
              tone: queue.summary.readyToOrderItems > 0 ? "success" : "neutral",
            },
            {
              id: "reorder-missing-supplier",
              label: t("status.MISSING_SUPPLIER"),
              value: String(queue.summary.missingSupplierItems),
              tone: queue.summary.missingSupplierItems > 0 ? "warning" : "neutral",
            },
            {
              id: "reorder-estimated-spend",
              label: t("purchases.reorder.metricEstimatedTotal"),
              value: formatMoneyDisplay(
                queue.summary.estimatedTotalAmount,
                currencyScale,
                currency,
              ),
            },
          ]}
        />
      ) : null}

      <FilterToolbar
        embedded
        searchValue={searchInput}
        onSearchChange={setSearchInput}
        searchInputId="reorder-queue-search"
        searchLabel={t("purchases.reorder.searchLabel")}
        searchPlaceholder={t("purchases.reorder.searchPlaceholder")}
        filters={
          <div className="flex flex-wrap items-center gap-2">
            {branches.length > 0 ? (
              <FilterDropdown
                id="reorder-branch-filter"
                ariaLabel={t("table.branch")}
                label={t("table.branch")}
                value={branchId}
                onChange={setBranchId}
                options={[
                  { value: "", label: t("filters.allBranches") },
                  ...branches.map((branch) => ({
                    value: branch.id,
                    label: `${branch.code} — ${branch.name}`,
                  })),
                ]}
              />
            ) : null}
            <FilterDropdown
              id="reorder-supplier-filter"
              ariaLabel={t("table.supplier")}
              label={t("table.supplier")}
              value={supplierId}
              onChange={setSupplierId}
              options={[
                { value: "", label: t("purchases.reorder.allSuppliersOption") },
                ...suppliers.map((sup) => ({
                  value: sup.id,
                  label: `${sup.code} — ${sup.name}`,
                })),
              ]}
            />
            <label
              htmlFor="reorder-include-covered"
              className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]"
            >
              <Checkbox
                id="reorder-include-covered"
                checked={includeCovered}
                onChange={(event) => setIncludeCovered(event.target.checked)}
              />
              <span>{t("purchases.reorder.includeCoveredLabel")}</span>
            </label>
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {recentCreatedPurchases.length > 0 ? (
        <Alert data-testid="reorder-created-banner">
          <CheckCircle2 className="size-4 text-[var(--status-success-fg)]" aria-hidden="true" />
          <AlertTitle>
            {t("purchases.reorder.draftsCreatedToast", {
              count: recentCreatedPurchases.length,
              numbers: recentCreatedPurchases.map((po) => po.purchaseNumber).join(", "),
            })}
          </AlertTitle>
          <AlertDescription className="flex flex-wrap items-center gap-2 pt-1">
            {recentCreatedPurchases.map((po) => (
              <Button key={po.id} asChild size="sm" variant="outline">
                <Link href={appendReturnTo(`/admin/purchases/${po.id}`, currentReturnTo)}>
                  {t("purchases.reorder.openPoLinkLabel", { purchaseNumber: po.purchaseNumber })}
                </Link>
              </Button>
            ))}
          </AlertDescription>
        </Alert>
      ) : null}

      {reorderQuery.isLoading ? (
        <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
      ) : reorderQuery.isError ? (
        <QueryErrorState
          error={reorderQuery.error}
          title={t("purchases.reorder.loadError")}
          fallbackMessage={t("purchases.reorder.loadError")}
          isRetrying={reorderQuery.isFetching}
          onRetry={() => reorderQuery.refetch()}
          testId="reorder-queue-error"
        />
      ) : groups.length === 0 && unassignedItems.length === 0 && coveredItems.length === 0 ? (
        <EmptyState
          title={t("purchases.reorder.emptyTitle")}
          description={t("purchases.reorder.emptyDesc")}
        />
      ) : (
        <div className="space-y-3.5">
          {groups.map((group) => {
            const selectedCount = group.items.filter(
              (item) => !excludedKeys.has(lineKey(item)),
            ).length;
            const groupHeadingId = `reorder-group-${group.branchId}-${group.supplierId}`;

            return (
              <Card
                key={`${group.branchId}:${group.supplierId}`}
                variant="surface"
                data-testid={`reorder-group-${group.branchCode}-${group.supplierCode}`}
              >
                <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
                  <div className="min-w-0 space-y-0.5">
                    <div className="flex flex-wrap items-center gap-2">
                      <CardTitle id={groupHeadingId} className="flex items-center gap-1.5">
                        <span className="font-mono text-[var(--text-secondary)]">
                          {group.branchCode}
                        </span>
                        <span>·</span>
                        <span className="font-mono">{group.supplierCode}</span>
                        <span>— {group.supplierName}</span>
                      </CardTitle>
                      <StatusBadge status="READY_TO_ORDER" size="sm" />
                      {group.maxLeadTimeDays !== null && group.maxLeadTimeDays !== undefined ? (
                        <span className="erp-type-label rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2 py-0.5 text-[var(--text-secondary)]">
                          {t("purchases.reorder.leadTimeBadge", { days: group.maxLeadTimeDays })}
                        </span>
                      ) : null}
                    </div>
                    <CardDescription>
                      {t("purchases.reorder.groupSummary", {
                        count: group.itemCount,
                        amount: formatMoneyDisplay(
                          group.estimatedTotalAmount,
                          currencyScale,
                          currency,
                        ),
                      })}
                    </CardDescription>
                  </div>

                  {canWrite ? (
                    <Button
                      type="button"
                      size="sm"
                      disabled={createDraftsMutation.isPending || selectedCount === 0}
                      onClick={() => createDraftsMutation.mutate([group])}
                      className="gap-1.5"
                    >
                      <PackagePlus className="size-3.5" aria-hidden="true" />
                      <span>
                        {t("purchases.reorder.createGroupDraftButton", { count: selectedCount })}
                      </span>
                    </Button>
                  ) : null}
                </CardHeader>

                <CardContent className="p-0">
                  <ResponsiveTableWrapper headingId={groupHeadingId} mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="w-9">
                            <span className="sr-only">{t("table.action")}</span>
                          </th>
                          <th>{t("table.product")}</th>
                          <th className="text-end">{t("reports.colAvailable")}</th>
                          <th className="text-end">{t("purchases.reorder.colOnOrder")}</th>
                          <th className="text-end">{t("purchases.reorder.colReorderLevel")}</th>
                          <th>{t("table.unit")}</th>
                          <th>{t("purchases.reorder.colOrderQty")}</th>
                          <th>{t("table.unitCost")}</th>
                          <th className="text-end">{t("purchases.reorder.colEstTotal")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {group.items.map((item) => {
                          const key = lineKey(item);
                          const isSelected = !excludedKeys.has(key);
                          const bilingual = formatBilingualName(
                            item.productName,
                            item.productNameSecondary,
                          );
                          const qtyVal = resolveQtyInput(item);
                          const costVal = resolveCostInput(item);
                          const isUnmodified =
                            qtyVal === item.suggestedOrderQuantity &&
                            costVal === item.suggestedUnitCost;

                          return (
                            <tr key={key}>
                              <td data-label={t("table.action")}>
                                <Checkbox
                                  aria-label={t("purchases.reorder.selectItemAria", {
                                    sku: item.sku,
                                  })}
                                  checked={isSelected}
                                  disabled={!canWrite}
                                  onChange={(event) =>
                                    toggleItemSelection(key, event.target.checked)
                                  }
                                />
                              </td>
                              <td data-label={t("table.product")}>
                                <div className="space-y-0.5">
                                  <div className="erp-type-table-cell font-medium">
                                    <span className="font-mono">{item.sku}</span> —{" "}
                                    {bilingual.primary}
                                  </div>
                                  {bilingual.secondary ? (
                                    <div className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                                      {bilingual.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td
                                data-label={t("reports.colAvailable")}
                                className="erp-type-table-cell text-end font-semibold text-[var(--status-danger-fg)] whitespace-nowrap"
                              >
                                <QuantityDisplay
                                  value={item.availableQuantity}
                                  scale={quantityScale}
                                />{" "}
                                <span className="erp-type-caption font-normal text-[var(--text-muted)]">
                                  {item.baseUnitCode}
                                </span>
                              </td>
                              <td
                                data-label={t("purchases.reorder.colOnOrder")}
                                className="erp-type-table-cell text-end whitespace-nowrap text-[var(--text-secondary)]"
                              >
                                <QuantityDisplay
                                  value={item.openOnOrderQuantity}
                                  scale={quantityScale}
                                />
                              </td>
                              <td
                                data-label={t("purchases.reorder.colReorderLevel")}
                                className="erp-type-table-cell text-end whitespace-nowrap"
                              >
                                <QuantityDisplay value={item.reorderLevel} scale={quantityScale} />
                              </td>
                              <td
                                data-label={t("table.unit")}
                                className="erp-type-table-cell font-mono whitespace-nowrap"
                              >
                                {item.suggestedUnitCode}
                              </td>
                              <td data-label={t("purchases.reorder.colOrderQty")}>
                                <Input
                                  aria-label={t("purchases.reorder.qtyInputAria", {
                                    sku: item.sku,
                                  })}
                                  inputMode="decimal"
                                  disabled={!canWrite || !isSelected}
                                  value={qtyVal}
                                  onChange={(event) =>
                                    setLineOverrides((prev) => ({
                                      ...prev,
                                      [key]: {
                                        ...prev[key],
                                        orderedQuantity: event.target.value,
                                      },
                                    }))
                                  }
                                  className="w-24 font-sans tabular-nums"
                                />
                              </td>
                              <td data-label={t("table.unitCost")}>
                                <Input
                                  aria-label={t("purchases.reorder.unitCostInputAria", {
                                    sku: item.sku,
                                  })}
                                  inputMode="decimal"
                                  disabled={!canWrite || !isSelected}
                                  value={costVal}
                                  onChange={(event) =>
                                    setLineOverrides((prev) => ({
                                      ...prev,
                                      [key]: {
                                        ...prev[key],
                                        unitCost: event.target.value,
                                      },
                                    }))
                                  }
                                  className="w-28 font-sans tabular-nums"
                                />
                              </td>
                              <td
                                data-label={t("purchases.reorder.colEstTotal")}
                                className="erp-type-table-cell text-end font-semibold whitespace-nowrap tabular-nums"
                              >
                                {isUnmodified
                                  ? formatMoneyDisplay(
                                      item.estimatedLineTotal,
                                      currencyScale,
                                      currency,
                                    )
                                  : "—"}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            );
          })}

          {unassignedItems.length > 0 ? (
            <Card variant="surface" data-testid="reorder-unassigned-card">
              <CardHeader className="border-b border-[var(--border-subtle)]">
                <CardTitle
                  id="reorder-unassigned-heading"
                  className="flex items-center gap-2 text-[var(--text-primary)]"
                >
                  <AlertTriangle
                    className="size-4 shrink-0 text-[var(--status-warning-fg)]"
                    aria-hidden="true"
                  />
                  <span>
                    {t("purchases.reorder.unassignedTitle", { count: unassignedItems.length })}
                  </span>
                </CardTitle>
                <CardDescription>{t("purchases.reorder.unassignedDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="reorder-unassigned-heading" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.branch")}</th>
                        <th>{t("table.product")}</th>
                        <th>{t("table.status")}</th>
                        <th className="text-end">{t("reports.colAvailable")}</th>
                        <th className="text-end">{t("purchases.reorder.colReorderLevel")}</th>
                        <th className="text-end">{t("purchases.reorder.colOrderQty")}</th>
                        <th className="text-end">{t("table.action")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {unassignedItems.map((item) => {
                        const bilingual = formatBilingualName(
                          item.productName,
                          item.productNameSecondary,
                        );
                        const productHref = appendReturnTo(
                          `/admin/catalog/${encodeURIComponent(item.productId)}`,
                          currentReturnTo,
                        );
                        return (
                          <tr key={lineKey(item)}>
                            <td
                              data-label={t("table.branch")}
                              className="erp-type-table-cell font-mono whitespace-nowrap"
                            >
                              {item.branchCode}
                            </td>
                            <td data-label={t("table.product")}>
                              <div className="space-y-0.5">
                                <div className="erp-type-table-cell font-medium">
                                  <span className="font-mono">{item.sku}</span> —{" "}
                                  {bilingual.primary}
                                </div>
                                {bilingual.secondary ? (
                                  <div className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                                    {bilingual.secondary}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={item.status} size="sm" />
                            </td>
                            <td
                              data-label={t("reports.colAvailable")}
                              className="erp-type-table-cell text-end whitespace-nowrap"
                            >
                              <QuantityDisplay
                                value={item.availableQuantity}
                                scale={quantityScale}
                              />{" "}
                              {item.baseUnitCode}
                            </td>
                            <td
                              data-label={t("purchases.reorder.colReorderLevel")}
                              className="erp-type-table-cell text-end whitespace-nowrap"
                            >
                              <QuantityDisplay value={item.reorderLevel} scale={quantityScale} />
                            </td>
                            <td
                              data-label={t("purchases.reorder.colOrderQty")}
                              className="erp-type-table-cell text-end whitespace-nowrap tabular-nums"
                            >
                              {formatQuantityDisplay(item.suggestedOrderQuantity, quantityScale)}{" "}
                              {item.suggestedUnitCode}
                            </td>
                            <td
                              data-label={t("table.action")}
                              className="text-end whitespace-nowrap"
                            >
                              {canReadProducts ? (
                                <Button asChild size="sm" variant="outline" className="gap-1">
                                  <Link href={productHref}>
                                    <span>{t("purchases.reorder.assignSupplierAction")}</span>
                                    <ExternalLink className="size-3.5" aria-hidden="true" />
                                  </Link>
                                </Button>
                              ) : (
                                <span className="text-[var(--text-muted)]">—</span>
                              )}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          ) : null}

          {coveredItems.length > 0 ? (
            <Card variant="surface" data-testid="reorder-covered-card">
              <CardHeader className="border-b border-[var(--border-subtle)]">
                <CardTitle id="reorder-covered-heading">
                  {t("purchases.reorder.coveredTitle", { count: coveredItems.length })}
                </CardTitle>
                <CardDescription>{t("purchases.reorder.coveredDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="p-0">
                <ResponsiveTableWrapper headingId="reorder-covered-heading" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.branch")}</th>
                        <th>{t("table.product")}</th>
                        <th>{t("table.status")}</th>
                        <th className="text-end">{t("reports.colAvailable")}</th>
                        <th className="text-end">{t("purchases.reorder.colOnOrder")}</th>
                        <th className="text-end">{t("purchases.reorder.colReorderLevel")}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {coveredItems.map((item) => {
                        const bilingual = formatBilingualName(
                          item.productName,
                          item.productNameSecondary,
                        );
                        return (
                          <tr key={lineKey(item)}>
                            <td
                              data-label={t("table.branch")}
                              className="erp-type-table-cell font-mono whitespace-nowrap"
                            >
                              {item.branchCode}
                            </td>
                            <td data-label={t("table.product")}>
                              <span className="font-mono">{item.sku}</span> — {bilingual.primary}
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={item.status} size="sm" />
                            </td>
                            <td
                              data-label={t("reports.colAvailable")}
                              className="erp-type-table-cell text-end whitespace-nowrap"
                            >
                              <QuantityDisplay
                                value={item.availableQuantity}
                                scale={quantityScale}
                              />{" "}
                              {item.baseUnitCode}
                            </td>
                            <td
                              data-label={t("purchases.reorder.colOnOrder")}
                              className="erp-type-table-cell text-end whitespace-nowrap text-[var(--status-info-fg)]"
                            >
                              <QuantityDisplay
                                value={item.openOnOrderQuantity}
                                scale={quantityScale}
                              />
                            </td>
                            <td
                              data-label={t("purchases.reorder.colReorderLevel")}
                              className="erp-type-table-cell text-end whitespace-nowrap"
                            >
                              <QuantityDisplay value={item.reorderLevel} scale={quantityScale} />
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              </CardContent>
            </Card>
          ) : null}
        </div>
      )}
    </div>
  );
}
