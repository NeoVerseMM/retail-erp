import 'dart:async';

import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/router/pos_router.dart';
import '../../auth/domain/staff_auth_models.dart';
import '../domain/stock_count_models.dart';
import 'stock_count_workbench_screen.dart';
import 'stock_counts_controller.dart';

/// Embeddable Mobile Cycle / Stock Counts list & management view for `PosShellScreen`.
class StockCountsView extends ConsumerStatefulWidget {
  const StockCountsView({
    super.key,
    required this.session,
    required this.activeBranchId,
    this.activeBranchName,
    this.isMy = false,
    this.onScanBarcode,
  });

  final StaffSession session;
  final String activeBranchId;
  final String? activeBranchName;
  final bool isMy;
  final Future<String?> Function()? onScanBarcode;

  @override
  ConsumerState<StockCountsView> createState() => _StockCountsViewState();
}

class _StockCountsViewState extends ConsumerState<StockCountsView> {
  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_load);
  }

  @override
  void didUpdateWidget(covariant StockCountsView oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.activeBranchId != widget.activeBranchId) {
      unawaited(_load());
    }
  }

  Future<void> _load() async {
    final branchId = widget.activeBranchId.trim().isNotEmpty
        ? widget.activeBranchId
        : widget.session.branchId;
    await ref.read(stockCountsControllerProvider.notifier).loadSessions(branchId: branchId);
  }

  Future<void> _openWorkbench(StockCountSummary summary) async {
    if (GoRouter.maybeOf(context) != null) {
      await context.push<void>(
        PosRoutes.stockCountWorkbench(summary.id),
        extra: StockCountWorkbenchRouteExtra(
          initialSummary: summary,
          onScanBarcode: widget.onScanBarcode,
        ),
      );
      return;
    }
    await showStockCountWorkbenchSheet(
      context,
      session: widget.session,
      stockCountId: summary.id,
      initialSummary: summary,
      isMy: widget.isMy,
      onScanBarcode: widget.onScanBarcode,
    );
  }

  Future<void> _openCreateSheet() async {
    final branchId = widget.activeBranchId.trim().isNotEmpty
        ? widget.activeBranchId
        : widget.session.branchId;
    if (branchId.isEmpty) return;
    final created = await showCreateStockCountSheet(
      context,
      session: widget.session,
      branchId: branchId,
      branchName: widget.activeBranchName,
      isMy: widget.isMy,
    );
    if (created != null && mounted) {
      await _openWorkbench(created);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final state = ref.watch(stockCountsControllerProvider);
    final controller = ref.read(stockCountsControllerProvider.notifier);
    final isMy = widget.isMy;
    final canManage =
        widget.session.permissions.isEmpty ||
        widget.session.permissions.contains('inventory.count.manage');

    return RefreshIndicator(
      onRefresh: _load,
      child: ListView(
        physics: const AlwaysScrollableScrollPhysics(),
        padding: EdgeInsets.zero,
        children: <Widget>[
          VelaResponsiveContainer(
            maxWidth: VelaConstants.maxShellContentWidth,
            padding: EdgeInsets.fromLTRB(
              responsive.pagePadding,
              AppSpacing.md,
              responsive.pagePadding,
              AppSpacing.xxl,
            ),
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
                            isMy ? 'ကုန်ပစ္စည်း စာရင်းစစ်ခြင်း' : 'Cycle & Stock Counts',
                            style: AppTypography.pageTitle(
                              colors.textPrimary,
                              myanmar: isMy,
                            ).copyWith(fontSize: responsive.fontSize(20, min: 17, max: 24)),
                          ),
                          if (widget.activeBranchName != null &&
                              widget.activeBranchName!.isNotEmpty)
                            Text(
                              widget.activeBranchName!,
                              style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                            ),
                        ],
                      ),
                    ),
                    if (canManage) ...<Widget>[
                      const SizedBox(width: AppSpacing.sm),
                      FilledButton.icon(
                        key: const ValueKey<String>('stock-counts-new-button'),
                        onPressed: _openCreateSheet,
                        style: FilledButton.styleFrom(
                          minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                          shape: AppRadius.pillShape,
                        ),
                        icon: Icon(Icons.add_rounded, size: responsive.iconSize(20)),
                        label: Text(
                          isMy
                              ? 'စာရင်းစစ်အသစ်'
                              : (responsive.isCompactPhone ? 'New Count' : 'New Cycle Count'),
                        ),
                      ),
                    ],
                  ],
                ),
                const SizedBox(height: AppSpacing.md),
                VelaDropdownFilter<StockCountStatus?>(
                  key: const ValueKey<String>('stock-counts-status-dropdown'),
                  label: isMy ? 'အခြေအနေ' : 'Status',
                  leadingIcon: Icons.filter_list_rounded,
                  selectedValue: state.statusFilter,
                  isMyanmar: isMy,
                  expanded: responsive.isCompactPhone,
                  isActive: state.statusFilter != null,
                  options: <VelaDropdownOption<StockCountStatus?>>[
                    VelaDropdownOption<StockCountStatus?>(
                      value: null,
                      label: isMy ? 'အားလုံး' : 'All',
                      icon: Icons.all_inbox_outlined,
                    ),
                    VelaDropdownOption<StockCountStatus?>(
                      value: StockCountStatus.inProgress,
                      label: isMy ? 'စစ်ဆေးနေဆဲ' : 'In Progress',
                      icon: Icons.pending_actions_rounded,
                    ),
                    VelaDropdownOption<StockCountStatus?>(
                      value: StockCountStatus.submitted,
                      label: isMy ? 'တင်ပြပြီး' : 'Submitted',
                      icon: Icons.outbox_rounded,
                    ),
                    VelaDropdownOption<StockCountStatus?>(
                      value: StockCountStatus.approved,
                      label: isMy ? 'အတည်ပြုပြီး' : 'Approved',
                      icon: Icons.verified_outlined,
                    ),
                  ],
                  onChanged: (next) => unawaited(controller.setStatusFilter(next)),
                ),
                const SizedBox(height: AppSpacing.md),
                if (state.errorMessage != null && state.errorMessage!.isNotEmpty) ...<Widget>[
                  _StockCountBanner(
                    icon: Icons.error_outline_rounded,
                    message: state.errorMessage!,
                    fg: colors.danger,
                    bg: colors.dangerSoft,
                    border: colors.dangerBorder,
                    isMy: isMy,
                  ),
                  const SizedBox(height: AppSpacing.md),
                ],
                if (state.isLoading && state.sessions.isEmpty)
                  const VelaListSkeleton(
                    key: ValueKey<String>('stock-counts-loading-skeleton'),
                    itemCount: 4,
                  )
                else if (state.sessions.isEmpty)
                  _StockCountSurfaceCard(
                    child: Column(
                      children: <Widget>[
                        Icon(
                          Icons.fact_check_outlined,
                          size: responsive.iconSize(38),
                          color: colors.textMuted,
                        ),
                        const SizedBox(height: AppSpacing.sm),
                        Text(
                          isMy ? 'စာရင်းစစ် မှတ်တမ်း မရှိသေးပါ' : 'No stock count sessions found',
                          style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                        ),
                        const SizedBox(height: AppSpacing.xs),
                        Text(
                          isMy ? 'ဦးစားပေး ကုန်ပစ္စည်းများကို စစ်ဆေးရန် စာရင်းစစ်အသစ် စတင်ပါ။' : 'Start a blind cycle count to verify shelf stock without stopping checkout.',
                          textAlign: TextAlign.center,
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                      ],
                    ),
                  )
                else
                  for (final item in state.sessions) ...<Widget>[
                    _StockCountSessionCard(
                      summary: item,
                      isMy: isMy,
                      onTap: () => _openWorkbench(item),
                    ),
                    const SizedBox(height: AppSpacing.sm + 2),
                  ],
              ],
            ),
          ),
        ],
      ),
    );
  }
}

