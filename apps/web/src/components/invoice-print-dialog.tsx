"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { Printer, Smartphone } from "lucide-react";
import { useState } from "react";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { Alert, AlertDescription, AlertTitle } from "@/components/ui/alert";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { SegmentedControl } from "@/components/ui/segmented-control";
import { ManagerApprovalModal } from "@/features/cash/manager-approval-modal";
import { areEquivalentBilingualLabels } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { formatQuantityDisplay } from "@/lib/money";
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
  const { t, localizeStatus } = useI18n();
  const r = t.receipt;

  const canReadInvoices = hasPermission("invoices.read");
  const canReadReceipts = hasPermission("receipts.read");
  const canReprint = hasPermission("receipts.reprint");

  const [paperWidth, setPaperWidth] = useState<PaperWidth>("80");
  const [reprintApprovalOpen, setReprintApprovalOpen] = useState(false);
  const [printError, setPrintError] = useState<string | null>(null);
  const [lastLoggedPrint, setLastLoggedPrint] = useState<{
    readonly documentId: string;
    readonly printNumber: number;
  } | null>(null);

  const printDataQuery = useQuery({
    queryKey: ["invoice-print-data", invoiceId],
    enabled: open && Boolean(invoiceId) && canReadInvoices,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/invoices/{id}/print-data", {
        params: { path: { id: invoiceId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load printable invoice data."));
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
        throw new Error(extractApiErrorMessage(error, "Failed to load print history."));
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
        throw new Error(extractApiErrorMessage(error, "Unable to authorize document print."));
      }
      return data;
    },
    onSuccess: (created) => {
      setPrintError(null);
      setReprintApprovalOpen(false);
      if (invoiceId) {
        setLastLoggedPrint({
          documentId: invoiceId,
          printNumber: created?.printNumber ?? effectivePrintCount + 1,
        });
      }
      void queryClient.invalidateQueries({ queryKey: ["print-logs", "INVOICE", invoiceId] });
      void queryClient.invalidateQueries({ queryKey: ["invoice-print-data", invoiceId] });
      window.setTimeout(() => window.print(), 60);
    },
    onError: (err) => {
      setPrintError(err instanceof Error ? err.message : "Unable to log print.");
    },
  });

  const data = printDataQuery.data;
  const effectivePrintCount = printLogsQuery.data?.printCount ?? data?.printCount ?? 0;
  const isReprintAttempt = effectivePrintCount >= 1;
  const activePrintNumber =
    lastLoggedPrint?.documentId === invoiceId ? lastLoggedPrint.printNumber : null;
  const bannerPrintNumber = activePrintNumber ?? effectivePrintCount + 1;
  const showReprintBanner = bannerPrintNumber > 1;

  function handleClose(): void {
    setLastLoggedPrint(null);
    setPrintError(null);
    setReprintApprovalOpen(false);
    onClose();
  }

  function handlePrintClick(): void {
    if (!data) {
      return;
    }
    setPrintError(null);
    if (isReprintAttempt && canReadReceipts && !canReprint) {
      setReprintApprovalOpen(true);
      return;
    }
    logPrintMutation.mutate({ data });
  }

  const displayAddress = data?.shopAddress || data?.branchAddress;
  const displayPhone = data?.shopPhone || data?.branchPhone;
  const hasWallets = Boolean(data?.kbzPayPhone || data?.wavePayPhone);
  const hasOutstandingBalance = data ? compareDecimal(data.outstandingAmount, "0") > 0 : false;

  return (
    <>
      <ModalDialog
        open={open}
        onClose={handleClose}
        title={data ? `Invoice ${data.invoiceNumber ?? data.invoiceId}` : "Thermal Sales Receipt"}
        description={data ? `${data.tenantName} — ${data.branchName}` : undefined}
        maxWidthClassName="max-w-2xl"
      >
        {!canReadInvoices ? (
          <p className="text-sm text-[var(--status-danger-fg)]">
            Missing invoices.read permission to view printable invoice.
          </p>
        ) : printDataQuery.isLoading ? (
          <p className="text-sm text-[var(--text-secondary)]">{r.loadingText}</p>
        ) : printDataQuery.isError ? (
          <Alert variant="destructive">
            <AlertTitle>Print unavailable</AlertTitle>
            <AlertDescription>{printDataQuery.error.message}</AlertDescription>
          </Alert>
        ) : data ? (
          <div className="space-y-3">
            <div className="print-hidden flex flex-wrap items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-3 py-2">
              <span className="text-xs font-medium text-[var(--text-secondary)]">Paper width</span>
              <SegmentedControl<PaperWidth>
                ariaLabel="Thermal paper width"
                size="sm"
                value={paperWidth}
                onChange={setPaperWidth}
                options={[
                  { value: "80", label: "80mm Thermal" },
                  { value: "58", label: "58mm Thermal" },
                  { value: "210", label: "A4 Sheet" },
                ]}
              />
            </div>

            {printError ? (
              <Alert variant="destructive" className="print-hidden">
                <AlertTitle>Print authorization failed</AlertTitle>
                <AlertDescription>{printError}</AlertDescription>
              </Alert>
            ) : null}

            <div
              data-testid="invoice-print-sheet"
              data-paper-width={paperWidth}
              className="thermal-receipt-sheet mx-auto space-y-2.5 rounded-[var(--radius-control-web)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-4 text-xs text-[var(--text-primary)] print:border-0 print:p-0 print:text-black"
            >
              {showReprintBanner ? (
                <div className="border border-dashed border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] py-1 text-center font-mono text-[11px] font-bold text-[var(--status-warning-fg)] print:border-black print:bg-white print:text-black">
                  *** REPRINT #{bannerPrintNumber} ***
                </div>
              ) : null}

              {/* Shop Header */}
              <div className="space-y-0.5 text-center">
                <p className="text-base font-bold text-[var(--text-primary)] print:text-black">
                  {data.tenantName}
                </p>
                {data.tenantNameSecondary ? (
                  <p className="font-myanmar text-xs font-semibold text-[var(--text-secondary)] print:text-black">
                    {data.tenantNameSecondary}
                  </p>
                ) : null}
                {data.shopTagline?.trim() &&
                !areEquivalentBilingualLabels(data.shopTagline, data.tenantNameSecondary) ? (
                  <p className="text-[11px] text-[var(--text-secondary)] print:text-neutral-700">
                    {data.shopTagline}
                  </p>
                ) : null}
                {data.receiptHeaderNote ? (
                  <p className="text-[11px] font-medium text-[var(--text-secondary)] print:text-black">
                    {data.receiptHeaderNote}
                  </p>
                ) : null}
                <p className="text-[11px] text-[var(--text-secondary)] print:text-neutral-700">
                  {data.branchCode} — {data.branchName}
                </p>
                {displayAddress ? (
                  <p className="text-[11px] text-[var(--text-secondary)] print:text-neutral-700">
                    {displayAddress}
                  </p>
                ) : null}
                {displayPhone ? (
                  <p className="text-[11px] text-[var(--text-secondary)] print:text-neutral-700">
                    Tel: {displayPhone}
                  </p>
                ) : null}
                {data.shopTaxId ? (
                  <p className="text-[11px] text-[var(--text-secondary)] print:text-neutral-700">
                    Tax ID: {data.shopTaxId}
                  </p>
                ) : null}
              </div>

              <div className="thermal-dashed-divider space-y-1 border-t border-dashed border-[var(--border-subtle)] pt-2 text-[11px]">
                <div className="flex justify-between gap-2">
                  <span>Invoice #:</span>
                  <span className="font-mono font-bold">
                    {data.invoiceNumber ?? data.originalInvoiceNumber ?? data.invoiceId}
                  </span>
                </div>
                <div className="flex justify-between gap-2">
                  <span>Date:</span>
                  <span className="font-mono">{new Date(data.issuedAt).toLocaleString()}</span>
                </div>
                {data.cashierName ? (
                  <div className="flex justify-between gap-2">
                    <span>Cashier:</span>
                    <span>{data.cashierName}</span>
                  </div>
                ) : null}
                <div className="flex justify-between gap-2">
                  <span>{r.customerLabel}:</span>
                  <span className="text-right font-medium">
                    {data.customerCode} — {data.customerName}
                  </span>
                </div>
                {data.customerPhone ? (
                  <div className="flex justify-between gap-2">
                    <span>Phone:</span>
                    <span className="font-mono">{data.customerPhone}</span>
                  </div>
                ) : null}
                {data.dueAt ? (
                  <div className="flex justify-between gap-2">
                    <span>Due Date:</span>
                    <span className="font-mono font-semibold">{data.dueAt.slice(0, 10)}</span>
                  </div>
                ) : null}
              </div>

              {/* Items Table */}
              <div className="thermal-dashed-divider border-t border-b border-dashed border-[var(--border-subtle)] py-2">
                <div className="mb-1 flex justify-between text-[10px] font-semibold text-[var(--text-muted)] uppercase print:text-black">
                  <span>Item</span>
                  <span>Total</span>
                </div>
                <ul className="space-y-1.5">
                  {data.items.map((item) => (
                    <li key={item.id} className="text-[11px]">
                      <div className="flex justify-between gap-2">
                        <span className="font-medium text-[var(--text-primary)] print:text-black">
                          {item.descriptionSnapshot}
                        </span>
                        <span className="shrink-0 font-mono font-semibold tabular-nums">
                          {formatMoneyDisplay(
                            item.lineTotal,
                            data.currencyScale,
                            data.defaultCurrency,
                          )}
                        </span>
                      </div>
                      <div className="font-mono text-[10px] text-[var(--text-secondary)] tabular-nums print:text-neutral-700">
                        {formatQuantityDisplay(item.quantity, data.quantityScale)} {item.unitCode} x{" "}
                        {formatMoneyDisplay(
                          item.actualUnitPrice,
                          data.currencyScale,
                          data.defaultCurrency,
                        )}
                      </div>
                    </li>
                  ))}
                </ul>
              </div>

              {/* Totals */}
              <div className="space-y-1 text-[11px]">
                <div className="flex justify-between">
                  <span>Subtotal</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(data.subtotal, data.currencyScale, data.defaultCurrency)}
                  </span>
                </div>
                {compareDecimal(data.discountTotal, "0") > 0 ? (
                  <div className="flex justify-between">
                    <span>Discount</span>
                    <span className="font-mono tabular-nums">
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
                    <span>Tax</span>
                    <span className="font-mono tabular-nums">
                      {formatMoneyDisplay(data.taxTotal, data.currencyScale, data.defaultCurrency)}
                    </span>
                  </div>
                ) : null}
                <div className="thermal-dashed-divider flex justify-between border-t border-dashed border-[var(--border-subtle)] pt-1 text-sm font-bold">
                  <span>Grand Total</span>
                  <span className="font-mono tabular-nums">
                    {formatMoneyDisplay(data.grandTotal, data.currencyScale, data.defaultCurrency)}
                  </span>
                </div>
              </div>

              {/* Payments */}
              <div className="thermal-dashed-divider space-y-1 border-t border-dashed border-[var(--border-subtle)] pt-2 text-[11px]">
                {data.payments.length > 0 ? (
                  data.payments.map((pay) => (
                    <div key={pay.paymentId} className="flex justify-between gap-2">
                      <span>
                        {localizeStatus(pay.paymentMethod)}
                        {pay.referenceNo ? ` (${pay.referenceNo})` : ""}
                      </span>
                      <span className="font-mono tabular-nums">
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
                    <span>Payment Terms</span>
                    <span>Credit Sale</span>
                  </div>
                )}

                {hasOutstandingBalance ? (
                  <div className="flex justify-between font-bold text-[var(--status-warning-fg)] print:text-black">
                    <span>Credit / Balance Due</span>
                    <span className="font-mono tabular-nums">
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
                <div className="rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] p-2 text-[10px] text-[var(--text-secondary)] print:border-neutral-400 print:bg-white print:text-black">
                  <p className="mb-0.5 flex items-center gap-1 font-semibold">
                    <Smartphone className="size-3 shrink-0" aria-hidden="true" />
                    <span>{r.walletReceiverHeading}</span>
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
                <div className="pt-4 text-[11px]">
                  <div className="border-t border-dashed border-[var(--text-muted)] pt-1 text-center print:border-black">
                    Customer Signature ({data.customerName})
                  </div>
                </div>
              ) : null}

              {data.notes ? (
                <p className="text-[10px] text-[var(--text-secondary)] print:text-neutral-700">
                  {r.notesLabel}: {data.notes}
                </p>
              ) : null}
              {data.footerNote ? (
                <p className="thermal-dashed-divider border-t border-dashed border-[var(--border-subtle)] pt-1.5 text-center text-[10px] text-[var(--text-muted)] print:text-black">
                  {data.footerNote}
                </p>
              ) : null}
            </div>

            <div className="print-hidden flex flex-wrap items-center justify-between gap-2 pt-1">
              <span className="text-xs text-[var(--text-muted)]">
                {effectivePrintCount > 0
                  ? `Printed ${effectivePrintCount} time(s)`
                  : "Original print (1st copy)"}
              </span>
              <div className="flex gap-2">
                <Button type="button" variant="outline" size="sm" onClick={onClose}>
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
                      ? "Preparing..."
                      : isReprintAttempt
                        ? "Reprint Invoice"
                        : r.printButton}
                  </span>
                </Button>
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
          title="Manager Approval — Invoice Reprint"
          description={`Authorize reprint #${bannerPrintNumber} for invoice ${data.invoiceNumber ?? data.invoiceId}.`}
          onApproved={(approval) => {
            logPrintMutation.mutate({ data, approvalToken: approval.approvalToken });
          }}
        />
      ) : null}
    </>
  );
}
