import { Inject, Injectable, Logger, type OnModuleDestroy, Optional } from "@nestjs/common";
import { ConfigService } from "@nestjs/config";
import { DomainError } from "../../../common/domain/domain-error.js";
import {
  type BackgroundJob,
  canCancelJobStatus,
  isTerminalJobStatus,
  TenantJobQueueLimitExceededError,
} from "../domain/background-job.entity.js";
import type {
  BackgroundJobHandler,
  BackgroundJobQueuePort,
  CancelBackgroundJobResult,
  EnqueueBackgroundJobInput,
  ListBackgroundJobsFilter,
  ListBackgroundJobsResult,
  QueueRuntimeStats,
} from "../domain/background-job-queue.port.js";

export const FAIR_TENANT_JOB_QUEUE_OPTIONS = Symbol("FAIR_TENANT_JOB_QUEUE_OPTIONS");

export interface FairTenantJobQueueOptions {
  readonly maxConcurrentPerTenant?: number;
  readonly maxConcurrentGlobal?: number;
  readonly maxQueuedPerTenant?: number;
  readonly historyTtlMs?: number;
  readonly maxCompletedPerTenant?: number;
  readonly maxTrackedTenants?: number;
  readonly now?: () => Date;
}

const DEFAULT_MAX_CONCURRENT_PER_TENANT = 2;
const DEFAULT_MAX_CONCURRENT_GLOBAL = 6;
const DEFAULT_MAX_QUEUED_PER_TENANT = 25;
const DEFAULT_HISTORY_TTL_MS = 60 * 60 * 1000;
const DEFAULT_MAX_COMPLETED_PER_TENANT = 100;
const DEFAULT_MAX_TRACKED_TENANTS = 1000;

interface InternalJobEntry {
  readonly enqueueSeq: number;
  job: BackgroundJob;
  handler: BackgroundJobHandler | null;
  onSettled: ((job: BackgroundJob) => Promise<void> | void) | null;
}

function parsePositiveInt(raw: unknown, fallback: number): number {
  if (typeof raw === "number" && Number.isSafeInteger(raw) && raw >= 1) {
    return raw;
  }
  if (typeof raw === "string") {
    const trimmed = raw.trim();
    if (/^\d+$/.test(trimmed)) {
      const parsed = Number(trimmed);
      if (Number.isSafeInteger(parsed) && parsed >= 1) {
        return parsed;
      }
    }
  }
  return fallback;
}

function freezeJob(job: BackgroundJob): BackgroundJob {
  return Object.freeze({
    ...job,
    payload: Object.freeze({ ...job.payload }),
    result: job.result ? Object.freeze({ ...job.result }) : null,
  });
}

@Injectable()
export class FairTenantJobQueueService implements BackgroundJobQueuePort, OnModuleDestroy {
  private readonly logger = new Logger(FairTenantJobQueueService.name);
  private readonly maxConcurrentPerTenant: number;
  private readonly maxConcurrentGlobal: number;
  private readonly maxQueuedPerTenant: number;
  private readonly historyTtlMs: number;
  private readonly maxCompletedPerTenant: number;
  private readonly maxTrackedTenants: number;
  private readonly now: () => Date;

  private readonly jobsByTenant = new Map<string, Map<string, InternalJobEntry>>();
  private readonly pendingByTenant = new Map<string, InternalJobEntry[]>();
  private readonly activeCountByTenant = new Map<string, number>();
  private readonly lastDispatchSeqByTenant = new Map<string, number>();

  private activeGlobal = 0;
  private enqueueSeqCounter = 0;
  private dispatchSeqCounter = 0;
  private drainScheduled = false;
  private drainImmediate: ReturnType<typeof setImmediate> | null = null;
  private destroyed = false;

  constructor(
    @Optional() configService?: ConfigService,
    @Optional() @Inject(FAIR_TENANT_JOB_QUEUE_OPTIONS) options?: FairTenantJobQueueOptions,
  ) {
    this.maxConcurrentPerTenant = parsePositiveInt(
      options?.maxConcurrentPerTenant ?? configService?.get("MAX_CONCURRENT_JOBS_PER_TENANT"),
      DEFAULT_MAX_CONCURRENT_PER_TENANT,
    );
    this.maxConcurrentGlobal = parsePositiveInt(
      options?.maxConcurrentGlobal ?? configService?.get("MAX_CONCURRENT_JOBS_GLOBAL"),
      DEFAULT_MAX_CONCURRENT_GLOBAL,
    );
    this.maxQueuedPerTenant = parsePositiveInt(
      options?.maxQueuedPerTenant ?? configService?.get("MAX_QUEUED_JOBS_PER_TENANT"),
      DEFAULT_MAX_QUEUED_PER_TENANT,
    );
    this.historyTtlMs = parsePositiveInt(
      options?.historyTtlMs ?? configService?.get("JOB_HISTORY_TTL_MS"),
      DEFAULT_HISTORY_TTL_MS,
    );
    this.maxCompletedPerTenant = parsePositiveInt(
      options?.maxCompletedPerTenant ?? configService?.get("MAX_COMPLETED_JOBS_PER_TENANT"),
      DEFAULT_MAX_COMPLETED_PER_TENANT,
    );
    this.maxTrackedTenants = parsePositiveInt(
      options?.maxTrackedTenants ?? configService?.get("MAX_TRACKED_JOB_TENANTS"),
      DEFAULT_MAX_TRACKED_TENANTS,
    );
    this.now = options?.now ?? (() => new Date());
  }

