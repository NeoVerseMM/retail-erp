"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { ArrowUpDown, Sliders } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
} from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type AdjustmentReason = "OPENING" | "COUNT_CORRECTION" | "DAMAGE" | "SHRINKAGE";

export default function AdminInventoryPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, localizeStatus, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;
  const quantityScale = useTenantQuantityScale();

  const [branchFilter, setBranchFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);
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

  const effectiveAdjBranchId = adjBranchId || branchesQuery.data?.[0]?.id || "";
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

  const inventoryQuery = useQuery({
    queryKey: ["inventory-balances", branchFilter, searchTerm, lowStockOnly],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/inventory", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            lowStockOnly,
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
    queryKey: ["inventory-movements", branchFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/inventory/movements", {
        params: {
          query: {
            page: 1,
            limit: 25,
            sortOrder: "desc",
            ...(branchFilter ? { branchId: branchFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load inventory movements."));
      }
      return data;
    },
  });

  const adjustMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments", {
        params: {
          header: {
            "Idempotency-Key": crypto.randomUUID(),
          },
        },
        body: {
          branchId: effectiveAdjBranchId,
          productId: effectiveAdjProductId,
          ...(adjUnitId ? { unitId: adjUnitId } : {}),
          reasonCode,
          quantityDelta: quantityDelta.trim(),
          ...(unitCost.trim() ? { unitCost: unitCost.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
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
      const message = `Recorded ${created.adjustmentNumber} (${formatQuantityDisplay(created.quantityDelta, quantityScale)} ${created.sku}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Adjustment failed.");
    },
  });

  function handleAdjustmentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    adjustMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="inventory.read" />;
  }

  const balances = inventoryQuery.data?.data ?? [];
  const movements = movementsQuery.data?.data ?? [];

  return (
    <div className="space-y-5">
      <PageHeader
        eyebrow={t.domains.supplyChain}
        title={t.pages.inventory.title}
        subtitle={t.pages.inventory.subtitle}
        actions={
          canAdjust ? (
            <Button
              type="button"
              size="sm"
              data-testid="inventory-adjust-stock-button"
              onClick={() => setAdjustDrawerOpen(true)}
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

      <FilterToolbar
        searchValue={searchTerm}
        onSearchChange={setSearchTerm}
        searchInputId="inv-search"
        searchLabel="Search SKU or product"
        searchPlaceholder="Filter balances by SKU or product name..."
        summaryText={`${inventoryQuery.data?.meta.totalItems ?? balances.length} SKUs`}
        filters={
          <div className="flex flex-wrap items-center gap-2.5">
            <Label htmlFor="inv-branch-filter" className="sr-only">
              Branch
            </Label>
            <select
              id="inv-branch-filter"
              aria-label="Branch"
              className={`${SELECT_FIELD_CLASSNAME} w-44`}
              value={branchFilter}
              onChange={(event) => setBranchFilter(event.target.value)}
            >
              <option value="">{t.common.allBranches}</option>
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </select>

            <label className="flex cursor-pointer items-center gap-2 rounded-md border border-slate-200 bg-slate-50 px-3 py-1.5 text-xs font-medium text-slate-700 dark:border-slate-700 dark:bg-slate-800 dark:text-slate-200">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(event) => setLowStockOnly(event.target.checked)}
              />
              <span>Low stock only</span>
            </label>
          </div>
        }
      />

      <Card>
        <CardHeader>
          <CardTitle id="stock-balances-heading" className="text-base">
            Stock Balances
          </CardTitle>
          <CardDescription>
            Showing {balances.length} of {inventoryQuery.data?.meta.totalItems ?? 0} branch SKU
            records.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {inventoryQuery.isLoading ? (
            <TableSkeleton rows={6} columns={6} label={t.actions.loading} />
          ) : balances.length === 0 ? (
            <EmptyState
              title={t.emptyStates.noRecords}
              description={t.emptyStates.tryDifferentFilter}
              actionLabel={canAdjust ? t.actions.adjustStock : undefined}
              onAction={canAdjust ? () => setAdjustDrawerOpen(true) : undefined}
            />
          ) : (
            <ResponsiveTableWrapper headingId="stock-balances-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.branch}</th>
                    <th>{t.table.sku}</th>
                    <th>{t.table.name}</th>
                    <th>On Hand</th>
                    <th>Reorder</th>
                    <th>WAC Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {balances.map((bal) => (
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
                      <td data-label={t.table.name}>{bal.productName}</td>
                      <td data-label="On Hand" className="whitespace-nowrap">
                        <div className="flex flex-wrap items-center gap-2 font-mono text-xs whitespace-nowrap tabular-nums">
                          <span>
                            {formatQuantityDisplay(
                              bal.quantityOnHand,
                              quantityScale,
                              bal.baseUnitCode,
                            )}
                          </span>
                          {bal.isLowStock ? (
                            <StatusBadge status="LOW_STOCK" label={localizeStatus("LOW_STOCK")} />
                          ) : null}
                        </div>
                      </td>
                      <td
                        data-label="Reorder"
                        className="font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {formatQuantityDisplay(bal.reorderLevel, quantityScale, bal.baseUnitCode)}
                      </td>
                      <td
                        data-label="WAC Cost"
                        className="font-mono whitespace-nowrap tabular-nums"
                      >
                        {formatMoneyDisplay(bal.averageCost, currencyScale, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          )}
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle id="stock-movements-heading" className="flex items-center gap-2 text-base">
            <ArrowUpDown className="size-4 text-sky-700 dark:text-sky-400" aria-hidden="true" />
            <span>Recent Stock Movements Ledger</span>
          </CardTitle>
          <CardDescription>
            Immutable inventory ledger entries ordered newest first.
          </CardDescription>
        </CardHeader>
        <CardContent>
          {movementsQuery.isLoading ? (
            <TableSkeleton rows={5} columns={7} label={t.actions.loading} />
          ) : movements.length === 0 ? (
            <EmptyState title={t.common.noData} />
          ) : (
            <ResponsiveTableWrapper headingId="stock-movements-heading" mode="scroll">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t.table.date}</th>
                    <th>{t.table.branch}</th>
                    <th>{t.table.name}</th>
                    <th>Type</th>
                    <th>Delta</th>
                    <th>Balance After</th>
                    <th>Unit Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {movements.map((mov) => (
                    <tr key={mov.id}>
                      <td
                        data-label={t.table.date}
                        className="text-xs text-slate-600 dark:text-slate-300"
                      >
                        {new Date(mov.createdAt).toLocaleString()}
                      </td>
                      <td
                        data-label={t.table.branch}
                        className="font-mono text-xs whitespace-nowrap"
                      >
                        {mov.branchCode}
                      </td>
                      <td data-label={t.table.name}>
                        <span className="font-mono text-xs whitespace-nowrap">{mov.sku}</span> —{" "}
                        {mov.productName}
                      </td>
                      <td data-label="Type">
                        <StatusBadge
                          status={mov.movementType}
                          label={localizeStatus(mov.movementType)}
                        />
                      </td>
                      <td
                        data-label="Delta"
                        className="font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {formatQuantityDisplay(mov.quantityDelta, quantityScale)}
                      </td>
                      <td
                        data-label="Balance After"
                        className="font-mono text-xs whitespace-nowrap tabular-nums"
                      >
                        {formatQuantityDisplay(mov.balanceAfter, quantityScale)}
                      </td>
                      <td
                        data-label="Unit Cost"
                        className="font-mono whitespace-nowrap tabular-nums"
                      >
                        {formatMoneyDisplay(mov.unitCost, currencyScale, currency)}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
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
      >
        <form onSubmit={handleAdjustmentSubmit} className="grid gap-4 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="adj-branch">Branch</Label>
            <select
              id="adj-branch"
              className={SELECT_FIELD_CLASSNAME}
              value={effectiveAdjBranchId}
              onChange={(event) => setAdjBranchId(event.target.value)}
              required
            >
              {(branchesQuery.data ?? []).map((branch) => (
                <option key={branch.id} value={branch.id}>
                  {branch.code} — {branch.name}
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-product">Product</Label>
            <select
              id="adj-product"
              className={SELECT_FIELD_CLASSNAME}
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
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-unit">Measurement Unit</Label>
            <select
              id="adj-unit"
              className={SELECT_FIELD_CLASSNAME}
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
                  {conv.unitCode} (× {formatQuantityDisplay(conv.factorToBase, quantityScale)})
                </option>
              ))}
            </select>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="adj-reason">Reason</Label>
            <select
              id="adj-reason"
              className={SELECT_FIELD_CLASSNAME}
              value={reasonCode}
              onChange={(event) => setReasonCode(event.target.value as AdjustmentReason)}
            >
              <option value="OPENING">Opening Stock</option>
              <option value="COUNT_CORRECTION">Count Correction</option>
              <option value="DAMAGE">Damage Deduction</option>
              <option value="SHRINKAGE">Shrinkage</option>
            </select>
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

          <div className="flex justify-end gap-2 pt-2 sm:col-span-2">
            <Button type="button" variant="ghost" onClick={() => setAdjustDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button type="submit" disabled={adjustMutation.isPending}>
              {adjustMutation.isPending ? "Posting..." : "Submit Adjustment"}
            </Button>
          </div>
        </form>
      </SlideOverDrawer>
    </div>
  );
}
