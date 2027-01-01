import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

@immutable
class HeldSaleItem {
  const HeldSaleItem({
    required this.id,
    required this.productId,
    required this.sku,
    required this.productName,
    required this.unitId,
    required this.unitCode,
    required this.quantity,
    required this.conversionFactor,
    required this.catalogUnitPrice,
    required this.actualUnitPrice,
    this.discountType,
    this.discountValue,
    this.discountAmount = '0',
    required this.lineTotal,
  });

  final String id;
  final String productId;
  final String sku;
  final String productName;
  final String unitId;
  final String unitCode;
  final String quantity;
  final String conversionFactor;
  final String catalogUnitPrice;
  final String actualUnitPrice;
  final String? discountType;
  final String? discountValue;
  final String discountAmount;
  final String lineTotal;

  factory HeldSaleItem.fromJson(Map<String, dynamic> json) => HeldSaleItem(
    id: json['id'] as String? ?? '',
    productId: json['productId'] as String? ?? '',
    sku: json['sku'] as String? ?? '',
    productName: json['productName'] as String? ?? '',
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    quantity: json['quantity']?.toString() ?? '1',
    conversionFactor: json['conversionFactor']?.toString() ?? '1',
    catalogUnitPrice: json['catalogUnitPrice']?.toString() ?? '0',
    actualUnitPrice: json['actualUnitPrice']?.toString() ?? '0',
    discountType: json['discountType'] as String?,
    discountValue: json['discountValue']?.toString(),
    discountAmount: json['discountAmount']?.toString() ?? '0',
    lineTotal: json['lineTotal']?.toString() ?? '0',
  );
}

@immutable
class HeldSaleRecord {
  const HeldSaleRecord({
    required this.id,
    required this.tenantId,
    required this.branchId,
    this.branchCode = '',
    this.branchName = '',
    required this.customerId,
    this.customerCode = '',
    required this.customerName,
    required this.saleNumber,
    required this.channel,
    required this.status,
    required this.soldAt,
    required this.cashierId,
    this.discountType,
    this.discountValue,
    this.discountReason,
    this.notes,
    this.invoiceId,
    this.invoiceNumber,
    required this.createdAt,
    required this.updatedAt,
    required this.items,
  });

  final String id;
  final String tenantId;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String customerId;
  final String customerCode;
  final String customerName;
  final String saleNumber;
  final String channel;
  final String status;
  final String soldAt;
  final String cashierId;
  final String? discountType;
  final String? discountValue;
  final String? discountReason;
  final String? notes;
  final String? invoiceId;
  final String? invoiceNumber;
  final String createdAt;
  final String updatedAt;
  final List<HeldSaleItem> items;

  int get itemCount => items.length;

  Decimal get linesSubtotal {
    var total = Decimal.zero;
    for (final item in items) {
      total += MoneyFormatter.parseOrZero(item.lineTotal);
    }
    return total;
  }

