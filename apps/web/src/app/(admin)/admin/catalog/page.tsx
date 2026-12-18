"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { toDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Plus, ScanBarcode } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useRef, useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterDropdown,
  FilterToolbar,
  isInteractiveRowTarget,
  PageHeader,
  QueryErrorState,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
  WorklistTabs,
} from "@/components/erp-ui";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { computeGrossMarginPercent } from "@/features/catalog/product-helpers";
import {
  TaxonomyEditDialog,
  type TaxonomyEditTarget,
} from "@/features/catalog/taxonomy-edit-dialog";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type CatalogTab = "products" | "taxonomy";

type TaxonomyDetail =
  | { readonly kind: "category"; readonly name: string; readonly nameSecondary?: string | null }
  | { readonly kind: "brand"; readonly name: string; readonly nameSecondary?: string | null }
  | {
      readonly kind: "unit";
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly allowsDecimal: boolean;
    };

function parseCatalogTab(raw: string | null): CatalogTab {
  return raw === "taxonomy" ? "taxonomy" : "products";
}

function parsePositivePage(raw: string | null): number {
  const parsed = Number.parseInt(raw ?? "", 10);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : 1;
}

function buildCatalogListUrl(state: {
  readonly tab: CatalogTab;
  readonly search: string;
  readonly categoryId: string;
  readonly page: number;
}): string {
  const params = new URLSearchParams();
  if (state.tab === "taxonomy") {
    params.set("tab", "taxonomy");
  }
  if (state.search.trim()) {
    params.set("search", state.search.trim());
  }
  if (state.categoryId) {
    params.set("categoryId", state.categoryId);
  }
  if (state.page > 1) {
    params.set("page", String(state.page));
  }
  return buildReturnTo("/admin/catalog", params);
}

function syncBrowserUrl(url: string): void {
  if (typeof window !== "undefined") {
    window.history.replaceState(null, "", url);
  }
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
  const router = useRouter();
  const searchParams = useSearchParams();
  const editProductId = searchParams.get("editProductId");

  useEffect(() => {
    if (editProductId) {
      router.replace(`/admin/catalog/${encodeURIComponent(editProductId)}`);
    }
  }, [editProductId, router]);

  if (editProductId) {
    return <CatalogLoadingFallback />;
  }

  return (
    <CatalogPageContent
      initialTab={parseCatalogTab(searchParams.get("tab"))}
      initialSearch={searchParams.get("search") ?? ""}
      initialCategoryId={searchParams.get("categoryId") ?? ""}
      initialPage={parsePositivePage(searchParams.get("page"))}
    />
  );
}

