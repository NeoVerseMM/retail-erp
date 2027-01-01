export interface PortalPreferencesRecord {
  readonly themeMode: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale: "EN" | "MY";
  readonly updatedAt: Date;
}

export interface UpdatePortalPreferencesInput {
  readonly tenantId: string;
  readonly customerId: string;
  readonly customerUserId: string;
  readonly themeMode?: "LIGHT" | "DARK" | "SYSTEM";
  readonly locale?: "EN" | "MY";
}

export interface PortalCustomerProfileRecord {
  readonly customerId: string;
  readonly customerUserId: string;
  readonly tenantId: string;
  readonly tenantSlug: string;
  readonly tenantName: string;
  readonly tenantNameSecondary: string | null;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly phone: string;
  readonly email: string | null;
  readonly address: string | null;
  readonly creditLimit: string | null;
  readonly outstandingArBalance: string;
  readonly loyaltyBalance: string;
  readonly isActive: boolean;
  readonly lastLoginAt: Date | null;
  readonly preferences: PortalPreferencesRecord;
}

export interface PortalInvoiceSummaryRecord {
  readonly id: string;
  readonly invoiceNumber: string | null;
  readonly originalInvoiceNumber: string | null;
  readonly sourceType: string;
  readonly status: string;
  readonly issuedAt: Date;
  readonly dueAt: Date | null;
  readonly subtotal: string;
  readonly discountTotal: string;
  readonly taxTotal: string;
  readonly grandTotal: string;
  readonly paidTotal: string;
  readonly creditedTotal: string;
  readonly returnedTotal: string;
  readonly outstandingAmount: string;
}

export interface PortalInvoiceDetailRecord extends PortalInvoiceSummaryRecord {
  readonly notes: string | null;
  readonly items: ReadonlyArray<{
    readonly id: string;
    readonly descriptionSnapshot: string;
    readonly quantity: string;
    readonly unitPrice: string;
    readonly discountType: "FIXED" | "PERCENTAGE" | null;
    readonly discountValue: string | null;
    readonly itemDiscountAmount: string;
    readonly discountAmount: string;
    readonly taxRate: string;
    readonly taxAmount: string;
    readonly lineTotal: string;
  }>;
  readonly discounts: ReadonlyArray<{
    readonly id: string;
    readonly discountType: string;
    readonly discountValue: string;
    readonly computedAmount: string;
    readonly reason: string | null;
  }>;
  readonly allocations: ReadonlyArray<{
    readonly id: string;
    readonly paymentId: string;
    readonly paymentNumber: string;
    readonly paymentMethod: string;
    readonly allocatedAmount: string;
    readonly paidAt: Date;
  }>;
}

export interface PortalReceiptSummaryRecord {
  readonly id: string;
  readonly paymentId: string;
  readonly receiptNumber: string;
  readonly paymentNumber: string;
  readonly paymentMethod: string;
  readonly paymentStatus: string;
  readonly amount: string;
  readonly issuedAt: Date;
  readonly notes: string | null;
}

export interface PortalReceiptDetailRecord extends PortalReceiptSummaryRecord {
  readonly referenceNo: string | null;
  readonly unallocatedAmount: string;
  readonly tenantName: string | null;
  readonly tenantNameSecondary: string | null;
  readonly allocations: ReadonlyArray<{
    readonly invoiceId: string;
    readonly invoiceNumber: string | null;
    readonly originalInvoiceNumber: string | null;
    readonly allocatedAmount: string;
    readonly invoiceGrandTotal: string;
  }>;
}

export interface PortalLoyaltyLedgerRecord {
  readonly currentBalance: string;
  readonly lifetimeEarned: string;
  readonly lifetimeRedeemed: string;
  readonly transactions: ReadonlyArray<{
    readonly id: string;
    readonly txType: string;
    readonly pointsDelta: string;
    readonly balanceAfter: string;
    readonly referenceType: string;
    readonly referenceId: string | null;
    readonly notes: string | null;
    readonly createdAt: Date;
  }>;
  readonly totalItems: number;
}

export interface CustomerPortalRepositoryPort {
  findOwnProfile(
    customerId: string,
    customerUserId: string,
  ): Promise<PortalCustomerProfileRecord | null>;

  updateOwnPreferences(input: UpdatePortalPreferencesInput): Promise<PortalPreferencesRecord>;

  listOwnInvoices(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly status?: "FINALIZED" | "MIGRATED" | "VOIDED";
    readonly unpaidOnly: boolean;
    readonly search?: string;
  }): Promise<{
    readonly items: readonly PortalInvoiceSummaryRecord[];
    readonly totalItems: number;
  }>;

  findOwnInvoiceById(
    customerId: string,
    invoiceId: string,
  ): Promise<PortalInvoiceDetailRecord | null>;

  listOwnReceipts(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly search?: string;
  }): Promise<{
    readonly items: readonly PortalReceiptSummaryRecord[];
    readonly totalItems: number;
  }>;

  findOwnReceiptById(
    customerId: string,
    receiptId: string,
  ): Promise<PortalReceiptDetailRecord | null>;

  findOwnLoyaltyLedger(input: {
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<PortalLoyaltyLedgerRecord>;

  findOwnAccessCredentials(
    customerId: string,
    customerUserId: string,
  ): Promise<PortalAccessCredentialRecord | null>;

  deactivateOwnPortalAccess(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly customerUserId: string;
    readonly now: Date;
  }): Promise<boolean>;
}

export interface PortalAccessCredentialRecord {
  readonly customerUserId: string;
  readonly customerId: string;
  readonly phone: string;
  readonly passcodeHash: string;
  readonly isActive: boolean;
}

export const CUSTOMER_PORTAL_REPOSITORY_PORT = Symbol("CUSTOMER_PORTAL_REPOSITORY_PORT");
