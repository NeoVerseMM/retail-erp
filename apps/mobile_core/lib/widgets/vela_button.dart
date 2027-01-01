import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Unified sculpted 100% opaque native Material 3 capsule button shared across
/// **Vela** and **Vela POS** (`ADR-0023` & `ADR-0027`).
///
/// Renders Liquid Mist-inspired sculpted vertical gradients, a crisp `1px` top
/// specular rim highlight, and soft tinted elevation shadows with **zero**
/// `BackdropFilter` layers. Guarantees `>= 48 dp` interactive touch height
/// across all [VelaButtonSize] presets, proportionate font/icon scaling via
/// [VelaResponsiveData], WCAG 2.1 AA contrast (including Light-mode loading),
/// Myanmar Unicode safety (`>= 1.6` line height, zero tracking), and OS
/// Reduce Motion parity.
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
    final isDisabled = onPressed == null && !isLoading;

    final double baseFontSize = switch (size) {
      VelaButtonSize.compact => 12.5,
      VelaButtonSize.standard => 13.5,
      VelaButtonSize.large => 14.5,
    };
    final double baseIconSize = switch (size) {
      VelaButtonSize.compact => 14.5,
      VelaButtonSize.standard => 16,
      VelaButtonSize.large => 18,
    };

    final double resolvedFontSize = responsive.fontSize(baseFontSize, min: 11.5, max: 16);
    final double resolvedIconSize = responsive.iconSize(baseIconSize, min: 14, max: 20);
    final double iconGap = size == VelaButtonSize.compact ? 5 : 6;
    final Color foreground = _foregroundFor(colors);

    final TextStyle textStyle = AppTypography.withMyanmarSafety(
      AppTypography.buttonLabel(
        foreground,
        myanmar: hasMyanmar,
      ).copyWith(fontSize: resolvedFontSize),
      forceLineHeight: hasMyanmar,
    );

    final _SculptedButtonVisuals visuals = _resolveVisuals(
      colors: colors,
      isDark: isDark,
      highContrast: highContrast,
      isLoading: isLoading,
      isDisabled: isDisabled,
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
        ? Icon(icon, key: ValueKey<IconData>(icon!), size: resolvedIconSize, color: foreground)
        : null;

    final Widget contentRow = DefaultTextStyle.merge(
      style: textStyle,
      child: IconTheme.merge(
        data: IconThemeData(color: foreground, size: resolvedIconSize),
        child: Row(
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
            Flexible(
              child: Text(label, textAlign: TextAlign.center, softWrap: true, style: textStyle),
            ),
            if (!isLoading && trailingIcon != null) ...<Widget>[
              SizedBox(width: iconGap),
              Icon(trailingIcon, size: resolvedIconSize, color: foreground),
            ],
          ],
        ),
      ),
    );

    final EdgeInsets padding = EdgeInsets.symmetric(
      horizontal: variant == VelaButtonVariant.ghost
          ? (size == VelaButtonSize.compact ? 10 : 12)
          : responsive.spacing(size.horizontalPadding),
      vertical: size.verticalPadding,
    );

    final BorderRadius pillRadius = BorderRadius.circular(AppRadius.pill);

    Widget capsule = DecoratedBox(
      decoration: visuals.decoration,
      child: ClipRRect(
        borderRadius: pillRadius,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: effectivePressed,
            customBorder: AppRadius.pillShape,
            splashColor: visuals.splashColor,
            highlightColor: visuals.highlightColor,
            hoverColor: visuals.hoverColor,
            focusColor: visuals.hoverColor,
            child: ConstrainedBox(
              constraints: BoxConstraints(
                minWidth: fullWidth ? double.infinity : VelaConstants.minTouchTarget,
                minHeight: size.visualHeight,
              ),
              child: Stack(
                alignment: Alignment.center,
                children: <Widget>[
                  if (visuals.topHighlightColor != null)
                    Positioned(
                      top: 1,
                      left: 12,
                      right: 12,
                      height: 1,
                      child: IgnorePointer(
                        child: DecoratedBox(
                          decoration: BoxDecoration(
                            gradient: LinearGradient(
                              colors: <Color>[
                                visuals.topHighlightColor!.withValues(alpha: 0),
                                visuals.topHighlightColor!,
                                visuals.topHighlightColor!.withValues(alpha: 0),
                              ],
                              stops: const <double>[0.0, 0.5, 1.0],
                            ),
                          ),
                        ),
                      ),
                    ),
                  Padding(padding: padding, child: contentRow),
                ],
              ),
            ),
          ),
        ),
      ),
    );

    if (isDisabled) {
      capsule = Opacity(opacity: 0.5, child: capsule);
    }

    // Center the sleek visual capsule inside the accessible >= 48dp hit target.
    final Widget touchWrapper = GestureDetector(
      behavior: HitTestBehavior.opaque,
      excludeFromSemantics: true,
      onTap: effectivePressed,
      child: ConstrainedBox(
        constraints: BoxConstraints(
          minWidth: fullWidth ? double.infinity : VelaConstants.minTouchTarget,
          minHeight: size.minHeight,
        ),
        child: Align(
          alignment: Alignment.center,
          widthFactor: fullWidth ? null : 1,
          heightFactor: 1,
          child: capsule,
        ),
      ),
    );

    final Widget semanticButton = Semantics(
      button: true,
      enabled: effectivePressed != null,
      label: semanticLabel,
      liveRegion: isLoading,
      value: isLoading ? (hasMyanmar ? 'လုပ်ဆောင်နေသည်...' : 'Loading...') : null,
      excludeSemantics: semanticLabel != null,
      child: touchWrapper,
    );

    return VelaScaleTap(
      enabled: effectivePressed != null,
      pressedScale: 0.982,
      child: semanticButton,
    );
  }

  Color _foregroundFor(AppSemanticColors colors) => switch (variant) {
    VelaButtonVariant.primary => colors.onPrimary,
    VelaButtonVariant.secondary => colors.textPrimary,
    VelaButtonVariant.tonal => colors.accent,
    VelaButtonVariant.ghost => colors.accent,
    VelaButtonVariant.danger => colors.onDanger,
    VelaButtonVariant.softDanger => colors.danger,
  };

  _SculptedButtonVisuals _resolveVisuals({
    required AppSemanticColors colors,
    required bool isDark,
    required bool highContrast,
    required bool isLoading,
    required bool isDisabled,
  }) {
    final BorderRadius pillRadius = BorderRadius.circular(AppRadius.pill);
    final double fillAlpha = isLoading ? 0.90 : 1.0;

    List<Color> applyAlpha(List<Color> raw) => fillAlpha == 1.0
        ? raw
        : raw.map((Color c) => c.withValues(alpha: fillAlpha)).toList(growable: false);

    switch (variant) {
      case VelaButtonVariant.primary:
        if (highContrast) {
          return _SculptedButtonVisuals(
            decoration: BoxDecoration(
              color: colors.primary.withValues(alpha: fillAlpha),
              borderRadius: pillRadius,
              border: Border.all(
                color: colors.controlBorder,
                width: VelaConstants.borderWidthHighContrast,
              ),
            ),
            splashColor: colors.onPrimary.withValues(alpha: 0.20),
            highlightColor: colors.onPrimary.withValues(alpha: 0.10),
            hoverColor: colors.onPrimary.withValues(alpha: 0.08),
          );
        }
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: const <double>[0.0, 0.45, 1.0],
              colors: applyAlpha(
                isDark
                    ? const <Color>[Color(0xFF435EFF), Color(0xFF2D43D6), Color(0xFF263AC2)]
                    : const <Color>[Color(0xFF4760F2), Color(0xFF2D43D6), Color(0xFF2436B5)],
              ),
            ),
            borderRadius: pillRadius,
            border: Border.all(
              color: Colors.white.withValues(alpha: isDark ? 0.18 : 0.28),
              width: VelaConstants.borderWidthHairline,
            ),
            boxShadow: isDisabled
                ? null
                : <BoxShadow>[
                    BoxShadow(
                      color: const Color(0xFF2D43D6).withValues(alpha: isDark ? 0.34 : 0.30),
                      blurRadius: 10,
                      spreadRadius: -3,
                      offset: const Offset(0, 3),
                    ),
                  ],
          ),
          topHighlightColor: Colors.white.withValues(alpha: isDark ? 0.26 : 0.42),
          splashColor: colors.onPrimary.withValues(alpha: 0.18),
          highlightColor: colors.onPrimary.withValues(alpha: 0.09),
          hoverColor: colors.onPrimary.withValues(alpha: 0.08),
        );

      case VelaButtonVariant.secondary:
        if (highContrast) {
          return _SculptedButtonVisuals(
            decoration: BoxDecoration(
              color: (isDark ? colors.surfaceSubtle : colors.surface).withValues(alpha: fillAlpha),
              borderRadius: pillRadius,
              border: Border.all(
                color: colors.controlBorder,
                width: VelaConstants.borderWidthHighContrast,
              ),
            ),
            splashColor: colors.accent.withValues(alpha: 0.12),
            highlightColor: colors.accent.withValues(alpha: 0.06),
            hoverColor: colors.accent.withValues(alpha: 0.05),
          );
        }
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: applyAlpha(
                isDark
                    ? const <Color>[Color(0xFF252A3A), Color(0xFF1C202D)]
                    : const <Color>[Color(0xFFFFFFFF), Color(0xFFF6F8FD)],
              ),
            ),
            borderRadius: pillRadius,
            border: Border.all(color: colors.border, width: VelaConstants.borderWidthHairline),
            boxShadow: isDisabled
                ? null
                : <BoxShadow>[
                    BoxShadow(
                      color: isDark
                          ? Colors.black.withValues(alpha: 0.28)
                          : const Color(0xFF0D1B31).withValues(alpha: 0.06),
                      blurRadius: isDark ? 10 : 8,
                      spreadRadius: -2,
                      offset: Offset(0, isDark ? 3 : 2),
                    ),
                  ],
          ),
          topHighlightColor: Colors.white.withValues(alpha: isDark ? 0.14 : 0.88),
          splashColor: colors.accent.withValues(alpha: 0.10),
          highlightColor: colors.accent.withValues(alpha: 0.05),
          hoverColor: colors.accent.withValues(alpha: 0.04),
        );

      case VelaButtonVariant.danger:
        if (highContrast) {
          return _SculptedButtonVisuals(
            decoration: BoxDecoration(
              color: colors.dangerSolid.withValues(alpha: fillAlpha),
              borderRadius: pillRadius,
              border: Border.all(
                color: colors.controlBorder,
                width: VelaConstants.borderWidthHighContrast,
              ),
            ),
            splashColor: colors.onDanger.withValues(alpha: 0.20),
            highlightColor: colors.onDanger.withValues(alpha: 0.10),
            hoverColor: colors.onDanger.withValues(alpha: 0.08),
          );
        }
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: const <double>[0.0, 0.42, 1.0],
              colors: applyAlpha(
                isDark
                    ? const <Color>[Color(0xFFFF5046), Color(0xFFE0261D), Color(0xFFBD1811)]
                    : const <Color>[Color(0xFFE84642), Color(0xFFC41E22), Color(0xFFA3161A)],
              ),
            ),
            borderRadius: pillRadius,
            border: Border.all(
              color: Colors.white.withValues(alpha: isDark ? 0.18 : 0.26),
              width: VelaConstants.borderWidthHairline,
            ),
            boxShadow: isDisabled
                ? null
                : <BoxShadow>[
                    BoxShadow(
                      color: const Color(0xFFC41E22).withValues(alpha: isDark ? 0.34 : 0.30),
                      blurRadius: 10,
                      spreadRadius: -3,
                      offset: const Offset(0, 3),
                    ),
                  ],
          ),
          topHighlightColor: Colors.white.withValues(alpha: isDark ? 0.24 : 0.38),
          splashColor: colors.onDanger.withValues(alpha: 0.18),
          highlightColor: colors.onDanger.withValues(alpha: 0.09),
          hoverColor: colors.onDanger.withValues(alpha: 0.08),
        );

      case VelaButtonVariant.tonal:
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(
            color: colors.accentSoft.withValues(alpha: fillAlpha),
            borderRadius: pillRadius,
            border: Border.all(
              color: highContrast ? colors.accent : colors.accentSoftBorder,
              width: highContrast
                  ? VelaConstants.borderWidthHighContrast
                  : VelaConstants.borderWidthHairline,
            ),
          ),
          topHighlightColor: highContrast
              ? null
              : Colors.white.withValues(alpha: isDark ? 0.08 : 0.55),
          splashColor: colors.accent.withValues(alpha: 0.12),
          highlightColor: colors.accent.withValues(alpha: 0.06),
          hoverColor: colors.accent.withValues(alpha: 0.05),
        );

      case VelaButtonVariant.ghost:
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(color: Colors.transparent, borderRadius: pillRadius),
          splashColor: colors.accent.withValues(alpha: 0.12),
          highlightColor: colors.accent.withValues(alpha: 0.06),
          hoverColor: colors.accentSoft.withValues(alpha: 0.55),
        );

      case VelaButtonVariant.softDanger:
        return _SculptedButtonVisuals(
          decoration: BoxDecoration(
            color: colors.dangerSoft.withValues(alpha: fillAlpha),
            borderRadius: pillRadius,
            border: Border.all(
              color: highContrast ? colors.danger : colors.dangerBorder,
              width: highContrast
                  ? VelaConstants.borderWidthHighContrast
                  : VelaConstants.borderWidthHairline,
            ),
          ),
          topHighlightColor: highContrast
              ? null
              : Colors.white.withValues(alpha: isDark ? 0.06 : 0.50),
          splashColor: colors.danger.withValues(alpha: 0.12),
          highlightColor: colors.danger.withValues(alpha: 0.06),
          hoverColor: colors.danger.withValues(alpha: 0.05),
        );
    }
  }
}

@immutable
class _SculptedButtonVisuals {
  const _SculptedButtonVisuals({
    required this.decoration,
    required this.splashColor,
    required this.highlightColor,
    required this.hoverColor,
    this.topHighlightColor,
  });

  final BoxDecoration decoration;
  final Color splashColor;
  final Color highlightColor;
  final Color hoverColor;
  final Color? topHighlightColor;
}
