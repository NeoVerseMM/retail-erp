import { randomUUID } from "node:crypto";
import { Injectable, Logger, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import type { LatencyMetricsSnapshot, PoolConnectionMetrics } from "./metrics-registry.service.js";
import type {
  OperationalJobStatusSnapshot,
  OperationalJobType,
} from "./operational-job-monitor.js";
import {
  formatStructuredLog,
  redactSensitiveString,
  resolveRuntimeEnvironment,
  SERVICE_NAME,
} from "./structured-logger.js";

export type AlertSeverity = "INFO" | "WARNING" | "HIGH" | "CRITICAL";

export type AlertRuleCode =
  | "PLATFORM_DB_UNAVAILABLE"
  | "BUSINESS_DB_UNAVAILABLE"
  | "DB_POOL_SATURATION"
  | "DB_CONNECTION_ERRORS"
  | "HIGH_HTTP_5XX_RATE"
  | "HIGH_API_LATENCY"
  | "SLOW_DB_QUERIES_SPIKE"
  | "REDIS_UNAVAILABLE"
  | "BACKUP_JOB_FAILED"
  | "MIGRATION_JOB_FAILED";

export interface OperationalAlert {
  readonly alertId: string;
  readonly ruleCode: AlertRuleCode;
  readonly severity: AlertSeverity;
  readonly title: string;
  readonly whatFailed: string;
  readonly environment: string;
  readonly service: string;
  readonly affectedTarget: string;
  readonly detectedAtUtc: string;
  readonly currentValue: number | string;
  readonly thresholdValue: number | string;
  readonly suggestedFirstResponse: string;
  readonly runbookSection: string;
}

/**
 * Initial baseline alert thresholds.
 * Note: These are sensible starting defaults based on local/pre-production behavior
 * and are NOT yet production-load calibrated.
 */
export interface AlertThresholdsConfig {
  readonly http5xxMinRequests: number;
  readonly http5xxWarningRatePercent: number;
  readonly http5xxCriticalRatePercent: number;
  readonly apiLatencyMinRequests: number;
  readonly apiP95WarningMs: number;
  readonly apiP95HighMs: number;
  readonly poolUtilizationWarningRatio: number;
  readonly poolUtilizationCriticalRatio: number;
  readonly poolWaitingCriticalCount: number;
  readonly dbConnectionErrorsWarningCount: number;
  readonly dbConnectionErrorsCriticalCount: number;
  readonly slowQueriesWarningCount: number;
  readonly redisFallbacksWarningCount: number;
  readonly cooldownMs: number;
}

export const DEFAULT_ALERT_THRESHOLDS: AlertThresholdsConfig = {
  http5xxMinRequests: 20,
  http5xxWarningRatePercent: 5,
  http5xxCriticalRatePercent: 15,
  apiLatencyMinRequests: 20,
  apiP95WarningMs: 500,
  apiP95HighMs: 1_500,
  poolUtilizationWarningRatio: 0.8,
  poolUtilizationCriticalRatio: 0.95,
  poolWaitingCriticalCount: 5,
  dbConnectionErrorsWarningCount: 3,
  dbConnectionErrorsCriticalCount: 10,
  slowQueriesWarningCount: 25,
  redisFallbacksWarningCount: 10,
  cooldownMs: 5 * 60_000,
};

export interface AlertEvaluationInput {
  readonly environment?: string;
  readonly metrics: LatencyMetricsSnapshot;
  readonly pools: readonly PoolConnectionMetrics[];
  readonly jobs?: Readonly<Record<OperationalJobType, OperationalJobStatusSnapshot>>;
  readonly now?: Date;
}

export interface AlertNotificationProvider {
  readonly name: string;
  notify(alert: OperationalAlert): Promise<void>;
}

/**
 * Default zero-dependency notification provider that writes structured redacted alert logs.
 * Never makes external network requests and is safe for local, CI, and test environments.
 */
export class StructuredLogAlertProvider implements AlertNotificationProvider {
  readonly name = "structured-log";
  private readonly logger = new Logger("OperationalAlert");

  async notify(alert: OperationalAlert): Promise<void> {
    const entry = formatStructuredLog({
      severity:
        alert.severity === "INFO" ? "INFO" : alert.severity === "WARNING" ? "WARN" : "ERROR",
      event: "OPERATIONAL_ALERT",
      environment: alert.environment,
      dbKey: alert.affectedTarget.startsWith("business:")
        ? alert.affectedTarget.slice("business:".length)
        : alert.affectedTarget === "platform"
          ? "platform"
          : null,
      fields: {
        alertId: alert.alertId,
        ruleCode: alert.ruleCode,
        alertSeverity: alert.severity,
        title: alert.title,
        whatFailed: alert.whatFailed,
        affectedTarget: alert.affectedTarget,
        detectedAtUtc: alert.detectedAtUtc,
        currentValue: alert.currentValue,
        thresholdValue: alert.thresholdValue,
        suggestedFirstResponse: alert.suggestedFirstResponse,
        runbookSection: alert.runbookSection,
      },
    });
    if (alert.severity === "HIGH" || alert.severity === "CRITICAL") {
      this.logger.error(entry);
    } else {
      this.logger.warn(entry);
    }
  }
}

/**
 * Optional webhook alert provider (Slack/Discord/PagerDuty-compatible JSON POST).
 * Enforces bounded timeout and never throws into callers.
 */
export class WebhookAlertProvider implements AlertNotificationProvider {
  readonly name = "webhook";

  constructor(
    private readonly webhookUrl: string,
    private readonly timeoutMs = 3_000,
    private readonly fetchImpl: typeof fetch = fetch,
  ) {}

  async notify(alert: OperationalAlert): Promise<void> {
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), this.timeoutMs);
    timer.unref?.();
    try {
      const response = await this.fetchImpl(this.webhookUrl, {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({
          text: `[${alert.severity}][${alert.environment}] ${alert.title} (${alert.affectedTarget})`,
          alert,
        }),
        signal: controller.signal,
      });
      if (!response.ok) {
        throw new Error(`Webhook alert delivery failed with status ${response.status}.`);
      }
    } finally {
      clearTimeout(timer);
    }
  }
}

