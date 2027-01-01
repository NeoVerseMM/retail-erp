import 'dart:async';

import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/preferences/pos_preferences_controller.dart';
import '../../auth/presentation/staff_auth_controller.dart';
import '../domain/pos_models.dart';
import 'pos_controller.dart';

enum _OutboxTabSection { syncQueue, receiptArchive }

enum _OutboxStatusFilter { all, pending, oversoldReview, synced, failed }

/// Full-page opaque Material 3 **Offline Outbox & Receipt Archive** screen (`/pos/outbox`).
///
/// Features two clean modes (`ADR-0023` / `ADR-0027`, zero `BackdropFilter`):
/// 1. **Sync Queue**: Displays pending/failed/oversold/synced offline sales,
///    live `X / N` batch sync progress, status filter chips, one-tap manual
///    **Sync Now** / **Retry Failed**, and Oversold Review alerts.
/// 2. **Receipt Archive (Offline)**: Searches local SQLite `receipt_archive`
///    (last 30 days / up to 500 receipts, 100% offline) with one-tap ESC/POS
///    thermal reprint.
class PosOfflineOutboxScreen extends ConsumerStatefulWidget {
  const PosOfflineOutboxScreen({super.key});

  @override
  ConsumerState<PosOfflineOutboxScreen> createState() => _PosOfflineOutboxScreenState();
}

class _PosOfflineOutboxScreenState extends ConsumerState<PosOfflineOutboxScreen> {
  _OutboxTabSection _section = _OutboxTabSection.syncQueue;
  _OutboxStatusFilter _statusFilter = _OutboxStatusFilter.all;
  final TextEditingController _archiveSearchController = TextEditingController();
  String _archiveQuery = '';
  List<OfflineQueuedSale>? _archiveSearchResults;
  int _archiveSearchSeq = 0;

  @override
  void dispose() {
    _archiveSearchController.dispose();
    super.dispose();
  }

  Future<void> _runArchiveSearch(String query) async {
    final trimmed = query.trim();
    final seq = ++_archiveSearchSeq;
    setState(() {
      _archiveQuery = query;
      if (trimmed.isEmpty) {
        _archiveSearchResults = null;
      }
    });
    if (trimmed.isEmpty) return;

    final results = await ref
        .read(posWorkspaceControllerProvider.notifier)
        .searchReceiptArchive(trimmed);
    if (!mounted || seq != _archiveSearchSeq) return;
    setState(() {
      _archiveSearchResults = results;
    });
  }

