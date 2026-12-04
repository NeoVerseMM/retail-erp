"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { useMemo, useState, type FormEvent } from "react";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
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
  const [spotSelectionTouched, setSpotSelectionTouched] = useState(false);
  const [productSearch, setProductSearch] = useState("");
  const [title, setTitle] = useState("");
  const [notes, setNotes] = useState("");
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const effectiveBranchId = branchId || defaultBranchId || branches[0]?.id || "";
  const effectiveSelectedProducts = spotSelectionTouched ? spotProductIds : preselectedProductIds;

  function handleCloseDialog(): void {
    setSpotSelectionTouched(false);
    setSpotProductIds(preselectedProductIds);
    setErrorMessage(null);
    onClose();
  }

  const categoriesQuery = useQuery({
    queryKey: ["stock-count-categories"],
    enabled: open && countType === "CATEGORY",
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCategories")));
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
        throw new Error(
          extractApiErrorMessage(error, t("inventory.createCountDialog.searchProductsError")),
        );
      }
      return data.data;
    },
  });

  const createMutation = useMutation({
    mutationFn: async () => {
      const parsedLimit = Number.parseInt(cycleLimit, 10);
      if (countType === "CATEGORY" && !categoryId) {
        throw new Error(t("inventory.createCountDialog.selectCategoryError"));
      }
      if (countType === "SPOT" && effectiveSelectedProducts.length === 0) {
        throw new Error(t("inventory.createCountDialog.selectSpotSkuError"));
      }

      const body = {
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
      };
      const { data, error } = await apiClient.POST("/api/v1/stock-counts", {
        params: {
          header: { "Idempotency-Key": idempotency.getKey("create-stock-count", body) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(
          extractApiErrorMessage(error, t("inventory.createCountDialog.createError")),
        );
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("create-stock-count");
      setSpotSelectionTouched(false);
      setSpotProductIds(preselectedProductIds);
      setErrorMessage(null);
      pushToast({
        title: t("inventory.createCountDialog.startedToast", {
          countNumber: created.countNumber,
          totalLines: created.totalLines,
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["stock-counts"] });
      onCreated(created.id);
      onClose();
    },
    onError: (err) => {
      setErrorMessage(
        err instanceof Error ? err.message : t("inventory.createCountDialog.createErrorFallback"),
      );
    },
  });

  const spotSet = useMemo(() => new Set(effectiveSelectedProducts), [effectiveSelectedProducts]);

  function toggleSpotProduct(productId: string): void {
    setSpotSelectionTouched(true);
    setSpotProductIds((prev) => {
      const base = spotSelectionTouched ? prev : preselectedProductIds;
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
      onClose={handleCloseDialog}
      title={t("inventoryOps.startStockCount")}
      description={t("inventory.createCountDialog.description")}
      maxWidthClassName="max-w-xl"
      testId="create-stock-count-dialog"
    >
      <form onSubmit={handleSubmit} className="space-y-3.5">
        {errorMessage ? (
          <Alert variant="destructive">
            <AlertTitle>{t("inventory.createCountDialog.errorTitle")}</AlertTitle>
            <AlertDescription>{errorMessage}</AlertDescription>
          </Alert>
        ) : null}

        <div className="grid gap-3 sm:grid-cols-2">
          {branches.length > 1 ? (
            <div className="space-y-1.5">
              <Label htmlFor="sc-branch">{t("table.branch")}</Label>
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
            <Label htmlFor="sc-type">{t("inventory.createCountDialog.countMethodLabel")}</Label>
            <Select
              id="sc-type"
              value={countType}
              onChange={(event) => setCountType(event.target.value as StockCountType)}
            >
              <option value="CYCLE">{t("inventory.createCountDialog.methods.cycle")}</option>
              <option value="CATEGORY">{t("status.CATEGORY")}</option>
              <option value="SPOT">{t("inventory.createCountDialog.methods.spot")}</option>
              <option value="FULL">{t("inventory.createCountDialog.methods.full")}</option>
            </Select>
          </div>

          {countType === "CYCLE" && effectiveSelectedProducts.length === 0 ? (
            <div className="space-y-1.5">
              <Label htmlFor="sc-cycle-limit">
                {t("inventory.createCountDialog.cycleLimitLabel")}
              </Label>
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
              <Label htmlFor="sc-category">{t("table.category")}</Label>
              <Select
                id="sc-category"
                value={categoryId}
                onChange={(event) => setCategoryId(event.target.value)}
                required
              >
                <option value="">{t("inventory.createCountDialog.selectCategoryOption")}</option>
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
          <p className="erp-type-helper-text rounded-[var(--radius-md)] bg-[var(--bg-surface-muted)] px-3 py-2 text-[var(--text-secondary)]">
            {t("inventory.createCountDialog.usingSelectedSkus", {
              count: effectiveSelectedProducts.length,
            })}
          </p>
        ) : null}

        {countType === "SPOT" ? (
          <div className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] p-3">
            <div className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
              <Label htmlFor="sc-spot-search">
                {t("inventory.createCountDialog.selectSkusLabel", { count: spotSet.size })}
              </Label>
              <Input
                id="sc-spot-search"
                value={productSearch}
                onChange={(event) => setProductSearch(event.target.value)}
                placeholder={t("inventory.createCountDialog.searchSkusPlaceholder")}
                className="w-full sm:w-56"
              />
            </div>
            <div className="max-h-44 space-y-1 overflow-y-auto pe-1">
              {(productsQuery.data ?? []).map((p) => (
                <label
                  key={p.id}
                  className="erp-type-table-cell flex cursor-pointer items-center gap-2 rounded-[var(--radius-sm)] px-2 py-1 hover:bg-[var(--bg-surface-muted)]"
                >
                  <Checkbox checked={spotSet.has(p.id)} onChange={() => toggleSpotProduct(p.id)} />
                  <span className="font-mono">{p.sku}</span>
                  <span className="erp-cell-clamp text-[var(--text-primary)]">{p.name}</span>
                </label>
              ))}
            </div>
          </div>
        ) : null}

        <label className="flex cursor-pointer items-start gap-2.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] px-3 py-2.5">
          <Checkbox
            checked={isBlind}
            onChange={(event) => setIsBlind(event.target.checked)}
            className="mt-0.5"
          />
          <div>
            <p className="erp-type-body-strong text-[var(--text-primary)]">
              {t("inventory.createCountDialog.blindLabel")}
            </p>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              {t("inventory.createCountDialog.blindHint")}
            </p>
          </div>
        </label>

        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5">
            <Label htmlFor="sc-title">{t("inventory.createCountDialog.titleLabel")}</Label>
            <Input
              id="sc-title"
              value={title}
              onChange={(event) => setTitle(event.target.value)}
              placeholder={t("inventory.createCountDialog.titlePlaceholder")}
            />
          </div>
          <div className="space-y-1.5">
            <Label htmlFor="sc-notes">{t("common.notesOptional")}</Label>
            <Input
              id="sc-notes"
              value={notes}
              onChange={(event) => setNotes(event.target.value)}
              placeholder={t("inventory.createCountDialog.notesPlaceholder")}
            />
          </div>
        </div>

        <div className="flex justify-end gap-2 pt-1">
          <Button type="button" variant="ghost" onClick={onClose}>
            {t("common.cancel")}
          </Button>
          <Button
            type="submit"
            data-testid="confirm-create-stock-count"
            disabled={createMutation.isPending}
          >
            {createMutation.isPending
              ? t("inventory.createCountDialog.startingButton")
              : t("inventoryOps.startStockCount")}
          </Button>
        </div>
      </form>
    </ModalDialog>
  );
}
