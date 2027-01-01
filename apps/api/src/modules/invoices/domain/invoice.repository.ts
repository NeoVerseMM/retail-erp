import type { CustomerPaymentMethodValue } from "../../payments/domain/payment-allocator.js";
import type { InvoiceDiscountInput } from "../../sales/domain/sales-calculator.js";
import type {
  ReturnSettlementTypeValue,
  ReturnableInvoiceSnapshot,
} from "./sales-return-calculator.js";

export type InvoiceSourceTypeValue = "LIVE_SALE" | "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
export type InvoiceStatusValue = "DRAFT" | "FINALIZED" | "MIGRATED" | "VOIDED";

export interface CartResolvedLineMeta {
  readonly productId: string;
  readonly sku: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly descriptionSnapshot: string;
  readonly unitAllowsDecimal: boolean;
  readonly conversionFactor: string;
  readonly catalogUnitPrice: string;
  readonly productTaxRate: string;
  readonly isTaxExempt: boolean;
  readonly availableBranchStock: string;
}

export interface CartResolutionContext {
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly customerIsWalkIn: boolean;
  readonly customerCreditLimit: string | null;
  readonly customerCreditDays: number;
  readonly customerOpenArBalance: string;
  readonly tenantDefaultTaxRate: string;
  readonly currencyScale: number;
  readonly requireManagerPinForOverride: boolean;
  readonly allowNegativeStock: boolean;
  readonly lines: readonly CartResolvedLineMeta[];
}

export interface InvoiceItemRecord {
  readonly id: string;
  readonly productId: string | null;
  readonly descriptionSnapshot: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly unitAllowsDecimal: boolean;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly catalogUnitPrice: string;
  readonly actualUnitPrice: string;
  readonly discountType: "FIXED" | "PERCENTAGE" | null;
  readonly discountValue: string | null;
  readonly itemDiscountAmount: string;
  readonly discountAmount: string;
  readonly taxRate: string;
  readonly taxAmount: string;
  readonly lineTotal: string;
}

export interface InvoiceDiscountRecord {
  readonly id: string;
  readonly discountType: "FIXED" | "PERCENTAGE";
  readonly discountValue: string;
  readonly computedAmount: string;
  readonly reason: string | null;
  readonly appliedById: string;
  readonly approvedById: string | null;
  readonly createdAt: Date;
}

export interface InvoiceSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly saleId: string | null;
  readonly invoiceNumber: string | null;
  readonly originalInvoiceNumber: string | null;
  readonly sourceType: InvoiceSourceTypeValue;
  readonly status: InvoiceStatusValue;
  readonly issuedAt: Date;
  readonly dueAt: Date | null;
  readonly finalizedAt: Date | null;
  readonly voidedAt: Date | null;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface InvoiceDetailRecord extends InvoiceSummaryRecord {
  readonly cashierName: string | null;
  readonly voidedById: string | null;
  readonly voidedByName: string | null;
  readonly voidReason: string | null;
  readonly notes: string | null;
  readonly version: number;
  readonly items: readonly InvoiceItemRecord[];
  readonly discounts: readonly InvoiceDiscountRecord[];
  readonly paymentAllocations: ReadonlyArray<{
    readonly id: string;
    readonly paymentId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly allocatedAmount: string;
    readonly reversedAt: Date | null;
    readonly createdAt: Date;
  }>;
  readonly returns: ReadonlyArray<{
    readonly id: string;
    readonly returnNumber: string;
    readonly totalRefundAmount: string;
    readonly settlementType: ReturnSettlementTypeValue;
    readonly createdAt: Date;
  }>;
}

