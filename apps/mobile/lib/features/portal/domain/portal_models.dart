import '../../../core/money/money_formatter.dart';
import '../../../core/preferences/preferences_models.dart';

class PortalPageMeta {
  const PortalPageMeta({
    this.page = 1,
    this.limit = 25,
    this.totalItems = 0,
    this.totalPages = 1,
    this.hasNextPage,
  });

  final int page;
  final int limit;
  final int totalItems;
  final int totalPages;
  final bool? hasNextPage;

  bool get hasMore =>
      hasNextPage ?? (page < totalPages || (limit > 0 && (page * limit) < totalItems));

  factory PortalPageMeta.fromJson(
    Map<String, dynamic>? json, {
    int fallbackPage = 1,
    int fallbackLimit = 25,
    int fallbackItemCount = 0,
  }) {
    if (json == null || json.isEmpty) {
      return PortalPageMeta(
        page: fallbackPage,
        limit: fallbackLimit,
        totalItems: fallbackItemCount,
        totalPages: 1,
        hasNextPage: false,
      );
    }
    final page = (json['page'] as num?)?.toInt() ?? fallbackPage;
    final limit = (json['limit'] as num?)?.toInt() ?? fallbackLimit;
    final totalItems =
        (json['totalItems'] as num?)?.toInt() ??
        (json['total'] as num?)?.toInt() ??
        fallbackItemCount;
    final computedTotalPages = limit > 0 && totalItems > 0
        ? ((totalItems + limit - 1) ~/ limit)
        : 1;
    final totalPages = (json['totalPages'] as num?)?.toInt() ?? computedTotalPages;
    final hasNextPage = json['hasNextPage'] as bool?;
    return PortalPageMeta(
      page: page < 1 ? 1 : page,
      limit: limit < 1 ? fallbackLimit : limit,
      totalItems: totalItems < 0 ? fallbackItemCount : totalItems,
      totalPages: totalPages < 1 ? 1 : totalPages,
      hasNextPage: hasNextPage,
    );
  }
}

class PortalPaginatedList<T> {
  const PortalPaginatedList({required this.items, this.meta = const PortalPageMeta()});

  const PortalPaginatedList.singlePage(this.items)
    : meta = const PortalPageMeta(page: 1, limit: 25, totalPages: 1, hasNextPage: false);

  final List<T> items;
  final PortalPageMeta meta;

  int get page => meta.page;
  int get limit => meta.limit;
  int get totalItems => meta.totalItems > 0 ? meta.totalItems : items.length;
  int get totalPages => meta.totalPages;
  bool get hasMore => meta.hasMore;
  bool get isEmpty => items.isEmpty;
  bool get isNotEmpty => items.isNotEmpty;
}

class PortalProfile {
  const PortalProfile({
    required this.customerId,
    required this.customerUserId,
    required this.tenantId,
    required this.tenantSlug,
    required this.tenantName,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.code,
    required this.name,
    required this.phone,
    required this.outstandingArBalance,
    required this.loyaltyBalance,
    required this.isActive,
    this.tenantNameSecondary,
    this.nameSecondary,
    this.email,
    this.address,
    this.creditLimit,
    this.lastLoginAt,
    this.preferences,
  });

  final String customerId;
  final String customerUserId;
  final String tenantId;
  final String tenantSlug;
  final String tenantName;
  final String? tenantNameSecondary;
  final String defaultCurrency;
  final int currencyScale;
  final String code;
  final String name;
  final String? nameSecondary;
  final String phone;
  final String? email;
  final String? address;
  final String? creditLimit;
  final String outstandingArBalance;
  final String loyaltyBalance;
  final bool isActive;
  final String? lastLoginAt;
  final PortalPreferences? preferences;

