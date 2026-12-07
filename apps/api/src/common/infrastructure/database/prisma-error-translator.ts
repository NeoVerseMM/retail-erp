export interface TranslatedDatabaseError {
  readonly statusCode: 403 | 404 | 409 | 503 | 504;
  readonly code:
    | "RESOURCE_ALREADY_EXISTS"
    | "RELATED_RESOURCE_CONFLICT"
    | "RESOURCE_NOT_FOUND"
    | "DATABASE_OPERATION_TIMEOUT"
    | "CONCURRENT_MODIFICATION_CONFLICT"
    | "IMMUTABLE_RECORD"
    | "FORBIDDEN"
    | "DATABASE_UNAVAILABLE";
  readonly message: string;
  readonly internalReason: string;
}

const PRISMA_UNAVAILABLE_CODES = new Set([
  "P1000",
  "P1001",
  "P1002",
  "P1008",
  "P1011",
  "P1017",
  "P2024",
  "P2037",
]);

const PG_CONNECTION_UNAVAILABLE_CODES = new Set([
  "08000",
  "08001",
  "08003",
  "08006",
  "57P01",
  "57P02",
  "57P03",
  "53300",
]);

const DB_SOCKET_ERROR_CODES = new Set(["ECONNREFUSED", "ETIMEDOUT", "ECONNRESET", "ENOTFOUND"]);

const IMMUTABLE_TRIGGER_PATTERN =
  /(immutable|append-only|cannot be modified|cannot be updated|cannot be deleted)/i;

const PG_POOL_UNAVAILABLE_MESSAGE_PATTERN =
  /(timeout exceeded when trying to connect|Connection terminated unexpectedly|Connection terminated due to connection timeout|Cannot use a pool after calling end on the pool)/i;

