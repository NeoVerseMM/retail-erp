"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
import { memo, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { resolveDefaultSaleUnit, resolvePosStockPillDisplay } from "@/features/pos/pos-helpers";
import {
  containsMyanmarScript,
  myanmarScriptClassName,
  type BilingualNameDisplay,
} from "@/i18n/helpers";
import { formatMoneyDisplay, formatQuantityDisplay } from "@/lib/money";

export const POS_CATALOG_WINDOW_STEP = 120;

export type PosCatalogProductItem = components["schemas"]["ProductSummaryDto"];
export type PosBranchStockItem = components["schemas"]["InventoryBalanceItemDto"];
export type PosCatalogViewMode = "grid" | "list";

function formatQuantityCue(raw: string): string {
  try {
    return toDecimal(raw).toString();
  } catch {
    return raw;
  }
}

function formatCompactCatalogNumber(raw: string): string {
  return raw.replace(/\.0+$/, "");
}

interface PosCatalogItemProps {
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

interface StockPillProps {
  readonly compactStockQty: string | null;
  readonly isOutOfStock: boolean;
  readonly isLowStock: boolean;
  readonly stockUnitCode: string;
  readonly saleUnitCode: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
  readonly tooltip?: string;
  readonly className?: string;
}

function PosStockPill({
  compactStockQty,
  isOutOfStock,
  isLowStock,
  stockUnitCode,
  saleUnitCode,
  stockOutCueLabel,
  stockLowCueLabel,
  tooltip,
  className = "",
}: StockPillProps) {
  const pill = resolvePosStockPillDisplay({
    compactStockQty,
    isOutOfStock,
    isLowStock,
    stockUnitCode,
    saleUnitCode,
    stockOutCueLabel,
    stockLowCueLabel,
  });

  if (!pill) {
    return null;
  }

  const variantClass =
    pill.tone === "oos"
      ? "pos-stock-pill-oos"
      : pill.tone === "low"
        ? "pos-stock-pill-low"
        : "pos-stock-pill-ok";

  return (
    <span title={tooltip} className={`pos-stock-pill ${variantClass} ${className}`.trim()}>
      {pill.label}
    </span>
  );
}

/**
 * Option A Precision 4-Column Product Tile (Liquid Mist v3.5.0):
 * SKU-free calm surface, locked single-line hairline-separated footer
 * (bold tabular price + /UNIT left, compact stock pill right), readable dashed
 * out-of-stock state, and Royal Indigo jewel quantity pill only when in cart.
 */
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
}: PosCatalogItemProps) {
  const label = formatBilingualName(product.name, product.nameSecondary);
  const hasMyanmarTitle = containsMyanmarScript(label.primary);
  const isInCart = inCartQtyDisplay.length > 0;
  const isOutOfStock = availableRaw ? compareDecimal(availableRaw, "0") <= 0 : false;
  const defaultSale = resolveDefaultSaleUnit(product, currencyScale);
  const formattedPriceNumber = formatCompactCatalogNumber(
    formatMoneyDisplay(defaultSale.unitPrice, currencyScale, ""),
  );
  const compactStockQty =
    availableDisplay !== null ? formatCompactCatalogNumber(availableDisplay) : null;

  const stockTooltip =
    availableDisplay === null
      ? undefined
      : isOutOfStock
        ? `${stockOutCueLabel} · ${availableDisplay} ${stockUnitCode}`
        : isLowStock
          ? `${stockLowCueLabel} · ${availableDisplay} ${stockUnitCode}`
          : `${availableDisplay} ${stockUnitCode}`;

  return (
    <button
      type="button"
      data-sku={product.sku}
      data-in-cart={isInCart ? "true" : undefined}
      aria-disabled={isOutOfStock || undefined}
      title={
        isOutOfStock
          ? `${label.combined} (${outOfStockLowerLabel})`
          : `${label.combined} — ${formattedPriceNumber} ${currency}/${defaultSale.unitCode}`
      }
      onClick={() => onPick(product)}
      className="erp-pos-tile pos-tile-v4 @container/tile group flex min-h-[104px] max-w-full min-w-0 flex-col justify-between px-3 pt-2.5 pb-2.5 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] @[185px]/tile:min-h-[112px] @[185px]/tile:px-3.5 @[185px]/tile:pt-3 @[185px]/tile:pb-2.5"
    >
      <div className="flex min-w-0 items-start justify-between gap-2">
        <p
          className={`pos-tile-title line-clamp-2 font-medium break-words ${
            hasMyanmarTitle ? "font-myanmar" : ""
          } ${isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"}`}
        >
          {label.primary}
        </p>
        {isInCart ? (
          <span
            key={inCartQtyDisplay}
            data-testid={`pos-incart-pill-${product.id}`}
            title={`${inCartBadgeLabel} (${inCartQtyDisplay})`}
            className="erp-badge-pop pos-qty-jewel erp-type-caption inline-flex min-h-[1.375rem] min-w-[1.5rem] shrink-0 items-center justify-center rounded-[var(--radius-badge)] px-1.5 py-0.5 leading-none font-semibold tabular-nums"
          >
            ×{inCartQtyDisplay}
          </span>
        ) : null}
      </div>

      <div className="pos-tile-foot mt-2.5 flex min-w-0 items-center justify-between gap-1.5 pt-2 whitespace-nowrap">
        <div className="inline-flex min-w-0 items-baseline gap-1 font-sans leading-snug whitespace-nowrap">
          <span
            className={`pos-tile-price leading-snug font-semibold tracking-[-0.02em] tabular-nums ${
              isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
            }`}
          >
            {formattedPriceNumber}
          </span>
          <span className="pos-tile-unit font-medium text-[var(--text-muted)]">
            /{defaultSale.unitCode}
          </span>
        </div>

        <PosStockPill
          compactStockQty={compactStockQty}
          isOutOfStock={isOutOfStock}
          isLowStock={isLowStock}
          stockUnitCode={stockUnitCode}
          saleUnitCode={defaultSale.unitCode}
          stockOutCueLabel={stockOutCueLabel}
          stockLowCueLabel={stockLowCueLabel}
          tooltip={stockTooltip}
        />
      </div>
    </button>
  );
});

