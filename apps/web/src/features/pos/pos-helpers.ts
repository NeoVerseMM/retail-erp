import {
  addMoney,
  compareDecimal,
  formatBaseQuantity,
  MONEY_SCALE,
  QUANTITY_SCALE,
  roundMoney,
  roundMoneyForCurrency,
  subtractMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import type { CounterDrawerOccupancy } from "@/features/cash/cash-helpers";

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

/**
 * Reuses `prevKey` while the checkout cart/tender signature is unchanged so retries on
 * network timeouts remain idempotent, and mints a fresh key only when payload changes.
 */
export function nextCheckoutIdempotencyKey(
  prevSignature: string | null,
  nextSignature: string,
  prevKey: string | null,
  createKey: () => string,
): { readonly key: string; readonly signature: string } {
  if (prevKey && prevSignature === nextSignature) {
    return { key: prevKey, signature: nextSignature };
  }
  return { key: createKey(), signature: nextSignature };
}

const MMK_QUICK_TENDER_STEPS = [1000, 5000, 10000, 20000, 50000, 100000] as const;

/**
 * Builds deduplicated quick-cash tender suggestions starting with exact grand total
 * followed by practical rounded-up MMK banknote denominations.
 */
export function buildQuickCashTenderAmounts(
  grandTotal: string,
  currencyScale = MONEY_SCALE,
): readonly string[] {
  const trimmed = grandTotal.trim();
  if (!trimmed) {
    return [];
  }

  let totalDec;
  try {
    totalDec = toDecimal(roundMoneyForCurrency(trimmed, currencyScale));
  } catch {
    return [];
  }

  if (!totalDec.isFinite() || totalDec.lte(0)) {
    return [];
  }

  const seen = new Set<string>();
  const results: string[] = [];

  const exactStr = roundMoney(totalDec, currencyScale);
  seen.add(exactStr);
  results.push(exactStr);

  for (const step of MMK_QUICK_TENDER_STEPS) {
    const stepDec = toDecimal(String(step));
    const roundedUp = totalDec.div(stepDec).ceil().mul(stepDec);
    const formatted = roundMoney(roundedUp, currencyScale);
    if (!seen.has(formatted)) {
      seen.add(formatted);
      results.push(formatted);
    }
    if (results.length >= 5) {
      break;
    }
  }

  return results;
}

export type PosDrawerSaleGateReason =
  | "DRAWER_CLOSED"
  | "PENDING_HANDOVER"
  | "OCCUPIED_BY_OTHER"
  | "NO_DRAWER_CONFIGURED"
  | "STALE_SESSION_DATE";

export interface PosDrawerSaleGateResult {
  readonly blocked: boolean;
  readonly reason: PosDrawerSaleGateReason | null;
  readonly todayBusinessDate: string;
  readonly sessionBusinessDate: string | null;
  readonly sessionNumber: string | null;
  readonly occupiedByName: string | null;
  readonly occupiedSessionNumber: string | null;
}

/**
 * Evaluates whether the current counter staff member is permitted to complete a POS sale.
 * Sales require an OPEN cash drawer session owned by the active staff member for today's
 * business date in the shop's timezone.
 */
export function evaluatePosDrawerSaleGate(params: {
  readonly occupancy: CounterDrawerOccupancy;
  readonly todayBusinessDate: string;
  readonly isLoading: boolean;
}): PosDrawerSaleGateResult {
  const { occupancy, todayBusinessDate, isLoading } = params;

  if (isLoading) {
    return {
      blocked: false,
      reason: null,
      todayBusinessDate,
      sessionBusinessDate: null,
      sessionNumber: null,
      occupiedByName: null,
      occupiedSessionNumber: null,
    };
  }

  if (occupancy.ownSession) {
    if (occupancy.ownSession.businessDate !== todayBusinessDate) {
      return {
        blocked: true,
        reason: "STALE_SESSION_DATE",
        todayBusinessDate,
        sessionBusinessDate: occupancy.ownSession.businessDate,
        sessionNumber: occupancy.ownSession.sessionNumber,
        occupiedByName: null,
        occupiedSessionNumber: null,
      };
    }
    return {
      blocked: false,
      reason: null,
      todayBusinessDate,
      sessionBusinessDate: occupancy.ownSession.businessDate,
      sessionNumber: occupancy.ownSession.sessionNumber,
      occupiedByName: null,
      occupiedSessionNumber: null,
    };
  }

  if (occupancy.state === "OCCUPIED_NO_FREE_DRAWER") {
    return {
      blocked: true,
      reason: "OCCUPIED_BY_OTHER",
      todayBusinessDate,
      sessionBusinessDate: null,
      sessionNumber: null,
      occupiedByName: occupancy.primaryOtherSession?.cashierName ?? null,
      occupiedSessionNumber: occupancy.primaryOtherSession?.sessionNumber ?? null,
    };
  }

  if (occupancy.state === "NO_DRAWER_CONFIGURED") {
    return {
      blocked: true,
      reason: "NO_DRAWER_CONFIGURED",
      todayBusinessDate,
      sessionBusinessDate: null,
      sessionNumber: null,
      occupiedByName: null,
      occupiedSessionNumber: null,
    };
  }

  if (occupancy.state === "PENDING_HANDOVER") {
    return {
      blocked: true,
      reason: "PENDING_HANDOVER",
      todayBusinessDate,
      sessionBusinessDate: null,
      sessionNumber: occupancy.pendingHandover?.sessionNumber ?? null,
      occupiedByName: occupancy.pendingHandover?.cashierName ?? null,
      occupiedSessionNumber: occupancy.pendingHandover?.sessionNumber ?? null,
    };
  }

  return {
    blocked: true,
    reason: "DRAWER_CLOSED",
    todayBusinessDate,
    sessionBusinessDate: null,
    sessionNumber: null,
    occupiedByName: null,
    occupiedSessionNumber: null,
  };
}

export interface PosStockLookupProduct {
  readonly id: string;
  readonly sku: string;
  readonly baseUnitId: string;
  readonly baseUnitCode: string;
  readonly unitConversions?: ReadonlyArray<{
    readonly unitId: string;
    readonly factorToBase: string;
  }>;
}

export interface PosBranchStockEntry {
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly baseUnitCode?: string;
}

/**
 * Resolves available branch stock (`quantityOnHand - reservedQuantity`) in base units.
 * Returns `null` when stock has not finished loading or inventory visibility is unavailable.
 */
export function resolveProductAvailableStock(params: {
  readonly branchStock?: PosBranchStockEntry;
  readonly lookupQuantityOnHand?: string | null;
  readonly stockReady: boolean;
}): string | null {
  if (params.branchStock) {
    try {
      return formatBaseQuantity(
        toDecimal(params.branchStock.quantityOnHand).minus(
          toDecimal(params.branchStock.reservedQuantity),
        ),
      );
    } catch {
      return "0.0000";
    }
  }
  if (typeof params.lookupQuantityOnHand === "string" && params.lookupQuantityOnHand.trim()) {
    try {
      return formatBaseQuantity(toDecimal(params.lookupQuantityOnHand.trim()));
    } catch {
      return "0.0000";
    }
  }
  return params.stockReady ? "0.0000" : null;
}

export function isStockZeroOrLess(availableStock: string | null): boolean {
  if (availableStock === null) {
    return false;
  }
  try {
    return compareDecimal(availableStock, "0") <= 0;
  } catch {
    return false;
  }
}

export type CartStockIssueKind = "OUT_OF_STOCK" | "INSUFFICIENT_STOCK";

export interface CartProductStockIssue {
  readonly productId: string;
  readonly sku: string;
  readonly baseUnitCode: string;
  readonly kind: CartStockIssueKind;
  readonly availableBaseQty: string;
  readonly requestedBaseQty: string;
}

export interface CartStockEvaluation {
  readonly hasBlockingIssue: boolean;
  readonly issues: readonly CartProductStockIssue[];
  readonly issuesByProductId: ReadonlyMap<string, CartProductStockIssue>;
}

/**
 * Evaluates cumulative requested base quantities across all active POS cart lines
 * (accounting for multi-UOM conversion factors via exact decimal arithmetic) and
 * flags products with 0 on-hand stock or insufficient available stock.
 */
export function evaluateCartStockIssues(params: {
  readonly lines: ReadonlyArray<{
    readonly productId: string;
    readonly unitId: string;
    readonly quantity: string;
  }>;
  readonly productMap: ReadonlyMap<string, PosStockLookupProduct>;
  readonly branchStockMap: ReadonlyMap<string, PosBranchStockEntry>;
  readonly lookupQuantityByProductId?: ReadonlyMap<string, string>;
  readonly stockReady: boolean;
  readonly previewLines?: ReadonlyArray<{
    readonly productId: string;
    readonly sku: string;
    readonly availableBranchStock: string;
    readonly hasSufficientStock: boolean;
  }>;
}): CartStockEvaluation {
  const requestedByProduct = new Map<string, string>();
  const productOrder: string[] = [];

  for (const line of params.lines) {
    const pid = line.productId.trim();
    const rawQty = line.quantity.trim();
    if (!pid || !rawQty) {
      continue;
    }
    const product = params.productMap.get(pid);
    const unitId = line.unitId.trim() || product?.baseUnitId || "";
    const factor =
      product && unitId && unitId !== product.baseUnitId
        ? (product.unitConversions?.find((conv) => conv.unitId === unitId)?.factorToBase ?? "1")
        : "1";
    let lineBaseQty: string;
    try {
      const dec = toDecimal(rawQty).times(toDecimal(factor));
      if (!dec.isFinite() || dec.lte(0)) {
        continue;
      }
      lineBaseQty = formatBaseQuantity(dec);
    } catch {
      continue;
    }

    if (!requestedByProduct.has(pid)) {
      productOrder.push(pid);
    }
    const prev = requestedByProduct.get(pid) ?? "0.0000";
    requestedByProduct.set(pid, formatBaseQuantity(toDecimal(prev).plus(toDecimal(lineBaseQty))));
  }

  const previewByProduct = new Map(
    (params.previewLines ?? []).map((line) => [line.productId, line]),
  );

  const issues: CartProductStockIssue[] = [];
  const issuesByProductId = new Map<string, CartProductStockIssue>();

  for (const pid of productOrder) {
    const requestedBaseQty = requestedByProduct.get(pid) ?? "0.0000";
    const product = params.productMap.get(pid);
    const branchStock = params.branchStockMap.get(pid);
    const previewLine = previewByProduct.get(pid);
    const availableBaseQty =
      resolveProductAvailableStock({
        branchStock,
        lookupQuantityOnHand:
          params.lookupQuantityByProductId?.get(pid) ?? previewLine?.availableBranchStock ?? null,
        stockReady: params.stockReady,
      }) ?? (previewLine ? formatBaseQuantity(toDecimal(previewLine.availableBranchStock)) : null);

    if (availableBaseQty === null) {
      continue;
    }

    const isOut = compareDecimal(availableBaseQty, "0") <= 0;
    const isInsufficient =
      !isOut &&
      (compareDecimal(requestedBaseQty, availableBaseQty) > 0 ||
        previewLine?.hasSufficientStock === false);

    if (isOut || isInsufficient) {
      const issue: CartProductStockIssue = {
        productId: pid,
        sku: product?.sku ?? previewLine?.sku ?? pid,
        baseUnitCode: branchStock?.baseUnitCode ?? product?.baseUnitCode ?? "",
        kind: isOut ? "OUT_OF_STOCK" : "INSUFFICIENT_STOCK",
        availableBaseQty,
        requestedBaseQty,
      };
      issues.push(issue);
      issuesByProductId.set(pid, issue);
    }
  }

  return {
    hasBlockingIssue: issues.length > 0,
    issues,
    issuesByProductId,
  };
}

/**
 * Fetches remaining paginated pages (2..cappedTotalPages) in bounded sequential chunks
 * so large POS catalogs/inventories do not trigger API rate-limit (429) bursts.
 */
export async function fetchRemainingPagesInChunks<T>(params: {
  readonly totalPages: number;
  readonly maxPages?: number;
  readonly chunkSize?: number;
  readonly fetchPage: (page: number) => Promise<readonly T[]>;
}): Promise<{ readonly items: T[]; readonly isTruncated: boolean }> {
  const maxPages = params.maxPages ?? 25;
  const chunkSize = Math.max(1, params.chunkSize ?? 4);
  const isTruncated = params.totalPages > maxPages;
  const cappedPages = Math.min(params.totalPages, maxPages);
  const items: T[] = [];

  for (let start = 2; start <= cappedPages; start += chunkSize) {
    const end = Math.min(start + chunkSize - 1, cappedPages);
    const pageNumbers: number[] = [];
    for (let page = start; page <= end; page += 1) {
      pageNumbers.push(page);
    }
    const chunkResults = await Promise.all(pageNumbers.map((page) => params.fetchPage(page)));
    for (const pageItems of chunkResults) {
      items.push(...pageItems);
    }
  }

  return { items, isTruncated };
}

export type PosStockPillTone = "ok" | "low" | "oos";

export interface PosStockPillDisplay {
  readonly tone: PosStockPillTone;
  readonly label: string;
}

/**
 * Formats the Option A locked single-line stock pill on POS catalog tiles & list rows.
 * Omits redundant unit suffixes when the base stock unit matches the displayed sale `/UNIT`
 * to prevent wrapping across adjacent tiles, while preserving unit clarity on multi-UOM items.
 */
export function resolvePosStockPillDisplay(params: {
  readonly compactStockQty: string | null;
  readonly isOutOfStock: boolean;
  readonly isLowStock: boolean;
  readonly stockUnitCode: string;
  readonly saleUnitCode: string;
  readonly stockOutCueLabel: string;
  readonly stockLowCueLabel: string;
}): PosStockPillDisplay | null {
  if (params.compactStockQty === null) {
    return null;
  }

  if (params.isOutOfStock) {
    return {
      tone: "oos",
      label: params.stockOutCueLabel,
    };
  }

  const showUnitSuffix =
    params.stockUnitCode.trim().toUpperCase() !== params.saleUnitCode.trim().toUpperCase();

  if (params.isLowStock) {
    return {
      tone: "low",
      label: showUnitSuffix
        ? `${params.stockLowCueLabel} · ${params.compactStockQty} ${params.stockUnitCode}`
        : `${params.stockLowCueLabel} · ${params.compactStockQty}`,
    };
  }

  return {
    tone: "ok",
    label: showUnitSuffix
      ? `${params.compactStockQty} ${params.stockUnitCode}`
      : params.compactStockQty,
  };
}