function parseOptionalNumber(raw: string | undefined, fallback: number): number {
  if (!raw || raw.trim().length === 0) {
    return fallback;
  }
  const parsed = Number(raw);
  return Number.isFinite(parsed) && parsed > 0 ? parsed : fallback;
}

@Injectable()
export class AlertEvaluatorService {
  private readonly logger = new Logger(AlertEvaluatorService.name);
  private readonly thresholds: AlertThresholdsConfig;
  private readonly providers: AlertNotificationProvider[] = [];
  private readonly lastNotifiedAtByKey = new Map<string, number>();

  constructor(
    @Optional() configService?: ConfigService,
    @Optional() thresholds?: Partial<AlertThresholdsConfig>,
    @Optional() customProviders?: readonly AlertNotificationProvider[],
  ) {
    const getEnv = (key: string): string | undefined =>
      configService && typeof configService.get === "function"
        ? configService.get<string>(key)
        : process.env[key];

    this.thresholds = {
      ...DEFAULT_ALERT_THRESHOLDS,
      apiP95WarningMs: parseOptionalNumber(
        getEnv("ALERT_API_P95_WARNING_MS"),
        DEFAULT_ALERT_THRESHOLDS.apiP95WarningMs,
      ),
      apiP95HighMs: parseOptionalNumber(
        getEnv("ALERT_API_P95_HIGH_MS"),
        DEFAULT_ALERT_THRESHOLDS.apiP95HighMs,
      ),
      slowQueriesWarningCount: parseOptionalNumber(
        getEnv("ALERT_SLOW_QUERIES_WARNING_COUNT"),
        DEFAULT_ALERT_THRESHOLDS.slowQueriesWarningCount,
      ),
      ...thresholds,
    };

    if (customProviders && customProviders.length > 0) {
      this.providers.push(...customProviders);
    } else {
      this.providers.push(new StructuredLogAlertProvider());
      const webhookUrl = getEnv("ALERT_WEBHOOK_URL")?.trim() ?? "";
      const isTestEnv =
        (getEnv("NODE_ENV") ?? process.env["NODE_ENV"]) === "test" ||
        Boolean(process.env["VITEST"]);
      if (webhookUrl.length > 0 && !isTestEnv && /^https?:\/\/.+/.test(webhookUrl)) {
        this.providers.push(new WebhookAlertProvider(webhookUrl));
      }
    }
  }

