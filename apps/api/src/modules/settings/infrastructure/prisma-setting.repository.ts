import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import type {
  NumberSequenceRecord,
  SettingRecord,
  SettingRepositoryPort,
  TenantSettingsSnapshot,
} from "../domain/setting.repository.js";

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
}
