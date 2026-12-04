import { randomUUID } from "node:crypto";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { config as loadEnv } from "dotenv";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

// Enforce zero BYPASSRLS / table-owner credentials during integration tests.
delete process.env["DIRECT_DATABASE_URL"];
delete process.env["PLATFORM_DIRECT_DATABASE_URL"];
delete process.env["BUSINESS_DIRECT_DATABASE_URL"];

const PLATFORM_RUNTIME_DB_URL = process.env["PLATFORM_DATABASE_URL"];
const RUNTIME_DB_URL = process.env["BUSINESS_DB_URL_DUWUNSTAR"];
if (!PLATFORM_RUNTIME_DB_URL || !RUNTIME_DB_URL) {
  throw new Error(
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run M5 RLS integration tests.",
  );
}

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

const MINIMAL_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

describe("Milestone 5: Expenses, Business Reports, Sequence Policies, Observability & Hardening (RLS)", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let platformPool: Pool;
  let tempStorageDir = "";

  const runSuffix = `${Date.now().toString(36)}-${Math.floor(Math.random() * 10_000)}`;
  let platformToken = "";
  let tenantAId = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBDomainCode = "";
  let tenantCId = "";
  let tenantCDomainCode = "";
  let tenantASlug = "";
  let ownerAToken = "";
  let ownerBToken = "";
  let ownerCToken = "";
  let branch2StaffAToken = "";
  let custA1PortalToken = "";

  let branchA1Id = "";
  let branchA2Id = "";
  let pcsUnitId = "";
  let custA1Id = "";
  let utilitiesCategoryId = "";
  let courierCategoryId = "";
  let archivedCategoryId = "";
  let postedExpenseA1Id = "";
  let voidedExpenseA1Id = "";
  let wireProductId = "";

  async function uploadVerifiedPng(
    token: string,
    purpose: "EXPENSE" | "RECEIPT",
    filename: string,
  ): Promise<string> {
    const presign = await request(app.getHttpServer())
      .post("/api/v1/attachments/presign")
      .set("Authorization", `Bearer ${token}`)
      .send({
        purpose,
        filename,
        mimeType: "image/png",
        byteSize: MINIMAL_PNG.length,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(presign.body.upload.uploadUrl)
      .field("token", presign.body.upload.fields.token)
      .attach("file", MINIMAL_PNG, { filename, contentType: "image/png" })
      .expect(204);

    const confirmed = await request(app.getHttpServer())
      .post("/api/v1/attachments/confirm")
      .set("Authorization", `Bearer ${token}`)
      .send({ attachmentId: presign.body.attachment.id })
      .expect(200);
    return confirmed.body.id as string;
  }

  beforeAll(async () => {
    tempStorageDir = await mkdtemp(join(tmpdir(), "retail-erp-m5-"));
    process.env["STORAGE_DRIVER"] = "local";
    process.env["LOCAL_STORAGE_DIR"] = tempStorageDir;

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
    platformToken = platformLogin.body.accessToken as string;

    tenantASlug = `m5-alpha-${runSuffix}`;
    const ownerAEmail = `m5-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `m5-owner-b-${runSuffix}@example.local`;
    const ownerCEmail = `m5-owner-c-${runSuffix}@example.local`;
    const branch2Email = `m5-branch2-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantASlug,
        name: `Alpha M5 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha M5 Main",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha M5 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createARes.body.id as string;
    tenantADomainCode = createARes.body.domainCode as string;

    const createBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `m5-beta-${runSuffix}`,
        name: `Beta M5 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta M5 Main",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta M5 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBId = createBRes.body.id as string;
    tenantBDomainCode = createBRes.body.domainCode as string;

    const createCRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `m5-gamma-${runSuffix}`,
        name: `Gamma M5 Currency ${runSuffix}`,
        defaultCurrency: "USD",
        currencyScale: 2,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Gamma M5 Main",
        ownerEmail: ownerCEmail,
        ownerFullName: "Gamma M5 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantCId = createCRes.body.id as string;
    tenantCDomainCode = createCRes.body.domainCode as string;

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

    ownerCToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/staff/login")
        .send({
          domainCode: tenantCDomainCode,
          email: ownerCEmail,
          password: "TenantPassword#2026!",
          surface: "staff",
        })
        .expect(200)
    ).body.accessToken as string;

    const branchesA = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    branchA1Id = branchesA.body.data[0].id as string;

    branchA2Id = (
      await request(app.getHttpServer())
        .post("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ code: "NORTH", name: "North Branch", isDefault: false, isActive: true })
        .expect(201)
    ).body.id as string;

    const customRoleId = (
      await request(app.getHttpServer())
        .post("/api/v1/roles")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          name: "Branch Expense Auditor",
          maxDiscountPercent: "0.00",
          permissionCodes: ["expenses.write", "reports.read", "branches.read", "settings.read"],
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: branch2Email,
        fullName: "Branch2 Auditor",
        password: "StaffPassword#2026!",
        roleAssignments: [{ roleId: customRoleId, branchId: branchA2Id }],
      })
      .expect(201);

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
    pcsUnitId = (unitsRes.body as Array<{ id: string; code: string }>).find(
      (u) => u.code === "PCS",
    )!.id;

    const custA1Phone = `0951${Math.floor(1000000 + Math.random() * 8999999)}`;
    custA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ code: "M5-A1", name: "Customer M5 A1", phone: custA1Phone })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post(`/api/v1/customers/${custA1Id}/portal-access`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ phone: custA1Phone, passcode: "246810" })
      .expect(201);

    custA1PortalToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({ tenantCode: tenantADomainCode, phone: custA1Phone, passcode: "246810" })
        .expect(200)
    ).body.accessToken as string;

    const drawerA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          code: "M5-MAIN",
          name: "Milestone 5 Counter Drawer",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/cashier-sessions/open")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        cashDrawerId: drawerA1Id,
        openingFloatAmount: "50000",
      })
      .expect(201);
  }, 60000);

  afterAll(async () => {
    await platformPool
      ?.query(
        "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
      )
      .catch(() => undefined);
    await platformPool?.end();
    await pgPool.end();
    await app.close();
    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }
  });

  it("1. Enforces expense categories, idempotency, EXPENSE purpose verification, auditable voids, branch scope & cross-tenant isolation", async () => {
    utilitiesCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: "Rent & Utilities", isActive: true })
        .expect(201)
    ).body.id as string;

    // Duplicate category name (case-insensitive) -> 409
    await request(app.getHttpServer())
      .post("/api/v1/expense-categories")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "rent & utilities" })
      .expect(409);

    courierCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: "Delivery & Courier", isActive: true })
        .expect(201)
    ).body.id as string;

    archivedCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: "Legacy Office", isActive: true })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .patch(`/api/v1/expense-categories/${archivedCategoryId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ archive: true })
      .expect(200);

    // Tenant B gets 404 trying to update Tenant A's category
    await request(app.getHttpServer())
      .patch(`/api/v1/expense-categories/${utilitiesCategoryId}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ name: "Hijack Category" })
      .expect(404);

    // Verified attachments with matching (EXPENSE) vs mismatched (RECEIPT) purposes
    const expenseBillAttId = await uploadVerifiedPng(ownerAToken, "EXPENSE", "exp_bill.png");
    const wrongPurposeAttId = await uploadVerifiedPng(ownerAToken, "RECEIPT", "sale_rcpt.png");

    // Reject archived category -> 422
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: archivedCategoryId,
        paymentMethod: "CASH",
        amount: "1000",
        incurredAt: "2026-11-10T10:00:00.000Z",
      })
      .expect(422);

    // Reject wrong attachment purpose (RECEIPT on EXPENSE) -> 422
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: utilitiesCategoryId,
        paymentMethod: "CASH",
        amount: "1000",
        incurredAt: "2026-11-10T10:00:00.000Z",
        attachmentId: wrongPurposeAttId,
      })
      .expect(422);

    // Create posted expense 1 with Idempotency-Key
    const exp1IdemKey = randomUUID();
    const exp1Payload = {
      branchId: branchA1Id,
      categoryId: utilitiesCategoryId,
      paymentMethod: "CASH",
      amount: "15000",
      incurredAt: "2026-11-10T10:00:00.000Z",
      description: "Main shop electricity",
    };

    const exp1Res = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", exp1IdemKey)
      .send(exp1Payload)
      .expect(201);
    postedExpenseA1Id = exp1Res.body.id as string;
    expect(exp1Res.body.expenseNumber).toMatch(/^EXP-\d{4}-00001$/);
    expect(exp1Res.body.status).toBe("POSTED");
    expect(exp1Res.body.amount).toBe("15000.00");

    // Exact replay returns identical record
    const exp1Replay = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", exp1IdemKey)
      .send(exp1Payload)
      .expect(201);
    expect(exp1Replay.body.id).toBe(postedExpenseA1Id);
    expect(exp1Replay.body.expenseNumber).toBe(exp1Res.body.expenseNumber);

    // Payload mutation on same Idempotency-Key -> 409
    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", exp1IdemKey)
      .send({ ...exp1Payload, amount: "20000" })
      .expect(409);

    // Attach verified EXPENSE attachment post-create & verify download
    const attachedRes = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${postedExpenseA1Id}/attachment`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ attachmentId: expenseBillAttId })
      .expect(200);
    expect(attachedRes.body.attachmentId).toBe(expenseBillAttId);
    expect(attachedRes.body.attachmentFilename).toBe("exp_bill.png");

    // Create expense 2 & audibly void it
    const exp2Res = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: utilitiesCategoryId,
        paymentMethod: "CASH",
        amount: "5000",
        incurredAt: "2026-11-12T10:00:00.000Z",
        description: "Duplicate power meter fee",
      })
      .expect(201);
    voidedExpenseA1Id = exp2Res.body.id as string;

    const voidKey = randomUUID();
    const voidRes = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${voidedExpenseA1Id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", voidKey)
      .send({ reason: "Duplicate utility charge" })
      .expect(200);
    expect(voidRes.body.status).toBe("VOIDED");
    expect(voidRes.body.voidReason).toBe("Duplicate utility charge");

    // Replay void idempotently
    const voidReplay = await request(app.getHttpServer())
      .post(`/api/v1/expenses/${voidedExpenseA1Id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", voidKey)
      .send({ reason: "Duplicate utility charge" })
      .expect(200);
    expect(voidReplay.body.voidedAt).toBe(voidRes.body.voidedAt);

    // Double void with new key -> 409
    await request(app.getHttpServer())
      .post(`/api/v1/expenses/${voidedExpenseA1Id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Second void attempt" })
      .expect(409);

    // Branch-scoped staff (Branch A2 only): denied on Branch A1, allowed on Branch A2
    await request(app.getHttpServer())
      .get(`/api/v1/expenses/${postedExpenseA1Id}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: courierCategoryId,
        paymentMethod: "CASH",
        amount: "2000",
        incurredAt: "2026-11-13T10:00:00.000Z",
      })
      .expect(403);

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA2Id,
        categoryId: courierCategoryId,
        paymentMethod: "CASH",
        amount: "3000",
        incurredAt: "2026-11-13T10:00:00.000Z",
        description: "North branch van fuel",
      })
      .expect(201);

    // Tenant B & Customer Portal isolation
    await request(app.getHttpServer())
      .get(`/api/v1/expenses/${postedExpenseA1Id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    const bList = await request(app.getHttpServer())
      .get("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(bList.body.data).toHaveLength(0);

    await request(app.getHttpServer())
      .get("/api/v1/expenses")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/expense-categories")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);

    // LOW-02 & INFO-01: Invalid calendar filter returns 422 INVALID_DATE with query string stripped from path
    const invalidDateRes = await request(app.getHttpServer())
      .get("/api/v1/expenses?fromDate=2026-99-99")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(422);
    expect(invalidDateRes.body.code).toBe("INVALID_DATE");
    expect(invalidDateRes.body.path).toBe("/api/v1/expenses");

    // INFO-02: Forged X-Tenant-Id header is ignored and unknown tenantId body property is rejected (400)
    const forgedHeaderRes = await request(app.getHttpServer())
      .get("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("X-Tenant-Id", tenantBId)
      .expect(200);
    expect(
      (forgedHeaderRes.body.data as Array<{ id: string }>).some((e) => e.id === postedExpenseA1Id),
    ).toBe(true);

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        tenantId: tenantBId,
        branchId: branchA1Id,
        categoryId: utilitiesCategoryId,
        paymentMethod: "CASH",
        amount: "500",
        incurredAt: "2026-11-10T10:00:00.000Z",
      })
      .expect(400);
  });

  it("2. Verifies PostgreSQL immutability trigger, REVOKE DELETE (42501), Pattern A CUSTOMER denial, and OBD-01 currency lock on expenses", async () => {
    const branchesB = await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    const branchB1Id = branchesB.body.data[0].id as string;

    const client = await pgPool.connect();
    try {
      // Test immutability trigger on posted expense columns (amount, description, idempotency_key, void metadata) under STAFF context
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      await expect(
        client.query(`UPDATE business.expenses SET amount = 1.0000 WHERE id = $1`, [
          postedExpenseA1Id,
        ]),
      ).rejects.toThrow(/Commercial expense fields cannot be modified after posting/);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      await expect(
        client.query(`UPDATE business.expenses SET description = 'Tampered note' WHERE id = $1`, [
          postedExpenseA1Id,
        ]),
      ).rejects.toThrow(/Commercial expense fields cannot be modified after posting/);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      await expect(
        client.query(`UPDATE business.expenses SET idempotency_key = $2 WHERE id = $1`, [
          postedExpenseA1Id,
          randomUUID(),
        ]),
      ).rejects.toThrow(/Commercial expense fields cannot be modified after posting/);
      await client.query("ROLLBACK");

      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      await expect(
        client.query(
          `UPDATE business.expenses SET void_reason = 'fake void metadata' WHERE id = $1`,
          [postedExpenseA1Id],
        ),
      ).rejects.toThrow(/Posted expenses cannot carry void metadata/);
      await client.query("ROLLBACK");

      // Test REVOKE DELETE -> SQLSTATE 42501 under retail_erp_app
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);

      let deleteErrCode = "";
      try {
        await client.query(`DELETE FROM business.expenses WHERE id = $1`, [postedExpenseA1Id]);
      } catch (err) {
        deleteErrCode = (err as { code?: string }).code ?? "";
      }
      expect(deleteErrCode).toBe("42501");
      await client.query("ROLLBACK");

      // Composite FK prevents linking Tenant A expense to Tenant B branch at database level
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      let fkErrCode = "";
      try {
        await client.query(
          `INSERT INTO business.expenses (id, tenant_id, branch_id, category_id, expense_number, status, amount, incurred_at, created_by_id, updated_at)
           VALUES ($1::uuid, $2::uuid, $3::uuid, $4::uuid, 'EXP-9999-99999', 'POSTED', 100.0000, now(), $5::uuid, now())`,
          [randomUUID(), tenantAId, branchB1Id, utilitiesCategoryId, randomUUID()],
        );
      } catch (err) {
        fkErrCode = (err as { code?: string }).code ?? "";
      }
      expect(fkErrCode).toBe("23503");
      await client.query("ROLLBACK");

      // Fail-closed RLS when app.current_tenant_id is empty/unset
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', '', true)`);
      await client.query(`SELECT set_config('app.actor_type', 'STAFF', true)`);
      const emptyExpRows = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM business.expenses`,
      );
      const emptyCatRows = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM business.expense_categories`,
      );
      expect(emptyExpRows.rows[0]?.count).toBe(0);
      expect(emptyCatRows.rows[0]?.count).toBe(0);
      await client.query("ROLLBACK");

      // Pattern A RLS: CUSTOMER actor sees 0 rows in expenses and expense_categories
      await client.query("BEGIN");
      await client.query(`SELECT set_config('app.current_tenant_id', $1, true)`, [tenantAId]);
      await client.query(`SELECT set_config('app.actor_type', 'CUSTOMER', true)`);
      const expRows = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM business.expenses`,
      );
      const catRows = await client.query<{ count: number }>(
        `SELECT count(*)::int AS count FROM business.expense_categories`,
      );
      expect(expRows.rows[0]?.count).toBe(0);
      expect(catRows.rows[0]?.count).toBe(0);
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    // OBD-01 on Tenant C: currency mutable BEFORE any history, locked AFTER posting an expense
    await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .send({
        settings: [{ key: "finance.currency", value: { currency: "MMK", scale: 0 } }],
      })
      .expect(200);

    const catCId = (
      await request(app.getHttpServer())
        .post("/api/v1/expense-categories")
        .set("Authorization", `Bearer ${ownerCToken}`)
        .send({ name: "Tenant C Rent" })
        .expect(201)
    ).body.id as string;

    const branchCId = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerCToken}`)
        .expect(200)
    ).body.data[0].id as string;

    await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchCId,
        categoryId: catCId,
        paymentMethod: "CASH",
        amount: "10000",
        incurredAt: "2026-11-15T09:00:00.000Z",
      })
      .expect(201);

    const lockedCurrencyRes = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .send({
        settings: [{ key: "finance.currency", value: { currency: "THB", scale: 2 } }],
      })
      .expect(422);
    expect(lockedCurrencyRes.body.code).toBe("CURRENCY_LOCKED");

    // inventory.quantity_scale remains mutable even after transactions exist and stays tenant-isolated
    const updatedQuantityScaleRes = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .send({
        settings: [{ key: "inventory.quantity_scale", value: { scale: 3 } }],
      })
      .expect(200);
    expect(updatedQuantityScaleRes.body.quantityScale).toBe(3);

    const invalidQuantityScaleRes = await request(app.getHttpServer())
      .patch("/api/v1/settings")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .send({
        settings: [{ key: "inventory.quantity_scale", value: { scale: 5 } }],
      })
      .expect(422);
    expect(invalidQuantityScaleRes.body.code).toBe("INVALID_SETTING_VALUE");

    const tenantCProfileRes = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerCToken}`)
      .expect(200);
    expect(tenantCProfileRes.body.quantityScale).toBe(3);

    const tenantBProfileRes = await request(app.getHttpServer())
      .get("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(tenantBProfileRes.body.quantityScale).toBe(2);

    expect(tenantBId.length).toBeGreaterThan(0);
    expect(tenantCId.length).toBeGreaterThan(0);
  });

  it("3. Computes exact decimal Financial/Margin, Inventory Valuation, AR/AP Aging, Expenses & Loyalty reports with cross-tenant & branch isolation", async () => {
    const supplierRes = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "SUP-M5", name: "M5 Cable Supplier", paymentTermsDays: 14 })
      .expect(201);
    const supplierId = supplierRes.body.id as string;

    wireProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "WIRE-M5-REP",
          name: "Report Test Wire",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "2500.00",
          taxRate: "0.00",
          reorderLevel: "100.0",
        })
        .expect(201)
    ).body.id as string;

    const bulbProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "BULB-M5-REP",
          name: "Report Test Bulb",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "1200.00",
          taxRate: "0.00",
          reorderLevel: "2.0",
        })
        .expect(201)
    ).body.id as string;

    // Receive PO for 10 WIRE-M5 @ 1000 = 10,000 open AP
    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId,
        items: [
          {
            productId: wireProductId,
            unitId: pcsUnitId,
            orderedQuantity: "10.0",
            unitCost: "1000.00",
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

    // Opening stock 10 BULB-M5 @ 500
    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: bulbProductId,
        reasonCode: "OPENING",
        quantityDelta: "10.0",
        unitCost: "500.0000",
      })
      .expect(201);

    // Configure Loyalty: 10 MMK/pt, earn 0.01 pts per 1 MMK paid -> 100 pts per 10,000 paid
    await request(app.getHttpServer())
      .put("/api/v1/loyalty/program")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "M5 Report Loyalty",
        isActive: true,
        pointsCurrencyRatio: "10",
        expiryDays: 30,
        allowNegativeClawback: false,
      })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/loyalty/rules")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        ruleType: "EARN_ON_PAID",
        minEligibleAmount: "0",
        pointsPerUnit: "0.0100",
        maxRedeemPercent: "100.00",
        isActive: true,
      })
      .expect(201);

    // Sale 1: 4 WIRE-M5 @ 2500 = 10,000 paid CASH (earns 100.0000 pts)
    const sale1 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        channel: "POS",
        items: [{ productId: wireProductId, unitId: pcsUnitId, quantity: "4" }],
        payments: [{ paymentMethod: "CASH", amount: "10000" }],
      })
      .expect(201);

    // Partial return: 1 WIRE-M5 -> returns 2500, RETURN_IN preserves WAC 1000 (0 does not overwrite 1000!), claws back 25 pts -> 75 pts balance
    const sale1ItemId = sale1.body.invoice.items[0].id as string;
    await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: sale1.body.invoice.id,
        reason: "One unit returned",
        settlementType: "CREDIT_NOTE",
        items: [{ invoiceItemId: sale1ItemId, quantity: "1" }],
      })
      .expect(201);

    // Verify RETURN_IN preserved WAC = 1000.0000 (regression guard for H-01)
    const wireAfterReturn = await request(app.getHttpServer())
      .get(`/api/v1/products/${wireProductId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(wireAfterReturn.body.averageCost).toBe("1000.0000");

    // Sale 2: 4 BULB-M5 @ 1200 = 4,800 unpaid AR
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        channel: "POS",
        items: [{ productId: bulbProductId, unitId: pcsUnitId, quantity: "4" }],
      })
      .expect(201);

    // 1. Sales Summary Report
    const salesRep = await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(salesRep.body.currency).toBe("MMK");
    expect(salesRep.body.summary.invoiceCount).toBe(2);
    expect(salesRep.body.summary.returnCount).toBe(1);
    expect(salesRep.body.summary.grossSalesTotal).toBe("14800.00");
    expect(salesRep.body.summary.returnsTotal).toBe("2500.00");
    expect(salesRep.body.summary.netSalesTotal).toBe("12300.00");
    expect(salesRep.body.summary.grossCogs).toBe("6000.00");
    expect(salesRep.body.summary.returnedCogs).toBe("1000.00");
    expect(salesRep.body.summary.netCogs).toBe("5000.00");
    expect(salesRep.body.summary.grossProfit).toBe("7300.00");
    expect(salesRep.body.paymentsByMethod).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ paymentMethod: "CASH", count: 1, totalAmount: "10000.00" }),
      ]),
    );

    // 2. Inventory Valuation Report + lowStockOnly
    const invFullRep = await request(app.getHttpServer())
      .get("/api/v1/reports/inventory-valuation")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invFullRep.body.summary.totalSkus).toBe(2);
    expect(invFullRep.body.summary.lowStockCount).toBe(1);
    expect(invFullRep.body.summary.totalInventoryValue).toBe("10000.00");

    const invRep = await request(app.getHttpServer())
      .get("/api/v1/reports/inventory-valuation?lowStockOnly=true")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invRep.body.summary.lowStockCount).toBe(1);
    expect(invRep.body.summary.totalInventoryValue).toBe("7000.00");
    expect(invRep.body.data).toHaveLength(1);
    expect(invRep.body.data[0].sku).toBe("WIRE-M5-REP");
    expect(invRep.body.data[0].quantityOnHand).toBe("7.0000");
    expect(invRep.body.data[0].stockValue).toBe("7000.00");

    // 3. AR Aging Report
    const arRep = await request(app.getHttpServer())
      .get("/api/v1/reports/ar-aging")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(arRep.body.summary.totalOutstanding).toBe("4800.00");
    expect(arRep.body.summary.current).toBe("4800.00");
    expect(arRep.body.customers).toEqual([
      expect.objectContaining({
        customerId: custA1Id,
        openInvoiceCount: 1,
        totalOutstanding: "4800.00",
      }),
    ]);

    // 4. AP Aging Report
    const apRep = await request(app.getHttpServer())
      .get("/api/v1/reports/ap-aging")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(apRep.body.summary.totalOutstanding).toBe("10000.00");
    expect(apRep.body.suppliers).toEqual([
      expect.objectContaining({
        supplierId,
        openPurchaseCount: 1,
        totalOutstanding: "10000.00",
      }),
    ]);

    // 5. Expenses Report (full & branch-filtered)
    const expRep = await request(app.getHttpServer())
      .get("/api/v1/reports/expenses?fromDate=2026-11-01&toDate=2026-11-30")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(expRep.body.summary.postedCount).toBe(2);
    expect(expRep.body.summary.totalAmount).toBe("18000.00");
    expect(expRep.body.summary.voidedCount).toBe(1);
    expect(expRep.body.summary.voidedTotal).toBe("5000.00");

    const expBranch1Rep = await request(app.getHttpServer())
      .get(`/api/v1/reports/expenses?branchId=${branchA1Id}&fromDate=2026-11-01&toDate=2026-11-30`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(expBranch1Rep.body.summary.totalAmount).toBe("15000.00");

    // 6. Loyalty Report
    const loyRep = await request(app.getHttpServer())
      .get("/api/v1/reports/loyalty")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(loyRep.body.summary.totalAccounts).toBe(1);
    expect(loyRep.body.summary.totalPositivePoints).toBe("75.0000");
    expect(loyRep.body.summary.estimatedNetLiabilityAmount).toBe("750.00");
    expect(loyRep.body.summary.earnedInPeriod).toBe("100.0000");

    // Seed dead-stock category/product + supplier payment for new Phase-2 reports
    const deadCategoryId = (
      await request(app.getHttpServer())
        .post("/api/v1/categories")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: "Slow Moving Cables" })
        .expect(201)
    ).body.id as string;

    const deadProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "DEAD-M5-REP",
          name: "Dead Stock Wire",
          categoryId: deadCategoryId,
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "800.00",
          taxRate: "0.00",
          reorderLevel: "1.0",
        })
        .expect(201)
    ).body.id as string;

    await request(app.getHttpServer())
      .post("/api/v1/stock-adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        productId: deadProductId,
        reasonCode: "OPENING",
        quantityDelta: "5.0",
        unitCost: "400.0000",
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/purchases/${poRes.body.id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        paymentMethod: "BANK_TRANSFER",
        amount: "4000",
        referenceNo: "KBZ-M5-001",
      })
      .expect(201);

    const todayYangon = new Intl.DateTimeFormat("en-CA", {
      timeZone: "Asia/Yangon",
      year: "numeric",
      month: "2-digit",
      day: "2-digit",
    }).format(new Date());
    const reportRangeQuery = `fromDate=2026-11-01&toDate=${todayYangon}`;

    // 7. Profit & Loss Report
    const pnlRep = await request(app.getHttpServer())
      .get(`/api/v1/reports/profit-loss?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(pnlRep.body.summary.grossSalesTotal).toBe("14800.00");
    expect(pnlRep.body.summary.returnsTotal).toBe("2500.00");
    expect(pnlRep.body.summary.netSalesTotal).toBe("12300.00");
    expect(pnlRep.body.summary.netRevenueExTax).toBe("12300.00");
    expect(pnlRep.body.summary.netCogs).toBe("5000.00");
    expect(pnlRep.body.summary.grossProfit).toBe("7300.00");
    expect(pnlRep.body.summary.operatingExpensesTotal).toBe("18000.00");
    expect(pnlRep.body.summary.netOperatingProfit).toBe("-10700.00");
    expect(pnlRep.body.monthlySeries.length).toBeGreaterThanOrEqual(1);
    expect(pnlRep.body.expenseByCategory).toEqual(
      expect.arrayContaining([
        expect.objectContaining({ categoryName: "Rent & Utilities", totalAmount: "15000.00" }),
        expect.objectContaining({ categoryName: "Delivery & Courier", totalAmount: "3000.00" }),
      ]),
    );

    const pnlBranch1Rep = await request(app.getHttpServer())
      .get(`/api/v1/reports/profit-loss?branchId=${branchA1Id}&${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(pnlBranch1Rep.body.summary.operatingExpensesTotal).toBe("15000.00");
    expect(pnlBranch1Rep.body.summary.netOperatingProfit).toBe("-7700.00");

    // 8. Purchases Summary Report
    const purRep = await request(app.getHttpServer())
      .get(`/api/v1/reports/purchases-summary?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(purRep.body.summary.purchaseCount).toBe(1);
    expect(purRep.body.summary.receivedGrnCount).toBe(1);
    expect(purRep.body.summary.purchaseReturnCount).toBe(0);
    expect(purRep.body.summary.grossPurchasesTotal).toBe("10000.00");
    expect(purRep.body.summary.receivedValueTotal).toBe("10000.00");
    expect(purRep.body.summary.netPurchasesTotal).toBe("10000.00");
    expect(purRep.body.summary.supplierPaymentsTotal).toBe("4000.00");
    expect(purRep.body.summary.currentOutstandingAp).toBe("6000.00");
    expect(purRep.body.bySupplier).toEqual([
      expect.objectContaining({
        supplierId,
        netPurchasesTotal: "10000.00",
        paidInPeriodTotal: "4000.00",
        currentOutstandingAp: "6000.00",
      }),
    ]);
    expect(purRep.body.topProducts[0]).toMatchObject({
      productId: wireProductId,
      quantityReceived: "10.0000",
      totalSpend: "10000.00",
    });
    expect(purRep.body.paymentsByMethod).toEqual([
      { paymentMethod: "BANK_TRANSFER", count: 1, totalAmount: "4000.00" },
    ]);
    expect(purRep.body.upcomingDues.summary.totalOutstanding).toBe("6000.00");

    // 9. Cash Flow Report
    const cfRep = await request(app.getHttpServer())
      .get(`/api/v1/reports/cash-flow?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(cfRep.body.summary.customerCollectionsTotal).toBe("10000.00");
    expect(cfRep.body.summary.otherCashInTotal).toBe("0.00");
    expect(cfRep.body.summary.totalInflows).toBe("10000.00");
    expect(cfRep.body.summary.expensesOutflow).toBe("18000.00");
    expect(cfRep.body.summary.supplierPaymentsOutflow).toBe("4000.00");
    expect(cfRep.body.summary.cashRefundsOutflow).toBe("0.00");
    expect(cfRep.body.summary.totalOutflows).toBe("22000.00");
    expect(cfRep.body.summary.netCashFlow).toBe("-12000.00");
    expect(cfRep.body.summary.openSessionCount).toBe(1);
    expect(cfRep.body.inflowsByMethod).toEqual([
      { paymentMethod: "CASH", count: 1, totalAmount: "10000.00" },
    ]);
    expect(cfRep.body.sessions).toHaveLength(1);

    // 10. Stock Movements Report
    const smRep = await request(app.getHttpServer())
      .get(`/api/v1/reports/stock-movements?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(smRep.body.summary.deadStockSkuCount).toBe(1);
    expect(smRep.body.summary.deadStockWacValue).toBe("2000.00");
    expect(smRep.body.deadStockItems).toEqual([
      expect.objectContaining({
        productId: deadProductId,
        sku: "DEAD-M5-REP",
        wacValue: "2000.00",
        lastSoldAt: null,
      }),
    ]);

    const smCatRep = await request(app.getHttpServer())
      .get(`/api/v1/reports/stock-movements?categoryId=${deadCategoryId}&${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(smCatRep.body.deadStockItems).toHaveLength(1);
    expect(smCatRep.body.topMovedProducts).toEqual([
      expect.objectContaining({
        productId: deadProductId,
        quantityIn: "5.0000",
        quantityOut: "0.0000",
        currentOnHand: "5.0000",
      }),
    ]);

    // Branch-scoped user cannot query Branch A1 reports -> 403 on all reports
    await request(app.getHttpServer())
      .get(`/api/v1/reports/sales-summary?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(403);
    for (const ep of ["profit-loss", "purchases-summary", "cash-flow", "stock-movements"]) {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/${ep}?branchId=${branchA1Id}&${reportRangeQuery}`)
        .set("Authorization", `Bearer ${branch2StaffAToken}`)
        .expect(403);
    }

    // Branch-scoped user on Branch A2 only sees Branch A2's 3,000 expense and zero Branch A1 activity
    const branch2Pnl = await request(app.getHttpServer())
      .get(`/api/v1/reports/profit-loss?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(200);
    expect(branch2Pnl.body.summary.netSalesTotal).toBe("0.00");
    expect(branch2Pnl.body.summary.operatingExpensesTotal).toBe("3000.00");

    const branch2Pur = await request(app.getHttpServer())
      .get(`/api/v1/reports/purchases-summary?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(200);
    expect(branch2Pur.body.summary.purchaseCount).toBe(0);

    const branch2Cf = await request(app.getHttpServer())
      .get(`/api/v1/reports/cash-flow?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(200);
    expect(branch2Cf.body.summary.totalInflows).toBe("0.00");
    expect(branch2Cf.body.summary.expensesOutflow).toBe("3000.00");

    const branch2Sm = await request(app.getHttpServer())
      .get(`/api/v1/reports/stock-movements?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${branch2StaffAToken}`)
      .expect(200);
    expect(branch2Sm.body.summary.totalMovements).toBe(0);

    // Tenant B sees zero across all 10 reports
    const salesB = await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(salesB.body.summary.invoiceCount).toBe(0);
    expect(salesB.body.summary.netSalesTotal).toBe("0.00");

    const invB = await request(app.getHttpServer())
      .get("/api/v1/reports/inventory-valuation")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(invB.body.data).toHaveLength(0);

    const arB = await request(app.getHttpServer())
      .get("/api/v1/reports/ar-aging")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(arB.body.customers).toHaveLength(0);

    const apB = await request(app.getHttpServer())
      .get("/api/v1/reports/ap-aging")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(apB.body.suppliers).toHaveLength(0);

    const expB = await request(app.getHttpServer())
      .get("/api/v1/reports/expenses")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(expB.body.summary.totalAmount).toBe("0.00");

    const loyB = await request(app.getHttpServer())
      .get("/api/v1/reports/loyalty")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(loyB.body.summary.totalAccounts).toBe(0);

    const pnlB = await request(app.getHttpServer())
      .get(`/api/v1/reports/profit-loss?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(pnlB.body.summary.netSalesTotal).toBe("0.00");
    expect(pnlB.body.summary.operatingExpensesTotal).toBe("0.00");

    const purB = await request(app.getHttpServer())
      .get(`/api/v1/reports/purchases-summary?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(purB.body.summary.purchaseCount).toBe(0);
    expect(purB.body.bySupplier).toHaveLength(0);

    const cfB = await request(app.getHttpServer())
      .get(`/api/v1/reports/cash-flow?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(cfB.body.summary.totalInflows).toBe("0.00");
    expect(cfB.body.sessions).toHaveLength(0);

    const smB = await request(app.getHttpServer())
      .get(`/api/v1/reports/stock-movements?${reportRangeQuery}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);
    expect(smB.body.summary.totalMovements).toBe(0);
    expect(smB.body.deadStockItems).toHaveLength(0);

    // Customer Portal gets 403 on all report endpoints
    await request(app.getHttpServer())
      .get("/api/v1/reports/sales-summary")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);
    for (const ep of ["profit-loss", "purchases-summary", "cash-flow", "stock-movements"]) {
      await request(app.getHttpServer())
        .get(`/api/v1/reports/${ep}`)
        .set("Authorization", `Bearer ${custA1PortalToken}`)
        .expect(403);
    }
  });

  it("4. Verifies NumberSequence OBD-10 configuration, platform-only metrics, and x-request-id correlation", async () => {
    const corrId = "m5-corr-trace-123";
    const seqList = await request(app.getHttpServer())
      .get("/api/v1/number-sequences")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("x-request-id", corrId)
      .expect(200);
    expect(seqList.headers["x-request-id"]).toBe(corrId);

    const expenseSeq = (
      seqList.body as Array<{
        id: string;
        entityType: string;
        nextValue: number;
        resetPeriod: string;
      }>
    ).find((s) => s.entityType === "EXPENSE");
    expect(expenseSeq).toBeDefined();
    expect(expenseSeq!.nextValue).toBeGreaterThanOrEqual(4);

    // Regression guard: lowering nextValue below current nextValue is rejected -> 422
    await request(app.getHttpServer())
      .patch(`/api/v1/number-sequences/${expenseSeq!.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ nextValue: 1 })
      .expect(422);

    // Valid update: switch resetPeriod -> NONE and jump nextValue to 10
    const updatedSeq = await request(app.getHttpServer())
      .patch(`/api/v1/number-sequences/${expenseSeq!.id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ resetPeriod: "NONE", nextValue: 10 })
      .expect(200);
    expect(updatedSeq.body.resetPeriod).toBe("NONE");
    expect(updatedSeq.body.nextValue).toBe(10);

    // Next generated expense uses nextValue = 10
    const expNext = await request(app.getHttpServer())
      .post("/api/v1/expenses")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        categoryId: utilitiesCategoryId,
        paymentMethod: "CASH",
        amount: "1000",
        incurredAt: "2026-11-18T10:00:00.000Z",
      })
      .expect(201);
    expect(expNext.body.expenseNumber).toMatch(/^EXP-\d{4}-00010$/);

    // Tenant B gets 404 patching Tenant A sequence
    await request(app.getHttpServer())
      .patch(`/api/v1/number-sequences/${expenseSeq!.id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({ prefix: "HACK-" })
      .expect(404);

    // Platform Metrics endpoint strictly limited to PLATFORM audience
    const metricsRes = await request(app.getHttpServer())
      .get("/api/v1/platform/metrics")
      .set("Authorization", `Bearer ${platformToken}`)
      .expect(200);
    expect(metricsRes.body.uptimeSeconds).toBeGreaterThanOrEqual(0);
    expect(metricsRes.body.dbPool).toBeDefined();
    expect(metricsRes.body.totalRequests).toBeGreaterThan(0);

    await request(app.getHttpServer())
      .get("/api/v1/platform/metrics")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/platform/metrics")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);

    // Native mobile Staff login vs Web/Origin/Platform refresh token isolation
    const ownerAEmail = `m5-owner-a-${runSuffix}@example.local`;
    const webStaffLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(webStaffLogin.body.refreshToken).toBeUndefined();

    const originSpoofLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .set("x-client-platform", "mobile")
      .set("Origin", "http://localhost:3000")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(originSpoofLogin.body.refreshToken).toBeUndefined();

    await platformPool.query(
      "UPDATE platform.users SET last_totp_counter = NULL WHERE email = 'superadmin@retail-erp.local'",
    );

    const totpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
    const platformMobileBlocked = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .set("x-client-platform", "mobile")
      .send({
        email: "superadmin@retail-erp.local",
        password: ADMIN_SEED_PASSWORD,
        surface: "platform",
        mfaCode: generateTotpCode(totpSecret),
      })
      .expect(200);
    expect(platformMobileBlocked.body.refreshToken).toBeUndefined();

    // Legacy mobile-staff JSON refreshToken path is permanently removed:
    // even with x-client-platform: mobile and no Origin, staff login sets HttpOnly cookies and omits refreshToken from JSON.
    const mobileStaffLogin = await request(app.getHttpServer())
      .post("/api/v1/auth/staff/login")
      .set("x-client-platform", "mobile")
      .send({
        domainCode: tenantADomainCode,
        email: ownerAEmail,
        password: "TenantPassword#2026!",
        surface: "staff",
      })
      .expect(200);
    expect(mobileStaffLogin.body.refreshToken).toBeUndefined();
    expect(Array.isArray(mobileStaffLogin.headers["set-cookie"])).toBe(true);

    // Refresh without cookie/body fails with 401 MISSING_REFRESH_TOKEN
    await request(app.getHttpServer())
      .post("/api/v1/auth/refresh")
      .set("x-client-platform", "mobile")
      .send({})
      .expect(401);
  });
});
