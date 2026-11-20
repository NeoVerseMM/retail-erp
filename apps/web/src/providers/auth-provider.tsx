"use client";

import type { components } from "@retail-erp/api-client";
import { useQueryClient } from "@tanstack/react-query";
import { createContext, useCallback, useContext, useEffect, useState, type ReactNode } from "react";
import { apiClient, extractApiErrorMessage, setInMemoryAccessToken } from "@/lib/api";

export type AuthSession = components["schemas"]["AuthSessionResponseDto"];
export type StaffMembership = components["schemas"]["StaffMembershipDto"];

interface AuthContextValue {
  readonly session: AuthSession | null;
  readonly isLoading: boolean;
  readonly login: (email: string, password: string) => Promise<AuthSession>;
  readonly switchTenant: (tenantId: string) => Promise<AuthSession>;
  readonly logout: () => Promise<void>;
  readonly hasPermission: (permissionCode: string) => boolean;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { readonly children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<AuthSession | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    let cancelled = false;

    async function bootstrapSession(): Promise<void> {
      try {
        const { data, error } = await apiClient.POST("/api/v1/auth/refresh", {
          body: {},
        });
        if (!cancelled && data && !error) {
          setInMemoryAccessToken(data.accessToken);
          setSession(data);
        } else if (!cancelled) {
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

      setInMemoryAccessToken(data.accessToken);
      setSession(data);
      queryClient.clear();
      return data;
    },
    [queryClient],
  );

  const switchTenant = useCallback(
    async (tenantId: string): Promise<AuthSession> => {
      const { data, error } = await apiClient.POST("/api/v1/auth/staff/switch-tenant", {
        body: { tenantId },
      });

      if (error || !data) {
        throw new Error(extractApiErrorMessage(error, "Failed to switch shop."));
      }

      setInMemoryAccessToken(data.accessToken);
      setSession(data);
      queryClient.clear();
      return data;
    },
    [queryClient],
  );

  const logout = useCallback(async (): Promise<void> => {
    try {
      await apiClient.POST("/api/v1/auth/logout", { body: {} });
    } finally {
      setInMemoryAccessToken(null);
      setSession(null);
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
