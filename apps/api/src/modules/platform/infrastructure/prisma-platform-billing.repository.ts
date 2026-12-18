import { Injectable, Logger } from "@nestjs/common";
import { roundMoney } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma as PlatformPrisma } from "../../../generated/prisma-platform/client.js";
import type {
  BillingInvoicesSummary,
  ConfirmSubmittedPaymentInput,
  IssueBillingInvoiceInput,
  LifecycleSweepResult,
  LifecycleSweepTransitionItem,
  ListBillingInvoicesFilter,
  PlatformBillingRepositoryPort,
  PlatformSubscriptionInvoiceRecord,
  PlatformSubscriptionPaymentRecord,
  RecordConfirmedPaymentInput,
  RejectSubmittedPaymentInput,
  VoidBillingInvoiceInput,
} from "../domain/platform-billing.repository.js";
import type { SubscriptionStatusValue, TenantStatusValue } from "../domain/platform.repository.js";
import {
  addBillingCycle,
  addUtcDays,
  determineLifecycleTransition,
  resolvePlanCycleAmount,
  type BillingCycleValue,
  type SubscriptionInvoiceStatusValue,
  type SubscriptionPaymentMethodValue,
  type SubscriptionPaymentStatusValue,
} from "../domain/subscription-lifecycle.js";

const BILLING_INVOICE_SEQ_LOCK_KEY = 721_006;

const INVOICE_INCLUDE = {
  tenant: { select: { name: true, domainCode: true, status: true } },
  plan: { select: { code: true, name: true } },
  payments: {
    include: {
      submittedByUser: { select: { email: true } },
      verifiedByUser: { select: { email: true } },
    },
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  },
} satisfies PlatformPrisma.SubscriptionInvoiceInclude;

type InvoiceWithRelations = PlatformPrisma.SubscriptionInvoiceGetPayload<{
  include: typeof INVOICE_INCLUDE;
}>;

function mapPayment(
  row: InvoiceWithRelations["payments"][number],
): PlatformSubscriptionPaymentRecord {
  return {
    id: row.id,
    invoiceId: row.invoiceId,
    tenantId: row.tenantId,
    amount: row.amount.toFixed(2),
    currency: row.currency,
    paymentMethod: row.paymentMethod as SubscriptionPaymentMethodValue,
    referenceNumber: row.referenceNumber,
    payerName: row.payerName,
    payerPhone: row.payerPhone,
    proofNote: row.proofNote,
    paidAt: row.paidAt,
    status: row.status as SubscriptionPaymentStatusValue,
    submittedByUserId: row.submittedByUserId,
    submittedByEmail: row.submittedByUser?.email ?? null,
    verifiedByUserId: row.verifiedByUserId,
    verifiedByEmail: row.verifiedByUser?.email ?? null,
    verifiedAt: row.verifiedAt,
    rejectionReason: row.rejectionReason,
    createdAt: row.createdAt,
  };
}

function mapInvoice(row: InvoiceWithRelations): PlatformSubscriptionInvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
    tenantId: row.tenantId,
    tenantName: row.tenant.name,
    tenantDomainCode: row.tenant.domainCode,
    tenantStatus: row.tenant.status as TenantStatusValue,
    subscriptionId: row.subscriptionId,
    planId: row.planId,
    planCode: row.plan.code,
    planName: row.plan.name,
    billingCycle: row.billingCycle as BillingCycleValue,
    currency: row.currency,
    amount: row.amount.toFixed(2),
    periodStart: row.periodStart,
    periodEnd: row.periodEnd,
    dueDate: row.dueDate,
    status: row.status as SubscriptionInvoiceStatusValue,
    notes: row.notes,
    issuedByUserId: row.issuedByUserId,
    paidAt: row.paidAt,
    voidedAt: row.voidedAt,
    createdAt: row.createdAt,
    payments: row.payments.map(mapPayment),
  };
}

