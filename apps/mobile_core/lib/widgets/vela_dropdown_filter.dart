import 'dart:async';
import 'dart:math' as math;

import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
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

/// Crisp, tactile 100% opaque Material 3 capsule pill dropdown filter with an
/// anchored floating popover (`ADR-0023` & `ADR-0027`).
///
/// Replaces horizontal chip overflow on invoice, receipt, and ledger filter bars
/// with a `>= 48 dp` accessible capsule pill trigger showing a leading filter
/// icon, active selection label, optional tabular count badge, rotating chevron,
/// and an anchored `18 dp` rounded floating popover with automatic upward flip,
/// viewport horizontal clamping, outside-tap & Escape dismissal, and OS Reduce
/// Motion parity (zero `BackdropFilter`).
class VelaDropdownFilter<T> extends StatefulWidget {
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

  @override
  State<VelaDropdownFilter<T>> createState() => _VelaDropdownFilterState<T>();
}

class _VelaDropdownFilterState<T> extends State<VelaDropdownFilter<T>> {
  static const Duration _popoverDuration = Duration(milliseconds: 210);
  static const Duration _popoverReverseDuration = Duration(milliseconds: 150);
  static const double _popoverRadius = 14;
  static const double _popoverEdgeMargin = 10;
  static const double _popoverGap = 5;
  static const double _popoverMinWidth = 176;
  static const double _popoverMaxHeight = 296;
  static const double _visualTriggerHeight = 38;

  final GlobalKey _triggerKey = GlobalKey();
  bool _isOpen = false;

  int _findSelectedIndex() {
    for (var i = 0; i < widget.options.length; i++) {
      if (widget.options[i].value == widget.selectedValue) {
        return i;
      }
    }
    return widget.options.isNotEmpty ? 0 : -1;
  }

