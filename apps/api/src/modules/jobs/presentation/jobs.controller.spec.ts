import { ValidationPipe } from "@nestjs/common";
import { Reflector } from "@nestjs/core";
import { describe, expect, it, vi } from "vitest";
import { REQUIRED_AUDIENCE_KEY } from "../../../common/presentation/decorators/auth.decorators.js";
import { HttpExceptionFilter } from "../../../common/presentation/filters/http-exception.filter.js";
import { validationExceptionFactory } from "../../../common/presentation/pipes/validation-exception.factory.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { JobsService } from "../application/jobs.service.js";
import { TenantJobQueueLimitExceededError } from "../domain/background-job.entity.js";
import { JobsController } from "./jobs.controller.js";
import { CreateBackgroundJobDto, ListBackgroundJobsQueryDto } from "./jobs.dto.js";

describe("JobsController — Audience, ValidationPipe & Error Envelope Mapping", () => {
  const validationPipe = new ValidationPipe({
    whitelist: true,
    forbidNonWhitelisted: true,
    transform: true,
    exceptionFactory: validationExceptionFactory,
  });

  it("enforces STAFF audience (retail-erp:staff) on all controller handlers", () => {
    const reflector = new Reflector();

    for (const handler of [
      JobsController.prototype.enqueueJob,
      JobsController.prototype.listJobs,
      JobsController.prototype.getJob,
      JobsController.prototype.cancelJob,
    ]) {
      expect(reflector.getAllAndOverride(REQUIRED_AUDIENCE_KEY, [handler, JobsController])).toEqual(
        ["STAFF"],
      );
    }
  });

  it("rejects client-supplied tenantId or unknown fields under strict ValidationPipe", async () => {
    await expect(
      validationPipe.transform(
        {
          jobType: "REPORT_EXPORT",
          tenantId: "01930000-0000-7000-8000-00000000000b",
          payload: { reportType: "sales-summary" },
        },
        { type: "body", metatype: CreateBackgroundJobDto },
      ),
    ).rejects.toThrow();

    await expect(
      validationPipe.transform(
        {
          jobType: "REPORT_EXPORT",
          payload: {
            reportType: "sales-summary",
            tenantId: "01930000-0000-7000-8000-00000000000b",
          },
        },
        { type: "body", metatype: CreateBackgroundJobDto },
      ),
    ).rejects.toThrow();

    await expect(
      validationPipe.transform(
        { page: "1", limit: "250" },
        { type: "query", metatype: ListBackgroundJobsQueryDto },
      ),
    ).rejects.toThrow();

    const validBody = (await validationPipe.transform(
      {
        jobType: "REPORT_EXPORT",
        payload: {
          reportType: "expense-summary",
          format: "CSV",
          fromDate: "2026-11-01",
          toDate: "2026-11-30",
        },
      },
      { type: "body", metatype: CreateBackgroundJobDto },
    )) as CreateBackgroundJobDto;

    expect(validBody.jobType).toBe("REPORT_EXPORT");
    expect(validBody.payload?.reportType).toBe("expense-summary");
    expect(validBody.payload?.format).toBe("CSV");
  });

  it("maps TenantJobQueueLimitExceededError to HTTP 429 ApiErrorEnvelope via HttpExceptionFilter", () => {
    const filter = new HttpExceptionFilter();
    const json = vi.fn();
    const status = vi.fn().mockReturnValue({ json });
    const host = {
      switchToHttp: () => ({
        getRequest: () => ({
          method: "POST",
          originalUrl: "/api/v1/jobs",
          requestId: "req-429-test",
        }),
        getResponse: () => ({ status }),
      }),
    };

    filter.catch(new TenantJobQueueLimitExceededError(25), host as never);

    expect(status).toHaveBeenCalledWith(429);
    expect(json).toHaveBeenCalledWith(
      expect.objectContaining({
        statusCode: 429,
        code: "TENANT_JOB_QUEUE_LIMIT_EXCEEDED",
        requestId: "req-429-test",
        path: "/api/v1/jobs",
      }),
    );
  });

  it("delegates controller endpoints cleanly to JobsService with authenticated StaffTenantContext", async () => {
    const principal: StaffTenantContext = {
      actorType: "STAFF",
      audience: "retail-erp:staff",
      tenantId: "01930000-0000-7000-8000-00000000000a",
      actorId: "01930000-0000-7000-8000-000000000001",
      membershipId: "01930000-0000-7000-8000-000000000002",
      permissions: ["reports.read"],
      requestId: "req-ctrl-1",
    };

    const mockJob = {
      id: "01930000-0000-7000-8000-000000000500",
      tenantId: principal.tenantId,
      jobType: "REPORT_EXPORT" as const,
      status: "QUEUED" as const,
      payload: { reportType: "sales-summary", format: "JSON" },
      result: null,
      errorCode: null,
      errorMessage: null,
      requestedById: principal.actorId,
      createdAt: "2026-12-14T10:00:00.000Z",
      startedAt: null,
      completedAt: null,
    };

    const jobsService = {
      enqueueJob: vi.fn().mockResolvedValue(mockJob),
      listJobs: vi.fn().mockResolvedValue({
        data: [mockJob],
        meta: {
          page: 1,
          limit: 20,
          totalItems: 1,
          totalPages: 1,
          hasNextPage: false,
          hasPreviousPage: false,
        },
      }),
      getJob: vi.fn().mockResolvedValue(mockJob),
      cancelJob: vi.fn().mockResolvedValue({ ...mockJob, status: "CANCELLED" }),
    } as unknown as JobsService;

    const controller = new JobsController(jobsService);

    expect(
      await controller.enqueueJob(principal, {
        jobType: "REPORT_EXPORT",
        payload: { reportType: "sales-summary" },
      }),
    ).toEqual(mockJob);

    expect(
      await controller.listJobs(principal, { page: 1, limit: 20, sortOrder: "desc" }),
    ).toMatchObject({ data: [mockJob] });

    expect(await controller.getJob(principal, mockJob.id)).toEqual(mockJob);
    expect(await controller.cancelJob(principal, mockJob.id)).toMatchObject({
      status: "CANCELLED",
    });
  });
});
