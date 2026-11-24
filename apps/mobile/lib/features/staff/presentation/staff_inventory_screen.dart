import 'package:decimal/decimal.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:material_ui/material_ui.dart';
import 'package:uuid/uuid.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/l10n/app_l10n.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';
import 'staff_providers.dart';

const List<String> _adjustmentReasonCodes = <String>[
  'COUNT_CORRECTION',
  'DAMAGE',
  'SHRINKAGE',
  'OPENING',
];

class StaffInventoryScreen extends ConsumerStatefulWidget {
  const StaffInventoryScreen({super.key});

  @override
  ConsumerState<StaffInventoryScreen> createState() => _StaffInventoryScreenState();
}

class _StaffInventoryScreenState extends ConsumerState<StaffInventoryScreen> {
  final _searchController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    super.dispose();
  }

  Future<void> _openAdjustSheet(
    InventoryBalanceItem item,
    String currency,
    String? resolvedProductSecondary,
  ) async {
    final l10n = context.l10n;
    final adjusted = await showAppGlassModalBottomSheet<bool>(
      context: context,
      builder: (_) => _StockAdjustSheet(
        item: item,
        currency: currency,
        productNameSecondary: resolvedProductSecondary,
      ),
    );

    if (adjusted == true && mounted) {
      invalidateStaffInventoryCache(ref);
      ref.invalidate(staffInventoryProvider);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('${l10n.updatedStockPrefix} ${item.productName}.')));
    }
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final canAdjustStock = session?.hasPermission('inventory.adjust') ?? false;
    final currency = session?.tenant?.defaultCurrency ?? 'MMK';
    final scale = session?.tenant?.currencyScale ?? 0;

    final branchesAsync = ref.watch(staffBranchesProvider);
    final selectedBranch = ref.watch(staffSelectedBranchIdProvider);
    final lowStockOnly = ref.watch(staffLowStockOnlyProvider);
    final searchQuery = ref.watch(staffInventorySearchProvider);
    final inventoryAsync = ref.watch(staffInventoryProvider);
    final loadedProducts = ref.watch(staffProductsProvider).asData?.value ?? const <StaffProduct>[];
    final productSecondaryById = <String, String?>{
      for (final p in loadedProducts) p.id: p.nameSecondary,
    };

    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;
    final isLargeText = MediaQuery.textScalerOf(context).scale(1) > 1.35;

    final branches = branchesAsync.asData?.value ?? const <StaffBranch>[];

    Widget buildBranchDropdown({required bool compact}) {
      final dropdown = DropdownButtonFormField<String?>(
        key: ValueKey<String?>('inv-branch-$selectedBranch'),
        initialValue: selectedBranch,
        isDense: true,
        isExpanded: true,
        borderRadius: BorderRadius.circular(AppRadius.card),
        dropdownColor: colors.surfaceElevated,
        decoration: InputDecoration(
          labelText: compact ? null : l10n.branchFilterLabel,
          prefixIcon: compact ? const Icon(Icons.store_outlined, size: 16) : null,
          constraints: const BoxConstraints(minHeight: AppTouchTarget.minSize),
          contentPadding: compact ? const EdgeInsets.symmetric(horizontal: 10, vertical: 10) : null,
        ),
        items: [
          DropdownMenuItem<String?>(
            value: null,
            child: Text(l10n.allBranchesLabel, maxLines: 1, overflow: TextOverflow.ellipsis),
          ),
          for (final branch in branches)
            DropdownMenuItem<String?>(
              value: branch.id,
              child: Text(
                '${formatInlineBilingual(branch.name, branch.nameSecondary)} (${branch.code})',
                maxLines: 1,
                overflow: TextOverflow.ellipsis,
                style: AppTypography.withMyanmarSafety(
                  theme.textTheme.bodyMedium ??
                      AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                ),
              ),
            ),
        ],
        onChanged: (value) {
          ref.read(staffSelectedBranchIdProvider.notifier).select(value);
        },
      );
      if (!compact) {
        return dropdown;
      }
      return Semantics(label: l10n.branchFilterLabel, container: true, child: dropdown);
    }

    final lowStockChip = FilterChip(
      label: Text(l10n.lowStockOnlyLabel),
      selected: lowStockOnly,
      materialTapTargetSize: MaterialTapTargetSize.padded,
      onSelected: (selected) {
        ref.read(staffLowStockOnlyProvider.notifier).setLowStockOnly(selected);
      },
    );

    return RefreshIndicator(
      onRefresh: () async {
        invalidateStaffInventoryCache(ref);
        ref.invalidate(staffInventoryProvider);
        await ref.read(staffInventoryProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.fromLTRB(
          AppSpacing.md,
          AppSpacing.sm,
          AppSpacing.md,
          AppSpacing.md,
        ),
        children: [
          AppSearchField(
            label: l10n.searchInventoryLabel,
            hintText: l10n.searchInventoryHint,
            controller: _searchController,
            showClearButton: searchQuery.isNotEmpty || _searchController.text.isNotEmpty,
            clearTooltip: l10n.clearInventorySearchTooltip,
            onChanged: (value) => ref.read(staffInventorySearchProvider.notifier).setQuery(value),
            onClear: () {
              _searchController.clear();
              ref.read(staffInventorySearchProvider.notifier).setQuery('');
            },
          ),
          const SizedBox(height: 6),
          if (branches.isNotEmpty && !isLargeText)
            Row(
              children: [
                Expanded(child: buildBranchDropdown(compact: true)),
                const SizedBox(width: 8),
                lowStockChip,
              ],
            )
          else ...[
            if (branches.isNotEmpty) ...[
              buildBranchDropdown(compact: false),
              const SizedBox(height: 6),
            ],
            Wrap(spacing: AppSpacing.sm, children: [lowStockChip]),
          ],
          const SizedBox(height: 8),
          inventoryAsync.when(
            loading: () => AppLoadingState(message: l10n.loadingStockBalances),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : l10n.unableLoadInventory,
              onRetry: () => ref.invalidate(staffInventoryProvider),
            ),
            data: (items) {
              if (items.isEmpty) {
                return AppEmptyState(
                  icon: Icons.inventory_2_outlined,
                  title: lowStockOnly ? l10n.noLowStockTitle : l10n.noInventoryTitle,
                  message: lowStockOnly ? l10n.noLowStockMessage : l10n.noInventoryMessage,
                );
              }
              return Column(
                children: [
                  for (final item in items) ...[
                    Builder(
                      builder: (context) {
                        final resolvedSecondary =
                            item.productNameSecondary ?? productSecondaryById[item.productId];
                        final onHandText =
                            '${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}';
                        final reorderText =
                            '${MoneyFormatter.formatDecimalCompact(item.reorderLevel)} ${item.baseUnitCode}';
                        final avgCostText = MoneyFormatter.formatMoney(
                          item.averageCost,
                          scale: scale,
                          currency: currency,
                        );

                        return AppCard(
                          padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 9),
                          accentStripeColor: item.isLowStock ? colors.loyalty : null,
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              AppResponsiveHeader(
                                leading: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    AppBilingualName(
                                      primary: item.productName,
                                      secondary: resolvedSecondary,
                                      primaryStyle: AppTypography.bodyStrong(
                                        colors.textPrimary,
                                        myanmar: true,
                                      ),
                                      secondaryStyle: AppTypography.caption(
                                        colors.textMuted,
                                        myanmar: true,
                                      ),
                                    ),
                                    const SizedBox(height: 2),
                                    Text(
                                      '${item.sku} • ${formatInlineBilingual(item.branchName, item.branchNameSecondary)} (${item.branchCode})',
                                      maxLines: isLargeText ? null : 1,
                                      overflow: isLargeText ? null : TextOverflow.ellipsis,
                                      style: AppTypography.withMyanmarSafety(
                                        AppTypography.caption(colors.textSecondary, myanmar: true),
                                      ),
                                    ),
                                  ],
                                ),
                                trailing: item.isLowStock ? AppStatusBadge.lowStock() : null,
                              ),
                              const SizedBox(height: 6),
                              Container(
                                padding: const EdgeInsets.symmetric(horizontal: 10, vertical: 6),
                                decoration: BoxDecoration(
                                  color: colors.surfaceSubtle,
                                  borderRadius: BorderRadius.circular(AppRadius.metricIcon),
                                ),
                                child: isLargeText
                                    ? Column(
                                        children: [
                                          AppKeyValueRow(
                                            label: l10n.onHandLabel,
                                            value: onHandText,
                                            valueStyle: AppTypography.bodyStrong(
                                              item.isLowStock ? colors.loyalty : colors.textPrimary,
                                              myanmar: isMyanmar,
                                            ),
                                          ),
                                          AppKeyValueRow(
                                            label: l10n.reorderLevelLabel,
                                            value: reorderText,
                                          ),
                                          AppKeyValueRow(
                                            label: l10n.averageCostLabel,
                                            value: avgCostText,
                                          ),
                                        ],
                                      )
                                    : Row(
                                        children: [
                                          Expanded(
                                            child: _InventoryMetricCell(
                                              label: l10n.onHandLabel,
                                              value: onHandText,
                                              valueColor: item.isLowStock
                                                  ? colors.loyalty
                                                  : colors.textPrimary,
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: _InventoryMetricCell(
                                              label: l10n.reorderLevelLabel,
                                              value: reorderText,
                                              valueColor: colors.textPrimary,
                                            ),
                                          ),
                                          const SizedBox(width: 8),
                                          Expanded(
                                            child: _InventoryMetricCell(
                                              label: l10n.averageCostLabel,
                                              value: avgCostText,
                                              valueColor: colors.textPrimary,
                                              alignEnd: true,
                                            ),
                                          ),
                                        ],
                                      ),
                              ),
                              if (canAdjustStock) ...[
                                const SizedBox(height: 6),
                                AppButton(
                                  label: l10n.adjustStockLabel,
                                  icon: Icons.tune,
                                  variant: AppButtonVariant.secondary,
                                  fullWidth: true,
                                  compact: true,
                                  onPressed: () =>
                                      _openAdjustSheet(item, currency, resolvedSecondary),
                                ),
                              ],
                            ],
                          ),
                        );
                      },
                    ),
                    const SizedBox(height: 8),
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

class _InventoryMetricCell extends StatelessWidget {
  const _InventoryMetricCell({
    required this.label,
    required this.value,
    required this.valueColor,
    this.alignEnd = false,
  });

  final String label;
  final String value;
  final Color valueColor;
  final bool alignEnd;

  @override
  Widget build(BuildContext context) {
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final alignment = alignEnd ? CrossAxisAlignment.end : CrossAxisAlignment.start;
    final textAlign = alignEnd ? TextAlign.end : TextAlign.start;

    return MergeSemantics(
      child: Column(
        crossAxisAlignment: alignment,
        mainAxisSize: MainAxisSize.min,
        children: [
          Text(
            label,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: textAlign,
            style: AppTypography.caption(
              colors.textMuted,
              myanmar: isMyanmar,
            ).copyWith(fontSize: 10.5),
          ),
          const SizedBox(height: 1),
          Text(
            value,
            maxLines: 1,
            overflow: TextOverflow.ellipsis,
            textAlign: textAlign,
            style: AppTypography.label(
              valueColor,
              myanmar: isMyanmar,
            ).copyWith(fontSize: 12.5, fontFeatures: AppTypography.tabularFeatures),
          ),
        ],
      ),
    );
  }
}

class _StockAdjustSheet extends ConsumerStatefulWidget {
  const _StockAdjustSheet({required this.item, required this.currency, this.productNameSecondary});

  final InventoryBalanceItem item;
  final String currency;
  final String? productNameSecondary;

  @override
  ConsumerState<_StockAdjustSheet> createState() => _StockAdjustSheetState();
}

class _StockAdjustSheetState extends ConsumerState<_StockAdjustSheet> {
  final _formKey = GlobalKey<FormState>();
  final _deltaController = TextEditingController();
  late final TextEditingController _unitCostController;
  final _notesController = TextEditingController();

  String _reasonCode = 'COUNT_CORRECTION';
  bool _isSubmitting = false;
  String? _sheetError;

  @override
  void initState() {
    super.initState();
    _unitCostController = TextEditingController(
      text: MoneyFormatter.formatDecimalCompact(widget.item.averageCost),
    );
  }

  @override
  void dispose() {
    _deltaController.dispose();
    _unitCostController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _submit() async {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    final l10n = context.l10n;
    setState(() {
      _isSubmitting = true;
      _sheetError = null;
    });
    try {
      await ref
          .read(staffRepositoryProvider)
          .adjustStock(
            idempotencyKey: const Uuid().v4(),
            branchId: widget.item.branchId,
            productId: widget.item.productId,
            reasonCode: _reasonCode,
            quantityDelta: _deltaController.text.trim(),
            unitCost: _unitCostController.text.trim().isEmpty
                ? null
                : _unitCostController.text.trim(),
            notes: _notesController.text.trim().isEmpty ? null : _notesController.text.trim(),
          );
      if (mounted) {
        Navigator.of(context).pop(true);
      }
    } on AppFailure catch (failure) {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _sheetError = failure.message;
        });
      }
    } catch (_) {
      if (mounted) {
        setState(() {
          _isSubmitting = false;
          _sheetError = l10n.unableAdjustStock;
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
    final l10n = context.l10n;
    final colors = context.appColors;
    final isMyanmar = context.isMyanmarLocale;
    final currentOnHand = MoneyFormatter.parseOrZero(item.quantityOnHand);
    final parsedDelta = MoneyFormatter.tryParse(_deltaController.text);
    final projectedOnHand = parsedDelta != null ? currentOnHand + parsedDelta : null;
    final isProjectedNegative = projectedOnHand != null && projectedOnHand < Decimal.zero;

    return AppBottomSheetScaffold(
      titleWidget: AppBilingualName(
        primary: '${l10n.adjustStockLabel} — ${item.productName}',
        secondary: widget.productNameSecondary,
        primaryStyle: Theme.of(context).textTheme.titleLarge,
      ),
      onClose: _isSubmitting ? null : () => Navigator.of(context).pop(false),
      bottomPadding: AppSpacing.lg,
      footer: LayoutBuilder(
        builder: (context, constraints) {
          final textScale = MediaQuery.textScalerOf(context).scale(1);
          final stackButtons = textScale > 1.35 || constraints.maxWidth < 360;
          final cancelBtn = AppButton(
            label: l10n.cancelLabel,
            variant: AppButtonVariant.secondary,
            fullWidth: stackButtons,
            onPressed: _isSubmitting ? null : () => Navigator.of(context).pop(false),
          );
          final submitBtn = AppButton(
            label: l10n.submitLabel,
            fullWidth: stackButtons,
            isLoading: _isSubmitting,
            onPressed: _submit,
          );
          if (stackButtons) {
            return Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: <Widget>[
                submitBtn,
                const SizedBox(height: AppSpacing.sm),
                cancelBtn,
              ],
            );
          }
          return Row(
            children: <Widget>[
              Expanded(child: cancelBtn),
              const SizedBox(width: AppSpacing.md),
              Expanded(child: submitBtn),
            ],
          );
        },
      ),
      child: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            const SizedBox(height: AppSpacing.xs),
            Text(
              '${formatInlineBilingual(item.branchName, item.branchNameSecondary)} (${item.branchCode})',
              style: AppTypography.withMyanmarSafety(
                Theme.of(context).textTheme.bodySmall?.copyWith(color: colors.textSecondary) ??
                    AppTypography.caption(colors.textSecondary, myanmar: true),
              ),
            ),
            const SizedBox(height: AppSpacing.sm),
            Container(
              padding: const EdgeInsets.symmetric(horizontal: 12, vertical: 10),
              decoration: BoxDecoration(
                color: isProjectedNegative ? colors.dangerSoft : colors.surfaceSubtle,
                borderRadius: BorderRadius.circular(AppRadius.control),
                border: Border.all(
                  color: isProjectedNegative ? colors.dangerBorder : colors.border,
                ),
              ),
              child: Column(
                children: <Widget>[
                  AppKeyValueRow(
                    label: l10n.onHandLabel,
                    value:
                        '${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}',
                  ),
                  AppKeyValueRow(
                    label: l10n.projectedOnHandLabel,
                    value: projectedOnHand != null
                        ? '${MoneyFormatter.formatDecimalCompact(projectedOnHand.toString())} ${item.baseUnitCode}'
                        : '—',
                    valueStyle: AppTypography.bodyStrong(
                      isProjectedNegative
                          ? colors.danger
                          : (projectedOnHand != null ? colors.accent : colors.textMuted),
                      myanmar: isMyanmar,
                    ),
                  ),
                ],
              ),
            ),
            if (_sheetError != null) ...[
              const SizedBox(height: AppSpacing.md),
              AppErrorBanner(message: _sheetError!),
            ],
            const SizedBox(height: AppSpacing.md),
            Text(
              l10n.adjustmentReasonLabel,
              style: AppTypography.withMyanmarSafety(
                AppTypography.label(colors.textSecondary, myanmar: isMyanmar),
                forceLineHeight: isMyanmar,
              ),
            ),
            const SizedBox(height: AppSpacing.xs),
            Wrap(
              spacing: 6,
              runSpacing: 6,
              children: <Widget>[
                for (final code in _adjustmentReasonCodes)
                  ChoiceChip(
                    label: Text(l10n.adjustmentReasonLabelFor(code)),
                    selected: _reasonCode == code,
                    materialTapTargetSize: MaterialTapTargetSize.padded,
                    onSelected: _isSubmitting ? null : (_) => setState(() => _reasonCode = code),
                  ),
              ],
            ),
            const SizedBox(height: AppSpacing.md),
            AppTextField(
              label: '${l10n.quantityDeltaLabel} (${item.baseUnitCode})',
              hintText: l10n.quantityDeltaHint,
              controller: _deltaController,
              enabled: !_isSubmitting,
              textInputAction: TextInputAction.next,
              keyboardType: TextInputType.numberWithOptions(
                signed: true,
                decimal: item.baseUnitAllowsDecimal,
              ),
              onChanged: (_) => setState(() {}),
              validator: (value) {
                final parsed = MoneyFormatter.tryParse(value);
                if (parsed == null || parsed == Decimal.zero) {
                  return l10n.nonZeroQtyError;
                }
                if (!item.baseUnitAllowsDecimal && !parsed.isInteger) {
                  return '${item.baseUnitCode} ${l10n.requiresWholeNumbersError}';
                }
                return null;
              },
            ),
            const SizedBox(height: AppSpacing.md),
            AppTextField(
              label: '${l10n.unitCostLabel} (${widget.currency})',
              hintText: l10n.unitCostHint,
              controller: _unitCostController,
              enabled: !_isSubmitting,
              textInputAction: TextInputAction.next,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validator: (value) {
                final delta = MoneyFormatter.tryParse(_deltaController.text);
                if (delta != null && delta > Decimal.zero) {
                  final cost = MoneyFormatter.tryParse(value);
                  if (cost == null || cost < Decimal.zero) {
                    return l10n.unitCostPositiveError;
                  }
                }
                return null;
              },
            ),
            const SizedBox(height: AppSpacing.md),
            AppTextField(
              label: l10n.notesOptionalLabel,
              hintText: l10n.notesAdjustmentHint,
              controller: _notesController,
              enabled: !_isSubmitting,
              textInputAction: TextInputAction.done,
              onFieldSubmitted: (_) => _submit(),
            ),
          ],
        ),
      ),
    );
  }
}
