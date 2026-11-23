"use client";

import type { components } from "@retail-erp/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { apiClient, extractApiErrorMessage, setInMemoryAccessToken } from "@/lib/api";
import { invalidateBootstrapSession, runDeduplicatedBootstrapRefresh } from "./auth-bootstrap";
import {
  applyTenantProfileToSession,
  applyUserProfileToSession,
  type TenantProfilePatch,
  type UserProfilePatch,
} from "./auth-session-helpers";

export type AuthSession = components["schemas"]["AuthSessionResponseDto"];
export type StaffMembership = components["schemas"]["StaffMembershipDto"];
export type UserPreferences = components["schemas"]["UserPreferencesDto"];
export type UpdateUserPreferences = components["schemas"]["UpdateUserPreferencesDto"];
export type ResetDemoWorkspaceDto = components["schemas"]["ResetDemoWorkspaceDto"];
export type WorkspaceMode = components["schemas"]["AuthTenantDto"]["workspaceMode"];
export type NavigationLayout = UserPreferences["navigationLayout"];
export type ThemePreference = UserPreferences["themeMode"];
export type AppLocale = UserPreferences["locale"];
export type TableDensity = UserPreferences["tableDensity"];

interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly isLoading: boolean;
  readonly login: (email: string, password: string) => Promise<AuthSession>;
  readonly switchTenant: (tenantId: string) => Promise<AuthSession>;
  readonly applyRotatedSession: (nextSession: AuthSession) => void;
  readonly resetDemoWorkspace: (input: ResetDemoWorkspaceDto) => Promise<AuthSession>;
  readonly applySessionPreferences: (preferences: UserPreferences) => void;
  readonly applyTenantProfile: (profile: TenantProfilePatch) => void;
  readonly applyUserProfile: (user: UserProfilePatch) => void;
  readonly logout: () => Promise<void>;
  readonly hasPermission: (permissionCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

async function fetchBootstrapSession(): Promise<AuthSession | null> {
  const { data, error } = await apiClient.POST("/api/v1/auth/refresh", {
    body: {},
  });
  if (data && !error) {
    return data;
  }
  return null;
}

export function AuthProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapSession(): Promise<void> {
      try {
        const result = await runDeduplicatedBootstrapRefresh(fetchBootstrapSession);
        if (cancelled || result.isStale) {
          return;
        }
        if (result.session) {
          setInMemoryAccessToken(result.session.accessToken);
          setSession(result.session);
        } else {
          setInMemoryAccessToken(null);
          setSession(null);
        }
      } catch {
        if (!cancelled) {
          setInMemoryAccessToken(null);
          setSession(null);
        }
      } finally {
        if (!cancelled) {
          setIsLoading(false);
        }
      }
    }

    void bootstrapSession();
    return () => {
      cancelled = true;
    };
  }, []);

  const applyRotatedSession = useCallback(
    (nextSession: AuthSession): void => {
      invalidateBootstrapSession();
      setInMemoryAccessToken(nextSession.accessToken);
      setSession(nextSession);
      setIsLoading(false);
      queryClient.clear();
    },
    [queryClient],
  );

  const applySessionPreferences = useCallback((preferences: UserPreferences): void => {
    setSession((prev) => (prev ? { ...prev, preferences } : prev));
  }, []);

  const applyTenantProfile = useCallback((profile: TenantProfilePatch): void => {
    setSession((prev) => applyTenantProfileToSession(prev, profile));
  }, []);

  const applyUserProfile = useCallback((user: UserProfilePatch): void => {
    setSession((prev) => applyUserProfileToSession(prev, user));
  }, []);

  const login = useCallback(
    async (email: string, password: string): Promise<AuthSession> => {
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/login", {
        body: {
          email,
          password,
          surface: "staff",
        },
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Invalid email or password."));
      }

      applyRotatedSession(data);
      return data;
    },
    [applyRotatedSession],
  );

  const switchTenant = useCallback(
    async (tenantId: string): Promise<AuthSession> => {
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/switch-tenant", {
        body: { tenantId },
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to switch shop."));
      }

      applyRotatedSession(data);
      return data;
    },
    [applyRotatedSession],
  );

  const resetDemoWorkspace = useCallback(
    async (input: ResetDemoWorkspaceDto): Promise<AuthSession> => {
      const { data, error } = await apiClient.POST("/api/v1/settings/demo-workspace/reset", {
        body: input,
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to reset workspace data."));
      }

      applyRotatedSession(data);
      return data;
    },
    [applyRotatedSession],
  );

  const logout = useCallback(async (): Promise<void> => {
    invalidateBootstrapSession();
    try {
      await apiClient.POST("/api/v1/auth/logout", { body: {} });
    } finally {
      invalidateBootstrapSession();
      setInMemoryAccessToken(null);
      setSession(null);
      setIsLoading(false);
      queryClient.clear();
    }
  }, [queryClient]);

  const hasPermission = useCallback(
    (permissionCode: string): boolean => {
      if (!session || session.actorType !== "STAFF") {
        return false;
      }
      return session.permissions.includes(permissionCode);
    },
    [session],
  );

  return (
    <AuthContext.Provider
      value={{
        session,
        isLoading,
        login,
        switchTenant,
        applyRotatedSession,
        resetDemoWorkspace,
        applySessionPreferences,
        applyTenantProfile,
        applyUserProfile,
        logout,
        hasPermission,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error("useAuth must be used inside <AuthProvider />.");
  }
  return ctx;
}
