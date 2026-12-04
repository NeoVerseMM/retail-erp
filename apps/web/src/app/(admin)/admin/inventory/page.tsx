"use client";

import {
  compareDecimal,
  convertToExactBaseQuantity,
  formatBaseQuantity,
  multiplyMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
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
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type FormEvent } from "react";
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
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { StockAdjustmentsTab } from "@/features/inventory/stock-adjustments-tab";
import { StockCountsTab } from "@/features/inventory/stock-counts-tab";
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
  isValidSignedQuantityInput,
} from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type AdjustmentReason = "OPENING" | "COUNT_CORRECTION" | "DAMAGE" | "SHRINKAGE";
type InventoryTab = "balances" | "movements" | "adjustments" | "counts";
type StockBandFilter = "all" | "normal" | "low" | "out";

function parseStockBandParam(raw: string | null): StockBandFilter {
  if (raw === "normal" || raw === "low" || raw === "out") {
    return raw;
  }
  return "all";
}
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
  const initialStock = parseStockBandParam(searchParams.get("stock"));
  const initialBranch = searchParams.get("branchId") ?? "";

  return (
    <AdminInventoryContent
      key={`${initialStock}:${initialBranch}`}
      initialStockBand={initialStock}
      initialBranchId={initialBranch}
    />
  );
}

