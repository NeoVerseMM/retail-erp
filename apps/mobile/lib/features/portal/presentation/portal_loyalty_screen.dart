import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import 'portal_providers.dart';

class PortalLoyaltyScreen extends ConsumerWidget {
  const PortalLoyaltyScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loyaltyAsync = ref.watch(portalLoyaltyProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalLoyaltyProvider);
        await ref.read(portalLoyaltyProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(AppSpacing.md, AppSpacing.sm, AppSpacing.md, AppSpacing.md),
        children: [
          if (tenant != null &&
              tenant.nameSecondary != null &&
              tenant.nameSecondary!.trim().isNotEmpty &&
              tenant.nameSecondary!.trim() != tenant.name.trim()) ...[
            AppBilingualName(
              primary: tenant.name,
              secondary: tenant.nameSecondary,
              primaryStyle: theme.textTheme.titleSmall,
            ),
            const SizedBox(height: 6),
          ],
          loyaltyAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingLoyaltyLedger),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadLoyalty,
              onRetry: () => ref.invalidate(portalLoyaltyProvider),
            ),
            data: (summary) => Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                AppCard(
                  padding: const EdgeInsets.all(14),
                  backgroundColor: colors.loyaltySoft,
                  borderColor: colors.loyalty.withValues(alpha: 0.3),
                  accentStripeColor: colors.loyalty,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      Row(
                        children: [
                          Icon(Icons.stars_rounded, color: colors.loyalty, size: 20),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              l10n.availableLoyaltyBalanceLabel,
                              style: AppTypography.label(colors.loyalty, myanmar: isMyanmar),
                            ),
                          ),
                        ],
                      ),
                      const SizedBox(height: 6),
                      Text(
                        MoneyFormatter.formatPoints(
                          summary.currentBalance,
                          unitLabel: l10n.pointsUnitLabel,
                        ),
                        style: AppTypography.displayHero(
                          colors.textPrimary,
                          myanmar: isMyanmar,
                        ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                    ],
                  ),
                ),
                const SizedBox(height: 8),
                LayoutBuilder(
                  builder: (context, constraints) {
                    final textScale = MediaQuery.textScalerOf(context).scale(1);
                    final stack = textScale > 1.35 || constraints.maxWidth < 340;
                    final earned = AppMetricTile(
                      label: l10n.lifetimeEarnedLabel,
                      value: MoneyFormatter.formatPoints(
                        summary.lifetimeEarned,
                        unitLabel: l10n.pointsUnitLabel,
                      ),
                      icon: Icons.trending_up,
                      accentColor: colors.success,
                      softBackgroundColor: colors.successSoft,
                    );
                    final redeemed = AppMetricTile(
                      label: l10n.lifetimeRedeemedLabel,
                      value: MoneyFormatter.formatPoints(
                        summary.lifetimeRedeemed,
                        unitLabel: l10n.pointsUnitLabel,
                      ),
                      icon: Icons.redeem_outlined,
                      accentColor: colors.accent,
                      softBackgroundColor: colors.accentSoft,
                    );
                    if (stack) {
                      return Column(
                        children: [
                          earned,
                          const SizedBox(height: 8),
                          redeemed,
                        ],
                      );
                    }
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Expanded(child: earned),
                        const SizedBox(width: 8),
                        Expanded(child: redeemed),
                      ],
                    );
                  },
                ),
                const SizedBox(height: 10),
                AppSectionHeader(title: l10n.pointsLedgerTitle),
                const SizedBox(height: 6),
                if (summary.transactions.isEmpty)
                  AppEmptyState(
                    icon: Icons.stars_outlined,
                    title: l10n.noLoyaltyActivityTitle,
                    message: l10n.noLoyaltyActivityMessage,
                  )
                else
                  for (final tx in summary.transactions) ...[
                    Builder(
                      builder: (context) {
                        final isNeg = MoneyFormatter.isNegative(tx.pointsDelta);
                        return AppCard(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          accentStripeColor: isNeg ? colors.danger : colors.success,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              AppResponsiveHeader(
                                rowCrossAxisAlignment: CrossAxisAlignment.center,
                                leading: Text(
                                  tx.txType,
                                  style: AppTypography.bodyStrong(
                                    colors.textPrimary,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                                trailing: Text(
                                  MoneyFormatter.formatPoints(
                                    tx.pointsDelta,
                                    showPlusSign: true,
                                    unitLabel: l10n.pointsUnitLabel,
                                  ),
                                  style: AppTypography.bodyStrong(
                                    isNeg ? colors.danger : colors.success,
                                    myanmar: isMyanmar,
                                  ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                                ),
                              ),
                              const SizedBox(height: 3),
                              AppResponsiveHeader(
                                rowCrossAxisAlignment: CrossAxisAlignment.center,
                                leading: Text(
                                  '${tx.referenceType} • ${DateFormatter.formatDateTime(tx.createdAt)}',
                                  style: AppTypography.caption(
                                    colors.textSecondary,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                                trailing: Text(
                                  '${l10n.balanceAfterLabel}: ${MoneyFormatter.formatPoints(tx.balanceAfter, unitLabel: l10n.pointsUnitLabel)}',
                                  style: AppTypography.caption(
                                    colors.textMuted,
                                    myanmar: isMyanmar,
                                  ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                                ),
                              ),
                              if (tx.notes != null && tx.notes!.trim().isNotEmpty) ...[
                                const SizedBox(height: 2),
                                Text(
                                  tx.notes!,
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.caption(
                                      colors.textSecondary,
                                      myanmar: true,
                                    ),
                                  ),
                                ),
                              ],
                            ],
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 6),
                  ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}
