import { Inject, Injectable } from "@nestjs/common";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import { normalizePhone } from "../../../common/domain/phone.util.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  CUSTOMER_REPOSITORY_PORT,
  type CustomerRecord,
  type CustomerRepositoryPort,
} from "../domain/customer.repository.js";

@Injectable()
export class CustomersFacade {
  constructor(
    @Inject(CUSTOMER_REPOSITORY_PORT) private readonly customerRepo: CustomerRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async findActiveCustomerByCodeOrPhoneInCurrentTx(
    tenantId: string,
    identifier: { readonly code?: string; readonly phone?: string },
  ): Promise<{ readonly id: string; readonly code: string; readonly isWalkIn: boolean } | null> {
    if (identifier.code) {
      const byCode = await this.customerRepo.findSummaryByCode(tenantId, identifier.code.trim());
      if (byCode && byCode.isActive && byCode.archivedAt === null) {
        return { id: byCode.id, code: byCode.code, isWalkIn: byCode.isWalkIn };
      }
    }
    if (identifier.phone) {
      const normalized = normalizePhone(identifier.phone);
      const byPhone = await this.customerRepo.findSummaryByPhone(tenantId, normalized);
      if (byPhone && byPhone.isActive && byPhone.archivedAt === null) {
        return { id: byPhone.id, code: byPhone.code, isWalkIn: byPhone.isWalkIn };
      }
    }
    return null;
  }

  async findActiveCustomersByCodesAndPhonesInCurrentTx(
    tenantId: string,
    identifiers: { readonly codes: readonly string[]; readonly phones: readonly string[] },
  ): Promise<{
    resolve(identifier: {
      readonly code?: string;
      readonly phone?: string;
    }): { readonly id: string; readonly code: string; readonly isWalkIn: boolean } | null;
  }> {
    const uniqueCodes = [...new Set(identifiers.codes.map((c) => c.trim()).filter(Boolean))];
    const uniquePhones = [
      ...new Set(identifiers.phones.map((p) => normalizePhone(p)).filter(Boolean)),
    ];

    if (this.customerRepo.findActiveSummariesByCodesAndPhones) {
      const { byCode, byPhone } = await this.customerRepo.findActiveSummariesByCodesAndPhones(
        tenantId,
        uniqueCodes,
        uniquePhones,
      );
      return {
        resolve: (identifier) => {
          const trimmedCode = identifier.code?.trim();
          if (trimmedCode) {
            const matchedByCode = byCode.get(trimmedCode);
            if (matchedByCode) {
              return matchedByCode;
            }
          }
          if (identifier.phone) {
            const normalized = normalizePhone(identifier.phone);
            if (normalized) {
              const matchedByPhone = byPhone.get(normalized);
              if (matchedByPhone) {
                return matchedByPhone;
              }
            }
          }
          return null;
        },
      };
    }

    const byCode = new Map<
      string,
      { readonly id: string; readonly code: string; readonly isWalkIn: boolean }
    >();
    const byPhone = new Map<
      string,
      { readonly id: string; readonly code: string; readonly isWalkIn: boolean }
    >();
    for (const code of uniqueCodes) {
      const found = await this.customerRepo.findSummaryByCode(tenantId, code);
      if (found && found.isActive && found.archivedAt === null) {
        byCode.set(code, { id: found.id, code: found.code, isWalkIn: found.isWalkIn });
      }
    }
    for (const phone of uniquePhones) {
      const found = await this.customerRepo.findSummaryByPhone(tenantId, phone);
      if (found && found.isActive && found.archivedAt === null) {
        byPhone.set(phone, { id: found.id, code: found.code, isWalkIn: found.isWalkIn });
      }
    }
    return {
      resolve: (identifier) => {
        const trimmedCode = identifier.code?.trim();
        if (trimmedCode && byCode.has(trimmedCode)) {
          return byCode.get(trimmedCode)!;
        }
        if (identifier.phone) {
          const normalized = normalizePhone(identifier.phone);
          if (normalized && byPhone.has(normalized)) {
            return byPhone.get(normalized)!;
          }
        }
        return null;
      },
    };
  }

  async upsertImportedCustomerInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly creditLimit?: string | null;
    },
  ): Promise<{ readonly customer: CustomerRecord; readonly action: "CREATED" | "UPDATED" }> {
    const code = input.code.trim();
    const existing = await this.customerRepo.findSummaryByCode(principal.tenantId, code);
    if (existing?.isWalkIn) {
      throw new ValidationDomainError(
        "The system walk-in customer cannot be overwritten by imports.",
        "WALK_IN_CUSTOMER_IMMUTABLE",
      );
    }

    const name = normalizeBilingualText(input.name);
    const hasNameSecondary = input.nameSecondary !== undefined;
    const normalizedSecondary = hasNameSecondary
      ? (normalizeOptionalBilingualText(input.nameSecondary) ?? null)
      : undefined;
    const phone = input.phone?.trim() ? normalizePhone(input.phone.trim()) : null;
    const email = input.email?.trim() ? input.email.trim().toLowerCase() : null;
    const address = input.address?.trim() ? input.address.trim() : null;
    let creditLimit: string | null = null;
    if (input.creditLimit !== undefined && input.creditLimit !== null && input.creditLimit !== "") {
      const parsed = toDecimal(input.creditLimit);
      if (parsed.isNegative()) {
        throw new ValidationDomainError("creditLimit cannot be negative.", "INVALID_CREDIT_LIMIT");
      }
      creditLimit = roundMoney(parsed, 2);
    }

    if (existing) {
      const updated = await this.customerRepo.update(existing.id, {
        name,
        ...(hasNameSecondary ? { nameSecondary: normalizedSecondary } : {}),
        phone,
        email,
        address,
        creditLimit,
        isActive: true,
        archivedAt: null,
      });
      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CUSTOMER_IMPORT_UPDATED",
        entityType: "CUSTOMER",
        entityId: updated.id,
        newValues: {
          code: updated.code,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          phone: updated.phone,
        },
        requestId: principal.requestId,
      });
      return { customer: updated, action: "UPDATED" };
    }

    const created = await this.customerRepo.create({
      id: uuidv7(),
      tenantId: principal.tenantId,
      code,
      name,
      nameSecondary: normalizedSecondary ?? null,
      phone,
      email,
      address,
      creditLimit,
      creditDays: 0,
    });
    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "CUSTOMER_IMPORT_CREATED",
      entityType: "CUSTOMER",
      entityId: created.id,
      newValues: {
        code: created.code,
        name: created.name,
        nameSecondary: created.nameSecondary,
        phone: created.phone,
      },
      requestId: principal.requestId,
    });
    return { customer: created, action: "CREATED" };
  }
}
