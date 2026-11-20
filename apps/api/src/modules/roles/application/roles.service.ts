import { Inject, Injectable } from "@nestjs/common";
import { roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  ROLE_REPOSITORY_PORT,
  type RoleRecord,
  type RoleRepositoryPort,
} from "../domain/role.repository.js";

function parseDiscountPercent(raw: string): string {
  try {
    const decimal = toDecimal(raw);
    if (decimal.isNegative() || decimal.greaterThan(toDecimal("100"))) {
      throw new ValidationDomainError(
        "maxDiscountPercent must be between 0 and 100.",
        "INVALID_DISCOUNT_LIMIT",
      );
    }
    return roundMoney(decimal, 2);
  } catch (error) {
    if (error instanceof ValidationDomainError) {
      throw error;
    }
    throw new ValidationDomainError(
      "maxDiscountPercent must be a valid decimal between 0 and 100.",
      "INVALID_DISCOUNT_LIMIT",
    );
  }
}

@Injectable()
export class RolesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(ROLE_REPOSITORY_PORT) private readonly roleRepo: RoleRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listRoles(principal: StaffTenantContext): Promise<readonly RoleRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () => this.roleRepo.listAll());
  }

  async createRole(
    principal: StaffTenantContext,
    input: {
      readonly name: string;
      readonly description?: string | null;
      readonly maxDiscountPercent: string;
      readonly permissionCodes: readonly string[];
    },
  ): Promise<RoleRecord> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Branch-scoped users cannot create or modify tenant-wide roles.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    const normalizedPercent = parseDiscountPercent(input.maxDiscountPercent);
    const uniqueCodes = [...new Set(input.permissionCodes.map((c) => c.trim()))];

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const codeMap = await this.roleRepo.findPermissionIdsByCodes(uniqueCodes);
      const missing = uniqueCodes.filter((code) => !codeMap.has(code));
      if (missing.length > 0) {
        throw new ValidationDomainError(
          `Unknown permission code(s): ${missing.join(", ")}`,
          "UNKNOWN_PERMISSIONS",
        );
      }

      const permissionIds = uniqueCodes
        .map((code) => codeMap.get(code))
        .filter((id): id is string => typeof id === "string");

      const created = await this.roleRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        name: input.name.trim(),
        description: input.description?.trim() ?? null,
        maxDiscountPercent: normalizedPercent,
        permissionIds,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "ROLE_CREATED",
        entityType: "ROLE",
        entityId: created.id,
        newValues: {
          name: created.name,
          maxDiscountPercent: created.maxDiscountPercent,
          permissionCodes: created.permissionCodes,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateRole(
    principal: StaffTenantContext,
    roleId: string,
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly maxDiscountPercent?: string;
      readonly permissionCodes?: readonly string[];
    },
  ): Promise<RoleRecord> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Branch-scoped users cannot modify tenant-wide roles.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    const normalizedPercent =
      patch.maxDiscountPercent !== undefined
        ? parseDiscountPercent(patch.maxDiscountPercent)
        : undefined;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.roleRepo.findById(roleId);
      if (!existing) {
        throw new NotFoundDomainError(`Role "${roleId}" not found.`, "ROLE_NOT_FOUND");
      }

      if (existing.isSystem && patch.name !== undefined && patch.name.trim() !== existing.name) {
        throw new ValidationDomainError(
          "System role names cannot be renamed.",
          "SYSTEM_ROLE_IMMUTABLE",
        );
      }

      let permissionIds: string[] | undefined;
      if (patch.permissionCodes !== undefined) {
        const uniqueCodes = [...new Set(patch.permissionCodes.map((c) => c.trim()))];
        const codeMap = await this.roleRepo.findPermissionIdsByCodes(uniqueCodes);
        const missing = uniqueCodes.filter((code) => !codeMap.has(code));
        if (missing.length > 0) {
          throw new ValidationDomainError(
            `Unknown permission code(s): ${missing.join(", ")}`,
            "UNKNOWN_PERMISSIONS",
          );
        }
        permissionIds = uniqueCodes
          .map((code) => codeMap.get(code))
          .filter((id): id is string => typeof id === "string");
      }

      const updated = await this.roleRepo.update(existing.id, principal.tenantId, {
        ...(patch.name !== undefined ? { name: patch.name.trim() } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description?.trim() ?? null }
          : {}),
        ...(normalizedPercent !== undefined ? { maxDiscountPercent: normalizedPercent } : {}),
        ...(permissionIds !== undefined ? { permissionIds } : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "ROLE_UPDATED",
        entityType: "ROLE",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          description: existing.description,
          maxDiscountPercent: existing.maxDiscountPercent,
          permissionCodes: existing.permissionCodes,
        },
        newValues: {
          name: updated.name,
          description: updated.description,
          maxDiscountPercent: updated.maxDiscountPercent,
          permissionCodes: updated.permissionCodes,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
