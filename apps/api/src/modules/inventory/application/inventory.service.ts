import { Inject, Injectable } from "@nestjs/common";
import { formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  IDEMPOTENCY_PORT,
  type IdempotencyPort,
  type IdempotentExecutionResult,
} from "../../../common/application/idempotency.port.js";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  calculateBaseUnitCostFromPurchaseUnit,
  convertToBaseQuantity,
  parseSignedUnitQuantity,
} from "../domain/inventory-math.js";
import {
  INVENTORY_REPOSITORY_PORT,
  type InventoryMovementTypeValue,
  type InventoryRepositoryPort,
  type StockAdjustmentReasonValue,
  type StockAdjustmentRecord,
} from "../domain/inventory.repository.js";
import { InventoryFacade } from "./inventory.facade.js";

export interface StockAdjustmentResponsePayload {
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
  readonly createdAt: string;
}

function serializeAdjustment(record: StockAdjustmentRecord): StockAdjustmentResponsePayload {
  return {
    id: record.id,
    tenantId: record.tenantId,
    branchId: record.branchId,
    branchCode: record.branchCode,
    branchName: record.branchName,
    branchNameSecondary: record.branchNameSecondary,
    productId: record.productId,
    sku: record.sku,
    productName: record.productName,
    productNameSecondary: record.productNameSecondary,
    adjustmentNumber: record.adjustmentNumber,
    reasonCode: record.reasonCode,
    unitId: record.unitId,
    unitCode: record.unitCode,
    enteredQuantity: record.enteredQuantity,
    conversionFactor: record.conversionFactor,
    quantityDelta: record.quantityDelta,
    unitCost: record.unitCost,
    notes: record.notes,
    approvedById: record.approvedById,
    createdById: record.createdById,
    createdAt: record.createdAt.toISOString(),
  };
}

@Injectable()
export class InventoryService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(INVENTORY_REPOSITORY_PORT) private readonly inventoryRepo: InventoryRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listInventory(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly productId?: string;
      readonly search?: string;
      readonly lowStockOnly: boolean;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.inventoryRepo.listBalances({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        productId: query.productId,
        search: query.search,
        lowStockOnly: query.lowStockOnly,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async listMovements(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly productId?: string;
      readonly movementType?: InventoryMovementTypeValue;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.inventoryRepo.listMovements({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        productId: query.productId,
        movementType: query.movementType,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async listStockAdjustments(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly productId?: string;
      readonly reasonCode?: StockAdjustmentReasonValue;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.inventoryRepo.listStockAdjustments({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        productId: query.productId,
        reasonCode: query.reasonCode,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async createStockAdjustment(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly productId: string;
      readonly unitId?: string;
      readonly reasonCode: StockAdjustmentReasonValue;
      readonly quantityDelta: string;
      readonly unitCost?: string | null;
      readonly notes?: string | null;
    },
  ): Promise<IdempotentExecutionResult<StockAdjustmentResponsePayload>> {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/stock-adjustments",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          await this.inventoryRepo.assertActiveBranchExists(input.branchId);

          const unitResolution = await this.inventoryRepo.resolveProductUnit(
            input.productId,
            input.unitId,
          );
          if (!unitResolution.productIsActive || unitResolution.productArchivedAt !== null) {
            throw new ValidationDomainError(
              "Cannot adjust stock for an inactive or archived product.",
              "INACTIVE_PRODUCT",
            );
          }

          const unitQtyDelta = parseSignedUnitQuantity(
            input.quantityDelta,
            unitResolution.selectedUnitAllowsDecimal,
            "quantityDelta",
          );
          const baseQtyDelta = convertToBaseQuantity(unitQtyDelta, unitResolution.factorToBase);
          if (baseQtyDelta.isZero()) {
            throw new ValidationDomainError(
              "Converted base quantity delta cannot be zero.",
              "ZERO_QUANTITY_NOT_ALLOWED",
            );
          }

          if (input.reasonCode === "OPENING" && baseQtyDelta.lte(0)) {
            throw new ValidationDomainError(
              "Opening stock adjustments must have a positive quantity.",
              "OPENING_STOCK_MUST_BE_POSITIVE",
            );
          }

          const isInbound = baseQtyDelta.gt(0);
          let baseUnitCost: string | null = null;
          if (isInbound) {
            if (input.unitCost === undefined || input.unitCost === null) {
              throw new ValidationDomainError(
                "unitCost is required for positive stock adjustments and opening stock.",
                "REQUIRED_UNIT_COST_FOR_INBOUND",
              );
            }
            baseUnitCost = calculateBaseUnitCostFromPurchaseUnit(
              input.unitCost,
              unitResolution.factorToBase,
            ).toFixed(4);
          }

          const adjustmentId = uuidv7();
          const normalizedBaseDelta = formatBaseQuantity(baseQtyDelta);
          const normalizedEnteredQty = unitQtyDelta.toFixed(4);
          const normalizedFactor = toDecimal(unitResolution.factorToBase).toFixed(6);

          // Lock inventory -> products inside InventoryFacade BEFORE acquiring number_sequences lock
          const movementResult = await this.inventoryFacade.applyStockMovementInCurrentTx({
            tenantId: principal.tenantId,
            branchId: input.branchId,
            productId: input.productId,
            movementType: input.reasonCode === "OPENING" ? "OPENING_BALANCE" : "ADJUSTMENT",
            quantityDelta: normalizedBaseDelta,
            unitCost: baseUnitCost ?? "0.0000",
            updateWac: isInbound,
            referenceType: "STOCK_ADJUSTMENT",
            referenceId: adjustmentId,
            actorId: principal.actorId,
          });

          const adjustmentNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "ADJUSTMENT",
            input.branchId,
          );

          const adjustment = await this.inventoryRepo.createStockAdjustment({
            id: adjustmentId,
            tenantId: principal.tenantId,
            branchId: input.branchId,
            productId: input.productId,
            unitId: unitResolution.selectedUnitId,
            adjustmentNumber,
            reasonCode: input.reasonCode,
            enteredQuantity: normalizedEnteredQty,
            conversionFactor: normalizedFactor,
            quantityDelta: normalizedBaseDelta,
            unitCost: baseUnitCost,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            approvedById: principal.actorId,
            createdById: principal.actorId,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "STOCK_ADJUSTMENT_CREATED",
            entityType: "STOCK_ADJUSTMENT",
            entityId: adjustment.id,
            newValues: {
              adjustmentNumber: adjustment.adjustmentNumber,
              branchId: adjustment.branchId,
              productId: adjustment.productId,
              reasonCode: adjustment.reasonCode,
              quantityDelta: adjustment.quantityDelta,
              unitCost: adjustment.unitCost,
              balanceAfter: movementResult.balanceAfter,
              averageCostAfter: movementResult.averageCostAfter,
            },
            requestId: principal.requestId,
          });

          return serializeAdjustment(adjustment);
        },
      }),
    );
  }
}
