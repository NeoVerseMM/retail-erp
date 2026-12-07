import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type {
  CreatePrintLogInput,
  PrintDocumentTypeValue,
  PrintLogRecord,
  PrintLogRepositoryPort,
} from "../domain/print-log.repository.js";

@Injectable()
export class PrismaPrintLogRepository implements PrintLogRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async verifyDocumentInBranch(
    tenantId: string,
    branchId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<boolean> {
    const tx = this.unitOfWork.getActiveTransaction();
    const branch = await tx.branch.findFirst({
      where: { id: branchId, tenantId, isActive: true },
      select: { id: true },
    });
    if (!branch) {
      return false;
    }

    switch (documentType) {
      case "INVOICE": {
        const inv = await tx.invoice.findFirst({
          where: { id: documentId, tenantId, branchId },
          select: { id: true, status: true },
        });
        return Boolean(inv && inv.status !== "DRAFT");
      }
      case "RECEIPT": {
        const rec = await tx.receipt.findFirst({
          where: { id: documentId, tenantId, payment: { branchId } },
          select: { id: true },
        });
        return Boolean(rec);
      }
      case "DAILY_CLOSING": {
        const closing = await tx.dailyClosing.findFirst({
          where: { id: documentId, tenantId, branchId },
          select: { id: true },
        });
        return Boolean(closing);
      }
      case "STATEMENT": {
        const customer = await tx.customer.findFirst({
          where: { id: documentId, tenantId },
          select: { id: true },
        });
        if (customer) {
          return true;
        }
        const supplier = await tx.supplier.findFirst({
          where: { id: documentId, tenantId },
          select: { id: true },
        });
        return Boolean(supplier);
      }
    }
  }

  async nextPrintNumberLocked(
    tenantId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<number> {
    const tx = this.unitOfWork.getActiveTransaction();
    const lockKey = `${tenantId}:${documentType}:${documentId}`;
    await tx.$executeRaw`SELECT pg_advisory_xact_lock(hashtext(${lockKey}))`;

    const latest = await tx.documentPrintLog.aggregate({
      where: {
        tenantId,
        documentType,
        documentId,
      },
      _max: { printNumber: true },
    });

    return (latest._max.printNumber ?? 0) + 1;
  }

  async create(input: CreatePrintLogInput): Promise<PrintLogRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const created = await tx.documentPrintLog.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        branchId: input.branchId,
        documentType: input.documentType,
        documentId: input.documentId,
        printNumber: input.printNumber,
        isReprint: input.isReprint,
        printedById: input.printedById,
        approvedById: input.approvedById,
        paperWidthMm: input.paperWidthMm,
        reason: input.reason,
      },
    });

    const userMap = await this.loadUserNames([created.printedById, created.approvedById]);
    return {
      id: created.id,
      tenantId: created.tenantId,
      branchId: created.branchId,
      documentType: created.documentType,
      documentId: created.documentId,
      printNumber: created.printNumber,
      isReprint: created.isReprint,
      printedById: created.printedById,
      printedByName: userMap.get(created.printedById) ?? null,
      approvedById: created.approvedById,
      approvedByName: created.approvedById ? (userMap.get(created.approvedById) ?? null) : null,
      paperWidthMm: created.paperWidthMm,
      reason: created.reason,
      printedAt: created.printedAt,
    };
  }

  async listByDocument(
    tenantId: string,
    documentType: PrintDocumentTypeValue,
    documentId: string,
  ): Promise<readonly PrintLogRecord[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.documentPrintLog.findMany({
      where: {
        tenantId,
        documentType,
        documentId,
      },
      orderBy: [{ printNumber: "asc" }],
    });

    const userMap = await this.loadUserNames(
      rows.flatMap((row) => [row.printedById, row.approvedById]),
    );

    return rows.map((row) => ({
      id: row.id,
      tenantId: row.tenantId,
      branchId: row.branchId,
      documentType: row.documentType,
      documentId: row.documentId,
      printNumber: row.printNumber,
      isReprint: row.isReprint,
      printedById: row.printedById,
      printedByName: userMap.get(row.printedById) ?? null,
      approvedById: row.approvedById,
      approvedByName: row.approvedById ? (userMap.get(row.approvedById) ?? null) : null,
      paperWidthMm: row.paperWidthMm,
      reason: row.reason,
      printedAt: row.printedAt,
    }));
  }

  private async loadUserNames(
    rawIds: ReadonlyArray<string | null | undefined>,
  ): Promise<Map<string, string>> {
    const ids = [...new Set(rawIds.filter((id): id is string => Boolean(id)))];
    const map = new Map<string, string>();
    if (ids.length === 0) {
      return map;
    }
    const users = await this.unitOfWork.getPlatformClient().user.findMany({
      where: { id: { in: ids } },
      select: { id: true, fullName: true },
    });
    for (const user of users) {
      map.set(user.id, user.fullName);
    }
    return map;
  }
}
