import { Inject, Injectable } from "@nestjs/common";
import {
  QUANTITY_SCALE,
  compareDecimal,
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundMoney,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  PRODUCT_REPOSITORY_PORT,
  type ProductDetailRecord,
  type ProductRepositoryPort,
} from "../domain/product.repository.js";

@Injectable()
export class ProductsFacade {
  constructor(
    @Inject(PRODUCT_REPOSITORY_PORT) private readonly productRepo: ProductRepositoryPort,
    private readonly auditLogsFacade: AuditLogsFacade,
  ) {}

  async findProductBySkuInCurrentTx(
    tenantId: string,
    sku: string,
  ): Promise<ProductDetailRecord | null> {
    return this.productRepo.findDetailBySku(tenantId, sku.trim());
  }

  async findImportReferenceMapsInCurrentTx(tenantId: string) {
    return this.productRepo.findImportReferenceMaps(tenantId);
  }

  async findImportProductsBySkusInCurrentTx(tenantId: string, skus: readonly string[]) {
    if (this.productRepo.findImportProductsBySkus) {
      return this.productRepo.findImportProductsBySkus(tenantId, skus);
    }
    const uniqueSkus = [...new Set(skus.map((s) => s.trim()).filter(Boolean))];
    const map = new Map<
      string,
      {
        readonly id: string;
        readonly sku: string;
        readonly name: string;
        readonly nameSecondary: string | null;
        readonly isActive: boolean;
        readonly archivedAt: Date | null;
        readonly baseUnitCode: string;
        readonly baseUnitAllowsDecimal: boolean;
      }
    >();
    for (const sku of uniqueSkus) {
      const p = await this.productRepo.findDetailBySku(tenantId, sku);
      if (p) {
        map.set(p.sku, {
          id: p.id,
          sku: p.sku,
          name: p.name,
          nameSecondary: p.nameSecondary,
          isActive: p.isActive,
          archivedAt: p.archivedAt,
          baseUnitCode: p.baseUnitCode,
          baseUnitAllowsDecimal: p.baseUnitAllowsDecimal,
        });
      }
    }
    return map;
  }

  async upsertImportedProductInCurrentTx(
    principal: StaffTenantContext,
    input: {
      readonly sku: string;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly barcode?: string | null;
      readonly baseUnitId: string;
      readonly categoryId?: string | null;
      readonly brandId?: string | null;
      readonly defaultSellingPrice: string;
      readonly taxRate?: string;
      readonly isTaxExempt?: boolean;
      readonly reorderLevel?: string;
    },
  ): Promise<{ readonly product: ProductDetailRecord; readonly action: "CREATED" | "UPDATED" }> {
    const sku = input.sku.trim();
    const existing = await this.productRepo.findDetailBySku(principal.tenantId, sku);

    const name = normalizeBilingualText(input.name);
    const hasNameSecondary = input.nameSecondary !== undefined;
    const normalizedSecondary = hasNameSecondary
      ? (normalizeOptionalBilingualText(input.nameSecondary) ?? null)
      : undefined;

    const priceDec = toDecimal(input.defaultSellingPrice);
    const roundedPrice = roundMoney(priceDec, 2);
    if (priceDec.isNegative() || !priceDec.equals(toDecimal(roundedPrice))) {
      throw new ValidationDomainError(
        "defaultSellingPrice must be a non-negative decimal with up to 2 fractional digits.",
        "INVALID_MONEY_AMOUNT",
      );
    }
    const defaultSellingPrice = roundedPrice;
    const taxRate = roundMoney(toDecimal(input.taxRate ?? "0"), 2);
    if (compareDecimal(taxRate, "0") < 0 || compareDecimal(taxRate, "100") > 0) {
      throw new ValidationDomainError("taxRate must be between 0 and 100.", "INVALID_TAX_RATE");
    }
    const reorderDec = toDecimal(input.reorderLevel ?? "0");
    const reorderLevel = roundQuantity(reorderDec, QUANTITY_SCALE);
    if (reorderDec.isNegative() || !reorderDec.equals(toDecimal(reorderLevel))) {
      throw new ValidationDomainError(
        `reorderLevel must be a non-negative decimal with up to ${QUANTITY_SCALE} fractional digits.`,
        "INVALID_QUANTITY",
      );
    }

    if (existing) {
      if (input.baseUnitId !== existing.baseUnitId) {
        if (existing.unitConversions.some((c) => c.unitId === input.baseUnitId)) {
          throw new ValidationDomainError(
            "Product base unit cannot match an existing secondary unit conversion.",
            "CONVERSION_BASE_UNIT_FORBIDDEN",
          );
        }
        const hasHistory = await this.productRepo.hasStockOrPurchaseHistory(existing.id);
        if (hasHistory) {
          throw new ConflictDomainError(
            "Cannot change base unit after inventory movements, purchases, or unit conversions exist for this product.",
            "PRODUCT_BASE_UNIT_LOCKED",
          );
        }
      }

      const updated = await this.productRepo.update(existing.id, {
        name,
        ...(hasNameSecondary ? { nameSecondary: normalizedSecondary } : {}),
        barcode: input.barcode?.trim() ? input.barcode.trim() : null,
        categoryId: input.categoryId ?? existing.categoryId,
        brandId: input.brandId ?? existing.brandId,
        baseUnitId: input.baseUnitId,
        defaultSellingPrice,
        taxRate,
        isTaxExempt: input.isTaxExempt ?? false,
        reorderLevel,
        isActive: true,
        archivedAt: null,
      });
      await this.auditLogsFacade.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "PRODUCT_IMPORT_UPDATED",
        entityType: "PRODUCT",
        entityId: updated.id,
        newValues: {
          sku: updated.sku,
          name: updated.name,
          nameSecondary: updated.nameSecondary,
          defaultSellingPrice: updated.defaultSellingPrice,
        },
        requestId: principal.requestId,
      });
      return { product: updated, action: "UPDATED" };
    }

    const created = await this.productRepo.create({
      id: uuidv7(),
      tenantId: principal.tenantId,
      sku,
      barcode: input.barcode?.trim() ? input.barcode.trim() : null,
      name,
      nameSecondary: normalizedSecondary ?? null,
      categoryId: input.categoryId ?? null,
      brandId: input.brandId ?? null,
      baseUnitId: input.baseUnitId,
      defaultSellingPrice,
      taxRate,
      isTaxExempt: input.isTaxExempt ?? false,
      reorderLevel,
    });
    await this.auditLogsFacade.recordInCurrentTx({
      tenantId: principal.tenantId,
      actorId: principal.actorId,
      actorType: "STAFF",
      action: "PRODUCT_IMPORT_CREATED",
      entityType: "PRODUCT",
      entityId: created.id,
      newValues: {
        sku: created.sku,
        name: created.name,
        nameSecondary: created.nameSecondary,
        defaultSellingPrice: created.defaultSellingPrice,
      },
      requestId: principal.requestId,
    });
    return { product: created, action: "CREATED" };
  }
}
