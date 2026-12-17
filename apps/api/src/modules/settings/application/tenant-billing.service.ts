import { Inject, Injectable } from "@nestjs/common";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { SubscriptionPaymentMethodValue } from "../../platform/domain/subscription-lifecycle.js";
import {
  TENANT_BILLING_REPOSITORY_PORT,
  type TenantBillingInvoiceRecord,
  type TenantBillingOverviewRecord,
  type TenantBillingRepositoryPort,
} from "../domain/tenant-billing.repository.js";

@Injectable()
export class TenantBillingService {
  constructor(
    @Inject(TENANT_BILLING_REPOSITORY_PORT)
    private readonly billingRepo: TenantBillingRepositoryPort,
    @Inject(UNIT_OF_WORK_PORT)
    private readonly unitOfWork: UnitOfWorkPort,
    private readonly prismaUnitOfWork: PrismaUnitOfWork,
  ) {}

  async getBillingOverview(principal: StaffTenantContext): Promise<TenantBillingOverviewRecord> {
    const activeBranchesCount = await this.unitOfWork.runInTenantTransaction(
      principal,
      async () => {
        const tx = this.prismaUnitOfWork.getActiveTransaction();
        return tx.branch.count({
          where: { tenantId: principal.tenantId, isActive: true, archivedAt: null },
        });
      },
    );

    return this.billingRepo.getBillingOverview(principal.tenantId, activeBranchesCount);
  }

  async submitPaymentProof(
    principal: StaffTenantContext,
    invoiceId: string,
    input: {
      readonly paymentMethod: SubscriptionPaymentMethodValue;
      readonly referenceNumber: string;
      readonly payerName?: string;
      readonly payerPhone?: string;
      readonly proofNote?: string;
      readonly paidAt?: string;
    },
  ): Promise<TenantBillingInvoiceRecord> {
    const referenceNumber = input.referenceNumber.trim();
    if (referenceNumber.length < 2) {
      throw new ValidationDomainError(
        "Payment reference number is required.",
        "REFERENCE_NUMBER_REQUIRED",
      );
    }

    const paidAt = input.paidAt ? new Date(input.paidAt) : new Date();
    if (Number.isNaN(paidAt.getTime())) {
      throw new ValidationDomainError("Invalid paidAt timestamp.", "INVALID_DATE");
    }

    return this.billingRepo.submitPaymentProof({
      tenantId: principal.tenantId,
      invoiceId,
      submittedByUserId: principal.actorId,
      requestId: principal.requestId,
      paymentMethod: input.paymentMethod,
      referenceNumber,
      ...(input.payerName?.trim() ? { payerName: input.payerName.trim() } : {}),
      ...(input.payerPhone?.trim() ? { payerPhone: input.payerPhone.trim() } : {}),
      ...(input.proofNote?.trim() ? { proofNote: input.proofNote.trim() } : {}),
      paidAt,
    });
  }
}
