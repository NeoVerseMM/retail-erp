import { Inject, Injectable, Logger } from "@nestjs/common";
import type { PaginatedResponse } from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import { buildPaginationMeta } from "../../../common/application/pagination.helper.js";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import {
  UNIT_OF_WORK_PORT,
  type UnitOfWorkPort,
} from "../../../common/application/unit-of-work.port.js";
import {
  assertBranchAccess,
  hasBranchPermission,
  narrowPrincipalForRoutePermissions,
  resolveScopedBranchFilter,
} from "../../../common/domain/branch-scope.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import { ImportsService } from "../../imports/application/imports.service.js";
import { LoyaltyService } from "../../loyalty/application/loyalty.service.js";
import { ReportsService } from "../../reports/application/reports.service.js";
import {
  BACKGROUND_JOB_TYPES,
  type BackgroundJob,
  type BackgroundJobStatus,
  type BackgroundJobType,
  type ImportCommitJobPayload,
  type LoyaltyExpirySweepJobPayload,
  REPORT_EXPORT_FORMATS,
  REPORT_EXPORT_KINDS,
  type ReportExportFormat,
  type ReportExportJobPayload,
  type ReportExportKind,
} from "../domain/background-job.entity.js";
import {
  BACKGROUND_JOB_QUEUE_PORT,
  type BackgroundJobQueuePort,
} from "../domain/background-job-queue.port.js";
import { formatReportExportResult } from "../domain/report-export-formatter.js";

const UUID_PATTERN = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const ISO_DATE_PATTERN = /^\d{4}-\d{2}-\d{2}$/;

const IMPORT_WRITE_PERMISSIONS = [
  "products.write",
  "inventory.adjust",
  "customers.write",
  "invoices.finalize",
] as const;

const REPORT_EXPORT_ALLOWED_KEYS = new Set<string>([
  "reportType",
  "format",
  "branchId",
  "categoryId",
  "fromDate",
  "toDate",
  "asOfDate",
  "includeHistorical",
  "horizonDays",
  "lowStockOnly",
  "search",
  "page",
  "limit",
]);

const IMPORT_COMMIT_ALLOWED_KEYS = new Set<string>(["importBatchId", "idempotencyKey"]);
const LOYALTY_SWEEP_ALLOWED_KEYS = new Set<string>(["reason"]);

export interface SerializedBackgroundJob {
  readonly id: string;
  readonly tenantId: string;
  readonly jobType: BackgroundJobType;
  readonly status: BackgroundJobStatus;
  readonly payload: Readonly<Record<string, unknown>>;
  readonly result: Readonly<Record<string, unknown>> | null;
  readonly errorCode: string | null;
  readonly errorMessage: string | null;
  readonly requestedById: string;
  readonly createdAt: string;
  readonly startedAt: string | null;
  readonly completedAt: string | null;
}

export interface EnqueueJobCommand {
  readonly jobType: BackgroundJobType;
  readonly payload?: Readonly<Record<string, unknown>>;
}

export interface ListJobsCommand {
  readonly page: number;
  readonly limit: number;
  readonly sortOrder: "asc" | "desc";
  readonly status?: BackgroundJobStatus;
  readonly jobType?: BackgroundJobType;
}

function serializeJob(job: BackgroundJob): SerializedBackgroundJob {
  return {
    id: job.id,
    tenantId: job.tenantId,
    jobType: job.jobType,
    status: job.status,
    payload: { ...job.payload },
    result: job.result ? { ...job.result } : null,
    errorCode: job.errorCode,
    errorMessage: job.errorMessage,
    requestedById: job.requestedById,
    createdAt: job.createdAt.toISOString(),
    startedAt: job.startedAt?.toISOString() ?? null,
    completedAt: job.completedAt?.toISOString() ?? null,
  };
}

function canExecuteJobType(principal: StaffTenantContext, jobType: BackgroundJobType): boolean {
  if (principal.isOwner) {
    return true;
  }
  switch (jobType) {
    case "REPORT_EXPORT":
      return principal.permissions.includes("reports.read");
    case "LOYALTY_EXPIRY_SWEEP":
      return principal.permissions.includes("loyalty.manage");
    case "IMPORT_COMMIT":
      return IMPORT_WRITE_PERMISSIONS.some((perm) => principal.permissions.includes(perm));
  }
}

