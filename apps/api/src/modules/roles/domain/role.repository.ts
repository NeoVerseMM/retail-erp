export interface RoleRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly description: string | null;
  readonly maxDiscountPercent: string;
  readonly isSystem: boolean;
  readonly permissionCodes: readonly string[];
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface RoleCallerAuthorityRecord {
  readonly isOwner: boolean;
  readonly permissionCodes: readonly string[];
  readonly maxDiscountPercent: string;
}

export interface RoleRepositoryPort {
  listAll(): Promise<readonly RoleRecord[]>;
  findById(id: string): Promise<RoleRecord | null>;
  findPermissionIdsByCodes(codes: readonly string[]): Promise<ReadonlyMap<string, string>>;
  getCallerAuthority(
    tenantId: string,
    membershipId: string,
  ): Promise<RoleCallerAuthorityRecord | null>;
  countMemberAssignments(tenantId: string, roleId: string): Promise<number>;
  hasPendingInvitationForRole(tenantId: string, roleId: string): Promise<boolean>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly description?: string | null;
    readonly maxDiscountPercent: string;
    readonly permissionIds: readonly string[];
  }): Promise<RoleRecord>;
  update(
    id: string,
    tenantId: string,
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly maxDiscountPercent?: string;
      readonly permissionIds?: readonly string[];
    },
  ): Promise<RoleRecord>;
  delete(id: string, tenantId: string): Promise<void>;
}

export const ROLE_REPOSITORY_PORT = Symbol("ROLE_REPOSITORY_PORT");
