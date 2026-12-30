import 'dart:convert';

import 'package:crypto/crypto.dart';
import 'package:decimal/decimal.dart';
import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum InvoiceStatusValue {
  draft('DRAFT', 'Draft'),
  finalized('FINALIZED', 'Finalized'),
  migrated('MIGRATED', 'Migrated'),
  voided('VOIDED', 'Voided');

  const InvoiceStatusValue(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static InvoiceStatusValue fromApi(String? raw) => values.firstWhere(
    (s) => s.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => InvoiceStatusValue.finalized,
  );
}

enum SalesHistoryFilter {
  all('All'),
  finalized('Finalized'),
  unpaid('Unpaid'),
  voided('Voided');

  const SalesHistoryFilter(this.label);

  final String label;
}

enum ReturnSettlementType {
  cashRefund('CASH_REFUND', 'Cash / Digital Refund'),
  creditNote('CREDIT_NOTE', 'Customer Credit Note');

  const ReturnSettlementType(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static ReturnSettlementType fromApi(String? raw) => values.firstWhere(
    (t) => t.apiValue == (raw ?? '').trim().toUpperCase(),
    orElse: () => ReturnSettlementType.cashRefund,
  );
}

enum RefundPaymentMethodOption {
  cash('CASH', 'Cash'),
  kpay('KPAY', 'KBZPay'),
  mmqr('MMQR', 'MMQR / WavePay'),
  bankTransfer('BANK_TRANSFER', 'Bank Transfer'),
  card('CARD', 'Card');

  const RefundPaymentMethodOption(this.apiValue, this.label);

  final String apiValue;
  final String label;
}

@immutable
class SalesHistoryPaginationMeta {
  const SalesHistoryPaginationMeta({
    this.page = 1,
    this.limit = 30,
    this.totalItems = 0,
    this.totalPages = 1,
    this.hasNextPage = false,
  });

  final int page;
  final int limit;
  final int totalItems;
  final int totalPages;
  final bool hasNextPage;

  factory SalesHistoryPaginationMeta.fromJson(Map<String, dynamic>? json) {
    if (json == null) return const SalesHistoryPaginationMeta();
    return SalesHistoryPaginationMeta(
      page: (json['page'] as num?)?.toInt() ?? 1,
      limit: (json['limit'] as num?)?.toInt() ?? 30,
      totalItems: (json['totalItems'] as num?)?.toInt() ?? 0,
      totalPages: (json['totalPages'] as num?)?.toInt() ?? 1,
      hasNextPage: json['hasNextPage'] == true,
    );
  }
}

@immutable
class PaginatedInvoices {
  const PaginatedInvoices({required this.data, required this.meta});

  final List<InvoiceSummary> data;
  final SalesHistoryPaginationMeta meta;
}

@immutable
class PaginatedSalesReturns {
  const PaginatedSalesReturns({required this.data, required this.meta});

  final List<SalesReturnRecord> data;
  final SalesHistoryPaginationMeta meta;
}

@immutable
class InvoiceSummary {
  const InvoiceSummary({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.branchCode,
    required this.branchName,
    required this.customerId,
    required this.customerCode,
    required this.customerName,
    this.saleId,
    this.invoiceNumber,
    this.originalInvoiceNumber,
    required this.sourceType,
    required this.status,
    required this.issuedAt,
    this.dueAt,
    this.finalizedAt,
    this.voidedAt,
    required this.subtotal,
    required this.discountTotal,
    required this.taxTotal,
    required this.grandTotal,
    required this.paidTotal,
    required this.creditedTotal,
    required this.returnedTotal,
    required this.outstandingAmount,
    required this.createdById,
    required this.createdAt,
    required this.updatedAt,
  });

  final String id;
  final String tenantId;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String customerId;
  final String customerCode;
  final String customerName;
  final String? saleId;
  final String? invoiceNumber;
  final String? originalInvoiceNumber;
  final String sourceType;
  final InvoiceStatusValue status;
  final String issuedAt;
  final String? dueAt;
  final String? finalizedAt;
  final String? voidedAt;
  final String subtotal;
  final String discountTotal;
  final String taxTotal;
  final String grandTotal;
  final String paidTotal;
  final String creditedTotal;
  final String returnedTotal;
  final String outstandingAmount;
  final String createdById;
  final String createdAt;
  final String updatedAt;

  String get displayNumber => (invoiceNumber != null && invoiceNumber!.isNotEmpty)
      ? invoiceNumber!
      : (originalInvoiceNumber ?? 'DRAFT');

  bool get isLiveUnpaidVoidable =>
      status == InvoiceStatusValue.finalized &&
      sourceType == 'LIVE_SALE' &&
      !MoneyFormatter.isGreaterThanZero(paidTotal) &&
      !MoneyFormatter.isGreaterThanZero(returnedTotal);

  bool get isReturnable =>
      status == InvoiceStatusValue.finalized &&
      MoneyFormatter.subtract(grandTotal, returnedTotal) > Decimal.zero;

  bool get isPrintable =>
      status == InvoiceStatusValue.finalized || status == InvoiceStatusValue.migrated;

  factory InvoiceSummary.fromJson(Map<String, dynamic> json) => InvoiceSummary(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    customerId: json['customerId'] as String? ?? '',
    customerCode: json['customerCode'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    saleId: json['saleId'] as String?,
    invoiceNumber: (json['invoiceNumber'] as String?)?.trim(),
    originalInvoiceNumber: (json['originalInvoiceNumber'] as String?)?.trim(),
    sourceType: (json['sourceType'] as String? ?? 'LIVE_SALE').trim().toUpperCase(),
    status: InvoiceStatusValue.fromApi(json['status'] as String?),
    issuedAt: json['issuedAt'] as String? ?? '',
    dueAt: json['dueAt'] as String?,
    finalizedAt: json['finalizedAt'] as String?,
    voidedAt: json['voidedAt'] as String?,
    subtotal: json['subtotal']?.toString() ?? '0',
    discountTotal: json['discountTotal']?.toString() ?? '0',
    taxTotal: json['taxTotal']?.toString() ?? '0',
    grandTotal: json['grandTotal']?.toString() ?? '0',
    paidTotal: json['paidTotal']?.toString() ?? '0',
    creditedTotal: json['creditedTotal']?.toString() ?? '0',
    returnedTotal: json['returnedTotal']?.toString() ?? '0',
    outstandingAmount: json['outstandingAmount']?.toString() ?? '0',
    createdById: json['createdById'] as String? ?? '',
    createdAt: json['createdAt'] as String? ?? '',
    updatedAt: json['updatedAt'] as String? ?? '',
  );
}

@immutable
class InvoiceItem {
  const InvoiceItem({
    required this.id,
    this.productId,
    required this.descriptionSnapshot,
    required this.unitId,
    required this.unitCode,
    required this.unitAllowsDecimal,
    required this.quantity,
    required this.conversionFactor,
    required this.baseQuantity,
    required this.catalogUnitPrice,
    required this.actualUnitPrice,
    required this.discountAmount,
    required this.taxRate,
    required this.taxAmount,
    required this.lineTotal,
  });

  final String id;
  final String? productId;
  final String descriptionSnapshot;
  final String unitId;
  final String unitCode;
  final bool unitAllowsDecimal;
  final String quantity;
  final String conversionFactor;
  final String baseQuantity;
  final String catalogUnitPrice;
  final String actualUnitPrice;
  final String discountAmount;
  final String taxRate;
  final String taxAmount;
  final String lineTotal;

  factory InvoiceItem.fromJson(Map<String, dynamic> json) => InvoiceItem(
    id: json['id'] as String? ?? '',
    productId: json['productId'] as String?,
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    unitAllowsDecimal: json['unitAllowsDecimal'] == true,
    quantity: json['quantity']?.toString() ?? '0',
    conversionFactor: json['conversionFactor']?.toString() ?? '1',
    baseQuantity: json['baseQuantity']?.toString() ?? '0',
    catalogUnitPrice: json['catalogUnitPrice']?.toString() ?? '0',
    actualUnitPrice: json['actualUnitPrice']?.toString() ?? '0',
    discountAmount: json['discountAmount']?.toString() ?? '0',
    taxRate: json['taxRate']?.toString() ?? '0',
    taxAmount: json['taxAmount']?.toString() ?? '0',
    lineTotal: json['lineTotal']?.toString() ?? '0',
  );
}

@immutable
class InvoiceDiscount {
  const InvoiceDiscount({
    required this.id,
    required this.discountType,
    required this.discountValue,
    required this.computedAmount,
    this.reason,
    required this.appliedById,
    this.approvedById,
    required this.createdAt,
  });

  final String id;
  final String discountType;
  final String discountValue;
  final String computedAmount;
  final String? reason;
  final String appliedById;
  final String? approvedById;
  final String createdAt;

  factory InvoiceDiscount.fromJson(Map<String, dynamic> json) => InvoiceDiscount(
    id: json['id'] as String? ?? '',
    discountType: (json['discountType'] as String? ?? 'FIXED').trim().toUpperCase(),
    discountValue: json['discountValue']?.toString() ?? '0',
    computedAmount: json['computedAmount']?.toString() ?? '0',
    reason: (json['reason'] as String?)?.trim(),
    appliedById: json['appliedById'] as String? ?? '',
    approvedById: json['approvedById'] as String?,
    createdAt: json['createdAt'] as String? ?? '',
  );
}

@immutable
class InvoiceAllocationSummary {
  const InvoiceAllocationSummary({
    required this.id,
    required this.paymentId,
    required this.paymentNumber,
    required this.paymentMethod,
    required this.allocatedAmount,
    this.reversedAt,
    required this.createdAt,
  });

  final String id;
  final String paymentId;
  final String paymentNumber;
  final String paymentMethod;
  final String allocatedAmount;
  final String? reversedAt;
  final String createdAt;

  factory InvoiceAllocationSummary.fromJson(Map<String, dynamic> json) => InvoiceAllocationSummary(
    id: json['id'] as String? ?? '',
    paymentId: json['paymentId'] as String? ?? '',
    paymentNumber: json['paymentNumber'] as String? ?? '',
    paymentMethod: (json['paymentMethod'] as String? ?? 'CASH').trim().toUpperCase(),
    allocatedAmount: json['allocatedAmount']?.toString() ?? '0',
    reversedAt: json['reversedAt'] as String?,
    createdAt: json['createdAt'] as String? ?? '',
  );
}

@immutable
class InvoiceReturnSummary {
  const InvoiceReturnSummary({
    required this.id,
    required this.returnNumber,
    required this.totalRefundAmount,
    required this.settlementType,
    required this.createdAt,
  });

  final String id;
  final String returnNumber;
  final String totalRefundAmount;
  final ReturnSettlementType settlementType;
  final String createdAt;

  factory InvoiceReturnSummary.fromJson(Map<String, dynamic> json) => InvoiceReturnSummary(
    id: json['id'] as String? ?? '',
    returnNumber: json['returnNumber'] as String? ?? '',
    totalRefundAmount: json['totalRefundAmount']?.toString() ?? '0',
    settlementType: ReturnSettlementType.fromApi(json['settlementType'] as String?),
    createdAt: json['createdAt'] as String? ?? '',
  );
}

@immutable
class InvoiceDetail extends InvoiceSummary {
  const InvoiceDetail({
    required super.id,
    required super.tenantId,
    required super.branchId,
    required super.branchCode,
    required super.branchName,
    required super.customerId,
    required super.customerCode,
    required super.customerName,
    super.saleId,
    super.invoiceNumber,
    super.originalInvoiceNumber,
    required super.sourceType,
    required super.status,
    required super.issuedAt,
    super.dueAt,
    super.finalizedAt,
    super.voidedAt,
    required super.subtotal,
    required super.discountTotal,
    required super.taxTotal,
    required super.grandTotal,
    required super.paidTotal,
    required super.creditedTotal,
    required super.returnedTotal,
    required super.outstandingAmount,
    required super.createdById,
    required super.createdAt,
    required super.updatedAt,
    this.cashierName,
    this.voidedById,
    this.voidedByName,
    this.voidReason,
    this.notes,
    this.version = 1,
    this.items = const <InvoiceItem>[],
    this.discounts = const <InvoiceDiscount>[],
    this.paymentAllocations = const <InvoiceAllocationSummary>[],
    this.returns = const <InvoiceReturnSummary>[],
  });

  final String? cashierName;
  final String? voidedById;
  final String? voidedByName;
  final String? voidReason;
  final String? notes;
  final int version;
  final List<InvoiceItem> items;
  final List<InvoiceDiscount> discounts;
  final List<InvoiceAllocationSummary> paymentAllocations;
  final List<InvoiceReturnSummary> returns;

  factory InvoiceDetail.fromJson(Map<String, dynamic> json) {
    final base = InvoiceSummary.fromJson(json);
    return InvoiceDetail(
      id: base.id,
      tenantId: base.tenantId,
      branchId: base.branchId,
      branchCode: base.branchCode,
      branchName: base.branchName,
      customerId: base.customerId,
      customerCode: base.customerCode,
      customerName: base.customerName,
      saleId: base.saleId,
      invoiceNumber: base.invoiceNumber,
      originalInvoiceNumber: base.originalInvoiceNumber,
      sourceType: base.sourceType,
      status: base.status,
      issuedAt: base.issuedAt,
      dueAt: base.dueAt,
      finalizedAt: base.finalizedAt,
      voidedAt: base.voidedAt,
      subtotal: base.subtotal,
      discountTotal: base.discountTotal,
      taxTotal: base.taxTotal,
      grandTotal: base.grandTotal,
      paidTotal: base.paidTotal,
      creditedTotal: base.creditedTotal,
      returnedTotal: base.returnedTotal,
      outstandingAmount: base.outstandingAmount,
      createdById: base.createdById,
      createdAt: base.createdAt,
      updatedAt: base.updatedAt,
      cashierName: (json['cashierName'] as String?)?.trim(),
      voidedById: json['voidedById'] as String?,
      voidedByName: (json['voidedByName'] as String?)?.trim(),
      voidReason: (json['voidReason'] as String?)?.trim(),
      notes: (json['notes'] as String?)?.trim(),
      version: (json['version'] as num?)?.toInt() ?? 1,
      items: ((json['items'] as List<dynamic>?) ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(InvoiceItem.fromJson)
          .toList(growable: false),
      discounts: ((json['discounts'] as List<dynamic>?) ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(InvoiceDiscount.fromJson)
          .toList(growable: false),
      paymentAllocations: ((json['paymentAllocations'] as List<dynamic>?) ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(InvoiceAllocationSummary.fromJson)
          .toList(growable: false),
      returns: ((json['returns'] as List<dynamic>?) ?? const <dynamic>[])
          .whereType<Map<String, dynamic>>()
          .map(InvoiceReturnSummary.fromJson)
          .toList(growable: false),
    );
  }
}

@immutable
class InvoicePrintLine {
  const InvoicePrintLine({
    required this.id,
    this.productId,
    this.sku,
    required this.descriptionSnapshot,
    required this.unitCode,
    required this.quantity,
    required this.catalogUnitPrice,
    required this.actualUnitPrice,
    required this.discountAmount,
    required this.taxAmount,
    required this.lineTotal,
  });

  final String id;
  final String? productId;
  final String? sku;
  final String descriptionSnapshot;
  final String unitCode;
  final String quantity;
  final String catalogUnitPrice;
  final String actualUnitPrice;
  final String discountAmount;
  final String taxAmount;
  final String lineTotal;

  factory InvoicePrintLine.fromJson(Map<String, dynamic> json) => InvoicePrintLine(
    id: json['id'] as String? ?? '',
    productId: json['productId'] as String?,
    sku: (json['sku'] as String?)?.trim(),
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    quantity: json['quantity']?.toString() ?? '0',
    catalogUnitPrice: json['catalogUnitPrice']?.toString() ?? '0',
    actualUnitPrice: json['actualUnitPrice']?.toString() ?? '0',
    discountAmount: json['discountAmount']?.toString() ?? '0',
    taxAmount: json['taxAmount']?.toString() ?? '0',
    lineTotal: json['lineTotal']?.toString() ?? '0',
  );
}

@immutable
class InvoicePrintPayment {
  const InvoicePrintPayment({
    required this.paymentId,
    required this.paymentNumber,
    this.receiptId,
    this.receiptNumber,
    required this.paymentMethod,
    required this.allocatedAmount,
    this.referenceNo,
    required this.paidAt,
    this.receivedByName,
  });

  final String paymentId;
  final String paymentNumber;
  final String? receiptId;
  final String? receiptNumber;
  final String paymentMethod;
  final String allocatedAmount;
  final String? referenceNo;
  final String paidAt;
  final String? receivedByName;

  factory InvoicePrintPayment.fromJson(Map<String, dynamic> json) => InvoicePrintPayment(
    paymentId: json['paymentId'] as String? ?? '',
    paymentNumber: json['paymentNumber'] as String? ?? '',
    receiptId: json['receiptId'] as String?,
    receiptNumber: (json['receiptNumber'] as String?)?.trim(),
    paymentMethod: (json['paymentMethod'] as String? ?? 'CASH').trim().toUpperCase(),
    allocatedAmount: json['allocatedAmount']?.toString() ?? '0',
    referenceNo: (json['referenceNo'] as String?)?.trim(),
    paidAt: json['paidAt'] as String? ?? '',
    receivedByName: (json['receivedByName'] as String?)?.trim(),
  );
}

@immutable
class InvoicePrintData {
  const InvoicePrintData({
    required this.rawJson,
    required this.tenantName,
    this.tenantNameSecondary,
    required this.defaultCurrency,
    required this.currencyScale,
    required this.quantityScale,
    this.shopPhone,
    this.shopAddress,
    this.footerNote,
    required this.invoiceId,
    this.invoiceNumber,
    required this.branchId,
    required this.branchName,
    required this.customerName,
    required this.issuedAt,
    this.cashierName,
    required this.subtotal,
    required this.discountTotal,
    required this.taxTotal,
    required this.grandTotal,
    required this.paidTotal,
    required this.outstandingAmount,
    required this.printCount,
    this.lastPrintedAt,
    required this.items,
    required this.payments,
  });

  final Map<String, dynamic> rawJson;
  final String tenantName;
  final String? tenantNameSecondary;
  final String defaultCurrency;
  final int currencyScale;
  final int quantityScale;
  final String? shopPhone;
  final String? shopAddress;
  final String? footerNote;
  final String invoiceId;
  final String? invoiceNumber;
  final String branchId;
  final String branchName;
  final String customerName;
  final String issuedAt;
  final String? cashierName;
  final String subtotal;
  final String discountTotal;
  final String taxTotal;
  final String grandTotal;
  final String paidTotal;
  final String outstandingAmount;
  final int printCount;
  final String? lastPrintedAt;
  final List<InvoicePrintLine> items;
  final List<InvoicePrintPayment> payments;

  Map<String, dynamic> toRawMap() => Map<String, dynamic>.unmodifiable(rawJson);

  EscPosReceiptDocument toEscPosReceiptDocument() {
    String fmt(String raw) =>
        MoneyFormatter.formatMoney(raw, scale: currencyScale, currency: defaultCurrency);
    final methodLabel = payments.isEmpty
        ? 'Credit / Unpaid'
        : payments.map((p) => p.paymentMethod).toSet().join(', ');

    return EscPosReceiptDocument(
      shopName: tenantName.isNotEmpty ? tenantName : branchName,
      shopPhone: shopPhone,
      shopAddress: shopAddress,
      documentNumber: invoiceNumber ?? invoiceId,
      issuedAtLabel: DateFormatter.formatDateTime(issuedAt),
      cashierName: cashierName ?? '-',
      customerName: customerName,
      lines: items
          .map(
            (line) => EscPosReceiptLine(
              name: line.descriptionSnapshot,
              quantityLabel:
                  '${MoneyFormatter.formatDecimalCompact(line.quantity, maxDecimals: quantityScale)} ${line.unitCode}',
              unitPriceLabel: fmt(line.actualUnitPrice),
              lineTotalLabel: fmt(line.lineTotal),
            ),
          )
          .toList(growable: false),
      subtotalLabel: fmt(subtotal),
      discountLabel: MoneyFormatter.isGreaterThanZero(discountTotal) ? fmt(discountTotal) : null,
      taxLabel: MoneyFormatter.isGreaterThanZero(taxTotal) ? fmt(taxTotal) : null,
      grandTotalLabel: fmt(grandTotal),
      paymentMethodLabel: methodLabel,
      amountTenderedLabel: fmt(paidTotal),
      footerNote: footerNote,
    );
  }

  factory InvoicePrintData.fromJson(Map<String, dynamic> json) => InvoicePrintData(
    rawJson: Map<String, dynamic>.from(json),
    tenantName: json['tenantName'] as String? ?? '',
    tenantNameSecondary: (json['tenantNameSecondary'] as String?)?.trim(),
    defaultCurrency: json['defaultCurrency'] as String? ?? 'MMK',
    currencyScale: (json['currencyScale'] as num?)?.toInt() ?? MoneyFormatter.defaultMoneyScale,
    quantityScale: (json['quantityScale'] as num?)?.toInt() ?? MoneyFormatter.defaultQuantityScale,
    shopPhone: (json['shopPhone'] as String?)?.trim(),
    shopAddress: (json['shopAddress'] as String?)?.trim(),
    footerNote: (json['footerNote'] as String?)?.trim(),
    invoiceId: json['invoiceId'] as String? ?? '',
    invoiceNumber: (json['invoiceNumber'] as String?)?.trim(),
    branchId: json['branchId'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    issuedAt: json['issuedAt'] as String? ?? '',
    cashierName: (json['cashierName'] as String?)?.trim(),
    subtotal: json['subtotal']?.toString() ?? '0',
    discountTotal: json['discountTotal']?.toString() ?? '0',
    taxTotal: json['taxTotal']?.toString() ?? '0',
    grandTotal: json['grandTotal']?.toString() ?? '0',
    paidTotal: json['paidTotal']?.toString() ?? '0',
    outstandingAmount: json['outstandingAmount']?.toString() ?? '0',
    printCount: (json['printCount'] as num?)?.toInt() ?? 0,
    lastPrintedAt: json['lastPrintedAt'] as String?,
    items: ((json['items'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(InvoicePrintLine.fromJson)
        .toList(growable: false),
    payments: ((json['payments'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(InvoicePrintPayment.fromJson)
        .toList(growable: false),
  );
}

@immutable
class PrintLogEntry {
  const PrintLogEntry({
    required this.id,
    required this.branchId,
    required this.documentType,
    required this.documentId,
    required this.printNumber,
    required this.isReprint,
    required this.printedById,
    this.printedByName,
    this.approvedById,
    this.approvedByName,
    required this.paperWidthMm,
    this.reason,
    required this.printedAt,
  });

  final String id;
  final String branchId;
  final String documentType;
  final String documentId;
  final int printNumber;
  final bool isReprint;
  final String printedById;
  final String? printedByName;
  final String? approvedById;
  final String? approvedByName;
  final int paperWidthMm;
  final String? reason;
  final String printedAt;

  factory PrintLogEntry.fromJson(Map<String, dynamic> json) => PrintLogEntry(
    id: json['id'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    documentType: (json['documentType'] as String? ?? 'INVOICE').trim().toUpperCase(),
    documentId: json['documentId'] as String? ?? '',
    printNumber: (json['printNumber'] as num?)?.toInt() ?? 1,
    isReprint: json['isReprint'] == true,
    printedById: json['printedById'] as String? ?? '',
    printedByName: (json['printedByName'] as String?)?.trim(),
    approvedById: json['approvedById'] as String?,
    approvedByName: (json['approvedByName'] as String?)?.trim(),
    paperWidthMm: (json['paperWidthMm'] as num?)?.toInt() ?? 80,
    reason: (json['reason'] as String?)?.trim(),
    printedAt: json['printedAt'] as String? ?? '',
  );
}

@immutable
class SalesReturnItem {
  const SalesReturnItem({
    required this.id,
    required this.invoiceItemId,
    this.productId,
    this.sku,
    required this.descriptionSnapshot,
    required this.unitId,
    required this.unitCode,
    this.baseUnitCode,
    required this.soldQuantity,
    required this.quantity,
    required this.conversionFactor,
    required this.baseQuantity,
    this.currentBranchStockOnHand,
    required this.unitPrice,
    required this.discountRefundAmount,
    required this.taxRefundAmount,
    required this.lineTotal,
  });

  final String id;
  final String invoiceItemId;
  final String? productId;
  final String? sku;
  final String descriptionSnapshot;
  final String unitId;
  final String unitCode;
  final String? baseUnitCode;
  final String soldQuantity;
  final String quantity;
  final String conversionFactor;
  final String baseQuantity;
  final String? currentBranchStockOnHand;
  final String unitPrice;
  final String discountRefundAmount;
  final String taxRefundAmount;
  final String lineTotal;

  factory SalesReturnItem.fromJson(Map<String, dynamic> json) => SalesReturnItem(
    id: json['id'] as String? ?? '',
    invoiceItemId: json['invoiceItemId'] as String? ?? '',
    productId: json['productId'] as String?,
    sku: (json['sku'] as String?)?.trim(),
    descriptionSnapshot: json['descriptionSnapshot'] as String? ?? '',
    unitId: json['unitId'] as String? ?? '',
    unitCode: json['unitCode'] as String? ?? 'PCS',
    baseUnitCode: (json['baseUnitCode'] as String?)?.trim(),
    soldQuantity: json['soldQuantity']?.toString() ?? '0',
    quantity: json['quantity']?.toString() ?? '0',
    conversionFactor: json['conversionFactor']?.toString() ?? '1',
    baseQuantity: json['baseQuantity']?.toString() ?? '0',
    currentBranchStockOnHand: json['currentBranchStockOnHand']?.toString(),
    unitPrice: json['unitPrice']?.toString() ?? '0',
    discountRefundAmount: json['discountRefundAmount']?.toString() ?? '0',
    taxRefundAmount: json['taxRefundAmount']?.toString() ?? '0',
    lineTotal: json['lineTotal']?.toString() ?? '0',
  );
}

@immutable
class SalesReturnRecord {
  const SalesReturnRecord({
    required this.id,
    required this.tenantId,
    required this.branchId,
    required this.branchCode,
    required this.branchName,
    required this.invoiceId,
    this.invoiceNumber,
    required this.customerId,
    required this.customerCode,
    required this.customerName,
    required this.returnNumber,
    required this.reason,
    required this.totalRefundAmount,
    required this.arCreditApplied,
    required this.netSettlementAmount,
    required this.loyaltyRefundDeduction,
    required this.settlementType,
    this.refundPaymentMethod,
    this.cashierSessionId,
    this.cashierSessionNumber,
    required this.createdById,
    this.createdByName,
    required this.createdAt,
    required this.items,
  });

  final String id;
  final String tenantId;
  final String branchId;
  final String branchCode;
  final String branchName;
  final String invoiceId;
  final String? invoiceNumber;
  final String customerId;
  final String customerCode;
  final String customerName;
  final String returnNumber;
  final String reason;
  final String totalRefundAmount;
  final String arCreditApplied;
  final String netSettlementAmount;
  final String loyaltyRefundDeduction;
  final ReturnSettlementType settlementType;
  final String? refundPaymentMethod;
  final String? cashierSessionId;
  final String? cashierSessionNumber;
  final String createdById;
  final String? createdByName;
  final String createdAt;
  final List<SalesReturnItem> items;

  factory SalesReturnRecord.fromJson(Map<String, dynamic> json) => SalesReturnRecord(
    id: json['id'] as String? ?? '',
    tenantId: json['tenantId'] as String? ?? '',
    branchId: json['branchId'] as String? ?? '',
    branchCode: json['branchCode'] as String? ?? '',
    branchName: json['branchName'] as String? ?? '',
    invoiceId: json['invoiceId'] as String? ?? '',
    invoiceNumber: (json['invoiceNumber'] as String?)?.trim(),
    customerId: json['customerId'] as String? ?? '',
    customerCode: json['customerCode'] as String? ?? '',
    customerName: json['customerName'] as String? ?? '',
    returnNumber: json['returnNumber'] as String? ?? '',
    reason: json['reason'] as String? ?? '',
    totalRefundAmount: json['totalRefundAmount']?.toString() ?? '0',
    arCreditApplied: json['arCreditApplied']?.toString() ?? '0',
    netSettlementAmount: json['netSettlementAmount']?.toString() ?? '0',
    loyaltyRefundDeduction: json['loyaltyRefundDeduction']?.toString() ?? '0',
    settlementType: ReturnSettlementType.fromApi(json['settlementType'] as String?),
    refundPaymentMethod: (json['refundPaymentMethod'] as String?)?.trim(),
    cashierSessionId: json['cashierSessionId'] as String?,
    cashierSessionNumber: (json['cashierSessionNumber'] as String?)?.trim(),
    createdById: json['createdById'] as String? ?? '',
    createdByName: (json['createdByName'] as String?)?.trim(),
    createdAt: json['createdAt'] as String? ?? '',
    items: ((json['items'] as List<dynamic>?) ?? const <dynamic>[])
        .whereType<Map<String, dynamic>>()
        .map(SalesReturnItem.fromJson)
        .toList(growable: false),
  );
}

@immutable
class SalesReturnLineInput {
  const SalesReturnLineInput({required this.invoiceItemId, required this.quantity});

  final String invoiceItemId;
  final String quantity;

  Map<String, String> toApiJson() {
    final normalized = normalizeMyanmarDigits(quantity).trim();
    final dec = Decimal.parse(normalized);
    final fixed = dec.toStringAsFixed(4);
    final trimmed = fixed.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '');
    return <String, String>{
      'invoiceItemId': invoiceItemId,
      'quantity': trimmed.isEmpty ? '0' : trimmed,
    };
  }
}

/// Computes the exact SHA-256 hex digest matching NestJS
/// `computeSalesReturnItemsHash` (`apps/api/src/modules/invoices/domain/sales-return-calculator.ts`):
/// sorts items ascending by `invoiceItemId`, formats each `quantity` via exact `Decimal` to 4dp,
/// serializes with compact JSON, and hashes UTF-8 bytes with SHA-256.
String computeSalesReturnItemsHash(List<SalesReturnLineInput> items) {
  final canonical =
      items
          .map((item) {
            final normalized = normalizeMyanmarDigits(item.quantity).trim();
            final dec = Decimal.parse(normalized);
            return <String, String>{
              'invoiceItemId': item.invoiceItemId,
              'quantity': dec.toStringAsFixed(4),
            };
          })
          .toList(growable: false)
        ..sort((a, b) => a['invoiceItemId']!.compareTo(b['invoiceItemId']!));
  return sha256.convert(utf8.encode(jsonEncode(canonical))).toString();
}

@immutable
class SalesReturnPreviewTotals {
  const SalesReturnPreviewTotals({
    required this.totalRefundAmount,
    required this.arCreditApplied,
    required this.netSettlementAmount,
  });

  final Decimal totalRefundAmount;
  final Decimal arCreditApplied;
  final Decimal netSettlementAmount;
}

/// Pure `Decimal` local preview calculator for `CreateSalesReturnSheet`.
/// The NestJS backend remains authoritative for final proration, tax, AR credit, and loyalty clawback.
abstract final class SalesReturnPreviewCalculator {
  static Decimal _roundMoney(Decimal value, int scale) {
    if (scale <= 0) return value.round();
    return value.round(scale: scale);
  }

  static SalesReturnPreviewTotals estimate({
    required InvoiceDetail invoice,
    required Map<String, String> quantitiesByItemId,
    required int currencyScale,
  }) {
    final scale = currencyScale.clamp(0, 2);
    var totalRefund = Decimal.zero;

    for (final item in invoice.items) {
      final rawQty = quantitiesByItemId[item.id];
      if (rawQty == null || rawQty.trim().isEmpty) continue;
      final normalized = normalizeMyanmarDigits(rawQty).trim();
      final reqQty = Decimal.tryParse(normalized);
      final soldQty = MoneyFormatter.parseOrZero(item.quantity);
      if (reqQty == null || reqQty <= Decimal.zero || soldQty <= Decimal.zero) continue;

      final clampedQty = reqQty > soldQty ? soldQty : reqQty;
      if (clampedQty == soldQty) {
        totalRefund += _roundMoney(MoneyFormatter.parseOrZero(item.lineTotal), scale);
        continue;
      }

      final ratio = (clampedQty / soldQty).toDecimal(scaleOnInfinitePrecision: 10);
      final unitPrice = MoneyFormatter.parseOrZero(item.actualUnitPrice);
      final discountRefund = _roundMoney(
        MoneyFormatter.parseOrZero(item.discountAmount) * ratio,
        scale,
      );
      final taxRefund = _roundMoney(MoneyFormatter.parseOrZero(item.taxAmount) * ratio, scale);
      final grossLine = _roundMoney(clampedQty * unitPrice, scale);
      final lineRefund = _roundMoney(grossLine - discountRefund + taxRefund, scale);
      final maxLine = _roundMoney(MoneyFormatter.parseOrZero(item.lineTotal), scale);
      totalRefund += lineRefund > maxLine ? maxLine : lineRefund;
    }

    final maxRemaining = MoneyFormatter.subtract(invoice.grandTotal, invoice.returnedTotal);
    if (maxRemaining > Decimal.zero && totalRefund > maxRemaining) {
      totalRefund = _roundMoney(maxRemaining, scale);
    }

    final outstanding = MoneyFormatter.parseOrZero(invoice.outstandingAmount);
    final arCredit = totalRefund >= outstanding ? outstanding : totalRefund;
    final netSettlement = totalRefund - arCredit;

    return SalesReturnPreviewTotals(
      totalRefundAmount: _roundMoney(totalRefund, scale),
      arCreditApplied: _roundMoney(arCredit, scale),
      netSettlementAmount: _roundMoney(
        netSettlement < Decimal.zero ? Decimal.zero : netSettlement,
        scale,
      ),
    );
  }
}
