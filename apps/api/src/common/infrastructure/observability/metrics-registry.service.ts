import { Injectable } from "@nestjs/common";

export interface LatencyWindowStats {
  readonly count: number;
  readonly p50Ms: number;
  readonly p95Ms: number;
  readonly p99Ms: number;
  readonly maxMs: number;
  readonly avgMs: number;
}

export interface HttpStatusClassCounters {
  readonly status2xx: number;
  readonly status4xx: number;
  readonly status5xx: number;
}

export interface PoolConnectionMetrics {
  readonly key: string;
  readonly totalCount: number;
  readonly idleCount: number;
  readonly waitingCount: number;
  readonly max: number;
}

export interface LatencyMetricsSnapshot {
  readonly uptimeSeconds: number;
  readonly memoryRssMb: number;
  readonly totalRequests: number;
  readonly serverErrors: number;
  readonly slowRequests: number;
  readonly overallP50Ms: number;
  readonly overallP95Ms: number;
  readonly overallP99Ms: number;
  readonly posCheckoutCount: number;
  readonly posCheckoutP95Ms: number;
  readonly posCheckoutAvgMs: number;
  readonly overall: LatencyWindowStats;
  readonly posCheckout: LatencyWindowStats;
  readonly statusClasses: HttpStatusClassCounters;
  readonly slowQueriesOver100Ms: number;
  readonly dbTimeoutsAndConflicts: number;
  readonly tenantRoutingFailures: number;
  readonly rateLimitRejections: number;
  readonly redisRateLimitFallbacks: number;
  readonly authFailures: number;
  readonly accountLockouts: number;
  readonly refreshTokenReuses: number;
}

/**
 * Fixed-capacity O(1) circular ring buffer backed by `Float64Array`.
 * Eliminates `Array.shift()` O(N) memory shifts on hot request paths.
 */
class CircularLatencyBuffer {
  private readonly buffer: Float64Array;
  private writeIndex = 0;
  private filledCount = 0;
  private lifetimeCount = 0;

  constructor(private readonly capacity: number) {
    this.buffer = new Float64Array(capacity);
  }

  push(valueMs: number): void {
    const sanitized = Number.isFinite(valueMs) && valueMs >= 0 ? valueMs : 0;
    this.buffer[this.writeIndex] = sanitized;
    this.writeIndex = (this.writeIndex + 1) % this.capacity;
    if (this.filledCount < this.capacity) {
      this.filledCount += 1;
    }
    this.lifetimeCount += 1;
  }

  getStats(): LatencyWindowStats {
    const n = this.filledCount;
    if (n === 0) {
      return {
        count: this.lifetimeCount,
        p50Ms: 0,
        p95Ms: 0,
        p99Ms: 0,
        maxMs: 0,
        avgMs: 0,
      };
    }

    const sorted = new Float64Array(n);
    let sum = 0;
    for (let i = 0; i < n; i += 1) {
      const val = this.buffer[i] ?? 0;
      sorted[i] = val;
      sum += val;
    }
    sorted.sort();

    const pickPercentile = (pct: number): number => {
      const rank = Math.ceil((pct / 100) * n) - 1;
      const idx = Math.max(0, Math.min(n - 1, rank));
      return Number((sorted[idx] ?? 0).toFixed(2));
    };

    return {
      count: this.lifetimeCount,
      p50Ms: pickPercentile(50),
      p95Ms: pickPercentile(95),
      p99Ms: pickPercentile(99),
      maxMs: Number((sorted[n - 1] ?? 0).toFixed(2)),
      avgMs: Number((sum / n).toFixed(2)),
    };
  }
}

