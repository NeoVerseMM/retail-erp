import { describe, expect, it, vi } from "vitest";
import type { BootstrapAuthSession } from "./auth-bootstrap";
import { invalidateBootstrapSession, runDeduplicatedBootstrapRefresh } from "./auth-bootstrap";

const SAMPLE_SESSION = {
  accessToken: "jwt-access-token",
  expiresInSeconds: 900,
  audience: "retail-erp:staff",
  actorType: "STAFF",
  requiresTenantSelection: false,
  user: {
    id: "user-1",
    email: "owner@duwun-star.local",
    fullName: "Duwun Star Owner",
  },
  memberships: [],
  permissions: ["settings.read"],
} as BootstrapAuthSession;

describe("Auth bootstrap StrictMode deduplication", () => {
  it("invokes refresh fetcher only once across concurrent StrictMode double mounts", async () => {
    invalidateBootstrapSession();

    let resolveFetch!: (val: BootstrapAuthSession | null) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<BootstrapAuthSession | null>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const firstMount = runDeduplicatedBootstrapRefresh(fetcher);
    const secondMount = runDeduplicatedBootstrapRefresh(fetcher);

    expect(fetcher).toHaveBeenCalledTimes(1);

    resolveFetch(SAMPLE_SESSION);
    const [firstResult, secondResult] = await Promise.all([firstMount, secondMount]);

    expect(firstResult).toEqual({ session: SAMPLE_SESSION, isStale: false });
    expect(secondResult).toEqual({ session: SAMPLE_SESSION, isStale: false });

    // Once resolved, a subsequent page mount should invoke a fresh refresh
    const thirdMount = runDeduplicatedBootstrapRefresh(async () => SAMPLE_SESSION);
    expect(await thirdMount).toEqual({ session: SAMPLE_SESSION, isStale: false });
  });

  it("marks an in-flight bootstrap result as stale when login/logout invalidates the epoch", async () => {
    invalidateBootstrapSession();

    let resolveFetch!: (val: BootstrapAuthSession | null) => void;
    const fetcher = vi.fn(
      () =>
        new Promise<BootstrapAuthSession | null>((resolve) => {
          resolveFetch = resolve;
        }),
    );

    const pendingBootstrap = runDeduplicatedBootstrapRefresh(fetcher);
    invalidateBootstrapSession();
    resolveFetch(SAMPLE_SESSION);

    const result = await pendingBootstrap;
    expect(result.isStale).toBe(true);
  });
});
