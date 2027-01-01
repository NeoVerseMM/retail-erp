import { Inject, Injectable } from "@nestjs/common";
import { formatBaseQuantity, roundCost, roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  calculatePurchaseReturnWac,
  calculateWeightedAverageCost,
  ensureNonNegativeBalance,
} from "../domain/inventory-math.js";
import {
  INVENTORY_REPOSITORY_PORT,
  type InventoryMovementRecord,
  type InventoryMovementTypeValue,
  type InventoryRepositoryPort,
} from "../domain/inventory.repository.js";

export interface ApplyStockMovementInput {
  readonly tenantId: string;
  readonly branchId: string;
  readonly productId: string;
  readonly movementType: InventoryMovementTypeValue;
  readonly quantityDelta: string;
  readonly unitCost: string;
  readonly updateWac: boolean;
  readonly referenceType: string;
  readonly referenceId: string;
  readonly actorId: string;
  readonly allowNegativeStock?: boolean;
  readonly allowArchivedProduct?: boolean;
}

export interface BatchSaleOutOversoldItem {
  readonly productId: string;
  readonly requestedBaseQty: string;
  readonly availableBeforeBaseQty: string;
  readonly balanceAfterBaseQty: string;
  readonly shortfallBaseQty: string;
}

export interface ApplyStockMovementResult {
  readonly balanceAfter: string;
  readonly averageCostAfter: string;
  readonly movement: InventoryMovementRecord;
  readonly oversoldItem?: BatchSaleOutOversoldItem;
}

function detectSaleOutOversell(params: {
  readonly productId: string;
  readonly requestedBaseQty: string;
  readonly quantityOnHandBefore: string;
  readonly reservedQuantity: string;
  readonly nextQuantityOnHand: string;
}): BatchSaleOutOversoldItem | null {
  const requested = toDecimal(params.requestedBaseQty);
  const availableBefore = toDecimal(params.quantityOnHandBefore).minus(
    toDecimal(params.reservedQuantity),
  );
  const afterAvailable = availableBefore.minus(requested);
  if (!afterAvailable.isNegative()) {
    return null;
  }
  const shortfall = availableBefore.gt(0) ? requested.minus(availableBefore) : requested;
  return {
    productId: params.productId,
    requestedBaseQty: formatBaseQuantity(requested),
    availableBeforeBaseQty: formatBaseQuantity(availableBefore),
    balanceAfterBaseQty: formatBaseQuantity(toDecimal(params.nextQuantityOnHand)),
    shortfallBaseQty: formatBaseQuantity(shortfall),
  };
}

/**
 * Public cross-module facade exported by InventoryModule for applying atomic stock movements
 * inside the caller's active UnitOfWork RLS transaction.
 */
@Injectable()
export class InventoryFacade {
  constructor(
    @Inject(INVENTORY_REPOSITORY_PORT) private readonly inventoryRepo: InventoryRepositoryPort,
  ) {}

