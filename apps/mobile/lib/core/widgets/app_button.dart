import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppButtonVariant { primary, secondary, tertiary, destructive, ghost }

/// Shared `DESIGN.md` capsule button enforcing >= 48 dp accessible tap targets,
/// pill (`StadiumBorder`) corners, compact density option, and accessible loading feedback.
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = AppButtonVariant.primary,
    this.icon,
    this.isLoading = false,
    this.fullWidth = false,
    this.compact = false,
    this.semanticLabel,
  });

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final String label;
  final VoidCallback? onPressed;
  final AppButtonVariant variant;
  final IconData? icon;
  final bool isLoading;
  final bool fullWidth;
  final bool compact;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(label);
    final effectivePressed = isLoading ? null : onPressed;
    final iconSize = compact ? 16.0 : 18.0;
    final iconGap = compact ? 6.0 : AppSpacing.sm;
    final reducedMotion = AppMotion.shouldReduceMotion(context);
    final microDuration = AppMotion.duration(context, AppMotion.micro);

    TextStyle buttonTextStyle(Color fg) => AppTypography.withMyanmarSafety(
      AppTypography.buttonLabel(fg, myanmar: hasMyanmar),
      forceLineHeight: hasMyanmar,
    );

    final Widget? leadingWidget = isLoading
        ? SizedBox(
            key: const ValueKey<String>('loading'),
            width: iconSize,
            height: iconSize,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              value: reducedMotion ? 0.75 : null,
              valueColor: AlwaysStoppedAnimation<Color>(_foregroundFor(colors)),
            ),
          )
        : icon != null
        ? Icon(icon, key: ValueKey<IconData>(icon!), size: iconSize)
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
      ],
    );

    final Widget buttonChild = semanticLabel == null
        ? content
        : Semantics(
            label: semanticLabel,
            child: ExcludeSemantics(child: content),
          );

    const shape = AppRadius.pillShape;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final minSize = compact
        ? (fullWidth ? const Size(double.infinity, 40) : const Size(AppTouchTarget.minSize, 38))
        : (fullWidth
              ? const Size(double.infinity, AppTouchTarget.minSize)
              : const Size(AppTouchTarget.minSize, AppTouchTarget.minSize));
    final buttonPadding = compact
        ? const EdgeInsets.symmetric(horizontal: 14, vertical: 6)
        : const EdgeInsets.symmetric(horizontal: 18, vertical: 10);

    ButtonLayerBuilder sculptedSheen({
      required List<Color> gradientColors,
      List<double> stops = const <double>[0.0, 0.58, 1.0],
    }) {
      return (BuildContext _, Set<WidgetState> states, Widget? child) {
        if (highContrast || states.contains(WidgetState.disabled) || child == null) {
          return child ?? const SizedBox.shrink();
        }
        return Ink(
          decoration: BoxDecoration(
            borderRadius: BorderRadius.circular(AppRadius.pill),
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              stops: stops,
              colors: gradientColors,
            ),
          ),
          child: child,
        );
      };
    }

    return switch (variant) {
      AppButtonVariant.primary => FilledButton(
        onPressed: effectivePressed,
        style:
            FilledButton.styleFrom(
              backgroundColor: colors.primary,
              foregroundColor: colors.onPrimary,
              side: highContrast || effectivePressed == null
                  ? BorderSide.none
                  : BorderSide(
                      color: const Color(0xFF1D2FA6).withValues(alpha: isDark ? 0.55 : 0.3),
                      width: 0.75,
                    ),
              elevation: highContrast ? 0 : 1.5,
              shadowColor: isDark ? const Color(0x99000000) : const Color(0x521E2E99),
              minimumSize: minSize,
              tapTargetSize: MaterialTapTargetSize.padded,
              padding: buttonPadding,
              shape: shape,
              animationDuration: microDuration,
              textStyle: buttonTextStyle(colors.onPrimary),
            ).copyWith(
              backgroundBuilder: sculptedSheen(
                stops: const <double>[0.0, 0.06, 0.58, 1.0],
                gradientColors: <Color>[
                  Colors.white.withValues(alpha: 0.22),
                  Colors.white.withValues(alpha: 0.09),
                  Colors.transparent,
                  Colors.black.withValues(alpha: 0.16),
                ],
              ),
            ),
        child: buttonChild,
      ),
      AppButtonVariant.secondary => OutlinedButton(
        onPressed: effectivePressed,
        style:
            OutlinedButton.styleFrom(
              foregroundColor: colors.textPrimary,
              backgroundColor: isDark ? colors.surfaceSubtle : colors.surface,
              side: BorderSide(color: colors.border),
              elevation: highContrast ? 0 : 0.5,
              shadowColor: isDark ? const Color(0x66000000) : const Color(0x1A0D1B31),
              minimumSize: minSize,
              tapTargetSize: MaterialTapTargetSize.padded,
              padding: buttonPadding,
              shape: shape,
              animationDuration: microDuration,
              textStyle: buttonTextStyle(colors.textPrimary),
            ).copyWith(
              backgroundBuilder: sculptedSheen(
                stops: const <double>[0.0, 1.0],
                gradientColors: isDark
                    ? <Color>[
                        Colors.white.withValues(alpha: 0.06),
                        Colors.black.withValues(alpha: 0.08),
                      ]
                    : <Color>[
                        Colors.white.withValues(alpha: 0.9),
                        const Color(0xFFF3F5FB).withValues(alpha: 0.75),
                      ],
              ),
            ),
        child: buttonChild,
      ),
      AppButtonVariant.tertiary => FilledButton(
        onPressed: effectivePressed,
        style:
            FilledButton.styleFrom(
              backgroundColor: colors.accentSoft,
              foregroundColor: colors.accent,
              side: BorderSide(color: colors.accentSoftBorder),
              minimumSize: minSize,
              tapTargetSize: MaterialTapTargetSize.padded,
              padding: buttonPadding,
              shape: shape,
              animationDuration: microDuration,
              textStyle: buttonTextStyle(colors.accent),
            ).copyWith(
              backgroundBuilder: sculptedSheen(
                stops: const <double>[0.0, 1.0],
                gradientColors: <Color>[
                  Colors.white.withValues(alpha: isDark ? 0.06 : 0.35),
                  Colors.transparent,
                ],
              ),
            ),
        child: buttonChild,
      ),
      AppButtonVariant.destructive => FilledButton(
        onPressed: effectivePressed,
        style:
            FilledButton.styleFrom(
              backgroundColor: colors.danger,
              foregroundColor: colors.onDanger,
              side: BorderSide.none,
              elevation: highContrast ? 0 : 1.25,
              shadowColor: isDark ? const Color(0x80000000) : const Color(0x47991B1B),
              minimumSize: minSize,
              tapTargetSize: MaterialTapTargetSize.padded,
              padding: buttonPadding,
              shape: shape,
              animationDuration: microDuration,
              textStyle: buttonTextStyle(colors.onDanger),
            ).copyWith(
              backgroundBuilder: sculptedSheen(
                stops: const <double>[0.0, 0.06, 0.58, 1.0],
                gradientColors: <Color>[
                  Colors.white.withValues(alpha: isDark ? 0.22 : 0.18),
                  Colors.white.withValues(alpha: 0.07),
                  Colors.transparent,
                  Colors.black.withValues(alpha: isDark ? 0.08 : 0.14),
                ],
              ),
            ),
        child: buttonChild,
      ),
      AppButtonVariant.ghost => TextButton(
        onPressed: effectivePressed,
        style: TextButton.styleFrom(
          foregroundColor: colors.accent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: compact
              ? const EdgeInsets.symmetric(horizontal: 10, vertical: 6)
              : const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.accent),
        ),
        child: buttonChild,
      ),
    };
  }

  Color _foregroundFor(AppSemanticColors colors) => switch (variant) {
    AppButtonVariant.primary => colors.onPrimary,
    AppButtonVariant.secondary => colors.textPrimary,
    AppButtonVariant.tertiary => colors.accent,
    AppButtonVariant.destructive => colors.onDanger,
    AppButtonVariant.ghost => colors.accent,
  };
}