  onModuleDestroy(): void {
    this.destroyed = true;
    if (this.drainImmediate) {
      clearImmediate(this.drainImmediate);
      this.drainImmediate = null;
      this.drainScheduled = false;
    }
  }

  async enqueue(input: EnqueueBackgroundJobInput): Promise<BackgroundJob> {
    const currentTime = this.now();
    this.pruneTenantHistory(input.tenantId, currentTime);

    const pendingQueue = this.pendingByTenant.get(input.tenantId);
    if ((pendingQueue?.length ?? 0) >= this.maxQueuedPerTenant) {
      throw new TenantJobQueueLimitExceededError(this.maxQueuedPerTenant);
    }

    const initialJob = freezeJob({
      id: input.id,
      tenantId: input.tenantId,
      jobType: input.jobType,
      status: "QUEUED",
      payload: input.payload,
      result: null,
      errorCode: null,
      errorMessage: null,
      requestedById: input.requestedById,
      createdAt: currentTime,
      startedAt: null,
      completedAt: null,
    });

    const entry: InternalJobEntry = {
      enqueueSeq: ++this.enqueueSeqCounter,
      job: initialJob,
      handler: input.handler,
      onSettled: input.onSettled ?? null,
    };

    let tenantMap = this.jobsByTenant.get(input.tenantId);
    if (!tenantMap) {
      tenantMap = new Map<string, InternalJobEntry>();
      this.jobsByTenant.set(input.tenantId, tenantMap);
    }
    tenantMap.set(input.id, entry);

    if (pendingQueue) {
      pendingQueue.push(entry);
    } else {
      this.pendingByTenant.set(input.tenantId, [entry]);
    }

    this.enforceMaxTrackedTenants();
    this.scheduleDrain();

    return initialJob;
  }

  async getByIdForTenant(tenantId: string, jobId: string): Promise<BackgroundJob | null> {
    this.pruneTenantHistory(tenantId, this.now());
    const entry = this.jobsByTenant.get(tenantId)?.get(jobId);
    return entry ? entry.job : null;
  }

  async listForTenant(filter: ListBackgroundJobsFilter): Promise<ListBackgroundJobsResult> {
    this.pruneTenantHistory(filter.tenantId, this.now());
    const tenantMap = this.jobsByTenant.get(filter.tenantId);
    if (!tenantMap || tenantMap.size === 0) {
      return { items: [], totalItems: 0 };
    }

    const matched: InternalJobEntry[] = [];
    for (const entry of tenantMap.values()) {
      if (filter.status && entry.job.status !== filter.status) {
        continue;
      }
      if (filter.jobType && entry.job.jobType !== filter.jobType) {
        continue;
      }
      if (filter.allowedJobTypes && !filter.allowedJobTypes.has(entry.job.jobType)) {
        continue;
      }
      if (filter.predicate && !filter.predicate(entry.job)) {
        continue;
      }
      matched.push(entry);
    }

    const direction = filter.sortOrder === "asc" ? 1 : -1;
    matched.sort((left, right) => {
      const timeDiff = left.job.createdAt.getTime() - right.job.createdAt.getTime();
      if (timeDiff !== 0) {
        return timeDiff * direction;
      }
      return (left.enqueueSeq - right.enqueueSeq) * direction;
    });

    const startIndex = (filter.page - 1) * filter.limit;
    const items = matched.slice(startIndex, startIndex + filter.limit).map((entry) => entry.job);

    return {
      items,
      totalItems: matched.length,
    };
  }

