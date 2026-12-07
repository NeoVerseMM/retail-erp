"use client";

import { QueryClient, QueryClientProvider } from "@tanstack/react-query";
import { createElement, useEffect, useState, type ReactNode } from "react";
import { isExplicitAbortError, parseApiError } from "@/lib/api";
import { installGlobalClientErrorListeners } from "@/lib/client-telemetry";

interface QueryProviderProps {
  readonly children: ReactNode;
}

/**
 * Retries transient query failures at most once (`failureCount < 1`), strictly for
 * network/timeout failures or transient upstream gateway statuses (`502`, `503`, `504`).
 * Never retries 4xx client/auth/rate-limit errors, 500 application errors, or user aborts.
 */
export function shouldRetryQuery(failureCount: number, error: unknown): boolean {
  if (failureCount >= 1) {
    return false;
  }
  if (isExplicitAbortError(error)) {
    return false;
  }

  const parsed = parseApiError(error);
  if (typeof parsed.statusCode === "number") {
    if (parsed.statusCode >= 400 && parsed.statusCode < 500) {
      return false;
    }
    return parsed.statusCode === 502 || parsed.statusCode === 503 || parsed.statusCode === 504;
  }

  return parsed.isNetworkError || parsed.isTimeoutError;
}

export function QueryProvider({ children }: QueryProviderProps) {
  const [queryClient] = useState(
    () =>
      new QueryClient({
        defaultOptions: {
          queries: {
            staleTime: 30_000,
            retry: shouldRetryQuery,
          },
          mutations: {
            retry: false,
          },
        },
      }),
  );

  useEffect(() => installGlobalClientErrorListeners(), []);

  return createElement(QueryClientProvider, { client: queryClient }, children);
}
