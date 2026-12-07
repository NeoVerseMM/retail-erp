import { Inject, Injectable, Optional } from "@nestjs/common";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundCost,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess } from "../../../common/domain/branch-scope.js";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { SettingsFacade } from "../../settings/application/settings.facade.js";
import {
  buildSupplierStatement,
  parseStatementDateBounds,
  type SupplierStatementReport,
} from "../domain/supplier-statement.calculator.js";
import {
  SUPPLIER_REPOSITORY_PORT,
  type ListSuppliersFilter,
  type SupplierProductRecord,
  type SupplierRecord,
  type SupplierRepositoryPort,
} from "../domain/supplier.repository.js";

function normalizeNullableCost4(raw: string | null | undefined): string | null {
  if (raw === undefined || raw === null) {
    return null;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return null;
  }
  try {
    const dec = toDecimal(trimmed);
    if (!dec.isFinite() || dec.isNegative()) {
      throw new Error("negative");
    }
    const rounded = roundCost(dec, 4);
    if (!dec.equals(toDecimal(rounded))) {
      throw new ValidationDomainError(
        "lastPurchasePrice cannot have more than 4 fractional digits.",
        "INVALID_PURCHASE_PRICE",
      );
    }
    return rounded;
  } catch (error) {
    if (error instanceof ValidationDomainError) {
      throw error;
    }
    throw new ValidationDomainError(
      "lastPurchasePrice must be a non-negative decimal with up to 4 fractional digits.",
      "INVALID_PURCHASE_PRICE",
    );
  }
}

