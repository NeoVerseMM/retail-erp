/**
 * Pure, timezone-safe ISO `YYYY-MM-DD` date utilities for Liquid Glass v3.4
 * `GlassDatePicker` and `GlassDateRangePicker` (zero external dependencies).
 */

export type DateDisplayLocale = "EN" | "MY";

export interface ParsedIsoDate {
  readonly year: number;
  /** 0-indexed month (`0` = Jan, `11` = Dec). */
  readonly month: number;
  readonly day: number;
}

export interface CalendarDayCell {
  readonly iso: string;
  readonly day: number;
  readonly isOutside: boolean;
}

export type QuickDateRangeKey = "today" | "yesterday" | "last7Days" | "thisMonth" | "lastMonth";

export interface QuickDateRangePreset {
  readonly key: QuickDateRangeKey;
  readonly fromDate: string;
  readonly toDate: string;
}

const MONTHS_SHORT_EN = [
  "Jan",
  "Feb",
  "Mar",
  "Apr",
  "May",
  "Jun",
  "Jul",
  "Aug",
  "Sep",
  "Oct",
  "Nov",
  "Dec",
] as const;

const MONTHS_LONG_EN = [
  "January",
  "February",
  "March",
  "April",
  "May",
  "June",
  "July",
  "August",
  "September",
  "October",
  "November",
  "December",
] as const;

const MONTHS_SHORT_MY = [
  "ဇန်",
  "ဖေ",
  "မတ်",
  "ဧပြီ",
  "မေ",
  "ဇွန်",
  "ဇူ",
  "ဩ",
  "စက်",
  "အောက်",
  "နို",
  "ဒီ",
] as const;

const MONTHS_LONG_MY = [
  "ဇန်နဝါရီ",
  "ဖေဖော်ဝါရီ",
  "မတ်",
  "ဧပြီ",
  "မေ",
  "ဇွန်",
  "ဇူလိုင်",
  "ဩဂုတ်",
  "စက်တင်ဘာ",
  "အောက်တိုဘာ",
  "နိုဝင်ဘာ",
  "ဒီဇင်ဘာ",
] as const;

const WEEKDAYS_EN = ["Su", "Mo", "Tu", "We", "Th", "Fr", "Sa"] as const;
const WEEKDAYS_MY = ["နွေ", "လာ", "ဂါ", "ဟူး", "တေး", "ကြာ", "နေ"] as const;

function pad2(n: number): string {
  return String(n).padStart(2, "0");
}

export function formatIsoDate(year: number, monthIndex: number, day: number): string {
  return `${String(year).padStart(4, "0")}-${pad2(monthIndex + 1)}-${pad2(day)}`;
}

export function parseIsoDate(iso: string | null | undefined): ParsedIsoDate | null {
  if (!iso || !/^\d{4}-\d{2}-\d{2}$/.test(iso)) {
    return null;
  }
  const [yStr, mStr, dStr] = iso.split("-");
  const year = Number(yStr);
  const month = Number(mStr) - 1;
  const day = Number(dStr);
  if (month < 0 || month > 11 || day < 1 || day > 31) {
    return null;
  }
  const check = new Date(Date.UTC(year, month, day));
  if (
    check.getUTCFullYear() !== year ||
    check.getUTCMonth() !== month ||
    check.getUTCDate() !== day
  ) {
    return null;
  }
  return { year, month, day };
}

export function getTodayIso(now: Date = new Date()): string {
  return formatIsoDate(now.getFullYear(), now.getMonth(), now.getDate());
}

export function addDaysIso(iso: string, deltaDays: number): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) {
    return iso;
  }
  const dt = new Date(Date.UTC(parsed.year, parsed.month, parsed.day + deltaDays));
  return formatIsoDate(dt.getUTCFullYear(), dt.getUTCMonth(), dt.getUTCDate());
}

export function daysInMonthUtc(year: number, monthIndex: number): number {
  return new Date(Date.UTC(year, monthIndex + 1, 0)).getUTCDate();
}

