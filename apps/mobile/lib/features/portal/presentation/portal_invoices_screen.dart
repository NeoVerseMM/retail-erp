import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
import '../../../core/format/myanmar_search.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalInvoicesScreen extends ConsumerStatefulWidget {
  const PortalInvoicesScreen({super.key});

  @override
  ConsumerState<PortalInvoicesScreen> createState() => _PortalInvoicesScreenState();
}

class _PortalInvoicesScreenState extends ConsumerState<PortalInvoicesScreen> {
  final TextEditingController _searchController = TextEditingController();
  String _query = '';

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  void _clearSearch() {
    _searchController.clear();
    setState(() {
      _query = '';
    });
  }

  bool _matchesInvoice(
    PortalInvoiceSummary invoice, {
    required AppL10n l10n,
    required String currency,
    required int scale,
  }) {
    if (_query.trim().isEmpty) {
      return true;
    }
    return buildMyanmarSearchMatch(_query, <String?>[
      invoice.displayNumber,
      invoice.invoiceNumber,
      invoice.originalInvoiceNumber,
      invoice.sourceType,
      l10n.invoiceSourceTypeLabel(invoice.sourceType),
      invoice.status,
      l10n.invoiceStatusLabel(invoice.status),
      invoice.grandTotal,
      MoneyFormatter.formatMoney(invoice.grandTotal, scale: scale, currency: currency),
    ]);
  }