function normalizeLeadTimeDays(value: number | null | undefined): number | null {
  if (value === undefined || value === null) {
    return null;
  }
  if (!Number.isInteger(value) || value < 0) {
    throw new ValidationDomainError(
      "leadTimeDays must be a non-negative integer.",
      "INVALID_LEAD_TIME",
    );
  }
  return value;
}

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
    @Optional() private readonly settingsFacade?: SettingsFacade,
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

  async listSupplierProducts(
    principal: StaffTenantContext,
    supplierId: string,
  ): Promise<readonly SupplierProductRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const supplier = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!supplier) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }
      return this.supplierRepo.listSupplierProducts(supplier.id);
    });
  }

  async upsertSupplierProduct(
    principal: StaffTenantContext,
    supplierId: string,
    input: {
      readonly productId: string;
      readonly supplierProductCode?: string | null;
      readonly lastPurchasePrice?: string | null;
      readonly isPreferred?: boolean;
      readonly leadTimeDays?: number | null;
      readonly isActive?: boolean;
    },
  ): Promise<SupplierProductRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const supplier = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!supplier) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }

      const saved = await this.supplierRepo.upsertSupplierProduct({
        id: uuidv7(),
        tenantId: principal.tenantId,
        supplierId: supplier.id,
        productId: input.productId,
        supplierProductCode: normalizeNullableTrimmed(input.supplierProductCode),
        lastPurchasePrice: normalizeNullableCost4(input.lastPurchasePrice),
        isPreferred: input.isPreferred ?? false,
        leadTimeDays: normalizeLeadTimeDays(input.leadTimeDays),
        isActive: input.isActive ?? true,
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_PRODUCT_LINKED",
        entityType: "SUPPLIER_PRODUCT",
        entityId: saved.id,
        newValues: {
          supplierId: saved.supplierId,
          productId: saved.productId,
          supplierProductCode: saved.supplierProductCode,
          lastPurchasePrice: saved.lastPurchasePrice,
          isPreferred: saved.isPreferred,
          leadTimeDays: saved.leadTimeDays,
        },
        requestId: principal.requestId,
      });

      return saved;
    });
  }

  async updateSupplierProduct(
    principal: StaffTenantContext,
    supplierId: string,
    productId: string,
    patch: {
      readonly supplierProductCode?: string | null;
      readonly lastPurchasePrice?: string | null;
      readonly isPreferred?: boolean;
      readonly leadTimeDays?: number | null;
      readonly isActive?: boolean;
    },
  ): Promise<SupplierProductRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const supplier = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!supplier) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }

      const existing = await this.supplierRepo.findSupplierProduct(supplier.id, productId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Supplier product link (${supplierId}, ${productId}) not found.`,
          "SUPPLIER_PRODUCT_NOT_FOUND",
        );
      }

      const updated = await this.supplierRepo.updateSupplierProduct(supplier.id, productId, {
        ...(patch.supplierProductCode !== undefined
          ? { supplierProductCode: normalizeNullableTrimmed(patch.supplierProductCode) }
          : {}),
        ...(patch.lastPurchasePrice !== undefined
          ? { lastPurchasePrice: normalizeNullableCost4(patch.lastPurchasePrice) }
          : {}),
        ...(patch.isPreferred !== undefined ? { isPreferred: patch.isPreferred } : {}),
        ...(patch.leadTimeDays !== undefined
          ? { leadTimeDays: normalizeLeadTimeDays(patch.leadTimeDays) }
          : {}),
        ...(patch.isActive !== undefined ? { isActive: patch.isActive } : {}),
      });

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_PRODUCT_UPDATED",
        entityType: "SUPPLIER_PRODUCT",
        entityId: updated.id,
        oldValues: {
          supplierProductCode: existing.supplierProductCode,
          lastPurchasePrice: existing.lastPurchasePrice,
          isPreferred: existing.isPreferred,
          leadTimeDays: existing.leadTimeDays,
          isActive: existing.isActive,
        },
        newValues: {
          supplierProductCode: updated.supplierProductCode,
          lastPurchasePrice: updated.lastPurchasePrice,
          isPreferred: updated.isPreferred,
          leadTimeDays: updated.leadTimeDays,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }

  async deleteSupplierProduct(
    principal: StaffTenantContext,
    supplierId: string,
    productId: string,
  ): Promise<void> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const supplier = await this.supplierRepo.findById(supplierId, principal.allowedBranchIds);
      if (!supplier) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }

      const existing = await this.supplierRepo.findSupplierProduct(supplier.id, productId);
      if (!existing) {
        throw new NotFoundDomainError(
          `Supplier product link (${supplierId}, ${productId}) not found.`,
          "SUPPLIER_PRODUCT_NOT_FOUND",
        );
      }

      await this.supplierRepo.deleteSupplierProduct(supplier.id, productId);

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "SUPPLIER_PRODUCT_UNLINKED",
        entityType: "SUPPLIER_PRODUCT",
        entityId: existing.id,
        oldValues: {
          supplierId: existing.supplierId,
          productId: existing.productId,
        },
        requestId: principal.requestId,
      });
    });
  }

  async getSupplierStatement(
    principal: StaffTenantContext,
    supplierId: string,
    query: { readonly branchId?: string; readonly fromDate?: string; readonly toDate?: string },
  ): Promise<SupplierStatementReport> {
    if (query.branchId) {
      assertBranchAccess(principal, query.branchId);
    }

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const bounds = parseStatementDateBounds(query.fromDate, query.toDate);
      const source = await this.supplierRepo.getStatementData({
        tenantId: principal.tenantId,
        supplierId,
        branchId: query.branchId,
        allowedBranchIds: principal.allowedBranchIds,
        from: bounds.from,
        to: bounds.to,
      });
      if (!source) {
        throw new NotFoundDomainError(`Supplier "${supplierId}" not found.`, "SUPPLIER_NOT_FOUND");
      }
      const configuredMethods = this.settingsFacade
        ? await this.settingsFacade.getPaymentMethodsInCurrentTx()
        : [];
      const customLabels = new Map(
        configuredMethods
          .filter((m) => m.label.trim().length > 0)
          .map((m) => [m.method, m.label.trim()]),
      );
      return buildSupplierStatement(source, query.fromDate, query.toDate, "UTC", customLabels);
    });
  }
}
