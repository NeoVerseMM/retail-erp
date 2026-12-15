import { Injectable } from "@nestjs/common";
import { buildMyanmarSearchVariants } from "@retail-erp/shared-utils";
import { ConflictDomainError, NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { PlatformPrismaService } from "../../../common/infrastructure/database/platform-prisma.service.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  BranchLinkedUsageSummary,
  BranchRecord,
  BranchRepositoryPort,
} from "../domain/branch.repository.js";

@Injectable()
export class PrismaBranchRepository implements BranchRepositoryPort {
  constructor(
    private readonly unitOfWork: PrismaUnitOfWork,
    private readonly platformPrisma: PlatformPrismaService,
  ) {}

  async listPaginated(filter: {
    readonly allowedBranchIds?: readonly string[];
    readonly isActive?: boolean;
    readonly search?: string;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<{
    readonly items: readonly BranchRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const searchVariants = filter.search ? buildMyanmarSearchVariants(filter.search) : [];
    const where: Prisma.BranchWhereInput = {
      ...(filter.allowedBranchIds ? { id: { in: [...filter.allowedBranchIds] } } : {}),
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
      ...(searchVariants.length > 0
        ? {
            OR: searchVariants.flatMap((variant) => [
              { code: { contains: variant, mode: "insensitive" } },
              { name: { contains: variant, mode: "insensitive" } },
              { nameSecondary: { contains: variant, mode: "insensitive" } },
            ]),
          }
        : {}),
    };

    const items = await tx.branch.findMany({
      where,
      orderBy: [{ isDefault: "desc" }, { createdAt: filter.sortOrder }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });
    const totalItems = await tx.branch.count({ where });

    return { items, totalItems };
  }

  async findById(id: string): Promise<BranchRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.branch.findUnique({ where: { id } });
  }

  async getSubscriptionMaxBranches(tenantId: string): Promise<number | null> {
    const sub = await this.platformPrisma.subscription.findFirst({
      where: { tenantId, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
      include: { plan: { select: { maxBranches: true } } },
      orderBy: { createdAt: "desc" },
    });
    return sub?.plan.maxBranches ?? null;
  }

  async countActiveBranches(tenantId: string): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    // Serialize concurrent branch creation/reactivation quota checks per tenant in this transaction.
    await tx.$executeRaw`
      SELECT pg_advisory_xact_lock(
        hashtext('branch_quota'),
        hashtext(${tenantId})
      )
    `;
    return tx.branch.count({
      where: {
        tenantId,
        isActive: true,
        archivedAt: null,
      },
    });
  }

  async clearDefaultBranch(excludeId?: string): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.branch.updateMany({
      where: {
        isDefault: true,
        ...(excludeId ? { id: { not: excludeId } } : {}),
      },
      data: { isDefault: false },
    });
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly address?: string | null;
    readonly phone?: string | null;
    readonly isDefault: boolean;
    readonly isActive: boolean;
  }): Promise<BranchRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.branch.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          address: input.address ?? null,
          phone: input.phone ?? null,
          isDefault: input.isDefault,
          isActive: input.isActive,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Branch code "${input.code}" already exists in this tenant.`,
          "BRANCH_CODE_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: {
      readonly name?: string;
      readonly nameSecondary?: string | null;
      readonly address?: string | null;
      readonly phone?: string | null;
      readonly isDefault?: boolean;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<BranchRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.branch.update({
      where: { id },
      data: patch,
    });
  }

  async countLinkedUsage(id: string): Promise<BranchLinkedUsageSummary> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.branch.findUnique({
      where: { id },
      select: {
        _count: {
          select: {
            roleAssignments: true,
            numberSequences: true,
            inventoryBalances: true,
            inventoryMovements: true,
            stockAdjustments: true,
            purchases: true,
            sales: true,
            invoices: true,
            discountOverrideApprovals: true,
            payments: true,
            salesReturns: true,
            expenses: true,
          },
        },
      },
    });

    if (!row) {
      return {
        roleAssignments: 0,
        numberSequences: 0,
        inventoryBalances: 0,
        inventoryMovements: 0,
        stockAdjustments: 0,
        purchases: 0,
        sales: 0,
        invoices: 0,
        discountOverrideApprovals: 0,
        payments: 0,
        salesReturns: 0,
        expenses: 0,
      };
    }

    return row._count;
  }

  async deleteById(id: string): Promise<void> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.branch.delete({ where: { id } });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError) {
        if (error.code === "P2003") {
          throw new ConflictDomainError(
            "Cannot delete branch because it has linked shop records. Deactivate the branch instead.",
            "BRANCH_IN_USE",
          );
        }
        if (error.code === "P2025") {
          throw new NotFoundDomainError(`Branch "${id}" not found.`, "BRANCH_NOT_FOUND");
        }
      }
      throw error;
    }
  }
}
