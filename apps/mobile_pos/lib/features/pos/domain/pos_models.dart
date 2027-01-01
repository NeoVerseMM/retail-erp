import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';

enum PosPaymentMethod {
  cash('CASH', 'Cash'),
  kpay('KPAY', 'KBZPay'),
  mmqr('MMQR', 'MMQR / WavePay'),
  bankTransfer('BANK_TRANSFER', 'Bank Transfer'),
  card('CARD', 'Card');

  const PosPaymentMethod(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static PosPaymentMethod fromApi(String raw) => values.firstWhere(
    (m) => m.apiValue == raw.trim().toUpperCase(),
    orElse: () => PosPaymentMethod.cash,
  );
}

enum PosDiscountType { none, fixed, percentage }

enum OfflineSaleStatus {
  pending,
  synced,
  oversoldReview,
  failed;

  static OfflineSaleStatus fromJsonValue(String? raw) {
    final normalized = (raw ?? '').trim();
    if (normalized.isEmpty) return OfflineSaleStatus.pending;
    switch (normalized) {
      case 'pending':
      case 'PENDING':
        return OfflineSaleStatus.pending;
      case 'synced':
      case 'SYNCED':
      case 'ALREADY_SYNCED':
        return OfflineSaleStatus.synced;
      case 'oversoldReview':
      case 'oversold_review':
      case 'OVERSOLD_OFFLINE':
      case 'SYNCED_OVERSOLD':
        return OfflineSaleStatus.oversoldReview;
      case 'failed':
      case 'FAILED':
      case 'REJECTED':
        return OfflineSaleStatus.failed;
      default:
        return OfflineSaleStatus.pending;
    }
  }
}

@immutable
class OfflineOversoldItem {
  const OfflineOversoldItem({
    required this.productId,
    required this.requestedBaseQty,
    required this.availableBeforeBaseQty,
    required this.balanceAfterBaseQty,
    required this.shortfallBaseQty,
    this.productName,
    this.sku,
  });

  final String productId;
  final String requestedBaseQty;
  final String availableBeforeBaseQty;
  final String balanceAfterBaseQty;
  final String shortfallBaseQty;
  final String? productName;
  final String? sku;

  Map<String, Object?> toJson() => <String, Object?>{
    'productId': productId,
    'requestedBaseQty': requestedBaseQty,
    'availableBeforeBaseQty': availableBeforeBaseQty,
    'balanceAfterBaseQty': balanceAfterBaseQty,
    'shortfallBaseQty': shortfallBaseQty,
    if (productName != null && productName!.trim().isNotEmpty) 'productName': productName!.trim(),
    if (sku != null && sku!.trim().isNotEmpty) 'sku': sku!.trim(),
  };

  factory OfflineOversoldItem.fromJson(Map<String, dynamic> json) => OfflineOversoldItem(
    productId: json['productId'] as String? ?? '',
    requestedBaseQty: json['requestedBaseQty']?.toString() ?? '0',
    availableBeforeBaseQty: json['availableBeforeBaseQty']?.toString() ?? '0',
    balanceAfterBaseQty: json['balanceAfterBaseQty']?.toString() ?? '0',
    shortfallBaseQty: json['shortfallBaseQty']?.toString() ?? '0',
    productName: (json['productName'] as String?)?.trim(),
    sku: (json['sku'] as String?)?.trim(),
  );
}

@immutable
class PosSyncCursor {
  const PosSyncCursor({
    required this.resource,
    required this.cursorIso,
    required this.updatedAtIso,
  });

  static const String resourceProducts = 'products';
  static const String resourceInventory = 'inventory';
  static const String resourceCustomers = 'customers';
  static const Duration maxFreshAge = Duration(days: 30);

  final String resource;
  final String cursorIso;
  final String updatedAtIso;

  DateTime? get cursorDateTime => DateTime.tryParse(cursorIso.trim())?.toUtc();

  bool isStale({DateTime? now, Duration maxAge = maxFreshAge}) {
    final parsed = cursorDateTime;
    if (parsed == null) return true;
    final reference = (now ?? DateTime.now()).toUtc();
    return reference.difference(parsed) > maxAge;
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'resource': resource,
    'cursorIso': cursorIso,
    'updatedAtIso': updatedAtIso,
  };

