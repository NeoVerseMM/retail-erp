import type { AttachmentPurposeValue, AttachmentStatusValue } from "./attachment-validator.js";

export interface FileAttachmentRecord {
  readonly id: string;
  readonly tenantId: string;
  readonly bucket: string;
  readonly objectKey: string;
  readonly originalFilename: string;
  readonly mimeType: string;
  readonly byteSize: number;
  readonly purpose: AttachmentPurposeValue;
  readonly status: AttachmentStatusValue;
  readonly uploadedById: string;
  readonly createdAt: Date;
}

export interface AttachmentRepositoryPort {
  createPending(input: {
    readonly id: string;
    readonly tenantId: string;
    readonly bucket: string;
    readonly objectKey: string;
    readonly originalFilename: string;
    readonly mimeType: string;
    readonly byteSize: number;
    readonly purpose: AttachmentPurposeValue;
    readonly uploadedById: string;
  }): Promise<FileAttachmentRecord>;

  findById(tenantId: string, attachmentId: string): Promise<FileAttachmentRecord | null>;

  findByIdForUpdate(tenantId: string, attachmentId: string): Promise<FileAttachmentRecord | null>;

  updateStatus(
    tenantId: string,
    attachmentId: string,
    status: AttachmentStatusValue,
    actualByteSize?: number,
    objectKey?: string,
  ): Promise<FileAttachmentRecord>;

  findLinkedBranchIds?(tenantId: string, attachmentId: string): Promise<readonly string[]>;
}

export const ATTACHMENT_REPOSITORY_PORT = Symbol("ATTACHMENT_REPOSITORY_PORT");
