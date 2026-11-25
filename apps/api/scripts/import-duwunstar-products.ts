import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { PrismaPg } from "@prisma/adapter-pg";
import {
  normalizeBilingualText,
  normalizeOptionalBilingualText,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { PrismaClient as PlatformPrismaClient } from "../src/generated/prisma-platform/client.js";
import { PrismaClient as BusinessPrismaClient } from "../src/generated/prisma-business/client.js";
import {
  DUWUN_STAR_CATALOG_BRANDS,
  DUWUN_STAR_CATALOG_CATEGORIES,
  DUWUN_STAR_CATALOG_PRODUCTS,
  DUWUN_STAR_DEMO_SKUS,
  DUWUN_STAR_EXTRA_UNITS,
  buildDuwunStarProductConversions,
  type DuwunStarUnitCode,
} from "./data/duwunstar-products-catalog.js";

const EXPECTED_PRODUCT_COUNT = 466;
const TARGET_DB_NAME = "duwunstardev";
const TARGET_DOMAIN_CODE = "DUWUNSTAR";
const TARGET_SLUG = "duwun-star";

const ALLOWED_UNIT_CODES: ReadonlySet<DuwunStarUnitCode> = new Set([
  "PCS",
  "UNIT",
  "LEN",
  "ROLL",
  "PKT",
  "BOX",
  "BDL",
  "MTR",
  "SET",
  "CTN",
  "DOZ",
]);

const IMMUTABLE_TRIGGER_TABLES = [
  "payment_allocations",
  "receipts",
  "payments",
  "loyalty_transactions",
  "invoice_discounts",
  "invoice_items",
  "invoices",
  "sales_return_items",
  "sales_returns",
  "purchase_payments",
  "supplier_invoices",
  "purchase_return_items",
  "purchase_returns",
  "goods_receipt_items",
  "goods_receipts",
  "inventory_movements",
  "stock_adjustments",
  "expenses",
] as const;

const SEQUENCE_ENTITIES_TO_RESET = [
  "SALE",
  "INVOICE",
  "PAYMENT",
  "RECEIPT",
  "PURCHASE",
  "GOODS_RECEIPT",
  "SUPPLIER_INVOICE",
  "ADJUSTMENT",
  "RETURN",
  "PURCHASE_RETURN",
  "EXPENSE",
] as const;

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

function validateCatalogInMemory(): void {
  if (DUWUN_STAR_CATALOG_PRODUCTS.length !== EXPECTED_PRODUCT_COUNT) {
    throw new Error(
      `Expected ${EXPECTED_PRODUCT_COUNT} catalog products, found ${DUWUN_STAR_CATALOG_PRODUCTS.length}.`,
    );
  }

  const validCategories = new Set<string>(DUWUN_STAR_CATALOG_CATEGORIES.map((c) => c.name));
  const validBrands = new Set<string>(DUWUN_STAR_CATALOG_BRANDS.map((b) => b.name));
  const seenSkus = new Set<string>();
  const pricePattern = /^\d+\.\d{2}$/;

  for (const item of DUWUN_STAR_CATALOG_PRODUCTS) {
    const sku = item.sku.trim();
    if (sku.length < 1 || sku.length > 64) {
      throw new Error(`Invalid SKU length for "${item.sku}".`);
    }
    if (seenSkus.has(sku)) {
      throw new Error(`Duplicate SKU in catalog: "${sku}".`);
    }
    seenSkus.add(sku);

    const normalizedName = normalizeBilingualText(item.name);
    if (normalizedName.length < 2 || normalizedName.length > 200) {
      throw new Error(`Invalid primary name length for SKU "${sku}".`);
    }

    const normalizedSecondary = normalizeOptionalBilingualText(item.nameSecondary);
    if (normalizedSecondary && normalizedSecondary.length > 200) {
      throw new Error(`Secondary name exceeds 200 chars for SKU "${sku}".`);
    }

    if (!pricePattern.test(item.defaultSellingPrice) || Number(item.defaultSellingPrice) <= 0) {
      throw new Error(
        `Invalid defaultSellingPrice "${item.defaultSellingPrice}" for SKU "${sku}" (must be > 0).`,
      );
    }

    if (!validCategories.has(item.categoryName)) {
      throw new Error(`Unknown category "${item.categoryName}" for SKU "${sku}".`);
    }

    if (item.brandName !== null && !validBrands.has(item.brandName)) {
      throw new Error(`Unknown brand "${item.brandName}" for SKU "${sku}".`);
    }

    if (!ALLOWED_UNIT_CODES.has(item.baseUnitCode)) {
      throw new Error(`Invalid unit code "${item.baseUnitCode}" for SKU "${sku}".`);
    }

    const conversions = buildDuwunStarProductConversions(item);
    if (conversions.length < 2) {
      throw new Error(
        `Expected >= 2 unit conversions for SKU "${sku}", found ${conversions.length}.`,
      );
    }

    const seenConvUnits = new Set<DuwunStarUnitCode>();
    const factorPattern = /^\d+\.\d$/;
    let defaultSaleCount = 0;
    let defaultPurchaseCount = 0;

    for (const conv of conversions) {
      if (!ALLOWED_UNIT_CODES.has(conv.unitCode)) {
        throw new Error(`Invalid conversion unit code "${conv.unitCode}" for SKU "${sku}".`);
      }
      if (conv.unitCode === item.baseUnitCode) {
        throw new Error(`Conversion unit "${conv.unitCode}" equals baseUnitCode for SKU "${sku}".`);
      }
      if (seenConvUnits.has(conv.unitCode)) {
        throw new Error(`Duplicate conversion unit "${conv.unitCode}" for SKU "${sku}".`);
      }
      seenConvUnits.add(conv.unitCode);

      if (!factorPattern.test(conv.factorToBase) || toDecimal(conv.factorToBase).lte(0)) {
        throw new Error(`Invalid factorToBase "${conv.factorToBase}" for SKU "${sku}".`);
      }
      if (!pricePattern.test(conv.defaultUnitPrice) || toDecimal(conv.defaultUnitPrice).lte(0)) {
        throw new Error(`Invalid defaultUnitPrice "${conv.defaultUnitPrice}" for SKU "${sku}".`);
      }
      if (toDecimal(conv.defaultUnitPrice).equals(toDecimal(item.defaultSellingPrice))) {
        throw new Error(
          `Conversion price "${conv.defaultUnitPrice}" matches base selling price for SKU "${sku}".`,
        );
      }
      if (conv.isDefaultSaleUnit) {
        defaultSaleCount += 1;
      }
      if (conv.isDefaultPurchaseUnit) {
        defaultPurchaseCount += 1;
      }
    }

    if (defaultSaleCount > 1 || defaultPurchaseCount > 1) {
      throw new Error(`Multiple default sale/purchase units configured for SKU "${sku}".`);
    }
  }
}

async function resolveTargetTenant(platformUrl: string): Promise<{
  readonly tenantId: string;
  readonly databaseName: string;
}> {
  const platformPool = new Pool({ connectionString: platformUrl });
  const platformPrisma = new PlatformPrismaClient({
    adapter: new PrismaPg(platformPool),
  });

  try {
    const tenant = await platformPrisma.tenant.findFirst({
      where: {
        domainCode: TARGET_DOMAIN_CODE,
        slug: TARGET_SLUG,
      },
      include: {
        database: true,
      },
    });

    if (!tenant) {
      throw new Error(
        `Target tenant (${TARGET_DOMAIN_CODE} / ${TARGET_SLUG}) was not found in Platform DB.`,
      );
    }

    const dbName = tenant.database?.databaseName;
    if (dbName !== TARGET_DB_NAME) {
      throw new Error(
        `Refusing to run: tenant databaseName is "${dbName ?? "null"}", expected "${TARGET_DB_NAME}".`,
      );
    }

    return {
      tenantId: tenant.id,
      databaseName: dbName,
    };
  } finally {
    await platformPrisma.$disconnect();
    await platformPool.end();
  }
}

async function assertConnectedDatabaseName(
  queryRunner: Pick<BusinessPrismaClient, "$queryRaw">,
): Promise<void> {
  const rows = await queryRunner.$queryRaw<Array<{ readonly db: string }>>`
    SELECT current_database() AS db
  `;
  const db = rows[0]?.db;
  if (db !== TARGET_DB_NAME) {
    throw new Error(
      `Connected to "${db ?? "unknown"}", refusing to mutate non-${TARGET_DB_NAME} DB.`,
    );
  }
}

async function purgeTenantTransactionalDataIfNeeded(
  directBusinessUrl: string,
  tenantId: string,
  options: { readonly resetAllDevData: boolean; readonly purgeDemoProducts: boolean },
): Promise<{ readonly purged: boolean; readonly deletedProducts: number }> {
  const pool = new Pool({ connectionString: directBusinessUrl });
  const prisma = new BusinessPrismaClient({
    adapter: new PrismaPg(pool),
  });

  try {
    return await prisma.$transaction(
      async (tx) => {
        await assertConnectedDatabaseName(tx as unknown as BusinessPrismaClient);
        await tx.$executeRaw`
          SELECT set_config('app.current_tenant_id', ${tenantId}, true),
                 set_config('app.actor_type', 'SYSTEM', true)
        `;

        const existingDemoProducts = await tx.product.findMany({
          where: {
            tenantId,
            sku: { in: [...DUWUN_STAR_DEMO_SKUS] },
          },
          select: { id: true, sku: true },
        });

        if (!options.resetAllDevData && existingDemoProducts.length === 0) {
          process.stdout.write("No demo products found; skipping purge.\n");
          return { purged: false, deletedProducts: 0 };
        }

        for (const table of IMMUTABLE_TRIGGER_TABLES) {
          await tx.$executeRawUnsafe(`ALTER TABLE business.${table} DISABLE TRIGGER USER`);
        }

        await tx.$executeRaw`DELETE FROM business.payment_allocations WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.receipts WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.payments WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.loyalty_point_lots WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.loyalty_transactions WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.customer_credits WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.discount_override_approvals WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.sales_return_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.sales_returns WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.invoice_discounts WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.invoice_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.invoices WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.sale_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.sales WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.purchase_payments WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.purchase_return_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.purchase_returns WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.supplier_invoices WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.goods_receipt_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.goods_receipts WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.purchase_items WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.purchases WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.inventory_movements WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.stock_adjustments WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.inventory WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.product_unit_conversions WHERE tenant_id = ${tenantId}::uuid`;
        await tx.$executeRaw`DELETE FROM business.supplier_products WHERE tenant_id = ${tenantId}::uuid`;
        if (options.resetAllDevData) {
          await tx.$executeRaw`DELETE FROM business.expenses WHERE tenant_id = ${tenantId}::uuid`;
          await tx.$executeRaw`DELETE FROM business.audit_logs WHERE tenant_id = ${tenantId}::uuid`;
          await tx.$executeRaw`
            DELETE FROM business.number_sequences
            WHERE tenant_id = ${tenantId}::uuid
              AND branch_id IN (
                SELECT id FROM business.branches
                WHERE tenant_id = ${tenantId}::uuid AND code = 'WH1' AND is_default = false
              )
          `;
          await tx.$executeRaw`
            DELETE FROM business.membership_role_assignments
            WHERE tenant_id = ${tenantId}::uuid
              AND branch_id IN (
                SELECT id FROM business.branches
                WHERE tenant_id = ${tenantId}::uuid AND code = 'WH1' AND is_default = false
              )
          `;
          await tx.$executeRaw`
            DELETE FROM business.branches
            WHERE tenant_id = ${tenantId}::uuid AND code = 'WH1' AND is_default = false
          `;
        }

        const deletedProducts =
          options.purgeDemoProducts || existingDemoProducts.length > 0
            ? await tx.product.deleteMany({
                where: {
                  tenantId,
                  sku: { in: [...DUWUN_STAR_DEMO_SKUS] },
                },
              })
            : { count: 0 };

        await tx.loyaltyAccount.updateMany({
          where: { tenantId },
          data: {
            currentBalance: "0.0000",
            lifetimeEarned: "0.0000",
            lifetimeRedeemed: "0.0000",
          },
        });

        await tx.$executeRaw`
          UPDATE business.number_sequences
          SET next_value = 1,
              updated_at = now()
          WHERE tenant_id = ${tenantId}::uuid
            AND entity_type::text = ANY(${[...SEQUENCE_ENTITIES_TO_RESET]}::text[])
        `;

        for (const table of IMMUTABLE_TRIGGER_TABLES) {
          await tx.$executeRawUnsafe(`ALTER TABLE business.${table} ENABLE TRIGGER USER`);
        }

        return { purged: true, deletedProducts: deletedProducts.count };
      },
      { timeout: 60000, maxWait: 10000 },
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

async function upsertCatalogWithAppRole(
  appBusinessUrl: string,
  tenantId: string,
): Promise<{
  readonly unitsCount: number;
  readonly categoriesCount: number;
  readonly brandsCount: number;
  readonly createdProducts: number;
  readonly updatedProducts: number;
  readonly conversionsCount: number;
}> {
  const pool = new Pool({ connectionString: appBusinessUrl });
  const prisma = new BusinessPrismaClient({
    adapter: new PrismaPg(pool),
  });

  try {
    return await prisma.$transaction(
      async (tx) => {
        await assertConnectedDatabaseName(tx as unknown as BusinessPrismaClient);
        await tx.$executeRaw`
          SELECT set_config('app.current_tenant_id', ${tenantId}, true),
                 set_config('app.actor_type', 'SYSTEM', true)
        `;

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

        const allUnits = await tx.unit.findMany({
          where: { tenantId },
          select: { id: true, code: true },
        });
        const unitIds = new Map<string, string>(allUnits.map((u) => [u.code, u.id]));

        for (const code of ALLOWED_UNIT_CODES) {
          if (!unitIds.has(code)) {
            throw new Error(`Required unit code "${code}" missing for tenant ${tenantId}.`);
          }
        }

        const categoryIds = new Map<string, string>();
        for (const cat of DUWUN_STAR_CATALOG_CATEGORIES) {
          const existingCat = await tx.category.findFirst({
            where: { tenantId, parentId: null, name: cat.name },
          });
          const catRow = existingCat
            ? await tx.category.update({
                where: { id: existingCat.id },
                data: {
                  nameSecondary: cat.nameSecondary,
                  isActive: true,
                  archivedAt: null,
                },
              })
            : await tx.category.create({
                data: {
                  id: uuidv7(),
                  tenantId,
                  parentId: null,
                  name: cat.name,
                  nameSecondary: cat.nameSecondary,
                  isActive: true,
                },
              });
          categoryIds.set(cat.name, catRow.id);
        }

        const brandIds = new Map<string, string>();
        for (const brand of DUWUN_STAR_CATALOG_BRANDS) {
          const brandRow = await tx.brand.upsert({
            where: { tenantId_name: { tenantId, name: brand.name } },
            update: {
              nameSecondary: brand.nameSecondary,
              isActive: true,
              archivedAt: null,
            },
            create: {
              id: uuidv7(),
              tenantId,
              name: brand.name,
              nameSecondary: brand.nameSecondary,
              isActive: true,
            },
          });
          brandIds.set(brand.name, brandRow.id);
        }

        const existingProducts = await tx.product.findMany({
          where: { tenantId },
          select: { sku: true },
        });
        const existingSkus = new Set(existingProducts.map((p) => p.sku));

        let createdProducts = 0;
        let updatedProducts = 0;
        let conversionsCount = 0;

        for (const item of DUWUN_STAR_CATALOG_PRODUCTS) {
          const baseUnitId = unitIds.get(item.baseUnitCode);
          if (!baseUnitId) {
            throw new Error(`Unit "${item.baseUnitCode}" not found for SKU "${item.sku}".`);
          }

          const categoryId = categoryIds.get(item.categoryName) ?? null;
          const brandId = item.brandName ? (brandIds.get(item.brandName) ?? null) : null;
          const name = normalizeBilingualText(item.name);
          const nameSecondary = normalizeOptionalBilingualText(item.nameSecondary) ?? null;

          if (existingSkus.has(item.sku)) {
            updatedProducts += 1;
          } else {
            createdProducts += 1;
          }

          const upsertedProduct = await tx.product.upsert({
            where: { tenantId_sku: { tenantId, sku: item.sku } },
            update: {
              name,
              nameSecondary,
              categoryId,
              brandId,
              baseUnitId,
              defaultSellingPrice: item.defaultSellingPrice,
              taxRate: "0.00",
              isTaxExempt: false,
              isActive: true,
              archivedAt: null,
            },
            create: {
              id: uuidv7(),
              tenantId,
              sku: item.sku,
              name,
              nameSecondary,
              categoryId,
              brandId,
              baseUnitId,
              defaultSellingPrice: item.defaultSellingPrice,
              averageCost: "0.0000",
              taxRate: "0.00",
              isTaxExempt: false,
              reorderLevel: "0.0",
              isActive: true,
            },
            select: { id: true },
          });

          const conversions = buildDuwunStarProductConversions(item);
          const targetConvUnitIds: string[] = [];
          for (const conv of conversions) {
            const convUnitId = unitIds.get(conv.unitCode);
            if (!convUnitId) {
              throw new Error(`Missing conversion unit "${conv.unitCode}" for SKU "${item.sku}".`);
            }
            targetConvUnitIds.push(convUnitId);
            await tx.productUnitConversion.upsert({
              where: {
                tenantId_productId_unitId: {
                  tenantId,
                  productId: upsertedProduct.id,
                  unitId: convUnitId,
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
                tenantId,
                productId: upsertedProduct.id,
                unitId: convUnitId,
                factorToBase: roundQuantity(conv.factorToBase, 1),
                defaultUnitPrice: conv.defaultUnitPrice,
                isDefaultSaleUnit: conv.isDefaultSaleUnit,
                isDefaultPurchaseUnit: conv.isDefaultPurchaseUnit,
              },
            });
            conversionsCount += 1;
          }

          await tx.productUnitConversion.deleteMany({
            where: {
              tenantId,
              productId: upsertedProduct.id,
              unitId: { notIn: targetConvUnitIds },
            },
          });
        }

        return {
          unitsCount: unitIds.size,
          categoriesCount: categoryIds.size,
          brandsCount: brandIds.size,
          createdProducts,
          updatedProducts,
          conversionsCount,
        };
      },
      { timeout: 120000, maxWait: 10000 },
    );
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

async function main(): Promise<void> {
  loadEnvironment();
  validateCatalogInMemory();

  const shouldResetDevData = process.argv.includes("--reset-dev-data");
  const shouldPurgeDemo = process.argv.includes("--purge-demo-products");
  const platformUrl = requireEnv("PLATFORM_DIRECT_DATABASE_URL");
  const directBusinessUrl = requireEnv("BUSINESS_DIRECT_DATABASE_URL");
  const appBusinessUrl = requireEnv("BUSINESS_DB_URL_DUWUNSTAR");

  const target = await resolveTargetTenant(platformUrl);
  process.stdout.write(
    `Resolved tenant ${TARGET_DOMAIN_CODE} (${target.tenantId}) -> DB ${target.databaseName}\n`,
  );

  if (shouldResetDevData || shouldPurgeDemo) {
    const purgeResult = await purgeTenantTransactionalDataIfNeeded(
      directBusinessUrl,
      target.tenantId,
      {
        resetAllDevData: shouldResetDevData,
        purgeDemoProducts: shouldPurgeDemo,
      },
    );
    process.stdout.write(
      `Data cleanup complete: purged=${String(purgeResult.purged)}, resetAllDevData=${String(shouldResetDevData)}, deletedProducts=${purgeResult.deletedProducts}\n`,
    );
  }

  const upsertResult = await upsertCatalogWithAppRole(appBusinessUrl, target.tenantId);
  process.stdout.write(
    `Catalog upsert complete (retail_erp_app RLS): units=${upsertResult.unitsCount}, categories=${upsertResult.categoriesCount}, brands=${upsertResult.brandsCount}, createdProducts=${upsertResult.createdProducts}, updatedProducts=${upsertResult.updatedProducts}, conversions=${upsertResult.conversionsCount}, totalCatalog=${DUWUN_STAR_CATALOG_PRODUCTS.length}\n`,
  );
}

void main().catch((error: unknown) => {
  console.error("Failed to import Duwun Star products:", error);
  process.exit(1);
});