  Future<void> _handlePrintReceipt(OfflineQueuedSale sale, {required bool isMy}) async {
    final res = await ref.read(posWorkspaceControllerProvider.notifier).printReceipt(sale);
    if (!mounted) return;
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

  @override
  Widget build(BuildContext context) {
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
    final pendingOnlyCount = workspace.outbox
        .where((s) => s.status == OfflineSaleStatus.pending)
        .length;
    final failedCount = workspace.outbox.where((s) => s.status == OfflineSaleStatus.failed).length;
    final oversoldCount = workspace.oversoldReviewCount;
    final syncedCount = workspace.outbox.where((s) => s.status == OfflineSaleStatus.synced).length;
    final hasOnlyFailedPending = pendingOnlyCount == 0 && failedCount > 0;

    final startColor = hasPending ? colors.primary : colors.heroSettledStart;
    final endColor = hasPending ? colors.primaryDeep : colors.heroSettledEnd;

    Future<void> handleManualSync() async {
      final synced = await controller.syncPendingOutbox(refreshInventoryAfterSync: true);
      if (!context.mounted) return;
      final latest = ref.read(posWorkspaceControllerProvider);
      VelaToast.show(
        context,
        title: synced > 0
            ? (isMy ? 'စင့်ခ်လုပ်ပြီးပါပြီ' : 'Outbox synced')
            : (isMy ? 'စင့်ခ်လုပ်ရန် မရှိသေးပါ' : 'No sales synced'),
        description:
            latest.lastStatusMessage ??
            (synced > 0
                ? (isMy
                      ? 'အော့ဖ်လိုင်းအရောင်း $synced ခုကို ဆာဗာသို့ ပို့ပြီးပါပြီ။'
                      : 'Synced $synced offline sale(s) to cloud.')
                : (isMy ? 'အင်တာနက် ချိတ်ဆက်မှုကို စစ်ဆေးပါ။' : 'Check connection and try again.')),
        tone: synced > 0
            ? (latest.oversoldReviewCount > 0 ? VelaStatusTone.warning : VelaStatusTone.success)
            : VelaStatusTone.info,
        isMyanmar: isMy,
      );
    }

    final filteredOutbox = workspace.outbox
        .where((sale) {
          return switch (_statusFilter) {
            _OutboxStatusFilter.all => true,
            _OutboxStatusFilter.pending => sale.status == OfflineSaleStatus.pending,
            _OutboxStatusFilter.oversoldReview => sale.status == OfflineSaleStatus.oversoldReview,
            _OutboxStatusFilter.synced => sale.status == OfflineSaleStatus.synced,
            _OutboxStatusFilter.failed => sale.status == OfflineSaleStatus.failed,
          };
        })
        .toList(growable: false);

    final archiveEntries = _archiveQuery.trim().isEmpty
        ? workspace.receiptArchive
        : (_archiveSearchResults ?? const <OfflineQueuedSale>[]);

    final syncProgressCurrent = workspace.syncOutboxProgressCurrent;
    final syncProgressTotal = workspace.syncOutboxProgressTotal;
    final syncProgressFraction = syncProgressTotal > 0
        ? (syncProgressCurrent / syncProgressTotal).clamp(0.0, 1.0)
        : null;

    return Scaffold(
      key: const ValueKey<String>('pos-outbox-screen'),
      backgroundColor: colors.canvas,
      appBar: AppBar(
        toolbarHeight: isMy ? 54 : 50,
        title: Text(
          isMy ? 'အော့ဖ်လိုင်း အရောင်းနှင့် ဘောင်ချာ' : 'Outbox & Receipts',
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
                  VelaSegmentedControl<_OutboxTabSection>(
                    key: const ValueKey<String>('pos-outbox-section-toggle'),
                    isMyanmar: isMy,
                    selectedValue: _section,
                    options: <VelaSegmentOption<_OutboxTabSection>>[
                      VelaSegmentOption<_OutboxTabSection>(
                        value: _OutboxTabSection.syncQueue,
                        icon: Icons.cloud_upload_outlined,
                        label: isMy
                            ? 'စင့်ခ်တန်းစီ (${workspace.outbox.length})'
                            : 'Sync Queue (${workspace.outbox.length})',
                      ),
                      VelaSegmentOption<_OutboxTabSection>(
                        value: _OutboxTabSection.receiptArchive,
                        icon: Icons.receipt_long_outlined,
                        label: isMy
                            ? 'ဘောင်ချာမှတ်တမ်း (${workspace.receiptArchive.length})'
                            : 'Receipt Archive (${workspace.receiptArchive.length})',
                      ),
                    ],
                    onChanged: (_OutboxTabSection next) => setState(() => _section = next),
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (_section == _OutboxTabSection.syncQueue) ...<Widget>[
                    // Hero Outbox Summary Card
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
                        child: Column(
                          crossAxisAlignment: CrossAxisAlignment.stretch,
                          children: <Widget>[
                            Row(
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
                                            : (oversoldCount > 0
                                                  ? '$oversoldCount ${isMy ? 'လက်ကျန်ကျော် စစ်ဆေးရန်' : 'Oversold Review'}'
                                                  : (isMy ? 'အားလုံး စင့်ခ်ပြီး' : 'All Synced')),
                                        style:
                                            AppTypography.pageTitle(
                                              colors.onPrimary,
                                              myanmar: isMy,
                                            ).copyWith(
                                              fontSize: responsive.fontSize(22, min: 19, max: 26),
                                            ),
                                      ),
                                      const SizedBox(height: 2),
                                      Text(
                                        '$syncedCount ${isMy ? 'စင့်ခ်ပြီး' : 'synced'}'
                                        '${oversoldCount > 0 ? ' · $oversoldCount ${isMy ? 'လက်ကျန်ကျော်' : 'oversold'}' : ''}'
                                        '${failedCount > 0 ? ' · $failedCount ${isMy ? 'ပြန်စမ်းရန်' : 'failed'}' : ''}',
                                        style: AppTypography.caption(
                                          colors.heroMuted,
                                          myanmar: isMy,
                                        ),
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
                                    minimumSize: const Size(124, AppTouchTarget.minSize),
                                    backgroundColor: colors.onPrimary,
                                    foregroundColor: startColor,
                                    disabledBackgroundColor: colors.onPrimary.withValues(
                                      alpha: 0.24,
                                    ),
                                    disabledForegroundColor: colors.onPrimary.withValues(
                                      alpha: 0.72,
                                    ),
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
                                      : Icon(
                                          hasOnlyFailedPending
                                              ? Icons.refresh_rounded
                                              : Icons.cloud_upload_rounded,
                                          size: 18,
                                        ),
                                  label: Text(
                                    hasOnlyFailedPending
                                        ? (isMy ? 'ပြန်စမ်းမည်' : 'Retry Failed')
                                        : (isMy ? 'စင့်ခ်လုပ်' : 'Sync Now'),
                                  ),
                                ),
                              ],
                            ),
                            if (workspace.isSyncingOutbox && syncProgressTotal > 0) ...<Widget>[
                              const SizedBox(height: AppSpacing.md),
                              Row(
                                children: <Widget>[
                                  Expanded(
                                    child: Text(
                                      isMy
                                          ? 'ဆာဗာသို့ ပို့နေသည် ($syncProgressCurrent / $syncProgressTotal)'
                                          : 'Syncing batch ($syncProgressCurrent / $syncProgressTotal)...',
                                      key: const ValueKey<String>('pos-outbox-progress-label'),
                                      style: AppTypography.caption(colors.onPrimary, myanmar: isMy),
                                    ),
                                  ),
                                ],
                              ),
                              const SizedBox(height: AppSpacing.xs),
                              ClipRRect(
                                borderRadius: BorderRadius.circular(AppRadius.pill),
                                child: LinearProgressIndicator(
                                  value: syncProgressFraction,
                                  minHeight: 6,
                                  backgroundColor: colors.onPrimary.withValues(alpha: 0.25),
                                  valueColor: AlwaysStoppedAnimation<Color>(colors.onPrimary),
                                ),
                              ),
                            ],
                          ],
                        ),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    // Filter Chips Row (All / Pending / Oversold Review / Synced / Failed)
                    SingleChildScrollView(
                      scrollDirection: Axis.horizontal,
                      child: Row(
                        children: <Widget>[
                          _OutboxFilterChip(
                            key: const ValueKey<String>('pos-outbox-filter-all'),
                            label: isMy
                                ? 'အားလုံး (${workspace.outbox.length})'
                                : 'All (${workspace.outbox.length})',
                            selected: _statusFilter == _OutboxStatusFilter.all,
                            isMy: isMy,
                            onSelected: () =>
                                setState(() => _statusFilter = _OutboxStatusFilter.all),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          _OutboxFilterChip(
                            key: const ValueKey<String>('pos-outbox-filter-pending'),
                            label: isMy
                                ? 'စောင့်ဆိုင်းဆဲ ($pendingOnlyCount)'
                                : 'Pending ($pendingOnlyCount)',
                            selected: _statusFilter == _OutboxStatusFilter.pending,
                            isMy: isMy,
                            onSelected: () =>
                                setState(() => _statusFilter = _OutboxStatusFilter.pending),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          _OutboxFilterChip(
                            key: const ValueKey<String>('pos-outbox-filter-oversoldReview'),
                            label: isMy
                                ? 'လက်ကျန်ကျော် ($oversoldCount)'
                                : 'Oversold Review ($oversoldCount)',
                            selected: _statusFilter == _OutboxStatusFilter.oversoldReview,
                            isMy: isMy,
                            onSelected: () =>
                                setState(() => _statusFilter = _OutboxStatusFilter.oversoldReview),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          _OutboxFilterChip(
                            key: const ValueKey<String>('pos-outbox-filter-synced'),
                            label: isMy ? 'စင့်ခ်ပြီး ($syncedCount)' : 'Synced ($syncedCount)',
                            selected: _statusFilter == _OutboxStatusFilter.synced,
                            isMy: isMy,
                            onSelected: () =>
                                setState(() => _statusFilter = _OutboxStatusFilter.synced),
                          ),
                          const SizedBox(width: AppSpacing.xs),
                          _OutboxFilterChip(
                            key: const ValueKey<String>('pos-outbox-filter-failed'),
                            label: isMy ? 'မအောင်မြင် ($failedCount)' : 'Failed ($failedCount)',
                            selected: _statusFilter == _OutboxStatusFilter.failed,
                            isMy: isMy,
                            onSelected: () =>
                                setState(() => _statusFilter = _OutboxStatusFilter.failed),
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (filteredOutbox.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxl),
                        child: VelaEmptyState(
                          icon: Icons.cloud_done_outlined,
                          title: workspace.outbox.isEmpty
                              ? (isMy ? 'အရောင်းမှတ်တမ်း မရှိသေးပါ' : 'No counter receipts yet')
                              : (isMy
                                    ? 'ရွေးချယ်ထားသော အမျိုးအစားတွင် မှတ်တမ်းမရှိပါ'
                                    : 'No sales match this filter'),
                          subtitle: workspace.outbox.isEmpty
                              ? (isMy
                                    ? 'အော့ဖ်လိုင်းနှင့် ကောင်တာအရောင်း ဘောင်ချာများ ဤနေရာတွင် ပေါ်လာပါမည်။'
                                    : 'Queued offline sales and synced counter receipts appear here.')
                              : (isMy
                                    ? 'အားလုံးကို ကြည့်ရန် အပေါ်ရှိ စစ်ထုတ်ခလုတ်ကို ပြောင်းလဲပါ။'
                                    : 'Switch filter tabs above to inspect other receipts.'),
                          isMyanmar: isMy,
                        ),
                      )
                    else
                      for (final sale in filteredOutbox) ...<Widget>[
                        _OutboxReceiptCard(
                          sale: sale,
                          currency: session.defaultCurrency,
                          scale: session.currencyScale,
                          isMy: isMy,
                          onPrint: () => _handlePrintReceipt(sale, isMy: isMy),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                      ],
                  ] else ...<Widget>[
                    // Receipt Archive (100% Offline SQLite Search & Reprint)
                    VelaSearchField(
                      fieldKey: const ValueKey<String>('pos-archive-search-field'),
                      controller: _archiveSearchController,
                      hintText: isMy
                          ? 'ဘောင်ချာနံပါတ်၊ အော့ဖ်လိုင်းကုဒ် သို့မဟုတ် ဖောက်သည်အမည် ရှာပါ...'
                          : 'Search invoice no, offline ref, or customer...',
                      isMyanmar: isMy,
                      onChanged: (value) => unawaited(_runArchiveSearch(value)),
                      onClear: () {
                        _archiveSearchController.clear();
                        unawaited(_runArchiveSearch(''));
                      },
                    ),
                    const SizedBox(height: AppSpacing.xs + 2),
                    Row(
                      children: <Widget>[
                        Icon(Icons.offline_pin_outlined, size: 15, color: colors.textMuted),
                        const SizedBox(width: AppSpacing.xs),
                        Expanded(
                          child: Text(
                            isMy
                                ? 'စက်တွင်း အော့ဖ်လိုင်း သိမ်းဆည်းမှု · နောက်ဆုံး ရက် ၃၀ · ဘောင်ချာ ၅၀၀ အထိ'
                                : '100% offline archive · Last 30 days · Up to 500 receipts',
                            style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                          ),
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.md),
                    if (archiveEntries.isEmpty)
                      Padding(
                        padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxl),
                        child: VelaEmptyState(
                          icon: Icons.receipt_long_outlined,
                          title: _archiveQuery.trim().isNotEmpty
                              ? (isMy ? 'ကိုက်ညီသော ဘောင်ချာ မတွေ့ပါ' : 'No matching receipts')
                              : (isMy
                                    ? 'သိမ်းဆည်းထားသော ဘောင်ချာ မရှိသေးပါ'
                                    : 'No archived receipts yet'),
                          subtitle: _archiveQuery.trim().isNotEmpty
                              ? (isMy
                                    ? 'အခြား ဘောင်ချာနံပါတ် သို့မဟုတ် ဖောက်သည်အမည်ဖြင့် ရှာဖွေပါ။'
                                    : 'Try another invoice number, offline ref, or customer name.')
                              : (isMy
                                    ? 'ကောင်တာတွင် အရောင်းပြီးစီးတိုင်း ဘောင်ချာများကို အော့ဖ်လိုင်းပြန်ထုတ်ရန် အလိုအလျောက်သိမ်းဆည်းပေးပါမည်။'
                                    : 'Every completed counter sale is automatically archived here for offline thermal reprint.'),
                          isMyanmar: isMy,
                        ),
                      )
                    else
                      for (final sale in archiveEntries) ...<Widget>[
                        _OutboxReceiptCard(
                          key: ValueKey<String>('pos-archive-card-${sale.offlineReceiptNumber}'),
                          sale: sale,
                          currency: session.defaultCurrency,
                          scale: session.currencyScale,
                          isMy: isMy,
                          reprintButtonKey: ValueKey<String>(
                            'pos-archive-reprint-${sale.offlineReceiptNumber}',
                          ),
                          reprintLabel: isMy ? 'ပြန်ထုတ်မည်' : 'Reprint',
                          onPrint: () => _handlePrintReceipt(sale, isMy: isMy),
                        ),
                        const SizedBox(height: AppSpacing.sm),
                      ],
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

class _OutboxFilterChip extends StatelessWidget {
  const _OutboxFilterChip({
    super.key,
    required this.label,
    required this.selected,
    required this.isMy,
    required this.onSelected,
  });

  final String label;
  final bool selected;
  final bool isMy;
  final VoidCallback onSelected;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return ConstrainedBox(
      constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
      child: Center(
        child: FilterChip(
          selected: selected,
          showCheckmark: false,
          materialTapTargetSize: MaterialTapTargetSize.padded,
          backgroundColor: colors.surface,
          selectedColor: colors.accentSoft,
          side: BorderSide(color: selected ? colors.accent : colors.border),
          label: Text(
            label,
            style: AppTypography.label(
              selected ? colors.accent : colors.textSecondary,
              myanmar: isMy,
            ),
          ),
          onSelected: (_) => onSelected(),
        ),
      ),
    );
  }
}

class _OutboxReceiptCard extends StatelessWidget {
  const _OutboxReceiptCard({
    super.key,
    required this.sale,
    required this.currency,
    required this.scale,
    required this.isMy,
    required this.onPrint,
    this.reprintButtonKey,
    this.reprintLabel,
  });

  final OfflineQueuedSale sale;
  final String currency;
  final int scale;
  final bool isMy;
  final Future<void> Function() onPrint;
  final Key? reprintButtonKey;
  final String? reprintLabel;

  String _resolveOversoldDetails(OfflineQueuedSale sale) {
    final lineNameByProductId = <String, String>{
      for (final line in sale.lines) line.productId: line.productName,
    };
    final parts = <String>[];
    if (sale.syncedInvoiceNumber != null && sale.syncedInvoiceNumber!.trim().isNotEmpty) {
      parts.add(
        isMy
            ? 'ဆာဗာ ဘောင်ချာ: ${sale.syncedInvoiceNumber}'
            : 'Invoice: ${sale.syncedInvoiceNumber}',
      );
    }
    if (sale.oversoldItems.isEmpty) {
      parts.add(
        isMy
            ? 'စတော့လက်ကျန် စစ်ဆေးပြီး Stock Count / Adjustment ပြုလုပ်ပါ။'
            : 'Stock fell below zero during offline sync. Reconcile via Stock Count or Adjustment.',
      );
    } else {
      for (final item in sale.oversoldItems) {
        final resolvedName = (item.productName != null && item.productName!.isNotEmpty)
            ? item.productName!
            : (lineNameByProductId[item.productId] ?? item.sku ?? item.productId);
        parts.add(
          isMy
              ? '$resolvedName — လိုအပ်ချက် ${item.shortfallBaseQty} (ရောင်း ${item.requestedBaseQty} / ရှိ ${item.availableBeforeBaseQty})'
              : '$resolvedName — Shortfall ${item.shortfallBaseQty} (sold ${item.requestedBaseQty}, had ${item.availableBeforeBaseQty})',
        );
      }
    }
    return parts.join('\n');
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (statusLabel, statusIcon, statusTone) = switch (sale.status) {
      OfflineSaleStatus.synced => (
        isMy ? 'စင့်ခ်ပြီး' : 'Synced',
        Icons.check_circle_rounded,
        VelaStatusTone.success,
      ),
      OfflineSaleStatus.oversoldReview => (
        isMy ? 'လက်ကျန်ကျော် စစ်ဆေးရန်' : 'Oversold Review',
        Icons.inventory_rounded,
        VelaStatusTone.warning,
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
          Wrap(
            spacing: AppSpacing.xs,
            runSpacing: AppSpacing.xs,
            crossAxisAlignment: WrapCrossAlignment.center,
            children: <Widget>[
              Text(
                '${sale.customerName} · ${DateFormatter.formatDateTime(sale.soldAtIso)} · ${sale.paymentMethod.label} · ${sale.lines.length} line(s)',
                style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
              ),
              if (sale.isLateOfflineSync)
                VelaStatusBadge(
                  label: isMy ? 'နောက်ကျစင့်ခ်' : 'Late Sync',
                  tone: VelaStatusTone.info,
                  compact: true,
                  isMyanmar: isMy,
                ),
            ],
          ),
          if (sale.syncedInvoiceNumber != null)
            Padding(
              padding: const EdgeInsets.only(top: 2),
              child: Text(
                'Offline ref: ${sale.offlineReceiptNumber}',
                style: AppTypography.caption(colors.textMuted),
              ),
            ),
          if (sale.status == OfflineSaleStatus.oversoldReview)
            Padding(
              padding: const EdgeInsets.only(top: AppSpacing.sm),
              child: VelaAlert(
                key: ValueKey<String>('pos-outbox-oversold-alert-${sale.offlineReceiptNumber}'),
                title: isMy
                    ? 'လက်ကျန်ကျော်အရောင်း စစ်ဆေးရန် လိုအပ်သည်'
                    : 'Oversold stock review required',
                description: _resolveOversoldDetails(sale),
                tone: VelaStatusTone.warning,
                icon: Icons.warning_amber_rounded,
                isMyanmar: isMy,
              ),
            ),
          if (sale.lastError != null && sale.isPendingOrFailed)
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
                key:
                    reprintButtonKey ??
                    ValueKey<String>('pos-reprint-${sale.offlineReceiptNumber}'),
                label: reprintLabel ?? (isMy ? 'ပရင့်' : 'Print'),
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
