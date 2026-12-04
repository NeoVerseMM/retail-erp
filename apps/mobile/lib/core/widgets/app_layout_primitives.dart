import 'dart:math' as math;

import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Renders [leading] and an optional [trailing] widget side-by-side at default
/// text scales, stacking [trailing] below [leading] at high accessibility
/// text scales (`> 1.35`) or tight container widths to avoid horizontal squeeze.
class AppResponsiveHeader extends StatelessWidget {
  const AppResponsiveHeader({
    super.key,
    required this.leading,
    this.trailing,
    this.horizontalSpacing = AppSpacing.sm,
    this.verticalSpacing = AppSpacing.sm,
    this.minHorizontalWidth = 260,
    this.rowCrossAxisAlignment = CrossAxisAlignment.start,
  });

  final Widget leading;
  final Widget? trailing;
  final double horizontalSpacing;
  final double verticalSpacing;
  final double minHorizontalWidth;
  final CrossAxisAlignment rowCrossAxisAlignment;

  @override
  Widget build(BuildContext context) {
    if (trailing == null) {
      return leading;
    }

    return LayoutBuilder(
      builder: (context, constraints) {
        final textScale = MediaQuery.textScalerOf(context).scale(1);
        final stack = textScale > 1.35 || constraints.maxWidth < minHorizontalWidth;
        if (stack) {
          return Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              leading,
              SizedBox(height: verticalSpacing),
              trailing!,
            ],
          );
        }

        final maxTrailingWidth = math.max(80.0, constraints.maxWidth - horizontalSpacing - 88.0);
        return Row(
          crossAxisAlignment: rowCrossAxisAlignment,
          children: <Widget>[
            Expanded(child: leading),
            SizedBox(width: horizontalSpacing),
            ConstrainedBox(
              constraints: BoxConstraints(maxWidth: maxTrailingWidth),
              child: trailing!,
            ),
          ],
        );
      },
    );
  }
}

class AppSectionHeader extends StatelessWidget {
  const AppSectionHeader({super.key, required this.title, this.actionLabel, this.onActionPressed});

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final String title;
  final String? actionLabel;
  final VoidCallback? onActionPressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final titleMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(title);
    final actionMyanmar =
        actionLabel != null && (isMyanmar || _myanmarScriptPattern.hasMatch(actionLabel!));
    return AppResponsiveHeader(
      rowCrossAxisAlignment: CrossAxisAlignment.center,
      verticalSpacing: AppSpacing.xs,
      leading: Semantics(
        header: true,
        child: Text(
          title,
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: titleMyanmar),
        ),
      ),
      trailing: actionLabel != null && onActionPressed != null
          ? TextButton(
              onPressed: onActionPressed,
              style: TextButton.styleFrom(
                foregroundColor: colors.accent,
                minimumSize: const Size(AppTouchTarget.minSize, 36),
                tapTargetSize: MaterialTapTargetSize.padded,
                padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm, vertical: 0),
                shape: AppRadius.pillShape,
                textStyle: AppTypography.buttonLabel(colors.accent, myanmar: actionMyanmar),
              ),
              child: Text(actionLabel!),
            )
          : null,
    );
  }
}

/// Visual bottom-sheet drag handle excluded from screen-reader traversal.
class AppSheetDragHandle extends StatelessWidget {
  const AppSheetDragHandle({super.key});

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return ExcludeSemantics(
      child: Center(
        child: Container(
          width: 36,
          height: 4,
          margin: const EdgeInsets.only(bottom: 10),
          decoration: BoxDecoration(
            color: colors.border,
            borderRadius: BorderRadius.circular(AppRadius.badge),
          ),
        ),
      ),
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
    this.padding = const EdgeInsets.symmetric(vertical: 2),
  });

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final String label;
  final String value;
  final TextStyle? valueStyle;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final useMyanmarLineHeight =
        isMyanmar || _myanmarScriptPattern.hasMatch(label) || _myanmarScriptPattern.hasMatch(value);
    final baseValueStyle =
        valueStyle ?? AppTypography.bodyStrong(colors.textPrimary, myanmar: useMyanmarLineHeight);
    final resolvedValueStyle = AppTypography.withMyanmarSafety(
      baseValueStyle,
      forceLineHeight: useMyanmarLineHeight,
    ).copyWith(fontFeatures: AppTypography.tabularFeatures);

    return MergeSemantics(
      child: Padding(
        padding: padding,
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Expanded(
              flex: 5,
              child: Text(
                label,
                style: AppTypography.body(
                  colors.textSecondary,
                  myanmar: useMyanmarLineHeight,
                ).copyWith(fontFeatures: AppTypography.tabularFeatures),
              ),
            ),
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
