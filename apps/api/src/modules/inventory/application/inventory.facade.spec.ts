import { describe, expect, it, vi } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type {
  InventoryRepositoryPort,
  LockedInventoryProductState,
} from "../domain/inventory.repository.js";
import { InventoryFacade } from "./inventory.facade.js";

const TENANT_ID = "01930000-0000-7000-8000-000000000999";
const BRANCH_ID = "01930000-0000-7000-8000-000000000050";
const ACTOR_ID = "01930000-0000-7000-8000-000000000001";
const INVOICE_ID = "01930000-0000-7000-8000-000000000777";

function makeLockedState(
  overrides: Partial<LockedInventoryProductState> = {},
): LockedInventoryProductState {
  return {
    inventoryId: "01930000-0000-7000-8000-000000000501",
    quantityOnHand: "10.0000",
    tenantTotalQuantityOnHand: "10.0000",
    reservedQuantity: "0.0000",
    averageCost: "500.0000",
    productIsActive: true,
    productArchivedAt: null,
    allowNegativeStockSetting: false,
    ...overrides,
  };
}

describe("InventoryFacade.applyBatchSaleOutMovementsInCurrentTx oversell detection", () => {
  it("returns empty oversoldItems when available stock covers all requested deductions", async () => {
    const lockedMap = new Map<string, LockedInventoryProductState>([
      [
        "prod-a",
        makeLockedState({
          inventoryId: "inv-a",
          quantityOnHand: "10.0000",
          reservedQuantity: "2.0000",
          averageCost: "400.0000",
        }),
      ],
      [
        "prod-b",
        makeLockedState({
          inventoryId: "inv-b",
          quantityOnHand: "5.0000",
          reservedQuantity: "0.0000",
          averageCost: "100.0000",
        }),
      ],
    ]);

    const applyBatchMock = vi.fn().mockResolvedValue(undefined);
    const repo = {
      ensureAndLockBatchStockState: vi.fn().mockResolvedValue(lockedMap),
      applyBatchBalanceUpdatesAndMovements: applyBatchMock,
    } as unknown as InventoryRepositoryPort;

    const facade = new InventoryFacade(repo);
    const result = await facade.applyBatchSaleOutMovementsInCurrentTx({
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      referenceType: "INVOICE",
      referenceId: INVOICE_ID,
      actorId: ACTOR_ID,
      allowNegativeStock: true,
      deductions: [
        { productId: "prod-a", baseQuantity: "8.0000" },
        { productId: "prod-b", baseQuantity: "5.0000" },
      ],
    });

    expect(result.oversoldItems).toEqual([]);
    expect(result.totalCost).toBe("3700.00");
    expect(applyBatchMock).toHaveBeenCalledTimes(1);
  });

  it("computes exact Decimal shortfalls for partial-to-negative, reserved-constrained, zero-stock, and already-negative SKUs", async () => {
    const lockedMap = new Map<string, LockedInventoryProductState>([
      [
        "prod-1-partial",
        makeLockedState({
          inventoryId: "inv-1",
          quantityOnHand: "2.5000",
          reservedQuantity: "0.0000",
          averageCost: "100.0000",
        }),
      ],
      [
        "prod-2-reserved",
        makeLockedState({
          inventoryId: "inv-2",
          quantityOnHand: "5.0000",
          reservedQuantity: "2.0000",
          averageCost: "100.0000",
        }),
      ],
      [
        "prod-3-already-neg",
        makeLockedState({
          inventoryId: "inv-3",
          quantityOnHand: "-2.0000",
          reservedQuantity: "0.0000",
          averageCost: "100.0000",
        }),
      ],
      [
        "prod-4-fractional",
        makeLockedState({
          inventoryId: "inv-4",
          quantityOnHand: "1.0000",
          reservedQuantity: "0.0000",
          averageCost: "100.0000",
        }),
      ],
    ]);

    const applyBatchMock = vi.fn().mockResolvedValue(undefined);
    const repo = {
      ensureAndLockBatchStockState: vi.fn().mockResolvedValue(lockedMap),
      applyBatchBalanceUpdatesAndMovements: applyBatchMock,
    } as unknown as InventoryRepositoryPort;

    const facade = new InventoryFacade(repo);
    const result = await facade.applyBatchSaleOutMovementsInCurrentTx({
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      referenceType: "INVOICE",
      referenceId: INVOICE_ID,
      actorId: ACTOR_ID,
      allowNegativeStock: true,
      deductions: [
        { productId: "prod-1-partial", baseQuantity: "6.2500" },
        { productId: "prod-2-reserved", baseQuantity: "4.5000" },
        { productId: "prod-3-already-neg", baseQuantity: "1.5000" },
        { productId: "prod-4-fractional", baseQuantity: "3.2004" },
      ],
    });

    expect(result.oversoldItems).toEqual([
      {
        productId: "prod-1-partial",
        requestedBaseQty: "6.2500",
        availableBeforeBaseQty: "2.5000",
        balanceAfterBaseQty: "-3.7500",
        shortfallBaseQty: "3.7500",
      },
      {
        productId: "prod-2-reserved",
        requestedBaseQty: "4.5000",
        availableBeforeBaseQty: "3.0000",
        balanceAfterBaseQty: "0.5000",
        shortfallBaseQty: "1.5000",
      },
      {
        productId: "prod-3-already-neg",
        requestedBaseQty: "1.5000",
        availableBeforeBaseQty: "-2.0000",
        balanceAfterBaseQty: "-3.5000",
        shortfallBaseQty: "1.5000",
      },
      {
        productId: "prod-4-fractional",
        requestedBaseQty: "3.2004",
        availableBeforeBaseQty: "1.0000",
        balanceAfterBaseQty: "-2.2004",
        shortfallBaseQty: "2.2004",
      },
    ]);
  });

  it("still strictly rejects insufficient stock when allowNegativeStock is false", async () => {
    const lockedMap = new Map<string, LockedInventoryProductState>([
      [
        "prod-a",
        makeLockedState({
          quantityOnHand: "2.0000",
          reservedQuantity: "0.0000",
          allowNegativeStockSetting: true,
        }),
      ],
    ]);
    const applyBatchMock = vi.fn().mockResolvedValue(undefined);
    const repo = {
      ensureAndLockBatchStockState: vi.fn().mockResolvedValue(lockedMap),
      applyBatchBalanceUpdatesAndMovements: applyBatchMock,
    } as unknown as InventoryRepositoryPort;

    const facade = new InventoryFacade(repo);
    await expect(
      facade.applyBatchSaleOutMovementsInCurrentTx({
        tenantId: TENANT_ID,
        branchId: BRANCH_ID,
        referenceType: "INVOICE",
        referenceId: INVOICE_ID,
        actorId: ACTOR_ID,
        allowNegativeStock: false,
        deductions: [{ productId: "prod-a", baseQuantity: "5.0000" }],
      }),
    ).rejects.toThrow(ValidationDomainError);
    expect(applyBatchMock).not.toHaveBeenCalled();
  });

  it("also computes exact oversoldItems on the sequential fallback path", async () => {
    const repo = {
      ensureAndLockStockState: vi.fn().mockResolvedValue(
        makeLockedState({
          inventoryId: "inv-seq",
          quantityOnHand: "1.0000",
          reservedQuantity: "0.0000",
          averageCost: "200.0000",
        }),
      ),
      updateBalanceAndProductCost: vi.fn().mockResolvedValue(undefined),
      createInventoryMovement: vi.fn().mockResolvedValue({
        id: "mov-1",
        unitCost: "200.0000",
      }),
    } as unknown as InventoryRepositoryPort;

    const facade = new InventoryFacade(repo);
    const result = await facade.applyBatchSaleOutMovementsInCurrentTx({
      tenantId: TENANT_ID,
      branchId: BRANCH_ID,
      referenceType: "INVOICE",
      referenceId: INVOICE_ID,
      actorId: ACTOR_ID,
      allowNegativeStock: true,
      deductions: [{ productId: "prod-seq", baseQuantity: "4.0000" }],
    });

    expect(result.totalCost).toBe("800.00");
    expect(result.oversoldItems).toEqual([
      {
        productId: "prod-seq",
        requestedBaseQty: "4.0000",
        availableBeforeBaseQty: "1.0000",
        balanceAfterBaseQty: "-3.0000",
        shortfallBaseQty: "3.0000",
      },
    ]);
  });
});