function assertExecutePermissionForJobType(
  principal: StaffTenantContext,
  jobType: BackgroundJobType,
): void {
  if (canExecuteJobType(principal, jobType)) {
    return;
  }
  const requirementDescription =
    jobType === "REPORT_EXPORT"
      ? '"reports.read"'
      : jobType === "LOYALTY_EXPIRY_SWEEP"
        ? '"loyalty.manage"'
        : 'one of ("products.write", "inventory.adjust", "customers.write", "invoices.finalize")';

  throw new ForbiddenDomainError(
    `Missing required permission ${requirementDescription} for ${jobType} background jobs.`,
    "INSUFFICIENT_PERMISSIONS",
  );
}

function hasUnrestrictedScopeForPermission(
  principal: StaffTenantContext,
  permission: string,
): boolean {
  if (principal.isOwner) {
    return true;
  }
  if (!principal.permissions.includes(permission)) {
    return false;
  }
  const filter = resolveScopedBranchFilter(principal, undefined, permission);
  return filter.allowedBranchIds === undefined;
}

function canReadJobType(principal: StaffTenantContext, jobType: BackgroundJobType): boolean {
  if (principal.isOwner) {
    return true;
  }
  switch (jobType) {
    case "REPORT_EXPORT":
      return principal.permissions.includes("reports.read");
    case "LOYALTY_EXPIRY_SWEEP":
      return principal.permissions.includes("loyalty.manage");
    case "IMPORT_COMMIT":
      return (
        principal.permissions.includes("settings.read") ||
        IMPORT_WRITE_PERMISSIONS.some((perm) => principal.permissions.includes(perm))
      );
  }
}

function resolveAllowedReadJobTypes(principal: StaffTenantContext): Set<BackgroundJobType> {
  const allowed = new Set<BackgroundJobType>();
  for (const jobType of BACKGROUND_JOB_TYPES) {
    if (canReadJobType(principal, jobType)) {
      allowed.add(jobType);
    }
  }
  if (allowed.size === 0) {
    throw new ForbiddenDomainError(
      "You do not have permission to access background jobs.",
      "INSUFFICIENT_PERMISSIONS",
    );
  }
  return allowed;
}

function canAccessJobInScope(
  principal: StaffTenantContext,
  job: BackgroundJob,
  mode: "READ" | "CANCEL",
): boolean {
  if (principal.isOwner) {
    return true;
  }

  const hasJobTypePerm =
    mode === "READ"
      ? canReadJobType(principal, job.jobType)
      : canExecuteJobType(principal, job.jobType);
  if (!hasJobTypePerm) {
    return false;
  }

  if (job.jobType === "REPORT_EXPORT") {
    const jobBranchId =
      typeof job.payload["branchId"] === "string" ? job.payload["branchId"] : undefined;
    if (jobBranchId !== undefined && !hasBranchPermission(principal, jobBranchId, "reports.read")) {
      return false;
    }
    if (hasUnrestrictedScopeForPermission(principal, "reports.read")) {
      return true;
    }
    const filter = resolveScopedBranchFilter(principal, undefined, "reports.read");
    if (filter.allowedBranchIds !== undefined && filter.allowedBranchIds.length === 0) {
      return false;
    }
    return job.requestedById === principal.actorId;
  }

  if (job.jobType === "LOYALTY_EXPIRY_SWEEP") {
    if (hasUnrestrictedScopeForPermission(principal, "loyalty.manage")) {
      return true;
    }
    return job.requestedById === principal.actorId;
  }

  // IMPORT_COMMIT
  if (mode === "READ") {
    if (hasUnrestrictedScopeForPermission(principal, "settings.read")) {
      return true;
    }
    return job.requestedById === principal.actorId;
  }

  if (
    hasUnrestrictedScopeForPermission(principal, "settings.read") &&
    IMPORT_WRITE_PERMISSIONS.every((perm) => hasUnrestrictedScopeForPermission(principal, perm))
  ) {
    return true;
  }
  return job.requestedById === principal.actorId;
}

