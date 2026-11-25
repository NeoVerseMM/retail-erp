import { config as loadEnv } from "dotenv";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { hash } from "@node-rs/argon2";
import { PrismaPg } from "@prisma/adapter-pg";
import { Pool } from "pg";
import { v7 as uuidv7 } from "uuid";
import {
  PrismaClient as PlatformPrismaClient,
  type WorkspaceMode,
} from "../src/generated/prisma-platform/client.js";
import {
  Prisma as BusinessPrisma,
  PrismaClient as BusinessPrismaClient,
} from "../src/generated/prisma-business/client.js";
import {
  CORE_PERMISSION_CATALOG,
  DEFAULT_SEQUENCE_TEMPLATES,
  DEFAULT_UNIT_TEMPLATES,
  SYSTEM_ROLE_TEMPLATES,
} from "../src/common/domain/rbac-catalog.js";
import { encryptTotpSecret } from "../src/common/infrastructure/security/totp-mfa.service.js";
import {
  DUWUN_STAR_DEFAULT_RECEIPT_FOOTER_NOTE,
  DUWUN_STAR_DEFAULT_SHOP_PROFILE,
} from "../src/modules/settings/domain/shop-profile.js";

const currentDir = dirname(fileURLToPath(import.meta.url));
loadEnv({ path: resolve(currentDir, "../../../.env") });
loadEnv({ path: resolve(currentDir, "../.env") });

type TxClient = BusinessPrisma.TransactionClient;

function extractDatabaseName(connectionUrl: string, fallback: string): string {
  try {
    const parsed = new URL(connectionUrl);
    const dbName = parsed.pathname.replace(/^\/+/, "").trim();
    return dbName.length > 0 ? dbName : fallback;
  } catch {
    return fallback;
  }
}

type SeedProfile = "dev" | "uat" | "prod";

function resolveSeedProfile(): SeedProfile {
  const explicit = (process.env["SEED_PROFILE"] ?? "").trim().toLowerCase();
  if (explicit === "dev" || explicit === "uat" || explicit === "prod") {
    return explicit;
  }
  const nodeEnv = (process.env["NODE_ENV"] ?? "").trim().toLowerCase();
  if (nodeEnv === "production") {
    return "prod";
  }
  if (nodeEnv === "uat") {
    return "uat";
  }
  return "dev";
}

interface DuwunStarStaffRefs {
  readonly adminId: string;
  readonly ownerId: string;
  readonly managerId?: string;
  readonly cashierId?: string;
}

interface DuwunStarMasterRefs {
  readonly tenantId: string;
  readonly mainBranchId: string;
  readonly unitIds: ReadonlyMap<string, string>;
  readonly productIds: ReadonlyMap<string, string>;
  readonly expenseCategoryIds: ReadonlyMap<string, string>;
}

interface DemoProductSpec {
  readonly sku: string;
  readonly name: string;
  readonly nameSecondary: string;
  readonly categoryName: string;
  readonly brandName: string;
  readonly baseUnitCode: string;
  readonly defaultSellingPrice: string;
  readonly reorderLevel: string;
  readonly openingQty: string;
  readonly openingUnitCost: string;
  readonly conversion?: {
    readonly unitCode: string;
    readonly factorToBase: string;
    readonly defaultUnitPrice: string;
    readonly isDefaultSaleUnit: boolean;
    readonly isDefaultPurchaseUnit: boolean;
  };
}

const DUWUN_STAR_ORG_GROUP = "duwun-star";

const DUWUN_STAR_UNITS = [
  { code: "MTR", name: "မီတာ", nameSecondary: "Meter", allowsDecimal: true },
  { code: "ROLL", name: "ခွေ", nameSecondary: "Roll", allowsDecimal: false },
  { code: "PCS", name: "လုံး", nameSecondary: "Piece", allowsDecimal: false },
  { code: "BOX", name: "ဘူး", nameSecondary: "Box", allowsDecimal: false },
  { code: "UNIT", name: "ခု", nameSecondary: "Unit", allowsDecimal: false },
  { code: "LEN", name: "ချောင်း", nameSecondary: "Length", allowsDecimal: false },
  { code: "BDL", name: "စည်း", nameSecondary: "Bundle", allowsDecimal: false },
  { code: "PKT", name: "ထုပ်", nameSecondary: "Packet", allowsDecimal: false },
] as const;

