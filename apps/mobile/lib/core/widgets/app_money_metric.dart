import 'package:material_ui/material_ui.dart';

import '../money/money_formatter.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_card.dart';

final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

/// Shared `DESIGN.md` monetary value text using exact `Decimal` formatting and
/// mandatory tabular numerals (`FontFeature.tabularFigures()`).
class AppMoneyText extends StatelessWidget {
  const AppMoneyText({
    super.key,
    required this.amount,
    required this.currency,
    required this.scale,
    this.style,
    this.textAlign,
  });

  final String amount;
  final String currency;
  final int scale;
  final TextStyle? style;
  final TextAlign? textAlign;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final formatted = MoneyFormatter.formatMoney(amount, scale: scale, currency: currency);
    final hasMyanmar = context.isMyanmarLocale || _myanmarScriptPattern.hasMatch(formatted);
    final baseStyle = style ?? AppTypography.bodyStrong(colors.textPrimary, myanmar: hasMyanmar);
    return Text(
      formatted,
      textAlign: textAlign,
      style: AppTypography.withMyanmarSafety(
        baseStyle,
        forceLineHeight: hasMyanmar,
      ).copyWith(fontFeatures: AppTypography.tabularFeatures),
    );
  }
}

/// Shared Indigo Ledger KPI card (`DESIGN.md`) with circular tinted icon badge,
/// label, tabular financial value, optional hint line, and disclosure chevron
/// when interactive (`onTap != null`).
class AppMetricTile extends StatelessWidget {
  const AppMetricTile({
    super.key,
    required this.label,
    required this.value,
    required this.icon,
    this.hint,
    this.valueStyle,
    this.accentColor,
    this.softBackgroundColor,
    this.onTap,
  });

  final String label;
  final String value;
  final IconData icon;
  final String? hint;
  final TextStyle? valueStyle;
  final Color? accentColor;
  final Color? softBackgroundColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final labelMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(label);
    final valueMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(value);
    final hintMyanmar = hint != null && (isMyanmar || _myanmarScriptPattern.hasMatch(hint!));
    final fg = accentColor ?? colors.accent;
    final bg = softBackgroundColor ?? colors.accentSoft;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final resolvedValueStyle = AppTypography.withMyanmarSafety(
      valueStyle ?? AppTypography.financialAmount(colors.textPrimary, myanmar: valueMyanmar),
      forceLineHeight: valueMyanmar,
    ).copyWith(fontFeatures: AppTypography.tabularFeatures);

    final valueWidget = isLargeText
        ? Text(value, style: resolvedValueStyle)
        : FittedBox(
            fit: BoxFit.scaleDown,
            alignment: AlignmentDirectional.centerStart,
            child: Text(value, maxLines: 1, softWrap: false, style: resolvedValueStyle),
          );

    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(AppSpacing.md + 2),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        mainAxisAlignment: MainAxisAlignment.spaceBetween,
        children: <Widget>[
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              Row(
                children: <Widget>[
                  ExcludeSemantics(
                    child: Container(
                      width: 34,
                      height: 34,
                      decoration: BoxDecoration(color: bg, shape: BoxShape.circle),
                      alignment: Alignment.center,
                      child: Icon(icon, size: 17, color: fg),
                    ),
                  ),
                  const Spacer(),
                  if (onTap != null)
                    Icon(Icons.chevron_right_rounded, size: 18, color: colors.textMuted),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              Text(label, style: AppTypography.caption(colors.textMuted, myanmar: labelMyanmar)),
              const SizedBox(height: 3),
              valueWidget,
            ],
          ),
          if (hint != null) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(
              hint!,
              maxLines: isLargeText ? 3 : 1,
              overflow: isLargeText ? TextOverflow.visible : TextOverflow.ellipsis,
              style: AppTypography.helperText(
                colors.textMuted,
                myanmar: hintMyanmar,
              ).copyWith(fontFeatures: AppTypography.tabularFeatures),
            ),
          ],
        ],
      ),
    );
  }
}
