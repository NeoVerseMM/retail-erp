import type { LockedPurchaseState, LockedSupplierInvoiceState } from "./purchase-calculator.js";
import type { ReorderCandidateInput } from "./reorder-planner.js";
import type {
  LockedSupplierInvoiceForPayment,
  PlannedPurchaseBalanceUpdate,
  PlannedSupplierInvoiceUpdate,
} from "./supplier-payment-planner.js";

export type PurchaseStatusValue = "DRAFT" | "PARTIALLY_RECEIVED" | "RECEIVED" | "CANCELLED";
export type SupplierPaymentMethodValue =
  "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "CARD" | "OTHER";
export type SupplierInvoiceStatusValue = "OPEN" | "PARTIALLY_PAID" | "PAID" | "VOIDED";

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
  readonly returnedQuantity: string;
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
  readonly supplierInvoiceId: string | null;
  readonly supplierPaymentId: string | null;
  readonly paymentMethod: SupplierPaymentMethodValue;
  readonly cashierSessionId: string | null;
  readonly amount: string;
  readonly paidAt: Date;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly idempotencyKey: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
}

export interface SupplierPaymentAllocationRecord {
  readonly id: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly supplierInvoiceId: string | null;
  readonly supplierInvoiceNumber: string | null;
  readonly supplierReferenceNo: string | null;
  readonly amount: string;
}

export interface SupplierPaymentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly paymentNumber: string;
  readonly paymentMethod: SupplierPaymentMethodValue;
  readonly cashierSessionId: string | null;
  readonly totalAmount: string;
  readonly paidAt: Date;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly allocations: readonly SupplierPaymentAllocationRecord[];
}

export interface ListSupplierPaymentsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly supplierId?: string;
  readonly paymentMethod?: SupplierPaymentMethodValue;
  readonly search?: string;
}

export interface GoodsReceiptItemRecord {
  readonly id: string;
  readonly purchaseItemId: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly receivedQuantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitCost: string;
  readonly baseUnitCost: string;
  readonly lineTotal: string;
}

export interface GoodsReceiptRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly receiptNumber: string;
  readonly receivedAt: Date;
  readonly receivedById: string;
  readonly notes: string | null;
  readonly createdAt: Date;
  readonly items: readonly GoodsReceiptItemRecord[];
}

export interface SupplierInvoiceRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly supplierId: string;
  readonly supplierCode: string;
  readonly supplierName: string;
  readonly purchaseId: string;
  readonly purchaseNumber: string;
  readonly goodsReceiptId: string | null;
  readonly invoiceNumber: string;
  readonly supplierReferenceNo: string | null;
  readonly status: SupplierInvoiceStatusValue;
  readonly invoiceDate: Date;
  readonly creditTermDays: number | null;
  readonly dueDate: Date | null;
  readonly subtotal: string;
  readonly discountAmount: string;
  readonly taxTotal: string;
  readonly totalAmount: string;
  readonly paidAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PurchaseReturnItemRecord {
  readonly id: string;
  readonly purchaseItemId: string;
  readonly productId: string;
  readonly sku: string;
  readonly productName: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitCost: string;
  readonly baseUnitCost: string;
  readonly taxRefundAmount: string;
  readonly lineTotal: string;
}

export interface PurchaseReturnRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly purchaseId: string;
  readonly supplierId: string;
  readonly supplierInvoiceId: string | null;
  readonly returnNumber: string;
  readonly reason: string;
  readonly returnedAt: Date;
  readonly totalReturnAmount: string;
  readonly apCreditApplied: string;
  readonly refundDueAmount: string;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly items: readonly PurchaseReturnItemRecord[];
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
  readonly returnedAmount: string;
  readonly creditedAmount: string;
  readonly outstandingAmount: string;
  readonly notes: string | null;
  readonly approvedById: string | null;
  readonly approvedAt: Date | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PurchaseDetailRecord extends PurchaseSummaryRecord {
  readonly items: readonly PurchaseItemDetailRecord[];
  readonly goodsReceipts: readonly GoodsReceiptRecord[];
  readonly supplierInvoices: readonly SupplierInvoiceRecord[];
  readonly payments: readonly PurchasePaymentRecord[];
  readonly returns: readonly PurchaseReturnRecord[];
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

export interface ListGoodsReceiptsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly supplierId?: string;
  readonly purchaseId?: string;
  readonly search?: string;
}

export interface ListSupplierInvoicesFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly supplierId?: string;
  readonly purchaseId?: string;
  readonly status?: SupplierInvoiceStatusValue;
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

