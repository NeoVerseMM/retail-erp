import 'package:flutter/services.dart';
import 'package:material_ui/material_ui.dart';

import '../theme/app_theme.dart';
import '../theme/app_tokens.dart';
import 'app_glass_surface.dart';

@immutable
class AppFloatingNavDestination {
  const AppFloatingNavDestination({
    required this.icon,
    required this.selectedIcon,
    required this.label,
  });

  final IconData icon;
  final IconData selectedIcon;
  final String label;
}

/// Wave 3B floating Liquid Glass navigation capsule (`ADR-0021`) replacing
/// full-width bottom `NavigationBar` on `< 1024 dp` viewports.
/// - Floats cleanly above bottom safe area (`maxWidth: 480` on portrait tablets).
/// - Enforces `>= 48 x 48 dp` interactive hit targets and clamped `1.25x` label scaling
///   so English and Myanmar labels never clip even on `320x568` at `2.0x` system text scale.
/// - Collapses automatically to an opaque capsule under High Contrast, Reduce Motion,
///   or when covered by a modal bottom sheet.
class AppFloatingNavCapsule extends StatelessWidget {
  const AppFloatingNavCapsule({
    super.key,
    required this.selectedIndex,
    required this.onDestinationSelected,
    required this.destinations,
  }) : assert(destinations.length >= 2, 'Provide at least 2 destinations');

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final int selectedIndex;
  final ValueChanged<int> onDestinationSelected;
  final List<AppFloatingNavDestination> destinations;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final horizontalPadding = viewportWidth < 360 ? AppSpacing.sm : AppSpacing.lg;
    final hasAnyMyanmar =
        isMyanmar || destinations.any((d) => _myanmarScriptPattern.hasMatch(d.label));
    final innerHeight = hasAnyMyanmar ? 64.0 : 56.0;

    return SafeArea(
      top: false,
      child: Padding(
        padding: EdgeInsets.symmetric(horizontal: horizontalPadding),
        child: Center(
          heightFactor: 1.0,
          child: ConstrainedBox(
            constraints: const BoxConstraints(maxWidth: 480),
            child: GestureDetector(
              behavior: HitTestBehavior.opaque,
              excludeFromSemantics: true,
              onTap: () {},
              child: Padding(
                padding: const EdgeInsets.only(top: AppSpacing.xs, bottom: AppSpacing.sm),
                child: AppGlassSurface(
                  tier: AppGlassTier.floating,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  padding: const EdgeInsets.all(AppSpacing.xs),
                  child: MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.25,
                    child: SizedBox(
                      height: innerHeight,
                      child: Row(
                        crossAxisAlignment: CrossAxisAlignment.stretch,
                        children: <Widget>[
                          for (var index = 0; index < destinations.length; index++)
                            Expanded(
                              child: _FloatingNavItem(
                                index: index,
                                tabCount: destinations.length,
                                destination: destinations[index],
                                isSelected: index == selectedIndex,
                                isMyanmar:
                                    isMyanmar ||
                                    _myanmarScriptPattern.hasMatch(destinations[index].label),
                                colors: colors,
                                onTap: () {
                                  if (index != selectedIndex) {
                                    HapticFeedback.selectionClick();
                                  }
                                  onDestinationSelected(index);
                                },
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
  }
}

class _FloatingNavItem extends StatelessWidget {
  const _FloatingNavItem({
    required this.index,
    required this.tabCount,
    required this.destination,
    required this.isSelected,
    required this.isMyanmar,
    required this.colors,
    required this.onTap,
  });

  final int index;
  final int tabCount;
  final AppFloatingNavDestination destination;
  final bool isSelected;
  final bool isMyanmar;
  final AppSemanticColors colors;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final Color foreground = isSelected ? colors.accent : colors.textSecondary;
    final TextStyle baseStyle = AppTypography.navigationLabel(
      foreground,
      myanmar: isMyanmar,
    ).copyWith(fontWeight: isSelected ? FontWeight.w600 : FontWeight.w500);

    return MergeSemantics(
      child: Semantics(
        button: true,
        selected: isSelected,
        enabled: true,
        hint: MaterialLocalizations.of(context).tabLabel(tabIndex: index + 1, tabCount: tabCount),
        child: Material(
          type: MaterialType.transparency,
          child: InkWell(
            customBorder: AppRadius.pillShape,
            onTap: onTap,
            child: AnimatedContainer(
              duration: AppMotion.duration(context, const Duration(milliseconds: 420)),
              curve: AppMotion.curve(context, Curves.easeOutCubic),
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              padding: const EdgeInsets.symmetric(horizontal: 2),
              decoration: BoxDecoration(
                color: isSelected ? colors.accentSoft : Colors.transparent,
                borderRadius: BorderRadius.circular(AppRadius.pill),
                border: isSelected ? Border.all(color: colors.accentSoftBorder, width: 1) : null,
              ),
              child: Column(
                mainAxisAlignment: MainAxisAlignment.center,
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  AnimatedSwitcher(
                    duration: AppMotion.duration(context, AppMotion.fast),
                    switchInCurve: AppMotion.curve(context, AppMotion.curveStandard),
                    switchOutCurve: AppMotion.curve(context, AppMotion.curveExit),
                    transitionBuilder: (Widget child, Animation<double> animation) =>
                        ScaleTransition(
                          scale: Tween<double>(begin: 0.9, end: 1.0).animate(animation),
                          child: FadeTransition(opacity: animation, child: child),
                        ),
                    child: Icon(
                      isSelected ? destination.selectedIcon : destination.icon,
                      key: ValueKey<bool>(isSelected),
                      size: 21,
                      color: foreground,
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    destination.label,
                    maxLines: 1,
                    softWrap: false,
                    overflow: TextOverflow.ellipsis,
                    textAlign: TextAlign.center,
                    style: AppTypography.withMyanmarSafety(baseStyle, forceLineHeight: isMyanmar),
                  ),
                ],
              ),
            ),
          ),
        ),
      ),
    );
  }
}
