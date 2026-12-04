"use client";

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  useSyncExternalStore,
  type ReactNode,
} from "react";
import { apiClient, extractApiErrorMessage } from "@/lib/api";
import { useAuth } from "@/providers/auth-provider";
import {
  buildOptimisticPreferences,
  DEFAULT_USER_PREFERENCES,
  MOTION_PREFERENCE_STORAGE_KEY,
  parseMotionPreference,
  resolveColorSchemeMetaValue,
  resolveIsDarkTheme,
  resolveIsReducedMotion,
  type MotionPreference,
  type UpdateUserPreferencesDto,
  type UserPreferencesDto,
} from "@/providers/preferences-helpers";

interface ScopedPreferencesState {
  readonly userId: string | null;
  readonly prefs: UserPreferencesDto;
}

interface ScopedErrorState {
  readonly userId: string | null;
  readonly message: string;
}

interface PreferencesContextValue {
  readonly preferences: UserPreferencesDto;
  readonly isDark: boolean;
  readonly systemTheme: "LIGHT" | "DARK";
  readonly resolvedTheme: "LIGHT" | "DARK";
  readonly motionPreference: MotionPreference;
  readonly systemPrefersReducedMotion: boolean;
  readonly isReducedMotion: boolean;
  readonly setMotionPreference: (next: MotionPreference) => void;
  readonly isSaving: boolean;
  readonly errorMessage: string | null;
  readonly clearError: () => void;
  readonly updatePreferences: (
    patch: UpdateUserPreferencesDto,
  ) => Promise<UserPreferencesDto | null>;
}

const PreferencesContext = createContext<PreferencesContextValue | null>(null);

function subscribeToSystemDark(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia("(prefers-color-scheme: dark)");
  mediaQuery.addEventListener("change", callback);
  return () => {
    mediaQuery.removeEventListener("change", callback);
  };
}

function getSystemDarkSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-color-scheme: dark)").matches;
}

function getSystemDarkServerSnapshot(): boolean {
  return false;
}

const MOTION_PREF_CHANGE_EVENT = "retail-erp-motion-pref-change";

function subscribeToSystemReducedMotion(callback: () => void): () => void {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return () => {};
  }
  const mediaQuery = window.matchMedia("(prefers-reduced-motion: reduce)");
  mediaQuery.addEventListener("change", callback);
  return () => {
    mediaQuery.removeEventListener("change", callback);
  };
}

