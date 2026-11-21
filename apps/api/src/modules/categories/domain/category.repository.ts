export interface CategoryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly parentId: string | null;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CategoryRepositoryPort {
  listAll(filter: {
    readonly includeArchived: boolean;
    readonly search?: string;
  }): Promise<readonly CategoryRecord[]>;
  findById(id: string): Promise<CategoryRecord | null>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly parentId: string | null;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly isActive: boolean;
  }): Promise<CategoryRecord>;
  update(
    id: string,
    patch: {
      readonly parentId?: string | null;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<CategoryRecord>;
}

export const CATEGORY_REPOSITORY_PORT = Symbol("CATEGORY_REPOSITORY_PORT");
