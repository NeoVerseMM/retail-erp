import type { CustomerStatementSourceData } from "./customer-statement.calculator.js";

export interface CustomerPortalAccountSummary {
  readonly id: string;
  readonly phone: string;
  readonly email: string | null;
  readonly isActive: boolean;
  readonly isLocked: boolean;
  readonly lockedUntil: Date | null;
  readonly lastLoginAt: Date | null;
}

export interface CustomerRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly phone: string | null;
  readonly email: string | null;
  readonly address: string | null;
  readonly creditLimit: string | null;
  readonly creditDays: number;
  readonly isWalkIn: boolean;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly outstandingArBalance: string;
  readonly availableCreditBalance: string;
  readonly portalAccount: CustomerPortalAccountSummary | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface CustomerCreditRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly customerId: string;
  readonly sourceType: "SALES_RETURN" | "OVERPAYMENT";
  readonly sourceId: string;
  readonly originalAmount: string;
  readonly remainingAmount: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ListCustomersFilter {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly includeArchived: boolean;
  readonly search?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly updatedSince?: Date;
}

export interface CustomerPortalLookupForStaff {
  readonly customerId: string;
  readonly isWalkIn: boolean;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly portalUser: {
    readonly id: string;
    readonly phone: string;
    readonly email: string | null;
    readonly isActive: boolean;
    readonly lockedUntil: Date | null;
    readonly lastLoginAt: Date | null;
  } | null;
}

export interface CustomerRepositoryPort {
  list(filter: ListCustomersFilter): Promise<{
    readonly items: readonly CustomerRecord[];
    readonly totalItems: number;
  }>;
  findById(id: string, allowedBranchIds?: readonly string[]): Promise<CustomerRecord | null>;
  create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly address: string | null;
    readonly creditLimit: string | null;
    readonly creditDays: number;
  }): Promise<CustomerRecord>;
  update(
    id: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly creditLimit?: string | null;
      readonly creditDays?: number;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<CustomerRecord>;
  findCustomerForPortalAction(customerId: string): Promise<CustomerPortalLookupForStaff | null>;
  createPortalUser(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly customerId: string;
    readonly phone: string;
    readonly email: string | null;
    readonly passcodeHash: string;
  }): Promise<CustomerPortalAccountSummary>;
  updatePortalUser(
    tenantId: string,
    customerUserId: string,
    patch: {
      readonly phone?: string;
      readonly email?: string | null;
      readonly passcodeHash?: string;
      readonly isActive?: boolean;
      readonly resetLockout?: boolean;
    },
    revokeTokens: boolean,
  ): Promise<CustomerPortalAccountSummary>;
  deletePortalUser(tenantId: string, customerUserId: string): Promise<void>;
  customerExists(customerId: string): Promise<boolean>;
  findSummaryByCode(
    tenantId: string,
    code: string,
  ): Promise<{
    readonly id: string;
    readonly code: string;
    readonly isWalkIn: boolean;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  } | null>;
  findSummaryByPhone(
    tenantId: string,
    phone: string,
  ): Promise<{
    readonly id: string;
    readonly code: string;
    readonly isWalkIn: boolean;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  } | null>;
  findActiveSummariesByCodesAndPhones?(
    tenantId: string,
    codes: readonly string[],
    normalizedPhones: readonly string[],
  ): Promise<{
    readonly byCode: ReadonlyMap<
      string,
      { readonly id: string; readonly code: string; readonly isWalkIn: boolean }
    >;
    readonly byPhone: ReadonlyMap<
      string,
      { readonly id: string; readonly code: string; readonly isWalkIn: boolean }
    >;
  }>;
  listCredits(customerId: string): Promise<readonly CustomerCreditRecord[]>;
  getStatementData(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly from?: Date | null;
    readonly to?: Date | null;
  }): Promise<CustomerStatementSourceData | null>;
}

export const CUSTOMER_REPOSITORY_PORT = Symbol("CUSTOMER_REPOSITORY_PORT");
