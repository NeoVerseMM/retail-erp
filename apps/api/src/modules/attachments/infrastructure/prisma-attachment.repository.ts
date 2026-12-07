import { Injectable } from "@nestjs/common";
import { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { FileAttachment as PrismaFileAttachment } from "../../../generated/prisma-business/client.js";
import type {
  AttachmentRepositoryPort,
  FileAttachmentRecord,
} from "../domain/attachment.repository.js";
import type {
  AttachmentPurposeValue,
  AttachmentStatusValue,
} from "../domain/attachment-validator.js";

function mapAttachment(row: PrismaFileAttachment): FileAttachmentRecord {
  return {
    id: row.id,
    tenantId: row.tenantId,
    bucket: row.bucket,
    objectKey: row.objectKey,
    originalFilename: row.originalFilename,
    mimeType: row.mimeType,
    byteSize: Number(row.byteSize),
    purpose: row.purpose as AttachmentPurposeValue,
    status: row.status as AttachmentStatusValue,
    uploadedById: row.uploadedById,
    createdAt: row.createdAt,
  };
}

@Injectable()
export class PrismaAttachmentRepository implements AttachmentRepositoryPort {
  constructor(private readonly unitOfWork: PrismaUnitOfWork) {}

  async createPending(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly bucket: string;
    readonly objectKey: string;
    readonly originalFilename: string;
    readonly mimeType: string;
    readonly byteSize: number;
    readonly purpose: AttachmentPurposeValue;
    readonly uploadedById: string;
  }): Promise<FileAttachmentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.fileAttachment.create({
      data: {
        id: input.id,
        tenantId: input.tenantId,
        bucket: input.bucket,
        objectKey: input.objectKey,
        originalFilename: input.originalFilename,
        mimeType: input.mimeType,
        byteSize: BigInt(input.byteSize),
        purpose: input.purpose,
        status: "PENDING",
        uploadedById: input.uploadedById,
      },
    });
    return mapAttachment(row);
  }

  async findById(tenantId: string, attachmentId: string): Promise<FileAttachmentRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.fileAttachment.findUnique({
      where: {
        tenantId_id: { tenantId, id: attachmentId },
      },
    });
    return row ? mapAttachment(row) : null;
  }

  async findByIdForUpdate(
    tenantId: string,
    attachmentId: string,
  ): Promise<FileAttachmentRecord | null> {
    const tx = this.unitOfWork.getActiveTransaction();
    const rows = await tx.$queryRaw<
      Array<{
        id: string;
        tenant_id: string;
        bucket: string;
        object_key: string;
        original_filename: string;
        mime_type: string;
        byte_size: bigint;
        purpose: AttachmentPurposeValue;
        status: AttachmentStatusValue;
        uploaded_by_id: string;
        created_at: Date;
      }>
    >`
      SELECT "id", "tenant_id", "bucket", "object_key", "original_filename", "mime_type",
             "byte_size", "purpose", "status", "uploaded_by_id", "created_at"
      FROM "business"."file_attachments"
      WHERE "tenant_id" = ${tenantId}::uuid
        AND "id" = ${attachmentId}::uuid
      FOR UPDATE
    `;

    const row = rows[0];
    if (!row) {
      return null;
    }

    return {
      id: row.id,
      tenantId: row.tenant_id,
      bucket: row.bucket,
      objectKey: row.object_key,
      originalFilename: row.original_filename,
      mimeType: row.mime_type,
      byteSize: Number(row.byte_size),
      purpose: row.purpose,
      status: row.status,
      uploadedById: row.uploaded_by_id,
      createdAt: row.created_at,
    };
  }

  async updateStatus(
    tenantId: string,
    attachmentId: string,
    status: AttachmentStatusValue,
    actualByteSize?: number,
    objectKey?: string,
  ): Promise<FileAttachmentRecord> {
    const tx = this.unitOfWork.getActiveTransaction();
    const row = await tx.fileAttachment.update({
      where: {
        tenantId_id: { tenantId, id: attachmentId },
      },
      data: {
        status,
        ...(actualByteSize !== undefined ? { byteSize: BigInt(actualByteSize) } : {}),
        ...(objectKey !== undefined ? { objectKey } : {}),
      },
    });
    return mapAttachment(row);
  }

  async findLinkedBranchIds(tenantId: string, attachmentId: string): Promise<readonly string[]> {
    const tx = this.unitOfWork.getActiveTransaction();
    const expenses = await tx.expense.findMany({
      where: { tenantId, attachmentId },
      select: { branchId: true },
    });
    const invoices = await tx.invoice.findMany({
      where: { tenantId, attachmentId },
      select: { branchId: true },
    });
    const branchIds = new Set<string>();
    for (const exp of expenses) {
      branchIds.add(exp.branchId);
    }
    for (const inv of invoices) {
      branchIds.add(inv.branchId);
    }
    return [...branchIds];
  }
}
