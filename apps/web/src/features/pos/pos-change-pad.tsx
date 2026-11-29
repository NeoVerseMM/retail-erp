"use client";

import { formatMoneyDisplay } from "@/components/responsive-table";
import { formatMessage } from "@/i18n/helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { buildQuickCashTenderAmounts } from "./pos-helpers";

interface PosChangePadProps {
  readonly grandTotal: string;
  readonly currentCashAmount: string;
  readonly changeDue: string | null;
  readonly currency: string;
  readonly currencyScale: number;
  readonly onSelectTenderAmount: (amount: string) => void;
}

export function PosChangePad({
  grandTotal,
  currentCashAmount,
  changeDue,
  currency,
  currencyScale,
  onSelectTenderAmount,
}: PosChangePadProps) {
  const { t } = useI18n();
  const quickAmounts = buildQuickCashTenderAmounts(grandTotal, currencyScale);
  if (quickAmounts.length === 0) {
    return null;
  }

  return (
    <div data-testid="pos-cash-change-pad" className="space-y-1 pt-0.5">
      <div className="flex flex-wrap items-center justify-between gap-1">
        <span className="text-[11px] font-medium text-[var(--text-muted)]">
          {t.modules.pos.quickCashBillsTitle}
        </span>
        {changeDue ? (
          <span className="font-mono text-[11px] font-bold text-[var(--status-success-fg)] tabular-nums">
            {formatMessage(t.modules.pos.changePadDue, {
              amount: formatMoneyDisplay(changeDue, currencyScale, currency),
            })}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1">
        {quickAmounts.map((amount, idx) => {
          const isSelected = currentCashAmount.trim() === amount;
          const formattedAmount = formatMoneyDisplay(amount, currencyScale, currency);
          return (
            <button
              key={amount}
              type="button"
              aria-pressed={isSelected}
              data-testid={`pos-quick-cash-btn-${amount}`}
              onClick={() => onSelectTenderAmount(amount)}
              className="erp-chip min-h-7 px-2 py-0.5 font-mono text-[11px] font-semibold tabular-nums"
            >
              {idx === 0
                ? formatMessage(t.modules.pos.exactBillLabel, { amount: formattedAmount })
                : formattedAmount}
            </button>
          );
        })}
      </div>
    </div>
  );
}
