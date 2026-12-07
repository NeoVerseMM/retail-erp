import { Injectable, Optional } from "@nestjs/common";
import { buildMyanmarSearchVariants, roundMoney } from "@retail-erp/shared-utils";
import { TenantCalendarService } from "../../../common/infrastructure/database/tenant-calendar.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  ExpenseCategoryRecord,
  ExpensePaymentMethodValue,
  ExpenseRecord,
  ExpenseRepositoryPort,
  ExpenseSortField,
  ExpenseStatusValue,
  ListExpenseCategoriesFilter,
  ListExpensesFilter,
} from "../domain/expense.repository.js";

function mapCategory(row: {
  id: string;
  tenantId: string;
  name: string;
  nameSecondary: string | null;
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
}): ExpenseCategoryRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    nameSecondary: row.nameSecondary,
    isActive: row.isActive,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

interface JoinedExpenseRow {
  id: string;
  tenantId: string;
  branchId: string;
  categoryId: string;
  expenseNumber: string;
  status: ExpenseStatusValue;
  paymentMethod: ExpensePaymentMethodValue | null;
  cashierSessionId: string | null;
  amount: { toFixed(digits?: number): string };
  incurredAt: Date;
  description: string | null;
  attachmentId: string | null;
  idempotencyKey: string | null;
  voidedAt: Date | null;
  voidedById: string | null;
  voidReason: string | null;
  createdById: string;
  createdAt: Date;
  updatedAt: Date;
  branch: { code: string; name: string };
  category: { name: string };
  attachment: { originalFilename: string } | null;
}

const EXPENSE_INCLUDE = {
  branch: { select: { code: true, name: true } },
  category: { select: { name: true } },
  attachment: { select: { originalFilename: true } },
} as const;

function mapExpense(row: JoinedExpenseRow): ExpenseRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    branchId: row.branchId,
    branchCode: row.branch.code,
    branchName: row.branch.name,
    categoryId: row.categoryId,
    categoryName: row.category.name,
    expenseNumber: row.expenseNumber,
    status: row.status,
    paymentMethod: row.paymentMethod,
    cashierSessionId: row.cashierSessionId,
    amount: roundMoney(row.amount.toFixed(2), 2),
    incurredAt: row.incurredAt,
    description: row.description,
    attachmentId: row.attachmentId,
    attachmentFilename: row.attachment?.originalFilename ?? null,
    idempotencyKey: row.idempotencyKey,
    voidedAt: row.voidedAt,
    voidedById: row.voidedById,
    voidReason: row.voidReason,
    createdById: row.createdById,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

function buildExpenseOrderBy(
  sortBy: ExpenseSortField,
  sortOrder: "asc" | "desc",
): Prisma.ExpenseOrderByWithRelationInput[] {
  switch (sortBy) {
    case "createdAt":
      return [{ createdAt: sortOrder }, { id: "asc" }];
    case "amount":
      return [{ amount: sortOrder }, { incurredAt: "desc" }];
    case "expenseNumber":
      return [{ expenseNumber: sortOrder }];
    case "incurredAt":
    default:
      return [{ incurredAt: sortOrder }, { createdAt: sortOrder }];
  }
}