class _StockCountSessionCard extends StatelessWidget {
  const _StockCountSessionCard({required this.summary, required this.isMy, required this.onTap});

  final StockCountSummary summary;
  final bool isMy;
  final VoidCallback onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (statusFg, statusBg, statusIcon) = _stockCountStatusColors(colors, summary.status);

    return _StockCountSurfaceCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        key: ValueKey<String>('stock-count-card-${summary.id}'),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.lg),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          summary.countNumber,
                          style: AppTypography.bodyStrong(colors.textPrimary),
                        ),
                        if (summary.title != null && summary.title!.isNotEmpty)
                          Text(
                            summary.title!,
                            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                          ),
                      ],
                    ),
                  ),
                  _StockCountBadge(
                    label: summary.status.label,
                    icon: statusIcon,
                    fg: statusFg,
                    bg: statusBg,
                  ),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              Wrap(
                spacing: AppSpacing.xs + 2,
                runSpacing: AppSpacing.xs,
                children: <Widget>[
                  _StockCountBadge(
                    label: summary.countType.label,
                    icon: Icons.layers_outlined,
                    fg: colors.accent,
                    bg: colors.accentSoft,
                  ),
                  if (summary.isBlind)
                    _StockCountBadge(
                      label: summary.blindMasked
                          ? (isMy ? 'Blind (ဖုံးကွယ်ထား)' : 'Blind Masked')
                          : (isMy ? 'Blind Count' : 'Blind'),
                      icon: Icons.visibility_off_outlined,
                      fg: colors.warning,
                      bg: colors.warningSoft,
                    ),
                  if (summary.makerCheckerBlocked)
                    _StockCountBadge(
                      label: isMy ? 'ကိုယ်တိုင် အတည်ပြုခွင့်မရှိ' : 'Maker-Checker',
                      icon: Icons.shield_outlined,
                      fg: colors.danger,
                      bg: colors.dangerSoft,
                    ),
                ],
              ),
              const SizedBox(height: AppSpacing.md),
              ClipRRect(
                borderRadius: BorderRadius.circular(AppRadius.pill),
                child: LinearProgressIndicator(
                  value: summary.progressFraction,
                  minHeight: 8,
                  backgroundColor: colors.surfaceSubtle,
                ),
              ),
              const SizedBox(height: AppSpacing.xs + 2),
              Row(
                children: <Widget>[
                  Expanded(
                    child: Text(
                      '${summary.countedLines} / ${summary.totalLines} ${isMy ? 'လိုင်းစစ်ပြီး' : 'counted'}'
                      '${summary.recountLines > 0 ? ' · ${summary.recountLines} recount' : ''}',
                      style: AppTypography.caption(
                        colors.textSecondary,
                        myanmar: isMy,
                      ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                    ),
                  ),
                  Text(
                    DateFormatter.formatDate(summary.createdAt),
                    style: AppTypography.helperText(colors.textMuted),
                  ),
                ],
              ),
            ],
          ),
        ),
      ),
    );
  }
}

/// Opens an opaque native Material 3 bottom sheet to start a Cycle / Spot / Full stock count.
Future<StockCountSummary?> showCreateStockCountSheet(
  BuildContext context, {
  required StaffSession session,
  required String branchId,
  String? branchName,
  bool isMy = false,
}) {
  return showModalBottomSheet<StockCountSummary>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => CreateStockCountSheet(
      session: session,
      branchId: branchId,
      branchName: branchName,
      isMy: isMy,
    ),
  );
}

class CreateStockCountSheet extends ConsumerStatefulWidget {
  const CreateStockCountSheet({
    super.key,
    required this.session,
    required this.branchId,
    this.branchName,
    this.isMy = false,
  });

  final StaffSession session;
  final String branchId;
  final String? branchName;
  final bool isMy;

  @override
  ConsumerState<CreateStockCountSheet> createState() => _CreateStockCountSheetState();
}

class _CreateStockCountSheetState extends ConsumerState<CreateStockCountSheet> {
  static const Uuid _uuid = Uuid();

  StockCountType _countType = StockCountType.cycle;
  bool _isBlind = true;
  int _cycleLimit = 25;
  final Set<String> _selectedProductIds = <String>{};
  final _titleController = TextEditingController();
  final _notesController = TextEditingController();
  late String _idempotencyKey;
  String? _localError;

  @override
  void initState() {
    super.initState();
    _idempotencyKey = _uuid.v4();
    Future<void>.microtask(_loadSuggestions);
  }

