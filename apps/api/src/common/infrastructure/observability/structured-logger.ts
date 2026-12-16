import { requestCorrelationStorage } from "../../application/request-context.store.js";

export type LogSeverity = "DEBUG" | "INFO" | "WARN" | "ERROR";

export type ErrorClassification =
  | "NONE"
  | "VALIDATION_ERROR"
  | "AUTH_ERROR"
  | "FORBIDDEN"
  | "NOT_FOUND"
  | "CONFLICT"
  | "RATE_LIMIT"
  | "CLIENT_ERROR"
  | "DATABASE_TIMEOUT"
  | "DATABASE_UNAVAILABLE"
  | "DEPENDENCY_UNAVAILABLE"
  | "INTERNAL_ERROR";

export const REDACTED_VALUE = "[REDACTED]";
export const SERVICE_NAME = "retail-erp-api";

const SENSITIVE_KEY_PATTERN =
  /^(?:password|passcode|pin|pospin|currentpin|newpin|confirmpin|token|accesstoken|refreshtoken|idtoken|devicetoken|approvaltoken|csrftoken|authorization|cookie|set-cookie|secret|jwtsecret|apikey|api_key|encryptionkey|backupencryptionkey|mfaencryptionkey|databaseurl|connectionstring|pgpassword|privatekey|secretkey|s3_secret_key|x-api-key|x-csrf-token)$/i;

const SENSITIVE_KEY_SUBSTRING_PATTERN =
  /(?:password|passcode|secret|token|apikey|api_key|private_key|encryption_key|connection_?string|database_?url|authorization|cookie|pos_?pin)/i;

const REDACT_PATTERNS: ReadonlyArray<readonly [RegExp, string]> = [
  [/postgres(?:ql)?:\/\/[^\s"'`]+/gi, "postgresql://[REDACTED]"],
  [/rediss?:\/\/[^\s"'`]+/gi, "redis://[REDACTED]"],
  [/\bBearer\s+[A-Za-z0-9._~+/=-]{8,}/gi, "Bearer [REDACTED]"],
  [/\bBasic\s+[A-Za-z0-9+/=]{8,}/gi, "Basic [REDACTED]"],
  [/\beyJ[A-Za-z0-9_-]{8,}\.eyJ[A-Za-z0-9_-]{8,}\.[A-Za-z0-9_-]{8,}\b/g, "[REDACTED_JWT]"],
  [/\b(?:pt|rt)_[A-Za-z0-9_-]{12,}\b/g, "[REDACTED_TOKEN]"],
  [/\bAKIA[0-9A-Z]{16}\b/g, "[REDACTED_ACCESS_KEY]"],
  [
    /((?:password|passcode|secret|token|pin|api[_-]?key|authorization)\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\s,;}\]]+)/gi,
    `$1${REDACTED_VALUE}`,
  ],
];

const UUID_SEGMENT_PATTERN =
  /\/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}(?=\/|$)/gi;
const NUMERIC_ID_SEGMENT_PATTERN = /\/\d{2,}(?=\/|$)/g;
const OPAQUE_TOKEN_SEGMENT_PATTERN = /\/[A-Za-z0-9_-]{32,}(?=\/|$)/g;

const MAX_REDACTION_DEPTH = 6;
const MAX_STRING_LENGTH = 1024;

export function resolveRuntimeEnvironment(
  env: Readonly<Record<string, string | undefined>> = process.env,
): string {
  const candidate = (env["DATABASE_ENV"] ?? env["VERCEL_ENV"] ?? env["NODE_ENV"] ?? "development")
    .trim()
    .toLowerCase();
  return candidate.length > 0 ? candidate : "development";
}

export function redactSensitiveString(input: string): string {
  let output = input.length > MAX_STRING_LENGTH ? `${input.slice(0, MAX_STRING_LENGTH)}...` : input;
  for (const [pattern, replacement] of REDACT_PATTERNS) {
    output = output.replace(pattern, replacement);
  }
  return output;
}

