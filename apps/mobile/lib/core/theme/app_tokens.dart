import 'package:material_ui/material_ui.dart';

part 'app_tokens.g.dart';

/// Core design system tokens generated from `packages/design-tokens/src/tokens.ts`
/// and matching `apps/mobile/DESIGN.md`.
abstract final class AppSpacing {
  static const double xs = GeneratedDesignTokens.spaceXs;
  static const double sm = GeneratedDesignTokens.spaceSm;
  static const double md = GeneratedDesignTokens.spaceMd;
  static const double lg = GeneratedDesignTokens.spaceLg;
  static const double xl = GeneratedDesignTokens.spaceXl;
  static const double xxl = GeneratedDesignTokens.spaceXxl;
  static const double xxxl = GeneratedDesignTokens.spaceXxxl;
}

abstract final class AppRadius {
  static const double badge = GeneratedDesignTokens.radiusBadge;
  static const double metricIcon = GeneratedDesignTokens.radiusMetricIcon;
  static const double control = GeneratedDesignTokens.radiusControl;
  static const double card = GeneratedDesignTokens.radiusCard;
  static const double sheet = GeneratedDesignTokens.radiusSheet;
}

abstract final class AppTouchTarget {
  static const double minSize = GeneratedDesignTokens.touchTargetMinSize;
}

abstract final class AppMotion {
  static const Duration fast = GeneratedDesignTokens.motionFast;
  static const Duration normal = GeneratedDesignTokens.motionNormal;
  static const Duration slow = GeneratedDesignTokens.motionSlow;
}

abstract final class AppPalette {
  // Light tokens — Cool Mist surfaces + Royal Indigo primary
  static const Color lightCanvas = GeneratedDesignTokens.lightCanvas;
  static const Color lightSurface = GeneratedDesignTokens.lightSurface;
  static const Color lightSurfaceSubtle = GeneratedDesignTokens.lightSurfaceSubtle;
  static const Color lightBorder = GeneratedDesignTokens.lightBorder;
  static const Color lightControlBorder = GeneratedDesignTokens.lightControlBorder;
  static const Color lightPrimary = GeneratedDesignTokens.lightPrimary;
  static const Color lightOnPrimary = GeneratedDesignTokens.lightOnPrimary;
  static const Color lightAccent = GeneratedDesignTokens.lightAccent;
  static const Color lightAccentSoft = GeneratedDesignTokens.lightAccentSoft;
  static const Color lightLoyalty = GeneratedDesignTokens.lightLoyalty;
  static const Color lightLoyaltySoft = GeneratedDesignTokens.lightLoyaltySoft;
  static const Color lightSuccess = GeneratedDesignTokens.lightSuccess;
  static const Color lightSuccessSoft = GeneratedDesignTokens.lightSuccessSoft;
  static const Color lightDanger = GeneratedDesignTokens.lightDanger;
  static const Color lightOnDanger = GeneratedDesignTokens.lightOnDanger;
  static const Color lightDangerSoft = GeneratedDesignTokens.lightDangerSoft;
  static const Color lightTextPrimary = GeneratedDesignTokens.lightTextPrimary;
  static const Color lightTextSecondary = GeneratedDesignTokens.lightTextSecondary;
  static const Color lightTextMuted = GeneratedDesignTokens.lightTextMuted;