const PosCatalogListRow = memo(function PosCatalogListRow({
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
}: PosCatalogItemProps) {
  const label = formatBilingualName(product.name, product.nameSecondary);
  const isInCart = inCartQtyDisplay.length > 0;
  const isOutOfStock = availableRaw ? compareDecimal(availableRaw, "0") <= 0 : false;
  const defaultSale = resolveDefaultSaleUnit(product, currencyScale);
  const formattedPriceNumber = formatCompactCatalogNumber(
    formatMoneyDisplay(defaultSale.unitPrice, currencyScale, ""),
  );
  const compactStockQty =
    availableDisplay !== null ? formatCompactCatalogNumber(availableDisplay) : null;
  const secondarySubtitle =
    label.secondary && label.secondary.trim() !== label.primary.trim() ? label.secondary : null;

  const stockTooltip =
    availableDisplay === null
      ? undefined
      : isOutOfStock
        ? `${stockOutCueLabel} · ${availableDisplay} ${stockUnitCode}`
        : isLowStock
          ? `${stockLowCueLabel} · ${availableDisplay} ${stockUnitCode}`
          : `${availableDisplay} ${stockUnitCode}`;

  return (
    <button
      type="button"
      data-sku={product.sku}
      data-in-cart={isInCart ? "true" : undefined}
      aria-disabled={isOutOfStock || undefined}
      title={
        isOutOfStock
          ? `${label.combined} (${outOfStockLowerLabel})`
          : `${label.combined} — ${formattedPriceNumber} ${currency}/${defaultSale.unitCode}`
      }
      onClick={() => onPick(product)}
      className={`pos-list-row grid w-full grid-cols-[minmax(0,1fr)_auto_2rem] items-center gap-2.5 border-b border-[var(--border-subtle)]/70 px-3.5 py-2.5 text-left transition-colors last:border-b-0 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--focus-ring)] @[480px]/catalog:grid-cols-[minmax(0,1fr)_6.5rem_7.75rem_2.25rem] @[480px]/catalog:gap-3 ${
        isOutOfStock
          ? "cursor-not-allowed bg-[var(--bg-surface-muted)]/55"
          : isInCart
            ? "bg-[var(--accent-soft-bg)]/75"
            : "hover:bg-[var(--bg-surface-muted)]/60"
      }`}
    >
      <div className="min-w-0">
        <p
          className={`pos-list-title truncate font-medium ${
            isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
          } ${myanmarScriptClassName(label.primary) ?? ""}`}
        >
          {label.primary}
        </p>
        {secondarySubtitle ? (
          <p
            className={`erp-type-caption mt-0.5 truncate text-[var(--text-muted)] ${
              myanmarScriptClassName(secondarySubtitle) ?? ""
            }`}
          >
            {secondarySubtitle}
          </p>
        ) : null}
        {compactStockQty !== null ? (
          <div className="mt-1 @[480px]/catalog:hidden">
            <PosStockPill
              compactStockQty={compactStockQty}
              isOutOfStock={isOutOfStock}
              isLowStock={isLowStock}
              stockUnitCode={stockUnitCode}
              saleUnitCode={defaultSale.unitCode}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              tooltip={stockTooltip}
            />
          </div>
        ) : null}
      </div>

      <span className="hidden justify-end @[480px]/catalog:flex">
        {compactStockQty !== null ? (
          <PosStockPill
            compactStockQty={compactStockQty}
            isOutOfStock={isOutOfStock}
            isLowStock={isLowStock}
            stockUnitCode={stockUnitCode}
            saleUnitCode={defaultSale.unitCode}
            stockOutCueLabel={stockOutCueLabel}
            stockLowCueLabel={stockLowCueLabel}
            tooltip={stockTooltip}
          />
        ) : (
          <span className="erp-type-caption text-[var(--text-muted)]">—</span>
        )}
      </span>

      <span
        className={`erp-type-body-strong text-right font-semibold whitespace-nowrap tabular-nums ${
          isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
        }`}
      >
        {formattedPriceNumber}{" "}
        <span className="pos-tile-unit font-medium text-[var(--text-muted)]">
          /{defaultSale.unitCode}
        </span>
      </span>

      <span className="flex justify-end">
        {isInCart ? (
          <span
            key={inCartQtyDisplay}
            data-testid={`pos-incart-pill-${product.id}`}
            title={`${inCartBadgeLabel} (${inCartQtyDisplay})`}
            className="erp-badge-pop pos-qty-jewel erp-type-caption inline-flex min-h-[1.375rem] min-w-[1.5rem] shrink-0 items-center justify-center rounded-[var(--radius-badge)] px-1.5 py-0.5 leading-none font-semibold tabular-nums"
          >
            ×{inCartQtyDisplay}
          </span>
        ) : (
          <span
            aria-hidden="true"
            className={`erp-type-table-cell inline-flex size-7 items-center justify-center rounded-full border border-[var(--border-subtle)] bg-[var(--bg-surface-muted)] leading-normal font-semibold ${
              isOutOfStock ? "text-[var(--text-muted)] opacity-50" : "text-[var(--text-secondary)]"
            }`}
          >
            +
          </span>
        )}
      </span>
    </button>
  );
});

