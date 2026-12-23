import { randomUUID } from "node:crypto";
import { rm } from "node:fs/promises";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { deflateRawSync } from "node:zlib";
import { type INestApplication } from "@nestjs/common";
import { Test } from "@nestjs/testing";
import { compareDecimal } from "@retail-erp/shared-utils";
import { Pool } from "pg";
import request from "supertest";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { AppModule } from "../src/app.module.js";
import { configureApp } from "../src/app.setup.js";
import { PlatformPrismaService } from "../src/common/infrastructure/database/platform-prisma.service.js";
import { generateTotpCode } from "../src/common/infrastructure/security/totp-mfa.service.js";
import { resolveIntegrationTestDatabaseUrls } from "./test-env.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
const { businessDatabaseUrl: RUNTIME_DB_URL } = resolveIntegrationTestDatabaseUrls(
  "milestone4-portal-loyalty-storage-imports.rls",
);

const ADMIN_SEED_PASSWORD = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";

const MINIMAL_PNG = Buffer.from([
  0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a, 0x00, 0x00, 0x00, 0x0d, 0x49, 0x48, 0x44, 0x52,
  0x00, 0x00, 0x00, 0x01, 0x00, 0x00, 0x00, 0x01, 0x08, 0x06, 0x00, 0x00, 0x00, 0x1f, 0x15, 0xc4,
  0x89, 0x00, 0x00, 0x00, 0x0a, 0x49, 0x44, 0x41, 0x54, 0x78, 0x9c, 0x63, 0x00, 0x01, 0x00, 0x00,
  0x05, 0x00, 0x01, 0x0d, 0x0a, 0x2d, 0xb4, 0x00, 0x00, 0x00, 0x00, 0x49, 0x45, 0x4e, 0x44, 0xae,
  0x42, 0x60, 0x82,
]);

function buildTestXlsx(
  files: ReadonlyArray<{ readonly name: string; readonly content: string }>,
): Buffer {
  const localParts: Buffer[] = [];
  const centralParts: Buffer[] = [];
  let offset = 0;

  for (const file of files) {
    const nameBuf = Buffer.from(file.name, "utf8");
    const rawBuf = Buffer.from(file.content, "utf8");
    const compressed = deflateRawSync(rawBuf);

    const localHeader = Buffer.alloc(30 + nameBuf.length);
    localHeader.writeUInt32LE(0x04034b50, 0);
    localHeader.writeUInt16LE(20, 4);
    localHeader.writeUInt16LE(0, 6);
    localHeader.writeUInt16LE(8, 8);
    localHeader.writeUInt32LE(compressed.length, 18);
    localHeader.writeUInt32LE(rawBuf.length, 22);
    localHeader.writeUInt16LE(nameBuf.length, 26);
    nameBuf.copy(localHeader, 30);
    localParts.push(localHeader, compressed);

    const centralHeader = Buffer.alloc(46 + nameBuf.length);
    centralHeader.writeUInt32LE(0x02014b50, 0);
    centralHeader.writeUInt16LE(20, 4);
    centralHeader.writeUInt16LE(20, 6);
    centralHeader.writeUInt16LE(8, 10);
    centralHeader.writeUInt32LE(compressed.length, 20);
    centralHeader.writeUInt32LE(rawBuf.length, 24);
    centralHeader.writeUInt16LE(nameBuf.length, 28);
    centralHeader.writeUInt32LE(offset, 42);
    nameBuf.copy(centralHeader, 46);
    centralParts.push(centralHeader);

    offset += localHeader.length + compressed.length;
  }

  const centralDir = Buffer.concat(centralParts);
  const eocd = Buffer.alloc(22);
  eocd.writeUInt32LE(0x06054b50, 0);
  eocd.writeUInt16LE(files.length, 8);
  eocd.writeUInt16LE(files.length, 10);
  eocd.writeUInt32LE(centralDir.length, 12);
  eocd.writeUInt32LE(offset, 16);

  return Buffer.concat([...localParts, centralDir, eocd]);
}

function escapeXml(value: string): string {
  return value
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;");
}

function colIndexToLetter(index: number): string {
  let letters = "";
  let n = index + 1;
  while (n > 0) {
    const rem = (n - 1) % 26;
    letters = String.fromCharCode(65 + rem) + letters;
    n = Math.floor((n - 1) / 26);
  }
  return letters;
}

function buildInlineXlsx(rows: ReadonlyArray<ReadonlyArray<string>>): Buffer {
  const rowsXml = rows
    .map((cells, rIdx) => {
      const cellsXml = cells
        .map(
          (val, cIdx) =>
            `<c r="${colIndexToLetter(cIdx)}${rIdx + 1}" t="inlineStr"><is><t>${escapeXml(val)}</t></is></c>`,
        )
        .join("");
      return `<row r="${rIdx + 1}">${cellsXml}</row>`;
    })
    .join("");

  return buildTestXlsx([
    {
      name: "xl/worksheets/sheet1.xml",
      content: `<worksheet xmlns="http://schemas.openxmlformats.org/spreadsheetml/2006/main"><sheetData>${rowsXml}</sheetData></worksheet>`,
    },
  ]);
}

