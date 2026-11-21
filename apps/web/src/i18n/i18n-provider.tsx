"use client";

import { createContext, useCallback, useContext, type ReactNode } from "react";
import { usePreferences } from "@/providers/preferences-provider";
import type { AppLocale } from "@/providers/preferences-helpers";
import {
  formatBilingualName,
  getDictionary,
  localizeStatus,
  type BilingualNameDisplay,
} from "./helpers";
import type { ErpDictionary } from "./types";

interface I18nContextValue {
  readonly locale: AppLocale;
  readonly t: ErpDictionary;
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
  const t = getDictionary(locale);

  const localizeStatusForLocale = useCallback(
    (status: string): string => localizeStatus(status, locale),
    [locale],
  );

  return (
    <I18nContext.Provider
      value={{
        locale,
        t,
        localizeStatus: localizeStatusForLocale,
        formatBilingualName,
      }}
    >
      {children}
    </I18nContext.Provider>
  );
}

export function useI18n(): I18nContextValue {
  const ctx = useContext(I18nContext);
  if (!ctx) {
    throw new Error("useI18n must be used inside <I18nProvider />.");
  }
  return ctx;
}
