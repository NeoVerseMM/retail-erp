import { Injectable } from "@nestjs/common";
import { addMoney, compareDecimal, subtractMoney } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  AllocationInvoiceSnapshot,
  AutoAllocatableInvoiceSnapshot,
  CustomerPaymentMethodValue,
  PlannedCreditUsage,
  PlannedInvoiceAllocation,
} from "../domain/payment-allocator.js";
import type {
  ListPaymentsFilter,
  LockedPaymentContext,
  PaymentPreCheckInfo,
  PaymentRecord,
  PaymentRepositoryPort,
  PaymentSourceValue,
} from "../domain/payment.repository.js";

function parseCreditUsagesJson(raw: Prisma.JsonValue | null): PlannedCreditUsage[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter(
      (entry): entry is Prisma.JsonObject =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry),
    )
    .map((entry) => ({
      creditId: String(entry["creditId"] ?? ""),
      sourceType:
        entry["sourceType"] === "OVERPAYMENT"
          ? ("OVERPAYMENT" as const)
          : ("SALES_RETURN" as const),
      sourceId: String(entry["sourceId"] ?? ""),
      amountUsed: String(entry["amountUsed"] ?? "0.00"),
      nextRemainingAmount: String(entry["nextRemainingAmount"] ?? "0.00"),
    }))
    .filter((entry) => entry.creditId.length > 0 && entry.sourceId.length > 0);
}

function buildBranchWhere(
  branchId?: string,
  allowedBranchIds?: readonly string[],
): string | { in: string[] } | undefined {
  if (branchId) {
    return branchId;
  }
  if (allowedBranchIds) {
    return { in: [...allowedBranchIds] };
  }
  return undefined;
}

@Injectable()
export class PrismaPaymentRepository implements PaymentRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListPaymentsFilter): Promise<{
    readonly items: readonly PaymentRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchWhere = buildBranchWhere(filter.branchId, filter.allowedBranchIds);
    const search = filter.search?.trim();

