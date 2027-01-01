import { Injectable } from "@nestjs/common";
import { toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  formatUtcDateColumn,
  parseBusinessDateToUtcDate,
} from "../../../common/domain/business-date.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import {
  computeNextFailedLoginState,
  recordUserFailedAttemptInTx,
} from "../../../common/infrastructure/security/user-lockout.util.js";
import { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import type { ApprovalActionType } from "../domain/approval-binding.js";
import type { CashCountType, CashMovementTypeValue } from "../domain/cash-calculator.js";
import type {
  CashCountRecord,
  CashDrawerRecord,
  CashierCloseReasonValue,
  CashierSessionRecord,
  CashierSessionStatusValue,
  CashierSessionSummaryData,
  CashManagementRepositoryPort,
  CashMovementRecord,
  DailyClosingDetailRecord,
  DailyClosingMonetaryTotals,
  DailyClosingRawData,
  DailyClosingRecord,
  DailyClosingSnapshotPayload,
  DailyClosingSnapshotRecord,
  ListCashierSessionsFilter,
  ListDailyClosingsFilter,
  ManagerApprovalRecord,
  PaymentMethodSummaryRow,
  PlatformUserSnapshot,
  PosTerminalAuthRecord,
  PosTerminalRecord,
  ReviewDecisionValue,
  StaffAuthoritySnapshot,
  StaffBranchAuthzSnapshot,
  StaffPosCredentialRecord,
} from "../domain/cash-management.repository.js";
import type {
  DailyClosingPaymentMethodTotal,
  DailyClosingSessionInput,
  DailyClosingStatusValue,
} from "../domain/daily-closing-calculator.js";

function mapDrawer(row: {
  id: string;
  tenantId: string;
  branchId: string;
  code: string;
  name: string;
  defaultOpeningFloat: BusinessPrisma.Decimal;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
  branch: { code: string; name: string };
}): CashDrawerRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    code: row.code,
    name: row.name,
    defaultOpeningFloat: row.defaultOpeningFloat.toFixed(2),
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapTerminal(row: {
  id: string;
  tenantId: string;
  branchId: string;
  cashDrawerId: string;
  name: string;
  isActive: boolean;
  registeredById: string;
  revokedAt: Date | null;
  revokedById: string | null;
  lastSeenAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  branch: { code: string; name: string };
  cashDrawer: { code: string; name: string };
}): PosTerminalRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    cashDrawerId: row.cashDrawerId,
    cashDrawerCode: row.cashDrawer.code,
    cashDrawerName: row.cashDrawer.name,
    name: row.name,
    isActive: row.isActive,
    registeredById: row.registeredById,
    revokedAt: row.revokedAt,
    revokedById: row.revokedById,
    lastSeenAt: row.lastSeenAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapCredential(row: {
  id: string;
  tenantId: string;
  membershipId: string;
  userId: string;
  pinHash: string;
  pinSetAt: Date;
  failedAttempts: number;
  lockedUntil: Date | null;
  isActive: boolean;
}): StaffPosCredentialRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    membershipId: row.membershipId,
    userId: row.userId,
    pinHash: row.pinHash,
    pinSetAt: row.pinSetAt,
    failedAttempts: row.failedAttempts,
    lockedUntil: row.lockedUntil,
    isActive: row.isActive,
  };
}

function mapSession(
  row: {
    id: string;
    tenantId: string;
    branchId: string;
    cashDrawerId: string;
    posTerminalId: string | null;
    sessionNumber: string;
    businessDate: Date;
    status: string;
    cashierUserId: string;
    cashierMembershipId: string;
    openedAt: Date;
    openingCountId: string | null;
    openingFloat: BusinessPrisma.Decimal;
    openingNote: string | null;
    designatedNextFloat: BusinessPrisma.Decimal | null;
    floatOverrideReason: string | null;
    handoverFromSessionId: string | null;
    handoverExpectedAmount: BusinessPrisma.Decimal | null;
    handoverDifference: BusinessPrisma.Decimal | null;
    handoverNote: string | null;
    handoverAcknowledgedByOutgoingAt: Date | null;
    handoverAcknowledgedByIncomingAt: Date | null;
    closeReason: string | null;
    closedAt: Date | null;
    closedById: string | null;
    closingCountId: string | null;
    expectedClosingCash: BusinessPrisma.Decimal | null;
    actualClosingCash: BusinessPrisma.Decimal | null;
    cashVariance: BusinessPrisma.Decimal | null;
    varianceReason: string | null;
    closingNote: string | null;
    reviewedAt: Date | null;
    reviewedById: string | null;
    reviewDecision: string | null;
    reviewNotes: string | null;
    version: number;
    createdAt: Date;
    updatedAt: Date;
    branch: { code: string; name: string };
    cashDrawer: { code: string; name: string };
  },
  userNames: ReadonlyMap<string, string>,
): CashierSessionRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    cashDrawerId: row.cashDrawerId,
    cashDrawerCode: row.cashDrawer.code,
    cashDrawerName: row.cashDrawer.name,
    posTerminalId: row.posTerminalId,
    sessionNumber: row.sessionNumber,
    businessDate: formatUtcDateColumn(row.businessDate),
    status: row.status as CashierSessionStatusValue,
    cashierUserId: row.cashierUserId,
    cashierMembershipId: row.cashierMembershipId,
    cashierName: userNames.get(row.cashierUserId) ?? "Staff",
    openedAt: row.openedAt,
    openingCountId: row.openingCountId,
    openingFloat: row.openingFloat.toFixed(2),
    openingNote: row.openingNote,
    designatedNextFloat: row.designatedNextFloat ? row.designatedNextFloat.toFixed(2) : null,
    floatOverrideReason: row.floatOverrideReason,
    handoverFromSessionId: row.handoverFromSessionId,
    handoverExpectedAmount: row.handoverExpectedAmount
      ? row.handoverExpectedAmount.toFixed(2)
      : null,
    handoverDifference: row.handoverDifference ? row.handoverDifference.toFixed(2) : null,
    handoverNote: row.handoverNote,
    handoverAcknowledgedByOutgoingAt: row.handoverAcknowledgedByOutgoingAt,
    handoverAcknowledgedByIncomingAt: row.handoverAcknowledgedByIncomingAt,
    closeReason: (row.closeReason as CashierCloseReasonValue | null) ?? null,
    closedAt: row.closedAt,
    closedById: row.closedById,
    closingCountId: row.closingCountId,
    expectedClosingCash: row.expectedClosingCash ? row.expectedClosingCash.toFixed(2) : null,
    actualClosingCash: row.actualClosingCash ? row.actualClosingCash.toFixed(2) : null,
    cashVariance: row.cashVariance ? row.cashVariance.toFixed(2) : null,
    varianceReason: row.varianceReason,
    closingNote: row.closingNote,
    reviewedAt: row.reviewedAt,
    reviewedById: row.reviewedById,
    reviewedByName: row.reviewedById ? (userNames.get(row.reviewedById) ?? "Staff") : null,
    reviewDecision: (row.reviewDecision as ReviewDecisionValue | null) ?? null,
    reviewNotes: row.reviewNotes,
    version: row.version,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapMovement(row: {
  id: string;
  tenantId: string;
  branchId: string;
  cashierSessionId: string;
  movementType: string;
  direction: string;
  amount: BusinessPrisma.Decimal;
  sourceType: string;
  sourceId: string;
  reason: string | null;
  actorId: string;
  approvedById: string | null;
  occurredAt: Date;
}): CashMovementRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    cashierSessionId: row.cashierSessionId,
    movementType: row.movementType as CashMovementTypeValue,
    direction: row.direction as "IN" | "OUT",
    amount: row.amount.toFixed(2),
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    reason: row.reason,
    actorId: row.actorId,
    approvedById: row.approvedById,
    occurredAt: row.occurredAt,
  };
}

