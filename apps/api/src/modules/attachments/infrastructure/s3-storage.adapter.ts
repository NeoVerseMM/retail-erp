import {
  CopyObjectCommand,
  DeleteObjectCommand,
  GetObjectCommand,
  HeadObjectCommand,
  NotFound,
  S3Client,
  type S3ClientConfig,
} from "@aws-sdk/client-s3";
import { createPresignedPost } from "@aws-sdk/s3-presigned-post";
import { getSignedUrl } from "@aws-sdk/s3-request-presigner";
import type {
  PresignedUploadResult,
  SignedDownloadResult,
  StoragePort,
  StoredObjectMetadata,
} from "../application/storage.port.js";
import { buildAttachmentContentDisposition } from "../domain/attachment-validator.js";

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

export class S3StorageAdapter implements StoragePort {
  readonly driverName = "s3" as const;
  readonly bucket: string;
  private readonly client: S3Client;

  constructor(env: Record<string, string | undefined>) {
    this.bucket = (env["S3_BUCKET"] ?? "").trim();
    const region = (env["S3_REGION"] ?? "us-east-1").trim();
    const accessKeyId = (env["S3_ACCESS_KEY"] ?? "").trim();
    const secretAccessKey = (env["S3_SECRET_KEY"] ?? "").trim();
    const endpoint = (env["S3_ENDPOINT"] ?? "").trim();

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

  async createPresignedUpload(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly mimeType: string;
    readonly maxBytes: number;
    readonly expiresInSeconds: number;
  }): Promise<PresignedUploadResult> {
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
  }

  async headObject(objectKey: string): Promise<StoredObjectMetadata> {
    try {
      const response = await this.client.send(
        new HeadObjectCommand({
          Bucket: this.bucket,
          Key: objectKey,
        }),
      );
      return {
        exists: true,
        contentLength: typeof response.ContentLength === "number" ? response.ContentLength : null,
        contentType: response.ContentType ?? null,
      };
    } catch (error) {
      if (
        error instanceof NotFound ||
        (error instanceof Error &&
          "name" in error &&
          (error.name === "NotFound" || error.name === "NoSuchKey"))
      ) {
        return { exists: false, contentLength: null, contentType: null };
      }
      throw error;
    }
  }

  async readObjectHead(objectKey: string, maxBytes: number): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
        Range: `bytes=0-${Math.max(0, maxBytes - 1)}`,
      }),
    );
    return streamToBuffer(response.Body, maxBytes);
  }

  async readObjectBuffer(objectKey: string, maxBytes: number): Promise<Buffer> {
    const response = await this.client.send(
      new GetObjectCommand({
        Bucket: this.bucket,
        Key: objectKey,
      }),
    );
    return streamToBuffer(response.Body, maxBytes + 1);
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
      );
    } catch (error) {
      if (
        error instanceof Error &&
        "name" in error &&
        (error.name === "NoSuchKey" || error.name === "NotFound")
      ) {
        const dest = await this.headObject(destinationKey);
        if (dest.exists) {
          return;
        }
      }
      throw error;
    }
    await this.client.send(
      new DeleteObjectCommand({
        Bucket: this.bucket,
        Key: sourceKey,
      }),
    );
  }

  async createSignedDownloadUrl(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly filename: string;
    readonly mimeType: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedDownloadResult> {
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
  }
}
