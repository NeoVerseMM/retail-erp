import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import 'portal_providers.dart';

class PortalOverviewScreen extends ConsumerWidget {
  const PortalOverviewScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profileAsync = ref.watch(portalProfileProvider);
    final invoicesAsync = ref.watch(portalInvoicesProvider);
    final colors = context.appColors;
    final theme = Theme.of(context);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalProfileProvider);
        ref.invalidate(portalInvoicesProvider);
        await Future.wait([
          ref.read(portalProfileProvider.future),
          ref.read(portalInvoicesProvider.future),
        ]);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          profileAsync.when(
            loading: () => const AppLoadingState(message: 'Loading account overview...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Failed to load profile.',
              onRetry: () => ref.invalidate(portalProfileProvider),
            ),
            data: (profile) {
              final hasBalance = MoneyFormatter.isGreaterThanZero(profile.outstandingArBalance);
              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        Row(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Expanded(
                              child: Column(
                                crossAxisAlignment: CrossAxisAlignment.start,
                                children: [
                                  Text(profile.name, style: theme.textTheme.titleLarge),
                                  const SizedBox(height: AppSpacing.xs),
                                  Text(
                                    '${profile.code} • ${profile.phone}',
                                    style: theme.textTheme.bodyMedium?.copyWith(
                                      color: colors.textSecondary,
                                    ),
                                  ),
                                ],
                              ),
                            ),
                            AppStatusBadge(
                              label: profile.isActive ? 'Active' : 'Inactive',
                              icon: profile.isActive
                                  ? Icons.check_circle_outline
                                  : Icons.pause_circle_outline,
                              tone: profile.isActive
                                  ? AppStatusTone.success
                                  : AppStatusTone.neutral,
                            ),
                          ],
                        ),
                        if (profile.creditLimit != null && profile.creditLimit!.isNotEmpty) ...[
                          const SizedBox(height: AppSpacing.md),
                          AppKeyValueRow(
                            label: 'Credit Limit',
                            value: MoneyFormatter.formatMoney(
                              profile.creditLimit!,
                              scale: profile.currencyScale,
                              currency: profile.defaultCurrency,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final textScale = MediaQuery.textScalerOf(context).scale(1);
                      final stackMetrics = textScale > 1.35 || constraints.maxWidth < 360;

                      final balanceTile = AppMetricTile(
                        label: 'Outstanding Balance',
                        value: MoneyFormatter.formatMoney(
                          profile.outstandingArBalance,
                          scale: profile.currencyScale,
                          currency: profile.defaultCurrency,
                        ),
                        icon: Icons.account_balance_wallet_outlined,
                        accentColor: hasBalance ? colors.danger : colors.success,
                        softBackgroundColor: hasBalance ? colors.dangerSoft : colors.successSoft,
                        hint: hasBalance ? 'Review unpaid invoices' : 'All settled',
                        onTap: () {
                          ref
                              .read(portalInvoiceFilterProvider.notifier)
                              .setFilter(PortalInvoiceFilter.unpaid);
                          context.go('/portal/invoices');
                        },
                      );

                      final loyaltyTile = AppMetricTile(
                        label: 'Loyalty Points',
                        value: MoneyFormatter.formatPoints(profile.loyaltyBalance),
                        icon: Icons.stars_outlined,
                        accentColor: colors.loyalty,
                        softBackgroundColor: colors.loyaltySoft,
                        hint: 'View points ledger',
                        onTap: () => context.go('/portal/loyalty'),
                      );

                      if (stackMetrics) {
                        return Column(
                          children: [
                            balanceTile,
                            const SizedBox(height: AppSpacing.md),
                            loyaltyTile,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: balanceTile),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(child: loyaltyTile),
                        ],
                      );
                    },
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.xl),
          AppSectionHeader(
            title: 'Recent Invoices',
            actionLabel: 'View All',
            onActionPressed: () => context.go('/portal/invoices'),
          ),
          const SizedBox(height: AppSpacing.sm),
          invoicesAsync.when(
            loading: () => const AppLoadingState(message: 'Loading recent invoices...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load invoices.',
              onRetry: () => ref.invalidate(portalInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'No Invoices Yet',
                  message: 'Your invoices from this shop will appear here once issued.',
                );
              }
              final currency = profileAsync.asData?.value.defaultCurrency ?? 'MMK';
              final scale = profileAsync.asData?.value.currencyScale ?? 0;
              final recent = invoices.take(4).toList(growable: false);

              return Column(
                children: [
                  for (final invoice in recent) ...[
                    AppCard(
                      semanticLabel: 'Invoice ${invoice.displayNumber}',
                      onTap: () => context.push('/portal/invoices/${invoice.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  invoice.displayNumber,
                                  style: theme.textTheme.titleMedium,
                                ),
                              ),
                              AppStatusBadge.invoiceStatus(invoice.status),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            DateFormatter.formatDate(invoice.issuedAt),
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: 'Total',
                            value: MoneyFormatter.formatMoney(
                              invoice.grandTotal,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount))
                            AppKeyValueRow(
                              label: 'Remaining Due',
                              value: MoneyFormatter.formatMoney(
                                invoice.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.bodyStrong(colors.danger),
                            ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                  ],
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}