@Injectable()
export class PrismaCashManagementRepository implements CashManagementRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    private readonly platformPrisma: PlatformPrismaService,
  ) {}

  async listDrawers(
    tenantId: string,
    filter: {
      readonly branchId?: string;
      readonly allowedBranchIds?: readonly string[];
      readonly includeInactive?: boolean;
    },
  ): Promise<readonly CashDrawerRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.cashDrawer.findMany({
      where: {
        tenantId,
        ...(filter.branchId ? { branchId: filter.branchId } : {}),
        ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
        ...(filter.includeInactive ? {} : { isActive: true }),
      },
      include: { branch: { select: { code: true, name: true } } },
      orderBy: [{ branch: { name: "asc" } }, { code: "asc" }],
    });
    return rows.map(mapDrawer);
  }

  async findDrawerById(tenantId: string, drawerId: string): Promise<CashDrawerRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.cashDrawer.findFirst({
      where: { tenantId, id: drawerId },
      include: { branch: { select: { code: true, name: true } } },
    });
    return row ? mapDrawer(row) : null;
  }

  async createDrawer(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly code: string;
    readonly name: string;
    readonly defaultOpeningFloat: string;
    readonly isActive: boolean;
  }): Promise<CashDrawerRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    try {
      const created = await tx.cashDrawer.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          branchId: input.branchId,
          code: input.code,
          name: input.name,
          defaultOpeningFloat: input.defaultOpeningFloat,
          isActive: input.isActive,
        },
        include: { branch: { select: { code: true, name: true } } },
      });
      return mapDrawer(created);
    } catch (error) {
      if (error instanceof BusinessPrisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Cash drawer code "${input.code}" already exists in this branch.`,
          "CASH_DRAWER_CODE_CONFLICT",
        );
      }
      throw error;
    }
  }

  async updateDrawer(
    tenantId: string,
    drawerId: string,
    patch: {
      readonly name?: string;
      readonly defaultOpeningFloat?: string;
      readonly isActive?: boolean;
    },
  ): Promise<CashDrawerRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.cashDrawer.update({
      where: { tenantId_id: { tenantId, id: drawerId } },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.defaultOpeningFloat !== undefined
          ? { defaultOpeningFloat: patch.defaultOpeningFloat }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      },
      include: { branch: { select: { code: true, name: true } } },
    });
    return mapDrawer(updated);
  }

  async listTerminals(
    tenantId: string,
    filter: {
      readonly branchId?: string;
      readonly allowedBranchIds?: readonly string[];
      readonly includeRevoked?: boolean;
    },
  ): Promise<readonly PosTerminalRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.posTerminal.findMany({
      where: {
        tenantId,
        ...(filter.branchId ? { branchId: filter.branchId } : {}),
        ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
        ...(filter.includeRevoked ? {} : { isActive: true }),
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
      orderBy: [{ createdAt: "desc" }],
    });
    return rows.map(mapTerminal);
  }

  async findTerminalById(tenantId: string, terminalId: string): Promise<PosTerminalRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.posTerminal.findFirst({
      where: { tenantId, id: terminalId },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    return row ? mapTerminal(row) : null;
  }

  async findTerminalForAuth(
    tenantId: string,
    terminalId: string,
  ): Promise<PosTerminalAuthRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.posTerminal.findFirst({
      where: { tenantId, id: terminalId },
      include: {
        branch: { select: { isActive: true, archivedAt: true } },
        cashDrawer: { select: { isActive: true } },
      },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      cashDrawerId: row.cashDrawerId,
      name: row.name,
      deviceTokenHash: row.deviceTokenHash,
      isActive: row.isActive,
      branchActive: row.branch.isActive && row.branch.archivedAt === null,
      drawerActive: row.cashDrawer.isActive,
    };
  }

  async createTerminal(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashDrawerId: string;
    readonly name: string;
    readonly deviceTokenHash: string;
    readonly registeredById: string;
  }): Promise<PosTerminalRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.posTerminal.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        cashDrawerId: input.cashDrawerId,
        name: input.name,
        deviceTokenHash: input.deviceTokenHash,
        isActive: true,
        registeredById: input.registeredById,
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    return mapTerminal(created);
  }

  async revokeTerminal(
    tenantId: string,
    terminalId: string,
    revokedById: string,
    now: Date,
  ): Promise<PosTerminalRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.posTerminal.update({
      where: { tenantId_id: { tenantId, id: terminalId } },
      data: {
        isActive: false,
        revokedAt: now,
        revokedById,
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    return mapTerminal(updated);
  }

  async touchTerminalLastSeen(tenantId: string, terminalId: string, now: Date): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.posTerminal.updateMany({
      where: { tenantId, id: terminalId },
      data: { lastSeenAt: now },
    });
  }

  async findCredentialByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffPosCredentialRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.staffPosCredential.findFirst({
      where: { tenantId, membershipId },
    });
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenantId,
      membershipId: row.membershipId,
      userId: row.userId,
      pinHash: row.pinHash,
      pinSetAt: row.pinSetAt,
      failedAttempts: row.failedAttempts,
      lockedUntil: row.lockedUntil,
      isActive: row.isActive,
    };
  }

  async lockCredentialByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffPosCredentialRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        membership_id: string;
        user_id: string;
        pin_hash: string;
        pin_set_at: Date;
        failed_attempts: number;
        locked_until: Date | null;
        is_active: boolean;
      }>
    >`
      SELECT
        "id", "tenant_id", "membership_id", "user_id", "pin_hash",
        "pin_set_at", "failed_attempts", "locked_until", "is_active"
      FROM "business"."staff_pos_credentials"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "membership_id" = ${membershipId}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      membershipId: row.membership_id,
      userId: row.user_id,
      pinHash: row.pin_hash,
      pinSetAt: row.pin_set_at,
      failedAttempts: row.failed_attempts,
      lockedUntil: row.locked_until,
      isActive: row.is_active,
    };
  }

  async upsertCredential(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly membershipId: string;
    readonly userId: string;
    readonly pinHash: string;
    readonly now: Date;
  }): Promise<StaffPosCredentialRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.staffPosCredential.upsert({
      where: {
        tenantId_membershipId: {
          tenantId: input.tenantId,
          membershipId: input.membershipId,
        },
      },
      update: {
        userId: input.userId,
        pinHash: input.pinHash,
        pinSetAt: input.now,
        failedAttempts: 0,
        lockedUntil: null,
        isActive: true,
      },
      create: {
        id: input.id,
        tenantId: input.tenantId,
        membershipId: input.membershipId,
        userId: input.userId,
        pinHash: input.pinHash,
        pinSetAt: input.now,
        failedAttempts: 0,
        lockedUntil: null,
        isActive: true,
      },
    });
    return mapCredential(row);
  }

  async deactivateCredential(tenantId: string, membershipId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const result = await tx.staffPosCredential.updateMany({
      where: { tenantId, membershipId },
      data: { isActive: false },
    });
    return result.count > 0;
  }

  async recordPinFailedAttempt(
    tenantId: string,
    membershipId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<void> {
    // Run in an independent SYSTEM transaction so lockout persists even if caller rolls back.
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId,
        actorId: membershipId,
        requestId: uuidv7(),
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const locked = await this.lockCredentialByMembershipId(tenantId, membershipId);
        if (!locked) return;
        const nextState = computeNextFailedLoginState(
          locked.failedAttempts,
          locked.lockedUntil,
          new Date(),
          maxAttempts,
          lockMinutes,
        );
        await tx.staffPosCredential.update({
          where: { id: locked.id },
          data: {
            failedAttempts: nextState.failedAttempts,
            lockedUntil: nextState.lockedUntil,
          },
        });
      },
    );
  }

  async resetPinFailedAttempts(tenantId: string, membershipId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.staffPosCredential.updateMany({
      where: { tenantId, membershipId },
      data: {
        failedAttempts: 0,
        lockedUntil: null,
      },
    });
  }

  async listActiveCredentialMemberships(
    tenantId: string,
  ): Promise<ReadonlyArray<{ readonly membershipId: string; readonly userId: string }>> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.staffPosCredential.findMany({
      where: { tenantId, isActive: true },
      select: { membershipId: true, userId: true },
    });
  }

  async findPlatformMembershipSnapshot(
    tenantId: string,
    membershipId: string,
  ): Promise<PlatformUserSnapshot | null> {
    const row = await this.platformPrisma.tenantMembership.findFirst({
      where: { id: membershipId, tenantId },
      include: { user: true },
    });
    if (!row) return null;
    return {
      userId: row.user.id,
      email: row.user.email,
      fullName: row.user.fullName,
      passwordHash: row.user.passwordHash,
      isUserActive: row.user.isActive,
      membershipId: row.id,
      membershipStatus: row.status,
    };
  }

  async findPlatformUserById(userId: string): Promise<{
    readonly id: string;
    readonly passwordHash: string;
    readonly isActive: boolean;
    readonly lockedUntil: Date | null;
  } | null> {
    return this.platformPrisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true, lockedUntil: true },
    });
  }

  async revokeUserPosPinRefreshTokens(tenantId: string, userId: string): Promise<void> {
    await this.platformPrisma.authRefreshToken.updateMany({
      where: {
        tenantId,
        userId,
        sessionKind: "POS_PIN",
        revokedAt: null,
      },
      data: { revokedAt: new Date() },
    });
  }

  async recordPlatformUserFailedAttempt(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      return recordUserFailedAttemptInTx(tx, userId, maxAttempts, lockMinutes);
    });
  }

  async resetPlatformUserFailedAttempts(userId: string): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.user.update({
        where: { id: userId },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    });
  }

  async findPlatformMembershipsByIds(
    tenantId: string,
    membershipIds: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      {
        readonly userId: string;
        readonly fullName: string;
        readonly isActive: boolean;
        readonly status: string;
      }
    >
  > {
    if (membershipIds.length === 0) return new Map();
    const rows = await this.platformPrisma.tenantMembership.findMany({
      where: { tenantId, id: { in: [...membershipIds] } },
      include: { user: { select: { id: true, fullName: true, isActive: true } } },
    });
    return new Map(
      rows.map((r) => [
        r.id,
        {
          userId: r.user.id,
          fullName: r.user.fullName,
          isActive: r.user.isActive,
          status: r.status,
        },
      ]),
    );
  }

  async findPlatformUserNamesByIds(
    userIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>> {
    const unique = [...new Set(userIds.filter((id) => id.length > 0))];
    if (unique.length === 0) return new Map();
    const rows = await this.platformPrisma.user.findMany({
      where: { id: { in: unique } },
      select: { id: true, fullName: true },
    });
    return new Map(rows.map((r) => [r.id, r.fullName]));
  }

  async findTenantDomainCode(tenantId: string): Promise<string | null> {
    const row = await this.platformPrisma.tenant.findUnique({
      where: { id: tenantId },
      select: { domainCode: true },
    });
    return row?.domainCode ?? null;
  }

  async getStaffBranchAuthz(
    tenantId: string,
    membershipId: string,
    branchId: string,
  ): Promise<StaffBranchAuthzSnapshot> {
    const tx = this.unitOfWork.getActiveTransaction();
    const assignments = await tx.membershipRoleAssignment.findMany({
      where: { tenantId, membershipId },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: { select: { code: true } } },
            },
          },
        },
      },
    });

    let hasBranchAccess = false;
    const permSet = new Set<string>();
    let maxDiscount = toDecimal("0.00");

    for (const assignment of assignments) {
      const appliesToBranch = assignment.branchId === null || assignment.branchId === branchId;
      if (!appliesToBranch) continue;
      hasBranchAccess = true;

      const roleMax = toDecimal(assignment.role.maxDiscountPercent.toString());
      if (roleMax.greaterThan(maxDiscount)) {
        maxDiscount = roleMax;
      }
      for (const rp of assignment.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    return {
      hasBranchAccess,
      permissions: [...permSet].sort(),
      maxDiscountPercent: maxDiscount.toFixed(2),
    };
  }

  async getBatchStaffBranchAuthz(
    tenantId: string,
    membershipIds: readonly string[],
    branchId: string,
  ): Promise<ReadonlyMap<string, StaffBranchAuthzSnapshot>> {
    const uniqueIds = [...new Set(membershipIds.filter((id) => id.length > 0))];
    const result = new Map<string, StaffBranchAuthzSnapshot>();
    if (uniqueIds.length === 0) {
      return result;
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const assignments = await tx.membershipRoleAssignment.findMany({
      where: { tenantId, membershipId: { in: uniqueIds } },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: { select: { code: true } } },
            },
          },
        },
      },
    });

    const accumByMembership = new Map<
      string,
      {
        hasBranchAccess: boolean;
        permSet: Set<string>;
        maxDiscount: ReturnType<typeof toDecimal>;
      }
    >();
    for (const id of uniqueIds) {
      accumByMembership.set(id, {
        hasBranchAccess: false,
        permSet: new Set<string>(),
        maxDiscount: toDecimal("0.00"),
      });
    }

    for (const assignment of assignments) {
      const appliesToBranch = assignment.branchId === null || assignment.branchId === branchId;
      if (!appliesToBranch) continue;
      const accum = accumByMembership.get(assignment.membershipId);
      if (!accum) continue;

      accum.hasBranchAccess = true;
      const roleMax = toDecimal(assignment.role.maxDiscountPercent.toString());
      if (roleMax.greaterThan(accum.maxDiscount)) {
        accum.maxDiscount = roleMax;
      }
      for (const rp of assignment.role.rolePermissions) {
        accum.permSet.add(rp.permission.code);
      }
    }

    for (const [id, accum] of accumByMembership.entries()) {
      result.set(id, {
        hasBranchAccess: accum.hasBranchAccess,
        permissions: [...accum.permSet].sort(),
        maxDiscountPercent: accum.maxDiscount.toFixed(2),
      });
    }

    return result;
  }

  async getStaffAuthority(
    tenantId: string,
    membershipId: string,
  ): Promise<StaffAuthoritySnapshot | null> {
    const membership = await this.platformPrisma.tenantMembership.findFirst({
      where: { tenantId, id: membershipId },
      select: { isOwner: true },
    });
    if (!membership) {
      return null;
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const assignments = await tx.membershipRoleAssignment.findMany({
      where: { tenantId, membershipId },
      include: {
        role: {
          include: {
            rolePermissions: {
              include: { permission: { select: { code: true } } },
            },
          },
        },
      },
    });

    const permSet = new Set<string>();
    let hasOwnerSystemRole = false;
    let maxDiscount = toDecimal("0.00");

    for (const assignment of assignments) {
      if (assignment.role.isSystem && assignment.role.name === "Owner") {
        hasOwnerSystemRole = true;
      }
      const roleMax = toDecimal(assignment.role.maxDiscountPercent.toString());
      if (roleMax.greaterThan(maxDiscount)) {
        maxDiscount = roleMax;
      }
      for (const rp of assignment.role.rolePermissions) {
        permSet.add(rp.permission.code);
      }
    }

    return {
      isOwner: membership.isOwner,
      hasOwnerSystemRole,
      permissionCodes: [...permSet].sort(),
      maxDiscountPercent: maxDiscount.toFixed(2),
    };
  }

  async assertActiveBranchExists(tenantId: string, branchId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findFirst({
      where: { tenantId, id: branchId, isActive: true, archivedAt: null },
      select: { id: true },
    });
    if (!branch) {
      throw new ValidationDomainError(
        "Selected branch does not exist or is inactive.",
        "INVALID_BRANCH",
      );
    }
  }

  async findOpenSessionForUserInBranch(
    tenantId: string,
    branchId: string,
    userId: string,
    lockShare = false,
  ): Promise<CashierSessionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    if (lockShare) {
      const locked = await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "business"."cashier_sessions"
        WHERE "tenant_id" = ${tenantId}::uuid
          AND "branch_id" = ${branchId}::uuid
          AND "cashier_user_id" = ${userId}::uuid
          AND "status" = 'OPEN'::"business"."CashierSessionStatus"
        FOR SHARE
      `;
      if (!locked[0]) return null;
    }

    const row = await tx.cashierSession.findFirst({
      where: {
        tenantId,
        branchId,
        cashierUserId: userId,
        status: "OPEN",
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    if (!row) return null;
    const names = await this.findPlatformUserNamesByIds([row.cashierUserId]);
    return mapSession(row, names);
  }

  async findOpenSessionForDrawer(
    tenantId: string,
    drawerId: string,
  ): Promise<CashierSessionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.cashierSession.findFirst({
      where: {
        tenantId,
        cashDrawerId: drawerId,
        status: "OPEN",
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    if (!row) return null;
    const names = await this.findPlatformUserNamesByIds([row.cashierUserId]);
    return mapSession(row, names);
  }

  async listOpenSessionsInBranch(
    tenantId: string,
    branchId: string,
  ): Promise<readonly CashierSessionRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.cashierSession.findMany({
      where: {
        tenantId,
        branchId,
        status: "OPEN",
      },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
      orderBy: [{ openedAt: "asc" }, { createdAt: "asc" }],
    });
    if (rows.length === 0) {
      return [];
    }
    const names = await this.findPlatformUserNamesByIds(rows.map((row) => row.cashierUserId));
    return rows.map((row) => mapSession(row, names));
  }

  async findLatestHandoverPendingSession(
    tenantId: string,
    drawerId: string,
  ): Promise<CashierSessionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT s."id"
      FROM "business"."cashier_sessions" s
      WHERE s."tenant_id" = ${tenantId}::uuid
        AND s."cash_drawer_id" = ${drawerId}::uuid
        AND s."close_reason" = 'HANDOVER'::"business"."CashierCloseReason"
        AND s."status" IN (
          'CLOSED'::"business"."CashierSessionStatus",
          'REVIEWED'::"business"."CashierSessionStatus",
          'REJECTED'::"business"."CashierSessionStatus"
        )
        AND NOT EXISTS (
          SELECT 1
          FROM "business"."cashier_sessions" child
          WHERE child."tenant_id" = s."tenant_id"
            AND child."handover_from_session_id" = s."id"
        )
      ORDER BY s."closed_at" DESC NULLS LAST, s."created_at" DESC
      LIMIT 1
    `;
    const match = rows[0];
    if (!match) return null;
    return this.findSessionById(tenantId, match.id);
  }

  async findLatestDesignatedFloatSession(
    tenantId: string,
    drawerId: string,
  ): Promise<{
    readonly id: string;
    readonly sessionNumber: string;
    readonly designatedNextFloat: string;
    readonly closedAt: Date | null;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.cashierSession.findFirst({
      where: {
        tenantId,
        cashDrawerId: drawerId,
        closeReason: "END_OF_DAY",
        status: { in: ["CLOSED", "REVIEWED"] },
      },
      select: {
        id: true,
        sessionNumber: true,
        designatedNextFloat: true,
        closedAt: true,
      },
      orderBy: [{ closedAt: "desc" }, { createdAt: "desc" }],
    });
    if (!row || row.designatedNextFloat === null) {
      return null;
    }
    return {
      id: row.id,
      sessionNumber: row.sessionNumber,
      designatedNextFloat: row.designatedNextFloat.toFixed(2),
      closedAt: row.closedAt,
    };
  }

  async lockSessionById(
    tenantId: string,
    sessionId: string,
    shareOnly = false,
  ): Promise<CashierSessionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = shareOnly
      ? await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "business"."cashier_sessions"
          WHERE "tenant_id" = ${tenantId}::uuid AND "id" = ${sessionId}::uuid
          FOR SHARE
        `
      : await tx.$queryRaw<Array<{ id: string }>>`
          SELECT "id" FROM "business"."cashier_sessions"
          WHERE "tenant_id" = ${tenantId}::uuid AND "id" = ${sessionId}::uuid
          FOR UPDATE
        `;
    if (!locked[0]) return null;
    return this.findSessionById(tenantId, sessionId);
  }

  async findSessionById(tenantId: string, sessionId: string): Promise<CashierSessionRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.cashierSession.findFirst({
      where: { tenantId, id: sessionId },
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
    });
    if (!row) return null;
    const names = await this.findPlatformUserNamesByIds([
      row.cashierUserId,
      row.reviewedById ?? "",
    ]);
    return mapSession(row, names);
  }

  async listSessions(filter: ListCashierSessionsFilter): Promise<{
    readonly items: readonly CashierSessionRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const where: BusinessPrisma.CashierSessionWhereInput = {
      tenantId: filter.tenantId,
      ...(filter.branchId ? { branchId: filter.branchId } : {}),
      ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
      ...(filter.cashierUserId ? { cashierUserId: filter.cashierUserId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.fromDate || filter.toDate
        ? {
            businessDate: {
              ...(filter.fromDate ? { gte: new Date(`${filter.fromDate}T00:00:00.000Z`) } : {}),
              ...(filter.toDate ? { lte: new Date(`${filter.toDate}T00:00:00.000Z`) } : {}),
            },
          }
        : {}),
    };

    const totalItems = await tx.cashierSession.count({ where });
    const rows = await tx.cashierSession.findMany({
      where,
      include: {
        branch: { select: { code: true, name: true } },
        cashDrawer: { select: { code: true, name: true } },
      },
      orderBy: [{ openedAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const names = await this.findPlatformUserNamesByIds(
      rows.flatMap((r) => [r.cashierUserId, r.reviewedById ?? ""]),
    );
    return {
      items: rows.map((row) => mapSession(row, names)),
      totalItems,
    };
  }

  async countPendingReviewSessions(filter: {
    readonly tenantId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
  }): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.cashierSession.count({
      where: {
        tenantId: filter.tenantId,
        status: "CLOSED",
        ...(filter.branchId ? { branchId: filter.branchId } : {}),
        ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
      },
    });
  }

  async hasIncomingHandoverSession(tenantId: string, sessionId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const count = await tx.cashierSession.count({
      where: {
        tenantId,
        handoverFromSessionId: sessionId,
      },
    });
    return count > 0;
  }

  async convertHandoverToEndOfDay(
    tenantId: string,
    sessionId: string,
  ): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId, id: sessionId } },
      data: {
        closeReason: "END_OF_DAY",
        handoverAcknowledgedByOutgoingAt: null,
        version: { increment: 1 },
      },
    });
    const updated = await this.findSessionById(tenantId, sessionId);
    if (!updated) {
      throw new Error("Updated cashier session could not be loaded.");
    }
    return updated;
  }

  async createSessionWithOpeningCount(input: {
    readonly sessionId: string;
    readonly countId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashDrawerId: string;
    readonly posTerminalId: string | null;
    readonly sessionNumber: string;
    readonly businessDate: Date;
    readonly cashierUserId: string;
    readonly cashierMembershipId: string;
    readonly openedAt: Date;
    readonly openingFloat: string;
    readonly openingNote: string | null;
    readonly floatOverrideReason: string | null;
    readonly currencyCode: string;
    readonly handoverFromSessionId: string | null;
    readonly handoverExpectedAmount: string | null;
    readonly handoverDifference: string | null;
    readonly handoverNote: string | null;
    readonly handoverAcknowledgedByIncomingAt: Date | null;
  }): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    try {
      await tx.cashierSession.create({
        data: {
          id: input.sessionId,
          tenantId: input.tenantId,
          branchId: input.branchId,
          cashDrawerId: input.cashDrawerId,
          posTerminalId: input.posTerminalId,
          sessionNumber: input.sessionNumber,
          businessDate: input.businessDate,
          status: "OPEN",
          cashierUserId: input.cashierUserId,
          cashierMembershipId: input.cashierMembershipId,
          openedAt: input.openedAt,
          openingCountId: null,
          openingFloat: input.openingFloat,
          openingNote: input.openingNote,
          floatOverrideReason: input.floatOverrideReason,
          handoverFromSessionId: input.handoverFromSessionId,
          handoverExpectedAmount: input.handoverExpectedAmount,
          handoverDifference: input.handoverDifference,
          handoverNote: input.handoverNote,
          handoverAcknowledgedByIncomingAt: input.handoverAcknowledgedByIncomingAt,
        },
      });
    } catch (error) {
      if (error instanceof BusinessPrisma.PrismaClientKnownRequestError && error.code === "P2002") {
        const msg = String(error.message ?? "");
        if (msg.includes("one_open_per_drawer")) {
          throw new ConflictDomainError(
            "An open cashier session already exists on this cash drawer.",
            "DRAWER_SESSION_ALREADY_OPEN",
          );
        }
        throw new ConflictDomainError(
          "You already have an open cashier session in this branch.",
          "CASHIER_SESSION_ALREADY_OPEN",
        );
      }
      throw error;
    }

    await tx.cashCount.create({
      data: {
        id: input.countId,
        tenantId: input.tenantId,
        cashierSessionId: input.sessionId,
        countType: "OPENING",
        currencyCode: input.currencyCode,
        totalAmount: input.openingFloat,
        countedById: input.cashierUserId,
        countedAt: input.openedAt,
        notes: input.openingNote,
      },
    });

    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: { openingCountId: input.countId },
    });

    const created = await this.findSessionById(input.tenantId, input.sessionId);
    if (!created) {
      throw new Error("Created cashier session could not be loaded.");
    }
    return created;
  }

  async listMovementsForSession(
    tenantId: string,
    sessionId: string,
  ): Promise<readonly CashMovementRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.cashMovement.findMany({
      where: { tenantId, cashierSessionId: sessionId },
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    });
    return rows.map(mapMovement);
  }

  async createCashMovement(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly cashierSessionId: string;
    readonly movementType: CashMovementTypeValue;
    readonly direction: "IN" | "OUT";
    readonly amount: string;
    readonly sourceType: string;
    readonly sourceId: string;
    readonly reason: string | null;
    readonly actorId: string;
    readonly approvedById: string | null;
    readonly occurredAt: Date;
  }): Promise<CashMovementRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.cashMovement.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        cashierSessionId: input.cashierSessionId,
        movementType: input.movementType,
        direction: input.direction,
        amount: input.amount,
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        reason: input.reason,
        actorId: input.actorId,
        approvedById: input.approvedById,
        occurredAt: input.occurredAt,
      },
    });
    return mapMovement(created);
  }

  async closeSessionWithCount(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly countId: string;
    readonly closeReason: CashierCloseReasonValue;
    readonly closedAt: Date;
    readonly closedById: string;
    readonly currencyCode: string;
    readonly expectedClosingCash: string;
    readonly actualClosingCash: string;
    readonly cashVariance: string;
    readonly varianceReason: string | null;
    readonly closingNote: string | null;
    readonly designatedNextFloat: string | null;
    readonly handoverAcknowledgedByOutgoingAt: Date | null;
    readonly autoApprove?: boolean;
  }): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashCount.create({
      data: {
        id: input.countId,
        tenantId: input.tenantId,
        cashierSessionId: input.sessionId,
        countType: "CLOSING",
        currencyCode: input.currencyCode,
        totalAmount: input.actualClosingCash,
        countedById: input.closedById,
        countedAt: input.closedAt,
        notes: input.closingNote ?? input.varianceReason,
      },
    });

    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: input.autoApprove ? "REVIEWED" : "CLOSED",
        closeReason: input.closeReason,
        closedAt: input.closedAt,
        closedById: input.closedById,
        closingCountId: input.countId,
        expectedClosingCash: input.expectedClosingCash,
        actualClosingCash: input.actualClosingCash,
        cashVariance: input.cashVariance,
        varianceReason: input.varianceReason,
        closingNote: input.closingNote,
        designatedNextFloat: input.designatedNextFloat,
        handoverAcknowledgedByOutgoingAt: input.handoverAcknowledgedByOutgoingAt,
        ...(input.autoApprove
          ? {
              reviewDecision: "APPROVED",
              reviewedById: input.closedById,
              reviewedAt: input.closedAt,
            }
          : {}),
        version: { increment: 1 },
      },
    });

    const updated = await this.findSessionById(input.tenantId, input.sessionId);
    if (!updated) {
      throw new Error("Closed cashier session could not be loaded.");
    }
    return updated;
  }

  async reviewSession(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly decision: ReviewDecisionValue;
    readonly reviewedById: string;
    readonly reviewedAt: Date;
    readonly reviewNotes: string | null;
  }): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: input.decision === "APPROVED" ? "REVIEWED" : "REJECTED",
        reviewDecision: input.decision,
        reviewedById: input.reviewedById,
        reviewedAt: input.reviewedAt,
        reviewNotes: input.reviewNotes,
        version: { increment: 1 },
      },
    });

    const updated = await this.findSessionById(input.tenantId, input.sessionId);
    if (!updated) {
      throw new Error("Reviewed cashier session could not be loaded.");
    }
    return updated;
  }

  async applyClosingCorrection(input: {
    readonly tenantId: string;
    readonly sessionId: string;
    readonly countId: string;
    readonly countedById: string;
    readonly countedAt: Date;
    readonly currencyCode: string;
    readonly actualClosingCash: string;
    readonly cashVariance: string;
    readonly reason: string;
  }): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashCount.create({
      data: {
        id: input.countId,
        tenantId: input.tenantId,
        cashierSessionId: input.sessionId,
        countType: "CLOSING_CORRECTION",
        currencyCode: input.currencyCode,
        totalAmount: input.actualClosingCash,
        countedById: input.countedById,
        countedAt: input.countedAt,
        notes: input.reason,
      },
    });

    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: "CLOSED",
        actualClosingCash: input.actualClosingCash,
        cashVariance: input.cashVariance,
        varianceReason: input.reason,
        reviewDecision: null,
        reviewedAt: null,
        reviewedById: null,
        reviewNotes: null,
        version: { increment: 1 },
      },
    });

    const updated = await this.findSessionById(input.tenantId, input.sessionId);
    if (!updated) {
      throw new Error("Corrected cashier session could not be loaded.");
    }
    return updated;
  }

  async getSessionSummaryData(
    tenantId: string,
    sessionId: string,
  ): Promise<CashierSessionSummaryData | null> {
    const session = await this.findSessionById(tenantId, sessionId);
    if (!session) return null;

    const tx = this.unitOfWork.getActiveTransaction();
    const countRows = await tx.cashCount.findMany({
      where: { tenantId, cashierSessionId: sessionId },
      include: { lines: { orderBy: { denominationValue: "asc" } } },
      orderBy: [{ countedAt: "asc" }],
    });
    const movementRows = await tx.cashMovement.findMany({
      where: { tenantId, cashierSessionId: sessionId },
      orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
    });
    const paymentRows = await tx.$queryRaw<
      Array<{ payment_method: string; tx_count: number; total_amount: string }>
    >`
      SELECT
        "payment_method"::text AS payment_method,
        COUNT(*)::int AS tx_count,
        COALESCE(SUM("amount"), 0)::text AS total_amount
      FROM "business"."payments"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "cashier_session_id" = ${sessionId}::uuid
        AND "status" = 'POSTED'::"business"."PaymentStatus"
      GROUP BY "payment_method"
      ORDER BY "payment_method" ASC
    `;
    const salesRows = await tx.$queryRaw<Array<{ sales_count: number; sales_total: string }>>`
      SELECT
        COUNT(*)::int AS sales_count,
        COALESCE(SUM("grand_total"), 0)::text AS sales_total
      FROM "business"."invoices"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "cashier_session_id" = ${sessionId}::uuid
        AND "source_type" = 'LIVE_SALE'::"business"."InvoiceSourceType"
        AND "status" = 'FINALIZED'::"business"."InvoiceStatus"
    `;

    const counts: CashCountRecord[] = countRows.map((c) => ({
      id: c.id,
      tenantId: c.tenantId,
      cashierSessionId: c.cashierSessionId,
      countType: c.countType as CashCountType,
      currencyCode: c.currencyCode,
      totalAmount: c.totalAmount.toFixed(2),
      countedById: c.countedById,
      countedAt: c.countedAt,
      notes: c.notes,
      lines: c.lines.map((l) => ({
        id: l.id,
        denominationValue: l.denominationValue.toFixed(2),
        quantity: l.quantity,
        lineTotal: l.lineTotal.toFixed(2),
      })),
    }));

    const paymentsByMethod: PaymentMethodSummaryRow[] = paymentRows.map((p) => ({
      paymentMethod: p.payment_method,
      count: Number(p.tx_count),
      totalAmount: p.total_amount,
    }));

    const salesStat = salesRows[0] ?? { sales_count: 0, sales_total: "0.00" };

    return {
      session,
      counts,
      movements: movementRows.map(mapMovement),
      paymentsByMethod,
      salesCount: Number(salesStat.sales_count),
      salesTotal: salesStat.sales_total,
    };
  }

  async createApproval(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly action: ApprovalActionType;
    readonly bindingHash: string;
    readonly tokenHash: string;
    readonly reason: string;
    readonly requestedById: string;
    readonly approvedById: string;
    readonly expiresAt: Date;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.managerApproval.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        action: input.action,
        bindingHash: input.bindingHash,
        tokenHash: input.tokenHash,
        reason: input.reason,
        requestedById: input.requestedById,
        approvedById: input.approvedById,
        expiresAt: input.expiresAt,
      },
    });
  }

  async lockApprovalByTokenHash(
    tenantId: string,
    tokenHash: string,
  ): Promise<ManagerApprovalRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        branch_id: string;
        action: string;
        binding_hash: string;
        token_hash: string;
        reason: string;
        requested_by_id: string;
        approved_by_id: string;
        expires_at: Date;
        consumed_at: Date | null;
        consumed_entity_type: string | null;
        consumed_entity_id: string | null;
      }>
    >`
      SELECT
        "id", "tenant_id", "branch_id", "action", "binding_hash", "token_hash",
        "reason", "requested_by_id", "approved_by_id", "expires_at",
        "consumed_at", "consumed_entity_type", "consumed_entity_id"
      FROM "business"."manager_approvals"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "token_hash" = ${tokenHash}
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      tenantId: row.tenant_id,
      branchId: row.branch_id,
      action: row.action,
      bindingHash: row.binding_hash,
      tokenHash: row.token_hash,
      reason: row.reason,
      requestedById: row.requested_by_id,
      approvedById: row.approved_by_id,
      expiresAt: row.expires_at,
      consumedAt: row.consumed_at,
      consumedEntityType: row.consumed_entity_type,
      consumedEntityId: row.consumed_entity_id,
    };
  }

  async consumeApproval(
    tenantId: string,
    approvalId: string,
    consumedAt: Date,
    entityType: string,
    entityId: string,
  ): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.managerApproval.update({
      where: { tenantId_id: { tenantId, id: approvalId } },
      data: {
        consumedAt,
        consumedEntityType: entityType,
        consumedEntityId: entityId,
      },
    });
  }

  // ===========================================================================
  // Daily Closings & Period Lock
  // ===========================================================================

  private mapDailyClosing(
    row: {
      id: string;
      tenantId: string;
      branchId: string;
      closingNumber: string;
      businessDate: Date;
      status: string;
      currencyCode: string;
      totalSales: BusinessPrisma.Decimal;
      cashSales: BusinessPrisma.Decimal;
      mmqrSales: BusinessPrisma.Decimal;
      kpaySales: BusinessPrisma.Decimal;
      bankCardSales: BusinessPrisma.Decimal;
      otherSales: BusinessPrisma.Decimal;
      creditSales: BusinessPrisma.Decimal;
      customerCollections: BusinessPrisma.Decimal;
      customerCashCollections: BusinessPrisma.Decimal;
      refundsTotal: BusinessPrisma.Decimal;
      discountsTotal: BusinessPrisma.Decimal;
      expensesTotal: BusinessPrisma.Decimal;
      supplierPaymentsTotal: BusinessPrisma.Decimal;
      openingCashTotal: BusinessPrisma.Decimal;
      expectedClosingCash: BusinessPrisma.Decimal;
      actualClosingCash: BusinessPrisma.Decimal;
      cashVariance: BusinessPrisma.Decimal;
      sessionCount: number;
      confirmedById: string;
      confirmedAt: Date;
      notes: string | null;
      reopenCount: number;
      lastReopenedAt: Date | null;
      lastReopenedById: string | null;
      lastReopenReason: string | null;
      version: number;
      createdAt: Date;
      updatedAt: Date;
      branch: { code: string; name: string };
    },
    userNames: ReadonlyMap<string, string>,
  ): DailyClosingRecord {
    return {
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      branchCode: row.branch.code,
      branchName: row.branch.name,
      closingNumber: row.closingNumber,
      businessDate: formatUtcDateColumn(row.businessDate),
      status: row.status as DailyClosingStatusValue,
      currencyCode: row.currencyCode,
      totalSales: row.totalSales.toFixed(2),
      cashSales: row.cashSales.toFixed(2),
      mmqrSales: row.mmqrSales.toFixed(2),
      kpaySales: row.kpaySales.toFixed(2),
      bankCardSales: row.bankCardSales.toFixed(2),
      otherSales: row.otherSales.toFixed(2),
      creditSales: row.creditSales.toFixed(2),
      customerCollections: row.customerCollections.toFixed(2),
      customerCashCollections: row.customerCashCollections.toFixed(2),
      refundsTotal: row.refundsTotal.toFixed(2),
      discountsTotal: row.discountsTotal.toFixed(2),
      expensesTotal: row.expensesTotal.toFixed(2),
      supplierPaymentsTotal: row.supplierPaymentsTotal.toFixed(2),
      openingCashTotal: row.openingCashTotal.toFixed(2),
      expectedClosingCash: row.expectedClosingCash.toFixed(2),
      actualClosingCash: row.actualClosingCash.toFixed(2),
      cashVariance: row.cashVariance.toFixed(2),
      sessionCount: row.sessionCount,
      confirmedById: row.confirmedById,
      confirmedByName: userNames.get(row.confirmedById) ?? "Staff",
      confirmedAt: row.confirmedAt,
      notes: row.notes,
      reopenCount: row.reopenCount,
      lastReopenedAt: row.lastReopenedAt,
      lastReopenedById: row.lastReopenedById,
      lastReopenedByName: row.lastReopenedById
        ? (userNames.get(row.lastReopenedById) ?? "Staff")
        : null,
      lastReopenReason: row.lastReopenReason,
      version: row.version,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    };
  }

  async findDailyClosingForShareLock(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<{
    readonly id: string;
    readonly status: DailyClosingStatusValue;
    readonly closingNumber: string;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock_shared(
        hashtext(${`${tenantId}:${branchId}`}),
        hashtext(${`daily_closing:${businessDateStr}`})
      )
    `;
    const rows = await tx.$queryRaw<Array<{ id: string; status: string; closing_number: string }>>`
      SELECT "id", "status"::text AS "status", "closing_number"
      FROM "business"."daily_closings"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "branch_id" = ${branchId}::uuid
        AND "business_date" = ${businessDateStr}::date
      FOR SHARE
    `;
    const row = rows[0];
    if (!row) return null;
    return {
      id: row.id,
      status: row.status as DailyClosingStatusValue,
      closingNumber: row.closing_number,
    };
  }

  async lockDailyClosingByBranchDate(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<DailyClosingRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext(${`${tenantId}:${branchId}`}),
        hashtext(${`daily_closing:${businessDateStr}`})
      )
    `;
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "business"."daily_closings"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "branch_id" = ${branchId}::uuid
        AND "business_date" = ${businessDateStr}::date
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) return null;
    return this.findDailyClosingById(tenantId, row.id);
  }

  async lockDailyClosingById(tenantId: string, id: string): Promise<DailyClosingRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "business"."daily_closings"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${id}::uuid
      FOR UPDATE
    `;
    const row = locked[0];
    if (!row) return null;
    return this.findDailyClosingById(tenantId, row.id);
  }

  async findDailyClosingByBranchDate(
    tenantId: string,
    branchId: string,
    businessDateStr: string,
  ): Promise<DailyClosingRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.dailyClosing.findUnique({
      where: {
        tenantId_branchId_businessDate: {
          tenantId,
          branchId,
          businessDate: parseBusinessDateToUtcDate(businessDateStr),
        },
      },
      include: { branch: { select: { code: true, name: true } } },
    });
    if (!row) return null;
    const names = await this.findPlatformUserNamesByIds([
      row.confirmedById,
      row.lastReopenedById ?? "",
    ]);
    return this.mapDailyClosing(row, names);
  }

  private async findDailyClosingById(
    tenantId: string,
    id: string,
  ): Promise<DailyClosingRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.dailyClosing.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: { branch: { select: { code: true, name: true } } },
    });
    if (!row) return null;
    const names = await this.findPlatformUserNamesByIds([
      row.confirmedById,
      row.lastReopenedById ?? "",
    ]);
    return this.mapDailyClosing(row, names);
  }

  async findDailyClosingDetailById(
    tenantId: string,
    id: string,
  ): Promise<DailyClosingDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.dailyClosing.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: {
        branch: { select: { code: true, name: true } },
        snapshots: { orderBy: [{ snapshotVersion: "desc" }] },
      },
    });
    if (!row) return null;
    const userIds = [
      row.confirmedById,
      row.lastReopenedById ?? "",
      ...row.snapshots.map((s) => s.actorId),
    ];
    const names = await this.findPlatformUserNamesByIds(userIds);
    const base = this.mapDailyClosing(row, names);
    const snapshots: DailyClosingSnapshotRecord[] = row.snapshots.map((s) => ({
      id: s.id,
      dailyClosingId: s.dailyClosingId,
      snapshotVersion: s.snapshotVersion,
      action: s.action as "CONFIRMED" | "REOPENED",
      reason: s.reason,
      actorId: s.actorId,
      actorName: names.get(s.actorId) ?? "Staff",
      createdAt: s.createdAt,
      snapshotData: s.snapshotData as unknown as DailyClosingSnapshotPayload,
    }));
    return { ...base, snapshots };
  }

  async listDailyClosings(filter: ListDailyClosingsFilter): Promise<{
    readonly items: readonly DailyClosingRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branchScope: BusinessPrisma.DailyClosingWhereInput = filter.branchId
      ? { branchId: filter.branchId }
      : filter.allowedBranchIds
        ? { branchId: { in: [...filter.allowedBranchIds] } }
        : {};

    const businessDateFilter: BusinessPrisma.DateTimeFilter<"DailyClosing"> = {
      ...(filter.fromDate ? { gte: parseBusinessDateToUtcDate(filter.fromDate) } : {}),
      ...(filter.toDate ? { lte: parseBusinessDateToUtcDate(filter.toDate) } : {}),
    };

    const where: BusinessPrisma.DailyClosingWhereInput = {
      tenantId: filter.tenantId,
      ...branchScope,
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.fromDate || filter.toDate ? { businessDate: businessDateFilter } : {}),
    };

    const totalItems = await tx.dailyClosing.count({ where });
    const rows = await tx.dailyClosing.findMany({
      where,
      include: { branch: { select: { code: true, name: true } } },
      orderBy: [{ businessDate: "desc" }, { createdAt: "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const userIds = rows.flatMap((r) => [r.confirmedById, r.lastReopenedById ?? ""]);
    const names = await this.findPlatformUserNamesByIds(userIds);
    return {
      items: rows.map((r) => this.mapDailyClosing(r, names)),
      totalItems,
    };
  }

  async collectDailyClosingRawData(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly businessDateStr: string;
    readonly startUtc: Date;
    readonly endUtc: Date;
    readonly lockSessionsShare?: boolean;
  }): Promise<DailyClosingRawData> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findFirst({
      where: { tenantId: input.tenantId, id: input.branchId },
      select: { id: true, code: true, name: true },
    });
    if (!branch) {
      throw new NotFoundDomainError(`Branch "${input.branchId}" not found.`, "BRANCH_NOT_FOUND");
    }

    if (input.lockSessionsShare) {
      await tx.$queryRaw<Array<{ id: string }>>`
        SELECT "id"
        FROM "business"."cashier_sessions"
        WHERE "tenant_id" = ${input.tenantId}::uuid
          AND "branch_id" = ${input.branchId}::uuid
          AND "business_date" = ${input.businessDateStr}::date
        ORDER BY "id" ASC
        FOR SHARE
      `;
    }

    const startIso = input.startUtc.toISOString();
    const endIso = input.endUtc.toISOString();
    const businessDate = parseBusinessDateToUtcDate(input.businessDateStr);

    const salesRows = await tx.$queryRaw<
      Array<{
        sales_count: number;
        total_sales: string;
        discounts_total: string;
        credit_sales: string;
      }>
    >`
      SELECT
        COUNT(*)::int AS "sales_count",
        COALESCE(SUM("i"."grand_total"), 0)::text AS "total_sales",
        COALESCE(SUM("i"."discount_total"), 0)::text AS "discounts_total",
        COALESCE(SUM(
          GREATEST(
            "i"."grand_total" - COALESCE((
              SELECT SUM("pa"."allocated_amount")
              FROM "business"."payment_allocations" "pa"
              JOIN "business"."payments" "p"
                ON "p"."tenant_id" = "pa"."tenant_id"
               AND "p"."id" = "pa"."payment_id"
              WHERE "pa"."tenant_id" = "i"."tenant_id"
                AND "pa"."invoice_id" = "i"."id"
                AND "pa"."reversed_at" IS NULL
                AND "p"."status" = 'POSTED'::"business"."PaymentStatus"
                AND "p"."source" = 'CHECKOUT'::"business"."PaymentSource"
            ), 0),
            0
          )
        ), 0)::text AS "credit_sales"
      FROM "business"."invoices" "i"
      WHERE "i"."tenant_id" = ${input.tenantId}::uuid
        AND "i"."branch_id" = ${input.branchId}::uuid
        AND "i"."source_type" = 'LIVE_SALE'::"business"."InvoiceSourceType"
        AND "i"."status" = 'FINALIZED'::"business"."InvoiceStatus"
        AND "i"."issued_at" >= ${startIso}::timestamptz
        AND "i"."issued_at" <= ${endIso}::timestamptz
    `;
    const paymentRows = await tx.$queryRaw<
      Array<{ source: string; payment_method: string; tx_count: number; total_amount: string }>
    >`
      SELECT
        "p"."source"::text AS "source",
        "p"."payment_method"::text AS "payment_method",
        COUNT(*)::int AS "tx_count",
        COALESCE(SUM("p"."amount"), 0)::text AS "total_amount"
      FROM "business"."payments" "p"
      WHERE "p"."tenant_id" = ${input.tenantId}::uuid
        AND "p"."branch_id" = ${input.branchId}::uuid
        AND "p"."status" = 'POSTED'::"business"."PaymentStatus"
        AND "p"."paid_at" >= ${startIso}::timestamptz
        AND "p"."paid_at" <= ${endIso}::timestamptz
      GROUP BY "p"."source", "p"."payment_method"
      ORDER BY "p"."source" ASC, "p"."payment_method" ASC
    `;
    const returnRows = await tx.$queryRaw<
      Array<{
        refunds_count: number;
        refunds_total: string;
        cash_refunds_total: string;
        non_cash_refunds_total: string;
        credit_note_refunds_total: string;
      }>
    >`
      SELECT
        COUNT(*)::int AS "refunds_count",
        COALESCE(SUM("sr"."total_refund_amount"), 0)::text AS "refunds_total",
        COALESCE(SUM(
          CASE
            WHEN "sr"."settlement_type" = 'CASH_REFUND'::"business"."ReturnSettlementType"
             AND COALESCE("sr"."refund_payment_method"::text, 'CASH') = 'CASH'
            THEN GREATEST("sr"."net_settlement_amount" - "sr"."loyalty_refund_deduction", 0)
            ELSE 0
          END
        ), 0)::text AS "cash_refunds_total",
        COALESCE(SUM(
          CASE
            WHEN "sr"."settlement_type" = 'CASH_REFUND'::"business"."ReturnSettlementType"
             AND COALESCE("sr"."refund_payment_method"::text, 'CASH') <> 'CASH'
            THEN GREATEST("sr"."net_settlement_amount" - "sr"."loyalty_refund_deduction", 0)
            ELSE 0
          END
        ), 0)::text AS "non_cash_refunds_total",
        COALESCE(SUM(
          CASE
            WHEN "sr"."settlement_type" = 'CREDIT_NOTE'::"business"."ReturnSettlementType"
            THEN GREATEST("sr"."net_settlement_amount" - "sr"."loyalty_refund_deduction", 0)
            ELSE 0
          END
        ), 0)::text AS "credit_note_refunds_total"
      FROM "business"."sales_returns" "sr"
      WHERE "sr"."tenant_id" = ${input.tenantId}::uuid
        AND "sr"."branch_id" = ${input.branchId}::uuid
        AND "sr"."created_at" >= ${startIso}::timestamptz
        AND "sr"."created_at" <= ${endIso}::timestamptz
    `;
    const expenseRows = await tx.$queryRaw<
      Array<{
        payment_method: string;
        tx_count: number;
        total_amount: string;
        cash_drawer_amount: string;
        cash_off_drawer_amount: string;
      }>
    >`
      SELECT
        COALESCE("e"."payment_method"::text, 'UNSPECIFIED') AS "payment_method",
        COUNT(*)::int AS "tx_count",
        COALESCE(SUM("e"."amount"), 0)::text AS "total_amount",
        COALESCE(SUM(
          CASE
            WHEN "e"."payment_method" = 'CASH'::"business"."ExpensePaymentMethod"
             AND "e"."cashier_session_id" IS NOT NULL
            THEN "e"."amount"
            ELSE 0
          END
        ), 0)::text AS "cash_drawer_amount",
        COALESCE(SUM(
          CASE
            WHEN "e"."payment_method" = 'CASH'::"business"."ExpensePaymentMethod"
             AND "e"."cashier_session_id" IS NULL
            THEN "e"."amount"
            ELSE 0
          END
        ), 0)::text AS "cash_off_drawer_amount"
      FROM "business"."expenses" "e"
      WHERE "e"."tenant_id" = ${input.tenantId}::uuid
        AND "e"."branch_id" = ${input.branchId}::uuid
        AND "e"."status" = 'POSTED'::"business"."ExpenseStatus"
        AND "e"."incurred_at" >= ${startIso}::timestamptz
        AND "e"."incurred_at" <= ${endIso}::timestamptz
      GROUP BY 1
      ORDER BY 1 ASC
    `;
    const supplierPaymentRows = await tx.$queryRaw<
      Array<{
        payment_method: string;
        tx_count: number;
        total_amount: string;
        cash_drawer_amount: string;
        cash_off_drawer_amount: string;
      }>
    >`
      SELECT
        "pp"."payment_method"::text AS "payment_method",
        COUNT(DISTINCT COALESCE("pp"."supplier_payment_id", "pp"."id"))::int AS "tx_count",
        COALESCE(SUM("pp"."amount"), 0)::text AS "total_amount",
        COALESCE(SUM(
          CASE
            WHEN "pp"."payment_method" = 'CASH'::"business"."SupplierPaymentMethod"
             AND "pp"."cashier_session_id" IS NOT NULL
            THEN "pp"."amount"
            ELSE 0
          END
        ), 0)::text AS "cash_drawer_amount",
        COALESCE(SUM(
          CASE
            WHEN "pp"."payment_method" = 'CASH'::"business"."SupplierPaymentMethod"
             AND "pp"."cashier_session_id" IS NULL
            THEN "pp"."amount"
            ELSE 0
          END
        ), 0)::text AS "cash_off_drawer_amount"
      FROM "business"."purchase_payments" "pp"
      JOIN "business"."purchases" "pu"
        ON "pu"."tenant_id" = "pp"."tenant_id"
       AND "pu"."id" = "pp"."purchase_id"
      LEFT JOIN "business"."supplier_payments" "sp"
        ON "sp"."tenant_id" = "pp"."tenant_id"
       AND "sp"."id" = "pp"."supplier_payment_id"
      WHERE "pp"."tenant_id" = ${input.tenantId}::uuid
        AND COALESCE("sp"."branch_id", "pu"."branch_id") = ${input.branchId}::uuid
        AND "pp"."paid_at" >= ${startIso}::timestamptz
        AND "pp"."paid_at" <= ${endIso}::timestamptz
      GROUP BY 1
      ORDER BY 1 ASC
    `;
    const sessionRows = await tx.cashierSession.findMany({
      where: {
        tenantId: input.tenantId,
        branchId: input.branchId,
        businessDate,
      },
      include: {
        cashDrawer: { select: { code: true, name: true } },
        movements: { orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }] },
      },
      orderBy: [{ openedAt: "asc" }, { id: "asc" }],
    });

    const sessionIds = sessionRows.map((s) => s.id);
    const sessionSalesRows =
      sessionIds.length > 0
        ? await tx.$queryRaw<
            Array<{ cashier_session_id: string; sales_count: number; sales_total: string }>
          >`
            SELECT
              "cashier_session_id"::text AS "cashier_session_id",
              COUNT(*)::int AS "sales_count",
              COALESCE(SUM("grand_total"), 0)::text AS "sales_total"
            FROM "business"."invoices"
            WHERE "tenant_id" = ${input.tenantId}::uuid
              AND "cashier_session_id" = ANY(${sessionIds}::uuid[])
              AND "source_type" = 'LIVE_SALE'::"business"."InvoiceSourceType"
              AND "status" = 'FINALIZED'::"business"."InvoiceStatus"
            GROUP BY "cashier_session_id"
          `
        : [];
    const sessionPaymentRows =
      sessionIds.length > 0
        ? await tx.$queryRaw<
            Array<{
              cashier_session_id: string;
              payment_method: string;
              tx_count: number;
              total_amount: string;
            }>
          >`
            SELECT
              "cashier_session_id"::text AS "cashier_session_id",
              "payment_method"::text AS "payment_method",
              COUNT(*)::int AS "tx_count",
              COALESCE(SUM("amount"), 0)::text AS "total_amount"
            FROM "business"."payments"
            WHERE "tenant_id" = ${input.tenantId}::uuid
              AND "cashier_session_id" = ANY(${sessionIds}::uuid[])
              AND "status" = 'POSTED'::"business"."PaymentStatus"
            GROUP BY "cashier_session_id", "payment_method"
            ORDER BY "payment_method" ASC
          `
        : [];
    const cashierNames = await this.findPlatformUserNamesByIds(
      sessionRows.flatMap((s) => [s.cashierUserId, s.reviewedById ?? ""]),
    );

    const salesBySession = new Map<string, { salesCount: number; salesTotal: string }>();
    for (const r of sessionSalesRows) {
      salesBySession.set(r.cashier_session_id, {
        salesCount: Number(r.sales_count),
        salesTotal: r.sales_total,
      });
    }

    const paymentsBySession = new Map<string, DailyClosingPaymentMethodTotal[]>();
    for (const r of sessionPaymentRows) {
      const list = paymentsBySession.get(r.cashier_session_id) ?? [];
      list.push({
        paymentMethod: r.payment_method,
        count: Number(r.tx_count),
        totalAmount: r.total_amount,
      });
      paymentsBySession.set(r.cashier_session_id, list);
    }

    const sessions: DailyClosingSessionInput[] = sessionRows.map((s) => {
      const salesStat = salesBySession.get(s.id) ?? { salesCount: 0, salesTotal: "0.00" };
      return {
        id: s.id,
        sessionNumber: s.sessionNumber,
        cashDrawerId: s.cashDrawerId,
        cashDrawerCode: s.cashDrawer.code,
        cashDrawerName: s.cashDrawer.name,
        cashierUserId: s.cashierUserId,
        cashierName: cashierNames.get(s.cashierUserId) ?? "Staff",
        status: s.status as CashierSessionStatusValue,
        reviewDecision: (s.reviewDecision as ReviewDecisionValue | null) ?? null,
        reviewedById: s.reviewedById,
        reviewedByName: s.reviewedById ? (cashierNames.get(s.reviewedById) ?? "Staff") : null,
        reviewedAt: s.reviewedAt,
        reviewNotes: s.reviewNotes,
        openedAt: s.openedAt,
        closedAt: s.closedAt,
        closeReason: (s.closeReason as CashierCloseReasonValue | null) ?? null,
        openingFloat: s.openingFloat.toFixed(2),
        openingNote: s.openingNote,
        closingNote: s.closingNote,
        designatedNextFloat: s.designatedNextFloat ? s.designatedNextFloat.toFixed(2) : null,
        floatOverrideReason: s.floatOverrideReason,
        handoverFromSessionId: s.handoverFromSessionId,
        handoverExpectedAmount: s.handoverExpectedAmount
          ? s.handoverExpectedAmount.toFixed(2)
          : null,
        handoverDifference: s.handoverDifference ? s.handoverDifference.toFixed(2) : null,
        handoverNote: s.handoverNote,
        handoverAcknowledgedByOutgoingAt: s.handoverAcknowledgedByOutgoingAt,
        handoverAcknowledgedByIncomingAt: s.handoverAcknowledgedByIncomingAt,
        expectedClosingCash: s.expectedClosingCash ? s.expectedClosingCash.toFixed(2) : null,
        actualClosingCash: s.actualClosingCash ? s.actualClosingCash.toFixed(2) : null,
        cashVariance: s.cashVariance ? s.cashVariance.toFixed(2) : null,
        varianceReason: s.varianceReason,
        salesCount: salesStat.salesCount,
        salesTotal: salesStat.salesTotal,
        paymentsByMethod: paymentsBySession.get(s.id) ?? [],
        movements: s.movements.map((m) => ({
          movementType: m.movementType as CashMovementTypeValue,
          amount: m.amount.toFixed(2),
        })),
      };
    });

    const checkoutPayments: DailyClosingPaymentMethodTotal[] = [];
    const collectionPayments: DailyClosingPaymentMethodTotal[] = [];
    for (const p of paymentRows) {
      const item: DailyClosingPaymentMethodTotal = {
        paymentMethod: p.payment_method,
        count: Number(p.tx_count),
        totalAmount: p.total_amount,
      };
      if (p.source === "CHECKOUT") {
        checkoutPayments.push(item);
      } else {
        collectionPayments.push(item);
      }
    }

    let expensesCount = 0;
    let expensesTotalDec = toDecimal("0");
    let cashExpDrawerDec = toDecimal("0");
    let cashExpOffDrawerDec = toDecimal("0");
    const expensesByMethod: DailyClosingPaymentMethodTotal[] = expenseRows.map((row) => {
      expensesCount += Number(row.tx_count);
      expensesTotalDec = expensesTotalDec.plus(toDecimal(row.total_amount));
      cashExpDrawerDec = cashExpDrawerDec.plus(toDecimal(row.cash_drawer_amount));
      cashExpOffDrawerDec = cashExpOffDrawerDec.plus(toDecimal(row.cash_off_drawer_amount));
      return {
        paymentMethod: row.payment_method,
        count: Number(row.tx_count),
        totalAmount: row.total_amount,
      };
    });

    let supplierPaymentsCount = 0;
    let supplierPaymentsTotalDec = toDecimal("0");
    let cashSupDrawerDec = toDecimal("0");
    let cashSupOffDrawerDec = toDecimal("0");
    const supplierPaymentsByMethod: DailyClosingPaymentMethodTotal[] = supplierPaymentRows.map(
      (row) => {
        supplierPaymentsCount += Number(row.tx_count);
        supplierPaymentsTotalDec = supplierPaymentsTotalDec.plus(toDecimal(row.total_amount));
        cashSupDrawerDec = cashSupDrawerDec.plus(toDecimal(row.cash_drawer_amount));
        cashSupOffDrawerDec = cashSupOffDrawerDec.plus(toDecimal(row.cash_off_drawer_amount));
        return {
          paymentMethod: row.payment_method,
          count: Number(row.tx_count),
          totalAmount: row.total_amount,
        };
      },
    );

    const salesStat = salesRows[0] ?? {
      sales_count: 0,
      total_sales: "0.00",
      discounts_total: "0.00",
      credit_sales: "0.00",
    };
    const returnStat = returnRows[0] ?? {
      refunds_count: 0,
      refunds_total: "0.00",
      cash_refunds_total: "0.00",
      non_cash_refunds_total: "0.00",
      credit_note_refunds_total: "0.00",
    };

    return {
      branchId: branch.id,
      branchCode: branch.code,
      branchName: branch.name,
      salesCount: Number(salesStat.sales_count),
      totalSales: salesStat.total_sales,
      discountsTotal: salesStat.discounts_total,
      creditSales: salesStat.credit_sales,
      checkoutPayments,
      collectionPayments,
      refundsCount: Number(returnStat.refunds_count),
      refundsTotal: returnStat.refunds_total,
      cashRefundsTotal: returnStat.cash_refunds_total,
      nonCashRefundsTotal: returnStat.non_cash_refunds_total,
      creditNoteRefundsTotal: returnStat.credit_note_refunds_total,
      expensesCount,
      expensesTotal: expensesTotalDec.toFixed(2),
      cashExpensesDrawer: cashExpDrawerDec.toFixed(2),
      cashExpensesOffDrawer: cashExpOffDrawerDec.toFixed(2),
      expensesByMethod,
      supplierPaymentsCount,
      supplierPaymentsTotal: supplierPaymentsTotalDec.toFixed(2),
      cashSupplierPaymentsDrawer: cashSupDrawerDec.toFixed(2),
      cashSupplierPaymentsOffDrawer: cashSupOffDrawerDec.toFixed(2),
      supplierPaymentsByMethod,
      sessions,
    };
  }

  async createDailyClosingWithSnapshot(input: {
    readonly id: string;
    readonly snapshotId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly closingNumber: string;
    readonly businessDate: Date;
    readonly currencyCode: string;
    readonly totals: DailyClosingMonetaryTotals;
    readonly sessionCount: number;
    readonly confirmedById: string;
    readonly confirmedAt: Date;
    readonly notes: string | null;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.dailyClosing.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        closingNumber: input.closingNumber,
        businessDate: input.businessDate,
        status: "CONFIRMED",
        currencyCode: input.currencyCode,
        ...input.totals,
        sessionCount: input.sessionCount,
        confirmedById: input.confirmedById,
        confirmedAt: input.confirmedAt,
        notes: input.notes,
      },
    });

    await tx.dailyClosingSnapshot.create({
      data: {
        id: input.snapshotId,
        tenantId: input.tenantId,
        dailyClosingId: input.id,
        snapshotVersion: 1,
        action: "CONFIRMED",
        reason: input.notes,
        snapshotData: input.snapshotData as unknown as BusinessPrisma.InputJsonValue,
        actorId: input.confirmedById,
      },
    });

    const created = await this.findDailyClosingDetailById(input.tenantId, input.id);
    if (!created) {
      throw new Error("Created daily closing could not be loaded.");
    }
    return created;
  }

  async reconfirmDailyClosingWithSnapshot(input: {
    readonly tenantId: string;
    readonly dailyClosingId: string;
    readonly snapshotId: string;
    readonly snapshotVersion: number;
    readonly totals: DailyClosingMonetaryTotals;
    readonly sessionCount: number;
    readonly confirmedById: string;
    readonly confirmedAt: Date;
    readonly notes: string | null;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.dailyClosing.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.dailyClosingId } },
      data: {
        status: "CONFIRMED",
        ...input.totals,
        sessionCount: input.sessionCount,
        confirmedById: input.confirmedById,
        confirmedAt: input.confirmedAt,
        notes: input.notes,
        version: { increment: 1 },
      },
    });

    await tx.dailyClosingSnapshot.create({
      data: {
        id: input.snapshotId,
        tenantId: input.tenantId,
        dailyClosingId: input.dailyClosingId,
        snapshotVersion: input.snapshotVersion,
        action: "CONFIRMED",
        reason: input.notes,
        snapshotData: input.snapshotData as unknown as BusinessPrisma.InputJsonValue,
        actorId: input.confirmedById,
      },
    });

    const updated = await this.findDailyClosingDetailById(input.tenantId, input.dailyClosingId);
    if (!updated) {
      throw new Error("Re-confirmed daily closing could not be loaded.");
    }
    return updated;
  }

  async reopenDailyClosingWithSnapshot(input: {
    readonly tenantId: string;
    readonly dailyClosingId: string;
    readonly snapshotId: string;
    readonly snapshotVersion: number;
    readonly reopenCount: number;
    readonly reopenedById: string;
    readonly reopenedAt: Date;
    readonly reason: string;
    readonly snapshotData: DailyClosingSnapshotPayload;
  }): Promise<DailyClosingDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.dailyClosing.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.dailyClosingId } },
      data: {
        status: "REOPENED",
        reopenCount: input.reopenCount,
        lastReopenedAt: input.reopenedAt,
        lastReopenedById: input.reopenedById,
        lastReopenReason: input.reason,
        version: { increment: 1 },
      },
    });

    await tx.dailyClosingSnapshot.create({
      data: {
        id: input.snapshotId,
        tenantId: input.tenantId,
        dailyClosingId: input.dailyClosingId,
        snapshotVersion: input.snapshotVersion,
        action: "REOPENED",
        reason: input.reason,
        snapshotData: input.snapshotData as unknown as BusinessPrisma.InputJsonValue,
        actorId: input.reopenedById,
      },
    });

    const updated = await this.findDailyClosingDetailById(input.tenantId, input.dailyClosingId);
    if (!updated) {
      throw new Error("Reopened daily closing could not be loaded.");
    }
    return updated;
  }
}
