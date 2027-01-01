"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, normalizeMyanmarDigits } from "@retail-erp/shared-utils";
import { Minus, Pencil, Plus, Tag, Trash2, X } from "lucide-react";
import { memo, useCallback, useMemo, useRef, useState, type PointerEvent } from "react";
import { GlassSelect, type GlassSelectOption } from "@/components/liquid-glass";
import { Label } from "@/components/ui/label";
import type { ProductLookupItem } from "@/features/pos/pos-barcode-picker-modal";
import {
  computeNegotiatedDiscountPercent,
  resolveProductUnitPrice,
  stepQuantity,
  type CartProductStockIssue,
} from "@/features/pos/pos-helpers";
import { myanmarScriptClassName } from "@/i18n/helpers";
import {
  formatConversionFactorDisplay,
  formatMoneyDisplay,
  formatQuantityDisplay,
} from "@/lib/money";

export interface PosCartLineData {
  readonly key: string;
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
  readonly discountType?: "" | "FIXED" | "PERCENTAGE";
  readonly discountValue?: string;
}

type PosProductSummary = components["schemas"]["ProductSummaryDto"] | ProductLookupItem;
type PosUnitItem = components["schemas"]["UnitItemDto"];
type PosPreviewLine = components["schemas"]["CalculateSalesCartResponseDto"]["lines"][number];

const SWIPE_SNAP_OFFSET = -96;
const SWIPE_OPEN_THRESHOLD = -48;
const SWIPE_FULL_DELETE_THRESHOLD = -160;
const SWIPE_MAX_DRAG = -232;

function isQtyAtOrBelowOne(raw: string): boolean {
  const trimmed = raw.trim();
  if (!trimmed) {
    return false;
  }
  try {
    return compareDecimal(trimmed, "1") <= 0;
  } catch {
    return false;
  }
}

function formatCompactPrice(raw: string, scale: number): string {
  return formatMoneyDisplay(raw, scale, "").replace(/\.00$/, "");
}

export interface PosCartLineItemProps {
  readonly row: PosCartLineData;
  readonly index: number;
  readonly product: PosProductSummary | undefined;
  readonly baseUnitOption: PosUnitItem | undefined;
  readonly matchedPreviewLine: PosPreviewLine | undefined;
  readonly lineStockIssue: CartProductStockIssue | undefined;
  readonly currency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly isEditing: boolean;
  readonly isSwipedOpen: boolean;
  readonly labels: {
    readonly deleteAction: string;
    readonly doneAction: string;
    readonly loadingAction: string;
    readonly quantityCol: string;
    readonly unitCol: string;
    readonly unitPriceLabel: string;
    readonly catalogPriceLabel: string;
    readonly editLineDetails: string;
    readonly itemDiscountLabel: string;
    readonly itemDiscountAmountShort: string;
    readonly itemDiscountPercentShort: string;
    readonly clearItemDiscount: string;
    readonly removeLineLabel: string;
    readonly decreaseQtyLabel: string;
    readonly increaseQtyLabel: string;
    readonly outOfStockCue: string;
    readonly insufficientStockCue: string;
  };
  readonly onToggleEdit: (key: string) => void;
  readonly onSwipeOpenChange: (key: string | null) => void;
  readonly onUpdateLine: (key: string, patch: Partial<PosCartLineData>) => void;
  readonly onRemoveLine: (key: string) => void;
}

