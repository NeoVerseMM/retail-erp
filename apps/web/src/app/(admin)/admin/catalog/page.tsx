"use client";

import type { components } from "@retail-erp/api-client";
import { roundMoneyForCurrency, subtractMoney, toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Boxes, Download, Layers, Paperclip, Plus, Ruler, Star, Tag, Trash2 } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  EmptyState,
  FilterToolbar,
  MetricStrip,
  PageHeader,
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
import { API_BASE_URL, apiClient, extractApiErrorMessage } from "@/lib/api";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  isValidConversionFactorInput,
  isValidQuantityInput,
} from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CatalogTab = "products" | "taxonomy";
type ProductSummaryRow = components["schemas"]["ProductSummaryDto"];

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
    throw new Error(
      extractApiErrorMessage(presignErr, "Failed to presign product attachment upload."),
    );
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
    throw new Error(`Product attachment upload failed (${uploadRes.status}).`);
  }

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
    },
  );
  if (confirmErr || !confirmed) {
    throw new Error(extractApiErrorMessage(confirmErr, "Product attachment verification failed."));
  }
  return { id: confirmed.id, filename: confirmed.filename };
}

export default function CatalogPage() {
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

  const [activeTab, setActiveTab] = useState<CatalogTab>("products");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [productsPage, setProductsPage] = useState(1);
  const [createDrawerOpen, setCreateDrawerOpen] = useState(false);
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);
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
        throw new Error(extractApiErrorMessage(error, "Failed to load categories."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load brands."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load units."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load products."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load product detail."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load linked suppliers."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load suppliers."));
      }
      return data.data;
    },
  });

  const effectiveBaseUnitId = baseUnitId || unitsQuery.data?.[0]?.id || "";

  const createProductMutation = useMutation({
    mutationFn: async () => {
      const normalizedReorder = reorderLevel.trim() || "0";
      if (!isValidQuantityInput(normalizedReorder)) {
        throw new Error("Reorder level must be a non-negative decimal with up to 4 decimals.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to create product."));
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
      const message = `Created product ${created.sku} — ${created.name}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create product.");
    },
  });

  const saveConversionMutation = useMutation({
    mutationFn: async () => {
      if (!productDetailQuery.data || !convUnitId || !convFactor.trim()) {
        throw new Error("Select a conversion unit and enter factor to base.");
      }
      if (!isValidConversionFactorInput(convFactor.trim())) {
        throw new Error("Conversion factor must be a positive decimal with up to 6 decimals.");
      }

      const existing = productDetailQuery.data.unitConversions.map((entry) => ({
        unitId: entry.unitId,
        factorToBase: entry.factorToBase,
        defaultUnitPrice: entry.defaultUnitPrice,
        isDefaultSaleUnit: entry.isDefaultSaleUnit,
        isDefaultPurchaseUnit: entry.isDefaultPurchaseUnit,
      }));

      const nextList = [
        ...existing.filter((entry) => entry.unitId !== convUnitId),
        {
          unitId: convUnitId,
          factorToBase: convFactor.trim(),
          defaultUnitPrice: convPrice.trim() ? convPrice.trim() : null,
          isDefaultSaleUnit: false,
          isDefaultPurchaseUnit: false,
        },
      ];

      const { data, error } = await apiClient.PUT("/api/v1/products/{id}/unit-conversions", {
        params: { path: { id: productDetailQuery.data.id } },
        body: { conversions: nextList },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to save unit conversion."));
      }
      return data;
    },
    onSuccess: () => {
      setConvUnitId("");
      setConvFactor("");
      setConvPrice("");
      setFeedbackError(null);
      const message = "Saved product unit conversions.";
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to save unit conversion.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to create category."));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setFeedbackError(null);
      const message = `Created category "${created.name}".`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create category.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to create brand."));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewBrandName("");
      setNewBrandNameSecondary("");
      setFeedbackError(null);
      const message = `Created brand "${created.name}".`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["brands"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create brand.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to create measurement unit."));
      }
      return data;
    },
    onSuccess: (created) => {
      setNewUnitCode("");
      setNewUnitName("");
      setNewUnitNameSecondary("");
      setNewUnitAllowsDecimal(false);
      setFeedbackError(null);
      const message = `Created measurement unit ${created.code} (${created.name}).`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create unit.");
    },
  });

  const updateProductAttachmentMutation = useMutation({
    mutationFn: async (attachmentId: string | null) => {
      if (!selectedProductId) {
        throw new Error("Select a product first.");
      }
      const { data, error } = await apiClient.PATCH("/api/v1/products/{id}", {
        params: { path: { id: selectedProductId } },
        body: { attachmentId },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Unable to update product attachment."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.attachment
        ? `Attached ${updated.attachment.filename} to ${updated.sku}.`
        : `Removed attachment from ${updated.sku}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-detail", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
      void queryClient.invalidateQueries({ queryKey: ["products-pos"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update product attachment.");
    },
  });

  const linkProductSupplierMutation = useMutation({
    mutationFn: async () => {
      if (!selectedProductId || !linkSupplierId) {
        throw new Error("Select a supplier to link.");
      }
      const parsedLead = linkLeadTimeDays.trim()
        ? Number.parseInt(linkLeadTimeDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error("Lead time days must be a non-negative integer.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to link supplier to product."));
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
      const message = `Linked supplier ${linked.supplierCode} to ${linked.sku}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to link supplier.");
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
        throw new Error(extractApiErrorMessage(error, "Unable to update preferred supplier."));
      }
      return data;
    },
    onSuccess: (updated) => {
      setFeedbackError(null);
      const message = updated.isPreferred
        ? `Set ${updated.supplierCode} as preferred supplier for ${updated.sku}.`
        : `Cleared preferred status for ${updated.supplierCode}.`;
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to update supplier link.");
    },
  });

  const unlinkProductSupplierMutation = useMutation({
    mutationFn: async (input: { supplierId: string; productId: string }) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: input.supplierId, productId: input.productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, "Unable to unlink supplier."));
      }
    },
    onSuccess: () => {
      setFeedbackError(null);
      const message = "Removed supplier link from product.";
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["product-suppliers", selectedProductId] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to unlink supplier.");
    },
  });

  async function handleUploadForCreateProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file);
      setCreateAttachmentId(uploaded.id);
      setCreateAttachmentFilename(uploaded.filename);
      pushToast({ title: `Uploaded ${uploaded.filename}.`, variant: "success" });
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : "Unable to upload product attachment.");
    } finally {
      setIsUploadingProductAttachment(false);
    }
  }

  async function handleUploadForExistingProduct(file: File): Promise<void> {
    setFeedbackError(null);
    setIsUploadingProductAttachment(true);
    try {
      const uploaded = await uploadAndVerifyProductAttachment(file);
      await updateProductAttachmentMutation.mutateAsync(uploaded.id);
    } catch (err) {
      setFeedbackError(err instanceof Error ? err.message : "Unable to upload product attachment.");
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
      setFeedbackError(extractApiErrorMessage(error, "Failed to obtain attachment download URL."));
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
    <div className="space-y-3.5">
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
              <Plus className="size-4" aria-hidden="true" />
              <span>{t.actions.newProduct}</span>
            </Button>
          ) : null
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>Catalog action failed</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert>
          <AlertTitle>Success</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <MetricStrip
        ariaLabel="Catalog summary metrics"
        items={[
          {
            id: "catalog-products-count",
            label: t.pos.productCatalog,
            value: productsMeta?.totalItems ?? products.length,
            detail: categoryFilter ? "Filtered category" : "Active SKUs",
            tone: "accent",
            icon: <Boxes className="size-4" />,
            active: activeTab === "products",
            onClick: () => setActiveTab("products"),
          },
          {
            id: "catalog-categories-count",
            label: "Categories",
            value: categories.length,
            detail: "POS grouping",
            icon: <Tag className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-brands-count",
            label: "Brands",
            value: brands.length,
            detail: "Supplier labels",
            icon: <Layers className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
          {
            id: "catalog-units-count",
            label: "Measurement Units",
            value: units.length,
            detail: "Base & alternate UOMs",
            icon: <Ruler className="size-4" />,
            active: activeTab === "taxonomy",
            onClick: () => setActiveTab("taxonomy"),
          },
        ]}
      />

      <Card variant="worklist">
        <div className="flex flex-wrap items-center justify-between gap-3 border-b border-[var(--border-subtle)] px-4 pt-3 pb-2.5">
          <div className="erp-tablist" role="tablist" aria-label="Catalog sections">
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
              searchLabel="Search products"
              searchPlaceholder="Filter by SKU, name, Burmese name, or barcode"
              summaryText={`${productsMeta?.totalItems ?? products.length} products`}
              filters={
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <Label htmlFor="product-category-filter" className="sr-only">
                    Filter by category
                  </Label>
                  <Select
                    id="product-category-filter"
                    aria-label="Filter by category"
                    className="w-full sm:w-52"
                    value={categoryFilter}
                    onChange={(event) => {
                      setCategoryFilter(event.target.value);
                      setProductsPage(1);
                    }}
                  >
                    <option value="">All categories</option>
                    {categories.map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {formatBilingualName(cat.name, cat.nameSecondary).combined}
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
                      Clear{activeCategory ? ` (${activeCategory.name})` : ""}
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
                        <th className="min-w-[110px]">{t.table.sku}</th>
                        <th className="min-w-[240px]">{t.table.name}</th>
                        <th className="min-w-[115px]">{t.table.unit}</th>
                        <th className="min-w-[130px] text-end">{t.table.price}</th>
                        <th className="min-w-[115px] text-end">WAC Cost</th>
                        <th className="min-w-[130px] text-end">{t.table.actions}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {products.map((product) => {
                        const prodLabel = formatBilingualName(product.name, product.nameSecondary);
                        const marginPct = computeGrossMarginPercent(
                          product.defaultSellingPrice,
                          product.averageCost,
                        );
                        return (
                          <tr key={product.id}>
                            <td
                              data-label={t.table.sku}
                              className="min-w-[110px] font-mono text-xs font-semibold whitespace-nowrap"
                            >
                              {product.sku}
                            </td>
                            <td
                              data-label={t.table.name}
                              data-stack-primary
                              className="min-w-[240px]"
                            >
                              <div className="min-w-0">
                                <div className="leading-snug font-medium break-words text-[var(--text-primary)]">
                                  {prodLabel.primary}
                                </div>
                                {prodLabel.secondary ? (
                                  <div className="font-myanmar text-xs leading-relaxed text-[var(--text-secondary)]">
                                    {prodLabel.secondary}
                                  </div>
                                ) : null}
                                <div className="text-xs leading-relaxed text-[var(--text-muted)]">
                                  {product.categoryName ?? "Uncategorized"} ·{" "}
                                  {product.brandName ?? "No brand"}
                                </div>
                              </div>
                            </td>
                            <td
                              data-label={t.table.unit}
                              className="min-w-[115px] text-xs whitespace-nowrap"
                            >
                              <div>
                                <span className="font-mono font-semibold text-[var(--text-primary)]">
                                  {product.baseUnitCode}
                                </span>{" "}
                                <span className="text-[var(--text-muted)]">
                                  ({product.baseUnitAllowsDecimal ? "Decimal" : "Integer"})
                                </span>
                              </div>
                            </td>
                            <td
                              data-label={t.table.price}
                              className="min-w-[130px] text-end whitespace-nowrap"
                            >
                              <div className="min-w-0">
                                <div className="font-mono font-semibold text-[var(--text-primary)] tabular-nums">
                                  {formatMoneyDisplay(
                                    product.defaultSellingPrice,
                                    currencyScale,
                                    currency,
                                  )}
                                </div>
                                {marginPct ? (
                                  <div
                                    className={`font-mono text-[11px] tabular-nums ${
                                      toDecimal(marginPct).gte(0)
                                        ? "text-[var(--status-success-fg)]"
                                        : "text-[var(--status-danger-fg)]"
                                    }`}
                                  >
                                    {marginPct}% margin
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label="WAC Cost"
                              className="min-w-[115px] text-end font-mono text-xs whitespace-nowrap text-[var(--text-secondary)] tabular-nums"
                            >
                              {formatMoneyDisplay(product.averageCost, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t.table.actions}
                              className="min-w-[130px] whitespace-nowrap text-end"
                            >
                              <Button
                                type="button"
                                size="sm"
                                variant={selectedProductId === product.id ? "default" : "outline"}
                                onClick={() => setSelectedProductId(product.id)}
                              >
                                {selectedProductId === product.id ? "Inspecting" : "Manage Units"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>

                {productsMeta && productsMeta.totalPages > 1 ? (
                  <div className="flex flex-wrap items-center justify-between gap-2 border-t border-[var(--border-subtle)] px-4 py-2.5 text-xs text-[var(--text-secondary)]">
                    <span className="tabular-nums">
                      Page {productsMeta.page} of {productsMeta.totalPages} (
                      {productsMeta.totalItems} products)
                    </span>
                    <div className="flex items-center gap-1.5">
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasPreviousPage}
                        onClick={() => setProductsPage((p) => Math.max(1, p - 1))}
                      >
                        Previous
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasNextPage}
                        onClick={() => setProductsPage((p) => p + 1)}
                      >
                        Next
                      </Button>
                    </div>
                  </div>
                ) : null}
              </>
            )}
          </section>
        ) : (
          <section id="catalog-setup-panel" aria-label="Catalog setup" className="p-4">
            <div className="grid gap-4 lg:grid-cols-3">
              <Card variant="inspector" className="overflow-hidden">
                <CardHeader>
                  <CardTitle className="text-sm sm:text-base">Categories</CardTitle>
                  <CardDescription>
                    Group products for catalog search and POS filters.
                  </CardDescription>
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
                      <Label htmlFor="cat-name">Category name</Label>
                      <Input
                        id="cat-name"
                        value={newCategoryName}
                        onChange={(event) => setNewCategoryName(event.target.value)}
                        placeholder="e.g., Electrical Breakers"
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
                        Add Category
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="categories-heading" className="sr-only">
                    Categories
                  </h3>
                  <ResponsiveTableWrapper headingId="categories-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[150px]">{t.table.name}</th>
                          <th>{t.table.status}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {categories.map((cat) => {
                          const catLabel = formatBilingualName(cat.name, cat.nameSecondary);
                          return (
                            <tr key={cat.id}>
                              <td data-label={t.table.name} className="min-w-[150px]">
                                <div className="min-w-0">
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {catLabel.primary}
                                  </div>
                                  {catLabel.secondary ? (
                                    <div className="font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                                      {catLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge status="ACTIVE" label={t.common.active} />
                              </td>
                            </tr>
                          );
                        })}
                      </tbody>
                    </table>
                  </ResponsiveTableWrapper>
                </CardContent>
              </Card>

              <Card variant="inspector" className="overflow-hidden">
                <CardHeader>
                  <CardTitle className="text-sm sm:text-base">Brands</CardTitle>
                  <CardDescription>Track hardware and supplier brands.</CardDescription>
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
                      <Label htmlFor="brand-name">Brand name</Label>
                      <Input
                        id="brand-name"
                        value={newBrandName}
                        onChange={(event) => setNewBrandName(event.target.value)}
                        placeholder="e.g., Schneider Electric"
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
                        Add Brand
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="brands-heading" className="sr-only">
                    Brands
                  </h3>
                  <ResponsiveTableWrapper headingId="brands-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th className="min-w-[150px]">{t.table.name}</th>
                          <th>{t.table.status}</th>
                        </tr>
                      </thead>
                      <tbody>
                        {brands.map((brand) => {
                          const brandLabel = formatBilingualName(brand.name, brand.nameSecondary);
                          return (
                            <tr key={brand.id}>
                              <td data-label={t.table.name} className="min-w-[150px]">
                                <div className="min-w-0">
                                  <div className="font-medium text-[var(--text-primary)]">
                                    {brandLabel.primary}
                                  </div>
                                  {brandLabel.secondary ? (
                                    <div className="font-myanmar text-xs leading-relaxed text-[var(--text-muted)]">
                                      {brandLabel.secondary}
                                    </div>
                                  ) : null}
                                </div>
                              </td>
                              <td data-label={t.table.status}>
                                <StatusBadge status="ACTIVE" label={t.common.active} />
                              </td>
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
                  <CardTitle className="text-sm sm:text-base">Measurement Units</CardTitle>
                  <CardDescription>
                    Integer or decimal UOMs used across stock and POS.
                  </CardDescription>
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
                          <Label htmlFor="unit-code">Code</Label>
                          <Input
                            id="unit-code"
                            value={newUnitCode}
                            onChange={(event) => setNewUnitCode(event.target.value)}
                            placeholder="ROLL"
                            required
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="unit-name">Name</Label>
                          <Input
                            id="unit-name"
                            value={newUnitName}
                            onChange={(event) => setNewUnitName(event.target.value)}
                            placeholder="Roll"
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
                        Allow fractional quantities (e.g., 1.5000 meters)
                      </label>
                      <Button type="submit" size="sm" disabled={createUnitMutation.isPending}>
                        Add Unit
                      </Button>
                    </form>
                  ) : null}

                  <h3 id="units-heading" className="sr-only">
                    Measurement Units
                  </h3>
                  <ResponsiveTableWrapper headingId="units-heading" mode="scroll" flush>
                    <table className="responsive-table">
                      <thead>
                        <tr>
                          <th>{t.table.code}</th>
                          <th>{t.table.name}</th>
                          <th>Precision</th>
                        </tr>
                      </thead>
                      <tbody>
                        {units.map((unit) => {
                          const unitLabel = formatBilingualName(unit.name, unit.nameSecondary);
                          return (
                            <tr key={unit.id}>
                              <td
                                data-label={t.table.code}
                                className="font-mono text-xs font-semibold"
                              >
                                {unit.code}
                              </td>
                              <td data-label={t.table.name}>
                                <div className="font-medium text-[var(--text-primary)]">
                                  {unitLabel.primary}
                                </div>
                                {unitLabel.secondary ? (
                                  <div className="text-xs text-[var(--text-muted)]">
                                    {unitLabel.secondary}
                                  </div>
                                ) : null}
                              </td>
                              <td data-label="Precision" className="text-xs">
                                {unit.allowsDecimal ? "Decimal" : "Integer"}
                              </td>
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
        title="Create Product"
        description="Define SKU, bilingual display names, base inventory unit, selling price, and reorder threshold."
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
              {createProductMutation.isPending ? "Creating..." : "Create Product"}
            </Button>
          </div>
        }
      >
        <form
          id="catalog-create-product-form"
          onSubmit={handleCreateProduct}
          className="grid gap-3 sm:grid-cols-2"
        >
          <div className="space-y-1.5">
            <Label htmlFor="prod-sku">SKU</Label>
            <Input
              id="prod-sku"
              value={sku}
              onChange={(event) => setSku(event.target.value)}
              placeholder="CBL-2.5MM"
              required
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-name">Product name</Label>
            <Input
              id="prod-name"
              value={productName}
              onChange={(event) => setProductName(event.target.value)}
              placeholder="2.5mm Copper Cable"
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
            <Label htmlFor="prod-barcode">Barcode (optional)</Label>
            <Input
              id="prod-barcode"
              value={barcode}
              onChange={(event) => setBarcode(event.target.value)}
              placeholder="8850001000250"
            />
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-category">Category</Label>
            <Select
              id="prod-category"
              value={categoryId}
              onChange={(event) => setCategoryId(event.target.value)}
            >
              <option value="">Uncategorized</option>
              {categories.map((cat) => (
                <option key={cat.id} value={cat.id}>
                  {formatBilingualName(cat.name, cat.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-brand">Brand</Label>
            <Select
              id="prod-brand"
              value={brandId}
              onChange={(event) => setBrandId(event.target.value)}
            >
              <option value="">No brand</option>
              {brands.map((brand) => (
                <option key={brand.id} value={brand.id}>
                  {formatBilingualName(brand.name, brand.nameSecondary).combined}
                </option>
              ))}
            </Select>
          </div>

          <div className="min-w-0 space-y-1.5">
            <Label htmlFor="prod-base-unit">Base Unit</Label>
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
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-price">Selling price ({currency})</Label>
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
            <Label htmlFor="prod-tax">Tax rate (%)</Label>
            <Input
              id="prod-tax"
              value={taxRate}
              onChange={(event) => setTaxRate(event.target.value)}
              placeholder="0.00"
              className="font-mono tabular-nums"
            />
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="prod-reorder">Reorder level (base unit)</Label>
            <Input
              id="prod-reorder"
              value={reorderLevel}
              onChange={(event) => setReorderLevel(event.target.value)}
              placeholder="10"
              className="font-mono tabular-nums"
            />
          </div>
          <div className="space-y-1.5 sm:col-span-2">
            <Label htmlFor="prod-attachment">Product image / datasheet (optional)</Label>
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
                Uploaded: <span className="font-mono">{createAttachmentFilename}</span>
              </p>
            ) : null}
          </div>
        </form>
      </SlideOverDrawer>

      {/* Product Inspector & Unit Conversions Drawer */}
      <SlideOverDrawer
        open={Boolean(selectedProductId)}
        onClose={() => setSelectedProductId(null)}
        title={
          productDetailQuery.data
            ? `Product Inspector — ${productDetailQuery.data.sku}`
            : "Product Inspector"
        }
        description={
          productDetailQuery.data
            ? `${productDetailQuery.data.name} (Base Unit: ${productDetailQuery.data.baseUnitCode})`
            : undefined
        }
        testId="catalog-unit-conversions-drawer"
        size="lg"
      >
        {productDetailQuery.data ? (
          <div className="space-y-5">
            <div className="erp-surface-subtle flex flex-wrap items-center justify-between gap-3 rounded-[var(--radius-md)] px-3.5 py-2.5 text-xs">
              <div>
                <p className="text-[11px] font-medium text-[var(--text-muted)]">
                  Base Selling Price
                </p>
                <p className="font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(
                    productDetailQuery.data.defaultSellingPrice,
                    currencyScale,
                    currency,
                  )}{" "}
                  / {productDetailQuery.data.baseUnitCode}
                </p>
              </div>
              {derivedConversionPreview ? (
                <div>
                  <p className="text-[11px] font-medium text-[var(--text-muted)]">
                    Derived Package Price
                  </p>
                  <p className="font-mono text-sm font-semibold text-[var(--accent-interactive)] tabular-nums">
                    {derivedConversionPreview}
                  </p>
                </div>
              ) : null}
            </div>

            {/* Product Attachment */}
            <div className="erp-surface-subtle space-y-2.5 rounded-[var(--radius-md)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h3 className="flex items-center gap-1.5 text-sm font-semibold text-[var(--text-primary)]">
                  <Paperclip className="size-4" aria-hidden="true" />
                  <span>Product Image / Datasheet</span>
                </h3>
                {productDetailQuery.data.attachment ? (
                  <div className="flex items-center gap-2">
                    <Button
                      type="button"
                      size="sm"
                      variant="outline"
                      onClick={() => {
                        const att = productDetailQuery.data?.attachment;
                        if (att) {
                          void handleDownloadProductAttachment(att.id);
                        }
                      }}
                    >
                      <Download className="mr-1.5 size-3.5" aria-hidden="true" />
                      Download
                    </Button>
                    {canWrite ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="ghost"
                        disabled={updateProductAttachmentMutation.isPending}
                        onClick={() => updateProductAttachmentMutation.mutate(null)}
                      >
                        <Trash2 className="mr-1.5 size-3.5" aria-hidden="true" />
                        Remove
                      </Button>
                    ) : null}
                  </div>
                ) : null}
              </div>

              {productDetailQuery.data.attachment ? (
                <p className="text-xs text-[var(--text-secondary)]">
                  <span className="font-mono font-medium text-[var(--text-primary)]">
                    {productDetailQuery.data.attachment.filename}
                  </span>{" "}
                  · {productDetailQuery.data.attachment.mimeType} ·{" "}
                  {(productDetailQuery.data.attachment.byteSize / 1024).toFixed(1)} KB
                </p>
              ) : (
                <p className="text-xs text-[var(--text-muted)]">
                  No image or datasheet attached yet.
                </p>
              )}

              {canWrite ? (
                <div className="space-y-1 pt-1">
                  <Label htmlFor="detail-prod-attachment">
                    {productDetailQuery.data.attachment
                      ? "Replace attachment"
                      : "Upload attachment"}
                  </Label>
                  <Input
                    id="detail-prod-attachment"
                    type="file"
                    accept="image/*,application/pdf"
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

            <div className="space-y-2.5">
              <h3
                id="conversions-heading"
                className="text-sm font-semibold text-[var(--text-primary)]"
              >
                Packaging Unit Conversions
              </h3>
              <ResponsiveTableWrapper headingId="conversions-heading" mode="scroll" flush>
                <table className="responsive-table">
                  <thead>
                    <tr>
                      <th>{t.table.unit}</th>
                      <th>Factor to Base</th>
                      <th>Optional Unit Price</th>
                    </tr>
                  </thead>
                  <tbody>
                    {productDetailQuery.data.unitConversions.length === 0 ? (
                      <tr>
                        <td colSpan={3} className="text-[var(--text-secondary)]">
                          No secondary packaging conversions configured yet.
                        </td>
                      </tr>
                    ) : (
                      productDetailQuery.data.unitConversions.map((conv) => (
                        <tr key={conv.id}>
                          <td data-label={t.table.unit}>
                            {conv.unitCode} — {conv.unitName}
                          </td>
                          <td
                            data-label="Factor to Base"
                            className="font-mono whitespace-nowrap tabular-nums"
                          >
                            {formatConversionFactorDisplay(conv.factorToBase)}{" "}
                            {productDetailQuery.data.baseUnitCode}
                          </td>
                          <td
                            data-label="Optional Unit Price"
                            className="font-mono whitespace-nowrap tabular-nums"
                          >
                            {conv.defaultUnitPrice
                              ? formatMoneyDisplay(conv.defaultUnitPrice, currencyScale, currency)
                              : "Derived from base"}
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
                  className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-3"
                >
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="conv-unit">Alternate Unit</Label>
                    <Select
                      id="conv-unit"
                      value={convUnitId}
                      onChange={(event) => setConvUnitId(event.target.value)}
                      required
                    >
                      <option value="">Select unit...</option>
                      {units
                        .filter((u) => u.id !== productDetailQuery.data.baseUnitId)
                        .map((u) => (
                          <option key={u.id} value={u.id}>
                            {u.code} — {u.name}
                          </option>
                        ))}
                    </Select>
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="conv-factor">
                      1 Alternate = ? {productDetailQuery.data.baseUnitCode}
                    </Label>
                    <Input
                      id="conv-factor"
                      value={convFactor}
                      onChange={(event) => setConvFactor(event.target.value)}
                      placeholder="e.g., 100 or 0.9144"
                      className="font-mono tabular-nums"
                      required
                    />
                  </div>

                  <div className="space-y-1">
                    <Label htmlFor="conv-price">Unit price (optional)</Label>
                    <Input
                      id="conv-price"
                      value={convPrice}
                      onChange={(event) => setConvPrice(event.target.value)}
                      placeholder="72000"
                      className="font-mono tabular-nums"
                    />
                  </div>

                  <div className="flex justify-end sm:col-span-3">
                    <Button type="submit" disabled={saveConversionMutation.isPending}>
                      {saveConversionMutation.isPending ? "Saving..." : "Save Unit Conversion"}
                    </Button>
                  </div>
                </form>
              ) : null}
            </div>

            {/* Linked Suppliers (M:N) */}
            {canReadSuppliers ? (
              <div className="space-y-2.5 border-t border-[var(--border-subtle)] pt-4">
                <h3
                  id="product-suppliers-heading"
                  className="text-sm font-semibold text-[var(--text-primary)]"
                >
                  Linked Suppliers (M:N)
                </h3>

                <ResponsiveTableWrapper headingId="product-suppliers-heading" mode="scroll" flush>
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>Supplier</th>
                        <th>Vendor SKU</th>
                        <th className="text-right">Last Cost</th>
                        <th className="text-right">Lead</th>
                        <th>Preferred</th>
                        {canWriteSuppliers ? <th className="text-end">Actions</th> : null}
                      </tr>
                    </thead>
                    <tbody>
                      {(productSuppliersQuery.data ?? []).length === 0 ? (
                        <tr>
                          <td
                            colSpan={canWriteSuppliers ? 6 : 5}
                            className="text-[var(--text-secondary)]"
                          >
                            No suppliers linked to this product yet.
                          </td>
                        </tr>
                      ) : (
                        (productSuppliersQuery.data ?? []).map((link) => (
                          <tr key={link.id}>
                            <td data-label="Supplier">
                              <span className="font-mono text-xs font-semibold">
                                {link.supplierCode}
                              </span>{" "}
                              — {link.supplierName}
                            </td>
                            <td data-label="Vendor SKU" className="font-mono text-xs">
                              {link.supplierProductCode ?? "—"}
                            </td>
                            <td
                              data-label="Last Cost"
                              className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                            >
                              {link.lastPurchasePrice
                                ? formatMoneyDisplay(link.lastPurchasePrice, 4, currency)
                                : "—"}
                            </td>
                            <td
                              data-label="Lead"
                              className="text-right font-mono text-xs whitespace-nowrap tabular-nums"
                            >
                              {link.leadTimeDays !== null && link.leadTimeDays !== undefined
                                ? `${link.leadTimeDays}d`
                                : "—"}
                            </td>
                            <td data-label="Preferred">
                              {link.isPreferred ? (
                                <StatusBadge status="ACTIVE" label="Preferred" />
                              ) : (
                                <span className="text-xs text-[var(--text-muted)]">No</span>
                              )}
                            </td>
                            {canWriteSuppliers ? (
                              <td data-label="Actions" className="whitespace-nowrap text-end">
                                <div className="inline-flex items-center gap-1">
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="outline"
                                    disabled={togglePreferredSupplierMutation.isPending}
                                    onClick={() =>
                                      togglePreferredSupplierMutation.mutate({
                                        supplierId: link.supplierId,
                                        productId: link.productId,
                                        nextPreferred: !link.isPreferred,
                                      })
                                    }
                                    title="Toggle preferred supplier"
                                  >
                                    <Star className="size-3.5" aria-hidden="true" />
                                  </Button>
                                  <Button
                                    type="button"
                                    size="sm"
                                    variant="ghost"
                                    disabled={unlinkProductSupplierMutation.isPending}
                                    onClick={() =>
                                      unlinkProductSupplierMutation.mutate({
                                        supplierId: link.supplierId,
                                        productId: link.productId,
                                      })
                                    }
                                    title="Unlink supplier"
                                  >
                                    <Trash2 className="size-3.5" aria-hidden="true" />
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
                    className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-2"
                  >
                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <Label htmlFor="link-sup-id">Link Supplier</Label>
                      <Select
                        id="link-sup-id"
                        value={linkSupplierId}
                        onChange={(event) => setLinkSupplierId(event.target.value)}
                        required
                      >
                        <option value="">Select supplier...</option>
                        {(catalogSuppliersQuery.data ?? []).map((sup) => (
                          <option key={sup.id} value={sup.id}>
                            {sup.code} — {sup.name}
                          </option>
                        ))}
                      </Select>
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-sku">Vendor SKU (optional)</Label>
                      <Input
                        id="link-sup-sku"
                        value={linkSupplierCode}
                        onChange={(event) => setLinkSupplierCode(event.target.value)}
                        placeholder="YEW-SKU-01"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-price">Last purchase cost (4dp opt)</Label>
                      <Input
                        id="link-sup-price"
                        value={linkLastPurchasePrice}
                        onChange={(event) => setLinkLastPurchasePrice(event.target.value)}
                        placeholder="500.0000"
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div className="space-y-1">
                      <Label htmlFor="link-sup-lead">Lead time (days, opt)</Label>
                      <Input
                        id="link-sup-lead"
                        value={linkLeadTimeDays}
                        onChange={(event) => setLinkLeadTimeDays(event.target.value)}
                        placeholder="3"
                        className="font-mono tabular-nums"
                      />
                    </div>
                    <div className="flex items-center gap-2 pb-2 pt-5">
                      <Checkbox
                        id="link-sup-preferred"
                        checked={linkIsPreferred}
                        onChange={(event) => setLinkIsPreferred(event.target.checked)}
                      />
                      <Label htmlFor="link-sup-preferred">Set as preferred supplier</Label>
                    </div>
                    <div className="flex justify-end sm:col-span-2">
                      <Button
                        type="submit"
                        size="sm"
                        disabled={linkProductSupplierMutation.isPending}
                      >
                        {linkProductSupplierMutation.isPending ? "Linking..." : "Link Supplier"}
                      </Button>
                    </div>
                  </form>
                ) : null}
              </div>
            ) : null}
          </div>
        ) : (
          <TableSkeleton rows={3} columns={3} label={t.actions.loading} />
        )}
      </SlideOverDrawer>
    </div>
  );
}
