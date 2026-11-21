import { Inject, Injectable } from "@nestjs/common";
import { normalizeBilingualText, normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  SUPPLIER_REPOSITORY_PORT,
  type ListSuppliersFilter,
  type SupplierRecord,
  type SupplierRepositoryPort,
} from "../domain/supplier.repository.js";

function normalizeNullableTrimmed(value: string | null | undefined): string | null {
  if (value === undefined || value === null) {
    return null;
  }
  const trimmed = value.trim();
  return trimmed.length > 0 ? trimmed : null;
}

function normalizeNullableEmail(value: string | null | undefined): string | null {
  const trimmed = normalizeNullableTrimmed(value);
  return trimmed ? trimmed.toLowerCase() : null;
}

@Injectable()
export class SuppliersService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(SUPPLIER_REPOSITORY_PORT) private readonly supplierRepo: SupplierRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listSuppliers(
    principal: StaffTenantContext,
    filter: Omit<ListSuppliersFilter, "allowedBranchIds">,
  ) {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const result = await this.supplierRepo.list({
        ...filter,
        allowedBranchIds: principal.allowedBranchIds,
      });
      return {
        data: result.items,
        meta: buildPaginationMeta(filter.page, filter.limit, result.totalItems),
      };
    });
  }

  async getSupplier(principal: StaffTenantContext, supplierId: string): Promise<SupplierRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const supplier = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!supplier) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }
      return supplier;
    });
  }

  async createSupplier(
    principal: StaffTenantContext,
    input: {
      readonly code: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly paymentTermsDays?: number;
    },
  ): Promise<SupplierRecord> {
    const code = input.code.trim().toUpperCase();
    const name = normalizeBilingualText(input.name);
    if (!code) {
      throw new ValidationDomainError("Supplier code is required.", "INVALID_SUPPLIER_CODE");
    }
    const paymentTermsDays = input.paymentTermsDays ?? 0;
    if (!Number.isInteger(paymentTermsDays) || paymentTermsDays < 0) {
      throw new ValidationDomainError(
        "paymentTermsDays must be a non-negative integer.",
        "INVALID_PAYMENT_TERMS",
      );
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const created = await this.supplierRepo.create({
        id: uuidv7(),
        tenantId: principal.tenantId,
        code,
        name,
        nameSecondary: normalizeOptionalBilingualText(input.nameSecondary) ?? null,
        phone: normalizeNullableTrimmed(input.phone),
        email: normalizeNullableEmail(input.email),
        address: normalizeNullableTrimmed(input.address),
        paymentTermsDays,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_CREATED",
        entityType: "SUPPLIER",
        entityId: created.id,
        newValues: {
          code: created.code,
          name: created.name,
          nameSecondary: created.nameSecondary,
          paymentTermsDays: created.paymentTermsDays,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateSupplier(
    principal: StaffTenantContext,
    supplierId: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly paymentTermsDays?: number;
      readonly isActive?: boolean;
    },
  ): Promise<SupplierRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!existing) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }

      if (
        patch.paymentTermsDays !== undefined &&
        (!Number.isInteger(patch.paymentTermsDays) || patch.paymentTermsDays < 0)
      ) {
        throw new ValidationDomainError(
          "paymentTermsDays must be a non-negative integer.",
          "INVALID_PAYMENT_TERMS",
        );
      }

      const nextArchivedAt =
        patch.isActive === undefined ? undefined : patch.isActive ? null : new Date();

      const updated = await this.supplierRepo.update(
        existing.id,
        {
          ...(patch.code !== undefined ? { code: patch.code.trim().toUpperCase() } : {}),
          ...(patch.name !== undefined ? { name: normalizeBilingualText(patch.name) } : {}),
          ...(patch.nameSecondary !== undefined
            ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
            : {}),
          ...(patch.phone !== undefined ? { phone: normalizeNullableTrimmed(patch.phone) } : {}),
          ...(patch.email !== undefined ? { email: normalizeNullableEmail(patch.email) } : {}),
          ...(patch.address !== undefined
            ? { address: normalizeNullableTrimmed(patch.address) }
            : {}),
          ...(patch.paymentTermsDays !== undefined
            ? { paymentTermsDays: patch.paymentTermsDays }
            : {}),
          ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
          ...(nextArchivedAt !== undefined ? { archivedAt: nextArchivedAt } : {}),
        },
        principal.allowedBranchIds,
      );

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_UPDATED",
        entityType: "SUPPLIER",
        entityId: updated.id,
        oldValues: {
          code: existing.code,
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          paymentTermsDays: existing.paymentTermsDays,
          isActive: existing.isActive,
        },
        newValues: {
          code: updated.code,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          paymentTermsDays: updated.paymentTermsDays,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }
}
