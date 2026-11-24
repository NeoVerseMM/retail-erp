import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/preferences/preferences_models.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../domain/auth_models.dart';
import 'auth_controller.dart';

class TenantSelectScreen extends ConsumerWidget {
  const TenantSelectScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final isBusy = ref.watch(authBusyProvider);
    final actionError = ref.watch(authActionErrorProvider);
    final prefsError = ref.watch(preferencesControllerProvider.select((s) => s.errorMessage));
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final memberships = session?.memberships ?? const <StaffMembership>[];

    return Scaffold(
      appBar: AppBar(
        title: Text(l10n.selectShopWorkspace),
        actions: [
          const PreferencesAppBarButton(),
          IconButton(
            tooltip: l10n.signOutTooltip,
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: isBusy ? null : () => ref.read(authControllerProvider.notifier).logout(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.fromLTRB(AppSpacing.md, 10, AppSpacing.md, AppSpacing.md),
          children: [
            if (prefsError != null && prefsError.isNotEmpty) ...[
              AppErrorBanner(
                message: prefsError,
                onDismiss: () => ref.read(preferencesControllerProvider.notifier).clearError(),
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
            if (session != null) ...[
              Text(
                '${l10n.signedInAsPrefix} ${session.user.fullName}',
                style: AppTypography.withMyanmarSafety(
                  theme.textTheme.titleMedium ??
                      AppTypography.sectionTitle(colors.textPrimary, myanmar: true),
                ),
              ),
              const SizedBox(height: 2),
              Text(
                l10n.chooseWorkspaceHint,
                style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
              ),
              const SizedBox(height: AppSpacing.md),
            ],
            if (actionError != null && actionError.isNotEmpty) ...[
              AppErrorBanner(
                message: actionError,
                onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
            if (memberships.isEmpty)
              AppEmptyState(
                icon: Icons.storefront_outlined,
                title: l10n.noActiveMembershipsTitle,
                message: l10n.noActiveMembershipsMessage,
              )
            else
              for (final membership in memberships) ...[
                AppCard(
                  padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
                  accentStripeColor: membership.workspaceMode == AppWorkspaceMode.live
                      ? colors.success
                      : colors.loyalty,
                  semanticLabel: isBusy ? null : membership.tenantName,
                  onTap: isBusy
                      ? null
                      : () => ref
                            .read(authControllerProvider.notifier)
                            .switchTenant(membership.tenantId),
                  child: Row(
                    children: [
                      Container(
                        width: 40,
                        height: 40,
                        decoration: BoxDecoration(
                          color: colors.accentSoft,
                          borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                        ),
                        child: Icon(Icons.store_outlined, color: colors.accent, size: 20),
                      ),
                      const SizedBox(width: 10),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AppBilingualName(
                              primary: membership.tenantName,
                              secondary: membership.tenantNameSecondary,
                              primaryStyle: theme.textTheme.titleMedium,
                            ),
                            const SizedBox(height: 3),
                            Wrap(
                              spacing: 6,
                              runSpacing: AppSpacing.xs,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  '${membership.tenantSlug} • ${membership.defaultCurrency}',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: colors.textSecondary,
                                  ),
                                ),
                                AppStatusBadge.workspaceMode(membership.workspaceMode),
                                AppStatusBadge(
                                  label: membership.isOwner ? l10n.ownerLabel : l10n.staffLabel,
                                  icon: Icons.verified_user_outlined,
                                  tone: membership.isOwner
                                      ? AppStatusTone.info
                                      : AppStatusTone.neutral,
                                ),
                              ],
                            ),
                            const SizedBox(height: 3),
                            Text(
                              membership.workspaceMode == AppWorkspaceMode.live
                                  ? l10n.workspaceLiveTagHint
                                  : l10n.workspaceTestTagHint,
                              style: AppTypography.withMyanmarSafety(
                                theme.textTheme.bodySmall?.copyWith(
                                      color: membership.workspaceMode == AppWorkspaceMode.live
                                          ? colors.textMuted
                                          : colors.loyalty,
                                    ) ??
                                    AppTypography.caption(colors.textMuted, myanmar: true),
                              ),
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: 6),
                      if (isBusy)
                        const SizedBox(
                          width: 20,
                          height: 20,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        )
                      else
                        Icon(Icons.chevron_right, color: colors.textMuted),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
              ],
          ],
        ),
      ),
    );
  }
}
