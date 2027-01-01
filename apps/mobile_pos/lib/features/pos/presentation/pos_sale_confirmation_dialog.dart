import 'package:decimal/decimal.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../domain/pos_cart_calculator.dart';
import '../domain/pos_models.dart';

/// Outcome returned by [showPosSaleConfirmationDialog].
@immutable
class PosSaleConfirmationResult {
  const PosSaleConfirmationResult({required this.confirmed, required this.printReceipt});

  final bool confirmed;
  final bool printReceipt;
}

/// Shows an opaque, scannable Material 3 Sale Confirmation Dialog summarizing
/// items, customer, payment breakdown, and a 1-tap thermal print switch before
/// finalizing checkout (`ADR-0023` / `ADR-0014`, zero `BackdropFilter`).
Future<PosSaleConfirmationResult?> showPosSaleConfirmationDialog({
  required BuildContext context,
  required List<PosCartLine> cart,
  required PosCartTotals totals,
  required String customerName,
  required String? customerCode,
  required PosPaymentMethod paymentMethod,
  required List<PosPaymentTender> splitTenders,
  required bool isCreditSale,
  required String tenderedRaw,
  required bool isOfflineMode,
  required ThermalPrinterConfig printerConfig,
  required bool initialPrintReceipt,
  required String currency,
  required int currencyScale,
  required bool isMy,
  required bool enableHaptics,
}) {
  return showDialog<PosSaleConfirmationResult>(
    context: context,
    barrierDismissible: true,
    builder: (BuildContext dialogCtx) => _PosSaleConfirmationDialog(
      cart: cart,
      totals: totals,
      customerName: customerName,
      customerCode: customerCode,
      paymentMethod: paymentMethod,
      splitTenders: splitTenders,
      isCreditSale: isCreditSale,
      tenderedRaw: tenderedRaw,
      isOfflineMode: isOfflineMode,
      printerConfig: printerConfig,
      initialPrintReceipt: initialPrintReceipt,
      currency: currency,
      currencyScale: currencyScale,
      isMy: isMy,
      enableHaptics: enableHaptics,
    ),
  );
}

class _PosSaleConfirmationDialog extends StatefulWidget {
  const _PosSaleConfirmationDialog({
    required this.cart,
    required this.totals,
    required this.customerName,
    required this.customerCode,
    required this.paymentMethod,
    required this.splitTenders,
    required this.isCreditSale,
    required this.tenderedRaw,
    required this.isOfflineMode,
    required this.printerConfig,
    required this.initialPrintReceipt,
    required this.currency,
    required this.currencyScale,
    required this.isMy,
    required this.enableHaptics,
  });

  final List<PosCartLine> cart;
  final PosCartTotals totals;
  final String customerName;
  final String? customerCode;
  final PosPaymentMethod paymentMethod;
  final List<PosPaymentTender> splitTenders;
  final bool isCreditSale;
  final String tenderedRaw;
  final bool isOfflineMode;
  final ThermalPrinterConfig printerConfig;
  final bool initialPrintReceipt;
  final String currency;
  final int currencyScale;
  final bool isMy;
  final bool enableHaptics;

  @override
  State<_PosSaleConfirmationDialog> createState() => _PosSaleConfirmationDialogState();
}

class _PosSaleConfirmationDialogState extends State<_PosSaleConfirmationDialog> {
  late bool _printReceipt;

  @override
  void initState() {
    super.initState();
    _printReceipt = widget.printerConfig.isConfigured && widget.initialPrintReceipt;
  }

  String _fmt(Decimal value) => MoneyFormatter.formatMoney(
    value.toString(),
    scale: widget.currencyScale,
    currency: widget.currency,
  );