function assertJobAccessInScope(
  principal: StaffTenantContext,
  job: BackgroundJob,
  mode: "READ" | "CANCEL",
): void {
  if (canAccessJobInScope(principal, job, mode)) {
    return;
  }
  if (job.jobType === "REPORT_EXPORT") {
    const jobBranchId =
      typeof job.payload["branchId"] === "string" ? job.payload["branchId"] : undefined;
    if (jobBranchId !== undefined && !hasBranchPermission(principal, jobBranchId, "reports.read")) {
      throw new ForbiddenDomainError(
        "You do not have access to the requested branch.",
        "BRANCH_ACCESS_DENIED",
      );
    }
  }
  throw new ForbiddenDomainError(
    `Missing required permission or scope to ${mode === "READ" ? "view" : "cancel"} this ${job.jobType} background job.`,
    "INSUFFICIENT_PERMISSIONS",
  );
}

function clonePrincipalForExecution(
  principal: StaffTenantContext,
  jobType: BackgroundJobType,
): StaffTenantContext {
  const baseClone: StaffTenantContext = {
    ...principal,
    permissions: [...principal.permissions],
    ...(principal.allowedBranchIds ? { allowedBranchIds: [...principal.allowedBranchIds] } : {}),
    ...(principal.membershipAllowedBranchIds
      ? { membershipAllowedBranchIds: [...principal.membershipAllowedBranchIds] }
      : {}),
    ...(principal.tenantWidePermissions
      ? { tenantWidePermissions: [...principal.tenantWidePermissions] }
      : {}),
    ...(principal.branchPermissions
      ? {
          branchPermissions: Object.fromEntries(
            Object.entries(principal.branchPermissions).map(([branchId, perms]) => [
              branchId,
              [...perms],
            ]),
          ),
        }
      : {}),
  };

  if (jobType === "REPORT_EXPORT") {
    return Object.freeze(narrowPrincipalForRoutePermissions(baseClone, ["reports.read"]));
  }
  if (jobType === "LOYALTY_EXPIRY_SWEEP") {
    return Object.freeze(narrowPrincipalForRoutePermissions(baseClone, ["loyalty.manage"]));
  }
  return Object.freeze(baseClone);
}

function assertOnlyAllowedKeys(
  rawPayload: Readonly<Record<string, unknown>>,
  allowedKeys: ReadonlySet<string>,
  jobType: BackgroundJobType,
): void {
  const disallowedKeys = Object.keys(rawPayload).filter(
    (key) => rawPayload[key] !== undefined && !allowedKeys.has(key),
  );
  if (disallowedKeys.length > 0) {
    throw new ValidationDomainError(
      `Unsupported payload field(s) for ${jobType}: ${disallowedKeys.join(", ")}.`,
      "INVALID_JOB_PAYLOAD",
    );
  }
}

function parseOptionalUuid(value: unknown, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !UUID_PATTERN.test(value)) {
    throw new ValidationDomainError(`${field} must be a valid UUID.`, "INVALID_JOB_PAYLOAD");
  }
  return value;
}

function parseOptionalIsoDate(value: unknown, field: string): string | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "string" || !ISO_DATE_PATTERN.test(value)) {
    throw new ValidationDomainError(
      `${field} must be formatted as YYYY-MM-DD.`,
      "INVALID_JOB_PAYLOAD",
    );
  }
  return value;
}

function parseOptionalBoolean(value: unknown, field: string): boolean | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "boolean") {
    throw new ValidationDomainError(`${field} must be a boolean.`, "INVALID_JOB_PAYLOAD");
  }
  return value;
}

function parseOptionalBoundedInt(
  value: unknown,
  field: string,
  min: number,
  max: number,
): number | undefined {
  if (value === undefined) {
    return undefined;
  }
  if (typeof value !== "number" || !Number.isInteger(value) || value < min || value > max) {
    throw new ValidationDomainError(
      `${field} must be an integer between ${min} and ${max}.`,
      "INVALID_JOB_PAYLOAD",
    );
  }
  return value;
}

