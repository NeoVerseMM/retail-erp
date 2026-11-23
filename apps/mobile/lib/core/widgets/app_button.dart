import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppButtonVariant { primary, secondary, destructive, ghost }

/// Shared `DESIGN.md` button enforcing >= 48 dp accessible tap targets,
/// `12 dp` corners, compact density option, and accessible loading feedback.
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
    final isMyanmar = context.isMyanmarLocale;
    final effectivePressed = isLoading ? null : onPressed;
    final iconSize = compact ? 16.0 : 18.0;
    final iconGap = compact ? 6.0 : AppSpacing.sm;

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
        ] else if (icon != null) ...<Widget>[
          Icon(icon, size: iconSize),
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

    final shape = RoundedRectangleBorder(borderRadius: BorderRadius.circular(AppRadius.control));
    final minSize = compact
        ? (fullWidth ? const Size(double.infinity, 38) : const Size(AppTouchTarget.minSize, 36))
        : (fullWidth
              ? const Size(double.infinity, 46)
              : const Size(AppTouchTarget.minSize, 44));
    final buttonPadding = compact
        ? const EdgeInsets.symmetric(horizontal: 12, vertical: 6)
        : const EdgeInsets.symmetric(horizontal: 14, vertical: 10);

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
          textStyle: compact
              ? AppTypography.label(colors.onPrimary, myanmar: isMyanmar)
              : AppTypography.bodyStrong(colors.onPrimary, myanmar: isMyanmar),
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
          textStyle: compact
              ? AppTypography.label(colors.textPrimary, myanmar: isMyanmar)
              : AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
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
          textStyle: compact
              ? AppTypography.label(colors.onDanger, myanmar: isMyanmar)
              : AppTypography.bodyStrong(colors.onDanger, myanmar: isMyanmar),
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
          textStyle: compact
              ? AppTypography.label(colors.accent, myanmar: isMyanmar)
              : AppTypography.bodyStrong(colors.accent, myanmar: isMyanmar),
        ),
        child: buttonChild,
      ),
    };
  }

  Color _foregroundFor(AppSemanticColors colors) => switch (variant) {
    AppButtonVariant.primary => colors.onPrimary,
    AppButtonVariant.secondary => colors.textPrimary,
    AppButtonVariant.destructive => colors.onDanger,
    AppButtonVariant.ghost => colors.accent,
  };
}
