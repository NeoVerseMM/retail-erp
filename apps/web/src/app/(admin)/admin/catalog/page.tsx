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

type CatalogTab = "products" | "categories" | "brands" | "units";

export default function AdminCatalogPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const canRead = hasPermission("products.read");
  const canWrite = hasPermission("products.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? 0;

  const [activeTab, setActiveTab] = useState<CatalogTab>("products");
  const [searchTerm, setSearchTerm] = useState("");
  const [categoryFilter, setCategoryFilter] = useState("");
  const [selectedProductId, setSelectedProductId] = useState<string | null>(null);

  // Create Product state
  const [sku, setSku] = useState("");
  const [barcode, setBarcode] = useState("");
  const [productName, setProductName] = useState("");
  const [productNameSecondary, setProductNameSecondary] = useState("");
  const [categoryId, setCategoryId] = useState("");
  const [brandId, setBrandId] = useState("");
  const [baseUnitId, setBaseUnitId] = useState("");
  const [defaultSellingPrice, setDefaultSellingPrice] = useState("");
  const [taxRate, setTaxRate] = useState("0.00");
  const [reorderLevel, setReorderLevel] = useState("10.0000");

  // Conversion editor state
  const [convUnitId, setConvUnitId] = useState("");
  const [convFactor, setConvFactor] = useState("");
  const [convPrice, setConvPrice] = useState("");

  // Categories / Brands / Units forms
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
    queryKey: ["products", searchTerm, categoryFilter],
    enabled: canRead,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/products", {
        params: {
          query: {
            page: 1,
            limit: 50,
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
    enabled: canRead && Boolean(selectedProductId),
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

  const effectiveBaseUnitId = baseUnitId || unitsQuery.data?.[0]?.id || "";

  const createProductMutation = useMutation({
    mutationFn: async () => {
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
          reorderLevel: reorderLevel.trim() || "0.0000",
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
      setFeedbackError(null);
      setFeedbackSuccess(`Created product ${created.sku} — ${created.name}.`);
      setSelectedProductId(created.id);
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create product.");
    },
  });

  const addConversionMutation = useMutation({
    mutationFn: async () => {
      if (!productDetailQuery.data) {
        throw new Error("Select a product first.");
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
      setFeedbackSuccess("Saved product unit conversions.");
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
      setFeedbackSuccess(`Created category "${created.name}".`);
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
      setFeedbackSuccess(`Created brand "${created.name}".`);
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
      setFeedbackSuccess(`Created unit "${created.code}" (${created.name}).`);
      void queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : "Unable to create unit.");
    },
  });

  function handleCreateProductSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!sku.trim() || !productName.trim() || !effectiveBaseUnitId || !defaultSellingPrice.trim()) {
      setFeedbackError("SKU, product name, base unit, and default selling price are required.");
      return;
    }
    createProductMutation.mutate();
  }

  if (!canRead) {
    return <PermissionDeniedAlert permission="products.read" />;
  }

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900 dark:text-slate-50">
            {t.pages.catalog.title}
          </h1>
          <p className="mt-1 text-sm text-slate-600 dark:text-slate-300">
            {t.pages.catalog.subtitle}
          </p>
        </div>

        <div className="flex flex-wrap gap-2">
          {(["products", "categories", "brands", "units"] as const).map((tab) => (
            <Button
              key={tab}
              type="button"
              size="sm"
              variant={activeTab === tab ? "default" : "outline"}
              onClick={() => setActiveTab(tab)}
            >
              {tab.charAt(0).toUpperCase() + tab.slice(1)}
            </Button>
          ))}
        </div>
      </div>

      <div aria-live="polite" className="space-y-2">
        {feedbackError ? (
          <Alert variant="destructive">
            <AlertTitle>Catalog error</AlertTitle>
            <AlertDescription>{feedbackError}</AlertDescription>
          </Alert>
        ) : null}
        {feedbackSuccess ? (
          <Alert>
            <AlertTitle>Saved</AlertTitle>
            <AlertDescription>{feedbackSuccess}</AlertDescription>
          </Alert>
        ) : null}
      </div>

      {activeTab === "products" ? (
        <div className="space-y-6">
          {canWrite ? (
            <Card>
              <CardHeader>
                <CardTitle className="text-base">Add Product</CardTitle>
                <CardDescription>
                  Create an electrical or retail SKU with exact decimal pricing and base unit rules.
                </CardDescription>
              </CardHeader>
              <CardContent>
                <form onSubmit={handleCreateProductSubmit} className="grid gap-4 md:grid-cols-3">
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-sku">SKU</Label>
                    <Input
                      id="prod-sku"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="WIRE-4MM"
                      value={sku}
                      onChange={(e) => setSku(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-name">Product name</Label>
                    <Input
                      id="prod-name"
                      placeholder="THW Copper Wire 4.0mm"
                      value={productName}
                      onChange={(e) => setProductName(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-name-secondary">{t.common.secondaryNameLabel}</Label>
                    <Input
                      id="prod-name-secondary"
                      className="font-myanmar"
                      placeholder={t.common.secondaryNamePlaceholder}
                      value={productNameSecondary}
                      onChange={(e) => setProductNameSecondary(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-barcode">Barcode (optional)</Label>
                    <Input
                      id="prod-barcode"
                      autoCorrect="off"
                      autoCapitalize="none"
                      spellCheck={false}
                      placeholder="88500001234"
                      value={barcode}
                      onChange={(e) => setBarcode(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-category">Category</Label>
                    <select
                      id="prod-category"
                      className={SELECT_FIELD_CLASSNAME}
                      value={categoryId}
                      onChange={(e) => setCategoryId(e.target.value)}
                    >
                      <option value="">Uncategorized</option>
                      {(categoriesQuery.data ?? []).map((cat) => (
                        <option key={cat.id} value={cat.id}>
                          {cat.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-brand">Brand</Label>
                    <select
                      id="prod-brand"
                      className={SELECT_FIELD_CLASSNAME}
                      value={brandId}
                      onChange={(e) => setBrandId(e.target.value)}
                    >
                      <option value="">No brand</option>
                      {(brandsQuery.data ?? []).map((brand) => (
                        <option key={brand.id} value={brand.id}>
                          {brand.name}
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-base-unit">Base Unit</Label>
                    <select
                      id="prod-base-unit"
                      className={SELECT_FIELD_CLASSNAME}
                      value={effectiveBaseUnitId}
                      onChange={(e) => setBaseUnitId(e.target.value)}
                    >
                      {(unitsQuery.data ?? []).map((unit) => (
                        <option key={unit.id} value={unit.id}>
                          {unit.code} — {unit.name} ({unit.allowsDecimal ? "Decimal" : "Integer"})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-price">Selling price ({currency})</Label>
                    <Input
                      id="prod-price"
                      type="text"
                      inputMode="decimal"
                      autoCorrect="off"
                      spellCheck={false}
                      placeholder="950"
                      value={defaultSellingPrice}
                      onChange={(e) => setDefaultSellingPrice(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-tax">Tax rate (%)</Label>
                    <Input
                      id="prod-tax"
                      type="text"
                      inputMode="decimal"
                      autoCorrect="off"
                      spellCheck={false}
                      value={taxRate}
                      onChange={(e) => setTaxRate(e.target.value)}
                    />
                  </div>
                  <div className="space-y-1.5">
                    <Label htmlFor="prod-reorder">Reorder level (base unit)</Label>
                    <Input
                      id="prod-reorder"
                      type="text"
                      inputMode="decimal"
                      autoCorrect="off"
                      spellCheck={false}
                      value={reorderLevel}
                      onChange={(e) => setReorderLevel(e.target.value)}
                    />
                  </div>
                  <div className="md:col-span-3">
                    <Button type="submit" disabled={createProductMutation.isPending}>
                      {createProductMutation.isPending ? "Creating..." : "Create Product"}
                    </Button>
                  </div>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card>
            <CardHeader>
              <CardTitle id="products-table-heading" className="text-base">
                Products
              </CardTitle>
              <CardDescription>
                Select a product row to inspect or configure multi-unit conversions.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-4">
              <search className="grid gap-3 sm:grid-cols-3">
                <div className="space-y-1">
                  <Label htmlFor="product-search">Search products</Label>
                  <Input
                    id="product-search"
                    type="search"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="Search SKU, barcode, or name..."
                    value={searchTerm}
                    onChange={(e) => setSearchTerm(e.target.value)}
                  />
                </div>
                <div className="space-y-1">
                  <Label htmlFor="product-category-filter">Filter by category</Label>
                  <select
                    id="product-category-filter"
                    className={SELECT_FIELD_CLASSNAME}
                    value={categoryFilter}
                    onChange={(e) => setCategoryFilter(e.target.value)}
                  >
                    <option value="">All categories</option>
                    {(categoriesQuery.data ?? []).map((cat) => (
                      <option key={cat.id} value={cat.id}>
                        {cat.name}
                      </option>
                    ))}
                  </select>
                </div>
              </search>

              {productsQuery.isLoading ? (
                <p className="text-sm text-slate-600">Loading products...</p>
              ) : (
                <ResponsiveTableWrapper headingId="products-table-heading">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">SKU</th>
                        <th scope="col">Product</th>
                        <th scope="col">Base Unit</th>
                        <th scope="col">Selling Price</th>
                        <th scope="col">WAC Cost</th>
                        <th scope="col">Conversions</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productsQuery.data?.data.map((product) => {
                        const prodLabel = formatBilingualName(product.name, product.nameSecondary);
                        return (
                          <tr key={product.id}>
                            <td data-label="SKU" className="font-mono text-xs font-semibold">
                              {product.sku}
                            </td>
                            <td data-label="Product">
                              <div className="font-medium text-slate-900 dark:text-slate-100">
                                {prodLabel.primary}
                              </div>
                              {prodLabel.secondary ? (
                                <div className="font-myanmar text-xs text-slate-600 dark:text-slate-300">
                                  {prodLabel.secondary}
                                </div>
                              ) : null}
                              <div className="text-xs text-slate-500 dark:text-slate-400">
                                {product.categoryName ?? "Uncategorized"} ·{" "}
                                {product.brandName ?? "No brand"}
                              </div>
                            </td>
                            <td data-label="Base Unit">
                              {product.baseUnitCode} (
                              {product.baseUnitAllowsDecimal ? "Decimal" : "Integer"})
                            </td>
                            <td
                              data-label="Selling Price"
                              className="tabular-nums font-mono text-xs"
                            >
                              {formatMoneyDisplay(
                                product.defaultSellingPrice,
                                currencyScale,
                                currency,
                              )}
                            </td>
                            <td data-label="WAC Cost" className="tabular-nums font-mono text-xs">
                              {formatMoneyDisplay(product.averageCost, currencyScale, currency)}
                            </td>
                            <td data-label="Conversions">
                              <Button
                                type="button"
                                size="sm"
                                variant={selectedProductId === product.id ? "default" : "outline"}
                                onClick={() => setSelectedProductId(product.id)}
                              >
                                {selectedProductId === product.id ? "Selected" : "Manage Units"}
                              </Button>
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </Card>

          {productDetailQuery.data ? (
            <Card>
              <CardHeader>
                <CardTitle id="conversions-table-heading" className="text-base">
                  Unit Conversions — {productDetailQuery.data.sku} ({productDetailQuery.data.name})
                </CardTitle>
                <CardDescription>
                  Base unit: {productDetailQuery.data.baseUnitCode}. Each conversion states how many
                  base units equal 1 conversion unit.
                </CardDescription>
              </CardHeader>
              <CardContent className="space-y-4">
                <ResponsiveTableWrapper headingId="conversions-table-heading">
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th scope="col">Unit</th>
                        <th scope="col">Factor to Base</th>
                        <th scope="col">Optional Unit Price</th>
                      </tr>
                    </thead>
                    <tbody>
                      {productDetailQuery.data.unitConversions.length === 0 ? (
                        <tr>
                          <td data-label="Info" colSpan={3} className="text-slate-500">
                            No secondary unit conversions configured yet.
                          </td>
                        </tr>
                      ) : (
                        productDetailQuery.data.unitConversions.map((conv) => (
                          <tr key={conv.id}>
                            <td data-label="Unit">
                              {conv.unitCode} — {conv.unitName}
                            </td>
                            <td data-label="Factor to Base">
                              {conv.factorToBase} {productDetailQuery.data.baseUnitCode}
                            </td>
                            <td data-label="Optional Unit Price">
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
                    onSubmit={(e) => {
                      e.preventDefault();
                      addConversionMutation.mutate();
                    }}
                    className="grid gap-4 sm:grid-cols-4 sm:items-end"
                  >
                    <div className="space-y-1.5">
                      <Label htmlFor="conv-unit">Alternate Unit</Label>
                      <select
                        id="conv-unit"
                        className={SELECT_FIELD_CLASSNAME}
                        value={convUnitId}
                        onChange={(e) => setConvUnitId(e.target.value)}
                      >
                        <option value="">Select unit...</option>
                        {(unitsQuery.data ?? [])
                          .filter((u) => u.id !== productDetailQuery.data.baseUnitId)
                          .map((u) => (
                            <option key={u.id} value={u.id}>
                              {u.code} — {u.name}
                            </option>
                          ))}
                      </select>
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="conv-factor">
                        Factor to {productDetailQuery.data.baseUnitCode}
                      </Label>
                      <Input
                        id="conv-factor"
                        type="text"
                        inputMode="decimal"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="90"
                        value={convFactor}
                        onChange={(e) => setConvFactor(e.target.value)}
                      />
                    </div>
                    <div className="space-y-1.5">
                      <Label htmlFor="conv-price">Unit price (optional)</Label>
                      <Input
                        id="conv-price"
                        type="text"
                        inputMode="decimal"
                        autoCorrect="off"
                        spellCheck={false}
                        placeholder="85000"
                        value={convPrice}
                        onChange={(e) => setConvPrice(e.target.value)}
                      />
                    </div>
                    <Button
                      type="submit"
                      disabled={
                        !convUnitId || !convFactor.trim() || addConversionMutation.isPending
                      }
                    >
                      Save Conversion
                    </Button>
                  </form>
                ) : null}
              </CardContent>
            </Card>
          ) : null}
        </div>
      ) : null}

      {activeTab === "categories" ? (
        <Card>
          <CardHeader>
            <CardTitle id="categories-heading" className="text-base">
              Product Categories
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canWrite ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createCategoryMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="cat-name">Category name</Label>
                  <Input
                    id="cat-name"
                    placeholder="Switches & Sockets"
                    value={newCategoryName}
                    onChange={(e) => setNewCategoryName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="cat-name-secondary">{t.common.secondaryNameLabel}</Label>
                  <Input
                    id="cat-name-secondary"
                    className="font-myanmar"
                    placeholder={t.common.secondaryNamePlaceholder}
                    value={newCategoryNameSecondary}
                    onChange={(e) => setNewCategoryNameSecondary(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  disabled={!newCategoryName.trim() || createCategoryMutation.isPending}
                >
                  Add Category
                </Button>
              </form>
            ) : null}

            <ResponsiveTableWrapper headingId="categories-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(categoriesQuery.data ?? []).map((cat) => {
                    const catLabel = formatBilingualName(cat.name, cat.nameSecondary);
                    return (
                      <tr key={cat.id}>
                        <td data-label="Name">
                          <div className="font-medium">{catLabel.primary}</div>
                          {catLabel.secondary ? (
                            <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                              {catLabel.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Status">{cat.isActive ? "Active" : "Archived"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "brands" ? (
        <Card>
          <CardHeader>
            <CardTitle id="brands-heading" className="text-base">
              Product Brands
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canWrite ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createBrandMutation.mutate();
                }}
                className="flex flex-wrap items-end gap-3"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="brand-name">Brand name</Label>
                  <Input
                    id="brand-name"
                    placeholder="Panasonic"
                    value={newBrandName}
                    onChange={(e) => setNewBrandName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="brand-name-secondary">{t.common.secondaryNameLabel}</Label>
                  <Input
                    id="brand-name-secondary"
                    className="font-myanmar"
                    placeholder={t.common.secondaryNamePlaceholder}
                    value={newBrandNameSecondary}
                    onChange={(e) => setNewBrandNameSecondary(e.target.value)}
                  />
                </div>
                <Button
                  type="submit"
                  disabled={!newBrandName.trim() || createBrandMutation.isPending}
                >
                  Add Brand
                </Button>
              </form>
            ) : null}

            <ResponsiveTableWrapper headingId="brands-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Name</th>
                    <th scope="col">Status</th>
                  </tr>
                </thead>
                <tbody>
                  {(brandsQuery.data ?? []).map((brand) => {
                    const brandLabel = formatBilingualName(brand.name, brand.nameSecondary);
                    return (
                      <tr key={brand.id}>
                        <td data-label="Name">
                          <div className="font-medium">{brandLabel.primary}</div>
                          {brandLabel.secondary ? (
                            <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                              {brandLabel.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Status">{brand.isActive ? "Active" : "Archived"}</td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      ) : null}

      {activeTab === "units" ? (
        <Card>
          <CardHeader>
            <CardTitle id="units-heading" className="text-base">
              Measurement Units (OBD-03)
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-4">
            {canWrite ? (
              <form
                onSubmit={(e) => {
                  e.preventDefault();
                  createUnitMutation.mutate();
                }}
                className="grid gap-4 sm:grid-cols-2 lg:grid-cols-5 sm:items-end"
              >
                <div className="space-y-1.5">
                  <Label htmlFor="unit-code">Code</Label>
                  <Input
                    id="unit-code"
                    autoCorrect="off"
                    autoCapitalize="none"
                    spellCheck={false}
                    placeholder="COIL"
                    value={newUnitCode}
                    onChange={(e) => setNewUnitCode(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="unit-name">Name</Label>
                  <Input
                    id="unit-name"
                    placeholder="Wire Coil"
                    value={newUnitName}
                    onChange={(e) => setNewUnitName(e.target.value)}
                  />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="unit-name-secondary">{t.common.secondaryNameLabel}</Label>
                  <Input
                    id="unit-name-secondary"
                    className="font-myanmar"
                    placeholder={t.common.secondaryNamePlaceholder}
                    value={newUnitNameSecondary}
                    onChange={(e) => setNewUnitNameSecondary(e.target.value)}
                  />
                </div>
                <label className="flex items-center gap-2 text-sm text-slate-700 dark:text-slate-200">
                  <input
                    type="checkbox"
                    checked={newUnitAllowsDecimal}
                    onChange={(e) => setNewUnitAllowsDecimal(e.target.checked)}
                  />
                  Allows fractional quantities
                </label>
                <Button
                  type="submit"
                  disabled={
                    !newUnitCode.trim() || !newUnitName.trim() || createUnitMutation.isPending
                  }
                >
                  Add Unit
                </Button>
              </form>
            ) : null}

            <ResponsiveTableWrapper headingId="units-heading">
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th scope="col">Code</th>
                    <th scope="col">Name</th>
                    <th scope="col">Precision Rule</th>
                  </tr>
                </thead>
                <tbody>
                  {(unitsQuery.data ?? []).map((unit) => {
                    const unitLabel = formatBilingualName(unit.name, unit.nameSecondary);
                    return (
                      <tr key={unit.id}>
                        <td data-label="Code" className="font-mono text-xs font-semibold">
                          {unit.code}
                        </td>
                        <td data-label="Name">
                          <div className="font-medium">{unitLabel.primary}</div>
                          {unitLabel.secondary ? (
                            <div className="font-myanmar text-xs text-slate-500 dark:text-slate-400">
                              {unitLabel.secondary}
                            </div>
                          ) : null}
                        </td>
                        <td data-label="Precision Rule">
                          {unit.allowsDecimal ? "Allows decimals (max 4dp)" : "Whole integers only"}
                        </td>
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          </CardContent>
        </Card>
      ) : null}
    </div>
  );
}