export interface InvoicePrintDataRecord {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantNameSecondary: string | null;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly quantityScale: number;
  readonly shopTagline: string | null;
  readonly shopPhone: string | null;
  readonly shopAddress: string | null;
  readonly shopTaxId: string | null;
  readonly shopFacebookPage: string | null;
  readonly kbzPayPhone: string | null;
  readonly kbzPayName: string | null;
  readonly wavePayPhone: string | null;
  readonly wavePayName: string | null;
  readonly receiptHeaderNote: string | null;
  readonly shopLogoUrl: string | null;
  readonly footerNote: string | null;
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly originalInvoiceNumber: string | null;
  readonly sourceType: InvoiceSourceTypeValue;
  readonly status: InvoiceStatusValue;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly branchAddress: string | null;
  readonly branchPhone: string | null;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly customerNameSecondary: string | null;
  readonly customerPhone: string | null;
  readonly customerAddress: string | null;
  readonly customerIsWalkIn: boolean;
  readonly customerCreditDays: number;
  readonly customerOpenArBalance: string;
  readonly issuedAt: Date;
  readonly dueAt: Date | null;
  readonly finalizedAt: Date | null;
  readonly cashierId: string;
  readonly cashierName: string | null;
  readonly notes: string | null;
  readonly subtotal: string;
  readonly lineDiscountTotal: string;
  readonly invoiceDiscountAmount: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
  readonly printCount: number;
  readonly lastPrintedAt: Date | null;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly productId: string | null;
    readonly sku: string | null;
    readonly descriptionSnapshot: string;
    readonly unitCode: string;
    readonly quantity: string;
    readonly catalogUnitPrice: string;
    readonly actualUnitPrice: string;
    readonly discountType: "FIXED" | "PERCENTAGE" | null;
    readonly discountValue: string | null;
    readonly itemDiscountAmount: string;
    readonly discountAmount: string;
    readonly taxAmount: string;
    readonly lineTotal: string;
  }>;
  readonly payments: ReadonlyArray<{
    readonly paymentId: string;
    readonly paymentNumber: string;
    readonly receiptId: string | null;
    readonly receiptNumber: string | null;
    readonly paymentMethod: string;
    readonly allocatedAmount: string;
    readonly referenceNo: string | null;
    readonly paidAt: Date;
    readonly receivedByName: string | null;
  }>;
}

export interface SalesReturnItemRecord {
  readonly id: string;
  readonly invoiceItemId: string;
  readonly productId: string | null;
  readonly sku: string | null;
  readonly descriptionSnapshot: string;
  readonly unitId: string;
  readonly unitCode: string;
  readonly baseUnitCode: string | null;
  readonly soldQuantity: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly currentBranchStockOnHand: string | null;
  readonly unitPrice: string;
  readonly discountRefundAmount: string;
  readonly taxRefundAmount: string;
  readonly lineTotal: string;
}

export interface SalesReturnRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly returnNumber: string;
  readonly reason: string;
  readonly totalRefundAmount: string;
  readonly arCreditApplied: string;
  readonly netSettlementAmount: string;
  readonly loyaltyRefundDeduction: string;
  readonly settlementType: ReturnSettlementTypeValue;
  readonly refundPaymentMethod: CustomerPaymentMethodValue | null;
  readonly cashierSessionId: string | null;
  readonly cashierSessionNumber: string | null;
  readonly createdById: string;
  readonly createdByName: string | null;
  readonly createdAt: Date;
  readonly items: readonly SalesReturnItemRecord[];
}

export interface ListInvoicesFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly customerId?: string;
  readonly status?: InvoiceStatusValue;
  readonly sourceType?: InvoiceSourceTypeValue;
  readonly unpaidOnly?: boolean;
  readonly from?: Date | null;
  readonly to?: Date | null;
  readonly search?: string;
}

export interface ListSalesReturnsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly invoiceId?: string;
  readonly customerId?: string;
}

export interface PlatformApproverCandidate {
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly passwordHash: string;
  readonly isUserActive: boolean;
  readonly lockedUntil: Date | null;
  readonly membershipId: string | null;
  readonly membershipStatus: "INVITED" | "ACTIVE" | "SUSPENDED" | null;
}

export interface LockedDiscountOverrideRow {
  readonly id: string;
  readonly branchId: string;
  readonly saleId: string | null;
  readonly cartPayloadHash: string;
  readonly effectiveDiscountPercent: string;
  readonly approvedDiscountTotal: string;
  readonly requestedById: string;
  readonly approvedById: string;
  readonly expiresAt: Date;
  readonly consumedAt: Date | null;
}

export interface LockedDraftInvoiceState {
  readonly id: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly saleId: string | null;
  readonly status: InvoiceStatusValue;
  readonly issuedAt: Date;
  readonly dueAt: Date | null;
  readonly notes: string | null;
  readonly items: ReadonlyArray<{
    readonly productId: string | null;
    readonly unitId: string;
    readonly descriptionSnapshot: string;
    readonly quantity: string;
    readonly actualUnitPrice: string;
    readonly discountType: "FIXED" | "PERCENTAGE" | null;
    readonly discountValue: string | null;
  }>;
  readonly discount: {
    readonly discountType: "FIXED" | "PERCENTAGE";
    readonly discountValue: string;
    readonly reason: string | null;
    readonly appliedById: string;
  } | null;
}

