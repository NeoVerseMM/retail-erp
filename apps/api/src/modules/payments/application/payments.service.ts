import { Inject, Injectable, Optional } from "@nestjs/common";
import { addMoney, compareDecimal, subtractMoney, sumMoney } from "@retail-erp/shared-utils";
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
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { ApprovalsFacade } from "../../cash-management/application/approvals.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import { LoyaltyFacade } from "../../loyalty/application/loyalty.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  type CustomerPaymentMethodValue,
  type PaymentStatusValue,
  type PlannedCreditUsage,
  type RequestedAllocationInput,
  planAutoAllocationsOldestFirst,
  planCreditNoteConsumption,
  planExistingPaymentAllocation,
  validatePaymentAllocationPlan,
} from "../domain/payment-allocator.js";
import {
  PAYMENT_REPOSITORY_PORT,
  type PaymentRecord,
  type PaymentRepositoryPort,
  type PaymentSourceValue,
} from "../domain/payment.repository.js";

export interface SerializedPaymentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly paymentNumber: string;
  readonly paymentMethod: CustomerPaymentMethodValue;
  readonly amount: string;
  readonly unallocatedAmount: string;
  readonly status: PaymentStatusValue;
  readonly reversedAt: string | null;
  readonly reversedById: string | null;
  readonly reversalReason: string | null;
  readonly paidAt: string;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly receiptId: string | null;
  readonly receiptNumber: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
  readonly allocations: ReadonlyArray<{
    readonly id: string;
    readonly invoiceId: string;
    readonly invoiceNumber: string | null;
    readonly allocatedAmount: string;
    readonly reversedAt: string | null;
    readonly createdAt: string;
  }>;
}

export function serializePayment(row: PaymentRecord): SerializedPaymentRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    customerId: row.customerId,
    customerCode: row.customerCode,
    customerName: row.customerName,
    paymentNumber: row.paymentNumber,
    paymentMethod: row.paymentMethod,
    amount: row.amount,
    unallocatedAmount: row.unallocatedAmount,
    status: row.status,
    reversedAt: row.reversedAt?.toISOString() ?? null,
    reversedById: row.reversedById,
    reversalReason: row.reversalReason,
    paidAt: row.paidAt.toISOString(),
    referenceNo: row.referenceNo,
    notes: row.notes,
    createdById: row.createdById,
    receiptId: row.receiptId,
    receiptNumber: row.receiptNumber,
    createdAt: row.createdAt.toISOString(),
    updatedAt: row.updatedAt.toISOString(),
    allocations: row.allocations.map((alloc) => ({
      id: alloc.id,
      invoiceId: alloc.invoiceId,
      invoiceNumber: alloc.invoiceNumber,
      allocatedAmount: alloc.allocatedAmount,
      reversedAt: alloc.reversedAt?.toISOString() ?? null,
      createdAt: alloc.createdAt.toISOString(),
    })),
  };
}