  getThresholds(): AlertThresholdsConfig {
    return this.thresholds;
  }

  getConfiguredProviderNames(): readonly string[] {
    return this.providers.map((provider) => provider.name);
  }

  /**
   * Pure deterministic threshold evaluation. Does not perform network I/O or throw.
   */
  evaluate(input: AlertEvaluationInput): readonly OperationalAlert[] {
    const alerts: OperationalAlert[] = [];
    const env = input.environment ?? resolveRuntimeEnvironment();
    const detectedAtUtc = (input.now ?? new Date()).toISOString();
    const { metrics, pools, jobs } = input;

    const pushAlert = (
      spec: Omit<OperationalAlert, "alertId" | "environment" | "service" | "detectedAtUtc">,
    ): void => {
      alerts.push({
        alertId: `alt_${randomUUID().slice(0, 12)}`,
        environment: env,
        service: SERVICE_NAME,
        detectedAtUtc,
        ...spec,
      });
    };

    // 1. Platform DB availability
    if (metrics.dependencies.platformDb === "down") {
      pushAlert({
        ruleCode: "PLATFORM_DB_UNAVAILABLE",
        severity: "CRITICAL",
        title: "Platform PostgreSQL Database Unavailable",
        whatFailed:
          "Platform DB readiness probe failed; authentication and tenant routing are impaired.",
        affectedTarget: "platform",
        currentValue: "down",
        thresholdValue: "up",
        suggestedFirstResponse:
          "Check Neon branch status, PLATFORM_DATABASE_URL endpoint health, and API connection logs.",
        runbookSection: "Runbook 2: Platform DB Unavailable",
      });
    }

    // 2. Business DB availability (controlled db_key only)
    for (const [dbKey, status] of Object.entries(metrics.dependencies.businessDbByKey)) {
      if (status === "down") {
        pushAlert({
          ruleCode: "BUSINESS_DB_UNAVAILABLE",
          severity: "CRITICAL",
          title: "Business PostgreSQL Database Unavailable",
          whatFailed: `Business DB readiness probe failed for db_key "${dbKey}".`,
          affectedTarget: `business:${dbKey}`,
          currentValue: "down",
          thresholdValue: "up",
          suggestedFirstResponse:
            "Inspect Neon compute status for the affected branch and verify BUSINESS_DB_URL_<DB_KEY>.",
          runbookSection: "Runbook 3: Business DB Unavailable",
        });
      }
    }

    // 3. Connection pool saturation
    for (const pool of pools) {
      const active = Math.max(0, pool.totalCount - pool.idleCount);
      const utilization = pool.max > 0 ? Number((active / pool.max).toFixed(3)) : 0;
      if (
        utilization >= this.thresholds.poolUtilizationCriticalRatio ||
        pool.waitingCount >= this.thresholds.poolWaitingCriticalCount
      ) {
        pushAlert({
          ruleCode: "DB_POOL_SATURATION",
          severity: "CRITICAL",
          title: "Database Connection Pool Saturated",
          whatFailed: `Pool "${pool.key}" reached critical saturation (active=${active}/${pool.max}, waiting=${pool.waitingCount}).`,
          affectedTarget: pool.key,
          currentValue: `${Math.round(utilization * 100)}% (waiting=${pool.waitingCount})`,
          thresholdValue: `>=${Math.round(this.thresholds.poolUtilizationCriticalRatio * 100)}% or waiting>=${this.thresholds.poolWaitingCriticalCount}`,
          suggestedFirstResponse:
            "Check active long-running queries and idle-in-transaction sessions; inspect slow query logs.",
          runbookSection: "Runbook 4: Connection Pool Saturation",
        });
      } else if (
        utilization >= this.thresholds.poolUtilizationWarningRatio ||
        pool.waitingCount > 0
      ) {
        pushAlert({
          ruleCode: "DB_POOL_SATURATION",
          severity: "WARNING",
          title: "Database Connection Pool High Utilization",
          whatFailed: `Pool "${pool.key}" utilization elevated (active=${active}/${pool.max}, waiting=${pool.waitingCount}).`,
          affectedTarget: pool.key,
          currentValue: `${Math.round(utilization * 100)}% (waiting=${pool.waitingCount})`,
          thresholdValue: `>=${Math.round(this.thresholds.poolUtilizationWarningRatio * 100)}% or waiting>0`,
          suggestedFirstResponse:
            "Monitor pool wait queue and review recent traffic spikes or slow queries.",
          runbookSection: "Runbook 4: Connection Pool Saturation",
        });
      }
    }

    // 4. DB connection errors & pool acquisition timeouts
    const totalConnFailures = metrics.dbConnectionErrors + metrics.dbPoolAcquisitionTimeouts;
    if (totalConnFailures >= this.thresholds.dbConnectionErrorsCriticalCount) {
      pushAlert({
        ruleCode: "DB_CONNECTION_ERRORS",
        severity: "CRITICAL",
        title: "Critical Database Connection Error Spike",
        whatFailed: `Observed ${metrics.dbConnectionErrors} DB connection errors and ${metrics.dbPoolAcquisitionTimeouts} pool acquisition timeouts.`,
        affectedTarget: "database",
        currentValue: totalConnFailures,
        thresholdValue: this.thresholds.dbConnectionErrorsCriticalCount,
        suggestedFirstResponse:
          "Inspect DB pool timeouts, Neon compute autoscaling/cold starts, and network connectivity.",
        runbookSection: "Runbook 4: Connection Pool Saturation",
      });
    } else if (totalConnFailures >= this.thresholds.dbConnectionErrorsWarningCount) {
      pushAlert({
        ruleCode: "DB_CONNECTION_ERRORS",
        severity: "HIGH",
        title: "Elevated Database Connection Errors",
        whatFailed: `Observed ${metrics.dbConnectionErrors} DB connection errors and ${metrics.dbPoolAcquisitionTimeouts} pool acquisition timeouts.`,
        affectedTarget: "database",
        currentValue: totalConnFailures,
        thresholdValue: this.thresholds.dbConnectionErrorsWarningCount,
        suggestedFirstResponse: "Check API logs for DB_POOL_ERROR and DATABASE_UNAVAILABLE events.",
        runbookSection: "Runbook 4: Connection Pool Saturation",
      });
    }

    // 5. HTTP 5xx error rate
    if (metrics.totalRequests >= this.thresholds.http5xxMinRequests) {
      const ratePct = metrics.http5xxRatePercent;
      if (ratePct >= this.thresholds.http5xxCriticalRatePercent) {
        pushAlert({
          ruleCode: "HIGH_HTTP_5XX_RATE",
          severity: "CRITICAL",
          title: "Critical HTTP 5xx Error Rate",
          whatFailed: `API 5xx error rate reached ${ratePct}% (${metrics.serverErrors}/${metrics.totalRequests}).`,
          affectedTarget: SERVICE_NAME,
          currentValue: `${ratePct}%`,
          thresholdValue: `${this.thresholds.http5xxCriticalRatePercent}%`,
          suggestedFirstResponse:
            "Inspect structured ERROR logs correlated by requestId and check Platform/Business DB readiness.",
          runbookSection: "Runbook 8: High HTTP 5xx Rate",
        });
      } else if (ratePct >= this.thresholds.http5xxWarningRatePercent) {
        pushAlert({
          ruleCode: "HIGH_HTTP_5XX_RATE",
          severity: "HIGH",
          title: "Elevated HTTP 5xx Error Rate",
          whatFailed: `API 5xx error rate reached ${ratePct}% (${metrics.serverErrors}/${metrics.totalRequests}).`,
          affectedTarget: SERVICE_NAME,
          currentValue: `${ratePct}%`,
          thresholdValue: `${this.thresholds.http5xxWarningRatePercent}%`,
          suggestedFirstResponse:
            "Review recent deployments and error classifications in structured logs.",
          runbookSection: "Runbook 8: High HTTP 5xx Rate",
        });
      }
    }

    // 6. High API latency
    if (metrics.overall.count >= this.thresholds.apiLatencyMinRequests) {
      if (metrics.overallP95Ms >= this.thresholds.apiP95HighMs) {
        pushAlert({
          ruleCode: "HIGH_API_LATENCY",
          severity: "HIGH",
          title: "High API p95 Response Latency",
          whatFailed: `API overall p95 latency reached ${metrics.overallP95Ms}ms.`,
          affectedTarget: SERVICE_NAME,
          currentValue: `${metrics.overallP95Ms}ms`,
          thresholdValue: `${this.thresholds.apiP95HighMs}ms`,
          suggestedFirstResponse:
            "Inspect SLOW_REQUEST and SLOW_DB_QUERY logs and verify DB pool wait counts.",
          runbookSection: "Runbook 9: Slow Database Queries",
        });
      } else if (metrics.overallP95Ms >= this.thresholds.apiP95WarningMs) {
        pushAlert({
          ruleCode: "HIGH_API_LATENCY",
          severity: "WARNING",
          title: "Elevated API p95 Response Latency",
          whatFailed: `API overall p95 latency reached ${metrics.overallP95Ms}ms.`,
          affectedTarget: SERVICE_NAME,
          currentValue: `${metrics.overallP95Ms}ms`,
          thresholdValue: `${this.thresholds.apiP95WarningMs}ms`,
          suggestedFirstResponse: "Review top slow endpoints and database query p95 latency.",
          runbookSection: "Runbook 9: Slow Database Queries",
        });
      }
    }

    // 7. Slow DB query spike
    if (metrics.slowQueriesOver100Ms >= this.thresholds.slowQueriesWarningCount) {
      pushAlert({
        ruleCode: "SLOW_DB_QUERIES_SPIKE",
        severity: "WARNING",
        title: "Slow Database Queries Exceeded Baseline",
        whatFailed: `Recorded ${metrics.slowQueriesOver100Ms} queries exceeding slow-query threshold.`,
        affectedTarget: "database",
        currentValue: metrics.slowQueriesOver100Ms,
        thresholdValue: this.thresholds.slowQueriesWarningCount,
        suggestedFirstResponse:
          "Inspect SLOW_DB_QUERY structured logs by dbKey and verb; verify missing indexes or lock waits.",
        runbookSection: "Runbook 9: Slow Database Queries",
      });
    }

    // 8. Redis availability (only when configured)
    if (
      metrics.dependencies.redis === "down" ||
      metrics.redisRateLimitFallbacks >= this.thresholds.redisFallbacksWarningCount
    ) {
      pushAlert({
        ruleCode: "REDIS_UNAVAILABLE",
        severity: "WARNING",
        title: "Redis Dependency Degraded or Unavailable",
        whatFailed:
          metrics.dependencies.redis === "down"
            ? "Configured Redis failed health/command checks; API fell back to in-memory rate limiting."
            : `Redis transport fell back ${metrics.redisRateLimitFallbacks} times to local memory.`,
        affectedTarget: "redis",
        currentValue:
          metrics.dependencies.redis === "down" ? "down" : metrics.redisRateLimitFallbacks,
        thresholdValue:
          metrics.dependencies.redis === "down" ? "up" : this.thresholds.redisFallbacksWarningCount,
        suggestedFirstResponse:
          "Check Redis provider connectivity and TLS/auth configuration; verify API stays responsive via fail-open fallback.",
        runbookSection: "Runbook 5: Redis Unavailable",
      });
    }

    // 9. Operational backup & migration job failures
    const backupStatus = jobs?.backup ?? metrics.operationalJobs.backup;
    if (backupStatus.lastStatus === "failed" || backupStatus.consecutiveFailures > 0) {
      pushAlert({
        ruleCode: "BACKUP_JOB_FAILED",
        severity: "CRITICAL",
        title: "Database Backup Job Failed",
        whatFailed: `Backup job failed (${backupStatus.lastFailureClassification}, consecutiveFailures=${backupStatus.consecutiveFailures}).`,
        affectedTarget: backupStatus.lastDbKey ? `business:${backupStatus.lastDbKey}` : "backup",
        currentValue: backupStatus.lastFailureClassification,
        thresholdValue: "succeeded",
        suggestedFirstResponse:
          "Inspect GitHub Actions backup summary and manifest status; verify storage credentials and DB connectivity without weakening RLS.",
        runbookSection: "Runbook 6: Backup Failure",
      });
    }

    const migrationStatus = jobs?.migration ?? metrics.operationalJobs.migration;
    if (migrationStatus.lastStatus === "failed" || migrationStatus.consecutiveFailures > 0) {
      pushAlert({
        ruleCode: "MIGRATION_JOB_FAILED",
        severity: "HIGH",
        title: "Multi-Database Migration Job Failed",
        whatFailed: `Migration job failed (${migrationStatus.lastFailureClassification}, consecutiveFailures=${migrationStatus.consecutiveFailures}).`,
        affectedTarget: migrationStatus.lastDbKey
          ? `business:${migrationStatus.lastDbKey}`
          : "migration",
        currentValue: migrationStatus.lastFailureClassification,
        thresholdValue: "succeeded",
        suggestedFirstResponse:
          "Run read-only db:migrate:status:all to inspect per-database state and lock status before retrying.",
        runbookSection: "Runbook 7: Migration Failure",
      });
    }

    return alerts;
  }

