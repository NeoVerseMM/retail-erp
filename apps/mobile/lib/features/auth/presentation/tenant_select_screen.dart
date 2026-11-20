import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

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
    final colors = context.appColors;
    final theme = Theme.of(context);
    final memberships = session?.memberships ?? const <StaffMembership>[];

    return Scaffold(
      appBar: AppBar(
        title: const Text('Select Shop Workspace'),
        actions: [
          IconButton(
            tooltip: 'Sign out',
            onPressed: isBusy ? null : () => ref.read(authControllerProvider.notifier).logout(),
            icon: const Icon(Icons.logout),
          ),
        ],
      ),
      body: SafeArea(
        child: ListView(
          padding: const EdgeInsets.all(AppSpacing.lg),
          children: [
            if (session != null) ...[
              Text('Signed in as ${session.user.fullName}', style: theme.textTheme.titleMedium),
              const SizedBox(height: AppSpacing.xs),
              Text(
                'Choose an active store workspace to launch POS, inventory, and invoice tools.',
                style: theme.textTheme.bodyMedium?.copyWith(color: colors.textSecondary),
              ),
              const SizedBox(height: AppSpacing.lg),
            ],
            if (actionError != null && actionError.isNotEmpty) ...[
              AppErrorBanner(
                message: actionError,
                onDismiss: () => ref.read(authControllerProvider.notifier).clearError(),
              ),
              const SizedBox(height: AppSpacing.md),
            ],
            if (memberships.isEmpty)
              const AppEmptyState(
                icon: Icons.storefront_outlined,
                title: 'No Active Store Memberships',
                message: 'Ask your store administrator to assign your staff account to a shop.',
              )
            else
              for (final membership in memberships) ...[
                AppCard(
                  semanticLabel: isBusy ? null : 'Open ${membership.tenantName}',
                  onTap: isBusy
                      ? null
                      : () => ref
                            .read(authControllerProvider.notifier)
                            .switchTenant(membership.tenantId),
                  child: Row(
                    children: [
                      Container(
                        width: 44,
                        height: 44,
                        decoration: BoxDecoration(
                          color: colors.accentSoft,
                          borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                        ),
                        child: Icon(Icons.store_outlined, color: colors.accent),
                      ),
                      const SizedBox(width: AppSpacing.md),
                      Expanded(
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(membership.tenantName, style: theme.textTheme.titleMedium),
                            const SizedBox(height: AppSpacing.xs),
                            Wrap(
                              spacing: AppSpacing.sm,
                              runSpacing: AppSpacing.xs,
                              crossAxisAlignment: WrapCrossAlignment.center,
                              children: [
                                Text(
                                  '${membership.tenantSlug} • ${membership.defaultCurrency}',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: colors.textSecondary,
                                  ),
                                ),
                                AppStatusBadge(
                                  label: membership.isOwner ? 'Owner' : 'Staff',
                                  icon: Icons.verified_user_outlined,
                                  tone: membership.isOwner
                                      ? AppStatusTone.info
                                      : AppStatusTone.neutral,
                                ),
                              ],
                            ),
                          ],
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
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
                const SizedBox(height: AppSpacing.md),
              ],
          ],
        ),
      ),
    );
  }
}
