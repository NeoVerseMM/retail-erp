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

    TextStyle buttonTextStyle(Color fg) => AppTypography.withMyanmarSafety(
      AppTypography.buttonLabel(fg, myanmar: hasMyanmar),
      forceLineHeight: hasMyanmar,
    );

    final Widget content = Row(
      mainAxisSize: fullWidth ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        if (isLoading) ...<Widget>[
          SizedBox(
            width: iconSize,
            height: iconSize,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              valueColor: AlwaysStoppedAnimation<Color>(_foregroundFor(colors)),
            ),
          ),
          SizedBox(width: iconGap),
        ] else if (icon != null) ...<Widget>[Icon(icon, size: iconSize), SizedBox(width: iconGap)],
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
    final minSize = compact
        ? (fullWidth ? const Size(double.infinity, 40) : const Size(AppTouchTarget.minSize, 38))
        : (fullWidth
              ? const Size(double.infinity, AppTouchTarget.minSize)
              : const Size(AppTouchTarget.minSize, AppTouchTarget.minSize));
    final buttonPadding = compact
        ? const EdgeInsets.symmetric(horizontal: 14, vertical: 6)
        : const EdgeInsets.symmetric(horizontal: 18, vertical: 10);

    return switch (variant) {
      AppButtonVariant.primary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.primary,
          foregroundColor: colors.onPrimary,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          textStyle: buttonTextStyle(colors.onPrimary),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.secondary => OutlinedButton(
        onPressed: effectivePressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: colors.textPrimary,
          backgroundColor: colors.surfaceSubtle,
          side: BorderSide(color: colors.border),
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          textStyle: buttonTextStyle(colors.textPrimary),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.tertiary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.accentSoft,
          foregroundColor: colors.accent,
          side: BorderSide(color: colors.accentSoftBorder),
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          textStyle: buttonTextStyle(colors.accent),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.destructive => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.danger,
          foregroundColor: colors.onDanger,
          minimumSize: minSize,
          tapTargetSize: MaterialTapTargetSize.padded,
          padding: buttonPadding,
          shape: shape,
          textStyle: buttonTextStyle(colors.onDanger),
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