export interface ListReorderCandidatesFilter {
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly supplierId?: string;
  readonly search?: string;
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
    readonly approvedById: string | null;
    readonly approvedAt: Date | null;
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
    | (LockedPurchaseState & {
        readonly branchId: string;
        readonly supplierId: string;
        readonly createdById: string;
        readonly taxTotal: string;
      })
    | null
  >;
  applyReceiveUpdate(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly goodsReceiptId: string;
    readonly receiptNumber: string;
    readonly nextStatus: "PARTIALLY_RECEIVED" | "RECEIVED";
    readonly receivedAt: Date;
    readonly receivedById: string;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly itemUpdates: ReadonlyArray<{
      readonly goodsReceiptItemId: string;
      readonly purchaseItemId: string;
      readonly productId: string;
      readonly unitId: string;
      readonly receivedQuantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly nextReceivedQuantity: string;
      readonly unitCost: string;
      readonly baseUnitCost: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseDetailRecord>;
  markCancelled(purchaseId: string): Promise<PurchaseDetailRecord>;
  markApproved(
    purchaseId: string,
    approvedById: string,
    approvedAt: Date,
  ): Promise<PurchaseDetailRecord>;
  findSupplierPaymentTermsDays(supplierId: string): Promise<number>;
  createPaymentAndUpdateBalance(input: {
    readonly paymentId: string;
    readonly tenantId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly supplierInvoiceId: string | null;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPaidAmount: string;
    readonly nextOutstandingAmount: string;
    readonly supplierInvoiceUpdate?: {
      readonly id: string;
      readonly nextPaidAmount: string;
      readonly nextOutstandingAmount: string;
      readonly nextStatus: "PARTIALLY_PAID" | "PAID";
    } | null;
  }): Promise<PurchaseDetailRecord>;
  listGoodsReceipts(filter: ListGoodsReceiptsFilter): Promise<{
    readonly items: readonly GoodsReceiptRecord[];
    readonly totalItems: number;
  }>;
  findGoodsReceiptById(id: string): Promise<GoodsReceiptRecord | null>;
  listSupplierInvoices(filter: ListSupplierInvoicesFilter): Promise<{
    readonly items: readonly SupplierInvoiceRecord[];
    readonly totalItems: number;
  }>;
  findSupplierInvoiceById(id: string): Promise<SupplierInvoiceRecord | null>;
  lockSupplierInvoiceForMutation(
    tenantId: string,
    supplierInvoiceId: string,
  ): Promise<
    | (LockedSupplierInvoiceState & {
        readonly branchId: string;
        readonly purchaseId: string;
        readonly supplierId: string;
      })
    | null
  >;
  sumNonVoidedInvoicesForPurchase(purchaseId: string): Promise<string>;
  goodsReceiptBelongsToPurchase(goodsReceiptId: string, purchaseId: string): Promise<boolean>;
  findGoodsReceiptMatchData?(
    goodsReceiptId: string,
    purchaseId: string,
  ): Promise<{
    readonly items: ReadonlyArray<{
      readonly purchaseItemId: string;
      readonly receivedQuantity: string;
      readonly unitCost: string;
    }>;
    readonly existingInvoicedTotal: string;
  } | null>;
  createSupplierInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly purchaseId: string;
    readonly goodsReceiptId: string | null;
    readonly invoiceNumber: string;
    readonly supplierReferenceNo: string | null;
    readonly invoiceDate: Date;
    readonly creditTermDays: number | null;
    readonly dueDate: Date | null;
    readonly subtotal: string;
    readonly discountAmount: string;
    readonly taxTotal: string;
    readonly totalAmount: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
  }): Promise<SupplierInvoiceRecord>;
  voidSupplierInvoice(id: string): Promise<SupplierInvoiceRecord>;
  createPurchaseReturnAndUpdateBalances(input: {
    readonly returnId: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly purchaseId: string;
    readonly supplierId: string;
    readonly supplierInvoiceId: string | null;
    readonly returnNumber: string;
    readonly reason: string;
    readonly returnedAt: Date;
    readonly totalReturnAmount: string;
    readonly apCreditApplied: string;
    readonly refundDueAmount: string;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly nextPurchaseReturnedAmount: string;
    readonly nextPurchaseCreditedAmount: string;
    readonly nextPurchaseOutstandingAmount: string;
    readonly invoiceCreditUpdate: {
      readonly supplierInvoiceId: string;
      readonly nextCreditedAmount: string;
      readonly nextOutstandingAmount: string;
      readonly nextStatus: "OPEN" | "PARTIALLY_PAID" | "PAID";
    } | null;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly purchaseItemId: string;
      readonly productId: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly nextReturnedQuantity: string;
      readonly unitCost: string;
      readonly baseUnitCost: string;
      readonly taxRefundAmount: string;
      readonly lineTotal: string;
    }>;
  }): Promise<PurchaseReturnRecord>;
  listPurchaseReturns(purchaseId: string): Promise<readonly PurchaseReturnRecord[]>;
  listSupplierPayments(filter: ListSupplierPaymentsFilter): Promise<{
    readonly items: readonly SupplierPaymentRecord[];
    readonly totalItems: number;
  }>;
  findSupplierPaymentById(id: string): Promise<SupplierPaymentRecord | null>;
  assertActiveBranchExists(branchId: string): Promise<void>;
  findSupplierInvoiceBranchesByIds(invoiceIds: readonly string[]): Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly branchId: string;
      readonly purchaseId: string;
    }>
  >;
  lockSupplierForPayment(
    tenantId: string,
    supplierId: string,
  ): Promise<{ readonly id: string; readonly isActive: boolean; readonly archivedAt: Date | null }>;
  lockSupplierInvoicesByIds(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, LockedSupplierInvoiceForPayment>>;
  findOpenSupplierInvoiceRefsForAutoAllocation(
    tenantId: string,
    supplierId: string,
    allowedBranchIds?: readonly string[],
  ): Promise<ReadonlyArray<{ readonly id: string; readonly purchaseId: string }>>;
  lockPurchasesByIds(
    tenantId: string,
    purchaseIds: readonly string[],
  ): Promise<
    ReadonlyMap<
      string,
      Pick<
        LockedPurchaseState,
        "id" | "status" | "totalAmount" | "paidAmount" | "creditedAmount" | "outstandingAmount"
      >
    >
  >;
  createSupplierPaymentWithAllocations(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly supplierId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: SupplierPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly totalAmount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
    readonly invoiceUpdates: readonly PlannedSupplierInvoiceUpdate[];
    readonly purchaseUpdates: readonly PlannedPurchaseBalanceUpdate[];
  }): Promise<SupplierPaymentRecord>;
  listReorderCandidates?(
    filter: ListReorderCandidatesFilter,
  ): Promise<readonly ReorderCandidateInput[]>;
}

export const PURCHASE_REPOSITORY_PORT = Symbol("PURCHASE_REPOSITORY_PORT");
