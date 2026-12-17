import { Injectable, Logger, Optional } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma-business/client.js";
import {
  PAYMENT_METHODS_SETTING_KEY,
  parsePaymentMethodsConfig,
  type PaymentMethodConfigItem,
} from "../domain/payment-methods-config.js";
import {
  DEFAULT_QUANTITY_DISPLAY_SCALE,
  type NumberSequenceRecord,
  type SettingRecord,
  type SettingRepositoryPort,
  type ShopProfileRecord,
  type TenantSettingsSnapshot,
} from "../domain/setting.repository.js";
import { parseShopProfileRecord, type ShopProfileFields } from "../domain/shop-profile.js";
import {
  evaluateSubscriptionNotice,
  type BillingCycleValue,
} from "../../platform/domain/subscription-lifecycle.js";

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
  private readonly logger = new Logger(PrismaSettingRepository.name);

  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  async getSnapshot(tenantId: string): Promise<TenantSettingsSnapshot> {
    const tx = this.unitOfWork.getActiveTransaction();
    const tenant = await this.unitOfWork.getPlatformClient().tenant.findUniqueOrThrow({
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
    const checks: ReadonlyArray<() => Promise<{ id: string } | null>> = [
      () => tx.inventoryMovement.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.purchase.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.goodsReceipt.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.supplierInvoice.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.supplierPayment.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.purchasePayment.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.purchaseReturn.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.sale.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.invoice.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.payment.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.salesReturn.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.expense.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.cashierSession.findFirst({ where: { tenantId }, select: { id: true } }),
      () => tx.dailyClosing.findFirst({ where: { tenantId }, select: { id: true } }),
    ];

    for (const check of checks) {
      if (await check()) {
        return true;
      }
    }
    return false;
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
    const syncTenantCurrency = input.syncTenantCurrency;
    let previousCurrencySnapshot:
      { readonly defaultCurrency: string; readonly currencyScale: number } | undefined;

    if (syncTenantCurrency) {
      previousCurrencySnapshot = await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        const prevRows = await platformTx.$queryRaw<
          Array<{ defaultCurrency: string; currencyScale: number }>
        >`
          SELECT
            "default_currency" AS "defaultCurrency",
            "currency_scale" AS "currencyScale"
          FROM "platform"."tenants"
          WHERE "id" = ${input.tenantId}::uuid
          FOR UPDATE
        `;
        const prev = prevRows[0];
        await platformTx.tenant.update({
          where: { id: input.tenantId },
          data: {
            defaultCurrency: syncTenantCurrency.defaultCurrency,
            currencyScale: syncTenantCurrency.currencyScale,
          },
        });
        return prev;
      });
    }

    try {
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

      if (syncTenantCurrency) {
        this.tenantCalendar?.invalidateTenant(input.tenantId);
      }

      return {
        id: row.id,
        key: row.key,
        value: toRecordValue(row.value),
        updatedById: row.updatedById,
        updatedAt: row.updatedAt,
      };
    } catch (error) {
      if (previousCurrencySnapshot) {
        await this.compensatePlatformTenant({
          tenantId: input.tenantId,
          defaultCurrency: previousCurrencySnapshot.defaultCurrency,
          currencyScale: previousCurrencySnapshot.currencyScale,
        });
        this.tenantCalendar?.invalidateTenant(input.tenantId);
      }
      throw error;
    }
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

  async getShopProfile(tenantId: string): Promise<ShopProfileRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const platform = this.unitOfWork.getPlatformClient();
    const [tenant, settings, openInvoicesCount] = await Promise.all([
      platform.tenant.findUniqueOrThrow({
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
          subscriptions: {
            where: { status: { in: ["TRIAL", "ACTIVE", "PAST_DUE", "SUSPENDED"] } },
            include: { plan: { select: { name: true } } },
            orderBy: [{ createdAt: "desc" }, { id: "desc" }],
            take: 1,
          },
        },
      }),
      tx.setting.findMany({
        where: {
          key: {
            in: [
              "shop.profile",
              "receipt.footer_note",
              "inventory.quantity_scale",
              PAYMENT_METHODS_SETTING_KEY,
            ],
          },
        },
        select: { key: true, value: true },
      }),
      platform.subscriptionInvoice.count({
        where: {
          tenantId,
          status: { in: ["OPEN", "OVERDUE", "PENDING_VERIFICATION"] },
        },
      }),
    ]);

    const profileSetting = settings.find((s) => s.key === "shop.profile");
    const footerSetting = settings.find((s) => s.key === "receipt.footer_note");
    const paymentMethodsSetting = settings.find((s) => s.key === PAYMENT_METHODS_SETTING_KEY);
    const profileFields = parseShopProfileRecord(profileSetting?.value ?? null);
    const footerRecord = footerSetting ? toRecordValue(footerSetting.value) : {};
    const receiptFooterNote =
      typeof footerRecord["text"] === "string" ? footerRecord["text"].trim() : "";

    const activeSub = tenant.subscriptions[0] ?? null;
    const noticeEval = activeSub
      ? evaluateSubscriptionNotice({
          status: activeSub.status as "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
          endsAt: activeSub.endsAt,
          gracePeriodDays: activeSub.gracePeriodDays,
          pastDueSince: activeSub.pastDueSince,
        })
      : null;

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
      paymentMethods: parsePaymentMethodsConfig(paymentMethodsSetting?.value ?? null),
      subscriptionNotice:
        activeSub && noticeEval
          ? {
              status: activeSub.status as
                "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED",
              planName: activeSub.plan.name,
              billingCycle: activeSub.billingCycle as BillingCycleValue,
              endsAt: activeSub.endsAt,
              daysUntilExpiry: noticeEval.daysUntilExpiry,
              graceDaysRemaining: noticeEval.graceDaysRemaining,
              warningLevel: noticeEval.warningLevel,
              openInvoicesCount,
            }
          : null,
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
    readonly paymentMethods?: readonly PaymentMethodConfigItem[];
  }): Promise<ShopProfileRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const tenantPatch = input.tenantPatch;
    let previousTenantSnapshot:
      | { readonly name: string; readonly nameSecondary: string | null; readonly timezone: string }
      | undefined;

    if (
      tenantPatch &&
      (tenantPatch.name !== undefined ||
        tenantPatch.nameSecondary !== undefined ||
        tenantPatch.timezone !== undefined)
    ) {
      previousTenantSnapshot = await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        const prevRows = await platformTx.$queryRaw<
          Array<{ name: string; nameSecondary: string | null; timezone: string }>
        >`
          SELECT
            "name",
            "name_secondary" AS "nameSecondary",
            "timezone"
          FROM "platform"."tenants"
          WHERE "id" = ${input.tenantId}::uuid
          FOR UPDATE
        `;
        const prev = prevRows[0];
        await platformTx.tenant.update({
          where: { id: input.tenantId },
          data: {
            ...(tenantPatch.name !== undefined ? { name: tenantPatch.name } : {}),
            ...(tenantPatch.nameSecondary !== undefined
              ? { nameSecondary: tenantPatch.nameSecondary }
              : {}),
            ...(tenantPatch.timezone !== undefined ? { timezone: tenantPatch.timezone } : {}),
          },
        });
        return prev;
      });
    }

    try {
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

      if (input.paymentMethods !== undefined) {
        const methodsVal = {
          methods: input.paymentMethods,
        } as unknown as Prisma.InputJsonValue;
        await tx.setting.upsert({
          where: {
            tenantId_key: {
              tenantId: input.tenantId,
              key: PAYMENT_METHODS_SETTING_KEY,
            },
          },
          update: {
            value: methodsVal,
            updatedById: input.updatedById,
          },
          create: {
            id: uuidv7(),
            tenantId: input.tenantId,
            key: PAYMENT_METHODS_SETTING_KEY,
            value: methodsVal,
            updatedById: input.updatedById,
          },
        });
      }

      if (previousTenantSnapshot) {
        this.tenantCalendar?.invalidateTenant(input.tenantId);
      }

      return await this.getShopProfile(input.tenantId);
    } catch (error) {
      if (previousTenantSnapshot) {
        await this.compensatePlatformTenant({
          tenantId: input.tenantId,
          name: previousTenantSnapshot.name,
          nameSecondary: previousTenantSnapshot.nameSecondary,
          timezone: previousTenantSnapshot.timezone,
        });
        this.tenantCalendar?.invalidateTenant(input.tenantId);
      }
      throw error;
    }
  }

  async compensatePlatformTenant(input: {
    readonly tenantId: string;
    readonly name?: string;
    readonly nameSecondary?: string | null;
    readonly timezone?: string;
    readonly defaultCurrency?: string;
    readonly currencyScale?: number;
  }): Promise<void> {
    try {
      await this.unitOfWork.runInPlatformTransaction(async () => {
        const platformTx = this.unitOfWork.getActivePlatformTransaction();
        await platformTx.tenant.update({
          where: { id: input.tenantId },
          data: {
            ...(input.name !== undefined ? { name: input.name } : {}),
            ...(input.nameSecondary !== undefined ? { nameSecondary: input.nameSecondary } : {}),
            ...(input.timezone !== undefined ? { timezone: input.timezone } : {}),
            ...(input.defaultCurrency !== undefined
              ? { defaultCurrency: input.defaultCurrency }
              : {}),
            ...(input.currencyScale !== undefined ? { currencyScale: input.currencyScale } : {}),
          },
        });
      });
    } catch (compError) {
      const reason = compError instanceof Error ? compError.name : "UnknownError";
      this.logger.error(
        `CROSS_DB_COMPENSATION_FAILED restoring platform.tenants metadata [tenantId=${input.tenantId}, reason=${reason}]`,
      );
    }
  }
}
