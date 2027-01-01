"use client";

import type { components } from "@retail-erp/api-client";
import { compareDecimal, formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
import { Package, Plus, ShoppingBag } from "lucide-react";
import { memo, useCallback, useState } from "react";
import { Button } from "@/components/ui/button";
import { resolveDefaultSaleUnit } from "@/features/pos/pos-helpers";
import { containsMyanmarScript, myanmarScriptClassName } from "@/i18n/helpers";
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
  readonly outOfStockLowerLabel: string;
  readonly inCartBadgeLabel: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
  readonly addShortLabel: string;
  readonly onPick: (product: PosCatalogProductItem) => void;
}

interface VelaStockPillProps {
  readonly compactStockQty: string | null;
  readonly isOutOfStock: boolean;
  readonly isLowStock: boolean;
  readonly stockUnitCode: string;
  readonly stockLowCueLabel: string;
  readonly tooltip?: string;
}

function VelaStockPill({
  compactStockQty,
  isOutOfStock,
  isLowStock,
  stockUnitCode,
  stockLowCueLabel,
  tooltip,
}: VelaStockPillProps) {
  if (compactStockQty === null) {
    return null;
  }
  const label = isOutOfStock
    ? `0 ${stockUnitCode}`
    : isLowStock
      ? `${stockLowCueLabel} · ${compactStockQty}`
      : `${compactStockQty} ${stockUnitCode}`;

  return (
    <span
      title={tooltip}
      className={`pos-vela-stock-pill truncate ${
        isOutOfStock
          ? "pos-vela-stock-pill--oos"
          : isLowStock
            ? "pos-vela-stock-pill--low"
            : "pos-vela-stock-pill--ok"
      }`}
    >
      {label}
    </span>
  );
}

interface VelaActionPillProps {
  readonly productId: string;
  readonly inCartQtyDisplay: string;
  readonly isInCart: boolean;
  readonly isOutOfStock: boolean;
  readonly inCartBadgeLabel: string;
  readonly stockOutCueLabel: string;
  readonly addShortLabel: string;
  readonly className?: string;
}

function VelaActionPill({
  productId,
  inCartQtyDisplay,
  isInCart,
  isOutOfStock,
  inCartBadgeLabel,
  stockOutCueLabel,
  addShortLabel,
  className = "",
}: VelaActionPillProps) {
  return (
    <span
      key={isInCart ? inCartQtyDisplay : isOutOfStock ? "oos" : "add"}
      data-testid={isInCart ? `pos-incart-pill-${productId}` : undefined}
      title={isInCart ? `${inCartBadgeLabel} (${inCartQtyDisplay})` : undefined}
      className={`pos-vela-add-pill erp-type-label ${
        isInCart
          ? "erp-badge-pop pos-vela-add-pill--active"
          : isOutOfStock
            ? "pos-vela-add-pill--disabled"
            : "pos-vela-add-pill--tonal"
      } ${myanmarScriptClassName(addShortLabel) ?? ""} ${className}`.trim()}
    >
      {!isInCart && !isOutOfStock ? <Plus className="size-3 shrink-0" aria-hidden="true" /> : null}
      <span className="truncate tabular-nums">
        {isInCart ? `×${inCartQtyDisplay}` : isOutOfStock ? stockOutCueLabel : addShortLabel}
      </span>
    </span>
  );
}