describe("Milestone 4 — Attachments, Portal, Loyalty, Historical Migration, Imports & RLS", () => {
  let app: INestApplication;
  let pgPool: Pool;
  const runSuffix = `m4-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantASlug = "";
  let tenantADomainCode = "";
  let tenantBSlug = "";
  let tenantBDomainCode = "";

  let ownerAToken = "";
  let ownerBToken = "";
  let cashierAToken = "";

  let branchA1Id = "";
  let branchA1Code = "";

  let pcsUnitId = "";
  let mtrUnitId = "";

  let ledProductId = "";
  let walkInAId = "";
  let custA1Id = "";
  let custA1Code = "";
  let custA2Id = "";
  let custB1Id = "";

  const custA1Phone = `0961${Math.floor(1000000 + Math.random() * 8999999)}`;
  const custA2Phone = `0962${Math.floor(1000000 + Math.random() * 8999999)}`;
  const custB1Phone = `0963${Math.floor(1000000 + Math.random() * 8999999)}`;

  let custA1PortalToken = "";
  let custA2PortalToken = "";
  let custB1PortalToken = "";

  let verifiedReceiptAttachmentId = "";
  let migratedInvoiceId = "";
  let livePaidInvoiceA1Id = "";
  let livePaidReceiptA1Id = "";
  let draftInvoiceA1Id = "";
  let customerA2LiveInvoiceId = "";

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

    tenantASlug = `m4-alpha-${runSuffix}`;
    tenantBSlug = `m4-beta-${runSuffix}`;
    const ownerAEmail = `m4-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `m4-owner-b-${runSuffix}@example.local`;
    const cashierEmail = `m4-cashier-a-${runSuffix}@example.local`;

    const createTenantARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantASlug,
        name: `Alpha M4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Alpha M4 Main",
        ownerEmail: ownerAEmail,
        ownerFullName: "Alpha M4 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantAId = createTenantARes.body.id as string;
    tenantADomainCode = createTenantARes.body.domainCode as string;

    const createTenantBRes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: tenantBSlug,
        name: `Beta M4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
        planCode: "starter",
        mainBranchName: "Beta M4 Main",
        ownerEmail: ownerBEmail,
        ownerFullName: "Beta M4 Owner",
        ownerPassword: "TenantPassword#2026!",
      })
      .expect(201);
    tenantBDomainCode = createTenantBRes.body.domainCode as string;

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

    const rolesRes = await request(app.getHttpServer())
      .get("/api/v1/roles")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const cashierRoleId = (rolesRes.body as Array<{ id: string; name: string }>).find(
      (r) => r.name === "Cashier",
    )!.id;

    await request(app.getHttpServer())
      .post("/api/v1/users")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        email: cashierEmail,
        fullName: "Cashier M4",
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

    const branchA = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body.data[0] as { id: string; code: string };
    branchA1Id = branchA.id;
    branchA1Code = branchA.code;

    const drawerA1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          branchId: branchA1Id,
          code: "M4-MAIN",
          name: "Milestone 4 Counter Drawer",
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

    await request(app.getHttpServer())
      .get("/api/v1/branches")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(200);

    const unitsA = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    pcsUnitId = unitsA.find((u) => u.code === "PCS")!.id;
    mtrUnitId = unitsA.find((u) => u.code === "MTR")!.id;

    ledProductId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({
          sku: "LED-M4-12W",
          name: "M4 LED 12W",
          baseUnitId: pcsUnitId,
          defaultSellingPrice: "5000.00",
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
        productId: ledProductId,
        reasonCode: "OPENING",
        quantityDelta: "50.0",
        unitCost: "3000.0000",
      })
      .expect(201);

    const custInitA = await request(app.getHttpServer())
      .get("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    walkInAId = (custInitA.body.data as Array<{ id: string; isWalkIn: boolean }>).find(
      (c) => c.isWalkIn,
    )!.id;

    const custA1Res = await request(app.getHttpServer())
      .post("/api/v1/customers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ name: "Customer A1", phone: custA1Phone })
      .expect(201);
    custA1Id = custA1Res.body.id as string;
    custA1Code = custA1Res.body.code as string;
    expect(custA1Code).toBeTruthy();

    custA2Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerAToken}`)
        .send({ name: "Customer A2", phone: custA2Phone })
        .expect(201)
    ).body.id as string;

    custB1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/customers")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({ name: "Customer B1", phone: custB1Phone })
        .expect(201)
    ).body.id as string;

    for (const entry of [
      { custId: custA1Id, token: ownerAToken, phone: custA1Phone },
      { custId: custA2Id, token: ownerAToken, phone: custA2Phone },
      { custId: custB1Id, token: ownerBToken, phone: custB1Phone },
    ]) {
      await request(app.getHttpServer())
        .post(`/api/v1/customers/${entry.custId}/portal-access`)
        .set("Authorization", `Bearer ${entry.token}`)
        .send({ phone: entry.phone, passcode: "246810" })
        .expect(201);
    }

    custA1PortalToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({ tenantCode: tenantADomainCode, phone: custA1Phone, passcode: "246810" })
        .expect(200)
    ).body.accessToken as string;

    custA2PortalToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({ tenantCode: tenantADomainCode, phone: custA2Phone, passcode: "246810" })
        .expect(200)
    ).body.accessToken as string;

    custB1PortalToken = (
      await request(app.getHttpServer())
        .post("/api/v1/auth/portal/login")
        .send({ tenantCode: tenantBDomainCode, phone: custB1Phone, passcode: "246810" })
        .expect(200)
    ).body.accessToken as string;
  }, 60000);

  afterAll(async () => {
    await pgPool.end();
    await app.close();
    await rm(resolve(currentDir, "../.storage"), { recursive: true, force: true });
    await rm(resolve(currentDir, "../../../.storage"), { recursive: true, force: true });
  });

  it("1. Enforces presigned upload, magic-byte check, attachment Content-Disposition, and cross-tenant isolation", async () => {
    // Reject macro-enabled & SVG extensions at presign
    await request(app.getHttpServer())
      .post("/api/v1/attachments/presign")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        purpose: "IMPORT",
        filename: "macro.xlsm",
        mimeType: "application/vnd.ms-excel.sheet.macroEnabled.12",
        byteSize: 512,
      })
      .expect(422);

    await request(app.getHttpServer())
      .post("/api/v1/attachments/presign")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        purpose: "RECEIPT",
        filename: "xss.svg",
        mimeType: "image/svg+xml",
        byteSize: 512,
      })
      .expect(422);

    // Spoofed PNG (contains SVG/HTML bytes instead of PNG header) fails confirm
    const spoofPresign = await request(app.getHttpServer())
      .post("/api/v1/attachments/presign")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        purpose: "RECEIPT",
        filename: "fake.png",
        mimeType: "image/png",
        byteSize: 256,
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(spoofPresign.body.upload.uploadUrl)
      .field("token", spoofPresign.body.upload.fields.token)
      .attach("file", Buffer.from("<svg><script>alert(1)</script></svg>"), {
        filename: "fake.png",
        contentType: "image/png",
      })
      .expect(204);

    const badConfirm = await request(app.getHttpServer())
      .post("/api/v1/attachments/confirm")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ attachmentId: spoofPresign.body.attachment.id })
      .expect(422);
    expect(badConfirm.body.code).toBe("INVALID_FILE_CONTENT");

    // Unverified attachment cannot be downloaded
    await request(app.getHttpServer())
      .get(`/api/v1/attachments/${spoofPresign.body.attachment.id}/download`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(422);

    // Real PNG receipt presign -> upload -> confirm -> download
    const validPresign = await request(app.getHttpServer())
      .post("/api/v1/attachments/presign")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        purpose: "RECEIPT",
        filename: "paper_inv_001.png",
        mimeType: "image/png",
        byteSize: MINIMAL_PNG.length,
      })
      .expect(201);
    verifiedReceiptAttachmentId = validPresign.body.attachment.id as string;

    await request(app.getHttpServer())
      .post(validPresign.body.upload.uploadUrl)
      .field("token", validPresign.body.upload.fields.token)
      .attach("file", MINIMAL_PNG, { filename: "paper_inv_001.png", contentType: "image/png" })
      .expect(204);

    const confirmRes = await request(app.getHttpServer())
      .post("/api/v1/attachments/confirm")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ attachmentId: verifiedReceiptAttachmentId })
      .expect(200);
    expect(confirmRes.body.status).toBe("VERIFIED");

    const dlRes = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${verifiedReceiptAttachmentId}/download`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);

    const fileDownloadRes = await request(app.getHttpServer())
      .get(dlRes.body.downloadUrl)
      .expect(200);
    expect(fileDownloadRes.headers["content-disposition"]).toContain("attachment;");
    expect(fileDownloadRes.headers["x-content-type-options"]).toBe("nosniff");

    // Tenant B cannot access Tenant A attachment
    await request(app.getHttpServer())
      .get(`/api/v1/attachments/${verifiedReceiptAttachmentId}/download`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
  });

  it("2. Migrates historical paper invoice without touching stock or awarding loyalty points", async () => {
    const histIdemKey = randomUUID();
    const migratePayload = {
      branchId: branchA1Id,
      customerId: custA1Id,
      originalInvoiceNumber: `PAPER-101-${runSuffix}`,
      issuedAt: "2025-11-10T09:00:00Z",
      paidTotal: "4000",
      attachmentId: verifiedReceiptAttachmentId,
      items: [
        {
          productId: ledProductId,
          unitId: pcsUnitId,
          quantity: "1",
          unitPrice: "6000",
        },
        {
          productId: null,
          descriptionSnapshot: "Old Uncatalogued Connector",
          unitId: mtrUnitId,
          quantity: "2",
          unitPrice: "2000",
        },
      ],
    };

    const res1 = await request(app.getHttpServer())
      .post("/api/v1/invoices/historical")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", histIdemKey)
      .send(migratePayload)
      .expect(201);

    migratedInvoiceId = res1.body.id as string;
    expect(res1.body.status).toBe("MIGRATED");
    expect(res1.body.sourceType).toBe("HISTORICAL_MANUAL");
    expect(res1.body.originalInvoiceNumber).toBe(`PAPER-101-${runSuffix}`);
    expect(res1.body.grandTotal).toBe("10000.00");
    expect(res1.body.paidTotal).toBe("4000.00");
    expect(res1.body.outstandingAmount).toBe("6000.00");
    expect(res1.body.items).toHaveLength(2);
    expect(res1.body.items[1].productId).toBeNull();

    // Exact idempotency replay
    const replay = await request(app.getHttpServer())
      .post("/api/v1/invoices/historical")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", histIdemKey)
      .send(migratePayload)
      .expect(201);
    expect(replay.body.id).toBe(migratedInvoiceId);

    // Duplicate originalInvoiceNumber rejected with 409
    await request(app.getHttpServer())
      .post("/api/v1/invoices/historical")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send(migratePayload)
      .expect(409);

    // Verify LED-M4 stock stayed at 50.0000 (ZERO stock deduction)
    const invRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const ledStock = (
      invRes.body.data as Array<{ productId: string; quantityOnHand: string }>
    ).find((b) => b.productId === ledProductId);
    expect(ledStock?.quantityOnHand).toBe("50.0000");

    // Configure loyalty program & rules BEFORE settling historical AR (proves historical AR never earns points!)
    await request(app.getHttpServer())
      .put("/api/v1/loyalty/program")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .send({
        name: "Unauthorized Cashier Edit",
        isActive: true,
        pointsCurrencyRatio: "10",
        expiryDays: 30,
        allowNegativeClawback: true,
      })
      .expect(403);

    await request(app.getHttpServer())
      .put("/api/v1/loyalty/program")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Alpha Loyalty",
        isActive: true,
        pointsCurrencyRatio: "10",
        expiryDays: 30,
        allowNegativeClawback: true,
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

    await request(app.getHttpServer())
      .post("/api/v1/loyalty/rules")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        ruleType: "REDEEM_VALUE",
        minEligibleAmount: "0",
        pointsPerUnit: "0",
        maxRedeemPercent: "50.00",
        isActive: true,
      })
      .expect(201);

    // Pay remaining 6000 of HISTORICAL_MANUAL invoice via CASH -> must award ZERO loyalty points
    await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        paymentMethod: "CASH",
        amount: "6000",
        allocations: [{ invoiceId: migratedInvoiceId, amount: "6000" }],
      })
      .expect(201);

    const loyaltyAfterHist = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(loyaltyAfterHist.body.currentBalance).toBe("0.0000");
  });

  it("3. Enforces Loyalty earn, LOYALTY tender 50% cap, FIFO expiry, return clawback (OBD-08), and payment reversal", async () => {
    // Pay LIVE_SALE 10,000 in CASH -> earns 100.0000 points
    const sale1 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        channel: "POS",
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "2" }],
        payments: [{ paymentMethod: "CASH", amount: "10000" }],
      })
      .expect(201);
    livePaidInvoiceA1Id = sale1.body.invoice.id as string;
    livePaidReceiptA1Id = sale1.body.payments[0].receiptId as string;

    // Create unpaid DRAFT + unpaid FINALIZED (2000 MMK) for LOYALTY tender test + portal exclusion test
    const draftRes = await request(app.getHttpServer())
      .post("/api/v1/invoices")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
      })
      .expect(201);
    draftInvoiceA1Id = draftRes.body.id as string;

    const openSale2 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        channel: "POS",
        items: [
          {
            productId: ledProductId,
            unitId: pcsUnitId,
            quantity: "1",
            actualUnitPrice: "5000",
          },
        ],
        payments: [],
      })
      .expect(201);
    const openInvoice2Id = openSale2.body.invoice.id as string;

    // Exceeding 50% maxRedeemPercent (2501 > 50% of 5000) blocked
    // Wait: 100 pts * 10 MMK/pt = 1000 MMK total balance; let's adjust +200 pts first idempotently!
    const adjKey = randomUUID();
    await request(app.getHttpServer())
      .post("/api/v1/loyalty/adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", adjKey)
      .send({ customerId: custA1Id, pointsDelta: "200", notes: "Test bonus" })
      .expect(201);

    // Replay same adjustment idempotently
    await request(app.getHttpServer())
      .post("/api/v1/loyalty/adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", adjKey)
      .send({ customerId: custA1Id, pointsDelta: "200", notes: "Test bonus" })
      .expect(201);

    const balAfterAdj = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterAdj.body.currentBalance).toBe("300.0000");

    // Attempt over 50% cap (2501 > 2500 on 5000 invoice) -> 422 LOYALTY_REDEEM_CAP_EXCEEDED
    const overCap = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        paymentMethod: "LOYALTY",
        amount: "2501",
        allocations: [{ invoiceId: openInvoice2Id, amount: "2501" }],
      })
      .expect(422);
    expect(overCap.body.code).toBe("LOYALTY_REDEEM_CAP_EXCEEDED");

    // Walk-in LOYALTY blocked
    await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: walkInAId,
        channel: "POS",
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
        payments: [{ paymentMethod: "LOYALTY", amount: "5000" }],
      })
      .expect(422);

    // Valid LOYALTY payment of 2000 MMK (consumes 200.0000 pts) -> balance drops to 100.0000
    const loyaltyPay = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        paymentMethod: "LOYALTY",
        amount: "2000",
        allocations: [{ invoiceId: openInvoice2Id, amount: "2000" }],
      })
      .expect(201);

    const balAfterRedeem = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterRedeem.body.currentBalance).toBe("100.0000");

    // Reverse LOYALTY payment -> restores 200.0000 pts -> balance back to 300.0000
    await request(app.getHttpServer())
      .post(`/api/v1/payments/${loyaltyPay.body.id}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Customer switched to cash" })
      .expect(200);

    const balAfterReverse = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterReverse.body.currentBalance).toBe("300.0000");

    // Adjust -290 pts so balance is 10.0000, then return 100% of sale1 (100 pts clawback) under allowNegativeClawback=true -> -90.0000
    await request(app.getHttpServer())
      .post("/api/v1/loyalty/adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ customerId: custA1Id, pointsDelta: "-290", notes: "Simulate spent balance" })
      .expect(201);

    const sale1Detail = await request(app.getHttpServer())
      .get(`/api/v1/invoices/${livePaidInvoiceA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    const sale1ItemId = sale1Detail.body.items[0].id as string;

    const negReturn = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: livePaidInvoiceA1Id,
        reason: "Negative balance clawback test",
        settlementType: "CREDIT_NOTE",
        items: [{ invoiceItemId: sale1ItemId, quantity: "2" }],
      })
      .expect(201);
    expect(negReturn.body.loyaltyRefundDeduction).toBe("0.00");

    const balAfterNegClawback = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(balAfterNegClawback.body.currentBalance).toBe("-90.0000");

    // Switch allowNegativeClawback = false (OBD-08 refund deduction) & verify on CUST-A2
    await request(app.getHttpServer())
      .put("/api/v1/loyalty/program")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: "Alpha Loyalty",
        isActive: true,
        pointsCurrencyRatio: "10",
        expiryDays: 30,
        allowNegativeClawback: false,
      })
      .expect(200);

    const saleA2 = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA2Id,
        channel: "POS",
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "2" }],
        payments: [{ paymentMethod: "CASH", amount: "10000" }],
      })
      .expect(201);
    customerA2LiveInvoiceId = saleA2.body.invoice.id as string;
    const saleA2ItemId = saleA2.body.invoice.items[0].id as string;

    // Spend 80 pts out of 100 pts (balance -> 20 pts) via adjustment, leaving 80 shortfall -> 80 * 10 = 800 MMK deduction!
    await request(app.getHttpServer())
      .post("/api/v1/loyalty/adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ customerId: custA2Id, pointsDelta: "-80", notes: "Simulate spent before return" })
      .expect(201);

    const deductReturn = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: customerA2LiveInvoiceId,
        reason: "Refund deduction clawback test",
        settlementType: "CREDIT_NOTE",
        items: [{ invoiceItemId: saleA2ItemId, quantity: "2" }],
      })
      .expect(201);
    expect(deductReturn.body.totalRefundAmount).toBe("10000.00");
    expect(deductReturn.body.loyaltyRefundDeduction).toBe("800.00");

    // Verify CustomerCredit created for A2 is net 9200.00 (10000 - 800)
    const creditsA2 = await request(app.getHttpServer())
      .get(`/api/v1/customers/${custA2Id}/credits`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(creditsA2.body[0].originalAmount).toBe("9200.00");

    // Verify FIFO expiry sweep via STAFF SQL backdating an open lot's expires_at on A2 -> add +30 pts lot, expire it, sweep
    await request(app.getHttpServer())
      .post("/api/v1/loyalty/adjustments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ customerId: custA2Id, pointsDelta: "30", notes: "Lot to expire" })
      .expect(201);

    const client = await pgPool.connect();
    try {
      await client.query("BEGIN");
      await client.query(
        "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
        [tenantAId],
      );
      const updateRes = await client.query(
        `UPDATE "business"."loyalty_point_lots"
         SET "expires_at" = now() - interval '1 hour'
         WHERE "tenant_id" = $1::uuid AND "earned_points" = 30`,
        [tenantAId],
      );
      expect(updateRes.rowCount).toBe(1);
      await client.query("COMMIT");
    } finally {
      client.release();
    }

    const sweepRes = await request(app.getHttpServer())
      .post("/api/v1/loyalty/expire-sweep")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(sweepRes.body.accountsSwept).toBe(1);
    expect(compareDecimal(sweepRes.body.pointsExpired, "30")).toBe(0);

    // M-01 regression: reversed payment allocation + replacement payment + sales return must NOT double-claw back
    const m01Sale = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA2Id,
        channel: "POS",
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
        payments: [],
      })
      .expect(201);
    const m01InvoiceId = m01Sale.body.invoice.id as string;
    const m01ItemId = m01Sale.body.invoice.items[0].id as string;

    const p1Res = await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA2Id,
        paymentMethod: "CASH",
        amount: "5000",
        allocations: [{ invoiceId: m01InvoiceId, amount: "5000" }],
      })
      .expect(201);

    await request(app.getHttpServer())
      .post(`/api/v1/payments/${p1Res.body.id}/reverse`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ reason: "Mistyped payment test M-01" })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/payments")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA2Id,
        paymentMethod: "CASH",
        amount: "5000",
        allocations: [{ invoiceId: m01InvoiceId, amount: "5000" }],
      })
      .expect(201);

    const m01Return = await request(app.getHttpServer())
      .post("/api/v1/sales-returns")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        invoiceId: m01InvoiceId,
        reason: "M-01 non-double-clawback verification",
        settlementType: "CREDIT_NOTE",
        items: [{ invoiceItemId: m01ItemId, quantity: "1" }],
      })
      .expect(201);
    expect(m01Return.body.loyaltyRefundDeduction).toBe("0.00");

    const m01Acc = await request(app.getHttpServer())
      .get(`/api/v1/loyalty/accounts/${custA2Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(m01Acc.body.currentBalance).toBe("0.0000");
  });

  it("4. Enforces Pattern C dual RLS isolation across all /portal/* routes and append-only triggers", async () => {
    // /portal/me includes loyaltyBalance
    const meA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/me")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(meA1.body.loyaltyBalance).toBe("-90.0000");

    // /portal/invoices excludes DRAFT and shows FINALIZED + MIGRATED for CUST-A1 only
    const invListA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/invoices")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    const invIds = (invListA1.body.data as Array<{ id: string }>).map((i) => i.id);
    expect(invIds).toContain(migratedInvoiceId);
    expect(invIds).toContain(livePaidInvoiceA1Id);
    expect(invIds).not.toContain(draftInvoiceA1Id);
    expect(invIds).not.toContain(customerA2LiveInvoiceId);

    // /portal/invoices/:id succeeds on own finalized/migrated and returns 404 on DRAFT, CUST-A2, and Tenant B
    const detailA1 = await request(app.getHttpServer())
      .get(`/api/v1/portal/invoices/${migratedInvoiceId}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(detailA1.body.items).toHaveLength(2);

    await request(app.getHttpServer())
      .get(`/api/v1/portal/invoices/${draftInvoiceA1Id}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/portal/invoices/${livePaidInvoiceA1Id}`)
      .set("Authorization", `Bearer ${custA2PortalToken}`)
      .expect(404);

    await request(app.getHttpServer())
      .get(`/api/v1/portal/invoices/${livePaidInvoiceA1Id}`)
      .set("Authorization", `Bearer ${custB1PortalToken}`)
      .expect(404);

    // /portal/receipts & /portal/receipts/:id
    const recListA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/receipts")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(
      (recListA1.body.data as Array<{ id: string }>).some((r) => r.id === livePaidReceiptA1Id),
    ).toBe(true);

    const recDetailA1 = await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${livePaidReceiptA1Id}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(recDetailA1.body.allocations.length).toBeGreaterThanOrEqual(1);

    await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${livePaidReceiptA1Id}`)
      .set("Authorization", `Bearer ${custA2PortalToken}`)
      .expect(404);

    // /portal/loyalty
    const loyaltyA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/loyalty")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(loyaltyA1.body.currentBalance).toBe("-90.0000");
    expect(loyaltyA1.body.transactions.length).toBeGreaterThanOrEqual(1);

    // Audience cross-blocks: staff token cannot call /portal/*; customer token cannot call /loyalty/program
    await request(app.getHttpServer())
      .get("/api/v1/portal/loyalty")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(403);
    await request(app.getHttpServer())
      .get("/api/v1/loyalty/program")
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(403);

    // Direct PostgreSQL retail_erp_app RLS & Immutability verification
    const client = await pgPool.connect();
    try {
      // Customer context sees 0 rows in Pattern A tables and only own customer in Pattern C
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantAId]);
      await client.query("SELECT set_config('app.actor_type', 'CUSTOMER', true)");
      await client.query("SELECT set_config('app.current_customer_id', $1, true)", [custA1Id]);

      for (const patATable of [
        "loyalty_programs",
        "loyalty_rules",
        "loyalty_point_lots",
        "import_batches",
        "file_attachments",
      ]) {
        const res = await client.query(
          `SELECT count(*)::int AS cnt FROM "business"."${patATable}"`,
        );
        expect(res.rows[0].cnt).toBe(0);
      }

      const acctRows = await client.query(
        `SELECT "customer_id" FROM "business"."loyalty_accounts"`,
      );
      expect(acctRows.rows.every((r) => r.customer_id === custA1Id)).toBe(true);

      await client.query("ROLLBACK");

      // Even under STAFF context, UPDATE/DELETE on append-only loyalty_transactions is blocked by PostgreSQL (42501)
      await client.query("BEGIN");
      await client.query("SELECT set_config('app.current_tenant_id', $1, true)", [tenantAId]);
      await client.query("SELECT set_config('app.actor_type', 'STAFF', true)");
      await expect(
        client.query(`DELETE FROM "business"."loyalty_transactions" WHERE "tenant_id" = $1::uuid`, [
          tenantAId,
        ]),
      ).rejects.toMatchObject({ code: "42501" });
      await client.query("ROLLBACK");
    } finally {
      client.release();
    }
  });

  it("5. Parses & commits CSV/XLSX imports (PRODUCTS, OPENING_STOCK, CUSTOMERS, HISTORICAL_INVOICES) and blocks formulas/macros", async () => {
    // Reject formula (<f>) XLSX workbook cleanly (422 EXCEL_FORMULA_NOT_ALLOWED)
    const formulaXlsx = buildTestXlsx([
      {
        name: "xl/worksheets/sheet1.xml",
        content: `<worksheet><sheetData><row r="1"><c r="A1" t="inlineStr"><is><t>code</t></is></c></row><row r="2"><c r="A2"><f>1+1</f><v>2</v></c></row></sheetData></worksheet>`,
      },
    ]);
    const formulaRes = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "CUSTOMERS")
      .attach("file", formulaXlsx, {
        filename: "formula.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
      .expect(422);
    expect(formulaRes.body.code).toBe("EXCEL_FORMULA_NOT_ALLOWED");

    // Cashier lacks products.write -> 403 on PRODUCTS import preview
    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${cashierAToken}`)
      .field("importType", "PRODUCTS")
      .attach(
        "file",
        Buffer.from("sku,name,base_unit_code,default_selling_price\nP1,N1,PCS,100\n"),
        {
          filename: "p.csv",
          contentType: "text/csv",
        },
      )
      .expect(403);

    // 1) Import PRODUCTS via CSV including CSV formula-injection payload in free-text name (neutralized!)
    const prodCsv = Buffer.from(
      `sku,name,base_unit_code,default_selling_price,tax_rate\nIMP-SW-${runSuffix},"=CMD|' /C calc'!A0 Switch",PCS,2500,0\n`,
      "utf8",
    );
    const prodPrev = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "PRODUCTS")
      .attach("file", prodCsv, { filename: "products.csv", contentType: "text/csv" })
      .expect(201);
    expect(prodPrev.body.validRows).toBe(1);
    expect(prodPrev.body.previewSample[0].name.startsWith("'=")).toBe(true);

    const commitKey1 = randomUUID();
    const prodCommit = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", commitKey1)
      .send({ batchId: prodPrev.body.id })
      .expect(200);
    expect(prodCommit.body.appliedCount).toBe(1);
    expect(prodCommit.body.batch.status).toBe("COMMITTED");

    // Same Idempotency-Key replays cached 200; NEW key on already-committed batch -> 409
    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", commitKey1)
      .send({ batchId: prodPrev.body.id })
      .expect(200);

    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ batchId: prodPrev.body.id })
      .expect(409);

    // 2) Import OPENING_STOCK via CSV & verify stock balance + WAC
    const stockCsv = Buffer.from(
      `branch_code,sku,quantity,unit_cost\n${branchA1Code},IMP-SW-${runSuffix},40,1500\n`,
      "utf8",
    );
    const stockPrev = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "OPENING_STOCK")
      .attach("file", stockCsv, { filename: "stock.csv", contentType: "text/csv" })
      .expect(201);

    await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ batchId: stockPrev.body.id })
      .expect(200);

    const invAfterImport = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchA1Id}&search=IMP-SW-${runSuffix}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterImport.body.data[0].quantityOnHand).toBe("40.0000");
    expect(invAfterImport.body.data[0].averageCost).toBe("1500.0000");

    // 3) Import HISTORICAL_INVOICES via real multi-line .xlsx & confirm zero stock deduction!
    const histXlsx = buildInlineXlsx([
      [
        "branch_code",
        "customer_code",
        "original_invoice_number",
        "issued_at",
        "sku",
        "description",
        "unit_code",
        "quantity",
        "unit_price",
        "paid_total",
      ],
      [
        branchA1Code,
        custA1Code,
        `XLSX-HIST-${runSuffix}`,
        "2025-10-01T00:00:00Z",
        `IMP-SW-${runSuffix}`,
        "Imported Mapped Line",
        "PCS",
        "5",
        "2500",
        "2500",
      ],
      [
        branchA1Code,
        custA1Code,
        `XLSX-HIST-${runSuffix}`,
        "2025-10-01T00:00:00Z",
        "",
        "Unmapped Paper Adapter",
        "PCS",
        "2",
        "1000",
        "2500",
      ],
    ]);

    const histPrev = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/preview")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .field("importType", "HISTORICAL_INVOICES")
      .attach("file", histXlsx, {
        filename: "historical.xlsx",
        contentType: "application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
      })
      .expect(201);
    expect(histPrev.body.validRows).toBe(2);

    const histCommit = await request(app.getHttpServer())
      .post("/api/v1/imports/excel/commit")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({ batchId: histPrev.body.id })
      .expect(200);
    expect(histCommit.body.appliedCount).toBe(1);

    // Stock of IMP-SW MUST stay 40.0000 (ZERO stock deduction on HISTORICAL_IMPORT!)
    const invAfterHist = await request(app.getHttpServer())
      .get(`/api/v1/inventory?branchId=${branchA1Id}&search=IMP-SW-${runSuffix}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(invAfterHist.body.data[0].quantityOnHand).toBe("40.0000");

    // Tenant B cannot inspect Tenant A's import batch
    await request(app.getHttpServer())
      .get(`/api/v1/imports/excel/${histPrev.body.id}`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);
  });

  it("6. Enforces Portal receipt branding allowlist, cross-tenant settings isolation, and Portal search RLS + DRAFT exclusion", async () => {
    const minimalPngDataUrl = `data:image/png;base64,${MINIMAL_PNG.toString("base64")}`;

    // Seed Tenant A shop.profile (public branding/wallets + private keys) and receipt.footer_note
    const tenantAName = `Alpha M4 Electrical ${runSuffix}`;
    const tenantANameSecondary = "အယ်လ်ဖာ လျှပ်စစ်ဆိုင်";
    await request(app.getHttpServer())
      .patch("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        name: tenantAName,
        nameSecondary: tenantANameSecondary,
        tagline: "Alpha Electrical & Lighting • Yangon",
        phone: "09250001111",
        address: "No. 42, Alpha Market Road, Yangon",
        receiptHeaderNote: "Genuine Alpha Supplies",
        receiptFooterNote: "Thank you for shopping with Alpha!",
        kbzPayPhone: "09250001112",
        kbzPayName: "Alpha KBZPay Official",
        wavePayPhone: "09250001113",
        wavePayName: "Alpha WavePay Official",
        taxId: "TIN-ALPHA-PRIVATE-999",
        email: "private-alpha@example.local",
        facebookPage: "facebook.com/AlphaPrivateShop",
        logoUrl: minimalPngDataUrl,
      })
      .expect(200);

    // Seed distinct Tenant B shop.profile + receipt.footer_note to prove zero cross-tenant leakage
    const tenantBName = `Beta M4 Electrical ${runSuffix}`;
    const tenantBNameSecondary = "ဘီတာ လျှပ်စစ်ဆိုင်";
    await request(app.getHttpServer())
      .patch("/api/v1/settings/shop-profile")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .send({
        name: tenantBName,
        nameSecondary: tenantBNameSecondary,
        tagline: "BETA-ONLY-TAGLINE",
        phone: "09999990001",
        address: "No. 99, Beta Secret Street",
        receiptHeaderNote: "BETA-HEADER-ONLY",
        receiptFooterNote: "BETA-FOOTER-ONLY",
        kbzPayPhone: "09999990002",
        kbzPayName: "BETA-KBZ-ONLY",
        wavePayPhone: "09999990003",
        wavePayName: "BETA-WAVE-ONLY",
        taxId: "TIN-BETA-PRIVATE-888",
        email: "private-beta@example.local",
        facebookPage: "facebook.com/BetaPrivateShop",
        logoUrl: minimalPngDataUrl,
      })
      .expect(200);

    // Provision Tenant B branch/drawer/cashier session/product/stock so Customer B1 has a real finalized invoice + receipt
    const branchB1Id = (
      await request(app.getHttpServer())
        .get("/api/v1/branches")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200)
    ).body.data[0].id as string;

    const drawerB1Id = (
      await request(app.getHttpServer())
        .post("/api/v1/cash/drawers")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({
          branchId: branchB1Id,
          code: "M4-B-MAIN",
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

    const unitsB = (
      await request(app.getHttpServer())
        .get("/api/v1/units")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .expect(200)
    ).body as Array<{ id: string; code: string }>;
    const pcsUnitBId = unitsB.find((u) => u.code === "PCS")!.id;

    const productBId = (
      await request(app.getHttpServer())
        .post("/api/v1/products")
        .set("Authorization", `Bearer ${ownerBToken}`)
        .send({
          sku: `LED-B-M4-${runSuffix}`,
          name: "Beta M4 LED 12W",
          baseUnitId: pcsUnitBId,
          defaultSellingPrice: "5000.00",
          taxRate: "0.00",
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
        unitCost: "3000.0000",
      })
      .expect(201);

    const sharedInvoiceToken = `SHARED-INV-RLS-${runSuffix}`;
    const sharedReceiptRefPrefix = `REF-SHARED-${runSuffix}`;
    const draftOnlyToken = `DRAFT-SECRET-${runSuffix}`;
    const a2OnlyToken = `A2-PRIVATE-${runSuffix}`;
    const b1OnlyToken = `B1-TENANTB-${runSuffix}`;

    // Customer A1: finalized paid invoice with Myanmar letter ဝ (U+101D) + င့် (U+103A U+1037)
    const saleA1Search = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        channel: "POS",
        // Contains Myanmar letter ဝ (U+101D) and non-NFC င့် (U+103A U+1037)
        notes: `\u101dယ်ယူ နှင\u103a\u1037 ${sharedInvoiceToken} A1-VISIBLE`,
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
        payments: [
          {
            paymentMethod: "BANK_TRANSFER",
            amount: "5000",
            referenceNo: `${sharedReceiptRefPrefix}-A1`,
            notes: `A1 receipt note ${runSuffix}`,
          },
        ],
      })
      .expect(201);
    const invoiceA1SearchId = saleA1Search.body.invoice.id as string;
    const receiptA1SearchId = saleA1Search.body.payments[0].receiptId as string;

    // Customer A1: DRAFT invoice carrying both a DRAFT-only token and the shared token (must NEVER appear)
    const draftA1Search = await request(app.getHttpServer())
      .post("/api/v1/invoices")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        customerId: custA1Id,
        notes: `${draftOnlyToken} ${sharedInvoiceToken} \u101dယ်ယူ နှင\u103a\u1037`,
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
      })
      .expect(201);
    const draftA1SearchId = draftA1Search.body.id as string;

    // Customer A2 (same tenant): finalized paid invoice + receipt
    const saleA2Search = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchA1Id,
        customerId: custA2Id,
        channel: "POS",
        notes: `${a2OnlyToken} ${sharedInvoiceToken}`,
        items: [{ productId: ledProductId, unitId: pcsUnitId, quantity: "1" }],
        payments: [
          {
            paymentMethod: "BANK_TRANSFER",
            amount: "5000",
            referenceNo: `${sharedReceiptRefPrefix}-A2`,
            notes: `A2 receipt note ${runSuffix}`,
          },
        ],
      })
      .expect(201);
    const invoiceA2SearchId = saleA2Search.body.invoice.id as string;
    const invoiceA2SearchNumber = saleA2Search.body.invoice.invoiceNumber as string;
    const receiptA2SearchId = saleA2Search.body.payments[0].receiptId as string;

    // Customer B1 (Tenant B): finalized paid invoice + receipt
    const saleB1Search = await request(app.getHttpServer())
      .post("/api/v1/sales/checkout")
      .set("Authorization", `Bearer ${ownerBToken}`)
      .set("Idempotency-Key", randomUUID())
      .send({
        branchId: branchB1Id,
        customerId: custB1Id,
        channel: "POS",
        notes: `${b1OnlyToken} ${sharedInvoiceToken}`,
        items: [{ productId: productBId, unitId: pcsUnitBId, quantity: "1" }],
        payments: [
          {
            paymentMethod: "BANK_TRANSFER",
            amount: "5000",
            referenceNo: `${sharedReceiptRefPrefix}-B1`,
            notes: `B1 receipt note ${runSuffix}`,
          },
        ],
      })
      .expect(201);
    const invoiceB1SearchId = saleB1Search.body.invoice.id as string;
    const invoiceB1SearchNumber = saleB1Search.body.invoice.invoiceNumber as string;
    const receiptB1SearchId = saleB1Search.body.payments[0].receiptId as string;

    // --- 1) Portal receipt branding allowlist & cross-tenant settings isolation ---
    const recDetailA1Res = await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptA1SearchId}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);

    expect(recDetailA1Res.body).toMatchObject({
      id: receiptA1SearchId,
      tenantName: tenantAName,
      tenantNameSecondary: tenantANameSecondary,
      shopTagline: "Alpha Electrical & Lighting • Yangon",
      shopPhone: "09250001111",
      shopAddress: "No. 42, Alpha Market Road, Yangon",
      receiptHeaderNote: "Genuine Alpha Supplies",
      footerNote: "Thank you for shopping with Alpha!",
      kbzPayPhone: "09250001112",
      kbzPayName: "Alpha KBZPay Official",
      wavePayPhone: "09250001113",
      wavePayName: "Alpha WavePay Official",
    });

    // Private shop.profile fields MUST NOT be exposed on portal receipt detail
    expect(recDetailA1Res.body).not.toHaveProperty("taxId");
    expect(recDetailA1Res.body).not.toHaveProperty("email");
    expect(recDetailA1Res.body).not.toHaveProperty("facebookPage");
    expect(recDetailA1Res.body).not.toHaveProperty("logoUrl");

    const recDetailA1Json = JSON.stringify(recDetailA1Res.body);
    expect(recDetailA1Json).not.toContain("TIN-ALPHA-PRIVATE-999");
    expect(recDetailA1Json).not.toContain("private-alpha@example.local");
    expect(recDetailA1Json).not.toContain("AlphaPrivateShop");
    expect(recDetailA1Json).not.toContain("data:image/png;base64");

    // Tenant B settings MUST NEVER blend into Tenant A's portal receipt
    expect(recDetailA1Json).not.toContain("BETA-ONLY");
    expect(recDetailA1Json).not.toContain("BETA-HEADER-ONLY");
    expect(recDetailA1Json).not.toContain("BETA-FOOTER-ONLY");
    expect(recDetailA1Json).not.toContain("BETA-KBZ-ONLY");
    expect(recDetailA1Json).not.toContain("BETA-WAVE-ONLY");
    expect(recDetailA1Json).not.toContain("09999990001");
    expect(recDetailA1Json).not.toContain("TIN-BETA-PRIVATE-888");
    expect(recDetailA1Json).not.toContain(tenantBName);

    // Tenant B Customer B1 sees ONLY Tenant B's allowlisted branding and zero private/Tenant A fields
    const recDetailB1Res = await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptB1SearchId}`)
      .set("Authorization", `Bearer ${custB1PortalToken}`)
      .expect(200);
    expect(recDetailB1Res.body).toMatchObject({
      id: receiptB1SearchId,
      tenantName: tenantBName,
      tenantNameSecondary: tenantBNameSecondary,
      shopTagline: "BETA-ONLY-TAGLINE",
      shopPhone: "09999990001",
      shopAddress: "No. 99, Beta Secret Street",
      receiptHeaderNote: "BETA-HEADER-ONLY",
      footerNote: "BETA-FOOTER-ONLY",
      kbzPayPhone: "09999990002",
      kbzPayName: "BETA-KBZ-ONLY",
      wavePayPhone: "09999990003",
      wavePayName: "BETA-WAVE-ONLY",
    });
    expect(recDetailB1Res.body).not.toHaveProperty("taxId");
    expect(recDetailB1Res.body).not.toHaveProperty("email");
    expect(recDetailB1Res.body).not.toHaveProperty("facebookPage");
    expect(recDetailB1Res.body).not.toHaveProperty("logoUrl");
    const recDetailB1Json = JSON.stringify(recDetailB1Res.body);
    expect(recDetailB1Json).not.toContain("TIN-BETA-PRIVATE-888");
    expect(recDetailB1Json).not.toContain("Alpha Electrical");
    expect(recDetailB1Json).not.toContain(tenantAName);

    // Customer A1 requesting Customer A2's receipt or Tenant B's receipt MUST return 404
    await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptA2SearchId}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptB1SearchId}`)
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(404);
    await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptA1SearchId}`)
      .set("Authorization", `Bearer ${custB1PortalToken}`)
      .expect(404);

    // Direct PostgreSQL retail_erp_app check: CUSTOMER actor still sees 0 rows in business.settings
    const settingsClient = await pgPool.connect();
    try {
      await settingsClient.query("BEGIN");
      await settingsClient.query("SELECT set_config('app.current_tenant_id', $1, true)", [
        tenantAId,
      ]);
      await settingsClient.query("SELECT set_config('app.actor_type', 'CUSTOMER', true)");
      await settingsClient.query("SELECT set_config('app.current_customer_id', $1, true)", [
        custA1Id,
      ]);
      const settingsRes = await settingsClient.query(
        `SELECT count(*)::int AS cnt FROM "business"."settings"`,
      );
      expect(settingsRes.rows[0].cnt).toBe(0);
      await settingsClient.query("ROLLBACK");
    } finally {
      settingsClient.release();
    }

    // --- 2) Portal invoices ?search= RLS, Myanmar variant equivalence & DRAFT isolation ---
    // Shared token matches A1 finalized, A1 DRAFT, A2 finalized, and B1 finalized -> returns ONLY A1 finalized
    const sharedInvSearchRes = await request(app.getHttpServer())
      .get("/api/v1/portal/invoices")
      .query({ search: sharedInvoiceToken })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    const sharedInvIds = (sharedInvSearchRes.body.data as Array<{ id: string }>).map((i) => i.id);
    expect(sharedInvIds).toEqual([invoiceA1SearchId]);
    expect(sharedInvIds).not.toContain(draftA1SearchId);
    expect(sharedInvIds).not.toContain(invoiceA2SearchId);
    expect(sharedInvIds).not.toContain(invoiceB1SearchId);

    // Myanmar Unicode variant query: digit ၀ (U+1040) <-> letter ဝ (U+101D) and င့် (U+1037 U+103A) <-> င့် (U+103A U+1037)
    const myanmarVariantInvRes = await request(app.getHttpServer())
      .get("/api/v1/portal/invoices")
      .query({ search: `\u1040ယ်ယူ နှင\u1037\u103a ${sharedInvoiceToken}` })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect((myanmarVariantInvRes.body.data as Array<{ id: string }>).map((i) => i.id)).toEqual([
      invoiceA1SearchId,
    ]);

    // Exact search for Customer A1's own DRAFT invoice note -> 0 rows
    const draftSearchRes = await request(app.getHttpServer())
      .get("/api/v1/portal/invoices")
      .query({ search: draftOnlyToken })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect(draftSearchRes.body.data).toEqual([]);
    expect(draftSearchRes.body.meta.totalItems).toBe(0);

    // Exact searches for Customer A2's unique invoice number/notes and Tenant B's unique notes -> 0 rows
    for (const forbiddenQuery of [a2OnlyToken, invoiceA2SearchNumber, b1OnlyToken]) {
      const forbiddenInvRes = await request(app.getHttpServer())
        .get("/api/v1/portal/invoices")
        .query({ search: forbiddenQuery })
        .set("Authorization", `Bearer ${custA1PortalToken}`)
        .expect(200);
      expect(forbiddenInvRes.body.data).toEqual([]);
      expect(forbiddenInvRes.body.meta.totalItems).toBe(0);
    }

    // Searching by Tenant B's invoiceNumber (which collides with Tenant A's INV-*-00001 sequence) must NEVER leak Tenant B's row
    const sameNumberInvRes = await request(app.getHttpServer())
      .get("/api/v1/portal/invoices")
      .query({ search: invoiceB1SearchNumber })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    const sameNumberInvIds = (sameNumberInvRes.body.data as Array<{ id: string }>).map((i) => i.id);
    expect(sameNumberInvIds).not.toContain(invoiceB1SearchId);
    expect(sameNumberInvIds).not.toContain(invoiceA2SearchId);
    expect(sameNumberInvIds).not.toContain(draftA1SearchId);

    // --- 3) Portal receipts ?search= RLS isolation ---
    // Fetch exact receipt numbers for A2 and B1 under their own portal tokens for negative search tests
    const recDetailA2Res = await request(app.getHttpServer())
      .get(`/api/v1/portal/receipts/${receiptA2SearchId}`)
      .set("Authorization", `Bearer ${custA2PortalToken}`)
      .expect(200);
    const receiptA2Number = recDetailA2Res.body.receiptNumber as string;
    const receiptB1Number = recDetailB1Res.body.receiptNumber as string;

    // Shared referenceNo prefix matches A1, A2, and B1 -> Customer A1 sees ONLY A1's receipt
    const sharedRecSearchA1 = await request(app.getHttpServer())
      .get("/api/v1/portal/receipts")
      .query({ search: sharedReceiptRefPrefix })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    expect((sharedRecSearchA1.body.data as Array<{ id: string }>).map((r) => r.id)).toEqual([
      receiptA1SearchId,
    ]);

    // Exact searches for Customer A2's receipt (referenceNo & receiptNumber) and Tenant B's unique referenceNo -> 0 rows
    for (const forbiddenReceiptQuery of [
      `${sharedReceiptRefPrefix}-A2`,
      receiptA2Number,
      `${sharedReceiptRefPrefix}-B1`,
    ]) {
      const forbiddenRecRes = await request(app.getHttpServer())
        .get("/api/v1/portal/receipts")
        .query({ search: forbiddenReceiptQuery })
        .set("Authorization", `Bearer ${custA1PortalToken}`)
        .expect(200);
      expect(forbiddenRecRes.body.data).toEqual([]);
      expect(forbiddenRecRes.body.meta.totalItems).toBe(0);
    }

    // Searching by Tenant B's receiptNumber (which collides with Tenant A's RCP-*-00001 sequence) must NEVER leak Tenant B's row
    const sameNumberRecRes = await request(app.getHttpServer())
      .get("/api/v1/portal/receipts")
      .query({ search: receiptB1Number })
      .set("Authorization", `Bearer ${custA1PortalToken}`)
      .expect(200);
    const sameNumberRecIds = (sameNumberRecRes.body.data as Array<{ id: string }>).map((r) => r.id);
    expect(sameNumberRecIds).not.toContain(receiptB1SearchId);
    expect(sameNumberRecIds).not.toContain(receiptA2SearchId);

    // Shared prefix queried as Customer B1 returns ONLY Tenant B's receipt
    const sharedRecSearchB1 = await request(app.getHttpServer())
      .get("/api/v1/portal/receipts")
      .query({ search: sharedReceiptRefPrefix })
      .set("Authorization", `Bearer ${custB1PortalToken}`)
      .expect(200);
    expect((sharedRecSearchB1.body.data as Array<{ id: string }>).map((r) => r.id)).toEqual([
      receiptB1SearchId,
    ]);
  });
});