export interface LockedInvoiceVoidState {
  readonly id: string;
  readonly branchId: string;
  readonly customerId: string;
  readonly saleId: string | null;
  readonly sourceType: InvoiceSourceTypeValue;
  readonly status: InvoiceStatusValue;
  readonly finalizedAt: Date | null;
  readonly paidTotal: string;
  readonly returnedTotal: string;
  readonly voidWindowHours: number;
  readonly restockItems: ReadonlyArray<{
    readonly productId: string;
    readonly baseQuantity: string;
  }>;
}

export interface HistoricalInvoiceContext {
  readonly currencyScale: number;
  readonly tenantDefaultTaxRate: string;
  readonly customerIsWalkIn: boolean;
  readonly resolvedLines: ReadonlyArray<{
    readonly productId: string | null;
    readonly productName: string | null;
    readonly unitId: string;
    readonly unitAllowsDecimal: boolean;
    readonly conversionFactor: string;
  }>;
}

export interface InvoiceRepositoryPort {
  list(filter: ListInvoicesFilter): Promise<{
    readonly items: readonly InvoiceSummaryRecord[];
    readonly totalItems: number;
  }>;
  findDetailById(id: string): Promise<InvoiceDetailRecord | null>;
  findPrintDataById(tenantId: string, invoiceId: string): Promise<InvoicePrintDataRecord | null>;
  findBranchIdById(invoiceId: string): Promise<string | null>;
  findPreCheckById(invoiceId: string): Promise<{
    readonly branchId: string;
    readonly customerId: string;
    readonly issuedAt: Date;
  } | null>;
  findDraftSaleBranchAndStatus(
    saleId: string,
  ): Promise<{ readonly branchId: string; readonly status: string } | null>;
  resolveCartContext(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly items: ReadonlyArray<{ readonly productId: string; readonly unitId?: string }>;
  }): Promise<CartResolutionContext>;
  getStaffBranchAuthz(
    tenantId: string,
    membershipId: string,
    branchId: string,
  ): Promise<{
    readonly hasBranchAccess: boolean;
    readonly permissions: readonly string[];
    readonly maxDiscountPercent: string;
  }>;
  findApproverCandidateByEmail(
    email: string,
    tenantId: string,
  ): Promise<PlatformApproverCandidate | null>;
  recordApproverFailedLogin(
    userId: string,
    maxAttempts: number,
    lockMinutes: number,
  ): Promise<boolean>;
  resetApproverFailedLogin(userId: string): Promise<void>;
  createDiscountOverrideApproval(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly saleId: string | null;
    readonly tokenHash: string;
    readonly cartPayloadHash: string;
    readonly effectiveDiscountPercent: string;
    readonly approvedDiscountTotal: string;
    readonly reason: string;
    readonly requestedById: string;
    readonly approvedById: string;
    readonly expiresAt: Date;
  }): Promise<void>;
  lockDiscountOverrideByTokenHash(
    tenantId: string,
    tokenHash: string,
  ): Promise<LockedDiscountOverrideRow | null>;
  markDiscountOverrideConsumed(overrideId: string, consumedByInvoiceId: string): Promise<void>;
  lockCustomerCreditSnapshot(
    tenantId: string,
    customerId: string,
  ): Promise<{
    readonly id: string;
    readonly isWalkIn: boolean;
    readonly creditLimit: string | null;
    readonly creditDays: number;
    readonly openArBalance: string;
  }>;
  createDraftInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord>;
  lockDraftInvoiceForUpdate(
    tenantId: string,
    invoiceId: string,
  ): Promise<LockedDraftInvoiceState | null>;
  replaceDraftInvoice(input: {
    readonly tenantId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly skipReload: true;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord | null>;
  replaceDraftInvoice(input: {
    readonly tenantId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly dueAt: Date | null;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly skipReload?: false;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
      readonly priceOverrideApprovedById?: string | null;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById?: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord>;
  createAndFinalizeInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly saleId: string | null;
    readonly invoiceNumber: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly finalizedAt: Date;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly notes: string | null;
    readonly createdById: string;
    readonly overrideApprovedById: string | null;
    readonly cashierSessionId?: string | null;
    readonly skipReload?: boolean;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
      readonly approvedById: string | null;
    } | null;
  }): Promise<InvoiceDetailRecord | null>;
  markDraftInvoiceFinalized(input: {
    readonly invoiceId: string;
    readonly invoiceNumber: string;
    readonly issuedAt: Date;
    readonly finalizedAt: Date;
    readonly cashierSessionId?: string | null;
    readonly skipReload?: boolean;
  }): Promise<InvoiceDetailRecord | null>;
  deleteDraftInvoice(tenantId: string, invoiceId: string): Promise<void>;
  lockInvoiceForVoid(tenantId: string, invoiceId: string): Promise<LockedInvoiceVoidState | null>;
  markInvoiceVoided(input: {
    readonly invoiceId: string;
    readonly saleId: string | null;
    readonly voidedAt: Date;
    readonly voidedById: string;
    readonly voidReason: string;
  }): Promise<InvoiceDetailRecord>;
  listSalesReturns(filter: ListSalesReturnsFilter): Promise<{
    readonly items: readonly SalesReturnRecord[];
    readonly totalItems: number;
  }>;
  findSalesReturnById(id: string): Promise<SalesReturnRecord | null>;
  lockInvoiceForReturn(
    tenantId: string,
    invoiceId: string,
  ): Promise<ReturnableInvoiceSnapshot | null>;
  createSalesReturn(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly invoiceId: string;
    readonly customerId: string;
    readonly returnNumber: string;
    readonly reason: string;
    readonly totalRefundAmount: string;
    readonly arCreditApplied: string;
    readonly netSettlementAmount: string;
    readonly loyaltyRefundDeduction: string;
    readonly settlementType: ReturnSettlementTypeValue;
    readonly refundPaymentMethod: CustomerPaymentMethodValue | null;
    readonly cashierSessionId: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly invoiceItemId: string;
      readonly productId: string | null;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly unitPrice: string;
      readonly discountRefundAmount: string;
      readonly taxRefundAmount: string;
      readonly lineTotal: string;
    }>;
    readonly nextReturnedTotal: string;
    readonly nextCreditedTotal: string;
    readonly nextOutstandingAmount: string;
    readonly customerCreditId: string | null;
  }): Promise<SalesReturnRecord>;
  resolveHistoricalInvoiceContext(input: {
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly originalInvoiceNumber: string;
    readonly items: ReadonlyArray<{
      readonly productId: string | null;
      readonly unitId: string;
    }>;
  }): Promise<HistoricalInvoiceContext>;
  createHistoricalInvoice(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly invoiceNumber: string;
    readonly originalInvoiceNumber: string;
    readonly sourceType: "HISTORICAL_MANUAL" | "HISTORICAL_IMPORT";
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly finalizedAt: Date;
    readonly subtotal: string;
    readonly discountTotal: string;
    readonly taxTotal: string;
    readonly grandTotal: string;
    readonly paidTotal: string;
    readonly outstandingAmount: string;
    readonly notes: string | null;
    readonly importBatchId: string | null;
    readonly importSource: string | null;
    readonly importedById: string;
    readonly attachmentId: string | null;
    readonly createdById: string;
    readonly items: ReadonlyArray<{
      readonly id: string;
      readonly productId: string | null;
      readonly descriptionSnapshot: string;
      readonly unitId: string;
      readonly quantity: string;
      readonly conversionFactor: string;
      readonly baseQuantity: string;
      readonly catalogUnitPrice: string;
      readonly actualUnitPrice: string;
      readonly discountType?: "FIXED" | "PERCENTAGE" | null;
      readonly discountValue?: string | null;
      readonly itemDiscountAmount?: string;
      readonly discountAmount: string;
      readonly taxRate: string;
      readonly taxAmount: string;
      readonly lineTotal: string;
    }>;
    readonly invoiceDiscount: {
      readonly discountType: "FIXED" | "PERCENTAGE";
      readonly discountValue: string;
      readonly computedAmount: string;
      readonly reason: string | null;
      readonly appliedById: string;
    } | null;
  }): Promise<InvoiceDetailRecord>;
}

export const INVOICE_REPOSITORY_PORT = Symbol("INVOICE_REPOSITORY_PORT");
export type { InvoiceDiscountInput };
