import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import { ConflictDomainError, NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma as PlatformPrisma } from "../../../generated/prisma-platform/client.js";
import {
  evaluateSubscriptionNotice,
  resolvePlatformPaymentInstructions,
  type BillingCycleValue,
  type SubscriptionInvoiceStatusValue,
  type SubscriptionPaymentMethodValue,
  type SubscriptionPaymentStatusValue,
} from "../../platform/domain/subscription-lifecycle.js";
import type {
  SubmitTenantPaymentProofInput,
  TenantBillingInvoiceRecord,
  TenantBillingOverviewRecord,
  TenantBillingRepositoryPort,
} from "../domain/tenant-billing.repository.js";

const TENANT_INVOICE_INCLUDE = {
  plan: { select: { code: true, name: true } },
  payments: {
    orderBy: [{ createdAt: "desc" as const }, { id: "desc" as const }],
  },
} satisfies PlatformPrisma.SubscriptionInvoiceInclude;

type TenantInvoicePayload = PlatformPrisma.SubscriptionInvoiceGetPayload<{
  include: typeof TENANT_INVOICE_INCLUDE;
}>;

function mapTenantInvoice(row: TenantInvoicePayload): TenantBillingInvoiceRecord {
  return {
    id: row.id,
    invoiceNumber: row.invoiceNumber,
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
    paidAt: row.paidAt,
    voidedAt: row.voidedAt,
    createdAt: row.createdAt,
    payments: row.payments.map((p) => ({
      id: p.id,
      invoiceId: p.invoiceId,
      amount: p.amount.toFixed(2),
      currency: p.currency,
      paymentMethod: p.paymentMethod as SubscriptionPaymentMethodValue,
      referenceNumber: p.referenceNumber,
      payerName: p.payerName,
      payerPhone: p.payerPhone,
      proofNote: p.proofNote,
      paidAt: p.paidAt,
      status: p.status as SubscriptionPaymentStatusValue,
      verifiedAt: p.verifiedAt,
      rejectionReason: p.rejectionReason,
      createdAt: p.createdAt,
    })),
  };
}

