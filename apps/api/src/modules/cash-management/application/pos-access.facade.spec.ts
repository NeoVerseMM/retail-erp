import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { CashManagementRepositoryPort } from "../domain/cash-management.repository.js";
import { ApprovalsFacade } from "./approvals.facade.js";
import { InvalidPosPinDomainError, PosAccessFacade } from "./pos-access.facade.js";

function makeStaffPrincipal(overrides: Partial<StaffTenantContext> = {}): StaffTenantContext {
  return {
    actorType: "STAFF",
    audience: "retail-erp:staff",
    tenantId: "01930000-0000-7000-8000-000000000100",
    actorId: "01930000-0000-7000-8000-000000000001",
    membershipId: "01930000-0000-7000-8000-000000000201",
    isOwner: false,
    sessionKind: "PASSWORD",
    permissions: ["users.read", "users.write"],
    requestId: "req-pos-access-1",
    ...overrides,
  };
}

function createFacade(repoOverrides: Partial<CashManagementRepositoryPort>) {
  const txOrder: string[] = [];
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      txOrder.push("tx:start");
      try {
        return await work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      } finally {
        txOrder.push("tx:end");
      }
    },
  };
  const passwordHasher = new PasswordHasherService();
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const facade = new PosAccessFacade(
    unitOfWork,
    repoOverrides as CashManagementRepositoryPort,
    passwordHasher,
    auditLogsFacade,
  );

  return { facade, unitOfWork, passwordHasher, auditLogsFacade, txOrder };
}