function normalizeReportExportPayload(
  rawPayload: Readonly<Record<string, unknown>>,
): ReportExportJobPayload {
  assertOnlyAllowedKeys(rawPayload, REPORT_EXPORT_ALLOWED_KEYS, "REPORT_EXPORT");

  const reportTypeRaw = rawPayload["reportType"];
  if (
    typeof reportTypeRaw !== "string" ||
    !(REPORT_EXPORT_KINDS as readonly string[]).includes(reportTypeRaw)
  ) {
    throw new ValidationDomainError(
      `payload.reportType must be one of: ${REPORT_EXPORT_KINDS.join(", ")}.`,
      "INVALID_JOB_PAYLOAD",
    );
  }

  const formatRaw = rawPayload["format"] ?? "JSON";
  if (
    typeof formatRaw !== "string" ||
    !(REPORT_EXPORT_FORMATS as readonly string[]).includes(formatRaw)
  ) {
    throw new ValidationDomainError(
      `payload.format must be one of: ${REPORT_EXPORT_FORMATS.join(", ")}.`,
      "INVALID_JOB_PAYLOAD",
    );
  }

  const branchId = parseOptionalUuid(rawPayload["branchId"], "payload.branchId");
  const categoryId = parseOptionalUuid(rawPayload["categoryId"], "payload.categoryId");
  const fromDate = parseOptionalIsoDate(rawPayload["fromDate"], "payload.fromDate");
  const toDate = parseOptionalIsoDate(rawPayload["toDate"], "payload.toDate");
  const asOfDate = parseOptionalIsoDate(rawPayload["asOfDate"], "payload.asOfDate");
  const includeHistorical = parseOptionalBoolean(
    rawPayload["includeHistorical"],
    "payload.includeHistorical",
  );
  const lowStockOnly = parseOptionalBoolean(rawPayload["lowStockOnly"], "payload.lowStockOnly");
  const horizonDays = parseOptionalBoundedInt(
    rawPayload["horizonDays"],
    "payload.horizonDays",
    1,
    365,
  );
  const page = parseOptionalBoundedInt(rawPayload["page"], "payload.page", 1, 10000);
  const limit = parseOptionalBoundedInt(rawPayload["limit"], "payload.limit", 1, 100);

  let search: string | undefined;
  if (rawPayload["search"] !== undefined) {
    if (typeof rawPayload["search"] !== "string" || rawPayload["search"].trim().length > 100) {
      throw new ValidationDomainError(
        "payload.search must be a string up to 100 characters.",
        "INVALID_JOB_PAYLOAD",
      );
    }
    const trimmed = rawPayload["search"].trim();
    if (trimmed.length > 0) {
      search = trimmed;
    }
  }

  return {
    reportType: reportTypeRaw as ReportExportKind,
    format: formatRaw as ReportExportFormat,
    ...(branchId !== undefined ? { branchId } : {}),
    ...(categoryId !== undefined ? { categoryId } : {}),
    ...(fromDate !== undefined ? { fromDate } : {}),
    ...(toDate !== undefined ? { toDate } : {}),
    ...(asOfDate !== undefined ? { asOfDate } : {}),
    ...(includeHistorical !== undefined ? { includeHistorical } : {}),
    ...(horizonDays !== undefined ? { horizonDays } : {}),
    ...(lowStockOnly !== undefined ? { lowStockOnly } : {}),
    ...(search !== undefined ? { search } : {}),
    ...(page !== undefined ? { page } : {}),
    ...(limit !== undefined ? { limit } : {}),
  };
}

function normalizeImportCommitPayload(
  rawPayload: Readonly<Record<string, unknown>>,
): ImportCommitJobPayload {
  assertOnlyAllowedKeys(rawPayload, IMPORT_COMMIT_ALLOWED_KEYS, "IMPORT_COMMIT");

  const importBatchId = parseOptionalUuid(rawPayload["importBatchId"], "payload.importBatchId");
  if (!importBatchId) {
    throw new ValidationDomainError(
      "payload.importBatchId is required for IMPORT_COMMIT jobs.",
      "INVALID_JOB_PAYLOAD",
    );
  }

  let idempotencyKey: string | undefined;
  if (rawPayload["idempotencyKey"] !== undefined) {
    if (typeof rawPayload["idempotencyKey"] !== "string") {
      throw new ValidationDomainError(
        "payload.idempotencyKey must be a string.",
        "INVALID_JOB_PAYLOAD",
      );
    }
    const trimmed = rawPayload["idempotencyKey"].trim();
    if (trimmed.length === 0 || trimmed.length > 128) {
      throw new ValidationDomainError(
        "payload.idempotencyKey must be between 1 and 128 characters.",
        "INVALID_JOB_PAYLOAD",
      );
    }
    idempotencyKey = trimmed;
  }

  return {
    importBatchId,
    ...(idempotencyKey !== undefined ? { idempotencyKey } : {}),
  };
}

