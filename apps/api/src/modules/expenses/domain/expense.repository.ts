export type ExpenseStatusValue = "POSTED" | "VOIDED";
export type ExpensePaymentMethodValue = "CASH" | "MMQR" | "KPAY" | "BANK_TRANSFER" | "OTHER";

export interface ExpenseCategoryRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly isActive: boolean;
  readonly archivedAt: Date | null;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export interface ExpenseRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly branchId: string;
  readonly branchCode: string;
  readonly branchName: string;
  readonly categoryId: string;
  readonly categoryName: string;
  readonly expenseNumber: string;
  readonly status: ExpenseStatusValue;
  readonly paymentMethod: ExpensePaymentMethodValue | null;
  readonly cashierSessionId: string | null;
  readonly amount: string;
  readonly incurredAt: Date;
  readonly description: string | null;
  readonly attachmentId: string | null;
  readonly attachmentFilename: string | null;
  readonly idempotencyKey: string | null;
  readonly voidedAt: Date | null;
  readonly voidedById: string | null;
  readonly voidReason: string | null;
  readonly createdById: string;
  readonly createdAt: Date;
  readonly updatedAt: Date;
}

export type ExpenseSortField = "incurredAt" | "createdAt" | "amount" | "expenseNumber";

export interface ListExpenseCategoriesFilter {
  readonly tenantId: string;
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly includeArchived?: boolean;
  readonly isActive?: boolean;
  readonly search?: string;
}

export interface ListExpensesFilter {
  readonly tenantId: string;
  readonly page: number;
  readonly limit: number;
  readonly sortBy: ExpenseSortField;
  readonly sortOrder: "asc" | "desc";
  readonly branchId?: string;
  readonly allowedBranchIds?: readonly string[];
  readonly categoryId?: string;
  readonly status?: ExpenseStatusValue;
  readonly fromDate?: Date;
  readonly toDate?: Date;
  readonly search?: string;
}

export interface ExpenseRepositoryPort {
  getTenantCurrencyScale(tenantId: string): Promise<number>;

  findBranchSnapshot(
    tenantId: string,
    branchId: string,
  ): Promise<{
    readonly id: string;
    readonly isActive: boolean;
    readonly archivedAt: Date | null;
  } | null>;

  listCategories(filter: ListExpenseCategoriesFilter): Promise<{
    readonly items: readonly ExpenseCategoryRecord[];
    readonly totalItems: number;
  }>;

  findCategoryById(tenantId: string, id: string): Promise<ExpenseCategoryRecord | null>;

  findCategoryByName(tenantId: string, name: string): Promise<ExpenseCategoryRecord | null>;

  createCategory(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly isActive: boolean;
  }): Promise<ExpenseCategoryRecord>;

  updateCategory(
    tenantId: string,
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<ExpenseCategoryRecord | null>;

  listExpenses(filter: ListExpensesFilter): Promise<{
    readonly items: readonly ExpenseRecord[];
    readonly totalItems: number;
  }>;

  findExpenseById(tenantId: string, id: string): Promise<ExpenseRecord | null>;

  lockExpenseById(tenantId: string, id: string): Promise<ExpenseRecord | null>;

  createExpense(input: {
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
  }): Promise<ExpenseRecord>;

  voidExpense(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly voidedAt: Date;
    readonly voidedById: string;
    readonly voidReason: string;
  }): Promise<ExpenseRecord>;

  attachReceiptToExpense(input: {
    readonly tenantId: string;
    readonly id: string;
    readonly attachmentId: string;
  }): Promise<ExpenseRecord>;
}

export const EXPENSE_REPOSITORY_PORT = Symbol("EXPENSE_REPOSITORY_PORT");
