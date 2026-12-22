import type { AppLocale } from "@/providers/preferences-helpers";

const DEFAULT_TIME_ZONE = "Asia/Yangon";

function resolveIntlLocale(locale: AppLocale): string {
  return locale === "MY" ? "my-MM-u-nu-latn" : "en-GB";
}

function toDate(value: string | Date): Date | null {
  const date = value instanceof Date ? value : new Date(value);
  return Number.isNaN(date.getTime()) ? null : date;
}

export function formatDisplayDate(
  iso: string | Date | null | undefined,
  locale: AppLocale,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  if (!iso) {
    return "—";
  }
  const date = toDate(iso);
  if (!date) {
    return typeof iso === "string" ? iso : "—";
  }
  return new Intl.DateTimeFormat(resolveIntlLocale(locale), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    timeZone,
  }).format(date);
}

export function formatDisplayTime(
  iso: string | Date | null | undefined,
  locale: AppLocale,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  if (!iso) {
    return "—";
  }
  const date = toDate(iso);
  if (!date) {
    return typeof iso === "string" ? iso : "—";
  }
  return new Intl.DateTimeFormat(resolveIntlLocale(locale), {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date);
}

export function formatDisplayDateTime(
  iso: string | Date | null | undefined,
  locale: AppLocale,
  timeZone = DEFAULT_TIME_ZONE,
): string {
  if (!iso) {
    return "—";
  }
  const date = toDate(iso);
  if (!date) {
    return typeof iso === "string" ? iso : "—";
  }
  return new Intl.DateTimeFormat(resolveIntlLocale(locale), {
    year: "numeric",
    month: "short",
    day: "2-digit",
    hour: "2-digit",
    minute: "2-digit",
    hour12: true,
    timeZone,
  }).format(date);
}
