import type { ErpDictionary } from "./types";

export const enDictionary: ErpDictionary = {
  common: {
    signOut: "Sign out",
    verifyingSession: "Verifying staff workspace session...",
    allBranches: "All accessible branches",
    allModules: "All Modules",
    searchPlaceholder: "Search...",
    secondaryNameLabel: "Secondary Name (Burmese / English)",
    secondaryNamePlaceholder: "Optional Burmese or English secondary name",
    close: "Close",
    cancel: "Cancel",
    active: "Active",
    inactive: "Inactive",
    switchWorkspace: "Switch Workspace",
    activeWorkspace: "Active Workspace",
    preferencesSyncError: "Failed to save preference",
    dismiss: "Dismiss",
    noData: "No records found.",
  },
  domains: {
    executive: "Executive",
    sales: "Sales & POS",
    supplyChain: "Supply Chain",
    crm: "CRM & Loyalty",
    finance: "Finance & BI",
    admin: "System Administration",
  },
  nav: {
    dashboard: "Dashboard",
    pos: "Point of Sale",
    invoices: "Sales Invoices",
    payments: "Receipts & AR",
    catalog: "Item Master",
    inventory: "Inventory Control",
    purchases: "Purchasing & AP",
    customers: "Customers",
    loyalty: "Loyalty & Rewards",
    expenses: "Operating Expenses",
    reports: "Financial Reports",
    branches: "Branches & Locations",
    users: "Users & Access",
    imports: "Data Migration",
    settings: "System Settings",
    auditLogs: "Audit Trail",
  },
  pages: {
    dashboard: {
      title: "Executive Dashboard",
      subtitle:
        "Real-time commercial, inventory WAC, cash collection, and operational ERP telemetry.",
    },
    pos: {
      title: "Point of Sale (POS)",
      subtitle:
        "Flexible unit selling prices, server-verified discount ceilings (OBD-07), split-tender payments, and atomic stock deduction.",
    },
    invoices: {
      title: "Sales Invoices & Returns",
      subtitle:
        "Immutable finalized invoices (INV-YYYY-XXXXX), draft creation/finalization, unpaid void reversals, and credit-note sales returns (OBD-06).",
    },
    payments: {
      title: "Customer Receipts & Payments",
      subtitle:
        "Collect AR settlements across multiple invoices (N:M), manage store overpayments, and print immutable receipts (PAY / RCP).",
    },
    catalog: {
      title: "Product Master & Units",
      subtitle:
        "Configure bilingual products, measurement units, unit conversions, categories, and brands.",
    },
    inventory: {
      title: "Inventory Control & Stock Ledger",
      subtitle:
        "Monitor branch balances, record opening stock or manual adjustments, and audit immutable stock ledger movements.",
    },
    purchases: {
      title: "Procurement, Goods Receipts & Suppliers",
      subtitle:
        "Manage suppliers, create draft purchase orders, receive stock into inventory, and settle supplier payables.",
    },
    customers: {
      title: "Customer Directory & Credit",
      subtitle:
        "Manage credit customers, open AR balances, store credit notes, and Mobile App Customer Portal credentials (Phone + Passcode per OBD-05).",
    },
    loyalty: {
      title: "Loyalty Programs & Point Ledger",
      subtitle:
        "Configure redemption ratios, point expiration, OBD-08 return clawback rules, and audit customer point ledgers.",
    },
    expenses: {
      title: "Operating Expenses",
      subtitle:
        "Record immutable branch-scoped operating expenses, attach verified supplier bills or receipts, manage expense categories, and perform auditable voids.",
    },
    reports: {
      title: "Financial & Operational Reports",
      subtitle:
        "Server-computed exact decimal financial, inventory WAC, AR/AP aging, operating expense, and loyalty liability reports.",
    },
    branches: {
      title: "Branches & Warehouses",
      subtitle: "Shop locations and warehouses managed under tenant row-level isolation.",
    },
    users: {
      title: "Users, Roles & Access Control",
      subtitle:
        "Onboard new staff accounts, dispatch consent-based invitations, and manage tenant access.",
    },
    imports: {
      title: "Data Migration & Bulk Imports",
      subtitle:
        "Validate and commit .xlsx / UTF-8 .csv spreadsheets (including bilingual name_secondary columns) or migrate historical paper invoices without deducting live stock.",
    },
    settings: {
      title: "System Configuration & Workspaces",
      subtitle:
        "Manage personal ERP preferences, switch between isolated workspaces, configure tenant currency/tax & numbering policies, and inspect RBAC ceilings.",
    },
    auditLogs: {
      title: "Security Audit Trail",
      subtitle:
        "Inspect append-only tenant audit events with request correlation IDs and serialized before/after state diffs.",
    },
  },
  shell: {
    primaryNavLabel: "Primary ERP Navigation",
    breadcrumbsLabel: "Breadcrumbs",
    collapseSidebar: "Collapse sidebar",
    expandSidebar: "Expand sidebar",
    commandPaletteButton: "Quick Command (⌘K)",
    commandPaletteTitle: "ERP Command Palette",
    commandPalettePlaceholder: "Search modules, layouts, themes, languages, or workspaces...",
    commandPaletteEmpty: "No matching modules or commands.",
    commandPaletteHint: "Use ↑ ↓ arrows to navigate, Enter to run, Esc to close.",
    layoutLabel: "Layout",
    layoutOptions: {
      DRAWER: "Drawer",
      TOP_MENU: "Top Menu",
      TILES: "Tiles",
    },
    themeLabel: "Theme",
    themeOptions: {
      LIGHT: "Light",
      DARK: "Dark",
      SYSTEM: "System",
    },
    localeLabel: "Language",
    workspaceSwitcherLabel: "Workspace",
    banners: {
      LIVE: "Production (Live)",
      UAT: "UAT SANDBOX — Test data only; changes do not affect Live Production",
      DEMO: "DEMO WORKSPACE — Sample Duwun Star dataset",
      resetDemoButton: "Reset Demo Data",
      resetUatButton: "Reset UAT Data",
    },
  },
  dashboard: {
    range7d: "7D",
    range30d: "30D",
    rangeMtd: "MTD",
    branchFilter: "Branch scope",
    kpis: {
      netSales: "Net Sales Revenue",
      collectedPayments: "Collected Receipts",
      outstandingAr: "Outstanding AR",
      operatingExpenses: "Operating Expenses",
      inventoryWacValue: "Inventory Value (WAC)",
      grossMargin: "Estimated Gross Margin",
      outstandingAp: "Outstanding AP",
      lowStockAlerts: "Low Stock Alerts",
      pendingPurchases: "Pending POs",
      overdueInvoices: "overdue",
      invoicesCountSuffix: "invoices",
    },
    sections: {
      dailyTrendTitle: "Daily Sales vs. Expenses Trend",
      dailyTrendDesc: "Daily net sales revenue compared against posted operating spend.",
      paymentMixTitle: "Payment Method Mix",
      paymentMixDesc: "Collected customer tenders grouped by method.",
      topProductsTitle: "Top Selling Bilingual Products",
      lowStockTitle: "Low-Stock Reorder Alerts",
      recentInvoicesTitle: "Recent Finalized Invoices",
      quickLaunchpadTitle: "Quick Operational Launchpad",
      quickLaunchpadDesc: "Jump straight into the operational modules authorized for your role.",
      moduleTilesTitle: "ERP Module Launchpad",
      moduleTilesDesc: "Categorized enterprise modules organized across 6 ERP domains.",
      roleSafeNotice:
        "Executive financial KPIs require reports.read permission. Your permitted operational modules are ready below.",
      viewAllInvoices: "View all invoices",
      viewInventory: "Inspect inventory",
      salesLegend: "Net Sales",
      expensesLegend: "Expenses",
    },
  },
  settings: {
    personalPreferencesTitle: "My Personal ERP Preferences",
    personalPreferencesDesc:
      "Persisted per staff user in PostgreSQL so your layout, theme, density, and language follow you across browsers and devices.",
    navigationLayoutLabel: "Navigation Shell Layout",
    themeModeLabel: "Theme Mode",
    languageLabel: "Interface Language",
    tableDensityLabel: "Data Grid Density",
    densityOptions: {
      COMFORTABLE: "Comfortable",
      COMPACT: "Compact",
    },
    defaultWorkspaceLabel: "Default Login Workspace Mode",
    sidebarCollapsedLabel: "Keep left Drawer sidebar collapsed by default",
    savingPreferences: "Saving preferences...",
    preferencesSaved: "Synced with server",
    workspacesTitle: "Environment Workspaces & Demo Reset",
    workspacesDesc:
      "Switch cleanly across PostgreSQL-isolated LIVE, UAT, and DEMO workspaces without ever mixing production ledgers.",
    workspaceModeLive: "Production (Live)",
    workspaceModeUat: "UAT Sandbox",
    workspaceModeDemo: "Demo Data",
    resetSectionTitle: "Immutable Workspace Reset",
    liveResetBlockedNotice: "Demo/UAT reset is strictly disabled in Production (LIVE) workspaces.",
    resetDemoTrigger: "Reset Demo Workspace Data",
    resetUatTrigger: "Reset UAT Workspace Data",
    resetModalTitleDemo: "Reset Demo Workspace (Immutable Rotation)",
    resetModalTitleUat: "Reset UAT Sandbox (Immutable Rotation)",
    resetModalDesc:
      "Archives the retired sandbox tenant, provisions a clean replacement workspace with fresh sample data, and rotates your session.",
    resetPresetLabel: "Seed Preset",
    presetFullDemo: "FULL_DEMO_DATA — Full Duwun Star electrical catalog & sample transactions",
    presetCleanMaster: "CLEAN_MASTER_ONLY — Base units, roles & chart structure only",
    resetPhraseLabel: "Type confirmation phrase exactly",
    resetSubmitButton: "Confirm & Rotate Workspace",
    resetSuccessMessage: "Workspace rotated cleanly and session refreshed.",
    tenantConfigRestrictedNote:
      "Tenant fiscal settings, sequences, and RBAC inspection require settings.read or roles.read permission.",
  },
};
