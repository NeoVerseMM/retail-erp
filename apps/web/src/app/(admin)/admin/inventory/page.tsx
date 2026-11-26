"use client";

import {
  compareDecimal,
  convertToExactBaseQuantity,
  formatBaseQuantity,
  generateSafeUuid,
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
import { useSearchParams } from "next/navigation";
import { Suspense, useMemo, useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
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
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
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

const MOVEMENT_TYPE_FILTERS: readonly {
  readonly value: MovementTypeFilter;
  readonly label: string;
}[] = [
  { value: "", label: "All Types" },
  { value: "PURCHASE_IN", label: "Purchase In" },
  { value: "PURCHASE_RETURN", label: "Purchase Return" },
  { value: "SALE_OUT", label: "Sale Out" },
  { value: "RETURN_IN", label: "Return In" },
  { value: "ADJUSTMENT", label: "Adjustment" },
  { value: "OPENING_BALANCE", label: "Opening" },
  { value: "TRANSFER_IN", label: "Transfer In" },
  { value: "TRANSFER_OUT", label: "Transfer Out" },
];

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

export default function AdminInventoryPage() {
  return (
    <Suspense fallback={<TableSkeleton rows={6} columns={8} label="Loading..." />}>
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
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canApproveAdjust = hasPermission("inventory.adjust.approve");
  const canCount = hasPermission("inventory.count");
  const canManageCounts = hasPermission("inventory.count.manage");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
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

  const [adjBranchId, setAdjBranchId] = useState("");
  const [adjProductId, setAdjProductId] = useState("");
  const [adjUnitId, setAdjUnitId] = useState("");
  const [reasonCode, setReasonCode] = useState<AdjustmentReason>("OPENING");
  const [quantityDelta, setQuantityDelta] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [notes, setNotes] = useState("");

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canReadBranches,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/branches", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load branches."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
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
    adjBranchId || activeBranches.find((b) => b.isDefault)?.id || activeBranches[0]?.id || "";
  const effectiveAdjProductId = adjProductId || productsQuery.data?.[0]?.id || "";

  const selectedProductDetailQuery = useQuery({
    queryKey: ["inventory-product-units", effectiveAdjProductId],
    enabled: canRead && canReadProducts && Boolean(effectiveAdjProductId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products/{id}", {
        params: { path: { id: effectiveAdjProductId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load product unit options."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load stock balances."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load inventory movements."));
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
        throw new Error("Quantity delta must be a valid decimal with up to 4 fractional digits.");
      }
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments", {
        params: {
          header: {
            "Idempotency-Key": generateSafeUuid(),
          },
        },
        body: {
          branchId: effectiveAdjBranchId,
          productId: effectiveAdjProductId,
          ...(adjUnitId ? { unitId: adjUnitId } : {}),
          reasonCode,
          quantityDelta: trimmedDelta,
          ...(unitCost.trim() ? { unitCost: unitCost.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
          submitForApproval: !canApproveAdjust,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to submit stock adjustment."));
      }
      return data;
    },
    onSuccess: (created) => {
      setQuantityDelta("");
      setUnitCost("");
      setNotes("");
      setAdjustDrawerOpen(false);
      setFeedbackError(null);
      const message =
        created.status === "PENDING_APPROVAL"
          ? `Submitted ${created.adjustmentNumber} (${formatQuantityDisplay(created.quantityDelta, quantityScale)} ${created.sku}) for manager approval.`
          : `Recorded ${created.adjustmentNumber} (${formatQuantityDisplay(created.quantityDelta, quantityScale)} ${created.sku}).`;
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
      setFeedbackError(err instanceof Error ? err.message : "Adjustment failed.");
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
    return <PermissionDeniedAlert permission="inventory.read" />;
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

  return (
    <div className="space-y-3.5">
      <PageHeader
        compact
        title={t.pages.inventory.title}
        subtitle={t.pages.inventory.subtitle}
        actions={
          canAdjust ? (
            <Button
              type="button"
              size="sm"
              data-testid="inventory-adjust-stock-button"
              onClick={openHeaderAdjustmentDrawer}
              className="gap-1.5"
            >
              <Sliders className="size-4" aria-hidden="true" />
              <span>{t.actions.adjustStock}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Adjustment failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Stock updated</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel="Inventory summary metrics"
        items={[
          {
            id: "total-skus",
            label: "Branch SKUs",
            value: totalBranchSkus,
            detail: branchFilter ? "Filtered branch" : "Across branches",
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
            label: "Low Stock Alerts",
            value: lowStockCount,
            detail: lowStockOnly ? "Filter active (click to clear)" : "At or below reorder",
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
            label: "Out of Stock",
            value: outOfStockCount,
            detail: outOfStockOnly ? "Filter active (click to clear)" : "Zero or negative on-hand",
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
            label: "Visible Stock Value (WAC)",
            value: formatMoneyDisplay(visibleStockValue, currencyScale, currency),
            detail: `${allBalances.length} loaded rows`,
            tone: "accent",
            icon: <Wallet className="size-4" />,
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div
            className="erp-tablist max-w-full min-w-0"
            role="tablist"
            aria-label="Inventory views"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "balances"}
              onClick={() => setActiveTab("balances")}
              className="erp-tab"
            >
              <span>{t.inventoryOps.tabBalances}</span>
              <span className="ml-1.5 text-[11px] font-medium opacity-75 tabular-nums">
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
              <span>{t.inventoryOps.tabMovements}</span>
              {movementsMeta ? (
                <span className="text-[11px] font-medium opacity-75 tabular-nums">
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
              <span>{t.inventoryOps.tabAdjustments}</span>
              {(pendingAdjustmentsQuery.data ?? 0) > 0 ? (
                <span className="rounded-full bg-[var(--status-warning-bg)] px-1.5 py-0.5 text-[10px] font-semibold text-[var(--status-warning-fg)] tabular-nums">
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
              <span>{t.inventoryOps.tabStockCounts}</span>
            </button>
          </div>

          {showBranchSelector ? (
            <div className="flex w-full flex-wrap items-center gap-2 sm:w-auto">
              <Label htmlFor="inv-branch-filter" className="sr-only">
                Branch
              </Label>
              <Select
                id="inv-branch-filter"
                aria-label="Branch"
                className="w-full sm:w-52"
                value={branchFilter}
                onChange={(event) => {
                  setBranchFilter(event.target.value);
                  setBalancesPage(1);
                  setMovementsPage(1);
                }}
              >
                <option value="">{t.common.allBranches}</option>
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
            searchLabel="Search SKU or product"
            searchPlaceholder="Filter balances by SKU or product name..."
            summaryText={`Showing ${visibleBalances.length} of ${totalBranchSkus} SKUs`}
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
                  Normal stock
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
                  Low stock only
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
                  Out of stock
                </button>
              </div>
            }
          />
        ) : activeTab === "movements" ? (
          <div className="flex flex-wrap items-center justify-between gap-2.5 border-b border-[var(--border-subtle)] bg-[var(--bg-surface)] px-4 py-2.5">
            <div className="flex flex-wrap items-center gap-1.5">
              {MOVEMENT_TYPE_FILTERS.map((opt) => (
                <button
                  key={opt.label}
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
                  SKU: {ledgerProductFilter.label} ×
                </button>
              ) : null}
            </div>
            <p className="text-xs text-[var(--text-secondary)] tabular-nums">
              {movementsMeta?.totalItems ?? movements.length} ledger entries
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
                Stock Balances
              </h2>
              {inventoryQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
                </div>
              ) : visibleBalances.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t.emptyStates.noRecords}
                    description={t.emptyStates.tryDifferentFilter}
                    actionLabel={canAdjust ? t.actions.adjustStock : undefined}
                    onAction={canAdjust ? openHeaderAdjustmentDrawer : undefined}
                  />
                </div>
              ) : (
                <>
                  <ResponsiveTableWrapper
                    headingId="stock-balances-heading"
                    mode="stack"
                    flush
                    stickyHeader
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[85px]">{t.table.branch}</th>
                          <th className="min-w-[120px]">{t.table.sku}</th>
                          <th className="min-w-[210px]">{t.table.name}</th>
                          <th className="min-w-[135px] text-end">On Hand</th>
                          <th className="min-w-[100px] text-end">Reorder</th>
                          <th className="min-w-[115px] text-end">WAC Cost</th>
                          <th className="min-w-[125px] text-end">Stock Value</th>
                          <th className="min-w-[145px] text-end">{t.table.actions}</th>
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
                            <tr key={bal.id}>
                              <td
                                data-label={t.table.branch}
                                className="font-mono text-xs whitespace-nowrap"
                              >
                                {bal.branchCode}
                              </td>
                              <td
                                data-label={t.table.sku}
                                className="font-mono text-xs font-semibold whitespace-nowrap"
                              >
                                {bal.sku}
                              </td>
                              <td
                                data-label={t.table.name}
                                data-stack-primary
                                className="min-w-[210px] [overflow-wrap:break-word]"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-[var(--text-primary)]">
                                    {bilingual.primary}
                                  </p>
                                  {bilingual.secondary ? (
                                    <p className="truncate font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                                      {bilingual.secondary}
                                    </p>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label="On Hand" className="text-end whitespace-nowrap">
                                <div className="flex flex-wrap items-center justify-end gap-2 font-mono text-xs whitespace-nowrap tabular-nums">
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
                                data-label="Reorder"
                                className="text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                <QuantityDisplay
                                  value={bal.reorderLevel}
                                  scale={quantityScale}
                                  unitCode={bal.baseUnitCode}
                                />
                              </td>
                              <td
                                data-label="WAC Cost"
                                className="text-end font-mono text-xs whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyDisplay(bal.averageCost, currencyScale, currency)}
                              </td>
                              <td
                                data-label="Stock Value"
                                className="text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                {formatMoneyDisplay(rowValue, currencyScale, currency)}
                              </td>
                              <td
                                data-label={t.table.actions}
                                className="whitespace-nowrap text-end"
                              >
                                <div className="inline-flex items-center justify-end gap-1.5">
                                  <Button
                                    type="button"
                                    variant="ghost"
                                    size="sm"
                                    onClick={() => {
                                      setBranchFilter(bal.branchId);
                                      setLedgerProductFilter({ id: bal.productId, label: bal.sku });
                                      setMovementsPage(1);
                                      setActiveTab("movements");
                                    }}
                                  >
                                    Ledger
                                  </Button>
                                  {canAdjust ? (
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="sm"
                                      onClick={() =>
                                        openRowAdjustmentDrawer(bal.branchId, bal.productId)
                                      }
                                    >
                                      Adjust
                                    </Button>
                                  ) : null}
                                </div>
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {balancesMeta && balancesMeta.totalPages > 1 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        Page {balancesMeta.page} of {balancesMeta.totalPages} (
                        {balancesMeta.totalItems} SKUs)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!balancesMeta.hasPreviousPage}
                          onClick={() => setBalancesPage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!balancesMeta.hasNextPage}
                          onClick={() => setBalancesPage((p) => p + 1)}
                        >
                          Next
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
                Recent Stock Movements Ledger
              </h2>
              {movementsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={6} columns={8} label={t.actions.loading} />
                </div>
              ) : movements.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t.common.noData} />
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
                          <th className="min-w-[155px]">{t.table.date}</th>
                          <th className="min-w-[85px]">{t.table.branch}</th>
                          <th className="min-w-[200px]">{t.table.name}</th>
                          <th className="min-w-[125px]">Type</th>
                          <th className="min-w-[100px]">Delta</th>
                          <th className="min-w-[115px]">Balance After</th>
                          <th className="min-w-[110px]">Unit Cost</th>
                          <th className="min-w-[120px]">Reference</th>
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
                            <tr key={mov.id}>
                              <td
                                data-label={t.table.date}
                                className="text-xs whitespace-nowrap text-[var(--text-secondary)]"
                              >
                                {new Date(mov.createdAt).toLocaleString()}
                              </td>
                              <td
                                data-label={t.table.branch}
                                className="font-mono text-xs whitespace-nowrap"
                              >
                                {mov.branchCode}
                              </td>
                              <td
                                data-label={t.table.name}
                                data-stack-primary
                                className="min-w-[170px] [overflow-wrap:break-word]"
                              >
                                <div className="min-w-0">
                                  <p className="font-medium text-[var(--text-primary)]">
                                    <span className="font-mono text-xs">{mov.sku}</span> —{" "}
                                    {bilingual.primary}
                                  </p>
                                  {bilingual.secondary ? (
                                    <p className="truncate font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                                      {bilingual.secondary}
                                    </p>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label="Type">
                                <StatusBadge
                                  status={mov.movementType}
                                  label={localizeStatus(mov.movementType)}
                                />
                              </td>
                              <td
                                data-label="Delta"
                                className={
                                  deltaSign > 0
                                    ? "font-mono text-xs font-semibold whitespace-nowrap text-[var(--status-success-fg)] tabular-nums"
                                    : deltaSign < 0
                                      ? "font-mono text-xs font-semibold whitespace-nowrap text-[var(--status-danger-fg)] tabular-nums"
                                      : "font-mono text-xs whitespace-nowrap tabular-nums"
                                }
                              >
                                <QuantityDisplay
                                  value={mov.quantityDelta}
                                  scale={quantityScale}
                                  showPositiveSign
                                />
                              </td>
                              <td
                                data-label="Balance After"
                                className="font-mono text-xs whitespace-nowrap tabular-nums"
                              >
                                <QuantityDisplay value={mov.balanceAfter} scale={quantityScale} />
                              </td>
                              <td
                                data-label="Unit Cost"
                                className="font-mono text-xs whitespace-nowrap tabular-nums"
                              >
                                {formatMoneyDisplay(mov.unitCost, currencyScale, currency)}
                              </td>
                              <td
                                data-label="Reference"
                                className="font-mono text-[11px] whitespace-nowrap text-[var(--text-muted)]"
                              >
                                {mov.referenceType}
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {movementsMeta && movementsMeta.totalPages > 1 ? (
                    <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                      <span className="tabular-nums">
                        Page {movementsMeta.page} of {movementsMeta.totalPages} (
                        {movementsMeta.totalItems} movements)
                      </span>
                      <div className="flex items-center gap-1.5">
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!movementsMeta.hasPreviousPage}
                          onClick={() => setMovementsPage((p) => Math.max(1, p - 1))}
                        >
                          Previous
                        </Button>
                        <Button
                          type="button"
                          variant="outline"
                          size="sm"
                          disabled={!movementsMeta.hasNextPage}
                          onClick={() => setMovementsPage((p) => p + 1)}
                        >
                          Next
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
        title="Post Stock Adjustment"
        description="Record opening stock (required unit cost), count corrections, or damage deductions in any converted packaging unit."
        testId="inventory-adjust-drawer"
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-between gap-2">
            <span className="text-xs text-[var(--text-muted)]">
              {canApproveAdjust
                ? "Positive additions require a unit cost; movement writes are atomic."
                : t.inventoryOps.submitForApprovalNote}
            </span>
            <div className="flex items-center gap-2">
              <Button type="button" variant="ghost" onClick={() => setAdjustDrawerOpen(false)}>
                {t.common.cancel}
              </Button>
              <Button
                type="submit"
                form="inventory-adjust-form"
                disabled={adjustMutation.isPending}
              >
                {adjustMutation.isPending
                  ? "Posting..."
                  : canApproveAdjust
                    ? "Submit Adjustment"
                    : "Submit for Approval"}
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
          <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 sm:col-span-2">
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Current On Hand</p>
              <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {selectedBalance ? (
                  <QuantityDisplay
                    value={selectedBalance.quantityOnHand}
                    scale={quantityScale}
                    unitCode={selectedBalance.baseUnitCode}
                  />
                ) : (
                  "0.00 (no ledger row yet)"
                )}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">Current WAC</p>
              <p className="font-mono text-sm font-medium text-[var(--text-secondary)] tabular-nums">
                {selectedBalance
                  ? formatMoneyDisplay(selectedBalance.averageCost, currencyScale, currency)
                  : "—"}
              </p>
            </div>
            <div className="space-y-0.5">
              <p className="text-[11px] font-medium text-[var(--text-muted)]">
                Base Delta / Projected
              </p>
              <div className="font-mono text-sm font-semibold text-[var(--accent-interactive)] tabular-nums">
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
                  "Enter delta"
                )}
              </div>
            </div>
          </div>

          {showBranchSelector ? (
            <div className="space-y-1.5">
              <Label htmlFor="adj-branch">Branch</Label>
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
            <Label htmlFor="adj-product">Product</Label>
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
            <Label htmlFor="adj-unit">Measurement Unit</Label>
            <Select
              id="adj-unit"
              value={adjUnitId}
              onChange={(event) => setAdjUnitId(event.target.value)}
            >
              <option value="">
                {selectedProductDetailQuery.data
                  ? `${selectedProductDetailQuery.data.baseUnitCode} (Base)`
                  : "Base unit"}
              </option>
              {(selectedProductDetailQuery.data?.unitConversions ?? []).map((conv) => (
                <option key={conv.unitId} value={conv.unitId}>
                  {conv.unitCode} (× {formatConversionFactorDisplay(conv.factorToBase)})
                </option>
              ))}
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-reason">Reason</Label>
            <Select
              id="adj-reason"
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value as AdjustmentReason)}
            >
              <option value="OPENING">Opening Stock</option>
              <option value="COUNT_CORRECTION">Count Correction</option>
              <option value="DAMAGE">Damage Deduction</option>
              <option value="SHRINKAGE">Shrinkage</option>
            </Select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-qty">Quantity delta</Label>
            <Input
              id="adj-qty"
              value={quantityDelta}
              onChange={(event) => setQuantityDelta(event.target.value)}
              placeholder="e.g., 5 or -2"
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-cost">Unit cost in selected unit ({currency})</Label>
            <Input
              id="adj-cost"
              value={unitCost}
              onChange={(event) => setUnitCost(event.target.value)}
              placeholder="Required for positive increase"
              className="font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="adj-notes">Notes (optional)</Label>
            <Input
              id="adj-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Initial physical shelf audit"
            />
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
