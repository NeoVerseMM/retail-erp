import { config as loadEnv } from "dotenv";
import { createHash } from "node:crypto";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  formatInvoiceDescriptionSnapshot,
  roundCost,
  roundMoney,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { PrismaClient as PlatformPrismaClient } from "../src/generated/prisma-platform/client.js";
import {
  Prisma as BusinessPrisma,
  PrismaClient as BusinessPrismaClient,
} from "../src/generated/prisma-business/client.js";
import {
  DUWUN_STAR_CATALOG_PRODUCTS,
  DUWUN_STAR_EXTRA_UNITS,
  buildDuwunStarProductConversions,
  type DuwunStarCatalogProduct,
} from "./data/duwunstar-products-catalog.js";

const TARGET_DB_NAME = "duwunstardev";
const TARGET_DOMAIN_CODE = "DUWUNSTAR";
const TARGET_SLUG = "duwun-star";

type TxClient = BusinessPrisma.TransactionClient;

interface ProductRow {
  readonly id: string;
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary: string | null;
  readonly baseUnitId: string;
  readonly defaultSellingPrice: string;
  readonly categoryName: string | null;
  readonly baseUnitCode: string;
}

interface ConversionEntry {
  readonly factorToBase: string;
  readonly defaultUnitPrice: string;
}

interface DemoContext {
  readonly tenantId: string;
  readonly mainBranchId: string;
  readonly ownerId: string;
  readonly managerId: string;
  readonly cashierId: string;
  readonly yearKey: string;
  readonly unitIds: ReadonlyMap<string, string>;
  readonly productsBySku: ReadonlyMap<string, ProductRow>;
  readonly catalogBySku: ReadonlyMap<string, DuwunStarCatalogProduct>;
  readonly conversionsBySku: ReadonlyMap<string, ReadonlyMap<string, ConversionEntry>>;
  readonly productCostsBySku: ReadonlyMap<string, string>;
  readonly balances: Map<string, string>;
}

const LOW_STOCK_SKUS: ReadonlySet<string> = new Set([
  "JF-UFO-18W",
  "MDR-SP-SQ-12W",
  "GM-WIR-2P5MM",
  "RR-WIR-2P5MM",
  "FSU-CBL-3029-T",
  "AA-EPIPE-20MM",
  "SGO-EPIPE-20MM",
  "JF-GRN-1G1W",
  "KGL-SW-1G1W",
  "JF-MCCB-2P63A",
  "JF-SOL-SL-60W",
  "MDR-S23A-100W",
  "RR-WFAN",
  "FSU-RC-1P8L",
  "CLP-PH-NO12",
  "JF-CTIE-4X200",
]);

const BARCODE_TOP_SKUS: readonly string[] = [
  "JF-UFO-12W",
  "JF-UFO-18W",
  "JF-UFO-24W",
  "JF-UFO-36W",
  "JF-ASER-9W",
  "JF-ASER-12W",
  "MST-UFO-12W",
  "MST-UFO-18W",
  "MDR-UFO-12W",
  "MDR-UFO-18W",
  "MDR-SP-SQ-12W",
  "MDR-SP-SQ-18W",
  "OWN-LED-4FT",
  "OWN-T10-4FT",
  "GM-WIR-1P5MM",
  "GM-WIR-2P5MM",
  "GM-WIR-4MM",
  "RR-WIR-2P5MM",
  "FSU-CBL-3029-T",
  "AA-EPIPE-20MM",
  "SGO-EPIPE-20MM",
  "AA-TRK-1IN",
  "JF-DM-SW-1G-LG",
  "JF-GRN-1G1W",
  "JF-BLU-1G1W",
  "KGL-SW-1G1W",
  "KGL-WH-SW",
  "JF-MCCB-2P63A",
  "JF-SOL-SL-60W",
  "FSU-RC-1P8L",
];

function loadEnvironment(): void {
  const currentDir = dirname(fileURLToPath(import.meta.url));
  loadEnv({ path: resolve(currentDir, "../../../.env") });
  loadEnv({ path: resolve(currentDir, "../.env") });
}

function requireEnv(name: string): string {
  const value = process.env[name]?.trim();
  if (!value) {
    throw new Error(`Missing required environment variable: ${name}`);
  }
  return value;
}

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function formatDocNumber(prefix: string, yearKey: string, seq: number): string {
  return `${prefix}${yearKey}-${seq.toString().padStart(5, "0")}`;
}

function balanceKey(branchId: string, productId: string): string {
  return `${branchId}:${productId}`;
}

function sha256Hex(value: string): string {
  return createHash("sha256").update(value).digest("hex");
}

function computeReorderLevel(
  product: ProductRow,
  catalogItem: DuwunStarCatalogProduct | undefined,
): string {
  if (product.baseUnitCode === "MTR") {
    return catalogItem?.rollMeters === "50.0" ? "150.0" : "270.0";
  }
  const price = toDecimal(product.defaultSellingPrice);
  if (product.baseUnitCode === "ROLL") {
    return "5.0";
  }
  if (product.baseUnitCode === "LEN") {
    return "30.0";
  }
  if (product.baseUnitCode === "PKT" || product.baseUnitCode === "BOX") {
    return "15.0";
  }
  if (product.baseUnitCode === "SET") {
    return "10.0";
  }
  if (price.gte("40000")) {
    return "4.0";
  }
  if (product.baseUnitCode === "UNIT") {
    return "25.0";
  }
  return "15.0";
}

function computeWholesaleUnitCost(
  defaultSellingPrice: string,
  catalogItem: DuwunStarCatalogProduct | undefined,
): string {
  if (catalogItem?.defaultRollPrice && catalogItem.rollMeters) {
    const baseCost = toDecimal(catalogItem.defaultRollPrice)
      .mul("0.78")
      .div(toDecimal(catalogItem.rollMeters));
    const safeBaseCost = baseCost.lt("1") ? toDecimal("1") : baseCost;
    return roundCost(safeBaseCost, 4);
  }
  const selling = toDecimal(defaultSellingPrice);
  // Deterministic ~78% wholesale margin rounded to nearest 50 MMK
  const rawCost = selling.mul("0.78");
  const rounded50 = rawCost
    .div("50")
    .toDecimalPlaces(0, BusinessPrisma.Decimal.ROUND_HALF_UP)
    .mul("50");
  const safeCost = rounded50.lt("50") ? toDecimal("50") : rounded50;
  return roundCost(safeCost, 4);
}

function computeMainOpeningQty(
  product: ProductRow,
  catalogItem: DuwunStarCatalogProduct | undefined,
  reorderLevel: string,
  index: number,
): string {
  if (LOW_STOCK_SKUS.has(product.sku)) {
    if (product.baseUnitCode === "MTR") {
      // GM-WIR-2P5MM sells 2 ROLL (180.0 MTR) in INV-2; 360 - 180 = 180 (< 270 reorder level).
      if (product.sku === "GM-WIR-2P5MM") {
        return "360.0";
      }
      return catalogItem?.rollMeters === "50.0" ? "100.0" : "180.0";
    }
    const reorder = toDecimal(reorderLevel);
    // Deliberately keep below or near reorderLevel (remaining positive after sales)
    const target = reorder.minus("2");
    return roundQuantity(target.gte("3") ? target : toDecimal("3"), 1);
  }

  const price = toDecimal(product.defaultSellingPrice);
  if (product.baseUnitCode === "MTR") {
    const metersPerRoll = catalogItem?.rollMeters === "50.0" ? 50 : 90;
    const rollCount = catalogItem?.rollMeters === "50.0" ? 9 + (index % 7) : 9 + (index % 8);
    return roundQuantity(String(rollCount * metersPerRoll), 1);
  }
  if (product.baseUnitCode === "ROLL") {
    return roundQuantity(String(8 + (index % 11)), 1);
  }
  if (product.baseUnitCode === "LEN") {
    return roundQuantity(String(75 + (index % 6) * 15), 1);
  }
  if (product.baseUnitCode === "PCS") {
    if (price.lt("20000")) {
      return roundQuantity(String(80 + (index % 8) * 10), 1);
    }
    if (price.lt("50000")) {
      return roundQuantity(String(30 + (index % 5) * 6), 1);
    }
    return roundQuantity(String(12 + (index % 5) * 3), 1);
  }
  if (product.baseUnitCode === "UNIT") {
    return roundQuantity(String(120 + (index % 5) * 20), 1);
  }
  if (product.baseUnitCode === "PKT" || product.baseUnitCode === "BOX") {
    return roundQuantity(String(65 + (index % 6) * 10), 1);
  }
  if (product.baseUnitCode === "SET") {
    return roundQuantity(String(60 + (index % 5) * 10), 1);
  }
  return roundQuantity(String(60 + (index % 6) * 10), 1);
}

function adjustBalance(
  balances: Map<string, string>,
  branchId: string,
  productId: string,
  delta: string,
): string {
  const key = balanceKey(branchId, productId);
  const current = toDecimal(balances.get(key) ?? "0.0");
  const next = current.plus(toDecimal(delta));
  if (next.isNegative()) {
    throw new Error(
      `Negative stock detected for ${key}: current=${current.toFixed(1)}, delta=${delta}`,
    );
  }
  const formatted = roundQuantity(next, 1);
  balances.set(key, formatted);
  return formatted;
}

async function resolveTargetTenantAndStaff(platformUrl: string): Promise<{
  readonly tenantId: string;
  readonly ownerId: string;
  readonly managerId: string;
  readonly cashierId: string;
}> {
  const pool = new Pool({ connectionString: platformUrl });
  const platformPrisma = new PlatformPrismaClient({ adapter: new PrismaPg(pool) });

  try {
    const tenant = await platformPrisma.tenant.findFirst({
      where: { domainCode: TARGET_DOMAIN_CODE, slug: TARGET_SLUG },
      include: { database: true },
    });

    if (!tenant) {
      throw new Error(`Tenant ${TARGET_DOMAIN_CODE} / ${TARGET_SLUG} not found.`);
    }
    if (tenant.database?.databaseName !== TARGET_DB_NAME) {
      throw new Error(
        `Refusing to seed: tenant mapped to "${tenant.database?.databaseName ?? "null"}", expected "${TARGET_DB_NAME}".`,
      );
    }

    const users = await platformPrisma.user.findMany({
      where: {
        email: {
          in: [
            "owner@duwun-star.local",
            "manager@duwun-star.local",
            "cashier@duwun-star.local",
            "admin@duwunstar.com",
          ],
        },
      },
      select: { id: true, email: true },
    });
    const byEmail = new Map(users.map((u) => [u.email, u.id]));
    const ownerId = byEmail.get("owner@duwun-star.local") ?? byEmail.get("admin@duwunstar.com");
    const managerId = byEmail.get("manager@duwun-star.local") ?? ownerId;
    const cashierId = byEmail.get("cashier@duwun-star.local") ?? managerId;

    if (!ownerId || !managerId || !cashierId) {
      throw new Error("Required Duwun Star staff users are missing from Platform DB.");
    }

    return { tenantId: tenant.id, ownerId, managerId, cashierId };
  } finally {
    await platformPrisma.$disconnect();
    await pool.end();
  }
}

async function assertConnectedDatabaseName(tx: TxClient): Promise<void> {
  const rows = await tx.$queryRaw<Array<{ readonly db: string }>>`
    SELECT current_database() AS db
  `;
  if (rows[0]?.db !== TARGET_DB_NAME) {
    throw new Error(`Connected to "${rows[0]?.db ?? "unknown"}", expected "${TARGET_DB_NAME}".`);
  }
}

async function enrichProductsAndConversions(tx: TxClient, ctx: DemoContext): Promise<void> {
  const barcodeBySku = new Map<string, string>(
    BARCODE_TOP_SKUS.map((sku, idx) => [sku, `8859100000${(idx + 1).toString().padStart(3, "0")}`]),
  );

  for (const [sku, product] of ctx.productsBySku) {
    const reorderLevel = computeReorderLevel(product, ctx.catalogBySku.get(sku));
    const barcode = barcodeBySku.get(sku) ?? null;
    await tx.product.update({
      where: { id: product.id },
      data: {
        reorderLevel,
        ...(barcode ? { barcode } : {}),
      },
    });
  }

  for (const catalogItem of DUWUN_STAR_CATALOG_PRODUCTS) {
    const product = ctx.productsBySku.get(catalogItem.sku);
    if (!product) {
      throw new Error(`Missing product "${catalogItem.sku}" for unit conversion.`);
    }
    const conversions = buildDuwunStarProductConversions(catalogItem);
    const targetUnitIds: string[] = [];

    for (const conv of conversions) {
      const unitId = ctx.unitIds.get(conv.unitCode);
      if (!unitId) {
        throw new Error(`Missing unit "${conv.unitCode}" for conversions.`);
      }
      targetUnitIds.push(unitId);

      await tx.productUnitConversion.upsert({
        where: {
          tenantId_productId_unitId: {
            tenantId: ctx.tenantId,
            productId: product.id,
            unitId,
          },
        },
        update: {
          factorToBase: roundQuantity(conv.factorToBase, 1),
          defaultUnitPrice: conv.defaultUnitPrice,
          isDefaultSaleUnit: conv.isDefaultSaleUnit,
          isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
        },
        create: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          productId: product.id,
          unitId,
          factorToBase: roundQuantity(conv.factorToBase, 1),
          defaultUnitPrice: conv.defaultUnitPrice,
          isDefaultSaleUnit: conv.isDefaultSaleUnit,
          isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
        },
      });
    }

    await tx.productUnitConversion.deleteMany({
      where: {
        tenantId: ctx.tenantId,
        productId: product.id,
        unitId: { notIn: targetUnitIds },
      },
    });
  }
}

