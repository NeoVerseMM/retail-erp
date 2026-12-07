import { Inject, Injectable } from "@nestjs/common";
import { v7 as uuidv7 } from "uuid";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import { hasBranchPermission } from "../../../common/domain/branch-scope.js";
import {
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import {
  ATTACHMENT_REPOSITORY_PORT,
  type AttachmentRepositoryPort,
  type FileAttachmentRecord,
} from "../domain/attachment.repository.js";
import {
  type AttachmentPurposeValue,
  buildTenantObjectKey,
  detectValidMagicBytes,
  MAX_ATTACHMENT_BYTES,
  validateAttachmentPresignInput,
} from "../domain/attachment-validator.js";
import { type PresignedUploadResult, STORAGE_PORT, type StoragePort } from "./storage.port.js";

export interface SerializedAttachment {
  readonly id: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly purpose: AttachmentPurposeValue;
  readonly status: string;
  readonly createdAt: string;
}

export interface PresignAttachmentResponse {
  readonly attachment: SerializedAttachment;
  readonly upload: PresignedUploadResult;
}

export interface DownloadAttachmentResponse {
  readonly attachment: SerializedAttachment;
  readonly downloadUrl: string;
  readonly expiresAt: string;
}

const PRESIGN_EXPIRES_SECONDS = 300;
const DOWNLOAD_EXPIRES_SECONDS = 300;
const MAGIC_BYTE_PROBE_SIZE = 4096;

function serializeAttachment(record: FileAttachmentRecord): SerializedAttachment {
  return {
    id: record.id,
    filename: record.originalFilename,
    mimeType: record.mimeType,
    byteSize: record.byteSize,
    purpose: record.purpose,
    status: record.status,
    createdAt: record.createdAt.toISOString(),
  };
}

function assertWritePermissionForPurpose(
  principal: StaffTenantContext,
  purpose: AttachmentPurposeValue,
): void {
  const granted = new Set(principal.permissions);
  const allowedByPurpose: Record<AttachmentPurposeValue, readonly string[]> = {
    EXPENSE: ["expenses.write"],
    RECEIPT: ["invoices.finalize", "payments.write", "expenses.write"],
    PRODUCT: ["products.write"],
    IMPORT: ["products.write", "inventory.adjust", "customers.write", "invoices.finalize"],
  };
  const required = allowedByPurpose[purpose];
  if (!required.some((perm) => granted.has(perm))) {
    throw new ForbiddenDomainError(
      `Missing write permission for ${purpose} attachment (requires one of: ${required.join(", ")}).`,
      "INSUFFICIENT_PERMISSIONS",
    );
  }
}

const READ_PERMISSIONS_BY_PURPOSE: Record<AttachmentPurposeValue, readonly string[]> = {
  EXPENSE: ["expenses.write", "reports.read"],
  RECEIPT: ["invoices.read", "receipts.read", "invoices.finalize", "expenses.write"],
  PRODUCT: ["products.read", "products.write"],
  IMPORT: [
    "settings.read",
    "products.write",
    "inventory.adjust",
    "customers.write",
    "invoices.finalize",
  ],
};

function assertReadPermissionForPurpose(
  principal: StaffTenantContext,
  purpose: AttachmentPurposeValue,
): void {
  const granted = new Set(principal.permissions);
  const required = READ_PERMISSIONS_BY_PURPOSE[purpose];
  if (!required.some((perm) => granted.has(perm))) {
    throw new ForbiddenDomainError(
      `Missing read permission for ${purpose} attachment.`,
      "INSUFFICIENT_PERMISSIONS",
    );
  }
}

@Injectable()
export class AttachmentsService {
  constructor(
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    @Inject(ATTACHMENT_REPOSITORY_PORT) private readonly attachmentRepo: AttachmentRepositoryPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  async presignUpload(
    principal: StaffTenantContext,
    input: {
      readonly purpose: AttachmentPurposeValue;
      readonly filename: string;
      readonly mimeType: string;
      readonly byteSize: number;
    },
  ): Promise<PresignAttachmentResponse> {
    assertWritePermissionForPurpose(principal, input.purpose);

    const validated = validateAttachmentPresignInput(input);
    const attachmentId = uuidv7();
    const objectKey = buildTenantObjectKey({
      tenantId: principal.tenantId,
      purpose: input.purpose,
      attachmentId,
      safeFilename: validated.safeFilename,
      pending: true,
    });

    const upload = await this.storage.createPresignedUpload({
      attachmentId,
      objectKey,
      mimeType: validated.normalizedMimeType,
      maxBytes: input.byteSize,
      expiresInSeconds: PRESIGN_EXPIRES_SECONDS,
    });

    const record = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const created = await this.attachmentRepo.createPending({
        id: attachmentId,
        tenantId: principal.tenantId,
        bucket: this.storage.bucket,
        objectKey,
        originalFilename: validated.safeFilename,
        mimeType: validated.normalizedMimeType,
        byteSize: input.byteSize,
        purpose: input.purpose,
        uploadedById: principal.actorId,
      });

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "ATTACHMENT_PRESIGNED",
        entityType: "file_attachments",
        entityId: created.id,
        newValues: {
          purpose: created.purpose,
          filename: created.originalFilename,
          mimeType: created.mimeType,
          byteSize: created.byteSize,
        },
      });

      return created;
    });

    return {
      attachment: serializeAttachment(record),
      upload,
    };
  }

  async confirmUpload(
    principal: StaffTenantContext,
    attachmentId: string,
  ): Promise<SerializedAttachment> {
    const existing = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const record = await this.attachmentRepo.findById(principal.tenantId, attachmentId);
      if (!record) {
        throw new NotFoundDomainError("Attachment not found.", "ATTACHMENT_NOT_FOUND");
      }
      assertWritePermissionForPurpose(principal, record.purpose);
      return record;
    });

    if (existing.status === "VERIFIED") {
      return serializeAttachment(existing);
    }

    if (existing.status === "FAILED") {
      throw new ValidationDomainError(
        "Attachment failed verification and cannot be confirmed.",
        "ATTACHMENT_VERIFICATION_FAILED",
      );
    }

    const head = await this.storage.headObject(existing.objectKey);
    if (!head.exists || head.contentLength === null) {
      throw new ValidationDomainError(
        "Uploaded object was not found in storage.",
        "UPLOADED_OBJECT_NOT_FOUND",
      );
    }

    let failure: { readonly message: string; readonly code: string } | null = null;
    if (
      head.contentLength <= 0 ||
      head.contentLength > existing.byteSize ||
      head.contentLength > MAX_ATTACHMENT_BYTES
    ) {
      failure = {
        message: "Uploaded object size does not match presigned policy limits.",
        code: "INVALID_ATTACHMENT_SIZE",
      };
    } else {
      const probeBytes = await this.storage.readObjectHead(
        existing.objectKey,
        MAGIC_BYTE_PROBE_SIZE,
      );
      if (!detectValidMagicBytes(probeBytes, existing.mimeType)) {
        failure = {
          message: `Uploaded file content does not match declared MIME type "${existing.mimeType}".`,
          code: "INVALID_FILE_CONTENT",
        };
      }
    }

    if (failure) {
      const failureOutcome = await this.unitOfWork.runInTenantTransaction(principal, async () => {
        const current = await this.attachmentRepo.findByIdForUpdate(
          principal.tenantId,
          existing.id,
        );
        if (!current) {
          return { kind: "not_found" as const };
        }
        if (current.status === "VERIFIED") {
          return { kind: "verified" as const, record: current };
        }
        if (current.status === "PENDING") {
          await this.attachmentRepo.updateStatus(principal.tenantId, current.id, "FAILED");
        }
        return { kind: "failed" as const };
      });

      if (failureOutcome.kind === "not_found") {
        throw new NotFoundDomainError("Attachment not found.", "ATTACHMENT_NOT_FOUND");
      }
      if (failureOutcome.kind === "verified") {
        return serializeAttachment(failureOutcome.record);
      }
      await this.storage.deleteObject(existing.objectKey).catch(() => undefined);
      throw new ValidationDomainError(failure.message, failure.code);
    }

    const verifiedObjectKey = buildTenantObjectKey({
      tenantId: principal.tenantId,
      purpose: existing.purpose,
      attachmentId: existing.id,
      safeFilename: existing.originalFilename,
    });
    await this.storage.promoteObject(existing.objectKey, verifiedObjectKey);

    const actualByteSize = head.contentLength;
    return this.unitOfWork.runInTenantTransaction(principal, async () => {
      const current = await this.attachmentRepo.findByIdForUpdate(principal.tenantId, existing.id);
      if (!current) {
        throw new NotFoundDomainError("Attachment not found.", "ATTACHMENT_NOT_FOUND");
      }
      if (current.status === "VERIFIED") {
        return serializeAttachment(current);
      }
      if (current.status === "FAILED") {
        throw new ValidationDomainError(
          "Attachment failed verification and cannot be confirmed.",
          "ATTACHMENT_VERIFICATION_FAILED",
        );
      }

      const verified = await this.attachmentRepo.updateStatus(
        principal.tenantId,
        current.id,
        "VERIFIED",
        actualByteSize,
        verifiedObjectKey,
      );

      await this.auditLogs.recordInCurrentTx({
        tenantId: principal.tenantId,
        actorId: principal.actorId,
        actorType: "STAFF",
        action: "ATTACHMENT_VERIFIED",
        entityType: "file_attachments",
        entityId: verified.id,
        oldValues: {
          status: current.status,
          byteSize: current.byteSize,
          objectKey: current.objectKey,
        },
        newValues: {
          status: verified.status,
          byteSize: verified.byteSize,
          objectKey: verified.objectKey,
        },
      });

      return serializeAttachment(verified);
    });
  }

  async getDownloadUrl(
    principal: StaffTenantContext,
    attachmentId: string,
  ): Promise<DownloadAttachmentResponse> {
    const record = await this.unitOfWork.runInTenantTransaction(principal, async () => {
      const existing = await this.attachmentRepo.findById(principal.tenantId, attachmentId);
      if (!existing) {
        throw new NotFoundDomainError("Attachment not found.", "ATTACHMENT_NOT_FOUND");
      }

      assertReadPermissionForPurpose(principal, existing.purpose);

      if (existing.status !== "VERIFIED") {
        throw new ValidationDomainError(
          "Attachment must be verified before download.",
          "ATTACHMENT_NOT_VERIFIED",
        );
      }

      if (!principal.isOwner && existing.purpose !== "PRODUCT") {
        const linkedBranchIds = this.attachmentRepo.findLinkedBranchIds
          ? await this.attachmentRepo.findLinkedBranchIds(principal.tenantId, existing.id)
          : [];
        if (linkedBranchIds.length > 0) {
          const requiredPerms = READ_PERMISSIONS_BY_PURPOSE[existing.purpose];
          const canAccessAnyLinkedBranch = linkedBranchIds.some((branchId) =>
            requiredPerms.some((perm) => hasBranchPermission(principal, branchId, perm)),
          );
          if (!canAccessAnyLinkedBranch) {
            throw new ForbiddenDomainError(
              "You do not have access to this branch's attachment.",
              "BRANCH_ACCESS_DENIED",
            );
          }
        } else if (
          principal.allowedBranchIds !== undefined &&
          existing.uploadedById !== principal.actorId
        ) {
          throw new ForbiddenDomainError(
            "You do not have access to this unlinked attachment.",
            "BRANCH_ACCESS_DENIED",
          );
        }
      }

      return existing;
    });

    const signed = await this.storage.createSignedDownloadUrl({
      attachmentId: record.id,
      objectKey: record.objectKey,
      filename: record.originalFilename,
      mimeType: record.mimeType,
      expiresInSeconds: DOWNLOAD_EXPIRES_SECONDS,
    });

    return {
      attachment: serializeAttachment(record),
      downloadUrl: signed.downloadUrl,
      expiresAt: signed.expiresAt,
    };
  }
}
