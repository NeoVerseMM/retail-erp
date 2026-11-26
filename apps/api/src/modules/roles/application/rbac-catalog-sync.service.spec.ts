import { describe, expect, it } from "vitest";
import {
  CORE_PERMISSION_CATALOG,
  RBAC_BACKFILL_RULES,
} from "../../../common/domain/rbac-catalog.js";
import type { Prisma as BusinessPrisma } from "../../../generated/prisma-business/client.js";
import { syncTenantRbacOnTx } from "./rbac-catalog-sync.service.js";

function createInMemoryTx(
  initialRoles: Array<{ id: string; name: string; isSystem: boolean; permissions: string[] }>,
) {
  const permissions = new Map<
    string,
    { id: string; code: string; module: string; description: string }
  >();
  const roles = new Map<
    string,
    {
      id: string;
      name: string;
      description: string | null;
      maxDiscountPercent: string;
      isSystem: boolean;
    }
  >();
  const rolePermissions = new Map<string, { id: string; roleId: string; permissionId: string }>();
  const settings = new Map<string, unknown>();

  let permCounter = 1;
  for (const r of initialRoles) {
    roles.set(r.name, {
      id: r.id,
      name: r.name,
      description: r.name,
      maxDiscountPercent: r.name === "Owner" ? "100.00" : "25.00",
      isSystem: r.isSystem,
    });
    for (const code of r.permissions) {
      let perm = permissions.get(code);
      if (!perm) {
        perm = { id: `perm-${permCounter++}`, code, module: "m", description: code };
        permissions.set(code, perm);
      }
      rolePermissions.set(`${r.id}:${perm.id}`, {
        id: `rp-${r.id}-${perm.id}`,
        roleId: r.id,
        permissionId: perm.id,
      });
    }
  }

  const tx = {
    permission: {
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { tenantId_code: { code: string } };
        update: { module: string; description: string };
        create: { id: string; code: string; module: string; description: string };
      }) => {
        const existing = permissions.get(where.tenantId_code.code);
        if (existing) {
          existing.module = update.module;
          existing.description = update.description;
          return existing;
        }
        const row = { ...create, id: `perm-${permCounter++}` };
        permissions.set(row.code, row);
        return row;
      },
    },
    role: {
      findUnique: async ({ where }: { where: { tenantId_name: { name: string } } }) =>
        roles.get(where.tenantId_name.name) ?? null,
      create: async ({
        data,
      }: {
        data: {
          id: string;
          name: string;
          description: string | null;
          maxDiscountPercent: string;
          isSystem: boolean;
        };
      }) => {
        roles.set(data.name, { ...data });
        return data;
      },
      update: async ({
        where,
        data,
      }: {
        where: { id: string };
        data: Partial<{ description: string | null; maxDiscountPercent: string }>;
      }) => {
        for (const r of roles.values()) {
          if (r.id === where.id) {
            Object.assign(r, data);
            return r;
          }
        }
        return null;
      },
      findMany: async () => {
        const permById = new Map([...permissions.values()].map((p) => [p.id, p]));
        return [...roles.values()].map((r) => ({
          ...r,
          rolePermissions: [...rolePermissions.values()]
            .filter((rp) => rp.roleId === r.id)
            .map((rp) => ({
              ...rp,
              permission: { code: permById.get(rp.permissionId)!.code },
            })),
        }));
      },
    },
    rolePermission: {
      upsert: async ({
        where,
        create,
      }: {
        where: { tenantId_roleId_permissionId: { roleId: string; permissionId: string } };
        create: { id: string; roleId: string; permissionId: string };
      }) => {
        const key = `${where.tenantId_roleId_permissionId.roleId}:${where.tenantId_roleId_permissionId.permissionId}`;
        if (!rolePermissions.has(key)) {
          rolePermissions.set(key, create);
        }
        return rolePermissions.get(key);
      },
    },
    setting: {
      findUnique: async ({ where }: { where: { tenantId_key: { key: string } } }) => {
        const val = settings.get(where.tenantId_key.key);
        return val === undefined ? null : { key: where.tenantId_key.key, value: val };
      },
      upsert: async ({
        where,
        update,
        create,
      }: {
        where: { tenantId_key: { key: string } };
        update: { value: unknown };
        create: { key: string; value: unknown };
      }) => {
        if (settings.has(where.tenantId_key.key)) {
          settings.set(where.tenantId_key.key, update.value);
        } else {
          settings.set(create.key, create.value);
        }
        return { key: where.tenantId_key.key, value: settings.get(where.tenantId_key.key) };
      },
    },
  };

  return {
    tx: tx as unknown as BusinessPrisma.TransactionClient,
    getRoleCodes: (roleId: string) => {
      const permById = new Map([...permissions.values()].map((p) => [p.id, p.code]));
      return [...rolePermissions.values()]
        .filter((rp) => rp.roleId === roleId)
        .map((rp) => permById.get(rp.permissionId)!);
    },
    revokeFromRole: (roleId: string, code: string) => {
      const perm = permissions.get(code);
      if (perm) {
        rolePermissions.delete(`${roleId}:${perm.id}`);
      }
    },
    getAppliedRules: () => {
      const val = settings.get("rbac.catalog_sync") as { appliedRuleIds?: string[] } | undefined;
      return val?.appliedRuleIds ?? [];
    },
  };
}

describe("RbacCatalogSyncService (syncTenantRbacOnTx)", () => {
  it("applies backfill rules once and does not re-apply after intentional revocation", async () => {
    const store = createInMemoryTx([
      { id: "role-owner", name: "Owner", isSystem: true, permissions: ["roles.read"] },
      {
        id: "role-manager",
        name: "Manager",
        isSystem: true,
        permissions: ["invoices.void", "purchases.write", "inventory.adjust"],
      },
      {
        id: "role-custom",
        name: "Senior Clerk",
        isSystem: false,
        permissions: ["payments.write"],
      },
    ]);

    const first = await syncTenantRbacOnTx(store.tx, "tenant-1");
    expect(first.permissionsSynced).toBe(CORE_PERMISSION_CATALOG.length);
    expect(first.backfillRulesApplied.length).toBe(RBAC_BACKFILL_RULES.length);
    expect(store.getRoleCodes("role-manager")).toContain("cash.closing.confirm");
    expect(store.getRoleCodes("role-manager")).toContain("payments.reverse");
    expect(store.getRoleCodes("role-custom")).toContain("cash.session.operate");
    expect(store.getRoleCodes("role-owner").length).toBe(CORE_PERMISSION_CATALOG.length);

    // Admin intentionally revokes cash.closing.confirm from Manager and cash.session.operate from Senior Clerk
    store.revokeFromRole("role-manager", "cash.closing.confirm");
    store.revokeFromRole("role-custom", "cash.session.operate");

    const second = await syncTenantRbacOnTx(store.tx, "tenant-1");
    expect(second.backfillRulesApplied).toEqual([]);
    expect(store.getRoleCodes("role-manager")).not.toContain("cash.closing.confirm");
    expect(store.getRoleCodes("role-custom")).not.toContain("cash.session.operate");
    expect(store.getAppliedRules().length).toBe(RBAC_BACKFILL_RULES.length);
  });
});