  @override
  void dispose() {
    _titleController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _loadSuggestions() async {
    try {
      await ref
          .read(stockCountsControllerProvider.notifier)
          .loadSuggestions(branchId: widget.branchId, limit: 50);
    } catch (_) {
      // Error is surfaced through controller state.
    }
  }

  Future<void> _submit() async {
    if (_countType == StockCountType.spot && _selectedProductIds.isEmpty) {
      setState(() {
        _localError = widget.isMy
            ? 'Spot count အတွက် အနည်းဆုံး ကုန်ပစ္စည်း ၁ ခု ရွေးချယ်ပါ။'
            : 'Select at least one SKU for a Spot count.';
      });
      return;
    }
    setState(() => _localError = null);

    final created = await ref
        .read(stockCountsControllerProvider.notifier)
        .createSession(
          idempotencyKey: _idempotencyKey,
          branchId: widget.branchId,
          countType: _countType,
          isBlind: _isBlind,
          productIds: _selectedProductIds.isEmpty ? null : _selectedProductIds.toList(),
          cycleLimit: _countType == StockCountType.cycle && _selectedProductIds.isEmpty
              ? _cycleLimit
              : null,
          title: _titleController.text.trim(),
          notes: _notesController.text.trim(),
        );
    if (created != null && mounted) {
      Navigator.of(context).pop(created);
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final state = ref.watch(stockCountsControllerProvider);
    final isMy = widget.isMy;
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        AppSpacing.xl + bottomInset,
      ),
      child: ConstrainedBox(
        constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.88),
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Center(
              child: Container(
                width: 36,
                height: 4,
                decoration: BoxDecoration(
                  color: colors.border,
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        isMy ? 'စာရင်းစစ် အသစ်စတင်မည်' : 'New Stock Count',
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      if (widget.branchName != null && widget.branchName!.isNotEmpty)
                        Text(
                          widget.branchName!,
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                    ],
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            Expanded(
              child: SingleChildScrollView(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.stretch,
                  children: <Widget>[
                    SegmentedButton<StockCountType>(
                      key: const ValueKey<String>('create-count-type-selector'),
                      segments: <ButtonSegment<StockCountType>>[
                        ButtonSegment<StockCountType>(
                          value: StockCountType.cycle,
                          label: Text(isMy ? 'Cycle' : 'Cycle'),
                        ),
                        ButtonSegment<StockCountType>(
                          value: StockCountType.spot,
                          label: Text(isMy ? 'Spot' : 'Spot'),
                        ),
                        ButtonSegment<StockCountType>(
                          value: StockCountType.full,
                          label: Text(isMy ? 'Full' : 'Full'),
                        ),
                      ],
                      selected: <StockCountType>{_countType},
                      onSelectionChanged: (set) => setState(() {
                        _countType = set.first;
                        _localError = null;
                      }),
                    ),
                    const SizedBox(height: AppSpacing.md),
                    SwitchListTile.adaptive(
                      key: const ValueKey<String>('create-count-blind-switch'),
                      contentPadding: EdgeInsets.zero,
                      value: _isBlind,
                      onChanged: (v) => setState(() => _isBlind = v),
                      title: Text(
                        isMy ? 'Blind Count (လက်ကျန်ဖုံးကွယ်)' : 'Blind Count',
                        style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                      ),
                      subtitle: Text(
                        isMy
                            ? 'စစ်ဆေးနေစဉ် စနစ်လက်ကျန်ကို ဝှက်ထားပြီး တင်ပြမှသာ ပြသမည်။'
                            : 'Hide system quantities from counters until manager review.',
                        style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    TextField(
                      key: const ValueKey<String>('create-count-title-field'),
                      controller: _titleController,
                      decoration: InputDecoration(
                        labelText: isMy ? 'ခေါင်းစဉ် (ရွေးချယ်နိုင်)' : 'Session Title (optional)',
                        hintText: 'Morning Wire & LED Cycle Count',
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    TextField(
                      key: const ValueKey<String>('create-count-notes-field'),
                      controller: _notesController,
                      maxLines: 2,
                      decoration: InputDecoration(
                        labelText: isMy ? 'မှတ်ချက် (ရွေးချယ်နိုင်)' : 'Notes (optional)',
                      ),
                    ),
                    if (_countType == StockCountType.cycle ||
                        _countType == StockCountType.spot) ...<Widget>[
                      const SizedBox(height: AppSpacing.md),
                      Row(
                        children: <Widget>[
                          Expanded(
                            child: Text(
                              isMy
                                  ? 'ဦးစားပေး ကုန်ပစ္စည်း အကြံပြုချက်များ'
                                  : 'Priority SKU Suggestions',
                              style: AppTypography.subsectionTitle(
                                colors.textPrimary,
                                myanmar: isMy,
                              ),
                            ),
                          ),
                          if (_countType == StockCountType.cycle && _selectedProductIds.isEmpty)
                            DropdownButton<int>(
                              value: _cycleLimit,
                              items: const <int>[10, 25, 50, 100]
                                  .map(
                                    (n) => DropdownMenuItem<int>(value: n, child: Text('Top $n')),
                                  )
                                  .toList(growable: false),
                              onChanged: (v) {
                                if (v != null) setState(() => _cycleLimit = v);
                              },
                            ),
                        ],
                      ),
                      const SizedBox(height: AppSpacing.xs),
                      if (state.isLoadingSuggestions)
                        const Padding(
                          padding: EdgeInsets.symmetric(vertical: AppSpacing.lg),
                          child: Center(child: CircularProgressIndicator()),
                        )
                      else if (state.suggestions.isEmpty)
                        Text(
                          isMy
                              ? 'အကြံပြုချက် မရှိပါ — Top $_cycleLimit ကို စနစ်မှ အလိုအလျောက် ရွေးပေးမည်။'
                              : 'No suggestions loaded. Server will auto-select top priority items.',
                          style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                        )
                      else
                        for (final candidate in state.suggestions)
                          CheckboxListTile(
                            key: ValueKey<String>('suggestion-${candidate.productId}'),
                            contentPadding: EdgeInsets.zero,
                            value: _selectedProductIds.contains(candidate.productId),
                            onChanged: (checked) {
                              setState(() {
                                if (checked == true) {
                                  _selectedProductIds.add(candidate.productId);
                                } else {
                                  _selectedProductIds.remove(candidate.productId);
                                }
                              });
                            },
                            title: Text(
                              '${candidate.name} (${candidate.sku})',
                              style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                            ),
                            subtitle: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: <Widget>[
                                Text(
                                  'Score ${candidate.priorityScore} · ${candidate.quantityOnHand} ${candidate.baseUnitCode}',
                                  style: AppTypography.caption(colors.textSecondary)
                                      .copyWith(fontFeatures: AppTypography.tabularFeatures),
                                ),
                                if (candidate.priorityReasons.isNotEmpty) ...<Widget>[
                                  const SizedBox(height: 4),
                                  Wrap(
                                    spacing: 4,
                                    runSpacing: 4,
                                    children: candidate.priorityReasons
                                        .map(
                                          (r) => Container(
                                            padding: const EdgeInsets.symmetric(
                                              horizontal: 6,
                                              vertical: 2,
                                            ),
                                            decoration: BoxDecoration(
                                              color: colors.accentSoft,
                                              borderRadius: BorderRadius.circular(AppRadius.pill),
                                            ),
                                            child: Text(
                                              r.replaceAll('_', ' '),
                                              style: AppTypography.helperText(colors.accent),
                                            ),
                                          ),
                                        )
                                        .toList(growable: false),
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
            if (_localError != null ||
                (state.errorMessage != null && state.errorMessage!.isNotEmpty)) ...<Widget>[
              const SizedBox(height: AppSpacing.sm),
              _StockCountBanner(
                icon: Icons.error_outline_rounded,
                message: _localError ?? state.errorMessage!,
                fg: colors.danger,
                bg: colors.dangerSoft,
                border: colors.dangerBorder,
                isMy: isMy,
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            FilledButton.icon(
              key: const ValueKey<String>('create-count-submit-button'),
              onPressed: state.isCreating ? null : _submit,
              style: FilledButton.styleFrom(
                minimumSize: const Size.fromHeight(52),
                shape: AppRadius.pillShape,
              ),
              icon: state.isCreating
                  ? const SizedBox(
                      width: 18,
                      height: 18,
                      child: CircularProgressIndicator(strokeWidth: 2, color: Colors.white),
                    )
                  : const Icon(Icons.playlist_add_check_rounded),
              label: Text(
                isMy ? 'စာရင်းစစ် စတင်မည်' : 'Start Stock Count',
                style: AppTypography.buttonLabel(colors.onPrimary, myanmar: isMy),
              ),
            ),
          ],
        ),
      ),
    );
  }
}

/// Opens the Counting Workbench & Reviewer Approval sheet for a Stock Count session.
Future<void> showStockCountWorkbenchSheet(
  BuildContext context, {
  required StaffSession session,
  required String stockCountId,
  StockCountSummary? initialSummary,
  bool isMy = false,
  Future<String?> Function()? onScanBarcode,
}) {
  return showModalBottomSheet<void>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => SizedBox(
      height: MediaQuery.sizeOf(sheetCtx).height * 0.92,
      child: StockCountWorkbenchSheet(
        session: session,
        stockCountId: stockCountId,
        initialSummary: initialSummary,
        isMy: isMy,
        onScanBarcode: onScanBarcode,
      ),
    ),
  );
}

/// Counting Workbench + Manager Review / Recount / Approve widget.
/// Can be displayed inside `showStockCountWorkbenchSheet` or embedded directly in tests/routes.
class StockCountWorkbenchSheet extends ConsumerStatefulWidget {
  const StockCountWorkbenchSheet({
    super.key,
    required this.session,
    required this.stockCountId,
    this.initialSummary,
    this.isMy = false,
    this.onScanBarcode,
    this.fullPage = false,
  });

  final StaffSession session;
  final String stockCountId;
  final StockCountSummary? initialSummary;
  final bool isMy;
  final Future<String?> Function()? onScanBarcode;
  final bool fullPage;

  @override
  ConsumerState<StockCountWorkbenchSheet> createState() => _StockCountWorkbenchSheetState();
}

class _StockCountWorkbenchSheetState extends ConsumerState<StockCountWorkbenchSheet> {
  static const Uuid _uuid = Uuid();

  final _searchController = TextEditingController();
  String _approveIdempotencyKey = _uuid.v4();

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(
      () => ref
          .read(stockCountWorkbenchControllerProvider.notifier)
          .openSession(widget.stockCountId, initialSummary: widget.initialSummary),
    );
  }

  @override
  void didUpdateWidget(covariant StockCountWorkbenchSheet oldWidget) {
    super.didUpdateWidget(oldWidget);
    if (oldWidget.stockCountId != widget.stockCountId) {
      Future<void>.microtask(
        () => ref
            .read(stockCountWorkbenchControllerProvider.notifier)
            .openSession(widget.stockCountId, initialSummary: widget.initialSummary),
      );
    }
  }

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _scanAndFilter() async {
    final scanner = widget.onScanBarcode;
    if (scanner == null) return;
    final scanned = await scanner();
    if (scanned == null || scanned.trim().isEmpty || !mounted) return;
    _searchController.text = scanned.trim();
    await ref
        .read(stockCountWorkbenchControllerProvider.notifier)
        .setLineFilter(search: scanned.trim());
  }

  Future<void> _openLineCountEntry(StockCountLine line) async {
    final result = await showModalBottomSheet<({String unitId, String qty, String? notes})>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
      builder: (sheetCtx) => _RecordLineCountSheet(line: line, isMy: widget.isMy),
    );
    if (result == null || !mounted) return;
    await ref
        .read(stockCountWorkbenchControllerProvider.notifier)
        .recordLineCount(
          lineId: line.id,
          unitId: result.unitId,
          enteredQuantity: result.qty,
          notes: result.notes,
        );
  }

  Future<void> _confirmSubmit(StockCountSummary summary) async {
    bool skipUncounted = false;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => StatefulBuilder(
        builder: (ctx, setDialogState) => AlertDialog(
          title: Text(widget.isMy ? 'စာရင်းစစ် တင်ပြမည်' : 'Submit Stock Count'),
          content: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Text(
                widget.isMy
                    ? '${summary.countedLines} / ${summary.totalLines} လိုင်း စစ်ဆေးပြီးပါပြီ။'
                    : '${summary.countedLines} of ${summary.totalLines} lines counted.',
              ),
              if (summary.pendingLines > 0) ...<Widget>[
                const SizedBox(height: AppSpacing.md),
                CheckboxListTile(
                  key: const ValueKey<String>('submit-skip-uncounted-checkbox'),
                  contentPadding: EdgeInsets.zero,
                  value: skipUncounted,
                  onChanged: (v) => setDialogState(() => skipUncounted = v == true),
                  title: Text(
                    widget.isMy
                        ? 'မစစ်ရသေးသော ${summary.pendingLines} လိုင်းကို ကျော်သွားမည်'
                        : 'Skip ${summary.pendingLines} uncounted line(s)',
                  ),
                ),
              ],
            ],
          ),
          actions: <Widget>[
            TextButton(
              onPressed: () => Navigator.of(dialogCtx).pop(false),
              child: Text(widget.isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
            ),
            FilledButton(
              key: const ValueKey<String>('confirm-submit-count-button'),
              onPressed: () => Navigator.of(dialogCtx).pop(true),
              child: Text(widget.isMy ? 'တင်ပြမည်' : 'Submit'),
            ),
          ],
        ),
      ),
    );
    if (confirmed != true || !mounted) return;
    await ref
        .read(stockCountWorkbenchControllerProvider.notifier)
        .submitCount(skipUncounted: skipUncounted);
  }

  Future<void> _openRecountDialog(List<StockCountLine> lines) async {
    final countableLines = lines
        .where(
          (l) =>
              l.status != StockCountLineStatus.skipped && l.status != StockCountLineStatus.adjusted,
        )
        .toList(growable: false);
    if (countableLines.isEmpty) return;

    final result = await showDialog<({List<String> lineIds, String reason})>(
      context: context,
      builder: (dialogCtx) => _StockCountRecountDialog(lines: countableLines, isMy: widget.isMy),
    );
    if (result == null || result.lineIds.isEmpty || result.reason.isEmpty || !mounted) return;
    await ref
        .read(stockCountWorkbenchControllerProvider.notifier)
        .requestRecount(lineIds: result.lineIds, reason: result.reason);
  }

  Future<void> _confirmApprove(StockCountSummary summary) async {
    if (summary.makerCheckerBlocked) return;
    final notes = await showDialog<String>(
      context: context,
      builder: (dialogCtx) => _StockCountTextPromptDialog(
        title: widget.isMy ? 'စာရင်းစစ် အတည်ပြုမည်' : 'Approve & Post Adjustments',
        description: widget.isMy
            ? 'ကွာခြားချက်ရှိသော ကုန်ပစ္စည်းများကို လက်ကျန်စာရင်းသို့ အလိုအလျောက် ထည့်သွင်းမည်။'
            : 'Approving posts inventory variance adjustments to the branch ledger.',
        fieldKey: const ValueKey<String>('approve-notes-field'),
        confirmKey: const ValueKey<String>('confirm-approve-count-button'),
        labelText: widget.isMy ? 'အတည်ပြု မှတ်ချက် (ရွေးချယ်နိုင်)' : 'Approval Notes (optional)',
        confirmLabel: widget.isMy ? 'အတည်ပြုမည်' : 'Approve',
        cancelLabel: widget.isMy ? 'မလုပ်တော့ပါ' : 'Cancel',
        requireNonEmpty: false,
      ),
    );
    if (notes == null || !mounted) return;
    final ok = await ref
        .read(stockCountWorkbenchControllerProvider.notifier)
        .approveCount(notes: notes.isEmpty ? null : notes, idempotencyKey: _approveIdempotencyKey);
    if (ok && mounted) {
      _approveIdempotencyKey = _uuid.v4();
    }
  }

  Future<void> _confirmCancel() async {
    final reason = await showDialog<String>(
      context: context,
      builder: (dialogCtx) => _StockCountTextPromptDialog(
        title: widget.isMy ? 'စာရင်းစစ် ပယ်ဖျက်မည်' : 'Cancel Stock Count',
        fieldKey: const ValueKey<String>('cancel-count-reason-field'),
        confirmKey: const ValueKey<String>('confirm-cancel-count-button'),
        labelText: widget.isMy ? 'ပယ်ဖျက်ရသည့် အကြောင်းရင်း' : 'Cancellation Reason',
        confirmLabel: widget.isMy ? 'ပယ်ဖျက်မည်' : 'Cancel Session',
        cancelLabel: widget.isMy ? 'နောက်ပြန်မည်' : 'Back',
        requireNonEmpty: true,
      ),
    );
    if (reason == null || reason.isEmpty || !mounted) return;
    await ref.read(stockCountWorkbenchControllerProvider.notifier).cancelCount(reason: reason);
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final state = ref.watch(stockCountWorkbenchControllerProvider);
    final summary = state.summary;
    final isMy = widget.isMy;

    final filteredLines = state.lines
        .where(
          (line) => buildMyanmarSearchMatch(_searchController.text, <String?>[
            line.productName,
            line.productNameSecondary,
            line.sku,
            line.categoryName,
          ]),
        )
        .toList(growable: false);

    final isInProgress = summary?.status == StockCountStatus.inProgress;
    final isSubmitted = summary?.status == StockCountStatus.submitted;
    final blindMasked = summary?.blindMasked ?? false;
    final makerCheckerBlocked = summary?.makerCheckerBlocked ?? false;

    final cancelAction = isInProgress
        ? IconButton(
            key: const ValueKey<String>('workbench-cancel-session-button'),
            tooltip: isMy ? 'ပယ်ဖျက်မည်' : 'Cancel Count',
            constraints: const BoxConstraints(
              minWidth: AppTouchTarget.minSize,
              minHeight: AppTouchTarget.minSize,
            ),
            onPressed: state.isMutating ? null : _confirmCancel,
            icon: Icon(Icons.cancel_outlined, color: colors.danger),
          )
        : null;

    final workbenchColumn = Column(
      crossAxisAlignment: CrossAxisAlignment.stretch,
      children: <Widget>[
        if (!widget.fullPage)
          Padding(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.sm,
              AppSpacing.xs,
            ),
            child: Row(
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        summary?.countNumber ?? (isMy ? 'စာရင်းစစ်' : 'Stock Count'),
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      if (summary != null)
                        Text(
                          '${summary.branchName} · ${summary.countType.label} · ${summary.status.label}',
                          style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                        ),
                    ],
                  ),
                ),
                ?cancelAction,
                IconButton(
                  tooltip: 'Close',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                ),
              ],
            ),
          )
        else
          const SizedBox(height: AppSpacing.xs),
        if (summary != null)
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                ClipRRect(
                  borderRadius: BorderRadius.circular(AppRadius.pill),
                  child: LinearProgressIndicator(
                    key: const ValueKey<String>('workbench-progress-bar'),
                    value: summary.progressFraction,
                    minHeight: 8,
                    backgroundColor: colors.surfaceSubtle,
                  ),
                ),
                const SizedBox(height: AppSpacing.xs),
                Row(
                  children: <Widget>[
                    Text(
                      '${summary.countedLines} / ${summary.totalLines} ${isMy ? 'လိုင်းစစ်ပြီး' : 'counted'}',
                      style: AppTypography.label(
                        colors.textSecondary,
                        myanmar: isMy,
                      ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                    ),
                    const Spacer(),
                    if (summary.recountLines > 0)
                      Text(
                        '${summary.recountLines} recount',
                        style: AppTypography.label(colors.danger),
                      ),
                  ],
                ),
              ],
            ),
          ),
        if (blindMasked) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: _StockCountBanner(
              key: const ValueKey<String>('workbench-blind-banner'),
              icon: Icons.visibility_off_rounded,
              message: isMy
                  ? 'Blind count — စစ်ဆေးမှု တင်ပြပြီးမှသာ စနစ်လက်ကျန်ကို ပြသပါမည်'
                  : 'Blind count — system quantity hidden until review',
              fg: colors.warning,
              bg: colors.warningSoft,
              border: colors.warningBorder,
              isMy: isMy,
            ),
          ),
        ],
        if (isSubmitted && makerCheckerBlocked) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: _StockCountBanner(
              key: const ValueKey<String>('workbench-maker-checker-banner'),
              icon: Icons.shield_outlined,
              message: isMy
                  ? 'Maker-checker စည်းကမ်းအရ စာရင်းစစ် ဖန်တီးသူ/တင်ပြသူ ကိုယ်တိုင် အတည်ပြုခွင့် မရှိပါ။ အခြားမန်နေဂျာမှ အတည်ပြုပေးရမည်။'
                  : 'Maker-checker blocked: you created or submitted this count and cannot self-approve it. Another authorized manager must approve.',
              fg: colors.danger,
              bg: colors.dangerSoft,
              border: colors.dangerBorder,
              isMy: isMy,
            ),
          ),
        ],
        if (state.errorMessage != null && state.errorMessage!.isNotEmpty) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: _StockCountBanner(
              icon: Icons.error_outline_rounded,
              message: state.errorMessage!,
              fg: colors.danger,
              bg: colors.dangerSoft,
              border: colors.dangerBorder,
              isMy: isMy,
            ),
          ),
        ],
        if (state.statusMessage != null && state.statusMessage!.isNotEmpty) ...<Widget>[
          const SizedBox(height: AppSpacing.sm),
          Padding(
            padding: const EdgeInsets.symmetric(horizontal: AppSpacing.lg),
            child: _StockCountBanner(
              icon: Icons.check_circle_outline_rounded,
              message: state.statusMessage!,
              fg: colors.success,
              bg: colors.successSoft,
              border: colors.successBorder,
              isMy: isMy,
            ),
          ),
        ],
        Padding(
          padding: const EdgeInsets.fromLTRB(
            AppSpacing.lg,
            AppSpacing.md,
            AppSpacing.lg,
            AppSpacing.sm,
          ),
          child: Row(
            children: <Widget>[
              Expanded(
                child: TextField(
                  key: const ValueKey<String>('workbench-line-search'),
                  controller: _searchController,
                  onChanged: (_) => setState(() {}),
                  onSubmitted: (value) => ref
                      .read(stockCountWorkbenchControllerProvider.notifier)
                      .setLineFilter(search: value.trim()),
                  decoration: InputDecoration(
                    hintText: isMy ? 'SKU သို့မဟုတ် အမည်ဖြင့် ရှာပါ' : 'Search SKU or product',
                    prefixIcon: const Icon(Icons.search_rounded),
                    suffixIcon: _searchController.text.isNotEmpty
                        ? IconButton(
                            onPressed: () {
                              _searchController.clear();
                              setState(() {});
                              unawaited(
                                ref
                                    .read(stockCountWorkbenchControllerProvider.notifier)
                                    .setLineFilter(search: ''),
                              );
                            },
                            icon: const Icon(Icons.clear_rounded),
                          )
                        : null,
                  ),
                ),
              ),
              if (widget.onScanBarcode != null) ...<Widget>[
                const SizedBox(width: AppSpacing.sm),
                IconButton.filledTonal(
                  key: const ValueKey<String>('workbench-scan-barcode-button'),
                  tooltip: isMy ? 'ဘားကုဒ်စကန်ဖတ်မည်' : 'Scan Barcode',
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: _scanAndFilter,
                  icon: const Icon(Icons.qr_code_scanner_rounded),
                ),
              ],
            ],
          ),
        ),
        Expanded(
          child: state.isLoading && state.lines.isEmpty
              ? const Padding(
                  padding: EdgeInsets.all(AppSpacing.lg),
                  child: VelaListSkeleton(itemCount: 4),
                )
              : ListView.separated(
                  padding: const EdgeInsets.fromLTRB(
                    AppSpacing.lg,
                    AppSpacing.xs,
                    AppSpacing.lg,
                    AppSpacing.lg,
                  ),
                  itemCount: filteredLines.length,
                  separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.sm),
                  itemBuilder: (ctx, index) {
                    final line = filteredLines[index];
                    final canCount =
                        isInProgress &&
                        line.status != StockCountLineStatus.skipped &&
                        line.status != StockCountLineStatus.adjusted;
                    return _StockCountLineTile(
                      line: line,
                      blindMasked: blindMasked,
                      currency: widget.session.defaultCurrency,
                      currencyScale: widget.session.currencyScale,
                      isMy: isMy,
                      onTap: canCount ? () => _openLineCountEntry(line) : null,
                    );
                  },
                ),
        ),
        if (summary != null && (isInProgress || isSubmitted))
          Container(
            padding: const EdgeInsets.fromLTRB(
              AppSpacing.lg,
              AppSpacing.md,
              AppSpacing.lg,
              AppSpacing.md,
            ),
            decoration: BoxDecoration(
              color: colors.surface,
              border: Border(top: BorderSide(color: colors.border)),
            ),
            child: isInProgress
                ? FilledButton.icon(
                    key: const ValueKey<String>('workbench-submit-count-button'),
                    onPressed: state.isMutating || summary.countedLines == 0
                        ? null
                        : () => _confirmSubmit(summary),
                    style: FilledButton.styleFrom(
                      minimumSize: const Size.fromHeight(52),
                      shape: AppRadius.pillShape,
                    ),
                    icon: const Icon(Icons.send_rounded),
                    label: Text(
                      isMy ? 'စစ်ဆေးမှု တင်ပြမည်' : 'Submit Count for Review',
                      style: AppTypography.buttonLabel(colors.onPrimary, myanmar: isMy),
                    ),
                  )
                : Row(
                    children: <Widget>[
                      Expanded(
                        child: OutlinedButton.icon(
                          key: const ValueKey<String>('workbench-recount-button'),
                          onPressed: state.isMutating
                              ? null
                              : () => _openRecountDialog(state.lines),
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                            shape: AppRadius.pillShape,
                          ),
                          icon: const Icon(Icons.replay_rounded, size: 18),
                          label: Text(isMy ? 'ပြန်စစ်ခိုင်း' : 'Recount'),
                        ),
                      ),
                      const SizedBox(width: AppSpacing.sm),
                      Expanded(
                        flex: 2,
                        child: FilledButton.icon(
                          key: const ValueKey<String>('workbench-approve-count-button'),
                          onPressed: (state.isMutating || makerCheckerBlocked)
                              ? null
                              : () => _confirmApprove(summary),
                          style: FilledButton.styleFrom(
                            minimumSize: const Size.fromHeight(52),
                            shape: AppRadius.pillShape,
                          ),
                          icon: const Icon(Icons.verified_rounded, size: 18),
                          label: Text(
                            makerCheckerBlocked
                                ? (isMy ? 'ကိုယ်တိုင် အတည်ပြုခွင့်မရှိ' : 'Self-Approval Blocked')
                                : (isMy ? 'အတည်ပြုမည်' : 'Approve & Post'),
                          ),
                        ),
                      ),
                    ],
                  ),
          ),
      ],
    );

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-stock-count-workbench-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          toolbarHeight: isMy ? 66 : 60,
          title: MediaQuery.withClampedTextScaling(
            maxScaleFactor: 1.25,
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.start,
              mainAxisSize: MainAxisSize.min,
              children: <Widget>[
                Text(
                  summary?.countNumber ?? (isMy ? 'စာရင်းစစ်' : 'Stock Count'),
                  maxLines: 1,
                  overflow: TextOverflow.ellipsis,
                  style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
                ),
                if (summary != null)
                  Text(
                    '${summary.branchName} · ${summary.countType.label} · ${summary.status.label}',
                    maxLines: 1,
                    overflow: TextOverflow.ellipsis,
                    style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                  ),
              ],
            ),
          ),
          actions: <Widget>[?cancelAction],
        ),
        body: SafeArea(
          top: false,
          child: Align(
            alignment: Alignment.topCenter,
            child: ConstrainedBox(
              constraints: const BoxConstraints(maxWidth: VelaConstants.maxDetailWidth),
              child: workbenchColumn,
            ),
          ),
        ),
      );
    }

    return Material(
      color: colors.surfaceElevated,
      child: SafeArea(child: workbenchColumn),
    );
  }
}

