import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../enums/vela_enums.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Immutable option model for [VelaDropdownFilter].
@immutable
class VelaDropdownOption<T> {
  const VelaDropdownOption({
    required this.value,
    required this.label,
    this.icon,
    this.count,
    this.tone,
  });

  final T value;
  final String label;
  final IconData? icon;
  final int? count;
  final VelaStatusTone? tone;
}

/// Crisp, tactile 100% opaque Material 3 dropdown filter (`ADR-0027`).
///
/// Replaces horizontal chip overflow on invoice, receipt, and ledger filter bars
/// with a `>= 48 dp` accessible trigger button showing a leading filter icon,
/// active selection label, optional count badge, and a clean popup menu with
/// checkmarks and tabular item counts.
class VelaDropdownFilter<T> extends StatelessWidget {
  const VelaDropdownFilter({
    super.key,
    required this.options,
    required this.selectedValue,
    required this.onChanged,
    this.label,
    this.leadingIcon = Icons.filter_list_rounded,
    this.isMyanmar = false,
    this.expanded = false,
    this.isActive,
    this.semanticLabel,
  });

  final List<VelaDropdownOption<T>> options;
  final T selectedValue;
  final ValueChanged<T> onChanged;
  final String? label;
  final IconData leadingIcon;
  final bool isMyanmar;
  final bool expanded;
  final bool? isActive;
  final String? semanticLabel;

  int _findSelectedIndex() {
    for (var i = 0; i < options.length; i++) {
      if (options[i].value == selectedValue) {
        return i;
      }
    }
    return options.isNotEmpty ? 0 : -1;
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final selectedIndex = _findSelectedIndex();
    final selected = selectedIndex >= 0 ? options[selectedIndex] : null;

    final bool active =
        isActive ??
        (options.length > 1 && selected != null && selected.value != options.first.value);

    final String activeLabel = selected?.label ?? (label ?? '');
    final bool myLocale = isMyanmar || context.isMyanmarLocale;
    final bool labelHasMyanmar =
        label != null && (myLocale || VelaConstants.containsMyanmar(label!));
    final bool valueHasMyanmar = myLocale || VelaConstants.containsMyanmar(activeLabel);

    final Color bgColor = active
        ? colors.accentSoft
        : (isDark ? colors.surfaceSubtle : colors.surface);
    final Color fgColor = active ? colors.accent : colors.textPrimary;
    final Color iconColor = active ? colors.accent : colors.textSecondary;
    final Color borderColor = active
        ? colors.accent
        : (highContrast ? colors.controlBorder : colors.border);

    final double iconSize = responsive.iconSize(18, min: 16, max: 22);
    final double chevronSize = responsive.iconSize(20, min: 18, max: 24);
    final double textFontSize = responsive.fontSize(13.5, min: 12, max: 16);
    final double prefixFontSize = responsive.fontSize(12.5, min: 11.5, max: 14.5);

    final String resolvedSemantic =
        semanticLabel ??
        (label != null && label!.trim().isNotEmpty ? '$label: $activeLabel' : activeLabel);

    return PopupMenuButton<int>(
      initialValue: selectedIndex >= 0 ? selectedIndex : null,
      onSelected: (int index) {
        if (index >= 0 && index < options.length) {
          onChanged(options[index].value);
        }
      },
      tooltip: '',
      enabled: options.isNotEmpty,
      position: PopupMenuPosition.under,
      offset: const Offset(0, 6),
      elevation: VelaConstants.elevationMenu,
      color: colors.surfaceElevated,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(
        borderRadius: BorderRadius.circular(AppRadius.card),
        side: BorderSide(
          color: highContrast ? colors.controlBorder : colors.border,
          width: highContrast
              ? VelaConstants.borderWidthHighContrast
              : VelaConstants.borderWidthHairline,
        ),
      ),
      itemBuilder: (BuildContext menuContext) {
        final menuColors = menuContext.appColors;
        return List<PopupMenuEntry<int>>.generate(options.length, (int index) {
          final option = options[index];
          final isSelected = index == selectedIndex;
          final optionMyanmar = myLocale || VelaConstants.containsMyanmar(option.label);
          return PopupMenuItem<int>(
            value: index,
            height: VelaConstants.minTouchTarget,
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md),
            child: Row(
              children: <Widget>[
                if (option.icon != null) ...<Widget>[
                  Icon(
                    option.icon,
                    size: iconSize,
                    color: isSelected ? menuColors.accent : menuColors.textSecondary,
                  ),
                  const SizedBox(width: AppSpacing.sm),
                ],
                Expanded(
                  child: Text(
                    option.label,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.body(
                        isSelected ? menuColors.accent : menuColors.textPrimary,
                        myanmar: optionMyanmar,
                      ).copyWith(
                        fontSize: responsive.fontSize(14, min: 12.5, max: 16),
                        fontWeight: isSelected ? FontWeight.w600 : FontWeight.w400,
                      ),
                      forceLineHeight: optionMyanmar,
                    ),
                  ),
                ),
                if (option.count != null) ...<Widget>[
                  const SizedBox(width: AppSpacing.sm),
                  _CountBadge(
                    count: option.count!,
                    active: isSelected,
                    fontSize: responsive.fontSize(11.5, min: 11, max: 13.5),
                  ),
                ],
                const SizedBox(width: AppSpacing.sm),
                SizedBox(
                  width: iconSize,
                  child: isSelected
                      ? Icon(Icons.check_rounded, size: iconSize, color: menuColors.accent)
                      : null,
                ),
              ],
            ),
          );
        }, growable: false);
      },
      child: Semantics(
        label: resolvedSemantic,
        excludeSemantics: true,
        child: ConstrainedBox(
          constraints: const BoxConstraints(
            minWidth: VelaConstants.minTouchTarget,
            minHeight: VelaConstants.minTouchTarget,
          ),
          child: AnimatedContainer(
            duration: AppMotion.duration(context, AppMotion.micro),
            curve: AppMotion.curve(context, AppMotion.curveStandard),
            padding: EdgeInsets.symmetric(
              horizontal: responsive.isCompactPhone ? 12 : 14,
              vertical: 10,
            ),
            decoration: BoxDecoration(
              color: bgColor,
              borderRadius: BorderRadius.circular(AppRadius.control),
              border: Border.all(
                color: borderColor,
                width: active || highContrast
                    ? VelaConstants.borderWidthHighContrast
                    : VelaConstants.borderWidthHairline,
              ),
            ),
            child: Row(
              mainAxisSize: expanded ? MainAxisSize.max : MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                Icon(selected?.icon ?? leadingIcon, size: iconSize, color: iconColor),
                const SizedBox(width: AppSpacing.sm),
                if (expanded)
                  Expanded(
                    child: _TriggerText(
                      label: label,
                      activeLabel: activeLabel,
                      fgColor: fgColor,
                      mutedColor: colors.textSecondary,
                      labelHasMyanmar: labelHasMyanmar,
                      valueHasMyanmar: valueHasMyanmar,
                      prefixFontSize: prefixFontSize,
                      textFontSize: textFontSize,
                    ),
                  )
                else
                  Flexible(
                    child: _TriggerText(
                      label: label,
                      activeLabel: activeLabel,
                      fgColor: fgColor,
                      mutedColor: colors.textSecondary,
                      labelHasMyanmar: labelHasMyanmar,
                      valueHasMyanmar: valueHasMyanmar,
                      prefixFontSize: prefixFontSize,
                      textFontSize: textFontSize,
                    ),
                  ),
                if (selected?.count != null) ...<Widget>[
                  const SizedBox(width: AppSpacing.sm),
                  _CountBadge(
                    count: selected!.count!,
                    active: active,
                    fontSize: responsive.fontSize(11.5, min: 11, max: 13.5),
                  ),
                ],
                const SizedBox(width: AppSpacing.xs),
                Icon(Icons.keyboard_arrow_down_rounded, size: chevronSize, color: iconColor),
              ],
            ),
          ),
        ),
      ),
    );
  }
}

