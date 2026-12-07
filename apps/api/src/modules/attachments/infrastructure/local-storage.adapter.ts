import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, open, readFile, rename, stat, unlink, writeFile } from "node:fs/promises";
import { dirname, posix, resolve, sep } from "node:path";
import { Logger, ServiceUnavailableException } from "@nestjs/common";
import {
  ConflictDomainError,
  DomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import { isStrictEnv } from "../../../common/infrastructure/config/env.validation.js";
import type {
  PresignedUploadResult,
  SignedDownloadResult,
  StoragePort,
  StoredObjectMetadata,
} from "../application/storage.port.js";

interface SignedLocalTokenPayload {
  readonly action: "upload" | "download";
  readonly objectKey: string;
  readonly mimeType: string;
  readonly maxBytes?: number;
  readonly filename?: string;
  readonly exp: number;
}

const VALID_OBJECT_KEY_PATTERN = /^[A-Za-z0-9/._-]+$/;

const LOCAL_IO_UNAVAILABLE_CODES = new Set([
  "EBUSY",
  "EIO",
  "EMFILE",
  "ENFILE",
  "ENOSPC",
  "ETIMEDOUT",
  "ECONNREFUSED",
]);

const LOCAL_UNAVAILABLE_NAMES = new Set(["AbortError", "TimeoutError"]);

export class LocalStorageAdapter implements StoragePort {
  readonly driverName = "local" as const;
  readonly bucket = "local-dev";
  private readonly logger = new Logger(LocalStorageAdapter.name);
  private readonly rootDir: string;
  private readonly signingSecret: string;

  constructor(env: Record<string, string | undefined>) {
    const nodeEnv = env["NODE_ENV"] ?? "development";
    if (isStrictEnv(nodeEnv)) {
      throw new Error(`LocalStorageAdapter is strictly forbidden in ${nodeEnv}.`);
    }

    const configuredDir = (env["LOCAL_STORAGE_DIR"] ?? ".storage").trim();
    this.rootDir = resolve(process.cwd(), configuredDir);
    this.signingSecret =
      env["LOCAL_STORAGE_SECRET"] ??
      env["MFA_ENCRYPTION_KEY"] ??
      env["JWT_ACCESS_SECRET"] ??
      "retail-erp-local-dev-storage-signing-secret";
  }

  private translateLocalFsError(operation: string, error: unknown): never {
    if (error instanceof DomainError) {
      throw error;
    }
    const errno = error as NodeJS.ErrnoException | undefined;
    const code = typeof errno?.code === "string" ? errno.code : "";
    const name = typeof errno?.name === "string" ? errno.name : "";

    if (code === "ENOENT" || code === "ENOTDIR") {
      throw new NotFoundDomainError("Attachment object not found.", "ATTACHMENT_OBJECT_NOT_FOUND");
    }

    if (LOCAL_IO_UNAVAILABLE_CODES.has(code) || LOCAL_UNAVAILABLE_NAMES.has(name)) {
      this.logger.error(
        `Local storage operation "${operation}" failed [code=${code || "none"}, name=${name || "Error"}]`,
      );
      throw new ServiceUnavailableException({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Service is temporarily unavailable.",
      });
    }

    throw error;
  }

  private resolveSafePath(objectKey: string): string {
    const normalizedKey = posix.normalize(objectKey.replace(/\\/g, "/"));
    if (
      !VALID_OBJECT_KEY_PATTERN.test(normalizedKey) ||
      normalizedKey.startsWith("/") ||
      normalizedKey.includes("..")
    ) {
      throw new ValidationDomainError("Invalid storage object key.", "INVALID_OBJECT_KEY");
    }

    const fullPath = resolve(this.rootDir, normalizedKey);
    if (!fullPath.startsWith(this.rootDir + sep)) {
      throw new ValidationDomainError("Storage path escapes root directory.", "INVALID_OBJECT_KEY");
    }
    return fullPath;
  }

  private signPayload(payload: SignedLocalTokenPayload): string {
    const encoded = Buffer.from(JSON.stringify(payload), "utf8").toString("base64url");
    const sig = createHmac("sha256", this.signingSecret).update(encoded).digest("base64url");
    return `${encoded}.${sig}`;
  }

  private verifyToken(
    token: string,
    expectedAction: "upload" | "download",
  ): SignedLocalTokenPayload {
    const parts = token.split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
      throw new ForbiddenDomainError("Invalid signed storage token.", "INVALID_STORAGE_TOKEN");
    }

    const [encoded, providedSig] = parts;
    const expectedSig = createHmac("sha256", this.signingSecret)
      .update(encoded)
      .digest("base64url");
    const providedBuf = Buffer.from(providedSig, "utf8");
    const expectedBuf = Buffer.from(expectedSig, "utf8");

    if (providedBuf.length !== expectedBuf.length || !timingSafeEqual(providedBuf, expectedBuf)) {
      throw new ForbiddenDomainError("Invalid signed storage signature.", "INVALID_STORAGE_TOKEN");
    }

    let parsed: SignedLocalTokenPayload;
    try {
      parsed = JSON.parse(
        Buffer.from(encoded, "base64url").toString("utf8"),
      ) as SignedLocalTokenPayload;
    } catch {
      throw new ForbiddenDomainError("Malformed storage token payload.", "INVALID_STORAGE_TOKEN");
    }

    if (
      parsed.action !== expectedAction ||
      typeof parsed.exp !== "number" ||
      Date.now() > parsed.exp
    ) {
      throw new ForbiddenDomainError(
        "Signed storage token has expired or mismatched action.",
        "EXPIRED_STORAGE_TOKEN",
      );
    }

    return parsed;
  }

  async createPresignedUpload(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly mimeType: string;
    readonly maxBytes: number;
    readonly expiresInSeconds: number;
  }): Promise<PresignedUploadResult> {
    this.resolveSafePath(input.objectKey);
    const exp = Date.now() + input.expiresInSeconds * 1000;
    const token = this.signPayload({
      action: "upload",
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      maxBytes: input.maxBytes,
      exp,
    });

    return {
      method: "POST",
      uploadUrl: "/api/v1/attachments/local/upload",
      fields: {
        token,
        "Content-Type": input.mimeType,
      },
      headers: {},
      expiresAt: new Date(exp).toISOString(),
    };
  }

  async headObject(objectKey: string): Promise<StoredObjectMetadata> {
    const fullPath = this.resolveSafePath(objectKey);
    try {
      const stats = await stat(fullPath);
      if (!stats.isFile()) {
        return { exists: false, contentLength: null, contentType: null };
      }
      return {
        exists: true,
        contentLength: stats.size,
        contentType: null,
      };
    } catch (error) {
      const code = (error as NodeJS.ErrnoException | undefined)?.code;
      if (code === "ENOENT" || code === "ENOTDIR") {
        return { exists: false, contentLength: null, contentType: null };
      }
      this.translateLocalFsError("headObject", error);
    }
  }

  async readObjectHead(objectKey: string, maxBytes: number): Promise<Buffer> {
    const fullPath = this.resolveSafePath(objectKey);
    let handle: Awaited<ReturnType<typeof open>>;
    try {
      handle = await open(fullPath, "r");
    } catch (error) {
      this.translateLocalFsError("readObjectHead.open", error);
    }
    try {
      const buf = Buffer.alloc(Math.max(1, maxBytes));
      const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
      return buf.subarray(0, bytesRead);
    } catch (error) {
      this.translateLocalFsError("readObjectHead.read", error);
    } finally {
      await handle.close();
    }
  }

  async readObjectBuffer(objectKey: string, maxBytes: number): Promise<Buffer> {
    const fullPath = this.resolveSafePath(objectKey);
    try {
      const stats = await stat(fullPath);
      if (stats.size > maxBytes) {
        throw new ValidationDomainError(
          `Stored object exceeds maximum allowed size (${maxBytes} bytes).`,
          "ATTACHMENT_SIZE_EXCEEDED",
        );
      }
      return await readFile(fullPath);
    } catch (error) {
      this.translateLocalFsError("readObjectBuffer", error);
    }
  }

  async promoteObject(sourceKey: string, destinationKey: string): Promise<void> {
    const sourcePath = this.resolveSafePath(sourceKey);
    const destPath = this.resolveSafePath(destinationKey);
    if (sourcePath === destPath) {
      return;
    }
    try {
      await mkdir(dirname(destPath), { recursive: true });
      await rename(sourcePath, destPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        const destStats = await stat(destPath).catch(() => null);
        if (destStats?.isFile()) {
          return;
        }
        throw new NotFoundDomainError(
          "Attachment object not found.",
          "ATTACHMENT_OBJECT_NOT_FOUND",
        );
      }
      this.translateLocalFsError("promoteObject", error);
    }
  }

  async deleteObject(objectKey: string): Promise<void> {
    const fullPath = this.resolveSafePath(objectKey);
    try {
      await unlink(fullPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException | undefined)?.code === "ENOENT") {
        return;
      }
      this.translateLocalFsError("deleteObject", error);
    }
  }

  async createSignedDownloadUrl(input: {
    readonly attachmentId: string;
    readonly objectKey: string;
    readonly filename: string;
    readonly mimeType: string;
    readonly expiresInSeconds: number;
  }): Promise<SignedDownloadResult> {
    this.resolveSafePath(input.objectKey);
    const exp = Date.now() + input.expiresInSeconds * 1000;
    const token = this.signPayload({
      action: "download",
      objectKey: input.objectKey,
      mimeType: input.mimeType,
      filename: input.filename,
      exp,
    });

    return {
      downloadUrl: `/api/v1/attachments/local/download?token=${encodeURIComponent(token)}`,
      expiresAt: new Date(exp).toISOString(),
    };
  }

  async handleSignedUpload(input: {
    readonly token: string;
    readonly contentType?: string;
    readonly body: Buffer;
  }): Promise<void> {
    const payload = this.verifyToken(input.token, "upload");
    const maxBytes = payload.maxBytes ?? 0;
    if (input.body.length <= 0 || input.body.length > maxBytes) {
      throw new ValidationDomainError(
        `Uploaded file byte size must be between 1 and ${maxBytes}.`,
        "INVALID_ATTACHMENT_SIZE",
      );
    }

    if (input.contentType) {
      const normalized = input.contentType.trim().toLowerCase().split(";")[0];
      if (
        normalized &&
        normalized !== "application/octet-stream" &&
        normalized !== payload.mimeType
      ) {
        throw new ValidationDomainError(
          `Uploaded Content-Type "${normalized}" does not match signed policy "${payload.mimeType}".`,
          "CONTENT_TYPE_MISMATCH",
        );
      }
    }

    const fullPath = this.resolveSafePath(payload.objectKey);
    try {
      await mkdir(dirname(fullPath), { recursive: true });
      await writeFile(fullPath, input.body, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        throw new ConflictDomainError(
          "Object already uploaded for this presigned key.",
          "OBJECT_ALREADY_EXISTS",
        );
      }
      this.translateLocalFsError("handleSignedUpload", error);
    }
  }

  async handleSignedDownload(token: string): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly filename: string;
  }> {
    const payload = this.verifyToken(token, "download");
    const fullPath = this.resolveSafePath(payload.objectKey);
    try {
      const buffer = await readFile(fullPath);
      return {
        buffer,
        mimeType: payload.mimeType,
        filename: payload.filename ?? "attachment",
      };
    } catch (error) {
      this.translateLocalFsError("handleSignedDownload", error);
    }
  }
}
