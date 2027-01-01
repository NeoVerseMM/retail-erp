import 'package:flutter/foundation.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

enum ManagerApprovalAction {
  saleVoid('SALE_VOID', 'Sale Void'),
  salesReturn('SALES_RETURN', 'Sales Return'),
  paymentReversal('PAYMENT_REVERSAL', 'Payment Reversal'),
  creditLimitOverride('CREDIT_LIMIT_OVERRIDE', 'Credit Limit Override'),
  receiptReprint('RECEIPT_REPRINT', 'Receipt Reprint'),
  cashDrop('CASH_DROP', 'Cash Drop'),
  openingFloatOverride('OPENING_FLOAT_OVERRIDE', 'Opening Float Override'),
  threeWayMatchOverride('THREE_WAY_MATCH_OVERRIDE', '3-Way Match Override');

  const ManagerApprovalAction(this.apiValue, this.label);

  final String apiValue;
  final String label;

  static ManagerApprovalAction fromApi(String raw) => values.firstWhere(
    (item) => item.apiValue == raw.trim().toUpperCase(),
    orElse: () => ManagerApprovalAction.cashDrop,
  );
}

@immutable
class ApproverOption {
  const ApproverOption({
    required this.membershipId,
    required this.userId,
    required this.displayName,
  });

  final String membershipId;
  final String userId;
  final String displayName;

  factory ApproverOption.fromJson(Map<String, dynamic> json) => ApproverOption(
    membershipId: json['membershipId'] as String? ?? '',
    userId: json['userId'] as String? ?? '',
    displayName: (json['displayName'] as String? ?? '').trim(),
  );
}

@immutable
class ManagerApprovalResult {
  const ManagerApprovalResult({
    required this.approvalToken,
    required this.expiresAt,
    required this.approvedById,
    required this.approvedByName,
    required this.action,
    required this.bindingHash,
  });

  final String approvalToken;
  final String expiresAt;
  final String approvedById;
  final String approvedByName;
  final ManagerApprovalAction action;
  final String bindingHash;

  factory ManagerApprovalResult.fromJson(Map<String, dynamic> json) => ManagerApprovalResult(
    approvalToken: json['approvalToken'] as String? ?? '',
    expiresAt: json['expiresAt'] as String? ?? '',
    approvedById: json['approvedById'] as String? ?? '',
    approvedByName: json['approvedByName'] as String? ?? '',
    action: ManagerApprovalAction.fromApi(json['action'] as String? ?? ''),
    bindingHash: json['bindingHash'] as String? ?? '',
  );

  @override
  String toString() =>
      'ManagerApprovalResult(action: ${action.apiValue}, approvedByName: $approvedByName, expiresAt: $expiresAt)';
}

@immutable
class DiscountOverrideLineInput {
  const DiscountOverrideLineInput({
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
class InvoiceDiscountPayload {
  const InvoiceDiscountPayload({
    required this.discountType,
    required this.discountValue,
    this.reason,
  });

  /// Must be `'FIXED'` or `'PERCENTAGE'`.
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
class DiscountOverrideRequest {
  const DiscountOverrideRequest({
    required this.branchId,
    required this.customerId,
    this.saleId,
    this.invoiceDiscount,
    required this.items,
    required this.reason,
    this.approverMembershipId,
    this.approverPin,
    this.approverEmail,
    this.approverPassword,
  });

  final String branchId;
  final String customerId;
  final String? saleId;
  final InvoiceDiscountPayload? invoiceDiscount;
  final List<DiscountOverrideLineInput> items;
  final String reason;
  final String? approverMembershipId;
  final String? approverPin;
  final String? approverEmail;
  final String? approverPassword;

  Map<String, Object?> toJson() {
    final trimmedSaleId = saleId?.trim();
    final trimmedMembershipId = approverMembershipId?.trim();
    final normalizedPin = approverPin == null ? null : normalizeMyanmarDigits(approverPin!).trim();
    final trimmedEmail = approverEmail?.trim();
    final rawPassword = approverPassword;

    return <String, Object?>{
      'branchId': branchId.trim(),
      'customerId': customerId.trim(),
      if (trimmedSaleId != null && trimmedSaleId.isNotEmpty) 'saleId': trimmedSaleId,
      if (invoiceDiscount != null) 'invoiceDiscount': invoiceDiscount!.toJson(),
      'items': items.map((item) => item.toJson()).toList(growable: false),
      'reason': reason.trim(),
      if (trimmedMembershipId != null && trimmedMembershipId.isNotEmpty)
        'approverMembershipId': trimmedMembershipId,
      if (normalizedPin != null && normalizedPin.isNotEmpty) 'approverPin': normalizedPin,
      if (trimmedEmail != null && trimmedEmail.isNotEmpty) 'approverEmail': trimmedEmail,
      if (rawPassword != null && rawPassword.isNotEmpty) 'approverPassword': rawPassword,
    };
  }
}

@immutable
class DiscountOverrideResult {
  const DiscountOverrideResult({
    required this.overrideToken,
    required this.expiresAt,
    required this.approvedById,
    required this.approvedByName,
    required this.effectiveDiscountPercent,
    required this.approvedDiscountTotal,
    required this.cartPayloadHash,
  });

  final String overrideToken;
  final String expiresAt;
  final String approvedById;
  final String approvedByName;
  final String effectiveDiscountPercent;
  final String approvedDiscountTotal;
  final String cartPayloadHash;

  factory DiscountOverrideResult.fromJson(Map<String, dynamic> json) => DiscountOverrideResult(
    overrideToken: json['overrideToken'] as String? ?? '',
    expiresAt: json['expiresAt'] as String? ?? '',
    approvedById: json['approvedById'] as String? ?? '',
    approvedByName: json['approvedByName'] as String? ?? '',
    effectiveDiscountPercent: json['effectiveDiscountPercent']?.toString() ?? '0',
    approvedDiscountTotal: json['approvedDiscountTotal']?.toString() ?? '0',
    cartPayloadHash: json['cartPayloadHash'] as String? ?? '',
  );

  @override
  String toString() =>
      'DiscountOverrideResult(approvedByName: $approvedByName, effectiveDiscountPercent: $effectiveDiscountPercent, expiresAt: $expiresAt)';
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
