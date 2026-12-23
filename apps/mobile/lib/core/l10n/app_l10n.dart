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

/// Strongly typed bilingual (`EN` / `MY`) dictionary for the Customer Portal
/// mobile app (`ADR-0009` / `ADR-0013`).
@immutable
class AppL10n {
  const AppL10n._({
    required this.localeCode,
    required this.appTitle,
    required this.restoringSession,
    required this.sessionRestoreFailedTitle,
    required this.sessionRestoreOfflineMessage,
    required this.sessionRestoreUnavailableMessage,
    required this.backToSignInLabel,
    required this.sessionExpiredMessage,
    // Auth
    required this.customerPortalSignIn,
    required this.phoneNumberLabel,
    required this.phoneNumberHint,
    required this.phoneInvalidError,
    required this.passcodeLabel,
    required this.passcodeHint,
    required this.passcodeInvalidError,
    required this.showPasscodeTooltip,
    required this.hidePasscodeTooltip,
    required this.signInCustomerPortal,
    required this.signOutTooltip,
    required this.customerPortalDefaultTitle,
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
    required this.clearSearchTooltip,
    required this.dismissErrorTooltip,
    required this.retryLabel,
    required this.loadMoreLabel,
    required this.reconnectActionLabel,
    required this.offlineBannerMessage,
    required this.refreshFailedFallback,
    required this.loadingLabel,
    required this.requestIdLabel,
    // Localized API & Transport Errors
    required this.errorNetworkOffline,
    required this.errorNetworkTimeout,
    required this.errorNetworkCleartext,
    required this.errorNetworkCertificate,
    required this.errorRequestCancelled,
    required this.errorInvalidCredentials,
    required this.errorAccountLocked,
    required this.errorTenantSuspended,
    required this.errorPortalAccountInactive,
    required this.errorCustomerOnlyApp,
    required this.errorRateLimited,
    required this.errorServiceUnavailable,
    required this.errorUnauthorized,
    required this.errorForbidden,
    required this.errorNotFound,
    required this.errorConflict,
    required this.errorValidation,
    required this.errorServerUnexpected,
    required this.authFailedFallback,
    // Navigation Tabs
    required this.portalNavOverview,
    required this.portalNavInvoices,
    required this.portalNavReceipts,
    required this.portalNavLoyalty,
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
    required this.dueDateLabel,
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
    required this.creditedTotalLabel,
    required this.returnedTotalLabel,
    required this.discountsTitle,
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
    // Payment methods & Receipts
    required this.paymentCash,
    required this.paymentBankTransfer,
    required this.paymentCard,
    required this.paymentOther,
    required this.paymentCreditAccount,
    // Diagnostics & Server URL
    required this.serverAndErrorLogsLabel,
    required this.viewErrorLogsAndServerSettings,
    required this.diagnosticsTitle,
    required this.supportInfoTitle,
    required this.viewSupportInfoLabel,
    required this.supportSummaryTitle,
    required this.supportSummaryDescription,
    required this.appVersionLabel,
    required this.latestRequestIdLabel,
    required this.noRecentRequestIdLabel,
    required this.copyReferenceIdLabel,
    required this.referenceIdCopiedMessage,
    required this.serverConnectionTitle,
    required this.activeServerUrlLabel,
    required this.configuredTenantCodeLabel,
    required this.serverUrlInputLabel,
    required this.serverUrlHint,
    required this.serverUrlLanHelper,
    required this.serverUrlInvalidError,
    required this.customUrlBadge,
    required this.defaultUrlBadge,
    required this.saveLabel,
    required this.resetLabel,
    required this.testConnectionLabel,
    required this.connectionSuccessLabel,
    required this.connectionFailedLabel,
    required this.serverUrlSavedMessage,
    required this.serverUrlResetMessage,
    required this.errorAndNetworkLogsTitle,
    required this.logFilterAll,
    required this.logFilterErrors,
    required this.logFilterHttp,
    required this.copyLogsLabel,
    required this.clearLogsLabel,
    required this.logsCopiedMessage,
    required this.logsClearedMessage,
    required this.noLogsTitle,
    required this.noLogsMessage,
    // Branding & Enriched Portal Info
    required this.loginBrandSubtitle,
    required this.kbzPayLabel,
    required this.wavePayLabel,
    required this.balanceSettledStatus,
    required this.balanceDueStatus,
    required this.reviewInvoicesAction,
    required this.viewInvoicesAction,
    required this.shopPhoneLabel,
    required this.shopAddressLabel,
    required this.walletInfoTitle,
    required this.creditUtilizationLabel,
    required this.searchInvoicesLabel,
    required this.searchInvoicesHint,
    required this.searchReceiptsLabel,
    required this.searchReceiptsHint,
    required this.clearFiltersAction,
    required this.signOutLabel,
    required this.accountSectionLabel,
    required this.copyWalletTooltip,
    required this.walletCopiedMessage,
  });

