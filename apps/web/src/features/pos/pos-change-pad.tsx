"use client";

import { formatMoneyDisplay } from "@/components/responsive-table";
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
  const quickAmounts = buildQuickCashTenderAmounts(grandTotal, currencyScale);
  if (quickAmounts.length === 0) {
    return null;
  }

  return (
    <div
      data-testid="pos-cash-change-pad"
      className="space-y-1.5 rounded-[var(--radius-control)] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] px-2.5 py-2"
    >
      <div className="flex flex-wrap items-center justify-between gap-1.5">
        <span className="text-[11px] font-semibold text-[var(--text-secondary)]">
          Quick Cash Bills
        </span>
        {changeDue ? (
          <span className="font-mono text-[11px] font-bold text-[var(--status-success-fg)] tabular-nums">
            Change: {formatMoneyDisplay(changeDue, currencyScale, currency)}
          </span>
        ) : null}
      </div>

      <div className="flex flex-wrap gap-1.5">
        {quickAmounts.map((amount, idx) => {
          const isSelected = currentCashAmount.trim() === amount;
          return (
            <button
              key={amount}
              type="button"
              data-testid={`pos-quick-cash-btn-${amount}`}
              onClick={() => onSelectTenderAmount(amount)}
              className={`min-h-[34px] rounded-[var(--radius-pill)] border px-2.5 py-1 font-mono text-[11px] font-semibold tabular-nums transition-colors ${
                isSelected
                  ? "border-[var(--accent-primary)] bg-[var(--accent-primary)] text-[var(--accent-primary-ink)]"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-primary)] hover:bg-[var(--bg-surface-elevated)]"
              }`}
            >
              {idx === 0
                ? `Exact (${formatMoneyDisplay(amount, currencyScale, currency)})`
                : formatMoneyDisplay(amount, currencyScale, currency)}
            </button>
          );
        })}
      </div>
    </div>
  );
}
