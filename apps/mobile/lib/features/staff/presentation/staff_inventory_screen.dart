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
    final adjusted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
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
    final inventoryAsync = ref.watch(staffInventoryProvider);
    final loadedProducts = ref.watch(staffProductsProvider).asData?.value ?? const <StaffProduct>[];
    final productSecondaryById = <String, String?>{
      for (final p in loadedProducts) p.id: p.nameSecondary,
    };

    final colors = context.appColors;
    final theme = Theme.of(context);
    final l10n = context.l10n;
    final isMyanmar = context.isMyanmarLocale;

    final branches = branchesAsync.asData?.value ?? const <StaffBranch>[];

    return RefreshIndicator(
      onRefresh: () async {
        invalidateStaffInventoryCache(ref);
        ref.invalidate(staffInventoryProvider);
        await ref.read(staffInventoryProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          AppSectionHeader(title: l10n.staffInventoryTitle),
          const SizedBox(height: AppSpacing.sm),
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                if (branches.isNotEmpty) ...[
                  DropdownButtonFormField<String?>(
                    key: ValueKey<String?>('inv-branch-$selectedBranch'),
                    initialValue: selectedBranch,
                    isDense: false,
                    isExpanded: true,
                    decoration: InputDecoration(labelText: l10n.branchFilterLabel),
                    items: [
                      DropdownMenuItem<String?>(
                        value: null,
                        child: Text(
                          l10n.allBranchesLabel,
                          maxLines: 1,
                          overflow: TextOverflow.ellipsis,
                        ),
                      ),
                      for (final branch in branches)
                        DropdownMenuItem<String?>(
                          value: branch.id,
                          child: Text(
                            '${formatInlineBilingual(branch.name, branch.nameSecondary)} (${branch.code})',
                            maxLines: 1,
                            overflow: TextOverflow.ellipsis,
                            style: AppTypography.withMyanmarSafety(
                              theme.textTheme.bodyLarge ??
                                  AppTypography.bodyStrong(colors.textPrimary, myanmar: true),
                            ),
                          ),
                        ),
                    ],
                    onChanged: (value) {
                      ref.read(staffSelectedBranchIdProvider.notifier).select(value);
                    },
                  ),
                  const SizedBox(height: AppSpacing.md),
                ],
                AppTextField(
                  label: l10n.searchInventoryLabel,
                  hintText: l10n.searchInventoryHint,
                  controller: _searchController,
                  prefixIcon: const Icon(Icons.search),
                  onChanged: (value) =>
                      ref.read(staffInventorySearchProvider.notifier).setQuery(value),
                  suffixIcon: _searchController.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: l10n.clearInventorySearchTooltip,
                          onPressed: () {
                            _searchController.clear();
                            ref.read(staffInventorySearchProvider.notifier).setQuery('');
                          },
                          icon: const Icon(Icons.clear),
                        ),
                ),
                const SizedBox(height: AppSpacing.sm),
                Wrap(
                  spacing: AppSpacing.sm,
                  children: [
                    FilterChip(
                      label: Text(l10n.lowStockOnlyLabel),
                      selected: lowStockOnly,
                      materialTapTargetSize: MaterialTapTargetSize.padded,
                      onSelected: (selected) {
                        ref.read(staffLowStockOnlyProvider.notifier).setLowStockOnly(selected);
                      },
                    ),
                  ],
                ),
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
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
                        return AppCard(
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
                                      primaryStyle: theme.textTheme.titleMedium,
                                    ),
                                    const SizedBox(height: AppSpacing.xs),
                                    Text(
                                      '${item.sku} • ${formatInlineBilingual(item.branchName, item.branchNameSecondary)} (${item.branchCode})',
                                      style: AppTypography.withMyanmarSafety(
                                        theme.textTheme.bodySmall?.copyWith(
                                              color: colors.textSecondary,
                                            ) ??
                                            AppTypography.caption(
                                              colors.textSecondary,
                                              myanmar: true,
                                            ),
                                      ),
                                    ),
                                  ],
                                ),
                                trailing: item.isLowStock ? AppStatusBadge.lowStock() : null,
                              ),
                              const SizedBox(height: AppSpacing.sm),
                              AppKeyValueRow(
                                label: l10n.onHandLabel,
                                value:
                                    '${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}',
                                valueStyle: AppTypography.bodyStrong(
                                  item.isLowStock ? colors.loyalty : colors.textPrimary,
                                  myanmar: isMyanmar,
                                ),
                              ),
                              AppKeyValueRow(
                                label: l10n.reorderLevelLabel,
                                value:
                                    '${MoneyFormatter.formatDecimalCompact(item.reorderLevel)} ${item.baseUnitCode}',
                              ),
                              AppKeyValueRow(
                                label: l10n.averageCostLabel,
                                value: MoneyFormatter.formatMoney(
                                  item.averageCost,
                                  scale: scale,
                                  currency: currency,
                                ),
                              ),
                              if (canAdjustStock) ...[
                                const SizedBox(height: AppSpacing.sm),
                                AppButton(
                                  label: l10n.adjustStockLabel,
                                  icon: Icons.tune,
                                  variant: AppButtonVariant.secondary,
                                  fullWidth: true,
                                  onPressed: () =>
                                      _openAdjustSheet(item, currency, resolvedSecondary),
                                ),
                              ],
                            ],
                          ),
                        );
                      },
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
    final padding = EdgeInsets.only(
      left: AppSpacing.lg,
      right: AppSpacing.lg,
      top: AppSpacing.lg,
      bottom: MediaQuery.viewInsetsOf(context).bottom + AppSpacing.lg,
    );
    return SingleChildScrollView(
      padding: padding,
      child: Form(
        key: _formKey,
        child: Column(
          mainAxisSize: MainAxisSize.min,
          crossAxisAlignment: CrossAxisAlignment.stretch,
          children: [
            Row(
              crossAxisAlignment: CrossAxisAlignment.start,
              children: [
                Expanded(
                  child: Semantics(
                    header: true,
                    child: AppBilingualName(
                      primary: '${l10n.adjustStockLabel} — ${item.productName}',
                      secondary: widget.productNameSecondary,
                      primaryStyle: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: l10n.closeTooltip,
                  constraints: const BoxConstraints(
                    minWidth: AppTouchTarget.minSize,
                    minHeight: AppTouchTarget.minSize,
                  ),
                  onPressed: _isSubmitting ? null : () => Navigator.of(context).pop(false),
                  icon: const Icon(Icons.close),
                ),
              ],
            ),
            const SizedBox(height: AppSpacing.xs),
            Text(
              '${formatInlineBilingual(item.branchName, item.branchNameSecondary)} (${item.branchCode}) • ${l10n.onHandLabel}: ${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}',
              style: AppTypography.withMyanmarSafety(
                Theme.of(context).textTheme.bodySmall?.copyWith(
                      color: context.appColors.textSecondary,
                      fontFeatures: AppTypography.tabularFeatures,
                    ) ??
                    AppTypography.caption(
                      context.appColors.textSecondary,
                      myanmar: true,
                    ).copyWith(fontFeatures: AppTypography.tabularFeatures),
              ),
            ),
            if (_sheetError != null) ...[
              const SizedBox(height: AppSpacing.md),
              AppErrorBanner(message: _sheetError!),
            ],
            const SizedBox(height: AppSpacing.md),
            DropdownButtonFormField<String>(
              initialValue: _reasonCode,
              isDense: false,
              isExpanded: true,
              decoration: InputDecoration(labelText: l10n.adjustmentReasonLabel),
              items: [
                for (final code in _adjustmentReasonCodes)
                  DropdownMenuItem<String>(
                    value: code,
                    child: Text(
                      l10n.adjustmentReasonLabelFor(code),
                      maxLines: 1,
                      overflow: TextOverflow.ellipsis,
                    ),
                  ),
              ],
              onChanged: _isSubmitting
                  ? null
                  : (value) {
                      if (value != null) {
                        setState(() => _reasonCode = value);
                      }
                    },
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
            const SizedBox(height: AppSpacing.lg),
            LayoutBuilder(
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
                    children: [
                      submitBtn,
                      const SizedBox(height: AppSpacing.sm),
                      cancelBtn,
                    ],
                  );
                }
                return Row(
                  children: [
                    Expanded(child: cancelBtn),
                    const SizedBox(width: AppSpacing.md),
                    Expanded(child: submitBtn),
                  ],
                );
              },
            ),
          ],
        ),
      ),
    );
  }
}
