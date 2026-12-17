"use client";

import type { components } from "@retail-erp/api-client";
import { useQueryClient } from "@tanstack/react-query";
import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useRef,
  useState,
  type ReactNode,
} from "react";
import {
  apiClient,
  extractApiErrorMessage,
  registerAuthRefreshHandlers,
  setInMemoryAccessToken,
} from "@/lib/api";
import { resetClientQueryCache } from "@/lib/query-keys";
import { invalidateBootstrapSession, runDeduplicatedBootstrapRefresh } from "./auth-bootstrap";
import {
  AUTH_SYNC_CHANNEL_NAME,
  applyTenantProfileToSession,
  applyUserProfileToSession,
  clearSessionExpiredNotice,
  hasSessionIdentityChanged,
  isAuthSyncBroadcastMessage,
  markSessionExpiredNotice,
  type AuthSyncBroadcastMessage,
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
  readonly requestId?: string;

  constructor(message: string, code?: string, statusCode?: number, requestId?: string) {
    super(message);
    this.name = "ApiRequestError";
    this.code = code;
    this.statusCode = statusCode;
    this.requestId = requestId;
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
  readonly loginPlatform: (
    email: string,
    password: string,
    mfaCode: string,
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
  const sessionRef = useRef<AuthSession | null>(null);
  const authSyncChannelRef = useRef<BroadcastChannel | null>(null);

  const commitSession = useCallback(
    (next: AuthSession | null | ((prev: AuthSession | null) => AuthSession | null)): void => {
      if (typeof next === "function") {
        setSession((prev) => {
          const resolved = next(prev);
          sessionRef.current = resolved;
          return resolved;
        });
        return;
      }
      sessionRef.current = next;
      setSession(next);
    },
    [],
  );

  const postAuthSyncMessage = useCallback((message: AuthSyncBroadcastMessage): void => {
    try {
      authSyncChannelRef.current?.postMessage(message);
    } catch {
      // Ignore closed or unsupported BroadcastChannel instances.
    }
  }, []);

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
          commitSession(result.session);
        } else {
          setInMemoryAccessToken(null);
          commitSession(null);
        }
      } catch {
        if (!cancelled) {
          setInMemoryAccessToken(null);
          commitSession(null);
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
  }, [commitSession]);

  useEffect(() => {
    return registerAuthRefreshHandlers({
      onSessionRefreshed: (nextSession) => {
        if (hasSessionIdentityChanged(sessionRef.current, nextSession)) {
          resetClientQueryCache(queryClient);
        }
        commitSession(nextSession);
      },
      onSessionExpired: () => {
        const hadActiveSession = sessionRef.current !== null;
        setInMemoryAccessToken(null);
        commitSession(null);
        setIsLoading(false);
        resetClientQueryCache(queryClient);
        if (hadActiveSession) {
          markSessionExpiredNotice();
        }
      },
    });
  }, [commitSession, queryClient]);

  useEffect(() => {
    if (typeof window === "undefined" || typeof window.BroadcastChannel !== "function") {
      return;
    }

    let channel: BroadcastChannel | null = null;
    try {
      channel = new window.BroadcastChannel(AUTH_SYNC_CHANNEL_NAME);
    } catch {
      return;
    }
    authSyncChannelRef.current = channel;

    const handleMessage = (event: MessageEvent<unknown>): void => {
      const msg = event.data;
      if (!isAuthSyncBroadcastMessage(msg)) {
        return;
      }
      if (msg.type === "LOGOUT") {
        invalidateBootstrapSession();
        setInMemoryAccessToken(null);
        commitSession(null);
        setIsLoading(false);
        resetClientQueryCache(queryClient);
        return;
      }
      if (msg.type === "SESSION_ROTATED") {
        const current = sessionRef.current;
        const matchesCurrent =
          current !== null &&
          (current.tenant?.id ?? null) === msg.tenantId &&
          current.user.id === msg.userId &&
          (current.sessionKind ?? null) === msg.sessionKind;
        if (!matchesCurrent) {
          invalidateBootstrapSession();
          setInMemoryAccessToken(null);
          commitSession(null);
          setIsLoading(false);
          resetClientQueryCache(queryClient);
        }
      }
    };

    channel.addEventListener("message", handleMessage);
    return () => {
      channel.removeEventListener("message", handleMessage);
      try {
        channel.close();
      } catch {
        // Ignore BroadcastChannel close errors.
      }
      if (authSyncChannelRef.current === channel) {
        authSyncChannelRef.current = null;
      }
    };
  }, [commitSession, queryClient]);

  const applyRotatedSession = useCallback(
    (nextSession: AuthSession): void => {
      invalidateBootstrapSession();
      clearSessionExpiredNotice();
      resetClientQueryCache(queryClient);
      setInMemoryAccessToken(nextSession.accessToken);
      commitSession(nextSession);
      setIsLoading(false);
      postAuthSyncMessage({
        type: "SESSION_ROTATED",
        tenantId: nextSession.tenant?.id ?? null,
        userId: nextSession.user.id,
        sessionKind: nextSession.sessionKind ?? null,
      });
    },
    [commitSession, postAuthSyncMessage, queryClient],
  );

  const applySessionPreferences = useCallback(
    (preferences: UserPreferences): void => {
      commitSession((prev) => (prev ? { ...prev, preferences } : prev));
    },
    [commitSession],
  );

  const applyTenantProfile = useCallback(
    (profile: TenantProfilePatch): void => {
      commitSession((prev) => applyTenantProfileToSession(prev, profile));
    },
    [commitSession],
  );

  const applyUserProfile = useCallback(
    (user: UserProfilePatch): void => {
      commitSession((prev) => applyUserProfileToSession(prev, user));
    },
    [commitSession],
  );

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
            ? (error as {
                readonly code?: unknown;
                readonly statusCode?: unknown;
                readonly requestId?: unknown;
              })
            : null;
        throw new ApiRequestError(
          extractApiErrorMessage(error, "Invalid domain code, email, or password."),
          typeof envelope?.code === "string" ? envelope.code : undefined,
          typeof envelope?.statusCode === "number" ? envelope.statusCode : undefined,
          typeof envelope?.requestId === "string" ? envelope.requestId : undefined,
        );
      }

      applyRotatedSession(data);
      return data;
    },
    [applyRotatedSession],
  );

  const loginPlatform = useCallback(
    async (email: string, password: string, mfaCode: string): Promise<AuthSession> => {
      const trimmedMfaCode = mfaCode.trim();
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/login", {
        body: {
          email: email.trim(),
          password,
          surface: "platform",
          mfaCode: trimmedMfaCode,
        },
      });

      if (error || !data) {
        const envelope =
          typeof error === "object" && error !== null
            ? (error as {
                readonly code?: unknown;
                readonly statusCode?: unknown;
                readonly requestId?: unknown;
              })
            : null;
        throw new ApiRequestError(
          extractApiErrorMessage(error, "Invalid platform administrator credentials or TOTP code."),
          typeof envelope?.code === "string" ? envelope.code : undefined,
          typeof envelope?.statusCode === "number" ? envelope.statusCode : undefined,
          typeof envelope?.requestId === "string" ? envelope.requestId : undefined,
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
    void queryClient.cancelQueries();
    try {
      await apiClient.POST("/api/v1/auth/logout", { body: {} });
    } finally {
      invalidateBootstrapSession();
      clearSessionExpiredNotice();
      setInMemoryAccessToken(null);
      commitSession(null);
      setIsLoading(false);
      resetClientQueryCache(queryClient);
      postAuthSyncMessage({ type: "LOGOUT" });
    }
  }, [commitSession, postAuthSyncMessage, queryClient]);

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
        loginPlatform,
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
