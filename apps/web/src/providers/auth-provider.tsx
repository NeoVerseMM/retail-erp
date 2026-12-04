"use client";

import type { components } from "@retail-erp/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import {
  apiClient,
  extractApiErrorMessage,
  registerAuthRefreshHandlers,
  setInMemoryAccessToken,
} from "@/lib/api";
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
export type WorkspaceMode = components["schemas"]["AuthTenantDto"]["workspaceMode"];
export type NavigationLayout = UserPreferences["navigationLayout"];
export type ThemePreference = UserPreferences["themeMode"];
export type AppLocale = UserPreferences["locale"];
export type TableDensity = UserPreferences["tableDensity"];

export class ApiRequestError extends Error {
  readonly code?: string;
  readonly statusCode?: number;

  constructor(message: string, code?: string, statusCode?: number) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.statusCode = statusCode;
  }
}

export interface PinLoginInput {
  readonly domainCode: string;
  readonly terminalId: string;
  readonly deviceToken?: string;
  readonly membershipId: string;
  readonly pin: string;
}

interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly isLoading: boolean;
  readonly login: (
    domainCode: string,
    email: string,
    password: string,
    mfaCode?: string,
  ) => Promise<AuthSession>;
  readonly loginWithPin: (input: PinLoginInput) => Promise<AuthSession>;
  readonly applyRotatedSession: (nextSession: AuthSession) => void;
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

  useEffect(() => {
    return registerAuthRefreshHandlers({
      onSessionRefreshed: (nextSession) => {
        setSession(nextSession);
      },
      onSessionExpired: () => {
        setInMemoryAccessToken(null);
        setSession(null);
        setIsLoading(false);
        queryClient.clear();
      },
    });
  }, [queryClient]);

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
    async (
      domainCode: string,
      email: string,
      password: string,
      mfaCode?: string,
    ): Promise<AuthSession> => {
      const trimmedMfaCode = mfaCode?.trim();
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/login", {
        body: {
          domainCode: domainCode.trim().toUpperCase(),
          email,
          password,
          surface: "staff",
          ...(trimmedMfaCode ? { mfaCode: trimmedMfaCode } : {}),
        },
      });

      if (error || !data) {
        const envelope =
          typeof error === "object" && error !== null
            ? (error as { readonly code?: unknown; readonly statusCode?: unknown })
            : null;
        throw new ApiRequestError(
          extractApiErrorMessage(error, "Invalid domain code, email, or password."),
          typeof envelope?.code === "string" ? envelope.code : undefined,
          typeof envelope?.statusCode === "number" ? envelope.statusCode : undefined,
        );
      }

      applyRotatedSession(data);
      return data;
    },
    [applyRotatedSession],
  );

  const loginWithPin = useCallback(
    async (input: PinLoginInput): Promise<AuthSession> => {
      const trimmedDeviceToken = input.deviceToken?.trim();
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/pin-login", {
        body: {
          domainCode: input.domainCode.trim().toUpperCase(),
          terminalId: input.terminalId.trim(),
          ...(trimmedDeviceToken ? { deviceToken: trimmedDeviceToken } : {}),
          membershipId: input.membershipId,
          pin: input.pin,
        },
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Invalid counter PIN."));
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
        loginWithPin,
        applyRotatedSession,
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
