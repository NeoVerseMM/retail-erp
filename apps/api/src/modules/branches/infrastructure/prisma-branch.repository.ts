import { Injectable } from "@nestjs/common";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { BranchRecord, BranchRepositoryPort } from "../domain/branch.repository.js";

@Injectable()
export class PrismaBranchRepository implements BranchRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listPaginated(filter: {
    readonly allowedBranchIds?: readonly string[];
    readonly isActive?: boolean;
    readonly page: number;
    readonly limit: number;
    readonly sortOrder: "asc" | "desc";
  }): Promise<{
    readonly items: readonly BranchRecord[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const where: Prisma.BranchWhereInput = {
      ...(filter.allowedBranchIds ? { id: { in: [...filter.allowedBranchIds] } } : {}),
      ...(filter.isActive !== undefined ? { isActive: filter.isActive } : {}),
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
      readonly address?: string | null;
      readonly phone?: string | null;
      readonly isDefault?: boolean;
      readonly isActive?: boolean;
    },
  ): Promise<BranchRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.branch.update({
      where: { id },
      data: patch,
    });
  }
}