async function seedOpeningStockTransfersAndAdjustments(
  tx: TxClient,
  ctx: DemoContext,
): Promise<void> {
  const firstOpeningAdj = formatDocNumber("ADJ-", ctx.yearKey, 1);
  const existingFirstAdj = await tx.stockAdjustment.findUnique({
    where: {
      tenantId_adjustmentNumber: { tenantId: ctx.tenantId, adjustmentNumber: firstOpeningAdj },
    },
  });

  if (existingFirstAdj) {
    const existingInventory = await tx.inventory.findMany({
      where: { tenantId: ctx.tenantId },
      select: { branchId: true, productId: true, quantityOnHand: true },
    });
    for (const row of existingInventory) {
      ctx.balances.set(
        balanceKey(row.branchId, row.productId),
        roundQuantity(row.quantityOnHand.toString(), 1),
      );
    }
    return;
  }

  const orderedProducts = [...ctx.productsBySku.values()].sort((a, b) =>
    a.sku.localeCompare(b.sku),
  );
  const mainOpeningTime = daysAgo(28);

  const stockAdjustmentsData: BusinessPrisma.StockAdjustmentCreateManyInput[] = [];
  const inventoryData: BusinessPrisma.InventoryCreateManyInput[] = [];
  const movementsData: BusinessPrisma.InventoryMovementCreateManyInput[] = [];

  let adjSeq = 1;

  for (let i = 0; i < orderedProducts.length; i += 1) {
    const product = orderedProducts[i]!;
    const catalogItem = ctx.catalogBySku.get(product.sku);
    const reorderLevel = computeReorderLevel(product, catalogItem);
    const openingQty = computeMainOpeningQty(product, catalogItem, reorderLevel, i);
    const unitCost = ctx.productCostsBySku.get(product.sku)!;
    const adjId = uuidv7();
    const adjNum = formatDocNumber("ADJ-", ctx.yearKey, adjSeq);
    adjSeq += 1;

    stockAdjustmentsData.push({
      id: adjId,
      tenantId: ctx.tenantId,
      branchId: ctx.mainBranchId,
      productId: product.id,
      adjustmentNumber: adjNum,
      reasonCode: "OPENING",
      quantityDelta: openingQty,
      unitCost,
      notes: `Opening showroom balance for ${product.sku}`,
      approvedById: ctx.ownerId,
      createdById: ctx.ownerId,
      createdAt: mainOpeningTime,
    });

    inventoryData.push({
      id: uuidv7(),
      tenantId: ctx.tenantId,
      branchId: ctx.mainBranchId,
      productId: product.id,
      quantityOnHand: openingQty,
      reservedQuantity: "0.0",
    });

    movementsData.push({
      id: uuidv7(),
      tenantId: ctx.tenantId,
      branchId: ctx.mainBranchId,
      productId: product.id,
      movementType: "OPENING_BALANCE",
      quantityDelta: openingQty,
      balanceAfter: openingQty,
      unitCost,
      referenceType: "STOCK_ADJUSTMENT",
      referenceId: adjId,
      actorId: ctx.ownerId,
      createdAt: mainOpeningTime,
    });

    ctx.balances.set(balanceKey(ctx.mainBranchId, product.id), openingQty);

    await tx.product.update({
      where: { id: product.id },
      data: { averageCost: unitCost },
    });
  }

  await tx.stockAdjustment.createMany({ data: stockAdjustmentsData });
  await tx.inventory.createMany({ data: inventoryData });
  await tx.inventoryMovement.createMany({ data: movementsData });

  // 2 Operational stock adjustments (damage + count correction)
  const opAdjustments = [
    {
      adjustmentNumber: formatDocNumber("ADJ-", ctx.yearKey, adjSeq),
      sku: "OWN-LED-4FT",
      reasonCode: "DAMAGE" as const,
      quantityDelta: "-2.0",
      notes: "2 broken 4ft LED tubes during showroom shelf restocking",
      createdAt: daysAgo(7),
    },
    {
      adjustmentNumber: formatDocNumber("ADJ-", ctx.yearKey, adjSeq + 1),
      sku: "JF-CTIE-4X200",
      reasonCode: "COUNT_CORRECTION" as const,
      quantityDelta: "3.0",
      notes: "Monthly physical cycle count reconciliation",
      createdAt: daysAgo(3),
    },
  ];

  for (const adj of opAdjustments) {
    const product = ctx.productsBySku.get(adj.sku)!;
    const unitCost = ctx.productCostsBySku.get(adj.sku)!;
    const adjId = uuidv7();
    const nextMain = adjustBalance(ctx.balances, ctx.mainBranchId, product.id, adj.quantityDelta);

    await tx.stockAdjustment.create({
      data: {
        id: adjId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        productId: product.id,
        adjustmentNumber: adj.adjustmentNumber,
        reasonCode: adj.reasonCode,
        quantityDelta: adj.quantityDelta,
        unitCost,
        notes: adj.notes,
        approvedById: ctx.managerId,
        createdById: ctx.managerId,
        createdAt: adj.createdAt,
      },
    });

    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          productId: product.id,
        },
      },
      data: { quantityOnHand: nextMain },
    });

    await tx.inventoryMovement.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        productId: product.id,
        movementType: "ADJUSTMENT",
        quantityDelta: adj.quantityDelta,
        balanceAfter: nextMain,
        unitCost,
        referenceType: "STOCK_ADJUSTMENT",
        referenceId: adjId,
        actorId: ctx.managerId,
        createdAt: adj.createdAt,
      },
    });
  }
}

async function seedSuppliersAndLinks(
  tx: TxClient,
  ctx: DemoContext,
): Promise<ReadonlyMap<string, string>> {
  const supplierSpecs = [
    {
      code: "SUP-DW-001",
      name: "ရန်ကုန် ဗဟိုလျှပ်စစ် ပစ္စည်းဒိုင်",
      nameSecondary: "Yangon Central Electrical Wholesale",
      phone: "09111888999",
      email: "orders@yangonelectrical.local",
      address: "No. 108, 28th Street, Pabedan Township, Yangon",
      paymentTermsDays: 14,
    },
    {
      code: "SUP-DW-002",
      name: "မဟာဗန္ဓုလ ဝါယာနှင့် ကေဘယ်ဒိုင်",
      nameSecondary: "Maha Bandula Wire & Cable Depot",
      phone: "09260112201",
      email: "sales@bandulacables.local",
      address: "No. 214, Maha Bandula Road, Latha Township, Yangon",
      paymentTermsDays: 21,
    },
    {
      code: "SUP-DW-003",
      name: "ရွှေတိဂုံ မီးအလင်းရောင် ဖြန့်ချိရေး",
      nameSecondary: "Shwedagon Lighting Distribution Co.",
      phone: "09260112202",
      email: "dispatch@shwedagonlighting.local",
      address: "No. 55, Anawrahta Road, Kyauktada Township, Yangon",
      paymentTermsDays: 14,
    },
    {
      code: "SUP-DW-004",
      name: "အောင်မြင့်မိုရ် မီးပိုက်နှင့် PVC ကုန်သွယ်ရေး",
      nameSecondary: "Aung Myint Mo Conduit & PVC Trading",
      phone: "09260112203",
      email: "supply@aungmyintmopvc.local",
      address: "Plot 9, Hlaing Tharyar Industrial Zone 3, Yangon",
      paymentTermsDays: 30,
    },
    {
      code: "SUP-DW-005",
      name: "သီရိမင်္ဂလာ မီးဖိုချောင်နှင့် ပန်ကာလက်ကား",
      nameSecondary: "Thiri Mingalar Appliances & Fans Wholesale",
      phone: "09260112204",
      email: "appliances@thirimingalar.local",
      address: "No. 78, Bayintnaung Market Road, Mayangone, Yangon",
      paymentTermsDays: 14,
    },
  ] as const;

  const supplierIds = new Map<string, string>();
  for (const sup of supplierSpecs) {
    const row = await tx.supplier.upsert({
      where: { tenantId_code: { tenantId: ctx.tenantId, code: sup.code } },
      update: {
        name: sup.name,
        nameSecondary: sup.nameSecondary,
        phone: sup.phone,
        email: sup.email.toLowerCase(),
        address: sup.address,
        paymentTermsDays: sup.paymentTermsDays,
        isActive: true,
        archivedAt: null,
      },
      create: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        code: sup.code,
        name: sup.name,
        nameSecondary: sup.nameSecondary,
        phone: sup.phone,
        email: sup.email.toLowerCase(),
        address: sup.address,
        paymentTermsDays: sup.paymentTermsDays,
        isActive: true,
      },
    });
    supplierIds.set(sup.code, row.id);
  }

  const linkGroups: ReadonlyArray<{
    readonly supplierCode: string;
    readonly skus: readonly string[];
    readonly leadTimeDays: number;
  }> = [
    {
      supplierCode: "SUP-DW-001",
      skus: [
        "JF-MCCB-2P63A",
        "JF-MCCB-3P100A",
        "ORG-CO-2P63A",
        "CCK-CO-2P30A",
        "KGL-SW-1G1W",
        "KGL-WH-SW",
        "JF-DM-SW-1G-LG",
        "JF-GRN-1G1W",
        "JF-BLU-1G1W",
        "FEC-PNL-1",
      ],
      leadTimeDays: 3,
    },
    {
      supplierCode: "SUP-DW-002",
      skus: [
        "GM-CBL-7064-2C",
        "GM-CBL-7036-T",
        "GM-WIR-1P5MM",
        "GM-WIR-2P5MM",
        "GM-WIR-4MM",
        "RR-WIR-1P5MM",
        "RR-WIR-2P5MM",
        "FSU-CBL-7064-2C",
        "FSU-CBL-7036-T",
        "FSU-CBL-3029-T",
      ],
      leadTimeDays: 4,
    },
    {
      supplierCode: "SUP-DW-003",
      skus: [
        "JF-UFO-12W",
        "JF-UFO-18W",
        "JF-UFO-24W",
        "MDR-UFO-12W",
        "MDR-UFO-18W",
        "MDR-SP-SQ-12W",
        "MST-UFO-12W",
        "MST-UFO-18W",
        "JF-SOL-SL-60W",
        "MDR-S23A-100W",
      ],
      leadTimeDays: 2,
    },
    {
      supplierCode: "SUP-DW-004",
      skus: [
        "AA-EPIPE-20MM",
        "AA-EPIPE-25MM",
        "SGO-EPIPE-20MM",
        "SGO-EPIPE-25MM",
        "AA-TRK-1IN",
        "AA-TRK-2IN",
        "SGO-JNTWP-6X6",
        "CLP-PH-NO12",
      ],
      leadTimeDays: 5,
    },
    {
      supplierCode: "SUP-DW-005",
      skus: ["FSU-RC-1P8L", "TC-PAN-142L", "JF-EXFAN-10IN", "RR-WFAN"],
      leadTimeDays: 6,
    },
  ];

  for (const group of linkGroups) {
    const supplierId = supplierIds.get(group.supplierCode)!;
    for (const sku of group.skus) {
      const product = ctx.productsBySku.get(sku)!;
      const lastPurchasePrice = ctx.productCostsBySku.get(sku)!;
      const prefix = group.supplierCode.replace("SUP-DW-", "SP");
      await tx.supplierProduct.upsert({
        where: {
          tenantId_supplierId_productId: {
            tenantId: ctx.tenantId,
            supplierId,
            productId: product.id,
          },
        },
        update: {
          supplierProductCode: `${prefix}-${sku}`,
          lastPurchasePrice,
          isPreferred: true,
          leadTimeDays: group.leadTimeDays,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          supplierId,
          productId: product.id,
          supplierProductCode: `${prefix}-${sku}`,
          lastPurchasePrice,
          isPreferred: true,
          leadTimeDays: group.leadTimeDays,
          isActive: true,
        },
      });
    }
  }

  return supplierIds;
}

