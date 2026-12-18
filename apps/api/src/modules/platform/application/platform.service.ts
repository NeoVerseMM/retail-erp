import { Inject, Injectable, Optional } from "@nestjs/common";
import { roundMoney, type PaginatedResponse } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { PlatformAdminPrincipal } from "../../../common/domain/tenant-context.js";
import { TenantCacheService } from "../../../common/infrastructure/cache/tenant-cache.service.js";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { TenantConnectionManager } from "../../../common/infrastructure/database/tenant-connection-manager.service.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import { evaluatePlanFit, type BillingCycleValue } from "../domain/subscription-lifecycle.js";
import {
  PLATFORM_REPOSITORY_PORT,
  VALID_DATABASE_NAME_PATTERN,
  VALID_DB_KEY_PATTERN,
  type AssignSubscriptionInput,
  type ListPlatformTenantsFilter,
  type PlatformAuditLogRecord,
  type PlatformOverviewRecord,
  type PlatformPlanRecord,
  type PlatformRepositoryPort,
  type PlatformSubscriptionRecord,
  type PlatformTenantDatabaseRecord,
  type PlatformTenantRecord,
  type PlatformTenantUsageRecord,
  type SubscriptionStatusValue,
  type TenantDatabaseStatusValue,
  type TenantStatusValue,
} from "../domain/platform.repository.js";

const SLUG_PATTERN = /^[a-z0-9]+(?:-[a-z0-9]+)*$/;
const ZERO_DECIMAL_CURRENCIES = new Set(["MMK", "JPY", "KRW", "VND"]);

export function resolveDefaultCurrencyScale(currencyCode: string, explicitScale?: number): number {
  if (explicitScale !== undefined) {
    return explicitScale;
  }
  return ZERO_DECIMAL_CURRENCIES.has(currencyCode.trim().toUpperCase()) ? 0 : 2;
}

