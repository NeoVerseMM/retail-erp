import { Inject, Injectable } from "@nestjs/common";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  type PaginatedResponse,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  BRANCH_REPOSITORY_PORT,
  type BranchLinkedUsageSummary,
  type BranchRecord,
  type BranchRepositoryPort,
} from "../domain/branch.repository.js";

function isBranchAccessible(principal: StaffTenantContext, branchId: string): boolean {
  if (!principal.allowedBranchIds) {
    return true;
  }
  return principal.allowedBranchIds.includes(branchId);
}

function describeBranchUsage(usage: BranchLinkedUsageSummary): string[] {
  const areas: string[] = [];
  if (usage.inventoryBalances + usage.inventoryMovements + usage.stockAdjustments > 0) {
    areas.push("inventory records");
  }
  if (usage.sales + usage.invoices + usage.salesReturns + usage.discountOverrideApprovals > 0) {
    areas.push("sales or invoices");
  }
  if (usage.payments > 0) {
    areas.push("customer payments");
  }
  if (usage.purchases > 0) {
    areas.push("purchases");
  }
  if (usage.expenses > 0) {
    areas.push("expenses");
  }
  if (usage.roleAssignments > 0) {
    areas.push("staff role assignments");
  }
  if (usage.numberSequences > 0) {
    areas.push("document number sequences");
  }
  return areas;
}

