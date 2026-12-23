import 'package:material_ui/material_ui.dart';

/// Standalone mobile-owned design tokens for the Retail ERP Flutter Customer App
/// (`ADR-0023` — Clean Native Material 3 Baseline, decoupled from Web Liquid Mist
/// and `packages/design-tokens`).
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
  static const double xs = 6;
  static const double sm = 10;
  static const double md = 14;
  static const double lg = 18;
  static const double xl = 24;
  static const double xxl = 28;
  static const double pill = 9999;
  static const double circle = 9999;

  static const double checkbox = xs;
  static const double metricIcon = sm;
  static const double control = md;
  static const double button = pill;
  static const double search = pill;
  static const double card = lg;
  static const double dialog = xl;
  static const double sheet = xxl;
  static const double badge = pill;

  static const OutlinedBorder circleShape = CircleBorder();
  static const OutlinedBorder pillShape = StadiumBorder();
}

enum AppBreakpointTier { compact, sm, md, lg, wide }

abstract final class AppBreakpoints {
  static const double sm = 640;
  static const double md = 768;
  static const double lg = 1024;
  static const double xl = 1280;
  static const double wide = 1440;

  static AppBreakpointTier tierForWidth(double width) {
    if (width >= wide) return AppBreakpointTier.wide;
    if (width >= lg) return AppBreakpointTier.lg;
    if (width >= md) return AppBreakpointTier.md;
    if (width >= sm) return AppBreakpointTier.sm;
    return AppBreakpointTier.compact;
  }

  static bool isCompact(double width) => width < sm;
  static bool isTabletOrWider(double width) => width >= md;
  static bool isDesktopOrWider(double width) => width >= lg;
}

abstract final class AppTouchTarget {
  static const double minSize = 48;
}

abstract final class AppMotion {
  static const Duration instant = Duration.zero;
  static const Duration micro = Duration(milliseconds: 120);
  static const Duration fast = Duration(milliseconds: 160);
  static const Duration feedback = Duration(milliseconds: 180);
  static const Duration normal = Duration(milliseconds: 200);
  static const Duration moderate = Duration(milliseconds: 240);
  static const Duration page = Duration(milliseconds: 260);
  static const Duration slow = Duration(milliseconds: 240);

  static const Curve curveStandard = Cubic(0.2, 0, 0, 1);
  static const Curve curveEnter = Cubic(0, 0, 0.2, 1);
  static const Curve curveExit = Cubic(0.4, 0, 1, 1);
  static const Curve curveLinear = Curves.linear;

  static const double distanceMicro = 2;
  static const double distanceSm = 4;
  static const double distanceMd = 8;

  static const double scalePress = 0.985;
  static const double scaleEnter = 0.98;

  /// Returns `true` when the platform Reduce Motion preference is active
  /// (`UIAccessibility.isReduceMotionEnabled` on iOS, animator scale `0` on Android).
  static bool shouldReduceMotion(BuildContext context) =>
      MediaQuery.maybeDisableAnimationsOf(context) ?? false;

  /// Resolves [base] duration to [instant] (`Duration.zero`) under reduced motion.
  static Duration duration(BuildContext context, Duration base) =>
      shouldReduceMotion(context) ? instant : base;

  /// Resolves [base] easing curve to [curveLinear] under reduced motion.
  static Curve curve(BuildContext context, [Curve base = curveStandard]) =>
      shouldReduceMotion(context) ? curveLinear : base;

  /// Resolves modal bottom-sheet animation timing (`moderate` enter / `fast` exit),
  /// collapsing to `AnimationStyle.noAnimation` when reduced motion is enabled.
  static AnimationStyle sheetAnimationStyle(BuildContext context) => shouldReduceMotion(context)
      ? AnimationStyle.noAnimation
      : const AnimationStyle(duration: moderate, reverseDuration: fast);
}

