import { Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import { ConflictDomainError } from "../../../common/domain/domain-error.js";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import { Prisma } from "../../../generated/prisma/client.js";
import type { RoleRecord, RoleRepositoryPort } from "../domain/role.repository.js";

function mapRoleRow(row: {
  id: string;
  tenantId: string;
  name: string;
  description: string | null;
  maxDiscountPercent: { toFixed: (digits: number) => string };
  isSystem: boolean;
  createdAt: Date;
  updatedAt: Date;
  rolePermissions: Array<{ permission: { code: string } }>;
}): RoleRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    name: row.name,
    description: row.description,
    maxDiscountPercent: row.maxDiscountPercent.toFixed(2),
    isSystem: row.isSystem,
    permissionCodes: row.rolePermissions.map((rp) => rp.permission.code).sort(),
    createdAt: row.createdAt,
    updatedAt: row.updatedAt,
  };
}

@Injectable()
export class PrismaRoleRepository implements RoleRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async listAll(): Promise<readonly RoleRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.role.findMany({
      include: {
        rolePermissions: {
          include: { permission: { select: { code: true } } },
        },
      },
      orderBy: [{ isSystem: "desc" }, { name: "asc" }],
    });
    return rows.map(mapRoleRow);
  }

  async findById(id: string): Promise<RoleRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.role.findUnique({
      where: { id },
      include: {
        rolePermissions: {
          include: { permission: { select: { code: true } } },
        },
      },
    });
    return row ? mapRoleRow(row) : null;
  }

  async findPermissionIdsByCodes(codes: readonly string[]): Promise<ReadonlyMap<string, string>> {
    if (codes.length === 0) {
      return new Map();
    }
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.permission.findMany({
      where: { code: { in: [...codes] } },
      select: { id: true, code: true },
    });
    return new Map(rows.map((r) => [r.code, r.id]));
  }

  async create(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly name: string;
    readonly description?: string | null;
    readonly maxDiscountPercent: string;
    readonly permissionIds: readonly string[];
  }): Promise<RoleRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.role.create({
        data: {
          id: input.id,
          tenantId: input.tenantId,
          name: input.name,
          description: input.description ?? null,
          maxDiscountPercent: input.maxDiscountPercent,
          isSystem: false,
        },
      });

      if (input.permissionIds.length > 0) {
        await tx.rolePermission.createMany({
          data: input.permissionIds.map((permissionId) => ({
            id: uuidv7(),
            tenantId: input.tenantId,
            roleId: input.id,
            permissionId,
          })),
        });
      }

      const reloaded = await tx.role.findUniqueOrThrow({
        where: { id: input.id },
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true } } },
          },
        },
      });
      return mapRoleRow(reloaded);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Role "${input.name}" already exists in this tenant.`,
          "ROLE_NAME_CONFLICT",
        );
      }
      throw error;
    }
  }

  async update(
    id: string,
    tenantId: string,
    patch: {
      readonly name?: string;
      readonly description?: string | null;
      readonly maxDiscountPercent?: string;
      readonly permissionIds?: readonly string[];
    },
  ): Promise<RoleRecord> {
    try {
      const tx = this.unitOfWork.getActiveTransaction();
      await tx.role.update({
        where: { id },
        data: {
          ...(patch.name !== undefined ? { name: patch.name } : {}),
          ...(patch.description !== undefined ? { description: patch.description } : {}),
          ...(patch.maxDiscountPercent !== undefined
            ? { maxDiscountPercent: patch.maxDiscountPercent }
            : {}),
        },
      });

      if (patch.permissionIds !== undefined) {
        await tx.rolePermission.deleteMany({ where: { tenantId, roleId: id } });
        if (patch.permissionIds.length > 0) {
          await tx.rolePermission.createMany({
            data: patch.permissionIds.map((permissionId) => ({
              id: uuidv7(),
              tenantId,
              roleId: id,
              permissionId,
            })),
          });
        }
      }

      const reloaded = await tx.role.findUniqueOrThrow({
        where: { id },
        include: {
          rolePermissions: {
            include: { permission: { select: { code: true } } },
          },
        },
      });
      return mapRoleRow(reloaded);
    } catch (error) {
      if (error instanceof Prisma.PrismaClientKnownRequestError && error.code === "P2002") {
        throw new ConflictDomainError(
          `Role "${patch.name ?? ""}" already exists in this tenant.`,
          "ROLE_NAME_CONFLICT",
        );
      }
      throw error;
    }
  }
}