class _StockCountLineTile extends StatelessWidget {
  const _StockCountLineTile({
    required this.line,
    required this.blindMasked,
    required this.currency,
    required this.currencyScale,
    required this.isMy,
    this.onTap,
  });

  final StockCountLine line;
  final bool blindMasked;
  final String currency;
  final int currencyScale;
  final bool isMy;
  final VoidCallback? onTap;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final (fg, bg, icon) = switch (line.status) {
      StockCountLineStatus.pending => (
        colors.textSecondary,
        colors.surfaceSubtle,
        Icons.radio_button_unchecked_rounded,
      ),
      StockCountLineStatus.counted => (
        colors.accent,
        colors.accentSoft,
        Icons.check_circle_rounded,
      ),
      StockCountLineStatus.recountRequired => (
        colors.danger,
        colors.dangerSoft,
        Icons.replay_circle_filled_rounded,
      ),
      StockCountLineStatus.skipped => (
        colors.textMuted,
        colors.surfaceSubtle,
        Icons.skip_next_rounded,
      ),
      StockCountLineStatus.adjusted => (colors.success, colors.successSoft, Icons.verified_rounded),
    };

    final varianceDec = blindMasked ? null : MoneyFormatter.tryParse(line.varianceBaseQuantity);
    final varianceColor = varianceDec == null || varianceDec == Decimal.zero
        ? colors.success
        : (varianceDec < Decimal.zero ? colors.danger : colors.warning);

