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
import 'portal_providers.dart';

class PortalReceiptsScreen extends ConsumerWidget {
  const PortalReceiptsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final receiptsAsync = ref.watch(portalReceiptsProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalReceiptsProvider);
        await ref.read(portalReceiptsProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          if (tenant != null &&
              tenant.nameSecondary != null &&
              tenant.nameSecondary!.trim().isNotEmpty &&
              tenant.nameSecondary!.trim() != tenant.name.trim()) ...[
            AppBilingualName(
              primary: tenant.name,
              secondary: tenant.nameSecondary,
              primaryStyle: theme.textTheme.titleSmall,
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          receiptsAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingYourReceipts),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadReceipts,
              onRetry: () => ref.invalidate(portalReceiptsProvider),
            ),
            data: (receipts) {
              if (receipts.isEmpty) {
                return AppEmptyState(
                  icon: Icons.payments_outlined,
                  title: l10n.noPaymentReceiptsTitle,
                  message: l10n.noPortalReceiptsMessage,
                );
              }
              return Column(
                children: [
                  for (final receipt in receipts) ...[
                    AppCard(
                      semanticLabel: '${l10n.portalNavReceipts} ${receipt.receiptNumber}',
                      onTap: () => context.push('/portal/receipts/${receipt.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AppResponsiveHeader(
                            rowCrossAxisAlignment: CrossAxisAlignment.center,
                            leading: Text(
                              receipt.receiptNumber,
                              style: theme.textTheme.titleMedium,
                            ),
                            trailing: AppStatusBadge.paymentStatus(receipt.paymentStatus),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${l10n.paymentOptionLabel(receipt.paymentMethod)} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(label: l10n.paymentRefLabel, value: receipt.paymentNumber),
                          AppKeyValueRow(
                            label: l10n.amountPaidLabel,
                            value: MoneyFormatter.formatMoney(
                              receipt.amount,
                              scale: scale,
                              currency: currency,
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

class PortalReceiptDetailScreen extends ConsumerWidget {
  const PortalReceiptDetailScreen({super.key, required this.receiptId});

  final String receiptId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detailAsync = ref.watch(portalReceiptDetailProvider(receiptId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.officialReceiptTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingReceiptDetail),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadReceiptDetail,
              onRetry: () => ref.invalidate(portalReceiptDetailProvider(receiptId)),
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

            return ListView(
              padding: const EdgeInsets.all(AppSpacing.lg),
              children: [
                AppCard(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppResponsiveHeader(
                        rowCrossAxisAlignment: CrossAxisAlignment.center,
                        leading: Text(detail.receiptNumber, style: theme.textTheme.titleLarge),
                        trailing: AppStatusBadge.paymentStatus(detail.paymentStatus),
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
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      AppKeyValueRow(label: l10n.paymentNumberLabel, value: detail.paymentNumber),
                      AppKeyValueRow(
                        label: l10n.paymentMethodLabel,
                        value: l10n.paymentOptionLabel(detail.paymentMethod),
                      ),
                      if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                        AppKeyValueRow(label: l10n.referenceNoLabel, value: detail.referenceNo!),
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
                            theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary) ??
                                AppTypography.caption(colors.textSecondary, myanmar: true),
                          ),
                        ),
                      ],
                      if (detail.footerNote != null && detail.footerNote!.trim().isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          detail.footerNote!,
                          style: AppTypography.withMyanmarSafety(
                            theme.textTheme.bodySmall?.copyWith(color: colors.textMuted) ??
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
                    child: Column(
                      children: [
                        for (var i = 0; i < detail.allocations.length; i++) ...[
                          if (i > 0) const Divider(height: AppSpacing.lg),
                          AppKeyValueRow(
                            label: detail.allocations[i].displayInvoiceNumber,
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
            );
          },
        ),
      ),
    );
  }
}
