export interface BrandRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface BrandRepositoryPort {
  listAll(filter: {
    readonly includeArchived: boolean;
    readonly search?: string;
  }): Promise<readonly BrandRecord[]>;
  findById(id: string): Promise<BrandRecord | null>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly isActive: boolean;
  }): Promise<BrandRecord>;
  update(
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<BrandRecord>;
}

export const BRAND_REPOSITORY_PORT = Symbol("BRAND_REPOSITORY_PORT");
