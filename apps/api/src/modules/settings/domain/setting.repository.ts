import type {
  ClonedMembershipInfo,
  DemoWorkspaceResetPreset,
  PriorRoleAssignmentInfo,
} from "../application/duwun-star-workspace-seed.js";
import type { ShopProfileFields } from "./shop-profile.js";

export const DEFAULT_QUANTITY_DISPLAY_SCALE = 2;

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
}

export interface RotatedWorkspacePlatformResult {
  readonly oldTenantId: string;
  readonly newTenantId: string;
  readonly newSlug: string;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly clonedMemberships: readonly ClonedMembershipInfo[];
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

  findNumberSequenceById(tenantId: string, id: string): Promise<NumberSequenceRecord | null>;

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

  rotateWorkspaceInPlatform(input: {
    readonly oldTenantId: string;
    readonly callerMembershipId: string;
    readonly actorId: string;
    readonly preset: DemoWorkspaceResetPreset;
    readonly confirmationText: string;
    readonly requestId: string;
  }): Promise<RotatedWorkspacePlatformResult>;

  revokeCustomerTokensAndCaptureAssignments(
    oldTenantId: string,
  ): Promise<readonly PriorRoleAssignmentInfo[]>;

  seedRotatedWorkspace(input: {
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
  }): Promise<void>;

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
  }): Promise<ShopProfileRecord>;
}

export const SETTING_REPOSITORY_PORT = Symbol("SETTING_REPOSITORY_PORT");
