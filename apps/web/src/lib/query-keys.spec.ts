import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import {
  BRANCH_QUERY_KEYS,
  NO_TENANT_QUERY_SCOPE,
  invalidateAllBranchQueries,
  queryKeys,
  resetClientQueryCache,
} from "./query-keys.js";

describe("BRANCH_QUERY_KEYS", () => {
  const createdClients: QueryClient[] = [];

  function makeQueryClient(): QueryClient {
    const client = new QueryClient();
    createdClients.push(client);
    return client;
  }

  afterEach(() => {
    for (const client of createdClients.splice(0)) {
      client.clear();
    }
  });

  it("keeps paginated branch list cache separate from unwrapped branch options cache", () => {
    const queryClient = makeQueryClient();
    const branchRow = { id: "branch-1", code: "MAIN", name: "Main Shop" };
    const paginatedEnvelope = {
      data: [branchRow],
      meta: { totalItems: 1, page: 1, limit: 50, totalPages: 1 },
    };
    const filteredListKey = [
      ...BRANCH_QUERY_KEYS.list,
      { search: "WH", status: "active" },
    ] as const;

    queryClient.setQueryData(BRANCH_QUERY_KEYS.options, [branchRow]);
    expect(queryClient.getQueryData(BRANCH_QUERY_KEYS.list)).toBeUndefined();
    expect(queryClient.getQueryData(BRANCH_QUERY_KEYS.options)).toEqual([branchRow]);

    queryClient.setQueryData(BRANCH_QUERY_KEYS.list, paginatedEnvelope);
    queryClient.setQueryData(filteredListKey, paginatedEnvelope);
    expect(queryClient.getQueryData(BRANCH_QUERY_KEYS.list)).toEqual(paginatedEnvelope);
    expect(queryClient.getQueryData(filteredListKey)).toEqual(paginatedEnvelope);
    expect(queryClient.getQueryData(BRANCH_QUERY_KEYS.options)).toEqual([branchRow]);
  });

  it("invalidates structured branch keys and all legacy branch option keys", async () => {
    const queryClient = makeQueryClient();
    const filteredListKey = [
      ...BRANCH_QUERY_KEYS.list,
      { search: "WH", status: "active" },
    ] as const;
    const keysToCheck = [
      BRANCH_QUERY_KEYS.list,
      filteredListKey,
      BRANCH_QUERY_KEYS.options,
      ["branches-options"],
      ["dashboard-branches"],
      ["imports-branches"],
      ["branches-po"],
      ["reports-branches"],
      ["settings-branches"],
    ] as const;

    for (const key of keysToCheck) {
      queryClient.setQueryData(key, []);
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(false);
    }

    await invalidateAllBranchQueries(queryClient);

    for (const key of keysToCheck) {
      expect(queryClient.getQueryState(key)?.isInvalidated).toBe(true);
    }
  });

  it("builds tenant-scoped queryKeys while preserving prefix invalidation and backward compatibility", async () => {
    const queryClient = makeQueryClient();

    expect(queryKeys.shopProfile("tenant-a")).toEqual(["shop-profile", "tenant-a"]);
    expect(queryKeys.shopProfile(null)).toEqual(["shop-profile", NO_TENANT_QUERY_SCOPE]);
    expect(queryKeys.shopProfile("  ")).toEqual(["shop-profile", NO_TENANT_QUERY_SCOPE]);
    expect(queryKeys.branches.all()).toEqual(BRANCH_QUERY_KEYS.all);
    expect(queryKeys.branches.options("tenant-a")).toEqual(["branches", "options", "tenant-a"]);
    expect(queryKeys.branches.list("tenant-a", { search: "HQ" })).toEqual([
      "branches",
      "list",
      "tenant-a",
      { search: "HQ" },
    ]);
    expect(queryKeys.offlineConflicts.openCount("tenant-a", "branch-1")).toEqual([
      "offline-conflicts",
      "tenant-a",
      "open-count",
      "branch-1",
    ]);
    expect(queryKeys.offlineConflicts.list("tenant-a", { status: "OPEN", page: 1 })).toEqual([
      "offline-conflicts",
      "tenant-a",
      "list",
      { status: "OPEN", page: 1 },
    ]);

    queryClient.setQueryData(queryKeys.shopProfile("tenant-a"), {
      tenantId: "tenant-a",
      name: "Tenant A",
    });
    queryClient.setQueryData(queryKeys.shopProfile("tenant-b"), {
      tenantId: "tenant-b",
      name: "Tenant B",
    });

    expect(queryClient.getQueryData(queryKeys.shopProfile("tenant-a"))).toEqual({
      tenantId: "tenant-a",
      name: "Tenant A",
    });
    expect(queryClient.getQueryData(queryKeys.shopProfile("tenant-b"))).toEqual({
      tenantId: "tenant-b",
      name: "Tenant B",
    });

    await queryClient.invalidateQueries({ queryKey: ["shop-profile"] });
    expect(queryClient.getQueryState(queryKeys.shopProfile("tenant-a"))?.isInvalidated).toBe(true);
  });

  it("cancels in-flight queries and clears cached tenant data on resetClientQueryCache", async () => {
    const queryClient = makeQueryClient();
    queryClient.setQueryData(queryKeys.shopProfile("tenant-a"), {
      tenantId: "tenant-a",
      name: "Tenant A",
    });

    let signalAborted = false;
    let resolveInFlight!: (value: { readonly tenantId: string }) => void;
    const fetchPromise = queryClient.fetchQuery({
      queryKey: ["products", "list"],
      queryFn: ({ signal }) =>
        new Promise<{ readonly tenantId: string }>((resolve) => {
          signal.addEventListener("abort", () => {
            signalAborted = true;
          });
          resolveInFlight = resolve;
        }),
    });

    resetClientQueryCache(queryClient);

    expect(signalAborted).toBe(true);
    expect(queryClient.getQueryData(queryKeys.shopProfile("tenant-a"))).toBeUndefined();

    // Even if the underlying network transport resolves late, it must not repopulate the cache
    resolveInFlight({ tenantId: "tenant-a" });
    await fetchPromise.catch(() => undefined);
    expect(queryClient.getQueryData(["products", "list"])).toBeUndefined();
  });
});
