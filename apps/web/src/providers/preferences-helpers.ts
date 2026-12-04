import type { components } from "@retail-erp/api-client";

export type UserPreferencesDto = components["schemas"]["UserPreferencesDto"];
export type UpdateUserPreferencesDto = components["schemas"]["UpdateUserPreferencesDto"];
export type ThemePreference = UserPreferencesDto["themeMode"];
export type NavigationLayout = UserPreferencesDto["navigationLayout"];
export type AppLocale = UserPreferencesDto["locale"];
export type TableDensity = UserPreferencesDto["tableDensity"];
export type MotionPreference = "SYSTEM" | "REDUCE";

export const MOTION_PREFERENCE_STORAGE_KEY = "retail_erp_motion_pref";

export function parseMotionPreference(raw: string | null | undefined): MotionPreference {
  return raw === "REDUCE" ? "REDUCE" : "SYSTEM";
}

/**
 * Resolves effective reduced-motion state. An OS `prefers-reduced-motion: reduce`
 * request always takes precedence and can never be overridden by an app preference.
 */
export function resolveIsReducedMotion(
  motionPreference: MotionPreference,
  systemPrefersReducedMotion: boolean,
): boolean {
  return systemPrefersReducedMotion || motionPreference === "REDUCE";
}

export const DEFAULT_USER_PREFERENCES: UserPreferencesDto = {
  navigationLayout: "DRAWER",
  themeMode: "SYSTEM",
  locale: "EN",
  tableDensity: "COMFORTABLE",
  sidebarCollapsed: false,
  updatedAt: "",
};

export function resolveIsDarkTheme(
  themeMode: ThemePreference,
  systemPrefersDark: boolean,
): boolean {
  if (themeMode === "DARK") {
    return true;
  }
  if (themeMode === "LIGHT") {
    return false;
  }
  return systemPrefersDark;
}

export function resolveColorSchemeMetaValue(
  themeMode: ThemePreference,
): "light" | "dark" | "light dark" {
  if (themeMode === "DARK") {
    return "dark";
  }
  if (themeMode === "LIGHT") {
    return "light";
  }
  return "light dark";
}

export function buildOptimisticPreferences(
  current: UserPreferencesDto,
  patch: UpdateUserPreferencesDto,
): UserPreferencesDto {
  return {
    ...current,
    ...(patch.navigationLayout !== undefined ? { navigationLayout: patch.navigationLayout } : {}),
    ...(patch.themeMode !== undefined ? { themeMode: patch.themeMode } : {}),
    ...(patch.locale !== undefined ? { locale: patch.locale } : {}),
    ...(patch.tableDensity !== undefined ? { tableDensity: patch.tableDensity } : {}),
    ...(patch.sidebarCollapsed !== undefined ? { sidebarCollapsed: patch.sidebarCollapsed } : {}),
  };
}