    const where: Prisma.PaymentWhereInput = {
      ...(branchWhere ? { branchId: branchWhere } : {}),
      ...(filter.customerId ? { customerId: filter.customerId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(search
        ? {
            OR: [
              { paymentNumber: { contains: search, mode: "insensitive" } },
              { referenceNo: { contains: search, mode: "insensitive" } },
              { customer: { name: { contains: search, mode: "insensitive" } } },
              { customer: { code: { contains: search, mode: "insensitive" } } },
            ],
          }
        : {}),
    };

    const totalItems = await tx.payment.count({ where });
    const rows = await tx.payment.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        receipts: { select: { id: true, receiptNumber: true }, take: 1 },
        allocations: {
          include: { invoice: { select: { invoiceNumber: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
      orderBy: [{ paidAt: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map((row) => this.mapPayment(row)),
      totalItems,
    };
  }

  async findById(id: string): Promise<PaymentRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.payment.findUnique({
      where: { id },
      include: {
        branch: { select: { code: true, name: true } },
        customer: { select: { code: true, name: true } },
        receipts: { select: { id: true, receiptNumber: true }, take: 1 },
        allocations: {
          include: { invoice: { select: { invoiceNumber: true } } },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    return row ? this.mapPayment(row) : null;
  }

  async findPreCheckById(id: string): Promise<PaymentPreCheckInfo | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.payment.findUnique({
      where: { id },
      select: {
        id: true,
        branchId: true,
        paidAt: true,
        allocations: {
          where: { reversedAt: null },
          select: { invoice: { select: { branchId: true } } },
        },
      },
    });
    if (!row) {
      return null;
    }
    const allocationBranchIds = [...new Set(row.allocations.map((a) => a.invoice.branchId))];
    return {
      id: row.id,
      branchId: row.branchId,
      paidAt: row.paidAt,
      allocationBranchIds,
    };
  }

  async findInvoiceBranchesByIds(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyArray<{ readonly id: string; readonly branchId: string }>> {
    if (invoiceIds.length === 0) {
      return [];
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const uniqueIds = [...new Set(invoiceIds)];
    return tx.invoice.findMany({
      where: { id: { in: uniqueIds } },
      select: { id: true, branchId: true },
    });
  }

  async assertActiveBranchExists(branchId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findUnique({ where: { id: branchId } });
    if (!branch || !branch.isActive || branch.archivedAt !== null) {
      throw new ValidationDomainError(
        `Branch "${branchId}" does not exist or is inactive.`,
        "INVALID_BRANCH",
      );
    }
  }

  async lockCustomerForPayment(
    tenantId: string,
    customerId: string,
  ): Promise<{
    readonly id: string;
    readonly isWalkIn: boolean;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        is_walk_in: boolean;
        is_active: boolean;
        archived_at: Date | null;
      }>
    >`
      SELECT id, is_walk_in, is_active, archived_at
      FROM business.customers
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${customerId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
    }
    if (!row.is_active || row.archived_at !== null) {
      throw new ValidationDomainError(
        `Customer "${customerId}" is inactive or archived.`,
        "INACTIVE_CUSTOMER",
      );
    }
    return {
      id: row.id,
      isWalkIn: row.is_walk_in,
      isActive: row.is_active,
      archivedAt: row.archived_at,
    };
  }

  async lockInvoicesForPayment(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, AllocationInvoiceSnapshot>> {
    if (invoiceIds.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const sortedIds = [...new Set(invoiceIds)].sort((a, b) => a.localeCompare(b));
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        customer_id: string;
        invoice_number: string | null;
        source_type: AllocationInvoiceSnapshot["sourceType"];
        status: AllocationInvoiceSnapshot["status"];
        grand_total: Prisma.Decimal;
        paid_total: Prisma.Decimal;
        credited_total: Prisma.Decimal;
        returned_total: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        customer_id,
        invoice_number,
        source_type,
        status,
        grand_total,
        paid_total,
        credited_total,
        returned_total,
        outstanding_amount
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND id IN (${Prisma.join(sortedIds.map((id) => Prisma.sql`${id}::uuid`))})
      ORDER BY id ASC
      FOR UPDATE
    `;

    const result = new Map<string, AllocationInvoiceSnapshot>();
    for (const row of rows) {
      result.set(row.id, {
        id: row.id,
        customerId: row.customer_id,
        invoiceNumber: row.invoice_number,
        sourceType: row.source_type ?? "LIVE_SALE",
        status: row.status,
        grandTotal: new Prisma.Decimal(row.grand_total).toFixed(2),
        paidTotal: new Prisma.Decimal(row.paid_total).toFixed(2),
        creditedTotal: new Prisma.Decimal(row.credited_total).toFixed(2),
        returnedTotal: new Prisma.Decimal(row.returned_total).toFixed(2),
        outstandingAmount: new Prisma.Decimal(row.outstanding_amount).toFixed(2),
      });
    }
    return result;
  }

  async lockOpenInvoicesForCustomerAutoAllocation(
    tenantId: string,
    customerId: string,
    allowedBranchIds?: readonly string[],
  ): Promise<{
    readonly ordered: readonly AutoAllocatableInvoiceSnapshot[];
    readonly invoiceById: ReadonlyMap<string, AllocationInvoiceSnapshot>;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchClause =
      allowedBranchIds !== undefined
        ? allowedBranchIds.length === 0
          ? Prisma.sql`AND FALSE`
          : Prisma.sql`AND branch_id IN (${Prisma.join(allowedBranchIds.map((id) => Prisma.sql`${id}::uuid`))})`
        : Prisma.empty;
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        customer_id: string;
        invoice_number: string | null;
        source_type: AllocationInvoiceSnapshot["sourceType"];
        status: AllocationInvoiceSnapshot["status"];
        issued_at: Date;
        due_at: Date | null;
        grand_total: Prisma.Decimal;
        paid_total: Prisma.Decimal;
        credited_total: Prisma.Decimal;
        returned_total: Prisma.Decimal;
        outstanding_amount: Prisma.Decimal;
      }>
    >`
      SELECT
        id,
        customer_id,
        invoice_number,
        source_type,
        status,
        issued_at,
        due_at,
        grand_total,
        paid_total,
        credited_total,
        returned_total,
        outstanding_amount
      FROM business.invoices
      WHERE tenant_id = ${tenantId}::uuid
        AND customer_id = ${customerId}::uuid
        AND status IN ('FINALIZED'::"business"."InvoiceStatus", 'MIGRATED'::"business"."InvoiceStatus")
        AND outstanding_amount > 0
        ${branchClause}
      ORDER BY id ASC
      FOR UPDATE
    `;

    const ordered: AutoAllocatableInvoiceSnapshot[] = [];
    const invoiceById = new Map<string, AllocationInvoiceSnapshot>();
    for (const row of rows) {
      const snap: AutoAllocatableInvoiceSnapshot = {
        id: row.id,
        customerId: row.customer_id,
        invoiceNumber: row.invoice_number,
        sourceType: row.source_type ?? "LIVE_SALE",
        status: row.status,
        issuedAt: row.issued_at,
        dueAt: row.due_at,
        grandTotal: new Prisma.Decimal(row.grand_total).toFixed(2),
        paidTotal: new Prisma.Decimal(row.paid_total).toFixed(2),
        creditedTotal: new Prisma.Decimal(row.credited_total).toFixed(2),
        returnedTotal: new Prisma.Decimal(row.returned_total).toFixed(2),
        outstandingAmount: new Prisma.Decimal(row.outstanding_amount).toFixed(2),
      };
      ordered.push(snap);
      invoiceById.set(snap.id, snap);
    }

    return { ordered, invoiceById };
  }

  async lockAvailableCustomerCredits(
    tenantId: string,
    customerId: string,
  ): Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly sourceType: "SALES_RETURN" | "OVERPAYMENT";
      readonly sourceId: string;
      readonly remainingAmount: string;
    }>
  > {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        source_type: "SALES_RETURN" | "OVERPAYMENT";
        source_id: string;
        remaining_amount: Prisma.Decimal;
      }>
    >`
      SELECT id, source_type, source_id, remaining_amount
      FROM business.customer_credits
      WHERE tenant_id = ${tenantId}::uuid
        AND customer_id = ${customerId}::uuid
        AND remaining_amount > 0
      ORDER BY created_at ASC, id ASC
      FOR UPDATE
    `;

    return rows.map((row) => ({
      id: row.id,
      sourceType: row.source_type,
      sourceId: row.source_id,
      remainingAmount: new Prisma.Decimal(row.remaining_amount).toFixed(2),
    }));
  }

  async createPaymentAndReceipt(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: CustomerPaymentMethodValue;
    readonly source: PaymentSourceValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly unallocatedAmount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string;
    readonly allocations: readonly PlannedInvoiceAllocation[];
    readonly creditUsages: readonly PlannedCreditUsage[];
    readonly receiptId: string;
    readonly receiptNumber: string;
    readonly overpaymentCreditId: string | null;
  }): Promise<PaymentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();

    // Decrement consumed customer credits and sync any linked OVERPAYMENT source payment
    for (const usage of input.creditUsages) {
      await tx.customerCredit.update({
        where: { id: usage.creditId },
        data: { remainingAmount: usage.nextRemainingAmount },
      });

      if (usage.sourceType === "OVERPAYMENT") {
        const sourceRows = await tx.$queryRaw<
          Array<{
            id: string;
            status: "POSTED" | "REVERSED";
            unallocated_amount: Prisma.Decimal;
          }>
        >`
          SELECT id, status, unallocated_amount
          FROM business.payments
          WHERE tenant_id = ${input.tenantId}::uuid
            AND id = ${usage.sourceId}::uuid
          FOR UPDATE
        `;
        const sourcePayment = sourceRows[0];
        if (!sourcePayment || sourcePayment.status !== "POSTED") {
          throw new ConflictDomainError(
            "Source overpayment payment is no longer posted.",
            "OVERPAYMENT_SOURCE_INVALID",
          );
        }
        const currentUnalloc = new Prisma.Decimal(sourcePayment.unallocated_amount).toFixed(4);
        if (compareDecimal(usage.amountUsed, currentUnalloc) > 0) {
          throw new ConflictDomainError(
            "Overpayment credit balance is no longer available.",
            "OVERPAYMENT_CREDIT_ALREADY_SPENT",
          );
        }
        await tx.payment.update({
          where: { id: sourcePayment.id },
          data: { unallocatedAmount: subtractMoney(currentUnalloc, usage.amountUsed, 4) },
        });
      }
    }

    await tx.payment.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        customerId: input.customerId,
        paymentNumber: input.paymentNumber,
        paymentMethod: input.paymentMethod,
        source: input.source,
        cashierSessionId: input.cashierSessionId,
        amount: input.amount,
        unallocatedAmount: input.unallocatedAmount,
        status: "POSTED",
        creditUsagesJson:
          input.creditUsages.length > 0
            ? (input.creditUsages as unknown as Prisma.InputJsonValue)
            : Prisma.JsonNull,
        paidAt: input.paidAt,
        referenceNo: input.referenceNo,
        notes: input.notes,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });

    for (const alloc of input.allocations) {
      await tx.paymentAllocation.create({
        data: {
          id: uuidv7(),
          tenantId: input.tenantId,
          paymentId: input.id,
          invoiceId: alloc.invoiceId,
          customerId: input.customerId,
          allocatedAmount: alloc.allocatedAmount,
        },
      });

      await tx.invoice.update({
        where: { id: alloc.invoiceId },
        data: {
          paidTotal: alloc.nextPaidTotal,
          outstandingAmount: alloc.nextOutstandingAmount,
          version: { increment: 1 },
        },
      });
    }

    await tx.receipt.create({
      data: {
        id: input.receiptId,
        tenantId: input.tenantId,
        paymentId: input.id,
        customerId: input.customerId,
        receiptNumber: input.receiptNumber,
        issuedAt: input.paidAt,
        amount: input.amount,
        notes: input.notes,
        issuedById: input.createdById,
      },
    });

    if (input.overpaymentCreditId && compareDecimal(input.unallocatedAmount, "0") > 0) {
      await tx.customerCredit.create({
        data: {
          id: input.overpaymentCreditId,
          tenantId: input.tenantId,
          customerId: input.customerId,
          sourceType: "OVERPAYMENT",
          sourceId: input.id,
          originalAmount: input.unallocatedAmount,
          remainingAmount: input.unallocatedAmount,
        },
      });
    }

    const reloaded = await this.findById(input.id);
    if (!reloaded) {
      throw new Error("Created payment could not be reloaded.");
    }
    return reloaded;
  }

  async lockPaymentForAllocation(
    tenantId: string,
    paymentId: string,
    targetInvoiceIds: readonly string[],
  ): Promise<LockedPaymentContext | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const headerRows = await tx.$queryRaw<Array<{ id: string; customer_id: string }>>`
      SELECT id, customer_id
      FROM business.payments
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${paymentId}::uuid
    `;
    const header = headerRows[0];
    if (!header) {
      return null;
    }

    // Lock per-customer first to keep global lock hierarchy acyclic across all payment flows
    const lockedCustomer = await this.lockCustomerForPayment(tenantId, header.customer_id);
    const invoiceById = await this.lockInvoicesForPayment(tenantId, targetInvoiceIds);

    const paymentRows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        branch_id: string;
        customer_id: string;
        payment_method: CustomerPaymentMethodValue;
        cashier_session_id: string | null;
        paid_at: Date;
        amount: Prisma.Decimal;
        unallocated_amount: Prisma.Decimal;
        status: "POSTED" | "REVERSED";
        credit_usages_json: Prisma.JsonValue | null;
      }>
    >`
      SELECT
        id,
        tenant_id,
        branch_id,
        customer_id,
        payment_method,
        cashier_session_id,
        paid_at,
        amount,
        unallocated_amount,
        status,
        credit_usages_json
      FROM business.payments
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${paymentId}::uuid
      FOR UPDATE
    `;
    const payment = paymentRows[0];
    if (!payment) {
      return null;
    }

    const creditRows = await tx.$queryRaw<
      Array<{
        id: string;
        original_amount: Prisma.Decimal;
        remaining_amount: Prisma.Decimal;
      }>
    >`
      SELECT id, original_amount, remaining_amount
      FROM business.customer_credits
      WHERE tenant_id = ${tenantId}::uuid
        AND source_type = 'OVERPAYMENT'::"business"."CustomerCreditSourceType"
        AND source_id = ${paymentId}::uuid
      FOR UPDATE
    `;
    const linkedCredit = creditRows[0] ?? null;

    return {
      payment: {
        id: payment.id,
        tenantId: payment.tenant_id,
        branchId: payment.branch_id,
        customerId: payment.customer_id,
        customerIsWalkIn: lockedCustomer.isWalkIn,
        paymentMethod: payment.payment_method,
        cashierSessionId: payment.cashier_session_id,
        paidAt: payment.paid_at,
        amount: new Prisma.Decimal(payment.amount).toFixed(2),
        unallocatedAmount: new Prisma.Decimal(payment.unallocated_amount).toFixed(2),
        status: payment.status,
        creditUsages: parseCreditUsagesJson(payment.credit_usages_json),
        allocations: [],
      },
      linkedOverpaymentCredit: linkedCredit
        ? {
            id: linkedCredit.id,
            originalAmount: new Prisma.Decimal(linkedCredit.original_amount).toFixed(2),
            remainingAmount: new Prisma.Decimal(linkedCredit.remaining_amount).toFixed(2),
          }
        : null,
      invoiceById,
    };
  }