abstract final class AppPalette {
  // Light tokens — Clean opaque neutral surfaces + Duwun Star Royal Indigo (#2D43D6)
  static const Color lightCanvas = Color(0xFFF8F9FC);
  static const Color lightSurface = Color(0xFFFFFFFF);
  static const Color lightSurfaceSubtle = Color(0xFFF2F4F9);
  static const Color lightSurfaceElevated = Color(0xFFFFFFFF);
  static const Color lightSegmentSelectedBg = Color(0xFFFFFFFF);
  static const Color lightBorder = Color(0xFFDADDE8);
  static const Color lightControlBorder = Color(0xFF6C768D);
  static const Color lightPrimary = Color(0xFF2D43D6);
  static const Color lightOnPrimary = Color(0xFFFFFFFF);
  static const Color lightAccent = Color(0xFF2D43D6);
  static const Color lightAccentTeal = Color(0xFF2A97A6);
  static const Color lightAccentSoft = Color(0xFFEEF1FF);
  static const Color lightAccentSoftBorder = Color(0xFFC5D0FA);
  static const Color lightLoyalty = Color(0xFFC93400);
  static const Color lightLoyaltySoft = Color(0xFFFFF4E5);
  static const Color lightLoyaltyBorder = Color(0xFFFFCC80);
  static const Color lightWarning = Color(0xFFC93400);
  static const Color lightWarningSoft = Color(0xFFFFF4E5);
  static const Color lightWarningBorder = Color(0xFFFFCC80);
  static const Color lightSuccess = Color(0xFF16793A);
  static const Color lightSuccessSoft = Color(0xFFEAF9EE);
  static const Color lightSuccessBorder = Color(0xFFA3E6B4);
  static const Color lightDanger = Color(0xFFD70015);
  static const Color lightDangerSolid = Color(0xFFD70015);
  static const Color lightOnDanger = Color(0xFFFFFFFF);
  static const Color lightDangerSoft = Color(0xFFFFECEB);
  static const Color lightDangerBorder = Color(0xFFFFB3AE);
  static const Color lightNeutralBorder = Color(0xFFDADDE8);
  static const Color lightTextPrimary = Color(0xFF0D1B31);
  static const Color lightTextSecondary = Color(0xFF283347);
  static const Color lightTextMuted = Color(0xFF58637A);
  static const Color lightScrim = Color(0x730D1B31);
  static const Color lightIconSuccess = Color(0xFF34C759);
  static const Color lightIconWarning = Color(0xFFFF9500);
  static const Color lightIconDanger = Color(0xFFFF3B30);
  static const Color lightIconInfo = Color(0xFF007AFF);
  static const Color lightIconTeal = Color(0xFF007AFF);
  static const Color lightIconPurple = Color(0xFFFF9500);
  static const Color hcLightIconSuccess = Color(0xFF16793A);
  static const Color hcLightIconWarning = Color(0xFFC93400);
  static const Color hcLightIconDanger = Color(0xFFD70015);
  static const Color hcLightIconInfo = Color(0xFF0040DD);
  static const Color hcLightIconTeal = Color(0xFF0040DD);
  static const Color hcLightIconPurple = Color(0xFFC93400);

