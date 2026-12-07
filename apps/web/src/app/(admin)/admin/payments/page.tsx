"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal, subtractMoney, sumMoney } from "@retail-erp/shared-utils";
import { Plus } from "lucide-react";
import dynamic from "next/dynamic";
import { useRouter, useSearchParams } from "next/navigation";
import { Suspense, useEffect, useState, type FormEvent } from "react";
import {
  ContextRail,
  EmptyState,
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
import { Card, CardContent } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { previewOldestFirstAllocations } from "@/features/purchases/credit-helpers";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage, toApiClientError } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo } from "@/lib/navigation-context";
import { queryKeys } from "@/lib/query-keys";
import { useDebouncedValue } from "@/lib/use-debounced-value";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

const ReceiptPrintDialog = dynamic(
  () => import("@/components/receipt-print-dialog").then((mod) => mod.ReceiptPrintDialog),
  { ssr: false },
);

type PayMethod =
  "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";
type TabMode = "payments" | "receipts";
type PaymentStatusFilter = "" | "POSTED" | "REVERSED";

function parseTabMode(raw: string | null): TabMode {
  return raw === "receipts" ? "receipts" : "payments";
}

function parsePaymentStatus(raw: string | null): PaymentStatusFilter {
  if (raw === "POSTED" || raw === "REVERSED") {
    return raw;
  }
  return "";
}

function isPositiveAmount(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  try {
    return compareDecimal(trimmed, "0") > 0;
  } catch {
    return false;
  }
}

function PaymentsLoadingFallback() {
  const { t } = useI18n();
  return <TableSkeleton rows={6} columns={7} label={t("actions.loading")} />;
}

export default function PaymentsPage() {
  return (
    <Suspense fallback={<PaymentsLoadingFallback />}>
      <PaymentsPageContent />
    </Suspense>
  );
}

