import { QueryClient } from "@tanstack/react-query";
import { afterEach, describe, expect, it } from "vitest";
import { BRANCH_QUERY_KEYS, invalidateAllBranchQueries } from "./query-keys.js";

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
});
