import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/format/myanmar_search.dart';
import 'package:retail_erp_mobile/features/staff/domain/staff_models.dart';
import 'package:retail_erp_mobile/features/staff/presentation/staff_providers.dart';

void main() {
  group('buildMyanmarSearchMatch & Myanmar Unicode variants', () {
    test('treats Burmese digit zero (၀ U+1040) and letter wa (ဝ U+101D) as equivalent', () {
      const targetWithZero = 'ဓူ\u1040\u1036ကြယ်'; // ဓူ၀ံကြယ်
      const queryWithWa = 'ဓူ\u101d\u1036'; // ဓူဝံ

      expect(buildMyanmarSearchMatch(queryWithWa, const [targetWithZero]), isTrue);
      expect(buildMyanmarSearchMatch('ဓူ\u1040\u1036', const ['ဓူ\u101d\u1036ကြယ်']), isTrue);
      expect(buildMyanmarSearchMatch('ဝါယာ ၁\u1040', const ['ဝါယာ ၁\u101d ခွေ']), isTrue);
    });

    test('treats aukmyit+asat (င့်) and asat+aukmyit (င့်) diacritic order as equivalent', () {
      const targetDotThenAsat = 'လျှပ်စစ်နှ\u1004\u1037\u103a အီလက်ထရောနစ်';
      const queryAsatThenDot = 'နှ\u1004\u103a\u1037';

      expect(buildMyanmarSearchMatch(queryAsatThenDot, const [targetDotThenAsat]), isTrue);
      expect(
        buildMyanmarSearchMatch('နှ\u1004\u1037\u103a', const ['လျှပ်စစ်နှ\u1004\u103a\u1037']),
        isTrue,
      );
    });

    test('handles combined ၀/ဝ and င့်/င့် plus ASCII case-insensitive catalog matching', () {
      const cable = StaffProduct(
        id: 'p-1',
        sku: 'DW-CBL-25',
        barcode: '8850001234',
        name: 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)',
        nameSecondary: '2.5mm Pure Copper Cable (90m Roll)',
        baseUnitId: 'u-mtr',
        baseUnitCode: 'MTR',
        baseUnitAllowsDecimal: true,
        defaultSellingPrice: '1200.0000',
        averageCost: '950.0000',
        taxRate: '0.00',
        isActive: true,
      );
      const shopBrand = StaffProduct(
        id: 'p-2',
        sku: 'DW-LED-12W',
        name: 'LED မီးသီး 12W',
        nameSecondary: 'ဓူ\u1040\u1036ကြယ် နှ\u1004\u1037\u103a LED',
        baseUnitId: 'u-pcs',
        baseUnitCode: 'PCS',
        baseUnitAllowsDecimal: false,
        defaultSellingPrice: '4800.0000',
        averageCost: '3200.0000',
        taxRate: '0.00',
        isActive: true,
      );

      expect(filterStaffProducts(const [cable, shopBrand], '   '), hasLength(2));
      expect(
        filterStaffProducts(const [cable, shopBrand], 'ဓူ\u101d\u1036ကြယ် နှ\u1004\u103a\u1037'),
        [shopBrand],
      );
      expect(filterStaffProducts(const [cable, shopBrand], 'copper cable'), [cable]);
      expect(filterStaffProducts(const [cable, shopBrand], 'dw-cbl-25'), [cable]);
      expect(filterStaffProducts(const [cable, shopBrand], 'ကြေးကြိုး ၂.၅'), [cable]);
      expect(filterStaffProducts(const [cable, shopBrand], 'မရှိသောပစ္စည်း'), isEmpty);
    });

    test('buildMyanmarSearchVariants generates canonical query variants cleanly', () {
      expect(buildMyanmarSearchVariants('  '), isEmpty);
      final variants = buildMyanmarSearchVariants('ဓူ\u101d\u1036 နှ\u1004\u103a\u1037');
      expect(variants, contains('ဓူ\u1040\u1036 နှ\u1004\u1037\u103a'));
      expect(variants, contains('ဓူ\u101d\u1036 နှ\u1004\u103a\u1037'));
    });

    test('filterInventoryBalances matches product secondary name and branch filters', () {
      const balance = InventoryBalanceItem(
        id: 'ib-1',
        branchId: 'b-1',
        branchCode: 'MAIN',
        branchName: 'Main Shop',
        productId: 'p-1',
        sku: 'DW-CBL-25',
        productName: 'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)',
        productNameSecondary: '2.5mm Pure Copper Cable',
        baseUnitId: 'u-mtr',
        baseUnitCode: 'MTR',
        baseUnitAllowsDecimal: true,
        quantityOnHand: '40.0000',
        reservedQuantity: '0.0000',
        averageCost: '950.0000',
        reorderLevel: '180.0000',
        isLowStock: true,
      );

      expect(filterInventoryBalances(const [balance], 'copper', lowStockOnly: true), [balance]);
      expect(filterInventoryBalances(const [balance], 'copper', branchId: 'b-2'), isEmpty);
    });
  });
}
