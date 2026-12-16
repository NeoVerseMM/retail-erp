import { createCipheriv, createDecipheriv, createHash, randomBytes } from "node:crypto";
import { createReadStream } from "node:fs";
import { chmod, open, rm, stat } from "node:fs/promises";
import { BackupError, type BackupEncryptionAlgorithm } from "./backup.types.js";

const ENVELOPE_MAGIC = Buffer.from("DSRBKP01", "ascii"); // 8 bytes
const IV_BYTES = 12;
const AUTH_TAG_BYTES = 16;
const AES_256_KEY_BYTES = 32;
const KEY_VERSION_REGEX = /^[a-zA-Z0-9][a-zA-Z0-9._-]{0,63}$/;

const FORBIDDEN_KEY_PLACEHOLDERS = [
  "change_me",
  "placeholder",
  "dev_only",
  "dev-only",
  "example",
] as const;

export interface ParsedBackupEncryptionKey {
  readonly keyBytes: Buffer;
  readonly keyVersion: string;
  readonly algorithm: BackupEncryptionAlgorithm;
}

export interface BackupEncryptionResult {
  readonly plaintextSizeBytes: number;
  readonly encryptedSizeBytes: number;
  readonly plaintextSha256: string;
  readonly encryptedSha256: string;
  readonly algorithm: BackupEncryptionAlgorithm;
  readonly keyVersion: string;
}

export interface BackupDecryptionResult {
  readonly encryptedSizeBytes: number;
  readonly plaintextSizeBytes: number;
  readonly encryptedSha256: string;
  readonly plaintextSha256: string;
  readonly keyVersion: string;
}

/**
 * Validates and decodes an AES-256-GCM backup key from 64-char hex or base64 (32 bytes).
 * Never echoes key material in error messages.
 */
export function parseBackupEncryptionKey(
  rawKey: string | undefined,
  rawKeyVersion = "v1",
): ParsedBackupEncryptionKey {
  const keyVersion = rawKeyVersion.trim();
  if (!KEY_VERSION_REGEX.test(keyVersion)) {
    throw new BackupError(
      "BACKUP_INVALID_ENCRYPTION_KEY",
      `Invalid BACKUP_ENCRYPTION_KEY_VERSION "${keyVersion}". Expected 1-64 alphanumeric/._- characters.`,
    );
  }

  const trimmed = (rawKey ?? "").trim();
  if (trimmed.length === 0) {
    throw new BackupError(
      "BACKUP_INVALID_ENCRYPTION_KEY",
      "BACKUP_ENCRYPTION_KEY is required (32-byte key encoded as 64-character hex or standard base64).",
    );
  }

  const lower = trimmed.toLowerCase();
  for (const forbidden of FORBIDDEN_KEY_PLACEHOLDERS) {
    if (lower.includes(forbidden)) {
      throw new BackupError(
        "BACKUP_INVALID_ENCRYPTION_KEY",
        "BACKUP_ENCRYPTION_KEY contains a forbidden placeholder token.",
      );
    }
  }

  let keyBytes: Buffer;
  if (/^[0-9a-fA-F]{64}$/.test(trimmed)) {
    keyBytes = Buffer.from(trimmed, "hex");
  } else if (/^[A-Za-z0-9+/]{43,44}={0,2}$/.test(trimmed)) {
    keyBytes = Buffer.from(trimmed, "base64");
  } else {
    throw new BackupError(
      "BACKUP_INVALID_ENCRYPTION_KEY",
      "BACKUP_ENCRYPTION_KEY must be a valid 64-character hex string or 32-byte base64 string.",
    );
  }

  if (keyBytes.length !== AES_256_KEY_BYTES) {
    throw new BackupError(
      "BACKUP_INVALID_ENCRYPTION_KEY",
      `BACKUP_ENCRYPTION_KEY must decode to exactly ${AES_256_KEY_BYTES} bytes.`,
    );
  }

  return {
    keyBytes,
    keyVersion,
    algorithm: "aes-256-gcm",
  };
}

export async function computeFileSha256(filePath: string): Promise<{
  readonly sha256: string;
  readonly sizeBytes: number;
}> {
  const hash = createHash("sha256");
  let sizeBytes = 0;

  await new Promise<void>((resolve, reject) => {
    const stream = createReadStream(filePath);
    stream.on("data", (chunk: string | Buffer) => {
      const buf = typeof chunk === "string" ? Buffer.from(chunk) : chunk;
      sizeBytes += buf.length;
      hash.update(buf);
    });
    stream.on("error", reject);
    stream.on("end", () => resolve());
  });

  return {
    sha256: hash.digest("hex"),
    sizeBytes,
  };
}