  factory PosSyncCursor.fromJson(Map<String, dynamic> json) => PosSyncCursor(
    resource: json['resource'] as String? ?? '',
    cursorIso: json['cursorIso'] as String? ?? '',
    updatedAtIso: json['updatedAtIso'] as String? ?? '',
  );
}

@immutable
class PosBranch {
  const PosBranch({
    required this.id,
    required this.code,
    required this.name,
    this.nameSecondary,
    this.address,
    this.phone,
    this.isDefault = false,
    this.isActive = true,
  });

  final String id;
  final String code;
  final String name;
  final String? nameSecondary;
  final String? address;
  final String? phone;
  final bool isDefault;
  final bool isActive;

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'code': code,
    'name': name,
    'nameSecondary': nameSecondary,
    'address': address,
    'phone': phone,
    'isDefault': isDefault,
    'isActive': isActive,
  };

  factory PosBranch.fromJson(Map<String, dynamic> json) => PosBranch(
    id: json['id'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: (json['nameSecondary'] as String?)?.trim(),
    address: (json['address'] as String?)?.trim(),
    phone: (json['phone'] as String?)?.trim(),
    isDefault: json['isDefault'] == true,
    isActive: json['isActive'] != false,
  );
}

@immutable
class PosCustomer {
  const PosCustomer({
    required this.id,
    required this.code,
    required this.name,
    this.nameSecondary,
    this.phone,
    this.isWalkIn = false,
    this.creditLimit,
    this.outstandingArBalance = '0',
    this.availableCreditBalance = '0',
  });

  final String id;
  final String code;
  final String name;
  final String? nameSecondary;
  final String? phone;
  final bool isWalkIn;
  final String? creditLimit;
  final String outstandingArBalance;
  final String availableCreditBalance;

  Map<String, Object?> toJson() => <String, Object?>{
    'id': id,
    'code': code,
    'name': name,
    'nameSecondary': nameSecondary,
    'phone': phone,
    'isWalkIn': isWalkIn,
    'creditLimit': creditLimit,
    'outstandingArBalance': outstandingArBalance,
    'availableCreditBalance': availableCreditBalance,
  };

  factory PosCustomer.fromJson(Map<String, dynamic> json) => PosCustomer(
    id: json['id'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? 'Customer',
    nameSecondary: (json['nameSecondary'] as String?)?.trim(),
    phone: (json['phone'] as String?)?.trim(),
    isWalkIn: json['isWalkIn'] == true,
    creditLimit: json['creditLimit']?.toString(),
    outstandingArBalance: json['outstandingArBalance']?.toString() ?? '0',
    availableCreditBalance: json['availableCreditBalance']?.toString() ?? '0',
  );
}

@immutable
class PosPaymentMethodConfig {
  const PosPaymentMethodConfig({required this.method, this.enabled = true, this.label = ''});

  final String method;
  final bool enabled;
  final String label;

  Map<String, Object?> toJson() => <String, Object?>{
    'method': method,
    'enabled': enabled,
    'label': label,
  };

  factory PosPaymentMethodConfig.fromJson(Map<String, dynamic> json) => PosPaymentMethodConfig(
    method: (json['method'] as String? ?? '').trim().toUpperCase(),
    enabled: json['enabled'] != false,
    label: (json['label'] as String? ?? '').trim(),
  );
}

@immutable
class PosShopProfile {
  const PosShopProfile({
    required this.name,
    this.nameSecondary,
    this.phone,
    this.address,
    this.tagline,
    this.kbzPayPhone,
    this.kbzPayName,
    this.wavePayPhone,
    this.wavePayName,
    this.receiptHeaderNote,
    this.receiptFooterNote,
    this.quantityScale = 2,
    this.paymentMethods = const <PosPaymentMethodConfig>[],
  });

  final String name;
  final String? nameSecondary;
  final String? phone;
  final String? address;
  final String? tagline;
  final String? kbzPayPhone;
  final String? kbzPayName;
  final String? wavePayPhone;
  final String? wavePayName;
  final String? receiptHeaderNote;
  final String? receiptFooterNote;
  final int quantityScale;
  final List<PosPaymentMethodConfig> paymentMethods;