  async applyAdditionalAllocations(input: {
    readonly tenantId: string;
    readonly paymentId: string;
    readonly customerId: string;
    readonly nextUnallocatedAmount: string;
    readonly linkedOverpaymentCreditId: string | null;
    readonly allocations: readonly PlannedInvoiceAllocation[];
  }): Promise<PaymentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();

    await tx.payment.update({
      where: { id: input.paymentId },
      data: { unallocatedAmount: input.nextUnallocatedAmount },
    });

    if (input.linkedOverpaymentCreditId) {
      await tx.customerCredit.update({
        where: { id: input.linkedOverpaymentCreditId },
        data: { remainingAmount: input.nextUnallocatedAmount },
      });
    }

    for (const alloc of input.allocations) {
      const allocationId = uuidv7();
      await tx.paymentAllocation.create({
        data: {
          id: allocationId,
          tenantId: input.tenantId,
          paymentId: input.paymentId,
          invoiceId: alloc.invoiceId,
          customerId: input.customerId,
          allocatedAmount: alloc.allocatedAmount,
        },
      });

      await tx.invoice.update({
        where: { id: alloc.invoiceId },
        data: {
          paidTotal: alloc.nextPaidTotal,
          outstandingAmount: alloc.nextOutstandingAmount,
          version: { increment: 1 },
        },
      });
    }

