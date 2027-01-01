import "reflect-metadata";
import { plainToInstance } from "class-transformer";
import { validate } from "class-validator";
import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { PrismaUnitOfWork } from "../../../common/infrastructure/database/unit-of-work.service.js";
import type { AttachmentsFacade } from "../../attachments/application/attachments.facade.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { ProductRepositoryPort } from "../domain/product.repository.js";
import { PrismaProductRepository } from "../infrastructure/prisma-product.repository.js";
import { ListProductsQueryDto } from "../presentation/products.dto.js";
import { ProductsService } from "./products.service.js";

const staffPrincipal: StaffTenantContext = {
  actorId: "01930000-0000-7000-8000-000000000001",
  actorType: "STAFF",
  audience: "retail-erp:staff",
  tenantId: "01930000-0000-7000-8000-000000000999",
  membershipId: "01930000-0000-7000-8000-000000000011",
  permissions: ["products.read"],
  allowedBranchIds: undefined,
  requestId: "req-prod-delta",
};

describe("Products delta sync (ADR-0028)", () => {
  it("captures meta.serverTime at transaction start and forwards parsed updatedSince Date", async () => {
    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work) {
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };
    const listMock = vi.fn().mockResolvedValue({ items: [], totalItems: 0 });
    const productRepo = { list: listMock } as unknown as ProductRepositoryPort;
    const service = new ProductsService(
      unitOfWork,
      productRepo,
      {} as AttachmentsFacade,
      {} as AuditLogsFacade,
    );

    const beforeCall = Date.now();
    const res = await service.listProducts(staffPrincipal, {
      page: 1,
      limit: 50,
      sortOrder: "desc",
      includeArchived: false,
      updatedSince: "2027-01-01T00:00:00.000Z",
    });
    const afterCall = Date.now();

    expect(res.meta.serverTime).toBeDefined();
    const serverTimeMs = Date.parse(res.meta.serverTime!);
    expect(serverTimeMs).toBeGreaterThanOrEqual(beforeCall);
    expect(serverTimeMs).toBeLessThanOrEqual(afterCall);
    expect(listMock).toHaveBeenCalledWith(
      expect.objectContaining({
        includeArchived: false,
        updatedSince: new Date("2027-01-01T00:00:00.000Z"),
      }),
    );
  });

  it("includes archived/inactive tombstones and orders deterministically by updatedAt ASC, id ASC when updatedSince is provided", async () => {
    const countMock = vi.fn().mockResolvedValue(1);
    const findManyMock = vi.fn().mockResolvedValue([]);
    const prismaUow = {
      getActiveTransaction: () => ({
        product: {
          count: countMock,
          findMany: findManyMock,
        },
      }),
    } as unknown as PrismaUnitOfWork;

    const repo = new PrismaProductRepository(prismaUow);
    const cursor = new Date("2027-01-01T02:30:00.000Z");

    await repo.list({
      page: 1,
      limit: 100,
      sortOrder: "desc",
      includeArchived: false,
      updatedSince: cursor,
    });

    const deltaWhere = countMock.mock.calls[0]?.[0]?.where as Record<string, unknown>;
    expect(deltaWhere["updatedAt"]).toEqual({ gte: cursor });
    expect(deltaWhere["archivedAt"]).toBeUndefined();
    expect(deltaWhere["isActive"]).toBeUndefined();
    expect(findManyMock.mock.calls[0]?.[0]?.orderBy).toEqual([{ updatedAt: "asc" }, { id: "asc" }]);

    // Without updatedSince, default includeArchived=false strictly hides archived/inactive rows
    countMock.mockClear();
    findManyMock.mockClear();
    await repo.list({
      page: 1,
      limit: 20,
      sortOrder: "asc",
      includeArchived: false,
    });

    const normalWhere = countMock.mock.calls[0]?.[0]?.where as Record<string, unknown>;
    expect(normalWhere["archivedAt"]).toBeNull();
    expect(normalWhere["isActive"]).toBe(true);
    expect(normalWhere["updatedAt"]).toBeUndefined();
    expect(findManyMock.mock.calls[0]?.[0]?.orderBy).toEqual([{ name: "asc" }, { id: "asc" }]);
  });

  it("validates updatedSince strictly on ListProductsQueryDto", async () => {
    const validDto = plainToInstance(ListProductsQueryDto, {
      updatedSince: "2027-01-01T08:00:00.000Z",
    });
    expect(await validate(validDto)).toHaveLength(0);

    const invalidDto = plainToInstance(ListProductsQueryDto, {
      updatedSince: "2027-02-30T99:00:00Z",
    });
    const errors = await validate(invalidDto);
    expect(errors.some((e) => e.property === "updatedSince")).toBe(true);
  });
});
