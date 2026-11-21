import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';

class StaffShellScreen extends ConsumerWidget {
  const StaffShellScreen({super.key, required this.navigationShell});

  final StatefulNavigationShell navigationShell;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final prefsError = ref.watch(preferencesControllerProvider.select((s) => s.errorMessage));
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final tenant = session?.tenant;
    final tenantName = tenant?.name ?? l10n.staffWorkspaceDefaultTitle;
    final staffName = session?.user.fullName ?? l10n.staffLabel;
    final canSwitchShop = (session?.memberships.length ?? 0) > 1;
    final scaleFactor = MediaQuery.textScalerOf(context).scale(1);
    // AppBar clamps title text scaling at 1.34; always reserve two-line height for tenant + staff subtitle.
    final effectiveTitleScale = scaleFactor.clamp(1.0, 1.34);
    final toolbarHeight = (64.0 * effectiveTitleScale).ceilToDouble();

    final Color bannerBg = switch (tenant?.workspaceMode ?? AppWorkspaceMode.live) {
      AppWorkspaceMode.live => colors.surfaceSubtle,
      AppWorkspaceMode.uat => colors.accentSoft,
      AppWorkspaceMode.demo => colors.loyaltySoft,
    };

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: toolbarHeight,
        title: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.start,
          children: [
            Text(
              tenantName,
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
              style: AppTypography.withMyanmarSafety(
                Theme.of(context).appBarTheme.titleTextStyle ??
                    AppTypography.pageTitle(colors.textPrimary, myanmar: isMyanmar),
              ),
            ),
            Text(
              '$staffName • ${l10n.staffModeLabel}',
              style: AppTypography.withMyanmarSafety(
                Theme.of(context).textTheme.bodySmall ??
                    AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
              ),
              maxLines: 1,
              overflow: TextOverflow.ellipsis,
            ),
          ],
        ),
        actions: [
          const PreferencesAppBarButton(),
          if (canSwitchShop)
            IconButton(
              tooltip: l10n.switchShopTooltip,
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              onPressed: () => context.go('/select-tenant'),
              icon: const Icon(Icons.swap_horiz),
            ),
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
            if (tenant != null)
              Container(
                width: double.infinity,
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.lg,
                  vertical: AppSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: bannerBg,
                  border: Border(bottom: BorderSide(color: colors.border)),
                ),
                child: Row(
                  children: [
                    AppStatusBadge.workspaceMode(tenant.workspaceMode),
                    const SizedBox(width: AppSpacing.sm),
                    Expanded(
                      child: Text(
                        '${tenant.slug} • ${l10n.workspaceDescription(tenant.workspaceMode)}',
                        maxLines: 2,
                        overflow: TextOverflow.ellipsis,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.label(colors.textPrimary, myanmar: isMyanmar),
                        ),
                      ),
                    ),
                  ],
                ),
              ),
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
            icon: const Icon(Icons.point_of_sale_outlined),
            selectedIcon: const Icon(Icons.point_of_sale),
            label: l10n.staffNavPos,
          ),
          NavigationDestination(
            icon: const Icon(Icons.inventory_2_outlined),
            selectedIcon: const Icon(Icons.inventory_2),
            label: l10n.staffNavStock,
          ),
          NavigationDestination(
            icon: const Icon(Icons.receipt_long_outlined),
            selectedIcon: const Icon(Icons.receipt_long),
            label: l10n.staffNavInvoices,
          ),
          NavigationDestination(
            icon: const Icon(Icons.payments_outlined),
            selectedIcon: const Icon(Icons.payments),
            label: l10n.staffNavReceipts,
          ),
        ],
      ),
    );
  }
}
