import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  PutObjectCommand,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import type {
  PresignedUploadResult,
  SignedDownloadResult,
  StoragePort,
  StoredObjectMetadata,
} from "../application/storage.port.js";
import { buildAttachmentContentDisposition } from "../domain/attachment-validator.js";

const S3_UNAVAILABLE_ERROR_NAMES = new Set([
  "AbortError",
  "TimeoutError",
  "RequestTimeout",
  "SlowDown",
  "ServiceUnavailable",
  "InternalError",
]);

const S3_UNAVAILABLE_SOCKET_CODES = new Set([
  "ECONNREFUSED",
  "ETIMEDOUT",
  "ECONNRESET",
  "ENOTFOUND",
  "EAI_AGAIN",
]);

function asRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function isS3MissingObjectError(error: unknown): boolean {
  if (error instanceof NotFound) {
    return true;
  }
  const rec = asRecord(error);
  if (!rec) {
    return false;
  }
  const name = typeof rec["name"] === "string" ? rec["name"] : "";
  if (name === "NotFound" || name === "NoSuchKey") {
    return true;
  }
  const code = typeof rec["Code"] === "string" ? rec["Code"] : "";
  if (code === "NotFound" || code === "NoSuchKey") {
    return true;
  }
  const metadata = asRecord(rec["$metadata"]);
  return metadata?.["httpStatusCode"] === 404;
}

function extractS3UnavailableSummary(error: unknown): string | null {
  const rec = asRecord(error);
  if (!rec) {
    return null;
  }
  const name = typeof rec["name"] === "string" ? rec["name"] : "";
  const code = typeof rec["code"] === "string" ? rec["code"] : "";
  const s3Code = typeof rec["Code"] === "string" ? rec["Code"] : "";
  const metadata = asRecord(rec["$metadata"]);
  const httpStatus =
    typeof metadata?.["httpStatusCode"] === "number" ? metadata["httpStatusCode"] : undefined;
  const cause = asRecord(rec["cause"]);
  const causeName = typeof cause?.["name"] === "string" ? cause["name"] : "";
  const causeCode = typeof cause?.["code"] === "string" ? cause["code"] : "";

  if (
    S3_UNAVAILABLE_ERROR_NAMES.has(name) ||
    S3_UNAVAILABLE_ERROR_NAMES.has(s3Code) ||
    S3_UNAVAILABLE_ERROR_NAMES.has(causeName) ||
    S3_UNAVAILABLE_SOCKET_CODES.has(code) ||
    S3_UNAVAILABLE_SOCKET_CODES.has(causeCode) ||
    httpStatus === 503 ||
    httpStatus === 504 ||
    httpStatus === 429
  ) {
    return `name=${name || causeName || "Error"}, code=${code || s3Code || causeCode || "none"}, status=${httpStatus ?? "none"}`;
  }

  return null;
}

async function streamToBuffer(body: unknown, maxBytes: number): Promise<Buffer> {
  if (!body || typeof body !== "object") {
    return Buffer.alloc(0);
  }
  const chunks: Buffer[] = [];
  let total = 0;

  for await (const chunk of body as AsyncIterable<Uint8Array>) {
    const buf = Buffer.from(chunk);
    const remaining = maxBytes - total;
    if (remaining <= 0) {
      break;
    }
    if (buf.length > remaining) {
      chunks.push(buf.subarray(0, remaining));
      total += remaining;
      break;
    }
    chunks.push(buf);
    total += buf.length;
  }

  return Buffer.concat(chunks);
}

const DEFAULT_S3_REQUEST_TIMEOUT_MS = 15_000;

export class S3StorageAdapter implements StoragePort {
  readonly driverName = "s3" as const;
  readonly bucket: string;
  private readonly logger = new Logger(S3StorageAdapter.name);
  private readonly client: S3Client;
  private readonly requestTimeoutMs: number;

  constructor(env: Record<string, string | undefined>) {
    this.bucket = (env["S3_BUCKET"] ?? "").trim();
    const region = (env["S3_REGION"] ?? "us-east-1").trim();
    const accessKeyId = (env["S3_ACCESS_KEY"] ?? "").trim();
    const secretAccessKey = (env["S3_SECRET_KEY"] ?? "").trim();
    const endpoint = (env["S3_ENDPOINT"] ?? "").trim();
    const configuredTimeout = Number(env["S3_REQUEST_TIMEOUT_MS"] ?? "");
    this.requestTimeoutMs =
      Number.isFinite(configuredTimeout) && configuredTimeout > 0
        ? Math.floor(configuredTimeout)
        : DEFAULT_S3_REQUEST_TIMEOUT_MS;

    if (!this.bucket || !accessKeyId || !secretAccessKey) {
      throw new Error("S3StorageAdapter requires S3_BUCKET, S3_ACCESS_KEY, and S3_SECRET_KEY.");
    }

    const clientConfig: S3ClientConfig = {
      region,
      credentials: { accessKeyId, secretAccessKey },
      forcePathStyle: Boolean(endpoint),
      ...(endpoint ? { endpoint } : {}),
    };
    this.client = new S3Client(clientConfig);
  }

