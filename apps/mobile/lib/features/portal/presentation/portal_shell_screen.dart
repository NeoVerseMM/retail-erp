import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';

class PortalShellScreen extends ConsumerWidget {
  const PortalShellScreen({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final prefsError = ref.watch(preferencesControllerProvider.select((s) => s.errorMessage));
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final shopName = session?.tenant?.name ?? l10n.customerPortalDefaultTitle;
    final customerName = session?.customer?.name;
    final scaleFactor = MediaQuery.textScalerOf(context).scale(1);
    // AppBar clamps title text scaling at 1.34; scale two-line toolbar height accordingly.
    final effectiveTitleScale = scaleFactor.clamp(1.0, 1.34);
    final hasSubtitle = customerName != null && customerName.isNotEmpty;
    final toolbarHeight = hasSubtitle
        ? (64.0 * effectiveTitleScale).ceilToDouble()
        : kToolbarHeight;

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
                Theme.of(context).appBarTheme.titleTextStyle ??
                    AppTypography.pageTitle(context.appColors.textPrimary, myanmar: isMyanmar),
              ),
            ),
            if (customerName != null && customerName.isNotEmpty)
              Text(
                customerName,
                style: AppTypography.withMyanmarSafety(
                  Theme.of(context).textTheme.bodySmall ??
                      AppTypography.caption(context.appColors.textSecondary, myanmar: isMyanmar),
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
        child: Column(
          children: [
            if (prefsError != null && prefsError.isNotEmpty)
              Padding(
                padding: const EdgeInsets.fromLTRB(AppSpacing.lg, AppSpacing.md, AppSpacing.lg, 0),
                child: AppErrorBanner(
                  message: prefsError,
                  onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
                ),
              ),
            Expanded(child: navigationShell),
          ],
        ),
      ),
      bottomNavigationBar: NavigationBar(
        selectedIndex: navigationShell.currentIndex,
        onDestinationSelected: (index) {
          navigationShell.goBranch(index, initialLocation: index == navigationShell.currentIndex);
        },
        destinations: [
          NavigationDestination(
            icon: const Icon(Icons.home_outlined),
            selectedIcon: const Icon(Icons.home),
            label: l10n.portalNavOverview,
          ),
          NavigationDestination(
            icon: const Icon(Icons.receipt_long_outlined),
            selectedIcon: const Icon(Icons.receipt_long),
            label: l10n.portalNavInvoices,
          ),
          NavigationDestination(
            icon: const Icon(Icons.payments_outlined),
            selectedIcon: const Icon(Icons.payments),
            label: l10n.portalNavReceipts,
          ),
          NavigationDestination(
            icon: const Icon(Icons.stars_outlined),
            selectedIcon: const Icon(Icons.stars),
            label: l10n.portalNavLoyalty,
          ),
        ],
      ),
    );
  }
}