    return _StockCountSurfaceCard(
      padding: EdgeInsets.zero,
      child: InkWell(
        key: ValueKey<String>('stock-count-line-${line.id}'),
        onTap: onTap,
        child: Padding(
          padding: const EdgeInsets.all(AppSpacing.md + 2),
          child: Column(
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              Row(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: <Widget>[
                  Expanded(
                    child: Column(
                      crossAxisAlignment: CrossAxisAlignment.start,
                      children: <Widget>[
                        Text(
                          line.productName,
                          style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                        ),
                        Text(
                          'SKU: ${line.sku} · ${line.baseUnitCode}',
                          style: AppTypography.caption(colors.textMuted),
                        ),
                      ],
                    ),
                  ),
                  const SizedBox(width: AppSpacing.sm),
                  _StockCountBadge(label: line.status.label, icon: icon, fg: fg, bg: bg),
                ],
              ),
              const SizedBox(height: AppSpacing.sm),
              if (blindMasked)
                Row(
                  children: <Widget>[
                    Icon(Icons.visibility_off_outlined, size: 15, color: colors.textMuted),
                    const SizedBox(width: 6),
                    Expanded(
                      child: Text(
                        line.enteredQuantity != null
                            ? '${isMy ? 'ရေတွက်ပြီး' : 'Counted'}: ${MoneyFormatter.formatDecimalCompact(line.enteredQuantity!, maxDecimals: 4)} ${line.countedUnitCode ?? line.baseUnitCode}'
                            : (isMy ? 'စစ်ဆေးရန် နှိပ်ပါ' : 'Tap to enter shelf count'),
                        style: AppTypography.caption(
                          colors.textSecondary,
                          myanmar: isMy,
                        ).copyWith(fontFeatures: AppTypography.tabularFeatures),
                      ),
                    ),
                  ],
                )
              else
                Wrap(
                  spacing: AppSpacing.md,
                  runSpacing: AppSpacing.xs,
                  children: <Widget>[
                    if (line.systemQuantitySnapshot != null)
                      _LineStatChip(
                        label: isMy ? 'စနစ်လက်ကျန်' : 'System',
                        value:
                            '${MoneyFormatter.formatDecimalCompact(line.systemQuantitySnapshot!, maxDecimals: 4)} ${line.baseUnitCode}',
                      ),
                    if (line.countedBaseQuantity != null)
                      _LineStatChip(
                        label: isMy ? 'ရေတွက်ပြီး' : 'Counted',
                        value:
                            '${MoneyFormatter.formatDecimalCompact(line.countedBaseQuantity!, maxDecimals: 4)} ${line.baseUnitCode}',
                      ),
                    if (line.varianceBaseQuantity != null)
                      _LineStatChip(
                        label: isMy ? 'ကွာခြားချက်' : 'Variance',
                        value:
                            '${MoneyFormatter.formatDecimalCompact(line.varianceBaseQuantity!, maxDecimals: 4)} ${line.baseUnitCode}',
                        valueColor: varianceColor,
                      ),
                    if (line.varianceValue != null)
                      _LineStatChip(
                        label: isMy ? 'တန်ဖိုးကွာခြားချက်' : 'Value',
                        value: MoneyFormatter.formatMoney(
                          line.varianceValue!,
                          scale: currencyScale,
                          currency: currency,
                        ),
                        valueColor: varianceColor,
                      ),
                  ],
                ),
              if (!blindMasked && line.hasStockChangedSinceCount) ...<Widget>[
                const SizedBox(height: AppSpacing.xs),
                Text(
                  isMy
                      ? 'စစ်ဆေးပြီးနောက် လက်ကျန်ပြောင်းလဲမှု ရှိထားသည်'
                      : 'Live branch stock changed since snapshot.',
                  style: AppTypography.helperText(colors.warning, myanmar: isMy),
                ),
              ],
              if (line.recountReason != null && line.recountReason!.isNotEmpty) ...<Widget>[
                const SizedBox(height: AppSpacing.xs),
                Text(
                  '${isMy ? 'ပြန်စစ်ရန် အကြောင်းရင်း' : 'Recount reason'}: ${line.recountReason}',
                  style: AppTypography.helperText(colors.danger, myanmar: isMy),
                ),
              ],
            ],
          ),
        ),
      ),
    );
  }
}