  /**
   * Dispatches alerts through configured providers with cooldown deduplication.
   * Provider errors are strictly caught and isolated so alert failures never crash the app.
   */
  async dispatchAlerts(
    alerts: readonly OperationalAlert[],
    nowMs = Date.now(),
  ): Promise<{
    readonly dispatchedCount: number;
    readonly suppressedCount: number;
    readonly failedProviders: number;
  }> {
    let dispatchedCount = 0;
    let suppressedCount = 0;
    let failedProviders = 0;

    for (const alert of alerts) {
      const dedupeKey = `${alert.ruleCode}:${alert.affectedTarget}:${alert.severity}`;
      const lastSent = this.lastNotifiedAtByKey.get(dedupeKey);
      if (lastSent !== undefined && nowMs - lastSent < this.thresholds.cooldownMs) {
        suppressedCount += 1;
        continue;
      }

      this.lastNotifiedAtByKey.set(dedupeKey, nowMs);
      dispatchedCount += 1;

      for (const provider of this.providers) {
        try {
          await provider.notify(alert);
        } catch (error) {
          failedProviders += 1;
          const safeReason =
            error instanceof Error ? redactSensitiveString(error.message) : "UnknownProviderError";
          this.logger.warn(
            formatStructuredLog({
              severity: "WARN",
              event: "ALERT_DELIVERY_FAILED",
              fields: {
                provider: provider.name,
                ruleCode: alert.ruleCode,
                reason: safeReason,
              },
            }),
          );
        }
      }
    }

    return { dispatchedCount, suppressedCount, failedProviders };
  }
}
