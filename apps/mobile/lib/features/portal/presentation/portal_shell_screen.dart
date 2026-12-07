import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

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

  @override
  Widget build(BuildContext context, WidgetRef ref) {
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
    final shopMyanmar = isMyanmar || _myanmarScriptPattern.hasMatch(shopName);
    final customerMyanmar =
        customerName != null && (isMyanmar || _myanmarScriptPattern.hasMatch(customerName));
    final scaleFactor = MediaQuery.textScalerOf(context).scale(1);
    // AppBar clamps title text scaling at 1.34; scale two-line toolbar height accordingly.
    final effectiveTitleScale = scaleFactor.clamp(1.0, 1.34);
    final colors = context.appColors;
    final hasSubtitle = customerName != null && customerName.isNotEmpty;
    final baseHeight = hasSubtitle ? (isMyanmar ? 58.0 : 56.0) : 52.0;
    final toolbarHeight = (baseHeight * effectiveTitleScale).ceilToDouble();
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final useNavigationRail = AppBreakpoints.isDesktopOrWider(viewportWidth);
    final constrainTabletContent = AppBreakpoints.isTabletOrWider(viewportWidth);

    final bodyContent = Column(
      children: [
        if (connectivity.isOffline)
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, 0),
            child: AppOfflineBanner(
              isReconnecting: connectivity.isReconnecting,
              onReconnect: () => _reconnectActivePortal(context, ref),
            ),
          ),
        if (prefsError != null && prefsError.isNotEmpty)
          Padding(
            padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, 0),
            child: AppErrorBanner(
              message: prefsError,
              requestId: prefsErrorRequestId,
              onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
            ),
          ),
        Expanded(key: const ValueKey<String>('portal-navigation-shell'), child: navigationShell),
      ],
    );

    final framedBody = constrainTabletContent
        ? Center(
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: 840),
              child: bodyContent,
            ),
          )
        : bodyContent;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: toolbarHeight,
        title: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              shopName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(colors.textPrimary, myanmar: shopMyanmar),
                forceLineHeight: shopMyanmar,
              ),
            ),
            if (hasSubtitle)
              Text(
                customerName,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.caption(colors.textSecondary, myanmar: customerMyanmar),
                  forceLineHeight: customerMyanmar,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
          ],
        ),
        actions: [
          const PreferencesAppBarButton(),
          IconButton(
            tooltip: l10n.signOutTooltip,
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: () => ref.read(authControllerProvider.notifier).logout(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: SafeArea(
        child: useNavigationRail
            ? Row(
                children: [
                  MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.35,
                    child: NavigationRail(
                      backgroundColor: colors.surface,
                      indicatorColor: colors.accentSoft,
                      indicatorShape: AppRadius.pillShape,
                      labelType: NavigationRailLabelType.all,
                      selectedIndex: navigationShell.currentIndex,
                      selectedIconTheme: IconThemeData(color: colors.accent, size: 22),
                      unselectedIconTheme: IconThemeData(color: colors.textMuted, size: 22),
                      selectedLabelTextStyle: AppTypography.navigationLabel(
                        colors.accent,
                        myanmar: isMyanmar,
                      ),
                      unselectedLabelTextStyle: AppTypography.navigationLabel(
                        colors.textMuted,
                        myanmar: isMyanmar,
                      ),
                      onDestinationSelected: (index) {
                        navigationShell.goBranch(
                          index,
                          initialLocation: index == navigationShell.currentIndex,
                        );
                      },
                      destinations: [
                        NavigationRailDestination(
                          icon: const Icon(Icons.home_outlined),
                          selectedIcon: const Icon(Icons.home),
                          label: _railDestinationLabel(l10n.portalNavOverview),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.receipt_long_outlined),
                          selectedIcon: const Icon(Icons.receipt_long),
                          label: _railDestinationLabel(l10n.portalNavInvoices),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.payments_outlined),
                          selectedIcon: const Icon(Icons.payments),
                          label: _railDestinationLabel(l10n.portalNavReceipts),
                        ),
                        NavigationRailDestination(
                          icon: const Icon(Icons.stars_outlined),
                          selectedIcon: const Icon(Icons.stars),
                          label: _railDestinationLabel(l10n.portalNavLoyalty),
                        ),
                      ],
                    ),
                  ),
                  VerticalDivider(width: 1, thickness: 1, color: colors.border),
                  Expanded(child: framedBody),
                ],
              )
            : framedBody,
      ),
      bottomNavigationBar: useNavigationRail
          ? null
          : DecoratedBox(
              decoration: BoxDecoration(
                border: Border(top: BorderSide(color: colors.border)),
              ),
              child: MediaQuery.withClampedTextScaling(
                maxScaleFactor: 1.3,
                child: NavigationBar(
                  animationDuration: AppMotion.duration(context, AppMotion.normal),
                  selectedIndex: navigationShell.currentIndex,
                  onDestinationSelected: (index) {
                    navigationShell.goBranch(
                      index,
                      initialLocation: index == navigationShell.currentIndex,
                    );
                  },
                  destinations: [
                    _navDestination(
                      icon: Icons.home_outlined,
                      selectedIcon: Icons.home,
                      label: l10n.portalNavOverview,
                    ),
                    _navDestination(
                      icon: Icons.receipt_long_outlined,
                      selectedIcon: Icons.receipt_long,
                      label: l10n.portalNavInvoices,
                    ),
                    _navDestination(
                      icon: Icons.payments_outlined,
                      selectedIcon: Icons.payments,
                      label: l10n.portalNavReceipts,
                    ),
                    _navDestination(
                      icon: Icons.stars_outlined,
                      selectedIcon: Icons.stars,
                      label: l10n.portalNavLoyalty,
                    ),
                  ],
                ),
              ),
            ),
    );
  }
}