@Injectable()
export class BranchesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(BRANCH_REPOSITORY_PORT) private readonly branchRepo: BranchRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listBranches(
    principal: StaffTenantContext,
    filter: {
      readonly isActive?: boolean;
      readonly search?: string;
      readonly page: number;
      readonly limit: number;
      readonly sortOrder: "asc" | "desc";
    },
  ): Promise<PaginatedResponse<BranchRecord>> {
    const { items, totalItems } = await this.unitOfWork.runInTenantTransaction(principal, () =>
      this.branchRepo.listPaginated({
        allowedBranchIds: principal.allowedBranchIds,
        isActive: filter.isActive,
        search: filter.search,
        page: filter.page,
        limit: filter.limit,
        sortOrder: filter.sortOrder,
      }),
    );

    return {
      data: items,
      meta: buildPaginationMeta(filter.page, filter.limit, totalItems),
    };
  }

  async getBranch(principal: StaffTenantContext, branchId: string): Promise<BranchRecord> {
    if (!isBranchAccessible(principal, branchId)) {
      throw new NotFoundDomainError(`Branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
    }

    const branch = await this.unitOfWork.runInTenantTransaction(principal, () =>
      this.branchRepo.findById(branchId),
    );
    if (!branch) {
      throw new NotFoundDomainError(`Branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
    }
    return branch;
  }

  private async assertBranchQuotaAvailable(
    tenantId: string,
    maxBranches: number | null,
  ): Promise<void> {
    if (maxBranches === null) {
      throw new ForbiddenDomainError(
        "An active subscription plan is required to create or reactivate branches.",
        "SUBSCRIPTION_INACTIVE",
      );
    }
    const activeBranchCount = await this.branchRepo.countActiveBranches(tenantId);
    if (activeBranchCount >= maxBranches) {
      throw new ValidationDomainError(
        `Active subscription plan branch limit (${maxBranches}) reached.`,
        "PLAN_BRANCH_LIMIT_REACHED",
      );
    }
  }

  async createBranch(
    principal: StaffTenantContext,
    input: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly address?: string | null;
      readonly phone?: string | null;
      readonly isDefault: boolean;
      readonly isActive: boolean;
    },
  ): Promise<BranchRecord> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Branch-scoped users cannot create new shop branches.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    if (input.isDefault && !input.isActive) {
      throw new ValidationDomainError(
        "Default branch must be active.",
        "DEFAULT_BRANCH_MUST_BE_ACTIVE",
      );
    }

    // Query Platform DB before opening the Business DB interactive transaction (never cross DB txs).
    const maxBranches = await this.branchRepo.getSubscriptionMaxBranches(principal.tenantId);

    const normalizedCode = input.code.trim().toUpperCase();
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.assertBranchQuotaAvailable(principal.tenantId, maxBranches);

      if (input.isDefault) {
        await this.branchRepo.clearDefaultBranch();
      }

      const created = await this.branchRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        code: normalizedCode,
        name: normalizeBilingualText(input.name),
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        address: input.address?.trim() ?? null,
        phone: input.phone?.trim() ?? null,
        isDefault: input.isDefault,
        isActive: input.isActive,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "BRANCH_CREATED",
        entityType: "BRANCH",
        entityId: created.id,
        newValues: {
          code: created.code,
          name: created.name,
          nameSecondary: created.nameSecondary,
          isDefault: created.isDefault,
          isActive: created.isActive,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateBranch(
    principal: StaffTenantContext,
    branchId: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly address?: string | null;
      readonly phone?: string | null;
      readonly isDefault?: boolean;
      readonly isActive?: boolean;
    },
  ): Promise<BranchRecord> {
    if (!isBranchAccessible(principal, branchId)) {
      throw new NotFoundDomainError(`Branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
    }

    if (patch.isDefault === true && principal.allowedBranchIds !== undefined) {
      throw new ForbiddenDomainError(
        "Unrestricted tenant-wide access is required to change the default branch.",
        "BRANCH_ACCESS_DENIED",
      );
    }

    // Query Platform DB before opening the Business DB interactive transaction when reactivation is requested.
    const maxBranches =
      patch.isActive === true
        ? await this.branchRepo.getSubscriptionMaxBranches(principal.tenantId)
        : null;

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.branchRepo.findById(branchId);
      if (!existing) {
        throw new NotFoundDomainError(`Branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
      }

      if (existing.isDefault && patch.isActive === false) {
        throw new ValidationDomainError(
          "Cannot deactivate the default branch. Assign another default branch first.",
          "DEFAULT_BRANCH_CANNOT_DEACTIVATE",
        );
      }

      if (
        patch.isDefault === true &&
        (patch.isActive === false || (!existing.isActive && patch.isActive !== true))
      ) {
        throw new ValidationDomainError(
          "Inactive branch cannot be marked as default.",
          "DEFAULT_BRANCH_MUST_BE_ACTIVE",
        );
      }

      const isReactivating =
        patch.isActive === true && (!existing.isActive || existing.archivedAt !== null);
      if (isReactivating) {
        await this.assertBranchQuotaAvailable(principal.tenantId, maxBranches);
      }

      if (patch.isDefault === true) {
        await this.branchRepo.clearDefaultBranch(existing.id);
      }

      const updated = await this.branchRepo.update(existing.id, {
        ...(patch.name !== undefined ? { name: normalizeBilingualText(patch.name) } : {}),
        ...(patch.nameSecondary !== undefined
          ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
          : {}),
        ...(patch.address !== undefined ? { address: patch.address?.trim() ?? null } : {}),
        ...(patch.phone !== undefined ? { phone: patch.phone?.trim() ?? null } : {}),
        ...(patch.isDefault !== undefined ? { isDefault: patch.isDefault } : {}),
        ...(patch.isActive !== undefined
          ? {
              isActive: patch.isActive,
              archivedAt: patch.isActive ? null : (existing.archivedAt ?? new Date()),
            }
          : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "BRANCH_UPDATED",
        entityType: "BRANCH",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          address: existing.address,
          phone: existing.phone,
          isDefault: existing.isDefault,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          address: updated.address,
          phone: updated.phone,
          isDefault: updated.isDefault,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }

  async deleteBranch(principal: StaffTenantContext, branchId: string): Promise<void> {
    if (principal.allowedBranchIds) {
      throw new ForbiddenDomainError(
        "Branch-scoped users cannot delete shop branches.",
        "BRANCH_SCOPE_RESTRICTED",
      );
    }

    await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.branchRepo.findById(branchId);
      if (!existing) {
        throw new NotFoundDomainError(`Branch "${branchId}" not found.`, "BRANCH_NOT_FOUND");
      }

      if (existing.isDefault) {
        throw new ValidationDomainError(
          "Cannot delete the default branch. Assign another active branch as default first.",
          "DEFAULT_BRANCH_CANNOT_DELETE",
        );
      }

      const usage = await this.branchRepo.countLinkedUsage(existing.id);
      const blockingAreas = describeBranchUsage(usage);
      if (blockingAreas.length > 0) {
        throw new ConflictDomainError(
          `Cannot delete branch "${existing.code}" because it has linked ${blockingAreas.join(", ")}. Deactivate the branch instead to preserve historical records.`,
          "BRANCH_IN_USE",
        );
      }

      await this.branchRepo.deleteById(existing.id);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "BRANCH_DELETED",
        entityType: "BRANCH",
        entityId: existing.id,
        oldValues: {
          code: existing.code,
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          address: existing.address,
          phone: existing.phone,
          isDefault: existing.isDefault,
          isActive: existing.isActive,
        },
        newValues: null,
        requestId: principal.requestId,
      });
    });
  }
}
