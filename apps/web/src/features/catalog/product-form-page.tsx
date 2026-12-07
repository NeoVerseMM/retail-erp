"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Paperclip, ScanBarcode, Trash2 } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { EmptyState, PageHeader, TableSkeleton, UploadProgressBar } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { BARCODE_MAX_LENGTH, validateBarcodeInput } from "@/features/pos/barcode-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { isValidQuantityInput } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import {
  buildProductEditDraft,
  HttpStatusError,
  isNotFoundError,
  isProductEditDirty,
  uploadAndVerifyProductAttachment,
  type ProductDetailRow,
  type ProductFormDraft,
} from "./product-helpers";

const BarcodeScannerModal = dynamic(
  () => import("@/components/barcode-scanner-modal").then((mod) => mod.BarcodeScannerModal),
  { ssr: false },
);

export interface ProductFormPageProps {
  readonly mode: "create" | "edit";
  readonly productId?: string;
}

const DEFAULT_CREATE_DRAFT: ProductFormDraft = {
  sku: "",
  name: "",
  nameSecondary: "",
  barcode: "",
  categoryId: "",
  brandId: "",
  baseUnitId: "",
  defaultSellingPrice: "",
  taxRate: "0.00",
  isTaxExempt: false,
  reorderLevel: "10",
  isActive: true,
};

