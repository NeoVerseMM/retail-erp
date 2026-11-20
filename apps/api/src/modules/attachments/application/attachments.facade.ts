import { Inject, Injectable } from "@nestjs/common";
import { NotFoundDomainError, ValidationDomainError } from "../../../common/domain/domain-error.js";
import {
  ATTACHMENT_REPOSITORY_PORT,
  type AttachmentRepositoryPort,
  type FileAttachmentRecord,
} from "../domain/attachment.repository.js";
import {
  type AttachmentPurposeValue,
  detectValidMagicBytes,
} from "../domain/attachment-validator.js";
import { STORAGE_PORT, type StoragePort } from "./storage.port.js";

@Injectable()
export class AttachmentsFacade {
  constructor(
    @Inject(ATTACHMENT_REPOSITORY_PORT) private readonly attachmentRepo: AttachmentRepositoryPort,
    @Inject(STORAGE_PORT) private readonly storage: StoragePort,
  ) {}

  async requireVerifiedAttachmentInCurrentTx(
    tenantId: string,
    attachmentId: string,
    expectedPurpose?: AttachmentPurposeValue,
  ): Promise<FileAttachmentRecord> {
    const record = await this.attachmentRepo.findById(tenantId, attachmentId);
    if (!record) {
      throw new NotFoundDomainError("Attachment not found.", "ATTACHMENT_NOT_FOUND");
    }
    if (record.status !== "VERIFIED") {
      throw new ValidationDomainError(
        "Attachment has not been verified.",
        "ATTACHMENT_NOT_VERIFIED",
      );
    }
    if (expectedPurpose && record.purpose !== expectedPurpose) {
      throw new ValidationDomainError(
        `Attachment purpose must be ${expectedPurpose}.`,
        "ATTACHMENT_PURPOSE_MISMATCH",
      );
    }
    return record;
  }

  async readVerifiedBuffer(attachment: FileAttachmentRecord, maxBytes: number): Promise<Buffer> {
    const buffer = await this.storage.readObjectBuffer(attachment.objectKey, maxBytes);
    if (buffer.length > maxBytes) {
      throw new ValidationDomainError(
        `Attachment exceeds maximum allowed size (${maxBytes} bytes).`,
        "ATTACHMENT_SIZE_EXCEEDED",
      );
    }
    if (!detectValidMagicBytes(buffer.subarray(0, 4096), attachment.mimeType)) {
      throw new ValidationDomainError(
        "Attachment binary content failed verification.",
        "INVALID_FILE_CONTENT",
      );
    }
    return buffer;
  }
}