  static const List<PosPaymentMethod> orderedPaymentMethods = <PosPaymentMethod>[
    PosPaymentMethod.cash,
    PosPaymentMethod.mmqr,
    PosPaymentMethod.kpay,
    PosPaymentMethod.bankTransfer,
    PosPaymentMethod.card,
  ];

  static String defaultPillLabelFor(PosPaymentMethod method) => switch (method) {
    PosPaymentMethod.cash => 'Cash',
    PosPaymentMethod.mmqr => 'MMQR',
    PosPaymentMethod.kpay => 'KPay',
    PosPaymentMethod.bankTransfer => 'Bank Transfer',
    PosPaymentMethod.card => 'Card',
  };

  bool isPaymentMethodEnabled(PosPaymentMethod method) {
    if (method == PosPaymentMethod.cash) return true;
    if (paymentMethods.isEmpty) return true;
    for (final entry in paymentMethods) {
      if (entry.method == method.apiValue) {
        return entry.enabled;
      }
    }
    return true;
  }

  List<PosPaymentMethod> get enabledPaymentMethods {
    final enabled = orderedPaymentMethods.where(isPaymentMethodEnabled).toList(growable: false);
    return enabled.isEmpty ? const <PosPaymentMethod>[PosPaymentMethod.cash] : enabled;
  }

  String pillLabelFor(PosPaymentMethod method) {
    for (final entry in paymentMethods) {
      if (entry.method == method.apiValue && entry.label.trim().isNotEmpty) {
        return entry.label.trim();
      }
    }
    return defaultPillLabelFor(method);
  }

  String shopCreditLabel({required bool isMy}) {
    for (final entry in paymentMethods) {
      if (entry.method == 'CREDIT_NOTE' && entry.label.trim().isNotEmpty) {
        return entry.label.trim();
      }
    }
    return isMy ? 'ဆိုင်အကြွေး' : 'Shop Credit';
  }

  String? get formattedReceiptFooter {
    final parts = <String>[];
    if (kbzPayPhone != null && kbzPayPhone!.trim().isNotEmpty) {
      final holder = (kbzPayName != null && kbzPayName!.trim().isNotEmpty)
          ? ' (${kbzPayName!.trim()})'
          : '';
      parts.add('KBZPay: ${kbzPayPhone!.trim()}$holder');
    }
    if (wavePayPhone != null && wavePayPhone!.trim().isNotEmpty) {
      final holder = (wavePayName != null && wavePayName!.trim().isNotEmpty)
          ? ' (${wavePayName!.trim()})'
          : '';
      parts.add('WavePay: ${wavePayPhone!.trim()}$holder');
    }
    if (receiptFooterNote != null && receiptFooterNote!.trim().isNotEmpty) {
      parts.add(receiptFooterNote!.trim());
    }
    return parts.isEmpty ? null : parts.join('\n');
  }

  Map<String, Object?> toJson() => <String, Object?>{
    'name': name,
    'nameSecondary': nameSecondary,
    'phone': phone,
    'address': address,
    'tagline': tagline,
    'kbzPayPhone': kbzPayPhone,
    'kbzPayName': kbzPayName,
    'wavePayPhone': wavePayPhone,
    'wavePayName': wavePayName,
    'receiptHeaderNote': receiptHeaderNote,
    'receiptFooterNote': receiptFooterNote,
    'quantityScale': quantityScale,
    if (paymentMethods.isNotEmpty)
      'paymentMethods': paymentMethods.map((m) => m.toJson()).toList(growable: false),
  };

