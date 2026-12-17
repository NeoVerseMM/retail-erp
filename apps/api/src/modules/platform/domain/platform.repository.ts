import type { BillingCycleValue } from "./subscription-lifecycle.js";

export type TenantStatusValue = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED";
export type TenantDatabaseStatusValue = "ACTIVE" | "PROVISIONING" | "READ_ONLY" | "SUSPENDED";
export type SubscriptionStatusValue = "TRIAL" | "ACTIVE" | "PAST_DUE" | "SUSPENDED" | "CANCELLED";

export const VALID_DB_KEY_PATTERN = /^[a-z][a-z0-9_]{1,63}$/;
export const VALID_DATABASE_NAME_PATTERN = /^[A-Za-z0-9_-]{1,128}$/;

export interface PlatformTenantDatabaseRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly dbKey: string;
  readonly databaseName: string;
  readonly status: TenantDatabaseStatusValue;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface PlatformPlanRecord {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly monthlyPrice: string;
  readonly annualPrice: string | null;
  readonly maxBranches: number;
  readonly maxUsers: number;
  readonly isActive: boolean;
  readonly createdAt: Date;
}

export interface PlatformSubscriptionRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly planId: string;
  readonly planCode: string;
  readonly planName: string;
  readonly monthlyPrice?: string;
  readonly annualPrice?: string | null;
  readonly maxBranches?: number;
  readonly maxUsers?: number;
  readonly status: SubscriptionStatusValue;
  readonly billingCycle: BillingCycleValue;
  readonly gracePeriodDays: number;
  readonly startsAt: Date;
  readonly endsAt: Date | null;
  readonly pastDueSince: Date | null;
  readonly suspendedAt: Date | null;
}

export interface PlatformTenantDatabaseSummaryRecord {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly status: TenantDatabaseStatusValue;
}

export interface PlatformTenantOwnerSummaryRecord {
  readonly userId: string;
  readonly email: string;
  readonly fullName: string;
  readonly phone: string | null;
}

export interface PlatformTenantRecord {
  readonly id: string;
  readonly slug: string;
  readonly domainCode: string;
  readonly name: string;
  readonly status: TenantStatusValue;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly timezone: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
  readonly activeSubscription: PlatformSubscriptionRecord | null;
  readonly database?: PlatformTenantDatabaseSummaryRecord | null;
  readonly activeUsersCount?: number;
  readonly owner?: PlatformTenantOwnerSummaryRecord | null;
}

export interface PlatformConfiguredDbKeyRecord {
  readonly dbKey: string;
  readonly isDefault: boolean;
}

export interface PlatformShardSummaryRecord {
  readonly dbKey: string;
  readonly databaseName: string;
  readonly configuredInRuntime: boolean;
  readonly isDefault: boolean;
  readonly tenantCount: number;
  readonly activeTenantCount: number;
  readonly readOnlyTenantCount: number;
  readonly suspendedTenantCount: number;
}

export interface PlatformPlanBreakdownRecord {
  readonly planId: string;
  readonly planCode: string;
  readonly planName: string;
  readonly monthlyPrice: string;
  readonly annualPrice: string | null;
  readonly maxBranches: number;
  readonly maxUsers: number;
  readonly isActive: boolean;
  readonly activeSubscribers: number;
}

export interface PlatformOverviewRecord {
  readonly generatedAt: Date;
  readonly currency: string;
  readonly estimatedMrr: string;
  readonly collectedRevenueLast30Days: string;
  readonly totals: {
    readonly totalTenants: number;
    readonly activeTenants: number;
    readonly trialTenants: number;
    readonly pastDueTenants: number;
    readonly suspendedTenants: number;
    readonly archivedTenants: number;
    readonly totalActiveStaffUsers: number;
    readonly totalSubscriptionsActive: number;
    readonly pendingPaymentVerificationsCount: number;
    readonly openInvoicesCount: number;
    readonly overdueInvoicesCount: number;
  };
  readonly configuredDbKeys: readonly PlatformConfiguredDbKeyRecord[];
  readonly shards: readonly PlatformShardSummaryRecord[];
  readonly planBreakdown: readonly PlatformPlanBreakdownRecord[];
  readonly recentAuditLogs: readonly PlatformAuditLogRecord[];
}

export interface PlatformTenantUsageRecord {
  readonly tenantId: string;
  readonly generatedAt: Date;
  readonly currency: string;
  readonly currencyScale: number;
  readonly activeUsersCount: number;
  readonly invitedUsersCount: number;
  readonly suspendedUsersCount: number;
  readonly planMaxUsers: number | null;
  readonly planMaxBranches: number | null;
  readonly database: PlatformTenantDatabaseSummaryRecord | null;
  readonly businessDbReachable: boolean;
  readonly activeBranchesCount: number;
  readonly totalBranchesCount: number;
  readonly activeProductsCount: number;
  readonly activeCustomersCount: number;
  readonly totalInvoicesCount: number;
  readonly finalizedInvoicesLast30DaysCount: number;
  readonly grossSalesLast30Days: string;
  readonly openCashierSessionsCount: number;
  readonly lastActivityAt: Date | null;
}

