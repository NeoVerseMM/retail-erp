import 'package:material_ui/material_ui.dart';

/// Core design system tokens matching `apps/mobile/DESIGN.md`.
abstract final class AppSpacing {
  static const double xs = 4;
  static const double sm = 8;
  static const double md = 12;
  static const double lg = 16;
  static const double xl = 20;
  static const double xxl = 24;
  static const double xxxl = 32;
}

abstract final class AppRadius {
  static const double badge = 999;
  static const double metricIcon = 8;
  static const double control = 10;
  static const double card = 12;
  static const double sheet = 20;
}

abstract final class AppTouchTarget {
  static const double minSize = 48;
}

abstract final class AppPalette {
  // Light tokens
  static const Color lightCanvas = Color(0xFFF8FAFC);
  static const Color lightSurface = Color(0xFFFFFFFF);
  static const Color lightSurfaceSubtle = Color(0xFFF1F5F9);
  static const Color lightBorder = Color(0xFFE2E8F0);
  static const Color lightControlBorder = Color(0xFF768496);
  static const Color lightPrimary = Color(0xFF0F172A);
  static const Color lightOnPrimary = Color(0xFFFFFFFF);
  static const Color lightAccent = Color(0xFF1D4ED8);
  static const Color lightAccentSoft = Color(0xFFEFF6FF);
  static const Color lightLoyalty = Color(0xFF92400E);
  static const Color lightLoyaltySoft = Color(0xFFFEF3C7);
  static const Color lightSuccess = Color(0xFF047857);
  static const Color lightSuccessSoft = Color(0xFFECFDF5);
  static const Color lightDanger = Color(0xFFB91C1C);
  static const Color lightOnDanger = Color(0xFFFFFFFF);
  static const Color lightDangerSoft = Color(0xFFFEF2F2);
  static const Color lightTextPrimary = Color(0xFF0F172A);
  static const Color lightTextSecondary = Color(0xFF475569);
  static const Color lightTextMuted = Color(0xFF526071);

  // Dark tokens
  static const Color darkCanvas = Color(0xFF0B1120);
  static const Color darkSurface = Color(0xFF111827);
  static const Color darkSurfaceSubtle = Color(0xFF1E293B);
  static const Color darkBorder = Color(0xFF1F2937);
  static const Color darkControlBorder = Color(0xFF64748B);
  static const Color darkPrimary = Color(0xFFF8FAFC);
  static const Color darkOnPrimary = Color(0xFF0F172A);
  static const Color darkAccent = Color(0xFF60A5FA);
  static const Color darkAccentSoft = Color(0xFF172554);
  static const Color darkLoyalty = Color(0xFFF59E0B);
  static const Color darkLoyaltySoft = Color(0xFF451A03);
  static const Color darkSuccess = Color(0xFF34D399);
  static const Color darkSuccessSoft = Color(0xFF064E3B);
  static const Color darkDanger = Color(0xFFF87171);
  static const Color darkOnDanger = Color(0xFF0F172A);
  static const Color darkDangerSoft = Color(0xFF450A0A);
  static const Color darkTextPrimary = Color(0xFFF8FAFC);
  static const Color darkTextSecondary = Color(0xFFCBD5E1);
  static const Color darkTextMuted = Color(0xFF94A3B8);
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
  static const double myanmarLineHeight = 1.6;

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
    fontSize: 28,
    height: myanmar ? myanmarLineHeight : 34 / 28,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.5,
    color: color,
    fontFeatures: tabularFeatures,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle pageTitle(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 20,
    height: myanmar ? myanmarLineHeight : 26 / 20,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.2,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle sectionTitle(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 16,
    height: myanmar ? myanmarLineHeight : 22 / 16,
    fontWeight: FontWeight.w600,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle bodyStrong(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 14,
    height: myanmar ? myanmarLineHeight : 20 / 14,
    fontWeight: FontWeight.w600,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle body(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 14,
    height: myanmar ? myanmarLineHeight : 20 / 14,
    fontWeight: FontWeight.w400,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle label(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 12,
    height: myanmar ? myanmarLineHeight : 16 / 12,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.2,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );

  static TextStyle caption(Color color, {bool myanmar = false}) => TextStyle(
    fontSize: 12,
    height: myanmar ? myanmarLineHeight : 16 / 12,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.1,
    color: color,
    fontFamilyFallback: myanmarFontFallback,
  );
}
