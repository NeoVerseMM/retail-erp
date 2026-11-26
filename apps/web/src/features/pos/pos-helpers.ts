import {
  addMoney,
  MONEY_SCALE,
  QUANTITY_SCALE,
  roundMoneyForCurrency,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";

export type CartTotalsDisplayState =
  "empty" | "calculating" | "uncalculated" | "stale" | "calculated";

/** Formats cart item count with localized singular/plural item suffix. */
export function formatCartItemCountLabel(
  count: number,
  singularLabel: string,
  pluralLabel: string,
): string {
  return `${count} ${count === 1 ? singularLabel : pluralLabel}`;
}

/** Derives UI presentation state for server-calculated POS totals without estimating amounts client-side. */
export function deriveCartTotalsState(params: {
  readonly itemCount: number;
  readonly hasPreview: boolean;
  readonly isFresh: boolean;
  readonly isCalculating: boolean;
}): CartTotalsDisplayState {
  if (params.itemCount <= 0) {
    return "empty";
  }
  if (params.hasPreview && params.isFresh) {
    return "calculated";
  }
  if (params.isCalculating) {
    return "calculating";
  }
  if (!params.hasPreview) {
    return "uncalculated";
  }
  return "stale";
}

/** Increments or decrements a decimal cart line quantity with a minimum floor of 1. */
export function stepQuantity(rawQty: string, delta: 1 | -1): string {
  try {
    const updated =
      delta === 1
        ? addMoney(rawQty || "0", "1", QUANTITY_SCALE)
        : subtractMoney(rawQty || "0", "1", QUANTITY_SCALE);
    const dec = toDecimal(updated);
    if (dec.lte(0)) {
      return "1";
    }
    return dec.toString();
  } catch {
    return "1";
  }
}

/** Computes a display-only negotiated price reduction percentage cue against catalog price. */
export function computeNegotiatedDiscountPercent(
  catalogPrice: string | undefined,
  sellingPrice: string,
): string | null {
  if (!catalogPrice || !sellingPrice.trim()) {
    return null;
  }
  try {
    const catalog = toDecimal(catalogPrice);
    const selling = toDecimal(sellingPrice.trim());
    if (!catalog.gt(0) || selling.gte(catalog) || selling.lt(0)) {
      return null;
    }
    const pct = catalog.minus(selling).div(catalog).mul(100);
    if (pct.lt(0.1)) {
      return null;
    }
    return pct.toDecimalPlaces(1).toFixed(1);
  } catch {
    return null;
  }
}

/**
 * Resolves the selling price associated with a selected unit for a given product.
 * - Base unit -> defaultSellingPrice
 * - Conversion unit with explicit defaultUnitPrice -> defaultUnitPrice
 * - Conversion unit without explicit defaultUnitPrice -> defaultSellingPrice * factorToBase
 */
export function resolveProductUnitPrice(
  product:
    | {
        readonly baseUnitId: string;
        readonly defaultSellingPrice: string;
        readonly unitConversions?: ReadonlyArray<{
          readonly unitId: string;
          readonly factorToBase: string;
          readonly defaultUnitPrice?: string | null;
        }>;
      }
    | undefined,
  selectedUnitId: string,
  currencyScale = MONEY_SCALE,
): string {
  if (!product) {
    return "";
  }
  const cleanUnitId = selectedUnitId.trim();
  if (!cleanUnitId || cleanUnitId === product.baseUnitId) {
    return product.defaultSellingPrice;
  }
  const conversion = product.unitConversions?.find((c) => c.unitId === cleanUnitId);
  if (conversion) {
    if (conversion.defaultUnitPrice && conversion.defaultUnitPrice.trim()) {
      return conversion.defaultUnitPrice.trim();
    }
    try {
      return roundMoneyForCurrency(
        toDecimal(product.defaultSellingPrice).times(conversion.factorToBase),
        currencyScale,
      );
    } catch {
      return product.defaultSellingPrice;
    }
  }
  return product.defaultSellingPrice;
}

/**
 * Resolves the default sale unit, unit code, and price for a product in POS.
 * Prefers a conversion marked `isDefaultSaleUnit`, falling back to `baseUnitId`.
 */
export function resolveDefaultSaleUnit(
  product:
    | {
        readonly baseUnitId: string;
        readonly baseUnitCode: string;
        readonly defaultSellingPrice: string;
        readonly unitConversions?: ReadonlyArray<{
          readonly unitId: string;
          readonly unitCode: string;
          readonly factorToBase: string;
          readonly defaultUnitPrice?: string | null;
          readonly isDefaultSaleUnit?: boolean;
        }>;
      }
    | undefined,
  currencyScale = MONEY_SCALE,
): { readonly unitId: string; readonly unitCode: string; readonly unitPrice: string } {
  if (!product) {
    return { unitId: "", unitCode: "", unitPrice: "" };
  }
  const defaultConversion = product.unitConversions?.find((c) => c.isDefaultSaleUnit);
  const unitId = defaultConversion?.unitId ?? product.baseUnitId;
  const unitCode = defaultConversion?.unitCode ?? product.baseUnitCode;
  const unitPrice = resolveProductUnitPrice(product, unitId, currencyScale);
  return { unitId, unitCode, unitPrice };
}
