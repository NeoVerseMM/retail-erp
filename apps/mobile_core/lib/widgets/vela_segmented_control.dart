import 'package:material_ui/material_ui.dart';

import '../constants/vela_constants.dart';
import '../responsive/vela_responsive.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Immutable option entry for [VelaSegmentedControl].
@immutable
class VelaSegmentOption<T> {
  const VelaSegmentOption({required this.value, required this.label, this.icon, this.key});

  final T value;
  final String label;
  final IconData? icon;
  final Key? key;
}

/// Gliding pill segmented control built with 100% opaque native Material 3
/// (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`).
///
/// Renders a recessed capsule track (`4 dp` thumb inset) with a sculpted elevated
/// thumb pill that smoothly glides across equal-width segments over `240 ms`
/// (`Duration.zero` under Reduce Motion), enforcing a `>= 48 dp` outer control
/// and interactive segment touch height with Myanmar Unicode script safety.
class VelaSegmentedControl<T> extends StatelessWidget {
  const VelaSegmentedControl({
    super.key,
    required this.options,
    required this.selectedValue,
    required this.onChanged,
    this.expand = true,
    this.isMyanmar = false,
    this.semanticLabel,
  });

  static const double _trackPadding = 3;
  static const double _visualTrackHeight = 38;
  static const Color _lightTrackColor = Color(0xFFE8ECF5);
  static const Color _darkTrackColor = Color(0xFF11141D);

