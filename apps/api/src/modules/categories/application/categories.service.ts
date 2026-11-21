import { Inject, Injectable } from "@nestjs/common";
import { normalizeBilingualText, normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  CATEGORY_REPOSITORY_PORT,
  type CategoryRecord,
  type CategoryRepositoryPort,
} from "../domain/category.repository.js";

@Injectable()
export class CategoriesService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(CATEGORY_REPOSITORY_PORT) private readonly categoryRepo: CategoryRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listCategories(
    principal: StaffTenantContext,
    filter: { readonly includeArchived: boolean; readonly search?: string },
  ): Promise<readonly CategoryRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () =>
      this.categoryRepo.listAll(filter),
    );
  }

  async createCategory(
    principal: StaffTenantContext,
    input: {
      readonly parentId?: string | null;
      readonly name: string;
      readonly nameSecondary?: string | null;
    },
  ): Promise<CategoryRecord> {
    const parentId = input.parentId ?? null;
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      if (parentId) {
        const parent = await this.categoryRepo.findById(parentId);
        if (!parent || !parent.isActive || parent.archivedAt !== null) {
          throw new ValidationDomainError(
            "Selected parent category does not exist or is archived.",
            "INVALID_PARENT_CATEGORY",
          );
        }
      }

      const created = await this.categoryRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        parentId,
        name: normalizeBilingualText(input.name),
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        isActive: true,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CATEGORY_CREATED",
        entityType: "CATEGORY",
        entityId: created.id,
        newValues: {
          name: created.name,
          nameSecondary: created.nameSecondary,
          parentId: created.parentId,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateCategory(
    principal: StaffTenantContext,
    categoryId: string,
    patch: {
      readonly parentId?: string | null;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
    },
  ): Promise<CategoryRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.categoryRepo.findById(categoryId);
      if (!existing) {
        throw new NotFoundDomainError(`Category "${categoryId}" not found.`, "CATEGORY_NOT_FOUND");
      }

      if (patch.parentId !== undefined && patch.parentId !== null) {
        if (patch.parentId === categoryId) {
          throw new ValidationDomainError(
            "A category cannot be its own parent.",
            "CATEGORY_CYCLE_DETECTED",
          );
        }

        const all = await this.categoryRepo.listAll({ includeArchived: true });
        const byId = new Map(all.map((cat) => [cat.id, cat]));
        const parent = byId.get(patch.parentId);
        if (!parent || !parent.isActive || parent.archivedAt !== null) {
          throw new ValidationDomainError(
            "Target parent category does not exist or is archived.",
            "INVALID_PARENT_CATEGORY",
          );
        }

        let cursor: string | null = parent.parentId;
        while (cursor !== null) {
          if (cursor === categoryId) {
            throw new ValidationDomainError(
              "Category hierarchy cycle detected.",
              "CATEGORY_CYCLE_DETECTED",
            );
          }
          cursor = byId.get(cursor)?.parentId ?? null;
        }
      }

      const nextArchivedAt =
        patch.isActive === undefined ? undefined : patch.isActive ? null : new Date();

      const updated = await this.categoryRepo.update(existing.id, {
        ...(patch.parentId !== undefined ? { parentId: patch.parentId } : {}),
        ...(patch.name !== undefined ? { name: normalizeBilingualText(patch.name) } : {}),
        ...(patch.nameSecondary !== undefined
          ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
        ...(nextArchivedAt !== undefined ? { archivedAt: nextArchivedAt } : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "CATEGORY_UPDATED",
        entityType: "CATEGORY",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          parentId: existing.parentId,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          parentId: updated.parentId,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
