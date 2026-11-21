import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

enum AppButtonVariant { primary, secondary, destructive, ghost }

/// Shared `DESIGN.md` button enforcing >= 48 dp height, `10 dp` corners, and
/// accessible loading feedback.
class AppButton extends StatelessWidget {
  const AppButton({
    super.key,
    required this.label,
    required this.onPressed,
    this.variant = AppButtonVariant.primary,
    this.icon,
    this.isLoading = false,
    this.fullWidth = false,
    this.semanticLabel,
  });

  final String label;
  final VoidCallback? onPressed;
  final AppButtonVariant variant;
  final IconData? icon;
  final bool isLoading;
  final bool fullWidth;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final effectivePressed = isLoading ? null : onPressed;

    final Widget content = Row(
      mainAxisSize: fullWidth ? MainAxisSize.max : MainAxisSize.min,
      mainAxisAlignment: MainAxisAlignment.center,
      children: <Widget>[
        if (isLoading) ...<Widget>[
          SizedBox(
            width: 18,
            height: 18,
            child: CircularProgressIndicator(
              strokeWidth: 2,
              valueColor: AlwaysStoppedAnimation<Color>(_foregroundFor(colors)),
            ),
          ),
          const SizedBox(width: AppSpacing.sm),
        ] else if (icon != null) ...<Widget>[
          Icon(icon, size: 18),
          const SizedBox(width: AppSpacing.sm),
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
    final minSize = fullWidth
        ? const Size(double.infinity, AppTouchTarget.minSize)
        : const Size(AppTouchTarget.minSize, AppTouchTarget.minSize);

    return switch (variant) {
      AppButtonVariant.primary => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.primary,
          foregroundColor: colors.onPrimary,
          minimumSize: minSize,
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
          shape: shape,
          textStyle: AppTypography.bodyStrong(colors.onPrimary, myanmar: isMyanmar),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.secondary => OutlinedButton(
        onPressed: effectivePressed,
        style: OutlinedButton.styleFrom(
          foregroundColor: colors.textPrimary,
          backgroundColor: colors.surface,
          side: BorderSide(color: colors.controlBorder),
          minimumSize: minSize,
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
          shape: shape,
          textStyle: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.destructive => FilledButton(
        onPressed: effectivePressed,
        style: FilledButton.styleFrom(
          backgroundColor: colors.danger,
          foregroundColor: colors.onDanger,
          minimumSize: minSize,
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg, vertical: AppSpacing.md),
          shape: shape,
          textStyle: AppTypography.bodyStrong(colors.onDanger, myanmar: isMyanmar),
        ),
        child: buttonChild,
      ),
      AppButtonVariant.ghost => TextButton(
        onPressed: effectivePressed,
        style: TextButton.styleFrom(
          foregroundColor: colors.accent,
          minimumSize: minSize,
          padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: AppSpacing.sm),
          shape: shape,
          textStyle: AppTypography.bodyStrong(colors.accent, myanmar: isMyanmar),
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
