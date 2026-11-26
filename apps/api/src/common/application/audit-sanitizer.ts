const NORMALIZED_SENSITIVE_KEY_PATTERN =
  /(^pin$|pinhash|approverpin|pospin|overridepin|devicetoken|password|passcode|token|secret|authorization|apikey|privatekey|cookie)/;

function isSensitiveAuditKey(key: string): boolean {
  const normalized = key.toLowerCase().replace(/[^a-z0-9]/g, "");
  return NORMALIZED_SENSITIVE_KEY_PATTERN.test(normalized);
}

export function sanitizeAuditValue(value: unknown, depth = 0): unknown {
  if (depth > 8 || value === null || value === undefined) {
    return null;
  }
  if (typeof value === "string" || typeof value === "number" || typeof value === "boolean") {
    return value;
  }
  if (typeof value === "bigint") {
    return value.toString();
  }
  if (value instanceof Date) {
    return value.toISOString();
  }
  if (Array.isArray(value)) {
    return value.map((item) => sanitizeAuditValue(item, depth + 1));
  }
  if (typeof value === "object") {
    const sanitized: Record<string, unknown> = {};
    for (const [key, entry] of Object.entries(value as Record<string, unknown>)) {
      if (isSensitiveAuditKey(key)) {
        sanitized[key] = "[REDACTED]";
      } else if (entry !== undefined) {
        sanitized[key] = sanitizeAuditValue(entry, depth + 1);
      }
    }
    return sanitized;
  }
  return String(value);
}

export function sanitizeAuditObject(
  input: Record<string, unknown> | null | undefined,
): Record<string, unknown> | null {
  if (!input) {
    return null;
  }
  return sanitizeAuditValue(input) as Record<string, unknown>;
}
