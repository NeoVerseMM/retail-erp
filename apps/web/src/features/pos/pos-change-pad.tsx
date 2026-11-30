"use client";

import { formatMoneyDisplay } from "@/components/responsive-table";
import { useI18n } from "@/i18n/i18n-provider";
import { buildQuickCashTenderAmounts } from "./pos-helpers";

interface PosChangePadProps {
  readonly grandTotal: string;
  readonly currentCashAmount: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly onSelectTenderAmount: (amount: string) => void;
}

function formatCompactBill(amount: string, scale: number): string {
  const formatted = formatMoneyDisplay(amount, scale, "");
  return formatted.replace(/\.0+$/, "");
}

export function PosChangePad({
  grandTotal,
  currentCashAmount,
  currency,
  currencyScale,
  onSelectTenderAmount,
}: PosChangePadProps) {
  const { t } = useI18n();
  const quickAmounts = buildQuickCashTenderAmounts(grandTotal, currencyScale);
  // Index 0 is the exact grand total (already available via the inline Exact button).
  const billSuggestions = quickAmounts.slice(1);
  if (billSuggestions.length === 0) {
    return null;
  }

  return (
    <div data-testid="pos-cash-change-pad" className="space-y-1">
      <div className="flex items-center justify-between gap-1">
        <span className="text-[10.5px] font-medium text-[var(--text-muted)]">
          {t.modules.pos.quickCashBillsTitle} ({currency})
        </span>
      </div>

      <div className="flex flex-wrap gap-1">
        {billSuggestions.map((amount) => {
          const isSelected = currentCashAmount.trim() === amount;
          const formattedFull = formatMoneyDisplay(amount, currencyScale, currency);
          return (
            <button
              key={amount}
              type="button"
              title={formattedFull}
              aria-label={formattedFull}
              aria-pressed={isSelected}
              data-testid={`pos-quick-cash-btn-${amount}`}
              onClick={() => onSelectTenderAmount(amount)}
              className="erp-chip min-h-7 flex-1 justify-center px-2 py-0.5 font-mono text-[11px] font-semibold whitespace-nowrap tabular-nums"
            >
              {formatCompactBill(amount, currencyScale)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