class _RecordLineCountSheet extends StatefulWidget {
  const _RecordLineCountSheet({required this.line, required this.isMy});

  final StockCountLine line;
  final bool isMy;

  @override
  State<_RecordLineCountSheet> createState() => _RecordLineCountSheetState();
}

class _RecordLineCountSheetState extends State<_RecordLineCountSheet> {
  late StockCountUnitOption _selectedUnit;
  late TextEditingController _qtyController;
  late TextEditingController _notesController;
  String? _validationError;

  @override
  void initState() {
    super.initState();
    _selectedUnit = widget.line.defaultUnit;
    _qtyController = TextEditingController(
      text: widget.line.enteredQuantity != null
          ? MoneyFormatter.formatDecimalCompact(widget.line.enteredQuantity!, maxDecimals: 4)
          : '',
    );
    _notesController = TextEditingController(text: widget.line.notes ?? '');
  }

  @override
  void dispose() {
    _qtyController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  void _save() {
    final result = validateAndFormatStockCountQuantity(
      _qtyController.text,
      allowsDecimal: _selectedUnit.allowsDecimal,
      unitCode: _selectedUnit.unitCode,
    );
    if (!result.isValid) {
      setState(() => _validationError = result.errorMessage);
      return;
    }
    Navigator.of(context).pop((
      unitId: _selectedUnit.unitId,
      qty: result.formattedQuantity!,
      notes: _notesController.text.trim().isEmpty ? null : _notesController.text.trim(),
    ));
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMy = widget.isMy;
    final units = widget.line.availableUnits.isNotEmpty
        ? widget.line.availableUnits
        : <StockCountUnitOption>[widget.line.defaultUnit];
    final bottomInset = MediaQuery.viewInsetsOf(context).bottom;

    return Padding(
      padding: EdgeInsets.fromLTRB(
        AppSpacing.lg,
        AppSpacing.md,
        AppSpacing.lg,
        AppSpacing.xl + bottomInset,
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        crossAxisAlignment: CrossAxisAlignment.stretch,
        children: <Widget>[
          Text(
            widget.line.productName,
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          Text('SKU: ${widget.line.sku}', style: AppTypography.caption(colors.textMuted)),
          const SizedBox(height: AppSpacing.md),
          if (units.length > 1) ...<Widget>[
            Wrap(
              spacing: AppSpacing.sm,
              runSpacing: AppSpacing.xs,
              children: units
                  .map(
                    (unit) => ChoiceChip(
                      key: ValueKey<String>('count-unit-${unit.unitId}'),
                      label: Text('${unit.unitCode} (×${unit.factorToBase})'),
                      selected: _selectedUnit.unitId == unit.unitId,
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: (_) => setState(() {
                        _selectedUnit = unit;
                        _validationError = null;
                      }),
                    ),
                  )
                  .toList(growable: false),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          TextField(
            key: const ValueKey<String>('record-line-qty-field'),
            controller: _qtyController,
            autofocus: true,
            keyboardType: TextInputType.numberWithOptions(decimal: _selectedUnit.allowsDecimal),
            decoration: InputDecoration(
              labelText: isMy
                  ? 'ရေတွက်ရရှိသော အရေအတွက် (${_selectedUnit.unitCode})'
                  : 'Counted Quantity (${_selectedUnit.unitCode})',
              helperText: _selectedUnit.allowsDecimal
                  ? (isMy ? 'ဒသမ ၄ နေရာအထိ ထည့်နိုင်သည်' : 'Up to 4 decimal places allowed')
                  : (isMy ? 'ကိန်းပြည့်သာ ထည့်သွင်းပါ' : 'Whole numbers only for this unit'),
              errorText: _validationError,
            ),
            onSubmitted: (_) => _save(),
          ),
          const SizedBox(height: AppSpacing.sm),
          TextField(
            key: const ValueKey<String>('record-line-notes-field'),
            controller: _notesController,
            decoration: InputDecoration(
              labelText: isMy ? 'မှတ်ချက် (ရွေးချယ်နိုင်)' : 'Notes (optional)',
            ),
          ),
          const SizedBox(height: AppSpacing.md),
          FilledButton.icon(
            key: const ValueKey<String>('record-line-save-button'),
            onPressed: _save,
            style: FilledButton.styleFrom(
              minimumSize: const Size.fromHeight(52),
              shape: AppRadius.pillShape,
            ),
            icon: const Icon(Icons.check_rounded),
            label: Text(
              isMy ? 'ရေတွက်မှု သိမ်းမည်' : 'Save Count',
              style: AppTypography.buttonLabel(colors.onPrimary, myanmar: isMy),
            ),
          ),
        ],
      ),
    );
  }
}

(Color fg, Color bg, IconData icon) _stockCountStatusColors(
  AppSemanticColors colors,
  StockCountStatus status,
) {
  return switch (status) {
    StockCountStatus.inProgress => (colors.accent, colors.accentSoft, Icons.edit_note_rounded),
    StockCountStatus.submitted => (
      colors.warning,
      colors.warningSoft,
      Icons.pending_actions_rounded,
    ),
    StockCountStatus.approved => (colors.success, colors.successSoft, Icons.verified_rounded),
    StockCountStatus.cancelled => (colors.danger, colors.dangerSoft, Icons.cancel_outlined),
  };
}

class _StockCountSurfaceCard extends StatelessWidget {
  const _StockCountSurfaceCard({
    required this.child,
    this.padding = const EdgeInsets.all(AppSpacing.lg),
  });

  final Widget child;
  final EdgeInsetsGeometry padding;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final highContrast = context.isHighContrast;
    final isDark = Theme.of(context).brightness == Brightness.dark;
    final radius = BorderRadius.circular(AppRadius.card);
    final borderSide = highContrast
        ? BorderSide(color: colors.controlBorder, width: 1)
        : (isDark
              ? BorderSide(color: colors.border.withValues(alpha: 0.75), width: 1)
              : BorderSide.none);

    final Widget surface = Material(
      color: colors.surface,
      elevation: 0,
      surfaceTintColor: Colors.transparent,
      shape: RoundedRectangleBorder(borderRadius: radius, side: borderSide),
      clipBehavior: Clip.antiAlias,
      child: Padding(padding: padding, child: child),
    );

    if (isDark || highContrast) {
      return surface;
    }
    return DecoratedBox(
      decoration: BoxDecoration(
        borderRadius: radius,
        boxShadow: const <BoxShadow>[
          BoxShadow(color: Color(0x0D111625), blurRadius: 14, offset: Offset(0, 4)),
          BoxShadow(color: Color(0x06111625), blurRadius: 3, offset: Offset(0, 1)),
        ],
      ),
      child: surface,
    );
  }
}

class _StockCountBanner extends StatelessWidget {
  const _StockCountBanner({
    super.key,
    required this.icon,
    required this.message,
    required this.fg,
    required this.bg,
    required this.border,
    required this.isMy,
  });

  final IconData icon;
  final String message;
  final Color fg;
  final Color bg;
  final Color border;
  final bool isMy;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.all(AppSpacing.md),
      decoration: BoxDecoration(
        color: bg,
        borderRadius: BorderRadius.circular(AppRadius.control),
        border: Border.all(color: border),
      ),
      child: Row(
        crossAxisAlignment: CrossAxisAlignment.start,
        children: <Widget>[
          Icon(icon, size: 18, color: fg),
          const SizedBox(width: AppSpacing.sm),
          Expanded(
            child: Text(message, style: AppTypography.caption(fg, myanmar: isMy)),
          ),
        ],
      ),
    );
  }
}

class _StockCountBadge extends StatelessWidget {
  const _StockCountBadge({
    required this.label,
    required this.icon,
    required this.fg,
    required this.bg,
  });

