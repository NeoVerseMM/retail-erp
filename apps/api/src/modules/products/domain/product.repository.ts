export interface ProductConversionRecord {
  readonly id: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly unitName: string;
  readonly allowsDecimal: boolean;
  readonly factorToBase: string;
  readonly defaultUnitPrice: string | null;
  readonly isDefaultSaleUnit: boolean;
  readonly isDefaultPurchaseUnit: boolean;
}

export interface ProductBranchBalanceRecord {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly quantityOnHand: string;
  readonly reservedQuantity: string;
  readonly updatedAt: Date;
}

export interface ProductAttachmentSummaryRecord {
  readonly id: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly byteSize: number;
}

export interface ProductSupplierLinkRecord {
  readonly id: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly supplierNameSecondary: string | null;
  readonly supplierIsActive: boolean;
  readonly productId: string;
  readonly supplierProductCode: string | null;
  readonly lastPurchasePrice: string | null;
  readonly isPreferred: boolean;
  readonly leadTimeDays: number | null;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ProductSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly sku: string;
  readonly barcode: string | null;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly categoryId: string | null;
  readonly categoryName: string | null;
  readonly brandId: string | null;
  readonly brandName: string | null;
  readonly baseUnitId: string;
  readonly baseUnitCode: string;
  readonly baseUnitName: string;
  readonly baseUnitAllowsDecimal: boolean;
  readonly attachmentId: string | null;
  readonly attachment: ProductAttachmentSummaryRecord | null;
  readonly defaultSellingPrice: string;
  readonly averageCost: string;
  readonly taxRate: string;
  readonly isTaxExempt: boolean;
  readonly reorderLevel: string;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly unitConversions?: readonly ProductConversionRecord[];
}

export interface ProductDetailRecord extends ProductSummaryRecord {
  readonly unitConversions: readonly ProductConversionRecord[];
  readonly branchBalances: readonly ProductBranchBalanceRecord[];
}

export interface ProductLookupItemRecord extends ProductSummaryRecord {
  readonly unitConversions: readonly ProductConversionRecord[];
  readonly branchQuantityOnHand: string | null;
}

export interface ProductLookupResult {
  readonly matchType: "EXACT" | "SEARCH";
  readonly matches: readonly ProductLookupItemRecord[];
}

export interface ListProductsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly search?: string;
  readonly categoryId?: string;
  readonly brandId?: string;
  readonly includeArchived: boolean;
  readonly updatedSince?: Date;
}

export interface UnitConversionInput {
  readonly id: string;
  readonly unitId: string;
  readonly factorToBase: string;
  readonly defaultUnitPrice: string | null;
  readonly isDefaultSaleUnit: boolean;
  readonly isDefaultPurchaseUnit: boolean;
}

export interface ProductRepositoryPort {
  list(filter: ListProductsFilter): Promise<{
    readonly items: readonly ProductSummaryRecord[];
    readonly totalItems: number;
  }>;
  lookupByCode(input: {
    readonly code: string;
    readonly branchId?: string;
    readonly limit?: number;
  }): Promise<ProductLookupResult>;
  findDetailById(
    id: string,
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord | null>;
  assertReferencesValid(input: {
    readonly categoryId?: string | null;
    readonly brandId?: string | null;
    readonly baseUnitId?: string;
    readonly conversionUnitIds?: readonly string[];
  }): Promise<void>;
  hasStockOrPurchaseHistory(productId: string): Promise<boolean>;
  create(
    input: {
      readonly id: string;
      readonly tenantId: string;
      readonly sku: string;
      readonly barcode: string | null;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly categoryId: string | null;
      readonly brandId: string | null;
      readonly baseUnitId: string;
      readonly attachmentId?: string | null;
      readonly defaultSellingPrice: string;
      readonly taxRate: string;
      readonly isTaxExempt: boolean;
      readonly reorderLevel: string;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord>;
  update(
    id: string,
    patch: {
      readonly sku?: string;
      readonly barcode?: string | null;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly categoryId?: string | null;
      readonly brandId?: string | null;
      readonly baseUnitId?: string;
      readonly attachmentId?: string | null;
      readonly defaultSellingPrice?: string;
      readonly taxRate?: string;
      readonly isTaxExempt?: boolean;
      readonly reorderLevel?: string;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord>;
  replaceUnitConversions(
    tenantId: string,
    productId: string,
    conversions: readonly UnitConversionInput[],
  ): Promise<readonly ProductConversionRecord[]>;
  listProductSuppliers(productId: string): Promise<readonly ProductSupplierLinkRecord[]>;
  findDetailBySku(tenantId: string, sku: string): Promise<ProductDetailRecord | null>;
  findImportReferenceMaps(tenantId: string): Promise<{
    readonly unitByCode: ReadonlyMap<
      string,
      { readonly id: string; readonly code: string; readonly allowsDecimal: boolean }
    >;
    readonly categoryByName: ReadonlyMap<string, string>;
    readonly brandByName: ReadonlyMap<string, string>;
  }>;
  findImportProductsBySkus?(
    tenantId: string,
    skus: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      {
        readonly id: string;
        readonly sku: string;
        readonly name: string;
        readonly nameSecondary: string | null;
        readonly isActive: boolean;
        readonly archivedAt: Date | null;
        readonly baseUnitCode: string;
        readonly baseUnitAllowsDecimal: boolean;
      }
    >
  >;
}

export const PRODUCT_REPOSITORY_PORT = Symbol("PRODUCT_REPOSITORY_PORT");
