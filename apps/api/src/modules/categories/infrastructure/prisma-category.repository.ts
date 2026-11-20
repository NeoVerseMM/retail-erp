import { Injectable } from "@nestjs/common";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { CategoryRecord, CategoryRepositoryPort } from "../domain/category.repository.js";

@Injectable()
export class PrismaCategoryRepository implements CategoryRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listAll(includeArchived: boolean): Promise<readonly CategoryRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.category.findMany({
      where: includeArchived ? {} : { archivedAt: null, isActive: true },
      orderBy: [{ name: "asc" }],
    });
  }

  async findById(id: string): Promise<CategoryRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.category.findUnique({ where: { id } });
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly parentId: string | null;
    readonly name: string;
    readonly isActive: boolean;
  }): Promise<CategoryRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.category.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          parentId: input.parentId,
          name: input.name,
          isActive: input.isActive,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Category "${input.name}" already exists under this parent.`,
          "CATEGORY_NAME_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: {
      readonly parentId?: string | null;
      readonly name?: string;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<CategoryRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.category.update({
        where: { id },
        data: patch,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          "Category name already exists under this parent.",
          "CATEGORY_NAME_CONFLICT",
        );
      }
      throw error;
    }
  }
}
