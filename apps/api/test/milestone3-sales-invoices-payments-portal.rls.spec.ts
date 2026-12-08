import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { compareDecimal } from "@retail-erp/shared-utils";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { v7 as uuidv7 } from "uuid";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run M3 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

const M3_PATTERN_A_TABLES = [
  "sales",
  "sale_items",
  "discount_override_approvals",
  "sales_returns",
  "sales_return_items",
  "customer_credits",
] as const;

const M3_PATTERN_C_TABLES = [
  "invoices",
  "invoice_items",
  "invoice_discounts",
  "payments",
  "payment_allocations",
  "receipts",
] as const;

const ALL_M3_TABLES = [...M3_PATTERN_A_TABLES, ...M3_PATTERN_C_TABLES] as const;

describe("Milestone 3 — Sales, POS, Invoices, Payments, Receipts, Returns, Portal & RLS Integration", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `m3-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantASlug = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBDomainCode = "";

  let ownerAToken = "";
  let ownerBToken = "";
  let ownerBEmail = "";
  let managerAToken = "";
  let managerAEmail = "";
  let managerAUserId = "";
  let lockoutManagerEmail = "";
  let cashierAToken = "";
  let branch2Email = "";
  let branch2StaffAToken = "";

  let branchA1Id = "";
  let branchA2Id = "";
  let branchB1Id = "";

  let pcsUnitId = "";
  let mtrUnitId = "";
  let rollUnitId = "";

  let ledProductId = "";
  let wireProductId = "";
  let scarceProductId = "";
  let productBId = "";

  let walkInCustomerAId = "";
  let customerA1Id = "";
  let customerA2Id = "";
  let customerB1Id = "";

  const customerA1Phone = `0971${Math.floor(1000000 + Math.random() * 8999999)}`;
  let customerA1AccessToken = "";
  let customerA1RefreshToken = "";

  let directCheckoutIdemKey = "";
  let directCheckoutInvoiceId = "";
  let directCheckoutBranchA1ReceiptId = "";

  let openArInvoiceA1Id = "";
  let secondOpenInvoiceA1Id = "";
  let discountedPaidInvoiceId = "";
  let discountedPaidPaymentId = "";
  let discountedPaidReceiptId = "";
  let discountedLedItemId = "";
  let discountedWireItemId = "";

  let overpaymentSourcePaymentId = "";
  let draftInvoiceForReparentingId = "";
  let invoiceForCreditSpendId = "";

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

    tenantASlug = `m3-alpha-${runSuffix}`;
    const ownerAEmail = `m3-owner-a-${runSuffix}@example.local`;
    ownerBEmail = `m3-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantASlug,
        name: `Alpha M3 Shop ${runSuffix}`,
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
        slug: `m3-beta-${runSuffix}`,
        name: `Beta M3 Shop ${runSuffix}`,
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

    const loginARes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerAToken = loginARes.body.accessToken as string;

    const loginBRes = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantBDomainCode,
        email: ownerBEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    ownerBToken = loginBRes.body.accessToken as string;

    const branchesARes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = branchesARes.body.data[0].id as string;

    const branchA2Res = await request(app.getHttpServer())
      .post("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "NORTH", name: "North Branch", isDefault: false, isActive: true })
      .expect(201);
    branchA2Id = branchA2Res.body.id as string;

    const rolesRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const roles = rolesRes.body as Array<{ id: string; name: string }>;
    const managerRoleId = roles.find((r) => r.name === "Manager")!.id;
    const cashierRoleId = roles.find((r) => r.name === "Cashier")!.id;

    managerAEmail = `m3-mgr-${runSuffix}@example.local`;
    lockoutManagerEmail = `m3-lockmgr-${runSuffix}@example.local`;
    const cashierEmail = `m3-cash-${runSuffix}@example.local`;
    branch2Email = `m3-b2-${runSuffix}@example.local`;

    const mgrCreateRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: managerAEmail,
        fullName: "Manager A",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);
    managerAUserId = mgrCreateRes.body.userId as string;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: lockoutManagerEmail,
        fullName: "Lockout Manager",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        fullName: "Cashier A",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: branch2Email,
        fullName: "Branch2 Only Staff",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: branchA2Id }],
      })
      .expect(201);

    managerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: managerAEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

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

    branch2StaffAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: branch2Email,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const unitsRes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const units = unitsRes.body as Array<{ id: string; code: string }>;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;
    mtrUnitId = units.find((u) => u.code === "MTR")!.id;
    rollUnitId = units.find((u) => u.code === "ROLL")!.id;

    const customersInitial = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInCustomerAId = (
      customersInitial.body.data as Array<{ id: string; isWalkIn: boolean }>
    ).find((c) => c.isWalkIn)!.id;

    ledProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "LED-12W-M3",
          name: "LED Bulb 12W",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "5000.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    wireProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "WIRE-25-M3",
          name: "Copper Wire 2.5mm",
          baseUnitId: mtrUnitId,
          defaultSellingPrice: "800.00",
          taxRate: "5.00",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .put(`/api/v1/products/${wireProductId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [
          {
            unitId: rollUnitId,
            factorToBase: "100.0",
            defaultUnitPrice: "75000.00",
          },
        ],
      })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: ledProductId,
        reasonCode: "OPENING",
        quantityDelta: "50.0",
        unitCost: "3000.0000",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: wireProductId,
        reasonCode: "OPENING",
        quantityDelta: "500.0",
        unitCost: "500.0000",
      })
      .expect(201);

    // Seed Tenant B with branch, customer, product, and opening stock
    branchB1Id = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200)
    ).body.data[0].id as string;

    const unitsB = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    const pcsUnitBId = unitsB.find((u) => u.code === "PCS")!.id;

    productBId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({
          sku: "LED-B-M3",
          name: "Beta LED",
          baseUnitId: pcsUnitBId,
          defaultSellingPrice: "4000.00",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchB1Id,
        productId: productBId,
        reasonCode: "OPENING",
        quantityDelta: "20.0",
        unitCost: "2000.0000",
      })
      .expect(201);

    customerB1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({ code: "CUST-B1", name: "Beta Contractor", creditLimit: "50000.00" })
        .expect(201)
    ).body.id as string;

    // Open active POS cash drawer sessions for staff performing POS checkouts in Tenant A & Tenant B
    for (const [idx, [token, code]] of (
      [
        [ownerAToken, "M3-OWN"],
        [cashierAToken, "M3-CSH"],
        [managerAToken, "M3-MGR"],
      ] as const
    ).entries()) {
      const drwId = (
        await request(app.getHttpServer())
          .post("/api/v1/cash/drawers")
          .set("Authorization", `Bearer ${ownerAToken}`)
          .send({
            branchId: branchA1Id,
            code,
            name: `Milestone 3 Drawer ${idx + 1}`,
          })
          .expect(201)
      ).body.id as string;

      await request(app.getHttpServer())
        .post("/api/v1/cashier-sessions/open")
        .set("Authorization", `Bearer ${token}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          cashDrawerId: drwId,
          openingFloatAmount: "50000",
        })
        .expect(201);
    }

    const drawerB1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({
          branchId: branchB1Id,
          code: "M3-B1",
          name: "Beta Counter Drawer",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchB1Id,
        cashDrawerId: drawerB1Id,
        openingFloatAmount: "50000",
      })
      .expect(201);
  }, 60_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("verifies retail_erp_app NOBYPASSRLS role and Customer CRUD + Portal provisioning/login (OBD-05)", async () => {
    const client = await pgPool.connect();
    try {
      const roleRes = await client.query<{
        current_user: string;
        rolsuper: boolean;
        rolbypassrls: boolean;
      }>(
        "SELECT current_user, r.rolsuper, r.rolbypassrls FROM pg_roles r WHERE r.rolname = current_user",
      );
      expect(roleRes.rows[0]).toEqual({
        current_user: "retail_erp_app",
        rolsuper: false,
        rolbypassrls: false,
      });
    } finally {
      client.release();
    }

    const cust1Res = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "CUST-A1",
        name: "Kyaw Contractor",
        phone: customerA1Phone,
        creditLimit: "100000.00",
      })
      .expect(201);
    customerA1Id = cust1Res.body.id as string;
    expect(cust1Res.body.code).toBe("CUST-00001");
    expect(cust1Res.body.creditLimit).toBe("100000.00");

    const cust2Res = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Hla Electrical",
        creditLimit: "200000.00",
      })
      .expect(201);
    customerA2Id = cust2Res.body.id as string;
    expect(cust2Res.body.code).toBe("CUST-00002");

    const patchedCust1 = await request(app.getHttpServer())
      .patch(`/api/v1/customers/${customerA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ address: "Sanchaung, Yangon" })
      .expect(200);
    expect(patchedCust1.body.code).toBe("CUST-00001");

    // Reject weak or short passcodes and walk-in enrollment
    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customerA1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: customerA1Phone, passcode: "123" })
      .expect(400);

    for (const weak of ["123456", "000000", "111111"]) {
      const weakRes = await request(app.getHttpServer())
        .post(`/api/v1/customers/${customerA1Id}/portal-access`)
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ phone: customerA1Phone, passcode: weak })
        .expect(422);
      expect(weakRes.body.code).toBe("WEAK_PASSCODE");
    }

    const walkInPortal = await request(app.getHttpServer())
      .post(`/api/v1/customers/${walkInCustomerAId}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: "09777777771", passcode: "482913" })
      .expect(422);
    expect(walkInPortal.body.code).toBe("WALK_IN_PORTAL_NOT_ALLOWED");

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${customerA1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: customerA1Phone, passcode: "482913" })
      .expect(201);

    const portalLoginRes = await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: customerA1Phone,
        passcode: "482913",
      })
      .expect(200);
    customerA1AccessToken = portalLoginRes.body.accessToken as string;
    customerA1RefreshToken = portalLoginRes.body.refreshToken as string;

    const meRes = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(200);
    expect(meRes.body.customerId).toBe(customerA1Id);
    expect(meRes.body.outstandingArBalance).toBe("0.00");
  });

  it("enforces OBD-03 decimals, OBD-07 anti-markup-masking, bound discount overrides (direct, parked & draft invoice)", async () => {
    // PCS fractional quantity rejected
    const decErr = await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: ledProductId, quantity: "1.5" }],
      })
      .expect(422);
    expect(decErr.body.code).toBe("DECIMAL_QUANTITY_NOT_ALLOWED");

    // ADR-0018: Cart quantity >4dp rejected at DTO boundary (400)
    await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: wireProductId, unitId: mtrUnitId, quantity: "2.12345" }],
      })
      .expect(400);

    // Valid MTR decimal + ROLL conversion preview
    const previewRes = await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [
          { productId: wireProductId, unitId: mtrUnitId, quantity: "2.5" },
          { productId: wireProductId, unitId: rollUnitId, quantity: "1" },
        ],
      })
      .expect(200);
    expect(previewRes.body.lines[0].baseQuantity).toBe("2.5000");
    expect(previewRes.body.lines[1].baseQuantity).toBe("100.0000");
    expect(previewRes.body.requiresDiscountOverride).toBe(false);

    // Anti-markup-masking: markup LED to 10000 while slashing 2 LEDs @ 4000? Or line1 up + line2 down
    const maskedRes = await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [
          { productId: ledProductId, quantity: "1", actualUnitPrice: "7000" },
          { productId: ledProductId, quantity: "1", actualUnitPrice: "4000" },
        ],
      })
      .expect(200);
    // Downward reduction on line 2 = 1000 out of 10000 catalogSubtotal = 10% (> 5% cashier cap)
    expect(maskedRes.body.effectiveDiscountPercent).toBe("10.00");
    expect(maskedRes.body.requiresDiscountOverride).toBe(true);

    // Cashier direct checkout exceeding 5% without token -> 403
    const directCart = {
      branchId: branchA1Id,
      customerId: customerA1Id,
      items: [
        { productId: ledProductId, quantity: "2" }, // 10,000
        { productId: wireProductId, unitId: mtrUnitId, quantity: "10" }, // 8,000 + 5% tax
      ],
      invoiceDiscount: {
        discountType: "PERCENTAGE" as const,
        discountValue: "15",
        reason: "Contractor VIP",
      },
    };

    const missingOvr = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        ...directCart,
        payments: [{ paymentMethod: "CASH", amount: "15640" }],
      })
      .expect(403);
    expect(missingOvr.body.code).toBe("DISCOUNT_OVERRIDE_REQUIRED");

    // Wrong password -> 401
    await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        ...directCart,
        reason: "Contractor VIP",
        approverEmail: managerAEmail,
        approverPassword: "WrongPassword!",
      })
      .expect(401);

    // Cross-tenant Owner B -> 401
    await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        ...directCart,
        reason: "Contractor VIP",
        approverEmail: ownerBEmail,
        approverPassword: "TenantPassword#2026!",
      })
      .expect(401);

    // Manager A approving 30% (> 25% Manager cap) -> 403 INSUFFICIENT_OVERRIDE_CEILING
    const overCeilingRes = await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [{ productId: ledProductId, quantity: "2" }],
        invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "30", reason: "Too high" },
        reason: "Too high",
        approverEmail: managerAEmail,
        approverPassword: "StaffPassword#2026!",
      })
      .expect(403);
    expect(overCeilingRes.body.code).toBe("INSUFFICIENT_OVERRIDE_CEILING");

    // Branch-restricted manager (Branch A2 only) denied approving override in Branch A1 -> 403 APPROVER_BRANCH_SCOPE_DENIED
    const branchDeniedOvr = await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [{ productId: ledProductId, quantity: "2" }],
        invoiceDiscount: {
          discountType: "PERCENTAGE",
          discountValue: "15",
          reason: "Cross branch mgr",
        },
        reason: "Cross branch mgr",
        approverEmail: branch2Email,
        approverPassword: "StaffPassword#2026!",
      })
      .expect(403);
    expect(branchDeniedOvr.body.code).toBe("APPROVER_BRANCH_SCOPE_DENIED");

    // 5 failed manager override attempts persist across rolled-back txs and lock approver account -> 423 ACCOUNT_LOCKED
    for (let attempt = 0; attempt < 5; attempt += 1) {
      await request(app.getHttpServer())
        .post("/api/v1/sales/discount-overrides")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          items: [{ productId: ledProductId, quantity: "2" }],
          invoiceDiscount: {
            discountType: "PERCENTAGE",
            discountValue: "15",
            reason: "Lockout probe",
          },
          reason: "Lockout probe",
          approverEmail: lockoutManagerEmail,
          approverPassword: "WrongPassword#1!",
        })
        .expect(401);
    }
    const lockedRes = await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [{ productId: ledProductId, quantity: "2" }],
        invoiceDiscount: {
          discountType: "PERCENTAGE",
          discountValue: "15",
          reason: "Post lockout",
        },
        reason: "Post lockout",
        approverEmail: lockoutManagerEmail,
        approverPassword: "StaffPassword#2026!",
      })
      .expect(423);
    expect(lockedRes.body.code).toBe("ACCOUNT_LOCKED");

    // Valid 15% Manager override for direct (unparked) checkout (saleId: null)
    const directOvrRes = await request(app.getHttpServer())
      .post("/api/v1/sales/discount-overrides")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        ...directCart,
        reason: "Contractor VIP",
        approverEmail: managerAEmail,
        approverPassword: "StaffPassword#2026!",
      })
      .expect(201);
    const directToken = directOvrRes.body.overrideToken as string;

    // Cart tampering with token -> 403 DISCOUNT_OVERRIDE_MISMATCH
    const tamperRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        ...directCart,
        items: [
          { productId: ledProductId, quantity: "2" },
          { productId: wireProductId, unitId: mtrUnitId, quantity: "9" },
        ],
        discountOverrideToken: directToken,
      })
      .expect(403);
    expect(tamperRes.body.code).toBe("DISCOUNT_OVERRIDE_MISMATCH");

    // Wrong cashier using token -> 403 DISCOUNT_OVERRIDE_MISMATCH
    const wrongCashierRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        ...directCart,
        discountOverrideToken: directToken,
      })
      .expect(403);
    expect(wrongCashierRes.body.code).toBe("DISCOUNT_OVERRIDE_MISMATCH");

    // Valid Cashier A direct unparked checkout with bound override token + Idempotency
    // Subtotal = 18,000; 15% discount = 2,700 -> net = 15,300; Wire net (8,000 - 1,200) * 5% tax = 340 -> grandTotal = 15,640
    directCheckoutIdemKey = randomUUID();
    const directCheckoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", directCheckoutIdemKey)
      .send({
        ...directCart,
        discountOverrideToken: directToken,
        payments: [{ paymentMethod: "CASH", amount: "15640" }],
      })
      .expect(201);
    directCheckoutInvoiceId = directCheckoutRes.body.invoice.id as string;
    directCheckoutBranchA1ReceiptId = directCheckoutRes.body.payments[0].receiptId as string;
    discountedPaidInvoiceId = directCheckoutInvoiceId;
    discountedPaidPaymentId = directCheckoutRes.body.payments[0].id as string;
    discountedPaidReceiptId = directCheckoutBranchA1ReceiptId;
    discountedLedItemId = (
      directCheckoutRes.body.invoice.items as Array<{ id: string; productId: string }>
    ).find((i) => i.productId === ledProductId)!.id;
    discountedWireItemId = (
      directCheckoutRes.body.invoice.items as Array<{ id: string; productId: string }>
    ).find((i) => i.productId === wireProductId)!.id;

    expect(directCheckoutRes.body.invoice.grandTotal).toBe("15640.00");
    expect(directCheckoutRes.body.invoice.discountTotal).toBe("2700.00");
    expect(directCheckoutRes.body.invoice.taxTotal).toBe("340.00");
    expect(directCheckoutRes.body.invoice.discounts[0].approvedById).toBe(managerAUserId);

    // Replay same Idempotency-Key -> exact same invoice returned
    const replayDirectRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", directCheckoutIdemKey)
      .send({
        ...directCart,
        discountOverrideToken: directToken,
        payments: [{ paymentMethod: "CASH", amount: "15640" }],
      })
      .expect(201);
    expect(replayDirectRes.body.invoice.id).toBe(directCheckoutInvoiceId);

    // Conflicting payload on same Idempotency-Key -> 409
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", directCheckoutIdemKey)
      .send({
        ...directCart,
        notes: "Different payload",
        discountOverrideToken: directToken,
        payments: [{ paymentMethod: "CASH", amount: "15640" }],
      })
      .expect(409);

    // Replay consumed override token on new Idempotency-Key -> 409 DISCOUNT_OVERRIDE_ALREADY_CONSUMED
    const replayTokenRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        ...directCart,
        discountOverrideToken: directToken,
        payments: [{ paymentMethod: "CASH", amount: "15640" }],
      })
      .expect(409);
    expect(replayTokenRes.body.code).toBe("DISCOUNT_OVERRIDE_ALREADY_CONSUMED");

    // Parked DRAFT sale -> update -> issue saleId-bound override -> checkout (DRAFT -> COMPLETED)
    const draftSale = (
      await request(app.getHttpServer())
        .post("/api/v1/sales")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          items: [{ productId: ledProductId, quantity: "1" }],
        })
        .expect(201)
    ).body as { id: string };

    await request(app.getHttpServer())
      .patch(`/api/v1/sales/${draftSale.id}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        items: [{ productId: ledProductId, quantity: "2", actualUnitPrice: "4500" }],
      })
      .expect(200);

    const parkedOvrToken = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/discount-overrides")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          saleId: draftSale.id,
          items: [{ productId: ledProductId, quantity: "2", actualUnitPrice: "4500" }],
          reason: "Parked sale 10% markdown",
          approverEmail: managerAEmail,
          approverPassword: "StaffPassword#2026!",
        })
        .expect(201)
    ).body.overrideToken as string;

    const parkedCheckout = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        saleId: draftSale.id,
        items: [{ productId: ledProductId, quantity: "2", actualUnitPrice: "4500" }],
        discountOverrideToken: parkedOvrToken,
        payments: [{ paymentMethod: "CASH", amount: "9000" }],
      })
      .expect(201);
    expect(parkedCheckout.body.sale.id).toBe(draftSale.id);
    expect(parkedCheckout.body.sale.status).toBe("COMPLETED");

    // Discard 2nd draft sale -> VOIDED with zero stock movement
    const draftDiscard = (
      await request(app.getHttpServer())
        .post("/api/v1/sales")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: walkInCustomerAId,
          items: [{ productId: ledProductId, quantity: "1" }],
        })
        .expect(201)
    ).body as { id: string };

    const discardRes = await request(app.getHttpServer())
      .post(`/api/v1/sales/${draftDiscard.id}/void`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({})
      .expect(200);
    expect(discardRes.body.status).toBe("VOIDED");

    // Draft Invoice discard lifecycle: create with converted UOM (ROLL), block cross-tenant DELETE (404), discard (204), block finalized DELETE (409)
    const discardableDraftInv = (
      await request(app.getHttpServer())
        .post("/api/v1/invoices")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA2Id,
          items: [{ productId: wireProductId, unitId: rollUnitId, quantity: "1" }],
        })
        .expect(201)
    ).body as { id: string; items: Array<{ unitCode: string }> };
    expect(discardableDraftInv.items[0]?.unitCode).toBe("ROLL");

    await request(app.getHttpServer())
      .delete(`/api/v1/invoices/${discardableDraftInv.id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .delete(`/api/v1/invoices/${discardableDraftInv.id}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(204);

    await request(app.getHttpServer())
      .get(`/api/v1/invoices/${discardableDraftInv.id}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(404);

    const finalizedDelErr = await request(app.getHttpServer())
      .delete(`/api/v1/invoices/${directCheckoutInvoiceId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(409);
    expect(finalizedDelErr.body.code).toBe("INVOICE_NOT_DRAFT");

    // Draft Invoice lifecycle: create -> update -> finalize with override token
    const draftInv = (
      await request(app.getHttpServer())
        .post("/api/v1/invoices")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA2Id,
          items: [{ productId: ledProductId, quantity: "2" }],
        })
        .expect(201)
    ).body as { id: string };

    await request(app.getHttpServer())
      .patch(`/api/v1/invoices/${draftInv.id}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        items: [{ productId: ledProductId, quantity: "2" }],
        invoiceDiscount: {
          discountType: "PERCENTAGE",
          discountValue: "10",
          reason: "Draft discount",
        },
      })
      .expect(200);

    const draftInvOvr = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/discount-overrides")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA2Id,
          items: [{ productId: ledProductId, quantity: "2" }],
          invoiceDiscount: {
            discountType: "PERCENTAGE",
            discountValue: "10",
            reason: "Draft discount",
          },
          reason: "Draft discount",
          approverEmail: managerAEmail,
          approverPassword: "StaffPassword#2026!",
        })
        .expect(201)
    ).body.overrideToken as string;

    const finalizeInvRes = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${draftInv.id}/finalize`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        discountOverrideToken: draftInvOvr,
        payments: [{ paymentMethod: "CASH", amount: "9000" }],
      })
      .expect(200);
    expect(finalizeInvRes.body.status).toBe("FINALIZED");
    expect(finalizeInvRes.body.invoiceNumber).toMatch(/^INV-\d{4}-\d{5}$/);
    expect(finalizeInvRes.body.discounts[0].approvedById).toBe(managerAUserId);
  });

  it("enforces walk-in full settlement, customer credit limits, concurrency stock locks, and branch scope", async () => {
    // Walk-in unpaid -> 422
    const walkUnpaid = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: ledProductId, quantity: "1" }],
      })
      .expect(422);
    expect(walkUnpaid.body.code).toBe("WALK_IN_REQUIRES_FULL_PAYMENT");

    // Walk-in overpayment -> 422
    const walkOver = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: ledProductId, quantity: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "6000" }],
      })
      .expect(422);
    expect(walkOver.body.code).toBe("WALK_IN_OVERPAYMENT_NOT_ALLOWED");

    // Credit limit exceeded (> 100,000 for Customer A1) -> 422
    const creditOver = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [{ productId: ledProductId, quantity: "21" }], // 105,000
      })
      .expect(422);
    expect(creditOver.body.code).toBe("CREDIT_LIMIT_EXCEEDED");

    // Unpaid invoice within limit (8 * 5,000 = 40,000) -> 201 and live portal AR reflects 40,000
    const openInvRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        items: [{ productId: ledProductId, quantity: "8" }],
      })
      .expect(201);
    openArInvoiceA1Id = openInvRes.body.invoice.id as string;

    const meAr = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(200);
    expect(meAr.body.outstandingArBalance).toBe("40000.00");

    // Concurrent checkouts racing for 2 remaining scarce units -> 2 succeed, 1 fails with INSUFFICIENT_STOCK
    scarceProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "SWITCH-RARE",
          name: "Industrial Breakers",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "10000.00",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: scarceProductId,
        reasonCode: "OPENING",
        quantityDelta: "2.0",
        unitCost: "6000.0000",
      })
      .expect(201);

    const raceResults = await Promise.all([
      request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: walkInCustomerAId,
          items: [{ productId: scarceProductId, quantity: "1" }],
          payments: [{ paymentMethod: "CASH", amount: "10000" }],
        }),
      request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: walkInCustomerAId,
          items: [{ productId: scarceProductId, quantity: "1" }],
          payments: [{ paymentMethod: "CASH", amount: "10000" }],
        }),
      request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: walkInCustomerAId,
          items: [{ productId: scarceProductId, quantity: "1" }],
          payments: [{ paymentMethod: "CASH", amount: "10000" }],
        }),
    ]);

    const succeeded = raceResults.filter((r) => r.status === 201);
    const failed = raceResults.filter((r) => r.status === 422);
    expect(succeeded).toHaveLength(2);
    expect(failed).toHaveLength(1);
    expect(failed[0]?.body.code).toBe("INSUFFICIENT_STOCK");

    // Branch-scoped staff (Branch A2 only) blocked from Branch A1 operations (including Idempotency-Key replay!)
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .set("Idempotency-Key", directCheckoutIdemKey)
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: ledProductId, quantity: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "5000" }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/invoices/${directCheckoutInvoiceId}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        paymentMethod: "CASH",
        amount: "1000",
        allocations: [{ invoiceId: openArInvoiceA1Id, amount: "1000" }],
      })
      .expect(403);

    await request(app.getHttpServer())
      .get(`/api/v1/receipts/${directCheckoutBranchA1ReceiptId}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(403);
  });

  it("handles split-tender checkout, N:M allocations, overpayment double-spend lockstep, and cumulative payment reversal", async () => {
    // Split-tender checkout: CASH 6,000 + BANK_TRANSFER 4,000 = 10,000 on 2 PCS LED-12W
    const splitRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerAId,
        items: [{ productId: ledProductId, quantity: "2" }],
        payments: [
          { paymentMethod: "CASH", amount: "6000" },
          { paymentMethod: "BANK_TRANSFER", amount: "4000", referenceNo: "KBZ-SPLIT-01" },
        ],
      })
      .expect(201);
    expect(splitRes.body.payments).toHaveLength(2);
    expect(splitRes.body.invoice.paidTotal).toBe("10000.00");
    expect(splitRes.body.invoice.outstandingAmount).toBe("0.00");

    // Second open invoice for Customer A1 (20,000 unpaid)
    secondOpenInvoiceA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          items: [{ productId: ledProductId, quantity: "4" }],
        })
        .expect(201)
    ).body.invoice.id as string;

    // Customer A1 pays 45,000 -> allocates 40,000 to openArInvoiceA1Id leaving 5,000 OVERPAYMENT credit
    const overpayRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        paymentMethod: "BANK_TRANSFER",
        amount: "45000",
        referenceNo: "AYA-45000",
        allocations: [{ invoiceId: openArInvoiceA1Id, amount: "40000" }],
      })
      .expect(201);
    overpaymentSourcePaymentId = overpayRes.body.id as string;
    expect(overpayRes.body.unallocatedAmount).toBe("5000.00");

    // Partially allocate 1,500 from overpayment to secondOpenInvoiceA1Id -> leaves 3,500
    const alloc1Res = await request(app.getHttpServer())
      .post(`/api/v1/payments/${overpaymentSourcePaymentId}/allocate`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        allocations: [{ invoiceId: secondOpenInvoiceA1Id, amount: "1500" }],
      })
      .expect(200);
    expect(alloc1Res.body.unallocatedAmount).toBe("3500.00");

    // Spend the remaining 3,500 overpayment credit via a CREDIT_NOTE payment against secondOpenInvoiceA1Id
    const creditNotePayRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        paymentMethod: "CREDIT_NOTE",
        amount: "3500",
        allocations: [{ invoiceId: secondOpenInvoiceA1Id, amount: "3500" }],
      })
      .expect(201);
    const creditPayId = creditNotePayRes.body.id as string;

    // Anti-double-spend check: source payment unallocatedAmount is now 0, cannot re-allocate!
    const doubleSpend = await request(app.getHttpServer())
      .post(`/api/v1/payments/${overpaymentSourcePaymentId}/allocate`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        allocations: [{ invoiceId: secondOpenInvoiceA1Id, amount: "500" }],
      })
      .expect(422);
    expect(doubleSpend.body.code).toBe("PAYMENT_NO_UNALLOCATED_FUNDS");

    // Cannot reverse source payment while its overpayment credit is consumed by creditPayId -> 409
    const blockedRev = await request(app.getHttpServer())
      .post(`/api/v1/payments/${overpaymentSourcePaymentId}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Bank bounce" })
      .expect(409);
    expect(blockedRev.body.code).toBe("OVERPAYMENT_CREDIT_CONSUMED");

    // Reverse the dependent CREDIT_NOTE payment -> restores unallocated_amount & customer_credits to 3,500
    await request(app.getHttpServer())
      .post(`/api/v1/payments/${creditPayId}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Undo credit note usage" })
      .expect(200);

    // Do a SECOND allocation of 1,000 from overpaymentSourcePaymentId onto the SAME secondOpenInvoiceA1Id
    const alloc2Res = await request(app.getHttpServer())
      .post(`/api/v1/payments/${overpaymentSourcePaymentId}/allocate`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        allocations: [{ invoiceId: secondOpenInvoiceA1Id, amount: "1000" }],
      })
      .expect(200);
    expect(alloc2Res.body.unallocatedAmount).toBe("2500.00");

    // Now reverse source payment (reversing 40,000 on inv1 AND 1,500 + 1,000 = 2,500 cumulatively on inv2)
    const revSrc = await request(app.getHttpServer())
      .post(`/api/v1/payments/${overpaymentSourcePaymentId}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Check bounced" })
      .expect(200);
    expect(revSrc.body.status).toBe("REVERSED");

    const inv2After = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${secondOpenInvoiceA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(inv2After.body.paidTotal).toBe("0.00");
    expect(inv2After.body.outstandingAmount).toBe("20000.00");
  });

  it("enforces OBD-06 unpaid void vs paid sales return credit notes, archive restock, and OBD-01 currency lock", async () => {
    // Cashier cannot void invoices (no invoices.void permission) -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/invoices/${openArInvoiceA1Id}/void`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Void attempt by cashier" })
      .expect(403);

    // Paid invoice cannot be voided -> 409 PAID_INVOICE_REQUIRES_CREDIT_NOTE
    const paidVoidRes = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${discountedPaidInvoiceId}/void`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Wrongly trying to void paid invoice" })
      .expect(409);
    expect(paidVoidRes.body.code).toBe("PAID_INVOICE_REQUIRES_CREDIT_NOTE");

    // Unpaid invoice void by Manager succeeds & restocks inventory
    const voidRes = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${openArInvoiceA1Id}/void`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Customer cancelled order before pickup" })
      .expect(200);
    expect(voidRes.body.status).toBe("VOIDED");
    expect(voidRes.body.outstandingAmount).toBe("0.00");

    // Archive LED-12W before returning items on discountedPaidInvoiceId (proves RETURN_IN allows archived product!)
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${ledProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(200);

    // Return part 1 of discountedPaidInvoiceId (2 LEDs = 1 PCS + 1 PCS in two returns, and 4 + 6 MTR Wire)
    const ret1 = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: discountedPaidInvoiceId,
        reason: "Partial damaged batch 1",
        settlementType: "CREDIT_NOTE",
        items: [
          { invoiceItemId: discountedLedItemId, quantity: "1" },
          { invoiceItemId: discountedWireItemId, quantity: "4" },
        ],
      })
      .expect(201);

    expect(ret1.body.returnNumber).toMatch(/^SR-\d{4}-\d{5}$/);

    // Verify enriched GET /api/v1/sales-returns/:id stock fields & cross-tenant RLS isolation
    const ret1Detail = await request(app.getHttpServer())
      .get(`/api/v1/sales-returns/${ret1.body.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(ret1Detail.body.returnNumber).toBe(ret1.body.returnNumber);
    expect(ret1Detail.body.items).toHaveLength(2);
    expect(ret1Detail.body.items[0].descriptionSnapshot).toEqual(expect.any(String));
    expect(ret1Detail.body.items[0].soldQuantity).toEqual(expect.any(String));
    expect(ret1Detail.body.items[0].baseQuantity).toEqual(expect.any(String));
    expect(ret1Detail.body.items[0].currentBranchStockOnHand).toEqual(expect.any(String));

    await request(app.getHttpServer())
      .get(`/api/v1/sales-returns/${ret1.body.id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // Verify GET /api/v1/invoices sourceType & date range filters
    const liveSalesFiltered = await request(app.getHttpServer())
      .get("/api/v1/invoices?sourceType=LIVE_SALE&fromDate=2020-01-01&toDate=2099-12-31")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(liveSalesFiltered.body.data.length).toBeGreaterThan(0);
    expect(
      liveSalesFiltered.body.data.every(
        (inv: { readonly sourceType: string }) => inv.sourceType === "LIVE_SALE",
      ),
    ).toBe(true);

    const futureDateFiltered = await request(app.getHttpServer())
      .get("/api/v1/invoices?fromDate=2099-01-01&toDate=2099-12-31")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(futureDateFiltered.body.data).toHaveLength(0);

    // Return part 2 (remaining qty -> total 100% of invoice grandTotal 15,640 with zero rounding drift)
    const ret2 = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: discountedPaidInvoiceId,
        reason: "Partial damaged batch 2",
        settlementType: "CREDIT_NOTE",
        items: [
          { invoiceItemId: discountedLedItemId, quantity: "1" },
          { invoiceItemId: discountedWireItemId, quantity: "6" },
        ],
      })
      .expect(201);

    const invAfterReturns = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${discountedPaidInvoiceId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterReturns.body.returnedTotal).toBe("15640.00");
    expect(
      compareDecimal(ret1.body.totalRefundAmount, "0") > 0 &&
        compareDecimal(ret2.body.totalRefundAmount, "0") > 0,
    ).toBe(true);

    // Over-return rejected -> 422
    const overRet = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: discountedPaidInvoiceId,
        reason: "Excess",
        settlementType: "CREDIT_NOTE",
        items: [{ invoiceItemId: discountedLedItemId, quantity: "1" }],
      })
      .expect(422);
    expect(overRet.body.code).toBe("RETURN_QUANTITY_EXCEEDS_SOLD");
    expect(overRet.body.message).toContain(
      "Return quantity (1) exceeds remaining returnable quantity (0) for item",
    );
    expect(overRet.body.message).not.toContain(".0000");
    expect(overRet.body.message).not.toContain(discountedLedItemId);

    // Reversing payment whose funds back the refunded return fails -> 409 ALLOCATION_LOCKED_BY_RETURN
    const lockRev = await request(app.getHttpServer())
      .post(`/api/v1/payments/${discountedPaidPaymentId}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Cannot undo paid returned invoice funds" })
      .expect(409);
    expect(lockRev.body.code).toBe("ALLOCATION_LOCKED_BY_RETURN");

    // Customer A1 spends 5,000 of SALES_RETURN credit via CREDIT_NOTE payment on secondOpenInvoiceA1Id
    const spendReturnCredit = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: customerA1Id,
        paymentMethod: "CREDIT_NOTE",
        amount: "5000",
        allocations: [{ invoiceId: secondOpenInvoiceA1Id, amount: "5000" }],
      })
      .expect(201);
    expect(spendReturnCredit.body.paymentMethod).toBe("CREDIT_NOTE");
    invoiceForCreditSpendId = secondOpenInvoiceA1Id;

    // Seed Customer A2 invoice + payment and Tenant B invoice + payment for Pattern C non-vacuous RLS isolation check
    const invA2 = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: customerA2Id,
          items: [{ productId: wireProductId, unitId: mtrUnitId, quantity: "2" }],
          payments: [{ paymentMethod: "CASH", amount: "1680" }],
        })
        .expect(201)
    ).body.invoice.id as string;
    expect(invA2).toBeDefined();

    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchB1Id,
        customerId: customerB1Id,
        items: [{ productId: productBId, quantity: "1" }],
        payments: [{ paymentMethod: "CASH", amount: "4000" }],
      })
      .expect(201);

    // OBD-01: tenant currency & scale locked after financial history
    const lockCurrency = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [{ key: "finance.currency", value: { currency: "USD", scale: 2 } }],
      })
      .expect(422);
    expect(lockCurrency.body.code).toBe("CURRENCY_LOCKED");

    // Void window expiry check (invoices.void_window_hours = 0)
    const expInvId = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          items: [{ productId: wireProductId, unitId: mtrUnitId, quantity: "1" }],
        })
        .expect(201)
    ).body.invoice.id as string;

    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [{ key: "invoices.void_window_hours", value: { hours: 0 } }],
      })
      .expect(200);

    await new Promise((r) => setTimeout(r, 25));

    const expiredVoidRes = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${expInvId}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Outside window" })
      .expect(409);
    expect(expiredVoidRes.body.code).toBe("INVOICE_VOID_WINDOW_EXPIRED");

    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [{ key: "invoices.void_window_hours", value: { hours: 24 } }],
      })
      .expect(200);

    // Keep an active DRAFT invoice in Tenant A to verify MEDIUM-01 child reparenting trigger denial
    draftInvoiceForReparentingId = (
      await request(app.getHttpServer())
        .post("/api/v1/invoices")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          customerId: customerA1Id,
          items: [{ productId: wireProductId, unitId: mtrUnitId, quantity: "1" }],
        })
        .expect(201)
    ).body.id as string;
  });

  it("enforces cross-audience isolation and invalidates in-flight portal tokens, login, and refresh upon revocation", async () => {
    expect(invoiceForCreditSpendId).toBe(secondOpenInvoiceA1Id);
    expect(discountedPaidReceiptId).toBeTruthy();

    // Cross-audience isolation (ADR-0008): CUSTOMER JWT denied on staff endpoints; STAFF JWT denied on /portal/me
    await request(app.getHttpServer())
      .get("/api/v1/sales")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/invoices")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/payments")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/receipts")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .delete(`/api/v1/customers/${customerA1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(204);

    // Existing in-flight customer access token must immediately fail with 401
    await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${customerA1AccessToken}`)
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/auth/portal/login")
      .send({
        tenantCode: tenantADomainCode,
        phone: customerA1Phone,
        passcode: "482913",
      })
      .expect(401);

    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .send({ refreshToken: customerA1RefreshToken })
      .expect(401);
  });

  it("enforces fail-closed Pattern A & Pattern C RLS, composite FKs, and immutability triggers in PostgreSQL", async () => {
    const client = await pgPool.connect();

    async function expectTxPgError(
      setupSql: string | null,
      setupParams: unknown[],
      expectedCode: string,
      sql: string,
      params: unknown[] = [],
    ): Promise<void> {
      await client.query("BEGIN");
      try {
        if (setupSql) {
          await client.query(setupSql, setupParams);
        }
        await expect(client.query(sql, params)).rejects.toMatchObject({ code: expectedCode });
      } finally {
        await client.query("ROLLBACK");
      }
    }

    try {
      // 1. Fail-closed unset GUCs -> 0 rows across all 12 tables
      for (const table of ALL_M3_TABLES) {
        const res = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(res.rows[0]?.count)).toBe(0);
      }

      // 2. Tenant A STAFF sees >= 1 row on ALL 12 M3 tables; Tenant B STAFF sees 0 Tenant A rows
      for (const table of ALL_M3_TABLES) {
        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantAId],
        );
        const countA = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(countA.rows[0]?.count)).toBeGreaterThanOrEqual(1);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantBId],
        );
        const crossTenant = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table} WHERE tenant_id = $1`,
          [tenantAId],
        );
        expect(Number(crossTenant.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");
      }

      // 3. Pattern A vs Pattern C under Tenant A CUSTOMER context (Customer A1)
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true), set_config('app.current_customer_id', $2, true)",
        [tenantAId, customerA1Id],
      );

      // Pattern A: 0 rows for CUSTOMER
      for (const table of M3_PATTERN_A_TABLES) {
        const res = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(res.rows[0]?.count)).toBe(0);
      }

      // Pattern C: >= 1 rows ALL scoped strictly to Customer A1 (never Customer A2!)
      for (const table of M3_PATTERN_C_TABLES) {
        const res = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(res.rows[0]?.count)).toBeGreaterThanOrEqual(1);
      }

      const leakedCust2Invoices = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.invoices WHERE customer_id = $1",
        [customerA2Id],
      );
      expect(Number(leakedCust2Invoices.rows[0]?.count)).toBe(0);

      const leakedCust2Payments = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.payments WHERE customer_id = $1",
        [customerA2Id],
      );
      expect(Number(leakedCust2Payments.rows[0]?.count)).toBe(0);

      const leakedCust2Receipts = await client.query<{ count: string }>(
        "SELECT count(*)::text AS count FROM business.receipts WHERE customer_id = $1",
        [customerA2Id],
      );
      expect(Number(leakedCust2Receipts.rows[0]?.count)).toBe(0);
      await client.query("ROLLBACK");

      // CUSTOMER writes denied: INSERT fails with 42501 and UPDATE matches 0 rows (silent RLS filter)
      await expectTxPgError(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true), set_config('app.current_customer_id', $2, true)",
        [tenantAId, customerA1Id],
        "42501",
        `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, status, issued_at, subtotal, grand_total, outstanding_amount, created_by_id, updated_at)
         VALUES ($1, $2, $3, $4, 'DRAFT', now(), 100, 100, 100, $5, now())`,
        [uuidv7(), tenantAId, branchA1Id, customerA1Id, managerAUserId],
      );
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'CUSTOMER', true), set_config('app.current_customer_id', $2, true)",
        [tenantAId, customerA1Id],
      );
      const custUpdateRes = await client.query(
        "UPDATE business.invoices SET notes = 'hack' WHERE id = $1",
        [discountedPaidInvoiceId],
      );
      expect(custUpdateRes.rowCount).toBe(0);
      await client.query("ROLLBACK");

      // 4. Composite FK enforcement (23503): cross-customer payment allocation & cross-tenant invoice link
      await expectTxPgError(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
        "23503",
        `INSERT INTO business.payment_allocations (id, tenant_id, payment_id, invoice_id, customer_id, allocated_amount)
         VALUES ($1, $2, $3, $4, $5, 100.0000)`,
        [uuidv7(), tenantAId, discountedPaidPaymentId, secondOpenInvoiceA1Id, customerA2Id],
      );

      await expectTxPgError(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
        "23503",
        `INSERT INTO business.invoices (id, tenant_id, branch_id, customer_id, status, issued_at, subtotal, grand_total, outstanding_amount, created_by_id, updated_at)
         VALUES ($1, $2, $3, $4, 'DRAFT', now(), 100, 100, 100, $5, now())`,
        [uuidv7(), tenantAId, branchA1Id, customerB1Id, managerAUserId],
      );

      // 5. Immutability triggers & REVOKE (42501)
      const staffCtx =
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)";

      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.invoices SET grand_total = 1 WHERE id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.invoices SET notes = 'tamper' WHERE id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.invoices WHERE id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.invoice_items WHERE invoice_id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        `INSERT INTO business.invoice_items (id, tenant_id, invoice_id, product_id, description_snapshot, unit_id, quantity, conversion_factor, base_quantity, catalog_unit_price, actual_unit_price, line_total)
         VALUES ($1, $2, $3, $4, 'Tamper', $5, 1, 1, 1, 100, 100, 100)`,
        [uuidv7(), tenantAId, discountedPaidInvoiceId, ledProductId, pcsUnitId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.invoice_items SET quantity = 99 WHERE invoice_id = $1",
        [discountedPaidInvoiceId],
      );
      // MEDIUM-01: Reparenting finalized invoice items or discounts to a DRAFT invoice must fail with 42501
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.invoice_items SET invoice_id = $1 WHERE invoice_id = $2",
        [draftInvoiceForReparentingId, discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.invoice_discounts WHERE invoice_id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.invoice_discounts SET invoice_id = $1 WHERE invoice_id = $2",
        [draftInvoiceForReparentingId, discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.payments SET notes = 'tamper' WHERE id = $1",
        [discountedPaidPaymentId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        `INSERT INTO business.invoice_discounts (id, tenant_id, invoice_id, discount_type, discount_value, computed_amount, applied_by_id)
         VALUES ($1, $2, $3, 'FIXED', 10, 10, $4)`,
        [uuidv7(), tenantAId, discountedPaidInvoiceId, managerAUserId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.receipts SET amount = 1 WHERE id = $1",
        [discountedPaidReceiptId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.sales_returns WHERE invoice_id = $1",
        [discountedPaidInvoiceId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.sales_return_items WHERE tenant_id = $1",
        [tenantAId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.payments WHERE id = $1",
        [discountedPaidPaymentId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "DELETE FROM business.payment_allocations WHERE payment_id = $1",
        [discountedPaidPaymentId],
      );
      await expectTxPgError(
        staffCtx,
        [tenantAId],
        "42501",
        "UPDATE business.payment_allocations SET allocated_amount = 1 WHERE payment_id = $1",
        [discountedPaidPaymentId],
      );
    } finally {
      client.release();
    }
  });
});
