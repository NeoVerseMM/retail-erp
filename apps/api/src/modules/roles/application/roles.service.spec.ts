import { describe, expect, it, vi } from "vitest";
import type { UnitOfWorkPort } from "../../../common/application/unit-of-work.port.js";
import type { StaffTenantContext } from "../../../common/domain/tenant-context.js";
import type { AuditLogsFacade } from "../../audit-logs/application/audit-logs.facade.js";
import type {
  RoleCallerAuthorityRecord,
  RoleRecord,
  RoleRepositoryPort,
} from "../domain/role.repository.js";
import { RolesService } from "./roles.service.js";

const TENANT_ID = "01930000-0000-7000-8000-000000000111";
const ACTOR_ID = "01930000-0000-7000-8000-000000000001";
const MEMBERSHIP_ID = "01930000-0000-7000-8000-000000000222";

const ownerPrincipal: StaffTenantContext = {
  actorType: "STAFF",
  audience: "retail-erp:staff",
  actorId: ACTOR_ID,
  tenantId: TENANT_ID,
  membershipId: MEMBERSHIP_ID,
  permissions: ["roles.read", "roles.write"],
  requestId: "req-roles-001",
};

const ownerAuthority: RoleCallerAuthorityRecord = {
  isOwner: true,
  permissionCodes: ["roles.read", "roles.write", "sales.create"],
  maxDiscountPercent: "100.00",
};

const managerAuthority: RoleCallerAuthorityRecord = {
  isOwner: false,
  permissionCodes: ["roles.read", "roles.write", "sales.create", "invoices.read"],
  maxDiscountPercent: "25.00",
};

function makeRoleRecord(overrides: Partial<RoleRecord> = {}): RoleRecord {
  return {
    id: "01930000-0000-7000-8000-000000000333",
    tenantId: TENANT_ID,
    name: "Shift Lead",
    description: "Store lead",
    maxDiscountPercent: "10.00",
    isSystem: false,
    permissionCodes: ["sales.create", "invoices.read"],
    createdAt: new Date("2026-01-01T00:00:00.000Z"),
    updatedAt: new Date("2026-01-01T00:00:00.000Z"),
    ...overrides,
  };
}

function createTestRolesService(repoOverrides: Partial<RoleRepositoryPort>) {
  const unitOfWork: UnitOfWorkPort = {
    async runInTenantTransaction(ctx, work) {
      return work({ tenantId: ctx.tenantId, requestId: ctx.requestId });
    },
  };
  const auditLogsFacade = {
    recordInCurrentTx: vi.fn().mockResolvedValue(undefined),
  } as unknown as AuditLogsFacade;

  const service = new RolesService(
    unitOfWork,
    repoOverrides as RoleRepositoryPort,
    auditLogsFacade,
  );

  return { service, auditLogsFacade };
}