  async cancelForTenant(tenantId: string, jobId: string): Promise<CancelBackgroundJobResult> {
    const currentTime = this.now();
    this.pruneTenantHistory(tenantId, currentTime);

    const entry = this.jobsByTenant.get(tenantId)?.get(jobId);
    if (!entry) {
      return { outcome: "NOT_FOUND" };
    }
    if (!canCancelJobStatus(entry.job.status)) {
      return { outcome: "NOT_CANCELLABLE", job: entry.job };
    }

    const pendingQueue = this.pendingByTenant.get(tenantId);
    if (pendingQueue) {
      const idx = pendingQueue.findIndex((candidate) => candidate.job.id === jobId);
      if (idx >= 0) {
        pendingQueue.splice(idx, 1);
      }
      if (pendingQueue.length === 0) {
        this.pendingByTenant.delete(tenantId);
      }
    }

    entry.job = freezeJob({
      ...entry.job,
      status: "CANCELLED",
      completedAt: currentTime,
    });
    entry.handler = null;
    entry.onSettled = null;

    this.pruneTenantHistory(tenantId, currentTime);
    return { outcome: "CANCELLED", job: entry.job };
  }

  getStats(): QueueRuntimeStats {
    let queuedGlobal = 0;
    for (const queue of this.pendingByTenant.values()) {
      queuedGlobal += queue.length;
    }
    return {
      activeGlobal: this.activeGlobal,
      maxConcurrentGlobal: this.maxConcurrentGlobal,
      maxConcurrentPerTenant: this.maxConcurrentPerTenant,
      maxQueuedPerTenant: this.maxQueuedPerTenant,
      queuedGlobal,
      activeTenants: this.activeCountByTenant.size,
    };
  }

  private scheduleDrain(): void {
    if (this.destroyed || this.drainScheduled) {
      return;
    }
    this.drainScheduled = true;
    this.drainImmediate = setImmediate(() => {
      this.drainScheduled = false;
      this.drainImmediate = null;
      this.drain();
    });
  }

  private drain(): void {
    if (this.destroyed) {
      return;
    }

    while (this.activeGlobal < this.maxConcurrentGlobal) {
      const nextTenantId = this.selectNextEligibleTenant();
      if (!nextTenantId) {
        break;
      }

      const pendingQueue = this.pendingByTenant.get(nextTenantId);
      if (!pendingQueue || pendingQueue.length === 0) {
        this.pendingByTenant.delete(nextTenantId);
        continue;
      }

      const entry = pendingQueue.shift();
      if (pendingQueue.length === 0) {
        this.pendingByTenant.delete(nextTenantId);
      }
      if (!entry || entry.job.status !== "QUEUED") {
        continue;
      }

      const startedAt = this.now();
      entry.job = freezeJob({
        ...entry.job,
        status: "RUNNING",
        startedAt,
      });

      this.activeGlobal += 1;
      const nextTenantActive = (this.activeCountByTenant.get(nextTenantId) ?? 0) + 1;
      this.activeCountByTenant.set(nextTenantId, nextTenantActive);
      this.lastDispatchSeqByTenant.set(nextTenantId, ++this.dispatchSeqCounter);

      void this.executeEntry(entry);
    }
  }

  /**
   * Fair round-robin tenant selection:
   * 1. Exclude tenants already at `maxConcurrentPerTenant`.
   * 2. Prefer the tenant with the fewest currently active jobs so quiet tenants
   *    run immediately instead of waiting behind a flooding tenant's backlog.
   * 3. Break ties by oldest `lastDispatchSeq` (strict round-robin across tenants),
   *    then earliest queued entry for newly seen tenants.
   */
  private selectNextEligibleTenant(): string | null {
    let bestTenantId: string | null = null;
    let bestActive = Number.POSITIVE_INFINITY;
    let bestLastDispatchSeq = Number.POSITIVE_INFINITY;
    let bestFirstEnqueueSeq = Number.POSITIVE_INFINITY;

    for (const [tenantId, pendingQueue] of this.pendingByTenant.entries()) {
      const head = pendingQueue[0];
      if (!head) {
        continue;
      }
      const activeForTenant = this.activeCountByTenant.get(tenantId) ?? 0;
      if (activeForTenant >= this.maxConcurrentPerTenant) {
        continue;
      }

      const lastDispatchSeq = this.lastDispatchSeqByTenant.get(tenantId) ?? 0;
      const firstEnqueueSeq = head.enqueueSeq;

      const isBetter =
        activeForTenant < bestActive ||
        (activeForTenant === bestActive && lastDispatchSeq < bestLastDispatchSeq) ||
        (activeForTenant === bestActive &&
          lastDispatchSeq === bestLastDispatchSeq &&
          firstEnqueueSeq < bestFirstEnqueueSeq);

      if (isBetter) {
        bestTenantId = tenantId;
        bestActive = activeForTenant;
        bestLastDispatchSeq = lastDispatchSeq;
        bestFirstEnqueueSeq = firstEnqueueSeq;
      }
    }

    return bestTenantId;
  }