@Injectable()
export class PrismaPlatformBillingRepository implements PlatformBillingRepositoryPort {
  private readonly logger = new Logger(PrismaPlatformBillingRepository.name);

  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listInvoices(filter: ListBillingInvoicesFilter): Promise<{
    readonly items: readonly PlatformSubscriptionInvoiceRecord[];
    readonly totalItems: number;
    readonly summary: BillingInvoicesSummary;
  }> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const search = filter.search?.trim();
      const where: PlatformPrisma.SubscriptionInvoiceWhereInput = {
        ...(filter.tenantId ? { tenantId: filter.tenantId } : {}),
        ...(filter.status ? { status: filter.status } : {}),
        ...(search
          ? {
              OR: [
                { invoiceNumber: { contains: search, mode: "insensitive" } },
                { tenant: { name: { contains: search, mode: "insensitive" } } },
                { tenant: { domainCode: { contains: search, mode: "insensitive" } } },
                {
                  payments: {
                    some: { referenceNumber: { contains: search, mode: "insensitive" } },
                  },
                },
              ],
            }
          : {}),
      };

      const thirtyDaysAgo = new Date(Date.now() - 30 * 24 * 60 * 60 * 1000);
      const [rows, totalItems, pendingVerificationCount, openCount, overdueCount, paid30dAgg] =
        await Promise.all([
          client.subscriptionInvoice.findMany({
            where,
            include: INVOICE_INCLUDE,
            orderBy: [{ createdAt: filter.sortOrder }, { id: "desc" }],
            skip: (filter.page - 1) * filter.limit,
            take: filter.limit,
          }),
          client.subscriptionInvoice.count({ where }),
          client.subscriptionPayment.count({ where: { status: "SUBMITTED" } }),
          client.subscriptionInvoice.count({ where: { status: "OPEN" } }),
          client.subscriptionInvoice.count({ where: { status: "OVERDUE" } }),
          client.subscriptionPayment.aggregate({
            where: { status: "CONFIRMED", verifiedAt: { gte: thirtyDaysAgo } },
            _sum: { amount: true },
          }),
        ]);

