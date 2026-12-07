import type { components } from "@retail-erp/api-client";
import { API_BASE_URL, ApiClientError, apiClient, toApiClientError } from "@/lib/api";

export type PresignedAttachmentPurpose = components["schemas"]["PresignAttachmentDto"]["purpose"];

export interface PresignedUploadErrorMessages {
  readonly presignFailed: string;
  readonly uploadStatusFailed: (status: number) => string;
  readonly uploadNetworkFailed?: string;
  readonly uploadTimedOut?: string;
  readonly confirmFailed: string;
}

export interface UploadPresignedAttachmentOptions {
  readonly file: File;
  readonly purpose: PresignedAttachmentPurpose;
  readonly messages: PresignedUploadErrorMessages;
  readonly onProgress?: (percent: number) => void;
  readonly signal?: AbortSignal;
  readonly timeoutMs?: number;
  readonly xhrFactory?: () => XMLHttpRequest;
}

export interface ConfirmedUploadedAttachment {
  readonly id: string;
  readonly filename: string;
  readonly mimeType: string;
  readonly byteSize: number;
}

const DEFAULT_UPLOAD_TIMEOUT_MS = 60_000;

function createAbortError(signal?: AbortSignal): Error {
  if (signal?.reason instanceof Error) {
    return signal.reason;
  }
  if (typeof DOMException === "function") {
    return new DOMException("The upload was aborted.", "AbortError");
  }
  const err = new Error("The upload was aborted.");
  err.name = "AbortError";
  return err;
}

function throwIfAborted(signal?: AbortSignal): void {
  if (signal?.aborted) {
    throw createAbortError(signal);
  }
}

function uploadViaXhr(params: {
  readonly xhr: XMLHttpRequest;
  readonly method: string;
  readonly url: string;
  readonly body: FormData;
  readonly timeoutMs: number;
  readonly messages: PresignedUploadErrorMessages;
  readonly onProgress?: (percent: number) => void;
  readonly signal?: AbortSignal;
}): Promise<void> {
  const { xhr, method, url, body, timeoutMs, messages, onProgress, signal } = params;

  return new Promise<void>((resolve, reject) => {
    if (signal?.aborted) {
      reject(createAbortError(signal));
      return;
    }

    let settled = false;

    const emitProgress = (pct: number) => {
      onProgress?.(Math.min(100, Math.max(0, Math.round(pct))));
    };

    const handleCallerAbort = () => {
      try {
        xhr.abort();
      } catch {
        // Ignore abort errors on closed XHR.
      }
      if (!settled) {
        settled = true;
        cleanup();
        reject(createAbortError(signal));
      }
    };

    const cleanup = () => {
      signal?.removeEventListener("abort", handleCallerAbort);
      if (xhr.upload) {
        xhr.upload.onprogress = null;
      }
      xhr.onload = null;
      xhr.onerror = null;
      xhr.ontimeout = null;
      xhr.onabort = null;
    };

    signal?.addEventListener("abort", handleCallerAbort, { once: true });

    xhr.open(method, url, true);
    if (timeoutMs > 0) {
      xhr.timeout = timeoutMs;
    }

    if (xhr.upload) {
      xhr.upload.onprogress = (event: ProgressEvent<EventTarget>) => {
        if (event.lengthComputable && event.total > 0) {
          emitProgress((event.loaded / event.total) * 100);
        }
      };
    }

    xhr.onload = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      if (xhr.status >= 200 && xhr.status < 300) {
        emitProgress(100);
        resolve();
        return;
      }
      reject(
        new ApiClientError({
          message: messages.uploadStatusFailed(xhr.status),
          statusCode: xhr.status,
          code: xhr.status === 413 ? "PAYLOAD_TOO_LARGE" : undefined,
        }),
      );
    };

    xhr.onerror = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(
        new ApiClientError({
          message: messages.uploadNetworkFailed ?? messages.uploadStatusFailed(0),
          code: "NETWORK_ERROR",
          isNetworkError: true,
        }),
      );
    };

    xhr.ontimeout = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(
        new ApiClientError({
          message: messages.uploadTimedOut ?? messages.uploadStatusFailed(408),
          statusCode: 408,
          code: "REQUEST_TIMEOUT",
          isTimeoutError: true,
        }),
      );
    };

    xhr.onabort = () => {
      if (settled) {
        return;
      }
      settled = true;
      cleanup();
      reject(createAbortError(signal));
    };

    emitProgress(0);
    xhr.send(body);
  });
}

/**
 * Shared 3-step S3/object-storage presigned upload helper:
 * 1) `POST /api/v1/attachments/presign`
 * 2) Direct storage upload via `XMLHttpRequest` (`xhr.upload.onprogress` `0..100%`)
 *    with automatic `fetch()` fallback in non-XHR environments
 * 3) `POST /api/v1/attachments/confirm`
 */
export async function uploadPresignedAttachment(
  options: UploadPresignedAttachmentOptions,
): Promise<ConfirmedUploadedAttachment> {
  const { file, purpose, messages, onProgress, signal, xhrFactory } = options;
  const timeoutMs = options.timeoutMs ?? DEFAULT_UPLOAD_TIMEOUT_MS;
  let lastReported = -1;
  const reportProgress = (pct: number): void => {
    const clamped = Math.min(100, Math.max(0, Math.round(pct)));
    if (clamped !== lastReported) {
      lastReported = clamped;
      onProgress?.(clamped);
    }
  };

  throwIfAborted(signal);
  reportProgress(0);

  const { data: presigned, error: presignErr } = await apiClient.POST(
    "/api/v1/attachments/presign",
    {
      body: {
        purpose,
        filename: file.name,
        mimeType: file.type || "image/png",
        byteSize: file.size,
      },
      signal,
    },
  );
  if (presignErr || !presigned) {
    throw toApiClientError(presignErr, messages.presignFailed);
  }

  throwIfAborted(signal);

  const formData = new FormData();
  for (const [key, value] of Object.entries(presigned.upload.fields)) {
    formData.append(key, value);
  }
  formData.append("file", file);

  const uploadTarget = presigned.upload.uploadUrl.startsWith("/")
    ? `${API_BASE_URL}${presigned.upload.uploadUrl}`
    : presigned.upload.uploadUrl;

  const xhrInstance = xhrFactory
    ? xhrFactory()
    : typeof XMLHttpRequest === "function"
      ? new XMLHttpRequest()
      : null;

  if (xhrInstance) {
    await uploadViaXhr({
      xhr: xhrInstance,
      method: presigned.upload.method,
      url: uploadTarget,
      body: formData,
      timeoutMs,
      messages,
      onProgress: reportProgress,
      signal,
    });
  } else {
    const uploadRes = await fetch(uploadTarget, {
      method: presigned.upload.method,
      body: formData,
      signal,
    });
    if (!uploadRes.ok) {
      throw new ApiClientError({
        message: messages.uploadStatusFailed(uploadRes.status),
        statusCode: uploadRes.status,
        code: uploadRes.status === 413 ? "PAYLOAD_TOO_LARGE" : undefined,
      });
    }
    reportProgress(100);
  }

  throwIfAborted(signal);

  const { data: confirmed, error: confirmErr } = await apiClient.POST(
    "/api/v1/attachments/confirm",
    {
      body: { attachmentId: presigned.attachment.id },
      signal,
    },
  );
  if (confirmErr || !confirmed) {
    throw toApiClientError(confirmErr, messages.confirmFailed);
  }

  return {
    id: confirmed.id,
    filename: confirmed.filename,
    mimeType: confirmed.mimeType,
    byteSize: confirmed.byteSize,
  };
}