function normalizeLoyaltySweepPayload(
  rawPayload: Readonly<Record<string, unknown>>,
): LoyaltyExpirySweepJobPayload {
  assertOnlyAllowedKeys(rawPayload, LOYALTY_SWEEP_ALLOWED_KEYS, "LOYALTY_EXPIRY_SWEEP");

  let reason: string | undefined;
  if (rawPayload["reason"] !== undefined) {
    if (typeof rawPayload["reason"] !== "string" || rawPayload["reason"].trim().length > 255) {
      throw new ValidationDomainError(
        "payload.reason must be a string up to 255 characters.",
        "INVALID_JOB_PAYLOAD",
      );
    }
    const trimmed = rawPayload["reason"].trim();
    if (trimmed.length > 0) {
      reason = trimmed;
    }
  }

  return {
    ...(reason !== undefined ? { reason } : {}),
  };
}

@Injectable()
export class JobsService {
  private readonly logger = new Logger(JobsService.name);

  constructor(
    @Inject(BACKGROUND_JOB_QUEUE_PORT) private readonly jobQueue: BackgroundJobQueuePort,
    @Inject(UNIT_OF_WORK_PORT) private readonly unitOfWork: UnitOfWorkPort,
    private readonly reportsService: ReportsService,
    private readonly importsService: ImportsService,
    private readonly loyaltyService: LoyaltyService,
    private readonly auditLogs: AuditLogsFacade,
  ) {}

  async enqueueJob(
    principal: StaffTenantContext,
    command: EnqueueJobCommand,
  ): Promise<SerializedBackgroundJob> {
    assertExecutePermissionForJobType(principal, command.jobType);

    const rawPayload = command.payload ?? {};
    const executionPrincipal = clonePrincipalForExecution(principal, command.jobType);
    const jobId = uuidv7();

    let normalizedPayload: Readonly<Record<string, unknown>>;
    let handler: (job: BackgroundJob) => Promise<Readonly<Record<string, unknown>>>;

    if (command.jobType === "REPORT_EXPORT") {
      const reportPayload = normalizeReportExportPayload(rawPayload);
      if (reportPayload.branchId) {
        assertBranchAccess(executionPrincipal, reportPayload.branchId, "reports.read");
      }
      normalizedPayload = { ...reportPayload };
      handler = (job) =>
        this.runWithIsolatedTenantContext(job, executionPrincipal, () =>
          this.executeReportExport(executionPrincipal, reportPayload),
        );
    } else if (command.jobType === "IMPORT_COMMIT") {
      const importPayload = normalizeImportCommitPayload(rawPayload);
      normalizedPayload = { ...importPayload };
      handler = (job) =>
        this.runWithIsolatedTenantContext(job, executionPrincipal, () =>
          this.executeImportCommit(executionPrincipal, job.id, importPayload),
        );
    } else {
      const sweepPayload = normalizeLoyaltySweepPayload(rawPayload);
      normalizedPayload = { ...sweepPayload };
      handler = (job) =>
        this.runWithIsolatedTenantContext(job, executionPrincipal, () =>
          this.executeLoyaltyExpirySweep(executionPrincipal),
        );
    }

    const job = await this.jobQueue.enqueue({
      id: jobId,
      tenantId: principal.tenantId,
      jobType: command.jobType,
      payload: normalizedPayload,
      requestedById: principal.actorId,
      handler,
      onSettled: async (settledJob) => {
        await this.recordJobAuditSafely(executionPrincipal, {
          action:
            settledJob.status === "COMPLETED"
              ? "BACKGROUND_JOB_COMPLETED"
              : "BACKGROUND_JOB_FAILED",
          entityId: settledJob.id,
          newValues: {
            jobType: settledJob.jobType,
            status: settledJob.status,
            errorCode: settledJob.errorCode,
            startedAt: settledJob.startedAt?.toISOString() ?? null,
            completedAt: settledJob.completedAt?.toISOString() ?? null,
          },
        });
      },
    });

    await this.recordJobAuditSafely(principal, {
      action: "BACKGROUND_JOB_ENQUEUED",
      entityId: job.id,
      newValues: {
        jobType: job.jobType,
        status: job.status,
        payload: job.payload,
      },
    });

    return serializeJob(job);
  }

