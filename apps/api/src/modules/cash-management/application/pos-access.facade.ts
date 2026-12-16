import { timingSafeEqual } from "node:crypto";
import { Inject, Injectable, Optional } from "@nestjs/common";
import { ModuleRef } from "@nestjs/core";
import { compareDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  AccountLockedDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  UnauthorizedDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import {
  isUserCurrentlyLocked,
  STAFF_LOCKOUT_MINUTES,
  STAFF_MAX_FAILED_ATTEMPTS,
} from "../../../common/infrastructure/security/user-lockout.util.js";
import { AUTH_SESSION_VERIFIER_PORT } from "../../../common/application/auth-session-verifier.port.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { AuthSessionVerifierAdapter } from "../../auth/infrastructure/auth-session-verifier.adapter.js";
import {
  CASH_MANAGEMENT_REPOSITORY_PORT,
  type CashManagementRepositoryPort,
  type PinRosterMember,
  type PosTerminalAuthRecord,
  type StaffAuthoritySnapshot,
  type StaffPosCredentialRecord,
} from "../domain/cash-management.repository.js";

const MAX_PIN_FAILED_ATTEMPTS = 5;
const PIN_LOCKOUT_MINUTES = 15;
const DUMMY_PIN_HASH =
  "$argon2id$v=19$m=19456,t=2,p=1$QGYGLqZqYAtYT4b79p61Cg$PQJ5dsc5k8VTzA16w/ZIbqrUBsGapocbUrSqBxZgK1o";

export interface VerifiedPinStaffResult {
  readonly userId: string;
  readonly membershipId: string;
  readonly email: string;
  readonly fullName: string;
}

export class InvalidPosPinDomainError extends UnauthorizedDomainError {
  constructor(
    readonly tenantId: string,
    readonly membershipId: string,
  ) {
    super("Invalid staff POS PIN.", "INVALID_PIN");
  }
}

function assertUnrestrictedBranchScope(principal: StaffTenantContext): void {
  if (principal.allowedBranchIds) {
    throw new ForbiddenDomainError(
      "Staff POS PIN administration requires unrestricted tenant branch access.",
      "BRANCH_SCOPE_RESTRICTED",
    );
  }
}

function assertAdminPosPinAuthority(
  caller: StaffAuthoritySnapshot,
  target: StaffAuthoritySnapshot,
): void {
  const callerIsOwner = caller.isOwner || caller.hasOwnerSystemRole;
  const targetIsOwner = target.isOwner || target.hasOwnerSystemRole;

  if (targetIsOwner && !callerIsOwner) {
    throw new ForbiddenDomainError(
      "Only a tenant owner may manage an owner's POS PIN.",
      "OWNER_PRIVILEGE_REQUIRED",
    );
  }

  if (callerIsOwner) {
    return;
  }

  const callerPermissions = new Set(caller.permissionCodes);
  for (const perm of target.permissionCodes) {
    if (!callerPermissions.has(perm)) {
      throw new ForbiddenDomainError(
        `Target staff member holds permission "${perm}" exceeding your own privileges.`,
        "PRIVILEGE_ESCALATION_FORBIDDEN",
      );
    }
  }

  if (compareDecimal(target.maxDiscountPercent, caller.maxDiscountPercent) > 0) {
    throw new ForbiddenDomainError(
      `Target staff member's discount ceiling (${target.maxDiscountPercent}%) exceeds your own (${caller.maxDiscountPercent}%).`,
      "PRIVILEGE_ESCALATION_FORBIDDEN",
    );
  }
}

@Injectable()
export class PosAccessFacade {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CASH_MANAGEMENT_REPOSITORY_PORT)
    private readonly repo: CashManagementRepositoryPort,
    private readonly passwordHasher: PasswordHasherService,
    private readonly auditLogsFacade: AuditLogsFacade,
    @Optional() private readonly moduleRef?: ModuleRef,
  ) {}

  async verifyTerminalWithoutTouchInCurrentTx(
    tenantId: string,
    terminalId: string,
    deviceToken: string,
  ): Promise<PosTerminalAuthRecord> {
    const terminal = await this.repo.findTerminalForAuth(tenantId, terminalId);
    if (!terminal || !terminal.isActive || !terminal.branchActive || !terminal.drawerActive) {
      throw new UnauthorizedDomainError(
        "POS terminal is inactive or revoked.",
        "POS_TERMINAL_REVOKED",
      );
    }

    const candidateHash = Buffer.from(this.passwordHasher.sha256Hex(deviceToken.trim()), "hex");
    const storedHash = Buffer.from(terminal.deviceTokenHash, "hex");
    if (candidateHash.length !== storedHash.length || !timingSafeEqual(candidateHash, storedHash)) {
      throw new UnauthorizedDomainError(
        "Invalid POS terminal credentials.",
        "INVALID_TERMINAL_TOKEN",
      );
    }

    return terminal;
  }

  async verifyTerminalInCurrentTx(
    tenantId: string,
    terminalId: string,
    deviceToken: string,
  ): Promise<PosTerminalAuthRecord> {
    const terminal = await this.verifyTerminalWithoutTouchInCurrentTx(
      tenantId,
      terminalId,
      deviceToken,
    );
    await this.repo.touchTerminalLastSeen(tenantId, terminal.id, new Date());
    return terminal;
  }

  async findActiveTerminalForSession(
    tenantId: string,
    terminalId: string,
    requestId: string,
  ): Promise<PosTerminalAuthRecord> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId,
        actorId: terminalId,
        requestId,
      },
      async () => {
        const terminal = await this.repo.findTerminalForAuth(tenantId, terminalId);
        if (!terminal || !terminal.isActive || !terminal.branchActive || !terminal.drawerActive) {
          throw new UnauthorizedDomainError(
            "POS terminal is inactive or revoked.",
            "POS_TERMINAL_REVOKED",
          );
        }
        return terminal;
      },
    );
  }

  async assertActiveCredentialForSession(
    tenantId: string,
    membershipId: string,
    requestId: string,
  ): Promise<void> {
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId,
        actorId: membershipId,
        requestId,
      },
      async () => {
        const cred = await this.repo.findCredentialByMembershipId(tenantId, membershipId);
        if (!cred || !cred.isActive) {
          throw new UnauthorizedDomainError(
            "POS PIN credential has been disabled.",
            "POS_PIN_DISABLED",
          );
        }
        if (cred.lockedUntil && cred.lockedUntil.getTime() > Date.now()) {
          throw new AccountLockedDomainError(
            "POS PIN is temporarily locked due to repeated failed attempts.",
          );
        }
      },
    );
  }

  async getPinRoster(
    tenantId: string,
    terminalId: string,
    deviceToken: string,
    requestId: string,
  ): Promise<readonly PinRosterMember[]> {
    const authorizedMembershipIds = await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId,
        actorId: terminalId,
        requestId,
      },
      async () => {
        const terminal = await this.verifyTerminalInCurrentTx(tenantId, terminalId, deviceToken);
        const creds = await this.repo.listActiveCredentialMemberships(tenantId);
        if (creds.length === 0) {
          return [] as string[];
        }
        const membershipIds = creds.map((c) => c.membershipId);
        if (this.repo.getBatchStaffBranchAuthz) {
          const authzByMembership = await this.repo.getBatchStaffBranchAuthz(
            tenantId,
            membershipIds,
            terminal.branchId,
          );
          return membershipIds.filter((id) => authzByMembership.get(id)?.hasBranchAccess);
        }

        const allowed: string[] = [];
        for (const membershipId of membershipIds) {
          const branchAuthz = await this.repo.getStaffBranchAuthz(
            tenantId,
            membershipId,
            terminal.branchId,
          );
          if (branchAuthz.hasBranchAccess) {
            allowed.push(membershipId);
          }
        }
        return allowed;
      },
    );

    if (authorizedMembershipIds.length === 0) {
      return [];
    }

    const memberships = await this.repo.findPlatformMembershipsByIds(
      tenantId,
      authorizedMembershipIds,
    );
    const roster: PinRosterMember[] = [];
    for (const membershipId of authorizedMembershipIds) {
      const member = memberships.get(membershipId);
      if (!member || !member.isActive || member.status !== "ACTIVE") {
        continue;
      }
      roster.push({
        membershipId,
        userId: member.userId,
        displayName: member.fullName,
      });
    }
    return roster.sort((a, b) => a.displayName.localeCompare(b.displayName));
  }

  async readActiveCredentialForPinCheckInCurrentTx(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffPosCredentialRecord | null> {
    const cred = await this.repo.findCredentialByMembershipId(tenantId, membershipId);
    if (!cred || !cred.isActive) {
      return null;
    }
    return cred;
  }

  async verifyLoadedCredentialAndResolveMember(
    tenantId: string,
    cred: StaffPosCredentialRecord | null,
    rawPin: string,
  ): Promise<VerifiedPinStaffResult> {
    if (!cred || !cred.isActive) {
      await this.passwordHasher.verifySecret(DUMMY_PIN_HASH, rawPin);
      throw new UnauthorizedDomainError("Invalid staff POS PIN.", "INVALID_PIN");
    }

    if (cred.lockedUntil && cred.lockedUntil.getTime() > Date.now()) {
      await this.passwordHasher.verifySecret(DUMMY_PIN_HASH, rawPin);
      throw new AccountLockedDomainError(
        "POS PIN is temporarily locked due to repeated failed attempts.",
      );
    }

    const valid = await this.passwordHasher.verifySecret(cred.pinHash, rawPin);
    if (!valid) {
      throw new InvalidPosPinDomainError(tenantId, cred.membershipId);
    }

    const member = await this.repo.findPlatformMembershipSnapshot(tenantId, cred.membershipId);
    if (!member || !member.isUserActive || member.membershipStatus !== "ACTIVE") {
      throw new ForbiddenDomainError("Staff membership is inactive.", "MEMBERSHIP_INACTIVE");
    }

    return {
      userId: member.userId,
      membershipId: cred.membershipId,
      email: member.email,
      fullName: member.fullName,
    };
  }

  async resetPinFailedAttemptsInCurrentTx(tenantId: string, membershipId: string): Promise<void> {
    await this.repo.resetPinFailedAttempts(tenantId, membershipId);
  }

  async touchTerminalAndResetPinInCurrentTx(
    tenantId: string,
    terminalId: string,
    membershipId: string,
  ): Promise<void> {
    await this.repo.touchTerminalLastSeen(tenantId, terminalId, new Date());
    await this.repo.resetPinFailedAttempts(tenantId, membershipId);
  }

  async verifyPinForMembershipInCurrentTx(
    tenantId: string,
    membershipId: string,
    rawPin: string,
  ): Promise<VerifiedPinStaffResult> {
    const cred = await this.readActiveCredentialForPinCheckInCurrentTx(tenantId, membershipId);
    const verified = await this.verifyLoadedCredentialAndResolveMember(tenantId, cred, rawPin);
    await this.repo.resetPinFailedAttempts(tenantId, membershipId);
    return verified;
  }

  async recordPinFailedAttempt(tenantId: string, membershipId: string): Promise<void> {
    await this.repo.recordPinFailedAttempt(
      tenantId,
      membershipId,
      MAX_PIN_FAILED_ATTEMPTS,
      PIN_LOCKOUT_MINUTES,
    );
  }

  async setMyPosPin(
    principal: StaffTenantContext,
    input: { readonly currentPassword: string; readonly pin: string },
  ): Promise<{ readonly membershipId: string; readonly pinSetAt: string }> {
    if (principal.sessionKind === "POS_PIN") {
      throw new ForbiddenDomainError(
        "Setting your own POS PIN requires a password-authenticated session.",
        "PASSWORD_SESSION_REQUIRED",
      );
    }

    this.passwordHasher.validatePosPinFormat(input.pin);

    const user = await this.repo.findPlatformUserById(principal.actorId);
    if (!user || !user.isActive) {
      throw new UnauthorizedDomainError("User account is inactive.", "INVALID_SESSION");
    }

    if (isUserCurrentlyLocked(user.lockedUntil)) {
      throw new AccountLockedDomainError(
        "Account is temporarily locked due to repeated failed password attempts.",
      );
    }

    const validPassword = await this.passwordHasher.verifySecret(
      user.passwordHash,
      input.currentPassword,
    );
    if (!validPassword) {
      const lockedNow = await this.repo.recordPlatformUserFailedAttempt(
        principal.actorId,
        STAFF_MAX_FAILED_ATTEMPTS,
        STAFF_LOCKOUT_MINUTES,
      );
      if (lockedNow) {
        throw new AccountLockedDomainError(
          "Account has been locked for 15 minutes due to repeated failed attempts.",
        );
      }
      throw new UnauthorizedDomainError("Current password is incorrect.", "INVALID_PASSWORD");
    }

    await this.repo.resetPlatformUserFailedAttempts(principal.actorId);

    const pinHash = await this.passwordHasher.hashSecret(input.pin);
    const now = new Date();

    const savedResult = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const saved = await this.repo.upsertCredential({
        id: uuidv7(),
        tenantId: principal.tenantId,
        membershipId: principal.membershipId,
        userId: principal.actorId,
        pinHash,
        now,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STAFF_POS_PIN_SET",
        entityType: "STAFF_POS_CREDENTIAL",
        entityId: saved.id,
        newValues: {
          membershipId: saved.membershipId,
          userId: saved.userId,
          pinSetAt: saved.pinSetAt.toISOString(),
        },
        requestId: principal.requestId,
      });

      return {
        membershipId: saved.membershipId,
        pinSetAt: saved.pinSetAt.toISOString(),
      };
    });

    await this.repo.revokeUserPosPinRefreshTokens?.(principal.tenantId, principal.actorId);
    this.moduleRef
      ?.get<AuthSessionVerifierAdapter>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
      ?.invalidateUser(principal.actorId);

    return savedResult;
  }

  private async assertCallerMayManageTargetPinInCurrentTx(
    principal: StaffTenantContext,
    targetMembershipId: string,
  ): Promise<void> {
    const caller = await this.repo.getStaffAuthority(principal.tenantId, principal.membershipId);
    const target = await this.repo.getStaffAuthority(principal.tenantId, targetMembershipId);
    if (!caller) {
      throw new ForbiddenDomainError("Active staff membership is required.", "FORBIDDEN");
    }
    if (!target) {
      throw new NotFoundDomainError(
        `Staff membership "${targetMembershipId}" not found.`,
        "MEMBERSHIP_NOT_FOUND",
      );
    }
    assertAdminPosPinAuthority(caller, target);
  }

  async adminSetStaffPosPin(
    principal: StaffTenantContext,
    targetMembershipId: string,
    pin: string,
  ): Promise<{ readonly membershipId: string; readonly pinSetAt: string }> {
    assertUnrestrictedBranchScope(principal);
    this.passwordHasher.validatePosPinFormat(pin);

    const member = await this.repo.findPlatformMembershipSnapshot(
      principal.tenantId,
      targetMembershipId,
    );
    if (!member) {
      throw new NotFoundDomainError(
        `Staff membership "${targetMembershipId}" not found.`,
        "MEMBERSHIP_NOT_FOUND",
      );
    }

    const pinHash = await this.passwordHasher.hashSecret(pin);
    const now = new Date();

    const savedResult = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.assertCallerMayManageTargetPinInCurrentTx(principal, targetMembershipId);

      const saved = await this.repo.upsertCredential({
        id: uuidv7(),
        tenantId: principal.tenantId,
        membershipId: targetMembershipId,
        userId: member.userId,
        pinHash,
        now,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STAFF_POS_PIN_SET",
        entityType: "STAFF_POS_CREDENTIAL",
        entityId: saved.id,
        newValues: {
          membershipId: saved.membershipId,
          targetUserId: saved.userId,
          resetById: principal.actorId,
          pinSetAt: saved.pinSetAt.toISOString(),
        },
        requestId: principal.requestId,
      });

      return {
        membershipId: saved.membershipId,
        pinSetAt: saved.pinSetAt.toISOString(),
      };
    });

    await this.repo.revokeUserPosPinRefreshTokens?.(principal.tenantId, member.userId);
    this.moduleRef
      ?.get<AuthSessionVerifierAdapter>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
      ?.invalidateUser(member.userId);

    return savedResult;
  }

  async adminDisableStaffPosPin(
    principal: StaffTenantContext,
    targetMembershipId: string,
  ): Promise<void> {
    assertUnrestrictedBranchScope(principal);

    const member = await this.repo.findPlatformMembershipSnapshot(
      principal.tenantId,
      targetMembershipId,
    );
    if (!member) {
      throw new NotFoundDomainError(
        `Staff membership "${targetMembershipId}" not found.`,
        "MEMBERSHIP_NOT_FOUND",
      );
    }

    await this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.assertCallerMayManageTargetPinInCurrentTx(principal, targetMembershipId);

      const existing = await this.repo.lockCredentialByMembershipId(
        principal.tenantId,
        targetMembershipId,
      );
      if (!existing) {
        return;
      }

      await this.repo.deactivateCredential(principal.tenantId, targetMembershipId);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "STAFF_POS_PIN_DISABLED",
        entityType: "STAFF_POS_CREDENTIAL",
        entityId: existing.id,
        newValues: {
          membershipId: targetMembershipId,
          targetUserId: member.userId,
          disabledById: principal.actorId,
        },
        requestId: principal.requestId,
      });
    });

    this.moduleRef
      ?.get<AuthSessionVerifierAdapter>(AUTH_SESSION_VERIFIER_PORT, { strict: false })
      ?.invalidateUser(member.userId);
  }
}
