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

const List<String?> _staffInvoiceFilterStatuses = <String?>[
  null,
  'FINALIZED',
  'MIGRATED',
  'VOIDED',
  'DRAFT',
];

class StaffInvoicesScreen extends ConsumerWidget {
  const StaffInvoicesScreen({super.key});

  String _filterLabel(AppL10n l10n, String? status) => switch (status) {
    null => l10n.filterAll,
    'FINALIZED' => l10n.filterFinalized,
    'MIGRATED' => l10n.filterMigrated,
    'VOIDED' => l10n.filterVoided,
    'DRAFT' => l10n.filterDraft,
    _ => status,
  };

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final activeStatus = ref.watch(staffInvoiceStatusFilterProvider);
    final invoicesAsync = ref.watch(staffInvoicesProvider);
    final tenant = ref.watch(authControllerProvider).asData?.value?.tenant;
    final currency = tenant?.defaultCurrency ?? 'MMK';
    final scale = tenant?.currencyScale ?? 0;
    final colors = context.appColors;
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffInvoicesProvider);
        await ref.read(staffInvoicesProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.md,
          AppSpacing.sm,
          AppSpacing.md,
          AppSpacing.md,
        ),
        children: [
          SingleChildScrollView(
            scrollDirection: Axis.horizontal,
            child: Row(
              children: [
                for (var i = 0; i < _staffInvoiceFilterStatuses.length; i++) ...[
                  if (i > 0) const SizedBox(width: 6),
                  FilterChip(
                    label: Text(_filterLabel(l10n, _staffInvoiceFilterStatuses[i])),
                    selected: activeStatus == _staffInvoiceFilterStatuses[i],
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: (_) {
                      ref
                          .read(staffInvoiceStatusFilterProvider.notifier)
                          .setStatus(_staffInvoiceFilterStatuses[i]);
                    },
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: 8),
          invoicesAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingTenantInvoices),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInvoices,
              onRetry: () => ref.invalidate(staffInvoicesProvider),
            ),
            data: (invoices) {
              if (invoices.isEmpty) {
                return AppEmptyState(
                  icon: Icons.receipt_long_outlined,
                  title: l10n.noStaffInvoicesTitle,
                  message: l10n.noStaffInvoicesMessage,
                );
              }
              return Column(
                children: [
                  for (final invoice in invoices) ...[
                    Builder(
                      builder: (context) {
                        final hasDue = MoneyFormatter.isGreaterThanZero(invoice.outstandingAmount);
                        return AppCard(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          accentStripeColor: hasDue ? colors.danger : null,
                          semanticLabel: '${l10n.staffNavInvoices} ${invoice.displayNumber}',
                          onTap: () => context.push('/staff/invoices/${invoice.id}'),
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              AppResponsiveHeader(
                                rowCrossAxisAlignment: CrossAxisAlignment.center,
                                leading: Text(
                                  invoice.displayNumber,
                                  style: AppTypography.bodyStrong(
                                    colors.textPrimary,
                                    myanmar: isMyanmar,
                                  ),
                                ),
                                trailing: AppMoneyText(
                                  amount: invoice.grandTotal,
                                  currency: currency,
                                  scale: scale,
                                  style: AppTypography.sectionTitle(
                                    colors.textPrimary,
                                    myanmar: isMyanmar,
                                  ).copyWith(fontWeight: FontWeight.w700),
                                ),
                              ),
                              const SizedBox(height: 4),
                              AppResponsiveHeader(
                                rowCrossAxisAlignment: CrossAxisAlignment.end,
                                leading: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    AppBilingualName(
                                      primary: '${invoice.customerName} (${invoice.customerCode})',
                                      secondary: invoice.customerNameSecondary,
                                      primaryStyle: AppTypography.caption(
                                        colors.textSecondary,
                                        myanmar: true,
                                      ),
                                      secondaryStyle: AppTypography.caption(
                                        colors.textMuted,
                                        myanmar: true,
                                      ),
                                      primaryMaxLines: isLargeText ? null : 1,
                                      secondaryMaxLines: isLargeText ? null : 1,
                                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                                    ),
                                    const SizedBox(height: 1),
                                    Text(
                                      '${formatInlineBilingual(invoice.branchName, invoice.branchNameSecondary)} (${invoice.branchCode}) • ${DateFormatter.formatDateTime(invoice.issuedAt)}',
                                      maxLines: isLargeText ? null : 1,
                                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                                      style: AppTypography.withMyanmarSafety(
                                        AppTypography.caption(
                                          colors.textMuted,
                                          myanmar: true,
                                        ).copyWith(fontSize: 11),
                                      ),
                                    ),
                                  ],
                                ),
                                trailing: Column(
                                  crossAxisAlignment: isLargeText
                                      ? CrossAxisAlignment.start
                                      : CrossAxisAlignment.end,
                                  mainAxisSize: MainAxisSize.min,
                                  children: [
                                    AppStatusBadge.invoiceStatus(invoice.status),
                                    if (hasDue) ...[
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
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 6),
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
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    return Scaffold(
      appBar: AppBar(title: Text(l10n.staffInvoiceDetailTitle)),
      body: SafeArea(
        child: detailAsync.when(
          loading: () => AppLoadingState(message: l10n.loadingInvoice),
          error: (err, _) => Padding(
            padding: const EdgeInsets.all(AppSpacing.lg),
            child: AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInvoiceDetail,
              onRetry: () => ref.invalidate(staffInvoiceDetailProvider(invoiceId)),
            ),
          ),
          data: (detail) => SelectionArea(
            child: ListView(
              padding: const EdgeInsets.all(AppSpacing.md),
              children: [
                AppCard(
                  accentStripeColor: MoneyFormatter.isGreaterThanZero(detail.outstandingAmount)
                      ? colors.danger
                      : colors.success,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: [
                      AppResponsiveHeader(
                        rowCrossAxisAlignment: CrossAxisAlignment.center,
                        leading: Text(detail.displayNumber, style: theme.textTheme.titleLarge),
                        trailing: AppStatusBadge.invoiceStatus(detail.status),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      AppMoneyText(
                        amount: detail.grandTotal,
                        currency: currency,
                        scale: scale,
                        style: AppTypography.displayHero(colors.accent, myanmar: isMyanmar),
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      AppBilingualName(
                        primary: '${detail.customerName} (${detail.customerCode})',
                        secondary: detail.customerNameSecondary,
                        primaryStyle: theme.textTheme.bodySmall?.copyWith(
                          color: colors.textSecondary,
                        ),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${formatInlineBilingual(detail.branchName, detail.branchNameSecondary)} • ${l10n.issuedLabel} ${DateFormatter.formatDateTime(detail.issuedAt)}',
                        style: AppTypography.withMyanmarSafety(
                          theme.textTheme.bodySmall?.copyWith(color: colors.textMuted) ??
                              AppTypography.caption(colors.textMuted, myanmar: true),
                        ),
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
                      if (detail.voidReason != null && detail.voidReason!.trim().isNotEmpty) ...[
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          '${l10n.voidReasonPrefix}: ${detail.voidReason}',
                          style: AppTypography.withMyanmarSafety(
                            theme.textTheme.bodySmall?.copyWith(color: colors.danger) ??
                                AppTypography.caption(colors.danger, myanmar: true),
                          ),
                        ),
                      ],
                    ],
                  ),
                ),
                const SizedBox(height: AppSpacing.md),
                AppSectionHeader(title: l10n.lineItemsTitle),
                const SizedBox(height: 6),
                if (detail.items.isEmpty)
                  AppEmptyState(
                    icon: Icons.list_alt_outlined,
                    title: l10n.noItemizedLinesTitle,
                    message: l10n.noStaffLinesMessage,
                  )
                else
                  AppCard(
                    child: Column(
                      children: [
                        for (var i = 0; i < detail.items.length; i++) ...[
                          if (i > 0) const Divider(height: 14),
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
      ),
    );
  }
}
