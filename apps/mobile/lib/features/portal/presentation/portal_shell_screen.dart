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
    final hasSubtitle = secondaryTitle != null && secondaryTitle.isNotEmpty;
    final baseHeight = hasSubtitle ? (anyMyanmar ? 60.0 : 56.0) : (anyMyanmar ? 54.0 : 52.0);
    final toolbarHeight = (baseHeight * effectiveTitleScale).ceilToDouble();
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final useNavigationRail = AppBreakpoints.isDesktopOrWider(viewportWidth);
    final constrainTabletContent = AppBreakpoints.isTabletOrWider(viewportWidth);
    final hasPrefsError = prefsError != null && prefsError.isNotEmpty;
    final hasTopBanners = connectivity.isOffline || hasPrefsError;

    Widget buildBodyContent(BuildContext bodyContext) {
      if (!hasTopBanners) {
        return Column(
          children: <Widget>[
            Expanded(
              key: const ValueKey<String>('portal-navigation-shell'),
              child: navigationShell,
            ),
          ],
        );
      }

      final bannerTopInset = MediaQuery.paddingOf(bodyContext).top;
      return Column(
        children: <Widget>[
          Padding(
            padding: EdgeInsets.only(top: bannerTopInset),
            child: Column(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                if (connectivity.isOffline)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.md,
                      AppSpacing.sm,
                      AppSpacing.md,
                      0,
                    ),
                    child: AppOfflineBanner(
                      isReconnecting: connectivity.isReconnecting,
                      onReconnect: () => _reconnectActivePortal(context, ref),
                    ),
                  ),
                if (hasPrefsError)
                  Padding(
                    padding: const EdgeInsets.fromLTRB(
                      AppSpacing.md,
                      AppSpacing.sm,
                      AppSpacing.md,
                      0,
                    ),
                    child: AppErrorBanner(
                      message: prefsError,
                      requestId: prefsErrorRequestId,
                      onDismiss: () =>
                          ref.read(preferencesControllerProvider.notifier).clearError(),
                    ),
                  ),
              ],
            ),
          ),
          Expanded(
            key: const ValueKey<String>('portal-navigation-shell'),
            child: MediaQuery.removePadding(
              context: bodyContext,
              removeTop: true,
              child: navigationShell,
            ),
          ),
        ],
      );
    }

    Widget buildFramedBody(BuildContext bodyContext) {
      final content = buildBodyContent(bodyContext);
      if (!constrainTabletContent) {
        return content;
      }
      return Center(
        child: ConstrainedBox(constraints: const BoxConstraints(maxWidth: 840), child: content),
      );
    }

    return Scaffold(
      extendBodyBehindAppBar: true,
      extendBody: !useNavigationRail,
      appBar: AppGlassAppBar(
        toolbarHeight: toolbarHeight,
        title: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            Text(
              primaryTitle,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.withMyanmarSafety(
                AppTypography.sectionTitle(colors.textPrimary, myanmar: primaryMyanmar),
                forceLineHeight: primaryMyanmar,
              ),
            ),
            if (hasSubtitle)
              Text(
                secondaryTitle,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.caption(colors.textSecondary, myanmar: secondaryMyanmar),
                  forceLineHeight: secondaryMyanmar,
                ),
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
              ),
          ],
        ),
        actions: const <Widget>[PreferencesAppBarButton()],
      ),
      body: Builder(
        builder: (scaffoldBodyContext) {
          if (useNavigationRail) {
            final topInset = MediaQuery.paddingOf(scaffoldBodyContext).top;
            return SafeArea(
              top: false,
              child: Padding(
                padding: EdgeInsets.only(top: topInset),
                child: Row(
                  children: <Widget>[
                    MediaQuery.withClampedTextScaling(
                      maxScaleFactor: 1.35,
                      child: NavigationRail(
                        backgroundColor: colors.surface,
                        indicatorColor: colors.accentSoft,
                        indicatorShape: AppRadius.pillShape,
                        labelType: NavigationRailLabelType.all,
                        selectedIndex: activeIndex,
                        selectedIconTheme: IconThemeData(color: colors.accent, size: 22),
                        unselectedIconTheme: IconThemeData(color: colors.textSecondary, size: 22),
                        selectedLabelTextStyle: AppTypography.navigationLabel(
                          colors.accent,
                          myanmar: isMyanmar,
                        ),
                        unselectedLabelTextStyle: AppTypography.navigationLabel(
                          colors.textSecondary,
                          myanmar: isMyanmar,
                        ),
                        onDestinationSelected: (index) {
                          navigationShell.goBranch(index, initialLocation: index == activeIndex);
                        },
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
                    VerticalDivider(width: 1, thickness: 1, color: colors.border),
                    Expanded(
                      child: MediaQuery.removePadding(
                        context: scaffoldBodyContext,
                        removeTop: true,
                        child: Builder(builder: buildFramedBody),
                      ),
                    ),
                  ],
                ),
              ),
            );
          }

          return SafeArea(top: false, bottom: false, child: buildFramedBody(scaffoldBodyContext));
        },
      ),
      bottomNavigationBar: useNavigationRail
          ? null
          : AppFloatingNavCapsule(
              selectedIndex: activeIndex,
              onDestinationSelected: (index) {
                navigationShell.goBranch(index, initialLocation: index == activeIndex);
              },
              destinations: <AppFloatingNavDestination>[
                AppFloatingNavDestination(
                  icon: Icons.home_outlined,
                  selectedIcon: Icons.home_rounded,
                  label: l10n.portalNavOverview,
                ),
                AppFloatingNavDestination(
                  icon: Icons.receipt_long_outlined,
                  selectedIcon: Icons.receipt_long_rounded,
                  label: l10n.portalNavInvoices,
                ),
                AppFloatingNavDestination(
                  icon: Icons.payments_outlined,
                  selectedIcon: Icons.payments_rounded,
                  label: l10n.portalNavReceipts,
                ),
                AppFloatingNavDestination(
                  icon: Icons.stars_outlined,
                  selectedIcon: Icons.stars_rounded,
                  label: l10n.portalNavLoyalty,
                ),
              ],
            ),
    );
  }
}
