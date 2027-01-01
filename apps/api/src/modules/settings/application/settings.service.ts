import { Inject, Injectable } from "@nestjs/common";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundMoney,
  toDecimal,
} from "@retail-erp/shared-utils";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess } from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  CASH_OPERATIONS_SETTING_KEY,
  normalizeCashOperationsSettingValue,
} from "../domain/cash-operations-config.js";
import {
  CONTROLS_MAKER_CHECKER_SETTING_KEY,
  normalizeMakerCheckerSettingValue,
  normalizeThreeWayMatchSettingValue,
  PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY,
} from "../domain/internal-controls-config.js";
import {
  DEFAULT_PAYMENT_METHODS_CONFIG,
  mergeAndValidatePaymentMethods,
  normalizePaymentMethodsSettingValue,
} from "../domain/payment-methods-config.js";
import {
  type NumberSequenceRecord,
  SETTING_REPOSITORY_PORT,
  type SettingRecord,
  type SettingRepositoryPort,
  type ShopProfileRecord,
  type TenantSettingsSnapshot,
  type UpdateShopProfileCommand,
} from "../domain/setting.repository.js";
import {
  isValidIanaTimeZone,
  mergeAndValidateShopProfile,
  normalizeShopProfileValue,
  SHOP_PROFILE_KEYS,
} from "../domain/shop-profile.js";

export const ALLOWED_SETTING_KEYS = [
  "finance.currency",
  "inventory.allow_negative_stock",
  "inventory.quantity_scale",
  "tax.default_rate_percent",
  "receipt.footer_note",
  "shop.profile",
  "payments.methods",
  "pos.require_manager_pin_for_override",
  "invoices.void_window_hours",
  PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY,
  CONTROLS_MAKER_CHECKER_SETTING_KEY,
  CASH_OPERATIONS_SETTING_KEY,
] as const;

export type AllowedSettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

function redactAuditSettingValue(
  key: string,
  value: Record<string, unknown>,
): Record<string, unknown> {
  if (key !== "shop.profile") {
    return value;
  }
  const rest = { ...value };
  const rawLogo = rest["logoUrl"];
  delete rest["logoUrl"];
  return {
    ...rest,
    hasLogo: typeof rawLogo === "string" && rawLogo.trim().length > 0,
  };
}

