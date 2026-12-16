import { Injectable, Logger, Optional } from "@nestjs/common";
import { MetricsRegistryService } from "./metrics-registry.service.js";
import {
  formatStructuredLog,
  redactSensitiveString,
  resolveRuntimeEnvironment,
} from "./structured-logger.js";

export type OperationalJobType = "backup" | "restore" | "migration";
export type OperationalJobPhase = "started" | "succeeded" | "failed";

export type OperationalJobFailureClassification =
  | "NONE"
  | "DB_UNAVAILABLE"
  | "LOCK_CONTENTION"
  | "CHECKSUM_MISMATCH"
  | "ENCRYPTION_ERROR"
  | "STORAGE_ERROR"
  | "INVARIANT_FAILED"
  | "MIGRATION_EXECUTION_ERROR"
  | "CONFIGURATION_ERROR"
  | "ENVIRONMENT_GUARD_REJECTED"
  | "UNKNOWN_ERROR";

export interface OperationalJobEvent {
  readonly jobType: OperationalJobType;
  readonly phase: OperationalJobPhase;
  readonly runId: string;
  readonly environment: string;
  readonly dbKey: string;
  readonly timestampUtc: string;
  readonly durationMs?: number;
  readonly totalTargets?: number;
  readonly succeededTargets?: number;
  readonly failedTargets?: number;
  readonly failureClassification?: OperationalJobFailureClassification;
  readonly errorCode?: string | null;
  readonly safeSummary?: string | null;
}

export interface OperationalJobStatusSnapshot {
  readonly jobType: OperationalJobType;
  readonly totalStarted: number;
  readonly totalSucceeded: number;
  readonly totalFailed: number;
  readonly consecutiveFailures: number;
  readonly lastStatus: OperationalJobPhase | "never_run";
  readonly lastRunId: string | null;
  readonly lastDbKey: string | null;
  readonly lastStartedAtUtc: string | null;
  readonly lastSucceededAtUtc: string | null;
  readonly lastFailedAtUtc: string | null;
  readonly lastDurationMs: number | null;
  readonly lastFailureClassification: OperationalJobFailureClassification;
}

export interface OperationalJobEventSink {
  onJobEvent(event: OperationalJobEvent): void;
}

const VALID_DB_KEY_LABEL = /^[a-z0-9_:-]{1,64}$/;

export function normalizeSafeJobDbKey(dbKey: string | undefined): string {
  const normalized = (dbKey ?? "all").trim().toLowerCase();
  if (normalized.length === 0) {
    return "all";
  }
  return VALID_DB_KEY_LABEL.test(normalized) ? normalized : "unknown";
}

export function classifyOperationalJobFailure(
  errorCode?: string | null,
  errorMessage?: string | null,
): OperationalJobFailureClassification {
  const code = (errorCode ?? "").trim().toUpperCase();
  const msg = (errorMessage ?? "").toLowerCase();

  if (code.includes("LOCK_CONTENTION") || msg.includes("advisory lock")) {
    return "LOCK_CONTENTION";
  }
  if (code.includes("CHECKSUM") || msg.includes("sha-256") || msg.includes("checksum")) {
    return "CHECKSUM_MISMATCH";
  }
  if (
    code.includes("ENCRYPTION") ||
    code.includes("DECRYPT") ||
    code.includes("KEY") ||
    msg.includes("unable to authenticate data")
  ) {
    return "ENCRYPTION_ERROR";
  }
  if (code.includes("STORAGE") || code.includes("S3") || msg.includes("bucket")) {
    return "STORAGE_ERROR";
  }
  if (code.includes("INVARIANT") || code.includes("RLS") || code.includes("ROLE")) {
    return "INVARIANT_FAILED";
  }
  if (
    code.includes("ENVIRONMENT") ||
    code.includes("PRODUCTION") ||
    code.includes("TARGET_REJECTED") ||
    code.includes("NOT_EMPTY")
  ) {
    return "ENVIRONMENT_GUARD_REJECTED";
  }
  if (code.includes("MISSING_DB_URL") || code.includes("CONFIG") || code.includes("INVALID")) {
    return "CONFIGURATION_ERROR";
  }
  if (
    code.includes("UNAVAILABLE") ||
    msg.includes("econnrefused") ||
    msg.includes("timeout") ||
    msg.includes("connection terminated")
  ) {
    return "DB_UNAVAILABLE";
  }
  if (code.includes("MIGRATION")) {
    return "MIGRATION_EXECUTION_ERROR";
  }
  return code.length > 0 || msg.length > 0 ? "UNKNOWN_ERROR" : "NONE";
}

