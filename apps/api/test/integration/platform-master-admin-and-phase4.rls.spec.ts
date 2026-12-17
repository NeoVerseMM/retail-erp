import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { generateTotpCode } from "../../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "../test-env.js";

const { platformDatabaseUrl: PLATFORM_RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "platform-master-admin-and-phase4.rls",
);

const SEED_ADMIN_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 4 & Master Admin Control Plane — Fleet Overview, Live Tenant Usage Telemetry, Plan Editing, & Explicit DB Shard Provisioning (Live RLS)", () => {
  let app: INestApplication;
  let platformPool: Pool;

  const runSuffix = `p4-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;
  let platformToken = "";
  let createdPlanId = "";
  let createdPlanCode = "";
  let shopATenantId = "";
  let shopAOwnerToken = "";
  let shopBTenantId = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    platformPool = new Pool({ connectionString: PLATFORM_RUNTIME_DB_URL });

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
    );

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
  }, 60_000);

  afterAll(async () => {
    await platformPool?.end();
    await app?.close();
  });

  it("creates & edits a SaaS plan, provisions two isolated shops with explicit dbKey, and enforces PLATFORM audience isolation", async () => {
    createdPlanCode = `master-growth-${runSuffix}`;
    const createPlanRes = await request(app.getHttpServer())
      .post("/api/v1/platform/plans")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        code: createdPlanCode,
        name: `Master Growth ${runSuffix}`,
        monthlyPrice: "55000.00",
        maxBranches: 4,
        maxUsers: 12,
      })
      .expect(201);
    createdPlanId = createPlanRes.body.id as string;

    const patchPlanRes = await request(app.getHttpServer())
      .patch(`/api/v1/platform/plans/${createdPlanId}`)
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        name: `Master Growth Pro ${runSuffix}`,
        monthlyPrice: "65000.00",
        maxBranches: 6,
        maxUsers: 20,
        isActive: true,
      })
      .expect(200);
    expect(patchPlanRes.body.monthlyPrice).toBe("65000.00");
    expect(patchPlanRes.body.maxBranches).toBe(6);
    expect(patchPlanRes.body.maxUsers).toBe(20);

    // Unconfigured dbKey must fail closed (503) before mutating Platform DB
    await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `unconfigured-${runSuffix}`,
        name: `Unconfigured Shard Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: createdPlanCode,
        dbKey: "pool_missing_99",
        mainBranchName: "Main Shop",
        ownerEmail: `owner-missing-${runSuffix}@example.local`,
        ownerFullName: "Missing Shard Owner",
        ownerPassword: "StrongOwner#2026!",
      })
      .expect(503);

    // Provision Shop A on explicit configured dbKey "duwunstar"
    const shopARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `master-a-${runSuffix}`,
        name: `Master Shop A ${runSuffix}`,
        defaultCurrency: "MMK",
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: createdPlanCode,
        dbKey: "duwunstar",
        mainBranchName: "Yangon Main",
        ownerEmail: `owner-a-${runSuffix}@example.local`,
        ownerFullName: "Shop A Owner",
        ownerPhone: "09250009001",
        ownerPassword: "ShopAOwner#2026!",
      })
      .expect(201);
    shopATenantId = shopARes.body.id as string;
    expect(shopARes.body.currencyScale).toBe(0);
    expect(shopARes.body.database).toMatchObject({ dbKey: "duwunstar", status: "ACTIVE" });
    expect(shopARes.body.owner).toMatchObject({
      email: `owner-a-${runSuffix}@example.local`,
      fullName: "Shop A Owner",
    });
    expect(shopARes.body.activeUsersCount).toBe(1);
    expect(shopARes.body.activeSubscription.maxUsers).toBe(20);

    // Provision Shop B as an isolated sibling tenant
    const shopBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `master-b-${runSuffix}`,
        name: `Master Shop B ${runSuffix}`,
        defaultCurrency: "MMK",
        timezone: "Asia/Yangon",
        status: "TRIAL",
        planCode: createdPlanCode,
        dbKey: "duwunstar",
        mainBranchName: "Mandalay Main",
        ownerEmail: `owner-b-${runSuffix}@example.local`,
        ownerFullName: "Shop B Owner",
        ownerPassword: "ShopBOwner#2026!",
      })
      .expect(201);
    shopBTenantId = shopBRes.body.id as string;

    // Log in as Shop A owner and confirm STAFF JWT is strictly forbidden from Master Admin endpoints
    const ownerALogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: shopARes.body.domainCode as string,
        email: `owner-a-${runSuffix}@example.local`,
        password: "ShopAOwner#2026!",
        surface: "staff",
      })
      .expect(200);
    shopAOwnerToken = ownerALogin.body.accessToken as string;

    await request(app.getHttpServer())
      .get("/api/v1/platform/overview")
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${shopATenantId}/usage`)
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .expect(403);
  });

  it("returns accurate fleet overview metrics and strictly RLS-isolated per-shop usage telemetry", async () => {
    // Seed 2 customers in Shop A (Shop B has only its default WALK-IN customer)
    await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .send({ code: "MA-C1", name: "Customer One" })
      .expect(201);
    await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${shopAOwnerToken}`)
      .send({ code: "MA-C2", name: "Customer Two" })
      .expect(201);

    const overviewRes = await request(app.getHttpServer())
      .get("/api/v1/platform/overview")
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(overviewRes.body.totals.totalTenants).toBeGreaterThanOrEqual(2);
    expect(
      overviewRes.body.configuredDbKeys.some((k: { dbKey: string }) => k.dbKey === "duwunstar"),
    ).toBe(true);
    expect(overviewRes.body.shards.some((s: { dbKey: string }) => s.dbKey === "duwunstar")).toBe(
      true,
    );
    const createdPlanBreakdown = (
      overviewRes.body.planBreakdown as Array<{ planId: string; activeSubscribers: number }>
    ).find((p) => p.planId === createdPlanId);
    expect(createdPlanBreakdown?.activeSubscribers).toBe(2);

    const usageARes = await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${shopATenantId}/usage`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(usageARes.body.businessDbReachable).toBe(true);
    expect(usageARes.body.activeBranchesCount).toBe(1);
    expect(usageARes.body.activeUsersCount).toBe(1);
    expect(usageARes.body.planMaxUsers).toBe(20);
    expect(usageARes.body.planMaxBranches).toBe(6);
    // 1 default WALK-IN + 2 created customers = 3
    expect(usageARes.body.activeCustomersCount).toBe(3);

    const usageBRes = await request(app.getHttpServer())
      .get(`/api/v1/platform/tenants/${shopBTenantId}/usage`)
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(usageBRes.body.businessDbReachable).toBe(true);
    // Shop B must see ONLY its own WALK-IN customer (1), proving strict RLS isolation on usage telemetry
    expect(usageBRes.body.activeCustomersCount).toBe(1);
  });
});
