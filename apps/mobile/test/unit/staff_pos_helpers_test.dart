import 'package:decimal/decimal.dart';
import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/widgets/app_receipt_sections.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';
import 'package:retail_erp_mobile/features/staff/presentation/staff_providers.dart';

void main() {
  group('calculatePosCashTender', () {
    test('returns invalid for empty, negative, or non-numeric inputs', () {
      expect(calculatePosCashTender(grandTotal: '15000.0000', tenderedInput: '').isValid, isFalse);
      expect(
        calculatePosCashTender(grandTotal: '15000.0000', tenderedInput: 'abc').isValid,
        isFalse,
      );
      expect(
        calculatePosCashTender(grandTotal: '15000.0000', tenderedInput: '-100').isValid,
        isFalse,
      );
    });

    test(
      'computes exact zero change when tendered equals grand total (with or without commas)',
      () {
        final result = calculatePosCashTender(grandTotal: '15000.0000', tenderedInput: '15000');
        expect(result.isValid, isTrue);
        expect(result.tendered, Decimal.parse('15000'));
        expect(result.changeDue, Decimal.zero);
        expect(result.balanceDue, Decimal.zero);

        final groupedResult = calculatePosCashTender(
          grandTotal: '15000.0000',
          tenderedInput: '15,000',
        );
        expect(groupedResult.isValid, isTrue);
        expect(groupedResult.changeDue, Decimal.zero);
      },
    );

    test('computes exact Decimal change due without IEEE-754 floating-point drift', () {
      final result = calculatePosCashTender(grandTotal: '37500.30', tenderedInput: '50000.10');
      expect(result.isValid, isTrue);
      expect(result.changeDue, Decimal.parse('12499.80'));
      expect(result.balanceDue, Decimal.zero);
    });

    test('computes remaining balance shortfall when tendered is below grand total', () {
      final result = calculatePosCashTender(grandTotal: '37500.50', tenderedInput: '20000');
      expect(result.isValid, isTrue);
      expect(result.changeDue, Decimal.zero);
      expect(result.balanceDue, Decimal.parse('17500.50'));
    });
  });

  group('filterStaffProducts with categories', () {
    const cableCategory = StaffCategory(
      id: 'cat-1',
      tenantId: 't-1',
      name: 'Cables',
      nameSecondary: 'ဝါယာကြိုးများ',
      isActive: true,
    );
    const lightingCategory = StaffCategory(
      id: 'cat-2',
      tenantId: 't-1',
      name: 'Lighting',
      isActive: true,
    );

    const products = <StaffProduct>[
      StaffProduct(
        id: 'p-1',
        sku: 'CBL-25',
        name: '2.5mm Copper Cable',
        nameSecondary: 'ကြေးကြိုး ၂.၅ မီလီ',
        categoryId: 'cat-1',
        categoryName: 'Cables',
        baseUnitId: 'u-roll',
        baseUnitCode: 'ROLL',
        baseUnitAllowsDecimal: false,
        defaultSellingPrice: '85000.0000',
        averageCost: '72000.0000',
        taxRate: '0.00',
        isActive: true,
      ),
      StaffProduct(
        id: 'p-2',
        sku: 'LED-9W',
        name: 'LED Bulb 9W',
        categoryId: 'cat-2',
        categoryName: 'Lighting',
        baseUnitId: 'u-pcs',
        baseUnitCode: 'PCS',
        baseUnitAllowsDecimal: false,
        defaultSellingPrice: '5000.0000',
        averageCost: '3200.0000',
        taxRate: '0.00',
        isActive: true,
      ),
      StaffProduct(
        id: 'p-3',
        sku: 'CBL-15',
        name: '1.5mm Wire',
        categoryName: '၀ါယာကြိုးများ',
        baseUnitId: 'u-roll',
        baseUnitCode: 'ROLL',
        baseUnitAllowsDecimal: false,
        defaultSellingPrice: '45000.0000',
        averageCost: '38000.0000',
        taxRate: '0.00',
        isActive: true,
      ),
    ];

    test('filters by categoryId and Myanmar-normalized categoryName fallback', () {
      final cables = filterStaffProducts(products, '', category: cableCategory);
      expect(cables.map((p) => p.id), <String>['p-1', 'p-3']);

      final lighting = filterStaffProducts(products, '', category: lightingCategory);
      expect(lighting.map((p) => p.id), <String>['p-2']);

      final combined = filterStaffProducts(products, '2.5mm', category: cableCategory);
      expect(combined.map((p) => p.id), <String>['p-1']);
    });
  });

  group('dedupDistinctText', () {
    test('drops identical trimmed/case-insensitive duplicates and keeps distinct values', () {
      expect(dedupDistinctText(' ဓူဝံကြယ် ', <String?>['Duwun Star', 'ဓူဝံကြယ်']), isNull);
      expect(dedupDistinctText('duwun star', <String?>['Duwun Star']), isNull);
      expect(dedupDistinctText('', <String?>['Duwun Star']), isNull);
      expect(
        dedupDistinctText('Quality Electrical Supply', <String?>['Duwun Star', 'ဓူဝံကြယ်']),
        'Quality Electrical Supply',
      );
    });
  });
}
