import { Inject, Injectable, Optional } from "@nestjs/common";
import { addMoney, compareDecimal } from "@retail-erp/shared-utils";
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
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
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
import { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  DEFAULT_MAKER_CHECKER_CONFIG,
  DEFAULT_THREE_WAY_MATCH_CONFIG,
  type MakerCheckerConfig,
  requiresPurchaseMakerChecker,
  type ThreeWayMatchConfig,
} from "../../settings/domain/internal-controls-config.js";
import { planReorderSuggestions, type PlannedReorderQueue } from "../domain/reorder-planner.js";
import {
  computeReceivedValueForGoodsReceipt,
  evaluateCandidateSupplierInvoiceMatch,
  evaluatePurchaseThreeWayMatch,
  type ThreeWayMatchSummary,
} from "../domain/three-way-match.js";
import {
  calculatePaymentUpdate,
  calculatePurchaseDraft,
  calculatePurchaseReturnPlan,
  calculateReceivePlan,
  calculateSupplierInvoiceDraft,
  calculateSupplierInvoicePaymentUpdate,
  type LockedSupplierInvoiceState,
} from "../domain/purchase-calculator.js";
import {
  PURCHASE_REPOSITORY_PORT,
  type GoodsReceiptRecord,
  type PurchaseDetailRecord,
  type PurchaseRepositoryPort,
  type PurchaseReturnRecord,
  type PurchaseStatusValue,
  type SupplierInvoiceRecord,
  type SupplierInvoiceStatusValue,
  type SupplierPaymentMethodValue,
  type SupplierPaymentRecord,
} from "../domain/purchase.repository.js";
import {
  planMultiInvoiceSupplierPayment,
  sortSupplierInvoicesOldestFirst,
} from "../domain/supplier-payment-planner.js";

export interface SerializedGoodsReceipt {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly receiptNumber: string;
  readonly receivedAt: string;
  readonly receivedById: string;
  readonly notes: string | null;
  readonly createdAt: string;
  readonly items: GoodsReceiptRecord["items"];
}

export interface SerializedSupplierInvoice {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly goodsReceiptId: string | null;
  readonly invoiceNumber: string;
  readonly supplierReferenceNo: string | null;
  readonly status: SupplierInvoiceStatusValue;
  readonly invoiceDate: string;
  readonly creditTermDays: number | null;
  readonly dueDate: string | null;
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedPurchaseReturn {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly purchaseId: string;
  readonly supplierId: string;
  readonly supplierInvoiceId: string | null;
  readonly returnNumber: string;
  readonly reason: string;
  readonly returnedAt: string;
  readonly totalReturnAmount: string;
  readonly apCreditApplied: string;
  readonly refundDueAmount: string;
  readonly createdById: string;
  readonly createdAt: string;
  readonly items: PurchaseReturnRecord["items"];
}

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
  readonly returnedAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly approvedById: string | null;
  readonly approvedAt: string | null;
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
    readonly returnedQuantity: string;
    readonly conversionFactor: string;
    readonly baseQuantity: string;
    readonly unitCost: string;
    readonly taxAmount: string;
    readonly lineTotal: string;
  }>;
  readonly goodsReceipts: ReadonlyArray<SerializedGoodsReceipt>;
  readonly supplierInvoices: ReadonlyArray<SerializedSupplierInvoice>;
  readonly payments: ReadonlyArray<{
    readonly id: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly supplierInvoiceId: string | null;
    readonly supplierPaymentId: string | null;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly paidAt: string;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly createdById: string;
    readonly createdAt: string;
  }>;
  readonly returns: ReadonlyArray<SerializedPurchaseReturn>;
  readonly threeWayMatch: ThreeWayMatchSummary;
  readonly approvalPolicy: {
    readonly makerCheckerEnabled: boolean;
    readonly requiresIndependentApproval: boolean;
    readonly selfApprovalBlocked: boolean;
    readonly thresholdAmount: string;
  };
}

export interface SerializedSupplierPayment {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentNumber: string;
  readonly paymentMethod: SupplierPaymentMethodValue;
  readonly cashierSessionId: string | null;
  readonly totalAmount: string;
  readonly paidAt: string;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: string;
  readonly allocations: SupplierPaymentRecord["allocations"];
}

export function serializeSupplierPayment(record: SupplierPaymentRecord): SerializedSupplierPayment {
  return {
    ...record,
    paidAt: record.paidAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    allocations: record.allocations.map((alloc) => ({ ...alloc })),
  };
}

export function serializeGoodsReceipt(record: GoodsReceiptRecord): SerializedGoodsReceipt {
  return {
    ...record,
    receivedAt: record.receivedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({ ...item })),
  };
}