  String _paymentLabel() {
    if (widget.splitTenders.isNotEmpty) {
      return widget.isMy
          ? 'ခွဲပေးငွေ (${widget.splitTenders.length})'
          : 'Split (${widget.splitTenders.length})';
    }
    if (widget.isCreditSale) {
      return widget.isMy ? 'အကြွေးအရောင်း (Credit)' : 'Credit Sale (AR)';
    }
    return widget.paymentMethod.label;
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isMy = widget.isMy;

    final Decimal effectiveTendered = widget.splitTenders.isNotEmpty
        ? widget.splitTenders.fold<Decimal>(
            Decimal.zero,
            (Decimal sum, PosPaymentTender t) => sum + MoneyFormatter.parseOrZero(t.amount),
          )
        : (MoneyFormatter.tryParse(widget.tenderedRaw) ??
              (widget.isCreditSale ? Decimal.zero : widget.totals.grandTotal));
    final Decimal changeDue = PosCartCalculator.calculateChangeDue(
      grandTotal: widget.totals.grandTotal,
      amountTenderedRaw: effectiveTendered.toString(),
    );
    final Decimal balanceDue = widget.totals.grandTotal > effectiveTendered
        ? widget.totals.grandTotal - effectiveTendered
        : Decimal.zero;

    final bool hasDiscount = widget.totals.discountAmount > Decimal.zero;
    final bool hasTax = widget.totals.taxAmount > Decimal.zero;

    return Dialog(
      key: const ValueKey<String>('pos-sale-confirm-dialog'),
      backgroundColor: colors.surface,
      surfaceTintColor: Colors.transparent,
      insetPadding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.lg),
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.dialog),
        side: highContrast ? BorderSide(color: colors.controlBorder, width: 1.25) : BorderSide.none,
      ),
      child: ConstrainedBox(
        constraints: const BoxConstraints(maxWidth: 460),
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: SingleChildScrollView(
            child: Column(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                // Title + Mode Pill
                Row(
                  children: <Widget>[
                    Container(
                      width: 36,
                      height: 36,
                      decoration: BoxDecoration(
                        color: colors.accentSoft,
                        borderRadius: BorderRadius.circular(AppRadius.sm),
                      ),
                      alignment: Alignment.center,
                      child: Icon(Icons.receipt_long_rounded, size: 19, color: colors.accent),
                    ),
                    const SizedBox(width: AppSpacing.sm + 2),
                    Expanded(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Text(
                            isMy ? 'အရောင်း အတည်ပြုရန်' : 'Confirm Sale',
                            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                          ),
                          Text(
                            '${widget.cart.length} ${isMy ? 'မျိုး' : 'item(s)'} · ${_paymentLabel()}',
                            style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                          ),
                        ],
                      ),
                    ),
                    VelaStatusBadge(
                      label: widget.isOfflineMode
                          ? (isMy ? 'အော့ဖ်လိုင်း' : 'Offline')
                          : (isMy ? 'အွန်လိုင်း' : 'Live'),
                      tone: widget.isOfflineMode ? VelaStatusTone.warning : VelaStatusTone.success,
                      compact: true,
                      isMyanmar: isMy,
                    ),
                  ],
                ),
                const SizedBox(height: AppSpacing.md),

                // Customer Info Strip
                Container(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                  ),
                  child: Row(
                    children: <Widget>[
                      Icon(Icons.person_outline_rounded, size: 16, color: colors.textSecondary),
                      const SizedBox(width: 8),
                      Expanded(
                        child: Text(
                          widget.customerCode != null && widget.customerCode!.isNotEmpty
                              ? '${widget.customerName} (${widget.customerCode})'
                              : widget.customerName,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                          style: AppTypography.bodyStrong(
                            colors.textPrimary,
                            myanmar: true,
                          ).copyWith(fontSize: 13),
                        ),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.sm + 2),

                // Compact Item List
                ConstrainedBox(
                  constraints: const BoxConstraints(maxHeight: 168),
                  child: Container(
                    decoration: BoxDecoration(
                      color: colors.canvas,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      border: Border.all(color: colors.border),
                    ),
                    child: ListView.separated(
                      shrinkWrap: true,
                      padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                      itemCount: widget.cart.length,
                      separatorBuilder: (_, _) => Divider(height: 10, color: colors.border),
                      itemBuilder: (BuildContext ctx, int idx) {
                        final line = widget.cart[idx];
                        final lineTotal = widget.totals.lineTotals[idx];
                        final lineDisc = idx < widget.totals.lineDiscountAmounts.length
                            ? widget.totals.lineDiscountAmounts[idx]
                            : Decimal.zero;
                        return Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: <Widget>[
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: <Widget>[
                                  Text(
                                    line.product.name,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    style: AppTypography.bodyStrong(
                                      colors.textPrimary,
                                      myanmar: true,
                                    ).copyWith(fontSize: 12.5),
                                  ),
                                  Text(
                                    '${line.quantity} ${line.unit.unitCode} × ${MoneyFormatter.formatMoney(line.unitPrice, scale: widget.currencyScale, currency: widget.currency)}',
                                    style: AppTypography.caption(colors.textMuted).copyWith(
                                      fontSize: 11,
                                      fontFeatures: AppTypography.tabularFeatures,
                                    ),
                                  ),
                                  if (lineDisc > Decimal.zero)
                                    Text(
                                      line.discountType == PosDiscountType.percentage
                                          ? '${isMy ? 'လျှော့ဈေး' : 'Item disc'} (${line.discountValue.trim()}%): -${_fmt(lineDisc)}'
                                          : '${isMy ? 'လျှော့ဈေး' : 'Item disc'}: -${_fmt(lineDisc)}',
                                      style: AppTypography.caption(colors.warning).copyWith(
                                        fontSize: 11,
                                        fontWeight: FontWeight.w600,
                                        fontFeatures: AppTypography.tabularFeatures,
                                      ),
                                    ),
                                ],
                              ),
                            ),
                            const SizedBox(width: AppSpacing.sm),
                            Text(
                              _fmt(lineTotal),
                              style: AppTypography.bodyStrong(colors.textPrimary).copyWith(
                                fontSize: 12.5,
                                fontFeatures: AppTypography.tabularFeatures,
                              ),
                            ),
                          ],
                        );
                      },
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.sm + 2),

                // Financial Totals Breakdown
                Container(
                  padding: const EdgeInsets.all(12),
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                  ),
                  child: Column(
                    children: <Widget>[
                      _SummaryRow(
                        label: isMy ? 'စုစုပေါင်း' : 'Subtotal',
                        value: _fmt(widget.totals.subtotal),
                        isMy: isMy,
                      ),
                      if (widget.totals.lineDiscountTotal > Decimal.zero &&
                          widget.totals.invoiceDiscountAmount > Decimal.zero) ...<Widget>[
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: isMy ? 'ပစ္စည်းလျှော့ဈေးများ' : 'Item Discounts',
                          value: '-${_fmt(widget.totals.lineDiscountTotal)}',
                          valueColor: colors.warning,
                          isMy: isMy,
                        ),
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: isMy ? 'ဘောက်ချာလျှော့ဈေး' : 'Bill Discount',
                          value: '-${_fmt(widget.totals.invoiceDiscountAmount)}',
                          valueColor: colors.warning,
                          isMy: isMy,
                        ),
                      ] else if (hasDiscount) ...<Widget>[
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: widget.totals.lineDiscountTotal > Decimal.zero
                              ? (isMy ? 'ပစ္စည်းလျှော့ဈေးများ' : 'Item Discounts')
                              : (isMy ? 'လျှော့ဈေး' : 'Discount'),
                          value: '-${_fmt(widget.totals.discountAmount)}',
                          valueColor: colors.warning,
                          isMy: isMy,
                        ),
                      ],
                      if (hasTax) ...<Widget>[
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: isMy ? 'အခွန်' : 'Tax',
                          value: _fmt(widget.totals.taxAmount),
                          isMy: isMy,
                        ),
                      ],
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: 6),
                        child: Divider(height: 1, color: colors.border),
                      ),
                      _SummaryRow(
                        label: isMy ? 'ကျသင့်ငွေ စုစုပေါင်း' : 'Grand Total',
                        value: _fmt(widget.totals.grandTotal),
                        isBold: true,
                        valueColor: colors.accent,
                        isMy: isMy,
                      ),
                      const SizedBox(height: 4),
                      _SummaryRow(
                        label: isMy ? 'ပေးချေငွေ' : 'Tendered',
                        value: _fmt(effectiveTendered),
                        isMy: isMy,
                      ),
                      if (changeDue > Decimal.zero) ...<Widget>[
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: isMy ? 'ပြန်အမ်းငွေ' : 'Change Due',
                          value: _fmt(changeDue),
                          valueColor: colors.success,
                          isBold: true,
                          isMy: isMy,
                        ),
                      ] else if (widget.isCreditSale && balanceDue > Decimal.zero) ...<Widget>[
                        const SizedBox(height: 4),
                        _SummaryRow(
                          label: isMy ? 'ကျန်ရှိအကြွေး (AR)' : 'Remaining Credit (AR)',
                          value: _fmt(balanceDue),
                          valueColor: colors.warning,
                          isBold: true,
                          isMy: isMy,
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.sm + 2),

                // Print Receipt Question Toggle
                InkWell(
                  key: const ValueKey<String>('sale-confirm-print-row'),
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                  onTap: widget.printerConfig.isConfigured
                      ? () => setState(() => _printReceipt = !_printReceipt)
                      : null,
                  child: Container(
                    padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 8),
                    decoration: BoxDecoration(
                      color: _printReceipt ? colors.accentSoft : colors.canvas,
                      borderRadius: BorderRadius.circular(AppRadius.sm),
                      border: Border.all(
                        color: _printReceipt ? colors.accentSoftBorder : colors.border,
                      ),
                    ),
                    child: Row(
                      children: <Widget>[
                        Icon(
                          Icons.print_rounded,
                          size: 19,
                          color: _printReceipt ? colors.accent : colors.textSecondary,
                        ),
                        const SizedBox(width: 10),
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              Text(
                                isMy ? 'ဘောင်ချာ ပရင့်ထုတ်မည်လား?' : 'Print receipt after sale?',
                                style: AppTypography.bodyStrong(
                                  colors.textPrimary,
                                  myanmar: isMy,
                                ).copyWith(fontSize: 13),
                              ),
                              Text(
                                widget.printerConfig.isConfigured
                                    ? widget.printerConfig.displayLabel
                                    : (isMy
                                          ? 'ပရင်တာ မချိတ်ရသေးပါ (Settings > Printer တွင် သတ်မှတ်နိုင်သည်)'
                                          : 'Printer not configured (set up in Settings > Printer)'),
                                maxLines: 2,
                                overflow: TextOverflow.ellipsis,
                                style: AppTypography.caption(
                                  colors.textMuted,
                                  myanmar: isMy,
                                ).copyWith(fontSize: 11),
                              ),
                            ],
                          ),
                        ),
                        const SizedBox(width: 6),
                        VelaSwitch(
                          key: const ValueKey<String>('sale-confirm-print-switch'),
                          value: _printReceipt,
                          semanticLabel: isMy ? 'ဘောင်ချာ ပရင့်ထုတ်မည်' : 'Print receipt',
                          enableHaptics: widget.enableHaptics,
                          onChanged: widget.printerConfig.isConfigured
                              ? (bool v) => setState(() => _printReceipt = v)
                              : null,
                        ),
                      ],
                    ),
                  ),
                ),
                const SizedBox(height: AppSpacing.md),

                // Easy 2-button Actions
                Row(
                  children: <Widget>[
                    Expanded(
                      child: VelaButton(
                        key: const ValueKey<String>('sale-confirm-cancel-button'),
                        label: isMy ? 'မလုပ်တော့ပါ' : 'Cancel',
                        variant: VelaButtonVariant.secondary,
                        size: VelaButtonSize.standard,
                        fullWidth: true,
                        isMyanmar: isMy,
                        onPressed: () => Navigator.of(context).pop(),
                      ),
                    ),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      flex: 2,
                      child: VelaButton(
                        key: const ValueKey<String>('sale-confirm-submit-button'),
                        label: _printReceipt
                            ? (isMy ? 'အတည်ပြုပြီး ပရင့်မည်' : 'Confirm & Print')
                            : (isMy ? 'အရောင်း အတည်ပြုမည်' : 'Confirm Sale'),
                        icon: _printReceipt ? Icons.print_rounded : Icons.check_circle_rounded,
                        variant: VelaButtonVariant.primary,
                        size: VelaButtonSize.standard,
                        fullWidth: true,
                        isMyanmar: isMy,
                        onPressed: () => Navigator.of(context).pop(
                          PosSaleConfirmationResult(confirmed: true, printReceipt: _printReceipt),
                        ),
                      ),
                    ),
                  ],
                ),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _SummaryRow extends StatelessWidget {
  const _SummaryRow({
    required this.label,
    required this.value,
    required this.isMy,
    this.isBold = false,
    this.valueColor,
  });

  final String label;
  final String value;
  final bool isMy;
  final bool isBold;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Row(
      children: <Widget>[
        Expanded(
          child: Text(
            label,
            style: isBold
                ? AppTypography.bodyStrong(
                    colors.textPrimary,
                    myanmar: isMy,
                  ).copyWith(fontSize: 13.5)
                : AppTypography.caption(
                    colors.textSecondary,
                    myanmar: isMy,
                  ).copyWith(fontSize: 12.5),
          ),
        ),
        Text(
          value,
          style: isBold
              ? AppTypography.financialAmount(valueColor ?? colors.textPrimary)
                    .copyWith(fontSize: 14.5)
              : AppTypography.bodyStrong(valueColor ?? colors.textPrimary)
                    .copyWith(fontSize: 12.5, fontFeatures: AppTypography.tabularFeatures),
        ),
      ],
    );
  }
}
