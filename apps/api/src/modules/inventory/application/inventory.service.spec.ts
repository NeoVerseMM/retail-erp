import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { SettingsFacade } from "../../settings/application/settings.facade.js";
import type {
  InventoryRepositoryPort,
  StockAdjustmentRecord,
} from "../domain/inventory.repository.js";
import { PrismaInventoryRepository } from "../infrastructure/prisma-inventory.repository.js";
import { ListInventoryQueryDto } from "../presentation/inventory.dto.js";
import type { InventoryFacade } from "./inventory.facade.js";
import { InventoryService } from "./inventory.service.js";

const BRANCH_ID = "01930000-0000-7000-8000-000000000050";
const PRODUCT_ID = "01930000-0000-7000-8000-000000000301";
const UNIT_ID = "01930000-0000-7000-8000-000000000010";
const MAKER_ID = "01930000-0000-7000-8000-000000000001";
const CHECKER_ID = "01930000-0000-7000-8000-000000000002";

const makerPrincipal: StaffTenantContext = {
  actorId: MAKER_ID,
  actorType: "STAFF",
  audience: "retail-erp:staff",
  tenantId: "01930000-0000-7000-8000-000000000999",
  membershipId: "01930000-0000-7000-8000-000000000011",
  permissions: ["inventory.adjust", "inventory.adjust.approve"],
  allowedBranchIds: undefined,
  requestId: "req-inv-test",
};

const checkerPrincipal: StaffTenantContext = {
  ...makerPrincipal,
  actorId: CHECKER_ID,
  membershipId: "01930000-0000-7000-8000-000000000012",
};

function makeAdjustment(overrides: Partial<StockAdjustmentRecord> = {}): StockAdjustmentRecord {
  const now = new Date("2026-12-23T00:00:00.000Z");
  return {
    id: "01930000-0000-7000-8000-000000000401",
    tenantId: makerPrincipal.tenantId,
    branchId: BRANCH_ID,
    branchCode: "MAIN",
    branchName: "Main Branch",
    branchNameSecondary: null,
    productId: PRODUCT_ID,
    sku: "WIRE-2.5",
    productName: "THW Wire 2.5mm",
    productNameSecondary: null,
    stockCountId: null,
    stockCountLineId: null,
    adjustmentNumber: "ADJ-2026-00001",
    reasonCode: "DAMAGE",
    status: "PENDING_APPROVAL",
    unitId: UNIT_ID,
    unitCode: "PCS",
    enteredQuantity: "-2.0000",
    conversionFactor: "1.000000",
    quantityDelta: "-2.0000",
    unitCost: null,
    notes: "Broken insulation",
    approvedById: null,
    approvedByName: null,
    approvedAt: null,
    rejectedById: null,
    rejectedByName: null,
    rejectedAt: null,
    rejectionReason: null,
    createdById: MAKER_ID,
    createdByName: "Maker",
    createdAt: now,
    ...overrides,
  };
}

