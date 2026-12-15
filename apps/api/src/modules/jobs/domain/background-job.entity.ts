import { DomainError } from "../../../common/domain/domain-error.js";

export const BACKGROUND_JOB_TYPES = [
  "REPORT_EXPORT",
  "IMPORT_COMMIT",
  "LOYALTY_EXPIRY_SWEEP",
] as const;
export type BackgroundJobType = (typeof BACKGROUND_JOB_TYPES)[number];

export const BACKGROUND_JOB_STATUSES = [
  "QUEUED",
  "RUNNING",
  "COMPLETED",
  "FAILED",
  "CANCELLED",
] as const;
export type BackgroundJobStatus = (typeof BACKGROUND_JOB_STATUSES)[number];

export const REPORT_EXPORT_KINDS = [
  "sales-summary",
  "inventory-valuation",
  "ar-aging",
  "ap-aging",
  "expense-summary",
  "supplier-dues",
  "loyalty",
  "profit-loss",
  "purchases-summary",
  "cash-flow",
  "stock-movements",
] as const;
export type ReportExportKind = (typeof REPORT_EXPORT_KINDS)[number];

export const REPORT_EXPORT_FORMATS = ["JSON", "CSV"] as const;
export type ReportExportFormat = (typeof REPORT_EXPORT_FORMATS)[number];

export interface ReportExportJobPayload {
  readonly reportType: ReportExportKind;
  readonly format: ReportExportFormat;
  readonly branchId?: string;
  readonly categoryId?: string;
  readonly fromDate?: string;
  readonly toDate?: string;
  readonly asOfDate?: string;
  readonly includeHistorical?: boolean;
  readonly horizonDays?: number;
  readonly lowStockOnly?: boolean;
  readonly search?: string;
  readonly page?: number;
  readonly limit?: number;
}

export interface ImportCommitJobPayload {
  readonly importBatchId: string;
  readonly idempotencyKey?: string;
}

export interface LoyaltyExpirySweepJobPayload {
  readonly reason?: string;
}

export interface BackgroundJob {
  readonly id: string;
  readonly tenantId: string;
  readonly jobType: BackgroundJobType;
  readonly status: BackgroundJobStatus;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly result: Readonly<Record<string, unknown>> | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly requestedById: string;
  readonly createdAt: Date;
  readonly startedAt: Date | null;
  readonly completedAt: Date | null;
}

export function isTerminalJobStatus(status: BackgroundJobStatus): boolean {
  return status === "COMPLETED" || status === "FAILED" || status === "CANCELLED";
}

export function canCancelJobStatus(status: BackgroundJobStatus): boolean {
  return status === "QUEUED";
}

export class TenantJobQueueLimitExceededError extends DomainError {
  readonly code = "TENANT_JOB_QUEUE_LIMIT_EXCEEDED";
  readonly statusCode = 429;

  constructor(maxQueuedPerTenant: number) {
    super(
      `Tenant background job queue limit exceeded (max ${maxQueuedPerTenant} pending jobs). Wait for existing jobs to complete before enqueueing more.`,
    );
  }
}
