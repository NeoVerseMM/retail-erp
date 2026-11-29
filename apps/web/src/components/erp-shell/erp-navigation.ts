import {
  Banknote,
  BarChart3,
  Boxes,
  Building2,
  ClipboardList,
  CreditCard,
  FileSpreadsheet,
  Gift,
  LayoutDashboard,
  Package,
  Palette,
  Receipt,
  Settings,
  ShieldCheck,
  ShoppingCart,
  Truck,
  UserCircle,
  Users,
  Wallet,
  type LucideIcon,
} from "lucide-react";
import type { DomainKey, ModuleKey } from "@/i18n/types";

export interface ErpModuleDefinition {
  readonly key: ModuleKey;
  readonly href: string;
  readonly domain: DomainKey;
  readonly icon: LucideIcon;
  readonly isAllowed: (hasPermission: (code: string) => boolean) => boolean;
}

export const ERP_DOMAIN_ORDER: readonly DomainKey[] = [
  "executive",
  "sales",
  "supplyChain",
  "crm",
  "finance",
  "admin",
];

export const ERP_MODULES: readonly ErpModuleDefinition[] = [
  {
    key: "dashboard",
    href: "/admin",
    domain: "executive",
    icon: LayoutDashboard,
    isAllowed: () => true,
  },
  {
    key: "pos",
    href: "/admin/pos",
    domain: "sales",
    icon: ShoppingCart,
    isAllowed: (hasPermission) => hasPermission("sales.create"),
  },
  {
    key: "cash",
    href: "/admin/cash",
    domain: "sales",
    icon: Banknote,
    isAllowed: (hasPermission) =>
      hasPermission("cash.session.operate") ||
      hasPermission("cash.session.view_all") ||
      hasPermission("cash.session.review") ||
      hasPermission("cash.closing.confirm") ||
      hasPermission("cash.closing.reopen") ||
      hasPermission("cash.settings.manage") ||
      hasPermission("pos.terminals.manage"),
  },
  {
    key: "invoices",
    href: "/admin/invoices",
    domain: "sales",
    icon: Receipt,
    isAllowed: (hasPermission) => hasPermission("invoices.read"),
  },
  {
    key: "payments",
    href: "/admin/payments",
    domain: "sales",
    icon: CreditCard,
    isAllowed: (hasPermission) => hasPermission("receipts.read"),
  },
  {
    key: "catalog",
    href: "/admin/catalog",
    domain: "supplyChain",
    icon: Package,
    isAllowed: (hasPermission) => hasPermission("products.read"),
  },
  {
    key: "inventory",
    href: "/admin/inventory",
    domain: "supplyChain",
    icon: Boxes,
    isAllowed: (hasPermission) => hasPermission("inventory.read"),
  },
  {
    key: "purchases",
    href: "/admin/purchases",
    domain: "supplyChain",
    icon: Truck,
    isAllowed: (hasPermission) => hasPermission("purchases.read"),
  },
  {
    key: "customers",
    href: "/admin/customers",
    domain: "crm",
    icon: Users,
    isAllowed: (hasPermission) => hasPermission("customers.read"),
  },
  {
    key: "loyalty",
    href: "/admin/loyalty",
    domain: "crm",
    icon: Gift,
    isAllowed: (hasPermission) => hasPermission("customers.read"),
  },
  {
    key: "expenses",
    href: "/admin/expenses",
    domain: "finance",
    icon: Wallet,
    isAllowed: (hasPermission) => hasPermission("expenses.write") || hasPermission("reports.read"),
  },
  {
    key: "reports",
    href: "/admin/reports",
    domain: "finance",
    icon: BarChart3,
    isAllowed: (hasPermission) => hasPermission("reports.read"),
  },
  {
    key: "branches",
    href: "/admin/branches",
    domain: "admin",
    icon: Building2,
    isAllowed: (hasPermission) => hasPermission("branches.read"),
  },
  {
    key: "users",
    href: "/admin/users",
    domain: "admin",
    icon: ShieldCheck,
    isAllowed: (hasPermission) => hasPermission("users.read") || hasPermission("roles.read"),
  },
  {
    key: "imports",
    href: "/admin/imports",
    domain: "admin",
    icon: FileSpreadsheet,
    isAllowed: (hasPermission) =>
      hasPermission("settings.read") || hasPermission("invoices.finalize"),
  },
  {
    key: "settings",
    href: "/admin/settings",
    domain: "admin",
    icon: Settings,
    // Always visible so every authenticated staff member can configure personal preferences.
    isAllowed: () => true,
  },
  {
    key: "designSystem",
    href: "/admin/design-system",
    domain: "admin",
    icon: Palette,
    isAllowed: (hasPermission) => hasPermission("settings.read"),
  },
  {
    key: "profile",
    href: "/admin/profile",
    domain: "admin",
    icon: UserCircle,
    // Always visible so owners, managers, and cashiers can manage profile & password security.
    isAllowed: () => true,
  },
  {
    key: "auditLogs",
    href: "/admin/audit-logs",
    domain: "admin",
    icon: ClipboardList,
    isAllowed: (hasPermission) => hasPermission("audit_logs.read"),
  },
];

export interface ErpDomainGroup {
  readonly domain: DomainKey;
  readonly modules: readonly ErpModuleDefinition[];
}

export function getVisibleModules(
  hasPermission: (code: string) => boolean,
): readonly ErpModuleDefinition[] {
  return ERP_MODULES.filter((mod) => mod.isAllowed(hasPermission));
}

export function getVisibleDomainGroups(
  hasPermission: (code: string) => boolean,
): readonly ErpDomainGroup[] {
  const visible = getVisibleModules(hasPermission);
  return ERP_DOMAIN_ORDER.map((domain) => ({
    domain,
    modules: visible.filter((mod) => mod.domain === domain),
  })).filter((group) => group.modules.length > 0);
}

export function findModuleByPathname(pathname: string): ErpModuleDefinition {
  const exact = ERP_MODULES.find((mod) => mod.href === pathname);
  if (exact) {
    return exact;
  }
  const nested = ERP_MODULES.filter((mod) => mod.href !== "/admin").find((mod) =>
    pathname.startsWith(`${mod.href}/`),
  );
  return nested ?? ERP_MODULES[0]!;
}
