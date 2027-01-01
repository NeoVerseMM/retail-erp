import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/pos_models.dart';
import 'pos_controller.dart';

/// Full-page opaque Material 3 **Offline Outbox** queue screen (`/pos/outbox`).
///
/// Displays pending/failed offline sales queued for idempotent cloud replay,
/// manual **Sync Now** trigger, and synced counter receipt reprint history.
class PosOfflineOutboxScreen extends ConsumerWidget {
  const PosOfflineOutboxScreen({super.key});

  @override
  Widget build(BuildContext context, WidgetRef ref) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final responsive = context.velaResponsive;
    final session = ref.watch(staffAuthControllerProvider).asData?.value;
    final workspace = ref.watch(posWorkspaceControllerProvider);
    final controller = ref.read(posWorkspaceControllerProvider.notifier);
    final prefs = ref.watch(posPreferencesProvider);
    final isMy = prefs.locale == AppLocaleCode.my;

    if (session == null || !session.isStaff) {
      return Scaffold(
        key: const ValueKey<String>('pos-outbox-screen'),
        backgroundColor: colors.canvas,
        body: const Center(child: VelaLoadingIndicator()),
      );
    }

    final hasPending = workspace.pendingOutboxCount > 0;
    final syncedCount = workspace.outbox.length - workspace.pendingOutboxCount;
    final startColor = hasPending ? colors.primary : colors.heroSettledStart;
    final endColor = hasPending ? colors.primaryDeep : colors.heroSettledEnd;

    Future<void> handleManualSync() async {
      final synced = await controller.syncPendingOutbox();
      if (!context.mounted) return;
      VelaToast.show(
        context,
        title: synced > 0
            ? (isMy ? 'စင့်ခ်လုပ်ပြီးပါပြီ' : 'Outbox synced')
            : (isMy ? 'စင့်ခ်လုပ်ရန် မရှိသေးပါ' : 'No sales synced'),
        description: synced > 0
            ? (isMy
                  ? 'အော့ဖ်လိုင်းအရောင်း $synced ခုကို ဆာဗာသို့ ပို့ပြီးပါပြီ။'
                  : 'Synced $synced offline sale(s) to cloud.')
            : (workspace.lastStatusMessage ??
                  (isMy ? 'အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပါ။' : 'Check connection and try again.')),
        tone: synced > 0 ? VelaStatusTone.success : VelaStatusTone.info,
        isMyanmar: isMy,
      );
    }