  Future<void> _handleRefresh(BuildContext context, AppL10n l10n) async {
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

  Future<void> _handleLoadMore(BuildContext context, AppL10n l10n) async {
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
  Widget build(BuildContext context) {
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
        ? AppSpacing.xl
        : AppSpacing.lg;

    final pageState = invoicesAsync.value;
    final items = pageState?.items ?? const <PortalInvoiceSummary>[];
    final isReloading = invoicesAsync.isLoading && invoicesAsync.hasValue;
    final hasLoadedItems = !invoicesAsync.hasError && items.isNotEmpty;
    final filteredItems = hasLoadedItems
        ? items
              .where(
                (invoice) => _matchesInvoice(invoice, l10n: l10n, currency: currency, scale: scale),
              )
              .toList(growable: false)
        : const <PortalInvoiceSummary>[];
    final showLoadMore =
        !invoicesAsync.isLoading && hasLoadedItems && (pageState?.hasMore ?? false);
    final itemCount = 1 + filteredItems.length + (showLoadMore ? 1 : 0);

    final filterChips = <Widget>[
      for (final filter in PortalInvoiceFilter.values)
        FilterChip(
          label: ConstrainedBox(
            constraints: const BoxConstraints(minWidth: 32),
            child: Text(filter.localizedLabel(l10n), textAlign: TextAlign.center),
          ),
          selected: activeFilter == filter,
          showCheckmark: false,
          padding: const EdgeInsets.symmetric(horizontal: 8, vertical: 2),
          labelPadding: const EdgeInsets.symmetric(horizontal: 2),
          materialTapTargetSize: MaterialTapTargetSize.padded,
          onSelected: (_) {
            ref.read(portalInvoiceFilterProvider.notifier).setFilter(filter);
          },
        ),
    ];

    return RefreshIndicator(
      onRefresh: () => _handleRefresh(context, l10n),
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          horizontalPadding,
          AppSpacing.sm,
          horizontalPadding,
          AppSpacing.xxl,
        ),
        itemCount: itemCount,
        itemBuilder: (context, index) {
          if (index == 0) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                AppSearchField(
                  label: l10n.searchInvoicesLabel,
                  hintText: l10n.searchInvoicesHint,
                  controller: _searchController,
                  showClearButton: _query.isNotEmpty,
                  onChanged: (value) {
                    setState(() {
                      _query = value;
                    });
                  },
                  onClear: _clearSearch,
                ),
                const SizedBox(height: AppSpacing.sm),
                if (isLargeText)
                  Wrap(spacing: AppSpacing.xs, runSpacing: AppSpacing.xs, children: filterChips)
                else
                  SingleChildScrollView(
                    scrollDirection: Axis.horizontal,
                    child: Row(
                      children: <Widget>[
                        for (var i = 0; i < filterChips.length; i++) ...<Widget>[
                          if (i > 0) const SizedBox(width: AppSpacing.sm),
                          filterChips[i],
                        ],
                      ],
                    ),
                  ),
                if (isReloading) ...<Widget>[
                  const SizedBox(height: AppSpacing.xs),
                  Semantics(
                    liveRegion: true,
                    child: ClipRRect(
                      borderRadius: BorderRadius.circular(AppRadius.pill),
                      child: LinearProgressIndicator(
                        minHeight: 3,
                        value: AppMotion.shouldReduceMotion(context) ? 0.72 : null,
                        semanticsLabel: l10n.loadingYourInvoices,
                        color: colors.accent,
                        backgroundColor: colors.accentSoft,
                      ),
                    ),
                  ),
                ],
                const SizedBox(height: AppSpacing.md),
                if (invoicesAsync.isLoading && !invoicesAsync.hasValue)
                  AppLoadingState(message: l10n.loadingYourInvoices)
                else if (invoicesAsync.hasError && !invoicesAsync.isLoading)
                  AppErrorBanner(
                    message: localizeError(
                      invoicesAsync.error!,
                      l10n,
                      fallback: l10n.unableLoadInvoices,
                    ),
                    requestId: extractErrorRequestId(invoicesAsync.error),
                    onRetry: () => ref.read(portalInvoicesProvider.notifier).refresh(),
                  )
                else if (!invoicesAsync.isLoading && items.isEmpty)
                  AppEmptyState(
                    icon: Icons.receipt_long_outlined,
                    title: l10n.noMatchingInvoicesTitle,
                    message: activeFilter == PortalInvoiceFilter.all
                        ? l10n.noInvoicesYetMessage
                        : l10n.noFilteredInvoicesMessage,
                  )
                else if (!invoicesAsync.isLoading &&
                    _query.trim().isNotEmpty &&
                    filteredItems.isEmpty)
                  AppEmptyState(
                    icon: Icons.search_off_rounded,
                    title: l10n.noMatchingInvoicesTitle,
                    message: l10n.noFilteredInvoicesMessage,
                    actionLabel: l10n.clearFiltersAction,
                    onAction: _clearSearch,
                  ),
              ],
            );
          }

          final listIndex = index - 1;
          if (listIndex == filteredItems.length) {
            return Padding(
              padding: const EdgeInsets.only(top: AppSpacing.md),
              child: AppButton(
                label: l10n.loadMoreLabel,
                icon: Icons.expand_more_rounded,
                variant: AppButtonVariant.secondary,
                fullWidth: true,
                isLoading: pageState?.isLoadingMore ?? false,
                onPressed: () => _handleLoadMore(context, l10n),
              ),
            );
          }

          final invoice = filteredItems[listIndex];
          final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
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
                minHorizontalWidth: 200,
                rowCrossAxisAlignment: CrossAxisAlignment.center,
                leading: Text(
                  invoice.displayNumber,
                  maxLines: isLargeText ? null : 1,
                  overflow: isLargeText ? null : TextOverflow.ellipsis,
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
                        style: AppTypography.financialAmount(
                          colors.textPrimary,
                          myanmar: isMyanmar,
                        ),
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
                minHorizontalWidth: 200,
                rowCrossAxisAlignment: CrossAxisAlignment.end,
                leading: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      '${l10n.issuedLabel} ${DateFormatter.formatDate(invoice.issuedAt)} • ${l10n.invoiceSourceTypeLabel(invoice.sourceType)}',
                      maxLines: isLargeText ? null : 1,
                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                      style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${l10n.paidLabel}: ${MoneyFormatter.formatMoney(invoice.paidTotal, scale: scale, currency: currency)}',
                      maxLines: isLargeText ? null : 1,
                      overflow: isLargeText ? null : TextOverflow.ellipsis,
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
          );

          return AppCard(
            groupPosition: AppCardGroupPosition.forIndex(listIndex, filteredItems.length),
            dividerIndent: isLargeText ? AppSpacing.md : 58,
            padding: const EdgeInsets.symmetric(horizontal: 14, vertical: 9),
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
        },
      ),
    );
  }
}

