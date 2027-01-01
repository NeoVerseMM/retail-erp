"use client";

import { compareDecimal } from "@retail-erp/shared-utils";
import { AlertTriangle, CheckCircle2, Printer, User } from "lucide-react";
import { Button } from "@/components/ui/button";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { Switch } from "@/components/ui/switch";
import { myanmarScriptClassName } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";

export interface PosConfirmSaleLineItem {
  readonly key: string;
  readonly name: string;
  readonly quantity: string;
  readonly unitCode: string;
  readonly unitPrice: string;
  readonly discountType: "FIXED" | "PERCENTAGE" | null;
  readonly discountValue: string | null;
  readonly itemDiscountAmount: string;
  readonly lineTotal: string;
}

export interface PosConfirmSaleModalProps {
  readonly open: boolean;
  readonly isPending: boolean;
  readonly subtotal: string;
  readonly lineDiscountTotal: string;
  readonly invoiceDiscountAmount: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly customerName: string;
  readonly customerCode?: string | null;
  readonly items: readonly PosConfirmSaleLineItem[];
  readonly itemsSummary: string;
  readonly paymentMethodSummary: string;
  readonly saleNotes?: string | null;
  readonly paidTotal: string;
  readonly changeDue: string | null;
  readonly balanceDue: string | null;
  readonly isSettledExact: boolean;
  readonly printReceipt: boolean;
  readonly onPrintReceiptChange: (checked: boolean) => void;
  readonly onClose: () => void;
  readonly onConfirm: () => void;
}

function isPositiveDecimal(raw: string): boolean {
  try {
    return compareDecimal(raw, "0") > 0;
  } catch {
    return false;
  }
}

/**
 * Mandatory Sale Confirmation Dialog shown when cashier clicks "Complete Sale & Print".
 * Displays customer context, a scrollable itemized receipt preview (with per-item discounts),
 * complete financial breakdown (Subtotal, Item Discounts, Bill Discount, Tax, Grand Total,
 * Tendered & Change/AR), and a 1-tap thermal print switch before committing the sale.
 */
