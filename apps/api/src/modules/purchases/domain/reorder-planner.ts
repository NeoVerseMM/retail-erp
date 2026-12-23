import {
  MONEY_SCALE,
  QUANTITY_SCALE,
  convertToExactBaseQuantity,
  formatBaseQuantity,
  roundMoneyForCurrency,
  roundQuantity,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";

export type ReorderSuggestionStatus = "READY_TO_ORDER" | "MISSING_SUPPLIER" | "COVERED_BY_OPEN_PO";

export const REORDER_SUGGESTION_STATUSES: readonly ReorderSuggestionStatus[] = [
  "READY_TO_ORDER",
  "MISSING_SUPPLIER",
  "COVERED_BY_OPEN_PO",
];

export interface ReorderCandidateInput {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly baseUnitId: string;
  readonly baseUnitCode: string;
  readonly baseUnitAllowsDecimal: boolean;
  readonly purchaseUnitId: string | null;
  readonly purchaseUnitCode: string | null;
  readonly purchaseUnitAllowsDecimal: boolean | null;
  readonly purchaseUnitConversionFactor: string | null;
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly openOnOrderBaseQuantity: string;
  readonly reorderLevel: string;
  readonly averageCost: string;
  readonly preferredSupplier: {
    readonly supplierId: string;
    readonly supplierCode: string;
    readonly supplierName: string;
    readonly supplierProductCode: string | null;
    readonly lastPurchasePrice: string | null;
    readonly leadTimeDays: number | null;
    readonly isPreferred: boolean;
  } | null;
}

export interface PlannedReorderItem {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly baseUnitId: string;
  readonly baseUnitCode: string;
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly availableQuantity: string;
  readonly openOnOrderQuantity: string;
  readonly projectedQuantity: string;
  readonly reorderLevel: string;
  readonly shortfallQuantity: string;
  readonly suggestedUnitId: string;
  readonly suggestedUnitCode: string;
  readonly suggestedUnitAllowsDecimal: boolean;
  readonly suggestedConversionFactor: string;
  readonly suggestedOrderQuantity: string;
  readonly suggestedBaseQuantity: string;
  readonly suggestedUnitCost: string;
  readonly estimatedLineTotal: string;
  readonly status: ReorderSuggestionStatus;
  readonly supplierId: string | null;
  readonly supplierCode: string | null;
  readonly supplierName: string | null;
  readonly supplierProductCode: string | null;
  readonly isPreferredSupplier: boolean;
  readonly leadTimeDays: number | null;
}

export interface PlannedReorderSupplierGroup {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly itemCount: number;
  readonly maxLeadTimeDays: number | null;
  readonly estimatedTotalAmount: string;
  readonly items: readonly PlannedReorderItem[];
}

export interface PlannedReorderQueue {
  readonly summary: {
    readonly totalLowStockItems: number;
    readonly readyToOrderItems: number;
    readonly missingSupplierItems: number;
    readonly coveredByOpenPoItems: number;
    readonly supplierGroupCount: number;
    readonly estimatedTotalAmount: string;
  };
  readonly groups: readonly PlannedReorderSupplierGroup[];
  readonly unassignedItems: readonly PlannedReorderItem[];
  readonly coveredItems: readonly PlannedReorderItem[];
}

export function planReorderSuggestions(
  candidates: readonly ReorderCandidateInput[],
  options?: {
    readonly currencyScale?: number;
    readonly includeCovered?: boolean;
  },
): PlannedReorderQueue {
  const currencyScale = options?.currencyScale ?? MONEY_SCALE;
  const includeCovered = options?.includeCovered ?? false;

  const readyItems: PlannedReorderItem[] = [];
  const unassignedItems: PlannedReorderItem[] = [];
  const coveredItems: PlannedReorderItem[] = [];

  for (const row of candidates) {
    const reorderLevel = toDecimal(row.reorderLevel);
    if (reorderLevel.lte(0)) {
      continue;
    }

    const onHand = toDecimal(row.quantityOnHand);
    const reserved = toDecimal(row.reservedQuantity);
    const available = onHand.minus(reserved);
    const onOrder = toDecimal(row.openOnOrderBaseQuantity);
    const projected = available.plus(onOrder);

    const usePurchaseUnit =
      row.purchaseUnitId !== null &&
      row.purchaseUnitCode !== null &&
      row.purchaseUnitAllowsDecimal !== null &&
      row.purchaseUnitConversionFactor !== null &&
      toDecimal(row.purchaseUnitConversionFactor).gt(0);

    const suggestedUnitId = usePurchaseUnit ? row.purchaseUnitId! : row.baseUnitId;
    const suggestedUnitCode = usePurchaseUnit ? row.purchaseUnitCode! : row.baseUnitCode;
    const suggestedUnitAllowsDecimal = usePurchaseUnit
      ? row.purchaseUnitAllowsDecimal!
      : row.baseUnitAllowsDecimal;
    const factor = usePurchaseUnit ? toDecimal(row.purchaseUnitConversionFactor!) : toDecimal("1");

    const baseUnitPrice =
      row.preferredSupplier?.lastPurchasePrice &&
      toDecimal(row.preferredSupplier.lastPurchasePrice).gt(0)
        ? toDecimal(row.preferredSupplier.lastPurchasePrice)
        : toDecimal(row.averageCost);
    const suggestedUnitCost = toDecimal(
      roundMoneyForCurrency(baseUnitPrice.times(factor), currencyScale),
    ).toFixed(2);

    const coveredByOpenPo = projected.gt(reorderLevel);
    if (coveredByOpenPo) {
      if (includeCovered) {
        coveredItems.push({
          branchId: row.branchId,
          branchCode: row.branchCode,
          branchName: row.branchName,
          branchNameSecondary: row.branchNameSecondary,
          productId: row.productId,
          sku: row.sku,
          productName: row.productName,
          productNameSecondary: row.productNameSecondary,
          baseUnitId: row.baseUnitId,
          baseUnitCode: row.baseUnitCode,
          quantityOnHand: toDecimal(roundQuantity(onHand, QUANTITY_SCALE)).toFixed(QUANTITY_SCALE),
          reservedQuantity: toDecimal(roundQuantity(reserved, QUANTITY_SCALE)).toFixed(
            QUANTITY_SCALE,
          ),
          availableQuantity: toDecimal(roundQuantity(available, QUANTITY_SCALE)).toFixed(
            QUANTITY_SCALE,
          ),
          openOnOrderQuantity: toDecimal(roundQuantity(onOrder, QUANTITY_SCALE)).toFixed(
            QUANTITY_SCALE,
          ),
          projectedQuantity: toDecimal(roundQuantity(projected, QUANTITY_SCALE)).toFixed(
            QUANTITY_SCALE,
          ),
          reorderLevel: toDecimal(roundQuantity(reorderLevel, QUANTITY_SCALE)).toFixed(
            QUANTITY_SCALE,
          ),
          shortfallQuantity: "0.0000",
          suggestedUnitId,
          suggestedUnitCode,
          suggestedUnitAllowsDecimal,
          suggestedConversionFactor: factor.toFixed(6),
          suggestedOrderQuantity: "0.0000",
          suggestedBaseQuantity: formatBaseQuantity(toDecimal("0")),
          suggestedUnitCost,
          estimatedLineTotal: "0.00",
          status: "COVERED_BY_OPEN_PO",
          supplierId: row.preferredSupplier?.supplierId ?? null,
          supplierCode: row.preferredSupplier?.supplierCode ?? null,
          supplierName: row.preferredSupplier?.supplierName ?? null,
          supplierProductCode: row.preferredSupplier?.supplierProductCode ?? null,
          isPreferredSupplier: row.preferredSupplier?.isPreferred ?? false,
          leadTimeDays: row.preferredSupplier?.leadTimeDays ?? null,
        });
      }
      continue;
    }

    const shortfall = reorderLevel.minus(projected);
    const normalizedShortfall = shortfall.gt(0) ? shortfall : toDecimal("0");
    // Replenish to a 2x reorder-level target buffer (at least 1 unit when discrete)
    const targetStock = reorderLevel.times(toDecimal("2"));
    const targetBaseNeed = targetStock.minus(projected);
    const rawOrderQty = targetBaseNeed.div(factor);

    let suggestedOrderQty: ReturnType<typeof toDecimal>;
    if (!suggestedUnitAllowsDecimal) {
      const ceiled = rawOrderQty.ceil();
      suggestedOrderQty = ceiled.lt(1) ? toDecimal("1") : ceiled;
    } else {
      const rounded = toDecimal(roundQuantity(rawOrderQty, QUANTITY_SCALE));
      suggestedOrderQty = rounded.lte(0) ? toDecimal("1") : rounded;
    }

    const suggestedBaseQty = convertToExactBaseQuantity(suggestedOrderQty, factor);
    const estimatedLineTotal = toDecimal(
      roundMoneyForCurrency(suggestedOrderQty.times(toDecimal(suggestedUnitCost)), currencyScale),
    ).toFixed(2);

    const status: ReorderSuggestionStatus = row.preferredSupplier
      ? "READY_TO_ORDER"
      : "MISSING_SUPPLIER";

    const item: PlannedReorderItem = {
      branchId: row.branchId,
      branchCode: row.branchCode,
      branchName: row.branchName,
      branchNameSecondary: row.branchNameSecondary,
      productId: row.productId,
      sku: row.sku,
      productName: row.productName,
      productNameSecondary: row.productNameSecondary,
      baseUnitId: row.baseUnitId,
      baseUnitCode: row.baseUnitCode,
      quantityOnHand: toDecimal(roundQuantity(onHand, QUANTITY_SCALE)).toFixed(QUANTITY_SCALE),
      reservedQuantity: toDecimal(roundQuantity(reserved, QUANTITY_SCALE)).toFixed(QUANTITY_SCALE),
      availableQuantity: toDecimal(roundQuantity(available, QUANTITY_SCALE)).toFixed(
        QUANTITY_SCALE,
      ),
      openOnOrderQuantity: toDecimal(roundQuantity(onOrder, QUANTITY_SCALE)).toFixed(
        QUANTITY_SCALE,
      ),
      projectedQuantity: toDecimal(roundQuantity(projected, QUANTITY_SCALE)).toFixed(
        QUANTITY_SCALE,
      ),
      reorderLevel: toDecimal(roundQuantity(reorderLevel, QUANTITY_SCALE)).toFixed(QUANTITY_SCALE),
      shortfallQuantity: toDecimal(roundQuantity(normalizedShortfall, QUANTITY_SCALE)).toFixed(
        QUANTITY_SCALE,
      ),
      suggestedUnitId,
      suggestedUnitCode,
      suggestedUnitAllowsDecimal,
      suggestedConversionFactor: factor.toFixed(6),
      suggestedOrderQuantity: suggestedOrderQty.toFixed(QUANTITY_SCALE),
      suggestedBaseQuantity: formatBaseQuantity(suggestedBaseQty),
      suggestedUnitCost,
      estimatedLineTotal,
      status,
      supplierId: row.preferredSupplier?.supplierId ?? null,
      supplierCode: row.preferredSupplier?.supplierCode ?? null,
      supplierName: row.preferredSupplier?.supplierName ?? null,
      supplierProductCode: row.preferredSupplier?.supplierProductCode ?? null,
      isPreferredSupplier: row.preferredSupplier?.isPreferred ?? false,
      leadTimeDays: row.preferredSupplier?.leadTimeDays ?? null,
    };

    if (row.preferredSupplier) {
      readyItems.push(item);
    } else {
      unassignedItems.push(item);
    }
  }

  const sortUrgent = (a: PlannedReorderItem, b: PlannedReorderItem): number => {
    const branchCmp = a.branchCode.localeCompare(b.branchCode);
    if (branchCmp !== 0) return branchCmp;
    const availCmp = toDecimal(a.availableQuantity).comparedTo(toDecimal(b.availableQuantity));
    if (availCmp !== 0) return availCmp;
    return a.sku.localeCompare(b.sku);
  };

  unassignedItems.sort(sortUrgent);
  coveredItems.sort(sortUrgent);

  const groupedMap = new Map<string, PlannedReorderItem[]>();
  for (const item of readyItems) {
    const key = `${item.branchId}:${item.supplierId}`;
    const existing = groupedMap.get(key);
    if (existing) {
      existing.push(item);
    } else {
      groupedMap.set(key, [item]);
    }
  }

  const groups: PlannedReorderSupplierGroup[] = [];
  for (const items of groupedMap.values()) {
    items.sort(sortUrgent);
    const first = items[0]!;
    const estimatedTotalAmount = toDecimal(
      roundMoneyForCurrency(
        sumMoney(
          items.map((entry) => entry.estimatedLineTotal),
          4,
        ),
        currencyScale,
      ),
    ).toFixed(2);
    const leadTimes = items
      .map((entry) => entry.leadTimeDays)
      .filter((days): days is number => days !== null);
    const maxLeadTimeDays = leadTimes.length > 0 ? Math.max(...leadTimes) : null;

    groups.push({
      branchId: first.branchId,
      branchCode: first.branchCode,
      branchName: first.branchName,
      branchNameSecondary: first.branchNameSecondary,
      supplierId: first.supplierId!,
      supplierCode: first.supplierCode!,
      supplierName: first.supplierName!,
      itemCount: items.length,
      maxLeadTimeDays,
      estimatedTotalAmount,
      items,
    });
  }

  groups.sort((a, b) => {
    const branchCmp = a.branchCode.localeCompare(b.branchCode);
    if (branchCmp !== 0) return branchCmp;
    return a.supplierName.localeCompare(b.supplierName);
  });

  const estimatedTotalAmount = toDecimal(
    roundMoneyForCurrency(
      sumMoney(
        groups.map((g) => g.estimatedTotalAmount),
        4,
      ),
      currencyScale,
    ),
  ).toFixed(2);

  return {
    summary: {
      totalLowStockItems: readyItems.length + unassignedItems.length + coveredItems.length,
      readyToOrderItems: readyItems.length,
      missingSupplierItems: unassignedItems.length,
      coveredByOpenPoItems: coveredItems.length,
      supplierGroupCount: groups.length,
      estimatedTotalAmount,
    },
    groups,
    unassignedItems,
    coveredItems,
  };
}
