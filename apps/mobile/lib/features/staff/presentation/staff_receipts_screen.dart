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
import 'staff_providers.dart';

class StaffReceiptsScreen extends ConsumerWidget {
  const StaffReceiptsScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final receiptsAsync = ref.watch(staffReceiptsProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffReceiptsProvider);
        await ref.read(staffReceiptsProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          receiptsAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingIssuedReceipts),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadReceipts,
              onRetry: () => ref.invalidate(staffReceiptsProvider),
            ),
            data: (receipts) {
              if (receipts.isEmpty) {
                return AppEmptyState(
                  icon: Icons.payments_outlined,
                  title: l10n.noStaffReceiptsTitle,
                  message: l10n.noStaffReceiptsMessage,
                );
              }
              return Column(
                children: [
                  for (final receipt in receipts) ...[
                    AppCard(
                      semanticLabel: '${l10n.staffNavReceipts} ${receipt.receiptNumber}',
                      onTap: () => context.push('/staff/receipts/${receipt.id}'),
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
                          AppBilingualName(
                            primary: '${receipt.customerName} (${receipt.customerCode})',
                            secondary: receipt.customerNameSecondary,
                            primaryStyle: theme.textTheme.bodySmall?.copyWith(
                              color: colors.textSecondary,
                            ),
                            secondaryStyle: theme.textTheme.bodySmall?.copyWith(
                              color: colors.textMuted,
                            ),
                          ),
                          Text(
                            '${receipt.branchCode} • ${l10n.paymentOptionLabel(receipt.paymentMethod)} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: l10n.amountReceivedLabel,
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

class StaffReceiptDetailScreen extends ConsumerWidget {
  const StaffReceiptDetailScreen({super.key, required this.receiptId});

  final String receiptId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detailAsync = ref.watch(staffReceiptDetailProvider(receiptId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.staffReceiptDetailTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingReceipt),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadReceiptDetail,
              onRetry: () => ref.invalidate(staffReceiptDetailProvider(receiptId)),
            ),
          ),
          data: (detail) {
            final resolvedTenantSecondary = dedupDistinctText(
              detail.tenantNameSecondary ?? tenant?.nameSecondary,
              <String?>[detail.tenantName],
            );
            final resolvedPhone =
                dedupDistinctText(detail.shopPhone, const <String?>[]) ?? detail.branchPhone;
            final resolvedAddress =
                dedupDistinctText(detail.branchAddress, const <String?>[]) ?? detail.shopAddress;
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
                      const SizedBox(height: AppSpacing.xs),
                      AppReceiptShopHeader(
                        shopTitle:
                            '${detail.tenantName} • ${formatInlineBilingual(detail.branchName, detail.branchNameSecondary)}',
                        shopSecondary: resolvedTenantSecondary,
                        tagline: detail.shopTagline,
                        headerNote: detail.receiptHeaderNote,
                        phone: resolvedPhone,
                        address: resolvedAddress,
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      AppBilingualName(
                        primary: '${detail.customerName} (${detail.customerCode})',
                        secondary: detail.customerNameSecondary,
                        primaryStyle: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                      ),
                      Text(
                        DateFormatter.formatDateTime(detail.issuedAt),
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                      ),
                      const SizedBox(height: AppSpacing.md),
                      AppKeyValueRow(label: l10n.paymentNumberLabel, value: detail.paymentNumber),
                      AppKeyValueRow(
                        label: l10n.methodShortLabel,
                        value: l10n.paymentOptionLabel(detail.paymentMethod),
                      ),
                      if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                        AppKeyValueRow(label: l10n.referenceNoLabel, value: detail.referenceNo!),
                      AppKeyValueRow(
                        label: l10n.amountShortLabel,
                        value: MoneyFormatter.formatMoney(
                          detail.amount,
                          scale: detail.currencyScale,
                          currency: detail.defaultCurrency,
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
                if (detail.allocatedInvoices.isEmpty)
                  AppEmptyState(
                    icon: Icons.link_off_outlined,
                    title: l10n.noAllocationsTitle,
                    message: l10n.noStaffAllocationsMessage,
                  )
                else
                  AppCard(
                    child: Column(
                      children: [
                        for (var i = 0; i < detail.allocatedInvoices.length; i++) ...[
                          if (i > 0) const Divider(height: AppSpacing.lg),
                          AppKeyValueRow(
                            label:
                                detail.allocatedInvoices[i].invoiceNumber ??
                                detail.allocatedInvoices[i].invoiceId,
                            value: MoneyFormatter.formatMoney(
                              detail.allocatedInvoices[i].allocatedAmount,
                              scale: detail.currencyScale,
                              currency: detail.defaultCurrency,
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
