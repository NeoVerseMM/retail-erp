"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal, subtractMoney, sumMoney } from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { Banknote, CheckCircle2, CreditCard, Receipt, Wallet } from "lucide-react";
import { useState, type FormEvent } from "react";
import {
  DetailActionSection,
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  FilterToolbar,
  isInteractiveRowTarget,
  MetricStrip,
  PageHeader,
  RowChevronCell,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { ReceiptPrintDialog } from "@/components/receipt-print-dialog";
import { PermissionDeniedAlert, ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Select } from "@/components/ui/select";
import { SlideOverDrawer } from "@/components/ui/slide-over-drawer";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { previewOldestFirstAllocations } from "@/features/purchases/credit-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { filterActiveBranches } from "@/lib/branch-helpers";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

type PaymentItem = components["schemas"]["PaymentItemDto"];
type PayMethod =
  "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "CREDIT_NOTE" | "LOYALTY" | "OTHER";
type TabMode = "payments" | "receipts";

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

export default function PaymentsPage() {
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, formatBilingualName, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canReadReceipts = hasPermission("receipts.read");
  const canWritePayment = hasPermission("payments.write");
  const canReversePayment = hasPermission("payments.reverse");
  const canReadBranches = hasPermission("branches.read");
  const canReadCustomers = hasPermission("customers.read");
  const canReadInvoices = hasPermission("invoices.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const [activeTab, setActiveTab] = useState<TabMode>("payments");
  const [searchTerm, setSearchTerm] = useState("");

  // Record Payment form
  const [payBranchId, setPayBranchId] = useState("");
  const [payCustomerId, setPayCustomerId] = useState("");
  const [payMethod, setPayMethod] = useState<PayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payReference, setPayReference] = useState("");
  const [payNotes, setPayNotes] = useState("");
  const [autoAllocate, setAutoAllocate] = useState(false);
  const [allocByInvoice, setAllocByInvoice] = useState<Record<string, string>>({});

  // Allocate unallocated payment dialog
  const [allocateTarget, setAllocateTarget] = useState<PaymentItem | null>(null);
  const [extraAllocByInvoice, setExtraAllocByInvoice] = useState<Record<string, string>>({});

  // Reverse confirmation dialog
  const [reverseTarget, setReverseTarget] = useState<PaymentItem | null>(null);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseApprovalOpen, setReverseApprovalOpen] = useState(false);

  // Detail drawers
  const [selectedPaymentId, setSelectedPaymentId] = useState<string | null>(null);
  const [selectedReceiptId, setSelectedReceiptId] = useState<string | null>(null);
  const [idempotency] = useState(() => new PayloadIdempotencyTracker());

  // Printable Receipt dialog
  const [printReceiptId, setPrintReceiptId] = useState<string | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);
  const [feedbackSuccess, setFeedbackSuccess] = useState<string | null>(null);

  const branchesQuery = useQuery({
    queryKey: ["branches-options"],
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

  const allocateInvoicesQuery = useQuery({
    queryKey: ["allocate-target-invoices", allocateTarget?.customerId],
    enabled: canReadReceipts && canReadInvoices && Boolean(allocateTarget),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            customerId: allocateTarget!.customerId,
            unpaidOnly: true,
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadOpenInvoicesError")));
      }
      return data.data;
    },
  });

  const paymentsQuery = useQuery({
    queryKey: ["payments", searchTerm],
    enabled: canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/payments", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadPaymentsError")));
      }
      return data;
    },
  });

  const receiptsQuery = useQuery({
    queryKey: ["receipts", searchTerm],
    enabled: canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/receipts", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "desc",
            ...(searchTerm.trim() ? { search: searchTerm.trim() } : {}),
          },
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadReceiptsError")));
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
        paymentMethod: payMethod,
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

  const allocateMutation = useMutation({
    mutationFn: async () => {
      if (!allocateTarget) {
        throw new Error(t("payments.noPaymentSelectedError"));
      }
      const allocations = Object.entries(extraAllocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => isPositiveAmount(entry.amount));

      if (allocations.length === 0) {
        throw new Error(t("payments.allocateAmountRequiredError"));
      }

      const body = { allocations };
      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/allocate", {
        params: {
          path: { id: allocateTarget.id },
          header: {
            "Idempotency-Key": idempotency.getKey("allocate", { id: allocateTarget.id, ...body }),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.allocateApiError")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("allocate");
      setAllocateTarget(null);
      setExtraAllocByInvoice({});
      setFeedbackError(null);
      const message = t("payments.allocatedToast", {
        paymentNumber: updated.paymentNumber,
        amount: formatMoneyDisplay(updated.unallocatedAmount, currencyScale, currency),
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["customer-open-invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("payments.allocationFailedError"));
    },
  });

  const reverseMutation = useMutation({
    mutationFn: async (approvalToken?: string) => {
      if (!reverseTarget) {
        throw new Error(t("payments.noPaymentSelectedError"));
      }
      const body = { reason: reverseReason.trim() };
      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/reverse", {
        params: {
          path: { id: reverseTarget.id },
          header: {
            "Idempotency-Key": idempotency.getKey("reverse", {
              id: reverseTarget.id,
              approvalToken: approvalToken ?? null,
              ...body,
            }),
            ...(approvalToken ? { "x-approval-token": approvalToken } : {}),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.reverseApiError")));
      }
      return data;
    },
    onSuccess: (reversed) => {
      idempotency.clear("reverse");
      setReverseTarget(null);
      setReverseReason("");
      setReverseApprovalOpen(false);
      setFeedbackError(null);
      const message = t("payments.reversedToast", {
        paymentNumber: reversed.paymentNumber,
      });
      setFeedbackSuccess(message);
      pushToast({ title: message, variant: "info" });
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
      setFeedbackError(err instanceof Error ? err.message : t("payments.reversalFailedError"));
    },
  });

  function handleReverseSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    if (!reverseTarget) {
      return;
    }
    if (!canReversePayment) {
      if (reverseReason.trim().length < 3) {
        setFeedbackError(t("payments.reversalReasonMinError"));
        return;
      }
      setReverseApprovalOpen(true);
      return;
    }
    reverseMutation.mutate(undefined);
  }

  function handleRecordPaymentSubmit(event: FormEvent<HTMLFormElement>): void {
    event.preventDefault();
    setFeedbackError(null);
    setFeedbackSuccess(null);
    if (!effectiveBranchId || !effectiveCustomerId || !payAmount.trim()) {
      setFeedbackError(t("payments.requiredFieldsError"));
      return;
    }
    createPaymentMutation.mutate();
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
  const allocateInvoices = allocateInvoicesQuery.data ?? [];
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
    <div className="space-y-2.5">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={t("pages.payments.title")}
        subtitle={t("pages.payments.subtitle")}
        actions={
          <div
            role="tablist"
            aria-label={t("payments.tabsAria")}
            className="erp-tablist erp-tablist--wrap max-w-full min-w-0 gap-y-1.5"
          >
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "payments"}
              onClick={() => setActiveTab("payments")}
              className="erp-tab"
            >
              <CreditCard className="size-3.5" aria-hidden="true" />
              <span>{t("payments.tendersTitle")}</span>
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={activeTab === "receipts"}
              onClick={() => setActiveTab("receipts")}
              className="erp-tab"
            >
              <Receipt className="size-3.5" aria-hidden="true" />
              <span>{t("payments.tabReceipts")}</span>
            </button>
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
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
        ariaLabel={t("payments.summaryAria")}
        items={[
          {
            id: "pay-collected-total",
            label: t("payments.kpiPostedCollections"),
            value: formatMoneyDisplay(totalCollected, currencyScale, currency),
            detail: t("payments.kpiPostedCollectionsDetail", { count: postedPayments.length }),
            tone: "success",
            icon: <Banknote className="size-4" />,
          },
          {
            id: "pay-unallocated-total",
            label: t("payments.kpiUnallocatedCredit"),
            value: formatMoneyDisplay(totalUnallocated, currencyScale, currency),
            detail: t("payments.kpiUnallocatedDetail"),
            tone: compareDecimal(totalUnallocated, "0") > 0 ? "warning" : "neutral",
            icon: <Wallet className="size-4" />,
          },
          {
            id: "pay-entries-count",
            label: t("payments.kpiPaymentEntries"),
            value: paymentsQuery.data?.meta.totalItems ?? payments.length,
            detail: t("payments.kpiPaymentEntriesDetail"),
            icon: <CheckCircle2 className="size-4" />,
            active: activeTab === "payments",
            onClick: () => setActiveTab("payments"),
          },
          {
            id: "pay-receipts-count",
            label: t("payments.issuedReceiptsTitle"),
            value: receiptsQuery.data?.meta.totalItems ?? receipts.length,
            detail: t("payments.kpiIssuedReceiptsDetail"),
            tone: "accent",
            icon: <Receipt className="size-4" />,
            active: activeTab === "receipts",
            onClick: () => setActiveTab("receipts"),
          },
        ]}
      />

      {activeTab === "payments" ? (
        <div className="grid grid-cols-1 items-start gap-3 xl:grid-cols-12">
          {canWritePayment ? (
            <Card variant="form" className="xl:sticky xl:top-12 xl:col-span-5">
              <CardHeader className="border-b border-[var(--border-subtle)] py-2">
                <CardTitle>{t("payments.collectionDeskTitle")}</CardTitle>
                <CardDescription>{t("payments.collectionDeskDesc")}</CardDescription>
              </CardHeader>
              <CardContent className="pt-2.5">
                <form onSubmit={handleRecordPaymentSubmit} className="space-y-3">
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
                        value={payMethod}
                        onChange={(event) => setPayMethod(event.target.value as PayMethod)}
                        className="min-h-[max(2rem,var(--target-size))]"
                      >
                        <option value="CASH">{localizeStatus("CASH")}</option>
                        <option value="MMQR">{localizeStatus("MMQR")}</option>
                        <option value="KPAY">{localizeStatus("KPAY")}</option>
                        <option value="BANK_TRANSFER">{localizeStatus("BANK_TRANSFER")}</option>
                        <option value="CARD">{localizeStatus("CARD")}</option>
                        <option value="CREDIT_NOTE">{localizeStatus("CREDIT_NOTE")}</option>
                        <option value="LOYALTY">{localizeStatus("LOYALTY")}</option>
                        <option value="OTHER">{localizeStatus("OTHER")}</option>
                      </Select>
                    </div>

                    <div className="space-y-1.5">
                      <Label htmlFor="pay-amount">
                        {t("common.paymentAmountLabel", { currency })}
                      </Label>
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
                          <span className="erp-type-label text-[var(--accent-interactive)] tabular-nums">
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
                      <div className="max-h-56 space-y-2 overflow-y-auto pe-0.5">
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

                  <Button
                    type="submit"
                    className="min-h-[max(2rem,var(--target-size))] w-full"
                    disabled={createPaymentMutation.isPending}
                  >
                    {createPaymentMutation.isPending
                      ? t("actions.recording")
                      : t("payments.recordPaymentButton")}
                  </Button>
                </form>
              </CardContent>
            </Card>
          ) : null}

          <Card variant="worklist" className={canWritePayment ? "xl:col-span-7" : "xl:col-span-12"}>
            <div className="border-b border-[var(--border-subtle)] px-4 pt-3 pb-2">
              <h2 id="payments-table-heading" className="erp-type-section-title">
                {t("payments.ledgerHeading")}
              </h2>
              <p className="erp-type-helper-text text-[var(--text-secondary)]">
                {t("payments.ledgerDesc")}
              </p>
            </div>

            <FilterToolbar
              embedded
              searchValue={searchTerm}
              onSearchChange={setSearchTerm}
              searchInputId="payments-search"
              searchLabel={t("payments.searchPaymentsAria")}
              searchPlaceholder={t("payments.searchPaymentsPlaceholder")}
              summaryText={t("common.paymentsCount", { count: payments.length })}
            />

            <CardContent className="p-0">
              {paymentsQuery.isLoading ? (
                <div className="p-4">
                  <TableSkeleton rows={5} columns={7} label={t("actions.loading")} />
                </div>
              ) : payments.length === 0 ? (
                <div className="p-4">
                  <EmptyState title={t("emptyStates.noRecords")} />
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
                            data-selected={selectedPaymentId === p.id ? "true" : "false"}
                            onClick={(event) => {
                              if (isInteractiveRowTarget(event.target)) return;
                              setSelectedPaymentId(p.id);
                            }}
                          >
                            <td
                              data-label={t("table.paymentNumber")}
                              data-stack-primary
                              className="font-mono font-semibold whitespace-nowrap"
                            >
                              {p.paymentNumber}
                            </td>
                            <td
                              data-label={t("table.customer")}
                              className="min-w-[130px] max-w-[220px]"
                            >
                              <span className="erp-cell-clamp" title={p.customerName}>
                                {p.customerName}
                              </span>
                            </td>
                            <td data-label={t("table.method")} className="whitespace-nowrap">
                              {localizeStatus(p.paymentMethod)}
                            </td>
                            <td
                              data-label={t("table.amount")}
                              className="text-end whitespace-nowrap tabular-nums"
                            >
                              {formatMoneyDisplay(p.amount, currencyScale, currency)}
                            </td>
                            <td
                              data-label={t("payments.colUnallocated")}
                              className={`text-end font-semibold whitespace-nowrap tabular-nums ${
                                hasUnallocated
                                  ? "text-[var(--status-warning-fg)]"
                                  : "text-[var(--text-muted)]"
                              }`}
                            >
                              {formatMoneyDisplay(p.unallocatedAmount, currencyScale, currency)}
                            </td>
                            <td data-label={t("table.status")}>
                              <StatusBadge status={p.status} label={localizeStatus(p.status)} />
                            </td>
                            <RowChevronCell
                              label={`${t("actions.viewDetails")}: ${p.paymentNumber}`}
                              dataLabel={t("actions.viewDetails")}
                              onOpen={() => setSelectedPaymentId(p.id)}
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
      ) : (
        <Card variant="worklist">
          <div className="border-b border-[var(--border-subtle)] px-4 pt-3 pb-2">
            <h2 id="receipts-table-heading" className="erp-type-section-title">
              {t("payments.issuedReceiptsTitle")}
            </h2>
            <p className="erp-type-helper-text text-[var(--text-secondary)]">
              {t("payments.issuedReceiptsDesc")}
            </p>
          </div>

          <FilterToolbar
            embedded
            searchValue={searchTerm}
            onSearchChange={setSearchTerm}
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
                    {receipts.map((rcp) => (
                      <tr
                        key={rcp.id}
                        className="erp-row-clickable"
                        data-selected={selectedReceiptId === rcp.id ? "true" : "false"}
                        onClick={(event) => {
                          if (isInteractiveRowTarget(event.target)) return;
                          setSelectedReceiptId(rcp.id);
                        }}
                      >
                        <td
                          data-label={t("payments.colReceiptNumber")}
                          data-stack-primary
                          className="font-mono font-semibold whitespace-nowrap"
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
                          {localizeStatus(rcp.paymentMethod)}
                        </td>
                        <td
                          data-label={t("table.amount")}
                          className="text-end whitespace-nowrap tabular-nums"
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
                          onOpen={() => setSelectedReceiptId(rcp.id)}
                        />
                      </tr>
                    ))}
                  </tbody>
                </table>
              </ResponsiveTableWrapper>
            )}
          </CardContent>
        </Card>
      )}

      {/* Payment Detail Slide-Over Drawer */}
      {(() => {
        const selectedPayment = selectedPaymentId
          ? (payments.find((item) => item.id === selectedPaymentId) ?? null)
          : null;
        const selectedHasUnallocated = selectedPayment
          ? (() => {
              try {
                return compareDecimal(selectedPayment.unallocatedAmount, "0") > 0;
              } catch {
                return false;
              }
            })()
          : false;
        return (
          <SlideOverDrawer
            open={Boolean(selectedPayment)}
            onClose={() => setSelectedPaymentId(null)}
            title={selectedPayment?.paymentNumber ?? t("common.recordDetails")}
            description={selectedPayment?.customerName}
            testId="payment-detail-drawer"
          >
            {selectedPayment ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge
                    status={selectedPayment.status}
                    label={localizeStatus(selectedPayment.status)}
                  />
                  <span className="erp-type-financial-amount">
                    {formatMoneyDisplay(selectedPayment.amount, currencyScale, currency)}
                  </span>
                </div>

                <DetailSummaryGrid>
                  <DetailField
                    label={t("table.paymentNumber")}
                    value={selectedPayment.paymentNumber}
                    mono
                  />
                  <DetailField label={t("table.customer")} value={selectedPayment.customerName} />
                  <DetailField
                    label={t("table.method")}
                    value={localizeStatus(selectedPayment.paymentMethod)}
                  />
                  <DetailField
                    label={t("payments.colUnallocated")}
                    value={formatMoneyDisplay(
                      selectedPayment.unallocatedAmount,
                      currencyScale,
                      currency,
                    )}
                  />
                  <DetailField
                    label={t("table.date")}
                    value={formatDisplayDateTime(selectedPayment.paidAt, locale)}
                  />
                  <DetailField
                    label={t("table.reference")}
                    value={selectedPayment.referenceNo ?? "—"}
                    mono
                  />
                  {selectedPayment.notes ? (
                    <DetailField label={t("table.notes")} value={selectedPayment.notes} fullWidth />
                  ) : null}
                </DetailSummaryGrid>

                {selectedPayment.receiptId ||
                (selectedPayment.status === "POSTED" && (canReversePayment || canWritePayment)) ? (
                  <DetailActionSection title={t("table.actions")}>
                    {selectedPayment.receiptId ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="outline"
                        onClick={() => setPrintReceiptId(selectedPayment.receiptId ?? null)}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("common.receipt")}
                      </Button>
                    ) : null}
                    {selectedPayment.status === "POSTED" &&
                    selectedHasUnallocated &&
                    canWritePayment ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="secondary"
                        onClick={() => {
                          setAllocateTarget(selectedPayment);
                          setExtraAllocByInvoice({});
                        }}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("payments.allocateActionButton")}
                      </Button>
                    ) : null}
                    {selectedPayment.status === "POSTED" &&
                    (canReversePayment || canWritePayment) ? (
                      <Button
                        type="button"
                        size="sm"
                        variant="destructive"
                        onClick={() => {
                          setReverseTarget(selectedPayment);
                          setReverseReason("");
                        }}
                        className="min-h-[max(1.75rem,var(--target-size))]"
                      >
                        {t("payments.reverseActionButton")}
                      </Button>
                    ) : null}
                  </DetailActionSection>
                ) : null}
              </div>
            ) : null}
          </SlideOverDrawer>
        );
      })()}

      {/* Receipt Detail Slide-Over Drawer */}
      {(() => {
        const selectedReceipt = selectedReceiptId
          ? (receipts.find((item) => item.id === selectedReceiptId) ?? null)
          : null;
        return (
          <SlideOverDrawer
            open={Boolean(selectedReceipt)}
            onClose={() => setSelectedReceiptId(null)}
            title={selectedReceipt?.receiptNumber ?? t("common.recordDetails")}
            description={selectedReceipt?.customerName}
            testId="receipt-detail-drawer"
          >
            {selectedReceipt ? (
              <div className="space-y-3.5">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <StatusBadge status="ACTIVE" label={t("payments.tabReceipts")} />
                  <span className="erp-type-financial-amount">
                    {formatMoneyDisplay(selectedReceipt.amount, currencyScale, currency)}
                  </span>
                </div>

                <DetailSummaryGrid>
                  <DetailField
                    label={t("payments.colReceiptNumber")}
                    value={selectedReceipt.receiptNumber}
                    mono
                  />
                  <DetailField
                    label={t("table.paymentNumber")}
                    value={selectedReceipt.paymentNumber}
                    mono
                  />
                  <DetailField label={t("table.customer")} value={selectedReceipt.customerName} />
                  <DetailField
                    label={t("table.method")}
                    value={localizeStatus(selectedReceipt.paymentMethod)}
                  />
                  <DetailField
                    label={t("table.issuedAt")}
                    value={formatDisplayDateTime(selectedReceipt.issuedAt, locale)}
                    fullWidth
                  />
                </DetailSummaryGrid>

                <DetailActionSection title={t("table.actions")}>
                  <Button
                    type="button"
                    size="sm"
                    variant="default"
                    onClick={() => setPrintReceiptId(selectedReceipt.id)}
                    className="min-h-[max(1.75rem,var(--target-size))]"
                  >
                    {t("payments.printViewButton")}
                  </Button>
                </DetailActionSection>
              </div>
            ) : null}
          </SlideOverDrawer>
        );
      })()}

      {/* Allocate Unallocated Payment Modal */}
      <ModalDialog
        open={Boolean(allocateTarget)}
        onClose={() => setAllocateTarget(null)}
        title={t("payments.allocateModalTitle", {
          paymentNumber: allocateTarget?.paymentNumber ?? "",
        })}
        description={
          allocateTarget
            ? t("payments.allocateModalDesc", {
                amount: formatMoneyDisplay(
                  allocateTarget.unallocatedAmount,
                  currencyScale,
                  currency,
                ),
              })
            : undefined
        }
      >
        {allocateInvoicesQuery.isLoading ? (
          <div className="space-y-3">
            <TableSkeleton rows={3} columns={2} label={t("actions.loading")} />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllocateTarget(null)}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : allocateInvoices.length === 0 ? (
          <div className="space-y-3">
            <EmptyState title={t("payments.noOpenInvoicesForCustomer")} />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllocateTarget(null)}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : (
          <form
            className="space-y-4"
            onSubmit={(event) => {
              event.preventDefault();
              allocateMutation.mutate();
            }}
          >
            {feedbackError ? (
              <Alert variant="destructive">
                <AlertTitle>{t("payments.allocationFailedTitle")}</AlertTitle>
                <AlertDescription>{feedbackError}</AlertDescription>
              </Alert>
            ) : null}
            <div className="space-y-2">
              {allocateInvoices.map((inv) => (
                <div
                  key={inv.id}
                  className="erp-surface-subtle erp-type-body grid items-center gap-2 rounded-[var(--radius-md)] p-2.5 sm:grid-cols-3"
                >
                  <div className="sm:col-span-2">
                    <span className="font-mono font-semibold text-[var(--text-primary)]">
                      {inv.invoiceNumber ?? inv.id}
                    </span>{" "}
                    {t("payments.openInlineParen", {
                      amount: formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency),
                    })}
                  </div>
                  <Input
                    aria-label={t("payments.applyAmountAria", {
                      invoice: inv.invoiceNumber ?? inv.id,
                    })}
                    inputMode="decimal"
                    placeholder="0"
                    value={extraAllocByInvoice[inv.id] ?? ""}
                    onChange={(event) =>
                      setExtraAllocByInvoice((prev) => ({
                        ...prev,
                        [inv.id]: event.target.value,
                      }))
                    }
                    className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                  />
                </div>
              ))}
            </div>
            <div className="flex justify-end gap-2">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllocateTarget(null)}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {t("common.cancel")}
              </Button>
              <Button
                type="submit"
                disabled={allocateMutation.isPending}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {allocateMutation.isPending
                  ? t("payments.allocating")
                  : t("payments.applyAllocationButton")}
              </Button>
            </div>
          </form>
        )}
      </ModalDialog>

      {/* Reverse Payment Modal */}
      <ModalDialog
        open={Boolean(reverseTarget)}
        onClose={() => setReverseTarget(null)}
        title={t("payments.reverseModalTitle", {
          paymentNumber: reverseTarget?.paymentNumber ?? "",
        })}
        description={
          canReversePayment
            ? t("payments.reverseModalDescAdmin")
            : t("payments.reverseModalDescApproval")
        }
      >
        <form className="space-y-4" onSubmit={handleReverseSubmit}>
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("payments.reversalFailedTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="reverse-payment-reason">{t("payments.reversalReasonLabel")}</Label>
            <Input
              id="reverse-payment-reason"
              placeholder={t("payments.reversalReasonPlaceholder")}
              value={reverseReason}
              onChange={(event) => setReverseReason(event.target.value)}
              className="min-h-[max(2rem,var(--target-size))]"
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReverseTarget(null)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={reverseMutation.isPending}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {reverseMutation.isPending
                ? t("payments.reversing")
                : canReversePayment
                  ? t("payments.confirmReverseButton")
                  : t("payments.authorizeReverseButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {reverseTarget ? (
        <ManagerApprovalModal
          open={reverseApprovalOpen}
          onClose={() => setReverseApprovalOpen(false)}
          action="PAYMENT_REVERSAL"
          branchId={reverseTarget.branchId}
          binding={{ paymentId: reverseTarget.id }}
          description={t("payments.reverseApprovalDesc", {
            paymentNumber: reverseTarget.paymentNumber,
          })}
          defaultReason={reverseReason}
          onApproved={(approval) => {
            reverseMutation.mutate(approval.approvalToken);
          }}
        />
      ) : null}

      <ReceiptPrintDialog
        receiptId={printReceiptId}
        open={Boolean(printReceiptId)}
        onClose={() => setPrintReceiptId(null)}
      />
    </div>
  );
}
