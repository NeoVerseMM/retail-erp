import { generateSafeUuid } from "@retail-erp/shared-utils";

export const MAX_CLIENT_TELEMETRY_EVENTS = 100 as const;

export type ClientTelemetryEventKind = "RENDER_ERROR" | "UNHANDLED_ERROR" | "API_FAILURE";

export interface ClientTelemetryEvent {
  readonly id: string;
  readonly kind: ClientTelemetryEventKind;
  readonly timestamp: string;
  readonly route: string;
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly requestId?: string;
  readonly message: string;
}

export interface RecordClientErrorInput {
  readonly kind: ClientTelemetryEventKind;
  readonly message?: string;
  readonly error?: unknown;
  readonly route?: string;
  readonly statusCode?: number;
  readonly errorCode?: string;
  readonly requestId?: string;
}

export type ClientTelemetryReporter = (event: ClientTelemetryEvent) => void;

const JWT_RE = /\beyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g;
const BEARER_RE = /\bBearer\s+[A-Za-z0-9._~+/=-]+/gi;
const SECRET_PARAM_RE =
  /\b(access_token|refresh_token|id_token|token|password|passcode|pin|secret|authorization|cookie|csrf|x-csrf-token|signature|x-amz-signature|x-amz-credential)=([^&\s"']+)/gi;
const EMAIL_RE = /\b[A-Z0-9._%+-]+@[A-Z0-9.-]+\.[A-Z]{2,}\b/gi;
const STACK_FRAME_RE = /\r?\n\s+at\s+[\s\S]*$/;
const BENIGN_BROWSER_ERROR_RE =
  /^ResizeObserver loop (completed with undelivered notifications|limit exceeded)/i;

const eventRingBuffer: ClientTelemetryEvent[] = [];
const seenApiFailureRequestIds = new Set<string>();
let externalReporter: ClientTelemetryReporter | null = null;

export function sanitizeTelemetryRoute(rawRoute?: string | null): string {
  const candidate =
    rawRoute ??
    (typeof window !== "undefined" && window.location ? window.location.pathname : "unknown");
  const withoutQueryOrHash = candidate.split(/[?#]/, 1)[0] ?? "";
  const cleaned = withoutQueryOrHash.replace(/[\u0000-\u001f\u007f]/g, "").trim();
  if (!cleaned) {
    return "unknown";
  }
  return cleaned.length > 160 ? cleaned.slice(0, 160) : cleaned;
}

export function sanitizeTelemetryMessage(rawMessage: string): string {
  const withoutStack = rawMessage.replace(STACK_FRAME_RE, "");
  const redacted = withoutStack
    .replace(BEARER_RE, "Bearer [REDACTED_TOKEN]")
    .replace(JWT_RE, "[REDACTED_JWT]")
    .replace(SECRET_PARAM_RE, "$1=[REDACTED]")
    .replace(EMAIL_RE, "[REDACTED_EMAIL]")
    .replace(/[\u0000-\u001f\u007f]+/g, " ")
    .replace(/\s+/g, " ")
    .trim();

  if (!redacted) {
    return "Unexpected client error";
  }
  return redacted.length > 240 ? `${redacted.slice(0, 237)}...` : redacted;
}

function extractRawErrorMessage(error: unknown, explicitMessage?: string): string {
  if (typeof explicitMessage === "string" && explicitMessage.trim().length > 0) {
    return explicitMessage;
  }
  if (error instanceof Error && error.message.trim().length > 0) {
    return error.message;
  }
  if (typeof error === "string" && error.trim().length > 0) {
    return error;
  }
  if (typeof error === "object" && error !== null && "message" in error) {
    const msg = (error as { readonly message?: unknown }).message;
    if (typeof msg === "string" && msg.trim().length > 0) {
      return msg;
    }
  }
  return "Unexpected client error";
}

function extractFieldFromError<T extends string | number>(
  error: unknown,
  key: string,
  expectedType: "string" | "number",
): T | undefined {
  if (typeof error !== "object" || error === null || !(key in error)) {
    return undefined;
  }
  const value = (error as Record<string, unknown>)[key];
  return typeof value === expectedType ? (value as T) : undefined;
}

export function recordClientErrorEvent(input: RecordClientErrorInput): ClientTelemetryEvent | null {
  const resolvedRequestId =
    input.requestId ?? extractFieldFromError<string>(input.error, "requestId", "string");

  if (input.kind === "API_FAILURE" && resolvedRequestId) {
    if (seenApiFailureRequestIds.has(resolvedRequestId)) {
      return null;
    }
    seenApiFailureRequestIds.add(resolvedRequestId);
    if (seenApiFailureRequestIds.size > MAX_CLIENT_TELEMETRY_EVENTS * 2) {
      const oldestKey = seenApiFailureRequestIds.values().next().value;
      if (oldestKey !== undefined) {
        seenApiFailureRequestIds.delete(oldestKey);
      }
    }
  }

  const rawMessage = extractRawErrorMessage(input.error, input.message);
  if (input.kind === "UNHANDLED_ERROR" && BENIGN_BROWSER_ERROR_RE.test(rawMessage)) {
    return null;
  }

  const resolvedStatusCode =
    input.statusCode ?? extractFieldFromError<number>(input.error, "statusCode", "number");
  const resolvedErrorCode =
    input.errorCode ?? extractFieldFromError<string>(input.error, "code", "string");

  const event: ClientTelemetryEvent = {
    id: generateSafeUuid(),
    kind: input.kind,
    timestamp: new Date().toISOString(),
    route: sanitizeTelemetryRoute(input.route),
    ...(resolvedStatusCode !== undefined ? { statusCode: resolvedStatusCode } : {}),
    ...(resolvedErrorCode ? { errorCode: resolvedErrorCode } : {}),
    ...(resolvedRequestId ? { requestId: resolvedRequestId } : {}),
    message: sanitizeTelemetryMessage(rawMessage),
  };

  if (eventRingBuffer.length >= MAX_CLIENT_TELEMETRY_EVENTS) {
    eventRingBuffer.shift();
  }
  eventRingBuffer.push(event);

  if (externalReporter) {
    try {
      externalReporter(event);
    } catch {
      // Never allow an external telemetry sink error to disrupt application execution.
    }
  }

  return event;
}

export function getRecentClientErrorEvents(): readonly ClientTelemetryEvent[] {
  return [...eventRingBuffer];
}

export function clearClientErrorEvents(): void {
  eventRingBuffer.length = 0;
  seenApiFailureRequestIds.clear();
}

export function registerClientTelemetryReporter(
  reporter: ClientTelemetryReporter | null,
): () => void {
  externalReporter = reporter;
  return () => {
    if (externalReporter === reporter) {
      externalReporter = null;
    }
  };
}

function isAbortLikeReason(reason: unknown): boolean {
  if (!reason || typeof reason !== "object") {
    return false;
  }
  const name = (reason as { readonly name?: unknown }).name;
  const msg = (reason as { readonly message?: unknown }).message;
  if (name !== "AbortError") {
    return false;
  }
  return typeof msg !== "string" || !/timed?\s*out/i.test(msg);
}

/**
 * Installs browser-level `error` and `unhandledrejection` listeners that capture
 * uncaught runtime exceptions into the bounded redacted ring buffer.
 */
export function installGlobalClientErrorListeners(): () => void {
  if (typeof window === "undefined" || typeof window.addEventListener !== "function") {
    return () => undefined;
  }

  const handleWindowError = (event: ErrorEvent): void => {
    if (isAbortLikeReason(event.error)) {
      return;
    }
    recordClientErrorEvent({
      kind: "UNHANDLED_ERROR",
      error: event.error,
      message: event.message,
    });
  };

  const handleUnhandledRejection = (event: PromiseRejectionEvent): void => {
    if (isAbortLikeReason(event.reason)) {
      return;
    }
    recordClientErrorEvent({
      kind: "UNHANDLED_ERROR",
      error: event.reason,
    });
  };

  window.addEventListener("error", handleWindowError);
  window.addEventListener("unhandledrejection", handleUnhandledRejection);

  return () => {
    window.removeEventListener("error", handleWindowError);
    window.removeEventListener("unhandledrejection", handleUnhandledRejection);
  };
}
