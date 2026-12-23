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
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.xl
        : AppSpacing.lg;

    return RefreshIndicator(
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
          AppSpacing.xs,
          horizontalPadding,
          AppSpacing.xl,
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
                  _IndigoBalanceHeroCard(
                    profile: profile,
                    hasBalance: hasBalance,
                    isMyanmar: isMyanmar,
                    clampedUtilization: clampedUtilization,
                    utilizationPercent: utilizationPercent,
                    onActionPressed: () {
                      ref
                          .read(portalInvoiceFilterProvider.notifier)
                          .setFilter(
                            hasBalance ? PortalInvoiceFilter.unpaid : PortalInvoiceFilter.all,
                          );
                      context.go('/portal/invoices');
                    },
                  ),
                  const SizedBox(height: AppSpacing.md),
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
                        icon: Icons.stars_rounded,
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
                        accentColor: colors.accent,
                        softBackgroundColor: colors.accentSoft,
                      );

                      if (stackMetrics) {
                        return Column(
                          children: <Widget>[
                            loyaltyTile,
                            const SizedBox(height: AppSpacing.md),
                            creditTile,
                          ],
                        );
                      }
                      return Row(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: <Widget>[
                          Expanded(child: loyaltyTile),
                          const SizedBox(width: AppSpacing.md),
                          Expanded(child: creditTile),
                        ],
                      );
                    },
                  ),
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.lg),
          AppSectionHeader(
            title: l10n.recentInvoicesTitle,
            actionLabel: l10n.viewAllLabel,
            onActionPressed: () => context.go('/portal/invoices'),
          ),
          const SizedBox(height: AppSpacing.xs + 2),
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
                  for (var i = 0; i < recent.length; i++)
                    _PortalRecentInvoiceRow(
                      invoice: recent[i],
                      currency: currency,
                      scale: scale,
                      isMyanmar: isMyanmar,
                      groupPosition: AppCardGroupPosition.forIndex(i, recent.length),
                    ),
                ],
              );
            },
          ),
        ],
      ),
    );
  }
}

/// Signature Indigo Ledger hero card (`DESIGN.md`): concentrates Duwun Star
/// Royal Indigo (`#2D43D6` -> `#1E2FA3`, or calm settled indigo-teal when
/// settled) in one authoritative focal point with customer identity, tabular
/// balance, credit utilization bar, and high-contrast white CTA.
class _IndigoBalanceHeroCard extends StatelessWidget {
  const _IndigoBalanceHeroCard({
    required this.profile,
    required this.hasBalance,
    required this.isMyanmar,
    required this.clampedUtilization,
    required this.utilizationPercent,
    required this.onActionPressed,
  });

  final PortalProfile profile;
  final bool hasBalance;
  final bool isMyanmar;
  final Decimal? clampedUtilization;
  final String? utilizationPercent;
  final VoidCallback onActionPressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;

    final Color startColor = hasBalance ? colors.primary : colors.heroSettledStart;
    final Color endColor = hasBalance ? colors.primaryDeep : colors.heroSettledEnd;
    final Color badgeBg = hasBalance ? colors.heroBadgeBg : colors.heroSettledBadgeBg;
    final String? secondaryName = dedupDistinctText(profile.nameSecondary, <String?>[profile.name]);

