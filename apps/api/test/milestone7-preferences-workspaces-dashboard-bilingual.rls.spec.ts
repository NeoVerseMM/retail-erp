import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Enforce zero BYPASSRLS / table-owner credentials during integration tests.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run M7 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Milestone 7 — Server Preferences, Dual Portal RLS, Workspaces, Dashboard & Bilingual Search", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;

  const runSuffix = `m7-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  let platformToken = "";

  // Isolated LIVE tenants for Dashboard, Bilingual, Staff & Portal Preferences
  let tenantAId = "";
  let tenantASlug = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBSlug = "";
  let tenantBDomainCode = "";

  let ownerAEmail = "";
  let ownerAUserId = "";
  let ownerAToken = "";

  let ownerBEmail = "";
  let ownerBUserId = "";
  let ownerBToken = "";

  let cashierAEmail = "";
  let cashierAToken = "";
  let branch2AuditorEmail = "";
  let branch2AuditorToken = "";

  // Multi-shop user belonging to two unrelated tenants (must authenticate explicitly with domainCode)
  let multiShopEmail = "";
  let multiShopTenantAToken = "";

  // Branches & Units in Tenant A
  let branchA1Id = "";
  let branchA2Id = "";
  let pcsUnitAId = "";
  let mtrUnitAId = "";

  // Customers & Portal Accounts across Tenant A (2 customers) and Tenant B (1 customer)
  let custA1Id = "";
  let custA1UserId = "";
  let custA1PortalToken = "";
  let custA2Id = "";
  let custA2UserId = "";
  let custA2PortalToken = "";
  let custB1Id = "";
  let custB1PortalToken = "";

  const custA1Phone = `0971${Math.floor(1000000 + Math.random() * 8999999)}`;
  const custA2Phone = `0972${Math.floor(1000000 + Math.random() * 8999999)}`;
  const custB1Phone = `0973${Math.floor(1000000 + Math.random() * 8999999)}`;

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });
    platformPool = new Pool({ connectionString: PLATFORM_RUNTIME_DB_URL });

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
    );

    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const platformLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformToken = platformLogin.body.accessToken as string;

    tenantASlug = `m7-alpha-${runSuffix}`;
    tenantBSlug = `m7-beta-${runSuffix}`;
    ownerAEmail = `m7-owner-a-${runSuffix}@example.local`;
    ownerBEmail = `m7-owner-b-${runSuffix}@example.local`;
    cashierAEmail = `m7-cashier-a-${runSuffix}@example.local`;
    branch2AuditorEmail = `m7-branch2-${runSuffix}@example.local`;
    multiShopEmail = `m7-multishop-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantASlug,
        name: `Alpha M7 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha M7 Main",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha M7 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantBSlug,
        name: `Beta M7 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta M7 Main",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta M7 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createBRes.body.id as string;
    tenantBDomainCode = createBRes.body.domainCode as string;

    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;
    ownerAUserId = loginA.body.user.id as string;

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: ownerBEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerBToken = loginB.body.accessToken as string;
    ownerBUserId = loginB.body.user.id as string;

    // Branches on Tenant A
    const branchesARes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = (branchesARes.body.data as Array<{ id: string }>)[0]!.id;

    branchA2Id = (
      await request(app.getHttpServer())
        .post("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: "WH2",
          name: "North Warehouse",
          nameSecondary: "မြောက်ပိုင်း ဂိုဒေါင်",
          isDefault: false,
          isActive: true,
        })
        .expect(201)
    ).body.id as string;

    // Roles & Staff on Tenant A
    const rolesARes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const rolesA = rolesARes.body as Array<{ id: string; name: string }>;
    const cashierRoleAId = rolesA.find((r) => r.name === "Cashier")!.id;
    const managerRoleAId = rolesA.find((r) => r.name === "Manager")!.id;

    const rolesBRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    const cashierRoleBId = (rolesBRes.body as Array<{ id: string; name: string }>).find(
      (r) => r.name === "Cashier",
    )!.id;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierAEmail,
        fullName: "Cashier M7",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleAId, branchId: null }],
      })
      .expect(201);

    cashierAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashierAEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const auditorRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "Branch2 Dashboard Viewer",
          maxDiscountPercent: "0.00",
          permissionCodes: ["reports.read", "branches.read"],
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: branch2AuditorEmail,
        fullName: "Branch2 Viewer",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: auditorRoleId, branchId: branchA2Id }],
      })
      .expect(201);

    branch2AuditorToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: branch2AuditorEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    // Create Multi-Shop User in Tenant A, then link into Tenant B
    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: multiShopEmail,
        fullName: "Multi-Shop Operator",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleAId, branchId: null }],
      })
      .expect(201);

    // Link multiShopEmail into Tenant B via platform membership + role assignment
    const multiShopLoginSingle = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    const multiShopUserId = multiShopLoginSingle.body.user.id as string;

    const client = await pgPool.connect();
    try {
      const membershipBId = uuidv7();
      await platformPool.query(
        `INSERT INTO platform.tenant_memberships (id, tenant_id, user_id, is_owner, status, created_at, updated_at)
         VALUES ($1, $2, $3, false, 'ACTIVE', now(), now())`,
        [membershipBId, tenantBId, multiShopUserId],
      );
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [tenantBId],
      );
      await client.query(
        `INSERT INTO business.membership_role_assignments (id, tenant_id, membership_id, role_id, branch_id, created_at)
         VALUES ($1, $2, $3, $4, NULL, now())`,
        [uuidv7(), tenantBId, membershipBId, cashierRoleBId],
      );
      await client.query("COMMIT");
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }

    const multiLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(multiLogin.body.actorType).toBe("STAFF");
    expect(multiLogin.body.tenant.id).toBe(tenantAId);
    multiShopTenantAToken = multiLogin.body.accessToken as string;

    // Units in Tenant A
    const drawerA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          code: "M7-MAIN",
          name: "Milestone 7 Counter Drawer",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", uuidv7())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawerA1Id,
        openingFloatAmount: "50000",
      })
      .expect(201);

    const unitsA = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    pcsUnitAId = unitsA.find((u) => u.code === "PCS")!.id;
    mtrUnitAId = unitsA.find((u) => u.code === "MTR")!.id;

    // Customers & Portal Accounts in Tenant A and Tenant B
    custA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: "M7-CUST-A1",
          name: "ဦးမောင်မောင်",
          nameSecondary: "U Maung Maung",
          phone: custA1Phone,
          creditLimit: "1000000",
        })
        .expect(201)
    ).body.id as string;

    custA2Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: "M7-CUST-A2",
          name: "ဒေါ်အေးအေး",
          nameSecondary: "Daw Aye Aye",
          phone: custA2Phone,
          creditLimit: "500000",
        })
        .expect(201)
    ).body.id as string;

    custB1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({
          code: "M7-CUST-B1",
          name: "Beta Customer 1",
          phone: custB1Phone,
          creditLimit: "500000",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${custA1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: custA1Phone, passcode: "246810" })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${custA2Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: custA2Phone, passcode: "246810" })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${custB1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ phone: custB1Phone, passcode: "246810" })
      .expect(201);

    const portalLoginA1 = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({ tenantCode: tenantADomainCode, phone: custA1Phone, passcode: "246810" })
      .expect(200);
    custA1PortalToken = portalLoginA1.body.accessToken as string;
    custA1UserId = portalLoginA1.body.user.id as string;

    const portalLoginA2 = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({ tenantCode: tenantADomainCode, phone: custA2Phone, passcode: "246810" })
      .expect(200);
    custA2PortalToken = portalLoginA2.body.accessToken as string;
    custA2UserId = portalLoginA2.body.user.id as string;

    const portalLoginB1 = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({ tenantCode: tenantBDomainCode, phone: custB1Phone, passcode: "246810" })
      .expect(200);
    custB1PortalToken = portalLoginB1.body.accessToken as string;
  }, 60_000);

  afterAll(async () => {
    await platformPool?.end();
    await pgPool?.end();
    await app?.close();
  });

  it("1. Enforces Staff & multi-shop server preferences, /auth/me hydration, User A vs B isolation, DTO whitelist, CUSTOMER 403, and DB DELETE revocation", async () => {
    // Verify restricted DB role is retail_erp_app with NOBYPASSRLS
    const roleRes = await pgPool.query<{
      current_user: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(
      "SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user",
    );
    expect(roleRes.rows[0]?.current_user).toBe("retail_erp_app");
    expect(roleRes.rows[0]?.rolsuper).toBe(false);
    expect(roleRes.rows[0]?.rolbypassrls).toBe(false);

    // Default preferences for STAFF (Owner A)
    const initialPrefsA = await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(initialPrefsA.body).toMatchObject({
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
      tableDensity: "COMFORTABLE",
      sidebarCollapsed: false,
    });
    expect(initialPrefsA.body).not.toHaveProperty("defaultWorkspaceMode");

    // Update all 5 active preference fields as STAFF (Owner A)
    const updatedPrefsA = await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        navigationLayout: "TOP_MENU",
        themeMode: "DARK",
        locale: "MY",
        tableDensity: "COMPACT",
        sidebarCollapsed: true,
      })
      .expect(200);
    expect(updatedPrefsA.body).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
      tableDensity: "COMPACT",
      sidebarCollapsed: true,
    });
    expect(updatedPrefsA.body).not.toHaveProperty("defaultWorkspaceMode");

    // Verify persistence in platform.user_preferences and hydration in GET /api/v1/auth/me
    const dbRowA = await platformPool.query<{
      navigation_layout: string;
      theme_mode: string;
      locale: string;
      table_density: string;
      sidebar_collapsed: boolean;
    }>(
      `SELECT navigation_layout::text, theme_mode::text, locale::text, table_density::text, sidebar_collapsed
       FROM platform.user_preferences
       WHERE user_id = $1`,
      [ownerAUserId],
    );
    expect(dbRowA.rows[0]).toEqual({
      navigation_layout: "TOP_MENU",
      theme_mode: "DARK",
      locale: "MY",
      table_density: "COMPACT",
      sidebar_collapsed: true,
    });

    const authMeA = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(authMeA.body.preferences).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
      tableDensity: "COMPACT",
      sidebarCollapsed: true,
    });
    expect(authMeA.body.preferences).not.toHaveProperty("defaultWorkspaceMode");

    // Works for domain-authenticated multi-shop STAFF tokens cleanly
    const multiStaffGet = await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${multiShopTenantAToken}`)
      .expect(200);
    expect(multiStaffGet.body.navigationLayout).toBe("DRAWER");

    const multiStaffPatch = await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${multiShopTenantAToken}`)
      .send({
        navigationLayout: "TOP_MENU",
        themeMode: "DARK",
        locale: "MY",
      })
      .expect(200);
    expect(multiStaffPatch.body).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
    });

    const multiStaffMe = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${multiShopTenantAToken}`)
      .expect(200);
    expect(multiStaffMe.body.actorType).toBe("STAFF");
    expect(multiStaffMe.body.tenant.id).toBe(tenantAId);
    expect(multiStaffMe.body.preferences).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
    });

    // User B (Owner B) remains completely isolated from User A and Multi-Shop User
    const prefsB = await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(prefsB.body).toMatchObject({
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
      tableDensity: "COMFORTABLE",
      sidebarCollapsed: false,
    });

    const authMeB = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(authMeB.body.user.id).toBe(ownerBUserId);
    expect(authMeB.body.preferences).toMatchObject({
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
    });

    // Reject unknown and removed workspace-switching fields (400) via forbidNonWhitelisted
    await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        themeMode: "LIGHT",
        userId: ownerBUserId,
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        defaultWorkspaceMode: "DEMO",
      })
      .expect(400);

    await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        unknownPreferenceField: "INJECTED",
      })
      .expect(400);

    // Reject CUSTOMER tokens (403)
    await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .send({ themeMode: "DARK" })
      .expect(403);

    // Raw SQL DELETE FROM platform.user_preferences fails (42501) under retail_erp_app
    await expect(
      platformPool.query("DELETE FROM platform.user_preferences WHERE user_id = $1", [
        ownerAUserId,
      ]),
    ).rejects.toMatchObject({ code: "42501" });
  });

  it("2. Enforces Customer Portal Preferences dual tenant_id + customer_id RLS, zero cross-customer leakage, and preserved customer_users credential isolation", async () => {
    // Customer 1 of Tenant A updates { themeMode: "DARK", locale: "MY" }
    const patchRes = await request(app.getHttpServer())
      .patch("/api/v1/portal/me/preferences")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .send({ themeMode: "DARK", locale: "MY" })
      .expect(200);
    expect(patchRes.body).toMatchObject({
      themeMode: "DARK",
      locale: "MY",
    });

    // Read via GET /api/v1/portal/me and GET /api/v1/auth/me
    const portalMeA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(portalMeA1.body.customerId).toBe(custA1Id);
    expect(portalMeA1.body.preferences).toMatchObject({
      themeMode: "DARK",
      locale: "MY",
    });

    const authMeCustA1 = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(authMeCustA1.body.actorType).toBe("CUSTOMER");
    expect(authMeCustA1.body.portalPreferences).toMatchObject({
      themeMode: "DARK",
      locale: "MY",
    });

    // Reject unknown fields (400) and STAFF token (403) on /api/v1/portal/me/preferences
    await request(app.getHttpServer())
      .patch("/api/v1/portal/me/preferences")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .send({ themeMode: "LIGHT", customerId: custA2Id })
      .expect(400);

    await request(app.getHttpServer())
      .patch("/api/v1/portal/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ themeMode: "DARK" })
      .expect(403);

    // Customer 2 in the SAME Tenant A sees independent defaults (LIGHT / EN)
    const portalMeA2 = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${custA2PortalToken}`)
      .expect(200);
    expect(portalMeA2.body.customerId).toBe(custA2Id);
    expect(portalMeA2.body.preferences).toMatchObject({
      themeMode: "LIGHT",
      locale: "EN",
    });

    const authMeCustA2 = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${custA2PortalToken}`)
      .expect(200);
    expect(authMeCustA2.body.portalPreferences).toMatchObject({
      themeMode: "LIGHT",
      locale: "EN",
    });

    // Customer 1 in Tenant B sees independent defaults (LIGHT / EN)
    const portalMeB1 = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${custB1PortalToken}`)
      .expect(200);
    expect(portalMeB1.body.customerId).toBe(custB1Id);
    expect(portalMeB1.body.preferences).toMatchObject({
      themeMode: "LIGHT",
      locale: "EN",
    });

    // Direct PostgreSQL retail_erp_app RLS adversarial checks
    const client = await pgPool.connect();
    try {
      // (a) Unset context returns 0 rows and fails closed on INSERT
      const unsetCount = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.customer_user_preferences",
      );
      expect(unsetCount.rows[0]?.count).toBe("0");

      await expect(
        client.query(
          `INSERT INTO business.customer_user_preferences (id, tenant_id, customer_id, customer_user_id, theme_mode, locale, updated_at)
           VALUES ($1, $2, $3, $4, 'DARK', 'MY', now())`,
          [uuidv7(), tenantAId, custA1Id, custA1UserId],
        ),
      ).rejects.toMatchObject({ code: "42501" });

      // (b) Empty app.current_tenant_id or empty app.current_customer_id returns 0 rows and fails closed on INSERT
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', '', true),
                set_config('app.current_customer_id', $1, true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [custA1Id],
      );
      const emptyTenantRes = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.customer_user_preferences",
      );
      expect(emptyTenantRes.rows[0]?.count).toBe("0");
      await expect(
        client.query(
          `INSERT INTO business.customer_user_preferences (id, tenant_id, customer_id, customer_user_id, theme_mode, locale, updated_at)
           VALUES ($1, $2, $3, $4, 'DARK', 'MY', now())`,
          [uuidv7(), tenantAId, custA1Id, custA1UserId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.current_customer_id', '', true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [tenantAId],
      );
      const emptyCustRes = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.customer_user_preferences",
      );
      expect(emptyCustRes.rows[0]?.count).toBe("0");
      await expect(
        client.query(
          `INSERT INTO business.customer_user_preferences (id, tenant_id, customer_id, customer_user_id, theme_mode, locale, updated_at)
           VALUES ($1, $2, $3, $4, 'DARK', 'MY', now())`,
          [uuidv7(), tenantAId, custA1Id, custA1UserId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK");

      // (c) CUSTOMER 1 attempting INSERT with Customer 2's customer_id fails with RLS (42501)
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.current_customer_id', $2, true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [tenantAId, custA1Id],
      );
      const visibleRows = await client.query<{ customer_id: string }>(
        "SELECT customer_id FROM business.customer_user_preferences",
      );
      expect(visibleRows.rows).toEqual([{ customer_id: custA1Id }]);

      await expect(
        client.query(
          `INSERT INTO business.customer_user_preferences (id, tenant_id, customer_id, customer_user_id, theme_mode, locale, updated_at)
           VALUES ($1, $2, $3, $4, 'DARK', 'MY', now())`,
          [uuidv7(), tenantAId, custA2Id, custA2UserId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK");

      // (d) CUSTOMER 1 attempting INSERT cross-linking own customer_id with Customer 2's customer_user_id fails with composite FK (23503)
      // First clear Customer 2's auto-created preference row as STAFF so unique(tenant_id, customer_user_id) doesn't fire ahead of composite FK
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.actor_type', 'STAFF', true)`,
        [tenantAId],
      );
      await client.query("DELETE FROM business.customer_user_preferences WHERE customer_id = $1", [
        custA2Id,
      ]);
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.current_customer_id', $2, true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [tenantAId, custA1Id],
      );
      await expect(
        client.query(
          `INSERT INTO business.customer_user_preferences (id, tenant_id, customer_id, customer_user_id, theme_mode, locale, updated_at)
           VALUES ($1, $2, $3, $4, 'DARK', 'MY', now())`,
          [uuidv7(), tenantAId, custA1Id, custA2UserId],
        ),
      ).rejects.toMatchObject({ code: "23503" });
      await client.query("ROLLBACK");

      // (e) CUSTOMER 1 attempting UPDATE on Customer 2's row affects 0 rows; re-pointing own row's customer_id to Customer 2 fails (42501 / 23503)
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.current_customer_id', $2, true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [tenantAId, custA1Id],
      );
      const crossCustUpdate = await client.query(
        "UPDATE business.customer_user_preferences SET theme_mode = 'DARK' WHERE customer_id = $1",
        [custA2Id],
      );
      expect(crossCustUpdate.rowCount).toBe(0);

      await expect(
        client.query(
          "UPDATE business.customer_user_preferences SET customer_id = $1 WHERE customer_id = $2",
          [custA2Id, custA1Id],
        ),
      ).rejects.toSatisfy((err: { code?: string }) => err.code === "42501" || err.code === "23503");
      await client.query("ROLLBACK");

      // (f) CUSTOMER 1 attempting DELETE FROM business.customer_user_preferences affects 0 rows
      await client.query("BEGIN");
      await client.query(
        `SELECT set_config('app.current_tenant_id', $1, true),
                set_config('app.current_customer_id', $2, true),
                set_config('app.actor_type', 'CUSTOMER', true)`,
        [tenantAId, custA1Id],
      );
      const deletePrefsAttempt = await client.query(
        "DELETE FROM business.customer_user_preferences",
      );
      expect(deletePrefsAttempt.rowCount).toBe(0);

      // (g) CUSTOMER 1 attempting UPDATE / DELETE / INSERT on business.customer_users STILL fails or affects 0 rows
      const updateCredsAttempt = await client.query(
        "UPDATE business.customer_users SET passcode_hash = 'tampered-hash'",
      );
      expect(updateCredsAttempt.rowCount).toBe(0);

      const deleteCredsAttempt = await client.query("DELETE FROM business.customer_users");
      expect(deleteCredsAttempt.rowCount).toBe(0);

      await expect(
        client.query(
          `INSERT INTO business.customer_users (id, tenant_id, customer_id, phone, passcode_hash, is_active, created_at, updated_at)
           VALUES ($1, $2, $3, '09999999999', 'hash', true, now(), now())`,
          [uuidv7(), tenantAId, custA1Id],
        ),
      ).rejects.toMatchObject({ code: "42501" });

      await client.query("COMMIT");
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  });

  it("3. Enforces explicit Domain Code staff login, cross-shop membership isolation, and switch-tenant removal", async () => {
    // Missing domainCode on staff login rejected 400
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
      })
      .expect(400);

    // Seeded owner@duwun-star.local signs in explicitly with DUWUNSTAR Domain Code
    const liveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: "duwunstar",
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
      })
      .expect(200);

    expect(liveLogin.body.actorType).toBe("STAFF");
    expect(liveLogin.body.tenant).toMatchObject({
      slug: "duwun-star",
      domainCode: "DUWUNSTAR",
      workspaceMode: "LIVE",
      organizationGroupSlug: "duwun-star",
    });

    const activeSlugs = (
      liveLogin.body.memberships as Array<{
        tenantSlug: string;
        tenantDomainCode: string;
      }>
    ).map((m) => m.tenantSlug);
    expect(activeSlugs).toEqual(["duwun-star"]);

    // Cross-tenant domainCode lookup for owner@duwun-star.local fails closed with 401
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
      })
      .expect(401);

    // Multi-shop user across two unrelated tenants MUST specify domainCode (400 if omitted)
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(400);

    // Multi-shop user signing in with Tenant B domainCode receives Tenant B session scoped strictly to Tenant B
    const shopBLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(shopBLogin.body.actorType).toBe("STAFF");
    expect(shopBLogin.body.tenant.id).toBe(tenantBId);
    expect(shopBLogin.body.tenant.domainCode).toBe(tenantBDomainCode);
    expect(shopBLogin.body.memberships).toHaveLength(1);
    expect(shopBLogin.body.memberships[0].tenantId).toBe(tenantBId);

    // Removed in-app switch-tenant endpoint returns 404
    await request(app.getHttpServer())
      .post("/api/v1/auth/staff/switch-tenant")
      .set("Authorization", `Bearer ${shopBLogin.body.accessToken as string}`)
      .send({ tenantId: tenantAId })
      .expect(404);
  });

  it("4. Confirms removed demo-workspace reset endpoint returns 404 and preserves SQL DELETE blocks on immutable business ledgers", async () => {
    const duwunLiveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: "DUWUNSTAR",
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
      })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${duwunLiveLogin.body.accessToken as string}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(404);

    const duwunTenantId = duwunLiveLogin.body.tenant.id as string;

    // Prove negative SQL DELETE on invoices, payments, expenses, and audit_logs fails (42501)
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [duwunTenantId],
      );
      await expect(client.query("DELETE FROM business.invoices")).rejects.toMatchObject({
        code: "42501",
      });
      await client.query("ROLLBACK");

      for (const targetTid of [duwunTenantId, tenantAId, tenantBId]) {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [targetTid],
        );
        await expect(client.query("DELETE FROM business.payments")).rejects.toMatchObject({
          code: "42501",
        });
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [targetTid],
        );
        await expect(client.query("DELETE FROM business.expenses")).rejects.toMatchObject({
          code: "42501",
        });
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [targetTid],
        );
        await expect(client.query("DELETE FROM business.audit_logs")).rejects.toMatchObject({
          code: "42501",
        });
        await client.query("ROLLBACK");
      }
    } finally {
      await client.query("ROLLBACK").catch(() => undefined);
      client.release();
    }
  }, 45_000);

  it("5. Computes exact MMK decimal KPIs on GET /api/v1/reports/dashboard and enforces reports.read RBAC, tenant isolation & branch scope", async () => {
    const todayUtc = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Yangon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());

    // Seed controlled product, stock, received PO (AP), pending PO, finalized sale + partial payment (AR), and expense on Tenant A Branch 1
    const dashProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `DASH-CBL-${runSuffix}`.slice(0, 32),
          name: "ကြေးကြိုး ၄ မီလီ",
          nameSecondary: "4mm Copper Wire",
          baseUnitId: mtrUnitAId,
          defaultSellingPrice: "2000.00",
          reorderLevel: "50.0",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    // Opening stock: 30 MTR @ 1200 MMK
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: dashProductId,
        reasonCode: "OPENING",
        quantityDelta: "30.0",
        unitCost: "1200.0000",
      })
      .expect(201);

    // Supplier + Received PO (10 MTR @ 1200 = 12000 MMK Outstanding AP) + 1 Draft PO (pendingPurchaseCount = 1)
    const supplierId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `SUP-DASH-${runSuffix}`.slice(0, 24),
          name: "ရန်ကုန် လျှပ်စစ်ဒိုင်",
          nameSecondary: "Yangon Electrical Supply",
        })
        .expect(201)
    ).body.id as string;

    const receivedPoId = (
      await request(app.getHttpServer())
        .post("/api/v1/purchases")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          supplierId,
          items: [
            {
              productId: dashProductId,
              unitId: mtrUnitAId,
              orderedQuantity: "10.0",
              unitCost: "1200.00",
            },
          ],
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${receivedPoId}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId,
        items: [
          {
            productId: dashProductId,
            unitId: mtrUnitAId,
            orderedQuantity: "5.0",
            unitCost: "1200.00",
          },
        ],
      })
      .expect(201);

    // Finalized POS checkout: 5 MTR @ 2000 = 10,000 MMK; Cash tender = 6,000 MMK -> Open AR = 4,000 MMK
    const checkoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        items: [{ productId: dashProductId, unitId: mtrUnitAId, quantity: "5.0" }],
        payments: [{ paymentMethod: "CASH", amount: "6000" }],
      })
      .expect(201);
    const finalizedInvoiceId = checkoutRes.body.invoice.id as string;

    // Posted Expense: 1,500 MMK
    const expCatId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "ဆိုင်မီတာခ",
          nameSecondary: "Electricity Bill",
          isActive: true,
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expCatId,
        paymentMethod: "CASH",
        amount: "1500",
        incurredAt: new Date(`${todayUtc}T12:00:00+06:30`).toISOString(),
        description: "Daily meter bill",
      })
      .expect(201);

    // Query Executive Dashboard for Tenant A
    const dashRes = await request(app.getHttpServer())
      .get(`/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    expect(dashRes.body.currency).toBe("MMK");
    expect(dashRes.body.currencyScale).toBe(0);
    // Remaining stock: 30 + 10 - 5 = 35 MTR (<= reorderLevel 50 -> low stock!), WAC = 1200 -> 35 * 1200 = 42000.0000
    // Gross profit: 10000 - (5 * 1200) = 4000.0000 -> 40.00%
    expect(dashRes.body.kpis).toMatchObject({
      netSales: "10000.00",
      invoiceCount: 1,
      collectedPayments: "6000.00",
      outstandingAr: "4000.00",
      outstandingAp: "12000.00",
      operatingExpenses: "1500.00",
      estimatedGrossProfit: "4000.00",
      grossMarginPercent: "40.00",
      inventoryWacValue: "42000.00",
      lowStockCount: 1,
      pendingPurchaseCount: 1,
    });

    expect(dashRes.body.dailyTrend).toEqual([
      {
        date: todayUtc,
        netSales: "10000.00",
        collectedPayments: "6000.00",
        expenses: "1500.00",
      },
    ]);

    expect(dashRes.body.paymentMix).toEqual([
      {
        method: "CASH",
        amount: "6000.00",
        count: 1,
      },
    ]);

    expect(dashRes.body.topProducts).toEqual([
      expect.objectContaining({
        productId: dashProductId,
        name: "ကြေးကြိုး ၄ မီလီ",
        nameSecondary: "4mm Copper Wire",
        quantitySold: "5.0000",
        netRevenue: "10000.00",
      }),
    ]);

    expect(dashRes.body.lowStockItems).toEqual([
      expect.objectContaining({
        productId: dashProductId,
        branchId: branchA1Id,
        name: "ကြေးကြိုး ၄ မီလီ",
        nameSecondary: "4mm Copper Wire",
        quantityOnHand: "35.0000",
        reorderLevel: "50.0000",
      }),
    ]);

    expect(dashRes.body.recentInvoices).toEqual([
      expect.objectContaining({
        id: finalizedInvoiceId,
        customerName: "ဦးမောင်မောင်",
        customerNameSecondary: "U Maung Maung",
        grandTotal: "10000.00",
        outstandingAmount: "4000.00",
        status: "FINALIZED",
      }),
    ]);

    // Reject staff lacking reports.read (403) and CUSTOMER tokens (403)
    await request(app.getHttpServer())
      .get(`/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);

    // Tenant B sees zero Tenant A metrics
    const dashB = await request(app.getHttpServer())
      .get(`/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(dashB.body.kpis.netSales).toBe("0.00");
    expect(dashB.body.topProducts).toEqual([]);
    expect(dashB.body.recentInvoices).toEqual([]);

    // Branch-scoped viewer restricted to Branch 2 is denied Branch 1 (403) and sees only Branch 2 (0.00)
    await request(app.getHttpServer())
      .get(
        `/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}&branchId=${branchA1Id}`,
      )
      .set("Authorization", `Bearer ${branch2AuditorToken}`)
      .expect(403);

    const dashBranch2 = await request(app.getHttpServer())
      .get(`/api/v1/reports/dashboard?fromDate=${todayUtc}&toDate=${todayUtc}`)
      .set("Authorization", `Bearer ${branch2AuditorToken}`)
      .expect(200);
    expect(dashBranch2.body.kpis.netSales).toBe("0.00");
    expect(dashBranch2.body.recentInvoices).toEqual([]);
  });

  it("6. Matches Burmese Unicode variants (၀/ဝ & နှင့်/နှင့်) + nameSecondary across Products, Inventory & Customers, snapshots bilingual InvoiceItems, and imports CSV name_secondary", async () => {
    // Name stored with \u1040 (Myanmar digit zero in ဓူ၀ံကြယ်) and \u1037\u103a (dot below + asat in နှင့်)
    const burmesePrimaryProduct = "ဓူ\u1040ံကြယ် ကြေးကြိုး ၂.၅ မီလီ (ဝါယာနှင\u1037\u103aကေဘယ်)";
    const englishSecondaryProduct = "Duwun Star 2.5mm Copper Cable";
    const bilingualSku = `DW-BI-${runSuffix}`.slice(0, 32);

    const createdProd = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: bilingualSku,
        name: burmesePrimaryProduct,
        nameSecondary: englishSecondaryProduct,
        baseUnitId: pcsUnitAId,
        defaultSellingPrice: "12000",
        taxRate: "0.00",
      })
      .expect(201);
    const bilingualProductId = createdProd.body.id as string;
    expect(createdProd.body.nameSecondary).toBe(englishSecondaryProduct);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: bilingualProductId,
        reasonCode: "OPENING",
        quantityDelta: "20",
        unitCost: "9000",
      })
      .expect(201);

    const burmesePrimaryCustomer = "ဓူ\u1040ံကြယ် လျှပ်စစ်နှင\u1037\u103a အီလက်ထရောနစ် ကန်ထရိုက်";
    const englishSecondaryCustomer = "Duwun Star Electrical Contractor";
    const bilingualCustCode = `CUST-BI-${runSuffix}`.slice(0, 30);

    const createdCust = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: bilingualCustCode,
        name: burmesePrimaryCustomer,
        nameSecondary: englishSecondaryCustomer,
        creditLimit: "2000000",
      })
      .expect(201);
    const bilingualCustomerId = createdCust.body.id as string;
    expect(createdCust.body.nameSecondary).toBe(englishSecondaryCustomer);

    // Search Products across:
    //  1) \u101d Wa ("ဓူဝံကြယ်") matching stored \u1040 Zero ("ဓူ၀ံကြယ်")
    //  2) \u103a\u1037 ("နှင့်") matching stored \u1037\u103a ("နှင့်")
    //  3) English nameSecondary ("Duwun Star 2.5mm")
    for (const term of ["ဓူ\u101dံကြယ်", "ဝါယာနှင\u103a\u1037ကေဘယ်", "Duwun Star 2.5mm"]) {
      const prodSearch = await request(app.getHttpServer())
        .get(`/api/v1/products?search=${encodeURIComponent(term)}`)
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200);
      expect(
        (prodSearch.body.data as Array<{ id: string }>).some((p) => p.id === bilingualProductId),
      ).toBe(true);

      const invSearch = await request(app.getHttpServer())
        .get(`/api/v1/inventory?search=${encodeURIComponent(term)}`)
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200);
      expect(
        (invSearch.body.data as Array<{ productId: string }>).some(
          (b) => b.productId === bilingualProductId,
        ),
      ).toBe(true);
    }

    // Search Customers across \u101d Wa, \u103a\u1037 diacritic order, and English nameSecondary
    for (const term of ["ဓူ\u101dံကြယ်", "လျှပ်စစ်နှင\u103a\u1037", "Electrical Contractor"]) {
      const custSearch = await request(app.getHttpServer())
        .get(`/api/v1/customers?search=${encodeURIComponent(term)}`)
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200);
      expect(
        (custSearch.body.data as Array<{ id: string }>).some((c) => c.id === bilingualCustomerId),
      ).toBe(true);
    }

    // Complete POS checkout and verify finalized InvoiceItem.descriptionSnapshot contains both Burmese name & English nameSecondary
    const saleRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: bilingualCustomerId,
        items: [{ productId: bilingualProductId, quantity: "2" }],
        payments: [{ paymentMethod: "CASH", amount: "24000" }],
      })
      .expect(201);

    const invoiceDetail = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${saleRes.body.invoice.id as string}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    const lineSnapshot = (invoiceDetail.body.items as Array<{ descriptionSnapshot: string }>)[0]
      ?.descriptionSnapshot;
    expect(lineSnapshot).toContain(burmesePrimaryProduct.normalize("NFC"));
    expect(lineSnapshot).toContain(englishSecondaryProduct);
    expect(lineSnapshot).toBe(
      `${burmesePrimaryProduct.normalize("NFC")} / ${englishSecondaryProduct}`,
    );

    // Preview & commit CSV PRODUCTS import containing name_secondary column
    const csvProdSku = `CSV-PRD-${runSuffix}`.slice(0, 28);
    const productsCsv = [
      "sku,name,name_secondary,base_unit_code,default_selling_price",
      `${csvProdSku},မီးပလပ်ခုံ 3-Gang,3-Gang Power Socket,PCS,8500`,
    ].join("\n");

    const prodPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "PRODUCTS")
      .attach("file", Buffer.from(productsCsv, "utf8"), {
        filename: "bilingual-products.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(prodPreview.body.validRows).toBe(1);
    expect(prodPreview.body.errorSummary).toEqual([]);

    const prodCommit = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ batchId: prodPreview.body.id })
      .expect(200);
    expect(prodCommit.body.appliedCount).toBe(1);

    const importedProdSearch = await request(app.getHttpServer())
      .get(`/api/v1/products?search=${encodeURIComponent("3-Gang Power Socket")}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(importedProdSearch.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          sku: csvProdSku,
          name: "မီးပလပ်ခုံ 3-Gang",
          nameSecondary: "3-Gang Power Socket",
        }),
      ]),
    );

    // Preview & commit CSV CUSTOMERS import containing name_secondary column
    const csvCustCode = `CSV_CST_${runSuffix.replace(/-/g, "_")}`.slice(0, 28);
    const customersCsv = [
      "code,name,name_secondary,phone,credit_limit",
      `${csvCustCode},ရွှေမြန်မာ လျှပ်စစ်,Shwe Myanmar Electrical,09887766554,750000`,
    ].join("\n");

    const custPreview = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "CUSTOMERS")
      .attach("file", Buffer.from(customersCsv, "utf8"), {
        filename: "bilingual-customers.csv",
        contentType: "text/csv",
      })
      .expect(201);
    expect(custPreview.body.validRows).toBe(1);
    expect(custPreview.body.errorSummary).toEqual([]);

    const custCommit = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ batchId: custPreview.body.id })
      .expect(200);
    expect(custCommit.body.appliedCount).toBe(1);

    const importedCustSearch = await request(app.getHttpServer())
      .get(`/api/v1/customers?search=${encodeURIComponent("Shwe Myanmar Electrical")}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(importedCustSearch.body.data).toEqual(
      expect.arrayContaining([
        expect.objectContaining({
          code: csvCustCode,
          name: "ရွှေမြန်မာ လျှပ်စစ်",
          nameSecondary: "Shwe Myanmar Electrical",
        }),
      ]),
    );
  });
});
