import 'package:material_ui/material_ui.dart';

import '../animations/vela_animations.dart';
import '../constants/vela_constants.dart';
import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';

/// Immutable navigation destination entry for [VelaBottomNavBar].
@immutable
class VelaNavDestination {
  const VelaNavDestination({
    required this.icon,
    required this.selectedIcon,
    required this.label,
    this.badgeCount = 0,
    this.semanticLabel,
    this.key,
  });

  /// Crisp outlined icon displayed when this destination is unselected.
  final IconData icon;

  /// Solid filled icon displayed when this destination is selected.
  final IconData selectedIcon;

  /// Short single-line destination label displayed below the icon.
  final String label;

  /// Optional numeric badge rendered on the icon (hidden when `<= 0`; caps at `99+`).
  final int badgeCount;

  /// Optional accessible label override. Defaults to [label] (including [badgeCount] when > 0).
  final String? semanticLabel;

  /// Optional widget key applied to the interactive tab button.
  final Key? key;
}

/// Floating sculpted capsule bottom navigation dock shared across **Vela**
/// (`apps/mobile`) and **Vela POS** (`apps/mobile_pos`) (`ADR-0023` & `ADR-0027`).
///
/// Built with 100% opaque native Material 3 surfaces (zero `BackdropFilter`),
/// enforcing mathematically concentric outer/inner pill geometry
/// (`R_outer = R_inner + dockInset`, i.e. `32 dp = 27 dp + 5 dp` in EN and
/// `34 dp = 29 dp + 5 dp` in Myanmar), solid filled icons on the active tab,
/// outlined icons on inactive tabs, a smooth gliding active pill (`280 ms`,
/// collapsing to `Duration.zero` under Reduce Motion), `>= 48 x 48 dp` tap
/// targets, High Contrast outlines, RTL mirroring, and Myanmar Unicode script
/// safety (`>= 1.6` line height, zero tracking, `1.25x` clamped text scale).
class VelaBottomNavBar extends StatelessWidget {
  const VelaBottomNavBar({
    super.key,
    required this.destinations,
    required this.selectedIndex,
    required this.onDestinationSelected,
    this.isMyanmar = false,
    this.maxWidth = 560,
    this.animationDuration,
  });

  /// Uniform inset between the outer dock capsule and inner gliding active pill.
  static const double dockInset = 4;

  /// Inner track height in English (`48 dp` -> inner radius `24 dp`, outer height `56 dp`, outer radius `28 dp`).
  static const double enTrackHeight = 48;

  /// Inner track height in Myanmar (`52 dp` -> inner radius `26 dp`, outer height `60 dp`, outer radius `30 dp`).
  static const double myTrackHeight = 52;

  /// Default active pill glide duration when Reduce Motion is disabled.
  static const Duration defaultGlideDuration = Duration(milliseconds: 280);

  /// Stable key for the outer floating dock container.
  static const ValueKey<String> dockKey = ValueKey<String>('vela_bottom_nav_dock');

  /// Stable key for the inner gliding active pill container.
  static const ValueKey<String> gliderKey = ValueKey<String>('vela_bottom_nav_glider');

  /// Default key for destination button at [index] when [VelaNavDestination.key] is null.
  static ValueKey<String> itemKey(int index) => ValueKey<String>('vela_bottom_nav_item_$index');

  /// Concentric inner pill radius for a given [trackHeight].
  static double innerRadiusForTrackHeight(double trackHeight) => trackHeight / 2;

  /// Concentric outer dock radius (`R_inner + dockInset`) for a given [trackHeight].
  static double outerRadiusForTrackHeight(double trackHeight) => (trackHeight / 2) + dockInset;

  /// Bottom scroll padding needed inside a `Scaffold(extendBody: true)` so the
  /// final list item can scroll cleanly above the floating [VelaBottomNavBar]
  /// (and falls back cleanly to system insets on tablet/desktop `NavigationRail`).
  static double scrollBottomClearance(BuildContext context, {double extra = 0}) =>
      MediaQuery.paddingOf(context).bottom + extra;

