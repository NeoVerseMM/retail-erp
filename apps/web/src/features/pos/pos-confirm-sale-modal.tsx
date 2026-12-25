"use client";

import { AlertTriangle, CheckCircle2, Printer } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Switch } from "@/components/ui/switch";
import { useI18n } from "@/i18n/i18n-provider";
import { formatMoneyDisplay } from "@/lib/money";

export interface PosConfirmSaleModalProps {
  readonly open: boolean;
  readonly isPending: boolean;
  readonly grandTotal: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly customerName: string;
  readonly itemsSummary: string;
  readonly paymentMethodSummary: string;
  readonly paidTotal: string;
  readonly changeDue: string | null;
  readonly balanceDue: string | null;
  readonly isSettledExact: boolean;
  readonly printReceipt: boolean;
  readonly onPrintReceiptChange: (checked: boolean) => void;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

/**
 * Mandatory Sale Confirmation Dialog shown when cashier clicks "Complete Sale & Print".
 * Gives a clear final checkpoint (Grand Total, Change Due, Payment Method, Print toggle)
 * before committing immutable stock deduction and invoice posting.
 */
export function PosConfirmSaleModal({
  open,
  isPending,
  grandTotal,
  currency,
  currencyScale,
  customerName,
  itemsSummary,
  paymentMethodSummary,
  paidTotal,
  changeDue,
  balanceDue,
  isSettledExact,
  printReceipt,
  onPrintReceiptChange,
  onClose,
  onConfirm,
}: PosConfirmSaleModalProps) {
  const { t } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={isPending ? () => undefined : onClose}
      title={t("pos.confirmSaleTitle")}
      maxWidthClassName="max-w-[26rem]"
      testId="pos-confirm-sale-modal"
    >
      <div className="space-y-4">
        {/* Hero Grand Total + Change / Settlement Badge */}
        <div className="rounded-[18px] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/75 px-4 py-4 text-center">
          <p className="erp-type-caption font-medium text-[var(--text-muted)]">
            {t("table.grandTotal")}
          </p>
          <p
            data-testid="pos-confirm-hero-total"
            className="erp-type-display-hero mt-1 text-[var(--text-primary)] tabular-nums"
          >
            {formatMoneyDisplay(grandTotal, currencyScale, "")}{" "}
            <span className="erp-type-caption font-semibold text-[var(--text-muted)]">
              {currency}
            </span>
          </p>

          {changeDue ? (
            <div
              data-testid="pos-confirm-change-pill"
              className="erp-type-label mt-2.5 inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-1 font-bold text-[var(--status-success-fg)] tabular-nums"
            >
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("pos.changeToReturn")}:</span>
              <span>{formatMoneyDisplay(changeDue, currencyScale, currency)}</span>
            </div>
          ) : isSettledExact ? (
            <div className="erp-type-label mt-2.5 inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-3 py-1 font-semibold text-[var(--status-success-fg)]">
              <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("pos.settledExact")}</span>
            </div>
          ) : balanceDue ? (
            <div className="erp-type-label mt-2.5 inline-flex items-center gap-1.5 rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-3 py-1 font-bold text-[var(--status-warning-fg)] tabular-nums">
              <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
              <span>{t("pos.balanceDue")}:</span>
              <span>{formatMoneyDisplay(balanceDue, currencyScale, currency)}</span>
            </div>
          ) : null}
        </div>

        {/* Receipt Summary Ledger */}
        <dl className="erp-type-table-cell space-y-2 rounded-[16px] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3.5 py-3">
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
            <dt className="min-w-0 text-[var(--text-secondary)]">{t("table.customer")}</dt>
            <dd className="min-w-0 max-w-full truncate font-semibold text-[var(--text-primary)]">
              {customerName}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
            <dt className="min-w-0 text-[var(--text-secondary)]">{t("pos.linesCol")}</dt>
            <dd className="min-w-0 font-semibold text-[var(--text-primary)] tabular-nums">
              {itemsSummary}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5">
            <dt className="min-w-0 text-[var(--text-secondary)]">{t("table.paymentMethod")}</dt>
            <dd className="min-w-0 max-w-full truncate text-right font-semibold text-[var(--text-primary)]">
              {paymentMethodSummary}
            </dd>
          </div>
          <div className="flex min-w-0 flex-wrap items-center justify-between gap-x-3 gap-y-0.5 border-t border-[var(--border-subtle)]/70 pt-2">
            <dt className="min-w-0 text-[var(--text-secondary)]">{t("pos.amountReceived")}</dt>
            <dd className="min-w-0 font-bold text-[var(--text-primary)] tabular-nums">
              {formatMoneyDisplay(paidTotal, currencyScale, currency)}
            </dd>
          </div>
        </dl>

        {/* Fast 120ms Liquid Glass Thermal Receipt Switch */}
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 px-3.5 py-2.5">
          <label htmlFor="pos-confirm-print-switch" className="min-w-0 flex-1 cursor-pointer">
            <span className="erp-type-table-cell flex items-center gap-1.5 font-semibold text-[var(--text-primary)]">
              <Printer
                className="size-3.5 shrink-0 text-[var(--text-secondary)]"
                aria-hidden="true"
              />
              <span>{t("pos.printReceiptLabel")}</span>
            </span>
            <span className="erp-type-helper-text block text-[var(--text-muted)]">
              {t("pos.printReceiptDesc")}
            </span>
          </label>
          <Switch
            id="pos-confirm-print-switch"
            data-testid="pos-confirm-print-toggle"
            checked={printReceipt}
            disabled={isPending}
            onCheckedChange={onPrintReceiptChange}
          />
        </div>

        <p className="erp-type-helper-text text-center text-[var(--text-muted)]">
          {t("pos.confirmSaleFinalNote")}
        </p>

        {/* Explicit Action Row */}
        <div className="grid grid-cols-1 gap-2 pt-0.5 sm:grid-cols-[1fr_1.45fr]">
          <Button
            type="button"
            variant="outline"
            disabled={isPending}
            data-testid="pos-confirm-sale-cancel-btn"
            onClick={onClose}
            className="min-h-10 rounded-[var(--radius-pill)]"
          >
            {t("pos.backToEdit")}
          </Button>
          <Button
            type="button"
            variant="default"
            disabled={isPending}
            data-testid="pos-confirm-sale-submit-btn"
            onClick={onConfirm}
            className="min-h-10 rounded-[var(--radius-pill)]"
          >
            {isPending
              ? t("pos.processing")
              : printReceipt
                ? t("pos.confirmAndPrintReceipt")
                : t("pos.confirmAndPostSale")}
          </Button>
        </div>
      </div>
    </ModalDialog>
  );
}
