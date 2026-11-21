import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants } from "@retail-erp/shared-utils";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type {
  ListSuppliersFilter,
  SupplierRecord,
  SupplierRepositoryPort,
} from "../domain/supplier.repository.js";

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
          (entry._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(4),
        );
      }
    }

    return {
      items: rows.map((row) => ({
        ...row,
        outstandingApBalance: balanceMap.get(row.id) ?? "0.0000",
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
      outstandingApBalance: (aggregate._sum.outstandingAmount ?? new Prisma.Decimal(0)).toFixed(4),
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
        outstandingApBalance: "0.0000",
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
}
