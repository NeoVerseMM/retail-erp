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
        <p className="text-sm text-[var(--status-danger-fg)]">{r.missingPermissionText}</p>
      ) : receiptQuery.isLoading ? (
        <p className="text-sm text-[var(--text-secondary)]">{r.loadingText}</p>
      ) : receiptQuery.isError ? (
        <p className="text-sm text-[var(--status-danger-fg)]">{receiptQuery.error.message}</p>
      ) : detail ? (
        <div
          data-testid="receipt-print-sheet"
          className="receipt-print-sheet space-y-3 text-xs sm:text-[13px] text-[var(--text-primary)] print:text-black"
        >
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
                !areEquivalentBilingualLabels(detail.shopTagline, detail.tenantNameSecondary) ? (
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
                    Tel: {displayPhone}
                  </p>
                ) : null}
                {detail.shopTaxId ? (
                  <p className="text-xs text-[var(--text-secondary)] print:text-neutral-700">
                    Reg / Tax: {detail.shopTaxId}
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
                  {new Date(detail.issuedAt).toLocaleString()}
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
              <p className="text-xs font-semibold text-[var(--text-muted)]">{r.customerLabel}</p>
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
