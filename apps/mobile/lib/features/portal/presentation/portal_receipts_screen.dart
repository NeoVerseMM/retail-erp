import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart' hide VelaBrandMark;

import '../../../core/errors/app_failure.dart';
import '../../../core/format/document_share_formatter.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/portal_models.dart';
import 'portal_providers.dart';

class PortalReceiptsScreen extends ConsumerStatefulWidget {
  const PortalReceiptsScreen({super.key});

  @override
  ConsumerState<PortalReceiptsScreen> createState() => _PortalReceiptsScreenState();
}

class _PortalReceiptsScreenState extends ConsumerState<PortalReceiptsScreen> {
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

  IconData _iconForMethod(String method) => switch (method.trim().toUpperCase()) {
    'CASH' => Icons.payments_outlined,
    'BANK_TRANSFER' || 'MMQR' || 'KPAY' => Icons.qr_code_2_outlined,
    'CARD' => Icons.credit_card_outlined,
    'LOYALTY' => Icons.stars_outlined,
    'CREDIT_NOTE' => Icons.account_balance_wallet_outlined,
    _ => Icons.receipt_long_outlined,
  };

  ({Color bg, Color fg}) _colorsForMethod(String method, AppSemanticColors colors) =>
      switch (method.trim().toUpperCase()) {
        'CASH' => (bg: colors.successSoft, fg: colors.success),
        'BANK_TRANSFER' || 'MMQR' || 'KPAY' || 'CARD' => (bg: colors.accentSoft, fg: colors.accent),
        'LOYALTY' => (bg: colors.loyaltySoft, fg: colors.loyalty),
        'CREDIT_NOTE' => (bg: colors.warningSoft, fg: colors.warning),
        _ => (bg: colors.surfaceSubtle, fg: colors.textSecondary),
      };

  bool _matchesReceipt(
    PortalReceiptSummary receipt, {
    required AppL10n l10n,
    required String currency,
    required int scale,
  }) {
    if (_query.trim().isEmpty) {
      return true;
    }
    return buildMyanmarSearchMatch(_query, <String?>[
      receipt.receiptNumber,
      receipt.paymentNumber,
      receipt.paymentMethod,
      receipt.paymentMethodLabel,
      l10n.paymentOptionLabel(receipt.paymentMethod),
      receipt.paymentStatus,
      l10n.paymentStatusLabel(receipt.paymentStatus),
      receipt.amount,
      MoneyFormatter.formatMoney(receipt.amount, scale: scale, currency: currency),
      receipt.notes,
    ]);
  }

