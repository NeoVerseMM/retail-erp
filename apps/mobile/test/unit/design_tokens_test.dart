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

Color _compositeOver(Color foreground, Color background) {
  final a = foreground.a;
  final r = foreground.r * a + background.r * (1.0 - a);
  final g = foreground.g * a + background.g * (1.0 - a);
  final b = foreground.b * a + background.b * (1.0 - a);
  return Color.from(alpha: 1.0, red: r, green: g, blue: b);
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

    test('Global Rounded Geometry radius scale and semantic aliases match canonical tokens', () {
      expect(AppRadius.xs, 6);
      expect(AppRadius.sm, 10);
      expect(AppRadius.md, 14);
      expect(AppRadius.lg, 18);
      expect(AppRadius.xl, 24);
      expect(AppRadius.xxl, 28);
      expect(AppRadius.pill, 9999);
      expect(AppRadius.circle, 9999);

      expect(AppRadius.checkbox, AppRadius.xs);
      expect(AppRadius.metricIcon, AppRadius.sm);
      expect(AppRadius.control, AppRadius.md);
      expect(AppRadius.button, AppRadius.pill);
      expect(AppRadius.search, AppRadius.pill);
      expect(AppRadius.card, AppRadius.lg);
      expect(AppRadius.dialog, AppRadius.xl);
      expect(AppRadius.sheet, AppRadius.xxl);
      expect(AppRadius.badge, AppRadius.pill);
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

    test('Liquid Mist materials satisfy blur sigma caps and alpha-composited WCAG AA contrast', () {
      for (final pair in <(AppSemanticColors, AppMaterialTokens)>[
        (AppSemanticColors.light, AppMaterialTokens.light),
        (AppSemanticColors.dark, AppMaterialTokens.dark),
      ]) {
        final colors = pair.$1;
        final mats = pair.$2;
        expect(mats.chromeBlurSigma, lessThanOrEqualTo(14));
        expect(mats.floatingBlurSigma, lessThanOrEqualTo(14));
        expect(mats.overlayBlurSigma, lessThanOrEqualTo(14));
        expect(mats.reduceTransparency, isFalse);

        for (final layerBg in <Color>[mats.chromeBg, mats.floatingBg, mats.overlayBg]) {
          for (final underlay in <Color>[
            colors.canvas,
            colors.surface,
            colors.surfaceSubtle,
            colors.primary,
            colors.danger,
            colors.textPrimary,
          ]) {
            final composited = _compositeOver(layerBg, underlay);
            expect(_contrastRatio(colors.textPrimary, composited), greaterThanOrEqualTo(4.5));
            expect(_contrastRatio(colors.textSecondary, composited), greaterThanOrEqualTo(4.5));
            expect(_contrastRatio(colors.textMuted, composited), greaterThanOrEqualTo(4.5));
            expect(_contrastRatio(colors.accent, composited), greaterThanOrEqualTo(4.5));
          }
        }
      }

      expect(AppMaterialTokens.highContrastLight.reduceTransparency, isTrue);
      expect(AppMaterialTokens.highContrastDark.reduceTransparency, isTrue);
      expect(AppMaterialTokens.highContrastLight.overlayBlurSigma, 0);
      expect(AppMaterialTokens.highContrastDark.floatingBlurSigma, 0);
    });
  });
}
