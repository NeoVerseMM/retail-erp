import { createHash, randomBytes } from "node:crypto";
import { Inject, Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { JwtService } from "@nestjs/jwt";
import { compareDecimal, normalizeBilingualText } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  BadRequestDomainError,
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  UnauthorizedDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type {
  PlatformAdminPrincipal,
  StaffTenantContext,
} from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import {
  generateBase32Secret,
  TotpMfaService,
} from "../../../common/infrastructure/security/totp-mfa.service.js";
import {
  isUserCurrentlyLocked,
  STAFF_LOCKOUT_MINUTES,
  STAFF_MAX_FAILED_ATTEMPTS,
} from "../../../common/infrastructure/security/user-lockout.util.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import {
  INVITATION_DELIVERY_PORT,
  type InvitationDeliveryPort,
} from "./invitation-delivery.port.js";
import {
  USERS_REPOSITORY_PORT,
  type AcceptedInvitationResult,
  type CallerAuthorityRecord,
  type RoleAssignmentInput,
  type StaffInvitationSummaryRecord,
  type TenantStaffMemberRecord,
  type UpdateUserPreferencesInput,
  type UserPreferencesRecord,
  type UserProfileRecord,
  type UserSecurityCredentialRecord,
  type UsersRepositoryPort,
  type ValidatedRoleDescriptor,
} from "../domain/users.repository.js";

export type UserSelfPrincipal = StaffTenantContext | PlatformAdminPrincipal;

const INVITATION_TTL_HOURS = 72;
const MFA_ENROLLMENT_TTL_SECONDS = 600;
const MFA_ENROLLMENT_AUDIENCE = "retail-erp:mfa-enroll";
const MFA_ISSUER_NAME = "Retail ERP";

interface MfaEnrollmentClaims {
  readonly sub: string;
  readonly aud: string;
  readonly purpose: "mfa_enroll";
  readonly secretEnc: string;
}

function assertUnrestrictedBranchScope(principal: StaffTenantContext): void {
  if (principal.allowedBranchIds) {
    throw new ForbiddenDomainError(
      "Staff user administration requires unrestricted tenant branch access.",
      "BRANCH_SCOPE_RESTRICTED",
    );
  }
}

function deduplicateAssignments(
  assignments: readonly RoleAssignmentInput[],
): RoleAssignmentInput[] {
  const seen = new Set<string>();
  const result: RoleAssignmentInput[] = [];
  for (const item of assignments) {
    const branchId = item.branchId ?? null;
    const key = `${item.roleId}:${branchId ?? "*"}`;
    if (seen.has(key)) {
      continue;
    }
    seen.add(key);
    result.push({ roleId: item.roleId, branchId });
  }
  return result;
}

function hashInvitationToken(rawToken: string): string {
  return createHash("sha256").update(rawToken.trim(), "utf8").digest("hex");
}

function isOwnerSystemRole(role: ValidatedRoleDescriptor): boolean {
  return role.isSystem === true && role.name === "Owner";
}

function assertNoPrivilegeEscalation(
  caller: CallerAuthorityRecord,
  targetIsOwner: boolean,
  targetRoles: readonly ValidatedRoleDescriptor[],
): void {
  const targetHasOwnerRole = targetRoles.some(isOwnerSystemRole);
  if ((targetIsOwner || targetHasOwnerRole) && !caller.isOwner) {
    throw new ForbiddenDomainError(
      "Only a tenant owner may grant owner privileges.",
      "OWNER_PRIVILEGE_REQUIRED",
    );
  }

  if (caller.isOwner) {
    return;
  }

  const callerPermissions = new Set(caller.permissionCodes);
  for (const role of targetRoles) {
    for (const perm of role.permissionCodes) {
      if (!callerPermissions.has(perm)) {
        throw new ForbiddenDomainError(
          `Role "${role.name}" grants permission "${perm}" exceeding your own privileges.`,
          "PRIVILEGE_ESCALATION_FORBIDDEN",
        );
      }
    }
    if (compareDecimal(role.maxDiscountPercent, caller.maxDiscountPercent) > 0) {
      throw new ForbiddenDomainError(
        `Role "${role.name}" discount ceiling (${role.maxDiscountPercent}%) exceeds your own (${caller.maxDiscountPercent}%).`,
        "PRIVILEGE_ESCALATION_FORBIDDEN",
      );
    }
  }
}

