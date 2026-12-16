import { describe, expect, it, vi } from "vitest";
import {
  AlertEvaluatorService,
  WebhookAlertProvider,
  type AlertNotificationProvider,
  type OperationalAlert,
} from "./alert-evaluator.service.js";
import { MetricsRegistryService } from "./metrics-registry.service.js";
import { OperationalJobMonitor } from "./operational-job-monitor.js";

describe("AlertEvaluatorService", () => {
  it("returns zero alerts when all dependencies, latency, errors, pools, and jobs are healthy", () => {
    const metrics = new MetricsRegistryService();
    metrics.recordPlatformDbAvailability(true);
    metrics.recordBusinessDbAvailability("duwunstardev", true);
    metrics.recordRedisAvailability("not_configured");
    for (let i = 0; i < 30; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/products",
        statusCode: 200,
        durationMs: 25,
      });
    }

    const evaluator = new AlertEvaluatorService(undefined, undefined, []);
    const alerts = evaluator.evaluate({
      environment: "development",
      metrics: metrics.getSnapshot(),
      pools: [
        { key: "platform", totalCount: 2, idleCount: 1, waitingCount: 0, max: 15 },
        { key: "business:duwunstardev", totalCount: 4, idleCount: 3, waitingCount: 0, max: 20 },
      ],
    });

    expect(alerts).toEqual([]);
  });

  it("evaluates Platform DB, Business DB, pool saturation, DB errors, 5xx rate, latency, slow queries, Redis, and job failure rules", () => {
    const metrics = new MetricsRegistryService();
    const jobMonitor = new OperationalJobMonitor(metrics);

    metrics.recordPlatformDbAvailability(false);
    metrics.recordBusinessDbAvailability("duwunstardev", false);
    metrics.recordRedisAvailability("down");

    for (let i = 0; i < 20; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/invoices",
        statusCode: i < 4 ? 500 : 200, // 20% 5xx rate -> CRITICAL
        durationMs: 1800, // p95 = 1800ms -> HIGH
      });
    }
    for (let i = 0; i < 26; i += 1) {
      metrics.recordSlowQuery();
    }
    for (let i = 0; i < 10; i += 1) {
      metrics.recordDbConnectionError();
    }

    jobMonitor.recordFailed({
      jobType: "backup",
      runId: "bkp_fail_1",
      environment: "development",
      dbKey: "duwunstardev",
      durationMs: 500,
      errorCode: "BACKUP_S3_UPLOAD_FAILED",
      errorMessage: "S3 timeout",
    });
    jobMonitor.recordFailed({
      jobType: "migration",
      runId: "mig_fail_1",
      environment: "development",
      dbKey: "duwunstardev",
      durationMs: 300,
      errorCode: "MIGRATION_LOCK_CONTENTION",
      errorMessage: "Lock held",
    });

    const evaluator = new AlertEvaluatorService(undefined, undefined, []);
    const alerts = evaluator.evaluate({
      environment: "uat",
      metrics: metrics.getSnapshot(),
      pools: [
        { key: "business:duwunstardev", totalCount: 20, idleCount: 0, waitingCount: 6, max: 20 },
      ],
      jobs: jobMonitor.getSnapshot(),
      now: new Date("2026-12-16T12:00:00.000Z"),
    });

    const ruleMap = new Map(alerts.map((a) => [a.ruleCode, a]));
    expect(ruleMap.get("PLATFORM_DB_UNAVAILABLE")?.severity).toBe("CRITICAL");
    expect(ruleMap.get("BUSINESS_DB_UNAVAILABLE")).toMatchObject({
      severity: "CRITICAL",
      affectedTarget: "business:duwunstardev",
      environment: "uat",
    });
    expect(ruleMap.get("DB_POOL_SATURATION")?.severity).toBe("CRITICAL");
    expect(ruleMap.get("DB_CONNECTION_ERRORS")?.severity).toBe("CRITICAL");
    expect(ruleMap.get("HIGH_HTTP_5XX_RATE")?.severity).toBe("CRITICAL");
    expect(ruleMap.get("HIGH_API_LATENCY")?.severity).toBe("HIGH");
    expect(ruleMap.get("SLOW_DB_QUERIES_SPIKE")?.severity).toBe("WARNING");
    expect(ruleMap.get("REDIS_UNAVAILABLE")?.severity).toBe("WARNING");
    expect(ruleMap.get("BACKUP_JOB_FAILED")?.severity).toBe("CRITICAL");
    expect(ruleMap.get("MIGRATION_JOB_FAILED")?.severity).toBe("HIGH");

    for (const alert of alerts) {
      expect(alert.whatFailed.length).toBeGreaterThan(5);
      expect(alert.suggestedFirstResponse.length).toBeGreaterThan(5);
      expect(alert.runbookSection).toContain("Runbook");
      expect(alert.detectedAtUtc).toBe("2026-12-16T12:00:00.000Z");
    }
  });

  it("enforces cooldown deduplication and isolates failing notification providers without throwing", async () => {
    const delivered: OperationalAlert[] = [];
    const okProvider: AlertNotificationProvider = {
      name: "mock-ok",
      notify: async (alert) => {
        delivered.push(alert);
      },
    };
    const failingProvider: AlertNotificationProvider = {
      name: "mock-broken",
      notify: async () => {
        throw new Error("Webhook endpoint unreachable postgresql://user:secret@host/db");
      },
    };

    const evaluator = new AlertEvaluatorService(undefined, { cooldownMs: 60_000 }, [
      failingProvider,
      okProvider,
    ]);
    const metrics = new MetricsRegistryService();
    metrics.recordPlatformDbAvailability(false);
    const alerts = evaluator.evaluate({
      environment: "test",
      metrics: metrics.getSnapshot(),
      pools: [],
    });

    const first = await evaluator.dispatchAlerts(alerts, 1_000);
    expect(first).toEqual({ dispatchedCount: 1, suppressedCount: 0, failedProviders: 1 });
    expect(delivered).toHaveLength(1);

    // Within cooldown -> suppressed
    const second = await evaluator.dispatchAlerts(alerts, 30_000);
    expect(second).toEqual({ dispatchedCount: 0, suppressedCount: 1, failedProviders: 0 });
    expect(delivered).toHaveLength(1);

    // After cooldown -> dispatched again
    const third = await evaluator.dispatchAlerts(alerts, 65_000);
    expect(third).toEqual({ dispatchedCount: 1, suppressedCount: 0, failedProviders: 1 });
    expect(delivered).toHaveLength(2);
  });

  it("posts structured JSON payloads via WebhookAlertProvider using injected mock fetch (zero real network calls)", async () => {
    const mockFetch = vi.fn(async () => new Response("ok", { status: 200 }));
    const provider = new WebhookAlertProvider(
      "https://alerts.example.invalid/webhook",
      1_000,
      mockFetch as unknown as typeof fetch,
    );

    const evaluator = new AlertEvaluatorService(undefined, undefined, [provider]);
    const metrics = new MetricsRegistryService();
    metrics.recordPlatformDbAvailability(false);
    const alerts = evaluator.evaluate({
      environment: "uat",
      metrics: metrics.getSnapshot(),
      pools: [],
    });

    const result = await evaluator.dispatchAlerts(alerts);
    expect(result.failedProviders).toBe(0);
    expect(mockFetch).toHaveBeenCalledOnce();
    const callArgs = mockFetch.mock.calls[0] as unknown as [string, RequestInit];
    expect(callArgs[0]).toBe("https://alerts.example.invalid/webhook");
    expect(callArgs[1].method).toBe("POST");
    const parsedBody = JSON.parse(String(callArgs[1].body)) as { alert: OperationalAlert };
    expect(parsedBody.alert.ruleCode).toBe("PLATFORM_DB_UNAVAILABLE");
  });
});