  // Dark tokens — Neutral True Dark elevation + Periwinkle Sky accent
  static const Color darkCanvas = Color(0xFF09090B);
  static const Color darkSurface = Color(0xFF18181B);
  static const Color darkSurfaceSubtle = Color(0xFF202024);
  static const Color darkSurfaceElevated = Color(0xFF252529);
  static const Color darkSegmentSelectedBg = Color(0xFF2A2A30);
  static const Color darkBorder = Color(0xFF303036);
  static const Color darkControlBorder = Color(0xFF6B6B75);
  static const Color darkPrimary = Color(0xFF2D43D6);
  static const Color darkOnPrimary = Color(0xFFFFFFFF);
  static const Color darkAccent = Color(0xFF8AB4FF);
  static const Color darkAccentTeal = Color(0xFF3CC2CC);
  static const Color darkAccentSoft = Color(0xFF161D31);
  static const Color darkAccentSoftBorder = Color(0xFF2D3D66);
  static const Color darkLoyalty = Color(0xFFFF9F0A);
  static const Color darkLoyaltySoft = Color(0xFF291A06);
  static const Color darkLoyaltyBorder = Color(0xFF78490A);
  static const Color darkWarning = Color(0xFFFF9F0A);
  static const Color darkWarningSoft = Color(0xFF291A06);
  static const Color darkWarningBorder = Color(0xFF78490A);
  static const Color darkSuccess = Color(0xFF30D158);
  static const Color darkSuccessSoft = Color(0xFF0F2615);
  static const Color darkSuccessBorder = Color(0xFF1D5E32);
  static const Color darkDanger = Color(0xFFFF453A);
  static const Color darkDangerSolid = Color(0xFFD70015);
  static const Color darkOnDanger = Color(0xFFFFFFFF);
  static const Color darkDangerSoft = Color(0xFF291110);
  static const Color darkDangerBorder = Color(0xFF7A2024);
  static const Color darkNeutralBorder = Color(0xFF3A3A42);
  static const Color darkTextPrimary = Color(0xFFFAFAFA);
  static const Color darkTextSecondary = Color(0xFFC4C4CC);
  static const Color darkTextMuted = Color(0xFF9A9AA4);
  static const Color darkScrim = Color(0xAD09090B);
  static const Color darkIconSuccess = Color(0xFF30D158);
  static const Color darkIconWarning = Color(0xFFFF9F0A);
  static const Color darkIconDanger = Color(0xFFFF453A);
  static const Color darkIconInfo = Color(0xFF0A84FF);
  static const Color darkIconTeal = Color(0xFF0A84FF);
  static const Color darkIconPurple = Color(0xFFFF9F0A);
  static const Color hcDarkIconSuccess = Color(0xFF30DB5B);
  static const Color hcDarkIconWarning = Color(0xFFFFB340);
  static const Color hcDarkIconDanger = Color(0xFFFF6961);
  static const Color hcDarkIconInfo = Color(0xFF409CFF);
  static const Color hcDarkIconTeal = Color(0xFF409CFF);
  static const Color hcDarkIconPurple = Color(0xFFFFB340);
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
    required this.warning,
    required this.warningSoft,
    required this.warningBorder,
    required this.success,
    required this.successSoft,
    required this.successBorder,
    required this.danger,
    required this.dangerSolid,
    required this.onDanger,
    required this.dangerSoft,
    required this.dangerBorder,
    required this.neutralBorder,
    required this.textPrimary,
    required this.textSecondary,
    required this.textMuted,
    required this.iconSuccess,
    required this.iconWarning,
    required this.iconDanger,
    required this.iconInfo,
    required this.iconTeal,
    required this.iconPurple,
    this.isHighContrast = false,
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
  final Color warning;
  final Color warningSoft;
  final Color warningBorder;
  final Color success;
  final Color successSoft;
  final Color successBorder;
  final Color danger;
  final Color dangerSolid;
  final Color onDanger;
  final Color dangerSoft;
  final Color dangerBorder;
  final Color neutralBorder;
  final Color textPrimary;
  final Color textSecondary;
  final Color textMuted;
  final Color iconSuccess;
  final Color iconWarning;
  final Color iconDanger;
  final Color iconInfo;
  final Color iconTeal;
  final Color iconPurple;
  final bool isHighContrast;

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
    warning: AppPalette.lightWarning,
    warningSoft: AppPalette.lightWarningSoft,
    warningBorder: AppPalette.lightWarningBorder,
    success: AppPalette.lightSuccess,
    successSoft: AppPalette.lightSuccessSoft,
    successBorder: AppPalette.lightSuccessBorder,
    danger: AppPalette.lightDanger,
    dangerSolid: AppPalette.lightDangerSolid,
    onDanger: AppPalette.lightOnDanger,
    dangerSoft: AppPalette.lightDangerSoft,
    dangerBorder: AppPalette.lightDangerBorder,
    neutralBorder: AppPalette.lightNeutralBorder,
    textPrimary: AppPalette.lightTextPrimary,
    textSecondary: AppPalette.lightTextSecondary,
    textMuted: AppPalette.lightTextMuted,
    iconSuccess: AppPalette.lightIconSuccess,
    iconWarning: AppPalette.lightIconWarning,
    iconDanger: AppPalette.lightIconDanger,
    iconInfo: AppPalette.lightIconInfo,
    iconTeal: AppPalette.lightIconTeal,
    iconPurple: AppPalette.lightIconPurple,
    isHighContrast: false,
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
    warning: AppPalette.darkWarning,
    warningSoft: AppPalette.darkWarningSoft,
    warningBorder: AppPalette.darkWarningBorder,
    success: AppPalette.darkSuccess,
    successSoft: AppPalette.darkSuccessSoft,
    successBorder: AppPalette.darkSuccessBorder,
    danger: AppPalette.darkDanger,
    dangerSolid: AppPalette.darkDangerSolid,
    onDanger: AppPalette.darkOnDanger,
    dangerSoft: AppPalette.darkDangerSoft,
    dangerBorder: AppPalette.darkDangerBorder,
    neutralBorder: AppPalette.darkNeutralBorder,
    textPrimary: AppPalette.darkTextPrimary,
    textSecondary: AppPalette.darkTextSecondary,
    textMuted: AppPalette.darkTextMuted,
    iconSuccess: AppPalette.darkIconSuccess,
    iconWarning: AppPalette.darkIconWarning,
    iconDanger: AppPalette.darkIconDanger,
    iconInfo: AppPalette.darkIconInfo,
    iconTeal: AppPalette.darkIconTeal,
    iconPurple: AppPalette.darkIconPurple,
    isHighContrast: false,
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
    warning: AppPalette.lightWarning,
    warningSoft: AppPalette.lightWarningSoft,
    warningBorder: AppPalette.lightWarning,
    success: AppPalette.lightSuccess,
    successSoft: AppPalette.lightSuccessSoft,
    successBorder: AppPalette.lightSuccess,
    danger: AppPalette.lightDanger,
    dangerSolid: AppPalette.lightDangerSolid,
    onDanger: AppPalette.lightOnDanger,
    dangerSoft: AppPalette.lightDangerSoft,
    dangerBorder: AppPalette.lightDanger,
    neutralBorder: AppPalette.lightControlBorder,
    textPrimary: AppPalette.lightTextPrimary,
    textSecondary: AppPalette.lightTextPrimary,
    textMuted: AppPalette.lightTextSecondary,
    iconSuccess: AppPalette.hcLightIconSuccess,
    iconWarning: AppPalette.hcLightIconWarning,
    iconDanger: AppPalette.hcLightIconDanger,
    iconInfo: AppPalette.hcLightIconInfo,
    iconTeal: AppPalette.hcLightIconTeal,
    iconPurple: AppPalette.hcLightIconPurple,
    isHighContrast: true,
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
    warning: AppPalette.darkWarning,
    warningSoft: AppPalette.darkWarningSoft,
    warningBorder: AppPalette.darkWarning,
    success: AppPalette.darkSuccess,
    successSoft: AppPalette.darkSuccessSoft,
    successBorder: AppPalette.darkSuccess,
    danger: AppPalette.darkDanger,
    dangerSolid: AppPalette.darkDangerSolid,
    onDanger: AppPalette.darkOnDanger,
    dangerSoft: AppPalette.darkDangerSoft,
    dangerBorder: AppPalette.darkDanger,
    neutralBorder: AppPalette.darkControlBorder,
    textPrimary: AppPalette.darkTextPrimary,
    textSecondary: AppPalette.darkTextPrimary,
    textMuted: AppPalette.darkTextSecondary,
    iconSuccess: AppPalette.hcDarkIconSuccess,
    iconWarning: AppPalette.hcDarkIconWarning,
    iconDanger: AppPalette.hcDarkIconDanger,
    iconInfo: AppPalette.hcDarkIconInfo,
    iconTeal: AppPalette.hcDarkIconTeal,
    iconPurple: AppPalette.hcDarkIconPurple,
    isHighContrast: true,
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
    Color? warning,
    Color? warningSoft,
    Color? warningBorder,
    Color? success,
    Color? successSoft,
    Color? successBorder,
    Color? danger,
    Color? dangerSolid,
    Color? onDanger,
    Color? dangerSoft,
    Color? dangerBorder,
    Color? neutralBorder,
    Color? textPrimary,
    Color? textSecondary,
    Color? textMuted,
    Color? iconSuccess,
    Color? iconWarning,
    Color? iconDanger,
    Color? iconInfo,
    Color? iconTeal,
    Color? iconPurple,
    bool? isHighContrast,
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
      warning: warning ?? this.warning,
      warningSoft: warningSoft ?? this.warningSoft,
      warningBorder: warningBorder ?? this.warningBorder,
      success: success ?? this.success,
      successSoft: successSoft ?? this.successSoft,
      successBorder: successBorder ?? this.successBorder,
      danger: danger ?? this.danger,
      dangerSolid: dangerSolid ?? this.dangerSolid,
      onDanger: onDanger ?? this.onDanger,
      dangerSoft: dangerSoft ?? this.dangerSoft,
      dangerBorder: dangerBorder ?? this.dangerBorder,
      neutralBorder: neutralBorder ?? this.neutralBorder,
      textPrimary: textPrimary ?? this.textPrimary,
      textSecondary: textSecondary ?? this.textSecondary,
      textMuted: textMuted ?? this.textMuted,
      iconSuccess: iconSuccess ?? this.iconSuccess,
      iconWarning: iconWarning ?? this.iconWarning,
      iconDanger: iconDanger ?? this.iconDanger,
      iconInfo: iconInfo ?? this.iconInfo,
      iconTeal: iconTeal ?? this.iconTeal,
      iconPurple: iconPurple ?? this.iconPurple,
      isHighContrast: isHighContrast ?? this.isHighContrast,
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
      warning: Color.lerp(warning, other.warning, t)!,
      warningSoft: Color.lerp(warningSoft, other.warningSoft, t)!,
      warningBorder: Color.lerp(warningBorder, other.warningBorder, t)!,
      success: Color.lerp(success, other.success, t)!,
      successSoft: Color.lerp(successSoft, other.successSoft, t)!,
      successBorder: Color.lerp(successBorder, other.successBorder, t)!,
      danger: Color.lerp(danger, other.danger, t)!,
      dangerSolid: Color.lerp(dangerSolid, other.dangerSolid, t)!,
      onDanger: Color.lerp(onDanger, other.onDanger, t)!,
      dangerSoft: Color.lerp(dangerSoft, other.dangerSoft, t)!,
      dangerBorder: Color.lerp(dangerBorder, other.dangerBorder, t)!,
      neutralBorder: Color.lerp(neutralBorder, other.neutralBorder, t)!,
      textPrimary: Color.lerp(textPrimary, other.textPrimary, t)!,
      textSecondary: Color.lerp(textSecondary, other.textSecondary, t)!,
      textMuted: Color.lerp(textMuted, other.textMuted, t)!,
      iconSuccess: Color.lerp(iconSuccess, other.iconSuccess, t)!,
      iconWarning: Color.lerp(iconWarning, other.iconWarning, t)!,
      iconDanger: Color.lerp(iconDanger, other.iconDanger, t)!,
      iconInfo: Color.lerp(iconInfo, other.iconInfo, t)!,
      iconTeal: Color.lerp(iconTeal, other.iconTeal, t)!,
      iconPurple: Color.lerp(iconPurple, other.iconPurple, t)!,
      isHighContrast: t < 0.5 ? isHighContrast : other.isHighContrast,
    );
  }
}

