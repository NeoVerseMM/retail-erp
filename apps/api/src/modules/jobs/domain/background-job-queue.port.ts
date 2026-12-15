import type {
  BackgroundJob,
  BackgroundJobStatus,
  BackgroundJobType,
} from "./background-job.entity.js";

export const BACKGROUND_JOB_QUEUE_PORT = Symbol("BACKGROUND_JOB_QUEUE_PORT");

export type BackgroundJobHandler = (
  job: BackgroundJob,
) => Promise<Readonly<Record<string, unknown>>>;

export interface EnqueueBackgroundJobInput {
  readonly id: string;
  readonly tenantId: string;
  readonly jobType: BackgroundJobType;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly requestedById: string;
  readonly handler: BackgroundJobHandler;
  readonly onSettled?: (job: BackgroundJob) => Promise<void> | void;
}

export interface ListBackgroundJobsFilter {
  readonly tenantId: string;
  readonly status?: BackgroundJobStatus;
  readonly jobType?: BackgroundJobType;
  readonly allowedJobTypes?: ReadonlySet<BackgroundJobType>;
  readonly predicate?: (job: BackgroundJob) => boolean;
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
}

export interface ListBackgroundJobsResult {
  readonly items: readonly BackgroundJob[];
  readonly totalItems: number;
}

export type CancelBackgroundJobResult =
  | { readonly outcome: "CANCELLED"; readonly job: BackgroundJob }
  | { readonly outcome: "NOT_FOUND" }
  | { readonly outcome: "NOT_CANCELLABLE"; readonly job: BackgroundJob };

export interface QueueRuntimeStats {
  readonly activeGlobal: number;
  readonly maxConcurrentGlobal: number;
  readonly maxConcurrentPerTenant: number;
  readonly maxQueuedPerTenant: number;
  readonly queuedGlobal: number;
  readonly activeTenants: number;
}

/**
 * Port abstraction for fair per-tenant background job execution.
 * Decouples application/presentation layers from the concrete queue transport
 * so a Redis/BullMQ adapter can replace the in-memory fair queue without changes upstream.
 */
export interface BackgroundJobQueuePort {
  enqueue(input: EnqueueBackgroundJobInput): Promise<BackgroundJob>;
  getByIdForTenant(tenantId: string, jobId: string): Promise<BackgroundJob | null>;
  listForTenant(filter: ListBackgroundJobsFilter): Promise<ListBackgroundJobsResult>;
  cancelForTenant(tenantId: string, jobId: string): Promise<CancelBackgroundJobResult>;
  getStats(): QueueRuntimeStats;
}
