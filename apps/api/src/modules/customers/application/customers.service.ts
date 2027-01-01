import { Inject, Injectable, Optional } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  AUTH_SESSION_VERIFIER_PORT,
  type AuthSessionVerifierPort,
} from "../../../common/application/auth-session-verifier.port.js";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import {
  buildPaginationMeta,
  parseOptionalUpdatedSince,
} from "../../../common/application/pagination.helper.js";
import {
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess } from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { normalizePhone } from "../../../common/domain/phone.util.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import { parseStatementDateBounds } from "../../suppliers/domain/supplier-statement.calculator.js";
import {
  buildCustomerStatement,
  type CustomerStatementReport,
} from "../domain/customer-statement.calculator.js";
import {
  CUSTOMER_REPOSITORY_PORT,
  type CustomerCreditRecord,
  type CustomerPortalAccountSummary,
  type CustomerRecord,
  type CustomerRepositoryPort,
} from "../domain/customer.repository.js";

function normalizeNullableString(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeNullableEmail(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const trimmed = value.trim().toLowerCase();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeCreditLimit(value: string | null | undefined): string | null | undefined {
  if (value === undefined) return undefined;
  if (value === null) return null;
  const parsed = toDecimal(value);
  const rounded = toDecimal(roundMoney(parsed, 2));
  if (rounded.isNegative() || !parsed.equals(rounded)) {
    throw new ValidationDomainError(
      "creditLimit must be a non-negative decimal with up to 2 fractional digits.",
      "INVALID_CREDIT_LIMIT",
    );
  }
  return rounded.toFixed(2);
}

@Injectable()
export class CustomersService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CUSTOMER_REPOSITORY_PORT) private readonly customerRepo: CustomerRepositoryPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly moduleRef?: ModuleRef,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional()
    @Inject(NUMBER_SEQUENCE_PORT)
    private readonly numberSequences?: NumberSequencePort,
  ) {}

  private invalidatePortalSessionCache(tenantId: string, customerId: string): void {
    this.moduleRef
      ?.get<AuthSessionVerifierPort>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
      ?.invalidateCustomer?.(tenantId, customerId);
  }

  async listCustomers(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly includeArchived: boolean;
      readonly search?: string;
      readonly updatedSince?: string;
    },
  ) {
    const updatedSince = parseOptionalUpdatedSince(query.updatedSince);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const serverTime = new Date();
      const result = await this.customerRepo.list({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        includeArchived: query.includeArchived,
        search: query.search,
        allowedBranchIds: principal.allowedBranchIds,
        ...(updatedSince !== undefined ? { updatedSince } : {}),
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems, { serverTime }),
      };
    });
  }

  async getCustomer(principal: StaffTenantContext, customerId: string): Promise<CustomerRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const customer = await this.customerRepo.findById(customerId, principal.allowedBranchIds);
      if (!customer) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      return customer;
    });
  }

  async createCustomer(
    principal: StaffTenantContext,
    input: {
      readonly code?: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly creditLimit?: string | null;
      readonly creditDays?: number;
    },
  ): Promise<CustomerRecord> {
    const phoneRaw = normalizeNullableString(input.phone);
    const phone = phoneRaw ? normalizePhone(phoneRaw) : null;
    const email = normalizeNullableEmail(input.email) ?? null;
    const address = normalizeNullableString(input.address) ?? null;
    const creditLimit = normalizeCreditLimit(input.creditLimit) ?? null;
    const creditDays = input.creditDays ?? 0;
    if (!Number.isInteger(creditDays) || creditDays < 0) {
      throw new ValidationDomainError(
        "creditDays must be a non-negative integer.",
        "INVALID_CREDIT_DAYS",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const code = this.numberSequences
        ? await this.numberSequences.nextSequenceNumber(principal.tenantId, "CUSTOMER")
        : `CUST-${uuidv7().slice(-5).toUpperCase()}`;

      const created = await this.customerRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        code,
        name: normalizeBilingualText(input.name),
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        phone,
        email,
        address,
        creditLimit,
        creditDays,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_CREATED",
        entityType: "CUSTOMER",
        entityId: created.id,
        newValues: {
          code: created.code,
          name: created.name,
          nameSecondary: created.nameSecondary,
          phone: created.phone,
          creditLimit: created.creditLimit,
          creditDays: created.creditDays,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateCustomer(
    principal: StaffTenantContext,
    customerId: string,
    input: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly creditLimit?: string | null;
      readonly creditDays?: number;
      readonly isActive?: boolean;
    },
  ): Promise<CustomerRecord> {
    const normalizedCreditLimit = normalizeCreditLimit(input.creditLimit);
    if (
      input.creditDays !== undefined &&
      (!Number.isInteger(input.creditDays) || input.creditDays < 0)
    ) {
      throw new ValidationDomainError(
        "creditDays must be a non-negative integer.",
        "INVALID_CREDIT_DAYS",
      );
    }
    const phoneRaw = normalizeNullableString(input.phone);
    const normalizedPhone =
      phoneRaw === undefined ? undefined : phoneRaw === null ? null : normalizePhone(phoneRaw);

    const updatedCustomer = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.customerRepo.findById(customerId, principal.allowedBranchIds);
      if (!existing) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }

      if (existing.isWalkIn) {
        if (input.isActive === false) {
          throw new ValidationDomainError(
            "Built-in walk-in customer cannot be deactivated or archived.",
            "WALK_IN_IMMUTABLE",
          );
        }
        if (
          (normalizedCreditLimit !== undefined &&
            normalizedCreditLimit !== null &&
            toDecimal(normalizedCreditLimit).gt(0)) ||
          (input.creditDays !== undefined && input.creditDays > 0)
        ) {
          throw new ValidationDomainError(
            "Walk-in customer cannot carry a credit limit or credit terms.",
            "WALK_IN_CREDIT_NOT_ALLOWED",
          );
        }
      }

      const patch = {
        ...(input.name !== undefined ? { name: normalizeBilingualText(input.name) } : {}),
        ...(input.nameSecondary !== undefined
          ? { nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null }
          : {}),
        ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
        ...(input.email !== undefined
          ? { email: normalizeNullableEmail(input.email) ?? null }
          : {}),
        ...(input.address !== undefined
          ? { address: normalizeNullableString(input.address) ?? null }
          : {}),
        ...(normalizedCreditLimit !== undefined ? { creditLimit: normalizedCreditLimit } : {}),
        ...(input.creditDays !== undefined ? { creditDays: input.creditDays } : {}),
        ...(input.isActive !== undefined
          ? { isActive: input.isActive, archivedAt: input.isActive ? null : new Date() }
          : {}),
      };

      const updated = await this.customerRepo.update(customerId, patch, principal.allowedBranchIds);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_UPDATED",
        entityType: "CUSTOMER",
        entityId: updated.id,
        oldValues: {
          code: existing.code,
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          creditLimit: existing.creditLimit,
          creditDays: existing.creditDays,
          isActive: existing.isActive,
        },
        newValues: {
          code: updated.code,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          creditLimit: updated.creditLimit,
          creditDays: updated.creditDays,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
    if (input.isActive !== undefined) {
      this.invalidatePortalSessionCache(principal.tenantId, customerId);
    }
    return updatedCustomer;
  }

  async provisionPortalAccess(
    principal: StaffTenantContext,
    customerId: string,
    input: {
      readonly phone: string;
      readonly passcode: string;
      readonly email?: string | null;
    },
  ): Promise<CustomerPortalAccountSummary> {
    this.passwordHasher.validatePasscodeFormat(input.passcode);
    const normalizedPhone = normalizePhone(input.phone);
    if (normalizedPhone.length < 6 || normalizedPhone.length > 32) {
      throw new ValidationDomainError(
        "Portal phone must be between 6 and 32 characters.",
        "INVALID_PHONE",
      );
    }
    const email = normalizeNullableEmail(input.email) ?? null;
    const passcodeHash = await this.passwordHasher.hashSecret(input.passcode);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const lookup = await this.customerRepo.findCustomerForPortalAction(customerId);
      if (!lookup) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      if (lookup.isWalkIn) {
        throw new ValidationDomainError(
          "Walk-in customers cannot be enrolled in the Mobile Customer Portal.",
          "WALK_IN_PORTAL_NOT_ALLOWED",
        );
      }
      if (!lookup.isActive || lookup.archivedAt !== null) {
        throw new ValidationDomainError(
          "Cannot enable portal access for an inactive or archived customer.",
          "INACTIVE_CUSTOMER",
        );
      }
      if (lookup.portalUser) {
        throw new ConflictDomainError(
          "Customer already has a Mobile Portal account.",
          "PORTAL_ACCOUNT_ALREADY_EXISTS",
        );
      }

      const created = await this.customerRepo.createPortalUser({
        id: uuidv7(),
        tenantId: principal.tenantId,
        customerId,
        phone: normalizedPhone,
        email,
        passcodeHash,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_PORTAL_PROVISIONED",
        entityType: "CUSTOMER_USER",
        entityId: created.id,
        newValues: { customerId, phone: created.phone, isActive: created.isActive },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updatePortalAccess(
    principal: StaffTenantContext,
    customerId: string,
    input: {
      readonly phone?: string;
      readonly passcode?: string;
      readonly email?: string | null;
      readonly isActive?: boolean;
    },
  ): Promise<CustomerPortalAccountSummary> {
    let passcodeHash: string | undefined;
    if (input.passcode !== undefined) {
      this.passwordHasher.validatePasscodeFormat(input.passcode);
      passcodeHash = await this.passwordHasher.hashSecret(input.passcode);
    }

    const normalizedPhone = input.phone !== undefined ? normalizePhone(input.phone) : undefined;
    if (
      normalizedPhone !== undefined &&
      (normalizedPhone.length < 6 || normalizedPhone.length > 32)
    ) {
      throw new ValidationDomainError(
        "Portal phone must be between 6 and 32 characters.",
        "INVALID_PHONE",
      );
    }

    const email =
      input.email !== undefined ? (normalizeNullableEmail(input.email) ?? null) : undefined;

    const updatedAccount = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const lookup = await this.customerRepo.findCustomerForPortalAction(customerId);
      if (!lookup) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      if (lookup.isWalkIn) {
        throw new ValidationDomainError(
          "Walk-in customers cannot have portal accounts.",
          "WALK_IN_PORTAL_NOT_ALLOWED",
        );
      }
      if (!lookup.portalUser) {
        throw new NotFoundDomainError(
          "Customer does not have an active Mobile Portal account.",
          "PORTAL_ACCOUNT_NOT_FOUND",
        );
      }

      const revokeTokens =
        passcodeHash !== undefined ||
        input.isActive === false ||
        (normalizedPhone !== undefined && normalizedPhone !== lookup.portalUser.phone);
      const resetLockout = passcodeHash !== undefined || input.isActive === true;

      const updated = await this.customerRepo.updatePortalUser(
        principal.tenantId,
        lookup.portalUser.id,
        {
          ...(normalizedPhone !== undefined ? { phone: normalizedPhone } : {}),
          ...(email !== undefined ? { email } : {}),
          ...(passcodeHash !== undefined ? { passcodeHash } : {}),
          ...(input.isActive !== undefined ? { isActive: input.isActive } : {}),
          resetLockout,
        },
        revokeTokens,
      );

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_PORTAL_UPDATED",
        entityType: "CUSTOMER_USER",
        entityId: updated.id,
        oldValues: {
          phone: lookup.portalUser.phone,
          isActive: lookup.portalUser.isActive,
        },
        newValues: {
          phone: updated.phone,
          isActive: updated.isActive,
          passcodeRotated: passcodeHash !== undefined,
          tokensRevoked: revokeTokens,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
    this.invalidatePortalSessionCache(principal.tenantId, customerId);
    return updatedAccount;
  }

  async revokePortalAccess(principal: StaffTenantContext, customerId: string): Promise<void> {
    await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const lookup = await this.customerRepo.findCustomerForPortalAction(customerId);
      if (!lookup) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      if (!lookup.portalUser) {
        throw new NotFoundDomainError(
          "Customer does not have a Mobile Portal account.",
          "PORTAL_ACCOUNT_NOT_FOUND",
        );
      }

      await this.customerRepo.deletePortalUser(principal.tenantId, lookup.portalUser.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_PORTAL_REVOKED",
        entityType: "CUSTOMER_USER",
        entityId: lookup.portalUser.id,
        oldValues: { customerId, phone: lookup.portalUser.phone },
        requestId: principal.requestId,
      });
    });
    this.invalidatePortalSessionCache(principal.tenantId, customerId);
  }

  async listCustomerCredits(
    principal: StaffTenantContext,
    customerId: string,
  ): Promise<readonly CustomerCreditRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const exists = await this.customerRepo.customerExists(customerId);
      if (!exists) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      return this.customerRepo.listCredits(customerId);
    });
  }

  async getCustomerStatement(
    principal: StaffTenantContext,
    customerId: string,
    query: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ): Promise<CustomerStatementReport> {
    if (query.branchId) {
      assertBranchAccess(principal, query.branchId);
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
      const bounds = parseStatementDateBounds(query.fromDate, query.toDate, timezone);
      const source = await this.customerRepo.getStatementData({
        tenantId: principal.tenantId,
        customerId,
        branchId: query.branchId,
        allowedBranchIds: principal.allowedBranchIds,
        from: bounds.from,
        to: bounds.to,
      });
      if (!source) {
        throw new NotFoundDomainError(`Customer "${customerId}" not found.`, "CUSTOMER_NOT_FOUND");
      }
      const configuredMethods = this.settingsFacade
        ? await this.settingsFacade.getPaymentMethodsInCurrentTx()
        : [];
      const customLabels = new Map(
        configuredMethods
          .filter((m) => m.label.trim().length > 0)
          .map((m) => [m.method, m.label.trim()]),
      );
      return buildCustomerStatement(source, query.fromDate, query.toDate, timezone, customLabels);
    });
  }
}
