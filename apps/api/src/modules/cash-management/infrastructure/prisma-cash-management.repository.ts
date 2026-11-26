import { Injectable } from "@nestjs/common";
import { toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { formatUtcDateColumn } from "../../../common/domain/business-date.js";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import type { ApprovalActionType } from "../domain/approval-binding.js";
import type { CashCountType, CashMovementTypeValue } from "../domain/cash-calculator.js";
import type {
  CashCountRecord,
  CashDenominationRecord,
  CashDrawerRecord,
  CashierCloseReasonValue,
  CashierSessionRecord,
  CashierSessionStatusValue,
  CashierSessionSummaryData,
  CashManagementRepositoryPort,
  CashMovementRecord,
  ListCashierSessionsFilter,
  ManagerApprovalRecord,
  PaymentMethodSummaryRow,
  PlatformUserSnapshot,
  PosTerminalAuthRecord,
  PosTerminalRecord,
  StaffBranchAuthzSnapshot,
  StaffPosCredentialRecord,
} from "../domain/cash-management.repository.js";

function mapDenomination(row: {
  id: string;
  tenantId: string;
  currencyCode: string;
  value: BusinessPrisma.Decimal;
  isActive: boolean;
  sortOrder: number;
}): CashDenominationRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    currencyCode: row.currencyCode,
    value: row.value.toFixed(2),
    isActive: row.isActive,
    sortOrder: row.sortOrder,
  };
}

