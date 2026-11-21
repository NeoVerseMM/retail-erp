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

const RUNTIME_DB_URL = process.env["DATABASE_URL"];
if (!RUNTIME_DB_URL) {
  throw new Error("DATABASE_URL (retail_erp_app) must be set to run M7 RLS integration tests.");
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Milestone 7 — Server Preferences, Dual Portal RLS, Workspaces, Immutable Demo Reset, Dashboard & Bilingual Search", () => {
  let app: INestApplication;
  let pgPool: Pool;

  const runSuffix = `m7-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  let platformToken = "";

  // Isolated LIVE tenants for Dashboard, Bilingual, Staff & Portal Preferences
  let tenantAId = "";
  let tenantASlug = "";
  let tenantBId = "";
  let tenantBSlug = "";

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

  // Multi-shop user belonging to two unrelated tenants (PRE_TENANT_STAFF)
  let multiShopEmail = "";
  let preTenantStaffToken = "";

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

  // Dedicated Org-Group Workspaces (LIVE + DEMO) for Immutable Demo Rotation tests
  let orgGroupSlug = "";
  let demoOrgLiveTenantId = "";
  let demoOrgLiveSlug = "";
  let demoWorkspaceTenantId = "";
  let demoWorkspaceSlug = "";
  let demoOwnerEmail = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });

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

    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ email: ownerAEmail, password: "TenantPassword#2026!", surface: "staff" })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;
    ownerAUserId = loginA.body.user.id as string;

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ email: ownerBEmail, password: "TenantPassword#2026!", surface: "staff" })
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
        .send({ email: cashierAEmail, password: "StaffPassword#2026!", surface: "staff" })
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
        .send({ email: branch2AuditorEmail, password: "StaffPassword#2026!", surface: "staff" })
        .expect(200)
    ).body.accessToken as string;

    // Create Multi-Shop User in Tenant A, then invite & accept into unrelated Tenant B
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

    // Link multiShopEmail into Tenant B via platform membership + role assignment so they belong to two unrelated tenants
    const multiShopLoginSingle = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ email: multiShopEmail, password: "StaffPassword#2026!", surface: "staff" })
      .expect(200);
    const multiShopUserId = multiShopLoginSingle.body.user.id as string;

    const client = await pgPool.connect();
    try {
      const membershipBId = uuidv7();
      await client.query(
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
      .send({ email: multiShopEmail, password: "StaffPassword#2026!", surface: "staff" })
      .expect(200);
    expect(multiLogin.body.requiresTenantSelection).toBe(true);
    expect(multiLogin.body.actorType).toBe("PRE_TENANT_STAFF");
    preTenantStaffToken = multiLogin.body.accessToken as string;

    // Units in Tenant A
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
      .send({ tenantSlug: tenantASlug, phone: custA1Phone, passcode: "246810" })
      .expect(200);
    custA1PortalToken = portalLoginA1.body.accessToken as string;
    custA1UserId = portalLoginA1.body.user.id as string;

    const portalLoginA2 = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({ tenantSlug: tenantASlug, phone: custA2Phone, passcode: "246810" })
      .expect(200);
    custA2PortalToken = portalLoginA2.body.accessToken as string;
    custA2UserId = portalLoginA2.body.user.id as string;

    const portalLoginB1 = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({ tenantSlug: tenantBSlug, phone: custB1Phone, passcode: "246810" })
      .expect(200);
    custB1PortalToken = portalLoginB1.body.accessToken as string;

    // Provision dedicated LIVE + DEMO workspaces under one organizationGroupSlug for immutable rotation testing
    orgGroupSlug = `m7-org-${runSuffix}`.slice(0, 40);
    demoOrgLiveSlug = `${orgGroupSlug}-live`.slice(0, 48);
    demoWorkspaceSlug = `${orgGroupSlug}-demo`.slice(0, 48);
    demoOwnerEmail = `m7-demo-owner-${runSuffix}@example.local`;

    demoOrgLiveTenantId = (
      await request(app.getHttpServer())
        .post("/api/v1/platform/tenants")
        .set("Authorization", `Bearer ${platformToken}`)
        .send({
          slug: demoOrgLiveSlug,
          name: `M7 Org Live ${runSuffix}`,
          defaultCurrency: "MMK",
          currencyScale: 0,
          timezone: "Asia/Yangon",
          status: "ACTIVE",
          planCode: "starter",
          mainBranchName: "Org Live Main",
          ownerEmail: demoOwnerEmail,
          ownerFullName: "Demo Org Owner",
          ownerPassword: "TenantPassword#2026!",
        })
        .expect(201)
    ).body.id as string;

    demoWorkspaceTenantId = (
      await request(app.getHttpServer())
        .post("/api/v1/platform/tenants")
        .set("Authorization", `Bearer ${platformToken}`)
        .send({
          slug: demoWorkspaceSlug,
          name: `M7 Org Demo ${runSuffix}`,
          defaultCurrency: "MMK",
          currencyScale: 0,
          timezone: "Asia/Yangon",
          status: "ACTIVE",
          planCode: "starter",
          mainBranchName: "Org Demo Main",
          ownerEmail: `m7-demo-coowner-${runSuffix}@example.local`,
          ownerFullName: "Demo Co-Owner",
          ownerPassword: "TenantPassword#2026!",
        })
        .expect(201)
    ).body.id as string;

    // Link demoOwnerEmail as an active Owner in demoWorkspaceTenantId as well
    const demoOwnerLiveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({ email: demoOwnerEmail, password: "TenantPassword#2026!", surface: "staff" })
      .expect(200);
    const demoOwnerUserId = demoOwnerLiveLogin.body.user.id as string;

    const demoClient = await pgPool.connect();
    try {
      const demoOwnerMembershipId = uuidv7();
      await demoClient.query(
        `INSERT INTO platform.tenant_memberships (id, tenant_id, user_id, is_owner, status, created_at, updated_at)
         VALUES ($1, $2, $3, true, 'ACTIVE', now(), now())`,
        [demoOwnerMembershipId, demoWorkspaceTenantId, demoOwnerUserId],
      );
      await demoClient.query("BEGIN");
      await demoClient.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
        [demoWorkspaceTenantId],
      );
      const ownerRoleRow = await demoClient.query<{ id: string }>(
        "SELECT id FROM business.roles WHERE name = 'Owner' LIMIT 1",
      );
      await demoClient.query(
        `INSERT INTO business.membership_role_assignments (id, tenant_id, membership_id, role_id, branch_id, created_at)
         VALUES ($1, $2, $3, $4, NULL, now())`,
        [uuidv7(), demoWorkspaceTenantId, demoOwnerMembershipId, ownerRoleRow.rows[0]!.id],
      );
      await demoClient.query("COMMIT");
    } finally {
      await demoClient.query("ROLLBACK").catch(() => undefined);
      demoClient.release();
    }

    await pgPool.query(
      `UPDATE platform.tenants
       SET organization_group_slug = $1,
           workspace_mode = 'LIVE',
           name_secondary = 'ဓူ၀ံကြယ် ပင်မလုပ်ငန်းခွင်'
       WHERE id = $2`,
      [orgGroupSlug, demoOrgLiveTenantId],
    );
    await pgPool.query(
      `UPDATE platform.tenants
       SET organization_group_slug = $1,
           workspace_mode = 'DEMO',
           name_secondary = 'ဓူ၀ံကြယ် နမူနာဒေတာ (Demo)'
       WHERE id = $2`,
      [orgGroupSlug, demoWorkspaceTenantId],
    );
  }, 60_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("1. Enforces Staff & PRE_TENANT_STAFF server preferences, /auth/me hydration, User A vs B isolation, DTO whitelist, CUSTOMER 403, and DB DELETE revocation", async () => {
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
      defaultWorkspaceMode: "LIVE",
      sidebarCollapsed: false,
    });

    // Update all 6 preference fields as STAFF (Owner A)
    const updatedPrefsA = await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        navigationLayout: "TILES",
        themeMode: "DARK",
        locale: "MY",
        tableDensity: "COMPACT",
        defaultWorkspaceMode: "DEMO",
        sidebarCollapsed: true,
      })
      .expect(200);
    expect(updatedPrefsA.body).toMatchObject({
      navigationLayout: "TILES",
      themeMode: "DARK",
      locale: "MY",
      tableDensity: "COMPACT",
      defaultWorkspaceMode: "DEMO",
      sidebarCollapsed: true,
    });

    // Verify persistence in platform.user_preferences and hydration in GET /api/v1/auth/me
    const dbRowA = await pgPool.query<{
      navigation_layout: string;
      theme_mode: string;
      locale: string;
      table_density: string;
      default_workspace_mode: string;
      sidebar_collapsed: boolean;
    }>(
      `SELECT navigation_layout::text, theme_mode::text, locale::text, table_density::text, default_workspace_mode::text, sidebar_collapsed
       FROM platform.user_preferences
       WHERE user_id = $1`,
      [ownerAUserId],
    );
    expect(dbRowA.rows[0]).toEqual({
      navigation_layout: "TILES",
      theme_mode: "DARK",
      locale: "MY",
      table_density: "COMPACT",
      default_workspace_mode: "DEMO",
      sidebar_collapsed: true,
    });

    const authMeA = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(authMeA.body.preferences).toMatchObject({
      navigationLayout: "TILES",
      themeMode: "DARK",
      locale: "MY",
      tableDensity: "COMPACT",
      defaultWorkspaceMode: "DEMO",
      sidebarCollapsed: true,
    });

    // Works for PRE_TENANT_STAFF tokens too
    const preTenantGet = await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${preTenantStaffToken}`)
      .expect(200);
    expect(preTenantGet.body.navigationLayout).toBe("DRAWER");

    const preTenantPatch = await request(app.getHttpServer())
      .patch("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${preTenantStaffToken}`)
      .send({
        navigationLayout: "TOP_MENU",
        themeMode: "DARK",
        locale: "MY",
      })
      .expect(200);
    expect(preTenantPatch.body).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
    });

    const preTenantMe = await request(app.getHttpServer())
      .get("/api/v1/auth/me")
      .set("Authorization", `Bearer ${preTenantStaffToken}`)
      .expect(200);
    expect(preTenantMe.body.actorType).toBe("PRE_TENANT_STAFF");
    expect(preTenantMe.body.preferences).toMatchObject({
      navigationLayout: "TOP_MENU",
      themeMode: "DARK",
      locale: "MY",
    });

    // User B (Owner B) remains completely isolated from User A and PRE_TENANT_STAFF
    const prefsB = await request(app.getHttpServer())
      .get("/api/v1/users/me/preferences")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(prefsB.body).toMatchObject({
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
      tableDensity: "COMFORTABLE",
      defaultWorkspaceMode: "LIVE",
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

    // Reject unknown fields (400) via forbidNonWhitelisted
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
      pgPool.query("DELETE FROM platform.user_preferences WHERE user_id = $1", [ownerAUserId]),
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

  it("3. Auto-resolves same-organization workspaces (duwun-star LIVE/UAT/DEMO) by defaultWorkspaceMode while isolating unrelated multi-shop memberships", async () => {
    // Seeded owner@duwun-star.local belongs to duwun-star (LIVE), duwun-star-uat (UAT), and duwun-star-demo (DEMO)
    const initialLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
      })
      .expect(200);

    const duwunOwnerToken = initialLogin.body.accessToken as string;

    try {
      // Ensure clean baseline defaultWorkspaceMode = LIVE
      await request(app.getHttpServer())
        .patch("/api/v1/users/me/preferences")
        .set("Authorization", `Bearer ${duwunOwnerToken}`)
        .send({
          navigationLayout: "DRAWER",
          themeMode: "LIGHT",
          locale: "EN",
          tableDensity: "COMFORTABLE",
          defaultWorkspaceMode: "LIVE",
          sidebarCollapsed: false,
        })
        .expect(200);

      // Login without tenantSlug -> lands directly on duwun-star (LIVE)
      const liveAutoLogin = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          email: "owner@duwun-star.local",
          password: ADMIN_SEED_PASSWORD,
          surface: "staff",
        })
        .expect(200);

      expect(liveAutoLogin.body.requiresTenantSelection).toBe(false);
      expect(liveAutoLogin.body.actorType).toBe("STAFF");
      expect(liveAutoLogin.body.tenant).toMatchObject({
        slug: "duwun-star",
        workspaceMode: "LIVE",
        organizationGroupSlug: "duwun-star",
      });

      const activeSlugs = (
        liveAutoLogin.body.memberships as Array<{
          tenantSlug: string;
          workspaceMode: string;
          organizationGroupSlug: string | null;
        }>
      ).map((m) => m.tenantSlug);
      expect(activeSlugs).toHaveLength(3);
      expect(activeSlugs).toEqual(
        expect.arrayContaining(["duwun-star", "duwun-star-uat", "duwun-star-demo"]),
      );

      // Update defaultWorkspaceMode -> DEMO, then login without tenantSlug -> lands directly on duwun-star-demo
      await request(app.getHttpServer())
        .patch("/api/v1/users/me/preferences")
        .set("Authorization", `Bearer ${liveAutoLogin.body.accessToken as string}`)
        .send({ defaultWorkspaceMode: "DEMO" })
        .expect(200);

      const demoAutoLogin = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          email: "owner@duwun-star.local",
          password: ADMIN_SEED_PASSWORD,
          surface: "staff",
        })
        .expect(200);
      expect(demoAutoLogin.body.requiresTenantSelection).toBe(false);
      expect(demoAutoLogin.body.actorType).toBe("STAFF");
      expect(demoAutoLogin.body.tenant).toMatchObject({
        slug: "duwun-star-demo",
        workspaceMode: "DEMO",
        organizationGroupSlug: "duwun-star",
      });

      // Update defaultWorkspaceMode -> UAT, then login without tenantSlug -> lands directly on duwun-star-uat
      await request(app.getHttpServer())
        .patch("/api/v1/users/me/preferences")
        .set("Authorization", `Bearer ${demoAutoLogin.body.accessToken as string}`)
        .send({ defaultWorkspaceMode: "UAT" })
        .expect(200);

      const uatAutoLogin = await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          email: "owner@duwun-star.local",
          password: ADMIN_SEED_PASSWORD,
          surface: "staff",
        })
        .expect(200);
      expect(uatAutoLogin.body.requiresTenantSelection).toBe(false);
      expect(uatAutoLogin.body.tenant).toMatchObject({
        slug: "duwun-star-uat",
        workspaceMode: "UAT",
        organizationGroupSlug: "duwun-star",
      });
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/users/me/preferences")
        .set("Authorization", `Bearer ${duwunOwnerToken}`)
        .send({
          navigationLayout: "DRAWER",
          themeMode: "LIGHT",
          locale: "EN",
          tableDensity: "COMFORTABLE",
          defaultWorkspaceMode: "LIVE",
          sidebarCollapsed: false,
        })
        .expect(200);
    }

    // Multi-shop user across two unrelated tenants (null organizationGroupSlug) -> requiresTenantSelection: true
    const unrelatedNullOrgLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(unrelatedNullOrgLogin.body.requiresTenantSelection).toBe(true);
    expect(unrelatedNullOrgLogin.body.actorType).toBe("PRE_TENANT_STAFF");
    expect(unrelatedNullOrgLogin.body.tenant).toBeNull();

    // Multi-shop user across two distinct organizationGroupSlugs -> still requiresTenantSelection: true
    await pgPool.query("UPDATE platform.tenants SET organization_group_slug = $1 WHERE id = $2", [
      `distinct-a-${runSuffix}`.slice(0, 48),
      tenantAId,
    ]);
    await pgPool.query("UPDATE platform.tenants SET organization_group_slug = $1 WHERE id = $2", [
      `distinct-b-${runSuffix}`.slice(0, 48),
      tenantBId,
    ]);

    const unrelatedDistinctOrgLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: multiShopEmail,
        password: "StaffPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(unrelatedDistinctOrgLogin.body.requiresTenantSelection).toBe(true);
    expect(unrelatedDistinctOrgLogin.body.actorType).toBe("PRE_TENANT_STAFF");
    expect(unrelatedDistinctOrgLogin.body.tenant).toBeNull();
  });

  it("4. Protects LIVE workspaces (403), enforces isOwner + confirmation phrase, rotates DEMO workspace immutably, revokes retired tokens, and preserves SQL DELETE blocks", async () => {
    // (a) Calling reset on LIVE workspaces (both duwun-star and tenantA) is rejected with 403 LIVE_WORKSPACE_RESET_FORBIDDEN
    const duwunLiveLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: "owner@duwun-star.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "staff",
        tenantSlug: "duwun-star",
      })
      .expect(200);

    const liveDuwunReset = await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${duwunLiveLogin.body.accessToken as string}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(403);
    expect(liveDuwunReset.body.code).toBe("LIVE_WORKSPACE_RESET_FORBIDDEN");

    const liveAlphaReset = await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(403);
    expect(liveAlphaReset.body.code).toBe("LIVE_WORKSPACE_RESET_FORBIDDEN");

    // Authenticate Demo Owner into dedicated test DEMO workspace (using mobile header to also capture raw refreshToken)
    const demoOwnerLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .set("x-client-platform", "mobile")
      .send({
        email: demoOwnerEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
        tenantSlug: demoWorkspaceSlug,
      })
      .expect(200);

    const preResetAccessToken = demoOwnerLogin.body.accessToken as string;
    const preResetRefreshToken = demoOwnerLogin.body.refreshToken as string;
    expect(preResetRefreshToken).toBeTruthy();
    expect(demoOwnerLogin.body.tenant.id).toBe(demoWorkspaceTenantId);
    expect(demoOwnerLogin.body.tenant.workspaceMode).toBe("DEMO");

    // (b) Non-owner staff (Cashier AND a non-owner Manager granted settings.write) are rejected with 403
    const demoRoles = (
      await request(app.getHttpServer())
        .get("/api/v1/roles")
        .set("Authorization", `Bearer ${preResetAccessToken}`)
        .expect(200)
    ).body as Array<{ id: string; name: string }>;
    const demoCashierRoleId = demoRoles.find((r) => r.name === "Cashier")!.id;

    const settingsAdminNonOwnerRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${preResetAccessToken}`)
        .send({
          name: "Sandbox Admin NonOwner",
          maxDiscountPercent: "10.00",
          permissionCodes: ["settings.read", "settings.write"],
        })
        .expect(201)
    ).body.id as string;

    const demoCashierEmail = `demo-cashier-${runSuffix}@example.local`;
    const demoNonOwnerMgrEmail = `demo-mgr-${runSuffix}@example.local`;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .send({
        email: demoCashierEmail,
        fullName: "Demo Cashier",
        password: "StaffPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: demoCashierRoleId, branchId: null }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .send({
        email: demoNonOwnerMgrEmail,
        fullName: "Demo Non-Owner Manager",
        password: "StaffPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: settingsAdminNonOwnerRoleId, branchId: null }],
      })
      .expect(201);

    const demoCashierToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          email: demoCashierEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
          tenantSlug: demoWorkspaceSlug,
        })
        .expect(200)
    ).body.accessToken as string;

    const demoNonOwnerMgrToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          email: demoNonOwnerMgrEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
          tenantSlug: demoWorkspaceSlug,
        })
        .expect(200)
    ).body.accessToken as string;

    await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${demoCashierToken}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(403);

    const nonOwnerResetRes = await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${demoNonOwnerMgrToken}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(403);
    expect(nonOwnerResetRes.body.code).toBe("OWNER_ROLE_REQUIRED");

    // (c) Wrong confirmationText on DEMO workspace -> 400 INVALID_CONFIRMATION_TEXT
    const badConfirmRes = await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "WRONG PHRASE" })
      .expect(400);
    expect(badConfirmRes.body.code).toBe("INVALID_CONFIRMATION_TEXT");

    // Seed pre-reset financial rows (invoice + payment + expense) & customer portal token on old DEMO workspace
    const oldDemoBranchId = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${preResetAccessToken}`)
        .expect(200)
    ).body.data[0].id as string;
    const oldDemoPcsId = (
      (
        await request(app.getHttpServer())
          .get("/api/v1/units")
          .set("Authorization", `Bearer ${preResetAccessToken}`)
          .expect(200)
      ).body as Array<{ id: string; code: string }>
    ).find((u) => u.code === "PCS")!.id;
    const oldDemoWalkInId = (
      (
        await request(app.getHttpServer())
          .get("/api/v1/customers")
          .set("Authorization", `Bearer ${preResetAccessToken}`)
          .expect(200)
      ).body.data as Array<{ id: string; isWalkIn: boolean }>
    ).find((c) => c.isWalkIn)!.id;

    const oldProdId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${preResetAccessToken}`)
        .send({
          sku: "OLD-DEMO-SKU",
          name: "Disposable Demo Item",
          baseUnitId: oldDemoPcsId,
          defaultSellingPrice: "3000",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: oldDemoBranchId,
        productId: oldProdId,
        reasonCode: "OPENING",
        quantityDelta: "10",
        unitCost: "1500",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: oldDemoBranchId,
        customerId: oldDemoWalkInId,
        items: [{ productId: oldProdId, quantity: "2" }],
        payments: [{ paymentMethod: "CASH", amount: "6000" }],
      })
      .expect(201);

    const oldExpCatId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${preResetAccessToken}`)
        .send({ name: "Old Demo Utilities", isActive: true })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: oldDemoBranchId,
        categoryId: oldExpCatId,
        amount: "2500",
        incurredAt: new Date().toISOString(),
        description: "Pre-reset demo expense",
      })
      .expect(201);

    // (d) Execute immutable DEMO workspace reset with FULL_DEMO_DATA
    const resetRes = await request(app.getHttpServer())
      .post("/api/v1/settings/demo-workspace/reset")
      .set("x-client-platform", "mobile")
      .set("Authorization", `Bearer ${preResetAccessToken}`)
      .send({ preset: "FULL_DEMO_DATA", confirmationText: "RESET DEMO" })
      .expect(200);

    const newDemoTenantId = resetRes.body.tenant.id as string;
    const rotatedAccessToken = resetRes.body.accessToken as string;

    expect(newDemoTenantId).not.toBe(demoWorkspaceTenantId);
    expect(resetRes.body.tenant.slug).toBe(demoWorkspaceSlug);
    expect(resetRes.body.tenant.workspaceMode).toBe("DEMO");
    expect(resetRes.body.tenant.organizationGroupSlug).toBe(orgGroupSlug);

    // Active memberships exclude retired isArchivedWorkspace tenant and include newDemoTenantId + companion LIVE tenant
    const returnedMemberTenantIds = (resetRes.body.memberships as Array<{ tenantId: string }>).map(
      (m) => m.tenantId,
    );
    expect(returnedMemberTenantIds).toContain(newDemoTenantId);
    expect(returnedMemberTenantIds).toContain(demoOrgLiveTenantId);
    expect(returnedMemberTenantIds).not.toContain(demoWorkspaceTenantId);

    // Verify re-login without tenantSlug also excludes retired workspace from memberships
    const postRotationOrgLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        email: demoOwnerEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(postRotationOrgLogin.body.requiresTenantSelection).toBe(false);
    expect(
      (postRotationOrgLogin.body.memberships as Array<{ tenantId: string }>).map((m) => m.tenantId),
    ).not.toContain(demoWorkspaceTenantId);

    // Verify Duwun Star Burmese products & showcase finalized invoices are seeded in newDemoTenantId
    const seededProductsRes = await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${rotatedAccessToken}`)
      .expect(200);
    const seededSkus = (seededProductsRes.body.data as Array<{ sku: string; name: string }>).map(
      (p) => p.sku,
    );
    expect(seededSkus).toContain("DW-CBL-25");
    expect(seededSkus).not.toContain("OLD-DEMO-SKU");

    const seededInvoicesRes = await request(app.getHttpServer())
      .get("/api/v1/invoices")
      .set("Authorization", `Bearer ${rotatedAccessToken}`)
      .expect(200);
    expect(
      (seededInvoicesRes.body.data as Array<{ status: string }>).length,
    ).toBeGreaterThanOrEqual(3);

    // Verify DEMO_WORKSPACE_RESET recorded in platform.platform_audit_logs
    const platformAuditRes = await request(app.getHttpServer())
      .get(`/api/v1/platform/audit-logs?targetTenantId=${newDemoTenantId}`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    const resetAudit = (
      platformAuditRes.body.data as Array<{
        action: string;
        targetTenantId: string;
        metadata: Record<string, unknown>;
      }>
    ).find((log) => log.action === "DEMO_WORKSPACE_RESET");
    expect(resetAudit).toBeDefined();
    expect(resetAudit?.metadata).toMatchObject({
      oldTenantId: demoWorkspaceTenantId,
      newTenantId: newDemoTenantId,
      slug: demoWorkspaceSlug,
      workspaceMode: "DEMO",
      preset: "FULL_DEMO_DATA",
    });

    // Verify pre-reset refresh token & pre-reset access token are rejected on retired workspace
    const staleRefreshRes = await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: preResetRefreshToken });
    expect([401, 403]).toContain(staleRefreshRes.status);

    const staleAccessRes = await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${preResetAccessToken}`);
    expect([401, 403]).toContain(staleAccessRes.status);

    // Prove negative SQL DELETE on invoices, payments, expenses, and audit_logs STILL fails (42501)
    const client = await pgPool.connect();
    try {
      for (const targetTid of [demoWorkspaceTenantId, newDemoTenantId]) {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'SYSTEM', true)",
          [targetTid],
        );
        await expect(client.query("DELETE FROM business.invoices")).rejects.toMatchObject({
          code: "42501",
        });
        await client.query("ROLLBACK");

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
    const todayUtc = new Date().toISOString().slice(0, 10);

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
          defaultSellingPrice: "2000.0000",
          reorderLevel: "50.0000",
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
        quantityDelta: "30.0000",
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
              orderedQuantity: "10.0000",
              unitCost: "1200.0000",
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
            orderedQuantity: "5.0000",
            unitCost: "1200.0000",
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
        items: [{ productId: dashProductId, unitId: mtrUnitAId, quantity: "5.0000" }],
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
        amount: "1500",
        incurredAt: `${todayUtc}T08:00:00.000Z`,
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
      netSales: "10000.0000",
      invoiceCount: 1,
      collectedPayments: "6000.0000",
      outstandingAr: "4000.0000",
      outstandingAp: "12000.0000",
      operatingExpenses: "1500.0000",
      estimatedGrossProfit: "4000.0000",
      grossMarginPercent: "40.00",
      inventoryWacValue: "42000.0000",
      lowStockCount: 1,
      pendingPurchaseCount: 1,
    });

    expect(dashRes.body.dailyTrend).toEqual([
      {
        date: todayUtc,
        netSales: "10000.0000",
        collectedPayments: "6000.0000",
        expenses: "1500.0000",
      },
    ]);

    expect(dashRes.body.paymentMix).toEqual([
      {
        method: "CASH",
        amount: "6000.0000",
        count: 1,
      },
    ]);

    expect(dashRes.body.topProducts).toEqual([
      expect.objectContaining({
        productId: dashProductId,
        name: "ကြေးကြိုး ၄ မီလီ",
        nameSecondary: "4mm Copper Wire",
        quantitySold: "5.0000",
        netRevenue: "10000.0000",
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
        grandTotal: "10000.0000",
        outstandingAmount: "4000.0000",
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
    expect(dashB.body.kpis.netSales).toBe("0.0000");
    expect(dashB.body.topProducts).toEqual([]);
    expect(dashB.body.recentInvoices).toEqual([]);

    // Branch-scoped viewer restricted to Branch 2 is denied Branch 1 (403) and sees only Branch 2 (0.0000)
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
    expect(dashBranch2.body.kpis.netSales).toBe("0.0000");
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
