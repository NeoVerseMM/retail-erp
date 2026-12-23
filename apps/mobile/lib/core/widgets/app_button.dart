import 'package:material_ui/material_ui.dart';

import '../l10n/app_l10n.dart';
import '../theme/app_motion.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppButtonVariant { primary, secondary, tertiary, destructive, ghost, onHero, softDanger }

/// Shared Indigo Ledger tactile capsule button (`DESIGN.md`) enforcing
/// `>= 48 dp` accessible tap targets, `StadiumBorder` corners, compact density
/// option, and accessible loading feedback with zero glossy drop shadows.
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
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final microDuration = AppMotion.duration(context, AppMotion.micro);

    TextStyle buttonTextStyle(Color fg) => AppTypography.withMyanmarSafety(
      AppTypography.buttonLabel(fg, myanmar: hasMyanmar),
      forceLineHeight: hasMyanmar,
    );

    final Widget? leadingWidget = isLoading
        ? ExcludeSemantics(
            key: const ValueKey<String>('loading'),
            child: SizedBox(
              width: iconSize,
              height: iconSize,
              child: CircularProgressIndicator(
                value: reduceMotion ? 0.72 : null,
                strokeWidth: 2,
                valueColor: AlwaysStoppedAnimation<Color>(_foregroundFor(colors)),
              ),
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

    final Widget baseButtonChild = semanticLabel == null
        ? content
        : Semantics(
            label: semanticLabel,
            child: ExcludeSemantics(child: content),
          );
    final Widget buttonChild = isLoading
        ? Semantics(
            liveRegion: true,
            value: Localizations.of<AppL10n>(context, AppL10n)?.loadingLabel ?? 'Loading...',
            child: baseButtonChild,
          )
        : baseButtonChild;

    const shape = AppRadius.pillShape;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final minSize = compact
        ? (fullWidth ? const Size(double.infinity, 44) : const Size(AppTouchTarget.minSize, 42))
        : (fullWidth
              ? const Size(double.infinity, 52)
              : const Size(AppTouchTarget.minSize, AppTouchTarget.minSize));
    final buttonPadding = compact
        ? const EdgeInsets.symmetric(horizontal: 16, vertical: 8)
        : const EdgeInsets.symmetric(horizontal: 20, vertical: 12);

    final Widget button = switch (variant) {
      AppButtonVariant.primary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.primary,
          foregroundColor: colors.onPrimary,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.onPrimary),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.secondary => OutlinedButton(
        onPressed: effectivePressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: colors.textPrimary,
          backgroundColor: isDark ? colors.surfaceSubtle : colors.surface,
          side: BorderSide(color: highContrast ? colors.controlBorder : colors.border, width: 1),
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.textPrimary),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.tertiary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.accentSoft,
          foregroundColor: colors.accent,
          side: BorderSide(color: colors.accentSoftBorder, width: 1),
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.accent),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.destructive => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.dangerSolid,
          foregroundColor: colors.onDanger,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.onDanger),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.softDanger => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.dangerSoft,
          foregroundColor: colors.danger,
          side: highContrast ? BorderSide(color: colors.danger, width: 1) : BorderSide.none,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.danger),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.onHero => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.onPrimary,
          foregroundColor: colors.primaryDeep,
          elevation: 0,
          shadowColor: Colors.transparent,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          animationDuration: microDuration,
          textStyle: buttonTextStyle(colors.primaryDeep),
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

    return AppPressScale(enabled: effectivePressed != null, child: button);
  }

  Color _foregroundFor(AppSemanticColors colors) => switch (variant) {
    AppButtonVariant.primary => colors.onPrimary,
    AppButtonVariant.secondary => colors.textPrimary,
    AppButtonVariant.tertiary => colors.accent,
    AppButtonVariant.destructive => colors.onDanger,
    AppButtonVariant.softDanger => colors.danger,
    AppButtonVariant.onHero => colors.primaryDeep,
    AppButtonVariant.ghost => colors.accent,
  };
}
