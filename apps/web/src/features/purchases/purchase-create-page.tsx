"use client";

import { generateSafeUuid } from "@retail-erp/shared-utils";
import { useMutation, useQueries, useQuery, useQueryClient } from "@tanstack/react-query";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { PageHeader, TableSkeleton } from "@/components/erp-ui";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatConversionFactorDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { buildPurchasesListHref, PurchasesRecordStateFrame } from "./purchases-page-states";

interface DraftLineRow {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly orderedQuantity: string;
  readonly unitCost: string;
}

export function PurchaseCreatePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canReadBranches = hasPermission("branches.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";

  const ordersListHref = buildPurchasesListHref({ tab: "orders" });
  const backHref = resolveSafeReturnTo(searchParams.get("returnTo"), ordersListHref);
  const querySupplierId = searchParams.get("supplierId") ?? "";

  const [poBranchId, setPoBranchId] = useState("");
  const [poSupplierId, setPoSupplierId] = useState(querySupplierId);
  const [poDiscount, setPoDiscount] = useState("0");
  const [poNotes, setPoNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLineRow[]>([
    { key: "line-1", productId: "", unitId: "", orderedQuantity: "1", unitCost: "" },
  ]);
  const [formError, setFormError] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-po"],
    enabled: canRead && canWrite && canReadBranches,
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

  const suppliersQuery = useQuery({
    queryKey: ["suppliers"],
    enabled: canRead && canWrite,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc" } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadSuppliers")));
      }
      return data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-po"],
    enabled: canRead && canWrite && canReadProducts,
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
  const suppliers = useMemo(() => suppliersQuery.data?.data ?? [], [suppliersQuery.data]);
  const products = useMemo(() => productsQuery.data ?? [], [productsQuery.data]);

  const showBranchSelector = activeBranches.length > 1;
  const effectiveBranchId =
    poBranchId ||
    session?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";
  const effectiveSupplierId = poSupplierId || suppliers[0]?.id || "";
  const defaultProductId = products[0]?.id ?? "";

  const uniqueDraftProductIds = useMemo(
    () => [
      ...new Set(draftLines.map((line) => line.productId || defaultProductId).filter(Boolean)),
    ],
    [defaultProductId, draftLines],
  );

  const draftProductDetailQueries = useQueries({
    queries: uniqueDraftProductIds.map((pid) => ({
      queryKey: ["product-detail", pid],
      enabled: canRead && canWrite && canReadProducts && Boolean(pid),
      queryFn: async () => {
        const { data, error } = await apiClient.GET("/api/v1/products/{id}", {
          params: { path: { id: pid } },
        });
        if (error || !data) {
          return null;
        }
        return data;
      },
    })),
  });

  const draftProductDetailsById = useMemo(() => {
    const map = new Map<string, NonNullable<(typeof draftProductDetailQueries)[number]["data"]>>();
    for (const q of draftProductDetailQueries) {
      if (q.data) {
        map.set(q.data.id, q.data);
      }
    }
    return map;
  }, [draftProductDetailQueries]);

  const createPurchaseMutation = useMutation({
    mutationFn: async () => {
      const resolvedLines = draftLines.map((line) => ({
        productId: line.productId || defaultProductId,
        ...(line.unitId ? { unitId: line.unitId } : {}),
        orderedQuantity: line.orderedQuantity.trim(),
        unitCost: line.unitCost.trim(),
        taxAmount: "0.00",
      }));

      const { data, error } = await apiClient.POST("/api/v1/purchases", {
        body: {
          branchId: effectiveBranchId,
          supplierId: effectiveSupplierId,
          discountAmount: poDiscount.trim() || "0",
          notes: poNotes.trim() || null,
          submitForApproval: false,
          items: resolvedLines,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createPurchase")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFormError(null);
      const message = t("purchases.toasts.poDraftCreated", {
        purchaseNumber: created.purchaseNumber,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      router.push(appendReturnTo(`/admin/purchases/${created.id}`, backHref));
    },
    onError: (err) => {
      setFormError(err instanceof Error ? err.message : t("purchases.errors.createPurchase"));
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    if (!effectiveBranchId || !effectiveSupplierId) {
      setFormError(t("purchases.errors.selectBranchAndSupplier"));
      return;
    }
    if (
      draftLines.some(
        (line) => !(line.productId || defaultProductId) || !line.orderedQuantity || !line.unitCost,
      )
    ) {
      setFormError(t("purchases.errors.poLinesRequired"));
      return;
    }
    createPurchaseMutation.mutate();
  }

  const breadcrumbs = [
    { label: t("pages.purchases.title"), href: backHref },
    { label: t("detailNav.newPurchase") },
  ];

  if (!canRead || !canWrite) {
    return (
      <PurchasesRecordStateFrame
        title={t("purchases.createPoTitle")}
        backHref={backHref}
        breadcrumbs={breadcrumbs}
        kind="unauthorized"
        permission={!canRead ? "purchases.read" : "purchases.write"}
        testId="purchase-create-page"
      />
    );
  }

  const isLoadingLookups =
    suppliersQuery.isLoading ||
    (canReadBranches && branchesQuery.isLoading) ||
    (canReadProducts && productsQuery.isLoading);

  return (
    <div className="space-y-3" data-testid="purchase-create-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={breadcrumbs}
        title={t("purchases.createPoTitle")}
        subtitle={t("purchases.createPoDesc")}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild variant="outline" size="sm">
              <Link href={backHref}>{t("common.cancel")}</Link>
            </Button>
            <Button
              type="submit"
              form="purchases-create-po-form"
              size="sm"
              disabled={createPurchaseMutation.isPending || isLoadingLookups}
            >
              {createPurchaseMutation.isPending
                ? t("actions.creating")
                : t("purchases.createDraftPoButton")}
            </Button>
          </div>
        }
      />

      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("purchases.poErrorTitle")}</AlertTitle>
          <AlertDescription>{formError}</AlertDescription>
        </Alert>
      ) : null}

      {isLoadingLookups ? (
        <Card variant="surface">
          <CardContent className="p-4">
            <TableSkeleton rows={4} columns={4} label={t("actions.loading")} />
          </CardContent>
        </Card>
      ) : (
        <form id="purchases-create-po-form" onSubmit={handleSubmit} className="space-y-3">
          <Card variant="surface">
            <CardHeader>
              <CardTitle>{t("detailNav.overview")}</CardTitle>
              <CardDescription>{t("purchases.createPoDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              {showBranchSelector ? (
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="po-branch">{t("purchases.receivingBranchLabel")}</Label>
                  <Select
                    id="po-branch"
                    value={effectiveBranchId}
                    onChange={(event) => setPoBranchId(event.target.value)}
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

              <div
                className={
                  showBranchSelector ? "min-w-0 space-y-1.5" : "min-w-0 space-y-1.5 sm:col-span-2"
                }
              >
                <Label htmlFor="po-supplier">{t("table.supplier")}</Label>
                <Select
                  id="po-supplier"
                  value={effectiveSupplierId}
                  onChange={(event) => setPoSupplierId(event.target.value)}
                  required
                >
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {sup.code} — {formatBilingualName(sup.name, sup.nameSecondary).combined}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="po-discount">
                  {t("purchases.poHeaderDiscountLabel", { currency })}
                </Label>
                <Input
                  id="po-discount"
                  value={poDiscount}
                  onChange={(event) => setPoDiscount(event.target.value)}
                  className="font-sans tabular-nums"
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="po-notes">{t("table.notes")}</Label>
                <Input
                  id="po-notes"
                  value={poNotes}
                  onChange={(event) => setPoNotes(event.target.value)}
                  placeholder={t("purchases.poNotesPlaceholder")}
                />
              </div>
            </CardContent>
          </Card>

          <Card variant="surface">
            <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
              <CardTitle>{t("purchases.orderLineItemsHeading")}</CardTitle>
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() =>
                  setDraftLines((prev) => [
                    ...prev,
                    {
                      key: generateSafeUuid(),
                      productId: defaultProductId,
                      unitId: "",
                      orderedQuantity: "1",
                      unitCost: "",
                    },
                  ])
                }
              >
                + {t("actions.addLine")}
              </Button>
            </CardHeader>
            <CardContent className="space-y-3">
              {draftLines.map((line, idx) => {
                const lineProdId = line.productId || defaultProductId;
                const baseProd = products.find((p) => p.id === lineProdId);
                const detailProd = lineProdId ? draftProductDetailsById.get(lineProdId) : undefined;
                const configuredConversions = detailProd?.unitConversions ?? [];
                return (
                  <div
                    key={line.key}
                    className="erp-surface-subtle grid gap-2.5 rounded-[var(--radius-md)] p-3 sm:grid-cols-12"
                  >
                    <div className="min-w-0 space-y-1 sm:col-span-5">
                      <Label htmlFor={`po-line-prod-${line.key}`}>
                        {t("common.productLineLabel", { index: idx + 1 })}
                      </Label>
                      <Select
                        id={`po-line-prod-${line.key}`}
                        value={lineProdId}
                        onChange={(event) =>
                          setDraftLines((prev) =>
                            prev.map((entry) =>
                              entry.key === line.key
                                ? { ...entry, productId: event.target.value, unitId: "" }
                                : entry,
                            ),
                          )
                        }
                      >
                        {products.map((p) => (
                          <option key={p.id} value={p.id}>
                            {p.sku} — {formatBilingualName(p.name, p.nameSecondary).combined} (
                            {p.baseUnitCode})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="min-w-0 space-y-1 sm:col-span-2">
                      <Label htmlFor={`po-line-unit-${line.key}`}>
                        {t("purchases.unitOptionalLabel")}
                      </Label>
                      <Select
                        id={`po-line-unit-${line.key}`}
                        value={line.unitId}
                        onChange={(event) =>
                          setDraftLines((prev) =>
                            prev.map((entry) =>
                              entry.key === line.key
                                ? { ...entry, unitId: event.target.value }
                                : entry,
                            ),
                          )
                        }
                      >
                        <option value="">
                          {baseProd
                            ? t("purchases.baseUnitOptionWithCode", { code: baseProd.baseUnitCode })
                            : t("common.baseUnit")}
                        </option>
                        {configuredConversions.map((conv) => (
                          <option key={conv.unitId} value={conv.unitId}>
                            {conv.unitCode} (×{formatConversionFactorDisplay(conv.factorToBase)})
                          </option>
                        ))}
                      </Select>
                    </div>

                    <div className="space-y-1 sm:col-span-2">
                      <Label htmlFor={`po-line-qty-${line.key}`}>
                        {t("purchases.orderedQtyLabel")}
                      </Label>
                      <Input
                        id={`po-line-qty-${line.key}`}
                        value={line.orderedQuantity}
                        onChange={(event) =>
                          setDraftLines((prev) =>
                            prev.map((entry) =>
                              entry.key === line.key
                                ? { ...entry, orderedQuantity: event.target.value }
                                : entry,
                            ),
                          )
                        }
                        className="font-sans tabular-nums"
                        required
                      />
                    </div>

                    <div className="space-y-1 sm:col-span-3">
                      <Label htmlFor={`po-line-cost-${line.key}`}>
                        {t("purchases.unitCostLabel", { currency })}
                      </Label>
                      <div className="flex items-center gap-1.5">
                        <Input
                          id={`po-line-cost-${line.key}`}
                          value={line.unitCost}
                          onChange={(event) =>
                            setDraftLines((prev) =>
                              prev.map((entry) =>
                                entry.key === line.key
                                  ? { ...entry, unitCost: event.target.value }
                                  : entry,
                              ),
                            )
                          }
                          className="font-sans tabular-nums"
                          required
                        />
                        {draftLines.length > 1 ? (
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon"
                            aria-label={t("actions.removeLine", { index: idx + 1 })}
                            onClick={() =>
                              setDraftLines((prev) =>
                                prev.filter((entry) => entry.key !== line.key),
                              )
                            }
                            className="shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                          >
                            <Trash2 className="size-4" aria-hidden="true" />
                          </Button>
                        ) : null}
                      </div>
                    </div>
                  </div>
                );
              })}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Button asChild variant="ghost" size="sm">
                  <Link href={backHref}>{t("common.cancel")}</Link>
                </Button>
                <Button type="submit" size="sm" disabled={createPurchaseMutation.isPending}>
                  {createPurchaseMutation.isPending
                    ? t("actions.creating")
                    : t("purchases.createDraftPoButton")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
