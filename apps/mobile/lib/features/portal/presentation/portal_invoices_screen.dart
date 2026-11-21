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
    final l10n = context.l10n;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(portalInvoicesProvider);
        await ref.read(portalInvoicesProvider.future);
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
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var i = 0; i < PortalInvoiceFilter.values.length; i++) ...[
                  if (i > 0) const SizedBox(width: AppSpacing.sm),
                  FilterChip(
                    label: Text(PortalInvoiceFilter.values[i].localizedLabel(l10n)),
                    selected: activeFilter == PortalInvoiceFilter.values[i],
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: (_) {
                      ref
                          .read(portalInvoiceFilterProvider.notifier)
                          .setFilter(PortalInvoiceFilter.values[i]);
                    },
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          invoicesAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingYourInvoices),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInvoices,
              onRetry: () => ref.invalidate(portalInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: l10n.noMatchingInvoicesTitle,
                  message: activeFilter == PortalInvoiceFilter.all
                      ? l10n.noInvoicesYetMessage
                      : l10n.noFilteredInvoicesMessage,
                );
              }
              return Column(
                children: [
                  for (final invoice in invoices) ...[
                    AppCard(
                      semanticLabel: '${l10n.portalNavInvoices} ${invoice.displayNumber}',
                      onTap: () => context.push('/portal/invoices/${invoice.id}'),
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          AppResponsiveHeader(
                            rowCrossAxisAlignment: CrossAxisAlignment.center,
                            leading: Text(
                              invoice.displayNumber,
                              style: theme.textTheme.titleMedium,
                            ),
                            trailing: AppStatusBadge.invoiceStatus(invoice.status),
                          ),
                          const SizedBox(height: AppSpacing.xs),
                          Text(
                            '${l10n.issuedLabel} ${DateFormatter.formatDate(invoice.issuedAt)} • ${invoice.sourceType}',
                            style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: l10n.grandTotalLabel,
                            value: MoneyFormatter.formatMoney(
                              invoice.grandTotal,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          AppKeyValueRow(
                            label: l10n.paidLabel,
                            value: MoneyFormatter.formatMoney(
                              invoice.paidTotal,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          if (MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount))
                            AppKeyValueRow(
                              label: l10n.outstandingDueLabel,
                              value: MoneyFormatter.formatMoney(
                                invoice.outstandingAmount,
                                scale: scale,
                                currency: currency,
                              ),
                              valueStyle: AppTypography.bodyStrong(
                                colors.danger,
                                myanmar: context.isMyanmarLocale,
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
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.invoiceDetailTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingInvoiceDetails),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInvoiceDetail,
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
                    AppResponsiveHeader(
                      rowCrossAxisAlignment: CrossAxisAlignment.center,
                      leading: Text(detail.displayNumber, style: theme.textTheme.titleLarge),
                      trailing: AppStatusBadge.invoiceStatus(detail.status),
                    ),
                    if (tenant != null) ...[
                      const SizedBox(height: AppSpacing.xs),
                      AppBilingualName(
                        primary: tenant.name,
                        secondary: tenant.nameSecondary,
                        primaryStyle: theme.textTheme.bodyMedium?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                    ],
                    const SizedBox(height: AppSpacing.xs),
                    Text(
                      '${l10n.issuedLabel} ${DateFormatter.formatDateTime(detail.issuedAt)}',
                      style: theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary),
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
                          theme.textTheme.bodySmall?.copyWith(color: colors.textSecondary) ??
                              AppTypography.caption(colors.textSecondary, myanmar: true),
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
                  child: Column(
                    children: [
                      for (var i = 0; i < detail.items.length; i++) ...[
                        if (i > 0) const Divider(height: AppSpacing.lg),
                        Column(
                          crossAxisAlignment: CrossAxisAlignment.start,
                          children: [
                            Text(
                              detail.items[i].descriptionSnapshot,
                              style: AppTypography.withMyanmarSafety(
                                theme.textTheme.titleSmall ??
                                    AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                              ),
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
                AppSectionHeader(title: l10n.paymentHistoryTitle),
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
