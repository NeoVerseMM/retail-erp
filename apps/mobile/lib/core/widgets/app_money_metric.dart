import 'package:material_ui/material_ui.dart';

import '../money/money_formatter.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_card.dart';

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
    final baseStyle =
        style ?? AppTypography.bodyStrong(colors.textPrimary, myanmar: context.isMyanmarLocale);
    return Text(
      formatted,
      textAlign: textAlign,
      style: baseStyle.copyWith(fontFeatures: AppTypography.tabularFeatures),
    );
  }
}

/// Shared `DESIGN.md` KPI card with icon badge, uppercase label, tabular figure
/// value, and optional hint line.
class AppMetricTile extends StatelessWidget {
  const AppMetricTile({
    super.key,
    required this.label,
    required this.value,
    required this.icon,
    this.hint,
    this.accentColor,
    this.softBackgroundColor,
    this.onTap,
  });

  final String label;
  final String value;
  final IconData icon;
  final String? hint;
  final Color? accentColor;
  final Color? softBackgroundColor;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final fg = accentColor ?? colors.accent;
    final bg = softBackgroundColor ?? colors.accentSoft;

    return AppCard(
      onTap: onTap,
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            children: <Widget>[
              Container(
                padding: const EdgeInsets.all(AppSpacing.xs + 2),
                decoration: BoxDecoration(
                  color: bg,
                  borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                ),
                child: Icon(icon, size: 18, color: fg),
              ),
              const SizedBox(width: AppSpacing.sm),
              Expanded(
                child: Text(
                  label,
                  style: AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                ),
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.sm),
          Text(
            value,
            style: AppTypography.pageTitle(
              colors.textPrimary,
              myanmar: isMyanmar,
            ).copyWith(fontFeatures: AppTypography.tabularFeatures),
          ),
          if (hint != null) ...<Widget>[
            const SizedBox(height: AppSpacing.xs),
            Text(hint!, style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar)),
          ],
        ],
      ),
    );
  }
}