  factory PosShopProfile.fromJson(Map<String, dynamic> json) => PosShopProfile(
    name: json['name'] as String? ?? '',
    nameSecondary: (json['nameSecondary'] as String?)?.trim(),
    phone: (json['phone'] as String?)?.trim(),
    address: (json['address'] as String?)?.trim(),
    tagline: (json['tagline'] as String?)?.trim(),
    kbzPayPhone: (json['kbzPayPhone'] as String?)?.trim(),
    kbzPayName: (json['kbzPayName'] as String?)?.trim(),
    wavePayPhone: (json['wavePayPhone'] as String?)?.trim(),
    wavePayName: (json['wavePayName'] as String?)?.trim(),
    receiptHeaderNote: (json['receiptHeaderNote'] as String?)?.trim(),
    receiptFooterNote: (json['receiptFooterNote'] as String?)?.trim(),
    quantityScale: (json['quantityScale'] as num?)?.toInt() ?? 2,
    paymentMethods: ((json['paymentMethods'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(PosPaymentMethodConfig.fromJson)
        .where((m) => m.method.isNotEmpty)
        .toList(growable: false),
  );
}

@immutable
class PosOwnerSnapshot {
  const PosOwnerSnapshot({
    required this.netSales,
    required this.grossSales,
    required this.cashSales,
    required this.kpaySales,
    required this.mmqrSales,
    required this.creditSales,
    required this.invoiceCount,
    this.lowStockCount = 0,
    this.outOfStockCount = 0,
    this.openSessionsCount = 0,
    this.totalOpenAr = '0',
  });

  final String netSales;
  final String grossSales;
  final String cashSales;
  final String kpaySales;
  final String mmqrSales;
  final String creditSales;
  final int invoiceCount;
  final int lowStockCount;
  final int outOfStockCount;
  final int openSessionsCount;
  final String totalOpenAr;
}

@immutable
class PosUnitOption {
  const PosUnitOption({
    required this.unitId,
    required this.unitCode,
    required this.unitName,
    required this.factorToBase,
    required this.defaultUnitPrice,
    required this.allowsDecimal,
    this.isDefaultSaleUnit = false,
  });

  final String unitId;
  final String unitCode;
  final String unitName;
  final String factorToBase;
  final String defaultUnitPrice;
  final bool allowsDecimal;
  final bool isDefaultSaleUnit;

  Map<String, Object?> toJson() => <String, Object?>{
    'unitId': unitId,
    'unitCode': unitCode,
    'unitName': unitName,
    'factorToBase': factorToBase,
    'defaultUnitPrice': defaultUnitPrice,
    'allowsDecimal': allowsDecimal,
    'isDefaultSaleUnit': isDefaultSaleUnit,
  };

  factory PosUnitOption.fromJson(Map<String, dynamic> json) => PosUnitOption(
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? '',
    unitName: json['unitName'] as String? ?? '',
    factorToBase: json['factorToBase']?.toString() ?? '1',
    defaultUnitPrice: json['defaultUnitPrice']?.toString() ?? '0',
    allowsDecimal: json['allowsDecimal'] == true,
    isDefaultSaleUnit: json['isDefaultSaleUnit'] == true,
  );
}

@immutable
class PosCatalogItem {
  const PosCatalogItem({
    required this.productId,
    required this.sku,
    this.barcode,
    required this.name,
    this.nameSecondary,
    this.categoryName,
    required this.baseUnitId,
    required this.baseUnitCode,
    required this.sellingPrice,
    required this.taxRate,
    this.reorderLevel = '0',
    required this.availableStock,
    required this.units,
  });

  final String productId;
  final String sku;
  final String? barcode;
  final String name;
  final String? nameSecondary;
  final String? categoryName;
  final String baseUnitId;
  final String baseUnitCode;
  final String sellingPrice;
  final String taxRate;
  final String reorderLevel;
  final String availableStock;
  final List<PosUnitOption> units;

  PosUnitOption get defaultUnit {
    if (units.isEmpty) {
      return PosUnitOption(
        unitId: baseUnitId,
        unitCode: baseUnitCode,
        unitName: baseUnitCode,
        factorToBase: '1',
        defaultUnitPrice: sellingPrice,
        allowsDecimal: false,
      );
    }
    for (final unit in units) {
      if (unit.isDefaultSaleUnit) return unit;
    }
    return units.first;
  }

  PosCatalogItem copyWith({String? availableStock}) => PosCatalogItem(
    productId: productId,
    sku: sku,
    barcode: barcode,
    name: name,
    nameSecondary: nameSecondary,
    categoryName: categoryName,
    baseUnitId: baseUnitId,
    baseUnitCode: baseUnitCode,
    sellingPrice: sellingPrice,
    taxRate: taxRate,
    reorderLevel: reorderLevel,
    availableStock: availableStock ?? this.availableStock,
    units: units,
  );

  Map<String, Object?> toJson() => <String, Object?>{
    'productId': productId,
    'sku': sku,
    'barcode': barcode,
    'name': name,
    'nameSecondary': nameSecondary,
    'categoryName': categoryName,
    'baseUnitId': baseUnitId,
    'baseUnitCode': baseUnitCode,
    'sellingPrice': sellingPrice,
    'taxRate': taxRate,
    'reorderLevel': reorderLevel,
    'availableStock': availableStock,
    'units': units.map((u) => u.toJson()).toList(growable: false),
  };

  factory PosCatalogItem.fromJson(Map<String, dynamic> json) => PosCatalogItem(
    productId: json['productId'] as String? ?? json['id'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    barcode: json['barcode'] as String?,
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    categoryName: json['categoryName'] as String?,
    baseUnitId: json['baseUnitId'] as String? ?? '',
    baseUnitCode: json['baseUnitCode'] as String? ?? 'PCS',
    sellingPrice:
        json['sellingPrice']?.toString() ?? json['defaultSellingPrice']?.toString() ?? '0',
    taxRate: json['taxRate']?.toString() ?? '0',
    reorderLevel: json['reorderLevel']?.toString() ?? '0',
    availableStock: json['availableStock']?.toString() ?? '0',
    units: ((json['units'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(PosUnitOption.fromJson)
        .toList(growable: false),
  );
}

@immutable
class PosCartLine {
  const PosCartLine({
    required this.product,
    required this.unit,
    required this.quantity,
    required this.unitPrice,
    this.discountType = PosDiscountType.none,
    this.discountValue = '',
  });

  final PosCatalogItem product;
  final PosUnitOption unit;
  final String quantity;
  final String unitPrice;
  final PosDiscountType discountType;
  final String discountValue;

  bool get hasLineDiscount =>
      discountType != PosDiscountType.none && discountValue.trim().isNotEmpty;

  PosCartLine copyWith({
    PosUnitOption? unit,
    String? quantity,
    String? unitPrice,
    PosDiscountType? discountType,
    String? discountValue,
  }) => PosCartLine(
    product: product,
    unit: unit ?? this.unit,
    quantity: quantity ?? this.quantity,
    unitPrice: unitPrice ?? this.unitPrice,
    discountType: discountType ?? this.discountType,
    discountValue: discountValue ?? this.discountValue,
  );
}

@immutable
class OfflineQueuedSaleLine {
  const OfflineQueuedSaleLine({
    required this.productId,
    required this.productName,
    required this.unitId,
    required this.unitCode,
    required this.quantity,
    required this.baseQuantity,
    required this.unitPrice,
    required this.lineTotal,
    this.discountType = PosDiscountType.none,
    this.discountValue = '',
    this.itemDiscountAmount = '0',
  });

  final String productId;
  final String productName;
  final String unitId;
  final String unitCode;
  final String quantity;
  final String baseQuantity;
  final String unitPrice;
  final String lineTotal;
  final PosDiscountType discountType;
  final String discountValue;
  final String itemDiscountAmount;

  Map<String, Object?> toJson() => <String, Object?>{
    'productId': productId,
    'productName': productName,
    'unitId': unitId,
    'unitCode': unitCode,
    'quantity': quantity,
    'baseQuantity': baseQuantity,
    'unitPrice': unitPrice,
    'lineTotal': lineTotal,
    if (discountType != PosDiscountType.none &&
        discountValue.trim().isNotEmpty) ...<String, Object?>{
      'discountType': discountType.name,
      'discountValue': discountValue.trim(),
      'itemDiscountAmount': itemDiscountAmount,
    },
  };

  factory OfflineQueuedSaleLine.fromJson(Map<String, dynamic> json) => OfflineQueuedSaleLine(
    productId: json['productId'] as String? ?? '',
    productName: json['productName'] as String? ?? '',
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? '',
    quantity: json['quantity']?.toString() ?? '1',
    baseQuantity: json['baseQuantity']?.toString() ?? '1',
    unitPrice: json['unitPrice']?.toString() ?? '0',
    lineTotal: json['lineTotal']?.toString() ?? '0',
    discountType: PosDiscountType.values.firstWhere(
      (v) => v.name == (json['discountType'] as String? ?? 'none'),
      orElse: () => PosDiscountType.none,
    ),
    discountValue: json['discountValue']?.toString() ?? '',
    itemDiscountAmount: json['itemDiscountAmount']?.toString() ?? '0',
  );
}

@immutable
class PosPaymentTender {
  const PosPaymentTender({required this.paymentMethod, required this.amount, this.referenceNo});

  final PosPaymentMethod paymentMethod;
  final String amount;
  final String? referenceNo;

  Map<String, Object?> toJson() => <String, Object?>{
    'paymentMethod': paymentMethod.apiValue,
    'amount': amount,
    if (referenceNo != null && referenceNo!.trim().isNotEmpty) 'referenceNo': referenceNo!.trim(),
  };

  factory PosPaymentTender.fromJson(Map<String, dynamic> json) => PosPaymentTender(
    paymentMethod: PosPaymentMethod.fromApi(json['paymentMethod'] as String? ?? 'CASH'),
    amount: json['amount']?.toString() ?? '0',
    referenceNo: (json['referenceNo'] as String?)?.trim(),
  );
}

@immutable
class OfflineQueuedSale {
  const OfflineQueuedSale({
    required this.idempotencyKey,
    required this.offlineReceiptNumber,
    required this.branchId,
    required this.customerId,
    required this.customerName,
    required this.cashierName,
    required this.soldAtIso,
    required this.paymentMethod,
    required this.subtotal,
    required this.discountAmount,
    required this.taxAmount,
    required this.grandTotal,
    required this.amountTendered,
    required this.changeDue,
    required this.lines,
    this.discountType = PosDiscountType.none,
    this.discountValue = '',
    this.splitPayments = const <PosPaymentTender>[],
    this.isCreditSale = false,
    this.parkedSaleId,
    this.discountOverrideToken,
    this.creditLimitApprovalToken,
    this.status = OfflineSaleStatus.pending,
    this.syncedInvoiceNumber,
    this.lastError,
    this.reconciliationStatus,
    this.isLateOfflineSync = false,
    this.oversoldItems = const <OfflineOversoldItem>[],
  });

  final String idempotencyKey;
  final String offlineReceiptNumber;
  final String branchId;
  final String customerId;
  final String customerName;
  final String cashierName;
  final String soldAtIso;
  final PosPaymentMethod paymentMethod;
  final String subtotal;
  final String discountAmount;
  final String taxAmount;
  final String grandTotal;
  final String amountTendered;
  final String changeDue;
  final List<OfflineQueuedSaleLine> lines;
  final PosDiscountType discountType;
  final String discountValue;
  final List<PosPaymentTender> splitPayments;
  final bool isCreditSale;
  final String? parkedSaleId;
  final String? discountOverrideToken;
  final String? creditLimitApprovalToken;
  final OfflineSaleStatus status;
  final String? syncedInvoiceNumber;
  final String? lastError;
  final String? reconciliationStatus;
  final bool isLateOfflineSync;
  final List<OfflineOversoldItem> oversoldItems;

  bool get isSyncedOrOversold =>
      status == OfflineSaleStatus.synced || status == OfflineSaleStatus.oversoldReview;

  bool get isPendingOrFailed =>
      status == OfflineSaleStatus.pending || status == OfflineSaleStatus.failed;

  OfflineQueuedSale copyWith({
    OfflineSaleStatus? status,
    String? syncedInvoiceNumber,
    String? lastError,
    bool clearError = false,
    bool clearApprovalTokens = false,
    String? idempotencyKey,
    String? creditLimitApprovalToken,
    String? reconciliationStatus,
    bool clearReconciliationStatus = false,
    bool? isLateOfflineSync,
    List<OfflineOversoldItem>? oversoldItems,
  }) => OfflineQueuedSale(
    idempotencyKey: idempotencyKey ?? this.idempotencyKey,
    offlineReceiptNumber: offlineReceiptNumber,
    branchId: branchId,
    customerId: customerId,
    customerName: customerName,
    cashierName: cashierName,
    soldAtIso: soldAtIso,
    paymentMethod: paymentMethod,
    subtotal: subtotal,
    discountAmount: discountAmount,
    taxAmount: taxAmount,
    grandTotal: grandTotal,
    amountTendered: amountTendered,
    changeDue: changeDue,
    lines: lines,
    discountType: discountType,
    discountValue: discountValue,
    splitPayments: splitPayments,
    isCreditSale: isCreditSale,
    parkedSaleId: parkedSaleId,
    discountOverrideToken: clearApprovalTokens ? null : discountOverrideToken,
    creditLimitApprovalToken: clearApprovalTokens
        ? null
        : (creditLimitApprovalToken ?? this.creditLimitApprovalToken),
    status: status ?? this.status,
    syncedInvoiceNumber: syncedInvoiceNumber ?? this.syncedInvoiceNumber,
    lastError: clearError ? null : (lastError ?? this.lastError),
    reconciliationStatus: clearReconciliationStatus
        ? null
        : (reconciliationStatus ?? this.reconciliationStatus),
    isLateOfflineSync: isLateOfflineSync ?? this.isLateOfflineSync,
    oversoldItems: oversoldItems ?? this.oversoldItems,
  );

  Map<String, Object?> toJson() => <String, Object?>{
    'idempotencyKey': idempotencyKey,
    'offlineReceiptNumber': offlineReceiptNumber,
    'branchId': branchId,
    'customerId': customerId,
    'customerName': customerName,
    'cashierName': cashierName,
    'soldAtIso': soldAtIso,
    'paymentMethod': paymentMethod.apiValue,
    'subtotal': subtotal,
    'discountAmount': discountAmount,
    'taxAmount': taxAmount,
    'grandTotal': grandTotal,
    'amountTendered': amountTendered,
    'changeDue': changeDue,
    'lines': lines.map((l) => l.toJson()).toList(growable: false),
    'discountType': discountType.name,
    'discountValue': discountValue,
    if (splitPayments.isNotEmpty)
      'splitPayments': splitPayments.map((p) => p.toJson()).toList(growable: false),
    'isCreditSale': isCreditSale,
    if (parkedSaleId != null && parkedSaleId!.isNotEmpty) 'parkedSaleId': parkedSaleId,
    'status': status.name,
    'syncedInvoiceNumber': syncedInvoiceNumber,
    'lastError': lastError,
    if (reconciliationStatus != null && reconciliationStatus!.trim().isNotEmpty)
      'reconciliationStatus': reconciliationStatus,
    'isLateOfflineSync': isLateOfflineSync,
    if (oversoldItems.isNotEmpty)
      'oversoldItems': oversoldItems.map((item) => item.toJson()).toList(growable: false),
  };

  factory OfflineQueuedSale.fromJson(Map<String, dynamic> json) => OfflineQueuedSale(
    idempotencyKey: json['idempotencyKey'] as String? ?? '',
    offlineReceiptNumber: json['offlineReceiptNumber'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    customerId: json['customerId'] as String? ?? '',
    customerName: json['customerName'] as String? ?? 'Walk-in Customer',
    cashierName: json['cashierName'] as String? ?? '',
    soldAtIso: json['soldAtIso'] as String? ?? '',
    paymentMethod: PosPaymentMethod.fromApi(json['paymentMethod'] as String? ?? 'CASH'),
    subtotal: json['subtotal']?.toString() ?? '0',
    discountAmount: json['discountAmount']?.toString() ?? '0',
    taxAmount: json['taxAmount']?.toString() ?? '0',
    grandTotal: json['grandTotal']?.toString() ?? '0',
    amountTendered: json['amountTendered']?.toString() ?? '0',
    changeDue: json['changeDue']?.toString() ?? '0',
    lines: ((json['lines'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(OfflineQueuedSaleLine.fromJson)
        .toList(growable: false),
    discountType: PosDiscountType.values.firstWhere(
      (v) => v.name == (json['discountType'] as String? ?? 'none'),
      orElse: () => PosDiscountType.none,
    ),
    discountValue: json['discountValue']?.toString() ?? '',
    splitPayments: ((json['splitPayments'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(PosPaymentTender.fromJson)
        .toList(growable: false),
    isCreditSale: json['isCreditSale'] == true,
    parkedSaleId: json['parkedSaleId'] as String?,
    status: OfflineSaleStatus.fromJsonValue(json['status'] as String?),
    syncedInvoiceNumber: json['syncedInvoiceNumber'] as String?,
    lastError: json['lastError'] as String?,
    reconciliationStatus: (json['reconciliationStatus'] as String?)?.trim(),
    isLateOfflineSync: json['isLateOfflineSync'] == true,
    oversoldItems: ((json['oversoldItems'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(OfflineOversoldItem.fromJson)
        .toList(growable: false),
  );
}

@immutable
class PosReceiptArchiveEntry {
  const PosReceiptArchiveEntry({
    required this.receiptId,
    this.invoiceNumber,
    required this.offlineReceiptNumber,
    required this.customerName,
    required this.grandTotal,
    required this.soldAtIso,
    required this.syncStatus,
    required this.saleSnapshot,
  });

  final String receiptId;
  final String? invoiceNumber;
  final String offlineReceiptNumber;
  final String customerName;
  final String grandTotal;
  final String soldAtIso;
  final OfflineSaleStatus syncStatus;
  final OfflineQueuedSale saleSnapshot;

  factory PosReceiptArchiveEntry.fromSale(OfflineQueuedSale sale) => PosReceiptArchiveEntry(
    receiptId: sale.idempotencyKey.trim().isNotEmpty
        ? sale.idempotencyKey.trim()
        : sale.offlineReceiptNumber.trim(),
    invoiceNumber: sale.syncedInvoiceNumber,
    offlineReceiptNumber: sale.offlineReceiptNumber,
    customerName: sale.customerName,
    grandTotal: sale.grandTotal,
    soldAtIso: sale.soldAtIso,
    syncStatus: sale.status,
    saleSnapshot: sale,
  );

  Map<String, Object?> toJson() => <String, Object?>{
    'receiptId': receiptId,
    'invoiceNumber': invoiceNumber,
    'offlineReceiptNumber': offlineReceiptNumber,
    'customerName': customerName,
    'grandTotal': grandTotal,
    'soldAtIso': soldAtIso,
    'syncStatus': syncStatus.name,
    'saleSnapshot': saleSnapshot.toJson(),
  };

  factory PosReceiptArchiveEntry.fromJson(Map<String, dynamic> json) {
    final snapshot = OfflineQueuedSale.fromJson(
      (json['saleSnapshot'] as Map<String, dynamic>?) ?? const <String, dynamic>{},
    );
    return PosReceiptArchiveEntry(
      receiptId: json['receiptId'] as String? ?? snapshot.idempotencyKey,
      invoiceNumber: json['invoiceNumber'] as String? ?? snapshot.syncedInvoiceNumber,
      offlineReceiptNumber:
          json['offlineReceiptNumber'] as String? ?? snapshot.offlineReceiptNumber,
      customerName: json['customerName'] as String? ?? snapshot.customerName,
      grandTotal: json['grandTotal']?.toString() ?? snapshot.grandTotal,
      soldAtIso: json['soldAtIso'] as String? ?? snapshot.soldAtIso,
      syncStatus: OfflineSaleStatus.fromJsonValue(
        json['syncStatus'] as String? ?? snapshot.status.name,
      ),
      saleSnapshot: snapshot,
    );
  }
}

@immutable
class PosCartTotals {
  PosCartTotals({
    required this.subtotal,
    required this.discountAmount,
    required this.taxAmount,
    required this.grandTotal,
    required this.effectiveDiscountPercent,
    required this.exceedsRoleDiscountCap,
    required this.lineTotals,
    required this.baseQuantities,
    Decimal? lineDiscountTotal,
    Decimal? invoiceDiscountAmount,
    this.lineDiscountAmounts = const <Decimal>[],
  }) : lineDiscountTotal = lineDiscountTotal ?? Decimal.zero,
       invoiceDiscountAmount = invoiceDiscountAmount ?? discountAmount;

  final Decimal subtotal;
  final Decimal lineDiscountTotal;
  final Decimal invoiceDiscountAmount;
  final Decimal discountAmount;
  final Decimal taxAmount;
  final Decimal grandTotal;
  final Decimal effectiveDiscountPercent;
  final bool exceedsRoleDiscountCap;
  final List<Decimal> lineTotals;
  final List<Decimal> lineDiscountAmounts;
  final List<Decimal> baseQuantities;
}
