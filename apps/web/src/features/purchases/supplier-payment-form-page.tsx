"use client";

import { compareDecimal, subtractMoney, sumMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useMemo, useState, type FormEvent } from "react";
import { EmptyState, PageHeader, StatusBadge, TableSkeleton } from "@/components/erp-ui";
import { GlassDatePicker } from "@/components/liquid-glass";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { previewOldestFirstAllocations } from "./credit-helpers";
import { buildPurchasesListHref, PurchasesRecordStateFrame } from "./purchases-page-states";

type SupplierPaymentMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "OTHER";

export function SupplierPaymentFormPage() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canPaySupplier = hasPermission("suppliers.payments.write");
  const canReadBranches = hasPermission("branches.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const { filterMethods: filterPaymentMethods, getMethodLabel } = useTenantPaymentMethods();
  const availablePayMethods = filterPaymentMethods([
    "CASH",
    "BANK_TRANSFER",
    "KPAY",
    "MMQR",
    "CARD",
    "OTHER",
  ] as const);

  const paymentsListHref = buildPurchasesListHref({ tab: "payments" });
  const backHref = resolveSafeReturnTo(searchParams.get("returnTo"), paymentsListHref);
  const defaultSupplierId = searchParams.get("supplierId") ?? "";
  const defaultBranchId = searchParams.get("branchId") ?? "";

  const [supplierId, setSupplierId] = useState("");
  const [branchId, setBranchId] = useState("");
  const [paymentMethod, setPaymentMethod] = useState<SupplierPaymentMethod>("CASH");
  const [totalAmount, setTotalAmount] = useState("");
  const [paidAt, setPaidAt] = useState("");
  const [referenceNo, setReferenceNo] = useState("");
  const [notes, setNotes] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(true);
  const [allocByInvoice, setAllocByInvoice] = useState<Record<string, string>>({});
  const [formError, setFormError] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  const branchesQuery = useQuery({
    queryKey: ["branches-po"],
    enabled: canRead && canPaySupplier && canReadBranches,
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
    enabled: canRead && canPaySupplier,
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

  const activeBranches = useMemo(
    () => filterActiveBranches(branchesQuery.data),
    [branchesQuery.data],
  );
  const suppliers = useMemo(() => suppliersQuery.data?.data ?? [], [suppliersQuery.data]);

  const effectiveSupplierId = supplierId || defaultSupplierId || suppliers[0]?.id || "";
  const effectiveBranchId =
    branchId ||
    defaultBranchId ||
    session?.branchId ||
    activeBranches.find((b) => b.isDefault)?.id ||
    activeBranches[0]?.id ||
    "";

  const selectedSupplier = useMemo(
    () => suppliers.find((sup) => sup.id === effectiveSupplierId) ?? null,
    [suppliers, effectiveSupplierId],
  );
  const selectedSupplierHasUnbilledPoBalance = Boolean(
    selectedSupplier &&
    (() => {
      try {
        return compareDecimal(selectedSupplier.outstandingApBalance, "0") > 0;
      } catch {
        return false;
      }
    })(),
  );

  const openInvoicesQuery = useQuery({
    queryKey: ["supplier-open-invoices", effectiveSupplierId, effectiveBranchId],
    enabled: canRead && canPaySupplier && Boolean(effectiveSupplierId),
    queryFn: async () => {
      const [openRes, partialRes] = await Promise.all([
        apiClient.GET("/api/v1/supplier-invoices", {
          params: {
            query: {
              supplierId: effectiveSupplierId,
              ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
              status: "OPEN",
              page: 1,
              limit: 100,
              sortOrder: "asc",
            },
          },
        }),
        apiClient.GET("/api/v1/supplier-invoices", {
          params: {
            query: {
              supplierId: effectiveSupplierId,
              ...(effectiveBranchId ? { branchId: effectiveBranchId } : {}),
              status: "PARTIALLY_PAID",
              page: 1,
              limit: 100,
              sortOrder: "asc",
            },
          },
        }),
      ]);

      if (openRes.error || partialRes.error) {
        throw new Error(
          extractApiErrorMessage(
            openRes.error ?? partialRes.error,
            t("purchases.errors.loadOpenInvoices"),
          ),
        );
      }

      return [...(openRes.data?.data ?? []), ...(partialRes.data?.data ?? [])].sort((a, b) => {
        const aDue = a.dueDate ?? "9999-12-31";
        const bDue = b.dueDate ?? "9999-12-31";
        const dueCmp = aDue.localeCompare(bDue);
        return dueCmp !== 0 ? dueCmp : a.invoiceDate.localeCompare(b.invoiceDate);
      });
    },
  });

  const openInvoices = useMemo(() => openInvoicesQuery.data ?? [], [openInvoicesQuery.data]);

  const autoPreview = useMemo(() => {
    if (!autoAllocate) {
      return { allocations: [], unallocatedAmount: "0.00" };
    }
    return previewOldestFirstAllocations(
      totalAmount,
      openInvoices.map((inv) => ({
        id: inv.id,
        invoiceNumber: inv.invoiceNumber,
        dueDate: inv.dueDate ?? null,
        issuedAt: inv.invoiceDate,
        outstandingAmount: inv.outstandingAmount,
      })),
      currencyScale,
    );
  }, [autoAllocate, totalAmount, openInvoices, currencyScale]);

  const autoPreviewByInvoice = useMemo(() => {
    const map: Record<string, string> = {};
    for (const item of autoPreview.allocations) {
      map[item.id] = item.amount;
    }
    return map;
  }, [autoPreview]);

  const manualRemaining = useMemo(() => {
    const trimmed = totalAmount.trim();
    if (!trimmed || autoAllocate) {
      return null;
    }
    try {
      const allocated = sumMoney(
        Object.values(allocByInvoice).filter((val) => val.trim().length > 0),
        currencyScale,
      );
      return subtractMoney(trimmed, allocated, currencyScale);
    } catch {
      return null;
    }
  }, [totalAmount, autoAllocate, allocByInvoice, currencyScale]);

  const totalOpenOutstanding = useMemo(
    () =>
      sumMoney(
        openInvoices.map((inv) => inv.outstandingAmount),
        currencyScale,
      ),
    [openInvoices, currencyScale],
  );

  const submitMutation = useMutation({
    mutationFn: async () => {
      if (!effectiveBranchId || !effectiveSupplierId || !totalAmount.trim()) {
        throw new Error(t("purchases.errors.paymentRequiredFields"));
      }

      const explicitAllocations = Object.entries(allocByInvoice)
        .filter(([, value]) => {
          const trimmed = value.trim();
          if (!trimmed) {
            return false;
          }
          try {
            return compareDecimal(trimmed, "0") > 0;
          } catch {
            return false;
          }
        })
        .map(([supplierInvoiceId, amount]) => ({
          supplierInvoiceId,
          amount: amount.trim(),
        }));

      if (!autoAllocate && explicitAllocations.length === 0) {
        throw new Error(t("purchases.errors.paymentAllocationRequired"));
      }

      const body = {
        branchId: effectiveBranchId,
        supplierId: effectiveSupplierId,
        paymentMethod: availablePayMethods.includes(paymentMethod) ? paymentMethod : "CASH",
        totalAmount: totalAmount.trim(),
        ...(paidAt ? { paidAt: new Date(`${paidAt}T12:00:00.000Z`).toISOString() } : {}),
        referenceNo: referenceNo.trim() || null,
        notes: notes.trim() || null,
        autoAllocate,
        ...(!autoAllocate ? { allocations: explicitAllocations } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/supplier-payments", {
        params: {
          header: { "Idempotency-Key": idempotency.getKey("supplier-payment", body) },
        },
        body,
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.recordSupplierPayment")));
      }
      return data;
    },
    onSuccess: (recorded) => {
      idempotency.clear("supplier-payment");
      setFormError(null);
      const message = t("purchases.toasts.supplierPaymentRecorded", {
        paymentNumber: recorded.paymentNumber,
        amount: formatMoneyDisplay(recorded.totalAmount, currencyScale, currency),
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-detail", recorded.supplierId] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-open-invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      router.push(appendReturnTo(`/admin/purchases/payments/${recorded.id}`, backHref));
    },
    onError: (err) => {
      setFormError(
        err instanceof Error ? err.message : t("purchases.errors.recordSupplierPayment"),
      );
    },
  });

  function handleSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFormError(null);
    submitMutation.mutate();
  }

  const breadcrumbs = [
    { label: t("pages.purchases.title"), href: "/admin/purchases" },
    { label: t("purchases.supplierPaymentsTitle"), href: paymentsListHref },
    { label: t("detailNav.newSupplierPayment") },
  ];

  if (!canRead || !canPaySupplier) {
    return (
      <PurchasesRecordStateFrame
        title={t("purchases.paymentDrawerTitle")}
        backHref={backHref}
        breadcrumbs={breadcrumbs}
        kind="unauthorized"
        permission={!canRead ? "purchases.read" : "suppliers.payments.write"}
        testId="supplier-payment-create-page"
      />
    );
  }

  const isLoadingLookups = suppliersQuery.isLoading || (canReadBranches && branchesQuery.isLoading);

  return (
    <div className="space-y-3" data-testid="supplier-payment-create-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={breadcrumbs}
        title={t("purchases.paymentDrawerTitle")}
        subtitle={t("purchases.paymentDrawerDesc")}
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild variant="outline" size="sm">
              <Link href={backHref}>{t("common.cancel")}</Link>
            </Button>
            <Button
              type="submit"
              form="supplier-payment-form"
              size="sm"
              disabled={submitMutation.isPending || isLoadingLookups || openInvoices.length === 0}
            >
              {submitMutation.isPending
                ? t("actions.recording")
                : t("purchases.recordSupplierPaymentButton")}
            </Button>
          </div>
        }
      />

      {formError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("purchases.paymentValidationErrorTitle")}</AlertTitle>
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
        <form id="supplier-payment-form" onSubmit={handleSubmit} className="space-y-3">
          <Card variant="surface">
            <CardHeader>
              <CardTitle>{t("detailNav.overview")}</CardTitle>
              <CardDescription>{t("purchases.paymentDrawerDesc")}</CardDescription>
            </CardHeader>
            <CardContent className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="spay-branch">{t("purchases.paymentBranchLabel")}</Label>
                <Select
                  id="spay-branch"
                  value={effectiveBranchId}
                  onChange={(event) => {
                    setBranchId(event.target.value);
                    setAllocByInvoice({});
                  }}
                >
                  {activeBranches.map((branch) => (
                    <option key={branch.id} value={branch.id}>
                      {branch.code} — {branch.name}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="spay-supplier">{t("table.supplier")}</Label>
                <Select
                  id="spay-supplier"
                  value={effectiveSupplierId}
                  onChange={(event) => {
                    setSupplierId(event.target.value);
                    setAllocByInvoice({});
                  }}
                >
                  {suppliers.map((sup) => (
                    <option key={sup.id} value={sup.id}>
                      {t("purchases.supplierOptionWithBalance", {
                        code: sup.code,
                        name: sup.name,
                        balance: formatMoneyDisplay(
                          sup.outstandingApBalance,
                          currencyScale,
                          currency,
                        ),
                        days: sup.paymentTermsDays,
                      })}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="spay-method">{t("table.paymentMethod")}</Label>
                <Select
                  id="spay-method"
                  value={availablePayMethods.includes(paymentMethod) ? paymentMethod : "CASH"}
                  onChange={(event) =>
                    setPaymentMethod(event.target.value as SupplierPaymentMethod)
                  }
                >
                  {availablePayMethods.map((method) => (
                    <option key={method} value={method}>
                      {getMethodLabel(method)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <div className="flex min-w-0 flex-wrap items-center justify-between gap-2">
                  <Label htmlFor="spay-amount">
                    {t("purchases.totalPaymentLabel", { currency })}
                  </Label>
                  {compareDecimal(totalOpenOutstanding, "0") > 0 ? (
                    <button
                      type="button"
                      onClick={() => setTotalAmount(totalOpenOutstanding)}
                      className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                    >
                      {t("purchases.fillAllOpenButton", {
                        amount: formatMoneyDisplay(totalOpenOutstanding, currencyScale, currency),
                      })}
                    </button>
                  ) : null}
                </div>
                <Input
                  id="spay-amount"
                  inputMode="decimal"
                  placeholder="100000"
                  value={totalAmount}
                  onChange={(event) => setTotalAmount(event.target.value)}
                  className="font-sans tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="spay-date">{t("purchases.paidDateOptionalLabel")}</Label>
                <GlassDatePicker
                  id="spay-date"
                  ariaLabel={t("purchases.paidDateOptionalLabel")}
                  value={paidAt}
                  onChange={setPaidAt}
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="spay-ref">{t("purchases.referenceSlipOptionalLabel")}</Label>
                <Input
                  id="spay-ref"
                  placeholder="KBZ-TX-99412"
                  value={referenceNo}
                  onChange={(event) => setReferenceNo(event.target.value)}
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="spay-notes">{t("common.notesOptional")}</Label>
                <Input
                  id="spay-notes"
                  placeholder={t("purchases.notesPlaceholder")}
                  value={notes}
                  onChange={(event) => setNotes(event.target.value)}
                />
              </div>
            </CardContent>
          </Card>

          <Card variant="surface">
            <CardHeader>
              <CardTitle>{t("purchases.colAllocations")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <label className="erp-type-label flex cursor-pointer items-center gap-2 text-[var(--text-primary)]">
                  <Checkbox
                    checked={autoAllocate}
                    onChange={(event) => setAutoAllocate(event.target.checked)}
                  />
                  <span>{t("common.autoAllocateLabel")}</span>
                </label>
                {autoAllocate &&
                totalAmount.trim() &&
                compareDecimal(autoPreview.unallocatedAmount, "0") > 0 ? (
                  <span className="erp-type-label text-[var(--status-warning-fg)] tabular-nums">
                    {t("purchases.excessOverOpenBills", {
                      amount: formatMoneyDisplay(
                        autoPreview.unallocatedAmount,
                        currencyScale,
                        currency,
                      ),
                    })}
                  </span>
                ) : null}
                {!autoAllocate && manualRemaining !== null ? (
                  <span className="erp-type-label text-[var(--accent-interactive)] tabular-nums">
                    {t("purchases.remainingToAllocate", {
                      amount: formatMoneyDisplay(manualRemaining, currencyScale, currency),
                    })}
                  </span>
                ) : null}
              </div>

              {openInvoicesQuery.isLoading ? (
                <p className="erp-type-helper-text text-[var(--text-secondary)]">
                  {t("purchases.loadingOpenInvoices")}
                </p>
              ) : openInvoicesQuery.isError ? (
                <Alert variant="destructive" role="alert">
                  <AlertTitle>{t("purchases.unableToLoadOpenInvoicesTitle")}</AlertTitle>
                  <AlertDescription>{openInvoicesQuery.error.message}</AlertDescription>
                </Alert>
              ) : openInvoices.length === 0 ? (
                selectedSupplier && selectedSupplierHasUnbilledPoBalance ? (
                  <Alert>
                    <AlertTitle>
                      {t("purchases.unbilledPoBalanceTitle", {
                        amount: formatMoneyDisplay(
                          selectedSupplier.outstandingApBalance,
                          currencyScale,
                          currency,
                        ),
                      })}
                    </AlertTitle>
                    <AlertDescription className="space-y-2.5">
                      <p>{t("purchases.unbilledPoBalanceDesc")}</p>
                      <Button asChild size="sm" variant="outline">
                        <Link
                          href={buildPurchasesListHref({
                            tab: "orders",
                            q: selectedSupplier.code,
                          })}
                          data-testid="spay-open-supplier-pos-btn"
                        >
                          {t("purchases.openSupplierPosAction", { code: selectedSupplier.code })}
                        </Link>
                      </Button>
                    </AlertDescription>
                  </Alert>
                ) : (
                  <EmptyState
                    title={t("purchases.noOpenInvoicesTitle")}
                    description={t("purchases.noOpenInvoicesDesc")}
                  />
                )
              ) : (
                <div className="space-y-2">
                  {openInvoices.map((inv) => {
                    const previewAmt = autoPreviewByInvoice[inv.id];
                    return (
                      <div
                        key={inv.id}
                        className="erp-type-table-cell grid items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2.5 sm:grid-cols-12"
                      >
                        <div className="min-w-0 sm:col-span-7">
                          <div className="flex flex-wrap items-center gap-1.5">
                            <span className="font-mono font-semibold text-[var(--text-primary)]">
                              {inv.invoiceNumber}
                            </span>
                            {inv.supplierReferenceNo ? (
                              <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                                ({inv.supplierReferenceNo})
                              </span>
                            ) : null}
                            <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                          </div>
                          <p className="erp-type-caption mt-0.5 text-[var(--text-secondary)]">
                            {t("purchases.invoiceRowMeta", {
                              purchaseNumber: inv.purchaseNumber,
                              dueDate: inv.dueDate ? formatDisplayDate(inv.dueDate, locale) : "—",
                              amount: formatMoneyDisplay(
                                inv.outstandingAmount,
                                currencyScale,
                                currency,
                              ),
                            })}
                          </p>
                        </div>
                        <div className="sm:col-span-5">
                          {autoAllocate ? (
                            <div className="erp-type-table-cell text-end font-semibold">
                              {previewAmt ? (
                                <span className="text-[var(--status-success-fg)]">
                                  {t("purchases.willAllocateAmount", {
                                    amount: formatMoneyDisplay(previewAmt, currencyScale, currency),
                                  })}
                                </span>
                              ) : (
                                <span className="text-[var(--text-muted)]">—</span>
                              )}
                            </div>
                          ) : (
                            <div className="flex items-center gap-1.5">
                              <Input
                                aria-label={t("purchases.allocateToInvoiceAriaLabel", {
                                  invoiceNumber: inv.invoiceNumber,
                                })}
                                inputMode="decimal"
                                placeholder="0"
                                value={allocByInvoice[inv.id] ?? ""}
                                onChange={(event) =>
                                  setAllocByInvoice((prev) => ({
                                    ...prev,
                                    [inv.id]: event.target.value,
                                  }))
                                }
                                className="font-sans tabular-nums"
                              />
                              <button
                                type="button"
                                onClick={() => {
                                  setAllocByInvoice((prev) => ({
                                    ...prev,
                                    [inv.id]: inv.outstandingAmount,
                                  }));
                                  if (!totalAmount.trim()) {
                                    setTotalAmount(inv.outstandingAmount);
                                  }
                                }}
                                className="erp-type-label shrink-0 text-[var(--accent-interactive)] hover:underline"
                              >
                                {t("purchases.fillInvoiceButton")}
                              </button>
                            </div>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              )}

              <div className="flex flex-wrap items-center justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
                <Button asChild variant="ghost" size="sm">
                  <Link href={backHref}>{t("common.cancel")}</Link>
                </Button>
                <Button
                  type="submit"
                  size="sm"
                  disabled={submitMutation.isPending || openInvoices.length === 0}
                >
                  {submitMutation.isPending
                    ? t("actions.recording")
                    : t("purchases.recordSupplierPaymentButton")}
                </Button>
              </div>
            </CardContent>
          </Card>
        </form>
      )}
    </div>
  );
}
