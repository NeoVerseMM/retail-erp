import { randomUUID } from "node:crypto";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../../src/app.module.js";
import { configureApp } from "../../src/app.setup.js";
import { PlatformPrismaService } from "../../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "../test-env.js";

const { businessDatabaseUrl: RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "stage2-pos-offline-sync-rls",
);

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

function delay(ms: number): Promise<void> {
  return new Promise((resolve) => setTimeout(resolve, ms));
}

describe("Stage 2 — POS Delta Sync, Controlled Offline Oversell, Late Offline Sync, Financial Precision & Cross-Tenant RLS (Live PostgreSQL)", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `s2-${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;

  // Tenant A (Primary test shop)
  let tenantAId = "";
  let tenantADomainCode = "";
  let ownerAToken = "";
  let cashierAToken = "";
  let customerA1PortalToken = "";
  let branchAId = "";
  let openSessionAId = "";
  let openSessionOpenedAtIso = "";
  let openSessionOpenedAtMs = 0;
  let pcsUnitAId = "";
  let mtrUnitAId = "";
  let walkInCustomerAId = "";

  // Tenant A catalog & customers
  let productAUnchangedId = "";
  let productAUpdatedId = "";
  let productAArchivedId = "";
  let customerAUnchangedId = "";
  let customerAUpdatedId = "";
  let customerAArchivedId = "";

  // Tenant B (Adversarial cross-tenant isolation shop)
  let tenantBId = "";
  let ownerBToken = "";
  let branchBId = "";
  let pcsUnitBId = "";
  let productBId = "";
  let customerBId = "";

  // Shared cross-test state populated in sequential scenario tests
  let oversoldSaleId = "";
  let oversoldConflictId = "";

  beforeAll(async () => {
    const moduleRef = await Test.createTestingModule({
      imports: [AppModule],
    }).compile();

    app = moduleRef.createNestApplication();
    configureApp(app);
    await app.init();

    pgPool = new Pool({ connectionString: RUNTIME_DB_URL });

    // Confirm restricted runtime PostgreSQL role (retail_erp_app, NOBYPASSRLS, NOSUPERUSER)
    const roleCheck = await pgPool.query<{
      current_user: string;
      rolsuper: boolean;
      rolbypassrls: boolean;
    }>(`
      SELECT current_user, r.rolsuper, r.rolbypassrls
      FROM pg_roles r
      WHERE r.rolname = current_user
    `);
    expect(roleCheck.rows[0]?.current_user).toBe("retail_erp_app");
    expect(roleCheck.rows[0]?.rolsuper).toBe(false);
    expect(roleCheck.rows[0]?.rolbypassrls).toBe(false);

    // Reset superadmin TOTP replay counter before platform login
    await app.get(PlatformPrismaService).user.updateMany({
      where: { email: "superadmin@retail-erp.local" },
      data: { lastTotpCounter: null },
    });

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
    const platformToken = platformLogin.body.accessToken as string;

    const ownerAEmail = `s2-owner-a-${runSuffix}@example.local`;
    const cashierAEmail = `s2-cashier-a-${runSuffix}@example.local`;
    const ownerBEmail = `s2-owner-b-${runSuffix}@example.local`;

    // Provision isolated Tenant A
    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `s2-alpha-${runSuffix}`,
        name: `Alpha POS Sync Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    tenantADomainCode = createARes.body.domainCode as string;

    // Provision isolated Tenant B
    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `s2-beta-${runSuffix}`,
        name: `Beta POS Sync Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Main",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createBRes.body.id as string;
    const tenantBDomainCode = createBRes.body.domainCode as string;

    // Authenticate Tenant A & Tenant B owners
    const loginA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
      })
      .expect(200);
    ownerAToken = loginA.body.accessToken as string;

    const loginB = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: ownerBEmail,
        password: "TenantPassword#2026!",
      })
      .expect(200);
    ownerBToken = loginB.body.accessToken as string;

    // Create a Cashier in Tenant A (has sales.create / inventory.read, lacks inventory.adjust)
    const rolesARes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const cashierRoleA = (rolesARes.body as Array<{ id: string; name: string }>).find(
      (r) => r.name === "Cashier",
    );
    expect(cashierRoleA).toBeDefined();

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierAEmail,
        fullName: "Alpha Counter Cashier",
        password: "CashierPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: cashierRoleA!.id, branchId: null }],
      })
      .expect(201);

    const loginCashierA = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: cashierAEmail,
        password: "CashierPassword#2026!",
      })
      .expect(200);
    cashierAToken = loginCashierA.body.accessToken as string;

    // Fetch Tenant A branch, units, walk-in customer
    const branchesARes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchAId = branchesARes.body.data[0].id as string;

    const unitsARes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const unitsA = (Array.isArray(unitsARes.body) ? unitsARes.body : unitsARes.body.data) as Array<{
      id: string;
      code: string;
    }>;
    pcsUnitAId = unitsA.find((u) => u.code === "PCS")!.id;
    mtrUnitAId = unitsA.find((u) => u.code === "MTR")!.id;

    const customersARes = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInCustomerAId = (customersARes.body.data as Array<{ id: string; isWalkIn: boolean }>).find(
      (c) => c.isWalkIn,
    )!.id;

    // Fetch Tenant B branch & PCS unit
    const branchesBRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    branchBId = branchesBRes.body.data[0].id as string;

    const unitsBRes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    const unitsB = (Array.isArray(unitsBRes.body) ? unitsBRes.body : unitsBRes.body.data) as Array<{
      id: string;
      code: string;
    }>;
    pcsUnitBId = unitsB.find((u) => u.code === "PCS")!.id;

    // Seed Tenant A products: unchanged, updated/oversold (MTR decimal), and archived
    const prodUnchangedRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: `S2-UNCHANGED-${runSuffix}`,
        name: "Circuit Breaker 20A",
        baseUnitId: pcsUnitAId,
        defaultSellingPrice: "10000.00",
        reorderLevel: "2.0000",
      })
      .expect(201);
    productAUnchangedId = prodUnchangedRes.body.id as string;

    const prodUpdatedRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: `S2-WIRE-${runSuffix}`,
        name: "Copper Wire 2.5mm",
        baseUnitId: mtrUnitAId,
        defaultSellingPrice: "1800.00",
        reorderLevel: "10.0000",
      })
      .expect(201);
    productAUpdatedId = prodUpdatedRes.body.id as string;

    const prodArchivedRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: `S2-ARCHIVE-${runSuffix}`,
        name: "Discontinued Socket 13A",
        baseUnitId: pcsUnitAId,
        defaultSellingPrice: "4500.00",
        reorderLevel: "1.0000",
      })
      .expect(201);
    productAArchivedId = prodArchivedRes.body.id as string;

    // Seed initial opening stock for Tenant A BEFORE delta watermark
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-open-unchanged-${randomUUID()}`)
      .send({
        branchId: branchAId,
        productId: productAUnchangedId,
        reasonCode: "OPENING",
        quantityDelta: "10.0000",
        unitCost: "7000.0000",
        notes: "Initial shelf stock for unchanged breaker",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-open-wire-${randomUUID()}`)
      .send({
        branchId: branchAId,
        productId: productAUpdatedId,
        reasonCode: "OPENING",
        quantityDelta: "3.2500",
        unitCost: "1200.0000",
        notes: "Initial copper wire spool",
      })
      .expect(201);

    // Seed Tenant A customers (unchanged, updated/portal, archived)
    const custUnchangedRes = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Unchanged Contractor",
        phone: "09250011001",
      })
      .expect(201);
    customerAUnchangedId = custUnchangedRes.body.id as string;

    const custUpdatedPhone = `0925${String(Math.floor(1000000 + Math.random() * 8999999))}`;
    const custUpdatedRes = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Mingalar Electrical Works",
        phone: custUpdatedPhone,
        creditLimit: "200000.00",
      })
      .expect(201);
    customerAUpdatedId = custUpdatedRes.body.id as string;

    const custArchivedRes = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Closed Shop Customer",
        phone: "09250011003",
      })
      .expect(201);
    customerAArchivedId = custArchivedRes.body.id as string;

    // Provision Customer Portal account & obtain Customer Portal JWT for audience isolation tests
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customerAUpdatedId}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        phone: custUpdatedPhone,
        passcode: "592847",
      })
      .expect(201);

    const portalLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: custUpdatedPhone,
        passcode: "592847",
      })
      .expect(200);
    customerA1PortalToken = portalLoginRes.body.accessToken as string;

    // Seed Tenant B product, stock, and customer
    const prodBRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        sku: `S2-TENANTB-${runSuffix}`,
        name: "Tenant B Exclusive Breaker",
        baseUnitId: pcsUnitBId,
        defaultSellingPrice: "12000.00",
        reorderLevel: "3.0000",
      })
      .expect(201);
    productBId = prodBRes.body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", `s2-open-b-${randomUUID()}`)
      .send({
        branchId: branchBId,
        productId: productBId,
        reasonCode: "OPENING",
        quantityDelta: "20.0000",
        unitCost: "8000.0000",
        notes: "Tenant B initial stock",
      })
      .expect(201);

    const custBRes = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        name: "Tenant B Exclusive Customer",
        phone: "09260099001",
      })
      .expect(201);
    customerBId = custBRes.body.id as string;

    // Open today's cash drawer session for Tenant A so POS offline-sync can settle payments
    const drawersRes = await request(app.getHttpServer())
      .get(`/api/v1/cash/drawers?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const mainDrawerAId = drawersRes.body[0].id as string;

    const openSessionRes = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-open-drawer-${randomUUID()}`)
      .send({
        branchId: branchAId,
        cashDrawerId: mainDrawerAId,
        openingFloatAmount: "100000",
      })
      .expect(201);
    openSessionAId = openSessionRes.body.id as string;
    openSessionOpenedAtIso = openSessionRes.body.openedAt as string;
    openSessionOpenedAtMs = Date.parse(openSessionOpenedAtIso);
    expect(Number.isNaN(openSessionOpenedAtMs)).toBe(false);
  }, 60_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("1. Delta Sync (products, inventory, customers) returns meta.serverTime, changed rows + archived tombstones, rejects invalid updatedSince, and isolates Tenant B", async () => {
    // Wait briefly after initial seeding, then capture authoritative serverTime watermark
    await delay(80);
    const baselineProducts = await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const baselineInventory = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const baselineCustomers = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    for (const res of [baselineProducts, baselineInventory, baselineCustomers]) {
      expect(typeof res.body.meta?.serverTime).toBe("string");
      expect(Number.isNaN(Date.parse(res.body.meta.serverTime as string))).toBe(false);
    }

    const watermark = baselineProducts.body.meta.serverTime as string;
    await delay(80);

    // Mutate Tenant A: update one product (price -> 2000.00), archive another, adjust wire stock (+2.0000 -> 5.2500 MTR), update & archive customers
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productAUpdatedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Copper Wire 2.5mm (Updated)",
        defaultSellingPrice: "2000.00",
      })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productAArchivedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-adj-wire-${randomUUID()}`)
      .send({
        branchId: branchAId,
        productId: productAUpdatedId,
        reasonCode: "COUNT_CORRECTION",
        quantityDelta: "2.0000",
        unitCost: "1200.0000",
        notes: "Additional spool found during delta test",
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerAUpdatedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Mingalar Electrical Works (Updated)" })
      .expect(200);

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerAArchivedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(200);

    // Simultaneously mutate Tenant B across products, inventory, and customers
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${productBId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ name: "Tenant B Exclusive Breaker (Simultaneous Edit)" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", `s2-adj-b-${randomUUID()}`)
      .send({
        branchId: branchBId,
        productId: productBId,
        reasonCode: "COUNT_CORRECTION",
        quantityDelta: "5.0000",
        unitCost: "8000.0000",
        notes: "Simultaneous Tenant B stock change",
      })
      .expect(201);

    await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerBId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ name: "Tenant B Customer (Simultaneous Edit)" })
      .expect(200);

    // Query Tenant A products delta with updatedSince
    const deltaProducts = await request(app.getHttpServer())
      .get(`/api/v1/products?updatedSince=${encodeURIComponent(watermark)}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    expect(typeof deltaProducts.body.meta?.serverTime).toBe("string");
    const deltaProductRows = deltaProducts.body.data as Array<{
      id: string;
      tenantId: string;
      isActive: boolean;
      archivedAt: string | null;
      defaultSellingPrice: string;
    }>;
    const deltaProductIds = deltaProductRows.map((p) => p.id);
    expect(deltaProductIds).toContain(productAUpdatedId);
    expect(deltaProductIds).toContain(productAArchivedId);
    expect(deltaProductIds).not.toContain(productAUnchangedId);
    expect(deltaProductIds).not.toContain(productBId);
    expect(deltaProductRows.every((p) => p.tenantId === tenantAId)).toBe(true);

    const archivedTombstone = deltaProductRows.find((p) => p.id === productAArchivedId);
    expect(archivedTombstone?.isActive).toBe(false);
    expect(archivedTombstone?.archivedAt).not.toBeNull();

    // Non-delta products list still hides archived tombstones by default
    const normalProducts = await request(app.getHttpServer())
      .get("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const normalProductIds = (normalProducts.body.data as Array<{ id: string }>).map((p) => p.id);
    expect(normalProductIds).not.toContain(productAArchivedId);

    // Query Tenant A inventory delta with updatedSince
    const deltaInventory = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&updatedSince=${encodeURIComponent(watermark)}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    expect(typeof deltaInventory.body.meta?.serverTime).toBe("string");
    const deltaInvRows = deltaInventory.body.data as Array<{
      tenantId: string;
      productId: string;
      quantityOnHand: string;
    }>;
    expect(deltaInvRows.map((row) => row.productId)).toEqual([productAUpdatedId]);
    expect(deltaInvRows[0]?.quantityOnHand).toBe("5.2500");
    expect(deltaInvRows.every((row) => row.tenantId === tenantAId)).toBe(true);

    // Query Tenant A customers delta with updatedSince (includes updated + archived tombstone, excludes untouched & Tenant B)
    const deltaCustomers = await request(app.getHttpServer())
      .get(`/api/v1/customers?updatedSince=${encodeURIComponent(watermark)}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    expect(typeof deltaCustomers.body.meta?.serverTime).toBe("string");
    const deltaCustomerRows = deltaCustomers.body.data as Array<{
      id: string;
      tenantId: string;
      isActive: boolean;
      archivedAt: string | null;
    }>;
    const deltaCustomerIds = deltaCustomerRows.map((c) => c.id);
    expect(deltaCustomerIds).toContain(customerAUpdatedId);
    expect(deltaCustomerIds).toContain(customerAArchivedId);
    expect(deltaCustomerIds).not.toContain(customerAUnchangedId);
    expect(deltaCustomerIds).not.toContain(walkInCustomerAId);
    expect(deltaCustomerIds).not.toContain(customerBId);
    expect(deltaCustomerRows.every((c) => c.tenantId === tenantAId)).toBe(true);

    const archivedCustomerTombstone = deltaCustomerRows.find((c) => c.id === customerAArchivedId);
    expect(archivedCustomerTombstone?.isActive).toBe(false);
    expect(archivedCustomerTombstone?.archivedAt).not.toBeNull();

    // Invalid updatedSince returns 400 on all 3 delta endpoints
    await request(app.getHttpServer())
      .get("/api/v1/products?updatedSince=not-an-iso-timestamp")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .get("/api/v1/inventory?updatedSince=2027-02-30T99:00:00Z")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(400);

    await request(app.getHttpServer())
      .get("/api/v1/customers?updatedSince=invalid-date")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(400);
  }, 60_000);

  it("2. Live checkout strictly fails 422 INSUFFICIENT_STOCK while POST /api/v1/sales/offline-sync enforces per-item isolation, exact Decimal oversell conflicts, and idempotent replay", async () => {
    // Stock of productAUpdatedId (MTR, price 2000.00 MMK) is currently 5.2500 MTR.
    // 2A. Live POST /api/v1/sales/checkout exceeding 5.2500 MTR MUST fail 422 INSUFFICIENT_STOCK
    const liveOversellRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-live-oversell-${randomUUID()}`)
      .send({
        branchId: branchAId,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "6.0000" }],
        payments: [{ paymentMethod: "CASH", amount: "12000.00" }],
      })
      .expect(422);
    expect(liveOversellRes.body.code).toBe("INSUFFICIENT_STOCK");

    // 2B. Forged unknown tenantId field in body is strictly rejected (400 forbidNonWhitelisted)
    await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        tenantId: tenantBId,
        sales: [],
      })
      .expect(400);

    // 2C. Batch offline-sync with 3 in-shift sales (sent intentionally out of chronological order):
    //   All timestamps are strictly AFTER openSession.openedAt and <= Date.now() so isLateOfflineSync === false.
    //   - Sale 1 (openedAt + 5ms):  2.5000 MTR @ 2000 = 5000.00 CASH -> SYNCED (leaves 2.7500 MTR)
    //   - Sale 2 (openedAt + 15ms): 4.1250 MTR @ 2000 = 8250.00 CASH -> SYNCED_OVERSOLD (shortfall 1.3750, balance -1.3750)
    //   - Sale 3 (openedAt + 25ms): 1.0000 MTR @ 2000 = 2000.00 with partial tender 500.00 CASH -> REJECTED (OFFLINE_CREDIT_SALE_NOT_ALLOWED)
    const minRequiredNowMs = openSessionOpenedAtMs + 40;
    if (Date.now() < minRequiredNowMs) {
      await delay(minRequiredNowMs - Date.now() + 5);
    }
    const sale1Time = new Date(openSessionOpenedAtMs + 5).toISOString();
    const sale2Time = new Date(openSessionOpenedAtMs + 15).toISOString();
    const sale3Time = new Date(openSessionOpenedAtMs + 25).toISOString();

    const sale1Key = `s2-off-sync-1-${randomUUID()}`;
    const sale2Key = `s2-off-sync-2-${randomUUID()}`;
    const sale3Key = `s2-off-sync-3-${randomUUID()}`;

    const offlineBatchPayload = {
      sales: [
        // Sent second chronologically first to verify server-side chronological sorting
        {
          idempotencyKey: sale2Key,
          offlineReceiptNumber: `OFF-MAIN-${runSuffix}-0002`,
          offlineSoldAt: sale2Time,
          branchId: branchAId,
          customerId: walkInCustomerAId,
          items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "4.1250" }],
          payments: [{ paymentMethod: "CASH", amount: "8250.00" }],
        },
        {
          idempotencyKey: sale3Key,
          offlineReceiptNumber: `OFF-MAIN-${runSuffix}-0003`,
          offlineSoldAt: sale3Time,
          branchId: branchAId,
          customerId: customerAUpdatedId,
          items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "1.0000" }],
          payments: [{ paymentMethod: "CASH", amount: "500.00" }],
        },
        {
          idempotencyKey: sale1Key,
          offlineReceiptNumber: `OFF-MAIN-${runSuffix}-0001`,
          offlineSoldAt: sale1Time,
          branchId: branchAId,
          customerId: walkInCustomerAId,
          items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "2.5000" }],
          payments: [{ paymentMethod: "CASH", amount: "5000.00" }],
        },
      ],
    };

    const syncRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send(offlineBatchPayload)
      .expect(200);

    expect(syncRes.body.totalReceived).toBe(3);
    expect(syncRes.body.syncedCount).toBe(1);
    expect(syncRes.body.oversoldCount).toBe(1);
    expect(syncRes.body.alreadySyncedCount).toBe(0);
    expect(syncRes.body.rejectedCount).toBe(1);

    const outcomes = syncRes.body.results as Array<{
      status: string;
      idempotencyKey: string;
      offlineReceiptNumber: string;
      saleId?: string;
      invoiceId?: string;
      reconciliationStatus?: string;
      isLateOfflineSync?: boolean;
      oversoldItems: Array<{
        productId: string;
        requestedBaseQty: string;
        availableBeforeBaseQty: string;
        balanceAfterBaseQty: string;
        shortfallBaseQty: string;
      }>;
      errorCode?: string;
    }>;

    // Results must be processed in chronological offlineSoldAt ASC order (sale1 -> sale2 -> sale3)
    expect(outcomes.map((o) => o.idempotencyKey)).toEqual([sale1Key, sale2Key, sale3Key]);

    const outcome1 = outcomes[0]!;
    expect(outcome1.status).toBe("SYNCED");
    expect(outcome1.reconciliationStatus).toBe("NONE");
    expect(outcome1.isLateOfflineSync).toBe(false);
    expect(outcome1.oversoldItems).toEqual([]);
    expect(outcome1.saleId).toBeTruthy();
    expect(outcome1.invoiceId).toBeTruthy();

    const outcome2 = outcomes[1]!;
    expect(outcome2.status).toBe("SYNCED_OVERSOLD");
    expect(outcome2.reconciliationStatus).toBe("OVERSOLD_OFFLINE");
    expect(outcome2.isLateOfflineSync).toBe(false);
    expect(outcome2.saleId).toBeTruthy();
    expect(outcome2.invoiceId).toBeTruthy();
    expect(outcome2.oversoldItems).toEqual([
      {
        productId: productAUpdatedId,
        requestedBaseQty: "4.1250",
        availableBeforeBaseQty: "2.7500",
        balanceAfterBaseQty: "-1.3750",
        shortfallBaseQty: "1.3750",
      },
    ]);
    oversoldSaleId = outcome2.saleId!;

    const outcome3 = outcomes[2]!;
    expect(outcome3.status).toBe("REJECTED");
    expect(outcome3.errorCode).toBe("OFFLINE_CREDIT_SALE_NOT_ALLOWED");
    expect(outcome3.saleId).toBeUndefined();

    // Confirm resulting inventory balance is exact -1.3750 MTR
    const invAfterSync = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${productAUpdatedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterSync.body.data[0]?.quantityOnHand).toBe("-1.3750");

    // Confirm GET /api/v1/sales/offline-conflicts lists the exact Decimal shortfall conflict
    const conflictsRes = await request(app.getHttpServer())
      .get("/api/v1/sales/offline-conflicts")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(conflictsRes.body.data).toHaveLength(1);
    const conflict = conflictsRes.body.data[0] as {
      id: string;
      saleId: string;
      productId: string;
      status: string;
      conflictType: string;
      requestedBaseQty: string;
      availableBeforeBaseQty: string;
      balanceAfterBaseQty: string;
      shortfallBaseQty: string;
      offlineReceiptNumber: string;
    };
    expect(conflict.saleId).toBe(oversoldSaleId);
    expect(conflict.productId).toBe(productAUpdatedId);
    expect(conflict.status).toBe("OPEN");
    expect(conflict.conflictType).toBe("OVERSOLD_OFFLINE");
    expect(conflict.requestedBaseQty).toBe("4.1250");
    expect(conflict.availableBeforeBaseQty).toBe("2.7500");
    expect(conflict.balanceAfterBaseQty).toBe("-1.3750");
    expect(conflict.shortfallBaseQty).toBe("1.3750");
    expect(conflict.offlineReceiptNumber).toBe(`OFF-MAIN-${runSuffix}-0002`);
    oversoldConflictId = conflict.id;

    // Confirm exact PostgreSQL DECIMAL(28,10) row in business.offline_sync_conflicts via retail_erp_app
    const client = await pgPool.connect();
    let invoicesCountBeforeReplay = 0;
    let paymentsCountBeforeReplay = 0;
    let movementsCountBeforeReplay = 0;
    let conflictsCountBeforeReplay = 0;
    try {
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      const dbConflict = await client.query<{
        requested_base_qty: string;
        available_before_base_qty: string;
        balance_after_base_qty: string;
        shortfall_base_qty: string;
        status: string;
      }>(
        `
          SELECT
            requested_base_qty::text,
            available_before_base_qty::text,
            balance_after_base_qty::text,
            shortfall_base_qty::text,
            status::text
          FROM business.offline_sync_conflicts
          WHERE id = $1::uuid
        `,
        [oversoldConflictId],
      );
      expect(dbConflict.rows).toHaveLength(1);
      expect(dbConflict.rows[0]?.requested_base_qty).toBe("4.1250000000");
      expect(dbConflict.rows[0]?.available_before_base_qty).toBe("2.7500000000");
      expect(dbConflict.rows[0]?.balance_after_base_qty).toBe("-1.3750000000");
      expect(dbConflict.rows[0]?.shortfall_base_qty).toBe("1.3750000000");
      expect(dbConflict.rows[0]?.status).toBe("OPEN");

      const countsBefore = await client.query<{
        invoices: number;
        payments: number;
        movements: number;
        conflicts: number;
      }>(
        `
        SELECT
          (SELECT count(*)::int FROM business.invoices) AS invoices,
          (SELECT count(*)::int FROM business.payments) AS payments,
          (SELECT count(*)::int FROM business.inventory_movements WHERE product_id = $1::uuid) AS movements,
          (SELECT count(*)::int FROM business.offline_sync_conflicts) AS conflicts
      `,
        [productAUpdatedId],
      );
      invoicesCountBeforeReplay = countsBefore.rows[0]!.invoices;
      paymentsCountBeforeReplay = countsBefore.rows[0]!.payments;
      movementsCountBeforeReplay = countsBefore.rows[0]!.movements;
      conflictsCountBeforeReplay = countsBefore.rows[0]!.conflicts;
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    // 2D. Replay the EXACT same batch with the SAME idempotencyKeys -> ALREADY_SYNCED, ZERO duplicates, ZERO double stock deduction
    const replayRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send(offlineBatchPayload)
      .expect(200);

    expect(replayRes.body.totalReceived).toBe(3);
    expect(replayRes.body.syncedCount).toBe(0);
    expect(replayRes.body.oversoldCount).toBe(0);
    expect(replayRes.body.alreadySyncedCount).toBe(2);
    expect(replayRes.body.rejectedCount).toBe(1);

    const replayOutcomes = replayRes.body.results as typeof outcomes;
    expect(replayOutcomes[0]?.status).toBe("ALREADY_SYNCED");
    expect(replayOutcomes[0]?.saleId).toBe(outcome1.saleId);
    expect(replayOutcomes[0]?.invoiceId).toBe(outcome1.invoiceId);

    expect(replayOutcomes[1]?.status).toBe("ALREADY_SYNCED");
    expect(replayOutcomes[1]?.saleId).toBe(outcome2.saleId);
    expect(replayOutcomes[1]?.invoiceId).toBe(outcome2.invoiceId);
    expect(replayOutcomes[1]?.reconciliationStatus).toBe("OVERSOLD_OFFLINE");

    expect(replayOutcomes[2]?.status).toBe("REJECTED");
    expect(replayOutcomes[2]?.errorCode).toBe("OFFLINE_CREDIT_SALE_NOT_ALLOWED");

    // Verify ZERO duplicate invoices, ZERO duplicate payments, ZERO duplicate conflicts, ZERO double stock deduction
    const invAfterReplay = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${productAUpdatedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterReplay.body.data[0]?.quantityOnHand).toBe("-1.3750");

    const verifyClient = await pgPool.connect();
    try {
      await verifyClient.query("BEGIN");
      await verifyClient.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await verifyClient.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      const countsAfter = await verifyClient.query<{
        invoices: number;
        payments: number;
        movements: number;
        conflicts: number;
      }>(
        `
        SELECT
          (SELECT count(*)::int FROM business.invoices) AS invoices,
          (SELECT count(*)::int FROM business.payments) AS payments,
          (SELECT count(*)::int FROM business.inventory_movements WHERE product_id = $1::uuid) AS movements,
          (SELECT count(*)::int FROM business.offline_sync_conflicts) AS conflicts
      `,
        [productAUpdatedId],
      );
      expect(countsAfter.rows[0]?.invoices).toBe(invoicesCountBeforeReplay);
      expect(countsAfter.rows[0]?.payments).toBe(paymentsCountBeforeReplay);
      expect(countsAfter.rows[0]?.movements).toBe(movementsCountBeforeReplay);
      expect(countsAfter.rows[0]?.conflicts).toBe(conflictsCountBeforeReplay);
      await verifyClient.query("COMMIT");
    } finally {
      verifyClient.release();
    }

    // 2E. Reusing an existing idempotencyKey with a tampered payload fails closed with IDEMPOTENCY_CONFLICT
    const mismatchRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sales: [
          {
            idempotencyKey: sale1Key,
            offlineReceiptNumber: `OFF-MAIN-${runSuffix}-0001`,
            offlineSoldAt: sale1Time,
            branchId: branchAId,
            customerId: walkInCustomerAId,
            notes: "Tampered payload on reused idempotencyKey",
            items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "2.5000" }],
            payments: [{ paymentMethod: "CASH", amount: "5000.00" }],
          },
        ],
      })
      .expect(200);
    expect(mismatchRes.body.rejectedCount).toBe(1);
    expect(mismatchRes.body.results[0]?.status).toBe("REJECTED");
    expect(mismatchRes.body.results[0]?.errorCode).toBe("IDEMPOTENCY_CONFLICT");

    // 2F. Live checkout remains strictly blocked (422 INSUFFICIENT_STOCK) even after an offline sale pushed balance negative
    const liveAfterNegativeRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `s2-live-after-neg-${randomUUID()}`)
      .send({
        branchId: branchAId,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: productAUpdatedId, unitId: mtrUnitAId, quantity: "1.0000" }],
        payments: [{ paymentMethod: "CASH", amount: "2000.00" }],
      })
      .expect(422);
    expect(liveAfterNegativeRes.body.code).toBe("INSUFFICIENT_STOCK");
  }, 60_000);

  it("3. Late-synced offline sales (prior day AND same-day prior closed shift before openSession.openedAt) preserve offlineSoldAt, attach payment to today's open shift, and record LATE_OFFLINE_SYNC + sessionOpenedAt in audit_logs", async () => {
    // 3A. Strictly prior business date in Asia/Yangon (24 hours before now)
    const yesterdaySoldAt = new Date(Date.now() - 24 * 60 * 60 * 1000).toISOString();
    const lateReceiptNumber = `OFF-MAIN-${runSuffix}-LATE-01`;

    // 3B. Same-day prior closed shift (1 minute before the currently active shift opened)
    const sameDayPreShiftSoldAt = new Date(openSessionOpenedAtMs - 60_000).toISOString();
    const sameDayPreShiftReceipt = `OFF-MAIN-${runSuffix}-LATE-SHIFT-02`;

    const lateSyncRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sales: [
          {
            idempotencyKey: `s2-off-late-${randomUUID()}`,
            offlineReceiptNumber: lateReceiptNumber,
            offlineSoldAt: yesterdaySoldAt,
            branchId: branchAId,
            customerId: walkInCustomerAId,
            items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "2" }],
            payments: [{ paymentMethod: "CASH", amount: "20000.00" }],
          },
          {
            idempotencyKey: `s2-off-late-shift-${randomUUID()}`,
            offlineReceiptNumber: sameDayPreShiftReceipt,
            offlineSoldAt: sameDayPreShiftSoldAt,
            branchId: branchAId,
            customerId: walkInCustomerAId,
            items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "1" }],
            payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
          },
        ],
      })
      .expect(200);

    expect(lateSyncRes.body.syncedCount).toBe(2);
    expect(lateSyncRes.body.rejectedCount).toBe(0);
    const lateOutcome = lateSyncRes.body.results[0] as {
      status: string;
      saleId: string;
      invoiceId: string;
      isLateOfflineSync: boolean;
      reconciliationStatus: string;
    };
    const sameDayLateOutcome = lateSyncRes.body.results[1] as {
      status: string;
      saleId: string;
      invoiceId: string;
      isLateOfflineSync: boolean;
      reconciliationStatus: string;
    };
    expect(lateOutcome.status).toBe("SYNCED");
    expect(lateOutcome.isLateOfflineSync).toBe(true);
    expect(lateOutcome.reconciliationStatus).toBe("NONE");

    expect(sameDayLateOutcome.status).toBe("SYNCED");
    expect(sameDayLateOutcome.isLateOfflineSync).toBe(true);
    expect(sameDayLateOutcome.reconciliationStatus).toBe("NONE");

    // Sale.soldAt and Sale.offlineSoldAt match yesterdaySoldAt, with isLateOfflineSync = true
    const saleDetailRes = await request(app.getHttpServer())
      .get(`/api/v1/sales/${lateOutcome.saleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(saleDetailRes.body.soldAt).toBe(yesterdaySoldAt);
    expect(saleDetailRes.body.offlineSoldAt).toBe(yesterdaySoldAt);
    expect(saleDetailRes.body.offlineReceiptNumber).toBe(lateReceiptNumber);
    expect(saleDetailRes.body.isLateOfflineSync).toBe(true);

    // Same-day pre-shift Sale preserves offlineSoldAt and sets isLateOfflineSync = true
    const sameDaySaleRes = await request(app.getHttpServer())
      .get(`/api/v1/sales/${sameDayLateOutcome.saleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(sameDaySaleRes.body.soldAt).toBe(sameDayPreShiftSoldAt);
    expect(sameDaySaleRes.body.offlineSoldAt).toBe(sameDayPreShiftSoldAt);
    expect(sameDaySaleRes.body.offlineReceiptNumber).toBe(sameDayPreShiftReceipt);
    expect(sameDaySaleRes.body.isLateOfflineSync).toBe(true);

    // Invoice.issuedAt matches yesterdaySoldAt and invoice is fully settled
    const invoiceDetailRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${lateOutcome.invoiceId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invoiceDetailRes.body.issuedAt).toBe(yesterdaySoldAt);
    expect(invoiceDetailRes.body.status).toBe("FINALIZED");
    expect(invoiceDetailRes.body.grandTotal).toBe("20000.00");
    expect(invoiceDetailRes.body.paidTotal).toBe("20000.00");
    expect(invoiceDetailRes.body.outstandingAmount).toBe("0.00");
    expect(invoiceDetailRes.body.paymentAllocations).toHaveLength(1);
    const latePaymentId = invoiceDetailRes.body.paymentAllocations[0].paymentId as string;

    const sameDayInvoiceRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${sameDayLateOutcome.invoiceId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(sameDayInvoiceRes.body.issuedAt).toBe(sameDayPreShiftSoldAt);
    expect(sameDayInvoiceRes.body.status).toBe("FINALIZED");
    expect(sameDayInvoiceRes.body.paymentAllocations).toHaveLength(1);
    const sameDayPaymentId = sameDayInvoiceRes.body.paymentAllocations[0].paymentId as string;

    // Direct DB verification: BOTH late payments attach to TODAY's open cashier session
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      const payRows = await client.query<{
        id: string;
        cashier_session_id: string | null;
        amount: string;
      }>(
        `SELECT id::text, cashier_session_id::text, amount::text FROM business.payments WHERE id IN ($1::uuid, $2::uuid)`,
        [latePaymentId, sameDayPaymentId],
      );
      expect(payRows.rows).toHaveLength(2);
      const yestPay = payRows.rows.find((r) => r.id === latePaymentId);
      const sameDayPay = payRows.rows.find((r) => r.id === sameDayPaymentId);
      expect(yestPay?.cashier_session_id).toBe(openSessionAId);
      expect(yestPay?.amount).toBe("20000.00");
      expect(sameDayPay?.cashier_session_id).toBe(openSessionAId);
      expect(sameDayPay?.amount).toBe("10000.00");
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    // Audit log records OFFLINE_SALE_SYNCED with LATE_OFFLINE_SYNC tag & sessionOpenedAt for BOTH sales
    for (const saleId of [lateOutcome.saleId, sameDayLateOutcome.saleId]) {
      const auditRes = await request(app.getHttpServer())
        .get(`/api/v1/audit-logs?entityType=SALE&entityId=${saleId}&action=OFFLINE_SALE_SYNCED`)
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200);

      expect(auditRes.body.data.length).toBeGreaterThanOrEqual(1);
      const auditEntry = auditRes.body.data[0] as {
        action: string;
        newValues: {
          isLateOfflineSync?: boolean;
          auditTag?: string;
          tags?: string[];
          cashierSessionId?: string;
          sessionOpenedAt?: string | null;
        };
      };
      expect(auditEntry.action).toBe("OFFLINE_SALE_SYNCED");
      expect(auditEntry.newValues.isLateOfflineSync).toBe(true);
      expect(auditEntry.newValues.auditTag).toBe("LATE_OFFLINE_SYNC");
      expect(auditEntry.newValues.tags).toContain("LATE_OFFLINE_SYNC");
      expect(auditEntry.newValues.cashierSessionId).toBe(openSessionAId);
      expect(auditEntry.newValues.sessionOpenedAt).toBe(openSessionOpenedAtIso);
    }

    // Double-entry General Ledger Trial Balance remains strictly balanced after oversold + late offline syncs
    const tbRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/trial-balance")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(tbRes.body.isBalanced).toBe(true);
    expect(tbRes.body.totalEndingDebit).toBe(tbRes.body.totalEndingCredit);
  }, 60_000);

  it("4. Cross-endpoint live-checkout timeout fallback: replaying live checkout Idempotency-Key to /sales/offline-sync rejects tampered payload (IDEMPOTENCY_CONFLICT) and returns ALREADY_SYNCED on matching payload with zero duplicates", async () => {
    const crossEndpointKey = `s2-cross-endpoint-${randomUUID()}`;

    // 4A. Commit a live sale via POST /api/v1/sales/checkout with Idempotency-Key = K
    const liveCheckoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", crossEndpointKey)
      .send({
        branchId: branchAId,
        customerId: walkInCustomerAId,
        channel: "POS",
        items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
      })
      .expect(201);

    const liveSaleId = liveCheckoutRes.body.sale.id as string;
    const liveInvoiceId = liveCheckoutRes.body.invoice.id as string;
    expect(liveSaleId).toBeTruthy();
    expect(liveInvoiceId).toBeTruthy();

    // Record exact stock & DB table counts after live checkout
    const invBeforeFallback = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${productAUnchangedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const stockBeforeFallback = invBeforeFallback.body.data[0]?.quantityOnHand as string;
    expect(stockBeforeFallback).toBe("6.0000");

    const clientBefore = await pgPool.connect();
    let invoicesBefore = 0;
    let paymentsBefore = 0;
    let movementsBefore = 0;
    try {
      await clientBefore.query("BEGIN");
      await clientBefore.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await clientBefore.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      const counts = await clientBefore.query<{
        invoices: number;
        payments: number;
        movements: number;
      }>(
        `
        SELECT
          (SELECT count(*)::int FROM business.invoices) AS invoices,
          (SELECT count(*)::int FROM business.payments) AS payments,
          (SELECT count(*)::int FROM business.inventory_movements WHERE product_id = $1::uuid) AS movements
      `,
        [productAUnchangedId],
      );
      invoicesBefore = counts.rows[0]!.invoices;
      paymentsBefore = counts.rows[0]!.payments;
      movementsBefore = counts.rows[0]!.movements;
      await clientBefore.query("COMMIT");
    } finally {
      clientBefore.release();
    }

    const fallbackSoldAt = new Date(
      Math.max(openSessionOpenedAtMs + 30, Date.now() - 500),
    ).toISOString();

    // 4B. Replay K to POST /api/v1/sales/offline-sync with TAMPERED quantity/amount FIRST (before K is cached on offline-sync)
    //     -> must hit cross-endpoint existingSale verification and fail closed with REJECTED (IDEMPOTENCY_CONFLICT)
    const tamperedFallbackRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sales: [
          {
            idempotencyKey: crossEndpointKey,
            offlineReceiptNumber: `OFF-FALLBACK-${runSuffix}-TAMPERED`,
            offlineSoldAt: fallbackSoldAt,
            branchId: branchAId,
            customerId: walkInCustomerAId,
            items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "2" }],
            payments: [{ paymentMethod: "CASH", amount: "20000.00" }],
          },
        ],
      })
      .expect(200);

    expect(tamperedFallbackRes.body.syncedCount).toBe(0);
    expect(tamperedFallbackRes.body.alreadySyncedCount).toBe(0);
    expect(tamperedFallbackRes.body.rejectedCount).toBe(1);
    expect(tamperedFallbackRes.body.results[0]?.status).toBe("REJECTED");
    expect(tamperedFallbackRes.body.results[0]?.errorCode).toBe("IDEMPOTENCY_CONFLICT");

    // 4C. Replay K to POST /api/v1/sales/offline-sync with MATCHING payload (simulated live-checkout timeout fallback)
    //     -> must return ALREADY_SYNCED with identical saleId & invoiceId and ZERO duplicates
    const matchingFallbackRes = await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sales: [
          {
            idempotencyKey: crossEndpointKey,
            offlineReceiptNumber: `OFF-FALLBACK-${runSuffix}-MATCH`,
            offlineSoldAt: fallbackSoldAt,
            branchId: branchAId,
            customerId: walkInCustomerAId,
            items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "1" }],
            payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
          },
        ],
      })
      .expect(200);

    expect(matchingFallbackRes.body.syncedCount).toBe(0);
    expect(matchingFallbackRes.body.oversoldCount).toBe(0);
    expect(matchingFallbackRes.body.alreadySyncedCount).toBe(1);
    expect(matchingFallbackRes.body.rejectedCount).toBe(0);
    expect(matchingFallbackRes.body.results[0]?.status).toBe("ALREADY_SYNCED");
    expect(matchingFallbackRes.body.results[0]?.saleId).toBe(liveSaleId);
    expect(matchingFallbackRes.body.results[0]?.invoiceId).toBe(liveInvoiceId);

    // Confirm ZERO duplicate invoices, ZERO duplicate payments, ZERO double stock deduction
    const invAfterFallback = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${productAUnchangedId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterFallback.body.data[0]?.quantityOnHand).toBe(stockBeforeFallback);

    const clientAfter = await pgPool.connect();
    try {
      await clientAfter.query("BEGIN");
      await clientAfter.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await clientAfter.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      const countsAfter = await clientAfter.query<{
        invoices: number;
        payments: number;
        movements: number;
      }>(
        `
        SELECT
          (SELECT count(*)::int FROM business.invoices) AS invoices,
          (SELECT count(*)::int FROM business.payments) AS payments,
          (SELECT count(*)::int FROM business.inventory_movements WHERE product_id = $1::uuid) AS movements
      `,
        [productAUnchangedId],
      );
      expect(countsAfter.rows[0]?.invoices).toBe(invoicesBefore);
      expect(countsAfter.rows[0]?.payments).toBe(paymentsBefore);
      expect(countsAfter.rows[0]?.movements).toBe(movementsBefore);
      await clientAfter.query("COMMIT");
    } finally {
      clientAfter.release();
    }
  }, 60_000);

  it("5. Enforces cross-tenant RLS, audience/RBAC isolation, direct SQL least-privilege guards, and manager conflict resolution lifecycle", async () => {
    expect(oversoldConflictId).toBeTruthy();
    expect(oversoldSaleId).toBeTruthy();

    // 4A. Tenant B Staff sees ZERO Tenant A conflicts (even with forged X-Tenant-Id header)
    const tenantBList = await request(app.getHttpServer())
      .get("/api/v1/sales/offline-conflicts")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBList.body.data).toEqual([]);

    const tenantBHeaderSpoof = await request(app.getHttpServer())
      .get("/api/v1/sales/offline-conflicts")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("X-Tenant-Id", tenantAId)
      .expect(200);
    expect(tenantBHeaderSpoof.body.data).toEqual([]);

    // 4B. Tenant B Staff resolving Tenant A's conflict ID gets 404 (blocked by PostgreSQL RLS)
    await request(app.getHttpServer())
      .post(`/api/v1/sales/offline-conflicts/${oversoldConflictId}/resolve`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ resolutionNote: "Cross-tenant hijack attempt" })
      .expect(404);

    // 4C. Customer Portal JWT is strictly forbidden (403) on offline-sync & offline-conflicts endpoints
    await request(app.getHttpServer())
      .post("/api/v1/sales/offline-sync")
      .set("Authorization", `Bearer ${customerA1PortalToken}`)
      .send({
        sales: [
          {
            idempotencyKey: `s2-portal-forbidden-${randomUUID()}`,
            offlineReceiptNumber: "OFF-PORTAL-DENY",
            offlineSoldAt: new Date().toISOString(),
            branchId: branchAId,
            customerId: walkInCustomerAId,
            items: [{ productId: productAUnchangedId, unitId: pcsUnitAId, quantity: "1" }],
            payments: [{ paymentMethod: "CASH", amount: "10000.00" }],
          },
        ],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get("/api/v1/sales/offline-conflicts")
      .set("Authorization", `Bearer ${customerA1PortalToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post(`/api/v1/sales/offline-conflicts/${oversoldConflictId}/resolve`)
      .set("Authorization", `Bearer ${customerA1PortalToken}`)
      .send({ resolutionNote: "Portal resolution attempt" })
      .expect(403);

    // 4D. Tenant A Cashier (lacking inventory.adjust) is forbidden (403) from resolving conflicts
    await request(app.getHttpServer())
      .post(`/api/v1/sales/offline-conflicts/${oversoldConflictId}/resolve`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ resolutionNote: "Cashier attempting manager conflict resolution" })
      .expect(403);

    // 4E. Direct PostgreSQL RLS, pool reset, composite FK & least-privilege checks via retail_erp_app (NOBYPASSRLS)
    const client = await pgPool.connect();
    try {
      // Unset tenant context fails closed (0 rows)
      const unsetRes = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM business.offline_sync_conflicts`,
      );
      expect(unsetRes.rows[0]?.count).toBe("0");

      // Tenant B STAFF context sees 0 rows for Tenant A conflict
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantBId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      const tenantBRaw = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM business.offline_sync_conflicts WHERE id = $1::uuid`,
        [oversoldConflictId],
      );
      expect(tenantBRaw.rows[0]?.count).toBe("0");

      // Cross-tenant composite FK rejection: Tenant B inserting conflict referencing Tenant A's branch/sale/product
      await expect(
        client.query(
          `
            INSERT INTO business.offline_sync_conflicts (
              id, tenant_id, branch_id, sale_id, product_id, offline_receipt_number,
              conflict_type, status, requested_base_qty, available_before_base_qty,
              balance_after_base_qty, shortfall_base_qty, updated_at
            ) VALUES (
              $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5::uuid, 'OFF-CROSS-FK',
              'OVERSOLD_OFFLINE', 'OPEN', 1, 0, -1, 1, now()
            )
          `,
          [randomUUID(), tenantBId, branchAId, oversoldSaleId, productAUpdatedId],
        ),
      ).rejects.toThrow();
      await client.query("ROLLBACK");

      // Post-ROLLBACK pooled connection reuse still fails closed (0 rows)
      const afterRollbackRes = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM business.offline_sync_conflicts`,
      );
      expect(afterRollbackRes.rows[0]?.count).toBe("0");

      // CUSTOMER actor context inside Tenant A is blocked by staff_tenant_isolation RLS policy
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'CUSTOMER', true)`);
      const customerRaw = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM business.offline_sync_conflicts`,
      );
      expect(customerRaw.rows[0]?.count).toBe("0");
      await client.query("ROLLBACK");

      // Least-privilege runtime role cannot DELETE from business.offline_sync_conflicts (REVOKE DELETE)
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      await expect(
        client.query(`DELETE FROM business.offline_sync_conflicts WHERE id = $1::uuid`, [
          oversoldConflictId,
        ]),
      ).rejects.toThrow(/permission denied/i);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    // 4F. Tenant A Owner/Manager resolves the conflict -> conflict status RESOLVED & Sale.reconciliationStatus RESOLVED
    const resolutionNote = "Recounted copper wire spool and reconciled shelf variance.";
    const resolveRes = await request(app.getHttpServer())
      .post(`/api/v1/sales/offline-conflicts/${oversoldConflictId}/resolve`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ resolutionNote })
      .expect(200);

    expect(resolveRes.body.id).toBe(oversoldConflictId);
    expect(resolveRes.body.status).toBe("RESOLVED");
    expect(resolveRes.body.resolvedAt).not.toBeNull();
    expect(resolveRes.body.resolvedById).not.toBeNull();
    expect(resolveRes.body.resolutionNote).toBe(resolutionNote);

    // Sale reconciliationStatus automatically flips from OVERSOLD_OFFLINE -> RESOLVED
    const resolvedSaleRes = await request(app.getHttpServer())
      .get(`/api/v1/sales/${oversoldSaleId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(resolvedSaleRes.body.reconciliationStatus).toBe("RESOLVED");

    // Second resolution attempt fails 409 OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED
    const duplicateResolve = await request(app.getHttpServer())
      .post(`/api/v1/sales/offline-conflicts/${oversoldConflictId}/resolve`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ resolutionNote: "Duplicate resolve attempt" })
      .expect(409);
    expect(duplicateResolve.body.code).toBe("OFFLINE_SYNC_CONFLICT_ALREADY_RESOLVED");

    // Resolution audit log recorded
    const resolveAudit = await request(app.getHttpServer())
      .get(
        `/api/v1/audit-logs?entityType=OFFLINE_SYNC_CONFLICT&entityId=${oversoldConflictId}&action=OFFLINE_SYNC_CONFLICT_RESOLVED`,
      )
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(resolveAudit.body.data.length).toBeGreaterThanOrEqual(1);
    expect(resolveAudit.body.data[0]?.newValues?.saleReconciliationResolved).toBe(true);
  }, 60_000);
});