  final AppLocaleCode localeCode;
  final String appTitle;
  final String restoringSession;
  final String sessionRestoreFailedTitle;
  final String sessionRestoreOfflineMessage;
  final String sessionRestoreUnavailableMessage;
  final String backToSignInLabel;
  final String sessionExpiredMessage;

  final String customerPortalSignIn;
  final String phoneNumberLabel;
  final String phoneNumberHint;
  final String phoneInvalidError;
  final String passcodeLabel;
  final String passcodeHint;
  final String passcodeInvalidError;
  final String showPasscodeTooltip;
  final String hidePasscodeTooltip;
  final String signInCustomerPortal;
  final String signOutTooltip;
  final String customerPortalDefaultTitle;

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
  final String clearSearchTooltip;
  final String dismissErrorTooltip;
  final String retryLabel;
  final String loadMoreLabel;
  final String reconnectActionLabel;
  final String offlineBannerMessage;
  final String refreshFailedFallback;
  final String loadingLabel;
  final String requestIdLabel;

  final String errorNetworkOffline;
  final String errorNetworkTimeout;
  final String errorNetworkCleartext;
  final String errorNetworkCertificate;
  final String errorRequestCancelled;
  final String errorInvalidCredentials;
  final String errorAccountLocked;
  final String errorTenantSuspended;
  final String errorPortalAccountInactive;
  final String errorCustomerOnlyApp;
  final String errorRateLimited;
  final String errorServiceUnavailable;
  final String errorUnauthorized;
  final String errorForbidden;
  final String errorNotFound;
  final String errorConflict;
  final String errorValidation;
  final String errorServerUnexpected;
  final String authFailedFallback;

  final String portalNavOverview;
  final String portalNavInvoices;
  final String portalNavReceipts;
  final String portalNavLoyalty;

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
  final String dueDateLabel;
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
  final String creditedTotalLabel;
  final String returnedTotalLabel;
  final String discountsTitle;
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

  final String paymentCash;
  final String paymentBankTransfer;
  final String paymentCard;
  final String paymentOther;
  final String paymentCreditAccount;

  final String serverAndErrorLogsLabel;
  final String viewErrorLogsAndServerSettings;
  final String diagnosticsTitle;
  final String supportInfoTitle;
  final String viewSupportInfoLabel;
  final String supportSummaryTitle;
  final String supportSummaryDescription;
  final String appVersionLabel;
  final String latestRequestIdLabel;
  final String noRecentRequestIdLabel;
  final String copyReferenceIdLabel;
  final String referenceIdCopiedMessage;
  final String serverConnectionTitle;
  final String activeServerUrlLabel;
  final String configuredTenantCodeLabel;
  final String serverUrlInputLabel;
  final String serverUrlHint;
  final String serverUrlLanHelper;
  final String serverUrlInvalidError;
  final String customUrlBadge;
  final String defaultUrlBadge;
  final String saveLabel;
  final String resetLabel;
  final String testConnectionLabel;
  final String connectionSuccessLabel;
  final String connectionFailedLabel;
  final String serverUrlSavedMessage;
  final String serverUrlResetMessage;
  final String errorAndNetworkLogsTitle;
  final String logFilterAll;
  final String logFilterErrors;
  final String logFilterHttp;
  final String copyLogsLabel;
  final String clearLogsLabel;
  final String logsCopiedMessage;
  final String logsClearedMessage;
  final String noLogsTitle;
  final String noLogsMessage;
  final String loginBrandSubtitle;
  final String kbzPayLabel;
  final String wavePayLabel;
  final String balanceSettledStatus;
  final String balanceDueStatus;
  final String reviewInvoicesAction;
  final String viewInvoicesAction;
  final String shopPhoneLabel;
  final String shopAddressLabel;
  final String walletInfoTitle;
  final String creditUtilizationLabel;
  final String searchInvoicesLabel;
  final String searchInvoicesHint;
  final String searchReceiptsLabel;
  final String searchReceiptsHint;
  final String clearFiltersAction;
  final String signOutLabel;
  final String accountSectionLabel;
  final String copyWalletTooltip;
  final String walletCopiedMessage;

  static const LocalizationsDelegate<AppL10n> delegate = _AppL10nDelegate();

  static AppL10n of(BuildContext context) {
    return Localizations.of<AppL10n>(context, AppL10n) ?? en;
  }

  static AppL10n forLocale(AppLocaleCode code) => code == AppLocaleCode.my ? my : en;

  String rateLimitedWithSeconds(int seconds) => localeCode == AppLocaleCode.my
      ? 'တောင်းဆိုမှု အကြိမ်ရေ များနေပါသည်။ $seconds စက္ကန့်ခန့် စောင့်ပြီး ထပ်မံကြိုးစားပါ။'
      : 'Too many requests. Please wait $seconds seconds and try again.';

