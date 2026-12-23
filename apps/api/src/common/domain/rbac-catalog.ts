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
    code: "inventory.adjust.approve",
    module: "inventory",
    description: "Approve or reject stock adjustments and stock counts",
  },
  {
    code: "inventory.count",
    module: "inventory",
    description: "Enter physical stock count quantities",
  },
  {
    code: "inventory.count.manage",
    module: "inventory",
    description: "Create, manage, and request recounts on stock count sessions",
  },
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
  {
    code: "purchases.approve",
    module: "purchases",
    description: "Approve purchase orders prior to receiving",
  },
  {
    code: "suppliers.payments.write",
    module: "purchases",
    description: "Record and allocate supplier payments",
  },
  { code: "customers.read", module: "customers", description: "View customers and balances" },
  {
    code: "customers.write",
    module: "customers",
    description: "Create and manage customers and portal access",
  },
  {
    code: "customers.credit.override",
    module: "customers",
    description: "Authorize sales exceeding customer credit limit",
  },
  { code: "sales.create", module: "sales", description: "Create POS and backoffice sales" },
  {
    code: "sales.discount.override",
    module: "sales",
    description: "Authorize discounts exceeding cashier ceiling",
  },
  {
    code: "pos.terminals.manage",
    module: "pos",
    description: "Register and revoke counter POS terminals",
  },
  {
    code: "cash.session.operate",
    module: "cash",
    description: "Open and close own cashier session, record cash drops and other cash-in",
  },
  {
    code: "cash.session.view_all",
    module: "cash",
    description: "View all branch cashier sessions and counts",
  },
  {
    code: "cash.session.review",
    module: "cash",
    description: "Review closed cashier sessions and submit closing corrections",
  },
  {
    code: "cash.settings.manage",
    module: "cash",
    description: "Configure cash denominations and cash drawers",
  },
  {
    code: "cash.closing.confirm",
    module: "cash",
    description: "Confirm daily shop closing reconciliation",
  },
  {
    code: "cash.closing.reopen",
    module: "cash",
    description: "Reopen a confirmed daily shop closing",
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
  {
    code: "invoices.void",
    module: "invoices",
    description: "Void invoices and approve sales returns/refunds",
  },
  { code: "payments.write", module: "payments", description: "Record and allocate payments" },
  {
    code: "payments.reverse",
    module: "payments",
    description: "Reverse posted customer payments",
  },
  { code: "receipts.read", module: "receipts", description: "View and print payment receipts" },
  {
    code: "receipts.reprint",
    module: "receipts",
    description: "Reprint finalized receipts and invoices",
  },
  {
    code: "loyalty.manage",
    module: "loyalty",
    description: "Configure loyalty rules and adjustments",
  },
  { code: "expenses.write", module: "expenses", description: "Record shop operating expenses" },
  { code: "reports.read", module: "reports", description: "Access business financial reports" },
  {
    code: "accounting.read",
    module: "accounting",
    description: "View chart of accounts, journal entries, and statutory financial statements",
  },
  {
    code: "accounting.write",
    module: "accounting",
    description: "Manage chart of accounts and post or reverse manual journal entries",
  },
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
      (item) =>
        item.code !== "roles.write" &&
        item.code !== "settings.write" &&
        item.code !== "pos.terminals.manage" &&
        item.code !== "accounting.write",
    ).map((item) => item.code),
  },
  {
    name: "Cashier",
    description:
      "Senior staff / cashier: POS checkout, customer lookup, payments, cash session, counts, and expenses",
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
      "cash.session.operate",
      "inventory.count",
      "expenses.write",
    ],
  },
  {
    name: "Sales Staff",
    description:
      "Junior sales staff: product lookup, cart preparation, and physical stock counting",
    maxDiscountPercent: "0.00",
    permissionCodes: [
      "branches.read",
      "products.read",
      "inventory.read",
      "customers.read",
      "sales.create",
      "inventory.count",
    ],
  },
  {
    name: "System Administrator",
    description:
      "Technical administration: users, roles, branches, settings, terminals, and cash setup",
    maxDiscountPercent: "0.00",
    permissionCodes: [
      "branches.read",
      "branches.write",
      "users.read",
      "users.write",
      "roles.read",
      "roles.write",
      "settings.read",
      "settings.write",
      "audit_logs.read",
      "pos.terminals.manage",
      "cash.settings.manage",
      "products.read",
    ],
  },
] as const;

