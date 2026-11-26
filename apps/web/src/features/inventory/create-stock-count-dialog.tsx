"use client";

import type { components } from "@retail-erp/api-client";
import { generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useToast } from "@/providers/toast-provider";

type BranchRow = components["schemas"]["BranchItemDto"];
type StockCountType = "CYCLE" | "CATEGORY" | "SPOT" | "FULL";

export interface CreateStockCountDialogProps {
  readonly open: boolean;
  readonly onClose: () => void;
  readonly branches: readonly BranchRow[];
  readonly defaultBranchId: string;
  readonly preselectedProductIds?: readonly string[];
  readonly defaultCountType?: StockCountType;
  readonly onCreated: (stockCountId: string) => void;
}

export function CreateStockCountDialog({
  open,
  onClose,
  branches,
  defaultBranchId,
  preselectedProductIds = [],
  defaultCountType = "CYCLE",
  onCreated,
}: CreateStockCountDialogProps) {
  const queryClient = useQueryClient();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const [branchId, setBranchId] = useState(defaultBranchId);
  const [countType, setCountType] = useState<StockCountType>(defaultCountType);
  const [isBlind, setIsBlind] = useState(true);
  const [cycleLimit, setCycleLimit] = useState("50");
  const [categoryId, setCategoryId] = useState("");
  const [spotProductIds, setSpotProductIds] = useState<readonly string[]>(preselectedProductIds);
  const [productSearch, setProductSearch] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);

  const effectiveBranchId = branchId || defaultBranchId || branches[0]?.id || "";
  const effectiveSelectedProducts =
    spotProductIds.length > 0 ? spotProductIds : preselectedProductIds;

  const categoriesQuery = useQuery({
    queryKey: ["stock-count-categories"],
    enabled: open && countType === "CATEGORY",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load categories."));
      }
      return data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["stock-count-products-picker", productSearch],
    enabled: open && countType === "SPOT",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            ...(productSearch.trim() ? { search: productSearch.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to search products."));
      }
      return data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsedLimit = Number.parseInt(cycleLimit, 10);
      if (countType === "CATEGORY" && !categoryId) {
        throw new Error("Select a category for this category count.");
      }
      if (countType === "SPOT" && effectiveSelectedProducts.length === 0) {
        throw new Error("Select at least one SKU for a spot count.");
      }

      const { data, error } = await apiClient.POST("/api/v1/stock-counts", {
        params: {
          header: { "Idempotency-Key": generateSafeUuid() },
        },
        body: {
          branchId: effectiveBranchId,
          countType,
          isBlind,
          ...(countType === "CATEGORY" ? { categoryId } : {}),
          ...(countType === "SPOT" ? { productIds: [...effectiveSelectedProducts] } : {}),
          ...(countType === "CYCLE" && effectiveSelectedProducts.length > 0
            ? { productIds: [...effectiveSelectedProducts] }
            : {}),
          cycleLimit: Number.isFinite(parsedLimit) && parsedLimit > 0 ? parsedLimit : 50,
          ...(title.trim() ? { title: title.trim() } : {}),
          ...(notes.trim() ? { notes: notes.trim() } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to create stock count session."));
      }
      return data;
    },
    onSuccess: (created) => {
      setErrorMessage(null);
      pushToast({
        title: `Started ${created.countNumber} (${created.totalLines} SKUs)`,
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["stock-counts"] });
      onCreated(created.id);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(err instanceof Error ? err.message : "Could not create stock count.");
    },
  });

  const spotSet = useMemo(() => new Set(effectiveSelectedProducts), [effectiveSelectedProducts]);

  function toggleSpotProduct(productId: string): void {
    setSpotProductIds((prev) => {
      const base = prev.length > 0 ? prev : preselectedProductIds;
      return base.includes(productId)
        ? base.filter((id) => id !== productId)
        : [...base, productId];
    });
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setErrorMessage(null);
    createMutation.mutate();
  }

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t.inventoryOps.startStockCount}
      description="Create a physical shelf count session across prioritized cycle SKUs, a product category, selected spot items, or all shop items."
      maxWidthClassName="max-w-xl"
      testId="create-stock-count-dialog"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {errorMessage ? (
          <Alert variant="destructive">
            <AlertTitle>Unable to start count</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="sc-branch">Branch</Label>
              <Select
                id="sc-branch"
                value={effectiveBranchId}
                onChange={(event) => setBranchId(event.target.value)}
              >
                {branches.map((b) => (
                  <option key={b.id} value={b.id}>
                    {b.code} — {b.name}
                  </option>
                ))}
              </Select>
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="sc-type">Count Method</Label>
            <Select
              id="sc-type"
              value={countType}
              onChange={(event) => setCountType(event.target.value as StockCountType)}
            >
              <option value="CYCLE">Cycle Count (Priority SKUs)</option>
              <option value="CATEGORY">Category Count</option>
              <option value="SPOT">Spot Check (Selected SKUs)</option>
              <option value="FULL">Full Shop Count (All Active SKUs)</option>
            </Select>
          </div>

          {countType === "CYCLE" && effectiveSelectedProducts.length === 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="sc-cycle-limit">Top Priority SKU Count</Label>
              <Input
                id="sc-cycle-limit"
                type="number"
                min={1}
                max={500}
                value={cycleLimit}
                onChange={(event) => setCycleLimit(event.target.value)}
              />
            </div>
          ) : null}

          {countType === "CATEGORY" ? (
            <div className="space-y-1.5">
              <Label htmlFor="sc-category">Category</Label>
              <Select
                id="sc-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                required
              >
                <option value="">Select category...</option>
                {(categoriesQuery.data ?? [])
                  .filter((c) => c.isActive)
                  .map((cat) => (
                    <option key={cat.id} value={cat.id}>
                      {formatBilingualName(cat.name, cat.nameSecondary).combined}
                    </option>
                  ))}
              </Select>
            </div>
          ) : null}
        </div>

        {countType === "CYCLE" && effectiveSelectedProducts.length > 0 ? (
          <p className="rounded-[var(--radius-md)] bg-[var(--bg-subtle)] px-3 py-2 text-xs text-[var(--text-secondary)]">
            Using {effectiveSelectedProducts.length} selected priority SKU(s) for this cycle count.
          </p>
        ) : null}

        {countType === "SPOT" ? (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
            <div className="flex items-center justify-between gap-2">
              <Label htmlFor="sc-spot-search">Select SKUs ({spotSet.size} selected)</Label>
              <Input
                id="sc-spot-search"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                placeholder="Search SKU or name..."
                className="w-56"
              />
            </div>
            <div className="max-h-44 space-y-1 overflow-y-auto pr-1">
              {(productsQuery.data ?? []).map((p) => (
                <label
                  key={p.id}
                  className="flex cursor-pointer items-center gap-2 rounded px-2 py-1 text-xs hover:bg-[var(--bg-subtle)]"
                >
                  <input
                    type="checkbox"
                    checked={spotSet.has(p.id)}
                    onChange={() => toggleSpotProduct(p.id)}
                    className="h-4 w-4 rounded border-[var(--border-subtle)] accent-[var(--accent-interactive)]"
                  />
                  <span className="font-mono">{p.sku}</span>
                  <span className="truncate text-[var(--text-primary)]">{p.name}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5">
          <input
            type="checkbox"
            checked={isBlind}
            onChange={(event) => setIsBlind(event.target.checked)}
            className="mt-0.5 h-4 w-4 rounded border-[var(--border-subtle)] accent-[var(--accent-interactive)]"
          />
          <div>
            <p className="text-xs font-semibold text-[var(--text-primary)]">
              Enable Blind Counting (Recommended)
            </p>
            <p className="text-[11px] text-[var(--text-secondary)]">
              Hides expected system stock from staff while counting so shelf quantities are
              genuinely audited.
            </p>
          </div>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sc-title">Title (optional)</Label>
            <Input
              id="sc-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder="e.g., Weekly Wire Shelf Audit"
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-notes">Notes (optional)</Label>
            <Input
              id="sc-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder="Counter shelf A-D"
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t.common.cancel}
          </Button>
          <Button
            type="submit"
            data-testid="confirm-create-stock-count"
            disabled={createMutation.isPending}
          >
            {createMutation.isPending ? "Starting..." : t.inventoryOps.startStockCount}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
