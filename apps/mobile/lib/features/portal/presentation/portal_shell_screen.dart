import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/network/network_connectivity.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import 'portal_providers.dart';

class PortalShellScreen extends ConsumerWidget {
  const PortalShellScreen({super.key, required this.navigationShell});

  static final RegExp _myanmarScriptPattern = RegExp(r'[\u1000-\u109F\uAA60-\uAA7F\uA9E0-\uA9FF]');

  final StatefulNavigationShell navigationShell;

  static const double _railLabelMaxWidth = 156;

  Widget _railDestinationLabel(String text) {
    return ConstrainedBox(
      constraints: const BoxConstraints(maxWidth: _railLabelMaxWidth),
      child: Text(text, textAlign: TextAlign.center, maxLines: 2, overflow: TextOverflow.ellipsis),
    );
  }

  Widget _navDestination({
    required IconData icon,
    required IconData selectedIcon,
    required String label,
  }) {
    return DefaultTextStyle.merge(
      maxLines: 1,
      softWrap: false,
      overflow: TextOverflow.ellipsis,
      child: NavigationDestination(
        icon: Icon(icon),
        selectedIcon: Icon(selectedIcon),
        label: label,
      ),
    );
  }

  Future<void> _reconnectActivePortal(BuildContext context, WidgetRef ref) async {
    final notifier = ref.read(networkConnectivityProvider.notifier);
    if (ref.read(networkConnectivityProvider).isReconnecting) {
      return;
    }
    notifier.setReconnecting(true);
    try {
      AppFailure? failure;
      switch (navigationShell.currentIndex) {
        case 0:
          final results = await Future.wait(<Future<AppFailure?>>[
            ref.read(portalProfileProvider.notifier).refresh(),
            ref.read(portalRecentInvoicesProvider.notifier).refresh(),
          ]);
          failure = results[0] ?? results[1];
        case 1:
          failure = await ref.read(portalInvoicesProvider.notifier).refresh();
        case 2:
          failure = await ref.read(portalReceiptsProvider.notifier).refresh();
        case 3:
          failure = await ref.read(portalLoyaltyProvider.notifier).refresh();
      }
      if (failure != null && context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } finally {
      notifier.setReconnecting(false);
    }
  }

  void _selectDestination(int index, int activeIndex) {
    if (index != activeIndex) {
      HapticFeedback.selectionClick();
    }
    navigationShell.goBranch(index, initialLocation: index == activeIndex);
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final connectivity = ref.watch(networkConnectivityProvider);
    final prefsError = ref.watch(preferencesControllerProvider.select((s) => s.errorMessage));
    final prefsErrorRequestId = ref.watch(
      preferencesControllerProvider.select((s) => s.errorRequestId),
    );
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final shopName = session?.tenant?.name ?? l10n.customerPortalDefaultTitle;
    final customerName = session?.customer?.name;
    final activeIndex = navigationShell.currentIndex;

    final String primaryTitle = switch (activeIndex) {
      0 => shopName,
      1 => l10n.portalNavInvoices,
      2 => l10n.portalNavReceipts,
      _ => l10n.portalNavLoyalty,
    };
    final String? secondaryTitle = activeIndex == 0
        ? ((customerName != null && customerName.isNotEmpty) ? customerName : null)
        : shopName;

    final primaryMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(primaryTitle);
    final secondaryMyanmar =
        secondaryTitle != null && (isMyanmar || _myanmarScriptPattern.hasMatch(secondaryTitle));
    final anyMyanmar = primaryMyanmar || secondaryMyanmar;
    final scaleFactor = MediaQuery.textScalerOf(context).scale(1);
    final effectiveTitleScale = scaleFactor.clamp(1.0, 1.34);
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final hasSubtitle = secondaryTitle != null && secondaryTitle.isNotEmpty;
    final useLargeTabTitle = activeIndex != 0;
    final baseHeight = useLargeTabTitle
        ? (hasSubtitle ? (anyMyanmar ? 68.0 : 60.0) : (anyMyanmar ? 56.0 : 52.0))
        : (hasSubtitle ? (anyMyanmar ? 62.0 : 56.0) : (anyMyanmar ? 54.0 : 52.0));
    final toolbarHeight = (baseHeight * effectiveTitleScale).ceilToDouble();
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final useNavigationRail = AppBreakpoints.isDesktopOrWider(viewportWidth);
    final constrainTabletContent = AppBreakpoints.isTabletOrWider(viewportWidth);
    final hasPrefsError = prefsError != null && prefsError.isNotEmpty;

    Widget buildBodyContent() {
      return Column(
        children: <Widget>[
          if (connectivity.isOffline)
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.xs, AppSpacing.lg, 0),
              child: AppOfflineBanner(
                isReconnecting: connectivity.isReconnecting,
                onReconnect: () => _reconnectActivePortal(context, ref),
              ),
            ),
          if (hasPrefsError)
            Padding(
              padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.xs, AppSpacing.lg, 0),
              child: AppErrorBanner(
                message: prefsError,
                requestId: prefsErrorRequestId,
                onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
              ),
            ),
          Expanded(key: const ValueKey<String>('portal-navigation-shell'), child: navigationShell),
        ],
      );
    }

    Widget buildFramedBody() {
      final content = buildBodyContent();
      if (!constrainTabletContent) {
        return content;
      }
      return Center(
        child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 840), child: content),
      );
    }

    final canSwitchShop = activeIndex == 0 && !config.isWhiteLabelLocked;
    final titleColumn = Column(
      mainAxisSize: MainAxisSize.min,
      crossAxisAlignment: CrossAxisAlignment.start,
      children: <Widget>[
        Row(
          mainAxisSize: MainAxisSize.min,
          children: <Widget>[
            Flexible(
              child: Text(
                primaryTitle,
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.withMyanmarSafety(
                  useLargeTabTitle
                      ? AppTypography.pageTitle(colors.textPrimary, myanmar: primaryMyanmar)
                      : AppTypography.sectionTitle(colors.textPrimary, myanmar: primaryMyanmar),
                  forceLineHeight: primaryMyanmar,
                ),
              ),
            ),
            if (canSwitchShop) ...<Widget>[
              const SizedBox(width: 2),
              Icon(Icons.keyboard_arrow_down_rounded, size: 18, color: colors.textSecondary),
            ],
          ],
        ),
        if (hasSubtitle)
          Text(
            secondaryTitle,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textMuted, myanmar: secondaryMyanmar),
              forceLineHeight: secondaryMyanmar,
            ),
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
          ),
      ],
    );

    final Widget appBarTitleContent = activeIndex == 0
        ? Row(
            children: <Widget>[
              const VelaBrandMark(size: 34, elevated: false),
              const SizedBox(width: AppSpacing.sm + 2),
              Expanded(child: titleColumn),
            ],
          )
        : titleColumn;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: toolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: canSwitchShop
              ? Semantics(
                  button: true,
                  hint: l10n.switchOrAddShopLabel,
                  child: InkWell(
                    borderRadius: BorderRadius.circular(AppRadius.sm),
                    onTap: () => showShopSwitcherSheet(context),
                    child: ConstrainedBox(
                      constraints: const BoxConstraints(
                        minWidth: AppTouchTarget.minSize,
                        minHeight: AppTouchTarget.minSize,
                      ),
                      child: Align(
                        alignment: AlignmentDirectional.centerStart,
                        child: appBarTitleContent,
                      ),
                    ),
                  ),
                )
              : appBarTitleContent,
        ),
        actions: <Widget>[
          PreferencesAppBarButton(monogramName: activeIndex == 0 ? customerName : null),
        ],
      ),
      body: useNavigationRail
          ? SafeArea(
              top: false,
              child: Row(
                children: <Widget>[
                  MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.35,
                    child: NavigationRail(
                      selectedIndex: activeIndex,
                      onDestinationSelected: (index) => _selectDestination(index, activeIndex),
                      destinations: <NavigationRailDestination>[
                        NavigationRailDestination(
                          icon: const Icon(Icons.home_outlined),
                          selectedIcon: const Icon(Icons.home_rounded),
                          label: _railDestinationLabel(l10n.portalNavOverview),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.receipt_long_outlined),
                          selectedIcon: const Icon(Icons.receipt_long_rounded),
                          label: _railDestinationLabel(l10n.portalNavInvoices),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.payments_outlined),
                          selectedIcon: const Icon(Icons.payments_rounded),
                          label: _railDestinationLabel(l10n.portalNavReceipts),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.stars_outlined),
                          selectedIcon: const Icon(Icons.stars_rounded),
                          label: _railDestinationLabel(l10n.portalNavLoyalty),
                        ),
                      ],
                    ),
                  ),
                  VerticalDivider(
                    width: 1,
                    thickness: 1,
                    color: highContrast ? colors.controlBorder : colors.border,
                  ),
                  Expanded(child: buildFramedBody()),
                ],
              ),
            )
          : SafeArea(top: false, bottom: false, child: buildFramedBody()),
      bottomNavigationBar: useNavigationRail
          ? null
          : Container(
              decoration: BoxDecoration(
                color: colors.surface,
                border: Border(
                  top: BorderSide(
                    color: highContrast ? colors.controlBorder : colors.border,
                    width: 1,
                  ),
                ),
              ),
              child: MediaQuery.withClampedTextScaling(
                maxScaleFactor: 1.25,
                child: NavigationBar(
                  selectedIndex: activeIndex,
                  animationDuration: AppMotion.duration(context, AppMotion.normal),
                  onDestinationSelected: (index) => _selectDestination(index, activeIndex),
                  destinations: <Widget>[
                    _navDestination(
                      icon: Icons.home_outlined,
                      selectedIcon: Icons.home_rounded,
                      label: l10n.portalNavOverview,
                    ),
                    _navDestination(
                      icon: Icons.receipt_long_outlined,
                      selectedIcon: Icons.receipt_long_rounded,
                      label: l10n.portalNavInvoices,
                    ),
                    _navDestination(
                      icon: Icons.payments_outlined,
                      selectedIcon: Icons.payments_rounded,
                      label: l10n.portalNavReceipts,
                    ),
                    _navDestination(
                      icon: Icons.stars_outlined,
                      selectedIcon: Icons.stars_rounded,
                      label: l10n.portalNavLoyalty,
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