async function applyPurchaseStockIn(
  tx: TxClient,
  ctx: DemoContext,
  branchId: string,
  productId: string,
  baseQty: string,
  baseUnitCost: string,
  purchaseId: string,
  actorId: string,
  createdAt: Date,
): Promise<void> {
  const nextBal = adjustBalance(ctx.balances, branchId, productId, baseQty);
  await tx.inventory.upsert({
    where: {
      tenantId_branchId_productId: { tenantId: ctx.tenantId, branchId, productId },
    },
    update: { quantityOnHand: nextBal },
    create: {
      id: uuidv7(),
      tenantId: ctx.tenantId,
      branchId,
      productId,
      quantityOnHand: nextBal,
      reservedQuantity: "0.0",
    },
  });
  await tx.inventoryMovement.create({
    data: {
      id: uuidv7(),
      tenantId: ctx.tenantId,
      branchId,
      productId,
      movementType: "PURCHASE_IN",
      quantityDelta: roundQuantity(baseQty, 1),
      balanceAfter: nextBal,
      unitCost: roundCost(baseUnitCost, 4),
      referenceType: "PURCHASE",
      referenceId: purchaseId,
      actorId,
      createdAt,
    },
  });
}

async function seedPurchasesAndReturns(
  tx: TxClient,
  ctx: DemoContext,
  supplierIds: ReadonlyMap<string, string>,
): Promise<void> {
  interface PoLineSpec {
    readonly sku: string;
    readonly unitCode: string;
    readonly factor: string;
    readonly orderedQty: string;
    readonly receivedQty: string;
  }

  const buildPoLine = (spec: PoLineSpec) => {
    const product = ctx.productsBySku.get(spec.sku)!;
    const baseUnitCost = ctx.productCostsBySku.get(spec.sku)!;
    const unitCost = roundMoney(toDecimal(baseUnitCost).mul(toDecimal(spec.factor)), 2);
    const orderedBaseQty = roundQuantity(toDecimal(spec.orderedQty).mul(toDecimal(spec.factor)), 1);
    const receivedBaseQty = roundQuantity(
      toDecimal(spec.receivedQty).mul(toDecimal(spec.factor)),
      1,
    );
    const orderedLineTotal = roundMoney(toDecimal(spec.orderedQty).mul(toDecimal(unitCost)), 2);
    const receivedLineTotal = roundMoney(toDecimal(spec.receivedQty).mul(toDecimal(unitCost)), 2);
    return {
      product,
      unitId: ctx.unitIds.get(spec.unitCode)!,
      baseUnitCost,
      unitCost,
      factor: spec.factor,
      orderedQty: spec.orderedQty,
      receivedQty: spec.receivedQty,
      orderedBaseQty,
      receivedBaseQty,
      orderedLineTotal,
      receivedLineTotal,
    };
  };

  // PO-2026-00001: RECEIVED + GRN-2026-00001 + SINV-2026-00001 (PAID)
  const po1Num = formatDocNumber("PO-", ctx.yearKey, 1);
  if (
    !(await tx.purchase.findUnique({
      where: { tenantId_purchaseNumber: { tenantId: ctx.tenantId, purchaseNumber: po1Num } },
    }))
  ) {
    const poTime = daysAgo(22);
    const poId = uuidv7();
    const grnId = uuidv7();
    const sinvId = uuidv7();
    const supplierId = supplierIds.get("SUP-DW-003")!;
    const lines = [
      buildPoLine({
        sku: "JF-UFO-12W",
        unitCode: "BOX",
        factor: "10.0",
        orderedQty: "3.0",
        receivedQty: "3.0",
      }),
      buildPoLine({
        sku: "MDR-SP-SQ-12W",
        unitCode: "BOX",
        factor: "10.0",
        orderedQty: "2.0",
        receivedQty: "2.0",
      }),
    ];
    const total = roundMoney(
      lines.reduce((acc, l) => acc.plus(toDecimal(l.orderedLineTotal)), toDecimal("0")),
      2,
    );

    await tx.purchase.create({
      data: {
        id: poId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseNumber: po1Num,
        status: "RECEIVED",
        purchasedAt: poTime,
        dueAt: daysAgo(8),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        subtotal: total,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: total,
        paidAmount: total,
        returnedAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: "0.00",
        notes: "Restock JFresh 12W UFO & Mudra 12W Surface Panels",
        approvedById: ctx.managerId,
        approvedAt: poTime,
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    const grnItems: BusinessPrisma.GoodsReceiptItemCreateManyInput[] = [];
    for (const l of lines) {
      const piId = uuidv7();
      await tx.purchaseItem.create({
        data: {
          id: piId,
          tenantId: ctx.tenantId,
          purchaseId: poId,
          productId: l.product.id,
          unitId: l.unitId,
          orderedQuantity: l.orderedQty,
          receivedQuantity: l.receivedQty,
          returnedQuantity: "0.0",
          conversionFactor: l.factor,
          baseQuantity: l.orderedBaseQty,
          unitCost: l.unitCost,
          taxAmount: "0.00",
          lineTotal: l.orderedLineTotal,
        },
      });
      grnItems.push({
        id: uuidv7(),
        tenantId: ctx.tenantId,
        goodsReceiptId: grnId,
        purchaseItemId: piId,
        productId: l.product.id,
        unitId: l.unitId,
        receivedQuantity: l.receivedQty,
        conversionFactor: l.factor,
        baseQuantity: l.receivedBaseQty,
        unitCost: l.unitCost,
        baseUnitCost: l.baseUnitCost,
        lineTotal: l.receivedLineTotal,
        createdAt: poTime,
      });
      await applyPurchaseStockIn(
        tx,
        ctx,
        ctx.mainBranchId,
        l.product.id,
        l.receivedBaseQty,
        l.baseUnitCost,
        poId,
        ctx.managerId,
        poTime,
      );
    }

    await tx.goodsReceipt.create({
      data: {
        id: grnId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        purchaseId: poId,
        supplierId,
        receiptNumber: formatDocNumber("GRN-", ctx.yearKey, 1),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        notes: "Showroom lighting restock verified",
        createdAt: poTime,
      },
    });
    await tx.goodsReceiptItem.createMany({ data: grnItems });

    await tx.supplierInvoice.create({
      data: {
        id: sinvId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseId: poId,
        goodsReceiptId: grnId,
        invoiceNumber: formatDocNumber("SINV-", ctx.yearKey, 1),
        supplierReferenceNo: "SLD-INV-2026-104",
        status: "PAID",
        invoiceDate: poTime,
        dueDate: daysAgo(8),
        subtotal: total,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: total,
        paidAmount: total,
        creditedAmount: "0.00",
        outstandingAmount: "0.00",
        notes: "Paid in full on receipt",
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    await tx.purchasePayment.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        purchaseId: poId,
        supplierId,
        supplierInvoiceId: sinvId,
        paymentMethod: "BANK_TRANSFER",
        amount: total,
        paidAt: poTime,
        referenceNo: "KBZ-SUP-2201",
        notes: "Full settlement for Shwedagon Lighting PO",
        createdById: ctx.ownerId,
        createdAt: poTime,
      },
    });
  }

  // PO-2026-00002: RECEIVED at MAIN + Partial CASH payment + PRET-2026-00001 returning 2 cracked SGO-JNTWP-6X6
  const po2Num = formatDocNumber("PO-", ctx.yearKey, 2);
  if (
    !(await tx.purchase.findUnique({
      where: { tenantId_purchaseNumber: { tenantId: ctx.tenantId, purchaseNumber: po2Num } },
    }))
  ) {
    const poTime = daysAgo(12);
    const returnTime = daysAgo(11);
    const poId = uuidv7();
    const grnId = uuidv7();
    const sinvId = uuidv7();
    const supplierId = supplierIds.get("SUP-DW-004")!;
    const lines = [
      buildPoLine({
        sku: "AA-EPIPE-20MM",
        unitCode: "BDL",
        factor: "25.0",
        orderedQty: "2.0",
        receivedQty: "2.0",
      }),
      buildPoLine({
        sku: "AA-TRK-2IN",
        unitCode: "BDL",
        factor: "25.0",
        orderedQty: "1.0",
        receivedQty: "1.0",
      }),
      buildPoLine({
        sku: "SGO-JNTWP-6X6",
        unitCode: "UNIT",
        factor: "1.0",
        orderedQty: "10.0",
        receivedQty: "10.0",
      }),
    ];
    const total = roundMoney(
      lines.reduce((acc, l) => acc.plus(toDecimal(l.orderedLineTotal)), toDecimal("0")),
      2,
    );
    const jointLine = lines[2]!;
    const returnQty = "2.0";
    const returnAmount = roundMoney(toDecimal(returnQty).mul(toDecimal(jointLine.unitCost)), 2);
    const netAfterReturn = toDecimal(total).minus(toDecimal(returnAmount));
    const paid = roundMoney(
      netAfterReturn
        .mul("0.50")
        .div("500")
        .toDecimalPlaces(0, BusinessPrisma.Decimal.ROUND_HALF_UP)
        .mul("500"),
      2,
    );
    const outstanding = roundMoney(netAfterReturn.minus(toDecimal(paid)), 2);

    await tx.purchase.create({
      data: {
        id: poId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseNumber: po2Num,
        status: "RECEIVED",
        purchasedAt: poTime,
        dueAt: daysFromNow(18),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        subtotal: total,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: total,
        paidAmount: paid,
        returnedAmount: returnAmount,
        creditedAmount: returnAmount,
        outstandingAmount: outstanding,
        notes: "PVC pipes, trunking & waterproof boxes (2 damaged boxes returned)",
        approvedById: ctx.managerId,
        approvedAt: poTime,
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    const grnItems: BusinessPrisma.GoodsReceiptItemCreateManyInput[] = [];
    let jointPurchaseItemId = "";
    for (let idx = 0; idx < lines.length; idx += 1) {
      const l = lines[idx]!;
      const piId = uuidv7();
      const isReturnedItem = idx === 2;
      if (isReturnedItem) {
        jointPurchaseItemId = piId;
      }
      await tx.purchaseItem.create({
        data: {
          id: piId,
          tenantId: ctx.tenantId,
          purchaseId: poId,
          productId: l.product.id,
          unitId: l.unitId,
          orderedQuantity: l.orderedQty,
          receivedQuantity: l.receivedQty,
          returnedQuantity: isReturnedItem ? returnQty : "0.0",
          conversionFactor: l.factor,
          baseQuantity: l.orderedBaseQty,
          unitCost: l.unitCost,
          taxAmount: "0.00",
          lineTotal: l.orderedLineTotal,
        },
      });
      grnItems.push({
        id: uuidv7(),
        tenantId: ctx.tenantId,
        goodsReceiptId: grnId,
        purchaseItemId: piId,
        productId: l.product.id,
        unitId: l.unitId,
        receivedQuantity: l.receivedQty,
        conversionFactor: l.factor,
        baseQuantity: l.receivedBaseQty,
        unitCost: l.unitCost,
        baseUnitCost: l.baseUnitCost,
        lineTotal: l.receivedLineTotal,
        createdAt: poTime,
      });
      await applyPurchaseStockIn(
        tx,
        ctx,
        ctx.mainBranchId,
        l.product.id,
        l.receivedBaseQty,
        l.baseUnitCost,
        poId,
        ctx.managerId,
        poTime,
      );
    }

    await tx.goodsReceipt.create({
      data: {
        id: grnId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        purchaseId: poId,
        supplierId,
        receiptNumber: formatDocNumber("GRN-", ctx.yearKey, 2),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        notes: "Showroom PVC delivery received; 2 cracked junction boxes noted",
        createdAt: poTime,
      },
    });
    await tx.goodsReceiptItem.createMany({ data: grnItems });

    await tx.supplierInvoice.create({
      data: {
        id: sinvId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseId: poId,
        goodsReceiptId: grnId,
        invoiceNumber: formatDocNumber("SINV-", ctx.yearKey, 2),
        supplierReferenceNo: "AMM-INV-2026-089",
        status: "PARTIALLY_PAID",
        invoiceDate: poTime,
        dueDate: daysFromNow(18),
        subtotal: total,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: total,
        paidAmount: paid,
        creditedAmount: returnAmount,
        outstandingAmount: outstanding,
        notes: "AP credited for 2 returned waterproof boxes; 50% cash paid",
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    await tx.purchasePayment.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        purchaseId: poId,
        supplierId,
        supplierInvoiceId: sinvId,
        paymentMethod: "CASH",
        amount: paid,
        paidAt: daysAgo(11),
        referenceNo: "CASH-SUP-002",
        notes: "Partial cash payment after return adjustment",
        createdById: ctx.managerId,
        createdAt: daysAgo(11),
      },
    });

    const pretId = uuidv7();
    await tx.purchaseReturn.create({
      data: {
        id: pretId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        purchaseId: poId,
        supplierId,
        supplierInvoiceId: sinvId,
        returnNumber: formatDocNumber("PRET-", ctx.yearKey, 1),
        reason: "2 cracked Sogo 6x6 waterproof box lids on arrival",
        returnedAt: returnTime,
        totalReturnAmount: returnAmount,
        apCreditApplied: returnAmount,
        refundDueAmount: "0.00",
        createdById: ctx.managerId,
        createdAt: returnTime,
      },
    });

    await tx.purchaseReturnItem.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        purchaseReturnId: pretId,
        purchaseItemId: jointPurchaseItemId,
        productId: jointLine.product.id,
        unitId: jointLine.unitId,
        quantity: returnQty,
        conversionFactor: "1.0",
        baseQuantity: returnQty,
        unitCost: jointLine.unitCost,
        baseUnitCost: jointLine.baseUnitCost,
        taxRefundAmount: "0.00",
        lineTotal: returnAmount,
        createdAt: returnTime,
      },
    });

    const nextAfterRet = adjustBalance(
      ctx.balances,
      ctx.mainBranchId,
      jointLine.product.id,
      `-${returnQty}`,
    );
    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          productId: jointLine.product.id,
        },
      },
      data: { quantityOnHand: nextAfterRet },
    });
    await tx.inventoryMovement.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        productId: jointLine.product.id,
        movementType: "PURCHASE_RETURN",
        quantityDelta: `-${returnQty}`,
        balanceAfter: nextAfterRet,
        unitCost: jointLine.baseUnitCost,
        referenceType: "PURCHASE_RETURN",
        referenceId: pretId,
        actorId: ctx.managerId,
        createdAt: returnTime,
      },
    });
  }

  // PO-2026-00003: PARTIALLY_RECEIVED at MAIN + GRN-2026-00003 + OPEN SINV-2026-00003
  const po3Num = formatDocNumber("PO-", ctx.yearKey, 3);
  if (
    !(await tx.purchase.findUnique({
      where: { tenantId_purchaseNumber: { tenantId: ctx.tenantId, purchaseNumber: po3Num } },
    }))
  ) {
    const poTime = daysAgo(5);
    const poId = uuidv7();
    const grnId = uuidv7();
    const supplierId = supplierIds.get("SUP-DW-001")!;
    const lines = [
      buildPoLine({
        sku: "JF-MCCB-2P63A",
        unitCode: "UNIT",
        factor: "1.0",
        orderedQty: "10.0",
        receivedQty: "6.0",
      }),
      buildPoLine({
        sku: "ORG-CO-2P63A",
        unitCode: "UNIT",
        factor: "1.0",
        orderedQty: "6.0",
        receivedQty: "6.0",
      }),
      buildPoLine({
        sku: "KGL-SW-1G1W",
        unitCode: "BOX",
        factor: "10.0",
        orderedQty: "3.0",
        receivedQty: "2.0",
      }),
    ];
    const orderedTotal = roundMoney(
      lines.reduce((acc, l) => acc.plus(toDecimal(l.orderedLineTotal)), toDecimal("0")),
      2,
    );
    const receivedTotal = roundMoney(
      lines.reduce((acc, l) => acc.plus(toDecimal(l.receivedLineTotal)), toDecimal("0")),
      2,
    );

    await tx.purchase.create({
      data: {
        id: poId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseNumber: po3Num,
        status: "PARTIALLY_RECEIVED",
        purchasedAt: poTime,
        dueAt: daysFromNow(9),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        subtotal: orderedTotal,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: orderedTotal,
        paidAmount: "0.00",
        returnedAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: orderedTotal,
        notes: "Breakers & KGL switches partial delivery; remaining backordered",
        approvedById: ctx.managerId,
        approvedAt: poTime,
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    const grnItems: BusinessPrisma.GoodsReceiptItemCreateManyInput[] = [];
    for (const l of lines) {
      const piId = uuidv7();
      await tx.purchaseItem.create({
        data: {
          id: piId,
          tenantId: ctx.tenantId,
          purchaseId: poId,
          productId: l.product.id,
          unitId: l.unitId,
          orderedQuantity: l.orderedQty,
          receivedQuantity: l.receivedQty,
          returnedQuantity: "0.0",
          conversionFactor: l.factor,
          baseQuantity: l.orderedBaseQty,
          unitCost: l.unitCost,
          taxAmount: "0.00",
          lineTotal: l.orderedLineTotal,
        },
      });
      grnItems.push({
        id: uuidv7(),
        tenantId: ctx.tenantId,
        goodsReceiptId: grnId,
        purchaseItemId: piId,
        productId: l.product.id,
        unitId: l.unitId,
        receivedQuantity: l.receivedQty,
        conversionFactor: l.factor,
        baseQuantity: l.receivedBaseQty,
        unitCost: l.unitCost,
        baseUnitCost: l.baseUnitCost,
        lineTotal: l.receivedLineTotal,
        createdAt: poTime,
      });
      await applyPurchaseStockIn(
        tx,
        ctx,
        ctx.mainBranchId,
        l.product.id,
        l.receivedBaseQty,
        l.baseUnitCost,
        poId,
        ctx.managerId,
        poTime,
      );
    }

    await tx.goodsReceipt.create({
      data: {
        id: grnId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        purchaseId: poId,
        supplierId,
        receiptNumber: formatDocNumber("GRN-", ctx.yearKey, 3),
        receivedAt: poTime,
        receivedById: ctx.managerId,
        notes: "First shipment received (4 MCCBs & 1 KGL box pending)",
        createdAt: poTime,
      },
    });
    await tx.goodsReceiptItem.createMany({ data: grnItems });

    await tx.supplierInvoice.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseId: poId,
        goodsReceiptId: grnId,
        invoiceNumber: formatDocNumber("SINV-", ctx.yearKey, 3),
        supplierReferenceNo: "YCE-INV-2026-318",
        status: "OPEN",
        invoiceDate: poTime,
        dueDate: daysFromNow(9),
        subtotal: receivedTotal,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: receivedTotal,
        paidAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: receivedTotal,
        notes: "Supplier invoice for first partial delivery",
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });
  }

  // PO-2026-00004: DRAFT
  const po4Num = formatDocNumber("PO-", ctx.yearKey, 4);
  if (
    !(await tx.purchase.findUnique({
      where: { tenantId_purchaseNumber: { tenantId: ctx.tenantId, purchaseNumber: po4Num } },
    }))
  ) {
    const poTime = daysAgo(1);
    const poId = uuidv7();
    const supplierId = supplierIds.get("SUP-DW-005")!;
    const lines = [
      buildPoLine({
        sku: "FSU-RC-1P8L",
        unitCode: "PCS",
        factor: "1.0",
        orderedQty: "5.0",
        receivedQty: "0.0",
      }),
      buildPoLine({
        sku: "TC-PAN-142L",
        unitCode: "PCS",
        factor: "1.0",
        orderedQty: "4.0",
        receivedQty: "0.0",
      }),
      buildPoLine({
        sku: "JF-EXFAN-10IN",
        unitCode: "PCS",
        factor: "1.0",
        orderedQty: "3.0",
        receivedQty: "0.0",
      }),
    ];
    const total = roundMoney(
      lines.reduce((acc, l) => acc.plus(toDecimal(l.orderedLineTotal)), toDecimal("0")),
      2,
    );

    await tx.purchase.create({
      data: {
        id: poId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        supplierId,
        purchaseNumber: po4Num,
        status: "DRAFT",
        purchasedAt: poTime,
        dueAt: daysFromNow(14),
        subtotal: total,
        discountAmount: "0.00",
        taxTotal: "0.00",
        totalAmount: total,
        paidAmount: "0.00",
        returnedAmount: "0.00",
        creditedAmount: "0.00",
        outstandingAmount: total,
        notes: "Draft kitchen appliances & exhaust fan restock order",
        createdById: ctx.managerId,
        createdAt: poTime,
      },
    });

    await tx.purchaseItem.createMany({
      data: lines.map((l) => ({
        id: uuidv7(),
        tenantId: ctx.tenantId,
        purchaseId: poId,
        productId: l.product.id,
        unitId: l.unitId,
        orderedQuantity: l.orderedQty,
        receivedQuantity: "0.0",
        returnedQuantity: "0.0",
        conversionFactor: l.factor,
        baseQuantity: l.orderedBaseQty,
        unitCost: l.unitCost,
        taxAmount: "0.00",
        lineTotal: l.orderedLineTotal,
      })),
    });
  }
}