  async applyStockMovementInCurrentTx(
    input: ApplyStockMovementInput,
  ): Promise<ApplyStockMovementResult> {
    const locked = await this.inventoryRepo.ensureAndLockStockState(
      input.tenantId,
      input.branchId,
      input.productId,
      {
        ...(input.allowNegativeStock !== undefined
          ? { allowNegativeStock: input.allowNegativeStock }
          : {}),
        skipTenantTotalSum: !input.updateWac,
      },
    );

    if (
      !input.allowArchivedProduct &&
      (!locked.productIsActive || locked.productArchivedAt !== null)
    ) {
      throw new ValidationDomainError(
        `Product "${input.productId}" is archived or inactive.`,
        "INACTIVE_PRODUCT",
      );
    }

    const deltaDecimal = toDecimal(input.quantityDelta);
    if (deltaDecimal.isZero()) {
      throw new ValidationDomainError(
        "Stock movement quantityDelta cannot be zero.",
        "ZERO_QUANTITY_NOT_ALLOWED",
      );
    }

    const allowNegative = input.allowNegativeStock ?? locked.allowNegativeStockSetting;
    const nextQuantityOnHand = ensureNonNegativeBalance(
      locked.quantityOnHand,
      deltaDecimal,
      allowNegative,
      locked.reservedQuantity,
    );

    let nextAverageCost: string | undefined;
    let recordedUnitCost: string;

    if (deltaDecimal.gt(0)) {
      const parsedUnitCost = toDecimal(input.unitCost);
      if (!parsedUnitCost.isFinite() || parsedUnitCost.isNegative()) {
        throw new ValidationDomainError(
          "Inbound movement unitCost cannot be negative.",
          "INVALID_UNIT_COST",
        );
      }
      recordedUnitCost =
        input.movementType === "RETURN_IN" && !input.updateWac && parsedUnitCost.isZero()
          ? locked.averageCost
          : roundMoney(parsedUnitCost, 4);
      if (input.updateWac) {
        nextAverageCost = calculateWeightedAverageCost({
          priorQtyOnHand: locked.tenantTotalQuantityOnHand,
          priorAvgCost: locked.averageCost,
          incomingBaseQty: deltaDecimal,
          incomingBaseUnitCost: recordedUnitCost,
        });
      }
    } else if (input.movementType === "PURCHASE_RETURN") {
      const parsedUnitCost = toDecimal(input.unitCost);
      if (!parsedUnitCost.isFinite() || parsedUnitCost.isNegative()) {
        throw new ValidationDomainError(
          "Purchase return unitCost cannot be negative.",
          "INVALID_UNIT_COST",
        );
      }
      recordedUnitCost = roundCost(parsedUnitCost, 4);
      if (input.updateWac) {
        nextAverageCost = calculatePurchaseReturnWac({
          priorQtyOnHand: locked.tenantTotalQuantityOnHand,
          priorAvgCost: locked.averageCost,
          returnBaseQty: deltaDecimal.abs(),
          returnBaseUnitCost: recordedUnitCost,
        });
      }
    } else {
      recordedUnitCost = locked.averageCost;
    }

    await this.inventoryRepo.updateBalanceAndProductCost({
      inventoryId: locked.inventoryId,
      productId: input.productId,
      nextQuantityOnHand,
      ...(nextAverageCost !== undefined ? { nextAverageCost } : {}),
    });

    const movement = await this.inventoryRepo.createInventoryMovement({
      id: uuidv7(),
      tenantId: input.tenantId,
      branchId: input.branchId,
      productId: input.productId,
      movementType: input.movementType,
      quantityDelta: formatBaseQuantity(deltaDecimal),
      balanceAfter: nextQuantityOnHand,
      unitCost: recordedUnitCost,
      referenceType: input.referenceType,
      referenceId: input.referenceId,
      actorId: input.actorId,
    });

    const oversoldItem =
      allowNegative && deltaDecimal.isNegative()
        ? detectSaleOutOversell({
            productId: input.productId,
            requestedBaseQty: deltaDecimal.abs().toString(),
            quantityOnHandBefore: locked.quantityOnHand,
            reservedQuantity: locked.reservedQuantity,
            nextQuantityOnHand,
          })
        : null;

    return {
      balanceAfter: nextQuantityOnHand,
      averageCostAfter: nextAverageCost ?? locked.averageCost,
      movement,
      ...(oversoldItem ? { oversoldItem } : {}),
    };
  }

