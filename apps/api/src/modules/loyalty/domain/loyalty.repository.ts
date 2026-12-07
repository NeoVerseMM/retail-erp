import type { LoyaltyRuleTypeValue, LoyaltyTxTypeValue } from "./loyalty-calculator.js";

export interface LoyaltyProgramRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly isActive: boolean;
  readonly pointsCurrencyRatio: string;
  readonly expiryDays: number | null;
  readonly allowNegativeClawback: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface LoyaltyRuleRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly programId: string;
  readonly ruleType: LoyaltyRuleTypeValue;
  readonly minEligibleAmount: string;
  readonly pointsPerUnit: string;
  readonly maxRedeemPercent: string;
  readonly isActive: boolean;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface LoyaltyAccountRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly customerId: string;
  readonly programId: string;
  readonly currentBalance: string;
  readonly lifetimeEarned: string;
  readonly lifetimeRedeemed: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface LoyaltyTransactionRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly accountId: string;
  readonly customerId: string;
  readonly txType: LoyaltyTxTypeValue;
  readonly pointsDelta: string;
  readonly balanceAfter: string;
  readonly referenceType: string;
  readonly referenceId: string | null;
  readonly notes: string | null;
  readonly idempotencyKey: string | null;
  readonly createdById: string | null;
  readonly createdAt: Date;
}

export interface LoyaltyPointLotRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly accountId: string;
  readonly earnTransactionId: string;
  readonly earnedPoints: string;
  readonly remainingPoints: string;
  readonly expiresAt: Date | null;
  readonly createdAt: Date;
}

export interface LoyaltyRepositoryPort {
  getTenantCurrencyScale(tenantId: string): Promise<number>;

  assertCustomerExists(
    tenantId: string,
    customerId: string,
  ): Promise<{ readonly id: string; readonly isWalkIn: boolean; readonly name: string }>;

  findActiveProgram(tenantId: string): Promise<LoyaltyProgramRecord | null>;

  upsertActiveProgram(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly isActive: boolean;
    readonly pointsCurrencyRatio: string;
    readonly expiryDays: number | null;
    readonly allowNegativeClawback: boolean;
  }): Promise<LoyaltyProgramRecord>;

  listRules(tenantId: string, programId: string): Promise<readonly LoyaltyRuleRecord[]>;

  createRule(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly programId: string;
    readonly ruleType: LoyaltyRuleTypeValue;
    readonly minEligibleAmount: string;
    readonly pointsPerUnit: string;
    readonly maxRedeemPercent: string;
    readonly isActive: boolean;
  }): Promise<LoyaltyRuleRecord>;

  updateRule(
    tenantId: string,
    ruleId: string,
    patch: {
      readonly minEligibleAmount?: string;
      readonly pointsPerUnit?: string;
      readonly maxRedeemPercent?: string;
      readonly isActive?: boolean;
    },
  ): Promise<LoyaltyRuleRecord | null>;

  lockOrCreateAccount(
    tenantId: string,
    customerId: string,
    programId: string,
  ): Promise<LoyaltyAccountRecord>;

  findAccountByCustomerId(
    tenantId: string,
    customerId: string,
  ): Promise<LoyaltyAccountRecord | null>;

  lockAccountIfExists(tenantId: string, customerId: string): Promise<LoyaltyAccountRecord | null>;

  updateAccountBalances(input: {
    readonly tenantId: string;
    readonly accountId: string;
    readonly currentBalance: string;
    readonly lifetimeEarned: string;
    readonly lifetimeRedeemed: string;
  }): Promise<LoyaltyAccountRecord>;

  listTransactions(input: {
    readonly tenantId: string;
    readonly customerId: string;
    readonly page: number;
    readonly limit: number;
  }): Promise<{ readonly items: readonly LoyaltyTransactionRecord[]; readonly totalItems: number }>;

  findTransactionByIdempotencyKey(
    tenantId: string,
    idempotencyKey: string,
  ): Promise<LoyaltyTransactionRecord | null>;

  findTransactionsByIdempotencyKeys(
    tenantId: string,
    idempotencyKeys: readonly string[],
  ): Promise<readonly LoyaltyTransactionRecord[]>;

  findTransactionsByReference(input: {
    readonly tenantId: string;
    readonly referenceType: string;
    readonly referenceIds: readonly string[];
    readonly txType?: LoyaltyTxTypeValue;
  }): Promise<readonly LoyaltyTransactionRecord[]>;

  appendTransaction(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly accountId: string;
    readonly customerId: string;
    readonly txType: LoyaltyTxTypeValue;
    readonly pointsDelta: string;
    readonly balanceAfter: string;
    readonly referenceType: string;
    readonly referenceId: string | null;
    readonly notes: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string | null;
  }): Promise<LoyaltyTransactionRecord>;

  lockOpenLotsForAccount(
    tenantId: string,
    accountId: string,
  ): Promise<readonly LoyaltyPointLotRecord[]>;

  findAccountIdsWithExpiredLots(
    tenantId: string,
    asOf: Date,
    options?: { readonly limit?: number; readonly afterAccountId?: string },
  ): Promise<readonly string[]>;

  createPointLot(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly accountId: string;
    readonly earnTransactionId: string;
    readonly earnedPoints: string;
    readonly remainingPoints: string;
    readonly expiresAt: Date | null;
  }): Promise<LoyaltyPointLotRecord>;

  updateLotRemainingPoints(tenantId: string, lotId: string, remainingPoints: string): Promise<void>;

  sumLoyaltyPaymentsOnInvoices(
    tenantId: string,
    invoiceIds: readonly string[],
  ): Promise<ReadonlyMap<string, string>>;

  findInvoiceLoyaltyContext(
    tenantId: string,
    invoiceId: string,
  ): Promise<{
    readonly allocationIds: readonly string[];
  }>;

  findAllocationInvoiceMap(
    tenantId: string,
    allocationIds: readonly string[],
  ): Promise<{
    readonly invoiceIdByAllocationId: ReadonlyMap<string, string>;
    readonly allocationIdsByInvoiceId: ReadonlyMap<string, readonly string[]>;
  }>;

  lockAccountById(tenantId: string, accountId: string): Promise<LoyaltyAccountRecord | null>;
}

export const LOYALTY_REPOSITORY_PORT = Symbol("LOYALTY_REPOSITORY_PORT");
