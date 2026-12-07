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

enum AppBreakpointTier { compact, sm, md, lg, wide }

abstract final class AppBreakpoints {
  static const double sm = GeneratedDesignTokens.breakpointSm;
  static const double md = GeneratedDesignTokens.breakpointMd;
  static const double lg = GeneratedDesignTokens.breakpointLg;
  static const double xl = GeneratedDesignTokens.breakpointXl;
  static const double wide = GeneratedDesignTokens.breakpointWide;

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
  static const double minSize = GeneratedDesignTokens.touchTargetMinSize;
}

abstract final class AppMotion {
  static const Duration instant = GeneratedDesignTokens.motionInstant;
  static const Duration micro = GeneratedDesignTokens.motionMicro;
  static const Duration fast = GeneratedDesignTokens.motionFast;
  static const Duration feedback = GeneratedDesignTokens.motionFeedback;
  static const Duration normal = GeneratedDesignTokens.motionNormal;
  static const Duration moderate = GeneratedDesignTokens.motionModerate;
  static const Duration page = GeneratedDesignTokens.motionPage;
  static const Duration slow = GeneratedDesignTokens.motionSlow;

  static const Curve curveStandard = GeneratedDesignTokens.easeStandard;
  static const Curve curveEnter = GeneratedDesignTokens.easeEnter;
  static const Curve curveExit = GeneratedDesignTokens.easeExit;
  static const Curve curveLinear = GeneratedDesignTokens.easeLinear;

  static const double distanceMicro = GeneratedDesignTokens.motionDistanceMicro;
  static const double distanceSm = GeneratedDesignTokens.motionDistanceSm;
  static const double distanceMd = GeneratedDesignTokens.motionDistanceMd;

  static const double scalePress = GeneratedDesignTokens.motionScalePress;
  static const double scaleEnter = GeneratedDesignTokens.motionScaleEnter;

  /// Returns `true` when the platform Reduce Motion preference is active
  /// (`UIAccessibility.isReduceMotionEnabled` on iOS, animator scale `0` on Android).
  static bool shouldReduceMotion(BuildContext context) => MediaQuery.disableAnimationsOf(context);

  /// Resolves [base] duration to [instant] (`Duration.zero`) under reduced motion.
  static Duration duration(BuildContext context, Duration base) =>
      shouldReduceMotion(context) ? instant : base;

  /// Resolves [base] curve to [curveLinear] under reduced motion.
  static Curve curve(BuildContext context, [Curve base = curveStandard]) =>
      shouldReduceMotion(context) ? curveLinear : base;

  /// Resolves Liquid Mist modal bottom-sheet animation timing (`moderate` enter / `fast` exit),
  /// collapsing to `AnimationStyle.noAnimation` when reduced motion is enabled.
  static AnimationStyle sheetAnimationStyle(BuildContext context) => shouldReduceMotion(context)
      ? AnimationStyle.noAnimation
      : const AnimationStyle(duration: moderate, reverseDuration: fast);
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
  static const Color lightWarning = GeneratedDesignTokens.lightWarning;
  static const Color lightWarningSoft = GeneratedDesignTokens.lightWarningSoft;
  static const Color lightWarningBorder = GeneratedDesignTokens.lightWarningBorder;
  static const Color lightSuccess = GeneratedDesignTokens.lightSuccess;
  static const Color lightSuccessSoft = GeneratedDesignTokens.lightSuccessSoft;
  static const Color lightSuccessBorder = GeneratedDesignTokens.lightSuccessBorder;
  static const Color lightDanger = GeneratedDesignTokens.lightDanger;
  static const Color lightDangerSolid = GeneratedDesignTokens.lightDangerSolid;
  static const Color lightOnDanger = GeneratedDesignTokens.lightOnDanger;
  static const Color lightDangerSoft = GeneratedDesignTokens.lightDangerSoft;
  static const Color lightDangerBorder = GeneratedDesignTokens.lightDangerBorder;
  static const Color lightNeutralBorder = GeneratedDesignTokens.lightNeutralBorder;
  static const Color lightTextPrimary = GeneratedDesignTokens.lightTextPrimary;
  static const Color lightTextSecondary = GeneratedDesignTokens.lightTextSecondary;
  static const Color lightTextMuted = GeneratedDesignTokens.lightTextMuted;
  static const Color lightIconSuccess = GeneratedDesignTokens.lightIconSuccess;
  static const Color lightIconWarning = GeneratedDesignTokens.lightIconWarning;
  static const Color lightIconDanger = GeneratedDesignTokens.lightIconDanger;
  static const Color lightIconInfo = GeneratedDesignTokens.lightIconInfo;
  static const Color lightIconTeal = GeneratedDesignTokens.lightIconTeal;
  static const Color lightIconPurple = GeneratedDesignTokens.lightIconPurple;
  static const Color hcLightIconSuccess = GeneratedDesignTokens.hcLightIconSuccess;
  static const Color hcLightIconWarning = GeneratedDesignTokens.hcLightIconWarning;
  static const Color hcLightIconDanger = GeneratedDesignTokens.hcLightIconDanger;
  static const Color hcLightIconInfo = GeneratedDesignTokens.hcLightIconInfo;
  static const Color hcLightIconTeal = GeneratedDesignTokens.hcLightIconTeal;
  static const Color hcLightIconPurple = GeneratedDesignTokens.hcLightIconPurple;

