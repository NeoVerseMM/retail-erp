import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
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
    "PLATFORM_DATABASE_URL and BUSINESS_DB_URL_DUWUNSTAR (retail_erp_app) must be set to run Phase 4 RLS integration tests.",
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

const PHASE4_TABLES = [
  "supplier_products",
  "goods_receipts",
  "goods_receipt_items",
  "supplier_invoices",
  "purchase_returns",
  "purchase_return_items",
] as const;

describe("Phase 4 (ADR-0015) — Product Attachments, Supplier Products M:N, Normalized GRN, Supplier Invoices & Purchase Returns (RLS)", () => {
  let app: INestApplication;
  let pgPool: Pool;
  let tempStorageDir = "";
  const runSuffix = `p4-${Date.now().toString(36)}-${Math.floor(Math.random() * 1000)}`;

  let platformToken = "";
  let tenantAId = "";
  let tenantADomainCode = "";
  let tenantBId = "";
  let tenantBDomainCode = "";
  let ownerAToken = "";
  let ownerBToken = "";
  let branchA1Id = "";
  let mtrUnitId = "";
  let rollUnitId = "";
  let productAId = "";
  let productAttachmentId = "";
  let supplierA1Id = "";
  let supplierA2Id = "";
  let po1Id = "";
  let po1ItemId = "";
  let grn1Id = "";
  let sinv1Id = "";
  let sinv3Id = "";

  async function uploadVerifiedPng(
    token: string,
    purpose: "PRODUCT" | "EXPENSE",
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
    tempStorageDir = await mkdtemp(join(tmpdir(), "retail-erp-p4-"));
    process.env["STORAGE_DRIVER"] = "local";
    process.env["LOCAL_STORAGE_DIR"] = tempStorageDir;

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

    const ownerAEmail = `p4-owner-a-${runSuffix}@example.local`;
    const ownerBEmail = `p4-owner-b-${runSuffix}@example.local`;

    const createARes = await request(app.getHttpServer())
      .post("/api/v1/platform/tenants")
      .set("Authorization", `Bearer ${platformToken}`)
      .send({
        slug: `p4-alpha-${runSuffix}`,
        name: `Alpha P4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 2,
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
        slug: `p4-beta-${runSuffix}`,
        name: `Beta P4 Shop ${runSuffix}`,
        defaultCurrency: "MMK",
        currencyScale: 2,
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
    mtrUnitId = units.find((u) => u.code === "MTR")!.id;
    rollUnitId = units.find((u) => u.code === "ROLL")!.id;
  }, 45_000);

  afterAll(async () => {
    await pgPool?.end();
    await app?.close();
    if (tempStorageDir) {
      await rm(tempStorageDir, { recursive: true, force: true });
    }
  });

  it("1. Enforces verified PRODUCT attachment upload, purpose mismatch 422, product linking, download & cross-tenant 404", async () => {
    productAttachmentId = await uploadVerifiedPng(ownerAToken, "PRODUCT", "wire-2.5mm.png");
    const expenseAttachmentId = await uploadVerifiedPng(ownerAToken, "EXPENSE", "receipt.png");

    // Wrong attachment purpose (EXPENSE on Product) rejected cleanly
    const wrongPurposeRes = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "P4-BAD-ATT",
        name: "Bad Attachment Product",
        baseUnitId: mtrUnitId,
        attachmentId: expenseAttachmentId,
        defaultSellingPrice: "650.00",
      })
      .expect(422);
    expect(wrongPurposeRes.body.code).toBe("ATTACHMENT_PURPOSE_MISMATCH");

    // Valid PRODUCT attachment binds cleanly
    const createdProduct = await request(app.getHttpServer())
      .post("/api/v1/products")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        sku: "P4-WIRE-25",
        name: "Phase 4 Copper Wire 2.5mm",
        baseUnitId: mtrUnitId,
        attachmentId: productAttachmentId,
        defaultSellingPrice: "650.00",
        reorderLevel: "10.0",
      })
      .expect(201);

    productAId = createdProduct.body.id as string;
    expect(createdProduct.body.attachmentId).toBe(productAttachmentId);
    expect(createdProduct.body.attachment).toMatchObject({
      id: productAttachmentId,
      filename: "wire-2.5mm.png",
      mimeType: "image/png",
    });

    // Add ROLL conversion (1 ROLL = 90.0 MTR)
    await request(app.getHttpServer())
      .put(`/api/v1/products/${productAId}/unit-conversions`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        conversions: [
          {
            unitId: rollUnitId,
            factorToBase: "90.0",
            defaultUnitPrice: "57000.00",
            isDefaultPurchaseUnit: true,
          },
        ],
      })
      .expect(200);

    // Download URL works for Tenant A and rejects Tenant B with 404
    const dlA = await request(app.getHttpServer())
      .get(`/api/v1/attachments/${productAttachmentId}/download`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(dlA.body.downloadUrl).toContain("/api/v1/attachments/local/download?token=");

    await request(app.getHttpServer())
      .get(`/api/v1/attachments/${productAttachmentId}/download`)
      .set("Authorization", `Bearer ${ownerBToken}`)
      .expect(404);

    // Unlink & re-link attachment via PATCH /products/:id
    const unlinked = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ attachmentId: null })
      .expect(200);
    expect(unlinked.body.attachmentId).toBeNull();
    expect(unlinked.body.attachment).toBeNull();

    const relinked = await request(app.getHttpServer())
      .patch(`/api/v1/products/${productAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ attachmentId: productAttachmentId })
      .expect(200);
    expect(relinked.body.attachmentId).toBe(productAttachmentId);
  });

  it("2. Supports M:N supplier_products links, single preferred enforcement per product, update & unlink", async () => {
    const sup1 = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "SUP-P4-01", name: "Primary Cable Depot", paymentTermsDays: 14 })
      .expect(201);
    supplierA1Id = sup1.body.id as string;

    const sup2 = await request(app.getHttpServer())
      .post("/api/v1/suppliers")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ code: "SUP-P4-02", name: "Backup Cable Vendor", paymentTermsDays: 7 })
      .expect(201);
    supplierA2Id = sup2.body.id as string;

    // Link supplier 1 as preferred
    const link1 = await request(app.getHttpServer())
      .post(`/api/v1/suppliers/${supplierA1Id}/products`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        productId: productAId,
        supplierProductCode: "PCD-25MM",
        lastPurchasePrice: "540.0000",
        isPreferred: true,
        leadTimeDays: 3,
      })
      .expect(201);
    expect(link1.body.isPreferred).toBe(true);
    expect(link1.body.lastPurchasePrice).toBe("540.0000");

    // Link supplier 2 as preferred -> automatically unsets supplier 1 preferred flag
    await request(app.getHttpServer())
      .post(`/api/v1/suppliers/${supplierA2Id}/products`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        productId: productAId,
        supplierProductCode: "BCV-25MM",
        lastPurchasePrice: "560.0000",
        isPreferred: true,
        leadTimeDays: 2,
      })
      .expect(201);

    const productSuppliers = await request(app.getHttpServer())
      .get(`/api/v1/products/${productAId}/suppliers`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(productSuppliers.body).toHaveLength(2);
    const sup1Entry = (
      productSuppliers.body as Array<{ supplierId: string; isPreferred: boolean }>
    ).find((s) => s.supplierId === supplierA1Id);
    const sup2Entry = (
      productSuppliers.body as Array<{ supplierId: string; isPreferred: boolean }>
    ).find((s) => s.supplierId === supplierA2Id);
    expect(sup1Entry?.isPreferred).toBe(false);
    expect(sup2Entry?.isPreferred).toBe(true);

    // Update supplier 1 back to preferred and remove supplier 2, then verify GET /suppliers/:id/products
    await request(app.getHttpServer())
      .patch(`/api/v1/suppliers/${supplierA1Id}/products/${productAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({ isPreferred: true, leadTimeDays: 4 })
      .expect(200);

    await request(app.getHttpServer())
      .delete(`/api/v1/suppliers/${supplierA2Id}/products/${productAId}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(204);

    const sup1Products = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierA1Id}/products`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(sup1Products.body).toHaveLength(1);
    expect(sup1Products.body[0].isPreferred).toBe(true);
    expect(sup1Products.body[0].leadTimeDays).toBe(4);
  });

  it("3. Executes normalized PO -> GRN -> Supplier Invoice -> Payment -> Purchase Return (PURCHASE_RETURN + WAC + AP Credit)", async () => {
    // 1. Create Draft PO: 2 ROLL @ 49,500.00 = 99,000.00 (1 ROLL = 90.0 MTR -> 550.0000/MTR)
    const poRes = await request(app.getHttpServer())
      .post("/api/v1/purchases")
      .set("Authorization", `Bearer ${ownerAToken}`)
      .send({
        branchId: branchA1Id,
        supplierId: supplierA1Id,
        items: [
          {
            productId: productAId,
            unitId: rollUnitId,
            orderedQuantity: "2.0",
            unitCost: "49500.00",
          },
        ],
      })
      .expect(201);
    po1Id = poRes.body.id as string;
    po1ItemId = poRes.body.items[0].id as string;
    expect(poRes.body.returnedAmount).toBe("0.00");
    expect(poRes.body.creditedAmount).toBe("0.00");

    // 2. Partial Receive #1 (1 ROLL) creates GRN-YYYY-00001 + PURCHASE_IN movement + updates supplier lastPurchasePrice
    const receive1 = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `grn-1-${runSuffix}`)
      .send({
        notes: "First truck delivery",
        items: [{ purchaseItemId: po1ItemId, quantityToReceive: "1.0" }],
      })
      .expect(200);
    expect(receive1.body.status).toBe("PARTIALLY_RECEIVED");
    expect(receive1.body.goodsReceipts).toHaveLength(1);
    grn1Id = receive1.body.goodsReceipts[0].id as string;
    expect(receive1.body.goodsReceipts[0].receiptNumber).toContain("GRN-");
    expect(receive1.body.goodsReceipts[0].notes).toBe("First truck delivery");
    expect(receive1.body.goodsReceipts[0].items[0]).toMatchObject({
      receivedQuantity: "1.0000",
      baseQuantity: "90.0000",
      unitCost: "49500.00",
      baseUnitCost: "550.0000",
      lineTotal: "49500.00",
    });

    // GRN read endpoints work and supplier_products.lastPurchasePrice was updated automatically to 550.0000
    const grnDetail = await request(app.getHttpServer())
      .get(`/api/v1/goods-receipts/${grn1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(grnDetail.body.id).toBe(grn1Id);

    const poGrns = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${po1Id}/goods-receipts`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(poGrns.body).toHaveLength(1);

    const supProductsAfterGrn = await request(app.getHttpServer())
      .get(`/api/v1/suppliers/${supplierA1Id}/products`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(supProductsAfterGrn.body[0].lastPurchasePrice).toBe("550.0000");

    // 3. Partial Receive #2 (remaining 1 ROLL) creates GRN-YYYY-00002 -> PO status RECEIVED
    const receive2 = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/receive`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `grn-2-${runSuffix}`)
      .send({})
      .expect(200);
    expect(receive2.body.status).toBe("RECEIVED");
    expect(receive2.body.goodsReceipts).toHaveLength(2);

    // 4. Create Supplier Invoice #1 linked to GRN #1 (49,500.00)
    const inv1Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `sinv-1-${runSuffix}`)
      .send({
        goodsReceiptId: grn1Id,
        supplierReferenceNo: "VENDOR-BILL-001",
        subtotal: "49500.00",
      })
      .expect(201);
    sinv1Id = inv1Res.body.id as string;
    expect(inv1Res.body.invoiceNumber).toContain("SINV-");
    expect(inv1Res.body.status).toBe("OPEN");
    expect(inv1Res.body.outstandingAmount).toBe("49500.00");

    // Over-invoicing PO rejected (existing 49,500 + 60,000 > 99,000)
    const overInvRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `sinv-over-${runSuffix}`)
      .send({ subtotal: "60000.00" })
      .expect(422);
    expect(overInvRes.body.code).toBe("INVOICE_EXCEEDS_PURCHASE_TOTAL");

    // Record payment against Supplier Invoice #1 -> both invoice & PO update atomically
    const pay1Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/payments`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `spay-1-${runSuffix}`)
      .send({
        supplierInvoiceId: sinv1Id,
        paymentMethod: "BANK_TRANSFER",
        amount: "49500.00",
        referenceNo: "KBZ-P4-01",
      })
      .expect(201);
    expect(pay1Res.body.paidAmount).toBe("49500.00");
    expect(pay1Res.body.outstandingAmount).toBe("49500.00");
    expect(pay1Res.body.supplierInvoices[0]).toMatchObject({
      id: sinv1Id,
      status: "PAID",
      paidAmount: "49500.00",
      outstandingAmount: "0.00",
    });

    // Cannot void a PAID invoice (409), can create & void an unsettled invoice, then create SINV-3
    await request(app.getHttpServer())
      .post(`/api/v1/supplier-invoices/${sinv1Id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(409);

    const inv2Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `sinv-2-${runSuffix}`)
      .send({ subtotal: "49500.00" })
      .expect(201);

    const voidedInv2 = await request(app.getHttpServer())
      .post(`/api/v1/supplier-invoices/${inv2Res.body.id}/void`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(voidedInv2.body.status).toBe("VOIDED");
    expect(voidedInv2.body.outstandingAmount).toBe("0.00");

    const inv3Res = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/invoices`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `sinv-3-${runSuffix}`)
      .send({ subtotal: "49500.00" })
      .expect(201);
    sinv3Id = inv3Res.body.id as string;

    // 5. Purchase Return (1 ROLL returned linked to SINV-3) -> deducts stock (-90.0 MTR), creates PURCHASE_RETURN movement, credits AP
    const retIdemKey = `pret-1-${runSuffix}`;
    const retRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/returns`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", retIdemKey)
      .send({
        supplierInvoiceId: sinv3Id,
        reason: "Defective jacket on second roll",
        items: [{ purchaseItemId: po1ItemId, quantityToReturn: "1.0" }],
      })
      .expect(201);
    expect(retRes.body.returnNumber).toContain("PRET-");
    expect(retRes.body.totalReturnAmount).toBe("49500.00");
    expect(retRes.body.apCreditApplied).toBe("49500.00");
    expect(retRes.body.refundDueAmount).toBe("0.00");
    expect(retRes.body.items[0]).toMatchObject({
      quantity: "1.0000",
      baseQuantity: "90.0000",
      baseUnitCost: "550.0000",
      lineTotal: "49500.00",
    });

    // Idempotency replay returns same return document cleanly
    const retReplay = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/returns`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", retIdemKey)
      .send({
        supplierInvoiceId: sinv3Id,
        reason: "Defective jacket on second roll",
        items: [{ purchaseItemId: po1ItemId, quantityToReturn: "1.0" }],
      })
      .expect(201);
    expect(retReplay.body.id).toBe(retRes.body.id);

    // Check PO balances, Supplier Invoice #3 credited/PAID, and Inventory movement PURCHASE_RETURN
    const poFinal = await request(app.getHttpServer())
      .get(`/api/v1/purchases/${po1Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(poFinal.body.returnedAmount).toBe("49500.00");
    expect(poFinal.body.creditedAmount).toBe("49500.00");
    expect(poFinal.body.outstandingAmount).toBe("0.00");
    expect(poFinal.body.items[0].returnedQuantity).toBe("1.0000");

    const inv3After = await request(app.getHttpServer())
      .get(`/api/v1/supplier-invoices/${sinv3Id}`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(inv3After.body.creditedAmount).toBe("49500.00");
    expect(inv3After.body.outstandingAmount).toBe("0.00");
    expect(inv3After.body.status).toBe("PAID");

    const movementsRes = await request(app.getHttpServer())
      .get(`/api/v1/inventory/movements?productId=${productAId}&movementType=PURCHASE_RETURN`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .expect(200);
    expect(movementsRes.body.data).toHaveLength(1);
    expect(movementsRes.body.data[0]).toMatchObject({
      movementType: "PURCHASE_RETURN",
      quantityDelta: "-90.0000",
      balanceAfter: "90.0000",
      unitCost: "550.0000",
      referenceType: "PURCHASE_RETURN",
      referenceId: retRes.body.id,
    });

    // Over-returning rejected cleanly
    const overRetRes = await request(app.getHttpServer())
      .post(`/api/v1/purchases/${po1Id}/returns`)
      .set("Authorization", `Bearer ${ownerAToken}`)
      .set("Idempotency-Key", `pret-over-${runSuffix}`)
      .send({
        reason: "Attempt excess return",
        items: [{ purchaseItemId: po1ItemId, quantityToReturn: "2.0" }],
      })
      .expect(422);
    expect(overRetRes.body.code).toBe("RETURN_QUANTITY_EXCEEDS_RECEIVED");
  });

  it("4. Proves FORCE RLS, 42501 immutability triggers, and 23503 cross-tenant composite FKs on all 6 Phase 4 tables", async () => {
    const client = await pgPool.connect();
    try {
      for (const table of PHASE4_TABLES) {
        const unsetCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(unsetCount.rows[0]?.count)).toBe(0);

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
        const customerCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(customerCount.rows[0]?.count)).toBe(0);
        await client.query("ROLLBACK");

        await client.query("BEGIN");
        await client.query(
          "SELECT set_config('app.current_tenant_id', $1, true), set_config('app.actor_type', 'STAFF', true)",
          [tenantBId],
        );
        const tenantBCount = await client.query<{ count: string }>(
          `SELECT count(*)::text AS count FROM business.${table}`,
        );
        expect(Number(tenantBCount.rows[0]?.count)).toBe(0);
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

      // CUSTOMER actor cannot insert into supplier_products
      await expectTenantTxPgError(
        tenantAId,
        "CUSTOMER",
        "42501",
        `INSERT INTO business.supplier_products (id, tenant_id, supplier_id, product_id, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [uuidv7(), tenantAId, supplierA1Id, productAId],
      );

      // Append-only immutability (42501) on GRN, GRN items, Purchase Returns, Purchase Return items, and Supplier Invoices
      for (const immutableTbl of [
        "goods_receipts",
        "goods_receipt_items",
        "purchase_returns",
        "purchase_return_items",
      ] as const) {
        await expectTenantTxPgError(
          tenantAId,
          "STAFF",
          "42501",
          `UPDATE business.${immutableTbl} SET id = id`,
        );
        await expectTenantTxPgError(
          tenantAId,
          "STAFF",
          "42501",
          `DELETE FROM business.${immutableTbl}`,
        );
      }

      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "UPDATE business.supplier_invoices SET total_amount = 1",
      );
      await expectTenantTxPgError(
        tenantAId,
        "STAFF",
        "42501",
        "DELETE FROM business.supplier_invoices",
      );

      // Cross-tenant composite FK rejection (23503): Tenant B cannot attach Tenant A's file attachment or supplier
      await expectTenantTxPgError(
        tenantBId,
        "STAFF",
        "23503",
        `INSERT INTO business.products (
          id, tenant_id, sku, name, base_unit_id, attachment_id, default_selling_price, updated_at
        ) VALUES (
          $1, $2, 'XTEN-ATT', 'Cross Tenant Att',
          (SELECT id FROM business.units WHERE tenant_id = $2 LIMIT 1),
          $3, 100.00, now()
        )`,
        [uuidv7(), tenantBId, productAttachmentId],
      );

      await expectTenantTxPgError(
        tenantBId,
        "STAFF",
        "23503",
        `INSERT INTO business.supplier_products (id, tenant_id, supplier_id, product_id, updated_at)
         VALUES ($1, $2, $3, $4, now())`,
        [uuidv7(), tenantBId, supplierA1Id, productAId],
      );
    } finally {
      client.release();
    }
  });
});
