import { Inject, Injectable } from "@nestjs/common";
import {
  CONVERSION_FACTOR_SCALE,
  QUANTITY_SCALE,
  compareDecimal,
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundConversionFactor,
  roundMoney,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  buildPaginationMeta,
  parseOptionalUpdatedSince,
} from "../../../common/application/pagination.helper.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { assertBranchAccess } from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  PRODUCT_REPOSITORY_PORT,
  type ListProductsFilter,
  type ProductConversionRecord,
  type ProductDetailRecord,
  type ProductLookupResult,
  type ProductRepositoryPort,
  type ProductSummaryRecord,
  type ProductSupplierLinkRecord,
  type UnitConversionInput,
} from "../domain/product.repository.js";

function normalizeMoney2(raw: string, fieldName: string): string {
  try {
    const decimal = toDecimal(raw);
    if (!decimal.isFinite() || decimal.isNegative()) {
      throw new Error("negative");
    }
    const rounded = roundMoney(decimal, 2);
    if (!decimal.equals(toDecimal(rounded))) {
      throw new ValidationDomainError(
        `${fieldName} cannot have more than 2 fractional digits.`,
        "INVALID_MONEY_AMOUNT",
      );
    }
    return rounded;
  } catch (error) {
    if (error instanceof ValidationDomainError) {
      throw error;
    }
    throw new ValidationDomainError(
      `${fieldName} must be a valid non-negative decimal amount.`,
      "INVALID_MONEY_AMOUNT",
    );
  }
}

function normalizeQuantity4(raw: string, fieldName: string): string {
  try {
    const decimal = toDecimal(raw);
    if (!decimal.isFinite() || decimal.isNegative()) {
      throw new Error("negative");
    }
    const rounded = roundQuantity(decimal, QUANTITY_SCALE);
    if (!decimal.equals(toDecimal(rounded))) {
      throw new ValidationDomainError(
        `${fieldName} cannot have more than ${QUANTITY_SCALE} fractional digits.`,
        "INVALID_QUANTITY",
      );
    }
    return rounded;
  } catch (error) {
    if (error instanceof ValidationDomainError) {
      throw error;
    }
    throw new ValidationDomainError(
      `${fieldName} must be a valid non-negative quantity.`,
      "INVALID_QUANTITY",
    );
  }
}

function normalizeTaxRate(raw: string): string {
  try {
    const rounded = roundMoney(toDecimal(raw), 2);
    if (compareDecimal(rounded, "0") < 0 || compareDecimal(rounded, "100") > 0) {
      throw new Error("out of range");
    }
    return rounded;
  } catch {
    throw new ValidationDomainError("taxRate must be between 0.00 and 100.00.", "INVALID_TAX_RATE");
  }
}