function escapePrometheusLabel(value: string): string {
  return value.replace(/\\/g, "\\\\").replace(/"/g, '\\"').replace(/\n/g, "\\n");
}

@Injectable()
export class MetricsRegistryService {
  private readonly startedAtMs = Date.now();
  private readonly overallBuffer = new CircularLatencyBuffer(2000);
  private readonly posCheckoutBuffer = new CircularLatencyBuffer(1000);

  private totalRequests = 0;
  private serverErrors = 0;
  private slowRequests = 0;
  private status2xx = 0;
  private status4xx = 0;
  private status5xx = 0;

  private slowQueriesOver100Ms = 0;
  private dbTimeoutsAndConflicts = 0;
  private tenantRoutingFailures = 0;
  private rateLimitRejections = 0;
  private redisRateLimitFallbacks = 0;
  private authFailures = 0;
  private accountLockouts = 0;
  private refreshTokenReuses = 0;

  recordHttpRequest(input: {
    readonly method: string;
    readonly path: string;
    readonly statusCode: number;
    readonly durationMs: number;
  }): void {
    this.totalRequests += 1;
    if (input.statusCode >= 200 && input.statusCode < 400) {
      this.status2xx += 1;
    } else if (input.statusCode >= 400 && input.statusCode < 500) {
      this.status4xx += 1;
    } else if (input.statusCode >= 500) {
      this.status5xx += 1;
      this.serverErrors += 1;
    }

    if (input.durationMs >= 250) {
      this.slowRequests += 1;
    }

    this.overallBuffer.push(input.durationMs);

    if (input.method === "POST" && input.path.startsWith("/api/v1/sales/checkout")) {
      this.posCheckoutBuffer.push(input.durationMs);
    }
  }

  recordSlowQuery(): void {
    this.slowQueriesOver100Ms += 1;
  }

  recordDbTimeoutOrConflict(): void {
    this.dbTimeoutsAndConflicts += 1;
  }

  recordTenantRoutingFailure(): void {
    this.tenantRoutingFailures += 1;
  }

  recordRateLimitRejection(): void {
    this.rateLimitRejections += 1;
  }

  recordRedisFallback(): void {
    this.redisRateLimitFallbacks += 1;
  }

  recordAuthFailure(): void {
    this.authFailures += 1;
  }

  recordAccountLockout(): void {
    this.accountLockouts += 1;
  }

  recordRefreshTokenReuse(): void {
    this.refreshTokenReuses += 1;
  }

  getSnapshot(): LatencyMetricsSnapshot {
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    const overall = this.overallBuffer.getStats();
    const posCheckout = this.posCheckoutBuffer.getStats();

    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
      memoryRssMb: rssMb,
      totalRequests: this.totalRequests,
      serverErrors: this.serverErrors,
      slowRequests: this.slowRequests,
      overallP50Ms: overall.p50Ms,
      overallP95Ms: overall.p95Ms,
      overallP99Ms: overall.p99Ms,
      posCheckoutCount: posCheckout.count,
      posCheckoutP95Ms: posCheckout.p95Ms,
      posCheckoutAvgMs: posCheckout.avgMs,
      overall,
      posCheckout,
      statusClasses: {
        status2xx: this.status2xx,
        status4xx: this.status4xx,
        status5xx: this.status5xx,
      },
      slowQueriesOver100Ms: this.slowQueriesOver100Ms,
      dbTimeoutsAndConflicts: this.dbTimeoutsAndConflicts,
      tenantRoutingFailures: this.tenantRoutingFailures,
      rateLimitRejections: this.rateLimitRejections,
      redisRateLimitFallbacks: this.redisRateLimitFallbacks,
      authFailures: this.authFailures,
      accountLockouts: this.accountLockouts,
      refreshTokenReuses: this.refreshTokenReuses,
    };
  }

  formatPrometheus(pools: readonly PoolConnectionMetrics[] = []): string {
    const snap = this.getSnapshot();
    const rssBytes = Math.round(snap.memoryRssMb * 1024 * 1024);
    const lines: string[] = [
      "# HELP retail_erp_uptime_seconds Process uptime in seconds.",
      "# TYPE retail_erp_uptime_seconds gauge",
      `retail_erp_uptime_seconds ${snap.uptimeSeconds}`,
      "# HELP retail_erp_memory_rss_bytes Resident set size in bytes.",
      "# TYPE retail_erp_memory_rss_bytes gauge",
      `retail_erp_memory_rss_bytes ${rssBytes}`,
      "# HELP retail_erp_http_requests_total Total HTTP requests by status class.",
      "# TYPE retail_erp_http_requests_total counter",
      `retail_erp_http_requests_total{status_class="2xx"} ${snap.statusClasses.status2xx}`,
      `retail_erp_http_requests_total{status_class="4xx"} ${snap.statusClasses.status4xx}`,
      `retail_erp_http_requests_total{status_class="5xx"} ${snap.statusClasses.status5xx}`,
      "# HELP retail_erp_slow_http_requests_total HTTP requests taking >= 250ms.",
      "# TYPE retail_erp_slow_http_requests_total counter",
      `retail_erp_slow_http_requests_total ${snap.slowRequests}`,
      "# HELP retail_erp_http_request_duration_ms Rolling window request latency quantiles in ms.",
      "# TYPE retail_erp_http_request_duration_ms gauge",
      `retail_erp_http_request_duration_ms{scope="overall",quantile="0.5"} ${snap.overall.p50Ms}`,
      `retail_erp_http_request_duration_ms{scope="overall",quantile="0.95"} ${snap.overall.p95Ms}`,
      `retail_erp_http_request_duration_ms{scope="overall",quantile="0.99"} ${snap.overall.p99Ms}`,
      `retail_erp_http_request_duration_ms{scope="pos_checkout",quantile="0.5"} ${snap.posCheckout.p50Ms}`,
      `retail_erp_http_request_duration_ms{scope="pos_checkout",quantile="0.95"} ${snap.posCheckout.p95Ms}`,
      `retail_erp_http_request_duration_ms{scope="pos_checkout",quantile="0.99"} ${snap.posCheckout.p99Ms}`,
      "# HELP retail_erp_http_request_duration_max_ms Rolling window maximum latency in ms.",
      "# TYPE retail_erp_http_request_duration_max_ms gauge",
      `retail_erp_http_request_duration_max_ms{scope="overall"} ${snap.overall.maxMs}`,
      `retail_erp_http_request_duration_max_ms{scope="pos_checkout"} ${snap.posCheckout.maxMs}`,
      "# HELP retail_erp_pos_checkouts_total Total POS checkout HTTP requests observed.",
      "# TYPE retail_erp_pos_checkouts_total counter",
      `retail_erp_pos_checkouts_total ${snap.posCheckoutCount}`,
      "# HELP retail_erp_slow_db_queries_total Database queries taking >= 100ms.",
      "# TYPE retail_erp_slow_db_queries_total counter",
      `retail_erp_slow_db_queries_total ${snap.slowQueriesOver100Ms}`,
      "# HELP retail_erp_db_timeouts_conflicts_total Database statement timeouts, lock timeouts, and serialization conflicts.",
      "# TYPE retail_erp_db_timeouts_conflicts_total counter",
      `retail_erp_db_timeouts_conflicts_total ${snap.dbTimeoutsAndConflicts}`,
      "# HELP retail_erp_tenant_routing_failures_total Tenant DB routing or suspension rejections.",
      "# TYPE retail_erp_tenant_routing_failures_total counter",
      `retail_erp_tenant_routing_failures_total ${snap.tenantRoutingFailures}`,
      "# HELP retail_erp_rate_limit_rejections_total HTTP 429 rate-limit rejections.",
      "# TYPE retail_erp_rate_limit_rejections_total counter",
      `retail_erp_rate_limit_rejections_total ${snap.rateLimitRejections}`,
      "# HELP retail_erp_redis_fallbacks_total Redis command failures falling back to local memory.",
      "# TYPE retail_erp_redis_fallbacks_total counter",
      `retail_erp_redis_fallbacks_total ${snap.redisRateLimitFallbacks}`,
      "# HELP retail_erp_auth_failures_total HTTP 401 authentication failures.",
      "# TYPE retail_erp_auth_failures_total counter",
      `retail_erp_auth_failures_total ${snap.authFailures}`,
      "# HELP retail_erp_account_lockouts_total HTTP 423 account/PIN lockouts.",
      "# TYPE retail_erp_account_lockouts_total counter",
      `retail_erp_account_lockouts_total ${snap.accountLockouts}`,
      "# HELP retail_erp_refresh_token_reuses_total Detected refresh token reuse events.",
      "# TYPE retail_erp_refresh_token_reuses_total counter",
      `retail_erp_refresh_token_reuses_total ${snap.refreshTokenReuses}`,
    ];

    if (pools.length > 0) {
      lines.push(
        "# HELP retail_erp_db_pool_connections PostgreSQL connection pool counts by pool key and state.",
        "# TYPE retail_erp_db_pool_connections gauge",
      );
      for (const pool of pools) {
        const key = escapePrometheusLabel(pool.key);
        lines.push(
          `retail_erp_db_pool_connections{pool="${key}",state="total"} ${pool.totalCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="idle"} ${pool.idleCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="waiting"} ${pool.waitingCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="max"} ${pool.max}`,
        );
      }
    }

    return `${lines.join("\n")}\n`;
  }
}