  /**
   * Applies multiple non-WAC outbound stock deductions (e.g. multi-line POS `SALE_OUT`)
   * in deterministic `productId ASC` lock order using batched SQL locks and `createMany`.
   */
  async applyBatchSaleOutMovementsInCurrentTx(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly referenceType: string;
    readonly referenceId: string;
    readonly actorId: string;
    readonly allowNegativeStock?: boolean;
    readonly deductions: ReadonlyArray<{
      readonly productId: string;
      readonly baseQuantity: string;
    }>;
  }): Promise<{
    readonly totalCost: string;
    readonly oversoldItems: readonly BatchSaleOutOversoldItem[];
  }> {
    if (input.deductions.length === 0) {
      return { totalCost: "0.00", oversoldItems: [] };
    }

    const sortedDeductions = [...input.deductions].sort((a, b) =>
      a.productId.localeCompare(b.productId),
    );

    if (
      !this.inventoryRepo.ensureAndLockBatchStockState ||
      !this.inventoryRepo.applyBatchBalanceUpdatesAndMovements
    ) {
      let totalCostDec = toDecimal("0");
      const oversoldItems: BatchSaleOutOversoldItem[] = [];
      for (const item of sortedDeductions) {
        const res = await this.applyStockMovementInCurrentTx({
          tenantId: input.tenantId,
          branchId: input.branchId,
          productId: item.productId,
          movementType: "SALE_OUT",
          quantityDelta: `-${item.baseQuantity}`,
          unitCost: "0.0000",
          updateWac: false,
          referenceType: input.referenceType,
          referenceId: input.referenceId,
          actorId: input.actorId,
          ...(input.allowNegativeStock !== undefined
            ? { allowNegativeStock: input.allowNegativeStock }
            : {}),
        });
        totalCostDec = totalCostDec.plus(
          toDecimal(item.baseQuantity).times(toDecimal(res.movement.unitCost)),
        );
        if (res.oversoldItem) {
          oversoldItems.push(res.oversoldItem);
        }
      }
      return { totalCost: roundMoney(totalCostDec, 2), oversoldItems };
    }

    const lockedMap = await this.inventoryRepo.ensureAndLockBatchStockState(
      input.tenantId,
      input.branchId,
      sortedDeductions.map((d) => d.productId),
      input.allowNegativeStock !== undefined
        ? { allowNegativeStock: input.allowNegativeStock }
        : undefined,
    );

    const updates: Array<{ inventoryId: string; nextQuantityOnHand: string }> = [];
    const movements: Array<{
      id: string;
      tenantId: string;
      branchId: string;
      productId: string;
      movementType: "SALE_OUT";
      quantityDelta: string;
      balanceAfter: string;
      unitCost: string;
      referenceType: string;
      referenceId: string;
      actorId: string;
    }> = [];
    const oversoldItems: BatchSaleOutOversoldItem[] = [];

    for (const item of sortedDeductions) {
      const locked = lockedMap.get(item.productId);
      if (!locked) {
        throw new ValidationDomainError(
          `Product "${item.productId}" not found.`,
          "PRODUCT_NOT_FOUND",
        );
      }
      if (!locked.productIsActive || locked.productArchivedAt !== null) {
        throw new ValidationDomainError(
          `Product "${item.productId}" is archived or inactive.`,
          "INACTIVE_PRODUCT",
        );
      }

      const deltaDecimal = toDecimal(`-${item.baseQuantity}`);
      if (deltaDecimal.isZero()) {
        throw new ValidationDomainError(
          "Stock movement quantityDelta cannot be zero.",
          "ZERO_QUANTITY_NOT_ALLOWED",
        );
      }

      const allowNegative = input.allowNegativeStock ?? locked.allowNegativeStockSetting;
      const nextQuantityOnHand = ensureNonNegativeBalance(
        locked.quantityOnHand,
        deltaDecimal,
        allowNegative,
        locked.reservedQuantity,
      );

      if (allowNegative) {
        const oversold = detectSaleOutOversell({
          productId: item.productId,
          requestedBaseQty: item.baseQuantity,
          quantityOnHandBefore: locked.quantityOnHand,
          reservedQuantity: locked.reservedQuantity,
          nextQuantityOnHand,
        });
        if (oversold) {
          oversoldItems.push(oversold);
        }
      }

      updates.push({
        inventoryId: locked.inventoryId,
        nextQuantityOnHand,
      });
      movements.push({
        id: uuidv7(),
        tenantId: input.tenantId,
        branchId: input.branchId,
        productId: item.productId,
        movementType: "SALE_OUT",
        quantityDelta: formatBaseQuantity(deltaDecimal),
        balanceAfter: nextQuantityOnHand,
        unitCost: locked.averageCost,
        referenceType: input.referenceType,
        referenceId: input.referenceId,
        actorId: input.actorId,
      });
    }

    await this.inventoryRepo.applyBatchBalanceUpdatesAndMovements({
      tenantId: input.tenantId,
      updates,
      movements,
    });

    const totalCostDec = movements.reduce(
      (acc, m) => acc.plus(toDecimal(m.quantityDelta).abs().times(toDecimal(m.unitCost))),
      toDecimal("0"),
    );
    return { totalCost: roundMoney(totalCostDec, 2), oversoldItems };
  }
}
