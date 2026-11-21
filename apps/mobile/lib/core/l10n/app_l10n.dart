import 'package:material_ui/material_ui.dart';

import '../preferences/preferences_models.dart';

extension AppL10nBuildContext on BuildContext {
  AppL10n get l10n => AppL10n.of(this);
}

class _AppL10nDelegate extends LocalizationsDelegate<AppL10n> {
  const _AppL10nDelegate();

  @override
  bool isSupported(Locale locale) => locale.languageCode == 'en' || locale.languageCode == 'my';

  @override
  Future<AppL10n> load(Locale locale) async {
    return locale.languageCode == 'my' ? AppL10n.my : AppL10n.en;
  }

  @override
  bool shouldReload(covariant LocalizationsDelegate<AppL10n> old) => false;
}

/// Strongly typed bilingual (`EN` / `MY`) dictionary aligned with Milestone 7
/// (`ADR-0009`) Tier-1 ERP terminology across Customer Portal & Staff Mobile.
@immutable
class AppL10n {
  const AppL10n._({
    required this.localeCode,
    required this.appTitle,
    required this.restoringSession,
    required this.sessionExpiredMessage,
    required this.platformUnsupportedError,
    required this.authFailedFallback,
    // Auth & Workspace Picker
    required this.customerPortalSignIn,
    required this.staffMobileWorkspace,
    required this.customerRoleTab,
    required this.staffRoleTab,
    required this.shopCodeLabel,
    required this.shopCodeHint,
    required this.shopCodeRequired,
    required this.shopCodeOptionalLabel,
    required this.shopCodeOptionalHint,
    required this.phoneNumberLabel,
    required this.phoneNumberHint,
    required this.phoneInvalidError,
    required this.passcodeLabel,
    required this.passcodeHint,
    required this.passcodeInvalidError,
    required this.showPasscodeTooltip,
    required this.hidePasscodeTooltip,
    required this.workEmailLabel,
    required this.workEmailHint,
    required this.workEmailInvalidError,
    required this.passwordLabel,
    required this.passwordHint,
    required this.passwordRequiredError,
    required this.showPasswordTooltip,
    required this.hidePasswordTooltip,
    required this.signInCustomerPortal,
    required this.signInStaffMode,
    required this.selectShopWorkspace,
    required this.signOutTooltip,
    required this.switchShopTooltip,
    required this.signedInAsPrefix,
    required this.chooseWorkspaceHint,
    required this.noActiveMembershipsTitle,
    required this.noActiveMembershipsMessage,
    required this.ownerLabel,
    required this.staffLabel,
    required this.staffModeLabel,
    required this.customerPortalDefaultTitle,
    required this.staffWorkspaceDefaultTitle,
    // Preferences Sheet
    required this.preferencesTooltip,
    required this.preferencesTitle,
    required this.appearanceLabel,
    required this.themeLight,
    required this.themeDark,
    required this.themeSystem,
    required this.languageLabel,
    required this.languageEnglish,
    required this.languageMyanmar,
    required this.savingPreferences,
    required this.preferencesSaveErrorFallback,
    required this.closeTooltip,
    required this.dismissErrorTooltip,
    required this.retryLabel,
    required this.loadingLabel,
    // Workspace modes
    required this.workspaceLiveDesc,
    required this.workspaceUatDesc,
    required this.workspaceDemoDesc,
    // Navigation Tabs & Headers
    required this.portalNavOverview,
    required this.portalNavInvoices,
    required this.portalNavReceipts,
    required this.portalNavLoyalty,
    required this.staffNavPos,
    required this.staffNavStock,
    required this.staffNavInvoices,
    required this.staffNavReceipts,
    required this.staffPosTitle,
    required this.staffInventoryTitle,
    // Status Badges
    required this.statusFinalized,
    required this.statusMigrated,
    required this.statusVoided,
    required this.statusDraft,
    required this.statusPosted,
    required this.statusReversed,
    required this.statusLowStock,
    required this.statusActive,
    required this.statusInactive,
    // Customer Portal
    required this.loadingOverview,
    required this.failedLoadProfile,
    required this.creditLimitLabel,
    required this.outstandingBalanceLabel,
    required this.reviewUnpaidInvoicesHint,
    required this.allSettledHint,
    required this.loyaltyPointsLabel,
    required this.viewPointsLedgerHint,
    required this.recentInvoicesTitle,
    required this.viewAllLabel,
    required this.loadingRecentInvoices,
    required this.unableLoadInvoices,
    required this.noInvoicesTitle,
    required this.noPortalInvoicesMessage,
    required this.totalLabel,
    required this.remainingDueLabel,
    required this.filterAll,
    required this.filterUnpaid,
    required this.filterFinalized,
    required this.filterMigrated,
    required this.filterVoided,
    required this.filterDraft,
    required this.loadingYourInvoices,
    required this.noMatchingInvoicesTitle,
    required this.noInvoicesYetMessage,
    required this.noFilteredInvoicesMessage,
    required this.issuedLabel,
    required this.grandTotalLabel,
    required this.paidLabel,
    required this.outstandingDueLabel,
    required this.invoiceDetailTitle,
    required this.loadingInvoiceDetails,
    required this.unableLoadInvoiceDetail,
    required this.subtotalLabel,
    required this.discountLabel,
    required this.taxLabel,
    required this.paidTotalLabel,
    required this.notesPrefix,
    required this.lineItemsTitle,
    required this.noItemizedLinesTitle,
    required this.noMigratedLinesMessage,
    required this.paymentHistoryTitle,
    required this.loadingYourReceipts,
    required this.unableLoadReceipts,
    required this.noPaymentReceiptsTitle,
    required this.noPortalReceiptsMessage,
    required this.paymentRefLabel,
    required this.amountPaidLabel,
    required this.officialReceiptTitle,
    required this.loadingReceiptDetail,
    required this.unableLoadReceiptDetail,
    required this.paymentNumberLabel,
    required this.paymentMethodLabel,
    required this.referenceNoLabel,
    required this.amountReceivedLabel,
    required this.unallocatedCreditLabel,
    required this.allocatedInvoicesTitle,
    required this.noInvoiceAllocationsTitle,
    required this.noInvoiceAllocationsMessage,
    required this.loadingLoyaltyLedger,
    required this.unableLoadLoyalty,
    required this.availableLoyaltyBalanceLabel,
    required this.lifetimeEarnedLabel,
    required this.lifetimeRedeemedLabel,
    required this.pointsLedgerTitle,
    required this.noLoyaltyActivityTitle,
    required this.noLoyaltyActivityMessage,
    required this.balanceAfterLabel,
    required this.pointsUnitLabel,
    // Staff POS
    required this.queuedOfflineCheckoutsTitle,
    required this.syncNowLabel,
    required this.offlineKeyPreservedHint,
    required this.queuedOfflineSingular,
    required this.queuedOfflinePlural,
    required this.viewInvoiceLabel,
    required this.posReadOnlyBanner,
    required this.posContextTitle,
    required this.loadingBranchesCustomers,
    required this.unableLoadBranchCustomer,
    required this.branchLabel,
    required this.customerLabel,
    required this.walkInTag,
    required this.productCatalogTitle,
    required this.searchProductsLabel,
    required this.searchProductsHint,
    required this.clearProductSearchTooltip,
    required this.loadingProducts,
    required this.unableLoadCatalog,
    required this.noMatchingProductsTitle,
    required this.noMatchingProductsMessage,
    required this.addButtonLabel,
    required this.activeCartTitle,
    required this.clearLabel,
    required this.cartEmptyTitle,
    required this.cartEmptyMessage,
    required this.checkoutSummaryTitle,
    required this.catalogSubtotalLabel,
    required this.authoritativeGrandTotalLabel,
    required this.estimatedSubtotalLabel,
    required this.paymentMethodTitle,
    required this.paymentCash,
    required this.paymentBankTransfer,
    required this.paymentCard,
    required this.paymentOther,
    required this.paymentCreditAccount,
    required this.receiptNotesOptionalLabel,
    required this.receiptNotesHint,
    required this.completeCheckoutLabel,
    required this.applyLabel,
    required this.cancelLabel,
    required this.quantityLabel,
    required this.decimalsHint,
    required this.wholeUnitsHintPrefix,
    required this.enterPositiveQtyError,
    required this.requiresWholeNumbersError,
    // Staff Inventory
    required this.branchFilterLabel,
    required this.allBranchesLabel,
    required this.searchInventoryLabel,
    required this.searchInventoryHint,
    required this.clearInventorySearchTooltip,
    required this.lowStockOnlyLabel,
    required this.loadingStockBalances,
    required this.unableLoadInventory,
    required this.noLowStockTitle,
    required this.noLowStockMessage,
    required this.noInventoryTitle,
    required this.noInventoryMessage,
    required this.onHandLabel,
    required this.reorderLevelLabel,
    required this.averageCostLabel,
    required this.adjustStockLabel,
    required this.adjustmentReasonLabel,
    required this.reasonCountCorrection,
    required this.reasonDamage,
    required this.reasonShrinkage,
    required this.reasonOpening,
    required this.quantityDeltaLabel,
    required this.quantityDeltaHint,
    required this.nonZeroQtyError,
    required this.unitCostLabel,
    required this.unitCostHint,
    required this.unitCostPositiveError,
    required this.notesOptionalLabel,
    required this.notesAdjustmentHint,
    required this.submitLabel,
    required this.unableAdjustStock,
    // Staff Invoices & Receipts
    required this.loadingTenantInvoices,
    required this.noStaffInvoicesTitle,
    required this.noStaffInvoicesMessage,
    required this.staffInvoiceDetailTitle,
    required this.loadingInvoice,
    required this.voidReasonPrefix,
    required this.noStaffLinesMessage,
    required this.loadingIssuedReceipts,
    required this.noStaffReceiptsTitle,
    required this.noStaffReceiptsMessage,
    required this.staffReceiptDetailTitle,
    required this.loadingReceipt,
    required this.methodShortLabel,
    required this.amountShortLabel,
    required this.noAllocationsTitle,
    required this.noStaffAllocationsMessage,
    required this.unexpectedCartCalcError,
    required this.walkInMustTenderError,
    required this.offlineQueuedInfo,
    required this.unexpectedCheckoutError,
    required this.unexpectedQueueSyncError,
    required this.checkoutCompletedPrefix,
    required this.updatedStockPrefix,
    required this.syncedQueuedPrefix,
  });