  /// Converts raw `UPPER_SNAKE_CASE` or `kebab-case` API enums into readable
  /// Title Case text so unknown codes never leak to the UI.
  static String humanizeEnum(String raw) {
    final trimmed = raw.trim();
    if (trimmed.isEmpty) {
      return '';
    }
    return trimmed
        .split(RegExp(r'[_\-\s]+'))
        .where((word) => word.isNotEmpty)
        .map(
          (word) =>
              '${word[0].toUpperCase()}${word.length > 1 ? word.substring(1).toLowerCase() : ''}',
        )
        .join(' ');
  }

  String invoiceStatusLabel(String status) => switch (status.trim().toUpperCase()) {
    'FINALIZED' => statusFinalized,
    'MIGRATED' => statusMigrated,
    'VOIDED' => statusVoided,
    'DRAFT' => statusDraft,
    _ => humanizeEnum(status),
  };

  String invoiceSourceTypeLabel(String sourceType) => switch (sourceType.trim().toUpperCase()) {
    'LIVE_SALE' => localeCode == AppLocaleCode.my ? 'တိုက်ရိုက်အရောင်း' : 'Live Sale',
    'HISTORICAL_MANUAL' =>
      localeCode == AppLocaleCode.my ? 'ယခင်စာရင်း (လက်ဖြင့်)' : 'Historical Manual',
    'HISTORICAL_IMPORT' =>
      localeCode == AppLocaleCode.my ? 'ယခင်စာရင်း (သွင်းယူ)' : 'Historical Import',
    _ => humanizeEnum(sourceType),
  };

  String discountTypeLabel(String type) => switch (type.trim().toUpperCase()) {
    'PERCENTAGE' =>
      localeCode == AppLocaleCode.my ? 'ရာခိုင်နှုန်း လျှော့ဈေး' : 'Percentage Discount',
    'FIXED' => localeCode == AppLocaleCode.my ? 'ပုံသေ လျှော့ဈေး' : 'Fixed Discount',
    'MANUAL' => localeCode == AppLocaleCode.my ? 'လက်ဖြင့် လျှော့ဈေး' : 'Manual Discount',
    'PROMO' ||
    'PROMOTION' => localeCode == AppLocaleCode.my ? 'ပရိုမိုးရှင်း လျှော့ဈေး' : 'Promo Discount',
    'LOYALTY' => localeCode == AppLocaleCode.my ? 'သစ္စာရှိ လျှော့ဈေး' : 'Loyalty Discount',
    _ => humanizeEnum(type),
  };

  String paymentStatusLabel(String status) => switch (status.trim().toUpperCase()) {
    'POSTED' => statusPosted,
    'REVERSED' => statusReversed,
    _ => humanizeEnum(status),
  };

  String paymentOptionLabel(String apiValue) => switch (apiValue.trim().toUpperCase()) {
    'CASH' => paymentCash,
    'BANK_TRANSFER' => paymentBankTransfer,
    'CARD' => paymentCard,
    'OTHER' => paymentOther,
    'CREDIT_ACCOUNT' => paymentCreditAccount,
    'LOYALTY' => localeCode == AppLocaleCode.my ? 'ဖောက်သည်အမှတ်' : 'Loyalty Points',
    'MMQR' => 'MMQR',
    'KPAY' => 'KBZPay (KPay)',
    'CREDIT_NOTE' => localeCode == AppLocaleCode.my ? 'ဆိုင်ခရက်ဒစ်' : 'Shop Credit',
    _ => humanizeEnum(apiValue),
  };

  String loyaltyTxTypeLabel(String txType) => switch (txType.trim().toUpperCase()) {
    'EARN' => localeCode == AppLocaleCode.my ? 'ရရှိအမှတ်' : 'Earned',
    'REDEEM' => localeCode == AppLocaleCode.my ? 'အသုံးပြုအမှတ်' : 'Redeemed',
    'ADJUST' => localeCode == AppLocaleCode.my ? 'ပြင်ဆင်ချက်' : 'Adjustment',
    'EXPIRE' => localeCode == AppLocaleCode.my ? 'သက်တမ်းကုန်' : 'Expired',
    'REVERSE' || 'REVERSAL' => localeCode == AppLocaleCode.my ? 'ပယ်ဖျက်ချက်' : 'Reversal',
    _ => humanizeEnum(txType),
  };

