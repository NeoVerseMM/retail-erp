import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
import '../constants/vela_constants.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Sculpted POS quantity capsule stepper using exact arbitrary-precision
/// [Decimal] arithmetic (`ADR-0014` / `ADR-0018`, zero IEEE-754 `double` math).
///
/// Automatically morphs its decrement button into a crimson Trash action when
/// `Decimal.parse(quantity) <= Decimal.parse(minQuantity)` and [onRemove] is
/// supplied with [showTrashAtMin] enabled. Enforces `>= 48 × 48 dp` accessible
/// touch targets on both buttons with a subtle `0.90` tactile press bounce that
/// disables cleanly under Reduce Motion.
class VelaQtyStepper extends StatelessWidget {
  const VelaQtyStepper({
    super.key,
    required this.quantity,
    this.step = '1',
    this.minQuantity = '1',
    this.maxQuantity,
    required this.onChanged,
    this.onRemove,
    this.showTrashAtMin = true,
    this.enabled = true,
    this.compact = false,
    this.isMyanmar = false,
    this.itemLabel,
    this.enableHaptics = true,
  });

  final String quantity;
  final String step;
  final String minQuantity;
  final String? maxQuantity;
  final ValueChanged<String> onChanged;
  final VoidCallback? onRemove;
  final bool showTrashAtMin;
  final bool enabled;
  final bool compact;
  final bool isMyanmar;
  final String? itemLabel;
  final bool enableHaptics;

  static Decimal _parsePositiveStep(String raw) {
    final parsed = Decimal.tryParse(raw.trim());
    if (parsed == null || parsed <= Decimal.zero) {
      return Decimal.one;
    }
    return parsed;
  }

  void _triggerHaptic() {
    if (enableHaptics) {
      unawaited(HapticFeedback.selectionClick());
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final myLocale = isMyanmar || context.isMyanmarLocale;

    final Decimal currentQty = Decimal.tryParse(quantity.trim()) ?? Decimal.zero;
    final Decimal stepDecimal = _parsePositiveStep(step);
    final Decimal minDecimal = Decimal.tryParse(minQuantity.trim()) ?? Decimal.one;
    final Decimal? maxDecimal = maxQuantity != null ? Decimal.tryParse(maxQuantity!.trim()) : null;

    final bool isAtOrBelowMin = currentQty <= minDecimal;
    final bool isTrashMode = isAtOrBelowMin && onRemove != null && showTrashAtMin;
    final bool canDecrement = enabled && (isTrashMode || !isAtOrBelowMin);
    final bool canIncrement = enabled && (maxDecimal == null || currentQty < maxDecimal);

    final String displayValue = currentQty.toString();
    final String? trimmedItem = itemLabel?.trim();
    final bool hasItem = trimmedItem != null && trimmedItem.isNotEmpty;

    final String decrementLabel = isTrashMode
        ? (myLocale
              ? (hasItem ? '$trimmedItem ဖယ်ရှားမည်' : 'ပစ္စည်း ဖယ်ရှားမည်')
              : (hasItem ? 'Remove $trimmedItem' : 'Remove item'))
        : (myLocale
              ? (hasItem ? '$trimmedItem အရေအတွက် လျှော့မည်' : 'အရေအတွက် လျှော့မည်')
              : (hasItem ? 'Decrease quantity of $trimmedItem' : 'Decrease quantity'));

    final String incrementLabel = myLocale
        ? (hasItem ? '$trimmedItem အရေအတွက် တိုးမည်' : 'အရေအတွက် တိုးမည်')
        : (hasItem ? 'Increase quantity of $trimmedItem' : 'Increase quantity');

    void handleDecrement() {
      _triggerHaptic();
      if (isTrashMode) {
        onRemove!();
        return;
      }
      final Decimal next = currentQty - stepDecimal;
      final Decimal clamped = next < minDecimal ? minDecimal : next;
      onChanged(clamped.toString());
    }

    void handleIncrement() {
      _triggerHaptic();
      final Decimal next = currentQty + stepDecimal;
      final Decimal clamped = maxDecimal != null && next > maxDecimal ? maxDecimal : next;
      onChanged(clamped.toString());
    }

    final double circleDiameter = compact ? 32 : 36;
    final double capsuleVerticalInset = compact ? 4 : 2;
    final double capsuleBorderWidth = highContrast
        ? VelaConstants.borderWidthHighContrast
        : VelaConstants.borderWidthHairline;

    return Opacity(
      opacity: enabled ? 1.0 : 0.5,
      child: ConstrainedBox(
        constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
        child: Stack(
          alignment: Alignment.center,
          children: <Widget>[
            Positioned(
              left: 2,
              right: 2,
              top: capsuleVerticalInset,
              bottom: capsuleVerticalInset,
              child: IgnorePointer(
                child: DecoratedBox(
                  decoration: BoxDecoration(
                    color: colors.surfaceSubtle,
                    borderRadius: BorderRadius.circular(AppRadius.pill),
                    border: Border.all(
                      color: highContrast ? colors.controlBorder : colors.border,
                      width: capsuleBorderWidth,
                    ),
                  ),
                ),
              ),
            ),
            Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                _VelaStepperCircleButton(
                  buttonKey: ValueKey<String>(
                    isTrashMode ? 'vela_qty_stepper_trash' : 'vela_qty_stepper_decrement',
                  ),
                  icon: isTrashMode ? Icons.delete_outline_rounded : Icons.remove_rounded,
                  semanticLabel: decrementLabel,
                  diameter: circleDiameter,
                  iconSize: compact ? 16 : 18,
                  isDanger: isTrashMode,
                  isDark: isDark,
                  highContrast: highContrast,
                  onTap: canDecrement ? handleDecrement : null,
                ),
                ConstrainedBox(
                  constraints: BoxConstraints(minWidth: compact ? 30 : 38),
                  child: Padding(
                    padding: EdgeInsets.symmetric(horizontal: compact ? 4 : 6),
                    child: Semantics(
                      liveRegion: true,
                      value: displayValue,
                      child: Text(
                        displayValue,
                        key: const ValueKey<String>('vela_qty_stepper_value'),
                        textAlign: TextAlign.center,
                        maxLines: 1,
                        style: AppTypography.bodyStrong(colors.textPrimary).copyWith(
                          fontSize: responsive.fontSize(compact ? 14 : 15.5, min: 13, max: 18),
                          fontWeight: FontWeight.w700,
                          fontFeatures: AppTypography.tabularFeatures,
                        ),
                      ),
                    ),
                  ),
                ),
                _VelaStepperCircleButton(
                  buttonKey: const ValueKey<String>('vela_qty_stepper_increment'),
                  icon: Icons.add_rounded,
                  semanticLabel: incrementLabel,
                  diameter: circleDiameter,
                  iconSize: compact ? 16 : 18,
                  isDanger: false,
                  isDark: isDark,
                  highContrast: highContrast,
                  onTap: canIncrement ? handleIncrement : null,
                ),
              ],
            ),
          ],
        ),
      ),
    );
  }
}

