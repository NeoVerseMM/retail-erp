import { Injectable } from "@nestjs/common";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { BrandRecord, BrandRepositoryPort } from "../domain/brand.repository.js";

@Injectable()
export class PrismaBrandRepository implements BrandRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listAll(includeArchived: boolean): Promise<readonly BrandRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.brand.findMany({
      where: includeArchived ? {} : { archivedAt: null, isActive: true },
      orderBy: [{ name: "asc" }],
    });
  }

  async findById(id: string): Promise<BrandRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.brand.findUnique({ where: { id } });
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly isActive: boolean;
  }): Promise<BrandRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.brand.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          name: input.name,
          isActive: input.isActive,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Brand "${input.name}" already exists.`,
          "BRAND_NAME_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    patch: {
      readonly name?: string;
      readonly isActive?: boolean;
      readonly archivedAt?: Date | null;
    },
  ): Promise<BrandRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.brand.update({
        where: { id },
        data: patch,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError("Brand name already exists.", "BRAND_NAME_CONFLICT");
      }
      throw error;
    }
  }
}