  final AppLocaleCode localeCode;
  final String appTitle;
  final String restoringSession;
  final String sessionExpiredMessage;
  final String platformUnsupportedError;
  final String authFailedFallback;

  final String customerPortalSignIn;
  final String staffMobileWorkspace;
  final String customerRoleTab;
  final String staffRoleTab;
  final String shopCodeLabel;
  final String shopCodeHint;
  final String shopCodeRequired;
  final String shopCodeOptionalLabel;
  final String shopCodeOptionalHint;
  final String phoneNumberLabel;
  final String phoneNumberHint;
  final String phoneInvalidError;
  final String passcodeLabel;
  final String passcodeHint;
  final String passcodeInvalidError;
  final String showPasscodeTooltip;
  final String hidePasscodeTooltip;
  final String workEmailLabel;
  final String workEmailHint;
  final String workEmailInvalidError;
  final String passwordLabel;
  final String passwordHint;
  final String passwordRequiredError;
  final String showPasswordTooltip;
  final String hidePasswordTooltip;
  final String signInCustomerPortal;
  final String signInStaffMode;
  final String selectShopWorkspace;
  final String signOutTooltip;
  final String switchShopTooltip;
  final String signedInAsPrefix;
  final String chooseWorkspaceHint;
  final String noActiveMembershipsTitle;
  final String noActiveMembershipsMessage;
  final String ownerLabel;
  final String staffLabel;
  final String staffModeLabel;
  final String customerPortalDefaultTitle;
  final String staffWorkspaceDefaultTitle;

  final String preferencesTooltip;
  final String preferencesTitle;
  final String appearanceLabel;
  final String themeLight;
  final String themeDark;
  final String themeSystem;
  final String languageLabel;
  final String languageEnglish;
  final String languageMyanmar;
  final String savingPreferences;
  final String preferencesSaveErrorFallback;
  final String closeTooltip;
  final String dismissErrorTooltip;
  final String retryLabel;
  final String loadingLabel;

  final String workspaceLiveDesc;
  final String workspaceUatDesc;
  final String workspaceDemoDesc;

  final String portalNavOverview;
  final String portalNavInvoices;
  final String portalNavReceipts;
  final String portalNavLoyalty;
  final String staffNavPos;
  final String staffNavStock;
  final String staffNavInvoices;
  final String staffNavReceipts;
  final String staffPosTitle;
  final String staffInventoryTitle;

  final String statusFinalized;
  final String statusMigrated;
  final String statusVoided;
  final String statusDraft;
  final String statusPosted;
  final String statusReversed;
  final String statusLowStock;
  final String statusActive;
  final String statusInactive;

  final String loadingOverview;
  final String failedLoadProfile;
  final String creditLimitLabel;
  final String outstandingBalanceLabel;
  final String reviewUnpaidInvoicesHint;
  final String allSettledHint;
  final String loyaltyPointsLabel;
  final String viewPointsLedgerHint;
  final String recentInvoicesTitle;
  final String viewAllLabel;
  final String loadingRecentInvoices;
  final String unableLoadInvoices;
  final String noInvoicesTitle;
  final String noPortalInvoicesMessage;
  final String totalLabel;
  final String remainingDueLabel;
  final String filterAll;
  final String filterUnpaid;
  final String filterFinalized;
  final String filterMigrated;
  final String filterVoided;
  final String filterDraft;
  final String loadingYourInvoices;
  final String noMatchingInvoicesTitle;
  final String noInvoicesYetMessage;
  final String noFilteredInvoicesMessage;
  final String issuedLabel;
  final String grandTotalLabel;
  final String paidLabel;
  final String outstandingDueLabel;
  final String invoiceDetailTitle;
  final String loadingInvoiceDetails;
  final String unableLoadInvoiceDetail;
  final String subtotalLabel;
  final String discountLabel;
  final String taxLabel;
  final String paidTotalLabel;
  final String notesPrefix;
  final String lineItemsTitle;
  final String noItemizedLinesTitle;
  final String noMigratedLinesMessage;
  final String paymentHistoryTitle;
  final String loadingYourReceipts;
  final String unableLoadReceipts;
  final String noPaymentReceiptsTitle;
  final String noPortalReceiptsMessage;
  final String paymentRefLabel;
  final String amountPaidLabel;
  final String officialReceiptTitle;
  final String loadingReceiptDetail;
  final String unableLoadReceiptDetail;
  final String paymentNumberLabel;
  final String paymentMethodLabel;
  final String referenceNoLabel;
  final String amountReceivedLabel;
  final String unallocatedCreditLabel;
  final String allocatedInvoicesTitle;
  final String noInvoiceAllocationsTitle;
  final String noInvoiceAllocationsMessage;
  final String loadingLoyaltyLedger;
  final String unableLoadLoyalty;
  final String availableLoyaltyBalanceLabel;
  final String lifetimeEarnedLabel;
  final String lifetimeRedeemedLabel;
  final String pointsLedgerTitle;
  final String noLoyaltyActivityTitle;
  final String noLoyaltyActivityMessage;
  final String balanceAfterLabel;
  final String pointsUnitLabel;