  async listJobs(
    principal: StaffTenantContext,
    command: ListJobsCommand,
  ): Promise<PaginatedResponse<SerializedBackgroundJob>> {
    const allowedJobTypes = resolveAllowedReadJobTypes(principal);
    if (command.jobType && !allowedJobTypes.has(command.jobType)) {
      throw new ForbiddenDomainError(
        `Missing required permission to list ${command.jobType} background jobs.`,
        "INSUFFICIENT_PERMISSIONS",
      );
    }

    const result = await this.jobQueue.listForTenant({
      tenantId: principal.tenantId,
      status: command.status,
      jobType: command.jobType,
      allowedJobTypes,
      predicate: (job) => canAccessJobInScope(principal, job, "READ"),
      page: command.page,
      limit: command.limit,
      sortOrder: command.sortOrder,
    });

    return {
      data: result.items.map(serializeJob),
      meta: buildPaginationMeta(command.page, command.limit, result.totalItems),
    };
  }

  async getJob(principal: StaffTenantContext, jobId: string): Promise<SerializedBackgroundJob> {
    const allowedJobTypes = resolveAllowedReadJobTypes(principal);
    const job = await this.jobQueue.getByIdForTenant(principal.tenantId, jobId);
    if (!job) {
      throw new NotFoundDomainError(`Background job "${jobId}" not found.`, "JOB_NOT_FOUND");
    }
    if (!allowedJobTypes.has(job.jobType)) {
      throw new ForbiddenDomainError(
        `Missing required permission to view ${job.jobType} background jobs.`,
        "INSUFFICIENT_PERMISSIONS",
      );
    }
    assertJobAccessInScope(principal, job, "READ");
    return serializeJob(job);
  }

  async cancelJob(principal: StaffTenantContext, jobId: string): Promise<SerializedBackgroundJob> {
    resolveAllowedReadJobTypes(principal);
    const existing = await this.jobQueue.getByIdForTenant(principal.tenantId, jobId);
    if (!existing) {
      throw new NotFoundDomainError(`Background job "${jobId}" not found.`, "JOB_NOT_FOUND");
    }

    assertExecutePermissionForJobType(principal, existing.jobType);
    assertJobAccessInScope(principal, existing, "CANCEL");

    const cancelResult = await this.jobQueue.cancelForTenant(principal.tenantId, jobId);
    if (cancelResult.outcome === "NOT_FOUND") {
      throw new NotFoundDomainError(`Background job "${jobId}" not found.`, "JOB_NOT_FOUND");
    }
    if (cancelResult.outcome === "NOT_CANCELLABLE") {
      throw new ConflictDomainError(
        `Background job "${jobId}" cannot be cancelled while in status ${cancelResult.job.status}.`,
        "JOB_NOT_CANCELLABLE",
      );
    }

    await this.recordJobAuditSafely(principal, {
      action: "BACKGROUND_JOB_CANCELLED",
      entityId: cancelResult.job.id,
      oldValues: { status: "QUEUED" },
      newValues: { status: cancelResult.job.status, jobType: cancelResult.job.jobType },
    });

    return serializeJob(cancelResult.job);
  }

  private async runWithIsolatedTenantContext<T>(
    job: BackgroundJob,
    principal: StaffTenantContext,
    work: () => Promise<T>,
  ): Promise<T> {
    if (job.tenantId !== principal.tenantId) {
      throw new ForbiddenDomainError(
        "Background job tenant context mismatch.",
        "TENANT_CONTEXT_MISMATCH",
      );
    }
    return requestCorrelationStorage.run({ requestId: principal.requestId }, work);
  }

