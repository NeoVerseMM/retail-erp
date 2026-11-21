"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import {
  PermissionDeniedAlert,
  ResponsiveTableWrapper,
  SELECT_FIELD_CLASSNAME,
  formatMoneyDisplay,
} from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useI18n } from "@/i18n/i18n-provider";
import { useAuth } from "@/providers/auth-provider";

type AdjustmentReason = "OPENING" | "COUNT_CORRECTION" | "DAMAGE" | "SHRINKAGE";

export default function AdminInventoryPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [branchFilter, setBranchFilter] = useState("");
  const [searchTerm, setSearchTerm] = useState("");
  const [lowStockOnly, setLowStockOnly] = useState(false);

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
      setFeedbackError(null);
      setFeedbackSuccess(
        `Recorded ${created.adjustmentNumber} (${created.quantityDelta} ${created.sku}).`,
      );
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to submit stock adjustment.");
    },
  });

  function handleAdjustSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveAdjBranchId || !effectiveAdjProductId || !quantityDelta.trim()) {
      setFeedbackError("Branch, product, and quantity delta are required.");
      return;
    }
    adjustMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="inventory.read" />;
  }

  return (
    <div className="space-y-6">
      <div>
        <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
          {t.pages.inventory.title}
        </h1>
        <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
          {t.pages.inventory.subtitle}
        </p>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Inventory operation failed</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Stock updated</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {canAdjust ? (
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Record Stock Adjustment / Opening Balance</CardTitle>
            <CardDescription>
              Inbound quantities require unit cost to maintain exact Weighted Average Cost (OBD-04).
            </CardDescription>
          </CardHeader>
          <CardContent>
            <form onSubmit={handleAdjustSubmit} className="grid gap-4 md:grid-cols-3">
              <div className="space-y-1.5">
                <Label htmlFor="adj-branch">Branch</Label>
                <select
                  id="adj-branch"
                  className={SELECT_FIELD_CLASSNAME}
                  value={effectiveAdjBranchId}
                  onChange={(e) => setAdjBranchId(e.target.value)}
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
                  onChange={(e) => {
                    setAdjProductId(e.target.value);
                    setAdjUnitId("");
                  }}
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
                  onChange={(e) => setAdjUnitId(e.target.value)}
                >
                  <option value="">
                    {selectedProductDetailQuery.data
                      ? `${selectedProductDetailQuery.data.baseUnitCode} (Base)`
                      : "Base unit"}
                  </option>
                  {(selectedProductDetailQuery.data?.unitConversions ?? []).map((conv) => (
                    <option key={conv.unitId} value={conv.unitId}>
                      {conv.unitCode} (× {conv.factorToBase})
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
                  onChange={(e) => setReasonCode(e.target.value as AdjustmentReason)}
                >
                  <option value="OPENING">Opening Stock</option>
                  <option value="COUNT_CORRECTION">Count Correction</option>
                  <option value="DAMAGE">Damage</option>
                  <option value="SHRINKAGE">Shrinkage</option>
                </select>
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adj-qty">Quantity delta</Label>
                <Input
                  id="adj-qty"
                  type="text"
                  inputMode="decimal"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="90 or -2"
                  value={quantityDelta}
                  onChange={(e) => setQuantityDelta(e.target.value)}
                />
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="adj-cost">Unit cost in selected unit ({currency})</Label>
                <Input
                  id="adj-cost"
                  type="text"
                  inputMode="decimal"
                  autoCorrect="off"
                  spellCheck={false}
                  placeholder="500 (required for inbound)"
                  value={unitCost}
                  onChange={(e) => setUnitCost(e.target.value)}
                />
              </div>
              <div className="space-y-1.5 md:col-span-2">
                <Label htmlFor="adj-notes">Notes (optional)</Label>
                <Input
                  id="adj-notes"
                  placeholder="Initial shelf inventory count"
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </div>
              <div className="flex items-end">
                <Button type="submit" disabled={adjustMutation.isPending}>
                  {adjustMutation.isPending ? "Recording..." : "Submit Adjustment"}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      ) : null}

      <Card>
        <CardHeader>
          <CardTitle id="inventory-balances-heading" className="text-base">
            Branch Stock Balances
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <search className="grid gap-3 sm:grid-cols-3 sm:items-end">
            <div className="space-y-1">
              <Label htmlFor="inv-search">Search SKU or product</Label>
              <Input
                id="inv-search"
                type="search"
                autoCorrect="off"
                autoCapitalize="none"
                spellCheck={false}
                placeholder="Search SKU, barcode, name..."
                value={searchTerm}
                onChange={(e) => setSearchTerm(e.target.value)}
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor="inv-branch-filter">Branch</Label>
              <select
                id="inv-branch-filter"
                className={SELECT_FIELD_CLASSNAME}
                value={branchFilter}
                onChange={(e) => setBranchFilter(e.target.value)}
              >
                <option value="">All accessible branches</option>
                {(branchesQuery.data ?? []).map((branch) => (
                  <option key={branch.id} value={branch.id}>
                    {branch.code} — {branch.name}
                  </option>
                ))}
              </select>
            </div>
            <label className="flex items-center gap-2 text-sm text-slate-700">
              <input
                type="checkbox"
                checked={lowStockOnly}
                onChange={(e) => setLowStockOnly(e.target.checked)}
              />
              Low-stock alerts only
            </label>
          </search>

          {inventoryQuery.isLoading ? (
            <p className="text-sm text-slate-600">Loading stock balances...</p>
          ) : (
            <ResponsiveTableWrapper headingId="inventory-balances-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Branch</th>
                    <th scope="col">SKU</th>
                    <th scope="col">Product</th>
                    <th scope="col">On Hand</th>
                    <th scope="col">Reorder</th>
                    <th scope="col">WAC Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {inventoryQuery.data?.data.map((bal) => (
                    <tr key={bal.id}>
                      <td data-label="Branch">{bal.branchCode}</td>
                      <td data-label="SKU" className="font-mono text-xs font-semibold">
                        {bal.sku}
                      </td>
                      <td data-label="Product">{bal.productName}</td>
                      <td data-label="On Hand">
                        {bal.quantityOnHand} {bal.baseUnitCode}
                        {bal.isLowStock ? (
                          <span className="ml-2 rounded bg-amber-100 px-1.5 py-0.5 text-xs font-medium text-amber-800">
                            Low
                          </span>
                        ) : null}
                      </td>
                      <td data-label="Reorder">
                        {bal.reorderLevel} {bal.baseUnitCode}
                      </td>
                      <td data-label="WAC Cost">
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
          <CardTitle id="inventory-movements-heading" className="text-base">
            Immutable Stock Movement Ledger
          </CardTitle>
        </CardHeader>
        <CardContent>
          {movementsQuery.isLoading ? (
            <p className="text-sm text-slate-600">Loading movements...</p>
          ) : (
            <ResponsiveTableWrapper headingId="inventory-movements-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Timestamp</th>
                    <th scope="col">Branch</th>
                    <th scope="col">Product</th>
                    <th scope="col">Type</th>
                    <th scope="col">Delta</th>
                    <th scope="col">Balance After</th>
                    <th scope="col">Unit Cost</th>
                  </tr>
                </thead>
                <tbody>
                  {movementsQuery.data?.data.map((mov) => (
                    <tr key={mov.id}>
                      <td data-label="Timestamp" className="text-xs text-slate-600">
                        {new Date(mov.createdAt).toLocaleString()}
                      </td>
                      <td data-label="Branch">{mov.branchCode}</td>
                      <td data-label="Product">
                        {mov.sku} — {mov.productName}
                      </td>
                      <td data-label="Type">{mov.movementType}</td>
                      <td data-label="Delta" className="font-mono text-xs">
                        {mov.quantityDelta}
                      </td>
                      <td data-label="Balance After" className="font-mono text-xs">
                        {mov.balanceAfter}
                      </td>
                      <td data-label="Unit Cost">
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
    </div>
  );
}