@Injectable()
export class PrismaExpenseRepository implements ExpenseRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    @Optional() private readonly tenantCalendar?: TenantCalendarService,
  ) {}

  async getTenantCurrencyScale(tenantId: string): Promise<number> {
    if (this.tenantCalendar) {
      const cal = await this.tenantCalendar.getTenantCalendar(tenantId);
      return cal.currencyScale;
    }
    const platformClient = this.unitOfWork.getPlatformClient();
    const tenant = await platformClient.tenant.findUnique({
      where: { id: tenantId },
      select: { currencyScale: true },
    });
    return tenant?.currencyScale ?? 2;
  }

  async findBranchSnapshot(
    tenantId: string,
    branchId: string,
  ): Promise<{
    readonly id: string;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  } | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.branch.findUnique({
      where: { tenantId_id: { tenantId, id: branchId } },
      select: { id: true, isActive: true, archivedAt: true },
    });
  }

  async listCategories(filter: ListExpenseCategoriesFilter): Promise<{
    readonly items: readonly ExpenseCategoryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const variants = filter.search ? buildMyanmarSearchVariants(filter.search) : [];
    const where: Prisma.ExpenseCategoryWhereInput = {
      tenantId: filter.tenantId,
      ...(!filter.includeArchived ? { archivedAt: null } : {}),
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(variants.length > 0
        ? {
            OR: variants.flatMap((variant) => [
              { name: { contains: variant, mode: "insensitive" } },
              { nameSecondary: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.expenseCategory.count({ where });
    const rows = await tx.expenseCategory.findMany({
      where,
      orderBy: [{ name: filter.sortOrder }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return { items: rows.map(mapCategory), totalItems };
  }

  async findCategoryById(tenantId: string, id: string): Promise<ExpenseCategoryRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.expenseCategory.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    return row ? mapCategory(row) : null;
  }

  async findCategoryByName(tenantId: string, name: string): Promise<ExpenseCategoryRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.expenseCategory.findFirst({
      where: {
        tenantId,
        name: { equals: name.trim(), mode: "insensitive" },
      },
    });
    return row ? mapCategory(row) : null;
  }

  async createCategory(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly isActive: boolean;
  }): Promise<ExpenseCategoryRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.expenseCategory.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        name: input.name,
        nameSecondary: input.nameSecondary ?? null,
        isActive: input.isActive,
      },
    });
    return mapCategory(row);
  }

  async updateCategory(
    tenantId: string,
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<ExpenseCategoryRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await tx.expenseCategory.findUnique({
      where: { tenantId_id: { tenantId, id } },
    });
    if (!existing) {
      return null;
    }

    const updated = await tx.expenseCategory.update({
      where: { tenantId_id: { tenantId, id } },
      data: {
        ...(patch.name !== undefined ? { name: patch.name } : {}),
        ...(patch.nameSecondary !== undefined ? { nameSecondary: patch.nameSecondary } : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(patch.archivedAt !== undefined ? { archivedAt: patch.archivedAt } : {}),
      },
    });
    return mapCategory(updated);
  }

  async listExpenses(filter: ListExpensesFilter): Promise<{
    readonly items: readonly ExpenseRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const incurredAtFilter: Prisma.DateTimeFilter<"Expense"> = {
      ...(filter.fromDate ? { gte: filter.fromDate } : {}),
      ...(filter.toDate ? { lte: filter.toDate } : {}),
    };
    const branchScopeWhere: Prisma.ExpenseWhereInput = filter.branchId
      ? { branchId: filter.branchId }
      : filter.allowedBranchIds
        ? { branchId: { in: [...filter.allowedBranchIds] } }
        : {};
    const searchVariants = filter.search ? buildMyanmarSearchVariants(filter.search) : [];

    const where: Prisma.ExpenseWhereInput = {
      tenantId: filter.tenantId,
      ...branchScopeWhere,
      ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
      ...(filter.status ? { status: filter.status } : {}),
      ...(filter.fromDate || filter.toDate ? { incurredAt: incurredAtFilter } : {}),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { expenseNumber: { contains: variant, mode: "insensitive" } },
              { description: { contains: variant, mode: "insensitive" } },
              { category: { name: { contains: variant, mode: "insensitive" } } },
              { category: { nameSecondary: { contains: variant, mode: "insensitive" } } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.expense.count({ where });
    const rows = await tx.expense.findMany({
      where,
      include: EXPENSE_INCLUDE,
      orderBy: buildExpenseOrderBy(filter.sortBy, filter.sortOrder),
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return { items: rows.map(mapExpense), totalItems };
  }

  async findExpenseById(tenantId: string, id: string): Promise<ExpenseRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.expense.findUnique({
      where: { tenantId_id: { tenantId, id } },
      include: EXPENSE_INCLUDE,
    });
    return row ? mapExpense(row) : null;
  }

  async lockExpenseById(tenantId: string, id: string): Promise<ExpenseRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const locked = await tx.$queryRaw<Array<{ id: string }>>`
      SELECT "id"
      FROM "business"."expenses"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${id}::uuid
      FOR UPDATE
    `;
    if (!locked[0]) {
      return null;
    }
    return this.findExpenseById(tenantId, id);
  }

  async createExpense(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly branchId: string;
    readonly categoryId: string;
    readonly expenseNumber: string;
    readonly paymentMethod: ExpensePaymentMethodValue;
    readonly cashierSessionId: string | null;
    readonly amount: string;
    readonly incurredAt: Date;
    readonly description: string | null;
    readonly attachmentId: string | null;
    readonly idempotencyKey: string;
    readonly createdById: string;
  }): Promise<ExpenseRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.expense.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        categoryId: input.categoryId,
        expenseNumber: input.expenseNumber,
        status: "POSTED",
        paymentMethod: input.paymentMethod,
        cashierSessionId: input.cashierSessionId,
        amount: input.amount,
        incurredAt: input.incurredAt,
        description: input.description,
        attachmentId: input.attachmentId,
        idempotencyKey: input.idempotencyKey,
        createdById: input.createdById,
      },
      include: EXPENSE_INCLUDE,
    });
    return mapExpense(created);
  }

  async voidExpense(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly voidedAt: Date;
    readonly voidedById: string;
    readonly voidReason: string;
  }): Promise<ExpenseRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.expense.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.id } },
      data: {
        status: "VOIDED",
        voidedAt: input.voidedAt,
        voidedById: input.voidedById,
        voidReason: input.voidReason,
      },
      include: EXPENSE_INCLUDE,
    });
    return mapExpense(updated);
  }

  async attachReceiptToExpense(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly attachmentId: string;
  }): Promise<ExpenseRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const updated = await tx.expense.update({
      where: { tenantId_id: { tenantId: input.tenantId, id: input.id } },
      data: { attachmentId: input.attachmentId },
      include: EXPENSE_INCLUDE,
    });
    return mapExpense(updated);
  }
}