    const reloaded = await this.findById(input.paymentId);
    if (!reloaded) {
      throw new Error("Allocated payment could not be reloaded.");
    }
    return reloaded;
  }

  async lockPaymentForReversal(
    tenantId: string,
    paymentId: string,
  ): Promise<LockedPaymentContext | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const headerRows = await tx.$queryRaw<Array<{ id: string; customer_id: string }>>`
      SELECT id, customer_id
      FROM business.payments
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${paymentId}::uuid
    `;
    const header = headerRows[0];
    if (!header) {
      return null;
    }

    const lockedCustomer = await this.lockCustomerForPayment(tenantId, header.customer_id);

    const activeAllocRows = await tx.$queryRaw<
      Array<{ id: string; invoice_id: string; allocated_amount: Prisma.Decimal }>
    >`
      SELECT id, invoice_id, allocated_amount
      FROM business.payment_allocations
      WHERE tenant_id = ${tenantId}::uuid
        AND payment_id = ${paymentId}::uuid
        AND reversed_at IS NULL
      ORDER BY invoice_id ASC
      FOR UPDATE
    `;

    const invoiceById = await this.lockInvoicesForPayment(
      tenantId,
      activeAllocRows.map((a) => a.invoice_id),
    );

    const paymentRows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        branch_id: string;
        customer_id: string;
        payment_method: CustomerPaymentMethodValue;
        cashier_session_id: string | null;
        paid_at: Date;
        amount: Prisma.Decimal;
        unallocated_amount: Prisma.Decimal;
        status: "POSTED" | "REVERSED";
        credit_usages_json: Prisma.JsonValue | null;
      }>
    >`
      SELECT
        id,
        tenant_id,
        branch_id,
        customer_id,
        payment_method,
        cashier_session_id,
        paid_at,
        amount,
        unallocated_amount,
        status,
        credit_usages_json
      FROM business.payments
      WHERE tenant_id = ${tenantId}::uuid
        AND id = ${paymentId}::uuid
      FOR UPDATE
    `;
    const payment = paymentRows[0];
    if (!payment) {
      return null;
    }

    const creditRows = await tx.$queryRaw<
      Array<{
        id: string;
        original_amount: Prisma.Decimal;
        remaining_amount: Prisma.Decimal;
      }>
    >`
      SELECT id, original_amount, remaining_amount
      FROM business.customer_credits
      WHERE tenant_id = ${tenantId}::uuid
        AND source_type = 'OVERPAYMENT'::"business"."CustomerCreditSourceType"
        AND source_id = ${paymentId}::uuid
      FOR UPDATE
    `;
    const linkedCredit = creditRows[0] ?? null;

    return {
      payment: {
        id: payment.id,
        tenantId: payment.tenant_id,
        branchId: payment.branch_id,
        customerId: payment.customer_id,
        customerIsWalkIn: lockedCustomer.isWalkIn,
        paymentMethod: payment.payment_method,
        cashierSessionId: payment.cashier_session_id,
        paidAt: payment.paid_at,
        amount: new Prisma.Decimal(payment.amount).toFixed(2),
        unallocatedAmount: new Prisma.Decimal(payment.unallocated_amount).toFixed(2),
        status: payment.status,
        creditUsages: parseCreditUsagesJson(payment.credit_usages_json),
        allocations: activeAllocRows.map((a) => ({
          id: a.id,
          invoiceId: a.invoice_id,
          allocatedAmount: new Prisma.Decimal(a.allocated_amount).toFixed(2),
        })),
      },
      linkedOverpaymentCredit: linkedCredit
        ? {
            id: linkedCredit.id,
            originalAmount: new Prisma.Decimal(linkedCredit.original_amount).toFixed(2),
            remainingAmount: new Prisma.Decimal(linkedCredit.remaining_amount).toFixed(2),
          }
        : null,
      invoiceById,
    };
  }

  async applyPaymentReversal(input: {
    readonly tenantId: string;
    readonly paymentId: string;
    readonly reversedById: string;
    readonly reversalReason: string;
    readonly reversedAt: Date;
    readonly linkedOverpaymentCreditId: string | null;
    readonly creditUsagesToRestore: ReadonlyArray<PlannedCreditUsage>;
    readonly invoiceUpdates: ReadonlyArray<{
      readonly invoiceId: string;
      readonly allocationId: string;
      readonly nextPaidTotal: string;
      readonly nextOutstandingAmount: string;
    }>;
  }): Promise<PaymentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();

    for (const invUpdate of input.invoiceUpdates) {
      await tx.paymentAllocation.update({
        where: { id: invUpdate.allocationId },
        data: { reversedAt: input.reversedAt },
      });

      await tx.invoice.update({
        where: { id: invUpdate.invoiceId },
        data: {
          paidTotal: invUpdate.nextPaidTotal,
          outstandingAmount: invUpdate.nextOutstandingAmount,
          version: { increment: 1 },
        },
      });
    }

    if (input.linkedOverpaymentCreditId) {
      await tx.customerCredit.update({
        where: { id: input.linkedOverpaymentCreditId },
        data: { remainingAmount: "0.00" },
      });
    }

    for (const usage of input.creditUsagesToRestore) {
      const creditRows = await tx.$queryRaw<
        Array<{ id: string; remaining_amount: Prisma.Decimal }>
      >`
        SELECT id, remaining_amount
        FROM business.customer_credits
        WHERE tenant_id = ${input.tenantId}::uuid
          AND id = ${usage.creditId}::uuid
        FOR UPDATE
      `;
      const creditRow = creditRows[0];
      if (!creditRow) {
        throw new NotFoundDomainError("Consumed customer credit not found.", "CREDIT_NOT_FOUND");
      }
      const nextRemaining = addMoney(
        new Prisma.Decimal(creditRow.remaining_amount).toFixed(2),
        usage.amountUsed,
        2,
      );
      await tx.customerCredit.update({
        where: { id: creditRow.id },
        data: { remainingAmount: nextRemaining },
      });

      if (usage.sourceType === "OVERPAYMENT") {
        const sourceRows = await tx.$queryRaw<
          Array<{ id: string; unallocated_amount: Prisma.Decimal }>
        >`
          SELECT id, unallocated_amount
          FROM business.payments
          WHERE tenant_id = ${input.tenantId}::uuid
            AND id = ${usage.sourceId}::uuid
          FOR UPDATE
        `;
        const sourcePayment = sourceRows[0];
        if (sourcePayment) {
          const nextUnalloc = addMoney(
            new Prisma.Decimal(sourcePayment.unallocated_amount).toFixed(2),
            usage.amountUsed,
            2,
          );
          await tx.payment.update({
            where: { id: sourcePayment.id },
            data: { unallocatedAmount: nextUnalloc },
          });
        }
      }
    }

    await tx.payment.update({
      where: { id: input.paymentId },
      data: {
        status: "REVERSED",
        unallocatedAmount: "0.00",
        reversedAt: input.reversedAt,
        reversedById: input.reversedById,
        reversalReason: input.reversalReason,
      },
    });

    const reloaded = await this.findById(input.paymentId);
    if (!reloaded) {
      throw new Error("Reversed payment could not be reloaded.");
    }
    return reloaded;
  }

  private mapPayment(row: {
    id: string;
    tenantId: string;
    branchId: string;
    branch: { code: string; name: string };
    customerId: string;
    customer: { code: string; name: string };
    paymentNumber: string;
    paymentMethod: CustomerPaymentMethodValue;
    source: PaymentSourceValue;
    cashierSessionId: string | null;
    amount: Prisma.Decimal;
    unallocatedAmount: Prisma.Decimal;
    status: "POSTED" | "REVERSED";
    reversedAt: Date | null;
    reversedById: string | null;
    reversalReason: string | null;
    paidAt: Date;
    referenceNo: string | null;
    notes: string | null;
    createdById: string;
    receipts: Array<{ id: string; receiptNumber: string }>;
    createdAt: Date;
    updatedAt: Date;
    allocations: Array<{
      id: string;
      invoiceId: string;
      invoice: { invoiceNumber: string | null };
      allocatedAmount: Prisma.Decimal;
      reversedAt: Date | null;
      createdAt: Date;
    }>;
  }): PaymentRecord {
    const firstReceipt = row.receipts[0] ?? null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      customerId: row.customerId,
      customerCode: row.customer.code,
      customerName: row.customer.name,
      paymentNumber: row.paymentNumber,
      paymentMethod: row.paymentMethod,
      source: row.source,
      cashierSessionId: row.cashierSessionId,
      amount: row.amount.toFixed(2),
      unallocatedAmount: row.unallocatedAmount.toFixed(2),
      status: row.status,
      reversedAt: row.reversedAt,
      reversedById: row.reversedById,
      reversalReason: row.reversalReason,
      paidAt: row.paidAt,
      referenceNo: row.referenceNo,
      notes: row.notes,
      createdById: row.createdById,
      receiptId: firstReceipt?.id ?? null,
      receiptNumber: firstReceipt?.receiptNumber ?? null,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
      allocations: row.allocations.map((alloc) => ({
        id: alloc.id,
        invoiceId: alloc.invoiceId,
        invoiceNumber: alloc.invoice.invoiceNumber,
        allocatedAmount: alloc.allocatedAmount.toFixed(2),
        reversedAt: alloc.reversedAt,
        createdAt: alloc.createdAt,
      })),
    };
  }
}
