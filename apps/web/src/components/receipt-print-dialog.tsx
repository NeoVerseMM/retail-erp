"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Smartphone, X } from "lucide-react";
import { useEffect, useRef, useState } from "react";
import { StatusBadge } from "@/components/erp-ui";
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
import { formatDisplayDateTime } from "@/lib/date-format";
import {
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
type ReceiptDetailDto = components["schemas"]["ReceiptDetailDto"];

interface ReceiptPrintDialogProps {
  readonly receiptId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function ReceiptPrintDialog({ receiptId, open, onClose }: ReceiptPrintDialogProps) {
  const queryClient = useQueryClient();
  const { hasPermission } = useAuth();
  const { locale, t } = useI18n();
  const { getMethodLabel } = useTenantPaymentMethods();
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

  const receiptQuery = useQuery({
    queryKey: ["receipt-detail", receiptId],
    enabled: open && Boolean(receiptId) && canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/receipts/{id}", {
        params: { path: { id: receiptId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.loadReceiptError")));
      }
      return data;
    },
  });

  const detail = receiptQuery.data;

  const printLogsQuery = useQuery({
    queryKey: ["print-logs", "RECEIPT", receiptId],
    enabled: open && Boolean(receiptId) && canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/print-logs", {
        params: { query: { documentType: "RECEIPT", documentId: receiptId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.loadPrintLogsError")));
      }
      return data;
    },
  });

  const logPrintMutation = useMutation({
    mutationFn: async (input: {
      readonly rec: ReceiptDetailDto;
      readonly approvalToken?: string;
    }) => {
      const { data, error } = await apiClient.POST("/api/v1/print-logs", {
        body: {
          branchId: input.rec.branchId,
          documentType: "RECEIPT",
          documentId: input.rec.id,
          paperWidthMm: PAPER_WIDTH_MM[paperWidth],
          ...(input.approvalToken ? { approvalToken: input.approvalToken } : {}),
        },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, t("documents.authorizeReceiptPrintError")));
      }
      return data;
    },
    onSuccess: () => {
      setPrintError(null);
      setReprintApprovalOpen(false);
      setPendingPrintConfirm(false);
      setApprovedReprintToken(null);
      void queryClient.invalidateQueries({ queryKey: ["print-logs", "RECEIPT", receiptId] });
    },
    onError: (err) => {
      setPrintError(err instanceof Error ? err.message : t("documents.logReceiptPrintError"));
    },
  });

  const printCount = printLogsQuery.data?.printCount ?? 0;
  const isReprintAttempt = printCount >= 1;
  const bannerPrintNumber = printCount + 1;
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
    if (!detail) {
      return;
    }
    setPrintError(null);
    if (isReprintAttempt && !canReprint && !approvedReprintToken) {
      setReprintApprovalOpen(true);
      return;
    }
    launchPhysicalPrint(approvedReprintToken ?? undefined);
  }

  function handleConfirmPrintedYes(): void {
    if (!detail) {
      return;
    }
    logPrintMutation.mutate({
      rec: detail,
      approvalToken: approvedReprintToken ?? undefined,
    });
  }

  function handleConfirmPrintedNo(): void {
    setPendingPrintConfirm(false);
    setPrintError(null);
  }

  const displayAddress = detail?.shopAddress || detail?.branchAddress;
  const secondaryShopName = detail
    ? resolvePrintableSecondaryShopName(detail.tenantName, detail.tenantNameSecondary)
    : null;
  const displayPhone = detail?.shopPhone || detail?.branchPhone;
  const hasWallets = Boolean(detail?.kbzPayPhone || detail?.wavePayPhone);

  return (
    <>
      <ModalDialog
        open={open}
        onClose={handleClose}
        title={
          detail
            ? `${t("common.receipt")} ${detail.receiptNumber}`
            : t("receipt.modalTitleFallback")
        }
        description={detail ? `${detail.tenantName} — ${detail.branchName}` : undefined}
      >
        {!canReadReceipts ? (
          <div className="space-y-3">
            <p className="erp-type-body text-[var(--status-danger-fg)]">
              {t("receipt.missingPermissionText")}
            </p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : receiptQuery.isLoading ? (
          <div className="space-y-3">
            <p className="erp-type-body text-[var(--text-secondary)]">{t("receipt.loadingText")}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : receiptQuery.isError ? (
          <div className="space-y-3">
            <p className="erp-type-body text-[var(--status-danger-fg)]">
              {receiptQuery.error.message}
            </p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t("common.close")}
              </Button>
            </div>
          </div>
        ) : detail ? (
          <div className="space-y-3">
            <div className="print-hidden erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2">
              <span className="erp-type-label text-[var(--text-secondary)]">
                {t("documents.paperWidthLabel")}
              </span>
              <SegmentedControl<PaperWidth>
                ariaLabel={t("documents.receiptPaperWidthAria")}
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
              data-testid="receipt-print-sheet"
              data-paper-width={paperWidth}
              className="receipt-print-sheet thermal-receipt-sheet erp-type-table-cell mx-auto space-y-3 text-[var(--text-primary)] print:text-black"
            >
              {showReprintBanner ? (
                <div className="erp-type-label border border-dashed border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] py-1 text-center font-semibold text-[var(--status-warning-fg)] print:border-black print:bg-white print:text-black">
                  {t("documents.reprintBanner", { printNumber: bannerPrintNumber })}
                </div>
              ) : null}
              <div className="rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 print:border-neutral-300 print:bg-white">
                {isValidShopLogoDataUrl(detail.shopLogoUrl) ? (
                  <div className="mb-2 flex justify-center">
                    {/* eslint-disable-next-line @next/next/no-img-element */}
                    <img
                      data-testid="receipt-print-shop-logo"
                      src={detail.shopLogoUrl}
                      alt={detail.tenantName}
                      className="max-h-14 max-w-28 object-contain"
                    />
                  </div>
                ) : null}
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="erp-type-section-title font-bold text-[var(--text-primary)] print:text-black">
                      {detail.tenantName}
                    </p>
                    {secondaryShopName ? (
                      <p
                        data-testid="receipt-print-shop-secondary-name"
                        className={`erp-type-label text-[var(--text-secondary)] print:text-neutral-800 ${myanmarScriptClassName(secondaryShopName)}`}
                      >
                        {secondaryShopName}
                      </p>
                    ) : null}
                    {detail.shopTagline?.trim() &&
                    !areEquivalentBilingualLabels(detail.shopTagline, detail.tenantName) &&
                    !areEquivalentBilingualLabels(
                      detail.shopTagline,
                      detail.tenantNameSecondary,
                    ) ? (
                      <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                        {detail.shopTagline}
                      </p>
                    ) : null}
                    {detail.receiptHeaderNote ? (
                      <p className="erp-type-label mt-1 inline-block rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-[var(--text-secondary)] print:bg-neutral-100 print:text-neutral-800">
                        {detail.receiptHeaderNote}
                      </p>
                    ) : null}
                    <p className="erp-type-label pt-1 text-[var(--text-secondary)] print:text-neutral-700">
                      {detail.branchCode} — {detail.branchName}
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
                    {detail.shopTaxId ? (
                      <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                        {t("common.regTaxPrefix", { taxId: detail.shopTaxId })}
                      </p>
                    ) : null}
                    {detail.shopFacebookPage ? (
                      <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                        {detail.shopFacebookPage}
                      </p>
                    ) : null}
                  </div>

                  <div className="text-right">
                    <p className="font-mono font-semibold text-[var(--text-primary)] print:text-black">
                      {detail.receiptNumber}
                    </p>
                    <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                      {t("status.PAYMENT")}: {detail.paymentNumber}
                    </p>
                    <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                      {formatDisplayDateTime(detail.issuedAt, locale)}
                    </p>
                    {detail.paymentStatus === "REVERSED" ? (
                      <StatusBadge
                        status="REVERSED"
                        label={t("receipt.reversedTag")}
                        className="mt-1"
                      />
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="erp-type-label text-[var(--text-muted)]">{t("table.customer")}</p>
                  <p className="font-medium text-[var(--text-primary)] print:text-black">
                    {detail.customerCode} — {detail.customerName}
                  </p>
                  {detail.customerPhone ? (
                    <p className="erp-type-caption font-mono text-[var(--text-secondary)] print:text-neutral-700">
                      {detail.customerPhone}
                    </p>
                  ) : null}
                  {detail.receivedByName ? (
                    <p className="erp-type-caption mt-1 text-[var(--text-secondary)] print:text-neutral-700">
                      {t("receipt.receivedByLabel")}: {detail.receivedByName}
                    </p>
                  ) : null}
                </div>
                <div className="sm:text-right">
                  <p className="erp-type-label text-[var(--text-muted)]">
                    {t("table.paymentMethod")}
                  </p>
                  <p className="font-medium text-[var(--text-primary)] print:text-black">
                    {getMethodLabel(detail.paymentMethod)}
                  </p>
                  {detail.referenceNo ? (
                    <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                      {t("receipt.referenceLabel")}: {detail.referenceNo}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="border-t border-b border-[var(--border-subtle)] py-2.5 print:border-neutral-300">
                <p className="erp-type-label mb-2 text-[var(--text-muted)]">
                  {t("receipt.allocatedInvoicesLabel")}
                </p>
                {detail.allocatedInvoices.length === 0 ? (
                  <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                    {t("receipt.unallocatedCreditNote")}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {detail.allocatedInvoices.map((alloc, idx) => (
                      <li
                        key={`${alloc.invoiceId}-${idx}`}
                        className="erp-type-table-cell flex items-center justify-between text-[var(--text-primary)]"
                      >
                        <span>
                          {alloc.invoiceNumber ?? alloc.invoiceId}
                          {alloc.reversedAt ? ` (${t("receipt.reversedTag")})` : ""}
                        </span>
                        <span className="font-sans font-semibold tabular-nums">
                          {formatMoneyDisplay(
                            alloc.allocatedAmount,
                            detail.currencyScale,
                            detail.defaultCurrency,
                          )}
                        </span>
                      </li>
                    ))}
                  </ul>
                )}
              </div>

              <div className="erp-type-financial-amount flex items-center justify-between text-[var(--text-primary)] print:text-black">
                <span>{t("receipt.totalPaidLabel")}</span>
                <span className="font-sans tabular-nums">
                  {formatMoneyDisplay(detail.amount, detail.currencyScale, detail.defaultCurrency)}
                </span>
              </div>

              {hasWallets ? (
                <div className="erp-type-caption rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5 text-[var(--text-secondary)] print:border-neutral-300 print:bg-white print:text-black">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--text-primary)] print:text-black">
                    <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{t("receipt.walletReceiverHeading")}</span>
                  </p>
                  <div className="grid gap-1 sm:grid-cols-2">
                    {detail.kbzPayPhone ? (
                      <p className="font-mono">
                        KBZPay: {detail.kbzPayPhone}
                        {detail.kbzPayName ? ` (${detail.kbzPayName})` : ""}
                      </p>
                    ) : null}
                    {detail.wavePayPhone ? (
                      <p className="font-mono">
                        WavePay: {detail.wavePayPhone}
                        {detail.wavePayName ? ` (${detail.wavePayName})` : ""}
                      </p>
                    ) : null}
                  </div>
                </div>
              ) : null}

              {detail.notes ? (
                <p className="erp-type-caption text-[var(--text-secondary)] print:text-neutral-700">
                  {t("table.notes")}: {detail.notes}
                </p>
              ) : null}
              {detail.footerNote ? (
                <p className="erp-type-caption border-t border-[var(--border-subtle)] pt-2 text-center text-[var(--text-muted)] print:border-neutral-300 print:text-neutral-700">
                  {detail.footerNote}
                </p>
              ) : null}
            </div>

            <div
              data-testid="receipt-print-floating-toolbar"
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
                  {printCount > 0
                    ? t("documents.printedCount", { count: printCount })
                    : t("documents.originalPrintReceipt")}
                </span>
                <div className="flex flex-wrap items-center gap-2">
                  <Button type="button" variant="floatingGlass" size="sm" onClick={handleClose}>
                    <span>{t("actions.done")}</span>
                  </Button>
                  <Button
                    type="button"
                    variant="floating"
                    size="sm"
                    data-testid="receipt-print-action-btn"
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
                          ? t("documents.reprintReceipt")
                          : t("receipt.printButton")}
                    </span>
                  </Button>
                </div>
              </div>
            </div>
          </div>
        ) : null}
      </ModalDialog>

      {detail ? (
        <ManagerApprovalModal
          open={reprintApprovalOpen}
          onClose={() => setReprintApprovalOpen(false)}
          action="RECEIPT_REPRINT"
          branchId={detail.branchId}
          binding={{
            documentType: "RECEIPT",
            documentId: detail.id,
          }}
          title={t("documents.approvalReceiptTitle")}
          description={t("documents.approvalReceiptDesc", {
            printNumber: bannerPrintNumber,
            receiptNumber: detail.receiptNumber,
          })}
          onApproved={(approval) => {
            launchPhysicalPrint(approval.approvalToken);
          }}
        />
      ) : null}
    </>
  );
}
