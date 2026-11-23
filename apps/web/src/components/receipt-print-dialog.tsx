"use client";

import { useQuery } from "@tanstack/react-query";
import { Smartphone } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { useI18n } from "@/i18n/i18n-provider";
import { areEquivalentBilingualLabels } from "@/i18n/helpers";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

interface ReceiptPrintDialogProps {
  readonly receiptId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function ReceiptPrintDialog({ receiptId, open, onClose }: ReceiptPrintDialogProps) {
  const { hasPermission } = useAuth();
  const { t, localizeStatus } = useI18n();
  const r = t.receipt;
  const canReadReceipts = hasPermission("receipts.read");

  const receiptQuery = useQuery({
    queryKey: ["receipt-detail", receiptId],
    enabled: open && Boolean(receiptId) && canReadReceipts,
    queryFn: async () => {
      const { data, error } = await apiClient.GET("/api/v1/receipts/{id}", {
        params: { path: { id: receiptId! } },
      });
      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to load receipt detail."));
      }
      return data;
    },
  });

  const detail = receiptQuery.data;
  const displayAddress = detail?.shopAddress || detail?.branchAddress;
  const displayPhone = detail?.shopPhone || detail?.branchPhone;
  const hasWallets = Boolean(detail?.kbzPayPhone || detail?.wavePayPhone);

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={detail ? `${r.receiptPrefix} ${detail.receiptNumber}` : r.modalTitleFallback}
      description={detail ? `${detail.tenantName} — ${detail.branchName}` : undefined}
    >
      {!canReadReceipts ? (
        <p className="text-sm text-red-700 dark:text-red-300">{r.missingPermissionText}</p>
      ) : receiptQuery.isLoading ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">{r.loadingText}</p>
      ) : receiptQuery.isError ? (
        <p className="text-sm text-red-700 dark:text-red-300">{receiptQuery.error.message}</p>
      ) : detail ? (
        <div
          data-testid="receipt-print-sheet"
          className="receipt-print-sheet space-y-3 text-xs sm:text-[13px] text-slate-800 dark:text-slate-200 print:text-slate-900"
        >
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-0.5">
                <p className="text-base font-bold text-slate-900 dark:text-slate-50 print:text-slate-900">
                  {detail.tenantName}
                </p>
                {detail.tenantNameSecondary ? (
                  <p className="font-myanmar text-xs font-semibold text-slate-700 dark:text-slate-200 print:text-slate-800">
                    {detail.tenantNameSecondary}
                  </p>
                ) : null}
                {detail.shopTagline?.trim() &&
                !areEquivalentBilingualLabels(detail.shopTagline, detail.tenantNameSecondary) ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    {detail.shopTagline}
                  </p>
                ) : null}
                {detail.receiptHeaderNote ? (
                  <p className="mt-1 inline-block rounded bg-white/80 px-2 py-0.5 text-xs font-medium text-slate-700 dark:bg-slate-900/70 dark:text-slate-200 print:bg-slate-100 print:text-slate-800">
                    {detail.receiptHeaderNote}
                  </p>
                ) : null}
                <p className="pt-1 text-xs font-medium text-slate-700 dark:text-slate-300 print:text-slate-700">
                  {detail.branchCode} — {detail.branchName}
                </p>
                {displayAddress ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    {displayAddress}
                  </p>
                ) : null}
                {displayPhone ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    Tel: {displayPhone}
                  </p>
                ) : null}
                {detail.shopTaxId ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    Reg / Tax: {detail.shopTaxId}
                  </p>
                ) : null}
                {detail.shopFacebookPage ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    {detail.shopFacebookPage}
                  </p>
                ) : null}
              </div>

              <div className="text-right">
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-50 print:text-slate-900">
                  {detail.receiptNumber}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {r.paymentLabel}: {detail.paymentNumber}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {new Date(detail.issuedAt).toLocaleString()}
                </p>
                {detail.paymentStatus === "REVERSED" ? (
                  <span className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-200">
                    {r.reversedTag}
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                {r.customerLabel}
              </p>
              <p className="font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                {detail.customerCode} — {detail.customerName}
              </p>
              {detail.customerPhone ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {detail.customerPhone}
                </p>
              ) : null}
            </div>
            <div className="sm:text-right">
              <p className="text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
                {r.paymentMethodLabel}
              </p>
              <p className="font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                {localizeStatus(detail.paymentMethod)}
              </p>
              {detail.referenceNo ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {r.referenceLabel}: {detail.referenceNo}
                </p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-b border-[var(--border-subtle)] py-2.5 print:border-slate-300">
            <p className="mb-2 text-xs font-semibold tracking-wider text-slate-500 uppercase dark:text-slate-400">
              {r.allocatedInvoicesLabel}
            </p>
            {detail.allocatedInvoices.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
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

          <div className="flex items-center justify-between text-base font-bold text-slate-900 dark:text-slate-50 print:text-slate-900">
            <span>{r.totalPaidLabel}</span>
            <span className="font-mono tabular-nums">
              {formatMoneyDisplay(detail.amount, detail.currencyScale, detail.defaultCurrency)}
            </span>
          </div>

          {hasWallets ? (
            <div className="rounded-md border border-slate-200 bg-slate-50/70 p-2.5 text-xs text-slate-700 dark:border-slate-700 dark:bg-slate-800/50 dark:text-slate-200 print:border-slate-300 print:bg-white print:text-slate-800">
              <p className="mb-1 flex items-center gap-1.5 font-semibold text-slate-800 dark:text-slate-100 print:text-slate-900">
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
            <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
              {r.notesLabel}: {detail.notes}
            </p>
          ) : null}
          {detail.footerNote ? (
            <p className="border-t border-slate-200 pt-2 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400 print:border-slate-300 print:text-slate-700">
              {detail.footerNote}
            </p>
          ) : null}

          <div className="print-hidden flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              {r.doneButton}
            </Button>
            <Button type="button" size="sm" onClick={() => window.print()}>
              {r.printButton}
            </Button>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
