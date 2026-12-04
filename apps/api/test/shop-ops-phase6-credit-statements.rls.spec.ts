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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 6 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

describe("Phase 6 — Credit Terms, PO Approval, Multi-Invoice Supplier Payments, Statements & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `p6-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let tenantAId = "";
  let tenantBId = "";
  let ownerAToken = "";
  let managerAToken = "";
  let buyerAToken = "";
  let ownerBToken = "";

  let managerAMembershipId = "";
  let branchAId = "";
  let branchBId = "";
  let drawerAId = "";
  let cashSessionAId = "";
  let pcsUnitId = "";
  let wireProductId = "";
  let supplierAId = "";
  let creditCustomerAId = "";

  let poAutoApprovedId = "";
  let poNeedsApprovalId = "";
  let grn1Id = "";
  let sinvOldestId = "";
  let sinvLaterId = "";
  let spay1Id = "";
  let customerInv1Id = "";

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

    const ownerAEmail = `p6-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p6-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p6-alpha-${runSuffix}`,
        name: `Alpha P6 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 2,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha Main Shop",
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
        slug: `p6-beta-${runSuffix}`,
        name: `Beta P6 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 2,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta Main Shop",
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

    // Buyer role with purchases.write + purchases.read + branches.read + products.read + sales.create
    // WITHOUT purchases.approve
    const buyerRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "Buyer (No PO Approval)",
          description: "Can draft POs and sell at counter but cannot approve POs",
          maxDiscountPercent: "0.00",
          permissionCodes: [
            "branches.read",
            "products.read",
            "customers.read",
            "purchases.read",
            "purchases.write",
            "sales.create",
            "cash.session.operate",
          ],
        })
        .expect(201)
    ).body.id as string;

    const managerEmail = `p6-mgr-${runSuffix}@example.local`;
    const buyerEmail = `p6-buyer-${runSuffix}@example.local`;

    const mgrRes = await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: managerEmail,
        fullName: "U Tin Maung (Manager)",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: managerRoleId, branchId: null }],
      })
      .expect(201);
    managerAMembershipId = mgrRes.body.membershipId as string;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: buyerEmail,
        fullName: "Ko Kyaw (Junior Buyer)",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: buyerRoleId, branchId: null }],
      })
      .expect(201);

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

    buyerAToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantADomainCode,
          email: buyerEmail,
          password: "StaffPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    // Set Manager PIN for CREDIT_LIMIT_OVERRIDE approvals
    await request(app.getHttpServer())
      .put("/api/v1/users/me/pos-pin")
      .set("Authorization", `Bearer ${managerAToken}`)
      .send({ currentPassword: "StaffPassword#2026!", pin: "369025" })
      .expect(200);

    // Setup drawer + open cashier session so supplier CASH payment & POS checkout post cash movements
    drawerAId = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchAId,
          code: "MAIN-DRW",
          name: "Main Counter Drawer",
        })
        .expect(201)
    ).body.id as string;

    cashSessionAId = (
      await request(app.getHttpServer())
        .post("/api/v1/cashier-sessions/open")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .set("Idempotency-Key", randomUUID())
        .send({
          branchId: branchAId,
          cashDrawerId: drawerAId,
          openingFloatAmount: "100000",
        })
        .expect(201)
    ).body.id as string;

    const buyerDrawerId = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchAId,
          code: "BUYER-DRW",
          name: "Buyer Counter Drawer",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        cashDrawerId: buyerDrawerId,
        openingFloatAmount: "50000",
      })
      .expect(201);

    const units = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    pcsUnitId = units.find((u) => u.code === "PCS")!.id;

    wireProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: `P6-LED-${runSuffix}`,
          name: "Phase 6 LED Breaker 20A",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "4000.00",
          taxRate: "0.00",
        })
        .expect(201)
    ).body.id as string;

    supplierAId = (
      await request(app.getHttpServer())
        .post("/api/v1/suppliers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `SUP-P6-${runSuffix}`,
          name: "Golden Cable Supply Co.",
          paymentTermsDays: 30,
        })
        .expect(201)
    ).body.id as string;

    creditCustomerAId = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          code: `CUST-P6-${runSuffix}`,
          name: "Daw Hla Electrical Contractor",
          phone: `0977${Math.floor(1000000 + Math.random() * 8999999)}`,
          creditLimit: "10000.00",
          creditDays: 30,
        })
        .expect(201)
    ).body.id as string;
  });

  afterAll(async () => {
    await pgPool.end();
    await app.close();
  });

  it("1. Enforces PO approval gate before receiving and supports Owner auto-approval", async () => {
    // Buyer creates PO without purchases.approve permission -> stays unapproved
    const buyerPoRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        items: [
          {
            productId: wireProductId,
            unitId: pcsUnitId,
            orderedQuantity: "20.0",
            unitCost: "2000.00",
            taxAmount: "0.00",
          },
        ],
      })
      .expect(201);
    poNeedsApprovalId = buyerPoRes.body.id as string;
    expect(buyerPoRes.body.approvedAt).toBeNull();
    expect(buyerPoRes.body.approvedById).toBeNull();

    // Receiving an unapproved PO fails 409 PURCHASE_APPROVAL_REQUIRED
    const blockedReceive = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poNeedsApprovalId}/receive`)
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(409);
    expect(blockedReceive.body.code).toBe("PURCHASE_APPROVAL_REQUIRED");

    // Buyer cannot self-approve without purchases.approve -> 403
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poNeedsApprovalId}/approve`)
      .set("Authorization", `Bearer ${buyerAToken}`)
      .expect(403);

    // Manager approves PO -> 200 with approvedById & approvedAt
    const approvedRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poNeedsApprovalId}/approve`)
      .set("Authorization", `Bearer ${managerAToken}`)
      .expect(200);
    expect(approvedRes.body.approvedAt).not.toBeNull();
    expect(approvedRes.body.approvedById).toBeTruthy();

    // Buyer can now receive goods into inventory & create GRN
    const receivedRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poNeedsApprovalId}/receive`)
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);
    expect(receivedRes.body.status).toBe("RECEIVED");
    grn1Id = receivedRes.body.goodsReceipts[0].id as string;
    expect(grn1Id).toBeTruthy();

    // Owner creates PO without submitForApproval -> auto-approved immediately
    const ownerPoRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        items: [
          {
            productId: wireProductId,
            unitId: pcsUnitId,
            orderedQuantity: "10.0",
            unitCost: "2000.00",
            taxAmount: "0.00",
          },
        ],
      })
      .expect(201);
    poAutoApprovedId = ownerPoRes.body.id as string;
    expect(ownerPoRes.body.approvedAt).not.toBeNull();

    // Owner receives auto-approved PO right away
    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poAutoApprovedId}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({})
      .expect(200);
  });

  it("2. Auto-derives supplier invoice dueDate, reports upcoming dues, settles multi-invoice SPAY oldest-first & reconciles supplier statement", async () => {
    const invoice1Date = "2026-11-01T00:00:00.000Z";
    const invoice2Date = "2026-11-10T00:00:00.000Z";

    // Bill 1: explicit 5 credit days -> due 2026-11-06 (earliest due)
    const sinv1Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poNeedsApprovalId}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        goodsReceiptId: grn1Id,
        supplierReferenceNo: `BILL-OLD-${runSuffix}`,
        invoiceDate: invoice1Date,
        creditTermDays: 5,
        subtotal: "40000.00",
        discountAmount: "0.00",
        taxTotal: "0.00",
      })
      .expect(201);
    sinvOldestId = sinv1Res.body.id as string;
    expect(sinv1Res.body.creditTermDays).toBe(5);
    expect(sinv1Res.body.dueDate.slice(0, 10)).toBe("2026-11-06");

    // Bill 2: omit creditTermDays -> falls back to supplier.paymentTermsDays (30) -> due 2026-12-10
    const sinv2Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poAutoApprovedId}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        supplierReferenceNo: `BILL-NEW-${runSuffix}`,
        invoiceDate: invoice2Date,
        subtotal: "20000.00",
        discountAmount: "0.00",
        taxTotal: "0.00",
      })
      .expect(201);
    sinvLaterId = sinv2Res.body.id as string;
    expect(sinv2Res.body.dueDate.slice(0, 10)).toBe("2026-12-10");

    // Upcoming Supplier Dues report as of 2026-11-26 categorizes Bill 1 OVERDUE and Bill 2 DUE_30
    const duesRes = await request(app.getHttpServer())
      .get("/api/v1/reports/supplier-dues?asOfDate=2026-11-26&horizonDays=60")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(duesRes.body.summary.overdueTotal).toBe("40000.00");
    expect(duesRes.body.summary.dueIn30DaysTotal).toBe("20000.00");
    expect(duesRes.body.summary.totalOutstanding).toBe("60000.00");
    const bill1DueItem = (
      duesRes.body.items as Array<{ documentId: string; urgency: string }>
    ).find((item) => item.documentId === sinvOldestId);
    expect(bill1DueItem?.urgency).toBe("OVERDUE");

    // Record multi-invoice supplier CASH payment (45,000 MMK) with autoAllocate=true
    const spayIdemKey = randomUUID();
    const spayRes = await request(app.getHttpServer())
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", spayIdemKey)
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        paymentMethod: "CASH",
        totalAmount: "45000.00",
        referenceNo: `CSH-SUP-${runSuffix}`,
        autoAllocate: true,
      })
      .expect(201);
    spay1Id = spayRes.body.id as string;
    expect(spayRes.body.paymentNumber).toMatch(/^SPAY-/);
    expect(spayRes.body.allocations).toHaveLength(2);
    const allocOldest = (
      spayRes.body.allocations as Array<{ supplierInvoiceId: string; amount: string }>
    ).find((a) => a.supplierInvoiceId === sinvOldestId);
    const allocLater = (
      spayRes.body.allocations as Array<{ supplierInvoiceId: string; amount: string }>
    ).find((a) => a.supplierInvoiceId === sinvLaterId);
    expect(allocOldest?.amount).toBe("40000.00");
    expect(allocLater?.amount).toBe("5000.00");

    // Replaying exact same Idempotency-Key returns stored response with same payment ID & single cash movement
    const spayReplayRes = await request(app.getHttpServer())
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", spayIdemKey)
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        paymentMethod: "CASH",
        totalAmount: "45000.00",
        referenceNo: `CSH-SUP-${runSuffix}`,
        autoAllocate: true,
      })
      .expect(201);
    expect(spayReplayRes.body.id).toBe(spay1Id);

    const sessionSummaryRes = await request(app.getHttpServer())
      .get(`/api/v1/cashier-sessions/${cashSessionAId}/summary`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const supplierCashMovements = (
      sessionSummaryRes.body.movements as Array<{ movementType: string; amount: string }>
    ).filter((m) => m.movementType === "SUPPLIER_PAYMENT");
    expect(supplierCashMovements).toHaveLength(1);
    expect(supplierCashMovements[0]?.amount).toBe("45000.00");

    // Pay remaining 15,000 MMK explicitly by BANK_TRANSFER against sinvLaterId
    await request(app.getHttpServer())
      .post("/api/v1/supplier-payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        supplierId: supplierAId,
        paymentMethod: "BANK_TRANSFER",
        totalAmount: "15000.00",
        autoAllocate: false,
        allocations: [{ supplierInvoiceId: sinvLaterId, amount: "15000.00" }],
      })
      .expect(201);

    // Supplier Statement reconciles debits 60,000 - credits 60,000 = closing 0.00
    const stmtRes = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierAId}/statement`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(stmtRes.body.openingBalance).toBe("0.00");
    expect(stmtRes.body.totalDebits).toBe("60000.00");
    expect(stmtRes.body.totalCredits).toBe("60000.00");
    expect(stmtRes.body.closingBalance).toBe("0.00");
    expect(stmtRes.body.currentApBalance).toBe("0.00");
  });

  it("3. Derives customer invoice dueAt from creditDays, enforces CREDIT_LIMIT_OVERRIDE PIN approval, auto-allocates payments & sets receipt receivedByName", async () => {
    // Sale 1 on credit: 2 pcs x 4,000 = 8,000 MMK <= 10,000 credit limit -> succeeds and auto-sets dueAt (+30d)
    const sale1Res = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [
          {
            productId: wireProductId,
            unitId: pcsUnitId,
            quantity: "2.0",
          },
        ],
      })
      .expect(201);
    customerInv1Id = sale1Res.body.invoice.id as string;
    expect(sale1Res.body.invoice.grandTotal).toBe("8000.00");
    expect(sale1Res.body.invoice.dueAt).toBeTruthy();
    const diffDays = Math.round(
      (Date.parse(sale1Res.body.invoice.dueAt as string) -
        Date.parse(sale1Res.body.invoice.issuedAt as string)) /
        86_400_000,
    );
    expect(diffDays).toBe(30);

    // Sale 2 on credit: 1 pc x 4,000 -> projected AR = 12,000.00 > 10,000.00 limit -> 422 CREDIT_LIMIT_EXCEEDED
    const exceededRes = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "1.0" }],
      })
      .expect(422);
    expect(exceededRes.body.code).toBe("CREDIT_LIMIT_EXCEEDED");
    const detailAr = (exceededRes.body.details as Array<{ field: string; message: string }>).find(
      (d) => d.field === "projectedTotalAr",
    );
    expect(detailAr?.message).toBe("12000.00");

    // Issue single-use Manager PIN CREDIT_LIMIT_OVERRIDE token bound to customerId + projectedTotalAr
    const approvalRes = await request(app.getHttpServer())
      .post("/api/v1/approvals")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .send({
        action: "CREDIT_LIMIT_OVERRIDE",
        branchId: branchAId,
        binding: {
          customerId: creditCustomerAId,
          projectedTotalAr: "12000.00",
        },
        approverMembershipId: managerAMembershipId,
        approverPin: "369025",
        reason: "Trusted electrical contractor short-term overrun",
      })
      .expect(201);
    const overrideToken = approvalRes.body.approvalToken as string;

    // Retry checkout with X-Approval-Token -> succeeds 201
    const sale2Res = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", overrideToken)
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "1.0" }],
      })
      .expect(201);
    const customerInv2Id = sale2Res.body.invoice.id as string;
    expect(customerInv2Id).toBeTruthy();

    // Consumed CREDIT_LIMIT_OVERRIDE token cannot be reused -> 409
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${buyerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .set("X-Approval-Token", overrideToken)
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "1.0" }],
      })
      .expect(409);

    // Record customer payment 9,500 MMK with autoAllocate=true -> settles Inv 1 (8,000) + partial Inv 2 (1,500)
    const payRes = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchAId,
        customerId: creditCustomerAId,
        paymentMethod: "KPAY",
        amount: "9500.00",
        referenceNo: `KPAY-P6-${runSuffix}`,
        autoAllocate: true,
      })
      .expect(201);
    expect(payRes.body.unallocatedAmount).toBe("0.00");
    expect(payRes.body.allocations).toHaveLength(2);
    const inv1Alloc = (
      payRes.body.allocations as Array<{ invoiceId: string; allocatedAmount: string }>
    ).find((a) => a.invoiceId === customerInv1Id);
    const inv2Alloc = (
      payRes.body.allocations as Array<{ invoiceId: string; allocatedAmount: string }>
    ).find((a) => a.invoiceId === customerInv2Id);
    expect(inv1Alloc?.allocatedAmount).toBe("8000.00");
    expect(inv2Alloc?.allocatedAmount).toBe("1500.00");

    // Receipt includes non-null receivedByName
    const receiptRes = await request(app.getHttpServer())
      .get(`/api/v1/receipts/${payRes.body.receiptId as string}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(receiptRes.body.receivedByName).toBe("Alpha Owner");

    // Customer Statement reconciles 12,000 invoiced - 9,500 paid = 2,500 closing & live AR
    const custStmtRes = await request(app.getHttpServer())
      .get(`/api/v1/customers/${creditCustomerAId}/statement`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(custStmtRes.body.creditDays).toBe(30);
    expect(custStmtRes.body.totalDebits).toBe("12000.00");
    expect(custStmtRes.body.totalCredits).toBe("9500.00");
    expect(custStmtRes.body.closingBalance).toBe("2500.00");
    expect(custStmtRes.body.currentOutstandingAr).toBe("2500.00");
  });

  it("4. Enforces PostgreSQL RLS, immutability, and composite FK boundaries on business.supplier_payments under retail_erp_app", async () => {
    // Tenant B cannot view Tenant A's supplier payment or statements via API
    await request(app.getHttpServer())
      .get(`/api/v1/supplier-payments/${spay1Id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierAId}/statement`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/customers/${creditCustomerAId}/statement`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // Tenant B SQL session under retail_erp_app sees 0 rows of Tenant A's supplier_payments
    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantBId],
      );
      const countRes = await client.query<{ cnt: string }>(
        "SELECT COUNT(*)::text AS cnt FROM business.supplier_payments WHERE id = $1::uuid",
        [spay1Id],
      );
      expect(countRes.rows[0]?.cnt).toBe("0");
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }

    // Immutability & REVOKE enforcement: UPDATE & DELETE fail with insufficient_privilege (42501)
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "UPDATE business.supplier_payments SET notes = 'tampered' WHERE id = $1::uuid",
      [spay1Id],
    );
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "42501",
      "DELETE FROM business.supplier_payments WHERE id = $1::uuid",
      [spay1Id],
    );

    // Cross-tenant composite FK violation: Tenant A payment referencing Tenant B branch fails 23503
    await expectTenantTxPgError(
      tenantAId,
      "STAFF",
      "23503",
      `INSERT INTO business.supplier_payments (
        id, tenant_id, branch_id, supplier_id, payment_number,
        payment_method, total_amount, paid_at, created_by_id
      ) VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, $5, 'CASH', 1000.00, NOW(), $6::uuid)`,
      [randomUUID(), tenantAId, branchBId, supplierAId, `SPAY-X-${runSuffix}`, randomUUID()],
    );
  });
});