  String loyaltyReferenceTypeLabel(String refType) => switch (refType.trim().toUpperCase()) {
    'INVOICE' => localeCode == AppLocaleCode.my ? 'ဘောင်ချာ' : 'Invoice',
    'PAYMENT' => localeCode == AppLocaleCode.my ? 'ငွေပေးချေမှု' : 'Payment',
    'PAYMENT_ALLOCATION' =>
      localeCode == AppLocaleCode.my ? 'ငွေပေးချေမှု ချိတ်ဆက်ခြင်း' : 'Payment Allocation',
    'PAYMENT_REVERSAL' =>
      localeCode == AppLocaleCode.my ? 'ငွေပေးချေမှု ပယ်ဖျက်ခြင်း' : 'Payment Reversal',
    'SALES_RETURN_INVOICE' =>
      localeCode == AppLocaleCode.my ? 'ပြန်သွင်းကုန် ဘောင်ချာ' : 'Sales Return',
    'EXPIRY_SWEEP' => localeCode == AppLocaleCode.my ? 'အမှတ်သက်တမ်းကုန်ဆုံးမှု' : 'Points Expiry',
    'MANUAL_ADJUSTMENT' =>
      localeCode == AppLocaleCode.my ? 'လက်ဖြင့်ပြင်ဆင်မှု' : 'Manual Adjustment',
    'RETURN' => localeCode == AppLocaleCode.my ? 'ပြန်သွင်းကုန်' : 'Return',
    'SYSTEM' => localeCode == AppLocaleCode.my ? 'စနစ်' : 'System',
    _ => humanizeEnum(refType),
  };

