import 'dart:async';

import 'package:flutter/services.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';
import 'package:material_ui/material_ui.dart';
import 'package:vela_mobile_core/vela_mobile_core.dart';

import '../../../core/network/pos_api_client.dart';
import '../data/remote_held_cart_repository.dart';
import '../domain/held_cart_models.dart';

/// Opens the opaque Material 3 Held / Parked Carts bottom sheet.
/// Returns the selected [HeldSaleRecord] when the cashier taps **Resume Cart**.
Future<HeldSaleRecord?> showHeldCartsSheet({
  required BuildContext context,
  required String branchId,
  required String currency,
  required int currencyScale,
  ValueChanged<HeldSaleRecord>? onResume,
  ValueChanged<HeldSaleRecord>? onDiscarded,
  bool isMyanmar = false,
}) {
  return showModalBottomSheet<HeldSaleRecord>(
    context: context,
    isScrollControlled: true,
    useSafeArea: true,
    sheetAnimationStyle: AppMotion.sheetAnimationStyle(context),
    builder: (sheetCtx) => HeldCartsSheet(
      branchId: branchId,
      currency: currency,
      currencyScale: currencyScale,
      onResume: onResume,
      onDiscarded: onDiscarded,
      isMyanmar: isMyanmar,
    ),
  );
}

class HeldCartsSheet extends ConsumerStatefulWidget {
  const HeldCartsSheet({
    super.key,
    required this.branchId,
    this.currency = 'MMK',
    this.currencyScale = 0,
    this.onResume,
    this.onDiscarded,
    this.isMyanmar = false,
    this.fullPage = false,
  });

  final String branchId;
  final String currency;
  final int currencyScale;
  final ValueChanged<HeldSaleRecord>? onResume;
  final ValueChanged<HeldSaleRecord>? onDiscarded;
  final bool isMyanmar;
  final bool fullPage;

  @override
  ConsumerState<HeldCartsSheet> createState() => _HeldCartsSheetState();
}

class _HeldCartsSheetState extends ConsumerState<HeldCartsSheet> {
  List<HeldSaleRecord> _drafts = const <HeldSaleRecord>[];
  bool _isLoading = true;
  String? _busySaleId;
  String? _errorMessage;

  @override
  void initState() {
    super.initState();
    Future<void>.microtask(_loadDrafts);
  }

  Future<void> _loadDrafts() async {
    setState(() {
      _isLoading = true;
      _errorMessage = null;
    });
    try {
      final rows = await ref
          .read(heldCartRepositoryProvider)
          .listDrafts(branchId: widget.branchId, page: 1, limit: 50);
      if (!mounted) return;
      setState(() {
        _drafts = rows;
        _isLoading = false;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _isLoading = false;
        _errorMessage = widget.isMyanmar
            ? 'ခေတ္တသိမ်းထားသော ခြင်းတောင်းစာရင်း ရယူမရပါ။'
            : 'Unable to load held carts.';
      });
    }
  }

  void _resumeDraft(HeldSaleRecord draft) {
    HapticFeedback.selectionClick();
    widget.onResume?.call(draft);
    final router = GoRouter.maybeOf(context);
    if (router != null && context.canPop()) {
      context.pop(draft);
      return;
    }
    Navigator.of(context).pop(draft);
  }

