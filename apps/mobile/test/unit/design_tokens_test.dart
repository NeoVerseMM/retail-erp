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
  group('Standalone Mobile Design Tokens (Material 3 Baseline)', () {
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

    test('touch target floor, motion durations, curves, distances, and Myanmar line height meet standards', () {
      expect(AppTouchTarget.minSize, greaterThanOrEqualTo(48));
      expect(AppTypography.myanmarLineHeight, greaterThanOrEqualTo(1.6));
      expect(AppMotion.instant, Duration.zero);
      expect(AppMotion.micro.inMilliseconds, 120);
      expect(AppMotion.fast.inMilliseconds, 160);
      expect(AppMotion.feedback.inMilliseconds, 180);
      expect(AppMotion.normal.inMilliseconds, 200);
      expect(AppMotion.moderate.inMilliseconds, 240);
      expect(AppMotion.page.inMilliseconds, 260);
      expect(AppMotion.slow.inMilliseconds, AppMotion.moderate.inMilliseconds);
      expect(AppMotion.fast.inMilliseconds, greaterThan(AppMotion.micro.inMilliseconds));
      expect(AppMotion.normal.inMilliseconds, greaterThanOrEqualTo(AppMotion.fast.inMilliseconds));
      expect(AppMotion.slow.inMilliseconds, greaterThanOrEqualTo(AppMotion.normal.inMilliseconds));
      expect(AppMotion.page.inMilliseconds, lessThanOrEqualTo(300));
      expect(AppMotion.distanceMicro, 2);
      expect(AppMotion.distanceSm, 4);
      expect(AppMotion.distanceMd, 8);
      expect(AppMotion.scalePress, closeTo(0.985, 0.0001));
      expect(AppMotion.scaleEnter, closeTo(0.98, 0.0001));
      expect(AppMotion.curveStandard.transform(0.5), greaterThan(0.5));
      expect(AppMotion.curveEnter.transform(0.5), greaterThan(0.5));
      expect(AppMotion.curveExit.transform(0.5), lessThan(0.5));
      expect(AppMotion.curveLinear.transform(0.5), closeTo(0.5, 0.0001));
    });

    test('Global Rounded Geometry radius scale and semantic aliases match mobile tokens', () {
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

    test('AppSemanticColors preserve Duwun Star Royal Indigo (#2D43D6) and satisfy WCAG 2.1 AA across all 4 schemes', () {
      // Light Mode semantic palette + Duwun Star Royal Indigo brand primary.
      expect(AppSemanticColors.light.canvas, const Color(0xFFF8F9FC));
      expect(AppSemanticColors.light.surface, const Color(0xFFFFFFFF));
      expect(AppSemanticColors.light.surfaceSubtle, const Color(0xFFF2F4F9));
      expect(AppSemanticColors.light.surfaceElevated, const Color(0xFFFFFFFF));
      expect(AppSemanticColors.light.border, const Color(0xFFDADDE8));
      expect(AppSemanticColors.light.controlBorder, const Color(0xFF6C768D));
      expect(AppSemanticColors.light.primary, const Color(0xFF2D43D6));
      expect(AppSemanticColors.light.accent, const Color(0xFF2D43D6));
      expect(AppSemanticColors.light.textPrimary, const Color(0xFF0D1B31));
      expect(AppSemanticColors.light.textSecondary, const Color(0xFF283347));
      expect(AppSemanticColors.light.textMuted, const Color(0xFF58637A));
      expect(AppSemanticColors.light.isHighContrast, isFalse);

      // True Dark neutral charcoal palette + Royal Indigo primary / Periwinkle Sky accent.
      expect(AppSemanticColors.dark.canvas, const Color(0xFF09090B));
      expect(AppSemanticColors.dark.surface, const Color(0xFF18181B));
      expect(AppSemanticColors.dark.surfaceSubtle, const Color(0xFF202024));
      expect(AppSemanticColors.dark.surfaceElevated, const Color(0xFF252529));
      expect(AppSemanticColors.dark.border, const Color(0xFF303036));
      expect(AppSemanticColors.dark.controlBorder, const Color(0xFF6B6B75));
      expect(AppSemanticColors.dark.primary, const Color(0xFF2D43D6));
      expect(AppSemanticColors.dark.accent, const Color(0xFF8AB4FF));
      expect(AppSemanticColors.dark.accentSoft, const Color(0xFF161D31));
      expect(AppSemanticColors.dark.textPrimary, const Color(0xFFFAFAFA));
      expect(AppSemanticColors.dark.textSecondary, const Color(0xFFC4C4CC));
      expect(AppSemanticColors.dark.textMuted, const Color(0xFF9A9AA4));
      expect(AppSemanticColors.dark.isHighContrast, isFalse);

      // High-contrast flags are explicit on high-contrast schemes.
      expect(AppSemanticColors.highContrastLight.isHighContrast, isTrue);
      expect(AppSemanticColors.highContrastDark.isHighContrast, isTrue);

      expect(AppSemanticColors.light.iconSuccess, const Color(0xFF34C759));
      expect(AppSemanticColors.light.iconWarning, const Color(0xFFFF9500));
      expect(AppSemanticColors.light.iconDanger, const Color(0xFFFF3B30));
      expect(AppSemanticColors.light.iconInfo, const Color(0xFF007AFF));
      expect(AppSemanticColors.light.iconTeal, const Color(0xFF007AFF));
      expect(AppSemanticColors.light.iconPurple, const Color(0xFFFF9500));
      expect(AppSemanticColors.light.onDanger, const Color(0xFFFFFFFF));

      expect(AppSemanticColors.dark.iconSuccess, const Color(0xFF30D158));
      expect(AppSemanticColors.dark.iconWarning, const Color(0xFFFF9F0A));
      expect(AppSemanticColors.dark.iconDanger, const Color(0xFFFF453A));
      expect(AppSemanticColors.dark.iconInfo, const Color(0xFF0A84FF));
      expect(AppSemanticColors.dark.iconTeal, const Color(0xFF0A84FF));
      expect(AppSemanticColors.dark.iconPurple, const Color(0xFFFF9F0A));
      expect(AppSemanticColors.dark.dangerSolid, const Color(0xFFD70015));
      expect(AppSemanticColors.dark.onDanger, const Color(0xFFFFFFFF));

      for (final scheme in <AppSemanticColors>[
        AppSemanticColors.light,
        AppSemanticColors.dark,
        AppSemanticColors.highContrastLight,
        AppSemanticColors.highContrastDark,
      ]) {
        expect(scheme.primary, const Color(0xFF2D43D6));
        expect(_contrastRatio(scheme.textPrimary, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textPrimary, scheme.canvas), greaterThanOrEqualTo(4.5));
        expect(
          _contrastRatio(scheme.textPrimary, scheme.surfaceElevated),
          greaterThanOrEqualTo(4.5),
        );
        expect(_contrastRatio(scheme.textSecondary, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textMuted, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.accent, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.accent, scheme.accentSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.onPrimary, scheme.primary), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.onDanger, scheme.dangerSolid), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.danger, scheme.surface), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.success, scheme.successSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.warning, scheme.warningSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.loyalty, scheme.loyaltySoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.danger, scheme.dangerSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.controlBorder, scheme.canvas), greaterThanOrEqualTo(3.0));
        expect(_contrastRatio(scheme.controlBorder, scheme.surface), greaterThanOrEqualTo(3.0));
      }

      expect(
        _contrastRatio(AppSemanticColors.highContrastLight.iconSuccess, AppPalette.lightSurface),
        greaterThanOrEqualTo(4.4),
      );
      expect(
        _contrastRatio(AppSemanticColors.highContrastLight.iconWarning, AppPalette.lightSurface),
        greaterThanOrEqualTo(4.5),
      );
      expect(
        _contrastRatio(AppSemanticColors.highContrastLight.iconDanger, AppPalette.lightSurface),
        greaterThanOrEqualTo(4.5),
      );
    });

    test('AppBreakpoints matches 5-tier scale and boundary helpers', () {
      expect(AppBreakpoints.sm, 640);
      expect(AppBreakpoints.md, 768);
      expect(AppBreakpoints.lg, 1024);
      expect(AppBreakpoints.xl, 1280);
      expect(AppBreakpoints.wide, 1440);

      expect(AppBreakpoints.tierForWidth(390), AppBreakpointTier.compact);
      expect(AppBreakpoints.tierForWidth(640), AppBreakpointTier.sm);
      expect(AppBreakpoints.tierForWidth(768), AppBreakpointTier.md);
      expect(AppBreakpoints.tierForWidth(1024), AppBreakpointTier.lg);
      expect(AppBreakpoints.tierForWidth(1440), AppBreakpointTier.wide);

      expect(AppBreakpoints.isCompact(639), isTrue);
      expect(AppBreakpoints.isCompact(640), isFalse);
      expect(AppBreakpoints.isTabletOrWider(768), isTrue);
      expect(AppBreakpoints.isDesktopOrWider(1024), isTrue);
    });

    test(
      'AppTypography exposes all 15 semantic roles with Inter + NotoSansMyanmar + tabular numerals',
      () {
        const Color fg = AppPalette.lightTextPrimary;
        final List<TextStyle> allEnRoles = <TextStyle>[
          AppTypography.displayHero(fg),
          AppTypography.pageTitle(fg),
          AppTypography.sectionTitle(fg),
          AppTypography.subsectionTitle(fg),
          AppTypography.bodyLarge(fg),
          AppTypography.body(fg),
          AppTypography.bodyStrong(fg),
          AppTypography.label(fg),
          AppTypography.caption(fg),
          AppTypography.helperText(fg),
          AppTypography.financialAmount(fg),
          AppTypography.tableHeader(fg),
          AppTypography.tableCell(fg),
          AppTypography.navigationLabel(fg),
          AppTypography.buttonLabel(fg),
        ];

        expect(allEnRoles, hasLength(15));
        for (final TextStyle style in allEnRoles) {
          expect(style.fontFamily, 'Inter');
          expect(style.fontFamilyFallback?.first, 'NotoSansMyanmar');
          expect(style.fontSize, greaterThanOrEqualTo(12));
        }

        expect(AppTypography.pageTitle(fg).fontSize, 20);
        expect(AppTypography.pageTitle(fg).fontWeight, FontWeight.w600);
        expect(
          AppTypography.displayHero(fg).fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );
        expect(
          AppTypography.bodyStrong(fg).fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );
        expect(
          AppTypography.caption(fg).fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );
        expect(
          AppTypography.financialAmount(fg).fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );
        expect(
          AppTypography.tableCell(fg).fontFeatures,
          contains(const FontFeature.tabularFigures()),
        );

        final List<TextStyle> allMyRoles = <TextStyle>[
          AppTypography.displayHero(fg, myanmar: true),
          AppTypography.pageTitle(fg, myanmar: true),
          AppTypography.sectionTitle(fg, myanmar: true),
          AppTypography.subsectionTitle(fg, myanmar: true),
          AppTypography.bodyLarge(fg, myanmar: true),
          AppTypography.body(fg, myanmar: true),
          AppTypography.bodyStrong(fg, myanmar: true),
          AppTypography.label(fg, myanmar: true),
          AppTypography.caption(fg, myanmar: true),
          AppTypography.helperText(fg, myanmar: true),
          AppTypography.financialAmount(fg, myanmar: true),
          AppTypography.tableHeader(fg, myanmar: true),
          AppTypography.tableCell(fg, myanmar: true),
          AppTypography.navigationLabel(fg, myanmar: true),
          AppTypography.buttonLabel(fg, myanmar: true),
        ];

        for (final TextStyle style in allMyRoles) {
          expect(style.height, greaterThanOrEqualTo(1.6));
          expect(style.letterSpacing, 0);
        }
      },
    );

    test('Selected ChoiceChip/FilterChip and NavigationBar tokens pass >= 4.5:1 WCAG AA contrast across all 4 schemes', () {
      for (final AppSemanticColors scheme in <AppSemanticColors>[
        AppSemanticColors.light,
        AppSemanticColors.dark,
        AppSemanticColors.highContrastLight,
        AppSemanticColors.highContrastDark,
      ]) {
        expect(_contrastRatio(scheme.accent, scheme.accentSoft), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textPrimary, scheme.surfaceSubtle), greaterThanOrEqualTo(4.5));
        expect(_contrastRatio(scheme.textSecondary, scheme.surface), greaterThanOrEqualTo(4.5));
      }
    });
  });
}
