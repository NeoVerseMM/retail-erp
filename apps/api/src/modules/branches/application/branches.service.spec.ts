import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import {
  ConflictDomainError,
  ForbiddenDomainError,
  NotFoundDomainError,
  ValidationDomainError,
} from "../../../common/domain/domain-error.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  BranchLinkedUsageSummary,
  BranchRecord,
  BranchRepositoryPort,
} from "../domain/branch.repository.js";
import { BranchesService } from "./branches.service.js";

function makePrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorId: "01930000-0000-7000-8000-000000000001",
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000999",
    membershipId: "01930000-0000-7000-8000-000000000002",
    permissions: ["branches.read", "branches.write"],
    allowedBranchIds: undefined,
    requestId: "req-branch-test",
    ...overrides,
  };
}

function makeBranch(overrides: Partial<BranchRecord> = {}): BranchRecord {
  const now = new Date("2026-11-23T09:00:00.000Z");
  return {
    id: "01930000-0000-7000-8000-000000000101",
    tenantId: "01930000-0000-7000-8000-000000000999",
    code: "WH1",
    name: "North Okkalapa Warehouse",
    nameSecondary: null,
    address: "Plot 18, Yangon",
    phone: "09400000000",
    isDefault: false,
    isActive: true,
    archivedAt: null,
    createdAt: now,
    updatedAt: now,
    ...overrides,
  };
}

function emptyUsage(overrides: Partial<BranchLinkedUsageSummary> = {}): BranchLinkedUsageSummary {
  return {
    roleAssignments: 0,
    numberSequences: 0,
    inventoryBalances: 0,
    inventoryMovements: 0,
    stockAdjustments: 0,
    purchases: 0,
    sales: 0,
    invoices: 0,
    discountOverrideApprovals: 0,
    payments: 0,
    salesReturns: 0,
    expenses: 0,
    ...overrides,
  };
}

function createService(repoOverrides: Partial<BranchRepositoryPort> = {}) {
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const repo: BranchRepositoryPort = {
    listPaginated: vi.fn(),
    findById: vi.fn(),
    getSubscriptionMaxBranches: vi.fn().mockResolvedValue(10),
    countActiveBranches: vi.fn().mockResolvedValue(0),
    clearDefaultBranch: vi.fn(),
    create: vi.fn(),
    update: vi.fn(),
    countLinkedUsage: vi.fn().mockResolvedValue(emptyUsage()),
    deleteById: vi.fn().mockResolvedValue(undefined),
    ...repoOverrides,
  };

  const service = new BranchesService(unitOfWork, repo, auditLogsFacade);
  return { service, repo, auditLogsFacade };
}

