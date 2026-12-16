import { Injectable, Logger } from "@nestjs/common";
import { compareDecimal } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { sanitizeAuditObject } from "../../../common/application/audit-sanitizer.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { recordUserFailedAttemptInTx } from "../../../common/infrastructure/security/user-lockout.util.js";
import { Prisma as PlatformPrisma } from "../../../generated/prisma-platform/client.js";
import type {
  AcceptedInvitationResult,
  CallerAuthorityRecord,
  RoleAssignmentInput,
  StaffInvitationSummaryRecord,
  StaffRoleAssignmentRecord,
  TenantStaffMemberRecord,
  UpdateUserPreferencesInput,
  UserPreferencesRecord,
  UserProfileRecord,
  UserSecurityCredentialRecord,
  UsersRepositoryPort,
  ValidatedRoleDescriptor,
} from "../domain/users.repository.js";

interface PlatformMembershipWithUser {
  readonly id: string;
  readonly tenantId: string;
  readonly userId: string;
  readonly isOwner: boolean;
  readonly status: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly user: {
    readonly email: string;
    readonly fullName: string;
    readonly phone: string | null;
    readonly isActive: boolean;
  };
}

function mapMemberRow(
  row: PlatformMembershipWithUser,
  roleAssignments: readonly StaffRoleAssignmentRecord[],
): TenantStaffMemberRecord {
  return {
    membershipId: row.id,
    tenantId: row.tenantId,
    userId: row.userId,
    email: row.user.email,
    fullName: row.user.fullName,
    phone: row.user.phone,
    isUserActive: row.user.isActive,
    isOwner: row.isOwner,
    status: row.status as TenantStaffMemberRecord["status"],
    roleAssignments: [...roleAssignments],
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function parseRoleAssignmentsJson(raw: PlatformPrisma.JsonValue): RoleAssignmentInput[] {
  if (!Array.isArray(raw)) {
    return [];
  }
  return raw
    .filter(
      (entry): entry is PlatformPrisma.JsonObject =>
        typeof entry === "object" && entry !== null && !Array.isArray(entry),
    )
    .map((entry) => ({
      roleId: typeof entry["roleId"] === "string" ? entry["roleId"] : "",
      branchId: typeof entry["branchId"] === "string" ? entry["branchId"] : null,
    }));
}

function mapInvitationRow(row: {
  id: string;
  tenantId: string;
  email: string;
  isOwner: boolean;
  roleAssignmentsJson: PlatformPrisma.JsonValue;
  invitedById: string;
  expiresAt: Date;
  acceptedAt: Date | null;
  revokedAt: Date | null;
  createdAt: Date;
}): StaffInvitationSummaryRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    email: row.email,
    isOwner: row.isOwner,
    roleAssignments: parseRoleAssignmentsJson(row.roleAssignmentsJson),
    invitedById: row.invitedById,
    expiresAt: row.expiresAt,
    acceptedAt: row.acceptedAt,
    revokedAt: row.revokedAt,
    createdAt: row.createdAt,
  };
}

const USER_SUMMARY_INCLUDE = {
  user: {
    select: {
      email: true,
      fullName: true,
      phone: true,
      isActive: true,
    },
  },
} as const;