  Future<void> _handleRefresh(BuildContext context, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalReceiptsProvider.notifier).refresh();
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
      final failure = await ref.read(portalReceiptsProvider.notifier).loadMore();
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
    final receiptsAsync = ref.watch(portalReceiptsProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? MoneyFormatter.defaultMoneyScale;
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final isLargeText = responsive.isLargeTextScale;
    final horizontalPadding = responsive.pagePadding;

    final pageState = receiptsAsync.asData?.value;
    final items = pageState?.items ?? const <PortalReceiptSummary>[];
    final hasLoadedItems = !receiptsAsync.isLoading && !receiptsAsync.hasError && items.isNotEmpty;
    final filteredItems = hasLoadedItems
        ? items
              .where(
                (receipt) => _matchesReceipt(receipt, l10n: l10n, currency: currency, scale: scale),
              )
              .toList(growable: false)
        : const <PortalReceiptSummary>[];
    final showLoadMore = hasLoadedItems && (pageState?.hasMore ?? false);
    final totalCount = 1 + filteredItems.length + (showLoadMore ? 1 : 0);

    return RefreshIndicator(
      onRefresh: () => _handleRefresh(context, l10n),
      child: ListView.builder(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.fromLTRB(
          horizontalPadding,
          AppSpacing.sm,
          horizontalPadding,
          VelaBottomNavBar.scrollBottomClearance(context, extra: AppSpacing.xxl),
        ),
        itemCount: totalCount,
        itemBuilder: (context, index) {
          if (index == 0) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                AppSearchField(
                  label: l10n.searchReceiptsLabel,
                  hintText: l10n.searchReceiptsHint,
                  controller: _searchController,
                  showClearButton: _query.isNotEmpty,
                  onChanged: (value) {
                    setState(() {
                      _query = value;
                    });
                  },
                  onClear: _clearSearch,
                ),
                const SizedBox(height: AppSpacing.md),
                if (receiptsAsync.isLoading && !receiptsAsync.hasValue)
                  Semantics(
                    container: true,
                    liveRegion: true,
                    label: l10n.loadingYourReceipts,
                    child: const VelaListSkeleton(itemCount: 5),
                  )
                else if (receiptsAsync.hasError && !receiptsAsync.hasValue)
                  AppErrorBanner(
                    message: localizeError(
                      receiptsAsync.error!,
                      l10n,
                      fallback: l10n.unableLoadReceipts,
                    ),
                    requestId: extractErrorRequestId(receiptsAsync.error),
                    onRetry: () => ref.read(portalReceiptsProvider.notifier).refresh(),
                  )
                else if (items.isEmpty)
                  AppEmptyState(
                    icon: Icons.payments_outlined,
                    title: l10n.noPaymentReceiptsTitle,
                    message: l10n.noPortalReceiptsMessage,
                  )
                else if (_query.trim().isNotEmpty && filteredItems.isEmpty)
                  AppEmptyState(
                    icon: Icons.search_off_rounded,
                    title: l10n.noPaymentReceiptsTitle,
                    message: l10n.noPortalReceiptsMessage,
                    actionLabel: l10n.clearFiltersAction,
                    onAction: _clearSearch,
                  ),
              ],
            );
          }

          final itemIndex = index - 1;
          if (itemIndex == filteredItems.length) {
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

          final receipt = filteredItems[itemIndex];
          final methodTone = _colorsForMethod(receipt.paymentMethod, colors);
          final isPosted = receipt.paymentStatus.trim().toUpperCase() == 'POSTED';
          final detailsColumn = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              if (isLargeText)
                Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      receipt.receiptNumber,
                      style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                    ),
                    const SizedBox(height: 2),
                    AppMoneyText(
                      amount: receipt.amount,
                      currency: currency,
                      scale: scale,
                      style: AppTypography.financialAmount(
                        isPosted ? colors.success : colors.textPrimary,
                        myanmar: isMyanmar,
                      ),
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
                        receipt.receiptNumber,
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
                                amount: receipt.amount,
                                currency: currency,
                                scale: scale,
                                style: AppTypography.financialAmount(
                                  isPosted ? colors.success : colors.textPrimary,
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
                rowCrossAxisAlignment: CrossAxisAlignment.end,
                leading: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: <Widget>[
                    Text(
                      '${receipt.resolvePaymentMethodDisplay(l10n.paymentOptionLabel)} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                      maxLines: isLargeText ? null : 1,
                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                      style: AppTypography.withMyanmarSafety(
                        AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                      ),
                    ),
                    const SizedBox(height: 1),
                    Text(
                      '${l10n.paymentRefLabel}: ${receipt.paymentNumber}',
                      maxLines: isLargeText ? null : 1,
                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                      style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
                    ),
                  ],
                ),
                trailing: AppStatusBadge.paymentStatus(receipt.paymentStatus),
              ),
            ],
          );

          return AppCard(
            groupPosition: AppCardGroupPosition.forIndex(itemIndex, filteredItems.length),
            dividerIndent: isLargeText ? AppSpacing.md : (responsive.isCompactPhone ? 52 : 58),
            padding: EdgeInsets.symmetric(
              horizontal: responsive.isCompactPhone ? 12 : 14,
              vertical: 9,
            ),
            onTap: () => context.push('/portal/receipts/${receipt.id}'),
            child: isLargeText
                ? detailsColumn
                : Row(
                    crossAxisAlignment: CrossAxisAlignment.center,
                    children: <Widget>[
                      ExcludeSemantics(
                        child: Container(
                          width: responsive.isCompactPhone ? 30 : 34,
                          height: responsive.isCompactPhone ? 30 : 34,
                          decoration: BoxDecoration(color: methodTone.bg, shape: BoxShape.circle),
                          alignment: Alignment.center,
                          child: Icon(
                            _iconForMethod(receipt.paymentMethod),
                            size: context.velaIcon(17, min: 15, max: 20),
                            color: methodTone.fg,
                          ),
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

class PortalReceiptDetailScreen extends ConsumerWidget {
  const PortalReceiptDetailScreen({super.key, required this.receiptId});

  final String receiptId;

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
    try {
      final failure = await ref.read(portalReceiptDetailProvider(receiptId).notifier).refresh();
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
    final detailAsync = ref.watch(portalReceiptDetailProvider(receiptId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? MoneyFormatter.defaultMoneyScale;
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final responsive = context.velaResponsive;
    final horizontalPadding = responsive.pagePadding;

    final detailData = detailAsync.asData?.value;

    return Scaffold(
      appBar: AppBar(
        toolbarHeight: isMyanmar ? 60.0 : kToolbarHeight,
        title: MediaQuery.withClampedTextScaling(
          maxScaleFactor: 1.34,
          child: Text(l10n.officialReceiptTitle, maxLines: 1, overflow: TextOverflow.ellipsis),
        ),
        actions: <Widget>[
          if (detailData != null)
            IconButton(
              tooltip: l10n.copySummaryTooltip,
              constraints: const BoxConstraints(
                minWidth: AppTouchTarget.minSize,
                minHeight: AppTouchTarget.minSize,
              ),
              onPressed: () async {
                final text = formatReceiptSummaryForShare(
                  detail: detailData,
                  l10n: l10n,
                  currency: currency,
                  scale: scale,
                  fallbackShopName: tenant?.name,
                );
                await Clipboard.setData(ClipboardData(text: text));
                if (!context.mounted) {
                  return;
                }
                VelaToast.show(
                  context,
                  title: l10n.summaryCopiedMessage,
                  tone: VelaStatusTone.success,
                  isMyanmar: isMyanmar,
                );
              },
              icon: const Icon(Icons.share_outlined, size: 20),
            ),
        ],
      ),
      body: SafeArea(
        top: false,
        child: detailAsync.when(
          loading: () => Semantics(
            container: true,
            liveRegion: true,
            label: l10n.loadingReceiptDetail,
            child: ListView(
              padding: EdgeInsets.all(horizontalPadding),
              children: const <Widget>[
                VelaCardSkeleton(lines: 4),
                SizedBox(height: AppSpacing.md),
                VelaListSkeleton(itemCount: 3),
              ],
            ),
          ),
          error: (err, _) => RefreshIndicator(
            onRefresh: () => _handleRefresh(context, ref, l10n),
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: <Widget>[
                AppErrorBanner(
                  message: localizeError(err, l10n, fallback: l10n.unableLoadReceiptDetail),
                  requestId: extractErrorRequestId(err),
                  onRetry: () =>
                      ref.read(portalReceiptDetailProvider(receiptId).notifier).refresh(),
                ),
              ],
            ),
          ),
          data: (detail) {
            final shopName =
                dedupDistinctText(detail.tenantName, const <String?>[]) ?? tenant?.name;
            final shopSecondary = dedupDistinctText(
              detail.tenantNameSecondary ?? tenant?.nameSecondary,
              <String?>[shopName],
            );
            final hasWallets =
                (detail.kbzPayPhone != null && detail.kbzPayPhone!.trim().isNotEmpty) ||
                (detail.wavePayPhone != null && detail.wavePayPhone!.trim().isNotEmpty);
            final isReversed = detail.paymentStatus.trim().toUpperCase() == 'REVERSED';

            return SelectionArea(
              child: RefreshIndicator(
                onRefresh: () => _handleRefresh(context, ref, l10n),
                child: VelaResponsiveContainer(
                  maxWidth: VelaConstants.maxShellContentWidth,
                  padding: EdgeInsets.zero,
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
                        padding: EdgeInsets.all(
                          responsive.isCompactPhone ? AppSpacing.lg : AppSpacing.xl,
                        ),
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            Center(
                              child: ExcludeSemantics(
                                child: Container(
                                  width: 48,
                                  height: 48,
                                  decoration: BoxDecoration(
                                    color: isReversed ? colors.dangerSoft : colors.successSoft,
                                    shape: BoxShape.circle,
                                  ),
                                  alignment: Alignment.center,
                                  child: Icon(
                                    isReversed ? Icons.cancel_rounded : Icons.check_circle_rounded,
                                    size: 26,
                                    color: isReversed ? colors.danger : colors.success,
                                  ),
                                ),
                              ),
                            ),
                            const SizedBox(height: AppSpacing.md),
                            Center(
                              child: AppStatusBadge.paymentStatus(
                                detail.paymentStatus,
                                size: AppStatusBadgeSize.md,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.sm),
                            Text(
                              detail.receiptNumber,
                              textAlign: TextAlign.center,
                              style: AppTypography.sectionTitle(
                                colors.textSecondary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            AppMoneyText(
                              amount: detail.amount,
                              currency: currency,
                              scale: scale,
                              textAlign: TextAlign.center,
                              style: AppTypography.displayHero(
                                colors.textPrimary,
                                myanmar: isMyanmar,
                              ),
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            Text(
                              '${l10n.issuedLabel} ${DateFormatter.formatDateTime(detail.issuedAt)}',
                              textAlign: TextAlign.center,
                              style: AppTypography.caption(colors.textMuted, myanmar: isMyanmar),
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
                              label: l10n.paymentNumberLabel,
                              value: detail.paymentNumber,
                            ),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              label: l10n.paymentMethodLabel,
                              value: detail.resolvePaymentMethodDisplay(l10n.paymentOptionLabel),
                            ),
                            if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.referenceNoLabel,
                                value: detail.referenceNo!,
                              ),
                            AppKeyValueRow(
                              padding: const EdgeInsets.symmetric(vertical: 4),
                              label: l10n.amountReceivedLabel,
                              value: MoneyFormatter.formatMoney(
                                detail.amount,
                                scale: scale,
                                currency: currency,
                              ),
                            ),
                            if (MoneyFormatter.isGreaterThanZero(detail.unallocatedAmount))
                              AppKeyValueRow(
                                padding: const EdgeInsets.symmetric(vertical: 4),
                                label: l10n.unallocatedCreditLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.unallocatedAmount,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                            if (shopName != null && shopName.isNotEmpty) ...<Widget>[
                              const SizedBox(height: AppSpacing.md),
                              Divider(
                                height: 1,
                                thickness: 1,
                                color: highContrast ? colors.controlBorder : colors.border,
                              ),
                              const SizedBox(height: AppSpacing.md),
                              AppReceiptShopHeader(
                                shopTitle: shopName,
                                shopSecondary: shopSecondary,
                                tagline: detail.shopTagline,
                                headerNote: detail.receiptHeaderNote,
                                phone: detail.shopPhone,
                                address: detail.shopAddress,
                              ),
                            ],
                            if (hasWallets) ...<Widget>[
                              const SizedBox(height: AppSpacing.md),
                              AppReceiptWalletCard(
                                kbzPayPhone: detail.kbzPayPhone,
                                kbzPayName: detail.kbzPayName,
                                wavePayPhone: detail.wavePayPhone,
                                wavePayName: detail.wavePayName,
                              ),
                            ],
                            if (detail.notes != null &&
                                detail.notes!.trim().isNotEmpty) ...<Widget>[
                              const SizedBox(height: AppSpacing.md),
                              Text(
                                '${l10n.notesPrefix}: ${detail.notes}',
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(colors.textSecondary, myanmar: true),
                                ),
                              ),
                            ],
                            if (detail.footerNote != null &&
                                detail.footerNote!.trim().isNotEmpty) ...<Widget>[
                              const SizedBox(height: AppSpacing.xs),
                              Text(
                                detail.footerNote!,
                                style: AppTypography.withMyanmarSafety(
                                  AppTypography.caption(colors.textMuted, myanmar: true),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                      const SizedBox(height: AppSpacing.xl),
                      AppSectionHeader(title: l10n.allocatedInvoicesTitle),
                      const SizedBox(height: AppSpacing.sm),
                      if (detail.allocations.isEmpty)
                        AppEmptyState(
                          icon: Icons.link_off_outlined,
                          title: l10n.noInvoiceAllocationsTitle,
                          message: l10n.noInvoiceAllocationsMessage,
                        )
                      else
                        AppCard(
                          padding: const EdgeInsets.symmetric(
                            horizontal: AppSpacing.lg,
                            vertical: AppSpacing.xs,
                          ),
                          child: Column(
                            children: <Widget>[
                              for (var i = 0; i < detail.allocations.length; i++) ...<Widget>[
                                if (i > 0)
                                  Divider(
                                    height: 1,
                                    color: highContrast ? colors.controlBorder : colors.border,
                                  ),
                                Builder(
                                  builder: (context) {
                                    final allocation = detail.allocations[i];
                                    final allocatedMoney = MoneyFormatter.formatMoney(
                                      allocation.allocatedAmount,
                                      scale: scale,
                                      currency: currency,
                                    );
                                    return MergeSemantics(
                                      child: Semantics(
                                        button: true,
                                        enabled: true,
                                        label: '${allocation.displayInvoiceNumber} $allocatedMoney',
                                        child: InkWell(
                                          borderRadius: BorderRadius.circular(AppRadius.control),
                                          onTap: () => context.push(
                                            '/portal/invoices/${allocation.invoiceId}',
                                          ),
                                          child: ExcludeSemantics(
                                            child: ConstrainedBox(
                                              constraints: const BoxConstraints(
                                                minHeight: AppTouchTarget.minSize,
                                              ),
                                              child: Row(
                                                children: <Widget>[
                                                  Expanded(
                                                    child: AppKeyValueRow(
                                                      label: allocation.displayInvoiceNumber,
                                                      value: allocatedMoney,
                                                    ),
                                                  ),
                                                  const SizedBox(width: 6),
                                                  Icon(
                                                    Icons.chevron_right_rounded,
                                                    size: 18,
                                                    color: colors.textMuted,
                                                  ),
                                                ],
                                              ),
                                            ),
                                          ),
                                        ),
                                      ),
                                    );
                                  },
                                ),
                              ],
                            ],
                          ),
                        ),
                    ],
                  ),
                ),
              ),
            );
          },
        ),
      ),
    );
  }
}
