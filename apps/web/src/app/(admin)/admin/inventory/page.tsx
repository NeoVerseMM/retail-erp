"use client";

import { compareDecimal, multiplyMoney, sumMoney } from "@retail-erp/shared-utils";
import { useQuery } from "@tanstack/react-query";
import {
  AlertTriangle,
  ArrowUpDown,
  Boxes,
  ClipboardCheck,
  PackageX,
  Sliders,
  Wallet,
} from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { StockAdjustmentsTab } from "@/features/inventory/stock-adjustments-tab";
import { StockCountsTab } from "@/features/inventory/stock-counts-tab";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";

type InventoryTab = "balances" | "movements" | "adjustments" | "counts";
type StockBandFilter = "all" | "normal" | "low" | "out";
type MovementTypeFilter =
  | ""
  | "PURCHASE_IN"
  | "PURCHASE_RETURN"
  | "SALE_OUT"
  | "RETURN_IN"
  | "ADJUSTMENT"
  | "OPENING_BALANCE"
  | "TRANSFER_IN"
  | "TRANSFER_OUT";

function parseInventoryTab(raw: string | null): InventoryTab {
  if (raw === "movements" || raw === "adjustments" || raw === "counts") {
    return raw;
  }
  return "balances";
}

function parseStockBandParam(raw: string | null): StockBandFilter {
  if (raw === "normal" || raw === "low" || raw === "out") {
    return raw;
  }
  return "all";
}

function parsePositivePage(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function buildInventoryListUrl(state: {
  readonly tab: InventoryTab;
  readonly branchId: string;
  readonly search: string;
  readonly stock: StockBandFilter;
  readonly page: number;
}): string {
  const params = new URLSearchParams();
  if (state.tab !== "balances") {
    params.set("tab", state.tab);
  }
  if (state.branchId) {
    params.set("branchId", state.branchId);
  }
  if (state.search.trim()) {
    params.set("search", state.search.trim());
  }
  if (state.stock !== "all") {
    params.set("stock", state.stock);
  }
  if (state.page > 1) {
    params.set("page", String(state.page));
  }
  return buildReturnTo("/admin/inventory", params);
}

function syncBrowserUrl(url: string): void {
  if (typeof window !== "undefined") {
    window.history.replaceState(null, "", url);
  }
}

function getMovementTypeFilters(t: TranslateFn): readonly {
  readonly value: MovementTypeFilter;
  readonly label: string;
}[] {
  return [
    { value: "", label: t("inventory.movements.filters.allTypes") },
    { value: "PURCHASE_IN", label: t("status.PURCHASE_IN") },
    { value: "PURCHASE_RETURN", label: t("status.PURCHASE_RETURN") },
    { value: "SALE_OUT", label: t("status.SALE_OUT") },
    { value: "RETURN_IN", label: t("status.RETURN_IN") },
    { value: "ADJUSTMENT", label: t("common.adjustment") },
    { value: "OPENING_BALANCE", label: t("inventory.movements.filters.opening") },
    { value: "TRANSFER_IN", label: t("status.TRANSFER_IN") },
    { value: "TRANSFER_OUT", label: t("status.TRANSFER_OUT") },
  ];
}

function computeLineStockValue(
  quantityOnHand: string,
  averageCost: string,
  currencyScale: number,
): string {
  try {
    if (compareDecimal(quantityOnHand, "0") <= 0) {
      return multiplyMoney("0", "0", currencyScale);
    }
    return multiplyMoney(quantityOnHand, averageCost, currencyScale);
  } catch {
    return "0";
  }
}

function InventoryLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />;
}

export default function AdminInventoryPage() {
  return (
    <Suspense fallback={<InventoryLoadingFallback />}>
      <AdminInventoryRoute />
    </Suspense>
  );
}

function AdminInventoryRoute() {
  const searchParams = useSearchParams();

  return (
    <AdminInventoryContent
      initialTab={parseInventoryTab(searchParams.get("tab"))}
      initialStockBand={parseStockBandParam(searchParams.get("stock"))}
      initialBranchId={searchParams.get("branchId") ?? ""}
      initialSearch={searchParams.get("search") ?? ""}
      initialPage={parsePositivePage(searchParams.get("page"))}
    />
  );
}