    return Scaffold(
      key: const ValueKey<String>('pos-outbox-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        toolbarHeight: isMy ? 54 : 50,
        title: Text(
          isMy ? 'အော့ဖ်လိုင်း အရောင်းတန်းစီ' : 'Offline Outbox',
          style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
        ),
        actions: <Widget>[
          IconButton(
            key: const ValueKey<String>('pos-outbox-appbar-sync-button'),
            tooltip: isMy ? 'ယခု စင့်ခ်လုပ်မည်' : 'Sync pending outbox',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: workspace.isSyncingOutbox || !hasPending
                ? null
                : () => unawaited(handleManualSync()),
            icon: workspace.isSyncingOutbox
                ? SizedBox(
                    width: 18,
                    height: 18,
                    child: CircularProgressIndicator(strokeWidth: 2, color: colors.accent),
                  )
                : Icon(
                    Icons.cloud_sync_rounded,
                    color: hasPending ? colors.accent : colors.textMuted,
                  ),
          ),
          const SizedBox(width: AppSpacing.xs),
        ],
      ),
      body: SafeArea(
        top: false,
        child: ListView(
          padding: EdgeInsets.zero,
          children: <Widget>[
            VelaResponsiveContainer(
              maxWidth: VelaConstants.maxShellContentWidth,
              padding: EdgeInsets.fromLTRB(
                responsive.pagePadding,
                AppSpacing.sm + 2,
                responsive.pagePadding,
                MediaQuery.paddingOf(context).bottom + AppSpacing.xxl,
              ),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: <Widget>[
                  DecoratedBox(
                    decoration: BoxDecoration(
                      color: highContrast ? startColor : null,
                      gradient: highContrast
                          ? null
                          : LinearGradient(
                              begin: Alignment.topLeft,
                              end: Alignment.bottomRight,
                              colors: <Color>[startColor, endColor],
                            ),
                      borderRadius: BorderRadius.circular(AppRadius.dialog),
                      boxShadow: highContrast
                          ? null
                          : <BoxShadow>[
                              BoxShadow(
                                color: startColor.withValues(alpha: 0.22),
                                blurRadius: 18,
                                offset: const Offset(0, 6),
                              ),
                            ],
                    ),
                    child: Padding(
                      padding: const EdgeInsets.all(AppSpacing.lg),
                      child: Row(
                        children: <Widget>[
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(
                                  isMy ? 'အော့ဖ်လိုင်း အရောင်းတန်းစီ' : 'Offline Sync Outbox',
                                  style: AppTypography.label(colors.heroMuted, myanmar: isMy),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  hasPending
                                      ? '${workspace.pendingOutboxCount} ${isMy ? 'စင့်ခ်ရန်ကျန်' : 'Pending'}'
                                      : (isMy ? 'အားလုံး စင့်ခ်ပြီး' : 'All Synced'),
                                  style: AppTypography.pageTitle(
                                    colors.onPrimary,
                                    myanmar: isMy,
                                  ).copyWith(fontSize: responsive.fontSize(22, min: 19, max: 26)),
                                ),
                                const SizedBox(height: 2),
                                Text(
                                  '$syncedCount ${isMy ? 'စင့်ခ်ပြီး' : 'synced'} · ${workspace.outbox.length} ${isMy ? 'စုစုပေါင်း' : 'total receipts'}',
                                  style: AppTypography.caption(colors.heroMuted, myanmar: isMy),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.md),
                          FilledButton.icon(
                            key: const ValueKey<String>('pos-sync-outbox-button'),
                            onPressed: workspace.isSyncingOutbox || !hasPending
                                ? null
                                : () => unawaited(handleManualSync()),
                            style: FilledButton.styleFrom(
                              minimumSize: const Size(120, AppTouchTarget.minSize),
                              backgroundColor: colors.onPrimary,
                              foregroundColor: startColor,
                              disabledBackgroundColor: colors.onPrimary.withValues(alpha: 0.24),
                              disabledForegroundColor: colors.onPrimary.withValues(alpha: 0.72),
                              shape: AppRadius.pillShape,
                              elevation: 0,
                            ),
                            icon: workspace.isSyncingOutbox
                                ? SizedBox(
                                    width: 16,
                                    height: 16,
                                    child: CircularProgressIndicator(
                                      strokeWidth: 2,
                                      color: startColor,
                                    ),
                                  )
                                : const Icon(Icons.cloud_upload_rounded, size: 18),
                            label: Text(isMy ? 'စင့်ခ်လုပ်' : 'Sync Now'),
                          ),
                        ],
                      ),
                    ),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (workspace.outbox.isEmpty)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxl),
                      child: VelaEmptyState(
                        icon: Icons.cloud_done_outlined,
                        title: isMy ? 'အရောင်းမှတ်တမ်း မရှိသေးပါ' : 'No counter receipts yet',
                        subtitle: isMy
                            ? 'အော့ဖ်လိုင်းနှင့် ကောင်တာအရောင်း ဘောင်ချာများ ဤနေရာတွင် ပေါ်လာပါမည်။'
                            : 'Queued offline sales and synced counter receipts appear here.',
                        isMyanmar: isMy,
                      ),
                    )
                  else
                    for (final sale in workspace.outbox) ...<Widget>[
                      _OutboxReceiptCard(
                        sale: sale,
                        currency: session.defaultCurrency,
                        scale: session.currencyScale,
                        isMy: isMy,
                        onPrint: () async {
                          final res = await controller.printReceipt(sale);
                          if (context.mounted) {
                            VelaToast.show(
                              context,
                              title: res.ok
                                  ? (isMy ? 'ပရင့်ထုတ်ပြီး' : 'Receipt sent')
                                  : (isMy ? 'ပရင့်မအောင်မြင်ပါ' : 'Print failed'),
                              description: res.message,
                              tone: res.ok ? VelaStatusTone.success : VelaStatusTone.warning,
                              isMyanmar: isMy,
                            );
                          }
                        },
                      ),
                      const SizedBox(height: AppSpacing.sm),
                    ],
                ],
              ),
            ),
          ],
        ),
      ),
    );
  }
}

