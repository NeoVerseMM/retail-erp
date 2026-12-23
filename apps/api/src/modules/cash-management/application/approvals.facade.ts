import { Inject, Injectable, Optional } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess, hasBranchPermission } from "../../../common/domain/branch-scope.js";
import { ConflictDomainError, ForbiddenDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  APPROVAL_ACTION_PERMISSION_MAP,
  type ApprovalActionType,
  computeApprovalBindingHash,
} from "../domain/approval-binding.js";
import {
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashManagementRepositoryPort,
} from "../domain/cash-management.repository.js";
import { InvalidPosPinDomainError, PosAccessFacade } from "./pos-access.facade.js";

const APPROVAL_TTL_MS = 10 * 60 * 1000;

export interface IssuedManagerApprovalResult {
  readonly approvalToken: string;
  readonly expiresAt: string;
  readonly approvedById: string;
  readonly approvedByName: string;
  readonly action: ApprovalActionType;
  readonly bindingHash: string;
}

@Injectable()
export class ApprovalsFacade {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CASH_MANAGEMENT_REPOSITORY_PORT)
    private readonly repo: CashManagementRepositoryPort,
    private readonly posAccessFacade: PosAccessFacade,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
  ) {}

  async listEligibleApprovers(
    principal: StaffTenantContext,
    input: {
      readonly branchId: string;
      readonly action?: ApprovalActionType | "DISCOUNT_OVERRIDE";
    },
  ): Promise<
    ReadonlyArray<{
      readonly membershipId: string;
      readonly userId: string;
      readonly displayName: string;
    }>
  > {
    assertBranchAccess(principal, input.branchId);
    const requiredPermission =
      input.action === "DISCOUNT_OVERRIDE"
        ? "sales.discount.override"
        : input.action
          ? APPROVAL_ACTION_PERMISSION_MAP[input.action]
          : null;

    const { candidateMembershipIds, enforceIndependentChecker } =
      await this.unitOfWork.runInTenantTransaction(principal, async () => {
        await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);
        const makerChecker = this.settingsFacade
          ? await this.settingsFacade.getMakerCheckerConfigInCurrentTx()
          : null;
        const enforceIndependent = Boolean(makerChecker?.enabled);
        const creds = await this.repo.listActiveCredentialMemberships(principal.tenantId);
        if (creds.length === 0) {
          return {
            candidateMembershipIds: [] as string[],
            enforceIndependentChecker: enforceIndependent,
          };
        }
        const membershipIds = creds.map((c) => c.membershipId);
        if (this.repo.getBatchStaffBranchAuthz) {
          const authzByMembership = await this.repo.getBatchStaffBranchAuthz(
            principal.tenantId,
            membershipIds,
            input.branchId,
          );
          return {
            candidateMembershipIds: membershipIds.filter((id) => {
              const authz = authzByMembership.get(id);
              if (!authz || !authz.hasBranchAccess) {
                return false;
              }
              return !requiredPermission || authz.permissions.includes(requiredPermission);
            }),
            enforceIndependentChecker: enforceIndependent,
          };
        }

        const matched: string[] = [];
        for (const membershipId of membershipIds) {
          const authz = await this.repo.getStaffBranchAuthz(
            principal.tenantId,
            membershipId,
            input.branchId,
          );
          if (!authz.hasBranchAccess) {
            continue;
          }
          if (requiredPermission && !authz.permissions.includes(requiredPermission)) {
            continue;
          }
          matched.push(membershipId);
        }
        return { candidateMembershipIds: matched, enforceIndependentChecker: enforceIndependent };
      });

    if (candidateMembershipIds.length === 0) {
      return [];
    }

    const memberships = await this.repo.findPlatformMembershipsByIds(
      principal.tenantId,
      candidateMembershipIds,
    );

    const eligible: Array<{
      readonly membershipId: string;
      readonly userId: string;
      readonly displayName: string;
    }> = [];

    for (const membershipId of candidateMembershipIds) {
      const member = memberships.get(membershipId);
      if (!member || !member.isActive || member.status !== "ACTIVE") {
        continue;
      }
      if (enforceIndependentChecker && member.userId === principal.actorId) {
        continue;
      }
      eligible.push({
        membershipId,
        userId: member.userId,
        displayName: member.fullName,
      });
    }

    return eligible.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async createApproval(
    principal: StaffTenantContext,
    input: {
      readonly action: ApprovalActionType;
      readonly branchId: string;
      readonly binding: Readonly<Record<string, string>>;
      readonly approverMembershipId: string;
      readonly approverPin: string;
      readonly reason: string;
    },
  ): Promise<IssuedManagerApprovalResult> {
    assertBranchAccess(principal, input.branchId);
    const requiredPermission = APPROVAL_ACTION_PERMISSION_MAP[input.action];

    try {
      const preloadedCredential = await this.unitOfWork.runInTenantTransaction(
        principal,
        async () => {
          await this.repo.assertActiveBranchExists(principal.tenantId, input.branchId);
          return this.posAccessFacade.readActiveCredentialForPinCheckInCurrentTx(
            principal.tenantId,
            input.approverMembershipId,
          );
        },
      );

      // Verify argon2id PIN + Platform membership snapshot outside the Business DB transaction
      const approver = await this.posAccessFacade.verifyLoadedCredentialAndResolveMember(
        principal.tenantId,
        preloadedCredential,
        input.approverPin,
      );

      return await this.unitOfWork.runInTenantTransaction(principal, async () => {
        await this.posAccessFacade.resetPinFailedAttemptsInCurrentTx(
          principal.tenantId,
          approver.membershipId,
        );

        // Resolve full approver permissions (NOT intersected with POS_PIN_ALLOWED_PERMISSIONS)
        const approverAuthz = await this.repo.getStaffBranchAuthz(
          principal.tenantId,
          approver.membershipId,
          input.branchId,
        );

        if (!approverAuthz.hasBranchAccess) {
          throw new ForbiddenDomainError(
            "Approver does not have branch access for this shop branch.",
            "APPROVER_BRANCH_SCOPE_DENIED",
          );
        }

        if (!approverAuthz.permissions.includes(requiredPermission)) {
          throw new ForbiddenDomainError(
            `Approver does not hold required permission "${requiredPermission}".`,
            "INSUFFICIENT_APPROVER_PERMISSION",
          );
        }

        const makerChecker = this.settingsFacade
          ? await this.settingsFacade.getMakerCheckerConfigInCurrentTx()
          : null;

        if (makerChecker?.enabled && approver.userId === principal.actorId) {
          throw new ForbiddenDomainError(
            "Maker-checker control requires a different authorized approver than the requester.",
            "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
          );
        }

        if (
          approver.userId === principal.actorId &&
          principal.sessionKind !== "POS_PIN" &&
          !hasBranchPermission(principal, input.branchId, requiredPermission)
        ) {
          throw new ForbiddenDomainError(
            "Self-approval is not allowed unless the requester already holds the required permission.",
            "SELF_APPROVAL_NOT_ALLOWED",
          );
        }

        const bindingHash = computeApprovalBindingHash({
          action: input.action,
          branchId: input.branchId,
          binding: input.binding,
        });

        const rawToken = this.passwordHasher.generateOpaqueToken(32);
        const tokenHash = this.passwordHasher.sha256Hex(rawToken);
        const expiresAt = new Date(Date.now() + APPROVAL_TTL_MS);
        const approvalId = uuidv7();
        const trimmedReason = input.reason.trim();

        await this.repo.createApproval({
          id: approvalId,
          tenantId: principal.tenantId,
          branchId: input.branchId,
          action: input.action,
          bindingHash,
          tokenHash,
          reason: trimmedReason,
          requestedById: principal.actorId,
          approvedById: approver.userId,
          expiresAt,
        });

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: approver.userId,
          actorType: "STAFF",
          action: "MANAGER_APPROVAL_GRANTED",
          entityType: "MANAGER_APPROVAL",
          entityId: approvalId,
          newValues: {
            action: input.action,
            branchId: input.branchId,
            bindingHash,
            requestedById: principal.actorId,
            reason: trimmedReason,
            expiresAt: expiresAt.toISOString(),
          },
          requestId: principal.requestId,
        });

        return {
          approvalToken: rawToken,
          expiresAt: expiresAt.toISOString(),
          approvedById: approver.userId,
          approvedByName: approver.fullName,
          action: input.action,
          bindingHash,
        };
      });
    } catch (error) {
      if (error instanceof InvalidPosPinDomainError) {
        await this.posAccessFacade.recordPinFailedAttempt(error.tenantId, error.membershipId);
      }
      throw error;
    }
  }

  async assertPermissionOrConsumeApprovalInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly permission: string;
      readonly action: ApprovalActionType;
      readonly branchId: string;
      readonly binding: Readonly<Record<string, string>>;
      readonly approvalToken?: string | null;
      readonly consumedEntityType: string;
      readonly consumedEntityId: string;
    },
  ): Promise<{ readonly approvedById: string; readonly consumedApprovalId: string | null }> {
    if (hasBranchPermission(principal, input.branchId, input.permission)) {
      return {
        approvedById: principal.actorId,
        consumedApprovalId: null,
      };
    }

    const token = input.approvalToken?.trim() ?? "";
    if (token.length === 0) {
      throw new ForbiddenDomainError(
        `Missing required permission "${input.permission}" or manager approval token.`,
        "MANAGER_APPROVAL_REQUIRED",
      );
    }

    const tokenHash = this.passwordHasher.sha256Hex(token);
    const locked = await this.repo.lockApprovalByTokenHash(principal.tenantId, tokenHash);
    if (!locked) {
      throw new ForbiddenDomainError("Invalid manager approval token.", "INVALID_MANAGER_APPROVAL");
    }

    if (locked.consumedAt !== null) {
      throw new ConflictDomainError(
        "Manager approval token has already been used.",
        "MANAGER_APPROVAL_ALREADY_CONSUMED",
      );
    }

    if (locked.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenDomainError(
        "Manager approval token has expired.",
        "MANAGER_APPROVAL_EXPIRED",
      );
    }

    const expectedHash = computeApprovalBindingHash({
      action: input.action,
      branchId: input.branchId,
      binding: input.binding,
    });

    if (
      locked.action !== input.action ||
      locked.branchId !== input.branchId ||
      locked.requestedById !== principal.actorId ||
      locked.bindingHash !== expectedHash
    ) {
      throw new ForbiddenDomainError(
        "Manager approval token does not match the requested operation or cashier.",
        "MANAGER_APPROVAL_MISMATCH",
      );
    }

    const now = new Date();
    await this.repo.consumeApproval(
      principal.tenantId,
      locked.id,
      now,
      input.consumedEntityType,
      input.consumedEntityId,
    );

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "MANAGER_APPROVAL_CONSUMED",
      entityType: "MANAGER_APPROVAL",
      entityId: locked.id,
      newValues: {
        action: locked.action,
        approvedById: locked.approvedById,
        consumedEntityType: input.consumedEntityType,
        consumedEntityId: input.consumedEntityId,
      },
      requestId: principal.requestId,
    });

    return {
      approvedById: locked.approvedById,
      consumedApprovalId: locked.id,
    };
  }

  /**
   * Consumes a mandatory one-time manager PIN approval token regardless of the caller's
   * role permissions (used for explicit overrides like CREDIT_LIMIT_OVERRIDE).
   */
  async consumeExplicitApprovalInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly action: ApprovalActionType;
      readonly branchId: string;
      readonly binding: Readonly<Record<string, string>>;
      readonly approvalToken?: string | null;
      readonly consumedEntityType: string;
      readonly consumedEntityId: string;
    },
  ): Promise<{ readonly approvedById: string; readonly consumedApprovalId: string }> {
    const token = input.approvalToken?.trim() ?? "";
    if (token.length === 0) {
      throw new ForbiddenDomainError(
        `Manager PIN approval token is required for "${input.action}".`,
        "MANAGER_APPROVAL_REQUIRED",
      );
    }

    const tokenHash = this.passwordHasher.sha256Hex(token);
    const locked = await this.repo.lockApprovalByTokenHash(principal.tenantId, tokenHash);
    if (!locked) {
      throw new ForbiddenDomainError("Invalid manager approval token.", "INVALID_MANAGER_APPROVAL");
    }

    if (locked.consumedAt !== null) {
      throw new ConflictDomainError(
        "Manager approval token has already been used.",
        "MANAGER_APPROVAL_ALREADY_CONSUMED",
      );
    }

    if (locked.expiresAt.getTime() <= Date.now()) {
      throw new ForbiddenDomainError(
        "Manager approval token has expired.",
        "MANAGER_APPROVAL_EXPIRED",
      );
    }

    const expectedHash = computeApprovalBindingHash({
      action: input.action,
      branchId: input.branchId,
      binding: input.binding,
    });

    if (
      locked.action !== input.action ||
      locked.branchId !== input.branchId ||
      locked.requestedById !== principal.actorId ||
      locked.bindingHash !== expectedHash
    ) {
      throw new ForbiddenDomainError(
        "Manager approval token does not match the requested operation or cashier.",
        "MANAGER_APPROVAL_MISMATCH",
      );
    }

    const now = new Date();
    await this.repo.consumeApproval(
      principal.tenantId,
      locked.id,
      now,
      input.consumedEntityType,
      input.consumedEntityId,
    );

    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "MANAGER_APPROVAL_CONSUMED",
      entityType: "MANAGER_APPROVAL",
      entityId: locked.id,
      newValues: {
        action: locked.action,
        approvedById: locked.approvedById,
        consumedEntityType: input.consumedEntityType,
        consumedEntityId: input.consumedEntityId,
      },
      requestId: principal.requestId,
    });

    return {
      approvedById: locked.approvedById,
      consumedApprovalId: locked.id,
    };
  }
}
