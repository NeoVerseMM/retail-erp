export interface BranchRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly address: string | null;
  readonly phone: string | null;
  readonly isDefault: boolean;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BranchLinkedUsageSummary {
  readonly roleAssignments: number;
  readonly numberSequences: number;
  readonly inventoryBalances: number;
  readonly inventoryMovements: number;
  readonly stockAdjustments: number;
  readonly purchases: number;
  readonly sales: number;
  readonly invoices: number;
  readonly discountOverrideApprovals: number;
  readonly payments: number;
  readonly salesReturns: number;
  readonly expenses: number;
}

export interface BranchRepositoryPort {
  listPaginated(filter: {
    readonly allowedBranchIds?: readonly string[];
    readonly isActive?: boolean;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<{
    readonly items: readonly BranchRecord[];
    readonly totalItems: number;
  }>;
  findById(id: string): Promise<BranchRecord | null>;
  getSubscriptionMaxBranches(tenantId: string): Promise<number | null>;
  countActiveBranches(tenantId: string): Promise<number>;
  clearDefaultBranch(excludeId?: string): Promise<void>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly address?: string | null;
    readonly phone?: string | null;
    readonly isDefault: boolean;
    readonly isActive: boolean;
  }): Promise<BranchRecord>;
  update(
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly address?: string | null;
      readonly phone?: string | null;
      readonly isDefault?: boolean;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<BranchRecord>;
  countLinkedUsage(id: string): Promise<BranchLinkedUsageSummary>;
  deleteById(id: string): Promise<void>;
}

export const BRANCH_REPOSITORY_PORT = Symbol("BRANCH_REPOSITORY_PORT");
