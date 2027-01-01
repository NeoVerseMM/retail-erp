import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants, formatBaseQuantity } from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  ListProductsFilter,
  ProductConversionRecord,
  ProductDetailRecord,
  ProductLookupItemRecord,
  ProductLookupResult,
  ProductRepositoryPort,
  ProductSummaryRecord,
  ProductSupplierLinkRecord,
  UnitConversionInput,
} from "../domain/product.repository.js";

function mapSummary(row: {
  id: string;
  tenantId: string;
  sku: string;
  barcode: string | null;
  name: string;
  nameSecondary: string | null;
  categoryId: string | null;
  category: { name: string } | null;
  brandId: string | null;
  brand: { name: string } | null;
  baseUnitId: string;
  baseUnit: { code: string; name: string; allowsDecimal: boolean };
  attachmentId: string | null;
  attachment: { id: string; originalFilename: string; mimeType: string; byteSize: bigint } | null;
  defaultSellingPrice: Prisma.Decimal;
  averageCost: Prisma.Decimal;
  taxRate: Prisma.Decimal;
  isTaxExempt: boolean;
  reorderLevel: Prisma.Decimal;
  isActive: boolean;
  archivedAt: Date | null;
  createdAt: Date;
  updatedAt: Date;
  unitConversions?: Array<{
    id: string;
    unitId: string;
    factorToBase: Prisma.Decimal;
    defaultUnitPrice: Prisma.Decimal | null;
    isDefaultSaleUnit: boolean;
    isDefaultPurchaseUnit: boolean;
    unit: { code: string; name: string; allowsDecimal: boolean };
  }>;
}): ProductSummaryRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    sku: row.sku,
    barcode: row.barcode,
    name: row.name,
    nameSecondary: row.nameSecondary,
    categoryId: row.categoryId,
    categoryName: row.category?.name ?? null,
    brandId: row.brandId,
    brandName: row.brand?.name ?? null,
    baseUnitId: row.baseUnitId,
    baseUnitCode: row.baseUnit.code,
    baseUnitName: row.baseUnit.name,
    baseUnitAllowsDecimal: row.baseUnit.allowsDecimal,
    attachmentId: row.attachmentId,
    attachment: row.attachment
      ? {
          id: row.attachment.id,
          filename: row.attachment.originalFilename,
          mimeType: row.attachment.mimeType,
          byteSize: Number(row.attachment.byteSize),
        }
      : null,
    defaultSellingPrice: row.defaultSellingPrice.toFixed(2),
    averageCost: row.averageCost.toFixed(4),
    taxRate: row.taxRate.toFixed(2),
    isTaxExempt: row.isTaxExempt,
    reorderLevel: formatBaseQuantity(row.reorderLevel.toString()),
    isActive: row.isActive,
    archivedAt: row.archivedAt,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
    unitConversions: row.unitConversions
      ? row.unitConversions.map((conv) => ({
          id: conv.id,
          unitId: conv.unitId,
          unitCode: conv.unit.code,
          unitName: conv.unit.name,
          allowsDecimal: conv.unit.allowsDecimal,
          factorToBase: conv.factorToBase.toFixed(6),
          defaultUnitPrice: conv.defaultUnitPrice?.toFixed(2) ?? null,
          isDefaultSaleUnit: conv.isDefaultSaleUnit,
          isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
        }))
      : [],
  };
}

