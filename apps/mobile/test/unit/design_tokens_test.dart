import 'dart:math' as math;

import 'package:flutter_test/flutter_test.dart';
import 'package:material_ui/material_ui.dart';
import 'package:retail_erp_mobile/core/theme/app_tokens.dart';

double _contrastRatio(Color foreground, Color background) {
  final lumFg = foreground.computeLuminance();
  final lumBg = background.computeLuminance();
  final lighter = math.max(lumFg, lumBg);
  final darker = math.min(lumFg, lumBg);
  return (lighter + 0.05) / (darker + 0.05);
}

void main() {
  group('Unified Design Tokens (Mobile)', () {
    test('spacing scale follows strict 4dp grid increments', () {
      const values = <double>[
        AppSpacing.xs,
        AppSpacing.sm,
        AppSpacing.md,
        AppSpacing.lg,
        AppSpacing.xl,
        AppSpacing.xxl,
        AppSpacing.xxxl,
      ];
      for (final val in values) {
        expect(val % 4, 0);
      }
    });

    test('touch target floor, motion durations, and Myanmar line height meet standards', () {
      expect(AppTouchTarget.minSize, greaterThanOrEqualTo(48));
      expect(AppTypography.myanmarLineHeight, greaterThanOrEqualTo(1.55));
      expect(AppMotion.fast.inMilliseconds, greaterThan(0));
      expect(AppMotion.normal.inMilliseconds, greaterThanOrEqualTo(AppMotion.fast.inMilliseconds));
      expect(AppMotion.slow.inMilliseconds, greaterThanOrEqualTo(AppMotion.normal.inMilliseconds));
    });

    test('Light & Dark AppSemanticColors satisfy WCAG 2.1 AA contrast ratios', () {
      for (final scheme in <AppSemanticColors>[AppSemanticColors.light, AppSemanticColors.dark]) {
        expect(_contrastRatio(scheme.textPrimary, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textPrimary, scheme.canvas), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textSecondary, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textMuted, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.accent, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.onPrimary, scheme.primary), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.onDanger, scheme.danger), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.success, scheme.successSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.loyalty, scheme.loyaltySoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.danger, scheme.dangerSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.controlBorder, scheme.canvas), greaterThanOrEqualTo(3.0));
      }
    });
  });
}
