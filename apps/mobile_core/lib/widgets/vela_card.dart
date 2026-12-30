import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_button.dart';

/// Unified 100% opaque tonal surface card (`ADR-0023` / `ADR-0027`).
///
/// Renders with a soft elevation shadow in light mode, a crisp hairline border
/// in dark and high-contrast modes, responsive inner padding via [VelaResponsiveData],
/// and an accessible `>= 48 dp` tap surface when [onTap] is provided.
class VelaCard extends StatelessWidget {
  const VelaCard({
    super.key,
    required this.child,
    this.padding,
    this.margin,
    this.onTap,
    this.backgroundColor,
    this.borderColor,
    this.borderRadius = AppRadius.card,
    this.elevated = true,
    this.semanticLabel,
  });

  final Widget child;
  final EdgeInsetsGeometry? padding;
  final EdgeInsetsGeometry? margin;
  final VoidCallback? onTap;
  final Color? backgroundColor;
  final Color? borderColor;
  final double borderRadius;
  final bool elevated;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final radius = BorderRadius.circular(borderRadius);

    final Color? resolvedBorder =
        borderColor ?? (highContrast ? colors.controlBorder : (isDark ? colors.border : null));

    final shape = RoundedRectangleBorder(
      borderRadius: radius,
      side: resolvedBorder != null
          ? BorderSide(
              color: resolvedBorder,
              width: highContrast
                  ? VelaConstants.borderWidthHighContrast
                  : VelaConstants.borderWidthHairline,
            )
          : BorderSide.none,
    );

    final Widget inner = Padding(padding: padding ?? responsive.cardContentPadding, child: child);

    Widget surface = Material(
      color: backgroundColor ?? colors.surface,
      elevation: VelaConstants.elevationNone,
      surfaceTintColor: Colors.transparent,
      shape: shape,
      clipBehavior: Clip.antiAlias,
      child: onTap != null
          ? InkWell(
              onTap: onTap,
              borderRadius: radius,
              child: ConstrainedBox(
                constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
                child: inner,
              ),
            )
          : inner,
    );

    if (elevated && !isDark && !highContrast) {
      surface = DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: const <BoxShadow>[
            BoxShadow(color: Color(0x0D111625), blurRadius: 16, offset: Offset(0, 4)),
            BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
          ],
        ),
        child: surface,
      );
    }

    if (onTap != null) {
      surface = VelaScaleTap(
        enabled: true,
        child: MergeSemantics(
          child: Semantics(button: true, enabled: true, label: semanticLabel, child: surface),
        ),
      );
    } else if (semanticLabel != null) {
      surface = Semantics(label: semanticLabel, child: surface);
    }

    if (margin != null) {
      surface = Padding(padding: margin!, child: surface);
    }
    return surface;
  }
}

/// Proportionate section header pairing a responsive title, optional subtitle
/// and icon, and an optional `>= 48 dp` trailing action button or custom widget.
class VelaSectionHeader extends StatelessWidget {
  const VelaSectionHeader({
    super.key,
    required this.title,
    this.subtitle,
    this.leadingIcon,
    this.actionLabel,
    this.onAction,
    this.trailing,
    this.padding = EdgeInsets.zero,
    this.isMyanmar = false,
  });

  final String title;
  final String? subtitle;
  final IconData? leadingIcon;
  final String? actionLabel;
  final VoidCallback? onAction;
  final Widget? trailing;
  final EdgeInsetsGeometry padding;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final titleMyanmar =
        isMyanmar || context.isMyanmarLocale || VelaConstants.containsMyanmar(title);
    final subtitleMyanmar =
        subtitle != null &&
        (isMyanmar || context.isMyanmarLocale || VelaConstants.containsMyanmar(subtitle!));

    final Widget? resolvedTrailing =
        trailing ??
        (actionLabel != null && onAction != null
            ? VelaButton(
                label: actionLabel!,
                onPressed: onAction,
                variant: VelaButtonVariant.ghost,
                size: VelaButtonSize.compact,
                isMyanmar: isMyanmar,
              )
            : null);

    return Padding(
      padding: padding,
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          if (leadingIcon != null) ...<Widget>[
            Icon(
              leadingIcon,
              size: responsive.iconSize(VelaConstants.iconMd),
              color: colors.accent,
            ),
            const SizedBox(width: AppSpacing.sm),
          ],
          Expanded(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  title,
                  style: AppTypography.withMyanmarSafety(
                    AppTypography.sectionTitle(
                      colors.textPrimary,
                      myanmar: titleMyanmar,
                    ).copyWith(fontSize: responsive.fontSize(16, min: 14, max: 20)),
                    forceLineHeight: titleMyanmar,
                  ),
                ),
                if (subtitle != null && subtitle!.trim().isNotEmpty) ...<Widget>[
                  const SizedBox(height: 2),
                  Text(
                    subtitle!,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.caption(
                        colors.textSecondary,
                        myanmar: subtitleMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(12.5, min: 11.5, max: 15)),
                      forceLineHeight: subtitleMyanmar,
                    ),
                  ),
                ],
              ],
            ),
          ),
          if (resolvedTrailing != null) ...<Widget>[
            const SizedBox(width: AppSpacing.sm),
            resolvedTrailing,
          ],
        ],
      ),
    );
  }
}
