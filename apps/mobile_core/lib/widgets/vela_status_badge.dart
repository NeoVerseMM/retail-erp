import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Shared opaque pill status badge with WCAG 2.1 AA contrast across all 4 themes,
/// optional semantic icon, responsive scaling, and Myanmar Unicode line-height safety.
class VelaStatusBadge extends StatelessWidget {
  const VelaStatusBadge({
    super.key,
    required this.label,
    this.tone = VelaStatusTone.neutral,
    this.icon,
    this.compact = false,
    this.isMyanmar = false,
  });

  final String label;
  final VelaStatusTone tone;
  final IconData? icon;
  final bool compact;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final hasMyanmar = isMyanmar || context.isMyanmarLocale || VelaConstants.containsMyanmar(label);

    final ({Color bg, Color fg, Color border}) palette = switch (tone) {
      VelaStatusTone.neutral => (
        bg: colors.surfaceSubtle,
        fg: colors.textSecondary,
        border: colors.controlBorder,
      ),
      VelaStatusTone.info => (
        bg: colors.accentSoft,
        fg: colors.accent,
        border: colors.accentSoftBorder,
      ),
      VelaStatusTone.success => (
        bg: colors.successSoft,
        fg: colors.success,
        border: colors.successBorder,
      ),
      VelaStatusTone.warning => (
        bg: colors.warningSoft,
        fg: colors.warning,
        border: colors.warningBorder,
      ),
      VelaStatusTone.danger => (
        bg: colors.dangerSoft,
        fg: colors.danger,
        border: colors.dangerBorder,
      ),
      VelaStatusTone.accent => (
        bg: colors.primary,
        fg: colors.onPrimary,
        border: colors.primaryDeep,
      ),
    };

    final double fontSize = responsive.fontSize(compact ? 11.5 : 12.5, min: 11, max: 15);
    final double iconSize = responsive.iconSize(compact ? 13 : 14.5, min: 12, max: 18);
    final EdgeInsets padding = EdgeInsets.symmetric(
      horizontal: compact ? 8 : 10,
      vertical: hasMyanmar ? (compact ? 3.5 : 5) : (compact ? 3 : 4),
    );

    return AnimatedContainer(
      duration: AppMotion.duration(context, AppMotion.feedback),
      curve: AppMotion.curve(context, AppMotion.curveStandard),
      padding: padding,
      decoration: BoxDecoration(
        color: palette.bg,
        borderRadius: BorderRadius.circular(AppRadius.badge),
        border: highContrast
            ? Border.all(color: palette.border, width: VelaConstants.borderWidthHairline)
            : null,
      ),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.center,
        children: <Widget>[
          if (icon != null) ...<Widget>[
            Icon(icon, size: iconSize, color: palette.fg),
            SizedBox(width: compact ? 4 : 5),
          ],
          Flexible(
            child: Text(
              label,
              softWrap: true,
              style: AppTypography.withMyanmarSafety(
                AppTypography.label(palette.fg, myanmar: hasMyanmar).copyWith(fontSize: fontSize),
                forceLineHeight: hasMyanmar,
              ),
            ),
          ),
        ],
      ),
    );
  }
}
