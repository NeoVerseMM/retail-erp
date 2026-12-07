import { ServiceUnavailableException } from "@nestjs/common";
import type {
  PresignedUploadResult,
  SignedDownloadResult,
  StoragePort,
  StoredObjectMetadata,
} from "../application/storage.port.js";

const STORAGE_DISABLED_MESSAGE =
  "Object storage is disabled (configure STORAGE_DRIVER=s3 with S3/R2 credentials to enable file uploads).";

export class DisabledStorageAdapter implements StoragePort {
  readonly driverName = "disabled" as const;
  readonly bucket = "disabled";

  createPresignedUpload(): Promise<PresignedUploadResult> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  headObject(): Promise<StoredObjectMetadata> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  readObjectHead(): Promise<Buffer> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  readObjectBuffer(): Promise<Buffer> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  promoteObject(): Promise<void> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  deleteObject(): Promise<void> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }

  createSignedDownloadUrl(): Promise<SignedDownloadResult> {
    throw new ServiceUnavailableException(STORAGE_DISABLED_MESSAGE);
  }
}