class _VelaStepperCircleButton extends StatelessWidget {
  const _VelaStepperCircleButton({
    required this.buttonKey,
    required this.icon,
    required this.semanticLabel,
    required this.diameter,
    required this.iconSize,
    required this.isDanger,
    required this.isDark,
    required this.highContrast,
    required this.onTap,
  });

  final Key buttonKey;
  final IconData icon;
  final String semanticLabel;
  final double diameter;
  final double iconSize;
  final bool isDanger;
  final bool isDark;
  final bool highContrast;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final enabled = onTap != null;

    final Color fillColor = isDanger
        ? colors.dangerSoft
        : (isDark ? colors.surfaceElevated : colors.surface);
    final Color borderColor = isDanger
        ? (highContrast ? colors.danger : colors.dangerBorder)
        : (highContrast ? colors.controlBorder : colors.border);
    final Color iconColor = !enabled
        ? colors.textMuted
        : (isDanger ? colors.danger : colors.textPrimary);

    final List<BoxShadow> shadow = !enabled || isDanger || isDark || highContrast
        ? const <BoxShadow>[]
        : const <BoxShadow>[
            BoxShadow(color: Color(0x14111625), blurRadius: 4, offset: Offset(0, 1)),
          ];

    return VelaScaleTap(
      enabled: enabled,
      pressedScale: 0.90,
      child: MergeSemantics(
        child: Semantics(
          button: true,
          enabled: enabled,
          label: semanticLabel,
          child: Tooltip(
            message: semanticLabel,
            excludeFromSemantics: true,
            child: Material(
              color: Colors.transparent,
              child: InkResponse(
                key: buttonKey,
                onTap: onTap,
                customBorder: const CircleBorder(),
                radius: diameter / 2 + 4,
                child: SizedBox(
                  width: VelaConstants.minTouchTarget,
                  height: VelaConstants.minTouchTarget,
                  child: Center(
                    child: ExcludeSemantics(
                      child: AnimatedContainer(
                        duration: AppMotion.duration(context, AppMotion.fast),
                        curve: AppMotion.curve(context, AppMotion.curveStandard),
                        width: diameter,
                        height: diameter,
                        decoration: BoxDecoration(
                          color: fillColor,
                          shape: BoxShape.circle,
                          border: Border.all(
                            color: borderColor,
                            width: highContrast
                                ? VelaConstants.borderWidthHighContrast
                                : VelaConstants.borderWidthHairline,
                          ),
                          boxShadow: shadow,
                        ),
                        alignment: Alignment.center,
                        child: AnimatedSwitcher(
                          duration: AppMotion.duration(context, AppMotion.micro),
                          switchInCurve: AppMotion.curve(context, AppMotion.curveEnter),
                          switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
                          child: Icon(
                            icon,
                            key: ValueKey<IconData>(icon),
                            size: iconSize,
                            color: iconColor,
                          ),
                        ),
                      ),
                    ),
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
