import type {
  CustomerPaymentMethodValue,
  PaymentStatusValue,
} from "../../payments/domain/payment-allocator.js";

export interface ReceiptSummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly paymentId: string;
  readonly paymentNumber: string;
  readonly paymentMethod: CustomerPaymentMethodValue;
  readonly paymentStatus: PaymentStatusValue;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly customerId: string;
  readonly customerCode: string;
  readonly customerName: string;
  readonly receiptNumber: string;
  readonly issuedAt: Date;
  readonly amount: string;
  readonly referenceNo: string | null;
  readonly notes: string | null;
  readonly issuedById: string;
  readonly receivedByName: string | null;
  readonly createdAt: Date;
}

export interface ReceiptDetailRecord extends ReceiptSummaryRecord {
  readonly tenantName: string;
  readonly tenantNameSecondary?: string | null;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly branchAddress: string | null;
  readonly branchPhone: string | null;
  readonly customerPhone: string | null;
  readonly footerNote: string | null;
  readonly shopTagline?: string | null;
  readonly shopPhone?: string | null;
  readonly shopAddress?: string | null;
  readonly shopTaxId?: string | null;
  readonly shopFacebookPage?: string | null;
  readonly kbzPayPhone?: string | null;
  readonly kbzPayName?: string | null;
  readonly wavePayPhone?: string | null;
  readonly wavePayName?: string | null;
  readonly receiptHeaderNote?: string | null;
  readonly shopLogoUrl?: string | null;
  readonly allocatedInvoices: ReadonlyArray<{
    readonly invoiceId: string;
    readonly invoiceNumber: string | null;
    readonly allocatedAmount: string;
    readonly reversedAt: Date | null;
  }>;
}

export interface ListReceiptsFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly customerId?: string;
  readonly search?: string;
}

export interface ReceiptRepositoryPort {
  list(filter: ListReceiptsFilter): Promise<{
    readonly items: readonly ReceiptSummaryRecord[];
    readonly totalItems: number;
  }>;
  findById(tenantId: string, receiptId: string): Promise<ReceiptDetailRecord | null>;
}

export const RECEIPT_REPOSITORY_PORT = Symbol("RECEIPT_REPOSITORY_PORT");
