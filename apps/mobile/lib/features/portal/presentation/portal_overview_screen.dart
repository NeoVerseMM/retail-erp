import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
import '../../../core/l10n/app_l10n.dart';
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
    final l10n = context.l10n;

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
            loading: () => AppLoadingState(message: l10n.loadingOverview),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.failedLoadProfile,
              onRetry: () => ref.invalidate(portalProfileProvider),
            ),
            data: (profile) {
              final hasBalance = MoneyFormatter.isGreaterThanZero(profile.outstandingArBalance);
              final isMyanmar = context.isMyanmarLocale;
              final heroAccent = hasBalance ? colors.danger : colors.success;
              final heroBackground = hasBalance ? colors.dangerSoft : colors.successSoft;
              final hasCreditLimit =
                  profile.creditLimit != null && profile.creditLimit!.trim().isNotEmpty;

              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  AppCard(
                    backgroundColor: heroBackground,
                    borderColor: heroAccent.withValues(alpha: 0.4),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppResponsiveHeader(
                          rowCrossAxisAlignment: CrossAxisAlignment.center,
                          leading: Text(
                            l10n.outstandingBalanceLabel,
                            style: AppTypography.withMyanmarSafety(
                              theme.textTheme.labelLarge?.copyWith(color: heroAccent) ??
                                  AppTypography.label(heroAccent, myanmar: isMyanmar),
                              forceLineHeight: isMyanmar,
                            ),
                          ),
                          trailing: AppStatusBadge(
                            label: hasBalance ? l10n.balanceDueStatus : l10n.balanceSettledStatus,
                            icon: hasBalance
                                ? Icons.account_balance_wallet_outlined
                                : Icons.check_circle_outline,
                            tone: hasBalance ? AppStatusTone.danger : AppStatusTone.success,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          MoneyFormatter.formatMoney(
                            profile.outstandingArBalance,
                            scale: profile.currencyScale,
                            currency: profile.defaultCurrency,
                          ),
                          style: AppTypography.displayHero(heroAccent, myanmar: isMyanmar),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          hasBalance ? l10n.reviewUnpaidInvoicesHint : l10n.allSettledHint,
                          style: AppTypography.withMyanmarSafety(
                            theme.textTheme.bodyMedium?.copyWith(color: colors.textSecondary) ??
                                AppTypography.body(colors.textSecondary, myanmar: isMyanmar),
                            forceLineHeight: isMyanmar,
                          ),
                        ),
                        const SizedBox(height: AppSpacing.md),
                        AppButton(
                          label: hasBalance ? l10n.reviewInvoicesAction : l10n.viewInvoicesAction,
                          icon: Icons.receipt_long_outlined,
                          variant: AppButtonVariant.primary,
                          onPressed: () {
                            ref
                                .read(portalInvoiceFilterProvider.notifier)
                                .setFilter(
                                  hasBalance ? PortalInvoiceFilter.unpaid : PortalInvoiceFilter.all,
                                );
                            context.go('/portal/invoices');
                          },
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final textScale = MediaQuery.textScalerOf(context).scale(1);
                      final stackMetrics = textScale > 1.35 || constraints.maxWidth < 360;

                      final loyaltyTile = AppMetricTile(
                        label: l10n.loyaltyPointsLabel,
                        value: MoneyFormatter.formatPoints(
                          profile.loyaltyBalance,
                          unitLabel: l10n.pointsUnitLabel,
                        ),
                        icon: Icons.stars_outlined,
                        accentColor: colors.loyalty,
                        softBackgroundColor: colors.loyaltySoft,
                        hint: l10n.viewPointsLedgerHint,
                        onTap: () => context.go('/portal/loyalty'),
                      );

                      if (!hasCreditLimit) {
                        return loyaltyTile;
                      }

                      final creditTile = AppMetricTile(
                        label: l10n.creditLimitLabel,
                        value: MoneyFormatter.formatMoney(
                          profile.creditLimit!,
                          scale: profile.currencyScale,
                          currency: profile.defaultCurrency,
                        ),
                        icon: Icons.credit_score_outlined,
                        accentColor: colors.primary,
                        softBackgroundColor: colors.surfaceSubtle,
                      );

                      if (stackMetrics) {
                        return Column(
                          children: [
                            loyaltyTile,
                            const SizedBox(height: AppSpacing.md),
                            creditTile,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Expanded(child: loyaltyTile),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(child: creditTile),
                        ],
                      );
                    },
                  ),
                  const SizedBox(height: AppSpacing.md),
                  AppCard(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: [
                        AppResponsiveHeader(
                          leading: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              AppBilingualName(
                                primary: profile.name,
                                secondary: profile.nameSecondary,
                                primaryStyle: theme.textTheme.titleLarge,
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                '${profile.code} • ${profile.phone}',
                                style: theme.textTheme.bodyMedium?.copyWith(
                                  color: colors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                          trailing: AppStatusBadge(
                            label: profile.isActive ? l10n.statusActive : l10n.statusInactive,
                            icon: profile.isActive
                                ? Icons.check_circle_outline
                                : Icons.pause_circle_outline,
                            tone: profile.isActive ? AppStatusTone.success : AppStatusTone.neutral,
                          ),
                        ),
                        if (profile.tenantNameSecondary != null &&
                            profile.tenantNameSecondary!.trim().isNotEmpty &&
                            profile.tenantNameSecondary!.trim() != profile.tenantName.trim()) ...[
                          const Divider(height: AppSpacing.lg),
                          AppBilingualName(
                            primary: profile.tenantName,
                            secondary: profile.tenantNameSecondary,
                            primaryStyle: theme.textTheme.bodyMedium?.copyWith(
                              color: colors.textSecondary,
                            ),
                            secondaryStyle: theme.textTheme.bodySmall?.copyWith(
                              color: colors.textMuted,
                            ),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.xl),
          AppSectionHeader(
            title: l10n.recentInvoicesTitle,
            actionLabel: l10n.viewAllLabel,
            onActionPressed: () => context.go('/portal/invoices'),
          ),
          const SizedBox(height: AppSpacing.sm),
          invoicesAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingRecentInvoices),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInvoices,
              onRetry: () => ref.invalidate(portalInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: l10n.noInvoicesTitle,
                  message: l10n.noPortalInvoicesMessage,
                );
              }
              final currency = profileAsync.asData?.value.defaultCurrency ?? 'MMK';
              final scale = profileAsync.asData?.value.currencyScale ?? 0;
              final recent = invoices.take(4).toList(growable: false);

              return Column(
                children: [
                  for (final invoice in recent) ...[
                    AppCard(
                      semanticLabel: '${l10n.portalNavInvoices} ${invoice.displayNumber}',
                      onTap: () => context.push('/portal/invoices/${invoice.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AppResponsiveHeader(
                            rowCrossAxisAlignment: CrossAxisAlignment.center,
                            leading: Text(
                              invoice.displayNumber,
                              style: theme.textTheme.titleMedium,
                            ),
                            trailing: AppStatusBadge.invoiceStatus(invoice.status),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            DateFormatter.formatDate(invoice.issuedAt),
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: l10n.totalLabel,
                            value: MoneyFormatter.formatMoney(
                              invoice.grandTotal,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount))
                            AppKeyValueRow(
                              label: l10n.remainingDueLabel,
                              value: MoneyFormatter.formatMoney(
                                invoice.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.bodyStrong(
                                colors.danger,
                                myanmar: context.isMyanmarLocale,
                              ),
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