  private translateStorageFailure(operation: string, error: unknown): never {
    if (isS3MissingObjectError(error)) {
      throw new NotFoundDomainError("Attachment object not found.", "ATTACHMENT_OBJECT_NOT_FOUND");
    }
    const unavailableReason = extractS3UnavailableSummary(error);
    if (unavailableReason) {
      this.logger.error(
        `S3 storage operation "${operation}" failed due to timeout/connectivity/throttle [bucket=${this.bucket}, ${unavailableReason}]`,
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Service is temporarily unavailable.",
      });
    }
    throw error;
  }

  async createPresignedUpload(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly mimeType: string;
    readonly maxBytes: number;
    readonly expiresInSeconds: number;
  }): Promise<PresignedUploadResult> {
    try {
      const { url, fields } = await createPresignedPost(this.client, {
        Bucket: this.bucket,
        Key: input.objectKey,
        Expires: input.expiresInSeconds,
        Fields: {
          "Content-Type": input.mimeType,
        },
        Conditions: [
          ["content-length-range", 1, input.maxBytes],
          ["eq", "$Content-Type", input.mimeType],
        ],
      });

      const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000).toISOString();
      return {
        method: "POST",
        uploadUrl: url,
        fields,
        headers: {},
        expiresAt,
      };
    } catch (error) {
      this.translateStorageFailure("createPresignedUpload", error);
    }
  }

  async headObject(objectKey: string): Promise<StoredObjectMetadata> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
      return {
        exists: true,
        contentLength: typeof response.ContentLength === "number" ? response.ContentLength : null,
        contentType: response.ContentType ?? null,
      };
    } catch (error) {
      if (isS3MissingObjectError(error)) {
        return { exists: false, contentLength: null, contentType: null };
      }
      this.translateStorageFailure("headObject", error);
    }
  }

  async readObjectHead(objectKey: string, maxBytes: number): Promise<Buffer> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
          Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
      return await streamToBuffer(response.Body, maxBytes);
    } catch (error) {
      this.translateStorageFailure("readObjectHead", error);
    }
  }

  async readObjectBuffer(objectKey: string, maxBytes: number): Promise<Buffer> {
    try {
      const response = await this.client.send(
        new GetObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
      return await streamToBuffer(response.Body, maxBytes + 1);
    } catch (error) {
      this.translateStorageFailure("readObjectBuffer", error);
    }
  }

  async putObjectBuffer(input: {
    readonly objectKey: string;
    readonly body: Buffer;
    readonly contentType: string;
  }): Promise<void> {
    try {
      await this.client.send(
        new PutObjectCommand({
          Bucket: this.bucket,
          Key: input.objectKey,
          Body: input.body,
          ContentType: input.contentType,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
    } catch (error) {
      this.translateStorageFailure("putObjectBuffer", error);
    }
  }

  async promoteObject(sourceKey: string, destinationKey: string): Promise<void> {
    if (sourceKey === destinationKey) {
      return;
    }
    const copySource = `${this.bucket}/${sourceKey.split("/").map(encodeURIComponent).join("/")}`;
    try {
      await this.client.send(
        new CopyObjectCommand({
          Bucket: this.bucket,
          CopySource: copySource,
          Key: destinationKey,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
    } catch (error) {
      if (isS3MissingObjectError(error)) {
        const dest = await this.headObject(destinationKey);
        if (dest.exists) {
          return;
        }
        throw new NotFoundDomainError(
          "Attachment object not found.",
          "ATTACHMENT_OBJECT_NOT_FOUND",
        );
      }
      this.translateStorageFailure("promoteObject.copy", error);
    }

    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: sourceKey,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
    } catch (error) {
      if (isS3MissingObjectError(error)) {
        return;
      }
      this.translateStorageFailure("promoteObject.delete", error);
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    try {
      await this.client.send(
        new DeleteObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
        }),
        { abortSignal: AbortSignal.timeout(this.requestTimeoutMs) },
      );
    } catch (error) {
      if (isS3MissingObjectError(error)) {
        return;
      }
      this.translateStorageFailure("deleteObject", error);
    }
  }

  async createSignedDownloadUrl(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly filename: string;
    readonly mimeType: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedDownloadResult> {
    try {
      const command = new GetObjectCommand({
        Bucket: this.bucket,
        Key: input.objectKey,
        ResponseContentDisposition: buildAttachmentContentDisposition(input.filename),
        ResponseContentType: input.mimeType,
      });
      const downloadUrl = await getSignedUrl(this.client, command, {
        expiresIn: input.expiresInSeconds,
      });
      const expiresAt = new Date(Date.now() + input.expiresInSeconds * 1000).toISOString();
      return { downloadUrl, expiresAt };
    } catch (error) {
      this.translateStorageFailure("createSignedDownloadUrl", error);
    }
  }
}
