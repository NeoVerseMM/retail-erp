import type {
  ConfigurablePaymentMethodCode,
  PaymentMethodConfigItem,
} from "./payment-methods-config.js";
import type { ShopProfileFields } from "./shop-profile.js";
import type {
  BillingCycleValue,
  SubscriptionWarningLevel,
} from "../../platform/domain/subscription-lifecycle.js";

export const DEFAULT_QUANTITY_DISPLAY_SCALE = 2;

export interface ShopSubscriptionNoticeRecord {
  readonly status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
  readonly planName: string;
  readonly billingCycle: BillingCycleValue;
  readonly endsAt: Date | null;
  readonly daysUntilExpiry: number | null;
  readonly graceDaysRemaining: number | null;
  readonly warningLevel: SubscriptionWarningLevel;
  readonly openInvoicesCount: number;
}

export interface ShopProfileRecord extends ShopProfileFields {
  readonly tenantId: string;
  readonly slug: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly workspaceMode: "LIVE" | "UAT" | "DEMO";
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly timezone: string;
  readonly receiptFooterNote: string;
  readonly paymentMethods: readonly PaymentMethodConfigItem[];
  readonly subscriptionNotice?: ShopSubscriptionNoticeRecord | null;
}

export interface UpdatePaymentMethodPatchItem {
  readonly method: ConfigurablePaymentMethodCode;
  readonly enabled?: boolean;
  readonly label?: string;
}

export interface UpdateShopProfileCommand {
  readonly name?: string;
  readonly nameSecondary?: string | null;
  readonly timezone?: string;
  readonly tagline?: string;
  readonly phone?: string;
  readonly email?: string;
  readonly address?: string;
  readonly taxId?: string;
  readonly facebookPage?: string;
  readonly kbzPayPhone?: string;
  readonly kbzPayName?: string;
  readonly wavePayPhone?: string;
  readonly wavePayName?: string;
  readonly receiptHeaderNote?: string;
  readonly receiptFooterNote?: string;
  readonly logoUrl?: string;
  readonly paymentMethods?: readonly UpdatePaymentMethodPatchItem[];
}

export interface SettingRecord {
  readonly id: string;
  readonly key: string;
  readonly value: Record<string, unknown>;
  readonly updatedById: string | null;
  readonly updatedAt: Date;
}

export interface TenantSettingsSnapshot {
  readonly tenantId: string;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly timezone: string;
  readonly settings: readonly SettingRecord[];
}

export interface NumberSequenceRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string | null;
  readonly entityType: string;
  readonly prefix: string;
  readonly nextValue: number;
  readonly resetPeriod: "YEARLY" | "NONE";
  readonly currentPeriodKey: string;
  readonly updatedAt: Date;
}

export interface SettingRepositoryPort {
  getSnapshot(tenantId: string): Promise<TenantSettingsSnapshot>;
  findByKey(key: string): Promise<SettingRecord | null>;
  hasFinancialOrInventoryHistory(tenantId: string): Promise<boolean>;
  upsertSetting(input: {
    readonly tenantId: string;
    readonly key: string;
    readonly value: Record<string, unknown>;
    readonly updatedById: string;
    readonly syncTenantCurrency?: {
      readonly defaultCurrency: string;
      readonly currencyScale: number;
    };
  }): Promise<SettingRecord>;

  listNumberSequences(
    tenantId: string,
    allowedBranchIds?: readonly string[] | null,
  ): Promise<readonly NumberSequenceRecord[]>;

  findNumberSequenceByIdForUpdate(
    tenantId: string,
    id: string,
  ): Promise<NumberSequenceRecord | null>;

  updateNumberSequence(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly prefix?: string;
    readonly resetPeriod?: "YEARLY" | "NONE";
    readonly currentPeriodKey?: string;
    readonly nextValue?: number;
  }): Promise<NumberSequenceRecord | null>;

  getShopProfile(tenantId: string): Promise<ShopProfileRecord>;

  updateShopProfile(input: {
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
  }): Promise<ShopProfileRecord>;

  compensatePlatformTenant?(input: {
    readonly tenantId: string;
    readonly name?: string;
    readonly nameSecondary?: string | null;
    readonly timezone?: string;
    readonly defaultCurrency?: string;
    readonly currencyScale?: number;
  }): Promise<void>;
}

export const SETTING_REPOSITORY_PORT = Symbol("SETTING_REPOSITORY_PORT");