  // Dark tokens — 3-Tier Deep Slate depth + Periwinkle Sky accent
  static const Color darkCanvas = GeneratedDesignTokens.darkCanvas;
  static const Color darkSurface = GeneratedDesignTokens.darkSurface;
  static const Color darkSurfaceSubtle = GeneratedDesignTokens.darkSurfaceSubtle;
  static const Color darkBorder = GeneratedDesignTokens.darkBorder;
  static const Color darkControlBorder = GeneratedDesignTokens.darkControlBorder;
  static const Color darkPrimary = GeneratedDesignTokens.darkPrimary;
  static const Color darkOnPrimary = GeneratedDesignTokens.darkOnPrimary;
  static const Color darkAccent = GeneratedDesignTokens.darkAccent;
  static const Color darkAccentSoft = GeneratedDesignTokens.darkAccentSoft;
  static const Color darkLoyalty = GeneratedDesignTokens.darkLoyalty;
  static const Color darkLoyaltySoft = GeneratedDesignTokens.darkLoyaltySoft;
  static const Color darkSuccess = GeneratedDesignTokens.darkSuccess;
  static const Color darkSuccessSoft = GeneratedDesignTokens.darkSuccessSoft;
  static const Color darkDanger = GeneratedDesignTokens.darkDanger;
  static const Color darkOnDanger = GeneratedDesignTokens.darkOnDanger;
  static const Color darkDangerSoft = GeneratedDesignTokens.darkDangerSoft;
  static const Color darkTextPrimary = GeneratedDesignTokens.darkTextPrimary;
  static const Color darkTextSecondary = GeneratedDesignTokens.darkTextSecondary;
  static const Color darkTextMuted = GeneratedDesignTokens.darkTextMuted;
}

@immutable
class AppSemanticColors extends ThemeExtension<AppSemanticColors> {
  const AppSemanticColors({
    required this.canvas,
    required this.surface,
    required this.surfaceSubtle,
    required this.border,
    required this.controlBorder,
    required this.primary,
    required this.onPrimary,
    required this.accent,
    required this.accentSoft,
    required this.loyalty,
    required this.loyaltySoft,
    required this.success,
    required this.successSoft,
    required this.danger,
    required this.onDanger,
    required this.dangerSoft,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceSubtle;
  final Color border;
  final Color controlBorder;
  final Color primary;
  final Color onPrimary;
  final Color accent;
  final Color accentSoft;
  final Color loyalty;
  final Color loyaltySoft;
  final Color success;
  final Color successSoft;
  final Color danger;
  final Color onDanger;
  final Color dangerSoft;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;

  static const AppSemanticColors light = AppSemanticColors(
    canvas: AppPalette.lightCanvas,
    surface: AppPalette.lightSurface,
    surfaceSubtle: AppPalette.lightSurfaceSubtle,
    border: AppPalette.lightBorder,
    controlBorder: AppPalette.lightControlBorder,
    primary: AppPalette.lightPrimary,
    onPrimary: AppPalette.lightOnPrimary,
    accent: AppPalette.lightAccent,
    accentSoft: AppPalette.lightAccentSoft,
    loyalty: AppPalette.lightLoyalty,
    loyaltySoft: AppPalette.lightLoyaltySoft,
    success: AppPalette.lightSuccess,
    successSoft: AppPalette.lightSuccessSoft,
    danger: AppPalette.lightDanger,
    onDanger: AppPalette.lightOnDanger,
    dangerSoft: AppPalette.lightDangerSoft,
    textPrimary: AppPalette.lightTextPrimary,
    textSecondary: AppPalette.lightTextSecondary,
    textMuted: AppPalette.lightTextMuted,
  );

  static const AppSemanticColors dark = AppSemanticColors(
    canvas: AppPalette.darkCanvas,
    surface: AppPalette.darkSurface,
    surfaceSubtle: AppPalette.darkSurfaceSubtle,
    border: AppPalette.darkBorder,
    controlBorder: AppPalette.darkControlBorder,
    primary: AppPalette.darkPrimary,
    onPrimary: AppPalette.darkOnPrimary,
    accent: AppPalette.darkAccent,
    accentSoft: AppPalette.darkAccentSoft,
    loyalty: AppPalette.darkLoyalty,
    loyaltySoft: AppPalette.darkLoyaltySoft,
    success: AppPalette.darkSuccess,
    successSoft: AppPalette.darkSuccessSoft,
    danger: AppPalette.darkDanger,
    onDanger: AppPalette.darkOnDanger,
    dangerSoft: AppPalette.darkDangerSoft,
    textPrimary: AppPalette.darkTextPrimary,
    textSecondary: AppPalette.darkTextSecondary,
    textMuted: AppPalette.darkTextMuted,
  );

  @override
  AppSemanticColors copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceSubtle,
    Color? border,
    Color? controlBorder,
    Color? primary,
    Color? onPrimary,
    Color? accent,
    Color? accentSoft,
    Color? loyalty,
    Color? loyaltySoft,
    Color? success,
    Color? successSoft,
    Color? danger,
    Color? onDanger,
    Color? dangerSoft,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
  }) {
    return AppSemanticColors(
      canvas: canvas ?? this.canvas,
      surface: surface ?? this.surface,
      surfaceSubtle: surfaceSubtle ?? this.surfaceSubtle,
      border: border ?? this.border,
      controlBorder: controlBorder ?? this.controlBorder,
      primary: primary ?? this.primary,
      onPrimary: onPrimary ?? this.onPrimary,
      accent: accent ?? this.accent,
      accentSoft: accentSoft ?? this.accentSoft,
      loyalty: loyalty ?? this.loyalty,
      loyaltySoft: loyaltySoft ?? this.loyaltySoft,
      success: success ?? this.success,
      successSoft: successSoft ?? this.successSoft,
      danger: danger ?? this.danger,
      onDanger: onDanger ?? this.onDanger,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textMuted: textMuted ?? this.textMuted,
    );
  }