  Future<void> _discardDraft(HeldSaleRecord draft) async {
    final isMy = widget.isMyanmar;
    final confirmed = await showDialog<bool>(
      context: context,
      builder: (dialogCtx) => AlertDialog(
        title: Text(isMy ? 'သိမ်းထားသောခြင်း ဖျက်မည်လား?' : 'Discard Held Cart?'),
        content: Text(
          isMy
              ? '${draft.saleNumber} (${draft.customerName}) ကို ဖျက်သိမ်းမည်။ ပြန်ယူ၍ မရနိုင်ပါ။'
              : 'Discard ${draft.saleNumber} for ${draft.customerName}? This draft will be voided.',
        ),
        actions: <Widget>[
          TextButton(
            key: const ValueKey<String>('held-cart-discard-cancel'),
            onPressed: () => Navigator.of(dialogCtx).pop(false),
            child: Text(isMy ? 'မဖျက်ပါ' : 'Cancel'),
          ),
          FilledButton(
            key: const ValueKey<String>('held-cart-discard-confirm'),
            onPressed: () => Navigator.of(dialogCtx).pop(true),
            style: FilledButton.styleFrom(
              backgroundColor: context.appColors.dangerSolid,
              foregroundColor: context.appColors.onDanger,
            ),
            child: Text(isMy ? 'ဖျက်သိမ်းမည်' : 'Discard Draft'),
          ),
        ],
      ),
    );
    if (confirmed != true || !mounted) return;

    setState(() {
      _busySaleId = draft.id;
      _errorMessage = null;
    });

    try {
      final voided = await ref.read(heldCartRepositoryProvider).voidDraft(draft.id);
      if (!mounted) return;
      unawaited(HapticFeedback.mediumImpact());
      widget.onDiscarded?.call(voided);
      setState(() {
        _drafts = _drafts.where((item) => item.id != draft.id).toList(growable: false);
        _busySaleId = null;
      });
    } on PosApiException catch (err) {
      if (!mounted) return;
      setState(() {
        _busySaleId = null;
        _errorMessage = err.message;
      });
    } catch (_) {
      if (!mounted) return;
      setState(() {
        _busySaleId = null;
        _errorMessage = isMy
            ? 'သိမ်းထားသောခြင်း ဖျက်သိမ်းမှု မအောင်မြင်ပါ။'
            : 'Failed to discard held cart.';
      });
    }
  }

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final responsive = context.velaResponsive;
    final isMy = widget.isMyanmar;

    final refreshButton = IconButton(
      key: const ValueKey<String>('held-carts-refresh-button'),
      constraints: const BoxConstraints(
        minWidth: AppTouchTarget.minSize,
        minHeight: AppTouchTarget.minSize,
      ),
      onPressed: _isLoading ? null : _loadDrafts,
      icon: const Icon(Icons.refresh_rounded),
      tooltip: isMy ? 'ပြန်စစ်' : 'Refresh',
    );