  factory PortalProfile.fromJson(Map<String, dynamic> json) {
    final rawPrefs = json['preferences'];
    return PortalProfile(
      customerId: json['customerId'] as String? ?? '',
      customerUserId: json['customerUserId'] as String? ?? '',
      tenantId: json['tenantId'] as String? ?? '',
      tenantSlug: json['tenantSlug'] as String? ?? '',
      tenantName: json['tenantName'] as String? ?? '',
      tenantNameSecondary: json['tenantNameSecondary'] as String?,
      defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
      currencyScale: (json['currencyScale'] as num?)?.toInt() ?? MoneyFormatter.defaultMoneyScale,
      code: json['code'] as String? ?? '',
      name: json['name'] as String? ?? '',
      nameSecondary: json['nameSecondary'] as String?,
      phone: json['phone'] as String? ?? '',
      email: json['email'] as String?,
      address: json['address'] as String?,
      creditLimit: json['creditLimit'] as String?,
      outstandingArBalance: json['outstandingArBalance'] as String? ?? '0',
      loyaltyBalance: json['loyaltyBalance'] as String? ?? '0',
      isActive: json['isActive'] as bool? ?? true,
      lastLoginAt: json['lastLoginAt'] as String?,
      preferences: rawPrefs is Map<String, dynamic> ? PortalPreferences.fromJson(rawPrefs) : null,
    );
  }
}

class PortalInvoiceSummary {
  const PortalInvoiceSummary({
    required this.id,
    required this.sourceType,
    required this.status,
    required this.issuedAt,
    required this.subtotal,
    required this.discountTotal,
    required this.taxTotal,
    required this.grandTotal,
    required this.paidTotal,
    required this.creditedTotal,
    required this.returnedTotal,
    required this.outstandingAmount,
    this.invoiceNumber,
    this.originalInvoiceNumber,
    this.dueAt,
  });

  final String id;
  final String? invoiceNumber;
  final String? originalInvoiceNumber;
  final String sourceType;
  final String status;
  final String issuedAt;
  final String? dueAt;
  final String subtotal;
  final String discountTotal;
  final String taxTotal;
  final String grandTotal;
  final String paidTotal;
  final String creditedTotal;
  final String returnedTotal;
  final String outstandingAmount;

  String get displayNumber => (invoiceNumber != null && invoiceNumber!.isNotEmpty)
      ? invoiceNumber!
      : (originalInvoiceNumber ?? id);

  factory PortalInvoiceSummary.fromJson(Map<String, dynamic> json) => PortalInvoiceSummary(
    id: json['id'] as String? ?? '',
    invoiceNumber: json['invoiceNumber'] as String?,
    originalInvoiceNumber: json['originalInvoiceNumber'] as String?,
    sourceType: json['sourceType'] as String? ?? 'LIVE_SALE',
    status: json['status'] as String? ?? 'FINALIZED',
    issuedAt: json['issuedAt'] as String? ?? '',
    dueAt: json['dueAt'] as String?,
    subtotal: json['subtotal'] as String? ?? '0',
    discountTotal: json['discountTotal'] as String? ?? '0',
    taxTotal: json['taxTotal'] as String? ?? '0',
    grandTotal: json['grandTotal'] as String? ?? '0',
    paidTotal: json['paidTotal'] as String? ?? '0',
    creditedTotal: json['creditedTotal'] as String? ?? '0',
    returnedTotal: json['returnedTotal'] as String? ?? '0',
    outstandingAmount: json['outstandingAmount'] as String? ?? '0',
  );
}

class PortalInvoiceItem {
  const PortalInvoiceItem({
    required this.id,
    required this.descriptionSnapshot,
    required this.quantity,
    required this.unitPrice,
    required this.discountAmount,
    required this.taxRate,
    required this.taxAmount,
    required this.lineTotal,
    this.discountType,
    this.discountValue,
    this.itemDiscountAmount = '0',
  });

  final String id;
  final String descriptionSnapshot;
  final String quantity;
  final String unitPrice;
  final String? discountType;
  final String? discountValue;
  final String itemDiscountAmount;
  final String discountAmount;
  final String taxRate;
  final String taxAmount;
  final String lineTotal;

  factory PortalInvoiceItem.fromJson(Map<String, dynamic> json) => PortalInvoiceItem(
    id: json['id'] as String? ?? '',
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    quantity: json['quantity'] as String? ?? '0',
    unitPrice: json['unitPrice'] as String? ?? '0',
    discountType: json['discountType'] as String?,
    discountValue: json['discountValue']?.toString(),
    itemDiscountAmount: json['itemDiscountAmount']?.toString() ?? '0',
    discountAmount: json['discountAmount'] as String? ?? '0',
    taxRate: json['taxRate'] as String? ?? '0',
    taxAmount: json['taxAmount'] as String? ?? '0',
    lineTotal: json['lineTotal'] as String? ?? '0',
  );
}

