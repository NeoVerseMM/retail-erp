import '../../features/portal/domain/portal_models.dart';
import '../l10n/app_l10n.dart';
import '../money/money_formatter.dart';
import 'date_formatter.dart';

/// Builds a clean, Viber/Messenger-ready plain-text summary of a finalized
/// customer invoice so customers can share or archive copies even when Android
/// `FLAG_SECURE` prevents screen capture.
String formatInvoiceSummaryForShare({
  required PortalInvoiceDetail detail,
  required AppL10n l10n,
  required String currency,
  required int scale,
  String? shopName,
}) {
  final lines = <String>[
    if (shopName != null && shopName.trim().isNotEmpty) shopName.trim(),
    '${l10n.invoiceDetailTitle}: ${detail.displayNumber}',
    '${l10n.issuedLabel}: ${DateFormatter.formatDate(detail.issuedAt)}',
    if (detail.dueAt != null) '${l10n.dueDateLabel}: ${DateFormatter.formatDate(detail.dueAt!)}',
    '---',
  ];

  if (detail.items.isNotEmpty) {
    for (final item in detail.items) {
      final qty = MoneyFormatter.formatDecimalCompact(item.quantity, maxDecimals: 4);
      final total = MoneyFormatter.formatMoney(item.lineTotal, scale: scale, currency: currency);
      lines.add('${item.descriptionSnapshot} ($qty) — $total');
    }
    lines.add('---');
  }

  lines.add(
    '${l10n.grandTotalLabel}: ${MoneyFormatter.formatMoney(detail.grandTotal, scale: scale, currency: currency)}',
  );
  lines.add(
    '${l10n.paidTotalLabel}: ${MoneyFormatter.formatMoney(detail.paidTotal, scale: scale, currency: currency)}',
  );
  lines.add(
    '${l10n.outstandingDueLabel}: ${MoneyFormatter.formatMoney(detail.outstandingAmount, scale: scale, currency: currency)}',
  );
  return lines.join('\n');
}

/// Builds a clean, Viber/Messenger-ready plain-text summary of an official
/// customer payment receipt.
String formatReceiptSummaryForShare({
  required PortalReceiptDetail detail,
  required AppL10n l10n,
  required String currency,
  required int scale,
  String? fallbackShopName,
}) {
  final shop = (detail.tenantName?.trim().isNotEmpty ?? false)
      ? detail.tenantName!.trim()
      : fallbackShopName?.trim();
  final lines = <String>[
    if (shop != null && shop.isNotEmpty) shop,
    '${l10n.officialReceiptTitle}: ${detail.receiptNumber}',
    '${l10n.paymentNumberLabel}: ${detail.paymentNumber}',
    '${l10n.issuedLabel}: ${DateFormatter.formatDate(detail.issuedAt)}',
    '${l10n.paymentMethodLabel}: ${detail.resolvePaymentMethodDisplay(l10n.paymentOptionLabel)}',
    if (detail.referenceNo != null && detail.referenceNo!.trim().isNotEmpty)
      '${l10n.referenceNoLabel}: ${detail.referenceNo!.trim()}',
    '---',
    '${l10n.amountReceivedLabel}: ${MoneyFormatter.formatMoney(detail.amount, scale: scale, currency: currency)}',
  ];

  if (detail.allocations.isNotEmpty) {
    lines.add('${l10n.allocatedInvoicesTitle}:');
    for (final alloc in detail.allocations) {
      final amt = MoneyFormatter.formatMoney(
        alloc.allocatedAmount,
        scale: scale,
        currency: currency,
      );
      lines.add('• ${alloc.displayInvoiceNumber}: $amt');
    }
  }
  return lines.join('\n');
}
