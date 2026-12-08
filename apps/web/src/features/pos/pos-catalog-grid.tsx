"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
import { memo, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { resolveDefaultSaleUnit } from "@/features/pos/pos-helpers";
import type { BilingualNameDisplay } from "@/i18n/helpers";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";

export const POS_CATALOG_WINDOW_STEP = 120;

export type PosCatalogProductItem = components["schemas"]["ProductSummaryDto"];
export type PosBranchStockItem = components["schemas"]["InventoryBalanceItemDto"];

function formatQuantityCue(raw: string): string {
  try {
    return toDecimal(raw).toString();
  } catch {
    return raw;
  }
}

interface PosProductTileProps {
  readonly product: PosCatalogProductItem;
  readonly inCartQtyDisplay: string;
  readonly availableRaw: string | null;
  readonly availableDisplay: string | null;
  readonly isLowStock: boolean;
  readonly stockUnitCode: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly formatBilingualName: (
    primary: string,
    secondary?: string | null,
  ) => BilingualNameDisplay;
  readonly outOfStockLowerLabel: string;
  readonly inCartBadgeLabel: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
  readonly onPick: (product: PosCatalogProductItem) => void;
}

export const PosProductTile = memo(function PosProductTile({
  product,
  inCartQtyDisplay,
  availableRaw,
  availableDisplay,
  isLowStock,
  stockUnitCode,
  currency,
  currencyScale,
  formatBilingualName,
  outOfStockLowerLabel,
  inCartBadgeLabel,
  stockOutCueLabel,
  stockLowCueLabel,
  onPick,
}: PosProductTileProps) {
  const label = formatBilingualName(product.name, product.nameSecondary);
  const isInCart = inCartQtyDisplay.length > 0;
  const isOutOfStock = availableRaw ? compareDecimal(availableRaw, "0") <= 0 : false;
  const defaultSale = resolveDefaultSaleUnit(product, currencyScale);
  const formattedPriceNumber = formatMoneyDisplay(defaultSale.unitPrice, currencyScale, "");

  return (
    <button
      type="button"
      data-sku={product.sku}
      aria-disabled={isOutOfStock || undefined}
      title={
        isOutOfStock
          ? `${product.sku} — ${label.combined} (${outOfStockLowerLabel})`
          : `${product.sku} — ${label.combined}`
      }
      onClick={() => onPick(product)}
      className={`erp-pos-tile @container/tile group flex min-h-[78px] max-w-full min-w-0 flex-col justify-between rounded-[var(--radius-md)] border px-2.5 py-2 text-start transition-[border-color,background-color,transform,scale] duration-[var(--motion-micro)] ease-[var(--ease-standard)] motion-reduce:transition-none @[185px]/tile:min-h-[84px] @[185px]/tile:px-3 @[185px]/tile:py-2.5 ${
        isOutOfStock
          ? "cursor-not-allowed border-[var(--border-subtle)] bg-[var(--bg-surface-muted)]/60"
          : isInCart
            ? "border-[var(--accent-soft-border)] bg-[var(--accent-soft-bg)]/65 active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100"
            : "border-[var(--border-subtle)] bg-[var(--bg-surface)] shadow-2xs hover:border-[var(--border-default)] active:scale-[var(--motion-scale-press)] motion-reduce:active:scale-100"
      }`}
    >
      <div className="flex min-w-0 items-start justify-between gap-1.5 @[185px]/tile:gap-2">
        <p
          className={`font-myanmar erp-type-table-cell line-clamp-2 font-semibold break-words ${
            isOutOfStock ? "text-[var(--text-secondary)]" : "text-[var(--text-primary)]"
          }`}
        >
          {label.primary}
        </p>
        {isInCart ? (
          <span
            key={inCartQtyDisplay}
            data-testid={`pos-incart-pill-${product.id}`}
            title={`${inCartBadgeLabel} (${inCartQtyDisplay})`}
            className="erp-badge-pop erp-type-label inline-flex h-[18px] min-w-[20px] shrink-0 items-center justify-center rounded-full bg-[var(--accent-primary)] px-1.5 leading-none text-[var(--accent-primary-ink)] tabular-nums"
          >
            ×{inCartQtyDisplay}
          </span>
        ) : null}
      </div>

      <div className="mt-2 flex min-w-0 flex-col gap-1 @[185px]/tile:mt-2.5 @[185px]/tile:gap-1.5">
        <div className="flex min-w-0 items-baseline gap-0.5 font-sans leading-none @[185px]/tile:gap-1">
          <span
            className={`erp-type-body-strong shrink-0 leading-none font-semibold tabular-nums ${
              isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
            }`}
          >
            {formattedPriceNumber}
          </span>
          <span className="erp-type-caption truncate text-[var(--text-muted)]">
            {currency} / {defaultSale.unitCode}
          </span>
        </div>

        {availableDisplay !== null ? (
          <div
            title={
              isOutOfStock
                ? `${stockOutCueLabel} · ${availableDisplay} ${stockUnitCode}`
                : isLowStock
                  ? `${stockLowCueLabel} · ${availableDisplay} ${stockUnitCode}`
                  : `${availableDisplay} ${stockUnitCode}`
            }
            className="erp-type-caption flex min-w-0 items-center gap-1 font-medium tabular-nums @[185px]/tile:gap-1.5"
          >
            <span
              className={`size-[6px] shrink-0 rounded-full ${
                isOutOfStock
                  ? "bg-[var(--status-danger-fg)]"
                  : isLowStock
                    ? "bg-[var(--status-warning-fg)]"
                    : "bg-[var(--status-success-fg)]"
              }`}
              aria-hidden="true"
            />
            <span
              className={`truncate ${
                isOutOfStock
                  ? "text-[var(--status-danger-fg)]"
                  : isLowStock
                    ? "text-[var(--status-warning-fg)]"
                    : "text-[var(--text-muted)]"
              }`}
            >
              {isOutOfStock
                ? `${stockOutCueLabel} · ${availableDisplay} ${stockUnitCode}`
                : isLowStock
                  ? `${stockLowCueLabel} · ${availableDisplay} ${stockUnitCode}`
                  : `${availableDisplay} ${stockUnitCode}`}
            </span>
          </div>
        ) : null}
      </div>
    </button>
  );
});

export interface PosCatalogGridProps {
  readonly products: readonly PosCatalogProductItem[];
  readonly filterSignature: string;
  readonly inCartQtyMap: ReadonlyMap<string, string>;
  readonly branchStockMap: ReadonlyMap<string, PosBranchStockItem>;
  readonly stockReady: boolean;
  readonly currency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly formatBilingualName: (
    primary: string,
    secondary?: string | null,
  ) => BilingualNameDisplay;
  readonly outOfStockLowerLabel: string;
  readonly inCartBadgeLabel: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
  readonly formatShowMoreLabel: (shown: number, total: number) => string;
  readonly onPickProduct: (product: PosCatalogProductItem) => void;
}

export const PosCatalogGrid = memo(function PosCatalogGrid({
  products,
  filterSignature,
  inCartQtyMap,
  branchStockMap,
  stockReady,
  currency,
  currencyScale,
  quantityScale,
  formatBilingualName,
  outOfStockLowerLabel,
  inCartBadgeLabel,
  stockOutCueLabel,
  stockLowCueLabel,
  formatShowMoreLabel,
  onPickProduct,
}: PosCatalogGridProps) {
  const [windowState, setWindowState] = useState<{
    readonly sig: string;
    readonly limit: number;
  }>({
    sig: filterSignature,
    limit: POS_CATALOG_WINDOW_STEP,
  });

  const effectiveLimit =
    windowState.sig === filterSignature ? windowState.limit : POS_CATALOG_WINDOW_STEP;
  const visibleProducts =
    products.length > effectiveLimit ? products.slice(0, effectiveLimit) : products;
  const hasMore = products.length > visibleProducts.length;

  const handleShowMore = useCallback(() => {
    setWindowState((prev) => {
      const base = prev.sig === filterSignature ? prev.limit : POS_CATALOG_WINDOW_STEP;
      return {
        sig: filterSignature,
        limit: base + POS_CATALOG_WINDOW_STEP,
      };
    });
  }, [filterSignature]);

  return (
    <div className="space-y-3">
      <div className="erp-pos-grid">
        {visibleProducts.map((prod) => {
          const inCartQtyRaw = inCartQtyMap.get(prod.id);
          const inCartQtyDisplay = inCartQtyRaw ? formatQuantityCue(inCartQtyRaw) : "";
          const stockRow = branchStockMap.get(prod.id);
          const availableRaw = stockRow
            ? formatBaseQuantity(
                toDecimal(stockRow.quantityOnHand).minus(toDecimal(stockRow.reservedQuantity)),
              )
            : stockReady
              ? "0"
              : null;
          const availableDisplay = availableRaw
            ? formatQuantityDisplay(availableRaw, quantityScale)
            : null;
          const isOutOfStock = availableRaw ? compareDecimal(availableRaw, "0") <= 0 : false;
          const isLowStock = Boolean(stockRow?.isLowStock) && !isOutOfStock;
          const stockUnitCode = stockRow?.baseUnitCode ?? prod.baseUnitCode;

          return (
            <PosProductTile
              key={prod.id}
              product={prod}
              inCartQtyDisplay={inCartQtyDisplay}
              availableRaw={availableRaw}
              availableDisplay={availableDisplay}
              isLowStock={isLowStock}
              stockUnitCode={stockUnitCode}
              currency={currency}
              currencyScale={currencyScale}
              formatBilingualName={formatBilingualName}
              outOfStockLowerLabel={outOfStockLowerLabel}
              inCartBadgeLabel={inCartBadgeLabel}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              onPick={onPickProduct}
            />
          );
        })}
      </div>

      {hasMore ? (
        <div className="flex justify-center pt-1">
          <Button
            type="button"
            variant="outline"
            size="sm"
            data-testid="pos-catalog-show-more"
            onClick={handleShowMore}
            className="min-h-[max(2rem,var(--target-size))]"
          >
            {formatShowMoreLabel(visibleProducts.length, products.length)}
          </Button>
        </div>
      ) : null}
    </div>
  );
});
