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

class PortalReceiptsScreen extends ConsumerWidget {
  const PortalReceiptsScreen({super.key});

  IconData _iconForMethod(String method) => switch (method.trim().toUpperCase()) {
    'CASH' => Icons.payments_outlined,
    'BANK_TRANSFER' || 'MMQR' || 'KPAY' => Icons.qr_code_2_outlined,
    'CARD' => Icons.credit_card_outlined,
    'LOYALTY' => Icons.stars_outlined,
    'CREDIT_NOTE' => Icons.account_balance_wallet_outlined,
    _ => Icons.receipt_long_outlined,
  };

  Future<void> _handleRefresh(BuildContext context, WidgetRef ref, AppL10n l10n) async {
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

  Future<void> _handleLoadMore(BuildContext context, WidgetRef ref, AppL10n l10n) async {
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
  Widget build(BuildContext context, WidgetRef ref) {
    final receiptsAsync = ref.watch(portalReceiptsProvider);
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

    final pageState = receiptsAsync.asData?.value;
    final items = pageState?.items ?? const <PortalReceiptSummary>[];
    final hasLoadedItems = !receiptsAsync.isLoading && !receiptsAsync.hasError && items.isNotEmpty;

    if (!hasLoadedItems) {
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
            if (receiptsAsync.isLoading && !receiptsAsync.hasValue)
              AppLoadingState(message: l10n.loadingYourReceipts)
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
            else
              AppEmptyState(
                icon: Icons.payments_outlined,
                title: l10n.noPaymentReceiptsTitle,
                message: l10n.noPortalReceiptsMessage,
              ),
          ],
        ),
      );
    }

    final headerCount = hasBilingualShop ? 1 : 0;
    final footerCount = (pageState?.hasMore ?? false) ? 1 : 0;
    final totalCount = headerCount + items.length + footerCount;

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
        itemCount: totalCount,
        itemBuilder: (context, index) {
          if (hasBilingualShop && index == 0) {
            return Padding(
              padding: const EdgeInsets.only(bottom: 6),
              child: AppBilingualName(
                primary: tenant.name,
                secondary: tenant.nameSecondary,
                primaryStyle: AppTypography.subsectionTitle(colors.textPrimary, myanmar: true),
              ),
            );
          }

          final itemIndex = index - headerCount;
          if (itemIndex == items.length) {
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

          final receipt = items[itemIndex];
          final detailsColumn = Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              AppResponsiveHeader(
                rowCrossAxisAlignment: CrossAxisAlignment.center,
                leading: Text(
                  receipt.receiptNumber,
                  style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMyanmar),
                ),
                trailing: AppMoneyText(
                  amount: receipt.amount,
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
                      '${l10n.paymentOptionLabel(receipt.paymentMethod)} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                      maxLines: isLargeText ? null : 1,
                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                      style: AppTypography.caption(colors.textSecondary, myanmar: isMyanmar),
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

          return Padding(
            padding: const EdgeInsets.only(bottom: 6),
            child: AppCard(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
              semanticLabel: '${l10n.portalNavReceipts} ${receipt.receiptNumber}',
              onTap: () => context.push('/portal/receipts/${receipt.id}'),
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
                              color: colors.surfaceSubtle,
                              borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                            ),
                            child: Icon(
                              _iconForMethod(receipt.paymentMethod),
                              size: 18,
                              color: colors.textSecondary,
                            ),
                          ),
                        ),
                        const SizedBox(width: 10),
                        Expanded(child: detailsColumn),
                      ],
                    ),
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
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final viewportWidth = MediaQuery.sizeOf(context).width;
    final isTabletOrWider = AppBreakpoints.isTabletOrWider(viewportWidth);
    final horizontalPadding = isTabletOrWider ? AppSpacing.lg : AppSpacing.md;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.officialReceiptTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingReceiptDetail),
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

            return SelectionArea(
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
                          accentStripeColor: detail.paymentStatus.toUpperCase() == 'REVERSED'
                              ? colors.danger
                              : colors.success,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              AppResponsiveHeader(
                                rowCrossAxisAlignment: CrossAxisAlignment.center,
                                leading: Text(
                                  detail.receiptNumber,
                                  style: AppTypography.pageTitle(
                                    colors.textPrimary,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                                trailing: AppStatusBadge.paymentStatus(
                                  detail.paymentStatus,
                                  size: AppStatusBadgeSize.md,
                                ),
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              AppMoneyText(
                                amount: detail.amount,
                                currency: currency,
                                scale: scale,
                                style: AppTypography.displayHero(
                                  colors.textPrimary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                              if (shopName != null && shopName.isNotEmpty) ...[
                                const SizedBox(height: AppSpacing.xs),
                                AppReceiptShopHeader(
                                  shopTitle: shopName,
                                  shopSecondary: shopSecondary,
                                  tagline: detail.shopTagline,
                                  headerNote: detail.receiptHeaderNote,
                                  phone: detail.shopPhone,
                                  address: detail.shopAddress,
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
                                label: l10n.paymentNumberLabel,
                                value: detail.paymentNumber,
                              ),
                              AppKeyValueRow(
                                label: l10n.paymentMethodLabel,
                                value: l10n.paymentOptionLabel(detail.paymentMethod),
                              ),
                              if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                                AppKeyValueRow(
                                  label: l10n.referenceNoLabel,
                                  value: detail.referenceNo!,
                                ),
                              AppKeyValueRow(
                                label: l10n.amountReceivedLabel,
                                value: MoneyFormatter.formatMoney(
                                  detail.amount,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                              if (MoneyFormatter.isGreaterThanZero(detail.unallocatedAmount))
                                AppKeyValueRow(
                                  label: l10n.unallocatedCreditLabel,
                                  value: MoneyFormatter.formatMoney(
                                    detail.unallocatedAmount,
                                    scale: scale,
                                    currency: currency,
                                  ),
                                ),
                              if (hasWallets) ...[
                                const SizedBox(height: AppSpacing.sm),
                                AppReceiptWalletCard(
                                  kbzPayPhone: detail.kbzPayPhone,
                                  kbzPayName: detail.kbzPayName,
                                  wavePayPhone: detail.wavePayPhone,
                                  wavePayName: detail.wavePayName,
                                ),
                              ],
                              if (detail.notes != null && detail.notes!.trim().isNotEmpty) ...[
                                const SizedBox(height: AppSpacing.sm),
                                Text(
                                  '${l10n.notesPrefix}: ${detail.notes}',
                                  style: AppTypography.withMyanmarSafety(
                                    AppTypography.caption(colors.textSecondary, myanmar: true),
                                  ),
                                ),
                              ],
                              if (detail.footerNote != null &&
                                  detail.footerNote!.trim().isNotEmpty) ...[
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
                        const SizedBox(height: AppSpacing.md),
                        AppSectionHeader(title: l10n.allocatedInvoicesTitle),
                        const SizedBox(height: 6),
                        if (detail.allocations.isEmpty)
                          AppEmptyState(
                            icon: Icons.link_off_outlined,
                            title: l10n.noInvoiceAllocationsTitle,
                            message: l10n.noInvoiceAllocationsMessage,
                          )
                        else
                          AppCard(
                            padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 4),
                            child: Column(
                              children: [
                                for (var i = 0; i < detail.allocations.length; i++) ...[
                                  if (i > 0) const Divider(height: 1),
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
                                          label:
                                              '${allocation.displayInvoiceNumber} $allocatedMoney',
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
                                                      Icons.chevron_right,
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
              ),
            );
          },
        ),
      ),
    );
  }
}
