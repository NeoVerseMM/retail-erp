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
  | "profile"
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
    readonly myProfileLinkLabel: string;
  };
  readonly auth: {
    readonly brandTitle: string;
    readonly brandSubtitle: string;
    readonly modeGroupLabel: string;
    readonly adminModeTitle: string;
    readonly adminModeDesc: string;
    readonly staffModeTitle: string;
    readonly staffModeDesc: string;
    readonly adminCardTitle: string;
    readonly adminCardDesc: string;
    readonly staffCardTitle: string;
    readonly staffCardDesc: string;
    readonly workEmailLabel: string;
    readonly workEmailHint: string;
    readonly passwordLabel: string;
    readonly passwordHint: string;
    readonly showPassword: string;
    readonly hidePassword: string;
    readonly passwordRevealWarning: string;
    readonly signInAdminButton: string;
    readonly signInStaffButton: string;
    readonly signingIn: string;
    readonly signInFailedTitle: string;
    readonly cashierOnAdminTitle: string;
    readonly cashierOnAdminBody: string;
    readonly switchToStaffButton: string;
    readonly selectWorkspaceTitle: string;
    readonly selectWorkspaceDesc: string;
    readonly workspaceErrorTitle: string;
    readonly openWorkspace: string;
    readonly suspendedStatus: string;
    readonly emailRequiredError: string;
    readonly emailInvalidError: string;
    readonly passwordMinError: string;
    readonly passwordMaxError: string;
  };
  readonly profile: {
    readonly personalCardTitle: string;
    readonly personalCardDesc: string;
    readonly emailLabel: string;
    readonly roleLabel: string;
    readonly workspaceLabel: string;
    readonly ownerRoleLabel: string;
    readonly staffRoleLabel: string;
    readonly fullNameLabel: string;
    readonly phoneLabel: string;
    readonly saveProfileButton: string;
    readonly savingProfile: string;
    readonly profileSavedNotice: string;
    readonly fullNameRequiredError: string;
    readonly securityCardTitle: string;
    readonly securityCardDesc: string;
    readonly passwordRuleHint: string;
    readonly currentPasswordLabel: string;
    readonly newPasswordLabel: string;
    readonly confirmPasswordLabel: string;
    readonly passwordMismatchError: string;
    readonly passwordTooShortError: string;
    readonly currentPasswordRequiredError: string;
    readonly changePasswordButton: string;
    readonly changingPassword: string;
    readonly passwordChangedTitle: string;
    readonly passwordChangedBase: string;
    readonly quickPreferencesTitle: string;
    readonly quickPreferencesDesc: string;
  };
  readonly shopProfile: {
    readonly cardTitle: string;
    readonly cardDesc: string;
    readonly jumpLabel: string;
    readonly readOnlyHint: string;
    readonly saveButton: string;
    readonly savingButton: string;
    readonly savedNotice: string;
    readonly identityGroupTitle: string;
    readonly contactGroupTitle: string;
    readonly walletsGroupTitle: string;
    readonly receiptNotesGroupTitle: string;
    readonly nameLabel: string;
    readonly nameSecondaryLabel: string;
    readonly taglineLabel: string;
    readonly timezoneLabel: string;
    readonly phoneLabel: string;
    readonly emailLabel: string;
    readonly addressLabel: string;
    readonly taxIdLabel: string;
    readonly facebookLabel: string;
    readonly kbzPayPhoneLabel: string;
    readonly kbzPayNameLabel: string;
    readonly wavePayPhoneLabel: string;
    readonly wavePayNameLabel: string;
    readonly receiptHeaderNoteLabel: string;
    readonly receiptFooterNoteLabel: string;
    readonly previewTitle: string;
    readonly previewWalletHeading: string;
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
      readonly openPosAction: string;
      readonly openCustomersAction: string;
      readonly openProfileAction: string;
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
    readonly quickPickDesc: string;
    readonly allCategories: string;
    readonly activeCart: string;
    readonly activeCartDesc: string;
    readonly cartItemLabel: string;
    readonly selectProductOption: string;
    readonly unitLabel: string;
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
    readonly invoiceDiscountTypeLabel: string;
    readonly noInvoiceDiscountOption: string;
    readonly fixedAmountOption: string;
    readonly percentageOption: string;
    readonly discountValueLabel: string;
    readonly discountReasonLabel: string;
    readonly saleNotesLabel: string;
    readonly calculateTotals: string;
    readonly calculating: string;
    readonly updateParkedCart: string;
    readonly previewPlaceholderPrompt: string;
    readonly catalogSubtotal: string;
    readonly linePriceAdjustments: string;
    readonly invoiceDiscount: string;
    readonly effectiveDiscount: string;
    readonly roleCapLabel: string;
    readonly insufficientStockTitle: string;
    readonly insufficientStockDesc: string;
    readonly subtotal: string;
    readonly discount: string;
    readonly tax: string;
    readonly grandTotal: string;
    readonly tenders: string;
    readonly tenderMethod: string;
    readonly tenderAmount: string;
    readonly tenderReference: string;
    readonly quickPayLabel: string;
    readonly quickPayChips: {
      readonly CASH: string;
      readonly BANK_TRANSFER: string;
      readonly CARD: string;
      readonly CREDIT_NOTE: string;
    };
    readonly walletReceiverTitle: string;
    readonly walletReceiverHint: string;
    readonly paidTotal: string;
    readonly changeDue: string;
    readonly balanceDue: string;
    readonly settledExact: string;
    readonly completeCheckout: string;
    readonly processing: string;
    readonly parkCurrentCart: string;
    readonly resumeParked: string;
    readonly cartLabel: string;
    readonly searchProductsPlaceholder: string;
    readonly inspectorTitle: string;
    readonly inspectorDesc: string;
  };
  readonly receipt: {
    readonly modalTitleFallback: string;
    readonly receiptPrefix: string;
    readonly paymentLabel: string;
    readonly customerLabel: string;
    readonly paymentMethodLabel: string;
    readonly referenceLabel: string;
    readonly allocatedInvoicesLabel: string;
    readonly unallocatedCreditNote: string;
    readonly reversedTag: string;
    readonly totalPaidLabel: string;
    readonly notesLabel: string;
    readonly walletReceiverHeading: string;
    readonly loadingText: string;
    readonly missingPermissionText: string;
    readonly doneButton: string;
    readonly printButton: string;
  };
  readonly emptyStates: {
    readonly noRecords: string;
    readonly tryDifferentFilter: string;
  };
}
