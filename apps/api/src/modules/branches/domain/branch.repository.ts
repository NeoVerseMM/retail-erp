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
    },
  ): Promise<BranchRecord>;
}

export const BRANCH_REPOSITORY_PORT = Symbol("BRANCH_REPOSITORY_PORT");
