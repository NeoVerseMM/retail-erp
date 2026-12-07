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
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalLoyaltyScreen extends ConsumerWidget {
  const PortalLoyaltyScreen({super.key});

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalLoyaltyProvider.notifier).refresh();
      if (failure != null && context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } on AppFailure catch (failure) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } catch (_) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, ServerFailure(message: l10n.refreshFailedFallback));
      }
    }
  }

  Future<void> _handleLoadMore(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalLoyaltyProvider.notifier).loadMore();
      if (failure != null && context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } on AppFailure catch (failure) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, failure);
      }
    } catch (_) {
      if (context.mounted) {
        showSafeRefreshErrorSnackBar(context, ServerFailure(message: l10n.refreshFailedFallback));
      }
    }
  }

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final loyaltyAsync = ref.watch(portalLoyaltyProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.lg
        : AppSpacing.md;

    final hasBilingualShop =
        tenant != null &&
        tenant.nameSecondary != null &&
        tenant.nameSecondary!.trim().isNotEmpty &&
        tenant.nameSecondary!.trim() != tenant.name.trim();

    final summary = loyaltyAsync.asData?.value;
    if (summary == null) {
      return RefreshIndicator(
        onRefresh: () => _handleRefresh(context, ref, l10n),
        child: ListView(
          physics: const AlwaysScrollableScrollPhysics(),
          padding: EdgeInsets.fromLTRB(
            horizontalPadding,
            AppSpacing.sm,
            horizontalPadding,
            AppSpacing.md,
          ),
          children: <Widget>[
            if (hasBilingualShop) ...<Widget>[
              AppBilingualName(
                primary: tenant.name,
                secondary: tenant.nameSecondary,
                primaryStyle: AppTypography.subsectionTitle(colors.textPrimary, myanmar: true),
              ),
              const SizedBox(height: 6),
            ],
            if (loyaltyAsync.isLoading)
              AppLoadingState(message: l10n.loadingLoyaltyLedger)
            else if (loyaltyAsync.hasError)
              AppErrorBanner(
                message: localizeError(loyaltyAsync.error!, l10n, fallback: l10n.unableLoadLoyalty),
                requestId: extractErrorRequestId(loyaltyAsync.error),
                onRetry: () => ref.read(portalLoyaltyProvider.notifier).refresh(),
              ),
          ],
        ),
      );
    }

    final txs = summary.transactions;
    final showLoadMore = txs.isNotEmpty && summary.hasMore;
    final itemCount = 1 + txs.length + (showLoadMore ? 1 : 0);

    return RefreshIndicator(
      onRefresh: () => _handleRefresh(context, ref, l10n),
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          horizontalPadding,
          AppSpacing.sm,
          horizontalPadding,
          AppSpacing.md,
        ),
        itemCount: itemCount,
        itemBuilder: (context, index) {
          if (index == 0) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                if (hasBilingualShop) ...<Widget>[
                  AppBilingualName(
                    primary: tenant.name,
                    secondary: tenant.nameSecondary,
                    primaryStyle: AppTypography.subsectionTitle(colors.textPrimary, myanmar: true),
                  ),
                  const SizedBox(height: 6),
                ],
                AppCard(
                  padding: const EdgeInsets.all(14),
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Row(
                        children: <Widget>[
                          Icon(Icons.stars_outlined, color: colors.textSecondary, size: 18),
                          const SizedBox(width: 6),
                          Expanded(
                            child: Text(
                              l10n.availableLoyaltyBalanceLabel,
                              style: AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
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
                        style: AppTypography.displayHero(colors.textPrimary, myanmar: isMyanmar),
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
                    );
                    final redeemed = AppMetricTile(
                      label: l10n.lifetimeRedeemedLabel,
                      value: MoneyFormatter.formatPoints(
                        summary.lifetimeRedeemed,
                        unitLabel: l10n.pointsUnitLabel,
                      ),
                      icon: Icons.redeem_outlined,
                    );
                    if (stack) {
                      return Column(
                        children: <Widget>[earned, const SizedBox(height: 8), redeemed],
                      );
                    }
                    return Row(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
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
                if (txs.isEmpty)
                  AppEmptyState(
                    icon: Icons.stars_outlined,
                    title: l10n.noLoyaltyActivityTitle,
                    message: l10n.noLoyaltyActivityMessage,
                  ),
              ],
            );
          }

          final txIndex = index - 1;
          if (txIndex == txs.length) {
            return Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs),
              child: AppButton(
                label: l10n.loadMoreLabel,
                icon: Icons.expand_more_rounded,
                variant: AppButtonVariant.secondary,
                fullWidth: true,
                isLoading: summary.isLoadingMore,
                onPressed: () => _handleLoadMore(context, ref, l10n),
              ),
            );
          }

          return Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: _LoyaltyTransactionCard(tx: txs[txIndex], isMyanmar: isMyanmar),
          );
        },
      ),
    );
  }
}

class _LoyaltyTransactionCard extends StatelessWidget {
  const _LoyaltyTransactionCard({required this.tx, required this.isMyanmar});

  final PortalLoyaltyTransaction tx;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final isNeg = MoneyFormatter.isNegative(tx.pointsDelta);
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final txTypeLabel = l10n.loyaltyTxTypeLabel(tx.txType);
    final refTypeLabel = l10n.loyaltyReferenceTypeLabel(tx.referenceType);

    final detailsColumn = Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      children: [
        AppResponsiveHeader(
          rowCrossAxisAlignment: CrossAxisAlignment.center,
          leading: Text(
            txTypeLabel,
            style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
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
            ),
          ),
        ),
        const SizedBox(height: 3),
        AppResponsiveHeader(
          rowCrossAxisAlignment: CrossAxisAlignment.center,
          leading: Text(
            '$refTypeLabel • ${DateFormatter.formatDateTime(tx.createdAt)}',
            style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
          ),
          trailing: Text(
            '${l10n.balanceAfterLabel}: ${MoneyFormatter.formatPoints(tx.balanceAfter, unitLabel: l10n.pointsUnitLabel)}',
            style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
          ),
        ),
        if (tx.notes != null && tx.notes!.trim().isNotEmpty) ...[
          const SizedBox(height: 2),
          Text(
            tx.notes!,
            style: AppTypography.withMyanmarSafety(
              AppTypography.caption(colors.textSecondary, myanmar: true),
            ),
          ),
        ],
      ],
    );

    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
      accentStripeColor: isNeg ? colors.danger : colors.success,
      child: isLargeText
          ? detailsColumn
          : Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                ExcludeSemantics(
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(
                      color: isNeg ? colors.dangerSoft : colors.successSoft,
                      borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                    ),
                    child: Icon(
                      isNeg ? Icons.north_east_rounded : Icons.south_west_rounded,
                      size: 18,
                      color: isNeg ? colors.danger : colors.success,
                    ),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(child: detailsColumn),
              ],
            ),
    );
  }
}
