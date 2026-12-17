import type {
  BillingCycleValue,
  PlatformPaymentInstructions,
  SubscriptionInvoiceStatusValue,
  SubscriptionPaymentMethodValue,
  SubscriptionPaymentStatusValue,
  SubscriptionWarningLevel,
} from "../../platform/domain/subscription-lifecycle.js";

export interface TenantBillingPaymentRecord {
  readonly id: string;
  readonly invoiceId: string;
  readonly amount: string;
  readonly currency: string;
  readonly paymentMethod: SubscriptionPaymentMethodValue;
  readonly referenceNumber: string;
  readonly payerName: string | null;
  readonly payerPhone: string | null;
  readonly proofNote: string | null;
  readonly paidAt: Date;
  readonly status: SubscriptionPaymentStatusValue;
  readonly verifiedAt: Date | null;
  readonly rejectionReason: string | null;
  readonly createdAt: Date;
}

export interface TenantBillingInvoiceRecord {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly planCode: string;
  readonly planName: string;
  readonly billingCycle: BillingCycleValue;
  readonly currency: string;
  readonly amount: string;
  readonly periodStart: Date;
  readonly periodEnd: Date;
  readonly dueDate: Date;
  readonly status: SubscriptionInvoiceStatusValue;
  readonly notes: string | null;
  readonly paidAt: Date | null;
  readonly voidedAt: Date | null;
  readonly createdAt: Date;
  readonly payments: readonly TenantBillingPaymentRecord[];
}

export interface TenantBillingOverviewRecord {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly domainCode: string;
  readonly currency: string;
  readonly currencyScale: number;
  readonly subscription: {
    readonly id: string;
    readonly planCode: string;
    readonly planName: string;
    readonly monthlyPrice: string;
    readonly annualPrice: string | null;
    readonly status: "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";
    readonly billingCycle: BillingCycleValue;
    readonly startsAt: Date;
    readonly endsAt: Date | null;
    readonly gracePeriodDays: number;
    readonly pastDueSince: Date | null;
    readonly daysUntilExpiry: number | null;
    readonly graceDaysRemaining: number | null;
    readonly warningLevel: SubscriptionWarningLevel;
  } | null;
  readonly usage: {
    readonly activeUsersCount: number;
    readonly pendingInvitationsCount: number;
    readonly maxUsers: number | null;
    readonly activeBranchesCount: number;
    readonly maxBranches: number | null;
  };
  readonly invoices: readonly TenantBillingInvoiceRecord[];
  readonly paymentInstructions: PlatformPaymentInstructions;
}

export interface SubmitTenantPaymentProofInput {
  readonly tenantId: string;
  readonly invoiceId: string;
  readonly submittedByUserId: string;
  readonly requestId: string;
  readonly paymentMethod: SubscriptionPaymentMethodValue;
  readonly referenceNumber: string;
  readonly payerName?: string;
  readonly payerPhone?: string;
  readonly proofNote?: string;
  readonly paidAt: Date;
}

export interface TenantBillingRepositoryPort {
  getBillingOverview(
    tenantId: string,
    activeBranchesCount: number,
  ): Promise<TenantBillingOverviewRecord>;
  submitPaymentProof(input: SubmitTenantPaymentProofInput): Promise<TenantBillingInvoiceRecord>;
}

export const TENANT_BILLING_REPOSITORY_PORT = Symbol("TENANT_BILLING_REPOSITORY_PORT");