interface MutableJobTracker {
  totalStarted: number;
  totalSucceeded: number;
  totalFailed: number;
  consecutiveFailures: number;
  lastStatus: OperationalJobPhase | "never_run";
  lastRunId: string | null;
  lastDbKey: string | null;
  lastStartedAtUtc: string | null;
  lastSucceededAtUtc: string | null;
  lastFailedAtUtc: string | null;
  lastDurationMs: number | null;
  lastFailureClassification: OperationalJobFailureClassification;
}

function createInitialTracker(): MutableJobTracker {
  return {
    totalStarted: 0,
    totalSucceeded: 0,
    totalFailed: 0,
    consecutiveFailures: 0,
    lastStatus: "never_run",
    lastRunId: null,
    lastDbKey: null,
    lastStartedAtUtc: null,
    lastSucceededAtUtc: null,
    lastFailedAtUtc: null,
    lastDurationMs: null,
    lastFailureClassification: "NONE",
  };
}

/**
 * Operational job lifecycle tracker for Backup, Restore, and Multi-DB Migration jobs.
 * Never throws into callers so monitoring failures cannot disrupt job execution.
 */
@Injectable()
export class OperationalJobMonitor {
  private readonly logger = new Logger(OperationalJobMonitor.name);
  private readonly trackers: Record<OperationalJobType, MutableJobTracker> = {
    backup: createInitialTracker(),
    restore: createInitialTracker(),
    migration: createInitialTracker(),
  };
  private readonly sinks: OperationalJobEventSink[] = [];

  constructor(@Optional() private readonly metricsRegistry?: MetricsRegistryService) {}

  registerSink(sink: OperationalJobEventSink): void {
    this.sinks.push(sink);
  }

  recordStarted(input: {
    readonly jobType: OperationalJobType;
    readonly runId: string;
    readonly environment?: string;
    readonly dbKey?: string;
    readonly totalTargets?: number;
    readonly timestampUtc?: string;
  }): void {
    this.recordEvent({
      jobType: input.jobType,
      phase: "started",
      runId: input.runId,
      environment: input.environment ?? resolveRuntimeEnvironment(),
      dbKey: normalizeSafeJobDbKey(input.dbKey),
      timestampUtc: input.timestampUtc ?? new Date().toISOString(),
      ...(input.totalTargets !== undefined ? { totalTargets: input.totalTargets } : {}),
    });
  }

  recordSucceeded(input: {
    readonly jobType: OperationalJobType;
    readonly runId: string;
    readonly environment?: string;
    readonly dbKey?: string;
    readonly durationMs: number;
    readonly totalTargets?: number;
    readonly succeededTargets?: number;
    readonly timestampUtc?: string;
  }): void {
    this.recordEvent({
      jobType: input.jobType,
      phase: "succeeded",
      runId: input.runId,
      environment: input.environment ?? resolveRuntimeEnvironment(),
      dbKey: normalizeSafeJobDbKey(input.dbKey),
      timestampUtc: input.timestampUtc ?? new Date().toISOString(),
      durationMs: Math.max(0, Math.round(input.durationMs)),
      ...(input.totalTargets !== undefined ? { totalTargets: input.totalTargets } : {}),
      ...(input.succeededTargets !== undefined ? { succeededTargets: input.succeededTargets } : {}),
      failedTargets: 0,
      failureClassification: "NONE",
    });
  }

  recordFailed(input: {
    readonly jobType: OperationalJobType;
    readonly runId: string;
    readonly environment?: string;
    readonly dbKey?: string;
    readonly durationMs: number;
    readonly totalTargets?: number;
    readonly succeededTargets?: number;
    readonly failedTargets?: number;
    readonly errorCode?: string | null;
    readonly errorMessage?: string | null;
    readonly failureClassification?: OperationalJobFailureClassification;
    readonly timestampUtc?: string;
  }): void {
    const classification =
      input.failureClassification ??
      classifyOperationalJobFailure(input.errorCode, input.errorMessage);
    this.recordEvent({
      jobType: input.jobType,
      phase: "failed",
      runId: input.runId,
      environment: input.environment ?? resolveRuntimeEnvironment(),
      dbKey: normalizeSafeJobDbKey(input.dbKey),
      timestampUtc: input.timestampUtc ?? new Date().toISOString(),
      durationMs: Math.max(0, Math.round(input.durationMs)),
      ...(input.totalTargets !== undefined ? { totalTargets: input.totalTargets } : {}),
      ...(input.succeededTargets !== undefined ? { succeededTargets: input.succeededTargets } : {}),
      ...(input.failedTargets !== undefined ? { failedTargets: input.failedTargets } : {}),
      failureClassification: classification,
      errorCode: input.errorCode ?? null,
      safeSummary: input.errorMessage ? redactSensitiveString(input.errorMessage) : null,
    });
  }

