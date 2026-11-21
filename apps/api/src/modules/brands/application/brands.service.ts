import { Inject, Injectable } from "@nestjs/common";
import { normalizeBilingualText, normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  BRAND_REPOSITORY_PORT,
  type BrandRecord,
  type BrandRepositoryPort,
} from "../domain/brand.repository.js";

@Injectable()
export class BrandsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(BRAND_REPOSITORY_PORT) private readonly brandRepo: BrandRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listBrands(
    principal: StaffTenantContext,
    filter: { readonly includeArchived: boolean; readonly search?: string },
  ): Promise<readonly BrandRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, () => this.brandRepo.listAll(filter));
  }

  async createBrand(
    principal: StaffTenantContext,
    input: { readonly name: string; readonly nameSecondary?: string | null },
  ): Promise<BrandRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const created = await this.brandRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        name: normalizeBilingualText(input.name),
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        isActive: true,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "BRAND_CREATED",
        entityType: "BRAND",
        entityId: created.id,
        newValues: { name: created.name, nameSecondary: created.nameSecondary },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateBrand(
    principal: StaffTenantContext,
    brandId: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly isActive?: boolean;
    },
  ): Promise<BrandRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.brandRepo.findById(brandId);
      if (!existing) {
        throw new NotFoundDomainError(`Brand "${brandId}" not found.`, "BRAND_NOT_FOUND");
      }

      const nextArchivedAt =
        patch.isActive === undefined ? undefined : patch.isActive ? null : new Date();

      const updated = await this.brandRepo.update(existing.id, {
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
        action: "BRAND_UPDATED",
        entityType: "BRAND",
        entityId: updated.id,
        oldValues: {
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          isActive: existing.isActive,
        },
        newValues: {
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
