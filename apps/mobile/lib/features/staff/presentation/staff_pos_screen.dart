import 'package:decimal/decimal.dart';
import 'package:material_ui/material_ui.dart';
import 'package:flutter_riverpod/flutter_riverpod.dart';
import 'package:go_router/go_router.dart';

import '../../../core/errors/app_failure.dart';
import '../../../core/money/money_formatter.dart';
import '../../../core/theme/app_theme.dart';
import '../../../core/theme/app_tokens.dart';
import '../../../core/widgets/app_widgets.dart';
import '../../auth/presentation/auth_controller.dart';
import '../domain/staff_models.dart';
import 'staff_providers.dart';

class StaffPosScreen extends ConsumerStatefulWidget {
  const StaffPosScreen({super.key});

  @override
  ConsumerState<StaffPosScreen> createState() => _StaffPosScreenState();
}

class _StaffPosScreenState extends ConsumerState<StaffPosScreen> {
  final _searchController = TextEditingController();
  final _notesController = TextEditingController();

  @override
  void dispose() {
    _searchController.dispose();
    _notesController.dispose();
    super.dispose();
  }

  Future<void> _editQuantityDialog(PosCartLine line) async {
    final updated = await showDialog<String>(
      context: context,
      builder: (_) => _QuantityEditDialog(line: line),
    );
    if (updated != null && updated.isNotEmpty && mounted) {
      ref.read(posCartControllerProvider.notifier).setLineQuantity(line.product.id, updated);
    }
  }

  StaffBranch? _resolveBranch(List<StaffBranch> branches, String? selectedId) {
    if (branches.isEmpty) {
      return null;
    }
    for (final b in branches) {
      if (b.id == selectedId) {
        return b;
      }
    }
    return branches.firstWhere((b) => b.isDefault, orElse: () => branches.first);
  }

  StaffCustomer? _resolveCustomer(List<StaffCustomer> customers, String? selectedId) {
    if (customers.isEmpty) {
      return null;
    }
    for (final c in customers) {
      if (c.id == selectedId) {
        return c;
      }
    }
    return customers.firstWhere((c) => c.isWalkIn, orElse: () => customers.first);
  }

