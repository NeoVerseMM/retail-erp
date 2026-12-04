"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal } from "@retail-erp/shared-utils";
import { formatMoneyDisplay } from "@/components/responsive-table";
import { Button } from "@/components/ui/button";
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
  readonly onOutOfStockSelect?: (item: ProductLookupItem) => void;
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
  onOutOfStockSelect,
  onClose,
}: PosBarcodePickerModalProps) {
  const { t, formatBilingualName } = useI18n();

  return (
    <ModalDialog
      open={open}
      onClose={onClose}
      title={t("pos.barcodeMatchesTitle", { code: queryCode })}
      description={t("pos.barcodeMatchesDesc")}
      maxWidthClassName="max-w-lg"
      testId="pos-barcode-picker-modal"
    >
      <div className="max-h-80 space-y-2 overflow-y-auto pr-0.5">
        {matches.map((item) => {
          const bilingual = formatBilingualName(item.name, item.nameSecondary);
          const defaultSale = resolveDefaultSaleUnit(item, currencyScale);
          const isOutOfStock =
            typeof item.branchQuantityOnHand === "string" &&
            compareDecimal(item.branchQuantityOnHand, "0") <= 0;
          return (
            <button
              key={item.id}
              type="button"
              data-testid={`pos-barcode-match-${item.id}`}
              aria-disabled={isOutOfStock || undefined}
              onClick={() => {
                if (isOutOfStock) {
                  onOutOfStockSelect?.(item);
                  return;
                }
                onSelect(item);
              }}
              className={`flex w-full items-center justify-between gap-3 rounded-[var(--radius-md)] border px-3 py-2.5 text-left transition-colors ${
                isOutOfStock
                  ? "cursor-not-allowed border-[var(--status-danger-border)]/50 bg-[var(--bg-surface-muted)]/60 opacity-70"
                  : "border-[var(--border-subtle)] bg-[var(--bg-surface)] hover:border-[var(--accent-soft-border)] hover:bg-[var(--accent-soft-bg)]"
              }`}
            >
              <div className="min-w-0 flex-1 space-y-0.5">
                <div className="flex flex-wrap items-center gap-1.5">
                  <span className="erp-type-caption font-mono font-semibold text-[var(--text-muted)]">
                    {item.sku}
                  </span>
                  {item.barcode ? (
                    <span className="erp-type-caption font-mono text-[var(--text-muted)]">
                      #{item.barcode}
                    </span>
                  ) : null}
                  {isOutOfStock ? (
                    <span className="erp-type-label rounded-[var(--radius-pill)] bg-[var(--status-danger-bg)] px-1.5 py-0.5 text-[var(--status-danger-fg)]">
                      {t("common.outOfStockLower")}
                    </span>
                  ) : null}
                </div>
                <p className="erp-type-body-strong text-[var(--text-primary)]">
                  {bilingual.primary}
                </p>
                {bilingual.secondary ? (
                  <p className="font-myanmar erp-type-caption text-[var(--text-secondary)]">
                    {bilingual.secondary}
                  </p>
                ) : null}
              </div>

              <div className="shrink-0 text-right">
                <p className="erp-type-body-strong font-bold text-[var(--text-primary)] tabular-nums">
                  {formatMoneyDisplay(defaultSale.unitPrice, currencyScale, currency)}
                  <span className="erp-type-caption ml-1 font-normal text-[var(--text-muted)]">
                    / {defaultSale.unitCode}
                  </span>
                </p>
                {typeof item.branchQuantityOnHand === "string" ? (
                  <p
                    className={`erp-type-caption tabular-nums ${
                      isOutOfStock
                        ? "font-semibold text-[var(--status-danger-fg)]"
                        : "text-[var(--text-secondary)]"
                    }`}
                  >
                    {t("pos.barcodeStockLabel", {
                      qty: formatQuantityDisplay(item.branchQuantityOnHand, quantityScale),
                      unit: item.baseUnitCode,
                    })}
                  </p>
                ) : null}
              </div>
            </button>
          );
        })}
      </div>
      <div className="flex justify-end pt-3">
        <Button
          type="button"
          variant="outline"
          size="sm"
          onClick={onClose}
          className="min-h-[max(1.75rem,var(--target-size))]"
        >
          {t("common.close")}
        </Button>
      </div>
    </ModalDialog>
  );
}
