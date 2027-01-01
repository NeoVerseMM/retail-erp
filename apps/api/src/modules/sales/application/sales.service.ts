import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import {
  compareDecimal,
  formatBaseQuantity,
  roundMoney,
  sumMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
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
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  hasBranchPermission,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import { toBusinessDate } from "../../../common/domain/business-date.js";
import {
  ConflictDomainError,
  DomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import type { BatchSaleOutOversoldItem } from "../../inventory/application/inventory.facade.js";
import { DiscountOverrideFacade } from "../../invoices/application/discount-override.facade.js";
import { InvoicesFacade } from "../../invoices/application/invoices.facade.js";
import {
  type SerializedInvoiceDetail,
  serializeInvoiceDetail,
} from "../../invoices/application/invoices.service.js";
import type { SplitTenderInput } from "../../payments/application/payments.facade.js";
import type { SerializedPaymentRecord } from "../../payments/application/payments.service.js";
import type { DiscountTypeValue, InvoiceDiscountInput } from "../domain/sales-calculator.js";
import {
  SALE_REPOSITORY_PORT,
  type CompletedSaleByIdempotencyKeyRecord,
  type OfflineSyncConflictRecord,
  type OfflineSyncConflictStatusValue,
  type SaleChannelValue,
  type SaleItemRecord,
  type SaleReconciliationStatusValue,
  type SaleRecord,
  type SaleRepositoryPort,
  type SaleStatusValue,
} from "../domain/sale.repository.js";

const OFFLINE_SYNC_MAX_BATCH_SIZE = 50;
const OFFLINE_SYNC_MAX_FUTURE_SKEW_MS = 5 * 60 * 1000;
const OFFLINE_SYNC_MAX_PAST_AGE_MS = 90 * 24 * 60 * 60 * 1000;
const ONLINE_ONLY_PAYMENT_METHODS = new Set<string>(["CREDIT_NOTE", "LOYALTY"]);

export type OfflineSyncSaleOutcomeStatus =
  "SYNCED" | "SYNCED_OVERSOLD" | "ALREADY_SYNCED" | "REJECTED";

export interface OfflineSyncSaleItemInput {
  readonly idempotencyKey: string;
  readonly offlineReceiptNumber: string;
  readonly offlineSoldAt: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly notes?: string | null;
  readonly items: ReadonlyArray<{
    readonly productId: string;
    readonly unitId?: string;
    readonly quantity: string;
    readonly actualUnitPrice?: string;
    readonly discountType?: DiscountTypeValue | null;
    readonly discountValue?: string | null;
  }>;
  readonly invoiceDiscount?: InvoiceDiscountInput | null;
  readonly payments: readonly SplitTenderInput[];
}

interface StoredOfflineSyncSaleResult {
  readonly saleId: string;
  readonly saleNumber: string;
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly reconciliationStatus: SaleReconciliationStatusValue;
  readonly isLateOfflineSync: boolean;
  readonly oversoldItems: readonly BatchSaleOutOversoldItem[];
  readonly matchedExistingSale?: boolean;
}

interface CanonicalComparableSaleLine {
  readonly productId: string;
  readonly unitId: string;
  readonly quantity: string;
  readonly actualUnitPrice: string;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
}

function compareCanonicalSaleLines(
  a: CanonicalComparableSaleLine,
  b: CanonicalComparableSaleLine,
): number {
  const prodCmp = a.productId.localeCompare(b.productId);
  if (prodCmp !== 0) return prodCmp;
  const unitCmp = a.unitId.localeCompare(b.unitId);
  if (unitCmp !== 0) return unitCmp;
  const qtyCmp = compareDecimal(a.quantity, b.quantity);
  if (qtyCmp !== 0) return qtyCmp;
  const priceCmp = compareDecimal(a.actualUnitPrice, b.actualUnitPrice);
  if (priceCmp !== 0) return priceCmp;
  const typeCmp = (a.discountType ?? "").localeCompare(b.discountType ?? "");
  if (typeCmp !== 0) return typeCmp;
  if (a.discountValue === null && b.discountValue === null) return 0;
  if (a.discountValue === null) return -1;
  if (b.discountValue === null) return 1;
  return compareDecimal(a.discountValue, b.discountValue);
}

function matchesCommittedSalePayload(
  existing: CompletedSaleByIdempotencyKeyRecord,
  candidateLines: readonly CanonicalComparableSaleLine[],
  candidateDiscount: InvoiceDiscountInput | null | undefined,
): boolean {
  const candidateDiscountType = candidateDiscount?.discountType ?? null;
  if (existing.discountType !== candidateDiscountType) {
    return false;
  }
  if (candidateDiscountType !== null) {
    try {
      const candidateDiscountDec = toDecimal(candidateDiscount!.discountValue);
      if (
        !candidateDiscountDec.isFinite() ||
        existing.discountValue === null ||
        compareDecimal(existing.discountValue, candidateDiscountDec) !== 0
      ) {
        return false;
      }
    } catch {
      return false;
    }
  }

  if (existing.items.length !== candidateLines.length) {
    return false;
  }

  const sortedExisting = [...existing.items].sort(compareCanonicalSaleLines);
  const sortedCandidate = [...candidateLines].sort(compareCanonicalSaleLines);

  for (let i = 0; i < sortedExisting.length; i += 1) {
    const exp = sortedExisting[i]!;
    const got = sortedCandidate[i]!;
    if (
      exp.productId !== got.productId ||
      exp.unitId !== got.unitId ||
      compareDecimal(exp.quantity, got.quantity) !== 0 ||
      compareDecimal(exp.actualUnitPrice, got.actualUnitPrice) !== 0 ||
      exp.discountType !== got.discountType ||
      (exp.discountValue === null) !== (got.discountValue === null) ||
      (exp.discountValue !== null &&
        got.discountValue !== null &&
        compareDecimal(exp.discountValue, got.discountValue) !== 0)
    ) {
      return false;
    }
  }

  return true;
}

export interface OfflineSyncSaleOutcome {
  readonly status: OfflineSyncSaleOutcomeStatus;
  readonly idempotencyKey: string;
  readonly offlineReceiptNumber: string;
  readonly saleId?: string;
  readonly saleNumber?: string;
  readonly invoiceId?: string;
  readonly invoiceNumber?: string | null;
  readonly reconciliationStatus?: SaleReconciliationStatusValue;
  readonly isLateOfflineSync?: boolean;
  readonly oversoldItems: readonly BatchSaleOutOversoldItem[];
  readonly errorCode?: string;
  readonly errorMessage?: string;
}

export interface OfflineSyncBatchResult {
  readonly serverTime: string;
  readonly totalReceived: number;
  readonly syncedCount: number;
  readonly oversoldCount: number;
  readonly alreadySyncedCount: number;
  readonly rejectedCount: number;
  readonly results: readonly OfflineSyncSaleOutcome[];
}

export interface SerializedOfflineSyncConflict {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly saleId: string;
  readonly saleNumber: string;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly baseUnitCode: string;
  readonly offlineReceiptNumber: string;
  readonly conflictType: string;
  readonly status: OfflineSyncConflictStatusValue;
  readonly requestedBaseQty: string;
  readonly availableBeforeBaseQty: string;
  readonly balanceAfterBaseQty: string;
  readonly shortfallBaseQty: string;
  readonly resolvedAt: string | null;
  readonly resolvedById: string | null;
  readonly resolutionNote: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export function serializeOfflineSyncConflict(
  record: OfflineSyncConflictRecord,
): SerializedOfflineSyncConflict {
  return {
    ...record,
    resolvedAt: record.resolvedAt ? record.resolvedAt.toISOString() : null,
    createdAt: record.createdAt.toISOString(),
    updatedAt: record.updatedAt.toISOString(),
  };
}

export interface SerializedSaleRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly saleNumber: string;
  readonly channel: SaleChannelValue;
  readonly status: SaleStatusValue;
  readonly soldAt: string;
  readonly cashierId: string;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly discountReason: string | null;
  readonly notes: string | null;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  readonly offlineReceiptNumber?: string | null;
  readonly offlineSoldAt?: string | null;
  readonly isLateOfflineSync?: boolean;
  readonly reconciliationStatus?: SaleReconciliationStatusValue;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly items: readonly SaleItemRecord[];
}

export function serializeSale(sale: SaleRecord): SerializedSaleRecord {
  return {
    ...sale,
    soldAt: sale.soldAt.toISOString(),
    offlineReceiptNumber: sale.offlineReceiptNumber ?? null,
    offlineSoldAt: sale.offlineSoldAt ? sale.offlineSoldAt.toISOString() : null,
    isLateOfflineSync: sale.isLateOfflineSync ?? false,
    reconciliationStatus: sale.reconciliationStatus ?? "NONE",
    createdAt: sale.createdAt.toISOString(),
    updatedAt: sale.updatedAt.toISOString(),
    items: sale.items.map((item) => ({ ...item })),
  };
}

export interface CheckoutResultRecord {
  readonly sale: SerializedSaleRecord;
  readonly invoice: SerializedInvoiceDetail;
  readonly payments: readonly SerializedPaymentRecord[];
}

@Injectable()
export class SalesService {
  private readonly logger = new Logger(SalesService.name);

  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(SALE_REPOSITORY_PORT) private readonly saleRepo: SaleRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly invoicesFacade: InvoicesFacade,
    private readonly discountOverrideFacade: DiscountOverrideFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly cashFacade: CashManagementFacade,
    @Optional() @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort?: TenantCalendarPort,
  ) {}

  async calculatePreview(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
    },
  ) {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { context, computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(
        principal,
        input,
      );

      // Compute cumulative required base qty per product across cart lines for multi-unit accuracy
      const requiredByProduct = new Map<string, string>();
      for (const line of computed.lines) {
        const prev = requiredByProduct.get(line.productId) ?? "0.0000";
        requiredByProduct.set(
          line.productId,
          formatBaseQuantity(toDecimal(prev).plus(toDecimal(line.baseQuantity))),
        );
      }

      const lines = computed.lines.map((line, idx) => {
        const meta = context.lines[idx]!;
        const cumulativeRequired = requiredByProduct.get(line.productId) ?? line.baseQuantity;
        // POS sales strictly require positive on-hand stock covering the requested base quantity.
        const hasSufficientStock =
          compareDecimal(meta.availableBranchStock, "0") > 0 &&
          compareDecimal(meta.availableBranchStock, cumulativeRequired) >= 0;

        return {
          productId: line.productId,
          sku: meta.sku,
          unitId: line.unitId,
          unitCode: meta.unitCode,
          descriptionSnapshot: line.descriptionSnapshot,
          unitAllowsDecimal: meta.unitAllowsDecimal,
          quantity: line.quantity,
          conversionFactor: line.conversionFactor,
          baseQuantity: line.baseQuantity,
          catalogUnitPrice: line.catalogUnitPrice,
          actualUnitPrice: line.actualUnitPrice,
          discountType: line.discountType,
          discountValue: line.discountValue,
          itemDiscountAmount: line.itemDiscountAmount,
          allocatedInvoiceDiscountAmount: line.allocatedInvoiceDiscountAmount,
          discountAmount: line.discountAmount,
          taxRate: line.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
          availableBranchStock: meta.availableBranchStock,
          hasSufficientStock,
        };
      });

      return {
        branchId: context.branchId,
        customerId: context.customerId,
        customerIsWalkIn: context.customerIsWalkIn,
        customerCreditLimit: context.customerCreditLimit,
        customerCreditDays: context.customerCreditDays,
        customerOpenArBalance: context.customerOpenArBalance,
        requireManagerPinForOverride: context.requireManagerPinForOverride,
        allowNegativeStock: false,
        catalogSubtotal: computed.catalogSubtotal,
        subtotal: computed.subtotal,
        linePriceReductionTotal: computed.linePriceReductionTotal,
        lineDiscountTotal: computed.lineDiscountTotal,
        invoiceDiscountAmount: computed.invoiceDiscountAmount,
        discountTotal: computed.discountTotal,
        taxTotal: computed.taxTotal,
        grandTotal: computed.grandTotal,
        effectiveDiscountAmount: computed.effectiveDiscountAmount,
        effectiveDiscountPercent: computed.effectiveDiscountPercent,
        callerMaxDiscountPercent: computed.callerMaxDiscountPercent,
        requiresDiscountOverride: computed.requiresDiscountOverride,
        cartPayloadHash: computed.cartPayloadHash,
        lines,
      };
    });
  }

  async issueDiscountOverride(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly reason: string;
      readonly approverEmail?: string;
      readonly approverPassword?: string;
      readonly approverMembershipId?: string;
      readonly approverPin?: string;
    },
  ) {
    assertBranchAccess(principal, input.branchId);
    try {
      return await this.discountOverrideFacade.issueOverrideToken(principal, input);
    } catch (error) {
      await this.discountOverrideFacade.recordPinFailureAfterTxIfNeeded(error);
      throw error;
    }
  }

  async listSales(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly customerId?: string;
      readonly status?: SaleStatusValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.saleRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        customerId: query.customerId,
        status: query.status,
        search: query.search,
      });
      return {
        data: result.items.map(serializeSale),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getSale(principal: StaffTenantContext, saleId: string): Promise<SerializedSaleRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const sale = await this.saleRepo.findById(saleId);
      if (!sale) {
        throw new NotFoundDomainError(`Sale "${saleId}" not found.`, "SALE_NOT_FOUND");
      }
      assertBranchAccess(principal, sale.branchId);
      return serializeSale(sale);
    });
  }

  async createDraftSale(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly channel?: SaleChannelValue;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly notes?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
    },
  ): Promise<SerializedSaleRecord> {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(principal, {
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: null,
        items: input.items,
        invoiceDiscount: input.invoiceDiscount,
      });

      const saleNumber = await this.numberSequencePort.nextSequenceNumber(
        principal.tenantId,
        "SALE",
        input.branchId,
      );

      const created = await this.saleRepo.createSale({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        saleNumber,
        channel: input.channel ?? "POS",
        status: "DRAFT",
        soldAt: new Date(),
        cashierId: principal.actorId,
        discountType: computed.invoiceDiscountType,
        discountValue: computed.invoiceDiscountValue,
        discountReason: input.invoiceDiscount?.reason?.trim() || null,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        idempotencyKey: null,
        items: computed.lines.map((line) => ({
          id: uuidv7(),
          productId: line.productId,
          unitId: line.unitId,
          quantity: line.quantity,
          conversionFactor: line.conversionFactor,
          catalogUnitPrice: line.catalogUnitPrice,
          actualUnitPrice: line.actualUnitPrice,
          discountType: line.discountType,
          discountValue: line.discountValue,
          discountAmount: line.itemDiscountAmount,
          lineTotal: line.lineTotal,
        })),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SALE_DRAFT_CREATED",
        entityType: "SALE",
        entityId: created.id,
        newValues: {
          saleNumber: created.saleNumber,
          branchId: created.branchId,
          customerId: created.customerId,
        },
        requestId: principal.requestId,
      });

      return serializeSale(created);
    });
  }

  async updateDraftSale(
    principal: StaffTenantContext,
    saleId: string,
    input: {
      readonly customerId?: string;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly notes?: string | null;
      readonly items?: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
    },
  ): Promise<SerializedSaleRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.saleRepo.lockSaleForUpdate(principal.tenantId, saleId);
      if (!existing) {
        throw new NotFoundDomainError(`Sale "${saleId}" not found.`, "SALE_NOT_FOUND");
      }
      assertBranchAccess(principal, existing.branchId);
      if (existing.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Cannot modify a sale with status "${existing.status}".`,
          "SALE_NOT_DRAFT",
        );
      }

      const nextCustomerId = input.customerId ?? existing.customerId;
      const nextItems =
        input.items ??
        existing.items.map((item) => ({
          productId: item.productId,
          unitId: item.unitId,
          quantity: item.quantity,
          actualUnitPrice: item.actualUnitPrice,
          discountType: item.discountType,
          discountValue: item.discountValue,
        }));
      const nextDiscount =
        input.invoiceDiscount !== undefined
          ? input.invoiceDiscount
          : existing.discountType && existing.discountValue
            ? {
                discountType: existing.discountType,
                discountValue: existing.discountValue,
                reason: existing.discountReason,
              }
            : null;

      const { computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(principal, {
        branchId: existing.branchId,
        customerId: nextCustomerId,
        saleId: existing.id,
        items: nextItems,
        invoiceDiscount: nextDiscount,
      });

      const updated = await this.saleRepo.replaceAndOptionallyCompleteSale({
        tenantId: principal.tenantId,
        saleId: existing.id,
        customerId: nextCustomerId,
        status: "DRAFT",
        discountType: computed.invoiceDiscountType,
        discountValue: computed.invoiceDiscountValue,
        discountReason: nextDiscount?.reason?.trim() || null,
        notes:
          input.notes !== undefined
            ? input.notes?.trim()
              ? input.notes.trim()
              : null
            : existing.notes,
        items: computed.lines.map((line) => ({
          id: uuidv7(),
          productId: line.productId,
          unitId: line.unitId,
          quantity: line.quantity,
          conversionFactor: line.conversionFactor,
          catalogUnitPrice: line.catalogUnitPrice,
          actualUnitPrice: line.actualUnitPrice,
          discountType: line.discountType,
          discountValue: line.discountValue,
          discountAmount: line.itemDiscountAmount,
          lineTotal: line.lineTotal,
        })),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SALE_DRAFT_UPDATED",
        entityType: "SALE",
        entityId: updated.id,
        newValues: { customerId: updated.customerId, itemCount: updated.items.length },
        requestId: principal.requestId,
      });

      return serializeSale(updated);
    });
  }

  async voidDraftSale(
    principal: StaffTenantContext,
    saleId: string,
  ): Promise<SerializedSaleRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.saleRepo.lockSaleForUpdate(principal.tenantId, saleId);
      if (!existing) {
        throw new NotFoundDomainError(`Sale "${saleId}" not found.`, "SALE_NOT_FOUND");
      }
      assertBranchAccess(principal, existing.branchId);
      if (existing.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Cannot discard a sale with status "${existing.status}". Use invoice void or sales returns for completed sales.`,
          "SALE_NOT_DRAFT",
        );
      }

      const voided = await this.saleRepo.markDraftSaleVoided(existing.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SALE_DRAFT_VOIDED",
        entityType: "SALE",
        entityId: voided.id,
        oldValues: { status: existing.status },
        newValues: { status: voided.status },
        requestId: principal.requestId,
      });

      return serializeSale(voided);
    });
  }

  async checkout(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly saleId?: string | null;
      readonly channel?: SaleChannelValue;
      readonly dueAt?: string | null;
      readonly notes?: string | null;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly discountOverrideToken?: string;
      readonly creditLimitApprovalToken?: string | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
      readonly payments?: readonly SplitTenderInput[];
    },
  ): Promise<IdempotentExecutionResult<CheckoutResultRecord>> {
    assertBranchAccess(principal, input.branchId);

    const tenders = input.payments ?? [];
    if (tenders.length > 0 && !hasBranchPermission(principal, input.branchId, "payments.write")) {
      throw new ForbiddenDomainError(
        "payments.write permission is required to collect payments during checkout.",
        "MISSING_PERMISSION",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      if (input.saleId) {
        const saleBranchId = await this.saleRepo.findBranchIdById(input.saleId);
        if (!saleBranchId) {
          throw new NotFoundDomainError(`Sale "${input.saleId}" not found.`, "SALE_NOT_FOUND");
        }
        assertBranchAccess(principal, saleBranchId);
        if (saleBranchId !== input.branchId) {
          throw new ValidationDomainError(
            "Checkout branchId must match the parked draft sale branch.",
            "CHECKOUT_BRANCH_MISMATCH",
          );
        }
      }

      const { creditLimitApprovalToken, ...idempotencyBase } = input;
      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/sales/checkout",
        idempotencyKey,
        payload: {
          ...idempotencyBase,
          saleId: input.saleId ?? null,
          payments: tenders,
          hasCreditLimitApproval: Boolean(creditLimitApprovalToken?.trim()),
        },
        successStatusCode: 201,
        work: async () => {
          const now = new Date();
          const effectiveChannel: SaleChannelValue = input.channel ?? "POS";
          const isPosChannel = effectiveChannel === "POS";

          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            input.branchId,
            now,
          );
          const { cashierSessionId } = await this.cashFacade.resolveCashContextInCurrentTx(
            principal,
            input.branchId,
            {
              mustBeInDrawer: isPosChannel,
              occurredAt: now,
              requireCurrentBusinessDate: isPosChannel,
              ...(isPosChannel
                ? {
                    requiredMessage:
                      "Cash drawer is closed. Please open a cash drawer session for today before completing POS sales.",
                  }
                : {}),
            },
          );
          const precomputedCart = await this.invoicesFacade.calculateCartPreviewInCurrentTx(
            principal,
            {
              branchId: input.branchId,
              customerId: input.customerId,
              saleId: input.saleId ?? null,
              items: input.items,
              invoiceDiscount: input.invoiceDiscount,
            },
          );
          const { computed } = precomputedCart;

          const saleItemsPayload = computed.lines.map((line) => ({
            id: uuidv7(),
            productId: line.productId,
            unitId: line.unitId,
            quantity: line.quantity,
            conversionFactor: line.conversionFactor,
            catalogUnitPrice: line.catalogUnitPrice,
            actualUnitPrice: line.actualUnitPrice,
            discountType: line.discountType,
            discountValue: line.discountValue,
            discountAmount: line.itemDiscountAmount,
            lineTotal: line.lineTotal,
          }));

          let completedSale: SaleRecord;
          if (input.saleId) {
            const lockedSale = await this.saleRepo.lockSaleForUpdate(
              principal.tenantId,
              input.saleId,
            );
            if (!lockedSale) {
              throw new NotFoundDomainError(`Sale "${input.saleId}" not found.`, "SALE_NOT_FOUND");
            }
            if (lockedSale.status !== "DRAFT") {
              throw new ConflictDomainError(
                `Parked sale "${lockedSale.id}" has already been completed or voided.`,
                "SALE_NOT_DRAFT",
              );
            }
            completedSale = await this.saleRepo.replaceAndOptionallyCompleteSale({
              tenantId: principal.tenantId,
              saleId: lockedSale.id,
              customerId: input.customerId,
              channel: input.channel ?? "POS",
              status: "COMPLETED",
              soldAt: now,
              cashierSessionId,
              discountType: computed.invoiceDiscountType,
              discountValue: computed.invoiceDiscountValue,
              discountReason: input.invoiceDiscount?.reason?.trim() || null,
              notes: input.notes?.trim() ? input.notes.trim() : null,
              idempotencyKey,
              items: saleItemsPayload,
            });
          } else {
            const saleNumber = await this.numberSequencePort.nextSequenceNumber(
              principal.tenantId,
              "SALE",
              input.branchId,
            );
            completedSale = await this.saleRepo.createSale({
              id: uuidv7(),
              tenantId: principal.tenantId,
              branchId: input.branchId,
              customerId: input.customerId,
              saleNumber,
              channel: input.channel ?? "POS",
              status: "COMPLETED",
              soldAt: now,
              cashierId: principal.actorId,
              cashierSessionId,
              discountType: computed.invoiceDiscountType,
              discountValue: computed.invoiceDiscountValue,
              discountReason: input.invoiceDiscount?.reason?.trim() || null,
              notes: input.notes?.trim() ? input.notes.trim() : null,
              idempotencyKey,
              items: saleItemsPayload,
            });
          }

          const { invoice, payments } =
            await this.invoicesFacade.createAndFinalizeFromCheckoutInCurrentTx({
              principal,
              branchId: input.branchId,
              customerId: input.customerId,
              saleId: completedSale.id,
              overrideSaleId: input.saleId ?? null,
              dueAt: input.dueAt ? new Date(input.dueAt) : null,
              notes: input.notes?.trim() ? input.notes.trim() : null,
              items: input.items,
              invoiceDiscount: input.invoiceDiscount,
              discountOverrideToken: input.discountOverrideToken,
              creditLimitApprovalToken: input.creditLimitApprovalToken,
              cashierSessionId,
              precomputedCart,
              ...(isPosChannel ? { allowNegativeStock: false } : {}),
              payments: tenders,
            });

          const reloadedSale: SaleRecord = {
            ...completedSale,
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
          };

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "SALE_CHECKOUT_COMPLETED",
            entityType: "SALE",
            entityId: reloadedSale.id,
            newValues: {
              saleNumber: reloadedSale.saleNumber,
              invoiceId: invoice.id,
              invoiceNumber: invoice.invoiceNumber,
              grandTotal: invoice.grandTotal,
              paidTotal: invoice.paidTotal,
              outstandingAmount: invoice.outstandingAmount,
              paymentCount: payments.length,
            },
            requestId: principal.requestId,
          });

          return {
            sale: serializeSale(reloadedSale),
            invoice: serializeInvoiceDetail(invoice),
            payments,
          };
        },
      });
    });
  }

  /**
   * Reconciles a batch of 1..50 offline POS counter sales in chronological `offlineSoldAt ASC`
   * order. Each sale executes in its own isolated idempotent `UnitOfWork` transaction so a
   * rejected item never rolls back valid sibling sales. Controlled negative stock
   * (`allowNegativeStock: true`) is strictly scoped to this endpoint and recorded in
   * `business.offline_sync_conflicts` alongside immutable audit logs (ADR-0028).
   */
  async syncOfflineSalesBatch(
    principal: StaffTenantContext,
    input: { readonly sales: readonly OfflineSyncSaleItemInput[] },
  ): Promise<OfflineSyncBatchResult> {
    const serverTime = new Date();
    if (input.sales.length === 0 || input.sales.length > OFFLINE_SYNC_MAX_BATCH_SIZE) {
      throw new ValidationDomainError(
        `Offline sync batch must contain between 1 and ${OFFLINE_SYNC_MAX_BATCH_SIZE} sales.`,
        "INVALID_OFFLINE_SYNC_BATCH_SIZE",
      );
    }

    const indexedSales = input.sales.map((item, originalIndex) => ({
      item,
      originalIndex,
      parsedTime: Date.parse(item.offlineSoldAt),
    }));
    indexedSales.sort((a, b) => {
      const aValid = !Number.isNaN(a.parsedTime);
      const bValid = !Number.isNaN(b.parsedTime);
      if (aValid && bValid && a.parsedTime !== b.parsedTime) {
        return a.parsedTime - b.parsedTime;
      }
      return a.originalIndex - b.originalIndex;
    });

    const results: OfflineSyncSaleOutcome[] = [];
    let syncedCount = 0;
    let oversoldCount = 0;
    let alreadySyncedCount = 0;
    let rejectedCount = 0;

    for (const { item } of indexedSales) {
      const idempotencyKey = item.idempotencyKey.trim();
      const offlineReceiptNumber = item.offlineReceiptNumber.trim();

      try {
        if (idempotencyKey.length < 8 || idempotencyKey.length > 128) {
          throw new ValidationDomainError(
            "idempotencyKey must be between 8 and 128 characters.",
            "INVALID_IDEMPOTENCY_KEY",
          );
        }
        if (offlineReceiptNumber.length < 1 || offlineReceiptNumber.length > 64) {
          throw new ValidationDomainError(
            "offlineReceiptNumber must be between 1 and 64 characters.",
            "INVALID_OFFLINE_RECEIPT_NUMBER",
          );
        }

        const nowForValidation = new Date();
        const offlineSoldAt = new Date(item.offlineSoldAt);
        if (
          Number.isNaN(offlineSoldAt.getTime()) ||
          offlineSoldAt.getTime() > nowForValidation.getTime() + OFFLINE_SYNC_MAX_FUTURE_SKEW_MS ||
          offlineSoldAt.getTime() < nowForValidation.getTime() - OFFLINE_SYNC_MAX_PAST_AGE_MS
        ) {
          throw new ValidationDomainError(
            "offlineSoldAt must be a valid timestamp within the past 90 days and no more than 5 minutes in the future.",
            "INVALID_OFFLINE_TIMESTAMP",
          );
        }

        if (!item.payments || item.payments.length === 0) {
          throw new ValidationDomainError(
            "Offline POS sales must be paid in full; credit or unpaid sales are online-only.",
            "OFFLINE_CREDIT_SALE_NOT_ALLOWED",
          );
        }

        const normalizedTenderAmounts: string[] = [];
        for (const tender of item.payments) {
          if (ONLINE_ONLY_PAYMENT_METHODS.has(tender.paymentMethod)) {
            throw new ValidationDomainError(
              `Payment method "${tender.paymentMethod}" is online-only and cannot be synced offline.`,
              "OFFLINE_PAYMENT_METHOD_NOT_ALLOWED",
            );
          }
          let parsedAmount: ReturnType<typeof toDecimal>;
          try {
            parsedAmount = toDecimal(tender.amount);
          } catch {
            throw new ValidationDomainError(
              "Payment tender amount must be a positive decimal with up to 2 fractional digits.",
              "INVALID_PAYMENT_AMOUNT",
            );
          }
          if (!parsedAmount.isFinite() || parsedAmount.lte(0)) {
            throw new ValidationDomainError(
              "Payment tender amount must be a positive decimal with up to 2 fractional digits.",
              "INVALID_PAYMENT_AMOUNT",
            );
          }
          const roundedAmount = toDecimal(roundMoney(parsedAmount, 2));
          if (!parsedAmount.equals(roundedAmount)) {
            throw new ValidationDomainError(
              "Payment tender amount must be a positive decimal with up to 2 fractional digits.",
              "INVALID_PAYMENT_AMOUNT",
            );
          }
          normalizedTenderAmounts.push(roundedAmount.toFixed(2));
        }
        const totalTenderAmount = sumMoney(normalizedTenderAmounts, 2);

        assertBranchAccess(principal, item.branchId);
        if (!hasBranchPermission(principal, item.branchId, "payments.write")) {
          throw new ForbiddenDomainError(
            "payments.write permission is required to sync offline POS sales with payments.",
            "MISSING_PERMISSION",
          );
        }

        const execution = await this.unitOfWork.runInTenantTransaction(principal, () =>
          this.idempotencyPort.executeIdempotent<StoredOfflineSyncSaleResult>({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            endpoint: "POST /api/v1/sales/offline-sync",
            idempotencyKey,
            payload: {
              offlineReceiptNumber,
              offlineSoldAt: offlineSoldAt.toISOString(),
              branchId: item.branchId,
              customerId: item.customerId,
              notes: item.notes?.trim() ? item.notes.trim() : null,
              items: item.items,
              invoiceDiscount: item.invoiceDiscount ?? null,
              payments: item.payments,
            },
            successStatusCode: 200,
            work: async () => {
              const existingSale = this.saleRepo.findCompletedByIdempotencyKey
                ? await this.saleRepo.findCompletedByIdempotencyKey(
                    principal.tenantId,
                    idempotencyKey,
                  )
                : null;

              if (existingSale) {
                if (
                  existingSale.cashierId !== principal.actorId ||
                  existingSale.branchId !== item.branchId ||
                  existingSale.customerId !== item.customerId ||
                  existingSale.invoiceId === null
                ) {
                  throw new ConflictDomainError(
                    "Idempotency key was already used for a different checkout.",
                    "IDEMPOTENCY_CONFLICT",
                  );
                }

                let candidateLines: CanonicalComparableSaleLine[];
                const allLinesExplicit = item.items.every(
                  (line) =>
                    typeof line.unitId === "string" &&
                    line.unitId.length > 0 &&
                    line.actualUnitPrice !== undefined,
                );
                if (allLinesExplicit) {
                  try {
                    candidateLines = item.items.map((line) => {
                      const qtyDec = toDecimal(line.quantity);
                      const priceDec = toDecimal(line.actualUnitPrice!);
                      if (!qtyDec.isFinite() || !priceDec.isFinite()) {
                        throw new Error("non-finite");
                      }
                      const rawDiscVal =
                        line.discountValue !== undefined && line.discountValue !== null
                          ? String(line.discountValue).trim()
                          : "";
                      let normalizedDiscountType: DiscountTypeValue | null = null;
                      let normalizedDiscountValue: string | null = null;
                      if (line.discountType && rawDiscVal.length > 0) {
                        const discDec = toDecimal(rawDiscVal);
                        if (!discDec.isFinite() || discDec.isNegative()) {
                          throw new Error("invalid-discount");
                        }
                        if (discDec.gt(0)) {
                          normalizedDiscountType = line.discountType;
                          normalizedDiscountValue = roundMoney(discDec, 2);
                        }
                      } else if (line.discountType || rawDiscVal.length > 0) {
                        throw new Error("unpaired-discount");
                      }
                      return {
                        productId: line.productId,
                        unitId: line.unitId!,
                        quantity: qtyDec.toFixed(4),
                        actualUnitPrice: roundMoney(priceDec, 2),
                        discountType: normalizedDiscountType,
                        discountValue: normalizedDiscountValue,
                      };
                    });
                  } catch {
                    throw new ConflictDomainError(
                      "Idempotency key was already used for a different checkout.",
                      "IDEMPOTENCY_CONFLICT",
                    );
                  }
                } else {
                  const preview = await this.invoicesFacade.calculateCartPreviewInCurrentTx(
                    principal,
                    {
                      branchId: item.branchId,
                      customerId: item.customerId,
                      saleId: null,
                      items: item.items,
                      invoiceDiscount: item.invoiceDiscount,
                    },
                  );
                  candidateLines = preview.computed.lines.map((line) => ({
                    productId: line.productId,
                    unitId: line.unitId,
                    quantity: line.quantity,
                    actualUnitPrice: line.actualUnitPrice,
                    discountType: line.discountType,
                    discountValue: line.discountValue,
                  }));
                }

                if (
                  !matchesCommittedSalePayload(existingSale, candidateLines, item.invoiceDiscount)
                ) {
                  throw new ConflictDomainError(
                    "Idempotency key was already used for a different checkout.",
                    "IDEMPOTENCY_CONFLICT",
                  );
                }

                return {
                  saleId: existingSale.id,
                  saleNumber: existingSale.saleNumber,
                  invoiceId: existingSale.invoiceId,
                  invoiceNumber: existingSale.invoiceNumber,
                  reconciliationStatus: existingSale.reconciliationStatus,
                  isLateOfflineSync: existingSale.isLateOfflineSync,
                  oversoldItems: existingSale.oversoldItems.map((entry) => ({ ...entry })),
                  matchedExistingSale: true,
                };
              }

              const syncNow = new Date();

              await this.cashFacade.assertBusinessDateOpenInCurrentTx(
                principal.tenantId,
                item.branchId,
                syncNow,
              );
              const cashContext = await this.cashFacade.resolveCashContextInCurrentTx(
                principal,
                item.branchId,
                {
                  mustBeInDrawer: true,
                  occurredAt: syncNow,
                  requireCurrentBusinessDate: true,
                  requiredMessage:
                    "Cash drawer is closed. Please open a cash drawer session for today before syncing offline POS sales.",
                },
              );
              const { cashierSessionId } = cashContext;

              const precomputedCart = await this.invoicesFacade.calculateCartPreviewInCurrentTx(
                principal,
                {
                  branchId: item.branchId,
                  customerId: item.customerId,
                  saleId: null,
                  items: item.items,
                  invoiceDiscount: item.invoiceDiscount,
                },
              );
              const { computed } = precomputedCart;

              if (computed.requiresDiscountOverride) {
                throw new ForbiddenDomainError(
                  `Effective discount (${computed.effectiveDiscountPercent}%) exceeds your role limit (${computed.callerMaxDiscountPercent}%). Manager discount overrides require an online session.`,
                  "OFFLINE_DISCOUNT_OVERRIDE_REQUIRED",
                );
              }

              if (compareDecimal(totalTenderAmount, computed.grandTotal) < 0) {
                throw new ValidationDomainError(
                  `Offline POS sales must be paid in full (tendered ${totalTenderAmount}, grand total ${computed.grandTotal}). Credit sales are online-only.`,
                  "OFFLINE_CREDIT_SALE_NOT_ALLOWED",
                );
              }

              const calendar = this.calendarPort
                ? await this.calendarPort.getTenantCalendar(principal.tenantId)
                : { timezone: "Asia/Yangon" };
              const offlineBusinessDate = toBusinessDate(offlineSoldAt, calendar.timezone);
              const settlementBusinessDate = toBusinessDate(syncNow, calendar.timezone);
              const isLateOfflineSync =
                offlineBusinessDate !== settlementBusinessDate ||
                (cashContext.openedAt != null &&
                  offlineSoldAt.getTime() < cashContext.openedAt.getTime());

              const saleNumber = await this.numberSequencePort.nextSequenceNumber(
                principal.tenantId,
                "SALE",
                item.branchId,
              );
              const trimmedNotes = item.notes?.trim() ? item.notes.trim() : null;

              const completedSale = await this.saleRepo.createSale({
                id: uuidv7(),
                tenantId: principal.tenantId,
                branchId: item.branchId,
                customerId: item.customerId,
                saleNumber,
                channel: "POS",
                status: "COMPLETED",
                soldAt: offlineSoldAt,
                cashierId: principal.actorId,
                cashierSessionId,
                discountType: computed.invoiceDiscountType,
                discountValue: computed.invoiceDiscountValue,
                discountReason: item.invoiceDiscount?.reason?.trim() || null,
                notes: trimmedNotes,
                idempotencyKey,
                offlineReceiptNumber,
                offlineSoldAt,
                isLateOfflineSync,
                reconciliationStatus: "NONE",
                items: computed.lines.map((line) => ({
                  id: uuidv7(),
                  productId: line.productId,
                  unitId: line.unitId,
                  quantity: line.quantity,
                  conversionFactor: line.conversionFactor,
                  catalogUnitPrice: line.catalogUnitPrice,
                  actualUnitPrice: line.actualUnitPrice,
                  discountType: line.discountType,
                  discountValue: line.discountValue,
                  discountAmount: line.itemDiscountAmount,
                  lineTotal: line.lineTotal,
                })),
              });

              const { invoice, oversoldItems } =
                await this.invoicesFacade.createAndFinalizeFromCheckoutInCurrentTx({
                  principal,
                  branchId: item.branchId,
                  customerId: item.customerId,
                  saleId: completedSale.id,
                  overrideSaleId: null,
                  dueAt: null,
                  notes: trimmedNotes,
                  items: item.items,
                  invoiceDiscount: item.invoiceDiscount,
                  cashierSessionId,
                  precomputedCart,
                  allowNegativeStock: true,
                  issuedAt: offlineSoldAt,
                  payments: item.payments,
                });

              const reconciliationStatus: SaleReconciliationStatusValue =
                oversoldItems.length > 0 ? "OVERSOLD_OFFLINE" : "NONE";

              if (oversoldItems.length > 0) {
                await this.saleRepo.updateSaleReconciliationStatus(
                  completedSale.id,
                  "OVERSOLD_OFFLINE",
                );
                await this.saleRepo.createOfflineSyncConflicts(
                  oversoldItems.map((oversold) => ({
                    id: uuidv7(),
                    tenantId: principal.tenantId,
                    branchId: item.branchId,
                    saleId: completedSale.id,
                    invoiceId: invoice.id,
                    productId: oversold.productId,
                    offlineReceiptNumber,
                    conflictType: "OVERSOLD_OFFLINE",
                    requestedBaseQty: oversold.requestedBaseQty,
                    availableBeforeBaseQty: oversold.availableBeforeBaseQty,
                    balanceAfterBaseQty: oversold.balanceAfterBaseQty,
                    shortfallBaseQty: oversold.shortfallBaseQty,
                  })),
                );
              }

              await this.auditLogsFacade.recordInCurrentTx({
                tenantId: principal.tenantId,
                actorId: principal.actorId,
                actorType: "STAFF",
                action: "OFFLINE_SALE_SYNCED",
                entityType: "SALE",
                entityId: completedSale.id,
                newValues: {
                  saleNumber: completedSale.saleNumber,
                  invoiceId: invoice.id,
                  invoiceNumber: invoice.invoiceNumber,
                  branchId: item.branchId,
                  cashierSessionId,
                  sessionOpenedAt: cashContext.openedAt?.toISOString() ?? null,
                  offlineReceiptNumber,
                  offlineSoldAt: offlineSoldAt.toISOString(),
                  syncedAt: syncNow.toISOString(),
                  offlineBusinessDate,
                  settlementBusinessDate,
                  isLateOfflineSync,
                  ...(isLateOfflineSync ? { auditTag: "LATE_OFFLINE_SYNC" } : {}),
                  tags: [
                    ...(isLateOfflineSync ? ["LATE_OFFLINE_SYNC"] : []),
                    ...(oversoldItems.length > 0 ? ["OVERSOLD_OFFLINE"] : []),
                  ],
                  reconciliationStatus,
                  oversoldCount: oversoldItems.length,
                  grandTotal: invoice.grandTotal,
                  paidTotal: invoice.paidTotal,
                },
                requestId: principal.requestId,
              });

              return {
                saleId: completedSale.id,
                saleNumber: completedSale.saleNumber,
                invoiceId: invoice.id,
                invoiceNumber: invoice.invoiceNumber,
                reconciliationStatus,
                isLateOfflineSync,
                oversoldItems: oversoldItems.map((entry) => ({ ...entry })),
              };
            },
          }),
        );

        const stored = execution.data;
        let outcomeStatus: OfflineSyncSaleOutcomeStatus;
        if (execution.replayed || stored.matchedExistingSale) {
          outcomeStatus = "ALREADY_SYNCED";
          alreadySyncedCount += 1;
        } else if (stored.oversoldItems.length > 0) {
          outcomeStatus = "SYNCED_OVERSOLD";
          oversoldCount += 1;
        } else {
          outcomeStatus = "SYNCED";
          syncedCount += 1;
        }

        results.push({
          status: outcomeStatus,
          idempotencyKey,
          offlineReceiptNumber,
          saleId: stored.saleId,
          saleNumber: stored.saleNumber,
          invoiceId: stored.invoiceId,
          invoiceNumber: stored.invoiceNumber,
          reconciliationStatus: stored.reconciliationStatus,
          isLateOfflineSync: stored.isLateOfflineSync,
          oversoldItems: stored.oversoldItems.map((entry) => ({ ...entry })),
        });
      } catch (error) {
        rejectedCount += 1;
        const isDomain = error instanceof DomainError;
        if (!isDomain) {
          const errorName = error instanceof Error ? error.name : typeof error;
          const safeErrorCode =
            typeof error === "object" &&
            error !== null &&
            "code" in error &&
            typeof (error as { code?: unknown }).code === "string"
              ? (error as { code: string }).code
              : undefined;
          this.logger.error(
            JSON.stringify({
              event: "offline_sync_item_unexpected_error",
              requestId: principal.requestId,
              errorName,
              ...(safeErrorCode ? { errorCode: safeErrorCode } : {}),
            }),
          );
        }
        results.push({
          status: "REJECTED",
          idempotencyKey,
          offlineReceiptNumber,
          oversoldItems: [],
          errorCode: isDomain ? error.code : "OFFLINE_SYNC_INTERNAL_ERROR",
          errorMessage: isDomain
            ? error.message
            : "An unexpected error occurred while reconciling this offline sale.",
        });
      }
    }

    return {
      serverTime: serverTime.toISOString(),
      totalReceived: input.sales.length,
      syncedCount,
      oversoldCount,
      alreadySyncedCount,
      rejectedCount,
      results,
    };
  }

  async listOfflineSyncConflicts(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly status?: OfflineSyncConflictStatusValue;
      readonly saleId?: string;
      readonly productId?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.saleRepo.listOfflineSyncConflicts({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        status: query.status,
        saleId: query.saleId,
        productId: query.productId,
      });
      return {
        data: result.items.map(serializeOfflineSyncConflict),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async resolveOfflineSyncConflict(
    principal: StaffTenantContext,
    conflictId: string,
    input: { readonly resolutionNote: string },
  ): Promise<SerializedOfflineSyncConflict> {
    const trimmedNote = input.resolutionNote.trim();
    if (trimmedNote.length < 3) {
      throw new ValidationDomainError(
        "resolutionNote must be at least 3 characters.",
        "INVALID_RESOLUTION_NOTE",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.saleRepo.lockOfflineSyncConflictForUpdate(
        principal.tenantId,
        conflictId,
      );
      if (!existing) {
        throw new NotFoundDomainError(
          `Offline sync conflict "${conflictId}" not found.`,
          "OFFLINE_SYNC_CONFLICT_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, existing.branchId);

      if (existing.status !== "OPEN") {
        throw new ConflictDomainError(
          `Offline sync conflict "${existing.id}" is already ${existing.status}.`,
          "OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED",
        );
      }

      const resolvedAt = new Date();
      const updated = await this.saleRepo.resolveOfflineSyncConflict({
        id: existing.id,
        resolvedById: principal.actorId,
        resolvedAt,
        resolutionNote: trimmedNote,
      });

      const remainingOpenCount = await this.saleRepo.countOpenOfflineSyncConflictsForSale(
        principal.tenantId,
        existing.saleId,
      );
      if (remainingOpenCount === 0) {
        await this.saleRepo.updateSaleReconciliationStatus(existing.saleId, "RESOLVED");
      }

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "OFFLINE_SYNC_CONFLICT_RESOLVED",
        entityType: "OFFLINE_SYNC_CONFLICT",
        entityId: updated.id,
        oldValues: { status: existing.status },
        newValues: {
          status: updated.status,
          saleId: updated.saleId,
          productId: updated.productId,
          resolutionNote: updated.resolutionNote,
          saleReconciliationResolved: remainingOpenCount === 0,
        },
        requestId: principal.requestId,
      });

      return serializeOfflineSyncConflict(updated);
    });
  }
}
