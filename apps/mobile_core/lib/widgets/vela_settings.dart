import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'vela_status_badge.dart';

/// Modern iOS / Material 3 grouped opaque settings card container with automatic
/// subtle inset hairline dividers between child [VelaSettingsTile] items.
class VelaSettingsGroup extends StatelessWidget {
  const VelaSettingsGroup({
    super.key,
    required this.children,
    this.title,
    this.footer,
    this.dividerIndent = 64,
    this.isMyanmar = false,
  });

  final List<Widget> children;
  final String? title;
  final String? footer;
  final double dividerIndent;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final radius = BorderRadius.circular(AppRadius.card);

    final Color? borderColor = highContrast
        ? colors.controlBorder
        : (isDark ? colors.border : null);

    final List<Widget> rows = <Widget>[];
    for (var i = 0; i < children.length; i++) {
      if (i > 0) {
        rows.add(
          Divider(
            height: 1,
            thickness: VelaConstants.borderWidthHairline,
            indent: dividerIndent,
            endIndent: AppSpacing.lg,
            color: highContrast ? colors.controlBorder : colors.border,
          ),
        );
      }
      rows.add(children[i]);
    }

    Widget card = Material(
      color: colors.surface,
      elevation: VelaConstants.elevationNone,
      surfaceTintColor: Colors.transparent,
      clipBehavior: Clip.antiAlias,
      shape: RoundedRectangleBorder(
        borderRadius: radius,
        side: borderColor != null
            ? BorderSide(
                color: borderColor,
                width: highContrast
                    ? VelaConstants.borderWidthHighContrast
                    : VelaConstants.borderWidthHairline,
              )
            : BorderSide.none,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: rows,
      ),
    );

    if (!isDark && !highContrast) {
      card = DecoratedBox(
        decoration: BoxDecoration(
          borderRadius: radius,
          boxShadow: const <BoxShadow>[
            BoxShadow(color: Color(0x0D111625), blurRadius: 16, offset: Offset(0, 4)),
            BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
          ],
        ),
        child: card,
      );
    }

    return Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (title != null && title!.trim().isNotEmpty) ...<Widget>[
          Padding(
            padding: const EdgeInsets.only(left: AppSpacing.xs, bottom: AppSpacing.sm),
            child: Text(
              title!,
              style: AppTypography.withMyanmarSafety(
                AppTypography.label(
                  colors.textSecondary,
                  myanmar: myLocale || VelaConstants.containsMyanmar(title!),
                ).copyWith(fontSize: responsive.fontSize(12.5, min: 11.5, max: 14.5)),
                forceLineHeight: myLocale || VelaConstants.containsMyanmar(title!),
              ),
            ),
          ),
        ],
        card,
        if (footer != null && footer!.trim().isNotEmpty) ...<Widget>[
          Padding(
            padding: const EdgeInsets.only(left: AppSpacing.xs, top: AppSpacing.sm),
            child: Text(
              footer!,
              style: AppTypography.withMyanmarSafety(
                AppTypography.helperText(
                  colors.textMuted,
                  myanmar: myLocale || VelaConstants.containsMyanmar(footer!),
                ).copyWith(fontSize: responsive.fontSize(12, min: 11, max: 14)),
                forceLineHeight: myLocale || VelaConstants.containsMyanmar(footer!),
              ),
            ),
          ),
        ],
      ],
    );
  }
}

/// Interactive row inside a [VelaSettingsGroup] featuring a leading tonal icon
/// squircle, responsive Myanmar-safe title/subtitle, optional badge/chevron/switch,
/// and a guaranteed `>= 48 dp` accessible touch target.
class VelaSettingsTile extends StatelessWidget {
  const VelaSettingsTile({
    super.key,
    required this.title,
    this.subtitle,
    this.leadingIcon,
    this.leadingIconColor,
    this.leadingBackgroundColor,
    this.trailing,
    this.badgeLabel,
    this.badgeTone = VelaStatusTone.neutral,
    this.switchValue,
    this.onSwitchChanged,
    this.onTap,
    this.showChevron = true,
    this.isDestructive = false,
    this.semanticLabel,
    this.isMyanmar = false,
  });

