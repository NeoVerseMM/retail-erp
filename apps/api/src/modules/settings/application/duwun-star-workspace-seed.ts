import {
  formatInvoiceDescriptionSnapshot,
  roundQuantity,
  toDecimal,
} from "@retail-erp/shared-utils";
import { v7 as uuidv7 } from "uuid";
import {
  CORE_PERMISSION_CATALOG,
  DEFAULT_SEQUENCE_TEMPLATES,
  SYSTEM_ROLE_TEMPLATES,
} from "../../../common/domain/rbac-catalog.js";
import type { Prisma } from "../../../generated/prisma/client.js";
import {
  DUWUN_STAR_DEFAULT_RECEIPT_FOOTER_NOTE,
  DUWUN_STAR_DEFAULT_SHOP_PROFILE,
} from "../domain/shop-profile.js";

export type DemoWorkspaceResetPreset = "FULL_DEMO_DATA" | "CLEAN_MASTER_ONLY";

export interface ClonedMembershipInfo {
  readonly oldMembershipId: string;
  readonly newMembershipId: string;
  readonly userId: string;
  readonly isOwner: boolean;
}

export interface PriorRoleAssignmentInfo {
  readonly oldMembershipId: string;
  readonly roleName: string;
  readonly branchCode: string | null;
}

