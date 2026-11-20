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
}

export const SETTING_REPOSITORY_PORT = Symbol("SETTING_REPOSITORY_PORT");