export interface PlatformAuditLogRecord {
  readonly id: string;
  readonly actorUserId: string | null;
  readonly targetTenantId: string | null;
  readonly action: string;
  readonly metadata: Record<string, unknown>;
  readonly requestId: string;
  readonly createdAt: Date;
}

export interface ListPlatformTenantsFilter {
  readonly status?: TenantStatusValue;
  readonly search?: string;
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
}

export interface CreateTenantAtomicInput {
  readonly tenantId: string;
  readonly actorUserId: string;
  readonly requestId: string;
  readonly ipAddress?: string | null;
  readonly slug: string;
  readonly domainCode?: string;
  readonly name: string;
  readonly status: TenantStatusValue;
  readonly defaultCurrency: string;
  readonly currencyScale: number;
  readonly timezone: string;
  readonly planCode: string;
  readonly billingCycle?: BillingCycleValue;
  readonly trialDays?: number;
  readonly gracePeriodDays?: number;
  readonly dbKey?: string;
  readonly mainBranchName: string;
  readonly ownerEmail: string;
  readonly ownerFullName: string;
  readonly ownerPhone?: string;
  readonly ownerPasswordHash: string;
}

export interface UpdateTenantStatusInput {
  readonly tenantId: string;
  readonly actorUserId: string;
  readonly status: TenantStatusValue;
  readonly reason?: string;
  readonly requestId: string;
}

export interface UpdateTenantDatabaseInput {
  readonly tenantId: string;
  readonly actorUserId: string;
  readonly dbKey?: string;
  readonly databaseName?: string;
  readonly status?: TenantDatabaseStatusValue;
  readonly reason?: string;
  readonly requestId: string;
}

export interface AssignSubscriptionInput {
  readonly tenantId: string;
  readonly actorUserId: string;
  readonly planCode: string;
  readonly status: SubscriptionStatusValue;
  readonly billingCycle?: BillingCycleValue;
  readonly gracePeriodDays?: number;
  readonly endsAt?: Date | null;
  readonly requestId: string;
}

export interface CreatePlanInput {
  readonly code: string;
  readonly name: string;
  readonly monthlyPrice: string;
  readonly annualPrice?: string | null;
  readonly maxBranches: number;
  readonly maxUsers: number;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface UpdatePlanInput {
  readonly planId: string;
  readonly name?: string;
  readonly monthlyPrice?: string;
  readonly annualPrice?: string | null;
  readonly maxBranches?: number;
  readonly maxUsers?: number;
  readonly isActive?: boolean;
  readonly actorUserId: string;
  readonly requestId: string;
}

export interface ResetTenantOwnerPasswordInput {
  readonly tenantId: string;
  readonly actorUserId: string;
  readonly ownerUserId?: string;
  readonly newPasswordHash: string;
  readonly reason?: string;
  readonly requestId: string;
}

export interface ResetTenantOwnerPasswordResult {
  readonly tenantId: string;
  readonly ownerUserId: string;
  readonly revokedSessionsCount: number;
}

export interface PlatformRepositoryPort {
  listTenants(filter: ListPlatformTenantsFilter): Promise<{
    readonly items: readonly PlatformTenantRecord[];
    readonly totalItems: number;
  }>;
  findTenantById(tenantId: string): Promise<PlatformTenantRecord | null>;
  createTenantAtomic(input: CreateTenantAtomicInput): Promise<PlatformTenantRecord>;
  updateTenantStatus(input: UpdateTenantStatusInput): Promise<PlatformTenantRecord>;
  updateTenantDatabase(input: UpdateTenantDatabaseInput): Promise<PlatformTenantDatabaseRecord>;
  listPlans(): Promise<readonly PlatformPlanRecord[]>;
  createPlan(input: CreatePlanInput): Promise<PlatformPlanRecord>;
  updatePlan(input: UpdatePlanInput): Promise<PlatformPlanRecord>;
  assignSubscription(input: AssignSubscriptionInput): Promise<PlatformSubscriptionRecord>;
  resetTenantOwnerPassword(
    input: ResetTenantOwnerPasswordInput,
  ): Promise<ResetTenantOwnerPasswordResult>;
  getOverview(
    configuredDbKeys: readonly PlatformConfiguredDbKeyRecord[],
  ): Promise<PlatformOverviewRecord>;
  getTenantUsage(
    tenantId: string,
    actorUserId: string,
    requestId: string,
  ): Promise<PlatformTenantUsageRecord>;
  listPlatformAuditLogs(filter: {
    readonly targetTenantId?: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<{
    readonly items: readonly PlatformAuditLogRecord[];
    readonly totalItems: number;
  }>;
}

export const PLATFORM_REPOSITORY_PORT = Symbol("PLATFORM_REPOSITORY_PORT");
