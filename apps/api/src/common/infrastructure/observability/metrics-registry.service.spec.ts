import { describe, expect, it } from "vitest";
import { requestCorrelationStorage } from "../../application/request-context.store.js";
import {
  MAX_TRACKED_DB_KEYS,
  MAX_TRACKED_TENANTS,
  MetricsRegistryService,
  TOP_TENANTS_PROMETHEUS_LIMIT,
  TOP_TENANTS_SNAPSHOT_LIMIT,
} from "./metrics-registry.service.js";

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
    expect(snap.topTenants).toEqual([]);
  });

  it("tracks per-tenant noisy-neighbor telemetry via explicit tenantId and ALS fallback, sorted by heavy impact", () => {
    const metrics = new MetricsRegistryService();

    // Healthy high-volume tenant (50 fast requests, 0 errors/slow/rate-limits)
    for (let i = 0; i < 50; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/products",
        statusCode: 200,
        durationMs: 12,
        tenantId: "tenant-healthy",
      });
    }

    // Moderately noisy tenant (2 slow requests + 1 rate limit rejection)
    metrics.recordHttpRequest({
      method: "GET",
      path: "/api/v1/reports/sales-summary",
      statusCode: 200,
      durationMs: 400,
      tenantId: "tenant-moderate",
    });
    metrics.recordHttpRequest({
      method: "GET",
      path: "/api/v1/reports/sales-summary",
      statusCode: 200,
      durationMs: 300,
      tenantId: "tenant-moderate",
    });
    metrics.recordRateLimitRejection("tenant-moderate");

    // Heaviest noisy neighbor recorded via AsyncLocalStorage correlation fallback
    requestCorrelationStorage.run({ requestId: "req-noisy-1", tenantId: "tenant-noisy" }, () => {
      metrics.recordHttpRequest({
        method: "POST",
        path: "/api/v1/imports/excel/commit",
        statusCode: 504,
        durationMs: 900,
      });
      metrics.recordSlowQuery();
      metrics.recordSlowQuery();
      metrics.recordDbTimeoutOrConflict();
      metrics.recordRateLimitRejection();
    });

    const snap = metrics.getSnapshot();
    expect(snap.topTenants.map((t) => t.tenantId)).toEqual([
      "tenant-noisy",
      "tenant-moderate",
      "tenant-healthy",
    ]);

    expect(snap.topTenants[0]).toEqual({
      tenantId: "tenant-noisy",
      requests: 1,
      slowRequests: 1,
      slowQueries: 2,
      rateLimitRejections: 1,
      dbTimeoutsAndConflicts: 1,
      serverErrors: 1,
      avgDurationMs: 900,
    });
    expect(snap.topTenants[1]).toEqual({
      tenantId: "tenant-moderate",
      requests: 2,
      slowRequests: 2,
      slowQueries: 0,
      rateLimitRejections: 1,
      dbTimeoutsAndConflicts: 0,
      serverErrors: 0,
      avgDurationMs: 350,
    });
    expect(snap.topTenants[2]).toEqual({
      tenantId: "tenant-healthy",
      requests: 50,
      slowRequests: 0,
      slowQueries: 0,
      rateLimitRejections: 0,
      dbTimeoutsAndConflicts: 0,
      serverErrors: 0,
      avgDurationMs: 12,
    });
  });

  it("caps tracked tenants at MAX_TRACKED_TENANTS via bounded LRU eviction while preserving noisy neighbors and keeps Prometheus cardinality <= 10", () => {
    const metrics = new MetricsRegistryService();

    // Seed 25 noisy tenants with distinct impact levels (tenant-heavy-25 heaviest)
    for (let i = 1; i <= 25; i += 1) {
      const tenantId = `tenant-heavy-${String(i).padStart(2, "0")}`;
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/reports/dashboard",
        statusCode: 200,
        durationMs: 300 + i * 10,
        tenantId,
      });
      for (let q = 0; q < i; q += 1) {
        metrics.recordSlowQuery(tenantId);
      }
    }

    // Flood with MAX_TRACKED_TENANTS + 120 quiet single-request tenants
    for (let i = 0; i < MAX_TRACKED_TENANTS + 120; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/products",
        statusCode: 200,
        durationMs: 15,
        tenantId: `tenant-quiet-${i}`,
      });
    }

    // Tracked map must stay strictly bounded at MAX_TRACKED_TENANTS
    expect(metrics.getTrackedTenantCount()).toBe(MAX_TRACKED_TENANTS);

    // Snapshot returns at most TOP_TENANTS_SNAPSHOT_LIMIT (20) sorted heaviest-first
    const snap = metrics.getSnapshot();
    expect(snap.topTenants).toHaveLength(TOP_TENANTS_SNAPSHOT_LIMIT);
    expect(snap.topTenants[0]?.tenantId).toBe("tenant-heavy-25");
    expect(snap.topTenants[19]?.tenantId).toBe("tenant-heavy-06");

    // Prometheus output stays strictly cardinality-safe: <= 10 distinct tenant_id labels,
    // no quiet tenants leaked, and exact tracked tenant count gauge emitted.
    const prom = metrics.formatPrometheus();
    expect(prom).toContain(`retail_erp_tracked_tenants ${MAX_TRACKED_TENANTS}`);

    const tenantLabelMatches = [...prom.matchAll(/tenant_id="([^"]+)"/g)].map((m) => m[1]);
    const uniquePromTenants = new Set(tenantLabelMatches);
    expect(uniquePromTenants.size).toBe(TOP_TENANTS_PROMETHEUS_LIMIT);
    expect(uniquePromTenants.has("tenant-heavy-25")).toBe(true);
    expect(uniquePromTenants.has("tenant-heavy-16")).toBe(true);
    expect(uniquePromTenants.has("tenant-heavy-15")).toBe(false);
    expect(prom).not.toContain("tenant-quiet-");
  });

  it("omits top-tenant Prometheus label series when only quiet healthy tenants exist", () => {
    const metrics = new MetricsRegistryService();
    for (let i = 0; i < 30; i += 1) {
      metrics.recordHttpRequest({
        method: "GET",
        path: "/api/v1/branches",
        statusCode: 200,
        durationMs: 20,
        tenantId: `tenant-ok-${i}`,
      });
    }

    const snap = metrics.getSnapshot();
    expect(snap.topTenants).toHaveLength(TOP_TENANTS_SNAPSHOT_LIMIT);

    const prom = metrics.formatPrometheus();
    expect(prom).toContain("retail_erp_tracked_tenants 30");
    expect(prom).not.toContain("retail_erp_top_tenant_noisy_events");
    expect(prom).not.toContain("tenant_id=");
  });

  it("tracks DB availability, query duration, connection/tx errors, pool utilization, and caps business db_key cardinality", () => {
    const metrics = new MetricsRegistryService();
    metrics.recordPlatformDbAvailability(true);
    metrics.recordRedisAvailability("up");
    metrics.recordDbQueryDuration(12);
    metrics.recordDbQueryDuration(48);
    metrics.recordDbConnectionError();
    metrics.recordDbPoolAcquisitionTimeout();
    metrics.recordDbTransactionFailure();

    // Register more than MAX_TRACKED_DB_KEYS keys + an invalid raw key -> strictly bounded
    for (let i = 0; i < MAX_TRACKED_DB_KEYS + 10; i += 1) {
      metrics.recordBusinessDbAvailability(`shop_pool_${i}`, i % 2 === 0);
    }
    metrics.recordBusinessDbAvailability("INVALID KEY WITH SPACES!", false);

    const snap = metrics.getSnapshot();
    expect(snap.dbQueryDuration.count).toBe(2);
    expect(snap.dbConnectionErrors).toBe(1);
    expect(snap.dbPoolAcquisitionTimeouts).toBe(1);
    expect(snap.dbTransactionFailures).toBe(1);
    expect(snap.dependencies.platformDb).toBe("up");
    expect(snap.dependencies.redis).toBe("up");
    expect(Object.keys(snap.dependencies.businessDbByKey).length).toBeLessThanOrEqual(
      MAX_TRACKED_DB_KEYS + 1,
    );
    expect(snap.dependencies.businessDbByKey["other"]).toBe("down");

    const prom = metrics.formatPrometheus([
      { key: "business:duwunstardev", totalCount: 10, idleCount: 2, waitingCount: 1, max: 20 },
    ]);
    expect(prom).toContain('retail_erp_dependency_up{dependency="platform_db"} 1');
    expect(prom).toContain('retail_erp_dependency_up{dependency="redis"} 1');
    expect(prom).toContain(
      'retail_erp_db_pool_connections{pool="business:duwunstardev",state="active"} 8',
    );
    expect(prom).toContain(
      'retail_erp_db_pool_utilization_ratio{pool="business:duwunstardev"} 0.4',
    );
    expect(prom).toContain("retail_erp_db_connection_errors_total 1");
    expect(prom).toContain("retail_erp_db_pool_acquisition_timeouts_total 1");
    expect(prom).toContain("retail_erp_db_transaction_failures_total 1");
  });
});
