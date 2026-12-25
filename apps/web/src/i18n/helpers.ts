import { normalizeOptionalBilingualText } from "@retail-erp/shared-utils";
import type { AppLocale } from "@/providers/preferences-helpers";
import enMessages from "./en.json";
import myMessages from "./my.json";
import type { TranslationKey, TranslationParams } from "./types";

const EN_MESSAGES: Record<TranslationKey, string> = enMessages;
const MY_MESSAGES: Record<TranslationKey, string> = myMessages;
const _EN_HAS_ALL_MY_KEYS: Record<keyof typeof myMessages, string> = enMessages;
void _EN_HAS_ALL_MY_KEYS;

export function formatMessage(template: string, params: TranslationParams): string {
  return template.replace(/\{([a-zA-Z0-9_]+)\}/g, (match, key: string) => {
    return Object.prototype.hasOwnProperty.call(params, key) ? String(params[key]) : match;
  });
}

export function translate(
  locale: AppLocale,
  key: TranslationKey,
  params?: TranslationParams,
): string {
  const dictionary = locale === "MY" ? MY_MESSAGES : EN_MESSAGES;
  const template = dictionary[key] ?? EN_MESSAGES[key];
  return params ? formatMessage(template, params) : template;
}

export function localizeStatus(status: string, locale: AppLocale): string {
  const key = `status.${status.trim().toUpperCase()}`;
  const dictionary: Record<string, string> = locale === "MY" ? MY_MESSAGES : EN_MESSAGES;
  if (!Object.prototype.hasOwnProperty.call(dictionary, key)) {
    return status;
  }
  return dictionary[key] ?? status;
}

export interface BilingualNameDisplay {
  readonly primary: string;
  readonly secondary: string | null;
  readonly combined: string;
}

export function areEquivalentBilingualLabels(
  first?: string | null,
  second?: string | null,
): boolean {
  const canonicalize = (value?: string | null): string =>
    (normalizeOptionalBilingualText(value) ?? "")
      .replace(/\u1040/g, "\u101d")
      .replace(/\u1037\u103a/g, "\u103a\u1037")
      .replace(/\s+/g, " ")
      .trim();

  const normalizedFirst = canonicalize(first);
  const normalizedSecond = canonicalize(second);
  return (
    normalizedFirst.length > 0 &&
    normalizedSecond.length > 0 &&
    normalizedFirst === normalizedSecond
  );
}

const MYANMAR_SCRIPT_PATTERN = /[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF\u{116D0}-\u{116E3}]/u;

/**
 * Detects whether a text string contains Myanmar Unicode characters so mixed-script
 * master data (category pills, shop subtitles, product/customer names) automatically
 * receives relaxed 1.6 line-height and zero letter-spacing even inside an EN UI shell.
 */
export function containsMyanmarScript(value?: string | null): boolean {
  return Boolean(value && MYANMAR_SCRIPT_PATTERN.test(value));
}

export function myanmarScriptClassName(value?: string | null): string | undefined {
  return containsMyanmarScript(value) ? "font-myanmar" : undefined;
}

export function formatBilingualName(
  primary: string,
  secondary?: string | null,
): BilingualNameDisplay {
  const cleanPrimary = primary.trim().normalize("NFC");
  const cleanSecondary = normalizeOptionalBilingualText(secondary) ?? null;
  const distinctSecondary =
    cleanSecondary && cleanSecondary !== cleanPrimary ? cleanSecondary : null;

  return {
    primary: cleanPrimary,
    secondary: distinctSecondary,
    combined: distinctSecondary ? `${cleanPrimary} (${distinctSecondary})` : cleanPrimary,
  };
}
