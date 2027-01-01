import {
  Banknote,
  BarChart3,
  BookOpen,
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
    isAllowed: (hasPermission) => hasPermission("loyalty.manage") || hasPermission("reports.read"),
  },
  {
    key: "expenses",
    href: "/admin/expenses",
    domain: "finance",
    icon: Wallet,
    isAllowed: (hasPermission) => hasPermission("expenses.write") || hasPermission("reports.read"),
  },
  {
    key: "accounting",
    href: "/admin/accounting",
    domain: "finance",
    icon: BookOpen,
    isAllowed: (hasPermission) => hasPermission("accounting.read"),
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
    isAllowed: (hasPermission) =>
      hasPermission("branches.write") ||
      hasPermission("settings.read") ||
      hasPermission("users.read"),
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
    isAllowed: (hasPermission) => hasPermission("settings.read") || hasPermission("products.write"),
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

export type StaffSessionKind = "PASSWORD" | "POS_PIN";

export interface NavigationVisibilityOptions {
  readonly sessionKind?: StaffSessionKind | null;
}

export const DISALLOWED_POS_PIN_ROUTE_PREFIXES = [
  "/admin/accounting",
  "/admin/branches",
  "/admin/users",
  "/admin/roles",
  "/admin/imports",
  "/admin/settings",
  "/admin/design-system",
  "/admin/profile",
  "/admin/audit-logs",
] as const;

/**
 * Confines shared-tablet `POS_PIN` sessions strictly to counter operational modules,
 * blocking back-office administration, RBAC, imports, audit logs, tenant settings, and
 * personal account/password/MFA routes even if the staff member holds manager/owner roles.
 */
export function isPathnameAllowedForPosPin(rawPathname: string): boolean {
  let normalized = rawPathname.trim();
  if (!normalized || /[\\\r\n\t]/.test(normalized)) {
    return false;
  }
  try {
    const parsed = new URL(normalized, "http://localhost");
    if (parsed.origin !== "http://localhost") {
      return false;
    }
    normalized = parsed.pathname;
  } catch {
    return false;
  }

  for (const prefix of DISALLOWED_POS_PIN_ROUTE_PREFIXES) {
    if (normalized === prefix || normalized.startsWith(`${prefix}/`)) {
      return false;
    }
  }
  return normalized === "/admin" || normalized.startsWith("/admin/");
}

export function resolvePosPinFallbackRoute(
  hasPermission: (code: string) => boolean,
): "/admin/pos" | "/counter" {
  return hasPermission("sales.create") ? "/admin/pos" : "/counter";
}

export function getVisibleModules(
  hasPermission: (code: string) => boolean,
  options?: NavigationVisibilityOptions,
): readonly ErpModuleDefinition[] {
  const isPinSession = options?.sessionKind === "POS_PIN";
  return ERP_MODULES.filter((mod) => {
    if (isPinSession && !isPathnameAllowedForPosPin(mod.href)) {
      return false;
    }
    return mod.isAllowed(hasPermission);
  });
}

export function getVisibleDomainGroups(
  hasPermission: (code: string) => boolean,
  options?: NavigationVisibilityOptions,
): readonly ErpDomainGroup[] {
  const visible = getVisibleModules(hasPermission, options);
  return ERP_DOMAIN_ORDER.map((domain) => ({
    domain,
    modules: visible.filter((mod) => mod.domain === domain),
  })).filter((group) => group.modules.length > 0);
}

export type SidebarClusterKey = "dailySales" | "inventorySupply" | "peopleFinance";

export interface SidebarClusterGroup {
  readonly key: SidebarClusterKey;
  readonly modules: readonly ErpModuleDefinition[];
}

export interface SidebarNavigationModel {
  readonly pinnedTop: readonly ErpModuleDefinition[];
  readonly clusters: readonly SidebarClusterGroup[];
  readonly adminModules: readonly ErpModuleDefinition[];
}

const PINNED_TOP_KEYS: readonly ModuleKey[] = ["dashboard", "pos"];

const SIDEBAR_CLUSTER_LAYOUT: readonly {
  readonly key: SidebarClusterKey;
  readonly moduleKeys: readonly ModuleKey[];
}[] = [
  {
    key: "dailySales",
    moduleKeys: ["invoices", "payments", "cash"],
  },
  {
    key: "inventorySupply",
    moduleKeys: ["catalog", "inventory", "purchases"],
  },
  {
    key: "peopleFinance",
    moduleKeys: ["customers", "loyalty", "expenses", "accounting", "reports"],
  },
];

/**
 * Streamlined 3-cluster sidebar hierarchy (Shopify Polaris / Stripe pattern):
 * Pinned Home + POS Counter on top, 3 focused operational clusters, and a
 * collapsible Settings & Staff admin group at the bottom so all daily screens
 * remain reachable without vertical scrolling on 1280×800 displays.
 */
export function getSidebarNavigationModel(
  hasPermission: (code: string) => boolean,
  options?: NavigationVisibilityOptions,
): SidebarNavigationModel {
  const visible = getVisibleModules(hasPermission, options);
  const byKey = new Map(visible.map((mod) => [mod.key, mod]));

  const pinnedTop = PINNED_TOP_KEYS.map((key) => byKey.get(key)).filter(
    (mod): mod is ErpModuleDefinition => Boolean(mod),
  );

  const clusters = SIDEBAR_CLUSTER_LAYOUT.map((cluster) => ({
    key: cluster.key,
    modules: cluster.moduleKeys
      .map((key) => byKey.get(key))
      .filter((mod): mod is ErpModuleDefinition => Boolean(mod)),
  })).filter((cluster) => cluster.modules.length > 0);

  const adminModules = visible.filter((mod) => mod.domain === "admin");

  return { pinnedTop, clusters, adminModules };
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
