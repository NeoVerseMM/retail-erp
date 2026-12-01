import { basename, posix } from "node:path";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";

export const MAX_ATTACHMENT_BYTES = 10 * 1024 * 1024; // 10 MB

export type AttachmentPurposeValue = "IMPORT" | "EXPENSE" | "RECEIPT" | "PRODUCT";
export type AttachmentStatusValue = "PENDING" | "VERIFIED" | "FAILED";

const BLOCKED_EXTENSIONS = new Set([
  ".xlsm",
  ".xlsb",
  ".xltm",
  ".svg",
  ".html",
  ".htm",
  ".xhtml",
  ".js",
  ".mjs",
  ".cjs",
  ".ts",
  ".exe",
  ".dll",
  ".bat",
  ".cmd",
  ".sh",
  ".php",
  ".py",
  ".rb",
]);

const PURPOSE_ALLOWED_EXTENSIONS: Record<AttachmentPurposeValue, ReadonlySet<string>> = {
  EXPENSE: new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]),
  RECEIPT: new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]),
  PRODUCT: new Set([".jpg", ".jpeg", ".png", ".webp", ".pdf"]),
  IMPORT: new Set([".xlsx", ".csv"]),
};

const PURPOSE_ALLOWED_MIMES: Record<AttachmentPurposeValue, ReadonlySet<string>> = {
  EXPENSE: new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  RECEIPT: new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  PRODUCT: new Set(["image/jpeg", "image/png", "image/webp", "application/pdf"]),
  IMPORT: new Set([
    "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    "text/csv",
    "application/csv",
  ]),
};

const EXTENSION_MIME_MAP: Record<string, ReadonlySet<string>> = {
  ".jpg": new Set(["image/jpeg"]),
  ".jpeg": new Set(["image/jpeg"]),
  ".png": new Set(["image/png"]),
  ".webp": new Set(["image/webp"]),
  ".pdf": new Set(["application/pdf"]),
  ".xlsx": new Set(["application/vnd.openxmlformats-officedocument.spreadsheetml.sheet"]),
  ".csv": new Set(["text/csv", "application/csv"]),
};

function hasDisallowedControlChars(text: string, allowWhitespaceControls: boolean): boolean {
  for (let i = 0; i < text.length; i += 1) {
    const code = text.charCodeAt(i);
    if (code === 127) {
      return true;
    }
    if (code < 32) {
      if (allowWhitespaceControls && (code === 9 || code === 10 || code === 13)) {
        continue;
      }
      return true;
    }
  }
  return false;
}

export function sanitizeAttachmentFilename(rawFilename: string): {
  readonly safeFilename: string;
  readonly extension: string;
} {
  const normalized = rawFilename.replace(/\\/g, "/").trim();
  const base = basename(normalized);

  if (
    !base ||
    base === "." ||
    base === ".." ||
    normalized.includes("..") ||
    hasDisallowedControlChars(base, false)
  ) {
    throw new ValidationDomainError("Invalid attachment filename.", "INVALID_ATTACHMENT_FILENAME");
  }

  const lastDot = base.lastIndexOf(".");
  const extension = lastDot > 0 ? base.slice(lastDot).toLowerCase() : "";

  if (!extension || BLOCKED_EXTENSIONS.has(extension)) {
    throw new ValidationDomainError(
      `File extension "${extension || "none"}" is not permitted.`,
      "DISALLOWED_FILE_TYPE",
    );
  }

  const stem = base
    .slice(0, lastDot)
    .replace(/[^A-Za-z0-9._-]+/g, "_")
    .replace(/^_+|_+$/g, "")
    .slice(0, 80);

  const safeFilename = `${stem || "file"}${extension}`;
  return { safeFilename, extension };
}

