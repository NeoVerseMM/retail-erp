import { Inject, Injectable } from "@nestjs/common";
import { compareDecimal } from "@retail-erp/shared-utils";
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
import { ConflictDomainError, NotFoundDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import {
  calculatePaymentUpdate,
  calculatePurchaseDraft,
  calculateReceivePlan,
} from "../domain/purchase-calculator.js";
import {
  PURCHASE_REPOSITORY_PORT,
  type PurchaseDetailRecord,
  type PurchaseRepositoryPort,
  type PurchaseStatusValue,
  type SupplierPaymentMethodValue,
} from "../domain/purchase.repository.js";

export interface SerializedPurchaseDetail {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly purchaseNumber: string;
  readonly status: PurchaseStatusValue;
  readonly purchasedAt: string;
  readonly dueAt: string | null;
  readonly receivedAt: string | null;
  readonly receivedById: string | null;
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly productId: string;
    readonly sku: string;
    readonly productName: string;
    readonly unitId: string;
    readonly unitCode: string;
    readonly unitAllowsDecimal: boolean;
    readonly orderedQuantity: string;
    readonly receivedQuantity: string;
    readonly conversionFactor: string;
    readonly baseQuantity: string;
    readonly unitCost: string;
    readonly taxAmount: string;
    readonly lineTotal: string;
  }>;
  readonly payments: ReadonlyArray<{
    readonly id: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly amount: string;
    readonly paidAt: string;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly createdById: string;
    readonly createdAt: string;
  }>;
}

export function serializePurchaseDetail(detail: PurchaseDetailRecord): SerializedPurchaseDetail {
  return {
    id: detail.id,
    tenantId: detail.tenantId,
    branchId: detail.branchId,
    branchCode: detail.branchCode,
    branchName: detail.branchName,
    supplierId: detail.supplierId,
    supplierCode: detail.supplierCode,
    supplierName: detail.supplierName,
    purchaseNumber: detail.purchaseNumber,
    status: detail.status,
    purchasedAt: detail.purchasedAt.toISOString(),
    dueAt: detail.dueAt?.toISOString() ?? null,
    receivedAt: detail.receivedAt?.toISOString() ?? null,
    receivedById: detail.receivedById,
    subtotal: detail.subtotal,
    discountAmount: detail.discountAmount,
    taxTotal: detail.taxTotal,
    totalAmount: detail.totalAmount,
    paidAmount: detail.paidAmount,
    outstandingAmount: detail.outstandingAmount,
    notes: detail.notes,
    createdById: detail.createdById,
    createdAt: detail.createdAt.toISOString(),
    updatedAt: detail.updatedAt.toISOString(),
    items: detail.items.map((item) => ({ ...item })),
    payments: detail.payments.map((payment) => ({
      id: payment.id,
      tenantId: payment.tenantId,
      purchaseId: payment.purchaseId,
      supplierId: payment.supplierId,
      paymentMethod: payment.paymentMethod,
      amount: payment.amount,
      paidAt: payment.paidAt.toISOString(),
      referenceNo: payment.referenceNo,
      notes: payment.notes,
      createdById: payment.createdById,
      createdAt: payment.createdAt.toISOString(),
    })),
  };
}

