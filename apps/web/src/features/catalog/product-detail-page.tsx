"use client";

import { roundMoneyForCurrency, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Download,
  ExternalLink,
  ImageIcon,
  Paperclip,
  Pencil,
  Power,
  ScanBarcode,
  Sliders,
  Star,
  Trash2,
} from "lucide-react";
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
  UploadProgressBar,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  isValidConversionFactorInput,
} from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { isSafeDownloadUrl } from "@/providers/auth-session-helpers";
import { useToast } from "@/providers/toast-provider";
import {
  computeAvailableQuantity,
  computeBranchStockStatus,
  computeGrossMarginPercent,
  computeProductAvailability,
  fetchAttachmentDownloadUrl,
  HttpStatusError,
  isImageMimeType,
  isNotFoundError,
  uploadAndVerifyProductAttachment,
} from "./product-helpers";

export interface ProductDetailPageProps {
  readonly productId: string;
}

export function ProductDetailPage({ productId }: ProductDetailPageProps) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("products.read");
  const canWrite = hasPermission("products.write");
  const canAdjust = hasPermission("inventory.adjust");
  const canReadSuppliers = hasPermission("purchases.read");
  const canWriteSuppliers = hasPermission("purchases.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const returnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/catalog");
  const currentDetailUrl = appendReturnTo(
    `/admin/catalog/${encodeURIComponent(productId)}`,
    returnTo,
  );
  const editHref = appendReturnTo(`/admin/catalog/${encodeURIComponent(productId)}/edit`, returnTo);

  // Unit conversion form state
  const [convUnitId, setConvUnitId] = useState("");
  const [convFactor, setConvFactor] = useState("");
  const [convPrice, setConvPrice] = useState("");
  const [convDefaultSale, setConvDefaultSale] = useState(false);
  const [convDefaultPurchase, setConvDefaultPurchase] = useState(false);

  // Linked supplier form state
  const [linkSupplierId, setLinkSupplierId] = useState("");
  const [linkSupplierCode, setLinkSupplierCode] = useState("");
  const [linkLastPurchasePrice, setLinkLastPurchasePrice] = useState("");
  const [linkLeadTimeDays, setLinkLeadTimeDays] = useState("");
  const [linkIsPreferred, setLinkIsPreferred] = useState(false);

  // Attachment & error feedback state
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [uploadProgress, setUploadProgress] = useState(0);
  const [imagePreviewFailedId, setImagePreviewFailedId] = useState<string | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const productDetailQuery = useQuery({
    queryKey: ["product-detail", productId],
    enabled: canRead && Boolean(productId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/products/{id}", {
        params: { path: { id: productId } },
      });
      if (error || !data) {
        throw new HttpStatusError(
          extractApiErrorMessage(error, t("catalog.errors.loadProductDetail")),
          response.status,
        );
      }
      return data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canRead && canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadUnits")));
      }
      return data;
    },
  });

  const productSuppliersQuery = useQuery({
    queryKey: ["product-suppliers", productId],
    enabled: canRead && canReadSuppliers && Boolean(productDetailQuery.data),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products/{id}/suppliers", {
        params: { path: { id: productId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.loadLinkedSuppliers")));
      }
      return data;
    },
  });

  const catalogSuppliersQuery = useQuery({
    queryKey: ["suppliers-catalog"],
    enabled: canRead && canWriteSuppliers && Boolean(productDetailQuery.data),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadSuppliers")));
      }
      return data.data;
    },
  });

  const attachment = productDetailQuery.data?.attachment ?? null;
  const attachmentPreviewQuery = useQuery({
    queryKey: ["product-attachment-preview", attachment?.id],
    enabled: Boolean(attachment && isImageMimeType(attachment.mimeType)),
    staleTime: 1000 * 60 * 5,
    queryFn: async () => fetchAttachmentDownloadUrl(attachment!.id, t),
  });

  function invalidateProductQueries(): void {
    void queryClient.invalidateQueries({ queryKey: ["product-detail", productId] });
    void queryClient.invalidateQueries({ queryKey: ["products"] });
    void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
    void queryClient.invalidateQueries({ queryKey: ["products-options"] });
    void queryClient.invalidateQueries({ queryKey: ["products-invoice-options"] });
    void queryClient.invalidateQueries({ queryKey: ["products-po"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
  }

  const toggleActiveMutation = useMutation({
    mutationFn: async (nextActive: boolean) => {
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: productId } },
        body: { isActive: nextActive },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updateProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      pushToast({
        title: t("catalog.messages.updatedProduct", { sku: updated.sku, name: updated.name }),
        variant: "success",
      });
      invalidateProductQueries();
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateProduct"));
    },
  });

  const saveConversionsMutation = useMutation({
    mutationFn: async (
      conversions: readonly {
        readonly unitId: string;
        readonly factorToBase: string;
        readonly defaultUnitPrice?: string | null;
        readonly isDefaultSaleUnit: boolean;
        readonly isDefaultPurchaseUnit: boolean;
      }[],
    ) => {
      const { data, error } = await apiClient.PUT("/api/v1/products/{id}/unit-conversions", {
        params: { path: { id: productId } },
        body: { conversions: [...conversions] },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.saveConversion")));
      }
      return data;
    },
    onSuccess: () => {
      setConvUnitId("");
      setConvFactor("");
      setConvPrice("");
      setConvDefaultSale(false);
      setConvDefaultPurchase(false);
      setFeedbackError(null);
      pushToast({ title: t("catalog.messages.savedConversions"), variant: "success" });
      invalidateProductQueries();
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.saveConversion"));
    },
  });

  const updateAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string | null) => {
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: productId } },
        body: { attachmentId },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updateAttachment")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setImagePreviewFailedId(null);
      const message = updated.attachment
        ? t("catalog.messages.attachedFile", {
            filename: updated.attachment.filename,
            sku: updated.sku,
          })
        : t("catalog.messages.removedAttachment", { sku: updated.sku });
      pushToast({ title: message, variant: "success" });
      invalidateProductQueries();
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateAttachment"));
    },
  });

  const linkSupplierMutation = useMutation({
    mutationFn: async () => {
      if (!linkSupplierId) {
        throw new Error(t("catalog.errors.selectSupplier"));
      }
      const parsedLead = linkLeadTimeDays.trim()
        ? Number.parseInt(linkLeadTimeDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error(t("errors.invalidLeadTimeDays"));
      }
      const { data, error } = await apiClient.POST("/api/v1/suppliers/{id}/products", {
        params: { path: { id: linkSupplierId } },
        body: {
          productId,
          supplierProductCode: linkSupplierCode.trim() || null,
          lastPurchasePrice: linkLastPurchasePrice.trim() || null,
          leadTimeDays: parsedLead,
          isPreferred: linkIsPreferred,
          isActive: true,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.linkSupplier")));
      }
      return data;
    },
    onSuccess: (linked) => {
      setLinkSupplierId("");
      setLinkSupplierCode("");
      setLinkLastPurchasePrice("");
      setLinkLeadTimeDays("");
      setLinkIsPreferred(false);
      setFeedbackError(null);
      pushToast({
        title: t("catalog.messages.linkedSupplier", {
          supplierCode: linked.supplierCode,
          sku: linked.sku,
        }),
        variant: "success",
      });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", productId] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.linkSupplier"));
    },
  });

  const togglePreferredSupplierMutation = useMutation({
    mutationFn: async (input: { readonly supplierId: string; readonly nextPreferred: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId } },
        body: { isPreferred: input.nextPreferred },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updatePreferredSupplier")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.isPreferred
        ? t("catalog.messages.setPreferredSupplier", {
            supplierCode: updated.supplierCode,
            sku: updated.sku,
          })
        : t("catalog.messages.clearedPreferredSupplier", {
            supplierCode: updated.supplierCode,
          });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", productId] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateSupplierLink"));
    },
  });

  const unlinkSupplierMutation = useMutation({
    mutationFn: async (supplierId: string) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: supplierId, productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.unlinkSupplier")));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      pushToast({ title: t("catalog.messages.unlinkedSupplier"), variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", productId] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.unlinkSupplier"));
    },
  });

  async function handleUploadAttachment(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingAttachment(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, t, {
        onProgress: setUploadProgress,
      });
      await updateAttachmentMutation.mutateAsync(uploaded.id);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.uploadAttachment"));
    } finally {
      setIsUploadingAttachment(false);
    }
  }

  async function handleDownloadAttachment(attachmentId: string): Promise<void> {
    setFeedbackError(null);
    try {
      const url = await fetchAttachmentDownloadUrl(attachmentId, t);
      if (!isSafeDownloadUrl(url)) {
        setFeedbackError(t("catalog.errors.downloadUrl"));
        return;
      }
      window.open(url, "_blank", "noopener,noreferrer");
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.downloadUrl"));
    }
  }

  function handleSaveConversionSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    const detail = productDetailQuery.data;
    if (!detail || !convUnitId || !convFactor.trim()) {
      setFeedbackError(t("catalog.errors.selectConversionUnit"));
      return;
    }
    if (!isValidConversionFactorInput(convFactor.trim())) {
      setFeedbackError(t("catalog.errors.invalidConversionFactor"));
      return;
    }

    const existing = detail.unitConversions.map((entry) => ({
      unitId: entry.unitId,
      factorToBase: entry.factorToBase,
      defaultUnitPrice: entry.defaultUnitPrice,
      isDefaultSaleUnit: convDefaultSale ? false : entry.isDefaultSaleUnit,
      isDefaultPurchaseUnit: convDefaultPurchase ? false : entry.isDefaultPurchaseUnit,
    }));

    const nextList = [
      ...existing.filter((entry) => entry.unitId !== convUnitId),
      {
        unitId: convUnitId,
        factorToBase: convFactor.trim(),
        defaultUnitPrice: convPrice.trim() ? convPrice.trim() : null,
        isDefaultSaleUnit: convDefaultSale,
        isDefaultPurchaseUnit: convDefaultPurchase,
      },
    ];

    saveConversionsMutation.mutate(nextList);
  }

  function handleRemoveConversion(unitId: string): void {
    const detail = productDetailQuery.data;
    if (!detail) return;
    setFeedbackError(null);
    const nextList = detail.unitConversions
      .filter((entry) => entry.unitId !== unitId)
      .map((entry) => ({
        unitId: entry.unitId,
        factorToBase: entry.factorToBase,
        defaultUnitPrice: entry.defaultUnitPrice,
        isDefaultSaleUnit: entry.isDefaultSaleUnit,
        isDefaultPurchaseUnit: entry.isDefaultPurchaseUnit,
      }));
    saveConversionsMutation.mutate(nextList);
  }

  const baseBreadcrumbs = [
    { label: t("nav.catalog"), href: returnTo },
    { label: t("common.products"), href: returnTo },
  ];

  if (!canRead) {
    return (
      <div className="space-y-3" data-testid="product-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.productDetails") }]}
          title={t("detailNav.productDetails")}
        />
        <PermissionDeniedAlert
          permission="products.read"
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

  if (productDetailQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="product-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={6} columns={4} label={t("actions.loading")} />
      </div>
    );
  }

  if (productDetailQuery.isError) {
    const notFound = isNotFoundError(productDetailQuery.error);
    return (
      <div className="space-y-3" data-testid="product-detail-page">
        <PageHeader
          backHref={returnTo}
          breadcrumbs={[
            ...baseBreadcrumbs,
            { label: notFound ? t("detailNav.notFoundTitle") : t("detailNav.productDetails") },
          ]}
          title={notFound ? t("detailNav.notFoundTitle") : t("catalog.inspector.loadErrorTitle")}
        />
        {notFound ? (
          <EmptyState
            title={t("detailNav.notFoundTitle")}
            description={t("detailNav.notFoundDescription")}
            secondaryAction={
              <Button asChild variant="outline" size="sm">
                <Link href={returnTo}>{t("detailNav.backToList")}</Link>
              </Button>
            }
          />
        ) : (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("catalog.inspector.loadErrorTitle")}</AlertTitle>
            <AlertDescription className="space-y-2">
              <p>{productDetailQuery.error.message}</p>
              <div className="flex flex-wrap gap-2 pt-1">
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  onClick={() => void productDetailQuery.refetch()}
                >
                  {t("actions.retry")}
                </Button>
                <Button asChild size="sm" variant="ghost">
                  <Link href={returnTo}>{t("detailNav.backToList")}</Link>
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
      </div>
    );
  }

  const detail = productDetailQuery.data;
  if (!detail) {
    return (
      <div className="space-y-3" data-testid="product-detail-page">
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

  const prodLabel = formatBilingualName(detail.name, detail.nameSecondary);
  const marginPct = computeGrossMarginPercent(detail.defaultSellingPrice, detail.averageCost);
  const availability = computeProductAvailability(detail);
  const units = unitsQuery.data ?? [];
  const suppliers = productSuppliersQuery.data ?? [];
  const derivedConversionPreview = convFactor.trim()
    ? (() => {
        try {
          return formatMoneyDisplay(
            roundMoneyForCurrency(
              toDecimal(detail.defaultSellingPrice).times(convFactor.trim()),
              currencyScale,
            ),
            currencyScale,
            currency,
          );
        } catch {
          return null;
        }
      })()
    : null;

  const adjustProductHref = appendReturnTo(
    `/admin/inventory/adjustments/new?productId=${encodeURIComponent(detail.id)}`,
    currentDetailUrl,
  );
  const showImagePreview = Boolean(
    detail.attachment &&
    isImageMimeType(detail.attachment.mimeType) &&
    attachmentPreviewQuery.data &&
    imagePreviewFailedId !== detail.attachment.id,
  );

  return (
    <div className="space-y-3.5" data-testid="product-detail-page">
      {/* 1 & 2. Breadcrumb + Product Header */}
      <PageHeader
        backHref={returnTo}
        breadcrumbs={[...baseBreadcrumbs, { label: prodLabel.primary }]}
        title={prodLabel.primary}
        subtitle={
          <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
            {prodLabel.secondary ? (
              <span className="font-myanmar text-[var(--text-secondary)]">
                {prodLabel.secondary}
              </span>
            ) : null}
            <span className="font-mono font-semibold text-[var(--text-primary)]">{detail.sku}</span>
            {detail.barcode ? (
              <span className="inline-flex items-center gap-1 font-mono text-[var(--text-secondary)]">
                <ScanBarcode className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{detail.barcode}</span>
              </span>
            ) : (
              <span className="text-[var(--text-muted)]">{t("catalog.products.noBarcode")}</span>
            )}
          </div>
        }
        badge={
          <>
            <StatusBadge status={detail.isActive ? "ACTIVE" : "INACTIVE"} size="md" />
            {detail.archivedAt ? <StatusBadge status="ARCHIVED" size="md" /> : null}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {canAdjust ? (
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link href={adjustProductHref}>
                  <Sliders className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{t("actions.adjustStock")}</span>
                </Link>
              </Button>
            ) : null}
            {canWrite ? (
              <>
                <Button
                  type="button"
                  size="sm"
                  variant="outline"
                  data-testid="product-detail-toggle-active-btn"
                  disabled={toggleActiveMutation.isPending}
                  onClick={() => toggleActiveMutation.mutate(!detail.isActive)}
                  className="gap-1.5"
                >
                  <Power className="size-3.5 shrink-0" aria-hidden="true" />
                  <span>{detail.isActive ? t("actions.deactivate") : t("actions.activate")}</span>
                </Button>
                <Button asChild size="sm" data-testid="product-detail-edit-btn" className="gap-1.5">
                  <Link href={editHref}>
                    <Pencil className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t("actions.edit")}</span>
                  </Link>
                </Button>
              </>
            ) : null}
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("catalog.alerts.actionFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {/* 3. Pricing Summary */}
      <Card variant="surface" data-testid="product-pricing-summary">
        <CardHeader className="border-b border-[var(--border-subtle)]">
          <CardTitle>{t("detailNav.pricingSummary")}</CardTitle>
        </CardHeader>
        <CardContent className="pt-3">
          <dl className="grid grid-cols-1 gap-4 sm:grid-cols-3">
            <div className="min-w-0 space-y-0.5">
              <dt className="erp-type-label text-[var(--text-muted)]">
                {t("catalog.inspector.baseSellingPrice")}
              </dt>
              <dd className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5">
                <span className="erp-type-financial-amount text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.defaultSellingPrice, currencyScale, currency)}
                </span>
                <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                  / {detail.baseUnitCode}
                </span>
              </dd>
              {marginPct ? (
                <p
                  className={`erp-type-caption tabular-nums ${
                    toDecimal(marginPct).gte(0)
                      ? "text-[var(--status-success-fg)]"
                      : "text-[var(--status-danger-fg)]"
                  }`}
                >
                  {t("catalog.products.marginPct", { pct: marginPct })}
                </p>
              ) : null}
            </div>

            <div className="min-w-0 space-y-0.5">
              <dt className="erp-type-label text-[var(--text-muted)]">{t("table.wacCost")}</dt>
              <dd className="erp-type-financial-amount text-[var(--text-secondary)] tabular-nums">
                {formatMoneyDisplay(detail.averageCost, currencyScale, currency)}
              </dd>
              <p className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                {formatMoneyDisplay(detail.averageCost, 4, currency)}
              </p>
            </div>

            <div className="min-w-0 space-y-0.5">
              <dt className="erp-type-label text-[var(--text-muted)]">{t("table.taxRate")}</dt>
              <dd className="pt-0.5">
                {detail.isTaxExempt ? (
                  <StatusBadge status="NEUTRAL" label={t("catalog.inspector.taxExemptLabel")} />
                ) : (
                  <span className="erp-type-financial-amount text-[var(--text-primary)] tabular-nums">
                    {detail.taxRate}%
                  </span>
                )}
              </dd>
            </div>
          </dl>
        </CardContent>
      </Card>

      {/* Main 2-column detail grid */}
      <div className="grid gap-3.5 lg:grid-cols-3">
        <div className="space-y-3.5 lg:col-span-2">
          {/* 4. Product Information */}
          <Card variant="surface" data-testid="product-info-section">
            <CardHeader className="border-b border-[var(--border-subtle)]">
              <CardTitle>{t("detailNav.productInfo")}</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <dl className="grid grid-cols-1 gap-x-4 gap-y-2.5 sm:grid-cols-2">
                <DetailField label={t("table.sku")} value={detail.sku} mono />
                <DetailField
                  label={t("catalog.inspector.barcodeInputLabel")}
                  value={detail.barcode ?? t("catalog.products.noBarcode")}
                  mono={Boolean(detail.barcode)}
                />
                <DetailField
                  label={t("table.category")}
                  value={detail.categoryName ?? t("catalog.products.uncategorized")}
                />
                <DetailField
                  label={t("table.brand")}
                  value={detail.brandName ?? t("catalog.products.noBrand")}
                />
                <DetailField
                  label={t("catalog.createDrawer.baseUnitLabel")}
                  value={
                    <span>
                      <span className="font-mono font-semibold">{detail.baseUnitCode}</span> —{" "}
                      {detail.baseUnitName}{" "}
                      <span className="erp-type-caption text-[var(--text-muted)]">
                        (
                        {detail.baseUnitAllowsDecimal
                          ? t("catalog.units.decimal")
                          : t("catalog.units.integer")}
                        )
                      </span>
                    </span>
                  }
                />
                <DetailField
                  label={t("common.secondaryNameLabel")}
                  value={
                    detail.nameSecondary ? (
                      <span className="font-myanmar">{detail.nameSecondary}</span>
                    ) : (
                      "—"
                    )
                  }
                />
              </dl>
            </CardContent>
          </Card>

          {/* 5. Inventory & Branch Stock */}
          <Card variant="worklist" data-testid="product-inventory-section">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <div className="min-w-0 space-y-0.5">
                <CardTitle>{t("detailNav.inventoryAvailability")}</CardTitle>
                <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                  {t("table.reorder")}:{" "}
                  <QuantityDisplay
                    value={detail.reorderLevel}
                    scale={quantityScale}
                    unitCode={detail.baseUnitCode}
                  />
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <StatusBadge
                  status={availability.status}
                  label={
                    availability.status === "NEUTRAL"
                      ? t("catalog.inspector.noStockYet")
                      : availability.status === "ACTIVE"
                        ? t("inventory.balances.normalStock")
                        : undefined
                  }
                />
              </div>
            </CardHeader>
            <CardContent className="p-0">
              {detail.branchBalances.length === 0 ? (
                <p className="erp-type-body px-3.5 py-4 text-[var(--text-secondary)]">
                  {t("detailNav.noBranchStock")}
                </p>
              ) : (
                <>
                  <h3 id="product-branch-stock-heading" className="sr-only">
                    {t("detailNav.inventoryAvailability")}
                  </h3>
                  <ResponsiveTableWrapper
                    headingId="product-branch-stock-heading"
                    mode="stack"
                    flush
                  >
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.branch")}</th>
                          <th className="text-end">{t("table.onHand")}</th>
                          <th className="text-end">{t("reports.colAvailable")}</th>
                          <th>{t("table.status")}</th>
                          <th>{t("detailNav.updatedAt")}</th>
                          {canAdjust ? <th className="text-end">{t("table.actions")}</th> : null}
                        </tr>
                      </thead>
                      <tbody>
                        {detail.branchBalances.map((bal) => {
                          const branchStatus = computeBranchStockStatus(
                            bal.quantityOnHand,
                            detail.reorderLevel,
                          );
                          const availableQty = computeAvailableQuantity(
                            bal.quantityOnHand,
                            bal.reservedQuantity,
                          );
                          const branchAdjustHref = appendReturnTo(
                            `/admin/inventory/adjustments/new?branchId=${encodeURIComponent(bal.branchId)}&productId=${encodeURIComponent(detail.id)}`,
                            currentDetailUrl,
                          );
                          return (
                            <tr key={bal.branchId}>
                              <td data-label={t("table.branch")} data-stack-primary>
                                <span className="font-mono font-semibold">{bal.branchCode}</span> —{" "}
                                {bal.branchName}
                              </td>
                              <td
                                data-label={t("table.onHand")}
                                className="erp-type-table-cell text-end whitespace-nowrap tabular-nums"
                              >
                                <QuantityDisplay
                                  value={bal.quantityOnHand}
                                  scale={quantityScale}
                                  unitCode={detail.baseUnitCode}
                                />
                              </td>
                              <td
                                data-label={t("reports.colAvailable")}
                                className="erp-type-table-cell text-end whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                <QuantityDisplay
                                  value={availableQty}
                                  scale={quantityScale}
                                  unitCode={detail.baseUnitCode}
                                />
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge
                                  status={branchStatus}
                                  label={
                                    branchStatus === "ACTIVE"
                                      ? t("inventory.balances.normalStock")
                                      : undefined
                                  }
                                />
                              </td>
                              <td
                                data-label={t("detailNav.updatedAt")}
                                className="erp-type-caption whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                              >
                                {formatDisplayDateTime(bal.updatedAt, locale)}
                              </td>
                              {canAdjust ? (
                                <td
                                  data-label={t("table.actions")}
                                  className="text-end whitespace-nowrap"
                                >
                                  <Button asChild size="xs" variant="outline">
                                    <Link href={branchAdjustHref}>
                                      {t("inventory.balances.adjustButton")}
                                    </Link>
                                  </Button>
                                </td>
                              ) : null}
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </>
              )}
            </CardContent>
          </Card>

          {/* 6. Packaging & Unit Conversions */}
          <Card variant="worklist" data-testid="product-conversions-section">
            <CardHeader className="flex-row flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)]">
              <CardTitle>{t("detailNav.packagingAndUnits")}</CardTitle>
              {derivedConversionPreview ? (
                <span className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                  {t("catalog.inspector.derivedPackagePrice")}:{" "}
                  <strong className="font-semibold">{derivedConversionPreview}</strong>
                </span>
              ) : null}
            </CardHeader>
            <CardContent className="p-0">
              <h3 id="conversions-heading" className="sr-only">
                {t("catalog.inspector.conversionsTitle")}
              </h3>
              <ResponsiveTableWrapper headingId="conversions-heading" mode="stack" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t("table.unit")}</th>
                      <th>{t("catalog.inspector.factorToBase")}</th>
                      <th className="text-end">{t("catalog.inspector.optionalUnitPrice")}</th>
                      <th>{t("common.default")}</th>
                      {canWrite ? <th className="text-end">{t("table.actions")}</th> : null}
                    </tr>
                  </thead>
                  <tbody>
                    {detail.unitConversions.length === 0 ? (
                      <tr>
                        <td colSpan={canWrite ? 5 : 4} className="text-[var(--text-secondary)]">
                          {t("detailNav.noUnitConversions")}
                        </td>
                      </tr>
                    ) : (
                      detail.unitConversions.map((conv) => (
                        <tr key={conv.id}>
                          <td data-label={t("table.unit")} data-stack-primary>
                            <span className="font-mono font-semibold">{conv.unitCode}</span> —{" "}
                            {conv.unitName}
                          </td>
                          <td
                            data-label={t("catalog.inspector.factorToBase")}
                            className="erp-type-table-cell whitespace-nowrap tabular-nums"
                          >
                            {formatConversionFactorDisplay(conv.factorToBase)} {detail.baseUnitCode}
                          </td>
                          <td
                            data-label={t("catalog.inspector.optionalUnitPrice")}
                            className="erp-type-table-cell text-end whitespace-nowrap tabular-nums"
                          >
                            {conv.defaultUnitPrice
                              ? formatMoneyDisplay(conv.defaultUnitPrice, currencyScale, currency)
                              : t("catalog.inspector.derivedFromBase")}
                          </td>
                          <td data-label={t("common.default")}>
                            <div className="flex flex-wrap gap-1">
                              {conv.isDefaultSaleUnit ? (
                                <StatusBadge
                                  status="INFO"
                                  label={t("cash.dailyClosingUi.colSales")}
                                />
                              ) : null}
                              {conv.isDefaultPurchaseUnit ? (
                                <StatusBadge status="INFO" label={t("status.PURCHASE")} />
                              ) : null}
                              {!conv.isDefaultSaleUnit && !conv.isDefaultPurchaseUnit ? (
                                <span className="erp-type-caption text-[var(--text-muted)]">—</span>
                              ) : null}
                            </div>
                          </td>
                          {canWrite ? (
                            <td
                              data-label={t("table.actions")}
                              className="text-end whitespace-nowrap"
                            >
                              <Button
                                type="button"
                                size="xs"
                                variant="ghost"
                                disabled={saveConversionsMutation.isPending}
                                onClick={() => handleRemoveConversion(conv.unitId)}
                                aria-label={`${t("actions.remove")}: ${conv.unitCode}`}
                              >
                                <Trash2 className="size-3 shrink-0" aria-hidden="true" />
                              </Button>
                            </td>
                          ) : null}
                        </tr>
                      ))
                    )}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>

              {canWrite ? (
                <form
                  onSubmit={handleSaveConversionSubmit}
                  className="grid gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:grid-cols-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="conv-unit">{t("catalog.inspector.alternateUnitLabel")}</Label>
                    <Select
                      id="conv-unit"
                      value={convUnitId}
                      onChange={(event) => {
                        const nextUnitId = event.target.value;
                        setConvUnitId(nextUnitId);
                        const match = detail.unitConversions.find(
                          (entry) => entry.unitId === nextUnitId,
                        );
                        if (match) {
                          setConvFactor(match.factorToBase);
                          setConvPrice(match.defaultUnitPrice ?? "");
                          setConvDefaultSale(match.isDefaultSaleUnit);
                          setConvDefaultPurchase(match.isDefaultPurchaseUnit);
                        }
                      }}
                      required
                    >
                      <option value="">{t("catalog.inspector.selectUnitOption")}</option>
                      {units
                        .filter((u) => u.id !== detail.baseUnitId)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} — {u.name}
                          </option>
                        ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="conv-factor">
                      {t("catalog.inspector.factorInputLabel", {
                        baseUnitCode: detail.baseUnitCode,
                      })}
                    </Label>
                    <Input
                      id="conv-factor"
                      value={convFactor}
                      onChange={(event) => setConvFactor(event.target.value)}
                      placeholder={t("catalog.inspector.factorPlaceholder")}
                      className="font-sans tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="conv-price">
                      {t("catalog.inspector.unitPriceOptionalLabel")}
                    </Label>
                    <Input
                      id="conv-price"
                      value={convPrice}
                      onChange={(event) => setConvPrice(event.target.value)}
                      placeholder="72000"
                      className="font-sans tabular-nums"
                    />
                  </div>

                  <div className="flex flex-wrap items-center justify-between gap-2 pt-0.5 sm:col-span-3">
                    <div className="flex flex-wrap items-center gap-4">
                      <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                        <Checkbox
                          id="conv-default-sale"
                          checked={convDefaultSale}
                          onChange={(event) => setConvDefaultSale(event.target.checked)}
                        />
                        <span>
                          {t("common.default")} ({t("cash.dailyClosingUi.colSales")})
                        </span>
                      </label>
                      <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                        <Checkbox
                          id="conv-default-purchase"
                          checked={convDefaultPurchase}
                          onChange={(event) => setConvDefaultPurchase(event.target.checked)}
                        />
                        <span>
                          {t("common.default")} ({t("status.PURCHASE")})
                        </span>
                      </label>
                    </div>
                    <Button type="submit" size="sm" disabled={saveConversionsMutation.isPending}>
                      {saveConversionsMutation.isPending
                        ? t("actions.saving")
                        : t("catalog.inspector.saveConversionButton")}
                    </Button>
                  </div>
                </form>
              ) : null}
            </CardContent>
          </Card>

          {/* 8a. Linked Suppliers */}
          {canReadSuppliers ? (
            <Card variant="worklist" data-testid="product-suppliers-section">
              <CardHeader className="border-b border-[var(--border-subtle)]">
                <CardTitle>{t("detailNav.linkedSuppliers")}</CardTitle>
              </CardHeader>
              <CardContent className="p-0">
                <h3 id="product-suppliers-heading" className="sr-only">
                  {t("detailNav.linkedSuppliers")}
                </h3>
                <ResponsiveTableWrapper headingId="product-suppliers-heading" mode="stack" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.supplier")}</th>
                        <th>{t("table.vendorSku")}</th>
                        <th className="text-end">{t("table.lastCost")}</th>
                        <th className="text-end">{t("table.lead")}</th>
                        <th>{t("table.preferred")}</th>
                        {canWriteSuppliers ? (
                          <th className="text-end">{t("table.actions")}</th>
                        ) : null}
                      </tr>
                    </thead>
                    <tbody>
                      {suppliers.length === 0 ? (
                        <tr>
                          <td
                            colSpan={canWriteSuppliers ? 6 : 5}
                            className="text-[var(--text-secondary)]"
                          >
                            {t("catalog.inspector.noSuppliers")}
                          </td>
                        </tr>
                      ) : (
                        suppliers.map((link) => (
                          <tr key={link.id}>
                            <td data-label={t("table.supplier")} data-stack-primary>
                              <span className="min-w-0">
                                <span className="erp-type-table-cell font-mono font-semibold">
                                  {link.supplierCode}
                                </span>{" "}
                                — {link.supplierName}
                              </span>
                            </td>
                            <td
                              data-label={t("table.vendorSku")}
                              className="erp-type-table-cell font-mono"
                            >
                              {link.supplierProductCode ?? "—"}
                            </td>
                            <td
                              data-label={t("table.lastCost")}
                              className="erp-type-table-cell text-end whitespace-nowrap tabular-nums"
                            >
                              {link.lastPurchasePrice
                                ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                                : "—"}
                            </td>
                            <td
                              data-label={t("table.lead")}
                              className="erp-type-table-cell text-end whitespace-nowrap tabular-nums"
                            >
                              {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                                ? t("common.daysShort", { days: link.leadTimeDays })
                                : "—"}
                            </td>
                            <td data-label={t("table.preferred")}>
                              {link.isPreferred ? (
                                <StatusBadge status="ACTIVE" label={t("table.preferred")} />
                              ) : (
                                <span className="erp-type-table-cell text-[var(--text-muted)]">
                                  {t("common.no")}
                                </span>
                              )}
                            </td>
                            {canWriteSuppliers ? (
                              <td
                                data-label={t("table.actions")}
                                className="text-end whitespace-nowrap"
                              >
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="outline"
                                    disabled={togglePreferredSupplierMutation.isPending}
                                    onClick={() =>
                                      togglePreferredSupplierMutation.mutate({
                                        supplierId: link.supplierId,
                                        nextPreferred: !link.isPreferred,
                                      })
                                    }
                                    title={t("catalog.inspector.togglePreferredTitle")}
                                    aria-label={t("catalog.inspector.togglePreferredTitle")}
                                  >
                                    <Star className="size-3 shrink-0" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="xs"
                                    variant="ghost"
                                    disabled={unlinkSupplierMutation.isPending}
                                    onClick={() => unlinkSupplierMutation.mutate(link.supplierId)}
                                    title={t("catalog.inspector.unlinkSupplierTitle")}
                                    aria-label={t("catalog.inspector.unlinkSupplierTitle")}
                                  >
                                    <Trash2 className="size-3 shrink-0" aria-hidden="true" />
                                  </Button>
                                </div>
                              </td>
                            ) : null}
                          </tr>
                        ))
                      )}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {canWriteSuppliers ? (
                  <form
                    onSubmit={(event) => {
                      event.preventDefault();
                      linkSupplierMutation.mutate();
                    }}
                    className="grid gap-2.5 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] p-3.5 sm:grid-cols-2"
                  >
                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <Label htmlFor="link-sup-id">
                        {t("catalog.inspector.linkSupplierLabel")}
                      </Label>
                      <Select
                        id="link-sup-id"
                        value={linkSupplierId}
                        onChange={(event) => setLinkSupplierId(event.target.value)}
                        required
                      >
                        <option value="">{t("catalog.inspector.selectSupplierOption")}</option>
                        {(catalogSuppliersQuery.data ?? []).map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.code} — {sup.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-sku">{t("common.vendorSkuOptional")}</Label>
                      <Input
                        id="link-sup-sku"
                        value={linkSupplierCode}
                        onChange={(event) => setLinkSupplierCode(event.target.value)}
                        placeholder="YEW-SKU-01"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-price">{t("catalog.lastPurchaseCostLabel")}</Label>
                      <Input
                        id="link-sup-price"
                        value={linkLastPurchasePrice}
                        onChange={(event) => setLinkLastPurchasePrice(event.target.value)}
                        placeholder="500.0000"
                        className="font-sans tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-lead">
                        {t("catalog.leadTimeDaysOptionalLabel")}
                      </Label>
                      <Input
                        id="link-sup-lead"
                        value={linkLeadTimeDays}
                        onChange={(event) => setLinkLeadTimeDays(event.target.value)}
                        placeholder="3"
                        className="font-sans tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2 pt-1 pb-1 sm:pt-5">
                      <Checkbox
                        id="link-sup-preferred"
                        checked={linkIsPreferred}
                        onChange={(event) => setLinkIsPreferred(event.target.checked)}
                      />
                      <Label htmlFor="link-sup-preferred">
                        {t("actions.setPreferredSupplier")}
                      </Label>
                    </div>
                    <div className="flex justify-end sm:col-span-2">
                      <Button type="submit" size="sm" disabled={linkSupplierMutation.isPending}>
                        {linkSupplierMutation.isPending
                          ? t("actions.linking")
                          : t("catalog.inspector.linkSupplierLabel")}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>

        {/* Right Side Column: Image/Attachments & Metadata */}
        <div className="space-y-3.5">
          {/* 7. Product Image & Attachments */}
          <Card variant="surface" data-testid="product-attachments-section">
            <CardHeader className="border-b border-[var(--border-subtle)]">
              <CardTitle className="flex items-center gap-1.5">
                <Paperclip
                  className="size-3.5 shrink-0 text-[var(--text-muted)]"
                  aria-hidden="true"
                />
                <span>{t("detailNav.attachments")}</span>
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              {detail.attachment ? (
                <div className="space-y-2.5">
                  {showImagePreview && attachmentPreviewQuery.data ? (
                    <div className="overflow-hidden rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)]">
                      {/* eslint-disable-next-line @next/next/no-img-element */}
                      <img
                        src={attachmentPreviewQuery.data}
                        alt={prodLabel.primary}
                        loading="lazy"
                        decoding="async"
                        onError={() => setImagePreviewFailedId(detail.attachment?.id ?? null)}
                        className="max-h-56 w-full object-contain"
                      />
                    </div>
                  ) : showImagePreview && attachmentPreviewQuery.isLoading ? (
                    <div
                      role="status"
                      aria-busy="true"
                      aria-label={t("actions.loading")}
                      data-testid="product-attachment-preview-skeleton"
                      className="erp-skeleton-pulse h-44 w-full rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]"
                    />
                  ) : (
                    <div className="flex items-center gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-subtle)] px-3 py-4 text-[var(--text-muted)]">
                      <ImageIcon className="size-5 shrink-0" aria-hidden="true" />
                      <div className="min-w-0">
                        <p className="erp-type-table-cell truncate font-mono text-[var(--text-primary)]">
                          {detail.attachment.filename}
                        </p>
                        <p className="erp-type-caption text-[var(--text-muted)]">
                          {detail.attachment.mimeType} ·{" "}
                          {(detail.attachment.byteSize / 1024).toFixed(1)} KB
                        </p>
                      </div>
                    </div>
                  )}

                  {showImagePreview ? (
                    <p className="erp-type-caption truncate font-mono text-[var(--text-secondary)]">
                      {detail.attachment.filename} ({(detail.attachment.byteSize / 1024).toFixed(1)}{" "}
                      KB)
                    </p>
                  ) : null}

                  <div className="flex flex-wrap items-center gap-1.5">
                    <Button
                      type="button"
                      size="xs"
                      variant="outline"
                      onClick={() => {
                        if (detail.attachment) {
                          void handleDownloadAttachment(detail.attachment.id);
                        }
                      }}
                    >
                      <Download className="me-1 size-3 shrink-0" aria-hidden="true" />
                      <span>{t("detailNav.downloadAttachment")}</span>
                    </Button>
                    {attachmentPreviewQuery.data ? (
                      <Button asChild size="xs" variant="ghost">
                        <a
                          href={attachmentPreviewQuery.data}
                          target="_blank"
                          rel="noopener noreferrer"
                        >
                          <ExternalLink className="me-1 size-3 shrink-0" aria-hidden="true" />
                          <span>{t("detailNav.openAttachment")}</span>
                        </a>
                      </Button>
                    ) : null}
                    {canWrite ? (
                      <Button
                        type="button"
                        size="xs"
                        variant="ghost"
                        disabled={updateAttachmentMutation.isPending}
                        onClick={() => updateAttachmentMutation.mutate(null)}
                      >
                        <Trash2 className="me-1 size-3 shrink-0" aria-hidden="true" />
                        <span>{t("actions.remove")}</span>
                      </Button>
                    ) : null}
                  </div>
                </div>
              ) : (
                <p className="erp-type-body text-[var(--text-secondary)]">
                  {t("detailNav.noAttachments")}
                </p>
              )}

              {canWrite ? (
                <div className="space-y-1.5 border-t border-[var(--border-subtle)] pt-3">
                  <Label htmlFor="detail-prod-attachment">
                    {detail.attachment
                      ? t("catalog.inspector.replaceAttachment")
                      : t("catalog.inspector.uploadAttachment")}
                  </Label>
                  <Input
                    id="detail-prod-attachment"
                    type="file"
                    accept="image/*,application/pdf"
                    disabled={isUploadingAttachment || updateAttachmentMutation.isPending}
                    onChange={(event) => {
                      const file = event.target.files?.[0];
                      if (file) {
                        void handleUploadAttachment(file);
                      }
                    }}
                  />
                  {isUploadingAttachment ? (
                    <UploadProgressBar
                      percent={uploadProgress}
                      label={t("actions.uploadingProgress", { percent: uploadProgress })}
                      testId="product-attachment-upload-progress"
                    />
                  ) : null}
                </div>
              ) : null}
            </CardContent>
          </Card>

          {/* 8b. Record Metadata */}
          <Card variant="surface" data-testid="product-metadata-section">
            <CardHeader className="border-b border-[var(--border-subtle)]">
              <CardTitle>{t("detailNav.metadata")}</CardTitle>
            </CardHeader>
            <CardContent className="pt-3">
              <dl className="space-y-2.5">
                <DetailField
                  label={t("detailNav.recordId")}
                  value={<span className="erp-type-caption break-all">{detail.id}</span>}
                  mono
                />
                <DetailField
                  label={t("detailNav.createdAt")}
                  value={formatDisplayDateTime(detail.createdAt, locale)}
                />
                <DetailField
                  label={t("detailNav.updatedAt")}
                  value={formatDisplayDateTime(detail.updatedAt, locale)}
                />
                <DetailField
                  label={t("detailNav.archivedAt")}
                  value={detail.archivedAt ? formatDisplayDateTime(detail.archivedAt, locale) : "—"}
                />
              </dl>
            </CardContent>
          </Card>
        </div>
      </div>
    </div>
  );
}
