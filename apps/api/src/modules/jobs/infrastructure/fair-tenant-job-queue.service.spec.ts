import type { ConfigService } from "@nestjs/config";
import { afterEach, describe, expect, it } from "vitest";
import { ValidationDomainError } from "../../../common/domain/domain-error.js";
import { TenantJobQueueLimitExceededError } from "../domain/background-job.entity.js";
import { FairTenantJobQueueService } from "./fair-tenant-job-queue.service.js";

interface Deferred<T = void> {
  readonly promise: Promise<T>;
  resolve(value: T): void;
  reject(reason?: unknown): void;
}

function createDeferred<T = void>(): Deferred<T> {
  let resolve!: (value: T) => void;
  let reject!: (reason?: unknown) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

function flushTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function waitForCondition(predicate: () => boolean, maxTurns = 50): Promise<void> {
  for (let i = 0; i < maxTurns; i += 1) {
    if (predicate()) {
      return;
    }
    await flushTurn();
  }
  throw new Error("Timed out waiting for async queue condition.");
}

describe("FairTenantJobQueueService", () => {
  const queuesToDispose: FairTenantJobQueueService[] = [];

  function trackQueue(queue: FairTenantJobQueueService): FairTenantJobQueueService {
    queuesToDispose.push(queue);
    return queue;
  }

  afterEach(() => {
    while (queuesToDispose.length > 0) {
      queuesToDispose.pop()?.onModuleDestroy();
    }
  });

  it("caps per-tenant concurrency at <= 2 while immediately running Tenant B concurrently when Tenant A floods 10 slow jobs", async () => {
    const queue = trackQueue(
      new FairTenantJobQueueService(undefined, {
        maxConcurrentPerTenant: 2,
        maxConcurrentGlobal: 6,
        maxQueuedPerTenant: 25,
      }),
    );

    const tenantAGates: Deferred[] = [];
    let activeTenantA = 0;
    let maxObservedTenantA = 0;
    let completedTenantA = 0;
    let tenantBStarted = false;
    let tenantBCompleted = false;

    for (let i = 0; i < 10; i += 1) {
      const gate = createDeferred();
      tenantAGates.push(gate);
      await queue.enqueue({
        id: `01930000-0000-7000-8000-0000000000${String(i + 1).padStart(2, "0")}`,
        tenantId: "tenant-a",
        jobType: "REPORT_EXPORT",
        payload: { reportType: "sales-summary", index: i },
        requestedById: "user-a",
        handler: async () => {
          activeTenantA += 1;
          maxObservedTenantA = Math.max(maxObservedTenantA, activeTenantA);
          await gate.promise;
          activeTenantA -= 1;
          completedTenantA += 1;
          return { index: i };
        },
      });
    }

    await waitForCondition(() => activeTenantA === 2);
    expect(maxObservedTenantA).toBe(2);
    expect(queue.getStats()).toMatchObject({
      activeGlobal: 2,
      queuedGlobal: 8,
      activeTenants: 1,
    });

    const tenantBJob = await queue.enqueue({
      id: "01930000-0000-7000-8000-000000000099",
      tenantId: "tenant-b",
      jobType: "LOYALTY_EXPIRY_SWEEP",
      payload: {},
      requestedById: "user-b",
      handler: async () => {
        tenantBStarted = true;
        return { accountsSwept: 3, pointsExpired: "45.0000" };
      },
    });

    await waitForCondition(() => tenantBStarted);
    let tenantBStatus = await queue.getByIdForTenant("tenant-b", tenantBJob.id);
    for (let i = 0; i < 20 && tenantBStatus?.status !== "COMPLETED"; i += 1) {
      await flushTurn();
      tenantBStatus = await queue.getByIdForTenant("tenant-b", tenantBJob.id);
    }
    tenantBCompleted = tenantBStatus?.status === "COMPLETED";

    // Tenant B finishes while Tenant A still has 0 completed and 8 queued jobs.
    expect(tenantBCompleted).toBe(true);
    expect(completedTenantA).toBe(0);
    expect(activeTenantA).toBe(2);

    // Release all Tenant A jobs and verify per-tenant cap never exceeded 2.
    for (const gate of tenantAGates) {
      gate.resolve();
    }
    await waitForCondition(() => completedTenantA === 10);
    expect(maxObservedTenantA).toBe(2);
    expect(queue.getStats().activeGlobal).toBe(0);
    expect(queue.getStats().queuedGlobal).toBe(0);
  });

  it("dispatches Tenant B in the very next slot via round-robin even when global capacity is fully saturated by Tenant A", async () => {
    const queue = trackQueue(
      new FairTenantJobQueueService(undefined, {
        maxConcurrentPerTenant: 2,
        maxConcurrentGlobal: 2,
        maxQueuedPerTenant: 25,
      }),
    );

    const dispatchOrder: string[] = [];
    const gates = new Map<string, Deferred>();

    for (let i = 1; i <= 5; i += 1) {
      const label = `A${i}`;
      const gate = createDeferred();
      gates.set(label, gate);
      await queue.enqueue({
        id: `01930000-0000-7000-8000-10000000000${i}`,
        tenantId: "tenant-a",
        jobType: "REPORT_EXPORT",
        payload: { label },
        requestedById: "user-a",
        handler: async () => {
          dispatchOrder.push(label);
          await gate.promise;
          return { label };
        },
      });
    }

    // Wait for A1 and A2 to occupy both global slots.
    await waitForCondition(() => dispatchOrder.length === 2);
    expect(dispatchOrder).toEqual(["A1", "A2"]);

    // Tenant B queues 1 job while global capacity is full.
    const gateB1 = createDeferred();
    gates.set("B1", gateB1);
    await queue.enqueue({
      id: "01930000-0000-7000-8000-200000000001",
      tenantId: "tenant-b",
      jobType: "LOYALTY_EXPIRY_SWEEP",
      payload: { label: "B1" },
      requestedById: "user-b",
      handler: async () => {
        dispatchOrder.push("B1");
        await gateB1.promise;
        return { label: "B1" };
      },
    });

    // Free slot 1 (A1 finishes): B1 MUST dispatch before A3..A5!
    gates.get("A1")!.resolve();
    await waitForCondition(() => dispatchOrder.length === 3);
    expect(dispatchOrder).toEqual(["A1", "A2", "B1"]);

    // Release remaining gates cleanly.
    for (const [label, gate] of gates.entries()) {
      if (label !== "A1") {
        gate.resolve();
      }
    }
    await waitForCondition(
      () => queue.getStats().activeGlobal === 0 && queue.getStats().queuedGlobal === 0,
    );
  });

  it("strictly alternates tenants A -> B -> C -> A -> B -> C under serial global cap = 1", async () => {
    const queue = trackQueue(
      new FairTenantJobQueueService(undefined, {
        maxConcurrentPerTenant: 1,
        maxConcurrentGlobal: 1,
        maxQueuedPerTenant: 25,
      }),
    );

    const dispatchOrder: string[] = [];

    for (const tenant of ["A", "B", "C"] as const) {
      for (let i = 1; i <= 2; i += 1) {
        const label = `${tenant}${i}`;
        await queue.enqueue({
          id: `01930000-0000-7000-8000-${tenant === "A" ? "3" : tenant === "B" ? "4" : "5"}0000000000${i}`,
          tenantId: `tenant-${tenant.toLowerCase()}`,
          jobType: "REPORT_EXPORT",
          payload: { label },
          requestedById: `user-${tenant.toLowerCase()}`,
          handler: async () => {
            dispatchOrder.push(label);
            await flushTurn();
            return { label };
          },
        });
      }
    }

    await waitForCondition(() => dispatchOrder.length === 6);
    expect(dispatchOrder).toEqual(["A1", "B1", "C1", "A2", "B2", "C2"]);
  });

  it("rejects queue flooding per tenant with typed 429 error while leaving other tenants unaffected", async () => {
    const queue = trackQueue(
      new FairTenantJobQueueService(undefined, {
        maxConcurrentPerTenant: 1,
        maxConcurrentGlobal: 4,
        maxQueuedPerTenant: 3,
      }),
    );

    const blocker = createDeferred();
    // Enqueue 3 jobs synchronously before drain fires (all 3 sit in pending queue).
    for (let i = 1; i <= 3; i += 1) {
      await queue.enqueue({
        id: `01930000-0000-7000-8000-60000000000${i}`,
        tenantId: "tenant-noisy",
        jobType: "REPORT_EXPORT",
        payload: { i },
        requestedById: "user-noisy",
        handler: async () => {
          await blocker.promise;
          return { i };
        },
      });
    }

    // 4th pending job for tenant-noisy must be rejected with 429.
    await expect(
      queue.enqueue({
        id: "01930000-0000-7000-8000-600000000004",
        tenantId: "tenant-noisy",
        jobType: "REPORT_EXPORT",
        payload: { i: 4 },
        requestedById: "user-noisy",
        handler: async () => ({ i: 4 }),
      }),
    ).rejects.toSatisfy(
      (err: unknown) =>
        err instanceof TenantJobQueueLimitExceededError &&
        err.statusCode === 429 &&
        err.code === "TENANT_JOB_QUEUE_LIMIT_EXCEEDED",
    );

    // Tenant B is completely unaffected by Tenant A's queue flood.
    const quietJob = await queue.enqueue({
      id: "01930000-0000-7000-8000-700000000001",
      tenantId: "tenant-quiet",
      jobType: "LOYALTY_EXPIRY_SWEEP",
      payload: {},
      requestedById: "user-quiet",
      handler: async () => ({ ok: true }),
    });
    expect(quietJob.status).toBe("QUEUED");

    blocker.resolve();
    await waitForCondition(
      () => queue.getStats().activeGlobal === 0 && queue.getStats().queuedGlobal === 0,
    );
  });

  it("enforces bounded completed-job retention by maxCompletedPerTenant and historyTtlMs without evicting active/queued jobs", async () => {
    let clockMs = Date.parse("2026-12-14T10:00:00.000Z");
    const queue = trackQueue(
      new FairTenantJobQueueService(undefined, {
        maxConcurrentPerTenant: 2,
        maxConcurrentGlobal: 4,
        maxQueuedPerTenant: 10,
        maxCompletedPerTenant: 2,
        historyTtlMs: 5_000,
        now: () => new Date(clockMs),
      }),
    );

    const ids: string[] = [];
    for (let i = 1; i <= 4; i += 1) {
      clockMs += 100;
      const id = `01930000-0000-7000-8000-80000000000${i}`;
      ids.push(id);
      await queue.enqueue({
        id,
        tenantId: "tenant-a",
        jobType: "LOYALTY_EXPIRY_SWEEP",
        payload: { i },
        requestedById: "user-a",
        handler: async () => ({ i }),
      });
      await waitForCondition(
        () => queue.getStats().activeGlobal === 0 && queue.getStats().queuedGlobal === 0,
      );
    }

    await waitForCondition(
      () => queue.getStats().activeGlobal === 0 && queue.getStats().queuedGlobal === 0,
    );

    // Only the 2 newest completed jobs should be retained.
    const listAfterCap = await queue.listForTenant({
      tenantId: "tenant-a",
      page: 1,
      limit: 20,
      sortOrder: "asc",
    });
    expect(listAfterCap.totalItems).toBe(2);
    expect(listAfterCap.items.map((j) => j.id)).toEqual([ids[2], ids[3]]);

    // Advance clock past TTL -> completed jobs expire and are pruned.
    clockMs += 6_000;
    expect(await queue.getByIdForTenant("tenant-a", ids[3]!)).toBeNull();
    const listAfterTtl = await queue.listForTenant({
      tenantId: "tenant-a",
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(listAfterTtl.totalItems).toBe(0);
  });

  it("masks unexpected internal errors while preserving typed DomainError codes and reading env config", async () => {
    const mockConfig = {
      get: (key: string) => {
        if (key === "MAX_CONCURRENT_JOBS_PER_TENANT") return "3";
        if (key === "MAX_CONCURRENT_JOBS_GLOBAL") return "9";
        if (key === "MAX_QUEUED_JOBS_PER_TENANT") return "15";
        return undefined;
      },
    } as unknown as ConfigService;

    const queue = trackQueue(new FairTenantJobQueueService(mockConfig));
    expect(queue.getStats()).toMatchObject({
      maxConcurrentPerTenant: 3,
      maxConcurrentGlobal: 9,
      maxQueuedPerTenant: 15,
    });

    const domainFail = await queue.enqueue({
      id: "01930000-0000-7000-8000-900000000001",
      tenantId: "tenant-a",
      jobType: "IMPORT_COMMIT",
      payload: { importBatchId: "batch-1" },
      requestedById: "user-a",
      handler: async () => {
        throw new ValidationDomainError("Batch has invalid rows.", "IMPORT_BATCH_HAS_ERRORS");
      },
    });

    const rawFail = await queue.enqueue({
      id: "01930000-0000-7000-8000-900000000002",
      tenantId: "tenant-a",
      jobType: "REPORT_EXPORT",
      payload: { reportType: "sales-summary" },
      requestedById: "user-a",
      handler: async () => {
        throw new Error('SELECT * FROM "business"."invoices" failed: password=secret');
      },
    });

    await waitForCondition(
      () => queue.getStats().activeGlobal === 0 && queue.getStats().queuedGlobal === 0,
    );

    const domainRecord = await queue.getByIdForTenant("tenant-a", domainFail.id);
    expect(domainRecord).toMatchObject({
      status: "FAILED",
      errorCode: "IMPORT_BATCH_HAS_ERRORS",
      errorMessage: "Batch has invalid rows.",
    });

    const rawRecord = await queue.getByIdForTenant("tenant-a", rawFail.id);
    expect(rawRecord).toMatchObject({
      status: "FAILED",
      errorCode: "JOB_EXECUTION_FAILED",
      errorMessage: "Background job execution failed.",
    });
    expect(rawRecord?.errorMessage).not.toContain("SELECT");
    expect(rawRecord?.errorMessage).not.toContain("secret");
  });
});
