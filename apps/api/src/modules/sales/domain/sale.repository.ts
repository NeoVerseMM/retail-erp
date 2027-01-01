import type { DiscountTypeValue } from "./sales-calculator.js";

export type SaleChannelValue = "POS" | "BACKOFFICE";
export type SaleStatusValue = "DRAFT" | "COMPLETED" | "VOIDED";
export type SaleReconciliationStatusValue = "NONE" | "OVERSOLD_OFFLINE" | "RESOLVED";
export type OfflineSyncConflictStatusValue = "OPEN" | "RESOLVED";

export interface SaleItemRecord {
  readonly id: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly catalogUnitPrice: string;
  readonly actualUnitPrice: string;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly discountAmount: string;
  readonly lineTotal: string;
}

export interface SaleRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly saleNumber: string;
  readonly channel: SaleChannelValue;
  readonly status: SaleStatusValue;
  readonly soldAt: Date;
  readonly cashierId: string;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly discountReason: string | null;
  readonly notes: string | null;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  readonly offlineReceiptNumber?: string | null;
  readonly offlineSoldAt?: Date | null;
  readonly isLateOfflineSync?: boolean;
  readonly reconciliationStatus?: SaleReconciliationStatusValue;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly items: readonly SaleItemRecord[];
}

export interface OfflineSyncConflictRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly saleId: string;
  readonly saleNumber: string;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly baseUnitCode: string;
  readonly offlineReceiptNumber: string;
  readonly conflictType: string;
  readonly status: OfflineSyncConflictStatusValue;
  readonly requestedBaseQty: string;
  readonly availableBeforeBaseQty: string;
  readonly balanceAfterBaseQty: string;
  readonly shortfallBaseQty: string;
  readonly resolvedAt: Date | null;
  readonly resolvedById: string | null;
  readonly resolutionNote: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CreateOfflineSyncConflictInput {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly saleId: string;
  readonly invoiceId: string | null;
  readonly productId: string;
  readonly offlineReceiptNumber: string;
  readonly conflictType: string;
  readonly requestedBaseQty: string;
  readonly availableBeforeBaseQty: string;
  readonly balanceAfterBaseQty: string;
  readonly shortfallBaseQty: string;
}

export interface CompletedSaleByIdempotencyKeyRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly saleNumber: string;
  readonly cashierId: string;
  readonly status: SaleStatusValue;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly invoiceId: string | null;
  readonly invoiceNumber: string | null;
  readonly isLateOfflineSync: boolean;
  readonly reconciliationStatus: SaleReconciliationStatusValue;
  readonly items: ReadonlyArray<{
    readonly productId: string;
    readonly unitId: string;
    readonly quantity: string;
    readonly actualUnitPrice: string;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
  }>;
  readonly oversoldItems: ReadonlyArray<{
    readonly productId: string;
    readonly requestedBaseQty: string;
    readonly availableBeforeBaseQty: string;
    readonly balanceAfterBaseQty: string;
    readonly shortfallBaseQty: string;
  }>;
}

export interface ListOfflineSyncConflictsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly status?: OfflineSyncConflictStatusValue;
  readonly saleId?: string;
  readonly productId?: string;
}

export interface ListSalesFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly customerId?: string;
  readonly status?: SaleStatusValue;
  readonly search?: string;
}

export interface LockedSaleForMutation {
  readonly id: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly channel: SaleChannelValue;
  readonly status: SaleStatusValue;
  readonly discountType: DiscountTypeValue | null;
  readonly discountValue: string | null;
  readonly discountReason: string | null;
  readonly notes: string | null;
  readonly items: ReadonlyArray<{
    readonly productId: string;
    readonly unitId: string;
    readonly quantity: string;
    readonly actualUnitPrice: string;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
  }>;
}

export interface SaleRepositoryPort {
  list(filter: ListSalesFilter): Promise<{
    readonly items: readonly SaleRecord[];
    readonly totalItems: number;
  }>;
  findById(id: string): Promise<SaleRecord | null>;
  findCompletedByIdempotencyKey?(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<CompletedSaleByIdempotencyKeyRecord | null>;
  findBranchIdById(saleId: string): Promise<string | null>;
  createSale(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly saleNumber: string;
    readonly channel: SaleChannelValue;
    readonly status: SaleStatusValue;
    readonly soldAt: Date;
    readonly cashierId: string;
    readonly cashierSessionId?: string | null;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
    readonly discountReason: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly offlineReceiptNumber?: string | null;
    readonly offlineSoldAt?: Date | null;
    readonly isLateOfflineSync?: boolean;
    readonly reconciliationStatus?: SaleReconciliationStatusValue;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType: DiscountTypeValue | null;
      readonly discountValue: string | null;
      readonly discountAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<SaleRecord>;
  lockSaleForUpdate(tenantId: string, saleId: string): Promise<LockedSaleForMutation | null>;
  replaceAndOptionallyCompleteSale(input: {
    readonly tenantId: string;
    readonly saleId: string;
    readonly customerId: string;
    readonly channel?: SaleChannelValue;
    readonly status: SaleStatusValue;
    readonly soldAt?: Date;
    readonly cashierSessionId?: string | null;
    readonly discountType: DiscountTypeValue | null;
    readonly discountValue: string | null;
    readonly discountReason: string | null;
    readonly notes: string | null;
    readonly idempotencyKey?: string | null;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType: DiscountTypeValue | null;
      readonly discountValue: string | null;
      readonly discountAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<SaleRecord>;
  markDraftSaleVoided(saleId: string): Promise<SaleRecord>;
  updateSaleReconciliationStatus(
    saleId: string,
    reconciliationStatus: SaleReconciliationStatusValue,
  ): Promise<void>;
  createOfflineSyncConflicts(inputs: readonly CreateOfflineSyncConflictInput[]): Promise<void>;
  listOfflineSyncConflicts(filter: ListOfflineSyncConflictsFilter): Promise<{
    readonly items: readonly OfflineSyncConflictRecord[];
    readonly totalItems: number;
  }>;
  lockOfflineSyncConflictForUpdate(
    tenantId: string,
    conflictId: string,
  ): Promise<OfflineSyncConflictRecord | null>;
  resolveOfflineSyncConflict(input: {
    readonly id: string;
    readonly resolvedById: string;
    readonly resolvedAt: Date;
    readonly resolutionNote: string;
  }): Promise<OfflineSyncConflictRecord>;
  countOpenOfflineSyncConflictsForSale(tenantId: string, saleId: string): Promise<number>;
}

export const SALE_REPOSITORY_PORT = Symbol("SALE_REPOSITORY_PORT");
