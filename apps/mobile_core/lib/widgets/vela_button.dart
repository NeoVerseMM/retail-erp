import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Unified opaque Material 3 capsule button shared across **Vela** and **Vela POS**.
///
/// Guarantees `>= 48 dp` interactive touch height across all [VelaButtonSize] presets,
/// proportionate font/icon scaling via [VelaResponsiveData], WCAG 2.1 AA contrast,
/// Myanmar Unicode safety (`>= 1.6` line height, zero tracking), and Reduce Motion parity.
class VelaButton extends StatelessWidget {
  const VelaButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = VelaButtonVariant.primary,
    this.size = VelaButtonSize.standard,
    this.icon,
    this.trailingIcon,
    this.isLoading = false,
    this.fullWidth = false,
    this.semanticLabel,
    this.isMyanmar = false,
  });

  final String label;
  final VoidCallback? onPressed;
  final VelaButtonVariant variant;
  final VelaButtonSize size;
  final IconData? icon;
  final IconData? trailingIcon;
  final bool isLoading;
  final bool fullWidth;
  final String? semanticLabel;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final hasMyanmar = isMyanmar || context.isMyanmarLocale || VelaConstants.containsMyanmar(label);
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final microDuration = AppMotion.duration(context, AppMotion.micro);
    final effectivePressed = isLoading ? null : onPressed;

    final double baseFontSize = switch (size) {
      VelaButtonSize.compact => 13.5,
      VelaButtonSize.standard => 14.5,
      VelaButtonSize.large => 15.5,
    };
    final double baseIconSize = switch (size) {
      VelaButtonSize.compact => VelaConstants.iconSm,
      VelaButtonSize.standard => 18,
      VelaButtonSize.large => VelaConstants.iconMd,
    };

    final double resolvedFontSize = responsive.fontSize(baseFontSize, min: 12, max: 18);
    final double resolvedIconSize = responsive.iconSize(baseIconSize, min: 15, max: 24);
    final double iconGap = size == VelaButtonSize.compact ? 6 : AppSpacing.sm;
    final Color foreground = _foregroundFor(colors);

    final TextStyle textStyle = AppTypography.withMyanmarSafety(
      AppTypography.buttonLabel(
        foreground,
        myanmar: hasMyanmar,
      ).copyWith(fontSize: resolvedFontSize),
      forceLineHeight: hasMyanmar,
    );

    final Widget? leadingWidget = isLoading
        ? ExcludeSemantics(
            key: const ValueKey<String>('vela_button_loading'),
            child: SizedBox(
              width: resolvedIconSize,
              height: resolvedIconSize,
              child: CircularProgressIndicator(
                value: reduceMotion ? 0.72 : null,
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(foreground),
              ),
            ),
          )
        : icon != null
        ? Icon(icon, key: ValueKey<IconData>(icon!), size: resolvedIconSize)
        : null;

    final Widget content = Row(
      mainAxisSize: fullWidth ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        if (leadingWidget != null) ...<Widget>[
          AnimatedSwitcher(
            duration: microDuration,
            switchInCurve: AppMotion.curve(context, AppMotion.curveEnter),
            switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
            child: leadingWidget,
          ),
          SizedBox(width: iconGap),
        ],
        Flexible(child: Text(label, textAlign: TextAlign.center, softWrap: true)),
        if (!isLoading && trailingIcon != null) ...<Widget>[
          SizedBox(width: iconGap),
          Icon(trailingIcon, size: resolvedIconSize),
        ],
      ],
    );

    Widget buttonChild = semanticLabel == null
        ? content
        : Semantics(
            label: semanticLabel,
            child: ExcludeSemantics(child: content),
          );
    if (isLoading) {
      buttonChild = Semantics(
        liveRegion: true,
        value: hasMyanmar ? 'လုပ်ဆောင်နေသည်...' : 'Loading...',
        child: buttonChild,
      );
    }

    final Size minSize = Size(
      fullWidth ? double.infinity : VelaConstants.minTouchTarget,
      size.minHeight,
    );
    final EdgeInsets padding = EdgeInsets.symmetric(
      horizontal: variant == VelaButtonVariant.ghost
          ? (size == VelaButtonSize.compact ? 12 : 16)
          : responsive.spacing(size.horizontalPadding),
      vertical: size.verticalPadding,
    );

    const OutlinedBorder shape = AppRadius.pillShape;

    final Widget button = switch (variant) {
      VelaButtonVariant.primary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.primary,
          foregroundColor: colors.onPrimary,
          disabledBackgroundColor: isLoading ? colors.primary.withValues(alpha: 0.88) : null,
          disabledForegroundColor: isLoading ? colors.onPrimary : null,
          elevation: VelaConstants.elevationNone,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
      VelaButtonVariant.secondary => OutlinedButton(
        onPressed: effectivePressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: colors.textPrimary,
          backgroundColor: isDark ? colors.surfaceSubtle : colors.surface,
          side: BorderSide(
            color: highContrast ? colors.controlBorder : colors.border,
            width: highContrast
                ? VelaConstants.borderWidthHighContrast
                : VelaConstants.borderWidthHairline,
          ),
          elevation: VelaConstants.elevationNone,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
      VelaButtonVariant.tonal => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.accentSoft,
          foregroundColor: colors.accent,
          disabledBackgroundColor: isLoading ? colors.accentSoft : null,
          disabledForegroundColor: isLoading ? colors.accent : null,
          side: BorderSide(
            color: highContrast ? colors.accent : colors.accentSoftBorder,
            width: VelaConstants.borderWidthHairline,
          ),
          elevation: VelaConstants.elevationNone,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
      VelaButtonVariant.ghost => TextButton(
        onPressed: effectivePressed,
        style: TextButton.styleFrom(
          foregroundColor: colors.accent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
      VelaButtonVariant.danger => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.dangerSolid,
          foregroundColor: colors.onDanger,
          disabledBackgroundColor: isLoading ? colors.dangerSolid.withValues(alpha: 0.88) : null,
          disabledForegroundColor: isLoading ? colors.onDanger : null,
          elevation: VelaConstants.elevationNone,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
      VelaButtonVariant.softDanger => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.dangerSoft,
          foregroundColor: colors.danger,
          disabledBackgroundColor: isLoading ? colors.dangerSoft : null,
          disabledForegroundColor: isLoading ? colors.danger : null,
          side: highContrast
              ? BorderSide(color: colors.danger, width: VelaConstants.borderWidthHighContrast)
              : BorderSide.none,
          elevation: VelaConstants.elevationNone,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: padding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: textStyle,
        ),
        child: buttonChild,
      ),
    };

    return VelaScaleTap(enabled: effectivePressed != null, child: button);
  }

  Color _foregroundFor(AppSemanticColors colors) => switch (variant) {
    VelaButtonVariant.primary => colors.onPrimary,
    VelaButtonVariant.secondary => colors.textPrimary,
    VelaButtonVariant.tonal => colors.accent,
    VelaButtonVariant.ghost => colors.accent,
    VelaButtonVariant.danger => colors.onDanger,
    VelaButtonVariant.softDanger => colors.danger,
  };
}
