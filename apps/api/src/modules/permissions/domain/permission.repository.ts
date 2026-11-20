export interface PermissionCatalogItem {
  readonly id: string;
  readonly code: string;
  readonly module: string;
  readonly description: string;
  readonly createdAt: Date;
}

export interface PermissionRepositoryPort {
  listAll(): Promise<readonly PermissionCatalogItem[]>;
}

export const PERMISSION_REPOSITORY_PORT = Symbol("PERMISSION_REPOSITORY_PORT");