  final String queuedOfflineCheckoutsTitle;
  final String syncNowLabel;
  final String offlineKeyPreservedHint;
  final String queuedOfflineSingular;
  final String queuedOfflinePlural;
  final String viewInvoiceLabel;
  final String posReadOnlyBanner;
  final String posContextTitle;
  final String loadingBranchesCustomers;
  final String unableLoadBranchCustomer;
  final String branchLabel;
  final String customerLabel;
  final String walkInTag;
  final String productCatalogTitle;
  final String searchProductsLabel;
  final String searchProductsHint;
  final String clearProductSearchTooltip;
  final String loadingProducts;
  final String unableLoadCatalog;
  final String noMatchingProductsTitle;
  final String noMatchingProductsMessage;
  final String addButtonLabel;
  final String activeCartTitle;
  final String clearLabel;
  final String cartEmptyTitle;
  final String cartEmptyMessage;
  final String checkoutSummaryTitle;
  final String catalogSubtotalLabel;
  final String authoritativeGrandTotalLabel;
  final String estimatedSubtotalLabel;
  final String paymentMethodTitle;
  final String paymentCash;
  final String paymentBankTransfer;
  final String paymentCard;
  final String paymentOther;
  final String paymentCreditAccount;
  final String receiptNotesOptionalLabel;
  final String receiptNotesHint;
  final String completeCheckoutLabel;
  final String applyLabel;
  final String cancelLabel;
  final String quantityLabel;
  final String decimalsHint;
  final String wholeUnitsHintPrefix;
  final String enterPositiveQtyError;
  final String requiresWholeNumbersError;

  final String branchFilterLabel;
  final String allBranchesLabel;
  final String searchInventoryLabel;
  final String searchInventoryHint;
  final String clearInventorySearchTooltip;
  final String lowStockOnlyLabel;
  final String loadingStockBalances;
  final String unableLoadInventory;
  final String noLowStockTitle;
  final String noLowStockMessage;
  final String noInventoryTitle;
  final String noInventoryMessage;
  final String onHandLabel;
  final String reorderLevelLabel;
  final String averageCostLabel;
  final String adjustStockLabel;
  final String adjustmentReasonLabel;
  final String reasonCountCorrection;
  final String reasonDamage;
  final String reasonShrinkage;
  final String reasonOpening;
  final String quantityDeltaLabel;
  final String quantityDeltaHint;
  final String nonZeroQtyError;
  final String unitCostLabel;
  final String unitCostHint;
  final String unitCostPositiveError;
  final String notesOptionalLabel;
  final String notesAdjustmentHint;
  final String submitLabel;
  final String unableAdjustStock;

  final String loadingTenantInvoices;
  final String noStaffInvoicesTitle;
  final String noStaffInvoicesMessage;
  final String staffInvoiceDetailTitle;
  final String loadingInvoice;
  final String voidReasonPrefix;
  final String noStaffLinesMessage;
  final String loadingIssuedReceipts;
  final String noStaffReceiptsTitle;
  final String noStaffReceiptsMessage;
  final String staffReceiptDetailTitle;
  final String loadingReceipt;
  final String methodShortLabel;
  final String amountShortLabel;
  final String noAllocationsTitle;
  final String noStaffAllocationsMessage;
  final String unexpectedCartCalcError;
  final String walkInMustTenderError;
  final String offlineQueuedInfo;
  final String unexpectedCheckoutError;
  final String unexpectedQueueSyncError;
  final String checkoutCompletedPrefix;
  final String updatedStockPrefix;
  final String syncedQueuedPrefix;

  static const LocalizationsDelegate<AppL10n> delegate = _AppL10nDelegate();

  static AppL10n of(BuildContext context) {
    return Localizations.of<AppL10n>(context, AppL10n) ?? en;
  }

  static AppL10n forLocale(AppLocaleCode code) => code == AppLocaleCode.my ? my : en;

  String workspaceDescription(AppWorkspaceMode mode) => switch (mode) {
    AppWorkspaceMode.live => workspaceLiveDesc,
    AppWorkspaceMode.uat => workspaceUatDesc,
    AppWorkspaceMode.demo => workspaceDemoDesc,
  };

  String invoiceStatusLabel(String status) => switch (status.toUpperCase()) {
    'FINALIZED' => statusFinalized,
    'MIGRATED' => statusMigrated,
    'VOIDED' => statusVoided,
    'DRAFT' => statusDraft,
    _ => status.toUpperCase(),
  };

  String paymentStatusLabel(String status) => switch (status.toUpperCase()) {
    'POSTED' => statusPosted,
    'REVERSED' => statusReversed,
    _ => status.toUpperCase(),
  };

  String paymentOptionLabel(String apiValue) => switch (apiValue) {
    'CASH' => paymentCash,
    'BANK_TRANSFER' => paymentBankTransfer,
    'CARD' => paymentCard,
    'OTHER' => paymentOther,
    'CREDIT_ACCOUNT' => paymentCreditAccount,
    _ => apiValue,
  };

  String adjustmentReasonLabelFor(String reasonCode) => switch (reasonCode) {
    'COUNT_CORRECTION' => reasonCountCorrection,
    'DAMAGE' => reasonDamage,
    'SHRINKAGE' => reasonShrinkage,
    'OPENING' => reasonOpening,
    _ => reasonCode,
  };

  String queuedOfflineMessage(int count) =>
      count == 1 ? '$count $queuedOfflineSingular' : '$count $queuedOfflinePlural';

  String syncedQueuedMessage(int count) => localeCode == AppLocaleCode.my
      ? '$syncedQueuedPrefix $count ခုကို စာရင်းသွင်းပြီးပါပြီ။'
      : '$syncedQueuedPrefix $count queued checkout${count == 1 ? '' : 's'}.';

  String addToCartSemantic(String productName) => localeCode == AppLocaleCode.my
      ? '$productName ကို ဈေးခြင်းထဲ ထည့်မည်'
      : 'Add $productName to cart';

  String decreaseQuantitySemantic(String productName) => localeCode == AppLocaleCode.my
      ? '$productName အရေအတွက် လျှော့မည်'
      : 'Decrease quantity for $productName';

  String editQuantitySemantic(String productName, String quantity, String unitCode) =>
      localeCode == AppLocaleCode.my
      ? '$productName အရေအတွက် ပြင်မည်၊ $quantity $unitCode'
      : 'Edit quantity for $productName, $quantity $unitCode';

  String increaseQuantitySemantic(String productName) => localeCode == AppLocaleCode.my
      ? '$productName အရေအတွက် တိုးမည်'
      : 'Increase quantity for $productName';

  String discardQueuedCheckoutSemantic(String customerName) => localeCode == AppLocaleCode.my
      ? '$customerName အတွက် စီတန်းထားသော ငွေရှင်းမှုကို ဖျက်မည်'
      : 'Discard queued checkout for $customerName';

  String retryAttemptLabel(int retryCount, String errorMessage) => localeCode == AppLocaleCode.my
      ? 'ပြန်ကြိုးစားမှု $retryCount ကြိမ် - $errorMessage'
      : 'Retry $retryCount: $errorMessage';

