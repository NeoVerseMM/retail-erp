import type {
  BillingCycleValue,
  SubscriptionInvoiceStatusValue,
  SubscriptionPaymentMethodValue,
  SubscriptionPaymentStatusValue,
} from "./subscription-lifecycle.js";
import type { SubscriptionStatusValue, TenantStatusValue } from "./platform.repository.js";

export interface PlatformSubscriptionPaymentRecord {
  readonly id: string;
  readonly invoiceId: string;
  readonly tenantId: string;
  readonly amount: string;
  readonly currency: string;
  readonly paymentMethod: SubscriptionPaymentMethodValue;
  readonly referenceNumber: string;
  readonly payerName: string | null;
  readonly payerPhone: string | null;
  readonly proofNote: string | null;
  readonly paidAt: Date;
  readonly status: SubscriptionPaymentStatusValue;
  readonly submittedByUserId: string | null;
  readonly submittedByEmail: string | null;
  readonly verifiedByUserId: string | null;
  readonly verifiedByEmail: string | null;
  readonly verifiedAt: Date | null;
  readonly rejectionReason: string | null;
  readonly createdAt: Date;
}

export interface PlatformSubscriptionInvoiceRecord {
  readonly id: string;
  readonly invoiceNumber: string;
  readonly tenantId: string;
  readonly tenantName: string;
  readonly tenantDomainCode: string;
  readonly tenantStatus: TenantStatusValue;
  readonly subscriptionId: string;
  readonly planId: string;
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
  readonly issuedByUserId: string | null;
  readonly paidAt: Date | null;
  readonly voidedAt: Date | null;
  readonly createdAt: Date;
  readonly payments: readonly PlatformSubscriptionPaymentRecord[];
}

export interface ListBillingInvoicesFilter {
  readonly tenantId?: string;
  readonly status?: SubscriptionInvoiceStatusValue;
  readonly search?: string;
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
}

export interface BillingInvoicesSummary {
  readonly pendingVerificationCount: number;
  readonly openCount: number;
  readonly overdueCount: number;
  readonly paidLast30DaysAmount: string;
}

export interface IssueBillingInvoiceInput {
  readonly tenantId: string;
  readonly planCode?: string;
  readonly billingCycle: BillingCycleValue;
  readonly amount?: string;
  readonly periodStart?: Date;
  readonly periodEnd?: Date;
  readonly dueDays: number;
  readonly notes?: string;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface VoidBillingInvoiceInput {
  readonly invoiceId: string;
  readonly reason: string;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface RecordConfirmedPaymentInput {
  readonly invoiceId: string;
  readonly paymentMethod: SubscriptionPaymentMethodValue;
  readonly referenceNumber: string;
  readonly payerName?: string;
  readonly payerPhone?: string;
  readonly proofNote?: string;
  readonly paidAt: Date;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface ConfirmSubmittedPaymentInput {
  readonly paymentId: string;
  readonly note?: string;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface RejectSubmittedPaymentInput {
  readonly paymentId: string;
  readonly rejectionReason: string;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface LifecycleSweepTransitionItem {
  readonly tenantId: string;
  readonly tenantName: string;
  readonly domainCode: string;
  readonly subscriptionId: string;
  readonly previousStatus: SubscriptionStatusValue;
  readonly nextStatus: SubscriptionStatusValue;
  readonly endsAt: Date | null;
  readonly gracePeriodDays: number;
}

export interface LifecycleSweepResult {
  readonly dryRun: boolean;
  readonly evaluatedAt: Date;
  readonly scannedSubscriptionsCount: number;
  readonly markedPastDueCount: number;
  readonly suspendedCount: number;
  readonly markedOverdueInvoicesCount: number;
  readonly transitions: readonly LifecycleSweepTransitionItem[];
}

export interface PlatformBillingRepositoryPort {
  listInvoices(filter: ListBillingInvoicesFilter): Promise<{
    readonly items: readonly PlatformSubscriptionInvoiceRecord[];
    readonly totalItems: number;
    readonly summary: BillingInvoicesSummary;
  }>;
  issueInvoice(input: IssueBillingInvoiceInput): Promise<PlatformSubscriptionInvoiceRecord>;
  voidInvoice(input: VoidBillingInvoiceInput): Promise<PlatformSubscriptionInvoiceRecord>;
  recordConfirmedPayment(input: RecordConfirmedPaymentInput): Promise<{
    readonly invoice: PlatformSubscriptionInvoiceRecord;
    readonly affectedTenantId: string;
  }>;
  confirmSubmittedPayment(input: ConfirmSubmittedPaymentInput): Promise<{
    readonly invoice: PlatformSubscriptionInvoiceRecord;
    readonly affectedTenantId: string;
  }>;
  rejectSubmittedPayment(
    input: RejectSubmittedPaymentInput,
  ): Promise<PlatformSubscriptionInvoiceRecord>;
  runLifecycleSweep(input: {
    readonly dryRun: boolean;
    readonly actorUserId: string | null;
    readonly trigger: "MANUAL" | "SCHEDULED";
    readonly requestId: string;
  }): Promise<{
    readonly result: LifecycleSweepResult;
    readonly affectedTenantIds: readonly string[];
  }>;
}

export const PLATFORM_BILLING_REPOSITORY_PORT = Symbol("PLATFORM_BILLING_REPOSITORY_PORT");