abstract final class AppTypography {
  static const String latinFontFamily = 'Inter';
  static const String myanmarFontFamily = 'NotoSansMyanmar';
  static const List<FontFeature> tabularFeatures = <FontFeature>[FontFeature.tabularFigures()];
  static const List<String> myanmarFontFallback = <String>[
    myanmarFontFamily,
    'Noto Sans Myanmar',
    'Pyidaungsu',
    'Myanmar Sangam MN',
  ];
  static const double myanmarLineHeight = 1.6;

  /// Enforces relaxed Myanmar line height (`>= 1.6`), zero letter-spacing, and Myanmar Unicode
  /// font fallback so stacked Burmese consonants, pre-base vowels, and diacritics never clip.
  static TextStyle withMyanmarSafety(TextStyle style, {bool forceLineHeight = true}) {
    final double? currentHeight = style.height;
    final double? safeHeight =
        forceLineHeight && (currentHeight == null || currentHeight < myanmarLineHeight)
        ? myanmarLineHeight
        : currentHeight;
    return style.copyWith(
      fontFamily: style.fontFamily ?? latinFontFamily,
      height: safeHeight,
      letterSpacing: forceLineHeight ? 0 : style.letterSpacing,
      fontFamilyFallback: myanmarFontFallback,
    );
  }

