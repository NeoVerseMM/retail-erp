import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  type PaginationMeta,
} from "@retail-erp/shared-utils";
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
  assertBranchAnyPermission,
  resolveBranchFilterForAnyPermission,
} from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AccountingFacade } from "../../accounting/application/accounting.facade.js";
import { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { CashManagementFacade } from "../../cash-management/application/cash-management.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  EXPENSE_REPOSITORY_PORT,
  type ExpenseCategoryRecord,
  type ExpensePaymentMethodValue,
  type ExpenseRecord,
  type ExpenseRepositoryPort,
  type ExpenseSortField,
  type ExpenseStatusValue,
} from "../domain/expense.repository.js";
import {
  normalizeExpenseAmount,
  normalizeExpenseVoidReason,
  parseStrictExpenseCalendarDate,
  validateExpenseIncurredAt,
} from "../domain/expense-validator.js";

export interface SerializedExpenseCategory {
  readonly id: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly isActive: boolean;
  readonly archivedAt: string | null;
  readonly createdAt: string;
  readonly updatedAt: string;
}

export interface SerializedExpense {
  readonly id: string;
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
  readonly incurredAt: string;
  readonly description: string | null;
  readonly attachmentId: string | null;
  readonly attachmentFilename: string | null;
  readonly voidedAt: string | null;
  readonly voidedById: string | null;
  readonly voidReason: string | null;
  readonly createdById: string;
  readonly createdAt: string;
  readonly updatedAt: string;
}

function serializeCategory(cat: ExpenseCategoryRecord): SerializedExpenseCategory {
  return {
    id: cat.id,
    name: cat.name,
    nameSecondary: cat.nameSecondary,
    isActive: cat.isActive,
    archivedAt: cat.archivedAt ? cat.archivedAt.toISOString() : null,
    createdAt: cat.createdAt.toISOString(),
    updatedAt: cat.updatedAt.toISOString(),
  };
}

function serializeExpense(exp: ExpenseRecord): SerializedExpense {
  return {
    id: exp.id,
    branchId: exp.branchId,
    branchCode: exp.branchCode,
    branchName: exp.branchName,
    categoryId: exp.categoryId,
    categoryName: exp.categoryName,
    expenseNumber: exp.expenseNumber,
    status: exp.status,
    paymentMethod: exp.paymentMethod,
    cashierSessionId: exp.cashierSessionId,
    amount: exp.amount,
    incurredAt: exp.incurredAt.toISOString(),
    description: exp.description,
    attachmentId: exp.attachmentId,
    attachmentFilename: exp.attachmentFilename,
    voidedAt: exp.voidedAt ? exp.voidedAt.toISOString() : null,
    voidedById: exp.voidedById,
    voidReason: exp.voidReason,
    createdById: exp.createdById,
    createdAt: exp.createdAt.toISOString(),
    updatedAt: exp.updatedAt.toISOString(),
  };
}

const EXPENSE_READ_PERMISSIONS = ["expenses.write", "reports.read"] as const;
const EXPENSE_READ_ERROR =
  "Missing permission to view expenses (requires expenses.write or reports.read).";

function assertExpenseReadPermission(principal: StaffTenantContext): void {
  if (
    !principal.isOwner &&
    !EXPENSE_READ_PERMISSIONS.some((perm) => principal.permissions.includes(perm))
  ) {
    throw new ForbiddenDomainError(EXPENSE_READ_ERROR, "INSUFFICIENT_PERMISSIONS");
  }
}