  static const AppL10n en = AppL10n._(
    localeCode: AppLocaleCode.en,
    appTitle: 'Duwun Star Customer',
    restoringSession: 'Restoring customer session...',
    sessionRestoreFailedTitle: 'Unable to Restore Session',
    sessionRestoreOfflineMessage: 'Unable to reach the server right now. Your saved sign-in is preserved — check your internet connection and tap Retry.',
    sessionRestoreUnavailableMessage: 'The service is temporarily unavailable. Your saved sign-in is preserved — please tap Retry in a moment.',
    backToSignInLabel: 'Back to Sign In',
    sessionExpiredMessage: 'Your session expired. Please sign in again.',
    customerPortalSignIn: 'Customer Portal Sign In',
    phoneNumberLabel: 'Phone Number',
    phoneNumberHint: '09xxxxxxxxx',
    phoneInvalidError: 'Enter a valid phone number',
    passcodeLabel: 'Passcode',
    passcodeHint: 'Enter your customer passcode',
    passcodeInvalidError: 'Passcode must be 6 to 12 digits',
    showPasscodeTooltip: 'Show passcode',
    hidePasscodeTooltip: 'Hide passcode',
    signInCustomerPortal: 'Sign In to Customer Portal',
    signOutTooltip: 'Sign out',
    customerPortalDefaultTitle: 'Customer Portal',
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
    clearSearchTooltip: 'Clear search',
    dismissErrorTooltip: 'Dismiss error',
    retryLabel: 'Retry',
    loadMoreLabel: 'Load More',
    reconnectActionLabel: 'Reconnect',
    offlineBannerMessage: 'You appear to be offline. Showing available data.',
    refreshFailedFallback: 'Unable to refresh right now. Showing latest loaded data.',
    loadingLabel: 'Loading...',
    requestIdLabel: 'Reference ID',
    errorNetworkOffline:
        'Unable to reach the server. Please check your internet connection and try again.',
    errorNetworkTimeout:
        'The connection timed out. Please check your internet connection and try again.',
    errorNetworkCleartext:
        'Insecure HTTP connection was blocked. Please use an HTTPS server address.',
    errorNetworkCertificate:
        'Secure connection verification failed. Please check your network or device date and time.',
    errorRequestCancelled: 'The request was cancelled. Please try again.',
    errorInvalidCredentials: 'Invalid phone number or passcode. Please check and try again.',
    errorAccountLocked: 'Too many failed sign-in attempts. Your account is temporarily locked — please try again later.',
    errorTenantSuspended:
        'This shop portal is currently unavailable. Please contact the shop directly.',
    errorPortalAccountInactive:
        'Your customer portal access is inactive. Please contact the shop for assistance.',
    errorCustomerOnlyApp: 'This mobile app is for customers only. Staff and administrators must sign in through the web portal.',
    errorRateLimited: 'Too many requests. Please wait a moment and try again.',
    errorServiceUnavailable: 'The service is temporarily unavailable. Please try again shortly.',
    errorUnauthorized: 'Your session is no longer valid. Please sign in again.',
    errorForbidden: 'You do not have permission to view this information.',
    errorNotFound: 'The requested record could not be found.',
    errorConflict: 'This record was updated elsewhere. Please refresh and try again.',
    errorValidation: 'Please check the entered details and try again.',
    errorServerUnexpected: 'Something went wrong on our end. Please try again.',
    authFailedFallback: 'Authentication failed. Please verify your details and try again.',
    portalNavOverview: 'Overview',
    portalNavInvoices: 'Invoices',
    portalNavReceipts: 'Receipts',
    portalNavLoyalty: 'Loyalty',
    statusFinalized: 'Finalized',
    statusMigrated: 'Migrated',
    statusVoided: 'Voided',
    statusDraft: 'Draft',
    statusPosted: 'Posted',
    statusReversed: 'Reversed',
    statusLowStock: 'Low Stock',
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
    dueDateLabel: 'Due',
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
    creditedTotalLabel: 'Credits Applied',
    returnedTotalLabel: 'Returns Applied',
    discountsTitle: 'Discounts Applied',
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
    paymentCash: 'Cash',
    paymentBankTransfer: 'KBZPay / WavePay / Bank',
    paymentCard: 'Card',
    paymentOther: 'Other',
    paymentCreditAccount: 'Credit (AR)',
    serverAndErrorLogsLabel: 'Server & Error Logs',
    viewErrorLogsAndServerSettings: 'View Error Logs & Server Settings',
    diagnosticsTitle: 'Diagnostics & Server Logs',
    supportInfoTitle: 'Support & Diagnostics',
    viewSupportInfoLabel: 'View Support & Reference ID',
    supportSummaryTitle: 'Support Information',
    supportSummaryDescription:
        'Share the reference ID below with shop support if you need assistance.',
    appVersionLabel: 'App Version',
    latestRequestIdLabel: 'Latest Reference ID',
    noRecentRequestIdLabel: 'No reference ID recorded in this session',
    copyReferenceIdLabel: 'Copy Reference ID',
    referenceIdCopiedMessage: 'Reference ID copied to clipboard.',
    serverConnectionTitle: 'Dev Server Connection',
    activeServerUrlLabel: 'Active Server URL',
    configuredTenantCodeLabel: 'Configured Tenant Code',
    serverUrlInputLabel: 'Server URL',
    serverUrlHint: 'http://192.168.100.43:4000',
    serverUrlLanHelper: 'On a physical phone over Wi-Fi, enter your computer LAN IP (e.g. http://192.168.100.43:4000).',
    serverUrlInvalidError: 'Enter a valid http:// or https:// URL with a host',
    customUrlBadge: 'Custom',
    defaultUrlBadge: 'Default',
    saveLabel: 'Save',
    resetLabel: 'Reset',
    testConnectionLabel: 'Test Connection',
    connectionSuccessLabel: 'Connected',
    connectionFailedLabel: 'Connection failed',
    serverUrlSavedMessage: 'Server URL saved.',
    serverUrlResetMessage: 'Server URL reset to build default.',
    errorAndNetworkLogsTitle: 'Error & Network Logs',
    logFilterAll: 'All',
    logFilterErrors: 'Errors',
    logFilterHttp: 'HTTP',
    copyLogsLabel: 'Copy',
    clearLogsLabel: 'Clear',
    logsCopiedMessage: 'Diagnostics logs copied to clipboard.',
    logsClearedMessage: 'Logs cleared.',
    noLogsTitle: 'No Matching Logs',
    noLogsMessage: 'Network requests, errors, and diagnostics appear here.',
    loginBrandSubtitle: 'Electronics & Electrical Customer Portal',
    kbzPayLabel: 'KBZPay',
    wavePayLabel: 'WavePay',
    balanceSettledStatus: 'Account Settled',
    balanceDueStatus: 'Balance Due',
    reviewInvoicesAction: 'Review Unpaid Invoices',
    viewInvoicesAction: 'View Invoices',
    shopPhoneLabel: 'Shop Phone',
    shopAddressLabel: 'Shop Address',
    walletInfoTitle: 'Accepted E-Wallets',
    creditUtilizationLabel: 'Credit Used',
    searchInvoicesLabel: 'Search invoices',
    searchInvoicesHint: 'Search by invoice # or type...',
    searchReceiptsLabel: 'Search receipts',
    searchReceiptsHint: 'Search by receipt #, ref, or method...',
    clearFiltersAction: 'Clear Search',
    signOutLabel: 'Sign Out',
    accountSectionLabel: 'Signed-In Account',
    copyWalletTooltip: 'Copy wallet number',
    walletCopiedMessage: 'Wallet number copied to clipboard.',
  );