  getSnapshot(): Record<OperationalJobType, OperationalJobStatusSnapshot> {
    return {
      backup: this.snapshotFor("backup"),
      restore: this.snapshotFor("restore"),
      migration: this.snapshotFor("migration"),
    };
  }

  private snapshotFor(jobType: OperationalJobType): OperationalJobStatusSnapshot {
    const tracker = this.trackers[jobType];
    return {
      jobType,
      totalStarted: tracker.totalStarted,
      totalSucceeded: tracker.totalSucceeded,
      totalFailed: tracker.totalFailed,
      consecutiveFailures: tracker.consecutiveFailures,
      lastStatus: tracker.lastStatus,
      lastRunId: tracker.lastRunId,
      lastDbKey: tracker.lastDbKey,
      lastStartedAtUtc: tracker.lastStartedAtUtc,
      lastSucceededAtUtc: tracker.lastSucceededAtUtc,
      lastFailedAtUtc: tracker.lastFailedAtUtc,
      lastDurationMs: tracker.lastDurationMs,
      lastFailureClassification: tracker.lastFailureClassification,
    };
  }

  private recordEvent(event: OperationalJobEvent): void {
    try {
      const tracker = this.trackers[event.jobType];
      tracker.lastStatus = event.phase;
      tracker.lastRunId = event.runId;
      tracker.lastDbKey = event.dbKey;

      if (event.phase === "started") {
        tracker.totalStarted += 1;
        tracker.lastStartedAtUtc = event.timestampUtc;
      } else if (event.phase === "succeeded") {
        tracker.totalSucceeded += 1;
        tracker.consecutiveFailures = 0;
        tracker.lastSucceededAtUtc = event.timestampUtc;
        tracker.lastDurationMs = event.durationMs ?? 0;
        tracker.lastFailureClassification = "NONE";
      } else {
        tracker.totalFailed += 1;
        tracker.consecutiveFailures += 1;
        tracker.lastFailedAtUtc = event.timestampUtc;
        tracker.lastDurationMs = event.durationMs ?? 0;
        tracker.lastFailureClassification = event.failureClassification ?? "UNKNOWN_ERROR";
      }

      this.metricsRegistry?.recordOperationalJobEvent({
        jobType: event.jobType,
        phase: event.phase,
        durationMs: event.durationMs,
        timestampMs: Date.parse(event.timestampUtc) || Date.now(),
        failureClassification: event.failureClassification,
      });

      const severity = event.phase === "failed" ? "ERROR" : "INFO";
      const logLine = formatStructuredLog({
        severity,
        event: `OPERATIONAL_JOB_${event.jobType.toUpperCase()}_${event.phase.toUpperCase()}`,
        environment: event.environment,
        dbKey: event.dbKey,
        fields: {
          jobType: event.jobType,
          phase: event.phase,
          runId: event.runId,
          durationMs: event.durationMs ?? null,
          totalTargets: event.totalTargets ?? null,
          succeededTargets: event.succeededTargets ?? null,
          failedTargets: event.failedTargets ?? null,
          failureClassification: event.failureClassification ?? "NONE",
          errorCode: event.errorCode ?? null,
          safeSummary: event.safeSummary ?? null,
        },
      });
      if (event.phase === "failed") {
        this.logger.error(logLine);
      } else if (process.env["NODE_ENV"] !== "test" && !process.env["VITEST"]) {
        this.logger.log(logLine);
      }

      for (const sink of this.sinks) {
        try {
          sink.onJobEvent(event);
        } catch {
          // Monitoring sinks must never crash the operational job pipeline.
        }
      }
    } catch {
      // Fail-safe isolation: monitoring errors never crash job execution.
    }
  }
}
