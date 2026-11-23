class StaffBranch {
  const StaffBranch({
    required this.id,
    required this.code,
    required this.name,
    required this.isDefault,
    required this.isActive,
    this.nameSecondary,
  });

  final String id;
  final String code;
  final String name;
  final String? nameSecondary;
  final bool isDefault;
  final bool isActive;

  factory StaffBranch.fromJson(Map<String, dynamic> json) => StaffBranch(
    id: json['id'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    isDefault: json['isDefault'] as bool? ?? false,
    isActive: json['isActive'] as bool? ?? true,
  );
}

class StaffCategory {
  const StaffCategory({
    required this.id,
    required this.tenantId,
    required this.name,
    required this.isActive,
    this.parentId,
    this.nameSecondary,
  });

  final String id;
  final String tenantId;
  final String? parentId;
  final String name;
  final String? nameSecondary;
  final bool isActive;

  factory StaffCategory.fromJson(Map<String, dynamic> json) => StaffCategory(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    parentId: json['parentId'] as String?,
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    isActive: json['isActive'] as bool? ?? true,
  );
}

class StaffUnit {
  const StaffUnit({
    required this.id,
    required this.tenantId,
    required this.code,
    required this.name,
    required this.allowsDecimal,
    this.nameSecondary,
  });

  final String id;
  final String tenantId;
  final String code;
  final String name;
  final String? nameSecondary;
  final bool allowsDecimal;

  factory StaffUnit.fromJson(Map<String, dynamic> json) => StaffUnit(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    allowsDecimal: json['allowsDecimal'] as bool? ?? false,
  );
}

class StaffProduct {
  const StaffProduct({
    required this.id,
    required this.sku,
    required this.name,
    required this.baseUnitId,
    required this.baseUnitCode,
    required this.baseUnitAllowsDecimal,
    required this.defaultSellingPrice,
    required this.averageCost,
    required this.taxRate,
    required this.isActive,
    this.barcode,
    this.nameSecondary,
    this.categoryId,
    this.categoryName,
    this.categoryNameSecondary,
    this.brandName,
    this.brandNameSecondary,
    this.baseUnitName,
    this.baseUnitNameSecondary,
  });

  final String id;
  final String sku;
  final String? barcode;
  final String name;
  final String? nameSecondary;
  final String? categoryId;
  final String? categoryName;
  final String? categoryNameSecondary;
  final String? brandName;
  final String? brandNameSecondary;
  final String baseUnitId;
  final String baseUnitCode;
  final String? baseUnitName;
  final String? baseUnitNameSecondary;
  final bool baseUnitAllowsDecimal;
  final String defaultSellingPrice;
  final String averageCost;
  final String taxRate;
  final bool isActive;

  factory StaffProduct.fromJson(Map<String, dynamic> json) => StaffProduct(
    id: json['id'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    barcode: json['barcode'] as String?,
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    categoryId: json['categoryId'] as String?,
    categoryName: json['categoryName'] as String?,
    categoryNameSecondary: json['categoryNameSecondary'] as String?,
    brandName: json['brandName'] as String?,
    brandNameSecondary: json['brandNameSecondary'] as String?,
    baseUnitId: json['baseUnitId'] as String? ?? '',
    baseUnitCode: json['baseUnitCode'] as String? ?? 'PCS',
    baseUnitName: json['baseUnitName'] as String?,
    baseUnitNameSecondary: json['baseUnitNameSecondary'] as String?,
    baseUnitAllowsDecimal: json['baseUnitAllowsDecimal'] as bool? ?? false,
    defaultSellingPrice: json['defaultSellingPrice'] as String? ?? '0',
    averageCost: json['averageCost'] as String? ?? '0',
    taxRate: json['taxRate'] as String? ?? '0',
    isActive: json['isActive'] as bool? ?? true,
  );
}

class StaffCustomer {
  const StaffCustomer({
    required this.id,
    required this.code,
    required this.name,
    required this.isWalkIn,
    required this.isActive,
    required this.outstandingArBalance,
    this.nameSecondary,
    this.phone,
    this.creditLimit,
  });

  final String id;
  final String code;
  final String name;
  final String? nameSecondary;
  final String? phone;
  final String? creditLimit;
  final bool isWalkIn;
  final bool isActive;
  final String outstandingArBalance;

  factory StaffCustomer.fromJson(Map<String, dynamic> json) => StaffCustomer(
    id: json['id'] as String? ?? '',
    code: json['code'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    phone: json['phone'] as String?,
    creditLimit: json['creditLimit'] as String?,
    isWalkIn: json['isWalkIn'] as bool? ?? false,
    isActive: json['isActive'] as bool? ?? true,
    outstandingArBalance: json['outstandingArBalance'] as String? ?? '0',
  );
}

class InventoryBalanceItem {
  const InventoryBalanceItem({
    required this.id,
    required this.branchId,
    required this.branchCode,
    required this.branchName,
    required this.productId,
    required this.sku,
    required this.productName,
    required this.baseUnitId,
    required this.baseUnitCode,
    required this.baseUnitAllowsDecimal,
    required this.quantityOnHand,
    required this.reservedQuantity,
    required this.averageCost,
    required this.reorderLevel,
    required this.isLowStock,
    this.productNameSecondary,
    this.branchNameSecondary,
  });

  final String id;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String? branchNameSecondary;
  final String productId;
  final String sku;
  final String productName;
  final String? productNameSecondary;
  final String baseUnitId;
  final String baseUnitCode;
  final bool baseUnitAllowsDecimal;
  final String quantityOnHand;
  final String reservedQuantity;
  final String averageCost;
  final String reorderLevel;
  final bool isLowStock;

  factory InventoryBalanceItem.fromJson(Map<String, dynamic> json) => InventoryBalanceItem(
    id: json['id'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    branchNameSecondary: json['branchNameSecondary'] as String?,
    productId: json['productId'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    productName: json['productName'] as String? ?? '',
    productNameSecondary:
        json['productNameSecondary'] as String? ?? json['nameSecondary'] as String?,
    baseUnitId: json['baseUnitId'] as String? ?? '',
    baseUnitCode: json['baseUnitCode'] as String? ?? 'PCS',
    baseUnitAllowsDecimal: json['baseUnitAllowsDecimal'] as bool? ?? false,
    quantityOnHand: json['quantityOnHand'] as String? ?? '0',
    reservedQuantity: json['reservedQuantity'] as String? ?? '0',
    averageCost: json['averageCost'] as String? ?? '0',
    reorderLevel: json['reorderLevel'] as String? ?? '0',
    isLowStock: json['isLowStock'] as bool? ?? false,
  );
}

class CalculatedCartLine {
  const CalculatedCartLine({
    required this.productId,
    required this.sku,
    required this.unitId,
    required this.unitCode,
    required this.descriptionSnapshot,
    required this.quantity,
    required this.actualUnitPrice,
    required this.lineTotal,
    required this.availableBranchStock,
    required this.hasSufficientStock,
  });

  final String productId;
  final String sku;
  final String unitId;
  final String unitCode;
  final String descriptionSnapshot;
  final String quantity;
  final String actualUnitPrice;
  final String lineTotal;
  final String availableBranchStock;
  final bool hasSufficientStock;

  factory CalculatedCartLine.fromJson(Map<String, dynamic> json) => CalculatedCartLine(
    productId: json['productId'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    quantity: json['quantity'] as String? ?? '0',
    actualUnitPrice: json['actualUnitPrice'] as String? ?? '0',
    lineTotal: json['lineTotal'] as String? ?? '0',
    availableBranchStock: json['availableBranchStock'] as String? ?? '0',
    hasSufficientStock: json['hasSufficientStock'] as bool? ?? true,
  );
}

class CalculatedCartPreview {
  const CalculatedCartPreview({
    required this.branchId,
    required this.customerId,
    required this.customerIsWalkIn,
    required this.catalogSubtotal,
    required this.subtotal,
    required this.discountTotal,
    required this.taxTotal,
    required this.grandTotal,
    required this.effectiveDiscountPercent,
    required this.requiresDiscountOverride,
    required this.lines,
  });

  final String branchId;
  final String customerId;
  final bool customerIsWalkIn;
  final String catalogSubtotal;
  final String subtotal;
  final String discountTotal;
  final String taxTotal;
  final String grandTotal;
  final String effectiveDiscountPercent;
  final bool requiresDiscountOverride;
  final List<CalculatedCartLine> lines;

  factory CalculatedCartPreview.fromJson(Map<String, dynamic> json) {
    final rawLines = json['lines'] as List<dynamic>? ?? const <dynamic>[];
    return CalculatedCartPreview(
      branchId: json['branchId'] as String? ?? '',
      customerId: json['customerId'] as String? ?? '',
      customerIsWalkIn: json['customerIsWalkIn'] as bool? ?? false,
      catalogSubtotal: json['catalogSubtotal'] as String? ?? '0',
      subtotal: json['subtotal'] as String? ?? '0',
      discountTotal: json['discountTotal'] as String? ?? '0',
      taxTotal: json['taxTotal'] as String? ?? '0',
      grandTotal: json['grandTotal'] as String? ?? '0',
      effectiveDiscountPercent: json['effectiveDiscountPercent'] as String? ?? '0.00',
      requiresDiscountOverride: json['requiresDiscountOverride'] as bool? ?? false,
      lines: rawLines
          .whereType<Map<String, dynamic>>()
          .map(CalculatedCartLine.fromJson)
          .toList(growable: false),
    );
  }
}

class StaffInvoiceSummary {
  const StaffInvoiceSummary({
    required this.id,
    required this.branchCode,
    required this.branchName,
    required this.customerCode,
    required this.customerName,
    required this.sourceType,
    required this.status,
    required this.issuedAt,
    required this.grandTotal,
    required this.paidTotal,
    required this.outstandingAmount,
    this.branchNameSecondary,
    this.customerNameSecondary,
    this.invoiceNumber,
    this.originalInvoiceNumber,
  });

  final String id;
  final String branchCode;
  final String branchName;
  final String? branchNameSecondary;
  final String customerCode;
  final String customerName;
  final String? customerNameSecondary;
  final String? invoiceNumber;
  final String? originalInvoiceNumber;
  final String sourceType;
  final String status;
  final String issuedAt;
  final String grandTotal;
  final String paidTotal;
  final String outstandingAmount;

  String get displayNumber => (invoiceNumber != null && invoiceNumber!.isNotEmpty)
      ? invoiceNumber!
      : (originalInvoiceNumber ?? id);

  factory StaffInvoiceSummary.fromJson(Map<String, dynamic> json) => StaffInvoiceSummary(
    id: json['id'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    branchNameSecondary: json['branchNameSecondary'] as String?,
    customerCode: json['customerCode'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    customerNameSecondary: json['customerNameSecondary'] as String?,
    invoiceNumber: json['invoiceNumber'] as String?,
    originalInvoiceNumber: json['originalInvoiceNumber'] as String?,
    sourceType: json['sourceType'] as String? ?? 'LIVE_SALE',
    status: json['status'] as String? ?? 'DRAFT',
    issuedAt: json['issuedAt'] as String? ?? '',
    grandTotal: json['grandTotal'] as String? ?? '0',
    paidTotal: json['paidTotal'] as String? ?? '0',
    outstandingAmount: json['outstandingAmount'] as String? ?? '0',
  );
}

class StaffInvoiceItem {
  const StaffInvoiceItem({
    required this.id,
    required this.descriptionSnapshot,
    required this.unitCode,
    required this.quantity,
    required this.actualUnitPrice,
    required this.discountAmount,
    required this.taxAmount,
    required this.lineTotal,
  });

  final String id;
  final String descriptionSnapshot;
  final String unitCode;
  final String quantity;
  final String actualUnitPrice;
  final String discountAmount;
  final String taxAmount;
  final String lineTotal;

  factory StaffInvoiceItem.fromJson(Map<String, dynamic> json) => StaffInvoiceItem(
    id: json['id'] as String? ?? '',
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    quantity: json['quantity'] as String? ?? '0',
    actualUnitPrice: json['actualUnitPrice'] as String? ?? '0',
    discountAmount: json['discountAmount'] as String? ?? '0',
    taxAmount: json['taxAmount'] as String? ?? '0',
    lineTotal: json['lineTotal'] as String? ?? '0',
  );
}

class StaffInvoiceDetail extends StaffInvoiceSummary {
  const StaffInvoiceDetail({
    required super.id,
    required super.branchCode,
    required super.branchName,
    required super.customerCode,
    required super.customerName,
    required super.sourceType,
    required super.status,
    required super.issuedAt,
    required super.grandTotal,
    required super.paidTotal,
    required super.outstandingAmount,
    required this.subtotal,
    required this.discountTotal,
    required this.taxTotal,
    super.branchNameSecondary,
    super.customerNameSecondary,
    super.invoiceNumber,
    super.originalInvoiceNumber,
    this.notes,
    this.voidReason,
    this.items = const <StaffInvoiceItem>[],
  });

  final String subtotal;
  final String discountTotal;
  final String taxTotal;
  final String? notes;
  final String? voidReason;
  final List<StaffInvoiceItem> items;

  factory StaffInvoiceDetail.fromJson(Map<String, dynamic> json) {
    final summary = StaffInvoiceSummary.fromJson(json);
    final rawItems = json['items'] as List<dynamic>? ?? const <dynamic>[];
    return StaffInvoiceDetail(
      id: summary.id,
      branchCode: summary.branchCode,
      branchName: summary.branchName,
      branchNameSecondary: summary.branchNameSecondary,
      customerCode: summary.customerCode,
      customerName: summary.customerName,
      customerNameSecondary: summary.customerNameSecondary,
      invoiceNumber: summary.invoiceNumber,
      originalInvoiceNumber: summary.originalInvoiceNumber,
      sourceType: summary.sourceType,
      status: summary.status,
      issuedAt: summary.issuedAt,
      grandTotal: summary.grandTotal,
      paidTotal: summary.paidTotal,
      outstandingAmount: summary.outstandingAmount,
      subtotal: json['subtotal'] as String? ?? '0',
      discountTotal: json['discountTotal'] as String? ?? '0',
      taxTotal: json['taxTotal'] as String? ?? '0',
      notes: json['notes'] as String?,
      voidReason: json['voidReason'] as String?,
      items: rawItems
          .whereType<Map<String, dynamic>>()
          .map(StaffInvoiceItem.fromJson)
          .toList(growable: false),
    );
  }
}

class StaffReceiptSummary {
  const StaffReceiptSummary({
    required this.id,
    required this.paymentId,
    required this.paymentNumber,
    required this.paymentMethod,
    required this.paymentStatus,
    required this.branchCode,
    required this.customerCode,
    required this.customerName,
    required this.receiptNumber,
    required this.issuedAt,
    required this.amount,
    this.branchNameSecondary,
    this.customerNameSecondary,
    this.notes,
  });

  final String id;
  final String paymentId;
  final String paymentNumber;
  final String paymentMethod;
  final String paymentStatus;
  final String branchCode;
  final String? branchNameSecondary;
  final String customerCode;
  final String customerName;
  final String? customerNameSecondary;
  final String receiptNumber;
  final String issuedAt;
  final String amount;
  final String? notes;

  factory StaffReceiptSummary.fromJson(Map<String, dynamic> json) => StaffReceiptSummary(
    id: json['id'] as String? ?? '',
    paymentId: json['paymentId'] as String? ?? '',
    paymentNumber: json['paymentNumber'] as String? ?? '',
    paymentMethod: json['paymentMethod'] as String? ?? '',
    paymentStatus: json['paymentStatus'] as String? ?? 'POSTED',
    branchCode: json['branchCode'] as String? ?? '',
    branchNameSecondary: json['branchNameSecondary'] as String?,
    customerCode: json['customerCode'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    customerNameSecondary: json['customerNameSecondary'] as String?,
    receiptNumber: json['receiptNumber'] as String? ?? '',
    issuedAt: json['issuedAt'] as String? ?? '',
    amount: json['amount'] as String? ?? '0',
    notes: json['notes'] as String?,
  );
}

class StaffReceiptAllocation {
  const StaffReceiptAllocation({
    required this.invoiceId,
    required this.allocatedAmount,
    this.invoiceNumber,
  });

  final String invoiceId;
  final String? invoiceNumber;
  final String allocatedAmount;

  factory StaffReceiptAllocation.fromJson(Map<String, dynamic> json) => StaffReceiptAllocation(
    invoiceId: json['invoiceId'] as String? ?? '',
    invoiceNumber: json['invoiceNumber'] as String?,
    allocatedAmount: json['allocatedAmount'] as String? ?? '0',
  );
}

class StaffShopProfile {
  const StaffShopProfile({
    required this.tenantId,
    required this.slug,
    required this.name,
    required this.workspaceMode,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.timezone,
    this.nameSecondary,
    this.tagline = '',
    this.phone = '',
    this.email = '',
    this.address = '',
    this.taxId = '',
    this.facebookPage = '',
    this.kbzPayPhone = '',
    this.kbzPayName = '',
    this.wavePayPhone = '',
    this.wavePayName = '',
    this.receiptHeaderNote = '',
    this.receiptFooterNote = '',
  });

  final String tenantId;
  final String slug;
  final String name;
  final String? nameSecondary;
  final String workspaceMode;
  final String defaultCurrency;
  final int currencyScale;
  final String timezone;
  final String tagline;
  final String phone;
  final String email;
  final String address;
  final String taxId;
  final String facebookPage;
  final String kbzPayPhone;
  final String kbzPayName;
  final String wavePayPhone;
  final String wavePayName;
  final String receiptHeaderNote;
  final String receiptFooterNote;

  bool get hasKbzPay => kbzPayPhone.trim().isNotEmpty;
  bool get hasWavePay => wavePayPhone.trim().isNotEmpty;
  bool get hasWalletReceiver => hasKbzPay || hasWavePay;

  factory StaffShopProfile.fromJson(Map<String, dynamic> json) => StaffShopProfile(
    tenantId: json['tenantId'] as String? ?? '',
    slug: json['slug'] as String? ?? '',
    name: json['name'] as String? ?? '',
    nameSecondary: json['nameSecondary'] as String?,
    workspaceMode: json['workspaceMode'] as String? ?? 'LIVE',
    defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? 0,
    timezone: json['timezone'] as String? ?? 'Asia/Yangon',
    tagline: json['tagline'] as String? ?? '',
    phone: json['phone'] as String? ?? '',
    email: json['email'] as String? ?? '',
    address: json['address'] as String? ?? '',
    taxId: json['taxId'] as String? ?? '',
    facebookPage: json['facebookPage'] as String? ?? '',
    kbzPayPhone: json['kbzPayPhone'] as String? ?? '',
    kbzPayName: json['kbzPayName'] as String? ?? '',
    wavePayPhone: json['wavePayPhone'] as String? ?? '',
    wavePayName: json['wavePayName'] as String? ?? '',
    receiptHeaderNote: json['receiptHeaderNote'] as String? ?? '',
    receiptFooterNote: json['receiptFooterNote'] as String? ?? '',
  );
}

class StaffReceiptDetail extends StaffReceiptSummary {
  const StaffReceiptDetail({
    required super.id,
    required super.paymentId,
    required super.paymentNumber,
    required super.paymentMethod,
    required super.paymentStatus,
    required super.branchCode,
    required super.customerCode,
    required super.customerName,
    required super.receiptNumber,
    required super.issuedAt,
    required super.amount,
    required this.branchName,
    required this.tenantName,
    required this.defaultCurrency,
    required this.currencyScale,
    super.branchNameSecondary,
    super.customerNameSecondary,
    this.tenantNameSecondary,
    super.notes,
    this.referenceNo,
    this.branchAddress,
    this.branchPhone,
    this.customerPhone,
    this.footerNote,
    this.shopTagline,
    this.shopPhone,
    this.shopAddress,
    this.shopTaxId,
    this.shopFacebookPage,
    this.kbzPayPhone,
    this.kbzPayName,
    this.wavePayPhone,
    this.wavePayName,
    this.receiptHeaderNote,
    this.allocatedInvoices = const <StaffReceiptAllocation>[],
  });

  final String branchName;
  final String? referenceNo;
  final String tenantName;
  final String? tenantNameSecondary;
  final String defaultCurrency;
  final int currencyScale;
  final String? branchAddress;
  final String? branchPhone;
  final String? customerPhone;
  final String? footerNote;
  final String? shopTagline;
  final String? shopPhone;
  final String? shopAddress;
  final String? shopTaxId;
  final String? shopFacebookPage;
  final String? kbzPayPhone;
  final String? kbzPayName;
  final String? wavePayPhone;
  final String? wavePayName;
  final String? receiptHeaderNote;
  final List<StaffReceiptAllocation> allocatedInvoices;

  factory StaffReceiptDetail.fromJson(Map<String, dynamic> json) {
    final summary = StaffReceiptSummary.fromJson(json);
    final rawAllocs = json['allocatedInvoices'] as List<dynamic>? ?? const <dynamic>[];
    return StaffReceiptDetail(
      id: summary.id,
      paymentId: summary.paymentId,
      paymentNumber: summary.paymentNumber,
      paymentMethod: summary.paymentMethod,
      paymentStatus: summary.paymentStatus,
      branchCode: summary.branchCode,
      branchNameSecondary: summary.branchNameSecondary,
      customerCode: summary.customerCode,
      customerName: summary.customerName,
      customerNameSecondary: summary.customerNameSecondary,
      receiptNumber: summary.receiptNumber,
      issuedAt: summary.issuedAt,
      amount: summary.amount,
      notes: summary.notes,
      branchName: json['branchName'] as String? ?? '',
      referenceNo: json['referenceNo'] as String?,
      tenantName: json['tenantName'] as String? ?? '',
      tenantNameSecondary: json['tenantNameSecondary'] as String?,
      defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
      currencyScale: (json['currencyScale'] as num?)?.toInt() ?? 0,
      branchAddress: json['branchAddress'] as String?,
      branchPhone: json['branchPhone'] as String?,
      customerPhone: json['customerPhone'] as String?,
      footerNote: json['footerNote'] as String?,
      shopTagline: json['shopTagline'] as String?,
      shopPhone: json['shopPhone'] as String?,
      shopAddress: json['shopAddress'] as String?,
      shopTaxId: json['shopTaxId'] as String?,
      shopFacebookPage: json['shopFacebookPage'] as String?,
      kbzPayPhone: json['kbzPayPhone'] as String?,
      kbzPayName: json['kbzPayName'] as String?,
      wavePayPhone: json['wavePayPhone'] as String?,
      wavePayName: json['wavePayName'] as String?,
      receiptHeaderNote: json['receiptHeaderNote'] as String?,
      allocatedInvoices: rawAllocs
          .whereType<Map<String, dynamic>>()
          .map(StaffReceiptAllocation.fromJson)
          .toList(growable: false),
    );
  }
}

class StaffCheckoutResponse {
  const StaffCheckoutResponse({required this.saleNumber, required this.invoice});

  final String saleNumber;
  final StaffInvoiceDetail invoice;

  factory StaffCheckoutResponse.fromJson(Map<String, dynamic> json) {
    final saleMap = json['sale'] as Map<String, dynamic>? ?? const <String, dynamic>{};
    final invMap = json['invoice'] as Map<String, dynamic>? ?? const <String, dynamic>{};
    return StaffCheckoutResponse(
      saleNumber: saleMap['saleNumber'] as String? ?? '',
      invoice: StaffInvoiceDetail.fromJson(invMap),
    );
  }
}