describe("PosAccessFacade", () => {
  describe("adminSetStaffPosPin & adminDisableStaffPosPin privilege protection", () => {
    it("rejects branch-scoped callers before touching credentials", async () => {
      const findPlatformMembershipSnapshot = vi.fn();
      const { facade } = createFacade({ findPlatformMembershipSnapshot });
      const scopedCaller = makeStaffPrincipal({
        allowedBranchIds: ["01930000-0000-7000-8000-000000000301"],
      });

      await expect(
        facade.adminSetStaffPosPin(scopedCaller, "01930000-0000-7000-8000-000000000202", "482910"),
      ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED", statusCode: 403 });

      await expect(
        facade.adminDisableStaffPosPin(scopedCaller, "01930000-0000-7000-8000-000000000202"),
      ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED", statusCode: 403 });

      expect(findPlatformMembershipSnapshot).not.toHaveBeenCalled();
    });

    it("blocks non-owners from setting or disabling an Owner or built-in Owner role PIN", async () => {
      const targetMembershipId = "01930000-0000-7000-8000-000000000202";
      const upsertCredential = vi.fn();
      const deactivateCredential = vi.fn();
      const caller = makeStaffPrincipal();

      const { facade } = createFacade({
        findPlatformMembershipSnapshot: vi.fn().mockResolvedValue({
          userId: "user-owner",
          email: "owner@shop.local",
          fullName: "Shop Owner",
          passwordHash: "hash",
          isUserActive: true,
          membershipId: targetMembershipId,
          membershipStatus: "ACTIVE",
        }),
        getStaffAuthority: vi.fn(async (_tenantId, membershipId) => {
          if (membershipId === caller.membershipId) {
            return {
              isOwner: false,
              hasOwnerSystemRole: false,
              permissionCodes: ["users.read", "users.write"],
              maxDiscountPercent: "25.00",
            };
          }
          return {
            isOwner: false,
            hasOwnerSystemRole: true,
            permissionCodes: ["users.read"],
            maxDiscountPercent: "100.00",
          };
        }),
        upsertCredential,
        deactivateCredential,
      });

      await expect(
        facade.adminSetStaffPosPin(caller, targetMembershipId, "482910"),
      ).rejects.toMatchObject({ code: "OWNER_PRIVILEGE_REQUIRED", statusCode: 403 });

      await expect(
        facade.adminDisableStaffPosPin(caller, targetMembershipId),
      ).rejects.toMatchObject({ code: "OWNER_PRIVILEGE_REQUIRED", statusCode: 403 });

      expect(upsertCredential).not.toHaveBeenCalled();
      expect(deactivateCredential).not.toHaveBeenCalled();
    });

    it("blocks non-owners from managing PINs of staff with higher permissions or discount ceiling", async () => {
      const targetMembershipId = "01930000-0000-7000-8000-000000000203";
      const upsertCredential = vi.fn();
      const caller = makeStaffPrincipal();

      const getStaffAuthority = vi
        .fn()
        .mockResolvedValueOnce({
          isOwner: false,
          hasOwnerSystemRole: false,
          permissionCodes: ["users.read", "users.write"],
          maxDiscountPercent: "25.00",
        })
        .mockResolvedValueOnce({
          isOwner: false,
          hasOwnerSystemRole: false,
          permissionCodes: ["users.read", "settings.write"],
          maxDiscountPercent: "10.00",
        })
        .mockResolvedValueOnce({
          isOwner: false,
          hasOwnerSystemRole: false,
          permissionCodes: ["users.read", "users.write"],
          maxDiscountPercent: "25.00",
        })
        .mockResolvedValueOnce({
          isOwner: false,
          hasOwnerSystemRole: false,
          permissionCodes: ["users.read"],
          maxDiscountPercent: "50.00",
        });

      const { facade } = createFacade({
        findPlatformMembershipSnapshot: vi.fn().mockResolvedValue({
          userId: "user-senior",
          email: "senior@shop.local",
          fullName: "Senior Manager",
          passwordHash: "hash",
          isUserActive: true,
          membershipId: targetMembershipId,
          membershipStatus: "ACTIVE",
        }),
        getStaffAuthority,
        upsertCredential,
      });

      await expect(
        facade.adminSetStaffPosPin(caller, targetMembershipId, "482910"),
      ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

      await expect(
        facade.adminSetStaffPosPin(caller, targetMembershipId, "482910"),
      ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

      expect(upsertCredential).not.toHaveBeenCalled();
    });

    it("allows a non-owner to manage a subordinate staff PIN and allows Owner to manage another Owner PIN", async () => {
      const caller = makeStaffPrincipal();
      const targetMembershipId = "01930000-0000-7000-8000-000000000204";
      const pinSetAt = new Date("2026-12-01T10:00:00Z");
      const upsertCredential = vi.fn().mockResolvedValue({
        id: "cred-1",
        tenantId: caller.tenantId,
        membershipId: targetMembershipId,
        userId: "user-cashier",
        pinHash: "hashed",
        pinSetAt,
        failedAttempts: 0,
        lockedUntil: null,
        isActive: true,
      });

      const { facade } = createFacade({
        findPlatformMembershipSnapshot: vi.fn().mockResolvedValue({
          userId: "user-cashier",
          email: "cashier@shop.local",
          fullName: "Cashier",
          passwordHash: "hash",
          isUserActive: true,
          membershipId: targetMembershipId,
          membershipStatus: "ACTIVE",
        }),
        getStaffAuthority: vi.fn(async (_tenantId, membershipId) => {
          if (membershipId === caller.membershipId) {
            return {
              isOwner: false,
              hasOwnerSystemRole: false,
              permissionCodes: ["users.read", "users.write", "sales.create"],
              maxDiscountPercent: "25.00",
            };
          }
          return {
            isOwner: false,
            hasOwnerSystemRole: false,
            permissionCodes: ["sales.create"],
            maxDiscountPercent: "10.00",
          };
        }),
        upsertCredential,
      });

      const result = await facade.adminSetStaffPosPin(caller, targetMembershipId, "482910");
      expect(result).toEqual({
        membershipId: targetMembershipId,
        pinSetAt: pinSetAt.toISOString(),
      });
      expect(upsertCredential).toHaveBeenCalledTimes(1);
    });
  });

  describe("setMyPosPin lockout", () => {
    it("rejects locked users before verifying password and locks out on 5th failed password attempt", async () => {
      const hasher = new PasswordHasherService();
      const passwordHash = await hasher.hashSecret("CorrectPassword#2026!");
      const principal = makeStaffPrincipal();

      const recordPlatformUserFailedAttempt = vi.fn();
      const { facade: lockedFacade } = createFacade({
        findPlatformUserById: vi.fn().mockResolvedValue({
          id: principal.actorId,
          passwordHash,
          isActive: true,
          lockedUntil: new Date(Date.now() + 10 * 60_000),
        }),
        recordPlatformUserFailedAttempt,
      });

      await expect(
        lockedFacade.setMyPosPin(principal, {
          currentPassword: "CorrectPassword#2026!",
          pin: "482910",
        }),
      ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED", statusCode: 423 });
      expect(recordPlatformUserFailedAttempt).not.toHaveBeenCalled();

      const resetPlatformUserFailedAttempts = vi.fn().mockResolvedValue(undefined);
      const recordFailedAttempt = vi.fn().mockResolvedValueOnce(false).mockResolvedValueOnce(true);

      const { facade } = createFacade({
        findPlatformUserById: vi.fn().mockResolvedValue({
          id: principal.actorId,
          passwordHash,
          isActive: true,
          lockedUntil: null,
        }),
        recordPlatformUserFailedAttempt: recordFailedAttempt,
        resetPlatformUserFailedAttempts,
      });

      await expect(
        facade.setMyPosPin(principal, {
          currentPassword: "WrongPassword#1!",
          pin: "482910",
        }),
      ).rejects.toMatchObject({ code: "INVALID_PASSWORD", statusCode: 401 });

      await expect(
        facade.setMyPosPin(principal, {
          currentPassword: "WrongPassword#2!",
          pin: "482910",
        }),
      ).rejects.toMatchObject({ code: "ACCOUNT_LOCKED", statusCode: 423 });

      expect(recordFailedAttempt).toHaveBeenCalledTimes(2);
      expect(recordFailedAttempt).toHaveBeenNthCalledWith(1, principal.actorId, 5, 15);
      expect(resetPlatformUserFailedAttempts).not.toHaveBeenCalled();
    });

    it("resets failed password attempts on valid currentPassword", async () => {
      const hasher = new PasswordHasherService();
      const passwordHash = await hasher.hashSecret("CorrectPassword#2026!");
      const principal = makeStaffPrincipal();
      const pinSetAt = new Date("2026-12-01T11:00:00Z");
      const resetPlatformUserFailedAttempts = vi.fn().mockResolvedValue(undefined);

      const { facade } = createFacade({
        findPlatformUserById: vi.fn().mockResolvedValue({
          id: principal.actorId,
          passwordHash,
          isActive: true,
          lockedUntil: null,
        }),
        resetPlatformUserFailedAttempts,
        upsertCredential: vi.fn().mockResolvedValue({
          id: "cred-self",
          tenantId: principal.tenantId,
          membershipId: principal.membershipId,
          userId: principal.actorId,
          pinHash: "hashed",
          pinSetAt,
          failedAttempts: 0,
          lockedUntil: null,
          isActive: true,
        }),
      });

      const res = await facade.setMyPosPin(principal, {
        currentPassword: "CorrectPassword#2026!",
        pin: "482910",
      });

      expect(resetPlatformUserFailedAttempts).toHaveBeenCalledWith(principal.actorId);
      expect(res).toEqual({
        membershipId: principal.membershipId,
        pinSetAt: pinSetAt.toISOString(),
      });
    });
  });

  describe("verifyPinForMembershipInCurrentTx & non-nested failure recording", () => {
    it("throws InvalidPosPinDomainError without calling recordPinFailedAttempt inside the active transaction", async () => {
      const hasher = new PasswordHasherService();
      const pinHash = await hasher.hashSecret("482910");
      const recordPinFailedAttempt = vi.fn().mockImplementation(async () => {
        txOrder.push("recordPinFailedAttempt");
      });

      const { facade, unitOfWork, passwordHasher, auditLogsFacade, txOrder } = createFacade({
        assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
        findCredentialByMembershipId: vi.fn().mockResolvedValue({
          id: "cred-1",
          tenantId: "tenant-1",
          membershipId: "mem-approver",
          userId: "user-approver",
          pinHash,
          pinSetAt: new Date(),
          failedAttempts: 0,
          lockedUntil: null,
          isActive: true,
        }),
        recordPinFailedAttempt,
      });

      await expect(
        facade.verifyPinForMembershipInCurrentTx("tenant-1", "mem-approver", "999911"),
      ).rejects.toBeInstanceOf(InvalidPosPinDomainError);
      expect(recordPinFailedAttempt).not.toHaveBeenCalled();

      const approvalsFacade = new ApprovalsFacade(
        unitOfWork,
        {
          assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
        } as unknown as CashManagementRepositoryPort,
        facade,
        passwordHasher,
        auditLogsFacade,
      );

      await expect(
        approvalsFacade.createApproval(makeStaffPrincipal({ tenantId: "tenant-1" }), {
          action: "CASH_DROP",
          branchId: "branch-1",
          binding: { cashierSessionId: "sess-1", amount: "10000" },
          approverMembershipId: "mem-approver",
          approverPin: "999911",
          reason: "Safe drop",
        }),
      ).rejects.toMatchObject({ code: "INVALID_PIN", statusCode: 401 });

      expect(txOrder).toEqual(["tx:start", "tx:end", "recordPinFailedAttempt"]);
      expect(recordPinFailedAttempt).toHaveBeenCalledWith("tenant-1", "mem-approver", 5, 15);
    });

    it("executes argon2id PIN verification and Platform membership lookup outside Business DB transactions on createApproval", async () => {
      const hasher = new PasswordHasherService();
      const pinHash = await hasher.hashSecret("482910");
      const events: string[] = [];
      let inBusinessTx = false;

      const unitOfWork: UnitOfWorkPort = {
        async runInTenantTransaction(ctx, work) {
          inBusinessTx = true;
          events.push("tx:start");
          try {
            return await work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
          } finally {
            inBusinessTx = false;
            events.push("tx:end");
          }
        },
      };

      vi.spyOn(hasher, "verifySecret").mockImplementation(async (hash, plain) => {
        events.push(`argon2:inTx=${inBusinessTx}`);
        return plain === "482910" && hash.length > 0;
      });

      const repo = {
        assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
        findCredentialByMembershipId: vi.fn().mockResolvedValue({
          id: "cred-1",
          tenantId: "tenant-1",
          membershipId: "mem-approver",
          userId: "user-approver",
          pinHash,
          pinSetAt: new Date(),
          failedAttempts: 1,
          lockedUntil: null,
          isActive: true,
        }),
        findPlatformMembershipSnapshot: vi.fn().mockImplementation(async () => {
          events.push(`platformLookup:inTx=${inBusinessTx}`);
          return {
            userId: "user-approver",
            email: "manager@shop.local",
            fullName: "Branch Manager",
            passwordHash: "hash",
            isUserActive: true,
            membershipId: "mem-approver",
            membershipStatus: "ACTIVE",
          };
        }),
        resetPinFailedAttempts: vi.fn().mockResolvedValue(undefined),
        getStaffBranchAuthz: vi.fn().mockResolvedValue({
          hasBranchAccess: true,
          permissions: ["cash.session.review"],
          maxDiscountPercent: "20.00",
        }),
        createApproval: vi.fn().mockResolvedValue(undefined),
      } as unknown as CashManagementRepositoryPort;

      const auditLogsFacade = {
        recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
      } as unknown as AuditLogsFacade;

      const facade = new PosAccessFacade(unitOfWork, repo, hasher, auditLogsFacade);
      const approvalsFacade = new ApprovalsFacade(
        unitOfWork,
        repo,
        facade,
        hasher,
        auditLogsFacade,
      );

      const res = await approvalsFacade.createApproval(
        makeStaffPrincipal({ tenantId: "tenant-1" }),
        {
          action: "CASH_DROP",
          branchId: "branch-1",
          binding: { cashierSessionId: "sess-1", amount: "10000.00" },
          approverMembershipId: "mem-approver",
          approverPin: "482910",
          reason: "Safe drop",
        },
      );

      expect(res.approvedById).toBe("user-approver");
      expect(events).toEqual([
        "tx:start",
        "tx:end",
        "argon2:inTx=false",
        "platformLookup:inTx=false",
        "tx:start",
        "tx:end",
      ]);
    });
  });
});
