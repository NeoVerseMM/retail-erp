import { randomUUID } from "node:crypto";
import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { Prisma } from "../../../generated/prisma-business/client.js";
import type {
  AuditActorType,
  AuditLogEntry,
  AuditLogRepositoryPort,
  ListAuditLogsFilter,
  RecordAuditLogInput,
} from "../domain/audit-log.repository.js";

function toJsonObject(value: Prisma.JsonValue | null): Record<string, unknown> | null {
  if (typeof value === "object" && value !== null && !Array.isArray(value)) {
    return value as Record<string, unknown>;
  }
  return null;
}

@Injectable()
export class PrismaAuditLogRepository implements AuditLogRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async append(input: RecordAuditLogInput): Promise<void> {
    const tx = this.unitOfWork.getActiveTransaction();
    await tx.auditLog.create({
      data: {
        id: randomUUID(),
        tenantId: input.tenantId,
        actorId: input.actorId,
        actorType: input.actorType,
        action: input.action,
        entityType: input.entityType,
        entityId: input.entityId,
        ...(input.oldValues ? { oldValues: input.oldValues as Prisma.InputJsonValue } : {}),
        ...(input.newValues ? { newValues: input.newValues as Prisma.InputJsonValue } : {}),
        requestId: input.requestId,
        ipAddress: input.ipAddress ?? null,
      },
    });
  }

  async listPaginated(filter: ListAuditLogsFilter): Promise<{
    readonly items: readonly AuditLogEntry[];
    readonly totalItems: number;
  }> {
    const tx = this.unitOfWork.getActiveTransaction();
    const where: Prisma.AuditLogWhereInput = {
      ...(filter.entityType ? { entityType: filter.entityType } : {}),
      ...(filter.entityId ? { entityId: filter.entityId } : {}),
      ...(filter.action ? { action: filter.action } : {}),
    };

    const rows = await tx.auditLog.findMany({
      where,
      orderBy: [{ createdAt: filter.sortOrder }, { id: "asc" }],
      skip: (filter.page - 1) * filter.limit,
      take: filter.limit,
    });
    const totalItems = await tx.auditLog.count({ where });

    return {
      items: rows.map((row) => ({
        id: row.id,
        tenantId: row.tenantId,
        actorId: row.actorId,
        actorType: row.actorType as AuditActorType,
        action: row.action,
        entityType: row.entityType,
        entityId: row.entityId,
        oldValues: toJsonObject(row.oldValues),
        newValues: toJsonObject(row.newValues),
        requestId: row.requestId,
        ipAddress: row.ipAddress,
        createdAt: row.createdAt,
      })),
      totalItems,
    };
  }
}
