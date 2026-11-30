"use client";

import type { components } from "@retail-erp/api-client";
import { roundMoneyForCurrency, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  Boxes,
  Download,
  Layers,
  Paperclip,
  Plus,
  Ruler,
  ScanBarcode,
  Star,
  Tag,
  Trash2,
} from "lucide-react";
import { useSearchParams } from "next/navigation";
import { Suspense, useState, type FormEvent } from "react";
import { BarcodeScannerModal } from "@/components/barcode-scanner-modal";
import { BARCODE_MAX_LENGTH, validateBarcodeInput } from "@/features/pos/barcode-helpers";
import {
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
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import type { CatalogMessages } from "@/i18n/modules/catalog";
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatEditableDecimal,
  formatMoneyDisplay,
  isValidConversionFactorInput,
  isValidQuantityInput,
} from "@/lib/money";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CatalogTab = "products" | "taxonomy";
type ProductSummaryRow = components["schemas"]["ProductSummaryDto"];
type ProductDetailRow = components["schemas"]["ProductDetailDto"];

interface ProductEditDraft {
  readonly productId: string;
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary: string;
  readonly barcode: string;
  readonly categoryId: string;
  readonly brandId: string;
  readonly baseUnitId: string;
  readonly defaultSellingPrice: string;
  readonly taxRate: string;
  readonly isTaxExempt: boolean;
  readonly reorderLevel: string;
  readonly isActive: boolean;
}

function buildProductEditDraft(detail: ProductDetailRow): ProductEditDraft {
  return {
    productId: detail.id,
    sku: detail.sku,
    name: detail.name,
    nameSecondary: detail.nameSecondary ?? "",
    barcode: detail.barcode ?? "",
    categoryId: detail.categoryId ?? "",
    brandId: detail.brandId ?? "",
    baseUnitId: detail.baseUnitId,
    defaultSellingPrice: formatEditableDecimal(detail.defaultSellingPrice),
    taxRate: formatEditableDecimal(detail.taxRate),
    isTaxExempt: detail.isTaxExempt,
    reorderLevel: formatEditableDecimal(detail.reorderLevel),
    isActive: detail.isActive,
  };
}

function isProductEditDirty(draft: ProductEditDraft, detail: ProductDetailRow): boolean {
  const base = buildProductEditDraft(detail);
  return (
    draft.sku.trim() !== base.sku.trim() ||
    draft.name.trim() !== base.name.trim() ||
    draft.nameSecondary.trim() !== base.nameSecondary.trim() ||
    draft.barcode.trim() !== base.barcode.trim() ||
    draft.categoryId !== base.categoryId ||
    draft.brandId !== base.brandId ||
    draft.baseUnitId !== base.baseUnitId ||
    draft.defaultSellingPrice.trim() !== base.defaultSellingPrice.trim() ||
    draft.taxRate.trim() !== base.taxRate.trim() ||
    draft.isTaxExempt !== base.isTaxExempt ||
    draft.reorderLevel.trim() !== base.reorderLevel.trim() ||
    draft.isActive !== base.isActive
  );
}

function computeGrossMarginPercent(sellingPrice: string, averageCost: string): string | null {
  try {
    const sell = toDecimal(sellingPrice);
    const cost = toDecimal(averageCost);
    if (!sell.gt(0) || !cost.gt(0)) {
      return null;
    }
    const margin = toDecimal(subtractMoney(sell, cost, 4))
      .div(sell)
      .mul(100);
    return margin.toDecimalPlaces(1).toFixed(1);
  } catch {
    return null;
  }
}

async function uploadAndVerifyProductAttachment(
  file: File,
  errors: CatalogMessages["errors"],
): Promise<{ id: string; filename: string }> {
  const { data: presigned, error: presignErr } = await apiClient.POST(
    "/api/v1/attachments/presign",
    {
      body: {
        purpose: "PRODUCT",
        filename: file.name,
        mimeType: file.type || "image/png",
        byteSize: file.size,
      },
    },
  );
  if (presignErr || !presigned) {
    throw new Error(extractApiErrorMessage(presignErr, errors.presignFailed));
  }

  const formData = new FormData();
  for (const [key, value] of Object.entries(presigned.upload.fields)) {
    formData.append(key, value);
  }
  formData.append("file", file);

  const uploadTarget = presigned.upload.uploadUrl.startsWith("/")
    ? `${API_BASE_URL}${presigned.upload.uploadUrl}`
    : presigned.upload.uploadUrl;

  const uploadRes = await fetch(uploadTarget, {
    method: presigned.upload.method,
    body: formData,
  });
  if (!uploadRes.ok) {
    throw new Error(formatMessage(errors.uploadStatusFailed, { status: uploadRes.status }));
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, errors.verifyFailed));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

function CatalogLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={6} label={t.actions.loading} />;
}

export default function CatalogPage() {
  return (
    <Suspense fallback={<CatalogLoadingFallback />}>
      <CatalogRoute />
    </Suspense>
  );
}

function CatalogRoute() {
  const searchParams = useSearchParams();
  const editProductId = searchParams.get("editProductId");
  return (
    <CatalogPageContent key={editProductId ?? "catalog"} initialEditProductId={editProductId} />
  );
}

