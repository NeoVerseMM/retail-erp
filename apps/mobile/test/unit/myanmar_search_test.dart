import 'package:flutter_test/flutter_test.dart';
import 'package:retail_erp_mobile/core/format/myanmar_search.dart';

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

    test('handles combined ၀/ဝ and င့်/င့် plus ASCII case-insensitive matching', () {
      const targets = <String>[
        'ကြေးကြိုး ၂.၅ မီလီ (90m ခွေ)',
        '2.5mm Pure Copper Cable (90m Roll)',
        'ဓူ\u1040\u1036ကြယ် နှ\u1004\u1037\u103a LED',
      ];

      expect(buildMyanmarSearchMatch('ဓူ\u101d\u1036ကြယ် နှ\u1004\u103a\u1037', targets), isTrue);
      expect(buildMyanmarSearchMatch('copper cable', targets), isTrue);
      expect(buildMyanmarSearchMatch('ကြေးကြိုး ၂.၅', targets), isTrue);
      expect(buildMyanmarSearchMatch('မရှိသောပစ္စည်း', targets), isFalse);
    });

    test('buildMyanmarSearchVariants generates canonical query variants cleanly', () {
      expect(buildMyanmarSearchVariants('  '), isEmpty);
      final variants = buildMyanmarSearchVariants('ဓူ\u101d\u1036 နှ\u1004\u103a\u1037');
      expect(variants, contains('ဓူ\u1040\u1036 နှ\u1004\u1037\u103a'));
      expect(variants, contains('ဓူ\u101d\u1036 နှ\u1004\u103a\u1037'));
    });
  });

  group('normalizeMyanmarDigits', () {
    test('maps all Myanmar digits ၀–၉ (U+1040..U+1049) to ASCII 0–9', () {
      expect(normalizeMyanmarDigits('၀၉၂၅၀၀၀၀၀၀၁'), '09250000001');
      expect(normalizeMyanmarDigits('၀၁၂၃၄၅၆၇၈၉'), '0123456789');
      expect(normalizeMyanmarDigits('၂၄၆၈၁၀'), '246810');
    });

    test('preserves punctuation, Latin text, and Myanmar letters including letter wa (ဝ)', () {
      expect(normalizeMyanmarDigits('+၉၅ ၉-၂၅၀-၀၀၀-၀၀၁'), '+95 9-250-000-001');
      expect(normalizeMyanmarDigits('ဘောင်ချာ ၂၀၂၆-၀၀၀၁ (INV-42)'), 'ဘောင်ချာ 2026-0001 (INV-42)');
      // U+101D (Myanmar letter wa) is not a digit and must stay intact.
      expect(normalizeMyanmarDigits('ဓူ\u101d\u1036 \u1040\u1049'), 'ဓူ\u101d\u1036 09');
      expect(normalizeMyanmarDigits(''), '');
      expect(normalizeMyanmarDigits('09123456789'), '09123456789');
    });
  });
}
