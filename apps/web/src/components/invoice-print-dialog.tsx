"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { ApplePrinterFillIcon, AppleSuccessShieldFillIcon } from "@/components/ui/apple-fill-icons";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { isValidShopLogoDataUrl } from "@/features/settings/shop-logo-helpers";
import { areEquivalentBilingualLabels, myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDate, formatDisplayDateTime } from "@/lib/date-format";
import { formatQuantityDisplay } from "@/lib/money";
import {
  extractPrimaryPrintItemName,
  resolvePrintableSecondaryShopName,
  triggerBrowserPrintWithCallback,
} from "@/lib/print-helpers";
import { useTenantPaymentMethods } from "@/lib/use-tenant-payment-methods";
import { useAuth } from "@/providers/auth-provider";

type PaperWidth = "80" | "58" | "210";
const PAPER_WIDTH_MM: Record<PaperWidth, 58 | 80 | 210> = {
  "58": 58,
  "80": 80,
  "210": 210,
};
type InvoicePrintData = components["schemas"]["InvoicePrintDataDto"];

interface InvoicePrintDialogProps {
  readonly invoiceId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function InvoicePrintDialog({ invoiceId, open, onClose }: InvoicePrintDialogProps) {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { getMethodLabel } = useTenantPaymentMethods();

  const canReadInvoices = hasPermission("invoices.read");
  const canReadReceipts = hasPermission("receipts.read");
  const canReprint = hasPermission("receipts.reprint");

  const [paperWidth, setPaperWidth] = useState<PaperWidth>("80");
  const [reprintApprovalOpen, setReprintApprovalOpen] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [pendingPrintConfirm, setPendingPrintConfirm] = useState(false);
  const [approvedReprintToken, setApprovedReprintToken] = useState<string | null>(null);
  const cancelPrintRef = useRef<(() => void) | null>(null);

  useEffect(() => {
    return () => {
      cancelPrintRef.current?.();
      cancelPrintRef.current = null;
    };
  }, []);

  const printDataQuery = useQuery({
    queryKey: ["invoice-print-data", invoiceId],
    enabled: open && Boolean(invoiceId) && canReadInvoices,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices/{id}/print-data", {
        params: { path: { id: invoiceId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.loadInvoiceError")));
      }
      return data;
    },
  });

  const printLogsQuery = useQuery({
    queryKey: ["print-logs", "INVOICE", invoiceId],
    enabled: open && Boolean(invoiceId) && canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/print-logs", {
        params: { query: { documentType: "INVOICE", documentId: invoiceId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.loadPrintHistoryError")));
      }
      return data;
    },
  });

  const logPrintMutation = useMutation({
    mutationFn: async (input: {
      readonly data: InvoicePrintData;
      readonly approvalToken?: string;
    }) => {
      if (!canReadReceipts) {
        return null;
      }
      const { data, error } = await apiClient.POST("/api/v1/print-logs", {
        body: {
          branchId: input.data.branchId,
          documentType: "INVOICE",
          documentId: input.data.invoiceId,
          paperWidthMm: PAPER_WIDTH_MM[paperWidth],
          ...(input.approvalToken ? { approvalToken: input.approvalToken } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.authorizeInvoicePrintError")));
      }
      return data;
    },
    onSuccess: () => {
      setPrintError(null);
      setReprintApprovalOpen(false);
      setPendingPrintConfirm(false);
      setApprovedReprintToken(null);
      void queryClient.invalidateQueries({ queryKey: ["print-logs", "INVOICE", invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-print-data", invoiceId] });
    },
    onError: (err) => {
      setPrintError(err instanceof Error ? err.message : t("documents.logInvoicePrintError"));
    },
  });

  const data = printDataQuery.data;
  const effectivePrintCount = printLogsQuery.data?.printCount ?? data?.printCount ?? 0;
  const isReprintAttempt = effectivePrintCount >= 1;
  const bannerPrintNumber = effectivePrintCount + 1;
  const showReprintBanner = isReprintAttempt;

  function handleClose(): void {
    cancelPrintRef.current?.();
    cancelPrintRef.current = null;
    setPendingPrintConfirm(false);
    setApprovedReprintToken(null);
    setPrintError(null);
    setReprintApprovalOpen(false);
    onClose();
  }

  function launchPhysicalPrint(approvalToken?: string): void {
    cancelPrintRef.current?.();
    if (approvalToken) {
      setApprovedReprintToken(approvalToken);
    }
    setPrintError(null);
    setReprintApprovalOpen(false);
    cancelPrintRef.current = triggerBrowserPrintWithCallback(() => {
      cancelPrintRef.current = null;
      if (canReadReceipts) {
        setPendingPrintConfirm(true);
      }
    });
  }

  function handlePrintClick(): void {
    if (!data) {
      return;
    }
    setPrintError(null);
    if (isReprintAttempt && canReadReceipts && !canReprint && !approvedReprintToken) {
      setReprintApprovalOpen(true);
      return;
    }
    launchPhysicalPrint(approvedReprintToken ?? undefined);
  }

  function handleConfirmPrintedYes(): void {
    if (!data) {
      return;
    }
    logPrintMutation.mutate({
      data,
      approvalToken: approvedReprintToken ?? undefined,
    });
  }

  function handleConfirmPrintedNo(): void {
    setPendingPrintConfirm(false);
    setPrintError(null);
  }

  const displayAddress = data?.shopAddress || data?.branchAddress;
  const secondaryShopName = data
    ? resolvePrintableSecondaryShopName(data.tenantName, data.tenantNameSecondary)
    : null;
  const displayPhone = data?.shopPhone || data?.branchPhone;
  const hasWallets = Boolean(data?.kbzPayPhone || data?.wavePayPhone);
  const hasOutstandingBalance = data ? compareDecimal(data.outstandingAmount, "0") > 0 : false;

  return (
    <>
      <ModalDialog
        open={open}
        onClose={handleClose}
        title={
          data
            ? t("documents.invoiceDialogTitle", {
                invoiceNumber: data.invoiceNumber ?? data.invoiceId,
              })
            : t("documents.invoiceDialogFallbackTitle")
        }
        description={data ? `${data.tenantName} — ${data.branchName}` : undefined}
        maxWidthClassName="max-w-2xl"
      >
        {!canReadInvoices ? (
          <div className="space-y-3">
            <p className="erp-type-body text-[var(--status-danger-fg)]">
              {t("documents.missingInvoicesPermission")}
            </p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : printDataQuery.isLoading ? (
          <div className="space-y-3">
            <p className="erp-type-body text-[var(--text-secondary)]">{t("receipt.loadingText")}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : printDataQuery.isError ? (
          <div className="space-y-3">
            <Alert variant="destructive">
              <AlertTitle>{t("documents.printUnavailableTitle")}</AlertTitle>
              <AlertDescription>{printDataQuery.error.message}</AlertDescription>
            </Alert>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : data ? (
          <div className="space-y-3">
            <div className="print-hidden erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2">
              <span className="erp-type-label text-[var(--text-secondary)]">
                {t("documents.paperWidthLabel")}
              </span>
              <SegmentedControl<PaperWidth>
                ariaLabel={t("documents.thermalPaperWidthAria")}
                size="sm"
                value={paperWidth}
                onChange={setPaperWidth}
                options={[
                  { value: "80", label: t("documents.paperWidth80") },
                  { value: "58", label: t("documents.paperWidth58") },
                  { value: "210", label: t("documents.paperWidthA4") },
                ]}
              />
            </div>

            {printError ? (
              <Alert variant="destructive" className="print-hidden">
                <AlertTitle>{t("documents.printAuthFailedTitle")}</AlertTitle>
                <AlertDescription>{printError}</AlertDescription>
              </Alert>
            ) : null}

            <div
              data-testid="invoice-print-sheet"
              data-paper-width={paperWidth}
              className="thermal-receipt-sheet erp-type-table-cell mx-auto space-y-2.5 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-[var(--text-primary)] print:border-0 print:p-0 print:text-black"
            >
              {showReprintBanner ? (
                <div className="erp-type-label border border-dashed border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] py-1 text-center font-semibold text-[var(--status-warning-fg)] print:border-black print:bg-white print:text-black">
                  {t("documents.reprintBanner", { printNumber: bannerPrintNumber })}
                </div>
              ) : null}

              {/* Shop Header */}
              <div className="space-y-0.5 text-center">
                {isValidShopLogoDataUrl(data.shopLogoUrl) ? (
                  /* eslint-disable-next-line @next/next/no-img-element */
                  <img
                    data-testid="invoice-print-shop-logo"
                    src={data.shopLogoUrl}
                    alt={data.tenantName}
                    className="mx-auto mb-1 max-h-14 max-w-28 object-contain"
                  />
                ) : null}
                <p className="erp-type-section-title font-bold text-[var(--text-primary)] print:text-black">
                  {data.tenantName}
                </p>
                {secondaryShopName ? (
                  <p
                    data-testid="invoice-print-shop-secondary-name"
                    className={`erp-type-label text-[var(--text-secondary)] print:text-neutral-800 ${myanmarScriptClassName(secondaryShopName)}`}
                  >
                    {secondaryShopName}
                  </p>
                ) : null}
                {data.shopTagline?.trim() &&
                !areEquivalentBilingualLabels(data.shopTagline, data.tenantName) &&
                !areEquivalentBilingualLabels(data.shopTagline, data.tenantNameSecondary) ? (
                  <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                    {data.shopTagline}
                  </p>
                ) : null}
                {data.receiptHeaderNote ? (
                  <p className="erp-type-label text-[var(--text-secondary)] print:text-black">
                    {data.receiptHeaderNote}
                  </p>
                ) : null}
                <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                  {data.branchCode} — {data.branchName}
                </p>
                {displayAddress ? (
                  <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                    {displayAddress}
                  </p>
                ) : null}
                {displayPhone ? (
                  <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                    {t("common.telPrefix", { phone: displayPhone })}
                  </p>
                ) : null}
                {data.shopTaxId ? (
                  <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                    {t("documents.taxIdPrefix", { taxId: data.shopTaxId })}
                  </p>
                ) : null}
              </div>

              <div className="thermal-dashed-divider erp-type-caption space-y-1 border-t border-dashed border-[var(--border-subtle)] pt-2 text-[var(--text-primary)]">
                <div className="flex justify-between gap-2">
                  <span>{t("documents.invoiceNumberLabel")}</span>
                  <span className="font-mono font-bold">
                    {data.invoiceNumber ?? data.originalInvoiceNumber ?? data.invoiceId}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>{t("documents.dateLabel")}</span>
                  <span className="font-sans tabular-nums">
                    {formatDisplayDateTime(data.issuedAt, locale)}
                  </span>
                </div>
                {data.cashierName ? (
                  <div className="flex justify-between gap-2">
                    <span>{t("documents.cashierLabel")}</span>
                    <span>{data.cashierName}</span>
                  </div>
                ) : null}
                <div className="flex justify-between gap-2">
                  <span>{t("table.customer")}:</span>
                  <span className="text-right font-medium">
                    {data.customerCode} — {data.customerName}
                  </span>
                </div>
                {data.customerPhone ? (
                  <div className="flex justify-between gap-2">
                    <span>{t("documents.phoneLabel")}</span>
                    <span className="font-mono">{data.customerPhone}</span>
                  </div>
                ) : null}
                {data.dueAt ? (
                  <div className="flex justify-between gap-2">
                    <span>{t("documents.dueDateLabel")}</span>
                    <span className="font-sans font-semibold tabular-nums">
                      {formatDisplayDate(data.dueAt, locale)}
                    </span>
                  </div>
                ) : null}
              </div>

              {/* Items Table */}
              <div className="thermal-dashed-divider border-t border-b border-dashed border-[var(--border-subtle)] py-2">
                <div className="erp-type-table-header mb-1 flex justify-between text-[var(--text-muted)] print:text-black">
                  <span>{t("documents.itemColumn")}</span>
                  <span>{t("table.total")}</span>
                </div>
                <ul className="space-y-1.5">
                  {data.items.map((item) => (
                    <li key={item.id} className="erp-type-table-cell text-[var(--text-primary)]">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)] print:text-black">
                          {extractPrimaryPrintItemName(item.descriptionSnapshot)}
                        </span>
                        <span className="erp-type-body-strong shrink-0 font-sans text-[var(--text-primary)] tabular-nums">
                          {formatMoneyDisplay(
                            item.lineTotal,
                            data.currencyScale,
                            data.defaultCurrency,
                          )}
                        </span>
                      </div>
                      <div className="erp-type-caption font-sans text-[var(--text-secondary)] tabular-nums print:text-neutral-700">
                        {formatQuantityDisplay(item.quantity, data.quantityScale)} {item.unitCode} x{" "}
                        {formatMoneyDisplay(
                          item.actualUnitPrice,
                          data.currencyScale,
                          data.defaultCurrency,
                        )}
                      </div>
                      {compareDecimal(item.itemDiscountAmount, "0") > 0 ? (
                        <div className="erp-type-caption font-sans text-[var(--status-warning-fg)] tabular-nums print:text-neutral-800">
                          {item.discountType === "PERCENTAGE" && item.discountValue
                            ? t("documents.itemDiscountPercentNote", {
                                percent: item.discountValue.replace(/\.00$/, ""),
                                amount: formatMoneyDisplay(
                                  item.itemDiscountAmount,
                                  data.currencyScale,
                                  data.defaultCurrency,
                                ),
                              })
                            : t("documents.itemDiscountAmountNote", {
                                amount: formatMoneyDisplay(
                                  item.itemDiscountAmount,
                                  data.currencyScale,
                                  data.defaultCurrency,
                                ),
                              })}
                        </div>
                      ) : null}
                    </li>
                  ))}
                </ul>
              </div>

              {/* Totals */}
              <div className="erp-type-table-cell space-y-1 text-[var(--text-primary)]">
                <div className="flex justify-between">
                  <span>{t("table.subtotal")}</span>
                  <span className="font-sans tabular-nums">
                    {formatMoneyDisplay(data.subtotal, data.currencyScale, data.defaultCurrency)}
                  </span>
                </div>
                {compareDecimal(data.lineDiscountTotal, "0") > 0 &&
                compareDecimal(data.invoiceDiscountAmount, "0") > 0 ? (
                  <>
                    <div className="flex justify-between">
                      <span>{t("documents.itemDiscountsLabel")}</span>
                      <span className="font-sans tabular-nums">
                        -
                        {formatMoneyDisplay(
                          data.lineDiscountTotal,
                          data.currencyScale,
                          data.defaultCurrency,
                        )}
                      </span>
                    </div>
                    <div className="flex justify-between">
                      <span>{t("documents.billDiscountLabel")}</span>
                      <span className="font-sans tabular-nums">
                        -
                        {formatMoneyDisplay(
                          data.invoiceDiscountAmount,
                          data.currencyScale,
                          data.defaultCurrency,
                        )}
                      </span>
                    </div>
                  </>
                ) : compareDecimal(data.discountTotal, "0") > 0 ? (
                  <div className="flex justify-between">
                    <span>
                      {compareDecimal(data.lineDiscountTotal, "0") > 0
                        ? t("documents.itemDiscountsLabel")
                        : t("table.discount")}
                    </span>
                    <span className="font-sans tabular-nums">
                      -
                      {formatMoneyDisplay(
                        data.discountTotal,
                        data.currencyScale,
                        data.defaultCurrency,
                      )}
                    </span>
                  </div>
                ) : null}
                {compareDecimal(data.taxTotal, "0") > 0 ? (
                  <div className="flex justify-between">
                    <span>{t("table.tax")}</span>
                    <span className="font-sans tabular-nums">
                      {formatMoneyDisplay(data.taxTotal, data.currencyScale, data.defaultCurrency)}
                    </span>
                  </div>
                ) : null}
                <div className="thermal-dashed-divider erp-type-financial-amount flex justify-between border-t border-dashed border-[var(--border-subtle)] pt-1 text-[var(--text-primary)]">
                  <span>{t("table.grandTotal")}</span>
                  <span className="font-sans tabular-nums">
                    {formatMoneyDisplay(data.grandTotal, data.currencyScale, data.defaultCurrency)}
                  </span>
                </div>
              </div>

              {/* Payments */}
              <div className="thermal-dashed-divider erp-type-table-cell space-y-1 border-t border-dashed border-[var(--border-subtle)] pt-2 text-[var(--text-primary)]">
                {data.payments.length > 0 ? (
                  data.payments.map((pay) => (
                    <div key={pay.paymentId} className="flex justify-between gap-2">
                      <span>
                        {getMethodLabel(pay.paymentMethod)}
                        {pay.referenceNo ? ` (${pay.referenceNo})` : ""}
                      </span>
                      <span className="font-sans tabular-nums">
                        {formatMoneyDisplay(
                          pay.allocatedAmount,
                          data.currencyScale,
                          data.defaultCurrency,
                        )}
                      </span>
                    </div>
                  ))
                ) : (
                  <div className="flex justify-between font-medium">
                    <span>{t("documents.paymentTermsLabel")}</span>
                    <span>{t("documents.creditSaleLabel")}</span>
                  </div>
                )}

                {hasOutstandingBalance ? (
                  <div className="erp-type-body-strong flex justify-between text-[var(--status-warning-fg)] print:text-black">
                    <span>{t("documents.balanceDueLabel")}</span>
                    <span className="font-sans tabular-nums">
                      {formatMoneyDisplay(
                        data.outstandingAmount,
                        data.currencyScale,
                        data.defaultCurrency,
                      )}
                    </span>
                  </div>
                ) : null}
              </div>

              {hasWallets ? (
                <div className="erp-type-caption rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2 text-[var(--text-secondary)] print:border-neutral-400 print:bg-white print:text-black">
                  <p className="mb-0.5 flex items-center gap-1 font-semibold">
                    <Smartphone className="size-3 shrink-0" aria-hidden="true" />
                    <span>{t("receipt.walletReceiverHeading")}</span>
                  </p>
                  {data.kbzPayPhone ? (
                    <p className="font-mono">
                      KBZPay: {data.kbzPayPhone}
                      {data.kbzPayName ? ` (${data.kbzPayName})` : ""}
                    </p>
                  ) : null}
                  {data.wavePayPhone ? (
                    <p className="font-mono">
                      WavePay: {data.wavePayPhone}
                      {data.wavePayName ? ` (${data.wavePayName})` : ""}
                    </p>
                  ) : null}
                </div>
              ) : null}

              {hasOutstandingBalance ? (
                <div className="erp-type-caption pt-4 text-[var(--text-secondary)]">
                  <div className="border-t border-dashed border-[var(--text-muted)] pt-1 text-center print:border-black">
                    {t("documents.customerSignature", { customerName: data.customerName })}
                  </div>
                </div>
              ) : null}

              {data.notes ? (
                <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                  {t("table.notes")}: {data.notes}
                </p>
              ) : null}
              {data.footerNote ? (
                <p className="thermal-dashed-divider erp-type-caption border-t border-dashed border-[var(--border-subtle)] pt-1.5 text-center text-[var(--text-muted)] print:text-black">
                  {data.footerNote}
                </p>
              ) : null}
            </div>

            <div
              data-testid="invoice-print-floating-toolbar"
              className="print-hidden sticky -bottom-4 z-10 -mx-4 space-y-2 border-t border-[var(--border-subtle)] bg-[var(--bg-surface-elevated)] px-4 pt-2.5 pb-4"
            >
              {pendingPrintConfirm ? (
                <div
                  data-testid="print-physical-confirm-panel"
                  className="erp-type-body space-y-2.5 rounded-[var(--radius-md)] border border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] px-3 py-2.5"
                >
                  <div className="space-y-0.5">
                    <p className="erp-type-body-strong text-[var(--text-primary)]">
                      {t("documents.confirmPhysicalPrintTitle")}
                    </p>
                    <p className="erp-type-helper-text text-[var(--text-secondary)]">
                      {t("documents.confirmPhysicalPrintDesc")}
                    </p>
                  </div>
                  <div className="flex flex-wrap justify-end gap-2">
                    <Button
                      type="button"
                      variant="floatingDanger"
                      size="sm"
                      data-testid="print-confirm-no-btn"
                      disabled={logPrintMutation.isPending}
                      onClick={handleConfirmPrintedNo}
                      className="gap-1.5"
                    >
                      <X className="size-3.5" aria-hidden="true" />
                      <span>{t("documents.confirmPrintedNoButton")}</span>
                    </Button>
                    <Button
                      type="button"
                      variant="floating"
                      size="sm"
                      data-testid="print-confirm-yes-btn"
                      disabled={logPrintMutation.isPending}
                      onClick={handleConfirmPrintedYes}
                      className="gap-1.5"
                    >
                      <AppleSuccessShieldFillIcon className="size-3.5 text-[var(--icon-signal-success)]" />
                      <span>
                        {logPrintMutation.isPending
                          ? t("documents.recordingPrintButton")
                          : t("documents.confirmPrintedYesButton")}
                      </span>
                    </Button>
                  </div>
                </div>
              ) : null}

              <div className="flex flex-wrap items-center justify-between gap-2">
                <span
                  data-testid="print-count-status"
                  className="erp-type-caption text-[var(--text-muted)]"
                >
                  {effectivePrintCount > 0
                    ? t("documents.printedCount", { count: effectivePrintCount })
                    : t("documents.originalPrintInvoice")}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="floatingGlass" size="sm" onClick={handleClose}>
                    <span>{t("actions.done")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="floating"
                    size="sm"
                    data-testid="invoice-print-action-btn"
                    disabled={
                      logPrintMutation.isPending ||
                      pendingPrintConfirm ||
                      (canReadReceipts && printLogsQuery.isLoading)
                    }
                    onClick={handlePrintClick}
                    className="gap-1.5"
                  >
                    <ApplePrinterFillIcon
                      className={`size-3.5 ${
                        isReprintAttempt
                          ? "text-[var(--icon-signal-warning)]"
                          : "text-[var(--icon-signal-success)]"
                      }`}
                    />
                    <span>
                      {logPrintMutation.isPending
                        ? t("documents.recordingPrintButton")
                        : isReprintAttempt
                          ? t("documents.reprintInvoice")
                          : t("receipt.printButton")}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {data ? (
        <ManagerApprovalModal
          open={reprintApprovalOpen}
          onClose={() => setReprintApprovalOpen(false)}
          action="RECEIPT_REPRINT"
          branchId={data.branchId}
          binding={{
            documentType: "INVOICE",
            documentId: data.invoiceId,
          }}
          title={t("documents.approvalInvoiceTitle")}
          description={t("documents.approvalInvoiceDesc", {
            printNumber: bannerPrintNumber,
            invoiceNumber: data.invoiceNumber ?? data.invoiceId,
          })}
          onApproved={(approval) => {
            launchPhysicalPrint(approval.approvalToken);
          }}
        />
      ) : null}
    </>
  );
}