  static TextStyle _role({
    required Color color,
    required double fontSize,
    required double lineHeight,
    required double roleMyLineHeight,
    required FontWeight fontWeight,
    required double letterSpacing,
    required bool tabular,
    required bool myanmar,
  }) {
    final double safeMyHeight = roleMyLineHeight >= myanmarLineHeight
        ? roleMyLineHeight
        : myanmarLineHeight;
    return TextStyle(
      fontFamily: latinFontFamily,
      fontFamilyFallback: myanmarFontFallback,
      fontSize: fontSize,
      height: myanmar ? safeMyHeight : lineHeight / fontSize,
      fontWeight: fontWeight,
      letterSpacing: myanmar ? 0 : letterSpacing,
      color: color,
      fontFeatures: tabular ? tabularFeatures : null,
    );
  }

  static TextStyle displayHero(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 24,
    lineHeight: 30,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.5,
    tabular: true,
    myanmar: myanmar,
  );

  static TextStyle pageTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 20,
    lineHeight: 26,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.3,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle sectionTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 15,
    lineHeight: 20,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.1,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle subsectionTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 14,
    lineHeight: 20,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: -0.05,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle bodyLarge(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 15,
    lineHeight: 22,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle body(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 13.5,
    lineHeight: 18,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle bodyStrong(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 13.5,
    lineHeight: 18,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: 0,
    tabular: true,
    myanmar: myanmar,
  );

  static TextStyle label(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 12,
    lineHeight: 16,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.15,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle caption(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 12,
    lineHeight: 16,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.05,
    tabular: true,
    myanmar: myanmar,
  );

  static TextStyle helperText(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 12,
    lineHeight: 17,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w400,
    letterSpacing: 0.05,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle financialAmount(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 16,
    lineHeight: 22,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w700,
    letterSpacing: -0.2,
    tabular: true,
    myanmar: myanmar,
  );

  static TextStyle tableHeader(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 12,
    lineHeight: 16,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.2,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle tableCell(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 13,
    lineHeight: 18,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w400,
    letterSpacing: 0,
    tabular: true,
    myanmar: myanmar,
  );

  static TextStyle navigationLabel(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 13,
    lineHeight: 17,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w500,
    letterSpacing: 0.05,
    tabular: false,
    myanmar: myanmar,
  );

  static TextStyle buttonLabel(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: 13,
    lineHeight: 18,
    roleMyLineHeight: 1.6,
    fontWeight: FontWeight.w600,
    letterSpacing: 0.05,
    tabular: false,
    myanmar: myanmar,
  );
}