const DUWUN_STAR_CATEGORIES = [
  { name: "ဝါယာနှင့် ကေဘယ်ကြိုးများ", nameSecondary: "Wires & Cables" },
  { name: "LED မီးအလင်းရောင်", nameSecondary: "LED Lighting" },
  { name: "မိန်းခလုတ်နှင့် ကာကွယ်ရေးပစ္စည်း", nameSecondary: "Breakers & Switchgear" },
  { name: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း", nameSecondary: "Sockets, Clips & Conduits" },
] as const;

const DUWUN_STAR_BRANDS = [
  { name: "Duwun Copper", nameSecondary: "ဓူ၀ံ ကြေးကြိုး" },
  { name: "Philips Lighting", nameSecondary: "ဖီးလစ် မီးသီးမီးချောင်း" },
  { name: "Schneider Electric", nameSecondary: "ရှနိုက်ဒါ လျှပ်စစ်ပစ္စည်း" },
  { name: "Panasonic Myanmar", nameSecondary: "ပန်နာဆိုးနစ်" },
] as const;

const DUWUN_STAR_EXPENSE_CATEGORIES = [
  { name: "ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ", nameSecondary: "Shop Rent & Utilities" },
  { name: "ဝန်ထမ်းလစာနှင့် စရိတ်", nameSecondary: "Staff Salaries & Allowances" },
  { name: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ", nameSecondary: "Delivery & Transport" },
  { name: "ဆိုင်ပြုပြင်ထိန်းသိမ်းစရိတ်", nameSecondary: "Shop Maintenance & Supplies" },
] as const;

const DUWUN_STAR_PRODUCTS: readonly DemoProductSpec[] = [
  {
    sku: "DW-CBL-25",
    name: "ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)",
    nameSecondary: "2.5mm Pure Copper Cable (90m Roll)",
    categoryName: "ဝါယာနှင့် ကေဘယ်ကြိုးများ",
    brandName: "Duwun Copper",
    baseUnitCode: "MTR",
    defaultSellingPrice: "1200.00",
    reorderLevel: "180.0",
    openingQty: "900.0",
    openingUnitCost: "950.0000",
    conversion: {
      unitCode: "ROLL",
      factorToBase: "90.0",
      defaultUnitPrice: "102000.00",
      isDefaultSaleUnit: false,
      isDefaultPurchaseUnit: true,
    },
  },
  {
    sku: "DW-LED-12W",
    name: "LED မီးသီး 12W (အဖြူရောင်)",
    nameSecondary: "12W Daylight LED Bulb",
    categoryName: "LED မီးအလင်းရောင်",
    brandName: "Philips Lighting",
    baseUnitCode: "PCS",
    defaultSellingPrice: "4800.00",
    reorderLevel: "24.0",
    openingQty: "120.0",
    openingUnitCost: "3600.0000",
    conversion: {
      unitCode: "BOX",
      factorToBase: "12.0",
      defaultUnitPrice: "54000.00",
      isDefaultSaleUnit: false,
      isDefaultPurchaseUnit: true,
    },
  },
  {
    sku: "DW-MCB-32A",
    name: "မိန်းခလုတ် 32A 2-Pole MCB",
    nameSecondary: "32A 2-Pole Circuit Breaker",
    categoryName: "မိန်းခလုတ်နှင့် ကာကွယ်ရေးပစ္စည်း",
    brandName: "Schneider Electric",
    baseUnitCode: "PCS",
    defaultSellingPrice: "18500.00",
    reorderLevel: "15.0",
    openingQty: "12.0",
    openingUnitCost: "14000.0000",
  },
  {
    sku: "DW-CLP-06M",
    name: "ဝါယာကလစ် 6mm (၁၀၀ ပါဘူး)",
    nameSecondary: "6mm Nail Cable Clips (Box of 100)",
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Duwun Copper",
    baseUnitCode: "BOX",
    defaultSellingPrice: "3500.00",
    reorderLevel: "20.0",
    openingQty: "80.0",
    openingUnitCost: "2500.0000",
  },
  {
    sku: "DW-EXT-05M",
    name: "၃ ပေါက် မီးပလပ်ခုံ (5m ကြိုးပါ)",
    nameSecondary: "3-Gang Extension Socket (5m Cord)",
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Panasonic Myanmar",
    baseUnitCode: "UNIT",
    defaultSellingPrice: "16500.00",
    reorderLevel: "10.0",
    openingQty: "35.0",
    openingUnitCost: "12500.0000",
  },
  {
    sku: "DW-PVC-075",
    name: "PVC မီးပိုက် 3/4 လက်မ (10 ပေ)",
    nameSecondary: '3/4" PVC Electrical Conduit (10ft)',
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Duwun Copper",
    baseUnitCode: "LEN",
    defaultSellingPrice: "2800.00",
    reorderLevel: "50.0",
    openingQty: "200.0",
    openingUnitCost: "2100.0000",
    conversion: {
      unitCode: "BDL",
      factorToBase: "25.0",
      defaultUnitPrice: "65000.00",
      isDefaultSaleUnit: false,
      isDefaultPurchaseUnit: true,
    },
  },
  {
    sku: "DW-SW-1G",
    name: "နံရံကပ် မီးခလုတ် (၁ ချက်)",
    nameSecondary: "1-Gang Flush Wall Switch",
    categoryName: "မိန်းခလုတ်နှင့် ကာကွယ်ရေးပစ္စည်း",
    brandName: "Panasonic Myanmar",
    baseUnitCode: "PCS",
    defaultSellingPrice: "3200.00",
    reorderLevel: "25.0",
    openingQty: "14.0",
    openingUnitCost: "2200.0000",
  },
];

function daysAgo(days: number): Date {
  return new Date(Date.now() - days * 24 * 60 * 60 * 1000);
}

function daysFromNow(days: number): Date {
  return new Date(Date.now() + days * 24 * 60 * 60 * 1000);
}

function formatDocNumber(prefix: string, yearKey: string, seq: number): string {
  return `${prefix}${yearKey}-${seq.toString().padStart(5, "0")}`;
}

function buildBilingualSnapshot(name: string, nameSecondary?: string | null): string {
  const combined = nameSecondary ? `${name} / ${nameSecondary}` : name;
  return Array.from(combined).slice(0, 255).join("");
}

async function ensureStaffUserWithPreference(
  platformPrisma: PlatformPrismaClient,
  input: {
    readonly email: string;
    readonly fullName: string;
    readonly phone: string;
    readonly passwordHash: string;
  },
): Promise<string> {
  const user = await platformPrisma.user.upsert({
    where: { email: input.email },
    update: { fullName: input.fullName, phone: input.phone, isActive: true },
    create: {
      id: uuidv7(),
      email: input.email,
      passwordHash: input.passwordHash,
      fullName: input.fullName,
      phone: input.phone,
      platformRole: "NONE",
      isActive: true,
    },
  });

  await platformPrisma.userPreference.upsert({
    where: { userId: user.id },
    update: {},
    create: {
      userId: user.id,
      navigationLayout: "DRAWER",
      themeMode: "LIGHT",
      locale: "EN",
      tableDensity: "COMFORTABLE",
      defaultWorkspaceMode: "LIVE",
      sidebarCollapsed: false,
    },
  });

  return user.id;
}

async function seedDuwunStarWorkspaceBase(
  platformPrisma: PlatformPrismaClient,
  businessPrisma: BusinessPrismaClient,
  input: {
    readonly domainCode: string;
    readonly slug: string;
    readonly name: string;
    readonly nameSecondary: string;
    readonly workspaceMode: WorkspaceMode;
    readonly planId: string;
    readonly dbKey: string;
    readonly databaseName: string;
    readonly staff: DuwunStarStaffRefs;
    readonly includeCatalog: boolean;
    readonly includeOperationalStaff: boolean;
    readonly sequenceMinimums?: Partial<Record<string, bigint>>;
  },
): Promise<DuwunStarMasterRefs> {
  const tenant = await platformPrisma.tenant.upsert({
    where: { slug: input.slug },
    update: {
      domainCode: input.domainCode,
      name: input.name,
      nameSecondary: input.nameSecondary,
      workspaceMode: input.workspaceMode,
      organizationGroupSlug: DUWUN_STAR_ORG_GROUP,
      isArchivedWorkspace: false,
      defaultCurrency: "MMK",
      currencyScale: 2,
      timezone: "Asia/Yangon",
      status: "ACTIVE",
    },
    create: {
      id: uuidv7(),
      domainCode: input.domainCode,
      slug: input.slug,
      name: input.name,
      nameSecondary: input.nameSecondary,
      workspaceMode: input.workspaceMode,
      organizationGroupSlug: DUWUN_STAR_ORG_GROUP,
      isArchivedWorkspace: false,
      defaultCurrency: "MMK",
      currencyScale: 2,
      timezone: "Asia/Yangon",
      status: "ACTIVE",
    },
  });

  await platformPrisma.tenantDatabase.upsert({
    where: { tenantId: tenant.id },
    update: {
      dbKey: input.dbKey,
      databaseName: input.databaseName,
      status: "ACTIVE",
    },
    create: {
      id: uuidv7(),
      tenantId: tenant.id,
      dbKey: input.dbKey,
      databaseName: input.databaseName,
      status: "ACTIVE",
    },
  });

  const existingSub = await platformPrisma.subscription.findFirst({
    where: { tenantId: tenant.id, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
  });
  if (!existingSub) {
    await platformPrisma.subscription.create({
      data: {
        id: uuidv7(),
        tenantId: tenant.id,
        planId: input.planId,
        status: "ACTIVE",
        startsAt: new Date(),
      },
    });
  }

  const adminMembership = await platformPrisma.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: input.staff.adminId } },
    update: { isOwner: true, status: "ACTIVE" },
    create: {
      id: uuidv7(),
      tenantId: tenant.id,
      userId: input.staff.adminId,
      isOwner: true,
      status: "ACTIVE",
    },
  });

  const ownerMembership = await platformPrisma.tenantMembership.upsert({
    where: { tenantId_userId: { tenantId: tenant.id, userId: input.staff.ownerId } },
    update: { isOwner: true, status: "ACTIVE" },
    create: {
      id: uuidv7(),
      tenantId: tenant.id,
      userId: input.staff.ownerId,
      isOwner: true,
      status: "ACTIVE",
    },
  });

  const managerMembership =
    input.includeOperationalStaff && input.staff.managerId
      ? await platformPrisma.tenantMembership.upsert({
          where: { tenantId_userId: { tenantId: tenant.id, userId: input.staff.managerId } },
          update: { isOwner: false, status: "ACTIVE" },
          create: {
            id: uuidv7(),
            tenantId: tenant.id,
            userId: input.staff.managerId,
            isOwner: false,
            status: "ACTIVE",
          },
        })
      : null;

  const cashierMembership =
    input.includeOperationalStaff && input.staff.cashierId
      ? await platformPrisma.tenantMembership.upsert({
          where: { tenantId_userId: { tenantId: tenant.id, userId: input.staff.cashierId } },
          update: { isOwner: false, status: "ACTIVE" },
          create: {
            id: uuidv7(),
            tenantId: tenant.id,
            userId: input.staff.cashierId,
            isOwner: false,
            status: "ACTIVE",
          },
        })
      : null;

  return businessPrisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${tenant.id}, true), set_config('app.actor_type', 'SYSTEM', true)`;

      const mainBranch = await tx.branch.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: "MAIN" } },
        update: {
          name: "Duwun Star Main Showroom",
          nameSecondary: "ဓူ၀ံကြယ် ပင်မအရောင်းပြခန်း",
          address: "No. 42, Electrical Market Road, Yangon",
          phone: "09250001000",
          isDefault: true,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          code: "MAIN",
          name: "Duwun Star Main Showroom",
          nameSecondary: "ဓူ၀ံကြယ် ပင်မအရောင်းပြခန်း",
          address: "No. 42, Electrical Market Road, Yangon",
          phone: "09250001000",
          isDefault: true,
          isActive: true,
        },
      });

      await tx.branch.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: "WH1" } },
        update: {
          name: "North Okkalapa Warehouse",
          nameSecondary: "မြောက်ဥက္ကလာပ ဂိုဒေါင်",
          address: "Plot 18, Industrial Zone 2, North Okkalapa, Yangon",
          phone: "09250001099",
          isDefault: false,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          code: "WH1",
          name: "North Okkalapa Warehouse",
          nameSecondary: "မြောက်ဥက္ကလာပ ဂိုဒေါင်",
          address: "Plot 18, Industrial Zone 2, North Okkalapa, Yangon",
          phone: "09250001099",
          isDefault: false,
          isActive: true,
        },
      });

      const permissionMap = new Map<string, string>();
      for (const perm of CORE_PERMISSION_CATALOG) {
        const row = await tx.permission.upsert({
          where: { tenantId_code: { tenantId: tenant.id, code: perm.code } },
          update: { module: perm.module, description: perm.description },
          create: {
            id: uuidv7(),
            tenantId: tenant.id,
            code: perm.code,
            module: perm.module,
            description: perm.description,
          },
        });
        permissionMap.set(perm.code, row.id);
      }

      const roleIdMap = new Map<string, string>();
      for (const roleTpl of SYSTEM_ROLE_TEMPLATES) {
        const role = await tx.role.upsert({
          where: { tenantId_name: { tenantId: tenant.id, name: roleTpl.name } },
          update: {
            description: roleTpl.description,
            maxDiscountPercent: roleTpl.maxDiscountPercent,
            isSystem: true,
          },
          create: {
            id: uuidv7(),
            tenantId: tenant.id,
            name: roleTpl.name,
            description: roleTpl.description,
            maxDiscountPercent: roleTpl.maxDiscountPercent,
            isSystem: true,
          },
        });
        roleIdMap.set(roleTpl.name, role.id);

        for (const permCode of roleTpl.permissionCodes) {
          const permId = permissionMap.get(permCode);
          if (!permId) continue;
          await tx.rolePermission.upsert({
            where: {
              tenantId_roleId_permissionId: {
                tenantId: tenant.id,
                roleId: role.id,
                permissionId: permId,
              },
            },
            update: {},
            create: {
              id: uuidv7(),
              tenantId: tenant.id,
              roleId: role.id,
              permissionId: permId,
            },
          });
        }
      }

      const roleAssignments: Array<{ membershipId: string; roleName: string }> = [
        { membershipId: adminMembership.id, roleName: "Owner" },
        { membershipId: ownerMembership.id, roleName: "Owner" },
      ];
      if (managerMembership) {
        roleAssignments.push({ membershipId: managerMembership.id, roleName: "Manager" });
      }
      if (cashierMembership) {
        roleAssignments.push({ membershipId: cashierMembership.id, roleName: "Cashier" });
      }
      for (const item of roleAssignments) {
        const roleId = roleIdMap.get(item.roleName);
        if (!roleId) continue;
        const existingAssignment = await tx.membershipRoleAssignment.findFirst({
          where: {
            tenantId: tenant.id,
            membershipId: item.membershipId,
            roleId,
            branchId: null,
          },
        });
        if (!existingAssignment) {
          await tx.membershipRoleAssignment.create({
            data: {
              id: uuidv7(),
              tenantId: tenant.id,
              membershipId: item.membershipId,
              roleId,
              branchId: null,
            },
          });
        }
      }

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: tenant.id, key: "finance.currency" } },
        update: { value: { currency: "MMK", scale: 2 } },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          key: "finance.currency",
          value: { currency: "MMK", scale: 2 },
          updatedById: input.staff.ownerId,
        },
      });

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: tenant.id, key: "inventory.allow_negative_stock" } },
        update: { value: { enabled: false } },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          key: "inventory.allow_negative_stock",
          value: { enabled: false },
          updatedById: input.staff.ownerId,
        },
      });

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: tenant.id, key: "inventory.quantity_scale" } },
        update: { value: { scale: 1 } },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          key: "inventory.quantity_scale",
          value: { scale: 1 },
          updatedById: input.staff.ownerId,
        },
      });

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: tenant.id, key: "invoices.void_window_hours" } },
        update: { value: { hours: 24 } },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          key: "invoices.void_window_hours",
          value: { hours: 24 },
          updatedById: input.staff.ownerId,
        },
      });

      const existingShopProfile = await tx.setting.findUnique({
        where: { tenantId_key: { tenantId: tenant.id, key: "shop.profile" } },
      });
      if (!existingShopProfile) {
        await tx.setting.create({
          data: {
            id: uuidv7(),
            tenantId: tenant.id,
            key: "shop.profile",
            value: DUWUN_STAR_DEFAULT_SHOP_PROFILE as unknown as BusinessPrisma.InputJsonValue,
            updatedById: input.staff.ownerId,
          },
        });
      } else if (
        existingShopProfile.value &&
        typeof existingShopProfile.value === "object" &&
        !Array.isArray(existingShopProfile.value)
      ) {
        const record = existingShopProfile.value as Record<string, unknown>;
        const normalizeMm = (v: unknown) =>
          typeof v === "string"
            ? v
                .normalize("NFC")
                .replace(/\u1040/g, "\u101d")
                .replace(/\u1037\u103a/g, "\u103a\u1037")
                .replace(/\s+/g, " ")
                .trim()
            : "";
        const normalizedTagline = normalizeMm(record.tagline);
        if (
          normalizedTagline.length > 0 &&
          (normalizedTagline === normalizeMm(tenant.nameSecondary) ||
            normalizedTagline === normalizeMm("ဓူဝံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်"))
        ) {
          await tx.setting.update({
            where: { tenantId_key: { tenantId: tenant.id, key: "shop.profile" } },
            data: {
              value: {
                ...record,
                tagline: DUWUN_STAR_DEFAULT_SHOP_PROFILE.tagline,
              } as unknown as BusinessPrisma.InputJsonValue,
              updatedById: input.staff.ownerId,
            },
          });
        }
      }

      await tx.setting.upsert({
        where: { tenantId_key: { tenantId: tenant.id, key: "receipt.footer_note" } },
        update: {},
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          key: "receipt.footer_note",
          value: { text: DUWUN_STAR_DEFAULT_RECEIPT_FOOTER_NOTE },
          updatedById: input.staff.ownerId,
        },
      });

      const yearKey = new Date().getUTCFullYear().toString();
      for (const seq of DEFAULT_SEQUENCE_TEMPLATES) {
        const minNext = input.sequenceMinimums?.[seq.entityType] ?? 1n;
        const existingSeq = await tx.numberSequence.findFirst({
          where: {
            tenantId: tenant.id,
            branchId: null,
            entityType: seq.entityType,
            currentPeriodKey: yearKey,
          },
        });
        if (!existingSeq) {
          await tx.numberSequence.create({
            data: {
              id: uuidv7(),
              tenantId: tenant.id,
              branchId: null,
              entityType: seq.entityType,
              prefix: `${seq.prefix}${yearKey}-`,
              nextValue: minNext,
              resetPeriod: "YEARLY",
              currentPeriodKey: yearKey,
            },
          });
        } else if (existingSeq.nextValue < minNext) {
          await tx.numberSequence.update({
            where: { id: existingSeq.id },
            data: { nextValue: minNext },
          });
        }
      }

      await tx.customer.upsert({
        where: { tenantId_code: { tenantId: tenant.id, code: "WALK-IN" } },
        update: {
          name: "လက်လီဝယ်ယူသူ (Walk-In)",
          nameSecondary: "Walk-In Retail Customer",
          isWalkIn: true,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: tenant.id,
          code: "WALK-IN",
          name: "လက်လီဝယ်ယူသူ (Walk-In)",
          nameSecondary: "Walk-In Retail Customer",
          isWalkIn: true,
          isActive: true,
        },
      });

      const unitIds = new Map<string, string>();
      for (const unitTpl of DUWUN_STAR_UNITS) {
        const unitRow = await tx.unit.upsert({
          where: { tenantId_code: { tenantId: tenant.id, code: unitTpl.code } },
          update: {
            name: unitTpl.name,
            nameSecondary: unitTpl.nameSecondary,
            allowsDecimal: unitTpl.allowsDecimal,
          },
          create: {
            id: uuidv7(),
            tenantId: tenant.id,
            code: unitTpl.code,
            name: unitTpl.name,
            nameSecondary: unitTpl.nameSecondary,
            allowsDecimal: unitTpl.allowsDecimal,
          },
        });
        unitIds.set(unitTpl.code, unitRow.id);
      }

      const categoryIds = new Map<string, string>();
      const brandIds = new Map<string, string>();
      const productIds = new Map<string, string>();
      const expenseCategoryIds = new Map<string, string>();

      if (input.includeCatalog) {
        for (const cat of DUWUN_STAR_CATEGORIES) {
          const existingCat = await tx.category.findFirst({
            where: { tenantId: tenant.id, parentId: null, name: cat.name },
          });
          const catRow = existingCat
            ? await tx.category.update({
                where: { id: existingCat.id },
                data: { nameSecondary: cat.nameSecondary, isActive: true },
              })
            : await tx.category.create({
                data: {
                  id: uuidv7(),
                  tenantId: tenant.id,
                  parentId: null,
                  name: cat.name,
                  nameSecondary: cat.nameSecondary,
                  isActive: true,
                },
              });
          categoryIds.set(cat.name, catRow.id);
        }

        for (const brand of DUWUN_STAR_BRANDS) {
          const brandRow = await tx.brand.upsert({
            where: { tenantId_name: { tenantId: tenant.id, name: brand.name } },
            update: { nameSecondary: brand.nameSecondary, isActive: true },
            create: {
              id: uuidv7(),
              tenantId: tenant.id,
              name: brand.name,
              nameSecondary: brand.nameSecondary,
              isActive: true,
            },
          });
          brandIds.set(brand.name, brandRow.id);
        }

        for (const spec of DUWUN_STAR_PRODUCTS) {
          const baseUnitId = unitIds.get(spec.baseUnitCode)!;
          const productRow = await tx.product.upsert({
            where: { tenantId_sku: { tenantId: tenant.id, sku: spec.sku } },
            update: {
              name: spec.name,
              nameSecondary: spec.nameSecondary,
              categoryId: categoryIds.get(spec.categoryName) ?? null,
              brandId: brandIds.get(spec.brandName) ?? null,
              baseUnitId,
              defaultSellingPrice: spec.defaultSellingPrice,
              reorderLevel: spec.reorderLevel,
              isActive: true,
            },
            create: {
              id: uuidv7(),
              tenantId: tenant.id,
              sku: spec.sku,
              name: spec.name,
              nameSecondary: spec.nameSecondary,
              categoryId: categoryIds.get(spec.categoryName) ?? null,
              brandId: brandIds.get(spec.brandName) ?? null,
              baseUnitId,
              defaultSellingPrice: spec.defaultSellingPrice,
              averageCost: "0.0000",
              taxRate: "0.00",
              isTaxExempt: false,
              reorderLevel: spec.reorderLevel,
              isActive: true,
            },
          });
          productIds.set(spec.sku, productRow.id);

          if (spec.conversion) {
            const convUnitId = unitIds.get(spec.conversion.unitCode)!;
            await tx.productUnitConversion.upsert({
              where: {
                tenantId_productId_unitId: {
                  tenantId: tenant.id,
                  productId: productRow.id,
                  unitId: convUnitId,
                },
              },
              update: {
                factorToBase: spec.conversion.factorToBase,
                defaultUnitPrice: spec.conversion.defaultUnitPrice,
                isDefaultSaleUnit: spec.conversion.isDefaultSaleUnit,
                isDefaultPurchaseUnit: spec.conversion.isDefaultPurchaseUnit,
              },
              create: {
                id: uuidv7(),
                tenantId: tenant.id,
                productId: productRow.id,
                unitId: convUnitId,
                factorToBase: spec.conversion.factorToBase,
                defaultUnitPrice: spec.conversion.defaultUnitPrice,
                isDefaultSaleUnit: spec.conversion.isDefaultSaleUnit,
                isDefaultPurchaseUnit: spec.conversion.isDefaultPurchaseUnit,
              },
            });
          }
        }

        for (const expCat of DUWUN_STAR_EXPENSE_CATEGORIES) {
          const expCatRow = await tx.expenseCategory.upsert({
            where: { tenantId_name: { tenantId: tenant.id, name: expCat.name } },
            update: { nameSecondary: expCat.nameSecondary, isActive: true },
            create: {
              id: uuidv7(),
              tenantId: tenant.id,
              name: expCat.name,
              nameSecondary: expCat.nameSecondary,
              isActive: true,
            },
          });
          expenseCategoryIds.set(expCat.name, expCatRow.id);
        }
      }

      return {
        tenantId: tenant.id,
        mainBranchId: mainBranch.id,
        unitIds,
        productIds,
        expenseCategoryIds,
      };
    },
    { timeout: 30000, maxWait: 10000 },
  );
}

async function seedContractorCustomer(
  tx: TxClient,
  tenantId: string,
  passcodeHash: string | undefined,
): Promise<string> {
  const contractor = await tx.customer.upsert({
    where: { tenantId_code: { tenantId, code: "CUST-DW-001" } },
    update: {
      name: "ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)",
      nameSecondary: "U Kyaw Min Electrical Contractor",
      phone: "09400000001",
      address: "No. 15, Hledan Street, Kamayut, Yangon",
      creditLimit: "3000000.00",
      isWalkIn: false,
      isActive: true,
    },
    create: {
      id: uuidv7(),
      tenantId,
      code: "CUST-DW-001",
      name: "ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)",
      nameSecondary: "U Kyaw Min Electrical Contractor",
      phone: "09400000001",
      address: "No. 15, Hledan Street, Kamayut, Yangon",
      creditLimit: "3000000.00",
      isWalkIn: false,
      isActive: true,
    },
  });

  if (passcodeHash) {
    const customerUser = await tx.customerUser.upsert({
      where: { tenantId_phone: { tenantId, phone: "09400000001" } },
      update: { passcodeHash, isActive: true },
      create: {
        id: uuidv7(),
        tenantId,
        customerId: contractor.id,
        phone: "09400000001",
        passcodeHash,
        isActive: true,
      },
    });

    await tx.customerUserPreference.upsert({
      where: { tenantId_customerUserId: { tenantId, customerUserId: customerUser.id } },
      update: {},
      create: {
        id: uuidv7(),
        tenantId,
        customerId: contractor.id,
        customerUserId: customerUser.id,
        themeMode: "LIGHT",
        locale: "EN",
      },
    });
  }

  return contractor.id;
}

async function seedOpeningStockIdempotently(
  tx: TxClient,
  refs: DuwunStarMasterRefs,
  actorId: string,
  yearKey: string,
  createdAt: Date,
): Promise<Map<string, number>> {
  const balances = new Map<string, number>();

  for (let i = 0; i < DUWUN_STAR_PRODUCTS.length; i++) {
    const spec = DUWUN_STAR_PRODUCTS[i]!;
    const productId = refs.productIds.get(spec.sku)!;
    const adjustmentNumber = formatDocNumber("ADJ-", yearKey, i + 1);
    const existingAdj = await tx.stockAdjustment.findUnique({
      where: {
        tenantId_adjustmentNumber: { tenantId: refs.tenantId, adjustmentNumber },
      },
    });

    if (!existingAdj) {
      const adjustmentId = uuidv7();
      await tx.stockAdjustment.create({
        data: {
          id: adjustmentId,
          tenantId: refs.tenantId,
          branchId: refs.mainBranchId,
          productId,
          adjustmentNumber,
          reasonCode: "OPENING",
          quantityDelta: spec.openingQty,
          unitCost: spec.openingUnitCost,
          notes: `Opening stock for ${spec.sku}`,
          approvedById: actorId,
          createdById: actorId,
          createdAt,
        },
      });

      await tx.inventory.upsert({
        where: {
          tenantId_branchId_productId: {
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            productId,
          },
        },
        update: { quantityOnHand: spec.openingQty },
        create: {
          id: uuidv7(),
          tenantId: refs.tenantId,
          branchId: refs.mainBranchId,
          productId,
          quantityOnHand: spec.openingQty,
          reservedQuantity: "0.0",
        },
      });

      await tx.inventoryMovement.create({
        data: {
          id: uuidv7(),
          tenantId: refs.tenantId,
          branchId: refs.mainBranchId,
          productId,
          movementType: "OPENING_BALANCE",
          quantityDelta: spec.openingQty,
          balanceAfter: spec.openingQty,
          unitCost: spec.openingUnitCost,
          referenceType: "STOCK_ADJUSTMENT",
          referenceId: adjustmentId,
          actorId,
          createdAt,
        },
      });

      await tx.product.update({
        where: { id: productId },
        data: { averageCost: spec.openingUnitCost },
      });
    }

    const inv = await tx.inventory.findUnique({
      where: {
        tenantId_branchId_productId: {
          tenantId: refs.tenantId,
          branchId: refs.mainBranchId,
          productId,
        },
      },
    });
    balances.set(spec.sku, inv ? Number(inv.quantityOnHand) : Number(spec.openingQty));
  }

  return balances;
}

interface DemoInvoiceLineInput {
  readonly sku: string;
  readonly unitCode: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitPrice: string;
  readonly lineTotal: string;
}

async function seedDemoInvoiceIdempotently(
  tx: TxClient,
  refs: DuwunStarMasterRefs,
  balances: Map<string, number>,
  input: {
    readonly saleNumber: string;
    readonly invoiceNumber: string;
    readonly customerId: string;
    readonly cashierId: string;
    readonly issuedAt: Date;
    readonly dueAt: Date | null;
    readonly grandTotal: string;
    readonly paidTotal: string;
    readonly outstandingAmount: string;
    readonly notes: string;
    readonly lines: readonly DemoInvoiceLineInput[];
    readonly payment?: {
      readonly paymentNumber: string;
      readonly receiptNumber: string;
      readonly paymentMethod: "CASH" | "BANK_TRANSFER" | "CARD";
      readonly amount: string;
      readonly paidAt: Date;
      readonly referenceNo?: string;
    };
  },
): Promise<{ readonly invoiceId: string; readonly paymentId?: string }> {
  const existingInv = await tx.invoice.findFirst({
    where: { tenantId: refs.tenantId, invoiceNumber: input.invoiceNumber },
  });
  if (existingInv) {
    const existingPayment = input.payment
      ? await tx.payment.findUnique({
          where: {
            tenantId_paymentNumber: {
              tenantId: refs.tenantId,
              paymentNumber: input.payment.paymentNumber,
            },
          },
        })
      : null;
    return {
      invoiceId: existingInv.id,
      ...(existingPayment ? { paymentId: existingPayment.id } : {}),
    };
  }

  const productBySku = new Map(DUWUN_STAR_PRODUCTS.map((p) => [p.sku, p]));
  const saleId = uuidv7();

  await tx.sale.create({
    data: {
      id: saleId,
      tenantId: refs.tenantId,
      branchId: refs.mainBranchId,
      customerId: input.customerId,
      saleNumber: input.saleNumber,
      channel: "POS",
      status: "COMPLETED",
      soldAt: input.issuedAt,
      cashierId: input.cashierId,
      notes: input.notes,
      createdAt: input.issuedAt,
    },
  });

  await tx.saleItem.createMany({
    data: input.lines.map((line) => ({
      id: uuidv7(),
      tenantId: refs.tenantId,
      saleId,
      productId: refs.productIds.get(line.sku)!,
      unitId: refs.unitIds.get(line.unitCode)!,
      quantity: line.quantity,
      conversionFactor: line.conversionFactor,
      catalogUnitPrice: line.unitPrice,
      actualUnitPrice: line.unitPrice,
      lineTotal: line.lineTotal,
      createdAt: input.issuedAt,
    })),
  });

  // Create invoice as DRAFT first so invoice_items_immutability_trg permits line insertion
  const invoiceId = uuidv7();
  await tx.invoice.create({
    data: {
      id: invoiceId,
      tenantId: refs.tenantId,
      branchId: refs.mainBranchId,
      customerId: input.customerId,
      saleId,
      invoiceNumber: null,
      sourceType: "LIVE_SALE",
      status: "DRAFT",
      issuedAt: input.issuedAt,
      dueAt: input.dueAt,
      subtotal: input.grandTotal,
      discountTotal: "0.00",
      taxTotal: "0.00",
      grandTotal: input.grandTotal,
      paidTotal: "0.00",
      creditedTotal: "0.00",
      returnedTotal: "0.00",
      outstandingAmount: input.grandTotal,
      notes: input.notes,
      createdById: input.cashierId,
      createdAt: input.issuedAt,
    },
  });

  for (const line of input.lines) {
    const spec = productBySku.get(line.sku)!;
    const productId = refs.productIds.get(line.sku)!;
    await tx.invoiceItem.create({
      data: {
        id: uuidv7(),
        tenantId: refs.tenantId,
        invoiceId,
        productId,
        descriptionSnapshot: buildBilingualSnapshot(spec.name, spec.nameSecondary),
        unitId: refs.unitIds.get(line.unitCode)!,
        quantity: line.quantity,
        conversionFactor: line.conversionFactor,
        baseQuantity: line.baseQuantity,
        catalogUnitPrice: line.unitPrice,
        actualUnitPrice: line.unitPrice,
        discountAmount: "0.00",
        taxRate: "0.00",
        taxAmount: "0.00",
        lineTotal: line.lineTotal,
      },
    });

    const currentBal = balances.get(line.sku) ?? 0;
    const delta = Number(line.baseQuantity);
    const nextBal = (currentBal - delta).toFixed(1);
    balances.set(line.sku, Number(nextBal));

    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: refs.tenantId,
          branchId: refs.mainBranchId,
          productId,
        },
      },
      data: { quantityOnHand: nextBal },
    });

    await tx.inventoryMovement.create({
      data: {
        id: uuidv7(),
        tenantId: refs.tenantId,
        branchId: refs.mainBranchId,
        productId,
        movementType: "SALE_OUT",
        quantityDelta: (-delta).toFixed(1),
        balanceAfter: nextBal,
        unitCost: spec.openingUnitCost,
        referenceType: "INVOICE",
        referenceId: invoiceId,
        actorId: input.cashierId,
        createdAt: input.issuedAt,
      },
    });
  }

  await tx.invoice.update({
    where: { id: invoiceId },
    data: {
      status: "FINALIZED",
      invoiceNumber: input.invoiceNumber,
      finalizedAt: input.issuedAt,
      paidTotal: input.paidTotal,
      outstandingAmount: input.outstandingAmount,
    },
  });

  let paymentId: string | undefined;
  if (input.payment) {
    paymentId = uuidv7();
    await tx.payment.create({
      data: {
        id: paymentId,
        tenantId: refs.tenantId,
        branchId: refs.mainBranchId,
        customerId: input.customerId,
        paymentNumber: input.payment.paymentNumber,
        paymentMethod: input.payment.paymentMethod,
        amount: input.payment.amount,
        unallocatedAmount: "0.00",
        status: "POSTED",
        paidAt: input.payment.paidAt,
        referenceNo: input.payment.referenceNo ?? null,
        notes: `Settlement for ${input.invoiceNumber}`,
        createdById: input.cashierId,
        createdAt: input.payment.paidAt,
      },
    });

    await tx.paymentAllocation.create({
      data: {
        id: uuidv7(),
        tenantId: refs.tenantId,
        paymentId,
        invoiceId,
        customerId: input.customerId,
        allocatedAmount: input.payment.amount,
        createdAt: input.payment.paidAt,
      },
    });

    await tx.receipt.create({
      data: {
        id: uuidv7(),
        tenantId: refs.tenantId,
        paymentId,
        customerId: input.customerId,
        receiptNumber: input.payment.receiptNumber,
        issuedAt: input.payment.paidAt,
        amount: input.payment.amount,
        notes: `Official receipt for ${input.invoiceNumber}`,
        issuedById: input.cashierId,
        createdAt: input.payment.paidAt,
      },
    });
  }

  return { invoiceId, ...(paymentId ? { paymentId } : {}) };
}

async function seedDuwunStarDemoTransactions(
  businessPrisma: BusinessPrismaClient,
  refs: DuwunStarMasterRefs,
  staff: {
    readonly ownerId: string;
    readonly managerId: string;
    readonly cashierId: string;
  },
  passcodeHash: string | undefined,
): Promise<void> {
  const yearKey = new Date().getUTCFullYear().toString();
  await businessPrisma.$transaction(
    async (tx) => {
      await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${refs.tenantId}, true), set_config('app.actor_type', 'SYSTEM', true)`;

      const walkInCustomer = await tx.customer.findUniqueOrThrow({
        where: { tenantId_code: { tenantId: refs.tenantId, code: "WALK-IN" } },
      });
      const contractorId = await seedContractorCustomer(tx, refs.tenantId, passcodeHash);

      const supplier = await tx.supplier.upsert({
        where: { tenantId_code: { tenantId: refs.tenantId, code: "SUP-DW-001" } },
        update: {
          name: "ရန်ကုန် ဗဟိုလျှပ်စစ် ပစ္စည်းဒိုင်",
          nameSecondary: "Yangon Central Electrical Wholesale",
          phone: "09111888999",
          email: "orders@yangonelectrical.local",
          address: "No. 108, 28th Street, Pabedan Township, Yangon",
          paymentTermsDays: 14,
          isActive: true,
        },
        create: {
          id: uuidv7(),
          tenantId: refs.tenantId,
          code: "SUP-DW-001",
          name: "ရန်ကုန် ဗဟိုလျှပ်စစ် ပစ္စည်းဒိုင်",
          nameSecondary: "Yangon Central Electrical Wholesale",
          phone: "09111888999",
          email: "orders@yangonelectrical.local",
          address: "No. 108, 28th Street, Pabedan Township, Yangon",
          paymentTermsDays: 14,
          isActive: true,
        },
      });

      const supplierProductSeeds: ReadonlyArray<{
        readonly sku: string;
        readonly supplierProductCode: string;
        readonly lastPurchasePrice: string;
        readonly leadTimeDays: number;
      }> = [
        {
          sku: "DW-CBL-25",
          supplierProductCode: "YCE-CBL-25",
          lastPurchasePrice: "950.0000",
          leadTimeDays: 3,
        },
        {
          sku: "DW-LED-12W",
          supplierProductCode: "YCE-LED-12W",
          lastPurchasePrice: "3600.0000",
          leadTimeDays: 2,
        },
      ];

      for (const link of supplierProductSeeds) {
        const productId = refs.productIds.get(link.sku);
        if (!productId) {
          continue;
        }
        await tx.supplierProduct.upsert({
          where: {
            tenantId_supplierId_productId: {
              tenantId: refs.tenantId,
              supplierId: supplier.id,
              productId,
            },
          },
          update: {
            supplierProductCode: link.supplierProductCode,
            lastPurchasePrice: link.lastPurchasePrice,
            isPreferred: true,
            leadTimeDays: link.leadTimeDays,
            isActive: true,
          },
          create: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            supplierId: supplier.id,
            productId,
            supplierProductCode: link.supplierProductCode,
            lastPurchasePrice: link.lastPurchasePrice,
            isPreferred: true,
            leadTimeDays: link.leadTimeDays,
            isActive: true,
          },
        });
      }

      const balances = await seedOpeningStockIdempotently(
        tx,
        refs,
        staff.ownerId,
        yearKey,
        daysAgo(8),
      );

      // Received Purchase Order + Normalized GRN + Supplier Invoice + partial AP payment
      const purchaseNumber = formatDocNumber("PO-", yearKey, 1);
      const existingPurchase = await tx.purchase.findUnique({
        where: { tenantId_purchaseNumber: { tenantId: refs.tenantId, purchaseNumber } },
      });
      if (!existingPurchase) {
        const purchaseId = uuidv7();
        const cablePurchaseItemId = uuidv7();
        const ledPurchaseItemId = uuidv7();
        const goodsReceiptId = uuidv7();
        const supplierInvoiceId = uuidv7();
        const poTime = daysAgo(6);
        const cableId = refs.productIds.get("DW-CBL-25")!;
        const ledId = refs.productIds.get("DW-LED-12W")!;

        await tx.purchase.create({
          data: {
            id: purchaseId,
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            supplierId: supplier.id,
            purchaseNumber,
            status: "RECEIVED",
            purchasedAt: poTime,
            dueAt: daysFromNow(8),
            receivedAt: poTime,
            receivedById: staff.managerId,
            subtotal: "600300.00",
            discountAmount: "0.00",
            taxTotal: "0.00",
            totalAmount: "600300.00",
            paidAmount: "400000.00",
            returnedAmount: "0.00",
            creditedAmount: "0.00",
            outstandingAmount: "200300.00",
            notes: "Restock copper cable & 12W LED bulbs",
            createdById: staff.managerId,
            createdAt: poTime,
          },
        });

        await tx.purchaseItem.createMany({
          data: [
            {
              id: cablePurchaseItemId,
              tenantId: refs.tenantId,
              purchaseId,
              productId: cableId,
              unitId: refs.unitIds.get("ROLL")!,
              orderedQuantity: "5.0",
              receivedQuantity: "5.0",
              returnedQuantity: "0.0",
              conversionFactor: "90.0",
              baseQuantity: "450.0",
              unitCost: "85500.00",
              taxAmount: "0.00",
              lineTotal: "427500.00",
            },
            {
              id: ledPurchaseItemId,
              tenantId: refs.tenantId,
              purchaseId,
              productId: ledId,
              unitId: refs.unitIds.get("BOX")!,
              orderedQuantity: "4.0",
              receivedQuantity: "4.0",
              returnedQuantity: "0.0",
              conversionFactor: "12.0",
              baseQuantity: "48.0",
              unitCost: "43200.00",
              taxAmount: "0.00",
              lineTotal: "172800.00",
            },
          ],
        });

        await tx.goodsReceipt.create({
          data: {
            id: goodsReceiptId,
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            purchaseId,
            supplierId: supplier.id,
            receiptNumber: formatDocNumber("GRN-", yearKey, 1),
            receivedAt: poTime,
            receivedById: staff.managerId,
            notes: "Initial copper cable & LED stock receipt",
            createdAt: poTime,
          },
        });

        await tx.goodsReceiptItem.createMany({
          data: [
            {
              id: uuidv7(),
              tenantId: refs.tenantId,
              goodsReceiptId,
              purchaseItemId: cablePurchaseItemId,
              productId: cableId,
              unitId: refs.unitIds.get("ROLL")!,
              receivedQuantity: "5.0",
              conversionFactor: "90.0",
              baseQuantity: "450.0",
              unitCost: "85500.00",
              baseUnitCost: "950.0000",
              lineTotal: "427500.00",
              createdAt: poTime,
            },
            {
              id: uuidv7(),
              tenantId: refs.tenantId,
              goodsReceiptId,
              purchaseItemId: ledPurchaseItemId,
              productId: ledId,
              unitId: refs.unitIds.get("BOX")!,
              receivedQuantity: "4.0",
              conversionFactor: "12.0",
              baseQuantity: "48.0",
              unitCost: "43200.00",
              baseUnitCost: "3600.0000",
              lineTotal: "172800.00",
              createdAt: poTime,
            },
          ],
        });

        await tx.supplierInvoice.create({
          data: {
            id: supplierInvoiceId,
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            supplierId: supplier.id,
            purchaseId,
            goodsReceiptId,
            invoiceNumber: formatDocNumber("SINV-", yearKey, 1),
            supplierReferenceNo: "YCE-INV-2026-001",
            status: "PARTIALLY_PAID",
            invoiceDate: poTime,
            dueDate: daysFromNow(8),
            subtotal: "600300.00",
            discountAmount: "0.00",
            taxTotal: "0.00",
            totalAmount: "600300.00",
            paidAmount: "400000.00",
            creditedAmount: "0.00",
            outstandingAmount: "200300.00",
            notes: "Vendor commercial bill matched against initial GRN",
            createdById: staff.managerId,
            createdAt: poTime,
          },
        });

        await tx.purchasePayment.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            purchaseId,
            supplierId: supplier.id,
            supplierInvoiceId,
            paymentMethod: "BANK_TRANSFER",
            amount: "400000.00",
            paidAt: poTime,
            referenceNo: "CB-SUP-77102",
            notes: "Partial deposit on goods receipt",
            createdById: staff.managerId,
            createdAt: poTime,
          },
        });

        const nextCableBal = ((balances.get("DW-CBL-25") ?? 0) + 450).toFixed(1);
        balances.set("DW-CBL-25", Number(nextCableBal));
        await tx.inventory.update({
          where: {
            tenantId_branchId_productId: {
              tenantId: refs.tenantId,
              branchId: refs.mainBranchId,
              productId: cableId,
            },
          },
          data: { quantityOnHand: nextCableBal },
        });
        await tx.inventoryMovement.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            productId: cableId,
            movementType: "PURCHASE_IN",
            quantityDelta: "450.0",
            balanceAfter: nextCableBal,
            unitCost: "950.0000",
            referenceType: "PURCHASE",
            referenceId: purchaseId,
            actorId: staff.managerId,
            createdAt: poTime,
          },
        });

        const nextLedBal = ((balances.get("DW-LED-12W") ?? 0) + 48).toFixed(1);
        balances.set("DW-LED-12W", Number(nextLedBal));
        await tx.inventory.update({
          where: {
            tenantId_branchId_productId: {
              tenantId: refs.tenantId,
              branchId: refs.mainBranchId,
              productId: ledId,
            },
          },
          data: { quantityOnHand: nextLedBal },
        });
        await tx.inventoryMovement.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            branchId: refs.mainBranchId,
            productId: ledId,
            movementType: "PURCHASE_IN",
            quantityDelta: "48.0",
            balanceAfter: nextLedBal,
            unitCost: "3600.0000",
            referenceType: "PURCHASE",
            referenceId: purchaseId,
            actorId: staff.managerId,
            createdAt: poTime,
          },
        });
      }

      // 4 finalized invoices across the past 7 days
      await seedDemoInvoiceIdempotently(tx, refs, balances, {
        saleNumber: formatDocNumber("SAL-", yearKey, 1),
        invoiceNumber: formatDocNumber("INV-", yearKey, 1),
        customerId: walkInCustomer.id,
        cashierId: staff.cashierId,
        issuedAt: daysAgo(6),
        dueAt: null,
        grandTotal: "81000.00",
        paidTotal: "81000.00",
        outstandingAmount: "0.00",
        notes: "Walk-in retail POS checkout",
        lines: [
          {
            sku: "DW-LED-12W",
            unitCode: "PCS",
            quantity: "10.0",
            conversionFactor: "1.0",
            baseQuantity: "10.0",
            unitPrice: "4800.00",
            lineTotal: "48000.00",
          },
          {
            sku: "DW-EXT-05M",
            unitCode: "UNIT",
            quantity: "2.0",
            conversionFactor: "1.0",
            baseQuantity: "2.0",
            unitPrice: "16500.00",
            lineTotal: "33000.00",
          },
        ],
        payment: {
          paymentNumber: formatDocNumber("PAY-", yearKey, 1),
          receiptNumber: formatDocNumber("RCP-", yearKey, 1),
          paymentMethod: "CASH",
          amount: "81000.00",
          paidAt: daysAgo(6),
        },
      });

      const inv2Result = await seedDemoInvoiceIdempotently(tx, refs, balances, {
        saleNumber: formatDocNumber("SAL-", yearKey, 2),
        invoiceNumber: formatDocNumber("INV-", yearKey, 2),
        customerId: contractorId,
        cashierId: staff.cashierId,
        issuedAt: daysAgo(5),
        dueAt: daysFromNow(9),
        grandTotal: "397500.00",
        paidTotal: "250000.00",
        outstandingAmount: "147500.00",
        notes: "Contractor bulk wiring & MCB supply (partial AR)",
        lines: [
          {
            sku: "DW-CBL-25",
            unitCode: "ROLL",
            quantity: "3.0",
            conversionFactor: "90.0",
            baseQuantity: "270.0",
            unitPrice: "102000.00",
            lineTotal: "306000.00",
          },
          {
            sku: "DW-MCB-32A",
            unitCode: "PCS",
            quantity: "4.0",
            conversionFactor: "1.0",
            baseQuantity: "4.0",
            unitPrice: "18500.00",
            lineTotal: "74000.00",
          },
          {
            sku: "DW-CLP-06M",
            unitCode: "BOX",
            quantity: "5.0",
            conversionFactor: "1.0",
            baseQuantity: "5.0",
            unitPrice: "3500.00",
            lineTotal: "17500.00",
          },
        ],
        payment: {
          paymentNumber: formatDocNumber("PAY-", yearKey, 2),
          receiptNumber: formatDocNumber("RCP-", yearKey, 2),
          paymentMethod: "BANK_TRANSFER",
          amount: "250000.00",
          paidAt: daysAgo(3),
          referenceNo: "KBZ-884120",
        },
      });

      await seedDemoInvoiceIdempotently(tx, refs, balances, {
        saleNumber: formatDocNumber("SAL-", yearKey, 3),
        invoiceNumber: formatDocNumber("INV-", yearKey, 3),
        customerId: contractorId,
        cashierId: staff.managerId,
        issuedAt: daysAgo(4),
        dueAt: daysAgo(1),
        grandTotal: "142800.00",
        paidTotal: "0.00",
        outstandingAmount: "142800.00",
        notes: "Conduit & wall switches credit delivery",
        lines: [
          {
            sku: "DW-PVC-075",
            unitCode: "BDL",
            quantity: "2.0",
            conversionFactor: "25.0",
            baseQuantity: "50.0",
            unitPrice: "65000.00",
            lineTotal: "130000.00",
          },
          {
            sku: "DW-SW-1G",
            unitCode: "PCS",
            quantity: "4.0",
            conversionFactor: "1.0",
            baseQuantity: "4.0",
            unitPrice: "3200.00",
            lineTotal: "12800.00",
          },
        ],
      });

      await seedDemoInvoiceIdempotently(tx, refs, balances, {
        saleNumber: formatDocNumber("SAL-", yearKey, 4),
        invoiceNumber: formatDocNumber("INV-", yearKey, 4),
        customerId: walkInCustomer.id,
        cashierId: staff.cashierId,
        issuedAt: daysAgo(1),
        dueAt: null,
        grandTotal: "82800.00",
        paidTotal: "82800.00",
        outstandingAmount: "0.00",
        notes: "Walk-in cable cut-length & LED purchase",
        lines: [
          {
            sku: "DW-CBL-25",
            unitCode: "MTR",
            quantity: "45.0",
            conversionFactor: "1.0",
            baseQuantity: "45.0",
            unitPrice: "1200.00",
            lineTotal: "54000.00",
          },
          {
            sku: "DW-LED-12W",
            unitCode: "PCS",
            quantity: "6.0",
            conversionFactor: "1.0",
            baseQuantity: "6.0",
            unitPrice: "4800.00",
            lineTotal: "28800.00",
          },
        ],
        payment: {
          paymentNumber: formatDocNumber("PAY-", yearKey, 3),
          receiptNumber: formatDocNumber("RCP-", yearKey, 3),
          paymentMethod: "CARD",
          amount: "82800.00",
          paidAt: daysAgo(1),
          referenceNo: "POS-CARD-3092",
        },
      });

      // Loyalty Program + Rules + Account + Earned Points (idempotent on immutable ledger)
      let program = await tx.loyaltyProgram.findFirst({
        where: { tenantId: refs.tenantId, isActive: true },
      });
      if (!program) {
        program = await tx.loyaltyProgram.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            name: "Duwun Star Contractor Rewards",
            isActive: true,
            pointsCurrencyRatio: "100.0000",
            expiryDays: 365,
            allowNegativeClawback: false,
          },
        });
      }

      const existingEarnRule = await tx.loyaltyRule.findFirst({
        where: { tenantId: refs.tenantId, programId: program.id, ruleType: "EARN_ON_PAID" },
      });
      if (!existingEarnRule) {
        await tx.loyaltyRule.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            programId: program.id,
            ruleType: "EARN_ON_PAID",
            minEligibleAmount: "10000.00",
            pointsPerUnit: "0.0010",
            maxRedeemPercent: "50.00",
            isActive: true,
          },
        });
      }

      const existingRedeemRule = await tx.loyaltyRule.findFirst({
        where: { tenantId: refs.tenantId, programId: program.id, ruleType: "REDEEM_VALUE" },
      });
      if (!existingRedeemRule) {
        await tx.loyaltyRule.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            programId: program.id,
            ruleType: "REDEEM_VALUE",
            minEligibleAmount: "0.00",
            pointsPerUnit: "100.0000",
            maxRedeemPercent: "30.00",
            isActive: true,
          },
        });
      }

      let loyaltyAccount = await tx.loyaltyAccount.findUnique({
        where: { tenantId_customerId: { tenantId: refs.tenantId, customerId: contractorId } },
      });
      if (!loyaltyAccount) {
        loyaltyAccount = await tx.loyaltyAccount.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            customerId: contractorId,
            programId: program.id,
            currentBalance: "250.0000",
            lifetimeEarned: "250.0000",
            lifetimeRedeemed: "0.0000",
          },
        });
      }

      const earnRefId = inv2Result.paymentId ?? inv2Result.invoiceId;
      const existingEarnTx = await tx.loyaltyTransaction.findFirst({
        where: {
          tenantId: refs.tenantId,
          accountId: loyaltyAccount.id,
          txType: "EARN",
          referenceType: "PAYMENT",
          referenceId: earnRefId,
        },
      });
      if (!existingEarnTx) {
        const earnTxId = uuidv7();
        const earnAt = daysAgo(3);
        await tx.loyaltyTransaction.create({
          data: {
            id: earnTxId,
            tenantId: refs.tenantId,
            accountId: loyaltyAccount.id,
            customerId: contractorId,
            txType: "EARN",
            pointsDelta: "250.0000",
            balanceAfter: "250.0000",
            referenceType: "PAYMENT",
            referenceId: earnRefId,
            notes: "Earned 250 points on contractor AR payment",
            idempotencyKey: `seed-earn-${earnRefId}`,
            createdById: staff.cashierId,
            createdAt: earnAt,
          },
        });

        await tx.loyaltyPointLot.create({
          data: {
            id: uuidv7(),
            tenantId: refs.tenantId,
            accountId: loyaltyAccount.id,
            earnTransactionId: earnTxId,
            earnedPoints: "250.0000",
            remainingPoints: "250.0000",
            expiresAt: daysFromNow(362),
            createdAt: earnAt,
          },
        });
      }

      // 2 Posted Operating Expenses (POSTED, checked before insert — never updated!)
      const expenseSpecs = [
        {
          expenseNumber: formatDocNumber("EXP-", yearKey, 1),
          categoryName: "ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ",
          amount: "125000.00",
          incurredAt: daysAgo(5),
          description: "Showroom electricity bill & generator diesel / ဆိုင်ခန်း မီတာခနှင့် မီးစက်ဆီ",
        },
        {
          expenseNumber: formatDocNumber("EXP-", yearKey, 2),
          categoryName: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ",
          amount: "35000.00",
          incurredAt: daysAgo(1),
          description: "Contractor site delivery transport / ကန်ထရိုက်ဆိုက် ပစ္စည်းပို့ခ",
        },
      ] as const;

      for (const exp of expenseSpecs) {
        const existingExp = await tx.expense.findUnique({
          where: {
            tenantId_expenseNumber: {
              tenantId: refs.tenantId,
              expenseNumber: exp.expenseNumber,
            },
          },
        });
        if (!existingExp) {
          await tx.expense.create({
            data: {
              id: uuidv7(),
              tenantId: refs.tenantId,
              branchId: refs.mainBranchId,
              categoryId: refs.expenseCategoryIds.get(exp.categoryName)!,
              expenseNumber: exp.expenseNumber,
              status: "POSTED",
              amount: exp.amount,
              incurredAt: exp.incurredAt,
              description: exp.description,
              createdById: staff.managerId,
              createdAt: exp.incurredAt,
            },
          });
        }
      }
    },
    { timeout: 30000, maxWait: 10000 },
  );
}