function extractDatabaseName(connectionUrl: string, fallback: string): string {
  try {
    const parsed = new URL(connectionUrl);
    const dbName = parsed.pathname.replace(/^\//, "").trim();
    return dbName.length > 0 ? dbName : fallback;
  } catch {
    return fallback;
  }
}

export interface UpdateTenantDatabaseCommand {
  readonly status?: TenantDatabaseStatusValue;
  readonly dbKey?: string;
  readonly databaseName?: string;
  readonly reason?: string;
}

export interface ProvisionTenantCommand {
  readonly slug: string;
  readonly domainCode?: string;
  readonly name: string;
  readonly defaultCurrency: string;
  readonly currencyScale?: number;
  readonly timezone: string;
  readonly status: TenantStatusValue;
  readonly planCode: string;
  readonly billingCycle?: BillingCycleValue;
  readonly trialDays?: number;
  readonly gracePeriodDays?: number;
  readonly dbKey?: string;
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
    private readonly tenantConnectionManager: TenantConnectionManager,
    @Optional() private readonly sessionVerifier?: AuthSessionVerifierAdapter,
    @Optional() private readonly tenantCache?: TenantCacheService,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  private async invalidateAllTenantCaches(tenantId: string): Promise<void> {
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

    const normalizedCurrency = command.defaultCurrency.trim().toUpperCase();
    const resolvedCurrencyScale = resolveDefaultCurrencyScale(
      normalizedCurrency,
      command.currencyScale,
    );
    if (
      !Number.isInteger(resolvedCurrencyScale) ||
      resolvedCurrencyScale < 0 ||
      resolvedCurrencyScale > 4
    ) {
      throw new ValidationDomainError(
        "currencyScale must be between 0 and 4.",
        "INVALID_CURRENCY_SCALE",
      );
    }

    this.passwordHasher.validateStaffPasswordStrength(command.ownerPassword);

    let normalizedDbKey: string | undefined;
    if (command.dbKey !== undefined) {
      normalizedDbKey = command.dbKey.trim().toLowerCase();
      if (!VALID_DB_KEY_PATTERN.test(normalizedDbKey)) {
        throw new ValidationDomainError(
          "dbKey must match /^[a-z][a-z0-9_]{1,63}$/.",
          "INVALID_TENANT_DB_KEY",
        );
      }
      // Fail closed before Platform TX if server-side BUSINESS_DB_URL_<KEY> is missing.
      this.tenantConnectionManager.resolveBusinessDbUrl(normalizedDbKey);
    }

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
      defaultCurrency: normalizedCurrency,
      currencyScale: resolvedCurrencyScale,
      timezone: command.timezone.trim(),
      planCode: command.planCode.trim().toLowerCase(),
      ...(command.billingCycle !== undefined ? { billingCycle: command.billingCycle } : {}),
      ...(command.trialDays !== undefined ? { trialDays: command.trialDays } : {}),
      ...(command.gracePeriodDays !== undefined
        ? { gracePeriodDays: command.gracePeriodDays }
        : {}),
      ...(normalizedDbKey !== undefined ? { dbKey: normalizedDbKey } : {}),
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
    await this.invalidateAllTenantCaches(tenantId);
    return updated;
  }

  async updateTenantDatabase(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    command: UpdateTenantDatabaseCommand,
  ): Promise<PlatformTenantDatabaseRecord> {
    if (
      command.status === undefined &&
      command.dbKey === undefined &&
      command.databaseName === undefined
    ) {
      throw new ValidationDomainError(
        "At least one of status, dbKey, or databaseName must be provided.",
        "EMPTY_DATABASE_UPDATE",
      );
    }

    let resolvedDatabaseName: string | undefined;
    if (command.databaseName !== undefined) {
      const trimmedDatabaseName = command.databaseName.trim();
      if (!VALID_DATABASE_NAME_PATTERN.test(trimmedDatabaseName)) {
        throw new ValidationDomainError(
          "databaseName must be 1-128 alphanumeric, underscore, or hyphen characters.",
          "INVALID_DATABASE_NAME",
        );
      }
      resolvedDatabaseName = trimmedDatabaseName;
    }

    if (command.dbKey !== undefined) {
      if (!VALID_DB_KEY_PATTERN.test(command.dbKey)) {
        throw new ValidationDomainError(
          "dbKey must match /^[a-z][a-z0-9_]{1,63}$/.",
          "INVALID_TENANT_DB_KEY",
        );
      }
      // Verify server-side BUSINESS_DB_URL_<UPPER_SNAKE_DB_KEY> exists BEFORE committing switch.
      const resolvedUrl = this.tenantConnectionManager.resolveBusinessDbUrl(command.dbKey);
      if (resolvedDatabaseName === undefined) {
        resolvedDatabaseName = extractDatabaseName(resolvedUrl, command.dbKey);
      }
    }

    const updated = await this.platformRepo.updateTenantDatabase({
      tenantId,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
      ...(command.dbKey !== undefined ? { dbKey: command.dbKey } : {}),
      ...(resolvedDatabaseName !== undefined ? { databaseName: resolvedDatabaseName } : {}),
      ...(command.status !== undefined ? { status: command.status } : {}),
      ...(command.reason !== undefined ? { reason: command.reason.trim() } : {}),
    });

    await this.invalidateAllTenantCaches(tenantId);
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
      readonly annualPrice?: string | null;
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

    let normalizedAnnualPrice: string | null = null;
    if (
      input.annualPrice !== undefined &&
      input.annualPrice !== null &&
      input.annualPrice.trim() !== ""
    ) {
      try {
        normalizedAnnualPrice = roundMoney(input.annualPrice, 2);
      } catch {
        throw new ValidationDomainError(
          "annualPrice must be a valid non-negative decimal string.",
          "INVALID_DECIMAL",
        );
      }
    }

    return this.platformRepo.createPlan({
      code: input.code.trim().toLowerCase(),
      name: input.name.trim(),
      monthlyPrice: normalizedPrice,
      annualPrice: normalizedAnnualPrice,
      maxBranches: input.maxBranches,
      maxUsers: input.maxUsers,
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async updatePlan(
    principal: PlatformAdminPrincipal,
    planId: string,
    input: {
      readonly name?: string;
      readonly monthlyPrice?: string;
      readonly annualPrice?: string | null;
      readonly maxBranches?: number;
      readonly maxUsers?: number;
      readonly isActive?: boolean;
    },
  ): Promise<PlatformPlanRecord> {
    if (
      input.name === undefined &&
      input.monthlyPrice === undefined &&
      input.annualPrice === undefined &&
      input.maxBranches === undefined &&
      input.maxUsers === undefined &&
      input.isActive === undefined
    ) {
      throw new ValidationDomainError(
        "At least one plan field must be provided to update.",
        "EMPTY_PLAN_UPDATE",
      );
    }

    let normalizedPrice: string | undefined;
    if (input.monthlyPrice !== undefined) {
      try {
        normalizedPrice = roundMoney(input.monthlyPrice, 2);
      } catch {
        throw new ValidationDomainError(
          "monthlyPrice must be a valid non-negative decimal string.",
          "INVALID_DECIMAL",
        );
      }
    }

    let normalizedAnnualPrice: string | null | undefined;
    if (input.annualPrice !== undefined) {
      if (input.annualPrice === null || input.annualPrice.trim() === "") {
        normalizedAnnualPrice = null;
      } else {
        try {
          normalizedAnnualPrice = roundMoney(input.annualPrice, 2);
        } catch {
          throw new ValidationDomainError(
            "annualPrice must be a valid non-negative decimal string.",
            "INVALID_DECIMAL",
          );
        }
      }
    }

    return this.platformRepo.updatePlan({
      planId,
      ...(input.name !== undefined ? { name: input.name.trim() } : {}),
      ...(normalizedPrice !== undefined ? { monthlyPrice: normalizedPrice } : {}),
      ...(normalizedAnnualPrice !== undefined ? { annualPrice: normalizedAnnualPrice } : {}),
      ...(input.maxBranches !== undefined ? { maxBranches: input.maxBranches } : {}),
      ...(input.maxUsers !== undefined ? { maxUsers: input.maxUsers } : {}),
      ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
      actorUserId: principal.actorId,
      requestId: principal.requestId,
    });
  }

  async getOverview(): Promise<PlatformOverviewRecord> {
    const configuredDbKeys = this.tenantConnectionManager.listConfiguredBusinessDbKeys();
    return this.platformRepo.getOverview(configuredDbKeys);
  }

  async getTenantUsage(
    principal: PlatformAdminPrincipal,
    tenantId: string,
  ): Promise<PlatformTenantUsageRecord> {
    return this.platformRepo.getTenantUsage(tenantId, principal.actorId, principal.requestId);
  }

  /**
   * Blocks a plan change that would leave a shop over its staff or branch quota.
   * Only evaluated when the target plan lowers a limit versus the shop's current plan,
   * so upgrades never pay for a Business DB read.
   */
  async assertPlanFitsCurrentUsage(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    planCode: string,
  ): Promise<void> {
    const normalizedCode = planCode.trim().toLowerCase();
    const [tenant, plans] = await Promise.all([
      this.platformRepo.findTenantById(tenantId),
      this.platformRepo.listPlans(),
    ]);
    const target = plans.find((plan) => plan.code === normalizedCode);
    const currentSub = tenant?.activeSubscription ?? null;
    if (!target || !currentSub) {
      return;
    }
    const currentLimits =
      currentSub.maxUsers !== undefined && currentSub.maxBranches !== undefined
        ? { maxUsers: currentSub.maxUsers, maxBranches: currentSub.maxBranches }
        : null;
    const lowersLimit =
      currentLimits === null ||
      target.maxUsers < currentLimits.maxUsers ||
      target.maxBranches < currentLimits.maxBranches;
    if (!lowersLimit) {
      return;
    }

    const usage = await this.platformRepo.getTenantUsage(
      tenantId,
      principal.actorId,
      principal.requestId,
    );
    const violations = evaluatePlanFit(
      { maxUsers: target.maxUsers, maxBranches: target.maxBranches },
      currentLimits,
      {
        usersInUse: usage.activeUsersCount + usage.invitedUsersCount,
        activeBranches: usage.activeBranchesCount,
        businessDbReachable: usage.businessDbReachable,
      },
    );
    if (violations.length === 0) {
      return;
    }

    const detail = violations
      .map((v) => {
        switch (v.code) {
          case "USERS_EXCEED_LIMIT":
            return `staff ${v.used}/${v.limit}`;
          case "BRANCHES_EXCEED_LIMIT":
            return `branches ${v.used}/${v.limit}`;
          case "BRANCH_USAGE_UNVERIFIABLE":
            return "branch usage could not be verified";
        }
      })
      .join(", ");
    throw new ConflictDomainError(
      `Plan "${target.code}" cannot be applied: current usage exceeds its limits (${detail}). Reduce usage first.`,
      "PLAN_DOWNGRADE_BLOCKED",
    );
  }

  async assignSubscription(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    input: {
      readonly planCode: string;
      readonly status: SubscriptionStatusValue;
      readonly billingCycle?: BillingCycleValue;
      readonly gracePeriodDays?: number;
      readonly endsAt?: string | null;
    },
  ): Promise<PlatformSubscriptionRecord> {
    if (input.status === "TRIAL" || input.status === "ACTIVE" || input.status === "PAST_DUE") {
      await this.assertPlanFitsCurrentUsage(principal, tenantId, input.planCode);
    }
    let endsAtDate: Date | null | undefined;
    if (input.endsAt !== undefined) {
      endsAtDate = input.endsAt ? new Date(input.endsAt) : null;
      if (endsAtDate && Number.isNaN(endsAtDate.getTime())) {
        throw new ValidationDomainError("Invalid subscription endsAt timestamp.", "INVALID_DATE");
      }
    }

    const payload: AssignSubscriptionInput = {
      tenantId,
      actorUserId: principal.actorId,
      planCode: input.planCode.trim().toLowerCase(),
      status: input.status,
      ...(input.billingCycle !== undefined ? { billingCycle: input.billingCycle } : {}),
      ...(input.gracePeriodDays !== undefined ? { gracePeriodDays: input.gracePeriodDays } : {}),
      ...(endsAtDate !== undefined ? { endsAt: endsAtDate } : {}),
      requestId: principal.requestId,
    };

    const subscription = await this.platformRepo.assignSubscription(payload);
    await this.invalidateAllTenantCaches(tenantId);
    return subscription;
  }

  async resetTenantOwnerPassword(
    principal: PlatformAdminPrincipal,
    tenantId: string,
    input: {
      readonly ownerUserId?: string;
      readonly newPassword: string;
      readonly reason?: string;
    },
  ): Promise<{
    readonly success: true;
    readonly tenantId: string;
    readonly ownerUserId: string;
    readonly revokedSessionsCount: number;
  }> {
    this.passwordHasher.validateStaffPasswordStrength(input.newPassword);
    const newPasswordHash = await this.passwordHasher.hashSecret(input.newPassword);

    const result = await this.platformRepo.resetTenantOwnerPassword({
      tenantId,
      actorUserId: principal.actorId,
      ownerUserId: input.ownerUserId,
      newPasswordHash,
      reason: input.reason?.trim(),
      requestId: principal.requestId,
    });

    this.sessionVerifier?.invalidateUser(result.ownerUserId);

    return {
      success: true,
      tenantId: result.tenantId,
      ownerUserId: result.ownerUserId,
      revokedSessionsCount: result.revokedSessionsCount,
    };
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
