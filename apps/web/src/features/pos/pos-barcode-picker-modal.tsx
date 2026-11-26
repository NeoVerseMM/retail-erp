"use client";

import type { components } from "@retail-erp/api-client";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { ModalDialog } from "@/components/ui/modal-dialog";
import { resolveDefaultSaleUnit } from "@/features/pos/pos-helpers";
import { useI18n } from "@/i18n/i18n-provider";
import { formatQuantityDisplay } from "@/lib/money";

export type ProductLookupItem = components["schemas"]["ProductLookupItemDto"];

interface PosBarcodePickerModalProps {
  readonly open: boolean;
  readonly queryCode: string;
  readonly matches: readonly ProductLookupItem[];
  readonly currency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly onSelect: (item: ProductLookupItem) => void;
  readonly onClose: () => void;
}

export function PosBarcodePickerModal({
  open,
  queryCode,
  matches,
  currency,
  currencyScale,
  quantityScale,
  onSelect,
  onClose,
}: PosBarcodePickerModalProps) {
  const { formatBilingualName } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={`Matches for "${queryCode}"`}
      description="Multiple products matched this code. Tap one to add it to the active cart."
      maxWidthClassName="max-w-lg"
      testId="pos-barcode-picker-modal"
    >
      <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
        {matches.map((item) => {
          const bilingual = formatBilingualName(item.name, item.nameSecondary);
          const defaultSale = resolveDefaultSaleUnit(item, currencyScale);
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`pos-barcode-match-${item.id}`}
              onClick={() => onSelect(item)}
              className="flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-2.5 text-left transition-colors hover:border-[var(--accent-primary)] hover:bg-[var(--accent-soft-bg)]"
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="rounded-[var(--radius-xs)] bg-[var(--bg-surface-muted)] px-1.5 py-0.5 font-mono text-[10px] font-semibold text-[var(--text-secondary)]">
                    {item.sku}
                  </span>
                  {item.barcode ? (
                    <span className="font-mono text-[10px] text-[var(--text-muted)]">
                      #{item.barcode}
                    </span>
                  ) : null}
                </div>
                <p className="text-xs font-semibold text-[var(--text-primary)]">
                  {bilingual.primary}
                </p>
                {bilingual.secondary ? (
                  <p className="font-myanmar text-[11px] text-[var(--text-secondary)]">
                    {bilingual.secondary}
                  </p>
                ) : null}
              </div>

              <div className="shrink-0 text-right">
                <p className="font-mono text-xs font-bold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(defaultSale.unitPrice, currencyScale, currency)}
                  <span className="ml-1 text-[10px] font-normal text-[var(--text-muted)]">
                    / {defaultSale.unitCode}
                  </span>
                </p>
                {typeof item.branchQuantityOnHand === "string" ? (
                  <p className="font-mono text-[10px] text-[var(--text-secondary)] tabular-nums">
                    Stock: {formatQuantityDisplay(item.branchQuantityOnHand, quantityScale)}{" "}
                    {item.baseUnitCode}
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
    </ModalDialog>
  );
}