    return DecoratedBox(
      decoration: BoxDecoration(
        color: highContrast ? startColor : null,
        gradient: highContrast
            ? null
            : LinearGradient(
                begin: Alignment.topLeft,
                end: Alignment.bottomRight,
                colors: <Color>[startColor, endColor],
              ),
        borderRadius: BorderRadius.circular(AppRadius.dialog),
        border: highContrast ? Border.all(color: colors.controlBorder, width: 1.5) : null,
      ),
      child: Padding(
        padding: const EdgeInsets.all(AppSpacing.lg),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.start,
          children: <Widget>[
            AppResponsiveHeader(
              rowCrossAxisAlignment: CrossAxisAlignment.center,
              leading: Row(
                mainAxisSize: MainAxisSize.min,
                children: <Widget>[
                  ExcludeSemantics(
                    child: Container(
                      width: 8,
                      height: 8,
                      decoration: BoxDecoration(
                        color: profile.isActive ? const Color(0xFF6EE798) : colors.heroMuted,
                        shape: BoxShape.circle,
                      ),
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  Flexible(
                    child: Text(
                      '${profile.code} • ${profile.phone}',
                      style: AppTypography.caption(colors.heroMuted, myanmar: isMyanmar),
                    ),
                  ),
                ],
              ),
              trailing: Container(
                padding: EdgeInsets.symmetric(horizontal: 10, vertical: isMyanmar ? 4 : 3.5),
                decoration: BoxDecoration(
                  color: badgeBg,
                  borderRadius: BorderRadius.circular(AppRadius.badge),
                ),
                child: Row(
                  mainAxisSize: MainAxisSize.min,
                  children: <Widget>[
                    Icon(
                      hasBalance ? Icons.error_rounded : Icons.check_circle_rounded,
                      size: 14,
                      color: colors.onPrimary,
                    ),
                    const SizedBox(width: 5),
                    Flexible(
                      child: Text(
                        hasBalance ? l10n.balanceDueStatus : l10n.balanceSettledStatus,
                        style: AppTypography.withMyanmarSafety(
                          AppTypography.label(colors.onPrimary, myanmar: isMyanmar),
                          forceLineHeight: isMyanmar,
                        ),
                      ),
                    ),
                  ],
                ),
              ),
            ),
            if (secondaryName != null) ...<Widget>[
              const SizedBox(height: 2),
              Text(
                secondaryName,
                style: AppTypography.withMyanmarSafety(
                  AppTypography.caption(colors.heroMuted, myanmar: true),
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            Text(
              l10n.outstandingBalanceLabel,
              style: AppTypography.withMyanmarSafety(
                AppTypography.label(colors.heroMuted, myanmar: isMyanmar),
                forceLineHeight: isMyanmar,
              ),
            ),
            const SizedBox(height: 2),
            Text(
              MoneyFormatter.formatMoney(
                profile.outstandingArBalance,
                scale: profile.currencyScale,
                currency: profile.defaultCurrency,
              ),
              style: AppTypography.displayHero(colors.onPrimary, myanmar: isMyanmar),
            ),
            const SizedBox(height: 2),
            Text(
              hasBalance ? l10n.reviewUnpaidInvoicesHint : l10n.allSettledHint,
              style: AppTypography.withMyanmarSafety(
                AppTypography.caption(colors.heroMuted, myanmar: isMyanmar),
                forceLineHeight: isMyanmar,
              ),
            ),
            if (clampedUtilization != null && utilizationPercent != null) ...<Widget>[
              const SizedBox(height: AppSpacing.md),
              Divider(height: 1, thickness: 1, color: badgeBg),
              const SizedBox(height: AppSpacing.sm + 2),
              AppResponsiveHeader(
                rowCrossAxisAlignment: CrossAxisAlignment.center,
                leading: Text(
                  l10n.creditUtilizationLabel,
                  style: AppTypography.caption(colors.heroMuted, myanmar: isMyanmar),
                ),
                trailing: Text(
                  utilizationPercent!,
                  style: AppTypography.label(
                    colors.onPrimary,
                    myanmar: isMyanmar,
                  ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                ),
              ),
              const SizedBox(height: AppSpacing.xs),
              ExcludeSemantics(
                child: ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  child: LinearProgressIndicator(
                    value: clampedUtilization!.toDouble(),
                    minHeight: 5,
                    backgroundColor: badgeBg,
                    valueColor: AlwaysStoppedAnimation<Color>(colors.onPrimary),
                  ),
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            AppButton(
              label: hasBalance ? l10n.reviewInvoicesAction : l10n.viewInvoicesAction,
              icon: Icons.arrow_forward_rounded,
              variant: AppButtonVariant.onHero,
              fullWidth: true,
              compact: !isLargeText,
              onPressed: onActionPressed,
            ),
          ],
        ),
      ),
    );
  }
}

class _PortalRecentInvoiceRow extends StatelessWidget {
  const _PortalRecentInvoiceRow({
    required this.invoice,
    required this.currency,
    required this.scale,
    required this.isMyanmar,
    required this.groupPosition,
  });

  final PortalInvoiceSummary invoice;
  final String currency;
  final int scale;
  final bool isMyanmar;
  final AppCardGroupPosition groupPosition;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final l10n = context.l10n;
    final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final upper = invoice.status.trim().toUpperCase();
    final Color iconBg = hasDue
        ? colors.dangerSoft
        : switch (upper) {
            'FINALIZED' => colors.successSoft,
            'MIGRATED' => colors.accentSoft,
            'VOIDED' => colors.dangerSoft,
            _ => colors.surfaceSubtle,
          };
    final Color iconFg = hasDue
        ? colors.danger
        : switch (upper) {
            'FINALIZED' => colors.success,
            'MIGRATED' => colors.accent,
            'VOIDED' => colors.danger,
            _ => colors.textSecondary,
          };

    final detailsColumn = Column(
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
                style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
              ),
              if (hasDue) ...<Widget>[
                const SizedBox(height: 2),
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
    );

    return AppCard(
      groupPosition: groupPosition,
      dividerIndent: isLargeText ? AppSpacing.md : 58,
      padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 10),
      onTap: () => context.push('/portal/invoices/${invoice.id}'),
      child: isLargeText
          ? detailsColumn
          : Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                ExcludeSemantics(
                  child: Container(
                    width: 34,
                    height: 34,
                    decoration: BoxDecoration(color: iconBg, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Icon(Icons.receipt_long_rounded, size: 17, color: iconFg),
                  ),
                ),
                const SizedBox(width: 10),
                Expanded(child: detailsColumn),
              ],
            ),
    );
  }
}