export function buildMonthGrid(year: number, monthIndex: number): CalendarDayCell[] {
  const firstWeekday = new Date(Date.UTC(year, monthIndex, 1)).getUTCDay();
  const currentDays = daysInMonthUtc(year, monthIndex);
  const prevMonthDate = new Date(Date.UTC(year, monthIndex, 0));
  const prevYear = prevMonthDate.getUTCFullYear();
  const prevMonth = prevMonthDate.getUTCMonth();
  const prevDays = prevMonthDate.getUTCDate();

  const nextMonthDate = new Date(Date.UTC(year, monthIndex + 1, 1));
  const nextYear = nextMonthDate.getUTCFullYear();
  const nextMonth = nextMonthDate.getUTCMonth();

  const cells: CalendarDayCell[] = [];
  for (let i = firstWeekday - 1; i >= 0; i -= 1) {
    const day = prevDays - i;
    cells.push({ iso: formatIsoDate(prevYear, prevMonth, day), day, isOutside: true });
  }
  for (let day = 1; day <= currentDays; day += 1) {
    cells.push({ iso: formatIsoDate(year, monthIndex, day), day, isOutside: false });
  }
  let nextDay = 1;
  while (cells.length < 42) {
    cells.push({ iso: formatIsoDate(nextYear, nextMonth, nextDay), day: nextDay, isOutside: true });
    nextDay += 1;
  }
  return cells;
}

export function computeQuickDateRanges(todayIso: string): QuickDateRangePreset[] {
  const parsed = parseIsoDate(todayIso) ?? parseIsoDate(getTodayIso());
  if (!parsed) {
    return [];
  }
  const { year, month } = parsed;
  const thisMonthEnd = formatIsoDate(year, month, daysInMonthUtc(year, month));
  const prevMonthAnchor = new Date(Date.UTC(year, month, 0));
  const lastMonthYear = prevMonthAnchor.getUTCFullYear();
  const lastMonthIdx = prevMonthAnchor.getUTCMonth();
  const lastMonthEndDay = prevMonthAnchor.getUTCDate();

  return [
    { key: "today", fromDate: todayIso, toDate: todayIso },
    {
      key: "yesterday",
      fromDate: addDaysIso(todayIso, -1),
      toDate: addDaysIso(todayIso, -1),
    },
    { key: "last7Days", fromDate: addDaysIso(todayIso, -6), toDate: todayIso },
    {
      key: "thisMonth",
      fromDate: formatIsoDate(year, month, 1),
      toDate: thisMonthEnd,
    },
    {
      key: "lastMonth",
      fromDate: formatIsoDate(lastMonthYear, lastMonthIdx, 1),
      toDate: formatIsoDate(lastMonthYear, lastMonthIdx, lastMonthEndDay),
    },
  ];
}

export function getShortMonthNames(locale: DateDisplayLocale): readonly string[] {
  return locale === "MY" ? MONTHS_SHORT_MY : MONTHS_SHORT_EN;
}

export function getLongMonthNames(locale: DateDisplayLocale): readonly string[] {
  return locale === "MY" ? MONTHS_LONG_MY : MONTHS_LONG_EN;
}

export function getWeekdayShortLabels(locale: DateDisplayLocale): readonly string[] {
  return locale === "MY" ? WEEKDAYS_MY : WEEKDAYS_EN;
}

export function formatDisplayDate(
  iso: string | null | undefined,
  locale: DateDisplayLocale = "EN",
): string {
  const parsed = parseIsoDate(iso);
  if (!parsed) {
    return "";
  }
  const months = getShortMonthNames(locale);
  return `${pad2(parsed.day)} ${months[parsed.month] ?? ""} ${parsed.year}`;
}

export function formatDisplayDateRange(
  fromDate: string | null | undefined,
  toDate: string | null | undefined,
  locale: DateDisplayLocale,
  placeholder: string,
): string {
  const f = parseIsoDate(fromDate);
  const t = parseIsoDate(toDate);
  if (!f && !t) {
    return placeholder;
  }
  if (f && (!t || fromDate === toDate)) {
    return formatDisplayDate(fromDate, locale);
  }
  if (!f && t) {
    return `≤ ${formatDisplayDate(toDate, locale)}`;
  }
  if (f && t) {
    const months = getShortMonthNames(locale);
    if (f.year === t.year) {
      return `${pad2(f.day)} ${months[f.month] ?? ""} – ${pad2(t.day)} ${months[t.month] ?? ""} ${t.year}`;
    }
    return `${formatDisplayDate(fromDate, locale)} – ${formatDisplayDate(toDate, locale)}`;
  }
  return placeholder;
}
