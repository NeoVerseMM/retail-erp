import { ValidationDomainError } from "./domain-error.js";

const DATE_PATTERN = /^(\d{4})-(\d{2})-(\d{2})$/;

function assertValidCalendarDate(dateStr: string): {
  readonly year: number;
  readonly month: number;
  readonly day: number;
} {
  const match = DATE_PATTERN.exec(dateStr.trim());
  if (!match || !match[1] || !match[2] || !match[3]) {
    throw new ValidationDomainError(
      `Invalid business date "${dateStr}". Expected YYYY-MM-DD.`,
      "INVALID_BUSINESS_DATE",
    );
  }
  const year = Number(match[1]);
  const month = Number(match[2]);
  const day = Number(match[3]);
  const check = new Date(Date.UTC(year, month - 1, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() + 1 !== month ||
    check.getUTCDate() !== day
  ) {
    throw new ValidationDomainError(`Invalid calendar date "${dateStr}".`, "INVALID_BUSINESS_DATE");
  }
  return { year, month, day };
}

function resolveTimezoneOffsetMs(utcInstantMs: number, timeZone: string): number {
  const formatter = new Intl.DateTimeFormat("en-US", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    second: "2-digit",
    hour12: false,
  });

  const parts = formatter.formatToParts(new Date(utcInstantMs));
  const lookup = new Map(parts.map((p) => [p.type, p.value]));
  const year = Number(lookup.get("year"));
  const month = Number(lookup.get("month"));
  const day = Number(lookup.get("day"));
  const rawHour = Number(lookup.get("hour"));
  const hour = rawHour === 24 ? 0 : rawHour;
  const minute = Number(lookup.get("minute"));
  const second = Number(lookup.get("second"));

  const asUtc = Date.UTC(year, month - 1, day, hour, minute, second, 0);
  return asUtc - utcInstantMs;
}

function localMidnightToUtc(year: number, month: number, day: number, timeZone: string): Date {
  const targetUtcNaive = Date.UTC(year, month - 1, day, 0, 0, 0, 0);
  const firstOffset = resolveTimezoneOffsetMs(targetUtcNaive, timeZone);
  const firstEstimate = targetUtcNaive - firstOffset;
  const secondOffset = resolveTimezoneOffsetMs(firstEstimate, timeZone);
  return new Date(targetUtcNaive - secondOffset);
}

/**
 * Formats an instant as `YYYY-MM-DD` in the tenant's IANA timezone (e.g. `Asia/Yangon`).
 */
export function toBusinessDate(instant: Date, timeZone: string): string {
  const formatter = new Intl.DateTimeFormat("en-CA", {
    timeZone,
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  });
  return formatter.format(instant);
}

/**
 * Returns the UTC start and inclusive UTC end (`23:59:59.999` local) instants for a
 * `YYYY-MM-DD` calendar date in the given IANA timezone.
 */
export function businessDateBounds(
  dateStr: string,
  timeZone: string,
): { readonly startUtc: Date; readonly endUtc: Date } {
  const { year, month, day } = assertValidCalendarDate(dateStr);
  const startUtc = localMidnightToUtc(year, month, day, timeZone);
  const nextUtcNaive = new Date(Date.UTC(year, month - 1, day + 1));
  const nextMidnightUtc = localMidnightToUtc(
    nextUtcNaive.getUTCFullYear(),
    nextUtcNaive.getUTCMonth() + 1,
    nextUtcNaive.getUTCDate(),
    timeZone,
  );
  return {
    startUtc,
    endUtc: new Date(nextMidnightUtc.getTime() - 1),
  };
}

export function addCalendarDays(dateStr: string, days: number): string {
  const { year, month, day } = assertValidCalendarDate(dateStr);
  const dt = new Date(Date.UTC(year, month - 1, day + days));
  const y = dt.getUTCFullYear();
  const m = String(dt.getUTCMonth() + 1).padStart(2, "0");
  const d = String(dt.getUTCDate()).padStart(2, "0");
  return `${y}-${m}-${d}`;
}

export function parseBusinessDateToUtcDate(dateStr: string): Date {
  const { year, month, day } = assertValidCalendarDate(dateStr);
  return new Date(Date.UTC(year, month - 1, day, 0, 0, 0, 0));
}

export function formatUtcDateColumn(date: Date): string {
  return date.toISOString().slice(0, 10);
}
