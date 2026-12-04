import { Inject, Injectable, Optional } from "@nestjs/common";
import { roundMoney, type PaginatedResponse } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import {
  PLATFORM_REPOSITORY_PORT,
  type AssignSubscriptionInput,
  type ListPlatformTenantsFilter,
  type PlatformAuditLogRecord,
  type PlatformPlanRecord,
  type PlatformRepositoryPort,
  type PlatformSubscriptionRecord,
  type PlatformTenantRecord,
  type SubscriptionStatusValue,
  type TenantStatusValue,
} from "../domain/platform.repository.js";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;

export interface ProvisionTenantCommand {
  readonly slug: string;
  readonly domainCode?: string;
  readonly name: string;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly timezone: string;
  readonly status: TenantStatusValue;
  readonly planCode: string;
  readonly mainBranchName: string;
  readonly ownerEmail: string;
  readonly ownerFullName: string;
  readonly ownerPhone?: string;
  readonly ownerPassword: string;
}

@Injectable()
export class PlatformService {
  constructor(
    @Inject(PLATFORM_REPOSITORY_PORT)
    private readonly platformRepo: PlatformRepositoryPort,
    private readonly passwordHasher: PasswordHasherService,
    @Optional() private readonly sessionVerifier?: AuthSessionVerifierAdapter,
  ) {}

  async listTenants(
    filter: ListPlatformTenantsFilter,
  ): Promise<PaginatedResponse<PlatformTenantRecord>> {
    const { items, totalItems } = await this.platformRepo.listTenants(filter);
    return {
      data: items,
      meta: buildPaginationMeta(filter.page, filter.limit, totalItems),
    };
  }

  async getTenant(tenantId: string): Promise<PlatformTenantRecord> {
    const tenant = await this.platformRepo.findTenantById(tenantId);
    if (!tenant) {
      throw new NotFoundDomainError(`Tenant "${tenantId}" not found.`, "TENANT_NOT_FOUND");
    }
    return tenant;
  }

  async createTenant(
    principal: PlatformAdminPrincipal,
    command: ProvisionTenantCommand,
  ): Promise<PlatformTenantRecord> {
    const normalizedSlug = command.slug.trim().toLowerCase();
    if (!SLUG_PATTERN.test(normalizedSlug) || normalizedSlug.length < 3) {
      throw new ValidationDomainError(
        "Tenant slug must be at least 3 lowercase alphanumeric or hyphen characters.",
        "INVALID_TENANT_SLUG",
      );
    }

    if (command.currencyScale < 0 || command.currencyScale > 4) {
      throw new ValidationDomainError(
        "currencyScale must be between 0 and 4.",
        "INVALID_CURRENCY_SCALE",
      );
    }

    this.passwordHasher.validateStaffPasswordStrength(command.ownerPassword);

    const ownerPasswordHash = await this.passwordHasher.hashSecret(command.ownerPassword);
    const correlation = requestCorrelationStorage.getStore();

    return this.platformRepo.createTenantAtomic({
      tenantId: uuidv7(),
      actorUserId: principal.actorId,
      requestId: principal.requestId,
      ipAddress: correlation?.ipAddress ?? null,
      slug: normalizedSlug,
      ...(command.domainCode !== undefined
        ? { domainCode: command.domainCode.trim().toUpperCase() }
        : {}),
      name: command.name.trim(),
      status: command.status,
      defaultCurrency: command.defaultCurrency.trim().toUpperCase(),
      currencyScale: command.currencyScale,
      timezone: command.timezone.trim(),
      planCode: command.planCode.trim().toLowerCase(),
      mainBranchName: command.mainBranchName.trim(),
      ownerEmail: command.ownerEmail.trim().toLowerCase(),
      ownerFullName: command.ownerFullName.trim(),
      ownerPhone: command.ownerPhone?.trim(),
      ownerPasswordHash,
    });
  }

  async updateTenantStatus(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    status: TenantStatusValue,
    reason?: string,
  ): Promise<PlatformTenantRecord> {
    const updated = await this.platformRepo.updateTenantStatus({
      tenantId,
      actorUserId: principal.actorId,
      status,
      reason: reason?.trim(),
      requestId: principal.requestId,
    });
    this.sessionVerifier?.invalidateTenant(tenantId);
    return updated;
  }

  async listPlans(): Promise<readonly PlatformPlanRecord[]> {
    return this.platformRepo.listPlans();
  }

  async createPlan(
    principal: PlatformAdminPrincipal,
    input: {
      readonly code: string;
      readonly name: string;
      readonly monthlyPrice: string;
      readonly maxBranches: number;
      readonly maxUsers: number;
    },
  ): Promise<PlatformPlanRecord> {
    let normalizedPrice: string;
    try {
      normalizedPrice = roundMoney(input.monthlyPrice, 2);
    } catch {
      throw new ValidationDomainError(
        "monthlyPrice must be a valid non-negative decimal string.",
        "INVALID_DECIMAL",
      );
    }

    return this.platformRepo.createPlan({
      code: input.code.trim().toLowerCase(),
      name: input.name.trim(),
      monthlyPrice: normalizedPrice,
      maxBranches: input.maxBranches,
      maxUsers: input.maxUsers,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async assignSubscription(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    input: {
      readonly planCode: string;
      readonly status: SubscriptionStatusValue;
      readonly endsAt?: string | null;
    },
  ): Promise<PlatformSubscriptionRecord> {
    const endsAtDate = input.endsAt ? new Date(input.endsAt) : null;
    if (endsAtDate && Number.isNaN(endsAtDate.getTime())) {
      throw new ValidationDomainError("Invalid subscription endsAt timestamp.", "INVALID_DATE");
    }

    const payload: AssignSubscriptionInput = {
      tenantId,
      actorUserId: principal.actorId,
      planCode: input.planCode.trim().toLowerCase(),
      status: input.status,
      endsAt: endsAtDate,
      requestId: principal.requestId,
    };

    return this.platformRepo.assignSubscription(payload);
  }

  async listPlatformAuditLogs(filter: {
    readonly targetTenantId?: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<PaginatedResponse<PlatformAuditLogRecord>> {
    const { items, totalItems } = await this.platformRepo.listPlatformAuditLogs(filter);
    return {
      data: items,
      meta: buildPaginationMeta(filter.page, filter.limit, totalItems),
    };
  }
}