    final errorBanner = _errorMessage == null
        ? null
        : Container(
            padding: const EdgeInsets.all(AppSpacing.md),
            decoration: BoxDecoration(
              color: colors.dangerSoft,
              borderRadius: BorderRadius.circular(AppRadius.control),
              border: Border.all(color: colors.dangerBorder),
            ),
            child: Row(
              children: <Widget>[
                Icon(Icons.error_outline_rounded, color: colors.danger, size: 20),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  child: Text(
                    _errorMessage!,
                    style: AppTypography.body(colors.danger, myanmar: isMy),
                  ),
                ),
              ],
            ),
          );

    Widget buildDraftCard(HeldSaleRecord draft) {
      final isBusy = _busySaleId == draft.id;
      final parkedAt = DateFormatter.formatDateTime(
        draft.updatedAt.isNotEmpty ? draft.updatedAt : draft.soldAt,
      );
      final previewItems = draft.items
          .take(2)
          .map((item) => '${item.productName} ×${item.quantity}')
          .join(', ');
      final extraCount = draft.items.length > 2 ? ' +${draft.items.length - 2}' : '';

      return Container(
        key: ValueKey<String>('held-cart-card-${draft.id}'),
        padding: EdgeInsets.all(responsive.cardPadding),
        decoration: BoxDecoration(
          color: colors.surface,
          borderRadius: BorderRadius.circular(AppRadius.card),
          border: Border.all(color: context.isHighContrast ? colors.controlBorder : colors.border),
        ),
        child: Column(
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: <Widget>[
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: <Widget>[
                Expanded(
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.start,
                    children: <Widget>[
                      Text(
                        draft.customerName,
                        style: AppTypography.bodyStrong(colors.textPrimary, myanmar: isMy),
                      ),
                      const SizedBox(height: 2),
                      Text(
                        '${draft.saleNumber} · ${draft.itemCount} ${isMy ? 'မျိုး' : (draft.itemCount == 1 ? 'item' : 'items')} · $parkedAt',
                        style: AppTypography.caption(colors.textMuted, myanmar: isMy),
                      ),
                    ],
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Text(
                  MoneyFormatter.formatMoney(
                    draft.linesSubtotal.toString(),
                    scale: widget.currencyScale,
                    currency: widget.currency,
                  ),
                  style: AppTypography.financialAmount(colors.textPrimary, myanmar: isMy),
                ),
              ],
            ),
            if (previewItems.isNotEmpty) ...<Widget>[
              const SizedBox(height: AppSpacing.xs),
              Text(
                '$previewItems$extraCount',
                maxLines: 2,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
              ),
            ],
            if (draft.notes != null && draft.notes!.isNotEmpty) ...<Widget>[
              const SizedBox(height: AppSpacing.xs),
              Container(
                padding: const EdgeInsets.symmetric(
                  horizontal: AppSpacing.sm,
                  vertical: AppSpacing.xs,
                ),
                decoration: BoxDecoration(
                  color: colors.surfaceSubtle,
                  borderRadius: BorderRadius.circular(AppRadius.xs),
                ),
                child: Text(
                  draft.notes!,
                  style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                ),
              ),
            ],
            const SizedBox(height: AppSpacing.md),
            Row(
              children: <Widget>[
                Expanded(
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: OutlinedButton.icon(
                      key: ValueKey<String>('held-cart-discard-${draft.id}'),
                      onPressed: isBusy ? null : () => _discardDraft(draft),
                      style: OutlinedButton.styleFrom(
                        foregroundColor: colors.danger,
                        side: BorderSide(color: colors.dangerBorder),
                        shape: AppRadius.pillShape,
                      ),
                      icon: isBusy
                          ? SizedBox(
                              width: 16,
                              height: 16,
                              child: CircularProgressIndicator(
                                strokeWidth: 2,
                                color: colors.danger,
                              ),
                            )
                          : const Icon(Icons.delete_outline_rounded, size: 18),
                      label: Text(isMy ? 'ဖျက်မည်' : 'Discard'),
                    ),
                  ),
                ),
                const SizedBox(width: AppSpacing.sm),
                Expanded(
                  flex: 2,
                  child: SizedBox(
                    height: AppTouchTarget.minSize,
                    child: FilledButton.icon(
                      key: ValueKey<String>('held-cart-resume-${draft.id}'),
                      onPressed: isBusy ? null : () => _resumeDraft(draft),
                      style: FilledButton.styleFrom(
                        backgroundColor: colors.primary,
                        foregroundColor: colors.onPrimary,
                        shape: AppRadius.pillShape,
                      ),
                      icon: const Icon(Icons.shopping_cart_checkout_rounded, size: 18),
                      label: Text(isMy ? 'ဆက်ရောင်းမည်' : 'Resume Cart'),
                    ),
                  ),
                ),
              ],
            ),
          ],
        ),
      );
    }

    final emptyWidget = Container(
      key: const ValueKey<String>('held-carts-empty-state'),
      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xxl, horizontal: AppSpacing.lg),
      decoration: BoxDecoration(
        color: colors.surfaceSubtle,
        borderRadius: BorderRadius.circular(AppRadius.card),
      ),
      child: Column(
        mainAxisSize: MainAxisSize.min,
        children: <Widget>[
          Icon(Icons.shopping_bag_outlined, size: 36, color: colors.textMuted),
          const SizedBox(height: AppSpacing.sm),
          Text(
            isMy ? 'ခေတ္တသိမ်းထားသော ခြင်းတောင်း မရှိပါ' : 'No held carts right now',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          const SizedBox(height: AppSpacing.xs),
          Text(
            isMy
                ? 'လက်ရှိခြင်းတောင်းကို ခေတ္တသိမ်းပြီး နောက်ဖောက်သည်အတွက် ဆက်ရောင်းနိုင်ပါသည်။'
                : 'Park an in-progress cart from the Register to serve the next customer.',
            textAlign: TextAlign.center,
            style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
          ),
        ],
      ),
    );

    if (widget.fullPage) {
      return Scaffold(
        key: const ValueKey<String>('pos-held-carts-screen'),
        backgroundColor: colors.canvas,
        appBar: AppBar(
          title: Text(
            isMy
                ? 'ခေတ္တသိမ်းထားသော ခြင်းတောင်းများ (${_drafts.length})'
                : 'Held Carts (${_drafts.length})',
            style: AppTypography.sectionTitle(colors.textPrimary, myanmar: isMy),
          ),
          actions: <Widget>[refreshButton],
        ),
        body: SafeArea(
          top: false,
          child: RefreshIndicator(
            onRefresh: _loadDrafts,
            child: ListView(
              physics: const AlwaysScrollableScrollPhysics(),
              padding: EdgeInsets.zero,
              children: <Widget>[
                VelaResponsiveContainer(
                  maxWidth: VelaConstants.maxDetailWidth,
                  child: Column(
                    crossAxisAlignment: CrossAxisAlignment.stretch,
                    children: <Widget>[
                      if (errorBanner != null) ...<Widget>[
                        errorBanner,
                        const SizedBox(height: AppSpacing.md),
                      ],
                      if (_isLoading)
                        const VelaListSkeleton(itemCount: 4)
                      else if (_drafts.isEmpty)
                        emptyWidget
                      else
                        for (var i = 0; i < _drafts.length; i++) ...<Widget>[
                          if (i > 0) const SizedBox(height: AppSpacing.md),
                          buildDraftCard(_drafts[i]),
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

    return ConstrainedBox(
      constraints: BoxConstraints(maxHeight: MediaQuery.sizeOf(context).height * 0.85),
      child: Padding(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.lg,
          AppSpacing.md,
          AppSpacing.lg,
          AppSpacing.xl,
        ),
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
                        isMy
                            ? 'ခေတ္တသိမ်းထားသော ခြင်းတောင်းများ (${_drafts.length})'
                            : 'Held Carts (${_drafts.length})',
                        style: AppTypography.pageTitle(colors.textPrimary, myanmar: isMy),
                      ),
                      Text(
                        isMy
                            ? 'ရောင်းချမှု ဆက်လက်လုပ်ဆောင်ရန် ရွေးချယ်ပါ'
                            : 'Resume a parked customer cart or discard unused drafts',
                        style: AppTypography.caption(colors.textSecondary, myanmar: isMy),
                      ),
                    ],
                  ),
                ),
                refreshButton,
                IconButton(
                  key: const ValueKey<String>('held-carts-close-button'),
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: () => Navigator.of(context).pop(),
                  icon: const Icon(Icons.close_rounded),
                  tooltip: isMy ? 'ပိတ်ရန်' : 'Close',
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            if (errorBanner != null) ...<Widget>[
              errorBanner,
              const SizedBox(height: AppSpacing.md),
            ],
            if (_isLoading)
              const Padding(
                padding: EdgeInsets.symmetric(vertical: AppSpacing.md),
                child: VelaListSkeleton(itemCount: 3),
              )
            else if (_drafts.isEmpty)
              emptyWidget
            else
              Flexible(
                child: ListView.separated(
                  shrinkWrap: true,
                  itemCount: _drafts.length,
                  separatorBuilder: (_, _) => const SizedBox(height: AppSpacing.md),
                  itemBuilder: (ctx, index) => buildDraftCard(_drafts[index]),
                ),
              ),
          ],
        ),
      ),
    );
  }
}
