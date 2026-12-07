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
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import {
  INVITATION_DELIVERY_PORT,
  type InvitationDeliveryPort,
} from "../src/modules/users/application/invitation-delivery.port.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Never allow integration tests to accidentally use a BYPASSRLS / migrator role.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run M2 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

const M2_TABLES = [
  "categories",
  "brands",
  "units",
  "products",
  "product_unit_conversions",
  "inventory",
  "inventory_movements",
  "stock_adjustments",
  "suppliers",
  "purchases",
  "purchase_items",
  "purchase_payments",
] as const;

describe("Milestone 2 — Catalog, Inventory, WAC, Procurement & PostgreSQL RLS Integration", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `m2-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBDomainCode = "";
  let ownerAEmail = "";
  let ownerBEmail = "";
  let ownerAToken = "";
  let ownerBToken = "";
  let branchA1Id = "";
  let branchA2Id = "";

  // Catalog & Procurement state shared across sequential verification tests
  let pcsUnitId = "";
  let mtrUnitId = "";
  let rollUnitId = "";
  let categoryId = "";
  let brandId = "";
  let ledProductId = "";
  let wire25ProductId = "";
  let wire4ProductId = "";
  let supplierId = "";
  let po1Id = "";
  let po1ItemWireId = "";
  let po1ItemLedId = "";
  let po2Id = "";
  let po2IdemKey = "";
  let po1PayIdemKey = "";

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
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    platformToken = platformLogin.body.accessToken as string;

    ownerAEmail = `m2-owner-a-${runSuffix}@example.local`;
    ownerBEmail = `m2-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `m2-alpha-${runSuffix}`,
        name: `Alpha M2 Shop ${runSuffix}`,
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

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `m2-beta-${runSuffix}`,
        name: `Beta M2 Shop ${runSuffix}`,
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

    const branchesRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = branchesRes.body.data[0].id as string;

    const unitsRes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const units = unitsRes.body as Array<{ id: string; code: string }>;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;
    mtrUnitId = units.find((u) => u.code === "MTR")!.id;
    rollUnitId = units.find((u) => u.code === "ROLL")!.id;
  }, 40_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("verifies retail_erp_app NOBYPASSRLS role and fail-closed M2 RLS writes", async () => {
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

      await expect(
        client.query(
          "INSERT INTO business.categories (id, tenant_id, name, updated_at) VALUES ($1, $2, 'Fail', now())",
          [uuidv7(), tenantAId],
        ),
      ).rejects.toMatchObject({ code: "42501" });
    } finally {
      client.release();
    }
  });

  it("enforces OBD-03 decimal rules per unit, unit conversions, and locks base unit after stock history", async () => {
    const catRes = await request(app.getHttpServer())
      .post("/api/v1/categories")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Electrical Wires" })
      .expect(201);
    categoryId = catRes.body.id as string;

    const brandRes = await request(app.getHttpServer())
      .post("/api/v1/brands")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Pilot Cable" })
      .expect(201);
    brandId = brandRes.body.id as string;

    const ledRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "LED-12W",
        name: "LED Bulb 12W",
        categoryId,
        brandId,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "3500.00",
        taxRate: "0.00",
        reorderLevel: "10.0",
      })
      .expect(201);
    ledProductId = ledRes.body.id as string;

    // ADR-0014: Reject excess decimal places on product price (>2dp) and reorderLevel (>1dp)
    await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "LED-BAD-PREC",
        name: "Bad Precision Product",
        categoryId,
        brandId,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "3500.123",
      })
      .expect(400);

    await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "LED-BAD-QTY",
        name: "Bad Reorder Precision Product",
        categoryId,
        brandId,
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "3500.00",
        reorderLevel: "10.12345",
      })
      .expect(400);

    const wire25Res = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "WIRE-2.5MM",
        barcode: `BC-${runSuffix}`,
        name: "THW Wire 2.5mm",
        categoryId,
        brandId,
        baseUnitId: mtrUnitId,
        defaultSellingPrice: "700.00",
        reorderLevel: "90.0",
      })
      .expect(201);
    wire25ProductId = wire25Res.body.id as string;

    await request(app.getHttpServer())
      .put(`/api/v1/products/${wire25ProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [
          {
            unitId: rollUnitId,
            factorToBase: "90.0",
            defaultUnitPrice: "60000.00",
            isDefaultPurchaseUnit: true,
          },
        ],
      })
      .expect(200);

    // PCS does not allow fractional quantity -> 422 DECIMAL_QUANTITY_NOT_ALLOWED
    const invalidDecimal = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: ledProductId,
        reasonCode: "OPENING",
        quantityDelta: "1.5",
        unitCost: "2000.0000",
      })
      .expect(422);
    expect(invalidDecimal.body.code).toBe("DECIMAL_QUANTITY_NOT_ALLOWED");

    // ADR-0018: Quantity with >4 fractional digits -> 400 Bad Request
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wire25ProductId,
        reasonCode: "OPENING",
        quantityDelta: "2.12345",
        unitCost: "400.0000",
      })
      .expect(400);

    // OPENING requires positive quantity -> 422 OPENING_STOCK_MUST_BE_POSITIVE
    const negativeOpening = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wire25ProductId,
        reasonCode: "OPENING",
        quantityDelta: "-2.0",
      })
      .expect(422);
    expect(negativeOpening.body.code).toBe("OPENING_STOCK_MUST_BE_POSITIVE");

    // MTR allows fractional quantities (up to 4dp)
    const fracAdj = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wire25ProductId,
        reasonCode: "OPENING",
        quantityDelta: "2.5",
        unitCost: "400.0000",
      })
      .expect(201);
    expect(fracAdj.body.adjustmentNumber).toMatch(/^ADJ-\d{4}-00001$/);
    expect(fracAdj.body.quantityDelta).toBe("2.5000");

    // Cannot change baseUnitId after stock movements exist -> 409 PRODUCT_BASE_UNIT_LOCKED
    const lockedBaseRes = await request(app.getHttpServer())
      .patch(`/api/v1/products/${wire25ProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ baseUnitId: pcsUnitId })
      .expect(409);
    expect(lockedBaseRes.body.code).toBe("PRODUCT_BASE_UNIT_LOCKED");
  });

  it("enforces OBD-04 single-branch & multi-branch WAC, partial PO receipt, draft cancel, and AP payments", async () => {
    const wire4Res = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "WIRE-4.0MM",
        name: "THW Wire 4.0mm",
        categoryId,
        brandId,
        baseUnitId: mtrUnitId,
        defaultSellingPrice: "950.00",
      })
      .expect(201);
    wire4ProductId = wire4Res.body.id as string;

    await request(app.getHttpServer())
      .put(`/api/v1/products/${wire4ProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [{ unitId: rollUnitId, factorToBase: "90.0" }],
      })
      .expect(200);

    const supRes = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "SUP-M2",
        name: "Yangon Wholesale",
        email: "ORDERS@YEW.LOCAL",
        paymentTermsDays: 14,
      })
      .expect(201);
    supplierId = supRes.body.id as string;
    expect(supRes.body.email).toBe("orders@yew.local");

    // Opening stock 100 MTR @ 500 = 500.0000 WAC
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wire4ProductId,
        reasonCode: "OPENING",
        quantityDelta: "100.0",
        unitCost: "500.0000",
      })
      .expect(201);

    // Create 2-line Draft PO1: 100 MTR @ 600 + 10 PCS LED-12W @ 2500 = 85000
    const po1Res = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId,
        items: [
          {
            productId: wire4ProductId,
            unitId: mtrUnitId,
            orderedQuantity: "100.0",
            unitCost: "600.00",
          },
          {
            productId: ledProductId,
            unitId: pcsUnitId,
            orderedQuantity: "10",
            unitCost: "2500.00",
          },
        ],
      })
      .expect(201);

    po1Id = po1Res.body.id as string;
    expect(po1Res.body.purchaseNumber).toMatch(/^PO-\d{4}-00001$/);
    expect(po1Res.body.status).toBe("DRAFT");
    expect(po1Res.body.totalAmount).toBe("85000.00");

    const items = po1Res.body.items as Array<{ id: string; productId: string }>;
    po1ItemWireId = items.find((i) => i.productId === wire4ProductId)!.id;
    po1ItemLedId = items.find((i) => i.productId === ledProductId)!.id;

    // Partial receive WIRE-4.0MM -> PARTIALLY_RECEIVED & WAC becomes (100*500 + 100*600)/200 = 550.0000
    const partialRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ items: [{ purchaseItemId: po1ItemWireId, quantityToReceive: "100.0" }] })
      .expect(200);
    expect(partialRes.body.status).toBe("PARTIALLY_RECEIVED");

    const wireAfterPartial = await request(app.getHttpServer())
      .get(`/api/v1/products/${wire4ProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(wireAfterPartial.body.averageCost).toBe("550.0000");

    // Cannot cancel partially received PO -> 409
    const cancelPartial = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/cancel`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({})
      .expect(409);
    expect(cancelPartial.body.code).toBe("PURCHASE_CANNOT_BE_CANCELLED");

    // Receive remaining LED-12W line -> status RECEIVED
    const finishReceiveRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ items: [{ purchaseItemId: po1ItemLedId, quantityToReceive: "10" }] })
      .expect(200);
    expect(finishReceiveRes.body.status).toBe("RECEIVED");

    // Create Branch 2 on Tenant A and receive 200 MTR @ 650 on Branch 2 -> tenant-wide WAC becomes 600.0000
    const branch2Res = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "NORTH", name: "North Branch", isDefault: false, isActive: true })
      .expect(201);
    branchA2Id = branch2Res.body.id as string;

    const po2CreateRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA2Id,
        supplierId,
        items: [
          {
            productId: wire4ProductId,
            unitId: mtrUnitId,
            orderedQuantity: "200.0",
            unitCost: "650.00",
          },
        ],
      })
      .expect(201);
    po2Id = po2CreateRes.body.id as string;

    po2IdemKey = randomUUID();
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po2Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", po2IdemKey)
      .send({})
      .expect(200);

    const wireAfterBranch2 = await request(app.getHttpServer())
      .get(`/api/v1/products/${wire4ProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    // (200*550 + 200*650) / 400 = 600.0000 (not 650 from Branch 2's empty shelf)
    expect(wireAfterBranch2.body.averageCost).toBe("600.0000");

    // Record AP payment on PO1 -> reduces outstandingAmount & supplier outstandingApBalance
    po1PayIdemKey = randomUUID();
    const payRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", po1PayIdemKey)
      .send({ paymentMethod: "CASH", amount: "50000.00", referenceNo: "CASH-01" })
      .expect(201);
    expect(payRes.body.paidAmount).toBe("50000.00");
    expect(payRes.body.outstandingAmount).toBe("35000.00");

    // Overpayment rejected -> 422 PAYMENT_EXCEEDS_OUTSTANDING
    const overpay = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ paymentMethod: "CASH", amount: "35001.00" })
      .expect(422);
    expect(overpay.body.code).toBe("PAYMENT_EXCEEDS_OUTSTANDING");

    // Create & cancel an unpaid Draft PO
    const po3DraftRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId,
        items: [{ productId: ledProductId, orderedQuantity: "5", unitCost: "2500.00" }],
      })
      .expect(201);

    const po3CancelRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po3DraftRes.body.id}/cancel`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({})
      .expect(200);
    expect(po3CancelRes.body.status).toBe("CANCELLED");

    // Supplier AP excludes cancelled PO3 (PO1 outstanding 35000 + PO2 outstanding 130000 = 165000)
    const supCheck = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(supCheck.body.outstandingApBalance).toBe("165000.00");
  });

  it("enforces Idempotency-Key replay, payload conflict 409, and concurrent FOR UPDATE stock locks", async () => {
    // Replay identical receive request -> returns cached 200 without duplicating movement
    const replayReceive = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po2Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", po2IdemKey)
      .send({})
      .expect(200);
    expect(replayReceive.body.status).toBe("RECEIVED");

    // Replay identical payment request -> returns cached 201 without deducting twice
    const replayPay = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", po1PayIdemKey)
      .send({ paymentMethod: "CASH", amount: "50000.00", referenceNo: "CASH-01" })
      .expect(201);
    expect(replayPay.body.paidAmount).toBe("50000.00");

    // Reuse same Idempotency-Key with DIFFERENT payload -> 409 IDEMPOTENCY_CONFLICT
    const conflictPay = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", po1PayIdemKey)
      .send({ paymentMethod: "CASH", amount: "1000.00", referenceNo: "DIFF" })
      .expect(409);
    expect(conflictPay.body.code).toBe("IDEMPOTENCY_CONFLICT");

    // Concurrency FOR UPDATE on LED-12W (10 PCS on hand on Branch 1): two parallel -8 PCS adjustments
    const [adj1, adj2] = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/stock-adjustments")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          productId: ledProductId,
          reasonCode: "DAMAGE",
          quantityDelta: "-8",
        }),
      request(app.getHttpServer())
        .post("/api/v1/stock-adjustments")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          productId: ledProductId,
          reasonCode: "DAMAGE",
          quantityDelta: "-8",
        }),
    ]);

    expect([adj1.status, adj2.status].sort((a, b) => a - b)).toEqual([201, 422]);
    const rejectedAdj = adj1.status === 422 ? adj1 : adj2;
    expect(rejectedAdj.body.code).toBe("INSUFFICIENT_STOCK");

    const ledDetail = await request(app.getHttpServer())
      .get(`/api/v1/products/${ledProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const branch1Balance = (
      ledDetail.body.branchBalances as Array<{ branchId: string; quantityOnHand: string }>
    ).find((b) => b.branchId === branchA1Id);
    expect(branch1Balance?.quantityOnHand).toBe("2.0000");
  });

  it("enforces cross-tenant 404 isolation, branch-scope 403 isolation, CRITICAL-01/HIGH-01/HIGH-02/MEDIUM-01/LOW-05 security controls, and OBD-01 currency lock", async () => {
    // Tenant B receives 404 for Tenant A's product, supplier, and purchase order
    await request(app.getHttpServer())
      .get(`/api/v1/products/${wire4ProductId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/purchases/${po1Id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // [LOW-05] SQL pushdown lowStockOnly=true finds LED-12W (2.0000 <= reorder 10.0000)
    const lowStockRes = await request(app.getHttpServer())
      .get("/api/v1/inventory?lowStockOnly=true")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(
      (lowStockRes.body.data as Array<{ sku: string }>).some((item) => item.sku === "LED-12W"),
    ).toBe(true);

    // [MEDIUM-01] Reusing the same Idempotency-Key string across TWO different POs succeeds (201, 201)
    const sharedCrossPoKey = `cross-po-key-${runSuffix}`;
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", sharedCrossPoKey)
      .send({ paymentMethod: "CASH", amount: "1000.00", referenceNo: "M1-CHECK" })
      .expect(201);
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po2Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", sharedCrossPoKey)
      .send({ paymentMethod: "CASH", amount: "1000.00", referenceNo: "M1-CHECK-2" })
      .expect(201);

    // Roles on Tenant A
    const rolesRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const rolesList = rolesRes.body as Array<{ id: string; name: string }>;
    const ownerRoleId = rolesList.find((r) => r.name === "Owner")!.id;
    const managerRoleId = rolesList.find((r) => r.name === "Manager")!.id;
    const cashierRoleId = rolesList.find((r) => r.name === "Cashier")!.id;

    // Fetch Tenant A's Owner membershipId for negative suspension test
    const usersListRes = await request(app.getHttpServer())
      .get("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const ownerMembershipId = (
      usersListRes.body.data as Array<{ membershipId: string; isOwner: boolean }>
    ).find((u) => u.isOwner)!.membershipId;

    // Branch-scoped Manager restricted to Branch 1 cannot access Branch 2 OR replay Branch 2 idempotent endpoints
    const branchMgrEmail = `branch1-mgr-${runSuffix}@example.local`;
    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: branchMgrEmail,
        fullName: "Branch One Manager",
        password: "BranchPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: branchA1Id }],
      })
      .expect(201);

    const mgrLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: branchMgrEmail,
        password: "BranchPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    const branchMgrToken = mgrLogin.body.accessToken as string;

    const invForbidden = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchA2Id}`)
      .set("Authorization", `Bearer ${branchMgrToken}`)
      .expect(403);
    expect(invForbidden.body.code).toBe("BRANCH_ACCESS_DENIED");

    const adjForbidden = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${branchMgrToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA2Id,
        productId: wire4ProductId,
        reasonCode: "DAMAGE",
        quantityDelta: "-1",
      })
      .expect(403);
    expect(adjForbidden.body.code).toBe("BRANCH_ACCESS_DENIED");

    const poForbidden = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${po2Id}`)
      .set("Authorization", `Bearer ${branchMgrToken}`)
      .expect(403);
    expect(poForbidden.body.code).toBe("BRANCH_ACCESS_DENIED");

    // [HIGH-02] Branch-1 Manager cannot replay Branch-2 PO's cached Idempotency-Key responses
    const receiveReplayForbidden = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po2Id}/receive`)
      .set("Authorization", `Bearer ${branchMgrToken}`)
      .set("Idempotency-Key", po2IdemKey)
      .send({})
      .expect(403);
    expect(receiveReplayForbidden.body.code).toBe("BRANCH_ACCESS_DENIED");

    const payReplayForbidden = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po2Id}/payments`)
      .set("Authorization", `Bearer ${branchMgrToken}`)
      .set("Idempotency-Key", sharedCrossPoKey)
      .send({ paymentMethod: "CASH", amount: "1000.00", referenceNo: "M1-CHECK-2" })
      .expect(403);
    expect(payReplayForbidden.body.code).toBe("BRANCH_ACCESS_DENIED");

    // [CRITICAL-01] Tenant-wide Manager (with users.write) cannot escalate self or others to Owner
    const tenantMgrEmail = `tenant-mgr-${runSuffix}@example.local`;
    const tenantMgrCreated = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: tenantMgrEmail,
        fullName: "Tenant Wide Manager",
        password: "TenantMgrPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);
    const tenantMgrMembershipId = tenantMgrCreated.body.membershipId as string;

    const tenantMgrLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: tenantMgrEmail,
        password: "TenantMgrPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    const tenantMgrToken = tenantMgrLogin.body.accessToken as string;

    // Self-promotion blocked (403)
    const selfEsc = await request(app.getHttpServer())
      .patch(`/api/v1/users/${tenantMgrMembershipId}`)
      .set("Authorization", `Bearer ${tenantMgrToken}`)
      .send({ isOwner: true, roleAssignments: [{ roleId: ownerRoleId, branchId: null }] })
      .expect(403);
    expect(selfEsc.body.code).toBe("CANNOT_MODIFY_OWN_PRIVILEGES");

    // Creating a user with Owner role or isOwner=true blocked (403)
    const assignOwnerBlocked = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${tenantMgrToken}`)
      .send({
        email: `esc-${runSuffix}@example.local`,
        fullName: "Attempt Escalation",
        password: "EscPassword#2026!",
        isOwner: false,
        roleAssignments: [{ roleId: ownerRoleId, branchId: null }],
      })
      .expect(403);
    expect(["PRIVILEGE_ESCALATION_FORBIDDEN", "OWNER_PRIVILEGE_REQUIRED"]).toContain(
      assignOwnerBlocked.body.code,
    );

    // Suspending an Owner membership blocked for non-owner (403)
    const suspendOwnerBlocked = await request(app.getHttpServer())
      .patch(`/api/v1/users/${ownerMembershipId}`)
      .set("Authorization", `Bearer ${tenantMgrToken}`)
      .send({ status: "SUSPENDED" })
      .expect(403);
    expect(suspendOwnerBlocked.body.code).toBe("OWNER_PRIVILEGE_REQUIRED");

    // Creating a subordinate Cashier (subset of permissions + lower discount ceiling) succeeds (201)
    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${tenantMgrToken}`)
      .send({
        email: `cashier-${runSuffix}@example.local`,
        fullName: "Authorized Cashier",
        password: "CashierPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: branchA1Id }],
      })
      .expect(201);

    // [HIGH-01] Unconsented cross-tenant auto-link blocked; zero-oracle consent-based invite required
    const autoLinkBlocked = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: ownerBEmail,
        fullName: "Should Not Link",
        password: "AttemptPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: branchA1Id }],
      })
      .expect(409);
    expect(autoLinkBlocked.body.code).toBe("EMAIL_ALREADY_REGISTERED");
    expect(JSON.stringify(autoLinkBlocked.body)).not.toContain("Beta Owner");

    // Invite existing user, unregistered user, and SUPER_ADMIN: uniform 202 response without leaking tokens or PII
    const delivery = app.get<InvitationDeliveryPort>(INVITATION_DELIVERY_PORT);
    for (const targetEmail of [
      ownerBEmail,
      "superadmin@retail-erp.local",
      `unregistered-${runSuffix}@example.local`,
    ]) {
      const invRes = await request(app.getHttpServer())
        .post("/api/v1/users/invitations")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          email: targetEmail,
          roleAssignments: [{ roleId: managerRoleId, branchId: branchA1Id }],
        })
        .expect(202);
      expect(invRes.body.status).toBe("PENDING");
      expect(invRes.body.message).toBe("Invitation dispatched.");
      expect(invRes.body.token).toBeUndefined();
    }

    // SUPER_ADMIN cannot accept a tenant invitation (rejected by audience guard & platformRole check)
    const superAdminToken = delivery.peekLatestTokenForTest!("superadmin@retail-erp.local")!;
    const superAccept = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/accept-invitation")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({ token: superAdminToken })
      .expect(403);
    expect(superAccept.body.code).toBe("AUDIENCE_MISMATCH");

    // OwnerB consents by accepting their single-use invitation token -> 200 ACTIVE; replay rejected 409
    const ownerBInviteToken = delivery.peekLatestTokenForTest!(ownerBEmail)!;
    const acceptedRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/accept-invitation")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ token: ownerBInviteToken })
      .expect(200);
    expect(acceptedRes.body.tenantId).toBe(tenantAId);
    expect(acceptedRes.body.status).toBe("ACTIVE");

    const replayAccept = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/accept-invitation")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ token: ownerBInviteToken })
      .expect(409);
    expect(replayAccept.body.code).toBe("INVITATION_UNAVAILABLE");

    // [INFO-04] Spoofed x-tenant-id header ignored; unknown tenantId body property rejected 400
    const headerProduct = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("x-tenant-id", tenantBId)
      .send({
        sku: `HDR-${runSuffix}`,
        name: "Header Isolation Check",
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "500.00",
      })
      .expect(201);
    expect(headerProduct.body.tenantId).toBe(tenantAId);

    await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        tenantId: tenantBId,
        sku: `BODY-${runSuffix}`,
        name: "Forbidden Body Tenant",
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "500.00",
      })
      .expect(400);

    // OBD-01 Currency lock once stock movements / purchases exist -> 422 CURRENCY_LOCKED
    const lockedCurrency = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [{ key: "finance.currency", value: { currency: "USD", scale: 2 } }],
      })
      .expect(422);
    expect(lockedCurrency.body.code).toBe("CURRENCY_LOCKED");
  });

  it("proves non-vacuous RLS (STAFF + CUSTOMER denial), 42501 immutability triggers, and 23503 cross-tenant composite FKs across all 12 M2 tables", async () => {
    // Also create one custom unit under Tenant A so we prove unit row-level isolation explicitly
    const customUnitRes = await request(app.getHttpServer())
      .post("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "COIL", name: "Coil", allowsDecimal: false })
      .expect(201);
    const customUnitId = customUnitRes.body.id as string;

    const client = await pgPool.connect();
    try {
      // 1. All 12 M2 tables return >=1 rows in Tenant A STAFF context, and 0 in unset, Tenant B STAFF, and Tenant A CUSTOMER contexts
      for (const table of M2_TABLES) {
        const emptyCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(emptyCount.rows[0]?.count)).toBe(0);

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantAId],
        );
        const tenantACount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(tenantACount.rows[0]?.count)).toBeGreaterThanOrEqual(1);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true)",
          [tenantAId],
        );
        const customerRows = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(customerRows.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantBId],
        );
        const crossTenantRows =
          table === "units"
            ? await client.query<{ count: string }>(
                `SELECT count(*)::text AS count FROM business.units WHERE id = $1 OR tenant_id = $2`,
                [customUnitId, tenantAId],
              )
            : await client.query<{ count: string }>(
                `SELECT count(*)::text AS count FROM business.${table}`,
              );
        expect(Number(crossTenantRows.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");
      }

      async function expectTenantTxPgError(
        targetTenantId: string,
        actorType: "STAFF" | "CUSTOMER",
        expectedCode: string,
        sql: string,
        params: unknown[] = [],
      ): Promise<void> {
        await client.query("BEGIN");
        try {
          await client.query(
            "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', $2, true)",
            [targetTenantId, actorType],
          );
          await expect(client.query(sql, params)).rejects.toMatchObject({ code: expectedCode });
        } finally {
          await client.query("ROLLBACK");
        }
      }

      // 2. CUSTOMER actor type is blocked from writing M2 tables (42501)
      await expectTenantTxPgError(
        tenantAId,
        "CUSTOMER",
        "42501",
        "INSERT INTO business.categories (id, tenant_id, name, updated_at) VALUES ($1, $2, 'CustDeny', now())",
        [uuidv7(), tenantAId],
      );
      await expectTenantTxPgError(
        tenantAId,
        "CUSTOMER",
        "42501",
        "INSERT INTO business.suppliers (id, tenant_id, code, name, updated_at) VALUES ($1, $2, 'CUST-S', 'CustDeny', now())",
        [uuidv7(), tenantAId],
      );

      // 3. Append-only immutability on inventory_movements, stock_adjustments, purchase_payments (42501)
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "UPDATE business.inventory_movements SET unit_cost = 1",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "DELETE FROM business.inventory_movements",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "UPDATE business.stock_adjustments SET notes = 'x'",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "DELETE FROM business.stock_adjustments",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "UPDATE business.purchase_payments SET amount = 1",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "DELETE FROM business.purchase_payments",
      );

      // 4. Cross-tenant composite FK rejection (23503): Tenant B cannot link Tenant A unit/supplier
      await expectTenantTxPgError(
        tenantBId,
        "STAFF",
        "23503",
        `INSERT INTO business.products (
          id, tenant_id, sku, name, base_unit_id, default_selling_price, updated_at
        ) VALUES ($1, $2, 'XTEN-SKU', 'Cross Tenant', $3, 100, now())`,
        [uuidv7(), tenantBId, mtrUnitId],
      );
      await expectTenantTxPgError(
        tenantBId,
        "STAFF",
        "23503",
        `INSERT INTO business.purchases (
          id, tenant_id, branch_id, supplier_id, purchase_number, purchased_at,
          subtotal, total_amount, outstanding_amount, created_by_id, updated_at
        ) VALUES (
          $1, $2,
          (SELECT id FROM business.branches WHERE tenant_id = $2 LIMIT 1),
          $3, 'PO-XTEN', now(), 100, 100, 100, $4, now()
        )`,
        [uuidv7(), tenantBId, supplierId, uuidv7()],
      );
    } finally {
      client.release();
    }
  });
});
