import 'package:decimal/decimal.dart';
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
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalOverviewScreen extends ConsumerWidget {
  const PortalOverviewScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profileAsync = ref.watch(portalProfileProvider);
    final invoicesAsync = ref.watch(portalRecentInvoicesProvider);
    final colors = context.appColors;
    final l10n = context.l10n;
    final mediaPadding = MediaQuery.paddingOf(context);
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.lg
        : AppSpacing.md;

    return RefreshIndicator(
      edgeOffset: mediaPadding.top,
      onRefresh: () async {
        try {
          final results = await Future.wait(<Future<AppFailure?>>[
            ref.read(portalProfileProvider.notifier).refresh(),
            ref.read(portalRecentInvoicesProvider.notifier).refresh(),
          ]);
          final failure = results[0] ?? results[1];
          if (failure != null && context.mounted) {
            showSafeRefreshErrorSnackBar(context, failure);
          }
        } on AppFailure catch (failure) {
          if (context.mounted) {
            showSafeRefreshErrorSnackBar(context, failure);
          }
        } catch (_) {
          if (context.mounted) {
            showSafeRefreshErrorSnackBar(
              context,
              ServerFailure(message: l10n.refreshFailedFallback),
            );
          }
        }
      },
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          horizontalPadding,
          mediaPadding.top + AppSpacing.md,
          horizontalPadding,
          mediaPadding.bottom + AppSpacing.lg,
        ),
        children: <Widget>[
          profileAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingOverview),
            error: (err, _) => AppErrorBanner(
              message: localizeError(err, l10n, fallback: l10n.failedLoadProfile),
              requestId: extractErrorRequestId(err),
              onRetry: () => ref.read(portalProfileProvider.notifier).refresh(),
            ),
            data: (profile) {
              final hasBalance = MoneyFormatter.isGreaterThanZero(profile.outstandingArBalance);
              final isMyanmar = context.isMyanmarLocale;
              final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
              final hasCreditLimit =
                  profile.creditLimit != null && profile.creditLimit!.trim().isNotEmpty;
              final creditLimitDec = hasCreditLimit
                  ? MoneyFormatter.tryParse(profile.creditLimit)
                  : null;
              final outstandingDec = MoneyFormatter.parseOrZero(profile.outstandingArBalance);
              final rawUtilization = (creditLimitDec != null && creditLimitDec > Decimal.zero)
                  ? (outstandingDec / creditLimitDec).toDecimal(scaleOnInfinitePrecision: 4)
                  : null;
              final clampedUtilization = rawUtilization == null
                  ? null
                  : rawUtilization < Decimal.zero
                  ? Decimal.zero
                  : rawUtilization > Decimal.one
                  ? Decimal.one
                  : rawUtilization;
              final utilizationPercent = clampedUtilization == null
                  ? null
                  : '${(clampedUtilization * Decimal.fromInt(100)).round()}%';

              return Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  AppCard(
                    padding: const EdgeInsets.all(AppSpacing.lg),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        AppResponsiveHeader(
                          rowCrossAxisAlignment: CrossAxisAlignment.center,
                          leading: Text(
                            l10n.outstandingBalanceLabel,
                            style: AppTypography.withMyanmarSafety(
                              AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                              forceLineHeight: isMyanmar,
                            ),
                          ),
                          trailing: AppStatusBadge(
                            label: hasBalance ? l10n.balanceDueStatus : l10n.balanceSettledStatus,
                            icon: hasBalance ? Icons.error_rounded : Icons.check_circle_rounded,
                            tone: hasBalance ? AppStatusTone.danger : AppStatusTone.success,
                            size: AppStatusBadgeSize.md,
                          ),
                        ),
                        const SizedBox(height: 6),
                        Text(
                          MoneyFormatter.formatMoney(
                            profile.outstandingArBalance,
                            scale: profile.currencyScale,
                            currency: profile.defaultCurrency,
                          ),
                          style: AppTypography.displayHero(colors.textPrimary, myanmar: isMyanmar),
                        ),
                        const SizedBox(height: 2),
                        Text(
                          hasBalance ? l10n.reviewUnpaidInvoicesHint : l10n.allSettledHint,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                            forceLineHeight: isMyanmar,
                          ),
                        ),
                        if (clampedUtilization != null && utilizationPercent != null) ...<Widget>[
                          const SizedBox(height: AppSpacing.md),
                          AppResponsiveHeader(
                            rowCrossAxisAlignment: CrossAxisAlignment.center,
                            leading: Text(
                              l10n.creditUtilizationLabel,
                              style: AppTypography.caption(
                                colors.textSecondary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            trailing: Text(
                              utilizationPercent,
                              style: AppTypography.label(
                                hasBalance ? colors.danger : colors.success,
                                myanmar: isMyanmar,
                              ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                            ),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          ExcludeSemantics(
                            child: ClipRRect(
                              borderRadius: BorderRadius.circular(AppRadius.pill),
                              child: LinearProgressIndicator(
                                value: clampedUtilization.toDouble(),
                                minHeight: 6,
                                backgroundColor: colors.surfaceSubtle,
                                valueColor: AlwaysStoppedAnimation<Color>(
                                  hasBalance ? colors.danger : colors.success,
                                ),
                              ),
                            ),
                          ),
                        ],
                        const SizedBox(height: AppSpacing.md),
                        AppButton(
                          label: hasBalance ? l10n.reviewInvoicesAction : l10n.viewInvoicesAction,
                          icon: Icons.arrow_forward_rounded,
                          variant: hasBalance
                              ? AppButtonVariant.primary
                              : AppButtonVariant.tertiary,
                          compact: !isLargeText,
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
                  const SizedBox(height: AppSpacing.sm),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final textScale = MediaQuery.textScalerOf(context).scale(1);
                      final stackMetrics = textScale > 1.35 || constraints.maxWidth < 340;

                      final loyaltyTile = AppMetricTile(
                        label: l10n.loyaltyPointsLabel,
                        value: MoneyFormatter.formatPoints(
                          profile.loyaltyBalance,
                          unitLabel: l10n.pointsUnitLabel,
                        ),
                        icon: Icons.stars_outlined,
                        accentColor: colors.iconPurple,
                        softBackgroundColor: colors.iconPurple.withValues(alpha: 0.14),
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
                        accentColor: colors.iconInfo,
                        softBackgroundColor: colors.iconInfo.withValues(alpha: 0.13),
                      );

                      if (stackMetrics) {
                        return Column(
                          children: <Widget>[
                            loyaltyTile,
                            const SizedBox(height: AppSpacing.sm),
                            creditTile,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(child: loyaltyTile),
                          const SizedBox(width: AppSpacing.sm),
                          Expanded(child: creditTile),
                        ],
                      );
                    },
                  ),
                  const SizedBox(height: AppSpacing.sm),
                  AppCard(
                    backgroundColor: colors.surfaceSubtle,
                    padding: const EdgeInsets.symmetric(horizontal: AppSpacing.md, vertical: 10),
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        AppResponsiveHeader(
                          rowCrossAxisAlignment: CrossAxisAlignment.center,
                          leading: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              AppBilingualName(
                                primary: profile.name,
                                secondary: profile.nameSecondary,
                                primaryStyle: AppTypography.sectionTitle(
                                  colors.textPrimary,
                                  myanmar: true,
                                ),
                              ),
                              const SizedBox(height: 2),
                              Text(
                                '${profile.code} • ${profile.phone}',
                                style: AppTypography.caption(
                                  colors.textSecondary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                            ],
                          ),
                          trailing: AppStatusBadge.fromStatus(
                            profile.isActive ? 'ACTIVE' : 'INACTIVE',
                            l10n: l10n,
                          ),
                        ),
                        if (profile.tenantNameSecondary != null &&
                            profile.tenantNameSecondary!.trim().isNotEmpty &&
                            profile.tenantNameSecondary!.trim() !=
                                profile.tenantName.trim()) ...<Widget>[
                          const Divider(height: 14),
                          AppBilingualName(
                            primary: profile.tenantName,
                            secondary: profile.tenantNameSecondary,
                            primaryStyle: AppTypography.body(colors.textSecondary, myanmar: true),
                            secondaryStyle: AppTypography.caption(colors.textMuted, myanmar: true),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.md),
          AppSectionHeader(
            title: l10n.recentInvoicesTitle,
            actionLabel: l10n.viewAllLabel,
            onActionPressed: () => context.go('/portal/invoices'),
          ),
          const SizedBox(height: 6),
          invoicesAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingRecentInvoices),
            error: (err, _) => AppErrorBanner(
              message: localizeError(err, l10n, fallback: l10n.unableLoadInvoices),
              requestId: extractErrorRequestId(err),
              onRetry: () => ref.read(portalRecentInvoicesProvider.notifier).refresh(),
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
              final scale =
                  profileAsync.asData?.value.currencyScale ?? MoneyFormatter.defaultMoneyScale;
              final recent = invoices.take(5).toList(growable: false);
              final isMyanmar = context.isMyanmarLocale;

              return Column(
                children: <Widget>[
                  for (final invoice in recent) ...<Widget>[
                    _PortalRecentInvoiceCard(
                      invoice: invoice,
                      currency: currency,
                      scale: scale,
                      isMyanmar: isMyanmar,
                    ),
                    const SizedBox(height: 6),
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

class _PortalRecentInvoiceCard extends StatelessWidget {
  const _PortalRecentInvoiceCard({
    required this.invoice,
    required this.currency,
    required this.scale,
    required this.isMyanmar,
  });

  final PortalInvoiceSummary invoice;
  final String currency;
  final int scale;
  final bool isMyanmar;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;

    return AppCard(
      padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
      onTap: () => context.push('/portal/invoices/${invoice.id}'),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          AppResponsiveHeader(
            rowCrossAxisAlignment: CrossAxisAlignment.center,
            leading: Text(
              invoice.displayNumber,
              style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
            ),
            trailing: Row(
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Flexible(
                  child: AppMoneyText(
                    amount: invoice.grandTotal,
                    currency: currency,
                    scale: scale,
                    style: AppTypography.financialAmount(colors.textPrimary, myanmar: isMyanmar),
                  ),
                ),
                if (!isLargeText) ...<Widget>[
                  const SizedBox(width: AppSpacing.xs),
                  Icon(Icons.chevron_right_rounded, size: 18, color: colors.textMuted),
                ],
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.xs),
          AppResponsiveHeader(
            rowCrossAxisAlignment: CrossAxisAlignment.end,
            leading: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Text(
                  DateFormatter.formatDate(invoice.issuedAt),
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                ),
                if (hasDue) ...<Widget>[
                  const SizedBox(height: 1),
                  Text(
                    '${l10n.remainingDueLabel}: ${MoneyFormatter.formatMoney(invoice.outstandingAmount, scale: scale, currency: currency)}',
                    style: AppTypography.label(
                      colors.danger,
                      myanmar: isMyanmar,
                    ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                  ),
                ],
              ],
            ),
            trailing: AppStatusBadge.invoiceStatus(invoice.status),
          ),
        ],
      ),
    );
  }
}