  final String label;
  final IconData icon;
  final Color fg;
  final Color bg;

  @override
  Widget build(BuildContext context) {
    return Container(
      padding: const EdgeInsets.symmetric(horizontal: AppSpacing.sm + 2, vertical: 4),
      decoration: BoxDecoration(color: bg, borderRadius: BorderRadius.circular(AppRadius.pill)),
      child: Row(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(icon, size: 13, color: fg),
          const SizedBox(width: 4),
          Text(label, style: AppTypography.label(fg)),
        ],
      ),
    );
  }
}

class _StockCountRecountDialog extends StatefulWidget {
  const _StockCountRecountDialog({required this.lines, required this.isMy});

  final List<StockCountLine> lines;
  final bool isMy;

  @override
  State<_StockCountRecountDialog> createState() => _StockCountRecountDialogState();
}

class _StockCountRecountDialogState extends State<_StockCountRecountDialog> {
  late final Set<String> _selectedIds;
  final _reasonCtrl = TextEditingController();
  String? _error;

  @override
  void initState() {
    super.initState();
    _selectedIds = <String>{widget.lines.first.id};
  }

  @override
  void dispose() {
    _reasonCtrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.isMy ? 'ပြန်လည်စစ်ဆေးခိုင်းမည်' : 'Request Recount'),
      content: SizedBox(
        width: 360,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            children: <Widget>[
              for (final line in widget.lines)
                CheckboxListTile(
                  contentPadding: EdgeInsets.zero,
                  value: _selectedIds.contains(line.id),
                  onChanged: (checked) => setState(() {
                    if (checked == true) {
                      _selectedIds.add(line.id);
                    } else {
                      _selectedIds.remove(line.id);
                    }
                  }),
                  title: Text('${line.sku} · ${line.productName}'),
                ),
              const SizedBox(height: AppSpacing.sm),
              TextField(
                key: const ValueKey<String>('recount-reason-field'),
                controller: _reasonCtrl,
                decoration: InputDecoration(
                  labelText: widget.isMy ? 'အကြောင်းရင်း' : 'Recount Reason',
                  hintText: 'Variance exceeds threshold',
                  errorText: _error,
                ),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(
          onPressed: () => Navigator.of(context).pop(),
          child: Text(widget.isMy ? 'မလုပ်တော့ပါ' : 'Cancel'),
        ),
        FilledButton(
          key: const ValueKey<String>('confirm-recount-button'),
          onPressed: _selectedIds.isEmpty
              ? null
              : () {
                  final reason = _reasonCtrl.text.trim();
                  if (reason.isEmpty) {
                    setState(() => _error = 'Enter a recount reason.');
                    return;
                  }
                  Navigator.of(context)
                      .pop((lineIds: _selectedIds.toList(growable: false), reason: reason));
                },
          child: Text(widget.isMy ? 'တောင်းဆိုမည်' : 'Request Recount'),
        ),
      ],
    );
  }
}