  Future<void> _openMenu() async {
    if (_isOpen || widget.options.isEmpty) {
      return;
    }

    final NavigatorState navigator = Navigator.of(context);
    final RenderBox? triggerBox = _triggerKey.currentContext?.findRenderObject() as RenderBox?;
    final RenderBox? overlayBox = navigator.overlay?.context.findRenderObject() as RenderBox?;
    final Size overlaySize = overlayBox?.size ?? MediaQuery.sizeOf(context);
    final Offset triggerOffset = triggerBox != null
        ? triggerBox.localToGlobal(Offset.zero, ancestor: overlayBox)
        : Offset.zero;
    final Size triggerSize = triggerBox?.size ?? const Size(160, VelaConstants.minTouchTarget);
    final Rect triggerRect = triggerOffset & triggerSize;

    final EdgeInsets viewPadding = MediaQuery.paddingOf(context);
    final EdgeInsets viewInsets = MediaQuery.viewInsetsOf(context);

    final double estimatedHeight =
        12 +
        (widget.options.length * VelaConstants.minTouchTarget) +
        (math.max(0, widget.options.length - 1) * 2);
    final double topBound = viewPadding.top + _popoverEdgeMargin;
    final double bottomBound =
        overlaySize.height - math.max(viewPadding.bottom, viewInsets.bottom) - _popoverEdgeMargin;

    final double spaceBelow = (bottomBound - (triggerRect.bottom + _popoverGap)).clamp(
      0.0,
      overlaySize.height,
    );
    final double spaceAbove = (triggerRect.top - _popoverGap - topBound).clamp(
      0.0,
      overlaySize.height,
    );

    final bool openUpward =
        spaceBelow < math.min(estimatedHeight, _popoverMaxHeight) && spaceAbove > spaceBelow;
    final double availableHeight = openUpward ? spaceAbove : spaceBelow;
    final double maxMenuHeight = math.min(
      _popoverMaxHeight,
      math.max(VelaConstants.minTouchTarget + 12, availableHeight),
    );

    final double maxAllowedWidth = math.max(160.0, overlaySize.width - (_popoverEdgeMargin * 2));
    final double menuWidth = math.min(
      math.max(triggerSize.width, _popoverMinWidth),
      maxAllowedWidth,
    );

    double menuLeft = triggerRect.left;
    if (menuLeft + menuWidth > overlaySize.width - _popoverEdgeMargin) {
      menuLeft = overlaySize.width - _popoverEdgeMargin - menuWidth;
    }
    if (menuLeft < _popoverEdgeMargin) {
      menuLeft = _popoverEdgeMargin;
    }

    final double? anchorTop = openUpward ? null : triggerRect.bottom + _popoverGap;
    final double? anchorBottom = openUpward
        ? overlaySize.height - (triggerRect.top - _popoverGap)
        : null;

    final bool reduceMotion = AppMotion.shouldReduceMotion(context);
    final bool myLocale = widget.isMyanmar || context.isMyanmarLocale;
    final int selectedIndex = _findSelectedIndex();
    final CapturedThemes capturedThemes = InheritedTheme.capture(
      from: context,
      to: navigator.context,
    );

    setState(() => _isOpen = true);

    final int? pickedIndex = await navigator.push<int>(
      _VelaDropdownPopoverRoute<T>(
        options: List<VelaDropdownOption<T>>.unmodifiable(widget.options),
        selectedIndex: selectedIndex,
        menuLeft: menuLeft,
        anchorTop: anchorTop,
        anchorBottom: anchorBottom,
        menuWidth: menuWidth,
        maxMenuHeight: maxMenuHeight,
        openUpward: openUpward,
        reduceMotion: reduceMotion,
        myLocale: myLocale,
        capturedThemes: capturedThemes,
        barrierLabelText: myLocale ? 'မီနူးပိတ်မည်' : 'Dismiss menu',
        openDuration: _popoverDuration,
        closeDuration: _popoverReverseDuration,
        popoverRadius: _popoverRadius,
      ),
    );

    if (!mounted) {
      return;
    }
    setState(() => _isOpen = false);

    if (pickedIndex != null && pickedIndex >= 0 && pickedIndex < widget.options.length) {
      widget.onChanged(widget.options[pickedIndex].value);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final highContrast = context.isHighContrast;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final selectedIndex = _findSelectedIndex();
    final selected = selectedIndex >= 0 ? widget.options[selectedIndex] : null;

    final bool active =
        widget.isActive ??
        (widget.options.length > 1 &&
            selected != null &&
            selected.value != widget.options.first.value);

    final String activeLabel = selected?.label ?? (widget.label ?? '');
    final bool myLocale = widget.isMyanmar || context.isMyanmarLocale;
    final bool labelHasMyanmar =
        widget.label != null && (myLocale || VelaConstants.containsMyanmar(widget.label!));
    final bool valueHasMyanmar = myLocale || VelaConstants.containsMyanmar(activeLabel);

    final Color fgColor = active ? colors.accent : colors.textPrimary;
    final Color iconColor = active || _isOpen ? colors.accent : colors.textSecondary;
    final Color borderColor = _isOpen
        ? colors.accent
        : active
        ? (highContrast ? colors.accent : colors.accentSoftBorder)
        : (highContrast ? colors.controlBorder : colors.border);
    final double borderWidth = _isOpen
        ? VelaConstants.borderWidthFocus
        : (highContrast
              ? VelaConstants.borderWidthHighContrast
              : VelaConstants.borderWidthHairline);

    final double iconSize = responsive.iconSize(15.5, min: 14, max: 18);
    final double chevronSize = responsive.iconSize(17.5, min: 16, max: 20);
    final double textFontSize = responsive.fontSize(12.5, min: 11.5, max: 14.5);
    final double prefixFontSize = responsive.fontSize(12, min: 11, max: 13.5);

    final String resolvedSemantic =
        widget.semanticLabel ??
        (widget.label != null && widget.label!.trim().isNotEmpty
            ? '${widget.label}: $activeLabel'
            : activeLabel);

    final BorderRadius pillRadius = BorderRadius.circular(AppRadius.pill);

    final BoxDecoration triggerDecoration = active
        ? BoxDecoration(
            color: colors.accentSoft,
            borderRadius: pillRadius,
            border: Border.all(color: borderColor, width: borderWidth),
          )
        : highContrast
        ? BoxDecoration(
            color: isDark ? colors.surfaceSubtle : colors.surface,
            borderRadius: pillRadius,
            border: Border.all(color: borderColor, width: borderWidth),
          )
        : BoxDecoration(
            gradient: LinearGradient(
              begin: Alignment.topCenter,
              end: Alignment.bottomCenter,
              colors: isDark
                  ? const <Color>[Color(0xFF1D212F), Color(0xFF161A24)]
                  : const <Color>[Color(0xFFFFFFFF), Color(0xFFF8FAFE)],
            ),
            borderRadius: pillRadius,
            border: Border.all(color: borderColor, width: borderWidth),
            boxShadow: <BoxShadow>[
              BoxShadow(
                color: isDark
                    ? Colors.black.withValues(alpha: 0.24)
                    : const Color(0xFF0D1B31).withValues(alpha: 0.05),
                blurRadius: 8,
                spreadRadius: -2,
                offset: const Offset(0, 2),
              ),
            ],
          );

    final Widget pillTrigger = DecoratedBox(
      key: _triggerKey,
      decoration: triggerDecoration,
      child: ClipRRect(
        borderRadius: pillRadius,
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            onTap: widget.options.isNotEmpty ? () => unawaited(_openMenu()) : null,
            customBorder: AppRadius.pillShape,
            splashColor: colors.accent.withValues(alpha: 0.12),
            highlightColor: colors.accent.withValues(alpha: 0.06),
            hoverColor: colors.accentSoft.withValues(alpha: 0.5),
            child: ConstrainedBox(
              constraints: const BoxConstraints(
                minWidth: VelaConstants.minTouchTarget,
                minHeight: _visualTriggerHeight,
              ),
              child: Padding(
                padding: EdgeInsets.symmetric(
                  horizontal: responsive.isCompactPhone ? 10 : 12,
                  vertical: 6,
                ),
                child: Row(
                  mainAxisSize: widget.expanded ? MainAxisSize.max : MainAxisSize.min,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: <Widget>[
                    Icon(selected?.icon ?? widget.leadingIcon, size: iconSize, color: iconColor),
                    const SizedBox(width: 6),
                    if (widget.expanded)
                      Expanded(
                        child: _TriggerText(
                          label: widget.label,
                          activeLabel: activeLabel,
                          fgColor: fgColor,
                          mutedColor: colors.textSecondary,
                          labelHasMyanmar: labelHasMyanmar,
                          valueHasMyanmar: valueHasMyanmar,
                          prefixFontSize: prefixFontSize,
                          textFontSize: textFontSize,
                          active: active,
                        ),
                      )
                    else
                      Flexible(
                        child: _TriggerText(
                          label: widget.label,
                          activeLabel: activeLabel,
                          fgColor: fgColor,
                          mutedColor: colors.textSecondary,
                          labelHasMyanmar: labelHasMyanmar,
                          valueHasMyanmar: valueHasMyanmar,
                          prefixFontSize: prefixFontSize,
                          textFontSize: textFontSize,
                          active: active,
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
                    AnimatedRotation(
                      turns: _isOpen ? 0.5 : 0.0,
                      duration: AppMotion.duration(context, _popoverDuration),
                      curve: AppMotion.curve(context, AppMotion.curveStandard),
                      child: Icon(
                        Icons.keyboard_arrow_down_rounded,
                        size: chevronSize,
                        color: iconColor,
                      ),
                    ),
                  ],
                ),
              ),
            ),
          ),
        ),
      ),
    );

    return VelaScaleTap(
      enabled: widget.options.isNotEmpty,
      pressedScale: 0.985,
      child: Semantics(
        button: true,
        enabled: widget.options.isNotEmpty,
        label: resolvedSemantic,
        excludeSemantics: true,
        child: GestureDetector(
          behavior: HitTestBehavior.opaque,
          excludeFromSemantics: true,
          onTap: widget.options.isNotEmpty ? () => unawaited(_openMenu()) : null,
          child: ConstrainedBox(
            constraints: const BoxConstraints(
              minWidth: VelaConstants.minTouchTarget,
              minHeight: VelaConstants.minTouchTarget,
            ),
            child: Align(
              alignment: Alignment.center,
              widthFactor: widget.expanded ? null : 1,
              heightFactor: 1,
              child: pillTrigger,
            ),
          ),
        ),
      ),
    );
  }
}

class _VelaDropdownPopoverRoute<T> extends PopupRoute<int> {
  _VelaDropdownPopoverRoute({
    required this.options,
    required this.selectedIndex,
    required this.menuLeft,
    required this.anchorTop,
    required this.anchorBottom,
    required this.menuWidth,
    required this.maxMenuHeight,
    required this.openUpward,
    required this.reduceMotion,
    required this.myLocale,
    required this.capturedThemes,
    required this.barrierLabelText,
    required this.openDuration,
    required this.closeDuration,
    required this.popoverRadius,
  });

