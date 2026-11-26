"use client";

import type { components } from "@retail-erp/api-client";
import { Minus, Plus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { formatMoneyDisplay } from "@/lib/money";
import { computeDenominationLinesPreview, stepDenominationQuantity } from "./cash-helpers";

type CashDenominationDto = components["schemas"]["CashDenominationDto"];

interface DenominationCounterProps {
  readonly denominations: readonly CashDenominationDto[];
  readonly quantities: Readonly<Record<string, number>>;
  readonly onChange: (denominationValue: string, nextQuantity: number) => void;
  readonly currency: string;
  readonly currencyScale: number;
  readonly totalLabel: string;
  readonly helperNote?: string;
  readonly disabled?: boolean;
  readonly testIdPrefix?: string;
}

export function DenominationCounter({
  denominations,
  quantities,
  onChange,
  currency,
  currencyScale,
  totalLabel,
  helperNote,
  disabled = false,
  testIdPrefix = "denom",
}: DenominationCounterProps) {
  const activeDenoms = [...denominations]
    .filter((d) => d.isActive)
    .sort((a, b) => a.sortOrder - b.sortOrder);

  const preview = computeDenominationLinesPreview(activeDenoms, quantities, currencyScale);
  const lineTotalByValue = new Map(preview.lines.map((l) => [l.value, l.lineTotal]));

  return (
    <div className="space-y-2.5">
      {helperNote ? <p className="text-xs text-[var(--text-secondary)]">{helperNote}</p> : null}

      <div className="divide-y divide-[var(--border-subtle)] rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)]">
        {activeDenoms.map((denom) => {
          const qty = quantities[denom.value] ?? 0;
          const lineTotal = lineTotalByValue.get(denom.value) ?? "0";
          const formattedDenom = formatMoneyDisplay(denom.value, currencyScale, currency);

          return (
            <div
              key={denom.id}
              className="flex flex-wrap items-center justify-between gap-2 px-3 py-2"
            >
              <span className="min-w-[100px] font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formattedDenom}
              </span>

              <div className="flex items-center gap-1.5">
                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={disabled || qty <= 0}
                  data-testid={`${testIdPrefix}-dec-${denom.value}`}
                  aria-label={`Decrease ${formattedDenom} note count`}
                  onClick={() => onChange(denom.value, stepDenominationQuantity(qty, -1))}
                  className="size-10 shrink-0"
                >
                  <Minus className="size-4" aria-hidden="true" />
                </Button>

                <Input
                  type="number"
                  inputMode="numeric"
                  min={0}
                  max={100_000}
                  step={1}
                  disabled={disabled}
                  data-testid={`${testIdPrefix}-qty-${denom.value}`}
                  aria-label={`${formattedDenom} note count`}
                  value={qty === 0 ? "" : String(qty)}
                  placeholder="0"
                  onChange={(event) => {
                    const parsed = Number.parseInt(event.target.value, 10);
                    onChange(
                      denom.value,
                      Number.isNaN(parsed) ? 0 : Math.max(0, Math.min(100_000, parsed)),
                    );
                  }}
                  className="h-10 w-20 text-center font-mono text-sm tabular-nums"
                />

                <Button
                  type="button"
                  variant="outline"
                  size="icon"
                  disabled={disabled}
                  data-testid={`${testIdPrefix}-inc-${denom.value}`}
                  aria-label={`Increase ${formattedDenom} note count`}
                  onClick={() => onChange(denom.value, stepDenominationQuantity(qty, 1))}
                  className="size-10 shrink-0"
                >
                  <Plus className="size-4" aria-hidden="true" />
                </Button>
              </div>

              <span className="min-w-[110px] text-right font-mono text-sm font-semibold text-[var(--text-primary)] tabular-nums">
                {formatMoneyDisplay(lineTotal, currencyScale, currency)}
              </span>
            </div>
          );
        })}
      </div>

      <div className="erp-surface-subtle flex items-center justify-between gap-2 rounded-[var(--radius-md)] px-3.5 py-2.5">
        <span className="text-sm font-semibold text-[var(--text-secondary)]">{totalLabel}</span>
        <span
          data-testid={`${testIdPrefix}-total`}
          className="font-mono text-lg font-bold text-[var(--accent-interactive)] tabular-nums"
        >
          {formatMoneyDisplay(preview.totalAmount, currencyScale, currency)}
        </span>
      </div>
    </div>
  );
}
