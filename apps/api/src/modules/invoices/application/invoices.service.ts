import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  addMoney,
  compareDecimal,
  formatBaseQuantity,
  roundMoney,
  subtractMoney,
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
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { parseStatementDateBounds } from "../../suppliers/domain/supplier-statement.calculator.js";
import { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import { InventoryFacade } from "../../inventory/application/inventory.facade.js";
import { LoyaltyFacade } from "../../loyalty/application/loyalty.facade.js";
import type { CustomerPaymentMethodValue } from "../../payments/domain/payment-allocator.js";
import {
  PaymentsFacade,
  type SplitTenderInput,
} from "../../payments/application/payments.facade.js";
import type {
  InvoiceDiscountInput,
  DiscountTypeValue,
} from "../../sales/domain/sales-calculator.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  INVOICE_REPOSITORY_PORT,
  type InvoiceDetailRecord,
  type InvoiceItemRecord,
  type InvoiceRepositoryPort,
  type InvoiceSourceTypeValue,
  type InvoiceStatusValue,
  type InvoiceSummaryRecord,
  type SalesReturnItemRecord,
  type SalesReturnRecord,
} from "../domain/invoice.repository.js";
import {
  calculateSalesReturn,
  computeSalesReturnItemsHash,
  type ReturnSettlementTypeValue,
} from "../domain/sales-return-calculator.js";
import { DiscountOverrideFacade } from "./discount-override.facade.js";
import { InvoicesFacade } from "./invoices.facade.js";

