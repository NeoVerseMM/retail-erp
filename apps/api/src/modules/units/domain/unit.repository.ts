export interface UnitRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly allowsDecimal: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface UnitRepositoryPort {
  listAll(): Promise<readonly UnitRecord[]>;
  findById(id: string): Promise<UnitRecord | null>;
  hasFractionalInventoryOnBaseUnit(unitId: string): Promise<boolean>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly allowsDecimal: boolean;
  }): Promise<UnitRecord>;
  update(
    id: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly allowsDecimal?: boolean;
    },
  ): Promise<UnitRecord>;
}

export const UNIT_REPOSITORY_PORT = Symbol("UNIT_REPOSITORY_PORT");
