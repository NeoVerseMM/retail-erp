"use client";

import {
  convertToExactBaseQuantity,
  formatBaseQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { PageHeader, QuantityDisplay } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
  isValidSignedQuantityInput,
} from "@/lib/money";
import { resolveSafeReturnTo } from "@/lib/navigation-context";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type AdjustmentReason = "OPENING" | "COUNT_CORRECTION" | "DAMAGE" | "SHRINKAGE";

function parseInitialReason(
  rawReason: string | null,
  hasPrefilledProduct: boolean,
): AdjustmentReason {
  if (
    rawReason === "OPENING" ||
    rawReason === "COUNT_CORRECTION" ||
    rawReason === "DAMAGE" ||
    rawReason === "SHRINKAGE"
  ) {
    return rawReason;
  }
  return hasPrefilledProduct ? "COUNT_CORRECTION" : "OPENING";
}

export function StockAdjustmentFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canAdjust = hasPermission("inventory.adjust");
  const canApproveAdjust = hasPermission("inventory.adjust.approve");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const initialBranchParam = searchParams.get("branchId") ?? "";
  const initialProductParam = searchParams.get("productId") ?? "";
  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/inventory");

  const [adjBranchId, setAdjBranchId] = useState(initialBranchParam);
  const [adjProductId, setAdjProductId] = useState(initialProductParam);
  const [adjUnitId, setAdjUnitId] = useState("");
  const [reasonCode, setReasonCode] = useState<AdjustmentReason>(() =>
    parseInitialReason(searchParams.get("reason"), Boolean(initialProductParam)),
  );
  const [quantityDelta, setQuantityDelta] = useState("");
  const [unitCost, setUnitCost] = useState("");
  const [notes, setNotes] = useState("");
  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const adjustSubmitLock = useSubmitLock();

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canAdjust && canReadBranches,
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
    enabled: canRead && canAdjust && canReadProducts,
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
    enabled: canRead && canAdjust && canReadProducts && Boolean(effectiveAdjProductId),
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

  const productOptions = useMemo(() => {
    const list = productsQuery.data ?? [];
    const detail = selectedProductDetailQuery.data;
    if (detail && !list.some((item) => item.id === detail.id)) {
      return [
        {
          id: detail.id,
          sku: detail.sku,
          name: detail.name,
          nameSecondary: detail.nameSecondary,
          baseUnitCode: detail.baseUnitCode,
        },
        ...list,
      ];
    }
    return list;
  }, [productsQuery.data, selectedProductDetailQuery.data]);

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
      pushToast({
        title: message,
        variant: created.status === "PENDING_APPROVAL" ? "info" : "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-adjustments"] });
      void queryClient.invalidateQueries({ queryKey: ["stock-adjustments-pending-count"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", created.productId] });
      void queryClient.invalidateQueries({
        queryKey: ["inventory-product-units", created.productId],
      });
      router.push(returnTo);
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error ? err.message : t("inventory.errors.adjustmentFailedFallback"),
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    triggerLockedMutation(adjustSubmitLock, adjustMutation.isPending, (release) => {
      adjustMutation.mutate(undefined, { onSettled: release });
    });
  }

  const breadcrumbs = [
    { label: t("nav.inventory"), href: returnTo },
    { label: t("inventoryOps.tabAdjustments"), href: "/admin/inventory?tab=adjustments" },
    { label: t("detailNav.newAdjustment") },
  ];

  if (!canRead || !canAdjust) {
    return (
      <div className="space-y-3" data-testid="inventory-adjust-form-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={breadcrumbs}
          title={t("inventory.adjustDrawer.title")}
        />
        <PermissionDeniedAlert
          permission={canRead ? "inventory.adjust" : "inventory.read"}
          title={t("detailNav.unauthorizedTitle")}
        />
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={returnTo}>{t("actions.back")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const productDetail = selectedProductDetailQuery.data;
  const selectedBalance = productDetail?.branchBalances.find(
    (bal) => bal.branchId === effectiveAdjBranchId,
  );
  const selectedConversion = productDetail?.unitConversions.find(
    (conv) => conv.unitId === adjUnitId,
  );
  const conversionFactor = selectedConversion?.factorToBase ?? "1";
  const baseUnitCode = productDetail?.baseUnitCode ?? "";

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

  return (
    <div className="space-y-3" data-testid="inventory-adjust-form-page">
      <PageHeader
        backHref={returnTo}
        breadcrumbs={breadcrumbs}
        title={t("inventory.adjustDrawer.title")}
        subtitle={t("inventory.adjustDrawer.description")}
      />

      <Card variant="form" className="max-w-4xl">
        <CardContent className="p-4 sm:p-5">
          <form
            id="inventory-adjust-form"
            data-testid="inventory-adjust-form"
            onSubmit={handleSubmit}
            className="grid gap-3.5 sm:grid-cols-2"
          >
            {feedbackError ? (
              <Alert variant="destructive" role="alert" className="sm:col-span-2">
                <AlertTitle>{t("inventory.adjustDrawer.errorTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}

            {/* Live Stock & Projection Summary Band */}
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
                      unitCode={baseUnitCode || undefined}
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
                  {productDetail
                    ? formatMoneyDisplay(productDetail.averageCost, currencyScale, currency)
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
                {productOptions.map((product) => (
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
                  {productDetail
                    ? t("inventory.adjustDrawer.baseUnitOption", {
                        code: productDetail.baseUnitCode,
                      })
                    : t("common.baseUnit")}
                </option>
                {(productDetail?.unitConversions ?? []).map((conv) => (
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

            <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] pt-4 sm:col-span-2">
              <span className="erp-type-helper-text text-[var(--text-muted)]">
                {canApproveAdjust
                  ? t("inventory.adjustDrawer.footerHint")
                  : t("inventoryOps.submitForApprovalNote")}
              </span>
              <div className="flex items-center gap-2">
                <Button asChild type="button" variant="ghost" size="sm">
                  <Link href={returnTo}>{t("common.cancel")}</Link>
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  data-testid="inventory-adjust-submit-btn"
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
          </form>
        </CardContent>
      </Card>
    </div>
  );
}
