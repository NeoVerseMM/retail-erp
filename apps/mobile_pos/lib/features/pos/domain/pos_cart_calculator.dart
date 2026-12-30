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
    final baseQuantities = <Decimal>[];
    var subtotal = Decimal.zero;
    var catalogSubtotal = Decimal.zero;

    for (final line in lines) {
      final qty = _parseOrZero(line.quantity);
      final price = _parseOrZero(line.unitPrice);
      final catalogPrice = _parseOrZero(line.unit.defaultUnitPrice);
      final factor = _parseOrZero(line.unit.factorToBase);

      final lineTotal = _roundMoney(qty * price, currencyScale);
      final catalogTotal = _roundMoney(qty * catalogPrice, currencyScale);
      final baseQty = (qty * (factor > Decimal.zero ? factor : Decimal.one)).round(scale: 4);

      lineTotals.add(lineTotal);
      baseQuantities.add(baseQty);
      subtotal += lineTotal;
      catalogSubtotal += catalogTotal;
    }

    var discountAmount = Decimal.zero;
    final rawDiscount = _parseOrZero(discountValueRaw);
    if (rawDiscount > Decimal.zero && subtotal > Decimal.zero) {
      if (discountType == PosDiscountType.fixed) {
        discountAmount = rawDiscount > subtotal
            ? subtotal
            : _roundMoney(rawDiscount, currencyScale);
      } else if (discountType == PosDiscountType.percentage) {
        final pct = rawDiscount > Decimal.fromInt(100) ? Decimal.fromInt(100) : rawDiscount;
        final computed = (subtotal * pct / Decimal.fromInt(100)).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        discountAmount = _roundMoney(computed, currencyScale);
      }
    }

    final postDiscount = subtotal - discountAmount;
    var taxAmount = Decimal.zero;
    if (subtotal > Decimal.zero && postDiscount > Decimal.zero) {
      for (var i = 0; i < lines.length; i++) {
        final rate = _parseOrZero(lines[i].product.taxRate);
        if (rate <= Decimal.zero) {
          continue;
        }
        final share = (lineTotals[i] * postDiscount / subtotal).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        final lineTax = (share * rate / Decimal.fromInt(100)).toDecimal(
          scaleOnInfinitePrecision: 6,
        );
        taxAmount += _roundMoney(lineTax, currencyScale);
      }
    }

    final grandTotal = _roundMoney(postDiscount + taxAmount, currencyScale);

    // Effective cumulative discount (line price reductions + invoice discount) vs role cap
    var effectiveDiscountPct = Decimal.zero;
    if (catalogSubtotal > Decimal.zero && postDiscount < catalogSubtotal) {
      final totalReduction = catalogSubtotal - postDiscount;
      effectiveDiscountPct = ((totalReduction * Decimal.fromInt(100)) / catalogSubtotal)
          .toDecimal(scaleOnInfinitePrecision: 4)
          .round(scale: 2);
    }

    final roleCap = _parseOrZero(callerMaxDiscountPercentRaw);
    final exceedsCap = effectiveDiscountPct > roleCap;

    return PosCartTotals(
      subtotal: subtotal,
      discountAmount: discountAmount,
      taxAmount: taxAmount,
      grandTotal: grandTotal,
      effectiveDiscountPercent: effectiveDiscountPct,
      exceedsRoleDiscountCap: exceedsCap,
      lineTotals: lineTotals,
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