  @override
  Widget build(BuildContext context) {
    final session = ref.watch(authControllerProvider).asData?.value;
    final canCreateSales = session?.hasPermission('sales.create') ?? false;
    final currency = session?.tenant?.defaultCurrency ?? 'MMK';
    final scale = session?.tenant?.currencyScale ?? 0;

    final branchesAsync = ref.watch(staffBranchesProvider);
    final customersAsync = ref.watch(staffCustomersProvider);
    final productsAsync = ref.watch(staffProductsProvider);
    final cart = ref.watch(posCartControllerProvider);
    final offlineQueue = ref.watch(offlineQueueControllerProvider);

    final colors = context.appColors;
    final theme = Theme.of(context);

    final branches = branchesAsync.asData?.value ?? const <StaffBranch>[];
    final customers = customersAsync.asData?.value ?? const <StaffCustomer>[];
    final activeBranch = _resolveBranch(branches, cart.branchId);
    final activeCustomer = _resolveCustomer(customers, cart.customerId);

    if (activeBranch != null && cart.branchId != activeBranch.id) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          ref.read(posCartControllerProvider.notifier).setBranchId(activeBranch.id);
        }
      });
    }
    if (activeCustomer != null && cart.customerId != activeCustomer.id) {
      WidgetsBinding.instance.addPostFrameCallback((_) {
        if (mounted) {
          ref.read(posCartControllerProvider.notifier).setCustomerId(activeCustomer.id);
        }
      });
    }

    return RefreshIndicator(
      onRefresh: () async {
        ref.invalidate(staffBranchesProvider);
        ref.invalidate(staffCustomersProvider);
        ref.invalidate(staffProductsProvider);
        await ref.read(offlineQueueControllerProvider.notifier).refresh();
      },
      child: ListView(
        padding: const EdgeInsets.all(AppSpacing.lg),
        children: [
          if (offlineQueue.items.isNotEmpty) ...[
            AppOfflineSyncBanner(
              pendingCount: offlineQueue.items.length,
              isSyncing: offlineQueue.isSyncing,
              onSyncPressed: () => ref.read(offlineQueueControllerProvider.notifier).syncAll(),
            ),
            const SizedBox(height: AppSpacing.sm),
            AppCard(
              backgroundColor: colors.surfaceSubtle,
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Text('Queued Offline Checkouts', style: theme.textTheme.titleSmall),
                  const SizedBox(height: AppSpacing.xs),
                  for (final queued in offlineQueue.items)
                    Padding(
                      padding: const EdgeInsets.symmetric(vertical: AppSpacing.xs),
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(
                                  '${queued.customerName} • ${MoneyFormatter.formatMoney(queued.estimatedTotal, scale: scale, currency: currency)}',
                                  style: theme.textTheme.bodyMedium,
                                ),
                                if (queued.lastError != null && queued.lastError!.isNotEmpty)
                                  Text(
                                    'Retry ${queued.retryCount}: ${queued.lastError}',
                                    style: theme.textTheme.bodySmall?.copyWith(
                                      color: colors.danger,
                                    ),
                                  ),
                              ],
                            ),
                          ),
                          IconButton(
                            tooltip: 'Discard queued checkout for ${queued.customerName}',
                            onPressed: offlineQueue.isSyncing
                                ? null
                                : () => ref
                                      .read(offlineQueueControllerProvider.notifier)
                                      .dismissItem(queued.idempotencyKey),
                            icon: const Icon(Icons.close),
                          ),
                        ],
                      ),
                    ),
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (offlineQueue.statusMessage != null) ...[
            AppCard(
              backgroundColor: colors.successSoft,
              borderColor: colors.success.withValues(alpha: 0.35),
              child: Semantics(
                container: true,
                liveRegion: true,
                child: Text(
                  offlineQueue.statusMessage!,
                  style: theme.textTheme.bodyMedium?.copyWith(color: colors.success),
                ),
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (offlineQueue.errorMessage != null) ...[
            AppErrorBanner(
              message: offlineQueue.errorMessage!,
              onRetry: () => ref.read(offlineQueueControllerProvider.notifier).syncAll(),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (cart.infoMessage != null) ...[
            AppCard(
              backgroundColor: colors.successSoft,
              borderColor: colors.success.withValues(alpha: 0.35),
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.start,
                children: [
                  Semantics(
                    container: true,
                    liveRegion: true,
                    child: Text(
                      cart.infoMessage!,
                      style: theme.textTheme.bodyMedium?.copyWith(color: colors.success),
                    ),
                  ),
                  if (cart.lastCheckout != null) ...[
                    const SizedBox(height: AppSpacing.sm),
                    Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      children: [
                        AppButton(
                          label: 'View Invoice',
                          variant: AppButtonVariant.secondary,
                          icon: Icons.receipt_long_outlined,
                          onPressed: () =>
                              context.push('/staff/invoices/${cart.lastCheckout!.invoice.id}'),
                        ),
                      ],
                    ),
                  ],
                ],
              ),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (cart.errorMessage != null) ...[
            AppErrorBanner(
              message: cart.errorMessage!,
              onRetry: () => ref.read(posCartControllerProvider.notifier).recalculate(),
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          if (!canCreateSales) ...[
            const AppErrorBanner(
              message: 'Your role has read-only POS visibility (missing sales.create permission).',
            ),
            const SizedBox(height: AppSpacing.md),
          ],
          AppCard(
            child: Column(
              crossAxisAlignment: CrossAxisAlignment.stretch,
              children: [
                const AppSectionHeader(title: 'POS Context'),
                const SizedBox(height: AppSpacing.sm),
                if (branchesAsync.isLoading || customersAsync.isLoading)
                  const AppLoadingState(message: 'Loading branches & customers...')
                else if (branchesAsync.hasError || customersAsync.hasError)
                  AppErrorBanner(
                    message: 'Unable to load branch or customer context.',
                    onRetry: () {
                      ref.invalidate(staffBranchesProvider);
                      ref.invalidate(staffCustomersProvider);
                    },
                  )
                else ...[
                  DropdownButtonFormField<String>(
                    key: ValueKey<String?>('branch-${activeBranch?.id}'),
                    initialValue: activeBranch?.id,
                    isDense: false,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Branch'),
                    items: [
                      for (final branch in branches)
                        DropdownMenuItem<String>(
                          value: branch.id,
                          child: Text('${branch.name} (${branch.code})'),
                        ),
                    ],
                    onChanged: branches.isEmpty
                        ? null
                        : (value) {
                            if (value != null) {
                              ref.read(posCartControllerProvider.notifier).setBranchId(value);
                            }
                          },
                  ),
                  const SizedBox(height: AppSpacing.md),
                  DropdownButtonFormField<String>(
                    key: ValueKey<String?>('customer-${activeCustomer?.id}'),
                    initialValue: activeCustomer?.id,
                    isDense: false,
                    isExpanded: true,
                    decoration: const InputDecoration(labelText: 'Customer'),
                    items: [
                      for (final customer in customers)
                        DropdownMenuItem<String>(
                          value: customer.id,
                          child: Text(
                            customer.isWalkIn
                                ? '${customer.name} (Walk-in)'
                                : '${customer.name} (${customer.code})',
                          ),
                        ),
                    ],
                    onChanged: customers.isEmpty
                        ? null
                        : (value) {
                            if (value != null) {
                              ref.read(posCartControllerProvider.notifier).setCustomerId(value);
                            }
                          },
                  ),
                ],
              ],
            ),
          ),
          const SizedBox(height: AppSpacing.lg),
          const AppSectionHeader(title: 'Product Catalog'),
          const SizedBox(height: AppSpacing.sm),
          AppTextField(
            label: 'Search Products',
            hintText: 'SKU, barcode, or item name',
            controller: _searchController,
            prefixIcon: const Icon(Icons.search),
            onChanged: (value) => ref.read(staffProductSearchProvider.notifier).setQuery(value),
            suffixIcon: _searchController.text.isEmpty
                ? null
                : IconButton(
                    tooltip: 'Clear product search',
                    onPressed: () {
                      _searchController.clear();
                      ref.read(staffProductSearchProvider.notifier).setQuery('');
                    },
                    icon: const Icon(Icons.clear),
                  ),
          ),
          const SizedBox(height: AppSpacing.md),
          productsAsync.when(
            loading: () => const AppLoadingState(message: 'Loading products...'),
            error: (err, _) => AppErrorBanner(
              message: err is AppFailure ? err.message : 'Unable to load product catalog.',
              onRetry: () => ref.invalidate(staffProductsProvider),
            ),
            data: (products) {
              if (products.isEmpty) {
                return const AppEmptyState(
                  icon: Icons.inventory_2_outlined,
                  title: 'No Matching Products',
                  message: 'Adjust your search query to add items to the cart.',
                );
              }
              final visible = products.take(12).toList(growable: false);
              return Column(
                children: [
                  for (final product in visible) ...[
                    AppCard(
                      child: Row(
                        children: [
                          Expanded(
                            child: Column(
                              crossAxisAlignment: CrossAxisAlignment.start,
                              children: [
                                Text(product.name, style: theme.textTheme.titleSmall),
                                const SizedBox(height: AppSpacing.xs),
                                Text(
                                  '${product.sku} • ${MoneyFormatter.formatMoney(product.defaultSellingPrice, scale: scale, currency: currency)} / ${product.baseUnitCode}',
                                  style: theme.textTheme.bodySmall?.copyWith(
                                    color: colors.textSecondary,
                                  ),
                                ),
                              ],
                            ),
                          ),
                          const SizedBox(width: AppSpacing.sm),
                          AppButton(
                            label: 'Add',
                            icon: Icons.add,
                            variant: AppButtonVariant.secondary,
                            semanticLabel: 'Add ${product.name} to cart',
                            onPressed: canCreateSales
                                ? () => ref
                                      .read(posCartControllerProvider.notifier)
                                      .addProduct(product)
                                : null,
                          ),
                        ],
                      ),
                    ),
                    const SizedBox(height: AppSpacing.sm),
                  ],
                ],
              );
            },
          ),
          const SizedBox(height: AppSpacing.lg),
          AppSectionHeader(
            title: 'Active Cart (${cart.lines.length})',
            actionLabel: cart.lines.isNotEmpty ? 'Clear' : null,
            onActionPressed: cart.lines.isNotEmpty
                ? () {
                    _notesController.clear();
                    ref.read(posCartControllerProvider.notifier).clearCart();
                  }
                : null,
          ),
          const SizedBox(height: AppSpacing.sm),
          if (cart.lines.isEmpty)
            const AppEmptyState(
              icon: Icons.shopping_cart_outlined,
              title: 'Cart Is Empty',
              message: 'Tap Add on a product above to begin a POS checkout.',
            )
          else ...[
            for (final line in cart.lines) ...[
              AppCard(
                child: Column(
                  crossAxisAlignment: CrossAxisAlignment.start,
                  children: [
                    Row(
                      children: [
                        Expanded(
                          child: Column(
                            crossAxisAlignment: CrossAxisAlignment.start,
                            children: [
                              Text(line.product.name, style: theme.textTheme.titleSmall),
                              Text(
                                '${line.product.sku} • ${line.product.baseUnitCode}',
                                style: theme.textTheme.bodySmall?.copyWith(
                                  color: colors.textSecondary,
                                ),
                              ),
                            ],
                          ),
                        ),
                        AppMoneyText(
                          amount: _lineTotalFor(cart.preview, line),
                          currency: currency,
                          scale: scale,
                        ),
                      ],
                    ),
                    const SizedBox(height: AppSpacing.sm),
                    Wrap(
                      spacing: AppSpacing.sm,
                      runSpacing: AppSpacing.xs,
                      crossAxisAlignment: WrapCrossAlignment.center,
                      children: [
                        IconButton(
                          tooltip: 'Decrease quantity for ${line.product.name}',
                          constraints: const BoxConstraints(
                            minWidth: AppTouchTarget.minSize,
                            minHeight: AppTouchTarget.minSize,
                          ),
                          onPressed: cart.isSubmitting
                              ? null
                              : () => ref
                                    .read(posCartControllerProvider.notifier)
                                    .decrementLine(line.product.id),
                          icon: const Icon(Icons.remove_circle_outline),
                        ),
                        OutlinedButton(
                          style: OutlinedButton.styleFrom(
                            minimumSize: const Size(AppTouchTarget.minSize, AppTouchTarget.minSize),
                          ),
                          onPressed: cart.isSubmitting ? null : () => _editQuantityDialog(line),
                          child: Semantics(
                            label:
                                'Edit quantity for ${line.product.name}, ${MoneyFormatter.formatDecimalCompact(line.quantity)} ${line.product.baseUnitCode}',
                            child: ExcludeSemantics(
                              child: Text(MoneyFormatter.formatDecimalCompact(line.quantity)),
                            ),
                          ),
                        ),
                        IconButton(
                          tooltip: 'Increase quantity for ${line.product.name}',
                          constraints: const BoxConstraints(
                            minWidth: AppTouchTarget.minSize,
                            minHeight: AppTouchTarget.minSize,
                          ),
                          onPressed: cart.isSubmitting
                              ? null
                              : () => ref
                                    .read(posCartControllerProvider.notifier)
                                    .incrementLine(line.product.id),
                          icon: const Icon(Icons.add_circle_outline),
                        ),
                        if (_hasInsufficientStock(cart.preview, line.product.id))
                          const AppStatusBadge(
                            label: 'LOW STOCK',
                            icon: Icons.warning_amber_rounded,
                            tone: AppStatusTone.warning,
                          ),
                      ],
                    ),
                  ],
                ),
              ),
              const SizedBox(height: AppSpacing.sm),
            ],
            const SizedBox(height: AppSpacing.sm),
            AppCard(
              child: Column(
                crossAxisAlignment: CrossAxisAlignment.stretch,
                children: [
                  Row(
                    children: [
                      Expanded(child: Text('Checkout Summary', style: theme.textTheme.titleMedium)),
                      if (cart.isCalculating)
                        const SizedBox(
                          width: 18,
                          height: 18,
                          child: CircularProgressIndicator(strokeWidth: 2),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  if (cart.preview != null) ...[
                    AppKeyValueRow(
                      label: 'Catalog Subtotal',
                      value: MoneyFormatter.formatMoney(
                        cart.preview!.catalogSubtotal,
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                    if (MoneyFormatter.isGreaterThanZero(cart.preview!.discountTotal))
                      AppKeyValueRow(
                        label: 'Discount',
                        value: MoneyFormatter.formatMoney(
                          cart.preview!.discountTotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                    if (MoneyFormatter.isGreaterThanZero(cart.preview!.taxTotal))
                      AppKeyValueRow(
                        label: 'Tax',
                        value: MoneyFormatter.formatMoney(
                          cart.preview!.taxTotal,
                          scale: scale,
                          currency: currency,
                        ),
                      ),
                    AppKeyValueRow(
                      label: 'Authoritative Grand Total',
                      value: MoneyFormatter.formatMoney(
                        cart.preview!.grandTotal,
                        scale: scale,
                        currency: currency,
                      ),
                      valueStyle: AppTypography.sectionTitle(colors.primary),
                    ),
                  ] else
                    AppKeyValueRow(
                      label: 'Estimated Subtotal (Syncs on Calculate)',
                      value: MoneyFormatter.formatMoney(
                        _estimateCartSubtotal(cart.lines),
                        scale: scale,
                        currency: currency,
                      ),
                    ),
                  const SizedBox(height: AppSpacing.md),
                  Text('Payment Method', style: theme.textTheme.labelLarge),
                  const SizedBox(height: AppSpacing.sm),
                  Wrap(
                    spacing: AppSpacing.sm,
                    runSpacing: AppSpacing.sm,
                    children: [
                      for (final option in PosPaymentOption.values)
                        ChoiceChip(
                          label: Text(option.label),
                          selected: cart.paymentOption == option,
                          materialTapTargetSize: MaterialTapTargetSize.padded,
                          onSelected: cart.isSubmitting
                              ? null
                              : (_) => ref
                                    .read(posCartControllerProvider.notifier)
                                    .setPaymentOption(option),
                        ),
                    ],
                  ),
                  const SizedBox(height: AppSpacing.md),
                  AppTextField(
                    label: 'Receipt Notes (Optional)',
                    hintText: 'Counter note or delivery remark',
                    controller: _notesController,
                    enabled: !cart.isSubmitting,
                    onChanged: (value) =>
                        ref.read(posCartControllerProvider.notifier).setNotes(value),
                  ),
                  const SizedBox(height: AppSpacing.lg),
                  AppButton(
                    label: 'Complete Checkout',
                    icon: Icons.check_circle_outline,
                    fullWidth: true,
                    isLoading: cart.isSubmitting,
                    onPressed: (canCreateSales && activeBranch != null && activeCustomer != null)
                        ? () => ref
                              .read(posCartControllerProvider.notifier)
                              .submitCheckout(branch: activeBranch, customer: activeCustomer)
                        : null,
                  ),
                ],
              ),
            ),
          ],
        ],
      ),
    );
  }

  String _lineTotalFor(CalculatedCartPreview? preview, PosCartLine line) {
    if (preview != null) {
      for (final item in preview.lines) {
        if (item.productId == line.product.id) {
          return item.lineTotal;
        }
      }
    }
    return MoneyFormatter.multiply(line.product.defaultSellingPrice, line.quantity).toString();
  }

  bool _hasInsufficientStock(CalculatedCartPreview? preview, String productId) {
    if (preview == null) {
      return false;
    }
    for (final item in preview.lines) {
      if (item.productId == productId) {
        return !item.hasSufficientStock;
      }
    }
    return false;
  }

  String _estimateCartSubtotal(List<PosCartLine> lines) {
    var running = '0';
    for (final line in lines) {
      final lineTotal = MoneyFormatter.multiply(
        line.product.defaultSellingPrice,
        line.quantity,
      ).toString();
      running = MoneyFormatter.add(running, lineTotal).toString();
    }
    return running;
  }
}

class _QuantityEditDialog extends StatefulWidget {
  const _QuantityEditDialog({required this.line});

  final PosCartLine line;

  @override
  State<_QuantityEditDialog> createState() => _QuantityEditDialogState();
}

class _QuantityEditDialogState extends State<_QuantityEditDialog> {
  final _formKey = GlobalKey<FormState>();
  late final TextEditingController _qtyController;

  @override
  void initState() {
    super.initState();
    _qtyController = TextEditingController(
      text: MoneyFormatter.formatDecimalCompact(widget.line.quantity),
    );
  }

  @override
  void dispose() {
    _qtyController.dispose();
    super.dispose();
  }

  void _apply() {
    if (!(_formKey.currentState?.validate() ?? false)) {
      return;
    }
    Navigator.of(context).pop(_qtyController.text.trim());
  }

  @override
  Widget build(BuildContext context) {
    final line = widget.line;
    return AlertDialog(
      title: Text('Quantity — ${line.product.name}'),
      content: SingleChildScrollView(
        child: Form(
          key: _formKey,
          child: AppTextField(
            label: 'Quantity (${line.product.baseUnitCode})',
            controller: _qtyController,
            autofocus: true,
            textInputAction: TextInputAction.done,
            onFieldSubmitted: (_) => _apply(),
            keyboardType: TextInputType.numberWithOptions(
              decimal: line.product.baseUnitAllowsDecimal,
            ),
            helperText: line.product.baseUnitAllowsDecimal
                ? 'Supports decimals up to 4 places'
                : 'Whole units only for ${line.product.baseUnitCode}',
            validator: (value) {
              final parsed = MoneyFormatter.tryParse(value);
              if (parsed == null || parsed <= Decimal.zero) {
                return 'Enter a positive quantity';
              }
              if (!line.product.baseUnitAllowsDecimal && !parsed.isInteger) {
                return '${line.product.baseUnitCode} requires whole numbers';
              }
              return null;
            },
          ),
        ),
      ),
      actions: [
        AppButton(
          label: 'Cancel',
          variant: AppButtonVariant.ghost,
          onPressed: () => Navigator.of(context).pop(),
        ),
        AppButton(label: 'Apply', onPressed: _apply),
      ],
    );
  }
}
