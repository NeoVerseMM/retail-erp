"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import {
  formatBaseQuantity,
  generateSafeUuid,
  normalizeMyanmarDigits,
} from "@retail-erp/shared-utils";
import { Trash2 } from "lucide-react";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import { PageHeader, TableSkeleton } from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { resolveDefaultSaleUnit, resolveProductUnitPrice } from "@/features/pos/pos-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { DEFAULT_MONEY_DISPLAY_SCALE, isValidQuantityInput } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

interface DraftLine {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
  readonly discountType?: "" | "FIXED" | "PERCENTAGE";
  readonly discountValue?: string;
}

export function InvoiceCreatePage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, formatBilingualName } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadProducts = hasPermission("products.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/invoices");
  const rawReturnTo = listReturnTo === "/admin/invoices" ? null : listReturnTo;

  const [draftBranchId, setDraftBranchId] = useState("");
  const [draftCustomerId, setDraftCustomerId] = useState("");
  const [draftNotes, setDraftNotes] = useState("");
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    { key: "inv-line-1", productId: "", unitId: "", quantity: "1", actualUnitPrice: "" },
  ]);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
    enabled: canRead && canCreateSale && canReadBranches,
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

  const customersQuery = useQuery({
    queryKey: ["customers-invoice-options"],
    enabled: canRead && canCreateSale && canReadCustomers,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/customers", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("errors.loadCustomers")));
      }
      return data.data;
    },
  });

  const productsQuery = useQuery({
    queryKey: ["products-invoice-options"],
    enabled: canRead && canCreateSale && canReadProducts,
    queryFn: async () => {
      const firstPage = await apiClient.GET("/api/v1/products", {
        params: { query: { page: 1, limit: 100, sortOrder: "asc", includeArchived: false } },
      });
      if (firstPage.error || !firstPage.data) {
        throw new Error(extractApiErrorMessage(firstPage.error, t("errors.loadProducts")));
      }
      const totalPages = Math.min(firstPage.data.meta.totalPages, 25);
      if (totalPages <= 1) {
        return firstPage.data.data;
      }
      const remainingPages = await Promise.all(
        Array.from({ length: totalPages - 1 }, (_, idx) =>
          apiClient.GET("/api/v1/products", {
            params: {
              query: { page: idx + 2, limit: 100, sortOrder: "asc", includeArchived: false },
            },
          }),
        ),
      );
      const allItems = [...firstPage.data.data];
      for (const res of remainingPages) {
        if (res.error || !res.data) {
          throw new Error(extractApiErrorMessage(res.error, t("errors.loadProducts")));
        }
        allItems.push(...res.data.data);
      }
      return allItems;
    },
  });

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const customers = customersQuery.data ?? [];
  const products = productsQuery.data ?? [];
  const productMap = new Map(products.map((p) => [p.id, p]));

  const effectiveBranchId =
    draftBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
  const effectiveCustomerId =
    draftCustomerId || customers.find((c) => c.isWalkIn)?.id || customers[0]?.id || "";

  const createDraftMutation = useMutation({
    mutationFn: async () => {
      const items = draftLines
        .map((line) => {
          const pid = line.productId || products[0]?.id || "";
          const prod = productMap.get(pid);
          if (!pid || !line.quantity.trim()) {
            return null;
          }
          if (!isValidQuantityInput(line.quantity.trim())) {
            throw new Error(t("invoices.invalidReturnQtyError"));
          }
          const defaultSale = resolveDefaultSaleUnit(prod, currencyScale);
          const resolvedUnitId = line.unitId || defaultSale.unitId || prod?.baseUnitId;
          const resolvedPrice =
            line.actualUnitPrice.trim() ||
            (resolvedUnitId ? resolveProductUnitPrice(prod, resolvedUnitId, currencyScale) : "");
          const rawLineDisc = (line.discountValue ?? "").trim();
          const hasLineDiscount =
            (line.discountType === "FIXED" || line.discountType === "PERCENTAGE") &&
            rawLineDisc.length > 0;
          return {
            productId: pid,
            unitId: resolvedUnitId,
            quantity: line.quantity.trim(),
            ...(resolvedPrice ? { actualUnitPrice: resolvedPrice } : {}),
            ...(hasLineDiscount
              ? {
                  discountType: line.discountType,
                  discountValue: rawLineDisc,
                }
              : {}),
          };
        })
        .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (!effectiveBranchId || !effectiveCustomerId || items.length === 0) {
        throw new Error(t("invoices.draftRequiredError"));
      }

      const { data, error } = await apiClient.POST("/api/v1/invoices", {
        body: {
          branchId: effectiveBranchId,
          customerId: effectiveCustomerId,
          notes: draftNotes.trim() || null,
          items,
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.createDraftApiError")));
      }
      return data;
    },
    onSuccess: (created) => {
      setFeedbackError(null);
      const message = t("invoices.createdDraftToast");
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      router.push(appendReturnTo(`/admin/invoices/${created.id}`, rawReturnTo));
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.createDraftError"));
    },
  });

  if (!canRead || !canCreateSale) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.newInvoice")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.invoices"), href: listReturnTo },
            { label: t("detailNav.newInvoice") },
          ]}
        />
        <PermissionDeniedAlert
          permission={!canRead ? "invoices.read" : "sales.create"}
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  const isLoadingOptions =
    (canReadBranches && branchesQuery.isLoading) ||
    (canReadCustomers && customersQuery.isLoading) ||
    (canReadProducts && productsQuery.isLoading);

  const optionsError = branchesQuery.error ?? customersQuery.error ?? productsQuery.error;

  return (
    <div className="space-y-3" data-testid="invoice-create-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={t("invoices.draftDrawerTitle")}
        subtitle={t("invoices.draftDrawerDesc")}
        backHref={listReturnTo}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.invoices"), href: listReturnTo },
          { label: t("detailNav.newInvoice") },
        ]}
      />

      {optionsError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("invoices.draftErrorTitle")}</AlertTitle>
          <AlertDescription>{optionsError.message}</AlertDescription>
        </Alert>
      ) : null}

      {isLoadingOptions ? (
        <TableSkeleton rows={5} columns={3} label={t("actions.loading")} />
      ) : (
        <Card variant="form" className="max-w-4xl">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("invoices.draftDrawerTitle")}</CardTitle>
            <CardDescription>{t("invoices.draftDrawerDesc")}</CardDescription>
          </CardHeader>
          <CardContent className="pt-4">
            <form
              id="invoices-create-draft-form"
              className="space-y-4"
              onSubmit={(event: FormEvent) => {
                event.preventDefault();
                setFeedbackError(null);
                createDraftMutation.mutate();
              }}
            >
              {feedbackError ? (
                <Alert variant="destructive">
                  <AlertTitle>{t("invoices.draftErrorTitle")}</AlertTitle>
                  <AlertDescription>{feedbackError}</AlertDescription>
                </Alert>
              ) : null}

              <div className="grid gap-3 sm:grid-cols-2">
                {showBranchSelector ? (
                  <div className="space-y-1.5">
                    <Label htmlFor="draft-inv-branch">{t("table.branch")}</Label>
                    <Select
                      id="draft-inv-branch"
                      value={effectiveBranchId}
                      onChange={(event) => setDraftBranchId(event.target.value)}
                      className="min-h-[max(2rem,var(--target-size))]"
                    >
                      {branches.map((b) => (
                        <option key={b.id} value={b.id}>
                          {b.code} — {b.name}
                        </option>
                      ))}
                    </Select>
                  </div>
                ) : null}
                <div className={showBranchSelector ? "space-y-1.5" : "space-y-1.5 sm:col-span-2"}>
                  <Label htmlFor="draft-inv-customer">{t("table.customer")}</Label>
                  <Select
                    id="draft-inv-customer"
                    value={effectiveCustomerId}
                    onChange={(event) => setDraftCustomerId(event.target.value)}
                    className="min-h-[max(2rem,var(--target-size))]"
                  >
                    {customers.map((c) => (
                      <option key={c.id} value={c.id}>
                        {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                      </option>
                    ))}
                  </Select>
                </div>
                <div className="space-y-1.5 sm:col-span-2">
                  <Label htmlFor="draft-inv-notes">{t("common.notesOptional")}</Label>
                  <Input
                    id="draft-inv-notes"
                    value={draftNotes}
                    onChange={(event) => setDraftNotes(event.target.value)}
                    placeholder={t("invoices.notesPlaceholder")}
                    className="min-h-[max(2rem,var(--target-size))]"
                  />
                </div>
              </div>

              <div className="space-y-2.5">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <span className="erp-type-label text-[var(--text-secondary)]">
                    {t("invoices.lineItemsLabel")}
                  </span>
                  <Button
                    type="button"
                    variant="outline"
                    size="sm"
                    onClick={() => {
                      const defaultProd = products[0];
                      const defaultSale = resolveDefaultSaleUnit(defaultProd, currencyScale);
                      setDraftLines((prev) => [
                        ...prev,
                        {
                          key: generateSafeUuid(),
                          productId: defaultProd?.id ?? "",
                          unitId: defaultSale.unitId,
                          quantity: "1",
                          actualUnitPrice: defaultSale.unitPrice,
                        },
                      ]);
                    }}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    + {t("actions.addLine")}
                  </Button>
                </div>

                {draftLines.map((line, idx) => {
                  const selectedProdId = line.productId || products[0]?.id || "";
                  const selectedProd = productMap.get(selectedProdId);
                  const defaultSale = resolveDefaultSaleUnit(selectedProd, currencyScale);
                  const activeUnitId =
                    line.unitId || defaultSale.unitId || selectedProd?.baseUnitId || "";
                  const unitOptions: Array<{
                    readonly unitId: string;
                    readonly label: string;
                  }> = [];
                  if (selectedProd) {
                    unitOptions.push({
                      unitId: selectedProd.baseUnitId,
                      label: `${selectedProd.baseUnitCode} (1x)`,
                    });
                    for (const conv of selectedProd.unitConversions ?? []) {
                      if (conv.unitId !== selectedProd.baseUnitId) {
                        unitOptions.push({
                          unitId: conv.unitId,
                          label: `${conv.unitCode} (${formatBaseQuantity(conv.factorToBase)} ${selectedProd.baseUnitCode})`,
                        });
                      }
                    }
                  }

                  return (
                    <div
                      key={line.key}
                      className="erp-surface-subtle grid gap-2 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-12"
                    >
                      <div className="space-y-1 sm:col-span-5">
                        <Label htmlFor={`draft-prod-${line.key}`}>
                          {t("common.productLineLabel", { index: idx + 1 })}
                        </Label>
                        <Select
                          id={`draft-prod-${line.key}`}
                          value={selectedProdId}
                          onChange={(event) => {
                            const prod = productMap.get(event.target.value);
                            const nextDefaultSale = resolveDefaultSaleUnit(prod, currencyScale);
                            setDraftLines((prev) =>
                              prev.map((row) =>
                                row.key === line.key
                                  ? {
                                      ...row,
                                      productId: event.target.value,
                                      unitId: nextDefaultSale.unitId,
                                      actualUnitPrice: nextDefaultSale.unitPrice,
                                    }
                                  : row,
                              ),
                            );
                          }}
                          className="min-h-[max(2rem,var(--target-size))]"
                        >
                          {products.map((p) => (
                            <option key={p.id} value={p.id}>
                              {p.sku} — {p.name.trim().normalize("NFC")}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor={`draft-uom-${line.key}`}>
                          {t("invoices.unitLineLabel")}
                        </Label>
                        <Select
                          id={`draft-uom-${line.key}`}
                          data-testid={`draft-uom-select-${idx}`}
                          value={activeUnitId}
                          disabled={unitOptions.length === 0}
                          onChange={(event) => {
                            const nextUnitId = event.target.value;
                            const nextPrice = resolveProductUnitPrice(
                              selectedProd,
                              nextUnitId,
                              currencyScale,
                            );
                            setDraftLines((prev) =>
                              prev.map((row) =>
                                row.key === line.key
                                  ? {
                                      ...row,
                                      productId: selectedProdId,
                                      unitId: nextUnitId,
                                      actualUnitPrice: nextPrice,
                                    }
                                  : row,
                              ),
                            );
                          }}
                          className="min-h-[max(2rem,var(--target-size))]"
                        >
                          {unitOptions.map((opt) => (
                            <option key={opt.unitId} value={opt.unitId}>
                              {opt.label}
                            </option>
                          ))}
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-2">
                        <Label htmlFor={`draft-qty-${line.key}`}>
                          {t("invoices.qtyLineLabel", { index: idx + 1 })}
                        </Label>
                        <Input
                          id={`draft-qty-${line.key}`}
                          inputMode="decimal"
                          value={line.quantity}
                          onChange={(event) =>
                            setDraftLines((prev) =>
                              prev.map((row) =>
                                row.key === line.key
                                  ? { ...row, quantity: event.target.value }
                                  : row,
                              ),
                            )
                          }
                          className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                        />
                      </div>

                      <div className="space-y-1 sm:col-span-3">
                        <Label htmlFor={`draft-price-${line.key}`}>
                          {t("invoices.unitPriceLineLabel", { currency })}
                        </Label>
                        <div className="flex items-center gap-1.5">
                          <Input
                            id={`draft-price-${line.key}`}
                            inputMode="decimal"
                            value={
                              line.actualUnitPrice ||
                              (activeUnitId
                                ? resolveProductUnitPrice(selectedProd, activeUnitId, currencyScale)
                                : "")
                            }
                            onChange={(event) =>
                              setDraftLines((prev) =>
                                prev.map((row) =>
                                  row.key === line.key
                                    ? {
                                        ...row,
                                        productId: selectedProdId,
                                        unitId: activeUnitId,
                                        actualUnitPrice: event.target.value,
                                      }
                                    : row,
                                ),
                              )
                            }
                            className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                          />
                          {draftLines.length > 1 ? (
                            <Button
                              type="button"
                              variant="ghost"
                              size="icon"
                              aria-label={t("actions.removeLine", { index: idx + 1 })}
                              onClick={() =>
                                setDraftLines((prev) => prev.filter((row) => row.key !== line.key))
                              }
                              className="min-h-[max(1.75rem,var(--target-size))] shrink-0 text-[var(--status-danger-fg)] hover:bg-[var(--status-danger-bg)]"
                            >
                              <Trash2 className="size-4" aria-hidden="true" />
                            </Button>
                          ) : null}
                        </div>
                      </div>

                      <div className="space-y-1 sm:col-span-6">
                        <Label htmlFor={`draft-disc-type-${line.key}`}>
                          {t("invoices.itemDiscountTypeLabel")}
                        </Label>
                        <Select
                          id={`draft-disc-type-${line.key}`}
                          data-testid={`draft-line-discount-type-${idx}`}
                          value={line.discountType ?? ""}
                          onChange={(event) => {
                            const nextType = event.target.value as "" | "FIXED" | "PERCENTAGE";
                            setDraftLines((prev) =>
                              prev.map((row) =>
                                row.key === line.key
                                  ? {
                                      ...row,
                                      discountType: nextType,
                                      ...(nextType === "" ? { discountValue: "" } : {}),
                                    }
                                  : row,
                              ),
                            );
                          }}
                          className="min-h-[max(2rem,var(--target-size))]"
                        >
                          <option value="">{t("invoices.itemDiscountNoneOption")}</option>
                          <option value="FIXED">
                            {t("pos.fixedAmountOption")} ({currency})
                          </option>
                          <option value="PERCENTAGE">{t("pos.percentageOption")}</option>
                        </Select>
                      </div>

                      <div className="space-y-1 sm:col-span-6">
                        <Label htmlFor={`draft-disc-val-${line.key}`}>
                          {t("invoices.itemDiscountValueLabel")}
                        </Label>
                        <Input
                          id={`draft-disc-val-${line.key}`}
                          data-testid={`draft-line-discount-val-${idx}`}
                          inputMode="decimal"
                          disabled={!line.discountType}
                          value={line.discountValue ?? ""}
                          placeholder={line.discountType === "PERCENTAGE" ? "10" : "0"}
                          onChange={(event) =>
                            setDraftLines((prev) =>
                              prev.map((row) =>
                                row.key === line.key
                                  ? {
                                      ...row,
                                      discountValue: normalizeMyanmarDigits(event.target.value),
                                    }
                                  : row,
                              ),
                            )
                          }
                          className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                        />
                      </div>
                    </div>
                  );
                })}
              </div>

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Button
                  asChild
                  variant="outline"
                  size="sm"
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  <Link href={listReturnTo}>{t("common.cancel")}</Link>
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={createDraftMutation.isPending}
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  {createDraftMutation.isPending
                    ? t("actions.saving")
                    : t("invoices.saveDraftButton")}
                </Button>
              </div>
            </form>
          </CardContent>
        </Card>
      )}
    </div>
  );
}