interface SeedProductSpec {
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

interface SeedInvoiceLineSpec {
  readonly sku: string;
  readonly unitCode: string;
  readonly quantity: string;
  readonly conversionFactor: string;
  readonly baseQuantity: string;
  readonly unitPrice: string;
  readonly lineTotal: string;
}

export const DUWUN_STAR_UNITS = [
  { code: "MTR", name: "မီတာ", nameSecondary: "Meter", allowsDecimal: true },
  { code: "ROLL", name: "ခွေ", nameSecondary: "Roll", allowsDecimal: false },
  { code: "PCS", name: "လုံး", nameSecondary: "Piece", allowsDecimal: false },
  { code: "BOX", name: "ဘူး", nameSecondary: "Box", allowsDecimal: false },
  { code: "UNIT", name: "ခု", nameSecondary: "Unit", allowsDecimal: false },
  { code: "LEN", name: "ချောင်း", nameSecondary: "Length", allowsDecimal: false },
  { code: "BDL", name: "စည်း", nameSecondary: "Bundle", allowsDecimal: false },
  { code: "PKT", name: "ထုပ်", nameSecondary: "Packet", allowsDecimal: false },
] as const;

export const DUWUN_STAR_CATEGORIES = [
  { name: "ဝါယာနှင့် ကေဘယ်ကြိုးများ", nameSecondary: "Wires & Cables" },
  { name: "LED မီးအလင်းရောင်", nameSecondary: "LED Lighting" },
  { name: "မိန်းခလုတ်နှင့် ကာကွယ်ရေးပစ္စည်း", nameSecondary: "Breakers & Switchgear" },
  { name: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း", nameSecondary: "Sockets, Clips & Conduits" },
] as const;

export const DUWUN_STAR_BRANDS = [
  { name: "Duwun Copper", nameSecondary: "ဓူ၀ံ ကြေးကြိုး" },
  { name: "Philips Lighting", nameSecondary: "ဖီးလစ် မီးသီးမီးချောင်း" },
  { name: "Schneider Electric", nameSecondary: "ရှနိုက်ဒါ လျှပ်စစ်ပစ္စည်း" },
  { name: "Panasonic Myanmar", nameSecondary: "ပန်နာဆိုးနစ်" },
] as const;

export const DUWUN_STAR_EXPENSE_CATEGORIES = [
  { name: "ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ", nameSecondary: "Shop Rent & Utilities" },
  { name: "ဝန်ထမ်းလစာနှင့် စရိတ်", nameSecondary: "Staff Salaries & Allowances" },
  { name: "သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ", nameSecondary: "Delivery & Transport" },
  { name: "ဆိုင်ပြုပြင်ထိန်းသိမ်းစရိတ်", nameSecondary: "Shop Maintenance & Supplies" },
] as const;

export const DUWUN_STAR_PRODUCTS: readonly SeedProductSpec[] = [
  {
    sku: "DW-CBL-25",
    name: "ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)",
    nameSecondary: "2.5mm Pure Copper Cable (90m Roll)",
    categoryName: "ဝါယာနှင့် ကေဘယ်ကြိုးများ",
    brandName: "Duwun Copper",
    baseUnitCode: "MTR",
    defaultSellingPrice: "1200.0000",
    reorderLevel: "180.0000",
    openingQty: "900.0000",
    openingUnitCost: "950.0000",
    conversion: {
      unitCode: "ROLL",
      factorToBase: "90.0000",
      defaultUnitPrice: "102000.0000",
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
    defaultSellingPrice: "4800.0000",
    reorderLevel: "24.0000",
    openingQty: "120.0000",
    openingUnitCost: "3600.0000",
    conversion: {
      unitCode: "BOX",
      factorToBase: "12.0000",
      defaultUnitPrice: "54000.0000",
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
    defaultSellingPrice: "18500.0000",
    reorderLevel: "15.0000",
    openingQty: "12.0000",
    openingUnitCost: "14000.0000",
  },
  {
    sku: "DW-CLP-06M",
    name: "ဝါယာကလစ် 6mm (၁၀၀ ပါဘူး)",
    nameSecondary: "6mm Nail Cable Clips (Box of 100)",
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Duwun Copper",
    baseUnitCode: "BOX",
    defaultSellingPrice: "3500.0000",
    reorderLevel: "20.0000",
    openingQty: "80.0000",
    openingUnitCost: "2500.0000",
  },
  {
    sku: "DW-EXT-05M",
    name: "၃ ပေါက် မီးပလပ်ခုံ (5m ကြိုးပါ)",
    nameSecondary: "3-Gang Extension Socket (5m Cord)",
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Panasonic Myanmar",
    baseUnitCode: "UNIT",
    defaultSellingPrice: "16500.0000",
    reorderLevel: "10.0000",
    openingQty: "35.0000",
    openingUnitCost: "12500.0000",
  },
  {
    sku: "DW-PVC-075",
    name: "PVC မီးပိုက် 3/4 လက်မ (10 ပေ)",
    nameSecondary: '3/4" PVC Electrical Conduit (10ft)',
    categoryName: "ပလပ်ခုံနှင့် ဆက်စပ်ပစ္စည်း",
    brandName: "Duwun Copper",
    baseUnitCode: "LEN",
    defaultSellingPrice: "2800.0000",
    reorderLevel: "50.0000",
    openingQty: "200.0000",
    openingUnitCost: "2100.0000",
    conversion: {
      unitCode: "BDL",
      factorToBase: "25.0000",
      defaultUnitPrice: "65000.0000",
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
    defaultSellingPrice: "3200.0000",
    reorderLevel: "25.0000",
    openingQty: "14.0000",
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

async function seedDemoInvoice(
  tx: Prisma.TransactionClient,
  refs: {
    readonly tenantId: string;
    readonly mainBranchId: string;
    readonly unitIds: ReadonlyMap<string, string>;
    readonly productIds: ReadonlyMap<string, string>;
  },
  balances: Map<string, string>,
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
    readonly lines: readonly SeedInvoiceLineSpec[];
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
    data: input.lines.map((line): Prisma.SaleItemCreateManyInput => ({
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
      discountTotal: "0.0000",
      taxTotal: "0.0000",
      grandTotal: input.grandTotal,
      paidTotal: "0.0000",
      creditedTotal: "0.0000",
      returnedTotal: "0.0000",
      outstandingAmount: input.grandTotal,
      notes: input.notes,
      createdById: input.cashierId,
      createdAt: input.issuedAt,
    },
  });

  await tx.invoiceItem.createMany({
    data: input.lines.map((line): Prisma.InvoiceItemCreateManyInput => {
      const spec = productBySku.get(line.sku)!;
      return {
        id: uuidv7(),
        tenantId: refs.tenantId,
        invoiceId,
        productId: refs.productIds.get(line.sku)!,
        descriptionSnapshot: formatInvoiceDescriptionSnapshot(spec.name, spec.nameSecondary),
        unitId: refs.unitIds.get(line.unitCode)!,
        quantity: line.quantity,
        conversionFactor: line.conversionFactor,
        baseQuantity: line.baseQuantity,
        catalogUnitPrice: line.unitPrice,
        actualUnitPrice: line.unitPrice,
        discountAmount: "0.0000",
        taxRate: "0.00",
        taxAmount: "0.0000",
        lineTotal: line.lineTotal,
      };
    }),
  });

  const movementRows: Prisma.InventoryMovementCreateManyInput[] = [];
  for (const line of input.lines) {
    const spec = productBySku.get(line.sku)!;
    const productId = refs.productIds.get(line.sku)!;
    const prevBal = toDecimal(balances.get(line.sku) ?? "0");
    const qtyDelta = toDecimal(line.baseQuantity);
    const nextBal = roundQuantity(prevBal.minus(qtyDelta), 4);
    balances.set(line.sku, nextBal);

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

    movementRows.push({
      id: uuidv7(),
      tenantId: refs.tenantId,
      branchId: refs.mainBranchId,
      productId,
      movementType: "SALE_OUT",
      quantityDelta: roundQuantity(qtyDelta.negated(), 4),
      balanceAfter: nextBal,
      unitCost: spec.openingUnitCost,
      referenceType: "INVOICE",
      referenceId: invoiceId,
      actorId: input.cashierId,
      createdAt: input.issuedAt,
    });
  }
  await tx.inventoryMovement.createMany({ data: movementRows });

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
        unallocatedAmount: "0.0000",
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

export async function seedRotatedWorkspaceInTx(
  tx: Prisma.TransactionClient,
  input: {
    readonly oldTenantId: string;
    readonly newTenantId: string;
    readonly defaultCurrency: string;
    readonly currencyScale: number;
    readonly ownerActorId: string;
    readonly preset: DemoWorkspaceResetPreset;
    readonly clonedMemberships: readonly ClonedMembershipInfo[];
    readonly priorAssignments: readonly PriorRoleAssignmentInfo[];
    readonly customerPasscodeHash?: string;
    readonly requestId: string;
  },
): Promise<void> {
  const yearKey = new Date().getUTCFullYear().toString();

  // 1. Branches
  const mainBranchId = uuidv7();
  const wh1BranchId = uuidv7();
  await tx.branch.createMany({
    data: [
      {
        id: mainBranchId,
        tenantId: input.newTenantId,
        code: "MAIN",
        name: "Duwun Star Main Showroom",
        nameSecondary: "ဓူ၀ံကြယ် ပင်မအရောင်းပြခန်း",
        address: "No. 42, Electrical Market Road, Yangon",
        phone: "09250001000",
        isDefault: true,
        isActive: true,
      },
      {
        id: wh1BranchId,
        tenantId: input.newTenantId,
        code: "WH1",
        name: "North Okkalapa Warehouse",
        nameSecondary: "မြောက်ဥက္ကလာပ ဂိုဒေါင်",
        address: "Plot 18, Industrial Zone 2, North Okkalapa, Yangon",
        phone: "09250001099",
        isDefault: false,
        isActive: true,
      },
    ],
  });
  const branchIdsByCode = new Map<string, string>([
    ["MAIN", mainBranchId],
    ["WH1", wh1BranchId],
  ]);

  // 2. Permissions & Roles
  const permIdByCode = new Map<string, string>();
  const permissionRows: Prisma.PermissionCreateManyInput[] = CORE_PERMISSION_CATALOG.map((perm) => {
    const id = uuidv7();
    permIdByCode.set(perm.code, id);
    return {
      id,
      tenantId: input.newTenantId,
      code: perm.code,
      module: perm.module,
      description: perm.description,
    };
  });
  await tx.permission.createMany({ data: permissionRows });

  const roleIdByName = new Map<string, string>();
  const roleRows: Prisma.RoleCreateManyInput[] = [];
  const rolePermissionRows: Prisma.RolePermissionCreateManyInput[] = [];
  for (const tpl of SYSTEM_ROLE_TEMPLATES) {
    const roleId = uuidv7();
    roleIdByName.set(tpl.name, roleId);
    roleRows.push({
      id: roleId,
      tenantId: input.newTenantId,
      name: tpl.name,
      description: tpl.description,
      maxDiscountPercent: tpl.maxDiscountPercent,
      isSystem: true,
    });
    for (const code of tpl.permissionCodes) {
      const permId = permIdByCode.get(code);
      if (!permId) continue;
      rolePermissionRows.push({
        id: uuidv7(),
        tenantId: input.newTenantId,
        roleId,
        permissionId: permId,
      });
    }
  }
  await tx.role.createMany({ data: roleRows });
  await tx.rolePermission.createMany({ data: rolePermissionRows });

  // 3. Re-attach cloned membership role assignments cleanly
  const ownerRoleId = roleIdByName.get("Owner")!;
  const managerRoleId = roleIdByName.get("Manager") ?? ownerRoleId;
  const cashierRoleId = roleIdByName.get("Cashier") ?? ownerRoleId;
  let managerUserId = input.ownerActorId;
  let cashierUserId = input.ownerActorId;

  const assignmentsByOldMembership = new Map<string, PriorRoleAssignmentInfo[]>();
  for (const a of input.priorAssignments) {
    const list = assignmentsByOldMembership.get(a.oldMembershipId) ?? [];
    list.push(a);
    assignmentsByOldMembership.set(a.oldMembershipId, list);
  }

  const assignmentRows: Prisma.MembershipRoleAssignmentCreateManyInput[] = [];
  const dedupe = new Set<string>();
  for (const m of input.clonedMemberships) {
    const priors = assignmentsByOldMembership.get(m.oldMembershipId) ?? [];
    let attachedForMember = 0;

    for (const prior of priors) {
      const resolvedRoleId =
        roleIdByName.get(prior.roleName) ?? (m.isOwner ? ownerRoleId : cashierRoleId);
      const branchId = prior.branchCode ? (branchIdsByCode.get(prior.branchCode) ?? null) : null;
      const key = `${m.newMembershipId}:${resolvedRoleId}:${branchId ?? "ALL"}`;
      if (!dedupe.has(key)) {
        dedupe.add(key);
        assignmentRows.push({
          id: uuidv7(),
          tenantId: input.newTenantId,
          membershipId: m.newMembershipId,
          roleId: resolvedRoleId,
          branchId,
        });
        attachedForMember++;
      }

      if (resolvedRoleId === managerRoleId && managerUserId === input.ownerActorId) {
        managerUserId = m.userId;
      }
      if (resolvedRoleId === cashierRoleId && cashierUserId === input.ownerActorId) {
        cashierUserId = m.userId;
      }
    }

    if (attachedForMember === 0) {
      const fallbackRoleId = m.isOwner ? ownerRoleId : cashierRoleId;
      assignmentRows.push({
        id: uuidv7(),
        tenantId: input.newTenantId,
        membershipId: m.newMembershipId,
        roleId: fallbackRoleId,
        branchId: null,
      });
    }
  }
  if (assignmentRows.length > 0) {
    await tx.membershipRoleAssignment.createMany({ data: assignmentRows });
  }

  // 4. Tenant Settings & Number Sequences
  await tx.setting.createMany({
    data: [
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "finance.currency",
        value: { currency: input.defaultCurrency, scale: input.currencyScale },
        updatedById: input.ownerActorId,
      },
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "inventory.allow_negative_stock",
        value: { enabled: false },
        updatedById: input.ownerActorId,
      },
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "inventory.quantity_scale",
        value: { scale: 2 },
        updatedById: input.ownerActorId,
      },
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "invoices.void_window_hours",
        value: { hours: 24 },
        updatedById: input.ownerActorId,
      },
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "shop.profile",
        value: DUWUN_STAR_DEFAULT_SHOP_PROFILE as unknown as Prisma.InputJsonValue,
        updatedById: input.ownerActorId,
      },
      {
        id: uuidv7(),
        tenantId: input.newTenantId,
        key: "receipt.footer_note",
        value: { text: DUWUN_STAR_DEFAULT_RECEIPT_FOOTER_NOTE },
        updatedById: input.ownerActorId,
      },
    ],
  });

  const sequenceMinimums: Readonly<Record<string, bigint>> =
    input.preset === "FULL_DEMO_DATA"
      ? {
          ADJUSTMENT: 8n,
          PURCHASE: 2n,
          SALE: 5n,
          INVOICE: 5n,
          PAYMENT: 4n,
          RECEIPT: 4n,
          EXPENSE: 3n,
        }
      : {};

  await tx.numberSequence.createMany({
    data: DEFAULT_SEQUENCE_TEMPLATES.map((seq): Prisma.NumberSequenceCreateManyInput => ({
      id: uuidv7(),
      tenantId: input.newTenantId,
      branchId: null,
      entityType: seq.entityType,
      prefix: `${seq.prefix}${yearKey}-`,
      nextValue: sequenceMinimums[seq.entityType] ?? 1n,
      resetPeriod: "YEARLY",
      currentPeriodKey: yearKey,
    })),
  });

  // 5. Bilingual Master Catalog & Walk-In Customer
  const unitIds = new Map<string, string>();
  await tx.unit.createMany({
    data: DUWUN_STAR_UNITS.map((unit): Prisma.UnitCreateManyInput => {
      const id = uuidv7();
      unitIds.set(unit.code, id);
      return {
        id,
        tenantId: input.newTenantId,
        code: unit.code,
        name: unit.name,
        nameSecondary: unit.nameSecondary,
        allowsDecimal: unit.allowsDecimal,
      };
    }),
  });

  const categoryIds = new Map<string, string>();
  await tx.category.createMany({
    data: DUWUN_STAR_CATEGORIES.map((cat): Prisma.CategoryCreateManyInput => {
      const id = uuidv7();
      categoryIds.set(cat.name, id);
      return {
        id,
        tenantId: input.newTenantId,
        parentId: null,
        name: cat.name,
        nameSecondary: cat.nameSecondary,
        isActive: true,
      };
    }),
  });

  const brandIds = new Map<string, string>();
  await tx.brand.createMany({
    data: DUWUN_STAR_BRANDS.map((brand): Prisma.BrandCreateManyInput => {
      const id = uuidv7();
      brandIds.set(brand.name, id);
      return {
        id,
        tenantId: input.newTenantId,
        name: brand.name,
        nameSecondary: brand.nameSecondary,
        isActive: true,
      };
    }),
  });

  const productIds = new Map<string, string>();
  const conversionRows: Prisma.ProductUnitConversionCreateManyInput[] = [];
  await tx.product.createMany({
    data: DUWUN_STAR_PRODUCTS.map((spec): Prisma.ProductCreateManyInput => {
      const id = uuidv7();
      productIds.set(spec.sku, id);
      if (spec.conversion) {
        conversionRows.push({
          id: uuidv7(),
          tenantId: input.newTenantId,
          productId: id,
          unitId: unitIds.get(spec.conversion.unitCode)!,
          factorToBase: spec.conversion.factorToBase,
          defaultUnitPrice: spec.conversion.defaultUnitPrice,
          isDefaultSaleUnit: spec.conversion.isDefaultSaleUnit,
          isDefaultPurchaseUnit: spec.conversion.isDefaultPurchaseUnit,
        });
      }
      return {
        id,
        tenantId: input.newTenantId,
        sku: spec.sku,
        name: spec.name,
        nameSecondary: spec.nameSecondary,
        categoryId: categoryIds.get(spec.categoryName) ?? null,
        brandId: brandIds.get(spec.brandName) ?? null,
        baseUnitId: unitIds.get(spec.baseUnitCode)!,
        defaultSellingPrice: spec.defaultSellingPrice,
        averageCost: "0.0000",
        taxRate: "0.00",
        isTaxExempt: false,
        reorderLevel: spec.reorderLevel,
        isActive: true,
      };
    }),
  });
  if (conversionRows.length > 0) {
    await tx.productUnitConversion.createMany({ data: conversionRows });
  }

  const expenseCategoryIds = new Map<string, string>();
  await tx.expenseCategory.createMany({
    data: DUWUN_STAR_EXPENSE_CATEGORIES.map((expCat): Prisma.ExpenseCategoryCreateManyInput => {
      const id = uuidv7();
      expenseCategoryIds.set(expCat.name, id);
      return {
        id,
        tenantId: input.newTenantId,
        name: expCat.name,
        nameSecondary: expCat.nameSecondary,
        isActive: true,
      };
    }),
  });

  const walkInCustomerId = uuidv7();
  await tx.customer.create({
    data: {
      id: walkInCustomerId,
      tenantId: input.newTenantId,
      code: "WALK-IN",
      name: "လက်လီဝယ်ယူသူ (Walk-In)",
      nameSecondary: "Walk-In Retail Customer",
      isWalkIn: true,
      isActive: true,
    },
  });

  // 6. Optional FULL_DEMO_DATA transactional dataset
  if (input.preset === "FULL_DEMO_DATA") {
    const contractorId = uuidv7();
    await tx.customer.create({
      data: {
        id: contractorId,
        tenantId: input.newTenantId,
        code: "CUST-DW-001",
        name: "ဦးကျော်မင်း (လျှပ်စစ်ကန်ထရိုက်)",
        nameSecondary: "U Kyaw Min Electrical Contractor",
        phone: "09400000001",
        address: "No. 15, Hledan Street, Kamayut, Yangon",
        creditLimit: "3000000.0000",
        isWalkIn: false,
        isActive: true,
      },
    });

    if (input.customerPasscodeHash) {
      const customerUserId = uuidv7();
      await tx.customerUser.create({
        data: {
          id: customerUserId,
          tenantId: input.newTenantId,
          customerId: contractorId,
          phone: "09400000001",
          passcodeHash: input.customerPasscodeHash,
          isActive: true,
        },
      });
      await tx.customerUserPreference.create({
        data: {
          id: uuidv7(),
          tenantId: input.newTenantId,
          customerId: contractorId,
          customerUserId,
          themeMode: "LIGHT",
          locale: "EN",
        },
      });
    }

    const supplierId = uuidv7();
    await tx.supplier.create({
      data: {
        id: supplierId,
        tenantId: input.newTenantId,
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

    // Opening Stock
    const openingTime = daysAgo(8);
    const balances = new Map<string, string>();
    const adjustmentRows: Prisma.StockAdjustmentCreateManyInput[] = [];
    const inventoryRows: Prisma.InventoryCreateManyInput[] = [];
    const openingMovements: Prisma.InventoryMovementCreateManyInput[] = [];

    for (let i = 0; i < DUWUN_STAR_PRODUCTS.length; i++) {
      const spec = DUWUN_STAR_PRODUCTS[i]!;
      const productId = productIds.get(spec.sku)!;
      const adjustmentId = uuidv7();
      balances.set(spec.sku, spec.openingQty);

      adjustmentRows.push({
        id: adjustmentId,
        tenantId: input.newTenantId,
        branchId: mainBranchId,
        productId,
        adjustmentNumber: formatDocNumber("ADJ-", yearKey, i + 1),
        reasonCode: "OPENING",
        quantityDelta: spec.openingQty,
        unitCost: spec.openingUnitCost,
        notes: `Opening stock for ${spec.sku}`,
        approvedById: input.ownerActorId,
        createdById: input.ownerActorId,
        createdAt: openingTime,
      });

      inventoryRows.push({
        id: uuidv7(),
        tenantId: input.newTenantId,
        branchId: mainBranchId,
        productId,
        quantityOnHand: spec.openingQty,
        reservedQuantity: "0.0000",
      });

      openingMovements.push({
        id: uuidv7(),
        tenantId: input.newTenantId,
        branchId: mainBranchId,
        productId,
        movementType: "OPENING_BALANCE",
        quantityDelta: spec.openingQty,
        balanceAfter: spec.openingQty,
        unitCost: spec.openingUnitCost,
        referenceType: "STOCK_ADJUSTMENT",
        referenceId: adjustmentId,
        actorId: input.ownerActorId,
        createdAt: openingTime,
      });
    }

    await tx.stockAdjustment.createMany({ data: adjustmentRows });
    await tx.inventory.createMany({ data: inventoryRows });
    await tx.inventoryMovement.createMany({ data: openingMovements });
    await Promise.all(
      DUWUN_STAR_PRODUCTS.map((spec) =>
        tx.product.update({
          where: { id: productIds.get(spec.sku)! },
          data: { averageCost: spec.openingUnitCost },
        }),
      ),
    );

    // Purchase Order + Partial Supplier Payment
    const purchaseId = uuidv7();
    const poTime = daysAgo(6);
    const cableId = productIds.get("DW-CBL-25")!;
    const ledId = productIds.get("DW-LED-12W")!;

    await tx.purchase.create({
      data: {
        id: purchaseId,
        tenantId: input.newTenantId,
        branchId: mainBranchId,
        supplierId,
        purchaseNumber: formatDocNumber("PO-", yearKey, 1),
        status: "RECEIVED",
        purchasedAt: poTime,
        dueAt: daysFromNow(8),
        receivedAt: poTime,
        receivedById: managerUserId,
        subtotal: "600300.0000",
        discountAmount: "0.0000",
        taxTotal: "0.0000",
        totalAmount: "600300.0000",
        paidAmount: "400000.0000",
        outstandingAmount: "200300.0000",
        notes: "Restock copper cable & 12W LED bulbs",
        createdById: managerUserId,
        createdAt: poTime,
      },
    });
    await tx.purchaseItem.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          purchaseId,
          productId: cableId,
          unitId: unitIds.get("ROLL")!,
          orderedQuantity: "5.0000",
          receivedQuantity: "5.0000",
          conversionFactor: "90.0000",
          baseQuantity: "450.0000",
          unitCost: "85500.0000",
          taxAmount: "0.0000",
          lineTotal: "427500.0000",
        },
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          purchaseId,
          productId: ledId,
          unitId: unitIds.get("BOX")!,
          orderedQuantity: "4.0000",
          receivedQuantity: "4.0000",
          conversionFactor: "12.0000",
          baseQuantity: "48.0000",
          unitCost: "43200.0000",
          taxAmount: "0.0000",
          lineTotal: "172800.0000",
        },
      ],
    });
    await tx.purchasePayment.create({
      data: {
        id: uuidv7(),
        tenantId: input.newTenantId,
        purchaseId,
        supplierId,
        paymentMethod: "BANK_TRANSFER",
        amount: "400000.0000",
        paidAt: poTime,
        referenceNo: "CB-SUP-77102",
        notes: "Partial deposit on goods receipt",
        createdById: managerUserId,
        createdAt: poTime,
      },
    });

    const nextCableBal = roundQuantity(toDecimal(balances.get("DW-CBL-25")!).plus("450"), 4);
    balances.set("DW-CBL-25", nextCableBal);
    const nextLedBal = roundQuantity(toDecimal(balances.get("DW-LED-12W")!).plus("48"), 4);
    balances.set("DW-LED-12W", nextLedBal);

    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          productId: cableId,
        },
      },
      data: { quantityOnHand: nextCableBal },
    });
    await tx.inventory.update({
      where: {
        tenantId_branchId_productId: {
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          productId: ledId,
        },
      },
      data: { quantityOnHand: nextLedBal },
    });
    await tx.inventoryMovement.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          productId: cableId,
          movementType: "PURCHASE_IN",
          quantityDelta: "450.0000",
          balanceAfter: nextCableBal,
          unitCost: "950.0000",
          referenceType: "PURCHASE",
          referenceId: purchaseId,
          actorId: managerUserId,
          createdAt: poTime,
        },
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          productId: ledId,
          movementType: "PURCHASE_IN",
          quantityDelta: "48.0000",
          balanceAfter: nextLedBal,
          unitCost: "3600.0000",
          referenceType: "PURCHASE",
          referenceId: purchaseId,
          actorId: managerUserId,
          createdAt: poTime,
        },
      ],
    });

    // 4 Sales + Invoices + 3 Customer Payments/Receipts
    const refs = {
      tenantId: input.newTenantId,
      mainBranchId,
      unitIds,
      productIds,
    };

    await seedDemoInvoice(tx, refs, balances, {
      saleNumber: formatDocNumber("SAL-", yearKey, 1),
      invoiceNumber: formatDocNumber("INV-", yearKey, 1),
      customerId: walkInCustomerId,
      cashierId: cashierUserId,
      issuedAt: daysAgo(6),
      dueAt: null,
      grandTotal: "81000.0000",
      paidTotal: "81000.0000",
      outstandingAmount: "0.0000",
      notes: "Walk-in retail POS checkout",
      lines: [
        {
          sku: "DW-LED-12W",
          unitCode: "PCS",
          quantity: "10.0000",
          conversionFactor: "1.0000",
          baseQuantity: "10.0000",
          unitPrice: "4800.0000",
          lineTotal: "48000.0000",
        },
        {
          sku: "DW-EXT-05M",
          unitCode: "UNIT",
          quantity: "2.0000",
          conversionFactor: "1.0000",
          baseQuantity: "2.0000",
          unitPrice: "16500.0000",
          lineTotal: "33000.0000",
        },
      ],
      payment: {
        paymentNumber: formatDocNumber("PAY-", yearKey, 1),
        receiptNumber: formatDocNumber("RCP-", yearKey, 1),
        paymentMethod: "CASH",
        amount: "81000.0000",
        paidAt: daysAgo(6),
      },
    });

    const inv2Result = await seedDemoInvoice(tx, refs, balances, {
      saleNumber: formatDocNumber("SAL-", yearKey, 2),
      invoiceNumber: formatDocNumber("INV-", yearKey, 2),
      customerId: contractorId,
      cashierId: cashierUserId,
      issuedAt: daysAgo(5),
      dueAt: daysFromNow(9),
      grandTotal: "397500.0000",
      paidTotal: "250000.0000",
      outstandingAmount: "147500.0000",
      notes: "Contractor bulk wiring & MCB supply (partial AR)",
      lines: [
        {
          sku: "DW-CBL-25",
          unitCode: "ROLL",
          quantity: "3.0000",
          conversionFactor: "90.0000",
          baseQuantity: "270.0000",
          unitPrice: "102000.0000",
          lineTotal: "306000.0000",
        },
        {
          sku: "DW-MCB-32A",
          unitCode: "PCS",
          quantity: "4.0000",
          conversionFactor: "1.0000",
          baseQuantity: "4.0000",
          unitPrice: "18500.0000",
          lineTotal: "74000.0000",
        },
        {
          sku: "DW-CLP-06M",
          unitCode: "BOX",
          quantity: "5.0000",
          conversionFactor: "1.0000",
          baseQuantity: "5.0000",
          unitPrice: "3500.0000",
          lineTotal: "17500.0000",
        },
      ],
      payment: {
        paymentNumber: formatDocNumber("PAY-", yearKey, 2),
        receiptNumber: formatDocNumber("RCP-", yearKey, 2),
        paymentMethod: "BANK_TRANSFER",
        amount: "250000.0000",
        paidAt: daysAgo(3),
        referenceNo: "KBZ-884120",
      },
    });

    await seedDemoInvoice(tx, refs, balances, {
      saleNumber: formatDocNumber("SAL-", yearKey, 3),
      invoiceNumber: formatDocNumber("INV-", yearKey, 3),
      customerId: contractorId,
      cashierId: managerUserId,
      issuedAt: daysAgo(4),
      dueAt: daysAgo(1),
      grandTotal: "142800.0000",
      paidTotal: "0.0000",
      outstandingAmount: "142800.0000",
      notes: "Conduit & wall switches credit delivery",
      lines: [
        {
          sku: "DW-PVC-075",
          unitCode: "BDL",
          quantity: "2.0000",
          conversionFactor: "25.0000",
          baseQuantity: "50.0000",
          unitPrice: "65000.0000",
          lineTotal: "130000.0000",
        },
        {
          sku: "DW-SW-1G",
          unitCode: "PCS",
          quantity: "4.0000",
          conversionFactor: "1.0000",
          baseQuantity: "4.0000",
          unitPrice: "3200.0000",
          lineTotal: "12800.0000",
        },
      ],
    });

    await seedDemoInvoice(tx, refs, balances, {
      saleNumber: formatDocNumber("SAL-", yearKey, 4),
      invoiceNumber: formatDocNumber("INV-", yearKey, 4),
      customerId: walkInCustomerId,
      cashierId: cashierUserId,
      issuedAt: daysAgo(1),
      dueAt: null,
      grandTotal: "82800.0000",
      paidTotal: "82800.0000",
      outstandingAmount: "0.0000",
      notes: "Walk-in cable cut-length & LED purchase",
      lines: [
        {
          sku: "DW-CBL-25",
          unitCode: "MTR",
          quantity: "45.0000",
          conversionFactor: "1.0000",
          baseQuantity: "45.0000",
          unitPrice: "1200.0000",
          lineTotal: "54000.0000",
        },
        {
          sku: "DW-LED-12W",
          unitCode: "PCS",
          quantity: "6.0000",
          conversionFactor: "1.0000",
          baseQuantity: "6.0000",
          unitPrice: "4800.0000",
          lineTotal: "28800.0000",
        },
      ],
      payment: {
        paymentNumber: formatDocNumber("PAY-", yearKey, 3),
        receiptNumber: formatDocNumber("RCP-", yearKey, 3),
        paymentMethod: "CARD",
        amount: "82800.0000",
        paidAt: daysAgo(1),
        referenceNo: "POS-CARD-3092",
      },
    });

    // Loyalty Program + Rules + Account + Earned Lot
    const programId = uuidv7();
    await tx.loyaltyProgram.create({
      data: {
        id: programId,
        tenantId: input.newTenantId,
        name: "Duwun Star Contractor Rewards",
        isActive: true,
        pointsCurrencyRatio: "100.0000",
        expiryDays: 365,
        allowNegativeClawback: false,
      },
    });
    await tx.loyaltyRule.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          programId,
          ruleType: "EARN_ON_PAID",
          minEligibleAmount: "10000.0000",
          pointsPerUnit: "0.0010",
          maxRedeemPercent: "50.00",
          isActive: true,
        },
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          programId,
          ruleType: "REDEEM_VALUE",
          minEligibleAmount: "0.0000",
          pointsPerUnit: "100.0000",
          maxRedeemPercent: "30.00",
          isActive: true,
        },
      ],
    });

    const loyaltyAccountId = uuidv7();
    await tx.loyaltyAccount.create({
      data: {
        id: loyaltyAccountId,
        tenantId: input.newTenantId,
        customerId: contractorId,
        programId,
        currentBalance: "250.0000",
        lifetimeEarned: "250.0000",
        lifetimeRedeemed: "0.0000",
      },
    });

    const earnRefId = inv2Result.paymentId ?? inv2Result.invoiceId;
    const earnTxId = uuidv7();
    const earnAt = daysAgo(3);
    await tx.loyaltyTransaction.create({
      data: {
        id: earnTxId,
        tenantId: input.newTenantId,
        accountId: loyaltyAccountId,
        customerId: contractorId,
        txType: "EARN",
        pointsDelta: "250.0000",
        balanceAfter: "250.0000",
        referenceType: "PAYMENT",
        referenceId: earnRefId,
        notes: "Earned 250 points on contractor AR payment",
        idempotencyKey: `seed-earn-${earnRefId}`,
        createdById: cashierUserId,
        createdAt: earnAt,
      },
    });
    await tx.loyaltyPointLot.create({
      data: {
        id: uuidv7(),
        tenantId: input.newTenantId,
        accountId: loyaltyAccountId,
        earnTransactionId: earnTxId,
        earnedPoints: "250.0000",
        remainingPoints: "250.0000",
        expiresAt: daysFromNow(362),
        createdAt: earnAt,
      },
    });

    // 2 Operating Expenses
    await tx.expense.createMany({
      data: [
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          categoryId: expenseCategoryIds.get("ဆိုင်ခန်းငှားရမ်းခနှင့် မီတာခ")!,
          expenseNumber: formatDocNumber("EXP-", yearKey, 1),
          status: "POSTED",
          amount: "125000.0000",
          incurredAt: daysAgo(5),
          description: "Showroom electricity bill & generator diesel / ဆိုင်ခန်း မီတာခနှင့် မီးစက်ဆီ",
          createdById: managerUserId,
          createdAt: daysAgo(5),
        },
        {
          id: uuidv7(),
          tenantId: input.newTenantId,
          branchId: mainBranchId,
          categoryId: expenseCategoryIds.get("သယ်ယူပို့ဆောင်ရေးနှင့် စက်သုံးဆီ")!,
          expenseNumber: formatDocNumber("EXP-", yearKey, 2),
          status: "POSTED",
          amount: "35000.0000",
          incurredAt: daysAgo(1),
          description: "Contractor site delivery transport / ကန်ထရိုက်ဆိုက် ပစ္စည်းပို့ခ",
          createdById: managerUserId,
          createdAt: daysAgo(1),
        },
      ],
    });
  }

  await tx.auditLog.create({
    data: {
      id: uuidv7(),
      tenantId: input.newTenantId,
      actorId: input.ownerActorId,
      actorType: "SYSTEM",
      action: "WORKSPACE_SEEDED_AFTER_RESET",
      entityType: "TENANT",
      entityId: input.newTenantId,
      oldValues: undefined,
      newValues: {
        oldTenantId: input.oldTenantId,
        preset: input.preset,
      },
      requestId: input.requestId,
    },
  });
}
