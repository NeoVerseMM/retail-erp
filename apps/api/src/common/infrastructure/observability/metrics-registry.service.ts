import { Injectable } from "@nestjs/common";
import { requestCorrelationStorage } from "../../application/request-context.store.js";

export const MAX_TRACKED_TENANTS = 500;
export const MAX_TRACKED_DB_KEYS = 32;
export const TOP_TENANTS_SNAPSHOT_LIMIT = 20;
export const TOP_TENANTS_PROMETHEUS_LIMIT = 10;

const SLOW_REQUEST_THRESHOLD_MS = 250;
const TENANT_IDLE_EVICTION_MS = 60 * 60_000;
const SAFE_CONTROLLED_DB_KEY_REGEX = /^[a-z][a-z0-9_]{1,63}$/;

export type DependencyAvailabilityState = "up" | "down" | "unknown";
export type RedisAvailabilityState = "up" | "down" | "not_configured";
export type OperationalJobMetricType = "backup" | "restore" | "migration";
export type OperationalJobMetricPhase = "started" | "succeeded" | "failed";

export interface DependencyHealthMetricsSnapshot {
  readonly platformDb: DependencyAvailabilityState;
  readonly businessDbByKey: Readonly<Record<string, "up" | "down">>;
  readonly redis: RedisAvailabilityState;
}

export interface OperationalJobMetricSummary {
  readonly totalStarted: number;
  readonly totalSucceeded: number;
  readonly totalFailed: number;
  readonly consecutiveFailures: number;
  readonly lastStatus: OperationalJobMetricPhase | "never_run";
  readonly lastDbKey: string | null;
  readonly lastSuccessTimestampSeconds: number | null;
  readonly lastDurationMs: number | null;
  readonly lastFailureClassification: string;
}

export interface TenantTelemetrySummary {
  readonly tenantId: string;
  readonly requests: number;
  readonly slowRequests: number;
  readonly slowQueries: number;
  readonly rateLimitRejections: number;
  readonly dbTimeoutsAndConflicts: number;
  readonly serverErrors: number;
  readonly avgDurationMs: number;
}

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
  readonly http5xxRatePercent: number;
  readonly slowRequests: number;
  readonly overallP50Ms: number;
  readonly overallP95Ms: number;
  readonly overallP99Ms: number;
  readonly posCheckoutCount: number;
  readonly posCheckoutP95Ms: number;
  readonly posCheckoutAvgMs: number;
  readonly overall: LatencyWindowStats;
  readonly posCheckout: LatencyWindowStats;
  readonly dbQueryDuration: LatencyWindowStats;
  readonly statusClasses: HttpStatusClassCounters;
  readonly slowQueriesOver100Ms: number;
  readonly dbTimeoutsAndConflicts: number;
  readonly dbConnectionErrors: number;
  readonly dbPoolAcquisitionTimeouts: number;
  readonly dbTransactionFailures: number;
  readonly tenantRoutingFailures: number;
  readonly rateLimitRejections: number;
  readonly redisRateLimitFallbacks: number;
  readonly authFailures: number;
  readonly accountLockouts: number;
  readonly refreshTokenReuses: number;
  readonly dependencies: DependencyHealthMetricsSnapshot;
  readonly operationalJobs: Readonly<Record<OperationalJobMetricType, OperationalJobMetricSummary>>;
  readonly topTenants: readonly TenantTelemetrySummary[];
}

interface MutableTenantMetrics {
  requests: number;
  totalDurationMs: number;
  slowRequests: number;
  slowQueries: number;
  rateLimitRejections: number;
  dbTimeoutsAndConflicts: number;
  serverErrors: number;
  lastSeenAt: number;
}

function computeTenantImpactScore(entry: {
  readonly slowRequests: number;
  readonly slowQueries: number;
  readonly rateLimitRejections: number;
  readonly dbTimeoutsAndConflicts: number;
  readonly serverErrors: number;
}): number {
  return (
    entry.dbTimeoutsAndConflicts * 10 +
    entry.slowQueries * 6 +
    entry.serverErrors * 5 +
    entry.rateLimitRejections * 4 +
    entry.slowRequests * 3
  );
}

