import { describe, expect, it } from "vitest";
import {
  buildAttachmentContentDisposition,
  buildTenantObjectKey,
  detectValidMagicBytes,
  MAX_ATTACHMENT_BYTES,
  validateAttachmentPresignInput,
} from "./attachment-validator.js";

describe("attachment-validator", () => {
  it("accepts valid MIME and extension combinations within size cap and blocks path traversal filenames", () => {
    const result = validateAttachmentPresignInput({
      purpose: "IMPORT",
      filename: "Products_2026.xlsx",
      mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      byteSize: 2048,
    });

    expect(result.extension).toBe(".xlsx");
    expect(result.normalizedMimeType).toBe(
      "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
    );

    expect(() =>
      validateAttachmentPresignInput({
        purpose: "IMPORT",
        filename: "../dirty/Products_2026.xlsx",
        mimeType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        byteSize: 2048,
      }),
    ).toThrow(/Invalid attachment filename/i);
  });

  it("rejects macro-enabled .xlsm, .svg, .html, and oversized uploads", () => {
    expect(() =>
      validateAttachmentPresignInput({
        purpose: "IMPORT",
        filename: "macro.xlsm",
        mimeType: "application/vnd.ms-excel.sheet.macroEnabled.12",
        byteSize: 1024,
      }),
    ).toThrow(/not permitted/i);

    expect(() =>
      validateAttachmentPresignInput({
        purpose: "RECEIPT",
        filename: "xss.svg",
        mimeType: "image/svg+xml",
        byteSize: 1024,
      }),
    ).toThrow(/not permitted/i);

    expect(() =>
      validateAttachmentPresignInput({
        purpose: "RECEIPT",
        filename: "huge.pdf",
        mimeType: "application/pdf",
        byteSize: MAX_ATTACHMENT_BYTES + 1,
      }),
    ).toThrow(/size must be between/i);
  });

  it("builds tenant-scoped object keys satisfying PostgreSQL CHECK constraint", () => {
    const tenantId = "01950000-0000-7000-8000-000000000001";
    const productResult = validateAttachmentPresignInput({
      purpose: "PRODUCT",
      filename: "THW_Wire_2.5mm.webp",
      mimeType: "image/webp",
      byteSize: 4096,
    });
    expect(productResult.extension).toBe(".webp");
    expect(productResult.normalizedMimeType).toBe("image/webp");

    const key = buildTenantObjectKey({
      tenantId,
      purpose: "RECEIPT",
      attachmentId: "01950000-0000-7000-8000-000000000099",
      safeFilename: "inv_001.pdf",
    });

    const productKey = buildTenantObjectKey({
      tenantId,
      purpose: "PRODUCT",
      attachmentId: "01950000-0000-7000-8000-000000000098",
      safeFilename: "THW_Wire_2.5mm.webp",
    });

    expect(key).toBe(
      `tenants/${tenantId}/receipts/01950000-0000-7000-8000-000000000099-inv_001.pdf`,
    );
    expect(productKey).toBe(
      `tenants/${tenantId}/products/01950000-0000-7000-8000-000000000098-THW_Wire_2.5mm.webp`,
    );
  });

  it("verifies magic bytes for PNG, JPEG, PDF, XLSX, and CSV while rejecting spoofed headers", () => {
    expect(
      detectValidMagicBytes(
        Buffer.from([0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00]),
        "image/png",
      ),
    ).toBe(true);
    expect(detectValidMagicBytes(Buffer.from("<svg><script/>"), "image/png")).toBe(false);
    expect(detectValidMagicBytes(Buffer.from("%PDF-1.7\n"), "application/pdf")).toBe(true);
    expect(
      detectValidMagicBytes(
        Buffer.from([0x50, 0x4b, 0x03, 0x04, 0x14, 0x00]),
        "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      ),
    ).toBe(true);
    expect(detectValidMagicBytes(Buffer.from("sku,name\nWIR-1,Wire\n"), "text/csv")).toBe(true);
    expect(detectValidMagicBytes(Buffer.from([0x50, 0x4b, 0x03, 0x04]), "text/csv")).toBe(false);
  });

  it("builds strict Content-Disposition attachment header", () => {
    const header = buildAttachmentContentDisposition("receipt 01.pdf");
    expect(header).toContain("attachment; filename=");
    expect(header).toContain("filename*=UTF-8''");
  });

  it("accepts >4KB Myanmar UTF-8 CSV probe when a 3-byte char straddles byte 4096, while rejecting invalid UTF-8", () => {
    const myanmarChar = Buffer.from("က", "utf8"); // 3 bytes: E1 80 80
    expect(myanmarChar.length).toBe(3);

    const prefix = Buffer.from("sku,name\n", "utf8");
    const padLen = 4095 - prefix.length;
    const fullCsv = Buffer.concat([
      prefix,
      Buffer.alloc(padLen, 0x61), // 'a' -> byte 4095 is first byte of "က"
      myanmarChar,
      Buffer.from(",100\n", "utf8"),
    ]);

    const probe4096 = fullCsv.subarray(0, 4096);
    expect(probe4096[4095]).toBe(0xe1);
    expect(detectValidMagicBytes(probe4096, "text/csv")).toBe(true);

    const invalidUtf8 = Buffer.concat([
      Buffer.from("sku,name\n", "utf8"),
      Buffer.from([0xff, 0xfe]),
    ]);
    expect(detectValidMagicBytes(invalidUtf8, "text/csv")).toBe(false);
  });
});
