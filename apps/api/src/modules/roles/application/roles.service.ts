import { Inject, Injectable, Optional } from "@nestjs/common";
import { compareDecimal, roundMoney, toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import {
  ROLE_REPOSITORY_PORT,
  type RoleCallerAuthorityRecord,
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

function normalizeDescription(description: string | null | undefined): string | null {
  const trimmed = description?.trim();
  return trimmed && trimmed.length > 0 ? trimmed : null;
}

function haveSamePermissionSet(a: readonly string[], b: readonly string[]): boolean {
  const left = [...new Set(a.map((c) => c.trim()))].sort();
  const right = [...new Set(b.map((c) => c.trim()))].sort();
  if (left.length !== right.length) {
    return false;
  }
  return left.every((code, index) => code === right[index]);
}

function assertNoRolePrivilegeEscalation(
  caller: RoleCallerAuthorityRecord,
  targetRoleName: string,
  targetPermissionCodes: readonly string[],
  targetMaxDiscountPercent: string,
): void {
  if (caller.isOwner) {
    return;
  }

  const callerPermSet = new Set(caller.permissionCodes);
  for (const perm of targetPermissionCodes) {
    if (!callerPermSet.has(perm)) {
      throw new ForbiddenDomainError(
        `Permission "${perm}" exceeds your own privileges.`,
        "PRIVILEGE_ESCALATION_FORBIDDEN",
      );
    }
  }

  if (compareDecimal(targetMaxDiscountPercent, caller.maxDiscountPercent) > 0) {
    throw new ForbiddenDomainError(
      `Role "${targetRoleName}" discount ceiling (${targetMaxDiscountPercent}%) exceeds your own (${caller.maxDiscountPercent}%).`,
      "PRIVILEGE_ESCALATION_FORBIDDEN",
    );
  }
}

@Injectable()
export class RolesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(ROLE_REPOSITORY_PORT) private readonly roleRepo: RoleRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly sessionVerifier?: AuthSessionVerifierAdapter,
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

    const trimmedName = input.name.trim();
    if (trimmedName.length < 2) {
      throw new ValidationDomainError(
        "Role name must be at least 2 characters.",
        "INVALID_ROLE_NAME",
      );
    }

    const normalizedPercent = parseDiscountPercent(input.maxDiscountPercent);
    const uniqueCodes = [...new Set(input.permissionCodes.map((c) => c.trim()))].filter(
      (c) => c.length > 0,
    );

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const caller = await this.roleRepo.getCallerAuthority(
        principal.tenantId,
        principal.membershipId,
      );
      if (!caller) {
        throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
      }

      const codeMap = await this.roleRepo.findPermissionIdsByCodes(uniqueCodes);
      const missing = uniqueCodes.filter((code) => !codeMap.has(code));
      if (missing.length > 0) {
        throw new ValidationDomainError(
          `Unknown permission code(s): ${missing.join(", ")}`,
          "UNKNOWN_PERMISSIONS",
        );
      }

      assertNoRolePrivilegeEscalation(caller, trimmedName, uniqueCodes, normalizedPercent);

      const permissionIds = uniqueCodes
        .map((code) => codeMap.get(code))
        .filter((id): id is string => typeof id === "string");

      const created = await this.roleRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        name: trimmedName,
        description: normalizeDescription(input.description),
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

    const trimmedName = patch.name !== undefined ? patch.name.trim() : undefined;
    if (trimmedName !== undefined && trimmedName.length < 2) {
      throw new ValidationDomainError(
        "Role name must be at least 2 characters.",
        "INVALID_ROLE_NAME",
      );
    }

    const normalizedPercent =
      patch.maxDiscountPercent !== undefined
        ? parseDiscountPercent(patch.maxDiscountPercent)
        : undefined;

    const normalizedUniqueCodes =
      patch.permissionCodes !== undefined
        ? [...new Set(patch.permissionCodes.map((c) => c.trim()))].filter((c) => c.length > 0)
        : undefined;

    return this.unitOfWork
      .runInTenantTransaction(principal, async () => {
        const caller = await this.roleRepo.getCallerAuthority(
          principal.tenantId,
          principal.membershipId,
        );
        if (!caller) {
          throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
        }

        const existing = await this.roleRepo.findById(roleId);
        if (!existing) {
          throw new NotFoundDomainError(`Role "${roleId}" not found.`, "ROLE_NOT_FOUND");
        }

        if (existing.isSystem && trimmedName !== undefined && trimmedName !== existing.name) {
          throw new ValidationDomainError(
            "System role names cannot be renamed.",
            "SYSTEM_ROLE_IMMUTABLE",
          );
        }

        if (existing.isSystem && existing.name === "Owner") {
          const permissionsChanged =
            normalizedUniqueCodes !== undefined &&
            !haveSamePermissionSet(existing.permissionCodes, normalizedUniqueCodes);
          const discountChanged =
            normalizedPercent !== undefined &&
            compareDecimal(normalizedPercent, existing.maxDiscountPercent) !== 0;
          if (permissionsChanged || discountChanged) {
            throw new ValidationDomainError(
              "The built-in Owner role always retains full administrative access and cannot have its permissions or discount limit modified.",
              "SYSTEM_OWNER_ROLE_IMMUTABLE",
            );
          }
        }

        // Callers cannot modify roles exceeding their own permissions/discount cap,
        // nor raise a role's privileges above their own.
        assertNoRolePrivilegeEscalation(
          caller,
          existing.name,
          existing.permissionCodes,
          existing.maxDiscountPercent,
        );

        let permissionIds: string[] | undefined;
        if (normalizedUniqueCodes !== undefined) {
          const codeMap = await this.roleRepo.findPermissionIdsByCodes(normalizedUniqueCodes);
          const missing = normalizedUniqueCodes.filter((code) => !codeMap.has(code));
          if (missing.length > 0) {
            throw new ValidationDomainError(
              `Unknown permission code(s): ${missing.join(", ")}`,
              "UNKNOWN_PERMISSIONS",
            );
          }
          permissionIds = normalizedUniqueCodes
            .map((code) => codeMap.get(code))
            .filter((id): id is string => typeof id === "string");
        }

        const nextName = trimmedName ?? existing.name;
        const nextPermissionCodes = normalizedUniqueCodes ?? existing.permissionCodes;
        const nextMaxDiscountPercent = normalizedPercent ?? existing.maxDiscountPercent;
        assertNoRolePrivilegeEscalation(
          caller,
          nextName,
          nextPermissionCodes,
          nextMaxDiscountPercent,
        );

        const updated = await this.roleRepo.update(existing.id, principal.tenantId, {
          ...(trimmedName !== undefined ? { name: trimmedName } : {}),
          ...(patch.description !== undefined
            ? { description: normalizeDescription(patch.description) }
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
      })
      .then((updated) => {
        this.sessionVerifier?.invalidateTenant(principal.tenantId);
        return updated;
      });
  }

  async deleteRole(principal: StaffTenantContext, roleId: string): Promise<void> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Branch-scoped users cannot delete tenant-wide roles.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    return this.unitOfWork
      .runInTenantTransaction(principal, async () => {
        const caller = await this.roleRepo.getCallerAuthority(
          principal.tenantId,
          principal.membershipId,
        );
        if (!caller) {
          throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
        }

        const existing = await this.roleRepo.findById(roleId);
        if (!existing) {
          throw new NotFoundDomainError(`Role "${roleId}" not found.`, "ROLE_NOT_FOUND");
        }

        if (existing.isSystem) {
          throw new ValidationDomainError(
            "System roles cannot be deleted.",
            "SYSTEM_ROLE_IMMUTABLE",
          );
        }

        assertNoRolePrivilegeEscalation(
          caller,
          existing.name,
          existing.permissionCodes,
          existing.maxDiscountPercent,
        );

        const assignedCount = await this.roleRepo.countMemberAssignments(
          principal.tenantId,
          existing.id,
        );
        if (assignedCount > 0) {
          throw new ConflictDomainError(
            `Role "${existing.name}" is currently assigned to ${assignedCount} staff member(s). Reassign them before deleting.`,
            "ROLE_IN_USE",
          );
        }

        const hasPendingInvite = await this.roleRepo.hasPendingInvitationForRole(
          principal.tenantId,
          existing.id,
        );
        if (hasPendingInvite) {
          throw new ConflictDomainError(
            `Role "${existing.name}" is referenced by a pending staff invitation and cannot be deleted.`,
            "ROLE_IN_USE",
          );
        }

        await this.roleRepo.delete(existing.id, principal.tenantId);

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "ROLE_DELETED",
          entityType: "ROLE",
          entityId: existing.id,
          oldValues: {
            name: existing.name,
            description: existing.description,
            maxDiscountPercent: existing.maxDiscountPercent,
            permissionCodes: existing.permissionCodes,
          },
          requestId: principal.requestId,
        });
      })
      .then(() => {
        this.sessionVerifier?.invalidateTenant(principal.tenantId);
      });
  }
}
