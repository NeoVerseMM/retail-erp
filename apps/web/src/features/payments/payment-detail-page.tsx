"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal } from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { Banknote, Printer, Receipt, Wallet } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  StatusBadge,
  TableSkeleton,
} from "@/components/erp-ui";
import { PermissionDeniedAlert } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay } from "@/lib/money";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

const ReceiptPrintDialog = dynamic(
  () => import("@/components/receipt-print-dialog").then((mod) => mod.ReceiptPrintDialog),
  { ssr: false },
);

type PaymentItem = components["schemas"]["PaymentItemDto"];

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

export function PaymentDetailPage({ paymentId }: { readonly paymentId: string }) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { pushToast } = useToast();

  const canReadReceipts = hasPermission("receipts.read");
  const canWritePayment = hasPermission("payments.write");
  const canReversePayment = hasPermission("payments.reverse");
  const canReadInvoices = hasPermission("invoices.read");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/payments");
  const currentSelfUrl = buildReturnTo(`/admin/payments/${paymentId}`, searchParams);

  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const [allocateModalOpen, setAllocateModalOpen] = useState(false);
  const [extraAllocByInvoice, setExtraAllocByInvoice] = useState<Record<string, string>>({});
  const [reverseModalOpen, setReverseModalOpen] = useState(false);
  const [reverseReason, setReverseReason] = useState("");
  const [reverseApprovalOpen, setReverseApprovalOpen] = useState(false);
  const [printReceiptOpen, setPrintReceiptOpen] = useState(false);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const paymentQuery = useQuery({
    queryKey: ["payment-detail", paymentId],
    enabled: canReadReceipts,
    retry: false,
    queryFn: async (): Promise<PaymentItem | null> => {
      const { data, error, response } = await apiClient.GET("/api/v1/payments/{id}", {
        params: { path: { id: paymentId } },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("payments.loadPaymentsError")));
      }
      return data;
    },
  });

  const payment = paymentQuery.data ?? null;

  const allocateInvoicesQuery = useQuery({
    queryKey: ["allocate-target-invoices", payment?.customerId],
    enabled: canReadReceipts && canReadInvoices && allocateModalOpen && Boolean(payment),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices", {
        params: {
          query: {
            page: 1,
            limit: 50,
            sortOrder: "asc",
            customerId: payment!.customerId,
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

  const allocateMutation = useMutation({
    mutationFn: async () => {
      const allocations = Object.entries(extraAllocByInvoice)
        .map(([invoiceId, amount]) => ({ invoiceId, amount: amount.trim() }))
        .filter((entry) => isPositiveAmount(entry.amount));

      if (allocations.length === 0) {
        throw new Error(t("payments.allocateAmountRequiredError"));
      }

      const body = { allocations };
      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/allocate", {
        params: {
          path: { id: paymentId },
          header: {
            "Idempotency-Key": idempotency.getKey("allocate", { id: paymentId, ...body }),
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
      setAllocateModalOpen(false);
      setExtraAllocByInvoice({});
      setFeedbackError(null);
      const message = t("payments.allocatedToast", {
        paymentNumber: updated.paymentNumber,
        amount: formatMoneyDisplay(updated.unallocatedAmount, currencyScale, currency),
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["payment-detail", paymentId] });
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
      const body = { reason: reverseReason.trim() };
      const { data, error } = await apiClient.POST("/api/v1/payments/{id}/reverse", {
        params: {
          path: { id: paymentId },
          header: {
            "Idempotency-Key": idempotency.getKey("reverse", {
              id: paymentId,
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
      setReverseModalOpen(false);
      setReverseReason("");
      setReverseApprovalOpen(false);
      setFeedbackError(null);
      const message = t("payments.reversedToast", {
        paymentNumber: reversed.paymentNumber,
      });
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["payment-detail", paymentId] });
      void queryClient.invalidateQueries({ queryKey: ["payments"] });
      void queryClient.invalidateQueries({ queryKey: ["receipts"] });
      void queryClient.invalidateQueries({ queryKey: ["receipt-detail"] });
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

  if (!canReadReceipts) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.paymentDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.paymentDetails") },
          ]}
        />
        <PermissionDeniedAlert
          permission="receipts.read"
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  if (paymentQuery.isLoading) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.paymentDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.paymentDetails") },
          ]}
        />
        <TableSkeleton rows={5} columns={3} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (paymentQuery.isError) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.paymentDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.paymentDetails") },
          ]}
        />
        <Alert variant="destructive">
          <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{paymentQuery.error.message}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button type="button" size="sm" variant="outline" onClick={() => paymentQuery.refetch()}>
            {t("actions.retry")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  if (!payment) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.notFoundTitle")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.payments"), href: listReturnTo },
            { label: t("detailNav.notFoundTitle") },
          ]}
        />
        <EmptyState
          title={t("detailNav.notFoundTitle")}
          description={t("detailNav.notFoundDescription")}
          secondaryAction={
            <Button asChild size="sm">
              <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
            </Button>
          }
        />
      </div>
    );
  }

  const hasUnallocated = (() => {
    try {
      return compareDecimal(payment.unallocatedAmount, "0") > 0;
    } catch {
      return false;
    }
  })();
  const allocateInvoices = allocateInvoicesQuery.data ?? [];
  const receiptHref = payment.receiptId
    ? appendReturnTo(`/admin/payments/receipts/${payment.receiptId}`, currentSelfUrl)
    : null;

  return (
    <div className="space-y-3" data-testid="payment-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={payment.paymentNumber}
        subtitle={`${payment.customerCode} — ${payment.customerName} · ${payment.branchCode} — ${payment.branchName}`}
        badge={
          <>
            <StatusBadge size="md" status={payment.status} />
            <StatusBadge size="md" status={payment.paymentMethod} />
          </>
        }
        backHref={listReturnTo}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.payments"), href: listReturnTo },
          { label: payment.paymentNumber },
        ]}
        actions={
          <>
            {receiptHref ? (
              <Button asChild size="sm" variant="outline" className="gap-1.5">
                <Link href={receiptHref}>
                  <Receipt className="size-3.5" aria-hidden="true" />
                  <span>{t("common.receipt")}</span>
                </Link>
              </Button>
            ) : null}
            {payment.receiptId ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                onClick={() => setPrintReceiptOpen(true)}
                className="gap-1.5"
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>{t("receipt.printButton")}</span>
              </Button>
            ) : null}
            {payment.status === "POSTED" && hasUnallocated && canWritePayment ? (
              <Button
                type="button"
                size="sm"
                variant="secondary"
                data-testid="payment-detail-allocate-button"
                onClick={() => {
                  setFeedbackError(null);
                  setExtraAllocByInvoice({});
                  setAllocateModalOpen(true);
                }}
              >
                {t("payments.allocateActionButton")}
              </Button>
            ) : null}
            {payment.status === "POSTED" && (canReversePayment || canWritePayment) ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                data-testid="payment-detail-reverse-button"
                onClick={() => {
                  setFeedbackError(null);
                  setReverseReason("");
                  setReverseModalOpen(true);
                }}
              >
                {t("payments.reverseActionButton")}
              </Button>
            ) : null}
          </>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("payments.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {payment.reversalReason ? (
        <div className="erp-type-body rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger-fg)]">
          <span className="font-semibold">{t("payments.reversalReasonLabel")}: </span>
          <span>{payment.reversalReason}</span>
        </div>
      ) : null}

      <MetricStrip
        ariaLabel={t("payments.summaryAria")}
        items={[
          {
            id: "pay-detail-amount",
            label: t("table.amount"),
            value: formatMoneyDisplay(payment.amount, currencyScale, currency),
            detail: formatDisplayDateTime(payment.paidAt, locale),
            tone: payment.status === "POSTED" ? "success" : "neutral",
            icon: <Banknote className="size-4" />,
          },
          {
            id: "pay-detail-unallocated",
            label: t("payments.colUnallocated"),
            value: formatMoneyDisplay(payment.unallocatedAmount, currencyScale, currency),
            detail: t("payments.kpiUnallocatedDetail"),
            tone: hasUnallocated ? "warning" : "neutral",
            icon: <Wallet className="size-4" />,
          },
          {
            id: "pay-detail-alloc-count",
            label: t("receipt.allocatedInvoicesLabel"),
            value: payment.allocations.length,
            detail: payment.receiptNumber ?? undefined,
            tone: "accent",
            icon: <Receipt className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <Card className="lg:col-span-7">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("receipt.allocatedInvoicesLabel")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            {payment.allocations.length === 0 ? (
              <EmptyState title={t("receipt.unallocatedCreditNote")} />
            ) : (
              <ul className="erp-surface-subtle erp-type-body divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                {payment.allocations.map((alloc) => (
                  <li key={alloc.id} className="flex items-center justify-between gap-3 px-3 py-2">
                    <div className="min-w-0 space-y-0.5">
                      <div className="flex flex-wrap items-center gap-1.5">
                        <Link
                          href={appendReturnTo(
                            `/admin/invoices/${alloc.invoiceId}`,
                            currentSelfUrl,
                          )}
                          className="erp-type-body-strong font-mono text-[var(--accent-interactive)] hover:underline"
                        >
                          {alloc.invoiceNumber ?? alloc.invoiceId}
                        </Link>
                        {alloc.reversedAt ? <StatusBadge status="REVERSED" /> : null}
                      </div>
                      <p className="erp-type-caption">
                        {formatDisplayDateTime(alloc.createdAt, locale)}
                      </p>
                    </div>
                    <span className="erp-type-body-strong shrink-0 tabular-nums">
                      {formatMoneyDisplay(alloc.allocatedAmount, currencyScale, currency)}
                    </span>
                  </li>
                ))}
              </ul>
            )}
          </CardContent>
        </Card>

        <Card className="lg:col-span-5">
          <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
            <CardTitle>{t("detailNav.metadata")}</CardTitle>
          </CardHeader>
          <CardContent className="pt-3">
            <DetailSummaryGrid>
              <DetailField label={t("table.paymentNumber")} value={payment.paymentNumber} mono />
              <DetailField
                label={t("table.status")}
                value={<StatusBadge status={payment.status} />}
              />
              <DetailField
                label={t("table.customer")}
                value={
                  <Link
                    href={appendReturnTo(`/admin/customers/${payment.customerId}`, currentSelfUrl)}
                    className="text-[var(--accent-interactive)] hover:underline"
                  >
                    <span className="font-mono">{payment.customerCode}</span> —{" "}
                    {payment.customerName}
                  </Link>
                }
                fullWidth
              />
              <DetailField
                label={t("table.branch")}
                value={`${payment.branchCode} — ${payment.branchName}`}
                fullWidth
              />
              <DetailField
                label={t("table.method")}
                value={<StatusBadge status={payment.paymentMethod} />}
              />
              <DetailField
                label={t("table.date")}
                value={formatDisplayDateTime(payment.paidAt, locale)}
              />
              <DetailField label={t("table.reference")} value={payment.referenceNo ?? "—"} mono />
              <DetailField
                label={t("payments.colReceiptNumber")}
                value={
                  receiptHref && payment.receiptNumber ? (
                    <Link
                      href={receiptHref}
                      className="font-mono text-[var(--accent-interactive)] hover:underline"
                    >
                      {payment.receiptNumber}
                    </Link>
                  ) : (
                    (payment.receiptNumber ?? "—")
                  )
                }
                mono
              />
              {payment.reversedAt ? (
                <DetailField
                  label={t("status.REVERSED")}
                  value={formatDisplayDateTime(payment.reversedAt, locale)}
                  fullWidth
                />
              ) : null}
              {payment.notes ? (
                <DetailField label={t("table.notes")} value={payment.notes} fullWidth />
              ) : null}
              <DetailField
                label={t("detailNav.createdAt")}
                value={formatDisplayDateTime(payment.createdAt, locale)}
              />
              <DetailField
                label={t("detailNav.updatedAt")}
                value={formatDisplayDateTime(payment.updatedAt, locale)}
              />
              <DetailField label={t("detailNav.recordId")} value={payment.id} mono fullWidth />
            </DetailSummaryGrid>
          </CardContent>
        </Card>
      </div>

      {/* Allocate Unallocated Payment Modal */}
      <ModalDialog
        open={allocateModalOpen}
        onClose={() => setAllocateModalOpen(false)}
        testId="payment-allocate-modal"
        title={t("payments.allocateModalTitle", { paymentNumber: payment.paymentNumber })}
        description={t("payments.allocateModalDesc", {
          amount: formatMoneyDisplay(payment.unallocatedAmount, currencyScale, currency),
        })}
      >
        {allocateInvoicesQuery.isLoading ? (
          <div className="space-y-3">
            <TableSkeleton rows={3} columns={2} label={t("actions.loading")} />
            <div className="flex justify-end">
              <Button
                type="button"
                variant="outline"
                onClick={() => setAllocateModalOpen(false)}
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
                onClick={() => setAllocateModalOpen(false)}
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
                onClick={() => setAllocateModalOpen(false)}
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
        open={reverseModalOpen}
        onClose={() => setReverseModalOpen(false)}
        testId="payment-reverse-modal"
        title={t("payments.reverseModalTitle", { paymentNumber: payment.paymentNumber })}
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
              onClick={() => setReverseModalOpen(false)}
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

      <ManagerApprovalModal
        open={reverseApprovalOpen}
        onClose={() => setReverseApprovalOpen(false)}
        action="PAYMENT_REVERSAL"
        branchId={payment.branchId}
        binding={{ paymentId: payment.id }}
        description={t("payments.reverseApprovalDesc", {
          paymentNumber: payment.paymentNumber,
        })}
        defaultReason={reverseReason}
        onApproved={(approval) => {
          reverseMutation.mutate(approval.approvalToken);
        }}
      />

      {printReceiptOpen && payment.receiptId ? (
        <ReceiptPrintDialog
          receiptId={payment.receiptId}
          open={printReceiptOpen}
          onClose={() => setPrintReceiptOpen(false)}
        />
      ) : null}
    </div>
  );
}
