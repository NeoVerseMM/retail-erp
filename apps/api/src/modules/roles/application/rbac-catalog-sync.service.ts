import { Injectable, Logger, Optional } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  CORE_PERMISSION_CATALOG,
  RBAC_BACKFILL_RULES,
  SYSTEM_ROLE_TEMPLATES,
} from "../../../common/domain/rbac-catalog.js";
import { TenantCacheService } from "../../../common/infrastructure/cache/tenant-cache.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";

const RBAC_SYNC_SETTING_KEY = "rbac.catalog_sync";

export interface RbacSyncTenantResult {
  readonly tenantId: string;
  readonly ownerRoleId: string | null;
  readonly permissionsSynced: number;
  readonly rolesCreated: number;
  readonly backfillRulesApplied: readonly string[];
}

export async function syncTenantRbacOnTx(
  tx: BusinessPrisma.TransactionClient,
  tenantId: string,
  logger?: Logger,
): Promise<RbacSyncTenantResult> {
  const permissionIdByCode = new Map<string, string>();

  for (const perm of CORE_PERMISSION_CATALOG) {
    const row = await tx.permission.upsert({
      where: {
        tenantId_code: {
          tenantId,
          code: perm.code,
        },
      },
      update: {
        module: perm.module,
        description: perm.description,
      },
      create: {
        id: uuidv7(),
        tenantId,
        code: perm.code,
        module: perm.module,
        description: perm.description,
      },
    });
    permissionIdByCode.set(perm.code, row.id);
  }

  let ownerRoleId: string | null = null;
  let rolesCreated = 0;

  for (const roleTpl of SYSTEM_ROLE_TEMPLATES) {
    const existingRole = await tx.role.findUnique({
      where: {
        tenantId_name: {
          tenantId,
          name: roleTpl.name,
        },
      },
    });

    if (existingRole && !existingRole.isSystem) {
      logger?.warn(
        `Skipping system role template "${roleTpl.name}" for tenant ${tenantId} because a non-system role with that name already exists.`,
      );
      continue;
    }

    let roleId: string;
    if (!existingRole) {
      const created = await tx.role.create({
        data: {
          id: uuidv7(),
          tenantId,
          name: roleTpl.name,
          description: roleTpl.description,
          maxDiscountPercent: roleTpl.maxDiscountPercent,
          isSystem: true,
        },
      });
      roleId = created.id;
      rolesCreated += 1;

      for (const code of roleTpl.permissionCodes) {
        const permissionId = permissionIdByCode.get(code);
        if (!permissionId) continue;
        await tx.rolePermission.upsert({
          where: {
            tenantId_roleId_permissionId: {
              tenantId,
              roleId,
              permissionId,
            },
          },
          update: {},
          create: {
            id: uuidv7(),
            tenantId,
            roleId,
            permissionId,
          },
        });
      }
    } else {
      roleId = existingRole.id;
      await tx.role.update({
        where: { id: existingRole.id },
        data: {
          description: roleTpl.description,
          ...(roleTpl.name === "Owner" ? { maxDiscountPercent: roleTpl.maxDiscountPercent } : {}),
        },
      });
    }

    if (roleTpl.name === "Owner") {
      ownerRoleId = roleId;
      for (const perm of CORE_PERMISSION_CATALOG) {
        const permissionId = permissionIdByCode.get(perm.code);
        if (!permissionId) continue;
        await tx.rolePermission.upsert({
          where: {
            tenantId_roleId_permissionId: {
              tenantId,
              roleId,
              permissionId,
            },
          },
          update: {},
          create: {
            id: uuidv7(),
            tenantId,
            roleId,
            permissionId,
          },
        });
      }
    }
  }

  const syncSetting = await tx.setting.findUnique({
    where: {
      tenantId_key: {
        tenantId,
        key: RBAC_SYNC_SETTING_KEY,
      },
    },
  });

  const rawValue =
    syncSetting?.value && typeof syncSetting.value === "object" && !Array.isArray(syncSetting.value)
      ? (syncSetting.value as Record<string, unknown>)
      : {};
  const priorRuleIds = Array.isArray(rawValue["appliedRuleIds"])
    ? rawValue["appliedRuleIds"].filter((item): item is string => typeof item === "string")
    : [];
  const appliedSet = new Set<string>(priorRuleIds);
  const newlyApplied: string[] = [];

  const pendingRules = RBAC_BACKFILL_RULES.filter((rule) => !appliedSet.has(rule.id));
  if (pendingRules.length > 0) {
    const roles = await tx.role.findMany({
      where: { tenantId },
      include: {
        rolePermissions: {
          include: {
            permission: { select: { code: true } },
          },
        },
      },
    });

    for (const rule of pendingRules) {
      const grantPermissionId = permissionIdByCode.get(rule.grant);
      if (!grantPermissionId) {
        continue;
      }

      for (const role of roles) {
        if (rule.systemRoleNameOnly && (!role.isSystem || role.name !== rule.systemRoleNameOnly)) {
          continue;
        }
        if (
          rule.toRolesHaving &&
          !role.rolePermissions.some((rp) => rp.permission.code === rule.toRolesHaving)
        ) {
          continue;
        }

        await tx.rolePermission.upsert({
          where: {
            tenantId_roleId_permissionId: {
              tenantId,
              roleId: role.id,
              permissionId: grantPermissionId,
            },
          },
          update: {},
          create: {
            id: uuidv7(),
            tenantId,
            roleId: role.id,
            permissionId: grantPermissionId,
          },
        });
      }

      appliedSet.add(rule.id);
      newlyApplied.push(rule.id);
    }
  }

  if (newlyApplied.length > 0 || !syncSetting) {
    await tx.setting.upsert({
      where: {
        tenantId_key: {
          tenantId,
          key: RBAC_SYNC_SETTING_KEY,
        },
      },
      update: {
        value: {
          appliedRuleIds: [...appliedSet],
        } as BusinessPrisma.InputJsonValue,
      },
      create: {
        id: uuidv7(),
        tenantId,
        key: RBAC_SYNC_SETTING_KEY,
        value: {
          appliedRuleIds: [...appliedSet],
        } as BusinessPrisma.InputJsonValue,
        updatedById: null,
      },
    });
  }

  return {
    tenantId,
    ownerRoleId,
    permissionsSynced: CORE_PERMISSION_CATALOG.length,
    rolesCreated,
    backfillRulesApplied: newlyApplied,
  };
}

@Injectable()
export class RbacCatalogSyncService {
  private readonly logger = new Logger(RbacCatalogSyncService.name);

  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCache?: TenantCacheService,
  ) {}

  async syncTenantRbacInCurrentTx(tenantId: string): Promise<RbacSyncTenantResult> {
    const tx = this.unitOfWork.getActiveTransaction();
    const res = await syncTenantRbacOnTx(tx, tenantId, this.logger);
    await this.tenantCache?.invalidateTenantRef(tenantId, "permissions:v1");
    return res;
  }
}
