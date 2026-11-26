export type InventoryMovementTypeValue =
  | "PURCHASE_IN"
  | "PURCHASE_RETURN"
  | "SALE_OUT"
  | "RETURN_IN"
  | "ADJUSTMENT"
  | "OPENING_BALANCE"
  | "TRANSFER_OUT"
  | "TRANSFER_IN";

export type StockAdjustmentReasonValue = "DAMAGE" | "SHRINKAGE" | "COUNT_CORRECTION" | "OPENING";

export interface InventoryBalanceRecord {
  readonly id: string;
  readonly tenantId: string;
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
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly averageCost: string;
  readonly reorderLevel: string;
  readonly isLowStock: boolean;
  readonly updatedAt: Date;
}

export interface InventoryMovementRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly movementType: InventoryMovementTypeValue;
  readonly quantityDelta: string;
  readonly balanceAfter: string;
  readonly unitCost: string;
  readonly referenceType: string;
  readonly referenceId: string;
  readonly actorId: string;
  readonly createdAt: Date;
}

export interface StockAdjustmentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchNameSecondary: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly adjustmentNumber: string;
  readonly reasonCode: StockAdjustmentReasonValue;
  readonly unitId: string | null;
  readonly unitCode: string | null;
  readonly enteredQuantity: string | null;
  readonly conversionFactor: string | null;
  readonly quantityDelta: string;
  readonly unitCost: string | null;
  readonly notes: string | null;
  readonly approvedById: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
}

export interface LockedInventoryProductState {
  readonly inventoryId: string;
  readonly quantityOnHand: string;
  readonly tenantTotalQuantityOnHand: string;
  readonly reservedQuantity: string;
  readonly averageCost: string;
  readonly productIsActive: boolean;
  readonly productArchivedAt: Date | null;
  readonly allowNegativeStockSetting: boolean;
}

export interface InventoryUnitResolution {
  readonly productId: string;
  readonly baseUnitId: string;
  readonly baseUnitAllowsDecimal: boolean;
  readonly selectedUnitId: string;
  readonly selectedUnitAllowsDecimal: boolean;
  readonly factorToBase: string;
  readonly productIsActive: boolean;
  readonly productArchivedAt: Date | null;
}

export interface ListInventoryFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly productId?: string;
  readonly search?: string;
  readonly lowStockOnly: boolean;
}

export interface ListMovementsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly productId?: string;
  readonly movementType?: InventoryMovementTypeValue;
}

export interface ListStockAdjustmentsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly productId?: string;
  readonly reasonCode?: StockAdjustmentReasonValue;
}

export interface InventoryRepositoryPort {
  listBalances(filter: ListInventoryFilter): Promise<{
    readonly items: readonly InventoryBalanceRecord[];
    readonly totalItems: number;
  }>;
  listMovements(filter: ListMovementsFilter): Promise<{
    readonly items: readonly InventoryMovementRecord[];
    readonly totalItems: number;
  }>;
  listStockAdjustments(filter: ListStockAdjustmentsFilter): Promise<{
    readonly items: readonly StockAdjustmentRecord[];
    readonly totalItems: number;
  }>;
  assertActiveBranchExists(branchId: string): Promise<void>;
  resolveProductUnit(productId: string, unitId?: string): Promise<InventoryUnitResolution>;
  ensureAndLockStockState(
    tenantId: string,
    branchId: string,
    productId: string,
  ): Promise<LockedInventoryProductState>;
  updateBalanceAndProductCost(input: {
    readonly inventoryId: string;
    readonly productId: string;
    readonly nextQuantityOnHand: string;
    readonly nextAverageCost?: string;
  }): Promise<void>;
  createInventoryMovement(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly productId: string;
    readonly movementType: InventoryMovementTypeValue;
    readonly quantityDelta: string;
    readonly balanceAfter: string;
    readonly unitCost: string;
    readonly referenceType: string;
    readonly referenceId: string;
    readonly actorId: string;
  }): Promise<InventoryMovementRecord>;
  createStockAdjustment(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly productId: string;
    readonly unitId: string;
    readonly adjustmentNumber: string;
    readonly reasonCode: StockAdjustmentReasonValue;
    readonly enteredQuantity: string;
    readonly conversionFactor: string;
    readonly quantityDelta: string;
    readonly unitCost: string | null;
    readonly notes: string | null;
    readonly approvedById: string | null;
    readonly createdById: string;
  }): Promise<StockAdjustmentRecord>;
}

export const INVENTORY_REPOSITORY_PORT = Symbol("INVENTORY_REPOSITORY_PORT");
