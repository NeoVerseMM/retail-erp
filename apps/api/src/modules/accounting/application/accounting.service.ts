import { Inject, Injectable } from "@nestjs/common";
import { addMoney, subtractMoney } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  IDEMPOTENCY_PORT,
  type IdempotencyPort,
  type IdempotentExecutionResult,
} from "../../../common/application/idempotency.port.js";
import {
  NUMBER_SEQUENCE_PORT,
  type NumberSequencePort,
} from "../../../common/application/number-sequence.port.js";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  TENANT_CALENDAR_PORT,
  type TenantCalendarPort,
} from "../../../common/application/tenant-calendar.port.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import {
  addCalendarDays,
  businessDateBounds,
  toBusinessDate,
} from "../../../common/domain/business-date.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  ACCOUNTING_REPOSITORY_PORT,
  type AccountingRepositoryPort,
  type GlAccountRecord,
  type JournalEntryDetailRecord,
  type JournalEntrySummaryRecord,
} from "../domain/accounting.repository.js";
import {
  defaultCashFlowCategoryForAccountType,
  defaultNormalBalanceForAccountType,
  type GlAccountTypeValue,
  type GlCashFlowCategoryValue,
  type GlNormalBalanceValue,
  type JournalEntryStatusValue,
  type JournalSourceTypeValue,
  normalizeGlAccountCode,
} from "../domain/chart-of-accounts.js";
import {
  computeBalanceSheet,
  computeCashFlowStatement,
  computeNormalSignedBalance,
  computeTrialBalance,
} from "../domain/financial-statements.js";
import {
  buildReversingJournalLines,
  validateAndBalanceJournalLines,
} from "../domain/journal-engine.js";

