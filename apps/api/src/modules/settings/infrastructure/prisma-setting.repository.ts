import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  BadRequestDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
} from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  type ClonedMembershipInfo,
  type DemoWorkspaceResetPreset,
  type PriorRoleAssignmentInfo,
  seedRotatedWorkspaceInTx,
} from "../application/duwun-star-workspace-seed.js";
import {
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  type NumberSequenceRecord,
  type RotatedWorkspacePlatformResult,
  type SettingRecord,
  type SettingRepositoryPort,
  type ShopProfileRecord,
  type TenantSettingsSnapshot,
} from "../domain/setting.repository.js";
import { parseShopProfileRecord, type ShopProfileFields } from "../domain/shop-profile.js";

function mapNumberSequence(row: {
  id: string;
  tenantId: string;
  branchId: string | null;
  entityType: string;
  prefix: string;
  nextValue: bigint;
  resetPeriod: "YEARLY" | "NONE";
  currentPeriodKey: string;
  updatedAt: Date;
}): NumberSequenceRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    entityType: row.entityType,
    prefix: row.prefix,
    nextValue: Number(row.nextValue),
    resetPeriod: row.resetPeriod,
    currentPeriodKey: row.currentPeriodKey,
    updatedAt: row.updatedAt,
  };
}

function toRecordValue(val: Prisma.JsonValue): Record<string, unknown> {
  if (typeof val === "object" && val !== null && !Array.isArray(val)) {
    return val as Record<string, unknown>;
  }
  return {};
}

function resolveQuantityScale(
  settings: ReadonlyArray<{ readonly key: string; readonly value: Prisma.JsonValue }>,
): number {
  const entry = settings.find((row) => row.key === "inventory.quantity_scale");
  if (!entry) {
    return DEFAULT_QUANTITY_DISPLAY_SCALE;
  }
  const record = toRecordValue(entry.value);
  const rawScale = record["scale"];
  if (
    typeof rawScale === "number" &&
    Number.isInteger(rawScale) &&
    rawScale >= 0 &&
    rawScale <= 4
  ) {
    return rawScale;
  }
  return DEFAULT_QUANTITY_DISPLAY_SCALE;
}

@Injectable()
export class PrismaSettingRepository implements SettingRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async getSnapshot(tenantId: string): Promise<TenantSettingsSnapshot> {
    const tx = this.unitOfWork.getActiveTransaction();
    const tenant = await tx.tenant.findUniqueOrThrow({
      where: { id: tenantId },
      select: {
        id: true,
        defaultCurrency: true,
        currencyScale: true,
        timezone: true,
      },
    });
    const settings = await tx.setting.findMany({
      orderBy: { key: "asc" },
    });

