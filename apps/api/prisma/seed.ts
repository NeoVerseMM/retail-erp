import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import { PrismaClient } from "../src/generated/prisma/client.js";
import {
  CORE_PERMISSION_CATALOG,
  DEFAULT_SEQUENCE_TEMPLATES,
  DEFAULT_UNIT_TEMPLATES,
  SYSTEM_ROLE_TEMPLATES,
} from "../src/common/domain/rbac-catalog.js";
import { encryptTotpSecret } from "../src/common/infrastructure/security/totp-mfa.service.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

async function main(): Promise<void> {
  const isProd = process.env["NODE_ENV"] === "production";
  if (isProd && !process.env["SEED_ADMIN_PASSWORD"]) {
    throw new Error("SEED_ADMIN_PASSWORD must be provided explicitly in production.");
  }
  if (isProd && !process.env["SEED_SUPERADMIN_TOTP_SECRET"]) {
    throw new Error("SEED_SUPERADMIN_TOTP_SECRET must be provided explicitly in production.");
  }
  if (isProd && !process.env["MFA_ENCRYPTION_KEY"]) {
    throw new Error("MFA_ENCRYPTION_KEY must be provided explicitly in production.");
  }

  const directUrl = process.env["DIRECT_DATABASE_URL"];
  if (!directUrl) {
    throw new Error("DIRECT_DATABASE_URL must be set to run database seeding.");
  }

  const pool = new Pool({ connectionString: directUrl });
  const adapter = new PrismaPg(pool);
  const prisma = new PrismaClient({ adapter });

  const defaultDevPassword = process.env["SEED_ADMIN_PASSWORD"] ?? "DevAdmin#2026!";
  const seedCustomerPasscode = isProd
    ? process.env["SEED_CUSTOMER_PASSCODE"]
    : (process.env["SEED_CUSTOMER_PASSCODE"] ?? "246810");
  const superAdminTotpSecret = process.env["SEED_SUPERADMIN_TOTP_SECRET"] ?? "JBSWY3DPEHPK3PXP";
  const mfaKeyMaterial =
    process.env["MFA_ENCRYPTION_KEY"] ??
    process.env["JWT_ACCESS_SECRET"] ??
    "dev-only-mfa-fallback-key-32-chars!!";

  try {
    const passwordHash = await hash(defaultDevPassword, { algorithm: 2 }); // Algorithm.Argon2id
    const passcodeHash = seedCustomerPasscode
      ? await hash(seedCustomerPasscode, { algorithm: 2 }) // Algorithm.Argon2id
      : undefined;
    const mfaSecretEnc = encryptTotpSecret(superAdminTotpSecret, mfaKeyMaterial);

    const starterPlan = await prisma.subscriptionPlan.upsert({
      where: { code: "starter" },
      update: {
        name: "Starter Retail Plan",
        monthlyPrice: "29000.0000",
        maxBranches: 3,
        maxUsers: 15,
        isActive: true,
      },
      create: {
        id: uuidv7(),
        code: "starter",
        name: "Starter Retail Plan",
        monthlyPrice: "29000.0000",
        maxBranches: 3,
        maxUsers: 15,
        isActive: true,
      },
    });

    await prisma.user.upsert({
      where: { email: "superadmin@retail-erp.local" },
      update: {
        fullName: "Platform Super Admin",
        platformRole: "SUPER_ADMIN",
        mfaSecretEnc,
        isActive: true,
      },
      create: {
        id: uuidv7(),
        email: "superadmin@retail-erp.local",
        passwordHash,
        fullName: "Platform Super Admin",
        platformRole: "SUPER_ADMIN",
        mfaSecretEnc,
        isActive: true,
      },
    });

    const ownerUser = await prisma.user.upsert({
      where: { email: "owner@pilot-electronics.local" },
      update: { fullName: "Pilot Shop Owner", isActive: true },
      create: {
        id: uuidv7(),
        email: "owner@pilot-electronics.local",
        passwordHash,
        fullName: "Pilot Shop Owner",
        phone: "09100000001",
        platformRole: "NONE",
        isActive: true,
      },
    });

    const pilotTenant = await prisma.tenant.upsert({
      where: { slug: "pilot-electronics" },
      update: {
        name: "Pilot Electronics & Electrical Shop",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
      },
      create: {
        id: uuidv7(),
        slug: "pilot-electronics",
        name: "Pilot Electronics & Electrical Shop",
        defaultCurrency: "MMK",
        currencyScale: 0,
        timezone: "Asia/Yangon",
        status: "ACTIVE",
      },
    });

    const existingSub = await prisma.subscription.findFirst({
      where: { tenantId: pilotTenant.id, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
    });
    if (!existingSub) {
      await prisma.subscription.create({
        data: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          planId: starterPlan.id,
          status: "ACTIVE",
          startsAt: new Date(),
        },
      });
    }

    const membership = await prisma.tenantMembership.upsert({
      where: {
        tenantId_userId: {
          tenantId: pilotTenant.id,
          userId: ownerUser.id,
        },
      },
      update: { isOwner: true, status: "ACTIVE" },
      create: {
        id: uuidv7(),
        tenantId: pilotTenant.id,
        userId: ownerUser.id,
        isOwner: true,
        status: "ACTIVE",
      },
    });

    await prisma.$transaction(async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${pilotTenant.id}, true), set_config('app.actor_type', 'SYSTEM', true)`;

      const mainBranch = await tx.branch.upsert({
        where: { tenantId_code: { tenantId: pilotTenant.id, code: "MAIN" } },
        update: { name: "Main Electrical Shop", isDefault: true, isActive: true },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          code: "MAIN",
          name: "Main Electrical Shop",
          isDefault: true,
          isActive: true,
        },
      });

      const permissionMap = new Map<string, string>();
      for (const perm of CORE_PERMISSION_CATALOG) {
        const row = await tx.permission.upsert({
          where: { tenantId_code: { tenantId: pilotTenant.id, code: perm.code } },
          update: { module: perm.module, description: perm.description },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            code: perm.code,
            module: perm.module,
            description: perm.description,
          },
        });
        permissionMap.set(perm.code, row.id);
      }

      let ownerRoleId: string | undefined;
      for (const roleTpl of SYSTEM_ROLE_TEMPLATES) {
        const role = await tx.role.upsert({
          where: { tenantId_name: { tenantId: pilotTenant.id, name: roleTpl.name } },
          update: {
            description: roleTpl.description,
            maxDiscountPercent: roleTpl.maxDiscountPercent,
            isSystem: true,
          },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            name: roleTpl.name,
            description: roleTpl.description,
            maxDiscountPercent: roleTpl.maxDiscountPercent,
            isSystem: true,
          },
        });

        if (roleTpl.name === "Owner") {
          ownerRoleId = role.id;
        }

        for (const permCode of roleTpl.permissionCodes) {
          const permId = permissionMap.get(permCode);
          if (!permId) continue;
          await tx.rolePermission.upsert({
            where: {
              tenantId_roleId_permissionId: {
                tenantId: pilotTenant.id,
                roleId: role.id,
                permissionId: permId,
              },
            },
            update: {},
            create: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              roleId: role.id,
              permissionId: permId,
            },
          });
        }
      }

      if (ownerRoleId) {
        const existingAssignment = await tx.membershipRoleAssignment.findFirst({
          where: {
            tenantId: pilotTenant.id,
            membershipId: membership.id,
            roleId: ownerRoleId,
            branchId: null,
          },
        });
        if (!existingAssignment) {
          await tx.membershipRoleAssignment.create({
            data: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              membershipId: membership.id,
              roleId: ownerRoleId,
              branchId: null,
            },
          });
        }
      }

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: pilotTenant.id, key: "finance.currency" } },
        update: { value: { currency: "MMK", scale: 0 } },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          key: "finance.currency",
          value: { currency: "MMK", scale: 0 },
          updatedById: ownerUser.id,
        },
      });

      await tx.setting.upsert({
        where: {
          tenantId_key: { tenantId: pilotTenant.id, key: "inventory.allow_negative_stock" },
        },
        update: { value: { enabled: false } },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          key: "inventory.allow_negative_stock",
          value: { enabled: false },
          updatedById: ownerUser.id,
        },
      });

      await tx.setting.upsert({
        where: {
          tenantId_key: { tenantId: pilotTenant.id, key: "invoices.void_window_hours" },
        },
        update: { value: { hours: 24 } },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          key: "invoices.void_window_hours",
          value: { hours: 24 },
          updatedById: ownerUser.id,
        },
      });

      const yearKey = new Date().getUTCFullYear().toString();
      for (const seq of DEFAULT_SEQUENCE_TEMPLATES) {
        const existingSeq = await tx.numberSequence.findFirst({
          where: {
            tenantId: pilotTenant.id,
            branchId: null,
            entityType: seq.entityType,
            currentPeriodKey: yearKey,
          },
        });
        if (!existingSeq) {
          await tx.numberSequence.create({
            data: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              branchId: null,
              entityType: seq.entityType,
              prefix: `${seq.prefix}${yearKey}-`,
              nextValue: 1n,
              resetPeriod: "YEARLY",
              currentPeriodKey: yearKey,
            },
          });
        }
      }

      await tx.customer.upsert({
        where: { tenantId_code: { tenantId: pilotTenant.id, code: "WALK-IN" } },
        update: { name: "Walk-In Customer", isWalkIn: true, isActive: true },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          code: "WALK-IN",
          name: "Walk-In Customer",
          isWalkIn: true,
          isActive: true,
        },
      });

      if (passcodeHash) {
        const sampleCustomer = await tx.customer.upsert({
          where: { tenantId_code: { tenantId: pilotTenant.id, code: "CUST-0001" } },
          update: { name: "U Kyaw Contractor", phone: "09250000001", isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            code: "CUST-0001",
            name: "U Kyaw Contractor",
            phone: "09250000001",
            isWalkIn: false,
            isActive: true,
          },
        });

        await tx.customerUser.upsert({
          where: { tenantId_phone: { tenantId: pilotTenant.id, phone: "09250000001" } },
          update: { passcodeHash, isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            customerId: sampleCustomer.id,
            phone: "09250000001",
            passcodeHash,
            isActive: true,
          },
        });
      }

      const unitMap = new Map<string, string>();
      for (const unitTpl of DEFAULT_UNIT_TEMPLATES) {
        const unitRow = await tx.unit.upsert({
          where: { tenantId_code: { tenantId: pilotTenant.id, code: unitTpl.code } },
          update: { name: unitTpl.name, allowsDecimal: unitTpl.allowsDecimal },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            code: unitTpl.code,
            name: unitTpl.name,
            allowsDecimal: unitTpl.allowsDecimal,
          },
        });
        unitMap.set(unitTpl.code, unitRow.id);
      }

      if (!isProd) {
        const categoryMap = new Map<string, string>();
        for (const catName of ["Wires & Cables", "LED Lighting", "Connectors & Clips"]) {
          const existingCat = await tx.category.findFirst({
            where: { tenantId: pilotTenant.id, parentId: null, name: catName },
          });
          const catRow =
            existingCat ??
            (await tx.category.create({
              data: {
                id: uuidv7(),
                tenantId: pilotTenant.id,
                parentId: null,
                name: catName,
                isActive: true,
              },
            }));
          categoryMap.set(catName, catRow.id);
        }

        const brandMap = new Map<string, string>();
        for (const brandName of ["Generic Electrical", "Philips Lighting"]) {
          const brandRow = await tx.brand.upsert({
            where: { tenantId_name: { tenantId: pilotTenant.id, name: brandName } },
            update: { isActive: true },
            create: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              name: brandName,
              isActive: true,
            },
          });
          brandMap.set(brandName, brandRow.id);
        }

        const wireProduct = await tx.product.upsert({
          where: { tenantId_sku: { tenantId: pilotTenant.id, sku: "WIRE-2.5MM" } },
          update: { name: "Copper Electrical Wire 2.5mm", isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            sku: "WIRE-2.5MM",
            name: "Copper Electrical Wire 2.5mm",
            categoryId: categoryMap.get("Wires & Cables") ?? null,
            brandId: brandMap.get("Generic Electrical") ?? null,
            baseUnitId: unitMap.get("MTR")!,
            defaultSellingPrice: "650.0000",
            averageCost: "0.0000",
            taxRate: "0.00",
            isTaxExempt: false,
            reorderLevel: "180.0000",
            isActive: true,
          },
        });

        await tx.productUnitConversion.upsert({
          where: {
            tenantId_productId_unitId: {
              tenantId: pilotTenant.id,
              productId: wireProduct.id,
              unitId: unitMap.get("ROLL")!,
            },
          },
          update: { factorToBase: "90.0000", defaultUnitPrice: "55000.0000" },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            productId: wireProduct.id,
            unitId: unitMap.get("ROLL")!,
            factorToBase: "90.0000",
            defaultUnitPrice: "55000.0000",
            isDefaultSaleUnit: false,
            isDefaultPurchaseUnit: true,
          },
        });

        await tx.product.upsert({
          where: { tenantId_sku: { tenantId: pilotTenant.id, sku: "LED-12W" } },
          update: { name: "LED Bulb 12W Daylight", isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            sku: "LED-12W",
            name: "LED Bulb 12W Daylight",
            categoryId: categoryMap.get("LED Lighting") ?? null,
            brandId: brandMap.get("Philips Lighting") ?? null,
            baseUnitId: unitMap.get("PCS")!,
            defaultSellingPrice: "4500.0000",
            averageCost: "0.0000",
            taxRate: "0.00",
            isTaxExempt: false,
            reorderLevel: "20.0000",
            isActive: true,
          },
        });

        const clipProduct = await tx.product.upsert({
          where: { tenantId_sku: { tenantId: pilotTenant.id, sku: "CLIP-6MM" } },
          update: { name: "Nail-In Cable Clip 6mm", isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            sku: "CLIP-6MM",
            name: "Nail-In Cable Clip 6mm",
            categoryId: categoryMap.get("Connectors & Clips") ?? null,
            brandId: brandMap.get("Generic Electrical") ?? null,
            baseUnitId: unitMap.get("PCS")!,
            defaultSellingPrice: "50.0000",
            averageCost: "0.0000",
            taxRate: "0.00",
            isTaxExempt: false,
            reorderLevel: "500.0000",
            isActive: true,
          },
        });

        await tx.productUnitConversion.upsert({
          where: {
            tenantId_productId_unitId: {
              tenantId: pilotTenant.id,
              productId: clipProduct.id,
              unitId: unitMap.get("PKT")!,
            },
          },
          update: { factorToBase: "100.0000", defaultUnitPrice: "4200.0000" },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            productId: clipProduct.id,
            unitId: unitMap.get("PKT")!,
            factorToBase: "100.0000",
            defaultUnitPrice: "4200.0000",
            isDefaultSaleUnit: true,
            isDefaultPurchaseUnit: true,
          },
        });

        await tx.supplier.upsert({
          where: { tenantId_code: { tenantId: pilotTenant.id, code: "SUP-0001" } },
          update: { name: "Yangon Electrical Wholesale", isActive: true },
          create: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            code: "SUP-0001",
            name: "Yangon Electrical Wholesale",
            phone: "09111222333",
            paymentTermsDays: 14,
            isActive: true,
          },
        });

        for (const expenseCatName of [
          "Rent & Utilities",
          "Staff Salaries",
          "Transport & Delivery",
          "Shop Supplies & Maintenance",
        ]) {
          await tx.expenseCategory.upsert({
            where: { tenantId_name: { tenantId: pilotTenant.id, name: expenseCatName } },
            update: { isActive: true },
            create: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              name: expenseCatName,
              isActive: true,
            },
          });
        }
      }

      console.info(
        `Seeded Retail ERP dev baseline: tenant=${pilotTenant.slug}, branch=${mainBranch.code}, owner=${ownerUser.email}`,
      );
    });
  } finally {
    await prisma.$disconnect();
    await pool.end();
  }
}

void main();