export function redactSensitiveData(
  value: unknown,
  depth = 0,
  seen = new WeakSet<object>(),
): unknown {
  if (value === null || value === undefined) {
    return value;
  }
  if (typeof value === "string") {
    return redactSensitiveString(value);
  }
  if (typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (value instanceof Error) {
    return {
      name: value.name,
      message: redactSensitiveString(value.message),
    };
  }
  if (depth >= MAX_REDACTION_DEPTH) {
    return "[TRUNCATED]";
  }
  if (typeof value !== "object") {
    return String(value);
  }
  if (seen.has(value)) {
    return "[CIRCULAR]";
  }
  seen.add(value);

  if (Array.isArray(value)) {
    return value.slice(0, 50).map((item) => redactSensitiveData(item, depth + 1, seen));
  }

  const sanitized: Record<string, unknown> = {};
  for (const [key, entryVal] of Object.entries(value as Record<string, unknown>)) {
    const normalizedKey = key.replace(/[^A-Za-z0-9_-]/g, "").toLowerCase();
    if (SENSITIVE_KEY_PATTERN.test(normalizedKey) || SENSITIVE_KEY_SUBSTRING_PATTERN.test(key)) {
      sanitized[key] = REDACTED_VALUE;
    } else {
      sanitized[key] = redactSensitiveData(entryVal, depth + 1, seen);
    }
  }
  return sanitized;
}

export interface RouteTemplateRequestLike {
  readonly baseUrl?: string;
  readonly route?: { readonly path?: unknown };
  readonly originalUrl?: string;
  readonly url?: string;
}

/**
 * Resolves a low-cardinality route template (e.g. `/api/v1/customers/:id`) using
 * Express's matched route pattern when available, falling back to normalized path segments
 * so raw UUIDs, numeric IDs, and query strings never leak into logs or metrics.
 */
export function normalizeRouteTemplate(req: RouteTemplateRequestLike): string {
  const routePath = typeof req.route?.path === "string" ? req.route.path : undefined;
  if (routePath) {
    const base = typeof req.baseUrl === "string" ? req.baseUrl : "";
    const combined = `${base}${routePath}`.replace(/\/{2,}/g, "/");
    return combined.length > 0 ? combined : "/";
  }

  const rawUrl = (req.originalUrl ?? req.url ?? "/").split("?")[0] ?? "/";
  const normalized = rawUrl
    .replace(UUID_SEGMENT_PATTERN, "/:id")
    .replace(NUMERIC_ID_SEGMENT_PATTERN, "/:id")
    .replace(OPAQUE_TOKEN_SEGMENT_PATTERN, "/:token");
  return normalized.length > 0 ? normalized : "/";
}

export function classifyError(statusCode: number, errorCode?: string): ErrorClassification {
  if (statusCode < 400) {
    return "NONE";
  }
  const normalizedCode = (errorCode ?? "").trim().toUpperCase();
  if (normalizedCode === "DATABASE_OPERATION_TIMEOUT" || statusCode === 504) {
    return "DATABASE_TIMEOUT";
  }
  if (
    normalizedCode === "DATABASE_UNAVAILABLE" ||
    normalizedCode === "TENANT_DATABASE_UNAVAILABLE"
  ) {
    return "DATABASE_UNAVAILABLE";
  }
  if (normalizedCode === "SERVICE_UNAVAILABLE" || statusCode === 503) {
    return "DEPENDENCY_UNAVAILABLE";
  }
  if (statusCode === 429 || normalizedCode === "RATE_LIMIT_EXCEEDED") {
    return "RATE_LIMIT";
  }
  if (statusCode === 401) {
    return "AUTH_ERROR";
  }
  if (statusCode === 403) {
    return "FORBIDDEN";
  }
  if (statusCode === 404) {
    return "NOT_FOUND";
  }
  if (statusCode === 409) {
    return "CONFLICT";
  }
  if (statusCode === 400 || statusCode === 422 || normalizedCode === "VALIDATION_ERROR") {
    return "VALIDATION_ERROR";
  }
  if (statusCode >= 500) {
    return "INTERNAL_ERROR";
  }
  return "CLIENT_ERROR";
}

export interface StructuredLogInput {
  readonly severity: LogSeverity;
  readonly event: string;
  readonly requestId?: string;
  readonly tenantId?: string | null;
  readonly dbKey?: string | null;
  readonly environment?: string;
  readonly fields?: Readonly<Record<string, unknown>>;
}

export function buildStructuredLogRecord(input: StructuredLogInput): Record<string, unknown> {
  const correlation = requestCorrelationStorage.getStore();
  const requestId = input.requestId ?? correlation?.requestId ?? "system";
  const tenantId = input.tenantId !== undefined ? input.tenantId : (correlation?.tenantId ?? null);
  const dbKey = input.dbKey !== undefined ? input.dbKey : (correlation?.dbKey ?? null);

  const sanitizedFields =
    input.fields !== undefined
      ? (redactSensitiveData(input.fields) as Record<string, unknown>)
      : {};

  return {
    timestamp: new Date().toISOString(),
    severity: input.severity,
    environment: input.environment ?? resolveRuntimeEnvironment(),
    service: SERVICE_NAME,
    event: input.event,
    requestId,
    tenantId,
    dbKey,
    ...sanitizedFields,
  };
}

export function formatStructuredLog(input: StructuredLogInput): string {
  try {
    return JSON.stringify(buildStructuredLogRecord(input));
  } catch {
    return JSON.stringify({
      timestamp: new Date().toISOString(),
      severity: input.severity,
      environment: resolveRuntimeEnvironment(),
      service: SERVICE_NAME,
      event: input.event,
      requestId: "system",
      serializationFallback: true,
    });
  }
}