  @override
  AppSemanticColors lerp(covariant ThemeExtension<AppSemanticColors>? other, double t) {
    if (other is! AppSemanticColors) return this;
    return AppSemanticColors(
      canvas: Color.lerp(canvas, other.canvas, t)!,
      surface: Color.lerp(surface, other.surface, t)!,
      surfaceSubtle: Color.lerp(surfaceSubtle, other.surfaceSubtle, t)!,
      border: Color.lerp(border, other.border, t)!,
      controlBorder: Color.lerp(controlBorder, other.controlBorder, t)!,
      primary: Color.lerp(primary, other.primary, t)!,
      onPrimary: Color.lerp(onPrimary, other.onPrimary, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      accentSoft: Color.lerp(accentSoft, other.accentSoft, t)!,
      loyalty: Color.lerp(loyalty, other.loyalty, t)!,
      loyaltySoft: Color.lerp(loyaltySoft, other.loyaltySoft, t)!,
      success: Color.lerp(success, other.success, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      onDanger: Color.lerp(onDanger, other.onDanger, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
    );
  }
}

abstract final class AppTypography {
  static const List<FontFeature> tabularFeatures = <FontFeature>[FontFeature.tabularFigures()];
  static const List<String> myanmarFontFallback = <String>[
    'Pyidaungsu',
    'Noto Sans Myanmar',
    'Myanmar Sangam MN',
  ];
  static const double myanmarLineHeight = GeneratedDesignTokens.myanmarLineHeight;

  /// Enforces relaxed Myanmar line height (`>= 1.55`) and Myanmar Unicode font fallback
  /// so stacked Burmese consonants and diacritics never clip vertically.
  static TextStyle withMyanmarSafety(TextStyle style, {bool forceLineHeight = true}) {
    final currentHeight = style.height;
    final safeHeight =
        forceLineHeight && (currentHeight == null || currentHeight < myanmarLineHeight)
        ? myanmarLineHeight
        : currentHeight;
    return style.copyWith(height: safeHeight, fontFamilyFallback: myanmarFontFallback);
  }

  static TextStyle displayHero(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 24,
    height: myanmar ? myanmarLineHeight : 30 / 24,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.5,
    color: color,
    fontFeatures: tabularFeatures,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle pageTitle(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 18,
    height: myanmar ? myanmarLineHeight : 23 / 18,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.25,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle sectionTitle(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 15,
    height: myanmar ? myanmarLineHeight : 20 / 15,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.1,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle bodyStrong(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 13.5,
    height: myanmar ? myanmarLineHeight : 18 / 13.5,
    fontWeight: FontWeight.w600,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle body(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 13.5,
    height: myanmar ? myanmarLineHeight : 18 / 13.5,
    fontWeight: FontWeight.w400,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle label(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 11.5,
    height: myanmar ? myanmarLineHeight : 15 / 11.5,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.15,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle caption(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 11.5,
    height: myanmar ? myanmarLineHeight : 15 / 11.5,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.05,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );
}