@Injectable()
export class ExpensesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(EXPENSE_REPOSITORY_PORT) private readonly expenseRepo: ExpenseRepositoryPort,
    @Inject(IDEMPOTENCY_PORT) private readonly idempotency: IdempotencyPort,
    @Inject(NUMBER_SEQUENCE_PORT) private readonly numberSequences: NumberSequencePort,
    @Inject(TENANT_CALENDAR_PORT) private readonly calendarPort: TenantCalendarPort,
    private readonly attachmentsFacade: AttachmentsFacade,
    private readonly auditLogs: AuditLogsFacade,
    private readonly cashFacade: CashManagementFacade,
    @Optional() private readonly settingsFacade?: SettingsFacade,
    @Optional() private readonly accountingFacade?: AccountingFacade,
  ) {}

  async listCategories(
    principal: StaffTenantContext,
    input: {
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
      readonly includeArchived?: boolean;
      readonly isActive?: boolean;
      readonly search?: string;
    },
  ): Promise<{
    readonly data: readonly SerializedExpenseCategory[];
    readonly meta: PaginationMeta;
  }> {
    assertExpenseReadPermission(principal);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.expenseRepo.listCategories({
        tenantId: principal.tenantId,
        ...input,
      });
      return {
        data: result.items.map(serializeCategory),
        meta: buildPaginationMeta(input.page, input.limit, result.totalItems),
      };
    });
  }

  async createCategory(
    principal: StaffTenantContext,
    input: {
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
    },
  ): Promise<SerializedExpenseCategory> {
    const cleanName = normalizeBilingualText(input.name);
    if (cleanName.length < 2 || cleanName.length > 120) {
      throw new ValidationDomainError(
        "Expense category name must be between 2 and 120 characters.",
        "INVALID_EXPENSE_CATEGORY_NAME",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.expenseRepo.findCategoryByName(principal.tenantId, cleanName);
      if (existing) {
        throw new ConflictDomainError(
          `Expense category "${cleanName}" already exists.`,
          "DUPLICATE_EXPENSE_CATEGORY",
        );
      }

      const created = await this.expenseRepo.createCategory({
        id: uuidv7(),
        tenantId: principal.tenantId,
        name: cleanName,
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        isActive: input.isActive ?? true,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "EXPENSE_CATEGORY_CREATED",
        entityType: "EXPENSE_CATEGORY",
        entityId: created.id,
        newValues: { ...serializeCategory(created) },
        requestId: principal.requestId,
      });

      return serializeCategory(created);
    });
  }

  async updateCategory(
    principal: StaffTenantContext,
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
      readonly archive?: boolean;
    },
  ): Promise<SerializedExpenseCategory> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.expenseRepo.findCategoryById(principal.tenantId, id);
      if (!existing) {
        throw new NotFoundDomainError(
          `Expense category "${id}" not found.`,
          "EXPENSE_CATEGORY_NOT_FOUND",
        );
      }

      const nextName = patch.name !== undefined ? normalizeBilingualText(patch.name) : undefined;
      if (nextName !== undefined) {
        if (nextName.length < 2 || nextName.length > 120) {
          throw new ValidationDomainError(
            "Expense category name must be between 2 and 120 characters.",
            "INVALID_EXPENSE_CATEGORY_NAME",
          );
        }
        const dup = await this.expenseRepo.findCategoryByName(principal.tenantId, nextName);
        if (dup && dup.id !== existing.id) {
          throw new ConflictDomainError(
            `Expense category "${nextName}" already exists.`,
            "DUPLICATE_EXPENSE_CATEGORY",
          );
        }
      }

      const nextArchivedAt =
        patch.archive === true
          ? (existing.archivedAt ?? new Date())
          : patch.archive === false
            ? null
            : undefined;
      const nextIsActive = patch.archive === true ? false : patch.isActive;

      const updated = await this.expenseRepo.updateCategory(principal.tenantId, id, {
        ...(nextName !== undefined ? { name: nextName } : {}),
        ...(patch.nameSecondary !== undefined
          ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
          : {}),
        ...(nextIsActive !== undefined ? { isActive: nextIsActive } : {}),
        ...(nextArchivedAt !== undefined ? { archivedAt: nextArchivedAt } : {}),
      });
      if (!updated) {
        throw new NotFoundDomainError(
          `Expense category "${id}" not found.`,
          "EXPENSE_CATEGORY_NOT_FOUND",
        );
      }

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "EXPENSE_CATEGORY_UPDATED",
        entityType: "EXPENSE_CATEGORY",
        entityId: updated.id,
        oldValues: { ...serializeCategory(existing) },
        newValues: { ...serializeCategory(updated) },
        requestId: principal.requestId,
      });

      return serializeCategory(updated);
    });
  }

  async listExpenses(
    principal: StaffTenantContext,
    input: {
      readonly page: number;
      readonly limit: number;
      readonly sortBy: ExpenseSortField;
      readonly sortOrder: "asc" | "desc";
      readonly branchId?: string;
      readonly categoryId?: string;
      readonly status?: ExpenseStatusValue;
      readonly fromDate?: string;
      readonly toDate?: string;
      readonly search?: string;
    },
  ): Promise<{ readonly data: readonly SerializedExpense[]; readonly meta: PaginationMeta }> {
    const branchFilter = resolveBranchFilterForAnyPermission(
      principal,
      input.branchId,
      EXPENSE_READ_PERMISSIONS,
      EXPENSE_READ_ERROR,
    );
    const { timezone } =
      input.fromDate || input.toDate
        ? await this.calendarPort.getTenantCalendar(principal.tenantId)
        : { timezone: "UTC" };
    const parsedFrom = input.fromDate
      ? parseStrictExpenseCalendarDate(input.fromDate, "start", "fromDate", timezone)
      : undefined;
    const parsedTo = input.toDate
      ? parseStrictExpenseCalendarDate(input.toDate, "end", "toDate", timezone)
      : undefined;
    if (parsedFrom && parsedTo && parsedFrom.getTime() > parsedTo.getTime()) {
      throw new ValidationDomainError("fromDate cannot be after toDate.", "INVALID_DATE_RANGE");
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.expenseRepo.listExpenses({
        tenantId: principal.tenantId,
        page: input.page,
        limit: input.limit,
        sortBy: input.sortBy,
        sortOrder: input.sortOrder,
        ...branchFilter,
        categoryId: input.categoryId,
        status: input.status,
        fromDate: parsedFrom,
        toDate: parsedTo,
        search: input.search,
      });
      return {
        data: result.items.map(serializeExpense),
        meta: buildPaginationMeta(input.page, input.limit, result.totalItems),
      };
    });
  }

  async getExpenseById(principal: StaffTenantContext, id: string): Promise<SerializedExpense> {
    if (
      !principal.isOwner &&
      !EXPENSE_READ_PERMISSIONS.some((perm) => principal.permissions.includes(perm))
    ) {
      throw new ForbiddenDomainError(EXPENSE_READ_ERROR, "INSUFFICIENT_PERMISSIONS");
    }
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const row = await this.expenseRepo.findExpenseById(principal.tenantId, id);
      if (!row) {
        throw new NotFoundDomainError(`Expense "${id}" not found.`, "EXPENSE_NOT_FOUND");
      }
      assertBranchAnyPermission(
        principal,
        row.branchId,
        EXPENSE_READ_PERMISSIONS,
        EXPENSE_READ_ERROR,
      );
      return serializeExpense(row);
    });
  }

  async createExpense(
    principal: StaffTenantContext,
    idempotencyKey: string,
    input: {
      readonly branchId: string;
      readonly categoryId: string;
      readonly paymentMethod: ExpensePaymentMethodValue;
      readonly amount: string;
      readonly incurredAt: string;
      readonly description?: string;
      readonly attachmentId?: string;
    },
  ): Promise<IdempotentExecutionResult<SerializedExpense>> {
    assertBranchAccess(principal, input.branchId);
    const incurredAt = validateExpenseIncurredAt(new Date(input.incurredAt));
    const description = input.description?.trim() ? input.description.trim() : null;

    return this.unitOfWork.runInTenantTransaction(principal, async () =>
      this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: "POST /api/v1/expenses",
        idempotencyKey,
        payload: {
          branchId: input.branchId,
          categoryId: input.categoryId,
          paymentMethod: input.paymentMethod,
          amount: input.amount.trim(),
          incurredAt: incurredAt.toISOString(),
          description,
          attachmentId: input.attachmentId ?? null,
        },
        successStatusCode: 201,
        work: async () => {
          await this.settingsFacade?.assertPaymentMethodEnabledInCurrentTx(input.paymentMethod);
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            input.branchId,
            incurredAt,
          );
          const currencyScale = await this.expenseRepo.getTenantCurrencyScale(principal.tenantId);
          const normalizedAmount = normalizeExpenseAmount(input.amount, currencyScale);

          const branch = await this.expenseRepo.findBranchSnapshot(
            principal.tenantId,
            input.branchId,
          );
          if (!branch || !branch.isActive || branch.archivedAt !== null) {
            throw new ValidationDomainError(
              "Selected branch does not exist or is inactive.",
              "INVALID_BRANCH",
            );
          }

          const category = await this.expenseRepo.findCategoryById(
            principal.tenantId,
            input.categoryId,
          );
          if (!category || !category.isActive || category.archivedAt !== null) {
            throw new ValidationDomainError(
              "Selected expense category does not exist or is inactive/archived.",
              "INVALID_EXPENSE_CATEGORY",
            );
          }

          if (input.attachmentId) {
            await this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
              principal.tenantId,
              input.attachmentId,
              "EXPENSE",
            );
          }

          const cashierSessionId =
            input.paymentMethod === "CASH"
              ? (
                  await this.cashFacade.resolveCashContextInCurrentTx(principal, input.branchId, {
                    mustBeInDrawer: false,
                    occurredAt: incurredAt,
                  })
                ).cashierSessionId
              : null;

          const expenseNumber = await this.numberSequences.nextSequenceNumber(
            principal.tenantId,
            "EXPENSE",
            input.branchId,
          );

          const created = await this.expenseRepo.createExpense({
            id: uuidv7(),
            tenantId: principal.tenantId,
            branchId: input.branchId,
            categoryId: input.categoryId,
            expenseNumber,
            paymentMethod: input.paymentMethod,
            cashierSessionId,
            amount: normalizedAmount,
            incurredAt,
            description,
            attachmentId: input.attachmentId ?? null,
            idempotencyKey,
            createdById: principal.actorId,
          });

          if (cashierSessionId) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId,
              branchId: input.branchId,
              movementType: "CASH_EXPENSE",
              amount: created.amount,
              sourceType: "EXPENSE",
              sourceId: created.id,
              occurredAt: incurredAt,
              reason: description,
            });
          }

          await this.accountingFacade?.postExpenseInCurrentTx({
            tenantId: principal.tenantId,
            branchId: created.branchId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            expenseId: created.id,
            expenseNumber: created.expenseNumber,
            categoryName: created.categoryName,
            paymentMethod: created.paymentMethod,
            amount: created.amount,
            entryDate: created.incurredAt,
          });

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "EXPENSE_CREATED",
            entityType: "EXPENSE",
            entityId: created.id,
            newValues: { ...serializeExpense(created) },
            requestId: principal.requestId,
          });

          return serializeExpense(created);
        },
      }),
    );
  }

  async voidExpense(
    principal: StaffTenantContext,
    id: string,
    idempotencyKey: string,
    rawReason: string,
  ): Promise<IdempotentExecutionResult<SerializedExpense>> {
    const reason = normalizeExpenseVoidReason(rawReason);

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const preCheck = await this.expenseRepo.findExpenseById(principal.tenantId, id);
      if (!preCheck) {
        throw new NotFoundDomainError(`Expense "${id}" not found.`, "EXPENSE_NOT_FOUND");
      }
      assertBranchAccess(principal, preCheck.branchId);

      return this.idempotency.executeIdempotent({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        endpoint: `POST /api/v1/expenses/${id}/void`,
        idempotencyKey,
        payload: { id, reason },
        successStatusCode: 200,
        work: async () => {
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            preCheck.incurredAt,
          );
          await this.cashFacade.assertBusinessDateOpenInCurrentTx(
            principal.tenantId,
            preCheck.branchId,
            new Date(),
          );
          const locked = await this.expenseRepo.lockExpenseById(principal.tenantId, id);
          if (!locked) {
            throw new NotFoundDomainError(`Expense "${id}" not found.`, "EXPENSE_NOT_FOUND");
          }
          assertBranchAccess(principal, locked.branchId);
          if (locked.status === "VOIDED") {
            throw new ConflictDomainError(
              `Expense "${locked.expenseNumber}" has already been voided.`,
              "EXPENSE_ALREADY_VOIDED",
            );
          }

          if (locked.cashierSessionId) {
            const sessionStillOpen = await this.cashFacade.isSessionOpenInCurrentTx(
              principal.tenantId,
              locked.cashierSessionId,
            );
            if (!sessionStillOpen) {
              throw new ConflictDomainError(
                "Cannot void a drawer-funded cash expense after its cashier session has closed.",
                "CASHIER_SESSION_ALREADY_CLOSED",
              );
            }
          }

          const voidedAt = new Date();
          const voided = await this.expenseRepo.voidExpense({
            tenantId: principal.tenantId,
            id: locked.id,
            voidedAt,
            voidedById: principal.actorId,
            voidReason: reason,
          });

          if (locked.cashierSessionId) {
            await this.cashFacade.postCashMovementInCurrentTx(principal, {
              cashierSessionId: locked.cashierSessionId,
              branchId: locked.branchId,
              movementType: "OTHER_CASH_IN",
              amount: locked.amount,
              sourceType: "EXPENSE_VOID",
              sourceId: voided.id,
              occurredAt: voidedAt,
              reason: `Voided expense ${locked.expenseNumber}: ${reason}`,
            });
          }

          await this.accountingFacade?.reverseSourceEntryInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            requestId: principal.requestId,
            originalSourceType: "EXPENSE",
            originalSourceId: voided.id,
            reversalSourceType: "EXPENSE_VOID",
            reversalDate: voidedAt,
            referenceNo: voided.expenseNumber,
            reason,
          });

          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: "EXPENSE_VOIDED",
            entityType: "EXPENSE",
            entityId: voided.id,
            oldValues: { status: locked.status },
            newValues: { status: voided.status, voidReason: voided.voidReason },
            requestId: principal.requestId,
          });

          return serializeExpense(voided);
        },
      });
    });
  }

  async attachReceipt(
    principal: StaffTenantContext,
    id: string,
    attachmentId: string,
  ): Promise<SerializedExpense> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const locked = await this.expenseRepo.lockExpenseById(principal.tenantId, id);
      if (!locked) {
        throw new NotFoundDomainError(`Expense "${id}" not found.`, "EXPENSE_NOT_FOUND");
      }
      assertBranchAccess(principal, locked.branchId);

      if (locked.status === "VOIDED") {
        throw new ConflictDomainError(
          "Cannot attach a receipt to a voided expense.",
          "EXPENSE_VOIDED",
        );
      }
      if (locked.attachmentId !== null) {
        throw new ConflictDomainError(
          "This expense already has a linked receipt attachment.",
          "EXPENSE_ATTACHMENT_ALREADY_SET",
        );
      }

      await this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
        principal.tenantId,
        attachmentId,
        "EXPENSE",
      );

      const updated = await this.expenseRepo.attachReceiptToExpense({
        tenantId: principal.tenantId,
        id: locked.id,
        attachmentId,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "EXPENSE_ATTACHMENT_LINKED",
        entityType: "EXPENSE",
        entityId: updated.id,
        newValues: { attachmentId: updated.attachmentId },
        requestId: principal.requestId,
      });

      return serializeExpense(updated);
    });
  }
}