export function ProductFormPage({ mode, productId }: ProductFormPageProps) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canWrite = hasPermission("products.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/catalog");
  const detailHref = productId
    ? appendReturnTo(`/admin/catalog/${encodeURIComponent(productId)}`, listReturnTo)
    : listReturnTo;
  const backHref = mode === "edit" ? detailHref : listReturnTo;

  const [createDraft, setCreateDraft] = useState<ProductFormDraft>(DEFAULT_CREATE_DRAFT);
  const [editDraftOverride, setEditDraftOverride] = useState<{
    readonly productId: string;
    readonly draft: ProductFormDraft;
  } | null>(null);
  const [attachmentOverride, setAttachmentOverride] = useState<{
    readonly id: string | null;
    readonly filename: string | null;
  } | null>(null);
  const [isUploadingAttachment, setIsUploadingAttachment] = useState(false);
  const [scannerOpen, setScannerOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCategories")));
      }
      return data;
    },
  });

  const brandsQuery = useQuery({
    queryKey: ["brands"],
    enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/brands");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.loadBrands")));
      }
      return data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadUnits")));
      }
      return data;
    },
  });

  const productDetailQuery = useQuery({
    queryKey: ["product-detail", productId],
    enabled: mode === "edit" && Boolean(productId) && canWrite,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/products/{id}", {
        params: { path: { id: productId! } },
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

  const categories = categoriesQuery.data ?? [];
  const brands = brandsQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const detail: ProductDetailRow | undefined = productDetailQuery.data;

  const activeDraft: ProductFormDraft =
    mode === "edit" && detail
      ? editDraftOverride?.productId === detail.id
        ? editDraftOverride.draft
        : buildProductEditDraft(detail)
      : createDraft;

  const effectiveBaseUnitId =
    mode === "create" ? activeDraft.baseUnitId || units[0]?.id || "" : activeDraft.baseUnitId;

  function patchDraft(patch: Partial<ProductFormDraft>): void {
    if (mode === "edit" && detail) {
      setEditDraftOverride((prev) => {
        const base = prev?.productId === detail.id ? prev.draft : buildProductEditDraft(detail);
        return { productId: detail.id, draft: { ...base, ...patch } };
      });
      return;
    }
    setCreateDraft((prev) => ({ ...prev, ...patch }));
  }

  const [createIdempotency] = useState(() => new PayloadIdempotencyTracker());
  const [uploadProgress, setUploadProgress] = useState(0);
  const submitLock = useSubmitLock();

  const createMutation = useMutation({
    mutationFn: async () => {
      const trimmedSku = activeDraft.sku.trim();
      const trimmedName = activeDraft.name.trim();
      if (!trimmedSku || !trimmedName) {
        throw new Error(t("catalog.errors.skuNameRequired"));
      }
      const barcodeCheck = validateBarcodeInput(activeDraft.barcode);
      if (!barcodeCheck.valid) {
        throw new Error(t("errors.invalidBarcodeLength"));
      }
      const normalizedReorder = activeDraft.reorderLevel.trim() || "0";
      if (!isValidQuantityInput(normalizedReorder)) {
        throw new Error(t("catalog.errors.invalidReorderLevel"));
      }
      const body = {
        sku: trimmedSku,
        barcode: barcodeCheck.normalized,
        name: trimmedName,
        nameSecondary: activeDraft.nameSecondary.trim() || null,
        categoryId: activeDraft.categoryId || null,
        brandId: activeDraft.brandId || null,
        baseUnitId: effectiveBaseUnitId,
        defaultSellingPrice: activeDraft.defaultSellingPrice.trim(),
        taxRate: activeDraft.isTaxExempt ? "0.00" : activeDraft.taxRate.trim() || "0.00",
        isTaxExempt: activeDraft.isTaxExempt,
        reorderLevel: normalizedReorder,
        attachmentId: attachmentOverride?.id ?? null,
      };
      const { data, error } = await apiClient.POST("/api/v1/products", {
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: createIdempotency.getKey("create-product", body),
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createProduct")));
      }
      return data;
    },
    onSuccess: (created) => {
      createIdempotency.reset("create-product");
      const message = t("catalog.messages.createdProduct", {
        sku: created.sku,
        name: created.name,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["products-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-invoice-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-po"] });
      router.push(listReturnTo);
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createProduct"));
    },
  });

  const updateMutation = useMutation({
    mutationFn: async (original: ProductDetailRow) => {
      const trimmedSku = activeDraft.sku.trim();
      const trimmedName = activeDraft.name.trim();
      if (!trimmedSku || !trimmedName) {
        throw new Error(t("catalog.errors.skuNameRequired"));
      }
      const barcodeCheck = validateBarcodeInput(activeDraft.barcode);
      if (!barcodeCheck.valid) {
        throw new Error(t("errors.invalidBarcodeLength"));
      }
      const trimmedReorder = activeDraft.reorderLevel.trim() || "0";
      if (!isValidQuantityInput(trimmedReorder)) {
        throw new Error(t("catalog.errors.invalidReorderLevel"));
      }
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: original.id } },
        body: {
          sku: trimmedSku,
          name: trimmedName,
          nameSecondary: activeDraft.nameSecondary.trim() || null,
          barcode: barcodeCheck.normalized,
          categoryId: activeDraft.categoryId || null,
          brandId: activeDraft.brandId || null,
          ...(activeDraft.baseUnitId && activeDraft.baseUnitId !== original.baseUnitId
            ? { baseUnitId: activeDraft.baseUnitId }
            : {}),
          defaultSellingPrice: activeDraft.defaultSellingPrice.trim(),
          taxRate: activeDraft.taxRate.trim() || "0.00",
          isTaxExempt: activeDraft.isTaxExempt,
          reorderLevel: trimmedReorder,
          isActive: activeDraft.isActive,
          ...(attachmentOverride !== null ? { attachmentId: attachmentOverride.id } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updateProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      const message = t("catalog.messages.updatedProduct", {
        sku: updated.sku,
        name: updated.name,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["products-invoice-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-po"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
      router.push(detailHref);
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateProduct"));
    },
  });

  async function handleFileUpload(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingAttachment(true);
    setUploadProgress(0);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, t, {
        onProgress: setUploadProgress,
      });
      setAttachmentOverride({ id: uploaded.id, filename: uploaded.filename });
      pushToast({
        title: t("catalog.messages.uploadedFile", { filename: uploaded.filename }),
        variant: "success",
      });
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.uploadAttachment"));
    } finally {
      setIsUploadingAttachment(false);
    }
  }

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    if (mode === "edit") {
      if (detail) {
        triggerLockedMutation(submitLock, updateMutation.isPending, (release) => {
          updateMutation.mutate(detail, { onSettled: release });
        });
      }
      return;
    }
    triggerLockedMutation(submitLock, createMutation.isPending, (release) => {
      createMutation.mutate(undefined, { onSettled: release });
    });
  }

  const baseBreadcrumbs = [
    { label: t("nav.catalog"), href: listReturnTo },
    { label: t("common.products"), href: listReturnTo },
  ];

  if (!canWrite) {
    return (
      <div className="space-y-3" data-testid="product-form-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[
            ...baseBreadcrumbs,
            { label: mode === "create" ? t("actions.newProduct") : t("actions.edit") },
          ]}
          title={mode === "create" ? t("actions.createProduct") : t("detailNav.editRecord")}
        />
        <PermissionDeniedAlert
          permission="products.write"
          title={t("detailNav.unauthorizedTitle")}
        />
        <div>
          <Button asChild variant="outline" size="sm">
            <Link href={backHref}>{t("actions.back")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (mode === "edit" && productDetailQuery.isLoading) {
    return (
      <div className="space-y-3" data-testid="product-form-page">
        <PageHeader
          backHref={backHref}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.loadingRecord") }]}
          title={t("detailNav.loadingRecord")}
        />
        <TableSkeleton rows={6} columns={3} label={t("actions.loading")} />
      </div>
    );
  }

  if (mode === "edit" && productDetailQuery.isError) {
    const notFound = isNotFoundError(productDetailQuery.error);
    return (
      <div className="space-y-3" data-testid="product-form-page">
        <PageHeader
          backHref={listReturnTo}
          breadcrumbs={[
            ...baseBreadcrumbs,
            { label: notFound ? t("detailNav.notFoundTitle") : t("detailNav.editRecord") },
          ]}
          title={notFound ? t("detailNav.notFoundTitle") : t("catalog.inspector.loadErrorTitle")}
        />
        {notFound ? (
          <EmptyState
            title={t("detailNav.notFoundTitle")}
            description={t("detailNav.notFoundDescription")}
            secondaryAction={
              <Button asChild variant="outline" size="sm">
                <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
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
                  <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
                </Button>
              </div>
            </AlertDescription>
          </Alert>
        )}
      </div>
    );
  }

  if (mode === "edit" && !detail) {
    return (
      <div className="space-y-3" data-testid="product-form-page">
        <PageHeader
          backHref={listReturnTo}
          breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.notFoundTitle") }]}
          title={t("detailNav.notFoundTitle")}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild variant="outline" size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const editDisplayName = detail
    ? formatBilingualName(detail.name, detail.nameSecondary).primary
    : "";
  const isSubmitting = createMutation.isPending || updateMutation.isPending;
  const isEditDirty =
    mode === "edit" && detail
      ? isProductEditDirty(activeDraft, detail, attachmentOverride?.id)
      : true;

  const currentAttachmentFilename =
    attachmentOverride !== null
      ? attachmentOverride.filename
      : (detail?.attachment?.filename ?? null);

  const formId = mode === "create" ? "catalog-create-product-form" : "catalog-edit-product-form";
  const skuInputId = mode === "create" ? "prod-sku" : "edit-prod-sku";
  const nameInputId = mode === "create" ? "prod-name" : "edit-prod-name";
  const nameSecondaryInputId =
    mode === "create" ? "prod-name-secondary" : "edit-prod-name-secondary";
  const barcodeInputId = mode === "create" ? "prod-barcode" : "inspector-barcode-input";
  const categoryInputId = mode === "create" ? "prod-category" : "edit-prod-category";
  const brandInputId = mode === "create" ? "prod-brand" : "edit-prod-brand";
  const baseUnitInputId = mode === "create" ? "prod-base-unit" : "edit-prod-base-unit";
  const priceInputId = mode === "create" ? "prod-price" : "edit-prod-price";
  const taxInputId = mode === "create" ? "prod-tax" : "edit-prod-tax";
  const reorderInputId = mode === "create" ? "prod-reorder" : "edit-prod-reorder";

  return (
    <div className="space-y-3" data-testid="product-form-page">
      <PageHeader
        backHref={backHref}
        breadcrumbs={
          mode === "edit" && detail
            ? [
                ...baseBreadcrumbs,
                { label: editDisplayName, href: detailHref },
                { label: t("actions.edit") },
              ]
            : [...baseBreadcrumbs, { label: t("actions.newProduct") }]
        }
        title={
          mode === "edit" && detail
            ? t("detailNav.editItem", { name: editDisplayName })
            : t("actions.createProduct")
        }
        subtitle={
          mode === "edit" && detail
            ? t("catalog.inspector.description", {
                name: detail.sku,
                unitCode: detail.baseUnitCode,
              })
            : t("catalog.createDrawer.description")
        }
      />

      <Card variant="form" className="max-w-4xl">
        <CardContent className="p-4 sm:p-5">
          <form
            id={formId}
            data-testid={mode === "edit" ? "inspector-edit-product-form" : "create-product-form"}
            onSubmit={handleSubmit}
            className="space-y-5"
          >
            {feedbackError ? (
              <Alert variant="destructive" role="alert">
                <AlertTitle>{t("catalog.createDrawer.errorTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}

            {/* Identity & Taxonomy */}
            <section className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                  {t("detailNav.productInfo")}
                </h3>
                {mode === "edit" ? (
                  <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                    <Checkbox
                      id="edit-prod-active"
                      checked={activeDraft.isActive}
                      onChange={(event) => patchDraft({ isActive: event.target.checked })}
                    />
                    <span>{t("catalog.inspector.activeStatusLabel")}</span>
                  </label>
                ) : null}
              </div>

              <div className="grid gap-3 sm:grid-cols-6">
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor={skuInputId}>{t("table.sku")}</Label>
                  <Input
                    id={skuInputId}
                    value={activeDraft.sku}
                    onChange={(event) => patchDraft({ sku: event.target.value })}
                    placeholder={t("catalog.createDrawer.skuPlaceholder")}
                    className="font-mono"
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-4">
                  <Label htmlFor={nameInputId}>{t("catalog.createDrawer.nameLabel")}</Label>
                  <Input
                    id={nameInputId}
                    value={activeDraft.name}
                    onChange={(event) => patchDraft({ name: event.target.value })}
                    placeholder={t("catalog.createDrawer.namePlaceholder")}
                    required
                  />
                </div>

                <div className="space-y-1.5 sm:col-span-3">
                  <Label htmlFor={nameSecondaryInputId}>{t("common.secondaryNameLabel")}</Label>
                  <Input
                    id={nameSecondaryInputId}
                    value={activeDraft.nameSecondary}
                    onChange={(event) => patchDraft({ nameSecondary: event.target.value })}
                    placeholder={t("common.secondaryNamePlaceholder")}
                  />
                </div>

                <div
                  className="space-y-1.5 sm:col-span-3"
                  data-testid={mode === "edit" ? "inspector-barcode-section" : undefined}
                >
                  <Label htmlFor={barcodeInputId}>
                    {mode === "create"
                      ? t("catalog.createDrawer.barcodeLabel")
                      : t("catalog.inspector.barcodeInputLabel")}
                  </Label>
                  <div className="flex items-center gap-1.5">
                    <Input
                      id={barcodeInputId}
                      data-testid={mode === "edit" ? "inspector-barcode-input" : undefined}
                      value={activeDraft.barcode}
                      maxLength={BARCODE_MAX_LENGTH}
                      onChange={(event) => patchDraft({ barcode: event.target.value })}
                      placeholder={
                        mode === "create"
                          ? t("catalog.createDrawer.barcodePlaceholder")
                          : t("catalog.inspector.barcodeInputPlaceholder")
                      }
                      className="min-w-0 flex-1 font-mono"
                    />
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => setScannerOpen(true)}
                      className="shrink-0"
                      data-testid={
                        mode === "create"
                          ? "create-product-scan-barcode-btn"
                          : "inspector-scan-barcode-btn"
                      }
                    >
                      <ScanBarcode className="me-1.5 size-3.5" aria-hidden="true" />
                      <span>{t("actions.scan")}</span>
                    </Button>
                    {mode === "edit" && activeDraft.barcode.length > 0 ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        onClick={() => patchDraft({ barcode: "" })}
                        data-testid="inspector-clear-barcode-btn"
                        className="shrink-0"
                      >
                        {t("actions.clear")}
                      </Button>
                    ) : null}
                  </div>
                </div>

                <div className="min-w-0 space-y-1.5 sm:col-span-2">
                  <Label htmlFor={categoryInputId}>{t("table.category")}</Label>
                  <Select
                    id={categoryInputId}
                    value={activeDraft.categoryId}
                    onChange={(event) => patchDraft({ categoryId: event.target.value })}
                  >
                    <option value="">{t("catalog.products.uncategorized")}</option>
                    {categories.map((catItem) => (
                      <option key={catItem.id} value={catItem.id}>
                        {formatBilingualName(catItem.name, catItem.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5 sm:col-span-2">
                  <Label htmlFor={brandInputId}>{t("table.brand")}</Label>
                  <Select
                    id={brandInputId}
                    value={activeDraft.brandId}
                    onChange={(event) => patchDraft({ brandId: event.target.value })}
                  >
                    <option value="">{t("catalog.products.noBrand")}</option>
                    {brands.map((brand) => (
                      <option key={brand.id} value={brand.id}>
                        {formatBilingualName(brand.name, brand.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>
                </div>

                <div className="min-w-0 space-y-1.5 sm:col-span-2">
                  <Label htmlFor={baseUnitInputId}>{t("catalog.createDrawer.baseUnitLabel")}</Label>
                  <Select
                    id={baseUnitInputId}
                    value={effectiveBaseUnitId}
                    onChange={(event) => patchDraft({ baseUnitId: event.target.value })}
                    required
                  >
                    {units.map((unit) => (
                      <option key={unit.id} value={unit.id}>
                        {unit.code} — {formatBilingualName(unit.name, unit.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>
                  {units.length === 0 ? (
                    <p className="erp-type-helper-text text-[var(--status-warning-fg)]">
                      {t("catalog.createDrawer.noUnitsHint")}
                    </p>
                  ) : null}
                </div>
              </div>
            </section>

            {/* Pricing, Tax & Reorder */}
            <section className="space-y-3 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                  {t("detailNav.pricingSummary")}
                </h3>
                <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                  <Checkbox
                    id={mode === "edit" ? "edit-prod-tax-exempt" : "prod-tax-exempt"}
                    checked={activeDraft.isTaxExempt}
                    onChange={(event) => patchDraft({ isTaxExempt: event.target.checked })}
                  />
                  <span>{t("catalog.inspector.taxExemptLabel")}</span>
                </label>
              </div>

              <div className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1.5">
                  <Label htmlFor={priceInputId}>
                    {t("catalog.createDrawer.sellingPriceLabel", { currency })}
                  </Label>
                  <Input
                    id={priceInputId}
                    value={activeDraft.defaultSellingPrice}
                    onChange={(event) => patchDraft({ defaultSellingPrice: event.target.value })}
                    placeholder="850"
                    className="font-sans tabular-nums"
                    required
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={taxInputId}>{t("catalog.createDrawer.taxRateLabel")}</Label>
                  <Input
                    id={taxInputId}
                    value={activeDraft.taxRate}
                    onChange={(event) => patchDraft({ taxRate: event.target.value })}
                    disabled={activeDraft.isTaxExempt}
                    placeholder="0.00"
                    className="font-sans tabular-nums"
                  />
                </div>

                <div className="space-y-1.5">
                  <Label htmlFor={reorderInputId}>
                    {t("catalog.createDrawer.reorderLevelLabel")}
                  </Label>
                  <Input
                    id={reorderInputId}
                    value={activeDraft.reorderLevel}
                    onChange={(event) => patchDraft({ reorderLevel: event.target.value })}
                    placeholder="10"
                    className="font-sans tabular-nums"
                    required={mode === "edit"}
                  />
                </div>
              </div>
            </section>

            {/* Product Image & Attachment */}
            <section className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="erp-type-subsection-title flex items-center gap-1.5 text-[var(--text-primary)]">
                  <Paperclip className="size-3.5 text-[var(--text-muted)]" aria-hidden="true" />
                  <span>{t("detailNav.productImage")}</span>
                </h3>
                {currentAttachmentFilename ? (
                  <Button
                    type="button"
                    size="xs"
                    variant="ghost"
                    disabled={isUploadingAttachment}
                    onClick={() => setAttachmentOverride({ id: null, filename: null })}
                  >
                    <Trash2 className="me-1 size-3" aria-hidden="true" />
                    <span>{t("actions.remove")}</span>
                  </Button>
                ) : null}
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="prod-attachment">{t("catalog.createDrawer.attachmentLabel")}</Label>
                <Input
                  id="prod-attachment"
                  type="file"
                  accept="image/*,application/pdf"
                  disabled={isUploadingAttachment}
                  onChange={(event) => {
                    const file = event.target.files?.[0];
                    if (file) {
                      void handleFileUpload(file);
                    }
                  }}
                />
                {isUploadingAttachment ? (
                  <UploadProgressBar
                    percent={uploadProgress}
                    label={t("actions.uploadingProgress", { percent: uploadProgress })}
                    testId="product-form-upload-progress"
                  />
                ) : null}
                {currentAttachmentFilename ? (
                  <p className="erp-type-helper-text text-[var(--text-secondary)]">
                    {t("catalog.createDrawer.uploadedPrefix")}{" "}
                    <span className="font-mono">{currentAttachmentFilename}</span>
                  </p>
                ) : null}
              </div>
            </section>

            {/* Footer Action Bar */}
            <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-4">
              <Button asChild type="button" variant="ghost" size="sm">
                <Link href={backHref}>{t("common.cancel")}</Link>
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid={
                  mode === "edit" ? "inspector-save-product-btn" : "product-form-submit-btn"
                }
                disabled={isSubmitting || isUploadingAttachment || !isEditDirty}
              >
                {isSubmitting
                  ? mode === "edit"
                    ? t("actions.saving")
                    : t("actions.creating")
                  : mode === "edit"
                    ? t("actions.saveChanges")
                    : t("actions.createProduct")}
              </Button>
            </div>
          </form>
        </CardContent>
      </Card>

      {scannerOpen ? (
        <BarcodeScannerModal
          open={scannerOpen}
          onClose={() => setScannerOpen(false)}
          mode="assign"
          onScan={(scannedCode) => {
            patchDraft({ barcode: scannedCode });
            pushToast({
              title:
                mode === "edit"
                  ? t("catalog.messages.scannedBarcodeForSave", { barcode: scannedCode })
                  : t("catalog.messages.scannedBarcodeForCreate", { barcode: scannedCode }),
              variant: "info",
            });
            setScannerOpen(false);
          }}
        />
      ) : null}
    </div>
  );
}