@Injectable()
export class PrismaTenantBillingRepository implements TenantBillingRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async getBillingOverview(
    tenantId: string,
    activeBranchesCount: number,
  ): Promise<TenantBillingOverviewRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const now = new Date();

      const [tenant, activeUsersCount, pendingInvitationsCount, invoiceRows] = await Promise.all([
        client.tenant.findUnique({
          where: { id: tenantId },
          include: {
            subscriptions: {
              where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] } },
              include: { plan: true },
              orderBy: [{ createdAt: "desc" }, { id: "desc" }],
              take: 1,
            },
          },
        }),
        client.tenantMembership.count({
          where: { tenantId, status: { in: ["ACTIVE", "INVITED"] } },
        }),
        client.staffInvitation.count({
          where: {
            tenantId,
            acceptedAt: null,
            revokedAt: null,
            expiresAt: { gt: now },
          },
        }),
        client.subscriptionInvoice.findMany({
          where: { tenantId },
          include: TENANT_INVOICE_INCLUDE,
          orderBy: [{ createdAt: "desc" }, { id: "desc" }],
          take: 25,
        }),
      ]);

      if (!tenant) {
        throw new NotFoundDomainError(`Tenant "${tenantId}" not found.`, "TENANT_NOT_FOUND");
      }

      const sub = tenant.subscriptions[0] ?? null;
      const notice = sub
        ? evaluateSubscriptionNotice(
            {
              status: sub.status as "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
              endsAt: sub.endsAt,
              gracePeriodDays: sub.gracePeriodDays,
              pastDueSince: sub.pastDueSince,
            },
            now,
          )
        : null;

      return {
        tenantId: tenant.id,
        tenantName: tenant.name,
        domainCode: tenant.domainCode,
        currency: tenant.defaultCurrency,
        currencyScale: tenant.currencyScale,
        subscription:
          sub && notice
            ? {
                id: sub.id,
                planCode: sub.plan.code,
                planName: sub.plan.name,
                monthlyPrice: sub.plan.monthlyPrice.toFixed(2),
                annualPrice: sub.plan.annualPrice ? sub.plan.annualPrice.toFixed(2) : null,
                status: sub.status as "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
                billingCycle: sub.billingCycle as BillingCycleValue,
                startsAt: sub.startsAt,
                endsAt: sub.endsAt,
                gracePeriodDays: sub.gracePeriodDays,
                pastDueSince: sub.pastDueSince,
                daysUntilExpiry: notice.daysUntilExpiry,
                graceDaysRemaining: notice.graceDaysRemaining,
                warningLevel: notice.warningLevel,
              }
            : null,
        usage: {
          activeUsersCount,
          pendingInvitationsCount,
          maxUsers: sub?.plan.maxUsers ?? null,
          activeBranchesCount,
          maxBranches: sub?.plan.maxBranches ?? null,
        },
        invoices: invoiceRows.map(mapTenantInvoice),
        paymentInstructions: resolvePlatformPaymentInstructions(),
      };
    });
  }

  async submitPaymentProof(
    input: SubmitTenantPaymentProofInput,
  ): Promise<TenantBillingInvoiceRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const lockedRows = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT id FROM platform.subscription_invoices
        WHERE id = ${input.invoiceId}::uuid AND tenant_id = ${input.tenantId}::uuid
        FOR UPDATE
      `;
      if (lockedRows.length === 0) {
        throw new NotFoundDomainError(
          `Subscription invoice "${input.invoiceId}" not found.`,
          "SUBSCRIPTION_INVOICE_NOT_FOUND",
        );
      }

      const invoice = await tx.subscriptionInvoice.findFirst({
        where: { id: input.invoiceId, tenantId: input.tenantId },
      });
      if (!invoice) {
        throw new NotFoundDomainError(
          `Subscription invoice "${input.invoiceId}" not found.`,
          "SUBSCRIPTION_INVOICE_NOT_FOUND",
        );
      }
      if (invoice.status === "PAID") {
        throw new ConflictDomainError(
          "This subscription invoice has already been paid.",
          "INVOICE_ALREADY_PAID",
        );
      }
      if (invoice.status === "VOID") {
        throw new ConflictDomainError(
          "Cannot submit payment proof for a voided subscription invoice.",
          "INVOICE_ALREADY_VOID",
        );
      }

      const existingPending = await tx.subscriptionPayment.findFirst({
        where: { invoiceId: invoice.id, status: "SUBMITTED" },
        select: { id: true },
      });
      if (existingPending) {
        throw new ConflictDomainError(
          "A payment proof is already pending verification for this invoice.",
          "PAYMENT_PROOF_ALREADY_PENDING",
        );
      }

      const payment = await tx.subscriptionPayment.create({
        data: {
          id: uuidv7(),
          invoiceId: invoice.id,
          tenantId: input.tenantId,
          amount: invoice.amount,
          currency: invoice.currency,
          paymentMethod: input.paymentMethod,
          referenceNumber: input.referenceNumber,
          payerName: input.payerName ?? null,
          payerPhone: input.payerPhone ?? null,
          proofNote: input.proofNote ?? null,
          paidAt: input.paidAt,
          status: "SUBMITTED",
          submittedByUserId: input.submittedByUserId,
        },
      });

      const updated = await tx.subscriptionInvoice.update({
        where: { id: invoice.id },
        data: { status: "PENDING_VERIFICATION" },
        include: TENANT_INVOICE_INCLUDE,
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.submittedByUserId,
          targetTenantId: input.tenantId,
          action: "TENANT_BILLING_PAYMENT_PROOF_SUBMITTED",
          metadata: (sanitizeAuditObject({
            invoiceId: invoice.id,
            invoiceNumber: invoice.invoiceNumber,
            paymentId: payment.id,
            paymentMethod: input.paymentMethod,
            referenceNumber: input.referenceNumber,
            amount: invoice.amount.toFixed(2),
            currency: invoice.currency,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId,
        },
      });

      return mapTenantInvoice(updated);
    });
  }
}
