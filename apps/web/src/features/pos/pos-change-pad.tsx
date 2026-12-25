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
    <div data-testid="pos-cash-change-pad" className="space-y-1.5">
      <div className="flex min-w-0 flex-wrap items-center justify-between gap-1">
        <span className="erp-type-label min-w-0 break-words text-[var(--text-muted)]">
          {t("pos.quickCashBillsTitle")} ({currency})
        </span>
      </div>

      <div className="grid gap-1.5 [grid-template-columns:repeat(auto-fill,minmax(min(100%,5.5rem),1fr))]">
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
              className="pos-bill-pill erp-type-label inline-flex w-full min-w-0 items-center justify-center px-2.5 font-semibold whitespace-nowrap tabular-nums focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)]"
            >
              {formatCompactBill(amount, currencyScale)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
