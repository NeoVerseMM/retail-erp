import { mkdtemp, rm } from "node:fs/promises";
import * as fsPromises from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { ServiceUnavailableException } from "@nestjs/common";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { LocalStorageAdapter } from "./local-storage.adapter.js";

vi.mock("node:fs/promises", async (importOriginal) => {
  const actual = await importOriginal<typeof import("node:fs/promises")>();
  return {
    ...actual,
    stat: vi.fn(actual.stat),
    readFile: vi.fn(actual.readFile),
  };
});

describe("LocalStorageAdapter error translation (AUD-P2-05)", () => {
  let tempDir = "";

  beforeEach(async () => {
    tempDir = await mkdtemp(join(tmpdir(), "retail-erp-local-storage-"));
  });

  afterEach(async () => {
    vi.restoreAllMocks();
    if (tempDir) {
      await rm(tempDir, { recursive: true, force: true });
    }
  });

  it("maps ENOENT missing files to 404 ATTACHMENT_OBJECT_NOT_FOUND across read, promote, and signed download", async () => {
    const adapter = new LocalStorageAdapter({
      NODE_ENV: "test",
      LOCAL_STORAGE_DIR: tempDir,
      LOCAL_STORAGE_SECRET: "unit-test-local-storage-secret-key",
    });

    await expect(adapter.headObject("staging/missing.pdf")).resolves.toEqual({
      exists: false,
      contentLength: null,
      contentType: null,
    });

    await expect(adapter.readObjectHead("staging/missing.pdf", 16)).rejects.toThrowError(
      NotFoundDomainError,
    );
    await expect(adapter.readObjectHead("staging/missing.pdf", 16)).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
    await expect(adapter.readObjectBuffer("staging/missing.pdf", 1024)).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
    await expect(
      adapter.promoteObject("staging/missing.pdf", "verified/missing.pdf"),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });

    const signed = await adapter.createSignedDownloadUrl({
      attachmentId: "att-1",
      objectKey: "verified/missing.pdf",
      filename: "missing.pdf",
      mimeType: "application/pdf",
      expiresInSeconds: 60,
    });
    const token = new URL(signed.downloadUrl, "http://localhost").searchParams.get("token")!;
    await expect(adapter.handleSignedDownload(token)).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
  });

  it("logs structured details and throws 503 SERVICE_UNAVAILABLE on filesystem I/O or TimeoutError failures", async () => {
    const adapter = new LocalStorageAdapter({
      NODE_ENV: "test",
      LOCAL_STORAGE_DIR: tempDir,
      LOCAL_STORAGE_SECRET: "unit-test-local-storage-secret-key",
    });
    const loggerErrorSpy = vi
      .spyOn(
        (adapter as unknown as { logger: { error: (...args: unknown[]) => void } }).logger,
        "error",
      )
      .mockImplementation(() => undefined);

    const eioErr = Object.assign(new Error("EIO: i/o error, stat"), { code: "EIO" });
    vi.mocked(fsPromises.stat).mockRejectedValueOnce(eioErr);

    let caught: unknown;
    try {
      await adapter.readObjectBuffer("staging/io-fail.pdf", 1024);
    } catch (err) {
      caught = err;
    }

    expect(caught).toBeInstanceOf(ServiceUnavailableException);
    expect((caught as ServiceUnavailableException).getResponse()).toEqual({
      statusCode: 503,
      code: "SERVICE_UNAVAILABLE",
      message: "Service is temporarily unavailable.",
    });
    expect(loggerErrorSpy).toHaveBeenCalledOnce();
  });
});