export interface PosCatalogGridProps {
  readonly products: readonly PosCatalogProductItem[];
  readonly viewMode?: PosCatalogViewMode;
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
  readonly productColumnLabel?: string;
  readonly stockColumnLabel?: string;
  readonly priceColumnLabel?: string;
  readonly formatShowMoreLabel: (shown: number, total: number) => string;
  readonly onPickProduct: (product: PosCatalogProductItem) => void;
}

export const PosCatalogGrid = memo(function PosCatalogGrid({
  products,
  viewMode = "grid",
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
  productColumnLabel = "Product",
  stockColumnLabel = "Stock",
  priceColumnLabel = "Price",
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

  const itemEntries = visibleProducts.map((prod) => {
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

    return {
      product: prod,
      inCartQtyDisplay,
      availableRaw,
      availableDisplay,
      isLowStock,
      stockUnitCode,
    };
  });

  return (
    <div className="@container/catalog space-y-3">
      {viewMode === "list" ? (
        <div className="pos-list-card" data-testid="pos-catalog-list">
          <div className="erp-type-label hidden grid-cols-[minmax(0,1fr)_6.5rem_7.75rem_2.25rem] gap-3 border-b border-[var(--border-subtle)] px-3.5 py-2 text-[var(--text-muted)] @[480px]/catalog:grid">
            <span>{productColumnLabel}</span>
            <span className="text-right">{stockColumnLabel}</span>
            <span className="text-right">{priceColumnLabel}</span>
            <span aria-hidden="true" />
          </div>
          {itemEntries.map((entry) => (
            <PosCatalogListRow
              key={entry.product.id}
              product={entry.product}
              inCartQtyDisplay={entry.inCartQtyDisplay}
              availableRaw={entry.availableRaw}
              availableDisplay={entry.availableDisplay}
              isLowStock={entry.isLowStock}
              stockUnitCode={entry.stockUnitCode}
              currency={currency}
              currencyScale={currencyScale}
              formatBilingualName={formatBilingualName}
              outOfStockLowerLabel={outOfStockLowerLabel}
              inCartBadgeLabel={inCartBadgeLabel}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              onPick={onPickProduct}
            />
          ))}
        </div>
      ) : (
        <div className="erp-pos-grid">
          {itemEntries.map((entry) => (
            <PosProductTile
              key={entry.product.id}
              product={entry.product}
              inCartQtyDisplay={entry.inCartQtyDisplay}
              availableRaw={entry.availableRaw}
              availableDisplay={entry.availableDisplay}
              isLowStock={entry.isLowStock}
              stockUnitCode={entry.stockUnitCode}
              currency={currency}
              currencyScale={currencyScale}
              formatBilingualName={formatBilingualName}
              outOfStockLowerLabel={outOfStockLowerLabel}
              inCartBadgeLabel={inCartBadgeLabel}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              onPick={onPickProduct}
            />
          ))}
        </div>
      )}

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