function CatalogPageContent({
  initialTab,
  initialSearch,
  initialCategoryId,
  initialPage,
}: {
  readonly initialTab: CatalogTab;
  readonly initialSearch: string;
  readonly initialCategoryId: string;
  readonly initialPage: number;
}) {
  const router = useRouter();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();
  const queryClient = useQueryClient();

  const canRead = hasPermission("products.read");
  const canWrite = hasPermission("products.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [activeTab, setActiveTab] = useState<CatalogTab>(initialTab);
  const [searchTerm, setSearchTerm] = useState(initialSearch);
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 250);
  const [categoryFilter, setCategoryFilter] = useState(initialCategoryId);
  const [productsPage, setProductsPage] = useState(initialPage);
  const [selectedTaxonomyDetail, setSelectedTaxonomyDetail] = useState<TaxonomyDetail | null>(null);
  const [editingTaxonomy, setEditingTaxonomy] = useState<TaxonomyEditTarget | null>(null);
  const [showArchivedTaxonomy, setShowArchivedTaxonomy] = useState(false);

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
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const categorySubmitLock = useSubmitLock();
  const brandSubmitLock = useSubmitLock();
  const unitSubmitLock = useSubmitLock();

  const currentListUrl = buildCatalogListUrl({
    tab: activeTab,
    search: debouncedSearchTerm,
    categoryId: categoryFilter,
    page: productsPage,
  });
  const syncedUrlRef = useRef(currentListUrl);

  useEffect(() => {
    if (syncedUrlRef.current !== currentListUrl) {
      syncedUrlRef.current = currentListUrl;
      syncBrowserUrl(currentListUrl);
    }
  }, [currentListUrl]);

  function updateTab(nextTab: CatalogTab): void {
    setActiveTab(nextTab);
  }

  function updateSearch(nextSearch: string): void {
    setSearchTerm(nextSearch);
    setProductsPage(1);
  }

  function updateCategory(nextCategoryId: string): void {
    setCategoryFilter(nextCategoryId);
    setProductsPage(1);
  }

  function updatePage(nextPage: number): void {
    setProductsPage(nextPage);
  }

  function clearProductFilters(): void {
    setSearchTerm("");
    setCategoryFilter("");
    setProductsPage(1);
  }

  const categoriesQuery = useQuery({
    queryKey: ["categories"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/categories");
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadCategories"), response.status);
      }
      return data;
    },
  });

  const brandsQuery = useQuery({
    queryKey: ["brands"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/brands");
      if (error || !data) {
        throw toApiClientError(error, t("catalog.errors.loadBrands"), response.status);
      }
      return data;
    },
  });

  // Taxonomy management lists include archived rows so they can be restored; the plain
  // queries above stay active-only because they feed product pickers and filters.
  const categoriesAdminQuery = useQuery({
    queryKey: ["categories", "catalog-admin"],
    enabled: canRead && activeTab === "taxonomy",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/categories", {
        params: { query: { includeArchived: true } },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadCategories"), response.status);
      }
      return data;
    },
  });

  const brandsAdminQuery = useQuery({
    queryKey: ["brands", "catalog-admin"],
    enabled: canRead && activeTab === "taxonomy",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/brands", {
        params: { query: { includeArchived: true } },
      });
      if (error || !data) {
        throw toApiClientError(error, t("catalog.errors.loadBrands"), response.status);
      }
      return data;
    },
  });

  const unitsQuery = useQuery({
    queryKey: ["units"],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/units");
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadUnits"), response.status);
      }
      return data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products", debouncedSearchTerm, categoryFilter, productsPage],
    enabled: canRead,
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/products", {
        params: {
          query: {
            page: productsPage,
            limit: 25,
            sortOrder: "asc",
            ...(debouncedSearchTerm.trim() ? { search: debouncedSearchTerm.trim() } : {}),
            ...(categoryFilter ? { categoryId: categoryFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("errors.loadProducts"), response.status);
      }
      return data;
    },
  });

  const createCategoryMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: newCategoryName.trim(),
        nameSecondary: newCategoryNameSecondary.trim() || null,
      };
      const { data, error } = await apiClient.POST("/api/v1/categories", {
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("create-category", body),
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createCategory")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.reset("create-category");
      setNewCategoryName("");
      setNewCategoryNameSecondary("");
      setFeedbackError(null);
      const message = t("catalog.messages.createdCategory", { name: created.name });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["categories"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createCategory"));
    },
  });

  const createBrandMutation = useMutation({
    mutationFn: async () => {
      const body = {
        name: newBrandName.trim(),
        nameSecondary: newBrandNameSecondary.trim() || null,
      };
      const { data, error } = await apiClient.POST("/api/v1/brands", {
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("create-brand", body),
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createBrand")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.reset("create-brand");
      setNewBrandName("");
      setNewBrandNameSecondary("");
      setFeedbackError(null);
      const message = t("catalog.messages.createdBrand", { name: created.name });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["brands"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createBrand"));
    },
  });

  const createUnitMutation = useMutation({
    mutationFn: async () => {
      const body = {
        code: newUnitCode.trim().toUpperCase(),
        name: newUnitName.trim(),
        nameSecondary: newUnitNameSecondary.trim() || null,
        allowsDecimal: newUnitAllowsDecimal,
      };
      const { data, error } = await apiClient.POST("/api/v1/units", {
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("create-unit", body),
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("catalog.errors.createUnit")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.reset("create-unit");
      setNewUnitCode("");
      setNewUnitName("");
      setNewUnitNameSecondary("");
      setNewUnitAllowsDecimal(false);
      setFeedbackError(null);
      const message = t("catalog.messages.createdUnit", {
        code: created.code,
        name: created.name,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["units"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("catalog.errors.createUnit"));
    },
  });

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

  const products = productsQuery.data?.data ?? [];
  const productsMeta = productsQuery.data?.meta;
  const categories = categoriesQuery.data ?? [];
  const taxonomyCategories = (categoriesAdminQuery.data ?? []).filter(
    (category) => showArchivedTaxonomy || !category.archivedAt,
  );
  const taxonomyBrands = (brandsAdminQuery.data ?? []).filter(
    (brand) => showArchivedTaxonomy || !brand.archivedAt,
  );
  const brands = brandsQuery.data ?? [];
  const units = unitsQuery.data ?? [];
  const activeCategory = categories.find((category) => category.id === categoryFilter);
  const hasActiveProductFilters = searchTerm.trim().length > 0 || categoryFilter.length > 0;
  const newProductHref = appendReturnTo("/admin/catalog/new", currentListUrl);

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.catalog.title")}
        actions={
          canWrite ? (
            <Button asChild size="sm" data-testid="catalog-new-product-button" className="gap-1.5">
              <Link href={newProductHref}>
                <Plus className="size-3.5" aria-hidden="true" />
                <span>{t("actions.newProduct")}</span>
              </Link>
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

      <Card variant="worklist">
        <WorklistTabs<CatalogTab>
          ariaLabel={t("catalog.tabs.ariaLabel")}
          activeId={activeTab}
          onChange={updateTab}
          tabs={[
            {
              id: "products",
              label: t("pos.productCatalog"),
              count: productsMeta?.totalItems ?? products.length,
              controls: "catalog-products-panel",
              testId: "catalog-tab-products",
            },
            {
              id: "taxonomy",
              label: t("actions.manageTaxonomy"),
              count: categories.length + brands.length + units.length,
              controls: "catalog-setup-panel",
              testId: "catalog-tab-taxonomy",
            },
          ]}
        />

        {activeTab === "products" ? (
          <section id="catalog-products-panel" aria-label={t("pos.productCatalog")}>
            <h2 id="product-catalog-heading" className="sr-only">
              {t("pos.productCatalog")}
            </h2>
            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={updateSearch}
              searchInputId="product-search"
              searchLabel={t("catalog.products.searchLabel")}
              searchPlaceholder={t("catalog.products.searchPlaceholder")}
              summaryText={t("catalog.products.summaryCount", {
                count: productsMeta?.totalItems ?? products.length,
              })}
              filters={
                <div className="flex min-w-0 flex-wrap items-center gap-2">
                  <FilterDropdown
                    id="product-category-filter"
                    ariaLabel={t("catalog.products.filterByCategory")}
                    testId="catalog-category-filter"
                    value={categoryFilter}
                    options={[
                      { value: "", label: t("filters.allCategories") },
                      ...categories.map((catItem) => ({
                        value: catItem.id,
                        label: formatBilingualName(catItem.name, catItem.nameSecondary).combined,
                      })),
                    ]}
                    onChange={updateCategory}
                  />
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
            ) : productsQuery.isError ? (
              <div className="p-4">
                <QueryErrorState
                  error={productsQuery.error}
                  title={t("errors.loadProducts")}
                  fallbackMessage={t("errors.loadProducts")}
                  isRetrying={productsQuery.isFetching}
                  onRetry={() => productsQuery.refetch()}
                  testId="catalog-products-error"
                />
              </div>
            ) : products.length === 0 ? (
              <div className="p-4">
                <EmptyState
                  title={t("emptyStates.noRecords")}
                  description={t("emptyStates.tryDifferentFilter")}
                  actionLabel={canWrite ? t("actions.newProduct") : undefined}
                  onAction={canWrite ? () => router.push(newProductHref) : undefined}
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
                        const metaParts = [product.categoryName, product.brandName].filter(
                          (part): part is string => Boolean(part && part.trim().length > 0),
                        );
                        const categoryBrandMeta = metaParts.join(" · ");
                        const secondaryLineTitle = [prodLabel.secondary, categoryBrandMeta]
                          .filter(Boolean)
                          .join(" · ");
                        const detailHref = appendReturnTo(
                          `/admin/catalog/${encodeURIComponent(product.id)}`,
                          currentListUrl,
                        );
                        return (
                          <tr
                            key={product.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              router.push(detailHref);
                            }}
                          >
                            <td data-label={t("table.sku")} className="whitespace-nowrap">
                              <div className="min-w-0">
                                <Link
                                  href={detailHref}
                                  className="erp-type-table-cell font-mono font-medium text-[var(--accent-interactive)] hover:underline"
                                >
                                  {product.sku}
                                </Link>
                                {product.barcode ? (
                                  <div className="erp-type-caption mt-0.5 flex items-center gap-1 font-mono text-[var(--text-muted)]">
                                    <ScanBarcode className="size-3 shrink-0" aria-hidden="true" />
                                    <span>{product.barcode}</span>
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={t("table.name")}
                              data-stack-primary
                              className="min-w-[160px] max-w-[320px]"
                            >
                              <div className="min-w-0">
                                <Link
                                  href={detailHref}
                                  className={`erp-type-body-strong erp-cell-clamp block text-[var(--text-primary)] hover:text-[var(--accent-interactive)] hover:underline ${
                                    myanmarScriptClassName(prodLabel.primary) ?? ""
                                  }`.trim()}
                                  title={prodLabel.primary}
                                >
                                  {prodLabel.primary}
                                </Link>
                                {secondaryLineTitle ? (
                                  <div
                                    className="erp-type-caption erp-cell-clamp text-[var(--text-muted)]"
                                    title={secondaryLineTitle}
                                  >
                                    {prodLabel.secondary ? (
                                      <span className="font-myanmar text-[var(--text-secondary)]">
                                        {prodLabel.secondary}
                                        {categoryBrandMeta ? " · " : ""}
                                      </span>
                                    ) : null}
                                    {categoryBrandMeta ? (
                                      <span className={myanmarScriptClassName(categoryBrandMeta)}>
                                        {categoryBrandMeta}
                                      </span>
                                    ) : null}
                                  </div>
                                ) : null}
                              </div>
                            </td>
                            <td
                              data-label={t("table.unit")}
                              className="erp-type-table-cell whitespace-nowrap"
                            >
                              <span className="min-w-0">
                                <span className="text-[var(--text-primary)]">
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
                                <div className="erp-type-body-strong text-[var(--text-primary)]">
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
                              href={detailHref}
                              testId={`catalog-open-product-${product.sku}`}
                              label={`${t("catalog.products.manageProduct")}: ${product.sku}`}
                              dataLabel={t("actions.viewDetails")}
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
                        onClick={() => updatePage(Math.max(1, productsPage - 1))}
                      >
                        {t("pagination.previous")}
                      </Button>
                      <Button
                        type="button"
                        variant="outline"
                        size="sm"
                        disabled={!productsMeta.hasNextPage}
                        onClick={() => updatePage(productsPage + 1)}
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
            <div className="mb-3 flex justify-end">
              <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-secondary)]">
                <Checkbox
                  checked={showArchivedTaxonomy}
                  onChange={(event) => setShowArchivedTaxonomy(event.target.checked)}
                  data-testid="catalog-taxonomy-show-archived"
                />
                {t("catalog.taxonomy.showArchived")}
              </label>
            </div>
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
                        triggerLockedMutation(
                          categorySubmitLock,
                          createCategoryMutation.isPending,
                          (release) => {
                            createCategoryMutation.mutate(undefined, { onSettled: release });
                          },
                        );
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
                  {categoriesAdminQuery.isLoading ? (
                    <TableSkeleton rows={4} columns={3} label={t("actions.loading")} />
                  ) : categoriesAdminQuery.isError ? (
                    <QueryErrorState
                      error={categoriesAdminQuery.error}
                      title={t("errors.loadCategories")}
                      fallbackMessage={t("errors.loadCategories")}
                      isRetrying={categoriesAdminQuery.isFetching}
                      onRetry={() => categoriesAdminQuery.refetch()}
                      testId="catalog-categories-error"
                    />
                  ) : (
                    <ResponsiveTableWrapper headingId="categories-heading" mode="scroll" flush>
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th className="min-w-[130px]">{t("table.name")}</th>
                            <th>{t("table.status")}</th>
                            {canWrite ? (
                              <th className="w-px">
                                <span className="sr-only">{t("actions.edit")}</span>
                              </th>
                            ) : null}
                            <th className="w-8 text-end">
                              <span className="sr-only">{t("actions.viewDetails")}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {taxonomyCategories.map((catItem) => {
                            const catLabel = formatBilingualName(
                              catItem.name,
                              catItem.nameSecondary,
                            );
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
                                  <StatusBadge
                                    status={catItem.archivedAt ? "ARCHIVED" : "ACTIVE"}
                                  />
                                </td>
                                {canWrite ? (
                                  <td data-label={t("actions.edit")} className="w-px">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      data-testid={`catalog-category-edit-${catItem.id}`}
                                      onClick={() =>
                                        setEditingTaxonomy({ kind: "category", item: catItem })
                                      }
                                    >
                                      {t("actions.edit")}
                                    </Button>
                                  </td>
                                ) : null}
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
                  )}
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
                        triggerLockedMutation(
                          brandSubmitLock,
                          createBrandMutation.isPending,
                          (release) => {
                            createBrandMutation.mutate(undefined, { onSettled: release });
                          },
                        );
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
                  {brandsAdminQuery.isLoading ? (
                    <TableSkeleton rows={4} columns={3} label={t("actions.loading")} />
                  ) : brandsAdminQuery.isError ? (
                    <QueryErrorState
                      error={brandsAdminQuery.error}
                      title={t("catalog.errors.loadBrands")}
                      fallbackMessage={t("catalog.errors.loadBrands")}
                      isRetrying={brandsAdminQuery.isFetching}
                      onRetry={() => brandsAdminQuery.refetch()}
                      testId="catalog-brands-error"
                    />
                  ) : (
                    <ResponsiveTableWrapper headingId="brands-heading" mode="scroll" flush>
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th className="min-w-[130px]">{t("table.name")}</th>
                            <th>{t("table.status")}</th>
                            {canWrite ? (
                              <th className="w-px">
                                <span className="sr-only">{t("actions.edit")}</span>
                              </th>
                            ) : null}
                            <th className="w-8 text-end">
                              <span className="sr-only">{t("actions.viewDetails")}</span>
                            </th>
                          </tr>
                        </thead>
                        <tbody>
                          {taxonomyBrands.map((brand) => {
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
                                  <StatusBadge status={brand.archivedAt ? "ARCHIVED" : "ACTIVE"} />
                                </td>
                                {canWrite ? (
                                  <td data-label={t("actions.edit")} className="w-px">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      data-testid={`catalog-brand-edit-${brand.id}`}
                                      onClick={() =>
                                        setEditingTaxonomy({ kind: "brand", item: brand })
                                      }
                                    >
                                      {t("actions.edit")}
                                    </Button>
                                  </td>
                                ) : null}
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
                  )}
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
                        triggerLockedMutation(
                          unitSubmitLock,
                          createUnitMutation.isPending,
                          (release) => {
                            createUnitMutation.mutate(undefined, { onSettled: release });
                          },
                        );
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
                  {unitsQuery.isLoading ? (
                    <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
                  ) : unitsQuery.isError ? (
                    <QueryErrorState
                      error={unitsQuery.error}
                      title={t("errors.loadUnits")}
                      fallbackMessage={t("errors.loadUnits")}
                      isRetrying={unitsQuery.isFetching}
                      onRetry={() => unitsQuery.refetch()}
                      testId="catalog-units-error"
                    />
                  ) : (
                    <ResponsiveTableWrapper headingId="units-heading" mode="scroll" flush>
                      <table className="responsive-table">
                        <thead>
                          <tr>
                            <th>{t("table.code")}</th>
                            <th>{t("table.name")}</th>
                            <th>{t("catalog.units.precisionHeader")}</th>
                            {canWrite ? (
                              <th className="w-px">
                                <span className="sr-only">{t("actions.edit")}</span>
                              </th>
                            ) : null}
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
                                {canWrite ? (
                                  <td data-label={t("actions.edit")} className="w-px">
                                    <Button
                                      type="button"
                                      variant="outline"
                                      size="xs"
                                      data-testid={`catalog-unit-edit-${unit.id}`}
                                      onClick={() =>
                                        setEditingTaxonomy({ kind: "unit", item: unit })
                                      }
                                    >
                                      {t("actions.edit")}
                                    </Button>
                                  </td>
                                ) : null}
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
                  )}
                </CardContent>
              </Card>
            </div>
          </section>
        )}
      </Card>

      <ModalDialog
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
        maxWidthClassName="max-w-md"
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
          </div>
        ) : null}
      </ModalDialog>

      {editingTaxonomy ? (
        <TaxonomyEditDialog
          key={editingTaxonomy.item.id}
          target={editingTaxonomy}
          categories={categoriesAdminQuery.data ?? []}
          onClose={() => setEditingTaxonomy(null)}
        />
      ) : null}
    </div>
  );
}
