import { Injectable } from "@nestjs/common";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma-business/client.js";
import type { UnitRecord, UnitRepositoryPort } from "../domain/unit.repository.js";

@Injectable()
export class PrismaUnitRepository implements UnitRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listAll(): Promise<readonly UnitRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.unit.findMany({
      orderBy: [{ code: "asc" }],
    });
  }

  async findById(id: string): Promise<UnitRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    return tx.unit.findUnique({ where: { id } });
  }

  async hasFractionalInventoryOnBaseUnit(unitId: string): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<Array<{ exists_fractional: boolean }>>`
      SELECT EXISTS (
        SELECT 1
        FROM business.inventory AS inv
        JOIN business.products AS p
          ON p.tenant_id = inv.tenant_id
         AND p.id = inv.product_id
        WHERE p.base_unit_id = ${unitId}::uuid
          AND inv.quantity_on_hand <> TRUNC(inv.quantity_on_hand)
      ) AS exists_fractional
    `;
    return rows[0]?.exists_fractional ?? false;
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly code: string;
    readonly name: string;
    readonly nameSecondary?: string | null;
    readonly allowsDecimal: boolean;
  }): Promise<UnitRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.unit.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          code: input.code,
          name: input.name,
          nameSecondary: input.nameSecondary ?? null,
          allowsDecimal: input.allowsDecimal,
        },
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Unit code "${input.code}" already exists.`,
          "UNIT_CODE_CONFLICT",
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
      readonly allowsDecimal?: boolean;
    },
  ): Promise<UnitRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      return await tx.unit.update({
        where: { id },
        data: patch,
      });
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError("Unit code already exists.", "UNIT_CODE_CONFLICT");
      }
      throw error;
    }
  }
}