function mapDrawer(row: {
  id: string;
  tenantId: string;
  branchId: string;
  code: string;
  name: string;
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
    handoverFromSessionId: string | null;
    handoverDifference: BusinessPrisma.Decimal | null;
    handoverNote: string | null;
    closeReason: string | null;
    closedAt: Date | null;
    closedById: string | null;
    closingCountId: string | null;
    expectedClosingCash: BusinessPrisma.Decimal | null;
    actualClosingCash: BusinessPrisma.Decimal | null;
    cashVariance: BusinessPrisma.Decimal | null;
    varianceReason: string | null;
    reviewedAt: Date | null;
    reviewedById: string | null;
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
    handoverFromSessionId: row.handoverFromSessionId,
    handoverDifference: row.handoverDifference ? row.handoverDifference.toFixed(2) : null,
    handoverNote: row.handoverNote,
    closeReason: (row.closeReason as CashierCloseReasonValue | null) ?? null,
    closedAt: row.closedAt,
    closedById: row.closedById,
    closingCountId: row.closingCountId,
    expectedClosingCash: row.expectedClosingCash ? row.expectedClosingCash.toFixed(2) : null,
    actualClosingCash: row.actualClosingCash ? row.actualClosingCash.toFixed(2) : null,
    cashVariance: row.cashVariance ? row.cashVariance.toFixed(2) : null,
    varianceReason: row.varianceReason,
    reviewedAt: row.reviewedAt,
    reviewedById: row.reviewedById,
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

  async listDenominations(
    tenantId: string,
    currencyCode: string,
  ): Promise<readonly CashDenominationRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.cashDenomination.findMany({
      where: { tenantId, currencyCode },
      orderBy: [{ sortOrder: "asc" }, { value: "asc" }],
    });
    return rows.map(mapDenomination);
  }

  async ensureDefaultDenominations(
    tenantId: string,
    currencyCode: string,
    values: readonly number[],
  ): Promise<readonly CashDenominationRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await tx.cashDenomination.findMany({
      where: { tenantId, currencyCode },
      orderBy: [{ sortOrder: "asc" }, { value: "asc" }],
    });
    if (existing.length > 0) {
      return existing.map(mapDenomination);
    }

    for (let i = 0; i < values.length; i += 1) {
      const valueStr = values[i]!.toFixed(2);
      await tx.$executeRaw`
        INSERT INTO "business"."cash_denominations" (
          "id", "tenant_id", "currency_code", "value", "is_active", "sort_order", "created_at", "updated_at"
        ) VALUES (
          ${uuidv7()}::uuid,
          ${tenantId}::uuid,
          ${currencyCode},
          ${valueStr}::numeric(18,2),
          true,
          ${i + 1},
          now(),
          now()
        )
        ON CONFLICT ("tenant_id", "currency_code", "value") DO NOTHING
      `;
    }

    const rows = await tx.cashDenomination.findMany({
      where: { tenantId, currencyCode },
      orderBy: [{ sortOrder: "asc" }, { value: "asc" }],
    });
    return rows.map(mapDenomination);
  }

  async replaceDenominations(
    tenantId: string,
    currencyCode: string,
    items: ReadonlyArray<{
      readonly value: string;
      readonly isActive: boolean;
      readonly sortOrder: number;
    }>,
  ): Promise<readonly CashDenominationRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashDenomination.updateMany({
      where: { tenantId, currencyCode },
      data: { isActive: false },
    });

    for (const item of items) {
      const val = toDecimal(item.value).toFixed(2);
      await tx.cashDenomination.upsert({
        where: {
          tenantId_currencyCode_value: {
            tenantId,
            currencyCode,
            value: val,
          },
        },
        update: {
          isActive: item.isActive,
          sortOrder: item.sortOrder,
        },
        create: {
          id: uuidv7(),
          tenantId,
          currencyCode,
          value: val,
          isActive: item.isActive,
          sortOrder: item.sortOrder,
        },
      });
    }

    const rows = await tx.cashDenomination.findMany({
      where: { tenantId, currencyCode },
      orderBy: [{ sortOrder: "asc" }, { value: "asc" }],
    });
    return rows.map(mapDenomination);
  }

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
    patch: { readonly name?: string; readonly isActive?: boolean },
  ): Promise<CashDrawerRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.cashDrawer.update({
      where: { tenantId_id: { tenantId, id: drawerId } },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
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
        const nextAttempts = locked.failedAttempts + 1;
        const lockUntil =
          nextAttempts >= maxAttempts
            ? new Date(Date.now() + lockMinutes * 60 * 1000)
            : locked.lockedUntil;
        await tx.staffPosCredential.update({
          where: { id: locked.id },
          data: {
            failedAttempts: nextAttempts,
            lockedUntil: lockUntil,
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
  } | null> {
    return this.platformPrisma.user.findUnique({
      where: { id: userId },
      select: { id: true, passwordHash: true, isActive: true },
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
        AND s."status" IN ('CLOSED'::"business"."CashierSessionStatus", 'REVIEWED'::"business"."CashierSessionStatus")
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
    const names = await this.findPlatformUserNamesByIds([row.cashierUserId]);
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

    const [totalItems, rows] = await Promise.all([
      tx.cashierSession.count({ where }),
      tx.cashierSession.findMany({
        where,
        include: {
          branch: { select: { code: true, name: true } },
          cashDrawer: { select: { code: true, name: true } },
        },
        orderBy: [{ openedAt: "desc" }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
      }),
    ]);

    const names = await this.findPlatformUserNamesByIds(rows.map((r) => r.cashierUserId));
    return {
      items: rows.map((row) => mapSession(row, names)),
      totalItems,
    };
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
    readonly currencyCode: string;
    readonly handoverFromSessionId: string | null;
    readonly handoverDifference: string | null;
    readonly handoverNote: string | null;
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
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
          handoverFromSessionId: input.handoverFromSessionId,
          handoverDifference: input.handoverDifference,
          handoverNote: input.handoverNote,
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
      },
    });

    if (input.countLines.length > 0) {
      await tx.cashCountLine.createMany({
        data: input.countLines.map((line) => ({
          id: line.id,
          tenantId: input.tenantId,
          cashCountId: input.countId,
          denominationValue: line.denominationValue,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      });
    }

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
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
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
        notes: input.varianceReason,
      },
    });

    if (input.countLines.length > 0) {
      await tx.cashCountLine.createMany({
        data: input.countLines.map((line) => ({
          id: line.id,
          tenantId: input.tenantId,
          cashCountId: input.countId,
          denominationValue: line.denominationValue,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      });
    }

    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: "CLOSED",
        closeReason: input.closeReason,
        closedAt: input.closedAt,
        closedById: input.closedById,
        closingCountId: input.countId,
        expectedClosingCash: input.expectedClosingCash,
        actualClosingCash: input.actualClosingCash,
        cashVariance: input.cashVariance,
        varianceReason: input.varianceReason,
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
    readonly reviewedById: string;
    readonly reviewedAt: Date;
    readonly reviewNotes: string | null;
  }): Promise<CashierSessionRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: "REVIEWED",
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
    readonly countLines: ReadonlyArray<{
      readonly id: string;
      readonly denominationValue: string;
      readonly quantity: number;
      readonly lineTotal: string;
    }>;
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

    if (input.countLines.length > 0) {
      await tx.cashCountLine.createMany({
        data: input.countLines.map((line) => ({
          id: line.id,
          tenantId: input.tenantId,
          cashCountId: input.countId,
          denominationValue: line.denominationValue,
          quantity: line.quantity,
          lineTotal: line.lineTotal,
        })),
      });
    }

    await tx.cashierSession.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.sessionId } },
      data: {
        status: "CLOSED",
        actualClosingCash: input.actualClosingCash,
        cashVariance: input.cashVariance,
        varianceReason: input.reason,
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
    const [countRows, movementRows, paymentRows, salesRows] = await Promise.all([
      tx.cashCount.findMany({
        where: { tenantId, cashierSessionId: sessionId },
        include: { lines: { orderBy: { denominationValue: "asc" } } },
        orderBy: [{ countedAt: "asc" }],
      }),
      tx.cashMovement.findMany({
        where: { tenantId, cashierSessionId: sessionId },
        orderBy: [{ occurredAt: "asc" }, { createdAt: "asc" }],
      }),
      tx.$queryRaw<Array<{ payment_method: string; tx_count: number; total_amount: string }>>`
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
      `,
      tx.$queryRaw<Array<{ sales_count: number; sales_total: string }>>`
        SELECT
          COUNT(*)::int AS sales_count,
          COALESCE(SUM("grand_total"), 0)::text AS sales_total
        FROM "business"."invoices"
        WHERE "tenant_id" = ${tenantId}::uuid
          AND "cashier_session_id" = ${sessionId}::uuid
          AND "source_type" = 'LIVE_SALE'::"business"."InvoiceSourceType"
          AND "status" = 'FINALIZED'::"business"."InvoiceStatus"
      `,
    ]);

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
}
