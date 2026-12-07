import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { PlatformPrismaService } from "../../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../../.env") });
loadEnv({ path: resolve(currentDir, "../../.env") });

// Enforce zero BYPASSRLS / table-owner credentials during integration tests.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run RLS integration tests.",
  );
}

const SEED_ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

interface RoleDto {
  readonly id: string;
  readonly name: string;
  readonly maxDiscountPercent: string;
  readonly isSystem: boolean;
  readonly permissionCodes: readonly string[];
}

describe("Staff & Role Permissions Customization RLS Integration", () => {
  let app: INestApplication;
  let pgPool: Pool;

  const runSuffix = `rp-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantADomainCode = "";
  let ownerAToken = "";
  let tenantBId = "";
  let tenantBDomainCode = "";
  let ownerBToken = "";
  let cashierRoleIdA = "";
  let ownerRoleIdA = "";
  let staffAMembershipId = "";
  let staffAToken = "";
  let roleAdminMembershipId = "";
  let roleAdminToken = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });

    await app.get(PlatformPrismaService).user.updateMany({
      where: { email: "superadmin@retail-erp.local" },
      data: { lastTotpCounter: null },
    });

    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const platformLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: SEED_ADMIN_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformToken = platformLogin.body.accessToken as string;

    const createTenantA = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `rp-alpha-${runSuffix}`,
        name: `Alpha Electrical ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main",
        ownerEmail: `rp-owner-a-${runSuffix}@example.local`,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createTenantA.body.id as string;
    tenantADomainCode = createTenantA.body.domainCode as string;

    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: `rp-owner-a-${runSuffix}@example.local`,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;

    const createTenantB = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `rp-beta-${runSuffix}`,
        name: `Beta Electrical ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Main",
        ownerEmail: `rp-owner-b-${runSuffix}@example.local`,
        ownerFullName: "Beta Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createTenantB.body.id as string;
    tenantBDomainCode = createTenantB.body.domainCode as string;

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: `rp-owner-b-${runSuffix}@example.local`,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerBToken = loginB.body.accessToken as string;

    const rolesARes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const rolesA = rolesARes.body as RoleDto[];
    cashierRoleIdA = rolesA.find((r) => r.name === "Cashier")!.id;
    ownerRoleIdA = rolesA.find((r) => r.name === "Owner")!.id;

    // Create a staff member in Tenant A initially assigned Cashier
    const createdStaff = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: `rp-staff-a-${runSuffix}@example.local`,
        fullName: "Alpha Counter Staff",
        password: "StaffPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleIdA, branchId: null }],
      })
      .expect(201);
    staffAMembershipId = createdStaff.body.membershipId as string;

    const staffLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: `rp-staff-a-${runSuffix}@example.local`,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    staffAToken = staffLogin.body.accessToken as string;

    // Create a non-owner role-administrator in Tenant A with roles.read + roles.write + sales.create
    const roleAdminRole = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: `Role Admin ${runSuffix}`,
        maxDiscountPercent: "10.00",
        permissionCodes: ["roles.read", "roles.write", "sales.create"],
      })
      .expect(201);

    const createdRoleAdmin = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: `rp-roleadmin-a-${runSuffix}@example.local`,
        fullName: "Alpha Role Admin",
        password: "StaffPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: roleAdminRole.body.id as string, branchId: null }],
      })
      .expect(201);
    roleAdminMembershipId = createdRoleAdmin.body.membershipId as string;

    const roleAdminLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: `rp-roleadmin-a-${runSuffix}@example.local`,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    roleAdminToken = roleAdminLogin.body.accessToken as string;
  }, 45_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("verifies runtime DB role is retail_erp_app (NOBYPASSRLS)", async () => {
    const client = await pgPool.connect();
    try {
      const roleRes = await client.query<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(
        "SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user",
      );
      expect(roleRes.rows[0]?.current_user).toBe("retail_erp_app");
      expect(roleRes.rows[0]?.rolsuper).toBe(false);
      expect(roleRes.rows[0]?.rolbypassrls).toBe(false);
    } finally {
      client.release();
    }
  });

  it("supports custom role creation, permission updates, live staff access updates, safe in-use deletion guards, and cross-tenant isolation", async () => {
    expect(tenantAId).not.toBe(tenantBId);
    expect(roleAdminMembershipId.length).toBeGreaterThan(0);

    // 1. Built-in Owner role rejects permission/discount modifications (422 SYSTEM_OWNER_ROLE_IMMUTABLE)
    const ownerEditRes = await request(app.getHttpServer())
      .patch(`/api/v1/roles/${ownerRoleIdA}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        maxDiscountPercent: "50.00",
        permissionCodes: ["sales.create"],
      })
      .expect(422);
    expect(ownerEditRes.body.code).toBe("SYSTEM_OWNER_ROLE_IMMUTABLE");

    // 2. Non-owner with roles.write cannot escalate permissions or discount cap
    const escalationPermRes = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${roleAdminToken}`)
      .send({
        name: `Escalated ${runSuffix}`,
        maxDiscountPercent: "5.00",
        permissionCodes: ["sales.create", "settings.write"],
      })
      .expect(403);
    expect(escalationPermRes.body.code).toBe("PRIVILEGE_ESCALATION_FORBIDDEN");

    const escalationDiscountRes = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${roleAdminToken}`)
      .send({
        name: `Escalated Discount ${runSuffix}`,
        maxDiscountPercent: "20.00",
        permissionCodes: ["sales.create"],
      })
      .expect(403);
    expect(escalationDiscountRes.body.code).toBe("PRIVILEGE_ESCALATION_FORBIDDEN");

    // 3. Tenant A Owner creates a custom role without reports.read initially
    const customRoleRes = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: `Shift Auditor ${runSuffix}`,
        description: "Audits daily sales",
        maxDiscountPercent: "12.50",
        permissionCodes: ["branches.read", "invoices.read"],
      })
      .expect(201);
    const customRoleId = customRoleRes.body.id as string;

    // Assign the custom role to Staff A
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffAMembershipId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        roleAssignments: [{ roleId: customRoleId, branchId: null }],
      })
      .expect(200);

    // Staff A's live token reflects the new role immediately (invoices.read yes, reports.read no)
    const meBefore = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(200);
    expect(meBefore.body.permissions).toContain("invoices.read");
    expect(meBefore.body.permissions).not.toContain("reports.read");
    expect(meBefore.body.maxDiscountPercent).toBe("12.50");

    await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(403);

    // 4. Tenant A Owner updates custom role to add reports.read & raise discount ceiling -> live immediately
    await request(app.getHttpServer())
      .patch(`/api/v1/roles/${customRoleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        maxDiscountPercent: "15.00",
        permissionCodes: ["branches.read", "invoices.read", "reports.read"],
      })
      .expect(200);

    const meAfter = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(200);
    expect(meAfter.body.permissions).toContain("reports.read");
    expect(meAfter.body.maxDiscountPercent).toBe("15.00");

    await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(200);

    // 5. Cross-tenant isolation: Tenant B Owner cannot view, update, or delete Tenant A's custom role
    const tenantBRoles = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect((tenantBRoles.body as RoleDto[]).some((r) => r.id === customRoleId)).toBe(false);

    await request(app.getHttpServer())
      .patch(`/api/v1/roles/${customRoleId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ maxDiscountPercent: "50.00" })
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/roles/${customRoleId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // 6. Deleting an assigned custom role returns 409 ROLE_IN_USE
    const deleteInUse = await request(app.getHttpServer())
      .delete(`/api/v1/roles/${customRoleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(409);
    expect(deleteInUse.body.code).toBe("ROLE_IN_USE");

    // 7. Deleting a system role returns 422 SYSTEM_ROLE_IMMUTABLE
    const deleteSystem = await request(app.getHttpServer())
      .delete(`/api/v1/roles/${cashierRoleIdA}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(422);
    expect(deleteSystem.body.code).toBe("SYSTEM_ROLE_IMMUTABLE");

    // 8. Reassign Staff A back to Cashier, then delete the unused custom role (204) + verify ROLE_DELETED audit
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffAMembershipId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        roleAssignments: [{ roleId: cashierRoleIdA, branchId: null }],
      })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/roles/${customRoleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(204);

    const rolesAfterDelete = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect((rolesAfterDelete.body as RoleDto[]).some((r) => r.id === customRoleId)).toBe(false);

    const auditLogsA = await request(app.getHttpServer())
      .get("/api/v1/audit-logs")
      .query({ action: "ROLE_DELETED", entityType: "ROLE" })
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const deletedLog = (auditLogsA.body.data as Array<{ entityId: string; action: string }>).find(
      (entry) => entry.entityId === customRoleId && entry.action === "ROLE_DELETED",
    );
    expect(deletedLog).toBeDefined();

    // 9. AUD-P0-01 Multi-role per-branch isolation: Manager@Main + Cashier@BranchB and CatalogViewer@All + Manager@Main
    const branchesRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const branchList = (branchesRes.body.data ?? branchesRes.body) as Array<{ id: string }>;
    const mainBranchId = branchList[0]!.id;

    const branchBRes = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: `BRB-${runSuffix.slice(-4).toUpperCase()}`,
        name: "Alpha Branch B",
      })
      .expect(201);
    const branchBId = branchBRes.body.id as string;

    const managerRoleIdA = (rolesAfterDelete.body as RoleDto[]).find(
      (r) => r.name === "Manager",
    )!.id;

    // (a) Manager@MainBranch + Cashier@BranchB: reports.read allowed on MainBranch, DENIED on BranchB (403 BRANCH_ACCESS_DENIED)
    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffAMembershipId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        roleAssignments: [
          { roleId: managerRoleIdA, branchId: mainBranchId },
          { roleId: cashierRoleIdA, branchId: branchBId },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .query({ branchId: mainBranchId })
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(200);

    const deniedBranchBReport = await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .query({ branchId: branchBId })
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(403);
    expect(deniedBranchBReport.body.code).toBe("BRANCH_ACCESS_DENIED");

    // (b) CatalogViewer@AllBranches + Manager@MainBranch: products.read works, reports.read on BranchB is DENIED (403 BRANCH_ACCESS_DENIED)
    const catalogViewerRoleRes = await request(app.getHttpServer())
      .post("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: `Catalog Viewer ${runSuffix}`,
        maxDiscountPercent: "0.00",
        permissionCodes: ["branches.read", "products.read"],
      })
      .expect(201);
    const catalogViewerRoleId = catalogViewerRoleRes.body.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/users/${staffAMembershipId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        roleAssignments: [
          { roleId: catalogViewerRoleId, branchId: null },
          { roleId: managerRoleIdA, branchId: mainBranchId },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(200);

    const deniedTenantWideEscalation = await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .query({ branchId: branchBId })
      .set("Authorization", `Bearer ${staffAToken}`)
      .expect(403);
    expect(deniedTenantWideEscalation.body.code).toBe("BRANCH_ACCESS_DENIED");
  });
});
