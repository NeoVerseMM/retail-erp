import { Inject, Injectable, Optional } from "@nestjs/common";
import { roundMoney, toDecimal, type PaginationMeta } from "@retail-erp/shared-utils";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import { TenantCacheService } from "../../../common/infrastructure/cache/tenant-cache.service.js";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import { PlatformService } from "./platform.service.js";
import {
  PLATFORM_BILLING_REPOSITORY_PORT,
  type BillingInvoicesSummary,
  type LifecycleSweepResult,
  type ListBillingInvoicesFilter,
  type PlatformBillingRepositoryPort,
  type PlatformSubscriptionInvoiceRecord,
} from "../domain/platform-billing.repository.js";
import {
  DEFAULT_INVOICE_DUE_DAYS,
  type BillingCycleValue,
  type SubscriptionPaymentMethodValue,
} from "../domain/subscription-lifecycle.js";

@Injectable()
export class PlatformBillingService {
  constructor(
    @Inject(PLATFORM_BILLING_REPOSITORY_PORT)
    private readonly billingRepo: PlatformBillingRepositoryPort,
    private readonly tenantConnectionManager: TenantConnectionManager,
    private readonly platformService: PlatformService,
    @Optional() private readonly sessionVerifier?: AuthSessionVerifierAdapter,
    @Optional() private readonly tenantCache?: TenantCacheService,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  private async invalidateTenantCaches(tenantId: string): Promise<void> {
    this.sessionVerifier?.invalidateTenant(tenantId);
    this.tenantConnectionManager.invalidateTenant(tenantId);
    this.tenantCalendar?.invalidateTenant(tenantId);
    if (this.tenantCache) {
      await this.tenantCache
        .invalidateTenantRef(
          tenantId,
          "brands:active",
          "brands:all",
          "categories:active",
          "categories:all",
          "units:all",
          "permissions:v1",
        )
        .catch(() => undefined);
    }
  }

  async listInvoices(filter: ListBillingInvoicesFilter): Promise<{
    readonly data: readonly PlatformSubscriptionInvoiceRecord[];
    readonly meta: PaginationMeta;
    readonly summary: BillingInvoicesSummary;
  }> {
    const result = await this.billingRepo.listInvoices(filter);
    return {
      data: result.items,
      meta: buildPaginationMeta(filter.page, filter.limit, result.totalItems),
      summary: result.summary,
    };
  }

  async issueInvoice(
    principal: PlatformAdminPrincipal,
    input: {
      readonly tenantId: string;
      readonly planCode?: string;
      readonly billingCycle: BillingCycleValue;
      readonly amount?: string;
      readonly periodStart?: string;
      readonly periodEnd?: string;
      readonly dueDays?: number;
      readonly notes?: string;
    },
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    let normalizedAmount: string | undefined;
    if (input.amount !== undefined && input.amount.trim() !== "") {
      let dec;
      try {
        dec = toDecimal(input.amount);
      } catch {
        throw new ValidationDomainError(
          "amount must be a valid positive decimal string.",
          "INVALID_DECIMAL",
        );
      }
      if (dec.lte(0)) {
        throw new ValidationDomainError(
          "Invoice amount must be greater than zero.",
          "INVALID_AMOUNT",
        );
      }
      normalizedAmount = roundMoney(dec, 2);
    }

    const periodStart = input.periodStart ? new Date(input.periodStart) : undefined;
    if (periodStart && Number.isNaN(periodStart.getTime())) {
      throw new ValidationDomainError("Invalid periodStart timestamp.", "INVALID_DATE");
    }
    const periodEnd = input.periodEnd ? new Date(input.periodEnd) : undefined;
    if (periodEnd && Number.isNaN(periodEnd.getTime())) {
      throw new ValidationDomainError("Invalid periodEnd timestamp.", "INVALID_DATE");
    }

    const dueDays = input.dueDays ?? DEFAULT_INVOICE_DUE_DAYS;
    if (!Number.isInteger(dueDays) || dueDays < 0 || dueDays > 90) {
      throw new ValidationDomainError(
        "dueDays must be an integer between 0 and 90.",
        "INVALID_DUE_DAYS",
      );
    }

    if (input.planCode?.trim()) {
      await this.platformService.assertPlanFitsCurrentUsage(
        principal,
        input.tenantId,
        input.planCode,
      );
    }

    return this.billingRepo.issueInvoice({
      tenantId: input.tenantId,
      ...(input.planCode ? { planCode: input.planCode.trim().toLowerCase() } : {}),
      billingCycle: input.billingCycle,
      ...(normalizedAmount !== undefined ? { amount: normalizedAmount } : {}),
      ...(periodStart ? { periodStart } : {}),
      ...(periodEnd ? { periodEnd } : {}),
      dueDays,
      ...(input.notes?.trim() ? { notes: input.notes.trim() } : {}),
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async voidInvoice(
    principal: PlatformAdminPrincipal,
    invoiceId: string,
    reason: string,
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    const trimmedReason = reason.trim();
    if (trimmedReason.length < 3) {
      throw new ValidationDomainError(
        "Void reason must be at least 3 characters.",
        "VOID_REASON_REQUIRED",
      );
    }
    return this.billingRepo.voidInvoice({
      invoiceId,
      reason: trimmedReason,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async recordConfirmedPayment(
    principal: PlatformAdminPrincipal,
    invoiceId: string,
    input: {
      readonly paymentMethod: SubscriptionPaymentMethodValue;
      readonly referenceNumber: string;
      readonly payerName?: string;
      readonly payerPhone?: string;
      readonly proofNote?: string;
      readonly paidAt?: string;
    },
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    const referenceNumber = input.referenceNumber.trim();
    if (referenceNumber.length < 2) {
      throw new ValidationDomainError(
        "Payment referenceNumber is required.",
        "REFERENCE_NUMBER_REQUIRED",
      );
    }
    const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) {
      throw new ValidationDomainError("Invalid paidAt timestamp.", "INVALID_DATE");
    }

    const { invoice, affectedTenantId } = await this.billingRepo.recordConfirmedPayment({
      invoiceId,
      paymentMethod: input.paymentMethod,
      referenceNumber,
      ...(input.payerName?.trim() ? { payerName: input.payerName.trim() } : {}),
      ...(input.payerPhone?.trim() ? { payerPhone: input.payerPhone.trim() } : {}),
      ...(input.proofNote?.trim() ? { proofNote: input.proofNote.trim() } : {}),
      paidAt,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });

    await this.invalidateTenantCaches(affectedTenantId);
    return invoice;
  }

  async confirmSubmittedPayment(
    principal: PlatformAdminPrincipal,
    paymentId: string,
    note?: string,
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    const { invoice, affectedTenantId } = await this.billingRepo.confirmSubmittedPayment({
      paymentId,
      ...(note?.trim() ? { note: note.trim() } : {}),
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });

    await this.invalidateTenantCaches(affectedTenantId);
    return invoice;
  }

  async rejectSubmittedPayment(
    principal: PlatformAdminPrincipal,
    paymentId: string,
    rejectionReason: string,
  ): Promise<PlatformSubscriptionInvoiceRecord> {
    const trimmed = rejectionReason.trim();
    if (trimmed.length < 3) {
      throw new ValidationDomainError(
        "Rejection reason must be at least 3 characters.",
        "REJECTION_REASON_REQUIRED",
      );
    }
    return this.billingRepo.rejectSubmittedPayment({
      paymentId,
      rejectionReason: trimmed,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async runLifecycleSweep(
    principal: PlatformAdminPrincipal,
    dryRun: boolean,
  ): Promise<LifecycleSweepResult> {
    return this.executeLifecycleSweep({
      dryRun,
      actorUserId: principal.actorId,
      trigger: "MANUAL",
      requestId: principal.requestId,
    });
  }

  /** Scheduler entry point (GitHub Actions). Runs without a human actor; audit rows carry a null actor. */
  async runScheduledLifecycleSweep(
    dryRun: boolean,
    requestId: string,
  ): Promise<LifecycleSweepResult> {
    return this.executeLifecycleSweep({
      dryRun,
      actorUserId: null,
      trigger: "SCHEDULED",
      requestId,
    });
  }

  private async executeLifecycleSweep(input: {
    readonly dryRun: boolean;
    readonly actorUserId: string | null;
    readonly trigger: "MANUAL" | "SCHEDULED";
    readonly requestId: string;
  }): Promise<LifecycleSweepResult> {
    const { result, affectedTenantIds } = await this.billingRepo.runLifecycleSweep(input);

    if (!input.dryRun) {
      await Promise.all(affectedTenantIds.map((tenantId) => this.invalidateTenantCaches(tenantId)));
    }

    return result;
  }
}
