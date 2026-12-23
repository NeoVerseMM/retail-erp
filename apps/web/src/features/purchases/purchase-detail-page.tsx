"use client";

import { IDEMPOTENCY_KEY_HEADER } from "@retail-erp/api-client";
import { compareDecimal, QUANTITY_SCALE, subtractMoney } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { CheckCircle2, Clock, PackageMinus, Receipt, Wallet } from "lucide-react";
import Link from "next/link";
import { useSearchParams } from "next/navigation";
import { useState } from "react";
import {
  DetailField,
  DetailSummaryGrid,
  MetricStrip,
  PageHeader,
  QuantityDisplay,
  StatusBadge,
} from "@/components/erp-ui";
import { ResponsiveTableWrapper } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Select } from "@/components/ui/select";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { PayloadIdempotencyTracker } from "@/lib/idempotency";
import {
  DEFAULT_MONEY_DISPLAY_SCALE,
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";
import { appendReturnTo, resolveSafeReturnTo } from "@/lib/navigation-context";
import { triggerLockedMutation, useSubmitLock } from "@/lib/use-submit-lock";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useTenantQuantityScale } from "@/lib/use-tenant-quantity-scale";
import { useAuth } from "@/providers/auth-provider";
import { useToast } from "@/providers/toast-provider";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import {
  computeDerivedDueDate,
  extractThreeWayMatchOverrideDetails,
  type ThreeWayMatchOverrideDetails,
} from "./credit-helpers";
import {
  ApiHttpError,
  buildPurchasesListHref,
  isApiForbidden,
  isApiNotFound,
  PurchasesRecordStateFrame,
} from "./purchases-page-states";
import {
  classifyReceiveInputs,
  computeGrnItemsTotal,
  computeRemainingLineQuantity,
  derivePurchaseWorkflowState,
  type WorkflowStepStatus,
} from "./purchase-workflow-helpers";

type SupplierPayMethod = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "OTHER";

interface PurchaseDetailPageProps {
  readonly purchaseId: string;
}