function validateAndNormalizeSetting(
  key: string,
  value: Record<string, unknown>,
): {
  readonly key: AllowedSettingKey;
  readonly normalizedValue: Record<string, unknown>;
  readonly syncTenantCurrency?: {
    readonly defaultCurrency: string;
    readonly currencyScale: number;
  };
} {
  if (!ALLOWED_SETTING_KEYS.includes(key as AllowedSettingKey)) {
    throw new ValidationDomainError(`Unsupported setting key "${key}".`, "UNSUPPORTED_SETTING_KEY");
  }

  switch (key as AllowedSettingKey) {
    case "finance.currency": {
      const currency = value["currency"];
      const scale = value["scale"];
      if (typeof currency !== "string" || !/^[A-Z]{3}$/.test(currency.trim().toUpperCase())) {
        throw new ValidationDomainError(
          "finance.currency.currency must be a 3-letter ISO currency code.",
          "INVALID_SETTING_VALUE",
        );
      }
      if (typeof scale !== "number" || !Number.isInteger(scale) || scale < 0 || scale > 4) {
        throw new ValidationDomainError(
          "finance.currency.scale must be an integer between 0 and 4.",
          "INVALID_SETTING_VALUE",
        );
      }
      const normalizedCurrency = currency.trim().toUpperCase();
      return {
        key: "finance.currency",
        normalizedValue: { currency: normalizedCurrency, scale },
        syncTenantCurrency: { defaultCurrency: normalizedCurrency, currencyScale: scale },
      };
    }

    case "inventory.allow_negative_stock":
    case "pos.require_manager_pin_for_override": {
      const enabled = value["enabled"];
      if (typeof enabled !== "boolean") {
        throw new ValidationDomainError(
          `${key}.enabled must be a boolean.`,
          "INVALID_SETTING_VALUE",
        );
      }
      return {
        key: key as AllowedSettingKey,
        normalizedValue: { enabled },
      };
    }

    case "inventory.quantity_scale": {
      const scale = value["scale"];
      if (typeof scale !== "number" || !Number.isInteger(scale) || scale < 0 || scale > 4) {
        throw new ValidationDomainError(
          "inventory.quantity_scale.scale must be an integer between 0 and 4.",
          "INVALID_SETTING_VALUE",
        );
      }
      return {
        key: "inventory.quantity_scale",
        normalizedValue: { scale },
      };
    }

    case "tax.default_rate_percent": {
      const rawRate = value["ratePercent"];
      if (typeof rawRate !== "string") {
        throw new ValidationDomainError(
          "tax.default_rate_percent.ratePercent must be a decimal string.",
          "INVALID_SETTING_VALUE",
        );
      }
      try {
        const dec = toDecimal(rawRate);
        if (dec.isNegative() || dec.greaterThan(toDecimal("100"))) {
          throw new ValidationDomainError(
            "tax.default_rate_percent.ratePercent must be between 0 and 100.",
            "INVALID_SETTING_VALUE",
          );
        }
        return {
          key: "tax.default_rate_percent",
          normalizedValue: { ratePercent: roundMoney(dec, 2) },
        };
      } catch (error) {
        if (error instanceof ValidationDomainError) {
          throw error;
        }
        throw new ValidationDomainError(
          "tax.default_rate_percent.ratePercent must be a valid decimal string.",
          "INVALID_SETTING_VALUE",
        );
      }
    }

    case "receipt.footer_note": {
      const text = value["text"];
      if (typeof text !== "string") {
        throw new ValidationDomainError(
          "receipt.footer_note.text must be a string up to 500 characters.",
          "INVALID_SETTING_VALUE",
        );
      }
      const normalized = normalizeBilingualText(text);
      if (normalized.length > 500) {
        throw new ValidationDomainError(
          "receipt.footer_note.text must be a string up to 500 characters.",
          "INVALID_SETTING_VALUE",
        );
      }
      return {
        key: "receipt.footer_note",
        normalizedValue: { text: normalized },
      };
    }

    case "shop.profile": {
      return {
        key: "shop.profile",
        normalizedValue: normalizeShopProfileValue(value),
      };
    }

    case "payments.methods": {
      return {
        key: "payments.methods",
        normalizedValue: normalizePaymentMethodsSettingValue(value) as unknown as Record<
          string,
          unknown
        >,
      };
    }

    case "invoices.void_window_hours": {
      const hours = value["hours"];
      if (typeof hours !== "number" || !Number.isInteger(hours) || hours < 0 || hours > 720) {
        throw new ValidationDomainError(
          "invoices.void_window_hours.hours must be an integer between 0 and 720.",
          "INVALID_SETTING_VALUE",
        );
      }
      return {
        key: "invoices.void_window_hours",
        normalizedValue: { hours },
      };
    }

    case PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY: {
      return {
        key: PROCUREMENT_THREE_WAY_MATCH_SETTING_KEY,
        normalizedValue: normalizeThreeWayMatchSettingValue(value) as unknown as Record<
          string,
          unknown
        >,
      };
    }

    case CONTROLS_MAKER_CHECKER_SETTING_KEY: {
      return {
        key: CONTROLS_MAKER_CHECKER_SETTING_KEY,
        normalizedValue: normalizeMakerCheckerSettingValue(value) as unknown as Record<
          string,
          unknown
        >,
      };
    }

    case CASH_OPERATIONS_SETTING_KEY: {
      return {
        key: CASH_OPERATIONS_SETTING_KEY,
        normalizedValue: normalizeCashOperationsSettingValue(value) as unknown as Record<
          string,
          unknown
        >,
      };
    }
  }
}

