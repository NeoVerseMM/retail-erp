import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import 'portal_providers.dart';

class PortalLoyaltyScreen extends ConsumerWidget {
  const PortalLoyaltyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loyaltyAsync = ref.watch(portalLoyaltyProvider);
    final colors = context.appColors;
    final theme = Theme.of(context);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalLoyaltyProvider);
        await ref.read(portalLoyaltyProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          loyaltyAsync.when(
            loading: () => const AppLoadingState(message: 'Loading loyalty ledger...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load loyalty balance.',
              onRetry: () => ref.invalidate(portalLoyaltyProvider),
            ),
            data: (summary) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AppCard(
                  backgroundColor: colors.loyaltySoft,
                  borderColor: colors.loyalty.withValues(alpha: 0.25),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.stars_rounded, color: colors.loyalty, size: 24),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(
                            child: Text(
                              'Available Loyalty Balance',
                              style: AppTypography.label(colors.loyalty),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        MoneyFormatter.formatPoints(summary.currentBalance),
                        style: AppTypography.displayHero(colors.textPrimary)
                            .copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final textScale = MediaQuery.textScalerOf(context).scale(1);
                    final stack = textScale > 1.35 || constraints.maxWidth < 360;
                    final earned = AppMetricTile(
                      label: 'Lifetime Earned',
                      value: MoneyFormatter.formatPoints(summary.lifetimeEarned),
                      icon: Icons.trending_up,
                      accentColor: colors.success,
                      softBackgroundColor: colors.successSoft,
                    );
                    final redeemed = AppMetricTile(
                      label: 'Lifetime Redeemed',
                      value: MoneyFormatter.formatPoints(summary.lifetimeRedeemed),
                      icon: Icons.redeem_outlined,
                      accentColor: colors.accent,
                      softBackgroundColor: colors.accentSoft,
                    );
                    if (stack) {
                      return Column(
                        children: [
                          earned,
                          const SizedBox(height: AppSpacing.md),
                          redeemed,
                        ],
                      );
                    }
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: earned),
                        const SizedBox(width: AppSpacing.md),
                        Expanded(child: redeemed),
                      ],
                    );
                  },
                ),
                const SizedBox(height: AppSpacing.xl),
                const AppSectionHeader(title: 'Points Ledger'),
                const SizedBox(height: AppSpacing.sm),
                if (summary.transactions.isEmpty)
                  const AppEmptyState(
                    icon: Icons.stars_outlined,
                    title: 'No Loyalty Activity Yet',
                    message: 'Points earned or redeemed from store purchases will appear here.',
                  )
                else
                  for (final tx in summary.transactions) ...[
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(child: Text(tx.txType, style: theme.textTheme.titleSmall)),
                              Text(
                                MoneyFormatter.formatPoints(tx.pointsDelta, showPlusSign: true),
                                style: AppTypography.bodyStrong(
                                  MoneyFormatter.isNegative(tx.pointsDelta)
                                      ? colors.danger
                                      : colors.success,
                                ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                              ),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${tx.referenceType} • ${DateFormatter.formatDateTime(tx.createdAt)}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          AppKeyValueRow(
                            label: 'Balance After',
                            value: MoneyFormatter.formatPoints(tx.balanceAfter),
                          ),
                          if (tx.notes != null && tx.notes!.trim().isNotEmpty)
                            Text(
                              tx.notes!,
                              style: theme.textTheme.bodySmall?.copyWith(
                                color: colors.textSecondary,
                              ),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                  ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