export function PurchaseDetailPage({ purchaseId }: PurchaseDetailPageProps) {
  const searchParams = useSearchParams();
  const queryClient = useQueryClient();
  const { session, hasPermission } = useAuth();
  const { t, locale, localizeStatus } = useI18n();
  const { pushToast } = useToast();

  const canRead = hasPermission("purchases.read");
  const canWrite = hasPermission("purchases.write");
  const canApprove = hasPermission("purchases.approve");
  const canPaySupplier = hasPermission("suppliers.payments.write");
  const currency = session?.tenant?.defaultCurrency ?? "MMK";
  const currencyScale = session?.tenant?.currencyScale ?? DEFAULT_MONEY_DISPLAY_SCALE;
  const quantityScale = useTenantQuantityScale();
  const { filterMethods: filterPaymentMethods, getMethodLabel } = useTenantPaymentMethods();
  const availablePayMethods = filterPaymentMethods([
    "CASH",
    "MMQR",
    "KPAY",
    "BANK_TRANSFER",
    "CARD",
    "OTHER",
  ] as const);

  const ordersListHref = buildPurchasesListHref({ tab: "orders" });
  const rawReturnTo = searchParams.get("returnTo");
  const backHref = resolveSafeReturnTo(rawReturnTo, ordersListHref);
  const currentDetailHref = appendReturnTo(`/admin/purchases/${purchaseId}`, rawReturnTo);

  const [idempotency] = useState(() => new PayloadIdempotencyTracker());
  const actionSubmitLock = useSubmitLock();
  const [receiveInputs, setReceiveInputs] = useState<Record<string, string>>({});
  const [receiveNotes, setReceiveNotes] = useState("");
  const [payMethod, setPayMethod] = useState<SupplierPayMethod>("CASH");
  const [payAmount, setPayAmount] = useState("");
  const [payRef, setPayRef] = useState("");
  const [paySupplierInvoiceId, setPaySupplierInvoiceId] = useState("");
  const [sinvGrnId, setSinvGrnId] = useState("");
  const [sinvRefNo, setSinvRefNo] = useState("");
  const [sinvCreditTermDays, setSinvCreditTermDays] = useState("");
  const [sinvSubtotal, setSinvSubtotal] = useState("");
  const [sinvDiscount, setSinvDiscount] = useState("0.00");
  const [sinvTax, setSinvTax] = useState("0.00");
  const [returnReason, setReturnReason] = useState("");
  const [returnInvoiceId, setReturnInvoiceId] = useState("");
  const [returnInputs, setReturnInputs] = useState<Record<string, string>>({});
  const [pendingThreeWayOverride, setPendingThreeWayOverride] =
    useState<ThreeWayMatchOverrideDetails | null>(null);
  const [feedbackError, setFeedbackError] = useState<string | null>(null);

  const purchaseDetailQuery = useQuery({
    queryKey: ["purchase-detail", purchaseId],
    enabled: canRead && Boolean(purchaseId),
    queryFn: async () => {
      const { data, error, response } = await apiClient.GET("/api/v1/purchases/{id}", {
        params: { path: { id: purchaseId } },
      });
      if (error || !data) {
        throw new ApiHttpError(
          extractApiErrorMessage(error, t("purchases.errors.loadPurchaseDetail")),
          response.status,
        );
      }
      return data;
    },
  });

  const detail = purchaseDetailQuery.data;

  const supplierQuery = useQuery({
    queryKey: ["supplier-detail", detail?.supplierId],
    enabled: canRead && Boolean(detail?.supplierId),
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/suppliers/{id}", {
        params: { path: { id: detail!.supplierId } },
      });
      if (error || !data) {
        return null;
      }
      return data;
    },
  });

  const approvePurchaseMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/approve", {
        params: { path: { id: purchaseId } },
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("approve", { id: purchaseId }),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.approvePurchase")));
      }
      return data;
    },
    onSuccess: (approved) => {
      idempotency.reset("approve");
      setFeedbackError(null);
      const message = t("purchases.toasts.poApproved", {
        purchaseNumber: approved.purchaseNumber,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", approved.id] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.approvePurchase"));
    },
  });

  const receiveMutation = useMutation({
    mutationFn: async () => {
      if (!detail) {
        throw new Error(t("purchases.errors.selectPurchaseFirst"));
      }
      const itemsToReceive = detail.items
        .map((item) => {
          const override = receiveInputs[item.id]?.trim();
          const remaining = compareDecimal(item.orderedQuantity, item.receivedQuantity) > 0;
          if (!override || !remaining) {
            return null;
          }
          return {
            purchaseItemId: item.id,
            quantityToReceive: override,
          };
        })
        .filter(
          (entry): entry is { purchaseItemId: string; quantityToReceive: string } => entry !== null,
        );

      const body = {
        ...(itemsToReceive.length > 0 ? { items: itemsToReceive } : {}),
        ...(receiveNotes.trim() ? { notes: receiveNotes.trim() } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/receive", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("receive", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.receiveGoods")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("receive");
      setReceiveInputs({});
      setReceiveNotes("");
      setFeedbackError(null);
      const message = t("purchases.toasts.poStatusUpdated", {
        purchaseNumber: updated.purchaseNumber,
        status: locale === "MY" ? localizeStatus(updated.status) : updated.status,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.receiveGoods"));
    },
  });

  const cancelMutation = useMutation({
    mutationFn: async () => {
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/cancel", {
        params: { path: { id: purchaseId } },
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey("cancel", { id: purchaseId }),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.cancelPurchase")));
      }
      return data;
    },
    onSuccess: (cancelled) => {
      idempotency.reset("cancel");
      setFeedbackError(null);
      const message = t("purchases.toasts.poCancelled", {
        purchaseNumber: cancelled.purchaseNumber,
      });
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", cancelled.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-detail", cancelled.supplierId] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("purchases.errors.cancelPurchase"));
    },
  });

  const createSupplierInvoiceMutation = useMutation({
    mutationFn: async (approvalToken?: string) => {
      if (!detail || !sinvSubtotal.trim()) {
        throw new Error(t("purchases.errors.enterInvoiceSubtotal"));
      }
      const parsedCreditDays = sinvCreditTermDays.trim()
        ? Number.parseInt(sinvCreditTermDays.trim(), 10)
        : undefined;
      if (
        parsedCreditDays !== undefined &&
        (!Number.isFinite(parsedCreditDays) || parsedCreditDays < 0 || parsedCreditDays > 3650)
      ) {
        throw new Error(t("purchases.errors.invalidCreditTermDays"));
      }
      const baseBody = {
        goodsReceiptId: sinvGrnId || null,
        supplierReferenceNo: sinvRefNo.trim() || null,
        ...(parsedCreditDays !== undefined ? { creditTermDays: parsedCreditDays } : {}),
        subtotal: sinvSubtotal.trim(),
        discountAmount: sinvDiscount.trim() || "0.00",
        taxTotal: sinvTax.trim() || "0.00",
      };
      const body = {
        ...baseBody,
        ...(approvalToken ? { approvalToken } : {}),
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/invoices", {
        params: {
          path: { id: detail.id },
          header: {
            "Idempotency-Key": idempotency.getKey("invoice", { id: detail.id, ...baseBody }),
          },
        },
        body,
      });
      if (error || !data) {
        const overrideDetails = extractThreeWayMatchOverrideDetails(error);
        if (overrideDetails && !approvalToken) {
          setPendingThreeWayOverride(overrideDetails);
          return null;
        }
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createSupplierInvoice")));
      }
      return data;
    },
    onSuccess: (created) => {
      if (!created) {
        setFeedbackError(null);
        return;
      }
      idempotency.clear("invoice");
      setPendingThreeWayOverride(null);
      setSinvGrnId("");
      setSinvRefNo("");
      setSinvCreditTermDays("");
      setSinvSubtotal("");
      setSinvDiscount("0.00");
      setSinvTax("0.00");
      setFeedbackError(null);
      const message = t("purchases.toasts.supplierInvoiceRecorded", {
        invoiceNumber: created.invoiceNumber,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", purchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-detail", created.supplierId] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.createSupplierInvoice"),
      );
    },
  });

  const voidSupplierInvoiceMutation = useMutation({
    mutationFn: async (invoiceId: string) => {
      const { data, error } = await apiClient.POST("/api/v1/supplier-invoices/{id}/void", {
        params: { path: { id: invoiceId } },
        headers: {
          [IDEMPOTENCY_KEY_HEADER]: idempotency.getKey(`void-sinv-${invoiceId}`, { invoiceId }),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.voidSupplierInvoice")));
      }
      return data;
    },
    onSuccess: (voided) => {
      idempotency.reset(`void-sinv-${voided.id}`);
      setFeedbackError(null);
      const message = t("purchases.toasts.supplierInvoiceVoided", {
        invoiceNumber: voided.invoiceNumber,
      });
      pushToast({ title: message, variant: "info" });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", purchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-detail", voided.supplierId] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.voidSupplierInvoice"),
      );
    },
  });

  const paymentMutation = useMutation({
    mutationFn: async () => {
      if (!detail || !payAmount.trim()) {
        throw new Error(t("purchases.errors.enterPaymentAmount"));
      }
      const body = {
        paymentMethod: availablePayMethods.includes(payMethod) ? payMethod : "CASH",
        amount: payAmount.trim(),
        referenceNo: payRef.trim() || null,
        supplierInvoiceId: paySupplierInvoiceId || null,
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/payments", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("payment", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.recordSupplierPayment")));
      }
      return data;
    },
    onSuccess: (updated) => {
      idempotency.clear("payment");
      setPayAmount("");
      setPayRef("");
      setPaySupplierInvoiceId("");
      setFeedbackError(null);
      const message = t("purchases.toasts.poPaymentRecorded", {
        purchaseNumber: updated.purchaseNumber,
        outstanding: formatMoneyDisplay(updated.outstandingAmount, currencyScale, currency),
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", updated.id] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-detail", updated.supplierId] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-payments"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-dues"] });
      void queryClient.invalidateQueries({ queryKey: ["supplier-statement"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-current"] });
      void queryClient.invalidateQueries({ queryKey: ["cashier-session-summary"] });
      void queryClient.invalidateQueries({ queryKey: ["daily-closing-preview"] });
    },
    onError: (err) => {
      setFeedbackError(err instanceof Error ? err.message : t("errors.recordPayment"));
    },
  });

  const createPurchaseReturnMutation = useMutation({
    mutationFn: async () => {
      if (!detail || !returnReason.trim()) {
        throw new Error(t("purchases.errors.enterReturnReason"));
      }
      const items = detail.items
        .map((item) => {
          const raw = returnInputs[item.id]?.trim();
          if (!raw) {
            return null;
          }
          try {
            if (compareDecimal(raw, "0") <= 0) {
              return null;
            }
          } catch {
            throw new Error(t("purchases.errors.invalidReturnQty", { sku: item.sku }));
          }
          return {
            purchaseItemId: item.id,
            quantityToReturn: raw,
          };
        })
        .filter(
          (entry): entry is { purchaseItemId: string; quantityToReturn: string } => entry !== null,
        );

      if (items.length === 0) {
        throw new Error(t("purchases.errors.enterReturnQty"));
      }

      const body = {
        supplierInvoiceId: returnInvoiceId || null,
        reason: returnReason.trim(),
        items,
      };
      const { data, error } = await apiClient.POST("/api/v1/purchases/{id}/returns", {
        params: {
          path: { id: detail.id },
          header: { "Idempotency-Key": idempotency.getKey("return", { id: detail.id, ...body }) },
        },
        body,
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("purchases.errors.createPurchaseReturn")));
      }
      return data;
    },
    onSuccess: (created) => {
      idempotency.clear("return");
      setReturnReason("");
      setReturnInvoiceId("");
      setReturnInputs({});
      setFeedbackError(null);
      const message = t("purchases.toasts.purchaseReturnRecorded", {
        returnNumber: created.returnNumber,
      });
      pushToast({ title: message, variant: "success" });
      void queryClient.invalidateQueries({ queryKey: ["purchases"] });
      void queryClient.invalidateQueries({ queryKey: ["purchase-detail", purchaseId] });
      void queryClient.invalidateQueries({ queryKey: ["suppliers"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-balances"] });
      void queryClient.invalidateQueries({ queryKey: ["inventory-movements"] });
      void queryClient.invalidateQueries({ queryKey: ["products"] });
    },
    onError: (err) => {
      setFeedbackError(
        err instanceof Error ? err.message : t("purchases.errors.createPurchaseReturn"),
      );
    },
  });

  function renderWorkflowStepChip(label: string, status: WorkflowStepStatus) {
    const toneClass =
      status === "done"
        ? "border-[var(--status-success-border)] bg-[var(--status-success-bg)] text-[var(--status-success-fg)]"
        : status === "current"
          ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)] font-semibold"
          : status === "cancelled"
            ? "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)] line-through"
            : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-muted)]";
    return (
      <div
        className={`erp-type-label flex items-center justify-center gap-1.5 rounded-[var(--radius-sm)] border px-2 py-1.5 text-center ${toneClass}`}
      >
        {status === "done" ? (
          <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
        ) : status === "current" ? (
          <Clock className="size-3.5 shrink-0" aria-hidden="true" />
        ) : null}
        <span>{label}</span>
      </div>
    );
  }

  const baseBreadcrumbs = [{ label: t("pages.purchases.title"), href: backHref }];

  if (!canRead) {
    return (
      <PurchasesRecordStateFrame
        title={t("detailNav.purchaseDetails")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.purchaseDetails") }]}
        kind="unauthorized"
        permission="purchases.read"
        testId="purchase-detail-page"
      />
    );
  }

  if (purchaseDetailQuery.isLoading) {
    return (
      <PurchasesRecordStateFrame
        title={t("purchases.poInspectorTitleFallback")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.purchaseDetails") }]}
        kind="loading"
        testId="purchase-detail-page"
      />
    );
  }

  if (purchaseDetailQuery.isError) {
    return (
      <PurchasesRecordStateFrame
        title={t("purchases.poInspectorTitleFallback")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.purchaseDetails") }]}
        kind={
          isApiNotFound(purchaseDetailQuery.error)
            ? "not-found"
            : isApiForbidden(purchaseDetailQuery.error)
              ? "unauthorized"
              : "error"
        }
        errorMessage={purchaseDetailQuery.error.message}
        onRetry={() => void purchaseDetailQuery.refetch()}
        testId="purchase-detail-page"
      />
    );
  }

  if (!detail) {
    return (
      <PurchasesRecordStateFrame
        title={t("purchases.poInspectorTitleFallback")}
        backHref={backHref}
        breadcrumbs={[...baseBreadcrumbs, { label: t("detailNav.purchaseDetails") }]}
        kind="not-found"
        testId="purchase-detail-page"
      />
    );
  }

  const workflow = derivePurchaseWorkflowState(
    {
      status: detail.status,
      approvedAt: detail.approvedAt,
      totalAmount: detail.totalAmount,
      paidAmount: detail.paidAmount,
      outstandingAmount: detail.outstandingAmount,
      goodsReceiptsCount: detail.goodsReceipts.length,
      items: detail.items,
      supplierInvoices: detail.supplierInvoices,
    },
    currencyScale,
  );
  const receivePlan = classifyReceiveInputs(detail.items, receiveInputs);
  const grnNumberById = new Map(detail.goodsReceipts.map((grn) => [grn.id, grn.receiptNumber]));
  const nextStepGuidance =
    workflow.nextAction === "APPROVE_PO"
      ? t("purchases.nextStepApprove")
      : workflow.nextAction === "RECEIVE_GOODS"
        ? t("purchases.nextStepReceive")
        : workflow.nextAction === "RECEIVE_REMAINING"
          ? t("purchases.nextStepReceiveRemaining", {
              grnCount: detail.goodsReceipts.length,
            })
          : workflow.nextAction === "RECORD_BILL_OR_PAY"
            ? t("purchases.nextStepRecordBillOrPay")
            : workflow.nextAction === "PAY_SUPPLIER"
              ? t("purchases.nextStepPaySupplier")
              : workflow.nextAction === "COMPLETED"
                ? t("purchases.nextStepCompleted")
                : t("purchases.nextStepCancelled");

  const headerStatus =
    detail.status === "DRAFT" && !detail.approvedAt ? "AWAITING_APPROVAL" : detail.status;
  const hasOutstandingAp = compareDecimal(detail.outstandingAmount, "0") > 0;
  const supplierDetailHref = appendReturnTo(
    `/admin/purchases/suppliers/${detail.supplierId}`,
    currentDetailHref,
  );
  const multiBillPaymentHref = appendReturnTo(
    `/admin/purchases/payments/new?supplierId=${encodeURIComponent(detail.supplierId)}&branchId=${encodeURIComponent(detail.branchId)}`,
    currentDetailHref,
  );
  const supplierDefaultDays = supplierQuery.data?.paymentTermsDays ?? 0;
  const parsedCreditTermDays = sinvCreditTermDays.trim()
    ? Number.parseInt(sinvCreditTermDays.trim(), 10)
    : undefined;
  const derivedDueDate = computeDerivedDueDate(
    new Date().toISOString().slice(0, 10),
    parsedCreditTermDays,
    supplierDefaultDays,
  );
  const hasReturnableItems = detail.items.some(
    (item) => compareDecimal(item.receivedQuantity, item.returnedQuantity) > 0,
  );

  return (
    <div className="space-y-3" data-testid="purchase-detail-page">
      <PageHeader
        compact
        headerBreakpoint="none"
        backHref={backHref}
        backLabel={t("detailNav.backToList")}
        breadcrumbs={[...baseBreadcrumbs, { label: detail.purchaseNumber }]}
        title={t("purchases.poInspectorTitleWithNumber", {
          purchaseNumber: detail.purchaseNumber,
        })}
        subtitle={t("purchases.poInspectorDesc", {
          supplierCode: detail.supplierCode,
          supplierName: detail.supplierName,
          branchCode: detail.branchCode,
        })}
        badge={
          <>
            <StatusBadge status={headerStatus} size="md" />
            {detail.approvedAt ? <StatusBadge status="APPROVED" size="sm" /> : null}
          </>
        }
        actions={
          <div className="flex flex-wrap items-center gap-1.5">
            <Button asChild size="sm" variant="outline">
              <Link href={supplierDetailHref}>{detail.supplierCode}</Link>
            </Button>
            {canPaySupplier && hasOutstandingAp && detail.status !== "CANCELLED" ? (
              <Button asChild size="sm" variant="outline">
                <Link href={multiBillPaymentHref} className="gap-1.5">
                  <Wallet className="size-3.5" aria-hidden="true" />
                  <span>{t("purchases.paySupplierBillsButton")}</span>
                </Link>
              </Button>
            ) : null}
          </div>
        }
      />

      {feedbackError ? (
        <Alert variant="destructive" role="alert">
          <AlertTitle>{t("errors.actionFailed")}</AlertTitle>
          <AlertDescription>{feedbackError}</AlertDescription>
        </Alert>
      ) : null}

      {/* Lifecycle Stepper & Financial Summary */}
      <div className="space-y-2.5">
        <div className="space-y-2" data-testid="po-workflow-stepper">
          <div className="grid grid-cols-2 gap-1.5 sm:grid-cols-4">
            {renderWorkflowStepChip(t("purchases.progressPoLabel"), workflow.poStep)}
            {renderWorkflowStepChip(t("purchases.progressGrnLabel"), workflow.grnStep)}
            {renderWorkflowStepChip(t("purchases.progressBillLabel"), workflow.billStep)}
            {renderWorkflowStepChip(t("purchases.progressPayLabel"), workflow.payStep)}
          </div>
          <p className="erp-type-helper-text rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2 text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">
              {t("purchases.nextStepPrefix")}
            </span>{" "}
            {nextStepGuidance}
          </p>
        </div>

        <MetricStrip
          ariaLabel={t("detailNav.purchaseDetails")}
          items={[
            {
              id: "po-order-total",
              label: t("purchases.orderTotalLabel"),
              value: formatMoneyDisplay(detail.totalAmount, currencyScale, currency),
            },
            {
              id: "po-paid-total",
              label: t("purchases.paidToDateLabel"),
              value: formatMoneyDisplay(detail.paidAmount, currencyScale, currency),
              tone: compareDecimal(detail.paidAmount, "0") > 0 ? "success" : "neutral",
            },
            {
              id: "po-returned-credited",
              label: t("purchases.returnedCreditedLabel"),
              value: `${formatMoneyDisplay(detail.returnedAmount, currencyScale, currency)} / ${formatMoneyDisplay(detail.creditedAmount, currencyScale, currency)}`,
            },
            {
              id: "po-outstanding-ap",
              label: t("table.outstandingAp"),
              value: formatMoneyDisplay(detail.outstandingAmount, currencyScale, currency),
              tone: hasOutstandingAp ? "warning" : "neutral",
            },
          ]}
        />

        <DetailSummaryGrid className="lg:grid-cols-4">
          <DetailField
            label={t("table.supplier")}
            value={
              <Link
                href={supplierDetailHref}
                className="text-[var(--accent-interactive)] hover:underline"
              >
                <span className="font-mono">{detail.supplierCode}</span> — {detail.supplierName}
              </Link>
            }
          />
          <DetailField
            label={t("table.branch")}
            value={`${detail.branchCode} — ${detail.branchName}`}
          />
          <DetailField
            label={t("table.date")}
            value={formatDisplayDateTime(detail.purchasedAt, locale)}
          />
          <DetailField
            label={t("table.dueDate")}
            value={detail.dueAt ? formatDisplayDate(detail.dueAt, locale) : "—"}
          />
          {detail.notes ? (
            <DetailField label={t("table.notes")} value={detail.notes} fullWidth />
          ) : null}
        </DetailSummaryGrid>
      </div>

      {/* Stage 1 · Line Items & Goods Receiving (GRN) */}
      <Card variant="worklist">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <div>
            <CardTitle id="po-detail-lines-heading">
              {t("purchases.stage1GrnHeading", { count: detail.items.length })}
            </CardTitle>
            <CardDescription>{t("purchases.stage1GrnSubtitle")}</CardDescription>
          </div>
          {canWrite &&
          Boolean(detail.approvedAt) &&
          (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") &&
          Object.values(receiveInputs).some((val) => val.trim().length > 0) ? (
            <Button type="button" size="sm" variant="ghost" onClick={() => setReceiveInputs({})}>
              {t("purchases.resetToFullReceiveButton")}
            </Button>
          ) : null}
        </CardHeader>
        <CardContent className="space-y-3">
          <ResponsiveTableWrapper headingId="po-detail-lines-heading" mode="scroll" flush>
            <table className="responsive-table">
              <thead>
                <tr>
                  <th>{t("table.name")}</th>
                  <th>{t("table.unit")}</th>
                  <th className="text-end">{t("status.ORDERED")}</th>
                  <th className="text-end">{t("status.RECEIVED")}</th>
                  <th className="text-end">{t("purchases.colRemaining")}</th>
                  <th className="text-end">{t("table.unitCost")}</th>
                  <th>{t("purchases.colReceiveNow")}</th>
                </tr>
              </thead>
              <tbody>
                {detail.items.map((item) => {
                  const remainingQty = computeRemainingLineQuantity(
                    item.orderedQuantity,
                    item.receivedQuantity,
                  );
                  const isDone = compareDecimal(remainingQty, "0") <= 0;
                  return (
                    <tr key={item.id}>
                      <td data-label={t("table.name")}>
                        <span className="erp-type-table-cell font-mono whitespace-nowrap">
                          {item.sku}
                        </span>{" "}
                        — {item.productName}
                      </td>
                      <td
                        data-label={t("table.unit")}
                        className="erp-type-table-cell whitespace-nowrap"
                      >
                        {item.unitCode} (× {formatConversionFactorDisplay(item.conversionFactor)})
                      </td>
                      <td
                        data-label={t("status.ORDERED")}
                        className="erp-type-table-cell text-end whitespace-nowrap"
                      >
                        <QuantityDisplay value={item.orderedQuantity} scale={quantityScale} />
                      </td>
                      <td
                        data-label={t("status.RECEIVED")}
                        className="erp-type-table-cell text-end whitespace-nowrap"
                      >
                        <QuantityDisplay value={item.receivedQuantity} scale={quantityScale} />
                      </td>
                      <td
                        data-label={t("purchases.colRemaining")}
                        className={`erp-type-table-cell text-end whitespace-nowrap ${
                          isDone
                            ? "text-[var(--text-muted)]"
                            : "font-semibold text-[var(--status-warning-fg)]"
                        }`}
                      >
                        <QuantityDisplay value={remainingQty} scale={quantityScale} />
                      </td>
                      <td
                        data-label={t("table.unitCost")}
                        className="erp-type-table-cell text-end whitespace-nowrap"
                      >
                        {formatMoneyDisplay(item.unitCost, currencyScale, currency)}
                      </td>
                      <td data-label={t("purchases.colReceiveNow")}>
                        {isDone ? (
                          <StatusBadge status="RECEIVED" label={t("status.COMPLETED")} />
                        ) : (
                          <Input
                            aria-label={t("purchases.receiveQtyAriaLabel", { sku: item.sku })}
                            placeholder={formatQuantityDisplay(remainingQty, quantityScale)}
                            value={receiveInputs[item.id] ?? ""}
                            onChange={(event) =>
                              setReceiveInputs((prev) => ({
                                ...prev,
                                [item.id]: event.target.value,
                              }))
                            }
                            className="w-28 font-sans tabular-nums"
                          />
                        )}
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </ResponsiveTableWrapper>

          {(detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") &&
          !detail.approvedAt ? (
            <Alert data-testid="po-approval-alert">
              <AlertTitle>
                {detail.approvalPolicy.selfApprovalBlocked
                  ? t("controls.makerCheckerBlockedTitle")
                  : t("purchases.approvalRequiredTitle")}
              </AlertTitle>
              <AlertDescription className="flex flex-wrap items-center justify-between gap-2">
                <span>
                  {detail.approvalPolicy.selfApprovalBlocked
                    ? t("controls.makerCheckerSelfApprovePoHint", {
                        threshold: formatMoneyDisplay(
                          detail.approvalPolicy.thresholdAmount,
                          currencyScale,
                          currency,
                        ),
                      })
                    : t("purchases.approvalRequiredDesc")}
                </span>
                {canApprove ? (
                  <Button
                    type="button"
                    size="sm"
                    data-testid="approve-po-button"
                    disabled={
                      approvePurchaseMutation.isPending || detail.approvalPolicy.selfApprovalBlocked
                    }
                    onClick={() => {
                      triggerLockedMutation(
                        actionSubmitLock,
                        approvePurchaseMutation.isPending,
                        (release) => {
                          approvePurchaseMutation.mutate(undefined, { onSettled: release });
                        },
                      );
                    }}
                  >
                    {approvePurchaseMutation.isPending
                      ? t("purchases.approvingButton")
                      : t("purchases.approvePoButton")}
                  </Button>
                ) : null}
              </AlertDescription>
            </Alert>
          ) : null}

          {canWrite && (detail.status === "DRAFT" || detail.status === "PARTIALLY_RECEIVED") ? (
            <div className="space-y-2.5 pt-1">
              {detail.approvedAt ? (
                <p
                  className={`erp-type-helper-text rounded-[var(--radius-sm)] border px-2.5 py-1.5 ${
                    receivePlan.mode === "INVALID"
                      ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                      : receivePlan.mode === "PARTIAL"
                        ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] text-[var(--status-warning-fg)]"
                        : "border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
                  }`}
                >
                  {receivePlan.mode === "INVALID"
                    ? t("purchases.receiveModeInvalidHint")
                    : receivePlan.mode === "PARTIAL"
                      ? t("purchases.receiveModePartialHint", {
                          purchaseNumber: detail.purchaseNumber,
                        })
                      : t("purchases.receiveModeFullHint", {
                          purchaseNumber: detail.purchaseNumber,
                        })}
                </p>
              ) : null}

              <div className="space-y-1">
                <Label htmlFor="po-grn-notes">{t("purchases.grnNotesLabel")}</Label>
                <Input
                  id="po-grn-notes"
                  value={receiveNotes}
                  onChange={(event) => setReceiveNotes(event.target.value)}
                  placeholder={t("purchases.grnNotesPlaceholder")}
                />
              </div>

              <div className="flex flex-wrap justify-between gap-2">
                {detail.status === "DRAFT" ? (
                  <Button
                    type="button"
                    variant="destructive"
                    size="sm"
                    disabled={cancelMutation.isPending}
                    onClick={() => {
                      triggerLockedMutation(
                        actionSubmitLock,
                        cancelMutation.isPending,
                        (release) => {
                          cancelMutation.mutate(undefined, { onSettled: release });
                        },
                      );
                    }}
                  >
                    {cancelMutation.isPending
                      ? t("actions.cancelling")
                      : t("purchases.cancelPoButton")}
                  </Button>
                ) : (
                  <span />
                )}
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    receiveMutation.isPending ||
                    !detail.approvedAt ||
                    receivePlan.mode === "INVALID"
                  }
                  onClick={() => {
                    triggerLockedMutation(
                      actionSubmitLock,
                      receiveMutation.isPending,
                      (release) => {
                        receiveMutation.mutate(undefined, { onSettled: release });
                      },
                    );
                  }}
                >
                  {receiveMutation.isPending
                    ? t("purchases.receivingButton")
                    : receivePlan.mode === "PARTIAL"
                      ? t("purchases.postPartialReceiveButton")
                      : t("purchases.postFullReceiveButton")}
                </Button>
              </div>
            </div>
          ) : null}

          {detail.goodsReceipts.length > 0 ? (
            <div className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <h4 className="erp-type-label text-[var(--text-secondary)]">
                  {t("purchases.goodsReceiptsHeading", { count: detail.goodsReceipts.length })}
                </h4>
                <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2 py-0.5 text-[var(--text-muted)]">
                  {t("purchases.grnLinkedToPoBadge", { purchaseNumber: detail.purchaseNumber })}
                </span>
              </div>
              <ul className="erp-type-table-cell space-y-1.5">
                {detail.goodsReceipts.map((grn) => {
                  const grnTotal = computeGrnItemsTotal(grn.items, currencyScale);
                  return (
                    <li
                      key={grn.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <div>
                        <span className="font-mono font-semibold text-[var(--text-primary)]">
                          {grn.receiptNumber}
                        </span>{" "}
                        <span className="text-[var(--text-muted)]">
                          · {formatDisplayDateTime(grn.receivedAt, locale)}
                        </span>
                        {grn.notes ? (
                          <span className="text-[var(--text-secondary)]"> — {grn.notes}</span>
                        ) : null}
                      </div>
                      <div className="flex flex-wrap items-center gap-2 text-[var(--text-secondary)] tabular-nums">
                        <span>
                          {grn.items.map((line, lineIdx) => (
                            <span key={`${line.sku}-${lineIdx}`}>
                              {lineIdx > 0 ? ", " : ""}
                              <span className="font-mono">{line.sku}</span>:{" "}
                              {formatQuantityDisplay(line.receivedQuantity, quantityScale)}{" "}
                              {line.unitCode}
                            </span>
                          ))}
                        </span>
                        <span className="font-semibold text-[var(--text-primary)] tabular-nums">
                          (
                          {t("purchases.grnValueLabel", {
                            amount: formatMoneyDisplay(grnTotal, currencyScale, currency),
                          })}
                          )
                        </span>
                      </div>
                    </li>
                  );
                })}
              </ul>
            </div>
          ) : null}
        </CardContent>
      </Card>

      {/* Stage 2 · Supplier Invoices (AP Bills) */}
      <Card variant="worklist">
        <CardHeader className="flex flex-row flex-wrap items-center justify-between gap-2">
          <CardTitle
            id="po-supplier-invoices-heading"
            className="flex items-center gap-1.5 text-[var(--text-primary)]"
          >
            <Receipt className="size-4" aria-hidden="true" />
            <span>{t("purchases.stage2Heading", { count: detail.supplierInvoices.length })}</span>
          </CardTitle>
          <CardDescription>{t("purchases.stage2CreditSubtitle")}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {/* Authoritative server-computed Three-Way Match summary */}
          <div
            className="erp-surface-subtle space-y-2 rounded-[var(--radius-md)] p-3"
            data-testid="po-three-way-match-summary"
          >
            <div className="flex flex-wrap items-center justify-between gap-2">
              <div className="flex flex-wrap items-center gap-2">
                <span className="erp-type-body-strong text-[var(--text-primary)]">
                  {t("purchases.threeWayMatch.title")}
                </span>
                <StatusBadge status={detail.threeWayMatch.status} size="sm" />
              </div>
              <span className="erp-type-caption text-[var(--text-muted)] tabular-nums">
                {detail.threeWayMatch.requireGrnBeforeBill
                  ? t("purchases.threeWayMatch.policyStrictNote", {
                      percent: detail.threeWayMatch.tolerancePercent,
                      amount: formatMoneyDisplay(
                        detail.threeWayMatch.toleranceAmount,
                        currencyScale,
                        currency,
                      ),
                    })
                  : t("purchases.threeWayMatch.policyAdvisoryNote", {
                      percent: detail.threeWayMatch.tolerancePercent,
                      amount: formatMoneyDisplay(
                        detail.threeWayMatch.toleranceAmount,
                        currencyScale,
                        currency,
                      ),
                    })}
              </span>
            </div>

            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              <div className="space-y-0.5">
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("purchases.threeWayMatch.orderedLabel")}
                </p>
                <p className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.threeWayMatch.orderedTotal, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("purchases.threeWayMatch.receivedValueLabel")}
                </p>
                <p className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.threeWayMatch.receivedValue, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("purchases.threeWayMatch.invoicedLabel")}
                </p>
                <p className="erp-type-body-strong text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(detail.threeWayMatch.invoicedTotal, currencyScale, currency)}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="erp-type-caption text-[var(--text-muted)]">
                  {t("purchases.threeWayMatch.unbilledReceivedLabel")}
                </p>
                <p className="erp-type-body-strong text-[var(--text-secondary)] tabular-nums">
                  {formatMoneyDisplay(
                    detail.threeWayMatch.unbilledReceivedValue,
                    currencyScale,
                    currency,
                  )}
                </p>
              </div>
              <div className="space-y-0.5">
                <p className="erp-type-caption text-[var(--text-muted)]">{t("table.variance")}</p>
                <p
                  className={`erp-type-body-strong tabular-nums ${
                    detail.threeWayMatch.status === "VARIANCE_EXCEEDED"
                      ? "text-[var(--status-danger-fg)]"
                      : detail.threeWayMatch.status === "VARIANCE_WITHIN_TOLERANCE"
                        ? "text-[var(--status-warning-fg)]"
                        : "text-[var(--text-primary)]"
                  }`}
                >
                  {formatMoneyDisplay(detail.threeWayMatch.varianceAmount, currencyScale, currency)}{" "}
                  <span className="erp-type-caption font-normal text-[var(--text-muted)]">
                    ({detail.threeWayMatch.variancePercent}%)
                  </span>
                </p>
              </div>
            </div>
          </div>

          {detail.supplierInvoices.length > 0 ? (
            <ResponsiveTableWrapper headingId="po-supplier-invoices-heading" mode="scroll" flush>
              <table className="responsive-table">
                <thead>
                  <tr>
                    <th>{t("table.invoiceNumber")}</th>
                    <th>{t("purchases.colLinkedGrn")}</th>
                    <th>{t("purchases.colVendorRef")}</th>
                    <th>{t("table.dueDate")}</th>
                    <th>{t("table.status")}</th>
                    <th className="text-end">{t("table.total")}</th>
                    <th className="text-end">{t("status.PAID")}</th>
                    <th className="text-end">{t("table.credited")}</th>
                    <th className="text-end">{t("table.outstanding")}</th>
                    {canWrite ? <th className="text-end">{t("table.action")}</th> : null}
                  </tr>
                </thead>
                <tbody>
                  {detail.supplierInvoices.map((inv) => {
                    const canVoid =
                      canWrite &&
                      inv.status === "OPEN" &&
                      compareDecimal(inv.paidAmount, "0") === 0 &&
                      compareDecimal(inv.creditedAmount, "0") === 0;
                    const linkedGrnNo = inv.goodsReceiptId
                      ? (grnNumberById.get(inv.goodsReceiptId) ?? "GRN")
                      : t("purchases.poLevelBillOption");
                    return (
                      <tr key={inv.id}>
                        <td
                          data-label={t("table.invoiceNumber")}
                          className="erp-type-table-cell font-mono font-semibold"
                        >
                          {inv.invoiceNumber}
                        </td>
                        <td
                          data-label={t("purchases.colLinkedGrn")}
                          className={`erp-type-table-cell whitespace-nowrap ${
                            inv.goodsReceiptId
                              ? "font-mono text-[var(--text-primary)]"
                              : "text-[var(--text-muted)]"
                          }`}
                        >
                          {linkedGrnNo}
                        </td>
                        <td
                          data-label={t("purchases.colVendorRef")}
                          className="erp-type-table-cell font-mono"
                        >
                          {inv.supplierReferenceNo ?? "—"}
                        </td>
                        <td
                          data-label={t("table.dueDate")}
                          className="erp-type-table-cell whitespace-nowrap"
                        >
                          {inv.dueDate ? formatDisplayDate(inv.dueDate, locale) : "—"}
                          {inv.creditTermDays !== null && inv.creditTermDays !== undefined
                            ? ` (${t("common.daysShort", { days: inv.creditTermDays })})`
                            : ""}
                        </td>
                        <td data-label={t("table.status")}>
                          <StatusBadge status={inv.status} label={localizeStatus(inv.status)} />
                        </td>
                        <td data-label={t("table.total")} className="erp-type-table-cell text-end">
                          {formatMoneyDisplay(inv.totalAmount, currencyScale, currency)}
                        </td>
                        <td data-label={t("status.PAID")} className="erp-type-table-cell text-end">
                          {formatMoneyDisplay(inv.paidAmount, currencyScale, currency)}
                        </td>
                        <td
                          data-label={t("table.credited")}
                          className="erp-type-table-cell text-end"
                        >
                          {formatMoneyDisplay(inv.creditedAmount, currencyScale, currency)}
                        </td>
                        <td
                          data-label={t("table.outstanding")}
                          className="erp-type-table-cell text-end font-semibold"
                        >
                          {formatMoneyDisplay(inv.outstandingAmount, currencyScale, currency)}
                        </td>
                        {canWrite ? (
                          <td data-label={t("table.action")} className="whitespace-nowrap text-end">
                            {canVoid ? (
                              <Button
                                type="button"
                                size="sm"
                                variant="ghost"
                                disabled={voidSupplierInvoiceMutation.isPending}
                                onClick={() => {
                                  triggerLockedMutation(
                                    actionSubmitLock,
                                    voidSupplierInvoiceMutation.isPending,
                                    (release) => {
                                      voidSupplierInvoiceMutation.mutate(inv.id, {
                                        onSettled: release,
                                      });
                                    },
                                  );
                                }}
                              >
                                {t("actions.voidAction")}
                              </Button>
                            ) : (
                              <span className="erp-type-table-cell text-[var(--text-muted)]">
                                —
                              </span>
                            )}
                          </td>
                        ) : null}
                      </tr>
                    );
                  })}
                </tbody>
              </table>
            </ResponsiveTableWrapper>
          ) : (
            <p className="erp-type-helper-text text-[var(--text-muted)]">
              {t("purchases.noSupplierInvoices")}
            </p>
          )}

          {canWrite && detail.status !== "CANCELLED" ? (
            <form
              onSubmit={(event) => {
                event.preventDefault();
                triggerLockedMutation(
                  actionSubmitLock,
                  createSupplierInvoiceMutation.isPending,
                  (release) => {
                    createSupplierInvoiceMutation.mutate(undefined, { onSettled: release });
                  },
                );
              }}
              className="erp-surface-subtle grid gap-3 rounded-[var(--radius-md)] p-3 sm:grid-cols-2 lg:grid-cols-3"
            >
              <div className="min-w-0 space-y-1">
                <Label htmlFor="sinv-grn">{t("purchases.linkedGrnLabel")}</Label>
                <Select
                  id="sinv-grn"
                  value={sinvGrnId}
                  onChange={(event) => {
                    const nextGrnId = event.target.value;
                    setSinvGrnId(nextGrnId);
                    if (nextGrnId) {
                      const matchedGrn = detail.goodsReceipts.find((grn) => grn.id === nextGrnId);
                      if (matchedGrn) {
                        setSinvSubtotal(computeGrnItemsTotal(matchedGrn.items, currencyScale));
                      }
                    } else if (compareDecimal(workflow.unbilledAmount, "0") > 0) {
                      setSinvSubtotal(workflow.unbilledAmount);
                    }
                  }}
                >
                  <option value="">{t("purchases.poLevelBillOption")}</option>
                  {detail.goodsReceipts.map((grn) => {
                    const grnTotal = computeGrnItemsTotal(grn.items, currencyScale);
                    return (
                      <option key={grn.id} value={grn.id}>
                        {t("purchases.grnOptionWithTotal", {
                          receiptNumber: grn.receiptNumber,
                          amount: formatMoneyDisplay(grnTotal, currencyScale, currency),
                        })}
                      </option>
                    );
                  })}
                </Select>
              </div>
              <div className="space-y-1">
                <Label htmlFor="sinv-ref">{t("purchases.vendorBillNoLabel")}</Label>
                <Input
                  id="sinv-ref"
                  value={sinvRefNo}
                  onChange={(event) => setSinvRefNo(event.target.value)}
                  placeholder="BILL-YEW-8821"
                />
              </div>
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label htmlFor="sinv-subtotal">
                    {t("purchases.subtotalCurrencyLabel", { currency })}
                  </Label>
                  {compareDecimal(workflow.unbilledAmount, "0") > 0 ? (
                    <button
                      type="button"
                      onClick={() => setSinvSubtotal(workflow.unbilledAmount)}
                      className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                    >
                      {t("purchases.fillUnbilledAmountButton", {
                        amount: formatMoneyDisplay(
                          workflow.unbilledAmount,
                          currencyScale,
                          currency,
                        ),
                      })}
                    </button>
                  ) : null}
                </div>
                <Input
                  id="sinv-subtotal"
                  value={sinvSubtotal}
                  onChange={(event) => setSinvSubtotal(event.target.value)}
                  placeholder={workflow.unbilledAmount}
                  className="font-sans tabular-nums"
                  required
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sinv-discount">
                  {t("purchases.discountCurrencyLabel", { currency })}
                </Label>
                <Input
                  id="sinv-discount"
                  value={sinvDiscount}
                  onChange={(event) => setSinvDiscount(event.target.value)}
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sinv-tax">
                  {t("purchases.taxTotalCurrencyLabel", { currency })}
                </Label>
                <Input
                  id="sinv-tax"
                  value={sinvTax}
                  onChange={(event) => setSinvTax(event.target.value)}
                  className="font-sans tabular-nums"
                />
              </div>
              <div className="space-y-1">
                <Label htmlFor="sinv-credit-days">{t("purchases.creditTermDaysLabel")}</Label>
                <Input
                  id="sinv-credit-days"
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={3650}
                  value={sinvCreditTermDays}
                  onChange={(event) => setSinvCreditTermDays(event.target.value)}
                  placeholder={String(supplierDefaultDays)}
                  className="font-sans tabular-nums"
                />
                {derivedDueDate ? (
                  <p className="erp-type-helper-text text-[var(--text-muted)] tabular-nums">
                    {t("purchases.derivedDueText", {
                      date: formatDisplayDate(derivedDueDate, locale),
                    })}
                  </p>
                ) : null}
              </div>
              <div className="flex items-end justify-end sm:col-span-2 lg:col-span-3">
                <Button type="submit" size="sm" disabled={createSupplierInvoiceMutation.isPending}>
                  {createSupplierInvoiceMutation.isPending
                    ? t("actions.recording")
                    : t("purchases.recordSupplierInvoiceButton")}
                </Button>
              </div>
            </form>
          ) : null}
        </CardContent>
      </Card>

      {/* Stage 3 · Supplier AP Settlement */}
      {detail.payments.length > 0 ||
      (canPaySupplier && hasOutstandingAp && detail.status !== "CANCELLED") ? (
        <Card variant="surface">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <Wallet className="size-4" aria-hidden="true" />
              <span>{t("purchases.stage3Heading")}</span>
            </CardTitle>
            <CardDescription>{t("purchases.stage3CashDrawerNote")}</CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.payments.length > 0 ? (
              <div className="erp-surface-subtle erp-type-table-cell space-y-1.5 rounded-[var(--radius-md)] p-3">
                <h4 className="erp-type-label text-[var(--text-secondary)]">
                  {t("purchases.recordedPaymentsHeading", { count: detail.payments.length })}
                </h4>
                <ul className="space-y-1.5">
                  {detail.payments.map((pay) => (
                    <li
                      key={pay.id}
                      className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                    >
                      <span className="flex flex-wrap items-center gap-1.5">
                        <StatusBadge status={pay.paymentMethod} />
                        <span>{formatDisplayDate(pay.paidAt, locale)}</span>
                        {pay.referenceNo ? (
                          <span className="erp-type-caption text-[var(--text-secondary)]">
                            · {t("common.refPrefix", { ref: pay.referenceNo })}
                          </span>
                        ) : null}
                      </span>
                      <span className="font-semibold tabular-nums">
                        {formatMoneyDisplay(pay.amount, currencyScale, currency)}
                      </span>
                    </li>
                  ))}
                </ul>
              </div>
            ) : null}

            {canPaySupplier && hasOutstandingAp && detail.status !== "CANCELLED" ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  triggerLockedMutation(actionSubmitLock, paymentMutation.isPending, (release) => {
                    paymentMutation.mutate(undefined, { onSettled: release });
                  });
                }}
                className="erp-surface-subtle space-y-3 rounded-[var(--radius-md)] p-3"
              >
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <span className="erp-type-subsection-title text-[var(--text-primary)]">
                    {t("purchases.recordSupplierPaymentButton")}
                  </span>
                  <button
                    type="button"
                    onClick={() => setPayAmount(detail.outstandingAmount)}
                    className="erp-type-label text-[var(--accent-interactive)] hover:underline"
                  >
                    {t("purchases.fillFullApButton")}
                  </button>
                </div>
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pay-method">{t("table.paymentMethod")}</Label>
                    <Select
                      id="pay-method"
                      value={availablePayMethods.includes(payMethod) ? payMethod : "CASH"}
                      onChange={(event) => setPayMethod(event.target.value as SupplierPayMethod)}
                    >
                      {availablePayMethods.map((method) => (
                        <option key={method} value={method}>
                          {getMethodLabel(method)}
                        </option>
                      ))}
                    </Select>
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pay-sinv">{t("purchases.supplierInvoiceOptionalLabel")}</Label>
                    <Select
                      id="pay-sinv"
                      value={paySupplierInvoiceId}
                      onChange={(event) => {
                        const nextInvId = event.target.value;
                        setPaySupplierInvoiceId(nextInvId);
                        if (nextInvId) {
                          const matched = detail.supplierInvoices.find(
                            (inv) => inv.id === nextInvId,
                          );
                          if (matched) {
                            setPayAmount(matched.outstandingAmount);
                          }
                        }
                      }}
                    >
                      <option value="">{t("purchases.generalPoSettlementOption")}</option>
                      {detail.supplierInvoices
                        .filter((inv) => inv.status === "OPEN" || inv.status === "PARTIALLY_PAID")
                        .map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {t("purchases.dueLabelWithAmount", {
                              invoiceNumber: inv.invoiceNumber,
                              amount: formatMoneyDisplay(
                                inv.outstandingAmount,
                                currencyScale,
                                currency,
                              ),
                            })}
                          </option>
                        ))}
                    </Select>
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pay-amount">
                      {t("common.paymentAmountLabel", { currency })}
                    </Label>
                    <Input
                      id="pay-amount"
                      value={payAmount}
                      onChange={(event) => setPayAmount(event.target.value)}
                      placeholder={detail.outstandingAmount}
                      className="font-sans tabular-nums"
                      required
                    />
                  </div>
                  <div className="space-y-1">
                    <Label htmlFor="pay-ref">{t("common.referenceNoOptional")}</Label>
                    <Input
                      id="pay-ref"
                      value={payRef}
                      onChange={(event) => setPayRef(event.target.value)}
                      placeholder="KBZ-88421"
                    />
                  </div>
                </div>
                <div className="flex flex-wrap items-center justify-end gap-2">
                  <Button type="submit" size="sm" disabled={paymentMutation.isPending}>
                    {paymentMutation.isPending
                      ? t("actions.recording")
                      : t("purchases.recordSupplierPaymentButton")}
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      {/* Stage 4 · Purchase Returns */}
      {detail.returns.length > 0 || hasReturnableItems ? (
        <Card variant="surface">
          <CardHeader>
            <CardTitle className="flex items-center gap-1.5">
              <PackageMinus className="size-4" aria-hidden="true" />
              <span>{t("purchases.stage4Heading", { count: detail.returns.length })}</span>
            </CardTitle>
          </CardHeader>
          <CardContent className="space-y-3">
            {detail.returns.length > 0 ? (
              <ul className="erp-surface-subtle erp-type-table-cell space-y-1.5 rounded-[var(--radius-md)] p-3">
                {detail.returns.map((ret) => (
                  <li
                    key={ret.id}
                    className="flex flex-wrap items-center justify-between gap-2 border-b border-[var(--border-subtle)] pb-1.5 last:border-b-0 last:pb-0"
                  >
                    <div>
                      <span className="font-mono font-semibold text-[var(--text-primary)]">
                        {ret.returnNumber}
                      </span>{" "}
                      · <span className="text-[var(--text-secondary)]">{ret.reason}</span>
                    </div>
                    <span className="font-semibold tabular-nums">
                      {formatMoneyDisplay(ret.totalReturnAmount, currencyScale, currency)} (
                      {t("purchases.apCreditText", {
                        amount: formatMoneyDisplay(ret.apCreditApplied, currencyScale, currency),
                      })}
                      )
                    </span>
                  </li>
                ))}
              </ul>
            ) : null}

            {canWrite && hasReturnableItems ? (
              <form
                onSubmit={(event) => {
                  event.preventDefault();
                  triggerLockedMutation(
                    actionSubmitLock,
                    createPurchaseReturnMutation.isPending,
                    (release) => {
                      createPurchaseReturnMutation.mutate(undefined, { onSettled: release });
                    },
                  );
                }}
                className="erp-surface-subtle space-y-3 rounded-[var(--radius-md)] p-3"
              >
                <div className="grid gap-3 sm:grid-cols-2">
                  <div className="space-y-1">
                    <Label htmlFor="pret-reason">{t("common.returnReason")}</Label>
                    <Input
                      id="pret-reason"
                      value={returnReason}
                      onChange={(event) => setReturnReason(event.target.value)}
                      placeholder={t("purchases.returnReasonPlaceholder")}
                      required
                    />
                  </div>
                  <div className="min-w-0 space-y-1">
                    <Label htmlFor="pret-sinv">{t("purchases.applyCreditToInvoiceLabel")}</Label>
                    <Select
                      id="pret-sinv"
                      value={returnInvoiceId}
                      onChange={(event) => setReturnInvoiceId(event.target.value)}
                    >
                      <option value="">{t("purchases.poLevelApCreditOption")}</option>
                      {detail.supplierInvoices
                        .filter((inv) => inv.status === "OPEN" || inv.status === "PARTIALLY_PAID")
                        .map((inv) => (
                          <option key={inv.id} value={inv.id}>
                            {inv.invoiceNumber}
                          </option>
                        ))}
                    </Select>
                  </div>
                </div>

                <div className="grid gap-2 sm:grid-cols-2">
                  {detail.items
                    .filter(
                      (item) => compareDecimal(item.receivedQuantity, item.returnedQuantity) > 0,
                    )
                    .map((item) => {
                      const remaining = subtractMoney(
                        item.receivedQuantity,
                        item.returnedQuantity,
                        QUANTITY_SCALE,
                      );
                      return (
                        <div
                          key={item.id}
                          className="erp-type-table-cell flex items-center justify-between gap-2 rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-2.5 py-1.5"
                        >
                          <div className="min-w-0">
                            <p className="erp-cell-clamp font-medium">
                              <span className="font-mono">{item.sku}</span> — {item.productName}
                            </p>
                            <p className="text-[var(--text-muted)]">
                              {t("purchases.returnablePrefix")}{" "}
                              <QuantityDisplay
                                value={remaining}
                                scale={quantityScale}
                                unitCode={item.unitCode}
                              />
                            </p>
                          </div>
                          <Input
                            aria-label={t("purchases.returnQtyAriaLabel", { sku: item.sku })}
                            placeholder="0"
                            value={returnInputs[item.id] ?? ""}
                            onChange={(event) =>
                              setReturnInputs((prev) => ({
                                ...prev,
                                [item.id]: event.target.value,
                              }))
                            }
                            className="w-24 font-sans tabular-nums"
                          />
                        </div>
                      );
                    })}
                </div>

                <div className="flex justify-end">
                  <Button
                    type="submit"
                    size="sm"
                    variant="outline"
                    disabled={createPurchaseReturnMutation.isPending}
                  >
                    {createPurchaseReturnMutation.isPending
                      ? t("purchases.returningButton")
                      : t("purchases.recordPurchaseReturnButton")}
                  </Button>
                </div>
              </form>
            ) : null}
          </CardContent>
        </Card>
      ) : null}

      <ManagerApprovalModal
        open={Boolean(pendingThreeWayOverride)}
        onClose={() => setPendingThreeWayOverride(null)}
        action="THREE_WAY_MATCH_OVERRIDE"
        branchId={detail.branchId}
        binding={{
          purchaseId: detail.id,
          goodsReceiptId: sinvGrnId.trim(),
          totalAmount: pendingThreeWayOverride?.totalAmount ?? "0.00",
        }}
        title={t("purchases.threeWayMatch.overrideModalTitle")}
        description={
          pendingThreeWayOverride
            ? t("purchases.threeWayMatch.overrideModalDesc", {
                projected: formatMoneyDisplay(
                  pendingThreeWayOverride.projectedInvoicedTotal,
                  currencyScale,
                  currency,
                ),
                received: formatMoneyDisplay(
                  pendingThreeWayOverride.receivedValue,
                  currencyScale,
                  currency,
                ),
                variance: formatMoneyDisplay(
                  pendingThreeWayOverride.varianceAmount,
                  currencyScale,
                  currency,
                ),
              })
            : ""
        }
        defaultReason={t("purchases.threeWayMatch.overrideDefaultReason")}
        onApproved={async (approval) => {
          setPendingThreeWayOverride(null);
          await createSupplierInvoiceMutation.mutateAsync(approval.approvalToken);
        }}
      />
    </div>
  );
}