function AdminInventoryContent({
  initialTab,
  initialStockBand,
  initialBranchId,
  initialSearch,
  initialPage,
}: {
  readonly initialTab: InventoryTab;
  readonly initialStockBand: StockBandFilter;
  readonly initialBranchId: string;
  readonly initialSearch: string;
  readonly initialPage: number;
}) {
  const router = useRouter();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName } = useI18n();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canManageCounts = hasPermission("inventory.count.manage");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const canWriteProducts = hasPermission("products.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [activeTab, setActiveTab] = useState<InventoryTab>(initialTab);
  const [branchFilter, setBranchFilter] = useState(initialBranchId);
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const [stockBand, setStockBand] = useState<StockBandFilter>(initialStockBand);
  const [balancesPage, setBalancesPage] = useState(initialPage);

  const lowStockOnly = stockBand === "low";
  const outOfStockOnly = stockBand === "out";
  const normalStockOnly = stockBand === "normal";

  const [movementTypeFilter, setMovementTypeFilter] = useState<MovementTypeFilter>("");
  const [ledgerProductFilter, setLedgerProductFilter] = useState<{
    readonly id: string;
    readonly label: string;
  } | null>(null);
  const [movementsPage, setMovementsPage] = useState(1);

  const [selectedBalanceId, setSelectedBalanceId] = useState<string | null>(null);
  const [selectedMovementId, setSelectedMovementId] = useState<string | null>(null);

  const currentListUrl = buildInventoryListUrl({
    tab: activeTab,
    branchId: branchFilter,
    search: searchTerm,
    stock: stockBand,
    page: balancesPage,
  });

  function updateTab(nextTab: InventoryTab): void {
    setActiveTab(nextTab);
    syncBrowserUrl(
      buildInventoryListUrl({
        tab: nextTab,
        branchId: branchFilter,
        search: searchTerm,
        stock: stockBand,
        page: balancesPage,
      }),
    );
  }

  function updateBranch(nextBranch: string): void {
    setBranchFilter(nextBranch);
    setBalancesPage(1);
    setMovementsPage(1);
    syncBrowserUrl(
      buildInventoryListUrl({
        tab: activeTab,
        branchId: nextBranch,
        search: searchTerm,
        stock: stockBand,
        page: 1,
      }),
    );
  }

  function updateSearch(nextSearch: string): void {
    setSearchTerm(nextSearch);
    setBalancesPage(1);
    syncBrowserUrl(
      buildInventoryListUrl({
        tab: activeTab,
        branchId: branchFilter,
        search: nextSearch,
        stock: stockBand,
        page: 1,
      }),
    );
  }

  function updateStockBand(nextBand: StockBandFilter, switchToBalances = false): void {
    const nextTab = switchToBalances ? "balances" : activeTab;
    if (switchToBalances) {
      setActiveTab("balances");
    }
    setStockBand(nextBand);
    setBalancesPage(1);
    syncBrowserUrl(
      buildInventoryListUrl({
        tab: nextTab,
        branchId: branchFilter,
        search: searchTerm,
        stock: nextBand,
        page: 1,
      }),
    );
  }

  function updateBalancesPage(nextPage: number): void {
    setBalancesPage(nextPage);
    syncBrowserUrl(
      buildInventoryListUrl({
        tab: activeTab,
        branchId: branchFilter,
        search: searchTerm,
        stock: stockBand,
        page: nextPage,
      }),
    );
  }

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadBranches")));
      }
      return data.data;
    },
  });

  const activeBranches = useMemo(
    () => filterActiveBranches(branchesQuery.data),
    [branchesQuery.data],
  );
  const showBranchSelector = activeBranches.length > 1;
  const defaultBranchId =
    session?.branchId || activeBranches.find((b) => b.isDefault)?.id || activeBranches[0]?.id || "";

  const queryLowStockFlag = lowStockOnly || outOfStockOnly;
  const inventoryQuery = useQuery({
    queryKey: ["inventory-balances", branchFilter, searchTerm, queryLowStockFlag, balancesPage],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/inventory", {
        params: {
          query: {
            page: balancesPage,
            limit: 25,
            sortOrder: "desc",
            lowStockOnly: queryLowStockFlag,
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.errors.loadBalances")));
      }
      return data;
    },
  });

  const movementsQuery = useQuery({
    queryKey: [
      "inventory-movements",
      branchFilter,
      movementTypeFilter,
      ledgerProductFilter?.id ?? "",
      movementsPage,
    ],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/inventory/movements", {
        params: {
          query: {
            page: movementsPage,
            limit: 25,
            sortOrder: "desc",
            ...(branchFilter ? { branchId: branchFilter } : {}),
            ...(movementTypeFilter ? { movementType: movementTypeFilter } : {}),
            ...(ledgerProductFilter ? { productId: ledgerProductFilter.id } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.errors.loadMovements")));
      }
      return data;
    },
  });

  const pendingAdjustmentsQuery = useQuery({
    queryKey: ["stock-adjustments-pending-count", branchFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/stock-adjustments", {
        params: {
          query: {
            page: 1,
            limit: 1,
            sortOrder: "desc",
            status: "PENDING_APPROVAL",
            ...(branchFilter ? { branchId: branchFilter } : {}),
          },
        },
      });
      if (error || !data) {
        return 0;
      }
      return data.meta.totalItems;
    },
  });

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.supplyChain")}
          title={t("pages.inventory.title")}
          subtitle={t("pages.inventory.subtitle")}
        />
        <PermissionDeniedAlert permission="inventory.read" />
      </div>
    );
  }

  const allBalances = inventoryQuery.data?.data ?? [];
  const visibleBalances = outOfStockOnly
    ? allBalances.filter((bal) => {
        try {
          return compareDecimal(bal.quantityOnHand, "0") <= 0;
        } catch {
          return false;
        }
      })
    : normalStockOnly
      ? allBalances.filter((bal) => {
          try {
            return !bal.isLowStock && compareDecimal(bal.quantityOnHand, "0") > 0;
          } catch {
            return !bal.isLowStock;
          }
        })
      : allBalances;
  const movements = movementsQuery.data?.data ?? [];
  const inspectedBalance = selectedBalanceId
    ? (allBalances.find((bal) => bal.id === selectedBalanceId) ?? null)
    : null;
  const inspectedMovement = selectedMovementId
    ? (movements.find((mov) => mov.id === selectedMovementId) ?? null)
    : null;

  const totalBranchSkus = inventoryQuery.data?.meta.totalItems ?? allBalances.length;
  const lowStockCount = allBalances.filter((bal) => bal.isLowStock).length;
  const outOfStockCount = allBalances.filter((bal) => {
    try {
      return compareDecimal(bal.quantityOnHand, "0") <= 0;
    } catch {
      return false;
    }
  }).length;
  const visibleStockValue = sumMoney(
    allBalances.map((bal) =>
      computeLineStockValue(bal.quantityOnHand, bal.averageCost, currencyScale),
    ),
    currencyScale,
  );

  const balancesMeta = inventoryQuery.data?.meta;
  const movementsMeta = movementsQuery.data?.meta;
  const movementTypeFilters = getMovementTypeFilters(t);

  const newAdjustmentHref = appendReturnTo(
    branchFilter
      ? `/admin/inventory/adjustments/new?branchId=${encodeURIComponent(branchFilter)}`
      : "/admin/inventory/adjustments/new",
    currentListUrl,
  );

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.supplyChain")}
        title={t("pages.inventory.title")}
        subtitle={t("pages.inventory.subtitle")}
        actions={
          canAdjust ? (
            <Button
              asChild
              size="sm"
              data-testid="inventory-adjust-stock-button"
              className="gap-1.5"
            >
              <Link href={newAdjustmentHref}>
                <Sliders className="size-3.5" aria-hidden="true" />
                <span>{t("actions.adjustStock")}</span>
              </Link>
            </Button>
          ) : null
        }
      />

      <MetricStrip
        ariaLabel={t("inventory.metrics.ariaLabel")}
        items={[
          {
            id: "total-skus",
            label: t("inventory.metrics.branchSkusLabel"),
            value: totalBranchSkus,
            detail: branchFilter
              ? t("inventory.metrics.filteredBranch")
              : t("inventory.metrics.acrossBranches"),
            icon: <Boxes className="size-4" />,
            active: activeTab === "balances" && stockBand === "all",
            onClick: () => updateStockBand("all", true),
          },
          {
            id: "low-stock",
            label: t("common.lowStockAlerts"),
            value: lowStockCount,
            detail: lowStockOnly
              ? t("inventory.metrics.filterActive")
              : t("inventory.metrics.atOrBelowReorder"),
            tone: lowStockCount > 0 ? "warning" : "neutral",
            icon: <AlertTriangle className="size-4" />,
            active: lowStockOnly,
            onClick: () => updateStockBand(stockBand === "low" ? "all" : "low", true),
          },
          {
            id: "out-of-stock",
            label: t("status.OUT_OF_STOCK"),
            value: outOfStockCount,
            detail: outOfStockOnly
              ? t("inventory.metrics.filterActive")
              : t("inventory.metrics.zeroOrNegative"),
            tone: outOfStockCount > 0 ? "danger" : "neutral",
            icon: <PackageX className="size-4" />,
            active: outOfStockOnly,
            onClick: () => updateStockBand(stockBand === "out" ? "all" : "out", true),
          },
          {
            id: "visible-wac-value",
            label: t("inventory.metrics.visibleValueLabel"),
            value: formatMoneyDisplay(visibleStockValue, currencyScale, currency),
            detail: t("inventory.metrics.loadedRows", { count: allBalances.length }),
            tone: "accent",
            icon: <Wallet className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div
            className="erp-tablist erp-tablist--wrap max-w-full min-w-0 gap-y-1.5"
            role="tablist"
            aria-label={t("inventory.tabs.ariaLabel")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "balances"}
              onClick={() => updateTab("balances")}
              className="erp-tab"
            >
              <span>{t("inventoryOps.tabBalances")}</span>
              <span className="erp-type-caption ms-1.5 text-current opacity-75 tabular-nums">
                ({totalBranchSkus})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "movements"}
              onClick={() => updateTab("movements")}
              className="erp-tab flex items-center gap-1.5"
            >
              <ArrowUpDown className="size-3.5" aria-hidden="true" />
              <span>{t("inventoryOps.tabMovements")}</span>
              {movementsMeta ? (
                <span className="erp-type-caption text-current opacity-75 tabular-nums">
                  ({movementsMeta.totalItems})
                </span>
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              data-testid="inv-tab-adjustments"
              aria-selected={activeTab === "adjustments"}
              onClick={() => updateTab("adjustments")}
              className="erp-tab flex items-center gap-1.5"
            >
              <Sliders className="size-3.5" aria-hidden="true" />
              <span>{t("inventoryOps.tabAdjustments")}</span>
              {(pendingAdjustmentsQuery.data ?? 0) > 0 ? (
                <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[var(--status-warning-fg)] tabular-nums">
                  {pendingAdjustmentsQuery.data}
                </span>
              ) : null}
            </button>
            <button
              type="button"
              role="tab"
              data-testid="inv-tab-counts"
              aria-selected={activeTab === "counts"}
              onClick={() => updateTab("counts")}
              className="erp-tab flex items-center gap-1.5"
            >
              <ClipboardCheck className="size-3.5" aria-hidden="true" />
              <span>{t("inventoryOps.tabStockCounts")}</span>
            </button>
          </div>

          {showBranchSelector ? (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Label htmlFor="inv-branch-filter" className="sr-only">
                {t("table.branch")}
              </Label>
              <Select
                id="inv-branch-filter"
                aria-label={t("table.branch")}
                className="w-full sm:w-52"
                value={branchFilter}
                onChange={(event) => updateBranch(event.target.value)}
              >
                <option value="">{t("common.allBranches")}</option>
                {activeBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}
        </div>

        {activeTab === "balances" ? (
          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={updateSearch}
            searchInputId="inv-search"
            searchLabel={t("inventory.balances.searchLabel")}
            searchPlaceholder={t("inventory.balances.searchPlaceholder")}
            summaryText={t("inventory.balances.summaryCount", {
              visible: visibleBalances.length,
              total: totalBranchSkus,
            })}
            filters={
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  data-testid="inv-filter-normal"
                  aria-pressed={normalStockOnly}
                  onClick={() => updateStockBand(stockBand === "normal" ? "all" : "normal")}
                  className="erp-chip"
                >
                  {t("inventory.balances.normalStock")}
                </button>
                <button
                  type="button"
                  data-testid="inv-filter-low"
                  aria-pressed={lowStockOnly}
                  onClick={() => updateStockBand(stockBand === "low" ? "all" : "low")}
                  className="erp-chip"
                >
                  {t("filters.lowStockOnly")}
                </button>
                <button
                  type="button"
                  data-testid="inv-filter-out"
                  aria-pressed={outOfStockOnly}
                  onClick={() => updateStockBand(stockBand === "out" ? "all" : "out")}
                  className="erp-chip"
                >
                  {t("common.outOfStockLower")}
                </button>
              </div>
            }
          />
        ) : activeTab === "movements" ? (
          <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {movementTypeFilters.map((opt) => (
                <button
                  key={opt.value || "all"}
                  type="button"
                  aria-pressed={movementTypeFilter === opt.value}
                  onClick={() => {
                    setMovementTypeFilter(opt.value);
                    setMovementsPage(1);
                  }}
                  className="erp-chip"
                >
                  {opt.label}
                </button>
              ))}
              {ledgerProductFilter ? (
                <button
                  type="button"
                  aria-pressed="true"
                  onClick={() => {
                    setLedgerProductFilter(null);
                    setMovementsPage(1);
                  }}
                  className="erp-chip"
                >
                  {t("inventory.movements.skuChip", { label: ledgerProductFilter.label })}
                </button>
              ) : null}
            </div>
            <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
              {t("inventory.movements.entriesCount", {
                count: movementsMeta?.totalItems ?? movements.length,
              })}
            </p>
          </div>
        ) : null}

        <CardContent className="p-0">
          {activeTab === "adjustments" ? (
            <StockAdjustmentsTab
              branchFilter={branchFilter}
              returnTo={currentListUrl}
              quantityScale={quantityScale}
            />
          ) : activeTab === "counts" ? (
            <StockCountsTab
              branchFilter={branchFilter}
              returnTo={currentListUrl}
              activeBranches={activeBranches}
              defaultBranchId={defaultBranchId}
              canManage={canManageCounts}
              quantityScale={quantityScale}
              currencyScale={currencyScale}
              currency={currency}
            />
          ) : activeTab === "balances" ? (
            <>
              <h2 id="stock-balances-heading" className="sr-only">
                {t("inventoryOps.tabBalances")}
              </h2>
              {inventoryQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
                </div>
              ) : visibleBalances.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    description={t("emptyStates.tryDifferentFilter")}
                    actionLabel={canAdjust ? t("actions.adjustStock") : undefined}
                    onAction={canAdjust ? () => router.push(newAdjustmentHref) : undefined}
                  />
                </div>
              ) : (
                <>
                  <ResponsiveTableWrapper
                    headingId="stock-balances-heading"
                    mode="stack"
                    stackBelow="lg"
                    flush
                    stickyHeader
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.branch")}</th>
                          <th>{t("table.sku")}</th>
                          <th className="min-w-[110px]">{t("table.name")}</th>
                          <th className="text-end">{t("table.onHand")}</th>
                          <th className="text-end">{t("table.reorder")}</th>
                          <th className="text-end">{t("table.wacCost")}</th>
                          <th className="text-end">{t("table.stockValue")}</th>
                          <th className="w-6" aria-label={t("actions.viewDetails")} />
                        </tr>
                      </thead>
                      <tbody>
                        {visibleBalances.map((bal) => {
                          const bilingual = formatBilingualName(
                            bal.productName,
                            bal.productNameSecondary,
                          );
                          const isOut = (() => {
                            try {
                              return compareDecimal(bal.quantityOnHand, "0") <= 0;
                            } catch {
                              return false;
                            }
                          })();
                          const rowValue = computeLineStockValue(
                            bal.quantityOnHand,
                            bal.averageCost,
                            currencyScale,
                          );

                          return (
                            <tr
                              key={bal.id}
                              className="erp-row-clickable"
                              data-selected={selectedBalanceId === bal.id ? "true" : undefined}
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  setSelectedBalanceId(bal.id);
                                }
                              }}
                            >
                              <td
                                data-label={t("table.branch")}
                                className="erp-type-table-cell font-mono whitespace-nowrap"
                              >
                                {bal.branchCode}
                              </td>
                              <td
                                data-label={t("table.sku")}
                                className="erp-type-table-cell font-mono font-semibold whitespace-nowrap"
                              >
                                {bal.sku}
                              </td>
                              <td
                                data-label={t("table.name")}
                                data-stack-primary
                                className="min-w-[110px] max-w-[260px]"
                              >
                                <div className="min-w-0">
                                  <p
                                    className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                                    title={bilingual.primary}
                                  >
                                    {bilingual.primary}
                                  </p>
                                  {bilingual.secondary ? (
                                    <p
                                      className="erp-type-caption erp-cell-clamp font-myanmar text-[var(--text-muted)]"
                                      title={bilingual.secondary}
                                    >
                                      {bilingual.secondary}
                                    </p>
                                  ) : null}
                                </div>
                              </td>
                              <td
                                data-label={t("table.onHand")}
                                className="text-end whitespace-nowrap"
                              >
                                <div className="erp-type-table-cell flex flex-wrap items-center justify-end gap-2 font-sans whitespace-nowrap tabular-nums">
                                  <span
                                    className={
                                      isOut
                                        ? "font-semibold text-[var(--status-danger-fg)]"
                                        : bal.isLowStock
                                          ? "font-semibold text-[var(--status-warning-fg)]"
                                          : "font-medium text-[var(--text-primary)]"
                                    }
                                  >
                                    <QuantityDisplay
                                      value={bal.quantityOnHand}
                                      scale={quantityScale}
                                      unitCode={bal.baseUnitCode}
                                    />
                                  </span>
                                  {isOut ? (
                                    <StatusBadge status="OUT_OF_STOCK" />
                                  ) : bal.isLowStock ? (
                                    <StatusBadge status="LOW_STOCK" />
                                  ) : null}
                                </div>
                              </td>
                              <td
                                data-label={t("table.reorder")}
                                className="erp-type-table-cell text-end font-sans whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                <QuantityDisplay
                                  value={bal.reorderLevel}
                                  scale={quantityScale}
                                  unitCode={bal.baseUnitCode}
                                />
                              </td>
                              <td
                                data-label={t("table.wacCost")}
                                className="erp-type-table-cell text-end font-sans whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyDisplay(bal.averageCost, currencyScale, currency)}
                              </td>
                              <td
                                data-label={t("table.stockValue")}
                                className="erp-type-table-cell text-end font-sans whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                {formatMoneyDisplay(rowValue, currencyScale, currency)}
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${bal.sku}`}
                                onOpen={() => setSelectedBalanceId(bal.id)}
                                dataLabel={t("actions.viewDetails")}
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {balancesMeta && balancesMeta.totalPages > 1 ? (
                    <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        {t("inventory.pagination.skusPageSummary", {
                          page: balancesMeta.page,
                          totalPages: balancesMeta.totalPages,
                          totalItems: balancesMeta.totalItems,
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!balancesMeta.hasPreviousPage}
                          onClick={() => updateBalancesPage(Math.max(1, balancesPage - 1))}
                        >
                          {t("pagination.previous")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!balancesMeta.hasNextPage}
                          onClick={() => updateBalancesPage(balancesPage + 1)}
                        >
                          {t("pagination.next")}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </>
          ) : (
            <>
              <h2 id="stock-movements-heading" className="sr-only">
                {t("inventory.movements.heading")}
              </h2>
              {movementsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t("actions.loading")} />
                </div>
              ) : movements.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t("common.noData")} />
                </div>
              ) : (
                <>
                  <ResponsiveTableWrapper
                    headingId="stock-movements-heading"
                    mode="stack"
                    flush
                    stickyHeader
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.date")}</th>
                          <th>{t("table.branch")}</th>
                          <th className="min-w-[150px]">{t("table.name")}</th>
                          <th>{t("table.type")}</th>
                          <th className="text-end">{t("table.delta")}</th>
                          <th className="text-end">{t("table.balanceAfter")}</th>
                          <th className="text-end">{t("table.unitCost")}</th>
                          <th>{t("table.reference")}</th>
                          <th className="w-8" aria-label={t("actions.viewDetails")} />
                        </tr>
                      </thead>
                      <tbody>
                        {movements.map((mov) => {
                          const bilingual = formatBilingualName(
                            mov.productName,
                            mov.productNameSecondary,
                          );
                          const deltaSign = (() => {
                            try {
                              return compareDecimal(mov.quantityDelta, "0");
                            } catch {
                              return 0;
                            }
                          })();

                          return (
                            <tr
                              key={mov.id}
                              className="erp-row-clickable"
                              data-selected={selectedMovementId === mov.id ? "true" : undefined}
                              onClick={(event) => {
                                if (!isInteractiveRowTarget(event.target)) {
                                  setSelectedMovementId(mov.id);
                                }
                              }}
                            >
                              <td
                                data-label={t("table.date")}
                                className="erp-type-table-cell whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                {formatDisplayDateTime(mov.createdAt, locale)}
                              </td>
                              <td
                                data-label={t("table.branch")}
                                className="erp-type-table-cell font-mono whitespace-nowrap"
                              >
                                {mov.branchCode}
                              </td>
                              <td
                                data-label={t("table.name")}
                                data-stack-primary
                                className="min-w-[170px] [overflow-wrap:break-word]"
                              >
                                <div className="min-w-0">
                                  <p className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    <span className="erp-type-table-cell font-mono">{mov.sku}</span>{" "}
                                    — {bilingual.primary}
                                  </p>
                                  {bilingual.secondary ? (
                                    <p className="erp-type-caption erp-cell-clamp font-myanmar text-[var(--text-muted)]">
                                      {bilingual.secondary}
                                    </p>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t("table.type")}>
                                <StatusBadge status={mov.movementType} />
                              </td>
                              <td
                                data-label={t("table.delta")}
                                className={
                                  deltaSign > 0
                                    ? "erp-type-table-cell font-sans font-semibold whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                                    : deltaSign < 0
                                      ? "erp-type-table-cell font-sans font-semibold whitespace-nowrap text-[var(--status-danger-fg)] tabular-nums"
                                      : "erp-type-table-cell font-sans whitespace-nowrap tabular-nums"
                                }
                              >
                                <QuantityDisplay
                                  value={mov.quantityDelta}
                                  scale={quantityScale}
                                  showPositiveSign
                                />
                              </td>
                              <td
                                data-label={t("table.balanceAfter")}
                                className="erp-type-table-cell font-sans whitespace-nowrap tabular-nums"
                              >
                                <QuantityDisplay value={mov.balanceAfter} scale={quantityScale} />
                              </td>
                              <td
                                data-label={t("table.unitCost")}
                                className="erp-type-table-cell font-sans whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyDisplay(mov.unitCost, currencyScale, currency)}
                              </td>
                              <td
                                data-label={t("table.reference")}
                                className="erp-type-caption font-mono whitespace-nowrap text-[var(--text-muted)]"
                              >
                                {mov.referenceType}
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${mov.sku}`}
                                onOpen={() => setSelectedMovementId(mov.id)}
                                dataLabel={t("actions.viewDetails")}
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {movementsMeta && movementsMeta.totalPages > 1 ? (
                    <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        {t("inventory.pagination.movementsPageSummary", {
                          page: movementsMeta.page,
                          totalPages: movementsMeta.totalPages,
                          totalItems: movementsMeta.totalItems,
                        })}
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!movementsMeta.hasPreviousPage}
                          onClick={() => setMovementsPage((p) => Math.max(1, p - 1))}
                        >
                          {t("pagination.previous")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!movementsMeta.hasNextPage}
                          onClick={() => setMovementsPage((p) => p + 1)}
                        >
                          {t("pagination.next")}
                        </Button>
                      </div>
                    </div>
                  ) : null}
                </>
              )}
            </>
          )}
        </CardContent>
      </Card>

      <ModalDialog
        open={Boolean(inspectedBalance)}
        onClose={() => setSelectedBalanceId(null)}
        title={inspectedBalance ? inspectedBalance.sku : t("common.recordDetails")}
        description={
          inspectedBalance
            ? formatBilingualName(
                inspectedBalance.productName,
                inspectedBalance.productNameSecondary,
              ).primary
            : undefined
        }
        testId="inventory-balance-detail-drawer"
        maxWidthClassName="max-w-lg"
      >
        {inspectedBalance ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t("table.sku")} value={inspectedBalance.sku} mono />
              <DetailField label={t("table.branch")} value={inspectedBalance.branchCode} mono />
              <DetailField
                label={t("table.name")}
                fullWidth
                value={
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--text-primary)]">
                      {
                        formatBilingualName(
                          inspectedBalance.productName,
                          inspectedBalance.productNameSecondary,
                        ).primary
                      }
                    </p>
                    {formatBilingualName(
                      inspectedBalance.productName,
                      inspectedBalance.productNameSecondary,
                    ).secondary ? (
                      <p className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                        {
                          formatBilingualName(
                            inspectedBalance.productName,
                            inspectedBalance.productNameSecondary,
                          ).secondary
                        }
                      </p>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.onHand")}
                value={
                  <div className="flex flex-wrap items-center gap-2">
                    <QuantityDisplay
                      value={inspectedBalance.quantityOnHand}
                      scale={quantityScale}
                      unitCode={inspectedBalance.baseUnitCode}
                    />
                    {inspectedBalance.isLowStock ? <StatusBadge status="LOW_STOCK" /> : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.reorder")}
                value={
                  <QuantityDisplay
                    value={inspectedBalance.reorderLevel}
                    scale={quantityScale}
                    unitCode={inspectedBalance.baseUnitCode}
                  />
                }
              />
              <DetailField
                label={t("table.wacCost")}
                value={formatMoneyDisplay(inspectedBalance.averageCost, currencyScale, currency)}
              />
              <DetailField
                label={t("table.stockValue")}
                value={formatMoneyDisplay(
                  computeLineStockValue(
                    inspectedBalance.quantityOnHand,
                    inspectedBalance.averageCost,
                    currencyScale,
                  ),
                  currencyScale,
                  currency,
                )}
              />
            </DetailSummaryGrid>

            <DetailActionSection title={t("table.actions")}>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => {
                  const nextBranchId = inspectedBalance.branchId;
                  setBranchFilter(nextBranchId);
                  setLedgerProductFilter({
                    id: inspectedBalance.productId,
                    label: inspectedBalance.sku,
                  });
                  setMovementsPage(1);
                  setSelectedBalanceId(null);
                  setActiveTab("movements");
                  syncBrowserUrl(
                    buildInventoryListUrl({
                      tab: "movements",
                      branchId: nextBranchId,
                      search: searchTerm,
                      stock: stockBand,
                      page: balancesPage,
                    }),
                  );
                }}
              >
                {t("inventory.balances.ledgerButton")}
              </Button>
              {canAdjust ? (
                <Button asChild size="sm">
                  <Link
                    href={appendReturnTo(
                      `/admin/inventory/adjustments/new?branchId=${encodeURIComponent(inspectedBalance.branchId)}&productId=${encodeURIComponent(inspectedBalance.productId)}`,
                      currentListUrl,
                    )}
                  >
                    {t("inventory.balances.adjustButton")}
                  </Link>
                </Button>
              ) : null}
              {canReadProducts || canWriteProducts ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={appendReturnTo(
                      `/admin/catalog/${encodeURIComponent(inspectedBalance.productId)}`,
                      currentListUrl,
                    )}
                    className="hover:bg-[var(--bg-surface-muted)]"
                    data-testid="inventory-edit-product-link"
                  >
                    {canWriteProducts
                      ? t("inventory.balances.editProductButton")
                      : t("detailNav.productDetails")}
                  </Link>
                </Button>
              ) : null}
            </DetailActionSection>

            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedBalanceId(null)}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      <ModalDialog
        open={Boolean(inspectedMovement)}
        onClose={() => setSelectedMovementId(null)}
        title={inspectedMovement ? inspectedMovement.sku : t("common.recordDetails")}
        description={
          inspectedMovement ? formatDisplayDateTime(inspectedMovement.createdAt, locale) : undefined
        }
        testId="inventory-movement-detail-drawer"
        maxWidthClassName="max-w-lg"
      >
        {inspectedMovement ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              <DetailField label={t("table.sku")} value={inspectedMovement.sku} mono />
              <DetailField label={t("table.branch")} value={inspectedMovement.branchCode} mono />
              <DetailField
                label={t("table.name")}
                fullWidth
                value={
                  <div className="space-y-0.5">
                    <p className="font-medium text-[var(--text-primary)]">
                      {
                        formatBilingualName(
                          inspectedMovement.productName,
                          inspectedMovement.productNameSecondary,
                        ).primary
                      }
                    </p>
                    {formatBilingualName(
                      inspectedMovement.productName,
                      inspectedMovement.productNameSecondary,
                    ).secondary ? (
                      <p className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                        {
                          formatBilingualName(
                            inspectedMovement.productName,
                            inspectedMovement.productNameSecondary,
                          ).secondary
                        }
                      </p>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.type")}
                value={<StatusBadge status={inspectedMovement.movementType} />}
              />
              <DetailField
                label={t("table.date")}
                value={formatDisplayDateTime(inspectedMovement.createdAt, locale)}
              />
              <DetailField
                label={t("table.delta")}
                value={
                  <QuantityDisplay
                    value={inspectedMovement.quantityDelta}
                    scale={quantityScale}
                    showPositiveSign
                  />
                }
              />
              <DetailField
                label={t("table.balanceAfter")}
                value={
                  <QuantityDisplay value={inspectedMovement.balanceAfter} scale={quantityScale} />
                }
              />
              <DetailField
                label={t("table.unitCost")}
                value={formatMoneyDisplay(inspectedMovement.unitCost, currencyScale, currency)}
              />
              <DetailField
                label={t("table.reference")}
                value={inspectedMovement.referenceType}
                mono
              />
            </DetailSummaryGrid>
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setSelectedMovementId(null)}
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : null}
      </ModalDialog>
    </div>
  );
}