      return {
        items: rows.map(mapInvoice),
        totalItems,
        summary: {
          pendingVerificationCount,
          openCount,
          overdueCount,
          paidLast30DaysAmount: paid30dAgg._sum.amount
            ? roundMoney(paid30dAgg._sum.amount.toString(), 2)
            : "0.00",
        },
      };
    });
  }

  async issueInvoice(input: IssueBillingInvoiceInput): Promise<PlatformSubscriptionInvoiceRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.$executeRaw`SELECT pg_advisory_xact_lock(${BILLING_INVOICE_SEQ_LOCK_KEY})`;

      const tenant = await tx.tenant.findUnique({
        where: { id: input.tenantId },
        include: {
          subscriptions: {
            include: { plan: true },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
          },
        },
      });
      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${input.tenantId}" not found.`, "TENANT_NOT_FOUND");
      }

      const currentSub = tenant.subscriptions[0] ?? null;
      const targetPlan = input.planCode
        ? await tx.subscriptionPlan.findUnique({ where: { code: input.planCode } })
        : (currentSub?.plan ?? null);

      if (!targetPlan || !targetPlan.isActive) {
        throw new NotFoundDomainError(
          `Active subscription plan "${input.planCode ?? ""}" not found.`,
          "PLAN_NOT_FOUND",
        );
      }

      const now = new Date();
      let subscriptionId = currentSub?.id ?? null;
      if (!subscriptionId) {
        const createdSub = await tx.subscription.create({
          data: {
            id: uuidv7(),
            tenantId: tenant.id,
            planId: targetPlan.id,
            status: tenant.status === "SUSPENDED" ? "SUSPENDED" : "ACTIVE",
            billingCycle: input.billingCycle,
            startsAt: now,
            endsAt: addBillingCycle(now, input.billingCycle),
          },
        });
        subscriptionId = createdSub.id;
      }

      const defaultPeriodStart =
        currentSub?.endsAt && currentSub.endsAt.getTime() > now.getTime() ? currentSub.endsAt : now;
      const periodStart = input.periodStart ?? defaultPeriodStart;
      const periodEnd = input.periodEnd ?? addBillingCycle(periodStart, input.billingCycle);
      if (periodEnd.getTime() <= periodStart.getTime()) {
        throw new ValidationDomainError(
          "Invoice periodEnd must be strictly after periodStart.",
          "INVALID_BILLING_PERIOD",
        );
      }

      const dueDate = addUtcDays(now, input.dueDays);
      const amount =
        input.amount ??
        resolvePlanCycleAmount(
          targetPlan.monthlyPrice.toFixed(2),
          targetPlan.annualPrice ? targetPlan.annualPrice.toFixed(2) : null,
          input.billingCycle,
        );

      const yearMonth = `${now.getUTCFullYear()}${String(now.getUTCMonth() + 1).padStart(2, "0")}`;
      const prefix = `SUB-${yearMonth}-`;
      const existingCount = await tx.subscriptionInvoice.count({
        where: { invoiceNumber: { startsWith: prefix } },
      });
      const invoiceNumber = `${prefix}${String(existingCount + 1).padStart(4, "0")}`;

      const created = await tx.subscriptionInvoice.create({
        data: {
          id: uuidv7(),
          invoiceNumber,
          tenantId: tenant.id,
          subscriptionId,
          planId: targetPlan.id,
          billingCycle: input.billingCycle,
          currency: tenant.defaultCurrency,
          amount,
          periodStart,
          periodEnd,
          dueDate,
          status: "OPEN",
          notes: input.notes ?? null,
          issuedByUserId: input.actorUserId,
        },
        include: INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: tenant.id,
          action: "PLATFORM_BILLING_INVOICE_ISSUED",
          metadata: (sanitizeAuditObject({
            invoiceId: created.id,
            invoiceNumber: created.invoiceNumber,
            planCode: targetPlan.code,
            billingCycle: input.billingCycle,
            amount,
            currency: tenant.defaultCurrency,
            periodStart: periodStart.toISOString(),
            periodEnd: periodEnd.toISOString(),
            dueDate: dueDate.toISOString(),
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return mapInvoice(created);
    });
  }

  async voidInvoice(input: VoidBillingInvoiceInput): Promise<PlatformSubscriptionInvoiceRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const existing = await tx.subscriptionInvoice.findUnique({
        where: { id: input.invoiceId },
      });
      if (!existing) {
        throw new NotFoundDomainError(
          `Subscription invoice "${input.invoiceId}" not found.`,
          "SUBSCRIPTION_INVOICE_NOT_FOUND",
        );
      }
      if (existing.status === "PAID") {
        throw new ConflictDomainError(
          "Paid subscription invoices are immutable and cannot be voided.",
          "INVOICE_ALREADY_PAID",
        );
      }
      if (existing.status === "VOID") {
        throw new ConflictDomainError(
          "Subscription invoice is already voided.",
          "INVOICE_ALREADY_VOID",
        );
      }

      const now = new Date();
      await tx.subscriptionPayment.updateMany({
        where: { invoiceId: existing.id, status: "SUBMITTED" },
        data: {
          status: "REJECTED",
          verifiedByUserId: input.actorUserId,
          verifiedAt: now,
          rejectionReason: `Invoice voided: ${input.reason}`,
        },
      });

      const updated = await tx.subscriptionInvoice.update({
        where: { id: existing.id },
        data: {
          status: "VOID",
          voidedAt: now,
          notes: existing.notes
            ? `${existing.notes} | Voided: ${input.reason}`.slice(0, 500)
            : `Voided: ${input.reason}`.slice(0, 500),
        },
        include: INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: existing.tenantId,
          action: "PLATFORM_BILLING_INVOICE_VOIDED",
          metadata: (sanitizeAuditObject({
            invoiceId: existing.id,
            invoiceNumber: existing.invoiceNumber,
            previousStatus: existing.status,
            reason: input.reason,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return mapInvoice(updated);
    });
  }

  private async activateSubscriptionAfterPaidInvoice(
    tx: PlatformPrisma.TransactionClient,
    invoice: {
      readonly id: string;
      readonly invoiceNumber: string;
      readonly tenantId: string;
      readonly subscriptionId: string;
      readonly planId: string;
      readonly billingCycle: string;
      readonly periodStart: Date;
      readonly periodEnd: Date;
    },
    now: Date,
  ): Promise<void> {
    const existingSub = await tx.subscription.findUnique({
      where: { id: invoice.subscriptionId },
    });

    if (existingSub && existingSub.status !== "CANCELLED") {
      const nextEndsAt =
        existingSub.endsAt && existingSub.endsAt.getTime() > invoice.periodEnd.getTime()
          ? existingSub.endsAt
          : invoice.periodEnd;
      await tx.subscription.update({
        where: { id: existingSub.id },
        data: {
          planId: invoice.planId,
          billingCycle: invoice.billingCycle as BillingCycleValue,
          status: "ACTIVE",
          endsAt: nextEndsAt,
          pastDueSince: null,
          suspendedAt: null,
        },
      });
    } else {
      await tx.subscription.updateMany({
        where: {
          tenantId: invoice.tenantId,
          status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] },
        },
        data: { status: "CANCELLED", endsAt: now },
      });
      await tx.subscription.create({
        data: {
          id: uuidv7(),
          tenantId: invoice.tenantId,
          planId: invoice.planId,
          billingCycle: invoice.billingCycle as BillingCycleValue,
          status: "ACTIVE",
          startsAt: invoice.periodStart,
          endsAt: invoice.periodEnd,
        },
      });
    }

    await tx.tenant.update({
      where: { id: invoice.tenantId },
      data: { status: "ACTIVE" },
    });
  }

  async recordConfirmedPayment(input: RecordConfirmedPaymentInput): Promise<{
    readonly invoice: PlatformSubscriptionInvoiceRecord;
    readonly affectedTenantId: string;
  }> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM platform.subscription_invoices WHERE id = ${input.invoiceId}::uuid FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        throw new NotFoundDomainError(
          `Subscription invoice "${input.invoiceId}" not found.`,
          "SUBSCRIPTION_INVOICE_NOT_FOUND",
        );
      }

      const invoice = await tx.subscriptionInvoice.findUnique({
        where: { id: input.invoiceId },
      });
      if (!invoice) {
        throw new NotFoundDomainError(
          `Subscription invoice "${input.invoiceId}" not found.`,
          "SUBSCRIPTION_INVOICE_NOT_FOUND",
        );
      }
      if (invoice.status === "PAID") {
        throw new ConflictDomainError(
          "Subscription invoice is already marked PAID.",
          "INVOICE_ALREADY_PAID",
        );
      }
      if (invoice.status === "VOID") {
        throw new ConflictDomainError(
          "Cannot record payment on a voided subscription invoice.",
          "INVOICE_ALREADY_VOID",
        );
      }

      const now = new Date();
      const payment = await tx.subscriptionPayment.create({
        data: {
          id: uuidv7(),
          invoiceId: invoice.id,
          tenantId: invoice.tenantId,
          amount: invoice.amount,
          currency: invoice.currency,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          payerName: input.payerName ?? null,
          payerPhone: input.payerPhone ?? null,
          proofNote: input.proofNote ?? null,
          paidAt: input.paidAt,
          status: "CONFIRMED",
          submittedByUserId: input.actorUserId,
          verifiedByUserId: input.actorUserId,
          verifiedAt: now,
        },
      });

      await this.activateSubscriptionAfterPaidInvoice(tx, invoice, now);

      const updatedInvoice = await tx.subscriptionInvoice.update({
        where: { id: invoice.id },
        data: { status: "PAID", paidAt: now },
        include: INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: invoice.tenantId,
          action: "PLATFORM_BILLING_PAYMENT_CONFIRMED",
          metadata: (sanitizeAuditObject({
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            paymentId: payment.id,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber,
            amount: invoice.amount.toFixed(2),
            currency: invoice.currency,
            extendedEndsAt: invoice.periodEnd.toISOString(),
            directRecord: true,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return {
        invoice: mapInvoice(updatedInvoice),
        affectedTenantId: invoice.tenantId,
      };
    });
  }

  async confirmSubmittedPayment(input: ConfirmSubmittedPaymentInput): Promise<{
    readonly invoice: PlatformSubscriptionInvoiceRecord;
    readonly affectedTenantId: string;
  }> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: input.paymentId },
      });
      if (!payment) {
        throw new NotFoundDomainError(
          `Subscription payment "${input.paymentId}" not found.`,
          "SUBSCRIPTION_PAYMENT_NOT_FOUND",
        );
      }

      await tx.$queryRaw`
        SELECT id FROM platform.subscription_invoices WHERE id = ${payment.invoiceId}::uuid FOR UPDATE
      `;

      const lockedPayment = await tx.subscriptionPayment.findUnique({
        where: { id: input.paymentId },
      });
      const invoice = await tx.subscriptionInvoice.findUnique({
        where: { id: payment.invoiceId },
      });
      if (!lockedPayment || !invoice) {
        throw new NotFoundDomainError(
          `Subscription payment "${input.paymentId}" not found.`,
          "SUBSCRIPTION_PAYMENT_NOT_FOUND",
        );
      }
      if (lockedPayment.status !== "SUBMITTED") {
        throw new ConflictDomainError(
          `Payment is already "${lockedPayment.status}" and cannot be confirmed again.`,
          "PAYMENT_NOT_PENDING",
        );
      }
      if (invoice.status === "PAID" || invoice.status === "VOID") {
        throw new ConflictDomainError(
          `Invoice "${invoice.invoiceNumber}" is "${invoice.status}" and cannot be confirmed.`,
          "INVOICE_NOT_PAYABLE",
        );
      }

      const now = new Date();
      await tx.subscriptionPayment.update({
        where: { id: lockedPayment.id },
        data: {
          status: "CONFIRMED",
          verifiedByUserId: input.actorUserId,
          verifiedAt: now,
          ...(input.note
            ? {
                proofNote: lockedPayment.proofNote
                  ? `${lockedPayment.proofNote} | Verified: ${input.note}`.slice(0, 500)
                  : `Verified: ${input.note}`.slice(0, 500),
              }
            : {}),
        },
      });

      await this.activateSubscriptionAfterPaidInvoice(tx, invoice, now);

      const updatedInvoice = await tx.subscriptionInvoice.update({
        where: { id: invoice.id },
        data: { status: "PAID", paidAt: now },
        include: INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: invoice.tenantId,
          action: "PLATFORM_BILLING_PAYMENT_CONFIRMED",
          metadata: (sanitizeAuditObject({
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            paymentId: lockedPayment.id,
            paymentMethod: lockedPayment.paymentMethod,
            referenceNumber: lockedPayment.referenceNumber,
            amount: lockedPayment.amount.toFixed(2),
            currency: lockedPayment.currency,
            extendedEndsAt: invoice.periodEnd.toISOString(),
            directRecord: false,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return {
        invoice: mapInvoice(updatedInvoice),
        affectedTenantId: invoice.tenantId,
      };
    });
  }

  async rejectSubmittedPayment(
    input: RejectSubmittedPaymentInput,
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const payment = await tx.subscriptionPayment.findUnique({
        where: { id: input.paymentId },
      });
      if (!payment) {
        throw new NotFoundDomainError(
          `Subscription payment "${input.paymentId}" not found.`,
          "SUBSCRIPTION_PAYMENT_NOT_FOUND",
        );
      }

      await tx.$queryRaw`
        SELECT id FROM platform.subscription_invoices WHERE id = ${payment.invoiceId}::uuid FOR UPDATE
      `;

      const lockedPayment = await tx.subscriptionPayment.findUnique({
        where: { id: input.paymentId },
      });
      const invoice = await tx.subscriptionInvoice.findUnique({
        where: { id: payment.invoiceId },
      });
      if (!lockedPayment || !invoice) {
        throw new NotFoundDomainError(
          `Subscription payment "${input.paymentId}" not found.`,
          "SUBSCRIPTION_PAYMENT_NOT_FOUND",
        );
      }
      if (lockedPayment.status !== "SUBMITTED") {
        throw new ConflictDomainError(
          `Payment is already "${lockedPayment.status}" and cannot be rejected.`,
          "PAYMENT_NOT_PENDING",
        );
      }

      const now = new Date();
      await tx.subscriptionPayment.update({
        where: { id: lockedPayment.id },
        data: {
          status: "REJECTED",
          verifiedByUserId: input.actorUserId,
          verifiedAt: now,
          rejectionReason: input.rejectionReason,
        },
      });

      const revertedStatus: SubscriptionInvoiceStatusValue =
        invoice.dueDate.getTime() < now.getTime() ? "OVERDUE" : "OPEN";

      const updatedInvoice = await tx.subscriptionInvoice.update({
        where: { id: invoice.id },
        data: {
          status: invoice.status === "PENDING_VERIFICATION" ? revertedStatus : invoice.status,
        },
        include: INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: invoice.tenantId,
          action: "PLATFORM_BILLING_PAYMENT_REJECTED",
          metadata: (sanitizeAuditObject({
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            paymentId: lockedPayment.id,
            referenceNumber: lockedPayment.referenceNumber,
            rejectionReason: input.rejectionReason,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return mapInvoice(updatedInvoice);
    });
  }

  async runLifecycleSweep(input: {
    readonly dryRun: boolean;
    readonly actorUserId: string | null;
    readonly trigger: "MANUAL" | "SCHEDULED";
    readonly requestId: string;
  }): Promise<{
    readonly result: LifecycleSweepResult;
    readonly affectedTenantIds: readonly string[];
  }> {
    const now = new Date();
    const sweepOutcome = await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const candidates = await tx.subscription.findMany({
        where: {
          status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] },
          endsAt: { not: null },
        },
        include: {
          tenant: { select: { id: true, name: true, domainCode: true, status: true } },
        },
        orderBy: [{ endsAt: "asc" }, { id: "asc" }],
      });

      const overdueInvoiceCount = await tx.subscriptionInvoice.count({
        where: { status: "OPEN", dueDate: { lt: now } },
      });

      const transitions: LifecycleSweepTransitionItem[] = [];
      const pastDueSubIds: string[] = [];
      const pastDueTenantIds: string[] = [];
      const suspendSubIds: string[] = [];
      const suspendTenantIds: string[] = [];

      for (const sub of candidates) {
        const action = determineLifecycleTransition(
          {
            status: sub.status as SubscriptionStatusValue,
            endsAt: sub.endsAt,
            gracePeriodDays: sub.gracePeriodDays,
            pastDueSince: sub.pastDueSince,
          },
          now,
        );
        if (action === "MARK_PAST_DUE") {
          pastDueSubIds.push(sub.id);
          pastDueTenantIds.push(sub.tenantId);
          transitions.push({
            tenantId: sub.tenantId,
            tenantName: sub.tenant.name,
            domainCode: sub.tenant.domainCode,
            subscriptionId: sub.id,
            previousStatus: sub.status as SubscriptionStatusValue,
            nextStatus: "PAST_DUE",
            endsAt: sub.endsAt,
            gracePeriodDays: sub.gracePeriodDays,
          });
        } else if (action === "SUSPEND") {
          suspendSubIds.push(sub.id);
          suspendTenantIds.push(sub.tenantId);
          transitions.push({
            tenantId: sub.tenantId,
            tenantName: sub.tenant.name,
            domainCode: sub.tenant.domainCode,
            subscriptionId: sub.id,
            previousStatus: sub.status as SubscriptionStatusValue,
            nextStatus: "SUSPENDED",
            endsAt: sub.endsAt,
            gracePeriodDays: sub.gracePeriodDays,
          });
        }
      }

      if (!input.dryRun) {
        if (overdueInvoiceCount > 0) {
          await tx.subscriptionInvoice.updateMany({
            where: { status: "OPEN", dueDate: { lt: now } },
            data: { status: "OVERDUE" },
          });
        }

        if (pastDueSubIds.length > 0) {
          await tx.subscription.updateMany({
            where: { id: { in: pastDueSubIds } },
            data: { status: "PAST_DUE", pastDueSince: now },
          });
          await tx.tenant.updateMany({
            where: { id: { in: pastDueTenantIds } },
            data: { status: "PAST_DUE" },
          });
        }

        if (suspendSubIds.length > 0) {
          await tx.subscription.updateMany({
            where: { id: { in: suspendSubIds } },
            data: { status: "SUSPENDED", suspendedAt: now },
          });
          await tx.tenant.updateMany({
            where: { id: { in: suspendTenantIds } },
            data: { status: "SUSPENDED" },
          });
          await tx.authRefreshToken.updateMany({
            where: { tenantId: { in: suspendTenantIds }, revokedAt: null },
            data: { revokedAt: now },
          });
        }

        await tx.platformAuditLog.create({
          data: {
            id: uuidv7(),
            actorUserId: input.actorUserId,
            targetTenantId: null,
            action: "PLATFORM_LIFECYCLE_SWEEP_EXECUTED",
            metadata: (sanitizeAuditObject({
              trigger: input.trigger,
              scannedSubscriptionsCount: candidates.length,
              markedPastDueCount: pastDueSubIds.length,
              suspendedCount: suspendSubIds.length,
              markedOverdueInvoicesCount: overdueInvoiceCount,
              affectedTenantIds: [...new Set([...pastDueTenantIds, ...suspendTenantIds])],
            }) ?? {}) as PlatformPrisma.InputJsonValue,
            requestId: input.requestId,
          },
        });
      }

      return {
        result: {
          dryRun: input.dryRun,
          evaluatedAt: now,
          scannedSubscriptionsCount: candidates.length,
          markedPastDueCount: pastDueSubIds.length,
          suspendedCount: suspendSubIds.length,
          markedOverdueInvoicesCount: overdueInvoiceCount,
          transitions,
        },
        suspendTenantIds,
        affectedTenantIds: [...new Set([...pastDueTenantIds, ...suspendTenantIds])],
      };
    });

    if (!input.dryRun && sweepOutcome.suspendTenantIds.length > 0) {
      for (const tenantId of sweepOutcome.suspendTenantIds) {
        try {
          await this.unitOfWork.runInTenantTransaction(
            {
              actorType: "SYSTEM",
              tenantId,
              actorId: input.actorUserId ?? "system:billing-sweep",
              requestId: input.requestId,
            },
            async () => {
              const businessTx = this.unitOfWork.getActiveTransaction();
              await businessTx.customerRefreshToken.updateMany({
                where: { tenantId, revokedAt: null },
                data: { revokedAt: now },
              });
            },
          );
        } catch (error) {
          const reason =
            error instanceof Error
              ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
              : "UnknownError";
          this.logger.warn(
            `Skipped customer_refresh_tokens revocation during lifecycle suspension [tenantId=${tenantId}, requestId=${input.requestId}, reason=${reason}]`,
          );
        }
      }
    }

    return {
      result: sweepOutcome.result,
      affectedTenantIds: sweepOutcome.affectedTenantIds,
    };
  }
}
