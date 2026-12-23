import { describe, expect, it, vi } from "vitest";
import type { IdempotencyPort } from "../../../common/application/idempotency.port.js";
import type { NumberSequencePort } from "../../../common/application/number-sequence.port.js";
import type {
  TenantTransactionOptions,
  UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { SettingsFacade } from "../../settings/application/settings.facade.js";
import type { InventoryRepositoryPort } from "../domain/inventory.repository.js";
import type {
  StockCountLineRecord,
  StockCountRepositoryPort,
  StockCountSummaryRecord,
} from "../domain/stock-count.repository.js";
import type { InventoryFacade } from "./inventory.facade.js";
import { StockCountsService } from "./stock-counts.service.js";

function makePrincipal(): StaffTenantContext {
  return {
    actorId: "01930000-0000-7000-8000-000000000001",
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000999",
    membershipId: "01930000-0000-7000-8000-000000000002",
    permissions: ["inventory.count.approve"],
    allowedBranchIds: undefined,
    requestId: "req-stock-count-test",
  };
}

function makeSummary(overrides: Partial<StockCountSummaryRecord> = {}): StockCountSummaryRecord {
  const now = new Date("2026-12-01T00:00:00.000Z");
  return {
    id: "01930000-0000-7000-8000-000000000100",
    tenantId: "01930000-0000-7000-8000-000000000999",
    branchId: "01930000-0000-7000-8000-000000000050",
    branchCode: "MAIN",
    branchName: "Main Branch",
    branchNameSecondary: null,
    countNumber: "CNT-2026-00001",
    countType: "CYCLE",
    status: "SUBMITTED",
    isBlind: false,
    categoryId: null,
    categoryName: null,
    title: "Cycle Count",
    notes: null,
    createdById: "01930000-0000-7000-8000-000000000001",
    createdByName: "Owner",
    submittedById: "01930000-0000-7000-8000-000000000001",
    submittedByName: "Owner",
    submittedAt: now,
    approvedById: null,
    approvedByName: null,
    approvedAt: null,
    approvalNotes: null,
    cancelledById: null,
    cancelledAt: null,
    cancelReason: null,
    totalLines: 3,
    pendingLines: 0,
    countedLines: 3,
    recountLines: 0,
    skippedLines: 0,
    adjustedLines: 0,
    varianceLines: 3,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function makeLine(overrides: Partial<StockCountLineRecord>): StockCountLineRecord {
  return {
    id: "01930000-0000-7000-8000-000000000201",
    stockCountId: "01930000-0000-7000-8000-000000000100",
    productId: "01930000-0000-7000-8000-000000000301",
    sku: "SKU-1",
    productName: "Product 1",
    productNameSecondary: null,
    categoryName: null,
    baseUnitId: "01930000-0000-7000-8000-000000000010",
    baseUnitCode: "PCS",
    baseUnitAllowsDecimal: false,
    status: "COUNTED",
    systemQuantitySnapshot: "10.0000",
    liveQuantityOnHand: "10.0000",
    unitCostSnapshot: "100.0000",
    countedUnitId: "01930000-0000-7000-8000-000000000010",
    countedUnitCode: "PCS",
    enteredQuantity: "8.0000",
    conversionFactor: "1.000000",
    countedBaseQuantity: "8.0000",
    varianceBaseQuantity: "-2.0000",
    recountCount: 0,
    recountReason: null,
    countedById: "01930000-0000-7000-8000-000000000001",
    countedByName: "Owner",
    countedAt: new Date("2026-12-01T00:00:00.000Z"),
    notes: null,
    availableUnits: [],
    entries: [],
    ...overrides,
  };
}

describe("StockCountsService.approveStockCount", () => {
  it("applies all stock movements sorted by productId ASC before allocating ADJUSTMENT sequences and passes 60s tx timeout", async () => {
    const callOrder: string[] = [];
    const seenOptions: Array<TenantTransactionOptions | undefined> = [];

    const prodA = "00000000-0000-7000-8000-00000000000a";
    const prodB = "00000000-0000-7000-8000-00000000000b";
    const prodC = "00000000-0000-7000-8000-00000000000c";

    const lines: StockCountLineRecord[] = [
      // Deliberately out of productId order + includes PENDING & zero-variance lines
      makeLine({
        id: "line-c",
        productId: prodC,
        sku: "SKU-C",
        varianceBaseQuantity: "3.0000",
      }),
      makeLine({
        id: "line-pending",
        productId: "00000000-0000-7000-8000-000000000001",
        sku: "SKU-P",
        status: "PENDING",
        varianceBaseQuantity: null,
      }),
      makeLine({
        id: "line-a",
        productId: prodA,
        sku: "SKU-A",
        varianceBaseQuantity: "-1.0000",
      }),
      makeLine({
        id: "line-zero",
        productId: prodB,
        sku: "SKU-B",
        varianceBaseQuantity: "0.0000",
      }),
    ];

    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work, options) {
        seenOptions.push(options);
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };
    const idempotencyPort: IdempotencyPort = {
      async executeIdempotent(params) {
        const data = await params.work();
        return { statusCode: params.successStatusCode, data, replayed: false };
      },
    };
    const stockCountRepo = {
      lockStockCountById: vi.fn().mockResolvedValue(makeSummary()),
      listAllLinesForApproval: vi.fn().mockResolvedValue(lines),
      markLineSkipped: vi.fn().mockImplementation(async (lineId: string) => {
        callOrder.push(`skip:${lineId}`);
      }),
      markLineAdjusted: vi.fn().mockImplementation(async (lineId: string) => {
        callOrder.push(`markAdjusted:${lineId}`);
      }),
      updateStockCountStatus: vi.fn().mockResolvedValue(undefined),
      findStockCountSummaryById: vi.fn().mockResolvedValue(makeSummary({ status: "APPROVED" })),
    } as unknown as StockCountRepositoryPort;

    let seq = 0;
    const numberSequencePort: NumberSequencePort = {
      nextSequenceNumber: vi.fn().mockImplementation(async () => {
        seq += 1;
        callOrder.push(`seq:${seq}`);
        return `ADJ-2026-0000${seq}`;
      }),
    };
    const inventoryRepo = {
      createStockAdjustment: vi.fn().mockImplementation(async (input: { productId: string }) => {
        callOrder.push(`createAdj:${input.productId}`);
      }),
    } as unknown as InventoryRepositoryPort;
    const inventoryFacade = {
      applyStockMovementInCurrentTx: vi
        .fn()
        .mockImplementation(async (input: { productId: string }) => {
          callOrder.push(`move:${input.productId}`);
        }),
    } as unknown as InventoryFacade;
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const service = new StockCountsService(
      unitOfWork,
      stockCountRepo,
      inventoryRepo,
      numberSequencePort,
      idempotencyPort,
      inventoryFacade,
      auditLogsFacade,
    );

    const res = await service.approveStockCount(makePrincipal(), "idem-1", "count-1", {});

    expect(res.data.status).toBe("APPROVED");
    expect(seenOptions).toEqual([{ timeoutMs: 60_000 }]);
    expect(callOrder).toEqual([
      "skip:line-pending",
      `move:${prodA}`,
      `move:${prodC}`,
      "seq:1",
      `createAdj:${prodA}`,
      "markAdjusted:line-a",
      "seq:2",
      `createAdj:${prodC}`,
      "markAdjusted:line-c",
    ]);
  });

  it("validates all lines for RECOUNT_REQUIRED before skipping PENDING lines or applying movements", async () => {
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
    const stockCountRepo = {
      lockStockCountById: vi.fn().mockResolvedValue(makeSummary()),
      listAllLinesForApproval: vi
        .fn()
        .mockResolvedValue([
          makeLine({ id: "line-pending", status: "PENDING", varianceBaseQuantity: null }),
          makeLine({ id: "line-recount", status: "RECOUNT_REQUIRED", sku: "SKU-RECOUNT" }),
        ]),
      markLineSkipped: vi.fn(),
    } as unknown as StockCountRepositoryPort;
    const inventoryFacade = {
      applyStockMovementInCurrentTx: vi.fn(),
    } as unknown as InventoryFacade;

    const service = new StockCountsService(
      unitOfWork,
      stockCountRepo,
      {} as InventoryRepositoryPort,
      {} as NumberSequencePort,
      idempotencyPort,
      inventoryFacade,
      {} as AuditLogsFacade,
    );

    await expect(
      service.approveStockCount(makePrincipal(), "idem-2", "count-1", {}),
    ).rejects.toMatchObject({ code: "STOCK_COUNT_RECOUNT_PENDING" });
    expect(stockCountRepo.markLineSkipped).not.toHaveBeenCalled();
    expect(inventoryFacade.applyStockMovementInCurrentTx).not.toHaveBeenCalled();
  });

  it("enforces maker-checker segregation of duties on stock count approval and reports makerCheckerBlocked", async () => {
    const makerPrincipal = makePrincipal();
    const checkerPrincipal: StaffTenantContext = {
      ...makerPrincipal,
      actorId: "01930000-0000-7000-8000-000000000099",
    };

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
    const stockCountRepo = {
      lockStockCountById: vi.fn().mockResolvedValue(
        makeSummary({
          createdById: makerPrincipal.actorId,
          submittedById: makerPrincipal.actorId,
        }),
      ),
      findStockCountSummaryById: vi
        .fn()
        .mockResolvedValueOnce(
          makeSummary({
            createdById: makerPrincipal.actorId,
            submittedById: makerPrincipal.actorId,
          }),
        )
        .mockResolvedValueOnce(makeSummary({ status: "APPROVED" })),
      listStockCountLines: vi.fn().mockResolvedValue({ items: [], totalItems: 0 }),
      listAllLinesForApproval: vi.fn().mockResolvedValue([]),
      updateStockCountStatus: vi.fn().mockResolvedValue(undefined),
    } as unknown as StockCountRepositoryPort;
    const auditLogsFacade = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const service = new StockCountsService(
      unitOfWork,
      stockCountRepo,
      {} as InventoryRepositoryPort,
      {} as NumberSequencePort,
      idempotencyPort,
      { applyStockMovementInCurrentTx: vi.fn() } as unknown as InventoryFacade,
      auditLogsFacade,
      settingsFacade,
    );

    const detail = await service.getStockCountDetail(makerPrincipal, "count-1");
    expect(detail.makerCheckerBlocked).toBe(true);

    await expect(
      service.approveStockCount(makerPrincipal, "idem-self", "count-1", {}),
    ).rejects.toMatchObject({ code: "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN", statusCode: 403 });

    const approved = await service.approveStockCount(
      checkerPrincipal,
      "idem-checker",
      "count-1",
      {},
    );
    expect(approved.data.status).toBe("APPROVED");
  });
});
