import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { PasswordHasherService } from "../../../common/infrastructure/security/password-hasher.service.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type { SettingsFacade } from "../../settings/application/settings.facade.js";
import type { CashManagementRepositoryPort } from "../domain/cash-management.repository.js";
import { ApprovalsFacade } from "./approvals.facade.js";
import type { PosAccessFacade } from "./pos-access.facade.js";

const BRANCH_ID = "01930000-0000-7000-8000-000000000050";
const REQUESTER_USER_ID = "01930000-0000-7000-8000-000000000001";
const REQUESTER_MEMBERSHIP_ID = "01930000-0000-7000-8000-000000000011";
const CHECKER_USER_ID = "01930000-0000-7000-8000-000000000002";
const CHECKER_MEMBERSHIP_ID = "01930000-0000-7000-8000-000000000012";

const principal: StaffTenantContext = {
  actorId: REQUESTER_USER_ID,
  actorType: "STAFF",
  audience: "retail-erp:staff",
  tenantId: "01930000-0000-7000-8000-000000000999",
  membershipId: REQUESTER_MEMBERSHIP_ID,
  permissions: ["purchases.approve", "purchases.write"],
  allowedBranchIds: undefined,
  requestId: "req-approvals-test",
};

describe("ApprovalsFacade maker-checker controls", () => {
  it("excludes requester from eligible approvers and rejects self-approval when controls.maker_checker.enabled is true", async () => {
    const unitOfWork: UnitOfWorkPort = {
      async runInTenantTransaction(ctx, work) {
        return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
      },
    };
    const settingsFacade = {
      getMakerCheckerConfigInCurrentTx: vi.fn().mockResolvedValue({
        enabled: true,
        enforcePurchaseApproval: true,
        purchaseApprovalThreshold: "0.00",
        enforceStockAdjustmentApproval: true,
        enforceStockCountApproval: true,
      }),
    } as unknown as SettingsFacade;

    const repo = {
      assertActiveBranchExists: vi.fn().mockResolvedValue(undefined),
      listActiveCredentialMemberships: vi
        .fn()
        .mockResolvedValue([
          { membershipId: REQUESTER_MEMBERSHIP_ID },
          { membershipId: CHECKER_MEMBERSHIP_ID },
        ]),
      getBatchStaffBranchAuthz: vi.fn().mockResolvedValue(
        new Map([
          [REQUESTER_MEMBERSHIP_ID, { hasBranchAccess: true, permissions: ["purchases.approve"] }],
          [CHECKER_MEMBERSHIP_ID, { hasBranchAccess: true, permissions: ["purchases.approve"] }],
        ]),
      ),
      getStaffBranchAuthz: vi.fn().mockResolvedValue({
        hasBranchAccess: true,
        permissions: ["purchases.approve"],
      }),
      findPlatformMembershipsByIds: vi.fn().mockResolvedValue(
        new Map([
          [
            REQUESTER_MEMBERSHIP_ID,
            {
              userId: REQUESTER_USER_ID,
              fullName: "Maker Admin",
              isActive: true,
              status: "ACTIVE",
            },
          ],
          [
            CHECKER_MEMBERSHIP_ID,
            {
              userId: CHECKER_USER_ID,
              fullName: "Checker Manager",
              isActive: true,
              status: "ACTIVE",
            },
          ],
        ]),
      ),
      createApproval: vi.fn().mockResolvedValue(undefined),
    } as unknown as CashManagementRepositoryPort;

    const posAccessFacade = {
      readActiveCredentialForPinCheckInCurrentTx: vi.fn().mockResolvedValue({}),
      verifyLoadedCredentialAndResolveMember: vi
        .fn()
        .mockResolvedValueOnce({
          membershipId: REQUESTER_MEMBERSHIP_ID,
          userId: REQUESTER_USER_ID,
          fullName: "Maker Admin",
        })
        .mockResolvedValueOnce({
          membershipId: CHECKER_MEMBERSHIP_ID,
          userId: CHECKER_USER_ID,
          fullName: "Checker Manager",
        }),
      resetPinFailedAttemptsInCurrentTx: vi.fn().mockResolvedValue(undefined),
      recordPinFailedAttempt: vi.fn().mockResolvedValue(undefined),
    } as unknown as PosAccessFacade;

    const passwordHasher = {
      generateOpaqueToken: vi.fn().mockReturnValue("opaque-token"),
      sha256Hex: vi.fn().mockReturnValue("hashed-token"),
    } as unknown as PasswordHasherService;

    const auditLogsFacade = {
      recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
    } as unknown as AuditLogsFacade;

    const facade = new ApprovalsFacade(
      unitOfWork,
      repo,
      posAccessFacade,
      passwordHasher,
      auditLogsFacade,
      settingsFacade,
    );

    const eligible = await facade.listEligibleApprovers(principal, {
      branchId: BRANCH_ID,
      action: "THREE_WAY_MATCH_OVERRIDE",
    });
    expect(eligible).toEqual([
      {
        membershipId: CHECKER_MEMBERSHIP_ID,
        userId: CHECKER_USER_ID,
        displayName: "Checker Manager",
      },
    ]);

    await expect(
      facade.createApproval(principal, {
        action: "THREE_WAY_MATCH_OVERRIDE",
        branchId: BRANCH_ID,
        binding: { purchaseId: "po-1", goodsReceiptId: "", totalAmount: "60000.00" },
        approverMembershipId: REQUESTER_MEMBERSHIP_ID,
        approverPin: "123456",
        reason: "Price variance",
      }),
    ).rejects.toMatchObject({
      code: "MAKER_CHECKER_SELF_APPROVAL_FORBIDDEN",
      statusCode: 403,
    });

    const issued = await facade.createApproval(principal, {
      action: "THREE_WAY_MATCH_OVERRIDE",
      branchId: BRANCH_ID,
      binding: { purchaseId: "po-1", goodsReceiptId: "", totalAmount: "60000.00" },
      approverMembershipId: CHECKER_MEMBERSHIP_ID,
      approverPin: "123456",
      reason: "Supplier freight surcharge approved",
    });
    expect(issued.action).toBe("THREE_WAY_MATCH_OVERRIDE");
    expect(issued.approvedById).toBe(CHECKER_USER_ID);
  });
});
