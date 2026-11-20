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

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffReceiptsProvider);
        await ref.read(staffReceiptsProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          receiptsAsync.when(
            loading: () => const AppLoadingState(message: 'Loading issued receipts...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load receipts.',
              onRetry: () => ref.invalidate(staffReceiptsProvider),
            ),
            data: (receipts) {
              if (receipts.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.payments_outlined,
                  title: 'No Receipts Yet',
                  message: 'Issued customer payment receipts appear here.',
                );
              }
              return Column(
                children: [
                  for (final receipt in receipts) ...[
                    AppCard(
                      semanticLabel: 'Open receipt ${receipt.receiptNumber}',
                      onTap: () => context.push('/staff/receipts/${receipt.id}'),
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
                            '${receipt.customerName} (${receipt.customerCode}) • ${receipt.branchCode}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          Text(
                            '${receipt.paymentMethod} • ${DateFormatter.formatDateTime(receipt.issuedAt)}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: 'Amount Received',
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
    final colors = context.appColors;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Staff Receipt Detail')),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => const AppLoadingState(message: 'Loading receipt...'),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load receipt detail.',
              onRetry: () => ref.invalidate(staffReceiptDetailProvider(receiptId)),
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
                      '${detail.tenantName} • ${detail.branchName}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                    ),
                    Text(
                      '${detail.customerName} (${detail.customerCode}) • ${DateFormatter.formatDateTime(detail.issuedAt)}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    AppKeyValueRow(label: 'Payment Number', value: detail.paymentNumber),
                    AppKeyValueRow(label: 'Method', value: detail.paymentMethod),
                    if (detail.referenceNo != null && detail.referenceNo!.isNotEmpty)
                      AppKeyValueRow(label: 'Reference No', value: detail.referenceNo!),
                    AppKeyValueRow(
                      label: 'Amount',
                      value: MoneyFormatter.formatMoney(
                        detail.amount,
                        scale: detail.currencyScale,
                        currency: detail.defaultCurrency,
                      ),
                    ),
                    if (detail.notes != null && detail.notes!.trim().isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        'Notes: ${detail.notes}',
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                      ),
                    ],
                    if (detail.footerNote != null && detail.footerNote!.trim().isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.xs),
                      Text(
                        detail.footerNote!,
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              const AppSectionHeader(title: 'Allocated Invoices'),
              const SizedBox(height: AppSpacing.sm),
              if (detail.allocatedInvoices.isEmpty)
                const AppEmptyState(
                  icon: Icons.link_off_outlined,
                  title: 'No Allocations',
                  message: 'No invoice allocations recorded for this receipt.',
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
          ),
        ),
      ),
    );
  }
}
