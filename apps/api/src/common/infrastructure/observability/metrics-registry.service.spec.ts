import { describe, expect, it } from "vitest";
import { MetricsRegistryService } from "./metrics-registry.service.js";

describe("MetricsRegistryService", () => {
  it("tracks rolling Float64Array latency windows without Array.shift() and computes accurate quantiles", () => {
    const metrics = new MetricsRegistryService();

    // Push 2,500 non-checkout requests (wraps 2,000-slot circular buffer; last 2,000 have duration 10ms)
    for (let i = 0; i < 500; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/products",
        statusCode: 200,
        durationMs: 300, // slow
      });
    }
    for (let i = 0; i < 2000; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/categories",
        statusCode: i % 10 === 0 ? 404 : 200,
        durationMs: 10,
      });
    }

    const snapBeforeCheckout = metrics.getSnapshot();
    expect(snapBeforeCheckout.totalRequests).toBe(2500);
    expect(snapBeforeCheckout.slowRequests).toBe(500);
    // All 500 300ms entries were overwritten by the 2,000 10ms entries in the circular window!
    expect(snapBeforeCheckout.overall.maxMs).toBe(10);
    expect(snapBeforeCheckout.overallP95Ms).toBe(10);

    // Push 1,200 POS checkouts (wraps 1,000-slot posCheckout buffer)
    for (let i = 1; i <= 1200; i += 1) {
      metrics.recordHttpRequest({
        method: "POST",
        path: "/api/v1/sales/checkout",
        statusCode: i === 1200 ? 500 : 201,
        durationMs: i <= 200 ? 999 : i - 200, // last 1,000 values are 1..1000
      });
    }

    metrics.recordSlowQuery();
    metrics.recordSlowQuery();
    metrics.recordDbTimeoutOrConflict();
    metrics.recordTenantRoutingFailure();
    metrics.recordRateLimitRejection();
    metrics.recordRedisFallback();
    metrics.recordAuthFailure();
    metrics.recordAccountLockout();
    metrics.recordRefreshTokenReuse();

    const snap = metrics.getSnapshot();
    expect(snap.totalRequests).toBe(3700);
    expect(snap.posCheckoutCount).toBe(1200);
    expect(snap.posCheckout.p50Ms).toBe(500);
    expect(snap.posCheckout.p95Ms).toBe(950);
    expect(snap.posCheckout.p99Ms).toBe(990);
    expect(snap.posCheckout.maxMs).toBe(1000);
    expect(snap.serverErrors).toBe(1);
    expect(snap.statusClasses.status5xx).toBe(1);
    expect(snap.statusClasses.status4xx).toBe(200);
    expect(snap.slowQueriesOver100Ms).toBe(2);
    expect(snap.dbTimeoutsAndConflicts).toBe(1);
    expect(snap.tenantRoutingFailures).toBe(1);
    expect(snap.rateLimitRejections).toBe(1);
    expect(snap.redisRateLimitFallbacks).toBe(1);
    expect(snap.authFailures).toBe(1);
    expect(snap.accountLockouts).toBe(1);
    expect(snap.refreshTokenReuses).toBe(1);

    const prom = metrics.formatPrometheus([
      {
        key: "business:DUWUNSTAR",
        totalCount: 6,
        idleCount: 4,
        waitingCount: 0,
        max: 20,
      },
    ]);
    expect(prom).toContain('retail_erp_http_requests_total{status_class="5xx"} 1');
    expect(prom).toContain(
      'retail_erp_http_request_duration_ms{scope="pos_checkout",quantile="0.95"} 950',
    );
    expect(prom).toContain("retail_erp_slow_db_queries_total 2");
    expect(prom).toContain("retail_erp_refresh_token_reuses_total 1");
    expect(prom).toContain(
      'retail_erp_db_pool_connections{pool="business:DUWUNSTAR",state="total"} 6',
    );
  });
});