  static const AppL10n my = AppL10n._(
    localeCode: AppLocaleCode.my,
    appTitle: 'ဓူဝံကြယ် ဖောက်သည်အက်ပ်',
    restoringSession: 'ဖောက်သည် အချက်အလက် ပြန်လည်ဖွင့်နေသည်...',
    sessionRestoreFailedTitle: 'အကောင့်ပြန်လည်ချိတ်ဆက်၍ မရသေးပါ',
    sessionRestoreOfflineMessage: 'လက်ရှိတွင် ဆာဗာသို့ ချိတ်ဆက်၍ မရသေးပါ။ သင့်အကောင့်ဝင်ရောက်မှုကို သိမ်းဆည်းထားဆဲဖြစ်ပါသည် — အင်တာနက်ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်စမ်းမည် ကို နှိပ်ပါ။',
    sessionRestoreUnavailableMessage: 'ဝန်ဆောင်မှု ခေတ္တမရရှိနိုင်သေးပါ။ သင့်အကောင့်ဝင်ရောက်မှုကို သိမ်းဆည်းထားဆဲဖြစ်ပါသည် — ခေတ္တစောင့်ပြီး ထပ်စမ်းမည် ကို နှိပ်ပါ။',
    backToSignInLabel: 'အကောင့်ပြန်ဝင်ရန်',
    sessionExpiredMessage: 'ဝင်ရောက်ချိန် သက်တမ်းကုန်သွားပါပြီ။ ထပ်မံဝင်ရောက်ပါ။',
    customerPortalSignIn: 'ဖောက်သည် ပေါ်တယ် ဝင်ရောက်ရန်',
    phoneNumberLabel: 'ဖုန်းနံပါတ်',
    phoneNumberHint: '09xxxxxxxxx',
    phoneInvalidError: 'မှန်ကန်သော ဖုန်းနံပါတ် ထည့်သွင်းပါ',
    passcodeLabel: 'လျှို့ဝှက်ကုဒ်',
    passcodeHint: 'ဖောက်သည် လျှို့ဝှက်ကုဒ် ထည့်ပါ',
    passcodeInvalidError: 'လျှို့ဝှက်ကုဒ်သည် ဂဏန်း ၆ လုံးမှ ၁၂ လုံးအတွင်း ရှိရမည်',
    showPasscodeTooltip: 'လျှို့ဝှက်ကုဒ် ပြရန်',
    hidePasscodeTooltip: 'လျှို့ဝှက်ကုဒ် ဖုံးရန်',
    signInCustomerPortal: 'ဖောက်သည် ပေါ်တယ်သို့ ဝင်မည်',
    signOutTooltip: 'ထွက်ရန်',
    customerPortalDefaultTitle: 'ဖောက်သည် ပေါ်တယ်',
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
    clearSearchTooltip: 'ရှာဖွေမှု ရှင်းမည်',
    dismissErrorTooltip: 'အကြောင်းကြားချက် ပိတ်ရန်',
    retryLabel: 'ထပ်စမ်းမည်',
    loadMoreLabel: 'နောက်ထပ် ကြည့်မည်',
    reconnectActionLabel: 'ပြန်ချိတ်ဆက်မည်',
    offlineBannerMessage:
        'အင်တာနက်ချိတ်ဆက်မှု ပြတ်တောက်နေပါသည်။ ရရှိပြီးသား အချက်အလက်များကို ပြသထားပါသည်။',
    refreshFailedFallback:
        'လက်ရှိတွင် အသစ်ပြန်ဖွင့်၍ မရသေးပါ။ နောက်ဆုံးရရှိထားသော အချက်အလက်များကို ပြသထားပါသည်။',
    loadingLabel: 'ဖွင့်နေပါသည်...',
    requestIdLabel: 'ရည်ညွှန်းအမှတ်',
    errorNetworkOffline:
        'ဆာဗာသို့ ချိတ်ဆက်၍ မရပါ။ အင်တာနက်ချိတ်ဆက်မှုကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။',
    errorNetworkTimeout: 'ဆာဗာချိတ်ဆက်ချိန် ကုန်ဆုံးသွားပါသည်။ အင်တာနက်စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။',
    errorNetworkCleartext:
        'မလုံခြုံသော HTTP ချိတ်ဆက်မှုကို ပိတ်ပင်ထားပါသည်။ HTTPS ဆာဗာလိပ်စာကို အသုံးပြုပါ။',
    errorNetworkCertificate:
        'လုံခြုံရေးလက်မှတ် စစ်ဆေးမှု မအောင်မြင်ပါ။ ကွန်ရက် သို့မဟုတ် ဖုန်းအချိန်ကို စစ်ဆေးပါ။',
    errorRequestCancelled: 'တောင်းဆိုမှုကို ပယ်ဖျက်လိုက်ပါသည်။ ထပ်မံကြိုးစားပါ။',
    errorInvalidCredentials:
        'ဖုန်းနံပါတ် သို့မဟုတ် လျှို့ဝှက်ကုဒ် မှားယွင်းနေပါသည်။ ပြန်လည်စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။',
    errorAccountLocked: 'ဝင်ရောက်ရန် ကြိုးစားမှု အကြိမ်ရေ များသွားသောကြောင့် အကောင့်ကို ခေတ္တပိတ်ထားပါသည်။ ခေတ္တစောင့်ပြီးမှ ထပ်မံကြိုးစားပါ။',
    errorTenantSuspended: 'ဤဆိုင်၏ ပေါ်တယ်ဝန်ဆောင်မှုကို လက်ရှိတွင် အသုံးပြု၍ မရနိုင်သေးပါ။ ဆိုင်သို့ တိုက်ရိုက်ဆက်သွယ်ပါ။',
    errorPortalAccountInactive:
        'သင့်ဖောက်သည်ပေါ်တယ် အကောင့်ကို ပိတ်ထားပါသည်။ အကူအညီရယူရန် ဆိုင်သို့ ဆက်သွယ်ပါ။',
    errorCustomerOnlyApp:
        'ဤမိုဘိုင်းအက်ပ်သည် ဖောက်သည်များအတွက်သာ ဖြစ်ပါသည်။ ဝန်ထမ်းများသည် ဝဘ်ပေါ်တယ်မှ ဝင်ရောက်ပါ။',
    errorRateLimited: 'တောင်းဆိုမှု အကြိမ်ရေ များနေပါသည်။ ခေတ္တစောင့်ပြီး ထပ်မံကြိုးစားပါ။',
    errorServiceUnavailable: 'ဝန်ဆောင်မှု ခေတ္တမရရှိနိုင်သေးပါ။ ခဏအကြာတွင် ထပ်မံကြိုးစားပါ။',
    errorUnauthorized: 'သင့်အကောင့်ဝင်ရောက်မှု သက်တမ်းကုန်သွားပါပြီ။ ထပ်မံဝင်ရောက်ပါ။',
    errorForbidden: 'ဤအချက်အလက်ကို ကြည့်ရှုရန် ခွင့်ပြုချက် မရှိပါ။',
    errorNotFound: 'တောင်းဆိုထားသော အချက်အလက်ကို မတွေ့ရှိပါ။',
    errorConflict: 'အချက်အလက် ပြောင်းလဲသွားပါသည်။ အသစ်ပြန်လည်ဖွင့်ပြီး ထပ်မံကြိုးစားပါ။',
    errorValidation: 'ထည့်သွင်းထားသော အချက်အလက်များကို ပြန်လည်စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။',
    errorServerUnexpected: 'စနစ်အတွင်း အမှားအယွင်းတစ်ခု ဖြစ်ပွားခဲ့ပါသည်။ ထပ်မံကြိုးစားပါ။',
    authFailedFallback: 'ဝင်ရောက်မှု မအောင်မြင်ပါ။ အချက်အလက်များကို စစ်ဆေးပြီး ထပ်မံကြိုးစားပါ။',
    portalNavOverview: 'ခြုံငုံသုံးသပ်ချက်',
    portalNavInvoices: 'ဘောင်ချာများ',
    portalNavReceipts: 'ဖြတ်ပိုင်းများ',
    portalNavLoyalty: 'သစ္စာရှိ အမှတ်',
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
    dueDateLabel: 'ပေးချေရမည့်ရက်',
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
    creditedTotalLabel: 'ခရက်ဒစ် လျှော့နှုတ်ငွေ',
    returnedTotalLabel: 'ပြန်သွင်းကုန် လျှော့နှုတ်ငွေ',
    discountsTitle: 'လျှော့ဈေးအသေးစိတ်',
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
    paymentCash: 'ငွေသား',
    paymentBankTransfer: 'KBZPay / WavePay / ဘဏ်လွှဲ',
    paymentCard: 'ဘဏ်ကတ်',
    paymentOther: 'အခြား',
    paymentCreditAccount: 'အကြွေး',
    serverAndErrorLogsLabel: 'ဆာဗာနှင့် အမှားမှတ်တမ်းများ',
    viewErrorLogsAndServerSettings: 'အမှားမှတ်တမ်းနှင့် ဆာဗာဆက်တင် ကြည့်ရန်',
    diagnosticsTitle: 'စစ်ဆေးချက်နှင့် ဆာဗာမှတ်တမ်းများ',
    supportInfoTitle: 'အကူအညီနှင့် စစ်ဆေးချက်',
    viewSupportInfoLabel: 'အကူအညီနှင့် ရည်ညွှန်းအမှတ် ကြည့်ရန်',
    supportSummaryTitle: 'အကူအညီ အချက်အလက်',
    supportSummaryDescription: 'အကူအညီ လိုအပ်ပါက အောက်ပါ ရည်ညွှန်းအမှတ်ကို ဆိုင်သို့ ပေးပို့ပါ။',
    appVersionLabel: 'အက်ပ်ဗားရှင်း',
    latestRequestIdLabel: 'နောက်ဆုံး ရည်ညွှန်းအမှတ်',
    noRecentRequestIdLabel: 'ဤအကြိမ်တွင် ရည်ညွှန်းအမှတ် မရှိသေးပါ',
    copyReferenceIdLabel: 'ရည်ညွှန်းအမှတ် ကူးယူမည်',
    referenceIdCopiedMessage: 'ရည်ညွှန်းအမှတ်ကို ကူးယူပြီးပါပြီ။',
    serverConnectionTitle: 'စမ်းသပ်ဆာဗာ ချိတ်ဆက်မှု',
    activeServerUrlLabel: 'လက်ရှိ ဆာဗာလိပ်စာ',
    configuredTenantCodeLabel: 'သတ်မှတ်ထားသော ဆိုင်ကုဒ်',
    serverUrlInputLabel: 'ဆာဗာလိပ်စာ',
    serverUrlHint: 'http://192.168.100.43:4000',
    serverUrlLanHelper: 'Wi-Fi ဖြင့် စမ်းသပ်သော ဖုန်းများသည် ကွန်ပျူတာ၏ LAN IP (ဥပမာ - http://192.168.100.43:4000) ကို ထည့်သုံးပါ။',
    serverUrlInvalidError: 'မှန်ကန်သော http:// သို့မဟုတ် https:// ဆာဗာလိပ်စာ ထည့်ပါ',
    customUrlBadge: 'ကိုယ်ပိုင်',
    defaultUrlBadge: 'မူလ',
    saveLabel: 'သိမ်းမည်',
    resetLabel: 'မူလအတိုင်း',
    testConnectionLabel: 'ချိတ်ဆက်မှု စမ်းသပ်မည်',
    connectionSuccessLabel: 'ချိတ်ဆက်မှု အောင်မြင်ပါသည်',
    connectionFailedLabel: 'ချိတ်ဆက်မှု မအောင်မြင်ပါ',
    serverUrlSavedMessage: 'ဆာဗာလိပ်စာ သိမ်းပြီးပါပြီ။',
    serverUrlResetMessage: 'ဆာဗာလိပ်စာကို မူလတန်ဖိုးသို့ ပြန်သတ်မှတ်ပြီးပါပြီ။',
    errorAndNetworkLogsTitle: 'အမှားနှင့် ကွန်ရက်မှတ်တမ်းများ',
    logFilterAll: 'အားလုံး',
    logFilterErrors: 'အမှားများ',
    logFilterHttp: 'HTTP',
    copyLogsLabel: 'ကူးယူမည်',
    clearLogsLabel: 'ရှင်းမည်',
    logsCopiedMessage: 'စစ်ဆေးချက်မှတ်တမ်းများကို ကူးယူပြီးပါပြီ။',
    logsClearedMessage: 'မှတ်တမ်းများကို ရှင်းလင်းပြီးပါပြီ။',
    noLogsTitle: 'မှတ်တမ်း မရှိသေးပါ',
    noLogsMessage: 'ကွန်ရက်တောင်းဆိုမှုများ၊ အမှားများနှင့် စစ်ဆေးချက်များ ဤနေရာတွင် ပေါ်လာပါမည်။',
    loginBrandSubtitle: 'လျှပ်စစ်နှင့် အီလက်ထရောနစ် ဖောက်သည် ပေါ်တယ်',
    kbzPayLabel: 'KBZPay',
    wavePayLabel: 'WavePay',
    balanceSettledStatus: 'အကြွေးရှင်းပြီး',
    balanceDueStatus: 'ပေးချေရန်ကျန်',
    reviewInvoicesAction: 'မပေးရသေးသော ဘောင်ချာများ ကြည့်ရန်',
    viewInvoicesAction: 'ဘောင်ချာများ ကြည့်ရန်',
    shopPhoneLabel: 'ဆိုင်ဖုန်း',
    shopAddressLabel: 'ဆိုင်လိပ်စာ',
    walletInfoTitle: 'လက်ခံသော အီးပိုက်ဆံအိတ်များ',
    creditUtilizationLabel: 'အကြွေးသုံးစွဲမှု',
    searchInvoicesLabel: 'ဘောင်ချာ ရှာရန်',
    searchInvoicesHint: 'ဘောင်ချာနံပါတ် သို့မဟုတ် အမျိုးအစားဖြင့် ရှာပါ...',
    searchReceiptsLabel: 'ဖြတ်ပိုင်း ရှာရန်',
    searchReceiptsHint: 'ဖြတ်ပိုင်းနံပါတ် သို့မဟုတ် နည်းလမ်းဖြင့် ရှာပါ...',
    clearFiltersAction: 'ရှာဖွေမှု ရှင်းမည်',
    signOutLabel: 'အကောင့်မှ ထွက်မည်',
    accountSectionLabel: 'ဝင်ရောက်ထားသော အကောင့်',
    copyWalletTooltip: 'အကောင့်နံပါတ် ကူးယူမည်',
    walletCopiedMessage: 'အကောင့်နံပါတ်ကို ကူးယူပြီးပါပြီ။',
  );
}