  // Dark tokens — Neutral True Dark elevation + Periwinkle Sky accent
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
  static const Color darkWarning = GeneratedDesignTokens.darkWarning;
  static const Color darkWarningSoft = GeneratedDesignTokens.darkWarningSoft;
  static const Color darkWarningBorder = GeneratedDesignTokens.darkWarningBorder;
  static const Color darkSuccess = GeneratedDesignTokens.darkSuccess;
  static const Color darkSuccessSoft = GeneratedDesignTokens.darkSuccessSoft;
  static const Color darkSuccessBorder = GeneratedDesignTokens.darkSuccessBorder;
  static const Color darkDanger = GeneratedDesignTokens.darkDanger;
  static const Color darkDangerSolid = GeneratedDesignTokens.darkDangerSolid;
  static const Color darkOnDanger = GeneratedDesignTokens.darkOnDanger;
  static const Color darkDangerSoft = GeneratedDesignTokens.darkDangerSoft;
  static const Color darkDangerBorder = GeneratedDesignTokens.darkDangerBorder;
  static const Color darkNeutralBorder = GeneratedDesignTokens.darkNeutralBorder;
  static const Color darkTextPrimary = GeneratedDesignTokens.darkTextPrimary;
  static const Color darkTextSecondary = GeneratedDesignTokens.darkTextSecondary;
  static const Color darkTextMuted = GeneratedDesignTokens.darkTextMuted;
  static const Color darkIconSuccess = GeneratedDesignTokens.darkIconSuccess;
  static const Color darkIconWarning = GeneratedDesignTokens.darkIconWarning;
  static const Color darkIconDanger = GeneratedDesignTokens.darkIconDanger;
  static const Color darkIconInfo = GeneratedDesignTokens.darkIconInfo;
  static const Color darkIconTeal = GeneratedDesignTokens.darkIconTeal;
  static const Color darkIconPurple = GeneratedDesignTokens.darkIconPurple;
  static const Color hcDarkIconSuccess = GeneratedDesignTokens.hcDarkIconSuccess;
  static const Color hcDarkIconWarning = GeneratedDesignTokens.hcDarkIconWarning;
  static const Color hcDarkIconDanger = GeneratedDesignTokens.hcDarkIconDanger;
  static const Color hcDarkIconInfo = GeneratedDesignTokens.hcDarkIconInfo;
  static const Color hcDarkIconTeal = GeneratedDesignTokens.hcDarkIconTeal;
  static const Color hcDarkIconPurple = GeneratedDesignTokens.hcDarkIconPurple;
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
  static const String latinFontFamily = GeneratedDesignTokens.latinFontFamily;
  static const List<FontFeature> tabularFeatures = <FontFeature>[FontFeature.tabularFigures()];
  static const List<String> myanmarFontFallback = <String>[
    GeneratedDesignTokens.myanmarFontFamily,
    'Noto Sans Myanmar',
    'Pyidaungsu',
    'Myanmar Sangam MN',
  ];
  static const double myanmarLineHeight = GeneratedDesignTokens.myanmarLineHeight;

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
    fontSize: GeneratedDesignTokens.typeDisplayHeroSize,
    lineHeight: GeneratedDesignTokens.typeDisplayHeroLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeDisplayHeroMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeDisplayHeroWeight,
    letterSpacing: GeneratedDesignTokens.typeDisplayHeroTracking,
    tabular: GeneratedDesignTokens.typeDisplayHeroTabular,
    myanmar: myanmar,
  );

  static TextStyle pageTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typePageTitleSize,
    lineHeight: GeneratedDesignTokens.typePageTitleLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typePageTitleMyLineHeight,
    fontWeight: GeneratedDesignTokens.typePageTitleWeight,
    letterSpacing: GeneratedDesignTokens.typePageTitleTracking,
    tabular: GeneratedDesignTokens.typePageTitleTabular,
    myanmar: myanmar,
  );

  static TextStyle sectionTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeSectionTitleSize,
    lineHeight: GeneratedDesignTokens.typeSectionTitleLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeSectionTitleMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeSectionTitleWeight,
    letterSpacing: GeneratedDesignTokens.typeSectionTitleTracking,
    tabular: GeneratedDesignTokens.typeSectionTitleTabular,
    myanmar: myanmar,
  );

  static TextStyle subsectionTitle(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeSubsectionTitleSize,
    lineHeight: GeneratedDesignTokens.typeSubsectionTitleLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeSubsectionTitleMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeSubsectionTitleWeight,
    letterSpacing: GeneratedDesignTokens.typeSubsectionTitleTracking,
    tabular: GeneratedDesignTokens.typeSubsectionTitleTabular,
    myanmar: myanmar,
  );

  static TextStyle bodyLarge(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeBodyLargeSize,
    lineHeight: GeneratedDesignTokens.typeBodyLargeLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeBodyLargeMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeBodyLargeWeight,
    letterSpacing: GeneratedDesignTokens.typeBodyLargeTracking,
    tabular: GeneratedDesignTokens.typeBodyLargeTabular,
    myanmar: myanmar,
  );

  static TextStyle body(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeBodySize,
    lineHeight: GeneratedDesignTokens.typeBodyLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeBodyMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeBodyWeight,
    letterSpacing: GeneratedDesignTokens.typeBodyTracking,
    tabular: GeneratedDesignTokens.typeBodyTabular,
    myanmar: myanmar,
  );

  static TextStyle bodyStrong(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeBodyStrongSize,
    lineHeight: GeneratedDesignTokens.typeBodyStrongLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeBodyStrongMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeBodyStrongWeight,
    letterSpacing: GeneratedDesignTokens.typeBodyStrongTracking,
    tabular: GeneratedDesignTokens.typeBodyStrongTabular,
    myanmar: myanmar,
  );

  static TextStyle label(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeLabelSize,
    lineHeight: GeneratedDesignTokens.typeLabelLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeLabelMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeLabelWeight,
    letterSpacing: GeneratedDesignTokens.typeLabelTracking,
    tabular: GeneratedDesignTokens.typeLabelTabular,
    myanmar: myanmar,
  );

  static TextStyle caption(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeCaptionSize,
    lineHeight: GeneratedDesignTokens.typeCaptionLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeCaptionMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeCaptionWeight,
    letterSpacing: GeneratedDesignTokens.typeCaptionTracking,
    tabular: GeneratedDesignTokens.typeCaptionTabular,
    myanmar: myanmar,
  );

  static TextStyle helperText(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeHelperTextSize,
    lineHeight: GeneratedDesignTokens.typeHelperTextLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeHelperTextMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeHelperTextWeight,
    letterSpacing: GeneratedDesignTokens.typeHelperTextTracking,
    tabular: GeneratedDesignTokens.typeHelperTextTabular,
    myanmar: myanmar,
  );

  static TextStyle financialAmount(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeFinancialAmountSize,
    lineHeight: GeneratedDesignTokens.typeFinancialAmountLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeFinancialAmountMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeFinancialAmountWeight,
    letterSpacing: GeneratedDesignTokens.typeFinancialAmountTracking,
    tabular: GeneratedDesignTokens.typeFinancialAmountTabular,
    myanmar: myanmar,
  );

  static TextStyle tableHeader(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeTableHeaderSize,
    lineHeight: GeneratedDesignTokens.typeTableHeaderLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeTableHeaderMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeTableHeaderWeight,
    letterSpacing: GeneratedDesignTokens.typeTableHeaderTracking,
    tabular: GeneratedDesignTokens.typeTableHeaderTabular,
    myanmar: myanmar,
  );

  static TextStyle tableCell(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeTableCellSize,
    lineHeight: GeneratedDesignTokens.typeTableCellLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeTableCellMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeTableCellWeight,
    letterSpacing: GeneratedDesignTokens.typeTableCellTracking,
    tabular: GeneratedDesignTokens.typeTableCellTabular,
    myanmar: myanmar,
  );

  static TextStyle navigationLabel(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeNavigationLabelSize,
    lineHeight: GeneratedDesignTokens.typeNavigationLabelLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeNavigationLabelMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeNavigationLabelWeight,
    letterSpacing: GeneratedDesignTokens.typeNavigationLabelTracking,
    tabular: GeneratedDesignTokens.typeNavigationLabelTabular,
    myanmar: myanmar,
  );

  static TextStyle buttonLabel(Color color, {bool myanmar = false}) => _role(
    color: color,
    fontSize: GeneratedDesignTokens.typeButtonLabelSize,
    lineHeight: GeneratedDesignTokens.typeButtonLabelLineHeight,
    roleMyLineHeight: GeneratedDesignTokens.typeButtonLabelMyLineHeight,
    fontWeight: GeneratedDesignTokens.typeButtonLabelWeight,
    letterSpacing: GeneratedDesignTokens.typeButtonLabelTracking,
    tabular: GeneratedDesignTokens.typeButtonLabelTabular,
    myanmar: myanmar,
  );
}
