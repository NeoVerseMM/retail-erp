import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import { computeSalesReturnItemsHash } from "../src/modules/invoices/domain/sales-return-calculator.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Never allow integration tests to execute under a BYPASSRLS or table-owner role.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 5 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 5 — Unit Conversion Precision (Yard/Meter/Roll), Currency Rounding & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `p5-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let ownerAToken = "";
  let ownerBToken = "";
  let managerAMembershipId = "";
  let cashierAToken = "";

  let branchAId = "";
  let mtrUnitId = "";
  let yrdUnitId = "";
  let rollUnitId = "";
  let wireProductId = "";
  let supplierId = "";
  let walkInCustomerId = "";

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
    const platformToken = platformLogin.body.accessToken as string;

    const ownerAEmail = `p5-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p5-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p5-alpha-${runSuffix}`,
        name: `Alpha P5 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main Counter",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    const tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p5-beta-${runSuffix}`,
        name: `Beta P5 Shop ${runSuffix}`,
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
    const tenantBDomainCode = createBRes.body.domainCode as string;

    ownerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: ownerAEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    ownerBToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantBDomainCode,
          email: ownerBEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    branchAId = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body.data[0].id as string;

    const roles = (
      await request(app.getHttpServer())
        .get("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; name: string }>;
    const managerRoleId = roles.find((r) => r.name === "Manager")!.id;
    const cashierRoleId = roles.find((r) => r.name === "Cashier")!.id;

    const managerEmail = `p5-mgr-${runSuffix}@example.local`;
    const cashierEmail = `p5-cash-${runSuffix}@example.local`;

    managerAMembershipId = (
      await request(app.getHttpServer())
        .post("/api/v1/users")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          email: managerEmail,
          fullName: "Shop Manager",
          password: "StaffPassword#2026!",
          roleAssignments: [{ roleId: managerRoleId, branchId: null }],
        })
        .expect(201)
    ).body.membershipId as string;

    const managerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: managerEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "369025" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        fullName: "Counter Cashier",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);

    cashierAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashierEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const units = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    mtrUnitId = units.find((u) => u.code === "MTR")!.id;
    yrdUnitId = units.find((u) => u.code === "YRD")!.id;
    rollUnitId = units.find((u) => u.code === "ROLL")!.id;

    const custList = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInCustomerId = (custList.body.data as Array<{ id: string; isWalkIn: boolean }>).find(
      (c) => c.isWalkIn,
    )!.id;

    supplierId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: "SUP-WIRE",
          name: "Myanmar Electrical Cable Co",
          paymentTermsDays: 30,
        })
        .expect(201)
    ).body.id as string;

    const prodRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "THW-2.5MM",
        name: "THW Electrical Wire 2.5mm",
        baseUnitId: mtrUnitId,
        defaultSellingPrice: "1500.00",
        reorderLevel: "10.0000",
      })
      .expect(201);
    wireProductId = prodRes.body.id as string;
  });

  afterAll(async () => {
    await pgPool.end();
    await app.close();
  });

  it("maintains exact 4/6/10-dp Yard-to-Meter precision, whole-kyat MMK totals, stock adjustment unit fidelity, and RLS isolation", async () => {
    // 1. Reject 7-dp conversion factor (400), accept 6-dp exact Yard=0.9144 & Roll=100
    await request(app.getHttpServer())
      .put(`/api/v1/products/${wireProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [{ unitId: yrdUnitId, factorToBase: "0.9144123" }],
      })
      .expect(400);

    const convRes = await request(app.getHttpServer())
      .put(`/api/v1/products/${wireProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [
          {
            unitId: yrdUnitId,
            factorToBase: "0.914400",
            defaultUnitPrice: "1350.00",
            isDefaultSaleUnit: true,
          },
          {
            unitId: rollUnitId,
            factorToBase: "100.000000",
            defaultUnitPrice: "145000.00",
            isDefaultPurchaseUnit: true,
          },
        ],
      })
      .expect(200);
    expect(convRes.body.find((c: { unitId: string }) => c.unitId === yrdUnitId).factorToBase).toBe(
      "0.914400",
    );

    // 2. Reject 5-dp quantities on purchase, sale, and stock adjustment
    await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        supplierId,
        items: [
          {
            productId: wireProductId,
            unitId: yrdUnitId,
            orderedQuantity: "1.12345",
            unitCost: "1200.00",
          },
        ],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchAId,
        customerId: walkInCustomerId,
        items: [{ productId: wireProductId, unitId: yrdUnitId, quantity: "1.12345" }],
      })
      .expect(400);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: wireProductId,
        unitId: yrdUnitId,
        reasonCode: "COUNT_CORRECTION",
        quantityDelta: "-0.12345",
      })
      .expect(400);

    // 3. Purchase & receive 1 Roll = 100.0000 m at 100,000 MMK -> WAC 1000.0000 / m
    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        supplierId,
        items: [
          {
            productId: wireProductId,
            unitId: rollUnitId,
            orderedQuantity: "1",
            unitCost: "100000.00",
          },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poRes.body.id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);

    // Open a cashier drawer & session for counter sales and cash refund verification
    const drawerRes = await request(app.getHttpServer())
      .post("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        code: "COUNTER-P5",
        name: "Phase 5 Counter Drawer",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        cashDrawerId: drawerRes.body.id as string,
        openingFloatAmount: "50000",
      })
      .expect(201);

    // 4. Sell 3.25 Yard @ 1350 MMK/Yard -> exact 2.9718 m deducted; MMK whole-kyat 4388.00
    const checkout1 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: yrdUnitId, quantity: "3.25" }],
        payments: [{ paymentMethod: "CASH", amount: "4388.00" }],
      })
      .expect(201);
    const invoice1Id = checkout1.body.invoice.id as string;
    const invoice1ItemId = checkout1.body.invoice.items[0].id as string;
    expect(checkout1.body.invoice.items[0].quantity).toBe("3.2500");
    expect(checkout1.body.invoice.items[0].conversionFactor).toBe("0.914400");
    expect(checkout1.body.invoice.items[0].baseQuantity).toBe("2.9718");
    expect(checkout1.body.invoice.grandTotal).toBe("4388.00");

    // 5. Sell 0.1255 Yard -> exact 7-dp 0.1147572 m deducted; balance = 96.9134428 m
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: yrdUnitId, quantity: "0.1255" }],
        payments: [{ paymentMethod: "CASH", amount: "169.00" }],
      })
      .expect(201);

    const balAfterSales = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${wireProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterSales.body.data[0].quantityOnHand).toBe("96.9134428");

    // 6. Sales return of 3.25 Yard with Manager PIN approval (4-dp canonical payload hash!)
    const retItems = [{ invoiceItemId: invoice1ItemId, quantity: "3.25" }];
    const retApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        action: "SALES_RETURN",
        branchId: branchAId,
        binding: {
          invoiceId: invoice1Id,
          itemsHash: computeSalesReturnItemsHash(retItems),
        },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Customer returned unused cut",
      })
      .expect(201);

    const retRes = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", retApproval.body.approvalToken as string)
      .send({
        invoiceId: invoice1Id,
        reason: "Customer returned unused cut",
        settlementType: "CASH_REFUND",
        refundPaymentMethod: "CASH",
        items: retItems,
      })
      .expect(201);
    expect(retRes.body.items[0].baseQuantity).toBe("2.9718");

    const balAfterReturn = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${wireProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterReturn.body.data[0].quantityOnHand).toBe("99.8852428");

    // 7. Stock adjustment in Yard preserves entered unit/qty AND exact 7-dp delta
    const adjOut = await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        productId: wireProductId,
        unitId: yrdUnitId,
        reasonCode: "DAMAGE",
        quantityDelta: "-0.1255",
        notes: "Cut cable end damaged",
      })
      .expect(201);
    expect(adjOut.body.unitId).toBe(yrdUnitId);
    expect(adjOut.body.unitCode).toBe("YRD");
    expect(adjOut.body.enteredQuantity).toBe("-0.1255");
    expect(adjOut.body.conversionFactor).toBe("0.914400");
    expect(adjOut.body.quantityDelta).toBe("-0.1147572");

    const balAfterAdj = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchAId}&productId=${wireProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterAdj.body.data[0].quantityOnHand).toBe("99.7704856");

    // 8. Shop profile quantityScale defaults to 2 (UI display scale)
    const profileRes = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(profileRes.body.quantityScale).toBe(2);

    // 9. Cross-tenant RLS isolation: Tenant B sees 404/empty on Tenant A's product & adjustments
    await request(app.getHttpServer())
      .get(`/api/v1/products/${wireProductId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    const tenantBAdjustments = await request(app.getHttpServer())
      .get("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBAdjustments.body.data).toHaveLength(0);
  });
});