export interface SerializedGlAccount {
  readonly id: string;
  readonly code: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly accountType: GlAccountTypeValue;
  readonly normalBalance: GlNormalBalanceValue;
  readonly cashFlowCategory: GlCashFlowCategoryValue;
  readonly systemRole: string | null;
  readonly parentId: string | null;
  readonly isSystem: boolean;
  readonly isActive: boolean;
  readonly description: string | null;
  readonly debitTotal: string;
  readonly creditTotal: string;
  readonly currentBalance: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedJournalEntrySummary {
  readonly id: string;
  readonly branchId: string | null;
  readonly branchCode: string | null;
  readonly branchName: string | null;
  readonly entryNumber: string;
  readonly entryDate: string;
  readonly status: JournalEntryStatusValue;
  readonly sourceType: JournalSourceTypeValue;
  readonly sourceId: string | null;
  readonly referenceNo: string | null;
  readonly memo: string;
  readonly totalDebit: string;
  readonly totalCredit: string;
  readonly reversedEntryId: string | null;
  readonly reversedByEntryId: string | null;
  readonly reversedAt: string | null;
  readonly reversedById: string | null;
  readonly lineCount: number;
  readonly createdById: string;
  readonly createdAt: string;
}

export interface SerializedJournalEntryDetail extends SerializedJournalEntrySummary {
  readonly lines: JournalEntryDetailRecord["lines"];
}

function serializeAccount(
  acc: GlAccountRecord,
  totals?: { readonly debitTotal: string; readonly creditTotal: string },
): SerializedGlAccount {
  const debitTotal = totals?.debitTotal ?? "0.00";
  const creditTotal = totals?.creditTotal ?? "0.00";
  return {
    id: acc.id,
    code: acc.code,
    name: acc.name,
    nameSecondary: acc.nameSecondary,
    accountType: acc.accountType,
    normalBalance: acc.normalBalance,
    cashFlowCategory: acc.cashFlowCategory,
    systemRole: acc.systemRole,
    parentId: acc.parentId,
    isSystem: acc.isSystem,
    isActive: acc.isActive,
    description: acc.description,
    debitTotal,
    creditTotal,
    currentBalance: computeNormalSignedBalance(acc.normalBalance, debitTotal, creditTotal),
    createdAt: acc.createdAt.toISOString(),
    updatedAt: acc.updatedAt.toISOString(),
  };
}

function serializeJournalSummary(row: JournalEntrySummaryRecord): SerializedJournalEntrySummary {
  return {
    id: row.id,
    branchId: row.branchId,
    branchCode: row.branchCode,
    branchName: row.branchName,
    entryNumber: row.entryNumber,
    entryDate: row.entryDate.toISOString(),
    status: row.status,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    referenceNo: row.referenceNo,
    memo: row.memo,
    totalDebit: row.totalDebit,
    totalCredit: row.totalCredit,
    reversedEntryId: row.reversedEntryId,
    reversedByEntryId: row.reversedByEntryId,
    reversedAt: row.reversedAt?.toISOString() ?? null,
    reversedById: row.reversedById,
    lineCount: row.lineCount,
    createdById: row.createdById,
    createdAt: row.createdAt.toISOString(),
  };
}

function serializeJournalDetail(row: JournalEntryDetailRecord): SerializedJournalEntryDetail {
  return {
    ...serializeJournalSummary(row),
    lines: row.lines.map((line) => ({ ...line })),
  };
}

@Injectable()
export class AccountingService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(ACCOUNTING_REPOSITORY_PORT) private readonly repo: AccountingRepositoryPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequencePort: NumberSequencePort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotencyPort: IdempotencyPort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listAccounts(
    principal: StaffTenantContext,
    query: {
      readonly accountType?: GlAccountTypeValue;
      readonly isActive?: boolean;
      readonly search?: string;
      readonly branchId?: string;
    },
  ): Promise<{
    readonly currency: string;
    readonly currencyScale: number;
    readonly data: readonly SerializedGlAccount[];
  }> {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { defaultCurrency, currencyScale } = await this.calendarPort.getTenantCalendar(
      principal.tenantId,
    );

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const [accounts, totals] = await Promise.all([
        this.repo.listAccounts({
          accountType: query.accountType,
          isActive: query.isActive,
          search: query.search,
        }),
        this.repo.aggregateAccountTotals(branchScope),
      ]);
      const totalsMap = new Map(totals.map((t) => [t.accountId, t]));
      return {
        currency: defaultCurrency,
        currencyScale,
        data: accounts.map((acc) => serializeAccount(acc, totalsMap.get(acc.id))),
      };
    });
  }

  async createAccount(
    principal: StaffTenantContext,
    input: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly accountType: GlAccountTypeValue;
      readonly normalBalance?: GlNormalBalanceValue;
      readonly cashFlowCategory?: GlCashFlowCategoryValue;
      readonly parentId?: string | null;
      readonly description?: string | null;
    },
  ): Promise<SerializedGlAccount> {
    const code = normalizeGlAccountCode(input.code);
    const name = input.name.trim();
    if (name.length < 2 || name.length > 120) {
      throw new ValidationDomainError(
        "Account name must be between 2 and 120 characters.",
        "INVALID_GL_ACCOUNT_NAME",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);

      const dup = await this.repo.findAccountByCode(code);
      if (dup) {
        throw new ConflictDomainError(
          `GL account code "${code}" already exists.`,
          "DUPLICATE_GL_ACCOUNT_CODE",
        );
      }

      if (input.parentId) {
        const parent = await this.repo.findAccountById(input.parentId);
        if (!parent) {
          throw new NotFoundDomainError(
            `Parent GL account "${input.parentId}" not found.`,
            "GL_ACCOUNT_NOT_FOUND",
          );
        }
        if (parent.accountType !== input.accountType) {
          throw new ValidationDomainError(
            "Parent account must have the same accountType as the child account.",
            "GL_PARENT_TYPE_MISMATCH",
          );
        }
      }

      const created = await this.repo.createAccount({
        id: uuidv7(),
        tenantId: principal.tenantId,
        code,
        name,
        nameSecondary: input.nameSecondary?.trim() ? input.nameSecondary.trim() : null,
        accountType: input.accountType,
        normalBalance: input.normalBalance ?? defaultNormalBalanceForAccountType(input.accountType),
        cashFlowCategory:
          input.cashFlowCategory ?? defaultCashFlowCategoryForAccountType(input.accountType),
        parentId: input.parentId ?? null,
        description: input.description?.trim() ? input.description.trim() : null,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "GL_ACCOUNT_CREATED",
        entityType: "GL_ACCOUNT",
        entityId: created.id,
        newValues: {
          code: created.code,
          name: created.name,
          accountType: created.accountType,
          normalBalance: created.normalBalance,
          cashFlowCategory: created.cashFlowCategory,
        },
        requestId: principal.requestId,
      });

      return serializeAccount(created);
    });
  }

  async updateAccount(
    principal: StaffTenantContext,
    accountId: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly cashFlowCategory?: GlCashFlowCategoryValue;
      readonly isActive?: boolean;
      readonly description?: string | null;
    },
  ): Promise<SerializedGlAccount> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.repo.findAccountById(accountId);
      if (!existing) {
        throw new NotFoundDomainError(
          `GL account "${accountId}" not found.`,
          "GL_ACCOUNT_NOT_FOUND",
        );
      }

      if (existing.isSystem && patch.isActive === false) {
        throw new ConflictDomainError(
          `System GL account "${existing.code}" cannot be deactivated.`,
          "SYSTEM_GL_ACCOUNT_LOCKED",
        );
      }

      const cleanName = patch.name !== undefined ? patch.name.trim() : undefined;
      if (cleanName !== undefined && (cleanName.length < 2 || cleanName.length > 120)) {
        throw new ValidationDomainError(
          "Account name must be between 2 and 120 characters.",
          "INVALID_GL_ACCOUNT_NAME",
        );
      }

      const updated = await this.repo.updateAccount(accountId, {
        ...(cleanName !== undefined ? { name: cleanName } : {}),
        ...(patch.nameSecondary !== undefined
          ? { nameSecondary: patch.nameSecondary?.trim() ? patch.nameSecondary.trim() : null }
          : {}),
        ...(patch.cashFlowCategory !== undefined
          ? { cashFlowCategory: patch.cashFlowCategory }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(patch.description !== undefined
          ? { description: patch.description?.trim() ? patch.description.trim() : null }
          : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "GL_ACCOUNT_UPDATED",
        entityType: "GL_ACCOUNT",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          isActive: existing.isActive,
          cashFlowCategory: existing.cashFlowCategory,
        },
        newValues: {
          name: updated.name,
          isActive: updated.isActive,
          cashFlowCategory: updated.cashFlowCategory,
        },
        requestId: principal.requestId,
      });

      return serializeAccount(updated);
    });
  }

  async listJournalEntries(
    principal: StaffTenantContext,
    query: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly sourceType?: JournalSourceTypeValue;
      readonly status?: JournalEntryStatusValue;
      readonly accountId?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly search?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const from = query.fromDate ? businessDateBounds(query.fromDate, timezone).startUtc : undefined;
    const to = query.toDate ? businessDateBounds(query.toDate, timezone).endUtc : undefined;
    if (from && to && from.getTime() > to.getTime()) {
      throw new ValidationDomainError("fromDate cannot be after toDate.", "INVALID_DATE_RANGE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const result = await this.repo.listJournalEntries({
        page: query.page,
        limit: query.limit,
        sortOrder: query.sortOrder,
        ...branchScope,
        sourceType: query.sourceType,
        status: query.status,
        accountId: query.accountId,
        from,
        to,
        search: query.search,
      });
      return {
        data: result.items.map(serializeJournalSummary),
        meta: buildPaginationMeta(query.page, query.limit, result.totalItems),
      };
    });
  }

  async getJournalEntry(
    principal: StaffTenantContext,
    entryId: string,
  ): Promise<SerializedJournalEntryDetail> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const detail = await this.repo.findJournalEntryById(entryId);
      if (!detail) {
        throw new NotFoundDomainError(
          `Journal entry "${entryId}" not found.`,
          "JOURNAL_ENTRY_NOT_FOUND",
        );
      }
      if (detail.branchId) {
        assertBranchAccess(principal, detail.branchId);
      }
      return serializeJournalDetail(detail);
    });
  }

  async createManualJournalEntry(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId?: string | null;
      readonly entryDate?: string;
      readonly referenceNo?: string | null;
      readonly memo: string;
      readonly lines: ReadonlyArray<{
        readonly accountId: string;
        readonly debit?: string | null;
        readonly credit?: string | null;
        readonly description?: string | null;
      }>;
    },
  ): Promise<IdempotentExecutionResult<SerializedJournalEntryDetail>> {
    const cleanBranchId = input.branchId?.trim() || null;
    if (cleanBranchId) {
      assertBranchAccess(principal, cleanBranchId);
    } else if (principal.allowedBranchIds !== undefined) {
      throw new ValidationDomainError(
        "Branch-scoped users must specify a branchId when posting manual journal entries.",
        "BRANCH_REQUIRED_FOR_MANUAL_JOURNAL",
      );
    }

    const cleanMemo = input.memo.trim();
    if (cleanMemo.length < 2) {
      throw new ValidationDomainError("Journal memo is required.", "INVALID_JOURNAL_MEMO");
    }

    const validated = validateAndBalanceJournalLines(input.lines, cleanBranchId);
    const { timezone } = await this.calendarPort.getTenantCalendar(principal.tenantId);
    const entryDate = input.entryDate
      ? input.entryDate.length === 10
        ? businessDateBounds(input.entryDate, timezone).startUtc
        : new Date(input.entryDate)
      : new Date();
    if (Number.isNaN(entryDate.getTime())) {
      throw new ValidationDomainError("Invalid entryDate.", "INVALID_JOURNAL_DATE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/accounting/journal-entries",
        idempotencyKey,
        payload: input,
        successStatusCode: 201,
        work: async () => {
          await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
          if (cleanBranchId) {
            await this.repo.assertActiveBranchExists(cleanBranchId);
          }

          const accounts = await this.repo.findAccountsByIds(
            validated.lines.map((l) => l.accountId),
          );
          for (const line of validated.lines) {
            const acc = accounts.get(line.accountId);
            if (!acc) {
              throw new NotFoundDomainError(
                `GL account "${line.accountId}" not found.`,
                "GL_ACCOUNT_NOT_FOUND",
              );
            }
            if (!acc.isActive) {
              throw new ValidationDomainError(
                `GL account "${acc.code} — ${acc.name}" is inactive and cannot be posted to.`,
                "INACTIVE_GL_ACCOUNT",
              );
            }
          }

          const entryNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "JOURNAL_ENTRY",
            cleanBranchId,
          );

          const created = await this.repo.createJournalEntry({
            id: uuidv7(),
            tenantId: principal.tenantId,
            branchId: cleanBranchId,
            entryNumber,
            entryDate,
            sourceType: "MANUAL",
            sourceId: null,
            referenceNo: input.referenceNo?.trim() ? input.referenceNo.trim() : null,
            memo: cleanMemo,
            totalDebit: validated.totalDebit,
            totalCredit: validated.totalCredit,
            reversedEntryId: null,
            idempotencyKey,
            createdById: principal.actorId,
            lines: validated.lines,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "MANUAL_JOURNAL_ENTRY_POSTED",
            entityType: "JOURNAL_ENTRY",
            entityId: created.id,
            newValues: {
              entryNumber: created.entryNumber,
              branchId: created.branchId,
              totalDebit: created.totalDebit,
              totalCredit: created.totalCredit,
              lineCount: created.lines.length,
            },
            requestId: principal.requestId,
          });

          return serializeJournalDetail(created);
        },
      }),
    );
  }

  async reverseJournalEntry(
    principal: StaffTenantContext,
    entryId: string,
    idempotencyKey: string,
    reason: string,
  ): Promise<IdempotentExecutionResult<SerializedJournalEntryDetail>> {
    const cleanReason = reason.trim();
    if (cleanReason.length < 3) {
      throw new ValidationDomainError(
        "A reversal reason of at least 3 characters is required.",
        "REVERSAL_REASON_REQUIRED",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.repo.findJournalEntryById(entryId);
      if (!preCheck) {
        throw new NotFoundDomainError(
          `Journal entry "${entryId}" not found.`,
          "JOURNAL_ENTRY_NOT_FOUND",
        );
      }
      if (preCheck.branchId) {
        assertBranchAccess(principal, preCheck.branchId);
      }

      return this.idempotencyPort.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/accounting/journal-entries/${entryId}/reverse`,
        idempotencyKey,
        payload: { entryId, reason: cleanReason },
        successStatusCode: 201,
        work: async () => {
          const locked = await this.repo.lockJournalEntryForReversal(entryId);
          if (!locked) {
            throw new NotFoundDomainError(
              `Journal entry "${entryId}" not found.`,
              "JOURNAL_ENTRY_NOT_FOUND",
            );
          }
          if (locked.status === "REVERSED") {
            throw new ConflictDomainError(
              `Journal entry "${locked.entryNumber}" has already been reversed.`,
              "JOURNAL_ENTRY_ALREADY_REVERSED",
            );
          }
          if (locked.reversedEntryId !== null) {
            throw new ConflictDomainError(
              `Journal entry "${locked.entryNumber}" is itself a reversal entry and cannot be reversed again.`,
              "REVERSAL_ENTRY_CANNOT_BE_REVERSED",
            );
          }

          const reversedAt = new Date();
          const reversingLines = buildReversingJournalLines(
            locked.lines,
            `Reversal of ${locked.entryNumber}`,
          );
          const entryNumber = await this.numberSequencePort.nextSequenceNumber(
            principal.tenantId,
            "JOURNAL_ENTRY",
            locked.branchId,
          );

          const created = await this.repo.createJournalEntry({
            id: uuidv7(),
            tenantId: principal.tenantId,
            branchId: locked.branchId,
            entryNumber,
            entryDate: reversedAt,
            sourceType: "REVERSAL",
            sourceId: locked.id,
            referenceNo: locked.entryNumber,
            memo: `Reversal of ${locked.entryNumber}: ${cleanReason}`,
            totalDebit: reversingLines.totalDebit,
            totalCredit: reversingLines.totalCredit,
            reversedEntryId: locked.id,
            idempotencyKey,
            createdById: principal.actorId,
            lines: reversingLines.lines,
          });

          await this.repo.markJournalEntryReversed({
            id: locked.id,
            reversedByEntryId: created.id,
            reversedAt,
            reversedById: principal.actorId,
          });

          await this.auditLogsFacade.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "JOURNAL_ENTRY_REVERSED",
            entityType: "JOURNAL_ENTRY",
            entityId: locked.id,
            oldValues: { status: "POSTED" },
            newValues: {
              status: "REVERSED",
              reversedByEntryId: created.id,
              reversingEntryNumber: created.entryNumber,
              reason: cleanReason,
            },
            requestId: principal.requestId,
          });

          return serializeJournalDetail(created);
        },
      });
    });
  }

  async getAccountLedger(
    principal: StaffTenantContext,
    accountId: string,
    query: {
      readonly branchId?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly page: number;
      readonly limit: number;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { timezone, defaultCurrency, currencyScale } = await this.calendarPort.getTenantCalendar(
      principal.tenantId,
    );
    const fromUtc = query.fromDate
      ? businessDateBounds(query.fromDate, timezone).startUtc
      : undefined;
    const toUtc = query.toDate ? businessDateBounds(query.toDate, timezone).endUtc : undefined;
    if (fromUtc && toUtc && fromUtc.getTime() > toUtc.getTime()) {
      throw new ValidationDomainError("fromDate cannot be after toDate.", "INVALID_DATE_RANGE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const account = await this.repo.findAccountById(accountId);
      if (!account) {
        throw new NotFoundDomainError(
          `GL account "${accountId}" not found.`,
          "GL_ACCOUNT_NOT_FOUND",
        );
      }

      const [openingAggs, periodAggs, pageResult] = await Promise.all([
        fromUtc
          ? this.repo.aggregateAccountTotals({
              ...branchScope,
              accountIds: [accountId],
              beforeExclusive: fromUtc,
            })
          : Promise.resolve([]),
        this.repo.aggregateAccountTotals({
          ...branchScope,
          accountIds: [accountId],
          ...(fromUtc ? { fromInclusive: fromUtc } : {}),
          ...(toUtc ? { toInclusive: toUtc } : {}),
        }),
        this.repo.listAccountLedgerLines({
          accountId,
          ...branchScope,
          ...(fromUtc ? { fromInclusive: fromUtc } : {}),
          ...(toUtc ? { toInclusive: toUtc } : {}),
          page: query.page,
          limit: query.limit,
        }),
      ]);

      const openRow = openingAggs[0];
      const openingBalance = openRow
        ? computeNormalSignedBalance(account.normalBalance, openRow.debitTotal, openRow.creditTotal)
        : "0.00";
      const periodRow = periodAggs[0];
      const periodDebitTotal = periodRow?.debitTotal ?? "0.00";
      const periodCreditTotal = periodRow?.creditTotal ?? "0.00";
      const periodNet = computeNormalSignedBalance(
        account.normalBalance,
        periodDebitTotal,
        periodCreditTotal,
      );
      const closingBalance = addMoney(openingBalance, periodNet, 2);

      let running = openingBalance;
      const lines = pageResult.items.map((item) => {
        const delta =
          account.normalBalance === "DEBIT"
            ? subtractMoney(item.debit, item.credit, 2)
            : subtractMoney(item.credit, item.debit, 2);
        running = addMoney(running, delta, 2);
        return {
          ...item,
          entryDate: item.entryDate.toISOString(),
          runningBalance: query.page === 1 ? running : null,
        };
      });

      return {
        currency: defaultCurrency,
        currencyScale,
        account: serializeAccount(account, periodRow),
        fromDate: query.fromDate ?? null,
        toDate: query.toDate ?? null,
        openingBalance,
        periodDebitTotal,
        periodCreditTotal,
        closingBalance,
        data: lines,
        meta: buildPaginationMeta(query.page, query.limit, pageResult.totalItems),
      };
    });
  }

  async getTrialBalance(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly fromDate?: string;
      readonly asOfDate?: string;
      readonly includeZero?: boolean;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { timezone, defaultCurrency, currencyScale } = await this.calendarPort.getTenantCalendar(
      principal.tenantId,
    );
    const asOfDateStr = query.asOfDate ?? toBusinessDate(new Date(), timezone);
    const { endUtc: asOfEndUtc } = businessDateBounds(asOfDateStr, timezone);
    const fromStartUtc = query.fromDate
      ? businessDateBounds(query.fromDate, timezone).startUtc
      : undefined;

    if (fromStartUtc && fromStartUtc.getTime() > asOfEndUtc.getTime()) {
      throw new ValidationDomainError("fromDate cannot be after asOfDate.", "INVALID_DATE_RANGE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const [accounts, openingAggs, periodAggs] = await Promise.all([
        this.repo.listAccounts({}),
        fromStartUtc
          ? this.repo.aggregateAccountTotals({
              ...branchScope,
              beforeExclusive: fromStartUtc,
            })
          : Promise.resolve([]),
        this.repo.aggregateAccountTotals({
          ...branchScope,
          ...(fromStartUtc ? { fromInclusive: fromStartUtc } : {}),
          toInclusive: asOfEndUtc,
        }),
      ]);

      return computeTrialBalance({
        currency: defaultCurrency,
        currencyScale,
        fromDate: query.fromDate ?? null,
        asOfDate: asOfDateStr,
        branchId: branchScope.branchId ?? null,
        includeZero: query.includeZero ?? false,
        accounts,
        openingAggs,
        periodAggs,
      });
    });
  }

  async getBalanceSheet(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly asOfDate?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { timezone, defaultCurrency, currencyScale } = await this.calendarPort.getTenantCalendar(
      principal.tenantId,
    );
    const asOfDateStr = query.asOfDate ?? toBusinessDate(new Date(), timezone);
    const { endUtc: asOfEndUtc } = businessDateBounds(asOfDateStr, timezone);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const [accounts, cumulativeAggs] = await Promise.all([
        this.repo.listAccounts({}),
        this.repo.aggregateAccountTotals({
          ...branchScope,
          toInclusive: asOfEndUtc,
        }),
      ]);

      return computeBalanceSheet({
        currency: defaultCurrency,
        currencyScale,
        asOfDate: asOfDateStr,
        branchId: branchScope.branchId ?? null,
        accounts,
        cumulativeAggs,
      });
    });
  }

  async getCashFlowStatement(
    principal: StaffTenantContext,
    query: {
      readonly branchId?: string;
      readonly fromDate?: string;
      readonly toDate?: string;
    },
  ) {
    const branchScope = resolveScopedBranchFilter(principal, query.branchId);
    const { timezone, defaultCurrency, currencyScale } = await this.calendarPort.getTenantCalendar(
      principal.tenantId,
    );
    const toDateStr = query.toDate ?? toBusinessDate(new Date(), timezone);
    const fromDateStr = query.fromDate ?? addCalendarDays(toDateStr, -29);
    const { startUtc: fromUtc } = businessDateBounds(fromDateStr, timezone);
    const { endUtc: toUtc } = businessDateBounds(toDateStr, timezone);

    if (fromUtc.getTime() > toUtc.getTime()) {
      throw new ValidationDomainError("fromDate cannot be after toDate.", "INVALID_DATE_RANGE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.repo.ensureDefaultChartOfAccounts(principal.tenantId);
      const [openingCashAggs, endingCashAggs, cashEntries] = await Promise.all([
        this.repo.aggregateAccountTotals({
          ...branchScope,
          cashEquivalentsOnly: true,
          beforeExclusive: fromUtc,
        }),
        this.repo.aggregateAccountTotals({
          ...branchScope,
          cashEquivalentsOnly: true,
          toInclusive: toUtc,
        }),
        this.repo.listCashFlowJournalEntries({
          ...branchScope,
          fromInclusive: fromUtc,
          toInclusive: toUtc,
        }),
      ]);

      return computeCashFlowStatement({
        currency: defaultCurrency,
        currencyScale,
        fromDate: fromDateStr,
        toDate: toDateStr,
        branchId: branchScope.branchId ?? null,
        openingCashAggs,
        endingCashAggs,
        cashEntries,
      });
    });
  }
}