@Injectable()
export class SettingsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(SETTING_REPOSITORY_PORT) private readonly settingRepo: SettingRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async getSettings(principal: StaffTenantContext): Promise<TenantSettingsSnapshot> {
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.settingRepo.getSnapshot(principal.tenantId),
    );
  }

  async updateSettings(
    principal: StaffTenantContext,
    updates: ReadonlyArray<{
      readonly key: string;
      readonly value: Record<string, unknown>;
    }>,
  ): Promise<TenantSettingsSnapshot> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Tenant-wide settings require unrestricted branch access.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    if (updates.length === 0) {
      throw new ValidationDomainError(
        "At least one setting entry must be provided.",
        "EMPTY_SETTINGS_UPDATE",
      );
    }

    const validated = updates.map((item) => validateAndNormalizeSetting(item.key, item.value));

    let currencyCompensationTarget:
      { readonly defaultCurrency: string; readonly currencyScale: number } | undefined;

    try {
      return await this.unitOfWork.runInTenantTransaction(principal, async () => {
        const needsInitialCurrencySnapshot = validated.some((item) =>
          Boolean(item.syncTenantCurrency),
        );
        const initialSnapshot = needsInitialCurrencySnapshot
          ? await this.settingRepo.getSnapshot(principal.tenantId)
          : undefined;

        for (const item of validated) {
          const previous: SettingRecord | null = await this.settingRepo.findByKey(item.key);
          if (item.syncTenantCurrency) {
            const prevCurrency =
              typeof previous?.value["currency"] === "string"
                ? previous.value["currency"]
                : initialSnapshot?.defaultCurrency;
            const prevScale =
              typeof previous?.value["scale"] === "number"
                ? previous.value["scale"]
                : initialSnapshot?.currencyScale;
            const changed =
              prevCurrency !== item.syncTenantCurrency.defaultCurrency ||
              prevScale !== item.syncTenantCurrency.currencyScale;
            if (
              changed &&
              (await this.settingRepo.hasFinancialOrInventoryHistory(principal.tenantId))
            ) {
              throw new ValidationDomainError(
                "Cannot change tenant currency or decimal scale after inventory movements or purchases exist.",
                "CURRENCY_LOCKED",
              );
            }
          }
          const saved = await this.settingRepo.upsertSetting({
            tenantId: principal.tenantId,
            key: item.key,
            value: item.normalizedValue,
            updatedById: principal.actorId,
            syncTenantCurrency: item.syncTenantCurrency,
          });
          if (
            item.syncTenantCurrency &&
            initialSnapshot &&
            currencyCompensationTarget === undefined
          ) {
            currencyCompensationTarget = {
              defaultCurrency: initialSnapshot.defaultCurrency,
              currencyScale: initialSnapshot.currencyScale,
            };
          }

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "SETTING_UPDATED",
            entityType: "SETTING",
            entityId: saved.id,
            oldValues: previous
              ? {
                  key: previous.key,
                  value: redactAuditSettingValue(previous.key, previous.value),
                }
              : null,
            newValues: {
              key: saved.key,
              value: redactAuditSettingValue(saved.key, saved.value),
            },
            requestId: principal.requestId,
          });
        }

        return this.settingRepo.getSnapshot(principal.tenantId);
      });
    } catch (error) {
      if (currencyCompensationTarget) {
        await this.settingRepo.compensatePlatformTenant?.({
          tenantId: principal.tenantId,
          defaultCurrency: currencyCompensationTarget.defaultCurrency,
          currencyScale: currencyCompensationTarget.currencyScale,
        });
      }
      throw error;
    }
  }

  async listNumberSequences(
    principal: StaffTenantContext,
  ): Promise<readonly NumberSequenceRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.settingRepo.listNumberSequences(principal.tenantId, principal.allowedBranchIds),
    );
  }

  async updateNumberSequence(
    principal: StaffTenantContext,
    id: string,
    patch: {
      readonly prefix?: string;
      readonly resetPeriod?: "YEARLY" | "NONE";
      readonly nextValue?: number;
    },
  ): Promise<NumberSequenceRecord> {
    if (
      patch.prefix === undefined &&
      patch.resetPeriod === undefined &&
      patch.nextValue === undefined
    ) {
      throw new ValidationDomainError(
        "At least one sequence property must be provided.",
        "EMPTY_SEQUENCE_UPDATE",
      );
    }

    const normalizedPrefix = patch.prefix?.trim().toUpperCase();
    if (normalizedPrefix !== undefined && !/^[A-Z0-9-]{2,20}$/.test(normalizedPrefix)) {
      throw new ValidationDomainError(
        "Sequence prefix must be 2-20 uppercase alphanumeric or '-' characters.",
        "INVALID_SEQUENCE_PREFIX",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.settingRepo.findNumberSequenceByIdForUpdate(
        principal.tenantId,
        id,
      );
      if (!existing) {
        throw new NotFoundDomainError(`Number sequence "${id}" not found.`, "SEQUENCE_NOT_FOUND");
      }

      if (existing.branchId) {
        assertBranchAccess(principal, existing.branchId);
      } else if (principal.allowedBranchIds) {
        throw new ForbiddenDomainError(
          "Updating tenant-wide number sequences requires unrestricted branch access.",
          "BRANCH_SCOPE_RESTRICTED",
        );
      }

      if (patch.nextValue !== undefined && patch.nextValue < existing.nextValue) {
        throw new ValidationDomainError(
          `nextValue (${patch.nextValue}) cannot be lower than current nextValue (${existing.nextValue}).`,
          "INVALID_SEQUENCE_NEXT_VALUE",
        );
      }

      let nextPeriodKey: string | undefined;
      if (patch.resetPeriod && patch.resetPeriod !== existing.resetPeriod) {
        const candidateKey =
          patch.resetPeriod === "NONE" ? "ALL" : new Date().getUTCFullYear().toString();
        const allForTenant = await this.settingRepo.listNumberSequences(principal.tenantId, null);
        const collision = allForTenant.find(
          (row) =>
            row.id !== existing.id &&
            row.branchId === existing.branchId &&
            row.entityType === existing.entityType &&
            row.currentPeriodKey === candidateKey,
        );
        if (collision) {
          throw new ConflictDomainError(
            `A ${patch.resetPeriod} sequence already exists for ${existing.entityType} (${candidateKey}).`,
            "SEQUENCE_PERIOD_CONFLICT",
          );
        }
        nextPeriodKey = candidateKey;
      }

      const updated = await this.settingRepo.updateNumberSequence({
        tenantId: principal.tenantId,
        id: existing.id,
        prefix: normalizedPrefix,
        resetPeriod: patch.resetPeriod,
        currentPeriodKey: nextPeriodKey,
        nextValue: patch.nextValue,
      });
      if (!updated) {
        throw new NotFoundDomainError(`Number sequence "${id}" not found.`, "SEQUENCE_NOT_FOUND");
      }

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "NUMBER_SEQUENCE_UPDATED",
        entityType: "NUMBER_SEQUENCE",
        entityId: updated.id,
        oldValues: {
          prefix: existing.prefix,
          resetPeriod: existing.resetPeriod,
          currentPeriodKey: existing.currentPeriodKey,
          nextValue: existing.nextValue,
        },
        newValues: {
          prefix: updated.prefix,
          resetPeriod: updated.resetPeriod,
          currentPeriodKey: updated.currentPeriodKey,
          nextValue: updated.nextValue,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }

  async getShopProfile(principal: StaffTenantContext): Promise<ShopProfileRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.settingRepo.getShopProfile(principal.tenantId),
    );
  }

  async updateShopProfile(
    principal: StaffTenantContext,
    input: UpdateShopProfileCommand,
  ): Promise<ShopProfileRecord> {
    if (principal.allowedBranchIds !== null && principal.allowedBranchIds !== undefined) {
      throw new ForbiddenDomainError(
        "Tenant-wide shop profile updates require unrestricted branch access.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    let normalizedName: string | undefined;
    if (input.name !== undefined) {
      normalizedName = normalizeBilingualText(input.name);
      if (normalizedName.length === 0 || normalizedName.length > 160) {
        throw new ValidationDomainError(
          "Shop name must be between 1 and 160 characters.",
          "INVALID_SHOP_NAME",
        );
      }
    }

    let normalizedNameSecondary: string | null | undefined;
    if (input.nameSecondary !== undefined) {
      normalizedNameSecondary = normalizeOptionalBilingualText(input.nameSecondary);
      if (normalizedNameSecondary && normalizedNameSecondary.length > 160) {
        throw new ValidationDomainError(
          "Secondary shop name must be at most 160 characters.",
          "INVALID_SHOP_NAME",
        );
      }
    }

    let normalizedTimezone: string | undefined;
    if (input.timezone !== undefined) {
      normalizedTimezone = input.timezone.trim();
      if (!isValidIanaTimeZone(normalizedTimezone)) {
        throw new ValidationDomainError(
          "timezone must be a valid IANA timezone identifier (e.g. Asia/Yangon).",
          "INVALID_TIMEZONE",
        );
      }
    }

    let normalizedFooterNote: string | undefined;
    if (input.receiptFooterNote !== undefined) {
      normalizedFooterNote = normalizeBilingualText(input.receiptFooterNote);
      if (normalizedFooterNote.length > 500) {
        throw new ValidationDomainError(
          "receiptFooterNote must be at most 500 characters.",
          "INVALID_FOOTER_NOTE",
        );
      }
    }

    const hasTenantUpdates =
      normalizedName !== undefined ||
      normalizedNameSecondary !== undefined ||
      normalizedTimezone !== undefined;
    const hasProfileUpdates = SHOP_PROFILE_KEYS.some((key) => input[key] !== undefined);
    const hasPaymentMethodsUpdates = input.paymentMethods !== undefined;

    let profileCompensationTarget:
      | { readonly name: string; readonly nameSecondary: string | null; readonly timezone: string }
      | undefined;

    try {
      return await this.unitOfWork.runInTenantTransaction(principal, async () => {
        const existing = await this.settingRepo.getShopProfile(principal.tenantId);

        const nextProfileValue = hasProfileUpdates
          ? mergeAndValidateShopProfile(existing, input)
          : undefined;
        const nextPaymentMethods = hasPaymentMethodsUpdates
          ? mergeAndValidatePaymentMethods(
              existing.paymentMethods ?? DEFAULT_PAYMENT_METHODS_CONFIG,
              input.paymentMethods,
            )
          : undefined;

        if (
          !hasTenantUpdates &&
          !hasProfileUpdates &&
          normalizedFooterNote === undefined &&
          nextPaymentMethods === undefined
        ) {
          return existing;
        }

        const updated = await this.settingRepo.updateShopProfile({
          tenantId: principal.tenantId,
          updatedById: principal.actorId,
          ...(hasTenantUpdates
            ? {
                tenantPatch: {
                  ...(normalizedName !== undefined ? { name: normalizedName } : {}),
                  ...(normalizedNameSecondary !== undefined
                    ? { nameSecondary: normalizedNameSecondary }
                    : {}),
                  ...(normalizedTimezone !== undefined ? { timezone: normalizedTimezone } : {}),
                },
              }
            : {}),
          ...(nextProfileValue !== undefined ? { shopProfileValue: nextProfileValue } : {}),
          ...(normalizedFooterNote !== undefined
            ? { receiptFooterNote: normalizedFooterNote }
            : {}),
          ...(nextPaymentMethods !== undefined ? { paymentMethods: nextPaymentMethods } : {}),
        });

        if (hasTenantUpdates) {
          profileCompensationTarget = {
            name: existing.name,
            nameSecondary: existing.nameSecondary,
            timezone: existing.timezone,
          };
        }

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "SHOP_PROFILE_UPDATED",
          entityType: "SETTING",
          entityId: principal.tenantId,
          oldValues: {
            name: existing.name,
            nameSecondary: existing.nameSecondary,
            timezone: existing.timezone,
            tagline: existing.tagline,
            phone: existing.phone,
            email: existing.email,
            address: existing.address,
            taxId: existing.taxId,
            facebookPage: existing.facebookPage,
            kbzPayPhone: existing.kbzPayPhone,
            kbzPayName: existing.kbzPayName,
            wavePayPhone: existing.wavePayPhone,
            wavePayName: existing.wavePayName,
            receiptHeaderNote: existing.receiptHeaderNote,
            receiptFooterNote: existing.receiptFooterNote,
            hasLogo: existing.logoUrl.length > 0,
            ...(nextPaymentMethods !== undefined
              ? { paymentMethods: existing.paymentMethods ?? DEFAULT_PAYMENT_METHODS_CONFIG }
              : {}),
          },
          newValues: {
            name: updated.name,
            nameSecondary: updated.nameSecondary,
            timezone: updated.timezone,
            tagline: updated.tagline,
            phone: updated.phone,
            email: updated.email,
            address: updated.address,
            taxId: updated.taxId,
            facebookPage: updated.facebookPage,
            kbzPayPhone: updated.kbzPayPhone,
            kbzPayName: updated.kbzPayName,
            wavePayPhone: updated.wavePayPhone,
            wavePayName: updated.wavePayName,
            receiptHeaderNote: updated.receiptHeaderNote,
            receiptFooterNote: updated.receiptFooterNote,
            hasLogo: updated.logoUrl.length > 0,
            ...(nextPaymentMethods !== undefined
              ? { paymentMethods: updated.paymentMethods ?? nextPaymentMethods }
              : {}),
          },
          requestId: principal.requestId,
        });

        return updated;
      });
    } catch (error) {
      if (profileCompensationTarget) {
        await this.settingRepo.compensatePlatformTenant?.({
          tenantId: principal.tenantId,
          name: profileCompensationTarget.name,
          nameSecondary: profileCompensationTarget.nameSecondary,
          timezone: profileCompensationTarget.timezone,
        });
      }
      throw error;
    }
  }
}
