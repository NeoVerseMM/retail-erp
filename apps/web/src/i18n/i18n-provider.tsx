"use client";

import { createContext, useCallback, useContext, useMemo, type ReactNode } from "react";
import type { AppLocale } from "@/providers/preferences-helpers";
import { usePreferences } from "@/providers/preferences-provider";
import {
  formatBilingualName,
  localizeStatus,
  translate,
  type BilingualNameDisplay,
} from "./helpers";
import type { TranslateFn, TranslationKey, TranslationParams } from "./types";

interface I18nContextValue {
  readonly locale: AppLocale;
  readonly t: TranslateFn;
  readonly localizeStatus: (status: string) => string;
  readonly formatBilingualName: (
    primary: string,
    secondary?: string | null,
  ) => BilingualNameDisplay;
}

const I18nContext = createContext<I18nContextValue | null>(null);

export function I18nProvider({ children }: { readonly children: ReactNode }) {
  const { preferences } = usePreferences();
  const locale = preferences.locale;

  const t: TranslateFn = useCallback(
    (key: TranslationKey, params?: TranslationParams): string => translate(locale, key, params),
    [locale],
  );

  const localizeStatusForLocale = useCallback(
    (status: string): string => localizeStatus(status, locale),
    [locale],
  );

  const value = useMemo<I18nContextValue>(
    () => ({
      locale,
      t,
      localizeStatus: localizeStatusForLocale,
      formatBilingualName,
    }),
    [locale, t, localizeStatusForLocale],
  );

  return <I18nContext.Provider value={value}>{children}</I18nContext.Provider>;
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside <I18nProvider />.");
  }
  return ctx;
}

export function useOptionalLocale(): AppLocale {
  const ctx = useContext(I18nContext);
  return ctx?.locale ?? "EN";
}
