import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_nav_permissions.dart';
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

  ({String label, IconData icon, IconData selectedIcon}) _navMetaFor(
    PortalNavTab tab,
    AppL10n l10n,
  ) => switch (tab) {
    PortalNavTab.overview => (
      label: l10n.portalNavOverview,
      icon: Icons.home_outlined,
      selectedIcon: Icons.home_rounded,
    ),
    PortalNavTab.invoices => (
      label: l10n.portalNavInvoices,
      icon: Icons.receipt_long_outlined,
      selectedIcon: Icons.receipt_long_rounded,
    ),
    PortalNavTab.receipts => (
      label: l10n.portalNavReceipts,
      icon: Icons.payments_outlined,
      selectedIcon: Icons.payments_rounded,
    ),
    PortalNavTab.loyalty => (
      label: l10n.portalNavLoyalty,
      icon: Icons.stars_outlined,
      selectedIcon: Icons.stars_rounded,
    ),
    PortalNavTab.settings => (
      label: l10n.portalNavSettings,
      icon: Icons.settings_outlined,
      selectedIcon: Icons.settings_rounded,
    ),
  };

  NavigationRailDestination _buildRailDestination(PortalNavTab tab, AppL10n l10n) {
    final meta = _navMetaFor(tab, l10n);
    return NavigationRailDestination(
      icon: Icon(meta.icon),
      selectedIcon: Icon(meta.selectedIcon),
      label: _railDestinationLabel(meta.label),
    );
  }

  VelaNavDestination _buildBottomDestination(PortalNavTab tab, AppL10n l10n) {
    final meta = _navMetaFor(tab, l10n);
    return VelaNavDestination(icon: meta.icon, selectedIcon: meta.selectedIcon, label: meta.label);
  }

  Future<void> _reconnectActivePortal(BuildContext context, WidgetRef ref) async {
    final notifier = ref.read(networkConnectivityProvider.notifier);
    if (ref.read(networkConnectivityProvider).isReconnecting) {
      return;
    }
    notifier.setReconnecting(true);
    try {
      AppFailure? failure;
      switch (PortalNavTab.fromBranchIndex(navigationShell.currentIndex)) {
        case PortalNavTab.overview:
          final results = await Future.wait(<Future<AppFailure?>>[
            ref.read(portalProfileProvider.notifier).refresh(),
            ref.read(portalRecentInvoicesProvider.notifier).refresh(),
          ]);
          failure = results[0] ?? results[1];
        case PortalNavTab.invoices:
          failure = await ref.read(portalInvoicesProvider.notifier).refresh();
        case PortalNavTab.receipts:
          failure = await ref.read(portalReceiptsProvider.notifier).refresh();
        case PortalNavTab.loyalty:
          failure = await ref.read(portalLoyaltyProvider.notifier).refresh();
        case PortalNavTab.settings:
          failure = await ref.read(portalProfileProvider.notifier).refresh();
      }
      if (failure != null && context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } finally {
      notifier.setReconnecting(false);
    }
  }

  void _selectVisibleDestination(
    int visibleIndex,
    PortalNavPermissions permissions,
    int currentBranchIndex,
    bool hapticsEnabled,
  ) {
    final targetTab = permissions.tabForVisibleIndex(visibleIndex);
    if (targetTab.branchIndex != currentBranchIndex && hapticsEnabled) {
      HapticFeedback.selectionClick();
    }
    navigationShell.goBranch(
      targetTab.branchIndex,
      initialLocation: targetTab.branchIndex == currentBranchIndex,
    );
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final config = ref.watch(appConfigProvider);
    final session = ref.watch(authControllerProvider).asData?.value;
    final connectivity = ref.watch(networkConnectivityProvider);
    final navPermissions = ref.watch(portalNavPermissionsProvider);
    final hapticsEnabled = ref.watch(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    final prefsError = ref.watch(preferencesControllerProvider.select((s) => s.errorMessage));
    final prefsErrorRequestId = ref.watch(
      preferencesControllerProvider.select((s) => s.errorRequestId),
    );
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final shopName = session?.tenant?.name ?? l10n.customerPortalDefaultTitle;
    final customerName = session?.customer?.name;

    final visibleTabs = navPermissions.resolveVisibleTabs();
    final currentBranchIndex = navigationShell.currentIndex;
    final currentTab = PortalNavTab.fromBranchIndex(currentBranchIndex);
    final activeVisibleIndex = navPermissions.visibleIndexForBranch(currentBranchIndex);
    final effectiveTab = visibleTabs[activeVisibleIndex];

    if (!visibleTabs.contains(currentTab)) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (navigationShell.currentIndex != effectiveTab.branchIndex) {
          navigationShell.goBranch(effectiveTab.branchIndex);
        }
      });
    }

    final String primaryTitle = switch (effectiveTab) {
      PortalNavTab.overview => shopName,
      PortalNavTab.invoices => l10n.portalNavInvoices,
      PortalNavTab.receipts => l10n.portalNavReceipts,
      PortalNavTab.loyalty => l10n.portalNavLoyalty,
      PortalNavTab.settings => l10n.portalNavSettings,
    };
    final String? secondaryTitle = effectiveTab == PortalNavTab.overview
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
    final useLargeTabTitle = effectiveTab != PortalNavTab.overview;
    final baseHeight = useLargeTabTitle
        ? (hasSubtitle ? (anyMyanmar ? 64.0 : 56.0) : (anyMyanmar ? 54.0 : 50.0))
        : (hasSubtitle ? (anyMyanmar ? 60.0 : 54.0) : (anyMyanmar ? 52.0 : 50.0));
    final toolbarHeight = (baseHeight * effectiveTitleScale).ceilToDouble();
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final useNavigationRail = AppBreakpoints.isTabletOrWider(viewportWidth);
    final showNavigationRail = useNavigationRail && visibleTabs.length >= 2;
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

    final canSwitchShop = effectiveTab == PortalNavTab.overview && !config.isWhiteLabelLocked;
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

    final Widget appBarTitleContent = effectiveTab == PortalNavTab.overview
        ? Row(
            children: <Widget>[
              const VelaBrandMark(size: 32, elevated: false),
              const SizedBox(width: AppSpacing.sm),
              Expanded(child: titleColumn),
            ],
          )
        : titleColumn;

    final bool isRefreshing = connectivity.isReconnecting;

    return Scaffold(
      extendBody: !useNavigationRail,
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
          if (effectiveTab != PortalNavTab.settings)
            IconButton(
              key: const ValueKey<String>('portal-manual-refresh-button'),
              tooltip: isRefreshing ? l10n.refreshingStatusLabel : l10n.refreshActionTooltip,
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              padding: EdgeInsets.zero,
              onPressed: isRefreshing
                  ? null
                  : () {
                      if (hapticsEnabled) {
                        HapticFeedback.selectionClick();
                      }
                      _reconnectActivePortal(context, ref);
                    },
              icon: Container(
                width: 38,
                height: 38,
                decoration: BoxDecoration(
                  color: colors.surface,
                  shape: BoxShape.circle,
                  border: Border.all(
                    color: highContrast ? colors.controlBorder : colors.border,
                    width: 1,
                  ),
                ),
                alignment: Alignment.center,
                child: isRefreshing
                    ? SizedBox(
                        width: 16,
                        height: 16,
                        child: CircularProgressIndicator(
                          strokeWidth: 2,
                          value: AppMotion.shouldReduceMotion(context) ? 0.72 : null,
                          valueColor: AlwaysStoppedAnimation<Color>(colors.accent),
                        ),
                      )
                    : Icon(
                        Icons.refresh_rounded,
                        size: context.velaIcon(19, min: 17, max: 21),
                        color: colors.textPrimary,
                      ),
              ),
            ),
          if (effectiveTab != PortalNavTab.settings)
            PreferencesAppBarButton(
              monogramName: effectiveTab == PortalNavTab.overview ? customerName : null,
            ),
        ],
      ),
      body: showNavigationRail
          ? SafeArea(
              top: false,
              child: Row(
                children: <Widget>[
                  MediaQuery.withClampedTextScaling(
                    maxScaleFactor: 1.35,
                    child: NavigationRail(
                      selectedIndex: activeVisibleIndex,
                      onDestinationSelected: (index) => _selectVisibleDestination(
                        index,
                        navPermissions,
                        currentBranchIndex,
                        hapticsEnabled,
                      ),
                      destinations: <NavigationRailDestination>[
                        for (final tab in visibleTabs) _buildRailDestination(tab, l10n),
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
          : VelaBottomNavBar(
              selectedIndex: activeVisibleIndex,
              isMyanmar: isMyanmar,
              animationDuration: AppMotion.duration(context, VelaBottomNavBar.defaultGlideDuration),
              onDestinationSelected: (index) => _selectVisibleDestination(
                index,
                navPermissions,
                currentBranchIndex,
                hapticsEnabled,
              ),
              destinations: <VelaNavDestination>[
                for (final tab in visibleTabs) _buildBottomDestination(tab, l10n),
              ],
            ),
    );
  }
}