async function seedCustomersAndPortalUsers(
  tx: TxClient,
  ctx: DemoContext,
  passcodeHash: string,
): Promise<ReadonlyMap<string, string>> {
  const specs = [
    {
      code: "CUST-DW-001",
      name: "ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)",
      nameSecondary: "U Kyaw Min Electrical Contractor",
      phone: "09400000001",
      email: "kyawmin.elec@contractor.local",
      address: "No. 15, Hledan Street, Kamayut, Yangon",
      creditLimit: "3000000.00",
      hasPortal: true,
    },
    {
      code: "CUST-DW-002",
      name: "မင်းသုခ ဆောက်လုပ်ရေးနှင့် လျှပ်စစ်",
      nameSecondary: "Min Thukha Construction & MEP",
      phone: "09400000002",
      email: "procurement@minthukha.local",
      address: "No. 88, Kabar Aye Pagoda Road, Bahan, Yangon",
      creditLimit: "5000000.00",
      hasPortal: true,
    },
    {
      code: "CUST-DW-003",
      name: "ကိုဇော်လင်း (အိမ်တွင်းမီးတပ်ဆင်ရေး)",
      nameSecondary: "Ko Zaw Lin Interior Wiring Services",
      phone: "09400000003",
      email: "zawlin.wiring@contractor.local",
      address: "No. 45, Thuwunna Main Road, Thingangyun, Yangon",
      creditLimit: "2000000.00",
      hasPortal: true,
    },
    {
      code: "CUST-DW-004",
      name: "ဒေါ်မြတ်နိုးအိမ် (မီးအလှဆင်လုပ်ငန်း)",
      nameSecondary: "Daw Myat Noe Lighting & Decor",
      phone: "09400000004",
      email: "myatnoe.decor@shop.local",
      address: "No. 12, Parami Road, Yankin, Yangon",
      creditLimit: "2500000.00",
      hasPortal: true,
    },
    {
      code: "CUST-DW-005",
      name: "သန်လျင် စက်မှုဇုန် ပြုပြင်ထိန်းသိမ်းရေး",
      nameSecondary: "Thanlyin Industrial Maintenance Team",
      phone: "09400000005",
      email: "maint@thanlyinzone.local",
      address: "Plot 21, Thilawa Support Road, Thanlyin, Yangon",
      creditLimit: "8000000.00",
      hasPortal: false,
    },
    {
      code: "CUST-DW-006",
      name: "ရွှေမင်းသား ဆိုလာနှင့် စွမ်းအင်",
      nameSecondary: "Shwe Min Thar Solar & Energy",
      phone: "09400000006",
      email: "solar@shweminthar.local",
      address: "No. 33, Pyay Road, 8 Mile, Mayangone, Yangon",
      creditLimit: "4000000.00",
      hasPortal: false,
    },
    {
      code: "CUST-DW-007",
      name: "ဦးစိုးမိုး (အဲကွန်းနှင့် ရေခဲသေတ္တာပြင်)",
      nameSecondary: "U Soe Moe HVAC & Appliance Repair",
      phone: "09400000007",
      email: null,
      address: "No. 61, Waizayantar Road, South Okkalapa, Yangon",
      creditLimit: "500000.00",
      hasPortal: false,
    },
    {
      code: "CUST-DW-008",
      name: "အောင်သပြေ ဟိုတယ်နှင့် ဧည့်ရိပ်သာ",
      nameSecondary: "Aung Thapyay Hotel & Guesthouse",
      phone: "09400000008",
      email: "purchasing@aungthapyay.local",
      address: "No. 19, Shwe Taung Gyar Street, Bahan, Yangon",
      creditLimit: "3500000.00",
      hasPortal: true,
    },
  ] as const;

  const customerIds = new Map<string, string>();
  const walkIn = await tx.customer.findUniqueOrThrow({
    where: { tenantId_code: { tenantId: ctx.tenantId, code: "WALK-IN" } },
  });
  customerIds.set("WALK-IN", walkIn.id);

  for (const c of specs) {
    const row = await tx.customer.upsert({
      where: { tenantId_code: { tenantId: ctx.tenantId, code: c.code } },
      update: {
        name: c.name,
        nameSecondary: c.nameSecondary,
        phone: c.phone,
        email: c.email ? c.email.toLowerCase() : null,
        address: c.address,
        creditLimit: c.creditLimit,
        isWalkIn: false,
        isActive: true,
        archivedAt: null,
      },
      create: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        code: c.code,
        name: c.name,
        nameSecondary: c.nameSecondary,
        phone: c.phone,
        email: c.email ? c.email.toLowerCase() : null,
        address: c.address,
        creditLimit: c.creditLimit,
        isWalkIn: false,
        isActive: true,
      },
    });
    customerIds.set(c.code, row.id);

    if (c.hasPortal) {
      const cu = await tx.customerUser.upsert({
        where: { tenantId_phone: { tenantId: ctx.tenantId, phone: c.phone } },
        update: {
          customerId: row.id,
          email: c.email ? c.email.toLowerCase() : null,
          passcodeHash,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          customerId: row.id,
          phone: c.phone,
          email: c.email ? c.email.toLowerCase() : null,
          passcodeHash,
          isActive: true,
        },
      });
      await tx.customerUserPreference.upsert({
        where: { tenantId_customerUserId: { tenantId: ctx.tenantId, customerUserId: cu.id } },
        update: {},
        create: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          customerId: row.id,
          customerUserId: cu.id,
          themeMode: "LIGHT",
          locale: c.code === "CUST-DW-001" ? "MY" : "EN",
        },
      });
    }
  }

  return customerIds;
}

