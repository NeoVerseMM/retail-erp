import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Shared card surface implementing `DESIGN.md`: `surface` background,
/// `1 dp` hairline border, `18 dp` radius, optional leading accent stripe,
/// and accessible tap surface.
class AppCard extends StatelessWidget {
  const AppCard({
    super.key,
    required this.child,
    this.padding = const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
    this.margin,
    this.onTap,
    this.semanticLabel,
    this.backgroundColor,
    this.borderColor,
    this.accentStripeColor,
  });

  final Widget child;
  final EdgeInsetsGeometry padding;
  final EdgeInsetsGeometry? margin;
  final VoidCallback? onTap;
  final String? semanticLabel;
  final Color? backgroundColor;
  final Color? borderColor;
  final Color? accentStripeColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = MediaQuery.highContrastOf(context);
    final radius = BorderRadius.circular(AppRadius.card);
    final shape = RoundedRectangleBorder(
      borderRadius: radius,
      side: BorderSide(color: borderColor ?? colors.border, width: 1),
    );

    Widget inner = Padding(padding: padding, child: child);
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

    if (!highContrast && backgroundColor != Colors.transparent) {
      content = DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: isDark
              ? const <BoxShadow>[
                  BoxShadow(
                    color: Color(0x66000000),
                    blurRadius: 18,
                    spreadRadius: -10,
                    offset: Offset(0, 8),
                  ),
                ]
              : const <BoxShadow>[
                  BoxShadow(color: Color(0x0A0D1B31), blurRadius: 2, offset: Offset(0, 1)),
                  BoxShadow(
                    color: Color(0x140D1B31),
                    blurRadius: 14,
                    spreadRadius: -6,
                    offset: Offset(0, 6),
                  ),
                ],
        ),
        child: content,
      );
    }

    if (onTap != null) {
      content = MergeSemantics(
        child: Semantics(button: true, enabled: true, label: semanticLabel, child: content),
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
