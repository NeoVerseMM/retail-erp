import { Inject, Injectable, Optional } from "@nestjs/common";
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
import {
  buildPaginationMeta,
  parseOptionalUpdatedSince,
} from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  hasBranchPermission,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  DEFAULT_MAKER_CHECKER_CONFIG,
  requiresStockAdjustmentMakerChecker,
} from "../../settings/domain/internal-controls-config.js";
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
  type StockAdjustmentStatusValue,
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
  readonly stockCountId: string | null;
  readonly stockCountLineId: string | null;
  readonly adjustmentNumber: string;
  readonly reasonCode: StockAdjustmentReasonValue;
  readonly status: StockAdjustmentStatusValue;
  readonly unitId: string | null;
  readonly unitCode: string | null;
  readonly enteredQuantity: string | null;
  readonly conversionFactor: string | null;
  readonly quantityDelta: string;
  readonly unitCost: string | null;
  readonly notes: string | null;
  readonly approvedById: string | null;
  readonly approvedByName: string | null;
  readonly approvedAt: string | null;
  readonly rejectedById: string | null;
  readonly rejectedByName: string | null;
  readonly rejectedAt: string | null;
  readonly rejectionReason: string | null;
  readonly createdById: string;
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly makerCheckerBlocked: boolean;
}