@Injectable()
export class PrismaProductRepository implements ProductRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListProductsFilter): Promise<{
    readonly items: readonly ProductSummaryRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];
    const isDeltaQuery = filter.updatedSince !== undefined;
    // Delta sync requests must receive archived/deactivated tombstones so POS clients prune stale rows.
    const includeArchivedOrInactive = filter.includeArchived || isDeltaQuery;
    const where: Prisma.ProductWhereInput = {
      ...(includeArchivedOrInactive ? {} : { archivedAt: null, isActive: true }),
      ...(filter.updatedSince ? { updatedAt: { gte: filter.updatedSince } } : {}),
      ...(filter.categoryId ? { categoryId: filter.categoryId } : {}),
      ...(filter.brandId ? { brandId: filter.brandId } : {}),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { sku: { contains: variant, mode: "insensitive" } },
              { barcode: { contains: variant, mode: "insensitive" } },
              { name: { contains: variant, mode: "insensitive" } },
              { nameSecondary: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.product.count({ where });
    const rows = await tx.product.findMany({
      where,
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
        baseUnit: { select: { code: true, name: true, allowsDecimal: true } },
        attachment: {
          select: { id: true, originalFilename: true, mimeType: true, byteSize: true },
        },
        unitConversions: {
          include: { unit: { select: { code: true, name: true, allowsDecimal: true } } },
          orderBy: [{ factorToBase: "asc" }],
        },
      },
      orderBy: isDeltaQuery
        ? [{ updatedAt: "asc" }, { id: "asc" }]
        : [{ name: filter.sortOrder === "asc" ? "asc" : "desc" }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    return {
      items: rows.map(mapSummary),
      totalItems,
    };
  }

  async lookupByCode(input: {
    readonly code: string;
    readonly branchId?: string;
    readonly limit?: number;
  }): Promise<ProductLookupResult> {
    const trimmed = input.code.trim();
    const take = input.limit ?? 10;
    if (!trimmed) {
      return { matchType: "EXACT", matches: [] };
    }

    const tx = this.unitOfWork.getActiveTransaction();
    const include = {
      category: { select: { name: true } },
      brand: { select: { name: true } },
      baseUnit: { select: { code: true, name: true, allowsDecimal: true } },
      attachment: {
        select: { id: true, originalFilename: true, mimeType: true, byteSize: true },
      },
      unitConversions: {
        include: { unit: { select: { code: true, name: true, allowsDecimal: true } } },
        orderBy: [{ factorToBase: "asc" as const }],
      },
      ...(input.branchId
        ? {
            inventoryBalances: {
              where: { branchId: input.branchId },
              select: { quantityOnHand: true, reservedQuantity: true },
            },
          }
        : {}),
    };

    const mapMatch = (
      row: Parameters<typeof mapSummary>[0] & {
        inventoryBalances?: Array<{
          quantityOnHand: Prisma.Decimal;
          reservedQuantity: Prisma.Decimal;
        }>;
      },
    ): ProductLookupItemRecord => {
      const summary = mapSummary(row);
      let branchQuantityOnHand: string | null = null;
      if (input.branchId) {
        const bal = row.inventoryBalances?.[0];
        branchQuantityOnHand = bal
          ? formatBaseQuantity(bal.quantityOnHand.minus(bal.reservedQuantity).toString())
          : "0.0000";
      }
      return {
        ...summary,
        unitConversions: summary.unitConversions ?? [],
        branchQuantityOnHand,
      };
    };

    const exactRows = await tx.product.findMany({
      where: {
        archivedAt: null,
        isActive: true,
        OR: [
          { barcode: { equals: trimmed, mode: "insensitive" } },
          { sku: { equals: trimmed, mode: "insensitive" } },
        ],
      },
      include,
      orderBy: [{ sku: "asc" }],
      take,
    });

    if (exactRows.length > 0) {
      return {
        matchType: "EXACT",
        matches: exactRows.map(mapMatch),
      };
    }

    const variants = buildMyanmarSearchVariants(trimmed);
    const searchRows = await tx.product.findMany({
      where: {
        archivedAt: null,
        isActive: true,
        OR: variants.flatMap((variant) => [
          { barcode: { contains: variant, mode: "insensitive" } },
          { sku: { contains: variant, mode: "insensitive" } },
          { name: { contains: variant, mode: "insensitive" } },
          { nameSecondary: { contains: variant, mode: "insensitive" } },
        ]),
      },
      include,
      orderBy: [{ name: "asc" }],
      take,
    });

    return {
      matchType: "SEARCH",
      matches: searchRows.map(mapMatch),
    };
  }

  async findDetailById(
    id: string,
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.product.findUnique({
      where: { id },
      include: {
        category: { select: { name: true } },
        brand: { select: { name: true } },
        baseUnit: { select: { code: true, name: true, allowsDecimal: true } },
        attachment: {
          select: { id: true, originalFilename: true, mimeType: true, byteSize: true },
        },
        unitConversions: {
          include: { unit: { select: { code: true, name: true, allowsDecimal: true } } },
          orderBy: [{ factorToBase: "asc" }],
        },
        inventoryBalances: {
          where: allowedBranchIds ? { branchId: { in: [...allowedBranchIds] } } : undefined,
          include: { branch: { select: { code: true, name: true } } },
          orderBy: [{ branch: { name: "asc" } }],
        },
      },
    });

    if (!row) {
      return null;
    }

    return {
      ...mapSummary(row),
      unitConversions: row.unitConversions.map((conv) => ({
        id: conv.id,
        unitId: conv.unitId,
        unitCode: conv.unit.code,
        unitName: conv.unit.name,
        allowsDecimal: conv.unit.allowsDecimal,
        factorToBase: conv.factorToBase.toFixed(6),
        defaultUnitPrice: conv.defaultUnitPrice?.toFixed(2) ?? null,
        isDefaultSaleUnit: conv.isDefaultSaleUnit,
        isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
      })),
      branchBalances: row.inventoryBalances.map((bal) => ({
        branchId: bal.branchId,
        branchCode: bal.branch.code,
        branchName: bal.branch.name,
        quantityOnHand: formatBaseQuantity(bal.quantityOnHand.toString()),
        reservedQuantity: formatBaseQuantity(bal.reservedQuantity.toString()),
        updatedAt: bal.updatedAt,
      })),
    };
  }

  async assertReferencesValid(input: {
    readonly categoryId?: string | null;
    readonly brandId?: string | null;
    readonly baseUnitId?: string;
    readonly conversionUnitIds?: readonly string[];
  }): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();

    if (input.categoryId) {
      const category = await tx.category.findUnique({ where: { id: input.categoryId } });
      if (!category || !category.isActive || category.archivedAt !== null) {
        throw new ValidationDomainError(
          `Category "${input.categoryId}" does not exist or is archived.`,
          "INVALID_CATEGORY",
        );
      }
    }

    if (input.brandId) {
      const brand = await tx.brand.findUnique({ where: { id: input.brandId } });
      if (!brand || !brand.isActive || brand.archivedAt !== null) {
        throw new ValidationDomainError(
          `Brand "${input.brandId}" does not exist or is archived.`,
          "INVALID_BRAND",
        );
      }
    }

    if (input.baseUnitId) {
      const baseUnit = await tx.unit.findUnique({ where: { id: input.baseUnitId } });
      if (!baseUnit) {
        throw new ValidationDomainError(
          `Base unit "${input.baseUnitId}" does not exist.`,
          "INVALID_BASE_UNIT",
        );
      }
    }

    if (input.conversionUnitIds && input.conversionUnitIds.length > 0) {
      const foundUnits = await tx.unit.findMany({
        where: { id: { in: [...input.conversionUnitIds] } },
        select: { id: true },
      });
      const foundSet = new Set(foundUnits.map((u) => u.id));
      for (const unitId of input.conversionUnitIds) {
        if (!foundSet.has(unitId)) {
          throw new ValidationDomainError(
            `Conversion unit "${unitId}" does not exist.`,
            "INVALID_CONVERSION_UNIT",
          );
        }
      }
    }
  }

  async hasStockOrPurchaseHistory(productId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    if (await tx.inventoryMovement.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.purchaseItem.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.saleItem.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.invoiceItem.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.stockAdjustment.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.stockCountLine.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    if (await tx.productUnitConversion.findFirst({ where: { productId }, select: { id: true } })) {
      return true;
    }
    return false;
  }

  async create(
    input: {
      readonly id: string;
      readonly tenantId: string;
      readonly sku: string;
      readonly barcode: string | null;
      readonly name: string;
      readonly nameSecondary?: string | null;
      readonly categoryId: string | null;
      readonly brandId: string | null;
      readonly baseUnitId: string;
      readonly attachmentId?: string | null;
      readonly defaultSellingPrice: string;
      readonly taxRate: string;
      readonly isTaxExempt: boolean;
      readonly reorderLevel: string;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.product.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          sku: input.sku,
          barcode: input.barcode,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          categoryId: input.categoryId,
          brandId: input.brandId,
          baseUnitId: input.baseUnitId,
          attachmentId: input.attachmentId ?? null,
          defaultSellingPrice: input.defaultSellingPrice,
          taxRate: input.taxRate,
          isTaxExempt: input.isTaxExempt,
          reorderLevel: input.reorderLevel,
        },
      });
      const detail = await this.findDetailById(input.id, allowedBranchIds);
      if (!detail) {
        throw new Error("Created product could not be reloaded.");
      }
      return detail;
    } catch (error) {
      this.mapUniqueError(error, input.sku, input.barcode);
      throw error;
    }
  }

  async update(
    id: string,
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
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<ProductDetailRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.product.update({
        where: { id },
        data: patch,
      });
      const detail = await this.findDetailById(id, allowedBranchIds);
      if (!detail) {
        throw new Error("Updated product could not be reloaded.");
      }
      return detail;
    } catch (error) {
      this.mapUniqueError(error, patch.sku, patch.barcode);
      throw error;
    }
  }

  async replaceUnitConversions(
    tenantId: string,
    productId: string,
    conversions: readonly UnitConversionInput[],
  ): Promise<readonly ProductConversionRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.productUnitConversion.deleteMany({
      where: { productId },
    });

    for (const conv of conversions) {
      await tx.productUnitConversion.create({
        data: {
          id: conv.id,
          tenantId,
          productId,
          unitId: conv.unitId,
          factorToBase: conv.factorToBase,
          defaultUnitPrice: conv.defaultUnitPrice,
          isDefaultSaleUnit: conv.isDefaultSaleUnit,
          isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
        },
      });
    }

    const rows = await tx.productUnitConversion.findMany({
      where: { productId },
      include: { unit: { select: { code: true, name: true, allowsDecimal: true } } },
      orderBy: [{ factorToBase: "asc" }],
    });

    return rows.map((row) => ({
      id: row.id,
      unitId: row.unitId,
      unitCode: row.unit.code,
      unitName: row.unit.name,
      allowsDecimal: row.unit.allowsDecimal,
      factorToBase: row.factorToBase.toFixed(6),
      defaultUnitPrice: row.defaultUnitPrice?.toFixed(2) ?? null,
      isDefaultSaleUnit: row.isDefaultSaleUnit,
      isDefaultPurchaseUnit: row.isDefaultPurchaseUnit,
    }));
  }

  async listProductSuppliers(productId: string): Promise<readonly ProductSupplierLinkRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.supplierProduct.findMany({
      where: { productId },
      include: {
        supplier: {
          select: {
            code: true,
            name: true,
            nameSecondary: true,
            isActive: true,
            archivedAt: true,
          },
        },
      },
      orderBy: [{ isPreferred: "desc" }, { supplier: { name: "asc" } }],
    });

    return rows.map((row) => ({
      id: row.id,
      supplierId: row.supplierId,
      supplierCode: row.supplier.code,
      supplierName: row.supplier.name,
      supplierNameSecondary: row.supplier.nameSecondary,
      supplierIsActive: row.supplier.isActive && row.supplier.archivedAt === null,
      productId: row.productId,
      supplierProductCode: row.supplierProductCode,
      lastPurchasePrice: row.lastPurchasePrice?.toFixed(4) ?? null,
      isPreferred: row.isPreferred,
      leadTimeDays: row.leadTimeDays,
      isActive: row.isActive,
      createdAt: row.createdAt,
      updatedAt: row.updatedAt,
    }));
  }

  async findDetailBySku(tenantId: string, sku: string): Promise<ProductDetailRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.product.findUnique({
      where: { tenantId_sku: { tenantId, sku } },
      select: { id: true },
    });
    if (!row) {
      return null;
    }
    return this.findDetailById(row.id);
  }

  async findImportReferenceMaps(tenantId: string): Promise<{
    readonly unitByCode: ReadonlyMap<
      string,
      { readonly id: string; readonly code: string; readonly allowsDecimal: boolean }
    >;
    readonly categoryByName: ReadonlyMap<string, string>;
    readonly brandByName: ReadonlyMap<string, string>;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const units = await tx.unit.findMany({
      where: { tenantId },
      select: { id: true, code: true, allowsDecimal: true },
    });
    const categories = await tx.category.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, name: true, nameSecondary: true },
    });
    const brands = await tx.brand.findMany({
      where: { tenantId, isActive: true },
      select: { id: true, name: true, nameSecondary: true },
    });

    const categoryByName = new Map<string, string>();
    for (const c of categories) {
      categoryByName.set(c.name.trim().toLowerCase(), c.id);
      if (c.nameSecondary?.trim()) {
        categoryByName.set(c.nameSecondary.trim().toLowerCase(), c.id);
      }
    }
    const brandByName = new Map<string, string>();
    for (const b of brands) {
      brandByName.set(b.name.trim().toLowerCase(), b.id);
      if (b.nameSecondary?.trim()) {
        brandByName.set(b.nameSecondary.trim().toLowerCase(), b.id);
      }
    }

    return {
      unitByCode: new Map(units.map((u) => [u.code.toUpperCase(), u])),
      categoryByName,
      brandByName,
    };
  }

  async findImportProductsBySkus(
    tenantId: string,
    skus: readonly string[],
  ): Promise<
    ReadonlyMap<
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
    >
  > {
    const uniqueSkus = [...new Set(skus.map((s) => s.trim()).filter(Boolean))];
    if (uniqueSkus.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.product.findMany({
      where: {
        tenantId,
        sku: { in: uniqueSkus },
      },
      select: {
        id: true,
        sku: true,
        name: true,
        nameSecondary: true,
        isActive: true,
        archivedAt: true,
        baseUnit: {
          select: {
            code: true,
            allowsDecimal: true,
          },
        },
      },
    });
    return new Map(
      rows.map((r) => [
        r.sku,
        {
          id: r.id,
          sku: r.sku,
          name: r.name,
          nameSecondary: r.nameSecondary,
          isActive: r.isActive,
          archivedAt: r.archivedAt,
          baseUnitCode: r.baseUnit.code,
          baseUnitAllowsDecimal: r.baseUnit.allowsDecimal,
        },
      ]),
    );
  }

  private mapUniqueError(error: unknown, sku?: string, barcode?: string | null): void {
    if (!(error instanceof Prisma.PrismaClientKnownRequestError) || error.code !== "P2002") {
      return;
    }
    const details = JSON.stringify({
      meta: error.meta ?? null,
      message: error.message,
    }).toLowerCase();
    if (details.includes("barcode") || (Boolean(barcode) && !sku)) {
      throw new ConflictDomainError(
        `A product with barcode "${barcode ?? ""}" already exists.`,
        "PRODUCT_BARCODE_CONFLICT",
      );
    }
    throw new ConflictDomainError(
      `A product with SKU "${sku ?? ""}" already exists.`,
      "PRODUCT_SKU_CONFLICT",
    );
  }
}
