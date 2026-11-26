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

export interface ApplyStockMovementResult {
  readonly balanceAfter: string;
  readonly averageCostAfter: string;
  readonly movement: InventoryMovementRecord;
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

    return {
      balanceAfter: nextQuantityOnHand,
      averageCostAfter: nextAverageCost ?? locked.averageCost,
      movement,
    };
  }
}