  // Subtle translucent surface tint (zero BackdropFilter per ADR-0023 / ADR-0027)
  // so scrolling cards peek cleanly behind the floating capsule dock while keeping
  // WCAG 2.1 AA >= 4.5:1 contrast. High Contrast mode stays 100% opaque.
  static const LinearGradient _lightDockGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xE0FFFFFF), Color(0xD6F9FAFE)],
  );

  static const LinearGradient _darkDockGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xDE1E2332), Color(0xD4161A24)],
  );

  static const LinearGradient _lightPillGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xF2EEF2FF), Color(0xECE1E8FF)],
  );

  static const LinearGradient _darkPillGradient = LinearGradient(
    begin: Alignment.topCenter,
    end: Alignment.bottomCenter,
    colors: <Color>[Color(0xF2253056), Color(0xEC1B2340)],
  );

  final List<VelaNavDestination> destinations;
  final int selectedIndex;
  final ValueChanged<int> onDestinationSelected;
  final bool isMyanmar;
  final double maxWidth;
  final Duration? animationDuration;

  @override
  Widget build(BuildContext context) {
    if (destinations.isEmpty) {
      return const SizedBox.shrink();
    }

    final colors = context.appColors;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final highContrast = context.isHighContrast;
    final isRtl = Directionality.of(context) == TextDirection.rtl;
    final reduceMotion = AppMotion.shouldReduceMotion(context);
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final bool hasMyanmar =
        isMyanmar ||
        context.isMyanmarLocale ||
        destinations.any((VelaNavDestination d) => VelaConstants.containsMyanmar(d.label));

    final double trackHeight = hasMyanmar ? myTrackHeight : enTrackHeight;
    final double innerRadius = innerRadiusForTrackHeight(trackHeight);
    final double outerRadius = outerRadiusForTrackHeight(trackHeight);
    final double horizontalMargin = viewportWidth < 360 ? 10 : AppSpacing.md;

    final int count = destinations.length;
    final int safeSelectedIndex = selectedIndex.clamp(0, count - 1);
    final int visualIndex = isRtl ? (count - 1 - safeSelectedIndex) : safeSelectedIndex;

    final Duration glideDuration = AppMotion.duration(
      context,
      animationDuration ?? defaultGlideDuration,
    );
    final Duration fastDuration = AppMotion.duration(context, AppMotion.fast);
    final Curve standardCurve = AppMotion.curve(context, AppMotion.curveStandard);

    final BoxDecoration dockDecoration = BoxDecoration(
      color: highContrast ? colors.surface : null,
      gradient: highContrast ? null : (isDark ? _darkDockGradient : _lightDockGradient),
      borderRadius: BorderRadius.circular(outerRadius),
      border: Border.all(
        color: highContrast
            ? colors.controlBorder
            : (isDark ? const Color(0xFF282E3F) : colors.border),
        width: highContrast
            ? VelaConstants.borderWidthHighContrast
            : VelaConstants.borderWidthHairline,
      ),
      boxShadow: highContrast
          ? const <BoxShadow>[]
          : (isDark
                ? const <BoxShadow>[
                    BoxShadow(
                      color: Color(0xA6000000),
                      blurRadius: 32,
                      spreadRadius: -8,
                      offset: Offset(0, 14),
                    ),
                  ]
                : const <BoxShadow>[
                    BoxShadow(
                      color: Color(0x260D1B31),
                      blurRadius: 28,
                      spreadRadius: -8,
                      offset: Offset(0, 12),
                    ),
                    BoxShadow(color: Color(0x0F0D1B31), blurRadius: 6, offset: Offset(0, 2)),
                  ]),
    );

    final BoxDecoration pillDecoration = BoxDecoration(
      color: highContrast ? colors.accentSoft : null,
      gradient: highContrast ? null : (isDark ? _darkPillGradient : _lightPillGradient),
      borderRadius: BorderRadius.circular(innerRadius),
      border: Border.all(
        color: highContrast
            ? colors.accent
            : (isDark ? const Color(0xFF384C8C) : colors.accentSoftBorder),
        width: highContrast ? VelaConstants.borderWidthFocus : VelaConstants.borderWidthHairline,
      ),
      boxShadow: highContrast
          ? const <BoxShadow>[]
          : (isDark
                ? const <BoxShadow>[
                    BoxShadow(color: Color(0x47000000), blurRadius: 6, offset: Offset(0, 2)),
                  ]
                : const <BoxShadow>[
                    BoxShadow(color: Color(0x1A2D43D6), blurRadius: 3, offset: Offset(0, 1)),
                  ]),
    );

    final Color dockTopRim = Colors.white.withValues(alpha: isDark ? 0.12 : 0.96);
    final Color pillTopRim = isDark
        ? const Color(0xFF8EA8FF).withValues(alpha: 0.22)
        : Colors.white.withValues(alpha: 0.92);
    final double iconSize = (hasMyanmar || (count >= 5 && viewportWidth < 380)) ? 19.5 : 20.5;

    return Semantics(
      container: true,
      explicitChildNodes: true,
      child: SafeArea(
        top: false,
        child: Padding(
          padding: EdgeInsets.fromLTRB(horizontalMargin, 4, horizontalMargin, 8),
          child: Align(
            alignment: Alignment.bottomCenter,
            heightFactor: 1,
            child: ConstrainedBox(
              constraints: BoxConstraints(maxWidth: maxWidth),
              child: MediaQuery.withClampedTextScaling(
                maxScaleFactor: 1.25,
                child: Material(
                  type: MaterialType.transparency,
                  child: DecoratedBox(
                    key: dockKey,
                    decoration: dockDecoration,
                    child: Stack(
                      children: <Widget>[
                        if (!highContrast)
                          Positioned(
                            top: 1,
                            left: outerRadius * 0.75,
                            right: outerRadius * 0.75,
                            height: 1,
                            child: IgnorePointer(
                              child: DecoratedBox(
                                decoration: BoxDecoration(
                                  gradient: LinearGradient(
                                    colors: <Color>[
                                      dockTopRim.withValues(alpha: 0),
                                      dockTopRim,
                                      dockTopRim.withValues(alpha: 0),
                                    ],
                                    stops: const <double>[0, 0.5, 1],
                                  ),
                                ),
                              ),
                            ),
                          ),
                        Padding(
                          padding: const EdgeInsets.all(dockInset),
                          child: SizedBox(
                            height: trackHeight,
                            child: LayoutBuilder(
                              builder: (BuildContext ctx, BoxConstraints constraints) {
                                final double slotWidth = constraints.maxWidth / count;

                                return Stack(
                                  clipBehavior: Clip.none,
                                  children: <Widget>[
                                    AnimatedPositioned(
                                      duration: glideDuration,
                                      curve: standardCurve,
                                      top: 0,
                                      bottom: 0,
                                      left: visualIndex * slotWidth,
                                      width: slotWidth,
                                      child: IgnorePointer(
                                        child: DecoratedBox(
                                          key: gliderKey,
                                          decoration: pillDecoration,
                                          child: Stack(
                                            children: <Widget>[
                                              if (!highContrast)
                                                Positioned(
                                                  top: 1,
                                                  left: innerRadius * 0.65,
                                                  right: innerRadius * 0.65,
                                                  height: 1,
                                                  child: DecoratedBox(
                                                    decoration: BoxDecoration(
                                                      gradient: LinearGradient(
                                                        colors: <Color>[
                                                          pillTopRim.withValues(alpha: 0),
                                                          pillTopRim,
                                                          pillTopRim.withValues(alpha: 0),
                                                        ],
                                                        stops: const <double>[0, 0.5, 1],
                                                      ),
                                                    ),
                                                  ),
                                                ),
                                            ],
                                          ),
                                        ),
                                      ),
                                    ),
                                    Positioned.fill(
                                      child: Row(
                                        crossAxisAlignment: CrossAxisAlignment.stretch,
                                        children: List<Widget>.generate(count, (int index) {
                                          final dest = destinations[index];
                                          final bool isSelected = index == safeSelectedIndex;
                                          final bool itemMyanmar =
                                              hasMyanmar ||
                                              VelaConstants.containsMyanmar(dest.label);
                                          final Color fgColor = isSelected
                                              ? colors.accent
                                              : colors.textSecondary;
                                          final double fontSize = itemMyanmar
                                              ? (count >= 5 && viewportWidth < 380 ? 9.5 : 10.0)
                                              : (count >= 5 && viewportWidth < 380 ? 10.0 : 10.5);
                                          final String resolvedSemantic =
                                              dest.semanticLabel ??
                                              (dest.badgeCount > 0
                                                  ? '${dest.label}, ${dest.badgeCount}'
                                                  : dest.label);
                                          final Color badgeRingColor = isSelected
                                              ? (isDark
                                                    ? const Color(0xFF202A4B)
                                                    : const Color(0xFFE7EDFF))
                                              : (isDark ? const Color(0xFF1A1E2B) : colors.surface);

                                          return Expanded(
                                            child: MergeSemantics(
                                              child: Semantics(
                                                button: true,
                                                selected: isSelected,
                                                label: resolvedSemantic,
                                                child: VelaScaleTap(
                                                  pressedScale: 0.96,
                                                  child: Material(
                                                    type: MaterialType.transparency,
                                                    child: InkWell(
                                                      key: dest.key ?? itemKey(index),
                                                      onTap: () => onDestinationSelected(index),
                                                      borderRadius: BorderRadius.circular(
                                                        innerRadius,
                                                      ),
                                                      splashColor: colors.accent.withValues(
                                                        alpha: 0.12,
                                                      ),
                                                      highlightColor: colors.accent.withValues(
                                                        alpha: 0.06,
                                                      ),
                                                      child: ConstrainedBox(
                                                        constraints: const BoxConstraints(
                                                          minWidth: VelaConstants.minTouchTarget,
                                                          minHeight: VelaConstants.minTouchTarget,
                                                        ),
                                                        child: ExcludeSemantics(
                                                          child: Padding(
                                                            padding: const EdgeInsets.symmetric(
                                                              horizontal: 4,
                                                            ),
                                                            child: Column(
                                                              mainAxisAlignment:
                                                                  MainAxisAlignment.center,
                                                              children: <Widget>[
                                                                AnimatedScale(
                                                                  scale: isSelected && !reduceMotion
                                                                      ? 1.04
                                                                      : 1.0,
                                                                  duration: fastDuration,
                                                                  curve: standardCurve,
                                                                  child: Stack(
                                                                    clipBehavior: Clip.none,
                                                                    children: <Widget>[
                                                                      Icon(
                                                                        isSelected
                                                                            ? dest.selectedIcon
                                                                            : dest.icon,
                                                                        size: iconSize,
                                                                        color: fgColor,
                                                                      ),
                                                                      if (dest.badgeCount > 0)
                                                                        Positioned(
                                                                          top: -4,
                                                                          right: -10,
                                                                          child: _NavCountBadge(
                                                                            count: dest.badgeCount,
                                                                            backgroundColor:
                                                                                colors.dangerSolid,
                                                                            foregroundColor:
                                                                                colors.onDanger,
                                                                            ringColor:
                                                                                badgeRingColor,
                                                                          ),
                                                                        ),
                                                                    ],
                                                                  ),
                                                                ),
                                                                SizedBox(
                                                                  height: itemMyanmar ? 1 : 2,
                                                                ),
                                                                AnimatedDefaultTextStyle(
                                                                  duration: fastDuration,
                                                                  curve: standardCurve,
                                                                  style: AppTypography.withMyanmarSafety(
                                                                    AppTypography.navigationLabel(
                                                                      fgColor,
                                                                      myanmar: itemMyanmar,
                                                                    ).copyWith(
                                                                      fontSize: fontSize,
                                                                      height: itemMyanmar
                                                                          ? AppTypography
                                                                                .myanmarLineHeight
                                                                          : 1.25,
                                                                      fontWeight: isSelected
                                                                          ? FontWeight.w700
                                                                          : FontWeight.w500,
                                                                    ),
                                                                    forceLineHeight: itemMyanmar,
                                                                  ),
                                                                  child: Text(
                                                                    dest.label,
                                                                    maxLines: 1,
                                                                    softWrap: false,
                                                                    overflow: TextOverflow.ellipsis,
                                                                    textAlign: TextAlign.center,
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
                                        }),
                                      ),
                                    ),
                                  ],
                                );
                              },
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
    );
  }
}

class _NavCountBadge extends StatelessWidget {
  const _NavCountBadge({
    required this.count,
    required this.backgroundColor,
    required this.foregroundColor,
    required this.ringColor,
  });

  final int count;
  final Color backgroundColor;
  final Color foregroundColor;
  final Color ringColor;

  @override
  Widget build(BuildContext context) {
    final String label = count > 99 ? '99+' : '$count';
    return Container(
      constraints: const BoxConstraints(minWidth: 16, minHeight: 16),
      padding: const EdgeInsets.symmetric(horizontal: 4),
      decoration: BoxDecoration(
        color: backgroundColor,
        borderRadius: BorderRadius.circular(AppRadius.pill),
        border: Border.all(color: ringColor, width: 1.5),
      ),
      alignment: Alignment.center,
      child: Text(
        label,
        maxLines: 1,
        softWrap: false,
        style: TextStyle(
          fontFamily: AppTypography.latinFontFamily,
          fontSize: 9.5,
          height: 1.1,
          fontWeight: FontWeight.w700,
          color: foregroundColor,
          fontFeatures: AppTypography.tabularFeatures,
        ),
      ),
    );
  }
}
