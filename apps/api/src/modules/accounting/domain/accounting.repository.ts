import type {
  GlAccountTypeValue,
  GlCashFlowCategoryValue,
  GlNormalBalanceValue,
  JournalEntryStatusValue,
  JournalSourceTypeValue,
  SystemAccountRole,
} from "./chart-of-accounts.js";
import type {
  AccountDebitCreditTotals,
  CashFlowJournalEntryInput,
  GlAccountMeta,
} from "./financial-statements.js";
import type { NormalizedJournalLine } from "./journal-engine.js";

export interface GlAccountRecord extends GlAccountMeta {
  readonly tenantId: string;
  readonly systemRole: SystemAccountRole | null;
  readonly parentId: string | null;
  readonly description: string | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface JournalLineDetailRecord {
  readonly id: string;
  readonly lineNo: number;
  readonly accountId: string;
  readonly accountCode: string;
  readonly accountName: string;
  readonly accountNameSecondary: string | null;
  readonly accountType: GlAccountTypeValue;
  readonly branchId: string | null;
  readonly branchCode: string | null;
  readonly debit: string;
  readonly credit: string;
  readonly description: string | null;
}

export interface JournalEntrySummaryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string | null;
  readonly branchCode: string | null;
  readonly branchName: string | null;
  readonly entryNumber: string;
  readonly entryDate: Date;
  readonly status: JournalEntryStatusValue;
  readonly sourceType: JournalSourceTypeValue;
  readonly sourceId: string | null;
  readonly referenceNo: string | null;
  readonly memo: string;
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly reversedEntryId: string | null;
  readonly reversedByEntryId: string | null;
  readonly reversedAt: Date | null;
  readonly reversedById: string | null;
  readonly lineCount: number;
  readonly createdById: string;
  readonly createdAt: Date;
}

export interface JournalEntryDetailRecord extends JournalEntrySummaryRecord {
  readonly lines: readonly JournalLineDetailRecord[];
}

export interface AccountLedgerLineRecord {
  readonly lineId: string;
  readonly journalEntryId: string;
  readonly entryNumber: string;
  readonly entryDate: Date;
  readonly status: JournalEntryStatusValue;
  readonly sourceType: JournalSourceTypeValue;
  readonly referenceNo: string | null;
  readonly memo: string;
  readonly branchId: string | null;
  readonly branchCode: string | null;
  readonly debit: string;
  readonly credit: string;
  readonly description: string | null;
}

export interface AccountingRepositoryPort {
  ensureDefaultChartOfAccounts(tenantId: string): Promise<void>;

  assertActiveBranchExists(branchId: string): Promise<void>;

  listAccounts(filter: {
    readonly accountType?: GlAccountTypeValue;
    readonly isActive?: boolean;
    readonly search?: string;
  }): Promise<readonly GlAccountRecord[]>;

  findAccountById(id: string): Promise<GlAccountRecord | null>;

  findAccountByCode(code: string): Promise<GlAccountRecord | null>;

  findAccountsByIds(ids: readonly string[]): Promise<ReadonlyMap<string, GlAccountRecord>>;

  findSystemAccountMap(): Promise<ReadonlyMap<SystemAccountRole, GlAccountRecord>>;

  createAccount(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary: string | null;
    readonly accountType: GlAccountTypeValue;
    readonly normalBalance: GlNormalBalanceValue;
    readonly cashFlowCategory: GlCashFlowCategoryValue;
    readonly parentId: string | null;
    readonly description: string | null;
  }): Promise<GlAccountRecord>;

  updateAccount(
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly cashFlowCategory?: GlCashFlowCategoryValue;
      readonly isActive?: boolean;
      readonly description?: string | null;
    },
  ): Promise<GlAccountRecord>;

  createJournalEntry(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string | null;
    readonly entryNumber: string;
    readonly entryDate: Date;
    readonly sourceType: JournalSourceTypeValue;
    readonly sourceId: string | null;
    readonly referenceNo: string | null;
    readonly memo: string;
    readonly totalDebit: string;
    readonly totalCredit: string;
    readonly reversedEntryId: string | null;
    readonly idempotencyKey: string | null;
    readonly createdById: string;
    readonly lines: readonly NormalizedJournalLine[];
  }): Promise<JournalEntryDetailRecord>;

  listJournalEntries(filter: {
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly sourceType?: JournalSourceTypeValue;
    readonly status?: JournalEntryStatusValue;
    readonly accountId?: string;
    readonly from?: Date;
    readonly to?: Date;
    readonly search?: string;
  }): Promise<{
    readonly items: readonly JournalEntrySummaryRecord[];
    readonly totalItems: number;
  }>;

  findJournalEntryById(id: string): Promise<JournalEntryDetailRecord | null>;

  lockJournalEntryForReversal(id: string): Promise<JournalEntryDetailRecord | null>;

  findLatestPostedEntryBySource(
    sourceType: JournalSourceTypeValue,
    sourceId: string,
  ): Promise<JournalEntryDetailRecord | null>;

  markJournalEntryReversed(input: {
    readonly id: string;
    readonly reversedByEntryId: string;
    readonly reversedAt: Date;
    readonly reversedById: string;
  }): Promise<void>;

  aggregateAccountTotals(filter: {
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly accountIds?: readonly string[];
    readonly cashEquivalentsOnly?: boolean;
    readonly fromInclusive?: Date;
    readonly toInclusive?: Date;
    readonly beforeExclusive?: Date;
  }): Promise<readonly AccountDebitCreditTotals[]>;

  listCashFlowJournalEntries(filter: {
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly fromInclusive: Date;
    readonly toInclusive: Date;
  }): Promise<readonly CashFlowJournalEntryInput[]>;

  listAccountLedgerLines(filter: {
    readonly accountId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly fromInclusive?: Date;
    readonly toInclusive?: Date;
    readonly page: number;
    readonly limit: number;
  }): Promise<{ readonly items: readonly AccountLedgerLineRecord[]; readonly totalItems: number }>;
}

export const ACCOUNTING_REPOSITORY_PORT = Symbol("ACCOUNTING_REPOSITORY_PORT");
