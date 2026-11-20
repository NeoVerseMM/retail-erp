import type { LockedPurchaseState } from "./purchase-calculator.js";

export type PurchaseStatusValue = "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
export type SupplierPaymentMethodValue = "CASH" | "BANK_TRANSFER" | "CARD" | "OTHER";

export interface PurchaseItemDetailRecord {
  readonly id: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly unitAllowsDecimal: boolean;
  readonly orderedQuantity: string;
  readonly receivedQuantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitCost: string;
  readonly taxAmount: string;
  readonly lineTotal: string;
}

export interface PurchasePaymentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly purchaseId: string;
  readonly supplierId: string;
  readonly paymentMethod: SupplierPaymentMethodValue;
  readonly amount: string;
  readonly paidAt: Date;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly idempotencyKey: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
}

export interface PurchaseSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly purchaseNumber: string;
  readonly status: PurchaseStatusValue;
  readonly purchasedAt: Date;
  readonly dueAt: Date | null;
  readonly receivedAt: Date | null;
  readonly receivedById: string | null;
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PurchaseDetailRecord extends PurchaseSummaryRecord {
  readonly items: readonly PurchaseItemDetailRecord[];
  readonly payments: readonly PurchasePaymentRecord[];
}

export interface ListPurchasesFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly supplierId?: string;
  readonly status?: PurchaseStatusValue;
  readonly search?: string;
}

export interface ResolvedPurchaseDraftContext {
  readonly supplierPaymentTermsDays: number;
  readonly lines: ReadonlyArray<{
    readonly productId: string;
    readonly unitId: string;
    readonly unitAllowsDecimal: boolean;
    readonly conversionFactor: string;
  }>;
}

export interface PurchaseRepositoryPort {
  list(filter: ListPurchasesFilter): Promise<{
    readonly items: readonly PurchaseSummaryRecord[];
    readonly totalItems: number;
  }>;
  findBranchIdById(id: string): Promise<string | null>;
  findDetailById(id: string): Promise<PurchaseDetailRecord | null>;
  resolveDraftReferences(input: {
    readonly branchId: string;
    readonly supplierId: string;
    readonly lines: ReadonlyArray<{
      readonly productId: string;
      readonly unitId?: string;
    }>;
  }): Promise<ResolvedPurchaseDraftContext>;
  createDraft(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly purchaseNumber: string;
    readonly purchasedAt: Date;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountAmount: string;
    readonly taxTotal: string;
    readonly totalAmount: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly unitId: string;
      readonly orderedQuantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly unitCost: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseDetailRecord>;
  lockPurchaseForMutation(
    tenantId: string,
    purchaseId: string,
  ): Promise<
    (LockedPurchaseState & { readonly branchId: string; readonly supplierId: string }) | null
  >;
  applyReceiveUpdate(input: {
    readonly purchaseId: string;
    readonly nextStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
    readonly receivedAt: Date;
    readonly receivedById: string;
    readonly itemUpdates: ReadonlyArray<{
      readonly purchaseItemId: string;
      readonly nextReceivedQuantity: string;
    }>;
  }): Promise<PurchaseDetailRecord>;
  markCancelled(purchaseId: string): Promise<PurchaseDetailRecord>;
  createPaymentAndUpdateBalance(input: {
    readonly paymentId: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPaidAmount: string;
    readonly nextOutstandingAmount: string;
  }): Promise<PurchaseDetailRecord>;
}

export const PURCHASE_REPOSITORY_PORT = Symbol("PURCHASE_REPOSITORY_PORT");