export function serializeSupplierInvoice(record: SupplierInvoiceRecord): SerializedSupplierInvoice {
  return {
    ...record,
    invoiceDate: record.invoiceDate.toISOString(),
    dueDate: record.dueDate?.toISOString() ?? null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export function serializePurchaseReturn(record: PurchaseReturnRecord): SerializedPurchaseReturn {
  return {
    ...record,
    returnedAt: record.returnedAt.toISOString(),
    createdAt: record.createdAt.toISOString(),
    items: record.items.map((item) => ({ ...item })),
  };
}

export function serializePurchaseDetail(
  detail: PurchaseDetailRecord,
  options?: {
    readonly threeWayMatchPolicy?: ThreeWayMatchConfig;
    readonly makerCheckerConfig?: MakerCheckerConfig;
    readonly actorId?: string;
    readonly currencyScale?: number;
  },
): SerializedPurchaseDetail {
  const threeWayMatchPolicy = options?.threeWayMatchPolicy ?? DEFAULT_THREE_WAY_MATCH_CONFIG;
  const makerCheckerConfig = options?.makerCheckerConfig ?? DEFAULT_MAKER_CHECKER_CONFIG;
  const nonVoidedInvoicedTotal = detail.supplierInvoices
    .filter((inv) => inv.status !== "VOIDED")
    .reduce((acc, inv) => addMoney(acc, inv.totalAmount, 2), "0.00");

  const threeWayMatch = evaluatePurchaseThreeWayMatch({
    purchase: {
      subtotal: detail.subtotal,
      discountAmount: detail.discountAmount,
      taxTotal: detail.taxTotal,
      totalAmount: detail.totalAmount,
      items: detail.items,
    },
    invoicedTotal: nonVoidedInvoicedTotal,
    policy: threeWayMatchPolicy,
    currencyScale: options?.currencyScale,
  });

  const requiresIndependentApproval = requiresPurchaseMakerChecker(
    makerCheckerConfig,
    detail.totalAmount,
  );
  const selfApprovalBlocked =
    requiresIndependentApproval &&
    detail.approvedAt === null &&
    detail.status !== "CANCELLED" &&
    options?.actorId === detail.createdById;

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
    returnedAmount: detail.returnedAmount,
    creditedAmount: detail.creditedAmount,
    outstandingAmount: detail.outstandingAmount,
    notes: detail.notes,
    approvedById: detail.approvedById,
    approvedAt: detail.approvedAt?.toISOString() ?? null,
    createdById: detail.createdById,
    createdAt: detail.createdAt.toISOString(),
    updatedAt: detail.updatedAt.toISOString(),
    items: detail.items.map((item) => ({ ...item })),
    goodsReceipts: detail.goodsReceipts.map(serializeGoodsReceipt),
    supplierInvoices: detail.supplierInvoices.map(serializeSupplierInvoice),
    payments: detail.payments.map((payment) => ({
      id: payment.id,
      tenantId: payment.tenantId,
      purchaseId: payment.purchaseId,
      supplierId: payment.supplierId,
      supplierInvoiceId: payment.supplierInvoiceId,
      supplierPaymentId: payment.supplierPaymentId,
      paymentMethod: payment.paymentMethod,
      cashierSessionId: payment.cashierSessionId,
      amount: payment.amount,
      paidAt: payment.paidAt.toISOString(),
      referenceNo: payment.referenceNo,
      notes: payment.notes,
      createdById: payment.createdById,
      createdAt: payment.createdAt.toISOString(),
    })),
    returns: detail.returns.map(serializePurchaseReturn),
    threeWayMatch,
    approvalPolicy: {
      makerCheckerEnabled: makerCheckerConfig.enabled,
      requiresIndependentApproval,
      selfApprovalBlocked,
      thresholdAmount: makerCheckerConfig.purchaseApprovalThreshold,
    },
  };
}

@Injectable()
export class PurchasesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PURCHASE_REPOSITORY_PORT) private readonly purchaseRepo: PurchaseRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly cashFacade: CashManagementFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly approvalsFacade?: ApprovalsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  private async getThreeWayMatchConfigInCurrentTx(): Promise<ThreeWayMatchConfig> {
    if (!this.settingsFacade) {
      return DEFAULT_THREE_WAY_MATCH_CONFIG;
    }
    return this.settingsFacade.getThreeWayMatchConfigInCurrentTx();
  }

  private async getMakerCheckerConfigInCurrentTx(): Promise<MakerCheckerConfig> {
    if (!this.settingsFacade) {
      return DEFAULT_MAKER_CHECKER_CONFIG;
    }
    return this.settingsFacade.getMakerCheckerConfigInCurrentTx();
  }

  private async serializeDetailWithPoliciesInCurrentTx(
    principal: StaffTenantContext,
    detail: PurchaseDetailRecord,
    currencyScale?: number,
  ): Promise<SerializedPurchaseDetail> {
    const [threeWayMatchPolicy, makerCheckerConfig, resolvedScale] = await Promise.all([
      this.getThreeWayMatchConfigInCurrentTx(),
      this.getMakerCheckerConfigInCurrentTx(),
      currencyScale !== undefined
        ? Promise.resolve(currencyScale)
        : this.calendarPort.getTenantCalendar(principal.tenantId).then((c) => c.currencyScale),
    ]);
    return serializePurchaseDetail(detail, {
      threeWayMatchPolicy,
      makerCheckerConfig,
      actorId: principal.actorId,
      currencyScale: resolvedScale,
    });
  }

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
      return this.serializeDetailWithPoliciesInCurrentTx(principal, detail);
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
      readonly submitForApproval?: boolean;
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
      const [{ currencyScale }, refs] = await Promise.all([
        this.calendarPort.getTenantCalendar(principal.tenantId),
        this.purchaseRepo.resolveDraftReferences({
          branchId: input.branchId,
          supplierId: input.supplierId,
          lines: input.items.map((item) => ({ productId: item.productId, unitId: item.unitId })),
        }),
      ]);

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
        currencyScale,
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

      const makerCheckerConfig = await this.getMakerCheckerConfigInCurrentTx();
      const requiresIndependent = requiresPurchaseMakerChecker(
        makerCheckerConfig,
        computed.totalAmount,
      );
      const canAutoApprove =
        hasBranchPermission(principal, input.branchId, "purchases.approve") &&
        input.submitForApproval !== true &&
        !requiresIndependent;
      const approvalTimestamp = canAutoApprove ? new Date() : null;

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
        approvedById: canAutoApprove ? principal.actorId : null,
        approvedAt: approvalTimestamp,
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

      return this.serializeDetailWithPoliciesInCurrentTx(principal, created, currencyScale);
    });
  }

  async receivePurchase(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly receivedAt?: string;
      readonly notes?: string | null;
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
        payload: {
          purchaseId,
          receivedAt: input.receivedAt ?? null,
          notes: input.notes ?? null,
          items: input.items ?? null,
        },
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

          if (!locked.approvedAt) {
            throw new ConflictDomainError(
              "Purchase order must be approved before receiving stock.",
              "PURCHASE_APPROVAL_REQUIRED",
            );
          }

          const { currencyScale } = await this.calendarPort.getTenantCalendar(principal.tenantId);
          const plan = calculateReceivePlan(locked, input.items, currencyScale);
          const goodsReceiptId = uuidv7();
          const receiptNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "GOODS_RECEIPT",
            locked.branchId,
          );
          const receivedAt = input.receivedAt ? new Date(input.receivedAt) : new Date();

          for (const instruction of plan.instructions) {
            await this.inventoryFacade.applyStockMovementInCurrentTx({
              tenantId: principal.tenantId,
              branchId: locked.branchId,
              productId: instruction.productId,
              movementType: "PURCHASE_IN",
              quantityDelta: instruction.incomingBaseQuantity,
              unitCost: instruction.incomingBaseUnitCost,
              updateWac: true,
              referenceType: "GOODS_RECEIPT",
              referenceId: goodsReceiptId,
              actorId: principal.actorId,
            });
          }

          const updated = await this.purchaseRepo.applyReceiveUpdate({
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            purchaseId: locked.id,
            supplierId: locked.supplierId,
            goodsReceiptId,
            receiptNumber,
            nextStatus: plan.nextStatus,
            receivedAt,
            receivedById: principal.actorId,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            idempotencyKey,
            itemUpdates: plan.instructions.map((instruction) => ({
              goodsReceiptItemId: uuidv7(),
              purchaseItemId: instruction.purchaseItemId,
              productId: instruction.productId,
              unitId: instruction.unitId,
              receivedQuantity: instruction.receivedQuantity,
              conversionFactor: instruction.conversionFactor,
              baseQuantity: instruction.incomingBaseQuantity,
              nextReceivedQuantity: instruction.nextReceivedQuantity,
              unitCost: instruction.unitCost,
              baseUnitCost: instruction.incomingBaseUnitCost,
              lineTotal: instruction.lineTotal,
            })),
          });

          const receivedGrnTotal = plan.instructions.reduce(
            (acc, entry) => addMoney(acc, entry.lineTotal, 2),
            "0.00",
          );
          await this.accountingFacade?.postGoodsReceiptInCurrentTx({
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            goodsReceiptId,
            receiptNumber,
            entryDate: receivedAt,
            receivedValue: receivedGrnTotal,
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
              goodsReceiptId,
              receiptNumber,
              receivedLines: plan.instructions.map((entry) => ({
                purchaseItemId: entry.purchaseItemId,
                receivedQuantity: entry.receivedQuantity,
                nextReceivedQuantity: entry.nextReceivedQuantity,
                incomingBaseQuantity: entry.incomingBaseQuantity,
                incomingBaseUnitCost: entry.incomingBaseUnitCost,
              })),
            },
            requestId: principal.requestId,
          });

          return this.serializeDetailWithPoliciesInCurrentTx(principal, updated, currencyScale);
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

      return this.serializeDetailWithPoliciesInCurrentTx(principal, cancelled);
    });
  }

  async approvePurchase(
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

      if (locked.status === "CANCELLED") {
        throw new ConflictDomainError(
          "Cannot approve a cancelled purchase order.",
          "PURCHASE_CANCELLED",
        );
      }

      if (locked.approvedAt) {
        throw new ConflictDomainError(
          "Purchase order has already been approved.",
          "PURCHASE_ALREADY_APPROVED",
        );
      }

      const makerCheckerConfig = await this.getMakerCheckerConfigInCurrentTx();
      if (
        requiresPurchaseMakerChecker(makerCheckerConfig, locked.totalAmount) &&
        locked.createdById === principal.actorId
      ) {
        throw new ForbiddenDomainError(
          "Maker-checker control requires a different authorized approver than the purchase order creator.",
          "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
        );
      }

      const approvedAt = new Date();
      const approved = await this.purchaseRepo.markApproved(
        locked.id,
        principal.actorId,
        approvedAt,
      );

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PURCHASE_APPROVED",
        entityType: "PURCHASE",
        entityId: approved.id,
        newValues: {
          purchaseNumber: approved.purchaseNumber,
          approvedById: approved.approvedById,
          approvedAt: approved.approvedAt,
        },
        requestId: principal.requestId,
      });

      return this.serializeDetailWithPoliciesInCurrentTx(principal, approved);
    });
  }

  async recordPurchasePayment(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly supplierInvoiceId?: string | null;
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
          const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
          const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            targetBranchId,
            paidAt,
          );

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

          let supplierInvoiceUpdate: {
            readonly id: string;
            readonly nextPaidAmount: string;
            readonly nextOutstandingAmount: string;
            readonly nextStatus: "PARTIALLY_PAID" | "PAID";
          } | null = null;

          const cleanInvoiceId = input.supplierInvoiceId?.trim() || null;
          if (cleanInvoiceId) {
            const lockedInvoice = await this.purchaseRepo.lockSupplierInvoiceForMutation(
              principal.tenantId,
              cleanInvoiceId,
            );
            if (!lockedInvoice) {
              throw new NotFoundDomainError(
                `Supplier invoice "${cleanInvoiceId}" not found.`,
                "SUPPLIER_INVOICE_NOT_FOUND",
              );
            }
            if (
              lockedInvoice.purchaseId !== locked.id ||
              lockedInvoice.supplierId !== locked.supplierId
            ) {
              throw new ValidationDomainError(
                "Supplier invoice does not belong to this purchase order.",
                "SUPPLIER_INVOICE_MISMATCH",
              );
            }
            const invUpdate = calculateSupplierInvoicePaymentUpdate(
              lockedInvoice,
              input.amount,
              calendar.currencyScale,
            );
            supplierInvoiceUpdate = {
              id: lockedInvoice.id,
              nextPaidAmount: invUpdate.nextPaidAmount,
              nextOutstandingAmount: invUpdate.nextOutstandingAmount,
              nextStatus: invUpdate.nextStatus,
            };
          }

          const paymentUpdate = calculatePaymentUpdate(
            locked,
            input.amount,
            calendar.currencyScale,
          );
          await this.settingsFacade?.assertPaymentMethodEnabledInCurrentTx(input.paymentMethod);
          const paymentId = uuidv7();
          const cashierSessionId =
            input.paymentMethod === "CASH"
              ? (
                  await this.cashFacade.resolveCashContextInCurrentTx(principal, locked.branchId, {
                    mustBeInDrawer: false,
                    occurredAt: paidAt,
                  })
                ).cashierSessionId
              : null;

          const updated = await this.purchaseRepo.createPaymentAndUpdateBalance({
            paymentId,
            tenantId: principal.tenantId,
            purchaseId: locked.id,
            supplierId: locked.supplierId,
            supplierInvoiceId: cleanInvoiceId,
            paymentMethod: input.paymentMethod,
            cashierSessionId,
            amount: paymentUpdate.normalizedAmount,
            paidAt,
            referenceNo: input.referenceNo?.trim() ? input.referenceNo.trim() : null,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            idempotencyKey,
            createdById: principal.actorId,
            nextPaidAmount: paymentUpdate.nextPaidAmount,
            nextOutstandingAmount: paymentUpdate.nextOutstandingAmount,
            supplierInvoiceUpdate,
          });

          if (cashierSessionId) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId,
              branchId: locked.branchId,
              movementType: "SUPPLIER_PAYMENT",
              amount: paymentUpdate.normalizedAmount,
              sourceType: "PURCHASE_PAYMENT",
              sourceId: paymentId,
              occurredAt: paidAt,
              reason: input.notes?.trim() || null,
            });
          }

          await this.accountingFacade?.postSupplierPaymentInCurrentTx({
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            sourceType: "PURCHASE_PAYMENT",
            sourceId: paymentId,
            paymentRef: updated.purchaseNumber,
            paymentMethod: input.paymentMethod,
            amount: paymentUpdate.normalizedAmount,
            entryDate: paidAt,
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
              supplierInvoiceId: cleanInvoiceId,
              paymentMethod: input.paymentMethod,
              amount: paymentUpdate.normalizedAmount,
              paidAmount: updated.paidAmount,
              outstandingAmount: updated.outstandingAmount,
            },
            requestId: principal.requestId,
          });

          return this.serializeDetailWithPoliciesInCurrentTx(
            principal,
            updated,
            calendar.currencyScale,
          );
        },
      });
    });
  }

  async listGoodsReceipts(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly supplierId?: string;
      readonly purchaseId?: string;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.purchaseRepo.listGoodsReceipts({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        supplierId: query.supplierId,
        purchaseId: query.purchaseId,
        search: query.search,
      });
      return {
        data: result.items.map(serializeGoodsReceipt),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getGoodsReceipt(
    principal: StaffTenantContext,
    goodsReceiptId: string,
  ): Promise<SerializedGoodsReceipt> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const grn = await this.purchaseRepo.findGoodsReceiptById(goodsReceiptId);
      if (!grn) {
        throw new NotFoundDomainError(
          `Goods receipt "${goodsReceiptId}" not found.`,
          "GOODS_RECEIPT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, grn.branchId);
      return serializeGoodsReceipt(grn);
    });
  }

  async listPurchaseGoodsReceipts(
    principal: StaffTenantContext,
    purchaseId: string,
  ): Promise<readonly SerializedGoodsReceipt[]> {
    const detail = await this.getPurchase(principal, purchaseId);
    return detail.goodsReceipts;
  }

  async listSupplierInvoices(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly supplierId?: string;
      readonly purchaseId?: string;
      readonly status?: SupplierInvoiceStatusValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.purchaseRepo.listSupplierInvoices({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        supplierId: query.supplierId,
        purchaseId: query.purchaseId,
        status: query.status,
        search: query.search,
      });
      return {
        data: result.items.map(serializeSupplierInvoice),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getSupplierInvoice(
    principal: StaffTenantContext,
    supplierInvoiceId: string,
  ): Promise<SerializedSupplierInvoice> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const invoice = await this.purchaseRepo.findSupplierInvoiceById(supplierInvoiceId);
      if (!invoice) {
        throw new NotFoundDomainError(
          `Supplier invoice "${supplierInvoiceId}" not found.`,
          "SUPPLIER_INVOICE_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, invoice.branchId);
      return serializeSupplierInvoice(invoice);
    });
  }

  async createSupplierInvoice(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly goodsReceiptId?: string | null;
      readonly supplierReferenceNo?: string | null;
      readonly invoiceDate?: string;
      readonly creditTermDays?: number | null;
      readonly dueDate?: string | null;
      readonly subtotal: string;
      readonly discountAmount?: string;
      readonly taxTotal?: string;
      readonly notes?: string | null;
      readonly approvalToken?: string | null;
    },
  ): Promise<IdempotentExecutionResult<SerializedSupplierInvoice>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const targetBranchId = await this.purchaseRepo.findBranchIdById(purchaseId);
      if (!targetBranchId) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }
      assertBranchAccess(principal, targetBranchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/purchases/${purchaseId}/invoices`,
        idempotencyKey,
        payload: {
          purchaseId,
          goodsReceiptId: input.goodsReceiptId ?? null,
          supplierReferenceNo: input.supplierReferenceNo ?? null,
          invoiceDate: input.invoiceDate ?? null,
          creditTermDays: input.creditTermDays ?? null,
          dueDate: input.dueDate ?? null,
          subtotal: input.subtotal,
          discountAmount: input.discountAmount ?? null,
          taxTotal: input.taxTotal ?? null,
          notes: input.notes ?? null,
        },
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

          const [calendar, threeWayPolicy] = await Promise.all([
            this.calendarPort.getTenantCalendar(principal.tenantId),
            this.getThreeWayMatchConfigInCurrentTx(),
          ]);

          const cleanGrnId = input.goodsReceiptId?.trim() || null;
          let linkedGrnMatch: {
            readonly receivedValue: string;
            readonly existingInvoicedTotal: string;
          } | null = null;
          if (cleanGrnId) {
            if (this.purchaseRepo.findGoodsReceiptMatchData) {
              const grnData = await this.purchaseRepo.findGoodsReceiptMatchData(
                cleanGrnId,
                locked.id,
              );
              if (!grnData) {
                throw new ValidationDomainError(
                  `Goods receipt "${cleanGrnId}" does not belong to this purchase order.`,
                  "GOODS_RECEIPT_MISMATCH",
                );
              }
              linkedGrnMatch = {
                receivedValue: computeReceivedValueForGoodsReceipt(
                  locked,
                  grnData.items,
                  calendar.currencyScale,
                ),
                existingInvoicedTotal: grnData.existingInvoicedTotal,
              };
            } else {
              const belongs = await this.purchaseRepo.goodsReceiptBelongsToPurchase(
                cleanGrnId,
                locked.id,
              );
              if (!belongs) {
                throw new ValidationDomainError(
                  `Goods receipt "${cleanGrnId}" does not belong to this purchase order.`,
                  "GOODS_RECEIPT_MISMATCH",
                );
              }
            }
          }

          const existingNonVoidedInvoicedTotal =
            await this.purchaseRepo.sumNonVoidedInvoicesForPurchase(locked.id);

          const computed = calculateSupplierInvoiceDraft(
            {
              status: locked.status,
              totalAmount: locked.totalAmount,
              existingNonVoidedInvoicedTotal,
            },
            {
              subtotal: input.subtotal,
              discountAmount: input.discountAmount,
              taxTotal: input.taxTotal,
            },
          );

          const matchEvaluation = evaluateCandidateSupplierInvoiceMatch({
            purchase: locked,
            existingPurchaseInvoicedTotal: existingNonVoidedInvoicedTotal,
            candidateInvoiceTotal: computed.totalAmount,
            linkedGrn: linkedGrnMatch,
            policy: threeWayPolicy,
            currencyScale: calendar.currencyScale,
          });

          if (matchEvaluation.requiresGrnFirst) {
            throw new ValidationDomainError(
              "Three-Way Match policy requires goods to be received (GRN) before recording a supplier invoice.",
              "THREE_WAY_MATCH_GRN_REQUIRED",
            );
          }

          const invoiceId = uuidv7();
          let overrideApproval: {
            readonly approvedById: string;
            readonly consumedApprovalId: string;
          } | null = null;

          if (matchEvaluation.requiresOverride) {
            if (!input.approvalToken?.trim()) {
              throw new ValidationDomainError(
                `Supplier invoice exceeds received goods value (${matchEvaluation.referenceReceivedValue}) by ${matchEvaluation.varianceAmount}, exceeding Three-Way Match tolerance.`,
                "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                [
                  {
                    field: "scope",
                    message: matchEvaluation.scope,
                    code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                  },
                  {
                    field: "receivedValue",
                    message: matchEvaluation.referenceReceivedValue,
                    code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                  },
                  {
                    field: "projectedInvoicedTotal",
                    message: matchEvaluation.projectedInvoicedTotal,
                    code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                  },
                  {
                    field: "varianceAmount",
                    message: matchEvaluation.varianceAmount,
                    code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                  },
                  {
                    field: "totalAmount",
                    message: computed.totalAmount,
                    code: "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
                  },
                ],
              );
            }
            if (!this.approvalsFacade) {
              throw new ValidationDomainError(
                "Manager approval service is unavailable to verify Three-Way Match override.",
                "THREE_WAY_MATCH_VARIANCE_EXCEEDED",
              );
            }
            overrideApproval = await this.approvalsFacade.consumeExplicitApprovalInCurrentTx(
              principal,
              {
                action: "THREE_WAY_MATCH_OVERRIDE",
                branchId: locked.branchId,
                binding: {
                  purchaseId: locked.id,
                  goodsReceiptId: cleanGrnId ?? "",
                  totalAmount: computed.totalAmount,
                },
                approvalToken: input.approvalToken,
                consumedEntityType: "SUPPLIER_INVOICE",
                consumedEntityId: invoiceId,
              },
            );
          }

          const invoiceNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "SUPPLIER_INVOICE",
            locked.branchId,
          );
          const supplierTermsDays = await this.purchaseRepo.findSupplierPaymentTermsDays(
            locked.supplierId,
          );
          const effectiveCreditTermDays =
            input.creditTermDays !== undefined
              ? input.creditTermDays
              : supplierTermsDays > 0
                ? supplierTermsDays
                : null;
          const invoiceDate = input.invoiceDate ? new Date(input.invoiceDate) : new Date();
          let dueDate: Date | null = null;
          if (input.dueDate !== undefined) {
            dueDate = input.dueDate ? new Date(input.dueDate) : null;
          } else if (effectiveCreditTermDays !== null && effectiveCreditTermDays > 0) {
            dueDate = new Date(invoiceDate.getTime() + effectiveCreditTermDays * 86_400_000);
          }

          const created = await this.purchaseRepo.createSupplierInvoice({
            id: invoiceId,
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            supplierId: locked.supplierId,
            purchaseId: locked.id,
            goodsReceiptId: cleanGrnId,
            invoiceNumber,
            supplierReferenceNo: input.supplierReferenceNo?.trim()
              ? input.supplierReferenceNo.trim()
              : null,
            invoiceDate,
            creditTermDays: effectiveCreditTermDays,
            dueDate,
            subtotal: computed.subtotal,
            discountAmount: computed.discountAmount,
            taxTotal: computed.taxTotal,
            totalAmount: computed.totalAmount,
            outstandingAmount: computed.outstandingAmount,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            idempotencyKey,
            createdById: principal.actorId,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "SUPPLIER_INVOICE_CREATED",
            entityType: "SUPPLIER_INVOICE",
            entityId: created.id,
            newValues: {
              invoiceNumber: created.invoiceNumber,
              purchaseId: created.purchaseId,
              goodsReceiptId: created.goodsReceiptId,
              totalAmount: created.totalAmount,
              status: created.status,
              threeWayMatch: {
                status: matchEvaluation.status,
                scope: matchEvaluation.scope,
                referenceReceivedValue: matchEvaluation.referenceReceivedValue,
                projectedInvoicedTotal: matchEvaluation.projectedInvoicedTotal,
                varianceAmount: matchEvaluation.varianceAmount,
                variancePercent: matchEvaluation.variancePercent,
                ...(overrideApproval
                  ? {
                      overrideApprovalId: overrideApproval.consumedApprovalId,
                      overrideApprovedById: overrideApproval.approvedById,
                    }
                  : {}),
              },
            },
            requestId: principal.requestId,
          });

          return serializeSupplierInvoice(created);
        },
      });
    });
  }

  async voidSupplierInvoice(
    principal: StaffTenantContext,
    supplierInvoiceId: string,
  ): Promise<SerializedSupplierInvoice> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const locked = await this.purchaseRepo.lockSupplierInvoiceForMutation(
        principal.tenantId,
        supplierInvoiceId,
      );
      if (!locked) {
        throw new NotFoundDomainError(
          `Supplier invoice "${supplierInvoiceId}" not found.`,
          "SUPPLIER_INVOICE_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, locked.branchId);

      if (locked.status === "VOIDED") {
        throw new ConflictDomainError(
          "Supplier invoice is already voided.",
          "SUPPLIER_INVOICE_ALREADY_VOIDED",
        );
      }
      if (
        compareDecimal(locked.paidAmount, "0") !== 0 ||
        compareDecimal(locked.creditedAmount, "0") !== 0
      ) {
        throw new ConflictDomainError(
          "Cannot void a supplier invoice after payments or return credits have been applied.",
          "SUPPLIER_INVOICE_HAS_SETTLEMENTS",
        );
      }

      const voided = await this.purchaseRepo.voidSupplierInvoice(locked.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_INVOICE_VOIDED",
        entityType: "SUPPLIER_INVOICE",
        entityId: voided.id,
        oldValues: { status: locked.status, outstandingAmount: locked.outstandingAmount },
        newValues: { status: voided.status, outstandingAmount: voided.outstandingAmount },
        requestId: principal.requestId,
      });

      return serializeSupplierInvoice(voided);
    });
  }

  async listPurchaseReturns(
    principal: StaffTenantContext,
    purchaseId: string,
  ): Promise<readonly SerializedPurchaseReturn[]> {
    const detail = await this.getPurchase(principal, purchaseId);
    return detail.returns;
  }

  async createPurchaseReturn(
    principal: StaffTenantContext,
    purchaseId: string,
    idempotencyKey: string,
    input: {
      readonly supplierInvoiceId?: string | null;
      readonly reason: string;
      readonly returnedAt?: string;
      readonly items: ReadonlyArray<{
        readonly purchaseItemId: string;
        readonly quantityToReturn: string;
      }>;
    },
  ): Promise<IdempotentExecutionResult<SerializedPurchaseReturn>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const targetBranchId = await this.purchaseRepo.findBranchIdById(purchaseId);
      if (!targetBranchId) {
        throw new NotFoundDomainError(`Purchase "${purchaseId}" not found.`, "PURCHASE_NOT_FOUND");
      }
      assertBranchAccess(principal, targetBranchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/purchases/${purchaseId}/returns`,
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

          let lockedInvoice: LockedSupplierInvoiceState | null = null;
          const cleanInvoiceId = input.supplierInvoiceId?.trim() || null;
          if (cleanInvoiceId) {
            const inv = await this.purchaseRepo.lockSupplierInvoiceForMutation(
              principal.tenantId,
              cleanInvoiceId,
            );
            if (!inv) {
              throw new NotFoundDomainError(
                `Supplier invoice "${cleanInvoiceId}" not found.`,
                "SUPPLIER_INVOICE_NOT_FOUND",
              );
            }
            if (inv.purchaseId !== locked.id || inv.supplierId !== locked.supplierId) {
              throw new ValidationDomainError(
                "Supplier invoice does not belong to this purchase order.",
                "SUPPLIER_INVOICE_MISMATCH",
              );
            }
            lockedInvoice = inv;
          }

          const { currencyScale } = await this.calendarPort.getTenantCalendar(principal.tenantId);
          const plan = calculatePurchaseReturnPlan(
            locked,
            input.items,
            input.reason,
            lockedInvoice,
            currencyScale,
          );
          const returnId = uuidv7();
          const returnedAt = input.returnedAt ? new Date(input.returnedAt) : new Date();
          const sortedLines = [...plan.lines].sort((a, b) =>
            a.productId.localeCompare(b.productId),
          );

          for (const line of sortedLines) {
            await this.inventoryFacade.applyStockMovementInCurrentTx({
              tenantId: principal.tenantId,
              branchId: locked.branchId,
              productId: line.productId,
              movementType: "PURCHASE_RETURN",
              quantityDelta: `-${line.baseQuantity}`,
              unitCost: line.baseUnitCost,
              updateWac: true,
              allowNegativeStock: false,
              referenceType: "PURCHASE_RETURN",
              referenceId: returnId,
              actorId: principal.actorId,
            });
          }

          const returnNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "PURCHASE_RETURN",
            locked.branchId,
          );

          const created = await this.purchaseRepo.createPurchaseReturnAndUpdateBalances({
            returnId,
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            purchaseId: locked.id,
            supplierId: locked.supplierId,
            supplierInvoiceId: cleanInvoiceId,
            returnNumber,
            reason: input.reason.trim(),
            returnedAt,
            totalReturnAmount: plan.totalReturnAmount,
            apCreditApplied: plan.apCreditApplied,
            refundDueAmount: plan.refundDueAmount,
            idempotencyKey,
            createdById: principal.actorId,
            nextPurchaseReturnedAmount: plan.nextPurchaseReturnedAmount,
            nextPurchaseCreditedAmount: plan.nextPurchaseCreditedAmount,
            nextPurchaseOutstandingAmount: plan.nextPurchaseOutstandingAmount,
            invoiceCreditUpdate: plan.invoiceCreditUpdate,
            items: plan.lines.map((line) => ({
              id: uuidv7(),
              purchaseItemId: line.purchaseItemId,
              productId: line.productId,
              unitId: line.unitId,
              quantity: line.quantity,
              conversionFactor: line.conversionFactor,
              baseQuantity: line.baseQuantity,
              nextReturnedQuantity: line.nextReturnedQuantity,
              unitCost: line.unitCost,
              baseUnitCost: line.baseUnitCost,
              taxRefundAmount: line.taxRefundAmount,
              lineTotal: line.lineTotal,
            })),
          });

          await this.accountingFacade?.postPurchaseReturnInCurrentTx({
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            returnId: created.id,
            returnNumber: created.returnNumber,
            entryDate: returnedAt,
            totalReturnAmount: created.totalReturnAmount,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "PURCHASE_RETURN_CREATED",
            entityType: "PURCHASE_RETURN",
            entityId: created.id,
            oldValues: {
              returnedAmount: locked.returnedAmount,
              creditedAmount: locked.creditedAmount,
              outstandingAmount: locked.outstandingAmount,
            },
            newValues: {
              returnNumber: created.returnNumber,
              purchaseId: created.purchaseId,
              totalReturnAmount: created.totalReturnAmount,
              apCreditApplied: created.apCreditApplied,
              refundDueAmount: created.refundDueAmount,
              nextOutstandingAmount: plan.nextPurchaseOutstandingAmount,
            },
            requestId: principal.requestId,
          });

          return serializePurchaseReturn(created);
        },
      });
    });
  }

  async listSupplierPayments(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly supplierId?: string;
      readonly paymentMethod?: SupplierPaymentMethodValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.purchaseRepo.listSupplierPayments({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        supplierId: query.supplierId,
        paymentMethod: query.paymentMethod,
        search: query.search,
      });
      return {
        data: result.items.map(serializeSupplierPayment),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getSupplierPayment(
    principal: StaffTenantContext,
    supplierPaymentId: string,
  ): Promise<SerializedSupplierPayment> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const payment = await this.purchaseRepo.findSupplierPaymentById(supplierPaymentId);
      if (!payment) {
        throw new NotFoundDomainError(
          `Supplier payment "${supplierPaymentId}" not found.`,
          "SUPPLIER_PAYMENT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, payment.branchId);
      return serializeSupplierPayment(payment);
    });
  }

  async recordSupplierPayment(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly supplierId: string;
      readonly paymentMethod: SupplierPaymentMethodValue;
      readonly totalAmount: string;
      readonly paidAt?: string;
      readonly referenceNo?: string | null;
      readonly notes?: string | null;
      readonly autoAllocate?: boolean;
      readonly allocations?: ReadonlyArray<{
        readonly supplierInvoiceId: string;
        readonly amount: string;
      }>;
    },
  ): Promise<IdempotentExecutionResult<SerializedSupplierPayment>> {
    assertBranchAccess(principal, input.branchId);
    const allocations = input.allocations ?? [];
    const autoAllocate = input.autoAllocate === true;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.purchaseRepo.assertActiveBranchExists(input.branchId);

      // Verify branch scope on explicit invoice allocations BEFORE entering idempotent cache
      const explicitInvoiceRefs =
        allocations.length > 0
          ? await this.purchaseRepo.findSupplierInvoiceBranchesByIds(
              allocations.map((a) => a.supplierInvoiceId),
            )
          : [];
      for (const row of explicitInvoiceRefs) {
        assertBranchAccess(principal, row.branchId);
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/supplier-payments",
        idempotencyKey,
        payload: {
          ...input,
          autoAllocate,
          allocations,
        },
        successStatusCode: 201,
        work: async () => {
          const calendar = await this.calendarPort.getTenantCalendar(principal.tenantId);
          const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            input.branchId,
            paidAt,
          );

          // Deterministic acyclic lock order: suppliers -> purchases (id ASC) -> supplier_invoices (id ASC) -> number_sequences
          await this.purchaseRepo.lockSupplierForPayment(principal.tenantId, input.supplierId);

          const autoAllocateRefs = autoAllocate
            ? await this.purchaseRepo.findOpenSupplierInvoiceRefsForAutoAllocation(
                principal.tenantId,
                input.supplierId,
                principal.allowedBranchIds,
              )
            : [];

          const referencedPurchaseIds = new Set<string>();
          for (const row of explicitInvoiceRefs) {
            referencedPurchaseIds.add(row.purchaseId);
          }
          for (const row of autoAllocateRefs) {
            referencedPurchaseIds.add(row.purchaseId);
          }

          const lockedPurchasesById = await this.purchaseRepo.lockPurchasesByIds(
            principal.tenantId,
            [...referencedPurchaseIds],
          );

          const lockedInvoicesById =
            allocations.length > 0
              ? await this.purchaseRepo.lockSupplierInvoicesByIds(
                  principal.tenantId,
                  allocations.map((a) => a.supplierInvoiceId),
                )
              : new Map();

          const candidateOpenInvoices =
            autoAllocate && autoAllocateRefs.length > 0
              ? sortSupplierInvoicesOldestFirst([
                  ...(
                    await this.purchaseRepo.lockSupplierInvoicesByIds(
                      principal.tenantId,
                      autoAllocateRefs.map((r) => r.id),
                    )
                  ).values(),
                ])
              : [];

          const plan = planMultiInvoiceSupplierPayment({
            amount: input.totalAmount,
            supplierId: input.supplierId,
            autoAllocate,
            allocations,
            lockedInvoicesById,
            candidateOpenInvoicesSorted: candidateOpenInvoices,
            lockedPurchasesById,
            currencyScale: calendar.currencyScale,
          });

          await this.settingsFacade?.assertPaymentMethodEnabledInCurrentTx(input.paymentMethod);

          const cashierSessionId =
            input.paymentMethod === "CASH"
              ? (
                  await this.cashFacade.resolveCashContextInCurrentTx(principal, input.branchId, {
                    mustBeInDrawer: false,
                    occurredAt: paidAt,
                  })
                ).cashierSessionId
              : null;

          const paymentNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "SUPPLIER_PAYMENT",
            input.branchId,
          );

          const created = await this.purchaseRepo.createSupplierPaymentWithAllocations({
            id: uuidv7(),
            tenantId: principal.tenantId,
            branchId: input.branchId,
            supplierId: input.supplierId,
            paymentNumber,
            paymentMethod: input.paymentMethod,
            cashierSessionId,
            totalAmount: plan.normalizedTotalAmount,
            paidAt,
            referenceNo: input.referenceNo?.trim() ? input.referenceNo.trim() : null,
            notes: input.notes?.trim() ? input.notes.trim() : null,
            idempotencyKey,
            createdById: principal.actorId,
            invoiceUpdates: plan.invoiceUpdates,
            purchaseUpdates: plan.purchaseUpdates,
          });

          if (cashierSessionId) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId,
              branchId: input.branchId,
              movementType: "SUPPLIER_PAYMENT",
              amount: created.totalAmount,
              sourceType: "SUPPLIER_PAYMENT",
              sourceId: created.id,
              occurredAt: paidAt,
              reason: input.notes?.trim() || null,
            });
          }

          await this.accountingFacade?.postSupplierPaymentInCurrentTx({
            tenantId: principal.tenantId,
            branchId: created.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            sourceType: "SUPPLIER_PAYMENT",
            sourceId: created.id,
            paymentRef: created.paymentNumber,
            paymentMethod: created.paymentMethod,
            amount: created.totalAmount,
            entryDate: paidAt,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "SUPPLIER_PAYMENT_RECORDED",
            entityType: "SUPPLIER_PAYMENT",
            entityId: created.id,
            newValues: {
              paymentNumber: created.paymentNumber,
              supplierId: created.supplierId,
              paymentMethod: created.paymentMethod,
              totalAmount: created.totalAmount,
              autoAllocate,
              allocations: created.allocations.map((alloc) => ({
                purchaseId: alloc.purchaseId,
                supplierInvoiceId: alloc.supplierInvoiceId,
                amount: alloc.amount,
              })),
            },
            requestId: principal.requestId,
          });

          return serializeSupplierPayment(created);
        },
      });
    });
  }

  async getReorderSuggestions(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly supplierId?: string;
      readonly search?: string;
      readonly includeCovered?: boolean;
    },
  ): Promise<PlannedReorderQueue> {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const [{ currencyScale }, candidates] = await Promise.all([
        this.calendarPort.getTenantCalendar(principal.tenantId),
        this.purchaseRepo.listReorderCandidates
          ? this.purchaseRepo.listReorderCandidates({
              ...branchScope,
              supplierId: query.supplierId,
              search: query.search,
            })
          : Promise.resolve([]),
      ]);

      return planReorderSuggestions(candidates, {
        currencyScale,
        includeCovered: query.includeCovered ?? false,
      });
    });
  }

  async createDraftPurchasesFromReorder(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly drafts: ReadonlyArray<{
        readonly branchId: string;
        readonly supplierId: string;
        readonly notes?: string | null;
        readonly items: ReadonlyArray<{
          readonly productId: string;
          readonly unitId?: string;
          readonly orderedQuantity: string;
          readonly unitCost: string;
        }>;
      }>;
    },
  ): Promise<
    IdempotentExecutionResult<{
      readonly createdCount: number;
      readonly createdPurchases: readonly SerializedPurchaseDetail[];
    }>
  > {
    if (input.drafts.length === 0) {
      throw new ValidationDomainError(
        "At least one reorder draft group must be provided.",
        "EMPTY_REORDER_DRAFTS",
      );
    }
    for (const draft of input.drafts) {
      assertBranchAccess(principal, draft.branchId);
    }

    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/purchases/reorder-suggestions/create-drafts",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          const [{ currencyScale }, threeWayMatchPolicy, makerCheckerConfig] = await Promise.all([
            this.calendarPort.getTenantCalendar(principal.tenantId),
            this.getThreeWayMatchConfigInCurrentTx(),
            this.getMakerCheckerConfigInCurrentTx(),
          ]);

          const createdPurchases: SerializedPurchaseDetail[] = [];
          const purchasedAt = new Date();

          for (const draft of input.drafts) {
            const refs = await this.purchaseRepo.resolveDraftReferences({
              branchId: draft.branchId,
              supplierId: draft.supplierId,
              lines: draft.items.map((item) => ({
                productId: item.productId,
                unitId: item.unitId,
              })),
            });

            const computed = calculatePurchaseDraft(
              draft.items.map((item, idx) => {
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
                };
              }),
              undefined,
              currencyScale,
            );

            const dueAt =
              refs.supplierPaymentTermsDays > 0
                ? new Date(
                    purchasedAt.getTime() + refs.supplierPaymentTermsDays * 24 * 60 * 60 * 1000,
                  )
                : null;

            const purchaseNumber = await this.numberSequencePort.nextSequenceNumber(
              principal.tenantId,
              "PURCHASE",
              draft.branchId,
            );

            // Reorder drafts always start as DRAFT awaiting review & approval
            const created = await this.purchaseRepo.createDraft({
              id: uuidv7(),
              tenantId: principal.tenantId,
              branchId: draft.branchId,
              supplierId: draft.supplierId,
              purchaseNumber,
              purchasedAt,
              dueAt,
              subtotal: computed.subtotal,
              discountAmount: computed.discountAmount,
              taxTotal: computed.taxTotal,
              totalAmount: computed.totalAmount,
              outstandingAmount: computed.outstandingAmount,
              notes: draft.notes?.trim() ? draft.notes.trim() : "Generated from Reorder Queue",
              approvedById: null,
              approvedAt: null,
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
              action: "PURCHASE_CREATED_FROM_REORDER",
              entityType: "PURCHASE",
              entityId: created.id,
              newValues: {
                purchaseNumber: created.purchaseNumber,
                branchId: created.branchId,
                supplierId: created.supplierId,
                itemCount: created.items.length,
                totalAmount: created.totalAmount,
                status: created.status,
              },
              requestId: principal.requestId,
            });

            createdPurchases.push(
              serializePurchaseDetail(created, {
                threeWayMatchPolicy,
                makerCheckerConfig,
                actorId: principal.actorId,
                currencyScale,
              }),
            );
          }

          return {
            createdCount: createdPurchases.length,
            createdPurchases,
          };
        },
      }),
    );
  }
}
