export type ModuleKey =
  | "dashboard"
  | "pos"
  | "invoices"
  | "payments"
  | "catalog"
  | "inventory"
  | "purchases"
  | "customers"
  | "loyalty"
  | "expenses"
  | "reports"
  | "branches"
  | "users"
  | "imports"
  | "settings"
  | "auditLogs";

export type DomainKey = "executive" | "sales" | "supplyChain" | "crm" | "finance" | "admin";

export interface ErpDictionary {
  readonly common: {
    readonly signOut: string;
    readonly verifyingSession: string;
    readonly allBranches: string;
    readonly allModules: string;
    readonly searchPlaceholder: string;
    readonly secondaryNameLabel: string;
    readonly secondaryNamePlaceholder: string;
    readonly close: string;
    readonly cancel: string;
    readonly active: string;
    readonly inactive: string;
    readonly switchWorkspace: string;
    readonly activeWorkspace: string;
    readonly preferencesSyncError: string;
    readonly dismiss: string;
    readonly noData: string;
  };
  readonly domains: Record<DomainKey, string>;
  readonly nav: Record<ModuleKey, string>;
  readonly pages: {
    readonly [K in ModuleKey]: {
      readonly title: string;
      readonly subtitle: string;
    };
  };
  readonly shell: {
    readonly primaryNavLabel: string;
    readonly breadcrumbsLabel: string;
    readonly collapseSidebar: string;
    readonly expandSidebar: string;
    readonly commandPaletteButton: string;
    readonly commandPaletteTitle: string;
    readonly commandPalettePlaceholder: string;
    readonly commandPaletteEmpty: string;
    readonly commandPaletteHint: string;
    readonly layoutLabel: string;
    readonly layoutOptions: {
      readonly DRAWER: string;
      readonly TOP_MENU: string;
      readonly TILES: string;
    };
    readonly themeLabel: string;
    readonly themeOptions: {
      readonly LIGHT: string;
      readonly DARK: string;
      readonly SYSTEM: string;
    };
    readonly localeLabel: string;
    readonly workspaceSwitcherLabel: string;
    readonly banners: {
      readonly LIVE: string;
      readonly UAT: string;
      readonly DEMO: string;
      readonly resetDemoButton: string;
      readonly resetUatButton: string;
    };
  };
  readonly dashboard: {
    readonly range7d: string;
    readonly range30d: string;
    readonly rangeMtd: string;
    readonly branchFilter: string;
    readonly kpis: {
      readonly netSales: string;
      readonly collectedPayments: string;
      readonly outstandingAr: string;
      readonly operatingExpenses: string;
      readonly inventoryWacValue: string;
      readonly grossMargin: string;
      readonly outstandingAp: string;
      readonly lowStockAlerts: string;
      readonly pendingPurchases: string;
      readonly overdueInvoices: string;
      readonly invoicesCountSuffix: string;
    };
    readonly sections: {
      readonly dailyTrendTitle: string;
      readonly dailyTrendDesc: string;
      readonly paymentMixTitle: string;
      readonly paymentMixDesc: string;
      readonly topProductsTitle: string;
      readonly lowStockTitle: string;
      readonly recentInvoicesTitle: string;
      readonly quickLaunchpadTitle: string;
      readonly quickLaunchpadDesc: string;
      readonly moduleTilesTitle: string;
      readonly moduleTilesDesc: string;
      readonly roleSafeNotice: string;
      readonly viewAllInvoices: string;
      readonly viewInventory: string;
      readonly salesLegend: string;
      readonly expensesLegend: string;
    };
  };
  readonly settings: {
    readonly personalPreferencesTitle: string;
    readonly personalPreferencesDesc: string;
    readonly navigationLayoutLabel: string;
    readonly themeModeLabel: string;
    readonly languageLabel: string;
    readonly tableDensityLabel: string;
    readonly densityOptions: {
      readonly COMFORTABLE: string;
      readonly COMPACT: string;
    };
    readonly defaultWorkspaceLabel: string;
    readonly sidebarCollapsedLabel: string;
    readonly savingPreferences: string;
    readonly preferencesSaved: string;
    readonly workspacesTitle: string;
    readonly workspacesDesc: string;
    readonly workspaceModeLive: string;
    readonly workspaceModeUat: string;
    readonly workspaceModeDemo: string;
    readonly resetSectionTitle: string;
    readonly liveResetBlockedNotice: string;
    readonly resetDemoTrigger: string;
    readonly resetUatTrigger: string;
    readonly resetModalTitleDemo: string;
    readonly resetModalTitleUat: string;
    readonly resetModalDesc: string;
    readonly resetPresetLabel: string;
    readonly presetFullDemo: string;
    readonly presetCleanMaster: string;
    readonly resetPhraseLabel: string;
    readonly resetSubmitButton: string;
    readonly resetSuccessMessage: string;
    readonly tenantConfigRestrictedNote: string;
  };
}
