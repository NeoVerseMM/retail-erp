import { Inject, Injectable } from "@nestjs/common";
import { compareDecimal, formatBaseQuantity, toDecimal } from "@retail-erp/shared-utils";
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
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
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
  type SaleChannelValue,
  type SaleItemRecord,
  type SaleRecord,
  type SaleRepositoryPort,
  type SaleStatusValue,
} from "../domain/sale.repository.js";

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
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly items: readonly SaleItemRecord[];
}

export function serializeSale(sale: SaleRecord): SerializedSaleRecord {
  return {
    ...sale,
    soldAt: sale.soldAt.toISOString(),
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
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(SALE_REPOSITORY_PORT) private readonly saleRepo: SaleRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly invoicesFacade: InvoicesFacade,
    private readonly discountOverrideFacade: DiscountOverrideFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly cashFacade: CashManagementFacade,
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
}
