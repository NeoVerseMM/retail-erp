import { afterEach, describe, expect, it, vi } from "vitest";
import { ApiClientError, apiClient } from "./api";
import { uploadPresignedAttachment, type PresignedUploadErrorMessages } from "./presigned-upload";

interface MockXhrController {
  readonly xhr: XMLHttpRequest;
  readonly getOpenArgs: () => { method: string; url: string; async: boolean } | null;
  readonly getSentBody: () => FormData | null;
  readonly abortSpy: ReturnType<typeof vi.fn>;
  readonly emitProgress: (loaded: number, total: number) => void;
  readonly completeWithStatus: (status: number) => void;
  readonly failWithNetworkError: () => void;
  readonly failWithTimeout: () => void;
}

function createMockXhr(): MockXhrController {
  let openArgs: { method: string; url: string; async: boolean } | null = null;
  let sentBody: FormData | null = null;
  const uploadTarget: {
    onprogress: ((event: ProgressEvent<EventTarget>) => void) | null;
  } = {
    onprogress: null,
  };

  const state = {
    status: 0,
    timeout: 0,
    upload: uploadTarget,
    onload: null as (() => void) | null,
    onerror: null as (() => void) | null,
    ontimeout: null as (() => void) | null,
    onabort: null as (() => void) | null,
    open(method: string, url: string, async = true) {
      openArgs = { method, url, async };
    },
    send(body?: Document | XMLHttpRequestBodyInit | null) {
      sentBody = body instanceof FormData ? body : null;
    },
    abort: vi.fn(() => {
      state.onabort?.();
    }),
  };

  return {
    xhr: state as unknown as XMLHttpRequest,
    getOpenArgs: () => openArgs,
    getSentBody: () => sentBody,
    abortSpy: state.abort,
    emitProgress(loaded: number, total: number) {
      uploadTarget.onprogress?.({
        lengthComputable: true,
        loaded,
        total,
      } as ProgressEvent<EventTarget>);
    },
    completeWithStatus(status: number) {
      state.status = status;
      state.onload?.();
    },
    failWithNetworkError() {
      state.onerror?.();
    },
    failWithTimeout() {
      state.ontimeout?.();
    },
  };
}

const MESSAGES: PresignedUploadErrorMessages = {
  presignFailed: "Failed to request upload URL.",
  uploadStatusFailed: (status) => `Storage upload failed (HTTP ${status}).`,
  uploadNetworkFailed: "Network connection failed during upload.",
  uploadTimedOut: "Storage upload timed out.",
  confirmFailed: "Failed to confirm uploaded attachment.",
};

function createPresignResponse() {
  return {
    data: {
      attachment: {
        id: "att-123",
        tenantId: "tenant-1",
        purpose: "EXPENSE" as const,
        filename: "receipt.png",
        mimeType: "image/png",
        byteSize: 1024,
        status: "PENDING" as const,
        createdAt: "2026-12-06T00:00:00.000Z",
      },
      upload: {
        method: "POST" as const,
        uploadUrl: "https://s3.example.com/retail-erp-uploads",
        fields: {
          key: "tenants/tenant-1/att-123/receipt.png",
          Policy: "base64-policy",
        },
        expiresInSeconds: 300,
      },
    },
    error: undefined,
    response: new Response(null, { status: 201 }),
  };
}

function createConfirmResponse() {
  return {
    data: {
      id: "att-123",
      tenantId: "tenant-1",
      purpose: "EXPENSE_RECEIPT" as const,
      filename: "receipt.png",
      mimeType: "image/png",
      byteSize: 1024,
      status: "UPLOADED" as const,
      createdAt: "2026-12-06T00:00:00.000Z",
    },
    error: undefined,
    response: new Response(null, { status: 200 }),
  };
}

