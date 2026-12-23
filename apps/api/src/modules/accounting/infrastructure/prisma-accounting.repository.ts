import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import type {
  AccountLedgerLineRecord,
  AccountingRepositoryPort,
  GlAccountRecord,
  JournalEntryDetailRecord,
  JournalEntrySummaryRecord,
  JournalLineDetailRecord,
} from "../domain/accounting.repository.js";
import {
  DEFAULT_CHART_OF_ACCOUNTS,
  type GlAccountTypeValue,
  type GlCashFlowCategoryValue,
  type GlNormalBalanceValue,
  type JournalEntryStatusValue,
  type JournalSourceTypeValue,
  type SystemAccountRole,
} from "../domain/chart-of-accounts.js";
import type {
  AccountDebitCreditTotals,
  CashFlowJournalEntryInput,
} from "../domain/financial-statements.js";
import type { NormalizedJournalLine } from "../domain/journal-engine.js";

function mapAccountRow(row: {
  readonly id: string;
  readonly tenantId: string;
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
  readonly createdAt: Date;
  readonly updatedAt: Date;
}): GlAccountRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    code: row.code,
    name: row.name,
    nameSecondary: row.nameSecondary,
    accountType: row.accountType,
    normalBalance: row.normalBalance,
    cashFlowCategory: row.cashFlowCategory,
    systemRole: (row.systemRole as SystemAccountRole | null) ?? null,
    parentId: row.parentId,
    isSystem: row.isSystem,
    isActive: row.isActive,
    description: row.description,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function mapJournalLine(line: {
  readonly id: string;
  readonly lineNo: number;
  readonly accountId: string;
  readonly branchId: string | null;
  readonly debit: BusinessPrisma.Decimal;
  readonly credit: BusinessPrisma.Decimal;
  readonly description: string | null;
  readonly account: {
    readonly code: string;
    readonly name: string;
    readonly nameSecondary: string | null;
    readonly accountType: GlAccountTypeValue;
  };
  readonly branch: { readonly code: string } | null;
}): JournalLineDetailRecord {
  return {
    id: line.id,
    lineNo: line.lineNo,
    accountId: line.accountId,
    accountCode: line.account.code,
    accountName: line.account.name,
    accountNameSecondary: line.account.nameSecondary,
    accountType: line.account.accountType,
    branchId: line.branchId,
    branchCode: line.branch?.code ?? null,
    debit: line.debit.toFixed(2),
    credit: line.credit.toFixed(2),
    description: line.description,
  };
}

const JOURNAL_DETAIL_INCLUDE = {
  branch: { select: { code: true, name: true } },
  lines: {
    orderBy: { lineNo: "asc" as const },
    include: {
      account: {
        select: {
          code: true,
          name: true,
          nameSecondary: true,
          accountType: true,
        },
      },
      branch: { select: { code: true } },
    },
  },
} as const;

function mapJournalDetail(row: {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string | null;
  readonly entryNumber: string;
  readonly entryDate: Date;
  readonly status: JournalEntryStatusValue;
  readonly sourceType: JournalSourceTypeValue;
  readonly sourceId: string | null;
  readonly referenceNo: string | null;
  readonly memo: string;
  readonly totalDebit: BusinessPrisma.Decimal;
  readonly totalCredit: BusinessPrisma.Decimal;
  readonly reversedEntryId: string | null;
  readonly reversedByEntryId: string | null;
  readonly reversedAt: Date | null;
  readonly reversedById: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly branch: { readonly code: string; readonly name: string } | null;
  readonly lines: ReadonlyArray<{
    readonly id: string;
    readonly lineNo: number;
    readonly accountId: string;
    readonly branchId: string | null;
    readonly debit: BusinessPrisma.Decimal;
    readonly credit: BusinessPrisma.Decimal;
    readonly description: string | null;
    readonly account: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary: string | null;
      readonly accountType: GlAccountTypeValue;
    };
    readonly branch: { readonly code: string } | null;
  }>;
}): JournalEntryDetailRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch?.code ?? null,
    branchName: row.branch?.name ?? null,
    entryNumber: row.entryNumber,
    entryDate: row.entryDate,
    status: row.status,
    sourceType: row.sourceType,
    sourceId: row.sourceId,
    referenceNo: row.referenceNo,
    memo: row.memo,
    totalDebit: row.totalDebit.toFixed(2),
    totalCredit: row.totalCredit.toFixed(2),
    reversedEntryId: row.reversedEntryId,
    reversedByEntryId: row.reversedByEntryId,
    reversedAt: row.reversedAt,
    reversedById: row.reversedById,
    lineCount: row.lines.length,
    createdById: row.createdById,
    createdAt: row.createdAt,
    lines: row.lines.map(mapJournalLine),
  };
}

