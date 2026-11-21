import type {
  ClonedMembershipInfo,
  DemoWorkspaceResetPreset,
  PriorRoleAssignmentInfo,
} from "../application/duwun-star-workspace-seed.js";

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
}

export const SETTING_REPOSITORY_PORT = Symbol("SETTING_REPOSITORY_PORT");
