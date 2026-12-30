import 'package:decimal/decimal.dart';
import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/preferences/preferences_controller.dart';
import '../../../core/widgets/app_widgets.dart';
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalOverviewScreen extends ConsumerWidget {
  const PortalOverviewScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final profileAsync = ref.watch(portalProfileProvider);
    final invoicesAsync = ref.watch(portalRecentInvoicesProvider);
    final hideBalances = ref.watch(preferencesControllerProvider.select((s) => s.hideBalances));
    final hapticsEnabled = ref.watch(preferencesControllerProvider.select((s) => s.hapticsEnabled));
    final colors = context.appColors;
    final l10n = context.l10n;
    final responsive = context.velaResponsive;
    final horizontalPadding = responsive.pagePadding;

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
            loading: () => Semantics(
              container: true,
              liveRegion: true,
              label: l10n.loadingOverview,
              child: const VelaCardSkeleton(lines: 3),
            ),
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
                    hideBalances: hideBalances,
                    isMyanmar: isMyanmar,
                    clampedUtilization: clampedUtilization,
                    utilizationPercent: utilizationPercent,
                    onToggleBalanceVisibility: () {
                      if (hapticsEnabled) {
                        HapticFeedback.selectionClick();
                      }
                      ref.read(preferencesControllerProvider.notifier).toggleHideBalances();
                    },
                    onMemberPassPressed: () => showMemberPassSheet(context, profile: profile),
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

                      final rawAvailableCredit = (creditLimitDec != null)
                          ? creditLimitDec - outstandingDec
                          : null;
                      final availableCredit = rawAvailableCredit == null
                          ? null
                          : (rawAvailableCredit < Decimal.zero ? Decimal.zero : rawAvailableCredit);

                      final maskedAmount = '•••••• ${profile.defaultCurrency}';
                      final creditTile = AppMetricTile(
                        label: l10n.creditLimitLabel,
                        value: hideBalances
                            ? maskedAmount
                            : MoneyFormatter.formatMoney(
                                profile.creditLimit!,
                                scale: profile.currencyScale,
                                currency: profile.defaultCurrency,
                              ),
                        icon: Icons.credit_score_outlined,
                        accentColor: colors.accent,
                        softBackgroundColor: colors.accentSoft,
                        hint: hideBalances
                            ? l10n.balanceHiddenSemanticLabel
                            : (availableCredit == null
                                  ? null
                                  : '${l10n.availableCreditLabel}: ${MoneyFormatter.formatMoney(availableCredit.toString(), scale: profile.currencyScale, currency: profile.defaultCurrency)}'),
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
                      return IntrinsicHeight(
                        child: Row(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            Expanded(child: loyaltyTile),
                            const SizedBox(width: AppSpacing.md),
                            Expanded(child: creditTile),
                          ],
                        ),
                      );
                    },
                  ),
                ],
              );
            },
          ),
          SizedBox(height: responsive.sectionGap),
          AppSectionHeader(
            title: l10n.recentInvoicesTitle,
            actionLabel: l10n.viewAllLabel,
            onActionPressed: () => context.go('/portal/invoices'),
          ),
          const SizedBox(height: AppSpacing.xs + 2),
          invoicesAsync.when(
            loading: () => Semantics(
              container: true,
              liveRegion: true,
              label: l10n.loadingRecentInvoices,
              child: const VelaListSkeleton(itemCount: 3),
            ),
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
    required this.hideBalances,
    required this.isMyanmar,
    required this.clampedUtilization,
    required this.utilizationPercent,
    required this.onToggleBalanceVisibility,
    required this.onMemberPassPressed,
    required this.onActionPressed,
  });

  final PortalProfile profile;
  final bool hasBalance;
  final bool hideBalances;
  final bool isMyanmar;
  final Decimal? clampedUtilization;
  final String? utilizationPercent;
  final VoidCallback onToggleBalanceVisibility;
  final VoidCallback onMemberPassPressed;
  final VoidCallback onActionPressed;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final responsive = context.velaResponsive;
    final isLargeText = responsive.isLargeTextScale;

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
        boxShadow: highContrast
            ? null
            : <BoxShadow>[
                BoxShadow(
                  color: startColor.withValues(alpha: 0.24),
                  blurRadius: 24,
                  offset: const Offset(0, 10),
                ),
              ],
      ),
      child: ClipRRect(
        borderRadius: BorderRadius.circular(AppRadius.dialog),
        child: Stack(
          children: <Widget>[
            if (!highContrast)
              Positioned(
                top: -54,
                right: -36,
                child: IgnorePointer(
                  child: ExcludeSemantics(
                    child: Container(
                      width: 176,
                      height: 176,
                      decoration: BoxDecoration(
                        shape: BoxShape.circle,
                        color: Colors.white.withValues(alpha: 0.07),
                      ),
                    ),
                  ),
                ),
              ),
            Padding(
              padding: EdgeInsets.all(
                responsive.isCompactPhone ? AppSpacing.md : AppSpacing.lg + 2,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  AppResponsiveHeader(
                    minHorizontalWidth: 220,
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
                            profile.code,
                            maxLines: isLargeText ? 2 : 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.label(
                              colors.heroMuted,
                              myanmar: isMyanmar,
                            ).copyWith(fontFeatures: AppTypography.tabularFeatures),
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
                  const SizedBox(height: 6),
                  if (secondaryName != null) ...<Widget>[
                    Text(
                      secondaryName,
                      maxLines: isLargeText ? 3 : 1,
                      overflow: isLargeText ? TextOverflow.visible : TextOverflow.ellipsis,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.caption(colors.heroMuted, myanmar: true),
                      ),
                    ),
                    const SizedBox(height: 2),
                  ],
                  Text(
                    profile.phone,
                    maxLines: isLargeText ? 2 : 1,
                    overflow: isLargeText ? TextOverflow.visible : TextOverflow.ellipsis,
                    style: AppTypography.caption(
                      colors.heroMuted,
                      myanmar: isMyanmar,
                    ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                  ),
                  const SizedBox(height: AppSpacing.xs),
                  Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: <Widget>[
                      Flexible(
                        child: Text(
                          l10n.outstandingBalanceLabel,
                          style: AppTypography.withMyanmarSafety(
                            AppTypography.label(colors.heroMuted, myanmar: isMyanmar),
                            forceLineHeight: isMyanmar,
                          ),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.xs),
                      IconButton(
                        key: const ValueKey<String>('vela-toggle-balance-visibility'),
                        tooltip: hideBalances ? l10n.showBalancesTooltip : l10n.hideBalancesTooltip,
                        constraints: const BoxConstraints(
                          minWidth: AppTouchTarget.minSize,
                          minHeight: AppTouchTarget.minSize,
                        ),
                        padding: EdgeInsets.zero,
                        onPressed: onToggleBalanceVisibility,
                        icon: Icon(
                          hideBalances ? Icons.visibility_off_outlined : Icons.visibility_outlined,
                          size: context.velaIcon(20, min: 18, max: 22),
                          color: colors.heroMuted,
                        ),
                      ),
                    ],
                  ),
                  FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerStart,
                    child: Semantics(
                      container: hideBalances,
                      label: hideBalances ? l10n.balanceHiddenSemanticLabel : null,
                      excludeSemantics: hideBalances,
                      child: Text(
                        hideBalances
                            ? '•••••• ${profile.defaultCurrency}'
                            : MoneyFormatter.formatMoney(
                                profile.outstandingArBalance,
                                scale: profile.currencyScale,
                                currency: profile.defaultCurrency,
                              ),
                        style: AppTypography.displayHero(
                          colors.onPrimary,
                          myanmar: isMyanmar,
                        ).copyWith(fontSize: context.velaFont(28, min: 24, max: 34)),
                      ),
                    ),
                  ),
                  const SizedBox(height: 2),
                  Text(
                    hasBalance ? l10n.reviewUnpaidInvoicesHint : l10n.allSettledHint,
                    style: AppTypography.withMyanmarSafety(
                      AppTypography.caption(colors.heroMuted, myanmar: isMyanmar),
                      forceLineHeight: isMyanmar,
                    ),
                  ),
                  if (!hideBalances &&
                      clampedUtilization != null &&
                      utilizationPercent != null) ...<Widget>[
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
                    const SizedBox(height: AppSpacing.xs + 1),
                    ExcludeSemantics(
                      child: ClipRRect(
                        borderRadius: BorderRadius.circular(AppRadius.pill),
                        child: LinearProgressIndicator(
                          value: clampedUtilization!.toDouble(),
                          minHeight: 6,
                          backgroundColor: badgeBg,
                          valueColor: AlwaysStoppedAnimation<Color>(colors.onPrimary),
                        ),
                      ),
                    ),
                  ],
                  const SizedBox(height: AppSpacing.md + 2),
                  LayoutBuilder(
                    builder: (context, constraints) {
                      final stackActions =
                          isLargeText || constraints.maxWidth < 300 || responsive.isCompactPhone;
                      if (stackActions) {
                        return Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            AppButton(
                              label: hasBalance
                                  ? l10n.reviewInvoicesAction
                                  : l10n.viewInvoicesAction,
                              icon: Icons.arrow_forward_rounded,
                              variant: AppButtonVariant.onHero,
                              fullWidth: true,
                              onPressed: onActionPressed,
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            AppButton(
                              label: l10n.showMemberPassAction,
                              icon: Icons.qr_code_2_rounded,
                              variant: AppButtonVariant.onHero,
                              fullWidth: true,
                              onPressed: onMemberPassPressed,
                            ),
                          ],
                        );
                      }
                      return Row(
                        children: <Widget>[
                          Expanded(
                            child: AppButton(
                              label: hasBalance
                                  ? l10n.reviewInvoicesAction
                                  : l10n.viewInvoicesAction,
                              icon: Icons.arrow_forward_rounded,
                              variant: AppButtonVariant.onHero,
                              compact: true,
                              fullWidth: true,
                              onPressed: onActionPressed,
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          Semantics(
                            button: true,
                            label: l10n.showMemberPassAction,
                            child: Tooltip(
                              message: l10n.showMemberPassAction,
                              child: Material(
                                color: badgeBg,
                                shape: StadiumBorder(
                                  side: BorderSide(
                                    color: colors.onPrimary.withValues(alpha: 0.24),
                                    width: 1,
                                  ),
                                ),
                                clipBehavior: Clip.antiAlias,
                                child: InkWell(
                                  onTap: onMemberPassPressed,
                                  child: ConstrainedBox(
                                    constraints: const BoxConstraints(
                                      minHeight: AppTouchTarget.minSize,
                                      minWidth: 84,
                                    ),
                                    child: Padding(
                                      padding: const EdgeInsets.symmetric(
                                        horizontal: AppSpacing.md,
                                        vertical: AppSpacing.sm,
                                      ),
                                      child: Row(
                                        mainAxisSize: MainAxisSize.min,
                                        mainAxisAlignment: MainAxisAlignment.center,
                                        children: <Widget>[
                                          Icon(
                                            Icons.qr_code_2_rounded,
                                            color: colors.onPrimary,
                                            size: 18,
                                          ),
                                          const SizedBox(width: 6),
                                          Text(
                                            l10n.memberPassShortLabel,
                                            style: AppTypography.withMyanmarSafety(
                                              AppTypography.buttonLabel(
                                                colors.onPrimary,
                                                myanmar: isMyanmar,
                                              ),
                                              forceLineHeight: isMyanmar,
                                            ),
                                          ),
                                        ],
                                      ),
                                    ),
                                  ),
                                ),
                              ),
                            ),
                          ),
                        ],
                      );
                    },
                  ),
                ],
              ),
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
    final responsive = context.velaResponsive;
    final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
    final isLargeText = responsive.isLargeTextScale;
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
        if (isLargeText)
          Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                invoice.displayNumber,
                style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
              ),
              const SizedBox(height: 2),
              AppMoneyText(
                amount: invoice.grandTotal,
                currency: currency,
                scale: scale,
                style: AppTypography.financialAmount(colors.textPrimary, myanmar: isMyanmar),
              ),
            ],
          )
        else
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              Expanded(
                flex: 11,
                child: Text(
                  invoice.displayNumber,
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                ),
              ),
              const SizedBox(width: AppSpacing.xs + 2),
              Expanded(
                flex: 10,
                child: Align(
                  alignment: AlignmentDirectional.centerEnd,
                  child: FittedBox(
                    fit: BoxFit.scaleDown,
                    alignment: AlignmentDirectional.centerEnd,
                    child: Row(
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        AppMoneyText(
                          amount: invoice.grandTotal,
                          currency: currency,
                          scale: scale,
                          style: AppTypography.financialAmount(
                            colors.textPrimary,
                            myanmar: isMyanmar,
                          ),
                        ),
                        const SizedBox(width: 2),
                        Icon(Icons.chevron_right_rounded, size: 18, color: colors.textMuted),
                      ],
                    ),
                  ),
                ),
              ),
            ],
          ),
        const SizedBox(height: AppSpacing.xs + 1),
        AppResponsiveHeader(
          minHorizontalWidth: 200,
          rowCrossAxisAlignment: CrossAxisAlignment.center,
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
      dividerIndent: isLargeText ? AppSpacing.md : (responsive.isCompactPhone ? 52 : 60),
      padding: EdgeInsets.symmetric(
        horizontal: responsive.isCompactPhone ? 12 : 14,
        vertical: responsive.isCompactPhone ? 10 : 12,
      ),
      onTap: () => context.push('/portal/invoices/${invoice.id}'),
      child: isLargeText
          ? detailsColumn
          : Row(
              crossAxisAlignment: CrossAxisAlignment.center,
              children: <Widget>[
                ExcludeSemantics(
                  child: Container(
                    width: responsive.isCompactPhone ? 30 : 34,
                    height: responsive.isCompactPhone ? 30 : 34,
                    decoration: BoxDecoration(color: iconBg, shape: BoxShape.circle),
                    alignment: Alignment.center,
                    child: Icon(
                      Icons.receipt_long_rounded,
                      size: context.velaIcon(17, min: 15, max: 20),
                      color: iconFg,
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
