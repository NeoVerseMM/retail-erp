import { Readable } from "node:stream";
import { S3Client } from "@aws-sdk/client-s3";
import { ServiceUnavailableException } from "@nestjs/common";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NotFoundDomainError } from "../../../common/domain/domain-error.js";
import { S3StorageAdapter } from "./s3-storage.adapter.js";

function makeAdapter(): S3StorageAdapter {
  return new S3StorageAdapter({
    S3_BUCKET: "duwunstar-test-bucket",
    S3_REGION: "ap-southeast-1",
    S3_ACCESS_KEY: "test-access-key",
    S3_SECRET_KEY: "test-secret-key",
  });
}

describe("S3StorageAdapter request timeouts & error translation (AUD-P0-03 & AUD-P2-05)", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("passes an AbortSignal timeout on HeadObject, GetObject, PutObject, CopyObject, and DeleteObject commands", async () => {
    const sendSpy = vi.spyOn(S3Client.prototype, "send").mockImplementation(async (command) => {
      const cmdName = command.constructor.name;
      if (cmdName === "HeadObjectCommand") {
        return { ContentLength: 128, ContentType: "image/png" } as never;
      }
      if (cmdName === "GetObjectCommand") {
        return { Body: Readable.from([Buffer.from("png-bytes")]) } as never;
      }
      return {} as never;
    });

    const adapter = makeAdapter();

    await adapter.headObject("staging/test.png");
    await adapter.readObjectHead("staging/test.png", 16);
    await adapter.readObjectBuffer("staging/test.png", 128);
    await adapter.putObjectBuffer({
      objectKey: "staging/test.png",
      body: Buffer.from("abc"),
      contentType: "image/png",
    });
    await adapter.promoteObject("staging/test.png", "permanent/test.png");

    // HeadObject + GetObject(head) + GetObject(buffer) + PutObject + CopyObject + DeleteObject = 6 sends
    expect(sendSpy).toHaveBeenCalledTimes(6);
    for (const call of sendSpy.mock.calls) {
      const options = call[1] as { abortSignal?: AbortSignal } | undefined;
      expect(options?.abortSignal).toBeInstanceOf(AbortSignal);
      expect(options?.abortSignal?.aborted).toBe(false);
    }
  });

  it("maps NoSuchKey / 404 errors to 404 ATTACHMENT_OBJECT_NOT_FOUND on reads/promotions and exists:false on headObject", async () => {
    const noSuchKeyErr = Object.assign(new Error("The specified key does not exist."), {
      name: "NoSuchKey",
      $metadata: { httpStatusCode: 404 },
    });
    vi.spyOn(S3Client.prototype, "send").mockRejectedValue(noSuchKeyErr);

    const adapter = makeAdapter();

    await expect(adapter.headObject("staging/missing.png")).resolves.toEqual({
      exists: false,
      contentLength: null,
      contentType: null,
    });

    await expect(adapter.readObjectHead("staging/missing.png", 16)).rejects.toThrowError(
      NotFoundDomainError,
    );
    await expect(adapter.readObjectHead("staging/missing.png", 16)).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
    await expect(adapter.readObjectBuffer("staging/missing.png", 1024)).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
    await expect(
      adapter.promoteObject("staging/missing.png", "permanent/missing.png"),
    ).rejects.toMatchObject({
      statusCode: 404,
      code: "ATTACHMENT_OBJECT_NOT_FOUND",
    });
  });

  it("logs structured details and throws 503 SERVICE_UNAVAILABLE on TimeoutError, AbortError, SlowDown, and socket errors", async () => {
    const adapter = makeAdapter();
    const loggerErrorSpy = vi
      .spyOn(
        (adapter as unknown as { logger: { error: (...args: unknown[]) => void } }).logger,
        "error",
      )
      .mockImplementation(() => undefined);

    const transientErrors = [
      Object.assign(new Error("The operation was aborted due to timeout"), {
        name: "TimeoutError",
      }),
      Object.assign(new Error("The operation was aborted"), { name: "AbortError" }),
      Object.assign(new Error("Please reduce your request rate."), {
        name: "SlowDown",
        $metadata: { httpStatusCode: 503 },
      }),
      Object.assign(new Error("connect ECONNREFUSED"), { code: "ECONNREFUSED" }),
    ];

    for (const transientErr of transientErrors) {
      vi.spyOn(S3Client.prototype, "send").mockRejectedValueOnce(transientErr);
      let caught: unknown;
      try {
        await adapter.readObjectBuffer("staging/slow.png", 1024);
      } catch (err) {
        caught = err;
      }
      expect(caught).toBeInstanceOf(ServiceUnavailableException);
      expect((caught as ServiceUnavailableException).getResponse()).toEqual({
        statusCode: 503,
        code: "SERVICE_UNAVAILABLE",
        message: "Service is temporarily unavailable.",
      });
    }

    expect(loggerErrorSpy).toHaveBeenCalledTimes(transientErrors.length);
  });
});