function CatalogPageContent({
  initialEditProductId,
}: {
  readonly initialEditProductId: string | null;
}) {
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const cat = t.modules.catalog;
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canRead = hasPermission("products.read");
  const canWrite = hasPermission("products.write");
  const canReadSuppliers = hasPermission("purchases.read");
  const canWriteSuppliers = hasPermission("purchases.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();

  const [activeTab, setActiveTab] = useState<CatalogTab>("products");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [productsPage, setProductsPage] = useState(1);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(initialEditProductId);
  const [selectedTaxonomyDetail, setSelectedTaxonomyDetail] = useState<
    | { readonly kind: "category"; readonly name: string; readonly nameSecondary?: string | null }
    | { readonly kind: "brand"; readonly name: string; readonly nameSecondary?: string | null }
    | {
        readonly kind: "unit";
        readonly code: string;
        readonly name: string;
        readonly nameSecondary?: string | null;
        readonly allowsDecimal: boolean;
      }
    | null
  >(null);
  const [recentCreatedProducts, setRecentCreatedProducts] = useState<readonly ProductSummaryRow[]>(
    [],
  );

  // Create Product Form state
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [productName, setProductName] = useState("");
  const [productNameSecondary, setProductNameSecondary] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [baseUnitId, setBaseUnitId] = useState("");
  const [defaultSellingPrice, setDefaultSellingPrice] = useState("");
  const [taxRate, setTaxRate] = useState("0.00");
  const [reorderLevel, setReorderLevel] = useState("10");
  const [createAttachmentId, setCreateAttachmentId] = useState<string | null>(null);
  const [createAttachmentFilename, setCreateAttachmentFilename] = useState<string | null>(null);
  const [isUploadingProductAttachment, setIsUploadingProductAttachment] = useState(false);

  // Product Supplier Link Form state
  const [linkSupplierId, setLinkSupplierId] = useState("");
  const [linkSupplierCode, setLinkSupplierCode] = useState("");
  const [linkLastPurchasePrice, setLinkLastPurchasePrice] = useState("");
  const [linkLeadTimeDays, setLinkLeadTimeDays] = useState("");
  const [linkIsPreferred, setLinkIsPreferred] = useState(false);

  // Packaging Unit Conversion Form state
  const [convUnitId, setConvUnitId] = useState("");
  const [convFactor, setConvFactor] = useState("");
  const [convPrice, setConvPrice] = useState("");

  // Product update draft & scanner state
  const [productEditDraft, setProductEditDraft] = useState<ProductEditDraft | null>(null);
  const [scannerTarget, setScannerTarget] = useState<"create" | "edit" | null>(null);

  // Taxonomy Form state
  const [newCategoryName, setNewCategoryName] = useState("");
  const [newCategoryNameSecondary, setNewCategoryNameSecondary] = useState("");
  const [newBrandName, setNewBrandName] = useState("");
  const [newBrandNameSecondary, setNewBrandNameSecondary] = useState("");
  const [newUnitCode, setNewUnitCode] = useState("");
  const [newUnitName, setNewUnitName] = useState("");
  const [newUnitNameSecondary, setNewUnitNameSecondary] = useState("");
  const [newUnitAllowsDecimal, setNewUnitAllowsDecimal] = useState(false);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/categories");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadCategories));
      }
      return data;
    },
  });

  const brandsQuery = useQuery({
    queryKey: ["brands"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/brands");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadBrands));
      }
      return data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadUnits));
      }
      return data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products", searchTerm, categoryFilter, productsPage],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: {
          query: {
            page: productsPage,
            limit: 25,
            sortOrder: "asc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
            ...(categoryFilter ? { categoryId: categoryFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadProducts));
      }
      return data;
    },
  });

  const productDetailQuery = useQuery({
    queryKey: ["product-detail", selectedProductId],
    enabled: Boolean(selectedProductId) && canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products/{id}", {
        params: { path: { id: selectedProductId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadProductDetail));
      }
      return data;
    },
  });

  const productSuppliersQuery = useQuery({
    queryKey: ["product-suppliers", selectedProductId],
    enabled: Boolean(selectedProductId) && canRead && canReadSuppliers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products/{id}/suppliers", {
        params: { path: { id: selectedProductId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadLinkedSuppliers));
      }
      return data;
    },
  });

  const catalogSuppliersQuery = useQuery({
    queryKey: ["suppliers-catalog"],
    enabled: Boolean(selectedProductId) && canWriteSuppliers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.loadSuppliers));
      }
      return data.data;
    },
  });

  const effectiveBaseUnitId = baseUnitId || unitsQuery.data?.[0]?.id || "";

  const createProductMutation = useMutation({
    mutationFn: async () => {
      const normalizedReorder = reorderLevel.trim() || "0";
      if (!isValidQuantityInput(normalizedReorder)) {
        throw new Error(cat.errors.invalidReorderLevel);
      }
      const { data, error } = await apiClient.POST("/api/v1/products", {
        body: {
          sku: sku.trim(),
          barcode: barcode.trim() || null,
          name: productName.trim(),
          nameSecondary: productNameSecondary.trim() || null,
          categoryId: categoryId || null,
          brandId: brandId || null,
          baseUnitId: effectiveBaseUnitId,
          defaultSellingPrice: defaultSellingPrice.trim(),
          taxRate: taxRate.trim() || "0.00",
          isTaxExempt: false,
          reorderLevel: normalizedReorder,
          attachmentId: createAttachmentId,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.createProduct));
      }
      return data;
    },
    onSuccess: (created) => {
      setSku("");
      setBarcode("");
      setProductName("");
      setProductNameSecondary("");
      setDefaultSellingPrice("");
      setCreateAttachmentId(null);
      setCreateAttachmentFilename(null);
      setCreateDrawerOpen(false);
      setFeedbackError(null);
      setRecentCreatedProducts((prev) => [
        created,
        ...prev.filter((item) => item.id !== created.id),
      ]);
      const message = formatMessage(cat.messages.createdProduct, {
        sku: created.sku,
        name: created.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.createProduct);
    },
  });

  const saveConversionMutation = useMutation({
    mutationFn: async () => {
      if (!productDetailQuery.data || !convUnitId || !convFactor.trim()) {
        throw new Error(cat.errors.selectConversionUnit);
      }
      if (!isValidConversionFactorInput(convFactor.trim())) {
        throw new Error(cat.errors.invalidConversionFactor);
      }

      const existing = productDetailQuery.data.unitConversions.map((entry) => ({
        unitId: entry.unitId,
        factorToBase: entry.factorToBase,
        defaultUnitPrice: entry.defaultUnitPrice,
        isDefaultSaleUnit: entry.isDefaultSaleUnit,
        isDefaultPurchaseUnit: entry.isDefaultPurchaseUnit,
      }));

      const existingEntry = existing.find((entry) => entry.unitId === convUnitId);
      const nextList = [
        ...existing.filter((entry) => entry.unitId !== convUnitId),
        {
          unitId: convUnitId,
          factorToBase: convFactor.trim(),
          defaultUnitPrice: convPrice.trim() ? convPrice.trim() : null,
          isDefaultSaleUnit: existingEntry?.isDefaultSaleUnit ?? false,
          isDefaultPurchaseUnit: existingEntry?.isDefaultPurchaseUnit ?? false,
        },
      ];

      const { data, error } = await apiClient.PUT("/api/v1/products/{id}/unit-conversions", {
        params: { path: { id: productDetailQuery.data.id } },
        body: { conversions: nextList },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.saveConversion));
      }
      return data;
    },
    onSuccess: () => {
      setConvUnitId("");
      setConvFactor("");
      setConvPrice("");
      setFeedbackError(null);
      const message = cat.messages.savedConversions;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.saveConversion);
    },
  });

  const createCategoryMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/categories", {
        body: {
          name: newCategoryName.trim(),
          nameSecondary: newCategoryNameSecondary.trim() || null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.createCategory));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setFeedbackError(null);
      const message = formatMessage(cat.messages.createdCategory, { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.createCategory);
    },
  });

  const createBrandMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/brands", {
        body: {
          name: newBrandName.trim(),
          nameSecondary: newBrandNameSecondary.trim() || null,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.createBrand));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewBrandName("");
      setNewBrandNameSecondary("");
      setFeedbackError(null);
      const message = formatMessage(cat.messages.createdBrand, { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["brands"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.createBrand);
    },
  });

  const createUnitMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/units", {
        body: {
          code: newUnitCode.trim().toUpperCase(),
          name: newUnitName.trim(),
          nameSecondary: newUnitNameSecondary.trim() || null,
          allowsDecimal: newUnitAllowsDecimal,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.createUnit));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewUnitCode("");
      setNewUnitName("");
      setNewUnitNameSecondary("");
      setNewUnitAllowsDecimal(false);
      setFeedbackError(null);
      const message = formatMessage(cat.messages.createdUnit, {
        code: created.code,
        name: created.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.createUnit);
    },
  });

  const updateProductMutation = useMutation({
    mutationFn: async (input: {
      readonly draft: ProductEditDraft;
      readonly original: ProductDetailRow;
    }) => {
      const { draft, original } = input;
      const trimmedSku = draft.sku.trim();
      const trimmedName = draft.name.trim();
      if (!trimmedSku || !trimmedName) {
        throw new Error(cat.errors.skuNameRequired);
      }
      const barcodeCheck = validateBarcodeInput(draft.barcode);
      if (!barcodeCheck.valid) {
        throw new Error(cat.errors.invalidBarcodeLength);
      }
      const trimmedReorder = draft.reorderLevel.trim() || "0";
      if (!isValidQuantityInput(trimmedReorder)) {
        throw new Error(cat.errors.invalidReorderLevel);
      }
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: original.id } },
        body: {
          sku: trimmedSku,
          name: trimmedName,
          nameSecondary: draft.nameSecondary.trim() || null,
          barcode: barcodeCheck.normalized,
          categoryId: draft.categoryId || null,
          brandId: draft.brandId || null,
          ...(draft.baseUnitId && draft.baseUnitId !== original.baseUnitId
            ? { baseUnitId: draft.baseUnitId }
            : {}),
          defaultSellingPrice: draft.defaultSellingPrice.trim(),
          taxRate: draft.taxRate.trim() || "0.00",
          isTaxExempt: draft.isTaxExempt,
          reorderLevel: trimmedReorder,
          isActive: draft.isActive,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.updateProduct));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setProductEditDraft(null);
      setRecentCreatedProducts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      const message = formatMessage(cat.messages.updatedProduct, {
        sku: updated.sku,
        name: updated.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["products-invoice-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-options"] });
      void queryClient.invalidateQueries({ queryKey: ["products-po"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.updateProduct);
    },
  });

  function patchProductEditDraft(
    detail: ProductDetailRow,
    patch: Partial<Omit<ProductEditDraft, "productId">>,
  ): void {
    setProductEditDraft((prev) => {
      const base = prev?.productId === detail.id ? prev : buildProductEditDraft(detail);
      return { ...base, ...patch };
    });
  }

  const updateProductAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string | null) => {
      if (!selectedProductId) {
        throw new Error(cat.errors.selectProductFirst);
      }
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: selectedProductId } },
        body: { attachmentId },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.updateAttachment));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.attachment
        ? formatMessage(cat.messages.attachedFile, {
            filename: updated.attachment.filename,
            sku: updated.sku,
          })
        : formatMessage(cat.messages.removedAttachment, { sku: updated.sku });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.updateAttachment);
    },
  });

  const linkProductSupplierMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProductId || !linkSupplierId) {
        throw new Error(cat.errors.selectSupplier);
      }
      const parsedLead = linkLeadTimeDays.trim()
        ? Number.parseInt(linkLeadTimeDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error(cat.errors.invalidLeadTime);
      }
      const { data, error } = await apiClient.POST("/api/v1/suppliers/{id}/products", {
        params: { path: { id: linkSupplierId } },
        body: {
          productId: selectedProductId,
          supplierProductCode: linkSupplierCode.trim() || null,
          lastPurchasePrice: linkLastPurchasePrice.trim() || null,
          leadTimeDays: parsedLead,
          isPreferred: linkIsPreferred,
          isActive: true,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.linkSupplier));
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
      const message = formatMessage(cat.messages.linkedSupplier, {
        supplierCode: linked.supplierCode,
        sku: linked.sku,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.linkSupplier);
    },
  });

  const togglePreferredSupplierMutation = useMutation({
    mutationFn: async (input: {
      supplierId: string;
      productId: string;
      nextPreferred: boolean;
    }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
        body: { isPreferred: input.nextPreferred },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, cat.errors.updatePreferredSupplier));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.isPreferred
        ? formatMessage(cat.messages.setPreferredSupplier, {
            supplierCode: updated.supplierCode,
            sku: updated.sku,
          })
        : formatMessage(cat.messages.clearedPreferredSupplier, {
            supplierCode: updated.supplierCode,
          });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.updateSupplierLink);
    },
  });

  const unlinkProductSupplierMutation = useMutation({
    mutationFn: async (input: { supplierId: string; productId: string }) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, cat.errors.unlinkSupplier));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      const message = cat.messages.unlinkedSupplier;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : cat.errors.unlinkSupplier);
    },
  });

  async function handleUploadForCreateProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, cat.errors);
      setCreateAttachmentId(uploaded.id);
      setCreateAttachmentFilename(uploaded.filename);
      pushToast({
        title: formatMessage(cat.messages.uploadedFile, { filename: uploaded.filename }),
        variant: "success",
      });
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : cat.errors.uploadAttachment);
    } finally {
      setIsUploadingProductAttachment(false);
    }
  }

  async function handleUploadForExistingProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, cat.errors);
      await updateProductAttachmentMutation.mutateAsync(uploaded.id);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : cat.errors.uploadAttachment);
    } finally {
      setIsUploadingProductAttachment(false);
    }
  }

  async function handleDownloadProductAttachment(attachmentId: string): Promise<void> {
    setFeedbackError(null);
    const { data, error } = await apiClient.GET("/api/v1/attachments/{id}/download", {
      params: { path: { id: attachmentId } },
    });
    if (error || !data) {
      setFeedbackError(extractApiErrorMessage(error, cat.errors.downloadUrl));
      return;
    }
    const url = data.downloadUrl.startsWith("/")
      ? `${API_BASE_URL}${data.downloadUrl}`
      : data.downloadUrl;
    window.open(url, "_blank", "noopener,noreferrer");
  }

  function handleCreateProduct(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    createProductMutation.mutate();
  }

  function handleSaveConversion(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    saveConversionMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="products.read" />;
  }

  const queriedProducts = productsQuery.data?.data ?? [];
  const pinnedRecentProducts =
    productsPage === 1 && !searchTerm.trim() && !categoryFilter
      ? recentCreatedProducts.filter(
          (recent) => !queriedProducts.some((row) => row.id === recent.id),
        )
      : [];
  const products = [...pinnedRecentProducts, ...queriedProducts];
  const productsMeta = productsQuery.data?.meta;
  const categories = categoriesQuery.data ?? [];
  const brands = brandsQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const activeCategory = categories.find((category) => category.id === categoryFilter);
  const hasActiveProductFilters = searchTerm.trim().length > 0 || categoryFilter.length > 0;

  function clearProductFilters(): void {
    setSearchTerm("");
    setCategoryFilter("");
    setProductsPage(1);
  }

  const derivedConversionPreview =
    productDetailQuery.data && convFactor.trim()
      ? (() => {
          try {
            return formatMoneyDisplay(
              roundMoneyForCurrency(
                toDecimal(productDetailQuery.data.defaultSellingPrice).times(convFactor.trim()),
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

  return (
    <div className="space-y-2.5">
      <PageHeader
        compact
        title={t.pages.catalog.title}
        subtitle={t.pages.catalog.subtitle}
        actions={
          canWrite ? (
            <Button
              type="button"
              size="sm"
              data-testid="catalog-new-product-button"
              onClick={() => setCreateDrawerOpen(true)}
              className="gap-1.5"
            >
              <Plus className="size-3.5" aria-hidden="true" />
              <span>{t.actions.newProduct}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{cat.alerts.actionFailed}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{cat.alerts.success}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={cat.metrics.ariaLabel}
        items={[
          {
            id: "catalog-products-count",
            label: t.pos.productCatalog,
            value: productsMeta?.totalItems ?? products.length,
            detail: categoryFilter ? cat.metrics.filteredCategory : cat.metrics.activeSkus,
            tone: "accent",
            icon: <Boxes className="size-4" />,
            active: activeTab === "products",
            onClick: () => setActiveTab("products"),
          },
          {
            id: "catalog-categories-count",
            label: cat.metrics.categoriesLabel,
            value: categories.length,
            detail: cat.metrics.categoriesDetail,
            icon: <Tag className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-brands-count",
            label: cat.metrics.brandsLabel,
            value: brands.length,
            detail: cat.metrics.brandsDetail,
            icon: <Layers className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-units-count",
            label: cat.metrics.unitsLabel,
            value: units.length,
            detail: cat.metrics.unitsDetail,
            icon: <Ruler className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div className="erp-tablist" role="tablist" aria-label={cat.tabs.ariaLabel}>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "products"}
              aria-controls="catalog-products-panel"
              onClick={() => setActiveTab("products")}
              className="erp-tab flex items-center gap-1.5"
            >
              <Boxes className="size-3.5" aria-hidden="true" />
              <span>{t.pos.productCatalog}</span>
              <span className="text-[11px] opacity-75 tabular-nums">
                ({productsMeta?.totalItems ?? products.length})
              </span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "taxonomy"}
              aria-controls="catalog-setup-panel"
              onClick={() => setActiveTab("taxonomy")}
              className="erp-tab flex items-center gap-1.5"
            >
              <Layers className="size-3.5" aria-hidden="true" />
              <span>{t.actions.manageTaxonomy}</span>
            </button>
          </div>
        </div>

        {activeTab === "products" ? (
          <section id="catalog-products-panel" aria-label={t.pos.productCatalog}>
            <h2 id="product-catalog-heading" className="sr-only">
              {t.pos.productCatalog}
            </h2>
            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={(val) => {
                setSearchTerm(val);
                setProductsPage(1);
              }}
              searchInputId="product-search"
              searchLabel={cat.products.searchLabel}
              searchPlaceholder={cat.products.searchPlaceholder}
              summaryText={formatMessage(cat.products.summaryCount, {
                count: productsMeta?.totalItems ?? products.length,
              })}
              filters={
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Label htmlFor="product-category-filter" className="sr-only">
                    {cat.products.filterByCategory}
                  </Label>
                  <Select
                    id="product-category-filter"
                    aria-label={cat.products.filterByCategory}
                    className="w-full sm:w-52"
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value);
                      setProductsPage(1);
                    }}
                  >
                    <option value="">{cat.products.allCategories}</option>
                    {categories.map((catItem) => (
                      <option key={catItem.id} value={catItem.id}>
                        {formatBilingualName(catItem.name, catItem.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>
                  {hasActiveProductFilters ? (
                    <Button
                      type="button"
                      variant="tertiary"
                      size="sm"
                      onClick={clearProductFilters}
                    >
                      {activeCategory
                        ? formatMessage(cat.products.clearWithCategory, {
                            category: activeCategory.name,
                          })
                        : t.actions.clear}
                    </Button>
                  ) : null}
                </div>
              }
            />

            {productsQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={6} label={t.actions.loading} />
              </div>
            ) : products.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t.emptyStates.noRecords}
                  description={t.emptyStates.tryDifferentFilter}
                  actionLabel={canWrite ? t.actions.newProduct : undefined}
                  onAction={canWrite ? () => setCreateDrawerOpen(true) : undefined}
                />
              </div>
            ) : (
              <>
                <ResponsiveTableWrapper
                  headingId="product-catalog-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t.table.sku}</th>
                        <th className="min-w-[160px]">{t.table.name}</th>
                        <th>{t.table.unit}</th>
                        <th className="text-end">{t.table.price}</th>
                        <th className="text-end">{cat.products.wacCostHeader}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t.actions.viewDetails}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((product) => {
                        const prodLabel = formatBilingualName(product.name, product.nameSecondary);
                        const marginPct = computeGrossMarginPercent(
                          product.defaultSellingPrice,
                          product.averageCost,
                        );
                        const categoryBrandMeta = `${product.categoryName ?? cat.products.uncategorized} · ${product.brandName ?? cat.products.noBrand}`;
                        return (
                          <tr
                            key={product.id}
                            className="erp-row-clickable"
                            data-selected={selectedProductId === product.id ? "true" : "false"}
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              setSelectedProductId(product.id);
                            }}
                          >
                            <td data-label={t.table.sku} className="whitespace-nowrap">
                              <div className="font-mono text-xs leading-tight font-semibold text-[var(--text-primary)]">
                                {product.sku}
                              </div>
                              {product.barcode ? (
                                <div className="mt-0.5 flex items-center gap-1 font-mono text-[10.5px] leading-tight text-[var(--text-secondary)]">
                                  <ScanBarcode className="size-3 shrink-0" aria-hidden="true" />
                                  <span>{product.barcode}</span>
                                </div>
                              ) : (
                                <div className="mt-0.5 text-[10.5px] leading-tight text-[var(--text-muted)]">
                                  {cat.products.noBarcode}
                                </div>
                              )}
                            </td>
                            <td
                              data-label={t.table.name}
                              data-stack-primary
                              className="min-w-[160px] max-w-[320px]"
                            >
                              <div className="min-w-0">
                                <div
                                  className="erp-cell-clamp font-medium text-[var(--text-primary)]"
                                  title={prodLabel.primary}
                                >
                                  {prodLabel.primary}
                                </div>
                                <div
                                  className="erp-cell-clamp text-[11px] text-[var(--text-muted)]"
                                  title={
                                    prodLabel.secondary
                                      ? `${prodLabel.secondary} · ${categoryBrandMeta}`
                                      : categoryBrandMeta
                                  }
                                >
                                  {prodLabel.secondary ? (
                                    <span className="font-myanmar text-[var(--text-secondary)]">
                                      {prodLabel.secondary} ·{" "}
                                    </span>
                                  ) : null}
                                  <span>{categoryBrandMeta}</span>
                                </div>
                              </div>
                            </td>
                            <td data-label={t.table.unit} className="text-xs whitespace-nowrap">
                              <span className="font-mono font-semibold text-[var(--text-primary)]">
                                {product.baseUnitCode}
                              </span>{" "}
                              <span className="text-[11px] text-[var(--text-muted)]">
                                (
                                {product.baseUnitAllowsDecimal
                                  ? cat.units.decimal
                                  : cat.units.integer}
                                )
                              </span>
                            </td>
                            <td data-label={t.table.price} className="text-end whitespace-nowrap">
                              <div className="min-w-0">
                                <div className="font-mono text-xs leading-tight font-semibold text-[var(--text-primary)] tabular-nums">
                                  {formatMoneyDisplay(
                                    product.defaultSellingPrice,
                                    currencyScale,
                                    currency,
                                  )}
                                </div>
                                {marginPct ? (
                                  <div
                                    className={`font-mono text-[10.5px] leading-tight tabular-nums ${
                                      toDecimal(marginPct).gte(0)
                                        ? "text-[var(--status-success-fg)]"
                                        : "text-[var(--status-danger-fg)]"
                                    }`}
                                  >
                                    {formatMessage(cat.products.marginPct, { pct: marginPct })}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={cat.products.wacCostHeader}
                              className="text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                            >
                              {formatMoneyDisplay(product.averageCost, currencyScale, currency)}
                            </td>
                            <RowChevronCell
                              label={`${cat.products.manageProduct}: ${product.sku}`}
                              dataLabel={t.actions.viewDetails}
                              onOpen={() => setSelectedProductId(product.id)}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {productsMeta && productsMeta.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-xs text-[var(--text-secondary)]">
                    <span className="tabular-nums">
                      {formatMessage(cat.pagination.productsPageSummary, {
                        page: productsMeta.page,
                        totalPages: productsMeta.totalPages,
                        totalItems: productsMeta.totalItems,
                      })}
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasPreviousPage}
                        onClick={() => setProductsPage((p) => Math.max(1, p - 1))}
                      >
                        {cat.pagination.previous}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasNextPage}
                        onClick={() => setProductsPage((p) => p + 1)}
                      >
                        {cat.pagination.next}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : (
          <section id="catalog-setup-panel" aria-label={cat.tabs.setupAriaLabel} className="p-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <Card variant="inspector" className="overflow-hidden">
                <CardHeader className="border-b border-[var(--border-subtle)]">
                  <CardTitle className="text-sm sm:text-base">{cat.categories.title}</CardTitle>
                  <CardDescription>{cat.categories.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-3">
                  {canWrite ? (
                    <form
                      className="space-y-2.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        createCategoryMutation.mutate();
                      }}
                    >
                      <Label htmlFor="cat-name">{cat.categories.nameLabel}</Label>
                      <Input
                        id="cat-name"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder={cat.categories.namePlaceholder}
                        required
                      />
                      <Label htmlFor="cat-name-secondary">{t.common.secondaryNameLabel}</Label>
                      <Input
                        id="cat-name-secondary"
                        value={newCategoryNameSecondary}
                        onChange={(event) => setNewCategoryNameSecondary(event.target.value)}
                        placeholder={t.common.secondaryNamePlaceholder}
                      />
                      <Button type="submit" size="sm" disabled={createCategoryMutation.isPending}>
                        {cat.categories.addButton}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="categories-heading" className="sr-only">
                    {cat.categories.title}
                  </h3>
                  <ResponsiveTableWrapper headingId="categories-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[130px]">{t.table.name}</th>
                          <th>{t.table.status}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t.actions.viewDetails}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {categories.map((catItem) => {
                          const catLabel = formatBilingualName(catItem.name, catItem.nameSecondary);
                          return (
                            <tr
                              key={catItem.id}
                              className="erp-row-clickable"
                              onClick={(event) => {
                                if (isInteractiveRowTarget(event.target)) return;
                                setSelectedTaxonomyDetail({
                                  kind: "category",
                                  name: catItem.name,
                                  nameSecondary: catItem.nameSecondary,
                                });
                              }}
                            >
                              <td data-label={t.table.name} className="min-w-[130px]">
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {catLabel.primary}
                                  </div>
                                  {catLabel.secondary ? (
                                    <div className="font-myanmar erp-cell-clamp text-[11px] text-[var(--text-muted)]">
                                      {catLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge status="ACTIVE" label={t.common.active} />
                              </td>
                              <RowChevronCell
                                label={`${t.actions.viewDetails}: ${catLabel.primary}`}
                                dataLabel={t.actions.viewDetails}
                                onOpen={() =>
                                  setSelectedTaxonomyDetail({
                                    kind: "category",
                                    name: catItem.name,
                                    nameSecondary: catItem.nameSecondary,
                                  })
                                }
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card variant="inspector" className="overflow-hidden">
                <CardHeader className="border-b border-[var(--border-subtle)]">
                  <CardTitle className="text-sm sm:text-base">{cat.brands.title}</CardTitle>
                  <CardDescription>{cat.brands.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-3">
                  {canWrite ? (
                    <form
                      className="space-y-2.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        createBrandMutation.mutate();
                      }}
                    >
                      <Label htmlFor="brand-name">{cat.brands.nameLabel}</Label>
                      <Input
                        id="brand-name"
                        value={newBrandName}
                        onChange={(event) => setNewBrandName(event.target.value)}
                        placeholder={cat.brands.namePlaceholder}
                        required
                      />
                      <Label htmlFor="brand-name-secondary">{t.common.secondaryNameLabel}</Label>
                      <Input
                        id="brand-name-secondary"
                        value={newBrandNameSecondary}
                        onChange={(event) => setNewBrandNameSecondary(event.target.value)}
                        placeholder={t.common.secondaryNamePlaceholder}
                      />
                      <Button type="submit" size="sm" disabled={createBrandMutation.isPending}>
                        {cat.brands.addButton}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="brands-heading" className="sr-only">
                    {cat.brands.title}
                  </h3>
                  <ResponsiveTableWrapper headingId="brands-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[130px]">{t.table.name}</th>
                          <th>{t.table.status}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t.actions.viewDetails}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {brands.map((brand) => {
                          const brandLabel = formatBilingualName(brand.name, brand.nameSecondary);
                          return (
                            <tr
                              key={brand.id}
                              className="erp-row-clickable"
                              onClick={(event) => {
                                if (isInteractiveRowTarget(event.target)) return;
                                setSelectedTaxonomyDetail({
                                  kind: "brand",
                                  name: brand.name,
                                  nameSecondary: brand.nameSecondary,
                                });
                              }}
                            >
                              <td data-label={t.table.name} className="min-w-[130px]">
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {brandLabel.primary}
                                  </div>
                                  {brandLabel.secondary ? (
                                    <div className="font-myanmar erp-cell-clamp text-[11px] text-[var(--text-muted)]">
                                      {brandLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge status="ACTIVE" label={t.common.active} />
                              </td>
                              <RowChevronCell
                                label={`${t.actions.viewDetails}: ${brandLabel.primary}`}
                                dataLabel={t.actions.viewDetails}
                                onOpen={() =>
                                  setSelectedTaxonomyDetail({
                                    kind: "brand",
                                    name: brand.name,
                                    nameSecondary: brand.nameSecondary,
                                  })
                                }
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card variant="inspector" className="overflow-hidden">
                <CardHeader className="border-b border-[var(--border-subtle)]">
                  <CardTitle className="text-sm sm:text-base">{cat.units.title}</CardTitle>
                  <CardDescription>{cat.units.description}</CardDescription>
                </CardHeader>
                <CardContent className="space-y-3 pt-3">
                  {canWrite ? (
                    <form
                      className="space-y-2.5"
                      onSubmit={(event) => {
                        event.preventDefault();
                        createUnitMutation.mutate();
                      }}
                    >
                      <div className="grid gap-2 sm:grid-cols-2">
                        <div className="space-y-1">
                          <Label htmlFor="unit-code">{t.table.code}</Label>
                          <Input
                            id="unit-code"
                            value={newUnitCode}
                            onChange={(event) => setNewUnitCode(event.target.value)}
                            placeholder={cat.units.codePlaceholder}
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="unit-name">{t.table.name}</Label>
                          <Input
                            id="unit-name"
                            value={newUnitName}
                            onChange={(event) => setNewUnitName(event.target.value)}
                            placeholder={cat.units.namePlaceholder}
                            required
                          />
                        </div>
                      </div>
                      <Label htmlFor="unit-name-secondary">{t.common.secondaryNameLabel}</Label>
                      <Input
                        id="unit-name-secondary"
                        value={newUnitNameSecondary}
                        onChange={(event) => setNewUnitNameSecondary(event.target.value)}
                        placeholder={t.common.secondaryNamePlaceholder}
                      />
                      <label className="flex cursor-pointer items-center gap-2 text-xs font-medium text-[var(--text-secondary)]">
                        <Checkbox
                          checked={newUnitAllowsDecimal}
                          onChange={(event) => setNewUnitAllowsDecimal(event.target.checked)}
                        />
                        {cat.units.allowDecimalLabel}
                      </label>
                      <Button type="submit" size="sm" disabled={createUnitMutation.isPending}>
                        {cat.units.addButton}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="units-heading" className="sr-only">
                    {cat.units.title}
                  </h3>
                  <ResponsiveTableWrapper headingId="units-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t.table.code}</th>
                          <th>{t.table.name}</th>
                          <th>{cat.units.precisionHeader}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t.actions.viewDetails}</span>
                          </th>
                        </tr>
                      </thead>
                      <tbody>
                        {units.map((unit) => {
                          const unitLabel = formatBilingualName(unit.name, unit.nameSecondary);
                          return (
                            <tr
                              key={unit.id}
                              className="erp-row-clickable"
                              onClick={(event) => {
                                if (isInteractiveRowTarget(event.target)) return;
                                setSelectedTaxonomyDetail({
                                  kind: "unit",
                                  code: unit.code,
                                  name: unit.name,
                                  nameSecondary: unit.nameSecondary,
                                  allowsDecimal: unit.allowsDecimal,
                                });
                              }}
                            >
                              <td
                                data-label={t.table.code}
                                className="font-mono text-xs font-semibold"
                              >
                                {unit.code}
                              </td>
                              <td data-label={t.table.name}>
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {unitLabel.primary}
                                  </div>
                                  {unitLabel.secondary ? (
                                    <div className="erp-cell-clamp text-[11px] text-[var(--text-muted)]">
                                      {unitLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={cat.units.precisionHeader} className="text-xs">
                                {unit.allowsDecimal ? cat.units.decimal : cat.units.integer}
                              </td>
                              <RowChevronCell
                                label={`${t.actions.viewDetails}: ${unit.code}`}
                                dataLabel={t.actions.viewDetails}
                                onOpen={() =>
                                  setSelectedTaxonomyDetail({
                                    kind: "unit",
                                    code: unit.code,
                                    name: unit.name,
                                    nameSecondary: unit.nameSecondary,
                                    allowsDecimal: unit.allowsDecimal,
                                  })
                                }
                              />
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>
            </div>
          </section>
        )}
      </Card>

      {/* Create Product Drawer */}
      <SlideOverDrawer
        open={createDrawerOpen}
        onClose={() => setCreateDrawerOpen(false)}
        title={cat.createDrawer.title}
        description={cat.createDrawer.description}
        testId="catalog-create-product-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t.common.cancel}
            </Button>
            <Button
              type="submit"
              form="catalog-create-product-form"
              disabled={createProductMutation.isPending}
            >
              {createProductMutation.isPending
                ? cat.createDrawer.creatingButton
                : cat.createDrawer.submitButton}
            </Button>
          </div>
        }
      >
        <form
          id="catalog-create-product-form"
          onSubmit={handleCreateProduct}
          className="grid gap-3 sm:grid-cols-2"
        >
          {feedbackError ? (
            <Alert variant="destructive" className="sm:col-span-2">
              <AlertTitle>{cat.createDrawer.errorTitle}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="prod-sku">{t.table.sku}</Label>
            <Input
              id="prod-sku"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              placeholder={cat.createDrawer.skuPlaceholder}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name">{cat.createDrawer.nameLabel}</Label>
            <Input
              id="prod-name"
              value={productName}
              onChange={(event) => setProductName(event.target.value)}
              placeholder={cat.createDrawer.namePlaceholder}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name-secondary">{t.common.secondaryNameLabel}</Label>
            <Input
              id="prod-name-secondary"
              value={productNameSecondary}
              onChange={(event) => setProductNameSecondary(event.target.value)}
              placeholder={t.common.secondaryNamePlaceholder}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-barcode">{cat.createDrawer.barcodeLabel}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="prod-barcode"
                value={barcode}
                maxLength={BARCODE_MAX_LENGTH}
                onChange={(event) => setBarcode(event.target.value)}
                placeholder={cat.createDrawer.barcodePlaceholder}
                className="min-w-0 flex-1 font-mono"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setScannerTarget("create")}
                className="shrink-0"
                data-testid="create-product-scan-barcode-btn"
              >
                <ScanBarcode className="mr-1.5 size-4" aria-hidden="true" />
                {cat.createDrawer.scanBarcodeButton}
              </Button>
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-category">{t.table.category}</Label>
            <Select
              id="prod-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">{cat.products.uncategorized}</option>
              {categories.map((catItem) => (
                <option key={catItem.id} value={catItem.id}>
                  {formatBilingualName(catItem.name, catItem.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-brand">{t.table.brand}</Label>
            <Select
              id="prod-brand"
              value={brandId}
              onChange={(event) => setBrandId(event.target.value)}
            >
              <option value="">{cat.products.noBrand}</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {formatBilingualName(brand.name, brand.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-base-unit">{cat.createDrawer.baseUnitLabel}</Label>
            <Select
              id="prod-base-unit"
              value={effectiveBaseUnitId}
              onChange={(event) => setBaseUnitId(event.target.value)}
              required
            >
              {units.map((unit) => (
                <option key={unit.id} value={unit.id}>
                  {unit.code} — {formatBilingualName(unit.name, unit.nameSecondary).combined}
                </option>
              ))}
            </Select>
            {units.length === 0 ? (
              <p className="text-[11px] text-[var(--status-warning-fg)]">
                {cat.createDrawer.noUnitsHint}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-price">
              {formatMessage(cat.createDrawer.sellingPriceLabel, { currency })}
            </Label>
            <Input
              id="prod-price"
              value={defaultSellingPrice}
              onChange={(event) => setDefaultSellingPrice(event.target.value)}
              placeholder="850"
              className="font-mono tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-tax">{cat.createDrawer.taxRateLabel}</Label>
            <Input
              id="prod-tax"
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
              placeholder="0.00"
              className="font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-reorder">{cat.createDrawer.reorderLevelLabel}</Label>
            <Input
              id="prod-reorder"
              value={reorderLevel}
              onChange={(event) => setReorderLevel(event.target.value)}
              placeholder="10"
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="prod-attachment">{cat.createDrawer.attachmentLabel}</Label>
            <Input
              id="prod-attachment"
              type="file"
              accept="image/*,application/pdf"
              disabled={isUploadingProductAttachment}
              onChange={(event) => {
                const file = event.target.files?.[0];
                if (file) {
                  void handleUploadForCreateProduct(file);
                }
              }}
            />
            {createAttachmentFilename ? (
              <p className="text-xs text-[var(--text-secondary)]">
                {cat.createDrawer.uploadedPrefix}{" "}
                <span className="font-mono">{createAttachmentFilename}</span>
              </p>
            ) : null}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Product Inspector & Unit Conversions Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedProductId)}
        onClose={() => {
          setSelectedProductId(null);
          setProductEditDraft(null);
        }}
        title={
          productDetailQuery.data
            ? formatMessage(cat.inspector.titleWithSku, { sku: productDetailQuery.data.sku })
            : cat.inspector.title
        }
        description={
          productDetailQuery.data
            ? formatMessage(cat.inspector.description, {
                name: productDetailQuery.data.name,
                unitCode: productDetailQuery.data.baseUnitCode,
              })
            : undefined
        }
        testId="catalog-unit-conversions-drawer"
        size="lg"
        footer={
          <div className="flex flex-wrap items-center justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => {
                setSelectedProductId(null);
                setProductEditDraft(null);
              }}
            >
              {t.common.close}
            </Button>
            {canWrite && productDetailQuery.data
              ? (() => {
                  const detail = productDetailQuery.data;
                  const draft =
                    productEditDraft?.productId === detail.id
                      ? productEditDraft
                      : buildProductEditDraft(detail);
                  const dirty = isProductEditDirty(draft, detail);
                  return (
                    <Button
                      type="submit"
                      size="sm"
                      form="catalog-edit-product-form"
                      disabled={updateProductMutation.isPending || !dirty}
                      data-testid="inspector-save-product-btn"
                    >
                      {updateProductMutation.isPending
                        ? cat.inspector.savingProductButton
                        : cat.inspector.saveProductButton}
                    </Button>
                  );
                })()
              : null}
          </div>
        }
      >
        {productDetailQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{cat.inspector.loadErrorTitle}</AlertTitle>
            <AlertDescription>{productDetailQuery.error.message}</AlertDescription>
          </Alert>
        ) : productDetailQuery.data ? (
          (() => {
            const detail = productDetailQuery.data;
            const editDraft =
              productEditDraft?.productId === detail.id
                ? productEditDraft
                : buildProductEditDraft(detail);
            return (
              <div className="space-y-3">
                {feedbackError ? (
                  <Alert variant="destructive">
                    <AlertTitle>{cat.alerts.actionFailed}</AlertTitle>
                    <AlertDescription>{feedbackError}</AlertDescription>
                  </Alert>
                ) : null}

                {/* Compact KPI & Stock Summary Strip */}
                <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-[var(--radius-md)] px-3 py-2 text-xs">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div>
                      <span className="block text-[10.5px] font-medium text-[var(--text-muted)]">
                        {cat.inspector.baseSellingPrice}
                      </span>
                      <span className="font-mono text-xs font-semibold text-[var(--text-primary)] tabular-nums">
                        {formatMoneyDisplay(detail.defaultSellingPrice, currencyScale, currency)} /{" "}
                        {detail.baseUnitCode}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10.5px] font-medium text-[var(--text-muted)]">
                        {cat.products.wacCostHeader}
                      </span>
                      <span className="font-mono text-xs font-medium text-[var(--text-secondary)] tabular-nums">
                        {formatMoneyDisplay(detail.averageCost, currencyScale, currency)}
                      </span>
                    </div>
                    <div>
                      <span className="block text-[10.5px] font-medium text-[var(--text-muted)]">
                        {cat.inspector.stockBalancesLabel}
                      </span>
                      {detail.branchBalances.length > 0 ? (
                        <div className="flex flex-wrap items-center gap-1.5 font-mono text-[11px] font-medium text-[var(--text-primary)] tabular-nums">
                          {detail.branchBalances.map((bal) => (
                            <span
                              key={bal.branchId}
                              className="rounded-[var(--radius-xs)] bg-[var(--bg-surface)] px-1.5 py-0.5 ring-1 ring-[var(--border-subtle)]"
                            >
                              {bal.branchCode}:{" "}
                              <QuantityDisplay
                                value={bal.quantityOnHand}
                                scale={quantityScale}
                                unitCode={detail.baseUnitCode}
                              />
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          {cat.inspector.noStockYet}
                        </span>
                      )}
                    </div>
                    {derivedConversionPreview ? (
                      <div>
                        <span className="block text-[10.5px] font-medium text-[var(--text-muted)]">
                          {cat.inspector.derivedPackagePrice}
                        </span>
                        <span className="font-mono text-xs font-semibold text-[var(--accent-interactive)] tabular-nums">
                          {derivedConversionPreview}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <StatusBadge
                    status={detail.isActive ? "ACTIVE" : "INACTIVE"}
                    label={detail.isActive ? t.common.active : t.common.inactive}
                  />
                </div>

                {/* Product Details & Pricing (Editable Form / Read-Only Summary) */}
                {canWrite ? (
                  <form
                    id="catalog-edit-product-form"
                    data-testid="inspector-edit-product-form"
                    onSubmit={(event) => {
                      event.preventDefault();
                      setFeedbackError(null);
                      setFeedbackSuccess(null);
                      updateProductMutation.mutate({ draft: editDraft, original: detail });
                    }}
                    className="space-y-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5"
                  >
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        {cat.inspector.detailsSectionTitle}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                          <Checkbox
                            id="edit-prod-active"
                            checked={editDraft.isActive}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { isActive: event.target.checked })
                            }
                          />
                          <span>{cat.inspector.activeStatusLabel}</span>
                        </label>
                        <label className="flex cursor-pointer items-center gap-1.5 text-[11px] text-[var(--text-secondary)]">
                          <Checkbox
                            id="edit-prod-tax-exempt"
                            checked={editDraft.isTaxExempt}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { isTaxExempt: event.target.checked })
                            }
                          />
                          <span>{cat.inspector.taxExemptLabel}</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-6">
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-sku">{t.table.sku}</Label>
                        <Input
                          id="edit-prod-sku"
                          value={editDraft.sku}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { sku: event.target.value })
                          }
                          className="font-mono"
                          required
                        />
                      </div>
                      <div className="space-y-0.5 sm:col-span-4">
                        <Label htmlFor="edit-prod-name">{cat.createDrawer.nameLabel}</Label>
                        <Input
                          id="edit-prod-name"
                          value={editDraft.name}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { name: event.target.value })
                          }
                          required
                        />
                      </div>

                      <div className="space-y-0.5 sm:col-span-3">
                        <Label htmlFor="edit-prod-name-secondary">
                          {t.common.secondaryNameLabel}
                        </Label>
                        <Input
                          id="edit-prod-name-secondary"
                          value={editDraft.nameSecondary}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { nameSecondary: event.target.value })
                          }
                          placeholder={t.common.secondaryNamePlaceholder}
                        />
                      </div>
                      <div
                        className="space-y-0.5 sm:col-span-3"
                        data-testid="inspector-barcode-section"
                      >
                        <Label htmlFor="inspector-barcode-input">
                          {cat.inspector.barcodeInputLabel}
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Input
                            id="inspector-barcode-input"
                            value={editDraft.barcode}
                            maxLength={BARCODE_MAX_LENGTH}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { barcode: event.target.value })
                            }
                            placeholder={cat.inspector.barcodeInputPlaceholder}
                            className="min-w-0 flex-1 font-mono"
                            data-testid="inspector-barcode-input"
                          />
                          <Button
                            type="button"
                            size="xs"
                            variant="outline"
                            onClick={() => setScannerTarget("edit")}
                            data-testid="inspector-scan-barcode-btn"
                            className="shrink-0 gap-1"
                          >
                            <ScanBarcode className="size-3" aria-hidden="true" />
                            <span>{cat.inspector.scanBarcodeButton}</span>
                          </Button>
                          {editDraft.barcode.length > 0 ? (
                            <Button
                              type="button"
                              size="xs"
                              variant="ghost"
                              onClick={() => patchProductEditDraft(detail, { barcode: "" })}
                              data-testid="inspector-clear-barcode-btn"
                              className="shrink-0"
                            >
                              {cat.inspector.clearBarcodeButton}
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-category">{t.table.category}</Label>
                        <Select
                          id="edit-prod-category"
                          value={editDraft.categoryId}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { categoryId: event.target.value })
                          }
                        >
                          <option value="">{cat.products.uncategorized}</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {formatBilingualName(c.name, c.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-brand">{t.table.brand}</Label>
                        <Select
                          id="edit-prod-brand"
                          value={editDraft.brandId}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { brandId: event.target.value })
                          }
                        >
                          <option value="">{cat.products.noBrand}</option>
                          {brands.map((b) => (
                            <option key={b.id} value={b.id}>
                              {formatBilingualName(b.name, b.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-base-unit">
                          {cat.createDrawer.baseUnitLabel}
                        </Label>
                        <Select
                          id="edit-prod-base-unit"
                          value={editDraft.baseUnitId}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { baseUnitId: event.target.value })
                          }
                          required
                        >
                          {units.map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.code} — {formatBilingualName(u.name, u.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-price">
                          {formatMessage(cat.createDrawer.sellingPriceLabel, { currency })}
                        </Label>
                        <Input
                          id="edit-prod-price"
                          value={editDraft.defaultSellingPrice}
                          onChange={(event) =>
                            patchProductEditDraft(detail, {
                              defaultSellingPrice: event.target.value,
                            })
                          }
                          className="font-mono tabular-nums"
                          required
                        />
                      </div>
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-tax">{cat.createDrawer.taxRateLabel}</Label>
                        <Input
                          id="edit-prod-tax"
                          value={editDraft.taxRate}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { taxRate: event.target.value })
                          }
                          disabled={editDraft.isTaxExempt}
                          className="font-mono tabular-nums"
                        />
                      </div>
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-reorder">
                          {cat.createDrawer.reorderLevelLabel}
                        </Label>
                        <Input
                          id="edit-prod-reorder"
                          value={editDraft.reorderLevel}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { reorderLevel: event.target.value })
                          }
                          className="font-mono tabular-nums"
                          required
                        />
                      </div>
                    </div>
                  </form>
                ) : (
                  <DetailSummaryGrid>
                    <DetailField label={t.table.sku} value={detail.sku} mono />
                    <DetailField
                      label={cat.inspector.barcodeInputLabel}
                      value={detail.barcode ?? cat.products.noBarcode}
                      mono
                    />
                    <DetailField label={cat.createDrawer.nameLabel} value={detail.name} fullWidth />
                    {detail.nameSecondary ? (
                      <DetailField
                        label={t.common.secondaryNameLabel}
                        value={<span className="font-myanmar">{detail.nameSecondary}</span>}
                        fullWidth
                      />
                    ) : null}
                    <DetailField
                      label={t.table.category}
                      value={detail.categoryName ?? cat.products.uncategorized}
                    />
                    <DetailField
                      label={t.table.brand}
                      value={detail.brandName ?? cat.products.noBrand}
                    />
                    <DetailField
                      label={cat.createDrawer.taxRateLabel}
                      value={
                        detail.isTaxExempt ? cat.inspector.taxExemptLabel : `${detail.taxRate}%`
                      }
                      mono
                    />
                    <DetailField
                      label={cat.createDrawer.reorderLevelLabel}
                      value={`${detail.reorderLevel} ${detail.baseUnitCode}`}
                      mono
                    />
                  </DetailSummaryGrid>
                )}

                {/* Product Attachment (Compact Bar) */}
                <div className="erp-surface-subtle space-y-1.5 rounded-[var(--radius-md)] px-3 py-2">
                  <div className="flex flex-wrap items-center justify-between gap-2">
                    <div className="flex min-w-0 items-center gap-1.5">
                      <Paperclip
                        className="size-3.5 shrink-0 text-[var(--text-muted)]"
                        aria-hidden="true"
                      />
                      <h3 className="text-xs font-semibold text-[var(--text-primary)]">
                        {cat.inspector.attachmentTitle}
                      </h3>
                      {detail.attachment ? (
                        <span className="truncate font-mono text-[11px] text-[var(--text-secondary)]">
                          · {detail.attachment.filename} (
                          {(detail.attachment.byteSize / 1024).toFixed(1)} KB)
                        </span>
                      ) : (
                        <span className="text-[11px] text-[var(--text-muted)]">
                          · {cat.inspector.noAttachment}
                        </span>
                      )}
                    </div>
                    {detail.attachment ? (
                      <div className="flex items-center gap-1">
                        <Button
                          type="button"
                          size="xs"
                          variant="outline"
                          onClick={() => {
                            if (detail.attachment) {
                              void handleDownloadProductAttachment(detail.attachment.id);
                            }
                          }}
                        >
                          <Download className="mr-1 size-3" aria-hidden="true" />
                          {cat.inspector.downloadButton}
                        </Button>
                        {canWrite ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={updateProductAttachmentMutation.isPending}
                            onClick={() => updateProductAttachmentMutation.mutate(null)}
                          >
                            <Trash2 className="mr-1 size-3" aria-hidden="true" />
                            {t.actions.remove}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {canWrite ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Label htmlFor="detail-prod-attachment" className="shrink-0">
                        {detail.attachment
                          ? cat.inspector.replaceAttachment
                          : cat.inspector.uploadAttachment}
                      </Label>
                      <Input
                        id="detail-prod-attachment"
                        type="file"
                        accept="image/*,application/pdf"
                        className="min-w-0 flex-1"
                        disabled={
                          isUploadingProductAttachment || updateProductAttachmentMutation.isPending
                        }
                        onChange={(event) => {
                          const file = event.target.files?.[0];
                          if (file) {
                            void handleUploadForExistingProduct(file);
                          }
                        }}
                      />
                    </div>
                  ) : null}
                </div>

                <div className="space-y-2">
                  <h3
                    id="conversions-heading"
                    className="text-xs font-semibold text-[var(--text-primary)]"
                  >
                    {cat.inspector.conversionsTitle}
                  </h3>
                  <ResponsiveTableWrapper headingId="conversions-heading" mode="stack" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t.table.unit}</th>
                          <th>{cat.inspector.factorToBase}</th>
                          <th>{cat.inspector.optionalUnitPrice}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.unitConversions.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="text-[var(--text-secondary)]">
                              {cat.inspector.noConversions}
                            </td>
                          </tr>
                        ) : (
                          detail.unitConversions.map((conv) => (
                            <tr key={conv.id}>
                              <td data-label={t.table.unit} data-stack-primary>
                                {conv.unitCode} — {conv.unitName}
                              </td>
                              <td
                                data-label={cat.inspector.factorToBase}
                                className="font-mono whitespace-nowrap tabular-nums"
                              >
                                {formatConversionFactorDisplay(conv.factorToBase)}{" "}
                                {detail.baseUnitCode}
                              </td>
                              <td
                                data-label={cat.inspector.optionalUnitPrice}
                                className="font-mono whitespace-nowrap tabular-nums"
                              >
                                {conv.defaultUnitPrice
                                  ? formatMoneyDisplay(
                                      conv.defaultUnitPrice,
                                      currencyScale,
                                      currency,
                                    )
                                  : cat.inspector.derivedFromBase}
                              </td>
                            </tr>
                          ))
                        )}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>

                  {canWrite ? (
                    <form
                      onSubmit={handleSaveConversion}
                      className="erp-surface-subtle grid gap-2 rounded-[var(--radius-md)] px-3 py-2 sm:grid-cols-3"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <Label htmlFor="conv-unit">{cat.inspector.alternateUnitLabel}</Label>
                        <Select
                          id="conv-unit"
                          value={convUnitId}
                          onChange={(event) => setConvUnitId(event.target.value)}
                          required
                        >
                          <option value="">{cat.inspector.selectUnitOption}</option>
                          {units
                            .filter((u) => u.id !== detail.baseUnitId)
                            .map((u) => (
                              <option key={u.id} value={u.id}>
                                {u.code} — {u.name}
                              </option>
                            ))}
                        </Select>
                      </div>

                      <div className="space-y-0.5">
                        <Label htmlFor="conv-factor">
                          {formatMessage(cat.inspector.factorInputLabel, {
                            baseUnitCode: detail.baseUnitCode,
                          })}
                        </Label>
                        <Input
                          id="conv-factor"
                          value={convFactor}
                          onChange={(event) => setConvFactor(event.target.value)}
                          placeholder={cat.inspector.factorPlaceholder}
                          className="font-mono tabular-nums"
                          required
                        />
                      </div>

                      <div className="space-y-0.5">
                        <Label htmlFor="conv-price">{cat.inspector.unitPriceOptionalLabel}</Label>
                        <Input
                          id="conv-price"
                          value={convPrice}
                          onChange={(event) => setConvPrice(event.target.value)}
                          placeholder="72000"
                          className="font-mono tabular-nums"
                        />
                      </div>

                      <div className="flex justify-end sm:col-span-3">
                        <Button type="submit" size="sm" disabled={saveConversionMutation.isPending}>
                          {saveConversionMutation.isPending
                            ? cat.inspector.savingConversion
                            : cat.inspector.saveConversionButton}
                        </Button>
                      </div>
                    </form>
                  ) : null}
                </div>

                {/* Linked Suppliers (M:N) */}
                {canReadSuppliers ? (
                  <div className="space-y-2 border-t border-[var(--border-subtle)] pt-3">
                    <h3
                      id="product-suppliers-heading"
                      className="text-xs font-semibold text-[var(--text-primary)]"
                    >
                      {cat.inspector.linkedSuppliersTitle}
                    </h3>

                    <ResponsiveTableWrapper
                      headingId="product-suppliers-heading"
                      mode="stack"
                      flush
                    >
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>{t.table.supplier}</th>
                            <th>{cat.inspector.vendorSku}</th>
                            <th className="text-right">{cat.inspector.lastCost}</th>
                            <th className="text-right">{cat.inspector.leadTimeHeader}</th>
                            <th>{cat.inspector.preferredHeader}</th>
                            {canWriteSuppliers ? (
                              <th className="text-end">{t.table.actions}</th>
                            ) : null}
                          </tr>
                        </thead>
                        <tbody>
                          {(productSuppliersQuery.data ?? []).length === 0 ? (
                            <tr>
                              <td
                                colSpan={canWriteSuppliers ? 6 : 5}
                                className="text-[var(--text-secondary)]"
                              >
                                {cat.inspector.noSuppliers}
                              </td>
                            </tr>
                          ) : (
                            (productSuppliersQuery.data ?? []).map((link) => (
                              <tr key={link.id}>
                                <td data-label={t.table.supplier} data-stack-primary>
                                  <span className="font-mono text-xs font-semibold">
                                    {link.supplierCode}
                                  </span>{" "}
                                  — {link.supplierName}
                                </td>
                                <td
                                  data-label={cat.inspector.vendorSku}
                                  className="font-mono text-xs"
                                >
                                  {link.supplierProductCode ?? "—"}
                                </td>
                                <td
                                  data-label={cat.inspector.lastCost}
                                  className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                                >
                                  {link.lastPurchasePrice
                                    ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                                    : "—"}
                                </td>
                                <td
                                  data-label={cat.inspector.leadTimeHeader}
                                  className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                                >
                                  {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                                    ? formatMessage(cat.inspector.leadDaysValue, {
                                        days: link.leadTimeDays,
                                      })
                                    : "—"}
                                </td>
                                <td data-label={cat.inspector.preferredHeader}>
                                  {link.isPreferred ? (
                                    <StatusBadge
                                      status="ACTIVE"
                                      label={cat.inspector.preferredLabel}
                                    />
                                  ) : (
                                    <span className="text-xs text-[var(--text-muted)]">
                                      {cat.inspector.noLabel}
                                    </span>
                                  )}
                                </td>
                                {canWriteSuppliers ? (
                                  <td
                                    data-label={t.table.actions}
                                    className="whitespace-nowrap text-end"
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
                                            productId: link.productId,
                                            nextPreferred: !link.isPreferred,
                                          })
                                        }
                                        title={cat.inspector.togglePreferredTitle}
                                        aria-label={cat.inspector.togglePreferredTitle}
                                      >
                                        <Star className="size-3" aria-hidden="true" />
                                      </Button>
                                      <Button
                                        type="button"
                                        size="xs"
                                        variant="ghost"
                                        disabled={unlinkProductSupplierMutation.isPending}
                                        onClick={() =>
                                          unlinkProductSupplierMutation.mutate({
                                            supplierId: link.supplierId,
                                            productId: link.productId,
                                          })
                                        }
                                        title={cat.inspector.unlinkSupplierTitle}
                                        aria-label={cat.inspector.unlinkSupplierTitle}
                                      >
                                        <Trash2 className="size-3" aria-hidden="true" />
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
                          linkProductSupplierMutation.mutate();
                        }}
                        className="erp-surface-subtle grid gap-2 rounded-[var(--radius-md)] px-3 py-2 sm:grid-cols-2"
                      >
                        <div className="min-w-0 space-y-0.5 sm:col-span-2">
                          <Label htmlFor="link-sup-id">{cat.inspector.linkSupplierLabel}</Label>
                          <Select
                            id="link-sup-id"
                            value={linkSupplierId}
                            onChange={(event) => setLinkSupplierId(event.target.value)}
                            required
                          >
                            <option value="">{cat.inspector.selectSupplierOption}</option>
                            {(catalogSuppliersQuery.data ?? []).map((sup) => (
                              <option key={sup.id} value={sup.id}>
                                {sup.code} — {sup.name}
                              </option>
                            ))}
                          </Select>
                        </div>
                        <div className="space-y-0.5">
                          <Label htmlFor="link-sup-sku">{cat.inspector.vendorSkuLabel}</Label>
                          <Input
                            id="link-sup-sku"
                            value={linkSupplierCode}
                            onChange={(event) => setLinkSupplierCode(event.target.value)}
                            placeholder="YEW-SKU-01"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <Label htmlFor="link-sup-price">{cat.inspector.lastCostLabel}</Label>
                          <Input
                            id="link-sup-price"
                            value={linkLastPurchasePrice}
                            onChange={(event) => setLinkLastPurchasePrice(event.target.value)}
                            placeholder="500.0000"
                            className="font-mono tabular-nums"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <Label htmlFor="link-sup-lead">{cat.inspector.leadTimeLabel}</Label>
                          <Input
                            id="link-sup-lead"
                            value={linkLeadTimeDays}
                            onChange={(event) => setLinkLeadTimeDays(event.target.value)}
                            placeholder="3"
                            className="font-mono tabular-nums"
                          />
                        </div>
                        <div className="flex items-center gap-2 pt-1 pb-1 sm:pt-4">
                          <Checkbox
                            id="link-sup-preferred"
                            checked={linkIsPreferred}
                            onChange={(event) => setLinkIsPreferred(event.target.checked)}
                          />
                          <Label htmlFor="link-sup-preferred">
                            {cat.inspector.setPreferredLabel}
                          </Label>
                        </div>
                        <div className="flex justify-end sm:col-span-2">
                          <Button
                            type="submit"
                            size="sm"
                            disabled={linkProductSupplierMutation.isPending}
                          >
                            {linkProductSupplierMutation.isPending
                              ? cat.inspector.linkingButton
                              : cat.inspector.linkSupplierLabel}
                          </Button>
                        </div>
                      </form>
                    ) : null}
                  </div>
                ) : null}
              </div>
            );
          })()
        ) : (
          <TableSkeleton rows={3} columns={3} label={t.actions.loading} />
        )}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={selectedTaxonomyDetail !== null}
        onClose={() => setSelectedTaxonomyDetail(null)}
        title={
          selectedTaxonomyDetail
            ? formatBilingualName(selectedTaxonomyDetail.name, selectedTaxonomyDetail.nameSecondary)
                .primary
            : t.common.recordDetails
        }
        description={
          selectedTaxonomyDetail?.kind === "category"
            ? cat.categories.title
            : selectedTaxonomyDetail?.kind === "brand"
              ? cat.brands.title
              : selectedTaxonomyDetail?.kind === "unit"
                ? cat.units.title
                : undefined
        }
        testId="catalog-taxonomy-detail-drawer"
        size="md"
        footer={
          <div className="flex justify-end">
            <Button
              type="button"
              variant="outline"
              size="sm"
              onClick={() => setSelectedTaxonomyDetail(null)}
            >
              {t.common.close}
            </Button>
          </div>
        }
      >
        {selectedTaxonomyDetail ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              {selectedTaxonomyDetail.kind === "unit" ? (
                <DetailField label={t.table.code} value={selectedTaxonomyDetail.code} mono />
              ) : null}
              <DetailField label={t.table.name} value={selectedTaxonomyDetail.name} />
              {selectedTaxonomyDetail.nameSecondary ? (
                <DetailField
                  label={t.common.secondaryNameLabel}
                  value={
                    <span className="font-myanmar">{selectedTaxonomyDetail.nameSecondary}</span>
                  }
                />
              ) : null}
              {selectedTaxonomyDetail.kind === "unit" ? (
                <DetailField
                  label={cat.units.precisionHeader}
                  value={
                    <StatusBadge
                      status={selectedTaxonomyDetail.allowsDecimal ? "ACTIVE" : "DRAFT"}
                      label={
                        selectedTaxonomyDetail.allowsDecimal ? cat.units.decimal : cat.units.integer
                      }
                    />
                  }
                />
              ) : null}
            </DetailSummaryGrid>
          </div>
        ) : null}
      </SlideOverDrawer>

      <BarcodeScannerModal
        open={scannerTarget !== null}
        onClose={() => setScannerTarget(null)}
        mode="assign"
        onScan={(scannedCode) => {
          if (scannerTarget === "create") {
            setBarcode(scannedCode);
            pushToast({
              title: formatMessage(cat.messages.scannedBarcodeForCreate, {
                barcode: scannedCode,
              }),
              variant: "info",
            });
          } else if (scannerTarget === "edit" && productDetailQuery.data) {
            patchProductEditDraft(productDetailQuery.data, { barcode: scannedCode });
            pushToast({
              title: formatMessage(cat.messages.scannedBarcodeForSave, {
                barcode: scannedCode,
              }),
              variant: "info",
            });
          }
          setScannerTarget(null);
        }}
      />
    </div>
  );
}