  private async executeReportExport(
    principal: StaffTenantContext,
    payload: ReportExportJobPayload,
  ): Promise<Readonly<Record<string, unknown>>> {
    let rawReport: unknown;

    switch (payload.reportType) {
      case "sales-summary":
        rawReport = await this.reportsService.getSalesSummary(principal, {
          branchId: payload.branchId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "inventory-valuation":
        rawReport = await this.reportsService.getInventoryValuation(principal, {
          branchId: payload.branchId,
          categoryId: payload.categoryId,
          lowStockOnly: payload.lowStockOnly,
          search: payload.search,
          page: payload.page ?? 1,
          limit: payload.limit ?? 100,
        });
        break;
      case "ar-aging":
        rawReport = await this.reportsService.getArAging(principal, {
          branchId: payload.branchId,
          asOfDate: payload.asOfDate,
          includeHistorical: payload.includeHistorical,
        });
        break;
      case "ap-aging":
        rawReport = await this.reportsService.getApAging(principal, {
          branchId: payload.branchId,
          asOfDate: payload.asOfDate,
        });
        break;
      case "expense-summary":
        rawReport = await this.reportsService.getExpensesReport(principal, {
          branchId: payload.branchId,
          categoryId: payload.categoryId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "supplier-dues":
        rawReport = await this.reportsService.getSupplierDues(principal, {
          branchId: payload.branchId,
          asOfDate: payload.asOfDate,
          horizonDays: payload.horizonDays,
        });
        break;
      case "loyalty":
        rawReport = await this.reportsService.getLoyaltyReport(principal, {
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "profit-loss":
        rawReport = await this.reportsService.getProfitLoss(principal, {
          branchId: payload.branchId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "purchases-summary":
        rawReport = await this.reportsService.getPurchasesSummary(principal, {
          branchId: payload.branchId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "cash-flow":
        rawReport = await this.reportsService.getCashFlow(principal, {
          branchId: payload.branchId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
      case "stock-movements":
        rawReport = await this.reportsService.getStockMovements(principal, {
          branchId: payload.branchId,
          categoryId: payload.categoryId,
          fromDate: payload.fromDate,
          toDate: payload.toDate,
        });
        break;
    }

    const formatted = formatReportExportResult(payload.reportType, payload.format, rawReport);
    return { ...formatted };
  }

  private async executeImportCommit(
    principal: StaffTenantContext,
    jobId: string,
    payload: ImportCommitJobPayload,
  ): Promise<Readonly<Record<string, unknown>>> {
    const idempotencyKey = payload.idempotencyKey ?? `job:${jobId}`;
    const execution = await this.importsService.commitImport(
      principal,
      idempotencyKey,
      payload.importBatchId,
    );
    return {
      batch: execution.data.batch,
      appliedCount: execution.data.appliedCount,
      replayed: execution.replayed,
    };
  }

  private async executeLoyaltyExpirySweep(
    principal: StaffTenantContext,
  ): Promise<Readonly<Record<string, unknown>>> {
    const result = await this.loyaltyService.runExpirySweep(principal);
    return {
      accountsSwept: result.accountsSwept,
      pointsExpired: result.pointsExpired,
    };
  }

  private async recordJobAuditSafely(
    principal: StaffTenantContext,
    input: {
      readonly action: string;
      readonly entityId: string;
      readonly oldValues?: Record<string, unknown> | null;
      readonly newValues?: Record<string, unknown> | null;
    },
  ): Promise<void> {
    try {
      await requestCorrelationStorage.run({ requestId: principal.requestId }, () =>
        this.unitOfWork.runInTenantTransaction(principal, async () => {
          await this.auditLogs.recordInCurrentTx({
            tenantId: principal.tenantId,
            actorId: principal.actorId,
            actorType: "STAFF",
            action: input.action,
            entityType: "background_jobs",
            entityId: input.entityId,
            oldValues: input.oldValues ?? null,
            newValues: input.newValues ?? null,
            requestId: principal.requestId,
          });
        }),
      );
    } catch (error) {
      this.logger.warn(
        `Failed to record background job audit log [tenantId=${principal.tenantId}, jobId=${input.entityId}, action=${input.action}]: ${
          error instanceof Error ? error.message : String(error)
        }`,
      );
    }
  }
}
