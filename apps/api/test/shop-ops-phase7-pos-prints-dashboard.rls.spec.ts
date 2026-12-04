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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 7 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 7 — Product Lookup, Thermal Invoice Print Data, Print Logs, Owner Dashboard & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `p7-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let tenantAId = "";
  let tenantBId = "";
  let ownerAToken = "";
  let cashierAToken = "";
  let ownerBToken = "";

  let managerAUserId = "";
  let managerAMembershipId = "";
  let branchAId = "";
  let branchBId = "";
  let drawerAId = "";
  let cashSessionAId = "";
  let pcsUnitId = "";

  let barcodedWireId = "";
  let barcodedWireBarcode = "";
  let barcodedWireSku = "";
  let nailSmallId = "";
  let nailLargeId = "";

  let supplierAId = "";
  let creditCustomerAId = "";
  let draftInvoiceId = "";
  let splitInvoiceId = "";
  let creditInvoiceId = "";
  let firstPrintLogId = "";

  async function expectTenantTxPgError(
    tenantId: string,
    actorType: string,
    expectedCode: string,
    sql: string,
    params: unknown[] = [],
  ): Promise<void> {
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', $2, true)",
        [tenantId, actorType],
      );
      let caughtCode: string | undefined;
      try {
        await client.query(sql, params);
      } catch (err) {
        caughtCode = (err as { code?: string }).code;
      }
      expect(caughtCode).toBe(expectedCode);
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  }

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

    const ownerAEmail = `p7-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p7-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p7-alpha-${runSuffix}`,
        name: `Alpha P7 Electrical ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Main Showroom",
        ownerEmail: ownerAEmail,
        ownerFullName: "U Aung (Owner)",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    const tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p7-beta-${runSuffix}`,
        name: `Beta P7 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Showroom",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createBRes.body.id as string;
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

    branchBId = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200)
    ).body.data[0].id as string;

    const roles = (
      await request(app.getHttpServer())
        .get("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; name: string }>;
    const managerRoleId = roles.find((r) => r.name === "Manager")!.id;

    // Counter Cashier role WITHOUT receipts.reprint and WITHOUT reports.read
    const cashierRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "Counter Cashier (Phase 7)",
          description: "POS checkout & original receipt print only",
          maxDiscountPercent: "0.00",
          permissionCodes: [
            "branches.read",
            "products.read",
            "customers.read",
            "inventory.read",
            "sales.create",
            "invoices.read",
            "invoices.finalize",
            "payments.write",
            "receipts.read",
            "cash.session.operate",
          ],
        })
        .expect(201)
    ).body.id as string;

    const managerEmail = `p7-mgr-${runSuffix}@example.local`;
    const cashierEmail = `p7-cashier-${runSuffix}@example.local`;

    const mgrRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: managerEmail,
        fullName: "Daw Su (Manager)",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);
    managerAUserId = mgrRes.body.userId as string;
    managerAMembershipId = mgrRes.body.membershipId as string;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        fullName: "Ma Hnin (Cashier)",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: cashierRoleId, branchId: null }],
      })
      .expect(201);

    const managerToken = (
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

    // Configure Manager PIN for RECEIPT_REPRINT approval
    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${managerToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "482619" })
      .expect(200);

    // Drawer + open cashier session for Cashier A
    drawerAId = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchAId,
          code: "POS-DRW-7",
          name: "Counter 1 Drawer",
        })
        .expect(201)
    ).body.id as string;

    cashSessionAId = (
      await request(app.getHttpServer())
        .post("/api/v1/cashier-sessions/open")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchAId,
          cashDrawerId: drawerAId,
          openingFloatAmount: "50000",
        })
        .expect(201)
    ).body.id as string;

    const units = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;

    barcodedWireBarcode = `885000${Math.floor(1000000 + Math.random() * 8999999)}`;
    barcodedWireSku = `P7-BRK-${runSuffix}`;

    barcodedWireId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: barcodedWireSku,
          barcode: barcodedWireBarcode,
          name: "Schneider MCB 16A",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "5000.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    nailSmallId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `NAIL-1IN-${runSuffix}`,
          name: `Wire Clip Nail 1in ${runSuffix}`,
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "100.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    nailLargeId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `NAIL-2IN-${runSuffix}`,
          name: `Wire Clip Nail 2in ${runSuffix}`,
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "150.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    supplierAId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `SUP-P7-${runSuffix}`,
          name: "Yangon Electrical Distributors",
          paymentTermsDays: 30,
        })
        .expect(201)
    ).body.id as string;

    // Receive initial stock into Main Showroom via Owner PO
    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        items: [
          {
            productId: barcodedWireId,
            unitId: pcsUnitId,
            orderedQuantity: "25.0",
            unitCost: "3500.00",
            taxAmount: "0.00",
          },
          {
            productId: nailSmallId,
            unitId: pcsUnitId,
            orderedQuantity: "50.0",
            unitCost: "50.00",
            taxAmount: "0.00",
          },
        ],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poRes.body.id as string}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);

    creditCustomerAId = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `CUST-P7-${runSuffix}`,
          name: "U Mya Electrical Contractor",
          phone: `0978${Math.floor(1000000 + Math.random() * 8999999)}`,
          creditLimit: "200000.00",
          creditDays: 30,
        })
        .expect(201)
    ).body.id as string;

    // Create a DRAFT invoice for 409 print-data check
    draftInvoiceId = (
      await request(app.getHttpServer())
        .post("/api/v1/invoices")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchAId,
          customerId: creditCustomerAId,
          items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "1.0" }],
        })
        .expect(201)
    ).body.id as string;
  }, 60_000);

  afterAll(async () => {
    await pgPool.end();
    await app.close();
  });

  it("1. Supports fast GET /api/v1/products/lookup for exact barcode, exact SKU, multi-match search & tenant isolation", async () => {
    // Exact barcode lookup hydrates branch stock
    const barcodeRes = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: barcodedWireBarcode, branchId: branchAId })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(barcodeRes.body.matchType).toBe("EXACT");
    expect(barcodeRes.body.matches).toHaveLength(1);
    expect(barcodeRes.body.matches[0].id).toBe(barcodedWireId);
    expect(barcodeRes.body.matches[0].branchQuantityOnHand).toBe("25.0000");

    // Exact SKU lookup (case-insensitive)
    const skuRes = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: barcodedWireSku.toLowerCase(), branchId: branchAId })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(skuRes.body.matchType).toBe("EXACT");
    expect(skuRes.body.matches).toHaveLength(1);
    expect(skuRes.body.matches[0].id).toBe(barcodedWireId);

    // Partial name search returns multiple matches for non-barcoded hardware
    const searchRes = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: `Wire Clip Nail` })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(searchRes.body.matchType).toBe("SEARCH");
    const ids = (searchRes.body.matches as Array<{ id: string }>).map((m) => m.id);
    expect(ids).toContain(nailSmallId);
    expect(ids).toContain(nailLargeId);

    // Tenant B cannot see Tenant A's barcode
    const crossTenantRes = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: barcodedWireBarcode, branchId: branchBId })
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(crossTenantRes.body.matches).toHaveLength(0);
  });

  it("2. Returns itemized GET /api/v1/invoices/:id/print-data for split & credit sales and rejects DRAFT invoices", async () => {
    // DRAFT invoice cannot be printed as finalized thermal receipt
    const draftErr = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${draftInvoiceId}/print-data`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(409);
    expect(draftErr.body.code).toBe("INVOICE_NOT_PRINTABLE");

    // Checkout 1: Split payment (2 x 5,000 = 10,000 -> 6,000 CASH + 4,000 MMQR)
    const splitCheckout = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "2.0" }],
        payments: [
          { paymentMethod: "CASH", amount: "6000.00", referenceNo: null },
          { paymentMethod: "MMQR", amount: "4000.00", referenceNo: "MMQR-7711" },
        ],
      })
      .expect(201);
    splitInvoiceId = splitCheckout.body.invoice.id as string;

    const splitPrintRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${splitInvoiceId}/print-data`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(splitPrintRes.body.tenantName).toContain("Alpha P7 Electrical");
    expect(splitPrintRes.body.cashierName).toBe("Ma Hnin (Cashier)");
    expect(splitPrintRes.body.items).toHaveLength(1);
    expect(splitPrintRes.body.items[0].descriptionSnapshot).toContain("Schneider MCB 16A");
    expect(splitPrintRes.body.payments).toHaveLength(2);
    expect(splitPrintRes.body.grandTotal).toBe("10000.00");
    expect(splitPrintRes.body.outstandingAmount).toBe("0.00");
    expect(splitPrintRes.body.printCount).toBe(0);

    // Checkout 2: Pure Credit sale (1 x 5,000 -> no upfront payment)
    const creditCheckout = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "1.0" }],
      })
      .expect(201);
    creditInvoiceId = creditCheckout.body.invoice.id as string;

    const creditPrintRes = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${creditInvoiceId}/print-data`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(creditPrintRes.body.payments).toHaveLength(0);
    expect(creditPrintRes.body.outstandingAmount).toBe("5000.00");
    expect(creditPrintRes.body.dueAt).toBeTruthy();

    // Tenant B gets 404 for Tenant A's invoice print data
    await request(app.getHttpServer())
      .get(`/api/v1/invoices/${splitInvoiceId}/print-data`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
  });

  it("3. Logs original prints and enforces RECEIPT_REPRINT PIN approval or receipts.reprint on reprints", async () => {
    // Print #1 (Original) by Cashier succeeds without reprint permission
    const print1 = await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchAId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 80,
      })
      .expect(201);
    firstPrintLogId = print1.body.id as string;
    expect(print1.body.printNumber).toBe(1);
    expect(print1.body.isReprint).toBe(false);
    expect(print1.body.approvedById).toBeNull();

    // Print #2 by Cashier without approval -> 403 REPRINT_APPROVAL_REQUIRED
    const blockedReprint = await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchAId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 80,
      })
      .expect(403);
    expect(blockedReprint.body.code).toBe("REPRINT_APPROVAL_REQUIRED");

    // Manager issues single-use RECEIPT_REPRINT PIN approval bound to (documentType, documentId)
    const approvalRes = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        action: "RECEIPT_REPRINT",
        branchId: branchAId,
        binding: {
          documentType: "INVOICE",
          documentId: splitInvoiceId,
        },
        approverMembershipId: managerAMembershipId,
        approverPin: "482619",
        reason: "Customer requested duplicate receipt",
      })
      .expect(201);
    const approvalToken = approvalRes.body.approvalToken as string;

    // Cashier retries Print #2 with X-Approval-Token -> 201 isReprint=true
    const print2 = await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("X-Approval-Token", approvalToken)
      .send({
        branchId: branchAId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 58,
      })
      .expect(201);
    expect(print2.body.printNumber).toBe(2);
    expect(print2.body.isReprint).toBe(true);
    expect(print2.body.approvedById).toBe(managerAUserId);
    expect(print2.body.paperWidthMm).toBe(58);

    // Consumed RECEIPT_REPRINT token cannot be reused -> 409
    await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("X-Approval-Token", approvalToken)
      .send({
        branchId: branchAId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 80,
      })
      .expect(409);

    // Owner (with receipts.reprint) prints #3 directly -> 201
    const print3 = await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 210,
      })
      .expect(201);
    expect(print3.body.printNumber).toBe(3);
    expect(print3.body.isReprint).toBe(true);

    const historyRes = await request(app.getHttpServer())
      .get("/api/v1/print-logs")
      .query({ documentType: "INVOICE", documentId: splitInvoiceId })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(historyRes.body.printCount).toBe(3);
    expect(historyRes.body.logs).toHaveLength(3);
  });

  it("4. Serves GET /api/v1/reports/owner-dashboard with Cash/MMQR/Credit split, session variance & alerts", async () => {
    // Cashier without reports.read is denied -> 403
    await request(app.getHttpServer())
      .get("/api/v1/reports/owner-dashboard")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(403);

    // Owner gets live shop operations dashboard while session is open
    const liveRes = await request(app.getHttpServer())
      .get("/api/v1/reports/owner-dashboard")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(liveRes.body.sales.cashSales).toBe("6000.00");
    expect(liveRes.body.sales.mmqrSales).toBe("4000.00");
    expect(liveRes.body.sales.kpaySales).toBe("0.00");
    expect(liveRes.body.sales.creditSales).toBe("5000.00");
    expect(liveRes.body.cashControl.openSessionsCount).toBe(1);
    expect(liveRes.body.inventory.totalSkus).toBe(2);
    expect(liveRes.body.sessions).toHaveLength(1);
    expect(liveRes.body.sessions[0].sessionId).toBe(cashSessionAId);

    // Close session with 1,000 MMK short variance (expected 50,000 opening + 6,000 cash = 56,000; counted 55,000)
    await request(app.getHttpServer())
      .post(`/api/v1/cashier-sessions/${cashSessionAId}/close`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        closeReason: "END_OF_DAY",
        actualClosingCash: "55000",
        varianceReason: "Miscounted 1,000 MMK note during rush",
      })
      .expect(200);

    const afterCloseRes = await request(app.getHttpServer())
      .get("/api/v1/reports/owner-dashboard")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(afterCloseRes.body.cashControl.closedSessionsCount).toBe(1);
    expect(afterCloseRes.body.cashControl.totalCashVariance).toBe("-1000.00");
    const alertCategories = (afterCloseRes.body.alerts as Array<{ category: string }>).map(
      (a) => a.category,
    );
    expect(alertCategories).toContain("CASH_VARIANCE");
    expect(alertCategories).toContain("DAILY_CLOSING");
  });

  it("5. Enforces PostgreSQL RLS, immutability, and composite FK boundaries on business.document_print_logs under retail_erp_app", async () => {
    // Tenant B API cannot view Tenant A's print logs or create one referencing Tenant A's invoice
    const tenantBList = await request(app.getHttpServer())
      .get("/api/v1/print-logs")
      .query({ documentType: "INVOICE", documentId: splitInvoiceId })
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBList.body.printCount).toBe(0);

    await request(app.getHttpServer())
      .post("/api/v1/print-logs")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        branchId: branchBId,
        documentType: "INVOICE",
        documentId: splitInvoiceId,
        paperWidthMm: 80,
      })
      .expect(404);

    // Tenant B SQL session under retail_erp_app sees 0 rows
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantBId],
      );
      const countRes = await client.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM business.document_print_logs WHERE id = $1::uuid",
        [firstPrintLogId],
      );
      expect(countRes.rows[0]?.cnt).toBe("0");
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    // Immutability & REVOKE enforcement: UPDATE & DELETE fail with 42501
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.document_print_logs SET reason = 'tampered' WHERE id = $1::uuid",
      [firstPrintLogId],
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "DELETE FROM business.document_print_logs WHERE id = $1::uuid",
      [firstPrintLogId],
    );

    // Composite FK (tenant_id, branch_id): Tenant A print log referencing Tenant B branch fails 23503
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "23503",
      `INSERT INTO business.document_print_logs (
        id, tenant_id, branch_id, document_type, document_id,
        print_number, is_reprint, printed_by_id, paper_width_mm
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, 'INVOICE', $4::uuid, 99, true, $5::uuid, 80)`,
      [randomUUID(), tenantAId, branchBId, splitInvoiceId, managerAUserId],
    );
  });

  it("7. Allows assigning, updating (even after sales/stock history), and clearing product barcodes with duplicate conflict & RBAC checks", async () => {
    const assignedNailBarcode = `88599${Date.now().toString().slice(-8)}`;
    const updatedWireBarcode = `88588${Date.now().toString().slice(-8)}`;

    // Cashier without products.write cannot update barcode
    await request(app.getHttpServer())
      .patch(`/api/v1/products/${nailSmallId}`)
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({ barcode: assignedNailBarcode })
      .expect(403);

    // Assign barcode to an existing un-barcoded product
    const assignRes = await request(app.getHttpServer())
      .patch(`/api/v1/products/${nailSmallId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ barcode: `  ${assignedNailBarcode}  ` })
      .expect(200);
    expect(assignRes.body.barcode).toBe(assignedNailBarcode);

    // POS lookup immediately resolves the newly assigned barcode
    const lookupAssigned = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: assignedNailBarcode, branchId: branchAId })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(lookupAssigned.body.matchType).toBe("EXACT");
    expect(lookupAssigned.body.matches).toHaveLength(1);
    expect(lookupAssigned.body.matches[0].id).toBe(nailSmallId);

    // Updating barcode on a product that already has sales & inventory movements succeeds
    const updateSoldProduct = await request(app.getHttpServer())
      .patch(`/api/v1/products/${barcodedWireId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ barcode: updatedWireBarcode })
      .expect(200);
    expect(updateSoldProduct.body.barcode).toBe(updatedWireBarcode);

    const lookupUpdated = await request(app.getHttpServer())
      .get("/api/v1/products/lookup")
      .query({ code: updatedWireBarcode, branchId: branchAId })
      .set("Authorization", `Bearer ${cashierAToken}`)
      .expect(200);
    expect(lookupUpdated.body.matchType).toBe("EXACT");
    expect(lookupUpdated.body.matches[0].id).toBe(barcodedWireId);

    // Same-tenant duplicate barcode is rejected with 409 PRODUCT_BARCODE_CONFLICT
    const dupRes = await request(app.getHttpServer())
      .patch(`/api/v1/products/${nailLargeId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ barcode: assignedNailBarcode })
      .expect(409);
    expect(dupRes.body.code).toBe("PRODUCT_BARCODE_CONFLICT");

    // Clearing barcode back to null succeeds
    const clearRes = await request(app.getHttpServer())
      .patch(`/api/v1/products/${nailSmallId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ barcode: null })
      .expect(200);
    expect(clearRes.body.barcode).toBeNull();
  });

  it("8. Blocks POS checkout when cash drawer is closed or stale and rejects 0 on-hand stock products even if negative stock setting is enabled", async () => {
    // 1) Admin/Owner PASSWORD session with NO open cash drawer cannot complete POS sales (cash or digital)
    const closedCashRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "1.0" }],
        payments: [{ paymentMethod: "CASH", amount: "5000.00" }],
      })
      .expect(409);
    expect(closedCashRes.body.code).toBe("CASHIER_SESSION_REQUIRED");

    const closedDigitalRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "1.0" }],
        payments: [{ paymentMethod: "MMQR", amount: "5000.00", referenceNo: "MMQR-CLOSED" }],
      })
      .expect(409);
    expect(closedDigitalRes.body.code).toBe("CASHIER_SESSION_REQUIRED");

    // Reopen drawerAId for Cashier A so we can verify 0-stock blocking with an open drawer for today
    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        cashDrawerId: drawerAId,
        openingFloatAmount: "50000",
      })
      .expect(201);

    // 2) Product with 0 on-hand stock cannot be sold at POS even with an open drawer or allow_negative_stock enabled
    const zeroStockProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `P7-ZERO-${runSuffix}`,
          name: "Zero Stock Test Relay",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "3500.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    const previewZeroRes = await request(app.getHttpServer())
      .post("/api/v1/sales/calculate")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        items: [{ productId: zeroStockProductId, unitId: pcsUnitId, quantity: "1.0" }],
      })
      .expect(200);
    expect(previewZeroRes.body.allowNegativeStock).toBe(false);
    expect(previewZeroRes.body.lines[0].hasSufficientStock).toBe(false);

    const zeroCheckoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: zeroStockProductId, unitId: pcsUnitId, quantity: "1.0" }],
        payments: [{ paymentMethod: "CASH", amount: "3500.00" }],
      })
      .expect(422);
    expect(zeroCheckoutRes.body.code).toBe("INSUFFICIENT_STOCK");

    // Even if tenant toggles inventory.allow_negative_stock to true, POS sales still reject 0-stock items
    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        settings: [{ key: "inventory.allow_negative_stock", value: { enabled: true } }],
      })
      .expect(200);

    try {
      const zeroEvenWithSettingRes = await request(app.getHttpServer())
        .post("/api/v1/sales/checkout")
        .set("Authorization", `Bearer ${cashierAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchAId,
          customerId: creditCustomerAId,
          channel: "POS",
          items: [{ productId: zeroStockProductId, unitId: pcsUnitId, quantity: "1.0" }],
          payments: [{ paymentMethod: "CASH", amount: "3500.00" }],
        })
        .expect(422);
      expect(zeroEvenWithSettingRes.body.code).toBe("INSUFFICIENT_STOCK");
    } finally {
      await request(app.getHttpServer())
        .patch("/api/v1/settings")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          settings: [{ key: "inventory.allow_negative_stock", value: { enabled: false } }],
        })
        .expect(200);
    }

    // 3) Open drawer session from a previous business date is rejected with 409 CASHIER_SESSION_STALE_DATE
    const staleDrawerId = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchAId,
          code: "POS-DRW-STALE",
          name: "Stale Date Test Drawer",
        })
        .expect(201)
    ).body.id as string;

    const ownerJwtPayload = JSON.parse(
      Buffer.from(ownerAToken.split(".")[1]!, "base64url").toString("utf8"),
    ) as { sub: string; membershipId: string };

    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      await client.query(
        `INSERT INTO business.cashier_sessions (
           id, tenant_id, branch_id, cash_drawer_id, session_number, business_date,
           status, cashier_user_id, cashier_membership_id, opened_at, opening_float,
           version, created_at, updated_at
         ) VALUES (
           $1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, '2020-01-01'::date,
           'OPEN', $6::uuid, $7::uuid, now() - interval '1 day', 10000.00,
           1, now(), now()
         )`,
        [
          randomUUID(),
          tenantAId,
          branchAId,
          staleDrawerId,
          `CSH-STALE-${runSuffix}`,
          ownerJwtPayload.sub,
          ownerJwtPayload.membershipId,
        ],
      );
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const staleCheckoutRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: barcodedWireId, unitId: pcsUnitId, quantity: "1.0" }],
        payments: [{ paymentMethod: "CASH", amount: "5000.00" }],
      })
      .expect(409);
    expect(staleCheckoutRes.body.code).toBe("CASHIER_SESSION_STALE_DATE");
  });
});