@Injectable()
export class PrismaAccountingRepository implements AccountingRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async ensureDefaultChartOfAccounts(tenantId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existingCount = await tx.glAccount.count({
      where: { systemRole: { not: null } },
    });
    if (existingCount >= DEFAULT_CHART_OF_ACCOUNTS.length) {
      return;
    }

    await tx.glAccount.createMany({
      data: DEFAULT_CHART_OF_ACCOUNTS.map((tpl) => ({
        id: uuidv7(),
        tenantId,
        code: tpl.code,
        name: tpl.name,
        nameSecondary: tpl.nameSecondary,
        accountType: tpl.accountType,
        normalBalance: tpl.normalBalance,
        cashFlowCategory: tpl.cashFlowCategory,
        systemRole: tpl.systemRole,
        isSystem: true,
        isActive: true,
        description: tpl.description,
      })),
      skipDuplicates: true,
    });
  }

  async assertActiveBranchExists(branchId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findFirst({
      where: { id: branchId, isActive: true, archivedAt: null },
      select: { id: true },
    });
    if (!branch) {
      throw new NotFoundDomainError(`Active branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
    }
  }

  async listAccounts(filter: {
    readonly accountType?: GlAccountTypeValue;
    readonly isActive?: boolean;
    readonly search?: string;
  }): Promise<readonly GlAccountRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const rows = await tx.glAccount.findMany({
      where: {
        ...(filter.accountType ? { accountType: filter.accountType } : {}),
        ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
        ...(search
          ? {
              OR: [
                { code: { contains: search, mode: "insensitive" } },
                { name: { contains: search, mode: "insensitive" } },
                { nameSecondary: { contains: search, mode: "insensitive" } },
              ],
            }
          : {}),
      },
      orderBy: [{ code: "asc" }],
    });
    return rows.map(mapAccountRow);
  }

  async findAccountById(id: string): Promise<GlAccountRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.glAccount.findFirst({ where: { id } });
    return row ? mapAccountRow(row) : null;
  }

  async findAccountByCode(code: string): Promise<GlAccountRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.glAccount.findFirst({ where: { code } });
    return row ? mapAccountRow(row) : null;
  }

  async findAccountsByIds(ids: readonly string[]): Promise<ReadonlyMap<string, GlAccountRecord>> {
    if (ids.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const uniqueIds = [...new Set(ids)];
    const rows = await tx.glAccount.findMany({
      where: { id: { in: uniqueIds } },
    });
    return new Map(rows.map((r) => [r.id, mapAccountRow(r)]));
  }

  async findSystemAccountMap(): Promise<ReadonlyMap<SystemAccountRole, GlAccountRecord>> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.glAccount.findMany({
      where: { systemRole: { not: null } },
    });
    const map = new Map<SystemAccountRole, GlAccountRecord>();
    for (const row of rows) {
      if (row.systemRole) {
        map.set(row.systemRole as SystemAccountRole, mapAccountRow(row));
      }
    }
    return map;
  }

  async createAccount(input: {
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
  }): Promise<GlAccountRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.glAccount.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        code: input.code,
        name: input.name,
        nameSecondary: input.nameSecondary,
        accountType: input.accountType,
        normalBalance: input.normalBalance,
        cashFlowCategory: input.cashFlowCategory,
        parentId: input.parentId,
        isSystem: false,
        isActive: true,
        description: input.description,
      },
    });
    return mapAccountRow(row);
  }

  async updateAccount(
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly cashFlowCategory?: GlCashFlowCategoryValue;
      readonly isActive?: boolean;
      readonly description?: string | null;
    },
  ): Promise<GlAccountRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.glAccount.update({
      where: { id },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.nameSecondary !== undefined ? { nameSecondary: patch.nameSecondary } : {}),
        ...(patch.cashFlowCategory !== undefined
          ? { cashFlowCategory: patch.cashFlowCategory }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(patch.description !== undefined ? { description: patch.description } : {}),
      },
    });
    return mapAccountRow(row);
  }

  async createJournalEntry(input: {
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
  }): Promise<JournalEntryDetailRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.journalEntry.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        entryNumber: input.entryNumber,
        entryDate: input.entryDate,
        status: "POSTED",
        sourceType: input.sourceType,
        sourceId: input.sourceId,
        referenceNo: input.referenceNo,
        memo: input.memo,
        totalDebit: input.totalDebit,
        totalCredit: input.totalCredit,
        reversedEntryId: input.reversedEntryId,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
    });
    await tx.journalLine.createMany({
      data: input.lines.map((line) => ({
        id: uuidv7(),
        tenantId: input.tenantId,
        journalEntryId: input.id,
        accountId: line.accountId,
        branchId: line.branchId,
        lineNo: line.lineNo,
        debit: line.debit,
        credit: line.credit,
        description: line.description,
      })),
    });
    const created = await this.findJournalEntryById(input.id);
    if (!created) {
      throw new Error(`Created journal entry "${input.id}" could not be reloaded.`);
    }
    return created;
  }

  async listJournalEntries(filter: {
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
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const where: BusinessPrisma.JournalEntryWhereInput = {
      ...(filter.branchId
        ? { branchId: filter.branchId }
        : filter.allowedBranchIds !== undefined
          ? { branchId: { in: [...filter.allowedBranchIds] } }
          : {}),
      ...(filter.sourceType ? { sourceType: filter.sourceType } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.accountId ? { lines: { some: { accountId: filter.accountId } } } : {}),
      ...(filter.from || filter.to
        ? {
            entryDate: {
              ...(filter.from ? { gte: filter.from } : {}),
              ...(filter.to ? { lte: filter.to } : {}),
            },
          }
        : {}),
      ...(search
        ? {
            OR: [
              { entryNumber: { contains: search, mode: "insensitive" } },
              { referenceNo: { contains: search, mode: "insensitive" } },
              { memo: { contains: search, mode: "insensitive" } },
            ],
          }
        : {}),
    };

    const [totalItems, rows] = await Promise.all([
      tx.journalEntry.count({ where }),
      tx.journalEntry.findMany({
        where,
        orderBy: [{ entryDate: filter.sortOrder }, { createdAt: filter.sortOrder }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
        include: {
          branch: { select: { code: true, name: true } },
          _count: { select: { lines: true } },
        },
      }),
    ]);

    return {
      totalItems,
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        branchId: row.branchId,
        branchCode: row.branch?.code ?? null,
        branchName: row.branch?.name ?? null,
        entryNumber: row.entryNumber,
        entryDate: row.entryDate,
        status: row.status,
        sourceType: row.sourceType,
        sourceId: row.sourceId,
        referenceNo: row.referenceNo,
        memo: row.memo,
        totalDebit: row.totalDebit.toFixed(2),
        totalCredit: row.totalCredit.toFixed(2),
        reversedEntryId: row.reversedEntryId,
        reversedByEntryId: row.reversedByEntryId,
        reversedAt: row.reversedAt,
        reversedById: row.reversedById,
        lineCount: row._count.lines,
        createdById: row.createdById,
        createdAt: row.createdAt,
      })),
    };
  }

  async findJournalEntryById(id: string): Promise<JournalEntryDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.journalEntry.findFirst({
      where: { id },
      include: JOURNAL_DETAIL_INCLUDE,
    });
    return row ? mapJournalDetail(row) : null;
  }

  async lockJournalEntryForReversal(id: string): Promise<JournalEntryDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.$queryRaw`
      SELECT "id"
      FROM "business"."journal_entries"
      WHERE "id" = ${id}::uuid
      FOR UPDATE
    `;
    return this.findJournalEntryById(id);
  }

  async findLatestPostedEntryBySource(
    sourceType: JournalSourceTypeValue,
    sourceId: string,
  ): Promise<JournalEntryDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.journalEntry.findFirst({
      where: { sourceType, sourceId, status: "POSTED" },
      orderBy: [{ createdAt: "desc" }],
      include: JOURNAL_DETAIL_INCLUDE,
    });
    return row ? mapJournalDetail(row) : null;
  }

  async markJournalEntryReversed(input: {
    readonly id: string;
    readonly reversedByEntryId: string;
    readonly reversedAt: Date;
    readonly reversedById: string;
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.journalEntry.update({
      where: { id: input.id },
      data: {
        status: "REVERSED",
        reversedByEntryId: input.reversedByEntryId,
        reversedAt: input.reversedAt,
        reversedById: input.reversedById,
      },
    });
  }

  async aggregateAccountTotals(filter: {
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly accountIds?: readonly string[];
    readonly cashEquivalentsOnly?: boolean;
    readonly fromInclusive?: Date;
    readonly toInclusive?: Date;
    readonly beforeExclusive?: Date;
  }): Promise<readonly AccountDebitCreditTotals[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const conditions: BusinessPrisma.Sql[] = [BusinessPrisma.sql`TRUE`];

    if (filter.branchId) {
      conditions.push(BusinessPrisma.sql`jl."branch_id" = ${filter.branchId}::uuid`);
    } else if (filter.allowedBranchIds !== undefined) {
      if (filter.allowedBranchIds.length === 0) {
        return [];
      }
      conditions.push(
        BusinessPrisma.sql`jl."branch_id" IN (${BusinessPrisma.join(
          filter.allowedBranchIds.map((id) => BusinessPrisma.sql`${id}::uuid`),
        )})`,
      );
    }

    if (filter.accountIds && filter.accountIds.length > 0) {
      conditions.push(
        BusinessPrisma.sql`jl."account_id" IN (${BusinessPrisma.join(
          filter.accountIds.map((id) => BusinessPrisma.sql`${id}::uuid`),
        )})`,
      );
    }

    if (filter.cashEquivalentsOnly) {
      conditions.push(
        BusinessPrisma.sql`ga."cash_flow_category" = 'CASH_EQUIVALENT'::"business"."GlCashFlowCategory"`,
      );
    }

    if (filter.fromInclusive) {
      conditions.push(BusinessPrisma.sql`je."entry_date" >= ${filter.fromInclusive}`);
    }
    if (filter.toInclusive) {
      conditions.push(BusinessPrisma.sql`je."entry_date" <= ${filter.toInclusive}`);
    }
    if (filter.beforeExclusive) {
      conditions.push(BusinessPrisma.sql`je."entry_date" < ${filter.beforeExclusive}`);
    }

    const whereClause = BusinessPrisma.join(conditions, " AND ");
    const rows = await tx.$queryRaw<
      Array<{
        readonly account_id: string;
        readonly debit_total: string | null;
        readonly credit_total: string | null;
      }>
    >`
      SELECT
        jl."account_id",
        COALESCE(SUM(jl."debit"), 0)::text AS debit_total,
        COALESCE(SUM(jl."credit"), 0)::text AS credit_total
      FROM "business"."journal_lines" jl
      INNER JOIN "business"."journal_entries" je
        ON je."tenant_id" = jl."tenant_id" AND je."id" = jl."journal_entry_id"
      INNER JOIN "business"."gl_accounts" ga
        ON ga."tenant_id" = jl."tenant_id" AND ga."id" = jl."account_id"
      WHERE ${whereClause}
      GROUP BY jl."account_id"
    `;

    return rows.map((row) => ({
      accountId: row.account_id,
      debitTotal: row.debit_total ?? "0.00",
      creditTotal: row.credit_total ?? "0.00",
    }));
  }

  async listCashFlowJournalEntries(filter: {
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly fromInclusive: Date;
    readonly toInclusive: Date;
  }): Promise<readonly CashFlowJournalEntryInput[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    if (filter.allowedBranchIds !== undefined && filter.allowedBranchIds.length === 0) {
      return [];
    }

    const branchWhere: BusinessPrisma.JournalEntryWhereInput = filter.branchId
      ? { branchId: filter.branchId }
      : filter.allowedBranchIds !== undefined
        ? { branchId: { in: [...filter.allowedBranchIds] } }
        : {};

    const entries = await tx.journalEntry.findMany({
      where: {
        ...branchWhere,
        entryDate: {
          gte: filter.fromInclusive,
          lte: filter.toInclusive,
        },
        lines: {
          some: {
            account: {
              cashFlowCategory: "CASH_EQUIVALENT",
            },
          },
        },
      },
      orderBy: [{ entryDate: "asc" }, { createdAt: "asc" }],
      select: {
        id: true,
        lines: {
          orderBy: { lineNo: "asc" },
          select: {
            accountId: true,
            debit: true,
            credit: true,
            account: {
              select: {
                code: true,
                name: true,
                nameSecondary: true,
                cashFlowCategory: true,
              },
            },
          },
        },
      },
    });

    return entries.map((entry) => ({
      journalEntryId: entry.id,
      lines: entry.lines.map((line) => ({
        accountId: line.accountId,
        accountCode: line.account.code,
        accountName: line.account.name,
        accountNameSecondary: line.account.nameSecondary,
        cashFlowCategory: line.account.cashFlowCategory,
        debit: line.debit.toFixed(2),
        credit: line.credit.toFixed(2),
      })),
    }));
  }

  async listAccountLedgerLines(filter: {
    readonly accountId: string;
    readonly branchId?: string;
    readonly allowedBranchIds?: readonly string[];
    readonly fromInclusive?: Date;
    readonly toInclusive?: Date;
    readonly page: number;
    readonly limit: number;
  }): Promise<{ readonly items: readonly AccountLedgerLineRecord[]; readonly totalItems: number }> {
    const tx = this.unitOfWork.getActiveTransaction();
    if (filter.allowedBranchIds !== undefined && filter.allowedBranchIds.length === 0) {
      return { items: [], totalItems: 0 };
    }

    const where: BusinessPrisma.JournalLineWhereInput = {
      accountId: filter.accountId,
      ...(filter.branchId
        ? { branchId: filter.branchId }
        : filter.allowedBranchIds !== undefined
          ? { branchId: { in: [...filter.allowedBranchIds] } }
          : {}),
      ...(filter.fromInclusive || filter.toInclusive
        ? {
            journalEntry: {
              entryDate: {
                ...(filter.fromInclusive ? { gte: filter.fromInclusive } : {}),
                ...(filter.toInclusive ? { lte: filter.toInclusive } : {}),
              },
            },
          }
        : {}),
    };

    const [totalItems, rows] = await Promise.all([
      tx.journalLine.count({ where }),
      tx.journalLine.findMany({
        where,
        orderBy: [{ journalEntry: { entryDate: "asc" } }, { createdAt: "asc" }, { lineNo: "asc" }],
        skip: (filter.page - 1) * filter.limit,
        take: filter.limit,
        include: {
          branch: { select: { code: true } },
          journalEntry: {
            select: {
              id: true,
              entryNumber: true,
              entryDate: true,
              status: true,
              sourceType: true,
              referenceNo: true,
              memo: true,
            },
          },
        },
      }),
    ]);

    return {
      totalItems,
      items: rows.map((row) => ({
        lineId: row.id,
        journalEntryId: row.journalEntry.id,
        entryNumber: row.journalEntry.entryNumber,
        entryDate: row.journalEntry.entryDate,
        status: row.journalEntry.status,
        sourceType: row.journalEntry.sourceType,
        referenceNo: row.journalEntry.referenceNo,
        memo: row.journalEntry.memo,
        branchId: row.branchId,
        branchCode: row.branch?.code ?? null,
        debit: row.debit.toFixed(2),
        credit: row.credit.toFixed(2),
        description: row.description,
      })),
    };
  }
}