function buildEnvelopeHeader(keyVersion: string, iv: Buffer): Buffer {
  const keyVersionBuf = Buffer.from(keyVersion, "utf8");
  if (keyVersionBuf.length === 0 || keyVersionBuf.length > 64) {
    throw new BackupError(
      "BACKUP_INVALID_ENCRYPTION_KEY",
      "Encryption key version must be between 1 and 64 UTF-8 bytes.",
    );
  }
  return Buffer.concat([ENVELOPE_MAGIC, Buffer.from([keyVersionBuf.length]), keyVersionBuf, iv]);
}

/**
 * Encrypts a plaintext backup file using streaming AES-256-GCM with random 12-byte IV,
 * versioned envelope header bound as AAD, and trailing 16-byte authentication tag.
 */
export async function encryptBackupFile(
  inputPath: string,
  outputPath: string,
  keyMaterial: ParsedBackupEncryptionKey,
): Promise<BackupEncryptionResult> {
  const iv = randomBytes(IV_BYTES);
  const header = buildEnvelopeHeader(keyMaterial.keyVersion, iv);
  const cipher = createCipheriv("aes-256-gcm", keyMaterial.keyBytes, iv);
  cipher.setAAD(header);

  const plaintextHash = createHash("sha256");
  const encryptedHash = createHash("sha256");
  let plaintextSizeBytes = 0;
  let encryptedSizeBytes = 0;

  const outFh = await open(outputPath, "w", 0o600);

  const writeChunk = async (buf: Buffer): Promise<void> => {
    encryptedHash.update(buf);
    encryptedSizeBytes += buf.length;
    await outFh.write(buf);
  };

  try {
    await writeChunk(header);

    const inStream = createReadStream(inputPath);
    for await (const rawChunk of inStream) {
      const buf = typeof rawChunk === "string" ? Buffer.from(rawChunk) : rawChunk;
      plaintextSizeBytes += buf.length;
      plaintextHash.update(buf);
      const encryptedChunk = cipher.update(buf);
      if (encryptedChunk.length > 0) {
        await writeChunk(encryptedChunk);
      }
    }

    const finalChunk = cipher.final();
    if (finalChunk.length > 0) {
      await writeChunk(finalChunk);
    }
    const authTag = cipher.getAuthTag();
    await writeChunk(authTag);

    await outFh.close();
    await chmod(outputPath, 0o600);
  } catch (error) {
    await outFh.close().catch(() => undefined);
    await rm(outputPath, { force: true }).catch(() => undefined);
    throw error;
  }

  return {
    plaintextSizeBytes,
    encryptedSizeBytes,
    plaintextSha256: plaintextHash.digest("hex"),
    encryptedSha256: encryptedHash.digest("hex"),
    algorithm: "aes-256-gcm",
    keyVersion: keyMaterial.keyVersion,
  };
}

/**
 * Verifies integrity (optional SHA-256 + GCM authentication tag & AAD header) and decrypts
 * an encrypted backup envelope into `outputPath`. Cleans up partial output on any failure.
 */