class PortalInvoiceAllocation {
  const PortalInvoiceAllocation({
    required this.id,
    required this.paymentId,
    required this.paymentNumber,
    required this.paymentMethod,
    required this.allocatedAmount,
    required this.paidAt,
    this.paymentMethodLabel,
  });

  final String id;
  final String paymentId;
  final String paymentNumber;
  final String paymentMethod;
  final String? paymentMethodLabel;
  final String allocatedAmount;
  final String paidAt;

  String resolvePaymentMethodDisplay(String Function(String) fallbackResolver) {
    final custom = paymentMethodLabel?.trim();
    return (custom != null && custom.isNotEmpty) ? custom : fallbackResolver(paymentMethod);
  }

  factory PortalInvoiceAllocation.fromJson(Map<String, dynamic> json) => PortalInvoiceAllocation(
    id: json['id'] as String? ?? '',
    paymentId: json['paymentId'] as String? ?? '',
    paymentNumber: json['paymentNumber'] as String? ?? '',
    paymentMethod: json['paymentMethod'] as String? ?? '',
    paymentMethodLabel: json['paymentMethodLabel'] as String?,
    allocatedAmount: json['allocatedAmount'] as String? ?? '0',
    paidAt: json['paidAt'] as String? ?? '',
  );
}

class PortalInvoiceDiscount {
  const PortalInvoiceDiscount({
    required this.id,
    required this.discountType,
    required this.discountValue,
    required this.computedAmount,
    this.reason,
  });

  final String id;
  final String discountType;
  final String discountValue;
  final String computedAmount;
  final String? reason;

  factory PortalInvoiceDiscount.fromJson(Map<String, dynamic> json) => PortalInvoiceDiscount(
    id: json['id'] as String? ?? '',
    discountType: json['discountType'] as String? ?? '',
    discountValue: json['discountValue'] as String? ?? '0',
    computedAmount: json['computedAmount'] as String? ?? '0',
    reason: json['reason'] as String?,
  );
}

class PortalInvoiceDetail extends PortalInvoiceSummary {
  const PortalInvoiceDetail({
    required super.id,
    required super.sourceType,
    required super.status,
    required super.issuedAt,
    required super.subtotal,
    required super.discountTotal,
    required super.taxTotal,
    required super.grandTotal,
    required super.paidTotal,
    required super.creditedTotal,
    required super.returnedTotal,
    required super.outstandingAmount,
    super.invoiceNumber,
    super.originalInvoiceNumber,
    super.dueAt,
    this.notes,
    this.items = const <PortalInvoiceItem>[],
    this.discounts = const <PortalInvoiceDiscount>[],
    this.allocations = const <PortalInvoiceAllocation>[],
  });

  final String? notes;
  final List<PortalInvoiceItem> items;
  final List<PortalInvoiceDiscount> discounts;
  final List<PortalInvoiceAllocation> allocations;

  factory PortalInvoiceDetail.fromJson(Map<String, dynamic> json) {
    final summary = PortalInvoiceSummary.fromJson(json);
    final rawItems = json['items'] as List<dynamic>? ?? const <dynamic>[];
    final rawDiscounts = json['discounts'] as List<dynamic>? ?? const <dynamic>[];
    final rawAllocs = json['allocations'] as List<dynamic>? ?? const <dynamic>[];
    return PortalInvoiceDetail(
      id: summary.id,
      invoiceNumber: summary.invoiceNumber,
      originalInvoiceNumber: summary.originalInvoiceNumber,
      sourceType: summary.sourceType,
      status: summary.status,
      issuedAt: summary.issuedAt,
      dueAt: summary.dueAt,
      subtotal: summary.subtotal,
      discountTotal: summary.discountTotal,
      taxTotal: summary.taxTotal,
      grandTotal: summary.grandTotal,
      paidTotal: summary.paidTotal,
      creditedTotal: summary.creditedTotal,
      returnedTotal: summary.returnedTotal,
      outstandingAmount: summary.outstandingAmount,
      notes: json['notes'] as String?,
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(PortalInvoiceItem.fromJson)
          .toList(growable: false),
      discounts: rawDiscounts
          .whereType<Map<String, dynamic>>()
          .map(PortalInvoiceDiscount.fromJson)
          .toList(growable: false),
      allocations: rawAllocs
          .whereType<Map<String, dynamic>>()
          .map(PortalInvoiceAllocation.fromJson)
          .toList(growable: false),
    );
  }
}

