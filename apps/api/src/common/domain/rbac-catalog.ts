export interface PermissionDefinition {
  readonly code: string;
  readonly module: string;
  readonly description: string;
}

export const CORE_PERMISSION_CATALOG: readonly PermissionDefinition[] = [
  { code: "branches.read", module: "branches", description: "View shop branches" },
  { code: "branches.write", module: "branches", description: "Create and update shop branches" },
  { code: "users.read", module: "users", description: "View tenant staff memberships" },
  { code: "users.write", module: "users", description: "Invite and manage staff memberships" },
  { code: "roles.read", module: "roles", description: "View roles and permissions" },
  { code: "roles.write", module: "roles", description: "Create and modify tenant roles" },
  { code: "settings.read", module: "settings", description: "View tenant settings and sequences" },
  {
    code: "settings.write",
    module: "settings",
    description: "Update tenant settings and sequences",
  },
  {
    code: "audit_logs.read",
    module: "audit-logs",
    description: "View immutable tenant audit logs",
  },
  { code: "products.read", module: "products", description: "View catalog products and units" },
  { code: "products.write", module: "products", description: "Create and update catalog products" },
  { code: "inventory.read", module: "inventory", description: "View stock levels and movements" },
  { code: "inventory.adjust", module: "inventory", description: "Submit manual stock adjustments" },
  {
    code: "purchases.read",
    module: "purchases",
    description: "View suppliers and purchase orders",
  },
  {
    code: "purchases.write",
    module: "purchases",
    description: "Create and receive purchase orders",
  },
  { code: "customers.read", module: "customers", description: "View customers and balances" },
  {
    code: "customers.write",
    module: "customers",
    description: "Create and manage customers and portal access",
  },
  { code: "sales.create", module: "sales", description: "Create POS and backoffice sales" },
  {
    code: "sales.discount.override",
    module: "sales",
    description: "Authorize discounts exceeding cashier ceiling",
  },
  {
    code: "invoices.read",
    module: "invoices",
    description: "View finalized and historical invoices",
  },
  {
    code: "invoices.finalize",
    module: "invoices",
    description: "Finalize draft invoices and migrate historical records",
  },
  { code: "invoices.void", module: "invoices", description: "Void eligible unpaid invoices" },
  { code: "payments.write", module: "payments", description: "Record and allocate payments" },
  { code: "receipts.read", module: "receipts", description: "View and print payment receipts" },
  {
    code: "loyalty.manage",
    module: "loyalty",
    description: "Configure loyalty rules and adjustments",
  },
  { code: "expenses.write", module: "expenses", description: "Record shop operating expenses" },
  { code: "reports.read", module: "reports", description: "Access business financial reports" },
] as const;

export interface SystemRoleTemplate {
  readonly name: string;
  readonly description: string;
  readonly maxDiscountPercent: string;
  readonly permissionCodes: readonly string[];
}

export const SYSTEM_ROLE_TEMPLATES: readonly SystemRoleTemplate[] = [
  {
    name: "Owner",
    description: "Full administrative access across all branches and settings",
    maxDiscountPercent: "100.00",
    permissionCodes: CORE_PERMISSION_CATALOG.map((item) => item.code),
  },
  {
    name: "Manager",
    description: "Store operations, inventory, purchases, reports, and discount overrides",
    maxDiscountPercent: "25.00",
    permissionCodes: CORE_PERMISSION_CATALOG.filter(
      (item) => item.code !== "roles.write" && item.code !== "settings.write",
    ).map((item) => item.code),
  },
  {
    name: "Cashier",
    description: "POS checkout, customer lookup, payments, and receipts within discount ceiling",
    maxDiscountPercent: "5.00",
    permissionCodes: [
      "branches.read",
      "products.read",
      "inventory.read",
      "customers.read",
      "customers.write",
      "sales.create",
      "invoices.read",
      "invoices.finalize",
      "payments.write",
      "receipts.read",
    ],
  },
] as const;

export const DEFAULT_SEQUENCE_TEMPLATES = [
  { entityType: "INVOICE", prefix: "INV-" },
  { entityType: "RECEIPT", prefix: "RCP-" },
  { entityType: "PAYMENT", prefix: "PAY-" },
  { entityType: "SALE", prefix: "SAL-" },
  { entityType: "PURCHASE", prefix: "PO-" },
  { entityType: "GOODS_RECEIPT", prefix: "GRN-" },
  { entityType: "SUPPLIER_INVOICE", prefix: "SINV-" },
  { entityType: "PURCHASE_RETURN", prefix: "PRET-" },
  { entityType: "RETURN", prefix: "RET-" },
  { entityType: "ADJUSTMENT", prefix: "ADJ-" },
  { entityType: "EXPENSE", prefix: "EXP-" },
] as const;

export interface DefaultUnitTemplate {
  readonly code: string;
  readonly name: string;
  readonly allowsDecimal: boolean;
}

export const DEFAULT_UNIT_TEMPLATES: readonly DefaultUnitTemplate[] = [
  { code: "PCS", name: "Piece", allowsDecimal: false },
  { code: "MTR", name: "Meter", allowsDecimal: true },
  { code: "ROLL", name: "Roll", allowsDecimal: false },
  { code: "BOX", name: "Box", allowsDecimal: false },
  { code: "PKT", name: "Packet", allowsDecimal: false },
] as const;
