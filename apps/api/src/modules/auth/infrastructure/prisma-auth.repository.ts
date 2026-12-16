import { Injectable } from "@nestjs/common";
import { toDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import {
  PROGRESSIVE_LOCKOUT_TIER2_MINUTES,
  PROGRESSIVE_LOCKOUT_TIER3_MINUTES,
  recordUserFailedAttemptInTx,
} from "../../../common/infrastructure/security/user-lockout.util.js";
import type { Prisma } from "../../../generated/prisma-platform/client.js";
import type {
  AuthPortalPreferencesRecord,
  AuthRepositoryPort,
  AuthUserPreferencesRecord,
  ConsumeCustomerRefreshResult,
  ConsumeStaffRefreshResult,
  CustomerPortalLookupRecord,
  CustomerRefreshTokenRecord,
  StaffAuthorizationRecord,
  StaffMembershipSummary,
  StaffRefreshTokenRecord,
  StaffUserRecord,
  TenantSummaryRecord,
  WorkspaceModeValue,
} from "../domain/auth.repository.js";

const SYSTEM_LOOKUP_ACTOR_ID = "00000000-0000-0000-0000-000000000000";

function mapTenantSummary(row: {
  id: string;
  slug: string;
  domainCode: string;
  name: string;
  nameSecondary: string | null;
  status: string;
  workspaceMode: WorkspaceModeValue;
  organizationGroupSlug: string | null;
  isArchivedWorkspace: boolean;
  defaultCurrency: string;
  currencyScale: number;
  timezone: string;
  database?: { status: string } | null;
}): TenantSummaryRecord {
  return {
    id: row.id,
    slug: row.slug,
    domainCode: row.domainCode,
    name: row.name,
    nameSecondary: row.nameSecondary,
    status: row.status as TenantSummaryRecord["status"],
    workspaceMode: row.workspaceMode,
    organizationGroupSlug: row.organizationGroupSlug,
    isArchivedWorkspace: row.isArchivedWorkspace,
    defaultCurrency: row.defaultCurrency,
    currencyScale: row.currencyScale,
    timezone: row.timezone,
    ...(row.database !== undefined
      ? {
          databaseStatus: (row.database?.status ?? null) as TenantSummaryRecord["databaseStatus"],
        }
      : {}),
  };
}

function mapStaffUser(row: {
  id: string;
  email: string;
  passwordHash: string;
  fullName: string;
  platformRole: string;
  mfaSecretEnc: string | null;
  tokenVersion: number;
  isActive: boolean;
  failedLoginAttempts: number;
  lockedUntil: Date | null;
  preference: {
    navigationLayout: "DRAWER" | "TOP_MENU" | "TILES";
    themeMode: "LIGHT" | "DARK" | "SYSTEM";
    locale: "EN" | "MY";
    tableDensity: "COMFORTABLE" | "COMPACT";
    sidebarCollapsed: boolean;
    updatedAt: Date;
  } | null;
  memberships: Array<{
    id: string;
    tenantId: string;
    isOwner: boolean;
    status: string;
    tenant: {
      id: string;
      slug: string;
      domainCode: string;
      name: string;
      nameSecondary: string | null;
      status: string;
      workspaceMode: WorkspaceModeValue;
      organizationGroupSlug: string | null;
      isArchivedWorkspace: boolean;
      defaultCurrency: string;
      currencyScale: number;
      timezone: string;
      database?: { status: string } | null;
    };
  }>;
}): StaffUserRecord {
  const memberships: StaffMembershipSummary[] = row.memberships.map((m) => ({
    membershipId: m.id,
    tenantId: m.tenant.id,
    tenantSlug: m.tenant.slug,
    tenantDomainCode: m.tenant.domainCode,
    tenantName: m.tenant.name,
    tenantNameSecondary: m.tenant.nameSecondary,
    tenantStatus: m.tenant.status as StaffMembershipSummary["tenantStatus"],
    ...(m.tenant.database !== undefined
      ? {
          databaseStatus: (m.tenant.database?.status ??
            null) as StaffMembershipSummary["databaseStatus"],
        }
      : {}),
    workspaceMode: m.tenant.workspaceMode,
    organizationGroupSlug: m.tenant.organizationGroupSlug,
    isArchivedWorkspace: m.tenant.isArchivedWorkspace,
    defaultCurrency: m.tenant.defaultCurrency,
    currencyScale: m.tenant.currencyScale,
    timezone: m.tenant.timezone,
    isOwner: m.isOwner,
    status: m.status as StaffMembershipSummary["status"],
  }));

  return {
    id: row.id,
    email: row.email,
    passwordHash: row.passwordHash,
    fullName: row.fullName,
    platformRole: row.platformRole as StaffUserRecord["platformRole"],
    mfaSecretEnc: row.mfaSecretEnc,
    tokenVersion: row.tokenVersion,
    isActive: row.isActive,
    failedLoginAttempts: row.failedLoginAttempts,
    lockedUntil: row.lockedUntil,
    preference: row.preference
      ? {
          navigationLayout:
            row.preference.navigationLayout === "TILES"
              ? "DRAWER"
              : row.preference.navigationLayout,
          themeMode: row.preference.themeMode,
          locale: row.preference.locale,
          tableDensity: row.preference.tableDensity,
          sidebarCollapsed: row.preference.sidebarCollapsed,
          updatedAt: row.preference.updatedAt,
        }
      : null,
    memberships,
  };
}

interface RawStaffRefreshRow {
  readonly id: string;
  readonly user_id: string;
  readonly tenant_id: string | null;
  readonly actor_audience: "STAFF" | "PLATFORM";
  readonly session_kind: "PASSWORD" | "POS_PIN";
  readonly pos_terminal_id: string | null;
  readonly token_family_id: string;
  readonly expires_at: Date;
  readonly family_expires_at: Date;
  readonly revoked_at: Date | null;
  readonly replaced_by_id: string | null;
}

interface RawCustomerRefreshRow {
  readonly id: string;
  readonly customer_user_id: string;
  readonly token_family_id: string;
  readonly expires_at: Date;
  readonly family_expires_at: Date;
  readonly revoked_at: Date | null;
  readonly replaced_by_id: string | null;
}

@Injectable()
export class PrismaAuthRepository implements AuthRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async findStaffUserByEmail(email: string): Promise<StaffUserRecord | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.user.findUnique({
      where: { email },
      include: {
        preference: true,
        memberships: {
          include: {
            tenant: {
              include: {
                database: { select: { status: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    return row ? mapStaffUser(row) : null;
  }

  async findStaffUserById(userId: string): Promise<StaffUserRecord | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.user.findUnique({
      where: { id: userId },
      include: {
        preference: true,
        memberships: {
          include: {
            tenant: {
              include: {
                database: { select: { status: true } },
              },
            },
          },
          orderBy: { createdAt: "asc" },
        },
      },
    });
    return row ? mapStaffUser(row) : null;
  }

  async recordStaffFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      return recordUserFailedAttemptInTx(tx, userId, maxAttempts, lockMinutes);
    });
  }

  async resetStaffFailedLogin(userId: string): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.user.update({
        where: { id: userId },
        data: { failedLoginAttempts: 0, lockedUntil: null },
      });
    });
  }

  async claimTotpCounter(userId: string, counter: number): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const updated = await tx.user.updateMany({
        where: {
          id: userId,
          OR: [{ lastTotpCounter: null }, { lastTotpCounter: { lt: BigInt(counter) } }],
        },
        data: { lastTotpCounter: BigInt(counter) },
      });
      return updated.count === 1;
    });
  }

  async recordPlatformLoginAudit(
    actorUserId: string,
    requestId: string,
    ipAddress: string | null,
  ): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId,
          targetTenantId: null,
          action: "PLATFORM_LOGIN_SUCCEEDED",
          metadata: (sanitizeAuditObject({ ipAddress }) ?? {}) as Prisma.InputJsonValue,
          requestId,
        },
      });
    });
  }

  async findTenantByDomainCode(domainCode: string): Promise<TenantSummaryRecord | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.tenant.findUnique({
      where: { domainCode: domainCode.trim().toUpperCase() },
      include: { database: { select: { status: true } } },
    });
    return row ? mapTenantSummary(row) : null;
  }

  async findTenantById(tenantId: string): Promise<TenantSummaryRecord | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.tenant.findUnique({
      where: { id: tenantId },
      include: { database: { select: { status: true } } },
    });
    return row ? mapTenantSummary(row) : null;
  }

  async resolveStaffAuthorization(
    tenantId: string,
    userId: string,
    membershipId: string,
    requestId: string,
  ): Promise<StaffAuthorizationRecord> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId,
        actorId: userId,
        requestId,
      },
      async () => {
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
        const tenantWidePermSet = new Set<string>();
        const branchPermSets = new Map<string, Set<string>>();
        const branchIds = new Set<string>();
        let hasTenantWideAssignment = false;
        let hasOwnerRole = false;
        let maxDiscount = toDecimal("0.00");
        let tenantWideMaxDiscount = toDecimal("0.00");
        const branchMaxDiscounts = new Map<string, ReturnType<typeof toDecimal>>();

        for (const assignment of assignments) {
          if (assignment.role.isSystem && assignment.role.name === "Owner") {
            hasOwnerRole = true;
          }
          const roleMax = toDecimal(assignment.role.maxDiscountPercent.toString());
          if (roleMax.greaterThan(maxDiscount)) {
            maxDiscount = roleMax;
          }

          if (assignment.branchId === null) {
            hasTenantWideAssignment = true;
            if (roleMax.greaterThan(tenantWideMaxDiscount)) {
              tenantWideMaxDiscount = roleMax;
            }
          } else {
            branchIds.add(assignment.branchId);
            const prevBranchMax = branchMaxDiscounts.get(assignment.branchId) ?? toDecimal("0.00");
            if (roleMax.greaterThan(prevBranchMax)) {
              branchMaxDiscounts.set(assignment.branchId, roleMax);
            }
          }

          let branchSet: Set<string> | undefined;
          if (assignment.branchId !== null) {
            branchSet = branchPermSets.get(assignment.branchId);
            if (!branchSet) {
              branchSet = new Set<string>();
              branchPermSets.set(assignment.branchId, branchSet);
            }
          }

          for (const rp of assignment.role.rolePermissions) {
            const code = rp.permission.code;
            permSet.add(code);
            if (assignment.branchId === null) {
              tenantWidePermSet.add(code);
            } else {
              branchSet?.add(code);
            }
          }
        }

        const branchPermissions: Record<string, readonly string[]> = {};
        for (const [bId, set] of [...branchPermSets.entries()].sort(([a], [b]) =>
          a.localeCompare(b),
        )) {
          branchPermissions[bId] = [...set].sort();
        }

        const branchMaxDiscountPercent: Record<string, string> = {};
        for (const [bId, maxVal] of [...branchMaxDiscounts.entries()].sort(([a], [b]) =>
          a.localeCompare(b),
        )) {
          branchMaxDiscountPercent[bId] = maxVal.toFixed(2);
        }

        const restrictedBranches =
          hasOwnerRole || hasTenantWideAssignment ? undefined : [...branchIds].sort();
        return {
          permissions: [...permSet].sort(),
          tenantWidePermissions: [...tenantWidePermSet].sort(),
          branchPermissions,
          hasTenantWideAssignment,
          ...(restrictedBranches && restrictedBranches.length === 1
            ? { branchId: restrictedBranches[0] }
            : {}),
          ...(restrictedBranches !== undefined ? { allowedBranchIds: restrictedBranches } : {}),
          maxDiscountPercent: maxDiscount.toFixed(2),
          tenantWideMaxDiscountPercent: tenantWideMaxDiscount.toFixed(2),
          branchMaxDiscountPercent,
          isOwnerRole: hasOwnerRole,
        };
      },
    );
  }

  async createStaffRefreshToken(input: {
    readonly id: string;
    readonly userId: string;
    readonly tenantId: string | null;
    readonly actorAudience: "STAFF" | "PLATFORM";
    readonly sessionKind?: "PASSWORD" | "POS_PIN";
    readonly posTerminalId?: string | null;
    readonly tokenFamilyId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly familyExpiresAt: Date;
  }): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.authRefreshToken.create({
        data: {
          id: input.id,
          userId: input.userId,
          tenantId: input.tenantId,
          actorAudience: input.actorAudience,
          sessionKind: input.sessionKind ?? "PASSWORD",
          posTerminalId: input.posTerminalId ?? null,
          tokenFamilyId: input.tokenFamilyId,
          tokenHash: input.tokenHash,
          expiresAt: input.expiresAt,
          familyExpiresAt: input.familyExpiresAt,
        },
      });
    });
  }

  async consumeAndRotateStaffRefreshToken(input: {
    readonly tokenHash: string;
    readonly nextId: string;
    readonly nextTokenHash: string;
    readonly expiresAt: Date;
    readonly posExpiresAt?: Date;
  }): Promise<ConsumeStaffRefreshResult> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const rows = await tx.$queryRaw<RawStaffRefreshRow[]>`
        SELECT
          "id",
          "user_id",
          "tenant_id",
          "actor_audience",
          "session_kind",
          "pos_terminal_id",
          "token_family_id",
          "expires_at",
          "family_expires_at",
          "revoked_at",
          "replaced_by_id"
        FROM "platform"."auth_refresh_tokens"
        WHERE "token_hash" = ${input.tokenHash}
        FOR UPDATE
      `;

      const row = rows[0];
      if (!row) {
        return { status: "NOT_FOUND" };
      }

      const now = new Date();
      if (row.replaced_by_id !== null) {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.user.update({
          where: { id: row.user_id },
          data: { tokenVersion: { increment: 1 } },
        });
        return { status: "REUSED", userId: row.user_id, tenantId: row.tenant_id };
      }
      if (row.revoked_at !== null) {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "NOT_FOUND" };
      }

      if (
        row.expires_at.getTime() <= now.getTime() ||
        row.family_expires_at.getTime() <= now.getTime()
      ) {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "EXPIRED" };
      }

      const userRow = await tx.user.findUnique({
        where: { id: row.user_id },
        include: {
          preference: true,
          memberships: {
            include: { tenant: true },
            orderBy: { createdAt: "asc" },
          },
        },
      });

      if (!userRow || !userRow.isActive) {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "USER_INACTIVE" };
      }

      const user = mapStaffUser(userRow);
      if (row.actor_audience === "PLATFORM" && user.platformRole !== "SUPER_ADMIN") {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        return { status: "PLATFORM_ROLE_REQUIRED" };
      }

      let membership: StaffMembershipSummary | null = null;
      if (row.actor_audience === "STAFF" && row.tenant_id !== null) {
        const matched = user.memberships.find(
          (m) => m.tenantId === row.tenant_id && m.status === "ACTIVE",
        );
        if (!matched) {
          await tx.authRefreshToken.updateMany({
            where: { tokenFamilyId: row.token_family_id, revokedAt: null },
            data: { revokedAt: now },
          });
          return { status: "MEMBERSHIP_INACTIVE" };
        }
        if (matched.isArchivedWorkspace) {
          await tx.authRefreshToken.updateMany({
            where: { tokenFamilyId: row.token_family_id, revokedAt: null },
            data: { revokedAt: now },
          });
          return { status: "TENANT_ARCHIVED" };
        }
        if (matched.tenantStatus === "SUSPENDED") {
          await tx.authRefreshToken.updateMany({
            where: { tokenFamilyId: row.token_family_id, revokedAt: null },
            data: { revokedAt: now },
          });
          return { status: "TENANT_SUSPENDED" };
        }
        membership = matched;
      }

      const conditionalRevoke = await tx.authRefreshToken.updateMany({
        where: {
          id: row.id,
          revokedAt: null,
          replacedById: null,
        },
        data: {
          revokedAt: now,
          replacedById: input.nextId,
        },
      });

      if (conditionalRevoke.count !== 1) {
        await tx.authRefreshToken.updateMany({
          where: { tokenFamilyId: row.token_family_id, revokedAt: null },
          data: { revokedAt: now },
        });
        await tx.user.update({
          where: { id: row.user_id },
          data: { tokenVersion: { increment: 1 } },
        });
        return { status: "REUSED", userId: row.user_id, tenantId: row.tenant_id };
      }

      const rawNextExpiresAt =
        row.session_kind === "POS_PIN" && input.posExpiresAt ? input.posExpiresAt : input.expiresAt;
      const nextExpiresAt =
        rawNextExpiresAt.getTime() > row.family_expires_at.getTime()
          ? row.family_expires_at
          : rawNextExpiresAt;

      await tx.authRefreshToken.create({
        data: {
          id: input.nextId,
          userId: user.id,
          tenantId: row.tenant_id,
          actorAudience: row.actor_audience,
          sessionKind: row.session_kind,
          posTerminalId: row.pos_terminal_id,
          tokenFamilyId: row.token_family_id,
          tokenHash: input.nextTokenHash,
          expiresAt: nextExpiresAt,
          familyExpiresAt: row.family_expires_at,
        },
      });

      return {
        status: "ROTATED",
        actorAudience: row.actor_audience,
        sessionKind: row.session_kind,
        posTerminalId: row.pos_terminal_id,
        tenantId: row.tenant_id,
        user,
        membership,
      };
    });
  }

  async findStaffRefreshTokenByHash(tokenHash: string): Promise<StaffRefreshTokenRecord | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.authRefreshToken.findUnique({ where: { tokenHash } });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      userId: row.userId,
      tenantId: row.tenantId,
      actorAudience: row.actorAudience as "STAFF" | "PLATFORM",
      sessionKind: (row.sessionKind === "POS_PIN" ? "POS_PIN" : "PASSWORD") as
        "PASSWORD" | "POS_PIN",
      posTerminalId: row.posTerminalId,
      tokenFamilyId: row.tokenFamilyId,
      tokenHash: row.tokenHash,
      expiresAt: row.expiresAt,
      familyExpiresAt: row.familyExpiresAt,
      revokedAt: row.revokedAt,
      replacedById: row.replacedById,
    };
  }

  async revokeStaffTokenFamily(tokenFamilyId: string): Promise<void> {
    await this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      await tx.authRefreshToken.updateMany({
        where: { tokenFamilyId, revokedAt: null },
        data: { revokedAt: new Date() },
      });
    });
  }

  async findCustomerPortalCandidate(
    tenantId: string,
    normalizedPhone: string,
    requestId: string,
  ): Promise<CustomerPortalLookupRecord | null> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const row = await tx.customerUser.findUnique({
          where: {
            tenantId_phone: { tenantId, phone: normalizedPhone },
          },
          include: { customer: true },
        });
        if (!row) {
          return null;
        }
        return {
          id: row.id,
          tenantId: row.tenantId,
          customerId: row.customerId,
          phone: row.phone,
          email: row.email,
          customerName: row.customer.name,
          customerCode: row.customer.code,
          passcodeHash: row.passcodeHash,
          isUserActive: row.isActive,
          isCustomerActive: row.customer.isActive,
          isCustomerArchived: row.customer.archivedAt !== null,
          failedLoginAttempts: row.failedLoginAttempts,
          lockedUntil: row.lockedUntil,
        };
      },
    );
  }

  async recordCustomerPortalFailedLogin(
    tenantId: string,
    customerUserId: string,
    maxAttempts: number,
    lockMinutes: number,
    requestId: string,
  ): Promise<boolean> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const tier2Threshold = maxAttempts * 2;
        const tier3Threshold = maxAttempts * 3;
        const tier2Minutes = Math.max(lockMinutes, PROGRESSIVE_LOCKOUT_TIER2_MINUTES);
        const tier3Minutes = Math.max(lockMinutes, PROGRESSIVE_LOCKOUT_TIER3_MINUTES);
        const rows = await tx.$queryRaw<Array<{ is_locked: boolean }>>`
          UPDATE "business"."customer_users"
          SET
            "failed_login_attempts" = "failed_login_attempts" + 1,
            "locked_until" = CASE
              WHEN ("failed_login_attempts" + 1) >= ${tier3Threshold}::int
                THEN now() + (${tier3Minutes}::int * interval '1 minute')
              WHEN ("failed_login_attempts" + 1) >= ${tier2Threshold}::int
                THEN now() + (${tier2Minutes}::int * interval '1 minute')
              WHEN ("failed_login_attempts" + 1) >= ${maxAttempts}::int
                THEN now() + (${lockMinutes}::int * interval '1 minute')
              ELSE NULL
            END,
            "updated_at" = now()
          WHERE "tenant_id" = ${tenantId}::uuid
            AND "id" = ${customerUserId}::uuid
          RETURNING ("locked_until" IS NOT NULL) AS is_locked
        `;
        return Boolean(rows[0]?.is_locked);
      },
    );
  }

  async completeCustomerPortalLogin(input: {
    readonly tenantId: string;
    readonly customerUserId: string;
    readonly tokenId: string;
    readonly tokenFamilyId: string;
    readonly tokenHash: string;
    readonly expiresAt: Date;
    readonly familyExpiresAt: Date;
    readonly requestId: string;
  }): Promise<void> {
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId: input.tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId: input.requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        await tx.customerUser.update({
          where: { id: input.customerUserId },
          data: {
            failedLoginAttempts: 0,
            lockedUntil: null,
            lastLoginAt: new Date(),
          },
        });
        await tx.customerRefreshToken.create({
          data: {
            id: input.tokenId,
            tenantId: input.tenantId,
            customerUserId: input.customerUserId,
            tokenFamilyId: input.tokenFamilyId,
            tokenHash: input.tokenHash,
            expiresAt: input.expiresAt,
            familyExpiresAt: input.familyExpiresAt,
          },
        });
      },
    );
  }

  async consumeAndRotateCustomerRefreshToken(input: {
    readonly tenantId: string;
    readonly tokenHash: string;
    readonly nextId: string;
    readonly nextTokenHash: string;
    readonly expiresAt: Date;
    readonly requestId: string;
  }): Promise<ConsumeCustomerRefreshResult> {
    // Resolve Platform tenant status before opening FOR UPDATE lock on Business DB
    const platformClient = this.unitOfWork.getPlatformClient();
    const tenantRow = await platformClient.tenant.findUnique({ where: { id: input.tenantId } });

    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId: input.tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId: input.requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const rows = await tx.$queryRaw<RawCustomerRefreshRow[]>`
          SELECT
            "id",
            "customer_user_id",
            "token_family_id",
            "expires_at",
            "family_expires_at",
            "revoked_at",
            "replaced_by_id"
          FROM "business"."customer_refresh_tokens"
          WHERE "tenant_id" = ${input.tenantId}::uuid
            AND "token_hash" = ${input.tokenHash}
          FOR UPDATE
        `;

        const row = rows[0];
        if (!row) {
          return { status: "NOT_FOUND" };
        }

        const now = new Date();
        if (row.replaced_by_id !== null) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "REUSED", customerUserId: row.customer_user_id };
        }
        if (row.revoked_at !== null) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "NOT_FOUND" };
        }

        if (
          row.expires_at.getTime() <= now.getTime() ||
          row.family_expires_at.getTime() <= now.getTime()
        ) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "EXPIRED" };
        }

        const customerUser = await tx.customerUser.findUnique({
          where: { id: row.customer_user_id },
          include: { customer: true },
        });

        if (!tenantRow) {
          return { status: "NOT_FOUND" };
        }
        if (tenantRow.isArchivedWorkspace) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "TENANT_ARCHIVED" };
        }
        if (tenantRow.status === "SUSPENDED") {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "TENANT_SUSPENDED" };
        }
        if (
          !customerUser ||
          !customerUser.isActive ||
          !customerUser.customer.isActive ||
          customerUser.customer.archivedAt !== null
        ) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "CUSTOMER_INACTIVE" };
        }

        const conditionalRevoke = await tx.customerRefreshToken.updateMany({
          where: {
            id: row.id,
            revokedAt: null,
            replacedById: null,
          },
          data: {
            revokedAt: now,
            replacedById: input.nextId,
          },
        });

        if (conditionalRevoke.count !== 1) {
          await tx.customerRefreshToken.updateMany({
            where: {
              tenantId: input.tenantId,
              tokenFamilyId: row.token_family_id,
              revokedAt: null,
            },
            data: { revokedAt: now },
          });
          return { status: "REUSED", customerUserId: row.customer_user_id };
        }

        const nextExpiresAt =
          input.expiresAt.getTime() > row.family_expires_at.getTime()
            ? row.family_expires_at
            : input.expiresAt;

        await tx.customerRefreshToken.create({
          data: {
            id: input.nextId,
            tenantId: input.tenantId,
            customerUserId: customerUser.id,
            tokenFamilyId: row.token_family_id,
            tokenHash: input.nextTokenHash,
            expiresAt: nextExpiresAt,
            familyExpiresAt: row.family_expires_at,
          },
        });

        return {
          status: "ROTATED",
          tenant: mapTenantSummary(tenantRow),
          identity: {
            id: customerUser.id,
            tenantId: customerUser.tenantId,
            customerId: customerUser.customerId,
            phone: customerUser.phone,
            email: customerUser.email,
            customerName: customerUser.customer.name,
            customerCode: customerUser.customer.code,
            passcodeHash: customerUser.passcodeHash,
            isUserActive: customerUser.isActive,
            isCustomerActive: customerUser.customer.isActive,
            isCustomerArchived: customerUser.customer.archivedAt !== null,
            failedLoginAttempts: customerUser.failedLoginAttempts,
            lockedUntil: customerUser.lockedUntil,
          },
        };
      },
    );
  }

  async findCustomerRefreshTokenByHash(
    tenantId: string,
    tokenHash: string,
    requestId: string,
  ): Promise<CustomerRefreshTokenRecord | null> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const row = await tx.customerRefreshToken.findUnique({
          where: { tokenHash },
          include: { customerUser: { select: { customerId: true } } },
        });
        if (!row) {
          return null;
        }
        return {
          id: row.id,
          tenantId: row.tenantId,
          customerUserId: row.customerUserId,
          customerId: row.customerUser.customerId,
          tokenFamilyId: row.tokenFamilyId,
          tokenHash: row.tokenHash,
          expiresAt: row.expiresAt,
          familyExpiresAt: row.familyExpiresAt,
          revokedAt: row.revokedAt,
          replacedById: row.replacedById,
        };
      },
    );
  }

  async findCustomerPortalIdentityById(
    tenantId: string,
    customerUserId: string,
    customerId: string,
    requestId: string,
  ): Promise<CustomerPortalLookupRecord | null> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "CUSTOMER",
        audience: "retail-erp:portal",
        tenantId,
        actorId: customerUserId,
        customerId,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const row = await tx.customerUser.findUnique({
          where: { id: customerUserId },
          include: { customer: true },
        });
        if (!row) {
          return null;
        }
        return {
          id: row.id,
          tenantId: row.tenantId,
          customerId: row.customerId,
          phone: row.phone,
          email: row.email,
          customerName: row.customer.name,
          customerCode: row.customer.code,
          passcodeHash: row.passcodeHash,
          isUserActive: row.isActive,
          isCustomerActive: row.customer.isActive,
          isCustomerArchived: row.customer.archivedAt !== null,
          failedLoginAttempts: row.failedLoginAttempts,
          lockedUntil: row.lockedUntil,
        };
      },
    );
  }

  async revokeCustomerTokenFamily(
    tenantId: string,
    tokenFamilyId: string,
    requestId: string,
  ): Promise<void> {
    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "AUTH_LOOKUP",
        tenantId,
        actorId: SYSTEM_LOOKUP_ACTOR_ID,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        await tx.customerRefreshToken.updateMany({
          where: { tenantId, tokenFamilyId, revokedAt: null },
          data: { revokedAt: new Date() },
        });
      },
    );
  }

  async ensureStaffUserPreferences(userId: string): Promise<AuthUserPreferencesRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const row = await tx.userPreference.upsert({
        where: { userId },
        update: {},
        create: {
          userId,
          navigationLayout: "DRAWER",
          themeMode: "LIGHT",
          locale: "EN",
          tableDensity: "COMFORTABLE",
          sidebarCollapsed: false,
        },
      });
      return {
        navigationLayout: row.navigationLayout === "TILES" ? "DRAWER" : row.navigationLayout,
        themeMode: row.themeMode,
        locale: row.locale,
        tableDensity: row.tableDensity,
        sidebarCollapsed: row.sidebarCollapsed,
        updatedAt: row.updatedAt,
      };
    });
  }

  async ensureCustomerPortalPreferences(
    tenantId: string,
    customerId: string,
    customerUserId: string,
    requestId: string,
  ): Promise<AuthPortalPreferencesRecord> {
    return this.unitOfWork.runInTenantTransaction(
      {
        actorType: "CUSTOMER",
        audience: "retail-erp:portal",
        tenantId,
        actorId: customerUserId,
        customerId,
        requestId,
      },
      async () => {
        const tx = this.unitOfWork.getActiveTransaction();
        const row = await tx.customerUserPreference.upsert({
          where: {
            tenantId_customerUserId: {
              tenantId,
              customerUserId,
            },
          },
          update: {},
          create: {
            id: uuidv7(),
            tenantId,
            customerId,
            customerUserId,
            themeMode: "LIGHT",
            locale: "EN",
          },
        });
        return {
          themeMode: row.themeMode,
          locale: row.locale,
          updatedAt: row.updatedAt,
        };
      },
    );
  }
}