@Injectable()
export class UsersService {
  private readonly logger = new Logger(UsersService.name);

  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(USERS_REPOSITORY_PORT) private readonly usersRepo: UsersRepositoryPort,
    @Inject(INVITATION_DELIVERY_PORT) private readonly invitationDelivery: InvitationDeliveryPort,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly sessionVerifier?: AuthSessionVerifierAdapter,
    @Optional() private readonly totpMfa?: TotpMfaService,
    @Optional() private readonly jwtService?: JwtService,
    @Optional() private readonly configService?: ConfigService,
  ) {}

  private async assertUserQuotaAvailable(
    tenantId: string,
    options: { readonly includePendingInvitations?: boolean } = {},
  ): Promise<void> {
    const maxUsers = await this.usersRepo.getSubscriptionMaxUsers(tenantId);
    if (maxUsers === null) {
      throw new ForbiddenDomainError(
        "An active subscription plan is required to add, invite, or reactivate staff members.",
        "SUBSCRIPTION_INACTIVE",
      );
    }
    const currentCount = await this.usersRepo.countActiveOrInvitedMembers(tenantId);
    const pendingInvitations = options.includePendingInvitations
      ? await this.usersRepo.countPendingActiveInvitations(tenantId)
      : 0;
    if (currentCount + pendingInvitations >= maxUsers) {
      throw new ValidationDomainError(
        `Active subscription plan user limit (${maxUsers}) reached.`,
        "PLAN_USER_LIMIT_REACHED",
      );
    }
  }

  async listUsers(
    principal: StaffTenantContext,
    filter: {
      readonly status?: "INVITED" | "ACTIVE" | "SUSPENDED";
      readonly search?: string;
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
    },
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.usersRepo.listPaginated(principal.tenantId, filter);
      return {
        data: result.items,
        meta: buildPaginationMeta(filter.page, filter.limit, result.totalItems),
      };
    });
  }

  async addUser(
    principal: StaffTenantContext,
    input: {
      readonly email: string;
      readonly fullName: string;
      readonly phone?: string | null;
      readonly password: string;
      readonly isOwner: boolean;
      readonly roleAssignments: readonly RoleAssignmentInput[];
    },
  ): Promise<TenantStaffMemberRecord> {
    assertUnrestrictedBranchScope(principal);

    const normalizedEmail = input.email.trim().toLowerCase();
    const assignments = deduplicateAssignments(input.roleAssignments);
    if (assignments.length === 0) {
      throw new ValidationDomainError(
        "At least one role assignment is required.",
        "ROLE_ASSIGNMENT_REQUIRED",
      );
    }

    const trimmedName = input.fullName.trim();
    if (trimmedName.length < 2) {
      throw new ValidationDomainError(
        "fullName (minimum 2 characters) is required when creating a staff user.",
        "FULL_NAME_REQUIRED",
      );
    }
    this.passwordHasher.validateStaffPasswordStrength(input.password);

    const passwordHash = await this.passwordHasher.hashSecret(input.password);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const caller = await this.usersRepo.getCallerAuthority(
        principal.tenantId,
        principal.membershipId,
      );
      if (!caller) {
        throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
      }

      const roleIds = [...new Set(assignments.map((a) => a.roleId))];
      const branchIds = [
        ...new Set(
          assignments
            .map((a) => a.branchId)
            .filter((b): b is string => typeof b === "string" && b.length > 0),
        ),
      ];

      const refs = await this.usersRepo.validateRolesAndBranches(roleIds, branchIds);
      if (!refs.validRoles) {
        throw new ValidationDomainError(
          "One or more roleIds do not exist in this tenant.",
          "INVALID_ROLE",
        );
      }
      if (!refs.validBranches) {
        throw new ValidationDomainError(
          "One or more branchIds do not exist in this tenant.",
          "INVALID_BRANCH",
        );
      }

      assertNoPrivilegeEscalation(caller, input.isOwner, refs.roles);

      const sameTenantMember = await this.usersRepo.findByTenantAndEmail(
        principal.tenantId,
        normalizedEmail,
      );
      if (sameTenantMember) {
        throw new ConflictDomainError(
          "User is already a member of this tenant.",
          "MEMBERSHIP_CONFLICT",
        );
      }

      const existingPlatformUser = await this.usersRepo.findGlobalUserByEmail(normalizedEmail);
      if (existingPlatformUser) {
        throw new ConflictDomainError(
          "This email is already registered on the platform. Use staff invitations to grant tenant access with user consent.",
          "EMAIL_ALREADY_REGISTERED",
        );
      }

      await this.assertUserQuotaAvailable(principal.tenantId);

      const created = await this.usersRepo.createMember({
        tenantId: principal.tenantId,
        newUser: {
          id: uuidv7(),
          email: normalizedEmail,
          passwordHash,
          fullName: trimmedName,
          phone: input.phone?.trim() ? input.phone.trim() : null,
        },
        membershipId: uuidv7(),
        isOwner: input.isOwner,
        status: "ACTIVE",
        roleAssignments: assignments,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STAFF_MEMBER_ADDED",
        entityType: "TENANT_MEMBERSHIP",
        entityId: created.membershipId,
        newValues: {
          email: created.email,
          isOwner: created.isOwner,
          status: created.status,
          roleAssignments: created.roleAssignments,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async inviteUser(
    principal: StaffTenantContext,
    input: {
      readonly email: string;
      readonly isOwner: boolean;
      readonly roleAssignments: readonly RoleAssignmentInput[];
    },
  ): Promise<StaffInvitationSummaryRecord> {
    assertUnrestrictedBranchScope(principal);

    const normalizedEmail = input.email.trim().toLowerCase();
    const assignments = deduplicateAssignments(input.roleAssignments);
    if (assignments.length === 0) {
      throw new ValidationDomainError(
        "At least one role assignment is required.",
        "ROLE_ASSIGNMENT_REQUIRED",
      );
    }

    const rawToken = randomBytes(32).toString("base64url");
    const tokenHash = hashInvitationToken(rawToken);
    const expiresAt = new Date(Date.now() + INVITATION_TTL_HOURS * 60 * 60 * 1000);

    const { invitation, tenantName } = await this.unitOfWork.runInTenantTransaction(
      principal,
      async () => {
        const caller = await this.usersRepo.getCallerAuthority(
          principal.tenantId,
          principal.membershipId,
        );
        if (!caller) {
          throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
        }

        const roleIds = [...new Set(assignments.map((a) => a.roleId))];
        const branchIds = [
          ...new Set(
            assignments
              .map((a) => a.branchId)
              .filter((b): b is string => typeof b === "string" && b.length > 0),
          ),
        ];

        const refs = await this.usersRepo.validateRolesAndBranches(roleIds, branchIds);
        if (!refs.validRoles) {
          throw new ValidationDomainError(
            "One or more roleIds do not exist in this tenant.",
            "INVALID_ROLE",
          );
        }
        if (!refs.validBranches) {
          throw new ValidationDomainError(
            "One or more branchIds do not exist in this tenant.",
            "INVALID_BRANCH",
          );
        }

        assertNoPrivilegeEscalation(caller, input.isOwner, refs.roles);

        const sameTenantMember = await this.usersRepo.findByTenantAndEmail(
          principal.tenantId,
          normalizedEmail,
        );
        if (sameTenantMember) {
          throw new ConflictDomainError(
            "User is already a member of this tenant.",
            "MEMBERSHIP_CONFLICT",
          );
        }

        await this.assertUserQuotaAvailable(principal.tenantId, {
          includePendingInvitations: true,
        });

        const resolvedTenantName = await this.usersRepo.getTenantName(principal.tenantId);

        const created = await this.usersRepo.createStaffInvitation({
          id: uuidv7(),
          tenantId: principal.tenantId,
          email: normalizedEmail,
          isOwner: input.isOwner,
          roleAssignments: assignments,
          tokenHash,
          invitedById: principal.actorId,
          expiresAt,
        });

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "STAFF_INVITATION_CREATED",
          entityType: "STAFF_INVITATION",
          entityId: created.id,
          newValues: {
            email: created.email,
            isOwner: created.isOwner,
            expiresAt: created.expiresAt.toISOString(),
          },
          requestId: principal.requestId,
        });

        return { invitation: created, tenantName: resolvedTenantName };
      },
    );

    await this.invitationDelivery.dispatchStaffInvitation({
      tenantId: principal.tenantId,
      tenantName,
      email: invitation.email,
      token: rawToken,
      expiresAt: invitation.expiresAt,
    });

    return invitation;
  }

  async listInvitations(
    principal: StaffTenantContext,
  ): Promise<readonly StaffInvitationSummaryRecord[]> {
    assertUnrestrictedBranchScope(principal);
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.usersRepo.listStaffInvitations(principal.tenantId),
    );
  }

  async acceptInvitation(
    principal: StaffTenantContext,
    rawToken: string,
  ): Promise<AcceptedInvitationResult> {
    this.assertPasswordSession(principal);
    const tokenHash = hashInvitationToken(rawToken);
    const target = await this.usersRepo.findInvitationTargetByTokenHash(tokenHash);
    if (!target) {
      throw new NotFoundDomainError("Invitation token is invalid.", "INVALID_INVITATION_TOKEN");
    }

    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: target.tenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      async () => {
        const result = await this.usersRepo.lockAndAcceptInvitationInTenantTx({
          tokenHash,
          tenantId: target.tenantId,
          tenantSlug: target.tenantSlug,
          tenantName: target.tenantName,
          actorUserId: principal.actorId,
        });

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: target.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "STAFF_INVITATION_ACCEPTED",
          entityType: "TENANT_MEMBERSHIP",
          entityId: result.accepted.membershipId,
          newValues: {
            email: result.email,
            invitedById: result.invitedById,
            status: result.accepted.status,
          },
          requestId: principal.requestId,
        });

        return result.accepted;
      },
    );
  }

  async updateUser(
    principal: StaffTenantContext,
    membershipId: string,
    patch: {
      readonly isOwner?: boolean;
      readonly status?: "ACTIVE" | "SUSPENDED";
      readonly roleAssignments?: readonly RoleAssignmentInput[];
    },
  ): Promise<TenantStaffMemberRecord> {
    assertUnrestrictedBranchScope(principal);

    const normalizedAssignments = patch.roleAssignments
      ? deduplicateAssignments(patch.roleAssignments)
      : undefined;
    if (normalizedAssignments && normalizedAssignments.length === 0) {
      throw new ValidationDomainError(
        "At least one role assignment is required.",
        "ROLE_ASSIGNMENT_REQUIRED",
      );
    }

    return this.unitOfWork
      .runInTenantTransaction(principal, async () => {
        const caller = await this.usersRepo.getCallerAuthority(
          principal.tenantId,
          principal.membershipId,
        );
        if (!caller) {
          throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
        }

        const existing = await this.usersRepo.findByMembershipId(principal.tenantId, membershipId);
        if (!existing) {
          throw new NotFoundDomainError(
            `Staff membership "${membershipId}" not found.`,
            "MEMBERSHIP_NOT_FOUND",
          );
        }

        if (existing.userId === principal.actorId && patch.status === "SUSPENDED") {
          throw new ValidationDomainError(
            "You cannot suspend your own active staff membership.",
            "CANNOT_SUSPEND_SELF",
          );
        }

        const isSelfTarget =
          existing.membershipId === principal.membershipId || existing.userId === principal.actorId;
        if (isSelfTarget && (patch.isOwner !== undefined || patch.roleAssignments !== undefined)) {
          throw new ForbiddenDomainError(
            "You cannot modify your own owner flag or role assignments.",
            "CANNOT_MODIFY_OWN_PRIVILEGES",
          );
        }

        const existingRoleIds = [...new Set(existing.roleAssignments.map((a) => a.roleId))];
        const existingRoleRefs =
          existingRoleIds.length > 0
            ? await this.usersRepo.validateRolesAndBranches(existingRoleIds, [])
            : { validRoles: true, validBranches: true, roles: [] };
        const existingIsOwnerEquivalent =
          existing.isOwner || existingRoleRefs.roles.some(isOwnerSystemRole);

        if ((existingIsOwnerEquivalent || patch.isOwner === true) && !caller.isOwner) {
          throw new ForbiddenDomainError(
            "Only a tenant owner may grant, revoke, or modify an owner membership.",
            "OWNER_PRIVILEGE_REQUIRED",
          );
        }

        if (
          patch.status !== undefined ||
          patch.roleAssignments !== undefined ||
          patch.isOwner !== undefined
        ) {
          assertNoPrivilegeEscalation(caller, existingIsOwnerEquivalent, existingRoleRefs.roles);
        }

        const willRemainActiveOwner =
          (patch.isOwner ?? existing.isOwner) && (patch.status ?? existing.status) === "ACTIVE";
        if (existing.isOwner && !willRemainActiveOwner) {
          const otherActiveOwners = await this.usersRepo.countActiveOwners(
            principal.tenantId,
            existing.membershipId,
          );
          if (otherActiveOwners === 0) {
            throw new ValidationDomainError(
              "Tenant must retain at least one active owner membership.",
              "LAST_OWNER_REQUIRED",
            );
          }
        }

        if (normalizedAssignments) {
          const roleIds = [...new Set(normalizedAssignments.map((a) => a.roleId))];
          const branchIds = [
            ...new Set(
              normalizedAssignments
                .map((a) => a.branchId)
                .filter((b): b is string => typeof b === "string" && b.length > 0),
            ),
          ];
          const refs = await this.usersRepo.validateRolesAndBranches(roleIds, branchIds);
          if (!refs.validRoles) {
            throw new ValidationDomainError(
              "One or more roleIds do not exist in this tenant.",
              "INVALID_ROLE",
            );
          }
          if (!refs.validBranches) {
            throw new ValidationDomainError(
              "One or more branchIds do not exist in this tenant.",
              "INVALID_BRANCH",
            );
          }

          assertNoPrivilegeEscalation(
            caller,
            patch.isOwner ?? existingIsOwnerEquivalent,
            refs.roles,
          );
        }

        if (existing.status === "SUSPENDED" && patch.status === "ACTIVE") {
          await this.assertUserQuotaAvailable(principal.tenantId);
        }

        const updated = await this.usersRepo.updateMember(
          principal.tenantId,
          existing.membershipId,
          existing.userId,
          {
            isOwner: patch.isOwner,
            status: patch.status,
            roleAssignments: normalizedAssignments,
          },
        );

        try {
          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "STAFF_MEMBER_UPDATED",
            entityType: "TENANT_MEMBERSHIP",
            entityId: updated.membershipId,
            oldValues: {
              isOwner: existing.isOwner,
              status: existing.status,
              roleAssignments: existing.roleAssignments,
            },
            newValues: {
              isOwner: updated.isOwner,
              status: updated.status,
              roleAssignments: updated.roleAssignments,
            },
            requestId: principal.requestId,
          });
        } catch (auditErr) {
          if (patch.isOwner !== undefined || patch.status !== undefined) {
            await this.usersRepo.compensateMemberPlatformUpdate?.({
              tenantId: principal.tenantId,
              membershipId: existing.membershipId,
              isOwner: existing.isOwner,
              status: existing.status,
            });
          }
          throw auditErr;
        }

        return updated;
      })
      .then((updated) => {
        this.sessionVerifier?.invalidateUser(updated.userId);
        return updated;
      });
  }

  async adminResetStaffPassword(
    principal: StaffTenantContext,
    membershipId: string,
    newPassword: string,
  ): Promise<{
    readonly success: true;
    readonly membershipId: string;
    readonly revokedSessionsCount: number;
  }> {
    this.assertPasswordSession(principal);
    assertUnrestrictedBranchScope(principal);
    this.passwordHasher.validateStaffPasswordStrength(newPassword);

    const target = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const caller = await this.usersRepo.getCallerAuthority(
        principal.tenantId,
        principal.membershipId,
      );
      if (!caller) {
        throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
      }

      const existing = await this.usersRepo.findByMembershipId(principal.tenantId, membershipId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Staff membership "${membershipId}" not found.`,
          "MEMBERSHIP_NOT_FOUND",
        );
      }

      const isSelfTarget =
        existing.membershipId === principal.membershipId || existing.userId === principal.actorId;
      if (isSelfTarget) {
        throw new ValidationDomainError(
          "Use Change Password in My Profile to update your own password.",
          "CANNOT_RESET_OWN_PASSWORD",
        );
      }

      if (existing.status === "INVITED") {
        throw new ValidationDomainError(
          "Cannot reset password for an unaccepted staff invitation.",
          "INVITATION_PENDING",
        );
      }

      const existingRoleIds = [...new Set(existing.roleAssignments.map((a) => a.roleId))];
      const existingRoleRefs =
        existingRoleIds.length > 0
          ? await this.usersRepo.validateRolesAndBranches(existingRoleIds, [])
          : { validRoles: true, validBranches: true, roles: [] };
      const existingIsOwnerEquivalent =
        existing.isOwner || existingRoleRefs.roles.some(isOwnerSystemRole);

      if (existingIsOwnerEquivalent && !caller.isOwner) {
        throw new ForbiddenDomainError(
          "Only a tenant owner may reset an owner account password.",
          "OWNER_PRIVILEGE_REQUIRED",
        );
      }

      assertNoPrivilegeEscalation(caller, existingIsOwnerEquivalent, existingRoleRefs.roles);

      const targetCred = await this.usersRepo.findUserSecurityCredential(existing.userId);
      if (!targetCred || !targetCred.isActive) {
        throw new ForbiddenDomainError(
          "Target user account is inactive or unavailable.",
          "USER_INACTIVE",
        );
      }
      if (targetCred.platformRole !== "NONE") {
        throw new ForbiddenDomainError(
          "Platform Super-Admin passwords cannot be reset from a tenant workspace.",
          "SUPERADMIN_PASSWORD_RESET_FORBIDDEN",
        );
      }

      const otherActiveMemberships = await this.usersRepo.countOtherActiveTenantMemberships(
        existing.userId,
        principal.tenantId,
      );
      if (otherActiveMemberships > 0) {
        throw new ForbiddenDomainError(
          "This user belongs to multiple shop workspaces. Contact Platform Support or have the user change their own password.",
          "CROSS_TENANT_USER_PASSWORD_RESET_FORBIDDEN",
        );
      }

      return existing;
    });

    const newPasswordHash = await this.passwordHasher.hashSecret(newPassword);
    const revokedSessionsCount = await this.usersRepo.adminResetUserPasswordAndRevokeAllSessions({
      actorUserId: principal.actorId,
      targetUserId: target.userId,
      newPasswordHash,
      targetTenantId: principal.tenantId,
      requestId: principal.requestId,
    });

    this.sessionVerifier?.invalidateUser(target.userId);

    try {
      await this.unitOfWork.runInTenantTransaction(principal, async () => {
        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "STAFF_PASSWORD_RESET_BY_ADMIN",
          entityType: "TENANT_MEMBERSHIP",
          entityId: target.membershipId,
          newValues: {
            targetUserId: target.userId,
            revokedSessionsCount,
          },
          requestId: principal.requestId,
        });
      });
    } catch (error) {
      const reason = error instanceof Error ? error.name : "UnknownError";
      this.logger.error(
        `CROSS_DB_AUDIT_WRITE_FAILED action=STAFF_PASSWORD_RESET_BY_ADMIN tenantId=${principal.tenantId} targetMembershipId=${target.membershipId} requestId=${principal.requestId} reason=${reason}`,
      );
    }

    return {
      success: true,
      membershipId: target.membershipId,
      revokedSessionsCount,
    };
  }

  async getMyPreferences(userId: string): Promise<UserPreferencesRecord> {
    return this.usersRepo.getOrCreateUserPreferences(userId);
  }

  async updateMyPreferences(
    userId: string,
    patch: UpdateUserPreferencesInput,
  ): Promise<UserPreferencesRecord> {
    return this.usersRepo.updateUserPreferences(userId, patch);
  }

  async getMyProfile(userId: string): Promise<UserProfileRecord> {
    const profile = await this.usersRepo.findUserProfile(userId);
    if (!profile) {
      throw new NotFoundDomainError("User account not found.", "USER_NOT_FOUND");
    }
    return profile;
  }

  async updateMyProfile(
    principal: UserSelfPrincipal,
    patch: {
      readonly fullName?: string;
      readonly phone?: string | null;
    },
  ): Promise<UserProfileRecord> {
    this.assertPasswordSession(principal);
    let normalizedFullName: string | undefined;
    if (patch.fullName !== undefined) {
      normalizedFullName = normalizeBilingualText(patch.fullName);
      if (normalizedFullName.length === 0 || normalizedFullName.length > 160) {
        throw new ValidationDomainError(
          "fullName must be between 1 and 160 characters.",
          "FULL_NAME_REQUIRED",
        );
      }
    }

    let normalizedPhone: string | null | undefined;
    if (patch.phone !== undefined) {
      if (patch.phone === null) {
        normalizedPhone = null;
      } else {
        const trimmed = patch.phone.trim();
        if (trimmed.length > 32) {
          throw new ValidationDomainError("phone must be at most 32 characters.", "INVALID_PHONE");
        }
        normalizedPhone = trimmed.length > 0 ? trimmed : null;
      }
    }

    if (normalizedFullName === undefined && normalizedPhone === undefined) {
      return this.getMyProfile(principal.actorId);
    }

    const updated = await this.usersRepo.updateUserProfile(
      principal.actorId,
      {
        fullName: normalizedFullName,
        phone: normalizedPhone,
      },
      {
        actorType: principal.actorType,
        targetTenantId: principal.actorType === "STAFF" ? principal.tenantId : null,
        requestId: principal.requestId,
      },
    );
    if (!updated) {
      throw new NotFoundDomainError("User account not found.", "USER_NOT_FOUND");
    }

    if (principal.actorType === "STAFF") {
      await this.recordBestEffortStaffSelfAudit(principal, {
        action: "USER_PROFILE_UPDATED",
        oldValues: {
          fullName: updated.previous.fullName,
          phone: updated.previous.phone,
        },
        newValues: {
          fullName: updated.current.fullName,
          phone: updated.current.phone,
        },
      });
    }

    return updated.current;
  }

  async changeMyPassword(
    principal: UserSelfPrincipal,
    input: {
      readonly currentPassword: string;
      readonly newPassword: string;
      readonly currentRefreshToken?: string;
    },
  ): Promise<{ readonly success: true; readonly revokedOtherSessionsCount: number }> {
    this.assertPasswordSession(principal);
    if (input.newPassword === input.currentPassword) {
      throw new BadRequestDomainError(
        "New password must be different from your current password.",
        "PASSWORD_UNCHANGED",
      );
    }

    this.passwordHasher.validateStaffPasswordStrength(input.newPassword);

    await this.verifyCurrentPasswordForSelf(principal.actorId, input.currentPassword);

    const newPasswordHash = await this.passwordHasher.hashSecret(input.newPassword);
    const currentRefreshTokenHash = input.currentRefreshToken
      ? this.passwordHasher.sha256Hex(input.currentRefreshToken)
      : undefined;

    const revokedOtherSessionsCount = await this.usersRepo.updatePasswordAndRevokeOtherSessions({
      userId: principal.actorId,
      newPasswordHash,
      currentRefreshTokenHash,
      actorType: principal.actorType,
      targetTenantId: principal.actorType === "STAFF" ? principal.tenantId : null,
      requestId: principal.requestId,
    });

    this.sessionVerifier?.invalidateUser(principal.actorId);

    if (principal.actorType === "STAFF") {
      await this.recordBestEffortStaffSelfAudit(principal, {
        action: "USER_PASSWORD_CHANGED",
        newValues: { revokedOtherSessionsCount },
      });
    }

    return {
      success: true,
      revokedOtherSessionsCount,
    };
  }

  async revokeAllSessions(
    principal: UserSelfPrincipal,
  ): Promise<{ readonly success: true; readonly revokedSessionsCount: number }> {
    this.assertPasswordSession(principal);
    const revokedSessionsCount = await this.usersRepo.revokeAllUserSessions({
      userId: principal.actorId,
      actorType: principal.actorType,
      targetTenantId: principal.actorType === "STAFF" ? principal.tenantId : null,
      requestId: principal.requestId,
    });

    this.sessionVerifier?.invalidateUser(principal.actorId);

    if (principal.actorType === "STAFF") {
      await this.recordBestEffortStaffSelfAudit(principal, {
        action: "USER_SESSIONS_REVOKED",
        newValues: { revokedSessionsCount },
      });
    }

    return {
      success: true,
      revokedSessionsCount,
    };
  }

  async getMyMfaStatus(
    principal: UserSelfPrincipal,
  ): Promise<{ readonly enabled: boolean; readonly required: boolean }> {
    const credential = await this.usersRepo.findUserSecurityCredential(principal.actorId);
    if (!credential || !credential.isActive) {
      throw new UnauthorizedDomainError(
        "User account is inactive or unavailable.",
        "INVALID_SESSION",
      );
    }
    return {
      enabled: Boolean(credential.mfaSecretEnc),
      required: credential.platformRole === "SUPER_ADMIN",
    };
  }

  async enrollMyMfa(
    principal: UserSelfPrincipal,
    currentPassword: string,
  ): Promise<{
    readonly enrollmentToken: string;
    readonly secret: string;
    readonly otpauthUrl: string;
    readonly expiresInSeconds: number;
  }> {
    this.assertPasswordSession(principal);
    if (!this.totpMfa || !this.jwtService) {
      throw new Error("TotpMfaService and JwtService are required for MFA enrollment.");
    }

    const credential = await this.verifyCurrentPasswordForSelf(principal.actorId, currentPassword);
    if (credential.mfaSecretEnc) {
      throw new ConflictDomainError(
        "Two-factor authentication is already enabled.",
        "MFA_ALREADY_ENABLED",
      );
    }

    const secret = generateBase32Secret(20);
    const secretEnc = this.totpMfa.encryptSecret(secret);
    const enrollmentToken = await this.jwtService.signAsync(
      {
        sub: principal.actorId,
        aud: MFA_ENROLLMENT_AUDIENCE,
        purpose: "mfa_enroll",
        secretEnc,
      } satisfies MfaEnrollmentClaims,
      {
        secret: this.resolveJwtSecret(),
        issuer: "retail-erp-api",
        expiresIn: `${MFA_ENROLLMENT_TTL_SECONDS}s`,
      },
    );

    const accountLabel = encodeURIComponent(credential.email);
    const issuerLabel = encodeURIComponent(MFA_ISSUER_NAME);
    const otpauthUrl = `otpauth://totp/${issuerLabel}:${accountLabel}?secret=${secret}&issuer=${issuerLabel}&algorithm=SHA1&digits=6&period=30`;

    return {
      enrollmentToken,
      secret,
      otpauthUrl,
      expiresInSeconds: MFA_ENROLLMENT_TTL_SECONDS,
    };
  }

  async confirmMyMfa(
    principal: UserSelfPrincipal,
    input: { readonly enrollmentToken: string; readonly code: string },
  ): Promise<{ readonly enabled: true }> {
    this.assertPasswordSession(principal);
    if (!this.totpMfa || !this.jwtService) {
      throw new Error("TotpMfaService and JwtService are required for MFA confirmation.");
    }

    let claims: MfaEnrollmentClaims;
    try {
      claims = await this.jwtService.verifyAsync<MfaEnrollmentClaims>(input.enrollmentToken, {
        secret: this.resolveJwtSecret(),
        algorithms: ["HS256"],
        issuer: "retail-erp-api",
        audience: MFA_ENROLLMENT_AUDIENCE,
      });
    } catch {
      throw new UnauthorizedDomainError(
        "Invalid or expired MFA enrollment token.",
        "INVALID_MFA_ENROLLMENT_TOKEN",
      );
    }

    if (
      claims.sub !== principal.actorId ||
      claims.purpose !== "mfa_enroll" ||
      typeof claims.secretEnc !== "string"
    ) {
      throw new UnauthorizedDomainError(
        "Invalid or expired MFA enrollment token.",
        "INVALID_MFA_ENROLLMENT_TOKEN",
      );
    }

    const credential = await this.usersRepo.findUserSecurityCredential(principal.actorId);
    if (!credential || !credential.isActive) {
      throw new UnauthorizedDomainError(
        "User account is inactive or unavailable.",
        "INVALID_SESSION",
      );
    }
    if (isUserCurrentlyLocked(credential.lockedUntil)) {
      throw new AccountLockedDomainError(
        "Account is temporarily locked due to repeated failed verification attempts.",
      );
    }

    const matchedCounter = this.totpMfa.verifyEncryptedTotpWithCounter(
      claims.secretEnc,
      input.code,
    );
    if (matchedCounter === null) {
      const lockedNow = await this.usersRepo.recordFailedPasswordVerification(
        principal.actorId,
        STAFF_MAX_FAILED_ATTEMPTS,
        STAFF_LOCKOUT_MINUTES,
      );
      if (lockedNow) {
        throw new AccountLockedDomainError(
          "Account has been locked for 15 minutes due to repeated failed attempts.",
        );
      }
      throw new UnauthorizedDomainError("Invalid TOTP authenticator code.", "INVALID_MFA_CODE");
    }

    const confirmed = await this.usersRepo.confirmUserMfaEnrollment({
      userId: principal.actorId,
      mfaSecretEnc: claims.secretEnc,
      initialTotpCounter: matchedCounter,
      actorType: principal.actorType,
      targetTenantId: principal.actorType === "STAFF" ? principal.tenantId : null,
      requestId: principal.requestId,
    });
    if (!confirmed) {
      throw new ConflictDomainError(
        "Two-factor authentication is already enabled or account is inactive.",
        "MFA_ALREADY_ENABLED",
      );
    }

    this.sessionVerifier?.invalidateUser(principal.actorId);

    if (principal.actorType === "STAFF") {
      await this.recordBestEffortStaffSelfAudit(principal, {
        action: "USER_MFA_ENABLED",
        newValues: { enabled: true },
      });
    }

    return { enabled: true };
  }

  async disableMyMfa(
    principal: UserSelfPrincipal,
    input: { readonly currentPassword: string; readonly code: string },
  ): Promise<{ readonly enabled: false }> {
    this.assertPasswordSession(principal);
    if (!this.totpMfa) {
      throw new Error("TotpMfaService is required to disable MFA.");
    }

    const credential = await this.verifyCurrentPasswordForSelf(
      principal.actorId,
      input.currentPassword,
    );
    if (credential.platformRole === "SUPER_ADMIN") {
      throw new ForbiddenDomainError(
        "Platform Super-Admin TOTP MFA cannot be disabled.",
        "MFA_REQUIRED_FOR_PLATFORM",
      );
    }
    if (!credential.mfaSecretEnc) {
      throw new BadRequestDomainError(
        "Two-factor authentication is not enabled.",
        "MFA_NOT_ENABLED",
      );
    }

    const matchedCounter = this.totpMfa.verifyEncryptedTotpWithCounter(
      credential.mfaSecretEnc,
      input.code,
    );
    if (matchedCounter === null) {
      const lockedNow = await this.usersRepo.recordFailedPasswordVerification(
        principal.actorId,
        STAFF_MAX_FAILED_ATTEMPTS,
        STAFF_LOCKOUT_MINUTES,
      );
      if (lockedNow) {
        throw new AccountLockedDomainError(
          "Account has been locked for 15 minutes due to repeated failed attempts.",
        );
      }
      throw new UnauthorizedDomainError("Invalid TOTP authenticator code.", "INVALID_MFA_CODE");
    }

    const disabled = await this.usersRepo.disableUserMfa({
      userId: principal.actorId,
      totpCounter: matchedCounter,
      actorType: principal.actorType,
      targetTenantId: principal.actorType === "STAFF" ? principal.tenantId : null,
      requestId: principal.requestId,
    });
    if (!disabled) {
      throw new UnauthorizedDomainError("Invalid TOTP authenticator code.", "INVALID_MFA_CODE");
    }

    this.sessionVerifier?.invalidateUser(principal.actorId);

    if (principal.actorType === "STAFF") {
      await this.recordBestEffortStaffSelfAudit(principal, {
        action: "USER_MFA_DISABLED",
        newValues: { enabled: false },
      });
    }

    return { enabled: false };
  }

  private async recordBestEffortStaffSelfAudit(
    principal: StaffTenantContext,
    input: {
      readonly action: string;
      readonly oldValues?: Record<string, unknown>;
      readonly newValues?: Record<string, unknown>;
    },
  ): Promise<void> {
    try {
      await this.unitOfWork.runInTenantTransaction(principal, () =>
        this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: input.action,
          entityType: "USER",
          entityId: principal.actorId,
          ...(input.oldValues ? { oldValues: input.oldValues } : {}),
          ...(input.newValues ? { newValues: input.newValues } : {}),
          requestId: principal.requestId,
        }),
      );
    } catch (error) {
      const sanitizedError =
        error instanceof Error
          ? `${error.name}: ${error.message.replace(/postgres(?:ql)?:\/\/[^\s@]+@/gi, "postgresql://[REDACTED]@")}`
          : "UnknownError";
      this.logger.error(
        JSON.stringify({
          event: "CROSS_DB_AUDIT_WRITE_FAILED",
          requestId: principal.requestId,
          tenantId: principal.tenantId,
          userId: principal.actorId,
          action: input.action,
          error: sanitizedError,
        }),
      );
    }
  }

  private assertPasswordSession(principal: UserSelfPrincipal): void {
    if (principal.actorType === "STAFF" && principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "Two-factor authentication management requires a password-authenticated session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }
  }

  private async verifyCurrentPasswordForSelf(
    userId: string,
    currentPassword: string,
  ): Promise<UserSecurityCredentialRecord> {
    const credential = await this.usersRepo.findUserSecurityCredential(userId);
    if (!credential || !credential.isActive) {
      throw new UnauthorizedDomainError(
        "User account is inactive or unavailable.",
        "INVALID_SESSION",
      );
    }

    if (isUserCurrentlyLocked(credential.lockedUntil)) {
      throw new AccountLockedDomainError(
        "Account is temporarily locked due to repeated failed password attempts.",
      );
    }

    const passwordMatches = await this.passwordHasher.verifySecret(
      credential.passwordHash,
      currentPassword,
    );
    if (!passwordMatches) {
      const lockedNow = await this.usersRepo.recordFailedPasswordVerification(
        userId,
        STAFF_MAX_FAILED_ATTEMPTS,
        STAFF_LOCKOUT_MINUTES,
      );
      if (lockedNow) {
        throw new AccountLockedDomainError(
          "Account has been locked for 15 minutes due to repeated failed attempts.",
        );
      }
      throw new UnauthorizedDomainError(
        "Current password is incorrect.",
        "INVALID_CURRENT_PASSWORD",
      );
    }

    return credential;
  }

  private resolveJwtSecret(): string {
    const secret = this.configService?.get<string>("JWT_ACCESS_SECRET")?.trim();
    if (!secret) {
      throw new Error("JWT_ACCESS_SECRET must be configured.");
    }
    return secret;
  }
}