async function seedSalesInvoicesReturnsAndLoyalty(
  tx: TxClient,
  ctx: DemoContext,
  customerIds: ReadonlyMap<string, string>,
): Promise<void> {
  interface SaleLineSpec {
    readonly sku: string;
    readonly unitCode?: string;
    readonly qty: string;
    readonly factor?: string;
    readonly unitPriceOverride?: string;
  }

  const buildLine = (spec: SaleLineSpec) => {
    const product = ctx.productsBySku.get(spec.sku)!;
    const unitCode = spec.unitCode ?? product.baseUnitCode;
    const conversion =
      unitCode !== product.baseUnitCode
        ? ctx.conversionsBySku.get(spec.sku)?.get(unitCode)
        : undefined;
    if (unitCode !== product.baseUnitCode && !conversion && !spec.factor) {
      throw new Error(
        `Missing unit conversion "${unitCode}" for product "${spec.sku}" in sales seed.`,
      );
    }
    const factor = spec.factor ?? conversion?.factorToBase ?? "1.0";
    const baseQty = roundQuantity(toDecimal(spec.qty).mul(toDecimal(factor)), 1);
    const catalogUnitPrice =
      unitCode !== product.baseUnitCode
        ? (conversion?.defaultUnitPrice ??
          roundMoney(toDecimal(product.defaultSellingPrice).mul(toDecimal(factor)), 2))
        : product.defaultSellingPrice;
    const actualUnitPrice = spec.unitPriceOverride ?? catalogUnitPrice;
    const lineTotal = roundMoney(toDecimal(spec.qty).mul(toDecimal(actualUnitPrice)), 2);
    return {
      product,
      unitId: ctx.unitIds.get(unitCode)!,
      qty: spec.qty,
      factor,
      baseQty,
      catalogUnitPrice,
      actualUnitPrice,
      lineTotal,
      unitCost: ctx.productCostsBySku.get(spec.sku)!,
    };
  };

  let program = await tx.loyaltyProgram.findFirst({
    where: { tenantId: ctx.tenantId, isActive: true },
  });
  if (!program) {
    program = await tx.loyaltyProgram.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        name: "Duwun Star Contractor Rewards",
        isActive: true,
        pointsCurrencyRatio: "100.0000",
        expiryDays: 365,
        allowNegativeClawback: false,
      },
    });
  }

  const enrolledCodes = ["CUST-DW-001", "CUST-DW-002", "CUST-DW-004", "CUST-DW-006", "CUST-DW-008"];
  const loyaltyAccounts = new Map<
    string,
    {
      id: string;
      customerId: string;
      currentBalance: BusinessPrisma.Decimal;
      lifetimeEarned: BusinessPrisma.Decimal;
      lifetimeRedeemed: BusinessPrisma.Decimal;
    }
  >();
  for (const code of enrolledCodes) {
    const customerId = customerIds.get(code)!;
    let acc = await tx.loyaltyAccount.findUnique({
      where: { tenantId_customerId: { tenantId: ctx.tenantId, customerId } },
    });
    if (!acc) {
      acc = await tx.loyaltyAccount.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          customerId,
          programId: program.id,
          currentBalance: "0.0000",
          lifetimeEarned: "0.0000",
          lifetimeRedeemed: "0.0000",
        },
      });
    }
    loyaltyAccounts.set(code, acc);
  }

  const recordLoyaltyEarn = async (
    customerCode: string,
    paidAmount: string,
    paymentId: string,
    earnedAt: Date,
  ) => {
    const acc = loyaltyAccounts.get(customerCode);
    if (!acc) {
      return;
    }
    const existing = await tx.loyaltyTransaction.findFirst({
      where: {
        tenantId: ctx.tenantId,
        accountId: acc.id,
        txType: "EARN",
        referenceType: "PAYMENT",
        referenceId: paymentId,
      },
    });
    if (existing) {
      return;
    }
    const pointsNum = Math.floor(Number(paidAmount) / 1000);
    if (pointsNum <= 0) {
      return;
    }
    const pointsStr = roundCost(String(pointsNum), 4);
    const nextBalance = toDecimal(acc.currentBalance.toString()).plus(toDecimal(pointsStr));
    const nextEarned = toDecimal(acc.lifetimeEarned.toString()).plus(toDecimal(pointsStr));
    const earnTxId = uuidv7();

    await tx.loyaltyTransaction.create({
      data: {
        id: earnTxId,
        tenantId: ctx.tenantId,
        accountId: acc.id,
        customerId: acc.customerId,
        txType: "EARN",
        pointsDelta: pointsStr,
        balanceAfter: roundCost(nextBalance, 4),
        referenceType: "PAYMENT",
        referenceId: paymentId,
        notes: `Earned ${pointsNum} pts on payment`,
        idempotencyKey: `demo-earn-${paymentId}`,
        createdById: ctx.cashierId,
        createdAt: earnedAt,
      },
    });

    await tx.loyaltyPointLot.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        accountId: acc.id,
        earnTransactionId: earnTxId,
        earnedPoints: pointsStr,
        remainingPoints: pointsStr,
        expiresAt: daysFromNow(350),
        createdAt: earnedAt,
      },
    });

    await tx.loyaltyAccount.update({
      where: { id: acc.id },
      data: {
        currentBalance: roundCost(nextBalance, 4),
        lifetimeEarned: roundCost(nextEarned, 4),
      },
    });

    acc.currentBalance = new BusinessPrisma.Decimal(roundCost(nextBalance, 4));
    acc.lifetimeEarned = new BusinessPrisma.Decimal(roundCost(nextEarned, 4));
  };

  interface PaymentSpec {
    readonly paymentNumber: string;
    readonly receiptNumber: string;
    readonly method: "CASH" | "BANK_TRANSFER" | "CARD" | "LOYALTY";
    readonly amount: string;
    readonly paidAt: Date;
    readonly referenceNo?: string;
  }

  interface InvoiceSpec {
    readonly saleNumber?: string;
    readonly invoiceNumber: string | null;
    readonly originalInvoiceNumber?: string;
    readonly sourceType?: "LIVE_SALE" | "HISTORICAL_MANUAL";
    readonly status: "FINALIZED" | "MIGRATED" | "VOIDED" | "DRAFT";
    readonly channel: "POS" | "BACKOFFICE";
    readonly customerCode: string;
    readonly actorId: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly notes: string;
    readonly lines: readonly SaleLineSpec[];
    readonly discount?: {
      readonly type: "FIXED" | "PERCENTAGE";
      readonly value: string;
      readonly reason: string;
      readonly needsOverride?: boolean;
    };
    readonly payments?: readonly PaymentSpec[];
    readonly voidReason?: string;
    readonly deductStock?: boolean;
  }

  const createInvoiceFlow = async (
    spec: InvoiceSpec,
  ): Promise<{
    readonly invoiceId: string;
    readonly lineItemIds: readonly string[];
    readonly grandTotal: string;
  }> => {
    if (spec.invoiceNumber) {
      const existing = await tx.invoice.findFirst({
        where: { tenantId: ctx.tenantId, invoiceNumber: spec.invoiceNumber },
        include: { items: { orderBy: { id: "asc" } } },
      });
      if (existing) {
        return {
          invoiceId: existing.id,
          lineItemIds: existing.items.map((it) => it.id),
          grandTotal: existing.grandTotal.toFixed(2),
        };
      }
    } else if (spec.saleNumber) {
      const existingSale = await tx.sale.findUnique({
        where: { tenantId_saleNumber: { tenantId: ctx.tenantId, saleNumber: spec.saleNumber } },
      });
      if (existingSale) {
        const existingInv = await tx.invoice.findFirst({
          where: { tenantId: ctx.tenantId, saleId: existingSale.id },
          include: { items: { orderBy: { id: "asc" } } },
        });
        if (existingInv) {
          return {
            invoiceId: existingInv.id,
            lineItemIds: existingInv.items.map((it) => it.id),
            grandTotal: existingInv.grandTotal.toFixed(2),
          };
        }
      }
    }

    const builtLines = spec.lines.map(buildLine);
    const subtotal = roundMoney(
      builtLines.reduce((acc, l) => acc.plus(toDecimal(l.lineTotal)), toDecimal("0")),
      2,
    );
    let discountTotal = "0.00";
    if (spec.discount) {
      discountTotal =
        spec.discount.type === "FIXED"
          ? roundMoney(spec.discount.value, 2)
          : roundMoney(toDecimal(subtotal).mul(toDecimal(spec.discount.value)).div("100"), 2);
    }
    const grandTotal = roundMoney(toDecimal(subtotal).minus(toDecimal(discountTotal)), 2);
    const customerId = customerIds.get(spec.customerCode)!;

    let saleId: string | null = null;
    if (spec.saleNumber) {
      saleId = uuidv7();
      await tx.sale.create({
        data: {
          id: saleId,
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          customerId,
          saleNumber: spec.saleNumber,
          channel: spec.channel,
          status:
            spec.status === "DRAFT" ? "DRAFT" : spec.status === "VOIDED" ? "VOIDED" : "COMPLETED",
          soldAt: spec.issuedAt,
          cashierId: spec.actorId,
          ...(spec.discount
            ? {
                discountType: spec.discount.type,
                discountValue: spec.discount.value,
                discountReason: spec.discount.reason,
              }
            : {}),
          notes: spec.notes,
          createdAt: spec.issuedAt,
        },
      });

      await tx.saleItem.createMany({
        data: builtLines.map((l) => ({
          id: uuidv7(),
          tenantId: ctx.tenantId,
          saleId: saleId!,
          productId: l.product.id,
          unitId: l.unitId,
          quantity: l.qty,
          conversionFactor: l.factor,
          catalogUnitPrice: l.catalogUnitPrice,
          actualUnitPrice: l.actualUnitPrice,
          lineTotal: l.lineTotal,
          createdAt: spec.issuedAt,
        })),
      });
    }

    const invoiceId = uuidv7();
    await tx.invoice.create({
      data: {
        id: invoiceId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        customerId,
        saleId,
        invoiceNumber: null,
        originalInvoiceNumber: spec.originalInvoiceNumber ?? null,
        sourceType: spec.sourceType ?? "LIVE_SALE",
        status: "DRAFT",
        issuedAt: spec.issuedAt,
        dueAt: spec.dueAt,
        subtotal,
        discountTotal,
        taxTotal: "0.00",
        grandTotal,
        paidTotal: "0.00",
        creditedTotal: "0.00",
        returnedTotal: "0.00",
        outstandingAmount: grandTotal,
        notes: spec.notes,
        createdById: spec.actorId,
        createdAt: spec.issuedAt,
      },
    });

    const lineItemIds: string[] = [];
    for (const l of builtLines) {
      const itemId = uuidv7();
      lineItemIds.push(itemId);
      await tx.invoiceItem.create({
        data: {
          id: itemId,
          tenantId: ctx.tenantId,
          invoiceId,
          productId: l.product.id,
          descriptionSnapshot: formatInvoiceDescriptionSnapshot(
            l.product.name,
            l.product.nameSecondary,
          ),
          unitId: l.unitId,
          quantity: l.qty,
          conversionFactor: l.factor,
          baseQuantity: l.baseQty,
          catalogUnitPrice: l.catalogUnitPrice,
          actualUnitPrice: l.actualUnitPrice,
          discountAmount: "0.00",
          taxRate: "0.00",
          taxAmount: "0.00",
          lineTotal: l.lineTotal,
        },
      });
    }

    if (spec.discount) {
      await tx.invoiceDiscount.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          invoiceId,
          discountType: spec.discount.type,
          discountValue: spec.discount.value,
          computedAmount: discountTotal,
          reason: spec.discount.reason,
          appliedById: spec.actorId,
          approvedById: spec.discount.needsOverride ? ctx.managerId : null,
          createdAt: spec.issuedAt,
        },
      });

      if (spec.discount.needsOverride && saleId) {
        const effPct = roundMoney(toDecimal(discountTotal).mul("100").div(toDecimal(subtotal)), 2);
        await tx.discountOverrideApproval.create({
          data: {
            id: uuidv7(),
            tenantId: ctx.tenantId,
            branchId: ctx.mainBranchId,
            saleId,
            tokenHash: sha256Hex(`override-${saleId}`),
            cartPayloadHash: sha256Hex(`cart-${saleId}-${grandTotal}`),
            effectiveDiscountPercent: effPct,
            approvedDiscountTotal: discountTotal,
            reason: spec.discount.reason,
            requestedById: spec.actorId,
            approvedById: ctx.managerId,
            expiresAt: daysFromNow(1),
            consumedAt: spec.issuedAt,
            consumedByInvoiceId: invoiceId,
            createdAt: spec.issuedAt,
          },
        });
      }
    }

    if (spec.status === "DRAFT") {
      return { invoiceId, lineItemIds, grandTotal };
    }

    const totalPaid = roundMoney(
      (spec.payments ?? []).reduce((acc, p) => acc.plus(toDecimal(p.amount)), toDecimal("0")),
      2,
    );
    const outstanding = roundMoney(toDecimal(grandTotal).minus(toDecimal(totalPaid)), 2);

    if (spec.status === "VOIDED") {
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: "FINALIZED",
          invoiceNumber: spec.invoiceNumber,
          finalizedAt: spec.issuedAt,
          paidTotal: "0.00",
          outstandingAmount: grandTotal,
        },
      });
      await tx.invoice.update({
        where: { id: invoiceId },
        data: {
          status: "VOIDED",
          paidTotal: "0.00",
          returnedTotal: "0.00",
          creditedTotal: "0.00",
          outstandingAmount: "0.00",
          voidedAt: daysAgo(3),
          voidedById: ctx.managerId,
          voidReason: spec.voidReason ?? "Voided before payment",
        },
      });
      return { invoiceId, lineItemIds, grandTotal };
    }

    if (spec.deductStock !== false) {
      for (const l of builtLines) {
        const nextMain = adjustBalance(
          ctx.balances,
          ctx.mainBranchId,
          l.product.id,
          `-${l.baseQty}`,
        );
        await tx.inventory.update({
          where: {
            tenantId_branchId_productId: {
              tenantId: ctx.tenantId,
              branchId: ctx.mainBranchId,
              productId: l.product.id,
            },
          },
          data: { quantityOnHand: nextMain },
        });
        await tx.inventoryMovement.create({
          data: {
            id: uuidv7(),
            tenantId: ctx.tenantId,
            branchId: ctx.mainBranchId,
            productId: l.product.id,
            movementType: "SALE_OUT",
            quantityDelta: `-${l.baseQty}`,
            balanceAfter: nextMain,
            unitCost: l.unitCost,
            referenceType: "INVOICE",
            referenceId: invoiceId,
            actorId: spec.actorId,
            createdAt: spec.issuedAt,
          },
        });
      }
    }

    await tx.invoice.update({
      where: { id: invoiceId },
      data: {
        status: spec.status,
        invoiceNumber: spec.invoiceNumber,
        finalizedAt: spec.issuedAt,
        paidTotal: totalPaid,
        outstandingAmount: outstanding,
      },
    });

    for (const p of spec.payments ?? []) {
      const paymentId = uuidv7();
      await tx.payment.create({
        data: {
          id: paymentId,
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          customerId,
          paymentNumber: p.paymentNumber,
          paymentMethod: p.method,
          amount: p.amount,
          unallocatedAmount: "0.00",
          status: "POSTED",
          paidAt: p.paidAt,
          referenceNo: p.referenceNo ?? null,
          notes: `Payment for ${spec.invoiceNumber}`,
          createdById: spec.actorId,
          createdAt: p.paidAt,
        },
      });
      await tx.paymentAllocation.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          paymentId,
          invoiceId,
          customerId,
          allocatedAmount: p.amount,
          createdAt: p.paidAt,
        },
      });
      await tx.receipt.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          paymentId,
          customerId,
          receiptNumber: p.receiptNumber,
          issuedAt: p.paidAt,
          amount: p.amount,
          notes: `Official receipt for ${spec.invoiceNumber}`,
          issuedById: spec.actorId,
          createdAt: p.paidAt,
        },
      });

      if (p.method !== "LOYALTY") {
        await recordLoyaltyEarn(spec.customerCode, p.amount, paymentId, p.paidAt);
      }
    }

    return { invoiceId, lineItemIds, grandTotal };
  };

  // INV-2026-00001: Walk-in retail POS checkout (CASH, paid)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 1),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 1),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "WALK-IN",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(20),
    dueAt: null,
    notes: "Walk-in retail POS lighting & sockets purchase",
    lines: [
      { sku: "JF-UFO-12W", qty: "4.0" },
      { sku: "JF-DM-SW-1G-LG", qty: "3.0" },
      { sku: "JF-SKT-3W-STD", qty: "2.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 1),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 1),
        method: "CASH",
        amount: String(4 * 9600 + 3 * 5100 + 2 * 2600) + ".00",
        paidAt: daysAgo(20),
      },
    ],
  });

  // INV-2026-00002: Contractor bulk wiring (CUST-DW-001, partial AR, BANK_TRANSFER)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 2),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 2),
    status: "FINALIZED",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-001",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(18),
    dueAt: daysFromNow(10),
    notes: "Contractor bulk cables & breaker order (partial AR)",
    lines: [
      { sku: "GM-WIR-2P5MM", unitCode: "ROLL", qty: "2.0" },
      { sku: "JF-MCCB-2P63A", qty: "2.0" },
      { sku: "CLP-PH-NO12", qty: "5.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 2),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 2),
        method: "BANK_TRANSFER",
        amount: "500000.00",
        paidAt: daysAgo(15),
        referenceNo: "KBZ-884120",
      },
    ],
  });

  // INV-2026-00003: Overdue contractor AR (CUST-DW-003)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 3),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 3),
    status: "FINALIZED",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-003",
    actorId: ctx.managerId,
    issuedAt: daysAgo(17),
    dueAt: daysAgo(3),
    notes: "Conduits & wall switches credit delivery (overdue)",
    lines: [
      { sku: "AA-EPIPE-20MM", qty: "15.0" },
      { sku: "JF-GRN-1G1W", qty: "10.0" },
      { sku: "ORG-CO-2P63A", qty: "2.0" },
    ],
  });

  // INV-2026-00004: 8% PERCENTAGE Discount + DiscountOverrideApproval (CUST-DW-002)
  const inv4Gross = 4 * 11300 + 2 * 10000 + 5 * 5500; // 92700
  const inv4Disc = roundMoney(toDecimal(String(inv4Gross)).mul("8").div("100"), 2);
  const inv4Net = roundMoney(toDecimal(String(inv4Gross)).minus(toDecimal(inv4Disc)), 2);
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 4),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 4),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "CUST-DW-002",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(14),
    dueAt: null,
    notes: "MEP project order with manager-approved 8% discount",
    lines: [
      { sku: "MST-UFO-18W", qty: "4.0" },
      { sku: "MST-2LN-4FT", qty: "2.0" },
      { sku: "AA-TRK-1IN", qty: "5.0" },
    ],
    discount: {
      type: "PERCENTAGE",
      value: "8.00",
      reason: "Manager-approved MEP contractor bulk discount",
      needsOverride: true,
    },
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 3),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 3),
        method: "BANK_TRANSFER",
        amount: inv4Net,
        paidAt: daysAgo(14),
        referenceNo: "AYA-441082",
      },
    ],
  });

  // INV-2026-00005: Solar equipment paid by CARD (CUST-DW-006)
  const inv5Total = roundMoney(String(2 * 128000 + 1 * 155500), 2);
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 5),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 5),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "CUST-DW-006",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(12),
    dueAt: null,
    notes: "Solar floodlight supply for Shwe Min Thar",
    lines: [
      { sku: "JF-SOL-SL-60W", qty: "2.0" },
      { sku: "MDR-S23A-100W", qty: "1.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 4),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 4),
        method: "CARD",
        amount: inv5Total,
        paidAt: daysAgo(12),
        referenceNo: "MPU-POS-9914",
      },
    ],
  });

  // INV-2026-00006: Paid CASH + SalesReturn RET-2026-00001 (CREDIT_NOTE -> CustomerCredit)
  const inv6Total = roundMoney(String(4 * 9800 + 4 * 12700), 2);
  const inv6Res = await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 6),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 6),
    status: "FINALIZED",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-004",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(10),
    dueAt: null,
    notes: "Lighting & water heater switch supply",
    lines: [
      { sku: "KGL-WH-SW", qty: "4.0" },
      { sku: "MDR-SP-SQ-12W", qty: "4.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 5),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 5),
        method: "CASH",
        amount: inv6Total,
        paidAt: daysAgo(10),
      },
    ],
  });

  const ret1Num = formatDocNumber("RET-", ctx.yearKey, 1);
  if (
    !(await tx.salesReturn.findUnique({
      where: { tenantId_returnNumber: { tenantId: ctx.tenantId, returnNumber: ret1Num } },
    }))
  ) {
    const retTime = daysAgo(9);
    const retId = uuidv7();
    const cust4Id = customerIds.get("CUST-DW-004")!;
    const prod = ctx.productsBySku.get("KGL-WH-SW")!;
    const retQty = "2.0";
    const retTotal = roundMoney(toDecimal(retQty).mul(toDecimal(prod.defaultSellingPrice)), 2);

    await tx.salesReturn.create({
      data: {
        id: retId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        invoiceId: inv6Res.invoiceId,
        customerId: cust4Id,
        returnNumber: ret1Num,
        reason: "Customer changed project specification (2 unused KGL Water Heater Switches)",
        totalRefundAmount: retTotal,
        arCreditApplied: "0.00",
        netSettlementAmount: retTotal,
        loyaltyRefundDeduction: "0.00",
        settlementType: "CREDIT_NOTE",
        createdById: ctx.managerId,
        createdAt: retTime,
      },
    });
    await tx.salesReturnItem.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        salesReturnId: retId,
        invoiceItemId: inv6Res.lineItemIds[0]!,
        productId: prod.id,
        unitId: prod.baseUnitId,
        quantity: retQty,
        conversionFactor: "1.0",
        baseQuantity: retQty,
        unitPrice: prod.defaultSellingPrice,
        discountRefundAmount: "0.00",
        taxRefundAmount: "0.00",
        lineTotal: retTotal,
      },
    });
    await tx.customerCredit.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        customerId: cust4Id,
        sourceType: "SALES_RETURN",
        sourceId: retId,
        originalAmount: retTotal,
        remainingAmount: retTotal,
        createdAt: retTime,
      },
    });
    await tx.invoice.update({
      where: { id: inv6Res.invoiceId },
      data: { returnedTotal: retTotal },
    });

    const nextBal = adjustBalance(ctx.balances, ctx.mainBranchId, prod.id, retQty);
    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          productId: prod.id,
        },
      },
      data: { quantityOnHand: nextBal },
    });
    await tx.inventoryMovement.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        productId: prod.id,
        movementType: "RETURN_IN",
        quantityDelta: retQty,
        balanceAfter: nextBal,
        unitCost: ctx.productCostsBySku.get("KGL-WH-SW")!,
        referenceType: "SALES_RETURN",
        referenceId: retId,
        actorId: ctx.managerId,
        createdAt: retTime,
      },
    });
  }

  // INV-2026-00007: Walk-in POS CASH + RET-2026-00002 (CASH_REFUND)
  const inv7Total = roundMoney(String(3 * 11300 + 2 * 11600), 2);
  const inv7Res = await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 7),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 7),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "WALK-IN",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(8),
    dueAt: null,
    notes: "Walk-in UFO bulbs counter sale",
    lines: [
      { sku: "MST-UFO-18W", qty: "3.0" },
      { sku: "JF-UFO-18W", qty: "2.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 6),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 6),
        method: "CASH",
        amount: inv7Total,
        paidAt: daysAgo(8),
      },
    ],
  });

  const ret2Num = formatDocNumber("RET-", ctx.yearKey, 2);
  if (
    !(await tx.salesReturn.findUnique({
      where: { tenantId_returnNumber: { tenantId: ctx.tenantId, returnNumber: ret2Num } },
    }))
  ) {
    const retTime = daysAgo(7);
    const retId = uuidv7();
    const walkInId = customerIds.get("WALK-IN")!;
    const prod = ctx.productsBySku.get("MST-UFO-18W")!;
    const retQty = "1.0";
    const retTotal = prod.defaultSellingPrice;

    await tx.salesReturn.create({
      data: {
        id: retId,
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        invoiceId: inv7Res.invoiceId,
        customerId: walkInId,
        returnNumber: ret2Num,
        reason: "Customer bought extra 18W bulb; cash refund issued",
        totalRefundAmount: retTotal,
        arCreditApplied: "0.00",
        netSettlementAmount: retTotal,
        loyaltyRefundDeduction: "0.00",
        settlementType: "CASH_REFUND",
        createdById: ctx.cashierId,
        createdAt: retTime,
      },
    });
    await tx.salesReturnItem.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        salesReturnId: retId,
        invoiceItemId: inv7Res.lineItemIds[0]!,
        productId: prod.id,
        unitId: prod.baseUnitId,
        quantity: retQty,
        conversionFactor: "1.0",
        baseQuantity: retQty,
        unitPrice: prod.defaultSellingPrice,
        discountRefundAmount: "0.00",
        taxRefundAmount: "0.00",
        lineTotal: retTotal,
      },
    });
    await tx.invoice.update({
      where: { id: inv7Res.invoiceId },
      data: { returnedTotal: retTotal },
    });

    const nextBal = adjustBalance(ctx.balances, ctx.mainBranchId, prod.id, retQty);
    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: ctx.tenantId,
          branchId: ctx.mainBranchId,
          productId: prod.id,
        },
      },
      data: { quantityOnHand: nextBal },
    });
    await tx.inventoryMovement.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        branchId: ctx.mainBranchId,
        productId: prod.id,
        movementType: "RETURN_IN",
        quantityDelta: retQty,
        balanceAfter: nextBal,
        unitCost: ctx.productCostsBySku.get("MST-UFO-18W")!,
        referenceType: "SALES_RETURN",
        referenceId: retId,
        actorId: ctx.cashierId,
        createdAt: retTime,
      },
    });
  }

  // INV-2026-00008: Split payment LOYALTY (100 pts = 10,000 MMK) + BANK_TRANSFER (CUST-DW-001)
  const inv8Total = roundMoney(String(1 * 193000 + 2 * 26000), 2); // RR 1.5mm2 (193000) + 2x Extension PS3 (52000) = 245000
  const loyaltyRedeemMmk = "10000.00";
  const inv8BankAmount = roundMoney(toDecimal(inv8Total).minus(toDecimal(loyaltyRedeemMmk)), 2);

  const existingInv8 = await tx.invoice.findFirst({
    where: { tenantId: ctx.tenantId, invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 8) },
  });
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 8),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 8),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "CUST-DW-001",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(6),
    dueAt: null,
    notes: "Contractor purchase using 100 loyalty points + KBZPay balance",
    lines: [
      { sku: "RR-WIR-1P5MM", unitCode: "ROLL", qty: "1.0" },
      { sku: "JF-EXT-5M-PS3", qty: "2.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 7),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 7),
        method: "LOYALTY",
        amount: loyaltyRedeemMmk,
        paidAt: daysAgo(6),
        referenceNo: "LOY-100PTS",
      },
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 8),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 8),
        method: "BANK_TRANSFER",
        amount: inv8BankAmount,
        paidAt: daysAgo(6),
        referenceNo: "KBZ-889501",
      },
    ],
  });

  if (!existingInv8) {
    const acc1 = loyaltyAccounts.get("CUST-DW-001")!;
    const pay7 = await tx.payment.findUniqueOrThrow({
      where: {
        tenantId_paymentNumber: {
          tenantId: ctx.tenantId,
          paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 7),
        },
      },
    });
    const redeemPts = "100.0000";
    const lots = await tx.loyaltyPointLot.findMany({
      where: { tenantId: ctx.tenantId, accountId: acc1.id, remainingPoints: { gt: 0 } },
      orderBy: { createdAt: "asc" },
    });
    let remainingToDeduct = toDecimal(redeemPts);
    for (const lot of lots) {
      if (remainingToDeduct.lte(0)) break;
      const lotRem = toDecimal(lot.remainingPoints.toString());
      const take = lotRem.gte(remainingToDeduct) ? remainingToDeduct : lotRem;
      await tx.loyaltyPointLot.update({
        where: { id: lot.id },
        data: { remainingPoints: roundCost(lotRem.minus(take), 4) },
      });
      remainingToDeduct = remainingToDeduct.minus(take);
    }
    const nextBalAfterRedeem = toDecimal(acc1.currentBalance.toString()).minus(
      toDecimal(redeemPts),
    );
    const nextRedeemed = toDecimal(acc1.lifetimeRedeemed.toString()).plus(toDecimal(redeemPts));
    await tx.loyaltyTransaction.create({
      data: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        accountId: acc1.id,
        customerId: acc1.customerId,
        txType: "REDEEM",
        pointsDelta: `-${redeemPts}`,
        balanceAfter: roundCost(nextBalAfterRedeem, 4),
        referenceType: "PAYMENT",
        referenceId: pay7.id,
        notes: "Redeemed 100 pts (10,000 MMK) on INV-2026-00008",
        idempotencyKey: `demo-redeem-${pay7.id}`,
        createdById: ctx.cashierId,
        createdAt: daysAgo(6),
      },
    });
    await tx.loyaltyAccount.update({
      where: { id: acc1.id },
      data: {
        currentBalance: roundCost(nextBalAfterRedeem, 4),
        lifetimeRedeemed: roundCost(nextRedeemed, 4),
      },
    });
  }

  // INV-2026-00009: Unpaid current AR (CUST-DW-005, Industrial Zone)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 9),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 9),
    status: "FINALIZED",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-005",
    actorId: ctx.managerId,
    issuedAt: daysAgo(4),
    dueAt: daysFromNow(12),
    notes: "Industrial zone cable & panel supply (Net 16)",
    lines: [
      { sku: "FSU-CBL-7064-2C", unitCode: "ROLL", qty: "1.0" },
      { sku: "FEC-PNL-1", qty: "2.0" },
      { sku: "JF-MCCB-3P100A", qty: "2.0" },
    ],
  });

  // INV-2026-00010: FIXED discount 5,000 MMK, paid CASH (CUST-DW-008)
  const inv10Gross = 2 * 105000 + 4 * 14000; // RR Wall Fan + Tun Tauk 18W
  const inv10Net = roundMoney(toDecimal(String(inv10Gross)).minus("5000"), 2);
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 10),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 10),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "CUST-DW-008",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(2),
    dueAt: null,
    notes: "Hotel maintenance wall fans & ceiling panels",
    lines: [
      { sku: "RR-WFAN", qty: "2.0" },
      { sku: "TTK-SP-RD-18W", qty: "4.0" },
    ],
    discount: {
      type: "FIXED",
      value: "5000.00",
      reason: "Repeat hospitality customer discount",
      needsOverride: false,
    },
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 9),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 9),
        method: "CASH",
        amount: inv10Net,
        paidAt: daysAgo(2),
      },
    ],
  });

  // INV-2026-00011: Today's sale paid BANK_TRANSFER (CUST-DW-007)
  const inv11Total = roundMoney(String(2 * 30000 + 1 * 78000), 2);
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 11),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 11),
    status: "FINALIZED",
    channel: "POS",
    customerCode: "CUST-DW-007",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(0),
    dueAt: null,
    notes: "Voltage guards & rice cooker counter sale",
    lines: [
      { sku: "SFG-FRG-DGT", qty: "2.0" },
      { sku: "FSU-RC-1P8L", qty: "1.0" },
    ],
    payments: [
      {
        paymentNumber: formatDocNumber("PAY-", ctx.yearKey, 10),
        receiptNumber: formatDocNumber("RCP-", ctx.yearKey, 10),
        method: "BANK_TRANSFER",
        amount: inv11Total,
        paidAt: daysAgo(0),
        referenceNo: "WAVEPAY-55102",
      },
    ],
  });

  // INV-2026-00012: VOIDED sale (no stock deduction)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 12),
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 12),
    status: "VOIDED",
    channel: "POS",
    customerCode: "WALK-IN",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(3),
    dueAt: null,
    notes: "Duplicate cashier ring-up",
    lines: [{ sku: "JF-UFO-24W", qty: "2.0" }],
    voidReason: "Duplicate cashier ring-up cancelled before payment",
    deductStock: false,
  });

  // INV-2026-00013: MIGRATED historical ledger invoice (no saleId, no stock deduction)
  await createInvoiceFlow({
    invoiceNumber: formatDocNumber("INV-", ctx.yearKey, 13),
    originalInvoiceNumber: "OLD-BOOK-2025-088",
    sourceType: "HISTORICAL_MANUAL",
    status: "MIGRATED",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-003",
    actorId: ctx.ownerId,
    issuedAt: daysAgo(45),
    dueAt: daysAgo(31),
    notes: "Migrated opening AR balance from paper ledger",
    lines: [{ sku: "GM-CBL-7044-2C", unitCode: "ROLL", qty: "1.0" }],
    deductStock: false,
  });

  // SAL-2026-00013 + DRAFT invoice (for testing checkout/finalize flow)
  await createInvoiceFlow({
    saleNumber: formatDocNumber("SAL-", ctx.yearKey, 13),
    invoiceNumber: null,
    status: "DRAFT",
    channel: "BACKOFFICE",
    customerCode: "CUST-DW-002",
    actorId: ctx.cashierId,
    issuedAt: daysAgo(0),
    dueAt: daysFromNow(14),
    notes: "Draft quotation awaiting customer confirmation",
    lines: [
      { sku: "JF-SOL-SL-100W", qty: "2.0" },
      { sku: "AA-EPIPE-25MM", qty: "10.0" },
    ],
    deductStock: false,
  });
}

