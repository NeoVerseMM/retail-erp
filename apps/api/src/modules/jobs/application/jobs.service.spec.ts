import { afterEach, describe, expect, it, vi } from "vitest";
import { requestCorrelationStorage } from "../../../common/application/request-context.store.js";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { ImportsService } from "../../imports/application/imports.service.js";
import type { LoyaltyService } from "../../loyalty/application/loyalty.service.js";
import type { ReportsService } from "../../reports/application/reports.service.js";
import { FairTenantJobQueueService } from "../infrastructure/fair-tenant-job-queue.service.js";
import { JobsService } from "./jobs.service.js";

const TENANT_A_ID = "01930000-0000-7000-8000-00000000000a";
const TENANT_B_ID = "01930000-0000-7000-8000-00000000000b";
const BRANCH_A1_ID = "01930000-0000-7000-8000-000000000a01";
const BRANCH_A2_ID = "01930000-0000-7000-8000-000000000a02";
const IMPORT_BATCH_ID = "01930000-0000-7000-8000-000000000111";

function createPrincipal(
  overrides: Partial<StaffTenantContext> & { readonly tenantId: string },
): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    actorId: "01930000-0000-7000-8000-000000000901",
    membershipId: "01930000-0000-7000-8000-000000000902",
    permissions: ["reports.read", "products.write", "loyalty.manage", "settings.read"],
    requestId: "req-jobs-001",
    ...overrides,
  };
}

function flushTurn(): Promise<void> {
  return new Promise((resolve) => setImmediate(resolve));
}

async function waitUntilSettled(
  service: JobsService,
  principal: StaffTenantContext,
  jobId: string,
): Promise<Awaited<ReturnType<JobsService["getJob"]>>> {
  for (let i = 0; i < 40; i += 1) {
    const job = await service.getJob(principal, jobId);
    if (job.status === "COMPLETED" || job.status === "FAILED" || job.status === "CANCELLED") {
      return job;
    }
    await flushTurn();
  }
  throw new Error(`Timed out waiting for job ${jobId} to settle.`);
}