export const POS_PIN_ALLOWED_PERMISSIONS: readonly string[] = [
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
  "cash.session.operate",
  "inventory.count",
  "expenses.write",
] as const;

export const POS_PIN_ALLOWED_PERMISSION_SET = new Set<string>(POS_PIN_ALLOWED_PERMISSIONS);

export interface RbacBackfillRule {
  readonly id: string;
  readonly grant: string;
  readonly toRolesHaving?: string;
  readonly systemRoleNameOnly?: string;
}

export const RBAC_BACKFILL_RULES: readonly RbacBackfillRule[] = [
  {
    id: "20261126_payments_reverse_from_invoices_void",
    grant: "payments.reverse",
    toRolesHaving: "invoices.void",
  },
  {
    id: "20261126_suppliers_payments_write_from_purchases_write",
    grant: "suppliers.payments.write",
    toRolesHaving: "purchases.write",
  },
  {
    id: "20261126_cash_session_operate_from_payments_write",
    grant: "cash.session.operate",
    toRolesHaving: "payments.write",
  },
  {
    id: "20261126_inventory_count_from_inventory_adjust",
    grant: "inventory.count",
    toRolesHaving: "inventory.adjust",
  },
  {
    id: "20261126_inventory_count_manage_from_inventory_adjust",
    grant: "inventory.count.manage",
    toRolesHaving: "inventory.adjust",
  },
  {
    id: "20261126_inventory_adjust_approve_for_manager",
    grant: "inventory.adjust.approve",
    toRolesHaving: "inventory.adjust",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_receipts_reprint_for_manager",
    grant: "receipts.reprint",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_cash_session_review_for_manager",
    grant: "cash.session.review",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_cash_session_view_all_for_manager",
    grant: "cash.session.view_all",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_cash_closing_confirm_for_manager",
    grant: "cash.closing.confirm",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_customers_credit_override_for_manager",
    grant: "customers.credit.override",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261126_purchases_approve_for_manager",
    grant: "purchases.approve",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261127_cash_closing_reopen_for_manager",
    grant: "cash.closing.reopen",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261127_cash_settings_manage_for_manager",
    grant: "cash.settings.manage",
    systemRoleNameOnly: "Manager",
  },
  {
    id: "20261223_accounting_read_for_manager",
    grant: "accounting.read",
    systemRoleNameOnly: "Manager",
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
  { entityType: "RETURN", prefix: "SR-" },
  { entityType: "ADJUSTMENT", prefix: "ADJ-" },
  { entityType: "EXPENSE", prefix: "EXP-" },
  { entityType: "CASHIER_SESSION", prefix: "CS-" },
  { entityType: "DAILY_CLOSING", prefix: "DC-" },
  { entityType: "STOCK_COUNT", prefix: "SC-" },
  { entityType: "SUPPLIER_PAYMENT", prefix: "SPAY-" },
  { entityType: "JOURNAL_ENTRY", prefix: "JE-" },
] as const;

export interface DefaultUnitTemplate {
  readonly code: string;
  readonly name: string;
  readonly allowsDecimal: boolean;
}

export const DEFAULT_UNIT_TEMPLATES: readonly DefaultUnitTemplate[] = [
  { code: "PCS", name: "Piece", allowsDecimal: false },
  { code: "MTR", name: "Meter", allowsDecimal: true },
  { code: "YRD", name: "Yard", allowsDecimal: true },
  { code: "ROLL", name: "Roll", allowsDecimal: false },
  { code: "BOX", name: "Box", allowsDecimal: false },
  { code: "PKT", name: "Packet", allowsDecimal: false },
] as const;