@Injectable()
export class PurchasesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PURCHASE_REPOSITORY_PORT) private readonly purchaseRepo: PurchaseRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listPurchases(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly supplierId?: string;
      readonly status?: PurchaseStatusValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.purchaseRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        supplierId: query.supplierId,
        status: query.status,
        search: query.search,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getPurchase(
    principal: StaffTenantContext,
    purchaseId: string,
  ): Promise<SerializedPurchaseDetail> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const detail = await this.purchaseRepo.findDetailById(purchaseId);
      if (!detail) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }
      assertBranchAccess(principal, detail.branchId);
      return serializePurchaseDetail(detail);
    });
  }

  async createPurchase(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly supplierId: string;
      readonly purchasedAt?: string;
      readonly dueAt?: string | null;
      readonly discountAmount?: string;
      readonly notes?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly orderedQuantity: string;
        readonly unitCost: string;
        readonly taxAmount?: string;
      }>;
    },
  ): Promise<SerializedPurchaseDetail> {
    assertBranchAccess(principal, input.branchId);

    const purchasedAt = input.purchasedAt ? new Date(input.purchasedAt) : new Date();

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const refs = await this.purchaseRepo.resolveDraftReferences({
        branchId: input.branchId,
        supplierId: input.supplierId,
        lines: input.items.map((item) => ({ productId: item.productId, unitId: item.unitId })),
      });

      const computed = calculatePurchaseDraft(
        input.items.map((item, idx) => {
          const resolved = refs.lines[idx];
          if (!resolved) {
            throw new Error("Resolved purchase line missing.");
          }
          return {
            productId: resolved.productId,
            unitId: resolved.unitId,
            unitAllowsDecimal: resolved.unitAllowsDecimal,
            orderedQuantity: item.orderedQuantity,
            conversionFactor: resolved.conversionFactor,
            unitCost: item.unitCost,
            taxAmount: item.taxAmount,
          };
        }),
        input.discountAmount,
      );

      let dueAt: Date | null = null;
      if (input.dueAt !== undefined) {
        dueAt = input.dueAt ? new Date(input.dueAt) : null;
      } else if (refs.supplierPaymentTermsDays > 0) {
        dueAt = new Date(
          purchasedAt.getTime() + refs.supplierPaymentTermsDays * 24 * 60 * 60 * 1000,
        );
      }

      const purchaseNumber = await this.numberSequencePort.nextSequenceNumber(
        principal.tenantId,
        "PURCHASE",
        input.branchId,
      );

      const created = await this.purchaseRepo.createDraft({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        supplierId: input.supplierId,
        purchaseNumber,
        purchasedAt,
        dueAt,
        subtotal: computed.subtotal,
        discountAmount: computed.discountAmount,
        taxTotal: computed.taxTotal,
        totalAmount: computed.totalAmount,
        outstandingAmount: computed.outstandingAmount,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        createdById: principal.actorId,
        items: computed.lines.map((line) => ({
          id: uuidv7(),
          productId: line.productId,
          unitId: line.unitId,
          orderedQuantity: line.orderedQuantity,
          conversionFactor: line.conversionFactor,
          baseQuantity: line.baseQuantity,
          unitCost: line.unitCost,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
        })),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PURCHASE_CREATED",
        entityType: "PURCHASE",
        entityId: created.id,
        newValues: {
          purchaseNumber: created.purchaseNumber,
          branchId: created.branchId,
          supplierId: created.supplierId,
          totalAmount: created.totalAmount,
          status: created.status,
        },
        requestId: principal.requestId,
      });

      return serializePurchaseDetail(created);
    });
  }

  async receivePurchase(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly items?: ReadonlyArray<{
        readonly purchaseItemId: string;
        readonly quantityToReceive: string;
      }>;
    },
  ): Promise<IdempotentExecutionResult<SerializedPurchaseDetail>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      // Enforce existence & branch scope BEFORE entering idempotent replay cache
      const targetBranchId = await this.purchaseRepo.findBranchIdById(purchaseId);
      if (!targetBranchId) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }
      assertBranchAccess(principal, targetBranchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/purchases/${purchaseId}/receive`,
        idempotencyKey,
        payload: { purchaseId, items: input.items ?? null },
        successStatusCode: 200,
        work: async () => {
          // Lock order: purchases -> purchase_items -> inventory -> products
          const locked = await this.purchaseRepo.lockPurchaseForMutation(
            principal.tenantId,
            purchaseId,
          );
          if (!locked) {
            throw new NotFoundDomainError(
              `Purchase "${purchaseId}" not found.`,
              "PURCHASE_NOT_FOUND",
            );
          }

          assertBranchAccess(principal, locked.branchId);

          const plan = calculateReceivePlan(locked, input.items);

          for (const instruction of plan.instructions) {
            await this.inventoryFacade.applyStockMovementInCurrentTx({
              tenantId: principal.tenantId,
              branchId: locked.branchId,
              productId: instruction.productId,
              movementType: "PURCHASE_IN",
              quantityDelta: instruction.incomingBaseQuantity,
              unitCost: instruction.incomingBaseUnitCost,
              updateWac: true,
              referenceType: "PURCHASE",
              referenceId: locked.id,
              actorId: principal.actorId,
            });
          }

          const updated = await this.purchaseRepo.applyReceiveUpdate({
            purchaseId: locked.id,
            nextStatus: plan.nextStatus,
            receivedAt: new Date(),
            receivedById: principal.actorId,
            itemUpdates: plan.instructions.map((instruction) => ({
              purchaseItemId: instruction.purchaseItemId,
              nextReceivedQuantity: instruction.nextReceivedQuantity,
            })),
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "PURCHASE_RECEIVED",
            entityType: "PURCHASE",
            entityId: updated.id,
            oldValues: { status: locked.status },
            newValues: {
              status: updated.status,
              receivedLines: plan.instructions.map((entry) => ({
                purchaseItemId: entry.purchaseItemId,
                nextReceivedQuantity: entry.nextReceivedQuantity,
                incomingBaseQuantity: entry.incomingBaseQuantity,
                incomingBaseUnitCost: entry.incomingBaseUnitCost,
              })),
            },
            requestId: principal.requestId,
          });

          return serializePurchaseDetail(updated);
        },
      });
    });
  }

  async cancelPurchase(
    principal: StaffTenantContext,
    purchaseId: string,
  ): Promise<SerializedPurchaseDetail> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const locked = await this.purchaseRepo.lockPurchaseForMutation(
        principal.tenantId,
        purchaseId,
      );
      if (!locked) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }

      assertBranchAccess(principal, locked.branchId);

      if (locked.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Cannot cancel a purchase order with status "${locked.status}".`,
          "PURCHASE_CANNOT_BE_CANCELLED",
        );
      }

      if (compareDecimal(locked.paidAmount, "0") !== 0) {
        throw new ConflictDomainError(
          "Cannot cancel a purchase order after supplier payments have been recorded.",
          "PURCHASE_CANNOT_BE_CANCELLED",
        );
      }

      const cancelled = await this.purchaseRepo.markCancelled(locked.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PURCHASE_CANCELLED",
        entityType: "PURCHASE",
        entityId: cancelled.id,
        oldValues: { status: locked.status },
        newValues: { status: cancelled.status },
        requestId: principal.requestId,
      });

      return serializePurchaseDetail(cancelled);
    });
  }

  async recordPurchasePayment(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly paymentMethod: SupplierPaymentMethodValue;
      readonly amount: string;
      readonly paidAt?: string;
      readonly referenceNo?: string | null;
      readonly notes?: string | null;
    },
  ): Promise<IdempotentExecutionResult<SerializedPurchaseDetail>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      // Enforce existence & branch scope BEFORE entering idempotent replay cache
      const targetBranchId = await this.purchaseRepo.findBranchIdById(purchaseId);
      if (!targetBranchId) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }
      assertBranchAccess(principal, targetBranchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/purchases/${purchaseId}/payments`,
        idempotencyKey,
        payload: { purchaseId, ...input },
        successStatusCode: 201,
        work: async () => {
          const locked = await this.purchaseRepo.lockPurchaseForMutation(
            principal.tenantId,
            purchaseId,
          );
          if (!locked) {
            throw new NotFoundDomainError(
              `Purchase "${purchaseId}" not found.`,
              "PURCHASE_NOT_FOUND",
            );
          }

          assertBranchAccess(principal, locked.branchId);

          const paymentUpdate = calculatePaymentUpdate(locked, input.amount);
          const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
          const paymentId = uuidv7();

          const updated = await this.purchaseRepo.createPaymentAndUpdateBalance({
            paymentId,
            tenantId: principal.tenantId,
            purchaseId: locked.id,
            supplierId: locked.supplierId,
            paymentMethod: input.paymentMethod,
            amount: paymentUpdate.normalizedAmount,
            paidAt,
            referenceNo: input.referenceNo?.trim() ? input.referenceNo.trim() : null,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            idempotencyKey,
            createdById: principal.actorId,
            nextPaidAmount: paymentUpdate.nextPaidAmount,
            nextOutstandingAmount: paymentUpdate.nextOutstandingAmount,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "PURCHASE_PAYMENT_RECORDED",
            entityType: "PURCHASE",
            entityId: updated.id,
            oldValues: {
              paidAmount: locked.paidAmount,
              outstandingAmount: locked.outstandingAmount,
            },
            newValues: {
              paymentId,
              paymentMethod: input.paymentMethod,
              amount: paymentUpdate.normalizedAmount,
              paidAmount: updated.paidAmount,
              outstandingAmount: updated.outstandingAmount,
            },
            requestId: principal.requestId,
          });

          return serializePurchaseDetail(updated);
        },
      });
    });
  }
}
