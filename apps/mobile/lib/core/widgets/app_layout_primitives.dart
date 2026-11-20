import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

class AppSectionHeader extends StatelessWidget {
  const AppSectionHeader({super.key, required this.title, this.actionLabel, this.onActionPressed});

  final String title;
  final String? actionLabel;
  final VoidCallback? onActionPressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Row(
      children: <Widget>[
        Expanded(
          child: Semantics(
            header: true,
            child: Text(title, style: AppTypography.sectionTitle(colors.textPrimary)),
          ),
        ),
        if (actionLabel != null && onActionPressed != null)
          TextButton(
            onPressed: onActionPressed,
            style: TextButton.styleFrom(
              foregroundColor: colors.accent,
              minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
              padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm),
            ),
            child: Text(actionLabel!),
          ),
      ],
    );
  }
}

/// Accessible two-column key/value row with tabular numerals that gracefully
/// wraps at high text scale factors without RenderFlex overflow.
class AppKeyValueRow extends StatelessWidget {
  const AppKeyValueRow({
    super.key,
    required this.label,
    required this.value,
    this.valueStyle,
    this.padding = const EdgeInsets.symmetric(vertical: AppSpacing.xs),
  });

  final String label;
  final String value;
  final TextStyle? valueStyle;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final resolvedValueStyle = (valueStyle ?? AppTypography.bodyStrong(colors.textPrimary))
        .copyWith(fontFeatures: AppTypography.tabularFeatures);

    return MergeSemantics(
      child: Padding(
        padding: padding,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Expanded(flex: 5, child: Text(label, style: AppTypography.body(colors.textSecondary))),
            const SizedBox(width: AppSpacing.md),
            Expanded(
              flex: 6,
              child: Text(value, textAlign: TextAlign.end, style: resolvedValueStyle),
            ),
          ],
        ),
      ),
    );
  }
}
