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

const List<(String?, String)> _staffInvoiceFilters = <(String?, String)>[
  (null, 'All'),
  ('FINALIZED', 'Finalized'),
  ('MIGRATED', 'Migrated'),
  ('VOIDED', 'Voided'),
  ('DRAFT', 'Draft'),
];

class StaffInvoicesScreen extends ConsumerWidget {
  const StaffInvoicesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final activeStatus = ref.watch(staffInvoiceStatusFilterProvider);
    final invoicesAsync = ref.watch(staffInvoicesProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffInvoicesProvider);
        await ref.read(staffInvoicesProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final entry in _staffInvoiceFilters)
                FilterChip(
                  label: Text(entry.$2),
                  selected: activeStatus == entry.$1,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) {
                    ref.read(staffInvoiceStatusFilterProvider.notifier).setStatus(entry.$1);
                  },
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          invoicesAsync.when(
            loading: () => const AppLoadingState(message: 'Loading tenant invoices...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load invoices.',
              onRetry: () => ref.invalidate(staffInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'No Invoices Found',
                  message: 'Issued or migrated invoices matching this filter will appear here.',
                );
              }
              return Column(
                children: [
                  for (final invoice in invoices) ...[
                    AppCard(
                      semanticLabel: 'Open invoice ${invoice.displayNumber}',
                      onTap: () => context.push('/staff/invoices/${invoice.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            children: [
                              Expanded(
                                child: Text(
                                  invoice.displayNumber,
                                  style: theme.textTheme.titleMedium,
                                ),
                              ),
                              AppStatusBadge.invoiceStatus(invoice.status),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${invoice.customerName} (${invoice.customerCode}) • ${invoice.branchCode}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          Text(
                            DateFormatter.formatDateTime(invoice.issuedAt),
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: 'Grand Total',
                            value: MoneyFormatter.formatMoney(
                              invoice.grandTotal,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount))
                            AppKeyValueRow(
                              label: 'Outstanding Due',
                              value: MoneyFormatter.formatMoney(
                                invoice.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.bodyStrong(colors.danger),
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

class StaffInvoiceDetailScreen extends ConsumerWidget {
  const StaffInvoiceDetailScreen({super.key, required this.invoiceId});

  final String invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detailAsync = ref.watch(staffInvoiceDetailProvider(invoiceId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Staff Invoice Detail')),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => const AppLoadingState(message: 'Loading invoice...'),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load invoice detail.',
              onRetry: () => ref.invalidate(staffInvoiceDetailProvider(invoiceId)),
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
                          child: Text(detail.displayNumber, style: theme.textTheme.titleLarge),
                        ),
                        AppStatusBadge.invoiceStatus(detail.status),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      '${detail.customerName} (${detail.customerCode}) • ${detail.branchName}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                    ),
                    Text(
                      'Issued ${DateFormatter.formatDateTime(detail.issuedAt)}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textMuted),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    AppKeyValueRow(
                      label: 'Subtotal',
                      value: MoneyFormatter.formatMoney(
                        detail.subtotal,
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                    if (MoneyFormatter.isGreaterThanZero(detail.discountTotal))
                      AppKeyValueRow(
                        label: 'Discount',
                        value: MoneyFormatter.formatMoney(
                          detail.discountTotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                    if (MoneyFormatter.isGreaterThanZero(detail.taxTotal))
                      AppKeyValueRow(
                        label: 'Tax',
                        value: MoneyFormatter.formatMoney(
                          detail.taxTotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                    AppKeyValueRow(
                      label: 'Grand Total',
                      value: MoneyFormatter.formatMoney(
                        detail.grandTotal,
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                    AppKeyValueRow(
                      label: 'Paid Total',
                      value: MoneyFormatter.formatMoney(
                        detail.paidTotal,
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                    AppKeyValueRow(
                      label: 'Outstanding Due',
                      value: MoneyFormatter.formatMoney(
                        detail.outstandingAmount,
                        scale: scale,
                        currency: currency,
                      ),
                      valueStyle: AppTypography.bodyStrong(
                        MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                            ? colors.danger
                            : colors.success,
                      ),
                    ),
                    if (detail.voidReason != null && detail.voidReason!.trim().isNotEmpty) ...[
                      const SizedBox(height: AppSpacing.sm),
                      Text(
                        'Void Reason: ${detail.voidReason}',
                        style: theme.textTheme.bodySmall?.copyWith(color: colors.danger),
                      ),
                    ],
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.xl),
              const AppSectionHeader(title: 'Line Items'),
              const SizedBox(height: AppSpacing.sm),
              if (detail.items.isEmpty)
                const AppEmptyState(
                  icon: Icons.list_alt_outlined,
                  title: 'No Itemized Lines',
                  message: 'No item breakdown stored for this invoice.',
                )
              else
                AppCard(
                  child: Column(
                    children: [
                      for (var i = 0; i < detail.items.length; i++) ...[
                        if (i > 0) const Divider(height: AppSpacing.lg),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              detail.items[i].descriptionSnapshot,
                              style: theme.textTheme.titleSmall,
                            ),
                            const SizedBox(height: AppSpacing.xs),
                            AppKeyValueRow(
                              label:
                                  '${MoneyFormatter.formatDecimalCompact(detail.items[i].quantity)} ${detail.items[i].unitCode} × ${MoneyFormatter.formatMoney(detail.items[i].actualUnitPrice, scale: scale, currency: currency)}',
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
            ],
          ),
        ),
      ),
    );
  }
}