@Injectable()
export class PrismaUsersRepository implements UsersRepositoryPort {
  private readonly logger = new Logger(PrismaUsersRepository.name);

  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  private async loadRoleAssignmentsByMembershipIds(
    tenantId: string,
    membershipIds: readonly string[],
  ): Promise<Map<string, StaffRoleAssignmentRecord[]>> {
    const map = new Map<string, StaffRoleAssignmentRecord[]>();
    if (membershipIds.length === 0) {
      return map;
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.membershipRoleAssignment.findMany({
      where: {
        tenantId,
        membershipId: { in: [...membershipIds] },
      },
      include: {
        role: { select: { name: true } },
        branch: { select: { code: true } },
      },
      orderBy: { createdAt: "asc" },
    });

    for (const row of rows) {
      const existing = map.get(row.membershipId) ?? [];
      existing.push({
        roleId: row.roleId,
        roleName: row.role.name,
        branchId: row.branchId,
        branchCode: row.branch?.code ?? null,
      });
      map.set(row.membershipId, existing);
    }

    return map;
  }

  async listPaginated(
    tenantId: string,
    filter: {
      readonly status?: "INVITED" | "ACTIVE" | "SUSPENDED";
      readonly search?: string;
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
    },
  ): Promise<{
    readonly items: readonly TenantStaffMemberRecord[];
    readonly totalItems: number;
  }> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const search = filter.search?.trim();
    const where: PlatformPrisma.TenantMembershipWhereInput = {
      tenantId,
      ...(filter.status ? { status: filter.status } : {}),
      ...(search
        ? {
            user: {
              OR: [
                { email: { contains: search, mode: "insensitive" } },
                { fullName: { contains: search, mode: "insensitive" } },
              ],
            },
          }
        : {}),
    };

    const [rows, totalItems] = await Promise.all([
      platformClient.tenantMembership.findMany({
        where,
        include: USER_SUMMARY_INCLUDE,
        orderBy: [{ createdAt: filter.sortOrder }, { id: "asc" }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
      }),
      platformClient.tenantMembership.count({ where }),
    ]);

    const assignmentsByMembership = await this.loadRoleAssignmentsByMembershipIds(
      tenantId,
      rows.map((row) => row.id),
    );

    return {
      items: rows.map((row) => mapMemberRow(row, assignmentsByMembership.get(row.id) ?? [])),
      totalItems,
    };
  }

  async findByMembershipId(
    tenantId: string,
    membershipId: string,
  ): Promise<TenantStaffMemberRecord | null> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const row = await platformClient.tenantMembership.findFirst({
      where: { tenantId, id: membershipId },
      include: USER_SUMMARY_INCLUDE,
    });
    if (!row) {
      return null;
    }
    const assignmentsByMembership = await this.loadRoleAssignmentsByMembershipIds(tenantId, [
      row.id,
    ]);
    return mapMemberRow(row, assignmentsByMembership.get(row.id) ?? []);
  }

