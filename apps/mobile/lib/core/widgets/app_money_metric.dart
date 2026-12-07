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

/// Shared `DESIGN.md` KPI card with icon badge, label, tabular financial
/// value, optional hint line, and disclosure chevron when interactive (`onTap != null`).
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
    final fg = accentColor ?? colors.textSecondary;
    final bg = softBackgroundColor ?? colors.surfaceSubtle;
    final resolvedValueStyle = AppTypography.withMyanmarSafety(
      valueStyle ?? AppTypography.financialAmount(colors.textPrimary, myanmar: valueMyanmar),
      forceLineHeight: valueMyanmar,
    ).copyWith(fontFeatures: AppTypography.tabularFeatures);

    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                padding: const EdgeInsets.all(5),
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                ),
                child: Icon(icon, size: 15, color: fg),
              ),
              const SizedBox(width: 6),
              Expanded(
                child: Text(
                  label,
                  style: AppTypography.label(colors.textSecondary, myanmar: labelMyanmar),
                ),
              ),
              if (onTap != null) ...<Widget>[
                const SizedBox(width: AppSpacing.xs),
                Icon(Icons.chevron_right_rounded, size: 18, color: colors.textMuted),
              ],
            ],
          ),
          const SizedBox(height: 6),
          Text(value, style: resolvedValueStyle),
          if (hint != null) ...<Widget>[
            const SizedBox(height: 2),
            Text(hint!, style: AppTypography.caption(colors.textMuted, myanmar: hintMyanmar)),
          ],
        ],
      ),
    );
  }
}
