import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/format/date_formatter.dart';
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

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalReceiptsProvider);
        await ref.read(portalReceiptsProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          receiptsAsync.when(
            loading: () => const AppLoadingState(message: 'Loading your payment receipts...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load receipts.',
              onRetry: () => ref.invalidate(portalReceiptsProvider),
            ),
            data: (receipts) {
              if (receipts.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.payments_outlined,
                  title: 'No Payment Receipts',
                  message: 'Official receipts for your payments will appear here.',
                );
              }
              return Column(
                children: [
                  for (final receipt in receipts) ...[
                    AppCard(
                      semanticLabel: 'View receipt ${receipt.receiptNumber}',
                      onTap: () => context.push('/portal/receipts/${receipt.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  receipt.receiptNumber,
                                  style: theme.textTheme.titleMedium,
                                ),
                              ),
                              AppStatusBadge.paymentStatus(receipt.paymentStatus),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${receipt.paymentMethod} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(label: 'Payment Ref', value: receipt.paymentNumber),
                          AppKeyValueRow(
                            label: 'Amount Paid',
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

    return Scaffold(
      appBar: AppBar(title: const Text('Official Receipt')),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => const AppLoadingState(message: 'Loading receipt detail...'),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load receipt detail.',
              onRetry: () => ref.invalidate(portalReceiptDetailProvider(receiptId)),
            ),
          ),
          data: (detail) => ListView(
            padding: const EdgeInsets.all(AppSpacing.lg),
            children: [
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Text(detail.receiptNumber, style: theme.textTheme.titleLarge),
                        ),
                        AppStatusBadge.paymentStatus(detail.paymentStatus),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      'Issued ${DateFormatter.formatDateTime(detail.issuedAt)}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    AppKeyValueRow(label: 'Payment Number', value: detail.paymentNumber),
                    AppKeyValueRow(label: 'Payment Method', value: detail.paymentMethod),
                    if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                      AppKeyValueRow(label: 'Reference No', value: detail.referenceNo!),
                    AppKeyValueRow(
                      label: 'Amount Received',
                      value: MoneyFormatter.formatMoney(
                        detail.amount,
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                    if (MoneyFormatter.isGreaterThanZero(detail.unallocatedAmount))
                      AppKeyValueRow(
                        label: 'Unallocated Credit',
                        value: MoneyFormatter.formatMoney(
                          detail.unallocatedAmount,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                    if (detail.notes != null && detail.notes!.trim().isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        'Notes: ${detail.notes}',
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              const AppSectionHeader(title: 'Allocated Invoices'),
              const SizedBox(height: AppSpacing.sm),
              if (detail.allocations.isEmpty)
                const AppEmptyState(
                  icon: Icons.link_off_outlined,
                  title: 'No Invoice Allocations',
                  message: 'This payment has not been applied to specific invoices.',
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
          ),
        ),
      ),
    );
  }
}