function AdminInventoryContent({
  initialStockBand,
  initialBranchId,
}: {
  readonly initialStockBand: StockBandFilter;
  readonly initialBranchId: string;
}) {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canApproveAdjust = hasPermission("inventory.adjust.approve");
  const canCount = hasPermission("inventory.count");
  const canManageCounts = hasPermission("inventory.count.manage");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const canWriteProducts = hasPermission("products.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [activeTab, setActiveTab] = useState<InventoryTab>("balances");
  const [branchFilter, setBranchFilter] = useState(initialBranchId);
  const [searchTerm, setSearchTerm] = useState("");
  const [stockBand, setStockBand] = useState<StockBandFilter>(initialStockBand);
  const [balancesPage, setBalancesPage] = useState(1);

  const lowStockOnly = stockBand === "low";
  const outOfStockOnly = stockBand === "out";
  const normalStockOnly = stockBand === "normal";

  const [movementTypeFilter, setMovementTypeFilter] = useState<MovementTypeFilter>("");
  const [ledgerProductFilter, setLedgerProductFilter] = useState<{
    readonly id: string;
    readonly label: string;
  } | null>(null);
  const [movementsPage, setMovementsPage] = useState(1);

  const [adjustDrawerOpen, setAdjustDrawerOpen] = useState(false);
  const [selectedBalanceId, setSelectedBalanceId] = useState<string | null>(null);
  const [selectedMovementId, setSelectedMovementId] = useState<string | null>(null);

  const [adjBranchId, setAdjBranchId] = useState("");
  const [adjProductId, setAdjProductId] = useState("");
  const [adjUnitId, setAdjUnitId] = useState("");
  const [reasonCode, setReasonCode] = useState<AdjustmentReason>("OPENING");
  const [quantityDelta, setQuantityDelta] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [notes, setNotes] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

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

  const productsQuery = useQuery({
    queryKey: ["products-options"],
    enabled: canRead && canReadProducts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadProducts")));
      }
      return data.data;
    },
  });

  const activeBranches = useMemo(
    () => filterActiveBranches(branchesQuery.data),
    [branchesQuery.data],
  );
  const showBranchSelector = activeBranches.length > 1;
  const effectiveAdjBranchId =
    adjBranchId ||
    session?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";
  const effectiveAdjProductId = adjProductId || productsQuery.data?.[0]?.id || "";

  const selectedProductDetailQuery = useQuery({
    queryKey: ["inventory-product-units", effectiveAdjProductId],
    enabled: canRead && canReadProducts && Boolean(effectiveAdjProductId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products/{id}", {
        params: { path: { id: effectiveAdjProductId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.errors.loadProductUnits")));
      }
      return data;
    },
  });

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

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const trimmedDelta = quantityDelta.trim();
      if (!isValidSignedQuantityInput(trimmedDelta)) {
        throw new Error(t("inventory.errors.invalidDelta"));
      }
      const body = {
        branchId: effectiveAdjBranchId,
        productId: effectiveAdjProductId,
        ...(adjUnitId ? { unitId: adjUnitId } : {}),
        reasonCode,
        quantityDelta: trimmedDelta,
        ...(unitCost.trim() ? { unitCost: unitCost.trim() } : {}),
        ...(notes.trim() ? { notes: notes.trim() } : {}),
        submitForApproval: !canApproveAdjust,
      };
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments", {
        params: {
          header: {
            "Idempotency-Key": idempotency.getKey("adjust", body),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.errors.submitAdjustment")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("adjust");
      setQuantityDelta("");
      setUnitCost("");
      setNotes("");
      setAdjustDrawerOpen(false);
      setFeedbackError(null);
      const formattedQty = formatQuantityDisplay(created.quantityDelta, quantityScale);
      const message =
        created.status === "PENDING_APPROVAL"
          ? t("inventory.messages.submittedAdjustmentForApproval", {
              number: created.adjustmentNumber,
              qty: formattedQty,
              sku: created.sku,
            })
          : t("inventory.messages.recordedAdjustment", {
              number: created.adjustmentNumber,
              qty: formattedQty,
              sku: created.sku,
            });
      setFeedbackSuccess(message);
      pushToast({
        title: message,
        variant: created.status === "PENDING_APPROVAL" ? "info" : "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-adjustments"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-adjustments-pending-count"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(
        err instanceof Error ? err.message : t("inventory.errors.adjustmentFailedFallback"),
      );
    },
  });

  function openHeaderAdjustmentDrawer(): void {
    setReasonCode("OPENING");
    setAdjUnitId("");
    setAdjustDrawerOpen(true);
  }

  function openRowAdjustmentDrawer(branchId: string, productId: string): void {
    setAdjBranchId(branchId);
    setAdjProductId(productId);
    setAdjUnitId("");
    setReasonCode("COUNT_CORRECTION");
    setQuantityDelta("");
    setUnitCost("");
    setNotes("");
    setAdjustDrawerOpen(true);
  }

  function handleAdjustmentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    adjustMutation.mutate();
  }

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

  // Lookup live balance inside drawer so operators see current stock & projected post-adjustment balance
  const selectedBalance = allBalances.find(
    (bal) => bal.branchId === effectiveAdjBranchId && bal.productId === effectiveAdjProductId,
  );
  const selectedConversion = selectedProductDetailQuery.data?.unitConversions?.find(
    (conv) => conv.unitId === adjUnitId,
  );
  const conversionFactor = selectedConversion?.factorToBase ?? "1";
  const baseUnitCode =
    selectedProductDetailQuery.data?.baseUnitCode ?? selectedBalance?.baseUnitCode ?? "";

  let convertedDeltaRaw: string | null = null;
  let projectedBalanceRaw: string | null = null;
  if (quantityDelta.trim()) {
    try {
      convertedDeltaRaw = formatBaseQuantity(
        convertToExactBaseQuantity(quantityDelta.trim(), conversionFactor),
      );
      if (selectedBalance) {
        projectedBalanceRaw = formatBaseQuantity(
          toDecimal(selectedBalance.quantityOnHand).plus(toDecimal(convertedDeltaRaw)),
        );
      }
    } catch {
      convertedDeltaRaw = null;
      projectedBalanceRaw = null;
    }
  }

  const balancesMeta = inventoryQuery.data?.meta;
  const movementsMeta = movementsQuery.data?.meta;
  const movementTypeFilters = getMovementTypeFilters(t);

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
              type="button"
              size="sm"
              data-testid="inventory-adjust-stock-button"
              onClick={openHeaderAdjustmentDrawer}
              className="gap-1.5"
            >
              <Sliders className="size-3.5" aria-hidden="true" />
              <span>{t("actions.adjustStock")}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("inventory.alerts.adjustmentFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("inventory.alerts.stockUpdated")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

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
            onClick: () => {
              setActiveTab("balances");
              setStockBand("all");
              setBalancesPage(1);
            },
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
            onClick: () => {
              setActiveTab("balances");
              setStockBand((prev) => (prev === "low" ? "all" : "low"));
              setBalancesPage(1);
            },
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
            onClick: () => {
              setActiveTab("balances");
              setStockBand((prev) => (prev === "out" ? "all" : "out"));
              setBalancesPage(1);
            },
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
              onClick={() => setActiveTab("balances")}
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
              onClick={() => setActiveTab("movements")}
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
              onClick={() => setActiveTab("adjustments")}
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
              onClick={() => setActiveTab("counts")}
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
                onChange={(event) => {
                  setBranchFilter(event.target.value);
                  setBalancesPage(1);
                  setMovementsPage(1);
                }}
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
            onSearchChange={(val) => {
              setSearchTerm(val);
              setBalancesPage(1);
            }}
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
                  onClick={() => {
                    setStockBand((prev) => (prev === "normal" ? "all" : "normal"));
                    setBalancesPage(1);
                  }}
                  className="erp-chip"
                >
                  {t("inventory.balances.normalStock")}
                </button>
                <button
                  type="button"
                  data-testid="inv-filter-low"
                  aria-pressed={lowStockOnly}
                  onClick={() => {
                    setStockBand((prev) => (prev === "low" ? "all" : "low"));
                    setBalancesPage(1);
                  }}
                  className="erp-chip"
                >
                  {t("filters.lowStockOnly")}
                </button>
                <button
                  type="button"
                  data-testid="inv-filter-out"
                  aria-pressed={outOfStockOnly}
                  onClick={() => {
                    setStockBand((prev) => (prev === "out" ? "all" : "out"));
                    setBalancesPage(1);
                  }}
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
              canApprove={canApproveAdjust}
              quantityScale={quantityScale}
              currencyScale={currencyScale}
              currency={currency}
            />
          ) : activeTab === "counts" ? (
            <StockCountsTab
              branchFilter={branchFilter}
              activeBranches={activeBranches}
              defaultBranchId={effectiveAdjBranchId}
              canCount={canCount}
              canManage={canManageCounts}
              canApprove={canApproveAdjust}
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
                    onAction={canAdjust ? openHeaderAdjustmentDrawer : undefined}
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
                                  {bal.isLowStock ? (
                                    <StatusBadge
                                      status="LOW_STOCK"
                                      label={localizeStatus("LOW_STOCK")}
                                    />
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
                          onClick={() => setBalancesPage((p) => Math.max(1, p - 1))}
                        >
                          {t("pagination.previous")}
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!balancesMeta.hasNextPage}
                          onClick={() => setBalancesPage((p) => p + 1)}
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
                                <StatusBadge
                                  status={mov.movementType}
                                  label={localizeStatus(mov.movementType)}
                                />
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

      <SlideOverDrawer
        open={adjustDrawerOpen}
        onClose={() => setAdjustDrawerOpen(false)}
        title={t("inventory.adjustDrawer.title")}
        description={t("inventory.adjustDrawer.description")}
        testId="inventory-adjust-drawer"
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="erp-type-helper-text text-[var(--text-muted)]">
              {canApproveAdjust
                ? t("inventory.adjustDrawer.footerHint")
                : t("inventoryOps.submitForApprovalNote")}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdjustDrawerOpen(false)}>
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                form="inventory-adjust-form"
                disabled={adjustMutation.isPending}
              >
                {adjustMutation.isPending
                  ? t("inventory.adjustDrawer.postingButton")
                  : canApproveAdjust
                    ? t("inventory.adjustDrawer.submitButton")
                    : t("inventory.adjustDrawer.submitForApprovalButton")}
              </Button>
            </div>
          </div>
        }
      >
        <form
          id="inventory-adjust-form"
          onSubmit={handleAdjustmentSubmit}
          className="grid gap-3.5 sm:grid-cols-2"
        >
          {feedbackError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>{t("inventory.adjustDrawer.errorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 sm:col-span-2">
            <div className="space-y-0.5">
              <p className="erp-type-label text-[var(--text-muted)]">
                {t("inventory.adjustDrawer.currentOnHand")}
              </p>
              <p className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
                {selectedBalance ? (
                  <QuantityDisplay
                    value={selectedBalance.quantityOnHand}
                    scale={quantityScale}
                    unitCode={selectedBalance.baseUnitCode}
                  />
                ) : (
                  t("inventory.adjustDrawer.noLedgerRow")
                )}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="erp-type-label text-[var(--text-muted)]">
                {t("inventory.adjustDrawer.currentWac")}
              </p>
              <p className="erp-type-body-strong font-medium text-[var(--text-secondary)] tabular-nums">
                {selectedBalance
                  ? formatMoneyDisplay(selectedBalance.averageCost, currencyScale, currency)
                  : "—"}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="erp-type-label text-[var(--text-muted)]">
                {t("inventory.adjustDrawer.baseDeltaProjected")}
              </p>
              <div className="erp-type-body-strong text-[var(--accent-interactive)] tabular-nums">
                {convertedDeltaRaw ? (
                  <span className="inline-flex flex-wrap items-center gap-1">
                    <QuantityDisplay
                      value={convertedDeltaRaw}
                      scale={quantityScale}
                      unitCode={baseUnitCode || undefined}
                      showPositiveSign
                    />
                    {projectedBalanceRaw ? (
                      <>
                        <span>→</span>
                        <QuantityDisplay
                          value={projectedBalanceRaw}
                          scale={quantityScale}
                          unitCode={baseUnitCode || undefined}
                        />
                      </>
                    ) : null}
                  </span>
                ) : (
                  t("inventory.adjustDrawer.enterDelta")
                )}
              </div>
            </div>
          </div>

          {showBranchSelector ? (
            <div className="space-y-1.5">
              <Label htmlFor="adj-branch">{t("table.branch")}</Label>
              <Select
                id="adj-branch"
                value={effectiveAdjBranchId}
                onChange={(event) => setAdjBranchId(event.target.value)}
                required
              >
                {activeBranches.map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="adj-product">{t("table.product")}</Label>
            <Select
              id="adj-product"
              value={effectiveAdjProductId}
              onChange={(event) => {
                setAdjProductId(event.target.value);
                setAdjUnitId("");
              }}
              required
            >
              {(productsQuery.data ?? []).map((product) => (
                <option key={product.id} value={product.id}>
                  {product.sku} —{" "}
                  {formatBilingualName(product.name, product.nameSecondary).combined} (
                  {product.baseUnitCode})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-unit">{t("inventory.adjustDrawer.unitLabel")}</Label>
            <Select
              id="adj-unit"
              value={adjUnitId}
              onChange={(event) => setAdjUnitId(event.target.value)}
            >
              <option value="">
                {selectedProductDetailQuery.data
                  ? t("inventory.adjustDrawer.baseUnitOption", {
                      code: selectedProductDetailQuery.data.baseUnitCode,
                    })
                  : t("common.baseUnit")}
              </option>
              {(selectedProductDetailQuery.data?.unitConversions ?? []).map((conv) => (
                <option key={conv.unitId} value={conv.unitId}>
                  {conv.unitCode} (× {formatConversionFactorDisplay(conv.factorToBase)})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-reason">{t("table.reason")}</Label>
            <Select
              id="adj-reason"
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value as AdjustmentReason)}
            >
              <option value="OPENING">{t("inventory.adjustDrawer.reasons.opening")}</option>
              <option value="COUNT_CORRECTION">{t("status.COUNT_CORRECTION")}</option>
              <option value="DAMAGE">{t("inventory.adjustDrawer.reasons.damage")}</option>
              <option value="SHRINKAGE">{t("status.SHRINKAGE")}</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-qty">{t("inventory.adjustDrawer.quantityDeltaLabel")}</Label>
            <Input
              id="adj-qty"
              value={quantityDelta}
              onChange={(event) => setQuantityDelta(event.target.value)}
              placeholder={t("inventory.adjustDrawer.quantityDeltaPlaceholder")}
              className="font-sans tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-cost">
              {t("inventory.adjustDrawer.unitCostLabel", { currency })}
            </Label>
            <Input
              id="adj-cost"
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
              placeholder={t("inventory.adjustDrawer.unitCostPlaceholder")}
              className="font-sans tabular-nums"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="adj-notes">{t("common.notesOptional")}</Label>
            <Input
              id="adj-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("inventory.adjustDrawer.notesPlaceholder")}
            />
          </div>
        </form>
      </SlideOverDrawer>

      <SlideOverDrawer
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
        size="md"
        footer={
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
        }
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
                    {inspectedBalance.isLowStock ? (
                      <StatusBadge status="LOW_STOCK" label={localizeStatus("LOW_STOCK")} />
                    ) : null}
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
                  setBranchFilter(inspectedBalance.branchId);
                  setLedgerProductFilter({
                    id: inspectedBalance.productId,
                    label: inspectedBalance.sku,
                  });
                  setMovementsPage(1);
                  setSelectedBalanceId(null);
                  setActiveTab("movements");
                }}
              >
                {t("inventory.balances.ledgerButton")}
              </Button>
              {canAdjust ? (
                <Button
                  type="button"
                  size="sm"
                  onClick={() => {
                    const { branchId, productId } = inspectedBalance;
                    setSelectedBalanceId(null);
                    openRowAdjustmentDrawer(branchId, productId);
                  }}
                >
                  {t("inventory.balances.adjustButton")}
                </Button>
              ) : null}
              {canWriteProducts ? (
                <Button asChild variant="outline" size="sm">
                  <Link
                    href={`/admin/catalog?editProductId=${inspectedBalance.productId}`}
                    className="hover:bg-[var(--bg-surface-muted)]"
                    data-testid="inventory-edit-product-link"
                  >
                    {t("inventory.balances.editProductButton")}
                  </Link>
                </Button>
              ) : null}
            </DetailActionSection>
          </div>
        ) : null}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={Boolean(inspectedMovement)}
        onClose={() => setSelectedMovementId(null)}
        title={inspectedMovement ? inspectedMovement.sku : t("common.recordDetails")}
        description={
          inspectedMovement ? formatDisplayDateTime(inspectedMovement.createdAt, locale) : undefined
        }
        testId="inventory-movement-detail-drawer"
        size="md"
        footer={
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
        }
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
                value={
                  <StatusBadge
                    status={inspectedMovement.movementType}
                    label={localizeStatus(inspectedMovement.movementType)}
                  />
                }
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
          </div>
        ) : null}
      </SlideOverDrawer>
    </div>
  );
}
