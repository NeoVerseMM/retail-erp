"use client";

import type { components } from "@retail-erp/api-client";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Smartphone } from "lucide-react";
import { useState } from "react";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { areEquivalentBilingualLabels, formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatDisplayDateTime } from "@/lib/date-format";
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
  const { locale, t, localizeStatus } = useI18n();
  const r = t.receipt;
  const doc = t.modules.documents;
  const canReadReceipts = hasPermission("receipts.read");
  const canReprint = hasPermission("receipts.reprint");

  const [paperWidth, setPaperWidth] = useState<PaperWidth>("80");
  const [reprintApprovalOpen, setReprintApprovalOpen] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [lastLoggedPrint, setLastLoggedPrint] = useState<{
    readonly documentId: string;
    readonly printNumber: number;
  } | null>(null);

  const receiptQuery = useQuery({
    queryKey: ["receipt-detail", receiptId],
    enabled: open && Boolean(receiptId) && canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/receipts/{id}", {
        params: { path: { id: receiptId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, doc.loadReceiptError));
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
        throw new Error(extractApiErrorMessage(error, doc.loadPrintLogsError));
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
        throw new Error(extractApiErrorMessage(error, doc.authorizeReceiptPrintError));
      }
      return data;
    },
    onSuccess: (created) => {
      setPrintError(null);
      setReprintApprovalOpen(false);
      if (receiptId) {
        setLastLoggedPrint({
          documentId: receiptId,
          printNumber: created.printNumber,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["print-logs", "RECEIPT", receiptId] });
      window.setTimeout(() => window.print(), 60);
    },
    onError: (err) => {
      setPrintError(err instanceof Error ? err.message : doc.logReceiptPrintError);
    },
  });

  const printCount = printLogsQuery.data?.printCount ?? 0;
  const isReprintAttempt = printCount >= 1;
  const activePrintNumber =
    lastLoggedPrint?.documentId === receiptId ? lastLoggedPrint.printNumber : null;
  const bannerPrintNumber = activePrintNumber ?? printCount + 1;
  const showReprintBanner = bannerPrintNumber > 1;

  function handleClose(): void {
    setLastLoggedPrint(null);
    setPrintError(null);
    setReprintApprovalOpen(false);
    onClose();
  }

  function handlePrintClick(): void {
    if (!detail) {
      return;
    }
    setPrintError(null);
    if (isReprintAttempt && !canReprint) {
      setReprintApprovalOpen(true);
      return;
    }
    logPrintMutation.mutate({ rec: detail });
  }

  const displayAddress = detail?.shopAddress || detail?.branchAddress;
  const displayPhone = detail?.shopPhone || detail?.branchPhone;
  const hasWallets = Boolean(detail?.kbzPayPhone || detail?.wavePayPhone);

  return (
    <>
      <ModalDialog
        open={open}
        onClose={handleClose}
        title={detail ? `${r.receiptPrefix} ${detail.receiptNumber}` : r.modalTitleFallback}
        description={detail ? `${detail.tenantName} — ${detail.branchName}` : undefined}
      >
        {!canReadReceipts ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--status-danger-fg)]">{r.missingPermissionText}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t.common.close}
              </Button>
            </div>
          </div>
        ) : receiptQuery.isLoading ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--text-secondary)]">{r.loadingText}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t.common.close}
              </Button>
            </div>
          </div>
        ) : receiptQuery.isError ? (
          <div className="space-y-3">
            <p className="text-sm text-[var(--status-danger-fg)]">{receiptQuery.error.message}</p>
            <div className="flex justify-end">
              <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                {t.common.close}
              </Button>
            </div>
          </div>
        ) : detail ? (
          <div className="space-y-3">
            <div className="print-hidden erp-surface-subtle flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] px-3 py-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">
                {doc.paperWidthLabel}
              </span>
              <SegmentedControl<PaperWidth>
                ariaLabel={doc.receiptPaperWidthAria}
                size="sm"
                value={paperWidth}
                onChange={setPaperWidth}
                options={[
                  { value: "80", label: doc.paperWidth80 },
                  { value: "58", label: doc.paperWidth58 },
                  { value: "210", label: doc.paperWidthA4 },
                ]}
              />
            </div>

            {printError ? (
              <Alert variant="destructive" className="print-hidden">
                <AlertTitle>{doc.printAuthFailedTitle}</AlertTitle>
                <AlertDescription>{printError}</AlertDescription>
              </Alert>
            ) : null}

            <div
              data-testid="receipt-print-sheet"
              data-paper-width={paperWidth}
              className="receipt-print-sheet thermal-receipt-sheet mx-auto space-y-3 text-xs text-[var(--text-primary)] sm:text-[13px] print:text-black"
            >
              {showReprintBanner ? (
                <div className="border border-dashed border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] py-1 text-center font-mono text-[11px] font-bold text-[var(--status-warning-fg)] print:border-black print:bg-white print:text-black">
                  {formatMessage(doc.reprintBanner, { printNumber: bannerPrintNumber })}
                </div>
              ) : null}
              <div className="rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-4 print:border-neutral-300 print:bg-white">
                <div className="flex flex-wrap items-start justify-between gap-3">
                  <div className="space-y-0.5">
                    <p className="text-base font-bold text-[var(--text-primary)] print:text-black">
                      {detail.tenantName}
                    </p>
                    {detail.tenantNameSecondary ? (
                      <p className="font-myanmar text-xs font-semibold text-[var(--text-secondary)] print:text-black">
                        {detail.tenantNameSecondary}
                      </p>
                    ) : null}
                    {detail.shopTagline?.trim() &&
                    !areEquivalentBilingualLabels(
                      detail.shopTagline,
                      detail.tenantNameSecondary,
                    ) ? (
                      <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                        {detail.shopTagline}
                      </p>
                    ) : null}
                    {detail.receiptHeaderNote ? (
                      <p className="mt-1 inline-block rounded-[var(--radius-pill)] bg-[var(--bg-surface)] px-2.5 py-0.5 text-xs font-medium text-[var(--text-secondary)] print:bg-neutral-100 print:text-neutral-800">
                        {detail.receiptHeaderNote}
                      </p>
                    ) : null}
                    <p className="pt-1 text-xs font-medium text-[var(--text-secondary)] print:text-neutral-700">
                      {detail.branchCode} — {detail.branchName}
                    </p>
                    {displayAddress ? (
                      <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                        {displayAddress}
                      </p>
                    ) : null}
                    {displayPhone ? (
                      <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                        {formatMessage(doc.telPrefix, { phone: displayPhone })}
                      </p>
                    ) : null}
                    {detail.shopTaxId ? (
                      <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                        {formatMessage(doc.regTaxPrefix, { taxId: detail.shopTaxId })}
                      </p>
                    ) : null}
                    {detail.shopFacebookPage ? (
                      <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                        {detail.shopFacebookPage}
                      </p>
                    ) : null}
                  </div>

                  <div className="text-right">
                    <p className="font-mono font-semibold text-[var(--text-primary)] print:text-black">
                      {detail.receiptNumber}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                      {r.paymentLabel}: {detail.paymentNumber}
                    </p>
                    <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                      {formatDisplayDateTime(detail.issuedAt, locale)}
                    </p>
                    {detail.paymentStatus === "REVERSED" ? (
                      <span className="mt-1 inline-block rounded-[var(--radius-pill)] bg-[var(--status-danger-bg)] px-2.5 py-0.5 text-xs font-semibold text-[var(--status-danger-fg)]">
                        {r.reversedTag}
                      </span>
                    ) : null}
                  </div>
                </div>
              </div>

              <div className="grid gap-2 sm:grid-cols-2">
                <div>
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {r.customerLabel}
                  </p>
                  <p className="font-medium text-[var(--text-primary)] print:text-black">
                    {detail.customerCode} — {detail.customerName}
                  </p>
                  {detail.customerPhone ? (
                    <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                      {detail.customerPhone}
                    </p>
                  ) : null}
                  {detail.receivedByName ? (
                    <p className="mt-1 text-xs text-[var(--text-secondary)] print:text-neutral-700">
                      {r.receivedByLabel}: {detail.receivedByName}
                    </p>
                  ) : null}
                </div>
                <div className="sm:text-right">
                  <p className="text-xs font-semibold text-[var(--text-muted)]">
                    {r.paymentMethodLabel}
                  </p>
                  <p className="font-medium text-[var(--text-primary)] print:text-black">
                    {localizeStatus(detail.paymentMethod)}
                  </p>
                  {detail.referenceNo ? (
                    <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                      {r.referenceLabel}: {detail.referenceNo}
                    </p>
                  ) : null}
                </div>
              </div>

              <div className="border-t border-b border-[var(--border-subtle)] py-2.5 print:border-neutral-300">
                <p className="mb-2 text-xs font-semibold text-[var(--text-muted)]">
                  {r.allocatedInvoicesLabel}
                </p>
                {detail.allocatedInvoices.length === 0 ? (
                  <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                    {r.unallocatedCreditNote}
                  </p>
                ) : (
                  <ul className="space-y-1">
                    {detail.allocatedInvoices.map((alloc, idx) => (
                      <li
                        key={`${alloc.invoiceId}-${idx}`}
                        className="flex items-center justify-between text-xs"
                      >
                        <span>
                          {alloc.invoiceNumber ?? alloc.invoiceId}
                          {alloc.reversedAt ? ` (${r.reversedTag})` : ""}
                        </span>
                        <span className="font-mono font-medium tabular-nums">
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

              <div className="flex items-center justify-between text-base font-bold text-[var(--text-primary)] print:text-black">
                <span>{r.totalPaidLabel}</span>
                <span className="font-mono tabular-nums">
                  {formatMoneyDisplay(detail.amount, detail.currencyScale, detail.defaultCurrency)}
                </span>
              </div>

              {hasWallets ? (
                <div className="rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2.5 text-xs text-[var(--text-secondary)] print:border-neutral-300 print:bg-white print:text-black">
                  <p className="mb-1 flex items-center gap-1.5 font-semibold text-[var(--text-primary)] print:text-black">
                    <Smartphone className="size-3.5 shrink-0" aria-hidden="true" />
                    <span>{r.walletReceiverHeading}</span>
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
                <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                  {r.notesLabel}: {detail.notes}
                </p>
              ) : null}
              {detail.footerNote ? (
                <p className="border-t border-[var(--border-subtle)] pt-2 text-center text-xs text-[var(--text-muted)] print:border-neutral-300 print:text-neutral-700">
                  {detail.footerNote}
                </p>
              ) : null}
            </div>

            <div className="print-hidden flex flex-wrap items-center justify-between gap-2 pt-2">
              <span className="text-xs text-[var(--text-muted)]">
                {printCount > 0
                  ? formatMessage(doc.printedCount, { count: printCount })
                  : doc.originalPrintReceipt}
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={handleClose}>
                  {r.doneButton}
                </Button>
                <Button
                  type="button"
                  size="sm"
                  disabled={
                    logPrintMutation.isPending || (canReadReceipts && printLogsQuery.isLoading)
                  }
                  onClick={handlePrintClick}
                  className="gap-1.5"
                >
                  <Printer className="size-3.5" aria-hidden="true" />
                  <span>
                    {logPrintMutation.isPending
                      ? doc.preparing
                      : isReprintAttempt
                        ? doc.reprintReceipt
                        : r.printButton}
                  </span>
                </Button>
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
          title={doc.approvalReceiptTitle}
          description={formatMessage(doc.approvalReceiptDesc, {
            printNumber: bannerPrintNumber,
            receiptNumber: detail.receiptNumber,
          })}
          onApproved={(approval) => {
            logPrintMutation.mutate({ rec: detail, approvalToken: approval.approvalToken });
          }}
        />
      ) : null}
    </>
  );
}
