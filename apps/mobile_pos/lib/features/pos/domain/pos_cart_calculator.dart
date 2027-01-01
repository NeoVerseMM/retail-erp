import 'package:decimal/decimal.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import 'pos_models.dart';

/// Exact fixed-point Decimal POS cart calculator (`ADR-0014` / `ADR-0018`).
/// Never uses IEEE-754 `double` for prices, discounts, tax, or base-unit stock quantities.
abstract final class PosCartCalculator {
  static Decimal _parseOrZero(String raw) => MoneyFormatter.parseOrZero(raw);

  static Decimal _roundMoney(Decimal value, int scale) {
    if (scale <= 0) {
      return value.round();
    }
    return value.round(scale: scale);
  }

  static bool isQuantityValidForUnit({required String quantityRaw, required bool allowsDecimal}) {
    final parsed = MoneyFormatter.tryParse(quantityRaw);
    if (parsed == null || parsed <= Decimal.zero) {
      return false;
    }
    if (!allowsDecimal && parsed != parsed.truncate()) {
      return false;
    }
    return true;
  }

  static PosCartTotals calculate({
    required List<PosCartLine> lines,
    PosDiscountType discountType = PosDiscountType.none,
    String discountValueRaw = '',
    String callerMaxDiscountPercentRaw = '0',
    int currencyScale = 0,
  }) {
    final lineTotals = <Decimal>[];
    final lineDiscountAmounts = <Decimal>[];
    final baseQuantities = <Decimal>[];
    var subtotal = Decimal.zero;
    var lineDiscountTotal = Decimal.zero;
    var catalogSubtotal = Decimal.zero;
    var linePriceReductionTotal = Decimal.zero;

    for (final line in lines) {
      final qty = _parseOrZero(line.quantity);
      final price = _parseOrZero(line.unitPrice);
      final catalogPrice = _parseOrZero(line.unit.defaultUnitPrice);
      final factor = _parseOrZero(line.unit.factorToBase);

      final lineGross = _roundMoney(qty * price, currencyScale);
      final catalogTotal = _roundMoney(qty * catalogPrice, currencyScale);
      if (catalogPrice > price) {
        linePriceReductionTotal += _roundMoney((catalogPrice - price) * qty, currencyScale);
      }

      var itemDiscount = Decimal.zero;
      final rawLineDisc = _parseOrZero(line.discountValue);
      if (rawLineDisc > Decimal.zero && lineGross > Decimal.zero) {
        if (line.discountType == PosDiscountType.fixed) {
          itemDiscount = rawLineDisc > lineGross
              ? lineGross
              : _roundMoney(rawLineDisc, currencyScale);
        } else if (line.discountType == PosDiscountType.percentage) {
          final pct = rawLineDisc > Decimal.fromInt(100) ? Decimal.fromInt(100) : rawLineDisc;
          final computed = (lineGross * pct / Decimal.fromInt(100)).toDecimal(
            scaleOnInfinitePrecision: 6,
          );
          itemDiscount = _roundMoney(computed, currencyScale);
        }
      }

      final lineNetAfterItem = lineGross - itemDiscount;
      final baseQty = (qty * (factor > Decimal.zero ? factor : Decimal.one)).round(scale: 4);

      lineTotals.add(lineNetAfterItem);
      lineDiscountAmounts.add(itemDiscount);
      baseQuantities.add(baseQty);
      subtotal += lineGross;
      lineDiscountTotal += itemDiscount;
      catalogSubtotal += catalogTotal;
    }

    final netAfterLineDiscounts = subtotal - lineDiscountTotal;

    // Cascading bill-level discount applies to net subtotal after line-item discounts.
    var invoiceDiscountAmount = Decimal.zero;
    final rawDiscount = _parseOrZero(discountValueRaw);
    if (rawDiscount > Decimal.zero && netAfterLineDiscounts > Decimal.zero) {
      if (discountType == PosDiscountType.fixed) {
        invoiceDiscountAmount = rawDiscount > netAfterLineDiscounts
            ? netAfterLineDiscounts
            : _roundMoney(rawDiscount, currencyScale);
      } else if (discountType == PosDiscountType.percentage) {
        final pct = rawDiscount > Decimal.fromInt(100) ? Decimal.fromInt(100) : rawDiscount;
        final computed = (netAfterLineDiscounts * pct / Decimal.fromInt(100)).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        invoiceDiscountAmount = _roundMoney(computed, currencyScale);
      }
    }

    final discountAmount = lineDiscountTotal + invoiceDiscountAmount;
    final postDiscount = subtotal - discountAmount;
    var taxAmount = Decimal.zero;
    if (netAfterLineDiscounts > Decimal.zero && postDiscount > Decimal.zero) {
      for (var i = 0; i < lines.length; i++) {
        final rate = _parseOrZero(lines[i].product.taxRate);
        if (rate <= Decimal.zero || lineTotals[i] <= Decimal.zero) {
          continue;
        }
        final share = (lineTotals[i] * postDiscount / netAfterLineDiscounts).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        final lineTax = (share * rate / Decimal.fromInt(100)).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        taxAmount += _roundMoney(lineTax, currencyScale);
      }
    }

    final grandTotal = _roundMoney(postDiscount + taxAmount, currencyScale);

    // Effective cumulative discount (price reductions + line discounts + bill discount) vs role cap
    final effectiveDiscountAmount = linePriceReductionTotal + discountAmount;
    var effectiveDiscountPct = Decimal.zero;
    if (effectiveDiscountAmount > Decimal.zero) {
      if (catalogSubtotal <= Decimal.zero) {
        effectiveDiscountPct = Decimal.fromInt(100);
      } else {
        final computedPct = ((effectiveDiscountAmount * Decimal.fromInt(100)) / catalogSubtotal)
            .toDecimal(scaleOnInfinitePrecision: 4)
            .round(scale: 2);
        effectiveDiscountPct = computedPct > Decimal.fromInt(100)
            ? Decimal.fromInt(100)
            : computedPct;
      }
    }

    final roleCap = _parseOrZero(callerMaxDiscountPercentRaw);
    final exceedsCap = effectiveDiscountPct > roleCap;

    return PosCartTotals(
      subtotal: subtotal,
      lineDiscountTotal: lineDiscountTotal,
      invoiceDiscountAmount: invoiceDiscountAmount,
      discountAmount: discountAmount,
      taxAmount: taxAmount,
      grandTotal: grandTotal,
      effectiveDiscountPercent: effectiveDiscountPct,
      exceedsRoleDiscountCap: exceedsCap,
      lineTotals: lineTotals,
      lineDiscountAmounts: lineDiscountAmounts,
      baseQuantities: baseQuantities,
    );
  }

  static Decimal calculateChangeDue({
    required Decimal grandTotal,
    required String amountTenderedRaw,
  }) {
    final tendered = _parseOrZero(amountTenderedRaw);
    if (tendered <= grandTotal) {
      return Decimal.zero;
    }
    return tendered - grandTotal;
  }
}
