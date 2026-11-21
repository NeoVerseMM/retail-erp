import type { components } from "@retail-erp/api-client";

export type BootstrapAuthSession = components["schemas"]["AuthSessionResponseDto"];

let inFlightBootstrapPromise: Promise<BootstrapAuthSession | null> | null = null;
let authMutationEpoch = 0;

/**
 * Advances the module-scoped auth mutation epoch and drops any in-flight bootstrap promise
 * so explicit login, logout, tenant switch, or workspace rotation cannot be overwritten
 * by an earlier `/auth/refresh` response.
 */
export function invalidateBootstrapSession(): void {
  authMutationEpoch += 1;
  inFlightBootstrapPromise = null;
}

export function getAuthMutationEpoch(): number {
  return authMutationEpoch;
}

/**
 * Deduplicates concurrent `/api/v1/auth/refresh` calls (notably React 19 StrictMode's
 * mount -> unmount -> remount cycle in dev/E2E) so single-use refresh tokens are rotated
 * strictly once per page load.
 */
export async function runDeduplicatedBootstrapRefresh(
  fetcher: () => Promise<BootstrapAuthSession | null>,
): Promise<{ readonly session: BootstrapAuthSession | null; readonly isStale: boolean }> {
  const capturedEpoch = authMutationEpoch;

  if (!inFlightBootstrapPromise) {
    inFlightBootstrapPromise = fetcher()
      .catch(() => null)
      .finally(() => {
        inFlightBootstrapPromise = null;
      });
  }

  const session = await inFlightBootstrapPromise;
  return {
    session,
    isStale: authMutationEpoch !== capturedEpoch,
  };
}
