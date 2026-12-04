import { randomUUID } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { compareDecimal } from "@retail-erp/shared-utils";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { toBusinessDate } from "../src/common/domain/business-date.js";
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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 3 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 3 — Daily Closing, Reconciliation, Period Lock, Reopen & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;
  const runSuffix = `p3-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;
  const todayYangon = toBusinessDate(new Date(), "Asia/Yangon");

  let tenantAId = "";
  let tenantADomainCode = "";
  let ownerAToken = "";
  let ownerBToken = "";
  let managerAToken = "";
  let managerAMembershipId = "";
  let cashier1Token = "";
  let cashier1MembershipId = "";
  let cashier2Token = "";
  let cashier2MembershipId = "";
  let cashier1PinToken = "";
  let cashier2PinToken = "";

  let branchA1Id = "";
  let pcsUnitId = "";
  let productId = "";
  let walkInCustomerId = "";
  let creditCustomerId = "";
  let supplierId = "";
  let purchaseId = "";
  let expenseCategoryId = "";

  let drawer1Id = "";
  let terminal1Id = "";
  let terminal1DeviceToken = "";

  let session1Id = "";
  let session2Id = "";
  let sale1InvoiceId = "";
  let sale1FirstItemId = "";
  let creditInvoiceId = "";
  let unpaidVoidTargetInvoiceId = "";
  let collectionPaymentId = "";
  let expense1Id = "";
  let dailyClosingId = "";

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
    const platformToken = platformLogin.body.accessToken as string;

    const ownerAEmail = `p3-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p3-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p3-alpha-${runSuffix}`,
        name: `Alpha P3 Shop ${runSuffix}`,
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
    tenantAId = createARes.body.id as string;
    tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p3-beta-${runSuffix}`,
        name: `Beta P3 Shop ${runSuffix}`,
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

    branchA1Id = (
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

    const managerEmail = `p3-mgr-${runSuffix}@example.local`;
    const cashier1Email = `p3-cash1-${runSuffix}@example.local`;
    const cashier2Email = `p3-cash2-${runSuffix}@example.local`;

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

    cashier1MembershipId = (
      await request(app.getHttpServer())
        .post("/api/v1/users")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          email: cashier1Email,
          fullName: "Senior Cashier One",
          password: "StaffPassword#2026!",
          roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
        })
        .expect(201)
    ).body.membershipId as string;

    cashier2MembershipId = (
      await request(app.getHttpServer())
        .post("/api/v1/users")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          email: cashier2Email,
          fullName: "Junior Cashier Two",
          password: "StaffPassword#2026!",
          roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
        })
        .expect(201)
    ).body.membershipId as string;

    managerAToken = (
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

    cashier1Token = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashier1Email,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    cashier2Token = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: cashier2Email,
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
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${cashier1Token}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "482910" })
      .expect(200);
    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${cashier2Token}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "591738" })
      .expect(200);

    drawer1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ branchId: branchA1Id, code: "COUNTER-1", name: "Main Shop Counter" })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .get("/api/v1/cash/drawers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    const termRes = await request(app.getHttpServer())
      .post("/api/v1/pos/terminals")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Shop Tablet #1", branchId: branchA1Id, cashDrawerId: drawer1Id })
      .expect(201);
    terminal1Id = termRes.body.terminal.id as string;
    terminal1DeviceToken = termRes.body.deviceToken as string;

    cashier1PinToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/pin-login")
        .send({
          domainCode: tenantADomainCode,
          terminalId: terminal1Id,
          deviceToken: terminal1DeviceToken,
          membershipId: cashier1MembershipId,
          pin: "482910",
        })
        .expect(200)
    ).body.accessToken as string;

    cashier2PinToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/pin-login")
        .send({
          domainCode: tenantADomainCode,
          terminalId: terminal1Id,
          deviceToken: terminal1DeviceToken,
          membershipId: cashier2MembershipId,
          pin: "591738",
        })
        .expect(200)
    ).body.accessToken as string;

    const units = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;

    productId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `P3-LED-${runSuffix}`,
          name: "LED Bulb 18W",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "10000.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId,
        reasonCode: "OPENING",
        quantityDelta: "100.0",
        unitCost: "6000.0000",
      })
      .expect(201);

    const customers = (
      await request(app.getHttpServer())
        .get("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body.data as Array<{ id: string; isWalkIn: boolean }>;
    walkInCustomerId = customers.find((c) => c.isWalkIn)!.id;

    creditCustomerId = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `C-${runSuffix}`,
          name: "Ko Kyaw Electrical",
          phone: `0978${Math.floor(1000000 + Math.random() * 8999999)}`,
          creditLimit: "500000.00",
        })
        .expect(201)
    ).body.id as string;

    supplierId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ code: `SUP-${runSuffix}`, name: "Yangon Wire Factory", paymentTermsDays: 30 })
        .expect(201)
    ).body.id as string;

    purchaseId = (
      await request(app.getHttpServer())
        .post("/api/v1/purchases")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          supplierId,
          items: [{ productId, orderedQuantity: "10", unitCost: "5000.00" }],
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchaseId}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);

    expenseCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: `Shop Misc ${runSuffix}`, isActive: true })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await platformPool
      ?.query(
        "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
      )
      .catch(() => undefined);
    await platformPool?.end();
    await pgPool.end();
    await app.close();
  });

  it("1. Simulates a full trading day with handover & variance and verifies preview blocks while a shift is OPEN", async () => {
    // Session 1 (Cashier 1): 200,000 opening float
    session1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cashier-sessions/open")
        .set("Authorization", `Bearer ${cashier1PinToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          cashDrawerId: drawer1Id,
          openingFloatAmount: "200000",
        })
        .expect(201)
    ).body.id as string;

    // Sale 1: 50,000 CASH
    const s1 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId, unitId: pcsUnitId, quantity: "5" }],
        payments: [{ paymentMethod: "CASH", amount: "50000" }],
      })
      .expect(201);
    sale1InvoiceId = s1.body.invoice.id as string;
    sale1FirstItemId = s1.body.invoice.items[0].id as string;

    // Sale 2: 30,000 MMQR
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId, unitId: pcsUnitId, quantity: "3" }],
        payments: [{ paymentMethod: "MMQR", amount: "30000", referenceNo: "MMQR-P3-1" }],
      })
      .expect(201);

    // Sale 3: 20,000 KPAY
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId, unitId: pcsUnitId, quantity: "2" }],
        payments: [{ paymentMethod: "KPAY", amount: "20000", referenceNo: "KPAY-P3-1" }],
      })
      .expect(201);

    // Sale 4: 50,000 - 2,000 (4%) fixed discount = 48,000 credit sale
    const s4 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: creditCustomerId,
        channel: "POS",
        invoiceDiscount: {
          discountType: "FIXED",
          discountValue: "2000",
          reason: "Regular customer discount",
        },
        items: [{ productId, unitId: pcsUnitId, quantity: "5" }],
        payments: [],
      })
      .expect(201);
    creditInvoiceId = s4.body.invoice.id as string;

    // Unpaid invoice kept around for void period-lock test
    unpaidVoidTargetInvoiceId = (
      await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${cashier1PinToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: creditCustomerId,
          channel: "POS",
          items: [{ productId, unitId: pcsUnitId, quantity: "1" }],
          payments: [],
        })
        .expect(201)
    ).body.invoice.id as string;

    // Collection: 15,000 CASH on creditInvoiceId
    collectionPaymentId = (
      await request(app.getHttpServer())
        .post("/api/v1/payments")
        .set("Authorization", `Bearer ${cashier1PinToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          customerId: creditCustomerId,
          paymentMethod: "CASH",
          amount: "15000",
          allocations: [{ invoiceId: creditInvoiceId, amount: "15000" }],
        })
        .expect(201)
    ).body.id as string;

    // Expense 1: 10,000 CASH (drawer)
    expense1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/expenses")
        .set("Authorization", `Bearer ${cashier1PinToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          categoryId: expenseCategoryId,
          paymentMethod: "CASH",
          amount: "10000",
          incurredAt: new Date().toISOString(),
          description: "Delivery motorcycle fuel",
        })
        .expect(201)
    ).body.id as string;

    // Expense 2: 5,000 KPAY (not in cash drawer)
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expenseCategoryId,
        paymentMethod: "KPAY",
        amount: "5000",
        incurredAt: new Date().toISOString(),
        description: "Shop internet top-up",
      })
      .expect(201);

    // Off-drawer Supplier Payment by Owner: 25,000 CASH (recorded in daily report, separated from drawer)
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchaseId}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ paymentMethod: "CASH", amount: "25000" })
      .expect(201);

    // Cash Drop 50,000 on Session 1 with Manager PIN approval
    const dropApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .send({
        action: "CASH_DROP",
        branchId: branchA1Id,
        binding: { cashierSessionId: session1Id, amount: "50000" },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Mid-day cash drop to safe",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/cash-movements`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        type: "CASH_DROP",
        amount: "50000",
        reason: "Mid-day safe deposit",
        approvalToken: dropApproval.body.approvalToken as string,
      })
      .expect(201);

    // Close Session 1 (HANDOVER): expected = 200,000 + 50,000 + 15,000 - 10,000 - 50,000 = 205,000.
    // Count 203,000 -> variance -2,000
    const close1 = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/close`)
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "HANDOVER",
        actualClosingCash: "203000",
        varianceReason: "Torn 2,000 notes shortfall at shift handover",
      })
      .expect(200);
    expect(close1.body.cashVariance).toBe("-2000.00");

    // Session 2 (Cashier 2): accepts handover counting 203,000 exact
    session2Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cashier-sessions/open")
        .set("Authorization", `Bearer ${cashier2PinToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchA1Id,
          cashDrawerId: drawer1Id,
          handoverFromSessionId: session1Id,
          openingFloatAmount: "203000",
        })
        .expect(201)
    ).body.id as string;

    // Sale 5 (Cashier 2): 30,000 CASH
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier2PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId, unitId: pcsUnitId, quantity: "3" }],
        payments: [{ paymentMethod: "CASH", amount: "30000" }],
      })
      .expect(201);

    // Return 1 pc (10,000) CASH_REFUND on Sale 1 while Session 2 is active
    const retItems = [{ invoiceItemId: sale1FirstItemId, quantity: "1" }];
    const itemsHash = computeSalesReturnItemsHash(retItems);
    const retApproval = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashier2PinToken}`)
      .send({
        action: "SALES_RETURN",
        branchId: branchA1Id,
        binding: { invoiceId: sale1InvoiceId, itemsHash },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Customer swapped bulb wattage",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${cashier2PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", retApproval.body.approvalToken as string)
      .send({
        invoiceId: sale1InvoiceId,
        reason: "Returned 1 bulb",
        settlementType: "CASH_REFUND",
        refundPaymentMethod: "CASH",
        items: retItems,
      })
      .expect(201);

    // Preview while Session 2 is OPEN: cannot confirm, opening float not double-counted
    const previewOpen = await request(app.getHttpServer())
      .get(`/api/v1/daily-closings/preview?branchId=${branchA1Id}&businessDate=${todayYangon}`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(previewOpen.body.status).toBe("OPEN");
    expect(previewOpen.body.canConfirm).toBe(false);
    expect(previewOpen.body.blockingReasons).toContain("OPEN_CASHIER_SESSIONS_EXIST");
    expect(compareDecimal(previewOpen.body.metrics.openingCashTotal, "200000")).toBe(0);
    expect(previewOpen.body.metrics.actualClosingCash).toBeNull();
    expect(previewOpen.body.metrics.cashVariance).toBeNull();

    // Confirm while OPEN must fail with 409 OPEN_CASHIER_SESSIONS_EXIST
    const confirmBlocked = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: todayYangon, notes: "Premature confirm" })
      .expect(409);
    expect(confirmBlocked.body.code).toBe("OPEN_CASHIER_SESSIONS_EXIST");

    // Close Session 2 (END_OF_DAY): expected = 203,000 + 30,000 - 10,000 = 223,000 exact
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session2Id}/close`)
      .set("Authorization", `Bearer ${cashier2PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "END_OF_DAY",
        actualClosingCash: "223000",
      })
      .expect(200);

    // Preview before manager approves Session 1's -2,000 variance: blocked by UNAPPROVED_VARIANCE_SESSIONS_EXIST
    const previewUnapproved = await request(app.getHttpServer())
      .get(`/api/v1/daily-closings/preview?branchId=${branchA1Id}&businessDate=${todayYangon}`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(previewUnapproved.body.canConfirm).toBe(false);
    expect(previewUnapproved.body.blockingReasons).toContain("UNAPPROVED_VARIANCE_SESSIONS_EXIST");

    const confirmUnapproved = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: todayYangon, notes: "Before variance review" })
      .expect(409);
    expect(confirmUnapproved.body.code).toBe("UNAPPROVED_VARIANCE_SESSIONS_EXIST");

    // Manager reviews Session 1 variance
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "APPROVED", notes: "Verified -2,000 MMK torn note variance" })
      .expect(200);

    // Preview after variance review: check every financial figure and canConfirm === true
    const previewClosed = await request(app.getHttpServer())
      .get(`/api/v1/daily-closings/preview?branchId=${branchA1Id}&businessDate=${todayYangon}`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    const m = previewClosed.body.metrics;
    expect(previewClosed.body.canConfirm).toBe(true);
    expect(previewClosed.body.warnings).toContain("VARIANCE_REQUIRES_NOTES");
    // Sales: 50k + 30k + 20k + 48k + 10k (void target) + 30k = 188k; creditSales = 48k + 10k = 58k
    expect(compareDecimal(m.totalSales, "188000")).toBe(0);
    expect(compareDecimal(m.cashSales, "80000")).toBe(0);
    expect(compareDecimal(m.mmqrSales, "30000")).toBe(0);
    expect(compareDecimal(m.kpaySales, "20000")).toBe(0);
    expect(compareDecimal(m.creditSales, "58000")).toBe(0);
    expect(compareDecimal(m.discountsTotal, "2000")).toBe(0);
    expect(compareDecimal(m.customerCollections, "15000")).toBe(0);
    expect(compareDecimal(m.customerCashCollections, "15000")).toBe(0);
    expect(compareDecimal(m.refundsTotal, "10000")).toBe(0);
    expect(compareDecimal(m.cashRefundsTotal, "10000")).toBe(0);
    expect(compareDecimal(m.expensesTotal, "15000")).toBe(0);
    expect(compareDecimal(m.cashExpensesDrawer, "10000")).toBe(0);
    expect(compareDecimal(m.supplierPaymentsTotal, "25000")).toBe(0);
    expect(compareDecimal(m.cashSupplierPaymentsOffDrawer, "25000")).toBe(0);
    expect(compareDecimal(m.openingCashTotal, "200000")).toBe(0);
    expect(compareDecimal(m.drawerCashInTotal, "95000")).toBe(0);
    expect(compareDecimal(m.drawerCashOutTotal, "70000")).toBe(0);
    expect(compareDecimal(m.expectedClosingCash, "225000")).toBe(0);
    expect(compareDecimal(m.actualClosingCash, "223000")).toBe(0);
    expect(compareDecimal(m.cashVariance, "-2000")).toBe(0);
    expect(previewClosed.body.cashierSummaries).toHaveLength(2);
    expect(
      (m.nonCashReconciliation as Array<{ paymentMethod: string }>).some(
        (x) => x.paymentMethod === "CASH",
      ),
    ).toBe(false);
  }, 20_000);

  it("2. Confirms daily closing, enforces password session & variance notes, and locks the business date across all financial modules", async () => {
    // Future date rejected
    await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: "2099-01-01" })
      .expect(422);

    // POS_PIN session cannot confirm daily closing (403)
    const ownerPinToken = (
      await (async () => {
        await request(app.getHttpServer())
          .put("/api/v1/users/me/pos-pin")
          .set("Authorization", `Bearer ${ownerAToken}`)
          .send({ currentPassword: "TenantPassword#2026!", pin: "258014" })
          .expect(200);
        const ownerMembershipId = (
          await request(app.getHttpServer())
            .post("/api/v1/auth/staff/pin-roster")
            .send({
              domainCode: tenantADomainCode,
              terminalId: terminal1Id,
              deviceToken: terminal1DeviceToken,
            })
            .expect(200)
        ).body.find((r: { displayName: string }) => r.displayName === "Alpha Owner")
          .membershipId as string;
        return request(app.getHttpServer())
          .post("/api/v1/auth/staff/pin-login")
          .send({
            domainCode: tenantADomainCode,
            terminalId: terminal1Id,
            deviceToken: terminal1DeviceToken,
            membershipId: ownerMembershipId,
            pin: "258014",
          })
          .expect(200);
      })()
    ).body.accessToken as string;

    await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${ownerPinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: todayYangon, notes: "POS PIN attempt" })
      .expect(403);

    // Variance != 0 without notes rejected (422 CLOSING_VARIANCE_NOTES_REQUIRED)
    const missingNotes = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: todayYangon })
      .expect(422);
    expect(missingNotes.body.code).toBe("CLOSING_VARIANCE_NOTES_REQUIRED");

    // Confirm succeeds with explanation notes
    const confirmRes = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        businessDate: todayYangon,
        notes: "Reviewed -2,000 MMK shift 1 handover shortfall",
      })
      .expect(201);
    dailyClosingId = confirmRes.body.id as string;
    expect(confirmRes.body.closingNumber).toMatch(/^DC-/);
    expect(confirmRes.body.status).toBe("CONFIRMED");
    expect(confirmRes.body.snapshots).toHaveLength(1);
    expect(compareDecimal(confirmRes.body.cashVariance, "-2000")).toBe(0);

    // Duplicate confirm returns 409 DAILY_CLOSING_ALREADY_CONFIRMED
    const dupConfirm = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ branchId: branchA1Id, businessDate: todayYangon, notes: "Second confirm" })
      .expect(409);
    expect(dupConfirm.body.code).toBe("DAILY_CLOSING_ALREADY_CONFIRMED");

    // PERIOD LOCK ASSERTIONS (409 BUSINESS_DATE_CLOSED across all financial endpoints)
    const checkoutLocked = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInCustomerId,
        channel: "POS",
        items: [{ productId, unitId: pcsUnitId, quantity: "1" }],
        payments: [{ paymentMethod: "MMQR", amount: "10000" }],
      })
      .expect(409);
    expect(checkoutLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const voidLocked = await request(app.getHttpServer())
      .post(`/api/v1/invoices/${unpaidVoidTargetInvoiceId}/void`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Void after daily closing" })
      .expect(409);
    expect(voidLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const payLocked = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: creditCustomerId,
        paymentMethod: "KPAY",
        amount: "5000",
      })
      .expect(409);
    expect(payLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const revLocked = await request(app.getHttpServer())
      .post(`/api/v1/payments/${collectionPaymentId}/reverse`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Reverse after closing" })
      .expect(409);
    expect(revLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const expCreateLocked = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expenseCategoryId,
        paymentMethod: "CASH",
        amount: "2000",
        incurredAt: new Date().toISOString(),
      })
      .expect(409);
    expect(expCreateLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const expVoidLocked = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${expense1Id}/void`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Void expense after closing" })
      .expect(409);
    expect(expVoidLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const supPayLocked = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${purchaseId}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ paymentMethod: "CASH", amount: "10000" })
      .expect(409);
    expect(supPayLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const sessionOpenLocked = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashier1PinToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawer1Id,
        openingFloatAmount: "10000",
      })
      .expect(409);
    expect(sessionOpenLocked.body.code).toBe("BUSINESS_DATE_CLOSED");

    const correctionLocked = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session1Id}/closing-corrections`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({
        reason: "Correction blocked while day closed",
        actualClosingCash: "205000",
      })
      .expect(409);
    expect(correctionLocked.body.code).toBe("BUSINESS_DATE_CLOSED");
  }, 20_000);

  it("3. Supports controlled reopen & re-confirm with immutable audit snapshots and cross-tenant RLS isolation", async () => {
    // Cashier cannot reopen (403)
    await request(app.getHttpServer())
      .post(`/api/v1/daily-closings/${dailyClosingId}/reopen`)
      .set("Authorization", `Bearer ${cashier1Token}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Cashier unauthorized reopen" })
      .expect(403);

    // Short reason rejected (400)
    await request(app.getHttpServer())
      .post(`/api/v1/daily-closings/${dailyClosingId}/reopen`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "abc" })
      .expect(400);

    // Owner reopens with valid reason
    const reopenRes = await request(app.getHttpServer())
      .post(`/api/v1/daily-closings/${dailyClosingId}/reopen`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Need to post late KPay supplier expense before final lock" })
      .expect(200);
    expect(reopenRes.body.status).toBe("REOPENED");
    expect(reopenRes.body.reopenCount).toBe(1);
    expect(reopenRes.body.snapshots).toHaveLength(2);
    expect(reopenRes.body.snapshots[0].action).toBe("REOPENED");

    // Post-reopen mutation succeeds (record late 3,000 KPAY expense)
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expenseCategoryId,
        paymentMethod: "KPAY",
        amount: "3000",
        incurredAt: new Date().toISOString(),
        description: "Late evening courier fee",
      })
      .expect(201);

    // Re-confirm updates metrics cleanly and appends snapshot v3
    const reconfirmRes = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        businessDate: todayYangon,
        notes: "Re-confirmed after posting late courier fee; -2,000 handover variance acknowledged",
      })
      .expect(201);
    expect(reconfirmRes.body.status).toBe("CONFIRMED");
    expect(reconfirmRes.body.reopenCount).toBe(1);
    expect(compareDecimal(reconfirmRes.body.expensesTotal, "18000")).toBe(0);
    expect(reconfirmRes.body.snapshots).toHaveLength(3);
    expect(reconfirmRes.body.snapshots[0].snapshotVersion).toBe(3);

    // Period lock re-engages after re-confirm
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: expenseCategoryId,
        paymentMethod: "KPAY",
        amount: "1000",
        incurredAt: new Date().toISOString(),
      })
      .expect(409);

    // Cross-tenant RLS isolation: Tenant B sees empty list and 404 detail
    const tenantBList = await request(app.getHttpServer())
      .get("/api/v1/daily-closings")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBList.body.data).toEqual([]);

    await request(app.getHttpServer())
      .get(`/api/v1/daily-closings/${dailyClosingId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // Database-level immutability check using runtime role retail_erp_app
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantAId]);
      await client.query("SELECT set_config('app.actor_type', 'STAFF', true)");

      await expect(
        client.query(`DELETE FROM "business"."daily_closings" WHERE id = $1::uuid`, [
          dailyClosingId,
        ]),
      ).rejects.toThrow();

      await expect(
        client.query(
          `UPDATE "business"."daily_closing_snapshots" SET reason = 'tampered' WHERE daily_closing_id = $1::uuid`,
          [dailyClosingId],
        ),
      ).rejects.toThrow();

      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("4. Blocks daily closing confirmation when any session is REJECTED until corrected and re-reviewed", async () => {
    await request(app.getHttpServer())
      .post(`/api/v1/daily-closings/${dailyClosingId}/reopen`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Reopen to verify rejected cashier closing gate" })
      .expect(200);

    const rejectedRes = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session2Id}/review`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ decision: "REJECTED", notes: "Verify physical drawer slip before final close" })
      .expect(200);
    expect(rejectedRes.body.status).toBe("REJECTED");

    const blockedPreview = await request(app.getHttpServer())
      .get(`/api/v1/daily-closings/preview?branchId=${branchA1Id}&businessDate=${todayYangon}`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(blockedPreview.body.canConfirm).toBe(false);
    expect(blockedPreview.body.blockingReasons).toContain("REJECTED_CASHIER_SESSIONS_EXIST");
    expect(blockedPreview.body.metrics.rejectedSessionCount).toBe(1);

    const confirmRejectedBlocked = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        businessDate: todayYangon,
        notes: "Should block while REJECTED session exists",
      })
      .expect(409);
    expect(confirmRejectedBlocked.body.code).toBe("REJECTED_CASHIER_SESSIONS_EXIST");

    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session2Id}/closing-corrections`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({
        actualClosingCash: "223000",
        reason: "Slip verified and count confirmed accurate",
      })
      .expect(200);

    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${session2Id}/review`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ decision: "APPROVED", notes: "Re-reviewed after correction" })
      .expect(200);

    const finalConfirm = await request(app.getHttpServer())
      .post("/api/v1/daily-closings/confirm")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        businessDate: todayYangon,
        notes: "Final re-confirm after resolving rejected session",
      })
      .expect(201);
    expect(finalConfirm.body.status).toBe("CONFIRMED");
  });
});
