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
  static const double xs = GeneratedDesignTokens.radiusXs;
  static const double sm = GeneratedDesignTokens.radiusSm;
  static const double md = GeneratedDesignTokens.radiusMd;
  static const double lg = GeneratedDesignTokens.radiusLg;
  static const double xl = GeneratedDesignTokens.radiusXl;
  static const double xxl = GeneratedDesignTokens.radiusXxl;
  static const double pill = GeneratedDesignTokens.radiusPill;
  static const double circle = GeneratedDesignTokens.radiusCircle;

  static const double checkbox = GeneratedDesignTokens.radiusCheckbox;
  static const double metricIcon = GeneratedDesignTokens.radiusMetricIcon;
  static const double control = GeneratedDesignTokens.radiusControl;
  static const double button = GeneratedDesignTokens.radiusButton;
  static const double search = GeneratedDesignTokens.radiusSearch;
  static const double card = GeneratedDesignTokens.radiusCard;
  static const double dialog = GeneratedDesignTokens.radiusDialog;
  static const double sheet = GeneratedDesignTokens.radiusSheet;
  static const double badge = GeneratedDesignTokens.radiusBadge;

  static const OutlinedBorder circleShape = CircleBorder();
  static const OutlinedBorder pillShape = StadiumBorder();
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
  static const Color lightSurfaceElevated = GeneratedDesignTokens.lightSurfaceElevated;
  static const Color lightSegmentSelectedBg = GeneratedDesignTokens.lightSegmentSelectedBg;
  static const Color lightBorder = GeneratedDesignTokens.lightBorder;
  static const Color lightControlBorder = GeneratedDesignTokens.lightControlBorder;
  static const Color lightPrimary = GeneratedDesignTokens.lightPrimary;
  static const Color lightOnPrimary = GeneratedDesignTokens.lightOnPrimary;
  static const Color lightAccent = GeneratedDesignTokens.lightAccent;
  static const Color lightAccentTeal = GeneratedDesignTokens.lightAccentTeal;
  static const Color lightAccentSoft = GeneratedDesignTokens.lightAccentSoft;
  static const Color lightAccentSoftBorder = GeneratedDesignTokens.lightAccentSoftBorder;
  static const Color lightLoyalty = GeneratedDesignTokens.lightLoyalty;
  static const Color lightLoyaltySoft = GeneratedDesignTokens.lightLoyaltySoft;
  static const Color lightLoyaltyBorder = GeneratedDesignTokens.lightLoyaltyBorder;
  static const Color lightSuccess = GeneratedDesignTokens.lightSuccess;
  static const Color lightSuccessSoft = GeneratedDesignTokens.lightSuccessSoft;
  static const Color lightSuccessBorder = GeneratedDesignTokens.lightSuccessBorder;
  static const Color lightDanger = GeneratedDesignTokens.lightDanger;
  static const Color lightOnDanger = GeneratedDesignTokens.lightOnDanger;
  static const Color lightDangerSoft = GeneratedDesignTokens.lightDangerSoft;
  static const Color lightDangerBorder = GeneratedDesignTokens.lightDangerBorder;
  static const Color lightNeutralBorder = GeneratedDesignTokens.lightNeutralBorder;
  static const Color lightTextPrimary = GeneratedDesignTokens.lightTextPrimary;
  static const Color lightTextSecondary = GeneratedDesignTokens.lightTextSecondary;
  static const Color lightTextMuted = GeneratedDesignTokens.lightTextMuted;

  // Dark tokens — 3-Tier Deep Slate depth + Periwinkle Sky accent
  static const Color darkCanvas = GeneratedDesignTokens.darkCanvas;
  static const Color darkSurface = GeneratedDesignTokens.darkSurface;
  static const Color darkSurfaceSubtle = GeneratedDesignTokens.darkSurfaceSubtle;
  static const Color darkSurfaceElevated = GeneratedDesignTokens.darkSurfaceElevated;
  static const Color darkSegmentSelectedBg = GeneratedDesignTokens.darkSegmentSelectedBg;
  static const Color darkBorder = GeneratedDesignTokens.darkBorder;
  static const Color darkControlBorder = GeneratedDesignTokens.darkControlBorder;
  static const Color darkPrimary = GeneratedDesignTokens.darkPrimary;
  static const Color darkOnPrimary = GeneratedDesignTokens.darkOnPrimary;
  static const Color darkAccent = GeneratedDesignTokens.darkAccent;
  static const Color darkAccentTeal = GeneratedDesignTokens.darkAccentTeal;
  static const Color darkAccentSoft = GeneratedDesignTokens.darkAccentSoft;
  static const Color darkAccentSoftBorder = GeneratedDesignTokens.darkAccentSoftBorder;
  static const Color darkLoyalty = GeneratedDesignTokens.darkLoyalty;
  static const Color darkLoyaltySoft = GeneratedDesignTokens.darkLoyaltySoft;
  static const Color darkLoyaltyBorder = GeneratedDesignTokens.darkLoyaltyBorder;
  static const Color darkSuccess = GeneratedDesignTokens.darkSuccess;
  static const Color darkSuccessSoft = GeneratedDesignTokens.darkSuccessSoft;
  static const Color darkSuccessBorder = GeneratedDesignTokens.darkSuccessBorder;
  static const Color darkDanger = GeneratedDesignTokens.darkDanger;
  static const Color darkOnDanger = GeneratedDesignTokens.darkOnDanger;
  static const Color darkDangerSoft = GeneratedDesignTokens.darkDangerSoft;
  static const Color darkDangerBorder = GeneratedDesignTokens.darkDangerBorder;
  static const Color darkNeutralBorder = GeneratedDesignTokens.darkNeutralBorder;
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
    required this.surfaceElevated,
    required this.border,
    required this.controlBorder,
    required this.primary,
    required this.onPrimary,
    required this.accent,
    required this.accentTeal,
    required this.accentSoft,
    required this.accentSoftBorder,
    required this.loyalty,
    required this.loyaltySoft,
    required this.loyaltyBorder,
    required this.success,
    required this.successSoft,
    required this.successBorder,
    required this.danger,
    required this.onDanger,
    required this.dangerSoft,
    required this.dangerBorder,
    required this.neutralBorder,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
  });

  final Color canvas;
  final Color surface;
  final Color surfaceSubtle;
  final Color surfaceElevated;
  final Color border;
  final Color controlBorder;
  final Color primary;
  final Color onPrimary;
  final Color accent;
  final Color accentTeal;
  final Color accentSoft;
  final Color accentSoftBorder;
  final Color loyalty;
  final Color loyaltySoft;
  final Color loyaltyBorder;
  final Color success;
  final Color successSoft;
  final Color successBorder;
  final Color danger;
  final Color onDanger;
  final Color dangerSoft;
  final Color dangerBorder;
  final Color neutralBorder;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;

  static const AppSemanticColors light = AppSemanticColors(
    canvas: AppPalette.lightCanvas,
    surface: AppPalette.lightSurface,
    surfaceSubtle: AppPalette.lightSurfaceSubtle,
    surfaceElevated: AppPalette.lightSurfaceElevated,
    border: AppPalette.lightBorder,
    controlBorder: AppPalette.lightControlBorder,
    primary: AppPalette.lightPrimary,
    onPrimary: AppPalette.lightOnPrimary,
    accent: AppPalette.lightAccent,
    accentTeal: AppPalette.lightAccentTeal,
    accentSoft: AppPalette.lightAccentSoft,
    accentSoftBorder: AppPalette.lightAccentSoftBorder,
    loyalty: AppPalette.lightLoyalty,
    loyaltySoft: AppPalette.lightLoyaltySoft,
    loyaltyBorder: AppPalette.lightLoyaltyBorder,
    success: AppPalette.lightSuccess,
    successSoft: AppPalette.lightSuccessSoft,
    successBorder: AppPalette.lightSuccessBorder,
    danger: AppPalette.lightDanger,
    onDanger: AppPalette.lightOnDanger,
    dangerSoft: AppPalette.lightDangerSoft,
    dangerBorder: AppPalette.lightDangerBorder,
    neutralBorder: AppPalette.lightNeutralBorder,
    textPrimary: AppPalette.lightTextPrimary,
    textSecondary: AppPalette.lightTextSecondary,
    textMuted: AppPalette.lightTextMuted,
  );

  static const AppSemanticColors dark = AppSemanticColors(
    canvas: AppPalette.darkCanvas,
    surface: AppPalette.darkSurface,
    surfaceSubtle: AppPalette.darkSurfaceSubtle,
    surfaceElevated: AppPalette.darkSurfaceElevated,
    border: AppPalette.darkBorder,
    controlBorder: AppPalette.darkControlBorder,
    primary: AppPalette.darkPrimary,
    onPrimary: AppPalette.darkOnPrimary,
    accent: AppPalette.darkAccent,
    accentTeal: AppPalette.darkAccentTeal,
    accentSoft: AppPalette.darkAccentSoft,
    accentSoftBorder: AppPalette.darkAccentSoftBorder,
    loyalty: AppPalette.darkLoyalty,
    loyaltySoft: AppPalette.darkLoyaltySoft,
    loyaltyBorder: AppPalette.darkLoyaltyBorder,
    success: AppPalette.darkSuccess,
    successSoft: AppPalette.darkSuccessSoft,
    successBorder: AppPalette.darkSuccessBorder,
    danger: AppPalette.darkDanger,
    onDanger: AppPalette.darkOnDanger,
    dangerSoft: AppPalette.darkDangerSoft,
    dangerBorder: AppPalette.darkDangerBorder,
    neutralBorder: AppPalette.darkNeutralBorder,
    textPrimary: AppPalette.darkTextPrimary,
    textSecondary: AppPalette.darkTextSecondary,
    textMuted: AppPalette.darkTextMuted,
  );

  static const AppSemanticColors highContrastLight = AppSemanticColors(
    canvas: AppPalette.lightSurface,
    surface: AppPalette.lightSurface,
    surfaceSubtle: AppPalette.lightSurfaceSubtle,
    surfaceElevated: AppPalette.lightSurface,
    border: AppPalette.lightControlBorder,
    controlBorder: AppPalette.lightTextPrimary,
    primary: AppPalette.lightPrimary,
    onPrimary: AppPalette.lightOnPrimary,
    accent: AppPalette.lightAccent,
    accentTeal: AppPalette.lightAccentTeal,
    accentSoft: AppPalette.lightAccentSoft,
    accentSoftBorder: AppPalette.lightAccent,
    loyalty: AppPalette.lightLoyalty,
    loyaltySoft: AppPalette.lightLoyaltySoft,
    loyaltyBorder: AppPalette.lightLoyalty,
    success: AppPalette.lightSuccess,
    successSoft: AppPalette.lightSuccessSoft,
    successBorder: AppPalette.lightSuccess,
    danger: AppPalette.lightDanger,
    onDanger: AppPalette.lightOnDanger,
    dangerSoft: AppPalette.lightDangerSoft,
    dangerBorder: AppPalette.lightDanger,
    neutralBorder: AppPalette.lightControlBorder,
    textPrimary: AppPalette.lightTextPrimary,
    textSecondary: AppPalette.lightTextPrimary,
    textMuted: AppPalette.lightTextSecondary,
  );

  static const AppSemanticColors highContrastDark = AppSemanticColors(
    canvas: AppPalette.darkCanvas,
    surface: AppPalette.darkSurface,
    surfaceSubtle: AppPalette.darkSurfaceSubtle,
    surfaceElevated: AppPalette.darkSurfaceElevated,
    border: AppPalette.darkControlBorder,
    controlBorder: AppPalette.darkTextSecondary,
    primary: AppPalette.darkPrimary,
    onPrimary: AppPalette.darkOnPrimary,
    accent: AppPalette.darkAccent,
    accentTeal: AppPalette.darkAccentTeal,
    accentSoft: AppPalette.darkAccentSoft,
    accentSoftBorder: AppPalette.darkAccent,
    loyalty: AppPalette.darkLoyalty,
    loyaltySoft: AppPalette.darkLoyaltySoft,
    loyaltyBorder: AppPalette.darkLoyalty,
    success: AppPalette.darkSuccess,
    successSoft: AppPalette.darkSuccessSoft,
    successBorder: AppPalette.darkSuccess,
    danger: AppPalette.darkDanger,
    onDanger: AppPalette.darkOnDanger,
    dangerSoft: AppPalette.darkDangerSoft,
    dangerBorder: AppPalette.darkDanger,
    neutralBorder: AppPalette.darkControlBorder,
    textPrimary: AppPalette.darkTextPrimary,
    textSecondary: AppPalette.darkTextPrimary,
    textMuted: AppPalette.darkTextSecondary,
  );

  @override
  AppSemanticColors copyWith({
    Color? canvas,
    Color? surface,
    Color? surfaceSubtle,
    Color? surfaceElevated,
    Color? border,
    Color? controlBorder,
    Color? primary,
    Color? onPrimary,
    Color? accent,
    Color? accentTeal,
    Color? accentSoft,
    Color? accentSoftBorder,
    Color? loyalty,
    Color? loyaltySoft,
    Color? loyaltyBorder,
    Color? success,
    Color? successSoft,
    Color? successBorder,
    Color? danger,
    Color? onDanger,
    Color? dangerSoft,
    Color? dangerBorder,
    Color? neutralBorder,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
  }) {
    return AppSemanticColors(
      canvas: canvas ?? this.canvas,
      surface: surface ?? this.surface,
      surfaceSubtle: surfaceSubtle ?? this.surfaceSubtle,
      surfaceElevated: surfaceElevated ?? this.surfaceElevated,
      border: border ?? this.border,
      controlBorder: controlBorder ?? this.controlBorder,
      primary: primary ?? this.primary,
      onPrimary: onPrimary ?? this.onPrimary,
      accent: accent ?? this.accent,
      accentTeal: accentTeal ?? this.accentTeal,
      accentSoft: accentSoft ?? this.accentSoft,
      accentSoftBorder: accentSoftBorder ?? this.accentSoftBorder,
      loyalty: loyalty ?? this.loyalty,
      loyaltySoft: loyaltySoft ?? this.loyaltySoft,
      loyaltyBorder: loyaltyBorder ?? this.loyaltyBorder,
      success: success ?? this.success,
      successSoft: successSoft ?? this.successSoft,
      successBorder: successBorder ?? this.successBorder,
      danger: danger ?? this.danger,
      onDanger: onDanger ?? this.onDanger,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      dangerBorder: dangerBorder ?? this.dangerBorder,
      neutralBorder: neutralBorder ?? this.neutralBorder,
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
      surfaceElevated: Color.lerp(surfaceElevated, other.surfaceElevated, t)!,
      border: Color.lerp(border, other.border, t)!,
      controlBorder: Color.lerp(controlBorder, other.controlBorder, t)!,
      primary: Color.lerp(primary, other.primary, t)!,
      onPrimary: Color.lerp(onPrimary, other.onPrimary, t)!,
      accent: Color.lerp(accent, other.accent, t)!,
      accentTeal: Color.lerp(accentTeal, other.accentTeal, t)!,
      accentSoft: Color.lerp(accentSoft, other.accentSoft, t)!,
      accentSoftBorder: Color.lerp(accentSoftBorder, other.accentSoftBorder, t)!,
      loyalty: Color.lerp(loyalty, other.loyalty, t)!,
      loyaltySoft: Color.lerp(loyaltySoft, other.loyaltySoft, t)!,
      loyaltyBorder: Color.lerp(loyaltyBorder, other.loyaltyBorder, t)!,
      success: Color.lerp(success, other.success, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      successBorder: Color.lerp(successBorder, other.successBorder, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      onDanger: Color.lerp(onDanger, other.onDanger, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      dangerBorder: Color.lerp(dangerBorder, other.dangerBorder, t)!,
      neutralBorder: Color.lerp(neutralBorder, other.neutralBorder, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
    );
  }
}

@immutable
class AppMaterialTokens extends ThemeExtension<AppMaterialTokens> {
  const AppMaterialTokens({
    required this.chromeBg,
    required this.chromeBorder,
    required this.chromeSpecular,
    required this.chromeBlurSigma,
    required this.floatingBg,
    required this.floatingBorder,
    required this.floatingSpecular,
    required this.floatingBlurSigma,
    required this.overlayBg,
    required this.overlayBorder,
    required this.overlaySpecular,
    required this.overlayBlurSigma,
    required this.scrimBg,
    required this.reduceTransparency,
  });

  final Color chromeBg;
  final Color chromeBorder;
  final Color chromeSpecular;
  final double chromeBlurSigma;
  final Color floatingBg;
  final Color floatingBorder;
  final Color floatingSpecular;
  final double floatingBlurSigma;
  final Color overlayBg;
  final Color overlayBorder;
  final Color overlaySpecular;
  final double overlayBlurSigma;
  final Color scrimBg;
  final bool reduceTransparency;

  static const AppMaterialTokens light = AppMaterialTokens(
    chromeBg: GeneratedDesignTokens.lightMistChromeBg,
    chromeBorder: GeneratedDesignTokens.lightMistChromeBorder,
    chromeSpecular: GeneratedDesignTokens.lightMistChromeSpecular,
    chromeBlurSigma: GeneratedDesignTokens.mistBlurChromeSigma,
    floatingBg: GeneratedDesignTokens.lightMistFloatingBg,
    floatingBorder: GeneratedDesignTokens.lightMistFloatingBorder,
    floatingSpecular: GeneratedDesignTokens.lightMistFloatingSpecular,
    floatingBlurSigma: GeneratedDesignTokens.mistBlurFloatingSigma,
    overlayBg: GeneratedDesignTokens.lightMistOverlayBg,
    overlayBorder: GeneratedDesignTokens.lightMistOverlayBorder,
    overlaySpecular: GeneratedDesignTokens.lightMistOverlaySpecular,
    overlayBlurSigma: GeneratedDesignTokens.mistBlurOverlaySigma,
    scrimBg: GeneratedDesignTokens.lightMistScrimBg,
    reduceTransparency: false,
  );

  static const AppMaterialTokens dark = AppMaterialTokens(
    chromeBg: GeneratedDesignTokens.darkMistChromeBg,
    chromeBorder: GeneratedDesignTokens.darkMistChromeBorder,
    chromeSpecular: GeneratedDesignTokens.darkMistChromeSpecular,
    chromeBlurSigma: GeneratedDesignTokens.mistBlurChromeSigma,
    floatingBg: GeneratedDesignTokens.darkMistFloatingBg,
    floatingBorder: GeneratedDesignTokens.darkMistFloatingBorder,
    floatingSpecular: GeneratedDesignTokens.darkMistFloatingSpecular,
    floatingBlurSigma: GeneratedDesignTokens.mistBlurFloatingSigma,
    overlayBg: GeneratedDesignTokens.darkMistOverlayBg,
    overlayBorder: GeneratedDesignTokens.darkMistOverlayBorder,
    overlaySpecular: GeneratedDesignTokens.darkMistOverlaySpecular,
    overlayBlurSigma: GeneratedDesignTokens.mistBlurOverlaySigma,
    scrimBg: GeneratedDesignTokens.darkMistScrimBg,
    reduceTransparency: false,
  );

  static const AppMaterialTokens highContrastLight = AppMaterialTokens(
    chromeBg: GeneratedDesignTokens.lightSurface,
    chromeBorder: GeneratedDesignTokens.lightControlBorder,
    chromeSpecular: GeneratedDesignTokens.lightSurface,
    chromeBlurSigma: 0,
    floatingBg: GeneratedDesignTokens.lightSurface,
    floatingBorder: GeneratedDesignTokens.lightTextPrimary,
    floatingSpecular: GeneratedDesignTokens.lightSurface,
    floatingBlurSigma: 0,
    overlayBg: GeneratedDesignTokens.lightSurface,
    overlayBorder: GeneratedDesignTokens.lightTextPrimary,
    overlaySpecular: GeneratedDesignTokens.lightSurface,
    overlayBlurSigma: 0,
    scrimBg: GeneratedDesignTokens.lightMistScrimBg,
    reduceTransparency: true,
  );

  static const AppMaterialTokens highContrastDark = AppMaterialTokens(
    chromeBg: GeneratedDesignTokens.darkSurface,
    chromeBorder: GeneratedDesignTokens.darkControlBorder,
    chromeSpecular: GeneratedDesignTokens.darkSurface,
    chromeBlurSigma: 0,
    floatingBg: GeneratedDesignTokens.darkSurfaceElevated,
    floatingBorder: GeneratedDesignTokens.darkTextSecondary,
    floatingSpecular: GeneratedDesignTokens.darkSurfaceElevated,
    floatingBlurSigma: 0,
    overlayBg: GeneratedDesignTokens.darkSurfaceElevated,
    overlayBorder: GeneratedDesignTokens.darkTextSecondary,
    overlaySpecular: GeneratedDesignTokens.darkSurfaceElevated,
    overlayBlurSigma: 0,
    scrimBg: GeneratedDesignTokens.darkMistScrimBg,
    reduceTransparency: true,
  );

  @override
  AppMaterialTokens copyWith({
    Color? chromeBg,
    Color? chromeBorder,
    Color? chromeSpecular,
    double? chromeBlurSigma,
    Color? floatingBg,
    Color? floatingBorder,
    Color? floatingSpecular,
    double? floatingBlurSigma,
    Color? overlayBg,
    Color? overlayBorder,
    Color? overlaySpecular,
    double? overlayBlurSigma,
    Color? scrimBg,
    bool? reduceTransparency,
  }) {
    return AppMaterialTokens(
      chromeBg: chromeBg ?? this.chromeBg,
      chromeBorder: chromeBorder ?? this.chromeBorder,
      chromeSpecular: chromeSpecular ?? this.chromeSpecular,
      chromeBlurSigma: chromeBlurSigma ?? this.chromeBlurSigma,
      floatingBg: floatingBg ?? this.floatingBg,
      floatingBorder: floatingBorder ?? this.floatingBorder,
      floatingSpecular: floatingSpecular ?? this.floatingSpecular,
      floatingBlurSigma: floatingBlurSigma ?? this.floatingBlurSigma,
      overlayBg: overlayBg ?? this.overlayBg,
      overlayBorder: overlayBorder ?? this.overlayBorder,
      overlaySpecular: overlaySpecular ?? this.overlaySpecular,
      overlayBlurSigma: overlayBlurSigma ?? this.overlayBlurSigma,
      scrimBg: scrimBg ?? this.scrimBg,
      reduceTransparency: reduceTransparency ?? this.reduceTransparency,
    );
  }

  @override
  AppMaterialTokens lerp(covariant ThemeExtension<AppMaterialTokens>? other, double t) {
    if (other is! AppMaterialTokens) return this;
    return AppMaterialTokens(
      chromeBg: Color.lerp(chromeBg, other.chromeBg, t)!,
      chromeBorder: Color.lerp(chromeBorder, other.chromeBorder, t)!,
      chromeSpecular: Color.lerp(chromeSpecular, other.chromeSpecular, t)!,
      chromeBlurSigma: t < 0.5 ? chromeBlurSigma : other.chromeBlurSigma,
      floatingBg: Color.lerp(floatingBg, other.floatingBg, t)!,
      floatingBorder: Color.lerp(floatingBorder, other.floatingBorder, t)!,
      floatingSpecular: Color.lerp(floatingSpecular, other.floatingSpecular, t)!,
      floatingBlurSigma: t < 0.5 ? floatingBlurSigma : other.floatingBlurSigma,
      overlayBg: Color.lerp(overlayBg, other.overlayBg, t)!,
      overlayBorder: Color.lerp(overlayBorder, other.overlayBorder, t)!,
      overlaySpecular: Color.lerp(overlaySpecular, other.overlaySpecular, t)!,
      overlayBlurSigma: t < 0.5 ? overlayBlurSigma : other.overlayBlurSigma,
      scrimBg: Color.lerp(scrimBg, other.scrimBg, t)!,
      reduceTransparency: t < 0.5 ? reduceTransparency : other.reduceTransparency,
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
