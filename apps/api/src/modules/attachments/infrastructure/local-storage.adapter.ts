import { createHmac, timingSafeEqual } from "node:crypto";
import { mkdir, open, readFile, rename, stat, writeFile } from "node:fs/promises";
import { dirname, posix, resolve, sep } from "node:path";
import {
  ConflictDomainError,
  ForbiddenDomainError,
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

export class LocalStorageAdapter implements StoragePort {
  readonly driverName = "local" as const;
  readonly bucket = "local-dev";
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
    } catch {
      return { exists: false, contentLength: null, contentType: null };
    }
  }

  async readObjectHead(objectKey: string, maxBytes: number): Promise<Buffer> {
    const fullPath = this.resolveSafePath(objectKey);
    const handle = await open(fullPath, "r");
    try {
      const buf = Buffer.alloc(Math.max(1, maxBytes));
      const { bytesRead } = await handle.read(buf, 0, buf.length, 0);
      return buf.subarray(0, bytesRead);
    } finally {
      await handle.close();
    }
  }

  async readObjectBuffer(objectKey: string, maxBytes: number): Promise<Buffer> {
    const fullPath = this.resolveSafePath(objectKey);
    const stats = await stat(fullPath);
    if (stats.size > maxBytes) {
      throw new ValidationDomainError(
        `Stored object exceeds maximum allowed size (${maxBytes} bytes).`,
        "ATTACHMENT_SIZE_EXCEEDED",
      );
    }
    return readFile(fullPath);
  }

  async promoteObject(sourceKey: string, destinationKey: string): Promise<void> {
    const sourcePath = this.resolveSafePath(sourceKey);
    const destPath = this.resolveSafePath(destinationKey);
    if (sourcePath === destPath) {
      return;
    }
    await mkdir(dirname(destPath), { recursive: true });
    try {
      await rename(sourcePath, destPath);
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "ENOENT") {
        const destStats = await stat(destPath).catch(() => null);
        if (destStats?.isFile()) {
          return;
        }
      }
      throw error;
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
    await mkdir(dirname(fullPath), { recursive: true });
    try {
      await writeFile(fullPath, input.body, { flag: "wx" });
    } catch (error) {
      if ((error as NodeJS.ErrnoException).code === "EEXIST") {
        throw new ConflictDomainError(
          "Object already uploaded for this presigned key.",
          "OBJECT_ALREADY_EXISTS",
        );
      }
      throw error;
    }
  }

  async handleSignedDownload(token: string): Promise<{
    readonly buffer: Buffer;
    readonly mimeType: string;
    readonly filename: string;
  }> {
    const payload = this.verifyToken(token, "download");
    const fullPath = this.resolveSafePath(payload.objectKey);
    const buffer = await readFile(fullPath);
    return {
      buffer,
      mimeType: payload.mimeType,
      filename: payload.filename ?? "attachment",
    };
  }
}