describe("InventoryService maker-checker controls", () => {
  it("forces PENDING_APPROVAL on create, blocks creator self-approval, and allows an independent checker", async () => {
    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work) {
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };
    const idempotencyPort: IdempotencyPort = {
      async executeIdempotent(params) {
        const data = await params.work();
        return { statusCode: params.successStatusCode, data, replayed: false };
      },
    };
    const settingsFacade = {
      getMakerCheckerConfigInCurrentTx: vi.fn().mockResolvedValue({
        enabled: true,
        enforcePurchaseApproval: true,
        purchaseApprovalThreshold: "0.00",
        enforceStockAdjustmentApproval: true,
        enforceStockCountApproval: true,
      }),
    } as unknown as SettingsFacade;

    const pendingRecord = makeAdjustment();
    const approvedRecord = makeAdjustment({
      status: "APPROVED",
      approvedById: CHECKER_ID,
      approvedAt: new Date("2026-12-23T01:00:00.000Z"),
    });

    const inventoryRepo = {
      assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
      resolveProductUnit: vi.fn().mockResolvedValue({
        productIsActive: true,
        productArchivedAt: null,
        selectedUnitId: UNIT_ID,
        selectedUnitAllowsDecimal: false,
        factorToBase: "1.000000",
      }),
      createStockAdjustment: vi.fn().mockResolvedValue(pendingRecord),
      lockStockAdjustmentById: vi.fn().mockResolvedValue(pendingRecord),
      updateStockAdjustmentDecision: vi.fn().mockResolvedValue(approvedRecord),
    } as unknown as InventoryRepositoryPort;

    const inventoryFacade = {
      applyStockMovementInCurrentTx: vi.fn().mockResolvedValue({
        balanceAfter: "8.0000",
        averageCostAfter: "500.0000",
      }),
    } as unknown as InventoryFacade;

    const numberSequencePort: NumberSequencePort = {
      nextSequenceNumber: vi.fn().mockResolvedValue("ADJ-2026-00001"),
    };
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const service = new InventoryService(
      unitOfWork,
      inventoryRepo,
      numberSequencePort,
      idempotencyPort,
      inventoryFacade,
      auditLogsFacade,
      settingsFacade,
    );

    const created = await service.createStockAdjustment(makerPrincipal, "idem-adj-1", {
      branchId: BRANCH_ID,
      productId: PRODUCT_ID,
      reasonCode: "DAMAGE",
      quantityDelta: "-2",
      notes: "Broken insulation",
    });

    expect(created.data.status).toBe("PENDING_APPROVAL");
    expect(created.data.makerCheckerBlocked).toBe(true);
    expect(inventoryFacade.applyStockMovementInCurrentTx).not.toHaveBeenCalled();

    await expect(
      service.approveStockAdjustment(makerPrincipal, "idem-adj-self", pendingRecord.id),
    ).rejects.toMatchObject({
      code: "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
      statusCode: 403,
    });

    const approved = await service.approveStockAdjustment(
      checkerPrincipal,
      "idem-adj-checker",
      pendingRecord.id,
    );
    expect(approved.data.status).toBe("APPROVED");
    expect(approved.data.makerCheckerBlocked).toBe(false);
    expect(inventoryFacade.applyStockMovementInCurrentTx).toHaveBeenCalledTimes(1);
  });
});

describe("Inventory delta sync (ADR-0028)", () => {
  it("returns meta.serverTime and forwards parsed updatedSince Date to listBalances", async () => {
    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work) {
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };
    const listBalancesMock = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
    const service = new InventoryService(
      unitOfWork,
      { listBalances: listBalancesMock } as unknown as InventoryRepositoryPort,
      {} as NumberSequencePort,
      {} as IdempotencyPort,
      {} as InventoryFacade,
      {} as AuditLogsFacade,
    );

    const before = Date.now();
    const res = await service.listInventory(makerPrincipal, {
      page: 1,
      limit: 100,
      sortOrder: "desc",
      branchId: BRANCH_ID,
      lowStockOnly: false,
      updatedSince: "2027-01-01T00:00:00.000Z",
    });
    const after = Date.now();

    expect(res.meta.serverTime).toBeDefined();
    expect(Date.parse(res.meta.serverTime!)).toBeGreaterThanOrEqual(before);
    expect(Date.parse(res.meta.serverTime!)).toBeLessThanOrEqual(after);
    expect(listBalancesMock).toHaveBeenCalledWith(
      expect.objectContaining({
        branchId: BRANCH_ID,
        updatedSince: new Date("2027-01-01T00:00:00.000Z"),
      }),
    );
  });

  it("filters updatedAt >= updatedSince and orders deterministically ASC on PrismaInventoryRepository", async () => {
    const countMock = vi.fn().mockResolvedValue(0);
    const findManyMock = vi.fn().mockResolvedValue([]);
    const prismaUow = {
      getActiveTransaction: () => ({
        inventory: { count: countMock, findMany: findManyMock },
      }),
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaInventoryRepository(prismaUow);
    const cursor = new Date("2027-01-01T04:00:00.000Z");

    await repo.listBalances({
      page: 1,
      limit: 100,
      sortOrder: "desc",
      branchId: BRANCH_ID,
      lowStockOnly: false,
      updatedSince: cursor,
    });

    expect(countMock.mock.calls[0]?.[0]?.where).toMatchObject({
      branchId: BRANCH_ID,
      updatedAt: { gte: cursor },
    });
    expect(findManyMock.mock.calls[0]?.[0]?.orderBy).toEqual([{ updatedAt: "asc" }, { id: "asc" }]);
  });

  it("validates updatedSince strictly on ListInventoryQueryDto", async () => {
    const validDto = plainToInstance(ListInventoryQueryDto, {
      updatedSince: "2027-01-01T08:00:00.000Z",
    });
    expect(await validate(validDto)).toHaveLength(0);

    const invalidDto = plainToInstance(ListInventoryQueryDto, {
      updatedSince: "invalid-date",
    });
    const errors = await validate(invalidDto);
    expect(errors.some((e) => e.property === "updatedSince")).toBe(true);
  });
});
