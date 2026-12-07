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
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalInvoicesScreen extends ConsumerWidget {
  const PortalInvoicesScreen({super.key});

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalInvoicesProvider.notifier).refresh();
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
      final failure = await ref.read(portalInvoicesProvider.notifier).loadMore();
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
    final activeFilter = ref.watch(portalInvoiceFilterProvider);
    final invoicesAsync = ref.watch(portalInvoicesProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? MoneyFormatter.defaultMoneyScale;
    final colors = context.appColors;
    final l10n = context.l10n;

    final isMyanmar = context.isMyanmarLocale;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;
    final horizontalPadding = AppBreakpoints.isTabletOrWider(MediaQuery.sizeOf(context).width)
        ? AppSpacing.lg
        : AppSpacing.md;

    final hasBilingualShop =
        tenant != null &&
        tenant.nameSecondary != null &&
        tenant.nameSecondary!.trim().isNotEmpty &&
        tenant.nameSecondary!.trim() != tenant.name.trim();

    final pageState = invoicesAsync.asData?.value;
    final items = pageState?.items ?? const <PortalInvoiceSummary>[];
    final hasLoadedItems = !invoicesAsync.isLoading && !invoicesAsync.hasError && items.isNotEmpty;
    final showLoadMore = hasLoadedItems && (pageState?.hasMore ?? false);
    final itemCount = 1 + (hasLoadedItems ? items.length : 0) + (showLoadMore ? 1 : 0);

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
                Wrap(
                  spacing: AppSpacing.xs,
                  runSpacing: AppSpacing.xs,
                  children: <Widget>[
                    for (final filter in PortalInvoiceFilter.values)
                      FilterChip(
                        label: Text(filter.localizedLabel(l10n)),
                        selected: activeFilter == filter,
                        materialTapTargetSize: MaterialTapTargetSize.padded,
                        onSelected: (_) {
                          ref.read(portalInvoiceFilterProvider.notifier).setFilter(filter);
                        },
                      ),
                  ],
                ),
                const SizedBox(height: 8),
                if (invoicesAsync.isLoading && !invoicesAsync.hasValue)
                  AppLoadingState(message: l10n.loadingYourInvoices)
                else if (invoicesAsync.hasError && !invoicesAsync.hasValue)
                  AppErrorBanner(
                    message: localizeError(
                      invoicesAsync.error!,
                      l10n,
                      fallback: l10n.unableLoadInvoices,
                    ),
                    requestId: extractErrorRequestId(invoicesAsync.error),
                    onRetry: () => ref.read(portalInvoicesProvider.notifier).refresh(),
                  )
                else if (items.isEmpty)
                  AppEmptyState(
                    icon: Icons.receipt_long_outlined,
                    title: l10n.noMatchingInvoicesTitle,
                    message: activeFilter == PortalInvoiceFilter.all
                        ? l10n.noInvoicesYetMessage
                        : l10n.noFilteredInvoicesMessage,
                  ),
              ],
            );
          }

          final listIndex = index - 1;
          if (listIndex == items.length) {
            return Padding(
              padding: const EdgeInsets.only(top: AppSpacing.xs),
              child: AppButton(
                label: l10n.loadMoreLabel,
                icon: Icons.expand_more_rounded,
                variant: AppButtonVariant.secondary,
                fullWidth: true,
                isLoading: pageState?.isLoadingMore ?? false,
                onPressed: () => _handleLoadMore(context, ref, l10n),
              ),
            );
          }

          final invoice = items[listIndex];
          final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
          return Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              accentStripeColor: hasDue ? colors.danger : null,
              semanticLabel: '${l10n.portalNavInvoices} ${invoice.displayNumber}',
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
                    trailing: AppMoneyText(
                      amount: invoice.grandTotal,
                      currency: currency,
                      scale: scale,
                      style: AppTypography.financialAmount(colors.textPrimary, myanmar: isMyanmar),
                    ),
                  ),
                  const SizedBox(height: 4),
                  AppResponsiveHeader(
                    rowCrossAxisAlignment: CrossAxisAlignment.end,
                    leading: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          '${l10n.issuedLabel} ${DateFormatter.formatDate(invoice.issuedAt)} • ${l10n.invoiceSourceTypeLabel(invoice.sourceType)}',
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
                        ),
                        const SizedBox(height: 1),
                        Text(
                          '${l10n.paidLabel}: ${MoneyFormatter.formatMoney(invoice.paidTotal, scale: scale, currency: currency)}',
                          style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                        ),
                      ],
                    ),
                    trailing: Column(
                      crossAxisAlignment: isLargeText
                          ? CrossAxisAlignment.start
                          : CrossAxisAlignment.end,
                      mainAxisSize: MainAxisSize.min,
                      children: <Widget>[
                        AppStatusBadge.invoiceStatus(invoice.status),
                        if (hasDue) ...<Widget>[
                          const SizedBox(height: 3),
                          Text(
                            '${l10n.outstandingDueLabel}: ${MoneyFormatter.formatMoney(invoice.outstandingAmount, scale: scale, currency: currency)}',
                            style: AppTypography.label(
                              colors.danger,
                              myanmar: isMyanmar,
                            ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                          ),
                        ],
                      ],
                    ),
                  ),
                ],
              ),
            ),
          );
        },
      ),
    );
  }
}

class PortalInvoiceDetailScreen extends ConsumerWidget {
  const PortalInvoiceDetailScreen({super.key, required this.invoiceId});

