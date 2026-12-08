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
  resolveColorSchemeMetaValue,
  resolveIsDarkTheme,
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
    delete root.dataset.reducedMotion;

    const metaContent = resolveColorSchemeMetaValue(preferences.themeMode);
    let colorSchemeMeta = document.querySelector<HTMLMetaElement>('meta[name="color-scheme"]');
    if (!colorSchemeMeta) {
      colorSchemeMeta = document.createElement("meta");
      colorSchemeMeta.name = "color-scheme";
      document.head.appendChild(colorSchemeMeta);
    }
    colorSchemeMeta.content = metaContent;
  }, [isDark, preferences.locale, preferences.tableDensity, preferences.themeMode]);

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