async function seedExpensesAuditAndSequences(tx: TxClient, ctx: DemoContext): Promise<void> {
  const expenseCategoryNames = [
    { name: "ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ", nameSecondary: "Shop Rent & Utilities" },
    { name: "ဝန်ထမ်းလစာနှင့် စရိတ်", nameSecondary: "Staff Salaries & Allowances" },
    { name: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ", nameSecondary: "Delivery & Transport" },
    { name: "ဆိုင်ပြုပြင်ထိန်းသိမ်းစရိတ်", nameSecondary: "Shop Maintenance & Supplies" },
  ] as const;

  const expCatIds = new Map<string, string>();
  for (const cat of expenseCategoryNames) {
    const row = await tx.expenseCategory.upsert({
      where: { tenantId_name: { tenantId: ctx.tenantId, name: cat.name } },
      update: { nameSecondary: cat.nameSecondary, isActive: true },
      create: {
        id: uuidv7(),
        tenantId: ctx.tenantId,
        name: cat.name,
        nameSecondary: cat.nameSecondary,
        isActive: true,
      },
    });
    expCatIds.set(cat.name, row.id);
  }

  const expenseSpecs: ReadonlyArray<{
    readonly num: number;
    readonly categoryName: string;
    readonly amount: string;
    readonly incurredAt: Date;
    readonly description: string;
    readonly status: "POSTED" | "VOIDED";
    readonly branchId: string;
    readonly voidReason?: string;
  }> = [
    {
      num: 1,
      categoryName: "ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ",
      amount: "850000.00",
      incurredAt: daysAgo(20),
      description: "Main Showroom monthly shop rent / ပင်မဆိုင်ခန်း လစဉ်ငှားရမ်းခ",
      status: "POSTED",
      branchId: ctx.mainBranchId,
    },
    {
      num: 2,
      categoryName: "ဝန်ထမ်းလစာနှင့် စရိတ်",
      amount: "1450000.00",
      incurredAt: daysAgo(15),
      description: "Monthly staff salaries & meal allowance / ဝန်ထမ်းလစာနှင့် ထမင်းစရိတ်",
      status: "POSTED",
      branchId: ctx.mainBranchId,
    },
    {
      num: 3,
      categoryName: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ",
      amount: "95000.00",
      incurredAt: daysAgo(7),
      description: "Light-truck delivery diesel & loading labor / ကားဆီနှင့် အတင်အချစရိတ်",
      status: "POSTED",
      branchId: ctx.mainBranchId,
    },
    {
      num: 4,
      categoryName: "ဆိုင်ပြုပြင်ထိန်းသိမ်းစရိတ်",
      amount: "68000.00",
      incurredAt: daysAgo(4),
      description: "Showroom LED test board & shelf brackets / မီးစမ်းဘုတ်နှင့် စင်ပြင်ဆင်စရိတ်",
      status: "POSTED",
      branchId: ctx.mainBranchId,
    },
    {
      num: 5,
      categoryName: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ",
      amount: "45000.00",
      incurredAt: daysAgo(2),
      description: "Duplicate delivery voucher entry / ပို့ဆောင်ခ စာရင်းထပ်နေသော ဘောင်ချာ",
      status: "VOIDED",
      branchId: ctx.mainBranchId,
      voidReason: "Duplicate expense entry voided by manager",
    },
  ];

  for (const exp of expenseSpecs) {
    const expenseNumber = formatDocNumber("EXP-", ctx.yearKey, exp.num);
    const existing = await tx.expense.findUnique({
      where: { tenantId_expenseNumber: { tenantId: ctx.tenantId, expenseNumber } },
    });
    if (!existing) {
      await tx.expense.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          branchId: exp.branchId,
          categoryId: expCatIds.get(exp.categoryName)!,
          expenseNumber,
          status: exp.status,
          amount: exp.amount,
          incurredAt: exp.incurredAt,
          description: exp.description,
          ...(exp.status === "VOIDED"
            ? {
                voidedAt: daysAgo(1),
                voidedById: ctx.managerId,
                voidReason: exp.voidReason ?? "Voided duplicate",
              }
            : {}),
          createdById: ctx.managerId,
          createdAt: exp.incurredAt,
        },
      });
    }
  }

  const auditEntries = [
    {
      req: "seed-dev-demo-01",
      action: "PRODUCT_CATALOG_SYNCED",
      entityType: "PRODUCT",
      actorId: ctx.ownerId,
      at: daysAgo(28),
    },
    {
      req: "seed-dev-demo-02",
      action: "OPENING_STOCK_POSTED",
      entityType: "STOCK_ADJUSTMENT",
      actorId: ctx.ownerId,
      at: daysAgo(28),
    },
    {
      req: "seed-dev-demo-03",
      action: "PURCHASE_RECEIVED",
      entityType: "PURCHASE",
      actorId: ctx.managerId,
      at: daysAgo(22),
    },
    {
      req: "seed-dev-demo-04",
      action: "INVOICE_FINALIZED",
      entityType: "INVOICE",
      actorId: ctx.cashierId,
      at: daysAgo(20),
    },
    {
      req: "seed-dev-demo-05",
      action: "DISCOUNT_OVERRIDE_APPROVED",
      entityType: "INVOICE",
      actorId: ctx.managerId,
      at: daysAgo(14),
    },
    {
      req: "seed-dev-demo-06",
      action: "PURCHASE_RETURN_CREATED",
      entityType: "PURCHASE_RETURN",
      actorId: ctx.managerId,
      at: daysAgo(11),
    },
    {
      req: "seed-dev-demo-08",
      action: "SALES_RETURN_CREATED",
      entityType: "SALES_RETURN",
      actorId: ctx.managerId,
      at: daysAgo(9),
    },
    {
      req: "seed-dev-demo-09",
      action: "LOYALTY_POINTS_REDEEMED",
      entityType: "LOYALTY",
      actorId: ctx.cashierId,
      at: daysAgo(6),
    },
    {
      req: "seed-dev-demo-10",
      action: "STOCK_ADJUSTMENT_POSTED",
      entityType: "STOCK_ADJUSTMENT",
      actorId: ctx.managerId,
      at: daysAgo(3),
    },
    {
      req: "seed-dev-demo-11",
      action: "INVOICE_VOIDED",
      entityType: "INVOICE",
      actorId: ctx.managerId,
      at: daysAgo(3),
    },
    {
      req: "seed-dev-demo-12",
      action: "EXPENSE_POSTED",
      entityType: "EXPENSE",
      actorId: ctx.managerId,
      at: daysAgo(4),
    },
  ] as const;

  const existingLogs = await tx.auditLog.findMany({
    where: {
      tenantId: ctx.tenantId,
      requestId: { in: auditEntries.map((a) => a.req) },
    },
    select: { requestId: true },
  });
  const existingReqSet = new Set(existingLogs.map((l) => l.requestId));

  for (const a of auditEntries) {
    if (!existingReqSet.has(a.req)) {
      await tx.auditLog.create({
        data: {
          id: uuidv7(),
          tenantId: ctx.tenantId,
          actorId: a.actorId,
          actorType: "STAFF",
          action: a.action,
          entityType: a.entityType,
          entityId: ctx.tenantId,
          newValues: { source: "seed-duwunstar-dev-demo" },
          requestId: a.req,
          createdAt: a.at,
        },
      });
    }
  }

  const sequenceTargets: ReadonlyArray<{
    readonly entityType:
      | "INVOICE"
      | "SALE"
      | "PAYMENT"
      | "RECEIPT"
      | "PURCHASE"
      | "GOODS_RECEIPT"
      | "SUPPLIER_INVOICE"
      | "PURCHASE_RETURN"
      | "RETURN"
      | "ADJUSTMENT"
      | "EXPENSE";
    readonly nextValue: bigint;
  }> = [
    { entityType: "INVOICE", nextValue: 14n },
    { entityType: "SALE", nextValue: 14n },
    { entityType: "PAYMENT", nextValue: 11n },
    { entityType: "RECEIPT", nextValue: 11n },
    { entityType: "PURCHASE", nextValue: 5n },
    { entityType: "GOODS_RECEIPT", nextValue: 4n },
    { entityType: "SUPPLIER_INVOICE", nextValue: 4n },
    { entityType: "PURCHASE_RETURN", nextValue: 2n },
    { entityType: "RETURN", nextValue: 3n },
    { entityType: "ADJUSTMENT", nextValue: 469n },
    { entityType: "EXPENSE", nextValue: 6n },
  ];

  for (const seq of sequenceTargets) {
    const row = await tx.numberSequence.findFirst({
      where: {
        tenantId: ctx.tenantId,
        branchId: null,
        entityType: seq.entityType,
        currentPeriodKey: ctx.yearKey,
      },
    });
    if (row && row.nextValue < seq.nextValue) {
      await tx.numberSequence.update({
        where: { id: row.id },
        data: { nextValue: seq.nextValue },
      });
    }
  }
}