describe("BranchesService", () => {
  describe("createBranch", () => {
    it("allows branch creation when active branch count is below plan maxBranches", async () => {
      const callOrder: string[] = [];
      const created = makeBranch({ code: "SOUTH", name: "South Showroom", isActive: true });
      const unitOfWork: UnitOfWorkPort = {
        async runInTenantTransaction(ctx, work) {
          callOrder.push("tx:start");
          const result = await work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
          callOrder.push("tx:end");
          return result;
        },
      };
      const auditLogsFacade = {
        recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuditLogsFacade;
      const repo: BranchRepositoryPort = {
        listPaginated: vi.fn(),
        findById: vi.fn(),
        getSubscriptionMaxBranches: vi.fn().mockImplementation(async () => {
          callOrder.push("platform:getSubscriptionMaxBranches");
          return 3;
        }),
        countActiveBranches: vi.fn().mockImplementation(async () => {
          callOrder.push("business:countActiveBranches");
          return 2;
        }),
        clearDefaultBranch: vi.fn(),
        create: vi.fn().mockResolvedValue(created),
        update: vi.fn(),
        countLinkedUsage: vi.fn().mockResolvedValue(emptyUsage()),
        deleteById: vi.fn().mockResolvedValue(undefined),
      };

      const service = new BranchesService(unitOfWork, repo, auditLogsFacade);
      const principal = makePrincipal();

      const result = await service.createBranch(principal, {
        code: "south",
        name: "South Showroom",
        isDefault: false,
        isActive: true,
      });

      expect(result).toEqual(created);
      expect(repo.getSubscriptionMaxBranches).toHaveBeenCalledWith(principal.tenantId);
      expect(repo.countActiveBranches).toHaveBeenCalledWith(principal.tenantId);
      // Platform lookup must happen strictly before opening the Business DB transaction.
      expect(callOrder).toEqual([
        "platform:getSubscriptionMaxBranches",
        "tx:start",
        "business:countActiveBranches",
        "tx:end",
      ]);
      expect(repo.create).toHaveBeenCalledWith(
        expect.objectContaining({
          tenantId: principal.tenantId,
          code: "SOUTH",
          isActive: true,
        }),
      );
      expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "BRANCH_CREATED",
          entityType: "BRANCH",
          entityId: created.id,
        }),
      );
    });

    it("rejects branch creation with ValidationDomainError (PLAN_BRANCH_LIMIT_REACHED) when at maxBranches", async () => {
      const { service, repo, auditLogsFacade } = createService({
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(2),
        countActiveBranches: vi.fn().mockResolvedValue(2),
      });

      const principal = makePrincipal();
      const promise = service.createBranch(principal, {
        code: "WEST",
        name: "West Depot",
        isDefault: true,
        isActive: true,
      });

      await expect(promise).rejects.toBeInstanceOf(ValidationDomainError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 422,
        code: "PLAN_BRANCH_LIMIT_REACHED",
      });
      await expect(promise).rejects.toThrow("Active subscription plan branch limit (2) reached.");
      expect(repo.clearDefaultBranch).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
      expect(auditLogsFacade.recordInCurrentTx).not.toHaveBeenCalled();
    });

    it("rejects branch creation when active branch count exceeds downgraded maxBranches", async () => {
      const { service, repo } = createService({
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(1),
        countActiveBranches: vi.fn().mockResolvedValue(3),
      });

      await expect(
        service.createBranch(makePrincipal(), {
          code: "EXTRA",
          name: "Extra Branch",
          isDefault: false,
          isActive: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 422,
        code: "PLAN_BRANCH_LIMIT_REACHED",
      });
      expect(repo.create).not.toHaveBeenCalled();
    });

    it("fails closed with ForbiddenDomainError (SUBSCRIPTION_INACTIVE) when tenant has no active subscription", async () => {
      const { service, repo } = createService({
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(null),
      });

      await expect(
        service.createBranch(makePrincipal(), {
          code: "UNCAP",
          name: "Uncapped Branch",
          isDefault: false,
          isActive: true,
        }),
      ).rejects.toMatchObject({
        name: ForbiddenDomainError.name,
        statusCode: 403,
        code: "SUBSCRIPTION_INACTIVE",
      });

      expect(repo.countActiveBranches).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });

    it("rejects branch-scoped users before checking subscription quota", async () => {
      const { service, repo } = createService({
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(1),
      });

      await expect(
        service.createBranch(makePrincipal({ allowedBranchIds: ["branch-a"] }), {
          code: "SCOPED",
          name: "Scoped Attempt",
          isDefault: false,
          isActive: true,
        }),
      ).rejects.toMatchObject({
        statusCode: 403,
        code: "BRANCH_SCOPE_RESTRICTED",
      });
      expect(repo.getSubscriptionMaxBranches).not.toHaveBeenCalled();
      expect(repo.create).not.toHaveBeenCalled();
    });
  });

  describe("updateBranch", () => {
    it("sets archivedAt when deactivating and clears archivedAt when reactivating", async () => {
      const existing = makeBranch({ isActive: true, archivedAt: null });
      const deactivated = makeBranch({ isActive: false, archivedAt: new Date() });
      const reactivated = makeBranch({ isActive: true, archivedAt: null });

      const updateMock = vi
        .fn()
        .mockResolvedValueOnce(deactivated)
        .mockResolvedValueOnce(reactivated);
      const findByIdMock = vi
        .fn()
        .mockResolvedValueOnce(existing)
        .mockResolvedValueOnce(deactivated);

      const { service } = createService({
        findById: findByIdMock,
        update: updateMock,
      });

      const principal = makePrincipal();
      await service.updateBranch(principal, existing.id, { isActive: false });
      expect(updateMock).toHaveBeenNthCalledWith(
        1,
        existing.id,
        expect.objectContaining({
          isActive: false,
          archivedAt: expect.any(Date),
        }),
      );

      await service.updateBranch(principal, existing.id, { isActive: true });
      expect(updateMock).toHaveBeenNthCalledWith(
        2,
        existing.id,
        expect.objectContaining({
          isActive: true,
          archivedAt: null,
        }),
      );
    });

    it("throws ValidationDomainError when attempting to deactivate the default branch", async () => {
      const defaultBranch = makeBranch({ isDefault: true, isActive: true });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(defaultBranch),
      });

      await expect(
        service.updateBranch(makePrincipal(), defaultBranch.id, { isActive: false }),
      ).rejects.toMatchObject({
        code: "DEFAULT_BRANCH_CANNOT_DEACTIVATE",
      });
      await expect(
        service.updateBranch(makePrincipal(), defaultBranch.id, { isActive: false }),
      ).rejects.toBeInstanceOf(ValidationDomainError);
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("rejects isDefault=true when caller is branch-scoped even if target branch is in allowedBranchIds (AUD-P2-02)", async () => {
      const branchA = makeBranch({ id: "branch-a", isDefault: false, isActive: true });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(branchA),
      });

      const scopedPrincipal = makePrincipal({ allowedBranchIds: ["branch-a"] });
      await expect(
        service.updateBranch(scopedPrincipal, "branch-a", { isDefault: true }),
      ).rejects.toMatchObject({
        code: "BRANCH_ACCESS_DENIED",
        statusCode: 403,
      });
      expect(repo.clearDefaultBranch).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
    });

    it("blocks reactivating an inactive/archived branch when tenant is at maxBranches cap", async () => {
      const inactiveBranch = makeBranch({
        id: "branch-inactive",
        isDefault: false,
        isActive: false,
        archivedAt: new Date("2026-10-01T00:00:00.000Z"),
      });
      const { service, repo, auditLogsFacade } = createService({
        findById: vi.fn().mockResolvedValue(inactiveBranch),
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(2),
        countActiveBranches: vi.fn().mockResolvedValue(2),
      });

      const principal = makePrincipal();
      const promise = service.updateBranch(principal, inactiveBranch.id, {
        isActive: true,
        isDefault: true,
      });

      await expect(promise).rejects.toBeInstanceOf(ValidationDomainError);
      await expect(promise).rejects.toMatchObject({
        statusCode: 422,
        code: "PLAN_BRANCH_LIMIT_REACHED",
      });
      await expect(promise).rejects.toThrow("Active subscription plan branch limit (2) reached.");
      expect(repo.getSubscriptionMaxBranches).toHaveBeenCalledWith(principal.tenantId);
      expect(repo.countActiveBranches).toHaveBeenCalledWith(principal.tenantId);
      expect(repo.clearDefaultBranch).not.toHaveBeenCalled();
      expect(repo.update).not.toHaveBeenCalled();
      expect(auditLogsFacade.recordInCurrentTx).not.toHaveBeenCalled();
    });

    it("allows reactivating an inactive branch when active branch count is below maxBranches", async () => {
      const inactiveBranch = makeBranch({
        id: "branch-inactive",
        isActive: false,
        archivedAt: new Date("2026-10-01T00:00:00.000Z"),
      });
      const reactivated = makeBranch({
        id: "branch-inactive",
        isActive: true,
        archivedAt: null,
      });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(inactiveBranch),
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(2),
        countActiveBranches: vi.fn().mockResolvedValue(1),
        update: vi.fn().mockResolvedValue(reactivated),
      });

      const result = await service.updateBranch(makePrincipal(), inactiveBranch.id, {
        isActive: true,
      });

      expect(result).toEqual(reactivated);
      expect(repo.update).toHaveBeenCalledWith(
        inactiveBranch.id,
        expect.objectContaining({ isActive: true, archivedAt: null }),
      );
    });

    it("allows updating an already-active branch even when tenant is at maxBranches", async () => {
      const activeBranch = makeBranch({ id: "branch-active", isActive: true, archivedAt: null });
      const updatedBranch = makeBranch({
        id: "branch-active",
        name: "Renamed Active Branch",
        isActive: true,
        archivedAt: null,
      });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(activeBranch),
        getSubscriptionMaxBranches: vi.fn().mockResolvedValue(2),
        countActiveBranches: vi.fn().mockResolvedValue(2),
        update: vi.fn().mockResolvedValue(updatedBranch),
      });

      const result = await service.updateBranch(makePrincipal(), activeBranch.id, {
        name: "Renamed Active Branch",
        isActive: true,
      });

      expect(result).toEqual(updatedBranch);
      expect(repo.countActiveBranches).not.toHaveBeenCalled();
      expect(repo.update).toHaveBeenCalledTimes(1);
    });

    it("does not query subscription quota when deactivating a branch", async () => {
      const activeBranch = makeBranch({ id: "branch-active", isActive: true, archivedAt: null });
      const deactivated = makeBranch({
        id: "branch-active",
        isActive: false,
        archivedAt: new Date(),
      });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(activeBranch),
        update: vi.fn().mockResolvedValue(deactivated),
      });

      await service.updateBranch(makePrincipal(), activeBranch.id, { isActive: false });

      expect(repo.getSubscriptionMaxBranches).not.toHaveBeenCalled();
      expect(repo.countActiveBranches).not.toHaveBeenCalled();
    });
  });

  describe("deleteBranch", () => {
    it("deletes an unused non-default branch and records BRANCH_DELETED audit log", async () => {
      const branch = makeBranch({ isDefault: false, isActive: true });
      const deleteById = vi.fn().mockResolvedValue(undefined);
      const { service, auditLogsFacade } = createService({
        findById: vi.fn().mockResolvedValue(branch),
        countLinkedUsage: vi.fn().mockResolvedValue(emptyUsage()),
        deleteById,
      });

      await service.deleteBranch(makePrincipal(), branch.id);

      expect(deleteById).toHaveBeenCalledWith(branch.id);
      expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
        expect.objectContaining({
          action: "BRANCH_DELETED",
          entityType: "BRANCH",
          entityId: branch.id,
          newValues: null,
        }),
      );
    });

    it("rejects branch-scoped users with ForbiddenDomainError", async () => {
      const { service, repo } = createService();

      await expect(
        service.deleteBranch(makePrincipal({ allowedBranchIds: ["other-branch"] }), "branch-1"),
      ).rejects.toBeInstanceOf(ForbiddenDomainError);
      await expect(
        service.deleteBranch(makePrincipal({ allowedBranchIds: ["other-branch"] }), "branch-1"),
      ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED" });
      expect(repo.findById).not.toHaveBeenCalled();
    });

    it("throws NotFoundDomainError when the branch does not exist", async () => {
      const { service } = createService({
        findById: vi.fn().mockResolvedValue(null),
      });

      await expect(service.deleteBranch(makePrincipal(), "missing-id")).rejects.toBeInstanceOf(
        NotFoundDomainError,
      );
      await expect(service.deleteBranch(makePrincipal(), "missing-id")).rejects.toMatchObject({
        code: "BRANCH_NOT_FOUND",
      });
    });

    it("throws ValidationDomainError when attempting to delete the default branch", async () => {
      const defaultBranch = makeBranch({ isDefault: true });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(defaultBranch),
      });

      await expect(service.deleteBranch(makePrincipal(), defaultBranch.id)).rejects.toBeInstanceOf(
        ValidationDomainError,
      );
      await expect(service.deleteBranch(makePrincipal(), defaultBranch.id)).rejects.toMatchObject({
        code: "DEFAULT_BRANCH_CANNOT_DELETE",
      });
      expect(repo.deleteById).not.toHaveBeenCalled();
    });

    it("throws ConflictDomainError naming linked record areas when branch is in use", async () => {
      const branch = makeBranch({ code: "WH1", isDefault: false });
      const { service, repo } = createService({
        findById: vi.fn().mockResolvedValue(branch),
        countLinkedUsage: vi.fn().mockResolvedValue(
          emptyUsage({
            inventoryBalances: 3,
            invoices: 1,
            expenses: 2,
          }),
        ),
      });

      const promise = service.deleteBranch(makePrincipal(), branch.id);
      await expect(promise).rejects.toBeInstanceOf(ConflictDomainError);
      await expect(promise).rejects.toMatchObject({
        code: "BRANCH_IN_USE",
      });
      await expect(promise).rejects.toThrow(/inventory records.*sales or invoices.*expenses/);
      expect(repo.deleteById).not.toHaveBeenCalled();
    });
  });
});