export async function decryptBackupFile(
  encryptedPath: string,
  outputPath: string,
  keyMaterial: ParsedBackupEncryptionKey,
  options?: {
    readonly expectedEncryptedSha256?: string;
    readonly expectedKeyVersion?: string;
  },
): Promise<BackupDecryptionResult> {
  const { sha256: actualEncryptedSha256, sizeBytes: totalSize } =
    await computeFileSha256(encryptedPath);

  if (
    options?.expectedEncryptedSha256 &&
    actualEncryptedSha256 !== options.expectedEncryptedSha256
  ) {
    throw new BackupError(
      "BACKUP_CHECKSUM_MISMATCH",
      `Encrypted backup artifact SHA-256 mismatch (expected=${options.expectedEncryptedSha256}, actual=${actualEncryptedSha256}).`,
    );
  }

  const minHeaderBytes = ENVELOPE_MAGIC.length + 1 + 1 + IV_BYTES + AUTH_TAG_BYTES;
  if (totalSize < minHeaderBytes) {
    throw new BackupError(
      "BACKUP_DECRYPTION_FAILED",
      "Encrypted backup artifact is truncated or malformed.",
    );
  }

  const fileStat = await stat(encryptedPath);
  if (fileStat.size !== totalSize) {
    throw new BackupError(
      "BACKUP_DECRYPTION_FAILED",
      "Encrypted backup artifact changed size during verification.",
    );
  }

  const fh = await open(encryptedPath, "r");
  let header: Buffer;
  let keyVersion: string;
  let iv: Buffer;
  let authTag: Buffer;
  let ciphertextStart: number;
  let ciphertextEnd: number;

  try {
    const prefix = Buffer.alloc(ENVELOPE_MAGIC.length + 1);
    await fh.read(prefix, 0, prefix.length, 0);
    if (!prefix.subarray(0, ENVELOPE_MAGIC.length).equals(ENVELOPE_MAGIC)) {
      throw new BackupError(
        "BACKUP_DECRYPTION_FAILED",
        "Encrypted backup artifact has an unrecognized envelope header.",
      );
    }

    const keyVersionLen = prefix[ENVELOPE_MAGIC.length] ?? 0;
    if (keyVersionLen < 1 || keyVersionLen > 64) {
      throw new BackupError(
        "BACKUP_DECRYPTION_FAILED",
        "Encrypted backup artifact has an invalid key version length.",
      );
    }

    const headerLen = ENVELOPE_MAGIC.length + 1 + keyVersionLen + IV_BYTES;
    if (totalSize < headerLen + AUTH_TAG_BYTES) {
      throw new BackupError(
        "BACKUP_DECRYPTION_FAILED",
        "Encrypted backup artifact is too small to contain header and authentication tag.",
      );
    }

    header = Buffer.alloc(headerLen);
    await fh.read(header, 0, headerLen, 0);
    keyVersion = header
      .subarray(ENVELOPE_MAGIC.length + 1, ENVELOPE_MAGIC.length + 1 + keyVersionLen)
      .toString("utf8");
    iv = header.subarray(ENVELOPE_MAGIC.length + 1 + keyVersionLen, headerLen);

    if (options?.expectedKeyVersion && keyVersion !== options.expectedKeyVersion) {
      throw new BackupError(
        "BACKUP_DECRYPTION_FAILED",
        `Backup encryption key version mismatch (expected=${options.expectedKeyVersion}, artifact=${keyVersion}).`,
      );
    }

    authTag = Buffer.alloc(AUTH_TAG_BYTES);
    await fh.read(authTag, 0, AUTH_TAG_BYTES, totalSize - AUTH_TAG_BYTES);

    ciphertextStart = headerLen;
    ciphertextEnd = totalSize - AUTH_TAG_BYTES;
  } finally {
    await fh.close();
  }

  const decipher = createDecipheriv("aes-256-gcm", keyMaterial.keyBytes, iv);
  decipher.setAAD(header);
  decipher.setAuthTag(authTag);

  const plaintextHash = createHash("sha256");
  let plaintextSizeBytes = 0;
  const outFh = await open(outputPath, "w", 0o600);

  const writePlainChunk = async (buf: Buffer): Promise<void> => {
    plaintextSizeBytes += buf.length;
    plaintextHash.update(buf);
    await outFh.write(buf);
  };

  try {
    if (ciphertextEnd > ciphertextStart) {
      const inStream = createReadStream(encryptedPath, {
        start: ciphertextStart,
        end: ciphertextEnd - 1,
      });
      for await (const rawChunk of inStream) {
        const buf = typeof rawChunk === "string" ? Buffer.from(rawChunk) : rawChunk;
        const plainChunk = decipher.update(buf);
        if (plainChunk.length > 0) {
          await writePlainChunk(plainChunk);
        }
      }
    }

    const finalPlain = decipher.final();
    if (finalPlain.length > 0) {
      await writePlainChunk(finalPlain);
    }

    await outFh.close();
    await chmod(outputPath, 0o600);
  } catch (error) {
    await outFh.close().catch(() => undefined);
    await rm(outputPath, { force: true }).catch(() => undefined);
    if (error instanceof BackupError) {
      throw error;
    }
    throw new BackupError(
      "BACKUP_DECRYPTION_FAILED",
      "Backup decryption failed: wrong encryption key or tampered ciphertext/authentication tag.",
    );
  }

  return {
    encryptedSizeBytes: totalSize,
    plaintextSizeBytes,
    encryptedSha256: actualEncryptedSha256,
    plaintextSha256: plaintextHash.digest("hex"),
    keyVersion,
  };
}