describe("uploadPresignedAttachment", () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it("streams 0 -> 50 -> 100 progress via XHR, appends file last, and confirms attachment", async () => {
    const postSpy = vi.spyOn(apiClient, "POST").mockImplementation((async (path: string) => {
      if (path === "/api/v1/attachments/presign") {
        return createPresignResponse();
      }
      if (path === "/api/v1/attachments/confirm") {
        return createConfirmResponse();
      }
      throw new Error(`Unexpected POST path: ${path}`);
    }) as typeof apiClient.POST);

    const mockXhr = createMockXhr();
    const progressEvents: number[] = [];
    const sampleFile = new File(["receipt-bytes"], "receipt.png", { type: "image/png" });

    const uploadPromise = uploadPresignedAttachment({
      file: sampleFile,
      purpose: "EXPENSE",
      messages: MESSAGES,
      onProgress: (pct) => progressEvents.push(pct),
      xhrFactory: () => mockXhr.xhr,
    });

    await vi.waitFor(() => {
      expect(mockXhr.getSentBody()).not.toBeNull();
    });

    expect(mockXhr.xhr.timeout).toBe(60_000);
    expect(mockXhr.getOpenArgs()).toEqual({
      method: "POST",
      url: "https://s3.example.com/retail-erp-uploads",
      async: true,
    });

    const sentEntries = Array.from(mockXhr.getSentBody()!.entries()).map(([key]) => key);
    expect(sentEntries).toEqual(["key", "Policy", "file"]);

    mockXhr.emitProgress(512, 1024);
    mockXhr.completeWithStatus(204);

    const result = await uploadPromise;
    expect(result).toEqual({
      id: "att-123",
      filename: "receipt.png",
      mimeType: "image/png",
      byteSize: 1024,
    });
    expect(progressEvents).toEqual([0, 50, 100]);
    expect(postSpy).toHaveBeenCalledTimes(2);
  });

  it("rejects with ApiClientError on S3 403/413 status and skips confirm", async () => {
    const postSpy = vi.spyOn(apiClient, "POST").mockImplementation((async (path: string) => {
      if (path === "/api/v1/attachments/presign") {
        return createPresignResponse();
      }
      throw new Error(`Confirm must not be called after failed S3 upload: ${path}`);
    }) as typeof apiClient.POST);

    const mockXhr = createMockXhr();
    const sampleFile = new File(["oversized"], "receipt.png", { type: "image/png" });

    const uploadPromise = uploadPresignedAttachment({
      file: sampleFile,
      purpose: "EXPENSE",
      messages: MESSAGES,
      xhrFactory: () => mockXhr.xhr,
    });

    await vi.waitFor(() => {
      expect(mockXhr.getSentBody()).not.toBeNull();
    });
    mockXhr.completeWithStatus(413);

    await expect(uploadPromise).rejects.toMatchObject({
      name: "ApiClientError",
      statusCode: 413,
      code: "PAYLOAD_TOO_LARGE",
      message: "Storage upload failed (HTTP 413).",
    });
    expect(postSpy).toHaveBeenCalledTimes(1);
  });

  it("maps XHR network and timeout failures to typed ApiClientError flags", async () => {
    vi.spyOn(apiClient, "POST").mockResolvedValue(
      createPresignResponse() as Awaited<ReturnType<typeof apiClient.POST>>,
    );

    const netXhr = createMockXhr();
    const sampleFile = new File(["bytes"], "receipt.png", { type: "image/png" });
    const netPromise = uploadPresignedAttachment({
      file: sampleFile,
      purpose: "PRODUCT",
      messages: MESSAGES,
      xhrFactory: () => netXhr.xhr,
    });
    await vi.waitFor(() => {
      expect(netXhr.getSentBody()).not.toBeNull();
    });
    netXhr.failWithNetworkError();
    await expect(netPromise).rejects.toSatisfy(
      (err: unknown) => err instanceof ApiClientError && err.isNetworkError === true,
    );

    const timeoutXhr = createMockXhr();
    const timeoutPromise = uploadPresignedAttachment({
      file: sampleFile,
      purpose: "PRODUCT",
      messages: MESSAGES,
      xhrFactory: () => timeoutXhr.xhr,
    });
    await vi.waitFor(() => {
      expect(timeoutXhr.getSentBody()).not.toBeNull();
    });
    timeoutXhr.failWithTimeout();
    await expect(timeoutPromise).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof ApiClientError && err.isTimeoutError === true && err.statusCode === 408,
    );
  });

  it("aborts in-flight XHR immediately when AbortController cancels mid-upload", async () => {
    const postSpy = vi
      .spyOn(apiClient, "POST")
      .mockResolvedValue(createPresignResponse() as Awaited<ReturnType<typeof apiClient.POST>>);

    const mockXhr = createMockXhr();
    const controller = new AbortController();
    const sampleFile = new File(["bytes"], "receipt.png", { type: "image/png" });

    const uploadPromise = uploadPresignedAttachment({
      file: sampleFile,
      purpose: "IMPORT",
      messages: MESSAGES,
      signal: controller.signal,
      xhrFactory: () => mockXhr.xhr,
    });

    await vi.waitFor(() => {
      expect(mockXhr.getSentBody()).not.toBeNull();
    });

    controller.abort();

    await expect(uploadPromise).rejects.toSatisfy(
      (err: unknown) => err instanceof Error && err.name === "AbortError",
    );
    expect(mockXhr.abortSpy).toHaveBeenCalledTimes(1);
    expect(postSpy).toHaveBeenCalledTimes(1);
  });
});