  private async executeEntry(entry: InternalJobEntry): Promise<void> {
    const tenantId = entry.job.tenantId;
    const handler = entry.handler;
    const onSettled = entry.onSettled;

    try {
      if (!handler) {
        throw new Error("Background job handler is missing.");
      }
      const result = await handler(entry.job);
      entry.job = freezeJob({
        ...entry.job,
        status: "COMPLETED",
        result,
        errorCode: null,
        errorMessage: null,
        completedAt: this.now(),
      });
    } catch (error) {
      let errorCode = "JOB_EXECUTION_FAILED";
      let errorMessage = "Background job execution failed.";

      if (error instanceof DomainError) {
        errorCode = error.code;
        errorMessage = error.message;
      } else {
        this.logger.error(
          `Background job failed [tenantId=${tenantId}, jobId=${entry.job.id}, jobType=${entry.job.jobType}]`,
          error instanceof Error ? error.stack : String(error),
        );
      }

      entry.job = freezeJob({
        ...entry.job,
        status: "FAILED",
        result: null,
        errorCode,
        errorMessage,
        completedAt: this.now(),
      });
    } finally {
      entry.handler = null;
      entry.onSettled = null;

      this.activeGlobal = Math.max(0, this.activeGlobal - 1);
      const remainingTenantActive = (this.activeCountByTenant.get(tenantId) ?? 1) - 1;
      if (remainingTenantActive <= 0) {
        this.activeCountByTenant.delete(tenantId);
      } else {
        this.activeCountByTenant.set(tenantId, remainingTenantActive);
      }

      const settledJob = entry.job;
      this.pruneTenantHistory(tenantId, this.now());
      this.enforceMaxTrackedTenants();

      // Immediately dispatch the next eligible tenant before awaiting audit/settlement hooks.
      if (!this.destroyed) {
        this.drain();
      }

      if (onSettled) {
        try {
          await onSettled(settledJob);
        } catch (hookError) {
          this.logger.warn(
            `Background job settlement hook failed [tenantId=${tenantId}, jobId=${settledJob.id}]: ${
              hookError instanceof Error ? hookError.message : String(hookError)
            }`,
          );
        }
      }
    }
  }

  private pruneTenantHistory(tenantId: string, now: Date): void {
    const tenantMap = this.jobsByTenant.get(tenantId);
    if (!tenantMap) {
      if (!this.activeCountByTenant.has(tenantId) && !this.pendingByTenant.has(tenantId)) {
        this.lastDispatchSeqByTenant.delete(tenantId);
      }
      return;
    }

    const cutoffMs = now.getTime() - this.historyTtlMs;
    const retainedTerminal: InternalJobEntry[] = [];

    for (const [jobId, entry] of tenantMap.entries()) {
      if (!isTerminalJobStatus(entry.job.status)) {
        continue;
      }
      const completedTimeMs = (entry.job.completedAt ?? entry.job.createdAt).getTime();
      if (completedTimeMs <= cutoffMs) {
        tenantMap.delete(jobId);
      } else {
        retainedTerminal.push(entry);
      }
    }

    if (retainedTerminal.length > this.maxCompletedPerTenant) {
      retainedTerminal.sort((left, right) => {
        const leftMs = (left.job.completedAt ?? left.job.createdAt).getTime();
        const rightMs = (right.job.completedAt ?? right.job.createdAt).getTime();
        if (leftMs !== rightMs) {
          return leftMs - rightMs;
        }
        return left.enqueueSeq - right.enqueueSeq;
      });

      const excess = retainedTerminal.length - this.maxCompletedPerTenant;
      for (let i = 0; i < excess; i += 1) {
        const toEvict = retainedTerminal[i];
        if (toEvict) {
          tenantMap.delete(toEvict.job.id);
        }
      }
    }

    if (tenantMap.size === 0) {
      this.jobsByTenant.delete(tenantId);
      if (!this.activeCountByTenant.has(tenantId) && !this.pendingByTenant.has(tenantId)) {
        this.lastDispatchSeqByTenant.delete(tenantId);
      }
    }
  }

  private enforceMaxTrackedTenants(): void {
    if (this.jobsByTenant.size <= this.maxTrackedTenants) {
      return;
    }

    for (const tenantId of this.jobsByTenant.keys()) {
      if (this.jobsByTenant.size <= this.maxTrackedTenants) {
        break;
      }
      if (this.activeCountByTenant.has(tenantId) || this.pendingByTenant.has(tenantId)) {
        continue;
      }
      this.jobsByTenant.delete(tenantId);
      this.lastDispatchSeqByTenant.delete(tenantId);
    }
  }
}