    return {
      tenantId: tenant.id,
      defaultCurrency: tenant.defaultCurrency,
      currencyScale: tenant.currencyScale,
      quantityScale: resolveQuantityScale(settings),
      timezone: tenant.timezone,
      settings: settings.map((row) => ({
        id: row.id,
        key: row.key,
        value: toRecordValue(row.value),
        updatedById: row.updatedById,
        updatedAt: row.updatedAt,
      })),
    };
  }

  async findByKey(key: string): Promise<SettingRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.setting.findFirst({ where: { key } });
    if (!row) {
      return null;
    }
    return {
      id: row.id,
      key: row.key,
      value: toRecordValue(row.value),
      updatedById: row.updatedById,
      updatedAt: row.updatedAt,
    };
  }

  async hasFinancialOrInventoryHistory(tenantId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$queryRaw`
      SELECT id
      FROM platform.tenants
      WHERE id = ${tenantId}::uuid
      FOR UPDATE
    `;
    const movement = await tx.inventoryMovement.findFirst({ select: { id: true } });
    if (movement) {
      return true;
    }
    const purchase = await tx.purchase.findFirst({ select: { id: true } });
    if (purchase) {
      return true;
    }
    const invoice = await tx.invoice.findFirst({ select: { id: true } });
    if (invoice) {
      return true;
    }
    const payment = await tx.payment.findFirst({ select: { id: true } });
    if (payment) {
      return true;
    }
    const expense = await tx.expense.findFirst({ select: { id: true } });
    return Boolean(expense);
  }

  async upsertSetting(input: {
    readonly tenantId: string;
    readonly key: string;
    readonly value: Record<string, unknown>;
    readonly updatedById: string;
    readonly syncTenantCurrency?: {
      readonly defaultCurrency: string;
      readonly currencyScale: number;
    };
  }): Promise<SettingRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.setting.upsert({
      where: {
        tenantId_key: {
          tenantId: input.tenantId,
          key: input.key,
        },
      },
      update: {
        value: input.value as Prisma.InputJsonValue,
        updatedById: input.updatedById,
      },
      create: {
        id: uuidv7(),
        tenantId: input.tenantId,
        key: input.key,
        value: input.value as Prisma.InputJsonValue,
        updatedById: input.updatedById,
      },
    });

    if (input.syncTenantCurrency) {
      await tx.tenant.update({
        where: { id: input.tenantId },
        data: {
          defaultCurrency: input.syncTenantCurrency.defaultCurrency,
          currencyScale: input.syncTenantCurrency.currencyScale,
        },
      });
    }

    return {
      id: row.id,
      key: row.key,
      value: toRecordValue(row.value),
      updatedById: row.updatedById,
      updatedAt: row.updatedAt,
    };
  }

  async listNumberSequences(
    tenantId: string,
    allowedBranchIds?: readonly string[] | null,
  ): Promise<readonly NumberSequenceRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.numberSequence.findMany({
      where: {
        tenantId,
        ...(allowedBranchIds
          ? { OR: [{ branchId: null }, { branchId: { in: [...allowedBranchIds] } }] }
          : {}),
      },
      orderBy: [{ entityType: "asc" }, { currentPeriodKey: "desc" }, { id: "asc" }],
    });
    return rows.map(mapNumberSequence);
  }

  async findNumberSequenceById(tenantId: string, id: string): Promise<NumberSequenceRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.numberSequence.findUnique({
      where: { id },
    });
    if (!row || row.tenantId !== tenantId) {
      return null;
    }
    return mapNumberSequence(row);
  }

  async findNumberSequenceByIdForUpdate(
    tenantId: string,
    id: string,
  ): Promise<NumberSequenceRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenantId: string;
        branchId: string | null;
        entityType: string;
        prefix: string;
        nextValue: bigint | number | string;
        resetPeriod: string;
        currentPeriodKey: string;
        updatedAt: Date;
      }>
    >`
      SELECT
        "id",
        "tenant_id" AS "tenantId",
        "branch_id" AS "branchId",
        "entity_type" AS "entityType",
        "prefix",
        "next_value" AS "nextValue",
        "reset_period"::text AS "resetPeriod",
        "current_period_key" AS "currentPeriodKey",
        "updated_at" AS "updatedAt"
      FROM "business"."number_sequences"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${id}::uuid
      FOR UPDATE
    `;
    const row = rows[0];
    if (!row) {
      return null;
    }
    return mapNumberSequence({
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      entityType: row.entityType,
      prefix: row.prefix,
      nextValue: BigInt(row.nextValue),
      resetPeriod: row.resetPeriod === "NONE" ? "NONE" : "YEARLY",
      currentPeriodKey: row.currentPeriodKey,
      updatedAt: row.updatedAt,
    });
  }

  async updateNumberSequence(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly prefix?: string;
    readonly resetPeriod?: "YEARLY" | "NONE";
    readonly currentPeriodKey?: string;
    readonly nextValue?: number;
  }): Promise<NumberSequenceRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await tx.numberSequence.findUnique({ where: { id: input.id } });
    if (!existing || existing.tenantId !== input.tenantId) {
      return null;
    }

    const updated = await tx.numberSequence.update({
      where: { id: input.id },
      data: {
        ...(input.prefix !== undefined ? { prefix: input.prefix } : {}),
        ...(input.resetPeriod !== undefined ? { resetPeriod: input.resetPeriod } : {}),
        ...(input.currentPeriodKey !== undefined
          ? { currentPeriodKey: input.currentPeriodKey }
          : {}),
        ...(input.nextValue !== undefined ? { nextValue: BigInt(input.nextValue) } : {}),
      },
    });
    return mapNumberSequence(updated);
  }

  async rotateWorkspaceInPlatform(input: {
    readonly oldTenantId: string;
    readonly callerMembershipId: string;
    readonly actorId: string;
    readonly preset: DemoWorkspaceResetPreset;
    readonly confirmationText: string;
    readonly requestId: string;
  }): Promise<RotatedWorkspacePlatformResult> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<
      Array<{
        id: string;
        slug: string;
        name: string;
        name_secondary: string | null;
        workspace_mode: string;
        organization_group_slug: string | null;
        is_archived_workspace: boolean;
        default_currency: string;
        currency_scale: number;
        timezone: string;
      }>
    >`
      SELECT
        "id",
        "slug",
        "name",
        "name_secondary",
        "workspace_mode"::text AS "workspace_mode",
        "organization_group_slug",
        "is_archived_workspace",
        "default_currency",
        "currency_scale",
        "timezone"
      FROM "platform"."tenants"
      WHERE "id" = ${input.oldTenantId}::uuid
      FOR UPDATE
    `;

    const oldTenant = locked[0];
    if (!oldTenant) {
      throw new NotFoundDomainError(`Tenant "${input.oldTenantId}" not found.`, "TENANT_NOT_FOUND");
    }
    if (oldTenant.is_archived_workspace) {
      throw new ForbiddenDomainError(
        "This workspace has already been archived.",
        "TENANT_ARCHIVED",
      );
    }
    if (oldTenant.workspace_mode === "LIVE") {
      throw new ForbiddenDomainError(
        "Live production workspaces cannot be reset.",
        "LIVE_WORKSPACE_RESET_FORBIDDEN",
      );
    }

    const callerMembership = await tx.tenantMembership.findFirst({
      where: {
        id: input.callerMembershipId,
        tenantId: input.oldTenantId,
        userId: input.actorId,
        status: "ACTIVE",
      },
      select: { id: true, isOwner: true },
    });
    if (!callerMembership || !callerMembership.isOwner) {
      throw new ForbiddenDomainError(
        "Only workspace owners can reset a sandbox or demo workspace.",
        "OWNER_ROLE_REQUIRED",
      );
    }

    const expectedConfirmation = oldTenant.workspace_mode === "UAT" ? "RESET UAT" : "RESET DEMO";
    if (input.confirmationText.trim().toUpperCase() !== expectedConfirmation) {
      throw new BadRequestDomainError(
        `Confirmation text must match "${expectedConfirmation}".`,
        "INVALID_CONFIRMATION_TEXT",
      );
    }

    const now = new Date();
    const newTenantId = uuidv7();
    const retiredSlug = `${oldTenant.slug.slice(0, 36)}-ret-${newTenantId.slice(-8)}`;

    const existingMemberships = await tx.tenantMembership.findMany({
      where: {
        tenantId: input.oldTenantId,
        status: { in: ["ACTIVE", "INVITED"] },
      },
      select: {
        id: true,
        userId: true,
        isOwner: true,
        status: true,
      },
    });

    await tx.tenant.update({
      where: { id: input.oldTenantId },
      data: {
        slug: retiredSlug,
        status: "SUSPENDED",
        isArchivedWorkspace: true,
      },
    });

    await tx.tenantMembership.updateMany({
      where: { tenantId: input.oldTenantId },
      data: { status: "SUSPENDED" },
    });

    await tx.authRefreshToken.updateMany({
      where: { tenantId: input.oldTenantId, revokedAt: null },
      data: { revokedAt: now },
    });

    await tx.staffInvitation.updateMany({
      where: { tenantId: input.oldTenantId, acceptedAt: null, revokedAt: null },
      data: { revokedAt: now },
    });

    const workspaceMode = oldTenant.workspace_mode === "UAT" ? "UAT" : "DEMO";
    await tx.tenant.create({
      data: {
        id: newTenantId,
        slug: oldTenant.slug,
        name: oldTenant.name,
        nameSecondary: oldTenant.name_secondary,
        status: "ACTIVE",
        workspaceMode,
        organizationGroupSlug: oldTenant.organization_group_slug,
        isArchivedWorkspace: false,
        defaultCurrency: oldTenant.default_currency,
        currencyScale: oldTenant.currency_scale,
        timezone: oldTenant.timezone,
      },
    });

    const priorSubscription = await tx.subscription.findFirst({
      where: { tenantId: input.oldTenantId },
      orderBy: [{ createdAt: "desc" }],
    });
    if (priorSubscription) {
      await tx.subscription.create({
        data: {
          id: uuidv7(),
          tenantId: newTenantId,
          planId: priorSubscription.planId,
          status: "ACTIVE",
          startsAt: now,
          endsAt: priorSubscription.endsAt,
        },
      });
      await tx.subscription.update({
        where: { id: priorSubscription.id },
        data: { status: "CANCELLED" },
      });
    }

    const clonedMemberships: ClonedMembershipInfo[] = [];
    if (existingMemberships.length > 0) {
      const rows: Prisma.TenantMembershipCreateManyInput[] = existingMemberships.map((m) => {
        const newMembershipId = uuidv7();
        clonedMemberships.push({
          oldMembershipId: m.id,
          newMembershipId,
          userId: m.userId,
          isOwner: m.isOwner,
        });
        return {
          id: newMembershipId,
          tenantId: newTenantId,
          userId: m.userId,
          isOwner: m.isOwner,
          status: m.status,
          createdAt: now,
          updatedAt: now,
        };
      });
      await tx.tenantMembership.createMany({ data: rows });
    }

    await tx.platformAuditLog.create({
      data: {
        id: uuidv7(),
        actorUserId: input.actorId,
        targetTenantId: newTenantId,
        action: "DEMO_WORKSPACE_RESET",
        metadata: {
          oldTenantId: input.oldTenantId,
          newTenantId,
          retiredSlug,
          slug: oldTenant.slug,
          workspaceMode,
          preset: input.preset,
        },
        requestId: input.requestId,
      },
    });

    return {
      oldTenantId: input.oldTenantId,
      newTenantId,
      newSlug: oldTenant.slug,
      defaultCurrency: oldTenant.default_currency,
      currencyScale: oldTenant.currency_scale,
      clonedMemberships,
    };
  }

  async revokeCustomerTokensAndCaptureAssignments(
    oldTenantId: string,
  ): Promise<readonly PriorRoleAssignmentInfo[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.customerRefreshToken.updateMany({
      where: { tenantId: oldTenantId, revokedAt: null },
      data: { revokedAt: new Date() },
    });

    const rows = await tx.membershipRoleAssignment.findMany({
      where: { tenantId: oldTenantId },
      select: {
        membershipId: true,
        role: { select: { name: true } },
        branch: { select: { code: true } },
      },
    });

    return rows.map((row) => ({
      oldMembershipId: row.membershipId,
      roleName: row.role.name,
      branchCode: row.branch?.code ?? null,
    }));
  }

  async seedRotatedWorkspace(input: {
    readonly oldTenantId: string;
    readonly newTenantId: string;
    readonly defaultCurrency: string;
    readonly currencyScale: number;
    readonly ownerActorId: string;
    readonly preset: DemoWorkspaceResetPreset;
    readonly clonedMemberships: readonly ClonedMembershipInfo[];
    readonly priorAssignments: readonly PriorRoleAssignmentInfo[];
    readonly customerPasscodeHash?: string;
    readonly requestId: string;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await seedRotatedWorkspaceInTx(tx, input);
  }

  async getShopProfile(tenantId: string): Promise<ShopProfileRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const [tenant, settings] = await Promise.all([
      tx.tenant.findUniqueOrThrow({
        where: { id: tenantId },
        select: {
          id: true,
          slug: true,
          name: true,
          nameSecondary: true,
          workspaceMode: true,
          defaultCurrency: true,
          currencyScale: true,
          timezone: true,
        },
      }),
      tx.setting.findMany({
        where: { key: { in: ["shop.profile", "receipt.footer_note", "inventory.quantity_scale"] } },
        select: { key: true, value: true },
      }),
    ]);

    const profileSetting = settings.find((s) => s.key === "shop.profile");
    const footerSetting = settings.find((s) => s.key === "receipt.footer_note");
    const profileFields = parseShopProfileRecord(profileSetting?.value ?? null);
    const footerRecord = footerSetting ? toRecordValue(footerSetting.value) : {};
    const receiptFooterNote =
      typeof footerRecord["text"] === "string" ? footerRecord["text"].trim() : "";

    return {
      tenantId: tenant.id,
      slug: tenant.slug,
      name: tenant.name,
      nameSecondary: tenant.nameSecondary,
      workspaceMode: tenant.workspaceMode,
      defaultCurrency: tenant.defaultCurrency,
      currencyScale: tenant.currencyScale,
      quantityScale: resolveQuantityScale(settings),
      timezone: tenant.timezone,
      ...profileFields,
      receiptFooterNote,
    };
  }

  async updateShopProfile(input: {
    readonly tenantId: string;
    readonly updatedById: string;
    readonly tenantPatch?: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly timezone?: string;
    };
    readonly shopProfileValue?: ShopProfileFields;
    readonly receiptFooterNote?: string;
  }): Promise<ShopProfileRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$queryRaw`
      SELECT id
      FROM platform.tenants
      WHERE id = ${input.tenantId}::uuid
      FOR UPDATE
    `;

    if (
      input.tenantPatch &&
      (input.tenantPatch.name !== undefined ||
        input.tenantPatch.nameSecondary !== undefined ||
        input.tenantPatch.timezone !== undefined)
    ) {
      await tx.tenant.update({
        where: { id: input.tenantId },
        data: {
          ...(input.tenantPatch.name !== undefined ? { name: input.tenantPatch.name } : {}),
          ...(input.tenantPatch.nameSecondary !== undefined
            ? { nameSecondary: input.tenantPatch.nameSecondary }
            : {}),
          ...(input.tenantPatch.timezone !== undefined
            ? { timezone: input.tenantPatch.timezone }
            : {}),
        },
      });
    }

    if (input.shopProfileValue !== undefined) {
      const jsonVal = input.shopProfileValue as unknown as Prisma.InputJsonValue;
      await tx.setting.upsert({
        where: {
          tenantId_key: {
            tenantId: input.tenantId,
            key: "shop.profile",
          },
        },
        update: {
          value: jsonVal,
          updatedById: input.updatedById,
        },
        create: {
          id: uuidv7(),
          tenantId: input.tenantId,
          key: "shop.profile",
          value: jsonVal,
          updatedById: input.updatedById,
        },
      });
    }

    if (input.receiptFooterNote !== undefined) {
      const footerVal = { text: input.receiptFooterNote } as Prisma.InputJsonValue;
      await tx.setting.upsert({
        where: {
          tenantId_key: {
            tenantId: input.tenantId,
            key: "receipt.footer_note",
          },
        },
        update: {
          value: footerVal,
          updatedById: input.updatedById,
        },
        create: {
          id: uuidv7(),
          tenantId: input.tenantId,
          key: "receipt.footer_note",
          value: footerVal,
          updatedById: input.updatedById,
        },
      });
    }

    return this.getShopProfile(input.tenantId);
  }
}