export function serializeAdjustment(
  record: StockAdjustmentRecord,
  options?: { readonly makerCheckerBlocked?: boolean },
): StockAdjustmentResponsePayload {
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
    stockCountId: record.stockCountId,
    stockCountLineId: record.stockCountLineId,
    adjustmentNumber: record.adjustmentNumber,
    reasonCode: record.reasonCode,
    status: record.status,
    unitId: record.unitId,
    unitCode: record.unitCode,
    enteredQuantity: record.enteredQuantity,
    conversionFactor: record.conversionFactor,
    quantityDelta: record.quantityDelta,
    unitCost: record.unitCost,
    notes: record.notes,
    approvedById: record.approvedById,
    approvedByName: record.approvedByName,
    approvedAt: record.approvedAt ? record.approvedAt.toISOString() : null,
    rejectedById: record.rejectedById,
    rejectedByName: record.rejectedByName,
    rejectedAt: record.rejectedAt ? record.rejectedAt.toISOString() : null,
    rejectionReason: record.rejectionReason,
    createdById: record.createdById,
    createdByName: record.createdByName,
    createdAt: record.createdAt.toISOString(),
    makerCheckerBlocked: options?.makerCheckerBlocked ?? false,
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
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  private async isMakerCheckerEnforcedInCurrentTx(): Promise<boolean> {
    if (!this.settingsFacade) {
      return requiresStockAdjustmentMakerChecker(DEFAULT_MAKER_CHECKER_CONFIG);
    }
    const config = await this.settingsFacade.getMakerCheckerConfigInCurrentTx();
    return requiresStockAdjustmentMakerChecker(config);
  }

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
      readonly updatedSince?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const updatedSince = parseOptionalUpdatedSince(query.updatedSince);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const serverTime = new Date();
      const result = await this.inventoryRepo.listBalances({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        productId: query.productId,
        search: query.search,
        lowStockOnly: query.lowStockOnly,
        ...(updatedSince !== undefined ? { updatedSince } : {}),
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems, { serverTime }),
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
      readonly status?: StockAdjustmentStatusValue;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const [result, enforceMakerChecker] = await Promise.all([
        this.inventoryRepo.listStockAdjustments({
          page: query.page,
          limit: query.limit,
          sortOrder: query.sortOrder,
          ...branchScope,
          productId: query.productId,
          reasonCode: query.reasonCode,
          status: query.status,
        }),
        this.isMakerCheckerEnforcedInCurrentTx(),
      ]);
      return {
        data: result.items.map((item) =>
          serializeAdjustment(item, {
            makerCheckerBlocked:
              enforceMakerChecker &&
              item.status === "PENDING_APPROVAL" &&
              item.createdById === principal.actorId,
          }),
        ),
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
      readonly submitForApproval?: boolean;
    },
  ): Promise<IdempotentExecutionResult<StockAdjustmentResponsePayload>> {
    assertBranchAccess(principal, input.branchId);
    const hasApprovePermission = hasBranchPermission(
      principal,
      input.branchId,
      "inventory.adjust.approve",
    );

    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/stock-adjustments",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          const [enforceMakerChecker] = await Promise.all([
            this.isMakerCheckerEnforcedInCurrentTx(),
            this.inventoryRepo.assertActiveBranchExists(input.branchId),
          ]);
          const canApproveImmediately =
            hasApprovePermission && input.submitForApproval !== true && !enforceMakerChecker;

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
          const now = new Date();

          let balanceAfter: string | null = null;
          let averageCostAfter: string | null = null;
          let recordedMovementUnitCost: string | null = null;

          if (canApproveImmediately) {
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
            balanceAfter = movementResult.balanceAfter;
            averageCostAfter = movementResult.averageCostAfter;
            recordedMovementUnitCost = movementResult.movement.unitCost;
          }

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
            status: canApproveImmediately ? "APPROVED" : "PENDING_APPROVAL",
            enteredQuantity: normalizedEnteredQty,
            conversionFactor: normalizedFactor,
            quantityDelta: normalizedBaseDelta,
            unitCost: baseUnitCost,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            approvedById: canApproveImmediately ? principal.actorId : null,
            approvedAt: canApproveImmediately ? now : null,
            createdById: principal.actorId,
          });

          if (canApproveImmediately && recordedMovementUnitCost !== null) {
            await this.accountingFacade?.postStockAdjustmentInCurrentTx({
              tenantId: principal.tenantId,
              branchId: adjustment.branchId,
              actorId: principal.actorId,
              requestId: principal.requestId,
              adjustmentId: adjustment.id,
              adjustmentNumber: adjustment.adjustmentNumber,
              reasonCode: adjustment.reasonCode,
              quantityDelta: adjustment.quantityDelta,
              unitCost: recordedMovementUnitCost,
              entryDate: now,
            });
          }

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: canApproveImmediately
              ? "STOCK_ADJUSTMENT_CREATED"
              : "STOCK_ADJUSTMENT_SUBMITTED",
            entityType: "STOCK_ADJUSTMENT",
            entityId: adjustment.id,
            newValues: {
              adjustmentNumber: adjustment.adjustmentNumber,
              branchId: adjustment.branchId,
              productId: adjustment.productId,
              reasonCode: adjustment.reasonCode,
              status: adjustment.status,
              quantityDelta: adjustment.quantityDelta,
              unitCost: adjustment.unitCost,
              ...(balanceAfter !== null ? { balanceAfter } : {}),
              ...(averageCostAfter !== null ? { averageCostAfter } : {}),
            },
            requestId: principal.requestId,
          });

          return serializeAdjustment(adjustment, {
            makerCheckerBlocked:
              enforceMakerChecker &&
              adjustment.status === "PENDING_APPROVAL" &&
              adjustment.createdById === principal.actorId,
          });
        },
      }),
    );
  }

  async approveStockAdjustment(
    principal: StaffTenantContext,
    idempotencyKey: string,
    adjustmentId: string,
  ): Promise<IdempotentExecutionResult<StockAdjustmentResponsePayload>> {
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/stock-adjustments/${adjustmentId}/approve`,
        idempotencyKey,
        payload: { adjustmentId },
        successStatusCode: 200,
        work: async () => {
          const existing = await this.inventoryRepo.lockStockAdjustmentById(adjustmentId);
          if (!existing) {
            throw new NotFoundDomainError(
              `Stock adjustment "${adjustmentId}" was not found.`,
              "STOCK_ADJUSTMENT_NOT_FOUND",
            );
          }

          assertBranchAccess(principal, existing.branchId);

          if (existing.status !== "PENDING_APPROVAL") {
            throw new ConflictDomainError(
              `Stock adjustment "${existing.adjustmentNumber}" is already ${existing.status}.`,
              "STOCK_ADJUSTMENT_NOT_PENDING",
            );
          }

          if (
            (await this.isMakerCheckerEnforcedInCurrentTx()) &&
            existing.createdById === principal.actorId
          ) {
            throw new ForbiddenDomainError(
              "Maker-checker control requires a different authorized approver than the stock adjustment creator.",
              "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
            );
          }

          const deltaDecimal = toDecimal(existing.quantityDelta);
          const isInbound = deltaDecimal.gt(0);

          const movementResult = await this.inventoryFacade.applyStockMovementInCurrentTx({
            tenantId: principal.tenantId,
            branchId: existing.branchId,
            productId: existing.productId,
            movementType: existing.reasonCode === "OPENING" ? "OPENING_BALANCE" : "ADJUSTMENT",
            quantityDelta: existing.quantityDelta,
            unitCost: existing.unitCost ?? "0.0000",
            updateWac: isInbound,
            referenceType: "STOCK_ADJUSTMENT",
            referenceId: existing.id,
            actorId: principal.actorId,
          });

          const decidedAt = new Date();
          const updated = await this.inventoryRepo.updateStockAdjustmentDecision({
            id: existing.id,
            status: "APPROVED",
            actorId: principal.actorId,
            decidedAt,
          });

          await this.accountingFacade?.postStockAdjustmentInCurrentTx({
            tenantId: principal.tenantId,
            branchId: updated.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            adjustmentId: updated.id,
            adjustmentNumber: updated.adjustmentNumber,
            reasonCode: updated.reasonCode,
            quantityDelta: updated.quantityDelta,
            unitCost: movementResult.movement.unitCost,
            entryDate: decidedAt,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "STOCK_ADJUSTMENT_APPROVED",
            entityType: "STOCK_ADJUSTMENT",
            entityId: updated.id,
            oldValues: { status: existing.status },
            newValues: {
              status: updated.status,
              approvedById: updated.approvedById,
              balanceAfter: movementResult.balanceAfter,
              averageCostAfter: movementResult.averageCostAfter,
            },
            requestId: principal.requestId,
          });

          return serializeAdjustment(updated);
        },
      }),
    );
  }

  async rejectStockAdjustment(
    principal: StaffTenantContext,
    adjustmentId: string,
    reason: string,
  ): Promise<StockAdjustmentResponsePayload> {
    const trimmedReason = reason.trim();
    if (!trimmedReason) {
      throw new ValidationDomainError(
        "A rejection reason is required when rejecting a stock adjustment.",
        "REJECTION_REASON_REQUIRED",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.inventoryRepo.lockStockAdjustmentById(adjustmentId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Stock adjustment "${adjustmentId}" was not found.`,
          "STOCK_ADJUSTMENT_NOT_FOUND",
        );
      }

      assertBranchAccess(principal, existing.branchId);

      if (existing.status !== "PENDING_APPROVAL") {
        throw new ConflictDomainError(
          `Stock adjustment "${existing.adjustmentNumber}" is already ${existing.status}.`,
          "STOCK_ADJUSTMENT_NOT_PENDING",
        );
      }

      const decidedAt = new Date();
      const updated = await this.inventoryRepo.updateStockAdjustmentDecision({
        id: existing.id,
        status: "REJECTED",
        actorId: principal.actorId,
        decidedAt,
        rejectionReason: trimmedReason,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STOCK_ADJUSTMENT_REJECTED",
        entityType: "STOCK_ADJUSTMENT",
        entityId: updated.id,
        oldValues: { status: existing.status },
        newValues: {
          status: updated.status,
          rejectedById: updated.rejectedById,
          rejectionReason: updated.rejectionReason,
        },
        requestId: principal.requestId,
      });

      return serializeAdjustment(updated);
    });
  }
}