  static const AppL10n en = AppL10n._(
    localeCode: AppLocaleCode.en,
    appTitle: 'Retail ERP',
    restoringSession: 'Restoring workspace session...',
    sessionExpiredMessage: 'Your session expired. Please sign in again.',
    platformUnsupportedError: 'Platform admin accounts are only supported on the web console.',
    authFailedFallback: 'Authentication failed. Please verify your details and try again.',
    customerPortalSignIn: 'Customer Portal Sign In',
    staffMobileWorkspace: 'Staff Mobile Workspace',
    customerRoleTab: 'Customer',
    staffRoleTab: 'Staff',
    shopCodeLabel: 'Shop Code',
    shopCodeHint: 'e.g. duwun-star-demo',
    shopCodeRequired: 'Shop code is required',
    shopCodeOptionalLabel: 'Shop Code (Optional)',
    shopCodeOptionalHint: 'Leave blank to choose workspace next',
    phoneNumberLabel: 'Phone Number',
    phoneNumberHint: '09xxxxxxxxx',
    phoneInvalidError: 'Enter a valid phone number',
    passcodeLabel: 'Passcode',
    passcodeHint: 'Enter your customer passcode',
    passcodeInvalidError: 'Passcode must be at least 4 digits',
    showPasscodeTooltip: 'Show passcode',
    hidePasscodeTooltip: 'Hide passcode',
    workEmailLabel: 'Work Email',
    workEmailHint: 'name@company.com',
    workEmailInvalidError: 'Enter a valid work email',
    passwordLabel: 'Password',
    passwordHint: 'Enter your staff password',
    passwordRequiredError: 'Password is required',
    showPasswordTooltip: 'Show password',
    hidePasswordTooltip: 'Hide password',
    signInCustomerPortal: 'Sign In to Customer Portal',
    signInStaffMode: 'Sign In to Staff Mode',
    selectShopWorkspace: 'Select Shop Workspace',
    signOutTooltip: 'Sign out',
    switchShopTooltip: 'Switch shop workspace',
    signedInAsPrefix: 'Signed in as',
    chooseWorkspaceHint:
        'Choose an active store workspace to launch POS, inventory, and invoice tools.',
    noActiveMembershipsTitle: 'No Active Store Memberships',
    noActiveMembershipsMessage:
        'Ask your store administrator to assign your staff account to a shop.',
    ownerLabel: 'Owner',
    staffLabel: 'Staff',
    staffModeLabel: 'Staff Mode',
    customerPortalDefaultTitle: 'Customer Portal',
    staffWorkspaceDefaultTitle: 'Staff Workspace',
    preferencesTooltip: 'Preferences & Language',
    preferencesTitle: 'Preferences',
    appearanceLabel: 'Appearance',
    themeLight: 'Light',
    themeDark: 'Dark',
    themeSystem: 'System',
    languageLabel: 'Language',
    languageEnglish: 'English',
    languageMyanmar: 'မြန်မာ',
    savingPreferences: 'Saving preferences...',
    preferencesSaveErrorFallback: 'Unable to save preferences. Reverted to previous settings.',
    closeTooltip: 'Close',
    dismissErrorTooltip: 'Dismiss error',
    retryLabel: 'Retry',
    loadingLabel: 'Loading...',
    workspaceLiveDesc: 'Production (Live)',
    workspaceUatDesc: 'UAT Sandbox',
    workspaceDemoDesc: 'Demo Data',
    portalNavOverview: 'Overview',
    portalNavInvoices: 'Invoices',
    portalNavReceipts: 'Receipts',
    portalNavLoyalty: 'Loyalty',
    staffNavPos: 'POS',
    staffNavStock: 'Stock',
    staffNavInvoices: 'Invoices',
    staffNavReceipts: 'Receipts',
    staffPosTitle: 'Point of Sale (POS)',
    staffInventoryTitle: 'Inventory',
    statusFinalized: 'FINALIZED',
    statusMigrated: 'MIGRATED',
    statusVoided: 'VOIDED',
    statusDraft: 'DRAFT',
    statusPosted: 'POSTED',
    statusReversed: 'REVERSED',
    statusLowStock: 'LOW STOCK',
    statusActive: 'Active',
    statusInactive: 'Inactive',
    loadingOverview: 'Loading account overview...',
    failedLoadProfile: 'Failed to load profile.',
    creditLimitLabel: 'Credit Limit',
    outstandingBalanceLabel: 'Outstanding Balance',
    reviewUnpaidInvoicesHint: 'Review unpaid invoices',
    allSettledHint: 'All settled',
    loyaltyPointsLabel: 'Loyalty Points',
    viewPointsLedgerHint: 'View points ledger',
    recentInvoicesTitle: 'Recent Invoices',
    viewAllLabel: 'View All',
    loadingRecentInvoices: 'Loading recent invoices...',
    unableLoadInvoices: 'Unable to load invoices.',
    noInvoicesTitle: 'No Invoices Yet',
    noPortalInvoicesMessage: 'Your invoices from this shop will appear here once issued.',
    totalLabel: 'Total',
    remainingDueLabel: 'Remaining Due',
    filterAll: 'All',
    filterUnpaid: 'Unpaid',
    filterFinalized: 'Finalized',
    filterMigrated: 'Migrated',
    filterVoided: 'Voided',
    filterDraft: 'Draft',
    loadingYourInvoices: 'Loading your invoices...',
    noMatchingInvoicesTitle: 'No Matching Invoices',
    noInvoicesYetMessage: 'You have no invoices yet.',
    noFilteredInvoicesMessage: 'No matching invoices were found.',
    issuedLabel: 'Issued',
    grandTotalLabel: 'Grand Total',
    paidLabel: 'Paid',
    outstandingDueLabel: 'Outstanding Due',
    invoiceDetailTitle: 'Invoice Detail',
    loadingInvoiceDetails: 'Loading invoice details...',
    unableLoadInvoiceDetail: 'Unable to load invoice detail.',
    subtotalLabel: 'Subtotal',
    discountLabel: 'Discount',
    taxLabel: 'Tax',
    paidTotalLabel: 'Paid Total',
    notesPrefix: 'Notes',
    lineItemsTitle: 'Line Items',
    noItemizedLinesTitle: 'No Itemized Lines',
    noMigratedLinesMessage: 'Historical migrated invoices may carry only summary totals.',
    paymentHistoryTitle: 'Payment History',
    loadingYourReceipts: 'Loading your payment receipts...',
    unableLoadReceipts: 'Unable to load receipts.',
    noPaymentReceiptsTitle: 'No Payment Receipts',
    noPortalReceiptsMessage: 'Official receipts for your payments will appear here.',
    paymentRefLabel: 'Payment Ref',
    amountPaidLabel: 'Amount Paid',
    officialReceiptTitle: 'Official Receipt',
    loadingReceiptDetail: 'Loading receipt detail...',
    unableLoadReceiptDetail: 'Unable to load receipt detail.',
    paymentNumberLabel: 'Payment Number',
    paymentMethodLabel: 'Payment Method',
    referenceNoLabel: 'Reference No',
    amountReceivedLabel: 'Amount Received',
    unallocatedCreditLabel: 'Unallocated Credit',
    allocatedInvoicesTitle: 'Allocated Invoices',
    noInvoiceAllocationsTitle: 'No Invoice Allocations',
    noInvoiceAllocationsMessage: 'This payment has not been applied to specific invoices.',
    loadingLoyaltyLedger: 'Loading loyalty ledger...',
    unableLoadLoyalty: 'Unable to load loyalty balance.',
    availableLoyaltyBalanceLabel: 'Available Loyalty Balance',
    lifetimeEarnedLabel: 'Lifetime Earned',
    lifetimeRedeemedLabel: 'Lifetime Redeemed',
    pointsLedgerTitle: 'Points Ledger',
    noLoyaltyActivityTitle: 'No Loyalty Activity Yet',
    noLoyaltyActivityMessage: 'Points earned or redeemed from store purchases will appear here.',
    balanceAfterLabel: 'Balance After',
    pointsUnitLabel: 'pts',
    queuedOfflineCheckoutsTitle: 'Queued Offline Checkouts',
    syncNowLabel: 'Sync Now',
    offlineKeyPreservedHint: 'Original Idempotency-Key preserved for safe retry.',
    queuedOfflineSingular: 'queued offline checkout',
    queuedOfflinePlural: 'queued offline checkouts',
    viewInvoiceLabel: 'View Invoice',
    posReadOnlyBanner: 'Your role has read-only POS visibility (missing sales.create permission).',
    posContextTitle: 'POS Context',
    loadingBranchesCustomers: 'Loading branches & customers...',
    unableLoadBranchCustomer: 'Unable to load branch or customer context.',
    branchLabel: 'Branch',
    customerLabel: 'Customer',
    walkInTag: 'Walk-in',
    productCatalogTitle: 'Product Catalog',
    searchProductsLabel: 'Search Products',
    searchProductsHint: 'SKU, barcode, or item name',
    clearProductSearchTooltip: 'Clear product search',
    loadingProducts: 'Loading products...',
    unableLoadCatalog: 'Unable to load product catalog.',
    noMatchingProductsTitle: 'No Matching Products',
    noMatchingProductsMessage: 'Adjust your search query to add items to the cart.',
    addButtonLabel: 'Add',
    activeCartTitle: 'Active Cart',
    clearLabel: 'Clear',
    cartEmptyTitle: 'Cart Is Empty',
    cartEmptyMessage: 'Tap Add on a product above to begin a POS checkout.',
    checkoutSummaryTitle: 'Checkout Summary',
    catalogSubtotalLabel: 'Catalog Subtotal',
    authoritativeGrandTotalLabel: 'Authoritative Grand Total',
    estimatedSubtotalLabel: 'Estimated Subtotal (Syncs on Calculate)',
    paymentMethodTitle: 'Payment Method',
    paymentCash: 'Cash',
    paymentBankTransfer: 'Bank Transfer',
    paymentCard: 'Card',
    paymentOther: 'Other',
    paymentCreditAccount: 'Credit (AR)',
    receiptNotesOptionalLabel: 'Receipt Notes (Optional)',
    receiptNotesHint: 'Counter note or delivery remark',
    completeCheckoutLabel: 'Complete Checkout',
    applyLabel: 'Apply',
    cancelLabel: 'Cancel',
    quantityLabel: 'Quantity',
    decimalsHint: 'Supports decimals up to 4 places',
    wholeUnitsHintPrefix: 'Whole units only for',
    enterPositiveQtyError: 'Enter a positive quantity',
    requiresWholeNumbersError: 'requires whole numbers',
    branchFilterLabel: 'Branch Filter',
    allBranchesLabel: 'All Branches',
    searchInventoryLabel: 'Search Inventory',
    searchInventoryHint: 'SKU or product name',
    clearInventorySearchTooltip: 'Clear inventory search',
    lowStockOnlyLabel: 'Low Stock Only',
    loadingStockBalances: 'Loading stock balances...',
    unableLoadInventory: 'Unable to load inventory.',
    noLowStockTitle: 'No Low-Stock Items',
    noLowStockMessage: 'All visible items meet or exceed their reorder threshold.',
    noInventoryTitle: 'No Inventory Records',
    noInventoryMessage: 'No stock items match your current filter.',
    onHandLabel: 'On Hand',
    reorderLevelLabel: 'Reorder Level',
    averageCostLabel: 'Average Cost',
    adjustStockLabel: 'Adjust Stock',
    adjustmentReasonLabel: 'Adjustment Reason',
    reasonCountCorrection: 'Count Correction',
    reasonDamage: 'Damage',
    reasonShrinkage: 'Shrinkage',
    reasonOpening: 'Opening Balance',
    quantityDeltaLabel: 'Quantity Delta',
    quantityDeltaHint: 'Use -2 for deduction or 10 for addition',
    nonZeroQtyError: 'Enter a non-zero quantity adjustment',
    unitCostLabel: 'Unit Cost',
    unitCostHint: 'Required when adding positive stock',
    unitCostPositiveError: 'Unit cost is required for positive stock adjustments',
    notesOptionalLabel: 'Notes (Optional)',
    notesAdjustmentHint: 'Shelf recount or damaged packaging',
    submitLabel: 'Submit',
    unableAdjustStock: 'Unable to adjust stock. Please try again.',
    loadingTenantInvoices: 'Loading tenant invoices...',
    noStaffInvoicesTitle: 'No Invoices Found',
    noStaffInvoicesMessage: 'Issued or migrated invoices matching this filter will appear here.',
    staffInvoiceDetailTitle: 'Staff Invoice Detail',
    loadingInvoice: 'Loading invoice...',
    voidReasonPrefix: 'Void Reason',
    noStaffLinesMessage: 'No item breakdown stored for this invoice.',
    loadingIssuedReceipts: 'Loading issued receipts...',
    noStaffReceiptsTitle: 'No Receipts Yet',
    noStaffReceiptsMessage: 'Issued customer payment receipts appear here.',
    staffReceiptDetailTitle: 'Staff Receipt Detail',
    loadingReceipt: 'Loading receipt...',
    methodShortLabel: 'Method',
    amountShortLabel: 'Amount',
    noAllocationsTitle: 'No Allocations',
    noStaffAllocationsMessage: 'No invoice allocations recorded for this receipt.',
    unexpectedCartCalcError: 'Unable to recalculate cart totals.',
    walkInMustTenderError: 'Walk-in customers must tender payment at checkout.',
    offlineQueuedInfo:
        'Offline mode: checkout saved to retry queue with preserved Idempotency-Key.',
    unexpectedCheckoutError: 'Unexpected checkout error. Please try again.',
    unexpectedQueueSyncError: 'Unexpected error syncing queued checkout.',
    checkoutCompletedPrefix: 'Checkout completed',
    updatedStockPrefix: 'Updated stock balance for',
    syncedQueuedPrefix: 'Synced',
  );

