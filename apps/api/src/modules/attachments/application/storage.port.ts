export interface PresignedUploadResult {
  readonly method: "POST" | "PUT";
  readonly uploadUrl: string;
  readonly fields: Record<string, string>;
  readonly headers: Record<string, string>;
  readonly expiresAt: string;
}

export interface StoredObjectMetadata {
  readonly exists: boolean;
  readonly contentLength: number | null;
  readonly contentType: string | null;
}

export interface SignedDownloadResult {
  readonly downloadUrl: string;
  readonly expiresAt: string;
}

export interface StoragePort {
  readonly driverName: "s3" | "local" | "disabled";
  readonly bucket: string;

  createPresignedUpload(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly mimeType: string;
    readonly maxBytes: number;
    readonly expiresInSeconds: number;
  }): Promise<PresignedUploadResult>;

  headObject(objectKey: string): Promise<StoredObjectMetadata>;

  readObjectHead(objectKey: string, maxBytes: number): Promise<Buffer>;

  readObjectBuffer(objectKey: string, maxBytes: number): Promise<Buffer>;

  promoteObject(sourceKey: string, destinationKey: string): Promise<void>;

  deleteObject(objectKey: string): Promise<void>;

  createSignedDownloadUrl(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly filename: string;
    readonly mimeType: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedDownloadResult>;
}

export const STORAGE_PORT = Symbol("STORAGE_PORT");