  async findByTenantAndEmail(
    tenantId: string,
    email: string,
  ): Promise<TenantStaffMemberRecord | null> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const row = await platformClient.tenantMembership.findFirst({
      where: {
        tenantId,
        user: { email },
      },
      include: USER_SUMMARY_INCLUDE,
    });
    if (!row) {
      return null;
    }
    const assignmentsByMembership = await this.loadRoleAssignmentsByMembershipIds(tenantId, [
      row.id,
    ]);
    return mapMemberRow(row, assignmentsByMembership.get(row.id) ?? []);
  }

  async findGlobalUserByEmail(email: string): Promise<{
    readonly id: string;
    readonly email: string;
    readonly platformRole: "NONE" | "SUPER_ADMIN";
    readonly isActive: boolean;
  } | null> {
    const client = this.unitOfWork.getPlatformClient();
    const row = await client.user.findUnique({
      where: { email },
      select: { id: true, email: true, platformRole: true, isActive: true },
    });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      email: row.email,
      platformRole: row.platformRole,
      isActive: row.isActive,
    };
  }

  async getCallerAuthority(
    tenantId: string,
    membershipId: string,
  ): Promise<CallerAuthorityRecord | null> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const membership = await platformClient.tenantMembership.findUnique({
      where: { tenantId_id: { tenantId, id: membershipId } },
      select: {
        isOwner: true,
        status: true,
      },
    });

    if (!membership || membership.status !== "ACTIVE") {
      return null;
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const roleAssignments = await tx.membershipRoleAssignment.findMany({
      where: { tenantId, membershipId },
      include: {
        role: {
          select: {
            name: true,
            isSystem: true,
            maxDiscountPercent: true,
            rolePermissions: {
              select: {
                permission: { select: { code: true } },
              },
            },
          },
        },
      },
    });

    const hasOwnerSystemRole = roleAssignments.some(
      (assignment) => assignment.role.isSystem && assignment.role.name === "Owner",
    );
    const isOwner = membership.isOwner || hasOwnerSystemRole;
    const permissionCodes = new Set<string>();
    let maxDiscountPercent = isOwner ? "100.00" : "0.00";

    for (const assignment of roleAssignments) {
      const cap = assignment.role.maxDiscountPercent.toFixed(2);
      if (compareDecimal(cap, maxDiscountPercent) > 0) {
        maxDiscountPercent = cap;
      }
      for (const rp of assignment.role.rolePermissions) {
        permissionCodes.add(rp.permission.code);
      }
    }

    return {
      isOwner,
      permissionCodes: [...permissionCodes],
      maxDiscountPercent,
    };
  }

  async getTenantName(tenantId: string): Promise<string> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const tenant = await platformClient.tenant.findUnique({
      where: { id: tenantId },
      select: { name: true },
    });
    return tenant?.name ?? "Retail ERP Shop";
  }

  async countActiveOrInvitedMembers(tenantId: string): Promise<number> {
    const platformClient = this.unitOfWork.getPlatformClient();
    return platformClient.tenantMembership.count({
      where: { tenantId, status: { in: ["INVITED", "ACTIVE"] } },
    });
  }

  async countPendingActiveInvitations(tenantId: string): Promise<number> {
    const platformClient = this.unitOfWork.getPlatformClient();
    return platformClient.staffInvitation.count({
      where: {
        tenantId,
        acceptedAt: null,
        revokedAt: null,
        expiresAt: { gt: new Date() },
      },
    });
  }

  async countOtherActiveTenantMemberships(
    userId: string,
    excludeTenantId: string,
  ): Promise<number> {
    const platformClient = this.unitOfWork.getPlatformClient();
    return platformClient.tenantMembership.count({
      where: {
        userId,
        tenantId: { not: excludeTenantId },
        status: { in: ["INVITED", "ACTIVE"] },
      },
    });
  }

  async countActiveOwners(tenantId: string, excludeMembershipId?: string): Promise<number> {
    const platformClient = this.unitOfWork.getPlatformClient();
    return platformClient.tenantMembership.count({
      where: {
        tenantId,
        isOwner: true,
        status: "ACTIVE",
        ...(excludeMembershipId ? { id: { not: excludeMembershipId } } : {}),
      },
    });
  }

  async getSubscriptionMaxUsers(tenantId: string): Promise<number | null> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const sub = await platformClient.subscription.findFirst({
      where: { tenantId, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
      include: { plan: { select: { maxUsers: true } } },
      orderBy: { createdAt: "desc" },
    });
    return sub?.plan.maxUsers ?? null;
  }

  async validateRolesAndBranches(
    roleIds: readonly string[],
    branchIds: readonly string[],
  ): Promise<{
    readonly validRoles: boolean;
    readonly validBranches: boolean;
    readonly roles: readonly ValidatedRoleDescriptor[];
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const roles =
      roleIds.length === 0
        ? []
        : await tx.role.findMany({
            where: { id: { in: [...roleIds] } },
            select: {
              id: true,
              name: true,
              isSystem: true,
              maxDiscountPercent: true,
              rolePermissions: {
                select: { permission: { select: { code: true } } },
              },
            },
          });

    const branchCount =
      branchIds.length === 0 ? 0 : await tx.branch.count({ where: { id: { in: [...branchIds] } } });

    return {
      validRoles: roles.length === roleIds.length,
      validBranches: branchCount === branchIds.length,
      roles: roles.map((r) => ({
        id: r.id,
        name: r.name,
        isSystem: r.isSystem,
        maxDiscountPercent: r.maxDiscountPercent.toFixed(2),
        permissionCodes: r.rolePermissions.map((rp) => rp.permission.code),
      })),
    };
  }

  async createMember(input: {
    readonly tenantId: string;
    readonly newUser: {
      readonly id: string;
      readonly email: string;
      readonly passwordHash: string;
      readonly fullName: string;
      readonly phone: string | null;
    };
    readonly membershipId: string;
    readonly isOwner: boolean;
    readonly status: "ACTIVE";
    readonly roleAssignments: readonly RoleAssignmentInput[];
  }): Promise<TenantStaffMemberRecord> {
    let createdMembershipRow: PlatformMembershipWithUser;
    try {
      createdMembershipRow = await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        const createdUser = await platformTx.user.create({
          data: {
            id: input.newUser.id,
            email: input.newUser.email,
            passwordHash: input.newUser.passwordHash,
            fullName: input.newUser.fullName,
            phone: input.newUser.phone,
            platformRole: "NONE",
            isActive: true,
          },
        });

        return platformTx.tenantMembership.create({
          data: {
            id: input.membershipId,
            tenantId: input.tenantId,
            userId: createdUser.id,
            isOwner: input.isOwner,
            status: input.status,
          },
          include: USER_SUMMARY_INCLUDE,
        });
      });
    } catch (error) {
      if (error instanceof PlatformPrisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "User email or tenant membership already exists.",
          "EMAIL_ALREADY_REGISTERED",
        );
      }
      throw error;
    }

    const tx = this.unitOfWork.getActiveTransaction();
    try {
      await tx.membershipRoleAssignment.createMany({
        data: input.roleAssignments.map((assignment) => ({
          id: uuidv7(),
          tenantId: input.tenantId,
          membershipId: input.membershipId,
          roleId: assignment.roleId,
          branchId: assignment.branchId ?? null,
        })),
      });
    } catch (error) {
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        await platformTx.tenantMembership.delete({ where: { id: input.membershipId } });
        await platformTx.user.delete({ where: { id: input.newUser.id } });
      });
      throw error;
    }

    const assignmentsByMembership = await this.loadRoleAssignmentsByMembershipIds(input.tenantId, [
      createdMembershipRow.id,
    ]);
    return mapMemberRow(
      createdMembershipRow,
      assignmentsByMembership.get(createdMembershipRow.id) ?? [],
    );
  }

  async updateMember(
    tenantId: string,
    membershipId: string,
    userId: string,
    patch: {
      readonly isOwner?: boolean;
      readonly status?: "ACTIVE" | "SUSPENDED";
      readonly roleAssignments?: readonly RoleAssignmentInput[];
    },
  ): Promise<TenantStaffMemberRecord> {
    const hasPlatformPatch = patch.isOwner !== undefined || patch.status !== undefined;
    const revokedStamp = patch.status === "SUSPENDED" ? new Date() : null;

    const { previousMembership, updatedMembershipRow } =
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        const previous = hasPlatformPatch
          ? await platformTx.tenantMembership.findUnique({
              where: { tenantId_id: { tenantId, id: membershipId } },
              select: { isOwner: true, status: true },
            })
          : null;

        const updated = await platformTx.tenantMembership.update({
          where: { tenantId_id: { tenantId, id: membershipId } },
          data: {
            ...(patch.isOwner !== undefined ? { isOwner: patch.isOwner } : {}),
            ...(patch.status !== undefined ? { status: patch.status } : {}),
          },
          include: USER_SUMMARY_INCLUDE,
        });

        if (patch.status === "SUSPENDED" && revokedStamp) {
          await platformTx.authRefreshToken.updateMany({
            where: { tenantId, userId, revokedAt: null },
            data: { revokedAt: revokedStamp },
          });
        }

        return { previousMembership: previous, updatedMembershipRow: updated };
      });

    try {
      if (patch.roleAssignments) {
        const tx = this.unitOfWork.getActiveTransaction();
        await tx.membershipRoleAssignment.deleteMany({
          where: { tenantId, membershipId },
        });
        await tx.membershipRoleAssignment.createMany({
          data: patch.roleAssignments.map((assignment) => ({
            id: uuidv7(),
            tenantId,
            membershipId,
            roleId: assignment.roleId,
            branchId: assignment.branchId ?? null,
          })),
        });
      }

      const assignmentsByMembership = await this.loadRoleAssignmentsByMembershipIds(tenantId, [
        updatedMembershipRow.id,
      ]);
      return mapMemberRow(
        updatedMembershipRow,
        assignmentsByMembership.get(updatedMembershipRow.id) ?? [],
      );
    } catch (error) {
      if (hasPlatformPatch && previousMembership) {
        try {
          await this.unitOfWork.runInPlatformTransaction(async () => {
            const platformTx = this.unitOfWork.getActivePlatformTransaction();
            await platformTx.tenantMembership.update({
              where: { tenantId_id: { tenantId, id: membershipId } },
              data: {
                isOwner: previousMembership.isOwner,
                status: previousMembership.status,
              },
            });
            if (revokedStamp && previousMembership.status !== "SUSPENDED") {
              await platformTx.authRefreshToken.updateMany({
                where: { tenantId, userId, revokedAt: revokedStamp },
                data: { revokedAt: null },
              });
            }
          });
        } catch (compError) {
          const reason = compError instanceof Error ? compError.name : "UnknownError";
          this.logger.error(
            `CROSS_DB_COMPENSATION_FAILED restoring platform membership after business role-assignment failure [tenantId=${tenantId}, membershipId=${membershipId}, reason=${reason}]`,
          );
        }
      }
      throw error;
    }
  }

  async compensateMemberPlatformUpdate(input: {
    readonly tenantId: string;
    readonly membershipId: string;
    readonly isOwner: boolean;
    readonly status: "INVITED" | "ACTIVE" | "SUSPENDED";
  }): Promise<void> {
    try {
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        await platformTx.tenantMembership.update({
          where: { tenantId_id: { tenantId: input.tenantId, id: input.membershipId } },
          data: {
            isOwner: input.isOwner,
            status: input.status,
          },
        });
      });
    } catch (compError) {
      const reason = compError instanceof Error ? compError.name : "UnknownError";
      this.logger.error(
        `CROSS_DB_COMPENSATION_FAILED restoring platform membership after tenant transaction failure [tenantId=${input.tenantId}, membershipId=${input.membershipId}, reason=${reason}]`,
      );
    }
  }

  async createStaffInvitation(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly email: string;
    readonly isOwner: boolean;
    readonly roleAssignments: readonly RoleAssignmentInput[];
    readonly tokenHash: string;
    readonly invitedById: string;
    readonly expiresAt: Date;
  }): Promise<StaffInvitationSummaryRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const platformTx = this.unitOfWork.getActivePlatformTransaction();
      // Revoke any previous unaccepted open invitations for the same (tenant, email)
      await platformTx.staffInvitation.updateMany({
        where: {
          tenantId: input.tenantId,
          email: input.email,
          acceptedAt: null,
          revokedAt: null,
        },
        data: { revokedAt: new Date() },
      });

      const created = await platformTx.staffInvitation.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          email: input.email,
          isOwner: input.isOwner,
          roleAssignmentsJson: input.roleAssignments.map((a) => ({
            roleId: a.roleId,
            branchId: a.branchId ?? null,
          })),
          tokenHash: input.tokenHash,
          invitedById: input.invitedById,
          expiresAt: input.expiresAt,
        },
      });
      return mapInvitationRow(created);
    });
  }

  async listStaffInvitations(tenantId: string): Promise<readonly StaffInvitationSummaryRecord[]> {
    const platformClient = this.unitOfWork.getPlatformClient();
    const rows = await platformClient.staffInvitation.findMany({
      where: { tenantId },
      orderBy: [{ createdAt: "desc" }],
      take: 100,
    });
    return rows.map(mapInvitationRow);
  }

  async findInvitationTargetByTokenHash(tokenHash: string): Promise<{
    readonly tenantId: string;
    readonly tenantSlug: string;
    readonly tenantName: string;
  } | null> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const client = this.unitOfWork.getPlatformClient();
      const row = await client.staffInvitation.findUnique({
        where: { tokenHash },
        include: {
          tenant: {
            select: { id: true, slug: true, name: true, status: true, isArchivedWorkspace: true },
          },
        },
      });
      if (!row || row.tenant.status === "SUSPENDED" || row.tenant.isArchivedWorkspace) {
        return null;
      }
      return {
        tenantId: row.tenant.id,
        tenantSlug: row.tenant.slug,
        tenantName: row.tenant.name,
      };
    });
  }

  async lockAndAcceptInvitationInTenantTx(input: {
    readonly tokenHash: string;
    readonly tenantId: string;
    readonly tenantSlug: string;
    readonly tenantName: string;
    readonly actorUserId: string;
  }): Promise<{
    readonly accepted: AcceptedInvitationResult;
    readonly invitedById: string;
    readonly email: string;
  }> {
    const platformOutcome = await this.unitOfWork.runInPlatformTransaction(async () => {
      const platformTx = this.unitOfWork.getActivePlatformTransaction();

      const invRows = await platformTx.$queryRaw<
        Array<{
          id: string;
          tenant_id: string;
          email: string;
          is_owner: boolean;
          role_assignments_json: PlatformPrisma.JsonValue;
          invited_by_id: string;
          expires_at: Date;
          accepted_at: Date | null;
          revoked_at: Date | null;
        }>
      >`
        SELECT
          id,
          tenant_id,
          email,
          is_owner,
          role_assignments_json,
          invited_by_id,
          expires_at,
          accepted_at,
          revoked_at
        FROM platform.staff_invitations
        WHERE token_hash = ${input.tokenHash}
          AND tenant_id = ${input.tenantId}::uuid
        FOR UPDATE
      `;

      const invitation = invRows[0];
      if (!invitation) {
        throw new NotFoundDomainError("Invitation token is invalid.", "INVALID_INVITATION_TOKEN");
      }
      if (invitation.revoked_at !== null || invitation.accepted_at !== null) {
        throw new ConflictDomainError(
          "Invitation has already been used or revoked.",
          "INVITATION_UNAVAILABLE",
        );
      }
      if (invitation.expires_at.getTime() <= Date.now()) {
        throw new ValidationDomainError("Invitation token has expired.", "INVITATION_EXPIRED");
      }

      const user = await platformTx.user.findUnique({
        where: { id: input.actorUserId },
        select: { id: true, email: true, platformRole: true, isActive: true },
      });
      if (!user || !user.isActive) {
        throw new ForbiddenDomainError("User account is inactive.", "USER_INACTIVE");
      }
      if (user.platformRole !== "NONE") {
        throw new ForbiddenDomainError(
          "Platform Super-Admin accounts cannot join tenant workspaces via invitations.",
          "SUPERADMIN_TENANT_JOIN_FORBIDDEN",
        );
      }
      if (user.email.toLowerCase() !== invitation.email.toLowerCase()) {
        throw new ForbiddenDomainError(
          "Invitation email does not match your signed-in account.",
          "INVITATION_EMAIL_MISMATCH",
        );
      }

      const existingMembership = await platformTx.tenantMembership.findUnique({
        where: { tenantId_userId: { tenantId: input.tenantId, userId: user.id } },
        select: { id: true },
      });
      if (existingMembership) {
        throw new ConflictDomainError(
          "Your account already has a membership in this tenant.",
          "MEMBERSHIP_CONFLICT",
        );
      }

      const sub = await platformTx.subscription.findFirst({
        where: { tenantId: input.tenantId, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
        include: { plan: { select: { maxUsers: true } } },
        orderBy: { createdAt: "desc" },
      });
      const maxUsers = sub?.plan.maxUsers ?? null;
      if (maxUsers === null) {
        throw new ForbiddenDomainError(
          "An active subscription plan is required to accept staff invitations.",
          "SUBSCRIPTION_INACTIVE",
        );
      }
      const activeCount = await platformTx.tenantMembership.count({
        where: { tenantId: input.tenantId, status: { in: ["INVITED", "ACTIVE"] } },
      });
      if (activeCount >= maxUsers) {
        throw new ValidationDomainError(
          `Active subscription plan user limit (${maxUsers}) reached.`,
          "PLAN_USER_LIMIT_REACHED",
        );
      }

      const parsedAssignments = parseRoleAssignmentsJson(invitation.role_assignments_json);
      const roleIds = [...new Set(parsedAssignments.map((a) => a.roleId))];
      const branchIds = [
        ...new Set(
          parsedAssignments
            .map((a) => a.branchId)
            .filter((b): b is string => typeof b === "string" && b.length > 0),
        ),
      ];
      const refs = await this.validateRolesAndBranches(roleIds, branchIds);
      if (!refs.validRoles || !refs.validBranches || parsedAssignments.length === 0) {
        throw new ValidationDomainError(
          "Invited role or branch no longer exists in this tenant.",
          "INVALID_ROLE",
        );
      }

      const membershipId = uuidv7();
      await platformTx.tenantMembership.create({
        data: {
          id: membershipId,
          tenantId: input.tenantId,
          userId: user.id,
          isOwner: invitation.is_owner,
          status: "ACTIVE",
        },
      });

      await platformTx.staffInvitation.update({
        where: { id: invitation.id },
        data: { acceptedAt: new Date() },
      });

      return {
        invitationId: invitation.id,
        membershipId,
        parsedAssignments,
        invitedById: invitation.invited_by_id,
        email: invitation.email,
      };
    });

    const businessTx = this.unitOfWork.getActiveTransaction();
    try {
      await businessTx.membershipRoleAssignment.createMany({
        data: platformOutcome.parsedAssignments.map((assignment) => ({
          id: uuidv7(),
          tenantId: input.tenantId,
          membershipId: platformOutcome.membershipId,
          roleId: assignment.roleId,
          branchId: assignment.branchId ?? null,
        })),
      });
    } catch (error) {
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        await platformTx.tenantMembership.delete({ where: { id: platformOutcome.membershipId } });
        await platformTx.staffInvitation.update({
          where: { id: platformOutcome.invitationId },
          data: { acceptedAt: null },
        });
      });
      throw error;
    }

    return {
      accepted: {
        membershipId: platformOutcome.membershipId,
        tenantId: input.tenantId,
        tenantSlug: input.tenantSlug,
        tenantName: input.tenantName,
        status: "ACTIVE",
      },
      invitedById: platformOutcome.invitedById,
      email: platformOutcome.email,
    };
  }

  async getOrCreateUserPreferences(userId: string): Promise<UserPreferencesRecord> {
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

  async updateUserPreferences(
    userId: string,
    patch: UpdateUserPreferencesInput,
  ): Promise<UserPreferencesRecord> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const row = await tx.userPreference.upsert({
        where: { userId },
        update: {
          ...(patch.navigationLayout !== undefined
            ? { navigationLayout: patch.navigationLayout }
            : {}),
          ...(patch.themeMode !== undefined ? { themeMode: patch.themeMode } : {}),
          ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
          ...(patch.tableDensity !== undefined ? { tableDensity: patch.tableDensity } : {}),
          ...(patch.sidebarCollapsed !== undefined
            ? { sidebarCollapsed: patch.sidebarCollapsed }
            : {}),
        },
        create: {
          userId,
          navigationLayout: patch.navigationLayout ?? "DRAWER",
          themeMode: patch.themeMode ?? "LIGHT",
          locale: patch.locale ?? "EN",
          tableDensity: patch.tableDensity ?? "COMFORTABLE",
          sidebarCollapsed: patch.sidebarCollapsed ?? false,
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

  async findUserProfile(userId: string): Promise<UserProfileRecord | null> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          fullName: true,
          phone: true,
          platformRole: true,
          isActive: true,
          createdAt: true,
          updatedAt: true,
        },
      });
    });
  }

  async updateUserProfile(
    userId: string,
    patch: {
      readonly fullName?: string;
      readonly phone?: string | null;
    },
    auditContext?: {
      readonly actorType: "STAFF" | "PLATFORM";
      readonly targetTenantId: string | null;
      readonly requestId: string;
    },
  ): Promise<{
    readonly previous: UserProfileRecord;
    readonly current: UserProfileRecord;
  } | null> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const select = {
        id: true,
        email: true,
        fullName: true,
        phone: true,
        platformRole: true,
        isActive: true,
        createdAt: true,
        updatedAt: true,
      } as const;

      const previous = await tx.user.findUnique({ where: { id: userId }, select });
      if (!previous) {
        return null;
      }

      const current = await tx.user.update({
        where: { id: userId },
        data: {
          ...(patch.fullName !== undefined ? { fullName: patch.fullName } : {}),
          ...(patch.phone !== undefined ? { phone: patch.phone } : {}),
        },
        select,
      });

      const changedFields = [
        ...(patch.fullName !== undefined && patch.fullName !== previous.fullName
          ? ["fullName"]
          : []),
        ...(patch.phone !== undefined && patch.phone !== previous.phone ? ["phone"] : []),
      ];

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: userId,
          targetTenantId: auditContext?.targetTenantId ?? null,
          action: "USER_PROFILE_UPDATED",
          metadata: (sanitizeAuditObject({
            actorType: auditContext?.actorType ?? "STAFF",
            changedFields,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: (auditContext?.requestId ?? "system").slice(0, 64),
        },
      });

      return { previous, current };
    });
  }

  async findUserSecurityCredential(userId: string): Promise<UserSecurityCredentialRecord | null> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      return tx.user.findUnique({
        where: { id: userId },
        select: {
          id: true,
          email: true,
          passwordHash: true,
          mfaSecretEnc: true,
          platformRole: true,
          isActive: true,
          failedLoginAttempts: true,
          lockedUntil: true,
        },
      });
    });
  }

  async recordFailedPasswordVerification(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      return recordUserFailedAttemptInTx(tx, userId, maxAttempts, lockMinutes);
    });
  }

  async updatePasswordAndRevokeOtherSessions(input: {
    readonly userId: string;
    readonly newPasswordHash: string;
    readonly currentRefreshTokenHash?: string;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<number> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const now = new Date();

      await tx.user.update({
        where: { id: input.userId },
        data: {
          passwordHash: input.newPasswordHash,
          tokenVersion: { increment: 1 },
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      let currentFamilyId: string | undefined;
      if (input.currentRefreshTokenHash) {
        const currentToken = await tx.authRefreshToken.findFirst({
          where: {
            userId: input.userId,
            tokenHash: input.currentRefreshTokenHash,
            revokedAt: null,
          },
          select: { tokenFamilyId: true },
        });
        currentFamilyId = currentToken?.tokenFamilyId;
      }

      const revoked = await tx.authRefreshToken.updateMany({
        where: {
          userId: input.userId,
          revokedAt: null,
          ...(currentFamilyId ? { tokenFamilyId: { not: currentFamilyId } } : {}),
        },
        data: { revokedAt: now },
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.userId,
          targetTenantId: input.targetTenantId ?? null,
          action: "USER_PASSWORD_CHANGED",
          metadata: (sanitizeAuditObject({
            actorType: input.actorType ?? "STAFF",
            revokedOtherSessionsCount: revoked.count,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: (input.requestId ?? "system").slice(0, 64),
        },
      });

      return revoked.count;
    });
  }

  async adminResetUserPasswordAndRevokeAllSessions(input: {
    readonly actorUserId: string;
    readonly targetUserId: string;
    readonly newPasswordHash: string;
    readonly targetTenantId: string;
    readonly requestId: string;
  }): Promise<number> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const now = new Date();

      await tx.user.update({
        where: { id: input.targetUserId },
        data: {
          passwordHash: input.newPasswordHash,
          tokenVersion: { increment: 1 },
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });

      const revoked = await tx.authRefreshToken.updateMany({
        where: {
          userId: input.targetUserId,
          revokedAt: null,
        },
        data: { revokedAt: now },
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.actorUserId,
          targetTenantId: input.targetTenantId,
          action: "STAFF_PASSWORD_RESET_BY_ADMIN",
          metadata: (sanitizeAuditObject({
            actorType: "STAFF",
            targetUserId: input.targetUserId,
            revokedSessionsCount: revoked.count,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: input.requestId.slice(0, 64),
        },
      });

      return revoked.count;
    });
  }

  async revokeAllUserSessions(input: {
    readonly userId: string;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<number> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const now = new Date();

      await tx.user.update({
        where: { id: input.userId },
        data: { tokenVersion: { increment: 1 } },
      });

      const revoked = await tx.authRefreshToken.updateMany({
        where: { userId: input.userId, revokedAt: null },
        data: { revokedAt: now },
      });

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.userId,
          targetTenantId: input.targetTenantId ?? null,
          action: "USER_SESSIONS_REVOKED",
          metadata: (sanitizeAuditObject({
            actorType: input.actorType ?? "STAFF",
            revokedSessionsCount: revoked.count,
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: (input.requestId ?? "system").slice(0, 64),
        },
      });

      return revoked.count;
    });
  }

  async confirmUserMfaEnrollment(input: {
    readonly userId: string;
    readonly mfaSecretEnc: string;
    readonly initialTotpCounter: number;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const updated = await tx.user.updateMany({
        where: {
          id: input.userId,
          mfaSecretEnc: null,
          isActive: true,
        },
        data: {
          mfaSecretEnc: input.mfaSecretEnc,
          lastTotpCounter: BigInt(input.initialTotpCounter),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      if (updated.count !== 1) {
        return false;
      }

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.userId,
          targetTenantId: input.targetTenantId ?? null,
          action: "USER_MFA_ENABLED",
          metadata: (sanitizeAuditObject({
            actorType: input.actorType ?? "STAFF",
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: (input.requestId ?? "system").slice(0, 64),
        },
      });

      return true;
    });
  }

  async disableUserMfa(input: {
    readonly userId: string;
    readonly totpCounter: number;
    readonly actorType?: "STAFF" | "PLATFORM";
    readonly targetTenantId?: string | null;
    readonly requestId?: string;
  }): Promise<boolean> {
    return this.unitOfWork.runInPlatformTransaction(async () => {
      const tx = this.unitOfWork.getActivePlatformTransaction();
      const updated = await tx.user.updateMany({
        where: {
          id: input.userId,
          mfaSecretEnc: { not: null },
          OR: [{ lastTotpCounter: null }, { lastTotpCounter: { lt: BigInt(input.totpCounter) } }],
        },
        data: {
          mfaSecretEnc: null,
          lastTotpCounter: BigInt(input.totpCounter),
          failedLoginAttempts: 0,
          lockedUntil: null,
        },
      });
      if (updated.count !== 1) {
        return false;
      }

      await tx.platformAuditLog.create({
        data: {
          id: uuidv7(),
          actorUserId: input.userId,
          targetTenantId: input.targetTenantId ?? null,
          action: "USER_MFA_DISABLED",
          metadata: (sanitizeAuditObject({
            actorType: input.actorType ?? "STAFF",
          }) ?? {}) as PlatformPrisma.InputJsonValue,
          requestId: (input.requestId ?? "system").slice(0, 64),
        },
      });

      return true;
    });
  }
}