  final String invoiceId;

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalInvoiceDetailProvider(invoiceId).notifier).refresh();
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
    final detailAsync = ref.watch(portalInvoiceDetailProvider(invoiceId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? MoneyFormatter.defaultMoneyScale;
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final isTabletOrWider = AppBreakpoints.isTabletOrWider(viewportWidth);
    final horizontalPadding = isTabletOrWider ? AppSpacing.lg : AppSpacing.md;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.invoiceDetailTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingInvoiceDetails),
          error: (err, _) => RefreshIndicator(
            onRefresh: () => _handleRefresh(context, ref, l10n),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: <Widget>[
                AppErrorBanner(
                  message: localizeError(err, l10n, fallback: l10n.unableLoadInvoiceDetail),
                  requestId: extractErrorRequestId(err),
                  onRetry: () =>
                      ref.read(portalInvoiceDetailProvider(invoiceId).notifier).refresh(),
                ),
              ],
            ),
          ),
          data: (detail) => SelectionArea(
            child: RefreshIndicator(
              onRefresh: () => _handleRefresh(context, ref, l10n),
              child: Center(
                child: ConstrainedBox(
                  constraints: BoxConstraints(maxWidth: isTabletOrWider ? 840 : double.infinity),
                  child: ListView(
                    physics: const AlwaysScrollableScrollPhysics(),
                    padding: EdgeInsets.symmetric(
                      horizontal: horizontalPadding,
                      vertical: AppSpacing.md,
                    ),
                    children: [
                      AppCard(
                        accentStripeColor:
                            MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                            ? colors.danger
                            : colors.success,
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            AppResponsiveHeader(
                              rowCrossAxisAlignment: CrossAxisAlignment.center,
                              leading: Text(
                                detail.displayNumber,
                                style: AppTypography.pageTitle(
                                  colors.textPrimary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                              trailing: AppStatusBadge.invoiceStatus(
                                detail.status,
                                size: AppStatusBadgeSize.md,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            AppMoneyText(
                              amount: detail.grandTotal,
                              currency: currency,
                              scale: scale,
                              style: AppTypography.displayHero(
                                colors.textPrimary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            if (tenant != null) ...[
                              const SizedBox(height: AppSpacing.xs),
                              AppBilingualName(
                                primary: tenant.name,
                                secondary: tenant.nameSecondary,
                                primaryStyle: AppTypography.body(
                                  colors.textSecondary,
                                  myanmar: true,
                                ),
                              ),
                            ],
                            const SizedBox(height: AppSpacing.xs),
                            Text(
                              '${l10n.issuedLabel} ${DateFormatter.formatDateTime(detail.issuedAt)}',
                              style: AppTypography.caption(
                                colors.textSecondary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.md),
                            AppKeyValueRow(
                              label: l10n.subtotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.subtotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            if (MoneyFormatter.isGreaterThanZero(detail.discountTotal))
                              AppKeyValueRow(
                                label: l10n.discountLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.discountTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            if (MoneyFormatter.isGreaterThanZero(detail.taxTotal))
                              AppKeyValueRow(
                                label: l10n.taxLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.taxTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            AppKeyValueRow(
                              label: l10n.grandTotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.grandTotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            AppKeyValueRow(
                              label: l10n.paidTotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.paidTotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            AppKeyValueRow(
                              label: l10n.outstandingDueLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.bodyStrong(
                                MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                                    ? colors.danger
                                    : colors.success,
                                myanmar: isMyanmar,
                              ),
                            ),
                            if (detail.notes != null && detail.notes!.trim().isNotEmpty) ...[
                              const SizedBox(height: AppSpacing.sm),
                              Text(
                                '${l10n.notesPrefix}: ${detail.notes}',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(colors.textSecondary, myanmar: true),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      AppSectionHeader(title: l10n.lineItemsTitle),
                      const SizedBox(height: 6),
                      if (detail.items.isEmpty)
                        AppEmptyState(
                          icon: Icons.list_alt_outlined,
                          title: l10n.noItemizedLinesTitle,
                          message: l10n.noMigratedLinesMessage,
                        )
                      else
                        AppCard(
                          child: Column(
                            children: [
                              for (var i = 0; i < detail.items.length; i++) ...[
                                if (i > 0) const Divider(height: 14),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(
                                      detail.items[i].descriptionSnapshot,
                                      style: AppTypography.withMyanmarSafety(
                                        AppTypography.subsectionTitle(
                                          colors.textPrimary,
                                          myanmar: true,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    AppKeyValueRow(
                                      label:
                                          '${MoneyFormatter.formatDecimalCompact(detail.items[i].quantity, maxDecimals: 4)} × ${MoneyFormatter.formatMoney(detail.items[i].unitPrice, scale: scale, currency: currency)}',
                                      value: MoneyFormatter.formatMoney(
                                        detail.items[i].lineTotal,
                                        scale: scale,
                                        currency: currency,
                                      ),
                                    ),
                                  ],
                                ),
                              ],
                            ],
                          ),
                        ),
                      if (detail.allocations.isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.md),
                        AppSectionHeader(title: l10n.paymentHistoryTitle),
                        const SizedBox(height: 6),
                        AppCard(
                          child: Column(
                            children: [
                              for (var i = 0; i < detail.allocations.length; i++) ...[
                                if (i > 0) const Divider(height: 14),
                                AppKeyValueRow(
                                  label:
                                      '${detail.allocations[i].paymentNumber} (${l10n.paymentOptionLabel(detail.allocations[i].paymentMethod)}) • ${DateFormatter.formatDate(detail.allocations[i].paidAt)}',
                                  value: MoneyFormatter.formatMoney(
                                    detail.allocations[i].allocatedAmount,
                                    scale: scale,
                                    currency: currency,
                                  ),
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
              ),
            ),
          ),
        ),
      ),
    );
  }
}
