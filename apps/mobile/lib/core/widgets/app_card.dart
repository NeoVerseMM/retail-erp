import 'package:material_ui/material_ui.dart';

import '../theme/app_motion.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Controls corner rounding and inset dividers when [AppCard] participates in a
/// lazy-virtualized grouped inset list (`ListView.builder`).
enum AppCardGroupPosition {
  standalone,
  first,
  middle,
  last;

  /// Resolves the grouped position for [index] inside a section of [count] rows.
  static AppCardGroupPosition forIndex(int index, int count) {
    if (count <= 1) return AppCardGroupPosition.standalone;
    if (index <= 0) return AppCardGroupPosition.first;
    if (index >= count - 1) return AppCardGroupPosition.last;
    return AppCardGroupPosition.middle;
  }
}

/// Shared opaque Indigo Ledger tonal surface (`DESIGN.md`): borderless
/// `colors.surface` grouping over `colors.canvas` (upgrading automatically to a
/// crisp `1 dp` `controlBorder` under High Contrast), `20 dp` (`AppRadius.card`)
/// outer corners, grouped inset hairline dividers, optional leading accent
/// stripe, and accessible `>= 48 dp` tap target.
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: 16, vertical: 14),
    this.margin,
    this.onTap,
    this.semanticLabel,
    this.backgroundColor,
    this.borderColor,
    this.accentStripeColor,
    this.borderRadius,
    this.groupPosition = AppCardGroupPosition.standalone,
    this.dividerIndent = AppSpacing.lg,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final VoidCallback? onTap;
  final String? semanticLabel;
  final Color? backgroundColor;
  final Color? borderColor;
  final Color? accentStripeColor;
  final double? borderRadius;
  final AppCardGroupPosition groupPosition;
  final double dividerIndent;

  BorderRadius _resolveRadius() {
    final r = Radius.circular(borderRadius ?? AppRadius.card);
    return switch (groupPosition) {
      AppCardGroupPosition.standalone => BorderRadius.all(r),
      AppCardGroupPosition.first => BorderRadius.vertical(top: r),
      AppCardGroupPosition.middle => BorderRadius.zero,
      AppCardGroupPosition.last => BorderRadius.vertical(bottom: r),
    };
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = _resolveRadius();
    final Color? resolvedBorderColor =
        borderColor ??
        (highContrast
            ? colors.controlBorder
            : (isDark && groupPosition == AppCardGroupPosition.standalone
                  ? colors.border.withValues(alpha: 0.75)
                  : null));
    final shape = RoundedRectangleBorder(
      borderRadius: radius,
      side: resolvedBorderColor != null
          ? BorderSide(color: resolvedBorderColor, width: 1)
          : BorderSide.none,
    );

    final bool showSoftLightShadow =
        !isDark && !highContrast && groupPosition == AppCardGroupPosition.standalone;

    final bool showTopHairline =
        groupPosition == AppCardGroupPosition.middle || groupPosition == AppCardGroupPosition.last;

    Widget inner = Padding(padding: padding, child: child);
    if (showTopHairline) {
      inner = Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Divider(
            height: 1,
            thickness: 1,
            indent: dividerIndent,
            endIndent: AppSpacing.lg,
            color: highContrast ? colors.controlBorder : colors.border,
          ),
          inner,
        ],
      );
    }

    if (accentStripeColor != null) {
      inner = Stack(
        children: <Widget>[
          inner,
          PositionedDirectional(
            start: 0,
            top: 0,
            bottom: 0,
            width: 3.5,
            child: ExcludeSemantics(child: ColoredBox(color: accentStripeColor!)),
          ),
        ],
      );
    }

    Widget content = Material(
      color: backgroundColor ?? colors.surface,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: onTap != null
          ? InkWell(
              onTap: onTap,
              borderRadius: radius,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
                child: inner,
              ),
            )
          : inner,
    );

    if (showSoftLightShadow) {
      content = DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: const <BoxShadow>[
            BoxShadow(color: Color(0x0D111625), blurRadius: 16, offset: Offset(0, 4)),
            BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
          ],
        ),
        child: content,
      );
    }

    if (onTap != null) {
      content = AppPressScale(
        enabled: true,
        child: MergeSemantics(
          child: Semantics(button: true, enabled: true, label: semanticLabel, child: content),
        ),
      );
    } else if (semanticLabel != null) {
      content = Semantics(label: semanticLabel, child: content);
    }

    if (margin != null) {
      content = Padding(padding: margin!, child: content);
    }
    return content;
  }
}