describe("RolesService customization, privilege boundaries & deletion", () => {
  it("creates a custom role for Owner, normalizes values, and records ROLE_CREATED audit log", async () => {
    const createdRole = makeRoleRecord({
      name: "Floor Supervisor",
      maxDiscountPercent: "12.50",
      permissionCodes: ["invoices.read", "sales.create"],
    });
    const create = vi.fn().mockResolvedValue(createdRole);
    const findPermissionIdsByCodes = vi.fn().mockResolvedValue(
      new Map([
        ["sales.create", "perm-1"],
        ["invoices.read", "perm-2"],
      ]),
    );

    const { service, auditLogsFacade } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(ownerAuthority),
      findPermissionIdsByCodes,
      create,
    });

    const result = await service.createRole(ownerPrincipal, {
      name: "  Floor Supervisor  ",
      description: "   ",
      maxDiscountPercent: "12.5",
      permissionCodes: ["sales.create", "invoices.read", "sales.create"],
    });

    expect(result).toEqual(createdRole);
    expect(create).toHaveBeenCalledWith({
      id: expect.any(String),
      tenantId: TENANT_ID,
      name: "Floor Supervisor",
      description: null,
      maxDiscountPercent: "12.50",
      permissionIds: ["perm-1", "perm-2"],
    });
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ROLE_CREATED",
        entityType: "ROLE",
        entityId: createdRole.id,
      }),
    );
  });

  it("rejects unknown permissions, invalid discount ceilings, and branch-scoped callers", async () => {
    const { service } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(ownerAuthority),
      findPermissionIdsByCodes: vi.fn().mockResolvedValue(new Map([["sales.create", "perm-1"]])),
    });

    await expect(
      service.createRole(
        { ...ownerPrincipal, allowedBranchIds: ["branch-1"] },
        {
          name: "Branch Role",
          maxDiscountPercent: "5.00",
          permissionCodes: ["sales.create"],
        },
      ),
    ).rejects.toMatchObject({ code: "BRANCH_SCOPE_RESTRICTED", statusCode: 403 });

    await expect(
      service.createRole(ownerPrincipal, {
        name: "Bad Discount",
        maxDiscountPercent: "105.00",
        permissionCodes: ["sales.create"],
      }),
    ).rejects.toMatchObject({ code: "INVALID_DISCOUNT_LIMIT", statusCode: 422 });

    await expect(
      service.createRole(ownerPrincipal, {
        name: "Unknown Perm Role",
        maxDiscountPercent: "5.00",
        permissionCodes: ["sales.create", "nonexistent.perm"],
      }),
    ).rejects.toMatchObject({ code: "UNKNOWN_PERMISSIONS", statusCode: 422 });
  });

  it("prevents non-owner callers with roles.write from escalating permissions or discount caps", async () => {
    const create = vi.fn();
    const update = vi.fn();
    const remove = vi.fn();

    const { service } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(managerAuthority),
      findPermissionIdsByCodes: vi.fn().mockResolvedValue(
        new Map([
          ["sales.create", "perm-1"],
          ["invoices.read", "perm-2"],
          ["settings.write", "perm-3"],
        ]),
      ),
      findById: vi.fn().mockResolvedValue(
        makeRoleRecord({
          id: "role-higher",
          name: "Higher Role",
          maxDiscountPercent: "40.00",
          permissionCodes: ["sales.create", "settings.write"],
        }),
      ),
      create,
      update,
      delete: remove,
    });

    // Cannot create a role granting a permission caller lacks
    await expect(
      service.createRole(ownerPrincipal, {
        name: "Escalated Role",
        maxDiscountPercent: "10.00",
        permissionCodes: ["sales.create", "settings.write"],
      }),
    ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

    // Cannot create a role with a higher discount ceiling than caller's own
    await expect(
      service.createRole(ownerPrincipal, {
        name: "High Discount Role",
        maxDiscountPercent: "30.00",
        permissionCodes: ["sales.create"],
      }),
    ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

    // Cannot modify or delete a role whose current privileges exceed caller's
    await expect(
      service.updateRole(ownerPrincipal, "role-higher", { maxDiscountPercent: "10.00" }),
    ).rejects.toMatchObject({ code: "PRIVILEGE_ESCALATION_FORBIDDEN", statusCode: 403 });

    await expect(service.deleteRole(ownerPrincipal, "role-higher")).rejects.toMatchObject({
      code: "PRIVILEGE_ESCALATION_FORBIDDEN",
      statusCode: 403,
    });

    expect(create).not.toHaveBeenCalled();
    expect(update).not.toHaveBeenCalled();
    expect(remove).not.toHaveBeenCalled();
  });

  it("allows non-owner callers to manage custom roles strictly within their own privilege bounds", async () => {
    const customRole = makeRoleRecord({
      id: "role-bounded",
      name: "Counter Assistant",
      maxDiscountPercent: "10.00",
      permissionCodes: ["sales.create"],
    });
    const updatedRole = makeRoleRecord({
      id: "role-bounded",
      name: "Counter Assistant",
      maxDiscountPercent: "20.00",
      permissionCodes: ["invoices.read", "sales.create"],
    });

    const create = vi.fn().mockResolvedValue(customRole);
    const update = vi.fn().mockResolvedValue(updatedRole);
    const remove = vi.fn().mockResolvedValue(undefined);

    const { service } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(managerAuthority),
      findPermissionIdsByCodes: vi.fn().mockResolvedValue(
        new Map([
          ["sales.create", "perm-1"],
          ["invoices.read", "perm-2"],
        ]),
      ),
      findById: vi.fn().mockResolvedValue(customRole),
      countMemberAssignments: vi.fn().mockResolvedValue(0),
      hasPendingInvitationForRole: vi.fn().mockResolvedValue(false),
      create,
      update,
      delete: remove,
    });

    await expect(
      service.createRole(ownerPrincipal, {
        name: "Counter Assistant",
        maxDiscountPercent: "10.00",
        permissionCodes: ["sales.create"],
      }),
    ).resolves.toEqual(customRole);

    await expect(
      service.updateRole(ownerPrincipal, "role-bounded", {
        maxDiscountPercent: "20.00",
        permissionCodes: ["sales.create", "invoices.read"],
      }),
    ).resolves.toEqual(updatedRole);

    await expect(service.deleteRole(ownerPrincipal, "role-bounded")).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("role-bounded", TENANT_ID);
  });

  it("protects built-in Owner permissions & discount ceiling while allowing Manager/Cashier permission edits", async () => {
    const ownerSystemRole = makeRoleRecord({
      id: "role-owner",
      name: "Owner",
      isSystem: true,
      maxDiscountPercent: "100.00",
      permissionCodes: ["roles.read", "roles.write", "sales.create"],
    });
    const cashierSystemRole = makeRoleRecord({
      id: "role-cashier",
      name: "Cashier",
      isSystem: true,
      maxDiscountPercent: "5.00",
      permissionCodes: ["sales.create"],
    });
    const updatedCashier = makeRoleRecord({
      ...cashierSystemRole,
      maxDiscountPercent: "8.00",
      permissionCodes: ["invoices.read", "sales.create"],
    });

    const update = vi.fn().mockResolvedValue(updatedCashier);
    const findById = vi.fn().mockImplementation(async (id: string) => {
      if (id === "role-owner") return ownerSystemRole;
      if (id === "role-cashier") return cashierSystemRole;
      return null;
    });

    const { service } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(ownerAuthority),
      findPermissionIdsByCodes: vi.fn().mockResolvedValue(
        new Map([
          ["sales.create", "perm-1"],
          ["invoices.read", "perm-2"],
        ]),
      ),
      findById,
      update,
    });

    await expect(
      service.updateRole(ownerPrincipal, "role-owner", {
        permissionCodes: ["sales.create"],
      }),
    ).rejects.toMatchObject({ code: "SYSTEM_OWNER_ROLE_IMMUTABLE", statusCode: 422 });

    await expect(
      service.updateRole(ownerPrincipal, "role-owner", {
        maxDiscountPercent: "50.00",
      }),
    ).rejects.toMatchObject({ code: "SYSTEM_OWNER_ROLE_IMMUTABLE", statusCode: 422 });

    await expect(
      service.updateRole(ownerPrincipal, "role-cashier", {
        name: "Renamed Cashier",
      }),
    ).rejects.toMatchObject({ code: "SYSTEM_ROLE_IMMUTABLE", statusCode: 422 });

    const res = await service.updateRole(ownerPrincipal, "role-cashier", {
      maxDiscountPercent: "8.00",
      permissionCodes: ["sales.create", "invoices.read"],
    });
    expect(res).toEqual(updatedCashier);
    expect(update).toHaveBeenCalledTimes(1);
  });

  it("blocks deletion of system roles, assigned custom roles, or invited roles, and deletes unused custom roles", async () => {
    const systemRole = makeRoleRecord({ id: "role-sys", name: "Cashier", isSystem: true });
    const customRole = makeRoleRecord({ id: "role-custom", name: "Auditor", isSystem: false });
    const remove = vi.fn().mockResolvedValue(undefined);

    const countMemberAssignments = vi.fn().mockResolvedValue(2);
    const hasPendingInvitationForRole = vi.fn().mockResolvedValue(false);

    const { service, auditLogsFacade } = createTestRolesService({
      getCallerAuthority: vi.fn().mockResolvedValue(ownerAuthority),
      findById: vi.fn().mockImplementation(async (id: string) => {
        if (id === "role-sys") return systemRole;
        if (id === "role-custom") return customRole;
        return null;
      }),
      countMemberAssignments,
      hasPendingInvitationForRole,
      delete: remove,
    });

    await expect(service.deleteRole(ownerPrincipal, "role-missing")).rejects.toMatchObject({
      code: "ROLE_NOT_FOUND",
      statusCode: 404,
    });

    await expect(service.deleteRole(ownerPrincipal, "role-sys")).rejects.toMatchObject({
      code: "SYSTEM_ROLE_IMMUTABLE",
      statusCode: 422,
    });

    await expect(service.deleteRole(ownerPrincipal, "role-custom")).rejects.toMatchObject({
      code: "ROLE_IN_USE",
      statusCode: 409,
    });

    countMemberAssignments.mockResolvedValueOnce(0);
    hasPendingInvitationForRole.mockResolvedValueOnce(true);

    await expect(service.deleteRole(ownerPrincipal, "role-custom")).rejects.toMatchObject({
      code: "ROLE_IN_USE",
      statusCode: 409,
    });

    countMemberAssignments.mockResolvedValueOnce(0);
    hasPendingInvitationForRole.mockResolvedValueOnce(false);

    await expect(service.deleteRole(ownerPrincipal, "role-custom")).resolves.toBeUndefined();
    expect(remove).toHaveBeenCalledWith("role-custom", TENANT_ID);
    expect(auditLogsFacade.recordInCurrentTx).toHaveBeenCalledWith(
      expect.objectContaining({
        action: "ROLE_DELETED",
        entityType: "ROLE",
        entityId: "role-custom",
      }),
    );
  });
});