class PortalInvoiceDetailScreen extends ConsumerWidget {
  const PortalInvoiceDetailScreen({super.key, required this.invoiceId});

  final String invoiceId;

  String _formatDiscountLabel(PortalInvoiceDiscount discount, AppL10n l10n) {
    final baseLabel = l10n.discountTypeLabel(discount.discountType);
    final normalizedType = discount.discountType.trim().toUpperCase();
    if (normalizedType == 'PERCENTAGE' &&
        MoneyFormatter.isGreaterThanZero(discount.discountValue)) {
      final compactValue = MoneyFormatter.formatDecimalCompact(
        discount.discountValue,
        maxDecimals: 2,
      );
      return '$baseLabel ($compactValue%)';
    }
    return baseLabel;
  }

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
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final isTabletOrWider = AppBreakpoints.isTabletOrWider(viewportWidth);
    final horizontalPadding = isTabletOrWider ? AppSpacing.xl : AppSpacing.lg;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: isMyanmar ? 60.0 : kToolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: Text(l10n.invoiceDetailTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
      ),
      body: SafeArea(
        top: false,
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
                    padding: EdgeInsets.fromLTRB(
                      horizontalPadding,
                      AppSpacing.sm,
                      horizontalPadding,
                      AppSpacing.xxl,
                    ),
                    children: <Widget>[
                      AppCard(
                        borderRadius: AppRadius.dialog,
                        padding: const EdgeInsets.all(AppSpacing.xl),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            AppResponsiveHeader(
                              rowCrossAxisAlignment: CrossAxisAlignment.center,
                              leading: Text(
                                detail.displayNumber,
                                style: AppTypography.sectionTitle(
                                  colors.textSecondary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                              trailing: AppStatusBadge.invoiceStatus(
                                detail.status,
                                size: AppStatusBadgeSize.md,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            AppMoneyText(
                              amount: detail.grandTotal,
                              currency: currency,
                              scale: scale,
                              style: AppTypography.displayHero(
                                colors.textPrimary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            if (tenant != null) ...<Widget>[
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
                            Wrap(
                              spacing: AppSpacing.md,
                              runSpacing: 2,
                              children: <Widget>[
                                Text(
                                  '${l10n.issuedLabel} ${DateFormatter.formatDateTime(detail.issuedAt)}',
                                  style: AppTypography.caption(
                                    colors.textMuted,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                                if (detail.dueAt != null && detail.dueAt!.trim().isNotEmpty)
                                  Text(
                                    '${l10n.dueDateLabel} ${DateFormatter.formatDate(detail.dueAt)}',
                                    style: AppTypography.caption(
                                      colors.textMuted,
                                      myanmar: isMyanmar,
                                    ),
                                  ),
                              ],
                            ),
                            const SizedBox(height: AppSpacing.lg),
                            Divider(
                              height: 1,
                              thickness: 1,
                              color: highContrast ? colors.controlBorder : colors.border,
                            ),
                            const SizedBox(height: AppSpacing.md),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              label: l10n.subtotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.subtotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            if (MoneyFormatter.isGreaterThanZero(detail.discountTotal))
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.discountLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.discountTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            if (MoneyFormatter.isGreaterThanZero(detail.taxTotal))
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.taxLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.taxTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              label: l10n.grandTotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.grandTotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              label: l10n.paidTotalLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.paidTotal,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            if (MoneyFormatter.isGreaterThanZero(detail.creditedTotal))
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.creditedTotalLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.creditedTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            if (MoneyFormatter.isGreaterThanZero(detail.returnedTotal))
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.returnedTotalLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.returnedTotal,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            Padding(
                              padding: const EdgeInsets.symmetric(vertical: AppSpacing.sm),
                              child: Divider(
                                height: 1,
                                thickness: 1,
                                color: highContrast ? colors.controlBorder : colors.border,
                              ),
                            ),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 2),
                              label: l10n.outstandingDueLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.financialAmount(
                                MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                                    ? colors.danger
                                    : colors.success,
                                myanmar: isMyanmar,
                              ),
                            ),
                            if (detail.notes != null &&
                                detail.notes!.trim().isNotEmpty) ...<Widget>[
                              const SizedBox(height: AppSpacing.md),
                              Container(
                                padding: const EdgeInsets.symmetric(
                                  horizontal: AppSpacing.md,
                                  vertical: AppSpacing.sm,
                                ),
                                decoration: BoxDecoration(
                                  color: colors.surfaceSubtle,
                                  borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                                ),
                                child: Text(
                                  '${l10n.notesPrefix}: ${detail.notes}',
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.caption(colors.textSecondary, myanmar: true),
                                  ),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      AppSectionHeader(title: l10n.lineItemsTitle),
                      const SizedBox(height: AppSpacing.sm),
                      if (detail.items.isEmpty)
                        AppEmptyState(
                          icon: Icons.list_alt_outlined,
                          title: l10n.noItemizedLinesTitle,
                          message: l10n.noMigratedLinesMessage,
                        )
                      else
                        AppCard(
                          padding: const EdgeInsets.all(AppSpacing.lg),
                          child: Column(
                            children: <Widget>[
                              for (var i = 0; i < detail.items.length; i++) ...<Widget>[
                                if (i > 0)
                                  Divider(
                                    height: 22,
                                    color: highContrast ? colors.controlBorder : colors.border,
                                  ),
                                Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: <Widget>[
                                    Text(
                                      detail.items[i].descriptionSnapshot,
                                      style: AppTypography.withMyanmarSafety(
                                        AppTypography.subsectionTitle(
                                          colors.textPrimary,
                                          myanmar: true,
                                        ),
                                      ),
                                    ),
                                    const SizedBox(height: 4),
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
                      if (detail.discounts.isNotEmpty) ...<Widget>[
                        const SizedBox(height: AppSpacing.xl),
                        AppSectionHeader(title: l10n.discountsTitle),
                        const SizedBox(height: AppSpacing.sm),
                        AppCard(
                          padding: const EdgeInsets.all(AppSpacing.lg),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: <Widget>[
                              for (var i = 0; i < detail.discounts.length; i++) ...<Widget>[
                                if (i > 0)
                                  Divider(
                                    height: 22,
                                    color: highContrast ? colors.controlBorder : colors.border,
                                  ),
                                Builder(
                                  builder: (context) {
                                    final discount = detail.discounts[i];
                                    final reason = discount.reason?.trim();
                                    return Column(
                                      crossAxisAlignment: CrossAxisAlignment.start,
                                      children: <Widget>[
                                        AppKeyValueRow(
                                          label: _formatDiscountLabel(discount, l10n),
                                          value: MoneyFormatter.formatMoney(
                                            discount.computedAmount,
                                            scale: scale,
                                            currency: currency,
                                          ),
                                        ),
                                        if (reason != null && reason.isNotEmpty) ...<Widget>[
                                          const SizedBox(height: 2),
                                          Text(
                                            reason,
                                            style: AppTypography.withMyanmarSafety(
                                              AppTypography.caption(
                                                colors.textMuted,
                                                myanmar: true,
                                              ),
                                            ),
                                          ),
                                        ],
                                      ],
                                    );
                                  },
                                ),
                              ],
                            ],
                          ),
                        ),
                      ],
                      if (detail.allocations.isNotEmpty) ...<Widget>[
                        const SizedBox(height: AppSpacing.xl),
                        AppSectionHeader(title: l10n.paymentHistoryTitle),
                        const SizedBox(height: AppSpacing.sm),
                        AppCard(
                          padding: const EdgeInsets.all(AppSpacing.lg),
                          child: Column(
                            children: <Widget>[
                              for (var i = 0; i < detail.allocations.length; i++) ...<Widget>[
                                if (i > 0)
                                  Divider(
                                    height: 22,
                                    color: highContrast ? colors.controlBorder : colors.border,
                                  ),
                                AppKeyValueRow(
                                  label:
                                      '${detail.allocations[i].paymentNumber} (${detail.allocations[i].resolvePaymentMethodDisplay(l10n.paymentOptionLabel)}) • ${DateFormatter.formatDate(detail.allocations[i].paidAt)}',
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