export interface SerializedInvoiceSummary {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly saleId: string | null;
  readonly invoiceNumber: string | null;
  readonly originalInvoiceNumber: string | null;
  readonly sourceType: InvoiceSourceTypeValue;
  readonly status: InvoiceStatusValue;
  readonly issuedAt: string;
  readonly dueAt: string | null;
  readonly finalizedAt: string | null;
  readonly voidedAt: string | null;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
  readonly createdById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedInvoiceDetail extends SerializedInvoiceSummary {
  readonly cashierName: string | null;
  readonly voidedById: string | null;
  readonly voidedByName: string | null;
  readonly voidReason: string | null;
  readonly notes: string | null;
  readonly version: number;
  readonly items: readonly InvoiceItemRecord[];
  readonly discounts: ReadonlyArray<{
    readonly id: string;
    readonly discountType: DiscountTypeValue;
    readonly discountValue: string;
    readonly computedAmount: string;
    readonly reason: string | null;
    readonly appliedById: string;
    readonly approvedById: string | null;
    readonly createdAt: string;
  }>;
  readonly paymentAllocations: ReadonlyArray<{
    readonly id: string;
    readonly paymentId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly allocatedAmount: string;
    readonly reversedAt: string | null;
    readonly createdAt: string;
  }>;
  readonly returns: ReadonlyArray<{
    readonly id: string;
    readonly returnNumber: string;
    readonly totalRefundAmount: string;
    readonly settlementType: ReturnSettlementTypeValue;
    readonly createdAt: string;
  }>;
}

export interface SerializedSalesReturn {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly returnNumber: string;
  readonly reason: string;
  readonly totalRefundAmount: string;
  readonly arCreditApplied: string;
  readonly netSettlementAmount: string;
  readonly loyaltyRefundDeduction: string;
  readonly settlementType: ReturnSettlementTypeValue;
  readonly refundPaymentMethod: CustomerPaymentMethodValue | null;
  readonly cashierSessionId: string | null;
  readonly cashierSessionNumber: string | null;
  readonly createdById: string;
  readonly createdByName: string | null;
  readonly createdAt: string;
  readonly items: readonly SalesReturnItemRecord[];
}

export function serializeInvoiceSummary(row: InvoiceSummaryRecord): SerializedInvoiceSummary {
  return {
    ...row,
    issuedAt: row.issuedAt.toISOString(),
    dueAt: row.dueAt?.toISOString() ?? null,
    finalizedAt: row.finalizedAt?.toISOString() ?? null,
    voidedAt: row.voidedAt?.toISOString() ?? null,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
  };
}

export function serializeInvoiceDetail(detail: InvoiceDetailRecord): SerializedInvoiceDetail {
  return {
    ...serializeInvoiceSummary(detail),
    cashierName: detail.cashierName,
    voidedById: detail.voidedById,
    voidedByName: detail.voidedByName,
    voidReason: detail.voidReason,
    notes: detail.notes,
    version: detail.version,
    items: detail.items.map((item) => ({ ...item })),
    discounts: detail.discounts.map((d) => ({
      ...d,
      createdAt: d.createdAt.toISOString(),
    })),
    paymentAllocations: detail.paymentAllocations.map((alloc) => ({
      ...alloc,
      reversedAt: alloc.reversedAt?.toISOString() ?? null,
      createdAt: alloc.createdAt.toISOString(),
    })),
    returns: detail.returns.map((ret) => ({
      ...ret,
      createdAt: ret.createdAt.toISOString(),
    })),
  };
}

export function serializeSalesReturn(row: SalesReturnRecord): SerializedSalesReturn {
  return {
    ...row,
    createdAt: row.createdAt.toISOString(),
    items: row.items.map((item) => ({ ...item })),
  };
}

@Injectable()
export class InvoicesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(INVOICE_REPOSITORY_PORT) private readonly invoiceRepo: InvoiceRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly inventoryFacade: InventoryFacade,
    private readonly paymentsFacade: PaymentsFacade,
    private readonly discountOverrideFacade: DiscountOverrideFacade,
    private readonly invoicesFacade: InvoicesFacade,
    private readonly loyaltyFacade: LoyaltyFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly cashFacade: CashManagementFacade,
    private readonly approvalsFacade: ApprovalsFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort?: TenantCalendarPort,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  async listInvoices(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly customerId?: string;
      readonly status?: InvoiceStatusValue;
      readonly sourceType?: InvoiceSourceTypeValue;
      readonly unpaidOnly?: boolean;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly search?: string;
    },
  ): Promise<{
    readonly data: readonly SerializedInvoiceSummary[];
    readonly meta: ReturnType<typeof buildPaginationMeta>;
  }> {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      let from: Date | null = null;
      let to: Date | null = null;
      if (query.fromDate || query.toDate) {
        const timezone = this.calendarPort
          ? (await this.calendarPort.getTenantCalendar(principal.tenantId)).timezone
          : "Asia/Yangon";
        const bounds = parseStatementDateBounds(query.fromDate, query.toDate, timezone);
        from = bounds.from;
        to = bounds.to;
      }
      const result = await this.invoiceRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        customerId: query.customerId,
        status: query.status,
        sourceType: query.sourceType,
        unpaidOnly: query.unpaidOnly,
        from,
        to,
        search: query.search,
      });
      return {
        data: result.items.map(serializeInvoiceSummary),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getInvoice(
    principal: StaffTenantContext,
    invoiceId: string,
  ): Promise<SerializedInvoiceDetail> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const detail = await this.invoiceRepo.findDetailById(invoiceId);
      if (!detail) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, detail.branchId);
      return serializeInvoiceDetail(detail);
    });
  }

  async getInvoicePrintData(principal: StaffTenantContext, invoiceId: string) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const data = await this.invoiceRepo.findPrintDataById(principal.tenantId, invoiceId);
      if (!data) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, data.branchId);
      if (data.status === "DRAFT") {
        throw new ConflictDomainError(
          "Draft invoices must be finalized before printing.",
          "INVOICE_NOT_PRINTABLE",
        );
      }
      return {
        ...data,
        issuedAt: data.issuedAt.toISOString(),
        dueAt: data.dueAt?.toISOString() ?? null,
        finalizedAt: data.finalizedAt?.toISOString() ?? null,
        lastPrintedAt: data.lastPrintedAt?.toISOString() ?? null,
        items: data.items.map((item) => ({ ...item })),
        payments: data.payments.map((payment) => ({
          ...payment,
          paidAt: payment.paidAt.toISOString(),
        })),
      };
    });
  }

  async createDraftInvoice(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly dueAt?: string | null;
      readonly notes?: string | null;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly items: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
    },
  ): Promise<SerializedInvoiceDetail> {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(principal, {
        branchId: input.branchId,
        customerId: input.customerId,
        saleId: null,
        items: input.items,
        invoiceDiscount: input.invoiceDiscount,
      });

      const created = await this.invoiceRepo.createDraftInvoice({
        id: uuidv7(),
        tenantId: principal.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        issuedAt: new Date(),
        dueAt: input.dueAt ? new Date(input.dueAt) : null,
        subtotal: computed.subtotal,
        discountTotal: computed.discountTotal,
        taxTotal: computed.taxTotal,
        grandTotal: computed.grandTotal,
        notes: input.notes?.trim() ? input.notes.trim() : null,
        createdById: principal.actorId,
        items: computed.lines.map((line) => ({
          id: uuidv7(),
          productId: line.productId,
          descriptionSnapshot: line.descriptionSnapshot,
          unitId: line.unitId,
          quantity: line.quantity,
          conversionFactor: line.conversionFactor,
          baseQuantity: line.baseQuantity,
          catalogUnitPrice: line.catalogUnitPrice,
          actualUnitPrice: line.actualUnitPrice,
          discountType: line.discountType,
          discountValue: line.discountValue,
          itemDiscountAmount: line.itemDiscountAmount,
          discountAmount: line.discountAmount,
          taxRate: line.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
        })),
        invoiceDiscount:
          computed.invoiceDiscountType !== null && computed.invoiceDiscountValue !== null
            ? {
                discountType: computed.invoiceDiscountType,
                discountValue: computed.invoiceDiscountValue,
                computedAmount: computed.invoiceDiscountAmount,
                reason: input.invoiceDiscount?.reason?.trim() || null,
                appliedById: principal.actorId,
              }
            : null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "INVOICE_DRAFT_CREATED",
        entityType: "INVOICE",
        entityId: created.id,
        newValues: {
          branchId: created.branchId,
          customerId: created.customerId,
          grandTotal: created.grandTotal,
        },
        requestId: principal.requestId,
      });

      return serializeInvoiceDetail(created);
    });
  }

  async updateDraftInvoice(
    principal: StaffTenantContext,
    invoiceId: string,
    input: {
      readonly customerId?: string;
      readonly dueAt?: string | null;
      readonly notes?: string | null;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly items?: ReadonlyArray<{
        readonly productId: string;
        readonly unitId?: string;
        readonly quantity: string;
        readonly actualUnitPrice?: string;
        readonly discountType?: DiscountTypeValue | null;
        readonly discountValue?: string | null;
      }>;
    },
  ): Promise<SerializedInvoiceDetail> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.invoiceRepo.lockDraftInvoiceForUpdate(
        principal.tenantId,
        invoiceId,
      );
      if (!existing) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, existing.branchId);
      if (existing.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Invoice with status "${existing.status}" is immutable and cannot be edited.`,
          "INVOICE_NOT_EDITABLE",
        );
      }

      const nextCustomerId = input.customerId ?? existing.customerId;
      const nextItems =
        input.items ??
        existing.items.map((item) => {
          if (!item.productId) {
            throw new ValidationDomainError(
              "Draft invoice item is missing product reference.",
              "INVALID_DRAFT_INVOICE",
            );
          }
          return {
            productId: item.productId,
            unitId: item.unitId,
            quantity: item.quantity,
            actualUnitPrice: item.actualUnitPrice,
            discountType: item.discountType,
            discountValue: item.discountValue,
          };
        });
      const nextDiscount =
        input.invoiceDiscount !== undefined ? input.invoiceDiscount : existing.discount;

      const { computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(principal, {
        branchId: existing.branchId,
        customerId: nextCustomerId,
        saleId: null,
        items: nextItems,
        invoiceDiscount: nextDiscount,
      });

      const nextDueAt =
        input.dueAt !== undefined ? (input.dueAt ? new Date(input.dueAt) : null) : existing.dueAt;
      const nextNotes =
        input.notes !== undefined
          ? input.notes?.trim()
            ? input.notes.trim()
            : null
          : existing.notes;

      const updated = await this.invoiceRepo.replaceDraftInvoice({
        tenantId: principal.tenantId,
        invoiceId: existing.id,
        customerId: nextCustomerId,
        dueAt: nextDueAt,
        subtotal: computed.subtotal,
        discountTotal: computed.discountTotal,
        taxTotal: computed.taxTotal,
        grandTotal: computed.grandTotal,
        notes: nextNotes,
        items: computed.lines.map((line) => ({
          id: uuidv7(),
          productId: line.productId,
          descriptionSnapshot: line.descriptionSnapshot,
          unitId: line.unitId,
          quantity: line.quantity,
          conversionFactor: line.conversionFactor,
          baseQuantity: line.baseQuantity,
          catalogUnitPrice: line.catalogUnitPrice,
          actualUnitPrice: line.actualUnitPrice,
          discountType: line.discountType,
          discountValue: line.discountValue,
          itemDiscountAmount: line.itemDiscountAmount,
          discountAmount: line.discountAmount,
          taxRate: line.taxRate,
          taxAmount: line.taxAmount,
          lineTotal: line.lineTotal,
        })),
        invoiceDiscount:
          computed.invoiceDiscountType !== null && computed.invoiceDiscountValue !== null
            ? {
                discountType: computed.invoiceDiscountType,
                discountValue: computed.invoiceDiscountValue,
                computedAmount: computed.invoiceDiscountAmount,
                reason: nextDiscount?.reason?.trim() || null,
                appliedById: principal.actorId,
              }
            : null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "INVOICE_DRAFT_UPDATED",
        entityType: "INVOICE",
        entityId: updated.id,
        newValues: {
          customerId: updated.customerId,
          grandTotal: updated.grandTotal,
        },
        requestId: principal.requestId,
      });

      return serializeInvoiceDetail(updated);
    });
  }

  async deleteDraftInvoice(principal: StaffTenantContext, invoiceId: string): Promise<void> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const draft = await this.invoiceRepo.lockDraftInvoiceForUpdate(principal.tenantId, invoiceId);
      if (!draft) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, draft.branchId);

      if (draft.status !== "DRAFT") {
        throw new ConflictDomainError(
          `Only DRAFT invoices can be discarded; invoices with status "${draft.status}" are immutable (void unpaid finalized invoices instead).`,
          "INVOICE_NOT_DRAFT",
        );
      }

      await this.invoiceRepo.deleteDraftInvoice(principal.tenantId, draft.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "INVOICE_DRAFT_DELETED",
        entityType: "INVOICE",
        entityId: draft.id,
        oldValues: {
          status: draft.status,
          branchId: draft.branchId,
          customerId: draft.customerId,
          itemCount: draft.items.length,
        },
        requestId: principal.requestId,
      });
    });
  }

  async finalizeInvoice(
    principal: StaffTenantContext,
    invoiceId: string,
    idempotencyKey: string,
    input: {
      readonly discountOverrideToken?: string;
      readonly creditLimitApprovalToken?: string | null;
      readonly payments?: readonly SplitTenderInput[];
    },
  ): Promise<IdempotentExecutionResult<SerializedInvoiceDetail>> {
    const tenders = input.payments ?? [];
    if (tenders.length > 0 && !principal.permissions.includes("payments.write")) {
      throw new ForbiddenDomainError(
        "payments.write permission is required to record payments upon invoice finalization.",
        "MISSING_PERMISSION",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.invoiceRepo.findPreCheckById(invoiceId);
      if (!preCheck) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, preCheck.branchId);
      if (
        tenders.length > 0 &&
        !hasBranchPermission(principal, preCheck.branchId, "payments.write")
      ) {
        throw new ForbiddenDomainError(
          "payments.write permission is required to record payments upon invoice finalization.",
          "MISSING_PERMISSION",
        );
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/invoices/${invoiceId}/finalize`,
        idempotencyKey,
        payload: {
          invoiceId,
          discountOverrideToken: input.discountOverrideToken ?? null,
          hasCreditLimitApproval: Boolean(input.creditLimitApprovalToken?.trim()),
          payments: tenders,
        },
        successStatusCode: 200,
        work: async () => {
          const now = new Date();
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            now,
          );
          // Lock customer first to maintain global acyclic lock order (customers -> invoices -> payments -> inventory).
          const customerSnapshot = await this.invoiceRepo.lockCustomerCreditSnapshot(
            principal.tenantId,
            preCheck.customerId,
          );

          const draft = await this.invoiceRepo.lockDraftInvoiceForUpdate(
            principal.tenantId,
            invoiceId,
          );
          if (!draft) {
            throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
          }
          assertBranchAccess(principal, draft.branchId);
          if (draft.status !== "DRAFT") {
            throw new ConflictDomainError(
              `Invoice with status "${draft.status}" has already been finalized or voided.`,
              "INVOICE_NOT_DRAFT",
            );
          }
          if (draft.customerId !== preCheck.customerId) {
            throw new ConflictDomainError(
              "Draft invoice customer changed concurrently; retry finalization.",
              "INVOICE_CONCURRENT_MODIFICATION",
            );
          }

          const { context, computed } = await this.invoicesFacade.calculateCartPreviewInCurrentTx(
            principal,
            {
              branchId: draft.branchId,
              customerId: draft.customerId,
              saleId: null,
              items: draft.items.map((item) => {
                if (!item.productId) {
                  throw new ValidationDomainError(
                    "Draft invoice item requires product reference.",
                    "INVALID_DRAFT_INVOICE",
                  );
                }
                return {
                  productId: item.productId,
                  unitId: item.unitId,
                  quantity: item.quantity,
                  actualUnitPrice: item.actualUnitPrice,
                  discountType: item.discountType,
                  discountValue: item.discountValue,
                };
              }),
              invoiceDiscount: draft.discount,
            },
          );

          const override =
            await this.discountOverrideFacade.lockAndVerifyOverrideForCheckoutInCurrentTx({
              principal,
              branchId: draft.branchId,
              saleId: null,
              computedCart: computed,
              discountOverrideToken: input.discountOverrideToken,
            });

          const totalTender =
            tenders.length > 0
              ? sumMoney(
                  tenders.map((t) => t.amount),
                  2,
                )
              : "0.00";
          const projectedOutstanding =
            compareDecimal(totalTender, computed.grandTotal) >= 0
              ? "0.00"
              : subtractMoney(computed.grandTotal, totalTender, 2);

          if (customerSnapshot.isWalkIn && compareDecimal(projectedOutstanding, "0") > 0) {
            throw new ValidationDomainError(
              "Walk-in customer invoices must be paid in full upon finalization.",
              "WALK_IN_REQUIRES_FULL_PAYMENT",
            );
          }

          let creditLimitApproval: {
            readonly approvedById: string;
            readonly consumedApprovalId: string;
          } | null = null;
          if (
            !customerSnapshot.isWalkIn &&
            customerSnapshot.creditLimit !== null &&
            compareDecimal(projectedOutstanding, "0") > 0
          ) {
            const projectedAr = addMoney(customerSnapshot.openArBalance, projectedOutstanding, 2);
            if (compareDecimal(projectedAr, customerSnapshot.creditLimit) > 0) {
              if (!input.creditLimitApprovalToken?.trim()) {
                throw new ValidationDomainError(
                  `Projected AR balance (${projectedAr}) exceeds customer credit limit (${customerSnapshot.creditLimit}).`,
                  "CREDIT_LIMIT_EXCEEDED",
                  [
                    {
                      field: "projectedTotalAr",
                      message: projectedAr,
                      code: "CREDIT_LIMIT_EXCEEDED",
                    },
                    {
                      field: "creditLimit",
                      message: customerSnapshot.creditLimit,
                      code: "CREDIT_LIMIT_EXCEEDED",
                    },
                  ],
                );
              }

              creditLimitApproval = await this.approvalsFacade.consumeExplicitApprovalInCurrentTx(
                principal,
                {
                  action: "CREDIT_LIMIT_OVERRIDE",
                  branchId: draft.branchId,
                  binding: {
                    customerId: draft.customerId,
                    projectedTotalAr: projectedAr,
                  },
                  approvalToken: input.creditLimitApprovalToken,
                  consumedEntityType: "INVOICE",
                  consumedEntityId: draft.id,
                },
              );
            }
          }

          const effectiveDueAt =
            draft.dueAt ??
            (!customerSnapshot.isWalkIn &&
            compareDecimal(projectedOutstanding, "0") > 0 &&
            customerSnapshot.creditDays > 0
              ? new Date(now.getTime() + customerSnapshot.creditDays * 86_400_000)
              : null);

          const deductionByProduct = new Map<string, string>();
          for (const line of computed.lines) {
            const prev = deductionByProduct.get(line.productId) ?? "0.0000";
            deductionByProduct.set(
              line.productId,
              formatBaseQuantity(toDecimal(prev).plus(toDecimal(line.baseQuantity))),
            );
          }
          const sortedDeductions = [...deductionByProduct.entries()].sort(([a], [b]) =>
            a.localeCompare(b),
          );
          const saleOutResult = await this.inventoryFacade.applyBatchSaleOutMovementsInCurrentTx({
            tenantId: principal.tenantId,
            branchId: draft.branchId,
            referenceType: "INVOICE",
            referenceId: draft.id,
            actorId: principal.actorId,
            allowNegativeStock: context.allowNegativeStock,
            deductions: sortedDeductions.map(([productId, baseQuantity]) => ({
              productId,
              baseQuantity,
            })),
          });

          await this.invoiceRepo.replaceDraftInvoice({
            tenantId: principal.tenantId,
            invoiceId: draft.id,
            customerId: draft.customerId,
            dueAt: effectiveDueAt,
            subtotal: computed.subtotal,
            discountTotal: computed.discountTotal,
            taxTotal: computed.taxTotal,
            grandTotal: computed.grandTotal,
            notes: draft.notes,
            skipReload: true,
            items: computed.lines.map((line) => ({
              id: uuidv7(),
              productId: line.productId,
              descriptionSnapshot: line.descriptionSnapshot,
              unitId: line.unitId,
              quantity: line.quantity,
              conversionFactor: line.conversionFactor,
              baseQuantity: line.baseQuantity,
              catalogUnitPrice: line.catalogUnitPrice,
              actualUnitPrice: line.actualUnitPrice,
              discountType: line.discountType,
              discountValue: line.discountValue,
              itemDiscountAmount: line.itemDiscountAmount,
              discountAmount: line.discountAmount,
              taxRate: line.taxRate,
              taxAmount: line.taxAmount,
              lineTotal: line.lineTotal,
              priceOverrideApprovedById:
                compareDecimal(line.actualUnitPrice, line.catalogUnitPrice) < 0 ||
                compareDecimal(line.itemDiscountAmount, "0") > 0
                  ? (override?.approvedById ?? null)
                  : null,
            })),
            invoiceDiscount:
              computed.invoiceDiscountType !== null && computed.invoiceDiscountValue !== null
                ? {
                    discountType: computed.invoiceDiscountType,
                    discountValue: computed.invoiceDiscountValue,
                    computedAmount: computed.invoiceDiscountAmount,
                    reason: draft.discount?.reason?.trim() || null,
                    appliedById: draft.discount?.appliedById ?? principal.actorId,
                    approvedById: override?.approvedById ?? null,
                  }
                : null,
          });

          const cashierSessionId =
            tenders.length > 0
              ? (
                  await this.cashFacade.resolveCashContextInCurrentTx(principal, draft.branchId, {
                    mustBeInDrawer: false,
                    occurredAt: now,
                  })
                ).cashierSessionId
              : null;

          const invoiceNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "INVOICE",
            draft.branchId,
          );

          await this.invoiceRepo.markDraftInvoiceFinalized({
            invoiceId: draft.id,
            invoiceNumber,
            issuedAt: now,
            finalizedAt: now,
            cashierSessionId,
            skipReload: true,
          });

          await this.paymentsFacade.recordSplitPaymentsForInvoiceInCurrentTx({
            principal,
            branchId: draft.branchId,
            customerId: draft.customerId,
            customerIsWalkIn: customerSnapshot.isWalkIn,
            invoiceId: draft.id,
            invoiceGrandTotal: computed.grandTotal,
            paidAt: now,
            cashierSessionId,
            tenders,
          });

          if (override) {
            await this.discountOverrideFacade.markOverrideConsumedInCurrentTx({
              tenantId: principal.tenantId,
              actorId: principal.actorId,
              requestId: principal.requestId,
              overrideId: override.id,
              approvedById: override.approvedById,
              invoiceId: draft.id,
            });
          }

          const finalized = await this.invoiceRepo.findDetailById(draft.id);
          if (!finalized) {
            throw new Error("Finalized invoice could not be reloaded.");
          }

          await this.accountingFacade?.postInvoiceFinalizedInCurrentTx({
            tenantId: principal.tenantId,
            branchId: finalized.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            invoiceId: finalized.id,
            invoiceNumber: finalized.invoiceNumber ?? invoiceNumber,
            entryDate: now,
            grandTotal: finalized.grandTotal,
            discountTotal: finalized.discountTotal,
            taxTotal: finalized.taxTotal,
            totalCogs: saleOutResult?.totalCost ?? "0.00",
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "INVOICE_FINALIZED",
            entityType: "INVOICE",
            entityId: finalized.id,
            newValues: {
              invoiceNumber: finalized.invoiceNumber,
              grandTotal: finalized.grandTotal,
              paidTotal: finalized.paidTotal,
              outstandingAmount: finalized.outstandingAmount,
              ...(creditLimitApproval
                ? {
                    creditLimitOverrideById: creditLimitApproval.approvedById,
                    creditLimitApprovalId: creditLimitApproval.consumedApprovalId,
                  }
                : {}),
            },
            requestId: principal.requestId,
          });

          return serializeInvoiceDetail(finalized);
        },
      });
    });
  }

  async voidInvoice(
    principal: StaffTenantContext,
    invoiceId: string,
    idempotencyKey: string,
    reason: string,
    approvalToken?: string | null,
  ): Promise<IdempotentExecutionResult<SerializedInvoiceDetail>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.invoiceRepo.findPreCheckById(invoiceId);
      if (!preCheck) {
        throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
      }
      assertBranchAccess(principal, preCheck.branchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/invoices/${invoiceId}/void`,
        idempotencyKey,
        payload: { invoiceId, reason: reason.trim() },
        successStatusCode: 200,
        work: async () => {
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            preCheck.issuedAt,
          );
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            new Date(),
          );
          const locked = await this.invoiceRepo.lockInvoiceForVoid(principal.tenantId, invoiceId);
          if (!locked) {
            throw new NotFoundDomainError(`Invoice "${invoiceId}" not found.`, "INVOICE_NOT_FOUND");
          }

          assertBranchAccess(principal, locked.branchId);

          if (locked.status !== "FINALIZED" || locked.sourceType !== "LIVE_SALE") {
            throw new ConflictDomainError(
              `Invoices with status "${locked.status}" and source "${locked.sourceType}" cannot be voided.`,
              "INVOICE_CANNOT_BE_VOIDED",
            );
          }

          if (
            compareDecimal(locked.paidTotal, "0") > 0 ||
            compareDecimal(locked.returnedTotal, "0") > 0
          ) {
            throw new ConflictDomainError(
              "Paid or partially returned invoices cannot be voided; issue a sales return credit note instead.",
              "PAID_INVOICE_REQUIRES_CREDIT_NOTE",
            );
          }

          if (locked.finalizedAt) {
            const elapsedMs = Date.now() - locked.finalizedAt.getTime();
            const windowMs = locked.voidWindowHours * 3600 * 1000;
            if (elapsedMs > windowMs) {
              throw new ConflictDomainError(
                `Invoice void window (${locked.voidWindowHours}h) has expired; issue a sales return instead.`,
                "INVOICE_VOID_WINDOW_EXPIRED",
              );
            }
          }

          const approval = await this.approvalsFacade.assertPermissionOrConsumeApprovalInCurrentTx(
            principal,
            {
              permission: "invoices.void",
              action: "SALE_VOID",
              branchId: locked.branchId,
              binding: { invoiceId: locked.id },
              approvalToken,
              consumedEntityType: "INVOICE",
              consumedEntityId: locked.id,
            },
          );

          for (const restock of locked.restockItems) {
            await this.inventoryFacade.applyStockMovementInCurrentTx({
              tenantId: principal.tenantId,
              branchId: locked.branchId,
              productId: restock.productId,
              movementType: "RETURN_IN",
              quantityDelta: restock.baseQuantity,
              unitCost: "0.0000",
              updateWac: false,
              allowArchivedProduct: true,
              referenceType: "INVOICE_VOID",
              referenceId: locked.id,
              actorId: principal.actorId,
            });
          }

          const voidedAt = new Date();
          const voided = await this.invoiceRepo.markInvoiceVoided({
            invoiceId: locked.id,
            saleId: locked.saleId,
            voidedAt,
            voidedById: principal.actorId,
            voidReason: reason.trim(),
          });

          await this.accountingFacade?.reverseSourceEntryInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            originalSourceType: "INVOICE",
            originalSourceId: voided.id,
            reversalSourceType: "INVOICE_VOID",
            reversalDate: voidedAt,
            referenceNo: voided.invoiceNumber ?? voided.id,
            reason: reason.trim(),
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "INVOICE_VOIDED",
            entityType: "INVOICE",
            entityId: voided.id,
            oldValues: { status: locked.status },
            newValues: {
              status: voided.status,
              voidReason: voided.voidReason,
              approvedById: approval.approvedById,
              consumedApprovalId: approval.consumedApprovalId,
            },
            requestId: principal.requestId,
          });

          return serializeInvoiceDetail(voided);
        },
      });
    });
  }

  async listSalesReturns(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly invoiceId?: string;
      readonly customerId?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.invoiceRepo.listSalesReturns({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        invoiceId: query.invoiceId,
        customerId: query.customerId,
      });
      return {
        data: result.items.map(serializeSalesReturn),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getSalesReturn(
    principal: StaffTenantContext,
    returnId: string,
  ): Promise<SerializedSalesReturn> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const record = await this.invoiceRepo.findSalesReturnById(returnId);
      if (!record) {
        throw new NotFoundDomainError(
          `Sales return "${returnId}" not found.`,
          "SALES_RETURN_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, record.branchId);
      return serializeSalesReturn(record);
    });
  }

  async createSalesReturn(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly invoiceId: string;
      readonly reason: string;
      readonly settlementType: ReturnSettlementTypeValue;
      readonly refundPaymentMethod?: CustomerPaymentMethodValue | null;
      readonly items: ReadonlyArray<{
        readonly invoiceItemId: string;
        readonly quantity: string;
      }>;
    },
    approvalToken?: string | null,
  ): Promise<IdempotentExecutionResult<SerializedSalesReturn>> {
    if (
      input.settlementType === "CREDIT_NOTE" &&
      input.refundPaymentMethod !== undefined &&
      input.refundPaymentMethod !== null
    ) {
      throw new ValidationDomainError(
        "refundPaymentMethod is only supported when settlementType is CASH_REFUND.",
        "INVALID_REFUND_PAYMENT_METHOD",
      );
    }

    const effectiveRefundMethod: CustomerPaymentMethodValue | null =
      input.settlementType === "CASH_REFUND" ? (input.refundPaymentMethod ?? "CASH") : null;
    if (
      effectiveRefundMethod !== null &&
      (effectiveRefundMethod === "CREDIT_NOTE" || effectiveRefundMethod === "LOYALTY")
    ) {
      throw new ValidationDomainError(
        `Refund payment method "${effectiveRefundMethod}" cannot be used for CASH_REFUND returns.`,
        "INVALID_REFUND_PAYMENT_METHOD",
      );
    }

    const itemsHash = computeSalesReturnItemsHash(input.items);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      if (effectiveRefundMethod !== null) {
        await this.settingsFacade?.assertPaymentMethodEnabledInCurrentTx(effectiveRefundMethod);
      }
      const targetBranchId = await this.invoiceRepo.findBranchIdById(input.invoiceId);
      if (!targetBranchId) {
        throw new NotFoundDomainError(
          `Invoice "${input.invoiceId}" not found.`,
          "INVOICE_NOT_FOUND",
        );
      }
      assertBranchAccess(principal, targetBranchId);

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/sales-returns",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          const now = new Date();
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            targetBranchId,
            now,
          );
          const snapshot = await this.invoiceRepo.lockInvoiceForReturn(
            principal.tenantId,
            input.invoiceId,
          );
          if (!snapshot) {
            throw new NotFoundDomainError(
              `Invoice "${input.invoiceId}" not found.`,
              "INVOICE_NOT_FOUND",
            );
          }

          assertBranchAccess(principal, snapshot.branchId);

          const plan = calculateSalesReturn({
            invoice: snapshot,
            requestedItems: input.items,
            settlementType: input.settlementType,
          });

          const returnId = uuidv7();
          const approval = await this.approvalsFacade.assertPermissionOrConsumeApprovalInCurrentTx(
            principal,
            {
              permission: "invoices.void",
              action: "SALES_RETURN",
              branchId: snapshot.branchId,
              binding: { invoiceId: snapshot.id, itemsHash },
              approvalToken,
              consumedEntityType: "SALES_RETURN",
              consumedEntityId: returnId,
            },
          );

          // Maintain strict lock order: invoices -> loyalty_accounts -> loyalty_point_lots -> inventory
          const loyaltyClawback = await this.loyaltyFacade.clawbackForSalesReturnInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            customerId: snapshot.customerId,
            invoiceId: snapshot.id,
            invoiceSourceType: snapshot.sourceType ?? "LIVE_SALE",
            invoiceGrandTotal: snapshot.grandTotal,
            salesReturnId: returnId,
            returnTotalAmount: plan.totalRefundAmount,
            maxDeductibleRefund: plan.netSettlementAmount,
          });

          let restockCostDec = toDecimal("0");
          for (const restock of plan.restockInstructions) {
            const movementRes = await this.inventoryFacade.applyStockMovementInCurrentTx({
              tenantId: principal.tenantId,
              branchId: snapshot.branchId,
              productId: restock.productId,
              movementType: "RETURN_IN",
              quantityDelta: restock.baseQuantity,
              unitCost: "0.0000",
              updateWac: false,
              allowArchivedProduct: true,
              referenceType: "SALES_RETURN",
              referenceId: returnId,
              actorId: principal.actorId,
            });
            if (movementRes?.movement?.unitCost) {
              restockCostDec = restockCostDec.plus(
                toDecimal(restock.baseQuantity).times(toDecimal(movementRes.movement.unitCost)),
              );
            }
          }

          const returnNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "RETURN",
            snapshot.branchId,
          );

          const netPayoutAfterDeduction = subtractMoney(
            plan.netSettlementAmount,
            loyaltyClawback.refundDeductionAmount,
            4,
          );
          const customerCreditId =
            input.settlementType === "CREDIT_NOTE" &&
            compareDecimal(netPayoutAfterDeduction, "0") > 0
              ? uuidv7()
              : null;

          const cashierSessionId =
            input.settlementType === "CASH_REFUND" &&
            effectiveRefundMethod === "CASH" &&
            compareDecimal(netPayoutAfterDeduction, "0") > 0
              ? (
                  await this.cashFacade.resolveCashContextInCurrentTx(
                    principal,
                    snapshot.branchId,
                    {
                      mustBeInDrawer: true,
                      occurredAt: now,
                      requireCurrentBusinessDate: true,
                    },
                  )
                ).cashierSessionId
              : null;

          const created = await this.invoiceRepo.createSalesReturn({
            id: returnId,
            tenantId: principal.tenantId,
            branchId: snapshot.branchId,
            invoiceId: snapshot.id,
            customerId: snapshot.customerId,
            returnNumber,
            reason: input.reason.trim(),
            totalRefundAmount: plan.totalRefundAmount,
            arCreditApplied: plan.arCreditApplied,
            netSettlementAmount: plan.netSettlementAmount,
            loyaltyRefundDeduction: loyaltyClawback.refundDeductionAmount,
            settlementType: input.settlementType,
            refundPaymentMethod: effectiveRefundMethod,
            cashierSessionId,
            idempotencyKey,
            createdById: principal.actorId,
            items: plan.lines.map((line) => ({
              id: uuidv7(),
              invoiceItemId: line.invoiceItemId,
              productId: line.productId,
              unitId: line.unitId,
              quantity: line.quantity,
              conversionFactor: line.conversionFactor,
              baseQuantity: line.baseQuantity,
              unitPrice: line.unitPrice,
              discountRefundAmount: line.discountRefundAmount,
              taxRefundAmount: line.taxRefundAmount,
              lineTotal: line.lineTotal,
            })),
            nextReturnedTotal: plan.nextReturnedTotal,
            nextCreditedTotal: plan.nextCreditedTotal,
            nextOutstandingAmount: plan.nextOutstandingAmount,
            customerCreditId,
          });

          if (cashierSessionId && compareDecimal(netPayoutAfterDeduction, "0") > 0) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId,
              branchId: snapshot.branchId,
              movementType: "CASH_REFUND",
              amount: roundMoney(netPayoutAfterDeduction, 2),
              sourceType: "SALES_RETURN",
              sourceId: created.id,
              occurredAt: created.createdAt,
              reason: input.reason.trim(),
              approvedById: approval.approvedById,
            });
          }

          const totalTaxRefund = plan.lines.reduce(
            (acc, line) => acc.plus(toDecimal(line.taxRefundAmount)),
            toDecimal("0"),
          );
          await this.accountingFacade?.postSalesReturnInCurrentTx({
            tenantId: principal.tenantId,
            branchId: snapshot.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            returnId: created.id,
            returnNumber: created.returnNumber,
            entryDate: created.createdAt,
            totalRefundAmount: created.totalRefundAmount,
            taxRefundAmount: roundMoney(totalTaxRefund, 2),
            arCreditApplied: created.arCreditApplied,
            netSettlementAmount: created.netSettlementAmount,
            loyaltyRefundDeduction: created.loyaltyRefundDeduction,
            settlementType: created.settlementType,
            refundPaymentMethod: created.refundPaymentMethod,
            restockCost: roundMoney(restockCostDec, 2),
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "SALES_RETURN_CREATED",
            entityType: "SALES_RETURN",
            entityId: created.id,
            newValues: {
              returnNumber: created.returnNumber,
              invoiceId: created.invoiceId,
              totalRefundAmount: created.totalRefundAmount,
              arCreditApplied: created.arCreditApplied,
              netSettlementAmount: created.netSettlementAmount,
              loyaltyRefundDeduction: created.loyaltyRefundDeduction,
              settlementType: created.settlementType,
              refundPaymentMethod: created.refundPaymentMethod,
              cashierSessionId: created.cashierSessionId,
              approvedById: approval.approvedById,
              consumedApprovalId: approval.consumedApprovalId,
            },
            requestId: principal.requestId,
          });

          return serializeSalesReturn(created);
        },
      });
    });
  }

  async createHistoricalInvoice(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly originalInvoiceNumber: string;
      readonly issuedAt: string;
      readonly dueAt?: string | null;
      readonly paidTotal?: string;
      readonly notes?: string | null;
      readonly attachmentId?: string | null;
      readonly invoiceDiscount?: InvoiceDiscountInput | null;
      readonly items: ReadonlyArray<{
        readonly productId?: string | null;
        readonly descriptionSnapshot?: string;
        readonly unitId: string;
        readonly quantity: string;
        readonly unitPrice: string;
        readonly taxRate?: string;
      }>;
    },
  ): Promise<IdempotentExecutionResult<SerializedInvoiceDetail>> {
    assertBranchAccess(principal, input.branchId);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/invoices/historical",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          const detail = await this.invoicesFacade.createHistoricalInvoiceInCurrentTx(principal, {
            ...input,
            sourceType: "HISTORICAL_MANUAL",
          });
          return serializeInvoiceDetail(detail);
        },
      });
    });
  }
}