class PortalReceiptSummary {
  const PortalReceiptSummary({
    required this.id,
    required this.paymentId,
    required this.receiptNumber,
    required this.paymentNumber,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.amount,
    required this.issuedAt,
    this.paymentMethodLabel,
    this.notes,
  });

  final String id;
  final String paymentId;
  final String receiptNumber;
  final String paymentNumber;
  final String paymentMethod;
  final String? paymentMethodLabel;
  final String paymentStatus;
  final String amount;
  final String issuedAt;
  final String? notes;

  String resolvePaymentMethodDisplay(String Function(String) fallbackResolver) {
    final custom = paymentMethodLabel?.trim();
    return (custom != null && custom.isNotEmpty) ? custom : fallbackResolver(paymentMethod);
  }

  factory PortalReceiptSummary.fromJson(Map<String, dynamic> json) => PortalReceiptSummary(
    id: json['id'] as String? ?? '',
    paymentId: json['paymentId'] as String? ?? '',
    receiptNumber: json['receiptNumber'] as String? ?? '',
    paymentNumber: json['paymentNumber'] as String? ?? '',
    paymentMethod: json['paymentMethod'] as String? ?? '',
    paymentMethodLabel: json['paymentMethodLabel'] as String?,
    paymentStatus: json['paymentStatus'] as String? ?? 'POSTED',
    amount: json['amount'] as String? ?? '0',
    issuedAt: json['issuedAt'] as String? ?? '',
    notes: json['notes'] as String?,
  );
}

class PortalReceiptAllocation {
  const PortalReceiptAllocation({
    required this.invoiceId,
    required this.allocatedAmount,
    required this.invoiceGrandTotal,
    this.invoiceNumber,
    this.originalInvoiceNumber,
  });

  final String invoiceId;
  final String? invoiceNumber;
  final String? originalInvoiceNumber;
  final String allocatedAmount;
  final String invoiceGrandTotal;

  String get displayInvoiceNumber => (invoiceNumber != null && invoiceNumber!.isNotEmpty)
      ? invoiceNumber!
      : (originalInvoiceNumber ?? invoiceId);

  factory PortalReceiptAllocation.fromJson(Map<String, dynamic> json) => PortalReceiptAllocation(
    invoiceId: json['invoiceId'] as String? ?? '',
    invoiceNumber: json['invoiceNumber'] as String?,
    originalInvoiceNumber: json['originalInvoiceNumber'] as String?,
    allocatedAmount: json['allocatedAmount'] as String? ?? '0',
    invoiceGrandTotal: json['invoiceGrandTotal'] as String? ?? '0',
  );
}

class PortalReceiptDetail extends PortalReceiptSummary {
  const PortalReceiptDetail({
    required super.id,
    required super.paymentId,
    required super.receiptNumber,
    required super.paymentNumber,
    required super.paymentMethod,
    required super.paymentStatus,
    required super.amount,
    required super.issuedAt,
    required this.unallocatedAmount,
    super.paymentMethodLabel,
    super.notes,
    this.referenceNo,
    this.tenantName,
    this.tenantNameSecondary,
    this.shopTagline,
    this.shopPhone,
    this.shopAddress,
    this.receiptHeaderNote,
    this.footerNote,
    this.kbzPayPhone,
    this.kbzPayName,
    this.wavePayPhone,
    this.wavePayName,
    this.allocations = const <PortalReceiptAllocation>[],
  });

  final String? referenceNo;
  final String unallocatedAmount;
  final String? tenantName;
  final String? tenantNameSecondary;
  final String? shopTagline;
  final String? shopPhone;
  final String? shopAddress;
  final String? receiptHeaderNote;
  final String? footerNote;
  final String? kbzPayPhone;
  final String? kbzPayName;
  final String? wavePayPhone;
  final String? wavePayName;
  final List<PortalReceiptAllocation> allocations;

