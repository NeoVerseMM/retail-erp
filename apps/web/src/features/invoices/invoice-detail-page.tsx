"use client";

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { compareDecimal, subtractMoney, sumMoney } from "@retail-erp/shared-utils";
import type { components } from "@retail-erp/api-client";
import { CheckCircle2, ChevronRight, FileText, Printer, Receipt } from "lucide-react";
import dynamic from "next/dynamic";
import Link from "next/link";
import { useRouter, useSearchParams } from "next/navigation";
import { useState, type FormEvent } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  EmptyState,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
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
import { Select } from "@/components/ui/select";
import { computeSalesReturnItemsHashBrowser } from "@/features/cash/cash-helpers";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import { DEFAULT_MONEY_DISPLAY_SCALE, formatMoneyDisplay, isValidQuantityInput } from "@/lib/money";
import { appendReturnTo, buildReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";

const InvoicePrintDialog = dynamic(
  () => import("@/components/invoice-print-dialog").then((mod) => mod.InvoicePrintDialog),
  { ssr: false },
);

type InvoiceDetail = components["schemas"]["InvoiceDetailDto"];
type RefundPayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";

export function InvoiceDetailPage({ invoiceId }: { readonly invoiceId: string }) {
  const router = useRouter();
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { locale, t, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("invoices.read");
  const canCreateSale = hasPermission("sales.create");
  const canFinalize = hasPermission("invoices.finalize");
  const canVoid = hasPermission("invoices.void");
  const canRequestVoidOrReturn = canVoid || canCreateSale || hasPermission("cash.session.operate");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();
  const { filterMethods: filterPaymentMethods, getMethodLabel } = useTenantPaymentMethods();
  const availableRefundMethods = filterPaymentMethods([
    "CASH",
    "MMQR",
    "KPAY",
    "BANK_TRANSFER",
    "OTHER",
  ] as const);

  const listReturnTo = resolveSafeReturnTo(searchParams.get("returnTo"), "/admin/invoices");
  const currentSelfUrl = buildReturnTo(`/admin/invoices/${invoiceId}`, searchParams);

  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const [printOpen, setPrintOpen] = useState(false);

  // Discard draft & Void dialogs
  const [discardDraftOpen, setDiscardDraftOpen] = useState(false);
  const [voidModalOpen, setVoidModalOpen] = useState(false);
  const [voidReason, setVoidReason] = useState("");
  const [voidApprovalOpen, setVoidApprovalOpen] = useState(false);

  // Sales return dialog
  const [returnModalOpen, setReturnModalOpen] = useState(false);
  const [returnReason, setReturnReason] = useState("");
  const [returnSettlementType, setReturnSettlementType] = useState<"CREDIT_NOTE" | "CASH_REFUND">(
    "CREDIT_NOTE",
  );
  const [refundPaymentMethod, setRefundPaymentMethod] = useState<RefundPayMethod>("CASH");
  const [returnQtyByItem, setReturnQtyByItem] = useState<Record<string, string>>({});
  const [returnApprovalState, setReturnApprovalState] = useState<{
    readonly invoiceId: string;
    readonly branchId: string;
    readonly itemsHash: string;
    readonly items: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>;
  } | null>(null);

  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const invoiceDetailQuery = useQuery({
    queryKey: ["invoice-detail", invoiceId],
    enabled: canRead,
    retry: false,
    queryFn: async (): Promise<InvoiceDetail | null> => {
      const { data, error, response } = await apiClient.GET("/api/v1/invoices/{id}", {
        params: { path: { id: invoiceId } },
      });
      if (response.status === 404) {
        return null;
      }
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.loadInvoiceDetailError")));
      }
      return data;
    },
  });

  const finalizeMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/finalize", {
        params: {
          path: { id: invoiceId },
          header: { "Idempotency-Key": idempotency.getKey("finalize", { invoiceId }) },
        },
        body: {},
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.finalizeApiError")));
      }
      return data;
    },
    onSuccess: (finalized) => {
      idempotency.clear("finalize");
      setFeedbackError(null);
      const message = t("invoices.finalizedToast", {
        invoiceNumber: finalized.invoiceNumber ?? finalized.id,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", finalized.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.finalizeError"));
    },
  });

  const discardDraftMutation = useMutation({
    mutationFn: async () => {
      const { error } = await apiClient.DELETE("/api/v1/invoices/{id}", {
        params: { path: { id: invoiceId } },
      });
      if (error) {
        throw new Error(extractApiErrorMessage(error, t("invoices.discardDraftApiError")));
      }
      return invoiceId;
    },
    onSuccess: (deletedId) => {
      setDiscardDraftOpen(false);
      setFeedbackError(null);
      pushToast({ title: t("invoices.discardedDraftToast"), variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.removeQueries({ queryKey: ["invoice-detail", deletedId] });
      router.push(listReturnTo);
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.discardDraftApiError"));
    },
  });

  const voidMutation = useMutation({
    mutationFn: async (approvalToken?: string) => {
      const body = { reason: voidReason.trim() };
      const { data, error } = await apiClient.POST("/api/v1/invoices/{id}/void", {
        params: {
          path: { id: invoiceId },
          header: {
            "Idempotency-Key": idempotency.getKey("void", {
              id: invoiceId,
              approvalToken: approvalToken ?? null,
              ...body,
            }),
            ...(approvalToken ? { "x-approval-token": approvalToken } : {}),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.voidApiError")));
      }
      return data;
    },
    onSuccess: (voided) => {
      idempotency.clear("void");
      setVoidModalOpen(false);
      setVoidReason("");
      setVoidApprovalOpen(false);
      setFeedbackError(null);
      const message = t("invoices.voidedToast", {
        invoiceNumber: voided.invoiceNumber ?? voided.id,
      });
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", voided.id] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.voidError"));
    },
  });

  const createReturnMutation = useMutation({
    mutationFn: async (input: {
      readonly detail: InvoiceDetail;
      readonly approvalToken?: string;
      readonly items?: ReadonlyArray<{ readonly invoiceItemId: string; readonly quantity: string }>;
    }) => {
      const items =
        input.items ??
        input.detail.items
          .map((item) => {
            const qty = returnQtyByItem[item.id]?.trim();
            if (!qty) {
              return null;
            }
            if (!isValidQuantityInput(qty) || !/^\d+(?:\.\d{1,2})?$/.test(qty)) {
              throw new Error(t("invoices.invalidReturnQtyError"));
            }
            if (compareDecimal(qty, "0") <= 0) {
              return null;
            }
            return { invoiceItemId: item.id, quantity: qty };
          })
          .filter((entry): entry is NonNullable<typeof entry> => entry !== null);

      if (items.length === 0) {
        throw new Error(t("invoices.requireReturnQtyError"));
      }

      const effectiveRefundMethod = availableRefundMethods.includes(refundPaymentMethod)
        ? refundPaymentMethod
        : "CASH";
      const body = {
        invoiceId: input.detail.id,
        reason: returnReason.trim(),
        settlementType: returnSettlementType,
        ...(returnSettlementType === "CASH_REFUND"
          ? { refundPaymentMethod: effectiveRefundMethod }
          : {}),
        items: [...items],
      };
      const { data, error } = await apiClient.POST("/api/v1/sales-returns", {
        params: {
          header: {
            "Idempotency-Key": idempotency.getKey("sales-return", {
              approvalToken: input.approvalToken ?? null,
              ...body,
            }),
            ...(input.approvalToken ? { "x-approval-token": input.approvalToken } : {}),
          },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("invoices.issueReturnApiError")));
      }
      return data;
    },
    onSuccess: (ret) => {
      idempotency.clear("sales-return");
      setReturnModalOpen(false);
      setReturnReason("");
      setReturnQtyByItem({});
      setRefundPaymentMethod("CASH");
      setReturnApprovalState(null);
      setFeedbackError(null);
      const message = t("invoices.issuedReturnToast", {
        returnNumber: ret.returnNumber,
        amount: formatMoneyDisplay(ret.totalRefundAmount, currencyScale, currency),
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["invoices"] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-detail", ret.invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["customers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("invoices.returnError"));
    },
  });

  if (!canRead) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.invoiceDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.invoices"), href: listReturnTo },
            { label: t("detailNav.invoiceDetails") },
          ]}
        />
        <PermissionDeniedAlert
          permission="invoices.read"
          title={t("detailNav.unauthorizedTitle")}
        />
      </div>
    );
  }

  if (invoiceDetailQuery.isLoading) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.invoiceDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.invoices"), href: listReturnTo },
            { label: t("detailNav.invoiceDetails") },
          ]}
        />
        <TableSkeleton rows={6} columns={4} label={t("detailNav.loadingRecord")} />
      </div>
    );
  }

  if (invoiceDetailQuery.isError) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.invoiceDetails")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.invoices"), href: listReturnTo },
            { label: t("detailNav.invoiceDetails") },
          ]}
        />
        <Alert variant="destructive">
          <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{invoiceDetailQuery.error.message}</AlertDescription>
        </Alert>
        <div className="flex flex-wrap gap-2">
          <Button
            type="button"
            size="sm"
            variant="outline"
            onClick={() => invoiceDetailQuery.refetch()}
          >
            {t("actions.retry")}
          </Button>
          <Button asChild size="sm" variant="ghost">
            <Link href={listReturnTo}>{t("detailNav.backToList")}</Link>
          </Button>
        </div>
      </div>
    );
  }

  const detail = invoiceDetailQuery.data;
  if (!detail) {
    return (
      <div className="space-y-3">
        <PageHeader
          compact
          eyebrow={t("domains.sales")}
          title={t("detailNav.notFoundTitle")}
          backHref={listReturnTo}
          backLabel={t("detailNav.backToList")}
          breadcrumbs={[
            { label: t("nav.invoices"), href: listReturnTo },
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

  const invoiceLabel = detail.invoiceNumber ?? localizeStatus("DRAFT");
  const canVoidThisInvoice =
    detail.status === "FINALIZED" &&
    compareDecimal(detail.paidTotal, "0") === 0 &&
    compareDecimal(detail.returnedTotal, "0") === 0 &&
    canRequestVoidOrReturn;
  const hasOutstanding = (() => {
    try {
      return detail.status !== "DRAFT" && compareDecimal(detail.outstandingAmount, "0") > 0;
    } catch {
      return false;
    }
  })();

  async function handleVoidSubmit(event: FormEvent<HTMLFormElement>): Promise<void> {
    event.preventDefault();
    if (!canVoid) {
      if (voidReason.trim().length < 3) {
        setFeedbackError(t("invoices.voidReasonMinError"));
        return;
      }
      setVoidApprovalOpen(true);
      return;
    }
    voidMutation.mutate(undefined);
  }

  async function handleReturnSubmit(
    event: FormEvent<HTMLFormElement>,
    activeDetail: InvoiceDetail,
  ): Promise<void> {
    event.preventDefault();
    const items: Array<{ readonly invoiceItemId: string; readonly quantity: string }> = [];
    for (const item of activeDetail.items) {
      const qty = returnQtyByItem[item.id]?.trim();
      if (!qty) {
        continue;
      }
      if (!isValidQuantityInput(qty)) {
        setFeedbackError(t("invoices.invalidReturnQtyError"));
        return;
      }
      if (compareDecimal(qty, "0") > 0) {
        items.push({ invoiceItemId: item.id, quantity: qty });
      }
    }

    if (items.length === 0) {
      setFeedbackError(t("invoices.requireReturnQtyError"));
      return;
    }

    if (!canVoid) {
      if (returnReason.trim().length < 3) {
        setFeedbackError(t("invoices.returnReasonMinError"));
        return;
      }
      const itemsHash = await computeSalesReturnItemsHashBrowser(items);
      setReturnApprovalState({
        invoiceId: activeDetail.id,
        branchId: activeDetail.branchId,
        itemsHash,
        items,
      });
      return;
    }

    createReturnMutation.mutate({ detail: activeDetail, items });
  }

  return (
    <div className="space-y-3" data-testid="invoice-detail-page">
      <PageHeader
        compact
        eyebrow={t("domains.sales")}
        title={invoiceLabel}
        subtitle={t("invoices.inspectorDesc", {
          customerCode: detail.customerCode,
          customerName: detail.customerName,
          branchCode: detail.branchCode,
        })}
        badge={
          <>
            <StatusBadge size="md" status={detail.status} />
            <StatusBadge size="md" status={detail.sourceType} />
          </>
        }
        backHref={listReturnTo}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[
          { label: t("nav.invoices"), href: listReturnTo },
          { label: detail.invoiceNumber ?? t("invoices.draftMarker") },
        ]}
        actions={
          <>
            {detail.status !== "DRAFT" ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="invoice-inspector-print-button"
                onClick={() => setPrintOpen(true)}
                className="gap-1.5"
              >
                <Printer className="size-3.5" aria-hidden="true" />
                <span>{t("invoices.printReprintButton")}</span>
              </Button>
            ) : null}
            {detail.status === "DRAFT" && canCreateSale ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                data-testid="invoice-discard-draft-button"
                disabled={discardDraftMutation.isPending || finalizeMutation.isPending}
                onClick={() => {
                  setFeedbackError(null);
                  setDiscardDraftOpen(true);
                }}
              >
                {t("invoices.discardDraftButton")}
              </Button>
            ) : null}
            {detail.status === "DRAFT" && canFinalize ? (
              <Button
                type="button"
                size="sm"
                data-testid="invoice-finalize-button"
                disabled={finalizeMutation.isPending}
                onClick={() => {
                  setFeedbackError(null);
                  finalizeMutation.mutate();
                }}
              >
                {finalizeMutation.isPending
                  ? t("invoices.finalizing")
                  : t("invoices.finalizeInvoiceButton")}
              </Button>
            ) : null}
            {canVoidThisInvoice ? (
              <Button
                type="button"
                size="sm"
                variant="destructive"
                data-testid="invoice-void-button"
                onClick={() => {
                  setFeedbackError(null);
                  setVoidReason("");
                  setVoidModalOpen(true);
                }}
              >
                {t("invoices.voidInvoiceButton")}
              </Button>
            ) : null}
            {detail.status === "FINALIZED" && canRequestVoidOrReturn ? (
              <Button
                type="button"
                size="sm"
                variant="outline"
                data-testid="invoice-return-button"
                onClick={() => {
                  setFeedbackError(null);
                  setReturnReason("");
                  setReturnQtyByItem({});
                  setRefundPaymentMethod("CASH");
                  setReturnModalOpen(true);
                }}
              >
                {t("invoices.issueSalesReturnButton")}
              </Button>
            ) : null}
          </>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive">
          <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {detail.voidReason ? (
        <div className="erp-type-body rounded-[var(--radius-md)] border border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] px-3 py-2 text-[var(--status-danger-fg)]">
          <span className="font-semibold">{t("invoices.voidReasonLabel")}: </span>
          <span>{detail.voidReason}</span>
        </div>
      ) : null}

      <MetricStrip
        ariaLabel={t("invoices.summaryAria")}
        items={[
          {
            id: "inv-detail-grand-total",
            label: t("table.grandTotal"),
            value: formatMoneyDisplay(detail.grandTotal, currencyScale, currency),
            detail: t("invoices.subtotalSummary", {
              amount: formatMoneyDisplay(detail.subtotal, currencyScale, currency),
            }),
            icon: <FileText className="size-4" />,
          },
          {
            id: "inv-detail-paid-returned",
            label: t("invoices.paidReturnedLabel"),
            value: `${formatMoneyDisplay(detail.paidTotal, currencyScale, currency)} / ${formatMoneyDisplay(detail.returnedTotal, currencyScale, currency)}`,
            detail:
              compareDecimal(detail.creditedTotal, "0") > 0
                ? `${t("table.credited")}: ${formatMoneyDisplay(detail.creditedTotal, currencyScale, currency)}`
                : undefined,
            tone: "success",
            icon: <CheckCircle2 className="size-4" />,
          },
          {
            id: "inv-detail-outstanding",
            label: t("invoices.outstandingBalanceLabel"),
            value:
              detail.status === "DRAFT"
                ? "—"
                : formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency),
            detail:
              detail.status === "DRAFT"
                ? t("invoices.draftTotalBadge", {
                    amount: formatMoneyDisplay(detail.grandTotal, currencyScale, currency),
                  })
                : t("invoices.openArBadge", {
                    amount: formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency),
                  }),
            tone: hasOutstanding ? "warning" : "neutral",
            icon: <Receipt className="size-4" />,
          },
        ]}
      />

      <div className="grid grid-cols-1 gap-3 lg:grid-cols-12">
        <div className="space-y-3 lg:col-span-8">
          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle>
                {t("invoices.lineItemsCountHeading", { count: detail.items.length })}
              </CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              <ul className="erp-surface-subtle divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                {detail.items.map((item) => {
                  const hasItemDiscount = compareDecimal(item.itemDiscountAmount, "0") > 0;
                  return (
                    <li
                      key={item.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <p className="font-medium text-[var(--text-primary)]">
                          {item.descriptionSnapshot}
                        </p>
                        <p className="erp-type-caption">
                          <QuantityDisplay
                            value={item.quantity}
                            scale={quantityScale}
                            unitCode={item.unitCode}
                          />{" "}
                          @ {formatMoneyDisplay(item.actualUnitPrice, currencyScale, currency)}{" "}
                          {t("invoices.catalogPriceInline", {
                            price: formatMoneyDisplay(
                              item.catalogUnitPrice,
                              currencyScale,
                              currency,
                            ),
                          })}
                        </p>
                        {hasItemDiscount ? (
                          <p className="erp-type-caption font-medium text-[var(--status-warning-fg)] tabular-nums">
                            {item.discountType === "PERCENTAGE" && item.discountValue
                              ? t("documents.itemDiscountPercentNote", {
                                  percent: item.discountValue.replace(/\.00$/, ""),
                                  amount: formatMoneyDisplay(
                                    item.itemDiscountAmount,
                                    currencyScale,
                                    currency,
                                  ),
                                })
                              : t("documents.itemDiscountAmountNote", {
                                  amount: formatMoneyDisplay(
                                    item.itemDiscountAmount,
                                    currencyScale,
                                    currency,
                                  ),
                                })}
                          </p>
                        ) : null}
                      </div>
                      <span className="erp-type-body-strong shrink-0 tabular-nums">
                        {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                      </span>
                    </li>
                  );
                })}
              </ul>

              {(() => {
                const itemDiscountsTotal = sumMoney(
                  detail.items.map((item) => item.itemDiscountAmount),
                  2,
                );
                const billDiscountTotal = subtractMoney(
                  detail.discountTotal,
                  itemDiscountsTotal,
                  2,
                );
                const hasItemDiscounts = compareDecimal(itemDiscountsTotal, "0") > 0;
                const hasBillDiscount = compareDecimal(billDiscountTotal, "0") > 0;
                return (
                  <div className="erp-type-caption flex flex-wrap items-center justify-end gap-x-4 gap-y-1 border-t border-[var(--border-subtle)] pt-2 tabular-nums">
                    <span>
                      {t("invoices.subtotalSummary", {
                        amount: formatMoneyDisplay(detail.subtotal, currencyScale, currency),
                      })}
                    </span>
                    {hasItemDiscounts && hasBillDiscount ? (
                      <>
                        <span>
                          {t("invoices.itemDiscountsSummary", {
                            amount: formatMoneyDisplay(
                              itemDiscountsTotal,
                              currencyScale,
                              currency,
                            ),
                          })}
                        </span>
                        <span>
                          {t("invoices.billDiscountSummary", {
                            amount: formatMoneyDisplay(billDiscountTotal, currencyScale, currency),
                          })}
                        </span>
                      </>
                    ) : (
                      <span>
                        {t("invoices.discountSummary", {
                          amount: formatMoneyDisplay(detail.discountTotal, currencyScale, currency),
                        })}
                      </span>
                    )}
                    <span>
                      {t("invoices.taxSummary", {
                        amount: formatMoneyDisplay(detail.taxTotal, currencyScale, currency),
                      })}
                    </span>
                    <span className="erp-type-body-strong text-[var(--text-primary)]">
                      {t("table.grandTotal")}:{" "}
                      {formatMoneyDisplay(detail.grandTotal, currencyScale, currency)}
                    </span>
                  </div>
                );
              })()}
            </CardContent>
          </Card>

          {detail.discounts.length > 0 ? (
            <Card>
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle>
                  {t("invoices.discountsHeading", { count: detail.discounts.length })}
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                <ul className="erp-surface-subtle erp-type-body divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                  {detail.discounts.map((disc) => (
                    <li
                      key={disc.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0">
                        <p className="font-medium text-[var(--text-primary)]">
                          {disc.discountType === "PERCENTAGE"
                            ? `${disc.discountValue}%`
                            : formatMoneyDisplay(disc.discountValue, currencyScale, currency)}
                        </p>
                        {disc.reason ? <p className="erp-type-helper-text">{disc.reason}</p> : null}
                      </div>
                      <span className="erp-type-body-strong shrink-0 tabular-nums">
                        -{formatMoneyDisplay(disc.computedAmount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </CardContent>
            </Card>
          ) : null}

          {detail.paymentAllocations.length > 0 ? (
            <Card>
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle>
                  {t("invoices.paymentsHeading", { count: detail.paymentAllocations.length })}
                </CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                <ul className="erp-surface-subtle erp-type-body divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                  {detail.paymentAllocations.map((alloc) => (
                    <li
                      key={alloc.id}
                      className="flex min-w-0 flex-wrap items-center justify-between gap-3 px-3 py-2"
                    >
                      <div className="min-w-0 space-y-0.5">
                        <div className="erp-type-body-strong flex flex-wrap items-center gap-1.5 font-mono">
                          <Link
                            href={appendReturnTo(
                              `/admin/payments/${alloc.paymentId}`,
                              currentSelfUrl,
                            )}
                            className="text-[var(--accent-interactive)] hover:underline"
                          >
                            {alloc.paymentNumber}
                          </Link>
                          <StatusBadge status={alloc.paymentMethod} />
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
              </CardContent>
            </Card>
          ) : null}

          {detail.returns.length > 0 ? (
            <Card>
              <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
                <CardTitle>{t("invoices.salesReturnsHeading")}</CardTitle>
              </CardHeader>
              <CardContent className="pt-3">
                <ul className="erp-surface-subtle erp-type-body divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)]">
                  {detail.returns.map((ret) => {
                    const returnDetailHref = appendReturnTo(
                      `/admin/invoices/returns/${ret.id}`,
                      currentSelfUrl,
                    );
                    return (
                      <li key={ret.id}>
                        <Link
                          href={returnDetailHref}
                          data-testid={`invoice-sales-return-link-${ret.returnNumber}`}
                          className="group flex items-center justify-between gap-3 px-3 py-2.5 transition-colors hover:bg-[var(--bg-surface-muted)]/60 focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
                        >
                          <div className="flex min-w-0 flex-wrap items-center gap-1.5">
                            <span className="erp-type-table-cell font-mono font-semibold text-[var(--accent-interactive)] group-hover:underline">
                              {ret.returnNumber}
                            </span>
                            <StatusBadge status={ret.settlementType} />
                          </div>
                          <div className="flex shrink-0 items-center gap-1.5">
                            <span className="erp-type-body-strong tabular-nums">
                              {formatMoneyDisplay(ret.totalRefundAmount, currencyScale, currency)}
                            </span>
                            <ChevronRight
                              className="size-4 text-[var(--text-muted)] transition-transform group-hover:translate-x-0.5 group-hover:text-[var(--accent-interactive)]"
                              aria-hidden="true"
                            />
                          </div>
                        </Link>
                      </li>
                    );
                  })}
                </ul>
              </CardContent>
            </Card>
          ) : null}
        </div>

        <div className="space-y-3 lg:col-span-4">
          <Card>
            <CardHeader className="border-b border-[var(--border-subtle)] py-2.5">
              <CardTitle>{t("detailNav.metadata")}</CardTitle>
            </CardHeader>
            <CardContent className="space-y-3 pt-3">
              <div data-testid="invoice-inspector-metadata">
                <DetailSummaryGrid className="sm:grid-cols-1">
                  <DetailField
                    label={t("table.customer")}
                    value={
                      <Link
                        href={appendReturnTo(
                          `/admin/customers/${detail.customerId}`,
                          currentSelfUrl,
                        )}
                        className="text-[var(--accent-interactive)] hover:underline"
                      >
                        <span className="font-mono">{detail.customerCode}</span> —{" "}
                        {detail.customerName}
                      </Link>
                    }
                  />
                  <DetailField
                    label={t("table.branch")}
                    value={
                      <>
                        <span className="font-mono text-[var(--text-secondary)]">
                          {detail.branchCode}
                        </span>{" "}
                        — {detail.branchName}
                      </>
                    }
                  />
                  <DetailField
                    label={t("invoices.cashierLabel")}
                    value={detail.cashierName ?? "—"}
                  />
                  <DetailField
                    label={t("invoices.sourceLabel")}
                    value={<StatusBadge status={detail.sourceType} />}
                  />
                  <DetailField
                    label={t("table.issuedAt")}
                    value={formatDisplayDateTime(detail.issuedAt, locale)}
                  />
                  {detail.finalizedAt ? (
                    <DetailField
                      label={t("invoices.finalizedAtLabel")}
                      value={formatDisplayDateTime(detail.finalizedAt, locale)}
                    />
                  ) : null}
                  {detail.dueAt ? (
                    <DetailField
                      label={t("table.dueDate")}
                      value={formatDisplayDate(detail.dueAt, locale)}
                    />
                  ) : null}
                  {detail.originalInvoiceNumber ? (
                    <DetailField
                      label={t("invoices.originalInvoiceLabel")}
                      value={detail.originalInvoiceNumber}
                      mono
                    />
                  ) : null}
                  {detail.voidedAt ? (
                    <DetailField
                      label={t("invoices.voidedAtLabel")}
                      value={
                        <span className="text-[var(--status-danger-fg)]">
                          {formatDisplayDateTime(detail.voidedAt, locale)}
                        </span>
                      }
                    />
                  ) : null}
                  {detail.voidedByName ? (
                    <DetailField
                      label={t("invoices.voidedByLabel")}
                      value={
                        <span className="text-[var(--status-danger-fg)]">
                          {detail.voidedByName}
                        </span>
                      }
                    />
                  ) : null}
                  {detail.notes ? (
                    <DetailField label={t("table.notes")} value={detail.notes} />
                  ) : null}
                  <DetailField label={t("detailNav.recordId")} value={detail.id} mono />
                </DetailSummaryGrid>
              </div>
            </CardContent>
          </Card>
        </div>
      </div>

      {/* Discard Draft Invoice Modal */}
      <ModalDialog
        open={discardDraftOpen}
        onClose={() => {
          if (!discardDraftMutation.isPending) {
            setDiscardDraftOpen(false);
          }
        }}
        title={t("invoices.discardDraftModalTitle")}
        description={t("invoices.discardDraftModalDesc")}
        testId="discard-draft-invoice-modal"
      >
        <div className="space-y-4">
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("invoices.errorAlertTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              disabled={discardDraftMutation.isPending}
              onClick={() => setDiscardDraftOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="button"
              variant="destructive"
              data-testid="confirm-discard-draft-button"
              disabled={discardDraftMutation.isPending}
              onClick={() => discardDraftMutation.mutate()}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {discardDraftMutation.isPending
                ? t("invoices.discardingDraft")
                : t("invoices.discardDraftButton")}
            </Button>
          </div>
        </div>
      </ModalDialog>

      {/* Void Invoice Modal */}
      <ModalDialog
        open={voidModalOpen}
        onClose={() => setVoidModalOpen(false)}
        testId="void-invoice-modal"
        title={t("invoices.voidModalTitle", {
          invoiceNumber: detail.invoiceNumber ?? "",
        })}
        description={
          canVoid ? t("invoices.voidModalDescAdmin") : t("invoices.voidModalDescApproval")
        }
      >
        <form className="space-y-4" onSubmit={(event) => void handleVoidSubmit(event)}>
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("errors.voidFailed")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-1.5">
            <Label htmlFor="void-inv-reason">{t("invoices.voidReasonLabel")}</Label>
            <Input
              id="void-inv-reason"
              value={voidReason}
              onChange={(event) => setVoidReason(event.target.value)}
              placeholder={t("invoices.voidReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
              minLength={3}
            />
          </div>
          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="ghost"
              onClick={() => setVoidModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              variant="destructive"
              disabled={voidMutation.isPending}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {voidMutation.isPending
                ? t("actions.voiding")
                : canVoid
                  ? t("actions.confirmVoid")
                  : t("invoices.authorizeVoidButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sales Return Modal */}
      <ModalDialog
        open={returnModalOpen}
        onClose={() => setReturnModalOpen(false)}
        testId="sales-return-modal"
        title={t("invoices.returnModalTitle", {
          invoiceNumber: detail.invoiceNumber ?? "",
        })}
        description={t("invoices.returnModalDesc")}
      >
        <form className="space-y-4" onSubmit={(event) => void handleReturnSubmit(event, detail)}>
          {feedbackError ? (
            <Alert variant="destructive">
              <AlertTitle>{t("invoices.returnFailedTitle")}</AlertTitle>
              <AlertDescription>{feedbackError}</AlertDescription>
            </Alert>
          ) : null}
          <div className="space-y-2">
            {detail.items.map((item) => (
              <div
                key={item.id}
                className="erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] p-2.5"
              >
                <div>
                  <p className="erp-type-body-strong">{item.descriptionSnapshot}</p>
                  <p className="erp-type-caption">
                    {t("invoices.soldLabel")}{" "}
                    <QuantityDisplay
                      value={item.quantity}
                      scale={quantityScale}
                      unitCode={item.unitCode}
                    />
                  </p>
                </div>
                <div className="w-36 space-y-1">
                  <Label htmlFor={`ret-qty-${item.id}`}>
                    {t("invoices.returnQtyLabel", { unitCode: item.unitCode })}
                  </Label>
                  <Input
                    id={`ret-qty-${item.id}`}
                    value={returnQtyByItem[item.id] ?? ""}
                    onChange={(event) =>
                      setReturnQtyByItem((prev) => ({
                        ...prev,
                        [item.id]: event.target.value,
                      }))
                    }
                    placeholder="0"
                    className="min-h-[max(2rem,var(--target-size))] tabular-nums"
                  />
                </div>
              </div>
            ))}
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="ret-settlement">{t("invoices.settlementTypeLabel")}</Label>
            <Select
              id="ret-settlement"
              value={returnSettlementType}
              onChange={(event) =>
                setReturnSettlementType(event.target.value as "CREDIT_NOTE" | "CASH_REFUND")
              }
              className="min-h-[max(2rem,var(--target-size))]"
            >
              <option value="CREDIT_NOTE">{t("invoices.settlementCreditNote")}</option>
              <option value="CASH_REFUND">{t("invoices.settlementCashRefund")}</option>
            </Select>
          </div>

          {returnSettlementType === "CASH_REFUND" ? (
            <div className="space-y-1.5">
              <Label htmlFor="ret-refund-method">{t("invoices.refundMethodLabel")}</Label>
              <Select
                id="ret-refund-method"
                value={
                  availableRefundMethods.includes(refundPaymentMethod)
                    ? refundPaymentMethod
                    : "CASH"
                }
                onChange={(event) => setRefundPaymentMethod(event.target.value as RefundPayMethod)}
                className="min-h-[max(2rem,var(--target-size))]"
              >
                {availableRefundMethods.map((method) => (
                  <option key={method} value={method}>
                    {getMethodLabel(method)}
                  </option>
                ))}
              </Select>
              {(availableRefundMethods.includes(refundPaymentMethod)
                ? refundPaymentMethod
                : "CASH") === "CASH" ? (
                <p className="erp-type-helper-text">{t("invoices.cashRefundHint")}</p>
              ) : null}
            </div>
          ) : null}

          <div className="space-y-1.5">
            <Label htmlFor="ret-reason">{t("common.returnReason")}</Label>
            <Input
              id="ret-reason"
              value={returnReason}
              onChange={(event) => setReturnReason(event.target.value)}
              placeholder={t("invoices.returnReasonPlaceholder")}
              className="min-h-[max(2rem,var(--target-size))]"
              required
              minLength={3}
            />
          </div>

          <div className="flex justify-end gap-2">
            <Button
              type="button"
              variant="outline"
              onClick={() => setReturnModalOpen(false)}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {t("common.cancel")}
            </Button>
            <Button
              type="submit"
              disabled={createReturnMutation.isPending}
              className="min-h-[max(2rem,var(--target-size))]"
            >
              {createReturnMutation.isPending
                ? t("invoices.recordingReturn")
                : canVoid
                  ? t("invoices.submitReturnButton")
                  : t("invoices.authorizeReturnButton")}
            </Button>
          </div>
        </form>
      </ModalDialog>

      {/* Sibling Manager Approval Modals */}
      <ManagerApprovalModal
        open={voidApprovalOpen}
        onClose={() => setVoidApprovalOpen(false)}
        action="SALE_VOID"
        branchId={detail.branchId}
        binding={{ invoiceId: detail.id }}
        description={t("invoices.voidApprovalDesc", {
          invoiceNumber: detail.invoiceNumber ?? detail.id,
        })}
        defaultReason={voidReason}
        onApproved={(approval) => {
          voidMutation.mutate(approval.approvalToken);
        }}
      />

      {returnApprovalState ? (
        <ManagerApprovalModal
          open={Boolean(returnApprovalState)}
          onClose={() => setReturnApprovalState(null)}
          action="SALES_RETURN"
          branchId={returnApprovalState.branchId}
          binding={{
            invoiceId: returnApprovalState.invoiceId,
            itemsHash: returnApprovalState.itemsHash,
          }}
          description={t("invoices.returnApprovalDesc", {
            invoiceNumber: detail.invoiceNumber ?? returnApprovalState.invoiceId,
          })}
          defaultReason={returnReason}
          onApproved={(approval) => {
            const approvedItems = returnApprovalState.items;
            setReturnApprovalState(null);
            createReturnMutation.mutate({
              detail,
              approvalToken: approval.approvalToken,
              items: approvedItems,
            });
          }}
        />
      ) : null}

      {printOpen ? (
        <InvoicePrintDialog
          invoiceId={detail.id}
          open={printOpen}
          onClose={() => setPrintOpen(false)}
        />
      ) : null}
    </div>
  );
}