async function main(): Promise<void> {
  loadEnvironment();
  const platformUrl = requireEnv("PLATFORM_DIRECT_DATABASE_URL");
  const appBusinessUrl = requireEnv("BUSINESS_DB_URL_DUWUNSTAR");
  const customerPasscode = process.env.SEED_CUSTOMER_PASSCODE?.trim() || "246810";

  const { tenantId, ownerId, managerId, cashierId } =
    await resolveTargetTenantAndStaff(platformUrl);
  const passcodeHash = await hash(customerPasscode, { algorithm: 2 });

  const pool = new Pool({ connectionString: appBusinessUrl });
  const businessPrisma = new BusinessPrismaClient({ adapter: new PrismaPg(pool) });

  try {
    await businessPrisma.$transaction(
      async (tx) => {
        await assertConnectedDatabaseName(tx);
        await tx.$executeRaw`
          SELECT set_config('app.current_tenant_id', ${tenantId}, true),
                 set_config('app.actor_type', 'SYSTEM', true)
        `;

        const branches = await tx.branch.findMany({
          where: { tenantId },
          select: { id: true, code: true },
        });
        const mainBranch = branches.find((b) => b.code === "MAIN");
        if (!mainBranch) {
          throw new Error("Expected MAIN branch for DUWUNSTAR tenant.");
        }

        await tx.cashDrawer.upsert({
          where: {
            tenantId_branchId_code: {
              tenantId,
              branchId: mainBranch.id,
              code: "MAIN-DRAWER",
            },
          },
          update: {
            name: "Main Counter Cash Drawer",
            isActive: true,
          },
          create: {
            id: uuidv7(),
            tenantId,
            branchId: mainBranch.id,
            code: "MAIN-DRAWER",
            name: "Main Counter Cash Drawer",
            isActive: true,
          },
        });

        for (const unitTpl of DUWUN_STAR_EXTRA_UNITS) {
          await tx.unit.upsert({
            where: { tenantId_code: { tenantId, code: unitTpl.code } },
            update: {
              name: unitTpl.name,
              nameSecondary: unitTpl.nameSecondary,
              allowsDecimal: unitTpl.allowsDecimal,
            },
            create: {
              id: uuidv7(),
              tenantId,
              code: unitTpl.code,
              name: unitTpl.name,
              nameSecondary: unitTpl.nameSecondary,
              allowsDecimal: unitTpl.allowsDecimal,
            },
          });
        }

        const units = await tx.unit.findMany({
          where: { tenantId },
          select: { id: true, code: true },
        });
        const unitIds = new Map(units.map((u) => [u.code, u.id]));

        const dbProducts = await tx.product.findMany({
          where: { tenantId },
          include: {
            category: { select: { name: true } },
            baseUnit: { select: { code: true } },
          },
        });
        if (dbProducts.length !== 466) {
          throw new Error(`Expected 466 products for DUWUNSTAR, found ${dbProducts.length}.`);
        }

        const catalogBySku = new Map<string, DuwunStarCatalogProduct>(
          DUWUN_STAR_CATALOG_PRODUCTS.map((item) => [item.sku, item]),
        );
        const conversionsBySku = new Map<string, ReadonlyMap<string, ConversionEntry>>();
        for (const item of DUWUN_STAR_CATALOG_PRODUCTS) {
          const entries = new Map<string, ConversionEntry>();
          for (const conv of buildDuwunStarProductConversions(item)) {
            entries.set(conv.unitCode, {
              factorToBase: conv.factorToBase,
              defaultUnitPrice: conv.defaultUnitPrice,
            });
          }
          conversionsBySku.set(item.sku, entries);
        }

        const productsBySku = new Map<string, ProductRow>();
        const productCostsBySku = new Map<string, string>();
        for (const p of dbProducts) {
          const priceStr = p.defaultSellingPrice.toFixed(2);
          if (toDecimal(priceStr).lte("0")) {
            throw new Error(
              `Product ${p.sku} has non-positive selling price ${priceStr}. Run catalog import first.`,
            );
          }
          productsBySku.set(p.sku, {
            id: p.id,
            sku: p.sku,
            name: p.name,
            nameSecondary: p.nameSecondary,
            baseUnitId: p.baseUnitId,
            defaultSellingPrice: priceStr,
            categoryName: p.category?.name ?? null,
            baseUnitCode: p.baseUnit.code,
          });
          productCostsBySku.set(p.sku, computeWholesaleUnitCost(priceStr, catalogBySku.get(p.sku)));
        }

        const ctx: DemoContext = {
          tenantId,
          mainBranchId: mainBranch.id,
          ownerId,
          managerId,
          cashierId,
          yearKey: new Date().getUTCFullYear().toString(),
          unitIds,
          productsBySku,
          catalogBySku,
          conversionsBySku,
          productCostsBySku,
          balances: new Map<string, string>(),
        };

        await enrichProductsAndConversions(tx, ctx);
        await seedOpeningStockTransfersAndAdjustments(tx, ctx);
        const supplierIds = await seedSuppliersAndLinks(tx, ctx);
        await seedPurchasesAndReturns(tx, ctx, supplierIds);
        const customerIds = await seedCustomersAndPortalUsers(tx, ctx, passcodeHash);
        await seedSalesInvoicesReturnsAndLoyalty(tx, ctx, customerIds);
        await seedExpensesAuditAndSequences(tx, ctx);

        process.stdout.write(
          `Seeded realistic dev demo data for DUWUNSTAR (${tenantId}) in ${TARGET_DB_NAME}: products=${productsBySku.size}, suppliers=${supplierIds.size}, customers=${customerIds.size}\n`,
        );
      },
      { timeout: 120000, maxWait: 10000 },
    );
  } finally {
    await businessPrisma.$disconnect();
    await pool.end();
  }
}

void main().catch((error: unknown) => {
  console.error("Failed to seed Duwun Star dev demo data:", error);
  process.exit(1);
});
