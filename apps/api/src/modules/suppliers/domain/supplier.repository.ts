import type { SupplierStatementSourceData } from "./supplier-statement.calculator.js";

export interface SupplierRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly address: string | null;
  readonly paymentTermsDays: number;
  readonly outstandingApBalance: string;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface SupplierProductRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly productNameSecondary: string | null;
  readonly baseUnitCode: string;
  readonly supplierProductCode: string | null;
  readonly lastPurchasePrice: string | null;
  readonly isPreferred: boolean;
  readonly leadTimeDays: number | null;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ListSuppliersFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly search?: string;
  readonly includeArchived: boolean;
  readonly allowedBranchIds?: readonly string[];
}

export interface SupplierRepositoryPort {
  list(filter: ListSuppliersFilter): Promise<{
    readonly items: readonly SupplierRecord[];
    readonly totalItems: number;
  }>;
  findById(id: string, allowedBranchIds?: readonly string[]): Promise<SupplierRecord | null>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly address: string | null;
    readonly paymentTermsDays: number;
  }): Promise<SupplierRecord>;
  update(
    id: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly paymentTermsDays?: number;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<SupplierRecord>;
  listSupplierProducts(supplierId: string): Promise<readonly SupplierProductRecord[]>;
  findSupplierProduct(supplierId: string, productId: string): Promise<SupplierProductRecord | null>;
  upsertSupplierProduct(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly supplierId: string;
    readonly productId: string;
    readonly supplierProductCode: string | null;
    readonly lastPurchasePrice: string | null;
    readonly isPreferred: boolean;
    readonly leadTimeDays: number | null;
    readonly isActive: boolean;
  }): Promise<SupplierProductRecord>;
  updateSupplierProduct(
    supplierId: string,
    productId: string,
    patch: {
      readonly supplierProductCode?: string | null;
      readonly lastPurchasePrice?: string | null;
      readonly isPreferred?: boolean;
      readonly leadTimeDays?: number | null;
      readonly isActive?: boolean;
    },
  ): Promise<SupplierProductRecord>;
  deleteSupplierProduct(supplierId: string, productId: string): Promise<void>;
  getStatementData(input: {
    readonly tenantId: string;
    readonly supplierId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly from?: Date | null;
    readonly to?: Date | null;
  }): Promise<SupplierStatementSourceData | null>;
}

export const SUPPLIER_REPOSITORY_PORT = Symbol("SUPPLIER_REPOSITORY_PORT");