function PaymentsPageContent() {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReadReceipts = hasPermission("receipts.read");
  const canWritePayment = hasPermission("payments.write");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadInvoices = hasPermission("invoices.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const { filterMethods: filterPaymentMethods, getMethodLabel } = useTenantPaymentMethods();
  const availablePayMethods = filterPaymentMethods([
    "CASH",
    "MMQR",
    "KPAY",
    "BANK_TRANSFER",
    "CARD",
    "CREDIT_NOTE",
    "LOYALTY",
    "OTHER",
  ] as const);

  const activeTab = parseTabMode(searchParams.get("tab"));
  const statusFilter = parsePaymentStatus(searchParams.get("status"));
  const urlSearch = searchParams.get("search") ?? "";

  const [searchOverride, setSearchOverride] = useState<{
    readonly param: string;
    readonly value: string;
  } | null>(null);
  const searchTerm =
    searchOverride && searchOverride.param === urlSearch ? searchOverride.value : urlSearch;
  const debouncedSearchTerm = useDebouncedValue(searchTerm, 250);

  function buildUrlParams(overrides: {
    readonly tab?: TabMode;
    readonly search?: string;
    readonly status?: PaymentStatusFilter;
  }): URLSearchParams {
    const nextTab = overrides.tab !== undefined ? overrides.tab : activeTab;
    const nextSearch = overrides.search !== undefined ? overrides.search : debouncedSearchTerm;
    const nextStatus = overrides.status !== undefined ? overrides.status : statusFilter;

    const params = new URLSearchParams();
    if (nextTab === "receipts") {
      params.set("tab", "receipts");
    }
    if (nextSearch.trim()) {
      params.set("search", nextSearch.trim());
    }
    if (nextTab === "payments" && nextStatus) {
      params.set("status", nextStatus);
    }
    return params;
  }

  function syncUrl(overrides: {
    readonly tab?: TabMode;
    readonly search?: string;
    readonly status?: PaymentStatusFilter;
  }): void {
    const next = buildReturnTo("/admin/payments", buildUrlParams(overrides));
    router.replace(next, { scroll: false });
  }

  useEffect(() => {
    if (debouncedSearchTerm === urlSearch) {
      return;
    }
    const params = new URLSearchParams();
    if (activeTab === "receipts") {
      params.set("tab", "receipts");
    }
    if (debouncedSearchTerm.trim()) {
      params.set("search", debouncedSearchTerm.trim());
    }
    if (activeTab === "payments" && statusFilter) {
      params.set("status", statusFilter);
    }
    router.replace(buildReturnTo("/admin/payments", params), { scroll: false });
  }, [activeTab, debouncedSearchTerm, router, statusFilter, urlSearch]);

  const currentReturnTo = buildReturnTo("/admin/payments", buildUrlParams({}));

  // Record Payment modal + form state
  const [recordModalOpen, setRecordModalOpen] = useState(false);
  const [payBranchId, setPayBranchId] = useState("");
  const [payCustomerId, setPayCustomerId] = useState("");
  const [payMethod, setPayMethod] = useState<PayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(false);
  const [allocByInvoice, setAllocByInvoice] = useState<Record<string, string>>({});

  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const paymentSubmitLock = useSubmitLock();

  // Printable Receipt dialog (auto-opens after recording a payment)
  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: queryKeys.branches.options(session?.tenant?.id),
    enabled: canReadReceipts && canReadBranches,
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
    queryKey: ["customers-payment-options"],
    enabled: canReadReceipts && canReadCustomers,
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

  const branches = filterActiveBranches(branchesQuery.data);
  const showBranchSelector = branches.length > 1;
  const customers = customersQuery.data ?? [];
  const effectiveBranchId =
    payBranchId ||
    session?.branchId ||
    branches.find((b) => b.isDefault)?.id ||
    branches[0]?.id ||
    "";
  const effectiveCustomerId =
    payCustomerId || customers.find((c) => !c.isWalkIn)?.id || customers[0]?.id || "";
  const selectedCustomer = customers.find((c) => c.id === effectiveCustomerId);

  const loyaltyAccountQuery = useQuery({
    queryKey: ["loyalty-account", effectiveCustomerId],
    enabled:
      canReadReceipts &&
      canReadCustomers &&
      Boolean(effectiveCustomerId) &&
      !selectedCustomer?.isWalkIn,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/loyalty/accounts/{customerId}", {
        params: { path: { customerId: effectiveCustomerId }, query: { page: 1, limit: 5 } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const openInvoicesQuery = useQuery({
    queryKey: ["customer-open-invoices", effectiveCustomerId],
    enabled: canReadReceipts && canReadInvoices && canWritePayment && Boolean(effectiveCustomerId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            customerId: effectiveCustomerId,
            unpaidOnly: true,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadCustomerOpenInvoicesError")));
      }
      return data.data;
    },
  });

  const paymentsQuery = useQuery({
    queryKey: ["payments", debouncedSearchTerm, statusFilter],
    enabled: canReadReceipts && activeTab === "payments",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/payments", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(debouncedSearchTerm.trim() ? { search: debouncedSearchTerm.trim() } : {}),
            ...(statusFilter ? { status: statusFilter } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("payments.loadPaymentsError"), response.status);
      }
      return data;
    },
  });

  const receiptsQuery = useQuery({
    queryKey: ["receipts", debouncedSearchTerm],
    enabled: canReadReceipts && activeTab === "receipts",
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/receipts", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(debouncedSearchTerm.trim() ? { search: debouncedSearchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw toApiClientError(error, t("payments.loadReceiptsError"), response.status);
      }
      return data;
    },
  });

  const createPaymentMutation = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(allocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => isPositiveAmount(entry.amount));

      const body = {
        branchId: effectiveBranchId,
        customerId: effectiveCustomerId,
        paymentMethod: availablePayMethods.includes(payMethod) ? payMethod : "CASH",
        amount: payAmount.trim(),
        referenceNo: payReference.trim() || null,
        notes: payNotes.trim() || null,
        autoAllocate,
        ...(!autoAllocate && allocations.length > 0 ? { allocations } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/payments", {
        params: { header: { "Idempotency-Key": idempotency.getKey("create-payment", body) } },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.recordPaymentApiError")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("create-payment");
      setPayAmount("");
      setPayReference("");
      setPayNotes("");
      setAutoAllocate(false);
      setAllocByInvoice({});
      setFeedbackError(null);
      setRecordModalOpen(false);
      const message = t("payments.recordedPaymentToast", {
        paymentNumber: created.paymentNumber,
        receiptNumber: created.receiptNumber ?? t("payments.receiptIssuedFallback"),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      if (created.receiptId) {
        setPrintReceiptId(created.receiptId);
      }
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-open-invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-statement"] });
      void queryClient.invalidateQueries({ queryKey: ["loyalty-account"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    },
    onError: (err) => {
      setFeedbackSuccess(null);
      setFeedbackError(err instanceof Error ? err.message : t("errors.recordPayment"));
    },
  });

  function handleRecordPaymentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveCustomerId || !payAmount.trim()) {
      setFeedbackError(t("payments.requiredFieldsError"));
      return;
    }
    triggerLockedMutation(paymentSubmitLock, createPaymentMutation.isPending, (release) => {
      createPaymentMutation.mutate(undefined, { onSettled: release });
    });
  }

  if (!canReadReceipts) {
    return (
      <div className="space-y-2.5">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("pages.payments.title")}
          subtitle={t("pages.payments.subtitle")}
        />
        <PermissionDeniedAlert permission="receipts.read" />
      </div>
    );
  }

  const openInvoices = openInvoicesQuery.data ?? [];
  const payments = paymentsQuery.data?.data ?? [];
  const receipts = receiptsQuery.data?.data ?? [];

  const postedPayments = payments.filter((p) => p.status === "POSTED");
  const totalCollected = sumMoney(
    postedPayments.map((p) => p.amount),
    currencyScale,
  );
  const totalUnallocated = sumMoney(
    postedPayments.map((p) => p.unallocatedAmount),
    currencyScale,
  );
  const allocatedDraftTotal = sumMoney(
    Object.values(allocByInvoice).filter((val) => isPositiveAmount(val)),
    currencyScale,
  );
  const autoAllocatePreview = autoAllocate
    ? previewOldestFirstAllocations(
        payAmount,
        openInvoices.map((inv) => ({
          id: inv.id,
          invoiceNumber: inv.invoiceNumber ?? null,
          dueDate: inv.dueAt ?? null,
          issuedAt: inv.issuedAt,
          outstandingAmount: inv.outstandingAmount,
        })),
        currencyScale,
      )
    : null;

  const remainingUnallocatedDraft = isPositiveAmount(payAmount)
    ? autoAllocatePreview
      ? autoAllocatePreview.unallocatedAmount
      : (() => {
          try {
            return subtractMoney(payAmount.trim(), allocatedDraftTotal, currencyScale);
          } catch {
            return null;
          }
        })()
    : null;

  const autoAllocatePreviewByInvoice: Record<string, string> = {};
  if (autoAllocatePreview) {
    for (const item of autoAllocatePreview.allocations) {
      autoAllocatePreviewByInvoice[item.id] = item.amount;
    }
  }

  return (
    <div className="space-y-3">
      <PageHeader
        compact
        title={t("pages.payments.title")}
        actions={
          canWritePayment ? (
            <Button
              type="button"
              size="sm"
              data-testid="payments-record-payment-button"
              onClick={() => {
                setFeedbackError(null);
                setRecordModalOpen(true);
              }}
              className="gap-1.5"
            >
              <Plus className="size-4" aria-hidden="true" />
              <span>{t("payments.recordPaymentButton")}</span>
            </Button>
          ) : undefined
        }
      />

      {feedbackError && !recordModalOpen ? (
        <Alert variant="destructive">
          <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {feedbackSuccess ? (
        <Alert variant="success">
          <AlertTitle>{t("common.success")}</AlertTitle>
          <AlertDescription>{feedbackSuccess}</AlertDescription>
        </Alert>
      ) : null}

      <ContextRail
        ariaLabel={t("payments.summaryAria")}
        items={[
          {
            id: "pay-collected-total",
            label: t("payments.kpiPostedCollections"),
            value: formatMoneyDisplay(totalCollected, currencyScale, currency),
            hint: `(${postedPayments.length})`,
          },
          {
            id: "pay-unallocated-total",
            label: t("payments.kpiUnallocatedCredit"),
            value: formatMoneyDisplay(totalUnallocated, currencyScale, currency),
            tone: compareDecimal(totalUnallocated, "0") > 0 ? "warning" : "neutral",
          },
        ]}
      />

      <Card variant="worklist">
        <WorklistTabs<TabMode>
          ariaLabel={t("payments.tabsAria")}
          activeId={activeTab}
          onChange={(nextTab) => syncUrl({ tab: nextTab })}
          tabs={[
            {
              id: "payments",
              label: t("payments.tendersTitle"),
              count: paymentsQuery.data?.meta.totalItems ?? payments.length,
              testId: "payments-tab-payments",
            },
            {
              id: "receipts",
              label: t("payments.tabReceipts"),
              count: receiptsQuery.data?.meta.totalItems ?? receipts.length,
              testId: "payments-tab-receipts",
            },
          ]}
        />

        {activeTab === "payments" ? (
          <>
            <h2 id="payments-table-heading" className="sr-only">
              {t("payments.ledgerHeading")}
            </h2>

            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={(val) => {
                setSearchOverride({ param: urlSearch, value: val });
              }}
              searchInputId="payments-search"
              searchLabel={t("payments.searchPaymentsAria")}
              searchPlaceholder={t("payments.searchPaymentsPlaceholder")}
              summaryText={t("common.paymentsCount", { count: payments.length })}
              filters={
                <div className="flex flex-wrap items-center gap-1">
                  {(
                    [
                      { value: "", label: t("filters.allStatuses") },
                      { value: "POSTED", label: localizeStatus("POSTED") },
                      { value: "REVERSED", label: localizeStatus("REVERSED") },
                    ] as const
                  ).map((opt) => (
                    <button
                      key={opt.value || "ALL"}
                      type="button"
                      aria-pressed={statusFilter === opt.value}
                      onClick={() => syncUrl({ status: opt.value })}
                      className="erp-chip"
                    >
                      {opt.label}
                    </button>
                  ))}
                </div>
              }
            />

            <CardContent className="p-0">
              {paymentsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
                </div>
              ) : paymentsQuery.isError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={paymentsQuery.error}
                    title={t("payments.loadPaymentsError")}
                    fallbackMessage={t("payments.loadPaymentsError")}
                    isRetrying={paymentsQuery.isFetching}
                    onRetry={() => paymentsQuery.refetch()}
                    testId="payments-query-error"
                  />
                </div>
              ) : payments.length === 0 ? (
                <div className="p-4">
                  <EmptyState
                    title={t("emptyStates.noRecords")}
                    actionLabel={canWritePayment ? t("payments.recordPaymentButton") : undefined}
                    onAction={canWritePayment ? () => setRecordModalOpen(true) : undefined}
                  />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="payments-table-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("table.paymentNumber")}</th>
                        <th className="min-w-[130px]">{t("table.customer")}</th>
                        <th>{t("table.method")}</th>
                        <th className="text-end">{t("table.amount")}</th>
                        <th className="text-end">{t("payments.colUnallocated")}</th>
                        <th>{t("table.status")}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t("actions.viewDetails")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {payments.map((p) => {
                        const detailHref = appendReturnTo(
                          `/admin/payments/${p.id}`,
                          currentReturnTo,
                        );
                        const hasUnallocated = (() => {
                          try {
                            return compareDecimal(p.unallocatedAmount, "0") > 0;
                          } catch {
                            return false;
                          }
                        })();
                        return (
                          <tr
                            key={p.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              router.push(detailHref);
                            }}
                          >
                            <td
                              data-label={t("table.paymentNumber")}
                              data-stack-primary
                              className="font-mono font-medium whitespace-nowrap text-[var(--accent-interactive)]"
                            >
                              {p.paymentNumber}
                            </td>
                            <td
                              data-label={t("table.customer")}
                              className="min-w-[130px] max-w-[220px]"
                            >
                              <span
                                className={`erp-type-body-strong erp-cell-clamp ${
                                  myanmarScriptClassName(p.customerName) ?? ""
                                }`.trim()}
                                title={p.customerName}
                              >
                                {p.customerName}
                              </span>
                            </td>
                            <td data-label={t("table.method")} className="whitespace-nowrap">
                              <StatusBadge status={p.paymentMethod} />
                            </td>
                            <td
                              data-label={t("table.amount")}
                              className="erp-type-body-strong text-end whitespace-nowrap tabular-nums"
                            >
                              {formatMoneyDisplay(p.amount, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("payments.colUnallocated")}
                              className={`text-end whitespace-nowrap tabular-nums ${
                                hasUnallocated
                                  ? "font-semibold text-[var(--status-warning-fg)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {hasUnallocated
                                ? formatMoneyDisplay(p.unallocatedAmount, currencyScale, currency)
                                : "—"}
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={p.status} />
                            </td>
                            <RowChevronCell
                              label={`${t("actions.viewDetails")}: ${p.paymentNumber}`}
                              dataLabel={t("actions.viewDetails")}
                              href={detailHref}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </>
        ) : (
          <>
            <h2 id="receipts-table-heading" className="sr-only">
              {t("payments.issuedReceiptsTitle")}
            </h2>

            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={(val) => {
                setSearchOverride({ param: urlSearch, value: val });
              }}
              searchInputId="receipts-search"
              searchLabel={t("payments.searchReceiptsAria")}
              searchPlaceholder={t("payments.searchReceiptsPlaceholder")}
              summaryText={t("common.receiptsCount", { count: receipts.length })}
            />

            <CardContent className="p-0">
              {receiptsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
                </div>
              ) : receiptsQuery.isError ? (
                <div className="p-4">
                  <QueryErrorState
                    error={receiptsQuery.error}
                    title={t("payments.loadReceiptsError")}
                    fallbackMessage={t("payments.loadReceiptsError")}
                    isRetrying={receiptsQuery.isFetching}
                    onRetry={() => receiptsQuery.refetch()}
                    testId="receipts-query-error"
                  />
                </div>
              ) : receipts.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t("emptyStates.noRecords")} />
                </div>
              ) : (
                <ResponsiveTableWrapper
                  headingId="receipts-table-heading"
                  mode="stack"
                  flush
                  stickyHeader
                >
                  <table className="responsive-table">
                    <thead>
                      <tr>
                        <th>{t("payments.colReceiptNumber")}</th>
                        <th>{t("table.paymentNumber")}</th>
                        <th className="min-w-[130px]">{t("table.customer")}</th>
                        <th>{t("table.method")}</th>
                        <th className="text-end">{t("table.amount")}</th>
                        <th>{t("table.issuedAt")}</th>
                        <th className="w-8 text-end">
                          <span className="sr-only">{t("actions.viewDetails")}</span>
                        </th>
                      </tr>
                    </thead>
                    <tbody>
                      {receipts.map((rcp) => {
                        const detailHref = appendReturnTo(
                          `/admin/payments/receipts/${rcp.id}`,
                          currentReturnTo,
                        );
                        return (
                          <tr
                            key={rcp.id}
                            className="erp-row-clickable"
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              router.push(detailHref);
                            }}
                          >
                            <td
                              data-label={t("payments.colReceiptNumber")}
                              data-stack-primary
                              className="font-mono font-semibold whitespace-nowrap text-[var(--accent-interactive)]"
                            >
                              {rcp.receiptNumber}
                            </td>
                            <td
                              data-label={t("table.paymentNumber")}
                              className="font-mono whitespace-nowrap"
                            >
                              {rcp.paymentNumber}
                            </td>
                            <td
                              data-label={t("table.customer")}
                              className="min-w-[130px] max-w-[220px]"
                            >
                              <span className="erp-cell-clamp" title={rcp.customerName}>
                                {rcp.customerName}
                              </span>
                            </td>
                            <td data-label={t("table.method")} className="whitespace-nowrap">
                              <StatusBadge status={rcp.paymentMethod} />
                            </td>
                            <td
                              data-label={t("table.amount")}
                              className="text-end font-medium whitespace-nowrap tabular-nums"
                            >
                              {formatMoneyDisplay(rcp.amount, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("table.issuedAt")}
                              className="whitespace-nowrap text-[var(--text-secondary)]"
                            >
                              {formatDisplayDateTime(rcp.issuedAt, locale)}
                            </td>
                            <RowChevronCell
                              label={`${t("actions.viewDetails")}: ${rcp.receiptNumber}`}
                              dataLabel={t("actions.viewDetails")}
                              href={detailHref}
                            />
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </ResponsiveTableWrapper>
              )}
            </CardContent>
          </>
        )}
      </Card>

      {canWritePayment ? (
        <ModalDialog
          open={recordModalOpen}
          onClose={() => setRecordModalOpen(false)}
          title={t("payments.collectionDeskTitle")}
          description={t("payments.collectionDeskDesc")}
          maxWidthClassName="max-w-xl"
          testId="record-payment-modal"
        >
          <form onSubmit={handleRecordPaymentSubmit} className="space-y-3">
            {feedbackError ? (
              <Alert variant="destructive">
                <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}

            <div className="grid gap-3 sm:grid-cols-2">
              <div className="min-w-0 space-y-1.5 sm:col-span-2">
                <Label htmlFor="pay-customer">{t("payments.paymentCustomerLabel")}</Label>
                <Select
                  id="pay-customer"
                  value={effectiveCustomerId}
                  onChange={(event) => {
                    setPayCustomerId(event.target.value);
                    setAllocByInvoice({});
                  }}
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  {customers.map((c) => (
                    <option key={c.id} value={c.id}>
                      {c.code} — {formatBilingualName(c.name, c.nameSecondary).combined}
                    </option>
                  ))}
                </Select>
                {selectedCustomer && !selectedCustomer.isWalkIn ? (
                  <p className="erp-type-helper-text">
                    {loyaltyAccountQuery.data?.programActive
                      ? t("payments.loyaltyBalanceHint", {
                          points: loyaltyAccountQuery.data.currentBalance,
                        })
                      : t("payments.standardSettlementHint")}
                  </p>
                ) : null}
              </div>

              {showBranchSelector ? (
                <div className="min-w-0 space-y-1.5">
                  <Label htmlFor="pay-branch">{t("table.branch")}</Label>
                  <Select
                    id="pay-branch"
                    value={effectiveBranchId}
                    onChange={(event) => setPayBranchId(event.target.value)}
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

              <div className="min-w-0 space-y-1.5">
                <Label htmlFor="pay-method">{t("payments.paymentMethodLabel")}</Label>
                <Select
                  id="pay-method"
                  value={availablePayMethods.includes(payMethod) ? payMethod : "CASH"}
                  onChange={(event) => setPayMethod(event.target.value as PayMethod)}
                  className="min-h-[max(2rem,var(--target-size))]"
                >
                  {availablePayMethods.map((method) => (
                    <option key={method} value={method}>
                      {getMethodLabel(method)}
                    </option>
                  ))}
                </Select>
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-amount">{t("common.paymentAmountLabel", { currency })}</Label>
                <Input
                  id="pay-amount"
                  inputMode="decimal"
                  placeholder={t("common.amountExamplePlaceholder")}
                  value={payAmount}
                  onChange={(event) => setPayAmount(event.target.value)}
                  className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                  required
                />
              </div>

              <div className="space-y-1.5">
                <Label htmlFor="pay-ref">{t("common.referenceNoOptional")}</Label>
                <Input
                  id="pay-ref"
                  placeholder={t("payments.referenceNoPlaceholder")}
                  value={payReference}
                  onChange={(event) => setPayReference(event.target.value)}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
              </div>

              <div className="space-y-1.5 sm:col-span-2">
                <Label htmlFor="pay-notes">{t("payments.paymentNotesLabel")}</Label>
                <Input
                  id="pay-notes"
                  placeholder={t("payments.paymentNotesPlaceholder")}
                  value={payNotes}
                  onChange={(event) => setPayNotes(event.target.value)}
                  className="min-h-[max(2rem,var(--target-size))]"
                />
              </div>
            </div>

            {openInvoices.length > 0 ? (
              <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <p className="erp-type-label text-[var(--text-secondary)]">
                    {t("payments.openInvoicesHeading", { count: openInvoices.length })}
                  </p>
                  {remainingUnallocatedDraft !== null ? (
                    <span className="erp-type-label text-[var(--text-secondary)] tabular-nums">
                      {t("payments.unallocatedInline", {
                        amount: formatMoneyDisplay(
                          remainingUnallocatedDraft,
                          currencyScale,
                          currency,
                        ),
                      })}
                    </span>
                  ) : null}
                </div>
                <label className="erp-type-body-strong flex cursor-pointer items-center gap-2 font-medium">
                  <Checkbox
                    checked={autoAllocate}
                    onChange={(event) => setAutoAllocate(event.target.checked)}
                  />
                  <span>{t("common.autoAllocateLabel")}</span>
                </label>
                <div className="max-h-52 space-y-2 overflow-y-auto pe-0.5">
                  {openInvoices.map((inv) => (
                    <div
                      key={inv.id}
                      className="erp-type-body grid items-center gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-2 sm:grid-cols-12"
                    >
                      <div className="min-w-0 sm:col-span-7">
                        <div className="flex items-center justify-between gap-1.5">
                          <span className="font-mono font-semibold text-[var(--text-primary)]">
                            {inv.invoiceNumber ?? inv.id}
                          </span>
                          {!autoAllocate ? (
                            <button
                              type="button"
                              onClick={() => {
                                setAllocByInvoice((prev) => ({
                                  ...prev,
                                  [inv.id]: inv.outstandingAmount,
                                }));
                                if (!payAmount.trim()) {
                                  setPayAmount(inv.outstandingAmount);
                                }
                              }}
                              className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                            >
                              {t("payments.fillOpenButton")}
                            </button>
                          ) : null}
                        </div>
                        <p className="erp-type-caption">
                          {t("payments.openAmountInline", {
                            amount: formatMoneyDisplay(
                              inv.outstandingAmount,
                              currencyScale,
                              currency,
                            ),
                          })}
                          {inv.dueAt
                            ? t("payments.dueInline", {
                                date: formatDisplayDate(inv.dueAt, locale),
                              })
                            : ""}
                        </p>
                      </div>
                      {autoAllocate ? (
                        <div className="erp-type-table-cell text-end font-semibold sm:col-span-5">
                          {autoAllocatePreviewByInvoice[inv.id] ? (
                            <span className="text-[var(--status-success-fg)]">
                              {t("payments.autoPrefix", {
                                amount: formatMoneyDisplay(
                                  autoAllocatePreviewByInvoice[inv.id]!,
                                  currencyScale,
                                  currency,
                                ),
                              })}
                            </span>
                          ) : (
                            <span className="text-[var(--text-muted)]">—</span>
                          )}
                        </div>
                      ) : (
                        <Input
                          aria-label={t("payments.allocateToAria", {
                            invoice: inv.invoiceNumber ?? inv.id,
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
                          className="min-h-[max(2rem,var(--target-size))] tabular-nums sm:col-span-5"
                        />
                      )}
                    </div>
                  ))}
                </div>
              </div>
            ) : null}

            <div className="flex justify-end gap-2 border-t border-[var(--border-subtle)] pt-3">
              <Button
                type="button"
                variant="outline"
                size="sm"
                onClick={() => setRecordModalOpen(false)}
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                size="sm"
                data-testid="payments-modal-submit-button"
                disabled={createPaymentMutation.isPending}
              >
                {createPaymentMutation.isPending
                  ? t("actions.recording")
                  : t("payments.recordPaymentButton")}
              </Button>
            </div>
          </form>
        </ModalDialog>
      ) : null}

      {printReceiptId ? (
        <ReceiptPrintDialog
          receiptId={printReceiptId}
          open={Boolean(printReceiptId)}
          onClose={() => setPrintReceiptId(null)}
        />
      ) : null}
    </div>
  );
}
