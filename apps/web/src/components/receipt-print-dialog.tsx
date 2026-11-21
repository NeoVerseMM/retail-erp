"use client";

import { useQuery } from "@tanstack/react-query";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";

interface ReceiptPrintDialogProps {
  readonly receiptId: string | null;
  readonly open: boolean;
  readonly onClose: () => void;
}

export function ReceiptPrintDialog({ receiptId, open, onClose }: ReceiptPrintDialogProps) {
  const { hasPermission } = useAuth();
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

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={detail ? `Receipt ${detail.receiptNumber}` : "Payment Receipt"}
      description={detail ? `${detail.tenantName} — ${detail.branchName}` : undefined}
    >
      {!canReadReceipts ? (
        <p className="text-sm text-red-700 dark:text-red-300">
          Missing receipts.read permission to view receipt.
        </p>
      ) : receiptQuery.isLoading ? (
        <p className="text-sm text-slate-600 dark:text-slate-300">Loading printable receipt...</p>
      ) : receiptQuery.isError ? (
        <p className="text-sm text-red-700 dark:text-red-300">{receiptQuery.error.message}</p>
      ) : detail ? (
        <div className="receipt-print-sheet space-y-4 text-sm text-slate-800 dark:text-slate-200 print:text-slate-900">
          <div className="rounded-md border border-slate-200 bg-slate-50 p-4 dark:border-slate-700 dark:bg-slate-800/60 print:border-slate-300 print:bg-white">
            <div className="flex flex-wrap items-start justify-between gap-2">
              <div>
                <p className="text-base font-bold text-slate-900 dark:text-slate-50 print:text-slate-900">
                  {detail.tenantName}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {detail.branchCode} — {detail.branchName}
                </p>
                {detail.branchAddress ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    {detail.branchAddress}
                  </p>
                ) : null}
                {detail.branchPhone ? (
                  <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                    Tel: {detail.branchPhone}
                  </p>
                ) : null}
              </div>
              <div className="text-right">
                <p className="font-mono font-semibold text-slate-900 dark:text-slate-50 print:text-slate-900">
                  {detail.receiptNumber}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  Payment: {detail.paymentNumber}
                </p>
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  {new Date(detail.issuedAt).toLocaleString()}
                </p>
                {detail.paymentStatus === "REVERSED" ? (
                  <span className="mt-1 inline-block rounded bg-red-100 px-2 py-0.5 text-xs font-semibold text-red-800 dark:bg-red-950/70 dark:text-red-200">
                    REVERSED
                  </span>
                ) : null}
              </div>
            </div>
          </div>

          <div className="grid gap-2 sm:grid-cols-2">
            <div>
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Customer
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
              <p className="text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
                Payment Method
              </p>
              <p className="font-medium text-slate-900 dark:text-slate-100 print:text-slate-900">
                {detail.paymentMethod}
              </p>
              {detail.referenceNo ? (
                <p className="text-xs text-slate-600 dark:text-slate-300 print:text-slate-700">
                  Ref: {detail.referenceNo}
                </p>
              ) : null}
            </div>
          </div>

          <div className="border-t border-b border-slate-200 py-3 dark:border-slate-700">
            <p className="mb-2 text-xs font-semibold uppercase text-slate-500 dark:text-slate-400">
              Allocated Invoices
            </p>
            {detail.allocatedInvoices.length === 0 ? (
              <p className="text-xs text-slate-600 dark:text-slate-300">
                Recorded as unallocated store credit.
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
                      {alloc.reversedAt ? " (Reversed)" : ""}
                    </span>
                    <span className="tabular-nums font-mono font-medium">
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
            <span>Total Paid</span>
            <span className="tabular-nums font-mono">
              {formatMoneyDisplay(detail.amount, detail.currencyScale, detail.defaultCurrency)}
            </span>
          </div>

          {detail.notes ? (
            <p className="text-xs text-slate-600 dark:text-slate-300">Notes: {detail.notes}</p>
          ) : null}
          {detail.footerNote ? (
            <p className="border-t border-slate-200 pt-2 text-center text-xs text-slate-500 dark:border-slate-700 dark:text-slate-400">
              {detail.footerNote}
            </p>
          ) : null}

          <div className="print-hidden flex justify-end gap-2 pt-2">
            <Button type="button" variant="outline" size="sm" onClick={onClose}>
              Done
            </Button>
            <Button type="button" size="sm" onClick={() => window.print()}>
              Print Receipt
            </Button>
          </div>
        </div>
      ) : null}
    </ModalDialog>
  );
}
