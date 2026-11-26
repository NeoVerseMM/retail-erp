import type {
  AllocationInvoiceSnapshot,
  AutoAllocatableInvoiceSnapshot,
  CustomerPaymentMethodValue,
  PaymentStatusValue,
  PlannedCreditUsage,
  PlannedInvoiceAllocation,
} from "./payment-allocator.js";

export type PaymentSourceValue = "CHECKOUT" | "COLLECTION";

export interface PaymentAllocationItemRecord {
  readonly id: string;
  readonly invoiceId: string;
  readonly invoiceNumber: string | null;
  readonly allocatedAmount: string;
  readonly reversedAt: Date | null;
  readonly createdAt: Date;
}

export interface PaymentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly paymentNumber: string;
  readonly paymentMethod: CustomerPaymentMethodValue;
  readonly source: PaymentSourceValue;
  readonly cashierSessionId: string | null;
  readonly amount: string;
  readonly unallocatedAmount: string;
  readonly status: PaymentStatusValue;
  readonly reversedAt: Date | null;
  readonly reversedById: string | null;
  readonly reversalReason: string | null;
  readonly paidAt: Date;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly createdById: string;
  readonly receiptId: string | null;
  readonly receiptNumber: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly allocations: readonly PaymentAllocationItemRecord[];
}

export interface ListPaymentsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly customerId?: string;
  readonly status?: PaymentStatusValue;
  readonly search?: string;
}

export interface LockedPaymentContext {
  readonly payment: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly customerIsWalkIn: boolean;
    readonly paymentMethod: CustomerPaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly paidAt: Date;
    readonly amount: string;
    readonly unallocatedAmount: string;
    readonly status: PaymentStatusValue;
    readonly creditUsages: ReadonlyArray<PlannedCreditUsage>;
    readonly allocations: ReadonlyArray<{
      readonly id: string;
      readonly invoiceId: string;
      readonly allocatedAmount: string;
    }>;
  };
  readonly linkedOverpaymentCredit: {
    readonly id: string;
    readonly originalAmount: string;
    readonly remainingAmount: string;
  } | null;
  readonly invoiceById: ReadonlyMap<string, AllocationInvoiceSnapshot>;
}

export interface PaymentPreCheckInfo {
  readonly id: string;
  readonly branchId: string;
  readonly paidAt: Date;
  readonly allocationBranchIds: readonly string[];
}

export interface PaymentRepositoryPort {
  list(filter: ListPaymentsFilter): Promise<{
    readonly items: readonly PaymentRecord[];
    readonly totalItems: number;
  }>;
  findById(id: string): Promise<PaymentRecord | null>;
  findPreCheckById(id: string): Promise<PaymentPreCheckInfo | null>;
  findInvoiceBranchesByIds(
    invoiceIds: readonly string[],
  ): Promise<ReadonlyArray<{ readonly id: string; readonly branchId: string }>>;
  assertActiveBranchExists(branchId: string): Promise<void>;
  lockCustomerForPayment(
    tenantId: string,
    customerId: string,
  ): Promise<{
    readonly id: string;
    readonly isWalkIn: boolean;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  }>;
  lockInvoicesForPayment(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, AllocationInvoiceSnapshot>>;
  lockOpenInvoicesForCustomerAutoAllocation(
    tenantId: string,
    customerId: string,
    allowedBranchIds?: readonly string[],
  ): Promise<{
    readonly ordered: readonly AutoAllocatableInvoiceSnapshot[];
    readonly invoiceById: ReadonlyMap<string, AllocationInvoiceSnapshot>;
  }>;
  lockAvailableCustomerCredits(
    tenantId: string,
    customerId: string,
  ): Promise<
    ReadonlyArray<{
      readonly id: string;
      readonly sourceType: "SALES_RETURN" | "OVERPAYMENT";
      readonly sourceId: string;
      readonly remainingAmount: string;
    }>
  >;
  createPaymentAndReceipt(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly customerId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: CustomerPaymentMethodValue;
    readonly source: PaymentSourceValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly unallocatedAmount: string;
    readonly paidAt: Date;
    readonly referenceNo: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string;
    readonly allocations: readonly PlannedInvoiceAllocation[];
    readonly creditUsages: readonly PlannedCreditUsage[];
    readonly receiptId: string;
    readonly receiptNumber: string;
    readonly overpaymentCreditId: string | null;
  }): Promise<PaymentRecord>;
  lockPaymentForAllocation(
    tenantId: string,
    paymentId: string,
    targetInvoiceIds: readonly string[],
  ): Promise<LockedPaymentContext | null>;
  applyAdditionalAllocations(input: {
    readonly tenantId: string;
    readonly paymentId: string;
    readonly customerId: string;
    readonly nextUnallocatedAmount: string;
    readonly linkedOverpaymentCreditId: string | null;
    readonly allocations: readonly PlannedInvoiceAllocation[];
  }): Promise<PaymentRecord>;
  lockPaymentForReversal(tenantId: string, paymentId: string): Promise<LockedPaymentContext | null>;
  applyPaymentReversal(input: {
    readonly tenantId: string;
    readonly paymentId: string;
    readonly reversedById: string;
    readonly reversalReason: string;
    readonly reversedAt: Date;
    readonly linkedOverpaymentCreditId: string | null;
    readonly creditUsagesToRestore: ReadonlyArray<PlannedCreditUsage>;
    readonly invoiceUpdates: ReadonlyArray<{
      readonly invoiceId: string;
      readonly allocationId: string;
      readonly nextPaidTotal: string;
      readonly nextOutstandingAmount: string;
    }>;
  }): Promise<PaymentRecord>;
}

export const PAYMENT_REPOSITORY_PORT = Symbol("PAYMENT_REPOSITORY_PORT");