/**
 * Vela POS-aligned Product Grid Tile:
 * Crisp opaque surface card with icon tile + semantic stock badge header,
 * product name, bold tabular price, and full-width compact
 * Vela capsule action pill (`+ Add` tonal / `×N` Royal Indigo primary when in cart).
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
  outOfStockLowerLabel,
  inCartBadgeLabel,
  stockOutCueLabel,
  stockLowCueLabel,
  addShortLabel,
  onPick,
}: PosCatalogItemProps) {
  const productName = product.name.trim().normalize("NFC");
  const hasMyanmarTitle = containsMyanmarScript(productName);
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
          ? `${productName} (${outOfStockLowerLabel})`
          : `${productName} — ${formattedPriceNumber} ${currency}/${defaultSale.unitCode}`
      }
      onClick={() => onPick(product)}
      className="erp-pos-tile pos-tile-v4 @container/tile group flex min-h-[118px] max-w-full min-w-0 flex-col p-2 text-start focus-visible:outline-2 focus-visible:outline-offset-2 focus-visible:outline-[var(--focus-ring)] @[185px]/tile:min-h-[126px] @[185px]/tile:p-2.5"
    >
      {/* Row 1: Vela Product Icon Badge + Semantic Stock Pill */}
      <div className="flex w-full min-w-0 items-center justify-between gap-1.5">
        <span
          aria-hidden="true"
          className={`inline-flex size-[22px] shrink-0 items-center justify-center rounded-[var(--radius-xs)] ${
            isInCart
              ? "bg-[var(--accent-soft-bg)] text-[var(--accent-interactive)]"
              : isOutOfStock
                ? "bg-[var(--status-danger-bg)] text-[var(--status-danger-fg)]"
                : "bg-[var(--bg-surface-muted)] text-[var(--text-secondary)]"
          }`}
        >
          {isInCart ? (
            <ShoppingBag className="size-3 shrink-0" />
          ) : (
            <Package className="size-3 shrink-0" />
          )}
        </span>

        <VelaStockPill
          compactStockQty={compactStockQty}
          isOutOfStock={isOutOfStock}
          isLowStock={isLowStock}
          stockUnitCode={stockUnitCode}
          stockLowCueLabel={stockLowCueLabel}
          tooltip={stockTooltip}
        />
      </div>

      {/* Row 2: Product Name Only (2-line clamp) */}
      <div className="mt-1.5 min-w-0">
        <p
          className={`pos-tile-title line-clamp-2 font-semibold break-words ${
            hasMyanmarTitle ? "font-myanmar" : ""
          } ${isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"}`}
        >
          {productName}
        </p>
      </div>

      {/* Row 3 & 4: Bold Tabular Price + Vela Full-Width Compact Add / ×Qty Capsule */}
      <div className="mt-auto flex w-full min-w-0 flex-col gap-1 pt-1.5">
        <div className="inline-flex min-w-0 items-baseline gap-1 font-sans leading-snug whitespace-nowrap">
          <span
            className={`pos-tile-price leading-snug font-bold tracking-[-0.02em] tabular-nums ${
              isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
            }`}
          >
            {formattedPriceNumber}
          </span>
          <span className="pos-tile-unit truncate font-medium text-[var(--text-muted)]">
            {currency}/{defaultSale.unitCode}
          </span>
        </div>

        <VelaActionPill
          productId={product.id}
          inCartQtyDisplay={inCartQtyDisplay}
          isInCart={isInCart}
          isOutOfStock={isOutOfStock}
          inCartBadgeLabel={inCartBadgeLabel}
          stockOutCueLabel={stockOutCueLabel}
          addShortLabel={addShortLabel}
          className="w-full"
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
  outOfStockLowerLabel,
  inCartBadgeLabel,
  stockOutCueLabel,
  stockLowCueLabel,
  addShortLabel,
  onPick,
}: PosCatalogItemProps) {
  const productName = product.name.trim().normalize("NFC");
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
          ? `${productName} (${outOfStockLowerLabel})`
          : `${productName} — ${formattedPriceNumber} ${currency}/${defaultSale.unitCode}`
      }
      onClick={() => onPick(product)}
      className={`pos-list-row grid w-full grid-cols-[minmax(0,1fr)_auto_4.5rem] items-center gap-2 border-b border-[var(--border-subtle)]/70 px-3 py-2 text-left transition-colors last:border-b-0 focus-visible:outline-2 focus-visible:outline-inset focus-visible:outline-[var(--focus-ring)] @[480px]/catalog:grid-cols-[minmax(0,1fr)_6.25rem_7.25rem_4.75rem] @[480px]/catalog:gap-2.5 ${
        isOutOfStock
          ? "cursor-not-allowed bg-[var(--bg-surface-muted)]/55"
          : isInCart
            ? "bg-[var(--accent-soft-bg)]/55"
            : "hover:bg-[var(--bg-surface-muted)]/60"
      }`}
    >
      <div className="min-w-0">
        <p
          className={`pos-list-title truncate font-medium ${
            isOutOfStock ? "text-[var(--text-muted)]" : "text-[var(--text-primary)]"
          } ${myanmarScriptClassName(productName) ?? ""}`}
        >
          {productName}
        </p>
        {compactStockQty !== null ? (
          <div className="mt-1 @[480px]/catalog:hidden">
            <VelaStockPill
              compactStockQty={compactStockQty}
              isOutOfStock={isOutOfStock}
              isLowStock={isLowStock}
              stockUnitCode={stockUnitCode}
              stockLowCueLabel={stockLowCueLabel}
              tooltip={stockTooltip}
            />
          </div>
        ) : null}
      </div>

      <span className="hidden justify-end @[480px]/catalog:flex">
        {compactStockQty !== null ? (
          <VelaStockPill
            compactStockQty={compactStockQty}
            isOutOfStock={isOutOfStock}
            isLowStock={isLowStock}
            stockUnitCode={stockUnitCode}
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
        <VelaActionPill
          productId={product.id}
          inCartQtyDisplay={inCartQtyDisplay}
          isInCart={isInCart}
          isOutOfStock={isOutOfStock}
          inCartBadgeLabel={inCartBadgeLabel}
          stockOutCueLabel={stockOutCueLabel}
          addShortLabel={addShortLabel}
          className="w-full"
        />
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
  readonly outOfStockLowerLabel: string;
  readonly inCartBadgeLabel: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
  readonly addShortLabel?: string;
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
  outOfStockLowerLabel,
  inCartBadgeLabel,
  stockOutCueLabel,
  stockLowCueLabel,
  addShortLabel = "Add",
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
          <div className="erp-type-label hidden grid-cols-[minmax(0,1fr)_6.25rem_7.25rem_4.75rem] gap-2.5 border-b border-[var(--border-subtle)] px-3 py-1.5 text-[var(--text-muted)] @[480px]/catalog:grid">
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
              outOfStockLowerLabel={outOfStockLowerLabel}
              inCartBadgeLabel={inCartBadgeLabel}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              addShortLabel={addShortLabel}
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
              outOfStockLowerLabel={outOfStockLowerLabel}
              inCartBadgeLabel={inCartBadgeLabel}
              stockOutCueLabel={stockOutCueLabel}
              stockLowCueLabel={stockLowCueLabel}
              addShortLabel={addShortLabel}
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