export function validateAttachmentPresignInput(input: {
  readonly purpose: AttachmentPurposeValue;
  readonly filename: string;
  readonly mimeType: string;
  readonly byteSize: number;
}): {
  readonly safeFilename: string;
  readonly extension: string;
  readonly normalizedMimeType: string;
} {
  if (
    !Number.isInteger(input.byteSize) ||
    input.byteSize <= 0 ||
    input.byteSize > MAX_ATTACHMENT_BYTES
  ) {
    throw new ValidationDomainError(
      `Attachment size must be between 1 and ${MAX_ATTACHMENT_BYTES} bytes.`,
      "INVALID_ATTACHMENT_SIZE",
    );
  }

  const { safeFilename, extension } = sanitizeAttachmentFilename(input.filename);
  const normalizedMimeType = input.mimeType.trim().toLowerCase().split(";")[0] ?? "";

  if (!PURPOSE_ALLOWED_EXTENSIONS[input.purpose].has(extension)) {
    throw new ValidationDomainError(
      `Extension "${extension}" is not allowed for purpose ${input.purpose}.`,
      "DISALLOWED_FILE_TYPE",
    );
  }

  if (!PURPOSE_ALLOWED_MIMES[input.purpose].has(normalizedMimeType)) {
    throw new ValidationDomainError(
      `MIME type "${normalizedMimeType}" is not allowed for purpose ${input.purpose}.`,
      "DISALLOWED_MIME_TYPE",
    );
  }

  const expectedMimes = EXTENSION_MIME_MAP[extension];
  if (!expectedMimes || !expectedMimes.has(normalizedMimeType)) {
    throw new ValidationDomainError(
      `MIME type "${normalizedMimeType}" does not match extension "${extension}".`,
      "MIME_EXTENSION_MISMATCH",
    );
  }

  return { safeFilename, extension, normalizedMimeType };
}

export function buildTenantObjectKey(input: {
  readonly tenantId: string;
  readonly purpose: AttachmentPurposeValue;
  readonly attachmentId: string;
  readonly safeFilename: string;
  readonly pending?: boolean;
}): string {
  const folderMap: Record<AttachmentPurposeValue, string> = {
    EXPENSE: "expenses",
    RECEIPT: "receipts",
    PRODUCT: "products",
    IMPORT: "imports",
  };
  const segments = [
    "tenants",
    input.tenantId,
    ...(input.pending ? ["pending"] : []),
    folderMap[input.purpose],
    `${input.attachmentId}-${input.safeFilename}`,
  ];
  return posix.join(...segments);
}

export function detectValidMagicBytes(headBytes: Buffer, expectedMimeType: string): boolean {
  const normalized = expectedMimeType.trim().toLowerCase();
  if (headBytes.length === 0) {
    return false;
  }

  switch (normalized) {
    case "image/jpeg":
      return (
        headBytes.length >= 3 &&
        headBytes[0] === 0xff &&
        headBytes[1] === 0xd8 &&
        headBytes[2] === 0xff
      );

    case "image/png":
      return (
        headBytes.length >= 8 &&
        headBytes[0] === 0x89 &&
        headBytes[1] === 0x50 &&
        headBytes[2] === 0x4e &&
        headBytes[3] === 0x47 &&
        headBytes[4] === 0x0d &&
        headBytes[5] === 0x0a &&
        headBytes[6] === 0x1a &&
        headBytes[7] === 0x0a
      );

    case "image/webp":
      return (
        headBytes.length >= 12 &&
        headBytes.subarray(0, 4).toString("ascii") === "RIFF" &&
        headBytes.subarray(8, 12).toString("ascii") === "WEBP"
      );

    case "application/pdf":
      return headBytes.length >= 5 && headBytes.subarray(0, 5).toString("ascii") === "%PDF-";

    case "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet":
      return (
        headBytes.length >= 4 &&
        headBytes[0] === 0x50 &&
        headBytes[1] === 0x4b &&
        headBytes[2] === 0x03 &&
        headBytes[3] === 0x04
      );

    case "text/csv":
    case "application/csv": {
      if (headBytes.includes(0x00)) {
        return false;
      }
      // Reject binary archives/PDF masquerading as CSV
      if (
        (headBytes.length >= 2 && headBytes[0] === 0x50 && headBytes[1] === 0x4b) ||
        (headBytes.length >= 5 && headBytes.subarray(0, 5).toString("ascii") === "%PDF-")
      ) {
        return false;
      }
      let decoded: string;
      try {
        decoded = new TextDecoder("utf-8", { fatal: true }).decode(headBytes, { stream: true });
      } catch {
        return false;
      }
      if (decoded.includes("\ufffd")) {
        return false;
      }
      return !hasDisallowedControlChars(decoded, true);
    }

    default:
      return false;
  }
}

export function buildAttachmentContentDisposition(filename: string): string {
  const asciiFallback = filename.replace(/[^A-Za-z0-9._-]/g, "_") || "download";
  const encoded = encodeURIComponent(filename);
  return `attachment; filename="${asciiFallback}"; filename*=UTF-8''${encoded}`;
}
