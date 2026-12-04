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
import { useI18n } from "@/i18n/i18n-provider";
import type { TranslateFn } from "@/i18n/types";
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
  t: TranslateFn,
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
    throw new Error(extractApiErrorMessage(presignErr, t("catalog.errors.presignFailed")));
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
    throw new Error(t("catalog.errors.uploadStatusFailed", { status: uploadRes.status }));
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, t("catalog.errors.verifyFailed")));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

function CatalogLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />;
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadCategories")));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.loadBrands")));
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadUnits")));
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadProducts")));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.loadProductDetail")));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.loadLinkedSuppliers")));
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
        throw new Error(extractApiErrorMessage(error, t("errors.loadSuppliers")));
      }
      return data.data;
    },
  });

  const effectiveBaseUnitId = baseUnitId || unitsQuery.data?.[0]?.id || "";

  const createProductMutation = useMutation({
    mutationFn: async () => {
      const normalizedReorder = reorderLevel.trim() || "0";
      if (!isValidQuantityInput(normalizedReorder)) {
        throw new Error(t("catalog.errors.invalidReorderLevel"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createProduct")));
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
      const message = t("catalog.messages.createdProduct", {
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
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createProduct"));
    },
  });

  const saveConversionMutation = useMutation({
    mutationFn: async () => {
      if (!productDetailQuery.data || !convUnitId || !convFactor.trim()) {
        throw new Error(t("catalog.errors.selectConversionUnit"));
      }
      if (!isValidConversionFactorInput(convFactor.trim())) {
        throw new Error(t("catalog.errors.invalidConversionFactor"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.saveConversion")));
      }
      return data;
    },
    onSuccess: () => {
      setConvUnitId("");
      setConvFactor("");
      setConvPrice("");
      setFeedbackError(null);
      const message = t("catalog.messages.savedConversions");
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-product-units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.saveConversion"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createCategory")));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setFeedbackError(null);
      const message = t("catalog.messages.createdCategory", { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createCategory"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createBrand")));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewBrandName("");
      setNewBrandNameSecondary("");
      setFeedbackError(null);
      const message = t("catalog.messages.createdBrand", { name: created.name });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["brands"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createBrand"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createUnit")));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewUnitCode("");
      setNewUnitName("");
      setNewUnitNameSecondary("");
      setNewUnitAllowsDecimal(false);
      setFeedbackError(null);
      const message = t("catalog.messages.createdUnit", {
        code: created.code,
        name: created.name,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createUnit"));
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
        throw new Error(t("catalog.errors.skuNameRequired"));
      }
      const barcodeCheck = validateBarcodeInput(draft.barcode);
      if (!barcodeCheck.valid) {
        throw new Error(t("errors.invalidBarcodeLength"));
      }
      const trimmedReorder = draft.reorderLevel.trim() || "0";
      if (!isValidQuantityInput(trimmedReorder)) {
        throw new Error(t("catalog.errors.invalidReorderLevel"));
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
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updateProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      setProductEditDraft(null);
      setRecentCreatedProducts((prev) =>
        prev.map((item) => (item.id === updated.id ? updated : item)),
      );
      const message = t("catalog.messages.updatedProduct", {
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
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateProduct"));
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
        throw new Error(t("catalog.errors.selectProductFirst"));
      }
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: selectedProductId } },
        body: { attachmentId },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.updateAttachment")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.attachment
        ? t("catalog.messages.attachedFile", {
            filename: updated.attachment.filename,
            sku: updated.sku,
          })
        : t("catalog.messages.removedAttachment", { sku: updated.sku });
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
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateAttachment"));
    },
  });

  const linkProductSupplierMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProductId || !linkSupplierId) {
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
          productId: selectedProductId,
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
      const message = t("catalog.messages.linkedSupplier", {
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
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.linkSupplier"));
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
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.updateSupplierLink"));
    },
  });

  const unlinkProductSupplierMutation = useMutation({
    mutationFn: async (input: { supplierId: string; productId: string }) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.unlinkSupplier")));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      const message = t("catalog.messages.unlinkedSupplier");
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.unlinkSupplier"));
    },
  });

  async function handleUploadForCreateProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, t);
      setCreateAttachmentId(uploaded.id);
      setCreateAttachmentFilename(uploaded.filename);
      pushToast({
        title: t("catalog.messages.uploadedFile", { filename: uploaded.filename }),
        variant: "success",
      });
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.uploadAttachment"));
    } finally {
      setIsUploadingProductAttachment(false);
    }
  }

  async function handleUploadForExistingProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file, t);
      await updateProductAttachmentMutation.mutateAsync(uploaded.id);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.uploadAttachment"));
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
      setFeedbackError(extractApiErrorMessage(error, t("catalog.errors.downloadUrl")));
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
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          eyebrow={t("domains.supplyChain")}
          title={t("pages.catalog.title")}
          subtitle={t("pages.catalog.subtitle")}
        />
        <PermissionDeniedAlert permission="products.read" />
      </div>
    );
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
        eyebrow={t("domains.supplyChain")}
        title={t("pages.catalog.title")}
        subtitle={t("pages.catalog.subtitle")}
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
              <span>{t("actions.newProduct")}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("catalog.alerts.actionFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>{t("common.success")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel={t("catalog.metrics.ariaLabel")}
        items={[
          {
            id: "catalog-products-count",
            label: t("pos.productCatalog"),
            value: productsMeta?.totalItems ?? products.length,
            detail: categoryFilter
              ? t("catalog.metrics.filteredCategory")
              : t("catalog.metrics.activeSkus"),
            tone: "accent",
            icon: <Boxes className="size-4" />,
            active: activeTab === "products",
            onClick: () => setActiveTab("products"),
          },
          {
            id: "catalog-categories-count",
            label: t("common.categories"),
            value: categories.length,
            detail: t("catalog.metrics.categoriesDetail"),
            icon: <Tag className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-brands-count",
            label: t("common.brands"),
            value: brands.length,
            detail: t("catalog.metrics.brandsDetail"),
            icon: <Layers className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-units-count",
            label: t("common.measurementUnits"),
            value: units.length,
            detail: t("catalog.metrics.unitsDetail"),
            icon: <Ruler className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] px-3 py-1.5">
          <div
            className="erp-tablist erp-tablist--wrap max-w-full min-w-0 gap-y-1.5"
            role="tablist"
            aria-label={t("catalog.tabs.ariaLabel")}
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "products"}
              aria-controls="catalog-products-panel"
              onClick={() => setActiveTab("products")}
              className="erp-tab flex items-center gap-1.5"
            >
              <Boxes className="size-3.5" aria-hidden="true" />
              <span>{t("pos.productCatalog")}</span>
              <span className="erp-type-caption text-current opacity-75">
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
              <span>{t("actions.manageTaxonomy")}</span>
            </button>
          </div>
        </div>

        {activeTab === "products" ? (
          <section id="catalog-products-panel" aria-label={t("pos.productCatalog")}>
            <h2 id="product-catalog-heading" className="sr-only">
              {t("pos.productCatalog")}
            </h2>
            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={(val) => {
                setSearchTerm(val);
                setProductsPage(1);
              }}
              searchInputId="product-search"
              searchLabel={t("catalog.products.searchLabel")}
              searchPlaceholder={t("catalog.products.searchPlaceholder")}
              summaryText={t("catalog.products.summaryCount", {
                count: productsMeta?.totalItems ?? products.length,
              })}
              filters={
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Label htmlFor="product-category-filter" className="sr-only">
                    {t("catalog.products.filterByCategory")}
                  </Label>
                  <Select
                    id="product-category-filter"
                    aria-label={t("catalog.products.filterByCategory")}
                    className="w-full sm:w-52"
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value);
                      setProductsPage(1);
                    }}
                  >
                    <option value="">{t("filters.allCategories")}</option>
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
                        ? t("catalog.products.clearWithCategory", {
                            category: activeCategory.name,
                          })
                        : t("actions.clear")}
                    </Button>
                  ) : null}
                </div>
              }
            />

            {productsQuery.isLoading ? (
              <div className="p-4">
                <TableSkeleton rows={6} columns={6} label={t("actions.loading")} />
              </div>
            ) : products.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  description={t("emptyStates.tryDifferentFilter")}
                  actionLabel={canWrite ? t("actions.newProduct") : undefined}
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
                        <th>{t("table.sku")}</th>
                        <th className="min-w-[160px]">{t("table.name")}</th>
                        <th>{t("table.unit")}</th>
                        <th className="text-end">{t("table.price")}</th>
                        <th className="text-end">{t("table.wacCost")}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t("actions.viewDetails")}</span>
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
                        const categoryBrandMeta = `${product.categoryName ?? t("catalog.products.uncategorized")} · ${product.brandName ?? t("catalog.products.noBrand")}`;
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
                            <td data-label={t("table.sku")} className="whitespace-nowrap">
                              <div className="min-w-0">
                                <div className="erp-type-table-cell font-mono font-semibold text-[var(--text-primary)]">
                                  {product.sku}
                                </div>
                                {product.barcode ? (
                                  <div className="erp-type-caption mt-0.5 flex items-center gap-1 font-mono text-[var(--text-secondary)]">
                                    <ScanBarcode className="size-3 shrink-0" aria-hidden="true" />
                                    <span>{product.barcode}</span>
                                  </div>
                                ) : (
                                  <div className="erp-type-caption mt-0.5 text-[var(--text-muted)]">
                                    {t("catalog.products.noBarcode")}
                                  </div>
                                )}
                              </div>
                            </td>
                            <td
                              data-label={t("table.name")}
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
                                  className="erp-type-caption erp-cell-clamp text-[var(--text-muted)]"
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
                            <td
                              data-label={t("table.unit")}
                              className="erp-type-table-cell whitespace-nowrap"
                            >
                              <span className="min-w-0">
                                <span className="font-mono font-semibold text-[var(--text-primary)]">
                                  {product.baseUnitCode}
                                </span>{" "}
                                <span className="erp-type-caption text-[var(--text-muted)]">
                                  (
                                  {product.baseUnitAllowsDecimal
                                    ? t("catalog.units.decimal")
                                    : t("catalog.units.integer")}
                                  )
                                </span>
                              </span>
                            </td>
                            <td
                              data-label={t("table.price")}
                              className="text-end whitespace-nowrap"
                            >
                              <div className="min-w-0">
                                <div className="erp-type-table-cell font-semibold text-[var(--text-primary)]">
                                  {formatMoneyDisplay(
                                    product.defaultSellingPrice,
                                    currencyScale,
                                    currency,
                                  )}
                                </div>
                                {marginPct ? (
                                  <div
                                    className={`erp-type-caption ${
                                      toDecimal(marginPct).gte(0)
                                        ? "text-[var(--status-success-fg)]"
                                        : "text-[var(--status-danger-fg)]"
                                    }`}
                                  >
                                    {t("catalog.products.marginPct", { pct: marginPct })}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={t("table.wacCost")}
                              className="erp-type-table-cell text-end whitespace-nowrap text-[var(--text-secondary)]"
                            >
                              {formatMoneyDisplay(product.averageCost, currencyScale, currency)}
                            </td>
                            <RowChevronCell
                              label={`${t("catalog.products.manageProduct")}: ${product.sku}`}
                              dataLabel={t("actions.viewDetails")}
                              onOpen={() => setSelectedProductId(product.id)}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {productsMeta && productsMeta.totalPages > 1 ? (
                  <div className="erp-type-caption flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-secondary)]">
                    <span className="tabular-nums">
                      {t("catalog.pagination.productsPageSummary", {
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
                        {t("pagination.previous")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasNextPage}
                        onClick={() => setProductsPage((p) => p + 1)}
                      >
                        {t("pagination.next")}
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : (
          <section
            id="catalog-setup-panel"
            aria-label={t("catalog.tabs.setupAriaLabel")}
            className="p-4"
          >
            <div className="grid gap-4 lg:grid-cols-3">
              <Card variant="inspector" className="overflow-hidden">
                <CardHeader className="border-b border-[var(--border-subtle)]">
                  <CardTitle>{t("common.categories")}</CardTitle>
                  <CardDescription>{t("catalog.categories.description")}</CardDescription>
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
                      <Label htmlFor="cat-name">{t("common.categoryName")}</Label>
                      <Input
                        id="cat-name"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder={t("catalog.categories.namePlaceholder")}
                        required
                      />
                      <Label htmlFor="cat-name-secondary">{t("common.secondaryNameLabel")}</Label>
                      <Input
                        id="cat-name-secondary"
                        value={newCategoryNameSecondary}
                        onChange={(event) => setNewCategoryNameSecondary(event.target.value)}
                        placeholder={t("common.secondaryNamePlaceholder")}
                      />
                      <Button type="submit" size="sm" disabled={createCategoryMutation.isPending}>
                        {t("actions.addCategory")}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="categories-heading" className="sr-only">
                    {t("common.categories")}
                  </h3>
                  <ResponsiveTableWrapper headingId="categories-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[130px]">{t("table.name")}</th>
                          <th>{t("table.status")}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t("actions.viewDetails")}</span>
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
                              <td data-label={t("table.name")} className="min-w-[130px]">
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {catLabel.primary}
                                  </div>
                                  {catLabel.secondary ? (
                                    <div className="erp-type-caption font-myanmar erp-cell-clamp text-[var(--text-muted)]">
                                      {catLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge status="ACTIVE" label={t("status.ACTIVE")} />
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${catLabel.primary}`}
                                dataLabel={t("actions.viewDetails")}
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
                  <CardTitle>{t("common.brands")}</CardTitle>
                  <CardDescription>{t("catalog.brands.description")}</CardDescription>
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
                      <Label htmlFor="brand-name">{t("catalog.brands.nameLabel")}</Label>
                      <Input
                        id="brand-name"
                        value={newBrandName}
                        onChange={(event) => setNewBrandName(event.target.value)}
                        placeholder={t("catalog.brands.namePlaceholder")}
                        required
                      />
                      <Label htmlFor="brand-name-secondary">{t("common.secondaryNameLabel")}</Label>
                      <Input
                        id="brand-name-secondary"
                        value={newBrandNameSecondary}
                        onChange={(event) => setNewBrandNameSecondary(event.target.value)}
                        placeholder={t("common.secondaryNamePlaceholder")}
                      />
                      <Button type="submit" size="sm" disabled={createBrandMutation.isPending}>
                        {t("catalog.brands.addButton")}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="brands-heading" className="sr-only">
                    {t("common.brands")}
                  </h3>
                  <ResponsiveTableWrapper headingId="brands-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[130px]">{t("table.name")}</th>
                          <th>{t("table.status")}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t("actions.viewDetails")}</span>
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
                              <td data-label={t("table.name")} className="min-w-[130px]">
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {brandLabel.primary}
                                  </div>
                                  {brandLabel.secondary ? (
                                    <div className="erp-type-caption font-myanmar erp-cell-clamp text-[var(--text-muted)]">
                                      {brandLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t("table.status")}>
                                <StatusBadge status="ACTIVE" label={t("status.ACTIVE")} />
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${brandLabel.primary}`}
                                dataLabel={t("actions.viewDetails")}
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
                  <CardTitle>{t("common.measurementUnits")}</CardTitle>
                  <CardDescription>{t("catalog.units.description")}</CardDescription>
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
                          <Label htmlFor="unit-code">{t("table.code")}</Label>
                          <Input
                            id="unit-code"
                            value={newUnitCode}
                            onChange={(event) => setNewUnitCode(event.target.value)}
                            placeholder={t("catalog.units.codePlaceholder")}
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="unit-name">{t("table.name")}</Label>
                          <Input
                            id="unit-name"
                            value={newUnitName}
                            onChange={(event) => setNewUnitName(event.target.value)}
                            placeholder={t("catalog.units.namePlaceholder")}
                            required
                          />
                        </div>
                      </div>
                      <Label htmlFor="unit-name-secondary">{t("common.secondaryNameLabel")}</Label>
                      <Input
                        id="unit-name-secondary"
                        value={newUnitNameSecondary}
                        onChange={(event) => setNewUnitNameSecondary(event.target.value)}
                        placeholder={t("common.secondaryNamePlaceholder")}
                      />
                      <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                        <Checkbox
                          checked={newUnitAllowsDecimal}
                          onChange={(event) => setNewUnitAllowsDecimal(event.target.checked)}
                        />
                        {t("catalog.units.allowDecimalLabel")}
                      </label>
                      <Button type="submit" size="sm" disabled={createUnitMutation.isPending}>
                        {t("catalog.units.addButton")}
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="units-heading" className="sr-only">
                    {t("common.measurementUnits")}
                  </h3>
                  <ResponsiveTableWrapper headingId="units-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.code")}</th>
                          <th>{t("table.name")}</th>
                          <th>{t("catalog.units.precisionHeader")}</th>
                          <th className="w-8 text-end">
                            <span className="sr-only">{t("actions.viewDetails")}</span>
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
                                data-label={t("table.code")}
                                className="erp-type-table-cell font-mono font-semibold"
                              >
                                {unit.code}
                              </td>
                              <td data-label={t("table.name")}>
                                <div className="min-w-0">
                                  <div className="erp-cell-clamp font-medium text-[var(--text-primary)]">
                                    {unitLabel.primary}
                                  </div>
                                  {unitLabel.secondary ? (
                                    <div className="erp-type-caption font-myanmar erp-cell-clamp text-[var(--text-muted)]">
                                      {unitLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td
                                data-label={t("catalog.units.precisionHeader")}
                                className="erp-type-table-cell"
                              >
                                {unit.allowsDecimal
                                  ? t("catalog.units.decimal")
                                  : t("catalog.units.integer")}
                              </td>
                              <RowChevronCell
                                label={`${t("actions.viewDetails")}: ${unit.code}`}
                                dataLabel={t("actions.viewDetails")}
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
        title={t("actions.createProduct")}
        description={t("catalog.createDrawer.description")}
        testId="catalog-create-product-drawer"
        size="lg"
        footer={
          <div className="flex justify-end gap-2">
            <Button type="button" variant="ghost" onClick={() => setCreateDrawerOpen(false)}>
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              form="catalog-create-product-form"
              disabled={createProductMutation.isPending}
            >
              {createProductMutation.isPending ? t("actions.creating") : t("actions.createProduct")}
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
              <AlertTitle>{t("catalog.createDrawer.errorTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="prod-sku">{t("table.sku")}</Label>
            <Input
              id="prod-sku"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              placeholder={t("catalog.createDrawer.skuPlaceholder")}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name">{t("catalog.createDrawer.nameLabel")}</Label>
            <Input
              id="prod-name"
              value={productName}
              onChange={(event) => setProductName(event.target.value)}
              placeholder={t("catalog.createDrawer.namePlaceholder")}
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name-secondary">{t("common.secondaryNameLabel")}</Label>
            <Input
              id="prod-name-secondary"
              value={productNameSecondary}
              onChange={(event) => setProductNameSecondary(event.target.value)}
              placeholder={t("common.secondaryNamePlaceholder")}
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-barcode">{t("catalog.createDrawer.barcodeLabel")}</Label>
            <div className="flex items-center gap-2">
              <Input
                id="prod-barcode"
                value={barcode}
                maxLength={BARCODE_MAX_LENGTH}
                onChange={(event) => setBarcode(event.target.value)}
                placeholder={t("catalog.createDrawer.barcodePlaceholder")}
                className="min-w-0 flex-1 font-mono"
              />
              <Button
                type="button"
                variant="outline"
                onClick={() => setScannerTarget("create")}
                className="shrink-0"
                data-testid="create-product-scan-barcode-btn"
              >
                <ScanBarcode className="me-1.5 size-4" aria-hidden="true" />
                {t("actions.scan")}
              </Button>
            </div>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-category">{t("table.category")}</Label>
            <Select
              id="prod-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">{t("catalog.products.uncategorized")}</option>
              {categories.map((catItem) => (
                <option key={catItem.id} value={catItem.id}>
                  {formatBilingualName(catItem.name, catItem.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-brand">{t("table.brand")}</Label>
            <Select
              id="prod-brand"
              value={brandId}
              onChange={(event) => setBrandId(event.target.value)}
            >
              <option value="">{t("catalog.products.noBrand")}</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {formatBilingualName(brand.name, brand.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-base-unit">{t("catalog.createDrawer.baseUnitLabel")}</Label>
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
              <p className="erp-type-helper-text text-[var(--status-warning-fg)]">
                {t("catalog.createDrawer.noUnitsHint")}
              </p>
            ) : null}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-price">
              {t("catalog.createDrawer.sellingPriceLabel", { currency })}
            </Label>
            <Input
              id="prod-price"
              value={defaultSellingPrice}
              onChange={(event) => setDefaultSellingPrice(event.target.value)}
              placeholder="850"
              className="font-sans tabular-nums"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-tax">{t("catalog.createDrawer.taxRateLabel")}</Label>
            <Input
              id="prod-tax"
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
              placeholder="0.00"
              className="font-sans tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-reorder">{t("catalog.createDrawer.reorderLevelLabel")}</Label>
            <Input
              id="prod-reorder"
              value={reorderLevel}
              onChange={(event) => setReorderLevel(event.target.value)}
              placeholder="10"
              className="font-sans tabular-nums"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="prod-attachment">{t("catalog.createDrawer.attachmentLabel")}</Label>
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
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("catalog.createDrawer.uploadedPrefix")}{" "}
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
            ? t("catalog.inspector.titleWithSku", { sku: productDetailQuery.data.sku })
            : t("catalog.inspector.title")
        }
        description={
          productDetailQuery.data
            ? t("catalog.inspector.description", {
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
              {t("common.close")}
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
                        ? t("actions.saving")
                        : t("actions.saveChanges")}
                    </Button>
                  );
                })()
              : null}
          </div>
        }
      >
        {productDetailQuery.isError ? (
          <Alert variant="destructive" role="alert">
            <AlertTitle>{t("catalog.inspector.loadErrorTitle")}</AlertTitle>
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
                    <AlertTitle>{t("catalog.alerts.actionFailed")}</AlertTitle>
                    <AlertDescription>{feedbackError}</AlertDescription>
                  </Alert>
                ) : null}

                {/* Compact KPI & Stock Summary Strip */}
                <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 rounded-[var(--radius-md)] px-3 py-2">
                  <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
                    <div>
                      <span className="erp-type-label block text-[var(--text-muted)]">
                        {t("catalog.inspector.baseSellingPrice")}
                      </span>
                      <span className="erp-type-body-strong text-[var(--text-primary)]">
                        {formatMoneyDisplay(detail.defaultSellingPrice, currencyScale, currency)} /{" "}
                        {detail.baseUnitCode}
                      </span>
                    </div>
                    <div>
                      <span className="erp-type-label block text-[var(--text-muted)]">
                        {t("table.wacCost")}
                      </span>
                      <span className="erp-type-body-strong font-medium text-[var(--text-secondary)]">
                        {formatMoneyDisplay(detail.averageCost, currencyScale, currency)}
                      </span>
                    </div>
                    <div>
                      <span className="erp-type-label block text-[var(--text-muted)]">
                        {t("catalog.inspector.stockBalancesLabel")}
                      </span>
                      {detail.branchBalances.length > 0 ? (
                        <div className="erp-type-caption flex flex-wrap items-center gap-1.5 font-medium text-[var(--text-primary)]">
                          {detail.branchBalances.map((bal) => (
                            <span
                              key={bal.branchId}
                              className="rounded-[var(--radius-xs)] bg-[var(--bg-surface)] px-1.5 py-0.5 ring-1 ring-[var(--border-subtle)]"
                            >
                              <span className="font-mono">{bal.branchCode}</span>:{" "}
                              <QuantityDisplay
                                value={bal.quantityOnHand}
                                scale={quantityScale}
                                unitCode={detail.baseUnitCode}
                              />
                            </span>
                          ))}
                        </div>
                      ) : (
                        <span className="erp-type-caption text-[var(--text-muted)]">
                          {t("catalog.inspector.noStockYet")}
                        </span>
                      )}
                    </div>
                    {derivedConversionPreview ? (
                      <div>
                        <span className="erp-type-label block text-[var(--text-muted)]">
                          {t("catalog.inspector.derivedPackagePrice")}
                        </span>
                        <span className="erp-type-body-strong text-[var(--accent-interactive)]">
                          {derivedConversionPreview}
                        </span>
                      </div>
                    ) : null}
                  </div>
                  <StatusBadge
                    status={detail.isActive ? "ACTIVE" : "INACTIVE"}
                    label={detail.isActive ? t("status.ACTIVE") : t("status.INACTIVE")}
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
                      <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                        {t("catalog.inspector.detailsSectionTitle")}
                      </h3>
                      <div className="flex flex-wrap items-center gap-3">
                        <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                          <Checkbox
                            id="edit-prod-active"
                            checked={editDraft.isActive}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { isActive: event.target.checked })
                            }
                          />
                          <span>{t("catalog.inspector.activeStatusLabel")}</span>
                        </label>
                        <label className="erp-type-label flex cursor-pointer items-center gap-1.5 text-[var(--text-secondary)]">
                          <Checkbox
                            id="edit-prod-tax-exempt"
                            checked={editDraft.isTaxExempt}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { isTaxExempt: event.target.checked })
                            }
                          />
                          <span>{t("catalog.inspector.taxExemptLabel")}</span>
                        </label>
                      </div>
                    </div>

                    <div className="grid gap-2 sm:grid-cols-6">
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-sku">{t("table.sku")}</Label>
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
                        <Label htmlFor="edit-prod-name">
                          {t("catalog.createDrawer.nameLabel")}
                        </Label>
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
                          {t("common.secondaryNameLabel")}
                        </Label>
                        <Input
                          id="edit-prod-name-secondary"
                          value={editDraft.nameSecondary}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { nameSecondary: event.target.value })
                          }
                          placeholder={t("common.secondaryNamePlaceholder")}
                        />
                      </div>
                      <div
                        className="space-y-0.5 sm:col-span-3"
                        data-testid="inspector-barcode-section"
                      >
                        <Label htmlFor="inspector-barcode-input">
                          {t("catalog.inspector.barcodeInputLabel")}
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Input
                            id="inspector-barcode-input"
                            value={editDraft.barcode}
                            maxLength={BARCODE_MAX_LENGTH}
                            onChange={(event) =>
                              patchProductEditDraft(detail, { barcode: event.target.value })
                            }
                            placeholder={t("catalog.inspector.barcodeInputPlaceholder")}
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
                            <span>{t("actions.scan")}</span>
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
                              {t("actions.clear")}
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-category">{t("table.category")}</Label>
                        <Select
                          id="edit-prod-category"
                          value={editDraft.categoryId}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { categoryId: event.target.value })
                          }
                        >
                          <option value="">{t("catalog.products.uncategorized")}</option>
                          {categories.map((c) => (
                            <option key={c.id} value={c.id}>
                              {formatBilingualName(c.name, c.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-brand">{t("table.brand")}</Label>
                        <Select
                          id="edit-prod-brand"
                          value={editDraft.brandId}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { brandId: event.target.value })
                          }
                        >
                          <option value="">{t("catalog.products.noBrand")}</option>
                          {brands.map((b) => (
                            <option key={b.id} value={b.id}>
                              {formatBilingualName(b.name, b.nameSecondary).combined}
                            </option>
                          ))}
                        </Select>
                      </div>
                      <div className="min-w-0 space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-base-unit">
                          {t("catalog.createDrawer.baseUnitLabel")}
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
                          {t("catalog.createDrawer.sellingPriceLabel", { currency })}
                        </Label>
                        <Input
                          id="edit-prod-price"
                          value={editDraft.defaultSellingPrice}
                          onChange={(event) =>
                            patchProductEditDraft(detail, {
                              defaultSellingPrice: event.target.value,
                            })
                          }
                          className="font-sans tabular-nums"
                          required
                        />
                      </div>
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-tax">
                          {t("catalog.createDrawer.taxRateLabel")}
                        </Label>
                        <Input
                          id="edit-prod-tax"
                          value={editDraft.taxRate}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { taxRate: event.target.value })
                          }
                          disabled={editDraft.isTaxExempt}
                          className="font-sans tabular-nums"
                        />
                      </div>
                      <div className="space-y-0.5 sm:col-span-2">
                        <Label htmlFor="edit-prod-reorder">
                          {t("catalog.createDrawer.reorderLevelLabel")}
                        </Label>
                        <Input
                          id="edit-prod-reorder"
                          value={editDraft.reorderLevel}
                          onChange={(event) =>
                            patchProductEditDraft(detail, { reorderLevel: event.target.value })
                          }
                          className="font-sans tabular-nums"
                          required
                        />
                      </div>
                    </div>
                  </form>
                ) : (
                  <DetailSummaryGrid>
                    <DetailField label={t("table.sku")} value={detail.sku} mono />
                    <DetailField
                      label={t("catalog.inspector.barcodeInputLabel")}
                      value={detail.barcode ?? t("catalog.products.noBarcode")}
                      mono={Boolean(detail.barcode)}
                    />
                    <DetailField
                      label={t("catalog.createDrawer.nameLabel")}
                      value={detail.name}
                      fullWidth
                    />
                    {detail.nameSecondary ? (
                      <DetailField
                        label={t("common.secondaryNameLabel")}
                        value={<span className="font-myanmar">{detail.nameSecondary}</span>}
                        fullWidth
                      />
                    ) : null}
                    <DetailField
                      label={t("table.category")}
                      value={detail.categoryName ?? t("catalog.products.uncategorized")}
                    />
                    <DetailField
                      label={t("table.brand")}
                      value={detail.brandName ?? t("catalog.products.noBrand")}
                    />
                    <DetailField
                      label={t("catalog.createDrawer.taxRateLabel")}
                      value={
                        detail.isTaxExempt
                          ? t("catalog.inspector.taxExemptLabel")
                          : `${detail.taxRate}%`
                      }
                    />
                    <DetailField
                      label={t("catalog.createDrawer.reorderLevelLabel")}
                      value={`${detail.reorderLevel} ${detail.baseUnitCode}`}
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
                      <h3 className="erp-type-subsection-title text-[var(--text-primary)]">
                        {t("catalog.inspector.attachmentTitle")}
                      </h3>
                      {detail.attachment ? (
                        <span className="erp-type-caption truncate font-mono text-[var(--text-secondary)]">
                          · {detail.attachment.filename} (
                          {(detail.attachment.byteSize / 1024).toFixed(1)} KB)
                        </span>
                      ) : (
                        <span className="erp-type-caption text-[var(--text-muted)]">
                          · {t("catalog.inspector.noAttachment")}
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
                          <Download className="me-1 size-3" aria-hidden="true" />
                          {t("catalog.inspector.downloadButton")}
                        </Button>
                        {canWrite ? (
                          <Button
                            type="button"
                            size="xs"
                            variant="ghost"
                            disabled={updateProductAttachmentMutation.isPending}
                            onClick={() => updateProductAttachmentMutation.mutate(null)}
                          >
                            <Trash2 className="me-1 size-3" aria-hidden="true" />
                            {t("actions.remove")}
                          </Button>
                        ) : null}
                      </div>
                    ) : null}
                  </div>

                  {canWrite ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <Label htmlFor="detail-prod-attachment" className="shrink-0">
                        {detail.attachment
                          ? t("catalog.inspector.replaceAttachment")
                          : t("catalog.inspector.uploadAttachment")}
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
                    className="erp-type-subsection-title text-[var(--text-primary)]"
                  >
                    {t("catalog.inspector.conversionsTitle")}
                  </h3>
                  <ResponsiveTableWrapper headingId="conversions-heading" mode="stack" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t("table.unit")}</th>
                          <th>{t("catalog.inspector.factorToBase")}</th>
                          <th>{t("catalog.inspector.optionalUnitPrice")}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {detail.unitConversions.length === 0 ? (
                          <tr>
                            <td colSpan={3} className="text-[var(--text-secondary)]">
                              {t("catalog.inspector.noConversions")}
                            </td>
                          </tr>
                        ) : (
                          detail.unitConversions.map((conv) => (
                            <tr key={conv.id}>
                              <td data-label={t("table.unit")} data-stack-primary>
                                {conv.unitCode} — {conv.unitName}
                              </td>
                              <td
                                data-label={t("catalog.inspector.factorToBase")}
                                className="erp-type-table-cell whitespace-nowrap"
                              >
                                {formatConversionFactorDisplay(conv.factorToBase)}{" "}
                                {detail.baseUnitCode}
                              </td>
                              <td
                                data-label={t("catalog.inspector.optionalUnitPrice")}
                                className="erp-type-table-cell whitespace-nowrap"
                              >
                                {conv.defaultUnitPrice
                                  ? formatMoneyDisplay(
                                      conv.defaultUnitPrice,
                                      currencyScale,
                                      currency,
                                    )
                                  : t("catalog.inspector.derivedFromBase")}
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
                        <Label htmlFor="conv-unit">
                          {t("catalog.inspector.alternateUnitLabel")}
                        </Label>
                        <Select
                          id="conv-unit"
                          value={convUnitId}
                          onChange={(event) => setConvUnitId(event.target.value)}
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

                      <div className="space-y-0.5">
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

                      <div className="space-y-0.5">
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

                      <div className="flex justify-end sm:col-span-3">
                        <Button type="submit" size="sm" disabled={saveConversionMutation.isPending}>
                          {saveConversionMutation.isPending
                            ? t("actions.saving")
                            : t("catalog.inspector.saveConversionButton")}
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
                      className="erp-type-subsection-title text-[var(--text-primary)]"
                    >
                      {t("catalog.inspector.linkedSuppliersTitle")}
                    </h3>

                    <ResponsiveTableWrapper
                      headingId="product-suppliers-heading"
                      mode="stack"
                      flush
                    >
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
                          {(productSuppliersQuery.data ?? []).length === 0 ? (
                            <tr>
                              <td
                                colSpan={canWriteSuppliers ? 6 : 5}
                                className="text-[var(--text-secondary)]"
                              >
                                {t("catalog.inspector.noSuppliers")}
                              </td>
                            </tr>
                          ) : (
                            (productSuppliersQuery.data ?? []).map((link) => (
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
                                  className="erp-type-table-cell text-end whitespace-nowrap"
                                >
                                  {link.lastPurchasePrice
                                    ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                                    : "—"}
                                </td>
                                <td
                                  data-label={t("table.lead")}
                                  className="erp-type-table-cell text-end whitespace-nowrap"
                                >
                                  {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                                    ? t("common.daysShort", {
                                        days: link.leadTimeDays,
                                      })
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
                                        title={t("catalog.inspector.togglePreferredTitle")}
                                        aria-label={t("catalog.inspector.togglePreferredTitle")}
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
                                        title={t("catalog.inspector.unlinkSupplierTitle")}
                                        aria-label={t("catalog.inspector.unlinkSupplierTitle")}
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
                        <div className="space-y-0.5">
                          <Label htmlFor="link-sup-sku">{t("common.vendorSkuOptional")}</Label>
                          <Input
                            id="link-sup-sku"
                            value={linkSupplierCode}
                            onChange={(event) => setLinkSupplierCode(event.target.value)}
                            placeholder="YEW-SKU-01"
                          />
                        </div>
                        <div className="space-y-0.5">
                          <Label htmlFor="link-sup-price">
                            {t("catalog.lastPurchaseCostLabel")}
                          </Label>
                          <Input
                            id="link-sup-price"
                            value={linkLastPurchasePrice}
                            onChange={(event) => setLinkLastPurchasePrice(event.target.value)}
                            placeholder="500.0000"
                            className="font-sans tabular-nums"
                          />
                        </div>
                        <div className="space-y-0.5">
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
                        <div className="flex items-center gap-2 pt-1 pb-1 sm:pt-4">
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
                          <Button
                            type="submit"
                            size="sm"
                            disabled={linkProductSupplierMutation.isPending}
                          >
                            {linkProductSupplierMutation.isPending
                              ? t("actions.linking")
                              : t("catalog.inspector.linkSupplierLabel")}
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
          <TableSkeleton rows={3} columns={3} label={t("actions.loading")} />
        )}
      </SlideOverDrawer>

      <SlideOverDrawer
        open={selectedTaxonomyDetail !== null}
        onClose={() => setSelectedTaxonomyDetail(null)}
        title={
          selectedTaxonomyDetail
            ? formatBilingualName(selectedTaxonomyDetail.name, selectedTaxonomyDetail.nameSecondary)
                .primary
            : t("common.recordDetails")
        }
        description={
          selectedTaxonomyDetail?.kind === "category"
            ? t("common.categories")
            : selectedTaxonomyDetail?.kind === "brand"
              ? t("common.brands")
              : selectedTaxonomyDetail?.kind === "unit"
                ? t("common.measurementUnits")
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
              {t("common.close")}
            </Button>
          </div>
        }
      >
        {selectedTaxonomyDetail ? (
          <div className="space-y-4">
            <DetailSummaryGrid>
              {selectedTaxonomyDetail.kind === "unit" ? (
                <DetailField label={t("table.code")} value={selectedTaxonomyDetail.code} mono />
              ) : null}
              <DetailField label={t("table.name")} value={selectedTaxonomyDetail.name} />
              {selectedTaxonomyDetail.nameSecondary ? (
                <DetailField
                  label={t("common.secondaryNameLabel")}
                  value={
                    <span className="font-myanmar">{selectedTaxonomyDetail.nameSecondary}</span>
                  }
                />
              ) : null}
              {selectedTaxonomyDetail.kind === "unit" ? (
                <DetailField
                  label={t("catalog.units.precisionHeader")}
                  value={
                    <StatusBadge
                      status={selectedTaxonomyDetail.allowsDecimal ? "ACTIVE" : "DRAFT"}
                      label={
                        selectedTaxonomyDetail.allowsDecimal
                          ? t("catalog.units.decimal")
                          : t("catalog.units.integer")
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
              title: t("catalog.messages.scannedBarcodeForCreate", {
                barcode: scannedCode,
              }),
              variant: "info",
            });
          } else if (scannerTarget === "edit" && productDetailQuery.data) {
            patchProductEditDraft(productDetailQuery.data, { barcode: scannedCode });
            pushToast({
              title: t("catalog.messages.scannedBarcodeForSave", {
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