  static const LinearGradient _lightThumbGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xFFFFFFFF), Color(0xFFF7F9FE)],
  );

  static const LinearGradient _darkThumbGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xFF2E3447), Color(0xFF232838)],
  );

  final List<VelaSegmentOption<T>> options;
  final T selectedValue;
  final ValueChanged<T>? onChanged;
  final bool expand;
  final bool isMyanmar;
  final String? semanticLabel;

  @override
  Widget build(BuildContext context) {
    if (options.isEmpty) {
      return const SizedBox.shrink();
    }

    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    final myLocale = isMyanmar || context.isMyanmarLocale;
    final enabled = onChanged != null;

    final int selectedIndex = options.indexWhere(
      (VelaSegmentOption<T> o) => o.value == selectedValue,
    );
    final Duration glideDuration = AppMotion.duration(context, AppMotion.moderate);
    final Duration textDuration = AppMotion.duration(context, AppMotion.fast);
    final Curve standardCurve = AppMotion.curve(context, AppMotion.curveStandard);

    final Color trackColor = highContrast
        ? colors.surfaceSubtle
        : (isDark ? _darkTrackColor : _lightTrackColor);
    final Color trackBorderColor = highContrast ? colors.controlBorder : colors.border;
    final double trackBorderWidth = highContrast
        ? VelaConstants.borderWidthHighContrast
        : VelaConstants.borderWidthHairline;

    final BoxDecoration thumbDecoration = BoxDecoration(
      color: highContrast ? (isDark ? colors.surfaceElevated : colors.surface) : null,
      gradient: highContrast ? null : (isDark ? _darkThumbGradient : _lightThumbGradient),
      borderRadius: BorderRadius.circular(AppRadius.pill),
      border: Border.all(
        color: highContrast ? colors.accent : colors.border,
        width: highContrast ? VelaConstants.borderWidthFocus : VelaConstants.borderWidthHairline,
      ),
      boxShadow: highContrast
          ? const <BoxShadow>[]
          : (isDark
                ? const <BoxShadow>[
                    BoxShadow(color: Color(0x4D000000), blurRadius: 8, offset: Offset(0, 2)),
                  ]
                : const <BoxShadow>[
                    BoxShadow(color: Color(0x14111625), blurRadius: 8, offset: Offset(0, 2)),
                    BoxShadow(color: Color(0x0A111625), blurRadius: 2, offset: Offset(0, 1)),
                  ]),
    );

    final Widget thumbPill = IgnorePointer(
      child: DecoratedBox(
        key: const ValueKey<String>('vela_segmented_thumb'),
        decoration: thumbDecoration,
        child: const SizedBox.expand(),
      ),
    );

    List<Widget> buildSegmentButtons() {
      return List<Widget>.generate(options.length, (int index) {
        final option = options[index];
        final bool isSelected = index == selectedIndex;
        final bool optionMyanmar = myLocale || VelaConstants.containsMyanmar(option.label);
        final Color fgColor = !enabled
            ? colors.textMuted
            : (isSelected ? colors.textPrimary : colors.textSecondary);
        final Color iconColor = !enabled
            ? colors.textMuted
            : (isSelected ? colors.accent : colors.textSecondary);

        return Expanded(
          child: MergeSemantics(
            child: Semantics(
              button: true,
              enabled: enabled,
              selected: isSelected,
              label: option.label,
              child: Material(
                color: Colors.transparent,
                child: InkWell(
                  key: option.key,
                  onTap: enabled ? () => onChanged!(option.value) : null,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  child: ConstrainedBox(
                    constraints: const BoxConstraints(
                      minWidth: VelaConstants.minTouchTarget,
                      minHeight: VelaConstants.minTouchTarget,
                    ),
                    child: ExcludeSemantics(
                      child: Padding(
                        padding: EdgeInsets.symmetric(
                          horizontal: responsive.isCompactPhone ? 6 : 10,
                          vertical: 4,
                        ),
                        child: Center(
                          child: Row(
                            mainAxisSize: MainAxisSize.min,
                            mainAxisAlignment: MainAxisAlignment.center,
                            children: <Widget>[
                              if (option.icon != null) ...<Widget>[
                                Icon(
                                  option.icon,
                                  size: responsive.iconSize(14.5, min: 13.5, max: 17),
                                  color: iconColor,
                                ),
                                const SizedBox(width: 5),
                              ],
                              Flexible(
                                child: AnimatedDefaultTextStyle(
                                  duration: textDuration,
                                  curve: standardCurve,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.label(fgColor, myanmar: optionMyanmar).copyWith(
                                      fontSize: responsive.fontSize(12, min: 11, max: 14.5),
                                      fontWeight: isSelected ? FontWeight.w600 : FontWeight.w500,
                                    ),
                                    forceLineHeight: optionMyanmar,
                                  ),
                                  child: Text(
                                    option.label,
                                    maxLines: 1,
                                    overflow: TextOverflow.ellipsis,
                                    textAlign: TextAlign.center,
                                  ),
                                ),
                              ),
                            ],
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
      });
    }

    Widget buildExpandedTrack() {
      return LayoutBuilder(
        builder: (BuildContext context, BoxConstraints constraints) {
          if (!constraints.hasBoundedWidth) {
            return _buildCompactTrack(
              selectedIndex: selectedIndex,
              isRtl: isRtl,
              glideDuration: glideDuration,
              standardCurve: standardCurve,
              thumbPill: thumbPill,
              segmentButtons: buildSegmentButtons(),
            );
          }

          final double innerWidth = (constraints.maxWidth - (_trackPadding * 2)).clamp(
            0.0,
            double.infinity,
          );
          final double segmentWidth = innerWidth / options.length;
          final int visualIndex = isRtl ? (options.length - 1 - selectedIndex) : selectedIndex;
          final double thumbLeft = _trackPadding + (visualIndex * segmentWidth);

          return Stack(
            alignment: Alignment.center,
            children: <Widget>[
              Positioned.fill(
                child: Center(
                  child: SizedBox(
                    height: _visualTrackHeight,
                    width: double.infinity,
                    child: DecoratedBox(
                      decoration: BoxDecoration(
                        color: trackColor,
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        border: Border.all(color: trackBorderColor, width: trackBorderWidth),
                      ),
                    ),
                  ),
                ),
              ),
              if (selectedIndex >= 0)
                AnimatedPositioned(
                  duration: glideDuration,
                  curve: standardCurve,
                  top: (VelaConstants.minTouchTarget - _visualTrackHeight) / 2 + _trackPadding,
                  bottom: (VelaConstants.minTouchTarget - _visualTrackHeight) / 2 + _trackPadding,
                  left: thumbLeft,
                  width: segmentWidth,
                  child: thumbPill,
                ),
              Padding(
                padding: const EdgeInsets.symmetric(horizontal: _trackPadding),
                child: Row(
                  mainAxisSize: MainAxisSize.max,
                  crossAxisAlignment: CrossAxisAlignment.center,
                  children: buildSegmentButtons(),
                ),
              ),
            ],
          );
        },
      );
    }

    final Widget innerContent = expand
        ? buildExpandedTrack()
        : _buildCompactTrack(
            selectedIndex: selectedIndex,
            isRtl: isRtl,
            glideDuration: glideDuration,
            standardCurve: standardCurve,
            thumbPill: thumbPill,
            segmentButtons: buildSegmentButtons(),
          );

    Widget control = expand
        ? ConstrainedBox(
            constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
            child: innerContent,
          )
        : DecoratedBox(
            decoration: BoxDecoration(
              color: trackColor,
              borderRadius: BorderRadius.circular(AppRadius.pill),
              border: Border.all(color: trackBorderColor, width: trackBorderWidth),
            ),
            child: ConstrainedBox(
              constraints: const BoxConstraints(minHeight: VelaConstants.minTouchTarget),
              child: innerContent,
            ),
          );

    if (semanticLabel != null) {
      control = Semantics(container: true, label: semanticLabel, child: control);
    }

    return control;
  }

  Widget _buildCompactTrack({
    required int selectedIndex,
    required bool isRtl,
    required Duration glideDuration,
    required Curve standardCurve,
    required Widget thumbPill,
    required List<Widget> segmentButtons,
  }) {
    final int count = options.length;
    final int visualIndex = isRtl ? (count - 1 - selectedIndex) : selectedIndex;
    final double alignmentX = count <= 1 ? 0.0 : (-1.0 + (2.0 * visualIndex) / (count - 1));

    return IntrinsicWidth(
      child: Stack(
        alignment: Alignment.center,
        children: <Widget>[
          if (selectedIndex >= 0)
            Positioned.fill(
              child: Padding(
                padding: const EdgeInsets.all(_trackPadding),
                child: AnimatedAlign(
                  duration: glideDuration,
                  curve: standardCurve,
                  alignment: Alignment(alignmentX, 0),
                  child: FractionallySizedBox(
                    widthFactor: 1.0 / count,
                    heightFactor: 1.0,
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(minHeight: 40),
                      child: thumbPill,
                    ),
                  ),
                ),
              ),
            ),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: _trackPadding),
            child: Row(
              mainAxisSize: MainAxisSize.min,
              crossAxisAlignment: CrossAxisAlignment.center,
              children: segmentButtons,
            ),
          ),
        ],
      ),
    );
  }
}
