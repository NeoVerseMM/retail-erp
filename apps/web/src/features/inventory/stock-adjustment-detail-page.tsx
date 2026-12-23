"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Check, X } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  EmptyState,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
} from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type AdjustmentRow = components["schemas"]["StockAdjustmentItemDto"];
type AdjustmentStatusHint = "PENDING_APPROVAL" | "APPROVED" | "REJECTED";

function parseStatusHint(raw: string | null): AdjustmentStatusHint | undefined {
  if (raw === "PENDING_APPROVAL" || raw === "APPROVED" || raw === "REJECTED") {
    return raw;
  }
  return undefined;
}

async function resolveAdjustmentByListLookup(input: {
  readonly adjustmentId: string;
  readonly branchId?: string;
  readonly productId?: string;
  readonly status?: AdjustmentStatusHint;
  readonly fallbackError: string;
}): Promise<AdjustmentRow | null> {
  const attempts: ReadonlyArray<{
    readonly branchId?: string;
    readonly productId?: string;
    readonly status?: AdjustmentStatusHint;
    readonly maxPages: number;
  }> = [
    ...(input.branchId || input.productId || input.status
      ? [
          {
            branchId: input.branchId,
            productId: input.productId,
            status: input.status,
            maxPages: 2,
          },
        ]
      : []),
    ...(input.status && (input.branchId || input.productId)
      ? [{ branchId: input.branchId, productId: input.productId, maxPages: 2 }]
      : []),
    { maxPages: 5 },
  ];

  for (const attempt of attempts) {
    for (let page = 1; page <= attempt.maxPages; page += 1) {
      const { data, error } = await apiClient.GET("/api/v1/stock-adjustments", {
        params: {
          query: {
            page,
            limit: 100,
            sortOrder: "desc",
            ...(attempt.branchId ? { branchId: attempt.branchId } : {}),
            ...(attempt.productId ? { productId: attempt.productId } : {}),
            ...(attempt.status ? { status: attempt.status } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, input.fallbackError));
      }
      const match = data.data.find((row) => row.id === input.adjustmentId);
      if (match) {
        return match;
      }
      if (!data.meta.hasNextPage) {
        break;
      }
    }
  }
  return null;
}

export interface StockAdjustmentDetailPageProps {
  readonly adjustmentId: string;
}

export function StockAdjustmentDetailPage({ adjustmentId }: StockAdjustmentDetailPageProps) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("inventory.read");
  const canApprove = hasPermission("inventory.adjust.approve");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const branchIdHint = searchParams.get("branchId") ?? undefined;
  const productIdHint = searchParams.get("productId") ?? undefined;
  const statusHint = parseStatusHint(searchParams.get("status"));
  const returnTo = resolveSafeReturnTo(
    searchParams.get("returnTo"),
    "/admin/inventory?tab=adjustments",
  );

  const [rejectDialogOpen, setRejectDialogOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [actionError, setActionError] = useState<string | null>(null);
  const [rejectError, setRejectError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const detailQueryKey = [
    "stock-adjustment-detail",
    adjustmentId,
    branchIdHint ?? "",
    productIdHint ?? "",
    statusHint ?? "",
  ] as const;

  const adjustmentQuery = useQuery({
    queryKey: detailQueryKey,
    enabled: canRead && Boolean(adjustmentId),
    queryFn: async () =>
      resolveAdjustmentByListLookup({
        adjustmentId,
        branchId: branchIdHint,
        productId: productIdHint,
        status: statusHint,
        fallbackError: t("inventory.adjustmentsTab.loadError"),
      }),
  });

  function invalidateRelatedQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["stock-adjustments"] });
    void queryClient.invalidateQueries({ queryKey: ["stock-adjustments-pending-count"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
  }

  const approveMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments/{id}/approve", {
        params: {
          path: { id: adjustmentId },
          header: {
            "Idempotency-Key": idempotency.getKey("approve-adjustment", { adjustmentId }),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.adjustmentsTab.approveError")));
      }
      return data;
    },
    onSuccess: (approved) => {
      idempotency.clear("approve-adjustment");
      setActionError(null);
      queryClient.setQueryData(detailQueryKey, approved);
      pushToast({
        title: t("inventory.adjustmentsTab.approvedToast", {
          number: approved.adjustmentNumber,
          sku: approved.sku,
        }),
        variant: "success",
      });
      invalidateRelatedQueries();
      void queryClient.invalidateQueries({ queryKey: ["product-detail", approved.productId] });
    },
    onError: (err) => {
      setActionError(err instanceof Error ? err.message : t("errors.approvalFailed"));
    },
  });

  const rejectMutation = useMutation({
    mutationFn: async (reason: string) => {
      const { data, error } = await apiClient.POST("/api/v1/stock-adjustments/{id}/reject", {
        params: { path: { id: adjustmentId } },
        body: { reason },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("inventory.adjustmentsTab.rejectError")));
      }
      return data;
    },
    onSuccess: (rejected) => {
      setActionError(null);
      setRejectError(null);
      setRejectDialogOpen(false);
      setRejectReason("");
      queryClient.setQueryData(detailQueryKey, rejected);
      pushToast({
        title: t("inventory.adjustmentsTab.rejectedToast", { number: rejected.adjustmentNumber }),
        variant: "info",
      });
      invalidateRelatedQueries();
    },
    onError: (err) => {
      setRejectError(
        err instanceof Error ? err.message : t("inventory.adjustmentsTab.rejectionFailedFallback"),
      );
    },
  });

  function handleRejectSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!rejectReason.trim()) {
      setRejectError(t("inventory.adjustmentsTab.rejectReasonRequired"));
      return;
    }
    setRejectError(null);
    rejectMutation.mutate(rejectReason.trim());
  }

  const baseBreadcrumbs = [
    { label: t("nav.inventory"), href: "/admin/inventory" },
    { label: t("inventoryOps.tabAdjustments"), href: returnTo },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="stock-adjustment-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.adjustmentDetails") }]}
          title={t("detailNav.adjustmentDetails")}
        />
        <PermissionDeniedAlert
          permission="inventory.read"
          title={t("detailNav.unauthorizedTitle")}
        />
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={returnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (adjustmentQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="stock-adjustment-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={5} columns={3} label={t("actions.loading")} />
      </div>
    );
  }

  if (adjustmentQuery.isError) {
    return (
      <div className="space-y-3" data-testid="stock-adjustment-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.adjustmentDetails") }]}
          title={t("inventory.adjustmentsTab.loadErrorTitle")}
        />
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("inventory.adjustmentsTab.loadErrorTitle")}</AlertTitle>
          <AlertDescription className="space-y-2">
            <p>{adjustmentQuery.error.message}</p>
            <div className="flex flex-wrap gap-2 pt-1">
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => void adjustmentQuery.refetch()}
              >
                {t("actions.retry")}
              </Button>
              <Button asChild size="sm" variant="ghost">
                <Link href={returnTo}>{t("detailNav.backToList")}</Link>
              </Button>
            </div>
          </AlertDescription>
        </Alert>
      </div>
    );
  }

  const adjustment = adjustmentQuery.data;
  if (!adjustment) {
    return (
      <div className="space-y-3" data-testid="stock-adjustment-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.notFoundTitle") }]}
          title={t("detailNav.notFoundTitle")}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild variant="outline" size="sm">
              <Link href={returnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const bilingual = formatBilingualName(adjustment.productName, adjustment.productNameSecondary);
  const deltaSign = (() => {
    try {
      return compareDecimal(adjustment.quantityDelta, "0");
    } catch {
      return 0;
    }
  })();

  const currentUrl = appendReturnTo(
    `/admin/inventory/adjustments/${encodeURIComponent(adjustment.id)}?branchId=${encodeURIComponent(adjustment.branchId)}&productId=${encodeURIComponent(adjustment.productId)}`,
    returnTo,
  );
  const productHref = appendReturnTo(
    `/admin/catalog/${encodeURIComponent(adjustment.productId)}`,
    currentUrl,
  );
  const stockCountHref = adjustment.stockCountId
    ? appendReturnTo(
        `/admin/inventory/counts/${encodeURIComponent(adjustment.stockCountId)}`,
        currentUrl,
      )
    : null;

  return (
    <div className="space-y-3.5" data-testid="stock-adjustment-detail-page">
      <PageHeader
        backHref={returnTo}
        breadcrumbs={[...baseBreadcrumbs, { label: adjustment.adjustmentNumber }]}
        title={adjustment.adjustmentNumber}
        subtitle={formatDisplayDateTime(adjustment.createdAt, locale)}
        badge={
          <>
            <StatusBadge status={adjustment.status} size="md" />
            <StatusBadge status={adjustment.reasonCode} size="sm" />
          </>
        }
        actions={
          canApprove && adjustment.status === "PENDING_APPROVAL" ? (
            <div className="flex flex-wrap items-center gap-1.5">
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid={`reject-adj-${adjustment.adjustmentNumber}`}
                disabled={rejectMutation.isPending}
                onClick={() => {
                  setActionError(null);
                  setRejectError(null);
                  setRejectReason("");
                  setRejectDialogOpen(true);
                }}
                className="gap-1"
              >
                <X className="size-3.5" aria-hidden="true" />
                <span>{t("inventoryOps.adjustReject")}</span>
              </Button>
              <Button
                type="button"
                size="sm"
                data-testid={`approve-adj-${adjustment.adjustmentNumber}`}
                disabled={approveMutation.isPending || adjustment.makerCheckerBlocked}
                onClick={() => approveMutation.mutate()}
                className="gap-1"
              >
                <Check className="size-3.5" aria-hidden="true" />
                <span>{t("inventoryOps.adjustApprove")}</span>
              </Button>
            </div>
          ) : null
        }
      />

      {adjustment.makerCheckerBlocked && adjustment.status === "PENDING_APPROVAL" ? (
        <Alert data-testid="adjustment-maker-checker-notice">
          <AlertTitle>{t("controls.makerCheckerBlockedTitle")}</AlertTitle>
          <AlertDescription>{t("controls.makerCheckerSelfApproveAdjustmentHint")}</AlertDescription>
        </Alert>
      ) : null}

      {actionError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("inventory.adjustmentsTab.actionFailedTitle")}</AlertTitle>
          <AlertDescription>{actionError}</AlertDescription>
        </Alert>
      ) : null}

      <div className="grid gap-3.5 lg:grid-cols-3">
        <Card variant="surface" className="lg:col-span-2">
          <CardHeader className="border-b border-[var(--border-subtle)]">
            <CardTitle>{t("detailNav.adjustmentDetails")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <dl className="grid grid-cols-1 gap-x-4 gap-y-3 sm:grid-cols-2">
              <DetailField
                label={t("inventory.adjustmentsTab.numberHeader")}
                value={adjustment.adjustmentNumber}
                mono
              />
              <DetailField
                label={t("table.branch")}
                value={
                  <span>
                    <span className="font-mono font-semibold">{adjustment.branchCode}</span> —{" "}
                    {adjustment.branchName}
                  </span>
                }
              />
              <DetailField
                label={t("table.product")}
                fullWidth
                value={
                  <div className="space-y-0.5">
                    {canReadProducts ? (
                      <Link
                        href={productHref}
                        className="font-medium text-[var(--accent-interactive)] hover:underline"
                      >
                        <span className="font-mono">{adjustment.sku}</span> — {bilingual.primary}
                      </Link>
                    ) : (
                      <p className="font-medium text-[var(--text-primary)]">
                        <span className="font-mono">{adjustment.sku}</span> — {bilingual.primary}
                      </p>
                    )}
                    {bilingual.secondary ? (
                      <p className="erp-type-caption font-myanmar text-[var(--text-muted)]">
                        {bilingual.secondary}
                      </p>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.reason")}
                value={<StatusBadge status={adjustment.reasonCode} />}
              />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={adjustment.status} />}
              />
              <DetailField
                label={t("table.delta")}
                value={
                  <div>
                    <span
                      className={
                        deltaSign > 0
                          ? "font-semibold text-[var(--status-success-fg)]"
                          : deltaSign < 0
                            ? "font-semibold text-[var(--status-danger-fg)]"
                            : ""
                      }
                    >
                      <QuantityDisplay
                        value={adjustment.quantityDelta}
                        scale={quantityScale}
                        showPositiveSign
                      />
                    </span>
                    {adjustment.enteredQuantity && adjustment.unitCode ? (
                      <div className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                        ({adjustment.enteredQuantity} {adjustment.unitCode}
                        {adjustment.conversionFactor
                          ? ` × ${formatConversionFactorDisplay(adjustment.conversionFactor)}`
                          : ""}
                        )
                      </div>
                    ) : null}
                  </div>
                }
              />
              <DetailField
                label={t("table.unitCost")}
                value={
                  adjustment.unitCost
                    ? formatMoneyDisplay(adjustment.unitCost, currencyScale, currency)
                    : "—"
                }
              />
              <DetailField
                label={t("inventory.adjustmentsTab.submittedByHeader")}
                fullWidth
                value={
                  <div className="space-y-1">
                    <div>
                      {t("inventory.adjustmentsTab.byStaff", {
                        name: adjustment.createdByName ?? t("inventory.common.staffFallback"),
                      })}
                    </div>
                    {adjustment.approvedByName ? (
                      <div className="erp-type-caption text-[var(--status-success-fg)]">
                        {t("inventory.adjustmentsTab.approvedBy", {
                          name: adjustment.approvedByName,
                        })}
                        {adjustment.approvedAt
                          ? ` · ${formatDisplayDateTime(adjustment.approvedAt, locale)}`
                          : ""}
                      </div>
                    ) : null}
                    {adjustment.rejectedByName ? (
                      <div className="erp-type-caption text-[var(--status-danger-fg)]">
                        {t("inventory.adjustmentsTab.rejectedBy", {
                          name: adjustment.rejectedByName,
                        })}
                        {adjustment.rejectedAt
                          ? ` · ${formatDisplayDateTime(adjustment.rejectedAt, locale)}`
                          : ""}
                      </div>
                    ) : null}
                  </div>
                }
              />
              {adjustment.notes ? (
                <DetailField label={t("table.notes")} fullWidth value={adjustment.notes} />
              ) : null}
              {adjustment.rejectionReason ? (
                <DetailField
                  label={t("inventory.adjustmentsTab.rejectReasonLabel")}
                  fullWidth
                  value={
                    <span className="text-[var(--status-danger-fg)]">
                      {adjustment.rejectionReason}
                    </span>
                  }
                />
              ) : null}
            </dl>
          </CardContent>
        </Card>

        <Card variant="surface">
          <CardHeader className="border-b border-[var(--border-subtle)]">
            <CardTitle>{t("detailNav.metadata")}</CardTitle>
          </CardHeader>
          <CardContent className="space-y-3 pt-3">
            <dl className="space-y-2.5">
              <DetailField
                label={t("detailNav.recordId")}
                value={<span className="erp-type-caption break-all">{adjustment.id}</span>}
                mono
              />
              <DetailField
                label={t("detailNav.createdAt")}
                value={formatDisplayDateTime(adjustment.createdAt, locale)}
              />
            </dl>
            {canReadProducts || stockCountHref ? (
              <div className="flex flex-wrap gap-2 border-t border-[var(--border-subtle)] pt-3">
                {canReadProducts ? (
                  <Button asChild size="xs" variant="outline">
                    <Link href={productHref}>{t("detailNav.productDetails")}</Link>
                  </Button>
                ) : null}
                {stockCountHref ? (
                  <Button asChild size="xs" variant="outline">
                    <Link href={stockCountHref}>{t("detailNav.stockCountDetails")}</Link>
                  </Button>
                ) : null}
              </div>
            ) : null}
          </CardContent>
        </Card>
      </div>

      <ModalDialog
        open={rejectDialogOpen}
        onClose={() => {
          setRejectDialogOpen(false);
          setRejectError(null);
        }}
        title={t("inventory.adjustmentsTab.rejectDialogTitle", {
          number: adjustment.adjustmentNumber,
        })}
        description={t("inventory.adjustmentsTab.rejectDialogDesc")}
        testId="reject-adjustment-dialog"
      >
        <form onSubmit={handleRejectSubmit} className="space-y-3">
          {rejectError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("inventory.adjustmentsTab.rejectErrorTitle")}</AlertTitle>
              <AlertDescription>{rejectError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="reject-adj-reason">
              {t("inventory.adjustmentsTab.rejectReasonLabel")}
            </Label>
            <Input
              id="reject-adj-reason"
              value={rejectReason}
              onChange={(event) => setRejectReason(event.target.value)}
              placeholder={t("inventory.adjustmentsTab.rejectReasonPlaceholder")}
              required
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setRejectDialogOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="destructive" disabled={rejectMutation.isPending}>
              {rejectMutation.isPending
                ? t("inventory.adjustmentsTab.rejectingButton")
                : t("inventoryOps.adjustReject")}
            </Button>
          </div>
        </form>
      </ModalDialog>
    </div>
  );
}