export function PosConfirmSaleModal({
  open,
  isPending,
  subtotal,
  lineDiscountTotal,
  invoiceDiscountAmount,
  discountTotal,
  taxTotal,
  grandTotal,
  currency,
  currencyScale,
  quantityScale,
  customerName,
  customerCode,
  items,
  itemsSummary,
  paymentMethodSummary,
  saleNotes,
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

  const hasLineDiscounts = isPositiveDecimal(lineDiscountTotal);
  const hasBillDiscount = isPositiveDecimal(invoiceDiscountAmount);
  const hasAnyDiscount = isPositiveDecimal(discountTotal);
  const hasTax = isPositiveDecimal(taxTotal);

  return (
    <ModalDialog
      open={open}
      onClose={isPending ? () => undefined : onClose}
      title={t("pos.confirmSaleTitle")}
      description={`${itemsSummary} · ${paymentMethodSummary}`}
      maxWidthClassName="max-w-[31rem]"
      testId="pos-confirm-sale-modal"
    >
      <div className="space-y-3">
        {/* Customer Context Strip */}
        <div className="flex min-w-0 items-center justify-between gap-2 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/75 px-3 py-2">
          <div className="flex min-w-0 items-center gap-2">
            <User className="size-4 shrink-0 text-[var(--text-secondary)]" aria-hidden="true" />
            <span
              className={`erp-type-body-strong min-w-0 truncate text-[var(--text-primary)] ${
                myanmarScriptClassName(customerName) ?? ""
              }`}
            >
              {customerName}
              {customerCode ? (
                <span className="erp-type-caption ml-1.5 font-mono font-normal text-[var(--text-muted)]">
                  ({customerCode})
                </span>
              ) : null}
            </span>
          </div>
          {isSettledExact ? (
            <span className="erp-type-caption inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-success-border)] bg-[var(--status-success-bg)] px-2 py-0.5 font-semibold text-[var(--status-success-fg)]">
              <CheckCircle2 className="size-3 shrink-0" aria-hidden="true" />
              <span>{t("pos.settledExact")}</span>
            </span>
          ) : balanceDue ? (
            <span className="erp-type-caption inline-flex shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] px-2 py-0.5 font-semibold text-[var(--status-warning-fg)]">
              <AlertTriangle className="size-3 shrink-0" aria-hidden="true" />
              <span>{t("documents.creditSaleLabel")}</span>
            </span>
          ) : null}
        </div>

        {/* Scrollable Itemized Line Preview */}
        {items.length > 0 ? (
          <div
            data-testid="pos-confirm-items-list"
            className="max-h-56 overflow-y-auto overscroll-contain rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]"
          >
            <ul className="divide-y divide-[var(--border-subtle)]/75">
              {items.map((item) => {
                const hasItemDisc = isPositiveDecimal(item.itemDiscountAmount);
                return (
                  <li
                    key={item.key}
                    className="flex min-w-0 items-start justify-between gap-3 px-3 py-2"
                  >
                    <div className="min-w-0 flex-1 space-y-0.5">
                      <p
                        className={`erp-type-table-cell truncate font-semibold text-[var(--text-primary)] ${
                          myanmarScriptClassName(item.name) ?? ""
                        }`}
                      >
                        {item.name}
                      </p>
                      <p className="erp-type-caption text-[var(--text-secondary)] tabular-nums">
                        {formatQuantityDisplay(item.quantity, quantityScale)} {item.unitCode} ×{" "}
                        {formatMoneyDisplay(item.unitPrice, currencyScale, currency)}
                      </p>
                      {hasItemDisc ? (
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
                    <span className="erp-type-body-strong shrink-0 text-right text-[var(--text-primary)] tabular-nums">
                      {formatMoneyDisplay(item.lineTotal, currencyScale, currency)}
                    </span>
                  </li>
                );
              })}
            </ul>
          </div>
        ) : null}

        {/* Financial Breakdown Card */}
        <dl className="erp-type-table-cell space-y-1.5 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/75 px-3.5 py-3 tabular-nums">
          <div className="flex min-w-0 items-baseline justify-between gap-3">
            <dt className="text-[var(--text-secondary)]">{t("table.subtotal")}</dt>
            <dd className="font-semibold text-[var(--text-primary)]">
              {formatMoneyDisplay(subtotal, currencyScale, currency)}
            </dd>
          </div>

          {hasLineDiscounts && hasBillDiscount ? (
            <>
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <dt className="text-[var(--text-secondary)]">{t("pos.itemDiscountsTotal")}</dt>
                <dd className="font-semibold text-[var(--status-warning-fg)]">
                  -{formatMoneyDisplay(lineDiscountTotal, currencyScale, currency)}
                </dd>
              </div>
              <div className="flex min-w-0 items-baseline justify-between gap-3">
                <dt className="text-[var(--text-secondary)]">{t("pos.billDiscountLabel")}</dt>
                <dd className="font-semibold text-[var(--status-warning-fg)]">
                  -{formatMoneyDisplay(invoiceDiscountAmount, currencyScale, currency)}
                </dd>
              </div>
            </>
          ) : hasAnyDiscount ? (
            <div className="flex min-w-0 items-baseline justify-between gap-3">
              <dt className="text-[var(--text-secondary)]">
                {hasLineDiscounts ? t("pos.itemDiscountsTotal") : t("pos.billDiscountLabel")}
              </dt>
              <dd className="font-semibold text-[var(--status-warning-fg)]">
                -{formatMoneyDisplay(discountTotal, currencyScale, currency)}
              </dd>
            </div>
          ) : null}

          {hasTax ? (
            <div className="flex min-w-0 items-baseline justify-between gap-3">
              <dt className="text-[var(--text-secondary)]">{t("table.tax")}</dt>
              <dd className="font-semibold text-[var(--text-primary)]">
                {formatMoneyDisplay(taxTotal, currencyScale, currency)}
              </dd>
            </div>
          ) : null}

          <div className="flex min-w-0 items-baseline justify-between gap-3 border-t border-[var(--border-subtle)] pt-2">
            <dt className="erp-type-body-strong text-[var(--text-primary)]">
              {t("table.grandTotal")}
            </dt>
            <dd
              data-testid="pos-confirm-hero-total"
              className="erp-type-financial-amount text-[var(--accent-interactive)]"
            >
              {formatMoneyDisplay(grandTotal, currencyScale, currency)}
            </dd>
          </div>

          <div className="flex min-w-0 items-baseline justify-between gap-3 pt-0.5">
            <dt className="text-[var(--text-secondary)]">
              {t("pos.amountReceived")} ({paymentMethodSummary})
            </dt>
            <dd className="font-semibold text-[var(--text-primary)]">
              {formatMoneyDisplay(paidTotal, currencyScale, currency)}
            </dd>
          </div>

          {changeDue ? (
            <div
              data-testid="pos-confirm-change-pill"
              className="flex min-w-0 items-baseline justify-between gap-3 pt-0.5 font-bold text-[var(--status-success-fg)]"
            >
              <dt className="inline-flex items-center gap-1">
                <CheckCircle2 className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("pos.changeToReturn")}</span>
              </dt>
              <dd>{formatMoneyDisplay(changeDue, currencyScale, currency)}</dd>
            </div>
          ) : balanceDue ? (
            <div className="flex min-w-0 items-baseline justify-between gap-3 pt-0.5 font-bold text-[var(--status-warning-fg)]">
              <dt className="inline-flex items-center gap-1">
                <AlertTriangle className="size-3.5 shrink-0" aria-hidden="true" />
                <span>{t("pos.balanceDue")}</span>
              </dt>
              <dd>{formatMoneyDisplay(balanceDue, currencyScale, currency)}</dd>
            </div>
          ) : null}
        </dl>

        {saleNotes?.trim() ? (
          <p className="erp-type-caption rounded-[var(--radius-sm)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1.5 text-[var(--text-secondary)]">
            <span className="font-semibold text-[var(--text-primary)]">{t("table.notes")}: </span>
            <span>{saleNotes.trim()}</span>
          </p>
        ) : null}

        {/* Thermal Receipt Print Switch */}
        <div className="flex min-w-0 items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/55 px-3.5 py-2.5">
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