  static const AppL10n my = AppL10n._(
    localeCode: AppLocaleCode.my,
    appTitle: 'Retail ERP',
    restoringSession: 'လုပ်ငန်းခွင် အချက်အလက် ပြန်လည်ဖွင့်နေသည်...',
    sessionExpiredMessage: 'ဝင်ရောက်ချိန် သက်တမ်းကုန်သွားပါပြီ။ ထပ်မံဝင်ရောက်ပါ။',
    platformUnsupportedError:
        'ပလက်ဖောင်း စီမံခန့်ခွဲသူ အကောင့်များကို Web Console တွင်သာ အသုံးပြုနိုင်ပါသည်။',
    authFailedFallback: 'ဝင်ရောက်မှု မအောင်မြင်ပါ။ အချက်အလက်များကို စစ်ဆေးပြီး ထပ်စမ်းကြည့်ပါ။',
    customerPortalSignIn: 'ဖောက်သည် ပေါ်တယ် ဝင်ရောက်ရန်',
    staffMobileWorkspace: 'ဝန်ထမ်း မိုဘိုင်းလုပ်ငန်းခွင်',
    customerRoleTab: 'ဖောက်သည်',
    staffRoleTab: 'ဝန်ထမ်း',
    shopCodeLabel: 'ဆိုင်ကုဒ်',
    shopCodeHint: 'ဥပမာ - duwun-star-demo',
    shopCodeRequired: 'ဆိုင်ကုဒ် ထည့်သွင်းရန် လိုအပ်ပါသည်',
    shopCodeOptionalLabel: 'ဆိုင်ကုဒ် (မထည့်လည်းရသည်)',
    shopCodeOptionalHint: 'နောက်တစ်ဆင့်တွင် ရွေးချယ်လိုပါက ချန်ထားပါ',
    phoneNumberLabel: 'ဖုန်းနံပါတ်',
    phoneNumberHint: '09xxxxxxxxx',
    phoneInvalidError: 'မှန်ကန်သော ဖုန်းနံပါတ် ထည့်သွင်းပါ',
    passcodeLabel: 'လျှို့ဝှက်ကုဒ်',
    passcodeHint: 'ဖောက်သည် လျှို့ဝှက်ကုဒ် ထည့်ပါ',
    passcodeInvalidError: 'လျှို့ဝှက်ကုဒ်သည် အနည်းဆုံး ဂဏန်း ၄ လုံး ရှိရမည်',
    showPasscodeTooltip: 'လျှို့ဝှက်ကုဒ် ပြရန်',
    hidePasscodeTooltip: 'လျှို့ဝှက်ကုဒ် ဖုံးရန်',
    workEmailLabel: 'အလုပ်အီးမေးလ်',
    workEmailHint: 'name@company.com',
    workEmailInvalidError: 'မှန်ကန်သော အလုပ်အီးမေးလ် ထည့်ပါ',
    passwordLabel: 'စကားဝှက်',
    passwordHint: 'ဝန်ထမ်း စကားဝှက် ထည့်ပါ',
    passwordRequiredError: 'စကားဝှက် ထည့်သွင်းရန် လိုအပ်ပါသည်',
    showPasswordTooltip: 'စကားဝှက် ပြရန်',
    hidePasswordTooltip: 'စကားဝှက် ဖုံးရန်',
    signInCustomerPortal: 'ဖောက်သည် ပေါ်တယ်သို့ ဝင်မည်',
    signInStaffMode: 'ဝန်ထမ်း စနစ်သို့ ဝင်မည်',
    selectShopWorkspace: 'ဆိုင်လုပ်ငန်းခွင် ရွေးချယ်ရန်',
    signOutTooltip: 'ထွက်ရန်',
    switchShopTooltip: 'ဆိုင်လုပ်ငန်းခွင် ပြောင်းရန်',
    signedInAsPrefix: 'လက်ရှိဝင်ရောက်သူ',
    chooseWorkspaceHint:
        'POS အရောင်း၊ ကုန်လက်ကျန်နှင့် ဘောင်ချာများ အသုံးပြုရန် ဆိုင်လုပ်ငန်းခွင်ကို ရွေးပါ။',
    noActiveMembershipsTitle: 'သက်ဝင်ဆိုင် အဖွဲ့ဝင်မှု မရှိပါ',
    noActiveMembershipsMessage:
        'သင့်ဝန်ထမ်းအကောင့်ကို ဆိုင်တစ်ခုနှင့် ချိတ်ဆက်ပေးရန် စီမံခန့်ခွဲသူထံ တောင်းဆိုပါ။',
    ownerLabel: 'ပိုင်ရှင်',
    staffLabel: 'ဝန်ထမ်း',
    staffModeLabel: 'ဝန်ထမ်းစနစ်',
    customerPortalDefaultTitle: 'ဖောက်သည် ပေါ်တယ်',
    staffWorkspaceDefaultTitle: 'ဝန်ထမ်း လုပ်ငန်းခွင်',
    preferencesTooltip: 'အပြင်အဆင်နှင့် ဘာသာစကား',
    preferencesTitle: 'အပြင်အဆင်နှင့် ဘာသာစကား',
    appearanceLabel: 'အပြင်အဆင်',
    themeLight: 'အလင်း',
    themeDark: 'အမှောင်',
    themeSystem: 'စနစ်အတိုင်း',
    languageLabel: 'ဘာသာစကား',
    languageEnglish: 'English',
    languageMyanmar: 'မြန်မာ',
    savingPreferences: 'သိမ်းဆည်းနေပါသည်...',
    preferencesSaveErrorFallback:
        'အပြင်အဆင် သိမ်းဆည်း၍ မရပါ။ ယခင်အပြင်အဆင်သို့ ပြန်ပြောင်းထားပါသည်။',
    closeTooltip: 'ပိတ်ရန်',
    dismissErrorTooltip: 'အကြောင်းကြားချက် ပိတ်ရန်',
    retryLabel: 'ထပ်စမ်းမည်',
    loadingLabel: 'ဖွင့်နေပါသည်...',
    workspaceLiveDesc: 'ပင်မလုပ်ငန်းခွင် (Live)',
    workspaceUatDesc: 'UAT စမ်းသပ်ခန်း',
    workspaceDemoDesc: 'နမူနာဒေတာ (Demo)',
    portalNavOverview: 'ခြုံငုံသုံးသပ်ချက်',
    portalNavInvoices: 'ဘောင်ချာများ',
    portalNavReceipts: 'ငွေလက်ခံဖြတ်ပိုင်း',
    portalNavLoyalty: 'သစ္စာရှိ အမှတ်',
    staffNavPos: 'အရောင်းကောင်တာ (POS)',
    staffNavStock: 'ကုန်လက်ကျန်',
    staffNavInvoices: 'ဘောင်ချာများ',
    staffNavReceipts: 'ငွေလက်ခံ',
    staffPosTitle: 'အရောင်းကောင်တာ (POS)',
    staffInventoryTitle: 'ကုန်လက်ကျန်',
    statusFinalized: 'အတည်ပြုပြီး',
    statusMigrated: 'ယခင်စာရင်းဟောင်း',
    statusVoided: 'ပယ်ဖျက်ပြီး',
    statusDraft: 'မူကြမ်း',
    statusPosted: 'စာရင်းသွင်းပြီး',
    statusReversed: 'ပြန်ပယ်ဖျက်ပြီး',
    statusLowStock: 'လက်ကျန်နည်းနေသည်',
    statusActive: 'အသုံးပြုနေဆဲ',
    statusInactive: 'ပိတ်ထားသည်',
    loadingOverview: 'အကောင့် ခြုံငုံသုံးသပ်ချက် ဖွင့်နေသည်...',
    failedLoadProfile: 'ပရိုဖိုင် ဖွင့်၍ မရပါ။',
    creditLimitLabel: 'အကြွေးကန့်သတ်ချက်',
    outstandingBalanceLabel: 'ပေးရန်ကျန်ငွေ',
    reviewUnpaidInvoicesHint: 'မပေးရသေးသော ဘောင်ချာများ ကြည့်ရန်',
    allSettledHint: 'အားလုံး ရှင်းလင်းပြီး',
    loyaltyPointsLabel: 'သစ္စာရှိ အမှတ်',
    viewPointsLedgerHint: 'အမှတ်စာရင်း ကြည့်ရန်',
    recentInvoicesTitle: 'လတ်တလော ဘောင်ချာများ',
    viewAllLabel: 'အားလုံးကြည့်မည်',
    loadingRecentInvoices: 'လတ်တလော ဘောင်ချာများ ဖွင့်နေသည်...',
    unableLoadInvoices: 'ဘောင်ချာများ ဖွင့်၍ မရပါ။',
    noInvoicesTitle: 'ဘောင်ချာ မရှိသေးပါ',
    noPortalInvoicesMessage: 'ဤဆိုင်မှ ထုတ်ပေးသော ဘောင်ချာများ ဤနေရာတွင် ပေါ်လာပါမည်။',
    totalLabel: 'စုစုပေါင်း',
    remainingDueLabel: 'ပေးရန်ကျန်ငွေ',
    filterAll: 'အားလုံး',
    filterUnpaid: 'မပေးရသေး',
    filterFinalized: 'အတည်ပြုပြီး',
    filterMigrated: 'စာရင်းဟောင်း',
    filterVoided: 'ပယ်ဖျက်ပြီး',
    filterDraft: 'မူကြမ်း',
    loadingYourInvoices: 'သင့်ဘောင်ချာများ ဖွင့်နေသည်...',
    noMatchingInvoicesTitle: 'ကိုက်ညီသော ဘောင်ချာ မရှိပါ',
    noInvoicesYetMessage: 'သင့်တွင် ဘောင်ချာ မရှိသေးပါ။',
    noFilteredInvoicesMessage: 'ရွေးချယ်ထားသော စစ်ထုတ်မှုနှင့် ကိုက်ညီသည့် ဘောင်ချာ မတွေ့ပါ။',
    issuedLabel: 'ထုတ်ပေးရက်',
    grandTotalLabel: 'စုစုပေါင်းကျသင့်ငွေ',
    paidLabel: 'ပေးချေပြီး',
    outstandingDueLabel: 'ပေးရန်ကျန်ငွေ',
    invoiceDetailTitle: 'ဘောင်ချာ အသေးစိတ်',
    loadingInvoiceDetails: 'ဘောင်ချာ အသေးစိတ် ဖွင့်နေသည်...',
    unableLoadInvoiceDetail: 'ဘောင်ချာ အသေးစိတ် ဖွင့်၍ မရပါ။',
    subtotalLabel: 'ကုန်ပစ္စည်းတန်ဖိုး',
    discountLabel: 'လျှော့ဈေး',
    taxLabel: 'အခွန်',
    paidTotalLabel: 'ပေးချေပြီး စုစုပေါင်း',
    notesPrefix: 'မှတ်ချက်',
    lineItemsTitle: 'ပစ္စည်းစာရင်း',
    noItemizedLinesTitle: 'ပစ္စည်းအသေးစိတ် မရှိပါ',
    noMigratedLinesMessage: 'ယခင်စာရင်းဟောင်း ဘောင်ချာများတွင် စုစုပေါင်းငွေသာ ပါဝင်နိုင်ပါသည်။',
    paymentHistoryTitle: 'ငွေပေးချေမှု မှတ်တမ်း',
    loadingYourReceipts: 'ငွေလက်ခံဖြတ်ပိုင်းများ ဖွင့်နေသည်...',
    unableLoadReceipts: 'ငွေလက်ခံဖြတ်ပိုင်းများ ဖွင့်၍ မရပါ။',
    noPaymentReceiptsTitle: 'ငွေလက်ခံဖြတ်ပိုင်း မရှိပါ',
    noPortalReceiptsMessage: 'သင့်ငွေပေးချေမှု ဖြတ်ပိုင်းများ ဤနေရာတွင် ပေါ်လာပါမည်။',
    paymentRefLabel: 'ငွေပေးချေမှု အမှတ်',
    amountPaidLabel: 'ပေးချေငွေ',
    officialReceiptTitle: 'တရားဝင် ငွေလက်ခံဖြတ်ပိုင်း',
    loadingReceiptDetail: 'ဖြတ်ပိုင်း အသေးစိတ် ဖွင့်နေသည်...',
    unableLoadReceiptDetail: 'ဖြတ်ပိုင်း အသေးစိတ် ဖွင့်၍ မရပါ။',
    paymentNumberLabel: 'ငွေပေးချေမှု အမှတ်',
    paymentMethodLabel: 'ငွေပေးချေသည့် နည်းလမ်း',
    referenceNoLabel: 'ရည်ညွှန်းနံပါတ်',
    amountReceivedLabel: 'လက်ခံရရှိငွေ',
    unallocatedCreditLabel: 'ခွဲဝေမထားသေးသော ခရက်ဒစ်',
    allocatedInvoicesTitle: 'ချိတ်ဆက်ထားသော ဘောင်ချာများ',
    noInvoiceAllocationsTitle: 'ဘောင်ချာ ချိတ်ဆက်မှု မရှိပါ',
    noInvoiceAllocationsMessage: 'ဤငွေပေးချေမှုကို သီးခြားဘောင်ချာနှင့် မချိတ်ဆက်ရသေးပါ။',
    loadingLoyaltyLedger: 'သစ္စာရှိ အမှတ်စာရင်း ဖွင့်နေသည်...',
    unableLoadLoyalty: 'သစ္စာရှိ အမှတ်လက်ကျန် ဖွင့်၍ မရပါ။',
    availableLoyaltyBalanceLabel: 'အသုံးပြုနိုင်သော သစ္စာရှိ အမှတ်',
    lifetimeEarnedLabel: 'စုစုပေါင်း ရရှိအမှတ်',
    lifetimeRedeemedLabel: 'စုစုပေါင်း အသုံးပြုအမှတ်',
    pointsLedgerTitle: 'အမှတ်စာရင်း မှတ်တမ်း',
    noLoyaltyActivityTitle: 'အမှတ်မှတ်တမ်း မရှိသေးပါ',
    noLoyaltyActivityMessage: 'ဝယ်ယူမှုများမှ ရရှိ/အသုံးပြုသည့် အမှတ်များ ဤနေရာတွင် ပေါ်လာပါမည်။',
    balanceAfterLabel: 'နောက်ဆုံးလက်ကျန်',
    pointsUnitLabel: 'မှတ်',
    queuedOfflineCheckoutsTitle: 'အင်တာနက်မရှိချိန် သိမ်းထားသော အရောင်းများ',
    syncNowLabel: 'ယခုပို့မည်',
    offlineKeyPreservedHint: 'ထပ်မံပို့ရာတွင် Idempotency-Key မူရင်းအတိုင်း ထိန်းသိမ်းထားပါသည်။',
    queuedOfflineSingular: 'ခု အော့ဖ်လိုင်း စောင့်ဆိုင်းနေသည်',
    queuedOfflinePlural: 'ခု အော့ဖ်လိုင်း စောင့်ဆိုင်းနေသည်',
    viewInvoiceLabel: 'ဘောင်ချာကြည့်မည်',
    posReadOnlyBanner:
        'သင့်အကောင့်တွင် POS ကြည့်ရှုခွင့်သာ ရှိပါသည် (sales.create ခွင့်ပြုချက် မရှိပါ)။',
    posContextTitle: 'အရောင်းကောင်တာ ရွေးချယ်မှု',
    loadingBranchesCustomers: 'ဆိုင်ခွဲနှင့် ဖောက်သည်စာရင်း ဖွင့်နေသည်...',
    unableLoadBranchCustomer: 'ဆိုင်ခွဲ သို့မဟုတ် ဖောက်သည်စာရင်း ဖွင့်၍ မရပါ။',
    branchLabel: 'ဆိုင်ခွဲ',
    customerLabel: 'ဖောက်သည်',
    walkInTag: 'လက်ငင်းဝယ်သူ',
    productCatalogTitle: 'ကုန်ပစ္စည်း စာရင်း',
    searchProductsLabel: 'ကုန်ပစ္စည်း ရှာဖွေရန်',
    searchProductsHint: 'SKU၊ ဘားကုဒ် သို့မဟုတ် ပစ္စည်းအမည်',
    clearProductSearchTooltip: 'ပစ္စည်းရှာဖွေမှု ရှင်းရန်',
    loadingProducts: 'ကုန်ပစ္စည်းစာရင်း ဖွင့်နေသည်...',
    unableLoadCatalog: 'ကုန်ပစ္စည်းစာရင်း ဖွင့်၍ မရပါ။',
    noMatchingProductsTitle: 'ကိုက်ညီသော ကုန်ပစ္စည်း မရှိပါ',
    noMatchingProductsMessage: 'ဈေးခြင်းထဲ ထည့်ရန် ရှာဖွေစာသားကို ပြောင်းလဲစမ်းကြည့်ပါ။',
    addButtonLabel: 'ထည့်မည်',
    activeCartTitle: 'ရွေးချယ်ထားသော ခြင်း',
    clearLabel: 'ရှင်းမည်',
    cartEmptyTitle: 'ခြင်းထဲတွင် ပစ္စည်းမရှိပါ',
    cartEmptyMessage: 'POS အရောင်းစတင်ရန် အထက်ပါပစ္စည်းများမှ ထည့်မည် ကို နှိပ်ပါ။',
    checkoutSummaryTitle: 'ငွေရှင်း အကျဉ်းချုပ်',
    catalogSubtotalLabel: 'စာရင်းဈေး စုစုပေါင်း',
    authoritativeGrandTotalLabel: 'စုစုပေါင်း ကျသင့်ငွေ',
    estimatedSubtotalLabel: 'ခန့်မှန်းစုစုပေါင်း (တွက်ချက်မှုဖြင့် ညှိမည်)',
    paymentMethodTitle: 'ငွေပေးချေသည့် နည်းလမ်း',
    paymentCash: 'ငွေသား',
    paymentBankTransfer: 'ဘဏ်လွှဲ',
    paymentCard: 'ကတ်',
    paymentOther: 'အခြား',
    paymentCreditAccount: 'အကြွေးစာရင်း (AR)',
    receiptNotesOptionalLabel: 'ဖြတ်ပိုင်း မှတ်ချက် (မထည့်လည်းရသည်)',
    receiptNotesHint: 'ကောင်တာ မှတ်ချက် သို့မဟုတ် ပို့ဆောင်ရေး မှတ်ချက်',
    completeCheckoutLabel: 'အရောင်းအတည်ပြုမည်',
    applyLabel: 'အသုံးပြုမည်',
    cancelLabel: 'မလုပ်တော့ပါ',
    quantityLabel: 'အရေအတွက်',
    decimalsHint: 'ဒသမ ၄ နေရာအထိ ထည့်နိုင်သည်',
    wholeUnitsHintPrefix: 'ကိန်းပြည့်သာ ထည့်နိုင်သည့် ယူနစ် -',
    enterPositiveQtyError: 'သုညထက်ကြီးသော အရေအတွက် ထည့်ပါ',
    requiresWholeNumbersError: 'သည် ကိန်းပြည့်သာ လိုအပ်ပါသည်',
    branchFilterLabel: 'ဆိုင်ခွဲ စစ်ထုတ်မှု',
    allBranchesLabel: 'ဆိုင်ခွဲအားလုံး',
    searchInventoryLabel: 'ကုန်လက်ကျန် ရှာဖွေရန်',
    searchInventoryHint: 'SKU သို့မဟုတ် ကုန်ပစ္စည်းအမည်',
    clearInventorySearchTooltip: 'ကုန်လက်ကျန် ရှာဖွေမှု ရှင်းရန်',
    lowStockOnlyLabel: 'လက်ကျန်နည်းနေသည်များသာ',
    loadingStockBalances: 'ကုန်လက်ကျန်စာရင်း ဖွင့်နေသည်...',
    unableLoadInventory: 'ကုန်လက်ကျန်စာရင်း ဖွင့်၍ မရပါ။',
    noLowStockTitle: 'လက်ကျန်နည်းပစ္စည်း မရှိပါ',
    noLowStockMessage: 'မြင်ရသော ပစ္စည်းအားလုံး သတ်မှတ်အနိမ့်ဆုံးပမာဏအထက်တွင် ရှိပါသည်။',
    noInventoryTitle: 'ကုန်လက်ကျန် မှတ်တမ်း မရှိပါ',
    noInventoryMessage: 'ရွေးချယ်ထားသော စစ်ထုတ်မှုနှင့် ကိုက်ညီသည့် ကုန်ပစ္စည်း မရှိပါ။',
    onHandLabel: 'လက်ရှိပမာဏ',
    reorderLevelLabel: 'ပြန်မှာရမည့် အဆင့်',
    averageCostLabel: 'ပျမ်းမျှ ကုန်ကျစရိတ်',
    adjustStockLabel: 'လက်ကျန်ပြင်ဆင်မည်',
    adjustmentReasonLabel: 'ပြင်ဆင်ရသည့် အကြောင်းအရင်း',
    reasonCountCorrection: 'စာရင်းတိုက်ဆိုင်ပြင်ဆင်မှု',
    reasonDamage: 'ပျက်စီးမှု',
    reasonShrinkage: 'လျော့နည်းဆုံးရှုံးမှု',
    reasonOpening: 'စဖွင့်လက်ကျန်',
    quantityDeltaLabel: 'ပြောင်းလဲမည့် အရေအတွက်',
    quantityDeltaHint: 'နှုတ်ရန် -2 သို့မဟုတ် ပေါင်းရန် 10 ဟု ထည့်ပါ',
    nonZeroQtyError: 'သုညမဟုတ်သော ပြင်ဆင်မှုအရေအတွက် ထည့်ပါ',
    unitCostLabel: 'တစ်ခုချင်း ကုန်ကျစရိတ်',
    unitCostHint: 'အပေါင်းလက်ကျန် ထည့်ပါက မဖြစ်မနေ လိုအပ်သည်',
    unitCostPositiveError: 'အပေါင်းလက်ကျန် ထည့်သွင်းရာတွင် ကုန်ကျစရိတ် လိုအပ်ပါသည်',
    notesOptionalLabel: 'မှတ်ချက် (မထည့်လည်းရသည်)',
    notesAdjustmentHint: 'စင်ပေါ်ပြန်ရေတွက်ခြင်း သို့မဟုတ် ထုပ်ပိုးမှုပျက်စီးခြင်း',
    submitLabel: 'တင်သွင်းမည်',
    unableAdjustStock: 'ကုန်လက်ကျန် ပြင်ဆင်၍ မရပါ။ ထပ်မံကြိုးစားပါ။',
    loadingTenantInvoices: 'ဆိုင်ဘောင်ချာများ ဖွင့်နေသည်...',
    noStaffInvoicesTitle: 'ဘောင်ချာ မတွေ့ပါ',
    noStaffInvoicesMessage: 'ဤစစ်ထုတ်မှုနှင့် ကိုက်ညီသော ဘောင်ချာများ ဤနေရာတွင် ပေါ်လာပါမည်။',
    staffInvoiceDetailTitle: 'ဝန်ထမ်း ဘောင်ချာ အသေးစိတ်',
    loadingInvoice: 'ဘောင်ချာ ဖွင့်နေသည်...',
    voidReasonPrefix: 'ပယ်ဖျက်ရသည့် အကြောင်း',
    noStaffLinesMessage: 'ဤဘောင်ချာအတွက် ပစ္စည်းခွဲစာရင်း မရှိပါ။',
    loadingIssuedReceipts: 'ထုတ်ပေးပြီး ငွေလက်ခံဖြတ်ပိုင်းများ ဖွင့်နေသည်...',
    noStaffReceiptsTitle: 'ငွေလက်ခံဖြတ်ပိုင်း မရှိသေးပါ',
    noStaffReceiptsMessage:
        'ဖောက်သည်ထံ ထုတ်ပေးပြီးသော ငွေလက်ခံဖြတ်ပိုင်းများ ဤနေရာတွင် ပေါ်လာပါမည်။',
    staffReceiptDetailTitle: 'ဝန်ထမ်း ငွေလက်ခံ အသေးစိတ်',
    loadingReceipt: 'ဖြတ်ပိုင်း ဖွင့်နေသည်...',
    methodShortLabel: 'နည်းလမ်း',
    amountShortLabel: 'ပမာဏ',
    noAllocationsTitle: 'ချိတ်ဆက်မှု မရှိပါ',
    noStaffAllocationsMessage: 'ဤငွေလက်ခံဖြတ်ပိုင်းအတွက် ဘောင်ချာချိတ်ဆက်မှု မရှိပါ။',
    unexpectedCartCalcError: 'ဈေးခြင်း စုစုပေါင်း ပြန်တွက်၍ မရပါ။',
    walkInMustTenderError: 'လက်ငင်းဝယ်သူများသည် ငွေရှင်းချိန်တွင် ငွေပေးချေရပါမည်။',
    offlineQueuedInfo: 'အော့ဖ်လိုင်းမုဒ် - Idempotency-Key မူရင်းအတိုင်း ထိန်းသိမ်း၍ အရောင်းကို စောင့်ဆိုင်းစာရင်းသို့ သိမ်းပြီးပါပြီ။',
    unexpectedCheckoutError: 'ငွေရှင်းရာတွင် မမျှော်လင့်သော အမှားဖြစ်ပွားပါသည်။ ထပ်စမ်းကြည့်ပါ။',
    unexpectedQueueSyncError: 'စောင့်ဆိုင်းအရောင်း ပို့ရာတွင် မမျှော်လင့်သော အမှားဖြစ်ပွားပါသည်။',
    checkoutCompletedPrefix: 'အရောင်းပြီးမြောက်ပါပြီ',
    updatedStockPrefix: 'ကုန်လက်ကျန် ပြင်ဆင်ပြီးပါပြီ -',
    syncedQueuedPrefix: 'စောင့်ဆိုင်းအရောင်း',
  );
}