@Injectable()
export class PaymentsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PAYMENT_REPOSITORY_PORT) private readonly paymentRepo: PaymentRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly loyaltyFacade: LoyaltyFacade,
    private readonly cashFacade: CashManagementFacade,
    private readonly approvalsFacade: ApprovalsFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  async listPayments(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly customerId?: string;
      readonly status?: PaymentStatusValue;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.paymentRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        customerId: query.customerId,
        status: query.status,
        search: query.search,
      });
      return {
        data: result.items.map(serializePayment),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getPayment(
    principal: StaffTenantContext,
    paymentId: string,
  ): Promise<SerializedPaymentRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const row = await this.paymentRepo.findById(paymentId);
      if (!row) {
        throw new NotFoundDomainError(`Payment "${paymentId}" not found.`, "PAYMENT_NOT_FOUND");
      }
      assertBranchAccess(principal, row.branchId);
      return serializePayment(row);
    });
  }

  async recordPayment(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly paymentMethod: CustomerPaymentMethodValue;
      readonly amount: string;
      readonly paidAt?: string;
      readonly referenceNo?: string | null;
      readonly notes?: string | null;
      readonly autoAllocate?: boolean;
      readonly allocations?: readonly RequestedAllocationInput[];
    },
  ): Promise<IdempotentExecutionResult<SerializedPaymentRecord>> {
    assertBranchAccess(principal, input.branchId);
    const allocations = input.allocations ?? [];
    const autoAllocate = input.autoAllocate === true;
    if (autoAllocate && allocations.length > 0) {
      throw new ValidationDomainError(
        "Cannot provide both autoAllocate=true and explicit allocations.",
        "CONFLICTING_ALLOCATION_MODE",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.paymentRepo.assertActiveBranchExists(input.branchId);

      // Enforce branch scope on target invoices BEFORE entering idempotent replay cache
      const invoiceBranches = await this.paymentRepo.findInvoiceBranchesByIds(
        allocations.map((a) => a.invoiceId),
      );
      for (const invBranch of invoiceBranches) {
        assertBranchAccess(principal, invBranch.branchId);
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/payments",
        idempotencyKey,
        payload: { ...input, autoAllocate, allocations },
        successStatusCode: 201,
        work: async () => this.recordPaymentInCurrentTx(principal, idempotencyKey, input),
      });
    });
  }

  async recordPaymentInCurrentTx(
    principal: StaffTenantContext,
    idempotencyKey: string | null,
    input: {
      readonly branchId: string;
      readonly customerId: string;
      readonly paymentMethod: CustomerPaymentMethodValue;
      readonly amount: string;
      readonly paidAt?: string;
      readonly referenceNo?: string | null;
      readonly notes?: string | null;
      readonly autoAllocate?: boolean;
      readonly allocations?: readonly RequestedAllocationInput[];
      readonly source?: PaymentSourceValue;
      readonly cashierSessionId?: string | null;
    },
  ): Promise<SerializedPaymentRecord> {
    await this.settingsFacade?.assertPaymentMethodEnabledInCurrentTx(input.paymentMethod);
    const source: PaymentSourceValue = input.source ?? "COLLECTION";
    const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
    if (source !== "CHECKOUT") {
      await this.cashFacade.assertBusinessDateOpenInCurrentTx(
        principal.tenantId,
        input.branchId,
        paidAt,
      );
    }
    const resolvedCashierSessionId =
      input.cashierSessionId !== undefined
        ? input.cashierSessionId
        : source === "COLLECTION" && input.paymentMethod === "CASH"
          ? (
              await this.cashFacade.resolveCashContextInCurrentTx(principal, input.branchId, {
                mustBeInDrawer: false,
                occurredAt: paidAt,
              })
            ).cashierSessionId
          : null;

    const explicitAllocations = input.allocations ?? [];
    const autoAllocate = input.autoAllocate === true && explicitAllocations.length === 0;
    const customer = await this.paymentRepo.lockCustomerForPayment(
      principal.tenantId,
      input.customerId,
    );

    let allocations = explicitAllocations;
    let invoiceById;
    if (autoAllocate) {
      const autoContext = await this.paymentRepo.lockOpenInvoicesForCustomerAutoAllocation(
        principal.tenantId,
        input.customerId,
        principal.allowedBranchIds,
      );
      invoiceById = autoContext.invoiceById;
      allocations = planAutoAllocationsOldestFirst(autoContext.ordered, input.amount);
    } else {
      invoiceById = await this.paymentRepo.lockInvoicesForPayment(
        principal.tenantId,
        explicitAllocations.map((a) => a.invoiceId),
      );
    }

    const plan = validatePaymentAllocationPlan({
      paymentMethod: input.paymentMethod,
      amount: input.amount,
      customerId: input.customerId,
      customerIsWalkIn: customer.isWalkIn,
      allocations,
      invoiceById,
    });

    let creditUsages: readonly PlannedCreditUsage[] = [];
    if (input.paymentMethod === "CREDIT_NOTE") {
      const availableCredits = await this.paymentRepo.lockAvailableCustomerCredits(
        principal.tenantId,
        input.customerId,
      );
      creditUsages = planCreditNoteConsumption(availableCredits, plan.normalizedAmount);
    }

    const paymentNumber = await this.numberSequencePort.nextSequenceNumber(
      principal.tenantId,
      "PAYMENT",
      input.branchId,
    );
    const receiptNumber = await this.numberSequencePort.nextSequenceNumber(
      principal.tenantId,
      "RECEIPT",
      input.branchId,
    );

    const paymentId = uuidv7();
    const receiptId = uuidv7();
    const overpaymentCreditId = compareDecimal(plan.unallocatedAmount, "0") > 0 ? uuidv7() : null;

    if (input.paymentMethod === "LOYALTY") {
      await this.loyaltyFacade.redeemForPaymentInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        customerId: input.customerId,
        customerIsWalkIn: customer.isWalkIn,
        paymentId,
        requestedCurrencyAmount: plan.normalizedAmount,
        allocations: plan.resolvedAllocations.map((alloc) => {
          const inv = invoiceById.get(alloc.invoiceId);
          return {
            invoiceId: alloc.invoiceId,
            invoiceNumber: inv?.invoiceNumber ?? null,
            invoiceGrandTotal: inv?.grandTotal ?? "0",
            allocatedAmount: alloc.allocatedAmount,
          };
        }),
      });
    }

    const created = await this.paymentRepo.createPaymentAndReceipt({
      id: paymentId,
      tenantId: principal.tenantId,
      branchId: input.branchId,
      customerId: input.customerId,
      paymentNumber,
      paymentMethod: input.paymentMethod,
      source,
      cashierSessionId: resolvedCashierSessionId,
      amount: plan.normalizedAmount,
      unallocatedAmount: plan.unallocatedAmount,
      paidAt,
      referenceNo: input.referenceNo?.trim() ? input.referenceNo.trim() : null,
      notes: input.notes?.trim() ? input.notes.trim() : null,
      idempotencyKey,
      createdById: principal.actorId,
      allocations: plan.resolvedAllocations,
      creditUsages,
      receiptId,
      receiptNumber,
      overpaymentCreditId,
    });

    await this.loyaltyFacade.earnForPaymentAllocationsInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      customerId: input.customerId,
      customerIsWalkIn: customer.isWalkIn,
      paymentMethod: input.paymentMethod,
      paidAt,
      allocations: created.allocations.map((alloc) => {
        const inv = invoiceById.get(alloc.invoiceId);
        return {
          allocationId: alloc.id,
          invoiceId: alloc.invoiceId,
          invoiceSourceType: inv?.sourceType ?? "LIVE_SALE",
          allocatedAmount: alloc.allocatedAmount,
        };
      }),
    });

    await this.accountingFacade?.postCustomerPaymentInCurrentTx({
      tenantId: principal.tenantId,
      branchId: created.branchId,
      actorId: principal.actorId,
      requestId: principal.requestId,
      paymentId: created.id,
      paymentNumber: created.paymentNumber,
      paymentMethod: created.paymentMethod,
      amount: created.amount,
      unallocatedAmount: created.unallocatedAmount,
      entryDate: created.paidAt,
    });

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "CUSTOMER_PAYMENT_RECORDED",
      entityType: "PAYMENT",
      entityId: created.id,
      newValues: {
        paymentNumber: created.paymentNumber,
        receiptNumber: created.receiptNumber,
        customerId: created.customerId,
        paymentMethod: created.paymentMethod,
        amount: created.amount,
        unallocatedAmount: created.unallocatedAmount,
        allocations: created.allocations.map((a) => ({
          invoiceId: a.invoiceId,
          allocatedAmount: a.allocatedAmount,
        })),
      },
      requestId: principal.requestId,
    });

    if (source === "COLLECTION" && input.paymentMethod === "CASH" && resolvedCashierSessionId) {
      await this.cashFacade.postCashMovementInCurrentTx(principal, {
        cashierSessionId: resolvedCashierSessionId,
        branchId: input.branchId,
        movementType: "CUSTOMER_COLLECTION",
        amount: created.amount,
        sourceType: "PAYMENT",
        sourceId: created.id,
        occurredAt: paidAt,
      });
    }

    return serializePayment(created);
  }

  async allocatePayment(
    principal: StaffTenantContext,
    paymentId: string,
    idempotencyKey: string,
    allocations: readonly RequestedAllocationInput[],
  ): Promise<IdempotentExecutionResult<SerializedPaymentRecord>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.paymentRepo.findPreCheckById(paymentId);
      if (!preCheck) {
        throw new NotFoundDomainError(`Payment "${paymentId}" not found.`, "PAYMENT_NOT_FOUND");
      }
      assertBranchAccess(principal, preCheck.branchId);

      const invoiceBranches = await this.paymentRepo.findInvoiceBranchesByIds(
        allocations.map((a) => a.invoiceId),
      );
      for (const invBranch of invoiceBranches) {
        assertBranchAccess(principal, invBranch.branchId);
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/payments/${paymentId}/allocate`,
        idempotencyKey,
        payload: { paymentId, allocations },
        successStatusCode: 200,
        work: async () => {
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            new Date(),
          );
          const locked = await this.paymentRepo.lockPaymentForAllocation(
            principal.tenantId,
            paymentId,
            allocations.map((a) => a.invoiceId),
          );
          if (!locked) {
            throw new NotFoundDomainError(`Payment "${paymentId}" not found.`, "PAYMENT_NOT_FOUND");
          }

          assertBranchAccess(principal, locked.payment.branchId);

          const plan = planExistingPaymentAllocation({
            paymentStatus: locked.payment.status,
            availableUnallocatedAmount: locked.payment.unallocatedAmount,
            linkedOverpaymentCreditRemaining:
              locked.linkedOverpaymentCredit?.remainingAmount ?? null,
            customerId: locked.payment.customerId,
            allocations,
            invoiceById: locked.invoiceById,
          });

          const updated = await this.paymentRepo.applyAdditionalAllocations({
            tenantId: principal.tenantId,
            paymentId: locked.payment.id,
            customerId: locked.payment.customerId,
            nextUnallocatedAmount: plan.nextUnallocatedAmount,
            linkedOverpaymentCreditId: locked.linkedOverpaymentCredit?.id ?? null,
            allocations: plan.resolvedAllocations,
          });

          const targetInvoiceIds = new Set(plan.resolvedAllocations.map((a) => a.invoiceId));
          await this.loyaltyFacade.earnForPaymentAllocationsInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            customerId: locked.payment.customerId,
            customerIsWalkIn: locked.payment.customerIsWalkIn,
            paymentMethod: locked.payment.paymentMethod,
            paidAt: locked.payment.paidAt,
            allocations: updated.allocations
              .filter((alloc) => targetInvoiceIds.has(alloc.invoiceId) && alloc.reversedAt === null)
              .map((alloc) => {
                const inv = locked.invoiceById.get(alloc.invoiceId);
                return {
                  allocationId: alloc.id,
                  invoiceId: alloc.invoiceId,
                  invoiceSourceType: inv?.sourceType ?? "LIVE_SALE",
                  allocatedAmount: alloc.allocatedAmount,
                };
              }),
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "PAYMENT_ALLOCATED",
            entityType: "PAYMENT",
            entityId: updated.id,
            oldValues: { unallocatedAmount: locked.payment.unallocatedAmount },
            newValues: {
              unallocatedAmount: updated.unallocatedAmount,
              allocations: plan.resolvedAllocations.map((a) => ({
                invoiceId: a.invoiceId,
                allocatedAmount: a.allocatedAmount,
              })),
            },
            requestId: principal.requestId,
          });

          return serializePayment(updated);
        },
      });
    });
  }

  async reversePayment(
    principal: StaffTenantContext,
    paymentId: string,
    idempotencyKey: string,
    reason: string,
    approvalToken?: string | null,
  ): Promise<IdempotentExecutionResult<SerializedPaymentRecord>> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.paymentRepo.findPreCheckById(paymentId);
      if (!preCheck) {
        throw new NotFoundDomainError(`Payment "${paymentId}" not found.`, "PAYMENT_NOT_FOUND");
      }
      assertBranchAccess(principal, preCheck.branchId);
      for (const invBranchId of preCheck.allocationBranchIds) {
        assertBranchAccess(principal, invBranchId);
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/payments/${paymentId}/reverse`,
        idempotencyKey,
        payload: { paymentId, reason: reason.trim() },
        successStatusCode: 200,
        work: async () => {
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            preCheck.paidAt,
          );
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            new Date(),
          );
          const locked = await this.paymentRepo.lockPaymentForReversal(
            principal.tenantId,
            paymentId,
          );
          if (!locked) {
            throw new NotFoundDomainError(`Payment "${paymentId}" not found.`, "PAYMENT_NOT_FOUND");
          }

          if (locked.payment.status === "REVERSED") {
            throw new ConflictDomainError(
              "Payment has already been reversed.",
              "PAYMENT_ALREADY_REVERSED",
            );
          }

          // Verify no part of an OVERPAYMENT credit generated by this payment was already spent via CREDIT_NOTE
          const activeAllocSum = sumMoney(
            locked.payment.allocations.map((a) => a.allocatedAmount),
            4,
          );
          const accountedSum = addMoney(activeAllocSum, locked.payment.unallocatedAmount, 4);
          if (
            compareDecimal(accountedSum, locked.payment.amount) !== 0 ||
            (locked.linkedOverpaymentCredit &&
              compareDecimal(
                locked.linkedOverpaymentCredit.remainingAmount,
                locked.payment.unallocatedAmount,
              ) !== 0)
          ) {
            throw new ConflictDomainError(
              "Cannot reverse this payment because part of its overpayment credit was already consumed by a subsequent CREDIT_NOTE payment. Reverse the dependent CREDIT_NOTE payment first.",
              "OVERPAYMENT_CREDIT_CONSUMED",
            );
          }

          const runningInvoices = new Map(locked.invoiceById);
          const invoiceUpdates: Array<{
            readonly invoiceId: string;
            readonly allocationId: string;
            readonly nextPaidTotal: string;
            readonly nextOutstandingAmount: string;
          }> = [];

          for (const alloc of locked.payment.allocations) {
            const invoice = runningInvoices.get(alloc.invoiceId);
            if (!invoice) {
              throw new Error("Allocated invoice snapshot missing during payment reversal.");
            }
            const nextPaidTotal = subtractMoney(invoice.paidTotal, alloc.allocatedAmount, 4);
            const minPaidFloor = subtractMoney(invoice.returnedTotal, invoice.creditedTotal, 4);
            if (compareDecimal(nextPaidTotal, minPaidFloor) < 0) {
              throw new ConflictDomainError(
                `Cannot reverse allocation on invoice "${invoice.id}" because refunded returns depend on paid funds.`,
                "ALLOCATION_LOCKED_BY_RETURN",
              );
            }
            const nextOutstandingAmount = addMoney(
              invoice.outstandingAmount,
              alloc.allocatedAmount,
              4,
            );
            runningInvoices.set(invoice.id, {
              ...invoice,
              paidTotal: nextPaidTotal,
              outstandingAmount: nextOutstandingAmount,
            });
            invoiceUpdates.push({
              invoiceId: invoice.id,
              allocationId: alloc.id,
              nextPaidTotal,
              nextOutstandingAmount,
            });
          }

          const approval = await this.approvalsFacade.assertPermissionOrConsumeApprovalInCurrentTx(
            principal,
            {
              permission: "payments.reverse",
              action: "PAYMENT_REVERSAL",
              branchId: locked.payment.branchId,
              binding: { paymentId: locked.payment.id },
              approvalToken,
              consumedEntityType: "PAYMENT",
              consumedEntityId: locked.payment.id,
            },
          );

          if (locked.payment.paymentMethod === "CASH" && locked.payment.cashierSessionId) {
            const sessionStillOpen = await this.cashFacade.isSessionOpenInCurrentTx(
              principal.tenantId,
              locked.payment.cashierSessionId,
            );
            if (!sessionStillOpen) {
              throw new ConflictDomainError(
                "Cannot reverse a drawer-linked cash payment after its cashier session has closed.",
                "CASHIER_SESSION_ALREADY_CLOSED",
              );
            }
          }

          const reversedAt = new Date();
          const updated = await this.paymentRepo.applyPaymentReversal({
            tenantId: principal.tenantId,
            paymentId: locked.payment.id,
            reversedById: principal.actorId,
            reversalReason: reason.trim(),
            reversedAt,
            linkedOverpaymentCreditId: locked.linkedOverpaymentCredit?.id ?? null,
            creditUsagesToRestore: locked.payment.creditUsages,
            invoiceUpdates,
          });

          await this.loyaltyFacade.reverseForPaymentReversalInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            customerId: locked.payment.customerId,
            paymentId: locked.payment.id,
            paymentMethod: locked.payment.paymentMethod,
            allocationIds: locked.payment.allocations.map((a) => a.id),
          });

          if (locked.payment.paymentMethod === "CASH" && locked.payment.cashierSessionId) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId: locked.payment.cashierSessionId,
              branchId: locked.payment.branchId,
              movementType: "CASH_PAYMENT_REVERSAL",
              amount: locked.payment.amount,
              sourceType: "PAYMENT_REVERSAL",
              sourceId: updated.id,
              occurredAt: reversedAt,
              reason: reason.trim(),
              approvedById: approval.approvedById,
            });
          }

          await this.accountingFacade?.reverseSourceEntryInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            originalSourceType: "CUSTOMER_PAYMENT",
            originalSourceId: updated.id,
            reversalSourceType: "CUSTOMER_PAYMENT_REVERSAL",
            reversalDate: reversedAt,
            referenceNo: updated.paymentNumber,
            reason: reason.trim(),
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "PAYMENT_REVERSED",
            entityType: "PAYMENT",
            entityId: updated.id,
            oldValues: {
              status: locked.payment.status,
              unallocatedAmount: locked.payment.unallocatedAmount,
            },
            newValues: {
              status: updated.status,
              reversalReason: updated.reversalReason,
              reversedAllocationCount: invoiceUpdates.length,
              approvedById: approval.approvedById,
              consumedApprovalId: approval.consumedApprovalId,
            },
            requestId: principal.requestId,
          });

          return serializePayment(updated);
        },
      });
    });
  }
}
