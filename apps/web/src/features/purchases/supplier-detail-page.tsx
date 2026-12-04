"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { FileText, Pencil, Plus, Star, Trash2, Wallet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import {
  ApiHttpError,
  buildPurchasesListHref,
  isApiForbidden,
  isApiNotFound,
  PurchasesRecordStateFrame,
} from "./purchases-page-states";

interface SupplierDetailPageProps {
  readonly supplierId: string;
}

export function SupplierDetailPage({ supplierId }: SupplierDetailPageProps) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canPaySupplier = hasPermission("suppliers.payments.write");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const suppliersListHref = buildPurchasesListHref({ tab: "suppliers" });
  const rawReturnTo = searchParams.get("returnTo");
  const backHref = resolveSafeReturnTo(rawReturnTo, suppliersListHref);
  const currentDetailHref = appendReturnTo(`/admin/purchases/suppliers/${supplierId}`, rawReturnTo);

  const [supLinkProductId, setSupLinkProductId] = useState("");
  const [supLinkVendorSku, setSupLinkVendorSku] = useState("");
  const [supLinkLastPrice, setSupLinkLastPrice] = useState("");
  const [supLinkLeadDays, setSupLinkLeadDays] = useState("");
  const [supLinkPreferred, setSupLinkPreferred] = useState(false);
  const [catalogError, setCatalogError] = useState<string | null>(null);
  const [catalogSuccess, setCatalogSuccess] = useState<string | null>(null);

  const supplierQuery = useQuery({
    queryKey: ["supplier-detail", supplierId],
    enabled: canRead && Boolean(supplierId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/suppliers/{id}", {
        params: { path: { id: supplierId } },
      });
      if (error || !data) {
        throw new ApiHttpError(
          extractApiErrorMessage(error, t("errors.loadSuppliers")),
          response.status,
        );
      }
      return data;
    },
  });

  const supplierProductsQuery = useQuery({
    queryKey: ["supplier-products", supplierId],
    enabled: canRead && Boolean(supplierQuery.data),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers/{id}/products", {
        params: { path: { id: supplierId } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.loadSupplierProducts")));
      }
      return data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-po"],
    enabled: canRead && canWrite && canReadProducts && Boolean(supplierQuery.data),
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

  const linkSupplierProductMutation = useMutation({
    mutationFn: async () => {
      if (!supLinkProductId) {
        throw new Error(t("purchases.errors.selectProductToLink"));
      }
      const parsedLead = supLinkLeadDays.trim()
        ? Number.parseInt(supLinkLeadDays.trim(), 10)
        : null;
      if (parsedLead !== null && (Number.isNaN(parsedLead) || parsedLead < 0)) {
        throw new Error(t("errors.invalidLeadTimeDays"));
      }
      const { data, error } = await apiClient.POST("/api/v1/suppliers/{id}/products", {
        params: { path: { id: supplierId } },
        body: {
          productId: supLinkProductId,
          supplierProductCode: supLinkVendorSku.trim() || null,
          lastPurchasePrice: supLinkLastPrice.trim() || null,
          leadTimeDays: parsedLead,
          isPreferred: supLinkPreferred,
          isActive: true,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.linkSupplierProduct")));
      }
      return data;
    },
    onSuccess: (linked) => {
      setSupLinkProductId("");
      setSupLinkVendorSku("");
      setSupLinkLastPrice("");
      setSupLinkLeadDays("");
      setSupLinkPreferred(false);
      setCatalogError(null);
      const message = t("purchases.toasts.supplierProductLinked", {
        sku: linked.sku,
        supplierCode: linked.supplierCode,
      });
      setCatalogSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["supplier-products", supplierId] });
    },
    onError: (err) => {
      setCatalogSuccess(null);
      setCatalogError(
        err instanceof Error ? err.message : t("purchases.errors.linkSupplierProduct"),
      );
    },
  });

  const toggleSupPreferredMutation = useMutation({
    mutationFn: async (input: { productId: string; nextPreferred: boolean }) => {
      const { data, error } = await apiClient.PATCH("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: supplierId, productId: input.productId } },
        body: { isPreferred: input.nextPreferred },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.updateSupplierProduct")));
      }
      return data;
    },
    onSuccess: (updated) => {
      setCatalogError(null);
      const message = updated.isPreferred
        ? t("purchases.toasts.supplierProductPreferred", {
            supplierCode: updated.supplierCode,
            sku: updated.sku,
          })
        : t("purchases.toasts.supplierProductUnpreferred", { sku: updated.sku });
      setCatalogSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["supplier-products", supplierId] });
    },
    onError: (err) => {
      setCatalogSuccess(null);
      setCatalogError(
        err instanceof Error ? err.message : t("purchases.errors.updateSupplierProduct"),
      );
    },
  });

  const unlinkSupplierProductMutation = useMutation({
    mutationFn: async (productId: string) => {
      const { error } = await apiClient.DELETE("/api/v1/suppliers/{id}/products/{productId}", {
        params: { path: { id: supplierId, productId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.unlinkSupplierProduct")));
      }
    },
    onSuccess: () => {
      setCatalogError(null);
      const message = t("purchases.toasts.supplierProductUnlinked");
      setCatalogSuccess(message);
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["supplier-products", supplierId] });
    },
    onError: (err) => {
      setCatalogSuccess(null);
      setCatalogError(
        err instanceof Error ? err.message : t("purchases.errors.unlinkSupplierProduct"),
      );
    },
  });

  const baseBreadcrumbs = [
    { label: t("pages.purchases.title"), href: "/admin/purchases" },
    { label: t("purchases.tabSuppliers"), href: backHref },
  ];

  if (!canRead) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierDetails") }]}
        kind="unauthorized"
        permission="purchases.read"
        testId="supplier-detail-page"
      />
    );
  }

  if (supplierQuery.isLoading) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierDetails") }]}
        kind="loading"
        testId="supplier-detail-page"
      />
    );
  }

  if (supplierQuery.isError) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierDetails") }]}
        kind={
          isApiNotFound(supplierQuery.error)
            ? "not-found"
            : isApiForbidden(supplierQuery.error)
              ? "unauthorized"
              : "error"
        }
        errorMessage={supplierQuery.error.message}
        onRetry={() => void supplierQuery.refetch()}
        testId="supplier-detail-page"
      />
    );
  }

  const supplier = supplierQuery.data;
  if (!supplier) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.supplierDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.supplierDetails") }]}
        kind="not-found"
        testId="supplier-detail-page"
      />
    );
  }

  const supplierLabel = formatBilingualName(supplier.name, supplier.nameSecondary);
  const hasAp = (() => {
    try {
      return compareDecimal(supplier.outstandingApBalance, "0") > 0;
    } catch {
      return false;
    }
  })();

  const editHref = appendReturnTo(
    `/admin/purchases/suppliers/${supplier.id}/edit`,
    currentDetailHref,
  );
  const statementHref = appendReturnTo(
    `/admin/purchases/suppliers/${supplier.id}/statement`,
    currentDetailHref,
  );
  const recordPaymentHref = appendReturnTo(
    `/admin/purchases/payments/new?supplierId=${encodeURIComponent(supplier.id)}`,
    currentDetailHref,
  );
  const createPoHref = appendReturnTo(
    `/admin/purchases/new?supplierId=${encodeURIComponent(supplier.id)}`,
    currentDetailHref,
  );
  const supplierPosHref = buildPurchasesListHref({ tab: "orders", q: supplier.code });

  const linkedProducts = supplierProductsQuery.data ?? [];

  return (
    <div className="space-y-3" data-testid="supplier-detail-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: supplier.code }]}
        title={`${supplier.code} — ${supplierLabel.primary}`}
        subtitle={
          supplierLabel.secondary ? (
            <span className="font-myanmar">{supplierLabel.secondary}</span>
          ) : undefined
        }
        badge={<StatusBadge status={supplier.isActive ? "ACTIVE" : "INACTIVE"} size="md" />}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            {canWrite ? (
              <Button asChild size="sm" variant="outline">
                <Link href={editHref} data-testid="supplier-edit-link">
                  <Pencil className="size-3.5" aria-hidden="true" />
                  <span>{t("actions.edit")}</span>
                </Link>
              </Button>
            ) : null}
            <Button asChild size="sm" variant="outline">
              <Link href={statementHref} data-testid="supplier-statement-link">
                <FileText className="size-3.5" aria-hidden="true" />
                <span>{t("common.statement")}</span>
              </Link>
            </Button>
            {canPaySupplier ? (
              <Button asChild size="sm" variant={hasAp ? "default" : "outline"}>
                <Link href={recordPaymentHref} data-testid="supplier-record-payment-link">
                  <Wallet className="size-3.5" aria-hidden="true" />
                  <span>{t("purchases.paySupplierButton")}</span>
                </Link>
              </Button>
            ) : null}
            {canWrite ? (
              <Button asChild size="sm" variant="ghost">
                <Link href={createPoHref} data-testid="supplier-create-po-link">
                  <Plus className="size-3.5" aria-hidden="true" />
                  <span>{t("actions.createPo")}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {/* Overview & Account Summary */}
      <Card variant="surface">
        <CardHeader className="flex flex-col gap-2 sm:flex-row sm:items-center sm:justify-between">
          <div>
            <CardTitle>{t("detailNav.overview")}</CardTitle>
            <CardDescription>{t("detailNav.supplierDetails")}</CardDescription>
          </div>
          <Button asChild size="sm" variant="outline">
            <Link href={supplierPosHref} data-testid="supplier-view-pos-link">
              {t("purchases.viewSupplierPosButton")}
            </Link>
          </Button>
        </CardHeader>
        <CardContent>
          <DetailSummaryGrid className="lg:grid-cols-4">
            <DetailField label={t("table.code")} value={supplier.code} mono />
            <DetailField
              label={t("table.outstandingAp")}
              value={
                <span
                  className={
                    hasAp
                      ? "erp-type-financial-amount text-[var(--status-warning-fg)]"
                      : "erp-type-financial-amount text-[var(--text-muted)]"
                  }
                >
                  {formatMoneyDisplay(supplier.outstandingApBalance, currencyScale, currency)}
                </span>
              }
            />
            <DetailField
              label={t("table.terms")}
              value={t("purchases.termsDaysValue", { days: supplier.paymentTermsDays })}
            />
            <DetailField label={t("table.phone")} value={supplier.phone ?? "—"} mono />
            <DetailField label={t("common.emailOptional")} value={supplier.email ?? "—"} />
            <DetailField
              label={t("detailNav.createdAt")}
              value={formatDisplayDateTime(supplier.createdAt, locale)}
            />
            <DetailField
              label={t("detailNav.updatedAt")}
              value={formatDisplayDateTime(supplier.updatedAt, locale)}
            />
            {supplier.archivedAt ? (
              <DetailField
                label={t("detailNav.archivedAt")}
                value={formatDisplayDateTime(supplier.archivedAt, locale)}
              />
            ) : null}
            {supplier.address ? (
              <DetailField label={t("common.addressOptional")} value={supplier.address} fullWidth />
            ) : null}
          </DetailSummaryGrid>
        </CardContent>
      </Card>

      {/* Linked Products (M:N Supplier Catalog) */}
      <Card variant="worklist" data-testid="supplier-linked-products-section">
        <CardHeader>
          <CardTitle>
            {t("purchases.supplierCatalogTitleWithCode", { code: supplier.code })}
          </CardTitle>
          <CardDescription>{t("purchases.supplierLinkedProductsHeading")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {catalogError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("purchases.supplierCatalogErrorTitle")}</AlertTitle>
              <AlertDescription>{catalogError}</AlertDescription>
            </Alert>
          ) : null}
          {catalogSuccess ? (
            <Alert>
              <AlertTitle>{t("purchases.feedbackSuccessTitle")}</AlertTitle>
              <AlertDescription>{catalogSuccess}</AlertDescription>
            </Alert>
          ) : null}

          <h3 id="supplier-products-heading" className="sr-only">
            {t("purchases.supplierLinkedProductsHeading")}
          </h3>

          {supplierProductsQuery.isLoading ? (
            <TableSkeleton rows={4} columns={canWrite ? 6 : 5} label={t("actions.loading")} />
          ) : supplierProductsQuery.isError ? (
            <Alert variant="destructive" role="alert">
              <AlertTitle>{t("purchases.supplierCatalogErrorTitle")}</AlertTitle>
              <AlertDescription>{supplierProductsQuery.error.message}</AlertDescription>
            </Alert>
          ) : (
            <ResponsiveTableWrapper headingId="supplier-products-heading" mode="scroll" flush>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.product")}</th>
                    <th>{t("table.vendorSku")}</th>
                    <th className="text-end">{t("table.lastCost")}</th>
                    <th className="text-end">{t("table.lead")}</th>
                    <th>{t("table.preferred")}</th>
                    {canWrite ? <th className="text-end">{t("table.actions")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {linkedProducts.length === 0 ? (
                    <tr>
                      <td colSpan={canWrite ? 6 : 5} className="text-[var(--text-secondary)]">
                        {t("purchases.noLinkedProducts")}
                      </td>
                    </tr>
                  ) : (
                    linkedProducts.map((link) => (
                      <tr key={link.id}>
                        <td data-label={t("table.product")}>
                          <span className="erp-type-table-cell font-mono font-semibold">
                            {link.sku}
                          </span>{" "}
                          — {link.productName}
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
                        {canWrite ? (
                          <td
                            data-label={t("table.actions")}
                            className="whitespace-nowrap text-end"
                          >
                            <div className="inline-flex items-center gap-1">
                              <Button
                                type="button"
                                size="sm"
                                variant="outline"
                                disabled={toggleSupPreferredMutation.isPending}
                                onClick={() =>
                                  toggleSupPreferredMutation.mutate({
                                    productId: link.productId,
                                    nextPreferred: !link.isPreferred,
                                  })
                                }
                                title={t("purchases.togglePreferredTitle")}
                                aria-label={t("purchases.togglePreferredTitle")}
                              >
                                <Star className="size-3.5" aria-hidden="true" />
                              </Button>
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={unlinkSupplierProductMutation.isPending}
                                onClick={() => unlinkSupplierProductMutation.mutate(link.productId)}
                                title={t("purchases.unlinkProductTitle")}
                                aria-label={t("purchases.unlinkProductTitle")}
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
          )}

          {canWrite && canReadProducts ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                linkSupplierProductMutation.mutate();
              }}
              className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-2 lg:grid-cols-4"
            >
              <div className="min-w-0 space-y-1 sm:col-span-2 lg:col-span-4">
                <Label htmlFor="sup-link-product">{t("actions.linkProduct")}</Label>
                <Select
                  id="sup-link-product"
                  value={supLinkProductId}
                  onChange={(event) => setSupLinkProductId(event.target.value)}
                  required
                >
                  <option value="">{t("actions.selectProduct")}</option>
                  {(productsQuery.data ?? []).map((prod) => (
                    <option key={prod.id} value={prod.id}>
                      {prod.sku} — {prod.name}
                    </option>
                  ))}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-sku">{t("common.vendorSkuOptional")}</Label>
                <Input
                  id="sup-link-sku"
                  value={supLinkVendorSku}
                  onChange={(event) => setSupLinkVendorSku(event.target.value)}
                  placeholder="YEW-CBL-25"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-price">{t("catalog.lastPurchaseCostLabel")}</Label>
                <Input
                  id="sup-link-price"
                  value={supLinkLastPrice}
                  onChange={(event) => setSupLinkLastPrice(event.target.value)}
                  placeholder="500.0000"
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sup-link-lead">{t("catalog.leadTimeDaysOptionalLabel")}</Label>
                <Input
                  id="sup-link-lead"
                  value={supLinkLeadDays}
                  onChange={(event) => setSupLinkLeadDays(event.target.value)}
                  placeholder="3"
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="flex items-center gap-2 pt-5">
                <Checkbox
                  id="sup-link-preferred"
                  checked={supLinkPreferred}
                  onChange={(event) => setSupLinkPreferred(event.target.checked)}
                />
                <Label htmlFor="sup-link-preferred">{t("actions.setPreferredSupplier")}</Label>
              </div>
              <div className="flex justify-end sm:col-span-2 lg:col-span-4">
                <Button type="submit" size="sm" disabled={linkSupplierProductMutation.isPending}>
                  {linkSupplierProductMutation.isPending
                    ? t("actions.linking")
                    : t("actions.linkProduct")}
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>
    </div>
  );
}
