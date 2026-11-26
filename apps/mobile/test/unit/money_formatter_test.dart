import 'package:decimal/decimal.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/money/money_formatter.dart';

void main() {
  group('MoneyFormatter', () {
    test('formats MMK amounts at scale 0 with thousands grouping', () {
      expect(MoneyFormatter.formatMoney('15000.0000', scale: 0), '15,000 MMK');
      expect(MoneyFormatter.formatMoney('-2500.0000', scale: 0), '-2,500 MMK');
      expect(MoneyFormatter.formatMoney('0.0000', scale: 0), '0 MMK');
      expect(MoneyFormatter.formatMoney('500', scale: 0, includeCurrency: false), '500');
    });

    test('formats fractional currency scales cleanly', () {
      expect(MoneyFormatter.formatMoney('1234.5', scale: 2, currency: 'USD'), '1,234.50 USD');
      expect(MoneyFormatter.formatMoney('0.1250', scale: 4, currency: 'USD'), '0.1250 USD');
    });

    test('performs exact decimal arithmetic without IEEE-754 drift', () {
      expect(MoneyFormatter.add('0.1', '0.2'), Decimal.parse('0.3'));
      expect(MoneyFormatter.subtract('10.0000', '2.3500'), Decimal.parse('7.65'));
      expect(MoneyFormatter.multiply('1250.5', '2.5'), Decimal.parse('3126.25'));
      expect(MoneyFormatter.isGreaterThanZero('0.0001'), isTrue);
      expect(MoneyFormatter.isGreaterThanZero('0.0000'), isFalse);
      expect(MoneyFormatter.isNegative('-1'), isTrue);
    });

    test('formats compact decimal quantities and signed loyalty points', () {
      expect(MoneyFormatter.formatDecimalCompact('50.0000'), '50');
      expect(MoneyFormatter.formatDecimalCompact('12.5'), '12.5');
      expect(MoneyFormatter.formatDecimalCompact('1250.0750'), '1,250.08');
      expect(MoneyFormatter.formatDecimalCompact('1250.0750', maxDecimals: 4), '1,250.075');
      expect(MoneyFormatter.formatQuantityDisplay('2.9718'), '2.97');
      expect(MoneyFormatter.formatQuantityDisplay('100.0000'), '100.00');
      expect(MoneyFormatter.formatPoints('120.5000', showPlusSign: true), '+120.5 pts');
      expect(MoneyFormatter.formatPoints('-40.0000', showPlusSign: true), '-40 pts');
    });

    test('exposes ADR-0018 default scale constants and input validators', () {
      expect(MoneyFormatter.defaultMoneyScale, 2);
      expect(MoneyFormatter.defaultQuantityScale, 2);
      expect(MoneyFormatter.wacCostScale, 4);

      expect(MoneyFormatter.isValidMoneyInput('12.34'), isTrue);
      expect(MoneyFormatter.isValidMoneyInput('12.345'), isFalse);

      expect(MoneyFormatter.isValidQuantityInput('12.5'), isTrue);
      expect(MoneyFormatter.isValidQuantityInput('3.25'), isTrue);
      expect(MoneyFormatter.isValidQuantityInput('0.1255'), isTrue);
      expect(MoneyFormatter.isValidQuantityInput('0.12551'), isFalse);
    });
  });
}