class _TriggerText extends StatelessWidget {
  const _TriggerText({
    required this.label,
    required this.activeLabel,
    required this.fgColor,
    required this.mutedColor,
    required this.labelHasMyanmar,
    required this.valueHasMyanmar,
    required this.prefixFontSize,
    required this.textFontSize,
  });

  final String? label;
  final String activeLabel;
  final Color fgColor;
  final Color mutedColor;
  final bool labelHasMyanmar;
  final bool valueHasMyanmar;
  final double prefixFontSize;
  final double textFontSize;

  @override
  Widget build(BuildContext context) {
    final hasPrefix = label != null && label!.trim().isNotEmpty;
    if (!hasPrefix) {
      return Text(
        activeLabel,
        maxLines: 1,
        overflow: TextOverflow.ellipsis,
        style: AppTypography.withMyanmarSafety(
          AppTypography.label(fgColor, myanmar: valueHasMyanmar).copyWith(fontSize: textFontSize),
          forceLineHeight: valueHasMyanmar,
        ),
      );
    }

    return Text.rich(
      TextSpan(
        children: <InlineSpan>[
          TextSpan(
            text: '${label!.trim()}: ',
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(
                mutedColor,
                myanmar: labelHasMyanmar,
              ).copyWith(fontSize: prefixFontSize),
              forceLineHeight: labelHasMyanmar,
            ),
          ),
          TextSpan(
            text: activeLabel,
            style: AppTypography.withMyanmarSafety(
              AppTypography.label(
                fgColor,
                myanmar: valueHasMyanmar,
              ).copyWith(fontSize: textFontSize),
              forceLineHeight: valueHasMyanmar,
            ),
          ),
        ],
      ),
      maxLines: 1,
      overflow: TextOverflow.ellipsis,
    );
  }
}

class _CountBadge extends StatelessWidget {
  const _CountBadge({required this.count, required this.active, required this.fontSize});

  final int count;
  final bool active;
  final double fontSize;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: 7, vertical: 2),
      decoration: BoxDecoration(
        color: active ? colors.primary : colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.badge),
      ),
      child: Text(
        '$count',
        style: AppTypography.label(active ? colors.onPrimary : colors.textSecondary)
            .copyWith(fontSize: fontSize, fontFeatures: AppTypography.tabularFeatures),
      ),
    );
  }
}