  final List<VelaDropdownOption<T>> options;
  final int selectedIndex;
  final double menuLeft;
  final double? anchorTop;
  final double? anchorBottom;
  final double menuWidth;
  final double maxMenuHeight;
  final bool openUpward;
  final bool reduceMotion;
  final bool myLocale;
  final CapturedThemes capturedThemes;
  final String barrierLabelText;
  final Duration openDuration;
  final Duration closeDuration;
  final double popoverRadius;

  @override
  Color? get barrierColor => Colors.transparent;

  @override
  bool get barrierDismissible => true;

  @override
  String get barrierLabel => barrierLabelText;

  @override
  Duration get transitionDuration => reduceMotion ? Duration.zero : openDuration;

  @override
  Duration get reverseTransitionDuration => reduceMotion ? Duration.zero : closeDuration;

  @override
  Widget buildPage(
    BuildContext context,
    Animation<double> animation,
    Animation<double> secondaryAnimation,
  ) {
    final Widget menuContent = Builder(
      builder: (BuildContext themedContext) {
        final colors = themedContext.appColors;
        final responsive = themedContext.velaResponsive;
        final highContrast = themedContext.isHighContrast;
        final isDark = Theme.of(themedContext).brightness == Brightness.dark;
        final double iconSize = responsive.iconSize(18, min: 16, max: 22);
        final double optionFontSize = responsive.fontSize(14, min: 12.5, max: 16);
        final double countFontSize = responsive.fontSize(11.5, min: 11, max: 13.5);

        return CallbackShortcuts(
          bindings: <ShortcutActivator, VoidCallback>{
            const SingleActivator(LogicalKeyboardKey.escape): () =>
                Navigator.of(themedContext).pop(),
          },
          child: Focus(
            autofocus: true,
            child: Material(
              color: Colors.transparent,
              child: Container(
                key: const ValueKey<String>('vela_dropdown_popover'),
                width: menuWidth,
                constraints: BoxConstraints(maxHeight: maxMenuHeight),
                decoration: BoxDecoration(
                  color: colors.surfaceElevated,
                  borderRadius: BorderRadius.circular(popoverRadius),
                  border: Border.all(
                    color: highContrast ? colors.controlBorder : colors.border,
                    width: highContrast
                        ? VelaConstants.borderWidthHighContrast
                        : VelaConstants.borderWidthHairline,
                  ),
                  boxShadow: highContrast
                      ? null
                      : <BoxShadow>[
                          BoxShadow(
                            color: isDark
                                ? Colors.black.withValues(alpha: 0.44)
                                : const Color(0xFF0D1B31).withValues(alpha: 0.14),
                            blurRadius: 20,
                            spreadRadius: -4,
                            offset: Offset(0, openUpward ? -6 : 8),
                          ),
                        ],
                ),
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(popoverRadius - 1),
                  child: SingleChildScrollView(
                    padding: const EdgeInsets.all(6),
                    child: Column(
                      mainAxisSize: MainAxisSize.min,
                      crossAxisAlignment: CrossAxisAlignment.stretch,
                      children: List<Widget>.generate(options.length, (int index) {
                        final option = options[index];
                        final isSelected = index == selectedIndex;
                        final optionMyanmar =
                            myLocale || VelaConstants.containsMyanmar(option.label);
                        final BorderRadius rowRadius = BorderRadius.circular(AppRadius.sm);

                        return Padding(
                          padding: EdgeInsets.only(bottom: index == options.length - 1 ? 0 : 2),
                          child: Semantics(
                            button: true,
                            selected: isSelected,
                            child: Material(
                              color: isSelected ? colors.accentSoft : Colors.transparent,
                              shape: RoundedRectangleBorder(
                                borderRadius: rowRadius,
                                side: isSelected && highContrast
                                    ? BorderSide(
                                        color: colors.accent,
                                        width: VelaConstants.borderWidthHairline,
                                      )
                                    : BorderSide.none,
                              ),
                              clipBehavior: Clip.antiAlias,
                              child: InkWell(
                                onTap: () => Navigator.of(themedContext).pop(index),
                                borderRadius: rowRadius,
                                splashColor: colors.accent.withValues(alpha: 0.12),
                                highlightColor: colors.accent.withValues(alpha: 0.06),
                                hoverColor: colors.accentSoft.withValues(alpha: 0.65),
                                child: ConstrainedBox(
                                  constraints: const BoxConstraints(
                                    minHeight: VelaConstants.minTouchTarget,
                                  ),
                                  child: Padding(
                                    padding: const EdgeInsets.symmetric(
                                      horizontal: AppSpacing.md,
                                      vertical: 10,
                                    ),
                                    child: Row(
                                      children: <Widget>[
                                        if (option.icon != null) ...<Widget>[
                                          Icon(
                                            option.icon,
                                            size: iconSize,
                                            color: isSelected
                                                ? colors.accent
                                                : colors.textSecondary,
                                          ),
                                          const SizedBox(width: AppSpacing.sm),
                                        ],
                                        Expanded(
                                          child: Text(
                                            option.label,
                                            style: AppTypography.withMyanmarSafety(
                                              AppTypography.body(
                                                isSelected ? colors.accent : colors.textPrimary,
                                                myanmar: optionMyanmar,
                                              ).copyWith(
                                                fontSize: optionFontSize,
                                                fontWeight: isSelected
                                                    ? FontWeight.w600
                                                    : FontWeight.w500,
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
                                            fontSize: countFontSize,
                                          ),
                                        ],
                                        const SizedBox(width: AppSpacing.sm),
                                        SizedBox(
                                          width: iconSize,
                                          child: isSelected
                                              ? Icon(
                                                  Icons.check_rounded,
                                                  size: iconSize,
                                                  color: colors.accent,
                                                )
                                              : null,
                                        ),
                                      ],
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        );
                      }, growable: false),
                    ),
                  ),
                ),
              ),
            ),
          ),
        );
      },
    );

    final Widget animatedCard = reduceMotion
        ? menuContent
        : AnimatedBuilder(
            animation: animation,
            builder: (BuildContext context, Widget? child) {
              final Curve curve = animation.status == AnimationStatus.reverse
                  ? AppMotion.curveExit
                  : AppMotion.curveEnter;
              final double t = curve.transform(animation.value.clamp(0.0, 1.0));
              final double scaleY = 0.92 + (0.08 * t);
              return Opacity(
                opacity: t.clamp(0.0, 1.0),
                child: Transform(
                  alignment: openUpward ? Alignment.bottomCenter : Alignment.topCenter,
                  transform: Matrix4.diagonal3Values(1.0, scaleY, 1.0),
                  child: child,
                ),
              );
            },
            child: menuContent,
          );

    return capturedThemes.wrap(
      Stack(
        children: <Widget>[
          Positioned(
            left: menuLeft,
            top: anchorTop,
            bottom: anchorBottom,
            width: menuWidth,
            child: animatedCard,
          ),
        ],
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
    required this.active,
  });

  final String? label;
  final String activeLabel;
  final Color fgColor;
  final Color mutedColor;
  final bool labelHasMyanmar;
  final bool valueHasMyanmar;
  final double prefixFontSize;
  final double textFontSize;
  final bool active;

  @override
  Widget build(BuildContext context) {
    final hasPrefix = label != null && label!.trim().isNotEmpty;
    final valueStyle = AppTypography.withMyanmarSafety(
      AppTypography.label(
        fgColor,
        myanmar: valueHasMyanmar,
      ).copyWith(fontSize: textFontSize, fontWeight: active ? FontWeight.w700 : FontWeight.w600),
      forceLineHeight: valueHasMyanmar,
    );

    if (!hasPrefix) {
      return Text(activeLabel, maxLines: 1, overflow: TextOverflow.ellipsis, style: valueStyle);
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
          TextSpan(text: activeLabel, style: valueStyle),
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