  factory HeldSaleRecord.fromJson(Map<String, dynamic> json) => HeldSaleRecord(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    customerId: json['customerId'] as String? ?? '',
    customerCode: json['customerCode'] as String? ?? '',
    customerName: json['customerName'] as String? ?? 'Walk-In Customer',
    saleNumber: json['saleNumber'] as String? ?? '',
    channel: (json['channel'] as String? ?? 'POS').trim().toUpperCase(),
    status: (json['status'] as String? ?? 'DRAFT').trim().toUpperCase(),
    soldAt: json['soldAt'] as String? ?? '',
    cashierId: json['cashierId'] as String? ?? '',
    discountType: json['discountType'] as String?,
    discountValue: json['discountValue']?.toString(),
    discountReason: json['discountReason'] as String?,
    notes: (json['notes'] as String?)?.trim(),
    invoiceId: json['invoiceId'] as String?,
    invoiceNumber: json['invoiceNumber'] as String?,
    createdAt: json['createdAt'] as String? ?? '',
    updatedAt: json['updatedAt'] as String? ?? '',
    items: ((json['items'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(HeldSaleItem.fromJson)
        .toList(growable: false),
  );
}

@immutable
class HeldCartLineInput {
  const HeldCartLineInput({
    required this.productId,
    this.unitId,
    required this.quantity,
    this.actualUnitPrice,
    this.discountType,
    this.discountValue,
  });

  final String productId;
  final String? unitId;
  final String quantity;
  final String? actualUnitPrice;
  final String? discountType;
  final String? discountValue;

  Map<String, Object?> toJson() {
    final trimmedUnitId = unitId?.trim();
    final trimmedPrice = actualUnitPrice?.trim();
    final trimmedDiscType = discountType?.trim().toUpperCase();
    final trimmedDiscVal = discountValue?.trim();
    return <String, Object?>{
      'productId': productId.trim(),
      if (trimmedUnitId != null && trimmedUnitId.isNotEmpty) 'unitId': trimmedUnitId,
      'quantity': _formatQuantityForApi(quantity),
      if (trimmedPrice != null && trimmedPrice.isNotEmpty)
        'actualUnitPrice': _formatMoneyForApi(trimmedPrice),
      if (trimmedDiscType != null &&
          trimmedDiscType.isNotEmpty &&
          trimmedDiscVal != null &&
          trimmedDiscVal.isNotEmpty) ...<String, Object?>{
        'discountType': trimmedDiscType,
        'discountValue': _formatMoneyForApi(trimmedDiscVal),
      },
    };
  }
}

@immutable
class HeldCartDiscountInput {
  const HeldCartDiscountInput({
    required this.discountType,
    required this.discountValue,
    this.reason,
  });

  /// `'FIXED'` or `'PERCENTAGE'`.
  final String discountType;
  final String discountValue;
  final String? reason;

  Map<String, Object?> toJson() {
    final trimmedReason = reason?.trim();
    return <String, Object?>{
      'discountType': discountType.trim().toUpperCase(),
      'discountValue': _formatMoneyForApi(discountValue),
      if (trimmedReason != null && trimmedReason.isNotEmpty) 'reason': trimmedReason,
    };
  }
}

@immutable
class ParkCartRequest {
  const ParkCartRequest({
    required this.branchId,
    required this.customerId,
    this.channel = 'POS',
    this.invoiceDiscount,
    this.notes,
    required this.items,
  });

  final String branchId;
  final String customerId;
  final String channel;
  final HeldCartDiscountInput? invoiceDiscount;
  final String? notes;
  final List<HeldCartLineInput> items;

  Map<String, Object?> toJson() {
    final trimmedNotes = notes?.trim();
    return <String, Object?>{
      'branchId': branchId.trim(),
      'customerId': customerId.trim(),
      'channel': channel.trim().toUpperCase(),
      if (invoiceDiscount != null) 'invoiceDiscount': invoiceDiscount!.toJson(),
      if (trimmedNotes != null && trimmedNotes.isNotEmpty) 'notes': trimmedNotes,
      'items': items.map((item) => item.toJson()).toList(growable: false),
    };
  }
}

@immutable
class UpdateHeldCartRequest {
  const UpdateHeldCartRequest({
    this.customerId,
    this.invoiceDiscount,
    this.clearInvoiceDiscount = false,
    this.notes,
    this.items,
  });

  final String? customerId;
  final HeldCartDiscountInput? invoiceDiscount;
  final bool clearInvoiceDiscount;
  final String? notes;
  final List<HeldCartLineInput>? items;

  Map<String, Object?> toJson() {
    final trimmedCustomer = customerId?.trim();
    final trimmedNotes = notes?.trim();
    return <String, Object?>{
      if (trimmedCustomer != null && trimmedCustomer.isNotEmpty) 'customerId': trimmedCustomer,
      if (clearInvoiceDiscount)
        'invoiceDiscount': null
      else if (invoiceDiscount != null)
        'invoiceDiscount': invoiceDiscount!.toJson(),
      if (trimmedNotes != null) 'notes': trimmedNotes.isEmpty ? null : trimmedNotes,
      if (items != null && items!.isNotEmpty)
        'items': items!.map((item) => item.toJson()).toList(growable: false),
    };
  }
}

String _formatMoneyForApi(String raw) {
  final normalized = normalizeMyanmarDigits(raw).trim();
  final dec = MoneyFormatter.parseOrZero(normalized).round(scale: 2);
  return dec.toStringAsFixed(2);
}

String _formatQuantityForApi(String raw) {
  final normalized = normalizeMyanmarDigits(raw).trim();
  final dec = MoneyFormatter.parseOrZero(normalized).round(scale: 4);
  final str = dec.toString();
  return str.contains('.')
      ? str.replaceAll(RegExp(r'0+$'), '').replaceAll(RegExp(r'\.$'), '')
      : str;
}