function getSystemReducedMotionSnapshot(): boolean {
  if (typeof window === "undefined" || typeof window.matchMedia !== "function") {
    return false;
  }
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

function subscribeToStoredMotionPreference(callback: () => void): () => void {
  if (typeof window === "undefined") {
    return () => {};
  }
  const handleStorage = (event: StorageEvent) => {
    if (event.key === MOTION_PREFERENCE_STORAGE_KEY) {
      callback();
    }
  };
  window.addEventListener("storage", handleStorage);
  window.addEventListener(MOTION_PREF_CHANGE_EVENT, callback);
  return () => {
    window.removeEventListener("storage", handleStorage);
    window.removeEventListener(MOTION_PREF_CHANGE_EVENT, callback);
  };
}

function getStoredMotionPreferenceSnapshot(): MotionPreference {
  if (typeof window === "undefined") {
    return "SYSTEM";
  }
  try {
    return parseMotionPreference(window.localStorage.getItem(MOTION_PREFERENCE_STORAGE_KEY));
  } catch {
    return "SYSTEM";
  }
}

function getStoredMotionPreferenceServerSnapshot(): MotionPreference {
  return "SYSTEM";
}

export function PreferencesProvider({ children }: { readonly children: ReactNode }) {
  const { session, applySessionPreferences } = useAuth();
  const currentUserId = session?.user?.id ?? null;

  const [optimisticState, setOptimisticState] = useState<ScopedPreferencesState | null>(null);
  const [fetchedState, setFetchedState] = useState<ScopedPreferencesState | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [errorState, setErrorState] = useState<ScopedErrorState | null>(null);
  const requestSeqRef = useRef(0);

  const systemPrefersDark = useSyncExternalStore(
    subscribeToSystemDark,
    getSystemDarkSnapshot,
    getSystemDarkServerSnapshot,
  );

  const systemPrefersReducedMotion = useSyncExternalStore(
    subscribeToSystemReducedMotion,
    getSystemReducedMotionSnapshot,
    getSystemDarkServerSnapshot,
  );

  const motionPreference = useSyncExternalStore(
    subscribeToStoredMotionPreference,
    getStoredMotionPreferenceSnapshot,
    getStoredMotionPreferenceServerSnapshot,
  );

  // If an authenticated session exists without embedded preferences, hydrate from server endpoint.
  useEffect(() => {
    if (!session || session.preferences) {
      return;
    }

    let cancelled = false;
    async function hydratePreferences(): Promise<void> {
      try {
        const { data, error } = await apiClient.GET("/api/v1/users/me/preferences");
        if (!cancelled && data && !error) {
          setFetchedState({ userId: currentUserId, prefs: data });
          applySessionPreferences(data);
        }
      } catch {
        // Fall back to server defaults cleanly if unauthenticated or offline.
      }
    }
    void hydratePreferences();
    return () => {
      cancelled = true;
    };
  }, [applySessionPreferences, currentUserId, session]);

  const optimisticOverride =
    optimisticState && optimisticState.userId === currentUserId ? optimisticState.prefs : null;
  const fetchedPreferences =
    fetchedState && fetchedState.userId === currentUserId ? fetchedState.prefs : null;
  const errorMessage =
    errorState && errorState.userId === currentUserId ? errorState.message : null;

  const preferences =
    optimisticOverride ?? session?.preferences ?? fetchedPreferences ?? DEFAULT_USER_PREFERENCES;

  const isDark = resolveIsDarkTheme(preferences.themeMode, systemPrefersDark);
  const isReducedMotion = resolveIsReducedMotion(motionPreference, systemPrefersReducedMotion);

  const setMotionPreference = useCallback((next: MotionPreference) => {
    if (typeof window === "undefined") {
      return;
    }
    try {
      if (next === "SYSTEM") {
        window.localStorage.removeItem(MOTION_PREFERENCE_STORAGE_KEY);
      } else {
        window.localStorage.setItem(MOTION_PREFERENCE_STORAGE_KEY, next);
      }
    } catch {
      // Ignore storage quota or private browsing errors.
    }
    window.dispatchEvent(new Event(MOTION_PREF_CHANGE_EVENT));
  }, []);

  useEffect(() => {
    if (typeof document === "undefined") {
      return;
    }
    const root = document.documentElement;
    root.classList.toggle("dark", isDark);
    root.dataset.theme = preferences.themeMode;
    root.dataset.locale = preferences.locale;
    root.lang = preferences.locale === "MY" ? "my" : "en";
    root.dataset.density = preferences.tableDensity;
    root.dataset.reducedMotion = isReducedMotion ? "true" : "false";

    const metaContent = resolveColorSchemeMetaValue(preferences.themeMode);
    let colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!colorSchemeMeta) {
      colorSchemeMeta = document.createElement("meta");
      colorSchemeMeta.name = "color-scheme";
      document.head.appendChild(colorSchemeMeta);
    }
    colorSchemeMeta.content = metaContent;
  }, [
    isDark,
    isReducedMotion,
    preferences.locale,
    preferences.tableDensity,
    preferences.themeMode,
  ]);

  const updatePreferences = useCallback(
    async (patch: UpdateUserPreferencesDto): Promise<UserPreferencesDto | null> => {
      const previous =
        optimisticOverride ??
        session?.preferences ??
        fetchedPreferences ??
        DEFAULT_USER_PREFERENCES;
      const optimisticNext = buildOptimisticPreferences(previous, patch);

      setErrorState(null);
      setOptimisticState({ userId: currentUserId, prefs: optimisticNext });

      if (!session) {
        setErrorState({
          userId: currentUserId,
          message: "Please sign in to persist ERP preferences.",
        });
        setOptimisticState(null);
        return null;
      }

      const seq = requestSeqRef.current + 1;
      requestSeqRef.current = seq;
      setIsSaving(true);

      try {
        const { data, error } = await apiClient.PATCH("/api/v1/users/me/preferences", {
          body: patch,
        });

        if (error || !data) {
          throw new Error(extractApiErrorMessage(error, "Failed to save user preferences."));
        }

        if (requestSeqRef.current === seq) {
          setOptimisticState(null);
          setFetchedState({ userId: currentUserId, prefs: data });
          applySessionPreferences(data);
        }
        return data;
      } catch (err) {
        if (requestSeqRef.current === seq) {
          setOptimisticState(null);
          setErrorState({
            userId: currentUserId,
            message:
              err instanceof Error
                ? err.message
                : "Failed to persist preferences. Reverted to previous state.",
          });
        }
        return null;
      } finally {
        if (requestSeqRef.current === seq) {
          setIsSaving(false);
        }
      }
    },
    [applySessionPreferences, currentUserId, fetchedPreferences, optimisticOverride, session],
  );

  const clearError = useCallback(() => {
    setErrorState(null);
  }, []);

  return (
    <PreferencesContext.Provider
      value={{
        preferences,
        isDark,
        systemTheme: systemPrefersDark ? "DARK" : "LIGHT",
        resolvedTheme: isDark ? "DARK" : "LIGHT",
        motionPreference,
        systemPrefersReducedMotion,
        isReducedMotion,
        setMotionPreference,
        isSaving,
        errorMessage,
        clearError,
        updatePreferences,
      }}
    >
      {children}
    </PreferencesContext.Provider>
  );
}

export function usePreferences(): PreferencesContextValue {
  const ctx = useContext(PreferencesContext);
  if (!ctx) {
    throw new Error("usePreferences must be used inside <PreferencesProvider />.");
  }
  return ctx;
}
