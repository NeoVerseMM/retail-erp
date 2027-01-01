import { randomUUID } from "node:crypto";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "./test-env.js";

const { businessDatabaseUrl: RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "accounting-general-ledger.rls",
);

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("ADR-0024 — Double-Entry General Ledger, Auto-Postings, Financial Statements & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `gl-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let ownerAToken = "";
  let ownerBToken = "";
  let tenantAId = "";
  let branchAId = "";
  let pcsUnitId = "";
  let productId = "";
  let walkInCustomerId = "";
  let supplierId = "";
  let expenseCategoryId = "";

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

    const ownerAEmail = `gl-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `gl-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `gl-alpha-${runSuffix}`,
        name: `Alpha GL Shop ${runSuffix}`,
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
    const tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `gl-beta-${runSuffix}`,
        name: `Beta GL Shop ${runSuffix}`,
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

    const branchesRes = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchAId = branchesRes.body.data[0].id as string;

    const unitsRes = await request(app.getHttpServer())
      .get("/api/v1/units")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const unitList = (Array.isArray(unitsRes.body) ? unitsRes.body : unitsRes.body.data) as Array<{
      id: string;
      code: string;
    }>;
    pcsUnitId = unitList.find((u) => u.code === "PCS")!.id;

    const custRes = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInCustomerId = (custRes.body.data as Array<{ id: string; isWalkIn: boolean }>).find(
      (c) => c.isWalkIn,
    )!.id;

    const prodRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: `GL-SKU-${runSuffix}`,
        name: "LED Panel 18W",
        baseUnitId: pcsUnitId,
        defaultSellingPrice: "15000.00",
        reorderLevel: "5.0000",
      })
      .expect(201);
    productId = prodRes.body.id as string;

    const supRes = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: `SUP-${runSuffix.slice(-6).toUpperCase()}`,
        name: "Yangon Electrical Supply",
      })
      .expect(201);
    supplierId = supRes.body.id as string;

    const catRes = await request(app.getHttpServer())
      .post("/api/v1/expense-categories")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Shop Rent" })
      .expect(201);
    expenseCategoryId = catRes.body.id as string;
  }, 60_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
  });

  it("auto-provisions COA, posts automatic double-entry journals across ERP operations, reconciles Trial Balance / Balance Sheet / Cash Flow, and enforces RLS + immutability", async () => {
    // 1. Default COA auto-provisioned with 16 canonical accounts (including 5300 Cash Over & Short)
    const coaRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/accounts")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const accounts = coaRes.body.data as Array<{ id: string; code: string; isSystem: boolean }>;
    expect(accounts.length).toBeGreaterThanOrEqual(16);
    expect(accounts.some((a) => a.code === "5300")).toBe(true);

    const cashAccount = accounts.find((a) => a.code === "1010")!;
    const equityAccount = accounts.find((a) => a.code === "3000")!;
    expect(cashAccount).toBeDefined();
    expect(equityAccount).toBeDefined();

    // System account deactivation rejected
    await request(app.getHttpServer())
      .patch(`/api/v1/accounting/accounts/${cashAccount.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(409);

    // Custom account creation succeeds
    const customAccRes = await request(app.getHttpServer())
      .post("/api/v1/accounting/accounts")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        code: "1500",
        name: "Store Fixtures & Shelving",
        accountType: "ASSET",
        cashFlowCategory: "INVESTING",
      })
      .expect(201);
    const customAccountId = customAccRes.body.id as string;

    // 2. Manual Journal: Owner injects 1,000,000 Cash (Financing inflow)
    const manualJeRes = await request(app.getHttpServer())
      .post("/api/v1/accounting/journal-entries")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-cap-${randomUUID()}`)
      .send({
        branchId: branchAId,
        memo: "Owner initial cash capital",
        lines: [
          { accountId: cashAccount.id, debit: "1000000.00", description: "Cash deposit" },
          { accountId: equityAccount.id, credit: "1000000.00", description: "Owner equity" },
        ],
      })
      .expect(201);
    const capitalJeId = manualJeRes.body.id as string;
    expect(manualJeRes.body.totalDebit).toBe("1000000.00");

    // 3. Purchase PO -> Approve -> Receive GRN (10 PCS @ 10,000 = 100,000 Dr Inventory / Cr AP)
    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        supplierId,
        items: [{ productId, unitId: pcsUnitId, orderedQuantity: "10", unitCost: "10000" }],
      })
      .expect(201);
    const poId = poRes.body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-grn-${randomUUID()}`)
      .send({})
      .expect(200);

    // 4. Pay Supplier 40,000 Cash (Dr AP 40,000 / Cr Cash 40,000)
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poId}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-pay-sup-${randomUUID()}`)
      .send({
        paymentMethod: "CASH",
        amount: "40000",
      })
      .expect(201);

    // 5. Sale Checkout: Sell 4 PCS @ 15,000 = 60,000 Cash (COGS = 4 * 10,000 = 40,000)
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-pos-${randomUUID()}`)
      .send({
        branchId: branchAId,
        customerId: walkInCustomerId,
        channel: "BACKOFFICE",
        items: [{ productId, unitId: pcsUnitId, quantity: "4" }],
        payments: [{ paymentMethod: "CASH", amount: "60000" }],
      })
      .expect(201);

    // 6. Operating Expense: 15,000 Cash -> then Void another 5,000 Cash expense
    const nowIso = new Date().toISOString();
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-exp1-${randomUUID()}`)
      .send({
        branchId: branchAId,
        categoryId: expenseCategoryId,
        paymentMethod: "CASH",
        amount: "15000",
        incurredAt: nowIso,
        description: "Electricity bill",
      })
      .expect(201);

    const voidExpRes = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-exp2-${randomUUID()}`)
      .send({
        branchId: branchAId,
        categoryId: expenseCategoryId,
        paymentMethod: "CASH",
        amount: "5000",
        incurredAt: nowIso,
        description: "Duplicate entry to void",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${voidExpRes.body.id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-exp2-void-${randomUUID()}`)
      .send({ reason: "Entered twice" })
      .expect(200);

    // 7. Manual Journal + Reversal (buy 50,000 shelving, then reverse it)
    const shelvingJeRes = await request(app.getHttpServer())
      .post("/api/v1/accounting/journal-entries")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-shv-${randomUUID()}`)
      .send({
        branchId: branchAId,
        memo: "Shelving purchase test",
        lines: [
          { accountId: customAccountId, debit: "50000.00" },
          { accountId: cashAccount.id, credit: "50000.00" },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/accounting/journal-entries/${shelvingJeRes.body.id}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `gl-shv-rev-${randomUUID()}`)
      .send({ reason: "Cancelled fixture order" })
      .expect(201);

    // 8. Verify Trial Balance, Balance Sheet, Cash Flow, and Account Ledger!
    // Expected Balances:
    //   Cash (1010) = 1,000,000 - 40,000 + 60,000 - 15,000 = 1,005,000.00
    //   Inventory (1200) = 100,000 - 40,000 = 60,000.00
    //   Total Assets = 1,065,000.00
    //   AP (2000) = 100,000 - 40,000 = 60,000.00
    //   Equity (3000) = 1,000,000.00
    //   Net Income = 60,000 Revenue - 40,000 COGS - 15,000 Expense = 5,000.00
    //   Total Liabilities + Equity = 60,000 + 1,005,000 = 1,065,000.00!
    const tbRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/trial-balance")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(tbRes.body.isBalanced).toBe(true);
    expect(tbRes.body.totalEndingDebit).toBe(tbRes.body.totalEndingCredit);

    const bsRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/balance-sheet")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(bsRes.body.isBalanced).toBe(true);
    expect(bsRes.body.totalAssets).toBe("1065000.00");
    expect(bsRes.body.totalLiabilities).toBe("60000.00");
    expect(bsRes.body.currentPeriodNetIncome).toBe("5000.00");
    expect(bsRes.body.totalEquity).toBe("1005000.00");
    expect(bsRes.body.totalLiabilitiesAndEquity).toBe("1065000.00");

    const cfRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/cash-flow")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cfRes.body.isReconciled).toBe(true);
    expect(cfRes.body.openingCashBalance).toBe("0.00");
    expect(cfRes.body.netFinancingCashFlow).toBe("1000000.00");
    expect(cfRes.body.netOperatingCashFlow).toBe("5000.00");
    expect(cfRes.body.netInvestingCashFlow).toBe("0.00");
    expect(cfRes.body.closingCashBalance).toBe("1005000.00");
    expect(cfRes.body.actualEndingCashBalance).toBe("1005000.00");

    const ledgerRes = await request(app.getHttpServer())
      .get(`/api/v1/accounting/accounts/${cashAccount.id}/ledger`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(ledgerRes.body.closingBalance).toBe("1005000.00");
    expect(ledgerRes.body.data.length).toBeGreaterThanOrEqual(5);

    // 9. Cross-Tenant Isolation (Tenant B cannot see Tenant A's journal entries or custom account)
    await request(app.getHttpServer())
      .get(`/api/v1/accounting/journal-entries/${capitalJeId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/accounting/accounts/${customAccountId}/ledger`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    const tenantBBsRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/balance-sheet")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBBsRes.body.totalAssets).toBe("0.00");

    // 10. Direct PostgreSQL RLS & Immutability verification via retail_erp_app (NOBYPASSRLS)
    const client = await pgPool.connect();
    try {
      // Unset tenant context fails closed (0 rows)
      const unsetRes = await client.query<{ count: string }>(
        `SELECT COUNT(*)::text AS count FROM "business"."journal_entries"`,
      );
      expect(unsetRes.rows[0]?.count).toBe("0");

      // Under Tenant A STAFF context, attempting DELETE or UPDATE on journal_lines or financial fields on journal_entries must fail
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      await expect(
        client.query(`DELETE FROM "business"."journal_lines" WHERE "journal_entry_id" = $1::uuid`, [
          capitalJeId,
        ]),
      ).rejects.toThrow();
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      await expect(
        client.query(
          `UPDATE "business"."journal_entries" SET "memo" = 'Tampered' WHERE "id" = $1::uuid`,
          [capitalJeId],
        ),
      ).rejects.toThrow(/immutable/i);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }, 60_000);

  it("posts GL entries for cash drops and drawer variance, enforces drawer deactivation guard, and converts unacknowledged HANDOVER to END_OF_DAY under PostgreSQL trigger", async () => {
    // Save cash.operations policy
    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [
          {
            key: "cash.operations",
            value: {
              singleDrawerQuickMode: true,
              blindCloseForCashiers: true,
              defaultCloseReason: "END_OF_DAY",
            },
          },
        ],
      })
      .expect(200);

    const currentBeforeRes = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/current?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(currentBeforeRes.body.cashPolicy).toEqual({
      singleDrawerQuickMode: true,
      blindCloseForCashiers: true,
      defaultCloseReason: "END_OF_DAY",
    });

    const drawersRes = await request(app.getHttpServer())
      .get(`/api/v1/cash/drawers?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const mainDrawerId = drawersRes.body[0].id as string;

    // Open session with 50,000 float
    const openRes = await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `cash-open-${randomUUID()}`)
      .send({
        branchId: branchAId,
        cashDrawerId: mainDrawerId,
        openingFloatAmount: "50000",
      })
      .expect(201);
    const sessionId = openRes.body.id as string;

    // Deactivating drawer while session is OPEN must fail with 409
    await request(app.getHttpServer())
      .patch(`/api/v1/cash/drawers/${mainDrawerId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(409);

    // Post CASH_DROP of 20,000 -> auto-posts CASH_MOVEMENT (Dr 1020 Bank / Cr 1010 Cash)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${sessionId}/cash-movements`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `cash-drop-${randomUUID()}`)
      .send({
        type: "CASH_DROP",
        amount: "20000",
        reason: "Midday deposit to safe",
      })
      .expect(201);

    // Close as HANDOVER with 28,000 actual vs 30,000 expected (-2,000 shortage)
    // Owner auto-approves -> immediately posts CASH_VARIANCE (Dr 5300 Cash Over & Short / Cr 1010 Cash)
    const closeRes = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${sessionId}/close`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `cash-close-${randomUUID()}`)
      .send({
        closeReason: "HANDOVER",
        actualClosingCash: "28000",
        varianceReason: "Short 2000 note",
      })
      .expect(200);
    expect(closeRes.body.status).toBe("REVIEWED");
    expect(closeRes.body.cashVariance).toBe("-2000.00");

    // Deactivating drawer while unacknowledged HANDOVER exists must also fail with 409
    await request(app.getHttpServer())
      .patch(`/api/v1/cash/drawers/${mainDrawerId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isActive: false })
      .expect(409);

    // Summary marks canConvertHandoverToEndOfDay = true for reviewer
    const summaryRes = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/${sessionId}/summary`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(summaryRes.body.canConvertHandoverToEndOfDay).toBe(true);

    // Convert unacknowledged HANDOVER to END_OF_DAY (passes updated PostgreSQL immutability trigger!)
    const convertedRes = await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${sessionId}/convert-handover`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ reason: "Shop closed for the night" })
      .expect(200);
    expect(convertedRes.body.closeReason).toBe("END_OF_DAY");
    expect(convertedRes.body.handoverAcknowledgedByOutgoingAt).toBeNull();

    // Verify CASH_MOVEMENT and CASH_VARIANCE journals exist and Trial Balance + Cash Flow reconcile
    const cashMoveJournals = await request(app.getHttpServer())
      .get("/api/v1/accounting/journal-entries?sourceType=CASH_MOVEMENT")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cashMoveJournals.body.data.length).toBeGreaterThanOrEqual(1);

    const cashVarJournals = await request(app.getHttpServer())
      .get("/api/v1/accounting/journal-entries?sourceType=CASH_VARIANCE")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cashVarJournals.body.data.length).toBeGreaterThanOrEqual(1);

    const tbRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/trial-balance")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(tbRes.body.isBalanced).toBe(true);

    const bsRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/balance-sheet")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(bsRes.body.isBalanced).toBe(true);

    const cfRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/cash-flow")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cfRes.body.isReconciled).toBe(true);
  }, 60_000);

  it("supports item-level FIXED and PERCENTAGE discounts with cascading bill discount, print payload, partial return refund accuracy, and balanced GL under RLS", async () => {
    // Re-open cash drawer session for POS checkout
    const drawersRes = await request(app.getHttpServer())
      .get(`/api/v1/cash/drawers?branchId=${branchAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const mainDrawerId = drawersRes.body[0].id as string;

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `lid-open-${randomUUID()}`)
      .send({
        branchId: branchAId,
        cashDrawerId: mainDrawerId,
        openingFloatAmount: "10000",
      })
      .expect(201);

    // 1. Calculate preview:
    // Line 1: 2 pcs @ 15,000 = 30,000; FIXED item discount = 3,000 -> line net = 27,000
    // Line 2: 2 pcs @ 15,000 = 30,000; PERCENTAGE item discount = 10% (3,000) -> line net = 27,000
    // Subtotal = 60,000; lineDiscountTotal = 6,000; netAfterLine = 54,000
    // Cascading 10% bill discount on 54,000 = 5,400 (allocated 2,700 each)
    // Total discount = 11,400; Grand Total = 48,600
    const cartPayload = {
      branchId: branchAId,
      customerId: walkInCustomerId,
      invoiceDiscount: { discountType: "PERCENTAGE", discountValue: "10.00" },
      items: [
        {
          productId,
          unitId: pcsUnitId,
          quantity: "2",
          discountType: "FIXED",
          discountValue: "3000.00",
        },
        {
          productId,
          unitId: pcsUnitId,
          quantity: "2",
          discountType: "PERCENTAGE",
          discountValue: "10.00",
        },
      ],
    };

    const previewRes = await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send(cartPayload)
      .expect(200);

    expect(previewRes.body.subtotal).toBe("60000.00");
    expect(previewRes.body.lineDiscountTotal).toBe("6000.00");
    expect(previewRes.body.invoiceDiscountAmount).toBe("5400.00");
    expect(previewRes.body.discountTotal).toBe("11400.00");
    expect(previewRes.body.grandTotal).toBe("48600.00");
    expect(previewRes.body.lines[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "3000.00",
      itemDiscountAmount: "3000.00",
      allocatedInvoiceDiscountAmount: "2700.00",
      discountAmount: "5700.00",
      lineTotal: "24300.00",
    });
    expect(previewRes.body.lines[1]).toMatchObject({
      discountType: "PERCENTAGE",
      discountValue: "10.00",
      itemDiscountAmount: "3000.00",
      allocatedInvoiceDiscountAmount: "2700.00",
      discountAmount: "5700.00",
      lineTotal: "24300.00",
    });

    // 2. Complete POS checkout
    const checkoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `lid-checkout-${randomUUID()}`)
      .send({
        ...cartPayload,
        payments: [{ paymentMethod: "CASH", amount: "48600.00" }],
      })
      .expect(201);

    const invoice = checkoutRes.body.invoice;
    expect(invoice.subtotal).toBe("60000.00");
    expect(invoice.discountTotal).toBe("11400.00");
    expect(invoice.grandTotal).toBe("48600.00");
    // Bill-level invoice_discounts.computedAmount must NOT double-count line item discounts!
    expect(invoice.discounts).toHaveLength(1);
    expect(invoice.discounts[0].computedAmount).toBe("5400.00");
    expect(invoice.items[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "3000.00",
      itemDiscountAmount: "3000.00",
      discountAmount: "5700.00",
      lineTotal: "24300.00",
    });
    expect(checkoutRes.body.sale.items[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "3000.00",
      discountAmount: "3000.00",
    });

    // 3. Verify invoice print-data payload exposes item + bill discount breakdown
    const printRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${invoice.id}/print-data`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(printRes.body.lineDiscountTotal).toBe("6000.00");
    expect(printRes.body.invoiceDiscountAmount).toBe("5400.00");
    expect(printRes.body.discountTotal).toBe("11400.00");
    expect(printRes.body.items[0]).toMatchObject({
      discountType: "FIXED",
      discountValue: "3000.00",
      itemDiscountAmount: "3000.00",
      discountAmount: "5700.00",
    });

    // 4. Tenant B cannot read Tenant A's discounted invoice (RLS check)
    await request(app.getHttpServer())
      .get(`/api/v1/invoices/${invoice.id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // 5. Partial sales return of 1 of 2 pcs on Line 1 -> refund must equal half of net lineTotal (12,150.00)
    const returnRes = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `lid-return-${randomUUID()}`)
      .send({
        invoiceId: invoice.id,
        reason: "Partial return of discounted item",
        settlementType: "CASH_REFUND",
        refundPaymentMethod: "CASH",
        items: [{ invoiceItemId: invoice.items[0].id, quantity: "1" }],
      })
      .expect(201);
    expect(returnRes.body.totalRefundAmount).toBe("12150.00");

    // 6. Verify GL Trial Balance, Balance Sheet, and Cash Flow all remain 100% balanced
    const tbRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/trial-balance")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(tbRes.body.isBalanced).toBe(true);

    const bsRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/balance-sheet")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(bsRes.body.isBalanced).toBe(true);

    const cfRes = await request(app.getHttpServer())
      .get("/api/v1/accounting/reports/cash-flow")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cfRes.body.isReconciled).toBe(true);
  }, 60_000);
});