const SQLSTATE_IN_MESSAGE_PATTERN =
  /(?:originalCode|sqlstate|postgresError|code)\s*[:=]\s*["']?([0-9A-Z]{5})["']?/i;

function asObjectRecord(value: unknown): Record<string, unknown> | undefined {
  return typeof value === "object" && value !== null
    ? (value as Record<string, unknown>)
    : undefined;
}

function isPgSqlState(code: string): boolean {
  return /^[0-9A-Z]{5}$/.test(code) && !/^P\d{4}$/.test(code);
}

function extractErrorDetails(error: unknown): {
  readonly errorName: string;
  readonly prismaCode: string | undefined;
  readonly pgCode: string | undefined;
  readonly socketCode: string | undefined;
  readonly combinedMessage: string;
} {
  const root = asObjectRecord(error);
  if (!root) {
    return {
      errorName: "",
      prismaCode: undefined,
      pgCode: undefined,
      socketCode: undefined,
      combinedMessage: typeof error === "string" ? error : "",
    };
  }

  const ctorName = typeof root["constructor"] === "function" ? root["constructor"].name : "";
  const errorName =
    typeof root["name"] === "string" && root["name"].length > 0 ? root["name"] : ctorName;

  const rawCode = typeof root["code"] === "string" ? root["code"].trim() : undefined;
  const meta = asObjectRecord(root["meta"]);
  const driverAdapterError = asObjectRecord(meta?.["driverAdapterError"]);
  const driverCause = asObjectRecord(driverAdapterError?.["cause"]);
  const rootCause = asObjectRecord(root["cause"]);

  const prismaCode = rawCode && /^P\d{4}$/.test(rawCode) ? rawCode : undefined;

  const candidateCodes: Array<string | undefined> = [
    rawCode && !prismaCode ? rawCode : undefined,
    typeof meta?.["code"] === "string" ? meta["code"].trim() : undefined,
    typeof driverCause?.["originalCode"] === "string"
      ? driverCause["originalCode"].trim()
      : undefined,
    typeof driverCause?.["code"] === "string" ? driverCause["code"].trim() : undefined,
    typeof rootCause?.["originalCode"] === "string" ? rootCause["originalCode"].trim() : undefined,
    typeof rootCause?.["code"] === "string" ? rootCause["code"].trim() : undefined,
  ];

  const messageParts: string[] = [];
  for (const part of [
    root["message"],
    meta?.["message"],
    driverCause?.["originalMessage"],
    driverCause?.["message"],
    rootCause?.["originalMessage"],
    rootCause?.["message"],
  ]) {
    if (typeof part === "string" && part.length > 0) {
      messageParts.push(part);
    }
  }
  const combinedMessage = messageParts.join(" | ");

  let pgCode = candidateCodes.find((c): c is string => Boolean(c && isPgSqlState(c)));
  if (
    !pgCode &&
    (errorName === "PrismaClientKnownRequestError" ||
      errorName === "PrismaClientUnknownRequestError" ||
      errorName === "DriverAdapterError")
  ) {
    const match = SQLSTATE_IN_MESSAGE_PATTERN.exec(combinedMessage);
    if (match?.[1] && isPgSqlState(match[1].toUpperCase())) {
      pgCode = match[1].toUpperCase();
    }
  }

  const socketCode = candidateCodes.find((c): c is string =>
    Boolean(c && DB_SOCKET_ERROR_CODES.has(c)),
  );

  return {
    errorName,
    prismaCode,
    pgCode,
    socketCode,
    combinedMessage,
  };
}

/**
 * Client-agnostic Prisma (`prisma-platform` & `prisma-business`) and PostgreSQL error translator.
 * Maps database/driver exceptions into deterministic HTTP error envelopes without leaking
 * SQL constraint names, table/column identifiers, or internal connection details.
 */
export function translateDatabaseError(error: unknown): TranslatedDatabaseError | null {
  if (!error || typeof error !== "object") {
    return null;
  }

  const { errorName, prismaCode, pgCode, socketCode, combinedMessage } = extractErrorDetails(error);

  if (
    errorName === "PrismaClientInitializationError" ||
    errorName === "PrismaClientRustPanicError"
  ) {
    return {
      statusCode: 503,
      code: "DATABASE_UNAVAILABLE",
      message: "Database service is temporarily unavailable. Please try again shortly.",
      internalReason: errorName,
    };
  }

  if (prismaCode === "P2002" || pgCode === "23505") {
    return {
      statusCode: 409,
      code: "RESOURCE_ALREADY_EXISTS",
      message: "A record with the same unique value already exists.",
      internalReason: prismaCode ?? `PG_${pgCode}`,
    };
  }

  if (prismaCode === "P2003" || pgCode === "23503") {
    return {
      statusCode: 409,
      code: "RELATED_RESOURCE_CONFLICT",
      message: "This operation conflicts with a related record reference.",
      internalReason: prismaCode ?? `PG_${pgCode}`,
    };
  }

  if (prismaCode === "P2025") {
    return {
      statusCode: 404,
      code: "RESOURCE_NOT_FOUND",
      message: "The requested record could not be found.",
      internalReason: "P2025",
    };
  }

  if (prismaCode === "P2028" || pgCode === "57014") {
    return {
      statusCode: 504,
      code: "DATABASE_OPERATION_TIMEOUT",
      message: "The operation timed out while waiting for the database. Please try again.",
      internalReason: prismaCode ?? `PG_${pgCode}`,
    };
  }

  if (prismaCode === "P2034" || pgCode === "40001" || pgCode === "40P01" || pgCode === "55P03") {
    return {
      statusCode: 409,
      code: "CONCURRENT_MODIFICATION_CONFLICT",
      message: "The resource is currently being modified by another request. Please try again.",
      internalReason: prismaCode ?? `PG_${pgCode}`,
    };
  }

  if (pgCode === "42501") {
    if (IMMUTABLE_TRIGGER_PATTERN.test(combinedMessage)) {
      return {
        statusCode: 409,
        code: "IMMUTABLE_RECORD",
        message: "Finalized financial and ledger records cannot be modified or deleted.",
        internalReason: "PG_42501_IMMUTABLE",
      };
    }
    return {
      statusCode: 403,
      code: "FORBIDDEN",
      message: "Operation not permitted by data access policy.",
      internalReason: "PG_42501_RLS",
    };
  }

  if (
    (prismaCode && PRISMA_UNAVAILABLE_CODES.has(prismaCode)) ||
    (pgCode && PG_CONNECTION_UNAVAILABLE_CODES.has(pgCode)) ||
    socketCode !== undefined ||
    PG_POOL_UNAVAILABLE_MESSAGE_PATTERN.test(combinedMessage)
  ) {
    return {
      statusCode: 503,
      code: "DATABASE_UNAVAILABLE",
      message: "Database service is temporarily unavailable. Please try again shortly.",
      internalReason: prismaCode ?? (pgCode ? `PG_${pgCode}` : (socketCode ?? "DB_POOL_ERROR")),
    };
  }

  return null;
}