async function main(): Promise<void> {
  const seedProfile = resolveSeedProfile();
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

  const platformDirectUrl = process.env["PLATFORM_DIRECT_DATABASE_URL"];
  if (!platformDirectUrl) {
    throw new Error("PLATFORM_DIRECT_DATABASE_URL must be set to run database seeding.");
  }

  const businessDirectUrl = process.env["BUSINESS_DIRECT_DATABASE_URL"];
  if (!businessDirectUrl) {
    throw new Error("BUSINESS_DIRECT_DATABASE_URL must be set to run database seeding.");
  }

  const defaultBusinessDbKey = process.env["DEFAULT_BUSINESS_DB_KEY"]?.trim() || "duwunstar";
  const businessDbName = extractDatabaseName(businessDirectUrl, "duwunstardev");

  const platformPool = new Pool({ connectionString: platformDirectUrl });
  const platformAdapter = new PrismaPg(platformPool);
  const platformPrisma = new PlatformPrismaClient({ adapter: platformAdapter });

  const businessPool = new Pool({ connectionString: businessDirectUrl });
  const businessAdapter = new PrismaPg(businessPool);
  const businessPrisma = new BusinessPrismaClient({ adapter: businessAdapter });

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

    const starterPlan = await platformPrisma.subscriptionPlan.upsert({
      where: { code: "starter" },
      update: {
        name: "Starter Retail Plan",
        monthlyPrice: "29000.00",
        maxBranches: 3,
        maxUsers: 15,
        isActive: true,
      },
      create: {
        id: uuidv7(),
        code: "starter",
        name: "Starter Retail Plan",
        monthlyPrice: "29000.00",
        maxBranches: 3,
        maxUsers: 15,
        isActive: true,
      },
    });

    await platformPrisma.user.upsert({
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

    if (seedProfile === "dev") {
      const ownerUser = await platformPrisma.user.upsert({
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

      const pilotTenant = await platformPrisma.tenant.upsert({
        where: { slug: "pilot-electronics" },
        update: {
          domainCode: "PILOT",
          name: "Pilot Electronics & Electrical Shop",
          defaultCurrency: "MMK",
          currencyScale: 2,
          timezone: "Asia/Yangon",
          status: "ACTIVE",
        },
        create: {
          id: uuidv7(),
          domainCode: "PILOT",
          slug: "pilot-electronics",
          name: "Pilot Electronics & Electrical Shop",
          defaultCurrency: "MMK",
          currencyScale: 2,
          timezone: "Asia/Yangon",
          status: "ACTIVE",
        },
      });

      await platformPrisma.tenantDatabase.upsert({
        where: { tenantId: pilotTenant.id },
        update: {
          dbKey: defaultBusinessDbKey,
          databaseName: businessDbName,
          status: "ACTIVE",
        },
        create: {
          id: uuidv7(),
          tenantId: pilotTenant.id,
          dbKey: defaultBusinessDbKey,
          databaseName: businessDbName,
          status: "ACTIVE",
        },
      });

      const existingSub = await platformPrisma.subscription.findFirst({
        where: { tenantId: pilotTenant.id, status: { in: ["TRIAL", "ACTIVE", "PAST_DUE"] } },
      });
      if (!existingSub) {
        await platformPrisma.subscription.create({
          data: {
            id: uuidv7(),
            tenantId: pilotTenant.id,
            planId: starterPlan.id,
            status: "ACTIVE",
            startsAt: new Date(),
          },
        });
      }

      const membership = await platformPrisma.tenantMembership.upsert({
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

      await businessPrisma.$transaction(
        async (tx) => {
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
            update: { value: { currency: "MMK", scale: 2 } },
            create: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              key: "finance.currency",
              value: { currency: "MMK", scale: 2 },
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
              tenantId_key: { tenantId: pilotTenant.id, key: "inventory.quantity_scale" },
            },
            update: { value: { scale: 1 } },
            create: {
              id: uuidv7(),
              tenantId: pilotTenant.id,
              key: "inventory.quantity_scale",
              value: { scale: 1 },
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
                defaultSellingPrice: "650.00",
                averageCost: "0.0000",
                taxRate: "0.00",
                isTaxExempt: false,
                reorderLevel: "180.0",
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
              update: { factorToBase: "90.0", defaultUnitPrice: "55000.00" },
              create: {
                id: uuidv7(),
                tenantId: pilotTenant.id,
                productId: wireProduct.id,
                unitId: unitMap.get("ROLL")!,
                factorToBase: "90.0",
                defaultUnitPrice: "55000.00",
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
                defaultSellingPrice: "4500.00",
                averageCost: "0.0000",
                taxRate: "0.00",
                isTaxExempt: false,
                reorderLevel: "20.0",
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
                defaultSellingPrice: "50.00",
                averageCost: "0.0000",
                taxRate: "0.00",
                isTaxExempt: false,
                reorderLevel: "500.0",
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
              update: { factorToBase: "100.0", defaultUnitPrice: "4200.00" },
              create: {
                id: uuidv7(),
                tenantId: pilotTenant.id,
                productId: clipProduct.id,
                unitId: unitMap.get("PKT")!,
                factorToBase: "100.0",
                defaultUnitPrice: "4200.00",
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
        },
        { timeout: 30000, maxWait: 10000 },
      );
    }

    // Duwun Star Staff Users & Server Preferences
    const includeOperationalStaff = seedProfile !== "prod";
    const duwunAdminId = await ensureStaffUserWithPreference(platformPrisma, {
      email: "admin@duwunstar.com",
      fullName: "Duwun Star Admin",
      phone: "09250001000",
      passwordHash,
    });
    const duwunOwnerId = await ensureStaffUserWithPreference(platformPrisma, {
      email: "owner@duwun-star.local",
      fullName: "U Aung Kyaw (Duwun Star Owner)",
      phone: "09250001001",
      passwordHash,
    });
    const duwunManagerId = includeOperationalStaff
      ? await ensureStaffUserWithPreference(platformPrisma, {
          email: "manager@duwun-star.local",
          fullName: "Daw Thandar (Shop Manager)",
          phone: "09250001002",
          passwordHash,
        })
      : undefined;
    const duwunCashierId = includeOperationalStaff
      ? await ensureStaffUserWithPreference(platformPrisma, {
          email: "cashier@duwun-star.local",
          fullName: "Ko Min Htet (Cashier)",
          phone: "09250001003",
          passwordHash,
        })
      : undefined;

    const duwunStaff: DuwunStarStaffRefs = {
      adminId: duwunAdminId,
      ownerId: duwunOwnerId,
      ...(duwunManagerId ? { managerId: duwunManagerId } : {}),
      ...(duwunCashierId ? { cashierId: duwunCashierId } : {}),
    };

    const workspaceName = seedProfile === "uat" ? "Duwun Star (UAT)" : "Duwun Star";
    const workspaceMode: WorkspaceMode = seedProfile === "uat" ? "UAT" : "LIVE";
    const duwunStarRefs = await seedDuwunStarWorkspaceBase(platformPrisma, businessPrisma, {
      domainCode: "DUWUNSTAR",
      slug: "duwun-star",
      name: workspaceName,
      nameSecondary: "ဓူ၀ံကြယ် လျှပ်စစ်နှင့် အီလက်ထရောနစ် ပစ္စည်းဆိုင်",
      workspaceMode,
      planId: starterPlan.id,
      dbKey: defaultBusinessDbKey,
      databaseName: businessDbName,
      staff: duwunStaff,
      includeCatalog: seedProfile !== "prod",
      includeOperationalStaff,
      ...(seedProfile === "dev"
        ? {
            sequenceMinimums: {
              ADJUSTMENT: 8n,
              PURCHASE: 2n,
              GOODS_RECEIPT: 2n,
              SUPPLIER_INVOICE: 2n,
              SALE: 5n,
              INVOICE: 5n,
              PAYMENT: 4n,
              RECEIPT: 4n,
              EXPENSE: 3n,
            },
          }
        : {}),
    });

    if (seedProfile === "dev" && duwunManagerId && duwunCashierId) {
      await seedDuwunStarDemoTransactions(
        businessPrisma,
        duwunStarRefs,
        {
          ownerId: duwunOwnerId,
          managerId: duwunManagerId,
          cashierId: duwunCashierId,
        },
        passcodeHash,
      );
    } else if (seedProfile === "uat") {
      await businessPrisma.$transaction(
        async (tx) => {
          await tx.$executeRaw`SELECT set_config('app.current_tenant_id', ${duwunStarRefs.tenantId}, true), set_config('app.actor_type', 'SYSTEM', true)`;
          await seedContractorCustomer(tx, duwunStarRefs.tenantId, passcodeHash);
        },
        { timeout: 15000, maxWait: 5000 },
      );
    }

    console.info(
      `Seeded Duwun Star dual-DB [${seedProfile.toUpperCase()}]: db=${businessDbName}, tenant=duwun-star (DUWUNSTAR, ${workspaceMode})`,
    );
  } finally {
    await Promise.all([platformPrisma.$disconnect(), businessPrisma.$disconnect()]);
    await Promise.all([platformPool.end(), businessPool.end()]);
  }
}

void main();