function computeTenantTotalNoisyEvents(entry: {
  readonly slowRequests: number;
  readonly slowQueries: number;
  readonly rateLimitRejections: number;
  readonly dbTimeoutsAndConflicts: number;
  readonly serverErrors: number;
}): number {
  return (
    entry.dbTimeoutsAndConflicts +
    entry.slowQueries +
    entry.serverErrors +
    entry.rateLimitRejections +
    entry.slowRequests
  );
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

interface MutableOperationalJobMetrics {
  totalStarted: number;
  totalSucceeded: number;
  totalFailed: number;
  consecutiveFailures: number;
  lastStatus: OperationalJobMetricPhase | "never_run";
  lastDbKey: string | null;
  lastSuccessTimestampSeconds: number | null;
  lastDurationMs: number | null;
  lastFailureClassification: string;
}

function createEmptyJobMetrics(): MutableOperationalJobMetrics {
  return {
    totalStarted: 0,
    totalSucceeded: 0,
    totalFailed: 0,
    consecutiveFailures: 0,
    lastStatus: "never_run",
    lastDbKey: null,
    lastSuccessTimestampSeconds: null,
    lastDurationMs: null,
    lastFailureClassification: "NONE",
  };
}

@Injectable()
export class MetricsRegistryService {
  private readonly startedAtMs = Date.now();
  private readonly overallBuffer = new CircularLatencyBuffer(2000);
  private readonly posCheckoutBuffer = new CircularLatencyBuffer(1000);
  private readonly dbQueryBuffer = new CircularLatencyBuffer(2000);
  private readonly tenantMetrics = new Map<string, MutableTenantMetrics>();
  private readonly businessDbAvailability = new Map<string, "up" | "down">();
  private readonly operationalJobs: Record<OperationalJobMetricType, MutableOperationalJobMetrics> =
    {
      backup: createEmptyJobMetrics(),
      restore: createEmptyJobMetrics(),
      migration: createEmptyJobMetrics(),
    };

  private totalRequests = 0;
  private serverErrors = 0;
  private slowRequests = 0;
  private status2xx = 0;
  private status4xx = 0;
  private status5xx = 0;

  private slowQueriesOver100Ms = 0;
  private dbTimeoutsAndConflicts = 0;
  private dbConnectionErrors = 0;
  private dbPoolAcquisitionTimeouts = 0;
  private dbTransactionFailures = 0;
  private tenantRoutingFailures = 0;
  private rateLimitRejections = 0;
  private redisRateLimitFallbacks = 0;
  private authFailures = 0;
  private accountLockouts = 0;
  private refreshTokenReuses = 0;

  private platformDbAvailability: DependencyAvailabilityState = "unknown";
  private redisAvailability: RedisAvailabilityState = "not_configured";

  recordHttpRequest(input: {
    readonly method: string;
    readonly path: string;
    readonly statusCode: number;
    readonly durationMs: number;
    readonly tenantId?: string;
  }): void {
    const sanitizedDuration =
      Number.isFinite(input.durationMs) && input.durationMs >= 0 ? input.durationMs : 0;
    const isSlow = sanitizedDuration >= SLOW_REQUEST_THRESHOLD_MS;
    const isServerError = input.statusCode >= 500;

    this.totalRequests += 1;
    if (input.statusCode >= 200 && input.statusCode < 400) {
      this.status2xx += 1;
    } else if (input.statusCode >= 400 && input.statusCode < 500) {
      this.status4xx += 1;
    } else if (isServerError) {
      this.status5xx += 1;
      this.serverErrors += 1;
    }

    if (isSlow) {
      this.slowRequests += 1;
    }

    this.overallBuffer.push(sanitizedDuration);

    if (input.method === "POST" && input.path.startsWith("/api/v1/sales/checkout")) {
      this.posCheckoutBuffer.push(sanitizedDuration);
    }

    const resolvedTenantId = this.normalizeTenantId(input.tenantId);
    if (resolvedTenantId) {
      const entry = this.getOrCreateTenantMetrics(resolvedTenantId);
      entry.requests += 1;
      entry.totalDurationMs += sanitizedDuration;
      if (isSlow) {
        entry.slowRequests += 1;
      }
      if (isServerError) {
        entry.serverErrors += 1;
      }
    }
  }

  recordSlowQuery(tenantId?: string): void {
    this.slowQueriesOver100Ms += 1;
    const resolvedTenantId = this.normalizeTenantId(tenantId);
    if (resolvedTenantId) {
      this.getOrCreateTenantMetrics(resolvedTenantId).slowQueries += 1;
    }
  }

  recordDbTimeoutOrConflict(tenantId?: string): void {
    this.dbTimeoutsAndConflicts += 1;
    const resolvedTenantId = this.normalizeTenantId(tenantId);
    if (resolvedTenantId) {
      this.getOrCreateTenantMetrics(resolvedTenantId).dbTimeoutsAndConflicts += 1;
    }
  }

  recordTenantRoutingFailure(): void {
    this.tenantRoutingFailures += 1;
  }

  recordRateLimitRejection(tenantId?: string): void {
    this.rateLimitRejections += 1;
    const resolvedTenantId = this.normalizeTenantId(tenantId);
    if (resolvedTenantId) {
      this.getOrCreateTenantMetrics(resolvedTenantId).rateLimitRejections += 1;
    }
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

  recordDbQueryDuration(durationMs: number): void {
    try {
      this.dbQueryBuffer.push(durationMs);
    } catch {
      // Never propagate telemetry errors to normal DB traffic.
    }
  }

  recordDbConnectionError(): void {
    this.dbConnectionErrors += 1;
  }

  recordDbPoolAcquisitionTimeout(): void {
    this.dbPoolAcquisitionTimeouts += 1;
  }

  recordDbTransactionFailure(): void {
    this.dbTransactionFailures += 1;
  }

  recordPlatformDbAvailability(available: boolean): void {
    this.platformDbAvailability = available ? "up" : "down";
  }

  recordBusinessDbAvailability(dbKey: string, available: boolean): void {
    const normalized = dbKey.trim().toLowerCase();
    const safeKey = SAFE_CONTROLLED_DB_KEY_REGEX.test(normalized) ? normalized : "other";
    if (
      !this.businessDbAvailability.has(safeKey) &&
      this.businessDbAvailability.size >= MAX_TRACKED_DB_KEYS
    ) {
      this.businessDbAvailability.set("other", available ? "up" : "down");
      return;
    }
    this.businessDbAvailability.set(safeKey, available ? "up" : "down");
  }

  recordRedisAvailability(state: RedisAvailabilityState): void {
    this.redisAvailability = state;
  }

  recordOperationalJobEvent(input: {
    readonly jobType: OperationalJobMetricType;
    readonly phase: OperationalJobMetricPhase;
    readonly dbKey?: string;
    readonly durationMs?: number;
    readonly timestampMs?: number;
    readonly failureClassification?: string;
  }): void {
    try {
      const target = this.operationalJobs[input.jobType];
      target.lastStatus = input.phase;
      if (input.dbKey !== undefined) {
        const normalized = input.dbKey.trim().toLowerCase();
        target.lastDbKey = SAFE_CONTROLLED_DB_KEY_REGEX.test(normalized) ? normalized : "all";
      }
      if (input.phase === "started") {
        target.totalStarted += 1;
      } else if (input.phase === "succeeded") {
        target.totalSucceeded += 1;
        target.consecutiveFailures = 0;
        target.lastDurationMs =
          input.durationMs !== undefined && Number.isFinite(input.durationMs)
            ? Math.max(0, Math.round(input.durationMs))
            : 0;
        target.lastSuccessTimestampSeconds = Math.floor((input.timestampMs ?? Date.now()) / 1000);
        target.lastFailureClassification = "NONE";
      } else {
        target.totalFailed += 1;
        target.consecutiveFailures += 1;
        target.lastDurationMs =
          input.durationMs !== undefined && Number.isFinite(input.durationMs)
            ? Math.max(0, Math.round(input.durationMs))
            : 0;
        target.lastFailureClassification = input.failureClassification ?? "UNKNOWN_ERROR";
      }
    } catch {
      // Never propagate telemetry errors to operational jobs.
    }
  }

  recordRefreshTokenReuse(): void {
    this.refreshTokenReuses += 1;
  }

  getTrackedTenantCount(): number {
    return this.tenantMetrics.size;
  }

  getTopTenants(limit = TOP_TENANTS_SNAPSHOT_LIMIT): readonly TenantTelemetrySummary[] {
    const safeLimit = Math.max(0, Math.floor(limit));
    if (safeLimit === 0 || this.tenantMetrics.size === 0) {
      return [];
    }

    const summaries: TenantTelemetrySummary[] = [];
    for (const [tenantId, entry] of this.tenantMetrics.entries()) {
      const avgDurationMs =
        entry.requests > 0 ? Number((entry.totalDurationMs / entry.requests).toFixed(2)) : 0;
      summaries.push({
        tenantId,
        requests: entry.requests,
        slowRequests: entry.slowRequests,
        slowQueries: entry.slowQueries,
        rateLimitRejections: entry.rateLimitRejections,
        dbTimeoutsAndConflicts: entry.dbTimeoutsAndConflicts,
        serverErrors: entry.serverErrors,
        avgDurationMs,
      });
    }

    summaries.sort((a, b) => {
      const impactDiff = computeTenantImpactScore(b) - computeTenantImpactScore(a);
      if (impactDiff !== 0) {
        return impactDiff;
      }
      const eventsDiff = computeTenantTotalNoisyEvents(b) - computeTenantTotalNoisyEvents(a);
      if (eventsDiff !== 0) {
        return eventsDiff;
      }
      const avgDiff = b.avgDurationMs - a.avgDurationMs;
      if (avgDiff !== 0) {
        return avgDiff;
      }
      const reqDiff = b.requests - a.requests;
      if (reqDiff !== 0) {
        return reqDiff;
      }
      return a.tenantId.localeCompare(b.tenantId);
    });

    return summaries.slice(0, safeLimit);
  }

  getSnapshot(): LatencyMetricsSnapshot {
    const rssMb = Number((process.memoryUsage().rss / (1024 * 1024)).toFixed(2));
    const overall = this.overallBuffer.getStats();
    const posCheckout = this.posCheckoutBuffer.getStats();
    const dbQueryDuration = this.dbQueryBuffer.getStats();
    const http5xxRatePercent =
      this.totalRequests > 0
        ? Number(((this.serverErrors / this.totalRequests) * 100).toFixed(2))
        : 0;

    const businessDbByKey: Record<string, "up" | "down"> = {};
    for (const [k, v] of this.businessDbAvailability.entries()) {
      businessDbByKey[k] = v;
    }

    return {
      uptimeSeconds: Math.floor((Date.now() - this.startedAtMs) / 1000),
      memoryRssMb: rssMb,
      totalRequests: this.totalRequests,
      serverErrors: this.serverErrors,
      http5xxRatePercent,
      slowRequests: this.slowRequests,
      overallP50Ms: overall.p50Ms,
      overallP95Ms: overall.p95Ms,
      overallP99Ms: overall.p99Ms,
      posCheckoutCount: posCheckout.count,
      posCheckoutP95Ms: posCheckout.p95Ms,
      posCheckoutAvgMs: posCheckout.avgMs,
      overall,
      posCheckout,
      dbQueryDuration,
      statusClasses: {
        status2xx: this.status2xx,
        status4xx: this.status4xx,
        status5xx: this.status5xx,
      },
      slowQueriesOver100Ms: this.slowQueriesOver100Ms,
      dbTimeoutsAndConflicts: this.dbTimeoutsAndConflicts,
      dbConnectionErrors: this.dbConnectionErrors,
      dbPoolAcquisitionTimeouts: this.dbPoolAcquisitionTimeouts,
      dbTransactionFailures: this.dbTransactionFailures,
      tenantRoutingFailures: this.tenantRoutingFailures,
      rateLimitRejections: this.rateLimitRejections,
      redisRateLimitFallbacks: this.redisRateLimitFallbacks,
      authFailures: this.authFailures,
      accountLockouts: this.accountLockouts,
      refreshTokenReuses: this.refreshTokenReuses,
      dependencies: {
        platformDb: this.platformDbAvailability,
        businessDbByKey,
        redis: this.redisAvailability,
      },
      operationalJobs: {
        backup: { ...this.operationalJobs.backup },
        restore: { ...this.operationalJobs.restore },
        migration: { ...this.operationalJobs.migration },
      },
      topTenants: this.getTopTenants(TOP_TENANTS_SNAPSHOT_LIMIT),
    };
  }

  private normalizeTenantId(tenantId?: string): string | undefined {
    const candidate = tenantId ?? requestCorrelationStorage.getStore()?.tenantId;
    if (typeof candidate !== "string") {
      return undefined;
    }
    const trimmed = candidate.trim();
    if (trimmed.length === 0 || trimmed.length > 128) {
      return undefined;
    }
    return trimmed;
  }

  private getOrCreateTenantMetrics(tenantId: string): MutableTenantMetrics {
    const now = Date.now();
    const existing = this.tenantMetrics.get(tenantId);
    if (existing) {
      existing.lastSeenAt = now;
      // Refresh LRU insertion order
      this.tenantMetrics.delete(tenantId);
      this.tenantMetrics.set(tenantId, existing);
      return existing;
    }

    this.evictTenantMetricsIfNeeded(now);

    const created: MutableTenantMetrics = {
      requests: 0,
      totalDurationMs: 0,
      slowRequests: 0,
      slowQueries: 0,
      rateLimitRejections: 0,
      dbTimeoutsAndConflicts: 0,
      serverErrors: 0,
      lastSeenAt: now,
    };
    this.tenantMetrics.set(tenantId, created);
    return created;
  }

  private evictTenantMetricsIfNeeded(now: number): void {
    if (this.tenantMetrics.size < MAX_TRACKED_TENANTS) {
      return;
    }

    for (const [key, entry] of this.tenantMetrics.entries()) {
      if (now - entry.lastSeenAt >= TENANT_IDLE_EVICTION_MS) {
        this.tenantMetrics.delete(key);
      }
    }
    if (this.tenantMetrics.size < MAX_TRACKED_TENANTS) {
      return;
    }

    let quietVictimKey: string | undefined;
    let lowestImpactVictimKey: string | undefined;
    let lowestImpactScore = Number.POSITIVE_INFINITY;

    for (const [key, entry] of this.tenantMetrics.entries()) {
      const score = computeTenantImpactScore(entry);
      if (score === 0) {
        quietVictimKey = key;
        break;
      }
      if (score < lowestImpactScore) {
        lowestImpactScore = score;
        lowestImpactVictimKey = key;
      }
    }

    const victimKey = quietVictimKey ?? lowestImpactVictimKey;
    if (victimKey !== undefined) {
      this.tenantMetrics.delete(victimKey);
    }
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
      "# HELP retail_erp_http_5xx_error_rate_ratio Ratio of HTTP 5xx responses to total HTTP requests (0..1).",
      "# TYPE retail_erp_http_5xx_error_rate_ratio gauge",
      `retail_erp_http_5xx_error_rate_ratio ${snap.totalRequests > 0 ? Number((snap.serverErrors / snap.totalRequests).toFixed(4)) : 0}`,
      "# HELP retail_erp_db_query_duration_ms Rolling window database query duration quantiles in ms.",
      "# TYPE retail_erp_db_query_duration_ms gauge",
      `retail_erp_db_query_duration_ms{quantile="0.5"} ${snap.dbQueryDuration.p50Ms}`,
      `retail_erp_db_query_duration_ms{quantile="0.95"} ${snap.dbQueryDuration.p95Ms}`,
      `retail_erp_db_query_duration_ms{quantile="0.99"} ${snap.dbQueryDuration.p99Ms}`,
      "# HELP retail_erp_db_connection_errors_total Database pool/client connection errors.",
      "# TYPE retail_erp_db_connection_errors_total counter",
      `retail_erp_db_connection_errors_total ${snap.dbConnectionErrors}`,
      "# HELP retail_erp_db_pool_acquisition_timeouts_total Database pool connection acquisition timeouts.",
      "# TYPE retail_erp_db_pool_acquisition_timeouts_total counter",
      `retail_erp_db_pool_acquisition_timeouts_total ${snap.dbPoolAcquisitionTimeouts}`,
      "# HELP retail_erp_db_transaction_failures_total Failed database interactive transactions.",
      "# TYPE retail_erp_db_transaction_failures_total counter",
      `retail_erp_db_transaction_failures_total ${snap.dbTransactionFailures}`,
      "# HELP retail_erp_operational_job_runs_total Operational database job runs by job type and status.",
      "# TYPE retail_erp_operational_job_runs_total counter",
      `retail_erp_operational_job_runs_total{job_type="backup",status="started"} ${snap.operationalJobs.backup.totalStarted}`,
      `retail_erp_operational_job_runs_total{job_type="backup",status="succeeded"} ${snap.operationalJobs.backup.totalSucceeded}`,
      `retail_erp_operational_job_runs_total{job_type="backup",status="failed"} ${snap.operationalJobs.backup.totalFailed}`,
      `retail_erp_operational_job_runs_total{job_type="restore",status="started"} ${snap.operationalJobs.restore.totalStarted}`,
      `retail_erp_operational_job_runs_total{job_type="restore",status="succeeded"} ${snap.operationalJobs.restore.totalSucceeded}`,
      `retail_erp_operational_job_runs_total{job_type="restore",status="failed"} ${snap.operationalJobs.restore.totalFailed}`,
      `retail_erp_operational_job_runs_total{job_type="migration",status="started"} ${snap.operationalJobs.migration.totalStarted}`,
      `retail_erp_operational_job_runs_total{job_type="migration",status="succeeded"} ${snap.operationalJobs.migration.totalSucceeded}`,
      `retail_erp_operational_job_runs_total{job_type="migration",status="failed"} ${snap.operationalJobs.migration.totalFailed}`,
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
      "# HELP retail_erp_tracked_tenants Active tenants currently tracked in bounded telemetry map.",
      "# TYPE retail_erp_tracked_tenants gauge",
      `retail_erp_tracked_tenants ${this.tenantMetrics.size}`,
    ];

    const topHeavyTenants = snap.topTenants
      .filter((tenant) => computeTenantImpactScore(tenant) > 0)
      .slice(0, TOP_TENANTS_PROMETHEUS_LIMIT);

    if (topHeavyTenants.length > 0) {
      lines.push(
        "# HELP retail_erp_top_tenant_noisy_events Noisy-neighbor event counts for up to top-10 heavy tenants.",
        "# TYPE retail_erp_top_tenant_noisy_events gauge",
      );
      for (const tenant of topHeavyTenants) {
        const escapedTenantId = escapePrometheusLabel(tenant.tenantId);
        lines.push(
          `retail_erp_top_tenant_noisy_events{tenant_id="${escapedTenantId}",metric="slow_requests"} ${tenant.slowRequests}`,
          `retail_erp_top_tenant_noisy_events{tenant_id="${escapedTenantId}",metric="slow_queries"} ${tenant.slowQueries}`,
          `retail_erp_top_tenant_noisy_events{tenant_id="${escapedTenantId}",metric="rate_limit_rejections"} ${tenant.rateLimitRejections}`,
          `retail_erp_top_tenant_noisy_events{tenant_id="${escapedTenantId}",metric="db_timeouts_conflicts"} ${tenant.dbTimeoutsAndConflicts}`,
          `retail_erp_top_tenant_noisy_events{tenant_id="${escapedTenantId}",metric="server_errors"} ${tenant.serverErrors}`,
        );
      }
      lines.push(
        "# HELP retail_erp_top_tenant_avg_duration_ms Average HTTP request duration in ms for up to top-10 heavy tenants.",
        "# TYPE retail_erp_top_tenant_avg_duration_ms gauge",
      );
      for (const tenant of topHeavyTenants) {
        const escapedTenantId = escapePrometheusLabel(tenant.tenantId);
        lines.push(
          `retail_erp_top_tenant_avg_duration_ms{tenant_id="${escapedTenantId}"} ${tenant.avgDurationMs}`,
        );
      }
    }

    const dependencyGaugeLines: string[] = [];
    if (snap.dependencies.platformDb !== "unknown") {
      dependencyGaugeLines.push(
        `retail_erp_dependency_up{dependency="platform_db"} ${snap.dependencies.platformDb === "up" ? 1 : 0}`,
      );
    }
    if (snap.dependencies.redis !== "not_configured") {
      dependencyGaugeLines.push(
        `retail_erp_dependency_up{dependency="redis"} ${snap.dependencies.redis === "up" ? 1 : 0}`,
      );
    }
    if (dependencyGaugeLines.length > 0) {
      lines.push(
        "# HELP retail_erp_dependency_up Dependency availability gauge (1=up, 0=down).",
        "# TYPE retail_erp_dependency_up gauge",
        ...dependencyGaugeLines,
      );
    }

    const businessEntries = Object.entries(snap.dependencies.businessDbByKey);
    if (businessEntries.length > 0) {
      lines.push(
        "# HELP retail_erp_business_db_up Business database availability by controlled db_key (1=up, 0=down).",
        "# TYPE retail_erp_business_db_up gauge",
      );
      for (const [dbKey, status] of businessEntries) {
        const escapedKey = escapePrometheusLabel(dbKey);
        lines.push(`retail_erp_business_db_up{db_key="${escapedKey}"} ${status === "up" ? 1 : 0}`);
      }
    }

    const jobSuccessTsLines: string[] = [];
    for (const jobType of ["backup", "restore", "migration"] as const) {
      const ts = snap.operationalJobs[jobType].lastSuccessTimestampSeconds;
      if (ts !== null) {
        jobSuccessTsLines.push(
          `retail_erp_operational_job_last_success_timestamp_seconds{job_type="${jobType}"} ${ts}`,
        );
      }
    }
    if (jobSuccessTsLines.length > 0) {
      lines.push(
        "# HELP retail_erp_operational_job_last_success_timestamp_seconds Unix timestamp of last successful operational DB job.",
        "# TYPE retail_erp_operational_job_last_success_timestamp_seconds gauge",
        ...jobSuccessTsLines,
      );
    }

    if (pools.length > 0) {
      lines.push(
        "# HELP retail_erp_db_pool_connections PostgreSQL connection pool counts by pool key and state.",
        "# TYPE retail_erp_db_pool_connections gauge",
      );
      for (const pool of pools) {
        const key = escapePrometheusLabel(pool.key);
        const active = Math.max(0, pool.totalCount - pool.idleCount);
        lines.push(
          `retail_erp_db_pool_connections{pool="${key}",state="total"} ${pool.totalCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="active"} ${active}`,
          `retail_erp_db_pool_connections{pool="${key}",state="idle"} ${pool.idleCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="waiting"} ${pool.waitingCount}`,
          `retail_erp_db_pool_connections{pool="${key}",state="max"} ${pool.max}`,
        );
      }
      lines.push(
        "# HELP retail_erp_db_pool_utilization_ratio Active connections divided by configured pool max (0..1).",
        "# TYPE retail_erp_db_pool_utilization_ratio gauge",
      );
      for (const pool of pools) {
        const key = escapePrometheusLabel(pool.key);
        const active = Math.max(0, pool.totalCount - pool.idleCount);
        const ratio = pool.max > 0 ? Number((active / pool.max).toFixed(4)) : 0;
        lines.push(`retail_erp_db_pool_utilization_ratio{pool="${key}"} ${ratio}`);
      }
    }

    return `${lines.join("\n")}\n`;
  }
}