describe("JobsService — Handlers, Permissions, Cancellation & Cross-Tenant Isolation", () => {
  const queuesToDispose: FairTenantJobQueueService[] = [];

  function createHarness(queueOptions?: {
    readonly maxConcurrentPerTenant?: number;
    readonly maxConcurrentGlobal?: number;
    readonly maxQueuedPerTenant?: number;
  }) {
    const queue = new FairTenantJobQueueService(undefined, queueOptions);
    queuesToDispose.push(queue);

    const unitOfWorkCalls: Array<{ readonly tenantId: string; readonly requestId: string }> = [];
    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work) {
        unitOfWorkCalls.push({ tenantId: ctx.tenantId, requestId: ctx.requestId });
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };

    const reportsService = {
      getSalesSummary: vi.fn().mockResolvedValue({
        currency: "MMK",
        currencyScale: 0,
        fromDate: "2026-11-01",
        toDate: "2026-11-30",
        summary: { netSalesTotal: "120000.00", invoiceCount: 4 },
        dailySeries: [{ date: "2026-11-01", invoiceCount: 4, netSalesTotal: "120000.00" }],
      }),
      getInventoryValuation: vi.fn().mockResolvedValue({
        currency: "MMK",
        currencyScale: 0,
        summary: { totalSkus: 2, totalInventoryValue: "50000.00" },
        data: [{ sku: "SKU-1", productName: "Cable", stockValue: "50000.00" }],
        meta: {
          page: 1,
          limit: 100,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      }),
      getArAging: vi.fn().mockResolvedValue({
        currency: "MMK",
        currencyScale: 0,
        asOfDate: "2026-11-30",
        summary: { totalOutstanding: "15000.00" },
        customers: [{ customerCode: "C01", customerName: "Kyaw", totalOutstanding: "15000.00" }],
      }),
      getApAging: vi.fn().mockResolvedValue({
        currency: "MMK",
        currencyScale: 0,
        asOfDate: "2026-11-30",
        summary: { totalOutstanding: "8000.00" },
        suppliers: [{ supplierCode: "S01", supplierName: "Apex", totalOutstanding: "8000.00" }],
      }),
      getExpensesReport: vi.fn().mockResolvedValue({
        currency: "MMK",
        currencyScale: 0,
        fromDate: "2026-11-01",
        toDate: "2026-11-30",
        summary: { totalAmount: "4500.00", postedCount: 2 },
        byCategory: [{ categoryName: "Rent", totalAmount: "4500.00" }],
      }),
    } as unknown as ReportsService;

    const importsService = {
      commitImport: vi.fn().mockResolvedValue({
        replayed: false,
        statusCode: 200,
        data: {
          batch: { id: IMPORT_BATCH_ID, importType: "PRODUCTS", status: "COMMITTED" },
          appliedCount: 42,
        },
      }),
    } as unknown as ImportsService;

    const loyaltyService = {
      runExpirySweep: vi.fn().mockResolvedValue({
        accountsSwept: 7,
        pointsExpired: "320.0000",
      }),
    } as unknown as LoyaltyService;

    const auditLogs = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const service = new JobsService(
      queue,
      unitOfWork,
      reportsService,
      importsService,
      loyaltyService,
      auditLogs,
    );

    return {
      service,
      queue,
      unitOfWorkCalls,
      reportsService,
      importsService,
      loyaltyService,
      auditLogs,
    };
  }

  afterEach(() => {
    while (queuesToDispose.length > 0) {
      queuesToDispose.pop()?.onModuleDestroy();
    }
  });

  it("executes REPORT_EXPORT (JSON & CSV), IMPORT_COMMIT, and LOYALTY_EXPIRY_SWEEP strictly in originating tenant context and records audit logs", async () => {
    const { service, reportsService, importsService, loyaltyService, auditLogs } = createHarness();
    const principalA = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a99",
      requestId: "req-tenant-a",
      allowedBranchIds: [BRANCH_A1_ID],
    });

    let observedRequestIdInReport: string | undefined;
    vi.mocked(reportsService.getSalesSummary).mockImplementationOnce(async (ctx) => {
      observedRequestIdInReport = requestCorrelationStorage.getStore()?.requestId;
      expect(ctx.tenantId).toBe(TENANT_A_ID);
      expect(ctx.allowedBranchIds).toEqual([BRANCH_A1_ID]);
      return {
        currency: "MMK",
        currencyScale: 0,
        fromDate: "2026-11-01",
        toDate: "2026-11-30",
        summary: { netSalesTotal: "120000.00", invoiceCount: 4 },
        dailySeries: [{ date: "2026-11-01", invoiceCount: 4, netSalesTotal: "120000.00" }],
      } as never;
    });

    const reportJob = await service.enqueueJob(principalA, {
      jobType: "REPORT_EXPORT",
      payload: {
        reportType: "sales-summary",
        format: "CSV",
        branchId: BRANCH_A1_ID,
        fromDate: "2026-11-01",
        toDate: "2026-11-30",
      },
    });
    expect(reportJob.status).toBe("QUEUED");
    expect(reportJob.tenantId).toBe(TENANT_A_ID);
    expect(reportJob.id).toMatch(
      /^[0-9a-f]{8}-[0-9a-f]{4}-7[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/i,
    );

    const importJob = await service.enqueueJob(principalA, {
      jobType: "IMPORT_COMMIT",
      payload: {
        importBatchId: IMPORT_BATCH_ID,
        idempotencyKey: "idem-import-1",
      },
    });

    const loyaltyJob = await service.enqueueJob(principalA, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
      payload: { reason: "Nightly sweep" },
    });

    const settledReport = await waitUntilSettled(service, principalA, reportJob.id);
    const settledImport = await waitUntilSettled(service, principalA, importJob.id);
    const settledLoyalty = await waitUntilSettled(service, principalA, loyaltyJob.id);

    expect(observedRequestIdInReport).toBe("req-tenant-a");
    expect(settledReport.status).toBe("COMPLETED");
    expect(settledReport.result).toMatchObject({
      reportType: "sales-summary",
      format: "CSV",
      rowCount: 1,
    });
    expect(typeof settledReport.result?.["csv"]).toBe("string");

    expect(settledImport.status).toBe("COMPLETED");
    expect(settledImport.result).toMatchObject({ appliedCount: 42, replayed: false });
    expect(importsService.commitImport).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_A_ID, actorId: principalA.actorId }),
      "idem-import-1",
      IMPORT_BATCH_ID,
    );

    expect(settledLoyalty.status).toBe("COMPLETED");
    expect(settledLoyalty.result).toEqual({ accountsSwept: 7, pointsExpired: "320.0000" });
    expect(loyaltyService.runExpirySweep).toHaveBeenCalledWith(
      expect.objectContaining({ tenantId: TENANT_A_ID, actorId: principalA.actorId }),
    );

    // Wait a tick for async onSettled audit calls to complete.
    await flushTurn();
    const auditActions = vi
      .mocked(auditLogs.recordInCurrentTx)
      .mock.calls.map(([cmd]) => ({ tenantId: cmd.tenantId, action: cmd.action }));

    expect(auditActions.every((entry) => entry.tenantId === TENANT_A_ID)).toBe(true);
    expect(auditActions.filter((entry) => entry.action === "BACKGROUND_JOB_ENQUEUED")).toHaveLength(
      3,
    );
    expect(
      auditActions.filter((entry) => entry.action === "BACKGROUND_JOB_COMPLETED"),
    ).toHaveLength(3);
  });

  it("enforces strict cross-tenant isolation: Tenant B cannot list, get, or cancel Tenant A jobs (404), and concurrent handlers never cross tenants", async () => {
    const { service, loyaltyService } = createHarness();
    const tenantAOwner = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a00",
      isOwner: true,
    });
    const tenantBOwner = createPrincipal({
      tenantId: TENANT_B_ID,
      actorId: "01930000-0000-7000-8000-000000000b00",
      isOwner: true,
    });

    const observedTenants: string[] = [];
    vi.mocked(loyaltyService.runExpirySweep).mockImplementation(async (ctx) => {
      observedTenants.push(ctx.tenantId);
      return { accountsSwept: 1, pointsExpired: "10.0000" };
    });

    const jobA = await service.enqueueJob(tenantAOwner, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });

    // Cross-tenant GET must fail closed with 404 (never 403, never leaking existence).
    await expect(service.getJob(tenantBOwner, jobA.id)).rejects.toMatchObject({
      statusCode: 404,
      code: "JOB_NOT_FOUND",
    });

    // Cross-tenant CANCEL must fail closed with 404.
    await expect(service.cancelJob(tenantBOwner, jobA.id)).rejects.toMatchObject({
      statusCode: 404,
      code: "JOB_NOT_FOUND",
    });

    // Cross-tenant LIST must return zero items for Tenant B.
    const listB = await service.listJobs(tenantBOwner, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(listB.data).toEqual([]);
    expect(listB.meta.totalItems).toBe(0);

    // Tenant B enqueues its own job; both execute exclusively inside their respective tenant contexts.
    const jobB = await service.enqueueJob(tenantBOwner, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });
    await waitUntilSettled(service, tenantAOwner, jobA.id);
    await waitUntilSettled(service, tenantBOwner, jobB.id);

    expect(observedTenants.sort()).toEqual([TENANT_A_ID, TENANT_B_ID].sort());

    const listA = await service.listJobs(tenantAOwner, { page: 1, limit: 20, sortOrder: "desc" });
    expect(listA.data).toHaveLength(1);
    expect(listA.data[0]?.tenantId).toBe(TENANT_A_ID);

    const listBAfter = await service.listJobs(tenantBOwner, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(listBAfter.data).toHaveLength(1);
    expect(listBAfter.data[0]?.tenantId).toBe(TENANT_B_ID);
  });

  it("enforces per-jobType RBAC permissions and branch access boundaries", async () => {
    const { service } = createHarness();

    const salesStaff = createPrincipal({
      tenantId: TENANT_A_ID,
      permissions: ["sales.create", "products.read"],
    });
    const reportsOnly = createPrincipal({
      tenantId: TENANT_A_ID,
      permissions: ["reports.read"],
      allowedBranchIds: [BRANCH_A1_ID],
    });
    const loyaltyManager = createPrincipal({
      tenantId: TENANT_A_ID,
      permissions: ["loyalty.manage"],
    });

    // Staff with zero job permissions rejected everywhere.
    await expect(
      service.enqueueJob(salesStaff, {
        jobType: "REPORT_EXPORT",
        payload: { reportType: "sales-summary" },
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: "INSUFFICIENT_PERMISSIONS" });

    await expect(
      service.listJobs(salesStaff, { page: 1, limit: 20, sortOrder: "desc" }),
    ).rejects.toMatchObject({ statusCode: 403, code: "INSUFFICIENT_PERMISSIONS" });

    // Reports-only user cannot enqueue IMPORT_COMMIT or LOYALTY_EXPIRY_SWEEP.
    await expect(
      service.enqueueJob(reportsOnly, {
        jobType: "IMPORT_COMMIT",
        payload: { importBatchId: IMPORT_BATCH_ID },
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: "INSUFFICIENT_PERMISSIONS" });

    await expect(
      service.enqueueJob(reportsOnly, {
        jobType: "LOYALTY_EXPIRY_SWEEP",
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: "INSUFFICIENT_PERMISSIONS" });

    // Reports-only user cannot request an unauthorized branchId.
    await expect(
      service.enqueueJob(reportsOnly, {
        jobType: "REPORT_EXPORT",
        payload: { reportType: "sales-summary", branchId: BRANCH_A2_ID },
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: "BRANCH_ACCESS_DENIED" });

    // Loyalty manager enqueues sweep; reports-only user cannot view or cancel it.
    const sweepJob = await service.enqueueJob(loyaltyManager, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });

    await expect(service.getJob(reportsOnly, sweepJob.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(service.cancelJob(reportsOnly, sweepJob.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });

    // Reports-only user listing jobs does not see LOYALTY_EXPIRY_SWEEP jobs.
    const filteredList = await service.listJobs(reportsOnly, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(filteredList.data).toEqual([]);
  });

  it("supports QUEUED -> CANCELLED lifecycle and rejects cancelling COMPLETED jobs with 409", async () => {
    const { service, loyaltyService, auditLogs } = createHarness();
    const principal = createPrincipal({
      tenantId: TENANT_A_ID,
      permissions: ["loyalty.manage"],
    });

    // Enqueue and cancel synchronously before setImmediate dispatches it.
    const queuedJob = await service.enqueueJob(principal, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });
    expect(queuedJob.status).toBe("QUEUED");

    const cancelled = await service.cancelJob(principal, queuedJob.id);
    expect(cancelled.status).toBe("CANCELLED");
    expect(cancelled.completedAt).not.toBeNull();

    // Let event loop drain and verify cancelled handler never ran.
    await flushTurn();
    await flushTurn();
    expect(loyaltyService.runExpirySweep).not.toHaveBeenCalled();

    // Cancelling an already CANCELLED job returns 409 Conflict.
    await expect(service.cancelJob(principal, queuedJob.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "JOB_NOT_CANCELLABLE",
    });

    // Enqueue a second job, let it complete, then verify cancel rejects with 409.
    const completedJob = await service.enqueueJob(principal, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });
    const settled = await waitUntilSettled(service, principal, completedJob.id);
    expect(settled.status).toBe("COMPLETED");

    await expect(service.cancelJob(principal, completedJob.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "JOB_NOT_CANCELLABLE",
    });

    expect(
      vi
        .mocked(auditLogs.recordInCurrentTx)
        .mock.calls.some(([cmd]) => cmd.action === "BACKGROUND_JOB_CANCELLED"),
    ).toBe(true);
  });

  it("rejects mismatched or invalid payloads with 422 INVALID_JOB_PAYLOAD", async () => {
    const { service } = createHarness();
    const owner = createPrincipal({ tenantId: TENANT_A_ID, isOwner: true });

    await expect(
      service.enqueueJob(owner, {
        jobType: "REPORT_EXPORT",
        payload: {},
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: "INVALID_JOB_PAYLOAD" });

    await expect(
      service.enqueueJob(owner, {
        jobType: "IMPORT_COMMIT",
        payload: { reportType: "sales-summary" },
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: "INVALID_JOB_PAYLOAD" });

    await expect(
      service.enqueueJob(owner, {
        jobType: "LOYALTY_EXPIRY_SWEEP",
        payload: { importBatchId: IMPORT_BATCH_ID },
      }),
    ).rejects.toMatchObject({ statusCode: 422, code: "INVALID_JOB_PAYLOAD" });
  });

  it("rejects cancelling a RUNNING job with 409 JOB_NOT_CANCELLABLE and dispatches all core report export kinds", async () => {
    const { service, reportsService, loyaltyService } = createHarness();
    const owner = createPrincipal({ tenantId: TENANT_A_ID, isOwner: true });

    let releaseSweep!: () => void;
    const sweepStarted = new Promise<void>((resolve) => {
      vi.mocked(loyaltyService.runExpirySweep).mockImplementationOnce(async () => {
        resolve();
        await new Promise<void>((done) => {
          releaseSweep = done;
        });
        return { accountsSwept: 2, pointsExpired: "20.0000" };
      });
    });

    const runningJob = await service.enqueueJob(owner, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });
    await sweepStarted;

    await expect(service.cancelJob(owner, runningJob.id)).rejects.toMatchObject({
      statusCode: 409,
      code: "JOB_NOT_CANCELLABLE",
    });

    releaseSweep();
    await waitUntilSettled(service, owner, runningJob.id);

    const reportTypes = ["inventory-valuation", "ar-aging", "ap-aging", "expense-summary"] as const;
    for (const reportType of reportTypes) {
      const job = await service.enqueueJob(owner, {
        jobType: "REPORT_EXPORT",
        payload: { reportType, format: "JSON" },
      });
      const settled = await waitUntilSettled(service, owner, job.id);
      expect(settled.status).toBe("COMPLETED");
      expect(settled.result?.["reportType"]).toBe(reportType);
    }

    expect(reportsService.getInventoryValuation).toHaveBeenCalledTimes(1);
    expect(reportsService.getArAging).toHaveBeenCalledTimes(1);
    expect(reportsService.getApAging).toHaveBeenCalledTimes(1);
    expect(reportsService.getExpensesReport).toHaveBeenCalledTimes(1);
  });

  it("blocks settings.read users without reports.read or loyalty.manage from reading REPORT_EXPORT / LOYALTY_EXPIRY_SWEEP results", async () => {
    const { service } = createHarness();
    const owner = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a00",
      isOwner: true,
    });
    const sysAdmin = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a10",
      permissions: ["settings.read", "settings.write", "users.read"],
    });

    const reportJob = await service.enqueueJob(owner, {
      jobType: "REPORT_EXPORT",
      payload: { reportType: "sales-summary", format: "JSON" },
    });
    const loyaltyJob = await service.enqueueJob(owner, {
      jobType: "LOYALTY_EXPIRY_SWEEP",
    });
    const importJob = await service.enqueueJob(owner, {
      jobType: "IMPORT_COMMIT",
      payload: { importBatchId: IMPORT_BATCH_ID },
    });

    await waitUntilSettled(service, owner, reportJob.id);
    await waitUntilSettled(service, owner, loyaltyJob.id);
    await waitUntilSettled(service, owner, importJob.id);

    // settings.read alone cannot view REPORT_EXPORT or LOYALTY_EXPIRY_SWEEP.
    await expect(service.getJob(sysAdmin, reportJob.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(service.getJob(sysAdmin, loyaltyJob.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(
      service.listJobs(sysAdmin, {
        page: 1,
        limit: 20,
        sortOrder: "desc",
        jobType: "REPORT_EXPORT",
      }),
    ).rejects.toMatchObject({ statusCode: 403, code: "INSUFFICIENT_PERMISSIONS" });

    // Tenant-wide settings.read sees ONLY IMPORT_COMMIT jobs (never REPORT_EXPORT / LOYALTY_EXPIRY_SWEEP).
    const sysAdminList = await service.listJobs(sysAdmin, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(sysAdminList.meta.totalItems).toBe(1);
    expect(sysAdminList.data.map((j) => j.id)).toEqual([importJob.id]);
    expect((await service.getJob(sysAdmin, importJob.id)).id).toBe(importJob.id);

    // settings.read alone cannot cancel IMPORT_COMMIT jobs.
    const queuedImport = await service.enqueueJob(owner, {
      jobType: "IMPORT_COMMIT",
      payload: { importBatchId: IMPORT_BATCH_ID },
    });
    await expect(service.cancelJob(sysAdmin, queuedImport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await service.cancelJob(owner, queuedImport.id);
  });

  it("prevents branch-scoped and partial-permission staff from viewing or cancelling tenant-wide, other-branch, or other users' jobs", async () => {
    const { service } = createHarness();
    const owner = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a00",
      isOwner: true,
    });
    const branchAUser = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a11",
      permissions: ["reports.read"],
      allowedBranchIds: [BRANCH_A1_ID],
    });
    const branchBUser = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a12",
      permissions: ["reports.read"],
      allowedBranchIds: [BRANCH_A2_ID],
    });
    const customersOnlyImporter = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a13",
      permissions: ["customers.write"],
    });
    const branchScopedSettingsUser = createPrincipal({
      tenantId: TENANT_A_ID,
      actorId: "01930000-0000-7000-8000-000000000a14",
      permissions: ["settings.read", "products.write"],
      allowedBranchIds: [BRANCH_A1_ID],
    });

    // Enqueue Owner tenant-wide report, Branch-B report, Branch-A report, and Owner import synchronously (all QUEUED).
    const ownerTenantWideReport = await service.enqueueJob(owner, {
      jobType: "REPORT_EXPORT",
      payload: { reportType: "sales-summary" },
    });
    const branchBReport = await service.enqueueJob(branchBUser, {
      jobType: "REPORT_EXPORT",
      payload: { reportType: "sales-summary", branchId: BRANCH_A2_ID },
    });
    const branchAReport = await service.enqueueJob(branchAUser, {
      jobType: "REPORT_EXPORT",
      payload: { reportType: "sales-summary", branchId: BRANCH_A1_ID },
    });
    const ownerImportJob = await service.enqueueJob(owner, {
      jobType: "IMPORT_COMMIT",
      payload: { importBatchId: IMPORT_BATCH_ID },
    });
    const ownImportJob = await service.enqueueJob(customersOnlyImporter, {
      jobType: "IMPORT_COMMIT",
      payload: { importBatchId: IMPORT_BATCH_ID },
    });

    // Branch-A user CANNOT get or cancel Owner's tenant-wide report or Branch-B's report.
    await expect(service.getJob(branchAUser, ownerTenantWideReport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(service.cancelJob(branchAUser, ownerTenantWideReport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(service.getJob(branchAUser, branchBReport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "BRANCH_ACCESS_DENIED",
    });
    await expect(service.cancelJob(branchAUser, branchBReport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "BRANCH_ACCESS_DENIED",
    });

    // Branch-A user's listJobs returns ONLY their own Branch-A report with accurate pagination meta.
    const branchAList = await service.listJobs(branchAUser, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(branchAList.meta.totalItems).toBe(1);
    expect(branchAList.data.map((j) => j.id)).toEqual([branchAReport.id]);
    expect((await service.getJob(branchAUser, branchAReport.id)).id).toBe(branchAReport.id);

    // If Branch-A user's access to BRANCH_A1_ID is later revoked, they lose access even to their own Branch-A job.
    const branchARevoked = { ...branchAUser, allowedBranchIds: [BRANCH_A2_ID] };
    await expect(service.getJob(branchARevoked, branchAReport.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "BRANCH_ACCESS_DENIED",
    });
    expect(
      (await service.listJobs(branchARevoked, { page: 1, limit: 20, sortOrder: "desc" })).data,
    ).toEqual([]);

    // Branch-A user CAN cancel their own QUEUED Branch-A report while still authorized for BRANCH_A1_ID.
    const cancelledOwnReport = await service.cancelJob(branchAUser, branchAReport.id);
    expect(cancelledOwnReport.status).toBe("CANCELLED");

    // Partial-permission and branch-scoped IMPORT_COMMIT users cannot view/cancel Owner's IMPORT_COMMIT job.
    await expect(service.getJob(customersOnlyImporter, ownerImportJob.id)).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });
    await expect(service.cancelJob(customersOnlyImporter, ownerImportJob.id)).rejects.toMatchObject(
      {
        statusCode: 403,
        code: "INSUFFICIENT_PERMISSIONS",
      },
    );
    await expect(service.getJob(branchScopedSettingsUser, ownerImportJob.id)).rejects.toMatchObject(
      {
        statusCode: 403,
        code: "INSUFFICIENT_PERMISSIONS",
      },
    );
    await expect(
      service.cancelJob(branchScopedSettingsUser, ownerImportJob.id),
    ).rejects.toMatchObject({
      statusCode: 403,
      code: "INSUFFICIENT_PERMISSIONS",
    });

    // Partial-permission importer sees & cancels ONLY their own IMPORT_COMMIT job.
    const importerList = await service.listJobs(customersOnlyImporter, {
      page: 1,
      limit: 20,
      sortOrder: "desc",
    });
    expect(importerList.meta.totalItems).toBe(1);
    expect(importerList.data.map((j) => j.id)).toEqual([ownImportJob.id]);
    const cancelledOwnImport = await service.cancelJob(customersOnlyImporter, ownImportJob.id);
    expect(cancelledOwnImport.status).toBe("CANCELLED");

    // Owner (tenant-wide) still sees all 5 tenant jobs and can cancel remaining queued jobs.
    const ownerList = await service.listJobs(owner, { page: 1, limit: 20, sortOrder: "desc" });
    expect(ownerList.meta.totalItems).toBe(5);
    await service.cancelJob(owner, ownerTenantWideReport.id);
    await service.cancelJob(owner, branchBReport.id);
    await service.cancelJob(owner, ownerImportJob.id);
  });
});
