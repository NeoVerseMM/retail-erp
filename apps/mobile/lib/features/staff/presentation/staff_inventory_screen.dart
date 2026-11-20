import 'package:decimal/decimal.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:uuid/uuid.dart';

import '../../../core/di/core_providers.dart';
import '../../../core/errors/app_failure.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';
import 'staff_providers.dart';

const List<(String, String)> _adjustmentReasons = <(String, String)>[
  ('COUNT_CORRECTION', 'Count Correction'),
  ('DAMAGE', 'Damage'),
  ('SHRINKAGE', 'Shrinkage'),
  ('OPENING', 'Opening Balance'),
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

  Future<void> _openAdjustSheet(InventoryBalanceItem item, String currency) async {
    final adjusted = await showModalBottomSheet<bool>(
      context: context,
      isScrollControlled: true,
      useSafeArea: true,
      builder: (_) => _StockAdjustSheet(item: item, currency: currency),
    );

    if (adjusted == true && mounted) {
      ref.invalidate(staffInventoryProvider);
      ScaffoldMessenger.of(context)
          .showSnackBar(SnackBar(content: Text('Updated stock balance for ${item.productName}.')));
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
    final colors = context.appColors;
    final theme = Theme.of(context);

    final branches = branchesAsync.asData?.value ?? const <StaffBranch>[];

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffInventoryProvider);
        await ref.read(staffInventoryProvider.future);
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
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
                    decoration: const InputDecoration(labelText: 'Branch Filter'),
                    items: [
                      const DropdownMenuItem<String?>(value: null, child: Text('All Branches')),
                      for (final branch in branches)
                        DropdownMenuItem<String?>(
                          value: branch.id,
                          child: Text('${branch.name} (${branch.code})'),
                        ),
                    ],
                    onChanged: (value) {
                      ref.read(staffSelectedBranchIdProvider.notifier).select(value);
                    },
                  ),
                  const SizedBox(height: AppSpacing.md),
                ],
                AppTextField(
                  label: 'Search Inventory',
                  hintText: 'SKU or product name',
                  controller: _searchController,
                  prefixIcon: const Icon(Icons.search),
                  onChanged: (value) =>
                      ref.read(staffInventorySearchProvider.notifier).setQuery(value),
                  suffixIcon: _searchController.text.isEmpty
                      ? null
                      : IconButton(
                          tooltip: 'Clear inventory search',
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
                      label: const Text('Low Stock Only'),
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
            loading: () => const AppLoadingState(message: 'Loading stock balances...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load inventory.',
              onRetry: () => ref.invalidate(staffInventoryProvider),
            ),
            data: (items) {
              if (items.isEmpty) {
                return AppEmptyState(
                  icon: Icons.inventory_2_outlined,
                  title: lowStockOnly ? 'No Low-Stock Items' : 'No Inventory Records',
                  message: lowStockOnly
                      ? 'All visible items meet or exceed their reorder threshold.'
                      : 'No stock items match your current filter.',
                );
              }
              return Column(
                children: [
                  for (final item in items) ...[
                    AppCard(
                      child: Column(
                        crossAxisAlignment: CrossAxisAlignment.start,
                        children: [
                          Row(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Expanded(
                                child: Column(
                                  crossAxisAlignment: CrossAxisAlignment.start,
                                  children: [
                                    Text(item.productName, style: theme.textTheme.titleMedium),
                                    const SizedBox(height: AppSpacing.xs),
                                    Text(
                                      '${item.sku} • ${item.branchName} (${item.branchCode})',
                                      style: theme.textTheme.bodySmall?.copyWith(
                                        color: colors.textSecondary,
                                      ),
                                    ),
                                  ],
                                ),
                              ),
                              if (item.isLowStock) AppStatusBadge.lowStock(),
                            ],
                          ),
                          const SizedBox(height: AppSpacing.sm),
                          AppKeyValueRow(
                            label: 'On Hand',
                            value:
                                '${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}',
                            valueStyle: AppTypography.bodyStrong(
                              item.isLowStock ? colors.loyalty : colors.textPrimary,
                            ),
                          ),
                          AppKeyValueRow(
                            label: 'Reorder Level',
                            value:
                                '${MoneyFormatter.formatDecimalCompact(item.reorderLevel)} ${item.baseUnitCode}',
                          ),
                          AppKeyValueRow(
                            label: 'Average Cost',
                            value: MoneyFormatter.formatMoney(
                              item.averageCost,
                              scale: scale,
                              currency: currency,
                            ),
                          ),
                          if (canAdjustStock) ...[
                            const SizedBox(height: AppSpacing.sm),
                            AppButton(
                              label: 'Adjust Stock',
                              icon: Icons.tune,
                              variant: AppButtonVariant.secondary,
                              fullWidth: true,
                              onPressed: () => _openAdjustSheet(item, currency),
                            ),
                          ],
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

class _StockAdjustSheet extends ConsumerStatefulWidget {
  const _StockAdjustSheet({required this.item, required this.currency});

  final InventoryBalanceItem item;
  final String currency;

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
          _sheetError = 'Unable to adjust stock. Please try again.';
        });
      }
    }
  }

  @override
  Widget build(BuildContext context) {
    final item = widget.item;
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
                    child: Text(
                      'Adjust Stock — ${item.productName}',
                      style: Theme.of(context).textTheme.titleLarge,
                    ),
                  ),
                ),
                IconButton(
                  tooltip: 'Close',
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
              '${item.branchName} (${item.branchCode}) • On hand: ${MoneyFormatter.formatDecimalCompact(item.quantityOnHand)} ${item.baseUnitCode}',
              style: Theme.of(context).textTheme.bodySmall
                  ?.copyWith(color: context.appColors.textSecondary),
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
              decoration: const InputDecoration(labelText: 'Adjustment Reason'),
              items: [
                for (final entry in _adjustmentReasons)
                  DropdownMenuItem<String>(value: entry.$1, child: Text(entry.$2)),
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
              label: 'Quantity Delta (${item.baseUnitCode})',
              hintText: 'Use -2 for deduction or 10 for addition',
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
                  return 'Enter a non-zero quantity adjustment';
                }
                if (!item.baseUnitAllowsDecimal && !parsed.isInteger) {
                  return '${item.baseUnitCode} requires whole numbers';
                }
                return null;
              },
            ),
            const SizedBox(height: AppSpacing.md),
            AppTextField(
              label: 'Unit Cost (${widget.currency})',
              hintText: 'Required when adding positive stock',
              controller: _unitCostController,
              enabled: !_isSubmitting,
              textInputAction: TextInputAction.next,
              keyboardType: const TextInputType.numberWithOptions(decimal: true),
              validator: (value) {
                final delta = MoneyFormatter.tryParse(_deltaController.text);
                if (delta != null && delta > Decimal.zero) {
                  final cost = MoneyFormatter.tryParse(value);
                  if (cost == null || cost < Decimal.zero) {
                    return 'Unit cost is required for positive stock adjustments';
                  }
                }
                return null;
              },
            ),
            const SizedBox(height: AppSpacing.md),
            AppTextField(
              label: 'Notes (Optional)',
              hintText: 'Shelf recount or damaged packaging',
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
                  label: 'Cancel',
                  variant: AppButtonVariant.secondary,
                  fullWidth: stackButtons,
                  onPressed: _isSubmitting ? null : () => Navigator.of(context).pop(false),
                );
                final submitBtn = AppButton(
                  label: 'Submit',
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