class _StockCountTextPromptDialog extends StatefulWidget {
  const _StockCountTextPromptDialog({
    required this.title,
    this.description,
    required this.fieldKey,
    required this.confirmKey,
    required this.labelText,
    required this.confirmLabel,
    required this.cancelLabel,
    required this.requireNonEmpty,
  });

  final String title;
  final String? description;
  final Key fieldKey;
  final Key confirmKey;
  final String labelText;
  final String confirmLabel;
  final String cancelLabel;
  final bool requireNonEmpty;

  @override
  State<_StockCountTextPromptDialog> createState() => _StockCountTextPromptDialogState();
}

class _StockCountTextPromptDialogState extends State<_StockCountTextPromptDialog> {
  final _ctrl = TextEditingController();
  String? _error;

  @override
  void dispose() {
    _ctrl.dispose();
    super.dispose();
  }

  @override
  Widget build(BuildContext context) {
    return AlertDialog(
      title: Text(widget.title),
      content: SizedBox(
        width: 360,
        child: SingleChildScrollView(
          child: Column(
            mainAxisSize: MainAxisSize.min,
            crossAxisAlignment: CrossAxisAlignment.start,
            children: <Widget>[
              if (widget.description != null) ...<Widget>[
                Text(widget.description!),
                const SizedBox(height: AppSpacing.md),
              ],
              TextField(
                key: widget.fieldKey,
                controller: _ctrl,
                decoration: InputDecoration(labelText: widget.labelText, errorText: _error),
              ),
            ],
          ),
        ),
      ),
      actions: <Widget>[
        TextButton(onPressed: () => Navigator.of(context).pop(), child: Text(widget.cancelLabel)),
        FilledButton(
          key: widget.confirmKey,
          onPressed: () {
            final value = _ctrl.text.trim();
            if (widget.requireNonEmpty && value.isEmpty) {
              setState(() => _error = 'Required.');
              return;
            }
            Navigator.of(context).pop(value);
          },
          child: Text(widget.confirmLabel),
        ),
      ],
    );
  }
}

class _LineStatChip extends StatelessWidget {
  const _LineStatChip({required this.label, required this.value, this.valueColor});

  final String label;
  final String value;
  final Color? valueColor;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    return Column(
      crossAxisAlignment: CrossAxisAlignment.start,
      mainAxisSize: MainAxisSize.min,
      children: <Widget>[
        Text(label, style: AppTypography.helperText(colors.textMuted)),
        Text(
          value,
          style: AppTypography.caption(valueColor ?? colors.textPrimary)
              .copyWith(fontWeight: FontWeight.w600, fontFeatures: AppTypography.tabularFeatures),
        ),
      ],
    );
  }
}