export const PosCartLineItem = memo(function PosCartLineItem({
  row,
  index,
  product,
  baseUnitOption,
  matchedPreviewLine,
  lineStockIssue,
  currency,
  currencyScale,
  quantityScale,
  isEditing,
  isSwipedOpen,
  labels,
  onToggleEdit,
  onSwipeOpenChange,
  onUpdateLine,
  onRemoveLine,
}: PosCartLineItemProps) {
  const dragStateRef = useRef<{
    active: boolean;
    lockedHorizontal: boolean;
    startX: number;
    startY: number;
    baseOffset: number;
    currentOffset: number;
  }>({
    active: false,
    lockedHorizontal: false,
    startX: 0,
    startY: 0,
    baseOffset: 0,
    currentOffset: 0,
  });

  const [dragOffset, setDragOffset] = useState<number | null>(null);
  const isDragging = dragOffset !== null;
  const effectiveOffset = dragOffset ?? (isSwipedOpen ? SWIPE_SNAP_OFFSET : 0);
  const isFullCommit = effectiveOffset < SWIPE_FULL_DELETE_THRESHOLD;

  const isSelected = Boolean(row.productId && product);
  const effectiveUnitId = row.unitId || product?.baseUnitId || "";

  const catalogPriceForUnit = product
    ? resolveProductUnitPrice(product, effectiveUnitId, currencyScale)
    : "0";

  const negotiatedPct = computeNegotiatedDiscountPercent(catalogPriceForUnit, row.actualUnitPrice);

  const productName = product ? product.name.trim().normalize("NFC") : null;

  const activeUnitCode = useMemo(() => {
    if (!product) {
      return "";
    }
    if (effectiveUnitId === product.baseUnitId) {
      return baseUnitOption?.code ?? product.baseUnitCode;
    }
    const conv = (product.unitConversions ?? []).find((c) => c.unitId === effectiveUnitId);
    return conv?.unitCode ?? baseUnitOption?.code ?? product.baseUnitCode;
  }, [baseUnitOption?.code, effectiveUnitId, product]);

  const uomOptions = useMemo<readonly GlassSelectOption[]>(() => {
    if (!product) {
      return [];
    }
    const baseLabel = baseUnitOption?.code ?? product.baseUnitCode;
    return [
      { value: product.baseUnitId, label: baseLabel },
      ...(product.unitConversions ?? []).map((conv) => ({
        value: conv.unitId,
        label: `${conv.unitCode} ×${formatConversionFactorDisplay(conv.factorToBase)}`,
      })),
    ];
  }, [baseUnitOption?.code, product]);

  const displayUnitPrice = formatCompactPrice(
    row.actualUnitPrice.trim() || catalogPriceForUnit || "0",
    currencyScale,
  );
  const activeLineDiscountType = row.discountType ?? "";
  const activeLineDiscountValue = row.discountValue ?? "";
  const hasLineDiscountInput = Boolean(activeLineDiscountType && activeLineDiscountValue.trim());
  const previewItemDiscountAmount = matchedPreviewLine?.itemDiscountAmount ?? "0.00";
  const hasAppliedItemDiscount = (() => {
    try {
      return compareDecimal(previewItemDiscountAmount, "0") > 0;
    } catch {
      return false;
    }
  })();
  const lineDiscountChipText = (() => {
    if (!hasLineDiscountInput) {
      return null;
    }
    if (activeLineDiscountType === "PERCENTAGE") {
      return `-${activeLineDiscountValue.trim()}%`;
    }
    return `-${formatCompactPrice(activeLineDiscountValue.trim(), currencyScale)}`;
  })();
  const isAtMinQty = isQtyAtOrBelowOne(row.quantity);

  const handlePointerDown = useCallback(
    (event: PointerEvent<HTMLDivElement>) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("button, input, select, [role='combobox']")) {
        return;
      }
      if (event.pointerType === "mouse" && event.button !== 0) {
        return;
      }
      dragStateRef.current = {
        active: true,
        lockedHorizontal: false,
        startX: event.clientX,
        startY: event.clientY,
        baseOffset: isSwipedOpen ? SWIPE_SNAP_OFFSET : 0,
        currentOffset: isSwipedOpen ? SWIPE_SNAP_OFFSET : 0,
      };
    },
    [isSwipedOpen],
  );

  const handlePointerMove = useCallback((event: PointerEvent<HTMLDivElement>) => {
    const state = dragStateRef.current;
    if (!state.active) {
      return;
    }
    const dx = event.clientX - state.startX;
    const dy = event.clientY - state.startY;
    if (!state.lockedHorizontal) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) {
        state.active = false;
        return;
      }
      if (Math.abs(dx) > 8) {
        state.lockedHorizontal = true;
        try {
          event.currentTarget.setPointerCapture(event.pointerId);
        } catch {
          // Pointer capture unsupported in synthetic pointer environments.
        }
      } else {
        return;
      }
    }
    const next = Math.min(0, Math.max(SWIPE_MAX_DRAG, state.baseOffset + dx));
    state.currentOffset = next;
    setDragOffset(next);
  }, []);

  const finishDrag = useCallback(() => {
    const state = dragStateRef.current;
    if (!state.active) {
      return;
    }
    state.active = false;
    const wasHorizontal = state.lockedHorizontal;
    const finalOffset = state.currentOffset;
    setDragOffset(null);

    if (!wasHorizontal) {
      if (isSwipedOpen) {
        onSwipeOpenChange(null);
      }
      return;
    }

    if (finalOffset < SWIPE_FULL_DELETE_THRESHOLD) {
      onSwipeOpenChange(null);
      onRemoveLine(row.key);
    } else if (finalOffset < SWIPE_OPEN_THRESHOLD) {
      onSwipeOpenChange(row.key);
    } else {
      if (isSwipedOpen) {
        onSwipeOpenChange(null);
      }
    }
  }, [isSwipedOpen, onRemoveLine, onSwipeOpenChange, row.key]);

  if (!isSelected || !product || !productName) {
    return (
      <div
        data-testid={`pos-cart-line-${index}`}
        className="erp-cart-line-enter flex min-w-0 items-center justify-between gap-2 px-3 py-2.5"
      >
        <span className="erp-type-helper-text min-w-0 flex-1 truncate text-[var(--text-muted)]">
          {labels.loadingAction}
        </span>
        <button
          type="button"
          aria-label={labels.removeLineLabel}
          title={labels.removeLineLabel}
          onClick={() => onRemoveLine(row.key)}
          className="erp-compact-hit inline-flex size-6 shrink-0 items-center justify-center rounded-[var(--radius-circle)] text-[var(--text-muted)]/70 transition-colors hover:bg-[var(--status-danger-bg)] hover:text-[var(--status-danger-fg)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
        >
          <X className="size-3.5 shrink-0" aria-hidden="true" />
        </button>
      </div>
    );
  }

  return (
    <div
      data-testid={`pos-cart-line-${index}`}
      data-swiped={isSwipedOpen ? "true" : undefined}
      data-swipe-active={isSwipedOpen || isDragging ? "true" : undefined}
      data-full-commit={isFullCommit ? "true" : undefined}
      className="erp-cart-line-enter pos-swipe-wrapper pos-cart-card-shell min-w-0 scroll-my-1"
    >
      {/* Revealed Vela Solid Crimson Delete Rail */}
      <div className="pos-swipe-delete-rail" aria-hidden={!isSwipedOpen && !isDragging}>
        <button
          type="button"
          tabIndex={isSwipedOpen ? 0 : -1}
          data-testid={`pos-line-swipe-delete-${index}`}
          aria-label={labels.removeLineLabel}
          onClick={() => onRemoveLine(row.key)}
          className="pos-swipe-delete-pill"
        >
          <Trash2 className="size-3.5 shrink-0" aria-hidden="true" />
          <span>{labels.deleteAction}</span>
        </button>
      </div>

      {/* Foreground Draggable Vela Cart Line Surface Card */}
      <div
        data-dragging={isDragging ? "true" : undefined}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={finishDrag}
        onPointerCancel={finishDrag}
        style={{
          transform: effectiveOffset !== 0 ? `translateX(${effectiveOffset}px)` : undefined,
        }}
        className={`pos-cart-line-surface pos-cart-card min-w-0 px-2.5 py-2 ${
          lineStockIssue ? "border-[var(--status-danger-border)] bg-[var(--status-danger-bg)]/35" : ""
        }`}
      >
        {/* Row 1: Product Name + Royal Indigo Tabular Line Total (Vela _CartLineTile) */}
        <div className="flex min-w-0 items-baseline justify-between gap-2">
          <p
            title={`${product.sku} — ${productName}`}
            className={`pos-cart-title min-w-0 flex-1 truncate font-semibold text-[var(--text-primary)] ${
              myanmarScriptClassName(productName) ?? ""
            }`}
          >
            {productName}
          </p>
          {matchedPreviewLine ? (
            <span className="erp-type-table-cell shrink-0 font-bold whitespace-nowrap text-[var(--accent-interactive)] tabular-nums">
              {formatMoneyDisplay(matchedPreviewLine.lineTotal, currencyScale, "")}{" "}
              <span className="erp-type-caption font-semibold text-current opacity-85">
                {currency}
              </span>
            </span>
          ) : null}
        </div>

        {/* Row 2: Price/UOM Pill + Quick Item Discount Chip + Vela Sculpted Quantity Stepper */}
        <div className="mt-1.5 flex min-w-0 items-center justify-between gap-1.5">
          <div className="flex min-w-0 flex-wrap items-center gap-1">
            <button
              type="button"
              data-testid={`pos-line-edit-${index}`}
              aria-expanded={isEditing}
              aria-label={`${labels.editLineDetails} #${index + 1}`}
              title={`${labels.catalogPriceLabel}: ${formatMoneyDisplay(catalogPriceForUnit, currencyScale, currency)}`}
              onClick={() => onToggleEdit(row.key)}
              className={`erp-type-caption inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] min-w-0 items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] ${
                negotiatedPct
                  ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)] font-semibold text-[var(--accent-interactive)]"
                  : isEditing
                    ? "border-[var(--accent-interactive)] bg-[var(--bg-surface-muted)] font-semibold text-[var(--text-primary)]"
                    : "border-transparent bg-[var(--bg-surface-muted)] font-medium text-[var(--text-secondary)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
              }`}
            >
              <span className="min-w-0 truncate tabular-nums">
                {displayUnitPrice} / {activeUnitCode}
              </span>
              {negotiatedPct ? (
                <span className="shrink-0 tabular-nums">-{negotiatedPct}%</span>
              ) : (
                <Pencil className="size-2.5 shrink-0 opacity-65" aria-hidden="true" />
              )}
            </button>

            <button
              type="button"
              data-testid={`pos-line-discount-trigger-${index}`}
              aria-expanded={isEditing}
              aria-label={`${labels.itemDiscountLabel} #${index + 1}`}
              title={
                hasAppliedItemDiscount
                  ? `${labels.itemDiscountLabel}: -${formatMoneyDisplay(previewItemDiscountAmount, currencyScale, currency)}`
                  : labels.itemDiscountLabel
              }
              onClick={() => onToggleEdit(row.key)}
              className={`erp-type-caption inline-flex min-h-[max(var(--control-height-sm),var(--target-size))] shrink-0 items-center gap-1 rounded-[var(--radius-pill)] border px-2 py-0.5 tabular-nums transition-colors focus-visible:outline-2 focus-visible:outline-offset-1 focus-visible:outline-[var(--focus-ring)] ${
                lineDiscountChipText
                  ? "border-[var(--status-warning-border)] bg-[var(--status-warning-bg)] font-semibold text-[var(--status-warning-fg)]"
                  : "border-transparent bg-[var(--bg-surface-muted)] font-medium text-[var(--text-muted)] hover:border-[var(--border-subtle)] hover:text-[var(--text-primary)]"
              }`}
            >
              <Tag className="size-2.5 shrink-0" aria-hidden="true" />
              <span>{lineDiscountChipText ?? labels.itemDiscountPercentShort}</span>
            </button>
          </div>

          {/* Vela Sculpted Quantity Stepper */}
          <div
            className="pos-qty-capsule ml-auto shrink-0"
            role="group"
            aria-label={labels.quantityCol}
          >
            <Label htmlFor={`pos-qty-${row.key}`} className="sr-only">
              {labels.quantityCol} #{index + 1}
            </Label>
            <button
              type="button"
              data-testid={`pos-qty-dec-${index}`}
              aria-label={isAtMinQty ? labels.removeLineLabel : labels.decreaseQtyLabel}
              title={isAtMinQty ? labels.removeLineLabel : labels.decreaseQtyLabel}
              onClick={() => {
                if (isAtMinQty) {
                  onRemoveLine(row.key);
                } else {
                  onUpdateLine(row.key, { quantity: stepQuantity(row.quantity, -1) });
                }
              }}
              className={`erp-compact-hit pos-qty-circle-btn ${
                isAtMinQty ? "pos-qty-circle-btn--danger" : "pos-qty-circle-btn--neutral"
              }`}
            >
              {isAtMinQty ? (
                <Trash2 className="size-3 shrink-0" aria-hidden="true" />
              ) : (
                <Minus className="size-3 shrink-0" aria-hidden="true" />
              )}
            </button>
            <input
              id={`pos-qty-${row.key}`}
              aria-label={`${labels.quantityCol} #${index + 1}`}
              inputMode="decimal"
              value={row.quantity}
              onFocus={(event) => event.currentTarget.select()}
              onChange={(event) =>
                onUpdateLine(row.key, { quantity: normalizeMyanmarDigits(event.target.value) })
              }
              className="pos-inline-bare-input erp-type-body-strong h-[22px] w-7 rounded-[var(--radius-xs)] border-0 bg-transparent px-0.5 py-0 text-center leading-none font-bold text-[var(--text-primary)] tabular-nums focus:bg-[var(--accent-soft-bg)] focus:text-[var(--accent-interactive)] focus:outline-none @[365px]/cart:w-8"
              required
            />
            <button
              type="button"
              data-testid={`pos-qty-inc-${index}`}
              aria-label={labels.increaseQtyLabel}
              title={labels.increaseQtyLabel}
              onClick={() => onUpdateLine(row.key, { quantity: stepQuantity(row.quantity, 1) })}
              className="erp-compact-hit pos-qty-circle-btn pos-qty-circle-btn--neutral"
            >
              <Plus className="size-3 shrink-0" aria-hidden="true" />
            </button>
          </div>
        </div>

        {/* Progressive Inline Liquid Glass UOM (GlassSelect) + Negotiated Price + Item Discount Editor */}
        {isEditing ? (
          <div
            data-testid={`pos-line-editor-${index}`}
            className="mt-2.5 space-y-2 rounded-[14px] border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/85 p-2"
          >
            <div className="flex min-w-0 flex-wrap items-center gap-2">
              <GlassSelect
                id={`pos-unit-${row.key}`}
                testId={`pos-unit-select-${index}`}
                ariaLabel={`${labels.unitCol} #${index + 1}`}
                variant="pill"
                value={effectiveUnitId}
                options={uomOptions}
                onValueChange={(nextUnitId) => {
                  const nextPrice = resolveProductUnitPrice(product, nextUnitId, currencyScale);
                  onUpdateLine(row.key, {
                    unitId: nextUnitId,
                    actualUnitPrice: nextPrice,
                  });
                }}
                className="min-w-[5.75rem] shrink-0"
              />

              <input
                id={`pos-price-${row.key}`}
                aria-label={`${labels.unitPriceLabel} #${index + 1}`}
                inputMode="decimal"
                value={row.actualUnitPrice}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) =>
                  onUpdateLine(row.key, {
                    actualUnitPrice: normalizeMyanmarDigits(event.target.value),
                  })
                }
                placeholder={catalogPriceForUnit || "0"}
                className="erp-type-table-cell min-h-[max(2rem,var(--target-size))] min-w-[5.25rem] flex-1 rounded-[var(--radius-pill)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-right font-semibold text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)] focus:border-[var(--accent-interactive)] focus:outline-none"
              />

              <button
                type="button"
                data-testid={`pos-line-edit-done-${index}`}
                onClick={() => onToggleEdit(row.key)}
                className="erp-compact-hit erp-type-label inline-flex min-h-[max(2rem,var(--target-size))] shrink-0 items-center justify-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] px-3 py-1 font-semibold text-[var(--text-primary)] transition-colors hover:border-[var(--border-default)] focus-visible:outline-2 focus-visible:outline-[var(--focus-ring)]"
              >
                {labels.doneAction}
              </button>
            </div>

            {/* Item-Level Discount (Fixed Amount on Line Total OR Percentage) */}
            <div className="flex min-w-0 flex-wrap items-center gap-1.5 border-t border-[var(--border-subtle)]/70 pt-2">
              <span className="erp-type-caption shrink-0 font-medium text-[var(--text-secondary)]">
                {labels.itemDiscountLabel}
              </span>
              <div
                role="group"
                aria-label={`${labels.itemDiscountLabel} #${index + 1}`}
                className="inline-flex shrink-0 items-center rounded-[var(--radius-pill)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-0.5"
              >
                <button
                  type="button"
                  data-testid={`pos-line-discount-fixed-${index}`}
                  aria-pressed={activeLineDiscountType === "FIXED"}
                  onClick={() =>
                    onUpdateLine(row.key, {
                      discountType: "FIXED",
                    })
                  }
                  className={`erp-compact-hit erp-type-caption min-h-6 rounded-[var(--radius-pill)] px-2 py-0.5 font-semibold transition-colors ${
                    activeLineDiscountType === "FIXED"
                      ? "bg-[var(--accent-interactive)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {labels.itemDiscountAmountShort}
                </button>
                <button
                  type="button"
                  data-testid={`pos-line-discount-pct-${index}`}
                  aria-pressed={activeLineDiscountType === "PERCENTAGE"}
                  onClick={() =>
                    onUpdateLine(row.key, {
                      discountType: "PERCENTAGE",
                    })
                  }
                  className={`erp-compact-hit erp-type-caption min-h-6 rounded-[var(--radius-pill)] px-2 py-0.5 font-semibold transition-colors ${
                    activeLineDiscountType === "PERCENTAGE"
                      ? "bg-[var(--accent-interactive)] text-white"
                      : "text-[var(--text-secondary)] hover:text-[var(--text-primary)]"
                  }`}
                >
                  {labels.itemDiscountPercentShort}
                </button>
              </div>

              <input
                id={`pos-line-discount-${row.key}`}
                data-testid={`pos-line-discount-input-${index}`}
                aria-label={`${labels.itemDiscountLabel} #${index + 1}`}
                inputMode="decimal"
                value={activeLineDiscountValue}
                onFocus={(event) => event.currentTarget.select()}
                onChange={(event) => {
                  const normalized = normalizeMyanmarDigits(event.target.value);
                  if (!normalized.trim()) {
                    onUpdateLine(row.key, {
                      discountType: "",
                      discountValue: "",
                    });
                    return;
                  }
                  onUpdateLine(row.key, {
                    discountType: activeLineDiscountType || "FIXED",
                    discountValue: normalized,
                  });
                }}
                placeholder={activeLineDiscountType === "PERCENTAGE" ? "10" : "0"}
                className="erp-type-table-cell min-h-[max(2rem,var(--target-size))] min-w-[4.5rem] flex-1 rounded-[var(--radius-pill)] border border-[var(--border-default)] bg-[var(--bg-surface)] px-3 py-1 text-right font-semibold text-[var(--text-primary)] tabular-nums placeholder:text-[var(--text-muted)] focus:border-[var(--accent-interactive)] focus:outline-none"
              />

              {activeLineDiscountType || activeLineDiscountValue ? (
                <button
                  type="button"
                  data-testid={`pos-line-discount-clear-${index}`}
                  aria-label={labels.clearItemDiscount}
                  title={labels.clearItemDiscount}
                  onClick={() =>
                    onUpdateLine(row.key, {
                      discountType: "",
                      discountValue: "",
                    })
                  }
                  className="erp-compact-hit inline-flex size-7 shrink-0 items-center justify-center rounded-[var(--radius-circle)] border border-[var(--border-subtle)] bg-[var(--bg-surface)] text-[var(--text-muted)] transition-colors hover:border-[var(--status-danger-border)] hover:text-[var(--status-danger-fg)]"
                >
                  <X className="size-3.5" aria-hidden="true" />
                </button>
              ) : null}
            </div>
          </div>
        ) : null}

        {lineStockIssue ? (
          <p
            data-testid={`pos-cart-line-stock-error-${index}`}
            role="alert"
            className="erp-type-helper-text mt-1.5 font-medium text-[var(--status-danger-fg)]"
          >
            {lineStockIssue.kind === "OUT_OF_STOCK"
              ? labels.outOfStockCue
              : labels.insufficientStockCue
                  .replace(
                    "{available}",
                    formatQuantityDisplay(lineStockIssue.availableBaseQty, quantityScale),
                  )
                  .replace(
                    "{requested}",
                    formatQuantityDisplay(lineStockIssue.requestedBaseQty, quantityScale),
                  )
                  .replace("{unit}", lineStockIssue.baseUnitCode)}
          </p>
        ) : null}
      </div>
    </div>
  );
});
