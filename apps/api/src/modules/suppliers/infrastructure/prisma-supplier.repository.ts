import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants } from "@retail-erp/shared-utils";
import { ConflictDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  ListSuppliersFilter,
  SupplierProductRecord,
  SupplierRecord,
  SupplierRepositoryPort,
} from "../domain/supplier.repository.js";

function mapSupplierProduct(row: {
  id: string;
  tenantId: string;
  supplierId: string;
  supplier: { code: string; name: string };
  productId: string;
  product: {
    sku: string;
    name: string;
    nameSecondary: string | null;
    baseUnit: { code: string };
  };
  supplierProductCode: string | null;
  lastPurchasePrice: Prisma.Decimal | null;
  isPreferred: boolean;
  leadTimeDays: number | null;
  isActive: boolean;
  createdAt: Date;
  updatedAt: Date;
}): SupplierProductRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    supplierId: row.supplierId,
    supplierCode: row.supplier.code,
    supplierName: row.supplier.name,
    productId: row.productId,
    sku: row.product.sku,
    productName: row.product.name,
    productNameSecondary: row.product.nameSecondary,
    baseUnitCode: row.product.baseUnit.code,
    supplierProductCode: row.supplierProductCode,
    lastPurchasePrice: row.lastPurchasePrice?.toFixed(4) ?? null,
    isPreferred: row.isPreferred,
    leadTimeDays: row.leadTimeDays,
    isActive: row.isActive,
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class PrismaSupplierRepository implements SupplierRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async list(filter: ListSuppliersFilter): Promise<{
    readonly items: readonly SupplierRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const search = filter.search?.trim();
    const searchVariants = search ? buildMyanmarSearchVariants(search) : [];

    const where: Prisma.SupplierWhereInput = {
      ...(filter.includeArchived ? {} : { archivedAt: null, isActive: true }),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { code: { contains: variant, mode: "insensitive" } },
              { name: { contains: variant, mode: "insensitive" } },
              { nameSecondary: { contains: variant, mode: "insensitive" } },
              { phone: { contains: variant, mode: "insensitive" } },
              { email: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const totalItems = await tx.supplier.count({ where });
    const rows = await tx.supplier.findMany({
      where,
      orderBy: [{ name: filter.sortOrder === "asc" ? "asc" : "desc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });

    const balanceMap = new Map<string, string>();
    if (rows.length > 0) {
      const grouped = await tx.purchase.groupBy({
        by: ["supplierId"],
        where: {
          supplierId: { in: rows.map((row) => row.id) },
          status: { not: "CANCELLED" },
          ...(filter.allowedBranchIds ? { branchId: { in: [...filter.allowedBranchIds] } } : {}),
        },
        _sum: { outstandingAmount: true },
      });

      for (const entry of grouped) {
        balanceMap.set(
          entry.supplierId,
          (entry._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
        );
      }
    }

    return {
      items: rows.map((row) => ({
        ...row,
        outstandingApBalance: balanceMap.get(row.id) ?? "0.00",
      })),
      totalItems,
    };
  }

  async findById(id: string, allowedBranchIds?: readonly string[]): Promise<SupplierRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplier.findUnique({ where: { id } });
    if (!row) {
      return null;
    }

    const aggregate = await tx.purchase.aggregate({
      where: {
        supplierId: row.id,
        status: { not: "CANCELLED" },
        ...(allowedBranchIds ? { branchId: { in: [...allowedBranchIds] } } : {}),
      },
      _sum: { outstandingAmount: true },
    });

    return {
      ...row,
      outstandingApBalance: (aggregate._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(2),
    };
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly phone: string | null;
    readonly email: string | null;
    readonly address: string | null;
    readonly paymentTermsDays: number;
  }): Promise<SupplierRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      const created = await tx.supplier.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          phone: input.phone,
          email: input.email,
          address: input.address,
          paymentTermsDays: input.paymentTermsDays,
        },
      });
      return {
        ...created,
        outstandingApBalance: "0.00",
      };
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Supplier code "${input.code}" already exists.`,
          "SUPPLIER_CODE_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: {
      readonly code?: string;
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly phone?: string | null;
      readonly email?: string | null;
      readonly address?: string | null;
      readonly paymentTermsDays?: number;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
    allowedBranchIds?: readonly string[],
  ): Promise<SupplierRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.supplier.update({
        where: { id },
        data: patch,
      });
      const reloaded = await this.findById(id, allowedBranchIds);
      if (!reloaded) {
        throw new Error("Updated supplier could not be reloaded.");
      }
      return reloaded;
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError("Supplier code already exists.", "SUPPLIER_CODE_CONFLICT");
      }
      throw error;
    }
  }

  async listSupplierProducts(supplierId: string): Promise<readonly SupplierProductRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.supplierProduct.findMany({
      where: { supplierId },
      include: {
        supplier: { select: { code: true, name: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            baseUnit: { select: { code: true } },
          },
        },
      },
      orderBy: [{ isPreferred: "desc" }, { product: { name: "asc" } }],
    });
    return rows.map(mapSupplierProduct);
  }

  async findSupplierProduct(
    supplierId: string,
    productId: string,
  ): Promise<SupplierProductRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.supplierProduct.findFirst({
      where: { supplierId, productId },
      include: {
        supplier: { select: { code: true, name: true } },
        product: {
          select: {
            sku: true,
            name: true,
            nameSecondary: true,
            baseUnit: { select: { code: true } },
          },
        },
      },
    });
    return row ? mapSupplierProduct(row) : null;
  }

  async upsertSupplierProduct(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly supplierId: string;
    readonly productId: string;
    readonly supplierProductCode: string | null;
    readonly lastPurchasePrice: string | null;
    readonly isPreferred: boolean;
    readonly leadTimeDays: number | null;
    readonly isActive: boolean;
  }): Promise<SupplierProductRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const product = await tx.product.findUnique({
      where: { id: input.productId },
      select: { id: true, isActive: true, archivedAt: true },
    });
    if (!product || !product.isActive || product.archivedAt !== null) {
      throw new ValidationDomainError(
        `Product "${input.productId}" does not exist or is archived.`,
        "INVALID_PRODUCT",
      );
    }

    if (input.isPreferred) {
      await tx.supplierProduct.updateMany({
        where: {
          tenantId: input.tenantId,
          productId: input.productId,
          supplierId: { not: input.supplierId },
          isPreferred: true,
        },
        data: { isPreferred: false },
      });
    }

    await tx.supplierProduct.upsert({
      where: {
        tenantId_supplierId_productId: {
          tenantId: input.tenantId,
          supplierId: input.supplierId,
          productId: input.productId,
        },
      },
      update: {
        supplierProductCode: input.supplierProductCode,
        lastPurchasePrice: input.lastPurchasePrice,
        isPreferred: input.isPreferred,
        leadTimeDays: input.leadTimeDays,
        isActive: input.isActive,
      },
      create: {
        id: input.id,
        tenantId: input.tenantId,
        supplierId: input.supplierId,
        productId: input.productId,
        supplierProductCode: input.supplierProductCode,
        lastPurchasePrice: input.lastPurchasePrice,
        isPreferred: input.isPreferred,
        leadTimeDays: input.leadTimeDays,
        isActive: input.isActive,
      },
    });

    const saved = await this.findSupplierProduct(input.supplierId, input.productId);
    if (!saved) {
      throw new Error("Upserted supplier product link could not be reloaded.");
    }
    return saved;
  }

  async updateSupplierProduct(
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
    const tx = this.unitOfWork.getActiveTransaction();
    const existing = await this.findSupplierProduct(supplierId, productId);
    if (!existing) {
      throw new Error("Supplier product link not found for update.");
    }

    if (patch.isPreferred === true) {
      await tx.supplierProduct.updateMany({
        where: {
          tenantId: existing.tenantId,
          productId,
          supplierId: { not: supplierId },
          isPreferred: true,
        },
        data: { isPreferred: false },
      });
    }

    await tx.supplierProduct.update({
      where: { id: existing.id },
      data: patch,
    });

    const updated = await this.findSupplierProduct(supplierId, productId);
    if (!updated) {
      throw new Error("Updated supplier product link could not be reloaded.");
    }
    return updated;
  }

  async deleteSupplierProduct(supplierId: string, productId: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.supplierProduct.deleteMany({
      where: { supplierId, productId },
    });
  }
}