  final String title;
  final String? subtitle;
  final IconData? leadingIcon;
  final Color? leadingIconColor;
  final Color? leadingBackgroundColor;
  final Widget? trailing;
  final String? badgeLabel;
  final VelaStatusTone badgeTone;
  final bool? switchValue;
  final ValueChanged<bool>? onSwitchChanged;
  final VoidCallback? onTap;
  final bool showChevron;
  final bool isDestructive;
  final String? semanticLabel;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final titleMyanmar = myLocale || VelaConstants.containsMyanmar(title);
    final subtitleMyanmar =
        subtitle != null && (myLocale || VelaConstants.containsMyanmar(subtitle!));

    final bool hasSwitch = switchValue != null && onSwitchChanged != null;
    final VoidCallback? effectiveTap = hasSwitch ? () => onSwitchChanged!(!switchValue!) : onTap;

    final Color resolvedIconBg =
        leadingBackgroundColor ?? (isDestructive ? colors.dangerSoft : colors.accentSoft);
    final Color resolvedIconFg =
        leadingIconColor ?? (isDestructive ? colors.danger : colors.accent);
    final Color resolvedTitleColor = isDestructive ? colors.danger : colors.textPrimary;
    final double iconBoxSize = responsive.isCompactPhone ? 34 : 38;

    Widget? resolvedTrailing;
    if (hasSwitch) {
      resolvedTrailing = Switch(value: switchValue!, onChanged: onSwitchChanged);
    } else if (trailing != null) {
      resolvedTrailing = trailing;
    } else if (badgeLabel != null || (effectiveTap != null && showChevron)) {
      resolvedTrailing = Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          if (badgeLabel != null) ...<Widget>[
            VelaStatusBadge(
              label: badgeLabel!,
              tone: badgeTone,
              compact: true,
              isMyanmar: myLocale,
            ),
            if (effectiveTap != null && showChevron) const SizedBox(width: AppSpacing.xs),
          ],
          if (effectiveTap != null && showChevron)
            Icon(
              Icons.chevron_right_rounded,
              size: responsive.iconSize(VelaConstants.iconMd),
              color: colors.textMuted,
            ),
        ],
      );
    }

    final Widget rowContent = ConstrainedBox(
      constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
      child: Padding(
        padding: EdgeInsets.symmetric(
          horizontal: responsive.cardPadding,
          vertical: responsive.isCompactPhone ? 10 : 12,
        ),
        child: Row(
          crossAxisAlignment: CrossAxisAlignment.center,
          children: <Widget>[
            if (leadingIcon != null) ...<Widget>[
              Container(
                width: iconBoxSize,
                height: iconBoxSize,
                decoration: BoxDecoration(
                  color: resolvedIconBg,
                  borderRadius: BorderRadius.circular(AppRadius.sm),
                ),
                alignment: Alignment.center,
                child: Icon(
                  leadingIcon,
                  size: responsive.iconSize(VelaConstants.iconMd, min: 17, max: 22),
                  color: resolvedIconFg,
                ),
              ),
              const SizedBox(width: AppSpacing.md),
            ],
            Expanded(
              child: Column(
                mainAxisSize: MainAxisSize.min,
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Text(
                    title,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.bodyStrong(
                        resolvedTitleColor,
                        myanmar: titleMyanmar,
                      ).copyWith(fontSize: responsive.fontSize(14.5, min: 13, max: 17)),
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
      ),
    );

    final Widget interactive = effectiveTap != null
        ? InkWell(onTap: effectiveTap, child: rowContent)
        : rowContent;

    if (semanticLabel != null) {
      return MergeSemantics(
        child: Semantics(label: semanticLabel, child: interactive),
      );
    }
    return MergeSemantics(child: interactive);
  }
}
