import 'package:decimal/decimal.dart';

/// Exact arbitrary-precision decimal helpers for money, quantities, and loyalty points.
/// IEEE-754 `double` must never be used for financial or stock computations.
abstract final class MoneyFormatter {
  static const int defaultMoneyScale = 2;
  static const int defaultQuantityScale = 2;
  static const int wacCostScale = 4;

  static final RegExp _thousandsPattern = RegExp(r'\B(?=(\d{3})+(?!\d))');
  static final RegExp _moneyInputPattern = RegExp(r'^\d+(\.\d{1,2})?$');
  static final RegExp _quantityInputPattern = RegExp(r'^\d+(\.\d{1,4})?$');

  static bool isValidMoneyInput(String raw) => _moneyInputPattern.hasMatch(raw.trim());

  static bool isValidQuantityInput(String raw) => _quantityInputPattern.hasMatch(raw.trim());

  static Decimal? tryParse(String? raw) {
    if (raw == null) return null;
    final trimmed = raw.trim();
    if (trimmed.isEmpty) return null;
    return Decimal.tryParse(trimmed);
  }

  static Decimal parseOrZero(String? raw) => tryParse(raw) ?? Decimal.zero;

  static Decimal add(String a, String b) => parseOrZero(a) + parseOrZero(b);

  static Decimal subtract(String a, String b) => parseOrZero(a) - parseOrZero(b);

  static Decimal multiply(String a, String b) => parseOrZero(a) * parseOrZero(b);

  static bool isGreaterThanZero(String? raw) {
    final value = tryParse(raw);
    return value != null && value > Decimal.zero;
  }

  static bool isNegative(String? raw) {
    final value = tryParse(raw);
    return value != null && value < Decimal.zero;
  }

  /// Formats an arbitrary-precision decimal string according to `currencyScale` (0..4)
  /// without converting through binary floating-point (`double`).
  static String formatMoney(
    String rawAmount, {
    required int scale,
    String currency = 'MMK',
    bool includeCurrency = true,
  }) {
    final parsed = tryParse(rawAmount);
    if (parsed == null) {
      return includeCurrency ? '$rawAmount $currency' : rawAmount;
    }

    final clampedScale = scale.clamp(0, 4);
    final isNeg = parsed < Decimal.zero;
    final fixed = parsed.abs().toStringAsFixed(clampedScale);
    final parts = fixed.split('.');
    final intGrouped = parts[0].replaceAllMapped(_thousandsPattern, (_) => ',');
    final body = clampedScale > 0 && parts.length > 1 ? '$intGrouped.${parts[1]}' : intGrouped;
    final signed = isNeg && body != '0' ? '-$body' : body;
    return includeCurrency ? '$signed $currency' : signed;
  }

  /// Formats decimal quantities cleanly (e.g. `50.0000` -> `50`, `2.9718` -> `2.9718`).
  static String formatDecimalCompact(String raw, {int maxDecimals = defaultQuantityScale}) {
    final parsed = tryParse(raw);
    if (parsed == null) return raw;
    final isNeg = parsed < Decimal.zero;
    final fixed = parsed.abs().toStringAsFixed(maxDecimals.clamp(0, 6));
    final trimmed = fixed.contains('.')
        ? fixed.replaceFirst(RegExp(r'0+$'), '').replaceFirst(RegExp(r'\.$'), '')
        : fixed;
    final parts = trimmed.split('.');
    final groupedInt = parts[0].replaceAllMapped(_thousandsPattern, (_) => ',');
    final combined = parts.length > 1 ? '$groupedInt.${parts[1]}' : groupedInt;
    return isNeg && combined != '0' ? '-$combined' : combined;
  }

  /// Displays quantities at fixed UI decimal places (default 2), preserving exact sign.
  static String formatQuantityDisplay(String raw, {int displayScale = defaultQuantityScale}) {
    final parsed = tryParse(raw);
    if (parsed == null) return raw;
    final clamped = displayScale.clamp(0, 4);
    final isNeg = parsed < Decimal.zero;
    final fixed = parsed.abs().toStringAsFixed(clamped);
    final parts = fixed.split('.');
    final groupedInt = parts[0].replaceAllMapped(_thousandsPattern, (_) => ',');
    final body = clamped > 0 && parts.length > 1 ? '$groupedInt.${parts[1]}' : groupedInt;
    return isNeg && body != '0' ? '-$body' : body;
  }

  static String formatPoints(
    String rawPoints, {
    bool showPlusSign = false,
    String unitLabel = 'pts',
  }) {
    final parsed = tryParse(rawPoints);
    if (parsed == null) return rawPoints;
    final formatted = formatDecimalCompact(rawPoints, maxDecimals: 4);
    if (showPlusSign && parsed > Decimal.zero) {
      return '+$formatted $unitLabel';
    }
    return '$formatted $unitLabel';
  }
}
