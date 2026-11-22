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
    readonly openNavMenu: string;
    readonly closeNavMenu: string;
    readonly viewDisplayButton: string;
    readonly densityLabel: string;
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
  readonly actions: {
    readonly save: string;
    readonly create: string;
    readonly edit: string;
    readonly delete: string;
    readonly refresh: string;
    readonly apply: string;
    readonly reset: string;
    readonly print: string;
    readonly exportCsv: string;
    readonly search: string;
    readonly filter: string;
    readonly clear: string;
    readonly back: string;
    readonly viewDetails: string;
    readonly addLine: string;
    readonly remove: string;
    readonly submit: string;
    readonly loading: string;
    readonly confirm: string;
    readonly receive: string;
    readonly approve: string;
    readonly voidAction: string;
    readonly parkCart: string;
    readonly resumeCart: string;
    readonly clearCart: string;
    readonly exactAmount: string;
    readonly addTender: string;
    readonly newProduct: string;
    readonly newCustomer: string;
    readonly createPo: string;
    readonly recordExpense: string;
    readonly adjustStock: string;
    readonly transferStock: string;
    readonly newBranch: string;
    readonly addStaff: string;
    readonly manageTaxonomy: string;
  };
  readonly table: {
    readonly sku: string;
    readonly name: string;
    readonly category: string;
    readonly brand: string;
    readonly unit: string;
    readonly price: string;
    readonly cost: string;
    readonly stock: string;
    readonly status: string;
    readonly branch: string;
    readonly customer: string;
    readonly supplier: string;
    readonly date: string;
    readonly amount: string;
    readonly total: string;
    readonly balance: string;
    readonly method: string;
    readonly reference: string;
    readonly actions: string;
    readonly phone: string;
    readonly email: string;
    readonly role: string;
    readonly quantity: string;
    readonly code: string;
    readonly taxRate: string;
    readonly notes: string;
  };
  readonly pos: {
    readonly productCatalog: string;
    readonly quickPickGrid: string;
    readonly allCategories: string;
    readonly activeCart: string;
    readonly parkedCarts: string;
    readonly emptyCartTitle: string;
    readonly emptyCartDesc: string;
    readonly branchSelector: string;
    readonly customerSelector: string;
    readonly walkInCustomer: string;
    readonly addToCart: string;
    readonly unitPrice: string;
    readonly qty: string;
    readonly lineDiscount: string;
    readonly calculateTotals: string;
    readonly calculating: string;
    readonly subtotal: string;
    readonly discount: string;
    readonly tax: string;
    readonly grandTotal: string;
    readonly tenders: string;
    readonly tenderMethod: string;
    readonly tenderAmount: string;
    readonly tenderReference: string;
    readonly completeCheckout: string;
    readonly processing: string;
    readonly parkCurrentCart: string;
    readonly resumeParked: string;
    readonly cartLabel: string;
    readonly searchProductsPlaceholder: string;
    readonly inspectorTitle: string;
  };
  readonly emptyStates: {
    readonly noRecords: string;
    readonly tryDifferentFilter: string;
  };
}