@Injectable()
export class ProductsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(PRODUCT_REPOSITORY_PORT) private readonly productRepo: ProductRepositoryPort,
    private readonly attachmentsFacade: AttachmentsFacade,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async listProducts(
    principal: StaffTenantContext,
    filter: Omit<ListProductsFilter, "updatedSince"> & { readonly updatedSince?: string | Date },
  ) {
    const { updatedSince: rawUpdatedSince, ...restFilter } = filter;
    const updatedSince = parseOptionalUpdatedSince(rawUpdatedSince);
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const serverTime = new Date();
      const result = await this.productRepo.list({
        ...restFilter,
        ...(updatedSince !== undefined ? { updatedSince } : {}),
      });
      return {
        data: result.items as readonly ProductSummaryRecord[],
        meta: buildPaginationMeta(filter.page, filter.limit, result.totalItems, { serverTime }),
      };
    });
  }

  async lookupProducts(
    principal: StaffTenantContext,
    input: { readonly code: string; readonly branchId?: string; readonly limit?: number },
  ): Promise<ProductLookupResult> {
    if (input.branchId) {
      assertBranchAccess(principal, input.branchId);
    }
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      return this.productRepo.lookupByCode({
        code: input.code,
        branchId: input.branchId,
        limit: input.limit,
      });
    });
  }

  async getProduct(principal: StaffTenantContext, productId: string): Promise<ProductDetailRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const product = await this.productRepo.findDetailById(productId, principal.allowedBranchIds);
      if (!product) {
        throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
      }
      return product;
    });
  }

  async createProduct(
    principal: StaffTenantContext,
    input: {
      readonly sku: string;
      readonly barcode?: string | null;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly categoryId?: string | null;
      readonly brandId?: string | null;
      readonly baseUnitId: string;
      readonly attachmentId?: string | null;
      readonly defaultSellingPrice: string;
      readonly taxRate?: string;
      readonly isTaxExempt?: boolean;
      readonly reorderLevel?: string;
    },
  ): Promise<ProductDetailRecord> {
    const sku = input.sku.trim();
    const barcode = input.barcode?.trim() ? input.barcode.trim() : null;
    const name = normalizeBilingualText(input.name);
    const nameSecondary = normalizeOptionalBilingualText(input.nameSecondary) ?? null;
    const defaultSellingPrice = normalizeMoney2(input.defaultSellingPrice, "defaultSellingPrice");
    const taxRate = input.taxRate !== undefined ? normalizeTaxRate(input.taxRate) : "0.00";
    const reorderLevel =
      input.reorderLevel !== undefined
        ? normalizeQuantity4(input.reorderLevel, "reorderLevel")
        : "0.0";

    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      await this.productRepo.assertReferencesValid({
        categoryId: input.categoryId ?? null,
        brandId: input.brandId ?? null,
        baseUnitId: input.baseUnitId,
      });

      if (input.attachmentId) {
        await this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
          principal.tenantId,
          input.attachmentId,
          "PRODUCT",
        );
      }

      const created = await this.productRepo.create(
        {
          id: uuidv7(),
          tenantId: principal.tenantId,
          sku,
          barcode,
          name,
          nameSecondary,
          categoryId: input.categoryId ?? null,
          brandId: input.brandId ?? null,
          baseUnitId: input.baseUnitId,
          attachmentId: input.attachmentId ?? null,
          defaultSellingPrice,
          taxRate,
          isTaxExempt: input.isTaxExempt ?? false,
          reorderLevel,
        },
        principal.allowedBranchIds,
      );

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PRODUCT_CREATED",
        entityType: "PRODUCT",
        entityId: created.id,
        newValues: {
          sku: created.sku,
          barcode: created.barcode,
          name: created.name,
          nameSecondary: created.nameSecondary,
          baseUnitId: created.baseUnitId,
          defaultSellingPrice: created.defaultSellingPrice,
        },
        requestId: principal.requestId,
      });

      return created;
    });
  }

  async updateProduct(
    principal: StaffTenantContext,
    productId: string,
    patch: {
      readonly sku?: string;
      readonly barcode?: string | null;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly categoryId?: string | null;
      readonly brandId?: string | null;
      readonly baseUnitId?: string;
      readonly attachmentId?: string | null;
      readonly defaultSellingPrice?: string;
      readonly taxRate?: string;
      readonly isTaxExempt?: boolean;
      readonly reorderLevel?: string;
      readonly isActive?: boolean;
    },
  ): Promise<ProductDetailRecord> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.productRepo.findDetailById(productId, principal.allowedBranchIds);
      if (!existing) {
        throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
      }

      if (patch.baseUnitId && patch.baseUnitId !== existing.baseUnitId) {
        const hasHistory = await this.productRepo.hasStockOrPurchaseHistory(existing.id);
        if (hasHistory) {
          throw new ConflictDomainError(
            "Cannot change base unit after inventory movements or purchases exist for this product.",
            "PRODUCT_BASE_UNIT_LOCKED",
          );
        }
      }

      await this.productRepo.assertReferencesValid({
        ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
        ...(patch.brandId !== undefined ? { brandId: patch.brandId } : {}),
        ...(patch.baseUnitId !== undefined ? { baseUnitId: patch.baseUnitId } : {}),
      });

      if (patch.attachmentId) {
        await this.attachmentsFacade.requireVerifiedAttachmentInCurrentTx(
          principal.tenantId,
          patch.attachmentId,
          "PRODUCT",
        );
      }

      const nextArchivedAt =
        patch.isActive === undefined ? undefined : patch.isActive ? null : new Date();

      const updated = await this.productRepo.update(
        existing.id,
        {
          ...(patch.sku !== undefined ? { sku: patch.sku.trim() } : {}),
          ...(patch.barcode !== undefined
            ? { barcode: patch.barcode?.trim() ? patch.barcode.trim() : null }
            : {}),
          ...(patch.name !== undefined ? { name: normalizeBilingualText(patch.name) } : {}),
          ...(patch.nameSecondary !== undefined
            ? { nameSecondary: normalizeOptionalBilingualText(patch.nameSecondary) ?? null }
            : {}),
          ...(patch.categoryId !== undefined ? { categoryId: patch.categoryId } : {}),
          ...(patch.brandId !== undefined ? { brandId: patch.brandId } : {}),
          ...(patch.baseUnitId !== undefined ? { baseUnitId: patch.baseUnitId } : {}),
          ...(patch.attachmentId !== undefined ? { attachmentId: patch.attachmentId } : {}),
          ...(patch.defaultSellingPrice !== undefined
            ? {
                defaultSellingPrice: normalizeMoney2(
                  patch.defaultSellingPrice,
                  "defaultSellingPrice",
                ),
              }
            : {}),
          ...(patch.taxRate !== undefined ? { taxRate: normalizeTaxRate(patch.taxRate) } : {}),
          ...(patch.isTaxExempt !== undefined ? { isTaxExempt: patch.isTaxExempt } : {}),
          ...(patch.reorderLevel !== undefined
            ? { reorderLevel: normalizeQuantity4(patch.reorderLevel, "reorderLevel") }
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
        action: "PRODUCT_UPDATED",
        entityType: "PRODUCT",
        entityId: updated.id,
        oldValues: {
          sku: existing.sku,
          barcode: existing.barcode,
          name: existing.name,
          nameSecondary: existing.nameSecondary,
          defaultSellingPrice: existing.defaultSellingPrice,
          isActive: existing.isActive,
        },
        newValues: {
          sku: updated.sku,
          barcode: updated.barcode,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          defaultSellingPrice: updated.defaultSellingPrice,
          isActive: updated.isActive,
        },
        requestId: principal.requestId,
      });

      return updated;
    });
  }

  async replaceUnitConversions(
    principal: StaffTenantContext,
    productId: string,
    conversions: ReadonlyArray<{
      readonly unitId: string;
      readonly factorToBase: string;
      readonly defaultUnitPrice?: string | null;
      readonly isDefaultSaleUnit?: boolean;
      readonly isDefaultPurchaseUnit?: boolean;
    }>,
  ): Promise<readonly ProductConversionRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.productRepo.findDetailById(productId, principal.allowedBranchIds);
      if (!existing) {
        throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
      }

      const seenUnitIds = new Set<string>();
      let defaultSaleCount = 0;
      let defaultPurchaseCount = 0;

      const normalized: UnitConversionInput[] = conversions.map((entry, idx) => {
        if (entry.unitId === existing.baseUnitId) {
          throw new ValidationDomainError(
            "Product base unit cannot be added as a secondary conversion.",
            "CONVERSION_BASE_UNIT_FORBIDDEN",
          );
        }

        if (seenUnitIds.has(entry.unitId)) {
          throw new ValidationDomainError(
            `Duplicate unit conversion for unitId "${entry.unitId}".`,
            "DUPLICATE_CONVERSION_UNIT",
          );
        }
        seenUnitIds.add(entry.unitId);

        let factorString: string;
        try {
          const factorDec = toDecimal(entry.factorToBase);
          factorString = roundConversionFactor(factorDec, CONVERSION_FACTOR_SCALE);
          if (!factorDec.equals(toDecimal(factorString))) {
            throw new ValidationDomainError(
              `conversions[${idx}].factorToBase cannot have more than ${CONVERSION_FACTOR_SCALE} fractional digits.`,
              "INVALID_CONVERSION_FACTOR",
            );
          }
        } catch (error) {
          if (error instanceof ValidationDomainError) {
            throw error;
          }
          throw new ValidationDomainError(
            `conversions[${idx}].factorToBase must be a positive decimal.`,
            "INVALID_CONVERSION_FACTOR",
          );
        }
        if (compareDecimal(factorString, "0") <= 0) {
          throw new ValidationDomainError(
            `conversions[${idx}].factorToBase must be strictly greater than zero.`,
            "INVALID_CONVERSION_FACTOR",
          );
        }

        const isDefaultSaleUnit = entry.isDefaultSaleUnit ?? false;
        const isDefaultPurchaseUnit = entry.isDefaultPurchaseUnit ?? false;
        if (isDefaultSaleUnit) defaultSaleCount += 1;
        if (isDefaultPurchaseUnit) defaultPurchaseCount += 1;

        const defaultUnitPrice =
          entry.defaultUnitPrice !== undefined && entry.defaultUnitPrice !== null
            ? normalizeMoney2(entry.defaultUnitPrice, `conversions[${idx}].defaultUnitPrice`)
            : null;

        return {
          id: uuidv7(),
          unitId: entry.unitId,
          factorToBase: factorString,
          defaultUnitPrice,
          isDefaultSaleUnit,
          isDefaultPurchaseUnit,
        };
      });

      if (defaultSaleCount > 1) {
        throw new ValidationDomainError(
          "Only one unit conversion can be marked as the default sale unit.",
          "MULTIPLE_DEFAULT_SALE_UNITS",
        );
      }
      if (defaultPurchaseCount > 1) {
        throw new ValidationDomainError(
          "Only one unit conversion can be marked as the default purchase unit.",
          "MULTIPLE_DEFAULT_PURCHASE_UNITS",
        );
      }

      await this.productRepo.assertReferencesValid({
        conversionUnitIds: [...seenUnitIds],
      });

      const saved = await this.productRepo.replaceUnitConversions(
        principal.tenantId,
        existing.id,
        normalized,
      );

      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PRODUCT_CONVERSIONS_UPDATED",
        entityType: "PRODUCT",
        entityId: existing.id,
        oldValues: {
          unitConversions: existing.unitConversions.map((c) => ({
            unitId: c.unitId,
            factorToBase: c.factorToBase,
          })),
        },
        newValues: {
          unitConversions: saved.map((c) => ({
            unitId: c.unitId,
            factorToBase: c.factorToBase,
          })),
        },
        requestId: principal.requestId,
      });

      return saved;
    });
  }

  async listProductSuppliers(
    principal: StaffTenantContext,
    productId: string,
  ): Promise<readonly ProductSupplierLinkRecord[]> {
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.productRepo.findDetailById(productId, principal.allowedBranchIds);
      if (!existing) {
        throw new NotFoundDomainError(`Product "${productId}" not found.`, "PRODUCT_NOT_FOUND");
      }
      return this.productRepo.listProductSuppliers(productId);
    });
  }
}
