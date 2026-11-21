import { Inject, Injectable } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { roundMoney, toDecimal } from "@retail-erp/shared-utils";
import {
  PLATFORM_UNIT_OF_WORK_PORT,
  type PlatformUnitOfWorkPort,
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
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { type AuthSessionResult, AuthService } from "../../auth/application/auth.service.js";
import type { DemoWorkspaceResetPreset } from "./duwun-star-workspace-seed.js";
import {
  type NumberSequenceRecord,
  SETTING_REPOSITORY_PORT,
  type SettingRecord,
  type SettingRepositoryPort,
  type TenantSettingsSnapshot,
} from "../domain/setting.repository.js";

export const ALLOWED_SETTING_KEYS = [
  "finance.currency",
  "inventory.allow_negative_stock",
  "tax.default_rate_percent",
  "receipt.footer_note",
  "pos.require_manager_pin_for_override",
  "invoices.void_window_hours",
] as const;

export type AllowedSettingKey = (typeof ALLOWED_SETTING_KEYS)[number];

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
      if (typeof text !== "string" || text.length > 500) {
        throw new ValidationDomainError(
          "receipt.footer_note.text must be a string up to 500 characters.",
          "INVALID_SETTING_VALUE",
        );
      }
      return {
        key: "receipt.footer_note",
        normalizedValue: { text: text.trim() },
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
  }
}

@Injectable()
export class SettingsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PLATFORM_UNIT_OF_WORK_PORT)
    private readonly platformUnitOfWork: PlatformUnitOfWorkPort,
    @Inject(SETTING_REPOSITORY_PORT) private readonly settingRepo: SettingRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
    private readonly passwordHasher: PasswordHasherService,
    private readonly authService: AuthService,
    private readonly configService: ConfigService,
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

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      for (const item of validated) {
        const previous: SettingRecord | null = await this.settingRepo.findByKey(item.key);
        if (item.syncTenantCurrency) {
          const prevCurrency =
            typeof previous?.value["currency"] === "string"
              ? previous.value["currency"]
              : undefined;
          const prevScale =
            typeof previous?.value["scale"] === "number" ? previous.value["scale"] : undefined;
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

        await this.auditLogsFacade.recordInCurrentTx({
          tenantId: principal.tenantId,
          actorId: principal.actorId,
          actorType: "STAFF",
          action: "SETTING_UPDATED",
          entityType: "SETTING",
          entityId: saved.id,
          oldValues: previous ? { key: previous.key, value: previous.value } : null,
          newValues: { key: saved.key, value: saved.value },
          requestId: principal.requestId,
        });
      }

      return this.settingRepo.getSnapshot(principal.tenantId);
    });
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

  async resetDemoWorkspace(
    principal: StaffTenantContext,
    input: {
      readonly preset: DemoWorkspaceResetPreset;
      readonly confirmationText: string;
    },
  ): Promise<AuthSessionResult> {
    const isProd = this.configService.get<string>("NODE_ENV") === "production";
    const configuredPasscode = this.configService.get<string>("SEED_CUSTOMER_PASSCODE")?.trim();
    const seedCustomerPasscode = isProd
      ? configuredPasscode || undefined
      : configuredPasscode || "246810";
    const customerPasscodeHash =
      input.preset === "FULL_DEMO_DATA" && seedCustomerPasscode
        ? await this.passwordHasher.hashSecret(seedCustomerPasscode)
        : undefined;

    const rotated = await this.platformUnitOfWork.runInPlatformTransaction(() =>
      this.settingRepo.rotateWorkspaceInPlatform({
        oldTenantId: principal.tenantId,
        callerMembershipId: principal.membershipId,
        actorId: principal.actorId,
        preset: input.preset,
        confirmationText: input.confirmationText,
        requestId: principal.requestId,
      }),
    );

    const priorAssignments = await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: rotated.oldTenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      () => this.settingRepo.revokeCustomerTokensAndCaptureAssignments(rotated.oldTenantId),
    );

    await this.unitOfWork.runInTenantTransaction(
      {
        actorType: "SYSTEM",
        tenantId: rotated.newTenantId,
        actorId: principal.actorId,
        requestId: principal.requestId,
      },
      () =>
        this.settingRepo.seedRotatedWorkspace({
          oldTenantId: rotated.oldTenantId,
          newTenantId: rotated.newTenantId,
          defaultCurrency: rotated.defaultCurrency,
          currencyScale: rotated.currencyScale,
          ownerActorId: principal.actorId,
          preset: input.preset,
          clonedMemberships: rotated.clonedMemberships,
          priorAssignments,
          customerPasscodeHash,
          requestId: principal.requestId,
        }),
    );

    return this.authService.switchStaffTenant({
      userId: principal.actorId,
      tenantId: rotated.newTenantId,
    });
  }
}
