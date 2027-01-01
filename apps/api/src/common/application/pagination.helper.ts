import type { PaginationMeta } from "@retail-erp/shared-utils";
import { ValidationDomainError } from "../domain/domain-error.js";

export interface PaginationMetaWithServerTime extends PaginationMeta {
  readonly serverTime?: string;
}

export function parseOptionalUpdatedSince(raw?: string | Date): Date | undefined {
  if (raw === undefined || raw === null) {
    return undefined;
  }
  if (raw instanceof Date) {
    if (Number.isNaN(raw.getTime())) {
      throw new ValidationDomainError(
        "updatedSince must be a valid ISO-8601 date-time string.",
        "INVALID_UPDATED_SINCE",
      );
    }
    return raw;
  }
  const trimmed = raw.trim();
  if (!trimmed) {
    return undefined;
  }
  const parsed = new Date(trimmed);
  if (Number.isNaN(parsed.getTime())) {
    throw new ValidationDomainError(
      "updatedSince must be a valid ISO-8601 date-time string.",
      "INVALID_UPDATED_SINCE",
    );
  }
  return parsed;
}

export function buildPaginationMeta(
  page: number,
  limit: number,
  totalItems: number,
  options?: { readonly serverTime?: Date | string },
): PaginationMetaWithServerTime {
  const totalPages = Math.max(1, Math.ceil(totalItems / limit));
  const serverTime =
    options?.serverTime === undefined
      ? undefined
      : typeof options.serverTime === "string"
        ? options.serverTime
        : options.serverTime.toISOString();

  return {
    page,
    limit,
    totalItems,
    totalPages,
    hasNextPage: page < totalPages,
    hasPreviousPage: page > 1,
    ...(serverTime !== undefined ? { serverTime } : {}),
  };
}
