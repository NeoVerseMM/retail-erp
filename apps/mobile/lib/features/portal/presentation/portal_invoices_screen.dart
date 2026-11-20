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

class PortalInvoicesScreen extends ConsumerWidget {
  const PortalInvoicesScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final activeFilter = ref.watch(portalInvoiceFilterProvider);
    final invoicesAsync = ref.watch(portalInvoicesProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalInvoicesProvider);
        await ref.read(portalInvoicesProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          Wrap(
            spacing: AppSpacing.sm,
            runSpacing: AppSpacing.sm,
            children: [
              for (final filter in PortalInvoiceFilter.values)
                FilterChip(
                  label: Text(filter.label),
                  selected: activeFilter == filter,
                  materialTapTargetSize: MaterialTapTargetSize.padded,
                  onSelected: (_) {
                    ref.read(portalInvoiceFilterProvider.notifier).setFilter(filter);
                  },
                ),
            ],
          ),
          const SizedBox(height: AppSpacing.md),
          invoicesAsync.when(
            loading: () => const AppLoadingState(message: 'Loading your invoices...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load invoices.',
              onRetry: () => ref.invalidate(portalInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: 'No Matching Invoices',
                  message: activeFilter == PortalInvoiceFilter.all
                      ? 'You have no invoices yet.'
                      : 'No ${activeFilter.label.toLowerCase()} invoices were found.',
                );
              }
              return Column(
                children: [
                  for (final invoice in invoices) ...[
                    AppCard(
                      semanticLabel: 'View invoice ${invoice.displayNumber}',
                      onTap: () => context.push('/portal/invoices/${invoice.id}'),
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
                            'Issued ${DateFormatter.formatDate(invoice.issuedAt)} • ${invoice.sourceType}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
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
                          AppKeyValueRow(
                            label: 'Paid',
                            value: MoneyFormatter.formatMoney(
                              invoice.paidTotal,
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

class PortalInvoiceDetailScreen extends ConsumerWidget {
  const PortalInvoiceDetailScreen({super.key, required this.invoiceId});

  final String invoiceId;

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final detailAsync = ref.watch(portalInvoiceDetailProvider(invoiceId));
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final theme = Theme.of(context);

    return Scaffold(
      appBar: AppBar(title: const Text('Invoice Detail')),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => const AppLoadingState(message: 'Loading invoice details...'),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load invoice detail.',
              onRetry: () => ref.invalidate(portalInvoiceDetailProvider(invoiceId)),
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
                      'Issued ${DateFormatter.formatDateTime(detail.issuedAt)}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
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
              const AppSectionHeader(title: 'Line Items'),
              const SizedBox(height: AppSpacing.sm),
              if (detail.items.isEmpty)
                const AppEmptyState(
                  icon: Icons.list_alt_outlined,
                  title: 'No Itemized Lines',
                  message: 'Historical migrated invoices may carry only summary totals.',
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
                                  '${MoneyFormatter.formatDecimalCompact(detail.items[i].quantity)} × ${MoneyFormatter.formatMoney(detail.items[i].unitPrice, scale: scale, currency: currency)}',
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
                const SizedBox(height: AppSpacing.xl),
                const AppSectionHeader(title: 'Payment History'),
                const SizedBox(height: AppSpacing.sm),
                AppCard(
                  child: Column(
                    children: [
                      for (var i = 0; i < detail.allocations.length; i++) ...[
                        if (i > 0) const Divider(height: AppSpacing.lg),
                        AppKeyValueRow(
                          label:
                              '${detail.allocations[i].paymentNumber} (${detail.allocations[i].paymentMethod}) • ${DateFormatter.formatDate(detail.allocations[i].paidAt)}',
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
    );
  }
}