  factory PortalReceiptDetail.fromJson(Map<String, dynamic> json) {
    final summary = PortalReceiptSummary.fromJson(json);
    final rawAllocs = json['allocations'] as List<dynamic>? ?? const <dynamic>[];
    return PortalReceiptDetail(
      id: summary.id,
      paymentId: summary.paymentId,
      receiptNumber: summary.receiptNumber,
      paymentNumber: summary.paymentNumber,
      paymentMethod: summary.paymentMethod,
      paymentMethodLabel: summary.paymentMethodLabel,
      paymentStatus: summary.paymentStatus,
      amount: summary.amount,
      issuedAt: summary.issuedAt,
      notes: summary.notes,
      referenceNo: json['referenceNo'] as String?,
      unallocatedAmount: json['unallocatedAmount'] as String? ?? '0',
      tenantName: json['tenantName'] as String?,
      tenantNameSecondary: json['tenantNameSecondary'] as String?,
      shopTagline: json['shopTagline'] as String?,
      shopPhone: json['shopPhone'] as String?,
      shopAddress: json['shopAddress'] as String?,
      receiptHeaderNote: json['receiptHeaderNote'] as String?,
      footerNote: json['footerNote'] as String?,
      kbzPayPhone: json['kbzPayPhone'] as String?,
      kbzPayName: json['kbzPayName'] as String?,
      wavePayPhone: json['wavePayPhone'] as String?,
      wavePayName: json['wavePayName'] as String?,
      allocations: rawAllocs
          .whereType<Map<String, dynamic>>()
          .map(PortalReceiptAllocation.fromJson)
          .toList(growable: false),
    );
  }
}

class PortalLoyaltyTransaction {
  const PortalLoyaltyTransaction({
    required this.id,
    required this.txType,
    required this.pointsDelta,
    required this.balanceAfter,
    required this.referenceType,
    required this.createdAt,
    this.referenceId,
    this.notes,
  });

  final String id;
  final String txType;
  final String pointsDelta;
  final String balanceAfter;
  final String referenceType;
  final String? referenceId;
  final String? notes;
  final String createdAt;

  factory PortalLoyaltyTransaction.fromJson(Map<String, dynamic> json) => PortalLoyaltyTransaction(
    id: json['id'] as String? ?? '',
    txType: json['txType'] as String? ?? '',
    pointsDelta: json['pointsDelta'] as String? ?? '0',
    balanceAfter: json['balanceAfter'] as String? ?? '0',
    referenceType: json['referenceType'] as String? ?? '',
    referenceId: json['referenceId'] as String?,
    notes: json['notes'] as String?,
    createdAt: json['createdAt'] as String? ?? '',
  );
}

class PortalLoyaltySummary {
  const PortalLoyaltySummary({
    required this.currentBalance,
    required this.lifetimeEarned,
    required this.lifetimeRedeemed,
    required this.transactions,
    required this.totalItems,
    this.page = 1,
    this.limit = 25,
    this.totalPages = 1,
    this.hasNextPage,
  });

  final String currentBalance;
  final String lifetimeEarned;
  final String lifetimeRedeemed;
  final List<PortalLoyaltyTransaction> transactions;
  final int totalItems;
  final int page;
  final int limit;
  final int totalPages;
  final bool? hasNextPage;

  bool get hasMore =>
      hasNextPage ?? (page < totalPages || (limit > 0 && (page * limit) < totalItems));

  factory PortalLoyaltySummary.fromJson(Map<String, dynamic> json) {
    final rawTxs = json['transactions'] as List<dynamic>? ?? const <dynamic>[];
    final txs = rawTxs
        .whereType<Map<String, dynamic>>()
        .map(PortalLoyaltyTransaction.fromJson)
        .toList(growable: false);
    final meta = PortalPageMeta.fromJson(
      json['meta'] as Map<String, dynamic>?,
      fallbackItemCount: txs.length,
    );
    return PortalLoyaltySummary(
      currentBalance: json['currentBalance'] as String? ?? '0',
      lifetimeEarned: json['lifetimeEarned'] as String? ?? '0',
      lifetimeRedeemed: json['lifetimeRedeemed'] as String? ?? '0',
      transactions: txs,
      totalItems: meta.totalItems,
      page: meta.page,
      limit: meta.limit,
      totalPages: meta.totalPages,
      hasNextPage: meta.hasMore,
    );
  }
}