class _OutboxReceiptCard extends StatelessWidget {
  const _OutboxReceiptCard({
    required this.sale,
    required this.currency,
    required this.scale,
    required this.isMy,
    required this.onPrint,
  });

  final OfflineQueuedSale sale;
  final String currency;
  final int scale;
  final bool isMy;
  final Future<void> Function() onPrint;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (statusLabel, statusIcon, statusTone) = switch (sale.status) {
      OfflineSaleStatus.synced => (
        isMy ? 'စင့်ခ်ပြီး' : 'Synced',
        Icons.check_circle_rounded,
        VelaStatusTone.success,
      ),
      OfflineSaleStatus.pending => (
        isMy ? 'စောင့်ဆိုင်းဆဲ' : 'Pending',
        Icons.schedule_rounded,
        VelaStatusTone.warning,
      ),
      OfflineSaleStatus.failed => (
        isMy ? 'ပြန်စမ်းရန်' : 'Retry',
        Icons.error_rounded,
        VelaStatusTone.danger,
      ),
    };

    return VelaCard(
      padding: const EdgeInsets.all(AppSpacing.md),
      child: Column(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Row(
            crossAxisAlignment: CrossAxisAlignment.center,
            children: <Widget>[
              Expanded(
                child: Text(
                  sale.syncedInvoiceNumber ?? sale.offlineReceiptNumber,
                  maxLines: 1,
                  softWrap: false,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.bodyStrong(colors.textPrimary),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              VelaStatusBadge(
                label: statusLabel,
                icon: statusIcon,
                tone: statusTone,
                compact: true,
                isMyanmar: isMy,
              ),
            ],
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            '${sale.customerName} · ${DateFormatter.formatDateTime(sale.soldAtIso)} · ${sale.paymentMethod.label} · ${sale.lines.length} line(s)',
            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
          ),
          if (sale.syncedInvoiceNumber != null)
            Text(
              'Offline ref: ${sale.offlineReceiptNumber}',
              style: AppTypography.caption(colors.textMuted),
            ),
          if (sale.lastError != null && sale.status != OfflineSaleStatus.synced)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: VelaAlert(
                title: isMy ? 'စင့်ခ်မအောင်မြင်ပါ' : 'Sync failed',
                description: sale.lastError!,
                tone: VelaStatusTone.danger,
                isMyanmar: isMy,
              ),
            ),
          const SizedBox(height: AppSpacing.sm + 2),
          Row(
            children: <Widget>[
              Expanded(
                child: FittedBox(
                  fit: BoxFit.scaleDown,
                  alignment: AlignmentDirectional.centerStart,
                  child: Text(
                    MoneyFormatter.formatMoney(sale.grandTotal, scale: scale, currency: currency),
                    style: AppTypography.sectionTitle(colors.primary)
                        .copyWith(fontFeatures: AppTypography.tabularFeatures),
                  ),
                ),
              ),
              const SizedBox(width: AppSpacing.sm),
              VelaButton(
                key: ValueKey<String>('pos-reprint-${sale.offlineReceiptNumber}'),
                label: isMy ? 'ပရင့်' : 'Print',
                icon: Icons.print_rounded,
                variant: VelaButtonVariant.secondary,
                size: VelaButtonSize.compact,
                isMyanmar: isMy,
                onPressed: () => unawaited(onPrint()),
              ),
            ],
          ),
        ],
      ),
    );
  }
}
